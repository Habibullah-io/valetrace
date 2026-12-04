import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { applyGuardedSql } from '../functions/_lib/guardedSql.js';
import { validateToolCall } from '../functions/_lib/ai/tools.js';
import { rankEntries } from '../functions/_lib/ai/kb.js';
import { allowedAmounts, ungroundedClaims } from '../functions/_lib/ai/guard.js';
import { createVoiceSession, textComplete } from '../functions/_lib/ai/providers.js';
import { adminMeet, publicMeet } from '../functions/_lib/meetings.js';

function wrap(db) {
  return { prepare(sql) { let args = []; return { bind(...values) { args = values; return this; }, async run() { return db.prepare(sql).run(...args); }, async first() { return db.prepare(sql).get(...args) || null; }, async all() { return { results: db.prepare(sql).all(...args) }; } }; } };
}

test('guarded migrations apply twice', async () => {
  const { DatabaseSync } = await import('node:sqlite');
  const db = new DatabaseSync(':memory:');
  db.exec('CREATE TABLE bookings (id INTEGER PRIMARY KEY); CREATE TABLE projects (id INTEGER PRIMARY KEY); CREATE TABLE build_log (id INTEGER PRIMARY KEY); CREATE TABLE events (id INTEGER PRIMARY KEY);');
  for (const name of ['0012_meeting_tokens.sql', '0013_phase4.sql', '0014_handover.sql', '0015_meetings_v2.sql']) {
    const sql = await readFile(new URL('../migrations/' + name, import.meta.url), 'utf8');
    applyGuardedSql(db, sql);
    applyGuardedSql(db, sql);
  }
  assert.equal(db.prepare("SELECT name FROM sqlite_master WHERE name='meeting_invites'").get().name, 'meeting_invites');
  assert.ok(db.prepare("SELECT name FROM pragma_table_info('bookings')").all().some((row) => row.name === 'join_token_hash'));
  db.close();
});

test('tool schemas reject unknown tools and arguments', () => {
  assert.equal(validateToolCall('search_kb', { query: 'tasks' }).ok, true);
  assert.equal(validateToolCall('nope', {}).ok, false);
  assert.equal(validateToolCall('search_kb', { query: 'tasks', extra: 1 }).ok, false);
  assert.equal(validateToolCall('add_note', { type: 'discount', text: 'no' }).ok, false);
  assert.equal(validateToolCall('add_note', { type: 'question', text: 'Confirm the launch date' }).ok, true);
});

test('search_kb ranks title matches first', () => {
  const hits = rankEntries([
    { slug: 'other', title: 'Billing', body: 'Invoices' },
    { slug: 'feat-tasks', title: 'Tasks', body: 'Create a sample task' },
  ], 'create a task');
  assert.equal(hits[0].slug, 'feat-tasks');
});

test('price guard flags an amount that is not published', () => {
  const amounts = allowedAmounts([{ min: 1500, max: 4000 }], [35]);
  const clean = ungroundedClaims('A Launch Site is $1,500 to $4,000.', { amounts });
  const flagged = ungroundedClaims('I can do it for $9,999.', { amounts });
  assert.equal(clean.flagged, false);
  assert.equal(flagged.flagged, true);
  assert.match(flagged.money.join(' '), /9,999/);
});

test('xAI voice session returns an ephemeral token and hides upstream errors', async () => {
  const ok = await createVoiceSession({ XAI_API_KEY: 'test', AI_VOICE_PROVIDER: 'xai' }, async () => new Response(JSON.stringify({ client_secret: { value: 'short-lived' } }), { status: 200 }));
  assert.equal(ok.ephemeralToken, 'short-lived');
  assert.equal(ok.sessionConfig.tools.some((tool) => tool.name === 'web_search'), false);
  const down = await createVoiceSession({ XAI_API_KEY: 'test', AI_VOICE_PROVIDER: 'xai' }, async () => new Response('secret upstream detail', { status: 500 }));
  assert.equal(down.provider, 'text');
  assert.equal(JSON.stringify(down).includes('secret upstream detail'), false);
  const text = await textComplete({ AI: { async run() { return { response: 'From workers' }; } } }, { messages: [{ role: 'user', content: 'Hi' }] });
  assert.equal(text.provider, 'workers');
});

test('meeting start, cited search, flagged price and a pending follow-up', async () => {
  const { DatabaseSync } = await import('node:sqlite');
  const db = new DatabaseSync(':memory:');
  for (const name of ['0015_meetings_v2.sql']) {
    applyGuardedSql(db, await readFile(new URL('../migrations/' + name, import.meta.url), 'utf8'));
  }
  const env = { DB: wrap(db), AI_VOICE_PROVIDER: 'mock' };
  const read = async (req) => req.json();
  const started = await publicMeet('meet/start', 'POST', new Request('https://studio.example/api/meet/start', { method: 'POST', body: JSON.stringify({ kind: 'discovery', consent: { ai: true, transcript: true } }) }), env, '203.0.113.8', read);
  const startBody = await started.json();
  assert.equal(started.status, 200);
  assert.equal(startBody.provider, 'mock');
  const secret = startBody.meetingSecret;
  const authed = (url, payload) => new Request(url, { method: 'POST', headers: { 'x-meeting-secret': secret }, body: JSON.stringify(payload) });
  const found = await publicMeet('meet/tool', 'POST', authed('https://studio.example/api/meet/tool', { meetingId: startBody.meetingId, name: 'search_kb', args: { query: 'published price ranges' } }), env, '203.0.113.8', read);
  const kb = await found.json();
  assert.ok(kb.entries.some((entry) => entry.id === 'studio-prices'));
  await publicMeet('meet/message', 'POST', authed('https://studio.example/api/meet/message', { meetingId: startBody.meetingId, id: 'm1', role: 'assistant', text: 'I can start it for $9,999 next Tuesday.' }), env, '203.0.113.8', read);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM meeting_notes').get().n > 0, true);
  const ended = await publicMeet('meet/end', 'POST', authed('https://studio.example/api/meet/end', { meetingId: startBody.meetingId, minutes: 1 }), env, '203.0.113.8', read);
  assert.equal((await ended.json()).followup, 'pending');
  const invite = await adminMeet('invites', ['admin', 'invites'], 'POST', new Request('https://studio.example/api/admin/invites', { method: 'POST', body: JSON.stringify({ project_id: 1, days: 7, single_use: true }) }), env, read);
  const inviteBody = await invite.json();
  assert.match(inviteBody.path, /^\/meet\/p\/[a-f0-9]{48}$/);
  const token = inviteBody.path.split('/').pop();
  const joined = await publicMeet('meet/start', 'POST', new Request('https://studio.example/api/meet/start', { method: 'POST', body: JSON.stringify({ kind: 'project', invite: token, consent: { ai: true, transcript: true } }) }), env, '203.0.113.9', read);
  assert.equal(joined.status, 200);
  const again = await publicMeet('meet/start', 'POST', new Request('https://studio.example/api/meet/start', { method: 'POST', body: JSON.stringify({ kind: 'project', invite: token, consent: { ai: true, transcript: true } }) }), env, '203.0.113.10', read);
  assert.equal(again.status, 403);
  db.close();
});

test('public copy and prompts avoid the banned phrases', async () => {
  const banned = [/pakistan/i, /\bpkr\b/i, /Rs /, /new builds only/i, /\brescue\b/i, /whatsapp/i, /phone call/i, /video call/i];
  const roots = ['src', 'functions', 'marketing'];
  const hits = [];
  async function walk(dir) {
    let entries = [];
    try { entries = await readdir(dir, { withFileTypes: true }); } catch { return; }
    for (const entry of entries) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) { if (entry.name === 'node_modules' || entry.name === '_internal') continue; await walk(path); continue; }
      if (!/\.(astro|ts|js|mjs|md|css)$/.test(entry.name)) continue;
      const text = await readFile(path, 'utf8');
      for (const pattern of banned) if (pattern.test(text)) hits.push(`${path} :: ${pattern}`);
    }
  }
  for (const root of roots) await walk(fileURLToPath(new URL('../' + root, import.meta.url)));
  assert.deepEqual(hits, []);
});

test('redirects keep real pages and drop dead anchors', async () => {
  const text = await readFile(new URL('../public/_redirects', import.meta.url), 'utf8');
  assert.equal(text.includes('/book /start'), false);
  assert.equal(text.includes('/#demos'), false);
  assert.equal(text.includes('/#build'), false);
  assert.equal(text.includes('/legal /terms'), false);
  assert.match(text, /\/portal\/:project\/handover \/portal\/handover\/\?project=:project 302/);
});
