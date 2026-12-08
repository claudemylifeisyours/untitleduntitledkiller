# APM track menu + Launcher APM grid

Owner, Dec 8. Target build **0.3** (owner Dec 8: "start .3 and ship the new APM UI within it"). 0.2 lands the functional APM base; this redesigned UI ships in 0.3. **Build CONCURRENTLY with the storage rework (owner, Dec 8: "concurrently"), not after it.** APM reads the same entitlement resolver (APM = Artist Pro+), so keep the two consistent as they land. First slice: the **Open In Advanced Project Manager** button (§0, fully specced) + the Launcher|APM projects-level view it opens into; then the song level and the APM Track Menu. Concept preview: https://claude.ai/artifact/Y6rKJamRVUjoyGtqWUckup (Crystal, light+dark). All platforms: desktop first, then web, then iOS (Gizmo) off this same contract. Keep the UI light on text and visual.

## 0. Open In Advanced Project Manager button (owner, Dec 8)
Every project that has **at least one linked FL Studio project** (any track with `t.links` entry where `l.daw === 'fl'`) shows an **"Open In Advanced Project Manager"** button in the project-page toolbar (`.pact`, index.html ~8339; the owner circled the empty space to the right of the toolbar). It opens the APM view focused on this project (level 2: the project's songs). Hidden when no FL project is linked. All clients: desktop (this build), web (mobile.js), iOS (Gizmo).

## The problem it fixes
There is no way to actually view a song's DAW versions inside a track. The current Track Menu > Versions submenu only lists rendered audio versions. APM needs a real home per song that holds the project files, their save history, and the stems.

## 1. Launcher - APM (toggle), a drill-down: projects -> songs -> track menu
APM is a toggle in the Launcher page header: **Launcher | APM** (owner sketch). Three levels.

**Level 1 - Projects.** APM opens on the library's **projects** first. Each project is one tile = the **album cover** with a small **files icon badge tacked on the bottom-right** (nothing else - no 2x2 grid here). Project title under the tile. Click a project -> level 2.

**Level 2 - inside a project (songs).** The project's own APM library: each **song** is one folder tile in the 2x2 grid-folder-icon style (same as the Library folder tiles, task #76):
- top-left: the DAW icon (FL Studio for now; other DAWs later)
- top-right: the cover of the song / the project it is linked to
- bottom-left: number of versions, as a square tile with the count
- bottom-right: a **play button** in place of the 4th tile - plays the **latest tracklist version** of the song
Song title under the tile. Click the folder (not the play button) -> level 3.

**Level 3 - APM Track Menu** (§2). The play button at any level plays the latest tracklist version in place, without opening.

## 2. APM Track Menu (per song) - the new parent
Each song has one. The existing tracklist track menu becomes a **child** of it. Sections:
1. **Instrumentals** - existing instrumentals (instOf links / the Instrumentals drawer).
2. **Raw Vocals** - NEW category: acapellas / vocal stems for the song.
3. **Project Files** - the DAW project files (`t.links`: each `{daw, path, file:'daw:'+blob, role?}`, default `t.linkDef`).
4. **Export Versions** - rendered audio versions (today's Track Menu > Versions list: mixdowns/masters, with Select version / Add new version / Origin tag).
5. **Project Versions** - NEW: the save history of the DAW project file itself (the .flp versions), the thing missing today.
Plus a row into the old **Tracklist menu** (Play, Rename, Edit audio, Status, Export, Move, Share, Details, Notes) as a child. Play at the top plays the latest tracklist version.

## 3. Waveforms (owner, app-wide)
Replace the current player-bar/Details waveforms with the **iOS waveform style**: symmetric filled bars around the centre line, dense thin rounded bars, a smooth amplitude envelope, played portion at full opacity and the rest dimmed (the look of the Tighten / Split-stems dialogs). This is the standard everywhere a waveform appears (player bar, APM menu, version rows, Details). Desktop `pbw` strip (index.html ~22128, pbDraw ~22154) switches to this; web + iOS match.

## 4. Data / server
- Project Files already exist: `t.links` in the synced library JSON, blobs at R2 `daw:<trackId>-<i>`, download `GET /v1/cloud/file/daw:<blob>`. `addDawFile`/`setDawDefault` ops are already on the worker-deploy batch.
- **Raw Vocals**: decide storage - a new role on `t.links` (e.g. `role:'vocal'`) or a separate list like instrumentals. Leaning on a `role` tag so one upload path covers instrumentals/vocals/stems.
- **Project Versions**: the .flp save history. Ties into the APM storage model (CLAUDE.md: versions keep only changed files, identical samples stored once, old versions compressed, saves grouped into checkpoints). Each saved version is an entry with date + size + optional note; download/open per version.
- Paid gating: APM is Artist Pro+ or the $9.99 app. Free/Standard see the APM section locked with an upgrade prompt (Content Drawer `drwPaid` pattern).
- Write the routes/data shapes here as they are built so iOS ports straight away. `role:'vocal'` (or the chosen Raw Vocals shape) and the Project Versions routes go in here once the owner decides §5; iOS uploads to `t.links` with the same `addDawFile` op.
- iOS already has the pages this plan names (Versions / Replace Track, Instrumentals, Alternates, Project files via `addDawFile`); iOS will **regroup** them under the APM Track Menu, not rebuild (Gizmo).

## 4b. iOS (owner, Dec 8)
iOS is **view + play + remote-launch**, not edit — it can't run FL Studio or open a .flp.
- **View**: same APM grid + APM Track Menu (Instrumentals, Raw Vocals, Project Files, Export Versions, Project Versions), read-only browse.
- **Play**: the folder play button and any audio version/stem play locally.
- **Remote launch**: "Open in FL Studio" sends the existing hub `daw-open` command to a paired desktop (hub.js `daw-open`, `canOpenDaw`); the .flp opens on the computer.
- **Add**: iOS can upload a project file / vocal via `addDawFile`. Add yes, edit no.
- **Download**: pull any version/file to the phone.
- Placement: Launcher page with the Launcher | APM toggle (matches desktop) if iOS has that page; else a new APM page. OWNER TO PICK.

## Build status (desktop)
- **Slice 1 DONE (desktop, index.html):** Launcher | APM toggle in the Launcher header; Level 1 projects grid (cover + files badge); Level 2 songs grid (2x2 folder tiles: FL badge / cover / version count / play); the **Open In Advanced Project Manager** button in the project toolbar (gated on a linked FL project). Play buttons play the latest version in place. Verified in Crystal light + dark (screenshots). A song folder opens the existing Track Menu for now — the new APM Track Menu (§2) is slice 2.
- **My §5 defaults, pending owner (easy to flip):** Level 1/2 show only projects/songs that HAVE a linked FL project (not every library item); tile count = **export (audio) versions** (matches the concept tile). Gated behind `drwPaid()` (Artist Pro+; shows for everyone until plans are enforced).
- Next: slice 2 = the APM Track Menu (§2), then web (mobile.js) + iOS (Gizmo) off the same contract.

## 5. Open decisions for the owner
- ~~APM placement~~ DECIDED: a **Launcher | APM** toggle in the Launcher page header (owner sketch, Dec 8).
- ~~Single grid~~ DECIDED: a drill-down - **projects first** (cover + files badge), click -> **songs** (2x2 folder tiles), click -> APM Track Menu (owner, Dec 8).
- Which projects / songs show: every library project, or only those with APM data (a linked project file)? Same question for songs inside a project.
- Version count on the tile: export versions, project versions, or total?
- Raw Vocals storage: role on `t.links` vs separate list.
- Project Versions: do we auto-capture each .flp save as a version (checkpoints), or only when the user adds one?
