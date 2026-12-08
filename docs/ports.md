# Ports: desktop features for every client

Owner (2026-12-07): what the desktop gets, every client gets, **iOS first** (Gizmo), then web and phone web.
Each row: the feature, where it lives on desktop, its server contract, and its state per client.

| Feature | Build | Desktop | Server contract | iOS | Web |
|---|---|---|---|---|---|
| Share a local album by link (own editable copy, never live) | 0.2 | done (bh-sharealbum; receiver: fx-albfold) | final, below | Add to Albums / Projects done (as); universal links not started | done (fx-albfold, waiting for deploy) |
| Album folders (make, rename, drag in and out) | 0.2 | done (fx-albfold) | final, below (folder cols in the library doc) | waiting | shown in Albums (fx-albfold, waiting for deploy); editing album folders on web: later |
| Share an album folder by link | 0.2 | done (fx-albfold) | final, below (`mode:'folder'`) | waiting | receive: done (fx-albfold, waiting for deploy); share from web: later |
| APM versions (list, milestones, tags, restore) | 0.2 | in progress (fx-apm) | local only for now; cloud backup later | read-only view later | later |
| Editor: trim, split, key and tempo, even out loudness | 0.2 | not started | new version upload (existing) | on hold: owner cut the iOS editor (2026-12-07), until the owner reopens it | waiting |
| Content Drawer (after its big overhaul), paid plans only | 0.5 | overhaul not started | to write (paid check on every route) | 0.5, locked for free accounts | waiting |
| Songs in Messages: own songs whole + share card; bought songs as a 30 s preview with Store link; Play the whole song for owners | 0.2 | done (fx-msgsong) | text format `Preview · <title> · <artist>\n<api>/app#/album/<release>` | done (51a4e0a, 4694a30, b8c04b0) | done (fx-msgsong, waiting for deploy) |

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
