-- Replacing songs after release: every replacement is kept as a version of that song (never overwritten).
-- song_versions: one row per version. n = 1 is the original file (saved the first time a song is replaced), 2, 3... are the replacements.
--   song = the song's current file name (follows a rename); file = the name the version's own file was saved under: releases/<release>/versions/<id>/<file>. The newest version is also copied to releases/<release>/<song>, which is what the Store, streams and downloads read.
--   keep_older = on a free release, whether listeners may keep the versions before this one (the author's choice, per replacement). Paid copies always keep every version.
--   down_* = taken down by Compass (hidden from listeners, kept for the record).
-- song_version_user: what a listener chose (pick), and what they have seen / been told about (seen_n, notified_n).
-- releases.keep_older: the release's default for "Listeners can keep older versions" (free releases).
-- Apply once (wrangler d1 execute compass-ledger --remote --file migrations-041-song-versions.sql). schema.sql has the same.
CREATE TABLE IF NOT EXISTS song_versions (id TEXT PRIMARY KEY, release TEXT NOT NULL, song TEXT NOT NULL, file TEXT NOT NULL, n INTEGER NOT NULL, at INTEGER NOT NULL, note TEXT NOT NULL DEFAULT '', keep_older INTEGER NOT NULL DEFAULT 1, size INTEGER, by TEXT, down_at INTEGER, down_by TEXT, down_note TEXT);
CREATE INDEX IF NOT EXISTS song_versions_song ON song_versions(release, song, n);
CREATE TABLE IF NOT EXISTS song_version_user (uid TEXT NOT NULL, release TEXT NOT NULL, song TEXT NOT NULL, pick TEXT, seen_n INTEGER NOT NULL DEFAULT 0, notified_n INTEGER NOT NULL DEFAULT 0, at INTEGER, PRIMARY KEY (uid, release, song));
ALTER TABLE releases ADD COLUMN keep_older INTEGER NOT NULL DEFAULT 1;
