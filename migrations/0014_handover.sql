-- Handover walkthrough. Idempotent. Do not run `wrangler d1 migrations apply`.
-- project_handover is the side table used when the projects columns are not present yet.

CREATE TABLE IF NOT EXISTS project_handover (
  project_id INTEGER PRIMARY KEY,
  feature_map TEXT,
  production_url TEXT,
  handover_state TEXT
);

CREATE TABLE IF NOT EXISTS handover_sessions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id INTEGER NOT NULL,
  started_at TEXT DEFAULT CURRENT_TIMESTAMP,
  ended_at TEXT,
  transcript_ref TEXT,
  action_log TEXT,
  recap_text TEXT
);
CREATE INDEX IF NOT EXISTS handover_sessions_proj ON handover_sessions(project_id, id);

-- ALTER TABLE projects ADD COLUMN feature_map TEXT;
-- ALTER TABLE projects ADD COLUMN production_url TEXT;
-- ALTER TABLE projects ADD COLUMN handover_state TEXT;
