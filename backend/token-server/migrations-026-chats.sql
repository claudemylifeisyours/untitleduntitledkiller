-- 026 (bh-social-tg): Telegram-style chats (src/messages.js). Apply after 024 (and after 025 if it exists; nothing here depends on it).
-- Saved Messages, channels, group and channel profiles, invite links, bans, pinned messages, delete for me, disappearing messages,
-- each person's chat list (pinned and archived chats) and their chat folders. No message content is stored here: only opaque
-- ids, flags, counts and timers, except for public channels, which are not end-to-end encrypted and say so.
-- chats.kind is now dm | group | self (Saved Messages, one per person) | channel.
ALTER TABLE chats ADD COLUMN public INTEGER NOT NULL DEFAULT 0;     -- 1: a public channel. Not end-to-end encrypted: its posts, name and description are readable by the server
ALTER TABLE chats ADD COLUMN handle TEXT;                           -- public channels: @handle (join link compass channel @handle)
ALTER TABLE chats ADD COLUMN title TEXT;                            -- public channels: the name (plain, it is public). Other chats keep theirs in encrypted meta messages
ALTER TABLE chats ADD COLUMN about TEXT;                            -- public channels: the description (plain)
ALTER TABLE chats ADD COLUMN photo TEXT;                            -- the chat photo: JSON { att } (an attachment that doesn't expire); public channels add its key (ref)
ALTER TABLE chats ADD COLUMN ttl INTEGER;                           -- disappearing messages: ms after sending (1 day or 1 week), NULL = off
CREATE UNIQUE INDEX IF NOT EXISTS chats_handle ON chats(handle COLLATE NOCASE);
-- disappearing messages: the server deletes a message (and its attachments) once expires has passed (hourly, and never serves it after)
ALTER TABLE messages ADD COLUMN expires INTEGER;
CREATE INDEX IF NOT EXISTS messages_exp ON messages(expires);
-- channels: how many subscribers have seen a post (counted when their read marker passes it)
ALTER TABLE messages ADD COLUMN views INTEGER NOT NULL DEFAULT 0;
-- each person's chat list: pinned (when it was pinned, NULL = not pinned) and archived
ALTER TABLE chat_members ADD COLUMN pinned INTEGER;
ALTER TABLE chat_members ADD COLUMN archived INTEGER NOT NULL DEFAULT 0;
-- pinned messages of a chat (opaque message ids; the pin bar decrypts the message on the device)
CREATE TABLE IF NOT EXISTS chat_pins (chat_id TEXT NOT NULL, message_id TEXT NOT NULL, by_uid TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (chat_id, message_id));
-- invite links for groups and channels. preview: an encrypted card (name, description) whose key is only in the link itself
CREATE TABLE IF NOT EXISTS chat_invites (code TEXT PRIMARY KEY, chat_id TEXT NOT NULL, by_uid TEXT NOT NULL, created INTEGER NOT NULL, expires INTEGER, uses INTEGER NOT NULL DEFAULT 0, revoked INTEGER, preview TEXT);
CREATE INDEX IF NOT EXISTS chat_invites_chat ON chat_invites(chat_id);
-- people removed and banned from a group or channel: they can't join again by link or be added until unbanned
CREATE TABLE IF NOT EXISTS chat_bans (chat_id TEXT NOT NULL, uid TEXT NOT NULL, by_uid TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (chat_id, uid));
-- delete for me: messages one person hid on all their devices
CREATE TABLE IF NOT EXISTS msg_hidden (uid TEXT NOT NULL, message_id TEXT NOT NULL, chat_id TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (uid, message_id));
CREATE INDEX IF NOT EXISTS msg_hidden_chat ON msg_hidden(uid, chat_id);
-- chat folders (names and which chats are in them), encrypted on the device with the account's message identity
CREATE TABLE IF NOT EXISTS msg_prefs (uid TEXT PRIMARY KEY, blob TEXT NOT NULL, updated INTEGER NOT NULL);
-- forwarded messages: may they name me ("Forwarded from …")? everyone | nobody. The sender's app puts the choice inside each message
ALTER TABLE msg_settings ADD COLUMN fwd TEXT NOT NULL DEFAULT 'everyone';
