-- 016 (bh-sec3): storage counting for the library list and web edits, tracked multipart uploads, WebSocket tickets.
-- Rate limits and play de-duplication reuse msg_rate (k, win, n). Message reports keep server-side message data in payload.
ALTER TABLE cloud_users ADD COLUMN lib_bytes INTEGER NOT NULL DEFAULT 0;   -- size of library.json counted in bytes
ALTER TABLE cloud_users ADD COLUMN edits_bytes INTEGER NOT NULL DEFAULT 0; -- size of edits.json counted in bytes
CREATE TABLE IF NOT EXISTS cloud_mpu (upload_id TEXT PRIMARY KEY, uid TEXT NOT NULL, key TEXT NOT NULL, size INTEGER NOT NULL, created INTEGER NOT NULL); -- space reserved for each unfinished big upload
CREATE INDEX IF NOT EXISTS cloud_mpu_created ON cloud_mpu (created);
CREATE TABLE IF NOT EXISTS ws_tickets (ticket TEXT PRIMARY KEY, uid TEXT NOT NULL, chat_id TEXT NOT NULL, device TEXT NOT NULL, expires INTEGER NOT NULL); -- single use, one minute
