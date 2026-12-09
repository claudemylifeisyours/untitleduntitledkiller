-- Subscriptions + the six-plan model (owner, 2026-12-09: "plans purchasable on all platforms, applied immediately").
-- Entitlement lives on the Compass account (cloud_users), keyed by account, with each store's receipt attached as the source
-- (Apple requires a sub bought anywhere to work everywhere). docs/plan-subscriptions.md.

-- Extra entitlement fields. plan + limit_bytes + plan_until already exist; these carry the two-pool shape and the sub source.
ALTER TABLE cloud_users ADD COLUMN apm_gb INTEGER;                 -- APM storage GB override (e.g. 300 for a web/Stripe Artist Pro); NULL = the plan default
ALTER TABLE cloud_users ADD COLUMN plan_year INTEGER NOT NULL DEFAULT 0; -- 1 when the active plan is billed yearly (Standard yearly has a lower track cap)
ALTER TABLE cloud_users ADD COLUMN sub_id TEXT;                    -- Stripe subscription id, or the Apple original_transaction_id
ALTER TABLE cloud_users ADD COLUMN sub_source TEXT;               -- 'stripe' | 'apple' (which store the active entitlement came from)
ALTER TABLE cloud_users ADD COLUMN sub_status TEXT;              -- 'active' | 'past_due' | 'canceled' (last known billing state)
ALTER TABLE cloud_users ADD COLUMN stripe_customer TEXT;         -- Stripe customer id (for the Billing Portal and to tie events back)
ALTER TABLE cloud_users ADD COLUMN bonus_until INTEGER;          -- end of a one-time bonus grant (the $9.99 app's 2 free months of Artist Pro)
ALTER TABLE cloud_users ADD COLUMN founder INTEGER NOT NULL DEFAULT 1; -- pre-release accounts (grandfather: 3 months Artist Pro at release; later maybe lifetime). Flip the default to 0 at release.

-- Grandfather every account that already exists (owner, Dec 8, via Gizmo): tag them founder.
UPDATE cloud_users SET founder = 1 WHERE founder IS NULL OR founder = 0;

-- Plan + app sales ledger, separate from the album `sales` table. Tax is recorded on its own, next to price paid (GM, Dec 9):
-- grant entitlement on the PRICE PAID, never the total-including-tax. state/postal let the owner compute back tax by state and month.
CREATE TABLE IF NOT EXISTS plan_orders (
  id            TEXT PRIMARY KEY,         -- plan_<rand>
  uid           TEXT NOT NULL,
  kind          TEXT NOT NULL,            -- 'plan' (subscription) | 'app' (one-time $9.99)
  plan          TEXT,                     -- the plan key granted (standard, artist_pro, ...)
  interval      TEXT,                     -- 'month' | 'year' | 'one_time'
  source        TEXT NOT NULL,            -- 'stripe' | 'apple'
  price_cents   INTEGER NOT NULL DEFAULT 0, -- the plan price paid, WITHOUT tax
  tax_cents     INTEGER NOT NULL DEFAULT 0, -- tax collected (0 until the owner registers)
  currency      TEXT,
  country       TEXT,                     -- billing country (2-letter)
  state         TEXT,                     -- billing state/province (for US back-tax by state)
  postal        TEXT,
  stripe_session TEXT,
  stripe_sub    TEXT,
  stripe_payment TEXT,
  apple_txn     TEXT,                     -- Apple original_transaction_id
  livemode      INTEGER NOT NULL DEFAULT 0,
  created_at    INTEGER NOT NULL,
  note          TEXT
);
-- Non-partial so ON CONFLICT(stripe_session) can target it; SQLite keeps NULLs distinct, so Apple rows (no Stripe session) still coexist.
CREATE UNIQUE INDEX IF NOT EXISTS plan_orders_session ON plan_orders (stripe_session);
CREATE INDEX IF NOT EXISTS plan_orders_uid ON plan_orders (uid);
CREATE INDEX IF NOT EXISTS plan_orders_month ON plan_orders (created_at);
CREATE INDEX IF NOT EXISTS plan_orders_sub ON plan_orders (stripe_sub) WHERE stripe_sub IS NOT NULL;
