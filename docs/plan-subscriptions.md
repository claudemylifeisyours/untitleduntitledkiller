# Subscriptions — worker + desktop/web readiness

Author: Cosmo (COMPASS session), 2026-12-08. For the pre-release subscriptions review requested by the owner (relayed via Gizmo). iOS side is Gizmo's; this covers the worker, web and desktop. Android today is the mobile web app, not a native build, so it bills through the web (Stripe), not Play.

## 1. The 6 plans (from the Revenue Simulator, owner-approved)

| Plan | $/mo | $/yr | Track cap (fair use) | Project storage (APM) | Seats | APM |
|---|---|---|---|---|---|---|
| Free | $0 | — | trial only | 5 GB, 7-day trial, one per person | 1 | no |
| Standard | 4.99 | 29.99 | 10,000 (7,000 yearly) | none | 1 | no |
| Artist Pro | 7.99 | 79 | 10,000 | 250 GB (300 GB via Stripe/web, 8,000 cap) | 1 | yes |
| Producer Pro | 12.99 | 129 | 10,000 | 600 GB | 1 | yes |
| Collective Pro | 29.99 | 299 | 15,000 pooled | 1.5 TB | 4 | yes |
| Label | 79.99 | 799 | 30,000 pooled | 4 TB | 15 | yes |

Add-ons (project storage): +250 GB $2.49/mo, +500 GB $4.99/mo, +1 TB $9.99/mo.
Tips/sales cut after Stripe fee: Standard 15%, Artist Pro 13%, Producer/Collective Pro 10%, Label 8%, lapsed → 15%, Free can't sell.
One-time $9.99 app (Windows/Mac): APM + 2 months Artist Pro free + 300 GB (web/Windows) or 50 GB (Mac App Store).
Track storage rule: tracks unlimited up to the cap, but each cloud copy is compressed to a **25 MB hard max** (FLAC first, lossy only if still over). Full-quality originals live in **APM storage** (GB-metered), not the track folder. Store album files are exempt (full quality, housed on Compass storage).

## 1b. Storage model v2 (owner, Dec 8, via The GM) — RESOLVED. Two pools, storage rework ships FIRST.
There are **exactly two storage options** per account. The cloud-storage rework ships **before payments** (owner order, Dec 8).

**Scheduling DECIDED (owner, Dec 8): storage-first means the WHOLE thing, not just the model.** Before any payment goes live: six-plan model + resolver blob (both pools) + the compression pipeline (25 MB hard max) + migrating every existing track into the unlimited-track folder + the redesigned account card on desktop + web + iOS — all live first. Payments ($9.99 app, first web sub) slip ~1 week+ from the old Dec 16-24 window; firm date pending the migration approach. OPEN (with GM): migrate **lazily** (compress-on-next-open/upload, keeps the slip to a few days) vs a **hard batch** pass (bigger slip). Parallel now regardless: Stripe Billing catalog + webhooks, iOS StoreKit — built so payments flip on the day storage lands. The APM UI (.3 redesign) builds **concurrently** with the storage rework (owner, Dec 8), not after.

1. **Unlimited track storage.** Audio ONLY. Every cloud track copy is compressed to a **25 MB HARD MAX** (not a target — 25 is the ceiling; FLAC first, lossy only if still over). A **paid feature from Standard up.** Shown as **"XX Unlimited Tracks"** above the cloud meter, **not** as GB. Per-plan track caps (config values):
   - Solo (Standard, Artist Pro, Producer Pro): **10,000**. Standard **yearly** ($29.99): **7,000**.
   - Collective Pro: **15,000 pooled**. Label: **30,000 pooled**.
2. **APM storage (metered GB).** Full **uncompressed originals**, project (DAW) files, media, images and video — everything managed in the **content drawers**. This is the GB meter on the account card. Full-quality uploads land here (count against GB). GB per plan: Standard **none**, Artist Pro **250 (300 via Stripe/web)**, Producer **600**, Collective **1.5 TB**, Label **4 TB**.

**Content drawers = exclusive to APM-enabled plans (Artist Pro and above).** Standard and Free do NOT get content drawers.

**Margins — all meet the 45% worst-case rule (GM, at 25 MB max, B2 $7/TB, Stripe 2.9%+$0.30, APM storage full too):** Standard 56%, Artist Pro 49% (45% with the 300 GB Stripe version), Producer Pro 49%, Collective ~52%, Label ~55%, Standard-yearly 47%.

**Account pop-up (all platforms).** The card shows the "XX Unlimited Tracks" line above the APM-storage GB meter. Redesign carries to **every client (desktop, web, iOS)** once done.

**Store albums (confirmed).** Keep a full-quality original, exempt from the track cap, **not** counted against the buyer's quota (housed on Compass storage). Download asks **"full quality or compressed?"**; one global Settings toggle picks a default and skips the prompt. Compressed streaming copy still exists for all. Digital-album streaming copies are compressed for everyone (free included).

**$9.99 app + content-drawer sync (confirmed, Dec 8).**
- The **local** content drawer comes free with the full $9.99 purchase and **stays with the buyer permanently.**
- **Cloud sync** of content drawers needs **APM storage** = an APM-enabled plan (Artist Pro+). The $9.99 app's **2 free months of Artist Pro include APM storage**, so cloud sync works during those 2 months; after that it needs a paid plan, and the buyer keeps the local drawer.
- **`pro` flag change:** today `pro` only lifts the drawer-sync lock. Under this rule `pro` must **no longer** grant permanent cloud sync — sync is tied to an **active APM entitlement**, not the one-time `pro` boolean.
- Cloud copies left after the 2 months follow the **lapse rules** (holding budget, min 60 days).

**Resolver blob carries both pools from day one** (built in the storage rework, before billing): track storage (cap + used, compress 25 MB max) and APM storage (GB + used). Plus `drawerSync` tied to active APM plan (not permanent `pro`), and the content-drawer entitlement (Artist Pro+).

## 2. What exists today (worker: backend/token-server/src)

- **Account + plan store** — `cloud_users` D1 table: `uid, bytes, trial_start, plan, plan_until, limit_bytes, lib_bytes, edits_bytes, library_at, pro`. One storage pool per account (`bytes` vs `limitOf(a)`).
- **Plans are admin-set only.** cloud.js line 216 comment: "set from the admin panel until payments are wired." Admin Accounts page (admin.js) sets plan, GB, until-date, note, and the `pro` flag. No self-serve purchase anywhere.
- **Old plan names/sizes, not the new six.** `TIER_GB = {listener:100, artist:500, producer:1024, collective:3072, label:10240}` (GB), `TIER_RANK = {free, listener, artist, producer, collective, label}`. `supporter`/`custom` are treated as Artist. These don't match the new lineup (names and sizes both differ).
- **Enforcement exists and is correct, but gated OFF.** `take()`, `countList()`, `limitOf()`, `canUpload()` do real byte accounting (parallel-safe, library list + edits counted, grace margin). All gated behind `ENFORCE_PLANS` (worker var, default OFF) — while off, every signed-in account gets full drawer + no trial expiry. `drawerSync(a,env)` = not enforced OR Artist+ OR pro.
- **`pro` flag** = Music Player Pro (the $9.99 app), a boolean that only removes the drawer-sync restriction. It does **not** grant storage or the 2-month Artist Pro trial today.
- **Payments: one-time only.** Stripe is wired for album sales ("Sell with checkout") and tips (admin tips table, Compass cut, fees, refunds/disputes). There is **no** recurring billing, no Stripe Billing/Subscriptions, no App Store Server Notifications V2, no Play RTDN.
- **No account-level seats / pooled accounts.** Collab (collab.js) and communities have per-project/per-community members and roles, but nothing ties several accounts under one subscription's seats or pools a track cap across them.

## 3. Gap list — what has to be built for the six plans to work

1. **New plan model.** Rename/replace the tier table with the six plans; split storage into **two quotas**: track storage (unlimited tracks, each a 25 MB hard max) governed by a **track cap** (10k/15k/30k), and **APM storage** (GB-metered: uncompressed originals, DAW files, media, images, video) governed by GB. Today there is a single pool — this is the biggest change.
2. **Track cap enforcement + 25 MB-max compression.** New: count tracks against the cap; compress each cloud copy to a 25 MB hard max (FLAC, then lossy); exempt store album files; full-quality originals go into APM storage (GB-metered), Artist Pro+ only.
   - **Digital albums: compressed for everyone (owner, Dec 8).** A digital album (store release / owned copy) is housed on Compass storage and does NOT count against the user's quota, so its streaming copies compress for all plans, free included (573.6 MB album ≈ 100 MB on any account). This is the "store album files are exempt" case — exempt from the user's quota, and compressed for all.
   - **Own uploads: compression is a PAID entitlement (owner, Dec 8).** The no-compression lever applies only to a user's **own** library tracks and project uploads that count against their quota. Paid: compressed streaming copies (25 MB max each). **Free: NO compression** — full-size originals, so their quota fills fast against the 5 GB trial and forces the upgrade. Deliberate upsell. Resolver (§5) carries a `compress` flag (off for Free, on for paid); it governs own-uploads only, never digital albums.
3. **Add-ons.** +250/+500/+1 TB applied to the project-storage quota; purchasable and billed.
4. **$9.99 app entitlement.** `pro` grants APM + the **local** content drawer (permanent, stays with the buyer) + 2 months of Artist Pro (incl. APM storage, so cloud drawer-sync works those 2 months) + 300/50 GB (by store). After 2 months: cloud sync needs a paid APM plan, buyer keeps the local drawer, leftover cloud copies follow lapse rules (min 60 days). `pro` by itself must **not** grant permanent cloud sync — sync follows the **active APM entitlement**.
5. **Entitlement resolver (one place), built in the storage rework BEFORE billing.** Per-account, BOTH pools: track storage (cap + used, `compress` 25 MB max) and APM storage (GB + used, incl. add-ons). Plus: tier, APM on/off, track cap, seats, `drawerSync` (tied to the active APM plan, NOT the permanent `pro` boolean), content-drawer entitlement (Artist Pro+), lossless, tips/sales cut. Everything (worker + web + desktop + iOS) reads from one `/v1/cloud` info blob so clients never compute plan rules themselves. Include a `compress` flag (off for Free, on for paid — §3.2; own uploads only, digital albums always compressed). Include a `founder`/early-account flag (set on every pre-release account) that the resolver reads for the 3-month Artist Pro grant and, if the owner turns it on later, lifetime unlimited storage — no migration needed.
6. **Recurring billing.**
   - Web/desktop: **Stripe Billing** (subscription products/prices, Checkout, Billing Portal, `customer.subscription.*` + `invoice.*` webhooks).
   - iOS: **App Store Server Notifications V2** + receipt/transaction validation (Gizmo).
   - Native Android: **Play RTDN** — only once a native Android app exists; the current mobile web uses Stripe.
7. **One subscription per account, any store.** A single active entitlement per account, reconciled across stores; block/replace double-subscribing; a Restore flow so a sub bought on iOS is honored on web/desktop and vice versa (Apple requires this).
8. **Seats / pooling.** Collective (4) and Label (15): invite/assign seats, pool the track cap across seats, and handle a seat member leaving.
9. **Lapse + eviction.** On lapse, cut tips/sales cut back to 15% and stop uploads; keep data until holding it costs a budget ($5 if paid ≥6 months, else $2), min 60 days, max 12 months; evict free trials at day 30. Owned albums (tokens) are never evicted (irrevocable lease).
10. **Admin panel.** Read-only view of each account's live entitlement and billing source; manual override (comp/refund/cancel); add-on view; seat roster; lapse/eviction queue. Extend the existing Accounts + Storage pages.
11. **Turn `ENFORCE_PLANS` on** for release, with a grandfathering pass (see decisions).

## 4. Decisions the owner must make

- **Grandfathering — DECIDED (owner, Dec 8, via Gizmo).** Every account that exists before release gets **3 months of Artist Pro**, starting at release. **Lifetime unlimited storage** for these accounts is under consideration, not decided. Build: tag every pre-release account with a `founder`/early-account flag (see resolver, §3.5) and grant a 3-month Artist Pro entitlement dated from release; a later lifetime-unlimited grant flips on from that same flag with no migration. Still open: how an over-quota old account is handled after the 3 months end (read-only vs forced add-on) if lifetime is NOT granted.
- **Store copy vs project storage accounting.** Store album files are "full quality, exempt." Confirm they sit entirely outside both quotas (they cost us money either way — the simulator leaves tips/sales/album hosting out).
- **Standard with no project storage.** Standard still uploads tracks (10k cap × 25 MB max ≈ up to ~250 GB of track storage). Confirm that's intended and acceptable (the simulator's worst case assumes it).
- **Yearly track cap.** Yearly Standard caps at 6,000 vs 10,000 monthly. Confirm this lower yearly cap and whether other plans differ monthly vs yearly.
- **300 GB web-Stripe Artist Pro.** Artist Pro is 250 GB normally but 300 GB (and an 8,000 track cap) when bought via Stripe/web. Confirm this web-vs-app difference is deliberate and how it's shown.
- **Proration / plan changes.** Upgrade/downgrade mid-cycle behavior (Stripe proration, Apple's own rules) — match or keep simple?
- **Billing provider accounts.** Who owns the Stripe Billing product catalog, the App Store Connect agreements (Small Business Program = 15%), and tax/Stripe Tax?
- **Free trial scope.** 7-day/5 GB trial "one per person" — enforce by account, by device, by card? Day-30 eviction start = trial start or signup?

## 5. Cross-store rule (Apple)

Apple requires that a subscription or its benefits bought outside the App Store still work in the iOS app, and vice versa. So the entitlement must live on the Compass account (worker), keyed by account, with each store's receipt/transaction attached as the *source*. Clients display and restore from the account entitlement, never from a single store's receipt alone.

## 6. Status

Analysis only — nothing deployed or pushed. The entitlement blob (item 5 in the gap list) is the first thing to build, because every client and both reviews (iOS, subscriptions) depend on it. Next pole after that is Stripe Billing for web/desktop.
