# Owner requests, 2026-11-27 night to 11-28 (to build)

Collected from chat so nothing is lost. ✅ done · 🔨 a builder has it · ⏳ not started.

## Library, projects, menus
- ⏳ Web and phone: the Library's switch order is **Albums**, then **Projects**.
- ⏳ **Publish:** turns a project into an album. The album moves to Albums, and the original project is archived.
- ⏳ **Published albums on the feed:** they can be pushed to the feed and shown on your page after you certify you own the music.
  - If a distributor flags it, it's taken down from public display.
  - It can still be shared privately if it passed our copyright checks.
- ⏳ Desktop: the **Library** sidebar item stays highlighted on a project page, and a **back arrow** at the top left returns to the Library.
- ⏳ The Library's count in the sidebar ("Library 4") is broken. Counts go inside a proper **badge** that shows what it counts, and stay persistent.
- ⏳ Web and phone **⋯ menus with every desktop function:**
  - Open, Play, Add a track, Add to queue, Share, Duplicate, Make deluxe, New sequel;
  - submenus: Edit ›, Cover & CD ›, Export & files ›, Release ›, Family & folder ›;
  - Delete, Show cover in 3D.

  The owner: "EDIT. MORE LIKE THIS PLZ. AS IN FUNCTIONS".
- ⏳ **Long titles** are properly supported on all platforms: wrap or clamp cleanly, never overlap buttons.
- ⏳ **ZIPs accepted on all platforms** (web and phone zip import).
- ⏳ **Group projects should work:** shared projects with roles. "make it".
- ⏳ **Email:** projects and files can be emailed from the Share button.

## Player and CD Player
- ⏳ The volume icon toggles **mute**, with a muted icon.
- ⏳ The cover pop-up's dots: **reverse the scroll direction**.
- ⏳ The CD viewer's tracklist panel is clipped on its left: fix the layout.
- ✅ The player bar waveform was flat for cloud or remote songs (fixed 2026-11-28).
- ⏳ When playing on the web or another device, the desktop CD Player should already have that CD loaded in the background.

## Notifications and messages
- ⏳ Notification cards (likes, follows) are hard to read on glass. Make them readable, and they **clear after a couple of seconds**.
- ⏳ "The cloud said 503" when posting a 38.7 MB song: investigate, and the 20 MB compression applies.

## Launcher / DAWs
- ⏳ "Compass Music Player can't find FL Studio" and "Could not open: That program was not found", although FL Studio is added. Also: **let people set where the FL Studio .exe is** (a Change location… item in the DAW's menu).
- ⏳ Images can be linked to **Photoshop and Illustrator** projects.
- ⏳ **BandLab integration:**
  - link BandLab projects through the DAW linker;
  - explore a BandLab launcher;
  - link a BandLab account to a Compass account so its projects and folders show in Compass, one way (links come from BandLab).

## Social ("Compass")
- ⏳ **Communities** in the social feed.
- ⏳ The social app is called **Compass**; later it branches into its own app ("Twitter for music").

## Admin
- ⏳ The admin panel's Accounts page: "Firestore denied the request. Paste the new rules into Firebase (backend/firestore.rules)". The owner needs to paste the rules (steps sent in chat), or we deploy them with the Firebase CLI if credentials are given.

## Pricing (see plan-pricing.md)
- The music manager is **free**: everything Untitled charges for, except cloud storage and cloud features, is free out of the box.
- **Music Player Pro** has exclusive features like the **CD Creator**. The album cover editor stays in the free version.
- **Buying Pro directly from us:** $9.99–$10 for lifetime access to the full app, minus cloud features, plus free subscription months.
  - The owner said **2 months** in one message and **3 months** in another: to confirm.
- **Pro on Apple:** includes **300 GB** of storage.
- **3 months of a Pro subscription** unlock the full app on all platforms.
- **The web app requires a subscription.** People who can't pay can download the free desktop app (Windows or Mac).
- **No cloud uploads without a cloud subscription** (music can't leave local storage).
- **More storage for less:** WAV stored as lossless FLAC, each file stored once, cold storage for originals (see chat 2026-11-27); the owner wants this.

## Content Drawer layout (owner, 2026-11-28) — for the Content Drawer everywhere builder
- **Pop out:** it can be pulled out into a **window of its own**, independent of the app (like the CD Creator's own window).
- **Default placement:** opening it **replaces the sidebar** by default. The drawer takes the left column, and its folder tree and grid fill that space.
- **Dock to the bottom:** it can also be docked at the bottom, where it **takes the playback deck's place**.
  - The player shrinks to a small **island at the top right** with basic playback (play/pause, previous, next, song, a thin progress bar).
  - **Clicking the island magnifies it:** it opens up with everything the full player bar has (seek, shuffle, repeat, queue, EQ, CD visualizer, volume, devices).
- The three placements (sidebar, bottom, own window) are switchable from the drawer's header. The app remembers the last one.
- **The expanded island's look:** the owner's reference is `docs/refs/player-island-expanded.png` (like iOS's Now Playing card).
  - A tall glass card with rounded corners over a blurred app.
  - The **cover art** big and square at the top.
  - The **song title** bold, the **artist** below, and a ⋯ menu on the right.
  - A thick **progress bar** with the song's colours (gradient), and elapsed and remaining times under it.
  - Big **previous / play / next** in the middle.
  - A **volume** slider with speaker icons at both ends.
  - A **devices** pill at the bottom (Compass Connect: play on another device), like iOS's AirPlay button.
  - Everything else the full player bar has (shuffle, repeat, queue, EQ, CD visualizer) lives in the ⋯ menu or a small row.
- **The player island stands on its own** (owner): you can **drag it anywhere** in the app and it stays there, and **pop it out into its own small window**, whatever the Content Drawer is doing. You can choose the island even when the drawer is closed or docked to the side. The island shows its normal small form and opens to the Now Playing card when clicked, in the app or in its own window.
- **Desktop widget** (owner): the player island can become, or create, a **desktop widget**. It's a small frameless player that sits on the computer's desktop outside the app window. It can be made **persistent**: it stays after the main window closes, and comes back when the computer starts (opt-in). It has the same small form, opens to the Now Playing card when clicked, and is movable. This needs the app shell (Electron windows, start at login), so it ships with a full installer, not a hotfix. A reference image is to come from the owner.
- **Widget reference** (owner): https://github.com/walidm232007-prog/PC-Widgets, *PC Widgets* by Walid Mahmud, MIT licence, Python/Qt. What to take from it:
  - **Look:** iPhone/Mac-style rounded translucent cards with frosted or liquid glass that show the blurred wallpaper behind them, the same continuous corner curve everywhere (26 px), and capsule buttons.
  - **Layers:** a widget can sit **on the desktop** (under every window, like part of the wallpaper; on Windows this means parenting to the desktop's `WorkerW` / `Progman` layer, `widgets/core/behind.py`, `board.py`), **floating**, or **always on top**.
  - **Hotkey:** a global hotkey (theirs is Ctrl+Alt+W) brings the widgets to the front and sends them back down.
  - **Snapping:** widgets line up with each other as you drag them, like macOS. A lock stops them moving.
  - **Lifetime:** they live on after the main window closes (a tray icon brings the app back), and can start with Windows.
  - **Media tile:** their media widget reads Windows' media controls (`widgets/core/media.py`). Compass Music Player already publishes what's playing to Windows (`navigator.mediaSession`), so their widget can show and control Compass Music Player as it is.
  - **For us:** the Compass player island becomes a widget window built with Electron: frameless, transparent, its own corner and glass. The desktop layer needs native help on Windows; the MIT licence lets us adapt their approach with credit in `THIRD-PARTY.md`. It ships with a full installer (shell change).

