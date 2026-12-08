# Ports: desktop features for every client

Owner (2026-12-07): what the desktop gets, every client gets, **iOS first** (Gizmo), then web and phone web.
Each row: the feature, where it lives on desktop, its server contract, and its state per client.

| Feature | Build | Desktop | Server contract | iOS | Web |
|---|---|---|---|---|---|
| Share a local album by link (own editable copy, never live) | 0.2 | not started | to write | waiting | waiting |
| Album folders (make, rename, drag in and out) | 0.2 | not started | to write | waiting | waiting |
| Share an album folder by link | 0.2 | not started | to write | waiting | waiting |
| APM versions (list, milestones, tags, restore) | 0.2 | in progress (fx-apm) | local only for now; cloud backup later | read-only view later | later |
| Editor: trim, split, key and tempo, even out loudness | 0.2 | not started | new version upload (existing) | on hold: owner cut the iOS editor (2026-12-07), until the owner reopens it | waiting |
| Content Drawer (after its big overhaul), paid plans only | 0.5 | overhaul not started | to write (paid check on every route) | 0.5, locked for free accounts | waiting |
| Songs in Messages: own songs whole + share card; bought songs as a 30 s preview with Store link; Play the whole song for owners | 0.2 | done (fx-msgsong) | text format `Preview · <title> · <artist>\n<api>/app#/album/<release>` | done (51a4e0a, 4694a30, b8c04b0) | done (fx-msgsong, waiting for deploy) |
| Controls: keybinds in Settings, Notifications tab switch, Credits | 0.2 | done (fx-controls) | none: local settings only (contract below) | Credits text and the Notifications switch apply; keybinds only for a hardware keyboard on iPad | waiting (same page as desktop: works once the web build takes index.html) |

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

### Controls (keybinds, Notifications tab switch, Credits), Alexis 0.2
No server routes. Everything is a local setting in `S.prefs` (kept on the device, not synced).
- **Keybinds** (`index.html` › `KM_DEF`): each shortcut has an id, a label, default keys and where it works. `S.prefs.keys = { <id>: ['Ctrl+K', ...] }` holds only the ones that differ from the default; `[]` means "not set". Keys are named by position (e.code): letters `A`–`Z`, digits, `F1`…, `Space`, `Left/Right/Up/Down`, `Home`, `End`, `Delete`, `Backspace`, `Minus`, `Equal`, `BracketLeft/Right`, `Slash`, `Comma`, `Period`, `Semicolon`, `Quote`, `NumAdd`, `NumSub`; modifiers in the order `Ctrl+Alt+Shift+` (Ctrl also means Cmd). Rules every client keeps: nothing fires while typing in a text field (Save is the one exception); Enter never plays or pauses; Tab and Esc can't be bound; a key two shortcuts share where both work at once needs "Use it here" (it is removed from the other). iOS: only for iPad with a hardware keyboard (UIKeyCommand), same ids and names; no work for iPhone.
- **Notifications tab** (Library › Notifications, collaboration notifications): `S.prefs.libNotifs === false` hides it; on by default. iOS and web show the same switch wherever they show that list.
- **Credits** (Settings › About › Credits), word for word: "Idris West (Robert Wade) Aka Sxteen Ways Aka The Dark Knight — Lead Cuck Coder" and "Shout-out to Jesse and Milo". No other credit lines. iOS: the same two lines in its About screen.
