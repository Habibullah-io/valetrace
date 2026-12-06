-- Phase 4. Idempotent. Do not run `wrangler d1 migrations apply`.
-- Apply with scripts/apply-guarded-migration.mjs or `wrangler d1 execute --file`.

CREATE TABLE IF NOT EXISTS approval_comments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id INTEGER NOT NULL,
  subject TEXT NOT NULL,
  author TEXT NOT NULL,
  body TEXT NOT NULL,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS approval_comments_proj ON approval_comments(project_id, id);

CREATE TABLE IF NOT EXISTS digest_sends (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id INTEGER NOT NULL,
  day TEXT NOT NULL,
  kind TEXT DEFAULT 'daily',
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(project_id, day)
);

CREATE TABLE IF NOT EXISTS followups (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT NOT NULL UNIQUE,
  session TEXT,
  topic TEXT,
  token TEXT,
  status TEXT DEFAULT 'queued',
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  sent_at TEXT
);

CREATE TABLE IF NOT EXISTS lead_scores (
  session TEXT PRIMARY KEY,
  score TEXT NOT NULL,
  readiness TEXT,
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS build_log_flags (
  build_log_id INTEGER PRIMARY KEY,
  internal INTEGER DEFAULT 0
);
CREATE TABLE IF NOT EXISTS event_variants (
  event_id INTEGER PRIMARY KEY,
  variant TEXT
);

-- ALTER TABLE build_log ADD COLUMN internal INTEGER DEFAULT 0;
-- ALTER TABLE events ADD COLUMN variant TEXT;
