// v8: attachments, brief wizard, availability-driven booking, website audit, portal approvals/threads/notifications/reviews
import { json, clip, isEmail, rateLimit, notify, rand, session } from './util.js';
const bad = (m, s = 400) => json({ ok: false, error: m }, s);
const int = (v) => { const n = parseInt(v, 10); return Number.isFinite(n) ? n : 0; };
const MAXF = 1.5 * 1024 * 1024;
const OKEXT = /\.(pdf|png|jpe?g|webp|gif|svg|txt|md|csv|docx?|xlsx?|pptx?|key|pages|numbers|zip|fig|sketch|psd|ai|json|mp4|mov)$/i;
const safeName = (n) => clip(n, 120).replace(/[^\w.\- ]/g, '_') || 'file';
const all = (env, s, ...b) => env.DB.prepare(s).bind(...b).all().then((r) => r.results);
const one = (env, s, ...b) => env.DB.prepare(s).bind(...b).first();
const run = (env, s, ...b) => env.DB.prepare(s).bind(...b).run();
function checkFile(f) {
  if (!f || typeof f === 'string') throw new Error('No file');
  if (f.size > MAXF) throw new Error('File too large (max 1.5MB per file — share bigger files as a link)');
  if (!OKEXT.test(f.name || '')) throw new Error('That file type is not accepted');
}
export async function putProjectFile(env, pid, f, by) {
  checkFile(f); const name = safeName(f.name);
  const r = await one(env, 'INSERT INTO files (project_id,name,size,type,store,data,uploaded_by) VALUES (?,?,?,?,?,?,?) RETURNING id', pid, name, f.size, f.type || 'application/octet-stream', 'd1', await f.arrayBuffer(), by);
  return r.id;
}
export async function linkAtt(env, tokens, ctx, ref) {
  const t = (Array.isArray(tokens) ? tokens : []).slice(0, 5).map((x) => clip(x, 64));
  for (const k of t) await run(env, "UPDATE attachments SET ctx=?, ref=? WHERE token=? AND ctx='pending'", ctx, clip(ref, 80), k);
  return t.length;
}
const sendBlob = (f) => new Response(new Uint8Array(f.data), { headers: { 'content-type': f.type || 'application/octet-stream', 'content-disposition': `attachment; filename="${f.name}"`, 'x-content-type-options': 'nosniff', 'cache-control': 'private, no-store' } });

// ---- availability ----
const DEF = { tz: 'America/Los_Angeles', days: [1, 2, 3, 4, 5], start: '09:00', end: '16:00', step: 30, blocked: [], horizon: 14 };
export async function getAvail(env) { try { const r = await one(env, "SELECT v FROM settings WHERE k='avail'"); return { ...DEF, ...(r ? JSON.parse(r.v) : {}) }; } catch { return DEF; } }
function offMin(d, tz) { const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(d).map((x) => [x.type, x.value]));
  return (Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour % 24, +p.minute) - Math.floor(d.getTime() / 60000) * 60000) / 60000; }
export async function slots8(env) {
  const a = await getAvail(env), out = [], hm = (s) => { const [h, m] = String(s).split(':').map(Number); return h * 60 + (m || 0); };
  const today = new Date(new Date().toLocaleString('en-US', { timeZone: a.tz }));
  for (let i = 1; i <= Math.min(a.horizon || 14, 42); i++) {
    const d = new Date(Date.UTC(today.getFullYear(), today.getMonth(), today.getDate() + i)), ds = d.toISOString().slice(0, 10);
    if (!a.days.includes(d.getUTCDay()) || a.blocked.includes(ds)) continue;
    for (let m = hm(a.start); m < hm(a.end); m += Math.max(15, a.step || 30)) {
      const guess = new Date(d.getTime() + m * 60000), u = new Date(guess.getTime() - offMin(guess, a.tz) * 60000);
      out.push(u.toISOString().slice(0, 16) + 'Z');
    }
  }
  return out;
}

// ---- website audit ----
function privateHost(h) { return /^(localhost|.*\.local|.*\.internal)$/i.test(h) || /^(10|127|0)\.|^192\.168\.|^169\.254\.|^172\.(1[6-9]|2\d|3[01])\.|^\[|^::/.test(h); }
class Unreachable extends Error { constructor(m) { super(m); this.unreachable = true; } }
async function dnsOk(host) {
  const q = async (t) => { try { const r = await fetch(`https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(host)}&type=${t}`, { headers: { accept: 'application/dns-json' }, signal: AbortSignal.timeout(4000) }); const j = await r.json(); return j.Status === 0 && (j.Answer || []).some((a) => a.type === 1 || a.type === 28 || a.type === 5); } catch { return null; } };
  const [a, b] = await Promise.all([q('A'), q('AAAA')]); return a || b ? true : a === null && b === null ? null : false;
}
const UA = 'Mozilla/5.0 (compatible; VeriShippedHealthCheck/2.0; +https://verishipped.pages.dev/tools/website-audit)';
async function hop(url) {
  const t0 = Date.now(); const r = await fetch(url, { redirect: 'manual', headers: { 'user-agent': UA, accept: 'text/html,*/*', 'accept-encoding': 'gzip, br' }, signal: AbortSignal.timeout(9000) });
  return { r, ttfb: Date.now() - t0 };
}
const decode = (t) => t.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'").replace(/&#(\d+);/g, (_m, n) => String.fromCharCode(+n)).replace(/\s+/g, ' ').trim();
const attr = (tag, name) => { const m = tag.match(new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i')); return m ? (m[1] ?? m[2] ?? m[3] ?? '') : null; };
async function audit(target) {
  target = String(target || '').trim(); const hasScheme = /^https?:\/\//i.test(target);
  let u; try { u = new URL(hasScheme ? target : 'https://' + target); } catch { throw new Error('Enter a valid website address'); }
  if (!/^https?:$/.test(u.protocol) || privateHost(u.hostname) || !/^[a-z0-9.-]+\.[a-z]{2,63}$/i.test(u.hostname) || u.hostname.split('.').some((l) => !l || l.length > 63 || l.startsWith('-') || l.endsWith('-'))) throw new Error('Enter a public website address, like example.com');
  const dns = await dnsOk(u.hostname);
  if (dns === false) throw new Unreachable(`Site not found: ${u.hostname} has no DNS records, so there is no website to check.`);
  // follow redirects ourselves so we know the real chain and final URL; fall back to http:// if https:// does not answer
  let cur = u.toString(), chain = [], h;
  for (let n = 0; n < 6; n++) {
    try { h = await hop(cur); }
    catch { if (n === 0 && !hasScheme && cur.startsWith('https:')) { cur = 'http://' + u.host + u.pathname + u.search; try { h = await hop(cur); } catch { throw new Unreachable(`Site unreachable: ${u.hostname} did not answer over HTTPS or HTTP.`); } } else throw new Unreachable(`Site unreachable: ${new URL(cur).hostname} timed out or refused the connection.`); }
    const loc = h.r.headers.get('location');
    if (h.r.status >= 300 && h.r.status < 400 && loc) { chain.push(h.r.status); cur = new URL(loc, cur).toString(); continue; }
    break;
  }
  const r = h.r, fin = new URL(cur);
  if (r.status >= 300 && r.status < 400) throw new Unreachable('Site unreachable: too many redirects.');
  if (r.status < 200 || r.status > 299) throw new Unreachable(`Site unreachable: ${fin.hostname} answered HTTP ${r.status}${[401, 403, 429].includes(r.status) ? ' (it refused our automated checker; the site may work fine in a browser)' : r.status >= 520 && r.status <= 530 ? ' (the server behind its CDN is down or does not exist)' : r.status === 404 ? ' (page not found)' : ''}, so there is no page to score.`);
  const ct = r.headers.get('content-type') || '';
  const t1 = Date.now(); const buf = new Uint8Array(await r.arrayBuffer()); const dl = Date.now() - t1;
  if (!buf.length) throw new Unreachable(`Site unreachable: ${fin.hostname} returned an empty page.`);
  if (ct && !/html|xml|text\/plain/i.test(ct)) throw new Unreachable(`That address returned ${ct.split(';')[0]}, not a web page.`);
  const html = new TextDecoder().decode(buf.slice(0, 2000000)), H = (k) => r.headers.get(k) || '';
  const head = (html.match(/<head[\s\S]*?<\/head>/i) || [html.slice(0, 200000)])[0];
  const metas = head.match(/<meta\b[^>]*>/gi) || [], links = head.match(/<link\b[^>]*>/gi) || [];
  const meta = (k, v) => metas.find((m) => (attr(m, k) || '').toLowerCase() === v);
  const titleRaw = (head.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1]; const title = titleRaw ? decode(titleRaw) : '';
  const dm = meta('name', 'description'), desc = dm ? decode(attr(dm, 'content') || '') : '';
  const body = html.replace(/<script[\s\S]*?<\/script>/gi, '').replace(/<!--[\s\S]*?-->/g, '');
  const h1 = (body.match(/<h1\b/gi) || []).length;
  const imgs = body.match(/<img\b[^>]*>/gi) || [], noAlt = imgs.filter((t) => attr(t, 'alt') === null && !/\balt(\s|>|\/)/i.test(t)).length;
  const canon = links.some((l) => (attr(l, 'rel') || '').toLowerCase().split(/\s+/).includes('canonical'));
  const og = !!meta('property', 'og:title');
  const vp = !!meta('name', 'viewport');
  const langM = html.match(/<html\b[^>]*>/i), lang = langM ? attr(langM[0], 'lang') : null;
  const side = async (p, re) => { try { const x = await fetch(new URL(p, fin).toString(), { headers: { 'user-agent': UA }, signal: AbortSignal.timeout(5000) }); if (!x.ok) return false; const t = (await x.text()).slice(0, 4000); return re.test(t) && !/<html/i.test(t.slice(0, 400)); } catch { return false; } };
  const [robots, sitemap] = await Promise.all([side('/robots.txt', /user-agent|disallow|allow|sitemap/i), side('/sitemap.xml', /<(urlset|sitemapindex)\b/i)]);
  const enc = H('content-encoding'), https = fin.protocol === 'https:';
  const C = (group, id, label, pass, detail, w = 1, fix = '') => ({ group, id, label, pass: !!pass, detail, w, fix });
  const checks = [
    C('Security', 'https', 'Final page served over HTTPS', https, fin.protocol.replace(':', '') + ' · ' + fin.host, 3, 'Install a TLS certificate and redirect HTTP to HTTPS.'),
    C('Security', 'hsts', 'HSTS header', https && H('strict-transport-security'), https ? H('strict-transport-security') || 'missing' : 'not on HTTPS', 1, 'Add Strict-Transport-Security.'),
    C('Security', 'csp', 'Content-Security-Policy header', H('content-security-policy'), H('content-security-policy') ? 'present' : H('content-security-policy-report-only') ? 'report-only (not enforced)' : 'missing', 1, 'Add a CSP to reduce XSS risk.'),
    C('Security', 'nosniff', 'X-Content-Type-Options: nosniff', /nosniff/i.test(H('x-content-type-options')), H('x-content-type-options') || 'missing', 1, 'Add X-Content-Type-Options: nosniff.'),
    C('Performance', 'redirects', 'At most 1 redirect to the final page', chain.length <= 1, chain.length ? `${chain.length} (${chain.join(' → ')})` : 'none', 2, 'Link straight to the final URL; avoid redirect chains.'),
    C('Performance', 'ttfb', 'First byte in under 800 ms', h.ttfb < 800, `${h.ttfb} ms to first byte, measured once from a Cloudflare data centre (not your visitors' devices)`, 2, 'Add caching/CDN; reduce server work.'),
    C('Performance', 'weight', 'HTML under 150 KB (uncompressed)', buf.length < 150000, Math.round(buf.length / 1024) + ' KB uncompressed', 1, 'Trim inline scripts/styles.'),
    (!enc && H('cf-ray')) ? { group: 'Performance', id: 'compress', label: 'Compression (gzip/Brotli) sent', pass: null, na: true, detail: 'not measurable: the site is behind Cloudflare, which sends our Cloudflare-hosted checker an uncompressed copy (browsers normally get Brotli/gzip). Not counted in the score.', w: 1, fix: '' } : C('Performance', 'compress', 'Compression (gzip/Brotli) sent', /gzip|br|zstd|deflate/i.test(enc), enc || 'none sent', 1, 'Enable gzip or Brotli.'),
    C('SEO', 'title', 'Title 10–65 characters', title.length >= 10 && title.length <= 65, title ? `"${title.slice(0, 80)}" (${title.length})` : 'missing', 2, 'Write a unique, descriptive title.'),
    C('SEO', 'desc', 'Meta description 50–165 chars', desc.length >= 50 && desc.length <= 165, desc ? desc.length + ' chars' : 'missing', 2, 'Add a compelling meta description.'),
    C('SEO', 'h1', 'Exactly one H1 in the HTML', h1 === 1, h1 + ' found in server HTML', 1, 'Use a single H1 per page.'),
    C('SEO', 'canonical', 'Canonical link', canon, canon ? 'present' : 'missing', 1, 'Add <link rel="canonical">.'),
    C('SEO', 'robots', 'robots.txt', robots, robots ? 'found' : 'missing or not a robots file', 1, 'Publish /robots.txt.'),
    C('SEO', 'sitemap', 'sitemap.xml', sitemap, sitemap ? 'found' : 'missing or not XML', 1, 'Publish /sitemap.xml and submit it.'),
    C('SEO', 'og', 'Open Graph title', og, og ? 'present' : 'missing', 1, 'Add og:title/og:image for social sharing.'),
    C('Accessibility', 'lang', 'HTML lang attribute', lang, lang || 'missing', 1, 'Set <html lang="…">.'),
    C('Accessibility', 'viewport', 'Mobile viewport', vp, vp ? 'present' : 'missing', 2, 'Add a responsive viewport meta tag.'),
    C('Accessibility', 'alt', 'Images have alt text', noAlt === 0, `${imgs.length - noAlt}/${imgs.length} with alt (server HTML)`, 1, 'Describe every meaningful image with alt text.'),
  ];
  const tot = checks.reduce((s, c) => s + (c.na ? 0 : c.w), 0), got = checks.reduce((s, c) => s + (c.pass ? c.w : 0), 0);
  return { url: fin.toString(), status: r.status, bytes: buf.length, score: Math.round(100 * got / tot), ms: h.ttfb, dl, checks, at: new Date().toISOString(), note: 'Quick health score: 18 pass/fail checks of the homepage HTML (as served, before JavaScript runs) and its response headers, fetched once from a Cloudflare data centre. This is not a Lighthouse, Core Web Vitals or performance test, and the score is not comparable to one.' };
}

// ---- public ----
export async function public8(p, m, req, env, ip, body) {
  const seg = p.split('/');
  if (p === 'attach' && m === 'POST') {
    if (!(await rateLimit(env, `att:${ip}`, 20, 3600))) return bad('Too many uploads, try later', 429);
    let f; try { f = (await req.formData()).get('file'); checkFile(f); } catch (e) { return bad(e.message); }
    const token = rand(16), name = safeName(f.name);
    await run(env, 'INSERT INTO attachments (token,name,size,type,data,ip) VALUES (?,?,?,?,?,?)', token, name, f.size, f.type || 'application/octet-stream', await f.arrayBuffer(), ip);
    return json({ ok: true, token, name, size: f.size });
  }
  if (p === 'slots' || p === 'book') return json({ ok: false, error: 'We work by text only: send a project brief at /start or message us in the chat.' }, 410);
  if (p === 'slots' && m === 'GET') {
    const taken = new Set((await all(env, "SELECT slot FROM bookings WHERE status!='cancelled'")).map((r) => r.slot)), a = await getAvail(env);
    return json({ ok: true, tz: a.tz, slots: (await slots8(env)).filter((s) => !taken.has(s)) }, 200, { 'cache-control': 'no-store' });
  }
  if (p === 'book' && m === 'POST') {
    const d = await body(req); if (d._gotcha) return json({ ok: true });
    const email = clip(d.email, 200).trim().toLowerCase(), name = clip(d.name, 120).trim(), slot = clip(d.slot, 20);
    if (!name || !isEmail(email)) return bad('Name and a valid email are required');
    if (!(await slots8(env)).includes(slot)) return bad('That slot is not available');
    if (!(await rateLimit(env, `book:${ip}`, 4, 3600))) return bad('Too many bookings', 429);
    try { await run(env, 'INSERT INTO bookings (slot,name,email,topic,notes) VALUES (?,?,?,?,?)', slot, name, email, clip(d.topic, 60), clip(d.notes, 1500)); }
    catch { return bad('Sorry, that slot was just taken — pick another', 409); }
    await run(env, "INSERT INTO leads (name,email,source,note,stage) VALUES (?,?,'booking',?,'call')", name, email, `Call ${slot}: ${clip(d.topic, 60)} ${clip(d.notes, 300)}`);
    await linkAtt(env, d.attachments, 'booking', email);
    await notify(env, `New call booked ${slot}`, `${name} <${email}>\n${d.topic || ''}\n${d.notes || ''}`);
    await notify(env, 'Your VeriShipped call is booked', `Hi ${name},\n\nYour call is confirmed for ${slot} (UTC). We'll send a video link before the call.\n\n— Hameed, VeriShipped`, email);
    return json({ ok: true, slot });
  }
  if (p === 'brief' && m === 'POST') {
    const d = await body(req, 30000); if (d._gotcha) return json({ ok: true });
    const email = clip(d.email, 200).trim().toLowerCase(), name = clip(d.name, 120).trim();
    if (!name || !isEmail(email)) return bad('Name and a valid email are required');
    if (!(await rateLimit(env, `brief:${ip}`, 5, 3600))) return bad('Too many requests, try later', 429);
    const feats = (Array.isArray(d.features) ? d.features : []).slice(0, 30).map((x) => clip(x, 60)), e = d.estimate || {};
    const est = e.low ? `$${int(e.low).toLocaleString('en-US')}–$${int(e.high).toLocaleString('en-US')} · ~${int(e.weeks)} weeks` : '';
    const desc = [clip(d.description, 5000), feats.length ? 'Features: ' + feats.join(', ') : '', d.pages ? 'Pages/screens: ' + int(d.pages) : '', d.goal ? 'Goal: ' + clip(d.goal, 200) : '', d.call ? 'Wants a call' : ''].filter(Boolean).join('\n');
    const q = await one(env, 'INSERT INTO quotes (name,email,company,package,budget,timeline,description,existing,estimate,ip) VALUES (?,?,?,?,?,?,?,?,?,?) RETURNING id', name, email, clip(d.company, 120), clip(d.service, 80), clip(d.budget, 40), clip(d.timeline, 40), desc, clip(d.existing, 300), est, ip);
    await run(env, "INSERT INTO leads (name,email,source,note,stage,ref) VALUES (?,?,'brief',?,'new',?)", name, email, `${clip(d.service, 60)} · ${est} · ${desc.slice(0, 250)}`, 'q:' + q.id);
    const n = await linkAtt(env, d.attachments, 'quote', String(q.id));
    await notify(env, `New project brief: ${name} (${clip(d.service, 60)})`, `${name} <${email}> ${d.company || ''}\nService: ${d.service}\nBudget: ${d.budget}\nTimeline: ${d.timeline}\nEstimate shown: ${est}\nAttachments: ${n}\n\n${desc}`);
    await notify(env, 'We received your project brief', `Hi ${name},\n\nThanks — your brief is in. The instant estimate you saw was ${est || 'not calculated'}; it is a range, not a quote. We will reply in writing within one business day with questions and a fixed price.\n\n— VeriShipped`, email);
    return json({ ok: true, id: q.id, attachments: n });
  }
  if (p === 'audit' && m === 'POST') {
    const d = await body(req); if (d._gotcha) return json({ ok: true });
    if (!(await rateLimit(env, `audit:${ip}`, 8, 3600))) return bad('Too many audits this hour, try later', 429);
    let rep; try { rep = await audit(clip(d.url, 300).trim()); } catch (e) { return e.unreachable ? json({ ok: false, unreachable: true, error: e.message }, 422) : bad(e.message); }
    const email = clip(d.email, 200).trim().toLowerCase(), ok = isEmail(email);
    await run(env, 'INSERT INTO audits (url,email,score,report,ip) VALUES (?,?,?,?,?)', rep.url, ok ? email : null, rep.score, JSON.stringify(rep), ip);
    let emailed = 'skipped';
    if (ok) {
      await run(env, "INSERT INTO leads (name,email,source,note,stage) VALUES (?,?,'audit',?,'new')", clip(d.name, 120), email, `Website audit ${rep.url} — score ${rep.score}/100`);
      const fails = rep.checks.filter((c) => c.pass === false);
      emailed = await notify(env, `Your website audit: ${rep.score}/100 for ${new URL(rep.url).hostname}`, `Score: ${rep.score}/100\n\nTo fix:\n${fails.map((c) => `• ${c.label} — ${c.detail}. ${c.fix}`).join('\n') || 'Nothing flagged. Nice work.'}\n\n${rep.note}\n\n— VeriShipped`, email);
      await notify(env, `Audit lead: ${email} (${rep.score}/100)`, `${email} audited ${rep.url}`);
    }
    return json({ ok: true, report: rep, emailed });
  }
  // ---- portal (client session) ----
  if (seg[0] === 'projects' && seg[2] === 'thread' && m === 'POST') {
    const s = await session(req, env, true); if (!s) return bad('Unauthorized', 401);
    const pid = int(seg[1]); if (!(await one(env, 'SELECT 1 FROM projects WHERE id=? AND user_id=?', pid, s.user_id))) return bad('Not found', 404);
    if (!(await rateLimit(env, `msg:${s.user_id}`, 30, 3600))) return bad('Slow down', 429);
    const fd = await req.formData(), b = clip(fd.get('body'), 4000).trim(), f = fd.get('file'), par = int(fd.get('parent_id'));
    if (!b && !(f && typeof f !== 'string' && f.size)) return bad('Write a message or attach a file');
    let fid = null; try { if (f && typeof f !== 'string' && f.size) fid = await putProjectFile(env, pid, f, 'client'); } catch (e) { return bad(e.message); }
    await run(env, 'INSERT INTO messages (project_id,author,body,parent_id,file_id) VALUES (?,?,?,?,?)', pid, s.name || s.email, b || '(attached a file)', par || null, fid);
    await notify(env, 'New client message', `${s.email} on project ${pid}:\n\n${b}${fid ? '\n[file attached]' : ''}`); return json({ ok: true });
  }
  if (seg[0] === 'deliverables' && seg[2] === 'decide' && m === 'POST') {
    const s = await session(req, env, true); if (!s) return bad('Unauthorized', 401);
    const d = await body(req), st = d.status === 'approved' ? 'approved' : d.status === 'changes' ? 'changes' : '';
    if (!st) return bad('Choose approve or request changes'); if (st === 'changes' && !clip(d.comment).trim()) return bad('Tell us what to change');
    const dl = await one(env, 'SELECT d.* FROM deliverables d JOIN projects p ON p.id=d.project_id WHERE d.id=? AND p.user_id=?', int(seg[1]), s.user_id); if (!dl) return bad('Not found', 404);
    await run(env, 'UPDATE deliverables SET status=?, comment=?, decided_at=CURRENT_TIMESTAMP WHERE id=?', st, clip(d.comment, 2000), dl.id);
    await run(env, 'INSERT INTO messages (project_id,author,body) VALUES (?,?,?)', dl.project_id, s.name || s.email, st === 'approved' ? `✅ Approved: ${dl.title}` : `✏️ Changes requested on ${dl.title}: ${clip(d.comment, 2000)}`);
    await notify(env, `Deliverable ${st}: ${dl.title}`, `${s.email}: ${st}\n${d.comment || ''}`); return json({ ok: true });
  }
  if (p === 'notifications/read' && m === 'POST') {
    const s = await session(req, env, true); if (!s) return bad('Unauthorized', 401);
    await run(env, 'UPDATE notifications SET read=1 WHERE user_id=?', s.user_id); return json({ ok: true });
  }
  if (seg[0] === 'reviews' && seg[1] && m === 'POST') {
    const s = await session(req, env, true); if (!s) return bad('Unauthorized', 401);
    const d = await body(req), rt = int(d.rating); if (rt < 1 || rt > 5 || clip(d.body).trim().length < 10) return bad('Pick a rating and write at least a sentence');
    const r = await one(env, "SELECT * FROM reviews WHERE id=? AND user_id=? AND status='requested'", int(seg[1]), s.user_id); if (!r) return bad('Not found', 404);
    await run(env, "UPDATE reviews SET rating=?, body=?, name=?, role=?, consent=?, status='submitted', submitted_at=CURRENT_TIMESTAMP WHERE id=?", rt, clip(d.body, 2000), clip(d.name || s.name, 120), clip(d.role, 120), d.consent ? 1 : 0, r.id);
    await notify(env, `New client review (${rt}/5)`, `${s.email}: ${clip(d.body, 2000)}`); return json({ ok: true });
  }
  return null;
}
export async function portal8(env, uid, data) {
  const ids = data.projects.map((p) => p.id);
  data.notifications = await all(env, 'SELECT * FROM notifications WHERE user_id=? ORDER BY id DESC LIMIT 30', uid);
  data.reviews = await all(env, 'SELECT * FROM reviews WHERE user_id=? ORDER BY id DESC', uid);
  for (const p of data.projects) p.deliverables = await all(env, 'SELECT * FROM deliverables WHERE project_id=? ORDER BY id DESC', p.id);
  return data;
}

// ---- admin ----
export async function admin8(a, seg, m, req, env, body) {
  if (a === 'v8' && m === 'GET') {
    const [attachments, deliverables, reviews, audits, avail] = await Promise.all([
      all(env, 'SELECT id,ctx,ref,name,size,type,created_at FROM attachments ORDER BY id DESC LIMIT 300'), all(env, 'SELECT * FROM deliverables ORDER BY id DESC'),
      all(env, 'SELECT r.*, u.email, p.name project FROM reviews r JOIN users u ON u.id=r.user_id LEFT JOIN projects p ON p.id=r.project_id ORDER BY r.id DESC'),
      all(env, 'SELECT id,url,email,score,created_at FROM audits ORDER BY id DESC LIMIT 200'), getAvail(env)]);
    return json({ ok: true, attachments, deliverables, reviews, audits, avail, preview: (await slots8(env)).slice(0, 12) });
  }
  if (seg[1] === 'att' && m === 'GET') { const f = await one(env, 'SELECT * FROM attachments WHERE id=?', int(seg[2])); return f ? sendBlob(f) : bad('Not found', 404); }
  if (seg[1] === 'audit' && m === 'GET') { const r = await one(env, 'SELECT report FROM audits WHERE id=?', int(seg[2])); return r ? json({ ok: true, report: JSON.parse(r.report) }) : bad('Not found', 404); }
  if (m !== 'POST' || !['att', 'avail', 'deliverable', 'review', 'review-request', 'thread'].includes(seg[1])) return null;
  if (seg[1] === 'att') { await run(env, 'DELETE FROM attachments WHERE id=?', int(seg[2])); return json({ ok: true }); }
  if (seg[1] === 'thread' || seg[1] === 'deliverable') {
    const fd = await req.formData(), pid = int(fd.get('project_id')), pj = await one(env, 'SELECT * FROM projects WHERE id=?', pid); if (!pj) return bad('Project required');
    const f = fd.get('file'); let fid = null; try { if (f && typeof f !== 'string' && f.size) fid = await putProjectFile(env, pid, f, 'studio-' + seg[1]); } catch (e) { return bad(e.message); }
    if (seg[1] === 'thread') {
      const b = clip(fd.get('body'), 4000).trim(); if (!b && !fid) return bad('Message or file required');
      await run(env, 'INSERT INTO messages (project_id,author,body,parent_id,file_id) VALUES (?,?,?,?,?)', pid, 'VeriShipped', b || '(attached a file)', int(fd.get('parent_id')) || null, fid);
      await run(env, 'INSERT INTO notifications (user_id,title,body,href) VALUES (?,?,?,?)', pj.user_id, 'New message from VeriShipped', b.slice(0, 140), '#p' + pid);
    } else {
      const t = clip(fd.get('title'), 160).trim(); if (!t) return bad('Title required');
      const url = clip(fd.get('url'), 400).trim();
      await run(env, 'INSERT INTO deliverables (project_id,title,note,url,file_id) VALUES (?,?,?,?,?)', pid, t, clip(fd.get('note'), 2000), /^https:\/\//.test(url) ? url : null, fid);
      await run(env, 'INSERT INTO notifications (user_id,title,body,href) VALUES (?,?,?,?)', pj.user_id, 'Ready for your approval: ' + t, clip(fd.get('note'), 140), '#p' + pid);
    }
    return json({ ok: true });
  }
  const d = await body(req, 20000);
  if (seg[1] === 'avail') {
    const days = (Array.isArray(d.days) ? d.days : []).map(int).filter((x) => x >= 0 && x <= 6), tm = (x, dv) => /^\d{2}:\d{2}$/.test(x) ? x : dv;
    let tz = clip(d.tz, 60) || DEF.tz; try { new Intl.DateTimeFormat('en-US', { timeZone: tz }); } catch { return bad('Unknown time zone'); }
    const v = { tz, days, start: tm(d.start, '09:00'), end: tm(d.end, '16:00'), step: [15, 30, 45, 60].includes(int(d.step)) ? int(d.step) : 30, horizon: Math.min(42, Math.max(3, int(d.horizon) || 14)), blocked: String(d.blocked || '').split(/[\s,]+/).filter((x) => /^\d{4}-\d{2}-\d{2}$/.test(x)).slice(0, 60) };
    if (v.start >= v.end) return bad('Start must be before end');
    await run(env, "INSERT INTO settings (k,v) VALUES ('avail',?) ON CONFLICT(k) DO UPDATE SET v=excluded.v", JSON.stringify(v)); return json({ ok: true, avail: v });
  }
  if (seg[1] === 'review-request') {
    const pj = await one(env, 'SELECT * FROM projects WHERE id=?', int(d.project_id)); if (!pj) return bad('Project required');
    if (await one(env, "SELECT 1 FROM reviews WHERE project_id=? AND status='requested'", pj.id)) return bad('Already requested');
    await run(env, 'INSERT INTO reviews (project_id,user_id) VALUES (?,?)', pj.id, pj.user_id);
    await run(env, 'INSERT INTO notifications (user_id,title,body,href) VALUES (?,?,?,?)', pj.user_id, 'How did we do? Leave a short review', pj.name, '#review');
    const u = await one(env, 'SELECT email FROM users WHERE id=?', pj.user_id); await notify(env, 'How did we do?', `Thanks for working with us on ${pj.name}. A two-minute review in your portal would mean a lot.`, u?.email);
    return json({ ok: true });
  }
  if (seg[1] === 'review') {
    const r = await one(env, 'SELECT * FROM reviews WHERE id=?', int(seg[2])); if (!r) return bad('Not found', 404);
    if (d.action === 'approve') {
      if (r.status !== 'submitted') return bad('Only submitted reviews can be approved'); if (!r.consent) return bad('Client did not consent to publishing');
      await run(env, "INSERT INTO site_content (kind,name,role,body,published) VALUES ('testimonial',?,?,?,1)", r.name, r.role, `${'★'.repeat(r.rating)} ${r.body}`);
      await run(env, "UPDATE reviews SET status='approved' WHERE id=?", r.id);
    } else if (d.action === 'reject') await run(env, "UPDATE reviews SET status='rejected' WHERE id=?", r.id);
    else return bad('Bad action');
    return json({ ok: true });
  }
  return null;
}
