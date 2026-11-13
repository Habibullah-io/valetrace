import { json, clip, bizTz, tzOffsetMin, localDay, STUDIO_AUTHORS } from './util.js';
import { adminWriteRefusal, clampFunnel } from './workflow.js';
const bad = (e, s = 400) => json({ ok: false, error: e }, s);
const int = (v) => Number.parseInt(v, 10) || 0;
const all = (env, s, ...b) => env.DB.prepare(s).bind(...b).all().then((r) => r.results);
const one = (env, s, ...b) => env.DB.prepare(s).bind(...b).first();
const BIG = '@cf/meta/llama-3.3-70b-instruct-fp8-fast', SMALL = '@cf/meta/llama-3.1-8b-instruct-fast';
async function llm(env, messages, max = 700, temperature = 0.3) {
  for (const model of [BIG, SMALL]) {
    try { const r = await env.AI.run(model, { messages, max_tokens: max, temperature }); const t = (r && (r.response ?? r.result?.response)) || ''; if (t) return typeof t === 'string' ? t : JSON.stringify(t); } catch (e) { /* fall through */ }
  }
  return '';
}
const days = (d) => Math.min(365, Math.max(1, int(d) || 7));

// ---------- read-only tools for the admin assistant (fixed, parameterised SELECTs only) ----------
export const TOOLS = {
  leads: { d: 'Leads created in the last N days (count, by source, list)', run: async (env, a) => { const n = days(a.days); const rows = await all(env, `SELECT id,name,email,source,stage,value,substr(note,1,160) note,created_at FROM leads WHERE created_at>=datetime('now',?) ORDER BY id DESC LIMIT 40`, `-${n} day`); const by = {}; rows.forEach((r) => (by[r.source || 'unknown'] = (by[r.source || 'unknown'] || 0) + 1)); return { days: n, count: rows.length, by_source: by, leads: rows }; } },
  pipeline: { d: 'CRM pipeline: leads per stage and open/won value', run: async (env) => ({ stages: await all(env, `SELECT COALESCE(stage,'new') stage, COUNT(*) n, COALESCE(SUM(value),0) value FROM leads GROUP BY 1`) }) },
  quotes: { d: 'Recent quote requests with brief, budget and package', run: async (env, a) => ({ quotes: await all(env, `SELECT id,name,email,company,package,budget,timeline,estimate,substr(description,1,500) brief,status,created_at FROM quotes ORDER BY id DESC LIMIT ?`, Math.min(20, int(a.limit) || 8)) }) },
  revenue: { d: 'Invoices: collected, outstanding, by month; proposals accepted', run: async (env) => ({ totals: await all(env, `SELECT status, COUNT(*) n, COALESCE(SUM(amount),0) amount FROM invoices GROUP BY status`), by_month: await all(env, `SELECT substr(COALESCE(paid_at,created_at),1,7) month, status, SUM(amount) amount FROM invoices GROUP BY 1,2 ORDER BY 1`), proposals: await all(env, `SELECT status, COUNT(*) n, SUM(amount) amount FROM proposals GROUP BY status`) }) },
  bookings: { d: 'Upcoming and recent scoping-call bookings', run: async (env) => ({ upcoming: await all(env, `SELECT slot,name,email,topic,status FROM bookings WHERE slot>=? ORDER BY slot LIMIT 15`, new Date().toISOString().slice(0, 16)), total: (await one(env, 'SELECT COUNT(*) n FROM bookings')).n }) },
  chats: { d: 'Recent website AI-chat transcripts (for summaries)', run: async (env, a) => ({ chats: await all(env, `SELECT session, MIN(created_at) started, COUNT(*) n, substr(GROUP_CONCAT(role || ': ' || substr(content,1,300), char(10)),1,1800) transcript FROM (SELECT * FROM chats WHERE created_at>=datetime('now',?) ORDER BY id) GROUP BY session ORDER BY started DESC LIMIT 6`, `-${days(a.days || 30)} day`) }) },
  projects: { d: 'Client projects: status, progress, open milestones', run: async (env) => ({ projects: await all(env, `SELECT p.id,p.name,p.status,p.progress,u.email,(SELECT COUNT(*) FROM milestones m WHERE m.project_id=p.id AND m.done=0) open_milestones FROM projects p JOIN users u ON u.id=p.user_id ORDER BY p.id DESC LIMIT 20`) }) },
  traffic: { d: 'Website analytics for the last N days: views, visitors, top pages, sources, conversions', run: async (env, a) => { const n = `-${days(a.days || 30)} day`; return { views: (await one(env, `SELECT COUNT(*) n, COUNT(DISTINCT sid) v FROM events WHERE kind='view' AND created_at>=datetime('now',?)`, n)), top: await all(env, `SELECT path, COUNT(*) n FROM events WHERE kind='view' AND created_at>=datetime('now',?) GROUP BY path ORDER BY n DESC LIMIT 8`, n), sources: await all(env, `SELECT COALESCE(NULLIF(utm_source,''),NULLIF(ref,''),'direct') src, COUNT(*) n FROM events WHERE created_at>=datetime('now',?) GROUP BY 1 ORDER BY n DESC LIMIT 8`, n), conversions: await all(env, `SELECT kind, COUNT(*) n FROM events WHERE kind LIKE 'conv:%' AND created_at>=datetime('now',?) GROUP BY kind`, n) }; } },
  tasks: { d: 'Open to-dos with due dates', run: async (env) => ({ tasks: await all(env, `SELECT id,title,due,priority FROM tasks WHERE done=0 ORDER BY COALESCE(due,'9999'), id LIMIT 30`) }) },
  marketing: { d: 'Subscribers, keyword rankings, content calendar, campaigns', run: async (env) => ({ subscribers: (await one(env, 'SELECT COUNT(*) n FROM subscribers')).n, keywords: await all(env, 'SELECT keyword,position,target,url FROM keywords LIMIT 30'), content: await all(env, 'SELECT title,channel,day,status FROM content ORDER BY day LIMIT 20'), campaigns: await all(env, 'SELECT name,source,medium,campaign FROM campaigns ORDER BY id DESC LIMIT 10') }) },
};
function routeTools(q) {
  const s = q.toLowerCase(), t = new Set(), m = s.match(/(\d+)\s*day/); let d = m ? int(m[1]) : /month|30/.test(s) ? 30 : /today/.test(s) ? 1 : /week|7/.test(s) ? 7 : undefined;
  if (/lead|contact|enquir|inquir/.test(s)) t.add('leads');
  if (/pipeline|stage|deal|won|lost/.test(s)) t.add('pipeline');
  if (/quote|proposal|brief|draft/.test(s)) t.add('quotes');
  if (/revenue|invoice|paid|money|cash|income|outstanding/.test(s)) t.add('revenue');
  if (/book|call|meeting|calendar|schedule/.test(s)) t.add('bookings');
  if (/chat|conversation|visitor.*ask|transcript/.test(s)) t.add('chats');
  if (/project|milestone|deliver|progress/.test(s)) t.add('projects');
  if (/traffic|visit|view|analytic|source|utm|conversion|seo|page/.test(s)) t.add('traffic');
  if (/task|to-?do|follow/.test(s)) { t.add('tasks'); t.add('leads'); }
  if (/subscriber|newsletter|keyword|content|campaign|marketing/.test(s)) t.add('marketing');
  if (!t.size || /summar|overview|how.*(business|doing)|status|week/.test(s)) ['pipeline', 'leads', 'revenue', 'bookings', 'tasks'].forEach((x) => t.add(x));
  return { tools: [...t].slice(0, 5), days: d };
}
async function assistant(env, d) {
  const q = clip(d.q, 1200).trim(); if (!q) return bad('Ask a question');
  const refused = adminWriteRefusal(q);
  if (refused) {
    try { await env.DB.prepare('INSERT INTO ai_log (q,a,tools) VALUES (?,?,?)').bind(q, refused, 'refused').run(); } catch { /* log table is optional */ }
    return json({ ok: true, answer: refused, tools: [], draftOnly: true, data: {} });
  }
  const { tools, days: dd } = routeTools(q);
  const results = {}; for (const name of tools) { try { results[name] = await TOOLS[name].run(env, { days: dd }); } catch (e) { results[name] = { error: 'unavailable' }; } }
  const today = new Date().toISOString().slice(0, 10);
  const sys = `You are the private admin assistant for VeriShipped, Hameed Ullah's fixed-price web & app studio. Today is ${today}.
Answer ONLY from the JSON data below (read-only database results). If the data does not contain the answer, say so plainly. Never invent numbers, names or clients.
Be concise and useful: lead with the answer, then short bullets. Money in USD with $ and thousands separators. Use **bold** for key numbers.
When asked to draft (proposal text, follow-up email, reply), write a ready-to-send draft in Hameed's voice: warm, direct, specific to the data, no fluff. Do not invent a price, an audit, or a rescue. If a price is not in the JSON, say the published ranges are on /pricing and the proposal states one number. Payment is a deposit to start and the remainder when the client approves staging.
When asked for follow-ups or next steps, give a prioritised numbered list referencing specific leads/quotes/bookings by name.
DATA:
${JSON.stringify(results).slice(0, 14000)}`;
  const hist = Array.isArray(d.history) ? d.history.slice(-6).map((m) => ({ role: m.role === 'assistant' ? 'assistant' : 'user', content: clip(m.content, 1500) })) : [];
  const a = (await llm(env, [{ role: 'system', content: sys }, ...hist, { role: 'user', content: q }], 900)) || 'The AI service is unavailable right now. The data I looked up is shown below.';
  try { await env.DB.prepare('INSERT INTO ai_log (q,a,tools) VALUES (?,?,?)').bind(q, a.slice(0, 4000), tools.join(',')).run(); } catch {}
  return json({ ok: true, answer: a, tools, days: dd || null, data: results });
}
async function contentAI(env, d) {
  const kind = ['post', 'outline', 'email', 'social', 'meta'].includes(d.kind) ? d.kind : 'outline';
  const topic = clip(d.topic, 300).trim(); if (!topic) return bad('Add a topic');
  const kw = clip(d.keyword, 120);
  const spec = { post: 'a complete blog post in Markdown (600-900 words) with ## headings, a short intro, practical specifics and a closing call to send a project brief at /start', outline: 'a detailed blog outline in Markdown: SEO title (<60 chars), meta description (<155 chars), H2/H3 structure with 1-line notes, FAQ ideas and internal links to /pricing, /process, /services/*', email: 'a newsletter / nurture email: subject line, preview text, and a 150-220 word body with one clear CTA', social: '3 LinkedIn posts and 3 short X posts, each with a hook line; no hashtags spam (max 2)', meta: '5 SEO title + meta description pairs (title <60 chars, description <155 chars)' }[kind];
  const out = await llm(env, [{ role: 'system', content: 'You are the content strategist for VeriShipped, a fixed-price studio that does full new builds only (websites, stores, web apps, MVPs and mobile apps) for global clients and Pakistan. Voice: plain, confident, specific, honest (no fake stats, clients, audits or rescues). Do not invent a price. Point readers to /pricing for estimate ranges and /start for a brief.' }, { role: 'user', content: `Write ${spec}.\nTopic: ${topic}${kw ? `\nPrimary keyword: ${kw}` : ''}` }], 1400, 0.6);
  return out ? json({ ok: true, text: out }) : bad('AI is unavailable right now', 503);
}
// ---------- SEO audit of the live site (reads our own pages through ASSETS) ----------
async function seoAudit(env, origin) {
  const get = async (p) => { try { const r = env.ASSETS ? await env.ASSETS.fetch(new Request(origin + p)) : await fetch(origin + p); return r.ok ? await r.text() : null; } catch { return null; } };
  const smi = await get('/sitemap-index.xml'), robots = await get('/robots.txt');
  let paths = [];
  if (smi) { const maps = [...smi.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => new URL(m[1]).pathname); for (const sm of maps.slice(0, 3)) { const x = await get(sm); if (x) paths.push(...[...x.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => new URL(m[1]).pathname)); } }
  const inMap = new Set(paths);
  ['/', '/pricing/', '/start/', '/contact/'].forEach((p) => { if (!paths.includes(p)) paths.push(p); });
  paths = [...new Set(paths)].slice(0, 45);
  const pages = await Promise.all(paths.map(async (p) => {
    const h = await get(p); if (!h) return { path: p, error: 'fetch failed', score: 0, issues: ['Page did not load'] };
    const pick = (re) => (h.match(re) || [])[1] || '';
    const title = pick(/<title>([^<]*)<\/title>/i).trim(), desc = pick(/<meta name="description" content="([^"]*)"/i), canon = pick(/<link rel="canonical" href="([^"]*)"/i);
    const h1 = (h.match(/<h1[\s>]/gi) || []).length, h2 = (h.match(/<h2[\s>]/gi) || []).length, og = /property="og:image"/.test(h), noindex = /name="robots" content="[^"]*noindex/i.test(h);
    const schema = [...h.matchAll(/"@type":"([A-Za-z]+)"/g)].map((m) => m[1]).filter((v, i, a) => a.indexOf(v) === i).slice(0, 6);
    const links = [...h.matchAll(/href="(\/[^"#]*)"/g)].map((m) => m[1]).filter((u) => !u.startsWith('/_astro') && !/\.(css|js|svg|png|webp|xml|woff2?)$/.test(u));
    const imgs = [...h.matchAll(/<img\b[^>]*>/gi)].map((m) => m[0]), noAlt = imgs.filter((i) => !/\balt="[^"]+"/.test(i)).length;
    const text = h.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' '), words = text.split(' ').filter((w) => w.length > 1).length;
    const issues = [];
    if (!title) issues.push('Missing <title>'); else if (title.length > 65) issues.push(`Title long (${title.length} chars)`); else if (title.length < 20) issues.push('Title short');
    if (!desc) issues.push('Missing meta description'); else if (desc.length > 160) issues.push(`Description long (${desc.length})`); else if (desc.length < 70) issues.push(`Description short (${desc.length})`);
    if (h1 !== 1) issues.push(`${h1} H1 tags (want 1)`); if (!h2 && !noindex) issues.push('No H2 headings');
    if (!canon) issues.push('No canonical'); if (!og) issues.push('No og:image'); if (noAlt) issues.push(`${noAlt} image(s) without alt`);
    if (!noindex && !inMap.has(p) && smi) issues.push('Not in sitemap'); if (!noindex && words < 250) issues.push(`Thin content (${words} words)`);
    if (new Set(links).size < 5) issues.push('Few internal links');
    const score = Math.max(0, 100 - issues.length * 9);
    return { path: p, title, title_len: title.length, desc_len: desc.length, h1, h2, canonical: !!canon, og, schema, internal_links: new Set(links).size, images: imgs.length, no_alt: noAlt, words, noindex, in_sitemap: inMap.has(p), score, issues };
  }));
  const idx = pages.filter((p) => !p.noindex);
  return json({ ok: true, checked_at: new Date().toISOString(), sitemap: { found: !!smi, urls: inMap.size }, robots: { found: !!robots, sitemap_ref: !!robots && /sitemap/i.test(robots) }, avg: Math.round(idx.reduce((a, p) => a + p.score, 0) / Math.max(1, idx.length)), pages });
}
// ---------- dashboard data ----------
async function v6data(env) {
  const now = new Date().toISOString(), tz = await bizTz(env), off = tzOffsetMin(tz), mod = `${off >= 0 ? '+' : ''}${off} minutes`, today = localDay(tz);
  const [tasks, keywords, content, campaigns, checklist, daily, sources, camp, funnelRaw, conv, uniq, ai, monthly, leadDaily] = await Promise.all([
    all(env, 'SELECT * FROM tasks ORDER BY done, COALESCE(due,\'9999\'), id DESC LIMIT 200'), all(env, 'SELECT * FROM keywords ORDER BY id DESC'), all(env, 'SELECT * FROM content ORDER BY COALESCE(day,\'9999\')'), all(env, 'SELECT * FROM campaigns ORDER BY id DESC'), all(env, 'SELECT * FROM checklist'),
    all(env, `SELECT date(created_at, ?) day, SUM(kind='view') views, SUM(kind LIKE 'conv:%') conv, COUNT(DISTINCT sid) visitors FROM events WHERE created_at>=datetime('now','-31 day') GROUP BY 1 ORDER BY 1`, mod),
    all(env, `SELECT COALESCE(NULLIF(utm_source,''),NULLIF(ref,''),'direct') src, COUNT(*) n FROM events WHERE kind='view' AND day>=date('now','-29 day') GROUP BY 1 ORDER BY n DESC LIMIT 8`),
    all(env, `SELECT utm_campaign c, utm_source s, utm_medium m, SUM(kind='view') views, SUM(kind LIKE 'conv:%') conv, COUNT(DISTINCT sid) visitors FROM events WHERE COALESCE(utm_campaign,'')<>'' GROUP BY 1,2,3 ORDER BY views DESC LIMIT 20`),
    one(env, `SELECT COUNT(DISTINCT sid) a, COUNT(DISTINCT CASE WHEN path LIKE '/pricing%' OR path LIKE '/services%' THEN sid END) b, COUNT(DISTINCT CASE WHEN (path LIKE '/start%' OR path LIKE '/contact%') AND sid IN (SELECT sid FROM events e2 WHERE (e2.path LIKE '/pricing%' OR e2.path LIKE '/services%') AND e2.day>=date('now','-29 day') AND e2.sid IS NOT NULL) THEN sid END) c, COUNT(DISTINCT CASE WHEN kind LIKE 'conv:%' AND sid IN (SELECT sid FROM events e3 WHERE (e3.path LIKE '/start%' OR e3.path LIKE '/contact%') AND e3.day>=date('now','-29 day') AND e3.sid IN (SELECT sid FROM events e2 WHERE (e2.path LIKE '/pricing%' OR e2.path LIKE '/services%') AND e2.day>=date('now','-29 day') AND e2.sid IS NOT NULL)) THEN sid END) d FROM events WHERE day>=date('now','-29 day') AND sid IS NOT NULL`),
    all(env, `SELECT kind, COUNT(*) n FROM events WHERE kind LIKE 'conv:%' AND day>=date('now','-29 day') GROUP BY kind`),
    one(env, `SELECT COUNT(DISTINCT sid) n FROM events WHERE day>=date('now','-29 day')`),
    all(env, 'SELECT q, a, tools, created_at FROM ai_log ORDER BY id DESC LIMIT 8'),
    all(env, `SELECT substr(COALESCE(paid_at,created_at),1,7) m, SUM(CASE WHEN status='paid' THEN amount ELSE 0 END) paid, SUM(CASE WHEN status='open' THEN amount ELSE 0 END) open FROM invoices GROUP BY 1 ORDER BY 1 DESC LIMIT 12`),
    all(env, `SELECT date(created_at, ?) day, COUNT(*) n FROM leads WHERE created_at>=datetime('now','-31 day') GROUP BY 1`, mod),
  ]);
  const notes = [];
  (await all(env, `SELECT name,email,source,created_at FROM leads WHERE created_at>=datetime('now','-2 day') ORDER BY id DESC LIMIT 6`)).forEach((l) => notes.push({ kind: 'lead', title: `New lead: ${l.name || l.email}`, detail: `via ${l.source || 'site'}`, at: l.created_at, href: '#pipeline' }));
  (await all(env, `SELECT name,slot FROM bookings WHERE status='confirmed' AND slot>=? AND slot<=? ORDER BY slot`, now.slice(0, 16), new Date(Date.now() + 864e5 * 2).toISOString().slice(0, 16))).forEach((b) => notes.push({ kind: 'booking', title: `Call with ${b.name}`, detail: b.slot, at: b.slot, href: '#calendar' }));
  (await all(env, `SELECT title,due FROM tasks WHERE done=0 AND due IS NOT NULL AND due<? ORDER BY due LIMIT 6`, now.slice(0, 10))).forEach((t) => notes.push({ kind: 'task', title: `Overdue: ${t.title}`, detail: `due ${t.due}`, at: t.due, href: '#tasks' }));
  (await all(env, `SELECT i.label,i.amount,i.created_at,u.email FROM invoices i JOIN users u ON u.id=i.user_id WHERE i.status='open' AND i.created_at<datetime('now','-7 day') LIMIT 6`)).forEach((i) => notes.push({ kind: 'invoice', title: `Invoice unpaid 7+ days: $${i.amount}`, detail: i.email, at: i.created_at, href: '#invoices' }));
  (await all(env, `SELECT m.project_id, m.body, m.created_at, p.name FROM messages m JOIN projects p ON p.id=m.project_id WHERE m.id IN (SELECT MAX(id) FROM messages GROUP BY project_id) AND m.author NOT IN (${STUDIO_AUTHORS.map((a) => `'${a}'`).join(',')}) LIMIT 6`)).forEach((m) => notes.push({ kind: 'message', title: `Client waiting on a reply: ${m.name}`, detail: m.body.slice(0, 80), at: m.created_at, href: '#projects' }));
  return json({ ok: true, tz, today, tzOffset: off, tasks, keywords, content, campaigns, checklist, ai, monthly, leadDaily, notifications: notes, analytics: { daily, sources, campaigns: camp, funnel: clampFunnel(funnelRaw || {}), conversions: conv, visitors: uniq?.n || 0 } });
}
export async function admin6(a, seg, m, req, env, origin, body) {
  if (a === 'v6' && m === 'GET') return v6data(env);
  if (a === 'seo' && m === 'GET') return seoAudit(env, origin);
  if (m !== 'POST' || !['ai', 'ai-content', 'task', 'keyword', 'content', 'campaign', 'checklist'].includes(seg[1])) return null;
  const d = await body(req, 30000);
  if (a === 'ai') return assistant(env, d);
  if (a === 'ai-content') return contentAI(env, d);
  if (a === 'task') { if (!d.title) return bad('Title required'); await env.DB.prepare('INSERT INTO tasks (title,due,priority,ref) VALUES (?,?,?,?)').bind(clip(d.title, 200), d.due ? clip(d.due, 10) : null, ['low', 'normal', 'high'].includes(d.priority) ? d.priority : 'normal', clip(d.ref, 80)).run(); return json({ ok: true }); }
  if (seg[1] === 'task' && seg[2]) { if (seg[3] === 'delete') await env.DB.prepare('DELETE FROM tasks WHERE id=?').bind(int(seg[2])).run(); else await env.DB.prepare('UPDATE tasks SET done=? WHERE id=?').bind(d.done ? 1 : 0, int(seg[2])).run(); return json({ ok: true }); }
  if (a === 'keyword') { if (!d.keyword) return bad('Keyword required'); if (d.id) await env.DB.prepare('UPDATE keywords SET keyword=?,url=?,target=?,position=?,volume=?,notes=?,updated_at=CURRENT_TIMESTAMP WHERE id=?').bind(clip(d.keyword, 120), clip(d.url, 200), int(d.target) || 10, d.position ? int(d.position) : null, d.volume ? int(d.volume) : null, clip(d.notes, 300), int(d.id)).run(); else await env.DB.prepare('INSERT INTO keywords (keyword,url,target,position,volume,notes) VALUES (?,?,?,?,?,?)').bind(clip(d.keyword, 120), clip(d.url, 200), int(d.target) || 10, d.position ? int(d.position) : null, d.volume ? int(d.volume) : null, clip(d.notes, 300)).run(); return json({ ok: true }); }
  if (seg[1] === 'keyword' && seg[3] === 'delete') { await env.DB.prepare('DELETE FROM keywords WHERE id=?').bind(int(seg[2])).run(); return json({ ok: true }); }
  if (a === 'content') { if (!d.title) return bad('Title required'); const st = ['idea', 'drafting', 'scheduled', 'published'].includes(d.status) ? d.status : 'idea'; if (d.id) await env.DB.prepare('UPDATE content SET title=?,channel=?,day=?,status=?,notes=? WHERE id=?').bind(clip(d.title, 200), clip(d.channel, 30), clip(d.day, 10) || null, st, clip(d.notes, 1000), int(d.id)).run(); else await env.DB.prepare('INSERT INTO content (title,channel,day,status,notes) VALUES (?,?,?,?,?)').bind(clip(d.title, 200), clip(d.channel || 'blog', 30), clip(d.day, 10) || null, st, clip(d.notes, 1000)).run(); return json({ ok: true }); }
  if (seg[1] === 'content' && seg[3] === 'delete') { await env.DB.prepare('DELETE FROM content WHERE id=?').bind(int(seg[2])).run(); return json({ ok: true }); }
  if (a === 'campaign') { const s = (v) => clip(v, 60).trim().toLowerCase().replace(/[^a-z0-9._-]+/g, '-'); if (!d.name || !d.source || !d.medium || !d.campaign) return bad('Name, source, medium and campaign are required'); let u; try { u = new URL(d.url || '/', origin); } catch { return bad('Bad URL'); } u.searchParams.set('utm_source', s(d.source)); u.searchParams.set('utm_medium', s(d.medium)); u.searchParams.set('utm_campaign', s(d.campaign)); if (d.content) u.searchParams.set('utm_content', s(d.content)); await env.DB.prepare('INSERT INTO campaigns (name,source,medium,campaign,content,url) VALUES (?,?,?,?,?,?)').bind(clip(d.name, 120), s(d.source), s(d.medium), s(d.campaign), d.content ? s(d.content) : null, u.toString()).run(); return json({ ok: true, url: u.toString() }); }
  if (seg[1] === 'campaign' && seg[3] === 'delete') { await env.DB.prepare('DELETE FROM campaigns WHERE id=?').bind(int(seg[2])).run(); return json({ ok: true }); }
  if (a === 'checklist') { await env.DB.prepare('INSERT INTO checklist (k,done,note,updated_at) VALUES (?,?,?,CURRENT_TIMESTAMP) ON CONFLICT(k) DO UPDATE SET done=excluded.done, note=COALESCE(excluded.note,note), updated_at=CURRENT_TIMESTAMP').bind(clip(d.k, 60), d.done ? 1 : 0, d.note == null ? null : clip(d.note, 300)).run(); return json({ ok: true }); }
  return null;
}
