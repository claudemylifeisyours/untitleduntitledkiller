-- profiles, follows and blocks move from Firestore to D1 (see docs/plan-profiles.md). Only the worker writes here.
CREATE TABLE IF NOT EXISTS profiles (
  uid TEXT PRIMARY KEY,                    -- Firebase user id
  handle TEXT COLLATE NOCASE UNIQUE,       -- @name, stored lowercase, NULL until claimed
  name TEXT NOT NULL DEFAULT '',
  bio TEXT NOT NULL DEFAULT '',
  location TEXT NOT NULL DEFAULT '',
  website TEXT NOT NULL DEFAULT '',        -- https only
  birth TEXT,                              -- YYYY-MM-DD
  birth_vis TEXT NOT NULL DEFAULT 'me',    -- public, followers, me
  avatar TEXT,                             -- R2 key pub/avatars/<uid>/<random>.webp
  banner TEXT,                             -- R2 key pub/banners/<uid>/<random>.webp
  joined INTEGER NOT NULL,                 -- first sign-in (ms)
  private INTEGER NOT NULL DEFAULT 0,      -- 1: new followers need approval, content hidden from non-followers
  verified INTEGER NOT NULL DEFAULT 0,     -- verified artist seal, set from /admin
  roles TEXT NOT NULL DEFAULT '',          -- comma list: listener, artist, producer, manager
  artist TEXT NOT NULL DEFAULT '',         -- artist name
  skin TEXT,                               -- crystal, dk, classic
  tone TEXT,                               -- light, dark
  show_collection INTEGER NOT NULL DEFAULT 1, -- 1: anyone who can see the profile sees the albums owned; 0: the count only
  updated INTEGER
);
CREATE TABLE IF NOT EXISTS follows (
  follower TEXT NOT NULL,
  followee TEXT NOT NULL,
  at INTEGER NOT NULL,
  state TEXT NOT NULL DEFAULT 'ok',        -- ok, pending (a request to a private profile)
  PRIMARY KEY (follower, followee)
);
CREATE INDEX IF NOT EXISTS follows_followee ON follows(followee, state, at);
CREATE INDEX IF NOT EXISTS follows_follower ON follows(follower, state, at);
CREATE TABLE IF NOT EXISTS blocks (
  uid TEXT NOT NULL,                       -- who blocked
  blocked TEXT NOT NULL,                   -- who is blocked
  at INTEGER NOT NULL,
  PRIMARY KEY (uid, blocked)
);
CREATE INDEX IF NOT EXISTS blocks_blocked ON blocks(blocked);
CREATE TABLE IF NOT EXISTS reserved_handles (handle TEXT PRIMARY KEY COLLATE NOCASE);
INSERT OR IGNORE INTO reserved_handles (handle) VALUES ('compass'), ('admin'), ('support'), ('help'), ('official'), ('store'), ('marketplace'), ('sxteenways');
