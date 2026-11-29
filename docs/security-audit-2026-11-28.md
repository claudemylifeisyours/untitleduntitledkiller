# Security audit — Compass token server (2026-11-28)

Scope: read-only review of our own code. Target: `backend/token-server/src/` (the
Cloudflare Worker), `backend/firestore.rules`, and the client contracts in
`index.html` / `src/mobile.js`. Lens: a modified/untrusted client and a two-account
attacker. Gate: only vulnerabilities an attacker can exploit **right now** against a
real user or the company's dues are listed as findings; defence-in-depth gaps are
listed separately.

## Result

**Confirmed exploitable findings: 0.**
No way was found to mint/forge/replay a token, inflate a copy number, claim another
account's token, fake Pro/purchases, bypass the cloud quota, read or modify another
user's data by id-swapping, reach an authed or admin route without the right identity,
pull a paid/private audio file, read message plaintext from the server, or drive the
SSRF/import sinks to an internal target.

Severity counts: Critical 0 · High 0 · Medium 0 · Low 0.

Everything below the "Worth hardening" heading is a belt-and-suspenders item, not an
exploit.

---

## What was checked and why it holds

The trace below records the reasoning, so a future change that breaks one of these
invariants can be caught.

### 1. Token / numbered-copy minting & verification — solid
- Minting is server-only. `mint()` (`src/index.js:97`) runs inside a D1 batch whose
  `UPDATE releases SET minted = minted + 1 ... WHERE (size IS NULL OR minted < size)`
  plus `INSERT ... WHERE changes() > 0` makes the edition count and the copy row one
  atomic step — two buyers can't get the same last copy, and the copy number `no` is
  read back from the row, never supplied by the client.
- Certificates are Ed25519 signed with the private JWK from `env.TOKEN_KEY`, held only
  on the server (`signer()`/`certFor()`, `src/index.js:85-93`). The public key is
  exposed at `/v1/key` for the client to *verify*; the client never signs. A modified
  client cannot produce a valid `cert`, so a forged/renumbered token fails verification
  everywhere it matters.
- Every creation path funnels through `mint()`: `/v1/claim` (free only, checks
  `listed`), `/v1/redeem` (code, atomic single-use claim), the Stripe webhook
  (`fulfil`), and admin `/v1/admin/grant`. There is no token-transfer endpoint, so
  "claim someone else's token" has no surface. `/v1/tokens/:id/redeem` (opening a sealed
  copy) checks `t.owner !== user.uid` and the state flip is atomic.
- `/v1/redeem` is rate-limited (20/acct/h, 60/IP/h) and codes are stored as SHA-256
  hashes, so cards can't be brute-forced or replayed; a failed mint rolls the code back
  to unused.

### 2. Dues / money bypass — solid
- No endpoint trusts a client-supplied `is_pro`, `verified`, `price`, `size`, `owner`
  or `uid` to grant value. Pro/purchase state is written only by the Stripe webhook.
- Stripe webhook (`src/charts.js:261`) verifies the `Stripe-Signature` header with
  constant-time HMAC-SHA256 over `t.body` and a 300 s tolerance (`stripeSig`,
  `src/charts.js:137`) before trusting anything; `uid`/`release` come from the **verified**
  event's metadata, and `fulfil` is idempotent on `stripe_session`. A client cannot
  manufacture a paid session.
- Checkout (`src/charts.js:248`) sets `unit_amount` from the server's `releases.price`,
  requires a Turnstile pass, and enforces one-copy-per-account before creating the
  session. Desktop buy-tickets are HMAC-signed and bound to `{uid, release, exp}`.
- Cloud quota is enforced server-side and race-safe: `take()` / `countList()` /
  `giveBack()` (`src/cloud.js:177-194`) fold the limit check and the counter update into
  one SQL statement, and multipart uploads hold their declared space until completion,
  re-counting the true object size at `done`. `canUpload()` gates on the server's plan
  record, not a client flag.

### 3. IDOR / cross-user access — solid
- All mutating profile/social routes key on `u.uid` from the verified token, never an id
  from the path/body. `/v1/me/*`, follow/block/mute, bookmarks, reposts, poll votes,
  post edit and pin all scope to the caller (`src/profiles.js`, `src/feed2.js`).
- Read/visibility is centralised in `visible()` / `NOBLOCK` / `SEEN`
  (`src/posts.js:174-214`): a post is returned only when the author has a handle, neither
  side has blocked, and a private author is seen only by approved followers or self. The
  same predicate gates every like/save/play/download/quote path.
- Edit/delete/pin/stats compare `row.uid !== u.uid` (admins additionally allowed on
  delete/stats) and return 404 — not 403 — for posts the caller can't see, so existence
  isn't leaked.
- Cloud and share file keys are regex-bounded with **no slash allowed**
  (`keyOk = /^(?:s:)?[A-Za-z0-9:_.-]{1,120}$/`, `src/cloud.js:15`; `src/share.js:38`), and
  every object path is built as `users/<own-uid>/...`. A share's item keys are validated
  by the same `keyOk` and checked to exist in the sharer's own cloud (`missingKeys`), so
  a crafted share can only reference the owner's files; `..` is a literal key in R2, not a
  traversal.

### 4. Auth — solid
- Firebase verification (`firebaseUser`, `src/index.js:47`) checks `alg === 'RS256'`,
  `aud`/`iss` against the project, `exp`/`iat`, and `sub`, then verifies the signature
  against Google's published JWKs by `kid`. No alg-confusion (key imported as
  RSASSA-PKCS1-v1_5), no unsigned acceptance. Email is taken only when
  `email_verified`, so the admin check can't be spoofed by an unverified address.
- Admin is `isAdmin(u, env)` against `env.ADMIN_EMAILS`. Every module that owns an
  `/v1/*/admin/*` route checks it *first*: `src/index.js:222`, `src/profiles.js:365`,
  `src/artists.js:160`, `src/messages.js:567` (and `msgAdmin` is only reached inside that
  gate), `panel-api.js` is only invoked inside the gated block. Modules dispatched before
  the main auth gate each re-authenticate themselves.

### 5. Paid / private audio exposure — solid
- Originals live under `orig/songs/...` and are never served by a public route
  (`/v1/pub/songs/` matches only `pub/songs/...`). The only way to a private/original
  file is a 30-minute HMAC-signed `songdl` token, and `/v1/pub/songdl/` re-runs
  `visible()` and the `s.dl || row.uid === x.u` check at fetch time, so a link dies the
  moment the post is deleted, blocked, or made private (`src/posts.js:313-323`).
- Share audio/download re-reads the share row on every request, enforcing `disabled`,
  `require_account` (signed, share-bound play pass), and "downloads off" (streams only an
  MP3 copy, never a lossless original) — `src/share.js:208-229`.
- Release files (`/v1/files/...`, `/v1/stream`) require owning a **redeemed** token;
  sealed copies get 409. Served objects carry `Content-Security-Policy: default-src
  'none'; sandbox` and `nosniff`, and `safeType()` forces non-media to octet-stream, so a
  stored HTML/SVG can't execute on the worker origin.

### 6. Message privacy — solid
- The admin Messages page only ever reads **public channel** posts, which are signed (not
  E2E) JSON; `plainPost()` decodes those and nothing else, and every admin channel query
  filters `public = 1` (`src/messages.js:385-411`). Encrypted DM/group ciphertext is never
  decoded server-side. Report payloads contain only what the reporter (who already holds
  the plaintext) chose to submit.

### 7. Injection / SSRF / untrusted input — solid
- Every D1 query uses bound parameters; the only interpolated fragments are fixed column
  and table names from in-code allowlists (`src/cloud.js:193`, `src/feed2.js`, etc.). No
  SQL is built from user input. LIKE searches escape `% _ \` with `ESCAPE '\'`.
- Link previews (`src/linkpreview.js`) are https-only, resolve the host via DoH and
  reject any answer in a private/loopback/link-local/CGNAT/doc/reserved range (v4 and v6,
  including mapped/NAT64/6to4), follow redirects by hand re-checking each hop, cap bytes
  and time, and re-host images. The Untitled importer (`src/untitled.js`) locks the page
  fetch to `untitled.stream`; the cover fetch only follows a URL that came out of a peek
  and blocks IP literals/internal names.
- Server-rendered pages escape interpolated values: the download page escapes the
  version strings (`src/download.js:5`), the buy page escapes titles, and the share page
  escapes `title`/`description`. Versions come from the server's own `latest.json`, not a
  client.

---

## Worth hardening (not exploitable now)

These are defence-in-depth; none is a live exploit against production as configured.

1. **`DEV_AUTH=1` is a total-bypass backdoor if ever set in production.** When on,
   `firebaseUser` accepts `Authorization: Bearer dev:<uid>:<email>` and becomes any user
   or admin (`src/index.js:50`). It's gated on the env var (only the tests set it) and the
   admin panel flags it loudly, but given the blast radius consider refusing it unless the
   request host is a known dev hostname, or compiling it out of the production bundle, so a
   single mis-set secret can't hand out admin.

2. **Signed stream links (`/v1/s/...`) and share play passes carry a `u`/uid but never
   enforce it** (`streamCheck`, `src/index.js:84`; `passCheck`, `src/share.js:52`). This is
   deliberate (an `<audio>` element can't send an auth header) and the links are
   short-lived (6 h) and only minted after an ownership check, but it means a leaked link
   grants anyone read access for up to 6 hours and an admin token-revoke doesn't cut off an
   already-issued release link until it expires. If tighter control is wanted, shorten the
   TTL for release/original links or bind the pass to the holder.

3. **DNS-rebinding window in the preview/import fetch.** `linkpreview.safeFetch` resolves
   and checks the IPs, then calls `fetch()` by hostname, which resolves again; the second
   lookup could differ. It's not exploitable because Cloudflare Workers egress can't reach
   private networks (the code notes this), but if that assumption ever changes, pin the
   fetch to the vetted IP. Same note for `untitled.js publicHttps`, which blocks IP
   literals and a suffix list but doesn't resolve.

4. **CSP on the HTML pages leaves `script-src` open** (`PAGE_HDRS`, `src/index.js:74`)
   because the admin/web pages use inline scripts and CDN loads. Not a finding on its own
   (no injection sink was found into those pages), but a nonce-based policy would turn any
   future templating slip into a non-event.

---

## Verdict on the anti-piracy model

The server, as written, actually delivers what `docs/plan-sourcecontrol-and-piracy.md`
promises. A modified client is "just a skin": it cannot mint or renumber a numbered copy
(Ed25519 signing is server-only and the client can only verify), cannot fake Pro or a
purchase (value is written solely by a Stripe webhook whose signature is verified and
whose metadata, not the client's claims, drives fulfilment), cannot exceed its cloud plan
(quota checks are atomic, server-side D1 statements), and cannot pull paid or private
audio (originals are never publicly addressable, and the short-lived signed links re-check
ownership and visibility on every fetch). Dues-bearing and value-creating actions are all
server-decided and tied to a verified Compass account, which is exactly the design. The
only residual risks are operational rather than code-level — chiefly never setting
`DEV_AUTH` in production and accepting that short-lived signed media links are bearer
tokens for their lifetime.
