-- 038: genre chats, artist official communities, Regional and Global Stream, CMP Veterans, seasonal themes (src/stream2.js, src/badges.js).
-- Apply after 037. Not applied automatically: wrangler d1 execute compass-ledger --remote --file migrations-038-ideas.sql
-- Genre chats are communities made by the system (owner 'system'). kind 'genre' ones don't count against the one-community rule.
ALTER TABLE communities ADD COLUMN kind TEXT NOT NULL DEFAULT 'community';
ALTER TABLE communities ADD COLUMN genre TEXT;
CREATE INDEX IF NOT EXISTS communities_kind ON communities(kind, removed);
-- The region a person picks in settings (country and, optionally, state or province). Never anything more precise.
ALTER TABLE profiles ADD COLUMN region_country TEXT;
ALTER TABLE profiles ADD COLUMN region_state TEXT;
CREATE INDEX IF NOT EXISTS profiles_region ON profiles(region_country, region_state);
-- When an artist was verified (ms): CMP Veterans are the first 100 by this date.
ALTER TABLE profiles ADD COLUMN verified_at INTEGER;
UPDATE profiles SET verified_at = COALESCE(updated, joined) WHERE verified = 1 AND verified_at IS NULL;
-- The Global room of The Stream: one worldwide room. removed = 1: taken down by the author or an admin.
CREATE TABLE IF NOT EXISTS global_msgs (id TEXT PRIMARY KEY, uid TEXT NOT NULL, text TEXT NOT NULL, created INTEGER NOT NULL, removed INTEGER NOT NULL DEFAULT 0);
CREATE INDEX IF NOT EXISTS global_msgs_created ON global_msgs(removed, created);
-- Muted (until a time) or banned (kind = ban, no end) from the Global room.
CREATE TABLE IF NOT EXISTS global_mutes (uid TEXT PRIMARY KEY, kind TEXT NOT NULL DEFAULT 'mute', until INTEGER, note TEXT NOT NULL DEFAULT '', by TEXT, at INTEGER NOT NULL);
-- CMP Veterans: n = the place (1 to 100), post = the song post on the official CMP Veterans playlist, song_by = artist or admin (an admin's pick stays until an admin clears it).
CREATE TABLE IF NOT EXISTS veterans (uid TEXT PRIMARY KEY, n INTEGER NOT NULL, at INTEGER NOT NULL, post TEXT, song_by TEXT, removed INTEGER NOT NULL DEFAULT 0, by TEXT);
CREATE INDEX IF NOT EXISTS veterans_n ON veterans(removed, n);
-- Settings (table settings): genres (JSON list of names), seasons (JSON overrides), global_on, global_slow (seconds), regional_on.
