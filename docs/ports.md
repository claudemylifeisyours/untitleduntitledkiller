# Ports: desktop features for every client

Owner (2026-12-07): what the desktop gets, every client gets, **iOS first** (Gizmo), then web and phone web.
Each row: the feature, where it lives on desktop, its server contract, and its state per client.

| Feature | Build | Desktop | Server contract | iOS | Web |
|---|---|---|---|---|---|
| Share a local album by link (own editable copy, never live) | 0.2 | not started | to write | waiting | waiting |
| Album folders (make, rename, drag in and out) | 0.2 | not started | to write | waiting | waiting |
| Share an album folder by link | 0.2 | not started | to write | waiting | waiting |
| APM versions (list, milestones, tags, restore) | 0.2 | in progress (fx-apm) | local only for now; cloud backup later | read-only view later | later |
| Editor: trim, split, key and tempo, even out loudness | 0.2 | done (fx-editor) | new version upload (existing); see Contracts › Track editor | on hold: owner cut the iOS editor (2026-12-07), until the owner reopens it; contract written | done in src/mobile.js (fx-editor): trim, split, key and tempo, one-song loudness; not deployed |
| Content Drawer (after its big overhaul), paid plans only | 0.5 | overhaul not started | to write (paid check on every route) | 0.5, locked for free accounts | waiting |
| Songs in Messages: own songs whole + share card; bought songs as a 30 s preview with Store link; Play the whole song for owners | 0.2 | done (fx-msgsong) | text format `Preview · <title> · <artist>\n<api>/app#/album/<release>` | done (51a4e0a, 4694a30, b8c04b0) | done (fx-msgsong, waiting for deploy) |
| Movie theme cut; Crystal is the default theme | now | done (fx-nomovie) | profile/share `skin` no longer takes `dk`; a saved or sent `dk`/`movie` comes back as `crystal` | iOS session handles it | done (fx-nomovie) |
| Storage meters (cloud used of the plan, everywhere it matters) | 0.2 | done (fx-meters) | existing `GET /v1/cloud`; no new routes. Contract below | waiting | done (fx-meters, waiting for deploy) |

## Contracts

### Share a local album by link (own editable copy, never live), Alexis 0.2
Mostly built already (bh-sharemode); no new routes needed.
- Sharer: `POST /v1/shares {kind:'project', ref:<album id>, mode:'project', title, artist, cover, items, ...}` makes the copy link (`mode:'live'` is the followed kind; this item is the copy kind). The response is `{share:{id, url, mode, ...}}`.
- Receiver (signed in): `GET /v1/shares/:id/add` lists what can be added. Then `POST /v1/shares/:id/add {mode:'album'}` makes a full independent copy in their library: songs in order, discs, covers, logo, details. The files are copied into their own cloud and counted against their storage first, so a full cloud is refused before anything is copied.
- Public page and metadata: `GET /s/:id`, `GET /s/:id/meta`.
- Optional `as: 'album'|'project'` on the add call picks where the copy lands (branch fx-addas, waiting for deploy). iOS already has this (Add to Albums / Add to Projects in the link card).
- To do: desktop Library › Albums offers Share › "Send a copy"; iOS opens share links from outside Messages via universal links (apple-app-site-association on the worker + Associated Domains), not started.

### Album folders, and sharing an album folder by link, Alexis 0.2
- Album folders (make, rename, drag albums in and out; deleting a folder keeps its albums) are library structure. They sync in the existing cloud library doc: a folder entry `{id, name, albums:[album ids]}` under `albumFolders`. Exact field to be confirmed when desktop builds it; iOS reads it to show folders (a6).
- Sharing a folder reuses `kind:'folder'` shares (`folder:{groups:[{id,title,artist,cover}], icon}`). New: `POST /v1/shares/:id/add {mode:'folder'}` copies every local album in the folder into a folder of the same name in the receiver's library. Store albums in the folder are not copied; they show as Store links (`<api>/app#/album/<release>`). Not built yet; route shape to be confirmed when built.

### Delete a song (to Recently deleted) from iOS and web
Not built. Plan: a new edit-log op `{op:'trashTrack', trackId}`. The worker validates it (the song is in the account's library) and applies it to a web-kept library. The desktop applies it through its own trashTrack(), so the song goes to Recently deleted and can be restored. Cloud files are only removed when the trash is emptied, as today. Until then iOS offers Remove from project/album only.

### Movie theme cut (owner, 2026-12-07)
- `PUT /v1/me/profile {skin}` and share `skin`: allowed styles are `crystal, nightshift, glassred, unnamed, pudding, soundboard, classic`. `dk` and `movie` are accepted but stored and returned as `crystal`; old profiles saved on `dk` read back as `crystal`.
- `GET /v1/store` never returns `theme: 'dk'` on a release; the admin panel offers None, Crystal or Classic.
- Clients: default theme is Crystal; an unknown or cut skin falls back to Crystal.

### Storage meter (cloud used of the plan), Alexis 0.2
No new routes: every client reads the worker's existing `GET /v1/cloud` (signed in).
- Fields used: `bytes` (used), `limit` (the plan's bytes; binary GB, the free plan is 5 × 1024³), `tier` (`free|listener|artist|producer|collective|label`), `plan` (`trial` = the free plan; `supporter`/`custom` and the tier names otherwise), `trialEnds` (ms or null), `planUntil` (ms or null), `canUpload` (false = the plan ended). `POST /v1/cloud/remove`, `PUT /v1/cloud/library` and `GET /v1/cloud/files` answer with the same fields, so a client can update the meter from them without asking again.
- Text: **"X GB of Y GB used"** (one decimal under 10 GB, whole numbers above, MB under 0.1 GB, TB from 1024 GB), the plan's name on the right ("Free plan", "Artist plan", "· until <date>" when `planUntil`, "· free week ends <date>" when `trialEnds`), a bar, then "N GB left" and the percentage (floored; "<1%" for a sliver).
- Levels (`f = bytes / limit`): under 0.8 the accent colour; **0.8** amber (`#e6a23c`); **0.9** red-orange (`#f0703a`), note "Almost full: N GB left", and a Free up space button in the full view; **1.0** red (`#e5484d`), note **"Full. Free up space or choose a larger plan."** (no percentage). `canUpload: false` below full: "Your plan has ended, so uploads are paused."
- Full: one notice ("Your cloud storage is full. Free up space or choose a larger plan."), once, and again only after the account has been below full in between (desktop keeps the flag in the saved state, web in localStorage per account). No daily reminders.
- Free up space = the place where you remove your own files from the cloud (desktop: Manage cloud projects; web: Cloud library › Projects). Every plan has it; no compression or other storage-saving tools on the free plan.
- Cache: keep the last answer; ask again at most once a minute (app focus, opening the account card or Settings), and at once after an upload or a removal.
- Where it shows: the account card/pop-up (compact), Settings › Storage (full view; desktop also lists this computer's data folder and its size), the cloud manager, before uploads (the upload dialog shows the meter and "about X · N GB left"; a choice bigger than what is left is refused with "needs about X, but your cloud has N GB left (U of L used). Free up space or choose a larger plan." before anything starts), and the web Library's foot.
- Desktop: `mtrHTML` / `mtrRefresh` / `mtrSet` / `mtrFits` in index.html. Web: `mtrW` / `mtrWRefresh` / `mtrWSet` in src/mobile.js. Tests: desktop/test/storage-meter.e2e.js, desktop/test/web-storage-meter.e2e.js.

### Track editor (trim, split, key and tempo, even out loudness), Alexis 0.2
No new routes. Every edit is a NEW VERSION of the song; the original is never overwritten.
- Audio math is one file, `shared/audio-dsp.js` (plain functions, unit-tested in `shared/audio-dsp.test.js`). iOS ports it 1:1 or uses AVAudioEngine with the same results:
  - Trim: start rounds down, end rounds up to a sample; 3 ms fades at every cut. Split: contiguous parts, same rule.
  - Key and tempo. **Linked**: one speed changes both, like a record (semitones = 12·log2(speed)). **Separate**: speed 50 to 200 %, pitch -12 to +12 semitones, independent (time-stretch then resample).
  - Loudness: ITU-R BS.1770-4 integrated (K-weighting, 400 ms blocks, -70 LUFS absolute and -10 LU relative gates). Even out targets **-14 LUFS** (or -16, or the average of the chosen songs). Then gain, quarter-sine fades in and out, and a look-ahead limiter so peaks stay at or under **-1 dBFS**.
  - Order: trim → key and tempo → loudness → gain → fades → limiter → WAV (16-bit on phone, 16 or 24-bit on desktop).
- Save as a new version: upload the WAV to `PUT /v1/cloud/file/<new version id>` (or the multipart upload for big files, as for any song), then send edit ops
  `{op:'addVersion', trackId, version:{id, name, ext:'wav', dur, size, added, origin:'Compass Editor'}}` and `{op:'setActiveVersion', trackId, versionId}`.
  The version name says what changed, e.g. "Trimmed, 150% speed, -14 LUFS". `origin` is now kept by the worker when it is one of Export, FL Studio Export, Compass Editor, Converted, Stems, Collaboration (others are dropped); this needs the next worker deploy.
- Split: each part is uploaded as its own file and becomes a new song: `{op:'addTrack', track:{id, title:'<title> (Part n)', ext:'wav', dur, ...}}` per part, then `{op:'reorder', colId, tracks}` so the parts sit right after the song.
- Even out loudness of a project or album: one new version per checked song (`addVersion` + `setActiveVersion` each), name "Even loudness (-14 LUFS)"; undo on desktop is one Ctrl+Z (local); on other clients, undo is choosing the previous version.
- Desktop only for now: Stems (the stem splitter is native), even out loudness across a whole project, and songs over 20 minutes. The web and phone editor says so where it applies.

