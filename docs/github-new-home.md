# Compass Music Player — new GitHub home

Repo: `claudemylifeisyours/untitleduntitledkiller` (private).
The old account `apollossandbox` was suspended. This repo starts **clean**: current code, no binary
history, and the app no longer uses GitHub as a file host — so the suspension cannot happen again.

## What stops the ban happening again
1. **No binaries in git.** `installer/`, `*.exe`, `*.dmg`, `*.zip`, `desktop/dist/` are git-ignored.
   A CI check (`.github/workflows/no-big-files.yml`) fails any push that adds a file over 25 MB.
   (The old repo committed an 85 MB installer on every build — that is the likely cause.)
2. **Installers live in Cloudflare R2, not git.** The build and hotfix workflows upload
   `Compass-Setup.exe`, `latest.json` and the page files to R2 (`node desktop/r2-publish.js`),
   and commit only text. Nothing large ever enters the repo.
3. **The installed app never touches GitHub.** `desktop/main.js` (the updater) and the worker now
   read the installer, the update feed and hotfix files from Compass's own worker at
   `https://compass-tokens.compassmusicplayer.workers.dev/dl/...`, served from R2. No
   `raw.githubusercontent.com`, no `api.github.com`. The repo is code only.

## Secrets to add (you do this once)
GitHub → the repo → **Settings → Secrets and variables → Actions → New repository secret**:
- **ONLINE_JSON** — the full contents of `desktop/online.json` (sign-in config; never committed).
- **CLOUDFLARE_API_TOKEN** — a Cloudflare token with **R2 write** (Workers R2 Storage: Edit) for the
  `compass-files` bucket. The build/hotfix workflows use it to upload to R2.
- **CLOUDFLARE_ACCOUNT_ID** — your Cloudflare account id.

## Branch protection (source-control emphasis)
GitHub → **Settings → Branches → Add rule** for `main`:
- Require the **No big files** status check to pass before merging.
- Optionally require a pull request before merging (keep yourself as admin so you can still push
  directly when you want).
- Keep the repo **private**.

## First release on the new home (what Claude does once secrets are set)
1. Build the Windows installer (Actions → Build Windows installer). It uploads to R2; no binaries in git.
2. Confirm `https://.../dl/latest.json` shows the new version and `live.shell === installerShell`.
3. New installs and updates flow from Cloudflare. Done.

## Carried over separately (feature branches to re-land on this repo)
- Feed identity + cuts (de-X), desktop widgets, and voice/video calls — these live on their own
  branches; Claude re-applies them here after the clean import.
