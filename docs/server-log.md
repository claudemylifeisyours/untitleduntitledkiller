# Server log

Every worker deploy (backend/token-server, which also serves web and phone web) goes here, newest first.
Deploys before 2026-12-07 are not listed: see git history and the wrangler dashboard.

## Waiting to go up

| Branch | Commit | What | Migrations | Blocked on |
|---|---|---|---|---|
| alexis-0.2 | (this commit) | Offline outbox guard: `/v1/cloud/edits` now remembers acked op ids for 10 min (`d.acked` in edits.json) so a resend after a lost response is dropped even once the desktop has acked+removed the op (stops non-idempotent ops — importTrack, newProject/newFolder — doubling). For Gizmo's iOS Edits outbox (offline-first). cloud.js only; no routes, no schema. | none | full regression + owner's deploy go (worker deploys gated during Alexis) |

## Deployed

| Date | Branch | Commit | What | Migrations | Version ID |
|---|---|---|---|---|---|
| 2026-12-08 | alexis-0.2 (fx-pricing, fx-dawlaunch, fx-msgsong, fx-addas, fx-nomovie, fx-altops, fx-albfold) | e8b874c | Alexis 0.2 server batch, deployed together from alexis-0.2 after the 0.2 merge + full regression. New plans and tier cuts; Launcher with sync off; web Messages song sends; add-to-library `as` target; Movie theme cut (web/phone default Crystal); alt-version batch ops (moveToAlt/moveFromAlt/linkAlt/unlinkAlt); album folders (`album:true`, `mode:'folder'` share add). | none | 628ee06e-e922-4f74-a10b-551fd4ae0ae7 |
