# Subscriptions — worker + desktop/web readiness

Author: Cosmo (COMPASS session), 2026-12-08. For the pre-release subscriptions review requested by the owner (relayed via Gizmo). iOS side is Gizmo's; this covers the worker, web and desktop. Android today is the mobile web app, not a native build, so it bills through the web (Stripe), not Play.

## 1. The 6 plans (from the Revenue Simulator, owner-approved)

| Plan | $/mo | $/yr | Track cap (fair use) | Project storage (APM) | Seats | APM |
|---|---|---|---|---|---|---|
| Free | $0 | — | trial only | 5 GB, 7-day trial, one per person | 1 | no |
| Standard | 4.99 | 29.99 | 10,000 (6,000 yearly) | none | 1 | no |
| Artist Pro | 7.99 | 79 | 10,000 | 250 GB (300 GB via Stripe/web, 8,000 cap) | 1 | yes |
| Producer Pro | 12.99 | 129 | 10,000 | 600 GB | 1 | yes |
| Collective Pro | 29.99 | 299 | 15,000 pooled | 1.5 TB | 4 | yes |
| Label | 79.99 | 799 | 30,000 pooled | 4 TB | 15 | yes |

Add-ons (project storage): +250 GB $2.49/mo, +500 GB $4.99/mo, +1 TB $9.99/mo.
Tips/sales cut after Stripe fee: Standard 15%, Artist Pro 13%, Producer/Collective Pro 10%, Label 8%, lapsed → 15%, Free can't sell.
One-time $9.99 app (Windows/Mac): APM + 2 months Artist Pro free + 300 GB (web/Windows) or 50 GB (Mac App Store).
Track storage rule: tracks unlimited up to the cap, but each cloud copy is compressed to ≤30 MB (FLAC first, lossy only if still over). Pro plans may upload full-quality originals into project storage. Store album files are exempt (full quality).

## 1b. Storage model v2 (owner, Dec 8) — the two pools, concretely
Supersedes the sizes above where they differ; raise the conflicts (below) with The GM. Two separate pools per account:

1. **Unlimited track folder (track storage).** All uploaded tracks AND track versions that are **not managed within an APM project** — i.e. only available **undesignated or within a tracklist** — are compressed to **~25 MB (40 MB hard max)** and moved here. Cap **~10,000 tracks** (× 40 MB ≈ 400 GB ceiling). This pool is **not shown as GB**; it shows as **"XX Unlimited Tracks"** above the cloud-storage indicator.
2. **Project cloud storage (limited, GB).** All **Projects' DAW projects — Projects, NOT tracklist projects** — are moved here. This is the GB-metered pool (the account card's "Storage / 300 GB" meter). APM-managed project files and their versions live here, not in the track folder.

**Account pop-up (all platforms).** The account/storage card gets the "XX Unlimited Tracks" line above the GB meter, plus the project-storage meter. The redesigned card must carry over to **every client (desktop, web, iOS)** once done (owner, Dec 8).

**Compression number change:** target **25 MB**, max **40 MB** (was 30 MB). Update everywhere the 30 MB figure appears once confirmed.

**Scheduling (owner, Dec 8):** subscriptions + plan rework happen **in/around 0.8**. NOTE the overlap — the ladder had payments in 0.4; confirm whether payments land in 0.4 and the full plan/storage rework in 0.8, or both move to 0.8. For The GM.

**GM read (Dec 8), pending owner confirmation:**
- Margins: at 40 MB max × 10k tracks (250→400 GB, ~$1.75–2.80/mo B2), worst-case margins drop below the 45% rule on solo plans — Standard 35%, Artist Pro 36%, Producer Pro 41%, Collective 47%, Label 51%. 45% holds on solo plans only at ~8,000 tracks, OR at 10k if worst case is defined by the 25 MB average (then ~56% Standard).
- (1) v2 supersedes "free no compression": the unlimited track folder is a **paid feature (Standard+)**. Free = no permanent cloud, just the 7-day/5 GB trial; free users' own uploads stay full-size on-device.
- (2) The line: **audio → track folder; DAW files → project storage.** A "Project" = anything with APM-managed DAW files (sessions, stems, presets, kits); its versions live in project storage. A tracklist = audio only → track folder. DAW files attached to a track in a tracklist still count against project storage; the audio version stays in the track folder. Standard has no project storage = no cloud DAW projects.
- (3) Keep per-plan caps (don't flat-10k them); flat number is marketing only. Solo plans 8,000 (holds 45% at max) or 10,000 (if worst case = 25 MB avg); Collective 15k pooled, Label 30k pooled.
- (4) Don't delay minimal payments to 0.8 — launch minimal web subs + $9.99 app in 0.4 for cash flow; build the resolver blob with BOTH pools from day one (track cap + used, project GB + used, compress 25/max 40) so 0.8 changes enforcement only, not billing.
- (5) GB numbers unchanged: project GB is the only metered number (Standard none, Artist 250/300, Producer 600, Collective 1.5 TB, Label 4 TB).
- Store album keeps a full-quality original exempt from the cap (GM recommends yes).

**CONFIRMED by owner (via The GM, Dec 8):**
1. **Free gets NO unlimited track folder.** It's a paid feature, Standard and up. Free = the 7-day/5 GB trial only (no permanent cloud), compressed like everything else; free users' own uploads stay full-size on-device.
2. **The line:** audio → track folder, DAW files → project storage. **Exception:** if the user uploads a song and chooses **full quality**, that's exclusive to accounts with APM project storage and the full-quality file goes into **project storage** (counts against the GB meter).
3. **"Solo plans" = single-seat: Standard, Artist Pro, Producer Pro.** Collective Pro + Label are the team plans (pooled caps). Keep per-plan caps (not a flat 10k). Solo-plan cap is **8,000 vs 10,000 — owner still deciding; keep it a config value** until GM relays.
5. **Store albums keep a full-quality original**, exempt from the compression cap and **not counted against the buyer's quota**. On download the app asks **"full quality or compressed?"**; a global Settings option picks one for all Store releases and skips the prompt. (Compressed streaming copy still exists for all.)

**STILL OPEN (owner deciding, GM to relay):**
- Solo-plan track cap: **8,000** (≥45% margin at the 40 MB max) vs **10,000** (worst case defined by the 25 MB average). Config value meanwhile.
- Payments timing: minimal payments in **0.4** (GM's rec, for cash flow) vs all in **0.8**. Meanwhile build the **resolver blob with BOTH pools** (track cap + used, project GB + used, compress target 25 MB / hard max 40 MB) so 0.8 changes enforcement only, not billing.

## 2. What exists today (worker: backend/token-server/src)

- **Account + plan store** — `cloud_users` D1 table: `uid, bytes, trial_start, plan, plan_until, limit_bytes, lib_bytes, edits_bytes, library_at, pro`. One storage pool per account (`bytes` vs `limitOf(a)`).
- **Plans are admin-set only.** cloud.js line 216 comment: "set from the admin panel until payments are wired." Admin Accounts page (admin.js) sets plan, GB, until-date, note, and the `pro` flag. No self-serve purchase anywhere.
- **Old plan names/sizes, not the new six.** `TIER_GB = {listener:100, artist:500, producer:1024, collective:3072, label:10240}` (GB), `TIER_RANK = {free, listener, artist, producer, collective, label}`. `supporter`/`custom` are treated as Artist. These don't match the new lineup (names and sizes both differ).
- **Enforcement exists and is correct, but gated OFF.** `take()`, `countList()`, `limitOf()`, `canUpload()` do real byte accounting (parallel-safe, library list + edits counted, grace margin). All gated behind `ENFORCE_PLANS` (worker var, default OFF) — while off, every signed-in account gets full drawer + no trial expiry. `drawerSync(a,env)` = not enforced OR Artist+ OR pro.
- **`pro` flag** = Music Player Pro (the $9.99 app), a boolean that only removes the drawer-sync restriction. It does **not** grant storage or the 2-month Artist Pro trial today.
- **Payments: one-time only.** Stripe is wired for album sales ("Sell with checkout") and tips (admin tips table, Compass cut, fees, refunds/disputes). There is **no** recurring billing, no Stripe Billing/Subscriptions, no App Store Server Notifications V2, no Play RTDN.
- **No account-level seats / pooled accounts.** Collab (collab.js) and communities have per-project/per-community members and roles, but nothing ties several accounts under one subscription's seats or pools a track cap across them.

## 3. Gap list — what has to be built for the six plans to work

1. **New plan model.** Rename/replace the tier table with the six plans; split storage into **two quotas**: track storage (unlimited tracks, each ≤30 MB, counts toward a soft figure) governed by a **track cap** (10k/15k/30k), and **project storage** (APM) governed by GB. Today there is a single pool — this is the biggest change.
2. **Track cap enforcement + 30 MB compression.** New: count tracks against the cap; compress each cloud copy to ≤30 MB (FLAC, then lossy); exempt store album files; let Pro upload full-quality originals into project storage.
   - **Digital albums: compressed for everyone (owner, Dec 8).** A digital album (store release / owned copy) is housed on Compass storage and does NOT count against the user's quota, so its streaming copies compress for all plans, free included (573.6 MB album ≈ 100 MB on any account). This is the "store album files are exempt" case — exempt from the user's quota, and compressed for all.
   - **Own uploads: compression is a PAID entitlement (owner, Dec 8).** The no-compression lever applies only to a user's **own** library tracks and project uploads that count against their quota. Paid: compressed streaming copies (≤30 MB each). **Free: NO compression** — full-size originals, so their quota fills fast against the 5 GB trial and forces the upgrade. Deliberate upsell. Resolver (§5) carries a `compress` flag (off for Free, on for paid); it governs own-uploads only, never digital albums.
3. **Add-ons.** +250/+500/+1 TB applied to the project-storage quota; purchasable and billed.
4. **$9.99 app entitlement.** Make `pro` grant APM + 2 months Artist Pro + 300/50 GB (by store), not just lift the sync lock.
5. **Entitlement resolver (one place).** Per-account: tier, APM on/off, project GB (incl. add-ons), track cap, seats, lossless, drawer sync, tips/sales cut. Everything (worker + web + desktop + iOS) reads from one `/v1/cloud` info blob so clients never compute plan rules themselves. Include a `compress` flag (off for Free, on for paid — §3.2; own uploads only, digital albums always compressed). Include a `founder`/early-account flag (set on every pre-release account) that the resolver reads for the 3-month Artist Pro grant and, if the owner turns it on later, lifetime unlimited storage — no migration needed.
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
- **Standard with no project storage.** Standard still uploads tracks (10k cap × ≤30 MB ≈ up to ~290 GB of track storage). Confirm that's intended and acceptable (the simulator's worst case assumes it).
- **Yearly track cap.** Yearly Standard caps at 6,000 vs 10,000 monthly. Confirm this lower yearly cap and whether other plans differ monthly vs yearly.
- **300 GB web-Stripe Artist Pro.** Artist Pro is 250 GB normally but 300 GB (and an 8,000 track cap) when bought via Stripe/web. Confirm this web-vs-app difference is deliberate and how it's shown.
- **Proration / plan changes.** Upgrade/downgrade mid-cycle behavior (Stripe proration, Apple's own rules) — match or keep simple?
- **Billing provider accounts.** Who owns the Stripe Billing product catalog, the App Store Connect agreements (Small Business Program = 15%), and tax/Stripe Tax?
- **Free trial scope.** 7-day/5 GB trial "one per person" — enforce by account, by device, by card? Day-30 eviction start = trial start or signup?

## 5. Cross-store rule (Apple)

Apple requires that a subscription or its benefits bought outside the App Store still work in the iOS app, and vice versa. So the entitlement must live on the Compass account (worker), keyed by account, with each store's receipt/transaction attached as the *source*. Clients display and restore from the account entitlement, never from a single store's receipt alone.

## 6. Status

Analysis only — nothing deployed or pushed. The entitlement blob (item 5 in the gap list) is the first thing to build, because every client and both reviews (iOS, subscriptions) depend on it. Next pole after that is Stripe Billing for web/desktop.
