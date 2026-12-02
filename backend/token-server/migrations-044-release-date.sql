-- 044 release metadata: the release date and each song's shown title, edited in the admin panel (Releases › a release › Details and Songs)
-- and on the artists site. releases.released: YYYY-MM-DD (can be in the past, e.g. 2001-09-11, or the future); NULL = not set.
-- releases.titles: JSON {song file name: title}; a song with no entry shows the name that comes from its file name. File names (R2 keys, ISRCs, versions) never change for this.
-- Apply once before deploying the Worker (wrangler d1 execute compass-ledger --remote --file migrations-044-release-date.sql). schema.sql has the same columns.
ALTER TABLE releases ADD COLUMN released TEXT;
ALTER TABLE releases ADD COLUMN titles TEXT NOT NULL DEFAULT '{}';
