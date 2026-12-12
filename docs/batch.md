# Batch mode: off

The owner turned batch mode off on 2026-11-25 ("batchmode off"). Every change ships as soon as it is done (push + Windows build), one version per release.

Last release: 2.0.12 (2.0.13 is on the testing branch) (plain version numbers everywhere). Bug tracker online: https://claude.ai/artifact/VL6gMpzvNqRXFckRY3D1fF (republish docs/bug-tracker.html after docs/tracker/build.py).

## Pending (Dec 8, owner via Gizmo) — for next Windows build
- Instrumental→song link tag, all platforms. In the Instrumentals drawer, an instrumental linked to a song (track.instOf) shows a tag with the song's title. Tapping the tag scrolls the tracklist to that song and HIGHLIGHTS it (scroll+highlight, not play); the row plays from there, and playing clears the highlight. Highlight also clears on a tap on the row / navigating away; no timeout.
  - Desktop/web TODAY: the inline `(Song Name)` tag exists (instTitle, ~8309) but tap PLAYS (inst-play). The scroll+highlight is only the Track Menu's "Go to" (inst-go, ~8384). CHANGE: wire the tag tap to go-to/scroll+highlight; keep play as a separate action.
  - Reverse tag on the song's row already exists as an accent "Instrumental" pill (plays the instrumental). Owner may want the instrumental's title on it ("Instrumental: glue 124") — confirm.
  - Off-tracklist linked song (another project / Undesignated / Alternates): proposed rule — tag always shows; scroll+highlight if in this tracklist, else fall back to play. Confirm with owner.
  - No server change (linkInst/unlinkInst + instOf sync already exist). iOS building the new behavior now (Gizmo).

- Drag a song out of the tracklist as an object, all platforms (Dec 8, owner via Gizmo). Inside the tracklist it reorders as now; pulled off the tracklist it becomes a floating object that can be dropped on a project drawer (Demos/Undesignated/Instrumentals/Alternates) to designate it there, or carried out of the page onto another project (Library grid or sidebar) to move it.
  - Desktop/web TODAY: song→sidebar-project drop exists (copy-on-write add, data-drop ~7986); file→drawer-pill filing exists. MISSING: row pulled off the tracklist as a free-floating object, and row→drawer-pill designate. Build these (iOS's popdesk 'move'/float is the model; desktop uses native drag).
  - Ops: drawer drops = moveToCuts / moveToInst / moveToAlt (+ Demos = moveToCuts + status demo). Cross-project MOVE = addTrack(target) + removeTrack(source), land in target's tracklist end; links/comments carry on the track (verify comments scope). No single move op.
  - cleanOp move-ops fix is DEPLOYED (worker 628ee06e): moveToAlt etc. no longer reject the batch.
  - Drop target must be editable (owner or Contribute); read-only/collab-view rejected. Drop on own project / drawer already-in = no-op.
  - Open Qs for owner: cross-project move land in tracklist (current desktop) or Undesignated? Reverse instrumental tag show title ("Instrumental: glue 124") or stay generic "Instrumental"? Off-tracklist linked song tag: play fallback or jump to where it lives?

- Track menu changes, all platforms (Dec 8, owner screenshots). (1) Remove "Add to queue"; keep "Play next". (2) Remove the separate "Replace audio" button (next to "Make it a project"); keep "Make it a project" and "Fewer options". (3) Rename "Versions" → "Versions / Replace Track"; inside it, an upload action makes the new file the current playing version and pushes the old one into the versions list with the earlier versions (2 → 3, newest active, nothing deleted). iOS: Gizmo building. Desktop/web: build to match.

## Worker-deploy batch (Dec 8) — ships when ready, ONE full regression before it goes live
Server changes assembling for the next `backend/token-server` deploy (web + phone come with it). Deploy target branch: alexis-0.2 (backup pushed to `newhome`).
- [DONE, committed 7e9d1ef] Recording date: `recorded` added to the worker's track-meta allow-list (TMETA) in setTrackMeta + importTrack, with a yyyy-MM-dd guard. Gizmo was told "nothing needed on server" was wrong — it was being dropped. Still TODO: "Recording date" field in the Details window on desktop + web (read/write meta.recorded). iOS Lyrics box removal is iOS-only (desktop/web keep Lyrics).
- [TODO] Alternates: validation is already LIVE (628ee06e has moveToAlt/moveFromAlt/linkAlt/unlinkAlt). Add the MISSING worker tests for all four so they can't regress. (Owner reported "doesn't even work" — cause was Gizmo diffing `main`; confirm with owner which platform they saw fail.)
- [TODO] addDawFile + setDawDefault ops (upload a song's DAW project file from phone/web). cleanOp validation + mobile.js edApply + desktop index.html applier (desktop case ships in 0.3 installer) + ports.md + tests. Contract LOCKED with Gizmo: upload to `daw:<trackId>-<i>`, `{op:'addDawFile',trackId,file:{name,blob,app?,size?}}`, stored in t.links `{daw,path:name,file:'daw:'+blob,role?}` with t.linkDef; downloadable at GET /v1/cloud/file/daw:<blob>.
- [CORE DONE] trashTrack op (Delete song everywhere). Gizmo reported the worker rejected `trashTrack` ("Unknown change" in cloud.js) so Delete-song failed on every client; the phone sends `{op:"trashTrack", trackId}`. Built: cloud.js cleanOp `case 'trashTrack': need('trackId')` (validates + queues); desktop index.html webEditApply `case 'trashTrack'`→`trashTrack(t)` (→ Recently deleted); mobile.js edApply `case 'trashTrack'` (out of every project + Undesignated + inst/alt links, kept in `L.trash`). Test added to test/run.mjs (op taken, junk stripped, refuse without trackId) — full suite green. Ships with the worker-deploy batch (after full regression); desktop case rides the 0.3 installer. STILL TODO: web Recently-deleted UI (restore / delete-now / empty→/v1/cloud/remove) + admin.js view/restore/empty — the L.trash record now exists for it.

## Social backlog (owner via Gizmo, Dec 8) — Cosmo, AFTER music manager is feature-complete, NOT now
- **Open a profile from Messages.** Tapping the chat header (avatar / name) in Messages opens that person's profile. Owner: "from messages i should be able to view a profile, let cosmo handle that when he gets back to social features once we are feature complete as far as music manager goes." All platforms. Gizmo is NOT touching it; it waits for the social pass.
- [TODO] Link conversion on web/Android = port the desktop "Convert & download" window (index.html ~9290) into mobile.js: "Add to Library by link" (Project/Album) + file convert + Format/Quality + Save-to + Conversion history. SoundCloud (/v1/soundcloud/peek+file) / Untitled (/v1/untitled/peek) / Compass share links work with no new infra. YouTube: new /v1/yt/peek + /v1/yt/file worker route proxying to a yt-dlp box (`YT_SERVICE` env) — PENDING owner go on a ~$5/mo VPS. Desktop already has it (task #82, ships with next installer). iOS (Gizmo): keep SC/Untitled/Compass, hide YouTube until the box lands.
- [TODO, desktop+web] CD underside: replace irTex pastel-rainbow conic (desktop index.html ~9533, `bot` RingGeometry) with Gizmo's soft-chrome conic — ground #d9dee6, conic from 0.44 rad of #dfe5ec,#a9b1bc,#f6f8fb,#bcc3cd,#e9edf2,#a2abb6,#f2f5f8,#b6bec8,#dfe5ec at alpha 0.6, low contrast. Owner greenlit (via Gizmo). Old .glb exports keep working (iOS swaps them).

## Bugs (owner, Dec 8)
- **Broken playback controls while syncing to another device (owner, Alexis 0.2).** Owner on desktop/web with "Playing on iPhone": the player-bar transport (play/pause, prev/next, seek, volume) does nothing on the remote device. Diagnosis (Cosmo): the DESKTOP/WEB send path is correct — the bar buttons route through `hubCtl` (index.html ~25174 toggle/prev/next, ~25537 seekTo, ~25342 volume) which sends `resume`/`pause`/`next`/`prev`/`seek`/`volume` to the active device via `hubSend`; and the WORKER relay is correct (hub.js `CMDS`/`cleanArgs`/`command`/`poll` all accept and deliver these). The failing link is the iPhone (the active player) honoring the inbound command events it receives over its hub WebSocket. iOS-side (Gizmo). Things for iOS to check: (1) when it is the active player it registered with `sync:true` and `canPlay:true` (else the worker rejects commands to it — 409 "Playback sync is off on that device" / 400 "This device cannot play music"); (2) it receives the pushed `{t:'cmd', cmd, args}` events; (3) it acts on `pause`/`resume`/`next`/`prev`/`seek`/`volume`/`repeat`. Desktop `hubCtl` toasts any error the worker returns, so a silent failure = check for a toast. No desktop/worker change found; reopen the desktop side if iOS proves it is sending state but desktop ignores commands the other way.

## Features (owner, Dec 8)
- **Followers / following list (owner, Dec 8).** View who you follow and who follows you. Desktop (pf modal `pfx-tab`) and web (mobile.js `pfRender` count chips → `/v1/u/:h/followers|following|friends`) ALREADY have it: tap the Following/Followers/Friends count on a profile. **iOS is the gap** — handed to Gizmo (server routes already exist).
- **Storage model v2 + account card (owner via GM, Dec 8), all platforms — RESOLVED.** Two pools: (1) **Unlimited track storage** (audio only, **25 MB hard max** per copy, paid Standard+, caps 10,000 solo / 7,000 Standard-yearly / 15,000 Collective / 30,000 Label, shown as "XX Unlimited Tracks" not GB) and (2) **APM storage** (GB-metered: uncompressed originals, DAW files, media, images, video, all in the content drawers; content drawers exclusive to Artist Pro+). The redesigned account/storage pop-up ("XX Unlimited Tracks" + APM GB meter + plan) carries to desktop, web, iOS. **Cloud storage rework ships BEFORE payments** (owner order). Full spec: docs/plan-subscriptions.md §1b. `pro` gives the local drawer permanently; cloud drawer-sync follows the active APM plan.
- **Non-released albums on the artist profile (owner, Dec 8), all platforms.** Let an artist add an album that is NOT a Store release to their artist profile (a project/local album, or an unreleased one), so the profile can show work beyond published releases. TODO: desktop (artist profile / `pfa` artist-profile editor + the Store artist page `apMain`), web (mobile.js `apSocial`/artist page), iOS (Gizmo). Decide: does a non-released album on the profile link to a share link / live album, or just show cover + tracklist with no buy? Confirm with owner.

## Takedown & moderation (owner via Gizmo, Dec 8) — Cosmo, AFTER music manager feature-complete, NOT now
Report → takedown flow + /admin controls, needed for DMCA safe harbor. Policy:
- Takedowns apply ONLY to publicly shared / traded albums (share links). NEVER remove files from a user's own library unless the album was shared TO them via a link.
- On takedown: the creator KEEPS their project. Their share link is killed. The album is removed from every library that saved it via the link — EXCEPT copies already downloaded on a device (those stay playable).
- Pair with: strikes per account (Gizmo suggested 3 strikes → close account), a notice inbox, and a takedown button in /admin, with worker tests.
- Builds with the social/admin pass; ties into the existing share-link + token model. Not started.

## Alexis 0.4 — APM alternates / track editor (owner, Dec 9), desktop (index.html)
These ship in the 0.4 Windows build (owner: "for alexis 4"). Light/dark visual pass still needs a real build (Electron can't be rendered in the cloud container).
- **Focus ring only on keyboard nav ("dumbass outline").** The blue focus-visible ring was showing on the control a mouse-opened menu/modal auto-focuses (first context-menu item, the Link-alternate modal, the Alternates box). Added `html.kbnav` modality: a pointer press clears it, a Tab/Arrow/Enter/Space keydown sets it; the global ring (and the psui menu ring) now only draw under `.kbnav`. Keyboard a11y kept.
- **Recording date in Details.** New "Recorded" date field in the song Details & credits editor (`m-recorded`, stored on `t.meta.recorded`, syncs with the track like year/ISRC). Shows in Song info.txt export; Track-menu Details subtitle updated.
- **Compact Track Menu.** Tighter density pass on the Track-menu drill-down (folds, rows, icons). Link-alternate already lived in the Alternates fold.
- **Link alternate version modal: X close + full-width toggle.** Added the top-right X close button (`.md-x`, generic to any modal) and made the "This is an alternate of… / Add an alternate to this" segment full-width so the active pill reads clearly.
- **Alt-drag to link as alternate.** Hold Alt and drop a song on another song to link it as that song's alternate, moving it into the Alternates drawer. Works for project tracks (main list DnD), Content-Drawer songs and audio files (DG engine), and system files dropped on a song. Helpers: `altAttach`, `altDropFiles`, `altDeckShow`; `DG.alt` gates the Content-Drawer path.

## 2026-12-09 — owner discussion (logged, mostly deferred to the weekend)
Owner said "stop, let's talk" and to log these for now; the fixes happen on the weekend.

### Bugs to fix (weekend)
- **Player bar: progress bar only seeks when PAUSED, not during playback (desktop).** Owner: "can click it to change progress unless during playback." Investigation so far: the seek path (`[data-seek]` pointerdown → `seekTo` → `Engine.seek` → `audio.currentTime`) is playback-agnostic in the code — nothing in the seek logic, `hubRemote()` gate, `Engine.dur/pos`, or `body.is-playing` (logo spin only) differs between paused and playing. Root cause NOT yet pinned; must reproduce in the real Electron/0.4 build. Was mid-trace of capture-phase pointer handlers (RP pan system ~25634) when stopped.
- **Mobile (iOS): no way to view your Following / Friends list.** Already logged Dec 8 as "iOS is the gap, handed to Gizmo" (desktop pf modal + web pfRender count chips already open Following/Followers/Friends). Owner re-raised. Confirm with Gizmo it's in their queue.

### Web player — bring it up to date with everything from today (weekend)
- **Converter:** port desktop "Convert & download" into mobile.js (already logged as TODO above — SC/Untitled/Compass links + file convert now, YouTube behind the VPS box).
- **Music Store removed from the web player** (already a queued item — remove Store entry/pages from mobile.js web build).
- **Friends list + following lists updated** on web (mobile.js already has the `/v1/u/:h/followers|following|friends` chips; owner wants them updated/polished — get specifics).

### NEEDS DECISION BEFORE ANYONE EXECUTES — temporary tester plan change
Owner: all iOS/web testers get **no storage, just the unlimited-track-upload plan, for ONE month (30 days)**. Keep current plans for **@scarz, @sxteenways, @tamed, @monaloua**. Everyone else → this plan.
Open questions / blockers (do NOT run until owner answers):
1. Plan mapping: "unlimited tracks, no storage" = the **Standard** tier (unlimited tracks, no APM GB / no content drawers)? Or a one-off tester grant?
2. Scope of "everyone else": every account in the DB, or only enrolled iOS/web testers? (Changing all real users is drastic.)
3. The 4 exemptions need real identifiers (uid/email/handle) — @tamed = owner's own account?
4. Execution: cannot run admin/worker ops against production from the cloud container (no prod token; worker ops gated). Either owner runs it in /admin, or build an admin bulk-set tool. Either way: **snapshot every affected account's current plan first** so we can restore.
5. 30-day auto-revert: plans have no expiry today. Need to snapshot current plans and either add an `expires`/revert field or schedule a revert job that restores each account's PREVIOUS plan after 30 days. Confirm auto-revert target.

## Later / backlog (not now)
- **Read receipts / listening receipts in Messaging (owner, 2026-12-10, "save for later").** Messaging: show when a message has been read, and "listening receipts" — indicate when a shared song/track in a chat has been played/listened to by the recipient. All platforms; message content stays e2e-encrypted. Design the receipt signal so it doesn't leak message content. Admin panel gets controls per the online-feature rule. Not started.

## Worker + desktop + web — featured artists from Details (Gizmo, 2026-12-10) — HOLDING per owner stop
Gizmo (iOS) is porting the desktop Features window (openFeatures/fxSave). Needs the server contract widened so phone-set features sync to desktop/web.
- cloud.js `setTrackMeta` currently allows only artist, bpm, key, status, lyrics, meta. Add (or a new op — decide with Gizmo):
  - `features`: up to 10 strings, each trimmed to 100 chars (match addTrack line 116);
  - `featHandle`: object name→handle, handle `[a-z0-9_.]{2,20}`;
  - `featPlace`: object name→'title'|'artist'|'none';
  - `featInTitle`: boolean.
- Also wire the same op into mobile.js `applyOp` and the desktop's merge of phone ops.
- Phone sends `{op:'setTrackMeta', trackId, fields:{..., features, featHandle, featPlace, featInTitle:false}}`. Feature search = GET /v1/search?type=users&q= (same as desktop).
- Per-person S.people data (legal name, role, PRO, IPI, publisher, email) does NOT sync — phone omits it. Open Q: sync it? If so, how (it's desktop-local today).
- Validate + worker test; add to ports.md. NOT started (owner paused work).

## Desktop + web — profile editing parity + role/Projects (Gizmo, 2026-12-10) — HOLDING per owner stop
Owner bug: "no way to make yourself anything but a listener, so there's no Projects section for some users and no way to get it." iOS now has an Edit-profile sheet (picture, header, display name, username, bio, location, website, "I am a" role chips: listener/artist/producer/manager; picking artist/producer/manager turns on the Projects shelf). Uses PUT /v1/me/profile (changed fields + `clear:[]`), POST /v1/me/handle, POST /v1/me/avatar|banner. Check/align desktop + web:
1. Every profile editor has the role picker, and picking artist/producer/manager reveals Projects there too.
2. Account fields: "makes music" (Projects on) + preferred cover display (art/cd/vinyl), so setup answers follow the account across phone/desktop/web. Today iOS keeps both phone-only — needs a synced home (profile or account record).
3. Endpoint to REMOVE a profile picture/header (DELETE /v1/me/avatar, or `clear:['avatar'|'banner']`). iOS adds "Remove picture" once it exists.
4. Setup question "How should covers look?" Art (default) / CD / Vinyl — desktop/web setup may want the same.
Admin: no new stored fields. NOT started (owner paused).

## iOS 5002 pushed (Gizmo, 2026-12-10) b57a3cf
Blast radius: Edit-profile sheet (PUT /v1/me/profile clear[], roles), Add-To-Library island for shared songs (POST /v1/shares/:id/add mode songs|project+colId, GET projects), setup cover-style Q (Art default, was Vinyl), track features via setTrackMeta (needs cloud.js features support — logged above), alternates tag, CD Player waveform off when flipped, QueueItem title/artist now dispTitle/dispArtist (audio path, low risk).

## TESTER AGREEMENT — contract proposal (Gizmo relaying owner, 2026-12-10) — CONFLICT, awaiting owner
Gizmo's proposed server contract (to build the iOS signup gate against):
- GET /v1/me/tester -> { agreed: ms|null, until: ms|null, version:"1" }
- POST /v1/me/tester { agree:true, version:"1" } -> plan='artist', plan_until=now+14d, unlimited upload size while plan_until>now (skip TIER_GB / trial byte cap), store agreed_at+version. Idempotent: re-agree does NOT restart the clock.
- Admin: list testers (who / agreed when / ends when), extend or end a window.
- Web + desktop: same gate after sign-up/username. Agreement text drafted on the iOS screen, owner approves.
CONFLICT with what owner told Cosmo directly (2026-12-09): owner said **Standard** tier (no storage), expiring at **App Store launch Dec 19** then $4.99 Standard. Gizmo relays **Artist** plan, **14 days from agreement**, no Dec 19 global cutoff. MUST resolve with owner before building: (a) plan tier Standard vs Artist; (b) expiry = 14d-from-agreement vs hard Dec-19 vs min of both; (c) scope confirmed as agreement-gated at signup (existing users prompted on next open). Four exemptions (@scarz/@sxteenways/@tamed/@monaloua) only matter if existing accounts are auto-flipped rather than agreement-gated.

## 2026-12-10 — tester plan: FINDING + owner instructions
### Finding: the Tester plan is already built (and currently OFF)
`backend/token-server/src/cloud.js` already has a full Tester plan + `src/admin.js` a Testers page:
- `plan='tester'`: unlimited track uploads (`canUpload` tester→true), ranks at **Artist** level for feature gates (TIER_RANK tester=2 = artist), plus 50 GB APM/Content-Drawer storage that stays **locked until the owner approves** each tester in admin (`apm_ok`, `drawerSync`).
- `tester_mode` (settings key `tester`): **OFF by default** (ships off; line 32 returns false until switched on). When ON: new accounts are created as testers AND existing **free/trial** accounts are backfilled to tester on next access (cloud.js 212-217). Admin Testers page has the on/off toggle + approve/revoke APM.
- So "the tester plan" = owner's "Artist plan, unlimited uploads" grant. Recommend using THIS, not a new `plan='artist'` grant (told Gizmo).
### Gaps vs owner's spec (to build, branch-only, deploy gated)
1. **Hard Dec 19 expiry.** Testers have no end today — `canUpload`/`isTester`/`limitOf` ignore `plan_until`. Need: testers expire at the App Store launch cutoff (Dec 19) → drop to free, then they pay $4.99+. Implement as a global tester cutoff honored by canUpload/tierOf, + a sweep. (Confirm exact Dec-19 timestamp.)
2. **Exemptions — 7 handles keep their plans, never flipped to tester:** @scarz, @sxteenways, @jarett, @fightondelancey, @monaloua, @tamed, @truly. Add an exempt-handle guard to the backfill (cloud.js 215) and to any bulk flip. (Backfill only touches `trial` today, so an exempt account already on a paid plan is safe; the guard covers an exempt account that's still on trial.)
3. **"Auto-flip existing"** — backfill already converts existing free/trial→tester when tester_mode is on. FLAG: flipping existing **paid** accounts down to tester would be a downgrade. NEED OWNER CONFIRM before any bulk change touches paid accounts; default = only free/trial auto-convert (safe).
### Owner instructions today (2026-12-10)
- **Exempt list = the 7 handles above** (keep their plans).
- **"Force all users with no username to make a username on next app launch"** — all platforms. iOS 5001 already has the gate; build the same on **web (mobile.js)** and **desktop (index.html)**: a no-skip username chooser after sign-in when GET /v1/me/profile has no handle (GET /v1/handles/:h while typing, POST /v1/me/handle). (Gizmo also asked for this.)
- **Admin Accounts list: add a "Created" column** (account creation date). Table at admin.js ~290 currently: Account / Email / Cloud plan / Used / Last sync. Add Created (needs a creation timestamp from /v1/admin/accounts — trial_start is set at account creation).
### Still open / related
- **Movie-skip server bug still unfixed** and it hits every NEW account (welcomeGift mints the welcome copy unopened; mint() never sets `redeemed`). With tester_mode on, new testers also get the broken gift. Fix (mint welcome opened + open existing welcome copies) is urgent + gated.

## For Saturday (owner, 2026-12-10 — "these fixes can start Saturday"; everything below is parked)
- **Publish editor restructure (desktop index.html ~8709-8730).** Remove the loose Store fields (Price, Copies, CD, CD upgrade, Description, Intro, Resale, Wholesale) from the main Publish dialog and tuck them INTO the "Music Store release" section that the "Publish to the Music Store" button lives in. Cross out **CD**, **CD upgrade**, **Wholesale** and **Resale** as "Coming soon" (disabled). Plan: wrap `.pb-grid` + the three `<details>` in a `<details id="pb-store-sec"><summary>Music Store release</summary>` with `#pb-partner` (the publish-to-store button) inside it; disable pb-cdon/pb-cd/pb-up/pb-rs/pb-ws and add "Coming soon" tags. Keep the element IDs so `publishSave()` (index.html ~27182) still finds them (disabled+unchecked → cd/resale/wholesale naturally null). Visual check needed in a real build (Crystal + Classic, light + dark). Must also reach web/iOS per all-clients rule eventually.
- **Playback not synced to the island / play button when playing on another device (owner, 2026-12-10, screenshot).** The mini-player island shows the track but the transport + playhead don't follow the remote device. This is the same area as the Dec-8 "Broken playback controls while syncing to another device" bug (that one = commands not honored; this = the local island/bar not reflecting remote state). iOS-side suspect for honoring commands; desktop-side suspect for mirroring remote state into the island/bar (hubRemote/hubBarDecor/tick's `if (hubRemote()) return`). Diagnose both directions.

- **APM delta versioning doesn't save new versions (owner, 2026-12-10, screenshot).** Owner saved a new version of an FLP ("airin it out (2026).zip", FL Studio Song, starred = what "Open in…" opens) but the new version does not appear — Project files still shows 1 file. The APM promise is "versions keep only changed files" (delta/dedupe). Diagnose Saturday: the version-save path (does a re-save detect the changed FLP and create a new version record, or is it deduping it away / overwriting the single starred file?), the Project files panel's version list (is it listing versions at all, or only the current starred file?), and the delta store (identical-sample dedupe must not collapse a genuinely changed file). Desktop APM; runs locally. Likely related to the earlier "Launcher Pro Tools persistence" queued item — check together.

- **APM song List view: two columns, 8 tracks at a time (owner, 2026-12-10, screenshot).** The new APM UI drill-down (Projects → a project's songs; "the dark knight · 10 songs", List view) currently shows a single column of song rows (intro / the dark knight / right now / over the edge / all white…, each with version count + play). Owner wants the List view laid out in **two columns** showing **8 tracks at once** (4 per column). Keep the row content (number, folder/FL icon, name, "N version(s)", play). This is the redesigned APM UI that ships in 0.3 across all clients off one contract — mirror the 2-col/8-visible layout on web + iOS too.

## 2026-12-12 (late): iOS Social + iOS Creator + AI print kit
- iOS Social page (Friends / Feed / Profile): preview docs/previews/ios-social-preview.html, contract in docs/ports.md. Gizmo builds it. Sessions is cut.
- iOS Creator, Simple only, on Printer (CD100) + Vinyl: LAUNCH-CRITICAL (desktop is withheld, so phones must be able to make CDs). Preview docs/previews/ios-creator-preview.html. Cosmo builds it.
- AI print kit (owner): generate CD/vinyl print kits from the album cover with Google's Gemini image model ("Nano Banana"; confirm the exact model at build time). Shown as Coming soon for now. Every AI design carries a permanent small line, "AI image generation was used for this design", everywhere it shows. Build notes: the API key stays on the worker, generation is server-side, with a per-account limit (it costs money per image).
- iOS Untitled converter: ON HOLD (owner) after the Apple 5.2.3 review risk (GM's assessment).
- Desktop: stays beta behind a subscription, $9.99 sale on hold (owner confirmed). Do not build the gate yet.
