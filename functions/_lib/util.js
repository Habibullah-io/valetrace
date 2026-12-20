export const STUDIO = 'Valetrace';
export const STUDIO_AUTHORS = ['Valetrace', 'VeriShipped'];
export const json = (d, s = 200, h = {}) => new Response(JSON.stringify(d), { status: s, headers: { 'content-type': 'application/json', 'x-content-type-options': 'nosniff', 'cache-control': 'no-store', ...h } });
export const ipOf = (req) => req.headers.get('cf-connecting-ip') || '0.0.0.0';
// fixed-window rate limit in D1 (100k writes/day free vs KV 1k): `limit` hits per `win` seconds
export async function rateLimit(env, key, limit, win) {
  if (!env.DB) return true;
  const now = Math.floor(Date.now() / 1000), b = Math.floor(now / win), k = `${key}:${b}`;
  try {
    const r = await env.DB.prepare('INSERT INTO rl (k,n,exp) VALUES (?,1,?) ON CONFLICT(k) DO UPDATE SET n=n+1 RETURNING n').bind(k, now + win * 2).first();
    if (Math.random() < 0.02) await env.DB.prepare('DELETE FROM rl WHERE exp < ?').bind(now).run();
    return (r?.n || 0) <= limit;
  } catch { return true; }
}
// Turnstile: enforced only when TURNSTILE_SECRET is configured
export async function turnstile(env, token, ip) {
  if (!env.TURNSTILE_SECRET) return true;
  if (!token) return false;
  const r = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body: new URLSearchParams({ secret: env.TURNSTILE_SECRET, response: token, remoteip: ip }) });
  return (await r.json()).success === true;
}
const escH = (t) => String(t ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
// Branded, accessible HTML email; plain text is always sent alongside.
export function emailHtml(subject, text, cta) {
  const body = escH(text).replace(/(https?:\/\/[^\s<]+)/g, (_m, url) => '<a href="' + url + '" style="color:#d13f00">' + url + '</a>').split(/\n{2,}/).map((p) => `<p style="margin:0 0 16px;line-height:1.6">${p.replace(/\n/g, '<br>')}</p>`).join('');
  const btn = cta ? `<p style="margin:24px 0"><a href="${escH(cta.url)}" style="background:#0b0b0c;color:#fff;text-decoration:none;padding:12px 20px;border-radius:10px;font-weight:600;display:inline-block">${escH(cta.label)}</a></p>` : '';
  return `<!doctype html><html><body style="margin:0;background:#f3f3f0;font-family:-apple-system,Segoe UI,Helvetica,Arial,sans-serif;color:#0b0b0c"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:32px 16px">
<table role="presentation" width="100%" style="max-width:560px;background:#fff;border-radius:16px;border:1px solid #e7e7e3"><tr><td style="padding:28px 32px 8px"><span style="display:inline-block;width:22px;height:22px;border-radius:6px;background:#ff5a1f;color:#fff;text-align:center;font-weight:700;line-height:22px;font-size:13px">&#10003;</span> <b style="font-size:15px;vertical-align:3px">Valetrace</b></td></tr>
<tr><td style="padding:16px 32px 8px;font-size:15px"><h1 style="font-size:20px;margin:0 0 16px;letter-spacing:-.01em">${escH(subject)}</h1>${body}${btn}</td></tr>
<tr><td style="padding:16px 32px 28px;font-size:12px;color:#6a6a72;border-top:1px solid #f0f0ec">Valetrace · Software, built in the open · <a href="https://valetrace.com" style="color:#6a6a72">valetrace.com</a></td></tr></table></td></tr></table></body></html>`;
}
export async function notify(env, subject, text, to, cta) {
  if (!env.RESEND_API_KEY || !env.NOTIFY_FROM) return 'skipped';
  const dest = to || env.NOTIFY_TO; if (!dest) return 'skipped';
  try {
    const r = await fetch('https://api.resend.com/emails', { method: 'POST', headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, 'content-type': 'application/json' }, body: JSON.stringify({ from: env.NOTIFY_FROM, to: [dest], subject, text: text + (cta ? `\n\n${cta.label}: ${cta.url}` : ''), html: emailHtml(subject, text, cta), reply_to: env.NOTIFY_TO || undefined }) });
    return r.ok ? 'sent' : 'failed';
  } catch { return 'failed'; }
}
export const clip = (v, n = 2000) => String(v ?? '').slice(0, n);
export const isEmail = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e || '');
export async function authed(req, env) {
  const h = req.headers.get('authorization') || ''; const pw = h.startsWith('Bearer ') ? h.slice(7) : '';
  if (!env.ADMIN_PASSWORD || !pw) return false;
  if (env.ADMIN_EMAIL && (req.headers.get('x-admin-email') || '').trim().toLowerCase() !== String(env.ADMIN_EMAIL).toLowerCase()) return false;
  const enc = new TextEncoder(); const a = await crypto.subtle.digest('SHA-256', enc.encode(pw)); const b = await crypto.subtle.digest('SHA-256', enc.encode(env.ADMIN_PASSWORD));
  const okPw = crypto.subtle.timingSafeEqual ? crypto.subtle.timingSafeEqual(a, b) : timingSafeEqualStr(btoa(String.fromCharCode(...new Uint8Array(a))), btoa(String.fromCharCode(...new Uint8Array(b))));
  if (!okPw) return false;
  // Optional TOTP 2FA: once enabled, every admin request also needs a short-lived admin session issued after a valid code.
  const tf = await setting(env, 'totp', null); if (!tf || !tf.enabled) return true;
  const st = req.headers.get('x-admin-session') || ''; if (!st) return false;
  const r = await env.DB.prepare('SELECT exp FROM admin_sessions WHERE hash=?').bind(await sha(st)).first().catch(() => null);
  return !!r && r.exp > Date.now() / 1000;
}

// Admin sign-in brute-force guard: after 20 failed admin requests from one IP in an hour, even a correct password waits.
export async function adminGuard(req, env, ip) {
  const k = 'admf:' + ip, win = 3600, bucket = k + ':' + Math.floor(Date.now() / 1000 / win);
  try { const r = env.DB ? await env.DB.prepare('SELECT n FROM rl WHERE k=?').bind(bucket).first() : null; if (r && r.n >= 20) return 429; } catch { /* rl table missing: fall through */ }
  if (await authed(req, env)) return 0;
  await rateLimit(env, k, 20, win);
  return 401;
}

export async function upsertUser(env, email, name = '', company = '') {
  await env.DB.prepare("INSERT INTO users (email,name,company) VALUES (?,?,?) ON CONFLICT(email) DO UPDATE SET name=COALESCE(NULLIF(excluded.name,''),users.name), company=COALESCE(NULLIF(excluded.company,''),users.company)").bind(email, name || '', company || '').run();
  return env.DB.prepare('SELECT * FROM users WHERE email=?').bind(email).first();
}
export const rand = (n = 32) => [...crypto.getRandomValues(new Uint8Array(n))].map((b) => b.toString(16).padStart(2, '0')).join('');
export async function sha(t) { const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)); return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join(''); }
export function timingSafeEqualStr(a, b) {
  const left = String(a ?? ''), right = String(b ?? '');
  if (!left || left.length !== right.length) return false;
  let diff = 0;
  for (let i = 0; i < left.length; i++) diff |= left.charCodeAt(i) ^ right.charCodeAt(i);
  return diff === 0;
}
const safeDecode = (v) => { try { return decodeURIComponent(v); } catch { return v; } };
export const cookies = (req) => Object.fromEntries((req.headers.get('cookie') || '').split(/;\s*/).filter(Boolean).map((c) => { const i = c.indexOf('='); return i < 0 ? [c, ''] : [c.slice(0, i), safeDecode(c.slice(i + 1))]; }));
// client session: HttpOnly cookie holds random token; DB stores only its SHA-256. CSRF token must be echoed in X-CSRF on writes.
export async function session(req, env, write = false) {
  const t = cookies(req).vs_sess; if (!t) return null;
  const s = await env.DB.prepare('SELECT s.user_id, s.csrf, s.exp, u.email, u.name, u.company FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.hash=?').bind(await sha(t)).first();
  if (!s || s.exp < Date.now() / 1000) return null;
  if (write && !timingSafeEqualStr(req.headers.get('x-csrf') || '', s.csrf || '')) return null;
  return s;
}
export async function body(req, max = 20000) { const t = await req.text(); if (t.length > max) throw new Error('Too large'); return t ? JSON.parse(t) : {}; }
// ---- v15: names, business time zone, TOTP 2FA ----
// Full name: trimmed, 2–80 chars, letters (any script) plus space ' - . ; at least 2 letters; Latin-only names need a vowel (catches "sdsd").
export function cleanName(v) {
  const n = String(v ?? '').replace(/\s+/g, ' ').trim();
  if (n.length < 2 || n.length > 80) return null;
  if (!/^[\p{L}][\p{L}\p{M}' .\-]*$/u.test(n)) return null;
  const letters = n.match(/\p{L}/gu) || []; if (letters.length < 2) return null;
  if (letters.every((c) => c.toLowerCase() === letters[0].toLowerCase())) return null;
  if (/^[A-Za-z' .\-]+$/.test(n) && !/[aeiouy]/i.test(n)) return null;
  return n;
}
export const NAME_ERR = 'Enter your full name (at least 2 letters, letters only).';
export async function setting(env, k, dv = null) { try { const r = await env.DB.prepare('SELECT v FROM settings WHERE k=?').bind(k).first(); return r ? JSON.parse(r.v) : dv; } catch { return dv; } }
export async function putSetting(env, k, v) { await env.DB.prepare('INSERT INTO settings (k,v) VALUES (?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v').bind(k, JSON.stringify(v)).run(); }
export async function bizTz(env) { const b = await setting(env, 'biz', {}); return (b && b.tz) || env.BUSINESS_TZ || 'America/Los_Angeles'; }
// minutes east of UTC for a zone right now (e.g. -480 for PST)
export function tzOffsetMin(tz, d = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(d).map((x) => [x.type, x.value]));
  return Math.round((Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute) - Math.floor(d.getTime() / 60000) * 60000) / 60000);
}
export const localDay = (tz, d = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
export function b32enc(bytes) { let bits = 0, val = 0, out = ''; for (const b of bytes) { val = (val << 8) | b; bits += 8; while (bits >= 5) { out += B32[(val >>> (bits - 5)) & 31]; bits -= 5; } } if (bits) out += B32[(val << (5 - bits)) & 31]; return out; }
function b32dec(s) { let bits = 0, val = 0; const out = []; for (const c of s.replace(/=+$/, '').toUpperCase()) { const i = B32.indexOf(c); if (i < 0) continue; val = (val << 5) | i; bits += 5; if (bits >= 8) { out.push((val >>> (bits - 8)) & 255); bits -= 8; } } return new Uint8Array(out); }
async function hotp(secret, ctr) {
  const k = await crypto.subtle.importKey('raw', b32dec(secret), { name: 'HMAC', hash: 'SHA-1' }, false, ['sign']);
  const buf = new ArrayBuffer(8), dv = new DataView(buf); dv.setUint32(0, Math.floor(ctr / 2 ** 32)); dv.setUint32(4, ctr >>> 0);
  const h = new Uint8Array(await crypto.subtle.sign('HMAC', k, buf)), o = h[19] & 15;
  return String((((h[o] & 127) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3]) % 1e6).padStart(6, '0');
}
export async function totpOk(secret, code) { code = String(code || '').replace(/\s/g, ''); if (!/^\d{6}$/.test(code) || !secret) return false; const t = Math.floor(Date.now() / 30000); for (const w of [-1, 0, 1]) if ((await hotp(secret, t + w)) === code) return true; return false; }
