-- Hiding and removing digital albums from a library (and what it tells the artist).
-- A digital album is a numbered copy (a token). Hiding or removing it NEVER touches the token: the person still owns it, the copy keeps its number, and nothing is minted again.
-- lib_state: the current state per person and release: 'hidden' (stays on their devices, out of Albums and the sidebar) or 'removed' (taken off their devices, listed in Settings > Removed albums, can be restored).
--   No row = a normal album. Every device reads this list, so a hide or remove on one device shows on the others.
-- lib_events: one row per hide / unhide / remove / restore: who, which release and copy, the reason (remove only: dont_listen, mistake, too_many, dislike, other) and a short optional note,
--   plus how much they had listened at that moment (sent by the app from its own play counts; days_owned is worked out here from the copy's mint time).
--   The admin panel (Removals) reads it with names; the artist site only reads totals and never who.
-- Apply once (wrangler d1 execute compass-ledger --remote --file migrations-042-library-removals.sql). schema.sql has the same.
CREATE TABLE IF NOT EXISTS lib_state (uid TEXT NOT NULL, release TEXT NOT NULL, state TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (uid, release));
CREATE TABLE IF NOT EXISTS lib_events (id INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER NOT NULL, uid TEXT NOT NULL, email TEXT, release TEXT NOT NULL, token TEXT, action TEXT NOT NULL, reason TEXT, note TEXT, plays INTEGER, listen_secs INTEGER, songs_played INTEGER, songs INTEGER, first_play INTEGER, last_play INTEGER, days_owned INTEGER, device TEXT);
CREATE INDEX IF NOT EXISTS lib_events_release ON lib_events(release, at);
CREATE INDEX IF NOT EXISTS lib_events_at ON lib_events(at);
