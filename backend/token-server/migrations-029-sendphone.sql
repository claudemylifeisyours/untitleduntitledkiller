-- Send to phone (bh-sendphone): songs the desktop app sent to a phone, waiting to be downloaded (kept 7 days, deleted when the phone confirms).
-- Never counted against cloud storage. send_daily is the per-account daily tally (2 GB/day) and the admin panel's 7-day totals.
CREATE TABLE IF NOT EXISTS send_items (uid TEXT NOT NULL, id TEXT NOT NULL, size INTEGER NOT NULL DEFAULT 0, cover INTEGER NOT NULL DEFAULT 0, to_dev TEXT NOT NULL DEFAULT '', meta TEXT NOT NULL DEFAULT '{}', created INTEGER NOT NULL, ready INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (uid, id));
CREATE TABLE IF NOT EXISTS send_daily (uid TEXT NOT NULL, day TEXT NOT NULL, bytes INTEGER NOT NULL DEFAULT 0, files INTEGER NOT NULL DEFAULT 0, done INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (uid, day));
