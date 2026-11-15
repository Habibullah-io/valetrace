CREATE TABLE IF NOT EXISTS ai_meetings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  public_id TEXT NOT NULL UNIQUE,
  token_hash TEXT NOT NULL,
  name TEXT,
  email TEXT,
  company TEXT,
  intent TEXT,
  status TEXT NOT NULL DEFAULT 'active',
  provider TEXT NOT NULL DEFAULT 'rules',
  lead_id INTEGER,
  summary TEXT,
  report TEXT,
  consent INTEGER NOT NULL DEFAULT 0,
  ip_hash TEXT,
  started_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ended_at TEXT,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS ai_meetings_started ON ai_meetings(started_at DESC);
CREATE INDEX IF NOT EXISTS ai_meetings_email ON ai_meetings(email);
CREATE TABLE IF NOT EXISTS ai_meeting_messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  meeting_id INTEGER NOT NULL,
  role TEXT NOT NULL CHECK(role IN ('user','assistant','system')),
  content TEXT NOT NULL,
  provider TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY(meeting_id) REFERENCES ai_meetings(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS ai_meeting_messages_meeting ON ai_meeting_messages(meeting_id,id);
