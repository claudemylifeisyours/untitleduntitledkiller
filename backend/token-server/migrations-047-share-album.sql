-- 047 local album links (bh-sharealbum): a project link made from a local album (a collection of yours that is not a Store album).
--   album = 1: Get a copy puts a local album in the visitor's Albums (not a project). Only project links in mode 'project' use it.
--   Older links and apps: album stays 0 and nothing changes.
-- Apply once before deploying the Worker (wrangler d1 execute compass-ledger --remote --file migrations-047-share-album.sql). schema.sql has the same.
ALTER TABLE shares ADD COLUMN album INTEGER NOT NULL DEFAULT 0;
