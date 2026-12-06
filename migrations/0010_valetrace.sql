-- Valetrace (0010). Additive only.
-- APPLY MANUALLY to BOTH databases. NEVER run `wrangler d1 migrations apply`
-- (0001–0009 were applied with `d1 execute`, so the migrations tracking table is empty and it would re-run 0001).
--   npx wrangler d1 execute verishipped-db   --remote --file migrations/0010_valetrace.sql
--   npx wrangler d1 execute verishipped-demo --remote --file migrations/0010_valetrace.sql

-- Blueprint = proposal
ALTER TABLE proposals ADD COLUMN kind TEXT DEFAULT 'proposal';
ALTER TABLE proposals ADD COLUMN blueprint_json TEXT;
ALTER TABLE proposals ADD COLUMN lead_id INTEGER;
ALTER TABLE proposals ADD COLUMN client_approved_at TEXT;
ALTER TABLE proposals ADD COLUMN admin_locked_at TEXT;
ALTER TABLE proposals ADD COLUMN payment_plan TEXT;          -- 'two' | 'three'
ALTER TABLE proposals ADD COLUMN milestone_count INTEGER;    -- denormalised for admin lists

-- Workspace
ALTER TABLE projects ADD COLUMN provisioned_at TEXT;
ALTER TABLE projects ADD COLUMN payment_plan TEXT;
ALTER TABLE projects ADD COLUMN payment_split TEXT;        -- JSON, e.g. [40,30,30], frozen at provisioning
ALTER TABLE projects ADD COLUMN target_launch_at TEXT;
ALTER TABLE projects ADD COLUMN github_repo TEXT;            -- 'owner/name'
ALTER TABLE projects ADD COLUMN github_status TEXT;          -- not_configured | pending | created | invited | error:<msg>
ALTER TABLE projects ADD COLUMN client_github TEXT;

-- Referrals
ALTER TABLE users ADD COLUMN ref_code TEXT;
ALTER TABLE leads ADD COLUMN referral_code TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS users_ref_code ON users(ref_code) WHERE ref_code IS NOT NULL;

CREATE INDEX IF NOT EXISTS approvals_prop ON approvals(proposal_id, version, what);
CREATE INDEX IF NOT EXISTS approvals_proj ON approvals(project_id, what);

CREATE TABLE IF NOT EXISTS proposal_comments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  proposal_id INTEGER NOT NULL,
  author TEXT NOT NULL,                 -- 'Valetrace' or the client's name/email
  body TEXT NOT NULL,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS pc_prop ON proposal_comments(proposal_id, id);

CREATE TABLE IF NOT EXISTS build_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id INTEGER NOT NULL,
  source TEXT DEFAULT 'manual',         -- 'github' | 'manual'
  commit_sha TEXT,
  raw_message TEXT,                     -- admin-only; never sent to the client
  summary TEXT,                         -- plain English, < 20 words; '' = noise
  ci_status TEXT DEFAULT 'pending',     -- pass | fail | pending
  human_reviewed INTEGER DEFAULT 0,
  visible INTEGER DEFAULT 1,            -- admin suppressor; noise rows start at 0
  author TEXT,
  url TEXT,
  delivery_id TEXT,                     -- X-GitHub-Delivery that created the row
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(project_id, commit_sha)
);
CREATE INDEX IF NOT EXISTS bl_proj ON build_log(project_id, id);

CREATE TABLE IF NOT EXISTS check_results (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id INTEGER NOT NULL,
  kind TEXT NOT NULL,                   -- tests | security | lighthouse | e2e | build | other
  name TEXT,
  status TEXT DEFAULT 'pending',        -- pass | fail | pending
  summary TEXT,
  url TEXT,
  commit_sha TEXT,
  source TEXT DEFAULT 'manual',         -- github | manual
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS cr_proj ON check_results(project_id, kind, id);

CREATE TABLE IF NOT EXISTS qa_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id INTEGER NOT NULL,
  item_key TEXT NOT NULL,
  label TEXT NOT NULL,
  platform TEXT DEFAULT 'all',          -- all | web | mobile
  required INTEGER DEFAULT 1,
  done INTEGER DEFAULT 0,
  done_at TEXT,
  note TEXT,
  ord INTEGER DEFAULT 0,
  UNIQUE(project_id, item_key)
);

CREATE TABLE IF NOT EXISTS mobile_readiness (
  project_id INTEGER PRIMARY KEY,
  apple_account TEXT DEFAULT 'not_started',   -- not_started | enrolling | ready
  play_console TEXT DEFAULT 'not_started',    -- not_started | invited | ready
  bundle_id TEXT,
  expo_url TEXT,
  testflight_url TEXT,
  play_internal_url TEXT,
  notes TEXT,
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS change_requests (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id INTEGER NOT NULL,
  user_id INTEGER,
  body TEXT NOT NULL,
  source TEXT DEFAULT 'manual',         -- assistant | manual
  status TEXT DEFAULT 'new',            -- new | priced | accepted | declined | done
  message_id INTEGER,
  proposal_id INTEGER,                  -- set when it becomes a priced revision
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  decided_at TEXT
);

CREATE TABLE IF NOT EXISTS referrals (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT NOT NULL,
  referrer_user_id INTEGER NOT NULL,
  referred_email TEXT,
  lead_id INTEGER,
  referred_user_id INTEGER,
  project_id INTEGER,
  status TEXT DEFAULT 'signed_up',      -- signed_up | converted | credited | void
  credit_usd INTEGER DEFAULT 0,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  converted_at TEXT,
  credited_at TEXT,
  UNIQUE(code, referred_email)
);

CREATE TABLE IF NOT EXISTS triage_state (
  ref TEXT PRIMARY KEY,                 -- 'lead:12' | 'quote:7' | 'chat:<session>' | 'cr:3' | 'msg:44' | 'bp:9'
  status TEXT DEFAULT 'open',           -- open | done | snoozed
  snooze_until TEXT,
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);

-- Drafts must not notify the client
DROP TRIGGER IF EXISTS n_prop;
CREATE TRIGGER IF NOT EXISTS n_prop AFTER INSERT ON proposals WHEN COALESCE(NEW.status,'sent') <> 'draft'
BEGIN INSERT INTO notifications (user_id,title,body,href) VALUES (NEW.user_id,'New proposal to review: ' || NEW.title,'$' || NEW.amount,'#proposals'); END;
CREATE TRIGGER IF NOT EXISTS n_prop_sent AFTER UPDATE OF status ON proposals WHEN NEW.status='sent' AND OLD.status='draft'
BEGIN INSERT INTO notifications (user_id,title,body,href) VALUES (NEW.user_id,'Your Blueprint is ready to review: ' || NEW.title,'$' || NEW.amount,'#proposals'); END;

-- Brand: studio messages are authored 'Valetrace' from now on
UPDATE messages SET author='Valetrace' WHERE author='VeriShipped';
