import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { devLoginAllowed, isProductionHost, meetPageGate, meetStartGate, safeNext, verifyRedirect } from '../functions/_lib/authgate.js';
import { onRequest } from '../functions/api/[[path]].js';

const SCHEMA = 'CREATE TABLE rl (k TEXT PRIMARY KEY, n INTEGER NOT NULL, exp INTEGER NOT NULL);' +
  'CREATE TABLE users (id INTEGER PRIMARY KEY AUTOINCREMENT, email TEXT UNIQUE NOT NULL, name TEXT, company TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP);' +
  'CREATE TABLE magic (hash TEXT PRIMARY KEY, email TEXT NOT NULL, exp INTEGER NOT NULL, used INTEGER DEFAULT 0, dev_link TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP);' +
  'CREATE TABLE sessions (hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL, csrf TEXT NOT NULL, exp INTEGER NOT NULL, created_at TEXT DEFAULT CURRENT_TIMESTAMP);';
function d1() {
  const db = new DatabaseSync(':memory:'); db.exec(SCHEMA);
  const wrap = { prepare(sql) { let args = []; return { bind(...v) { args = v; return this; }, async run() { return db.prepare(sql).run(...args); }, async first() { return db.prepare(sql).get(...args) || null; }, async all() { return { results: db.prepare(sql).all(...args) }; } }; } };
  return { db, wrap };
}
const call = (env, path, init = {}, host = 'verishipped.pages.dev') => {
  const req = new Request('https://' + host + '/api/' + path, init);
  return onRequest({ request: req, env, params: { path: path.split('?')[0].split('/') }, waitUntil: () => {} });
};
const post = (b, headers = {}) => ({ method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(b) });

test('dev email login is never allowed on a production host', () => {
  assert.equal(devLoginAllowed({}, 'https://verishipped.pages.dev/'), false);
  assert.equal(devLoginAllowed({ DEV_EMAIL_LOGIN: '1' }, 'http://localhost:4321/'), true);
  assert.equal(devLoginAllowed({ DEV_EMAIL_LOGIN: '1' }, 'https://valetrace.com/api/auth/dev'), false);
  assert.equal(devLoginAllowed({ DEV_EMAIL_LOGIN: '1' }, 'https://www.valetrace.com/'), false);
  assert.equal(devLoginAllowed({ DEV_EMAIL_LOGIN: '1', PRODUCTION_HOST: 'verishipped.pages.dev' }, 'https://verishipped.pages.dev/'), false);
  assert.equal(devLoginAllowed({ DEV_EMAIL_LOGIN: '1' }, 'https://preview.verishipped.pages.dev/'), true);
  assert.equal(isProductionHost('valetrace.com'), true);
});

test('next only allows the sign-in destinations', () => {
  assert.equal(safeNext('/meet'), '/meet');
  assert.equal(safeNext('/meet?invite=abc'), '/meet?invite=abc');
  assert.equal(safeNext('https://evil.example/meet'), '');
  assert.equal(safeNext('//evil.example'), '');
  assert.equal(safeNext('/admin'), '');
  assert.equal(verifyRedirect('/meet'), '/portal?next=%2Fmeet');
  assert.equal(verifyRedirect('/x'), '/portal');
});

test('new emails get a magic link that carries next across devices, and verify creates the account', async () => {
  const { db, wrap } = d1(); const env = { DB: wrap };
  const r = await call(env, 'auth/request', post({ email: 'New.Client@Example.com', next: '/meet' }));
  assert.equal(r.status, 200);
  const row = db.prepare('SELECT * FROM magic').get();
  assert.equal(row.email, 'new.client@example.com');
  assert.match(row.dev_link, /\/api\/auth\/verify\?t=[a-f0-9]{64}&next=%2Fmeet$/);
  const t = row.dev_link.match(/t=([a-f0-9]+)/)[1];
  const v = await call(env, 'auth/verify?t=' + t + '&next=%2Fmeet');
  assert.equal(v.status, 302);
  assert.equal(v.headers.get('location'), '/portal?next=%2Fmeet');
  assert.match(v.headers.get('set-cookie') || '', /vs_sess=[a-f0-9]+; Path=\/; HttpOnly; Secure; SameSite=Lax/);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM users WHERE email=?').get('new.client@example.com').n, 1);
  const again = await call(env, 'auth/verify?t=' + t);
  assert.match(again.headers.get('location'), /e=expired/);
  await call(env, 'auth/request', post({ email: 'x@example.com', next: 'https://evil.example' }));
  assert.doesNotMatch(db.prepare("SELECT dev_link FROM magic WHERE email='x@example.com'").get().dev_link, /next=/);
});

test('dev login route and config follow the host gate', async () => {
  const { wrap } = d1(); const env = { DB: wrap, DEV_EMAIL_LOGIN: '1' };
  const prod = await call(env, 'auth/dev', post({ email: 'a@example.com' }), 'valetrace.com');
  assert.equal(prod.status, 404);
  const cfg = await (await call(env, 'auth/config', {}, 'valetrace.com')).json();
  assert.equal(cfg.devEmail, false);
  const ok = await call(env, 'auth/dev', post({ email: 'a@example.com' }), 'localhost');
  assert.equal(ok.status, 200);
});

test('/meet and /api/meet/start need a session unless there is an invite or booking token', async () => {
  const { wrap } = d1(); const env = { DB: wrap };
  const out = await meetPageGate(new Request('https://verishipped.pages.dev/meet'), env);
  assert.equal(out.status, 302);
  assert.equal(out.headers.get('location'), '/portal?next=%2Fmeet');
  assert.equal(await meetPageGate(new Request('https://verishipped.pages.dev/meet?invite=abc'), env), null);
  assert.equal(await meetPageGate(new Request('https://verishipped.pages.dev/meet?token=abc'), env), null);
  assert.equal(await meetPageGate(new Request('https://verishipped.pages.dev/meet/p/abc'), env), null);
  const denied = await meetStartGate(new Request('https://x/api/meet/start', post({ consent: { ai: true } })), env);
  assert.equal(denied.status, 401);
  assert.equal(await meetStartGate(new Request('https://x/api/meet/start', post({ invite: 'abc' })), env), null);
  // with a real session cookie both gates let the visitor through
  const s = await call({ DB: wrap, DEV_EMAIL_LOGIN: '1' }, 'auth/dev', post({ email: 'b@example.com' }), 'localhost');
  const cookie = (s.headers.get('set-cookie') || '').match(/vs_sess=[a-f0-9]+/)[0];
  assert.equal(await meetPageGate(new Request('https://verishipped.pages.dev/meet', { headers: { cookie } }), env), null);
  assert.equal(await meetStartGate(new Request('https://x/api/meet/start', post({}, { cookie })), env), null);
  const viaApi = await call(env, 'meet/start', post({ consent: { ai: true } }));
  assert.equal(viaApi.status, 401);
});
