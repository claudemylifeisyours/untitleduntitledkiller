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
