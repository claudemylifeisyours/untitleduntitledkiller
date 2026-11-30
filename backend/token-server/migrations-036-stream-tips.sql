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
