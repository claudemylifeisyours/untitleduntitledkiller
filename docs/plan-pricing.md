# Pricing and subscriptions

Source: "Compass Music Player: Subscription Tiers, Monetization Architecture & Competitive Ecosystem" (owner's PDF), plus the answers below.

## Tiers
| Tier | Price | Cloud storage | Catalog album streaming | Self-hosted server | Seats | Fees and discounts |
|---|---|---|---|---|---|---|
| Free | $0 | 5 GB, always (song details always sync) | Purchase or token only | Same Wi-Fi only: streams, never downloads | 1 | 25% marketplace fee, 10% store fee |
| Listener | $2.99/mo, ~$29/yr | 100 GB | Unlimited (day 1 and after 45 days) | None (cloud locker and stream only) | 1 | Subscribe on mobile and web (usable on desktop) |
| Artist | $4.99/mo, ~$49/yr | 500 GB | Unlimited | Anywhere (cellular + Wi-Fi) | 1 | 15% marketplace fee (annual); buyers get 10% off in the store |
| Producer | $6.99/mo, ~$69/yr | 1 TB | Unlimited | Anywhere | 1 | 15% marketplace fee (annual); 15% off in the store |
| Artist Pro | $12.99/mo | 1 TB | Unlimited | Anywhere | 1 | Everything in Artist, plus one free printed CD for the first release, and distribution to Apple Music, YouTube Music and Spotify (owner, 2026-11-30) |
| Collective | $12.99/mo, ~$129/yr | 3 TB | Unlimited, all 6 seats | Anywhere | up to 6, with per-user storage caps | 15% marketplace fee (annual); 15% off in the store |
| Label | $49.99/mo, ~$499/yr | 10 TB | Unlimited, all 25 seats | Anywhere | up to 25, with per-user storage caps | Verified fast-track and takedown portal; 20% off in the store |

Any paid plan can add +500 GB for $2.99/mo. Permanent storage costs $25 per TB.

## Free app vs Music Player Pro (owner, 2026-11-28)
- **Goal:** give away free whatever the competition charges for; charge for cloud storage and for Pro.
- **Music Player (free):** the whole music manager.
  - Everything Untitled charges for, except cloud storage and cloud features, is free out of the box.
  - The **album cover editor** (cover art) is free.
- **Music Player Pro:** exclusive features, starting with the **CD Creator** (CDs and vinyl). More "cool features" will be added over time.
- **Ways to get Pro:**
  - **Buy the desktop app from us: $9.99.** Lifetime access to the full app (everything except cloud features), plus a free subscription period.
    - The owner said both **2 months** and **3 months** for that period. **To confirm.**
  - **Pro through Apple (Mac/iPad):** includes **300 GB** of cloud storage.
  - **A Pro subscription:** 3 months of it unlocks the full app on every platform (desktop, web, phone) while it lasts.
- **Web:** the web app needs a subscription. Anyone who can't pay can download the free desktop app for Windows or Mac.
- **Cloud:** music can't be uploaded to the cloud without a cloud subscription. Without one, everything stays on the computer.
- **More storage for less** (owner wants it): store WAV as lossless FLAC, store each file only once, keep originals in cold storage. Then raise the storage on each plan (see the chat of 2026-11-27 for the numbers).

## iPad app (owner, 2026-11-27)
- **Compass Music Player for iPadOS** is a paid app: **$6.99**, one-time purchase.
- It has **every desktop feature** (unlike the phone app), including the Launcher's and the CD Creator's tools where iPadOS allows.
- **Bonus:** buying it includes **2 months of a subscription plan**. Which tier is still to be decided.
- The phone app stays free and lighter. 3D CD editing and the Launcher stay desktop and web only on phones; they may become a separate app.

## Rules
- **Free app:** everything Untitled does, plus more, is free out of the box. Only cloud storage and sync are paid.
- **Trial:** one week with 5 GB of cloud storage. To keep cloud files after the week, upgrade ($2.99 Listener or any higher tier). Otherwise Compass prompts the user to move their cloud files to local files on their computer, then deletes them from the cloud.
- **Payment fees:** Compass covers Stripe's processing fees; they come out of Compass's share, not the buyer's or seller's.
- **Business:** payments run through the owner's company, Keep Getting Bigger, on its existing Stripe account.
- **"X% off store"** is a discount for the subscriber as a **buyer**, not a seller fee.
- **Release windows:** for each Store album the artist chooses subscriber streaming from day 1, after a 45-day purchase-only window, or never (purchase only).
- **Streaming royalties:** a **royalty pool**. Part of subscription revenue is shared among artists in proportion to subscriber streams of their catalog albums. The share and the counting rules are still to be set.
- **Phone:** Apple and Google take 15–30% of in-app subscriptions. Known and accepted. Subscribing on the web avoids it, within the stores' rules.
- **Remote streaming from your own PC** may need a relay server for some networks. The small cost is accepted.
- **Competitors:** the owner has checked; Compass beats them on price.
- **Approvals and copyright:** see `plan-store-and-tokens.md`.

## Decided since
- **Storage provider:** Cloudflare R2. Downloads are free, the first 10 GB are free, and it is in the same Cloudflare account as the server. Revisit Backblaze B2 (cheaper per TB) only if stored data grows past tens of TB.
- **Free users after the trial:** no grace period. They move their files to local storage, and the cloud copies are deleted.

## Open
- **Store seller fee for paid tiers.** The table only gives the Free tier's 10%.
- **Royalty pool share** and how streams are counted.

## Sharing and saving songs (owner, 2026-11-29) — release feature, enforced with the plan switch in December
- **Sharing from your project library is always allowed, on every plan.**
- **How long a share link lasts depends on the plan.** When the link ends (killed or expired), the shared song is gone
  for good for anyone who didn't save or download it.
  Proposed lengths (owner to confirm): Free 7 days · Listener 30 days · Artist 90 days · Producer 1 year ·
  Collective and Label: until you kill it. The sharer can always kill a link early.
- **Save to files vs save to cloud library** (when someone receives a song):
  - **Save to files** (mostly people without a subscription): saved only on **that device**. No sync.
  - **Save to cloud library:** saved to the account's cloud and synced to all their devices (needs cloud storage on
    the plan).
- **Saving music to your library (owner, 2026-11-29):** local or cloud. On free, songs upload to the cloud until
  **5 GB**, then stop uploading. Their **metadata** (names, covers, tracklists) **always syncs**, so people see
  everything on every device but can only play the songs that fit. That gap is the push to get cloud storage. (Live now:
  the 5 GB cap holds, the free week's time limit is off until release, and the library list always syncs.)
- **Over 5 GB (owner, 2026-11-29):** songs past the 5 GB keep showing on every device (cover and details only). Pressing
  play on another device says the song isn't saved on this device. No sync: those songs are completely local.

## Conflicts with how the app works today (found 2026-11-29; decide before release in December)
1. **Compass Connect relay:** the desktop uploads a computer-only song to Compass's server (kept 24 h, NOT counted
   against storage) so the phone can play it (`backend/token-server/src/hub.js`, relay). That lets free users play
   every local song anywhere, past the 5 GB, through our servers for free.
2. **"Download" asks the computer to upload:** on phone/web, tapping download on a computer-only project asks the
   computer to upload it on its next sync (`index.html` ~15257, `/v1/cloud/requests`). That's sync. Past 5 GB it can't
   work, so the button promises something it can't do.
3. **"Will need to be downloaded":** a song that's only on the computer can't be downloaded on the phone, since it was
   never uploaded. The message has to say where it is ("Only on <computer name>").
4. **Pricing table says Free has no cloud after the 1-week trial.** The new rule is 5 GB free, always. Table needs updating.
5. **Pricing says Free's self-hosted server works on the same Wi-Fi.** The new rule says over-5 GB songs are completely
   local (no same-Wi-Fi playing), and the drawer rules also say no same-Wi-Fi access on Free.

**Owner's decisions on the conflicts (2026-11-29): all five fixes approved.**
1. Relay: computer-only songs reach another device through Compass's server only on paid plans (with the release switch).
   On Free they play **on the same Wi-Fi only**, straight from the computer.
2. Phone/web "Download" on computer-only songs past 5 GB: hidden, replaced by "Get cloud storage".
3. Message: "Only on <computer name>. Not in your cloud."
4. Pricing table updated: Free has 5 GB, always.
5. **Same Wi-Fi playing is allowed on Free, as a stream only.** The song is never saved on the other device, unless it
   was sent through a share link (share links can be saved or downloaded).
- **Paid version of the app (owner, 2026-11-29):** Music Player Pro (bought or subscribed, any way) removes **all**
  restrictions on syncing: Content Drawer sync, version control sync, no 5 GB-style per-feature limits. The only thing
  it still needs is **cloud storage** to sync into (a storage plan, Apple Pro's 300 GB, or the +500 GB add-on). Pro without
  storage = everything unlocked, nowhere to sync to yet.
  - With Pro you can also **download songs straight off your own computer** onto your other devices (phone, web,
    another computer), not just stream them, and from anywhere (through Compass's connection service). That transfer
    comes from your computer, so it needs no cloud storage. (Free: same Wi-Fi, stream only.)

## Streaming vs downloading (owner, 2026-11-29 — the middle ground; replaces "same Wi-Fi only" above)
- **Music is ALWAYS streamable**, on every plan, from any of your devices (through the computer that has it, while
  it's on).
- **Downloading for offline** only works for songs that are actually synced to the cloud.
- **Uploading is completely local once cloud storage runs out** (free: after 5 GB). Those songs still stream.

### Conflicts this creates (to settle; owner was tired, so these wait)
1. Fix 1 and fix 5 said Free plays computer-only songs on the same Wi-Fi only, and only paid goes through Compass's
   server. "Always streamable" means Free streams from anywhere too, through our server. Which wins?
2. Pro "download straight off your computer" (just decided) vs "downloading only for what's synced to the cloud".
   Is Pro the exception?
3. Cost: streaming every free user's local songs from anywhere runs through Compass's server (relay), which costs us
   bandwidth with nothing paid. Fine as the middle ground, or cap it (e.g. hours a month)?
4. The relay today hands out a play-and-download link. For songs not in the cloud it must be play-only (told the
   agent doing fixes 2 and 3).
5. The drawer rule says reaching the computer from anywhere is Artist and up. Streaming music from anywhere is now
   free, so that rule should cover source files only, not songs.

### Answers (owner asked Claude to decide, 2026-11-29: "most ethical and economically viable … not to annoy users into buying cloud, but to offer as many benefits as we can")
Principle: free stays genuinely useful and costs Compass almost nothing; cloud is sold on what it adds, never on
taking things away.
1. **Free streams from anywhere, peer-to-peer.** The phone connects straight to the home computer (the same direct,
   encrypted link calls use). Compass's server only introduces the two devices, so it costs us nearly nothing. On the
   same Wi-Fi it never leaves the house. Only when a direct link is impossible (strict networks) does it fall back to
   our relay. Until peer-to-peer ships with the installer, today's relay keeps working as is.
2. **Pro is the exception for downloads:** Pro can save offline copies straight off your own computer (peer-to-peer, no
   cloud storage, no cost to us). Free downloads for offline only what's in the cloud.
3. **Cost guard, not a wall:** free accounts get a fair-use relay allowance (e.g. 10 GB a month, only used when
   peer-to-peer fails). Past it, songs still stream, at standard quality (e.g. 160 kbps) instead of the original,
   until next month. Paid and Pro: no allowance, full quality. Nothing ever stops playing.
4. **Drawer "from anywhere" is for source files only** (Artist and up, or Pro). Songs stream for everyone.
- **What cloud is sold on** (shown as benefits, never as nags): plays when your computer is off; offline downloads;
  original quality everywhere; backup if the computer dies; instant on every device; Content Drawer sync, version
  history and sharing.

## Phone-first (owner, 2026-11-29: "the whole computer server hosting thing is being over estimated. most people will just use the app and their local library will live on their phone")
- **Send to phone (free, building now):** make a song, drop it in the desktop app, and it's sent to your phone
  automatically as a plain download to play offline. Not synced, not in the cloud, not counted against storage. It
  rides the Compass Connect relay for up to 7 days and is deleted once the phone has it. Also "Send to phone" in song,
  project and bulk menus. Setting to turn auto-send off.
- **Computer hosting is secondary:** the self-hosted server / peer-to-peer streaming stays planned, lower priority.
  With it (installer): **Stay ready to stream** (computer stays awake while plugged in) and **Wake from phone** (wake a
  sleeping computer on the same network, then stream). Owner approved both.

## Listener plan: local album creation (owner, 2026-12-01)
- The Listener plan centres on making your own albums from your own files: concept albums, fan compilations, eras of an artist, and unreleased songs you have.
- **Already built:** Local albums, the CD and vinyl Creator, covers, tracklists and discs, artist pages from tags, imports from zips and folders, offline on the phone, and showcase pictures.
- **To strengthen later:**
  - Concept album templates (a tracklist, a cover and a CD design in one).
  - Era and fan-made tags on songs.
  - Better metadata editing and lookup.
  - Listener-plan perks shown in the Creator.
- **Rights:**
  - These albums are personal. Music the person does not own the rights to stays in their own library; it cannot be published to the Store, put in public share links, or used in shared projects.
  - Cloud copies follow the takedown process in the admin panel.
