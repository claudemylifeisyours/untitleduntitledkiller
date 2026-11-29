-- 025: the X side of the Social page (bh-social-x, src/feed2.js and src/linkpreview.js). Apply after 024.
-- Reposts and quote posts, bookmarks, polls, @mentions and #hashtags (Trending), threads, a pinned post, editing within
-- 30 minutes (the earlier text is kept here, never shown), link previews (fetched by the server, cached) and view counts.
-- Who may see any of it follows the post it belongs to (src/posts.js: public profile, approved followers, no block either way).
ALTER TABLE posts ADD COLUMN reposts INTEGER NOT NULL DEFAULT 0;     -- reposts rows
ALTER TABLE posts ADD COLUMN quotes INTEGER NOT NULL DEFAULT 0;      -- posts quoting this one
ALTER TABLE posts ADD COLUMN quote_of TEXT;                          -- the post this one quotes (posts.id); it may be gone since
ALTER TABLE posts ADD COLUMN thread_of TEXT;                         -- a thread (your own posts, one after another): its first post's id
ALTER TABLE posts ADD COLUMN thread_n INTEGER;                       -- place in the thread: 0 is the first post
ALTER TABLE posts ADD COLUMN poll TEXT;                              -- JSON { options: [text], ends (ms) }; votes in poll_votes
ALTER TABLE posts ADD COLUMN edited INTEGER;                         -- when the text was last edited (ms); earlier texts in post_edits
ALTER TABLE posts ADD COLUMN link TEXT;                              -- the first https link in the text (its preview: link_previews)
ALTER TABLE posts ADD COLUMN views INTEGER NOT NULL DEFAULT 0;       -- post_views rows (once per viewer per post per UTC day)
ALTER TABLE profiles ADD COLUMN pinned TEXT;                         -- the post pinned to the top of the profile (posts.id)
CREATE INDEX IF NOT EXISTS posts_quote ON posts(quote_of);
CREATE INDEX IF NOT EXISTS posts_thread ON posts(thread_of, thread_n);
-- a repost puts someone's post in your followers' feeds ("<you> reposted"); one per person and post
CREATE TABLE IF NOT EXISTS reposts (post TEXT NOT NULL, uid TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (post, uid));
CREATE INDEX IF NOT EXISTS reposts_uid_at ON reposts(uid, at);
CREATE INDEX IF NOT EXISTS reposts_post_at ON reposts(post, at);
-- bookmarks are private: only their owner ever reads them
CREATE TABLE IF NOT EXISTS bookmarks (uid TEXT NOT NULL, post TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (uid, post));
CREATE INDEX IF NOT EXISTS bookmarks_uid_at ON bookmarks(uid, at);
CREATE INDEX IF NOT EXISTS bookmarks_post ON bookmarks(post);
-- one vote per account and poll; choice is the option's index
CREATE TABLE IF NOT EXISTS poll_votes (post TEXT NOT NULL, uid TEXT NOT NULL, choice INTEGER NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (post, uid));
-- the text a post had before each edit (n = 1 is the original); kept on the server, never sent to apps
CREATE TABLE IF NOT EXISTS post_edits (post TEXT NOT NULL, n INTEGER NOT NULL, text TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (post, n));
-- #hashtags in a post (lower case, without the #); Trending counts the people who used one in the last 24 hours
CREATE TABLE IF NOT EXISTS post_tags (post TEXT NOT NULL, tag TEXT NOT NULL, uid TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (post, tag));
CREATE INDEX IF NOT EXISTS post_tags_tag ON post_tags(tag, at);
CREATE INDEX IF NOT EXISTS post_tags_at ON post_tags(at);
-- @mentions: the people a post names (they get a notification unless a block or a mute is in the way)
CREATE TABLE IF NOT EXISTS post_mentions (post TEXT NOT NULL, uid TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (post, uid));
CREATE INDEX IF NOT EXISTS post_mentions_uid ON post_mentions(uid, at);
-- a view counts once per viewer, post and UTC day; the author's own views don't count
CREATE TABLE IF NOT EXISTS post_views (post TEXT NOT NULL, uid TEXT NOT NULL, day TEXT NOT NULL, PRIMARY KEY (post, uid, day));
-- link previews, fetched by the server (https only, public addresses only, 4 s, 512 KB of HTML), one row per link
CREATE TABLE IF NOT EXISTS link_previews (url TEXT PRIMARY KEY, ok INTEGER NOT NULL, title TEXT, descr TEXT, site TEXT, image TEXT, fetched INTEGER NOT NULL);
