-- Phases 2–5. Additive. Apply manually (do not use `d1 migrations apply`):
-- npx wrangler d1 execute verishipped-db --remote --file migrations/0008_phases.sql

ALTER TABLE proposals ADD COLUMN package_type TEXT;
ALTER TABLE proposals ADD COLUMN milestones_json TEXT;
ALTER TABLE projects ADD COLUMN package_type TEXT;
ALTER TABLE projects ADD COLUMN warranty_days INTEGER;
ALTER TABLE projects ADD COLUMN launched_at TEXT;
ALTER TABLE projects ADD COLUMN warranty_expires_at TEXT;
ALTER TABLE milestones ADD COLUMN state TEXT DEFAULT 'pending';
ALTER TABLE invoices ADD COLUMN kind TEXT;
ALTER TABLE files ADD COLUMN milestone_id INTEGER;
ALTER TABLE messages ADD COLUMN read_at TEXT;
ALTER TABLE notifications ADD COLUMN idem_key TEXT;
ALTER TABLE care_plans ADD COLUMN stripe_sub TEXT;

UPDATE milestones SET state = 'approved' WHERE done = 1 AND (state IS NULL OR state = '' OR state = 'pending');

CREATE UNIQUE INDEX IF NOT EXISTS notifications_idem ON notifications(idem_key) WHERE idem_key IS NOT NULL;

CREATE TABLE IF NOT EXISTS event_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  idem_key TEXT NOT NULL UNIQUE,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS deployments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id INTEGER NOT NULL,
  preview_url TEXT,
  commit_message TEXT,
  status TEXT DEFAULT 'building',
  deployed_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS deployments_project ON deployments(project_id, id);
CREATE TABLE IF NOT EXISTS uptime_checks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id INTEGER NOT NULL,
  status TEXT,
  response_ms INTEGER,
  checked_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS ai_credits (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  client_id INTEGER NOT NULL UNIQUE,
  daily_limit INTEGER NOT NULL DEFAULT 5,
  used_today INTEGER NOT NULL DEFAULT 0,
  reset_at TEXT
);
CREATE TABLE IF NOT EXISTS ai_messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  client_id INTEGER NOT NULL,
  project_id INTEGER,
  role TEXT,
  body TEXT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS presale_chats (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  lead_id INTEGER,
  transcript_json TEXT,
  estimate_low INTEGER,
  estimate_high INTEGER,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS notification_prefs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  client_id INTEGER NOT NULL,
  category TEXT NOT NULL,
  email_enabled INTEGER DEFAULT 1,
  in_app_enabled INTEGER DEFAULT 1,
  UNIQUE(client_id, category)
);
CREATE TABLE IF NOT EXISTS typing (
  project_id INTEGER PRIMARY KEY,
  actor TEXT,
  until TEXT
);
