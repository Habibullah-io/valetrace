import test from 'node:test';
import assert from 'node:assert/strict';
import { onRequestPost } from '../functions/api/realtime/session.js';

test('realtime endpoint fails closed when the server key is missing', async () => {
  const request = new Request('https://example.test/api/realtime/session', { method: 'POST', headers: { 'content-type': 'application/sdp' }, body: 'v=0\\r\\n' });
  const response = await onRequestPost({ request, env: {} });
  assert.equal(response.status, 503);
  assert.match((await response.json()).error, /not configured/i);
});

test('realtime endpoint rejects non-SDP requests', async () => {
  const request = new Request('https://example.test/api/realtime/session', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
  const response = await onRequestPost({ request, env: { OPENAI_API_KEY: 'server-only-test-key' } });
  assert.equal(response.status, 415);
});

test('scheduled bookings use a private hashed room token and enforce the room window', async () => {
  const { readFile } = await import('node:fs/promises');
  const [v8, migration, voice, bookingPage, bookingScript, meetScript] = await Promise.all([
    readFile(new URL('../functions/_lib/v8.js', import.meta.url), 'utf8'),
    readFile(new URL('../migrations/0012_meeting_tokens.sql', import.meta.url), 'utf8'),
    readFile(new URL('../functions/api/realtime/session.js', import.meta.url), 'utf8'),
    readFile(new URL('../src/pages/book.astro', import.meta.url), 'utf8'),
    readFile(new URL('../src/scripts/book.ts', import.meta.url), 'utf8'),
    readFile(new URL('../src/scripts/meet.ts', import.meta.url), 'utf8'),
  ]);
  assert.match(v8, /p === 'slots' && m === 'GET'/);
  assert.match(v8, /p === 'book' && m === 'POST'/);
  assert.match(v8, /join_token_hash/);
  assert.match(v8, /p === 'meeting\/verify' && m === 'GET'/);
  assert.match(migration, /ADD COLUMN join_token_hash TEXT/);
  assert.match(migration, /ADD COLUMN duration INTEGER/);
  assert.match(voice, /x-meeting-token/);
  assert.match(voice, /15 \* 60000/);
  assert.match(bookingPage, /scripts\/book/);
  assert.match(bookingScript, /api\/slots/);
  assert.match(bookingScript, /api\/book/);
  assert.match(meetScript, /api\/meeting\/verify/);
});

test('booking reserves an available slot and returns a unique hashed-token room link', async () => {
  const { DatabaseSync } = await import('node:sqlite');
  const { public8, slots8 } = await import('../functions/_lib/v8.js');
  const db = new DatabaseSync(':memory:');
  db.exec(`
    CREATE TABLE settings (k TEXT PRIMARY KEY, v TEXT NOT NULL);
    CREATE TABLE bookings (id INTEGER PRIMARY KEY AUTOINCREMENT, slot TEXT UNIQUE NOT NULL, name TEXT NOT NULL, email TEXT NOT NULL, topic TEXT, notes TEXT, status TEXT DEFAULT 'confirmed', created_at TEXT DEFAULT CURRENT_TIMESTAMP, join_token_hash TEXT UNIQUE, duration INTEGER NOT NULL DEFAULT 30);
    CREATE TABLE leads (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT, email TEXT, source TEXT, note TEXT, stage TEXT);
    CREATE TABLE attachments (token TEXT, ctx TEXT, ref TEXT);
    CREATE TABLE rl (k TEXT PRIMARY KEY, n INTEGER, exp INTEGER);
  `);
  db.prepare('INSERT INTO settings (k,v) VALUES (?,?)').run('avail', JSON.stringify({ tz: 'UTC', days: [0,1,2,3,4,5,6], start: '00:00', end: '23:59', step: 30, blocked: [], horizon: 14 }));
  const env = { OPENAI_API_KEY: 'test-server-key', DB: { prepare(sql) { let args = []; return { bind(...values) { args = values; return this; }, async run() { const result = db.prepare(sql).run(...args); return { meta: { changes: Number(result.changes), last_row_id: Number(result.lastInsertRowid) } }; }, async first() { return db.prepare(sql).get(...args) || null; }, async all() { return { results: db.prepare(sql).all(...args) }; } }; } } };
  const slot = (await slots8(env))[0];
  const quiet = await public8('slots', 'GET', new Request('https://studio.example/api/slots'), { ...env, OPENAI_API_KEY: undefined }, '198.51.100.9', async () => ({}));
  assert.equal((await quiet.json()).voice_ready, false);
  const makeRequest = () => new Request('https://studio.example/api/book', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ slot, name: 'Test Client', email: 'client@example.com', topic: 'Custom SaaS', notes: 'Need a discovery session' }) });
  const response = await public8('book', 'POST', makeRequest(), env, '198.51.100.10', (req) => req.json());
  const result = await response.json();
  assert.equal(response.status, 200);
  assert.equal(result.ok, true);
  assert.match(result.join_url, /^https:\/\/studio\.example\/meet\?token=[a-f0-9]{48}$/);
  const rawToken = new URL(result.join_url).searchParams.get('token');
  const storedHash = db.prepare('SELECT join_token_hash FROM bookings WHERE slot=?').get(slot).join_token_hash;
  assert.notEqual(storedHash, rawToken);
  assert.equal(storedHash.length, 64);
  const duplicate = await public8('book', 'POST', makeRequest(), env, '198.51.100.10', (req) => req.json());
  assert.equal(duplicate.status, 409);
  db.prepare('UPDATE bookings SET slot=? WHERE slot=?').run(new Date(Date.now() + 5 * 60000).toISOString(), slot);
  const verifyReq = new Request(`https://studio.example/api/meeting/verify?token=${rawToken}`);
  const verified = await public8('meeting/verify', 'GET', verifyReq, env, '198.51.100.10', () => ({}));
  assert.equal((await verified.json()).can_join, true);
  db.close();
});
