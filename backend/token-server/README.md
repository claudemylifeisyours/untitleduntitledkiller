# Compass token server

A Cloudflare Worker that makes and checks album tokens. Database: D1 (`compass-ledger`). Files: R2 (`compass-files`).

## Test locally
```
npm install
npm test
```

## First deploy
Needs a Cloudflare API token (Workers Scripts, D1 and Workers R2 Storage, all Edit) and the account ID.
```
export CLOUDFLARE_API_TOKEN=...      # or a network secret for api.cloudflare.com
export CLOUDFLARE_ACCOUNT_ID=...
npx wrangler d1 create compass-ledger          # put the database_id it prints into wrangler.toml
npx wrangler r2 bucket create compass-files
npm run db:remote                               # create the tables
npm run key                                     # make the signing key pair
npx wrangler secret put TOKEN_KEY               # paste the PRIVATE key; never commit it
npm run deploy
```
Put the PUBLIC key and the Worker's URL into the app.

## Releases and codes (admin account only)
- `POST /v1/admin/release` `{ id, title, artist, free, size, files }`
- `POST /v1/admin/codes` `{ release, count, batch }` returns the codes once; only their hashes are stored.
- Album files go in R2 under `releases/<id>/<file name>`.

## The Stream: Tips, Communities (migration 036)
Apply `migrations-036-stream-tips.sql` (after 034, and any later number) **before** deploying: `wrangler d1 execute compass-ledger --remote --file migrations-036-stream-tips.sql`.
Tips use the same Stripe keys as the Store (`STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`; no Turnstile). Without them the app says tips are not available yet and nothing else changes.
- Stripe Dashboard: turn on **Connect** (Express accounts, US), and add these events to the existing webhook (`/v1/stripe/webhook`): `checkout.session.completed`, `charge.refunded`, `charge.dispute.created`, `charge.dispute.closed`.
- Money: Stripe's fee is read from the charge and comes out of the gross first; Compass keeps a percentage of the rest (default 15%, or 8% when the artist has an Artist plan or any paid storage plan). Both numbers are set in the admin panel (The Stream > Tips: what Compass keeps). Each tip stores the percentage it was paid under.
- Payouts are Stripe transfers to the artist's Connect account (artist: Earnings > Get paid). They go out when the account is ready and the balance is at least $5. A tip refunded or disputed after it was paid out is netted off the artist's next payout. Partial refunds are not applied: refund a tip in full in Stripe.
- Communities: the chat is an existing public channel of Messages that the owner links by its @username. Paid and supporter-only communities are not built yet; `communities.access`, `price_cents` and `community_members.tier` are kept for them.

## The Stream, part 2 (migration 038)
Apply `migrations-038-ideas.sql` (after 037) **before** deploying: `wrangler d1 execute compass-ledger --remote --file migrations-038-ideas.sql`. Routes: `src/stream2.js` (Regional, Global, CMP Veterans, seasons), `src/communities.js` (genre chats, artist official communities), `src/badges.js`.
- Genre chats: one official community per genre, made by the system on first use from the genre list (admin: The Stream > Genre chats). Joining one never counts against the one-community rule.
- Regional uses only the country (and state where the list has them) a person picks; the admin panel shows counts per region, never who. Global is a plain-text public room with slow mode, mutes, bans and a clear button (The Stream > Global room).
- CMP Veterans: the first 100 verified artist profiles by `profiles.verified_at`; the admin can give or take away a place and pick a song (The Stream > CMP Veterans).
- Seasonal themes: dates and on/off are set in The Stream > Seasonal themes; the apps fall back to the same defaults when the worker is old.
