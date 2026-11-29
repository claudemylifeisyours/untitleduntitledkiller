-- 028: banning an account from Messages (bh-web-messages, the admin panel's Messages page). Apply after 027.
-- Why a table: a ban is per-account state set by an admin, and none of the existing tables can hold it safely (msg_settings
-- is the person's own and they can change it). A banned account can still read its chats, leave them and delete its own
-- messages, but can't send, start or join chats, upload files or make invite links. Nothing about message content is stored.
CREATE TABLE IF NOT EXISTS msg_bans (uid TEXT PRIMARY KEY, by_uid TEXT, by_email TEXT, reason TEXT, at INTEGER NOT NULL);
