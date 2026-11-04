// v15: client profile + name validation, admin login with optional TOTP 2FA, business time zone, clients, care plans, admin actions
import { json, clip, isEmail, rateLimit, rand, sha, session, cleanName, NAME_ERR, setting, putSetting, bizTz, tzOffsetMin, localDay, b32enc, totpOk } from './util.js';
import { audit, recordPayment } from './phases.js';
const bad = (m, s = 400) => json({ ok: false, error: m }, s);
const int = (v) => { const n = parseInt(v, 10); return Number.isFinite(n) ? n : 0; };
const all = (env, s, ...b) => env.DB.prepare(s).bind(...b).all().then((r) => r.results);
const one = (env, s, ...b) => env.DB.prepare(s).bind(...b).first();
const run = (env, s, ...b) => env.DB.prepare(s).bind(...b).run();
const now = () => Math.floor(Date.now() / 1000);
// non-HttpOnly hint so the public nav can show "My portal" without an API call; holds no secret
export const hintCookie = (name, age) => `vs_in=${age ? encodeURIComponent(name || '1') : ''}; Path=/; Secure; SameSite=Lax; Max-Age=${age}`;
const CARE = ['Essential', 'Growth', 'Priority'];

async function pwOk(req, env, d) {
  const email = clip(d.email, 200).trim().toLowerCase(), pw = String(d.password || '');
  if (!env.ADMIN_PASSWORD || !pw) return false;
  if (env.ADMIN_EMAIL && email !== String(env.ADMIN_EMAIL).toLowerCase()) return false;
  const e = new TextEncoder(), a = await crypto.subtle.digest('SHA-256', e.encode(pw)), b = await crypto.subtle.digest('SHA-256', e.encode(env.ADMIN_PASSWORD));
  return crypto.subtle.timingSafeEqual ? crypto.subtle.timingSafeEqual(a, b) : btoa(String.fromCharCode(...new Uint8Array(a))) === btoa(String.fromCharCode(...new Uint8Array(b)));
}

export async function public15(p, seg, m, req, env, ip, body) {
  if (p === 'me/profile' && m === 'POST') {
    const s = await session(req, env, true); if (!s) return bad('Unauthorized', 401);
    const d = await body(req), name = cleanName(d.name); if (!name) return bad(NAME_ERR);
    await run(env, 'UPDATE users SET name=?, company=? WHERE id=?', name, clip(d.company, 120).trim(), s.user_id);
    return json({ ok: true, name }, 200, { 'set-cookie': hintCookie(name, 14 * 86400) });
  }
  if (p === 'admin-auth/login' && m === 'POST') {
    if (!(await rateLimit(env, `admlogin:${ip}`, 10, 900))) return bad('Too many attempts. Try again in 15 minutes.', 429);
    const d = await body(req); if (!(await pwOk(req, env, d))) return bad('Wrong email or password', 401);
    const tf = await setting(env, 'totp', null);
    if (!tf || !tf.enabled) return json({ ok: true, twofa: false });
    if (!d.otp) return json({ ok: false, need2fa: true, error: 'Enter the 6-digit code from your authenticator app' }, 401);
    if (!(await rateLimit(env, `admotp:${ip}`, 6, 900))) return bad('Too many codes tried. Wait 15 minutes.', 429);
    if (!(await totpOk(tf.secret, d.otp))) return json({ ok: false, need2fa: true, error: 'That code is not valid. Check your device time and try again.' }, 401);
    const t = rand(32); await run(env, 'INSERT INTO admin_sessions (hash,exp) VALUES (?,?)', await sha(t), now() + 12 * 3600);
    await run(env, 'DELETE FROM admin_sessions WHERE exp<?', now());
    return json({ ok: true, twofa: true, session: t });
  }
  return null;
}

async function careSettings(env) { return { open: true, slots: 3, note: '', ...(await setting(env, 'care', {})) }; }
export async function careForUser(env, uid) { try { return await all(env, 'SELECT c.*, p.name project FROM care_plans c LEFT JOIN projects p ON p.id=c.project_id WHERE c.user_id=? ORDER BY c.id DESC', uid); } catch { return []; } }

export async function admin15(a, seg, m, req, env, body) {
  if (a === 'v15' && m === 'GET') {
    const tz = await bizTz(env), tf = await setting(env, 'totp', null);
    const [clients, care] = await Promise.all([
      all(env, `SELECT u.id,u.email,u.name,u.company,u.created_at,(SELECT COUNT(*) FROM projects p WHERE p.user_id=u.id) projects,(SELECT COUNT(*) FROM proposals p WHERE p.user_id=u.id) proposals,(SELECT COALESCE(SUM(amount),0) FROM invoices i WHERE i.user_id=u.id AND i.status='paid') paid FROM users u ORDER BY u.id DESC`),
      all(env, 'SELECT c.*, u.email, u.name client, p.name project FROM care_plans c JOIN users u ON u.id=c.user_id LEFT JOIN projects p ON p.id=c.project_id ORDER BY c.id DESC').catch(() => []),
    ]);
    return json({ ok: true, tz, today: localDay(tz), tzOffset: tzOffsetMin(tz), now: new Date().toISOString(), clients, care, careSettings: await careSettings(env), twofa: { enabled: !!tf?.enabled, pending: !!tf && !tf.enabled } }, 200, { 'cache-control': 'no-store' });
  }
  if (a === '2fa/status' && m === 'GET') { const tf = await setting(env, 'totp', null); return json({ ok: true, enabled: !!tf?.enabled }); }
  if (m !== 'POST') return null;
  const known = ['2fa', 'biz', 'client', 'lead-new', 'proposal', 'invoice', 'milestone', 'care', 'care-settings', 'subscriber', 'quote'];
  if (!known.includes(seg[1])) return null;
  if (seg[1] === 'proposal' && !['withdraw'].includes(seg[3])) return null;
  if (seg[1] === 'invoice' && seg[3] !== 'paid') return null;
  if (seg[1] === 'milestone' && !['delete', 'due'].includes(seg[3])) return null;
  if (seg[1] === 'quote' && seg[3] !== 'archive') return null;
  const d = await body(req);
  if (a === '2fa/setup') {
    const tf = await setting(env, 'totp', null); if (tf?.enabled) return bad('2FA is already on. Turn it off first to set up a new device.');
    const secret = b32enc(crypto.getRandomValues(new Uint8Array(20))); await putSetting(env, 'totp', { secret, enabled: false });
    const label = encodeURIComponent('VeriShipped Studio:' + (env.ADMIN_EMAIL || 'admin'));
    return json({ ok: true, secret, uri: `otpauth://totp/${label}?secret=${secret}&issuer=VeriShipped&algorithm=SHA1&digits=6&period=30` });
  }
  if (a === '2fa/enable') {
    const tf = await setting(env, 'totp', null); if (!tf?.secret) return bad('Start setup first');
    if (!(await totpOk(tf.secret, d.code))) return bad('That code is not valid. Scan the QR again or check your device time.');
    await putSetting(env, 'totp', { secret: tf.secret, enabled: true });
    const t = rand(32); await run(env, 'INSERT INTO admin_sessions (hash,exp) VALUES (?,?)', await sha(t), now() + 12 * 3600);
    return json({ ok: true, session: t });
  }
  if (a === '2fa/disable') {
    const tf = await setting(env, 'totp', null); if (!tf?.enabled) { await run(env, "DELETE FROM settings WHERE k='totp'"); return json({ ok: true }); }
    if (!(await totpOk(tf.secret, d.code))) return bad('Enter a current code to turn 2FA off');
    await run(env, "DELETE FROM settings WHERE k='totp'"); await run(env, 'DELETE FROM admin_sessions'); return json({ ok: true });
  }
  if (a === 'biz') { const tz = clip(d.tz, 60).trim(); try { new Intl.DateTimeFormat('en-US', { timeZone: tz }); } catch { return bad('Unknown time zone, e.g. America/Los_Angeles'); } await putSetting(env, 'biz', { tz }); return json({ ok: true, tz }); }
  if (a === 'client') {
    const email = clip(d.email, 200).trim().toLowerCase(); if (!isEmail(email)) return bad('Enter a valid client email');
    const name = d.name ? cleanName(d.name) : ''; if (d.name && !name) return bad(NAME_ERR);
    if (await one(env, 'SELECT 1 FROM users WHERE email=?', email)) return bad('A client with that email already exists');
    await run(env, 'INSERT INTO users (email,name,company) VALUES (?,?,?)', email, name || '', clip(d.company, 120).trim()); return json({ ok: true });
  }
  if (seg[1] === 'client' && seg[3] === 'delete') {
    const id = int(seg[2]); if (await one(env, 'SELECT 1 FROM projects WHERE user_id=?', id) || await one(env, 'SELECT 1 FROM proposals WHERE user_id=?', id)) return bad('This client has proposals or projects, so it cannot be deleted');
    await run(env, 'DELETE FROM sessions WHERE user_id=?', id); await run(env, 'DELETE FROM notifications WHERE user_id=?', id); await run(env, 'DELETE FROM users WHERE id=?', id); return json({ ok: true });
  }
  if (a === 'lead-new') {
    const email = clip(d.email, 200).trim().toLowerCase(), raw = clip(d.name, 120).trim(), name = raw ? cleanName(raw) : '';
    if (raw && !name) return bad(NAME_ERR);
    if (!name && !isEmail(email)) return bad('Add a name or a valid email');
    if (email && !isEmail(email)) return bad('Enter a valid email');
    const note = clip(d.note, 2000);
    await run(env, "INSERT INTO leads (name,email,source,note,message,stage,value) VALUES (?,?,?,?,?,'new',?)", name, email, clip(d.source || 'manual', 40), note, note, d.value ? int(d.value) : null); return json({ ok: true });
  }
  if (seg[1] === 'proposal') { await run(env, "UPDATE proposals SET status='withdrawn' WHERE id=? AND status='sent'", int(seg[2])); return json({ ok: true }); }
  if (seg[1] === 'invoice') {
    const id = int(seg[2]);
    const inv = await one(env, "SELECT * FROM invoices WHERE id=? AND status='open'", id);
    if (!inv) return json({ ok: true });
    await run(env, "UPDATE invoices SET status='paid', paid_at=CURRENT_TIMESTAMP WHERE id=? AND status='open'", id);
    await recordPayment(env, id, inv.amount, 'studio', '');
    await audit(env, 'admin', 'invoice.paid', 'invoice:' + id, inv.label || '');
    return json({ ok: true });
  }
  if (seg[1] === 'milestone' && seg[3] === 'delete') { const ms = await one(env, 'SELECT project_id FROM milestones WHERE id=?', int(seg[2])); await run(env, 'DELETE FROM milestones WHERE id=?', int(seg[2])); if (ms) await run(env, 'UPDATE projects SET progress=COALESCE((SELECT CAST(100.0*SUM(done)/COUNT(*) AS INT) FROM milestones WHERE project_id=?),0) WHERE id=?', ms.project_id, ms.project_id); return json({ ok: true }); }
  if (seg[1] === 'milestone' && seg[3] === 'due') { const due = clip(d.due, 10); if (due && !/^\d{4}-\d{2}-\d{2}$/.test(due)) return bad('Use a date'); await run(env, 'UPDATE milestones SET due=? WHERE id=?', due || null, int(seg[2])); return json({ ok: true }); }
  if (seg[1] === 'quote') { await run(env, "UPDATE quotes SET status='archived' WHERE id=?", int(seg[2])); return json({ ok: true }); }
  if (a === 'care') {
    const pj = await one(env, 'SELECT * FROM projects WHERE id=?', int(d.project_id)); if (!pj) return bad('Pick a project we built');
    if (!CARE.includes(d.plan)) return bad('Pick a plan'); const cs = await careSettings(env);
    const act = (await one(env, "SELECT COUNT(*) n FROM care_plans WHERE status='active'")).n; if (!cs.open || act >= cs.slots) return bad('Care plans are full. Raise the slots in Care plans → Availability first.');
    await run(env, 'INSERT INTO care_plans (user_id,project_id,plan,price,notes,status) VALUES (?,?,?,?,?,?)', pj.user_id, pj.id, d.plan, Math.max(0, int(d.price)), clip(d.notes, 500), env.STRIPE_SECRET_KEY ? 'offered' : 'active');
    await run(env, 'INSERT INTO notifications (user_id,title,body,href) VALUES (?,?,?,?)', pj.user_id, `Care plan started: ${d.plan}`, pj.name, '#invoices'); return json({ ok: true });
  }
  if (seg[1] === 'care' && seg[2]) { const st = ['active', 'paused', 'cancelled'].includes(d.status) ? d.status : null; if (!st) return bad('Bad status'); await run(env, 'UPDATE care_plans SET status=? WHERE id=?', st, int(seg[2])); return json({ ok: true }); }
  if (a === 'care-settings') { await putSetting(env, 'care', { open: !!d.open, slots: Math.min(50, Math.max(0, int(d.slots))), note: clip(d.note, 300) }); return json({ ok: true }); }
  if (seg[1] === 'subscriber' && seg[3] === 'delete') { await run(env, 'DELETE FROM subscribers WHERE id=?', int(seg[2])); return json({ ok: true }); }
  return null;
}
