CREATE TABLE IF NOT EXISTS admin_sessions (hash TEXT PRIMARY KEY, exp INTEGER NOT NULL, created_at TEXT DEFAULT (datetime('now')));
CREATE TABLE IF NOT EXISTS care_plans (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, project_id INTEGER, plan TEXT NOT NULL, price INTEGER NOT NULL DEFAULT 0, status TEXT DEFAULT 'active', notes TEXT, created_at TEXT DEFAULT (datetime('now')));
