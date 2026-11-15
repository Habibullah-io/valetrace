import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';

const page = readFileSync(new URL('../src/pages/meet.astro', import.meta.url), 'utf8');
const script = readFileSync(new URL('../src/scripts/employee.ts', import.meta.url), 'utf8');
const api = readFileSync(new URL('../functions/_lib/employee.js', import.meta.url), 'utf8');
const router = readFileSync(new URL('../functions/api/[[path]].js', import.meta.url), 'utf8');
const admin = readFileSync(new URL('../src/scripts/admin.ts', import.meta.url), 'utf8');
const migration = readFileSync(new URL('../migrations/0011_ai_employee.sql', import.meta.url), 'utf8');

test('virtual employee page and client script are present', () => {
  assert.ok(existsSync(new URL('../src/pages/meet.astro', import.meta.url)));
  assert.match(page, /Alex/);
  assert.match(page, /meet-consent/);
  assert.match(script, /SpeechRecognition/);
  assert.match(script, /speechSynthesis/);
});

test('public meeting API requires consent and uses an opaque session token', () => {
  assert.match(api, /d\.consent !== true/);
  assert.match(api, /token_hash/);
  assert.match(api, /await sha\(token\)/);
  assert.match(api, /rateLimit/);
});

test('meeting transcript is stored and converted into a CRM lead when contact details exist', () => {
  assert.match(api, /ai_meeting_messages/);
  assert.match(api, /virtual-employee/);
  assert.match(api, /UPDATE ai_meetings SET status='completed'/);
});

test('admin studio exposes AI meetings and transcript review', () => {
  assert.match(admin, /\['employee', 'AI meetings', 'Bot'\]/);
  assert.match(admin, /employee\/meeting\//);
  assert.match(router, /adminEmployee/);
});

test('migration creates isolated meeting and message tables with consent field', () => {
  assert.match(migration, /CREATE TABLE IF NOT EXISTS ai_meetings/);
  assert.match(migration, /CREATE TABLE IF NOT EXISTS ai_meeting_messages/);
  assert.match(migration, /consent INTEGER NOT NULL DEFAULT 0/);
});

test('meeting lifecycle stores transcript and links a completed enquiry to the CRM', async () => {
  const { DatabaseSync } = await import('node:sqlite');
  const { publicEmployee } = await import('../functions/_lib/employee.js');
  const db = new DatabaseSync(':memory:');
  db.exec(`CREATE TABLE ai_meetings (id INTEGER PRIMARY KEY, public_id TEXT UNIQUE, token_hash TEXT, name TEXT, email TEXT, company TEXT, intent TEXT, status TEXT DEFAULT 'active', provider TEXT DEFAULT 'rules', lead_id INTEGER, summary TEXT, report TEXT, consent INTEGER, ip_hash TEXT, started_at TEXT DEFAULT CURRENT_TIMESTAMP, ended_at TEXT, updated_at TEXT DEFAULT CURRENT_TIMESTAMP);
    CREATE TABLE ai_meeting_messages (id INTEGER PRIMARY KEY, meeting_id INTEGER, role TEXT, content TEXT, provider TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP);
    CREATE TABLE leads (id INTEGER PRIMARY KEY, name TEXT, email TEXT, source TEXT, note TEXT, session TEXT);
    CREATE TABLE rl (k TEXT PRIMARY KEY,n INTEGER,exp INTEGER);`);
  const DB = { prepare(sql) { let args=[]; return { bind(...a) { args=a; return this; }, async first() { return db.prepare(sql).get(...args) || null; }, async all() { return { results: db.prepare(sql).all(...args) }; }, async run() { return db.prepare(sql).run(...args); } }; } };
  const env = { DB };
  const create = await publicEmployee('meet/session', 'POST', new Request('https://example.test/api/meet/session', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: 'Taylor', email: 'taylor@example.com', company: 'Northwind', consent: true }) }), env);
  assert.equal(create.status, 201);
  const started = await create.json();
  const message = await publicEmployee('meet/message', 'POST', new Request('https://example.test/api/meet/message', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: started.id, token: started.token, message: 'I need a website for my company.' }) }), env);
  assert.equal(message.status, 200);
  const finished = await publicEmployee('meet/finish', 'POST', new Request('https://example.test/api/meet/finish', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: started.id, token: started.token }) }), env);
  assert.equal(finished.status, 200);
  assert.equal((await finished.json()).leadCreated, true);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM ai_meeting_messages').get().n, 2);
  assert.equal(db.prepare('SELECT source FROM leads').get().source, 'virtual-employee');
  assert.equal(db.prepare('SELECT status FROM ai_meetings').get().status, 'completed');
  db.close();
});
