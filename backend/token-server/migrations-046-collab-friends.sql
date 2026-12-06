-- 046 Collaboration & Friends (C1-C8, Dec 2026 launch spec). Apply once before deploying the Worker
-- (wrangler d1 execute compass-ledger --remote --file migrations-046-collab-friends.sql). schema.sql has the same.
-- C3: a post can carry a short video update (JSON {key, type, size, duration, title}); pub/videos/<uid>/<random>.<ext> in R2.
ALTER TABLE posts ADD COLUMN video TEXT;
-- P1: how a project was shared with a person: 'live' (one shared project, edits show on both ends) or 'copy' (they add their own copy
-- to their library with Add Version to Library, C5). The invite carries it; accepting puts it on the member row.
ALTER TABLE collab_invites ADD COLUMN mode TEXT NOT NULL DEFAULT 'live';
ALTER TABLE collab_members ADD COLUMN mode TEXT NOT NULL DEFAULT 'live';
-- C5: the versions an owner sent of a project: n counts up (v1, v2, ...), tag is v<n>_<label> (v1_base, v2_drums), note is the changelog line.
CREATE TABLE IF NOT EXISTS collab_versions (id TEXT PRIMARY KEY, project TEXT NOT NULL, n INTEGER NOT NULL, tag TEXT NOT NULL, note TEXT NOT NULL DEFAULT '', by_uid TEXT NOT NULL, at INTEGER NOT NULL, UNIQUE (project, n));
-- C5: who added which version to their own library (the owner sees it; the copy itself lives on the collaborator's computer)
CREATE TABLE IF NOT EXISTS collab_adds (project TEXT NOT NULL, version TEXT NOT NULL, uid TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (project, version, uid));
-- C7: group chat storage ("Store in My Cloud Vault"). mode: owner (one member's plan backs the pool up to cap) | pool (members pledge
-- capacity; cap = the sum) | split (billing: waits on payments, refused for now). A vault file (vault = 1) is kept until the vault is
-- turned off (then it lasts the usual week). alerted: the highest soft alert already reached (0, 80, 90).
ALTER TABLE msg_blobs ADD COLUMN vault INTEGER NOT NULL DEFAULT 0;
CREATE TABLE IF NOT EXISTS chat_vaults (chat_id TEXT PRIMARY KEY, mode TEXT NOT NULL, sponsor TEXT, cap INTEGER NOT NULL DEFAULT 0, alerted INTEGER NOT NULL DEFAULT 0, by_uid TEXT NOT NULL, updated INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS chat_vault_pledges (chat_id TEXT NOT NULL, uid TEXT NOT NULL, bytes INTEGER NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (chat_id, uid));
