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
| Folder deck: Demos and Videos (locked), songs in folders, deck edits as ops | 0.2 | done (deck-ops) | final, below (Deck): `setDeck`, `newDeckFolder`, `renameDeckFolder`, `deleteDeckFolder`, `moveToDeckFolder`, `c.deckOf` | waiting (docs/ios-drift.md sections 3 and 4) | done in src/mobile.js (deck-ops), not deployed |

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

### Deck (the folders under a project's tracklist), Alexis 0.2 (final)
The project's pill row and the folders in it. Everything is on the project col in the cloud library doc (`GET /v1/cloud/library`); changes go through the edit log (`POST /v1/cloud/edits {ops:[...]}`, each op also has `id` (4 to 40 of `A-Za-z0-9_-`) like every op). The desktop sends these too now, so a change on the computer reaches the phone, web and iOS through the log before its next library upload. The worker's `deckApply` (`backend/token-server/src/cloud.js`) is the reference; the desktop (`deckApplyOp` in index.html) and the web (`dkApply` in src/mobile.js) apply them the same way.

Data on the project col:
- `deck: {f: [folder ids, at most 6, in order], open: {id: true}}`. No `deck.f` means the default row `['~m.tr.un', '~m.tr.in', '~m.tr.al', '~m.tr.de', '~m.tr.vi']`. `open` is per-device UI state; iOS may keep it locally.
- Locked ids (never renamed or deleted, only taken off the row with `setDeck`): `~m.tr.un` Undesignated (`c.cuts`), `~m.tr.in` Instrumentals (`c.inst`), `~m.tr.al` Alternates (`c.alt`), `~m.tr.de` **Demos**, `~m.tr.vi` **Videos**.
- `~m.mt.<cv|cd|vy|kt|mk|pf>`: Content Drawer Materials folders (files only, desktop grid). Any other id is a folder of your own in `c.drawer.folders [{id, name, p}]` (id 1 to 24 of `A-Za-z0-9_-`). It holds songs (below) and, on the desktop, files.
- **`deckOf: {songId: folderId}`** (new): a song filed in Demos, Videos or a folder of your own. The song **stays in `c.cuts`**, so older clients still list it under Undesignated. New clients show it in its folder and leave it out of the Undesignated pill. An entry only counts while the song is in `c.cuts` (not on the tracklist) and the folder exists; otherwise the song is plain Undesignated.
- Pill order and what shows: `deck.f`, skipping Undesignated when `cutsHidden` (or the local Undesignated-off setting), Instrumentals when `instHidden` (or Instrumentals off), and folders of your own that no longer exist. Counts: Undesignated = `c.cuts` minus the tracklist minus songs in `deckOf`; Demos/Videos = songs whose `deckOf` is that id; a folder of your own = its songs (plus its files on the desktop).

Ops (exact bodies; anything else is dropped, a bad op refuses the whole batch with 400):
```json
{"id":"w1a2b3c4","op":"setDeck","colId":"p1","f":["~m.tr.un","~m.tr.in","~m.tr.al","~m.tr.de","~m.tr.vi","f9x2k1"]}
{"id":"w1a2b3c5","op":"newDeckFolder","colId":"p1","folderId":"f9x2k1","name":"Stems"}
{"id":"w1a2b3c6","op":"renameDeckFolder","colId":"p1","folderId":"f9x2k1","name":"Stem mixes"}
{"id":"w1a2b3c7","op":"deleteDeckFolder","colId":"p1","folderId":"f9x2k1"}
{"id":"w1a2b3c8","op":"moveToDeckFolder","colId":"p1","trackId":"t7","folderId":"~m.tr.de"}
{"id":"w1a2b3c9","op":"moveToDeckFolder","colId":"p1","trackId":"t7","folderId":null}
```
- `setDeck {colId, f}`: replaces `deck.f` (keeps `open`). `f`: an array of at most 6 ids, each a locked id, `~m.(tr|mt).xx` or a plain id (1 to 40 of `A-Za-z0-9_-`); repeats are dropped. Refused: not an array, more than 6, a bad id, no `colId`.
- `newDeckFolder {colId, folderId, name}`: the client makes `folderId` (1 to 24 of `A-Za-z0-9_-`). Adds `{id: folderId, name, p: null}` to `c.drawer.folders` (creating `c.drawer = {v:1, at:0, folders:[], items:{}, ups:[]}` if missing) and appends it to `deck.f` (starting from the default row when there is none) if the row has fewer than 6. Name trimmed, at most 60 characters, not empty. Already there: nothing.
- `renameDeckFolder {colId, folderId, name}`: same name rules. Refused (400 "Undesignated, Instrumentals, Alternates, Demos and Videos can’t be renamed or deleted") for a locked id; a `~` id is refused anyway.
- `deleteDeckFolder {colId, folderId}`: removes the folder; its songs go back to Undesignated (their `deckOf` entries go; they are still in `c.cuts`); its files (`c.drawer.items[*].f`) and subfolders (`p`) move to where the folder was (the drawer's root for a deck folder); it leaves `deck.f` and `deck.open`. Locked ids refused as above.
- `moveToDeckFolder {colId, trackId, folderId}`: `folderId` null or `~m.tr.un` = plain Undesignated (into `c.cuts`, `deckOf` entry removed); `~m.tr.in` / `~m.tr.al` = into `c.inst` / `c.alt` (like `moveToInst` / `moveToAlt`); `~m.tr.de`, `~m.tr.vi` or a folder of your own = into `c.cuts` with `deckOf[trackId] = folderId`. Every case first takes the song off the tracklist (`tracks`, `discOf`), `cuts`, `inst` and `alt`. A folder that does not exist (deleted meanwhile): nothing. The song must be in the library.
- The older moves (`moveToCuts`, `moveFromCuts`, `moveToInst`, `moveFromInst`, `moveToAlt`, `moveFromAlt`, `removeTrack`, `undesToProject`) also clear that song's `deckOf` entry.
- Group projects (collab): the project snapshot carries `deck` (the shown row) and `deckOf`.

iOS to do: decode `deck`, `deckOf` and `drawer.folders`; show the row in `deck.f` order with Demos and Videos as locked pills (lock in the hold menu, no Rename/Delete); Undesignated leaves out songs in `deckOf`; song menu Move to folder… (the five locked folders plus your own, and New folder…); hold menu Remove from the row, Rename…, Delete folder… (own folders), Add a folder (+). Drop the iOS-only Demos split (status demo) in favour of `deckOf`. Open question for the owner: Videos (`~m.tr.vi`) is a song folder; it is separate from the Video Disc (`cf-vdisc`).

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
- **Credits** (Settings › About › Credits), word for word: "Idris West (Robert Wade) Aka Sxteen Ways Aka The Dark Knight — Lead Cuck Coder" and "Shout-out to Jesse and Milo". No other credit lines. iOS: the same two lines in its About screen.
