-- 011: end-to-end encrypted messages, DMs and groups (docs/plan-messaging.md, src/messages.js). Only ciphertext and wrapped keys are stored.
-- account identity public keys (ECDH + ECDSA P-256, JWK); the private key exists only on devices and in the PIN backup
CREATE TABLE IF NOT EXISTS msg_identities (uid TEXT PRIMARY KEY, ecdh_pub TEXT NOT NULL, sign_pub TEXT NOT NULL, created INTEGER NOT NULL);
-- each device's public keys, certified by the identity (cert); revoked devices stay so old messages can still be checked
CREATE TABLE IF NOT EXISTS devices (device_id TEXT PRIMARY KEY, uid TEXT NOT NULL, ecdh_pub TEXT NOT NULL, sign_pub TEXT NOT NULL, cert TEXT NOT NULL, name TEXT, created INTEGER NOT NULL, last_seen INTEGER, revoked INTEGER);
CREATE INDEX IF NOT EXISTS devices_uid ON devices(uid);
-- kind dm|group; dm_key = the two uids sorted, so a pair has one DM; epoch goes up when someone leaves (sender keys must be replaced); ver counts changes
CREATE TABLE IF NOT EXISTS chats (id TEXT PRIMARY KEY, kind TEXT NOT NULL, name_enc TEXT, created_by TEXT NOT NULL, created INTEGER NOT NULL, dm_key TEXT UNIQUE, epoch INTEGER NOT NULL DEFAULT 0, ver INTEGER NOT NULL DEFAULT 0, updated INTEGER NOT NULL);
-- role owner|admin|member; state inbox|request|hidden|declined; a member sees messages after joined_seq
CREATE TABLE IF NOT EXISTS chat_members (chat_id TEXT NOT NULL, uid TEXT NOT NULL, role TEXT NOT NULL DEFAULT 'member', state TEXT NOT NULL DEFAULT 'inbox', joined INTEGER NOT NULL, joined_seq INTEGER NOT NULL DEFAULT 0, muted INTEGER NOT NULL DEFAULT 0, last_read INTEGER NOT NULL DEFAULT 0, delivered INTEGER NOT NULL DEFAULT 0, typing_at INTEGER, invited_by TEXT, PRIMARY KEY (chat_id, uid));
CREATE INDEX IF NOT EXISTS chat_members_uid ON chat_members(uid);
-- kind msg|skey|react|meta|tomb; seq = position in the chat, ver = last change (edits and deletes move it); ciphertext NULL once deleted
CREATE TABLE IF NOT EXISTS messages (id TEXT PRIMARY KEY, chat_id TEXT NOT NULL, seq INTEGER NOT NULL, ver INTEGER NOT NULL, kind TEXT NOT NULL, sender_uid TEXT NOT NULL, sender_device TEXT NOT NULL, at INTEGER NOT NULL, ciphertext TEXT, sig TEXT, skey_id TEXT, skey_n INTEGER, atts TEXT, size INTEGER NOT NULL DEFAULT 0, edited INTEGER, deleted INTEGER);
CREATE UNIQUE INDEX IF NOT EXISTS messages_seq ON messages(chat_id, seq);
CREATE INDEX IF NOT EXISTS messages_ver ON messages(chat_id, ver);
-- the message key wrapped for one device (or '@uid' = that account's identity)
CREATE TABLE IF NOT EXISTS message_keys (message_id TEXT NOT NULL, device_id TEXT NOT NULL, wrapped TEXT NOT NULL, PRIMARY KEY (message_id, device_id));
-- group sender keys: which distribution message carried each key, and in which membership epoch
CREATE TABLE IF NOT EXISTS sender_keys (chat_id TEXT NOT NULL, device_id TEXT NOT NULL, key_id TEXT NOT NULL, epoch INTEGER NOT NULL, message_id TEXT NOT NULL, created INTEGER NOT NULL, PRIMARY KEY (chat_id, device_id, key_id));
-- PIN backup of the identity: blob is encrypted on the device; server_secret is released only after a PIN check (stored encrypted, verifier stored as an HMAC)
CREATE TABLE IF NOT EXISTS key_backups (uid TEXT PRIMARY KEY, blob TEXT NOT NULL, server_secret TEXT NOT NULL, verifier TEXT NOT NULL, vsalt TEXT NOT NULL, iter INTEGER NOT NULL, tries INTEGER NOT NULL DEFAULT 0, locked INTEGER NOT NULL DEFAULT 0, updated INTEGER NOT NULL);
-- allow = everyone|following|nobody
CREATE TABLE IF NOT EXISTS msg_settings (uid TEXT PRIMARY KEY, allow TEXT NOT NULL DEFAULT 'everyone');
-- encrypted attachments in R2 under msg/<chatId>/<random>
CREATE TABLE IF NOT EXISTS msg_blobs (key TEXT PRIMARY KEY, chat_id TEXT NOT NULL, uid TEXT NOT NULL, size INTEGER NOT NULL, created INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS msg_blobs_chat ON msg_blobs(chat_id);
-- reports: payload holds only what the reporter's device decrypted and chose to send
CREATE TABLE IF NOT EXISTS msg_reports (id INTEGER PRIMARY KEY AUTOINCREMENT, reporter TEXT NOT NULL, chat_id TEXT, reported_uid TEXT, reason TEXT, payload TEXT NOT NULL, at INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'open');
-- per-user rate limit counters (fixed windows)
CREATE TABLE IF NOT EXISTS msg_rate (k TEXT NOT NULL, win INTEGER NOT NULL, n INTEGER NOT NULL, PRIMARY KEY (k, win));
