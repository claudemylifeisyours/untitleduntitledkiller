-- Compass token ledger (Cloudflare D1). Only the server writes here.
-- A token is permanent proof that someone owns a copy of an album. The audio can be copied; the token can't.

CREATE TABLE IF NOT EXISTS releases (
  id TEXT PRIMARY KEY,            -- e.g. 'sxteen-ways-movie'
  title TEXT NOT NULL,
  artist TEXT NOT NULL,
  free INTEGER NOT NULL DEFAULT 0, -- 1: anyone signed in can claim it
  size INTEGER,                    -- limited edition: how many tokens can exist (NULL = unlimited)
  minted INTEGER NOT NULL DEFAULT 0,
  files TEXT NOT NULL DEFAULT '[]', -- JSON list of song file names under releases/<id>/ in R2
  cover TEXT,                      -- cover file name in the same folder
  price INTEGER NOT NULL DEFAULT 0, -- US cents
  listed INTEGER NOT NULL DEFAULT 0, -- 1: shown in the Store
  description TEXT,
  created INTEGER NOT NULL,
  updated INTEGER,
  cdkit TEXT                       -- JSON: the CD design's baked panels (see migrations-006)
);

CREATE TABLE IF NOT EXISTS tokens (
  id TEXT PRIMARY KEY,
  release TEXT NOT NULL REFERENCES releases(id),
  owner TEXT NOT NULL,             -- Firebase user id
  no INTEGER,                      -- copy number for limited editions
  origin TEXT NOT NULL,            -- 'free', 'card', 'purchase', 'publish'
  minted INTEGER NOT NULL,
  redeemed INTEGER                 -- 015: when the owner opened (redeemed) this copy, ms; NULL = still sealed (no audio or files yet)
);
CREATE UNIQUE INDEX IF NOT EXISTS tokens_owner_release ON tokens(owner, release);
CREATE INDEX IF NOT EXISTS tokens_release ON tokens(release);

-- append-only history of every token (mint, redeem = the owner opened it, revoke, transfer, loan, return)
CREATE TABLE IF NOT EXISTS events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  token TEXT NOT NULL,
  kind TEXT NOT NULL,
  from_uid TEXT,
  to_uid TEXT,
  at INTEGER NOT NULL,
  detail TEXT
);

-- QR card and wholesale codes. Only a hash is stored; each works once.
CREATE TABLE IF NOT EXISTS codes (
  hash TEXT PRIMARY KEY,
  release TEXT NOT NULL REFERENCES releases(id),
  batch TEXT,
  used_by TEXT,
  used_at INTEGER,
  created INTEGER NOT NULL,
  pack TEXT
);

-- site-wide settings, e.g. the Store front (featured release and banner text)
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);

-- cloud library accounts: storage used, trial start, plan
CREATE TABLE IF NOT EXISTS cloud_users (uid TEXT PRIMARY KEY, bytes INTEGER NOT NULL DEFAULT 0, trial_start INTEGER NOT NULL, plan TEXT NOT NULL DEFAULT 'trial', limit_bytes INTEGER, library_at INTEGER, plan_until INTEGER, plan_note TEXT, lib_bytes INTEGER NOT NULL DEFAULT 0, edits_bytes INTEGER NOT NULL DEFAULT 0, pro INTEGER NOT NULL DEFAULT 0, tester INTEGER NOT NULL DEFAULT 0, apm_ok INTEGER NOT NULL DEFAULT 0, apm_at INTEGER, apm_by TEXT);

CREATE TABLE IF NOT EXISTS client_logs (id INTEGER PRIMARY KEY AUTOINCREMENT, uid TEXT, at INTEGER NOT NULL, app TEXT, what TEXT, detail TEXT);

-- 008
ALTER TABLE releases ADD COLUMN artist_user TEXT;
ALTER TABLE releases ADD COLUMN theme TEXT;

-- 009: profiles, follows, blocks, reserved handles
CREATE TABLE IF NOT EXISTS profiles (
  uid TEXT PRIMARY KEY,                    -- Firebase user id
  handle TEXT COLLATE NOCASE UNIQUE,       -- @name, stored lowercase, NULL until claimed
  name TEXT NOT NULL DEFAULT '',
  bio TEXT NOT NULL DEFAULT '',
  location TEXT NOT NULL DEFAULT '',
  website TEXT NOT NULL DEFAULT '',        -- https only
  instagram TEXT NOT NULL DEFAULT '',      -- handle only (031)
  tiktok TEXT NOT NULL DEFAULT '',         -- handle only (031)
  birth TEXT,                              -- YYYY-MM-DD
  birth_vis TEXT NOT NULL DEFAULT 'me',    -- public, followers, me
  avatar TEXT,                             -- R2 key pub/avatars/<uid>/<random>.webp
  banner TEXT,                             -- R2 key pub/banners/<uid>/<random>.webp
  joined INTEGER NOT NULL,                 -- first sign-in (ms)
  private INTEGER NOT NULL DEFAULT 0,      -- 1: new followers need approval, content hidden from non-followers
  verified INTEGER NOT NULL DEFAULT 0,     -- verified artist seal, set from /admin
  roles TEXT NOT NULL DEFAULT '',          -- comma list: listener, artist, producer, manager
  artist TEXT NOT NULL DEFAULT '',         -- artist name
  skin TEXT,                               -- crystal, dk, chrome, visualizer, nightshift, aluminum, glassred, cadet, classic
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
-- encrypted messages (011, src/messages.js): only ciphertext and wrapped keys are stored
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
-- 014: preview = the att id of an encrypted MP3 preview of this attachment (bh-stream); it expires with it
CREATE TABLE IF NOT EXISTS msg_blobs (key TEXT PRIMARY KEY, chat_id TEXT NOT NULL, uid TEXT NOT NULL, size INTEGER NOT NULL, created INTEGER NOT NULL, expires INTEGER, preview TEXT);
CREATE INDEX IF NOT EXISTS msg_blobs_exp ON msg_blobs(expires);
-- 012: a file already in the sender's cloud, shared in a chat by reference (never expires while the file is there)
CREATE TABLE IF NOT EXISTS msg_refs (id TEXT PRIMARY KEY, chat_id TEXT NOT NULL, uid TEXT NOT NULL, file_key TEXT NOT NULL, name TEXT, size INTEGER NOT NULL, created INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS msg_refs_chat ON msg_refs(chat_id);
CREATE INDEX IF NOT EXISTS msg_blobs_chat ON msg_blobs(chat_id);
-- reports: payload holds only what the reporter's device decrypted and chose to send
CREATE TABLE IF NOT EXISTS msg_reports (id INTEGER PRIMARY KEY AUTOINCREMENT, reporter TEXT NOT NULL, chat_id TEXT, reported_uid TEXT, reason TEXT, payload TEXT NOT NULL, at INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'open');
-- per-user rate limit counters (fixed windows)
CREATE TABLE IF NOT EXISTS msg_rate (k TEXT NOT NULL, win INTEGER NOT NULL, n INTEGER NOT NULL, PRIMARY KEY (k, win));
-- 010 link sharing: a song or a project gets a link (/s/<id>) that plays in any browser. items: JSON [{id, title, key, dur, w?, ext?}], each key a file in the owner's cloud.
CREATE TABLE IF NOT EXISTS shares (
  id TEXT PRIMARY KEY,
  uid TEXT NOT NULL,
  kind TEXT NOT NULL,
  ref TEXT NOT NULL,
  title TEXT NOT NULL DEFAULT '',
  artist TEXT NOT NULL DEFAULT '',
  cover_key TEXT,
  items TEXT NOT NULL DEFAULT '[]',
  allow_download INTEGER NOT NULL DEFAULT 0,
  require_account INTEGER NOT NULL DEFAULT 0,
  disabled INTEGER NOT NULL DEFAULT 0,
  created INTEGER NOT NULL,
  updated INTEGER NOT NULL,
  plays INTEGER NOT NULL DEFAULT 0,
  skin TEXT
);
CREATE UNIQUE INDEX IF NOT EXISTS shares_owner_ref ON shares(uid, kind, ref);
-- 013 folder links: folder = JSON {groups: [{id, title, artist, cover}], icon}; each item in a folder link has g (its project)
ALTER TABLE shares ADD COLUMN folder TEXT;
-- 017 selections: links for some discs or a custom list of a project's songs (several links per project)
ALTER TABLE shares ADD COLUMN sel TEXT;
ALTER TABLE shares ADD COLUMN sel_id TEXT NOT NULL DEFAULT '';
-- 018 project logo on links
ALTER TABLE shares ADD COLUMN logo_key TEXT;
DROP INDEX IF EXISTS shares_owner_ref;
CREATE UNIQUE INDEX IF NOT EXISTS shares_owner_ref ON shares(uid, kind, ref, sel_id);
-- 019 add to library (bh-addlib): the owner lets visitors copy the songs into their own library; share_adds makes each add happen once
ALTER TABLE shares ADD COLUMN allow_add INTEGER NOT NULL DEFAULT 0;
CREATE TABLE IF NOT EXISTS share_adds (k TEXT PRIMARY KEY, uid TEXT NOT NULL, share_id TEXT NOT NULL, at INTEGER NOT NULL, result TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS share_adds_uid ON share_adds(uid);
-- 043 share link permissions: visitors may ask to collaborate (collab_notifs kind 'ask')
ALTER TABLE shares ADD COLUMN allow_collab INTEGER NOT NULL DEFAULT 0;

-- 016 (bh-sec3): tracked multipart uploads (reserved space, cleaned up hourly) and single-use WebSocket tickets
CREATE TABLE IF NOT EXISTS cloud_mpu (upload_id TEXT PRIMARY KEY, uid TEXT NOT NULL, key TEXT NOT NULL, size INTEGER NOT NULL, created INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS cloud_mpu_created ON cloud_mpu (created);
CREATE TABLE IF NOT EXISTS ws_tickets (ticket TEXT PRIMARY KEY, uid TEXT NOT NULL, chat_id TEXT NOT NULL, device TEXT NOT NULL, expires INTEGER NOT NULL);
-- @@020: everything below is migrations-020-charts.sql, unchanged (test/charts.mjs applies that file to the schema above this line).
-- 020 (bh-charts): chart tracking (Billboard via Luminate, docs/plan-charts.md).
-- releases.upc: the album's UPC-A (12 digits) or EAN-13 (13 digits), check digit verified; NULL = none yet.
-- releases.isrcs: JSON {song file name: ISRC} next to releases.files (the song list); each ISRC is 12 characters, uppercase, no dashes.
-- releases.checkout: 1 = sold with paid checkout (Stripe). The Store offers Buy only when this is on, the price is over $0,
--   the release is not free, and the Worker has its Stripe and Turnstile secrets.
ALTER TABLE releases ADD COLUMN upc TEXT;
ALTER TABLE releases ADD COLUMN isrcs TEXT NOT NULL DEFAULT '{}';
ALTER TABLE releases ADD COLUMN checkout INTEGER NOT NULL DEFAULT 0;
-- sales: one row per paid Stripe Checkout Session, made by the webhook; the session id makes it happen once.
-- token: the numbered copy it delivered (mint(), the same path as claims, cards and grants); no: its copy number.
-- amount_cents: the album price paid (before any tax); currency: 'usd'. country, postal: the billing address (required at checkout).
-- livemode: 0 = a Stripe test payment (never counted). refunded_at: refunded or disputed (never counted; the copy stays with the buyer).
-- redeemed_at: when the buyer opened the copy (stamped by POST /v1/tokens/:id/redeem); a sale counts in the week it was opened.
-- note: set when the payment could not deliver a copy or the buyer already owned one (refund due; never counted).
CREATE TABLE IF NOT EXISTS sales (
  id TEXT PRIMARY KEY,
  release TEXT NOT NULL,
  uid TEXT NOT NULL,
  token TEXT,
  no INTEGER,
  amount_cents INTEGER NOT NULL,
  currency TEXT NOT NULL,
  country TEXT,
  postal TEXT,
  stripe_session TEXT NOT NULL,
  stripe_payment TEXT,
  livemode INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  refunded_at INTEGER,
  redeemed_at INTEGER,
  note TEXT
);
CREATE UNIQUE INDEX IF NOT EXISTS sales_session ON sales(stripe_session);
CREATE INDEX IF NOT EXISTS sales_payment ON sales(stripe_payment);
CREATE INDEX IF NOT EXISTS sales_token ON sales(token);
CREATE INDEX IF NOT EXISTS sales_release_created ON sales(release, created_at);
CREATE INDEX IF NOT EXISTS sales_redeemed ON sales(redeemed_at);

-- @@021: migrations-021-artists-panel.sql, unchanged.
-- 021: artist pages, album folders and the admin panel's audit trail.
-- The social profile is the parent; its artist profile is optional (artist_on). An artist page belongs to a profile (profiles.handle); a release links to it with releases.artist_user (008).
-- The artist name (profiles.artist) can change once every 365 days; support can allow one more change (artist_unlock).
ALTER TABLE profiles ADD COLUMN artist_changed INTEGER;              -- when the artist name last changed (ms)
ALTER TABLE profiles ADD COLUMN artist_unlock INTEGER NOT NULL DEFAULT 0; -- 1: support allowed one change before the year is up
ALTER TABLE profiles ADD COLUMN artist_page TEXT;                    -- JSON: tagline, accent, heroPos, featured, top, sections
ALTER TABLE profiles ADD COLUMN artist_hero TEXT;                    -- R2 key pub/artist/<uid>/<random>.webp
ALTER TABLE profiles ADD COLUMN artist_on INTEGER NOT NULL DEFAULT 0;   -- 1: the social profile shows its artist profile (artist page)
ALTER TABLE profiles ADD COLUMN artist_cdbg TEXT;                    -- R2 key of the artist's CD Player background picture (optional)
-- folders for albums in the admin panel (a release sits in one folder, or none)
CREATE TABLE IF NOT EXISTS release_folders (id TEXT PRIMARY KEY, name TEXT NOT NULL, sort INTEGER NOT NULL DEFAULT 0, created INTEGER NOT NULL);
ALTER TABLE releases ADD COLUMN folder TEXT;
-- what admins changed, newest first in the panel
CREATE TABLE IF NOT EXISTS admin_audit (id INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER NOT NULL, uid TEXT, email TEXT, action TEXT NOT NULL, target TEXT, detail TEXT);
CREATE INDEX IF NOT EXISTS admin_audit_at ON admin_audit(at);

-- @@022: migrations-022-posts.sql, unchanged.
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

-- @@023: migrations-023-song-posts.sql, unchanged.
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
-- @@027: migrations-027-calls.sql, unchanged.
-- 027: voice and video calls (bh-calls, src/calls.js). Apply after 026.
-- Only metadata: who called whom, in which chat, when, how long and how it ended. Voice, video and screens go device to
-- device (WebRTC, DTLS-SRTP); the signaling (SDP offers and answers, ICE candidates) is end-to-end encrypted and never stored.
-- status: ringing | active | ended | missed | declined | busy. reason: timeout | cancel (missed), declined | busy,
-- hangup | failed | lost (ended; lost = no heartbeat for 90 s). seen: the last sign of life (ringing: when it started).
-- silent: it rang quietly (the callee muted the chat or the caller).
CREATE TABLE IF NOT EXISTS calls (
  id TEXT PRIMARY KEY,
  chat_id TEXT NOT NULL,
  caller TEXT NOT NULL,
  callee TEXT NOT NULL,
  caller_device TEXT NOT NULL,
  callee_device TEXT,
  video INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL,
  reason TEXT,
  created INTEGER NOT NULL,
  answered INTEGER,
  ended INTEGER,
  seen INTEGER NOT NULL,
  duration INTEGER,
  silent INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS calls_chat ON calls(chat_id, created);
CREATE INDEX IF NOT EXISTS calls_caller ON calls(caller, status);
CREATE INDEX IF NOT EXISTS calls_callee ON calls(callee, status);
-- @@028: migrations-028-msg-bans.sql, unchanged.
-- 028: banning an account from Messages (bh-web-messages, the admin panel's Messages page). Apply after 027.
-- Why a table: a ban is per-account state set by an admin, and none of the existing tables can hold it safely (msg_settings
-- is the person's own and they can change it). A banned account can still read its chats, leave them and delete its own
-- messages, but can't send, start or join chats, upload files or make invite links. Nothing about message content is stored.
CREATE TABLE IF NOT EXISTS msg_bans (uid TEXT PRIMARY KEY, by_uid TEXT, by_email TEXT, reason TEXT, at INTEGER NOT NULL);

-- Send to phone (bh-sendphone): songs the desktop app sent to a phone, waiting to be downloaded (kept 7 days, deleted when the phone confirms).
-- Never counted against cloud storage. send_daily is the per-account daily tally (2 GB/day) and the admin panel's 7-day totals.
CREATE TABLE IF NOT EXISTS send_items (uid TEXT NOT NULL, id TEXT NOT NULL, size INTEGER NOT NULL DEFAULT 0, cover INTEGER NOT NULL DEFAULT 0, to_dev TEXT NOT NULL DEFAULT '', meta TEXT NOT NULL DEFAULT '{}', created INTEGER NOT NULL, ready INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (uid, id));
CREATE TABLE IF NOT EXISTS send_daily (uid TEXT NOT NULL, day TEXT NOT NULL, bytes INTEGER NOT NULL DEFAULT 0, files INTEGER NOT NULL DEFAULT 0, done INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (uid, day));

-- @@033: migrations-033-artist-profile.sql (the UPDATE that copies old data is left out here: a fresh database has none).
ALTER TABLE profiles ADD COLUMN artist_bio TEXT;
ALTER TABLE profiles ADD COLUMN artist_avatar TEXT;      -- R2 key: pub/artist/<uid>/<random>.<ext>, or the same pub/avatars/ key as the social picture until it is changed; '' = no picture
ALTER TABLE profiles ADD COLUMN artist_location TEXT;
ALTER TABLE profiles ADD COLUMN artist_website TEXT;
ALTER TABLE profiles ADD COLUMN artist_instagram TEXT;
ALTER TABLE profiles ADD COLUMN artist_tiktok TEXT;

-- @@034: migrations-034-partners.sql, unchanged.
-- A Partner can put releases in the Music Store without artist verification; each publish is confirmed with a recent sign-in and the account PIN.
-- partner_id (ptn_xxxxxxxx) is made when the admin panel grants the flag and never changes (a revoke keeps the row; a new grant brings the same ID back).
CREATE TABLE IF NOT EXISTS partners (uid TEXT PRIMARY KEY, partner_id TEXT NOT NULL UNIQUE, granted_at INTEGER NOT NULL, granted_by TEXT, revoked_at INTEGER, revoked_by TEXT, note TEXT NOT NULL DEFAULT '');
-- releases: who made it, which partner published it, its family (deluxe/sequel editions share the first edition's id), the vinyl design, a takedown by Compass
ALTER TABLE releases ADD COLUMN owner_uid TEXT;      -- the creator's account; NULL = made in the admin panel (then artist_user's profile owns it)
ALTER TABLE releases ADD COLUMN partner_id TEXT;
ALTER TABLE releases ADD COLUMN family TEXT;         -- id of the first edition of the album
ALTER TABLE releases ADD COLUMN edition TEXT;        -- 'deluxe' | 'sequel' | NULL
ALTER TABLE releases ADD COLUMN vinylkit TEXT;       -- JSON like cdkit: baked vinyl panels under releases/<id>/vinyl/<key>.png
ALTER TABLE releases ADD COLUMN down_at INTEGER;
ALTER TABLE releases ADD COLUMN down_by TEXT;
ALTER TABLE releases ADD COLUMN down_note TEXT;
CREATE INDEX IF NOT EXISTS releases_owner ON releases(owner_uid);
CREATE INDEX IF NOT EXISTS releases_family ON releases(family);
CREATE INDEX IF NOT EXISTS releases_partner ON releases(partner_id);

-- Partner applications (the Music Store for Artists site, /artists): an account on the Artist plan or higher asks; an admin approves or turns it down in the admin panel.
CREATE TABLE IF NOT EXISTS partner_apps (uid TEXT PRIMARY KEY, created INTEGER NOT NULL, note TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'pending', decided_at INTEGER, decided_by TEXT);

-- Group projects (bh-collab, docs/plan-collab.md): collaborators, roles, per-area access, collaborator folders and contributions.
-- Rule number one: a collaborator only sees and changes what the project's owner allows; every route checks it on the server.
-- Apply once (wrangler d1 execute compass-ledger --remote --file migrations-030-collab.sql). schema.sql has the same tables.

-- A project that has been opened for collaboration. id is the server's own id for it; (owner, col_id) is the owner's project in their app.
CREATE TABLE IF NOT EXISTS collab_projects (id TEXT PRIMARY KEY, owner TEXT NOT NULL, col_id TEXT NOT NULL, name TEXT NOT NULL DEFAULT '', artist TEXT NOT NULL DEFAULT '', created INTEGER NOT NULL, updated INTEGER NOT NULL, kind TEXT NOT NULL DEFAULT 'project', parent TEXT, pk_at INTEGER, UNIQUE (owner, col_id));
CREATE INDEX IF NOT EXISTS collab_projects_owner ON collab_projects(owner);
CREATE INDEX IF NOT EXISTS collab_projects_parent ON collab_projects(parent);

-- Who is in a project. levels: JSON { area: hidden|view|export|contribute }. scope_item: NULL = the areas apply to the whole project;
-- an item id (a song) = the grant covers that one item and nothing else (open verses use this). state: active | left | removed.
CREATE TABLE IF NOT EXISTS collab_members (project TEXT NOT NULL, uid TEXT NOT NULL, role TEXT NOT NULL DEFAULT 'collaborator', levels TEXT NOT NULL DEFAULT '{}', scope_item TEXT, scope_kind TEXT, state TEXT NOT NULL DEFAULT 'active', joined INTEGER NOT NULL, ended INTEGER, PRIMARY KEY (project, uid));
CREATE INDEX IF NOT EXISTS collab_members_uid ON collab_members(uid, state);

-- Invites. kind: link (anyone with the code; only its hash is kept) or social (sent to one person, to_uid). state: open | accepted | declined | revoked.
CREATE TABLE IF NOT EXISTS collab_invites (id TEXT PRIMARY KEY, project TEXT NOT NULL, kind TEXT NOT NULL, hash TEXT, to_uid TEXT, role TEXT NOT NULL, levels TEXT NOT NULL DEFAULT '{}', scope_item TEXT, scope_kind TEXT, created_by TEXT NOT NULL, created INTEGER NOT NULL, expires INTEGER, max_uses INTEGER, uses INTEGER NOT NULL DEFAULT 0, state TEXT NOT NULL DEFAULT 'open', accepted_by TEXT);
CREATE UNIQUE INDEX IF NOT EXISTS collab_invites_hash ON collab_invites(hash);
CREATE INDEX IF NOT EXISTS collab_invites_project ON collab_invites(project);
CREATE INDEX IF NOT EXISTS collab_invites_to ON collab_invites(to_uid, state);

-- The owner's files a collaborator may fetch: key (a file in the owner's cloud) -> its area (and item). Written when the owner publishes an area.
CREATE TABLE IF NOT EXISTS collab_files (project TEXT NOT NULL, key TEXT NOT NULL, area TEXT NOT NULL, item TEXT, name TEXT, size INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (project, key, area));

-- Collaborator folders: made by the owner (it asks who it is for). locked = the collaborator is locked out of it (it stays, read-only for the owner).
CREATE TABLE IF NOT EXISTS collab_folders (id TEXT PRIMARY KEY, project TEXT NOT NULL, area TEXT NOT NULL, name TEXT NOT NULL, member TEXT NOT NULL, item TEXT, locked INTEGER NOT NULL DEFAULT 0, created INTEGER NOT NULL, created_by TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS collab_folders_project ON collab_folders(project);

-- Contributions: always a new version (a branch), never an overwrite. source: folder (a collaborator folder) or openverse (a return from a separate
-- recipient project, src_project); item = what in the owner's project it is about; offset_s / marker = where it goes in the song.
-- status: draft | pending | partial | committed | kept | declined. files: JSON [{n,name,size,type,part,up}], payload: tracklist / lyrics changes, history: JSON list of decisions.
CREATE TABLE IF NOT EXISTS collab_contribs (id TEXT PRIMARY KEY, project TEXT NOT NULL, member TEXT NOT NULL, role TEXT NOT NULL DEFAULT '', area TEXT NOT NULL, folder TEXT, source TEXT NOT NULL DEFAULT 'folder', src_project TEXT, item TEXT, what TEXT NOT NULL DEFAULT '', why TEXT NOT NULL DEFAULT '', for_what TEXT NOT NULL DEFAULT '', offset_s REAL, marker TEXT, payload TEXT NOT NULL DEFAULT '{}', files TEXT NOT NULL DEFAULT '[]', bytes INTEGER NOT NULL DEFAULT 0, status TEXT NOT NULL DEFAULT 'draft', parts_done TEXT NOT NULL DEFAULT '[]', history TEXT NOT NULL DEFAULT '[]', created INTEGER NOT NULL, submitted INTEGER, decided INTEGER);
CREATE INDEX IF NOT EXISTS collab_contribs_project ON collab_contribs(project, status);
CREATE INDEX IF NOT EXISTS collab_contribs_member ON collab_contribs(member);

-- Copies of a removed collaborator's own contributions ("send them a copy"), waiting for their app to put them in their Content Drawer.
CREATE TABLE IF NOT EXISTS collab_copies (id TEXT PRIMARY KEY, uid TEXT NOT NULL, project TEXT NOT NULL, project_name TEXT NOT NULL DEFAULT '', files TEXT NOT NULL DEFAULT '[]', created INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS collab_copies_uid ON collab_copies(uid);

-- Notifications for Notifications > Projects (invites, joins, contributions, decisions, removals).
CREATE TABLE IF NOT EXISTS collab_notifs (id INTEGER PRIMARY KEY AUTOINCREMENT, uid TEXT NOT NULL, project TEXT, kind TEXT NOT NULL, ref TEXT, text TEXT NOT NULL DEFAULT '', at INTEGER NOT NULL, read INTEGER NOT NULL DEFAULT 0);
CREATE INDEX IF NOT EXISTS collab_notifs_uid ON collab_notifs(uid, at);

-- 035: Activity status on Social profiles (src/presence.js). Apply after 034. Not applied automatically.
-- One row per person who has reported activity or turned it off. The app sends what the person is doing only when it changes, plus a
-- heartbeat about every 60 seconds; a report older than 2 minutes counts as gone, and the profile then shows "Active 5m ago" from `at`.
-- A hidden project's name and a hidden project's song are never sent by the app and never stored here. When `hidden` or `admin_hidden`
-- is set nothing is stored and nothing is shown. Expired rows lose their project, song and artist at the hourly cleanup.
CREATE TABLE IF NOT EXISTS presence (
  uid TEXT PRIMARY KEY,
  hidden INTEGER NOT NULL DEFAULT 0,          -- the person switched activity off (Settings > Privacy, or their own profile)
  admin_hidden INTEGER NOT NULL DEFAULT 0,    -- an admin forced it off (admin panel > Activity); the person cannot switch it back on
  at INTEGER NOT NULL DEFAULT 0,              -- server time of the last report (ms); 0 = none
  live INTEGER NOT NULL DEFAULT 0,            -- 1 = in the app at `at`; 0 = they closed it (bye)
  dev TEXT NOT NULL DEFAULT '',               -- desktop | web: the device that reported last
  kind TEXT NOT NULL DEFAULT 'online',        -- online | library | cdplayer | launcher | social | store | creator | editing | drawer
  playing INTEGER NOT NULL DEFAULT 0,
  project TEXT NOT NULL DEFAULT '',           -- only a project the person allows ("Show this project in my activity")
  song TEXT NOT NULL DEFAULT '',              -- only from a Store or library album, or an allowed project
  artist TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS presence_at ON presence(at);
-- @@036: migrations-036-stream-tips.sql, unchanged.
-- 036: The Stream (replaces the Social tab) and Tips. Apply after 034 (and any later numbers). Not applied automatically.
-- Compass Picks: posts an admin picked, with a short note.
CREATE TABLE IF NOT EXISTS stream_picks (post TEXT PRIMARY KEY, note TEXT NOT NULL DEFAULT '', at INTEGER NOT NULL, by TEXT);
CREATE INDEX IF NOT EXISTS stream_picks_at ON stream_picks(at);
-- Timed comments: a comment that sits at a moment (at_ms) of a song post's waveform. removed = 1: taken down by an admin.
CREATE TABLE IF NOT EXISTS post_tcomments (id TEXT PRIMARY KEY, post TEXT NOT NULL, uid TEXT NOT NULL, at_ms INTEGER NOT NULL, text TEXT NOT NULL, created INTEGER NOT NULL, removed INTEGER NOT NULL DEFAULT 0);
CREATE INDEX IF NOT EXISTS post_tcomments_post ON post_tcomments(post, at_ms);
CREATE INDEX IF NOT EXISTS post_tcomments_created ON post_tcomments(created);
-- Hashtags an admin took out of Trending.
CREATE TABLE IF NOT EXISTS stream_hidden_tags (tag TEXT PRIMARY KEY, at INTEGER NOT NULL, by TEXT);
-- Tips. tips_on: the artist accepts tips; tips_paused: an admin paused tips for this account.
ALTER TABLE profiles ADD COLUMN tips_on INTEGER NOT NULL DEFAULT 1;
ALTER TABLE profiles ADD COLUMN tips_paused INTEGER NOT NULL DEFAULT 0;
-- An artist's Stripe Connect Express account (their payout destination).
CREATE TABLE IF NOT EXISTS tip_accounts (uid TEXT PRIMARY KEY, stripe_account TEXT NOT NULL UNIQUE, details_submitted INTEGER NOT NULL DEFAULT 0, charges_enabled INTEGER NOT NULL DEFAULT 0, payouts_enabled INTEGER NOT NULL DEFAULT 0, created INTEGER NOT NULL, updated INTEGER NOT NULL);
-- The ledger: one row per paid tip. All amounts are US cents. stripe_fee comes out of gross first (fee_estimated = 1 when Stripe's figure was not available);
-- cut = cut_pct of (gross - stripe_fee); net = gross - stripe_fee - cut is what the artist is owed. status: paid | refunded | disputed.
-- payout: the payout that sent net (NULL = still held); debt_payout: the payout that took a refunded or disputed, already sent, tip's net back.
CREATE TABLE IF NOT EXISTS tips (id TEXT PRIMARY KEY, artist TEXT NOT NULL, tipper TEXT NOT NULL, post TEXT, message TEXT NOT NULL DEFAULT '', gross INTEGER NOT NULL, stripe_fee INTEGER NOT NULL, fee_estimated INTEGER NOT NULL DEFAULT 0,
  cut_pct REAL NOT NULL, cut INTEGER NOT NULL, net INTEGER NOT NULL, currency TEXT NOT NULL DEFAULT 'usd', status TEXT NOT NULL DEFAULT 'paid', stripe_session TEXT NOT NULL UNIQUE, stripe_payment TEXT, livemode INTEGER NOT NULL DEFAULT 0,
  created INTEGER NOT NULL, refunded_at INTEGER, payout TEXT, debt_payout TEXT);
CREATE INDEX IF NOT EXISTS tips_artist ON tips(artist, created);
CREATE INDEX IF NOT EXISTS tips_tipper ON tips(tipper, created);
CREATE INDEX IF NOT EXISTS tips_payment ON tips(stripe_payment);
-- Payouts: one Stripe transfer to an artist's Connect account. status: sending | sent | failed.
CREATE TABLE IF NOT EXISTS tip_payouts (id TEXT PRIMARY KEY, artist TEXT NOT NULL, amount INTEGER NOT NULL, stripe_transfer TEXT, status TEXT NOT NULL, error TEXT, created INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS tip_payouts_artist ON tip_payouts(artist, created);
-- Settings (table settings, key/value): tip_cut_free (default 15) and tip_cut_paid (default 8), in percent.
-- Communities: public groups around an artist, a genre or a scene. Their posts are normal posts with posts.community set; their chat is one of the public channels of Messages (communities.channel = its @handle).
-- access / price_cents / community_members.tier are kept for paid and supporter-only communities later; today every community is access = 'public'.
CREATE TABLE IF NOT EXISTS communities (id TEXT PRIMARY KEY, slug TEXT NOT NULL UNIQUE COLLATE NOCASE, name TEXT NOT NULL, about TEXT NOT NULL DEFAULT '', rules TEXT NOT NULL DEFAULT '', tag TEXT, avatar TEXT, banner TEXT, owner TEXT NOT NULL,
  official INTEGER NOT NULL DEFAULT 0, access TEXT NOT NULL DEFAULT 'public', price_cents INTEGER, channel TEXT, pinned TEXT NOT NULL DEFAULT '[]', members INTEGER NOT NULL DEFAULT 0, created INTEGER NOT NULL, removed INTEGER NOT NULL DEFAULT 0, removed_by TEXT, removed_note TEXT);
CREATE INDEX IF NOT EXISTS communities_members ON communities(removed, members);
CREATE INDEX IF NOT EXISTS communities_owner ON communities(owner);
CREATE TABLE IF NOT EXISTS community_members (community TEXT NOT NULL, uid TEXT NOT NULL, role TEXT NOT NULL DEFAULT 'member', tier TEXT, at INTEGER NOT NULL, banned INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (community, uid));
CREATE INDEX IF NOT EXISTS community_members_uid ON community_members(uid, banned);
ALTER TABLE posts ADD COLUMN community TEXT;
CREATE INDEX IF NOT EXISTS posts_community ON posts(community, created);
-- One community at a time, ranks. community_members.rank: a custom rank the owner or a moderator gave ("Producer", "OG"); NULL = the role (Owner, Moderator, Member).
ALTER TABLE community_members ADD COLUMN rank TEXT;

-- Wholesale code packs (037, src/packs.js): a batch of codes for one release, held by the artist or by a vendor they sold it to
CREATE TABLE IF NOT EXISTS code_packs (
  id TEXT PRIMARY KEY,
  release TEXT NOT NULL,
  owner_uid TEXT NOT NULL,
  made_by TEXT NOT NULL,
  qty INTEGER NOT NULL,
  batch TEXT,
  note TEXT,
  created INTEGER NOT NULL,
  voided_at INTEGER,
  voided_by TEXT,
  void_note TEXT
);
CREATE INDEX IF NOT EXISTS idx_code_packs_owner ON code_packs(owner_uid);
CREATE INDEX IF NOT EXISTS idx_code_packs_made ON code_packs(made_by);
CREATE INDEX IF NOT EXISTS idx_codes_pack ON codes(pack);

-- @@038: migrations-038-ideas.sql, unchanged.
-- Genre chats are communities made by the system (owner 'system'). kind 'genre' ones don't count against the one-community rule.
ALTER TABLE communities ADD COLUMN kind TEXT NOT NULL DEFAULT 'community';
ALTER TABLE communities ADD COLUMN genre TEXT;
CREATE INDEX IF NOT EXISTS communities_kind ON communities(kind, removed);
-- The region a person picks in settings (country and, optionally, state or province). Never anything more precise.
ALTER TABLE profiles ADD COLUMN region_country TEXT;
ALTER TABLE profiles ADD COLUMN region_state TEXT;
CREATE INDEX IF NOT EXISTS profiles_region ON profiles(region_country, region_state);
-- When an artist was verified (ms): CMP Veterans are the first 100 by this date.
ALTER TABLE profiles ADD COLUMN verified_at INTEGER;
UPDATE profiles SET verified_at = COALESCE(updated, joined) WHERE verified = 1 AND verified_at IS NULL;
-- The Global room of The Stream: one worldwide room. removed = 1: taken down by the author or an admin.
CREATE TABLE IF NOT EXISTS global_msgs (id TEXT PRIMARY KEY, uid TEXT NOT NULL, text TEXT NOT NULL, created INTEGER NOT NULL, removed INTEGER NOT NULL DEFAULT 0);
CREATE INDEX IF NOT EXISTS global_msgs_created ON global_msgs(removed, created);
-- Muted (until a time) or banned (kind = ban, no end) from the Global room.
CREATE TABLE IF NOT EXISTS global_mutes (uid TEXT PRIMARY KEY, kind TEXT NOT NULL DEFAULT 'mute', until INTEGER, note TEXT NOT NULL DEFAULT '', by TEXT, at INTEGER NOT NULL);
-- CMP Veterans: n = the place (1 to 100), post = the song post on the official CMP Veterans playlist, song_by = artist or admin (an admin's pick stays until an admin clears it).
CREATE TABLE IF NOT EXISTS veterans (uid TEXT PRIMARY KEY, n INTEGER NOT NULL, at INTEGER NOT NULL, post TEXT, song_by TEXT, removed INTEGER NOT NULL DEFAULT 0, by TEXT);
CREATE INDEX IF NOT EXISTS veterans_n ON veterans(removed, n);
-- Settings (table settings): genres (JSON list of names), seasons (JSON overrides), global_on, global_slow (seconds), regional_on.

-- Replacing songs after release: song versions (migration 041).
CREATE TABLE IF NOT EXISTS song_versions (id TEXT PRIMARY KEY, release TEXT NOT NULL, song TEXT NOT NULL, file TEXT NOT NULL, n INTEGER NOT NULL, at INTEGER NOT NULL, note TEXT NOT NULL DEFAULT '', keep_older INTEGER NOT NULL DEFAULT 1, size INTEGER, by TEXT, down_at INTEGER, down_by TEXT, down_note TEXT);
CREATE INDEX IF NOT EXISTS song_versions_song ON song_versions(release, song, n);
CREATE TABLE IF NOT EXISTS song_version_user (uid TEXT NOT NULL, release TEXT NOT NULL, song TEXT NOT NULL, pick TEXT, seen_n INTEGER NOT NULL DEFAULT 0, notified_n INTEGER NOT NULL DEFAULT 0, at INTEGER, PRIMARY KEY (uid, release, song));
ALTER TABLE releases ADD COLUMN keep_older INTEGER NOT NULL DEFAULT 1;

-- Hiding and removing digital albums: lib_state and lib_events (migration 042).
CREATE TABLE IF NOT EXISTS lib_state (uid TEXT NOT NULL, release TEXT NOT NULL, state TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (uid, release));
CREATE TABLE IF NOT EXISTS lib_events (id INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER NOT NULL, uid TEXT NOT NULL, email TEXT, release TEXT NOT NULL, token TEXT, action TEXT NOT NULL, reason TEXT, note TEXT, plays INTEGER, listen_secs INTEGER, songs_played INTEGER, songs INTEGER, first_play INTEGER, last_play INTEGER, days_owned INTEGER, device TEXT);
CREATE INDEX IF NOT EXISTS lib_events_release ON lib_events(release, at);
CREATE INDEX IF NOT EXISTS lib_events_at ON lib_events(at);

-- Release date and song titles (migration 044).
ALTER TABLE releases ADD COLUMN released TEXT;
ALTER TABLE releases ADD COLUMN titles TEXT NOT NULL DEFAULT '{}';

-- Share modes: project copies and live albums (migration 045).
ALTER TABLE shares ADD COLUMN mode TEXT NOT NULL DEFAULT '';
UPDATE shares SET mode = CASE WHEN allow_add = 1 THEN 'project' ELSE 'live' END WHERE kind = 'project';
DROP INDEX IF EXISTS shares_owner_ref;
CREATE UNIQUE INDEX IF NOT EXISTS shares_owner_ref ON shares(uid, kind, ref, sel_id, mode);
CREATE TABLE IF NOT EXISTS share_follows (id TEXT PRIMARY KEY, uid TEXT NOT NULL, share_id TEXT NOT NULL, owner TEXT NOT NULL, at INTEGER NOT NULL, snap TEXT, snap_at INTEGER NOT NULL DEFAULT 0, off_at INTEGER);
CREATE UNIQUE INDEX IF NOT EXISTS share_follows_one ON share_follows(uid, share_id);
CREATE INDEX IF NOT EXISTS share_follows_share ON share_follows(share_id);

-- Local album links (migration 047).
ALTER TABLE shares ADD COLUMN album INTEGER NOT NULL DEFAULT 0;

-- @@046: migrations-046-collab-friends.sql, unchanged.
-- 046 Collaboration & Friends (C1-C8, Dec 2026 launch spec). Apply once before deploying the Worker
-- (wrangler d1 execute compass-ledger --remote --file migrations-046-collab-friends.sql). schema.sql has the same.
-- C3: a post can carry a short video update (JSON {key, type, size, duration, title}); pub/videos/<uid>/<random>.<ext> in R2.
ALTER TABLE posts ADD COLUMN video TEXT;
-- P1: how a project was shared with a person: 'live' (one shared project, edits show on both ends) or 'copy' (they add their own copy
-- to their library with Add Version to Library, C5). The invite carries it; accepting puts it on the member row.
ALTER TABLE collab_invites ADD COLUMN mode TEXT NOT NULL DEFAULT 'live';
ALTER TABLE collab_members ADD COLUMN mode TEXT NOT NULL DEFAULT 'live';
-- C5: the versions an owner sent of a project: n counts up (v1, v2, ...), tag is v<n>_<label> (v1_base, v2_drums), note is the changelog line.
CREATE TABLE IF NOT EXISTS collab_versions (id TEXT PRIMARY KEY, project TEXT NOT NULL, n INTEGER NOT NULL, tag TEXT NOT NULL, note TEXT NOT NULL DEFAULT '', by_uid TEXT NOT NULL, at INTEGER NOT NULL, UNIQUE (project, n));
-- C5: who added which version to their own library (the owner sees it; the copy itself lives on the collaborator's computer)
CREATE TABLE IF NOT EXISTS collab_adds (project TEXT NOT NULL, version TEXT NOT NULL, uid TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (project, version, uid));
-- C7: group chat storage ("Store in My Cloud Vault"). mode: owner (one member's plan backs the pool up to cap) | pool (members pledge
-- capacity; cap = the sum) | split (billing: waits on payments, refused for now). A vault file (vault = 1) is kept until the vault is
-- turned off (then it lasts the usual week). alerted: the highest soft alert already reached (0, 80, 90).
ALTER TABLE msg_blobs ADD COLUMN vault INTEGER NOT NULL DEFAULT 0;
CREATE TABLE IF NOT EXISTS chat_vaults (chat_id TEXT PRIMARY KEY, mode TEXT NOT NULL, sponsor TEXT, cap INTEGER NOT NULL DEFAULT 0, alerted INTEGER NOT NULL DEFAULT 0, by_uid TEXT NOT NULL, updated INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS chat_vault_pledges (chat_id TEXT NOT NULL, uid TEXT NOT NULL, bytes INTEGER NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (chat_id, uid));
