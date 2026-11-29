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
