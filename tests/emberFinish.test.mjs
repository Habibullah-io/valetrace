import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { toolDefinitions } from '../functions/_lib/ai/tools.js';
import { ungroundedClaims, allowedAmounts } from '../functions/_lib/ai/guard.js';
import { ALEX_IDENTITY } from '../functions/_lib/ai/identity.js';
import { sessionConfig, textComplete } from '../functions/_lib/ai/providers.js';
import { publicMeet } from '../functions/_lib/meetings.js';
import { clientReply } from '../functions/_lib/workflow.js';
import { applyGuardedSql } from '../functions/_lib/guardedSql.js';

const read = (path) => readFile(new URL(path, import.meta.url), 'utf8');

test('tool schemas are JSON Schema with array item types', () => {
  for (const tool of toolDefinitions()) {
    assert.equal(tool.parameters.type, 'object');
    assert.equal(typeof tool.description, 'string');
    assert.ok(tool.description.length > 8);
    for (const prop of Object.values(tool.parameters.properties)) {
      assert.equal(Object.values(prop).includes(undefined), false);
      if (prop.type === 'array') assert.equal(prop.items.type, 'string');
    }
  }
  assert.ok(toolDefinitions().some((tool) => tool.name === 'capture_contact'));
});

test('price guard catches shorthand money and relative dates', () => {
  const amounts = allowedAmounts([{ min: 299, max: 499 }], []);
  for (const sample of ['$3k', '3k USD', '$3.5k', 'three thousand dollars', 'next Friday', 'in 2 weeks', 'by end of month']) {
    assert.equal(ungroundedClaims(sample, { amounts }).flagged, true, sample);
  }
});

test('every Alex prompt carries the shared identity', async () => {
  const files = [
    '../functions/api/chat.js',
    '../functions/api/realtime/session.js',
    '../functions/_lib/ai/providers.js',
    '../functions/_lib/handover.js',
    '../functions/_lib/phases.js',
  ];
  for (const file of files) {
    const text = await read(file);
    assert.match(text, /ALEX_IDENTITY/);
    assert.doesNotMatch(text, /AI-assisted development|built by AI|AI-built|AI meeting agent|founder who built it|Draft Blueprint with AI/);
  }
  assert.match(sessionConfig({}).instructions, /virtual employee for client meetings/);
  assert.match(ALEX_IDENTITY, /our engineering team builds it/);
});

test('deleted stylesheets are not imported', async () => {
  const banned = ['chrome', 'v6', 'v11', 'v13', 'v15', 'landing', 'blueprint', 'v6.landing', 'global'].map((name) => `${name}.css`);
  const { readdir } = await import('node:fs/promises');
  const { join } = await import('node:path');
  const { fileURLToPath } = await import('node:url');
  const hits = [];
  async function walk(dir) {
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) {
        if (['node_modules', 'dist', 'docs', 'mock-src'].includes(entry.name)) continue;
        await walk(path);
      } else if (/\.(astro|ts|js|css|mjs)$/.test(entry.name)) {
        const text = await readFile(path, 'utf8');
        for (const name of banned) if (text.includes(name)) hits.push(path + ' ' + name);
      }
    }
  }
  await walk(fileURLToPath(new URL('..', import.meta.url)));
  assert.deepEqual(hits, []);
});

test('a stranger cannot attach a project and a missing secret is refused', async () => {
  const { DatabaseSync } = await import('node:sqlite');
  const db = new DatabaseSync(':memory:');
  db.exec(`CREATE TABLE ai_meetings (id INTEGER PRIMARY KEY, public_id TEXT NOT NULL UNIQUE, token_hash TEXT NOT NULL);
    CREATE TABLE kb_entries (id INTEGER PRIMARY KEY, project_id INTEGER NOT NULL DEFAULT 0, slug TEXT NOT NULL, type TEXT, title TEXT, body TEXT, source TEXT, updated_at TEXT, UNIQUE(project_id, slug));
    INSERT INTO kb_entries (project_id, slug, type, title, body) VALUES (1, 'secret-feature', 'feature', 'Private task board', 'Only for project 1');`);
  applyGuardedSql(db, await read('../migrations/0015_meetings_v2.sql'));
  const wrap = { prepare(sql) { let args = []; return { bind(...values) { args = values; return this; }, async run() { return db.prepare(sql).run(...args); }, async first() { return db.prepare(sql).get(...args) || null; }, async all() { return { results: db.prepare(sql).all(...args) }; } }; } };
  const env = { DB: wrap, AI_VOICE_PROVIDER: 'mock', AI_TEXT_PROVIDER: 'mock' };
  const readBody = async (req) => req.json();
  const started = await publicMeet('meet/start', 'POST', new Request('https://studio.example/api/meet/start', { method: 'POST', body: JSON.stringify({ kind: 'discovery', project: 1, consent: { ai: true, transcript: true } }) }), env, '198.51.100.8', readBody);
  const body = await started.json();
  assert.equal(started.status, 200);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM ai_meetings').get().n, 0);
  const bare = await publicMeet('meet/tool', 'POST', new Request('https://studio.example/api/meet/tool', { method: 'POST', body: JSON.stringify({ meetingId: body.meetingId, name: 'search_kb', args: { query: 'private task board' } }) }), env, '198.51.100.8', readBody);
  assert.equal(bare.status, 403);
  const found = await publicMeet('meet/tool', 'POST', new Request('https://studio.example/api/meet/tool', { method: 'POST', headers: { 'x-meeting-secret': body.meetingSecret }, body: JSON.stringify({ meetingId: body.meetingId, name: 'search_kb', args: { query: 'private task board' } }) }), env, '198.51.100.8', readBody);
  const kb = await found.json();
  assert.equal(kb.entries.some((entry) => entry.id === 'secret-feature'), false);
  const reply = await publicMeet('meet/reply', 'POST', new Request('https://studio.example/api/meet/reply', { method: 'POST', headers: { 'x-meeting-secret': body.meetingSecret }, body: JSON.stringify({ meetingId: body.meetingId, text: 'Will you build my app?' }) }), env, '198.51.100.8', readBody);
  assert.match((await reply.json()).text, /engineering team builds it/);
  const needs = await publicMeet('meet/reply', 'POST', new Request('https://studio.example/api/meet/reply', { method: 'POST', headers: { 'x-meeting-secret': body.meetingSecret }, body: JSON.stringify({ meetingId: body.meetingId, text: 'Before we build, here is the requirement: a booking page.' }) }), env, '198.51.100.8', readBody);
  assert.match((await needs.json()).text, /Before any build starts/);
  const walk = await publicMeet('meet/reply', 'POST', new Request('https://studio.example/api/meet/reply', { method: 'POST', headers: { 'x-meeting-secret': body.meetingSecret }, body: JSON.stringify({ meetingId: body.meetingId, text: 'Walk me through the finished project.' }) }), env, '198.51.100.8', readBody);
  assert.match((await walk.json()).text, /engineering team built/);
  db.close();
});

test('studio-wide knowledge entries do not duplicate', async () => {
  const { DatabaseSync } = await import('node:sqlite');
  const db = new DatabaseSync(':memory:');
  applyGuardedSql(db, await read('../migrations/0015_meetings_v2.sql'));
  const sql = 'INSERT INTO kb_entries (project_id, slug, type, title, body, source) VALUES (0, ?, ?, ?, ?, ?) ON CONFLICT(project_id, slug) DO UPDATE SET body=excluded.body';
  db.prepare(sql).run('studio-faq', 'faq', 'Hours', 'One business day', 'site');
  db.prepare(sql).run('studio-faq', 'faq', 'Hours', 'One business day', 'site');
  assert.equal(db.prepare('SELECT COUNT(*) n FROM kb_entries').get().n, 1);
  db.close();
});

test('database failures do not leak engine errors', async () => {
  const env = { DB: { prepare() { return { bind() { return this; }, async first() { throw new Error('D1_ERROR: SQLITE_ERROR near ai_meetings'); }, async all() { throw new Error('SQLITE_ERROR'); }, async run() { throw new Error('D1_ERROR'); } }; } } };
  const res = await publicMeet('meet/start', 'POST', new Request('https://studio.example/api/meet/start', { method: 'POST', body: JSON.stringify({ consent: { ai: true } }) }), env, '198.51.100.9', async (req) => req.json());
  const text = await res.text();
  assert.equal(res.status, 503);
  assert.equal(text.includes('D1_ERROR'), false);
  assert.equal(text.includes('SQLITE'), false);
  assert.match(text, /temporarily unavailable/);
});

test('discovery stays structured and project answers use the record', async () => {
  const instructions = sessionConfig({}).instructions;
  assert.match(instructions, /virtual employee for client meetings/);
  assert.match(instructions, /Must-haves:/);
  assert.match(instructions, /not stated/);
  assert.match(ALEX_IDENTITY, /our engineering team builds it/);
  const summary = await textComplete({ AI_TEXT_PROVIDER: 'mock' }, { messages: [{ role: 'user', content: 'Please give me a discovery summary' }] });
  assert.match(summary.text, /Goal:/);
  assert.match(summary.text, /not stated/);
  assert.doesNotMatch(summary.text, /\$\d/);
  const invoices = clientReply('What invoices are open?', { name: 'Sample', status: 'build' }, [{ label: 'Deposit', amount: 299, status: 'open' }], []);
  assert.match(invoices.text, /Deposit: \$299 \(open\)/);
  assert.match(invoices.text, /1 open invoice/);
  assert.doesNotMatch(invoices.text, /\$9,?999/);
  const mile = clientReply('Where are we?', { name: 'Sample', status: 'build' }, [], [{ title: 'Design', done: 0, state: 'in_progress' }]);
  assert.match(mile.text, /Current milestone: Design/);
});

test('home page starts its scroll scenes (sticky panels need the computed offsets)', async () => {
  const { readFile } = await import('node:fs/promises');
  const home = await readFile(new URL('../src/pages/index.astro', import.meta.url), 'utf8');
  assert.match(home, /import \{ initLanding \} from '..\/scripts\/landing'/);
  assert.match(home, /\binitLanding\(\)/);
});
