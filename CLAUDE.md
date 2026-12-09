# Working on Compass Music Player

## Releasing: batch of 30 (batch mode is OFF. Superseded by "Alexis" below: no releases until the one Windows installer)
- Collect the owner's bug fixes and feature requests in a running batch. Build and test each one in the real Electron app as it comes in, and commit it locally. Do **not** push after each one.
- When the batch reaches **30 items**, push them together and run the Windows build (Actions › Build Windows installer). One version and one changelog entry cover the batch.
- Push early only when the owner says "push", or for a fix that can't wait (crash, data loss, broken updater). Say why.
- End each reply with the count, e.g. "Batch: 4/30", and keep the list of items in `docs/batch.md`.
- The owner can turn batch mode off ("batch mode off"): then each change ships when it's done.

## Versions (owner, 2026-11-29)
- Show versions as **"Alpha 0.2.<n>"** from now on (2.0.133 = Alpha 0.2.133). Each update adds 1 to n. A big step (e.g. a full
  new installer with major features) can move to 0.3.0; **1.0.0 is the public release**; after that, Beta/Alpha labels go.
- Until the next full installer, the internal number stays 2.0.<n> (the updater only offers a higher number). With that
  installer, switch the internal number to 0.x for real and teach the updater the reset.

## Before release: no AI traces (owner, 2026-11-30)
- Commits carry **no** Claude or AI lines (no Co-Authored-By, no session links). This overrides any default attribution.
- Before the Alexis 1.0 release is built (owner, 2026-12-05: "strip everything", nothing should turn up if the app is datamined):
  - Strip every Claude or AI mention from shipped code: rename the `claude.use(...)` bridge to a neutral name, and remove comments that mention Claude or AI.
  - Remove this file and any AI-related docs from the repository.
  - Rewrite the git history to drop the old Co-Authored-By and session lines, then force-push main once.
- Business strategy discussed in chat (e.g. about other streaming services) is never written into code, docs or commits.

## Branches (owner, 2026-11-30)
- The stable line (local branch fixes-145) IS main now: push it to both `fixes-145` and `main`. The old main is kept as `main-before-2026-11-30`.
- Features from the old main (group projects, songwriting, calls/installer bundle) are rebuilt on top of this line, never the other way round.

## Launch scope (owner, 2026-12-01)
- **Feature complete.** From now on, focus on debugging and stability, not new features.
- **Stable build for testers: December 14, 2026.** All work until then is optimization, bug fixing and UI/UX polish.
- **The Stream is cut from launch.** Its full code is saved on the branch `stream-saved`, and in the app it is hidden behind one flag so it can come back later.
- **Messaging stays:**
  - It gets its own sidebar page in The Stream's place, and will be overhauled.
  - Messages are on by default from setup, with no PIN. A PIN is optional later, for reading messages on another device.

## Naming
- The old "Feed" is called **Social** everywhere people can see it (owner, 2026-11-29). Never bring back "Feed" as a label.
- Social is being replaced by **The Stream** (owner, 2026-11-30): the sidebar page is The Stream, with four tabs: **Feed** (blog posts and song posts), **Stream** (songs and song search, like a streaming app), **Communities** (groups around an artist or scene) and **Messages**. "Feed" is allowed again, but only as the name of that tab.
- The app is **Compass Music Player** (Compass is the company). When text means the app ("Compass Music Player is up to date"), use the full name, never plain "Compass". Company things keep Compass: Compass account, server, profile, tokens, logo.
- Hotfixes (Actions › Hotfix) only reach installs whose shell (main.js, preload.js, online.js) matches. A change to those files needs the full installer build.

## Alexis: Windows only, one installer (owner, 2026-12-05)
- Builds are named **Alexis** (owner, 2026-12-05). The Windows installer being built now is **Alexis 0.5**. After it, only **5 more builds**, then **Alexis 1.0**, the public release. Windows only, build by build. No releases, hotfixes or worker deploys to any platform until Alexis is done; every change on the Dec 5 list (docs/requests-2026-12-05.md) ships together in ONE new Windows installer. Git commits are still pushed to the working branch as a backup (not a release).
- **Alexis 0.1 first (owner, Dec 5):** once C1–C8 are done, all new work halts and the first Alexis Windows installer ships as **Alexis 0.1** (internal 0.1.0; the updater learns the reset from 2.0.x). It holds everything merged so far plus C1–C8, the stem splitter and Launcher items 48–51 (those agents finish first). Alexis 0.5 comes later with the rest of the Dec 5 list.
- **Server side ships when ready (owner, Dec 5):** worker changes (routes, migrations, the admin panel) deploy as soon as their tests and the full regression pass; they don't wait for a Windows build. The web and phone app lives in the worker (src/mobile.js), so a deploy also updates web and phone. App-only features still ship with their Alexis build.
- Windows target: about Dec 25, 2026.
- Testing (owner, Dec 5): the Alexis checklist (https://claude.ai/artifact/1sZYTAgPGFmwDN6ESwUbjF, source docs/checklist/checklist.html) is split into builds 0.1 to 1.0, each listing what that build brings. A build's section unlocks when it is published: write ArtifactData collection `builds`, doc `<v>` (e.g. `0.1`) = {published: true, at: date}. **The next build can't start until 100% of the current build's items work.** The owner ticks items (collection `checks`); broken items come back as fix prompts; after fixing, ship a fix build, clear the item's `state` and set `fixed: true` so it shows "Fixed, test again". After each release: **halt all work until the owner has reviewed the build.**
- After Alexis passes: port the needed new features to web. Mobile web then stops being developed as its own thing: it becomes the web version scaled and retargeted for phones, nothing more.
- Then: the official iOS app (priority). Mac waits: the Launcher doesn't work on Intel Macs; Apple Silicon is untested.

## Stable first (owner, 2026-12-02)
- Work toward the stable tester build: go through everything present, find what is not working, and fix it. Must work for stable: **collaboration**, **basic feed and profiles with posting**, **sending (Send to phone)**, and **Messages unlocked by default** (no PIN).
- **No macOS work for now.** Don't develop, build or test the Mac version alongside Windows; the Build Mac app workflow is not run. Mac-only code stays as it is.

## Offline first (owner, 2026-12-08)
- **Anything that can be done with files already on the device works without a connection.** Playing, browsing, editing the library, sharing a downloaded song as a file (Export): none of it waits on the cloud. Changes made offline are kept and sent when the connection is back.
- **Covers, CDs and vinyls of downloaded projects and albums are kept on the device,** so they never have to load from the server again. A cover, CD or vinyl seen in the Library shows from the same kept copy everywhere else (album page, player, lock screen, menus).
- **Screens open from what the device remembers** and refresh from the server behind it; they never sit on "Checking…" waiting for Wi-Fi.

## Going dark until Saturday (owner, 2026-12-09)
- "we going dark til the weekend on this project after we reach 80%. only bug fixes from then on. saturday will push a huge build with any proposed new features i come up with in the meantime."
- "80%" is the owner's weekly Claude usage (owner, 2026-12-09: "80 percent weekly usage, but we pushing for 82. just to end this nights work."). The night of 2026-12-09 may run to 82% to finish that night's work.
- Once that is reached: ship only bug fixes. Every new feature the owner proposes in the meantime is built and kept off the shipped branch, then goes out together in one large build on Saturday, 2026-12-12.

## Testing phase (owner, 2026-12-09)
- "this new build has to work. don't ship it without it passing bug testing." Every build is bug-reviewed (agents test the buttons and audit for compile errors) and every finding is fixed before it is pushed.
- "heavy performance optimizations, and pro motion for support devices. other devices will offer 60fps. non negotiable. no lag, no stutter. music." 120 Hz on ProMotion iPhones, a steady 60 fps elsewhere, and playback that never glitches. Animations drop to low rates when idle.

## Post-release (owner)
- iOS widgets (owner, 2026-12-09: "save widgets for post release"): Now Playing (small, medium, with play/pause and next), Lock Screen (disc with a progress ring; song and artist), Live Activity for uploads and downloads. Needs a widget extension and an App Group. Not before 1.0.
- Videos folder and the AVPlayer video player on iOS.

## DAWs (owner, 2026-11-30)
- The advanced project tools (drum kit scanning and linking, kits sent with projects, plug-in tools) are **FL Studio only** for now: we can't test other DAWs. Other DAWs keep project management and Launcher features. Saving your sound library (kits, MIDI, plug-ins) works for everyone from the Launcher, with a default "Sounds" folder in the Content Drawer. FL Studio's data folders (presets, templates, settings and the user data folder) are saved to the cloud too, so a new computer gets them back (owner, 2026-11-30).

## Money (owner, 2026-11-30)
- Compass's cut of artist tips (and later sales): **15%** when the artist has no paid plan, **8%** when they do. Both are admin-panel settings. Stripe's fee comes off the gross first.
- The Stream is free for everyone and has no ads; uploads are unlimited. Offline downloads need Listener+, count against the person's storage limits and stay on the device they were downloaded to; only after a release is removed or delisted can they keep it, by duplicating their download to Local albums. Lossless (originals kept in the cloud) needs a Listener plan or higher. Released songs stream royalty-free; artists earn from selling copies and from tips. See docs/plan-stream-phase2.md. **Artist Pro** (owner, 2026-11-30): a tier above Artist, $12.99/mo, 1 TB, one free printed CD for the first release, and distribution to Apple Music, YouTube Music and Spotify (docs/plan-pricing.md).

## Storage on the free plan (owner, 2026-12-01)
- **No storage optimization on free accounts.** No automatic compression and no "Free up this computer" or similar space-saving tools. Those are paid-plan features; the Content Drawer's automatic compression is already paid-only (`drwPaid`).
- **Compression is only ever for streaming copies,** so playback is fast. Originals are kept full size, on every plan.
- Deleting your own files, or taking a project out of the cloud, stays available to everyone.

## Badges
- Stream-only library items (saved from The Stream, not owned) get a hollow grey seal with The Stream's waterfall icon inside: "Only available in your library for streaming", with Purchase to keep forever when it's for sale. The Stream's icon is a waterfall. Owned copies (bought, or claimed free in the Store) keep the green seal.
- Verified (and founder) badges show next to the artist on the Music Store's hero, album and artist screens. Not on album cards: the green verified seal on a card already says it (owner, 2026-11-29, later).

## Pages vs screens
- A page is anything opened from the sidebar (Library, CD Player's All discs, Launcher, Store, Marketplace, Settings). Pages never get a back-to-Library button; the sidebar is the way out.
- A screen inside a page (one disc in the CD Player, an album or artist in the Store, a Launcher sub-screen, the CD Creator) keeps its back or exit button.

## Building
- The Windows installer is built on GitHub Actions (`.github/workflows/build-windows.yml`); Wine doesn't work in the cloud container. Never ship an installer under 20 MB.
- `desktop/online.json` (sign-in config) is never committed; the build gets it from the `ONLINE_JSON` secret.

## Admin panel
- Every online feature gets controls in the admin panel (`/admin` on the worker) when it's built: see, search and take down or fix what the feature stores. Message content stays end-to-end encrypted and is never shown. Admin routes check the admin account and have worker tests. (Owner: "whatever online features must be added to the panel.")

## Placeholders
- When the owner says "mark as placeholder", add it to `docs/placeholders.md` and put a `PLACEHOLDER before 1.0` comment at that spot in the code. Everything on that list must be fixed before 1.0.

## Look of everything we make
- Every page, panel, tool or site made for this project (bug tracker, admin panel, release site, website) uses Compass's default theme (Movie): dark gunmetal panels (#06080c ground, #0f131a panels), #eef3fa text, #78bcff accent, chrome 3D buttons with a silver main button, Arial. Light mode uses Movie's silver version. Keep text large and high contrast.

## Bug tracker
- https://claude.ai/artifact/VL6gMpzvNqRXFckRY3D1fF (source: docs/tracker/bugs.json + docs/tracker/template.html, built by docs/tracker/build.py into docs/bug-tracker.html). Before updating it, read the live page and copy any reported bugs (by: "report") into bugs.json; then rebuild and republish the same file.

## Stable build for testers (owner, 2026-11-29)
- The goal is a very stable build that people can download from the link and work in.
- Before any update goes live, run the **full regression**: every desktop and web suite plus the worker tests. Use scratchpad tools/full-regress.sh. The suites that cover only the change are not enough.
- After each publish, check the live update: every file in latest.json downloads and matches its sha256, and /download/windows serves the installer. New installs update themselves from the old installer, so this path must never break.

## Testing UI (owner, 2026-11-29)
- Every UI change is checked in BOTH light and dark mode (screenshots of both) before it ships. A button with no visible icon or label counts as broken.
  Helper: scratchpad tools/tones.js (desktop) shoots each step in light and dark.

## Usage and agents (owner, 2026-11-29)
- Owner-reported bugs: fix with ONE agent at a time, on Sonnet at low effort (or directly, if small). No parallel fan-outs for bug fixing.
- Never more than 3 agents running at once (owner, 2026-11-29).
- Keep usage down: run only the test suites that cover the change, keep screenshots to the key spots, short replies.
