-- 012: files in chats. Files sent in a chat last one week (expires); files already in the sender's cloud are shared by reference and don't expire.
ALTER TABLE msg_blobs ADD COLUMN expires INTEGER;
CREATE INDEX IF NOT EXISTS msg_blobs_exp ON msg_blobs(expires);
CREATE TABLE IF NOT EXISTS msg_refs (id TEXT PRIMARY KEY, chat_id TEXT NOT NULL, uid TEXT NOT NULL, file_key TEXT NOT NULL, name TEXT, size INTEGER NOT NULL, created INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS msg_refs_chat ON msg_refs(chat_id);
