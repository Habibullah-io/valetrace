CREATE TABLE IF NOT EXISTS quotes (id INTEGER PRIMARY KEY AUTOINCREMENT, created_at TEXT DEFAULT (datetime('now')), name TEXT, email TEXT, company TEXT, package TEXT, budget TEXT, timeline TEXT, description TEXT, existing TEXT, estimate TEXT, ip TEXT, status TEXT DEFAULT 'new');
CREATE TABLE IF NOT EXISTS leads (id INTEGER PRIMARY KEY AUTOINCREMENT, created_at TEXT DEFAULT (datetime('now')), name TEXT, email TEXT, source TEXT, note TEXT, session TEXT);
CREATE TABLE IF NOT EXISTS chats (id INTEGER PRIMARY KEY AUTOINCREMENT, created_at TEXT DEFAULT (datetime('now')), session TEXT, role TEXT, content TEXT, ip TEXT);
CREATE INDEX IF NOT EXISTS chats_session ON chats(session);
