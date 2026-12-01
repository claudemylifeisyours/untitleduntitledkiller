-- Collaborations (send a project or a whole folder for collaboration from a chat).
-- A folder is a collab project of kind 'folder'; the projects in it are collab projects whose parent is that folder's id.
-- A person who is a member of the folder reaches every project in it with the same role and levels (access() in src/collab.js), so adding a project to a shared folder later needs no new invite.
-- Apply once (wrangler d1 execute compass-ledger --remote --file migrations-039-collab-share.sql). schema.sql has the same columns.
ALTER TABLE collab_projects ADD COLUMN kind TEXT NOT NULL DEFAULT 'project';
ALTER TABLE collab_projects ADD COLUMN parent TEXT;
-- when a package last got a new version (the recipient's "New version available" tag)
ALTER TABLE collab_projects ADD COLUMN pk_at INTEGER;
CREATE INDEX IF NOT EXISTS collab_projects_parent ON collab_projects(parent);
