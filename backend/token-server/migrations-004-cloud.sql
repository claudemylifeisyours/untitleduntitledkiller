-- cloud library accounts: storage used, trial start, plan
CREATE TABLE IF NOT EXISTS cloud_users (uid TEXT PRIMARY KEY, bytes INTEGER NOT NULL DEFAULT 0, trial_start INTEGER NOT NULL, plan TEXT NOT NULL DEFAULT 'trial', limit_bytes INTEGER, library_at INTEGER);
