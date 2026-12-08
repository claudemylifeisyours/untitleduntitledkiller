# iOS drift audit: Library, song menu, folder deck (for Gizmo)

Desktop = `index.html` on main @5d24eaa. iOS = `newhome/ios-app` @1d00692, paths under `ios-app/native/Sources/`.
Rule: where the desktop and iOS differ, change iOS to match the desktop, unless an item says "owner call".

## 1. Library page: the project and album card

### How the desktop draws a card
- **Grid**: `libProjGrid()` 7601. `<div class="pgrid">` holds `projCard` for each item, then the **"+ New project" tile** (`.acard-new`, a square panel2 tile with a 34px plus and the label "New project") as the **last cell of the grid**. Grouped by category, the tile sits in its own `.pgrid` after the last group (7605).
- **Columns**: `.pgrid` 670: `repeat(auto-fill, minmax(180px,1fr))`, gap 8px. At 760px or less (683): `minmax(140px,1fr)`. At phone width (`html[data-form="phone"]`, 3459-3460): **exactly 2 columns, `gap: 14px 12px` (14 between rows, 12 between columns), card padding 0.**
- **Card**: `projCard()` 7623-7631, CSS 671-683.
  - **Cover** (`.acard-art`, 673): a square, radius 8, `overflow:hidden`, with a glow shadow in the project's colour. `albumArt()` 7581 gives a **flat cover image**, or a colour gradient when there is no art (a local album without art also gets a centred disc glyph, `.acard-disc` 760, *inside* the square).
  - **No record or disc on Library cards by default.** The Library is 2D unless the person picks 3D: `lib3dPage()` 10392 returns `!!S.lib3d`, false by default. In 3D (`.a3d`, 979-981) a card shows `model3d()` 10395 as a CD case, or as a vinyl jacket with the record out **only when the project's main format is vinyl** (`vinKind` 10394). Even then the vinyl is drawn smaller (108px jacket, 1073; whole model 1.46 × jacket wide, 955) and **centred inside the square cell**. The record never reaches the gutter.
  - **Play key** (`.acard-play`, 677): round, **46px**, `right:8px; bottom:8px`, **inside the cover**, ink background with a 1.5px white outline. On a desktop it appears on hover. At 760px or less (683) it is **always shown, at 40px**. In 3D it moves to `right:8%; bottom:12%` (981). It is hidden on sealed cards (3784). It shows pause while one of the card's songs plays (7627).
  - **Badges on the cover**: `dlBadge` 20014 is a 28px round download key in the cover's **top-left corner** (1011). It shows only for `c.remote` projects, which are **not** on this device, and a tap downloads them. The download progress bar is `srvCardBar` 19789, and the collab or LIVE mark is `coMk` 23899.
  - **Title** (`.acard-t`, 680): 15px weight 800, **clamped to 1 line**. The verified seal sits inline after the title (`sealBtn`, owned albums only).
  - **Line 2** (`.acard-s`, 681, overridden to 1 line with an ellipsis at 3419): `projKindLabel(c)` (Album, EP, Single…) · artist. For a local album: "Digital album" or "Your version of …".
  - **Line 3** (`.acard-d`, 3422): "N songs · date" (or Archived). This line is never cut off.
  - **No ••• on the card.** Right-click (desktop) or long-press opens `projectMenu(c)` 26631 (handler 26732).
- **"New project" pill**: `renderLibrary()` 8016 also adds a sticky "+ New project" button at the bottom right (`.lib-newfab`, 974: `position:sticky; bottom:18px`, with a -44px top margin). The + tile in the grid stays (owner, changelog 2.0.182).
- **Archived**: not a card. It is an "Archived (n)" button under the grid (8018). **Songs**: one button at the bottom (`libSongsFoot`).

### iOS differences, in fix order
1. **The vinyl record sticks out of every card.** `UI/CaseView.swift:138-139`: `CoverPrefs.global` defaults to `.vinyl` ("owner, Dec 7: vinyl by default"). `UI/LibraryView.swift:386-388` and `:451` then draw `AlbumArt3D(... still: true)` on every card, and `CaseView.swift:317-318` poses the record 40 % out to the right of a full-width jacket (see also commit 616e411, "vinyls keep their full size"), so it runs into the gutter.
   **Change:** cards draw the flat `Cover` unless 3D was chosen. Make `.art` the default for `lib.covers`. In 3D, show a vinyl only for `c.mainFmt == "vinyl"` and a CD case for the rest. Scale the whole vinyl (jacket + record out) to fit inside the square, as desktop 955/1073 does.
   **Owner call:** the owner asked iOS for "vinyl by default" on Dec 7, and the desktop is 2D by default. Confirm which one wins before shipping; this audit recommends matching the desktop.
   The record on cards also contradicts commit 8a9e4ab ("hold a case to show its record… Not on Library cards", `CaseView.swift` ~242): that change only stopped the *hold* gesture, and the record is still drawn out on every still card (`recordIn`, `CaseView.swift:54-56`).
2. **The play key is too big and sits on the corner.** `LibraryView.swift:412`: `.roundOnArt(48)` with `.padding(8)`. On a 3D card the art is smaller than the cell, so the key lands on the cover's corner, not inside it.
   **Change:** 40pt, 8pt in from the bottom-right of the *cover square* (the desktop's phone size). On a 3D card, place it at 8 % from the right and 12 % from the bottom. Hide it on sealed items. Check its colour in Crystal light: the desktop uses the ink fill with a white 1.5px ring, and iOS shows plain white.
3. **The + key covers the last card's play key.** `UI/RootView.swift:41-46` floats a 58pt silver + at the bottom right over the grid, at the same spot as the right column's play key. Bottom room comes from both `.padding(.bottom, 130)` in `LibraryView.swift:149` and `safeAreaInset` in `RootView.swift:38`, yet the screenshot still shows it on top of the last card.
   **Change:** (a) add the desktop's **"New project" tile as the last cell** of the Projects shelf, before the Archived item, and the same tile, labelled for albums, on the Albums shelf. (b) Keep the floating + (the desktop has its sticky pill too), but make sure the grid can scroll its last row fully above it. Measure the insets in the screenshot case, with the island hidden and shown.
4. **The title wraps to 2-4 lines.** `LibraryView.swift:336`: `.lineLimit(4).minimumScaleFactor(0.85)`, with the download, computer and phone icons appended to the title text (320-322).
   **Change:** 1 line with a tail ellipsis and no font shrink. Keep only the verified seal inline after the title, as on the desktop.
5. **The sub-lines differ.** `LibraryView.swift:338` shows the artist or "Project"/"Local album" on up to 2 lines.
   **Change:** line 2 is `Kind · Artist` (Album, EP, Mixtape, Single, Song project, Folder) on 1 line. Line 3 is "N songs · year", always whole.
6. **The download badge means the opposite.** iOS puts a filled ↓ after the title when everything is **downloaded** (`LibraryView.swift:320`). The desktop's ↓ is a key in the cover's **top-left** corner that shows when the project is **not** on this device, and tapping it downloads.
   **Change:** **owner call.** On a phone, nothing is local by default, so the desktop's meaning would put a badge on every card. Suggested compromise: keep "downloaded" as a small mark, but move it into the cover's top-left corner, not the title line.
7. **••• on every card.** `LibraryView.swift:392`, `:453` (`AlbumMenuButton`, `Menus.swift:501`).
   **Change:** remove it from cards. A hold already opens the menu (`quickRef` popover, `LibraryView.swift:124-133`), which is the desktop's right-click/long-press. This gives the title the card's full width.
8. **Grid spacing**: `UI/ReorderGrid.swift:45` uses 14 between columns and 18 between rows, with 20 side padding (`LibraryView.swift:148`). The desktop phone layout uses 12 between columns and 14 between rows. **Change:** use 12/14.
9. **Archived** is a card at the end of the shelf (`LibraryView.swift:257`); the desktop uses an "Archived (n)" button under the grid. Low priority. **Owner call:** keep or match.

## 2. Song menu

### Desktop today (current code wins over older notes)
`trackMenu()` 25951 filters `trackMenuBase()` 25952-25983 by permission. The order:
1. **Header**: the **project name** (or "Song (Instrumental of X)" / "(alternate of X)")
2. Play / Pause
3. Rename
4. Add to queue
5. Track Menu… (song folders, versions, project files, instrumentals and alternates, linking)
6. Edit audio…, then Split stems… (if `stemsOk` 25997)
7. Open in ‹DAW› / Link DAW project (`dawSongItems` 25940, computer only)
8. Source link › (`srcItems` 22985)
9. Versions › (Change version › for Store songs)
— separator —
10. Details…
11. Notes…
12. Share › (Share…, Post to my profile)
13. Edit song details… (local-album songs only)
14. Status › (Demo / Unmixed / Final)
— separator —
15. Move › (`moveSub`, 25964), in this order:
    - recent or other projects (`mvTop`)
    - in-project places: Move to undesignated, instrumentals or alternates, Move to tracklist / Move to disc ›, and Remove from project, depending on where the song is
    - Remove gap
    - Make it a project
    - **Add to**: Queue, Copy here, Send to phone, Another project…, Copy to another project…
16. Export ‹fmt›, then Export settings ›
— separator —
17. **Remove from project** (`tr-remove` 24682, which **moves the song to the project's Undesignated**, the same as `cuts-in`) or Remove from album
18. Delete

The list in the brief ("Open in your DAW, … Duplicate, Song folder…") is older. Duplicate and Add to now live under Move › Add to, and Song folder lives in the Track Menu.

### iOS differences (`UI/Menus.swift` `TrackMenu` 95-336)
1. **Header** (162-186): cover, tappable title, artist and a stats line. **Change:** add the project name above the song, as the desktop's head row, or replace the stats line with it. Keep tap-to-rename, but also add an explicit **Rename** row right after Play.
2. **First group** (189-194): Play, Open in DAW, Open on ‹source›, Play next, Add to queue, Download.
   **Change** to: Play, Rename, Add to queue (Play next may follow it; that is iOS-only and fine), Track Menu…, Open in DAW, Source link, Versions, then Download (iOS-only).
   The DAW row always shows, even with no link ("Link a project on your computer", 289). The desktop then shows "Link DAW project" instead. Fine, but tapping it does nothing (`{}`), so make it say how to link.
3. **Second group** (`compactRows` 130-156): Share…, Add to project…, Move…, Duplicate, Versions, Notes, Details…, Track Menu…, Remove, More options.
   **Change** to the desktop's middle block: Details…, Notes…, Share…, Status (move it out of "More options", 197). Then **Move…**, with Add to project and Duplicate inside the Move sheet as the "Add to" section (Queue, Another project…, Copy to another project…). Then Export (now hidden inside Share, 212-214).
4. **Remove from project sends the wrong op** (150-152): `removeTrack` takes the song out of the project completely. The desktop's Remove from project moves it to the project's **Undesignated** (`tr-remove` → `cutsMove`, 24682; tip "Moves it to Undesignated in the Library, marked with this project").
   **Change:** for projects, send `{op:'moveToCuts', colId, trackId}`. Keep `removeTrack` only for local albums ("Remove from album"). The row is not destructive in look (desktop icon x, not trash), so drop `danger: true`. Also `Library.swift:347` `removeTrack` forgets `alt`; add it.
5. **Delete** is missing. That is correct for now: it waits on the `trashTrack` op (docs/ports.md). Add it as the last row once the worker has the op.
6. iOS-only rows: Replace audio and Make it a project sit under More options. The desktop puts Make it a project under Move ›; move it there.

## 3. Folders under the tracklist (the "deck")

### Desktop today
- **Model** (comment 7460-7463): `c.deck = { f: [folder ids], open: { id: true } }` on the project.
  - Built-in ids: `DECK_UN '~m.tr.un'` (Undesignated → `c.cuts`), `DECK_IN '~m.tr.in'` (Instrumentals → `c.inst`), `DECK_AL '~m.tr.al'` (Alternates → `c.alt`; 7425, 7464).
  - No `c.deck.f` means those three in that order (`deckList()` 7468). At most `DECK_MAX = 6`.
  - Any other id is a **Content Drawer folder**: a Materials folder `'~m.mt.<cv|cd|vy|kt|mk|pf>'` (`DRW_MATS` 10708) or a folder of your own in `c.drawer.folders [{id,name,p}]` (`drwFolder` 10683).
- **Rendering**: `drawersHTML()` 7486 draws a row of pills (`deckPillHTML` 7472): "▶ Name · count". The play key inside plays the folder as a list (built-ins only). A tap opens or closes the folder's contents under the row. Pills can be dragged to reorder.
  - With no pills there is a hollow "Link folder" button; with fewer than 6, a "+" at the end.
  - Song folders list songs (`cutsHTML` 7385, `instHTML` 7456, `altHTML` 7458). Other folders show a **thumbnail grid of files** (`deckGridHTML`), not songs.
- **Menu** (`deckMenu` 7494, right-click a pill): Remove (from the row), Rename… (own folders only), Add a folder (New folder… or any of `deckChoices` 7491), Add instrumentals…, Hide in this project / in all projects (Undesignated and Instrumentals). Actions are in the handler at 24288-24293:
  - `deck-new` makes a drawer folder `{id:uid(), name, p:null}` and appends it to `c.deck.f`
  - `deck-ren` renames it in `c.drawer`
  - `deck-add` and `deck-rm` edit `c.deck.f`
- **Custom deck folders hold files, not songs.** Songs are only ever in tracks, cuts, inst or alt.
- **There is no Videos or Demos deck folder on the desktop.** "Videos" exists only as a Video Disc (`cf-vdisc`, 7579), and "demos" only as a group-project share area (23281).
- **Library-level Undesignated folders** are a separate thing: `S.cutDirs [{id,name,ids}]` (7702-7727). They can span projects and show in Library › Undesignated. Ops: `newCutFolder` / `renameCutFolder` / `deleteCutFolder` / `moveToCutFolder` / `cutFolderToProject` / `projectToCutFolder` (cloud.js 97-102; desktop applies them at 20527-20532).
- **Sync**:
  - `c.deck`, `c.drawer`, `c.cuts`, `c.inst` and `c.alt` travel in the **library snapshot** the desktop PUTs (`/v1/cloud/library`; per-project fingerprint `cloudFp` 19922 includes `c.deck` and `c.drawer`).
  - Phones and web change songs' places through **edit-log ops** (cloud.js 86-92: `moveToCuts`, `moveFromCuts`, `moveToInst`, `moveFromInst`, `linkInst`, `unlinkInst`). The desktop applies them in `webEditApply()` 20464 (`moveToAlt` and `moveFromAlt` at 20522-20523).
  - **There is no edit op for `c.deck` or for drawer folders.** Only the desktop can change the pill row.
- **Server gap (affects iOS today):** cloud.js `cleanOp()` (31-109) has **no `moveToAlt`, `moveFromAlt`, `linkAlt` or `unlinkAlt`**. They fall to `default: 'Unknown change'`, and POST `/v1/cloud/edits` then rejects the **whole batch** (cloud.js 267).
  - iOS sends all four: `Menus.swift:334`, `:316`; `TrackMenuScreen.swift:45`, `:79`. So does the web app (`mobile.js` 3057-3060, 3288-3293).
  - The desktop and mobile.js already know how to apply them. **Fix (worker, Cosmo):** add them to `cleanOp` with `need('colId','trackId')`, `to ∈ tracks|cuts|inst`, an optional `disc`, and `need('trackId','songId')`, plus worker tests.

### iOS differences (`UI/AlbumView.swift:215-269` `drawers(_:)`)
1. **`c.deck` is ignored.** `Core/Models.swift` `Col` (25-75) does not decode `deck` or `drawer`. iOS always shows a fixed list and hides empty ones.
   **Change:** decode `deck: {f:[String], open:[String:Bool]}` and `drawer.folders [{id,name,p}]`. Show pills in `deckList` order: default `[un, in, al]`, at most 6, skipping hidden ones (`cutsHidden`, `instHidden`, and the `S.prefs` equivalents). This is read-only today; it needs no new server work.
2. **iOS invents a Demos folder** (222-224, marked PLACEHOLDER): it splits `c.cuts` into Demos (status demo) and Undesignated (the rest). The desktop's Undesignated shows **all** of `c.cuts`. A song marked Demo on iOS then seems to vanish from Undesignated when viewed on the desktop.
   **Change:** show all of `c.cuts` as Undesignated until section 4 is confirmed. `AddSheets.swift:346-407` (recordings "saved in Demos") should then say "saved in Undesignated".
3. **Look**: iOS uses stacked full-width islands with chevrons. The desktop uses a single **row of pills** ("▶ Name · n"); a tap expands the content under the row, and the play key plays that folder.
   **Change:** use the pill row (it may wrap to 2 lines on a phone) with the ▶ key inside, and a hold menu offering the parts of `deckMenu` that need no new ops (Play, Hide in this project via `setProjectMeta` if supported). Custom Content Drawer folders can show as pills that open a file grid, or stay off until the Content Drawer comes to iOS in 0.5 (paid only, CLAUDE.md).
4. Remembering which folders are open (`c.deck.open`): the desktop syncs it via the snapshot. iOS can keep it locally.

## 4. Deck contract: BUILT (deck-ops, owner-approved 2026-12-08). The final contract is docs/ports.md › Deck; the proposal below is kept for history.

Goal: iOS and web can edit the pill row and its own folders, and custom folders can hold songs. Follow cloud.js style: one `case` per op in `cleanOp`, validated with `need()` and `named()`. Apply each op in three places:
- the desktop's `webEditApply` (around 20464)
- `mobile.js` `edApply` 3029 (web-kept library)
- iOS `Library.swift` `RawLibrary.apply` and `LocalLibrary.swift`

```js
/* the folder deck under a project's tracklist (c.deck.f, at most 6). Locked ids: ~m.tr.un|in|al|vi|de */
const DECKID = /^(~m\.(tr|mt)\.[a-z]{2}|[A-Za-z0-9_-]{1,40})$/, DECK_LOCKED = ['~m.tr.un','~m.tr.in','~m.tr.al','~m.tr.vi','~m.tr.de'];
case 'setDeck': { const e = need('colId'); if (e) return e; if (!Array.isArray(x.f) || x.f.length > 6 || !x.f.every(i => DECKID.test(i || ''))) return 'Bad folders'; o.f = [...new Set(x.f)]; return o; }
case 'newDeckFolder': { const e = need('colId', 'folderId') || named('name', 60); if (e) return e; return o.name ? o : 'A folder needs a name'; }
case 'renameDeckFolder': { const e = need('colId', 'folderId') || named('name', 60); if (e) return e; return o.name ? o : 'A folder needs a name'; }
case 'deleteDeckFolder': return need('colId', 'folderId') || o;
case 'moveToDeckFolder': { const e = need('colId', 'trackId'); if (e) return e; if (x.folderId == null) { o.folderId = null; return o; } if (!DECKID.test(x.folderId)) return 'Bad folderId'; o.folderId = x.folderId; return o; }
```
`need()` uses `IDV`, which rejects the `~m.tr.un` ids, so `setDeck` and `moveToDeckFolder` check those ids with `DECKID`. The `folderId` of new, rename and delete is always a plain id: locked folders cannot be renamed or deleted, and `need()` refuses their ids by construction.

| Part | Where it lives | State |
|---|---|---|
| `c.deck.f` order, at most 6, 3 built-in ids | project snapshot | **exists** (desktop only writes it) |
| `setDeck {colId, f}`: replaces `c.deck.f` (keeps `open`) | `c.deck.f` | **to build** (worker, desktop, mobile.js, iOS) |
| `newDeckFolder {colId, folderId, name}`: push `{id, name, p:null}` to `c.drawer.folders`, append to `c.deck.f` if under 6 (same as desktop `deck-new` 24290) | `c.drawer.folders` + `c.deck.f` | **to build**; the desktop already has the local action |
| `renameDeckFolder {colId, folderId, name}` (desktop `deck-ren` 24291) | `c.drawer.folders[i].name` | **to build** |
| `deleteDeckFolder {colId, folderId}`: removes the folder from `c.drawer.folders` and `c.deck.f`; its songs go back to Undesignated; its files go to the drawer's root | drawer + deck | **to build** (the desktop has no delete today, only Remove from row) |
| `moveToDeckFolder {colId, trackId, folderId}`: songs in a custom folder, or in Demos or Videos | **new `c.deckOf: {trackId: folderId}`**, with the song kept in `c.cuts` so older clients still see it in Undesignated. `folderId` un, in or al map to the existing `moveToCuts`, `moveToInst` and `moveToAlt`; `null` = plain Undesignated | **to build** (new field; `cloudFp` must include it) |
| Locked defaults Undesignated, Instrumentals, Alternates | `c.cuts`, `c.inst`, `c.alt` | **exist** |
| Locked defaults **Videos** (`~m.tr.vi`) and **Demos** (`~m.tr.de`) | songs via `c.deckOf` | **to build, owner to confirm.** The desktop has neither. Open question: does Videos overlap the Video Disc (`cf-vdisc`)? |
| `moveToAlt`, `moveFromAlt`, `linkAlt`, `unlinkAlt` validation in `cleanOp` | cloud.js | **to build now** (bug, section 3) |

"Locked" means the folder can be hidden (left out of `setDeck`) but not renamed or deleted. Its pill shows a lock in the menu.

## 5. Other big drifts (short)
- **Project page header**: the desktop's project menu has Open, Play and Add to queue first (`projectMenu` 26631). Check that iOS `AlbumMenu` (`Menus.swift:531`) and `QuickMenu` keep that order.
- **Remove from project** vs **Move to Undesignated** are now the same thing on the desktop (24297, 24682). iOS offers both, with different ops; after fix 2.4 they match.
- **Shelf content**: iOS puts the Archived item and "Converted by Compass" on the shelf (`LibraryView.swift:250-257`). The desktop has an Archived button under the grid. Converted folders are ordinary folders.
- **Cover choice (art, CD or vinyl) in the Library's ⋯** (`LibraryView.swift:89-91`): the desktop puts the 2D/3D switch in the Library's right-click menu (26733-26734), per card ("Show this cover in 3D") or for the whole page, and never offers "vinyl for everything".
