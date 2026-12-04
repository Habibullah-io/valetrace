-- Idempotent extras for agenda corrections and follow-up history.
CREATE TABLE IF NOT EXISTS followup_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  followup_id INTEGER,
  status TEXT,
  note TEXT,
  at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS followup_events_followup ON followup_events(followup_id);
-- ALTER TABLE meeting_notes ADD COLUMN client_flag INTEGER DEFAULT 0
