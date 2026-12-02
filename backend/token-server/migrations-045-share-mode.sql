-- 045 share modes (bh-sharemode): a project's link is shared either as a project or as a live album.
--   'project': people get their own copy (Get a copy: songs, discs, covers, logo, details, order), files included. It is theirs to
--              edit; nothing connects it to the owner's project afterwards.
--   'live':    people follow it (Follow this album): it shows in their library read-only and changes as the owner changes it.
--              Downloads stay the owner's per-link choice (allow_download). Turning the link off or resetting it stops the updates.
-- Song and folder links keep mode ''. Older project links: the ones that allowed Add to library become project links, the rest live.
-- A whole-project link is now one per mode (the unique index has mode); the limit of two links per project is unchanged.
-- share_follows: who follows which live album, and the last version they saw (snap: title, artist, songs) so an album whose link
-- was turned off still shows what it was (it is never removed from their library without them).
-- Apply once before deploying the Worker (wrangler d1 execute compass-ledger --remote --file migrations-045-share-mode.sql). schema.sql has the same.
ALTER TABLE shares ADD COLUMN mode TEXT NOT NULL DEFAULT '';
UPDATE shares SET mode = CASE WHEN allow_add = 1 THEN 'project' ELSE 'live' END WHERE kind = 'project';
DROP INDEX IF EXISTS shares_owner_ref;
CREATE UNIQUE INDEX IF NOT EXISTS shares_owner_ref ON shares(uid, kind, ref, sel_id, mode);
CREATE TABLE IF NOT EXISTS share_follows (id TEXT PRIMARY KEY, uid TEXT NOT NULL, share_id TEXT NOT NULL, owner TEXT NOT NULL, at INTEGER NOT NULL, snap TEXT, snap_at INTEGER NOT NULL DEFAULT 0, off_at INTEGER);
CREATE UNIQUE INDEX IF NOT EXISTS share_follows_one ON share_follows(uid, share_id);
CREATE INDEX IF NOT EXISTS share_follows_share ON share_follows(share_id);
