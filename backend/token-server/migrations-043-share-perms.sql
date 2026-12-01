-- 043 share link permissions: "Let people ask to collaborate" on a link. The page shows Ask to collaborate and the owner gets
-- the request in Notifications > Projects (collab_notifs, kind 'ask'). Downloads (allow_download) and Add to library (allow_add)
-- were already per link. Turning a link off now deletes it (after a short undo window); no column is needed for that.
-- Apply once (wrangler d1 execute compass-ledger --remote --file migrations-043-share-perms.sql). schema.sql has the same column.
ALTER TABLE shares ADD COLUMN allow_collab INTEGER NOT NULL DEFAULT 0;
