-- 034: Partners and creators' releases (src/partner.js). Apply after 033. Not applied automatically.
-- A Partner can put releases in the Music Store without artist verification; each publish is confirmed with a recent sign-in and the account PIN.
-- partner_id (ptn_xxxxxxxx) is made when the admin panel grants the flag and never changes (a revoke keeps the row; a new grant brings the same ID back).
CREATE TABLE IF NOT EXISTS partners (uid TEXT PRIMARY KEY, partner_id TEXT NOT NULL UNIQUE, granted_at INTEGER NOT NULL, granted_by TEXT, revoked_at INTEGER, revoked_by TEXT, note TEXT NOT NULL DEFAULT '');
-- releases: who made it, which partner published it, its family (deluxe/sequel editions share the first edition's id), the vinyl design, a takedown by Compass
ALTER TABLE releases ADD COLUMN owner_uid TEXT;      -- the creator's account; NULL = made in the admin panel (then artist_user's profile owns it)
ALTER TABLE releases ADD COLUMN partner_id TEXT;
ALTER TABLE releases ADD COLUMN family TEXT;         -- id of the first edition of the album
ALTER TABLE releases ADD COLUMN edition TEXT;        -- 'deluxe' | 'sequel' | NULL
ALTER TABLE releases ADD COLUMN vinylkit TEXT;       -- JSON like cdkit: baked vinyl panels under releases/<id>/vinyl/<key>.png
ALTER TABLE releases ADD COLUMN down_at INTEGER;
ALTER TABLE releases ADD COLUMN down_by TEXT;
ALTER TABLE releases ADD COLUMN down_note TEXT;
CREATE INDEX IF NOT EXISTS releases_owner ON releases(owner_uid);
CREATE INDEX IF NOT EXISTS releases_family ON releases(family);
CREATE INDEX IF NOT EXISTS releases_partner ON releases(partner_id);

-- Partner applications (the Music Store for Artists site, /artists): an account on the Artist plan or higher asks; an admin approves or turns it down in the admin panel.
CREATE TABLE IF NOT EXISTS partner_apps (uid TEXT PRIMARY KEY, created INTEGER NOT NULL, note TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'pending', decided_at INTEGER, decided_by TEXT);
