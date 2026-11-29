-- 022: posts for the Social page (src/posts.js): a feed like X. Text up to 500 characters, up to 4 pictures, an optional
-- Store release card, replies (reply_to) and likes. Pictures live in R2 under pub/posts/<uid>/<random>.<ext>.
-- Who sees a post follows its author's profile: public profiles to everyone, private ones to approved followers; blocks hide both ways.
CREATE TABLE IF NOT EXISTS posts (
  id TEXT PRIMARY KEY,                     -- random, base64url
  uid TEXT NOT NULL,                       -- the author (profiles.uid)
  text TEXT NOT NULL DEFAULT '',
  media TEXT,                              -- JSON [{ key, w, h }] (R2 keys)
  release TEXT,                            -- a listed Store release (releases.id)
  reply_to TEXT,                           -- the post this answers (posts.id), NULL for a top-level post
  created INTEGER NOT NULL,                -- ms
  likes INTEGER NOT NULL DEFAULT 0,
  replies INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS posts_uid_created ON posts(uid, created);
CREATE INDEX IF NOT EXISTS posts_reply_created ON posts(reply_to, created);
CREATE TABLE IF NOT EXISTS post_likes (post TEXT NOT NULL, uid TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (post, uid));
CREATE INDEX IF NOT EXISTS post_likes_uid ON post_likes(uid);
