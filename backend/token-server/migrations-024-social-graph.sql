-- 024: friends, search and "For you" (bh-social2). Apply after 023.
-- Muting someone hides their posts from your feeds (For you, Following, Explore) and from your search results; they aren't
-- told, and follows stay as they are. Friends are mutual follows (follows rows both ways, state ok): no table of their own.
CREATE TABLE IF NOT EXISTS mutes (
  uid TEXT NOT NULL,                       -- who muted
  muted TEXT NOT NULL,                     -- who is muted
  at INTEGER NOT NULL,
  PRIMARY KEY (uid, muted)
);
-- "For you" reads recent posts from everyone (out-of-network candidates) and what the people you follow played lately
CREATE INDEX IF NOT EXISTS posts_created ON posts(created);
CREATE INDEX IF NOT EXISTS post_plays_uid ON post_plays(uid, at);
