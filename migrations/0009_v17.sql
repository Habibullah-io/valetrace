-- v17 workflow. Additive. Apply manually (do not use `d1 migrations apply`):
-- npx wrangler d1 execute verishipped-db --remote --file migrations/0009_v17.sql

ALTER TABLE proposals ADD COLUMN version INTEGER DEFAULT 1;
ALTER TABLE proposals ADD COLUMN locked INTEGER DEFAULT 0;

CREATE TABLE IF NOT EXISTS project_members (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id INTEGER NOT NULL,
  user_id INTEGER NOT NULL,
  role TEXT DEFAULT 'client',
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(project_id, user_id)
);
CREATE TABLE IF NOT EXISTS proposal_versions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  proposal_id INTEGER NOT NULL,
  version INTEGER NOT NULL,
  title TEXT,
  scope TEXT,
  amount INTEGER,
  deposit_pct INTEGER,
  timeline TEXT,
  status TEXT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(proposal_id, version)
);
CREATE TABLE IF NOT EXISTS approvals (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id INTEGER,
  proposal_id INTEGER,
  version INTEGER,
  what TEXT NOT NULL,
  user_id INTEGER,
  actor TEXT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS audit_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  actor TEXT,
  action TEXT NOT NULL,
  target TEXT,
  detail TEXT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS payments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  invoice_id INTEGER NOT NULL,
  amount INTEGER NOT NULL,
  provider TEXT,
  external_id TEXT,
  status TEXT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
);

UPDATE leads SET stage = 'qualified' WHERE stage IN ('contacted', 'call');
UPDATE leads SET stage = 'proposal_sent' WHERE stage = 'proposal';
UPDATE leads SET stage = 'accepted' WHERE stage = 'won';

INSERT INTO project_members (project_id, user_id, role)
SELECT p.id, p.user_id, 'owner' FROM projects p
WHERE NOT EXISTS (SELECT 1 FROM project_members m WHERE m.project_id = p.id AND m.user_id = p.user_id);
