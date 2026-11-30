-- Group projects (bh-collab, docs/plan-collab.md): collaborators, roles, per-area access, collaborator folders and contributions.
-- Rule number one: a collaborator only sees and changes what the project's owner allows; every route checks it on the server.
-- Apply once (wrangler d1 execute compass-ledger --remote --file migrations-030-collab.sql). schema.sql has the same tables.

-- A project that has been opened for collaboration. id is the server's own id for it; (owner, col_id) is the owner's project in their app.
CREATE TABLE IF NOT EXISTS collab_projects (id TEXT PRIMARY KEY, owner TEXT NOT NULL, col_id TEXT NOT NULL, name TEXT NOT NULL DEFAULT '', artist TEXT NOT NULL DEFAULT '', created INTEGER NOT NULL, updated INTEGER NOT NULL, UNIQUE (owner, col_id));
CREATE INDEX IF NOT EXISTS collab_projects_owner ON collab_projects(owner);

-- Who is in a project. levels: JSON { area: hidden|view|export|contribute }. scope_item: NULL = the areas apply to the whole project;
-- an item id (a song) = the grant covers that one item and nothing else (open verses use this). state: active | left | removed.
CREATE TABLE IF NOT EXISTS collab_members (project TEXT NOT NULL, uid TEXT NOT NULL, role TEXT NOT NULL DEFAULT 'collaborator', levels TEXT NOT NULL DEFAULT '{}', scope_item TEXT, scope_kind TEXT, state TEXT NOT NULL DEFAULT 'active', joined INTEGER NOT NULL, ended INTEGER, PRIMARY KEY (project, uid));
CREATE INDEX IF NOT EXISTS collab_members_uid ON collab_members(uid, state);

-- Invites. kind: link (anyone with the code; only its hash is kept) or social (sent to one person, to_uid). state: open | accepted | declined | revoked.
CREATE TABLE IF NOT EXISTS collab_invites (id TEXT PRIMARY KEY, project TEXT NOT NULL, kind TEXT NOT NULL, hash TEXT, to_uid TEXT, role TEXT NOT NULL, levels TEXT NOT NULL DEFAULT '{}', scope_item TEXT, scope_kind TEXT, created_by TEXT NOT NULL, created INTEGER NOT NULL, expires INTEGER, max_uses INTEGER, uses INTEGER NOT NULL DEFAULT 0, state TEXT NOT NULL DEFAULT 'open', accepted_by TEXT);
CREATE UNIQUE INDEX IF NOT EXISTS collab_invites_hash ON collab_invites(hash);
CREATE INDEX IF NOT EXISTS collab_invites_project ON collab_invites(project);
CREATE INDEX IF NOT EXISTS collab_invites_to ON collab_invites(to_uid, state);

-- The owner's files a collaborator may fetch: key (a file in the owner's cloud) -> its area (and item). Written when the owner publishes an area.
CREATE TABLE IF NOT EXISTS collab_files (project TEXT NOT NULL, key TEXT NOT NULL, area TEXT NOT NULL, item TEXT, name TEXT, size INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (project, key, area));

-- Collaborator folders: made by the owner (it asks who it is for). locked = the collaborator is locked out of it (it stays, read-only for the owner).
CREATE TABLE IF NOT EXISTS collab_folders (id TEXT PRIMARY KEY, project TEXT NOT NULL, area TEXT NOT NULL, name TEXT NOT NULL, member TEXT NOT NULL, item TEXT, locked INTEGER NOT NULL DEFAULT 0, created INTEGER NOT NULL, created_by TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS collab_folders_project ON collab_folders(project);

-- Contributions: always a new version (a branch), never an overwrite. source: folder (a collaborator folder) or openverse (a return from a separate
-- recipient project, src_project); item = what in the owner's project it is about; offset_s / marker = where it goes in the song.
-- status: draft | pending | partial | committed | kept | declined. files: JSON [{n,name,size,type,part,up}], payload: tracklist / lyrics changes, history: JSON list of decisions.
CREATE TABLE IF NOT EXISTS collab_contribs (id TEXT PRIMARY KEY, project TEXT NOT NULL, member TEXT NOT NULL, role TEXT NOT NULL DEFAULT '', area TEXT NOT NULL, folder TEXT, source TEXT NOT NULL DEFAULT 'folder', src_project TEXT, item TEXT, what TEXT NOT NULL DEFAULT '', why TEXT NOT NULL DEFAULT '', for_what TEXT NOT NULL DEFAULT '', offset_s REAL, marker TEXT, payload TEXT NOT NULL DEFAULT '{}', files TEXT NOT NULL DEFAULT '[]', bytes INTEGER NOT NULL DEFAULT 0, status TEXT NOT NULL DEFAULT 'draft', parts_done TEXT NOT NULL DEFAULT '[]', history TEXT NOT NULL DEFAULT '[]', created INTEGER NOT NULL, submitted INTEGER, decided INTEGER);
CREATE INDEX IF NOT EXISTS collab_contribs_project ON collab_contribs(project, status);
CREATE INDEX IF NOT EXISTS collab_contribs_member ON collab_contribs(member);

-- Copies of a removed collaborator's own contributions ("send them a copy"), waiting for their app to put them in their Content Drawer.
CREATE TABLE IF NOT EXISTS collab_copies (id TEXT PRIMARY KEY, uid TEXT NOT NULL, project TEXT NOT NULL, project_name TEXT NOT NULL DEFAULT '', files TEXT NOT NULL DEFAULT '[]', created INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS collab_copies_uid ON collab_copies(uid);

-- Notifications for Notifications > Projects (invites, joins, contributions, decisions, removals).
CREATE TABLE IF NOT EXISTS collab_notifs (id INTEGER PRIMARY KEY AUTOINCREMENT, uid TEXT NOT NULL, project TEXT, kind TEXT NOT NULL, ref TEXT, text TEXT NOT NULL DEFAULT '', at INTEGER NOT NULL, read INTEGER NOT NULL DEFAULT 0);
CREATE INDEX IF NOT EXISTS collab_notifs_uid ON collab_notifs(uid, at);
