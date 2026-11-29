-- 023: song posts (src/posts.js). An artist profile (profiles.artist_on = 1) can post one song with a post: the audio is uploaded
-- first in parts (post_audio, R2 multipart, pub/songs/<uid>/<random>.<ext>), then attached to the post (posts.song, JSON: key, type,
-- size, title, duration, cover, theme). Listeners' plays (one per listener per song per day, after ~30 s) and library adds are
-- counted for the poster's stats. Apply after 022.
ALTER TABLE posts ADD COLUMN song TEXT;                              -- JSON { key, type, size, title, duration, cover: { key, w, h } | null, theme }
ALTER TABLE posts ADD COLUMN plays INTEGER NOT NULL DEFAULT 0;       -- counted plays of its song (post_plays rows)
-- audio being uploaded for a song post: open -> ready (all parts in) -> used (attached to a post); unused uploads go after a day
CREATE TABLE IF NOT EXISTS post_audio (id TEXT PRIMARY KEY, uid TEXT NOT NULL, size INTEGER NOT NULL, got INTEGER NOT NULL DEFAULT 0, key TEXT, upload_id TEXT, type TEXT, parts TEXT NOT NULL DEFAULT '[]', state TEXT NOT NULL DEFAULT 'open', post TEXT, created INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS post_audio_uid ON post_audio(uid, state);
CREATE INDEX IF NOT EXISTS post_audio_created ON post_audio(state, created);
-- a play counts once a listener has heard ~30 s (or the whole song when shorter); at most one per listener, song and UTC day
CREATE TABLE IF NOT EXISTS post_plays (post TEXT NOT NULL, uid TEXT NOT NULL, day TEXT NOT NULL, at INTEGER NOT NULL, source TEXT NOT NULL, PRIMARY KEY (post, uid, day));
CREATE INDEX IF NOT EXISTS post_plays_post_at ON post_plays(post, at);
-- songs added to someone's library; kept when the post goes, so their library can say "no longer available"
CREATE TABLE IF NOT EXISTS post_saves (post TEXT NOT NULL, uid TEXT NOT NULL, at INTEGER NOT NULL, title TEXT, artist TEXT, handle TEXT, PRIMARY KEY (post, uid));
CREATE INDEX IF NOT EXISTS post_saves_uid ON post_saves(uid, at);
CREATE INDEX IF NOT EXISTS post_saves_post_at ON post_saves(post, at);
