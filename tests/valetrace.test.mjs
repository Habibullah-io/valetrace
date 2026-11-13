import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { aiText, llm } from '../functions/_lib/ai.js';
import {
  blueprintMilestoneTitles, blueprintToScope, checkKindFromName, ciFromConclusion, cleanCommitSummary,
  groundedSuggestion, isMidPaymentMilestone, isMobilePlan, isNoiseCommit, isRefCode, maskEmail, newRefCode,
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
