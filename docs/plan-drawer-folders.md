# Content Drawer: project folders and track sorting (owner, 2026-11-29)

## What it is (owner's definitions, 2026-11-29)
- **The Content Drawer is GitHub for music:** source files, versions, branches, history, sharing, for a whole release.
- **The Untitled side is the simple version, and it's free:** projects, tracklists, track versions, and everything else
  that was free before the Content Drawer **stays free** and works as it does now. For anyone without a subscription or a
  paid version, these are the main features they use.
- Only the new GitHub-for-music extras are paid (see "Final tier rules" at the end). Nothing that was free gets gated.

Owner: "content drawer needs true track sorting. projects will be organized with preset folders."
Folder names below are Claude's proposal (the owner said "you can come up with the folder naming conventions").

## Cloud first (owner, 2026-11-29: "content drawer is completely cloud based")
- Everything in the Content Drawer lives in the person's Compass cloud: files, folders, icons, links, versions. The same
  drawer opens on desktop, web and phone. The computer keeps a local copy only as a cache (fast, works offline, syncs
  back when online). Deleting the cache loses nothing.
- Cloud sync needs a paid plan and sign-in; cloud files count against the plan's storage. The free drawer is local.
- **Goal (owner, 2026-11-29):** offer storage, but make sure paid people almost NEVER max it out, while the
  subscription stays necessary.
- **Tiers (owner; tiers in docs/plan-pricing.md):** the Content Drawer is open to everyone.
  - **Free (owner, 2026-11-29, revised):** the drawer is free for everyone, but **local only**: on the
    computer, no cloud sync, **no version control** (no branches, no history), no optimisation features.
  - **Paid (any plan):** cloud sync inside the plan's storage, **version control** (branches, history, commits), and
    all the storage optimisation (below), so they almost never fill their plan. Local drawers stay available too.
  - **Locally hosted collab storage** (sharing from your own computer): **Collective and Label only**.
  - **Quiet, not hidden:** the optimisation is simply part of paid plans. Free users don't see locked buttons or nags
    for it. The free drawer still shows its true size on disk.
- **Storage tools (owner; paid plans only):**
  - **Automatic compression**, on by default and switchable: WAV/AIFF are stored as lossless FLAC (bit-identical when
    exported back), images as lossless WebP/PNG-optimised, project files zipped. Optional lossy settings for demos only
    (asked, never silent). Shows "saved X GB".
  - **Clear duplicates:** finds the same file stored twice (by content fingerprint) and keeps one, re-pointing every
    folder and track that used the others. Shows what will go before it does anything.
  - **Clean up:** lists big files, files nothing uses, old snapshots past the plan limit, empty folders and the
    local cache, each with a size and a tick box, and one Clean button. Everything removed goes to Recently deleted
    for 30 days first.

## The tree

```
Projects/
  Night Drive/
    Night Drive (Master)/                 ← always there; the project as it is
      Tracks/
        01 Intro/
          Song/                           ← the song's audio: mixes, masters, the final file
            Project Files/                ← DAW sessions for the song (.als .flp .logicx .ptx .rpp .cpr .song .bwproject …)
          Instrumental/
            Project Files/
          Audio/                          ← everything else: stems, vocals, raw takes, demos, samples
            Project Files/
        02 Second Song/
          …
      Materials/
        Cover Art/                        ← covers, drafts, finals
          Project Files/                  ← .psd .ai .afdesign .xcf .procreate …
        CDs/                              ← the project's CD designs from the Creator
        Vinyls/                           ← the project's vinyl designs
        Kits/                             ← CD and vinyl kit exports (print kits)
        Marketing/                        ← posts, flyers, banners, billboards, videos
          Project Files/
        Project Files/                    ← asset libraries and design files that aren't one cover or one post
          Web Links/                      ← virtual: links to Canva, Picsart, Adobe Express, Figma … projects
    Night Drive (Deluxe)/                 ← a version: right-click the project folder › Create version…
      Tracks/ …
      Materials/ …
```

## Rules
- **Master is automatic.** Every project has "<Project> (Master)". Right-click the project folder › **Create version…** asks for a name and makes "<Project> (<name>)" with the same Tracks and Materials folders. A new version starts with the master's track list. Tracks are shared links, not copies of the audio. Versions can be renamed and deleted; the Master can't be deleted. If the app already has a deluxe or edition idea, a version maps onto it.
- **True track sorting.** The Tracks folders follow the tracklist: numbered "01 Name", in tracklist order (disc 2 continues "2-01 Name" when a project has discs). Reorder, rename, add or remove a song in the tracklist and its folder follows, and the reverse. Undesignated songs sit in "Tracks/Undesignated", instrumentals in their song's "Instrumental" folder when linked.
- **The drawer shows what the app already has.** A song's audio versions, audio folders and DAW project files (Track Menu) appear in its Song / Instrumental / Audio / Project Files folders. Adding a file in the drawer adds it to the track the same way the Track Menu does. There is one store, not two.
- **Auto-filing.** A DAW session dropped on a track folder goes into that part's Project Files. An image dropped on Materials goes to Cover Art. A design file (.psd, .ai …) goes to the Project Files of where it was dropped.
- **Folder icons (owner):** every folder has an icon. Preset folders get a fitting default; any folder's icon can be changed (right-click › Change icon…) to one from the app's icon library, an image from the drawer, or an uploaded image/SVG (shown as an image only, never inlined, max 512 KB). Reset to default.
- **Preset folders can't be renamed or deleted.** You can add your own folders and files inside any of them.
- **Web Links** hold links, not files: name, URL, and a service icon (Canva, Picsart, Adobe Express, Figma, other). Add with "Add link…". Double-click opens it in the browser.
- **The old type folders stay** (Albums, Album Covers, CDs, Vinyls). Album Covers also appear in each project's Materials › Cover Art.

## Filters
- Filters gain **Project files**, with sub-choices: Song, Instrumental, Audio, Cover Art, Marketing, Other. Pick any mix, e.g. "only DAW sessions for instrumentals".
- Existing filters (Audio, Images, Covers, CDs, Vinyls, PSDs), search and the path bar keep working across the new tree.

## Owner addition (2026-11-29): "CD's and vinyls and kits go in materials"
Materials order: Cover Art, CDs, Vinyls, Kits, Marketing, Project Files (› Web Links). The top-level CDs and Vinyls
type folders stay as views across all projects.

## Stage 2: shared folders (owner: "folders can be shared and synced across multiple users")
Built after the folder tree lands. It is an online feature, so it needs the worker, tests and admin panel controls.
- **Share any folder** (a whole project, one version, one track, Materials, or a folder you made). Right-click › Share…
  Add people by Compass username, or make an invite link. Roles: **Can view** (play, download if allowed) and
  **Can edit** (add, move, rename, delete inside). Only the owner can share it further, change roles or stop sharing.
- **Synced:** everyone sees the same folder and the same files. Changes show up for the others within seconds, with
  who changed what. A shared folder shows a people badge; "Shared with me" sits at the top of the drawer tree.
- **Storage (owner, 2026-11-29):** a collaboration uses the storage of its **parent** (the owner), never the members'.
  The parent picks one: **Compass cloud** (R2, counts against the parent's plan, editors' uploads too, stops when full)
  or **locally hosted** (the parent's own computer or drive holds the files and serves them to members straight,
  encrypted, like calls; members keep a cached copy, and new files only arrive while the host is online). **Sharing
  needs a subscription either way.** Locally hosted needs a shell change, so it ships with a full installer.
- **Ownership can be transferred** (owner): the parent hands the collaboration to a member, who must accept and have
  a subscription. With cloud storage, the files' space moves to the new parent's plan (refused if it doesn't fit).
- **Privacy:** unreleased music is sensitive. Files are encrypted on the device with a folder key that only members
  hold (the Messages encryption pattern), so the server stores ciphertext. Removing a member rotates the key.
- **Safety:** blocks apply (a blocked person can't be added); leaving a folder is one click; the owner can remove anyone.
- **Admin panel:** list shared folders (name, owner, member count, storage, last activity); see members; remove a
  member; take a folder down; ban an account from sharing. File contents are never shown (they're encrypted).
- **Phone and web:** "Shared with me" and playing/downloading work there too; editing follows desktop.
- **Notifications split (owner, 2026-11-29):** the Notifications tab gets a two-sided switch, like Projects | Albums:
  **Feed** (likes, follows, replies, as now) and **Projects** (shared with you, member joined/left, files added, ownership
  offers, and in phase 3 commits and merges). Each side has its own unread count. Built in this phase, because sharing
  makes the first project notifications. Phone and web get the same switch.

## Stage 3: source control, main and branches (owner asked; Claude recommends yes, without full copies)
Owner: "duplication of projects with branches and mains is recommended for true source control? tho it will take more storage"
- **Yes to main and branches, no to full copies.** Store every file once, by its content fingerprint (like git). A branch is
  a list of which files it uses, not a copy, so making one costs nearly nothing. Only files that change take new space:
  a new mix adds one WAV, not the whole project again.
- **Main** is the project as agreed. **Branch** (right-click › New branch, e.g. "June's mix ideas") is a safe place to try
  things. **Merge** brings a branch's changes into main, track by track and file by file, with a clear choice when both
  changed the same thing. Deleting a branch frees only the files nothing else uses.
- **History:** every save is a snapshot with who and when. Restore any file or the whole project to any snapshot.
  Snapshots older than the plan's limit are thinned (daily, then weekly) to cap storage.
- **Any file or folder can have branches (owner):** not only whole projects. A single mix, a cover, a track folder or
  Materials can each get "New branch". The drawer shows a branch badge and a picker on anything that has more than one.
- **Commit:** a member saves changes on a branch with a short note ("louder vocals"). Every commit, merge and new branch
  shows up for the collaboration's members under **Notifications › Projects**: who, what, which file or folder, the note,
  and a click that opens it in the drawer (on that branch).
- **Versions vs branches:** a version (Master, Deluxe) is a release edition that lives on. A branch is work in progress that
  merges back into main. Each version has its own main.
- **Protect main** (owner's choice per collaboration): editors work on branches, and only the parent (or people the parent
  picks) can merge into main. This is the "source control" for music.

## How it's built (owner, 2026-11-29: "begin in phases. after each phase audit for bugs and quality of life improvements")
Phase 1 folder tree → Phase 1b cloud-first drawer, tiers and storage tools → Phase 2 sharing → Phase 3 branches and history → Phase 4 (last) UI pass. One agent at a time.
After each phase: an audit pass (bugs + quality-of-life), fix what it finds, ship, then start the next phase.

## Phase 4 (last): UI pass with Simple and Advanced views (owner, 2026-11-29)
"optimize the content drawer ui and offer a simple and advanced view, with advanced being more like github and file manager for windows" — do this last.
- **Simple:** big thumbnails, the preset folders only, plain words, drag and drop. For people who just want their files.
- **Advanced:** like Windows File Explorer plus GitHub. A details list (name, type, size, modified, who changed it, used by),
  sortable columns, a ribbon/toolbar, address bar, multi-select with Shift/Ctrl, keyboard shortcuts, preview pane. GitHub-style
  branch picker, history/commits list, compare (diff) two snapshots, and who changed what.
- Remember the choice per person, switchable from the drawer header.

## Drawer as a page, right dock, pin (owner, 2026-11-29) — next after the phase 1 audit
"allow for content drawer to be added to the side menu as its own page (by default) and even docked to the right side of any page (persistent) and pin it to keep it persistent to keep it when cycling between pages."
- **Its own page:** "Content Drawer" is a sidebar item by default (it can be hidden or moved like the others). The page is
  the drawer full size: tree, grid and the Advanced/Simple view later.
- **Right dock:** a third placement next to Sidebar and Bottom, on the right side of any page. It is persistent, so the
  width is remembered and it stays docked until closed.
- **Pin:** a pin button in the drawer header. Pinned, the drawer stays open in its placement while you switch pages
  (sidebar clicks, Ctrl+scroll). Unpinned, it closes when you change page.

## Drawer windows (owner, 2026-11-29) — ships with the next full installer
"allow for the content drawer to be opened in its own window. and allow for multiple content drawer windows like files does"
- **Own window:** a fourth placement (Sidebar, Bottom, Right, Window). "Open in new window" in the header, the drawer's
  right-click menu on folders ("Open in new window"), and Ctrl+N while the drawer has focus.
- **Many windows, like File Explorer:** each window browses its own folder with its own history, view and size. All
  windows share the same data and update live (a change in one shows in the others at once). Dragging between windows
  moves or copies files, and dragging from a window onto the main app (tracklist, cover) works like the docked drawer.
- Windows remember their position and folder and reopen next launch (opt-in setting).
- **Needs the shell** (main.js opens the windows; today it blocks window.open), so it ships in a full installer together
  with the player island pop-out, the desktop widget, real disk paths for dropped DAW files (`tpDesktop.pathOf`),
  calls, and locally hosted collab storage.

## Pop-out drawer window: exact spec for the installer bundle (owner, 2026-11-29: "made a window outside the app as well")
Today the placement menu (Left, Right, Bottom, Floating) has "Pop out to a window", disabled, tooltip "Needs the next installer". Left, Right,
Bottom and Floating ship in the page (hotfix-safe). The pop-out needs main.js and preload.js, so it ships only in a full installer build.
Do not edit main.js or preload.js outside that build. Details:

**1. The window (main.js, a new `desktop/drawerwin-main.js` like `cdwin-main.js`; `createDrawerWindow(opts)`)**
- `new BrowserWindow({ width: b.width || 520, height: b.height || 760, x/y from the saved bounds if still on a screen, minWidth: 360, minHeight: 420, title: 'Content Drawer – Compass Music Player', backgroundColor: dark ? '#06080c' : '#e9edf1', autoHideMenuBar: false, show: false, icon, parent: undefined, webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: false, preload: <the same preload.js> } })`.
  Not a child (`parent` unset) so it can sit on another monitor and doesn't stay on top of the main window; `win.setMenuBarVisibility(false)`; `setWindowOpenHandler(() => ({ action: 'deny' }))`; `will-navigate` prevented.
- Loads the same page with `?drawerwin=<id>` (like `?cdwin=1`). The page sets `DWIN.child = <id>`, mounts only `#psdrawerp` full size (no sidebar, no player bar, no island, no placement menu except "Dock back"), and shows its own header with a **Dock back** button (the window closes and the main window opens the drawer in its last docked placement).
- Bounds, maximized state and the open folder are saved per window id in `userData/drawer-windows.json` (debounced on `resize`/`move`/`close`). With the opt-in setting "Reopen drawer windows at launch" they reopen on start; otherwise they start closed. Off-screen bounds are corrected with `screen.getDisplayMatching`.
- Closing the main window closes all drawer windows (`mainClosing`), after they hand over unsaved changes (same hand-over as the CD Creator window). Quitting from a drawer window quits the app as usual.

**2. IPC channels (preload.js exposes them on `tpDesktop.drawerWin`; main.js handles them; all with `ipcRenderer.invoke` or `send` + `on`)**
- `dw-open-window` (invoke, from the main page: `{ loc, sel, bounds? }`) opens a window at that folder and returns its id. Main sets `S.prefs.dwPlace` of the main page to the last docked placement so "Dock back" has somewhere to go, and the main page closes its own docked drawer (one drawer in the main window OR windows: a window never doubles the docked one).
- `dw-state` (send, either way, with the sender's id): mirrors the drawer's UI state that should follow: `{ loc, view, tileSize, tagFilter }`. Per-window folder and history stay per window; `view` and `tileSize` are global prefs and are broadcast to all windows.
- `dw-data` (send, from whoever changed the store: `{ rev, patch? }`): the drawer's data (c.drawer, files, tags) lives in the main window's `S` and IndexedDB. A change broadcasts `dw-data`; every window re-reads the store through `dw-pull` (invoke, returns the compact drawer snapshot) and repaints (`renderPsDrawer`). Windows never write storage themselves: they send **commands** (`dw-cmd`, invoke: `{ op: 'move'|'copy'|'rename'|'delete'|'tag'|'new-folder'|'import', args }`) and the main window applies them with the existing drw* functions, then broadcasts `dw-data`. One writer, so no merge conflicts.
- `dw-drag-start` / `dw-drag-over` / `dw-drag-drop` (send, via main as the relay): drag and drop between windows. HTML5 drag-and-drop does not cross BrowserWindows with custom data, so the source window sends `dw-drag-start { items: [{ kind, c, k }], mode: 'move'|'copy' }` on `dragstart` (and a `dragend` closes it). Main stores the payload and, from the OS cursor (`screen.getCursorScreenPoint()` polled at 60 Hz while a drag is live), finds the window under the pointer and sends it `dw-drag-over { x, y }` (the target highlights the folder or drop target it is over, the same `[data-drop]` logic as today). On `dw-drag-drop` the target resolves its drop target and sends the command `dw-cmd { op: 'move'|'copy', items, to }` to the main window. Dropping onto the main window works the same way (tracklist, disc, cover, project: `dgApply`), so a song dragged from a pop-out lands exactly where one from the docked drawer does. Esc cancels (`dw-drag-cancel`).
- `dw-window-closed` (send, main to the main page): the id and whether it was "Dock back", so the page can re-dock.
- `dw-focus` (invoke): "Bring the drawer to the front" (Ctrl+Space in the main window focuses an open drawer window instead of toggling a docked one).

**3. Multiple windows (like File Explorer)**
- Any number of windows; `drawer-windows.json` keeps an array of `{ id, bounds, maximized, loc }`. "Open in new window" (folder right-click menu, Ctrl+N with the drawer focused, "Pop out to a window" in the placement menu) always makes another window. Each has its own folder, history, selection and search; view mode, tile size and the data are shared.
- Selection and clipboard (cut, copy, paste) are shared app-wide through main so Ctrl+C in one window pastes in another.
- A window title follows its folder ("Albums – Content Drawer").

**4. What changes in the page when the installer lands**
- `dw-popout` in the placement menu loses `disabled` and its tooltip when `window.tpDesktop && tpDesktop.drawerWin` exists; it calls `dw-open-window`. Everything else (menu, dock, drag-to-dock, float, resize, pin) is unchanged.
- Pin and sizes stay global; the window has its own bounds. Reduced motion: windows just open (no animation of ours).
- Tests: a new `drawer-window.e2e.js` (Electron, 2 windows): open, mirror a rename, drag a song from the window onto the main tracklist, dock back, reopen at launch.

## Drawer + self-hosted server (owner, 2026-11-29: "tie the content drawer to the local server hosting … that's how we can lock it behind a subscription")
The local drawer is served by the computer's own Compass server (the "Self-hosted server" column in docs/plan-pricing.md):
- **Free:** the drawer lives on the computer. Other devices (phone, web, a second computer) can open it **on the same
  Wi-Fi only**.
- **Listener:** no self-hosted server; their drawer is the cloud drawer.
- **Artist, Producer, Collective, Label:** open the home computer's drawer **from anywhere** (cellular or any Wi-Fi), plus
  cloud sync, version control and optimisation.
- **Collective and Label:** the same server also hosts shared (collab) folders for members.
- **The lock lives on Compass's server:** devices off the home network find and reach the home computer only through
  Compass's connection service (the same kind of hand-off calls use), and it checks the plan first. A modded app can't
  skip it. Same-Wi-Fi access needs no Compass server, which is why it stays free.
- Needs the shell (the server runs in main.js), so it ships with the full installer bundle.

## Final tier rules for the drawer (owner, 2026-11-29 — replaces the tier lines above where they differ)
- **Free:** the Content Drawer is on the **computer only**. No sync at all. Phone and web can't open it, not even on the
  same Wi-Fi. Phone and web keep what they have now: the projects' contents (tracks, picking a track's version in the
  tracklist, and so on), never the projects' source files.
- **Listener:** no paid drawer features. It's a listen-only / digital-album plan, so the drawer stays as on Free
  (computer only).
- **Artist, Producer, Collective, Label:** the full drawer: reach it from phone, web and anywhere (via the self-hosted
  server and Compass's connection service), cloud sync, version control, and the storage optimisation.
- **Collective and Label:** plus locally hosted shared folders.
- **Organising is paid (owner, 2026-11-29):** "if they want to organize their cover arts and all files related to their
  projects that are more than just songs and covers (so basically just what untitled offers) they have to pay."
  Free and Listener see the drawer as a view of their songs and covers (project › version › Tracks with the songs'
  audio, and the cover). Adding to Materials (extra cover art, CDs, Vinyls, Kits, Marketing, Project Files, Web Links),
  custom folders, importing non-song files, Create version… and custom icons need Artist or above, with a one-line
  upgrade prompt when tried. Anything already filed in 2.0.129 stays visible, movable, exportable and deletable.
  Everything that was free before the drawer (Track Menu audio folders and DAW files, Creator, covers) stays free.
- **Cover art (owner, 2026-11-29):** "you can upload an unlimited amount of cover arts on any plan. but u cannot upload
  your cover arts project file unless you have a paid plan." Cover art images (Materials › Cover Art, any number) are
  free on every plan. Their project files (.psd, .ai, .afdesign, .xcf, .procreate, Canva/Picsart/Adobe links, Cover Art ›
  Project Files) need Artist or above.

## In one line (owner, 2026-11-29)
- **Free** (mostly on phones) and **Listener:** make projects and shareable local albums. **Listener** also gets the basic
  cloud features (the cloud library/locker in docs/plan-pricing.md).
- **Paid (Artist and up):** everything cloud-syncing in the Content Drawer, self-hosted server file hosting, and the rest
  of GitHub for music.
- **Not enforced yet (owner, 2026-11-29):** plan enforcement is a release feature. The tier gates are built behind one
  server switch, `ENFORCE_PLANS`, OFF until release work in December, when the owner revisits it. While off, everyone
  gets the full drawer. The library-list sync after the trial is left as is until then.

## Phase 1b as built (2026-11-29)
- **One plan store:** `cloud_users.plan` (trial = Free, listener, artist, producer, collective, label; the old supporter and custom count as Artist level) plus a `pro` flag
  (Music Player Pro, bought or subscribed; passes the drawer gate whatever the tier). Both are set in the admin Accounts page. The app only reads them (GET /v1/cloud: tier, pro,
  drawerSync, enforced) and caches the answer for offline use.
- **One switch:** `ENFORCE_PLANS` (worker variable, default OFF). Off: everyone gets the full drawer and the free week never runs out. On: drawer uploads (`dr:<id>` keys) are
  refused below Artist unless `pro`, and the trial's one-week limit applies. The 5 GB cap is unchanged.
- **Cloud:** source files (DAW, design) go up as `dr:<id>`; images and the folder list keep their old path. Below the gate the library list carries no source files, links,
  versions or icons. Losing the gate only stops syncing; nothing local is removed.
- **Storage tools:** ⋯ in the drawer header and Settings › Storage. Clear duplicates (same project, sha256), Clean up (big files over 25 MB, unused files, empty folders, preview
  cache), lossless PNG rewrite (pixels checked). Everything removed waits in Recently deleted for 30 days. **Not built:** WAV/AIFF to FLAC (no MIT/BSD encoder vendored),
  duplicates across projects, JPEG/WebP recompression.

## One drawer, opens where you are (owner, 2026-11-29) — next after phase 1b
- **Remove the Creator's early built-in drawer.** The app-wide Content Drawer replaces it everywhere, including in the
  Creator (placing assets on the canvas, dragging onto parts, tags and part designation keep working through the one drawer).
- **Dynamic opening:** when the drawer was closed, opening it goes to what you're working on:
  - on a project/album page: that project's **current version** folder (Master unless you picked another version);
  - on a song (track menu / selected song): that song's track folder;
  - in the Creator on a **CD**: that project's Materials › **CDs**, on that CD's files; on a **vinyl**: Materials ›
    Vinyls; on **cover art**: Materials › Cover Art;
  - anywhere else (Library, Feed…): where you last were in the drawer.
  If it's already open, it stays where it is unless you click "Go to current" in the header.
- **Quick Drawer (owner, 2026-11-29):** replaces the Creator's early built-in drawer inside the editors (CD, vinyl,
  cover art). A very simple drawer in a **small square window** that shows **icons of image assets** (cover art first).
  Find a picture and drop it into what you're making. **Dynamic** (opens on the current project's images, like the full
  drawer) and **searchable**. A button in it opens the full Content Drawer at the same place.

## Folder deck (owner, 2026-11-29) — next after "one drawer" lands
The row of pills under a project's tracklist (today: "Undesignated · 0" and "Instrumentals · 0") becomes the **folder deck**.
- Each pill is a **toggle**: click to open its folder's contents right there under the tracklist, click again to close.
  Remembered per project.
- Each pill is **linked to a Content Drawer folder**: Undesignated → that version's Tracks › Undesignated, Instrumentals →
  the instrumentals folder. What you change in one shows in the other.
- **Customisable:** right-click a pill (or a "+" at the end of the deck) to swap it for, or add, any other drawer folder of
  that project (Materials › Cover Art, Marketing, a custom folder…). Up to **6** pills. Reorder by dragging; remove with ×.
  Undesignated and Instrumentals are the default two.
- The count after the name is the number of items in the folder. Dragging files onto a pill files them into that folder.
- **Details (owner):** never show the words "folder deck" in the app. Right-clicking anywhere on the deck lets you choose
  which folders are there. With no folders linked, the deck shows one empty, hollow (dashed outline) pill reading
  **"Link folder"**. After you add one, a small **+** pill stays at the end to add another, until there are 6; then the
  + goes away.
## One drawer, opens where you are: as built (2026-11-29, branch drawer-one)
- **The Creator's built-in drawer is gone** (its in-canvas panel, the status bar launcher, its Ctrl+Space handling, Dock in Layout, and the Content Drawer panel in the Creator workspace). Ctrl+Space in the Creator opens the app-wide
  Content Drawer (#dwhost). Same store as before (c.drawer: folders, tags, parts, assets), so nothing was lost. In the Creator an image placed from the drawer goes on the canvas or a part (drwPlace); outside it is used as a cover.
  "For this part" shows in the drawer only while the Creator is open.
- **Quick Drawer** (qd* in index.html): a 280 × 280 floating window opened from the status bar's Quick Drawer button, over the CD, vinyl and cover art editors. Thumbnails of the project's pictures (covers first, then logo, artist
  picture, imported and design images), a search box, drag to the canvas or a part, double-click to place (the full drawer's own drag code). Moved by its title, spot kept in S.prefs.qd. "Full drawer" opens the Content Drawer in the
  same folder as "Go to current". Solid in every look (panel colour on --sxsolid).
- **Dynamic opening** (dwHere): a closed drawer opens on a song's track folder (its track menu open, or a song selected), in the Creator on Materials › CDs / Vinyls / Cover Art (the CD's or vinyl's own file picked), on a project page on the
  project's current version (Master, or the version you were last in: DW.ver), anywhere else where it was last. An open drawer stays put. The header's "Go to current" goes there, hidden when there is nothing current.
- Tests: desktop/test/make-fixture.js (a fresh data folder with a project, 3 songs, a cover, a CD and a vinyl; the suites use it when COMPASS_CFG is not set), quick-drawer.e2e.js, content-drawer.e2e.js (rewritten).

## Send to, and light copies (owner, 2026-11-29) — next after the folder deck
- **Right-click a file › Send to…** opens a picker of projects, versions and folders (search, recent places first). Send
  to a folder in the same project moves it; to another project or version it copies it (with Move instead as a choice).
  Multi-select works.
- **Dragging between folders that sit in different projects or versions copies** (inside the same parent folder it
  moves, as today).
- **Light copies:** a copy points at the same stored file, so it takes no extra space. It only becomes a true, separate
  copy when one side is **changed or renamed** (copy-on-write). Deleting one side never deletes the other. The drawer
  shows a small "linked copy" mark until then. Storage counts each stored file once.

## Cloud by default, keep folders on this computer (owner, 2026-11-29)
- On a subscription plan, **everything in the Content Drawer lives in the cloud automatically.**
- **Keep on this computer** is a per-**folder** switch (right-click a folder › Keep on this computer). Kept folders stay
  downloaded and work offline; everything else is cloud-only and downloads when opened (with a small cloud mark, and a
  short local cache that can be cleared).
- **Single files can't be kept on their own.** To keep one item offline, **Export** it to a folder on your drive (right-click
  › Export…).
- Free plan: unchanged (the drawer is local only).

## Send to, light copies, keep on this computer: as built (2026-11-29, branch drawer-sendto)
- **Send to…** (file menu, Ctrl/Cmd-click for several) opens a picker (modal `dsend`): search, recent places (`S.prefs.dwRecent`), projects › versions › folders. A place in the same project and version
  moves the file; another project or version copies it (a "Move instead" box turns that into a move). Imported files and DAW/design files only: covers, logos and songs keep their own rules.
- **Dragging** a file onto another project or version copies it; inside one project and version it still moves.
- **Light copies:** a copy is a new `ups` entry with `lk` (the stored file it reads). The DB layer follows `lk` (`drwRoot`), so nothing else changed. Writing to either side (DB.put), renaming either side (`drwSplit`)
  makes a real copy; deleting the stored file hands its bytes to a copy (`DB.handOver`). A link mark shows on both sides until then. cloudKeys, Storage, compression and Clear duplicates count the stored file once.
- **Cloud by default (paid plans, same gate):** `cloudKeys` also takes every project's drawer files (not noCloud). `S.drwUp` notes which are safely up there. Right-click a folder › Keep on this computer
  (`D.keep`; the project folder keeps everything under it) keeps it downloaded; everything else shows the cloud mark, can be cleared from this computer (⋯ › Clear local cache) and downloads when opened
  (`drwPull`). Another computer fetches only kept folders' files by itself. Pictures a design uses are never cleared. Free plan: unchanged. Single files: Export… (no per-file keep).
- Test: desktop/test/drawer-sendto.e2e.js. No worker change: light copies and the keep switch travel in the library list's drawer data (`lk`, `keep`).

## Now Playing card as a widget and as its own window: what the shell needs (2026-11-29, next full installer)
The Now Playing card (Simple / Advanced, tracklist, CD deck) is built inside the app. Two more places for it need `main.js` and `preload.js`, so they ship only with a full installer build (not a Hotfix):
- **Desktop widget:** a frameless, always-on-top, transparent `BrowserWindow` (no taskbar entry, `skipTaskbar`, `alwaysOnTop: 'floating'`), sized to the card (Simple 380 px wide, Advanced 520 px; height follows the tracklist and CD deck), draggable by its cover and grip, its spot remembered per display.
- **Own window:** a normal resizable window with the card filling it (the same page in a `?card=1` mode that renders only `#dwisl`, always open).
- **Both mirror playback over IPC.** The main window stays the one player. `preload.js` adds `tpDesktop.card` with `open(kind)` (`'widget'` or `'window'`), `close()`, `state(cb)` (receives `{ cur, playing, pos, dur, vol, rep, shuf, queue, proj, mode }`) and `send(cmd)` (`toggle`, `prev`, `next`, `seek`, `play-song`, `play-col`, `goto-col`, `mode`). `main.js` relays between the player window and the card windows (`card:state` out, `card:cmd` in) and closes them with the app.
- **In the app:** the card's ⋯ menu already has Pop out, disabled with the tooltip "Needs the next installer". When `tpDesktop.card` exists, enable it, hide the island card while a window is open, and offer Widget / Window there.
- Light and dark follow the app's theme (sent with the state); reduced motion is respected in both.

## Folder style presets (owner, 2026-11-29)
The drawer is artist-shaped today. People choose a **folder style** that fits how they work: **Artist**, **Producer** or **Manager / Label**.
- They choose it on first use of the drawer, and can change it any time in Settings › Content Drawer or the drawer's ⋯ menu.
- Switching style never moves or deletes files. It only changes the preset folders and how the drawer and Quick Drawer are laid out.
- **Artist:** today's layout: Projects › versions › tracks, plus Materials.
- **Producer:** projects and the drawer are organised around what producers use. The preset folders are:
  - Drum Kits
  - Samples & One-shots
  - Loops
  - MIDI
  - Presets
  - Plugins & VSTs (installers, plugin folders, licences)
  - Templates (DAW templates)
  - Beats (instrumentals, with BPM and key)
  - Stems
  - Sessions (DAW project files)
  - Collabs
  - Placements
  Kits and folders can be shared with the normal share and export system (private links). Uploaded files aren't inspected. Reports go through the admin panel's takedown tools, as for everything else.
- **Manager / Label:**
  - A root **Artists** folder, with one folder per artist named after them and showing their picture.
  - Inside each artist: their full discography as **Projects › Tracks**, plus an **All songs** view.
  - The artists come from artist names on projects in the library. When group projects land, they also come from artists who added you as their Manager or Label. Those shared projects show here within the permissions the artist allowed.
  - The Manager **Quick Drawer** shows artist names and pictures, then projects, then tracks, or all songs. It never shows project files or session material; those are only in the full Content Drawer.
  - Manager/Label extras: Marketing, Press, Contracts & splits, Release plans.
