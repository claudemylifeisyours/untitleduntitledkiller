-- 021: artist pages, album folders and the admin panel's audit trail.
-- The social profile is the parent; its artist profile is optional (artist_on). An artist page belongs to a profile (profiles.handle); a release links to it with releases.artist_user (008).
-- The artist name (profiles.artist) can change once every 365 days; support can allow one more change (artist_unlock).
ALTER TABLE profiles ADD COLUMN artist_changed INTEGER;              -- when the artist name last changed (ms)
ALTER TABLE profiles ADD COLUMN artist_unlock INTEGER NOT NULL DEFAULT 0; -- 1: support allowed one change before the year is up
ALTER TABLE profiles ADD COLUMN artist_page TEXT;                    -- JSON: tagline, accent, heroPos, featured, top, sections
ALTER TABLE profiles ADD COLUMN artist_hero TEXT;                    -- R2 key pub/artist/<uid>/<random>.webp
ALTER TABLE profiles ADD COLUMN artist_on INTEGER NOT NULL DEFAULT 0;   -- 1: the social profile shows its artist profile (artist page)
ALTER TABLE profiles ADD COLUMN artist_cdbg TEXT;                    -- R2 key of the artist's CD Player background picture (optional)
-- folders for albums in the admin panel (a release sits in one folder, or none)
CREATE TABLE IF NOT EXISTS release_folders (id TEXT PRIMARY KEY, name TEXT NOT NULL, sort INTEGER NOT NULL DEFAULT 0, created INTEGER NOT NULL);
ALTER TABLE releases ADD COLUMN folder TEXT;
-- what admins changed, newest first in the panel
CREATE TABLE IF NOT EXISTS admin_audit (id INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER NOT NULL, uid TEXT, email TEXT, action TEXT NOT NULL, target TEXT, detail TEXT);
CREATE INDEX IF NOT EXISTS admin_audit_at ON admin_audit(at);
