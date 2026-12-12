# Ports: desktop features for every client

Owner (2026-12-07): what the desktop gets, every client gets, **iOS first** (Gizmo), then web and phone web.
Each row: the feature, where it lives on desktop, its server contract, and its state per client.

| Feature | Build | Desktop | Server contract | iOS | Web |
|---|---|---|---|---|---|
| Share a local album by link (own editable copy, never live) | 0.2 | done (bh-sharealbum; receiver: fx-albfold) | final, below | Add to Albums / Projects done (as); universal links not started | done (fx-albfold, waiting for deploy) |
| Album folders (make, rename, drag in and out) | 0.2 | done (fx-albfold) | final, below (folder cols in the library doc) | waiting | shown in Albums (fx-albfold, waiting for deploy); editing album folders on web: later |
| Share an album folder by link | 0.2 | done (fx-albfold) | final, below (`mode:'folder'`) | waiting | receive: done (fx-albfold, waiting for deploy); share from web: later |
| APM versions (list, milestones, tags, restore) | 0.2 | in progress (fx-apm) | local only for now; cloud backup later | read-only view later | later |
| Editor: trim, split, key and tempo, even out loudness | 0.2 | done (fx-editor) | new version upload (existing); see Contracts › Track editor | on hold: owner cut the iOS editor (2026-12-07), until the owner reopens it; contract written | done in src/mobile.js (fx-editor): trim, split, key and tempo, one-song loudness; not deployed |
| Content Drawer (after its big overhaul), paid plans only | 0.5 | overhaul not started | to write (paid check on every route) | 0.5, locked for free accounts | waiting |
| Songs in Messages: own songs whole + share card; bought songs as a 30 s preview with Store link; Play the whole song for owners | 0.2 | done (fx-msgsong) | text format `Preview · <title> · <artist>\n<api>/app#/album/<release>` | done (51a4e0a, 4694a30, b8c04b0) | done (fx-msgsong, waiting for deploy) |
| Movie theme cut; Crystal is the default theme | now | done (fx-nomovie) | profile/share `skin` no longer takes `dk`; a saved or sent `dk`/`movie` comes back as `crystal` | iOS session handles it | done (fx-nomovie) |
| Storage meters (cloud used of the plan, everywhere it matters) | 0.2 | done (fx-meters) | existing `GET /v1/cloud`; no new routes. Contract below | waiting | done (fx-meters, waiting for deploy) |
| Controls: keybinds in Settings, Notifications tab switch, Credits | 0.2 | done (fx-controls) | none: local settings only (contract below) | Credits text and the Notifications switch apply; keybinds only for a hardware keyboard on iPad | waiting (same page as desktop: works once the web build takes index.html) |

## Contracts

### Share a local album by link (own editable copy, never live), Alexis 0.2 (final)
- Sharer: `POST /v1/shares {kind:'project', ref:<album id>, mode:'project', album:true, title, artist, cover:'art:<id>', logo?, items:[{id, title, key, dur, ext?, d?}]}`. Every `key` (and the cover) must be in the sharer's cloud first (`409 {missing:[keys]}` otherwise). Response `{share:{id, url, mode:'project', album:true, allowAdd:true, allowDownload:true, ...}}`. `album:true` marks a local album's link (Store albums can never be shared).
- Receiver (signed in): `GET /v1/shares/:id/add` → `{kind, title, artist, count, album?, projects:[...]}`. Then `POST /v1/shares/:id/add {mode:'album', as:'album'|'project'}`: a full independent copy (songs in order, discs, covers, logo, details; files copied into their own cloud and counted against their storage; `413` when it doesn't fit, `402` with no cloud plan). `as:'album'` → the new col has `mine:true` (Albums); `as:'project'` → a project. Without `as`: Albums when the link is an album link. Response `{ok, mode, colId, tracks:[ids], added, bytes, edits:[ops]}`; the same add twice returns the first result with `already:true`.
- Where the copy shows: a library kept by a computer gets edit-log ops (`newProject`, `setCover`/`addCover`, `setLogo`, `setProjectMeta`, `addDisc`/`renameDisc`/`moveTrackDisc`, `importTrack`) in `GET /v1/cloud/edits` (apply them to your copy of the library as the web app does: `r.edits`); a web-kept library (`by:'web'`) is changed in `library.json` directly (reload it).
- Public page and metadata: `GET /s/:id`, `GET /s/:id/meta` (`album:true`, `mode:'project'`, `allowAdd`).
- Clients: desktop (Share… on a local album; receive by pasting the link in Convert › Add to Library by link, Add it as Album/Project), web (`/app?add=<id>`: Add to Albums / Add to Projects), share page (same two buttons). iOS: has as:'album'|'project'; to do: universal links (apple-app-site-association + Associated Domains), not started.

### Album folders, Alexis 0.2 (final)
Album folders are NOT a separate `albumFolders` field: they are the same folder entries project folders already use, in `cols` of the cloud library doc (`GET /v1/cloud/library`), marked `mine:true`. One source of truth, and the folder edit ops already work for them.
- Folder: `{id, name, type:'folder', mine:true, kids:[album col ids, in order], icon?:{kind:'cover',id}|{kind:'emoji',e,color}|{kind:'glyph',g,color}, parent?, created}`. Project folders are the same with `mine` false/absent.
- An album in a folder: its col has `parent:<folder id>` and it is listed in the folder's `kids`. Albums with a `parent` are not shown loose in Albums. A folder can sit inside another album folder (`parent`). Albums (`mine`) and projects never share a folder.
- Any album can be in an album folder: local albums (`mine`, no `srvTok`) and Store albums (`mine` with `srvTok`).
- Show (a6): Library › Albums lists top-level album folders as folder cards ("Folder · N albums"); opening one lists its albums. Count albums inside folders in the section total.
- Edit (desktop now; iOS/web when built), through the edit log `POST /v1/cloud/edits {ops:[...]}`: `newFolder {col:{id, name, created, h1, h2, mine:true}}` (an empty album folder), `renameFolder {folderId, name}`, `setFolderIcon {folderId, icon}`, `moveIntoFolder {colId, folderId}`, `moveOutOfFolder {colId}`, `disbandFolder {folderId}`. Deleting an album folder is `disbandFolder` (the albums stay, moved to where the folder was); album folders never use the trash. The desktop refuses a project into an album folder and a folder into itself.

### Share an album folder by link, Alexis 0.2 (final)
- Sharer: `POST /v1/shares {kind:'folder', ref:<folder id>, album:true, title, cover?, items:[{id, title, key, dur, g}], folder:{groups:[{id, title, artist, cover:'art:<id>'|null, rel?}], icon}}`. Each item's `g` is the index of its group. A local album is a group with songs; a Store album is a group with `rel:<release id>` and no songs (never shared, only linked). `album:true` turns Add and Downloads on by default and marks the link (`album:true` in the share and in `/meta`).
- `/s/:id/meta` groups: `{n, title, artist, cover, store?:'<api>/app#/album/<rel>'}`.
- Receiver: `GET /v1/shares/:id/add` → `{kind:'folder', album:true, folder:{album, groups:[{title, artist, songs, store?, rel?}]}, ...}`. `POST /v1/shares/:id/add {mode:'folder'}` → every local album becomes the receiver's own copy (songs, cover, details) inside a NEW folder of the same name (album folder for an album folder link, project folder for a project folder link). Response `{ok, mode:'folder', folderId, album, cols:[new album ids], tracks, added, albums, store:[{title, artist, rel, url}], bytes, edits}`; Store albums come back in `store` for the client to show as Store links. Ops written: `newProject`(mine) ×N, `setCover`, `setProjectMeta`, `importTrack`, then `newFolder {col:{..., mine:true}}`, `setFolderIcon` (emoji/glyph icons), `moveIntoFolder` ×N. Same storage rules and idempotency as album copies. `400` if the link is not a folder link, `400` when only Store albums are in it.
- Clients: desktop (Share… in an album folder's menu; receive by pasting the link in Convert), web (`/app?add=<id>`: Copy this album folder), share page (Get a copy of this album folder; Store albums show Open in the Store). iOS: waiting. Not copied yet: discs of the albums inside a folder link (each copy is a single tracklist).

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

### Controls (keybinds, Notifications tab switch, Credits), Alexis 0.2
No server routes. Everything is a local setting in `S.prefs` (kept on the device, not synced).
- **Keybinds** (`index.html` › `KM_DEF`): each shortcut has an id, a label, default keys and where it works. `S.prefs.keys = { <id>: ['Ctrl+K', ...] }` holds only the ones that differ from the default; `[]` means "not set". Keys are named by position (e.code): letters `A`–`Z`, digits, `F1`…, `Space`, `Left/Right/Up/Down`, `Home`, `End`, `Delete`, `Backspace`, `Minus`, `Equal`, `BracketLeft/Right`, `Slash`, `Comma`, `Period`, `Semicolon`, `Quote`, `NumAdd`, `NumSub`; modifiers in the order `Ctrl+Alt+Shift+` (Ctrl also means Cmd). Rules every client keeps: nothing fires while typing in a text field (Save is the one exception); Enter never plays or pauses; Tab and Esc can't be bound; a key two shortcuts share where both work at once needs "Use it here" (it is removed from the other). iOS: only for iPad with a hardware keyboard (UIKeyCommand), same ids and names; no work for iPhone.
- **Notifications tab** (Library › Notifications, collaboration notifications): `S.prefs.libNotifs === false` hides it; on by default. iOS and web show the same switch wherever they show that list.
- **Credits** (Settings › About › Credits), word for word and in this order, as titled sections (the heading, then the names under it): "Created by": "Idris A. West and Aiden Smith (truly tamed)"; "Lead Developer": "Idris A. West"; "Lead Cuck Coder": "Idris A. West"; "Compass Founders": "Idris A. West and Sean Brady (Kid Scarz)"; "Creative Directors": "Idris A. West and Sean Brady (Kid Scarz)"; "Lead Message Spammers": "Sean Brady, Idris A. West"; "Lead Liquid Glass Hater": "Aiden Smith"; "Motivational Speaker": "Alexis"; "Music Manager Lead": "Aiden Smith"; "Guy Who Initially Came Up With This Shit": "Aiden Smith"; then, with no heading: "Robert Wade (Sxteen Ways)", "Gizmo", "The GM", "Cosmo"; then "Shout-out to Dris's Dad, Jesse and Milo" last. No other credit lines. About keeps "Made by sxteen ways and trulytamed." iOS: the same lines, in the same order, in its About screen.

### Signed stream links `/v1/s/` — iOS cover-cache contract (owner note via Gizmo, 2026-12-08)
`streamLink(env, rel, name, uid)` (`backend/token-server/src/index.js`) builds `/v1/s/<b64u body>.<hmac>` where the body is `{r:rel, n:name, u:uid, e:expiry}`. For cloud library files the caller passes `name = 'files/' + <key>` (`cloud.js`, the `/v1/cloud` link map). **Keep that `n = 'files/<key>'` shape.** iOS (`CoverCache`, ee74230) decodes the body and keys its cover cache off the file the link names (`art:<id>`), so the player island, menus and made CD/vinyl share the Library's cache and work offline. Changing `n` (prefix, or dropping `files/`) silently breaks iOS offline covers even though the link still resolves. If the shape ever has to change, tell Gizmo first.

### Release / "Export for release" zip (owner Dec 9: phone hold-Share builds this) — spec for all clients
Desktop builder: `exportDisc(cid, mode)` in `index.html`. `mode:'full'` = Export for release; `mode:'music'` = Music only. **All client-side** (JSZip, `compression:'STORE'`, saved via the `downloads` capability). Nothing comes from the server; the release SITE later reads `release.json` to build the Store listing. Helpers: `releaseName`, `releaseReadme`, `tagSong`, `coverArt`/`artBytes`, `addCD3Dx`.
- **Zip + root folder name** `releaseName(c)` = `safeName("<Artist> - <Album> (<YYYY-MM-DD>)")`, date = `c.targetDate` else created date. `safeName` strips `\ / : * ? " < > |`, trims, ≤80 chars. Zip = that + `.zip`. Music-only root/zip = `<safeName(name)> - music`.
- **Tracks/** `NN <Title>.<ext>` — `NN` = 2-digit position in tracklist order (`tlTracks(c)`). **Discs are FLATTENED**: numbering is continuous, no per-disc folders, and `release.json` has no disc field (multi-disc structure is NOT preserved — if the phone needs discs we both add a `disc` field). File = the version in use per song (`keyOf`), **original bytes, no transcode**, tags written in place by `tagSong`: WAV (LIST/INFO INAM/IART/IPRD/ITRK/ICRD/ICMT/ISFT + cover in a trailing `id3 ` APIC), MP3 (ID3v2.3 TIT2/TPE1/TALB/TRCK `n/of`/TYER/COMM + APIC), FLAC (VORBIS_COMMENT TITLE/ARTIST/ALBUM/TRACKNUMBER/TRACKTOTAL/DATE/COMMENT + PICTURE). m4a/ogg/opus ship as-is, untagged. Embedded cover = ~1000 px square JPEG q.86 (≤1.5 MB), front-cover type. Music-only: `Tracks/<Title>.<ext>`, raw, no tags.
- **Artwork/** every cover, in-use first: `Cover.<ext>`, `Cover 2.<ext>`… at the original file's resolution (GIF → first frame).
- **Instrumentals/** (full only) each instrumental raw `<Title>.<ext>`; links kept in `release.json`.
- **3D CD/** (full, non-folder; `addCD3Dx`) `<safeName(name)> CD.glb` (art baked in), `kit/` (`<panel>.png` + `kit.json` `{v,app,keys,blank?,bleed,caseType,fmt,sheets}`), `print/` (`<i> <PanelName>.png`, 300 dpi, 3 mm bleed), `preview.png`, `README.txt`. Skipped if the CD build fails; the rest still ships.
- **release.json** `{app:'Compass', kind:'release', v:1, title, artist, type, date|null, desc, tracks:[{n,title,artist}], instrumentals?:[{file,title,artist,of:[titles],n:[numbers]}]}` — what the release site reads.
- **Tracklist.txt** name / `artist · <type> · <released date>` / numbered `NN. Title  m:ss  (artist, BPM, key)  ISRC …` with credits indented / totals / instrumentals list / "Made with Compass". CRLF.
- **README.txt** `releaseReadme(c)` (license text) + optional tracklist README. **Song info.txt** = `projectInfoText(c)` (every song's info in one file).
- **Not included:** alternates, kits/sounds, DAW project files. Only Tracks, Artwork, Instrumentals, 3D CD. Masters are the originals as uploaded (not normalized to one format).

### Tester plan + APM approval (owner Dec 9) — contract for all clients
Server: `backend/token-server/src/cloud.js` + `/v1/admin/*` in `index.js`. `GET /v1/cloud` (the account info call every client already reads) adds, **only for a tester**:
```
plan: "tester",
tester: true,
tracks: { unlimited: true },                         // unlimited track uploads, live at signup
apm:    { quotaGb: 50, quotaBytes: 53687091200, status: "pending" | "active" },
testerApproved: false | true,                        // mirrors apm.status
drawerSync: <bool>,  canUpload: true,  limit: 53687091200
```
Non-testers: none of those keys appear (unchanged payload). There is no bare `GET /v1/me`; read `GET /v1/cloud`.
- **Who is a tester.** While `tester_mode` is on (admin toggle, default **off**), every new account is created `plan:'tester'` and existing free/trial accounts are backfilled to tester on next access. Paid plans are never touched. The owner turns the mode on now and off at release (admin panel › Testers, no deploy).
- **Unlimited tracks.** `canUpload` is always true for a tester; ordinary (non-`dr:`) file uploads are not count-limited. (The 50 GB is a single shared cloud ceiling in this first pass; the true split — unlimited audio pool + separate 50 GB APM pool — is the storage model v2 rework, build 0.8.)
- **APM = the Content Drawer cloud pool** (`dr:` keys). Locked until the owner approves the tester: `drawerSync:false` and drawer uploads return `403` with message "Your APM storage is waiting to be approved…". After approval, `apm.status:"active"`, `drawerSync:true`, drawer uploads work. Revoke relocks (uploaded files are kept, never deleted).
- **iOS display:** show "Tester plan"; while `apm.status==="pending"` the APM/storage meter reads "Storage activates when approved"; when `"active"`, show used / 50 GB. Track uploads: no cap shown.
- **Admin (panel › Testers):** `GET /v1/admin/testers?status=pending|approved&q=` → `{ testers:[{uid,handle,name,approved,bytes,at,by,since}], counts:{total,pending,approved}, mode, apmGb }`. `POST /v1/admin/tester {uid, ok}` approve/revoke. `POST /v1/admin/tester-mode {on}` master switch. Admin-only; worker tests in `test/testers.mjs`.

### Add to Library by link — web + iOS (owner Dec 9: "universal link conversion" on all clients; YouTube is desktop-only, permanently)
Lives in the **Convert** page (`renderConvert` / `cp*` in `backend/token-server/src/mobile.js`; `cpLinkGo` dispatches). Three link types, all on the **existing worker** — no new infra. YouTube is NOT offered off desktop (it needs a local `yt-dlp`; Cloudflare Workers can't run it and a browser can't rip it). Placeholder: "SoundCloud, Untitled or Compass Music Player link". Adding requires sign-in; signed-out users get a sign-in prompt and the link is retried after (`CP.pendingLink`). Link kind toggle = `project` | `album`.
- **Compass Music Player link** (`/s/<id>`, id `[A-Za-z0-9_-]{10,12}`): `POST /v1/shares/<id>/add {mode:'album', as:'project'|'album'}`; on 400/409 retry `{mode:'single'}`. Server copies into the visitor's cloud (`addlib.js`). Then reload `GET /v1/cloud/library`. Nothing client-side to build but the request.
- **SoundCloud** (`soundcloud.com`): `POST /v1/soundcloud/peek {url}` → `{title, artist, cover, direct, tracks:[{n,pos,title,artist,page,audio?}], skipped:[…]}`. `audio`/`cover` are `/v1/soundcloud/file/<ticket>` paths (ticket-signed, 20 min, fetch directly — no auth header). **If `direct` and tracks have `audio`:** fetch each blob, make a new project (rename to `title`), set cover (fetch `cover` → `PUT /v1/cloud/file/art:<id>` → `addCover`+`setCover`), upload the songs (web uses `edAddFiles`). **Else guided:** show "download the free songs on SoundCloud, then choose them here", user picks files → same add path. `direct` depends on the worker having `SOUNDCLOUD_CLIENT_ID`+`SECRET`.
- **Untitled** (`untitled.stream`): always guided — Untitled blocks server reads. Show "open on Untitled, download, then choose the files here"; user picks the `.zip` (or loose audio). Web unzips client-side via native `DecompressionStream('deflate-raw')` (`cpUnzip`); iOS can use its own unzip. Then add as a new project/album.
- **iOS contract = the three routes above.** No server changes needed for this (routes already shipped). iOS builds the Convert-page link box + the same peek/add/file calls. Guided pickers use the iOS file picker; the SoundCloud `direct` path is fully automatic.

## APM: Project designations + Finalize & Publish (owner, 2026-12-12) — all clients, iOS priority
Additive on the existing project/album conventions. Data shapes (sync via the existing library/edits ops — no new server routes expected; flag if iOS needs one):
- **Designation** = `project.type` ∈ `single | album | ep | mixtape` (existing `KINDS`), now **user-switchable with no track-count limit** (a `single` may hold many tracks). Add `single` to the designation picker. Keep the existing auto "Song project" helper; the new Songs tab keys off explicit `type`.
- **Finalize & Publish** (separate from store Publish; NO store, NO token, NO verification logo):
  - archives the source project (existing archive flag), and
  - creates a NEW **Local album** copy: `mine:true`-style local album with NO `release`/token and NO verification seal; mark it local (proposed flag `local:true` / `fromProject:<srcId>`), editable + shareable file-to-file.
  - Routing by source designation: `album|ep|mixtape` → Albums view; `single` → the Songs sub-tab.
- **Local vs Digital albums:** Digital = store-obtained (has token/`release`) → keep verification seal + locked (no edit/redistribute). Local = uploads/imports + finalized copies → editable + shareable, no seal.
- **Navigation:**
  - Projects view: keep **Collaborations**, ADD **Songs** sub-tab filtering strictly to `type==='single'` projects (NOT tracks from multi-track projects, NOT album/ep/mixtape, NOT undesignated).
  - Albums view: **Songs** sub-tab only; omit Collaborations; reset sub-tab if arriving from Collaborations.
  - Rename the project overflow list label to **"Undesignated Songs"** (desktop done: index.html cutsHTML; playback unchanged).
- Admin: if finalized local albums ever sync, they appear as local (no release) — no new admin control needed unless shared via link (then the existing share/takedown path covers it).

> Update (owner, 2026-12-12): the existing Local vs Digital album **display** is already correct — do NOT build new display for it. Finalized Local albums reuse the current local-album card/seal behavior as-is. Only the Finalize flow + routing + editable/shareable rules are new.

> Update (owner, 2026-12-12): Designation picker already exists on desktop. Requirement for ALL clients: (a) **project creation asks the type** (Song/Single · Album · EP · Mixtape) up front, and (b) the type is **changeable later in project settings**. Single has no track limit. Mobile (web + iOS) is the gap for the create-time prompt. The Local-vs-Digital album DISPLAY is already correct on desktop AND iOS — leave it as-is on every client, no changes.

## iOS Social page: Friends / Feed / Profile (owner, 2026-12-12)

Preview: `docs/previews/ios-social-preview.html` (owner-reviewed, iterated live). No new server routes: everything below exists today.

- **Sidebar:** add **Social** under Launcher (desktop order). **Creator** goes under Messages (separate work, Cosmo).
- **Tabs:** Friends | Feed | Profile. (Sessions was cut by the owner; do not build it.)
- **Friends tab**
  - Search: `GET /v1/search?type=users&q=`. Cards carry `friend, followsYou, following, private`. Ranked server-side (exact @handle, friends, following, everyone).
  - Button states: not following → **Add friend** (`POST /v1/follow/:handle`); they follow you → **Follow back**; private + pending → **Requested** (tap to cancel: `DELETE /v1/follow/:handle`); mutual → **Friends**. A friend is exactly a mutual follow (src/friends.js).
  - Under search, ONE compact row: a requests icon with a red count, then one button **"51 Followers · 48 Following"**. The owner wants this tight: no stacked rows.
  - Requests: `GET /v1/me/requests`, `POST /v1/me/requests/:uid {action: approve|deny}` (Accept / ×).
  - Followers / Following: one screen with two tabs: `GET /v1/u/:handle/followers|following`. Header shows **@you** (avatar + chevron); tapping it closes the list and opens the Profile tab.
  - Tapping Friends / Following on a row opens a sheet: Unfollow (ends the friendship), Mute (`POST /v1/mute/:handle`), View profile.
  - Friends list: `GET /v1/me/friends`. Each row has a chat bubble that opens Messages with that person, plus ··· (View profile, Unfriend, Mute, Block).
- **Feed tab:** `GET /v1/feed?tab=following`. Following only, newest first, no For You, no ranking. Same post cards as the existing feed (text, song, release, like/reply/repost/bookmark).
- **Profile tab:** a Social profile | Artist profile switch.
  - Social: `GET/PUT /v1/me/profile` (name, bio ≤160, location, website, instagram, tiktok, birth + birth_vis, private), `POST /v1/me/handle` (+ `GET /v1/handles/:h` to check), `POST/DELETE /v1/me/avatar|banner`.
  - Artist: `GET /v1/artist/:handle`, `PUT /v1/me/artist {artist_on, artist, bio, location, website, instagram, tiktok, page}`. The artist name changes once a year (the first is free); `artist_next` says when. Pictures: `PUT/DELETE /v1/me/artist/(avatar|hero|herom|cdbg)`; herom is the phone portrait hero. `page` = { tagline, accent, featured, sections {latest, top, albums, cds, about}, cdbg }. The artist profile keeps its own bio and links, separate from the social profile.
