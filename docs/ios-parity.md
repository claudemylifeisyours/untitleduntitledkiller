# iPhone app vs phone web app: what's missing (Dec 6)

Owner: the native app must do everything the phone web app does. Split:
- **Compass desktop session**: Library, Project / album screen, Song menu, Folder, Converter.
- **Gizmo**: Store, Search, Profile / posts, Messages, Player / queue, Settings.
Tick items off here as they land.


Paths: `W` = `backend/token-server/src/mobile.js`, `S` = `ios-app/native/Sources`. Edit ops go through `Edits.send` or `lib.apply`. Both land in `Edits.send` (`S/Core/API.swift`), and `Library.applyLocally` (`S/Core/Library.swift`) mirrors them, so each new op also needs a case there. I read the code but did not run either app. I did not check rows that appear in both clients.

Swift's `Col` model (`S/Core/Models.swift`) lacks several fields many items below need. These are `covers`, `logo`, `alt`, `instHidden`, `cutsHidden`, `actShow`, `noCloud`, `source`, `from` on tracks, and `cutDirs`/`cutLoose` on the cloud object. `discs`/`discOf` are decoded but never used.

## Library

- **Undesignated and All songs views** (`renderUndes`, `renderSongsAll`, `udGroups`): library-wide lists of every project's undesignated songs and every cloud song. No edit op; it is read-only. Swift: new `LibraryView` sub-view, plus `cutDirs`/`cutLoose` in the cloud model.
- **Undesignated folders** (`udDirMenu`, `udSongMenu`, "New folder…"): ops `newCutFolder`, `renameCutFolder`, `deleteCutFolder`, `cutFolderToProject` (Convert to project), `moveToCutFolder`. Swift: new `UndesignatedView`.
- **`udSongMenu` rows**: ops `undesToProject` (Move to tracklist and Move to project), `moveToInst`, `undesRemove`, `moveToCutFolder`.
- **Collaborations tab** (`coWLoad`, `coWOpen`, `coWFiles`, `coWAccept`, `coWDecline`): shared projects and folders, file downloads and package versions. Routes: `GET /v1/collab/mine`, `GET /v1/collab/p/:id`, `POST /v1/collab/p/:id/links`, `POST /v1/collab/accept`, `POST /v1/collab/invites/:id`. Swift only accepts collab cards in chat (`MsgCollabCard`). Needs a new `CollabView`.
- **Live-follow albums** (`lvWLoad`, `lvWRemove`): "Remove from library" for a followed album. Swift: `AlbumMenu` `.col`.
- **Layout and sort controls** (`renderLibrary`): grid/list toggle, "By category" grouping (`libgrp`, `CO_CATS`), and a "Library opens on" setting. Swift has only Projects/Albums and one sort picker in `LibraryView`.
- **On this phone list** (`renderPhoneSongs`, `spMine`): phone-only songs and a "from your computer, Download / Skip" banner. Swift has the logic in `LocalMigration` but no list screen.
- **Hide/Unhide and "Remove from library…" for owned albums** (`rmRows`, `rmRemoveSheet`, `rmRestoreW`, Settings › Removed albums): route `POST /v1/me/library-state {release, action: hide|unhide|restore|remove}`. Swift: `AlbumMenu` `.owned`, plus a Removed albums list in `SettingsView`.

## Project / album screen

- ✅ partly (Dec 7: type, drawers, activity; logo and Untitled match left) **`phoneProjMenu` "Settings"** (`edProjSettings`): Type picker, logo, hide undesignated/instrumentals drawers, "Show in my activity", "Match to an Untitled link" (`utwOpen`). Ops: `setProjectMeta {type|cutsHidden|instHidden|actShow}`, `setLogo`. Swift: `AlbumDetails` has type but not the rest. Add a settings sheet in `Menus.swift`.
- ✅ **Rename from the menu**: Swift has no Rename row on `AlbumMenu` `.col`. Op `renameProject` already exists in `AlbumDetails`.
- ✅ (Gizmo's CoverSheet) **Cover management** (`coverChoose`, `coverUpload`, `pcvOpen`, `coverRows`): choose among covers, upload, set main, download, remove. Ops: `addCover`, `setCover`, `removeCover`. Swift: "Cover" row is a flat/3D note only. Add `CoverSheet` and the `covers` field.
- ✅ **Duplicate project**: op `duplicateProject`. Swift: `AlbumMenu` `.col`.
- ✅ (Dec 7, ShareWindow) **Share** (`openShareW`, `shwPaint`, `shwAct`): link CRUD, whole/discs/custom selection, access, permissions, reset, off. Routes: `GET/POST /v1/shares`, `PUT/DELETE /v1/shares/:id`, `POST /v1/shares/:id/reset`. PLACEHOLDER: "Share" in `AlbumMenu` `.col`, and "Share folder". Add `ShareLinkSheet`.
- **Download as zip, Export cover, Open CD Player** (`downloadCol`, `coverDownload`, `openCD`): client-side. Swift has `Export` on songs only. Add to `AlbumMenu`.
- ✅ **Move to Undesignated…** (`projUndes`): op `projectToCutFolder` (the project is archived with its songs in a new folder). Swift: `AlbumMenu`.
- ✅ (Dec 7) **Disc support** (`discGroups`, `edAddDisc`, `dmore`): Add disc, rename, remove, move songs between discs, "Play with the album". Ops: `addDisc`, `renameDisc`, `removeDisc`, `moveDisc`, `moveTrackDisc`, `setDiscPlay`. Swift's `AlbumView.makeRows` ignores `Col.discs`. Add disc headings and a disc menu.
- **Add tracks** (`addTracksPick`): file picker or "Convert and add". Swift has `ImportSheet` only from the + key, not from the project menu. Ops: `addTrack`, plus a `place` of `inst` or tracklist.
- **Content Drawer** (`pDrawer`): browse and multi-select cover art and songs to download. Swift: new `AlbumView` sheet.
- **Alternates drawer** (`DK.alt`, `drawerMenu`): Swift `drawers()` shows Undesignated, Instrumentals and a synthetic Demos only.
- **Drawer menus**: Swift drawer rows reuse `TrackMenu`. Missing:
  - `drawerMenu` (long-press header): Add instrumentals…, Hide in this project (`setProjectMeta`), Hide in all projects (local setting).
  - `drRowMenu`: Move to tracklist/disc (`moveFromInst`/`moveFromAlt`/`moveFromCuts`), Move to alternates (`moveToAlt`), Move to undesignated.
- **Publish to Portfolio button** (`mpCompose` with "New album: …") on the project page. PLACEHOLDER/absent in `AlbumView`.
- **Cloud state**: "Request from computer" (`PUT /v1/cloud/requests`), "Get cloud storage" (`getStorageSheet`), "waiting for your computer" status, and `POST /v1/cloud/have` per-song availability. Swift: `AlbumView`.
- **PLACEHOLDER (`soon: true`), all in `AlbumMenu` `.col`**:
  - Insights: web has per-song insights in `dswSub('insights')`; the project-level meaning is unclear, so check with the owner.
  - Notes, Comments.
  - ✅ (Dec 7) Post to feed: the cover and name. "With a song" (post_audio, artist profile) still open.
  - Collaborate: the web phone app only receives collabs; sending is desktop-only.
  - Distribute: no web equivalent found.
  - Sort: `F_SORTS` per folder, saved per folder.
  - Edit 3D cover: no web equivalent found.
- **PLACEHOLDER, `.owned`**: "Ownership & history". No web equivalent found.

## Song menu (`songMenu`, `edTrackMenu`)

- ✅ (Dec 7) **PLACEHOLDER Share** (`TrackMenu.shareRows`): `openShareW('track', …)` and "Copy link" in `dswMain`, routes `/v1/shares`.
- **PLACEHOLDER Duplicate** (`songDupSheet`, `songDup`): re-upload then `addTrack` + `setTrackMeta` + `reorder` (Here, or to another project).
- ✅ (Dec 7, discs and projects) **Move** (`songMove`, `songMoveRows`): to another disc (`moveTrackDisc`) or project (`addTrack` + `removeTrack`). Swift `moveRows` has only undesignated/instrumentals.
- ✅ **Add to ▸ another project** (`songAddSheet`): `addTrack`.
- ✅ **Status as a picker**: Swift `cycleStatus` cycles instead. Add a sheet with `setTrackMeta {status}`.
- **Versions**: Swift `VersionsView` only switches the active version. Missing from `dswSub`:
  - rename: `renameVersion`
  - delete: `deleteVersion`
  - "Add new version…": `addVersion` + `setActiveVersion` (Swift has this under "Replace audio")
  - waveform preview
  - Key/BPM chips: `setTrackMeta`
- **Instrumental and alternate links** (`insRows`): Play/Go to song or instrumental, Link…/Unlink…, parent/alternate rows. Ops: `linkInst`, `unlinkInst`, `moveToAlt`. Swift: `TrackMenu`.
- **Source tags** (`srcChip`, `srcSheet`): "From @x", View profile, Remove tag. Op: `clearSource`. Needs a `Track.from` field.
- **"Source link" row** (`lkSrcSheet`): Swift has "Open on <site>" only.
- **Move to undesignated from `edTrackMenu`**: exists. "Get cloud storage" is missing.
- **PLACEHOLDER `OwnedSongMenu`**: "Change version" and "Details" (digital-album songs).
- **Add to queue for a whole project** (`colQueue`): Swift has it.

## Folder (`fMenu`, `fHero`)

- ✅ Move folder, nested folders (Dec 7); Share folder still open. **PLACEHOLDER**: "Share folder" (`openShareW('folder', id)`) and "Move folder" (`moveIntoFolder` / `moveOutOfFolder`, supports nested folders).
- **Change icon…** (`fIconOpen`): op `setFolderIcon`.
- ✅ (Dec 7) **Disband vs Delete** (`fDisband`, `fDelete`): Swift has a single Delete, which is `disbandFolder`. Web's Delete can also trash the contents. Op: `deleteProject` per child plus the folder.
- **Folder sort** (`F_SORTS`) and a folder hero with Play/Shuffle/Share. Swift: `FolderView`.
- ✅ (Dec 7) **Nested folders and "Move out of <parent>"**: Swift `FolderView` is one level.

## Player / queue

- **Shuffle and Repeat keys** (`pbxHTML`, `data-pb="shuf"/"rep"`): Swift `Player` has `shuffle` and `repeatMode`, but `PlayerView.island` shows no buttons. Add them to `PlayerView`.
- **Queue management** (`data-pb="q"`): Swift `QueueSheet` lists and jumps only. No reorder, remove or clear.
- **Devices / Playback sync** (`hubSheet`, `hubTo`, `hubPull`, TV view toggle, Settings switch): routes `/v1/hub/state`, `/v1/hub/cmd`, `/v1/hub/ws-ticket`, `/v1/hub/register`. Swift `Core/Hub.swift` only has `openInDAW`. Add `DevicesSheet` to `PlayerView`.
- **"Download song" in Now Playing**: Swift has it in `TrackMenu`.
- **CD Player page** (`openCD`, `discFor`): 3D CD screen with a disc list. Swift has the 3D case in `PlayerView` but no CD page. `SideMenu` rows Launcher, CD Player and Creator are marked LATER.
- **PLACEHOLDER Comments** (`PlayerView.CommentsSheet`): "not available yet".
- **Timed comments on song posts** (`stmTcAdd`, `stmTcLoad`) and plays counting: `POST /v1/posts/:id/play` is noted as PLACEHOLDER in `FeedView`.

## Store

- **Entire Store tab missing in Swift** (`renderStore`, `renderAlbum`, `st.store`): browse by artist, free "Get" (`POST /v1/claim`), paid `buySheet` (`POST /v1/store/checkout`, Turnstile + Stripe), `buyReturn`, "Sold out". Swift reads only `/v1/store/:id` for covers and models.
- **Sealed albums** (`unsealAlbum`: `POST /v1/tokens/:id/redeem`, "Open album"). Swift has no sealed state.
- **Collectibles teaser** (`collectHTML`), a coming-soon placeholder.
- **Per-disc options for digital albums** (`data-admore`: Play disc, offline, Export disc zip). Swift `AlbumView` `.owned` ignores discs.
- Swift home: a new `StoreView` plus `RootView` entry.

## Profile / posts

- **Edit profile** (`pfEditSheet`, `pfPic`, `claimName`): name, username, bio, location, website, Instagram, TikTok, roles, avatar and banner. Routes: `PUT /v1/me/profile`, `POST /v1/me/handle`, `POST /v1/me/avatar`, `POST /v1/me/banner`, `DELETE /v1/me/banner`. PLACEHOLDER comment at `ProfileView.swift:481`.
- **Follow / Unfollow / Requested** (`pfFollow`): `POST` and `DELETE /v1/follow/:handle`.
- **Followers / Following / Friends lists** (`pplData`): `GET /v1/u/:h/followers|following|friends`. Swift shows counts only.
- **Profile tabs**: Replies, Media, Likes, Songs, Releases. Swift has Posts only.
- **Profile "more"** (`pfmore`): Share profile, Artist profile. Swift has neither.
- **Artist profile** (`renderArtist`, `#/artist/:h`) and its editor (`renderArtEd`, `PUT /v1/me/artist`, hero, accent, top songs, sections). Absent in Swift.
- **Saved posts** (`renderBookmarks`, `GET /v1/me/bookmarks`). Swift bookmarks posts but has no Saved list.
- **`mpMenu`**: Pin or Unpin to Portfolio (`POST` / `DELETE /v1/posts/:id/pin`). Present in Swift (`PostCard` menu). Not a gap.
- **Community and Stream** (`stmRender`, `/v1/communities`, `/v1/stream/global`, `/v1/stream/trending`, `/v1/stream/suggested`). Swift omits the global feed on purpose, per its `ProfilePosts` header comment.
- **Tips** (`stmTipOpen`, `/v1/tips/config`, `/v1/me/tips`, `POST /v1/tips/checkout`). Absent.
- **Veteran, region and activity**: `/v1/me/veteran`, `/v1/me/region`. Absent.
- **Settings › "Show my activity"** (`presToggle`, `PUT /v1/me/presence`): Swift reports presence but has no toggle.

## Messages

Swift has the Chats/Requests boxes, send, react, voice, polls, photos, files, songs, PIN and Saved Messages.

- **`wmMsgMenu`** (Swift has only React, Copy, Save to Photos):
  - Reply: send a body with `reply`.
  - Forward… (`wmFwdSheet`).
  - Pin/Unpin: `POST /v1/msg/chats/:id/pins`.
  - Edit (24 h): `POST …/messages/:id/edit`.
  - Delete for me: `…/hide`.
  - Delete for everyone: `…/delete`.
- **`wmRowMenu`** (Swift `ChatRow` has none):
  - Pin chat, Mute (`POST /v1/msg/chats/:id/mute`).
  - Mark as read (`POST …/read`).
  - Leave channel/group or Delete.
  - Archive, folders (`POST …/prefs`, `PUT /v1/msg/prefs`).
  - Block (DM).
- **New group** (`wmNewGroup`), **New channel** (`wmNewChan`: public handle), **Join by link** (`joinask`): `POST /v1/msg/chats`.
- **Group/channel info** (`ic`): members and roles (`POST …/members`, `…/role`), invites (`…/invites`, `…/invites/:k/revoke`), bans (`GET …/bans`), profile (`…/profile`), disappearing timer (`…/ttl`).
- **Voice-message speed** toggle 1×/1.5×/2× (`WA.speed`).
- **Typing indicator**: Swift has the `typing` route.
- Swift home: `MessagesView.swift` (`ChatRow`, `Bubble`, `NewMessageSheet`, a new `GroupInfoView`).

## Settings (`settingsSheet`, `renderPSet`, `csOpen`)

- **Cloud library** (`renderCloudSet`): storage bar and plan, on/off (`GET`/`PUT /v1/cloud/settings`), scope pick/all, per-project "Sync to cloud / Keep on this computer" (`setProjectMeta {noCloud}`), "Remove from cloud". Swift has nothing. Add a `CloudSettingsView` in `SettingsView`.
- **Playback sync** switch and device list. Needs `Hub.swift`.
- **Undesignated / Instrumentals drawers** on/off globally (`cutsOff`, `instOff`).
- **Light/dark Auto**, "Use my desktop theme", "3D CD on Now Playing".
- **Messages PIN** row. Swift has it in the Messages menu, not in Settings.
- **Show the walkthrough** (`walkStart`), **Get desktop app**.
- **Account**: web "Your account" opens the profile settings page. Swift has Sign out only.

## Search

- **Whole Search tab absent** (`renderSearch`, `srvSearch`): All/People/Posts segments, plus the library and Store. Route: `GET /v1/search?type=users|posts&q=`. Swift uses `/v1/search` only in `NewMessageSheet`. Add `SearchView` as a `RootView` entry.

## Converter (`cvwOpen`, `cvwRun`)

- **Formats**: web offers MP3, WAV, FLAC, M4A, OGG, Opus and AIFF. Swift `ConvertView.formats` offers M4A, WAV, FLAC and AIFF only.
- **Convert and add into a project** (`CVW.into`, "Put it in Instrumentals / The tracklist"): feeds `addTrack`. Swift always writes to "Converted by Compass".
- **Conversion history** (`cvhHTML`, `cvhAct`): Swift has `ConvertHistory`, so this is not a gap.

## Other

- **Notifications**: Swift has the sheet. Web adds a profile "Notifications" tab. Not a gap.
- **Onboarding walkthrough** (`WALK_CARDS`). Swift has `SetupView` only.
- **Draw a post from a project**: see "Publish to Portfolio" above.
- **Untitled matching** (`utwOpen`, `utMatch`): the worker reads an Untitled link and matches songs by title, then applies `reorder` and a cover. Wide screens only in web, so low priority.
- **`popMenu` / `popPanelMenu` / `navOrder`**: desktop-width features, not phone. I left them out.