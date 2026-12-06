// v8: attachments, brief wizard, availability-driven booking, portal approvals/threads/notifications/reviews
import { json, clip, isEmail, rateLimit, notify, rand, sha, session, STUDIO } from './util.js';
import { createLead } from './leadCapture.js';
import { projectVisible, requestReview, urgentSms } from './phases.js';
import { recordReferralLead } from './growth.js';
import { voiceReady } from './ai/providers.js';
const bad = (m, s = 400) => json({ ok: false, error: m }, s);
const int = (v) => { const n = parseInt(v, 10); return Number.isFinite(n) ? n : 0; };
const MAXF = 1.5 * 1024 * 1024;
const OKEXT = /\.(pdf|png|jpe?g|webp|gif|svg|txt|md|csv|docx?|xlsx?|pptx?|key|pages|numbers|zip|fig|sketch|psd|ai|json|mp4|mov)$/i;
const safeName = (n) => clip(n, 120).replace(/[^\w.\- ]/g, '_') || 'file';
const all = (env, s, ...b) => env.DB.prepare(s).bind(...b).all().then((r) => r.results);
const one = (env, s, ...b) => env.DB.prepare(s).bind(...b).first();
const run = (env, s, ...b) => env.DB.prepare(s).bind(...b).run();
async function bookingByToken(env, hash) {
  try { return { row: await one(env, 'SELECT slot,status,duration,name,topic FROM bookings WHERE join_token_hash=?', hash) }; }
  catch (error) { if (!/no such column|join_token_hash/i.test(String(error?.message || error))) throw error; }
  try { return { row: await one(env, 'SELECT b.slot, b.status, j.duration, b.name, b.topic FROM bookings b JOIN booking_join j ON j.booking_id=b.id WHERE j.join_token_hash=?', hash) }; }
  catch (error) { if (/no such (table|column)/i.test(String(error?.message || error))) return { setup: false }; throw error; }
}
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
  if (p === 'meeting/verify' && m === 'GET') {
    const token = clip(new URL(req.url).searchParams.get('token'), 80);
    if (!/^[a-f0-9]{48}$/i.test(token)) return bad('Meeting link is invalid', 404);
    const found = await bookingByToken(env, await sha(token));
    if (found.setup === false) return bad('Meeting room setup is incomplete. Apply migration 0012_meeting_tokens.', 503);
    const booking = found.row;
    if (!booking || booking.status === 'cancelled' || booking.status === 'done') return bad('Meeting link is invalid or no longer active', 404);
    const start = Date.parse(booking.slot), end = start + Math.max(15, Math.min(60, Number(booking.duration) || 30)) * 60000, now = Date.now(), canJoin = now >= start - 15 * 60000 && now <= end + 15 * 60000;
    return json({ ok: true, can_join: canJoin, slot: booking.slot, opens_at: new Date(start - 15 * 60000).toISOString(), expires_at: new Date(end + 15 * 60000).toISOString() }, 200, { 'cache-control': 'no-store' });
  }
  if (p === 'slots' && m === 'GET') {
    let takenRows;
    try { takenRows = await all(env, "SELECT slot FROM bookings WHERE status!='cancelled'"); }
    catch (error) {
      if (/no such table|D1_ERROR/i.test(String(error?.message || error))) return bad('Scheduling is temporarily unavailable. Please try again shortly.', 503);
      throw error;
    }
    const taken = new Set(takenRows.map((r) => r.slot)), a = await getAvail(env);
    return json({ ok: true, voice_ready: voiceReady(env), tz: a.tz, duration: a.step, slots: (await slots8(env)).filter((s) => !taken.has(s)) }, 200, { 'cache-control': 'no-store' });
  }
  if (p === 'book' && m === 'POST') {
    const d = await body(req); if (d._gotcha) return json({ ok: true });
    const email = clip(d.email, 200).trim().toLowerCase(), name = clip(d.name, 120).trim(), slot = clip(d.slot, 20);
    if (!name || !isEmail(email)) return bad('Name and a valid email are required');
    if (!(await slots8(env)).includes(slot)) return bad('That slot is not available');
    if (!(await rateLimit(env, `book:${ip}`, 4, 3600))) return bad('Too many bookings', 429);
    const joinToken = rand(24), duration = Math.max(15, Math.min(60, Number((await getAvail(env)).step) || 30)), tokenHash = await sha(joinToken);
    try { await run(env, 'INSERT INTO bookings (slot,name,email,topic,notes,join_token_hash,duration) VALUES (?,?,?,?,?,?,?)', slot, name, email, clip(d.topic, 60), clip(d.notes, 1500), tokenHash, duration); }
    catch (error) {
      if (!/no such column|join_token_hash/i.test(String(error?.message || error))) return bad('Sorry, that slot was just taken — pick another', 409);
      try {
        const created = await one(env, 'INSERT INTO bookings (slot,name,email,topic,notes) VALUES (?,?,?,?,?) RETURNING id', slot, name, email, clip(d.topic, 60), clip(d.notes, 1500));
        await run(env, 'INSERT INTO booking_join (booking_id, join_token_hash, duration) VALUES (?,?,?)', created.id, tokenHash, duration);
      } catch (inner) {
        if (/no such table/i.test(String(inner?.message || inner))) return bad('Meeting setup is incomplete. Apply migration 0012_meeting_tokens before accepting bookings.', 503);
        return bad('Sorry, that slot was just taken — pick another', 409);
      }
    }
    const joinUrl = new URL('/meet?token=' + joinToken, req.url).toString();
    await run(env, "INSERT INTO leads (name,email,source,note,stage) VALUES (?,?,'booking',?,'call')", name, email, `Call ${slot}: ${clip(d.topic, 60)} ${clip(d.notes, 300)}`);
    await linkAtt(env, d.attachments, 'booking', email);
    await notify(env, `New discovery meeting booked ${slot}`, `${name} <${email}>\n${d.topic || ''}\n${d.notes || ''}\n\nPrivate room: ${joinUrl}`);
    await notify(env, 'Your Valetrace discovery meeting is confirmed', `Hi ${name},\n\nYour discovery meeting is confirmed for ${slot} (UTC). Join the private voice room shortly before the scheduled time: ${joinUrl}\n\nThe room opens 15 minutes before the meeting and closes 15 minutes after the booked duration.\n\n— Valetrace`, email);
    return json({ ok: true, slot, join_url: joinUrl });
  }
  if (p === 'brief' && m === 'POST') {
    const d = await body(req, 30000); if (d._gotcha) return json({ ok: true });
    const feats = (Array.isArray(d.features) ? d.features : []).slice(0, 30).map((x) => clip(x, 60)), e = d.estimate || {};
    const est = e.low ? `$${int(e.low).toLocaleString('en-US')}–$${int(e.high).toLocaleString('en-US')} · ~${int(e.weeks)} weeks` : '';
    const build = clip(d.build_type || d.service, 80);
    const budget = clip(d.budget_range || d.budget, 40);
    const desc = [d.industry ? 'Industry: ' + clip(d.industry, 60) : '', clip(d.message || d.description, 5000), feats.length ? 'Features: ' + feats.join(', ') : '', d.pages ? 'Pages/screens: ' + int(d.pages) : '', d.goal ? 'Goal: ' + clip(d.goal, 200) : ''].filter(Boolean).join('\n');
    const made = await createLead(env, {
      name: d.name, email: d.email, phone: d.phone, source: 'start', build_type: build, budget_range: budget,
      message: desc, note: `${build} · ${budget} · ${est} · ${desc.slice(0, 240)}`, idem_key: d.idem_key,
    }, { rate: { key: `brief:${ip}`, limit: 5, window: 3600 } });
    if (made.error) return bad(made.error, made.status);
    if (made.duplicate) return json({ ok: true, id: made.id, duplicate: true });
    try { await recordReferralLead(env, { code: d.referral, email: made.lead.email, leadId: made.id }); } catch { /* a bad referral never blocks the brief */ }
    const q = await one(env, 'INSERT INTO quotes (name,email,company,package,budget,timeline,description,existing,estimate,ip) VALUES (?,?,?,?,?,?,?,?,?,?) RETURNING id', made.lead.name, made.lead.email, clip(d.company, 120), build, budget, clip(d.timeline, 40), desc, clip(d.existing, 300), est, ip);
    await run(env, 'UPDATE leads SET ref=? WHERE id=?', 'q:' + q.id, made.id);
    const n = await linkAtt(env, d.attachments, 'quote', String(q.id));
    const mail = await notify(env, `New project brief: ${made.lead.name} (${build})`, `${made.lead.name} <${made.lead.email}> ${d.company || ''}\nPhone: ${made.lead.phone || '—'}\nService: ${build}\nBudget: ${budget}\nTimeline: ${d.timeline}\nEstimate shown: ${est}\nAttachments: ${n}\n\n${desc}`);
    await notify(env, 'We received your project brief', `Hi ${made.lead.name},\n\nThanks — your brief is in. The instant estimate you saw was ${est || 'not calculated'}; it is a range, not a quote. We will reply within 1 business day with questions and a fixed price. Nothing is billed until you accept a written proposal.\n\n— Valetrace`, made.lead.email);
    return json({ ok: true, id: made.id, quote_id: q.id, attachments: n, email: mail });
  }
  // ---- portal (client session) ----
  if (seg[0] === 'projects' && seg[2] === 'thread' && m === 'POST') {
    const s = await session(req, env, true); if (!s) return bad('Unauthorized', 401);
    const pid = int(seg[1]); if (!(await projectVisible(env, s.user_id, pid))) return bad('Not found', 404);
    if (!(await rateLimit(env, `msg:${s.user_id}`, 30, 3600))) return bad('Slow down', 429);
    const fd = await req.formData(), b = clip(fd.get('body'), 4000).trim(), f = fd.get('file'), par = int(fd.get('parent_id'));
    if (!b && !(f && typeof f !== 'string' && f.size)) return bad('Write a message or attach a file');
    let fid = null; try { if (f && typeof f !== 'string' && f.size) fid = await putProjectFile(env, pid, f, 'client'); } catch (e) { return bad(e.message); }
    await run(env, 'INSERT INTO messages (project_id,author,body,parent_id,file_id) VALUES (?,?,?,?,?)', pid, s.name || s.email, b || '(attached a file)', par || null, fid);
    const urgent = fd.get('urgent');
    await notify(env, urgent ? 'Urgent client message' : 'New client message', `${s.email} on project ${pid}:\n\n${b}${fid ? '\n[file attached]' : ''}`);
    if (urgent) await urgentSms(env, `Urgent message from ${s.email} on project ${pid}: ${b || 'file attached'}`);
    return json({ ok: true });
  }
  if (seg[0] === 'deliverables' && seg[2] === 'decide' && m === 'POST') {
    const s = await session(req, env, true); if (!s) return bad('Unauthorized', 401);
    const d = await body(req), st = d.status === 'approved' ? 'approved' : d.status === 'changes' ? 'changes' : '';
    if (!st) return bad('Choose approve or request changes'); if (st === 'changes' && !clip(d.comment).trim()) return bad('Tell us what to change');
    const dl = await one(env, 'SELECT * FROM deliverables WHERE id=?', int(seg[1])); if (!dl || !(await projectVisible(env, s.user_id, dl.project_id))) return bad('Not found', 404);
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
    const [attachments, deliverables, reviews, avail] = await Promise.all([
      all(env, 'SELECT id,ctx,ref,name,size,type,created_at FROM attachments ORDER BY id DESC LIMIT 300'), all(env, 'SELECT * FROM deliverables ORDER BY id DESC'),
      all(env, 'SELECT r.*, u.email, p.name project FROM reviews r JOIN users u ON u.id=r.user_id LEFT JOIN projects p ON p.id=r.project_id ORDER BY r.id DESC'),
      getAvail(env)]);
    return json({ ok: true, attachments, deliverables, reviews, avail, preview: (await slots8(env)).slice(0, 12) });
  }
  if (seg[1] === 'att' && m === 'GET') { const f = await one(env, 'SELECT * FROM attachments WHERE id=?', int(seg[2])); return f ? sendBlob(f) : bad('Not found', 404); }
  if (m !== 'POST' || !['att', 'avail', 'deliverable', 'review', 'review-request', 'thread'].includes(seg[1])) return null;
  if (seg[1] === 'att') { await run(env, 'DELETE FROM attachments WHERE id=?', int(seg[2])); return json({ ok: true }); }
  if (seg[1] === 'thread' || seg[1] === 'deliverable') {
    const fd = await req.formData(), pid = int(fd.get('project_id')), pj = await one(env, 'SELECT * FROM projects WHERE id=?', pid); if (!pj) return bad('Project required');
    const f = fd.get('file'); let fid = null; try { if (f && typeof f !== 'string' && f.size) fid = await putProjectFile(env, pid, f, 'studio-' + seg[1]); } catch (e) { return bad(e.message); }
    if (seg[1] === 'thread') {
      const b = clip(fd.get('body'), 4000).trim(); if (!b && !fid) return bad('Message or file required');
      await run(env, 'INSERT INTO messages (project_id,author,body,parent_id,file_id) VALUES (?,?,?,?,?)', pid, STUDIO, b || '(attached a file)', int(fd.get('parent_id')) || null, fid);
      await run(env, 'INSERT INTO notifications (user_id,title,body,href) VALUES (?,?,?,?)', pj.user_id, 'New message from Valetrace', b.slice(0, 140), '#p' + pid);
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
    const r = await requestReview(env, int(d.project_id));
    if (r.error) return bad(r.error, r.status || 400);
    if (r.duplicate) return bad('Already requested');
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
