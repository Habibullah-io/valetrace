// Valetrace platform API: auth, portal, proposals, invoices, files, booking, CMS, newsletter, analytics, admin CRM
import { admin6 } from '../_lib/admin6.js';
import { public7, admin7 } from '../_lib/v7.js';
import { public8, admin8, portal8 } from '../_lib/v8.js';
import { onRequestGet as adminData } from './admin/data.js';
import { adminGuard } from '../_lib/util.js';
import { json, ipOf, cookies, rateLimit, clip, isEmail, authed, notify, rand, sha, session, body, cleanName, NAME_ERR, upsertUser as upsertUserRow, STUDIO, STUDIO_AUTHORS, timingSafeEqualStr } from '../_lib/util.js';
import { magicLink } from '../_lib/mail.js';
import { public15, admin15, hintCookie, careForUser } from '../_lib/v15.js';
import { acceptProposal, applyStripeEvent, advanceMilestone, clientApproveMilestone, clientAsk, portalExtras, savePresale, recordDeployment, handleDeployHook, saveTyping, savePrefs, notificationSnapshot, checkUptime, startCareCheckout, fileLink, openFileToken, applyLaunch, audit, projectVisible, reviseProposal } from '../_lib/phases.js';
import { clientApproveBlueprint } from '../_lib/blueprint.js';
import { adminVT, portalVT, publicVT } from '../_lib/valetrace.js';
import { milestonesFor, packageKey, LEAD_STAGES } from '../_lib/workflow.js';
import { describeHealth, migrateLargeFiles, openaiSelfTest, resendSelfTest, storeAttachment, stripeSelfTest, xaiSelfTest, R2_FILE_MAX } from '../_lib/golive.js';
import { anonymizeExcerpt, runDigests } from '../_lib/phase4.js';
import { endHandoverSession, handoverPayload, noteHandoverQuestion, recordHandoverAction, saveFeatureMap, startHandoverSession } from '../_lib/handover.js';
import { followupAllowed, followupEmail } from '../_lib/alex4.js';
import { adminMeet, publicMeet } from '../_lib/meetings.js';
import { voiceReady } from '../_lib/ai/providers.js';
import { devLoginAllowed, meetStartGate, safeNext, verifyRedirect } from '../_lib/authgate.js';

const now = () => Math.floor(Date.now() / 1000);
const bad = (m, s = 400) => json({ ok: false, error: m }, s);
const int = (v) => { const n = parseInt(v, 10); return Number.isFinite(n) ? n : 0; };
const MAX_FILE = 1.5 * 1024 * 1024; // D1 fallback cap; R2 (FILES binding) allows 32MB
const STAGES = LEAD_STAGES;

async function upsertUser(env, email, name = '', company = '') {
  return upsertUserRow(env, email, name, company);
}
const studioIn = STUDIO_AUTHORS.map((a) => `'${a}'`).join(',');
async function hmac(secret, msg) {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return [...new Uint8Array(await crypto.subtle.sign('HMAC', k, new TextEncoder().encode(msg)))].map((b) => b.toString(16).padStart(2, '0')).join('');
}
async function ownsProject(env, uid, pid) { return projectVisible(env, uid, pid); }
async function saveFile(env, pid, f, by, milestoneId = 0) {
  if (!f || typeof f === 'string' || !f.size) throw new Error('No file');
  const lim = env.FILES ? R2_FILE_MAX : MAX_FILE; if (f.size > lim) throw new Error(`File too large (max ${Math.round(lim / 1048576 * 10) / 10}MB)`);
  const name = clip(f.name, 120).replace(/[^\w.\- ]/g, '_').replace(/^\.+/, '_') || 'file', buf = await f.arrayBuffer(), mid = milestoneId > 0 ? milestoneId : null;
  const stored = await storeAttachment(env, { key: `p${pid}/${rand(8)}-${name}`, bytes: buf, type: f.type, size: f.size });
  if (stored.error) throw new Error(stored.error);
  const put = async (store, data) => {
    if (!mid) return false;
    try {
      if (store.startsWith('r2:')) await env.DB.prepare('INSERT INTO files (project_id,name,size,type,store,uploaded_by,milestone_id) VALUES (?,?,?,?,?,?,?)').bind(pid, name, f.size, f.type, store, by, mid).run();
      else await env.DB.prepare('INSERT INTO files (project_id,name,size,type,store,data,uploaded_by,milestone_id) VALUES (?,?,?,?,?,?,?,?)').bind(pid, name, f.size, f.type, store, data, by, mid).run();
      return true;
    } catch (e) { if (!/no such column/i.test(String(e && e.message || e))) throw e; return false; }
  };
  if (stored.store.startsWith('r2:')) {
    if (await put(stored.store)) return;
    await env.DB.prepare('INSERT INTO files (project_id,name,size,type,store,uploaded_by) VALUES (?,?,?,?,?,?)').bind(pid, name, f.size, f.type, stored.store, by).run();
  } else {
    if (await put('d1', stored.data)) return;
    await env.DB.prepare('INSERT INTO files (project_id,name,size,type,store,data,uploaded_by) VALUES (?,?,?,?,?,?,?)').bind(pid, name, f.size, f.type, 'd1', stored.data, by).run();
  }
}
async function sendFile(env, id) {
  const f = await env.DB.prepare('SELECT * FROM files WHERE id=?').bind(id).first(); if (!f) return bad('Not found', 404);
  let data = f.data; if (f.store?.startsWith('r2:')) { let o = null; try { o = await env.FILES?.get(f.store.slice(3)); } catch { o = null; } if (!o) return bad(f.data ? 'Stored copy is unavailable' : 'File storage is briefly unavailable', 404); data = o.body; }
  else data = new Uint8Array(data);
  const rawType = String(f.type || '').split(';')[0].trim().toLowerCase();
  const unsafeType = /^(?:text\/html|image\/svg\+xml|application\/xhtml\+xml|text\/javascript|application\/javascript|text\/xml|application\/xml)$/.test(rawType);
  const safeName = String(f.name || 'file').replace(/["\r\n\\]/g, '_');
  return new Response(data, { headers: { 'content-type': (!rawType || unsafeType) ? 'application/octet-stream' : rawType, 'content-disposition': `attachment; filename="${safeName}"`, 'x-content-type-options': 'nosniff', 'cache-control': 'private, no-store' } });
}
async function portalData(env, uid) {
  const q = (s, ...b) => env.DB.prepare(s).bind(...b).all().then((r) => r.results);
  let proposals;
  try { proposals = await q("SELECT * FROM proposals WHERE (user_id=? OR id IN (SELECT j.proposal_id FROM projects j JOIN project_members m ON m.project_id=j.id WHERE m.user_id=?)) AND COALESCE(status,'sent') <> 'draft' ORDER BY id DESC", uid, uid); }
  catch { proposals = await q("SELECT * FROM proposals WHERE user_id=? AND COALESCE(status,'sent') <> 'draft' ORDER BY id DESC", uid); }
  let projects;
  try { projects = await q('SELECT * FROM projects WHERE user_id=? OR id IN (SELECT project_id FROM project_members WHERE user_id=?) ORDER BY id DESC', uid, uid); }
  catch { projects = await q('SELECT * FROM projects WHERE user_id=? ORDER BY id DESC', uid); }
  let invoices;
  try { invoices = await q('SELECT id,project_id,label,amount,status,paid_at,created_at,kind FROM invoices WHERE user_id=? ORDER BY id DESC', uid); }
  catch { invoices = await q('SELECT id,project_id,label,amount,status,paid_at,created_at FROM invoices WHERE user_id=? ORDER BY id DESC', uid); }
  for (const p of projects) {
    p.milestones = await q('SELECT * FROM milestones WHERE project_id=? ORDER BY ord', p.id);
    p.messages = await q('SELECT * FROM messages WHERE project_id=? ORDER BY id', p.id);
    try { p.files = await q('SELECT id,name,size,uploaded_by,created_at,milestone_id FROM files WHERE project_id=? ORDER BY id DESC', p.id); }
    catch { p.files = await q('SELECT id,name,size,uploaded_by,created_at FROM files WHERE project_id=? ORDER BY id DESC', p.id); }
  }
  return { proposals, projects, invoices };
}

async function handle(ctx) {
  const { request: req, env, params } = ctx;
  const waitUntil = typeof ctx.waitUntil === 'function' ? ctx.waitUntil.bind(ctx) : (p) => p;
  const url = new URL(req.url), m = req.method, seg = [].concat(params.path || []), p = seg.join('/'), ip = ipOf(req), origin = url.origin;
  try {
    // ---------- public ----------
    { const rvt = await publicVT(p, seg, m, req, env, ip, body, origin, waitUntil); if (rvt) return rvt; }
    { const r15 = await public15(p, seg, m, req, env, ip, body); if (r15) return r15; }
    if (p === 'meet/start' && m === 'POST') { const g = await meetStartGate(req, env); if (g) return g; }
    { const rMeet = await publicMeet(p, m, req, env, ip, body); if (rMeet) return rMeet; }
    { const r8 = await public8(p, m, req, env, ip, body); if (r8) return r8; }
    if (p === 'auth/request' && m === 'POST') {
      const d = await body(req), email = clip(d.email, 200).trim().toLowerCase();
      if (!isEmail(email)) return bad('Enter a valid email');
      if (!(await rateLimit(env, `auth:${ip}`, 5, 900)) || !(await rateLimit(env, `authe:${email}`, 3, 900))) return bad('Too many requests, try again in 15 minutes', 429);
      // New and returning clients both get a link; the account is created when the link is opened (upsertUser in auth/verify).
      const u = await env.DB.prepare('SELECT id FROM users WHERE email=?').bind(email).first(), next = safeNext(d.next);
      if (u) await magicLink(env, origin, email, 'Your Valetrace sign-in link', 'Here is your sign-in link for your Valetrace client room.', next);
      else await magicLink(env, origin, email, 'Open your Valetrace client room', 'Welcome to Valetrace. Use this link to open your client room. No password needed.', next);
      return json({ ok: true, mode: env.RESEND_API_KEY ? 'email' : 'dev' }); // same answer whether or not the account exists
    }
    if (p === 'auth/config' && m === 'GET') return json({ ok: true, devEmail: devLoginAllowed(env, url) }, 200, { 'cache-control': 'no-store' });
    if (p === 'auth/dev' && m === 'POST') {
      // DEV_EMAIL_LOGIN=1 keeps email-only sign-in for local development.
      // When the flag is off this route is hidden and /api/auth/request sends a one-time link (30 minutes, single use) through Resend.
      // Never on a production host (valetrace.com, or PRODUCTION_HOST), even if the flag is left on.
      if (!devLoginAllowed(env, url)) return bad('Not found', 404);
      const d = await body(req), email = clip(d.email, 200).trim().toLowerCase();
      if (!isEmail(email)) return bad('Enter a valid email');
      if (!(await rateLimit(env, `authd:${ip}`, 20, 900))) return bad('Too many requests, try again in 15 minutes', 429);
      let nm = ''; if (d.name) { nm = cleanName(d.name); if (!nm) return bad(NAME_ERR); }
      const u = await upsertUser(env, email, nm), st = rand(32), csrf = rand(16);
      await env.DB.prepare('INSERT INTO sessions (hash,user_id,csrf,exp) VALUES (?,?,?,?)').bind(await sha(st), u.id, csrf, now() + 7 * 86400).run();
      const h = new Headers({ 'content-type': 'application/json', 'cache-control': 'no-store' }); h.append('set-cookie', `vs_sess=${st}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${7 * 86400}`); h.append('set-cookie', hintCookie(cleanName(u.name) || '1', 7 * 86400));
      return new Response(JSON.stringify({ ok: true, needName: !cleanName(u.name) }), { status: 200, headers: h });
    }
    if (p === 'auth/verify' && m === 'GET') {
      const t = url.searchParams.get('t') || '', h = await sha(t);
      const r = await env.DB.prepare('SELECT * FROM magic WHERE hash=?').bind(h).first();
      if (!r || r.used || r.exp < now()) return Response.redirect(origin + '/portal?e=expired', 302);
      await env.DB.prepare('UPDATE magic SET used=1, dev_link=NULL WHERE hash=?').bind(h).run();
      const u = await upsertUser(env, r.email), st = rand(32), csrf = rand(16);
      await env.DB.prepare('INSERT INTO sessions (hash,user_id,csrf,exp) VALUES (?,?,?,?)').bind(await sha(st), u.id, csrf, now() + 14 * 86400).run();
      const hh = new Headers({ location: verifyRedirect(url.searchParams.get('next')), 'cache-control': 'no-store' }); hh.append('set-cookie', `vs_sess=${st}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${14 * 86400}`); hh.append('set-cookie', hintCookie(cleanName(u.name) || '1', 14 * 86400));
      return new Response(null, { status: 302, headers: hh });
    }
    if (p === 'auth/logout' && m === 'POST') {
      const s = await session(req, env, true); if (s) await env.DB.prepare('DELETE FROM sessions WHERE user_id=? AND csrf=?').bind(s.user_id, s.csrf).run();
      const h = new Headers({ 'content-type': 'application/json' }); h.append('set-cookie', 'vs_sess=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0'); h.append('set-cookie', hintCookie('', 0));
      return new Response(JSON.stringify({ ok: true }), { status: 200, headers: h });
    }
    if (p === 'me' && m === 'GET') {
      const s = await session(req, env); if (!s) return json({ ok: false, error: 'Signed out' }, 401, { 'set-cookie': hintCookie('', 0) });
      if (!env.DEMO) {
        try { await env.DB.prepare(`UPDATE messages SET read_at=CURRENT_TIMESTAMP WHERE author IN (${studioIn}) AND read_at IS NULL AND project_id IN (SELECT id FROM projects WHERE user_id=? OR id IN (SELECT project_id FROM project_members WHERE user_id=?))`).bind(s.user_id, s.user_id).run(); }
        catch { try { await env.DB.prepare(`UPDATE messages SET read_at=CURRENT_TIMESTAMP WHERE author IN (${studioIn}) AND read_at IS NULL AND project_id IN (SELECT id FROM projects WHERE user_id=?)`).bind(s.user_id).run(); } catch { /* read_at arrives with migration 0008 */ } }
      }
      const vn = cleanName(s.name);
      const data = await portal8(env, s.user_id, await portalData(env, s.user_id));
      try { await portalVT(env, s.user_id, data); } catch { data.vt = { blueprints: [], draftPending: false, buildLog: {}, checks: {}, qa: {}, qaItems: {}, mobile: {}, readiness: {}, changeRequests: {}, approvalComments: {}, referrals: [], github: {}, refCode: null, loadError: true }; }
      waitUntil(runDigests(env, { userId: s.user_id }).catch(() => {}));
      return json({ ok: true, care: await careForUser(env, s.user_id), user: { email: s.email, name: vn || '', rawName: s.name || '', company: s.company, needName: !vn }, csrf: s.csrf, payments: !!env.STRIPE_SECRET_KEY, ...data, ...(await portalExtras(env, s.user_id)) }, 200, { 'cache-control': 'no-store' });
    }
    if (p === 'me/prefs' && m === 'POST') {
      const s = await session(req, env, true); if (!s) return bad('Unauthorized', 401);
      const d = await body(req), r = await savePrefs(env, s.user_id, d);
      return r.error ? bad(r.error, r.status) : json(r);
    }
    if (p === 'notifications/stream' && m === 'GET') {
      const s = await session(req, env); if (!s) return bad('Unauthorized', 401);
      const rows = await notificationSnapshot(env, s.user_id);
      return new Response(`retry: 86400000\ndata: ${JSON.stringify({ notifications: rows })}\n\n`, { headers: { 'content-type': 'text/event-stream', 'cache-control': 'no-store' } });
    }
    if (seg[0] === 'proposals' && seg[2] === 'accept' && m === 'POST') {
      const s = await session(req, env, true); if (!s) return bad('Unauthorized', 401);
      let kind = null;
      try { kind = (await env.DB.prepare('SELECT kind FROM proposals WHERE id=?').bind(int(seg[1])).first())?.kind; } catch { /* kind arrives with migration 0010 */ }
      const r = kind === 'blueprint'
        ? await clientApproveBlueprint(env, { userId: s.user_id, email: s.email, proposalId: int(seg[1]), version: (await body(req)).version, waitUntil, origin })
        : await acceptProposal(env, { userId: s.user_id, email: s.email, proposalId: int(seg[1]) });
      return r.error ? bad(r.error, r.status) : json(r);
    }
    if (seg[0] === 'proposals' && seg[2] === 'decline' && m === 'POST') {
      const s = await session(req, env, true); if (!s) return bad('Unauthorized', 401);
      await env.DB.prepare("UPDATE proposals SET status='declined' WHERE id=? AND user_id=? AND status='sent'").bind(int(seg[1]), s.user_id).run(); return json({ ok: true });
    }
    if (seg[0] === 'projects' && seg[2] === 'messages' && m === 'POST') {
      const s = await session(req, env, true); if (!s) return bad('Unauthorized', 401);
      const pid = int(seg[1]); if (!(await ownsProject(env, s.user_id, pid))) return bad('Not found', 404);
      if (!(await rateLimit(env, `msg:${s.user_id}`, 30, 3600))) return bad('Slow down', 429);
      const b = clip((await body(req)).body, 4000).trim(); if (!b) return bad('Empty message');
      await env.DB.prepare('INSERT INTO messages (project_id,author,body) VALUES (?,?,?)').bind(pid, s.name || s.email, b).run();
      await notify(env, 'New client message', `${s.email} on project ${pid}:\n\n${b}`); return json({ ok: true });
    }
    if (seg[0] === 'projects' && seg[2] === 'handover') {
      const writing = m === 'POST';
      const s = await session(req, env, writing); if (!s) return bad('Unauthorized', 401);
      const pid = int(seg[1]); if (!(await ownsProject(env, s.user_id, pid))) return bad('Not found', 404);
      if (!writing && seg.length === 3) {
        const r = await handoverPayload(env, pid);
        return r.error ? bad(r.error, r.status) : json({ ...r, csrf: s.csrf });
      }
      if (writing && seg.length === 3) {
        if (!(await rateLimit(env, `ho:${s.user_id}`, 20, 3600))) return bad('Slow down', 429);
        const r = await startHandoverSession(env, pid, s.email || s.name || 'client');
        return r.error ? bad(r.error, r.status) : json(r);
      }
      if (writing && seg[3] === 'action') {
        if (!(await rateLimit(env, `hoa:${s.user_id}`, 240, 3600))) return bad('Slow down', 429);
        const d = await body(req);
        const r = await recordHandoverAction(env, { projectId: pid, sessionId: int(d.session_id), action: { name: d.name, path: d.path, selector_or_label: d.selector_or_label, id: d.id }, actor: s.email || 'alex' });
        return r.error ? bad(r.error, r.status || 403) : json(r);
      }
      if (writing && seg[3] === 'question') {
        if (!(await rateLimit(env, `hoq:${s.user_id}`, 20, 3600))) return bad('Slow down', 429);
        const r = await noteHandoverQuestion(env, { projectId: pid, userId: s.user_id, question: (await body(req)).question });
        return r.error ? bad(r.error, r.status) : json(r);
      }
      if (writing && seg[3] === 'end') {
        if (!(await rateLimit(env, `hoe:${s.user_id}`, 20, 3600))) return bad('Slow down', 429);
        const d = await body(req, 60000);
        const r = await endHandoverSession(env, { projectId: pid, sessionId: int(d.session_id), userId: s.user_id, questions: d.questions || [], transcript: d.transcript || [], actor: s.email || 'client' });
        return r.error ? bad(r.error, r.status) : json(r);
      }
    }
    if (seg[0] === 'projects' && seg[2] === 'files' && m === 'POST') {
      const s = await session(req, env, true); if (!s) return bad('Unauthorized', 401);
      const pid = int(seg[1]); if (!(await ownsProject(env, s.user_id, pid))) return bad('Not found', 404);
      if (!(await rateLimit(env, `up:${s.user_id}`, 20, 3600))) return bad('Slow down', 429);
      const fd = await req.formData();
      await saveFile(env, pid, fd.get('file'), 'client', int(fd.get('milestone_id'))); return json({ ok: true });
    }
    if (seg[0] === 'projects' && seg[2] === 'ai' && m === 'POST') {
      const s = await session(req, env, true); if (!s) return bad('Unauthorized', 401);
      if (!(await rateLimit(env, `ai:${s.user_id}`, 40, 86400))) return bad('Slow down', 429);
      const r = await clientAsk(env, { userId: s.user_id, projectId: int(seg[1]), message: (await body(req)).message });
      return r.error ? json({ ok: false, error: r.error, credits: r.credits || null }, r.status) : json(r);
    }
    if (seg[0] === 'projects' && seg[2] === 'typing' && m === 'POST') {
      const s = await session(req, env, true); if (!s) return bad('Unauthorized', 401);
      if (!(await ownsProject(env, s.user_id, int(seg[1])))) return bad('Not found', 404);
      return json(await saveTyping(env, int(seg[1]), 'client'));
    }
    if (seg[0] === 'milestones' && seg[2] === 'approve' && m === 'POST') {
      const s = await session(req, env, true); if (!s) return bad('Unauthorized', 401);
      const r = await clientApproveMilestone(env, s.user_id, int(seg[1]));
      return r.error ? bad(r.error, r.status) : json(r);
    }
    if (seg[0] === 'care' && seg[2] === 'subscribe' && m === 'POST') {
      const s = await session(req, env, true); if (!s) return bad('Unauthorized', 401);
      const r = await startCareCheckout(env, origin, { id: s.user_id, email: s.email }, int(seg[1]));
      return r.error ? bad(r.error, r.status) : json(r);
    }
    if (seg[0] === 'files' && seg[2] === 'link' && m === 'POST') {
      const s = await session(req, env, true); if (!s) return bad('Unauthorized', 401);
      if (!(await rateLimit(env, `fl:${s.user_id}`, 30, 3600))) return bad('Slow down', 429);
      const r = await fileLink(env, s.user_id, int(seg[1]), origin, now());
      return r.error ? bad(r.error, r.status) : json(r);
    }
    if (seg[0] === 'files' && m === 'GET') {
      const id = int(seg[1]);
      const token = url.searchParams.get('t');
      if (token) return (await openFileToken(env, token, id, now())) ? sendFile(env, id) : bad('This link has expired', 401);
      if (await authed(req, env)) return sendFile(env, id);
      const s = await session(req, env); if (!s) return bad('Unauthorized', 401);
      let f = null;
      try { f = await env.DB.prepare('SELECT f.id FROM files f JOIN projects p ON p.id=f.project_id WHERE f.id=? AND (p.user_id=? OR p.id IN (SELECT project_id FROM project_members WHERE user_id=?))').bind(id, s.user_id, s.user_id).first(); }
      catch { f = await env.DB.prepare('SELECT f.id FROM files f JOIN projects p ON p.id=f.project_id WHERE f.id=? AND p.user_id=?').bind(id, s.user_id).first(); }
      return f ? sendFile(env, id) : bad('Not found', 404);
    }
    if (seg[0] === 'invoices' && seg[2] === 'pay' && m === 'POST') {
      const s = await session(req, env, true); if (!s) return bad('Unauthorized', 401);
      const inv = await env.DB.prepare('SELECT * FROM invoices WHERE id=? AND user_id=?').bind(int(seg[1]), s.user_id).first();
      if (!inv) return bad('Not found', 404); if (inv.status === 'paid') return bad('Already paid');
      if (!env.STRIPE_SECRET_KEY) return bad('Online payments are not configured yet. we will send bank details by email, or add STRIPE_SECRET_KEY.', 501);
      const f = new URLSearchParams({ mode: 'payment', customer_email: s.email, success_url: `${origin}/portal?paid=${inv.id}`, cancel_url: `${origin}/portal`, 'line_items[0][quantity]': '1', 'line_items[0][price_data][currency]': 'usd', 'line_items[0][price_data][unit_amount]': String(inv.amount * 100), 'line_items[0][price_data][product_data][name]': inv.label, 'metadata[invoice_id]': String(inv.id) });
      const r = await fetch('https://api.stripe.com/v1/checkout/sessions', { method: 'POST', headers: { authorization: `Bearer ${env.STRIPE_SECRET_KEY}`, 'content-type': 'application/x-www-form-urlencoded' }, body: f });
      const j = await r.json(); if (!r.ok) return bad('Stripe error: ' + (j.error?.message || r.status), 502);
      await env.DB.prepare('UPDATE invoices SET stripe_session=? WHERE id=?').bind(j.id, inv.id).run();
      return json({ ok: true, url: j.url });
    }
    if (p === 'stripe/webhook' && m === 'POST') {
      if (!env.STRIPE_WEBHOOK_SECRET) return bad('Webhook not configured', 501);
      const raw = await req.text(), parts = (req.headers.get('stripe-signature') || '').split(',').map((x) => x.trim().split('='));
      const sigT = parts.find(([k]) => k === 't')?.[1] || '', sigV1s = parts.filter(([k]) => k === 'v1').map(([, v]) => v || '');
      const expectedSig = sigT ? await hmac(env.STRIPE_WEBHOOK_SECRET, `${sigT}.${raw}`) : '';
      if (!sigT || Math.abs(now() - int(sigT)) > 300 || !sigV1s.some((v) => timingSafeEqualStr(expectedSig, v))) return bad('Bad signature', 400);
      const ev = JSON.parse(raw);
      return json(await applyStripeEvent(env, ev));
    }
    { const r7 = await public7(p, m, req, env, ip, body); if (r7) return r7; }
    if (p === 'subscribe' && m === 'POST') {
      const d = await body(req), email = clip(d.email, 200).trim().toLowerCase(); if (d._gotcha) return json({ ok: true });
      if (!isEmail(email)) return bad('Enter a valid email');
      if (!(await rateLimit(env, `sub:${ip}`, 5, 3600))) return bad('Too many requests', 429);
      await env.DB.prepare('INSERT OR IGNORE INTO subscribers (email,source) VALUES (?,?)').bind(email, clip(d.source, 40)).run();
      return json({ ok: true });
    }
    if (p === 'track' && m === 'POST') {
      const d = await body(req, 2000); if (!(await rateLimit(env, `tr:${ip}`, 120, 3600))) return json({ ok: true });
      const ref = (() => { try { return new URL(d.ref).hostname; } catch { return ''; } })();
      const k = String(d.kind || 'view'); const kind = k === 'view' ? 'view' : /^conv:[a-z]{2,12}$/.test(k) ? k : 'view'; const u = d.utm || {};
      const variant = clip(d.variant, 40) || null;
      try {
        await env.DB.prepare('INSERT INTO events (day,path,ref,kind,sid,utm_source,utm_medium,utm_campaign,variant) VALUES (?,?,?,?,?,?,?,?,?)').bind(new Date().toISOString().slice(0, 10), clip(d.path, 200), ref === url.hostname ? '' : ref, kind, clip(d.sid, 40) || null, clip(u.source, 60) || null, clip(u.medium, 60) || null, clip(u.campaign, 80) || null, variant).run();
      } catch {
        await env.DB.prepare('INSERT INTO events (day,path,ref,kind,sid,utm_source,utm_medium,utm_campaign) VALUES (?,?,?,?,?,?,?,?)').bind(new Date().toISOString().slice(0, 10), clip(d.path, 200), ref === url.hostname ? '' : ref, kind, clip(d.sid, 40) || null, clip(u.source, 60) || null, clip(u.medium, 60) || null, clip(u.campaign, 80) || null).run();
      }
      return json({ ok: true });
    }
    if (p === 'presale' && m === 'POST') {
      if (!(await rateLimit(env, `pre:${ip}`, 30, 3600))) return bad('Too many requests', 429);
      return json(await savePresale(env, await body(req)));
    }
    if (p === 'deployments/hook' && m === 'POST') {
      const r = await handleDeployHook(env, await body(req), req.headers.get('x-deploy-token') || '');
      return r.error ? bad(r.error, r.status) : json(r);
    }
    if (p === 'proof' && m === 'GET') {
      let rows = [];
      try { rows = (await env.DB.prepare("SELECT summary, ci_status, visible, human_reviewed, internal FROM build_log WHERE visible=1 AND human_reviewed=1 AND COALESCE(internal,0)=0 AND summary!='' ORDER BY id DESC LIMIT 12").all()).results || []; }
      catch { rows = []; }
      const excerpts = rows.map(anonymizeExcerpt).filter(Boolean).slice(0, 6);
      return json({ ok: true, excerpts, placeholder: excerpts.length === 0, label: excerpts.length ? '' : 'Concept placeholder. No consented build excerpts yet.' }, 200, { 'cache-control': 'public, max-age=60' });
    }
    if (p === 'unsubscribe' && m === 'GET') {
      const token = clip(url.searchParams.get('t'), 80);
      if (!token) return bad('Missing token');
      try { await env.DB.prepare("UPDATE followups SET status='unsubscribed' WHERE token=?").bind(token).run(); } catch { /* table optional */ }
      return new Response('<!doctype html><title>Unsubscribed</title><p style="font-family:sans-serif">You will not get another follow-up about that conversation.</p>', { headers: { 'content-type': 'text/html; charset=utf-8', 'x-content-type-options': 'nosniff', 'cache-control': 'no-store' } });
    }
    if (p === 'chat/leave' && m === 'POST') {
      if (!(await rateLimit(env, `leave:${ip}`, 5, 3600))) return json({ ok: true });
      let d = {}; try { d = await body(req, 4000); } catch { return json({ ok: true }); }
      const email = clip(d.email, 200).trim().toLowerCase();
      if (!isEmail(email) || d._gotcha) return json({ ok: true });
      const topic = clip(d.topic, 180) || 'your project';
      const token = rand(16);
      try {
        const prior = await env.DB.prepare('SELECT status FROM followups WHERE email=?').bind(email).first();
        if (prior) return json({ ok: true, skipped: prior.status });
        await env.DB.prepare("INSERT INTO followups (email, session, topic, token, status) VALUES (?,?,?,?,'queued')").bind(email, clip(d.session, 64), topic, token).run();
      } catch { return json({ ok: true, skipped: true }); }
      const safeResumePath = typeof d.path === 'string' && /^\/(?!\/)[a-zA-Z0-9/_-]{0,120}$/.test(d.path) ? d.path : '/start';
      const mail = followupEmail({ topic, resumeUrl: origin + safeResumePath, unsubscribeUrl: `${origin}/api/unsubscribe?t=${token}` });
      if (!followupAllowed(mail.text)) return json({ ok: true, skipped: 'copy' });
      const sent = await notify(env, mail.subject, mail.text, email);
      if (sent === 'sent') { try { await env.DB.prepare("UPDATE followups SET status='sent', sent_at=CURRENT_TIMESTAMP WHERE email=?").bind(email).run(); } catch { /* optional */ } }
      return json({ ok: true, email: sent });
    }
    if (p === 'posts' && m === 'GET') return json({ ok: true, posts: (await env.DB.prepare('SELECT slug,title,excerpt,created_at FROM posts WHERE published=1 ORDER BY id DESC').all()).results }, 200, { 'cache-control': 'public, max-age=60' });
    if (seg[0] === 'posts' && seg[1] && m === 'GET') { const r = await env.DB.prepare('SELECT slug,title,excerpt,body,created_at,updated_at FROM posts WHERE slug=? AND published=1').bind(clip(seg[1], 120)).first(); return r ? json({ ok: true, post: r }) : bad('Not found', 404); }

    // ---------- admin (Bearer, header-only => not CSRF-able) ----------
    if (seg[0] === 'admin') {
      if (!(await rateLimit(env, `adm:${ip}`, 300, 3600))) return bad('Slow down', 429);
      { const g = await adminGuard(req, env, ip); if (g) return bad(g === 429 ? 'Too many failed sign-in attempts. Try again in an hour.' : 'Unauthorized', g); }
      const a = seg.slice(1).join('/'), q = (s, ...b) => env.DB.prepare(s).bind(...b).all().then((r) => r.results);
      { const rMeet = await adminMeet(a, seg, m, req, env, body); if (rMeet) return rMeet; }
      { const rvt = await adminVT(a, seg, m, req, env, origin, body, waitUntil); if (rvt) return rvt; }
      { const r15 = await admin15(a, seg, m, req, env, body); if (r15) return r15; }
      { const r8 = await admin8(a, seg, m, req, env, body); if (r8) return r8; }
      { const r6 = await admin6(a, seg, m, req, env, origin, body); if (r6) return r6; }
      { const r7 = await admin7(a, seg, m, req, env, body); if (r7) return r7; }
      if (a === 'all' && m === 'GET') {
        if (!env.DEMO) { try { await env.DB.prepare(`UPDATE messages SET read_at=CURRENT_TIMESTAMP WHERE author NOT IN (${studioIn}) AND read_at IS NULL`).run(); } catch { /* read_at arrives with migration 0008 */ } }
        const [leads, quotes, users, proposals, projects, milestones, invoices, bookings, posts, subscribers, chats, magic, files, messages, views, daily, refs] = await Promise.all([
          q('SELECT * FROM leads ORDER BY id DESC LIMIT 500'), q('SELECT * FROM quotes ORDER BY id DESC LIMIT 300'), q('SELECT * FROM users ORDER BY id DESC'), q('SELECT p.*, u.email FROM proposals p JOIN users u ON u.id=p.user_id ORDER BY p.id DESC'),
          q('SELECT p.*, u.email FROM projects p JOIN users u ON u.id=p.user_id ORDER BY p.id DESC'), q('SELECT * FROM milestones ORDER BY project_id, ord'), q('SELECT i.id,i.project_id,i.label,i.amount,i.status,i.paid_at,i.created_at,u.email FROM invoices i JOIN users u ON u.id=i.user_id ORDER BY i.id DESC'),
          q('SELECT * FROM bookings ORDER BY slot'), q('SELECT * FROM posts ORDER BY id DESC'), q('SELECT * FROM subscribers ORDER BY id DESC'),
          q("SELECT session, MIN(created_at) started, COUNT(*) n, GROUP_CONCAT(role || ': ' || substr(content,1,600), char(10)) transcript FROM (SELECT * FROM chats ORDER BY id) GROUP BY session ORDER BY started DESC LIMIT 100"),
          q('SELECT email, dev_link, exp, created_at FROM magic WHERE used=0 AND dev_link IS NOT NULL AND exp>? ORDER BY created_at DESC LIMIT 20', now()),
          q('SELECT id,project_id,name,size,uploaded_by,created_at FROM files ORDER BY id DESC'), q('SELECT * FROM messages ORDER BY id'),
          q("SELECT path, COUNT(*) n FROM events WHERE day>=date('now','-30 day') GROUP BY path ORDER BY n DESC LIMIT 15"), q("SELECT day, COUNT(*) n FROM events WHERE day>=date('now','-30 day') GROUP BY day ORDER BY day"), q("SELECT ref, COUNT(*) n FROM events WHERE ref!='' AND day>=date('now','-30 day') GROUP BY ref ORDER BY n DESC LIMIT 10"),
        ]);
        let deployments = [], typing = [];
        try { deployments = await q('SELECT * FROM deployments ORDER BY id DESC LIMIT 50'); } catch { /* migration 0008 */ }
        try { typing = await q("SELECT project_id, actor FROM typing WHERE until > datetime('now')"); } catch { /* migration 0008 */ }
        let auditLog = [], payments = [], versions = [];
        try { auditLog = await q('SELECT * FROM audit_events ORDER BY id DESC LIMIT 200'); } catch { /* migration 0009 */ }
        try { payments = await q('SELECT * FROM payments ORDER BY id DESC LIMIT 200'); } catch { /* migration 0009 */ }
        try { versions = await q('SELECT * FROM proposal_versions ORDER BY proposal_id, version'); } catch { /* migration 0009 */ }
        const health = describeHealth(env);
        return json({ ok: true, stages: STAGES, leads, quotes, users, proposals, projects, milestones, invoices, bookings, posts, subscribers, chats, magic, files, messages, deployments, typing, audit: auditLog, payments, versions, analytics: { views, daily, refs }, config: { email: !!env.RESEND_API_KEY, voice: voiceReady(env), stripe: !!env.STRIPE_SECRET_KEY, webhook: !!env.STRIPE_WEBHOOK_SECRET, r2: !!env.FILES, turnstile: !!env.TURNSTILE_SECRET, deploy: !!env.DEPLOY_WEBHOOK_SECRET, notifyFrom: health.notifyFrom.configured, notifyTo: health.notifyTo.configured, siteUrl: health.siteUrl.detail, health } }, 200, { 'cache-control': 'no-store' });
      }
      if (a === 'setup/stripe' && m === 'POST') { try { return json(await stripeSelfTest(env)); } catch { return json({ ok: false, error: 'Stripe could not be reached' }); } }
      if (a === 'setup/resend' && m === 'POST') { try { return json(await resendSelfTest(env)); } catch { return json({ ok: false, error: 'Resend could not be reached' }); } }
      if (a === 'setup/openai' && m === 'POST') { try { return json(await openaiSelfTest(env)); } catch { return json({ ok: false, error: 'OpenAI could not be reached' }); } }
      if (a === 'setup/xai' && m === 'POST') { try { return json(await xaiSelfTest(env)); } catch { return json({ ok: false, error: 'xAI could not be reached' }); } }
      if (a === 'setup/r2' && m === 'POST') { try { return json(await migrateLargeFiles(env)); } catch { return json({ ok: false, error: 'R2 migration failed' }); } }
      if (a === 'setup/digest' && m === 'POST') return json(await runDigests(env, {}));
      if (m !== 'POST') return bad('Method', 405);
      if (seg[1] === 'files') { await saveFile(env, int(seg[2]), (await req.formData()).get('file'), 'studio'); return json({ ok: true }); }
      const d = await body(req);
      if (a === 'uptime') return json(await checkUptime(env));
      if (seg[1] === 'typing') return json(await saveTyping(env, int(seg[2]), 'studio'));
      if (seg[1] === 'lead') { if (!STAGES.includes(d.stage)) return bad('Bad stage'); await env.DB.prepare('UPDATE leads SET stage=?, value=COALESCE(?,value) WHERE id=?').bind(d.stage, d.value == null ? null : int(d.value), int(seg[2])).run(); await audit(env, 'admin', 'lead.stage', 'lead:' + int(seg[2]), d.stage); return json({ ok: true }); }
      if (a === 'proposal' && d.revises) {
        const revised = await reviseProposal(env, int(d.revises), { title: clip(d.title, 160), scope: clip(d.scope, 6000), amount: int(d.amount), deposit_pct: Math.min(100, Math.max(0, int(d.deposit_pct) || 50)), timeline: clip(d.timeline, 80) });
        return revised.error ? bad(revised.error, revised.status) : json(revised);
      }
      if (a === 'proposal') {
        const email = clip(d.email, 200).trim().toLowerCase(); if (!isEmail(email) || !d.title || !(int(d.amount) > 0)) return bad('Email, title and amount are required');
        const u = await upsertUser(env, email, clip(d.name, 120), clip(d.company, 120));
        const pack = packageKey(d.package_type);
        const miles = JSON.stringify(milestonesFor(pack));
        let r;
        try {
          r = await env.DB.prepare('INSERT INTO proposals (user_id,quote_id,title,scope,amount,deposit_pct,timeline,package_type,milestones_json) VALUES (?,?,?,?,?,?,?,?,?) RETURNING id').bind(u.id, d.quote_id ? int(d.quote_id) : null, clip(d.title, 160), clip(d.scope, 6000), int(d.amount), Math.min(100, Math.max(0, int(d.deposit_pct) || 50)), clip(d.timeline, 80), pack || null, miles).first();
        } catch (e) {
          if (!/no such column/i.test(String(e && e.message || e))) throw e;
          r = await env.DB.prepare('INSERT INTO proposals (user_id,quote_id,title,scope,amount,deposit_pct,timeline) VALUES (?,?,?,?,?,?,?) RETURNING id').bind(u.id, d.quote_id ? int(d.quote_id) : null, clip(d.title, 160), clip(d.scope, 6000), int(d.amount), Math.min(100, Math.max(0, int(d.deposit_pct) || 50)), clip(d.timeline, 80)).first();
        }
        await env.DB.prepare("UPDATE leads SET stage='proposal_sent', value=? WHERE email=? AND stage!='lost'").bind(int(d.amount), email).run();
        if (d.quote_id) await env.DB.prepare("UPDATE quotes SET status='proposal' WHERE id=?").bind(int(d.quote_id)).run();
        const sent = await magicLink(env, origin, email, `Your proposal from Valetrace: ${clip(d.title, 100)}`, `Hi${d.name ? ' ' + d.name : ''},\n\nYour proposal "${d.title}" ($${int(d.amount).toLocaleString('en-US')}) is ready to review and accept in your client portal. An accepted version cannot be edited; a change becomes a new version.`);
        try { await env.DB.prepare('INSERT INTO proposal_versions (proposal_id, version, title, scope, amount, deposit_pct, timeline, status) VALUES (?,?,?,?,?,?,?,?)').bind(r.id, 1, clip(d.title, 160), clip(d.scope, 6000), int(d.amount), Math.min(100, Math.max(0, int(d.deposit_pct) || 50)), clip(d.timeline, 80), 'sent').run(); } catch { /* migration 0009 */ }
        await audit(env, 'admin', 'proposal.sent', 'proposal:' + r.id, clip(d.title, 160));
        return json({ ok: true, id: r.id, email: sent });
      }
      if (seg[1] === 'project' && seg[3] === 'feature-map') {
        const r = await saveFeatureMap(env, int(seg[2]), { feature_map: d.feature_map, production_url: d.production_url });
        return r.error ? bad(r.error, r.status) : json(r);
      }
      if (seg[1] === 'project') {
        const id = int(seg[2]);
        await env.DB.prepare('UPDATE projects SET status=COALESCE(?,status), progress=COALESCE(?,progress), staging_url=COALESCE(?,staging_url) WHERE id=?').bind(d.status ? clip(d.status, 40) : null, d.progress == null ? null : Math.min(100, Math.max(0, int(d.progress))), d.staging_url ? clip(d.staging_url, 300) : null, id).run();
        if (d.staging_url) await recordDeployment(env, { project_id: id, preview_url: d.staging_url, commit_message: 'Staging link updated', status: 'awaiting' });
        if (d.status === 'launched') await applyLaunch(env, id);
        await audit(env, 'admin', 'project.update', 'project:' + id, d.status || '');
        return json({ ok: true });
      }
      if (seg[1] === 'milestone') {
        if (seg[2]) { const r = await advanceMilestone(env, int(seg[2]), !!d.done); return r.error ? bad(r.error, r.status) : json(r); }
        await env.DB.prepare('INSERT INTO milestones (project_id,title,due,ord) VALUES (?,?,?,99)').bind(int(d.project_id), clip(d.title, 160), clip(d.due, 20)).run(); return json({ ok: true });
      }
      if (a === 'message') { await env.DB.prepare('INSERT INTO messages (project_id,author,body) VALUES (?,?,?)').bind(int(d.project_id), STUDIO, clip(d.body, 4000)).run(); return json({ ok: true }); }
      if (a === 'invoice') { const pj = await env.DB.prepare('SELECT user_id FROM projects WHERE id=?').bind(int(d.project_id)).first(); if (!pj || !(int(d.amount) > 0)) return bad('Project and amount required');
        await env.DB.prepare('INSERT INTO invoices (user_id,project_id,label,amount) VALUES (?,?,?,?)').bind(pj.user_id, int(d.project_id), clip(d.label || 'Invoice', 160), int(d.amount)).run(); return json({ ok: true }); }
      if (seg[1] === 'invoice' && seg[3] === 'void') { await env.DB.prepare("UPDATE invoices SET status='void' WHERE id=? AND status='open'").bind(int(seg[2])).run(); return json({ ok: true }); }
      if (seg[1] === 'booking') { await env.DB.prepare('UPDATE bookings SET status=? WHERE id=?').bind(d.status === 'cancelled' ? 'cancelled' : d.status === 'done' ? 'done' : 'confirmed', int(seg[2])).run(); return json({ ok: true }); }
      if (a === 'post') {
        const slug = clip(d.slug || d.title, 100).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''); if (!slug || !d.title || !d.body) return bad('Title and body required');
        if (d.id) await env.DB.prepare('UPDATE posts SET slug=?,title=?,excerpt=?,body=?,published=?,updated_at=CURRENT_TIMESTAMP WHERE id=?').bind(slug, clip(d.title, 200), clip(d.excerpt, 400), clip(d.body, 60000), d.published ? 1 : 0, int(d.id)).run();
        else await env.DB.prepare('INSERT INTO posts (slug,title,excerpt,body,published) VALUES (?,?,?,?,?)').bind(slug, clip(d.title, 200), clip(d.excerpt, 400), clip(d.body, 60000), d.published ? 1 : 0).run();
        return json({ ok: true, slug });
      }
      if (seg[1] === 'post' && seg[3] === 'delete') { await env.DB.prepare('DELETE FROM posts WHERE id=?').bind(int(seg[2])).run(); return json({ ok: true }); }
      return bad('Unknown admin action', 404);
    }
    return bad('Not found', 404);
  } catch (e) {
    if (e instanceof SyntaxError) return bad('Invalid request payload', 400);
    const msg = String(e?.message || '');
    if (msg === 'Too large' || msg.startsWith('File too large')) return bad(msg, 413);
    if (msg === 'No file') return bad(msg, 400);
    console.error('api error', e);
    return bad('Something went wrong. Please try again.', 500);
  }
}

// ---------- one-click demo (sandboxed) ----------
// Demo sessions read a separate, seeded D1 database (DEMO_DB, fictional sample data only). The real DB, real admin password
// and real client sessions are never used: the demo env replaces DB and ADMIN_PASSWORD, and every demo write is refused.
const DEMO_PW = 'demo-admin-readonly', DEMO_SESS = 'demo-client-session-v12';
const demoCookie = (v, age) => `vs_demo=${v}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${age}`;
export async function onRequest(ctx) {
  const { request: req, env, params } = ctx, seg = [].concat(params.path || []);
  if (seg[0] !== 'demo') {
    if (seg[0] === 'admin' && (req.headers.get('authorization') || '') === 'Bearer ' + DEMO_PW) return json({ ok: false, error: 'Unauthorized' }, 401);
    return handle(ctx);
  }
  const role = (cookies(req).vs_demo || ''), rest = seg.slice(1);
  if (rest[0] === 'start' && req.method === 'POST') { const r = new URL(req.url).searchParams.get('role'); if (!['client', 'admin'].includes(r)) return json({ ok: false, error: 'Bad role' }, 400); return json({ ok: true, role: r, demo: true }, 200, { 'set-cookie': demoCookie(r, 7200) }); }
  if (rest[0] === 'end') return json({ ok: true }, 200, { 'set-cookie': demoCookie('', 0) });
  if (!env.DEMO_DB) return json({ ok: false, error: 'Demo unavailable' }, 503);
  const isAdm = rest[0] === 'admin';
  if ((isAdm && role !== 'admin') || (!isAdm && role !== 'client')) return json({ ok: false, error: 'Start the demo first', demo: true }, 401);
  if (!['GET', 'HEAD'].includes(req.method)) return json({ ok: false, demo: true, error: 'Demo mode: this is sample data, so changes are not saved.' }, 403);
  const h = new Headers(); h.set('user-agent', req.headers.get('user-agent') || '');
  if (isAdm) h.set('authorization', 'Bearer ' + DEMO_PW); else h.set('cookie', 'vs_sess=' + DEMO_SESS);
  const u = new URL(req.url); u.pathname = '/api/' + rest.join('/');
  const denv = { AI: env.AI, DB: env.DEMO_DB, ADMIN_PASSWORD: DEMO_PW, NOTIFY_TO: '', DEMO: '1' };
  const r2 = new Request(u.toString(), { method: 'GET', headers: h });
  const res = rest.join('/') === 'admin/data' ? await adminData({ request: r2, env: denv }) : await handle({ request: r2, env: denv, params: { path: rest } });
  const out = new Response(res.body, res); out.headers.set('x-demo', '1'); out.headers.set('cache-control', 'no-store'); out.headers.delete('set-cookie'); return out;
}
