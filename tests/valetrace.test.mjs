import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { aiText, llm } from '../functions/_lib/ai.js';
import { adminLockBlueprint, clientApproveBlueprint, createBlueprint, reviseBlueprint, sendBlueprint } from '../functions/_lib/blueprint.js';
import { addBuildEntry, handleGithubWebhook, listBuildLog, provisionRepo } from '../functions/_lib/buildlog.js';
import { recordReferralLead, convertReferral } from '../functions/_lib/growth.js';
import { advanceMilestone, applyLaunch, clientApproveMilestone, clientAsk, fileLink, portalExtras, provisionWorkspace, sendChangeRequest } from '../functions/_lib/phases.js';
import { launchReadiness, signQa } from '../functions/_lib/verify.js';
import {
  blueprintMilestoneTitles, blueprintToScope, checkKindFromName, ciFromConclusion, cleanCommitSummary,
  groundedSuggestion, hmacHex, isMidPaymentMilestone, isMobilePlan, isNoiseCommit, isRefCode, maskEmail, newRefCode,
  nextClientAction, normalizeBlueprint, paymentPlanFor, qaTemplateFor, splitAmounts, targetDays,
} from '../functions/_lib/workflow.js';

export const PLANS = { threshold: 3000, two: [50, 50], three: [40, 30, 30] };

const SCHEMA = `
CREATE TABLE users (id INTEGER PRIMARY KEY, email TEXT UNIQUE, name TEXT, company TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP, ref_code TEXT);
CREATE UNIQUE INDEX IF NOT EXISTS users_ref_code ON users(ref_code) WHERE ref_code IS NOT NULL;
CREATE TABLE proposals (
  id INTEGER PRIMARY KEY, user_id INTEGER, quote_id INTEGER, title TEXT, scope TEXT, amount INTEGER, deposit_pct INTEGER,
  timeline TEXT, status TEXT, accepted_at TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP, package_type TEXT, milestones_json TEXT,
  version INTEGER DEFAULT 1, locked INTEGER DEFAULT 0, kind TEXT DEFAULT 'proposal', blueprint_json TEXT, lead_id INTEGER,
  client_approved_at TEXT, admin_locked_at TEXT, payment_plan TEXT, milestone_count INTEGER
);
CREATE TABLE projects (
  id INTEGER PRIMARY KEY, user_id INTEGER, proposal_id INTEGER, name TEXT, status TEXT DEFAULT 'kickoff', progress INTEGER DEFAULT 0,
  staging_url TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP, package_type TEXT, warranty_days INTEGER, launched_at TEXT,
  warranty_expires_at TEXT, provisioned_at TEXT, payment_plan TEXT, payment_split TEXT, target_launch_at TEXT,
  github_repo TEXT, github_status TEXT, client_github TEXT
);
CREATE TABLE milestones (id INTEGER PRIMARY KEY, project_id INTEGER, title TEXT, due TEXT, done INTEGER DEFAULT 0, ord INTEGER, state TEXT DEFAULT 'pending');
CREATE TABLE invoices (id INTEGER PRIMARY KEY, user_id INTEGER, project_id INTEGER, label TEXT, amount INTEGER, status TEXT DEFAULT 'open', stripe_session TEXT, paid_at TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP, kind TEXT);
CREATE TABLE messages (id INTEGER PRIMARY KEY, project_id INTEGER, author TEXT, body TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP, parent_id INTEGER, file_id INTEGER, read_at TEXT);
CREATE TABLE leads (id INTEGER PRIMARY KEY, created_at TEXT DEFAULT CURRENT_TIMESTAMP, name TEXT, email TEXT, source TEXT, note TEXT, session TEXT, stage TEXT, value INTEGER, ref TEXT, phone TEXT, build_type TEXT, budget_range TEXT, message TEXT, idem_key TEXT, referral_code TEXT);
CREATE TABLE quotes (id INTEGER PRIMARY KEY, created_at TEXT DEFAULT CURRENT_TIMESTAMP, name TEXT, email TEXT, company TEXT, package TEXT, budget TEXT, timeline TEXT, description TEXT, existing TEXT, estimate TEXT, ip TEXT, status TEXT);
CREATE TABLE users_magic (id INTEGER PRIMARY KEY);
CREATE TABLE magic (hash TEXT, email TEXT, exp INTEGER, dev_link TEXT, used INTEGER DEFAULT 0);
CREATE TABLE event_log (id INTEGER PRIMARY KEY, idem_key TEXT UNIQUE, created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE notifications (id INTEGER PRIMARY KEY, user_id INTEGER, title TEXT, body TEXT, href TEXT, read INTEGER DEFAULT 0, idem_key TEXT UNIQUE, created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE ai_credits (id INTEGER PRIMARY KEY, client_id INTEGER UNIQUE, daily_limit INTEGER, used_today INTEGER, reset_at TEXT);
CREATE TABLE ai_messages (id INTEGER PRIMARY KEY, client_id INTEGER, project_id INTEGER, role TEXT, body TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE presale_chats (id INTEGER PRIMARY KEY, lead_id INTEGER, transcript_json TEXT, estimate_low INTEGER, estimate_high INTEGER);
CREATE TABLE care_plans (id INTEGER PRIMARY KEY, user_id INTEGER, plan TEXT, price INTEGER, status TEXT, stripe_sub TEXT);
CREATE TABLE deployments (id INTEGER PRIMARY KEY, project_id INTEGER, preview_url TEXT, commit_message TEXT, status TEXT, deployed_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE project_members (id INTEGER PRIMARY KEY, project_id INTEGER NOT NULL, user_id INTEGER NOT NULL, role TEXT DEFAULT 'client', created_at TEXT DEFAULT CURRENT_TIMESTAMP, UNIQUE(project_id, user_id));
CREATE TABLE proposal_versions (id INTEGER PRIMARY KEY, proposal_id INTEGER NOT NULL, version INTEGER NOT NULL, title TEXT, scope TEXT, amount INTEGER, deposit_pct INTEGER, timeline TEXT, status TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP, UNIQUE(proposal_id, version));
CREATE TABLE approvals (id INTEGER PRIMARY KEY, project_id INTEGER, proposal_id INTEGER, version INTEGER, what TEXT, user_id INTEGER, actor TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE audit_events (id INTEGER PRIMARY KEY, actor TEXT, action TEXT, target TEXT, detail TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE payments (id INTEGER PRIMARY KEY, invoice_id INTEGER, amount INTEGER, provider TEXT, external_id TEXT, status TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE settings (k TEXT PRIMARY KEY, v TEXT);
CREATE TABLE reviews (id INTEGER PRIMARY KEY, project_id INTEGER, user_id INTEGER, rating INTEGER, body TEXT, name TEXT, role TEXT, consent INTEGER, status TEXT DEFAULT 'requested', created_at TEXT DEFAULT CURRENT_TIMESTAMP, submitted_at TEXT);
CREATE TABLE files (id INTEGER PRIMARY KEY, project_id INTEGER, name TEXT, size INTEGER, type TEXT, store TEXT, uploaded_by TEXT, milestone_id INTEGER);
CREATE TABLE attachments (id INTEGER PRIMARY KEY, ctx TEXT, ref TEXT, name TEXT, token TEXT);
CREATE TABLE proposal_comments (id INTEGER PRIMARY KEY, proposal_id INTEGER NOT NULL, author TEXT NOT NULL, body TEXT NOT NULL, created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE build_log (
  id INTEGER PRIMARY KEY, project_id INTEGER NOT NULL, source TEXT DEFAULT 'manual', commit_sha TEXT, raw_message TEXT, summary TEXT,
  ci_status TEXT DEFAULT 'pending', human_reviewed INTEGER DEFAULT 0, visible INTEGER DEFAULT 1, author TEXT, url TEXT, delivery_id TEXT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP, UNIQUE(project_id, commit_sha)
);
CREATE TABLE check_results (id INTEGER PRIMARY KEY, project_id INTEGER NOT NULL, kind TEXT NOT NULL, name TEXT, status TEXT DEFAULT 'pending', summary TEXT, url TEXT, commit_sha TEXT, source TEXT DEFAULT 'manual', created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE qa_items (id INTEGER PRIMARY KEY, project_id INTEGER NOT NULL, item_key TEXT NOT NULL, label TEXT NOT NULL, platform TEXT DEFAULT 'all', required INTEGER DEFAULT 1, done INTEGER DEFAULT 0, done_at TEXT, note TEXT, ord INTEGER DEFAULT 0, UNIQUE(project_id, item_key));
CREATE TABLE mobile_readiness (project_id INTEGER PRIMARY KEY, apple_account TEXT DEFAULT 'not_started', play_console TEXT DEFAULT 'not_started', bundle_id TEXT, expo_url TEXT, testflight_url TEXT, play_internal_url TEXT, notes TEXT, updated_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE change_requests (id INTEGER PRIMARY KEY, project_id INTEGER NOT NULL, user_id INTEGER, body TEXT NOT NULL, source TEXT DEFAULT 'manual', status TEXT DEFAULT 'new', message_id INTEGER, proposal_id INTEGER, created_at TEXT DEFAULT CURRENT_TIMESTAMP, decided_at TEXT);
CREATE TABLE referrals (id INTEGER PRIMARY KEY, code TEXT NOT NULL, referrer_user_id INTEGER NOT NULL, referred_email TEXT, lead_id INTEGER, referred_user_id INTEGER, project_id INTEGER, status TEXT DEFAULT 'signed_up', credit_usd INTEGER DEFAULT 0, created_at TEXT DEFAULT CURRENT_TIMESTAMP, converted_at TEXT, credited_at TEXT, UNIQUE(code, referred_email));
CREATE TABLE triage_state (ref TEXT PRIMARY KEY, status TEXT DEFAULT 'open', snooze_until TEXT, updated_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TRIGGER n_prop AFTER INSERT ON proposals WHEN COALESCE(NEW.status,'sent') <> 'draft'
BEGIN INSERT INTO notifications (user_id,title,body,href) VALUES (NEW.user_id,'New proposal to review: ' || NEW.title,'$' || NEW.amount,'#proposals'); END;
CREATE TRIGGER n_prop_sent AFTER UPDATE OF status ON proposals WHEN NEW.status='sent' AND OLD.status='draft'
BEGIN INSERT INTO notifications (user_id,title,body,href) VALUES (NEW.user_id,'Your Blueprint is ready to review: ' || NEW.title,'$' || NEW.amount,'#proposals'); END;
`;

export function wrap(db) {
  return {
    prepare(sql) {
      const stmt = {
        sql, args: [],
        bind(...a) { this.args = a; return this; },
        async run() {
          const info = db.prepare(this.sql).run(...this.args);
          return { meta: { changes: Number(info.changes), last_row_id: Number(info.lastInsertRowid) } };
        },
        async first() { return db.prepare(this.sql).get(...this.args) || null; },
        async all() { return { results: db.prepare(this.sql).all(...this.args) }; },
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

export function makeEnv() {
  const db = new DatabaseSync(':memory:');
  db.exec(SCHEMA);
  let mails = 0;
  const env = { DB: wrap(db), notify: async () => { mails += 1; return 'sent'; } };
  return { db, env, mails: () => mails };
}

test('migration 0010 is additive and does not create a blueprints table', () => {
  const sql = readFileSync(new URL('../migrations/0010_valetrace.sql', import.meta.url), 'utf8');
  assert.match(sql, /ALTER TABLE proposals ADD COLUMN kind/);
  assert.match(sql, /CREATE TABLE IF NOT EXISTS build_log/);
  assert.match(sql, /CREATE TABLE IF NOT EXISTS qa_items/);
  assert.match(sql, /CREATE TABLE IF NOT EXISTS referrals/);
  assert.doesNotMatch(sql, /CREATE TABLE[^\n]*blueprints/i);
  assert.doesNotMatch(sql, /DROP TABLE/i);
  const unique = readFileSync(new URL('../migrations/0010b_projects_proposal_unique.sql', import.meta.url), 'utf8');
  assert.match(unique, /projects_proposal_uq/);
  const db = new DatabaseSync(':memory:');
  db.exec(SCHEMA);
  assert.equal(db.prepare("SELECT name FROM sqlite_master WHERE name='blueprints'").get(), undefined);
  assert.ok(db.prepare("SELECT name FROM sqlite_master WHERE name='build_log'").get());
});

test('blueprint text, payment splits, and client prompts are pure', () => {
  const bp = normalizeBlueprint({
    summary: '  A clinic app  ',
    extra: 'drop me',
    platforms: ['ios', 'WEB', 'desktop'],
    features: [{ name: 'Book', priority: 'nope' }],
    stack: { hosting: 'any VPS' },
    milestones: [{ title: 'Spec signed', days: 2 }, { title: 'Build', days: 5 }],
  });
  assert.equal(bp.summary, 'A clinic app');
  assert.equal(Object.hasOwn(bp, 'extra'), false);
  assert.deepEqual(bp.platforms, ['ios', 'web']);
  assert.equal(bp.features[0].priority, 'should');
  assert.match(bp.stack.hosting, /^Client-owned: /);
  const titles = blueprintMilestoneTitles(bp, 'mobile-app');
  assert.equal(titles.at(-1), 'Launch');
  assert.ok(titles.some((t) => /staging review/i.test(t)));
  assert.ok(blueprintToScope(bp).length <= 6000);
  assert.equal(targetDays(bp), 7);
  assert.equal(paymentPlanFor(2999, PLANS).plan, 'two');
  assert.equal(paymentPlanFor(3000, PLANS).plan, 'three');
  const parts = paymentPlanFor(3000, PLANS).parts;
  const amounts = splitAmounts(3000, parts);
  assert.deepEqual(amounts, [1200, 900, 900]);
  assert.equal(amounts.reduce((s, n) => s + n, 0), 3000);
  assert.equal(splitAmounts(1000, paymentPlanFor(1000, PLANS).parts).reduce((s, n) => s + n, 0), 1000);
  assert.equal(isMidPaymentMilestone('Build'), true);
  assert.equal(isMidPaymentMilestone('Staging review'), false);
  assert.equal(isMobilePlan('mobile-app', []), true);
  assert.equal(isMobilePlan('launch-site', ['web']), false);
  assert.ok(qaTemplateFor('mobile-app', ['ios']).some((i) => i.platform === 'mobile'));
  assert.equal(isNoiseCommit('chore: bump deps'), true);
  assert.equal(isNoiseCommit('Add the booking screen'), false);
  assert.equal(cleanCommitSummary('"Add the login screen in app.js"'), '');
  assert.equal(cleanCommitSummary('Add the login screen for clients'), 'Add the login screen for clients');
  assert.equal(ciFromConclusion('success'), 'pass');
  assert.equal(ciFromConclusion('timed_out'), 'fail');
  assert.equal(checkKindFromName('Lighthouse mobile'), 'lighthouse');
  assert.match(groundedSuggestion({ isMobile: true, milestones: [{ title: 'Staging review', state: 'client_review' }], mobile: {} }), /TestFlight/);
  assert.equal(nextClientAction({ blueprints: [{ status: 'sent', client_approved_at: null }] }).id, 'blueprint');
  assert.equal(nextClientAction({ invoices: [{ status: 'open', kind: 'deposit', label: 'Deposit' }] }).tab, 'invoices');
  assert.match(nextClientAction({}).text, /Nothing needed/);
  assert.equal(maskEmail('ada@example.com'), 'a***@example.com');
  assert.equal(isRefCode('AB23CD'), true);
  assert.equal(isRefCode('ab23cd'), false);
  const code = newRefCode('aabbccddeeff0011');
  assert.equal(isRefCode(code), true);
  assert.equal(/[01OI]/.test(code), false);
});

test('aiText falls through providers and never throws', async () => {
  const prev = globalThis.fetch;
  globalThis.fetch = async (url) => {
    const u = String(url);
    if (u.includes('anthropic')) return { ok: false, status: 500, json: async () => ({}) };
    if (u.includes('openai')) return { ok: true, json: async () => ({ choices: [{ message: { content: 'from openai' } }] }) };
    return { ok: false, status: 500, json: async () => ({}) };
  };
  try {
    const paid = { ANTHROPIC_API_KEY: 'a', ANTHROPIC_MODEL: 'claude', OPENAI_API_KEY: 'b', OPENAI_MODEL: 'gpt' };
    const r = await aiText(paid, { system: 'Be brief', messages: [{ role: 'user', content: 'hi' }] });
    assert.equal(r.provider, 'openai');
    assert.equal(r.text, 'from openai');
    globalThis.fetch = async () => { throw new Error('down'); };
    const env = { AI: { run: async (model) => { if (String(model).includes('70b')) throw new Error('big down'); return { response: 'from workers' }; } } };
    const w = await aiText(env, { messages: [{ role: 'user', content: 'hi' }] });
    assert.equal(w.provider, 'workers');
    assert.equal(w.text, 'from workers');
    assert.equal(await llm(env, [{ role: 'user', content: 'hi' }]), 'from workers');
    const none = await aiText({}, { messages: [{ role: 'user', content: 'hi' }] });
    assert.deepEqual(none, { text: '', provider: 'none' });
  } finally {
    globalThis.fetch = prev;
  }
});

async function sendDraft(env, amount, title) {
  const made = await createBlueprint(env, {
    email: 'ada@example.com', name: 'Ada Lovelace', title, package_type: amount >= 3000 ? 'mvp' : 'launch-site',
    amount, timeline: '3 weeks', blueprint: { summary: title, goals: ['Ship it'] },
  }, { plans: PLANS });
  assert.equal(made.ok, true, made.error);
  const sent = await sendBlueprint(env, made.id, { origin: 'https://valetrace.com' });
  assert.equal(sent.ok, true, sent.error);
  return made.id;
}

test('both blueprint sign-offs create one workspace, in either order', async () => {
  const { db, env } = makeEnv();
  const id = await sendDraft(env, 1000, 'Clinic');
  const onlyClient = await clientApproveBlueprint(env, { userId: 1, email: 'ada@example.com', proposalId: id, version: 1, plans: PLANS });
  assert.equal(onlyClient.state, 'client_approved');
  assert.equal(Number(db.prepare('SELECT COUNT(*) n FROM projects').get().n), 0);
  const locked = await adminLockBlueprint(env, id, { plans: PLANS });
  assert.equal(locked.state, 'provisioned', locked.error);
  assert.equal(Number(db.prepare('SELECT COUNT(*) n FROM projects').get().n), 1);
  assert.equal(Number(db.prepare("SELECT COUNT(*) n FROM invoices WHERE kind='deposit'").get().n), 1);
  assert.equal(Number(db.prepare('SELECT amount FROM invoices').get().amount), 500);
  assert.equal(Number(db.prepare('SELECT COUNT(*) n FROM messages').get().n), 1);
  const again = await provisionWorkspace(env, id, { plans: PLANS, email: 'ada@example.com' });
  assert.equal(again.duplicate, true);

  const second = makeEnv();
  const id2 = await sendDraft(second.env, 1000, 'Cafe');
  const lockFirst = await adminLockBlueprint(second.env, id2, { plans: PLANS });
  assert.equal(lockFirst.state, 'admin_locked');
  assert.equal(Number(second.db.prepare('SELECT COUNT(*) n FROM projects').get().n), 0);
  const approved = await clientApproveBlueprint(second.env, { userId: 1, email: 'ada@example.com', proposalId: id2, version: 1, plans: PLANS });
  assert.equal(approved.state, 'provisioned', approved.error);
  assert.equal(Number(second.db.prepare('SELECT COUNT(*) n FROM projects').get().n), 1);
  const repeat = await clientApproveBlueprint(second.env, { userId: 1, email: 'ada@example.com', proposalId: id2, version: 1, plans: PLANS });
  assert.equal(repeat.duplicate, true);
  assert.equal(Number(second.db.prepare('SELECT COUNT(*) n FROM projects').get().n), 1);
});

test('an old blueprint version cannot be approved after a revision', async () => {
  const { env } = makeEnv();
  const id = await sendDraft(env, 1000, 'Clinic');
  const rev = await reviseBlueprint(env, id, { title: 'Clinic v2', amount: 1100, blueprint: { summary: 'Revised clinic' } }, { plans: PLANS });
  assert.equal(rev.version, 2);
  const old = await clientApproveBlueprint(env, { userId: 1, email: 'ada@example.com', proposalId: id, version: 1, plans: PLANS });
  assert.equal(old.status, 409);
});

test('provisionWorkspace resumes a project that crashed before it was marked ready', async () => {
  const { db, env } = makeEnv();
  db.prepare("INSERT INTO users (id, email) VALUES (7, 'ada@example.com')").run();
  db.prepare("INSERT INTO proposals (id, user_id, title, amount, deposit_pct, status, package_type, kind) VALUES (5, 7, 'Launch', 1000, 50, 'accepted', 'launch-site', 'proposal')").run();
  db.prepare("INSERT INTO projects (user_id, proposal_id, name, package_type) VALUES (7, 5, 'Launch', 'launch-site')").run();
  const first = await provisionWorkspace(env, 5, { legacy: true, userId: 7, email: 'ada@example.com', plans: PLANS });
  assert.equal(first.ok, true, first.error);
  assert.equal(Number(db.prepare('SELECT COUNT(*) n FROM projects').get().n), 1);
  assert.equal(Number(db.prepare('SELECT COUNT(*) n FROM milestones').get().n), 5);
  assert.equal(Number(db.prepare("SELECT COUNT(*) n FROM invoices WHERE kind='deposit'").get().n), 1);
  const second = await provisionWorkspace(env, 5, { legacy: true, userId: 7, email: 'ada@example.com', plans: PLANS });
  assert.equal(second.duplicate, true);
  assert.equal(Number(db.prepare('SELECT COUNT(*) n FROM milestones').get().n), 5);
  assert.equal(Number(db.prepare("SELECT COUNT(*) n FROM invoices").get().n), 1);
});

test('three-part projects bill a mid invoice once and a final for the remainder', async () => {
  const { db, env } = makeEnv();
  const id = await sendDraft(env, 3000, 'Product');
  await clientApproveBlueprint(env, { userId: 1, email: 'ada@example.com', proposalId: id, version: 1, plans: PLANS });
  const made = await adminLockBlueprint(env, id, { plans: PLANS });
  assert.equal(made.state, 'provisioned', made.error);
  const project = db.prepare('SELECT id, payment_plan, payment_split FROM projects').get();
  assert.equal(project.payment_plan, 'three');
  assert.equal(project.payment_split, '[40,30,30]');
  assert.equal(Number(db.prepare("SELECT amount FROM invoices WHERE kind='deposit'").get().amount), 1200);
  const build = db.prepare("SELECT id FROM milestones WHERE title='Build'").get();
  await advanceMilestone(env, build.id, true);
  await advanceMilestone(env, build.id, true);
  assert.equal(Number(db.prepare("SELECT COUNT(*) n FROM invoices WHERE kind='mid'").get().n), 1);
  assert.equal(Number(db.prepare("SELECT amount FROM invoices WHERE kind='mid'").get().amount), 900);
  db.prepare('UPDATE qa_items SET done=1 WHERE project_id=?').run(project.id);
  db.prepare("INSERT INTO approvals (project_id, what, actor) VALUES (?, 'qa_signed', 'studio')").run(project.id);
  db.prepare("INSERT INTO check_results (project_id, kind, name, status, source) VALUES (?, 'tests', 'ci', 'pass', 'manual')").run(project.id);
  db.prepare("UPDATE projects SET staging_url='https://staging.example' WHERE id=?").run(project.id);
  const staging = db.prepare("SELECT id FROM milestones WHERE title='Staging review'").get();
  await advanceMilestone(env, staging.id, true);
  await advanceMilestone(env, staging.id, true);
  const approved = await clientApproveMilestone(env, 1, staging.id);
  assert.equal(approved.state, 'approved', approved.error);
  assert.equal(Number(db.prepare("SELECT amount FROM invoices WHERE kind='final'").get().amount), 900);
});

test('a draft blueprint does not notify, and sending it does', () => {
  const { db } = makeEnv();
  db.prepare("INSERT INTO users (id, email) VALUES (3, 'a@b.co')").run();
  db.prepare("INSERT INTO proposals (user_id, title, amount, status, kind) VALUES (3, 'Quiet', 400, 'draft', 'blueprint')").run();
  assert.equal(Number(db.prepare('SELECT COUNT(*) n FROM notifications').get().n), 0);
  db.prepare("UPDATE proposals SET status='sent' WHERE status='draft'").run();
  assert.equal(Number(db.prepare('SELECT COUNT(*) n FROM notifications').get().n), 1);
});

test('project members can open the room and strangers cannot', async () => {
  const { db, env } = makeEnv();
  db.prepare("INSERT INTO users (id, email, name) VALUES (7, 'ada@example.com', 'Ada Lovelace'), (9, 'mem@example.com', 'Mina Member')").run();
  db.prepare("INSERT INTO projects (id, user_id, name, package_type) VALUES (4, 7, 'Site', 'launch-site')").run();
  db.prepare("INSERT INTO project_members (project_id, user_id, role) VALUES (4, 9, 'client')").run();
  db.prepare("INSERT INTO milestones (id, project_id, title, state) VALUES (1, 4, 'Staging review', 'client_review')").run();
  db.prepare("INSERT INTO files (id, project_id, name) VALUES (2, 4, 'spec.pdf')").run();
  db.prepare("INSERT INTO deployments (project_id, preview_url, status) VALUES (4, 'https://staging.example', 'live')").run();
  assert.equal((await clientAsk(env, { userId: 3, projectId: 4, message: 'hello' })).status, 404);
  assert.equal((await clientAsk(env, { userId: 9, projectId: 4, message: 'What is the status?' })).ok, true);
  assert.equal((await clientApproveMilestone(env, 3, 1)).status, 404);
  assert.equal((await clientApproveMilestone(env, 9, 1)).state, 'approved');
  assert.equal((await fileLink(env, 3, 2, 'https://valetrace.com', 1_700_000_000)).status, 404);
  assert.equal((await fileLink(env, 9, 2, 'https://valetrace.com', 1_700_000_000)).ok, true);
  const member = await portalExtras(env, 9);
  const stranger = await portalExtras(env, 3);
  assert.equal(member.deployments.length, 1);
  assert.equal(stranger.deployments.length, 0);
});

test('a signed GitHub push is translated once, and a bad signature is rejected', async () => {
  const { db, env } = makeEnv();
  env.GITHUB_WEBHOOK_SECRET = 's3cret';
  env.AI = { run: async () => ({ response: 'The booking form now saves a name and email.' }) };
  db.prepare("INSERT INTO projects (id, user_id, name, github_repo) VALUES (8, 1, 'Clinic', 'acme/app')").run();
  const payload = JSON.stringify({
    repository: { full_name: 'acme/app' },
    commits: [
      { id: 'abc123', message: 'Add the booking form', author: { name: 'Ada' }, url: 'https://github.com/acme/app/commit/abc123' },
      { id: 'def456', message: 'chore: bump dependencies', author: { name: 'Ada' }, url: 'https://github.com/acme/app/commit/def456' },
    ],
  });
  const sign = async (body) => ({ 'x-hub-signature-256': 'sha256=' + await hmacHex('s3cret', body), 'x-github-delivery': 'delivery-1', 'x-github-event': 'push', 'content-type': 'application/json' });
  const jobs = [];
  const first = await handleGithubWebhook(env, new Request('https://valetrace.com/api/vt/github/webhook', { method: 'POST', headers: await sign(payload), body: payload }), (p) => jobs.push(p));
  assert.equal(first.ok, true);
  await Promise.all(jobs);
  const shown = await listBuildLog(env, 8, 0);
  assert.equal(shown.length, 1);
  assert.equal(shown[0].summary, 'The booking form now saves a name and email.');
  assert.equal(shown[0].raw_message, undefined);
  assert.equal(db.prepare("SELECT visible FROM build_log WHERE commit_sha='def456'").get().visible, 0);
  const again = await handleGithubWebhook(env, new Request('https://valetrace.com/api/vt/github/webhook', { method: 'POST', headers: await sign(payload), body: payload }), () => {});
  assert.equal(again.duplicate, true);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM build_log').get().n, 2);
  const tampered = await handleGithubWebhook(env, new Request('https://valetrace.com/api/vt/github/webhook', { method: 'POST', headers: await sign(payload), body: payload + ' ' }), () => {});
  assert.equal(tampered.status, 401);
  delete env.GITHUB_WEBHOOK_SECRET;
  const open = await handleGithubWebhook(env, new Request('https://valetrace.com/api/vt/github/webhook', { method: 'POST', headers: { 'x-github-delivery': 'delivery-2', 'x-github-event': 'push' }, body: payload }), () => {});
  assert.equal(open.status, 501);
  const manual = await addBuildEntry(env, { project_id: 8, summary: 'We published the staging link.', ci_status: 'pass', human_reviewed: 1 });
  assert.equal(manual.ok, true);
  const feed = await listBuildLog(env, 8, shown[0].id);
  assert.equal(feed.length, 1);
  assert.equal(feed[0].summary, 'We published the staging link.');
});

test('repo provisioning without GitHub secrets stays not configured', async () => {
  const { db, env } = makeEnv();
  db.prepare("INSERT INTO projects (id, user_id, name) VALUES (3, 1, 'Clinic site')").run();
  const r = await provisionRepo(env, 3, 'https://valetrace.com');
  assert.equal(r.status, 'not_configured');
  assert.equal(db.prepare('SELECT github_status FROM projects WHERE id=3').get().github_status, 'not_configured');
});

test('a provisioned project cannot open staging review until QA, tests, and a preview exist', async () => {
  const { db, env } = makeEnv();
  db.prepare("INSERT INTO users (id, email) VALUES (1, 'ada@example.com')").run();
  db.prepare("INSERT INTO projects (id, user_id, name, package_type, provisioned_at) VALUES (6, 1, 'Clinic', 'launch-site', CURRENT_TIMESTAMP)").run();
  db.prepare("INSERT INTO milestones (id, project_id, title, state, ord) VALUES (11, 6, 'Staging review', 'pending', 1)").run();
  const legacy = await launchReadiness(env, 6);
  assert.equal(legacy.legacy, false);
  await advanceMilestone(env, 11, true);
  const blocked = await advanceMilestone(env, 11, true);
  assert.equal(blocked.status, 409);
  assert.match(blocked.error, /Approval room is locked/);
  db.prepare('UPDATE qa_items SET done=1 WHERE project_id=6').run();
  assert.equal((await signQa(env, 6)).ok, true);
  db.prepare("INSERT INTO check_results (project_id, kind, name, status) VALUES (6, 'tests', 'ci', 'pass')").run();
  db.prepare("UPDATE projects SET staging_url='https://staging.example' WHERE id=6").run();
  const opened = await advanceMilestone(env, 11, true);
  assert.equal(opened.state, 'client_review', opened.error);
  db.prepare("INSERT INTO projects (id, user_id, name) VALUES (2, 1, 'Old')").run();
  assert.equal((await launchReadiness(env, 2)).legacy, true);
});

test('the concierge drafts without sending and drops an invented price', async () => {
  const { db, env } = makeEnv();
  db.prepare("INSERT INTO users (id, email) VALUES (1, 'ada@example.com'), (2, 'stranger@example.com')").run();
  db.prepare("INSERT INTO projects (id, user_id, name, package_type) VALUES (4, 1, 'Clinic', 'launch-site')").run();
  db.prepare("INSERT INTO project_members (project_id, user_id) VALUES (4, 2)").run();
  assert.equal((await clientAsk(env, { userId: 9, projectId: 4, message: 'What is the status?' })).status, 404);
  env.AI = { run: async () => ({ response: 'The extra page is $900. [[draft]]Add Urdu to the booking form.[[/draft]]' }) };
  const asked = await clientAsk(env, { userId: 2, projectId: 4, message: 'Draft a change request to add Urdu' });
  assert.equal(asked.sent, false);
  assert.match(asked.draft, /Urdu/);
  assert.equal(/\$900/.test(asked.answer), false);
  const sent = await sendChangeRequest(env, { userId: 2, projectId: 4, body: asked.draft, source: 'assistant', author: 'Mina' });
  assert.equal(sent.ok, true);
  assert.equal(Number(db.prepare('SELECT COUNT(*) n FROM messages').get().n), 1);
  assert.equal(Number(db.prepare('SELECT COUNT(*) n FROM change_requests').get().n), 1);
  assert.equal(Number(db.prepare('SELECT COUNT(*) n FROM invoices').get().n), 0);
});

test('a referral is stored on the brief and converts without a credit', async () => {
  const { db, env } = makeEnv();
  db.prepare("INSERT INTO users (id, email, ref_code) VALUES (3, 'ada@example.com', 'VALETR8')").run();
  db.prepare("INSERT INTO leads (id, name, email) VALUES (8, 'Sam', 'sam@example.com')").run();
  const saved = await recordReferralLead(env, { code: 'valetr8', email: 'sam@example.com', leadId: 8 });
  assert.equal(saved.ok, true);
  assert.equal(db.prepare('SELECT referral_code FROM leads WHERE id=8').get().referral_code, 'VALETR8');
  db.prepare("INSERT INTO projects (id, user_id, name) VALUES (12, 3, 'Sam site')").run();
  await convertReferral(env, 'sam@example.com', 12);
  const row = db.prepare('SELECT status, credit_usd, project_id FROM referrals').get();
  assert.equal(row.status, 'converted');
  assert.equal(Number(row.credit_usd), 0);
  assert.equal(Number(row.project_id), 12);
});

test('launching twice creates one review request', async () => {
  const { db, env } = makeEnv();
  db.prepare("INSERT INTO users (id, email) VALUES (1, 'ada@example.com')").run();
  db.prepare("INSERT INTO projects (id, user_id, name, package_type, warranty_days) VALUES (5, 1, 'Clinic', 'launch-site', 14)").run();
  await applyLaunch(env, 5);
  await applyLaunch(env, 5);
  assert.equal(Number(db.prepare('SELECT COUNT(*) n FROM reviews').get().n), 1);
});
