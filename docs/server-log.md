# Server log

Every worker deploy (backend/token-server, which also serves web and phone web) goes here, newest first.
Deploys before 2026-12-07 are not listed: see git history and the wrangler dashboard.

## Waiting to go up

| Branch | Commit | What | Migrations | Blocked on |
|---|---|---|---|---|
| alexis-0.2 | (this commit) | setDesign edit op carries design versions (`alts`) and vinyl origins (`vo`): cloud.js validates them, mobile.js applies them. For iOS design versions sync. | none | full regression |

## Deployed

| Date | Branch | Commit | What | Migrations | Version ID |
|---|---|---|---|---|---|
| 2026-12-12 | alexis-0.2 | 4b9bdad | Free song storage applies to every account (049 had marked every pre-release account founder, which switched it off for all). Worker tests passed. | none | a24c4742-b164-43b2-a60a-9a094f9cbe16 |
| 2026-12-12 | alexis-0.2 | 5643402+ | Everything that was waiting: offline outbox guard, Tester plan, iPhone CD Creator setDesign, web CD Creator, six-plan subscriptions + billing, free unlimited song storage until launch. Worker tests passed in CI first. Deployed from the session with the environment's Cloudflare key. The first upload (6324f8b3) switched workers.dev off because wrangler.toml has custom-domain routes; installed apps call workers.dev, so `workers_dev = true` was added and redeployed about a minute later. | **048-tester**, **049-subscriptions** applied | 52e3eb05-201a-43c5-bf7e-3c5f2acd028a |
| 2026-12-08 | alexis-0.2 (fx-pricing, fx-dawlaunch, fx-msgsong, fx-addas, fx-nomovie, fx-altops, fx-albfold) | e8b874c | Alexis 0.2 server batch, deployed together from alexis-0.2 after the 0.2 merge + full regression. New plans and tier cuts; Launcher with sync off; web Messages song sends; add-to-library `as` target; Movie theme cut (web/phone default Crystal); alt-version batch ops (moveToAlt/moveFromAlt/linkAlt/unlinkAlt); album folders (`album:true`, `mode:'folder'` share add). | none | 628ee06e-e922-4f74-a10b-551fd4ae0ae7 |
