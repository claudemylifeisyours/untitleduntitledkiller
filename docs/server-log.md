# Server log

Every worker deploy (backend/token-server, which also serves web and phone web) goes here, newest first.
Deploys before 2026-12-07 are not listed: see git history and the wrangler dashboard.

## Waiting to go up

| Branch | Commit | What | Migrations | Blocked on |
|---|---|---|---|---|
| fx-pricing | 0c069d4 | New plans (Listener 100 GB, Artist 250 GB, Producer 500 GB, Collective 1 TB/5 seats, Label 3 TB/15 seats), cuts by tier, admin panel labels. Existing accounts keep what they have. | none | full regression + owner OK |
| fx-dawlaunch | (branch head) | Launcher works with sync off (server part) | none | full regression + owner OK |

## Deployed

| Date | Branch | Commit | What | Migrations | Version ID |
|---|---|---|---|---|---|
