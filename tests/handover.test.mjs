import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { DatabaseSync } from 'node:sqlite';
import { onRequestPost } from '../functions/api/realtime/session.js';
import {
  applyPreviewPlan, endHandoverSession, gateWalkthroughAction, generateRecap, getHandoverContext,
  previewTransport, recordHandoverAction, startHandoverSession, WALKTHROUGH_TOOLS,
} from '../functions/_lib/handover.js';

const SCHEMA = `
CREATE TABLE projects (
  id INTEGER PRIMARY KEY, user_id INTEGER, proposal_id INTEGER, name TEXT, status TEXT, staging_url TEXT,
  production_url TEXT, handover_state TEXT, feature_map TEXT, warranty_expires_at TEXT, package_type TEXT
);
CREATE TABLE proposals (
  id INTEGER PRIMARY KEY, user_id INTEGER, title TEXT, scope TEXT, kind TEXT, blueprint_json TEXT, status TEXT
);
CREATE TABLE build_log (
  id INTEGER PRIMARY KEY, project_id INTEGER, summary TEXT, ci_status TEXT, human_reviewed INTEGER,
  visible INTEGER, internal INTEGER, source TEXT, url TEXT, created_at TEXT
);
CREATE TABLE change_requests (
  id INTEGER PRIMARY KEY, project_id INTEGER, user_id INTEGER, body TEXT, source TEXT, status TEXT, message_id INTEGER
);
CREATE TABLE handover_sessions (
  id INTEGER PRIMARY KEY, project_id INTEGER, started_at TEXT DEFAULT CURRENT_TIMESTAMP, ended_at TEXT,
  transcript_ref TEXT, action_log TEXT, recap_text TEXT
);
CREATE TABLE messages (id INTEGER PRIMARY KEY, project_id INTEGER, author TEXT, body TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE audit_events (id INTEGER PRIMARY KEY, actor TEXT, action TEXT, target TEXT, detail TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP);
`;

function makeEnv() {
  const db = new DatabaseSync(':memory:');
  db.exec(SCHEMA);
  const env = { DB: { prepare(sql) { const stmt = { sql, args: [], bind(...a) { this.args = a; return this; }, async run() { const info = db.prepare(this.sql).run(...this.args); return { meta: { changes: Number(info.changes), last_row_id: Number(info.lastInsertRowid) } }; }, async first() { return db.prepare(this.sql).get(...this.args) || null; }, async all() { return { results: db.prepare(this.sql).all(...this.args) }; } }; return stmt; } } };
  return { db, env };
}

const BLUEPRINT = {
  summary: 'A clinic dashboard',
  screens: [{ name: 'Dashboard', purpose: 'Shows the live filters' }],
  features: [{ name: 'Filters', detail: 'Filter the appointment list', priority: 'must' }],
  milestones: [{ title: 'Build', days: 3, deliverable: 'Staging' }],
  out_of_scope: ['Native apps'],
};

function seed(db) {
  db.prepare('INSERT INTO projects (id, user_id, proposal_id, name, status, handover_state, warranty_expires_at) VALUES (4, 1, 9, ?, ?, ?, ?)').run('Northwind', 'launched', 'ready_for_handover', '2026-12-01');
  db.prepare('INSERT INTO proposals (id, user_id, title, scope, kind, blueprint_json, status) VALUES (9, 1, ?, ?, ?, ?, ?)').run('Northwind blueprint', 'A clinic dashboard', 'blueprint', JSON.stringify(BLUEPRINT), 'accepted');
  db.prepare('INSERT INTO build_log (id, project_id, summary, visible, internal, source, ci_status) VALUES (2, 4, ?, 1, 0, ?, ?)').run('Filters are on staging', 'github', 'pass');
  db.prepare('INSERT INTO build_log (id, project_id, summary, visible, internal, source) VALUES (3, 4, ?, 1, 1, ?)').run('Internal note', 'github');
  db.prepare('INSERT INTO build_log (id, project_id, summary, visible, internal, source) VALUES (5, 4, ?, 1, 0, ?)').run('Secret row', 'internal');
  db.prepare("INSERT INTO change_requests (id, project_id, user_id, body, source, status) VALUES (1, 4, 1, ?, 'manual', 'accepted')").run('Added a pricing table after the blueprint was signed');
  db.prepare("INSERT INTO change_requests (id, project_id, user_id, body, source, status) VALUES (2, 4, 1, ?, 'manual', 'declined')").run('Please add a blog');
  db.prepare("INSERT INTO change_requests (id, project_id, user_id, body, source, status) VALUES (3, 4, 1, ?, 'manual', 'new')").run('Waiting on a quote for chat');
}

test('getHandoverContext merges the blueprint, build log, and feature map and flags out-of-scope items', async () => {
  const { db, env } = makeEnv();
  seed(db);
  const ctx = await getHandoverContext(env, 4);
  assert.equal(ctx.ready, true);
  assert.equal(ctx.blueprint.phases[0].title, 'Build');
  assert.equal(ctx.blueprint.phases[0].days, 3);
  assert.ok(ctx.feature_map.pages.some((page) => page.path === '/dashboard'));
  assert.match(ctx.shipped, /Filters are on staging/);
  assert.match(ctx.shipped, /pricing table/);
  assert.equal(ctx.shipped.includes('Internal note'), false);
  assert.equal(ctx.shipped.includes('Secret row'), false);
  assert.equal(ctx.shipped.includes('Please add a blog'), false);
  assert.equal(ctx.shipped.includes('Waiting on a quote for chat'), false);
  assert.equal(ctx.open_changes[0].body, 'Waiting on a quote for chat');
  assert.ok(ctx.out_of_scope.includes('Native apps'));
  assert.ok(ctx.limitations.some((item) => item.kind === 'out_of_scope' && item.text === 'Native apps'));
  assert.ok(ctx.limitations.some((item) => item.kind === 'warranty'));
  const again = await getHandoverContext(env, 4);
  assert.equal(again.feature_map.generated_at, ctx.feature_map.generated_at);
  db.close();
});

test('the walkthrough allowlist rejects demos that are not pre-approved', async () => {
  const { db, env } = makeEnv();
  seed(db);
  const started = await startHandoverSession(env, 4, 'ada@example.com');
  assert.equal(started.ok, true);
  const blocked = await recordHandoverAction(env, { projectId: 4, sessionId: started.id, action: { name: 'demo_interaction', id: 'delete-account' } });
  assert.equal(blocked.status, 403);
  const payment = await recordHandoverAction(env, { projectId: 4, sessionId: started.id, action: { name: 'pay_invoice', id: '1' } });
  assert.equal(payment.status, 403);
  const opened = await recordHandoverAction(env, { projectId: 4, sessionId: started.id, action: { name: 'navigate_preview', path: '/dashboard' } });
  assert.equal(opened.ok, true);
  assert.equal(opened.decision.confirm, false);
  assert.equal(opened.entry.line, 'Opened /dashboard');
  const map = { feature_map: { pages: [{ path: '/dashboard', title: 'Dashboard', anchors: [] }], demos: [{ id: 'open-filters', description: 'Open the filter control' }] }, build_log: [] };
  const demo = gateWalkthroughAction({ name: 'demo_interaction', id: 'open-filters' }, map);
  assert.equal(demo.ok, true);
  assert.equal(demo.confirm, true);
  assert.equal(gateWalkthroughAction({ name: 'demo_interaction', id: 'charge-card' }, map).ok, false);
  assert.equal(WALKTHROUGH_TOOLS.some((tool) => /pay|delete|charge|send/.test(tool.name)), false);
  db.close();
});

test('recap generation drops any claim that is not in the handover context', async () => {
  const { db, env } = makeEnv();
  seed(db);
  const started = await startHandoverSession(env, 4, 'ada@example.com');
  const context = await getHandoverContext(env, 4);
  const recap = generateRecap({
    context,
    actionLog: [
      { line: 'Opened /dashboard', trace: { kind: 'page', path: '/dashboard' } },
      { line: 'Build took 3 days', trace: { kind: 'duration', days: 3, item: 'Build' } },
      { line: 'This took 9 days', trace: { kind: 'duration', days: 9, item: 'Build' } },
      { line: 'This satisfies the blueprint item about exports', trace: { kind: 'page', path: '/dashboard' } },
    ],
    questions: [{ body: 'Can we add exports later?', drafted: false }],
  });
  assert.match(recap.text, /Opened \/dashboard/);
  assert.match(recap.text, /Build took 3 days/);
  assert.equal(recap.text.includes('9 days'), false);
  assert.equal(recap.text.includes('blueprint item about exports'), false);
  assert.match(recap.text, /Can we add exports later/);
  assert.equal(recap.drafts[0].status, 'draft');
  assert.equal(recap.drafts[0].sent, false);
  db.prepare('UPDATE handover_sessions SET action_log=? WHERE id=?').run(JSON.stringify([
    { line: 'Opened /dashboard', trace: { kind: 'page', path: '/dashboard' } },
    { line: 'This took 9 days', trace: { kind: 'duration', days: 9, item: 'Build' } },
  ]), started.id);
  const ended = await endHandoverSession(env, { projectId: 4, sessionId: started.id, userId: 1, questions: [{ body: 'Can we add exports later?', drafted: false }], transcript: [{ speaker: 'Alex', text: 'Here is the dashboard.' }] });
  assert.equal(ended.ok, true);
  const message = db.prepare('SELECT body FROM messages WHERE id=?').get(ended.message_id);
  assert.equal(message.body.includes('9 days'), false);
  assert.match(message.body, /Opened \/dashboard/);
  assert.match(message.body, /Native apps/);
  const draft = db.prepare('SELECT status FROM change_requests WHERE body=?').get('Can we add exports later?');
  assert.equal(draft.status, 'draft');
  assert.equal(db.prepare("SELECT action FROM audit_events WHERE action='handover.session.ended'").get().action, 'handover.session.ended');
  db.close();
});

test('a blocked iframe falls back to the postMessage bridge without dropping the action', async () => {
  const denied = previewTransport({ headers: { 'x-frame-options': 'DENY' } });
  const locked = previewTransport({ headers: { 'content-security-policy': "default-src 'self'; frame-ancestors 'none'" } });
  const blocked = previewTransport({ iframeBlocked: true });
  assert.equal(denied.mode, 'postMessage');
  assert.equal(locked.mode, 'postMessage');
  assert.equal(blocked.reason, 'iframe-blocked');
  const decision = gateWalkthroughAction({ name: 'navigate_preview', path: '/dashboard' }, { feature_map: { pages: [{ path: '/dashboard', title: 'Dashboard', anchors: [] }], demos: [] } });
  const plan = applyPreviewPlan(decision, denied, null);
  assert.equal(plan.applied, true);
  assert.equal(plan.via, 'instruction');
  assert.match(plan.line, /\/dashboard/);
  let src = '';
  const embedded = applyPreviewPlan(decision, previewTransport({ headers: {} }), { setSrc(path) { src = path; } });
  assert.equal(embedded.via, 'iframe');
  assert.equal(src, '/dashboard');
  const bridge = await readFile(new URL('../public/handover-bridge.js', import.meta.url), 'utf8');
  assert.match(bridge, /valetrace-handover/);
  assert.match(bridge, /dataset\.origin/);
  const [meet, page, voice, portal] = await Promise.all([
    readFile(new URL('../src/scripts/meet.ts', import.meta.url), 'utf8'),
    readFile(new URL('../src/scripts/handover.ts', import.meta.url), 'utf8'),
    readFile(new URL('../functions/api/realtime/session.js', import.meta.url), 'utf8'),
    readFile(new URL('../src/scripts/portalvt.ts', import.meta.url), 'utf8'),
  ]);
  assert.match(meet, /openRealtimeSession/);
  assert.match(meet, /api\/meeting\/verify/);
  assert.match(page, /openRealtimeSession/);
  assert.match(voice, /x-handover-project/);
  assert.match(voice, /WALKTHROUGH_TOOLS/);
  assert.match(portal, /Walk through your finished project with Alex/);
  assert.match(portal, /\/portal\/\$\{p\.id\}\/handover/);
});

test('handover voice requires a signed-in client', async () => {
  const request = new Request('https://example.test/api/realtime/session', { method: 'POST', headers: { 'content-type': 'application/sdp', 'x-handover-project': '4' }, body: 'v=0\r\n' });
  const response = await onRequestPost({ request, env: { OPENAI_API_KEY: 'test' } });
  assert.equal(response.status, 401);
});
