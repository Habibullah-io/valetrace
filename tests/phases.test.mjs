import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import {
  acceptProposal, applyLaunch, applyStripeEvent, advanceMilestone, clientApproveMilestone, clientAsk, projectVisible, recordApproval, recordPayment, reviseProposal, savePresale,
} from '../functions/_lib/phases.js';
import {
  LEAD_STAGES, adminIntent, adminWriteRefusal, clampFunnel, clientApprove, creditLimit, declinePriceText, dollarSet,
  estimateRange, finalDue, guardPublicPrices, isCustomPriceAsk, publicAnswerPlan, signFile, spendCredit, verifyFile,
} from '../functions/_lib/workflow.js';

const SCHEMA = `
CREATE TABLE proposals (id INTEGER PRIMARY KEY, user_id INTEGER, title TEXT, amount INTEGER, deposit_pct INTEGER, status TEXT, accepted_at TEXT, package_type TEXT, milestones_json TEXT, quote_id INTEGER, scope TEXT, timeline TEXT);
CREATE TABLE projects (id INTEGER PRIMARY KEY, user_id INTEGER, proposal_id INTEGER, name TEXT, status TEXT DEFAULT 'kickoff', progress INTEGER DEFAULT 0, staging_url TEXT, package_type TEXT, warranty_days INTEGER, launched_at TEXT, warranty_expires_at TEXT);
CREATE TABLE milestones (id INTEGER PRIMARY KEY, project_id INTEGER, title TEXT, ord INTEGER, done INTEGER DEFAULT 0, state TEXT DEFAULT 'pending', due TEXT);
CREATE TABLE invoices (id INTEGER PRIMARY KEY, user_id INTEGER, project_id INTEGER, label TEXT, amount INTEGER, status TEXT DEFAULT 'open', paid_at TEXT, stripe_session TEXT, kind TEXT);
CREATE TABLE messages (id INTEGER PRIMARY KEY, project_id INTEGER, author TEXT, body TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP, parent_id INTEGER, file_id INTEGER, read_at TEXT);
CREATE TABLE leads (id INTEGER PRIMARY KEY, email TEXT, stage TEXT, value INTEGER);
CREATE TABLE event_log (id INTEGER PRIMARY KEY, idem_key TEXT UNIQUE);
CREATE TABLE users (id INTEGER PRIMARY KEY, email TEXT);
CREATE TABLE notifications (id INTEGER PRIMARY KEY, user_id INTEGER, title TEXT, body TEXT, href TEXT, read INTEGER DEFAULT 0, idem_key TEXT UNIQUE, created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE ai_credits (id INTEGER PRIMARY KEY, client_id INTEGER UNIQUE, daily_limit INTEGER, used_today INTEGER, reset_at TEXT);
CREATE TABLE ai_messages (id INTEGER PRIMARY KEY, client_id INTEGER, project_id INTEGER, role TEXT, body TEXT);
CREATE TABLE presale_chats (id INTEGER PRIMARY KEY, lead_id INTEGER, transcript_json TEXT, estimate_low INTEGER, estimate_high INTEGER);
CREATE TABLE care_plans (id INTEGER PRIMARY KEY, user_id INTEGER, plan TEXT, price INTEGER, status TEXT, stripe_sub TEXT);
CREATE TABLE deployments (id INTEGER PRIMARY KEY, project_id INTEGER, preview_url TEXT, commit_message TEXT, status TEXT);
`;

function wrap(db) {
  return {
    prepare(sql) {
      const stmt = {
        sql, args: [],
        bind(...a) { this.args = a; return this; },
        async run() {
          const info = db.prepare(this.sql).run(...this.args);
          return { meta: { changes: Number(info.changes), last_row_id: Number(info.lastInsertRowid) } };
        },
        async first() {
          return db.prepare(this.sql).get(...this.args) || null;
        },
        async all() {
          return { results: db.prepare(this.sql).all(...this.args) };
        },
      };
      return stmt;
    },
    async batch(list) {
      db.exec('BEGIN');
      try {
        const out = [];
        for (const s of list) out.push(await s.run());
        db.exec('COMMIT');
        return out;
      } catch (e) {
        db.exec('ROLLBACK');
        throw e;
      }
    },
  };
}

function makeEnv() {
  const db = new DatabaseSync(':memory:');
  db.exec(SCHEMA);
  let mails = 0;
  const env = { DB: wrap(db), notify: async () => { mails += 1; return 'sent'; } };
  return { db, env, mails: () => mails };
}

test('accepting twice creates one project, one deposit, and one email', async () => {
  const { db, env, mails } = makeEnv();
  db.prepare("INSERT INTO proposals (id, user_id, title, amount, deposit_pct, status, package_type) VALUES (1, 7, 'Launch', 1000, 50, 'sent', 'launch-site')").run();
  const [a, b] = await Promise.all([
    acceptProposal(env, { userId: 7, email: 'ada@example.com', proposalId: 1 }),
    acceptProposal(env, { userId: 7, email: 'ada@example.com', proposalId: 1 }),
  ]);
  assert.equal(a.ok && b.ok, true);
  assert.equal(Number(db.prepare('SELECT COUNT(*) n FROM projects').get().n), 1);
  assert.equal(Number(db.prepare('SELECT COUNT(*) n FROM invoices').get().n), 1);
  assert.equal(Number(db.prepare("SELECT amount FROM invoices WHERE kind='deposit'").get().amount), 500);
  assert.equal(Number(db.prepare('SELECT COUNT(*) n FROM milestones').get().n), 5);
  assert.equal(mails(), 1);
  const stranger = await acceptProposal(env, { userId: 8, email: 'other@example.com', proposalId: 1 });
  assert.equal(stranger.status, 404);
});

test('staging approval bills the unpaid balance, and launch sets the warranty once', async () => {
  const { db, env, mails } = makeEnv();
  db.prepare("INSERT INTO proposals (id, user_id, title, amount, deposit_pct, status, package_type) VALUES (1, 7, 'Launch', 1000, 50, 'sent', 'launch-site')").run();
  const accepted = await acceptProposal(env, { userId: 7, email: 'ada@example.com', proposalId: 1 });
  const launch = db.prepare("SELECT id FROM milestones WHERE title='Launch'").get();
  const locked = await advanceMilestone(env, launch.id, true);
  assert.equal(locked.status, 400);
  const staging = db.prepare("SELECT id FROM milestones WHERE title='Staging review'").get();
  const step1 = await advanceMilestone(env, staging.id, true);
  const step2 = await advanceMilestone(env, staging.id, true);
  const step3 = await advanceMilestone(env, staging.id, true);
  assert.equal(step1.state, 'in_progress');
  assert.equal(step2.state, 'client_review');
  assert.equal(step3.status, 400);
  assert.equal(db.prepare('SELECT done FROM milestones WHERE id=?').get(staging.id).done, 0);
  db.prepare("UPDATE invoices SET amount=400, status='paid' WHERE kind='deposit'").run();
  const approved = await clientApproveMilestone(env, 7, staging.id);
  const again = await clientApproveMilestone(env, 7, staging.id);
  assert.equal(approved.state, 'approved');
  assert.equal(again.duplicate, true);
  const final = db.prepare("SELECT amount, status FROM invoices WHERE kind='final'").get();
  assert.equal(Number(final.amount), 600);
  assert.equal(final.status, 'open');
  assert.equal(finalDue(1000, 400), 600);
  assert.notEqual(final.amount, 500);
  const started = await advanceMilestone(env, launch.id, true);
  assert.equal(started.state, 'client_review');
  const live = await clientApproveMilestone(env, 7, launch.id);
  assert.equal(live.state, 'approved');
  assert.notEqual(db.prepare('SELECT status FROM projects WHERE id=?').get(accepted.project_id).status, 'launched');
  const before = mails();
  await applyLaunch(env, accepted.project_id);
  const project = db.prepare('SELECT status, warranty_expires_at FROM projects WHERE id=?').get(accepted.project_id);
  assert.equal(project.status, 'launched');
  assert.ok(project.warranty_expires_at);
  await applyLaunch(env, accepted.project_id);
  assert.equal(mails(), before + 1);
});

test('a paid webhook is the only thing that marks an invoice, and a retry does not email again', async () => {
  const { db, env, mails } = makeEnv();
  db.prepare("INSERT INTO invoices (id, user_id, project_id, label, amount, status, stripe_session) VALUES (3, 7, 1, 'Deposit', 400, 'open', 'cs_test')").run();
  const unpaid = await applyStripeEvent(env, { id: 'evt_0', type: 'checkout.session.completed', data: { object: { id: 'cs_test', payment_status: 'unpaid', metadata: { invoice_id: '3' } } } });
  assert.equal(unpaid.paid, false);
  assert.equal(db.prepare('SELECT status FROM invoices WHERE id=3').get().status, 'open');
  const paid = await applyStripeEvent(env, { id: 'evt_1', type: 'checkout.session.completed', data: { object: { id: 'cs_test', payment_status: 'paid', metadata: { invoice_id: '3' } } } });
  const retry = await applyStripeEvent(env, { id: 'evt_1', type: 'checkout.session.completed', data: { object: { id: 'cs_test', payment_status: 'paid', metadata: { invoice_id: '3' } } } });
  assert.equal(paid.paid, true);
  assert.equal(retry.paid, false);
  assert.equal(db.prepare('SELECT status FROM invoices WHERE id=3').get().status, 'paid');
  assert.equal(mails(), 1);
  db.prepare("INSERT INTO care_plans (id, user_id, plan, price, status) VALUES (4, 7, 'Growth', 69, 'offered')").run();
  await applyStripeEvent(env, { id: 'evt_c', type: 'checkout.session.completed', data: { object: { id: 'cs_care', mode: 'subscription', payment_status: 'paid', subscription: 'sub_1', metadata: { care_id: '4' } } } });
  assert.equal(db.prepare('SELECT status FROM care_plans WHERE id=4').get().status, 'active');
  assert.equal(db.prepare('SELECT status FROM invoices WHERE id=3').get().status, 'paid');
});

test('the client assistant drafts without posting, then blocks the next message', async () => {
  const { db, env } = makeEnv();
  db.prepare("INSERT INTO projects (id, user_id, name, status, package_type) VALUES (9, 7, 'Clinic', 'build', 'launch-site')").run();
  const draft = await clientAsk(env, { userId: 7, projectId: 9, message: 'Please draft a change request for a contact page' });
  assert.equal(draft.sent, false);
  assert.match(draft.draft, /Change request/);
  assert.equal(Number(db.prepare('SELECT COUNT(*) n FROM messages').get().n), 0);
  assert.equal(Number(db.prepare('SELECT COUNT(*) n FROM ai_messages').get().n), 2);
  db.prepare('UPDATE ai_credits SET used_today=5, daily_limit=5').run();
  const blocked = await clientAsk(env, { userId: 7, projectId: 9, message: 'One more question' });
  assert.equal(blocked.status, 429);
  assert.equal(Number(db.prepare("SELECT COUNT(*) n FROM ai_messages WHERE role='user'").get().n), 1);
});

test('a pre-sale estimate is always a range', async () => {
  const { env } = makeEnv();
  const saved = await savePresale(env, { kind: 'mvp' });
  assert.equal(saved.estimate.low < saved.estimate.high, true);
  assert.equal(Object.hasOwn(saved, 'price'), false);
  assert.equal(Object.hasOwn(saved.estimate, 'price'), false);
  for (const kind of ['site', 'launch-site', 'business-site', 'mvp', 'mobile', 'shop']) {
    const r = estimateRange(kind);
    assert.equal(r.low < r.high, true);
  }
});

test('price, funnel, credit, and file-link rules', async () => {
  assert.equal(isCustomPriceAsk('Can you quote me a custom price for this portal?'), true);
  assert.equal(isCustomPriceAsk("What's included in Launch Site?"), false);
  assert.equal(publicAnswerPlan('quote me an exact price'), 'decline');
  assert.match(declinePriceText(), /\/pricing/);
  assert.equal(/\$\d/.test(declinePriceText()), false);
  const allowed = dollarSet([299, 499, 35]);
  assert.equal(guardPublicPrices('Launch Site is $299–$499.', allowed).ok, true);
  assert.equal(guardPublicPrices('Your build is $12,345.', allowed).ok, false);
  assert.equal(guardPublicPrices('The price is $299.', allowed).ok, false);
  assert.match(adminWriteRefusal('Please send the email now'), /can’t/);
  assert.equal(adminWriteRefusal('Draft a follow-up email for Ada'), null);
  assert.equal(adminWriteRefusal('How much revenue is outstanding?'), null);
  assert.deepEqual(clampFunnel({ a: 10, b: 12, c: 8, d: 9 }), { a: 10, b: 10, c: 8, d: 8 });
  assert.equal(adminIntent('pending', true, 'Staging review').state, 'in_progress');
  assert.equal(adminIntent('in_progress', true, 'Staging review').state, 'client_review');
  assert.ok(adminIntent('client_review', true, 'Launch').error);
  assert.equal(clientApprove('pending', 'Launch').error.length > 0, true);
  assert.equal(clientApprove('client_review', 'Launch').state, 'approved');
  assert.equal(creditLimit('launch-site'), 5);
  assert.equal(creditLimit('mvp', 'priority'), 25);
  let row = null;
  let g = spendCredit(row, 2, '2026-11-03');
  row = { used_today: g.used, reset_at: g.reset_at };
  g = spendCredit(row, 2, '2026-11-03');
  row = { used_today: g.used, reset_at: g.reset_at };
  assert.equal(spendCredit(row, 2, '2026-11-03').allowed, false);
  assert.equal(spendCredit(row, 2, '2026-11-04').allowed, true);
  const token = await signFile('secret', 12, 2_000_000_000);
  assert.equal(await verifyFile('secret', token, 1_700_000_000), 12);
  assert.equal(await verifyFile('secret', token, 2_000_000_001), null);
  assert.equal(await verifyFile('other', token, 1_700_000_000), null);
  const tools = readFileSync(new URL('../functions/_lib/admin6.js', import.meta.url), 'utf8');
  const block = tools.slice(tools.indexOf('export const TOOLS'), tools.indexOf('function routeTools'));
  assert.equal(/\b(INSERT|UPDATE|DELETE|DROP)\b/i.test(block), false);
  const api = readFileSync(new URL('../functions/api/[[path]].js', import.meta.url), 'utf8');
  const pay = api.slice(api.indexOf("seg[2] === 'pay'"), api.indexOf("p === 'stripe/webhook'"));
  assert.equal(/status='paid'/.test(pay), false);
  assert.match(api, /p\.user_id=\?/);
});

test('lead stages are the live pipeline and old names stay aliases', () => {
  assert.deepEqual(LEAD_STAGES, ['new', 'qualified', 'proposal_sent', 'accepted', 'deposit_paid', 'design', 'build', 'verify', 'accepted_final', 'final_paid', 'launched', 'handover', 'warranty', 'care', 'lost']);
  const admin = readFileSync(new URL('../src/scripts/admin.ts', import.meta.url), 'utf8');
  assert.match(admin, /contacted: 'qualified'/);
  assert.match(admin, /call: 'qualified'/);
  assert.match(admin, /proposal: 'proposal_sent'/);
  assert.match(admin, /won: 'accepted'/);
  assert.equal(LEAD_STAGES.includes('won'), false);
});

function withTrustTables(db) {
  db.exec(`
    ALTER TABLE proposals ADD COLUMN version INTEGER DEFAULT 1;
    ALTER TABLE proposals ADD COLUMN locked INTEGER DEFAULT 0;
    CREATE TABLE project_members (id INTEGER PRIMARY KEY, project_id INTEGER NOT NULL, user_id INTEGER NOT NULL, role TEXT, UNIQUE(project_id, user_id));
    CREATE TABLE proposal_versions (id INTEGER PRIMARY KEY, proposal_id INTEGER NOT NULL, version INTEGER NOT NULL, title TEXT, scope TEXT, amount INTEGER, deposit_pct INTEGER, timeline TEXT, status TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP, UNIQUE(proposal_id, version));
    CREATE TABLE approvals (id INTEGER PRIMARY KEY, project_id INTEGER, proposal_id INTEGER, version INTEGER, what TEXT, user_id INTEGER, actor TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP);
    CREATE TABLE audit_events (id INTEGER PRIMARY KEY, actor TEXT, action TEXT, target TEXT, detail TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP);
    CREATE TABLE payments (id INTEGER PRIMARY KEY, invoice_id INTEGER NOT NULL, amount INTEGER NOT NULL, provider TEXT, external_id TEXT, status TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP);
  `);
}

test('accepting locks the proposal and a change becomes a new version', async () => {
  const { db, env } = makeEnv();
  withTrustTables(db);
  db.prepare("INSERT INTO proposals (id, user_id, title, amount, deposit_pct, status, scope, timeline, version) VALUES (1, 7, 'Launch', 1000, 50, 'sent', 'Five pages', '14 days', 1)").run();
  const accepted = await acceptProposal(env, { userId: 7, email: 'ada@example.com', proposalId: 1 });
  assert.equal(accepted.ok, true);
  assert.equal(Number(db.prepare('SELECT locked FROM proposals WHERE id=1').get().locked), 1);
  assert.equal(Number(db.prepare('SELECT COUNT(*) n FROM proposal_versions').get().n), 1);
  assert.equal(Number(db.prepare('SELECT COUNT(*) n FROM approvals').get().n), 1);
  assert.equal(Number(db.prepare("SELECT COUNT(*) n FROM audit_events WHERE action='proposal.accept'").get().n), 1);
  assert.equal(Number(db.prepare('SELECT COUNT(*) n FROM project_members WHERE user_id=7').get().n), 1);
  const revised = await reviseProposal(env, 1, { title: 'Launch plus', scope: 'Six pages', amount: 1200, deposit_pct: 50, timeline: '21 days' });
  assert.equal(revised.version, 2);
  assert.equal(Number(db.prepare('SELECT amount FROM proposals WHERE id=1').get().amount), 1000);
  assert.equal(Number(db.prepare('SELECT amount FROM proposals WHERE id=?').get(revised.id).amount), 1200);
  const blocked = await reviseProposal(env, revised.id, { title: 'Nope', scope: 'x', amount: 1, deposit_pct: 50, timeline: '1 day' });
  assert.equal(blocked.status, 400);
});

test('a project member can see the project and a stranger cannot', async () => {
  const { db, env } = makeEnv();
  withTrustTables(db);
  db.prepare("INSERT INTO projects (id, user_id, name) VALUES (4, 7, 'Site')").run();
  db.prepare("INSERT INTO project_members (project_id, user_id, role) VALUES (4, 9, 'client')").run();
  assert.equal(await projectVisible(env, 7, 4), true);
  assert.equal(await projectVisible(env, 9, 4), true);
  assert.equal(await projectVisible(env, 3, 4), false);
});

test('approvals and payments are recorded', async () => {
  const { db, env } = makeEnv();
  withTrustTables(db);
  await recordApproval(env, { project_id: 4, proposal_id: 1, version: 1, what: 'staging', user_id: 7, actor: 'ada@example.com' });
  await recordPayment(env, 8, 500, 'stripe', 'cs_test');
  assert.equal(db.prepare('SELECT what FROM approvals').get().what, 'staging');
  const pay = db.prepare('SELECT amount, provider, external_id, status FROM payments').get();
  assert.equal(Number(pay.amount), 500);
  assert.equal(pay.provider, 'stripe');
  assert.equal(pay.external_id, 'cs_test');
  assert.equal(pay.status, 'paid');
});
