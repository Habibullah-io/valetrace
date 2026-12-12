// Google sign-in (OpenID Connect, authorization code + PKCE). Sessions are created exactly like /api/auth/verify:
// upsertUser by email, a random session token stored as sha256 in sessions, the HttpOnly vs_sess cookie and the vs_in hint cookie.
import { rand, sha, cleanName, upsertUser } from './util.js';
import { hintCookie } from './v15.js';

const NEXT_OK = /^\/(meet|start|book)(?:[/?#]|$)/;
const COOKIE = 'vs_oauth';
const b64u = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const enc = (o) => b64u(new TextEncoder().encode(JSON.stringify(o)));
const dec = (s) => { try { const p = s.replace(/-/g, '+').replace(/_/g, '/'); return JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(p + '==='.slice((p.length + 3) % 4)), (c) => c.charCodeAt(0)))); } catch { return null; } };
const readCookie = (req, name) => { const m = (req.headers.get('cookie') || '').match(new RegExp('(?:^|; )' + name + '=([^;]*)')); return m ? m[1] : ''; };
const back = (origin, code, next) => Response.redirect(origin + '/portal?e=' + code + (next ? '&next=' + encodeURIComponent(next) : ''), 302);
export const safeNext = (n) => (typeof n === 'string' && NEXT_OK.test(n) ? n : '');

export async function startSession(env, email, name, nextPath) {
  const existing = await env.DB.prepare('SELECT id FROM users WHERE email=?').bind(email).first();
  const u = await upsertUser(env, email, existing ? '' : (cleanName(name || '') || ''));
  const st = rand(32), csrf = rand(16);
  await env.DB.prepare('INSERT INTO sessions (hash,user_id,csrf,exp) VALUES (?,?,?,?)').bind(await sha(st), u.id, csrf, Math.floor(Date.now() / 1000) + 14 * 86400).run();
  const h = new Headers({ location: nextPath || '/portal', 'cache-control': 'no-store' });
  h.append('set-cookie', 'vs_sess=' + st + '; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=' + 14 * 86400);
  h.append('set-cookie', hintCookie(cleanName(u.name) || '1', 14 * 86400));
  h.append('set-cookie', COOKIE + '=; Path=/api/auth; HttpOnly; Secure; SameSite=Lax; Max-Age=0');
  return new Response(null, { status: 302, headers: h });
}

export async function googleStart(req, env) {
  const url = new URL(req.url), origin = url.origin, next = safeNext(url.searchParams.get('next') || '');
  if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) return back(origin, 'google_unavailable', next);
  const state = rand(16), verifier = rand(32), nonce = rand(16);
  const challenge = b64u(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
  const q = new URLSearchParams({ client_id: env.GOOGLE_CLIENT_ID, redirect_uri: origin + '/api/auth/google/callback', response_type: 'code', scope: 'openid email profile', state, nonce, code_challenge: challenge, code_challenge_method: 'S256', prompt: 'select_account' });
  const h = new Headers({ location: 'https://accounts.google.com/o/oauth2/v2/auth?' + q, 'cache-control': 'no-store' });
  h.append('set-cookie', COOKIE + '=' + enc({ state, verifier, nonce, next, t: Date.now() }) + '; Path=/api/auth; HttpOnly; Secure; SameSite=Lax; Max-Age=600');
  return new Response(null, { status: 302, headers: h });
}

export async function googleCallback(req, env) {
  const url = new URL(req.url), origin = url.origin;
  const saved = dec(readCookie(req, COOKIE)) || {};
  const next = safeNext(saved.next || '');
  if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) return back(origin, 'google_unavailable', next);
  if (url.searchParams.get('error')) return back(origin, 'google_cancelled', next);
  const code = url.searchParams.get('code') || '', state = url.searchParams.get('state') || '';
  if (!code || !saved.state || state !== saved.state || Date.now() - (saved.t || 0) > 600e3) return back(origin, 'google_failed', next);
  try {
    const r = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ code, client_id: env.GOOGLE_CLIENT_ID, client_secret: env.GOOGLE_CLIENT_SECRET, redirect_uri: origin + '/api/auth/google/callback', grant_type: 'authorization_code', code_verifier: saved.verifier }) });
    const tok = await r.json().catch(() => ({}));
    if (!r.ok || !tok.id_token) return back(origin, 'google_failed', next);
    // The ID token came straight from Google's token endpoint over TLS, so its claims are checked rather than its signature (OIDC Core 3.1.3.7).
    const claims = dec(String(tok.id_token).split('.')[1] || '') || {};
    const now = Math.floor(Date.now() / 1000);
    const okIss = claims.iss === 'https://accounts.google.com' || claims.iss === 'accounts.google.com';
    const okAud = claims.aud === env.GOOGLE_CLIENT_ID || (Array.isArray(claims.aud) && claims.aud.includes(env.GOOGLE_CLIENT_ID));
    const email = String(claims.email || '').trim().toLowerCase();
    if (!okIss || !okAud || !(claims.exp > now) || claims.nonce !== saved.nonce || claims.email_verified !== true || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || email.length > 200) return back(origin, 'google_failed', next);
    return await startSession(env, email, claims.name || '', next);
  } catch {
    return back(origin, 'google_failed', next);
  }
}
