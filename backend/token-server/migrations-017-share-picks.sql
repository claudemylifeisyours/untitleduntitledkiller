-- 017 (bh-sharepick): links for part of a project. sel is JSON {mode:'discs', discs:[names]} or {mode:'custom', ids:[song ids]};
-- sel_id is '' for the whole song/project/folder link and a fresh id for each selection, so one project can have many links.
ALTER TABLE shares ADD COLUMN sel TEXT;
ALTER TABLE shares ADD COLUMN sel_id TEXT NOT NULL DEFAULT '';
DROP INDEX IF EXISTS shares_owner_ref;
CREATE UNIQUE INDEX IF NOT EXISTS shares_owner_ref ON shares(uid, kind, ref, sel_id);
