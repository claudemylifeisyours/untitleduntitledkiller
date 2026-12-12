# Server log

Every worker deploy (backend/token-server, which also serves web and phone web) goes here, newest first.
Deploys before 2026-12-07 are not listed: see git history and the wrangler dashboard.

## Waiting to go up

| Branch | Commit | What | Migrations | Blocked on |
|---|---|---|---|---|
| alexis-0.2 | (this commit) | Offline outbox guard: `/v1/cloud/edits` now remembers acked op ids for 10 min (`d.acked` in edits.json) so a resend after a lost response is dropped even once the desktop has acked+removed the op (stops non-idempotent ops — importTrack, newProject/newFolder — doubling). For Gizmo's iOS Edits outbox (offline-first). cloud.js only; no routes, no schema. | none | full regression + owner's deploy go (worker deploys gated during Alexis) |
| alexis-0.2 | (this commit) | Tester plan (owner Dec 9): `tester_mode` master switch (admin, default off) grants every new account the Tester plan — unlimited track uploads + 50 GB APM (Content Drawer) storage locked until the owner approves the tester in the panel. Existing free/trial accounts backfill on next access. `GET /v1/cloud` gains tester/tracks/apm fields (see docs/ports.md); admin routes `/v1/admin/testers`, `/v1/admin/tester`, `/v1/admin/tester-mode`; new admin panel › Testers page, installable as a phone app (`/app/admin.webmanifest`). cloud.js + index.js + admin.js. Tests: test/testers.mjs. | **048-tester** (adds cloud_users.tester, apm_ok, apm_at, apm_by) | full regression + owner's deploy go. **After deploy: apply migrations-048-tester.sql, then switch tester_mode ON in the panel.** iOS testing is waiting on this. |
| alexis-0.2 | 87e419c | iPhone CD Creator: `setDesign` edit op on /v1/cloud/edits (a project's whole CD/vinyl design; 400 KB cap); web library applies it; worker tests in run.mjs. Desktop's apply ships with its Alexis build. | none | owner said go 2026-12-12; needs a deploy from a machine with the Cloudflare token |
| alexis-0.2 | (this commit) | Web CD Creator (desktop-width browsers): a Creator sidebar page in the web app (src/creator-web.js, wired in mobile.js): Simple mode, CD100 and vinyl, 8 layouts, Photo/Text/Background/Song list tools, flat view with CD100 guides, 3D preview; saves through `setDesign`, pictures as `cdimg:<id>`. Phones get a notice (iPhone app / computer). `/v1/cloud/edits`: a new `setDesign` replaces the one still waiting for the same project. Worker tests in run.mjs. | none | ships with the setDesign deploy above |
| alexis-0.2 | b6efd29 | Six-plan subscriptions + billing (already in the branch) | **049-subscriptions** | ships with this deploy: apply migrations-049-subscriptions.sql |
| alexis-0.2 | (this commit) | Free unlimited song storage until launch (owner, Dec 12): every non-founder account; songs, covers, designs and the library list are unmetered and an ended trial still uploads songs; Content Drawer and DAW files stay metered. Settings key `freetracks`, ON by default; admin panel › Testers has the switch (turn OFF at App Store launch: accounts go back to plain Free). `freeTracks` in GET /v1/cloud. | none | owner's go (given 2026-12-12) |

## Deployed

| Date | Branch | Commit | What | Migrations | Version ID |
|---|---|---|---|---|---|
| 2026-12-08 | alexis-0.2 (fx-pricing, fx-dawlaunch, fx-msgsong, fx-addas, fx-nomovie, fx-altops, fx-albfold) | e8b874c | Alexis 0.2 server batch, deployed together from alexis-0.2 after the 0.2 merge + full regression. New plans and tier cuts; Launcher with sync off; web Messages song sends; add-to-library `as` target; Movie theme cut (web/phone default Crystal); alt-version batch ops (moveToAlt/moveFromAlt/linkAlt/unlinkAlt); album folders (`album:true`, `mode:'folder'` share add). | none | 628ee06e-e922-4f74-a10b-551fd4ae0ae7 |
