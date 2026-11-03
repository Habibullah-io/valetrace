export const json = (d, s = 200, h = {}) => new Response(JSON.stringify(d), { status: s, headers: { 'content-type': 'application/json', ...h } });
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
  const body = escH(text).replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1" style="color:#d13f00">$1</a>').split(/\n{2,}/).map((p) => `<p style="margin:0 0 16px;line-height:1.6">${p.replace(/\n/g, '<br>')}</p>`).join('');
  const btn = cta ? `<p style="margin:24px 0"><a href="${escH(cta.url)}" style="background:#0b0b0c;color:#fff;text-decoration:none;padding:12px 20px;border-radius:10px;font-weight:600;display:inline-block">${escH(cta.label)}</a></p>` : '';
  return `<!doctype html><html><body style="margin:0;background:#f3f3f0;font-family:-apple-system,Segoe UI,Helvetica,Arial,sans-serif;color:#0b0b0c"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:32px 16px">
<table role="presentation" width="100%" style="max-width:560px;background:#fff;border-radius:16px;border:1px solid #e7e7e3"><tr><td style="padding:28px 32px 8px"><span style="display:inline-block;width:22px;height:22px;border-radius:6px;background:#0b0b0c;color:#ff4f00;text-align:center;font-weight:700;line-height:22px;font-size:13px">&#10003;</span> <b style="font-size:15px;vertical-align:3px">VeriShipped</b></td></tr>
<tr><td style="padding:16px 32px 8px;font-size:15px"><h1 style="font-size:20px;margin:0 0 16px;letter-spacing:-.01em">${escH(subject)}</h1>${body}${btn}</td></tr>
<tr><td style="padding:16px 32px 28px;font-size:12px;color:#6a6a72;border-top:1px solid #f0f0ec">VeriShipped · Websites and apps, built to a written spec · <a href="https://verishipped.pages.dev" style="color:#6a6a72">verishipped.pages.dev</a></td></tr></table></td></tr></table></body></html>`;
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
  return crypto.subtle.timingSafeEqual ? crypto.subtle.timingSafeEqual(a, b) : btoa(String.fromCharCode(...new Uint8Array(a))) === btoa(String.fromCharCode(...new Uint8Array(b)));
}

export const rand = (n = 32) => [...crypto.getRandomValues(new Uint8Array(n))].map((b) => b.toString(16).padStart(2, '0')).join('');
export async function sha(t) { const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)); return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join(''); }
export const cookies = (req) => Object.fromEntries((req.headers.get('cookie') || '').split(/;\s*/).filter(Boolean).map((c) => { const i = c.indexOf('='); return [c.slice(0, i), decodeURIComponent(c.slice(i + 1))]; }));
// client session: HttpOnly cookie holds random token; DB stores only its SHA-256. CSRF token must be echoed in X-CSRF on writes.
export async function session(req, env, write = false) {
  const t = cookies(req).vs_sess; if (!t) return null;
  const s = await env.DB.prepare('SELECT s.user_id, s.csrf, s.exp, u.email, u.name, u.company FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.hash=?').bind(await sha(t)).first();
  if (!s || s.exp < Date.now() / 1000) return null;
  if (write && req.headers.get('x-csrf') !== s.csrf) return null;
  return s;
}
export async function body(req, max = 20000) { const t = await req.text(); if (t.length > max) throw new Error('Too large'); return t ? JSON.parse(t) : {}; }
