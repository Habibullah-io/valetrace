-- Alex meetings. Additive and idempotent. Meeting ids come from ai_meeting_meta.
-- Never create or alter the production ai_meetings / ai_meeting_messages tables.
-- Do not run `wrangler d1 migrations apply`.

CREATE TABLE IF NOT EXISTS ai_meeting_meta (
  meeting_id INTEGER PRIMARY KEY,
  kind TEXT,
  project_id INTEGER,
  booking_id INTEGER,
  invite_id INTEGER,
  provider TEXT,
  model TEXT,
  voice TEXT,
  minutes REAL,
  cost_cents INTEGER,
  summary_json TEXT,
  sentiment TEXT,
  consent_at TEXT,
  ended_at TEXT,
  agenda_json TEXT,
  lead_id INTEGER,
  started_at TEXT DEFAULT CURRENT_TIMESTAMP,
  secret_hash TEXT
);
-- ALTER TABLE ai_meeting_meta ADD COLUMN started_at TEXT
-- ALTER TABLE ai_meeting_meta ADD COLUMN secret_hash TEXT
-- ALTER TABLE ai_meeting_meta ADD COLUMN lead_id INTEGER

-- Messages stay on the production ai_meeting_messages table. New lines use meeting_transcript.

CREATE TABLE IF NOT EXISTS meeting_transcript (
  id TEXT PRIMARY KEY,
  meeting_id INTEGER NOT NULL,
  role TEXT NOT NULL,
  text TEXT NOT NULL,
  cites TEXT,
  kind TEXT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS meeting_transcript_meet ON meeting_transcript(meeting_id, created_at);

CREATE TABLE IF NOT EXISTS meeting_invites (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id INTEGER,
  lead_id INTEGER,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TEXT NOT NULL,
  single_use INTEGER DEFAULT 0,
  used_at TEXT,
  revoked_at TEXT,
  created_by TEXT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS meeting_notes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  meeting_id INTEGER NOT NULL,
  type TEXT NOT NULL,
  text TEXT NOT NULL,
  kb_ref TEXT,
  severity TEXT,
  status TEXT DEFAULT 'open',
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS meeting_actions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  meeting_id INTEGER NOT NULL,
  step_id TEXT,
  action_json TEXT,
  applied INTEGER,
  reason TEXT,
  at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS kb_entries (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id INTEGER NOT NULL DEFAULT 0,
  slug TEXT NOT NULL,
  type TEXT NOT NULL,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  source TEXT,
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(project_id, slug)
);

CREATE TABLE IF NOT EXISTS demo_playbooks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id INTEGER NOT NULL UNIQUE,
  demo_url TEXT,
  origin TEXT,
  transport TEXT,
  steps_json TEXT,
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS followup_queue (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  meeting_id INTEGER NOT NULL,
  channel TEXT,
  to_email TEXT,
  subject TEXT,
  body TEXT,
  status TEXT DEFAULT 'pending',
  approved_at TEXT,
  sent_at TEXT
);
