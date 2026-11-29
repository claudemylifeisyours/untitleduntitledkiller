-- 019 (bh-addlib): "Let people add to their library": a visitor signed in can copy the shared songs (files, cover, details)
-- into their own cloud library. share_adds remembers each add (share, songs, visitor, target) so asking twice adds once.
ALTER TABLE shares ADD COLUMN allow_add INTEGER NOT NULL DEFAULT 0;
CREATE TABLE IF NOT EXISTS share_adds (k TEXT PRIMARY KEY, uid TEXT NOT NULL, share_id TEXT NOT NULL, at INTEGER NOT NULL, result TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS share_adds_uid ON share_adds(uid);
