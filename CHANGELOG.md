# Changelog

Every Compass release, newest first. The app shows the same list under Settings › Changelog.

## 0.4.0 · 2026-12-12

- Credits play as a film with music: every scene, photo and the song SMM by Sxteen Ways, live in the app (Settings › About › Credits)
- Exports and downloads save straight to your Downloads folder and show the file
- The project page Play button keeps its round shape
- APM alternates: hold Alt and drop a song on another to link it as that song's alternate. The Link alternate window has a close button, and the Track menu is more compact.
- Song Details has a Recorded date.
- APM: a project's overflow track list is now called Undesignated Songs.
- The blue outline only shows when you move around with the keyboard.
- Share links allow downloads by default, and the share page's Add to Music Player replaces Export.
- CD Creator: CDs and vinyls designed on the iPhone or the web show up here, pictures included, and a CD or vinyl set as the main one on the phone is the main one here too.
- Song storage is free and unlimited until launch: the storage meter says so, and songs never fill your cloud.
- Fixed: the CD Player could show a case turned around, its back facing you.
- Fixed: the Verified digital album popover was see-through and the album's buttons drew over it.

## 0.3.0 · 2026-12-09

- The Advanced Project Manager has a new look. In the Launcher, switch between Launcher and APM; open a project to drill into its songs, and use Open In Advanced Project Manager to jump straight to it.
- APM: a project's songs show as a tracklist you can read as a Grid or a List, with disc and section headers and numbered rows, laid out in two columns for multi-disc projects.
- APM now captures FL Studio projects you open directly in FL Studio, not only ones you launch from Compass. Your saves are picked up either way.
- Fixed: reordering your own local album from the web or phone app no longer snaps back.

## 0.2.0 · 2026-12-08

- Calls: voice and video calls in one-to-one chats. Call from a chat's header; an incoming call pops up in the corner with Accept and Decline and its own ringtone (Settings › Notifications › Call ringtone turns it off).
- Calls: while you're on a call a bar stays at the top of every page with the timer, mute, camera, screen sharing, call settings and hang up. Expand it into the call window to see their camera or screen large, yourself small, and go full screen.
- Calls: share your screen or one window, picked from thumbnails. On Windows, "Include computer sound" sends what your computer plays, so producers can play their DAW for the other person in stereo.
- Calls: pick your microphone, camera and speakers in call settings, switch cameras, and turn your camera on or off mid-call.
- Calls: "Missed call", "Call declined" and "Call · 3:12" lines appear in the chat, with Call back on missed calls; a missed call also pops up in the corner.
- Calls are private: voice, video and screens go straight between the two computers, encrypted. Compass's server only rings and passes on the connection details, which are end-to-end encrypted too, and keeps only who called whom, when and for how long.
- Calls follow your message rules: only people you can message can call you, blocks stop calls both ways, and a chat or person you muted rings quietly.
- Group projects: Collaborators… is in the project menu under Share (and in the project page's Share and export popup). Invite people with an expiring link you can revoke, or from Social (a card in your chat with Accept and Decline, plus a notification). Each person gets a role (Engineer, Producer, Graphic Artist, Manager, Label, Songwriter or your own mix) and you can change what they can do in each of the ten areas at any time: Hidden, View, View & export or Contribute. A collaborator only ever receives what you allow; what is hidden is never sent to their computer.
- Group projects: accepted projects show in Library › Shared with me, with the owner's name and your role. It is read-only except where you may contribute.
- Group projects: a collaborator folder in the Content Drawer (right-click › New collaborator folder…) asks who it is for. Everything that person sends carries their round profile picture as a badge on its top-right corner, on drawer tiles, list rows and quick-view tiles.
- Group projects: collaborators send contributions with what, why and what it is for. You review them in Notifications › Projects (Notifications now switches between Social and Projects): Commit all or only some parts, Keep as a version, or Decline. A contribution is always a new version; nothing is overwritten unless you tick Overwrite. Lock someone out of their folder, or remove them (optionally sending them a copy of their contributions).
- Group projects: a collaborator's uploads count against the project owner's cloud storage, and collaboration needs a paid owner once plans are enforced. The admin panel has a Collaboration page (projects, members, roles, invites, storage, revoke a link, remove a member, and an on/off switch).
- Group projects: a song's linked FL Studio zipped loop package (File › Export › Zipped loop package) is shared with collaborators who have Project files access, and the Track Menu has a Collaborators folder showing each collaborator folder with their picture badge. A package that is only a path on your computer asks you to keep a copy first. A package a collaborator sends back becomes a new project file on the song when you commit it.
- The Stream: genre chats. Every genre has an official chat made by Compass Music Player, under Communities › Genre chats. Join as many as you like: they do not count as your community.
- The Stream: an artist can mark their community official (Edit community). It carries a badge and their profile links to it.
- The Stream: Regional shows posts and songs from people in your country or state, which you pick in Settings › The Stream. Global is one live room for everyone, with slow mode and moderation.
- The Stream: For you also brings posts and songs from people your follows follow, and says who follows them.
- Themes: Winter, Spring, Summer and Halloween appear in the theme picker during their dates. A seasonal theme you pick stays yours.
- CMP Veterans: the first 100 verified artists get a CMP Veteran badge and a song on the official CMP Veterans playlist, in the Stream tab. They pick the song in Settings; Compass can pick it for them.
- Admin panel (The Stream page): Global room, Regions, Genre chats, Seasonal themes and CMP Veterans controls. Worker migration 038 (migrations-038-ideas.sql) is needed.
- Digital albums: Hide keeps an album you own but takes it out of Albums and the sidebar (Library › Albums shows it under Hidden, with Unhide). Remove from library takes it off your devices and frees the space its songs used; it stays yours and comes back with Restore in Settings › Removed albums. On desktop and on the web or phone app, and the same on all your devices. Removing asks why, optionally. Worker migration 042 (migrations-042-library-removals.sql) is needed.
- Admin panel (Removals page): who hid or removed which album, when, why and how much they had listened, with filters and totals per release. The artists site shows each release's removals and hides as totals with the reasons, never who.
- Convert: any audio or video file (WAV, AIFF, MP3, FLAC, M4A/AAC/ALAC, OGG, Opus, WMA, MP4, MOV, MKV, WebM, AVI and more) to MP3, WAV, FLAC, M4A, OGG Vorbis, Opus or AIFF, with a quality choice (bitrate, or 16/24-bit at 44.1/48 kHz). Video keeps only its sound; tags and cover art are kept where the format allows. On the web app it's in Settings › Convert audio or video.
- Split stems… (Settings › AI tools, on by default): takes a song apart into drums, bass, other and vocals on your own device (the installer carries the model; the web version downloads it once). Saved stems become versions of the song tagged Stems, in a Track Menu folder called Stems.
- Local albums can be shared by link: Share… is in the album's ⋯ menu and on its page (never on Store albums). The link gives people their own copy of the album (every song, the cover and details); it lands in their Albums as a local album they can edit. Worker migration 047 (migrations-047-share-album.sql) is needed.
- FL Studio versions (APM). Every save of an FL Studio project can become a version, kept on your own computer. Versions keep only what changed, and a sample used by many versions or projects is stored once. Give a version a name, mark it as a milestone, tag it, restore it, or Save a version now. The Milestones filter shows only the big steps.
- export any version as a zip (Export zip on its row). Big zips are made in the background, piece by piece.
- Settings › Storage › FL Studio versions shows how much space versions use, per project, with a bar and a limit you choose (5, 10, 20 or 50 GB, or no limit; 20 GB to start). You get a notice at 80% and 90%. A version is never saved if it would pass the limit or leave less than 2 GB free on the disk, and you are told when that happens. Free up space shows exactly what would be removed and how much it frees before anything goes, on every plan. "When full: remove oldest automatic versions" is for the Artist plan and higher; milestones, tagged and renamed versions and the newest 5 of each project are never removed.
- the track editor is rebuilt: a big waveform with the playhead in the middle, an overview strip, Speed and Pitch rulers, and Adjust, Stems and FX tabs. Trim, split, key and tempo (linked or separate) and even out loudness; every edit saves as a new version and the original stays as it was. Even out loudness also works for a whole project or album (Ctrl+Z undoes it). The web and phone app gets Edit audio too.
- storage meters. "X GB of Y GB used" with your plan and a bar shows in your account card, Settings › Storage, the cloud manager, before an upload and at the foot of the web Library. It turns amber at 80% and red-orange at 90%, and when your cloud is full it tells you once. An upload that would not fit is stopped before it starts.
- album folders. In Library › Albums, make a folder, drag albums in and out, or use Move to in an album's menu. Deleting a folder keeps its albums. Share… on a folder sends a link: your own albums are copied for the person who opens it, and Store albums show as Store links.
- when you add a shared album or project from a link, you choose whether it lands in Albums or in Projects. Paste a Compass Music Player link in Convert › Add to Library by link to add it.
- keybinds. Settings › Keybinds lists every shortcut: click one and press the new keys. A key that another shortcut already uses asks first. Reset one, or Reset all. No shortcut fires while you type.
- the Enter key never plays or pauses anything, anywhere. In the Library, Enter on selected songs no longer starts them, and Enter on a focused play, pause, next, previous, repeat or shuffle button does nothing (Space or a click still works).
- Settings › Notifications can hide the Notifications tab in the Library.
- Credits, in Settings › About: Created by Idris A. West and Aiden Smith (truly tamed); Lead Developer and Lead Cuck Coder Idris A. West; Compass Founders and Creative Directors Idris A. West and Sean Brady (Kid Scarz); with Robert Wade (Sxteen Ways), Gizmo, The GM and Cosmo, plus Lead Message Spammers, Lead Liquid Glass Hater, Motivational Speaker, Music Manager Lead and the Guy Who Initially Came Up With This Shit, and a shout-out to Dris's Dad, Jesse and Milo.
- alternate versions you move or link on another device now sync. Before, the server refused a batch of changes that held one.
- the Movie theme is gone, in Compass Music Player on your computer, on the web and on your phone. If you used it, you're on Crystal now, which is the default for everyone. The album Movie by sxteen ways stays in your library.

## 0.1.0 · 2026-12-06

- Alexis 0.1, the first Alexis build. Versions now read Alexis 0.1; updates from Alpha 0.2 arrive by themselves.
- Friends are people who follow each other. Only friends can comment on your posts, and only you see the comments.
- Collaboration: publish a project to people, your Friends or a group chat, choosing the tracks, stems, DAW files and video. They add it to their library as their own version, with its history, rollback and compare.
- Project cards in messages and group chats: preview, version tag, notes, Add Version and Open in your DAW.
- Group chat storage: one owner, a shared pool or split, with usage per member and alerts at 80% and 90%.
- Songs are projects: a shared song arrives as a project, and any song can become one or go into a project or folder. Drop one song project on another to make an album project or a folder.
- Pages can dock into the app window beside the page you are on, or open in their own window.
- Split stems: Vocals, Drums, Bass and Other, on your own computer. Settings › AI tools turns every AI tool off.
- Tighten cuts the silence at the start and end of chosen songs, with one undo.
- FL Studio: New Project makes a zipped clone, renaming keeps the old one in the cloud, Compass Music Player follows your FL Studio version, and crash recovery offers Recover or Promote.
- The player is a small island, docked bottom left by default. Drag it to any corner. It shows the song's waveform and a round volume control.
- Settings opens from your account card. The card shows Projects, Albums and Verified.
- Export song info is per song. A release export carries all the song info in one Song info.txt.
- Play on tells you why your other devices can't be reached, with Try again.
- Playback sync knows each device: Computer, Phone, Web browser or TV. Your phone or the web controls a Fire TV; a TV is controlled but controls nothing, and it can show the cover art or the 3D disc.
- Animated GIF covers on desktop, web and phone: they move while their song plays and freeze when it stops. CDs and vinyl stay still.
- The full-width player bar is the default again; the player island is optional (right-click the bar), stays centred, never covers the sidebar, and grows or shrinks from its top edge.
- CD Player: a big Creator button in the bottom-right corner, no Designs button, and a cleaner song list.
- The update menu no longer lists recent downloads and uploads.
- Notices are smaller, plus many small fixes across the Creator, the Library and the phone version.

## 2.0.187 · 2026-12-05

- Post to your profile: your Portfolio has New post (words and up to 4 pictures) and Notifications. Others like and comment on your posts inside your profile, and can shout one onto their own profile; you are notified. Pin up to 3 posts to the top. On desktop, the web and the phone app.
- Post a song or a project from its right-click menu: Post to my profile, then pick the version (Original or one you added). A project can also post its cover and name.
- Convert: paste a YouTube link, or any SoundCloud song or playlist. The desktop app downloads it on your computer. One YouTube video at a time for now; whole YouTube playlists come with the next app update.
- Messages on the web and phone: a PIN you are typing is no longer cleared, and a wrong PIN says how many tries are left.

## 2.0.186 · 2026-12-02

- Share a project two ways: Share as project gives people their own copy to edit, and Share as live album lets them follow it and hear your changes as you make them. You choose whether they can download.
- Convert remembers what you used in a Conversion history: links and converted files, with where they went. Use a link again, or Save it to keep it at the top.
- Songs added from a SoundCloud or Untitled link show where they came from, next to the FL Studio icon, in the tracklist and in Undesignated, Instrumentals and Alternates. Click the icon to open the link.
- Converting inside a project: choose Instrumentals, Undesignated or The tracklist. Your choice is remembered.
- Phone: Add tracks now offers Convert audio or video and add.
- Sidebar pages can pop out as panels you can move, resize and dock. Drag one back onto the sidebar to put it back.
- Creator: drag the bar on top of the Layers panel to make it taller or shorter.
- Album pages show the release date and song titles set in the Music Store.
- Web: the album page puts the cover beside the tracklist, with the verified badge and the release date on top.

## 2.0.185 · 2026-12-02

- Turning a share link off deletes it. You get 8 seconds to Undo.
- Each project has at most two share links, and sharing the same part again reuses its link.
- Each share link has its own permissions: downloads, add to library, and ask to collaborate. Set them on desktop, web or phone.
- Phone: the song title no longer sits on the CD, and the playing bars sit centred in the tracklist.

## 2.0.184 · 2026-12-01

- Showcase pictures save into one folder (like "The Master Plan - Vinyl showcase"), or one zip. You pick the place once.
- Showcase video: drag the highlighted part of the song as a whole, type the start time, or use the scroll wheel (Shift for 5 s).
- Showcase remembers your last settings for video and pictures.
- Only one sound plays at a time everywhere. Starting a preview pauses the player. The Soundboard still plays over music.

## 2.0.183 · 2026-12-01

- CD and vinyl viewer: an Edit button (pencil) opens the design in the Creator. Fixed the viewer sometimes hiding it.
- Export menu: CD kit is there too.
- Big cover view: move the cursor anywhere in the square around the cover to tilt it, with no jump.
- Soundboard: Drum Pad is gone. Favorites is a star, first in the row.
- Cover Art: Delete button (or the Delete key) for the selected covers. They go to Recently deleted.

## 2.0.182 · 2026-12-01

- Creator: Layers are in the panel, under the tools. Each part has its own group; switch between all parts and just the one you are editing. The floating Layers button only shows when the panel is closed.
- Creator: the Photo tool no longer shows a grid of pictures. Replace opens the Quick Drawer.
- Library: a New project button at the bottom right. The + tile stays.
- Drag-select is smooth, keeps scrolling near the edge, and no longer leaves boxes behind. Its colour follows your theme (red on Classic).
- Store: the CMP Veteran seal is gone from artist names.

## 2.0.181 · 2026-12-01

- Project menu: Archive is now just above Delete.

## 2.0.180 · 2026-12-01

- Fixed: exporting a whole project as a zip stopped working in 0.2.179.
- Library: drag Albums and Projects to swap them. The first one is where the Library opens. Also in Settings: Library opens on.
- Library: Songs is one button at the bottom. It opens Undesignated first and switches to All songs. Collaborations is on the Projects tab.
- Convert: any audio or video file to MP3, WAV, FLAC, M4A, OGG, Opus or AIFF, with quality settings. Video files keep only the sound.
- SoundCloud links: shows which songs are free, opens SoundCloud to download them, then fills in titles, order and cover from the files you pick.
- Untitled links: clearer steps for downloading the zip and adding it.
- Profile headers are no longer zoomed in or shifted next to the profile picture.

## 2.0.179 · 2026-12-01

- Profiles: the bottom section is now called Portfolio, with compact posts and up to 3 pinned at the top.
- Shared projects you work on open like your own project page, with a Collaborating banner and the owner's name linking to their profile.
- Export disc: save one disc of a project as a zip from its menu.
- Fixed the stray green dot on profile pictures.

## 2.0.178 · 2026-12-01

- Showcase pictures: product shots of your CD or vinyl from the real 3D model (front, back, open case, 3/4 hero, disc alone, record half out, flat lay, or the current view). Choose the background (transparent, colour, studio or blurred cover), shadow, shape, resolution up to 4K, and PNG or JPG, as files or one zip. Find it in the Creator's Export menu and in the Showcase item on a design's menu.

## 2.0.177 · 2026-12-01

- Alternate versions: an Alternates folder sits next to Undesignated and Instrumentals. In a song's Track Menu, Create alternate version or Link alternate version makes it the child of another song, with its own DAW link and versions. The parent shows how many alternates it has.

## 2.0.176 · 2026-12-01

- Digital albums can be hidden (they move to a Hidden section in Albums) or removed from your library (you keep your copy; restore it from Settings › Removed albums). It stays in sync on all your devices.
- When you remove an album, you can say why, or skip.

## 2.0.175 · 2026-12-01

- Store albums: when the artist replaces a song, it becomes a new version. A New version tag shows on the song, Change version in its menu picks any version, and the newest plays by default. Paid copies keep every version.

## 2.0.174 · 2026-12-01

- Creator 3D: a navigation gizmo in the corner of the 3D view, in Simple and Advanced. Click X, Y or Z to look along that axis, click again to flip to the other side, drag it to orbit. Zoom and reset buttons sit under it.

## 2.0.173 · 2026-12-01

- The Stream is gone. Messages has its own page in the sidebar and on phones, and profiles stay.
- Messages are on from setup with no PIN. A PIN is optional in Settings for reading messages on another device. You can unsend messages, and videos play in the chat.
- A file dropped while Messages is open goes into the chat.
- Collaboration: accepting an invite takes you straight to the project, even if you tap twice. Shared projects open like your own, with a Collaborating with banner, and show in Projects and the sidebar with their real name and cover.
- Creator: the Disc part shows only the 3D disc.

## 2.0.172 · 2026-12-01

- Collaboration: send a project or a whole folder from a chat. Your friend accepts it and finds it in Library › Collaborations, with every file to download. Zipped loop packages keep versions.
- Projects can show all together or grouped by type (Album, EP, Mixtape, Single), in an order you choose. Folders hold any kind of project and have their own sort.
- FL Studio in the Launcher: favorite, hide and remove items, Favorites only, Set as default, and Send for collaboration on every tab.
- Undesignated and Instrumentals open as a grid of songs, with a list view in columns.
- Deleting a song that is playing stops it at once.
- The extra Store copies of BIG HATER in the Archive were moved to Recently deleted.
- Albums you were given show their cover right away. Zips bring their cover from the largest picture or from the songs.
- Convert takes files and has a Cancel button. Collaborations and Notifications sit under the Library buttons. Like comes before Reply.
- Clicking the player's cover while on that project opens the cover full size.

## 2.0.171 · 2026-12-01

- Convert: shorter, plainer text.

## 2.0.170 · 2026-12-01

- Convert: one Convert button. A link in Add to Library by link is added to your Library, and Project is chosen first.
- Untitled links: Untitled's browser check stops Compass from reading them directly, so Convert offers Open in Untitled and Choose the .zip. The downloaded project comes in with its songs in order and its cover.
- Songs converted into a project go to its Instrumentals by default (or Undesignated, or the tracklist), and Compass opens them there, highlighted until you click them.

## 2.0.169 · 2026-12-01

- Every account now has Movie by sxteen ways in Digital albums. The empty Movie example project is removed. BIG HATER stays free in the Music Store.
- Usernames are lowercase only, and the username box turns what you type into lowercase.

## 2.0.168 · 2026-12-01

- The Stream: genre chats for every genre, official artist communities, a Regional view for your area and one Global room for everyone.
- For you now includes people that the people you follow follow.
- Seasonal themes appear in the theme picker during their season.
- CMP Veterans: the first 100 verified artists get a badge and a place on the CMP Veterans row.
- Content Drawer: tiles no longer slide under the folder list, so right-click and double-click work again.
- The Stream stays centred, and the player island no longer covers its search row.

## 2.0.167 · 2026-11-30

- Profiles: a profile that loads slowly or fails to load can no longer be saved over with blanks. Edit profile waits until your profile has loaded and only saves what you changed.
- Your picture and banner are retried if they fail to load.

## 2.0.166 · 2026-11-30

- Every play button shows Pause while its song is playing, and flips back when it stops, ends or another song starts.
- The waveform on a song card fills in as the song plays.

## 2.0.165 · 2026-11-30

- Showcase video: pick the song and the part that plays, the length (Default, 15 s or 30 s), the shape (square, 4:3, 9:16 or 16:9), the resolution up to 4K and the quality.
- Music Store for Artists: upload a release zip to fill in the release, add a project from your library, and print wholesale code packs with barcodes and QR codes.

## 2.0.164 · 2026-11-30

- Publish to the Music Store works again, and your project stays where it is.
- Untitled: found projects show as cards. Pick one, then Match it to your project or Download it. If Untitled needs you to sign in, the window waits for you and comes back by itself.

## 2.0.163 · 2026-11-30

- Convert: add an Untitled project or a SoundCloud playlist or album to your Library by link, as an album or a project.
- CDs and vinyls from the Creator can be linked or duplicated to other projects, and any one made the main CD or vinyl in one click.
- Content Drawer: project files copy, cut, paste and move between songs; dropping a song asks Move or Duplicate; new Tracklist and Soundboard folders.
- Songs that are in no project can be linked to a DAW project.

## 2.0.162 · 2026-11-30

- Messages: a filter menu, search, a New message window that closes when you leave it, and a menu on each chat.
- Posts: compact actions with Shout and Callout, one waveform per song with timed comments as dots, and activity in place of the handle.
- Profiles show albums as 3D cases with the verified seal.
- Communities can be edited by their owners and moderators.
- Not in a project lists only songs that are in no project.
- The Store no longer moves your projects to the Archive. Projects moved there before are back where they were.
- Content Drawer folder previews stay inside the folder.
- Library cards show the song count on the date line.

## 2.0.161 · 2026-11-30

- The community card on a name opens above everything, in your theme, and is never cut off.

## 2.0.160 · 2026-11-30

- The Stream sits in one centred column.
- Pictures in posts and in the post box fit the window.

## 2.0.159 · 2026-11-30

- Folders under the tracklist: New folder… adds a folder with your own name. Folders you made can be renamed.

## 2.0.158 · 2026-11-30

- Project notifications (invites, new members and contributions) are in Library › Notifications. The Stream's notifications show Stream activity only.
- The Stream no longer has an Upload button. Add a song from the composer.

## 2.0.157 · 2026-11-30

- The player bar shows the cover of a song played from The Stream.
- The play button on the player bar's cover is gone. Clicking the cover opens the project.
- The Stream has an Upload button. It sits in the bottom-right corner when there is room, and always in the tab bar.
- A disc's play button shows only while you hover it, and shows pause while that disc is playing.
- The update notice only mentions playback when something is playing.

## 2.0.156 · 2026-11-30

- The Stream replaces Social, with four tabs: Feed, Stream, Communities and Messages. Its icon is a waterfall.
- Feed: For you, Following and Compass Picks, suggested artists and Trending. Song posts have a waveform with timed comments and a Tip button.
- Stream: songs only, with search and browse rows.
- Messages sit beside the Feed and the Stream on desktop.
- Tips: fans can tip artists. Artists see the exact split in their earnings.
- Communities: join one at a time. Your community and rank show on your profile and posts.
- Profiles show Music first (releases, songs and albums), then Posts, Replies and Media.
- Web and phone: voice and video calls from a chat. Desktop calls arrive with the next installer.
- Phone: the bottom bar is Library, The Stream and Store.
- Phone: swipe the cover on Now Playing for the next or previous song. The cover slides when the song changes.
- Phone CD Player: the song and controls sit at the bottom, clear of the case. Closing it opens that album or project.
- Vinyl: the sleeve has two solid walls, so it never looks see-through when it turns.
- Store covers load faster.

## 2.0.155 · 2026-11-30

- Activity status on profiles: an online dot or "Active 5m ago", what someone is doing, the project they are working on and the song they are playing.
- Activity is on by default. One switch, in Settings › Privacy or on your own profile, hides all of it.
- Project names show only for projects you allow, under Project details › Show this project in my activity. Every project starts hidden.
- Vinyl: the jacket's edges are clean on every screen, with no flecks or strips from its other sides.

## 2.0.154 · 2026-11-30

- Social: a post's song plays through the main player, so the bottom bar shows it and both control the same song. Only one song ever plays at a time.
- Content Drawer follows your theme: the theme's colours and accent, the app's own icons, and the Compass disc for projects and CDs.
- Content Drawer list view shows the date each file was added. Covers are named after their file, with Cover 1, Cover 2 and so on in upload order.
- Content Drawer: drag-to-select is smooth.
- Smoother scrolling: buttons and cards that move with a page are no longer re-blurred on every frame, and off-screen Social posts are not drawn.
- CD Player: digital albums always come first.
- Creator: the Projects button fits in the tab row on every theme.
- The Collaborators window sits above the Content Drawer.

## 2.0.153 · 2026-11-30

- Group projects: open Share › Collaborators… to invite people by link or by Social username, give each a role, and set what they can see or change in every area. Each collaborator gets a folder with their picture badge, invited projects show under Shared with me, and contributions arrive as new versions for you to review.
- Collaborators can send files or whole folders (zipped with their structure). An updated FLP, Ableton, Logic or other DAW project becomes a new project file version of the song; the old one is kept.
- Content Drawer redesign: grid by default with project covers as icons, Sort (Recent, Name, Type, Size), projects grouped by kind, Quick access and Recent, type chips, a Back button and a readable list view.
- Every project in the Content Drawer has Songs, Artwork, Project files, Drum kits and Other. Each song is a folder with its versions, stems, project files and lyrics.
- Play on: switching playback between desktop and web is almost instant.
- Song menu: Versions, Notes…, Share… and Export settings. Remove from project sits above Delete, and Delete on a song that is in other projects only takes it out of this one.
- The song sheet is organised by function, with an Export… window for format and quality.
- A song shared between projects becomes its own copy as soon as it is renamed or edited in one of them.
- Local albums can be edited and dragged back into projects. Free Music Store albums stream while they download, with a Stream only option.
- Albums show their release date, © and ℗ below the tracklist when they are set.
- The idle CD player fills the screen and closes on any click. It no longer appears over windows or outside the Library.
- Fixed: the Creator dimming, and the Track Menu's Content Drawer link.

## 2.0.152 · 2026-11-30

- Simpler menus: the song menu is short, with Track Menu… (song folders, instrumentals, project files and export live there) and Versions › (pick one, or Select version… for the versions window). The project menu is down to 12 rows: Make deluxe and New sequel are under New edition, Duplicate under Family & folder.
- Exports use your saved settings; Export settings… (Track Menu or Settings) changes them.
- Project page: Share and Export are one key (Share link, Export as .zip, Save to data folder, song info).
- Themes: Export a theme as a file from the theme editor, and Import theme… in Settings. The Midnight, Forest, Rose, OLED Black, Sand and Ice presets are back under Custom theme.
- A project's cover can no longer be dropped on its own discs or songs; drag it onto another project instead.
- Music Store: with Plain or Reduce animations, the dizzy stars sit in a ring instead of one stacked star.

## 2.0.151 · 2026-11-30

- Features: type @ and a name to find artists on Social; picking one adds their artist name and links their profile. Plain names still work.
- Publish is back: it makes the album here. If you're a Partner, the Publish window also offers Publish to the Music Store.
- Song rows: the status (Unmixed, Demo) never runs into the FL Studio icon.
- Messages: the safety-number check is gone from chats.

## 2.0.150 · 2026-11-30

- One Artist profile: the Music Store artist page and your artist profile are now the same page, with your Social profile on the right. Play albums you own right from it.
- Your Artist profile keeps its own bio, picture, location, website, Instagram and TikTok, separate from your Social profile. Edit it with Edit page.
- Settings › Storage: a simple Auto sync switch. On: every project, album and CD design syncs to your cloud by itself.
- Your own albums and their Music Store versions are now two separate things: your project goes to your Archive and stays yours to edit; the Store version is a read-only copy. Deleting one never touches the other.
- Music Store for Artists: a website for your releases (sales, new releases and editions, new covers, bonus tracks, vinyl). Open it from the Music Store or your Artist profile.
- Albums in the Music Store can have a vinyl: switch between CD and Vinyl on the album page.
- Content Drawer covers: double-click opens the cover; right-click to link a Photoshop or Illustrator file or save it to the cloud.
- The Unmixed status dot no longer squeezes into a line. Play on says just "No other devices are online".
- Soundboard: Discord mode plays your sounds and your voice through a virtual mic (pick CABLE Output as your mic in Discord); your voice always stays louder than the sounds. A Mic slider sits next to Vol, and every sound has its own Volume… on right-click.

## 2.0.149 · 2026-11-29

- Creator project screen: CDs come first, then Vinyls and Covers. Drag a section's heading to put them in any order, and drag covers to reorder them.
- Music Store album cards no longer show the artist badge next to the name; the green verified seal already says it.

## 2.0.148 · 2026-11-29

- Animation style in Settings: Liquid Glass (the springy glass motion) or Plain (simple, still changes). Sliding highlights can be turned off on their own, and Reduce animations stops them too.
- New style: Tamed, a rose-pink on wine-black look with a blush light mode.
- CD Creator Simple view: the case sits still until you press Spin.
- Creator: New cover and New vinyl can start blank, with no project. Link it to a project later.
- The Cover window shows the cover art made in the Creator. Pick it and Save cover to make it the project's cover.
- Click the cover or song name on the player bar or the island to open the project or album that's playing.
- Converter: Save to › New project makes a project named after the playlist or source. Convert closes the window and keeps working in the background, with its progress at the bottom of the window.
- Owned digital albums: click the green seal for the copy number, edition and mint date. Hover a disc's icon to get a play key for that disc.
- A song's date shows the date of the version that plays (Original shows the song's own date).
- Content Drawer: the list view (Details) shows each item's real name, with its type and count in their own columns.
- Content Drawer: the folder tree is easier to read (smaller indents, long names end in … with the full name on hover), and the search box has its own row.
- Content Drawer: right-click any folder, the Master project included, for Export as zip… (keeps its folders). Every file has Export…, and a selection exports as one zip.
- Content Drawer: opening a file (Open in Creator, Play, a project file) takes you there and closes the drawer, unless the drawer is pinned.
- Content Drawer can be added to the sidebar (right-click the sidebar, or Settings › Sidebar).
- Renaming a project or folder on its page: Enter saves, Esc puts the old name back.
- Player bar: hover the cover for a play/pause key. The Updates, downloads and uploads key (bottom left) shows the converter's progress while it works.

## 2.0.147 · 2026-11-29

- Check for updates no longer shows a floating note: the update key spins while it checks, and the answer comes in one window.

## 2.0.146 · 2026-11-29

- Ctrl+Z with nothing to undo (or redo), and pinning a project, no longer show a note over the page.
- Creator tabs: a long project name ends in … and no longer runs under the tab's ×.
- Creator (Simple): the player island takes the place of the Creator's own little player, so there's one player and it never covers the toolbar.
- Fixed: the sidebar could slide sideways and cut off the start of every label. The footer now wraps instead.
- The play key on album covers has a light outline, so it shows on dark covers.

## 2.0.145 · 2026-11-29

- Pages use the full height again: the player island floats instead of taking a strip across the top. Drag the island or its card anywhere and it snaps to the corners or the middle of the top and bottom.
- A Content Drawer docked on the right owns that side top to bottom; the player bar, island, card and notes stay to its left, in small windows too.
- While a window is open (like your profile), the player island stays on top so you can change songs without closing it.
- The idle CD visualizer only comes up while music plays in the project or album you're in, with nothing else open, and opening the drawer or any window closes it.
- Content Drawer folder styles: Artist, Producer (drum kits, samples, loops, MIDI, presets, plugins, templates, beats, stems, sessions) or Manager / Label (an Artists folder with each artist's projects and songs). Pick one in Settings › Content Drawer.
- A project's files sit in folders by kind (Songs, Cover Art, CD designs and more); Show all files is there when you want everything at once. CDs and Vinyls have a folder per design with its images and 3D model.
- Digital albums are no longer in the Content Drawer; local albums are under Albums › Local albums.
- Social profiles have an Artist page key, and an artist's picture opens their page. Add your Instagram and TikTok to your profile; they show on your profile and artist page.
- Listening stats moved to Social. The sidebar's Content Drawer key says Content Drawer, and Library no longer shows a count.
- Messages: chat folders are one sorting key with a menu instead of a row of chips.
- No more red can't-drop cursor while you drag songs.
- Fixed: blank buttons (Go to current and others), the folder key off centre beside Play, the artist name's grey shadow, Waveform/Classic showing in the island's menu, and Open Content Drawer on digital albums.
- Downloads: fresh installs always update, even with song files that have spaces in their names.

## 2.0.144 · 2026-11-29

- Smoother everywhere: one set of soft, springy motions across the app, on computers, phones and the web. Settings › Reduce animations (or your system's reduce motion) turns it off.
- Pages settle in softly when you switch, menus spring open from where you clicked, and windows open over a frosted-glass backdrop.
- A page's cards come in one after another only when it opens, never again on a redraw.
- Phone: tabs slide, projects slide in and out, sheets spring up and can be dragged down to close, and Now Playing springs up from the bottom.

## 2.0.143 · 2026-11-29

- The Content Drawer docks anywhere: Left, Right, Bottom, or floating as a free panel. Pick from the placement key in its header.
- Drag the drawer's header to move it: drop zones light up at the left, right and bottom edges, and dropping anywhere else floats it. Esc cancels.
- Resize a docked drawer by its inner edge (double-click resets it). Move the floating drawer by its header and resize it from any edge or corner. Each placement remembers its size.
- The page makes room beside a left or right drawer, so nothing is covered, and the player bar, island and Message button stay clear of it.
- Pin here (in the placement menu) reopens the drawer where you left it when the app starts.
- Pop out to its own window is coming with the next installer.
- Digital albums: click the green seal to see the copy's number (#12 of 500, or of ∞ for an open edition), its edition and the date it was minted. It works on the album page, the CD Player and the Store.
- Project pages: a disc's icon turns into a play key when you point at it or tab to it; it plays that disc. A disc with no songs has no key.

## 2.0.142 · 2026-11-29

- The Now Playing card has two looks, Simple and Advanced. Switch in the card's ⋯ menu or in Settings; it's remembered.
- Simple is a small card: cover, song, progress, previous, play and next, and keys for the tracklist and the project.
- Open the full tracklist of what's playing right in the card, with the current song lit up. Click a song to play it.
- The sliders key on the card now takes you to the project or album that's playing. The equalizer is in the card's ⋯ menu and on the player bar.
- A CD deck slides out of the bottom of the card: your projects and albums as little discs. Pick one to play it.
- Pop out (the card as a desktop widget or its own window) is coming with the next installer.

## 2.0.141 · 2026-11-29

- The queue follows your tracklist while you play: reorder, add or remove songs, move them between discs, Undesignated or Instrumentals, and the next song follows the new order. The song playing keeps playing, songs you queued by hand stay next, and shuffle reshuffles over the new set.
- Changes made on another device reach the queue too, before the next song plays. On computers, phones and the web.

## 2.0.140 · 2026-11-29

- Content Drawer works like File Explorer: Ctrl+click, Shift+click and Ctrl+A to pick several, drag a box on empty space to select, arrow keys (Shift+arrows to extend), Ctrl+C, Ctrl+X and Ctrl+V, Delete for the whole selection, Backspace or Alt+Up for the parent folder, F5, and Ctrl+Shift+N for a new folder.
- Content Drawer: right-click a selection to act on all of it, the footer counts what's selected, Esc clears the selection first, and there's a Details view next to Large icons.
- Selection boxes everywhere are black in light mode and red in dark mode (the Library, track lists, the Content Drawer and the Creator).
- Songs look like discs in the quick view and the phone drawer: the album's own CD disc art when it has a CD design, otherwise its cover.

## 2.0.139 · 2026-11-29

- Projects: the folder key next to Play opens a quick view of the project's Cover Art and Songs (the version of each song in the tracklist) as icons on a grid. Double-click a song to play it or a cover to export it, or use each tile's Export key.
- Quick view: pick several with Ctrl+click, Shift+click or Ctrl+A, then Export selected. Export all songs and Open Content Drawer are at the bottom.
- On your phone and the web: the folder key on a project opens the same Cover Art and Songs. Tap Select (or hold a tile) to pick several and download them together.
- The download page shows the newest version as Alpha 0.2.<n>.
- Content Drawer: the blank round button in the header is now a clear Go to current key (a target icon), in light and dark.

## 2.0.138 · 2026-11-29

- Music Store: on an album page the verified badge sits right next to the artist's name.
- Clicking a song's "from" tag now keeps the message it came in lit up and in view after the chat finishes loading.
- Settings: the Sounds volume slider and the Mods switches follow your theme, and plug-in descriptions are shown in full.
- Social: the layout tips say "posts" instead of "feed".

## 2.0.137 · 2026-11-29

- New themes: Pudding Cap (chocolate in dark mode, vanilla in light) with 3D keycap buttons and switch clicks, and Soundboard, styled like a dial telephone.
- Content Drawer: right-click a file and choose Send to… to put it in another project or folder. A copy takes no extra space until you change or rename it.
- Content Drawer: folders are in the cloud by default. Turn on Keep on this computer for a whole folder, or export a single file to your drive.
- Removed duplicate buttons: the extra Settings gear, the version label that opened updates, a second drawer button in the player bar, and doubled Cancel and playback controls.

## 2.0.136 · 2026-11-29

- The pills under a project's tracklist are now linked Content Drawer folders. Click one to open it in place, right-click to choose up to 6 folders, drag to reorder, and drop files on a pill to file them there.
- Themes trimmed to Movie, Crystal, Classic, Red Bitch, Green Dickhead and the new Unnamed Bitch, all with round icons. If you used a theme that's gone, you're on Movie now.
- The version now reads Alpha 0.2.<n>, matching the update you're running.

## 2.0.135 · 2026-11-29

- One Content Drawer everywhere: the Creator's old built-in drawer is gone, and Ctrl+Space opens the same drawer there too.
- Quick Drawer: a small square window in the CD, vinyl and cover art editors. It shows your pictures, cover art first, with search; drag one onto your design.
- The drawer opens where you're working: an album opens its Master, a CD opens its CD files, a song opens its own folder. "Go to current" jumps back.
- Creator is in the sidebar and lights up while you're in it. The parts bar shows only in 3D, is smaller, and folds away.

## 2.0.134 · 2026-11-29

- Feed is now called Social, on the computer, phone and web.
- The Message button shows up only when you have unread messages, with a count. It has the bottom-right corner to itself, so it never covers anything, and it glows when you point at it. Messages is always in Social too.
- The Now Playing card is a wide rectangle now. Drag it anywhere, it snaps to the edges, and pin it to keep it open as you change pages. Minimize sends it back to the small island at the top right.

## 2.0.133 · 2026-11-29

- Music Store and Marketplace are one page now: Music Store in the sidebar, with a Music | Marketplace switch at the top.
- Albums in the Music Store show the artist's verified badge on cards, the New Releases banner, album pages and artist pages.

## 2.0.132 · 2026-11-29

- Content Drawer: your drawer files (DAW sessions, design files, links, versions, folder icons) now back up to your cloud and come back on your other computers.
- Storage tools in the drawer's ⋯ menu and Settings › Storage: Clear duplicates, Clean up (big, unused and empty items) and lossless picture compression. Everything removed waits in Recently deleted for 30 days.
- Deleting a song also moves its dropped DAW copies to Recently deleted, and filters inside a version now find that version's files.

## 2.0.131 · 2026-11-29

- Send to phone: new songs you add go to your phone by themselves, as plain downloads that play offline. Not synced, not in the cloud, and they don't use your storage.
- Send any song, a whole project or a selection by hand with Send to phone in its menu. With more than one phone, pick which one.
- Turn automatic sending off in Settings. On the phone, sent songs show under Library › On this phone, with "Sent from <computer>".

## 2.0.130 · 2026-11-29

- Songs that are only on your computer now say where they are ("Only on <computer>. Not in your cloud.") when that computer is off. While it's on, they stream as before.
- When your cloud is full, Download shows "Get cloud storage" instead of asking your computer to upload. Saving for offline is for songs in your cloud.
- Your cloud's free week no longer runs out: songs upload until 5 GB, and names, covers and tracklists always sync.

## 2.0.129 · 2026-11-29

- Content Drawer: every project gets a Master folder, and right-click › Create version… adds more (like Deluxe).
- Tracks are numbered folders that follow the tracklist (reorder or rename a song and its folder follows). Each has Song, Instrumental and Audio, each with Project Files for DAW sessions.
- Materials: Cover Art, CDs, Vinyls (your Creator designs show here), Kits, Marketing and Project Files with Web Links for Canva, Picsart, Adobe and Figma projects.
- Filters: Project files, narrowed to Song, Instrumental, Audio, Cover Art, Marketing or Other.
- Every folder has an icon: pick one from the library, use a picture, or reset it.
- Drop audio on a song's Instrumental folder to link it as the instrumental. Drag the line between the folder tree and the files to make the tree wider.

## 2.0.128 · 2026-11-29

- Ctrl + scroll wheel switches pages from anywhere: down goes to the next page in the menu, up to the previous one. It stays out of the way where Ctrl + scroll already zooms (Creator, CD viewer). Turn it off in Settings › Sidebar.

## 2.0.127 · 2026-11-29

- Content Drawer everywhere: Ctrl+Space (or the drawer button in the sidebar, the player bar or a project) opens it on any page, in the sidebar's place or docked at the bottom. The app remembers which.
- Docked at the bottom, the player becomes a small island at the top right. Click it for a big Now Playing card with the cover, progress, volume, shuffle, repeat, queue, EQ, CD visualizer and Devices. Drag the island anywhere; it stays there.
- Turn the island on any time: right-click the player bar › Player island.
- Drag a song from the drawer onto another project's tracklist, disc or Undesignated (Move or Duplicate), and a picture onto a project to use it as a cover.

## 2.0.126 · 2026-11-29

- Feed has its own look: Share, Boost, Saved, Mix and Artists to follow; Explore is music-first and has a compass icon.
- Click a song post's cover to see it full size, with a Download cover button.
- Creator: the Content Drawer button sits in the status bar, so the view tabs are never cut off; menus and lists are solid in Crystal.
- Messages: the floating panel and notification cards are solid, and the chat header and message box fit narrow windows.
- Tidier buttons and menus across the app.

## 2.0.125 · 2026-11-29

- Sign-in works again, so the Feed and Messages load.

## 2.0.124 · 2026-11-29

- Feed: the Messages button is gone from the top bar; Messages has its own panel.
- Creator: the font list is solid again instead of see-through over the sliders.
- Creator: the Content Drawer button no longer covers the view tabs (Front, Back, Spine…).

## 2.0.123 · 2026-11-29

- The CD Player button starts the album at Disc 1, track 1 again, instead of on the disc of a paused song. A song from the album that is playing right now keeps playing.

## 2.0.122 · 2026-11-29

- Export from anywhere: every one of your songs has Export (MP3, WAV or the original file) and Export settings… in its ⋯ and right-click menus, in All songs, projects, drawers, the CD Player and the viewer. Pick the format, MP3 quality and file name once in Export settings or Settings › Exported files.
- Exported songs carry their cover art and info: title, artist, album and the project cover are built into every MP3, WAV and FLAC you export, so they show up with their artwork in Finder, players and messages. On by default; switch it off in Settings › Exported files.
- Ctrl+Z brings songs and projects back right after you delete them, as the delete box says.
- Interface size Large is 110% everywhere (the button, the slider and the app now agree).
- A single picture in a post shows whole, capped in height, instead of a giant crop.
- The 3D CD runs lighter: less work every frame.
- Colors that follow your theme now do so everywhere (focus rings, highlights, the source tag).
- Updates now come from Compass Music Player's own server, so they keep working whatever happens elsewhere. Install this version once from the download page; after that it updates itself.

## 2.0.121 · 2026-11-28

- New style: Aero. Frutiger Aero in dark navy, white and baby blue: a sky with bubbles and a white swoosh behind everything, glossy glass panels, glossy pill buttons and a round baby-blue glass play key. Light mode is a bright day sky. Pick it in Settings › Style; your phone and the web get it too.
- Posting songs works again. After a few posts that failed, Compass Music Player said "Too many songs waiting to be posted" and refused every new song for a day. Songs that were uploaded but never posted no longer get in the way, and trying again after a failed post reuses the song that was already uploaded instead of uploading it again.
- Messages: the chat no longer shows a sideways scrollbar or a grey scrollbar track. A thin scrollbar shows while the pointer is over the chat.
- Instrumentals: every project has an Instrumentals drawer next to Undesignated. Move songs in and out from a song's menu, drag them in and out, or add audio files straight into it with Add instrumentals…. Hide it in a project's details, or everywhere in Settings.
- Link a song to its instrumental: "Link instrumental…" on a song, "Link to song…" on an instrumental, from the project or anywhere in your library. A song can have several instrumentals.
- A linked instrumental shows as "Instrumental name (Song name)". Click the song's name to play the song; click the rest of the row to play the instrumental. Songs with an instrumental get a small Instrumental label that plays it.
- The song menu has Play song / Play instrumental, Go to, and Unlink. Deleting either song removes the link. Duplicate keeps the drawer and the links.
- Export as .zip puts the instrumentals in an Instrumentals folder and keeps the links; importing that zip, or a project download, puts them back in the drawer, linked.
- Undesignated and Instrumentals play as their own lists: clicking a song there plays that drawer alone, and playing the project never includes them. This works on phones and the web too, where drawer songs can now be played and have their full menu.
- Discs can be taken out of album playback: turn off "Play with the album" in a disc's ⋯ menu. Playing the project, the CD Player, Add to queue and shuffle skip it, its header says "Not in album playback", and clicking one of its songs plays that disc alone.
- Library › Undesignated (next to All songs and Artists): every project's undesignated songs in one place, grouped by project. Click a song to play that list on its own.
- Undesignated folders: make folders in Library › Undesignated, drag songs in and out (or use Move to folder), and right-click a folder to convert it into a project. Its songs become the new project's tracklist and leave Undesignated.
- Move to Undesignated in a project's menu puts all its songs into an Undesignated folder named "Project (undesignated)" and archives the project as it was. Archive on its own still only archives.
- On phones and the web: the Instrumentals drawer, song links, Play with the album for discs, Library › All songs and Undesignated with folders, Convert to project and Move to Undesignated all work, and sync with the desktop app.
- Fixed: removing an undesignated song from a project on the phone or web didn't remove it.
- Messages on the web and on your phone: open Messages from the sidebar (computer) or the chat button at the top (phone). The same end-to-end encrypted chats as the desktop app, and you can talk between the desktop app and a browser.
- Turn messages on in a browser with your messages PIN. On a new phone or computer, enter your PIN to read your old messages; after 10 wrong PINs the backup locks and you can reset your message keys.
- In a browser: reply, react, forward, edit, delete for you or for everyone, pin messages, polls, disappearing messages, search in a chat, Seen ticks, and the people, roles and invite links of groups and channels.
- Send pictures, any file up to 25 MB, songs from your cloud library and voice messages (tap the microphone, then Send) from a browser or phone. Files are encrypted on your device.
- Chat folders, pinned and archived chats, Saved Messages and message requests (Accept, Delete or Block) work in a browser too. New messages pop up as a card when you're not in that chat.
- Invite links made in a browser open Compass Music Player on the web (…/app?join=…); the desktop app's "Join with a link" accepts them too.
- Public channels say "not end-to-end encrypted" in the browser too. Calls stay a desktop app feature.
- Admin panel: a Messages page with counts (chats, groups, channels, messages per day), open reports, the storage chat files use, public channels to read and take down, and banning an account from Messages. It never shows what people write in encrypted chats.
- The CD Creator is now the Creator: one sidebar item for covers, CDs and vinyls. Your menu choices (hidden or moved) stay as they were.
- Creator home: your projects, with New cover, New CD and New vinyl above Open…. Click a project to see everything made for it: Covers first (its cover art, its covers, saved album cover PNGs and Photoshop or Illustrator files), then its CDs, then its vinyl.
- Covers can hold Photoshop (.psd) and Illustrator (.ai) files: copy one into the project's data folder or link one where it is. A moved or deleted linked file shows as Missing with Find it…. A cover or picture in Covers can be linked to the file it was made in.
- Cover art has its own panel: Window › Cover Art in Advanced, the Cover art tile in Simple, from the CD and the vinyl too. Make the cover art, open it, pick a layout, place the title and artist, add the Parental advisory label, use it as the cover or export it. The Template switch is now just Printer (CD100) and Vinyl.
- Saving a cover art (Save, Use as cover art, or closing it) puts a full-size 3000 × 3000 PNG in the Content Drawer under Album Covers › your album, named like "The Dark Knight cover 2026-11-27.png". Saving it again unchanged adds nothing; a changed cover replaces that day's file.
- The Content Drawer starts with the Creator's folders, always in this order: Projects, Albums, Album Covers, CDs and Vinyls, each with a folder per project that follows the project's name. You can add your own folders and files inside them.
- Simple cover art: the Layers list sits in the left column under the Cover art tile. Click to select, drag to reorder, show or hide, rename and delete.
- Simple cover art: the mouse wheel zooms where you point, Shift+wheel pans sideways, and a middle or right drag pans.
- Stickers and tape for your CD and vinyl, on the outside of the package like real ones: the Parental Advisory label, hype stickers ("Includes the hit single…", round, rectangle or burst, your words and colours), a price sticker, a Yeezus-style seal over the case's opening edge, clear, masking or coloured tape, a barcode label (made-up bars, no number yet) and your own picture cut to its shape.
- Stickers are real 3D pieces: a little raised, with edges that catch the light, a soft shadow on the case, and matte paper, gloss vinyl, foil or see-through tape. Opening the case peels the seal off.
- Add them from the Stickers panel (Advanced) or the Stickers tile (Simple). In 3D, drag a sticker to move it, use the wheel to size it and Shift+wheel to turn it; the panel also sets its side, words, colour and finish, and deletes it. A blank (Insert off) case still shows its stickers.
- Stickers show everywhere the case does: the CD Player, the viewer, the showcase video and the 3D CD on the web and your phone.
- The Parental Advisory label (on stickers and on cover art) is now drawn crisp at any size, matching the real label.
- Feed: the X-style sidebar is gone. Home, Explore and Notifications are a switch at the top of the Feed panel (like Projects | Albums in the Library), next to the search box and small buttons for writing a post, Bookmarks, Messages, your profile and More. The feed gets the width back, and your account button sits in the top-right corner as on other pages.
- Feed: For you and Following (and its Everyone and Friends) are small links at the top of the feed, like "All songs  Artists"; posts show the name with its badge, then @username and time under it; Reply, Like, Repost and Bookmark are small buttons.
- Badges: the founder (red) and verified (green) badges now come from Compass's server and show everywhere a person is named: posts, quoted posts, profiles, search, chats and group members, notifications, Explore and artist pages, on the desktop, the web and phones. Click or tap a badge (or hold it on a phone) to see what it means. Both are darker in light themes so they read on white.
- Songs in posts: a song over 20 MB is made into an MP3 for the post (320 kbps, or 256 or 192 kbps when needed), with progress, and the untouched file is kept with the post (up to 500 MB).
- Songs in posts: tick "Let people download this song" when you post it. People then get a Download button; for a big song they choose "Original (lossless)" or "Compressed (MP3)", with the size of each. Blocks and private profiles apply as everywhere else; you can always download your own.
- Songs in posts: uploading a big song no longer stops with "The cloud said 503": the server reads each part with far less work, a part the server couldn't take is sent again, and if it still fails the message says which part and that nothing was posted.
- Notification cards (likes, follows, messages) are solid enough to read on any theme and go by themselves after a few seconds (message cards a little later), even if the mouse passed over them.
- Sidebar: counts are small badges. The Feed's count (unread messages and new notifications) is a bright badge that stays until you've seen them; Library's count is a quiet one.

## 2.0.120 · 2026-11-28

- Songs from other people are tagged with who sent them. Add a song from a chat (a direct message, group or channel) or a song post, reply or thread in the Feed to your Library, and it shows a small tag with their artist name (or @username) and picture: in All songs, in project tracklists, in Details and at the top of the song's menu. Songs you made yourself never get one.
- Click the tag to go where it came from: Messages opens at that chat, scrolled to the message it came in and lit up, or the Feed opens the post or thread. Right-click the tag (or its arrow) for View profile, Message them and Remove tag. Remove tag is also in the song's menu.
- If the message or post is gone (deleted, disappeared, a chat you left), Compass Music Player says so and offers their profile instead. If you blocked them or they blocked you, the name still shows but their profile and chats don't open.
- The tag stays when you move, duplicate or add the song to a project, and your phone and the web show it too (tap it for their profile or Remove tag). A project exported as a release zip writes it into each song's comment tag.
- The tag is only in your own library, like the song itself: it keeps who sent it and where, never what the message said.
- Founder badges: @sxteenways and @tamed have a red badge that says "Founder of Compass" when you point at it; other verified people keep the green one. On desktop, web and phone.
- Glass Red, like Crystal, starts with flat buttons (3D buttons can still be turned on).
- CD Creator: clicking off the design (on the print sheet or in 3D) lets go of the selection and hides the transform box. Dragging still box-selects.
- Vinyl › All parts: turned around, the jacket, spine and sleeves show their plain paper back instead of disappearing.
- A family can start with just its parent; it shows in the CD Creator right away.

## 2.0.119 · 2026-11-28

- The player bar's waveform shows for songs playing from the cloud or another device too, and for a song that was already in the bar when the app opened.
- Crystal starts with flat buttons again: switching to another style and back no longer leaves 3D buttons on (Crystal, Classic and Night Shift are flat by default; you can still turn 3D buttons on).
- Launcher: each DAW's menu has Change location… to pick where its program is. If a DAW or an FL Studio project won't open because the program isn't found, Compass Music Player asks you to find it and then opens it.
- The player bar's speaker button mutes and unmutes, with a muted icon.
- Project pages: Library stays highlighted in the sidebar, and a back arrow at the top left returns to the Library.
- The cover pop-up's scroll direction is reversed.
- Web and phone: Albums comes before Projects.

## 2.0.118 · 2026-11-27

- Switches with a sliding highlight (like the CD Creator's Template) keep it lined up when the window or a panel changes size.
- Library and project pages: Ctrl+Z undoes, Ctrl+Shift+Z or Ctrl+Y redoes any change (renames, moves, removes, deletes, status…). Ctrl+A selects every song shown, Esc clears it, Delete removes the selected songs from the project (or deletes them in All songs, after asking), F2 renames, Enter plays. A selected song keeps its highlight while it plays.

## 2.0.117 · 2026-11-27

- Web and phone: Move disc up/down, Remove disc and Match to an Untitled link save again. Before, they were refused and other changes made just after them were lost. If the server ever refuses one change now, only that change is skipped and everything else is saved.
- The floating Messages panel is frosted glass, so the page behind it (like the song list's buttons) no longer shows through sharply.
- CD Creator: leave any part of a CD blank. Each panel's Background is now its Insert, with the panel's layers inside it; turn the Insert's eye off (or Leave blank in Simple) and that part has no insert at all. On the 3D case you see straight through the clear plastic there (no front booklet shows the disc), and the CD Player, the viewer and the phone and web show it the same way. Vinyl and cover art are unchanged.
- CD Creator: print files and CD kits leave a blank panel out instead of printing an empty page, and a blank spine stays empty on the tray card.
- Feed: you can attach any digital album you own to a post, even one that isn't listed in the Store (Post used to do nothing with it).
- Error messages show big in the middle of the screen for 5 seconds over a dimmed app, then move to the bottom-right corner for 5 more (click to skip to the corner). Other notes, like "Posted", show next to what you clicked.

## 2.0.116 · 2026-11-27

- Phone: rename a project and open its settings from the ⋯ on the project's page. The name box (Rename, New folder and others) now shows properly on phones instead of appearing behind the page.
- Convert & download works straight away: Compass Music Player gets the link tool in the background soon after it opens, so the first link no longer waits for it.
- Convert & download saves to a folder on this computer by default (opened from a project, it still picks that project).

## 2.0.115 · 2026-11-27

- Messages: reply to a message (the quote shows above your reply; click it to jump to the original), react with emoji (up to three per message, shown under it), and forward messages to other chats. Forwards say who wrote them, unless that person turned off "Name me on forwards" in Settings › Notifications.
- Messages: edit what you sent (it says "edited") and delete for yourself or for everyone. Right-click a message, or hover it, for Reply, React, Copy, Forward, Pin, Edit and Delete.
- Messages: pin messages in a chat. The newest pin shows in a bar at the top; click it to jump there.
- Voice messages: hold the microphone next to Send to record, let go to send (move away or press Esc to cancel). They play in the chat with a waveform, at 1×, 1.5× or 2×. (The microphone needs the next full Compass Music Player installer.)
- Send any file up to 25 MB in a chat (zips, documents, DAW projects) with its name and size, and download it with one click. Like everything in a chat, it's end-to-end encrypted.
- Saved Messages: a chat with yourself for notes and forwards, on all your devices (the bookmark next to the folders).
- Chat folders: All, Personal, Groups, Channels and Unread, plus your own folders (+). Pin up to five chats to the top and archive chats (a new message brings an archived chat back unless it's muted). Your folders are encrypted, so Compass can't see their names or what's in them.
- Channels: post to many people. Admins post; subscribers read, react, vote and see how many people viewed each post. A private channel is end-to-end encrypted and people join with an invite link. A public channel has an @username anyone can find, and is clearly marked "Public channel, not end-to-end encrypted".
- Groups: owner, admins and members; invite links that expire after an hour, a day, a week or never (and can be turned off), which show the group's name before joining; remove or ban people; a group name, photo and description. Groups and private channels hold up to 200 people.
- Polls in chats: ask a question with up to 10 answers (one or several choices). Questions and votes are end-to-end encrypted.
- Disappearing messages: set a chat to delete new messages 1 day or 1 week after they're sent. Compass deletes them, and their files, from its servers too.
- Search inside a chat (the magnifier in the chat's header): it searches the decrypted messages on your computer, with Search older to look further back.
- Feed: repost a post (its people see "<name> reposted" in their feed) or quote it with your own words (the post shows inside yours). Posts show how many reposted them, and you can undo a repost. You're told when someone reposts or quotes your post. Posts from private profiles can't be reposted or quoted.
- Bookmarks: tap the bookmark on any post to save it for later. Bookmarks in the Feed sidebar lists them; only you can see them.
- Polls: add a poll to a post (2 to 4 choices, from 1 hour to 7 days). Everyone gets one vote and sees the results once they've voted or the poll has ended.
- @mentions and #hashtags are links in posts. Someone you mention is told (not when they've blocked or muted you). Tap a hashtag to see the posts that carry it; Explore shows what's Trending in the last 24 hours, counted by how many people use each hashtag.
- Threads: the "+" in the composer adds another post; Post all posts them one after another as a thread, and the feed shows "Show this thread".
- Pin one of your posts to the top of your profile from its ⋯ menu.
- Edit a post's text for 30 minutes after posting (⋯ › Edit post). It then says "Edited".
- A link in a post shows a card with the page's title, description and picture.
- Posts show how many times they've been seen (once per person a day).
- The composer keeps what you were writing on this computer, even if you close Compass Music Player, and Drafts keeps posts to finish later.
- Profiles have Replies, Media and Songs tabs, and yours has Likes (only you can see them).
- On your phone and the web: reposts, quotes, polls (vote there too), link cards, hashtags and mentions show in posts; repost, like and bookmark posts, and see your Bookmarks from your profile.
- Search on your phone and the web no longer gets stuck on "Searching…" when the page redraws right after you type.
- Phone and web: a project's ⋯ menu in the Library is now Share project · Add to queue, Pin project, Move project, Duplicate project · Delete project, like Untitled's. Rename, Settings and Export stay in the project's own ⋯ menu. Pinned projects sit at the top of the Library.
- Add to queue for a whole project or album: its songs play after the one playing (or it starts playing if nothing is). On the desktop it's in every project and album menu, under Play.

## 2.0.114 · 2026-11-27

- Feed: two tabs at the top, like X. For you mixes posts from people you follow with popular posts from people you don't (marked "Suggested for you"), ranked by likes, replies, plays and library adds, how much you interact with someone, and how new a post is. Following is everyone you follow, newest first, with an Everyone / Friends filter.
- Friends: when you follow each other, profiles say Friends. Profiles have Followers, Following and Friends lists (tap the counts), each with Follow, Following, Requested and Follow back buttons. Unfollowing asks first. Messages from friends go straight to your chats, never to Requests, and a request moves to your chats as soon as you follow each other.
- Search: a search field at the top of the Feed page's sidebar shows people, then posts, as you type (use the arrow keys and Enter). Enter shows all results, with People and Posts tabs. Find people by @username, name or artist name, and posts by their words or a song's title. On your phone and the web, Search finds people and posts too.
- Mute someone from the ⋯ on their profile: their posts leave your feeds and search, and they aren't told. Block is there too.
- Messages: send songs (MP3, M4A, WAV, FLAC, OGG, AIFF up to 25 MB) as well as pictures, from the paperclip or by dropping a file on the chat. They're end-to-end encrypted like everything in a chat. Play them right in the chat, save them to your computer or add them to your Library.
- Pictures in chats that didn't load once are tried again instead of staying "Picture unavailable".
- Notifications: new messages pop up in the corner of Compass Music Player with Reply (right there), Open and Mute this chat, and likes, replies and follows pop up too. Turn them off, or turn on Do not disturb, in Settings › Notifications. The Feed item in the sidebar counts unread messages and new notifications.
- Explore and an empty feed have a real search box too: it finds people and posts, not only an exact username.
- Fixed: an icon that didn't exist drew a broken shape (and a console error); unknown icons now draw nothing.

## 2.0.113 · 2026-11-27

- The Feed page looks like X: a sidebar on its right with Home, Explore, Notifications, Messages, Profile, More, a big Post button and your account at the bottom. Feed and Messages are panels you can swap by dragging a header onto the other, put side by side or one above the other, or let one fill the page. Compass Music Player remembers how you arranged them.
- Explore shows the latest posts, people to follow and the most played songs of the week. Notifications shows likes, replies, new followers and follow requests.
- Artists can post songs in the feed: from a project (its current version) or a file, with their own player in your current theme, the project's theme or your own colours. Anyone can play them, add them to their Library (they stream from the post) and see how many plays they have. Artists see plays, listeners, library adds and likes per song, from the post and from the Artist profile tab.
- A Message button floats above the player bar on every other page: it opens your messages in a small window.
- Cover art in the CD Creator: next to CD and Vinyl there is now Cover art, a square album cover (3000 × 3000 px) in its own tab. It starts from your project's cover and has the same layers, text, shapes, photos and backgrounds.
- Cover art has its own panel in Simple and Advanced: cover layouts, title and artist at the top, middle or bottom, a Parental Advisory label, and no CD-only parts (case, song list, spines, 3D).
- Use as cover art makes your design the project's cover (the old cover stays in its covers). Export it as PNG or JPEG at 3000 or 1500 px.
- Make one from the + next to the CD Creator's tabs (New cover art), or with CD | Vinyl | Cover art. It saves with the project, travels in the editable design file and opens again after a restart.
- One song menu everywhere (desktop, web and phone), laid out like Untitled's: the project name on top, then Play, Open in your DAW, Add to queue · Details…, Rename, Edit · Export, Move, Duplicate, Add to, Song folder, Status, Versions · Move to undesignated, Remove from project, Delete. The ⋯ on a song and right-click both open it.
- New Versions › in the song menu: see every version with the active one ticked, click one to switch to it, or Add new version… and Manage versions….
- Replace audio now keeps the old audio: the new file becomes a new version and the active one, so you can switch back under Versions. It works on the web and phone too.
- The song's Details sheet is grouped like Untitled's: Share · Insights, Notes, Replace audio, Add to queue · Export, Move, Duplicate · DAW and more tools · Remove, Delete.
- A version's ⋯ on the versions screen now has Make active, Rename, Export and Delete.
- Web: Status › and Add to › in the song menu, and Duplicate makes a real copy of the song (like the desktop app). Phones can switch, add and manage versions.
- New App theme editor (Settings › Appearance, or the Themes window): make your own app theme on top of any style. Pick the app font and title font from every font installed on your computer (with search and previews), and set the text colours, accent, background (with an optional gradient), panels, corner roundness, 3D buttons and cover shadow, for light and dark. Changes show live, and the editor warns when text would be hard to read.
- Save as many of your own themes as you like: name them, rename, delete, or reset to the style they're built on. They show in the Themes window and in Settings › Style.
- A project's Theme & background window has "Use as app theme": it turns the project's colours, gradient and fonts into an app theme for the whole app.
- 3D buttons and the cover shadow now follow the theme you pick: Classic and Night Shift turn them off, the others turn them on, and your own themes use what they were saved with. You can still switch them afterwards.
- A project's Text & fonts colours and fonts now show as you pick them, and they apply even while Crystal, Movie or Chrome override project themes.
- A project's text colours no longer leak into lists on other pages.
- Fixed: changing a project's Text & fonts colour or font could make its page flicker between two colours (and keep flickering after the window closed).
- Your own Text & fonts colours show exactly as you picked them: the app no longer adjusts them for contrast on that project's page.

## 2.0.112 · 2026-11-26

- Library › All songs has a Filter button: choose whether songs from projects, local albums, verified (Store) music and archived projects show, or hide album songs altogether. The song counts follow the filter, and it is remembered.
- Library › Artists links artists to their Compass artist profiles: a linked artist shows their profile picture, name and header instead of the made-up letter picture, with an Artist page button that opens their page. Each artist is checked at most once a day; offline, the letter picture stays.
- The first-run setup has a new step, Your menu: tick the pages you want in the sidebar. Library and Settings always stay. Change it later in Settings › Sidebar. Hidden pages still open from links.
- Project and album cards in the Library show their date on its own line, so it is never cut off.
- The CD Player button on an album or project page also starts playing it. Right-click it (on a phone, press and hold) to turn that off or back on.
- The Feed item in the sidebar wears your theme's accent colour.
- An album card's play button starts at Disc 1, song 1. It only carries on from where you stopped when you were already playing that album (it used to pick up a Disc 3 song you'd played from somewhere else).
- Web and phone: if an album's first song isn't in your cloud yet, a message says so and names the song that plays instead.

## 2.0.111 · 2026-11-26

- Full-size cover: the cover you scroll to and close on becomes the cover art. Right-click does nothing there.
- Cover window: Done is now Save cover. It makes the picture you're looking at the cover art and closes the window.
- Publish to the Music Store is turned off (greyed out) while it's reworked.
- CD Creator: the tabs are only the CDs and vinyls you opened. Playing a disc in the CD Player or the viewer no longer adds a tab for it, and going to another page closes the CD Player's full viewer instead of leaving it open behind.
- Web: the CD Player button shows on the project page in the simple view too.
- Vinyl on phones and the web: the 3D vinyl is always sent assembled and facing front, even if a part was shown alone or laid out when it was saved. Every vinyl is sent again once.

## 2.0.110 · 2026-11-26

- Windows (profile, settings and others) open in place with a short fade, instead of flying in from the side.
- Recent downloads and uploads no longer lists app updates.
- Web and phone: the drop shadow under the Projects and Albums tabs is no longer cut off into a box.

## 2.0.109 · 2026-11-26

- Crystal is now the default theme for everyone: if you were on Movie, Compass Music Player moves you to Crystal once. Pick Movie again any time under Themes.
- CD Creator (Advanced): clicking empty space or a part of the case with nothing on it keeps your layer selected, with its transform box, like Photoshop. Press Esc or use Select › Deselect Layers to let go. Dragging a box still selects what it touches.
- Store albums (verified with a token): their CD and vinyl can't be opened for editing in the CD Creator in any way, which now includes opening one in a Creator tab. You're offered Make My Version instead. Local albums stay editable.
- Web and phone: ⋯ on a song opens one short menu, in the same order as on the desktop: Rename, Settings (the Details sheet), Share, Export, Move (to another disc, another project or Undesignated) and Duplicate (to another project), then Remove.
- Web and phone: ⋯ on a disc and on a project starts with Rename, Settings, Share and Export. The project's Settings sheet holds its type, logo, the Undesignated drawer and the Untitled link. ⋯ on a project in the Library also has Move, into or out of folders.
- Web on a computer: themes are for the desktop app and phones. The browser uses the plain look, light or dark, and Settings points to the desktop app for themes. Themes you get on the web still work on your phone and in the desktop app.

## 2.0.108 · 2026-11-26

- Crystal is the default theme, on your computer and on your phone (also if you own Movie; you can still pick Movie).
- Cover window: the picture shows on its own (no jewel case) and the pictures under it are a plain row (no filmstrip). New: Replace puts a new picture in place of the one you're looking at. It keeps its place and its Cover art star, and CD designs and folder icons that used the old picture use the new one.
- Album pages: the cover is a 3D card with a drop shadow, and it tilts a little toward your mouse while it's over it. Classic and Night Shift start without the shadow; turn it on or off in Settings › Cover shadow.
- The CD Creator follows your theme: its buttons use the theme's accent colour, and under Crystal its bars take the open project's colours instead of a fixed dark grey.

## 2.0.107 · 2026-11-26

- CD Player: any project with a vinyl can switch between its CD and its vinyl. Main format in Project details now only picks which one shows first. Same on your phone.
- The CD that comes up when you're idle no longer goes blank when the next song starts. If the next song is from another album, that album's CD comes up instead.
- Smoother 3D: opening the case, flipping and changing discs in the CD Player run at full frame rate (they were held to 30 frames a second). Auto 3D quality no longer drops to Low because of the short pause while a new disc loads, and never goes below Medium by itself.

## 2.0.106 · 2026-11-26

- Size your pictures: choosing a profile picture or a header picture now lets you zoom and move it inside the frame (a circle for your profile picture) before it's saved, in the app and on your phone.
- Feed: the sidebar item is now called Feed. Your profile button sits in the Messages header instead of over it, and the Encrypted label shrinks to a lock instead of being cut off when space is tight.
- Windows like Edit profile are sharp again: they no longer sit on half pixels, which made their text and pictures look blurry.
- Artist pages: add a separate hero picture for phones (a tall 4:5 picture), sized in the same frame tool. Wide screens and the app use the wide one, so the hero is no longer zoomed in on phones. Set both from your artist page editor, in the app or on your phone.
- CD Creator, Simple: in 3D, the vinyl's inner sleeves and the spines pop out on their own when you pick them, like in Advanced. Part alone, under the 3D view, shows whichever part you pick by itself.
- CD Creator: the play, previous, next and volume buttons are gone from Advanced's tool column. Simple has its own small playback bar at the top left of the canvas; press M to hide or show it.

## 2.0.105 · 2026-11-26

- Artist pages: a big hero picture fading into the page, the name large and centred, Play between a CD Player button and Follow, the latest release, Top Songs, Albums and About. Clicking a linked artist anywhere in the Store opens it; artists without a Compass profile keep the old artist view.
- The artist page's CD Player shows only that artist's CDs, over the background they chose (a colour, a two-colour gradient or a picture).
- Play on an artist page plays their top songs from albums you own; for albums you don't own it opens the album in the Store to get it.
- Profiles are rebuilt: a header picture, your round picture over it, name and seal, @username, bio, location, website, joined date, Following and Followers, and tabs for Posts, Collection, Releases and Artist profile. Open other people's profiles and follow them.
- Edit profile: name, bio, location, website, picture, header picture and roles in one sheet.
- Artist profile: switch it on from your profile with an artist name (it can change once a year), then edit your artist page: hero picture with a focus slider, tagline, accent colour, featured release, top songs, which sections show and the CD Player background.
- Social: a new page in the sidebar, right above the Music Store. Post to the people who follow you (text, up to 4 pictures, an album from the Store), like and reply, and see posts from the people you follow, newest first. Click a name to see their profile and follow them.
- Messages, on the right side of Social: end-to-end encrypted chats and groups, with pictures. Turn them on with a PIN; on another computer the same PIN unlocks your earlier messages. Messages from people you don't follow wait under Requests until you accept them.
- Either side of Social can fill the window (the button in its corner); Esc brings both back, and Compass Music Player remembers your choice.
- Phone and web: the same artist pages and X/Instagram-style profiles, with the CD Player button, Follow, and an editor for your artist page. A link like /artist/sxteenways opens straight to it.
- CD Creator: an open project stays open when you go to another page. Coming back to the CD Creator puts you right where you left off. The Exit button is now Projects, which takes you to your projects in the CD Creator.
- CD Creator: Simple or Advanced, whichever you pick stays picked, also after a restart. Projects open in 3D.
- Simple: the Layers panel is a compact layer list (show or hide, lock, drag to reorder) with transform controls: exact position, size and turn, To front, Forward, Back, To back, centre and line up on the part, turn 90°, flip and Fill the part. The old big list is still there under Simple.
- Simple: a photo's options are Replace, Fit, Adjust and Border.
- Advanced: Solid Color fill layers, from the half-circle button under Layers or Layer › New Fill Layer.
- The transfer status bar at the bottom right is off. Turn it on in Settings › Transfer status.
- A project's name box is as long as the name, and grows as you type.

## 2.0.104 · 2026-11-26

- Your profile is now one profile everywhere: your username, picture and roles (Artist, Producer...) save to your Compass account and show the same in the desktop app, on your phone and in messages. Before, the app and the phone each kept their own copy, so they drifted apart and roles were forgotten. Your old username, roles and picture move over by themselves the first time.
- Profile pictures: choosing a picture works again. In the app, click your picture in Profile; on your phone, tap your picture on the You page.

## 2.0.103 · 2026-11-26

- The CD Creator now fills the page edge to edge, in Simple and Advanced: no margins or rounded card. Simple no longer takes over the window, so the sidebar and player bar stay.
- Simple: the tool panel is now a compact side panel on the right. Hide or show it with the Panel button or the P key. Drag its bar to lock it into any corner of the canvas (it stays inside the editor), or drop it on the right edge to dock it again.
- Fonts: every font installed on your computer is now available. In Simple, Font is a drop-down list with a search box, each name shown in its own face. In Advanced, the Installed list fills in by itself.
- Phone and web: the CD Player shows vinyl, with a CD | Vinyl switch for projects that have a vinyl design and a main format. The desktop app now uploads the vinyl 3D model too.

## 2.0.102 · 2026-11-26

- Windows: updates no longer remove Compass Music Player from the taskbar. This takes effect from the update after this one: this update still unpins it once, so pin it again (right-click the icon while the app is open › Pin to taskbar).

## 2.0.101 · 2026-11-26

- New Simple CD Creator for beginners: a big canvas, live part thumbnails, and seven labelled tools (Layouts, Photo, Text, Shapes, Background, Song list, Case). Tap anything to edit it in a sheet below. Eight ready layouts fill in your cover, title, artist and songs, and a copy of your design is always kept under Designs.
- Simple editing works live on the 3D case too. Drop pictures from your computer or the Photo sheet onto the print view or the case: they snap to the part's edges, centre and safe lines. Hold Alt or Ctrl to place freely.
- A key-binds bar under the canvas in both Simple and Advanced shows the shortcuts that apply right now. Hide it from the bar, or bring it back from View.
- Settings › UI defaults › Editor mode: Simple by default, Advanced by default, or Dynamic (each editor remembers the mode you left it in, across restarts). The switch sits at the top right of the editor.
- Fixed: Edit › Fill on the background now fills it, and the Fit tooltip shows its shortcut.

## 2.0.100 · 2026-11-26

- Vinyl: the inner sleeve is now a real sleeve, printed on both sides. It has a new Inner sleeve back part with its own design, and its paper is closed on three sides with the open side where the record slides out. Existing vinyl designs get a plain back in the sleeve's colour, ready to design.

## 2.0.99 · 2026-11-26

- The CD Creator in its own window now fills the whole window, edge to edge.

## 2.0.98 · 2026-11-26

- Music Store: albums can be sold with paid checkout (Stripe). Buy $X.XX opens a short check in your browser, then Stripe; the sealed copy arrives in your library after payment. Free albums and redeem codes work as before. Checkout turns on per album once the store owner enables it.

## 2.0.97 · 2026-11-26

- CD Creator on narrow windows: the document tabs shorten (only the open one shows, 3D and Sheet labels), so the 3D case / Print sheet switch is never cut off; the parts bar moves above the Content Drawer button when there is no room beside it.

## 2.0.96 · 2026-11-26

- CD Creator readability: larger text throughout (at least 13 px, most 14 px), stronger contrast in every style, light and dark, larger rows, tools and inputs, plain-case section labels, clearer selected states (accent plus a bar or ring), visible keyboard focus, and a tooltip with its shortcut on every icon button. On shorter screens the tool rail uses two columns so the tools keep their size.

## 2.0.95 · 2026-11-26

- The CD Creator can open in its own window: right-click CD Creator in the menu, or use the editor's Window menu, and choose Open in its own window. Edits show in the main app at once, its play buttons control the main player, and Put it back in Compass Music Player (or closing the window) brings it back.
- Match to an Untitled link now opens your project in an Untitled window inside the app. Sign in to Untitled if asked, open the project, and choose Use this project: the tracklist order and cover go into the preview, and nothing changes until you apply. If the tracklist cannot be read, Save details for support writes a small file you can send us.
- CD Creator parts bar: new Assembled and All parts views. All parts lays every part out at once, each facing you with its name; on the print sheet it shows every sheet on one board. Click a part to edit it.
- Fixed: single-part views (such as Inner sleeve, Jacket front and back, Side A and B) could end turned sideways when Auto-rotate was on. Every part now ends facing you.
- A short setup walkthrough for new users (theme, account, cloud, adding music, the menu, your phone). It can be replayed from Settings › Setup walkthrough › Start again. The web player has a short version too.

## 2.0.94 · 2026-11-26

- Exported videos (showcase videos and CD animations) are always under 18 MB: the quality is set from the length, and a video that still comes out larger is made again smaller.
- Fixed: Export › Showcase video did nothing, and opening a disc's song list in the viewer could fail, when no 3D view had been opened yet.

## 2.0.93 · 2026-11-26

- The transfer status box (downloads, uploads and saves, bottom right) can be turned off: right-click it and choose Hide transfer status, or use Settings › Transfer status.

## 2.0.92 · 2026-11-26

- Web player: discs can be moved up or down and removed (their songs move to the disc above), songs can be added to a chosen disc, and Add disc shows in the simple view too. The app applies these changes; Move disc up and down are also in its disc menu.
- Web player: Settings in the sidebar (themes, Playback sync, cloud library), and a Get desktop app button with downloads for Windows and Mac.

## 2.0.91 · 2026-11-26

- Right-click the sidebar menu to choose which items show: tick or untick each one. The CD Creator can be added to the menu. Settings always shows, and Settings › Reset menu restores the default items and order.

## 2.0.90 · 2026-11-26

- The CD Creator no longer opens on another project (such as The Blueprint) after a 3D case was saved to the cloud in the background.

## 2.0.89 · 2026-11-26

- Drop a project zip onto a project page, onto a project in the sidebar, or choose it in Add songs. The songs are added in order (from the numbers in the file names and the tags), disc folders become discs, and the zip's cover is used if the project has none. Untitled downloads and Compass exports both work.
- Match to an Untitled link (project ⋯ menu, or after a zip import): paste the Untitled project link to put the tracklist in Untitled's order and use its current cover art. A preview shows the new order, any unmatched songs and the cover before anything changes. Also on the web player.

## 2.0.88 · 2026-11-26

- A Mac version of Compass Music Player (test build), for Apple Silicon and Intel Macs.
- On a Mac, a new full version opens the download page instead of the Windows installer. Fixes still install by themselves.

## 2.0.87 · 2026-11-26

- CD Creator works like Photoshop: a menu bar (File, Edit, Image, Layer, Select, Filter, View, Window), and panels you can dock left or right, float (up to 6), group into tabs, resize, collapse to icons and reopen from Window. Workspaces: Essentials, Painting, Typography and 3D, with Reset.
- New panels: History, Color, Swatches, Character, Paragraph, Adjustments, Navigator and Info.
- New tools with Photoshop's shortcuts: Marquee (M), Lasso (L), Magic Wand (W), Brush (B), Eraser (E), Paint Bucket and Gradient (G), Eyedropper (I), Crop (C), Free Transform with skew and flip (Ctrl+T), rulers and guides (Ctrl+R).
- Adjustment layers (Brightness/Contrast, Levels, Curves, Hue/Saturation, Color Balance, Black & White, Invert), layer masks, clipping masks (Ctrl+Alt+G), Merge Down, and filters (Gaussian Blur, Sharpen, Add Noise, Motion Blur). Everything shows on the 3D case and in exports.
- Pictures in vinyl designs and in designs kept under Designs now load at start-up, back up and sync like the rest.

## 2.0.86 · 2026-11-26

- CD Creator: a new Content Drawer, modelled on Unreal Engine's. Press Ctrl+Space or the Content Drawer button. It has a folder per project with your own subfolders, tags (logo, back, disc and others) with filters and search, Assign to Part, and a For this part filter. Drag an asset onto the canvas or a part to place it. Dock in Layout keeps it open.
- Player bar: right-click it to switch between the Waveform bar and the Classic bar.
- The devices button stays in the player bar while Playback sync is off, and offers to turn it on (app and web player).

## 2.0.85 · 2026-11-26

- CD Creator: a project's CD and its vinyl are separate documents with their own tabs, which can be open side by side. Each has its own history, selection and exports. The + menu lists every CD and vinyl separately, with New vinyl for each project.
- Showcase video: CDs hold on the back of the case close up; vinyl shows the jacket back, then the inner sleeve sliding out with the record, then the record on Side A and Side B.

## 2.0.84 · 2026-11-26

- Text now checks the colour behind it and adjusts automatically when it would be hard to read, on the app, the web player and shared links (for example light text over a light background picture, or the CD Player grid in Classic light). Themes that already read well are unchanged.
- Settings › Playback sync: off means each device plays its own music independently.

## 2.0.83 · 2026-11-26

- Playback sync is now off by default on the app and the web player. Turn it on in Settings to share playback between your devices.

## 2.0.82 · 2026-11-26

- CD Creator › Export › CD kit: export all panels or the ones you choose, as PNG or JPEG, with or without the guides, plus an editable .compasscd file. Import it again (CD Creator › Import) to keep editing every layer.
- CD Creator layers: Ctrl-click and Shift-click select several layers in the Layers panel and on the canvas, drag on empty space to box-select, Ctrl+A selects all. Moving, resizing, nudging, deleting, duplicating, hiding, locking, opacity and blend now apply to every selected layer. Layer groups: Ctrl+G and Ctrl+Shift+G.
- CD Creator: right-drag or middle-drag pans the print sheet and the 3D camera. Selection handles are no longer cut off on thin spines. Slider values can be typed. The parts bar and the content drawer sit above the scrollbar.
- New player bar: one rounded bar with the song's waveform as the progress line (click or drag to jump), shuffle, queue, devices, EQ and volume. The web player uses the same bar on wide screens; phones get compact controls with a thin progress line.

## 2.0.81 · 2026-11-26

- Opening a CD shows its cover at once, then the 3D case fades in over it.
- Showcase video: CDs turn to show the back of the case, then the disc comes out to show its label; vinyl shows the jacket back, then the record comes out on Side A and turns to Side B.
- Spines are shown straight on and readable. A record inside its jacket is centred in the CD Player, viewer and CD Creator.
- New part buttons: Record out (vinyl) and Disc out (CD). Records are smoother to show.
- Vinyl stays off until you make one. Project details has a Main format: None (CD only, no switch), CD or Vinyl. The CD Player shows a CD | Vinyl switch only when one is chosen.

## 2.0.80 · 2026-11-26

- The app and the web player on the same computer now share playback: each shows what the other plays, and pausing or skipping on one controls the other (unless Playback sync is off). Starting a new song plays it where you pressed it.

## 2.0.79 · 2026-11-26

- Switching pages no longer moves buttons; only the control you press animates.

## 2.0.78 · 2026-11-26

- CD Creator tabs show which format is being edited: (CD) or (Vinyl).

## 2.0.77 · 2026-11-26

- Fixed: Open in CD Creator could open a different project (often the last one saved to the cloud) instead of the one you were viewing.
- Web: on wide screens the mini player opens the playing project's page.

## 2.0.76 · 2026-11-26

- CD viewer song list: the project name at the top, readable disc headings, numbering per disc, no gaps from empty discs, and the playing song in the accent colour.

## 2.0.75 · 2026-11-26

- The File / Edit / View / Window / Help menu bar no longer appears when you press Alt; its keyboard shortcuts still work.

## 2.0.74 · 2026-11-26

- CD Creator: up to 6 project tabs; opening another closes the one used least recently, after saving.
- CD Creator: changeable background, the same choices as the CD viewer.
- CD Creator: one left toolbar with the edit tools and the CD viewer's controls (play, open case, reset view, background, export, full screen); duplicate buttons were removed.
- CD Creator: the Content drawer floats at the bottom left and can be shown or hidden.
- CD Creator: each part button (Panel, Disc, Front, Side A and so on) shows only that part, framed by the camera. Press it again, choose Show all or press Esc to see everything.

## 2.0.73 · 2026-11-26

- CD Creator: smart guides. Thin pink lines show when a layer lines up with another layer or the panel's edges, centre or safe lines, with equal-spacing markers; layers snap to them. Turn them off with Smart guides next to Snap.
- Web and phone: songs start on the click, with no wait.

## 2.0.72 · 2026-11-26

- Vinyl 3D: the record sits inside the jacket and slides out from the open edge; the inner sleeve stays inside and matches the jacket's colours.
- Web: project song rows respond instantly with no animation; the playing song is marked by its bars.

## 2.0.71 · 2026-11-26

- A browser on the same computer as Compass Music Player plays on its own by default; switch to the app from the devices button.
- Playback sync switch (desktop Settings and the web/phone You page) to keep a device out of syncing.
- Moving playback between devices continues at the same moment with no gap; repeat, mute, equalizer and autoplay settings are synced too.

## 2.0.70 · 2026-11-26

- Autosave: every minute, anything you changed is saved; nothing is saved or sent when nothing changed.
- CD designs go to the cloud after you save, not after every edit, and only when they changed. The library list is no longer re-sent when it has not changed.
- The progress notice now only appears for saving, autosaving, uploading and downloading, with no sound. Background jobs run quietly.
- Recent downloads and uploads use correct wording (Sent, Saved) and no longer list background jobs.

## 2.0.69 · 2026-11-25

- CD Creator: transform controls in the 3D view: move, resize and rotate layers directly on the case, disc, tray, spines and vinyl.
- CD Creator tools: Show transform controls and Snap switches; hold Alt to flip snapping for one drag.
- Transform panel: values no longer wrap, and new W and H fields with an aspect-ratio lock.
- Web: the project's main play button follows playback, and clicking anywhere on a song row plays it.

## 2.0.68 · 2026-11-25

- The cloud library can be managed from any device: Settings on the phone and web shows storage, turns the cloud library on or off, sets each project to Sync to cloud or Keep on this computer, and removes projects from the cloud. Compass Music Player on your computer applies the change.

## 2.0.67 · 2026-11-25

- Digital albums play across your devices: move an album song between your phone and computer, or control one from the other.
- Fixed: songs kept only on your computer could not play on your phone.
- The sidebar tab no longer appears on phones.

## 2.0.66 · 2026-11-25

- Drag and drop: drag songs from Explorer or within Compass Music Player onto any disc, between songs, or into the Undesignated drawer.
- Drop songs, a selection, a disc or a cover onto another project and choose Move or Duplicate. Hold Shift to pick items up, open another project, and click where they go.
- Selection box: drag on empty space to select several songs or projects; Ctrl adds to the selection. Hold Alt to show the grab cursor.

## 2.0.65 · 2026-11-25

- Wording throughout the app, the web app and shared links is more formal and precise.

## 2.0.64 · 2026-11-25

- Updates finish quietly: the download progress closes on its own and a single notice says the update is ready.

## 2.0.63 · 2026-11-25

- Play on your other devices, like Spotify: the devices button (player bar, phone mini player, Now Playing) moves playback between your computer and phone, and either one can control the other.
- From your phone, Open in FL Studio opens the project on your computer when it's on.
- Projects can stay on your computer: New project, Import and Publish ask Sync to cloud or Keep on this computer. Your phone can still play and download those songs while your computer is on.
- Shared links can let people Add to library: as a single, into one of their projects, or to their songs, with the song's details and DAW info.
- Projects have an Undesignated drawer for cuts at the bottom of the tracklist; hide it per project or everywhere.

## 2.0.62 · 2026-11-25

- Project logo: upload it in the project's details (desktop) or the project menu (web), with a logo editor (trim, rotate, size, white or black, remove background).
- Shared links show the project logo with the artist name under it above the song list.
- CD Creator: a Content drawer with the project's logo, covers and artist picture; click or drag one onto the CD.

## 2.0.61 · 2026-11-25

- Web (wide): the project page uses the desktop layout: compact header, discs side by side, no column headers, + Add disc.
- Web and phone: songs show their DAW project (e.g. FL Studio); opening it asks you to get the desktop app.
- Share a whole project (default), just some discs, or a custom ordered playlist of songs; each gets its own link.
- Shared links: controls, then the timeline with total time; on iPad, foldables and computers the song list sits beside the player; on phones swipe or tap the dots to switch between cover and songs.

## 2.0.60 · 2026-11-25

- Shared links: Compass logo, song title with project and artist under it, shuffle / previous / play / next / repeat, Share and Export buttons, and disc names in the song list.

## 2.0.59 · 2026-11-25

- Fixes Compass Music Player 2.0.58 not starting ("Cannot find module ./guard"): the missing file is now in the installer, and the build checks for this.

## 2.0.58 · 2026-11-25

- Security: Compass Music Player only opens DAWs it found or that you picked, only writes project files into folders you chose, and ignores network paths from the cloud.
- Security: draft releases stay private; library and big uploads count toward storage correctly; share links with downloads off only stream the phone copy; reports, plays, logs and code redeeming are protected against abuse.

## 2.0.57 · 2026-11-25

- Vinyl: CD Creator › Template › Vinyl makes a 12 in LP design (sleeve front, back, spine, inner sleeve, side A and B labels) with print files, a 3D sleeve and record, and a CD | Vinyl switch in the CD Player. The record spins while its songs play.
- Track menu: Rename and Edit are back, right after Details.
- The playing queue follows the project right away when songs are added, moved, reordered or removed.
- Duplicate songs are merged automatically, and deleting an album takes its own songs with it, so they can't pile up again.
- All songs: List or Grid, song folders, Most played and Length sorts, and Delete songs in no project.
- Faster page switching: pages you come back to are reused instead of rebuilt, and the Crystal colour fade no longer redraws the whole app.

## 2.0.56 · 2026-11-25

- Five new styles, each in dark and light: Visualizer, Night Shift, Aluminum, Glass Red and Space Cadet.
- CD Creator button on the All discs page (bottom right) and in the CD viewer toolbar.
- CD Creator: Panel closes the case (press it again to close it too); the mouse wheel resizes the selected picture under the pointer and zooms anywhere else.
- Print sheets use the CD100 template for every design.
- The cover viewer pages with the mouse wheel, Page Up/Down and arrow keys, without setting off Soundboard keys.

## 2.0.55 · 2026-11-25

- Covers load instantly: Compass Music Player keeps small display copies in memory and never shows a picture loading. Exports still use the full-quality originals.
- Phone and web: no shadow under the 3D; new setting to show a floating 3D CD in place of the cover on Now Playing.

## 2.0.54 · 2026-11-25

- Download and Export on phone and web work again.
- Recent downloads and uploads is tidy: background phone copies are one line, and the list shows the last 5 with short names.

## 2.0.53 · 2026-11-25

- Albums you get from the Store arrive sealed: tap Open album once to unlock them on all your devices. Albums you already own stay open.

## 2.0.52 · 2026-11-25

- Settings › Graphics: choose Fast or Power saving graphics card (Fast by default).
- 3D quality: Auto, Off, Low, Medium, High or Ultra. Off turns all 3D off and shows flat cases.
- All graphics freeze while Compass Music Player is minimized or hidden; music keeps playing.
- Phone: ⋯ at the top of a project to choose, upload or download its cover, or download the project.

## 2.0.51 · 2026-11-25

- Verified albums read Verified Digital Album #1; limited editions add the size (#1 of 500), unlimited ones show no ∞.

## 2.0.50 · 2026-11-25

- Chrome style: the playing song shows red bars instead of a red key (red keys are only for play and pause), and its title is bright and easy to read.
- Phone and web: the album or project page's big key shows Pause while that music plays.
- Phone and web: Now Playing's CD button is the CD pill, like the album page.

## 2.0.49 · 2026-11-25

- Shared links and the phone app play an MP3 copy of each song, so iPhones play every song, including 32-bit WAVs. Downloads always give the original; MP3 originals download as WAV.
- Compass Music Player makes the phone copies in the background after uploads (shown as Preparing for phones in the uploads widget).
- Phone and web: disc headers are smaller and quieter.
- Security: closed several ways around the cloud storage limit, a way to re-claim an album that was taken back, unlimited chat files, and artist name squatting.

## 2.0.48 · 2026-11-25

- New Chrome style (Settings › Style): polished chrome in dark and light, with the Compass Silver disc.
- In Chrome, play and pause keys are clear red plastic like an alarm light, and glow while a song plays. Every other button stays chrome.
- Phone and web: the playing song lifts, shows moving bars and nudges when it starts. Tapping it again starts it over; tapping a paused song resumes it, like the desktop.

## 2.0.47 · 2026-11-25

- Soundboard: Keys work everywhere is now called Global Keybinds.
- Soundboard trimmer moves like FL Studio's playlist: the wheel scrolls, Ctrl+wheel zooms at the mouse, drag the time ruler to zoom and scroll, right-drag pans, double-click the ruler or press F to fit the whole sound. The overview strip works as a scrollbar.
- Shared links play in a Now Playing card: cover, ±10 seconds, volume, time left, and AirPlay on iPhone.

## 2.0.46 · 2026-11-25

- Soundboard: looks and follows the app's style, light and dark, live.
- Your existing keys work again (plain keys like A or 1 too). By default keys only play sounds while the Soundboard is showing; turn on Keys work everywhere (bottom right, next to Overlap sounds) to use them on any page, and in other apps for keys with Ctrl, Alt or Shift, F-keys and the numpad.
- Right-click Soundboard in the sidebar › Open in its own window: the full board in a separate window, keys and all.
- New trimmer: big zoomable waveform, handles that snap to clean points, 1 ms nudges, typed start/end/fades, loop preview.
- Import from your original Compass Soundboard brings over every sound, page, key, trim, volume and colour; running it again never duplicates.
- Sounds start instantly: the silence before each sound is cut automatically, sounds are ready in memory, and they fire on key-down and pointer-down.

## 2.0.45 · 2026-11-25

- The song's Details sheet shows the Compass disc in polished silver (it turns while the song plays) instead of a round CD.
- Add to queue is no longer in the Details sheet (it's still in the song's right-click menu).

## 2.0.44 · 2026-11-25

- New look for the song Details sheet: a silver mini CD that turns while the song plays, the waveform on a glass strip, and the actions as one menu with chrome keys.
- Versions show as a timeline with the active one lit and badged.
- The Cover window shows the cover in a jewel case with your covers on a filmstrip below.

## 2.0.43 · 2026-11-25

- CD Player and viewer reworked for speed: the cover shows the moment you open a CD, and the 3D case fades in as soon as it's ready (about 10× faster here).
- The CD loads in the background as soon as you open a project or album page, pick a song or a song starts, so the CD Player opens instantly.
- Switching discs with the arrows keeps the page and only swaps the disc, and no longer leaks memory on every switch.
- Settings › Graphics › 3D quality: Auto, Smooth or Best looking. Auto switches to Smooth on slower computers if the viewer stutters.
- The case spins at the same speed on every screen (no more fast spin on 120/144 Hz monitors).

## 2.0.42 · 2026-11-25

- Folders: a short ⋯ menu (Open, Rename, Change icon…, Share…, Disband folder, Delete folder…), and + New folder in the Library.
- Folder icons: pick a colour with an emoji or symbol, upload a picture, or keep the grid of project covers. They show on the Library card, the sidebar and the folder page.
- Share a whole folder with one link: the page lists its projects and plays each in order.
- Delete folder asks whether to keep the projects or move everything to the trash.
- Folders made or changed on the web app come into this computer.

## 2.0.41 · 2026-11-25

- CD Creator: quick buttons under the case jump to a part: Panel, Panel back, Back tray, Under tray, Disc (the 3D case turns to it).

## 2.0.40 · 2026-11-25

- See all in the sidebar works while the CD viewer is open (it closes the viewer and opens the list).
- The sidebar's cover grids grow with the window: as many rows as fit, up to 18 per section, and a short Projects list gives its room to Albums.

## 2.0.39 · 2026-11-25

- The song's Details sheet has a Track menu row (versions, audio folders, DAW project files) right under Open in FL Studio.
- The song menu says Open in FL Studio without the (Song) label.

## 2.0.38 · 2026-11-25

- Open in FL Studio (and every other DAW) shows the DAW's own icon instead of a play arrow, in the song menu and the song's Details sheet.

## 2.0.37 · 2026-11-25

- Clicking the song that's playing (the row, its title or its play button) starts it over instantly, without reloading it.
- The full-size cover window tilts only a little, and only while the cursor is on the cover; move off it and the cover sits flat and still.

## 2.0.36 · 2026-11-25

- The ⋯ on a song opens its Details sheet: share, insights, notes, replace audio, add to queue, your DAW, export, move, duplicate, more tools.
- More info shows the song's versions: tap one to make it active, add a new version, rename, export or delete versions, and edit Key and BPM.
- The song right-click menu is shorter: Play, Open in FL Studio (or Link DAW session), Add to queue, then Details…, then Export, Move, Duplicate, Add to, Status, then Remove and Delete.
- New: Add to queue plays a song right after the one that's playing.
- Versions added on the web app come into this computer and download in the background.

## 2.0.35 · 2026-11-25

- Share a song or a project with a link that plays in any browser: Copy link, who has access (anyone with the link, or only people signed in), allow downloads, play count, reset or turn off the link. From a project's ⋯ menu, the Share & export pop, and the web app.
- Songs or covers that aren't in the cloud yet can be uploaded and shared in one step.

## 2.0.34 · 2026-11-25

- Edits you make on the web app (new projects, added songs, renames, reorders, discs, covers, deletes) come into this computer on the next sync. Songs added on the web download in the background.

## 2.0.33 · 2026-11-25

- CD Player: Pause then Load disc carries on where you paused instead of starting from track 1.
- View Only opens the CD without playing the music.
- The example Movie disc no longer shows as a 0-track project anywhere (CD Player, Artists, Move/Add to menus).
- Hidden controls (H) come back when you leave the CD Player; the tracklist no longer covers the CD in small windows.
- Exit in the CD editor goes back to the viewer; closing the Store CD viewer no longer pauses your music.
- The album Play button resumes a paused album instead of restarting it; Pause no longer rebuilds the CD Player panel.
- The viewer's export menu has a Picture option.
- Folders show their real song count and play all their projects.
- Opening a project no longer highlights a song picked earlier; cancelling New project or New sequel keeps you where you were.
- Dialogs no longer draw boxes behind their rows.
- Light mode: switches that are on look on, and the low-space warning is readable.
- Escape goes back on the Store album and artist pages and the FL Studio screen; the offline Store shows the right header.
- Wording fixes: gift copies message, and the storage legend says Compass Music Player.

## 2.0.32 · 2026-11-25

- With the sidebar tucked away, the album's colour reaches the left edge of the window (no dark strip).
- Switching pages is calm: cards fade in quickly instead of bouncing up, on desktop and web.
- The Cover window no longer shows a shadow box around its close button and buttons.

## 2.0.31 · 2026-11-25

- Clicking the song that is playing starts it over from the top, with its start animation. A paused song resumes.
- Phone and web: the menu on a project no longer has an Open row (tap the project to open it); the menu icons line up.

## 2.0.30 · 2026-11-25

- The CD Player's disc screen no longer has a Library button; All discs is the way back. Its icon is now three Compass discs stacked.
- All discs no longer puts a grey box on a disc card.
- The CD key on a project opens the clean view (just the case, the close button and the eye). The eye shows the full toolbar.
- Light studio: the viewer's toolbar, arrows, caption and eye button are dark and readable.
- Menus, dialogs and side panels no longer show light seams around their borders (no glass blur stacked inside glass).
- The search box sits flat inside its pill, with no inner box.
- Sync now also sends your 3D cases to the cloud, with a 'Sending 3D cases' bar, so the phone shows the same cases as the desktop.
- Phone and web: a project's Download, CD and Play are round keys like the desktop app (the CD key has the Compass logo).

## 2.0.29 · 2026-11-25

- Switching pages is smoother: the Library and project pages stay built in memory and come back instantly when nothing changed, scroll position included.
- The sidebar no longer rebuilds on every page switch; only its highlight moves.
- Small covers are saved on this computer, so after a restart the Library shows them right away instead of decoding full-size covers first.
- The local database keeps one connection open instead of opening a new one for every file at startup.

## 2.0.28 · 2026-11-25

- The CD Player button opens the playing song's CD while music plays, otherwise every disc.
- Light mode: the CD viewer's toolbar icons are dark and readable.

## 2.0.27 · 2026-11-25

- Pressing a button moves only that button: page redraws no longer pop the cards or slide the highlights.
- Covers are made in small sizes in the background and kept in memory: pages open faster and use far less memory.
- CD Player: play and pause no longer rebuild the 3D case; the idle sway uses half the power.
- Album colors blend smoothly when you switch albums.
- The selected menu item has the 3D look in every style.
- Light mode: the 3D studio in the CD viewer and CD Player is light too.
- Update button: a menu with Check for updates (Install new update when one is waiting), recent downloads and uploads, and every update installed in the background.
- The Archive button is gone; archived projects are at the end of the Library.
- CD cases go to the cloud at startup and a few seconds after you change a design, so the phone shows the real case.
- Security: the soundboard runs at its own private address and can't reach the app; saved files can't be programs; folder buttons only open folders; only installed or chosen programs start; the cloud bridge only talks to Compass's server; soundboard hotkeys need a modifier, F-key or numpad key.

## 2.0.26 · 2026-11-25

- Your projects' real 3D cases (exactly as the CD editor shows them) go to your cloud, so the phone shows them. They update when you change a design.
- Buttons: 3D by default (Crystal and Movie; Classic starts flat). The app starts in Crystal.
- Every button sinks a little when pressed, mouse or touch, in 2D and 3D. Panels, covers, menus and the player bar have soft shadows for depth.
- Redrawing a page no longer slides every button around; only reordering does.
- Launcher opens smoothly: scan results, icons and recent projects arrive in one quiet update after the page has opened.
- CD viewer: song title and artist stay readable on the dark studio in light mode.
- Background profile saves never show an error message.
- Security: song tempo and links from imported projects can't carry code; project colors and fonts are checked.

## 2.0.25 · 2026-11-25

- Plug-ins: a new Plug-ins section in Settings. Official plug-ins are bundled with the app and off until you turn them on.
- Compass Soundboard is the first official plug-in: round glossy sound buttons, trim editor, global hotkeys, presets (.compasspreset files from the standalone app work), Dial Board and Drum Pad. Turn it on in Settings › Plug-ins; it appears in the sidebar as Soundboard.
- The soundboard keeps its sounds, presets and keys when you turn it off. Turning it off stops its sounds and releases its keys and the microphone straight away.
- If you used the standalone Compass Soundboard app, turning the plug-in on offers to copy your library in. The original is left as it is.
- In the browser version the plug-in is listed with "Available in the desktop app".
- Phone app: song progress is a ring around the cover in the mini player.

## 2.0.24 · 2026-11-25

- When a song ends, only the next song moves. The page no longer redraws and shakes.

## 2.0.23 · 2026-11-25

- Credits moved to a small link at the very end of Settings.

## 2.0.22 · 2026-11-25

- All discs has no Library button: it is a page, and the sidebar takes you to the Library. The single-disc player keeps its button.

## 2.0.21 · 2026-11-25

- The CD Player button opens All discs.

## 2.0.20 · 2026-11-25

- The app calls itself Compass Music Player, never just Compass.

## 2.0.19 · 2026-11-25

- Hidden sidebar: the button is gone. Click the left edge of the window (or Ctrl+B) to bring it back.

## 2.0.18 · 2026-11-25

- Upload and update bar: the check mark and percent sit inside the ring.

## 2.0.17 · 2026-11-25

- Updates show a Downloading update bar, like uploads.
- Fixed: "A downloaded file did not match" when updating right after a release.

## 2.0.16 · 2026-11-25

- Library covers menu: hold Shift for global.

## 2.0.15 · 2026-11-25

- Stats is now Wrapped: minutes listened, top song, top artist and top project in four bold panels.
- The Library button always opens the library, even when Stats or Archive is open.

## 2.0.14 · 2026-11-25

- Settings › Experimental build: get test versions early. Off by default.
- Small fixes now install by themselves in the background and load when nothing is playing.
- Library covers: 2D or 3D is set per page. Hold Shift when you right-click to apply to every page.
- Changing a setting no longer makes the whole page jump. Only the button you pressed moves.
- Light mode: the CD Player song list and track numbers are readable.
- Button sounds stay quiet while music plays.

## 2.0.13 · 2026-11-25

- Updates install inside the app: Update and restart downloads the new version, installs it without the setup wizard and reopens Compass by itself.
- Verified digital albums are read-only everywhere: details, songs, statuses, discs and the CD. Make My Version gives you your own copy to change.
- 3D buttons are off by default; turn them on in Settings.
- The CD viewer that comes up by itself stays closed for the rest of that listening session once you close it.
- Editing a project's theme turns Override project themes off, so you see your change.
- Every card's menu has Open and Play, albums included.
- Launcher: the project grid shows round FL Studio icons like an app grid.
- CD Creator: Delete design asks and works; light-mode CD viewer text is readable.
- Phone layout of the app: bottom tabs, mini player, long-press menus, centred covers.

## 2.0.12 · 2026-11-25

- Your CDs: right-click a design to open it, use it as the CD's design, or delete it.
- Verified digital albums can't be edited in the CD Creator; you're offered Make My Version instead.
- CD viewer: the Simple button is back to its normal size.

## 2.0.11 · 2026-11-25

- The window title and update messages also show plain version numbers.

## 2.0.10 · 2026-11-25

- Versions show as plain numbers again (v2.0.10) instead of Alpha names.

## 2.0.9 · 2026-11-25

- Library: search works with every sort, including Custom (drag).
- Folders: duplicating inside a folder, moving folders into folders and restoring deleted folders no longer lose or hide projects; albums and projects keep separate folders.
- Right-click a project inside a folder for its own menu, with Move out of folder.
- The project menu is shorter: everyday actions on top, the rest grouped into Edit, Cover & CD, Export & files, Release, and Family & folder.
- Custom sort starts from the order you see; a new folder stays where its projects were.
- The CD button on a project opens the CD viewer without starting the music.
- Smaller fixes: correct Library counts, the search isn't kept across restarts, no theming archived projects, no + on albums, one-line card subtitles.

## 2.0.8 · 2026-11-25

- Playing a song no longer shakes the screen: only the song you play gives a small nudge; nothing else moves.
- Your username stays the same every time (reserved names are never shown as yours).
- A release date still ahead reads Releases, not Released.
- CD viewer: the time reads 0:00 / 4:20; a click keeps the CD spinning, dragging stops it, double-click turns the spin on or off.
- Cover window: Featured is now Cover art.
- The Store no longer shows an Artists row.
- Your albums no longer show Add disc.
- The FL Studio logo shows in the Track Menu and the Launcher, and appears as soon as you link a project file.

## 2.0.7 · 2026-11-23

- Album song lists are back on one line each (the menu button had dropped to its own line).
- A paused song shows its number again.
- The FL Studio logo on songs is the real FL Studio logo.

## 2.0.6 · 2026-11-23

- Your theme (Movie, Crystal or Classic, light or dark) now carries over to Compass Music Player on your phone.
- Compass Music Player on your phone is rebuilt like the desktop Music Player: Library with grid or list, folders, the CD Player, Store, and song and album downloads.

## 2.0.5 · 2026-11-23

- Songs with a linked project file show a DAW logo after their status (FL Studio for now). Click it to open the main project.
- Playing a song no longer moves the whole page; only that song's row gives a small nudge.
- The version reads Alpha v.5.
- CD Player: verified digital albums always show the verified seal.
- Small covers (player bar, song rows, sidebar) are crisp instead of blurry.
- Library covers are 2D by default. Right-click the page for 3D, or right-click one cover to switch just that one.
- Library: drag projects and albums to another card's edge to reorder them (Custom sort); drag the Digital and Local albums headings to reorder sections.
- Marketplace: coming soon.
- Credits open from Settings only.

## 2.0.4 · 2026-11-23

- CD viewer: the close button sits on the left; the CD title and its previous/next arrows sit on the right.

## 2.0.3 · 2026-11-23

- CD Player: right-click Delete works on the disc grid and on the single-disc screen, including CD copies ("my version").
- CD viewer: the tracklist no longer runs under the Open in editor and eye buttons.
- Sidebar: the Projects and Albums labels fit their text when you hover them.

## 2.0.2 · 2026-11-23

- CD Creator: clear 3D Save and Exit buttons; Exit takes you back to where you came from.
- Disband any folder: families, project folders (projects move up a level) and CD groups.
- CD copies (… my version) show the original album's cover instead of a blank case.
- Right-click any CD in the CD Player or CD Creator; delete any CD that isn't a verified digital album, including copies made from one.
- Main menu: CD Player sits above Launcher; drag items to reorder (right-click to reset).
- Launcher: project files as a grid or a list.
- The version in the sidebar stays on one line.

## 2.0.1 · 2026-11-23

- Sidebar covers have no hover overlays (no Open box, no play icon). A click opens; Shift+click plays, on tiles and list rows.
- Text buttons (section labels like ALBUMS, links, Library sub-tabs, See all) stay plain until you hover, then become a raised key.

## 2.0.0 · 2026-11-23

- Alpha 0: Compass's first alpha.
- Styles are themes you own: Crystal (liquid glass, the project's colors fill the app) and Classic are free; Movie comes with Movie by sxteen ways. Find them in your profile and in the Library's top right. 3D buttons work in every style and can be turned off.
- Your profile shows your digital albums and themes. Settings keeps only the cloud. Your username no longer resets if the profile can't be read.
- Sounds: buttons, the disc and the case sound like a CD player (placeholders for now). Turn them off together or by group in Settings › Sounds.
- Motion instead of flashes: items glide to their new places, pages slide in, windows grow out of what you clicked, buttons press in.
- Track menu: every version, linked project files (pick which one Open in… opens) and your own folders. Link DAW session lists only DAWs on this computer.
- Cover window: thumbnails, featured cover, export or delete a cover, upload or take a photo. Right-click any cover to export it or get its CD kit.
- Music Store: artists with Follow, links to their Compass profile, and click the CD to flip it (keep clicking and it gets dizzy).
- Save and Revert in editing windows; drag songs onto sidebar projects; Duplicate to another project; split folders; one click plays a song.
- Storage › Projects shows where each project lives (cloud, this computer, both); a new progress pill for uploads, downloads and exports.
- Fixes: no flash between pages, sidebar works from the CD Player and viewer, settings slider for interface size and song spacing, CD Creator Back, idle CD on every page.

## 1.35.0 · 2026-11-22

- Your profile has its own window: click your picture (top right) › Profile for your username, picture, roles, artist name and account. Settings keeps only the cloud.
- The CD button next to Play is a raised round key with a plain disc in it, black on dark and white on light.
- Buttons really press in and spring back, even on a quick click. Options slide a key to your choice, and projects and albums no longer jump around when you switch tabs.
- The CD viewer opens inside the app window (the sidebar and player stay). Full screen is a toggle: its button or F.
- Advanced view opens with its controls showing. The eye button (bottom right) hides and shows them; the eye and the X fade when you stop moving the mouse and come back when you move it.
- With music playing and nothing touched for a minute, the CD that's playing comes up in the viewer. Change it in Settings › CD Player › Show the CD when idle.
- The CD Player and the viewer follow your theme: Dark Knight dark, silver light, or Classic, tinted by the project.
- Polish from a design review: red delete buttons, focus rings on text fields, windows that sit above everything and keep keyboard focus, Interface size presets that make sense, clearer blue keys in light mode, matching rounded fields and chips, and toasts that don't cover the upload widget.

## 1.34.0 · 2026-11-22

- New default style: Dark Knight. Chrome-glass panels, menus and player bar; tactile buttons that press in, after a Discman (silver keys, gunmetal buttons); recessed switches and fields; the sidebar takes the open project's colors, darkened, and is grey everywhere else.
- Light theme with Dark Knight is brushed silver chrome with blue liquid-glass keys.
- Dark Knight overrides project themes, backgrounds and gradients. Turn that off in Settings › Appearance › Override project themes.
- The old look is still there: Settings › Appearance › Style › Classic (also in Theme & background).

## 1.33.1 · 2026-11-22

- Cloud projects: each project has a bar showing how much cloud space it takes, with its share of your plan.

## 1.33.0 · 2026-11-22

- Every project's name, cover, tracklist and details sync to your cloud whenever you're signed in, even with the cloud library off. Songs and files go up only for projects you upload.
- Settings › Storage › Manage cloud projects: search and filter every project (songs in the cloud, info only, on this computer or not), sort by cloud space, and for each one: Upload songs, Keep on this computer only (takes its songs out of the cloud and frees the space), Download, or Delete.
- Deleting a project while signed in asks where from: this computer (it stays in your cloud with a download button), the cloud (it stays on this computer), or everywhere.

## 1.32.2 · 2026-11-22

- Fixed: opening Settings could leave a blank screen on some Windows PCs. Settings now uses two plain columns, and if a page ever can't open it says why instead of going blank.

## 1.32.1 · 2026-11-22

- Settings › Storage tracks your space: a bar for this computer (Compass, data folders, other files, free) and one for your cloud (used of your plan, % and what is left), plus your biggest projects.
- A heads-up once a day when your disk has under 2 GB free or your cloud is over 90% full.

## 1.32.0 · 2026-11-22

- Library Albums: the arrow next to Digital albums and Local albums folds that section away, and it stays folded.
- CD Player: Search, Sort and Show are on the All discs screen only, not on the player.
- Export for release (was Full): songs are numbered and carry their track number, title, artist and album inside the file (WAV, MP3 and FLAC). The zip is named Artist - Album (date) and includes a readme with the license, release.json, cover art and the 3D CD case.
- Music only export: songs named by title, no numbers.
- CD Creator: Import replaces the case with a copy from a 3D CD (.glb), an Export for release zip, a kit folder, or another project. The design you had stays under Designs.
- Every account gets sxteen ways' Movie as an example disc in the CD Player. Open it in the CD Creator to see how it's made or change it.
- Store albums you own get the artist's real CD case, ready to edit in the CD Creator.
- Settings is compact: two columns, one line per setting. Hover a setting to read what it does.

## 1.31.0 · 2026-11-22

- Every project's name, cover and tracklist now goes up to your cloud automatically, a few seconds after you change it. Songs and files only go up for the projects you choose.
- Projects from your other devices show up in your library with their cover and tracklist. A hollow download button on the cover means the songs aren't on this computer yet: click it (or press play) to download them.
- If the songs aren't in the cloud yet, Compass Music Player asks the computer that has them to upload them on its next sync, then downloads them here once they're up.
- Web app: your profile and username stay saved. It no longer asks you to set up your profile every time you open it.
- Web app: projects whose songs are only on your computer show a download button. Tap it to ask your computer to upload them.

## 1.30.0 · 2026-11-22

- Cloud library fixed: the project list goes up first, so your projects show on other devices right away. Then cover art, then songs, four at a time.
- Big songs (over about 40 MB) upload in parts, so long WAVs no longer fail. If one file fails the rest keep going, and you're told which ones didn't make it.
- You choose what syncs: a checklist when you turn the cloud on, or a project's cloud badge. Full sync of your whole data folder is in Settings › Cloud library.
- The cloud badge fills up as a project uploads, and a small widget at the bottom right shows each song going up with its own bar.
- CD Player: Simple mode (one disc at a time, with the song list on the right) and Advanced mode (the full viewer with backgrounds). Switch with the button at the bottom left. Load disc plays straight away, and you can search, sort and filter your discs.
- The song list shows the playing song with bars and a bold title, like the Library.
- CD Creator moved into the Library (the disc button). The sidebar keeps the CD Player.
- Albums that aren't from the Store say Local album. Tracklists drop the Time heading but keep the times.

## 1.29.2 · 2026-11-22

- Cloud badge next to the project type. Sync now (outlined) syncs it; Synced (white, grey cloud) shows when it last synced and how much space it takes. Hover over it to see what it means.
- No more target release: a project has a release date or none.
- The data folder check mark is gone from a project's buttons. Its options are in the ··· menu.

## 1.29.1 · 2026-11-22

- Faster and lighter: tempo and key analysis runs in the background without freezing the app, songs that failed aren't re-read on every launch, the background no longer keeps the graphics card busy, and 3D views only redraw when something moves.
- Local albums can't be lent or sold and have no ownership history. You can still share them by link.
- The Music Store banner can have its own image, darkening, word color and placement, all set from the release site.

## 1.29.0 · 2026-11-22

- Export asks Music only (every song, the cover art and the tracklist) or Full (adds the CD design kit, the 3D model and print files). Albums can be exported too.
- Putting an album in the Store is export then import: drop the Full zip on the release site and the Store shows your real CD case.
- The CD viewer's background is the cover's colors unless you pick another.
- Sidebar: clicking a project opens it and Shift+click plays it. Albums work the other way round.
- Make deluxe puts the deluxe in the original's family. New sequel starts its own family, linked to the original's. Turn either off in Settings › Families.
- Store and CD Player: the case faces front with a gentle sway instead of turning.

## 1.28.1 · 2026-11-22

- CD viewer: album and artist sit above the case, and the song and its time below it, without quotes or brackets.
- The viewer's song list header shows the disc that's playing (Disc 1, or its own name).
- The CD Player button is a toggle: press it again to go back.

## 1.28.0 · 2026-11-22

- CD Player has its own screen in the sidebar: one disc at a time on a backdrop of its colors, with arrows either side of the case (or the arrow keys).
- Under the case: disc number, title, artist, type, year and tracks, plus Open case, Flip, Reset and Load disc, which takes the disc out and plays it.
- All discs (or G) shows every disc in a grid; click one to put it in the player.
- The CDs tab moved out of Library into the CD Player.

## 1.27.1 · 2026-11-22

- Families are now a tree: a parent project (say Movie) with its other versions under it. Use Start a family, Add to …’s family, Open family… or Leave family in a project's right-click menu or Edit details.
- The family window shows each project as a small 3D cover. Drag one onto another to swap places; whatever sits on top is the parent. Add projects from the list.
- CD Creator: drag a CD onto another to start a family, or to add it to the family one of them is in. CDs without a project make a plain group instead (no parent) that you can rename or ungroup.
- Edit the CD of any album: albums you didn't make open as your own copy, and the album stays as it is.
- CD viewer: Open in editor button at the bottom right (or press E). It hides with the other controls.
- The viewer's play button only shows pause when that CD is the one playing.
- Library › CDs no longer shows the Case / CD bar. M still switches.

## 1.27.0 · 2026-11-22

- Families: group projects (a deluxe, a sequel, one era) with Add to family › New family… in a project's right-click menu. A family shows as a folder in your projects.
- CD Creator: New family button. Families sit in Your CDs as a shelf of their CDs; open one to see them. Add or remove a CD from its ··· menu, and rename or ungroup a family from its own menu.

## 1.26.2 · 2026-11-22

- CD shelf: a project with several CD designs shows up to 5 of its spines. Sort by Number of variants to see 2 spines with the total in big type.
- The shelf's background is a gradient of the project's main cover. Pick the main cover in Edit details or from Main cover… in the CD's right-click menu.
- Projects with more than one CD design say "variants" in Your CDs.

## 1.26.1 · 2026-11-22

- CD Creator › Your CDs: a project with more than one CD design shows as a shelf of spines. Click it to open the folder with every design, then click one to edit it.

## 1.26.0 · 2026-11-22

- Store album pages show the CD Creator's 3D case with the album's cover and songs. Tap it to spin it, hold it to turn it any way, and switch Case / Disc out with M.
- Library has two big tabs, Projects and Albums, with All songs, Artists, Archive and Stats under them.
- Albums are split into Digital albums (verified, with the check mark) and Local albums. Use the arrow by a heading to swap their order.
- Albums and the CD Creator's Your CDs show as small 3D cases. Turn this off in Settings › Graphics › 3D.
- The sidebar just says Albums.
- The CD Creator sidebar no longer lists open CDs.
- Clicking Tracklist or Details on a Store album no longer leaves a white box around it.

## 1.25.0 · 2026-11-22

- Music Store album pages are redone: the case with its disc, price, a big buy button, Tracklist and Details, and more from the artist.
- Click an artist's name in the Store to see everything they have there.
- Buy several copies at once to gift to friends. If you already own an album, Gift a copy shows with the price.
- Library › CDs shows every CD as a 3D case or disc. Press M to switch.
- The ··· button on Projects and Digital albums is gone. Right-click the heading for the same options.
- Albums taken back by Compass Music Player lose the verified badge. Releasing albums and awarding names now happen on the Compass release site, not in the app.

## 1.24.2 · 2026-11-22

- Fixed account setup and sign-in failing with "API key not valid".

## 1.24.1 · 2026-11-22

- Usernames you already claimed (for example a reserved name on the developer account) now attach to your profile instead of saying "taken".
- Cloud library: choose what syncs, Everything or Chosen projects. Mark projects with Keep in the cloud in their ··· menu; projects made on another device or in the web app keep syncing.
- Sidebar sections: drag Projects or Digital albums by its name to swap them; a ··· button on each heading has move, hide and layout too.

## 1.24.0 · 2026-11-22

- Every verified copy has a number; hover the badge to see "#N of 100" or "#N of ∞".
- Music Store: covers show again; the page title and banner (release, label, title, line, button) are set from the release site.
- Cloud library: after signing in, Compass Music Player asks once to save your projects, digital albums and CD designs to the cloud. Only new files upload, changes sync a minute or so later, and projects or songs added on another device (or the web app) come in. Settings › Cloud library shows usage and the free week, with Sync now and Turn off.

## 1.23.0 · 2026-11-22

- Signed in, the albums on your Compass account come into Digital albums, verified by the Compass server's signature; their songs and cover download when the album has none. A leftover empty copy (the second "Movie") is removed.
- Get on free Store albums and Compass card codes (QR) go through the Compass server when you're signed in; each code works once.
- The verified badge now comes only from the Compass server. Albums from anywhere else (including artists not on Compass) stay Local; they can still be edited, stored and played like any album.
- Sidebar: Projects and Digital albums can swap places, either can be hidden (the other gets the room and shows more), and each can show as a grid or a list. Use the layout button on each heading, or right-click a heading.
- Music Store: shows only the releases published on the Compass release site, with album pages (cover, details, songs). Free albums: Get. Paid albums: buying is coming soon.
- Marketplace: blank until it opens.
- When you get a verified album, a one-time moment plays: the cover flips in, the seal stamps on, and it shows your copy number.
- Account pop-up: if you have no username yet, "Choose a username" opens setup.
- Player bar: the verified badge sits next to the song name.
- Projects live in your data folder: opening one that isn't there yet saves it, and the project's download button shows a check. Click it to show the folder, update the copy, save a copy somewhere else, or use another folder.

## 1.22.1 · 2026-11-22

- CD viewer simple view: the case sits higher and the caption follows it, just under the case, with a drop shadow and a glow in the album's color. Caption text is larger and scales with the window.
- Launcher › FL Studio › Templates: add your own template folders (as many as you like) from Folders; their templates show up next to FL Studio's.
- Backups keep every saved folder and program (FL project, template and backup folders, DAWs, data folders) plus theme and viewer background images. Restoring on another computer keeps the folders that exist there and resets the rest, with a note saying how many.

## 1.22.0 · 2026-11-22

- With the sidebar hidden, pages leave room for the show-sidebar button (it no longer covers New CD or page titles).
- CD Creator › View models shows each album as a 3D jewel case or CD (discs spin on hover). M switches between case and CD.
- CD player: picking an album starts playing it.
- CD viewer icons: tap opens the icon's panel; hold does the quick action (hold the Compass disc to switch auto-rotate, hold volume to mute).
- CD viewer simple view: the close X is on the top left (and no longer overlaps the Close button), and a caption under the case shows the album, artist, song and time.
- Song lists: songs are grey; the song that's playing takes the album's color (Settings › Playing song: Album color or White); selected songs are white.
- Song lengths and the Library totals are exact: every song is measured once from its real audio, and the playing song's length is read as it loads.
- CD viewer videos keep the background you chose, matching the screen (blurred cover and album colors included).
- 3D album cover view: no zoom (magnifier) cursor.
- Over a background, a project's header and songs sit on frosted glass panels. On by default; Settings › Frosted panels turns it off, and each project can choose App, On or Off in Theme & background.
- Text & fonts menu redesigned: a live preview on top, a card per part with a font picker and color swatches (album colors plus presets, or any color). New part: Playing song (its title color, bars and row tint).
- Themes travel with projects: publishing, deluxe, new version, duplicate, export and import keep the theme and its background image (each copy gets its own image).
- Theme presets: save a project's look as a named preset in Theme & background and use it on other projects.
- Only projects you own can be themed; a streaming version can't be changed.

## 1.21.0 · 2026-11-21

- Digital albums keep their own copy of every song, so a deluxe or new version of the project can't change them. The free Store "Movie" album takes its cover from the real Movie, not the deluxe made from it. Existing albums are repaired on start.
- The song that's playing shows moving bars instead of a number, and its title takes the album's color. No more white play circle.
- Sidebar Digital albums: double-click a tile to open it; holding Shift over a tile shows Open.
- Verified digital albums: the name is no longer an editable field.
- CD viewer opens in the simple view (case, caption, Show controls) with a see-through X to close.
- CD viewer controls: a slim glass strip of icons on the left under the title; the songs panel on the right folds up from its own button. Both hide in the simple view.
- Auto-rotate: the Compass disc icon turns while it's on; its drop-out has the on/off switch and the case and disc spin speeds.

## 1.20.0 · 2026-11-21

- CD Creator: New CD › Choose project… shows your projects as a cover grid, 3 across, and scrolls past 9.
- Window scaling: hiding the sidebar no longer squeezes the page into a thin strip. Smaller windows shrink a little to keep the full-screen layout (Settings › Interface size: Auto, Small, Medium, Large). Discs stack when the window is narrow, and the Library search no longer wraps.
- Link DAW session: choose from the FL Studio projects Compass Music Player already found (searchable, newest first), or Open from files.
- Zipped loop packages can be linked to songs too, and open in FL Studio.
- Songs you add are also copied into your data folder: the project's folder, or Songs for loose songs.
- The Windows media overlay shows the album cover.
- Themes and backgrounds: Settings › Background sets an image or color for the whole app. Each project or album can have its own theme and background from its ··· menu.
- Right-click empty space on a project page to change its background, and the font and color of the whole page or just the name, details, tracklist or disc headers.

## 1.19.0 · 2026-11-21

- Publish now opens its settings first and only publishes when you click Publish to Store. Cancel changes nothing.
- If a save fails (for example a full disk), a banner stays up with Try again instead of failing silently.
- Cancelling the Windows save dialog no longer says Saved.
- Importing shows progress, and says how many files were skipped or couldn't be saved.
- Deleting a song from the edit panel moves it to Recently deleted, like the right-click menu.
- Cancelling New project no longer leaves an empty project behind.
- Pressing Space after a Click again to delete button no longer confirms it.
- Enter in the import name box keeps your Digital album and artist choices.
- Long right-click menus stay open while you scroll them.
- Arrow keys and Delete no longer move or delete CD layers while a menu or dialog is open.
- Dialogs now sit above the song panel, and the full-screen CD editor hides the player bar.
- Escape closes dialogs before leaving full screen, and closes the account pop-up.
- Signed-in library list no longer re-uploads every minute.
- New pages open at the top; text fields keep focus when a song ends.
- Library remembers the Artists tab; Choose files in Import accepts audio and images again.
- Sidebar project list fades at the bottom and has See all. The account button hides while the song panel is open.
- CD viewer toolbar fits on one row; the play button is round again.
- Store album pages scroll as one page; the volume slider stays visible in narrow windows.
- Marketplace: removed the search and genre buttons that did nothing.
- Clearer wording: Export as .zip, Save to data folder, Link DAW session, Clear search, and longer toasts for long messages.

## 1.18.2 · 2026-11-21

- CD Creator: New CD › Choose project… lists every project; pick one to open its CD (or start one).

## 1.18.1 · 2026-11-21

- Project data folders: Download saves a project’s songs, versions, covers and project.json, unzipped, into its own folder (Documents › Compass › Projects › name by default). Pick a different folder per project from its ⋯ menu › Data folder, or change the default in Settings › Backup & storage.

## 1.18.0 · 2026-11-21

- CD Creator cleanup after a review: text and size controls live only in the side panel (not twice); lock and hide only on the layer rows; shorter notes as Trim · Bleed facts; Designs actions in one menu; blend and opacity only when a layer is selected; zoom reads − 100% +; calmer headers, buttons, swatches and print guides; the account button and notices no longer cover the editor.
- CD Creator: New CD › Blank CD makes a CD on its own, without a project. Name it and link or unlink a project under Package (its songs and artist fill the CD; Update tracklist puts them on the panels). Delete it from the CD’s ⋯ menu.

## 1.17.6 · 2026-11-21

- Cover pop-up tilts in 3D toward your cursor with a soft light, like Spotify’s. Click the dots or use the arrow keys to see the other covers.

## 1.17.5 · 2026-11-21

- Intro screen for published albums: in the album’s Store settings, turn on Intro screen and write notes. Opening the album first shows the cover, title, artist, track count and your notes, with an Enter button.

## 1.17.4 · 2026-11-21

- Link project files from any DAW to a song: right-click › Link project › pick the DAW and the file, and say what it’s for (song, instrumental…). Link several; each shows as Open in FL Studio (Song) etc. Unlink from the same menu.
- FL Studio templates: new Templates tab. Right-click a template (or the FL Studio icon › Default template) to launch into it every time; Open FL Studio then starts a fresh project from it, so the template is never saved over.

## 1.17.3 · 2026-11-16

- Artists: a song imported more than once counts once, so artist song counts are right.
- Play starts at disc 1. Dragging a song moves it into place instead of swapping two songs. Clicking outside the Edit song panel closes it.
- Song lists show the date of the version in use between status and time (projects and folders). Versions have notes. Songs have a Kind: Song, Instrumental, Audio file or SFX.
- Sidebar: hover a project or album cover for a play button; Shift+click an album tile just opens it. Hide the sidebar with the arrow by the logo or Ctrl+B.
- Click a project cover to see it large. Local digital albums can be edited. Import asks for the artist. Project menu: Go to CD Creator, and Export (the whole project with its CD files).
- Windows media overlay shows the song, artist, album and cover. CD viewer song list has playback controls. New CD visualizer button on project pages. Volume slider is finer and more even.
- Updates go back to the installer: Compass Music Player checks for a new version, downloads it and installs it. The check now sees new versions right away.

## 1.17.2 · 2026-11-16

- Sidebar: Digital albums starts higher, under a shorter Projects list that scrolls.

## 1.17.1 · 2026-11-16

- Sidebar: nine most recently played digital albums, starting just above halfway.

## 1.17.0 · 2026-11-16

- Updates reload by themselves once they’ve downloaded, waiting until nothing is playing and no window is open.
- Sidebar: Digital albums starts halfway down, Projects has the top half.

## 1.16.9 · 2026-11-16

- Sidebar: Projects shows up to six; below it, your six most recently played digital albums as cover tiles. Click either heading to open it in the Library.

## 1.16.8 · 2026-11-16

- CD case: the spine column is as thin as a real one, so art in the tray card’s spine window lines up and shows in full.

## 1.16.7 · 2026-11-16

- Account button in the top right on every page: your picture; click it for your stats (projects, albums, songs, plays, listening time, most played). Friends will live here later.

## 1.16.6 · 2026-11-16

- CD Creator 3D view: Open/Close case, Remove/Put back disc and Reset view buttons are back in the top bar.

## 1.16.5 · 2026-11-16

- CD viewer and Store pages: the case always starts closed and slowly turning.

## 1.16.4 · 2026-11-16

- Fix: the developer account can claim reserved usernames for itself.

## 1.16.3 · 2026-11-16

- Signing in opens a short setup: profile picture, @username, and listener / artist / producer / manager (pick any).
- Settings › Profile: change your picture and roles.

## 1.16.2 · 2026-11-16

- Usernames: after signing in, claim your @username in Settings › Profile. Names are unique. Reserved names can only be awarded from the developer account.

## 1.16.1 · 2026-11-16

- Accounts: once you sign in, Compass Music Player saves a list of your library to your account (every project, digital album and song, and which albums are verified; not the audio). It updates a minute after you change something. Settings › Profile shows when it last saved.

## 1.16.0 · 2026-11-16

- Accounts: Settings › Profile › Sign in with Google. Your artist name syncs to your account and comes back on any computer. Your login is stored encrypted by Windows.

## 1.15.3 · 2026-11-16

- CD case: the hinge side is modelled like a real jewel case: a clear spine column with the inside tray card showing through it, hinge blocks at the corners, and a tray that stops at the column.
- CD viewer: Background button with Dark, Light, Album colors, Blurred cover, any color, or your own image. The background reflects in the case’s plastic. Volume slider in the viewer.
- Library search also finds projects and albums inside folders.
- Settings: Recently deleted shows five items, with Show all.

## 1.15.2 · 2026-11-16

- Launcher: projects open in the FL Studio version that saved them (FL 20, 21, 2024, 2025…), or the version you picked by right-clicking the icon. Each project shows its version on its icon.
- Songs: normal cursor on hover. Settings › Appearance › Song spacing (Compact is the default).
- Themes mod: Settings › Mods › Themes › Get, then pick a theme under Appearance. Add your own in its mod.json.
- Library: search and sort (Recent, Name, Artist, Year) for Projects, Digital albums and Archive, plus a Filter menu (All, Verified, Local) for digital albums. Cards: the verified seal sits right after the name, long names wrap to two lines, and digital albums show artist · songs · year.
- CD Creator: removed the green “CD started” check on CD cards, so it isn’t mistaken for the verified seal.
- Updates: most updates now install inside Compass Music Player in the background and load with Reload, no installer. Releases that change the Windows side still use the installer.

## 1.15.1 · 2026-11-16

- Fix: 1.15.0 could empty your library list the first time it started. If yours is empty, Compass Music Player offers to restore the copy from before the update (your audio and covers were never touched). Settings › Backup › Find an older copy does the same any time.

## 1.15.0 · 2026-11-16

- Verified albums: digital albums from the Store, the Marketplace, a QR card or your own Publish carry a green verified seal. Albums you add from files are Local. Everything already in your Digital albums is verified.
- Digital albums: filter All, Verified or Local.
- Music Store: sxteen ways – Movie is free. Get adds a verified copy to your library; the QR card gives the same album.

## 1.14.1 · 2026-11-16

- CD Creator: new CD100 template set (CD100 booklet, CDT100 tray card, UD100 disc). Guides follow the printer’s templates: bleed, trim, safety, spine folds, the spine window inside the tray card, and the disc’s print rings. Print files use ⅛ in bleed and a full 122 mm disc square.
- New CDs use the CD100 set. Existing CDs stay on Classic; switch any CD under Template in the side panel.
- Rolled back the 1.14.0 case look.

## 1.14.0 · 2026-11-16

- CD case look updated (rolled back in 1.14.1).

## 1.13.9 · 2026-11-16

- Store pages: right-clicking the CD case no longer opens the CD Creator’s editing menu.
- Convert shows the real error instead of a warning.

## 1.13.8 · 2026-11-16

- Project pages are tighter so a full album fits on one screen without scrolling.
- Artists: a song counts for the artist in its own Artist field, then the one in an "Artist - Song" title, and only then the project’s artist (folders don’t count). A song titled "Travis Scott - …" no longer counts as Latto just because it sits in a Latto project.
- Artist page: All N songs shows every song counted for that artist, so you can check and fix them.

## 1.13.7 · 2026-11-16

- Reordering songs only animates the disc you’re moving them on; the other discs stay still.

## 1.13.6 · 2026-11-16

- Publish moves the project out of Projects: you get the digital album in Digital albums and the project in Archive. New version in Archive brings it back to work on.

## 1.13.5 · 2026-11-16

- Notifications now show at the bottom right, above the player.

## 1.13.4 · 2026-11-16

- Sidebar: CD Creator moved under Launcher.

## 1.13.3 · 2026-11-16

- Song lists: the Title header lines up with the track numbers.

## 1.13.2 · 2026-11-16

- Publish: when songs aren’t Final yet, hovering Publish says so and offers a Finalize button that marks them all Final.

## 1.13.1 · 2026-11-16

- Song menu is shorter: Move, Add to and Status open to the side on hover. Download is now Export.

## 1.13.0 · 2026-11-16

- Store pages: click an album for its own page: cover and CD panels (front, back, disc, back tray), the artist (opens their Store page), description, songs with 30-second previews, and Digital or CD. Picking CD shows the 3D case.
- Publish: when every song is Final, Publish copies the project into a digital album and opens its Store settings: price (free is fine), number of copies or unlimited, CD and CD-upgrade prices, description, resale rules and wholesale packs. Your project stays editable.
- Songs have a Type (Main, Bonus, Demo, Instrumental, Interlude) so bonus demos can be Final too.
- Marketplace: Wholesale code packs (500, 1500, 5000, 10000) for shops and vendors. Each pack downloads as a CSV plus printable QR cards; every code works once and counts toward a limited edition.

## 1.12.4 · 2026-11-16

- Sidebar: the Compass logo next to Music Player, in Arial bold.

## 1.12.3 · 2026-11-16

- New name: Compass Music Player. The sidebar shows the Compass logo with Music Player.

## 1.12.2 · 2026-11-16

- Stats fit on one screen: totals in a compact strip, your most played songs, artists and projects side by side, and buttons to sort by plays, time listened or average per play. Click a row to play the song or open the project.

## 1.12.1 · 2026-11-16

- Fixed: the Artists tab was covered by a grey box when an artist had a project without a cover.

## 1.12.0 · 2026-11-16

- Library has an Archive tab. Archived projects are saved as they were and can't be edited; right-click one and choose New version to keep working on a copy.
- Albums you own: a $ button on the album page sells it (when the artist allows resale). Lending moved into Share.
- A lent album stays in your library with who has it and how long is left. Right-click it (or its ⋯) for Cancel lending or Adjust lending time.
- Second-hand albums are now in the Marketplace instead of the Music Store.

## 1.11.7 · 2026-11-15

- Artist page: pick a colour for the artist's round picture and for the header (image button on the header). Or use one of their project covers as the picture or header.

## 1.11.6 · 2026-11-15

- Artist page is more compact: most played songs on the left (title only), projects and albums in a column on the right.

## 1.11.5 · 2026-11-15

- Logo: the W is gone. Compass Music Player is the disc on its own, in the app and as the Windows icon.

## 1.11.4 · 2026-11-15

- Every disc icon in the app is now the Compass disc.

## 1.11.3 · 2026-11-15

- New Compass logo: a disc and a compass in one.

## 1.11.2 · 2026-11-15

- Artists tab redesigned: artists down the side with round pictures; each artist page has a header image, their picture, your play count and their 10 most played songs, and their albums and projects, with Play and Shuffle. Add or change the picture and header with the image button.
- Removed the automatic Deezer photo lookup for now.

## 1.11.1 · 2026-11-15

- Library: new Artists tab (between All songs and Stats): artists down the side, and each artist gets a page with their picture, a header image, how often you played them, and their songs, most played first. Add your own pictures with the image button on the header. Songs named "Artist - Title" count for that artist.
- CD player moved to a button at the top, left of Scan QR.

## 1.11.0 · 2026-11-15

- Convert: turn a video file or an audio file into an MP3 or WAV. Save it to All songs, a project, or a folder you choose. Library › Convert.
- Right-click anywhere on a project page, or a project in the sidebar, to Add a track: search your songs, or get one from a link or file.
- Sort by artist: in the Library project grid and in All songs.

## 1.10.1 · 2026-11-15

- Launcher: the FL Studio tile buttons fit again (Projects is now a folder icon).

## 1.10.0 · 2026-11-15

- Compass tokens (preview): albums you own show a Verified badge with their edition (open, or numbered like #014/500). Click it for the full ownership history.
- Lend an album to someone for 24 hours, 7 days or 30 days (free or paid). While it is out, you can't play it; it comes back on its own when time runs out, or they can return it early.
- Sell tradable collector editions in the Store's new Resale tab. Every sale pays the artist 5% and Compass 2.5%; the seller gets 92.5%. No $0 transfers.
- Release settings: open or numbered collector editions, whether owners can lend or resell, and Stop selling (people who bought it keep it).
- Settings › Ownership › Load sample tokens to try it all. Runs on this computer for now; the server version comes next.

## 1.9.3 · 2026-11-14

- Export button on every project and digital album, next to Share.
- Digital albums: no more Read-only bar, and no Status or Added columns.

## 1.9.2 · 2026-11-14

- The update button is back in the bottom-left corner, next to the version number.

## 1.9.1 · 2026-11-14

- Launcher shows your 9 most recent FL Studio projects under the DAWs. Click one to open it; See all opens the FL Studio screen.
- The Projects button is back on the FL Studio tile.

## 1.9.0 · 2026-11-14

- Mods: put mods in Documents › Compass › Mods and turn them on in Settings › Mods. A mod can restyle the app and add song or project menu items, react to what is playing, and control the player. It runs in a sandbox and can never touch the Music Store or Marketplace. Open the folder once to get an example mod.
- Launcher: right-click a DAW to pick which installed version to open (for example FL Studio 21 or 2024). Open remembers the one you picked.
- FL Studio screen redesigned: one row of tabs (Recent, All projects, Zipped loops, Backups), one toolbar (search, sort, and a folder filter only when you have more than one folder), and a compact one-line list. Folders and the backup folder are managed from one Folders button. Right-click a project to show it in its folder.
- Backups tab: FL Studio's own autosaves (Projects › Backup), or a backup folder you choose.
- Features: a small button next to Details & credits. Type @ and a name to tag an artist. Each one can be in the title (feat.), under the title, or not named. Their info (legal name, role, PRO, IPI, publisher, publishing email) is saved once and fills in on every song you feature them on. Nothing is required.
- Deleting a version asks first.
- Previous restarts the song when you are more than 3 seconds in. On the first song it restarts that song instead of jumping to the end (unless Repeat all is on).
- Song panel is shorter: tags, features, the preview and the project checklist are gone (features live in Details & credits; Add to / Move to are in the song menu). Status, BPM and key sit on one row.
- Export song info: one song from its panel (Export info), or every song in a project from Share & export (Export song info). Saves a .txt with credits, BPM, key, ISRC, lyrics and more.
- Cleaner, less cluttered app. Buttons that did the same thing are merged:
- Library: one Add music button (it takes .zip downloads too). Scan QR is a small icon. The sidebar footer is just credits and the version (click it to check for updates).
- Project page: the header is Play, Add songs, Share and ⋯. Rename and Edit details are one item. A song's ⋯ opens the same menu as right-click, starting with Edit song.
- CD Creator: one Export menu (print files, 3D model, picture). One Viewer button. Opacity, fill and text options each live in one place instead of two or three.
- Settings: Desktop app and About are one row. The EQ lives in the player bar only. CD Creator shortcuts are tucked under their own heading.
- Menus use the same capitalisation everywhere, and the nav icons are all different.

## 1.8.9 · 2026-11-14

- FL Studio screen: a separate Zipped loop projects tab lists FL zipped loop packages (.zip files with a project inside) from your project folders and Downloads. Click one to open it in FL Studio. Open other project… accepts them too.

## 1.8.8 · 2026-11-13

- More space between songs in disc lists. Each song is still one line.

## 1.8.6 · 2026-11-13

- FL Studio screen: All projects lists every project in your project folders, 12 per page with numbered pages. Search by name or folder, sort (recently saved, oldest, A–Z, Z–A, largest) and filter by folder or when it was saved.

## 1.8.5 · 2026-11-13

- Removed the Concept player. Your artist name and verified setting stay in Settings.
- Launcher: click FL Studio (or Projects) to see your 6 most recent FL projects and open one straight into FL Studio. Open other project… picks any .flp from your files, and you can add the folders where you keep projects.
- Text no longer highlights when you click or drag around the app. Typing fields still work as normal.
- QR scanner finds cameras more reliably: it lists every camera Windows reports, and tries each one if the default fails.
- When the camera can't start, it says why (blocked by Windows, busy in another app, or none found), with a button to open Windows camera settings.

## 1.8.4 · 2026-11-13

- CD Creator: Update tracklist rewrites the tracklist text on the tray card and booklet from the project's current songs, with disc headings for multi-disc projects. Fonts, colours and positions stay; credits and © lines are kept. Undo works.

## 1.8.3 · 2026-11-13

- Renaming discs works: double-click a disc name, or use Rename Disc in its menu, type, and press Enter. Clear the name to go back to "Disc 1".
- Renaming CD designs works in the Windows app too.

## 1.8.2 · 2026-11-13

- Disc lists are compact (one line per song), so a whole disc fits on screen without scrolling.

## 1.8.1 · 2026-11-13

- Scan QR in the Library: scan the code on the back of an album to add it. For now any code unlocks sxteen ways – Movie. Pick which camera to use, or scan from a photo.

## 1.8.0 · 2026-11-13

- Make deluxe: copies a project and adds a Deluxe disc. It sits above New sequel.
- Discs now sit side by side. Drag songs between discs, onto a song or anywhere in a disc.
- Selected songs no longer squash their rows.
- Menus fit on screen and scroll when long. Icons line up.
- Removed the Audio Editor. Tempo and key are still read in the background and shown on songs.
- Digital albums can be deleted (they go to Recently deleted).
- Projects you turned into digital albums or put in the Store stay in the CD Creator.
- Faster page switches: smaller cover images in grids and quicker animations.

## 1.7.8 · 2026-11-12

- Click a CD in the Store to see it spinning in 3D, preview any song for 30 seconds, and find the Buy button.
- Repeat now cycles: off, repeat album, repeat one song. The CD Player plays the whole album instead of looping one song.
- Audio Editor leaves out songs from digital albums until you make your own version of the album.

## 1.7.7 · 2026-11-12

- Logo: only the record turns now, slowly. No more spinning or speeding up on hover.

## 1.7.6 · 2026-11-12

- Logo centered, tonearm moved to the top right, and a thin rim so it shows on dark backgrounds.

## 1.7.5 · 2026-11-12

- Simpler logo.
- New projects use your artist name from Settings › Profile.

## 1.7.4 · 2026-11-12

- New logo: a compass record on a turntable with a red tonearm.

## 1.7.3 · 2026-11-12

- Convert to Digital Album is back in the right-click menu. Converted albums move to Library › Digital Albums and are read-only.

## 1.7.2 · 2026-11-12

- Library counts match the tab you are on.
- Folders, digital albums and archived projects no longer count as projects.
- The Library badge shows your project count.

## 1.7.1 · 2026-11-12

- Right-clicking a digital album shows only Make My Version and Put in the Store, plus Make Sequel when the album is by your own artist name (Settings › Profile).

## 1.7.0 · 2026-11-12

- Importing a zip asks: project or digital product (album, mixtape, EP or single). Digital products only show in Library › Digital Albums.
- Release… in the right-click menu sells a project or album in the Music Store as digital, CD or both. Edit it with Release Settings, remove it with Take out of Store.
- Sample items removed from the Store and Marketplace.

## 1.6.2 · 2026-11-12

- CD Creator opens on a start screen: New CD, Open, your CDs sorted by when you last changed them (grid or list, with a filter), and View models to look at finished CDs without editing. The grid button in the editor tabs brings you back.

## 1.6.1 · 2026-11-12

- New menu order: Library, Launcher, Music Store, Marketplace, CD Creator, Audio Editor, Settings.
- Launcher only shows DAWs found on this computer. Use Add DAW for any the scan missed. Mac-only apps are hidden on Windows.

## 1.6.0 · 2026-11-12

- CD editor: Shift-click to select several layers and move or restyle them together. Alt-drag to duplicate.
- Layer Style (fx): blend mode, opacity, fill, stroke, drop shadow, outer glow, color and gradient overlay. Blend mode, opacity and fill are also at the top of the Layers panel.
- New tools: Hand (H), Zoom (Z), Rectangle and Ellipse (U, Shift+U), Eyedropper (I). Place image is now Ctrl+Shift+P.
- Smart guides snap to panel edges, centers and other layers (hold Ctrl to skip). Grid: Ctrl+'. Snapping: Ctrl+;.
- Launcher shows real program icons.
- Verified badge only shows next to your own artist name and updates right away.

## 1.5.0 · 2026-11-12

- Multi-disc projects: add discs, drag songs between them, reorder discs, and number per disc or across the project. Dropping a zip on a project adds a disc.
- Label, copyright, sound recording, UPC and catalog number in Edit Details.
- CD viewer shows the project logo instead of the name.
- Library › CD Player: all your CDs in a grid. Click to view, right-click to play.
- CD viewer: playback controls, next and previous CD, spin speed, hide controls. Press ? for shortcuts.
- Export an 8-second MP4 of the case opening, saved to Downloads.
- Library › Stats: plays and listening time per song and project.
- Convert a project to a digital album and sell it in the Store. Imported albums can be played, not sold.
- Green badge on verified releases.

## 1.4.0 · 2026-11-12

- Tamed Player is now Compass. Your projects carry over.
- Library › My Music for albums you bought. Drop the zip and it gets named and ordered. Digital albums are read-only; Make My Version makes an editable copy.
- Folders: drag a project onto a folder, or onto another project to make one.
- Archive projects. Deleted projects and songs stay in Settings › Recently deleted for 30 days.
- Sidebar: sort, filter and group by artist.
- Select songs with Shift or Ctrl, then right-click to export, move, copy, duplicate, change status or delete. Export Track for one song.
- Added column moved between Status and Time.
- Launcher finds and opens FL Studio, Ableton, REAPER and other DAWs.
- Music Store (Digital and Physical) and an early Marketplace.

## 1.3.0 · 2026-11-12

- New menu with Launcher, Music Store and Marketplace (placeholders for now).
- Gapless playback.
- Imports clean up file names ("01-georgia-peach" becomes "georgia peach") and use the numbers for song order. Artist comes from the files.
- Add from zip replaces Import from Untitled.
- Fixed: 3D CD disappearing when the playlist ends or repeats.
- Audio Editor no longer starts the FL Studio link by itself. Side panel is smaller and scrolls.
- Released projects show only the song count. Download is before Share. Rows show the date added.
- Click to select, double-click to play. Removed version labels, row covers and the phone button.
- Concept player: each artist gets a page with picture, background and album covers.
- Covers fill their squares, bigger lyrics box, settings button next to credits, spinning logo disc.

## 1.2.5 · 2026-11-09

- Changelog in Settings, after updates, and when checking for updates.

## 1.2.4 · 2026-11-09

- Both CD spines now face the front cover, like a real jewel case.

## 1.2.3 · 2026-11-09

- CD viewer and 3D export match the editor colors.
- Fixed: late-loading art not showing in the viewer.

## 1.2.2 · 2026-11-09

- Credits: sxteen ways and trulytamed.

## 1.2.1 · 2026-11-09

- Better contrast for grey text; no tiny text.

## 1.2.0 · 2026-11-09

- Cleaner project page: cover, title, one info line and one row of actions.
- Folder projects for loose songs and collaborators.
- Released or target release date.
- Drag projects in the sidebar into any order; type shown under the name.
- Export Disc: artwork, 3D CD, tracks and tracklist in one zip.
- Replace audio or images and add versions from right-click menus. Double-click a song to play. Ctrl+S saves.
- CD creator: project tabs, several designs per project linked to covers, installed fonts work without importing, Shift+drag to stretch, spines editable on the tray card.
- CD viewer opens still and facing front. Arial throughout.

## 1.1.1 · 2026-11-09

- Download the FL Studio plugin from Audio Doctor or Settings.

## 1.1.0 · 2026-11-09

- Audio Doctor: reads tempo, key and first beat, converts MP3 to WAV, exports beat-aligned WAVs.
- Send to FL Studio from the Windows app.
- Uploaded versions keep their file name.

## 1.0.9 · 2026-11-09

- Project gradient setting.
- Status column lines up; no remove button on rows.

## 1.0.8 · 2026-11-09

- Export the 3D CD as a GLB with art, animations and print files.

## 1.0.7 · 2026-11-09

- Album grid; fixed collapsed covers in the Windows app.

## 1.0.6 · 2026-11-09

- Settings page.
- Under-the-tray artwork.
- Artist name shows correctly.

## 1.0.5 · 2026-11-09

- Drag images onto CD panels in 3D and on the print sheet.

## 1.0.4 · 2026-11-09

- Duplicate project and make a sequel.
- The disc spins only in the viewer.

## 1.0.3 · 2026-11-09

- Project page cleanup; whole covers in the library.

## 1.0.2 · 2026-11-09

- Change cover art from right-click and from the naming dialog.

## 1.0.1 · 2026-11-09

- Editor controls, credits and in-app updates.

## 1.0.0 · 2026-11-09

- First Windows release.
