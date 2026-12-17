// Launch auth gates: dev email login, magic-link "next", and the server-side session check for /meet.
import { session } from './util.js';

// Same allow-list as the portal client and Google sign-in: only these paths may follow a sign-in.
const NEXT_OK = /^\/(meet|start|book)(?:[/?#]|$)/;
export const safeNext = (n) => (typeof n === 'string' && n.length <= 300 && NEXT_OK.test(n) && !n.includes('//') && !n.includes('\\') ? n : '');

const LOCAL = /^(localhost|127\.0\.0\.1|\[::1\]|::1|0\.0\.0\.0)$|\.localhost$/;
// The launch domains. PRODUCTION_HOST (comma-separated hostnames) adds more, e.g. "verishipped.pages.dev".
export const PRODUCTION_HOSTS = ['valetrace.com', 'www.valetrace.com'];
const hostOf = (u) => { try { return new URL(String(u)).hostname.toLowerCase(); } catch { return String(u || '').toLowerCase().replace(/:\d+$/, ''); } };
export function isProductionHost(urlOrHost, env = {}) {
  const h = hostOf(urlOrHost);
  const extra = String(env.PRODUCTION_HOST || '').split(',').map((x) => x.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '')).filter(Boolean);
  return PRODUCTION_HOSTS.includes(h) || extra.includes(h);
}
// Email-only dev login needs DEV_EMAIL_LOGIN=1 and is never allowed on a production host, whatever the flag says.
export function devLoginAllowed(env = {}, url = '') {
  if (String(env.DEV_EMAIL_LOGIN || '') !== '1') return false;
  const h = hostOf(url);
  if (LOCAL.test(h)) return true;
  return !isProductionHost(h, env);
}
// Where /api/auth/verify sends a fresh session: the portal finishes the name step, then follows ?next.
export const verifyRedirect = (next) => { const n = safeNext(next); return n ? '/portal?next=' + encodeURIComponent(n) : '/portal'; };

// /meet (the page) needs a session unless the visitor holds a booking token or a project invite.
export function meetPageNeedsCheck(url) {
  const u = new URL(url);
  if (!/^\/meet\/?$/.test(u.pathname)) return false;
  return !u.searchParams.get('token') && !u.searchParams.get('invite');
}
export async function meetPageGate(request, env) {
  if (request.method !== 'GET' && request.method !== 'HEAD') return null;
  if (!meetPageNeedsCheck(request.url)) return null;
  let s = null;
  try { s = env.DB ? await session(request, env) : null; } catch { return null; } // storage hiccup: the page's own check still applies
  if (s) return null;
  const u = new URL(request.url);
  const next = '/meet' + u.search;
  const h = new Headers({ location: '/portal?next=' + encodeURIComponent(safeNext(next) || '/meet'), 'cache-control': 'no-store' });
  h.append('set-cookie', 'vs_in=; Path=/; Secure; SameSite=Lax; Max-Age=0');
  return new Response(null, { status: 302, headers: h });
}
// POST /api/meet/start needs a session unless the body carries a booking token or a project invite.
export async function meetStartGate(request, env) {
  let d = {};
  try { const t = await request.clone().text(); d = t && t.length <= 20000 ? JSON.parse(t) : {}; } catch { d = {}; }
  if (d && (d.invite || d.token)) return null;
  let s = null;
  try { s = await session(request, env); } catch { s = null; }
  if (s) return null;
  return new Response(JSON.stringify({ ok: false, error: 'Please sign in to start a meeting with Alex.', signIn: '/portal?next=%2Fmeet' }), { status: 401, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
}
