# Compass roadmap

Goal: one free place to make, share and release music. Money comes from a marketplace (beats, kits, project files) and paid commissions, with a small fee. Artists keep ownership of everything they sell.

Order of work, because each step needs the one before it:

1. Accounts and cloud sync
2. Shared folders and projects with roles
3. Marketplace (listings, checkout, payouts)
4. Commissions
5. Vinyl, cassette and other physical formats (no server needed, so this can run alongside 1–4)

---

## 1. Accounts and cloud sync

Today everything lives on one device (browser storage, or the Windows app's data folder). Sharing and selling need a server.

- **Backend:** Postgres with file storage and auth in one service (Supabase fits: auth, row-level security, storage buckets, realtime). Stripe for money.
- **What syncs:** projects, tracks and versions, covers, CD designs, fonts the user uploaded, Audio Doctor results.
- **Local first:** the app keeps working offline and syncs when online. Each record gets an `updatedAt`, and the server copy wins only when it is newer.
- **Storage limits:** a free tier with generous audio storage (lossless masters are big). Paid storage could come later, but stays optional.

## 2. Shared folders and projects

The new **Folder** project type is the start: no release date, no CD, just songs and credited collaborators.

- **Invite by link or username.** Roles decide what someone can do:

  | Role | Listen | Comment | Upload versions | Edit details / art | Invite | Delete |
  |---|---|---|---|---|---|---|
  | Owner | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
  | Artist, Producer, Engineer | ✓ | ✓ | ✓ | ✓ | – | – |
  | Manager, Executive producer | ✓ | ✓ | – | ✓ | ✓ | – |
  | Listener | ✓ | ✓ | – | – | – | – |

- **Credits follow the work.** Whoever uploads a version is credited on it, and the song's credits table fills in from roles.
- **Timestamped comments** on a song ("0:42 hi-hats too loud"), shown on the waveform.
- **Version history** keeps every upload, with who uploaded it and when.
- **Friends and groups:** follow other users, plus a group space (for example "KGB") that holds shared folders.

## 3. Marketplace

Like BeatStars, but inside the app where the music is made.

- **What can be sold:** beats (lease or exclusive), drum kits, sample packs, presets, and project files (FL Studio `.flp` with samples, stems).
- **Beat licence tiers,** set by the seller with sensible defaults:
  - MP3 lease
  - WAV lease
  - Trackouts (stems)
  - Unlimited
  - Exclusive
- **Licence terms:** a plain-language licence is generated for each sale (streams cap, credit line, publishing split) and saved with the order. Sellers keep ownership. An exclusive sale ends future leases, but leases already sold stay valid.
- **Previews:** listings stream a tagged, lower-quality preview, and the clean files unlock after purchase. Audio Doctor's tempo and key fill in the listing automatically.
- **Fee:** 5% platform fee, taken from the sale before payout. Card processing (about 3%) is a separate cost, and we need to decide whether the buyer or the seller covers it.
- **Payouts:** Stripe Connect Express. Sellers verify their identity once, and Stripe handles tax forms and payouts to their bank.
- **Safety:**
  - A copyright report and takedown process.
  - No uploading other people's masters.
  - Samples must be cleared or royalty-free, and the seller confirms this when listing.
  - Refund window for files that don't match the listing.

## 4. Commissions

Two directions, same system:

- **Artists open commissions:** "Custom beat, $40, 5 days, 2 revisions."
- **Buyers post requests:** "I need a Jay-Z *Blueprint*-type beat, my budget is $15." Creators apply or send a sample, and the buyer picks one.

How a job runs:

1. Agree on price, deadline and number of revisions.
2. The buyer pays upfront, and the money is held by Stripe.
3. The creator delivers inside the app (files plus an in-app preview).
4. The buyer accepts, or asks for a revision.
5. On acceptance, or automatically after a few days of no response, the payment is released minus the 5% fee.
6. Disputes go to a simple review queue.

The creator keeps ownership unless the job says the rights transfer. The licence is generated the same way as in the marketplace.

## 5. Vinyl, cassette and other physical formats

The CD creator already has the parts this needs: print sheets with bleed, a 3D model built in code, art placed in 3D or on a flat sheet, GLB export, and multiple designs per project. The plan is to turn "CD" into one **format** among several.

### Formats

| Format | Print parts | 3D model | Running time |
|---|---|---|---|
| CD jewel case (now) | Booklet, inside, tray card, spines, under-tray, disc | Done | 80 min |
| CD digipak / eco-wallet | Wallet panels, spine, disc | Card wallet with tray or slot | 80 min |
| 12" LP | Jacket front/back, spine, 2 labels, inner sleeve, optional gatefold and obi strip | Jacket, sleeve, record with grooves | About 18–22 min per side |
| 7" single | Picture sleeve, 2 labels | Sleeve plus record | About 4–5 min per side |
| Cassette | J-card (front, spine, back flap), shell labels A/B, optional O-card | Shell, Norelco case | C60 = 30 min per side |
| USB card / download card | Card front/back | Flat card | – |

### Building it

- **Format templates:** each format declares its sheets (size, bleed, safe area, fold lines), its 3D builder, and its running-time rule. The existing `SHEETS` table becomes one template.
- **Sides:** vinyl and cassette need an **A/B side** view. Drag songs between sides, see time used per side, and get a warning when a side runs long (long vinyl sides lose loudness and bass).
- **Record look:** coloured, splatter and picture-disc options on the 3D record; centre labels come from the label sheets.
- **Exports:** a print zip per format, plus the GLB, using the same "Name - disc.zip" layout (it becomes "Name - vinyl.zip" and so on).
- **Pressing plants:** sizes follow common plant templates, but every plant differs, so the app tells people to check their plant's template, as the CD creator does now. Later we could partner with plants for direct ordering, which is another possible revenue line.

### First steps

1. Turn the CD into a "format" without changing how it looks.
2. Build the 12" LP: jacket, labels and an A/B side view.
3. Build the cassette J-card and shell.
4. Add the 7", digipak and gatefold.

---

## Decisions to make

1. Who pays card processing fees, buyer or seller?
2. Which backend? Supabase is the suggestion: fastest path with auth, storage and realtime built in.
3. Free storage limit per account.
4. Whether exclusives remove the beat from the store automatically. Suggested: yes.
5. Which countries payouts launch in (Stripe Connect availability).

## 2027: CD Creator overhaul (owner, 2026-11-27)
- Later in 2027 the CD Creator gets a massive overhaul of its editor and style. Until then: CD panels can be left blank (Insert parent layer), and vinyl stays as it is.
- The 3D CD editor and the Launcher stay on desktop and web only; on phones they may become a separate app.
- The iPad app ($6.99) gets every desktop feature; see `plan-pricing.md`.
- Packaging: stickers and tape now (`plan-stickers.md`); 3D engraving (embossed, foil packages) and a packaging sleeve for the jewel case later.
- **Creator page:** CD Creator and cover art are one sidebar item, "Creator", organized by project (Covers first, then CDs, then Vinyls; PSDs can live in Covers). Its Content Drawer has fixed type folders in this order: Projects, Albums, Album Covers, CDs, Vinyls, each with one folder per project or album.
- **Later:** marketing materials (social posts, flyers, banners) made in the Creator, as a sixth Content Drawer type, "Marketing".
- **The vision (owner):** a whole release is managed inside Compass Music Player through the Content Drawer, from start to finish:
  - demos, instrumentals and mixes;
  - masters and stems;
  - cover drafts and final covers;
  - CDs and vinyls;
  - billboard designs and marketing materials.

  Every file of a project lives, moves and is versioned in one place, tied to its project.
- **Content Drawer everywhere (next, high priority: "very important addition to help us murder Untitled"):** the Content Drawer opens from any project page (tracklist) as well as the Creator. From it you move and duplicate files freely across the app:
  - drag audio onto a tracklist, disc or Undesignated;
  - drag images onto covers or Creator layers;
  - drag songs, covers and exports from projects into drawer folders;
  - copy or move between folders, projects and albums.
  It is the one file manager for everything in Compass Music Player, on desktop first, then web and phone.
  - **Model: Unreal Engine's Content Drawer/Browser** (the owner's inspiration):
    - a bottom panel that slides up from anywhere with Ctrl+Space and can be docked to stay open;
    - a folder tree on the left (the five type folders, then per-project folders) and an asset grid of thumbnails on the right, with a size slider and a list view;
    - type filters (Audio, Images, Covers, CDs, Vinyls, PSDs), search, and a path bar;
    - drag assets straight into whatever is open (tracklist, disc, cover, Creator layer);
    - dropping one onto a folder asks **Move here / Copy here**;
    - right-click: Show in folder (where it's used), Duplicate, Rename, Delete, Reveal on disk;
    - a "used by" view showing which projects use an asset.

## Ideas for later (owner, 2026-11-29)
- **Spotify in the music player:** people listen to their Spotify music through Compass Music Player and see the albums
  as CDs in the CD Player. Notes for when we start: Spotify's Web Playback SDK needs the listener to have Spotify
  Premium, audio can't be downloaded or cached, and their developer terms limit how their content is shown alongside
  other services. A first version could be playback control (Spotify Connect) plus our CD visuals, with the terms read
  carefully before building.
- **Full CDs for albums from artists and the community:** artists upload the official CD (case, booklet, disc, tray)
  for their albums, and the community can make and share CDs for any album. Shown in the CD Player and the Music
  Store; official ones marked with the artist's verified badge; community ones credited and reportable (admin panel).

## Themes trimmed (owner, 2026-11-29) — next job when an agent slot frees
- Keep only: **Classic** (Compass logo icon), **Crystal** (Compass logo on a crystallized gradient: official theme), **Movie** (id dk), **Glass Red → renamed "Red Bitch"**, **Night Shift → renamed "Green Dickhead"**,
  plus the Soundboard plug-in's own theme, and a **new theme "Unnamed Bitch"** in the style of the Untitled app (its
  look and feel in our own build: no Untitled logo, name or assets; our own circular icon). Delete Chrome, Visualizer, Aluminum, Space Cadet and Aero (desktop,
  phone/web, profile skins). People on a deleted theme move to Movie.
- Owner was told the brand names (Apple Music, Spotify) and their logos are trademarks; the owner picked their own names.
- Theme icons are **circular**. Movie's icon is the sxteen ways "Movie" album cover. The others get our own circular icons.

## Easter eggs and cheat codes (owner, 2026-11-29) — for release
- Hidden easter eggs across the app, like the dizzy effect in the Music Store (spin a CD too fast).
- **Cheat codes** that unlock **digital** items (albums, themes, CDs, stickers…) and **games**.
- Games launch from Compass Music Player: **Library › a new section "Other"** lists unlocked games.
- Codes are checked on Compass's server (so they can't be pulled out of the app and shared as a list), one unlock per
  account, with an admin panel page to make, limit and turn off codes and see who used them.

## Version label (owner, 2026-11-29)
- The app is in alpha. From 2.0.133 the version shows as **"Alpha 0.2.<n>"** (2.0.133 → Alpha 0.2.133). The internal
  version number stays 2.0.<n> so the updater keeps working (it only offers a higher number); only the label changes.
- The next build shows the Alpha label (owner meant a build, not a git branch).

## Themes, next (owner, 2026-11-29) — after the theme trim lands
- **Soundboard theme** restyled after an old **dial-up / rotary telephone**: the receiver-and-dial look, beige or black
  bakelite, a rotary dial motif, coiled-cord details.
- **Pudding Cap (official Compass theme, owner):** got through the **Marketplace** (that part comes later; until then it's
  available like the other themes). Its own circular icon with the **Compass logo** (a pudding keycap with the logo on
  top, in chocolate/vanilla). Look: a theme styled after **pudding keycaps** (mechanical keyboard caps: a solid top over a
  translucent, glowing base). Buttons are **3D keycaps**. **Dark = chocolate, light = vanilla.**
- **Theme sounds (new):** a theme can bring its own sound set. Pudding Cap's clicks sound like **mechanical keyboard
  switches** under pudding caps (a thocky press and release), made with the existing sounds system. They respect the
  Sounds switches in Settings, and only play while that theme is in use.

## Queued next (owner, 2026-11-29) — start when an agent slot frees
- **Fluid motion everywhere (Apple Liquid Glass feel):** page switches, menus, sheets, windows, the drawer, the player island and card all move with soft spring easing and glass blur; no snaps or flashes; respects reduced motion. Universal: desktop, web and phone.
- **Content Drawer docks anywhere:** drag it to dock left, right, bottom or float it anywhere in the app (remembered per page or globally), plus pop it out into its own window outside the app (shell change: needs the next full installer).
- **Now Playing as a desktop widget and its own window:** shell change, ships with the next full installer (the in-app parts are being built now).
- **Song files look like discs:** in the drawers, a song's tile is a disc with art on it: the album's own CD disc art if it has one, otherwise the cover.

## After the Content Drawer work: public queues and boundaries (owner, 2026-11-29)
- **Public (social) queue:** while you play, friends can recommend songs or add them straight to your queue, as long as you're on Wi-Fi. Anything not already downloaded streams. You can drop your own WIP mixdowns into someone's queue too.
- Your queue setting: **Off**, **Recommend only** (suggestions wait for you to accept) or **Allow adds**. Boundaries per friend override it.
- **Boundaries (a new system, separate from blocks and privacy):** set generally or per person, for: who can send you push notifications, call you, add to your queue, recommend to your queue, mention you in Social, and more as features arrive. People can't see the boundaries you set unless you choose to show them. Admin panel controls as for every online feature. On every client: desktop, web and phone.

## Songwriting (owner, 2026-11-29) — after group projects and open verses
- See docs/plan-songwriting.md: a clean lyric editor with a beat underneath (Rhymers Block feel, none of its extras), lyrics and memos kept in the Content Drawer, assigned to songs (song folder + Track Menu), sent along with full song projects and open verses.

## Communities (owner, 2026-11-29) — a Social tab after the current helper jobs
- A **Communities** tab in Social, next to Home, Explore and Notifications (desktop, phone and web).
- A community is a public or private space around an artist, a scene, a genre or a crew. It has:
  - a name, a picture, a banner and rules;
  - members, admins and moderators;
  - its own post timeline. Song posts, CDs and covers work there as in Social.
- **For you:** join, leave, request to join (private), invite people, pin posts, and a member list with roles. Moderators can remove posts and members.
- **Finding communities:** your communities first, then suggested ones (artists you follow, your genres) and search.
- **Admin panel:** list communities, members and reports, and take down a community or a post.

## Next installer bundle (owner, 2026-11-29: "adding calling") — needs a full installer build
- **Calls:** voice/video calls with screen sharing are built on branch `bh-calls` (3 commits on older history; the worker's CallBox already exists in main). Port the desktop and shell parts onto main. main.js/preload.js need media and display-capture permission for the app's own page.
- **Content Drawer pop-out window** (spec in docs/plan-drawer-folders.md) and **Now Playing widget and own window** (Advanced view).
- **Update dialog:** says "Alpha 0.2.<n>" (verLabel in main.js), plus the real 0.x version switch and the updater's reset.
- Build with Actions › Build Windows installer (never under 20 MB). Then publish the installer and the feed together.

## Gapless playback on phone and web (owner, 2026-11-29)
- The desktop app already plays gapless (since 1.3.0: preloadNext loads the next song into a second player). It's always on, with no setting.
- Phone and web (mobile.js) play from one <audio>, so there's a gap. Add a second player that preloads the next song and swaps at the end.
- Add a Settings switch on every client: "Gapless playback: no silence between tracks. Uses more data." On by default on desktop and Wi-Fi; the phone remembers its own choice.

## Vinyl: pull it apart layer by layer (owner, 2026-11-29)
- **Where:** the CD Player / viewer's 3D vinyl today shows the jacket with the record peeking out. Make every layer reachable.
- **The layers, outer to inner:** **Jacket**, then **Inner sleeve** (with its art front and back, as designed in the Creator), then **Record** (labels on side A and B).
- **Interaction:**
  - Click, or drag the next layer out of the one holding it, and it slides out with a spring.
  - Step back the same way, or with the arrow keys or a small "Layers" control: Jacket › Sleeve › Record.
  - Turn each layer over to see its back.
- Use the vinyl's real parts (inner sleeve, inner sleeve back) from the design; a blank sleeve when the design has none.
- On the phone and web 3D view too.
- **Instant CD / Vinyl switch (owner, 2026-11-29):** the viewer's CD | Vinyl switch (vw-fmt, vinSet) rebuilds the 3D model each time and lags. While the viewer or CD Player screen is open, keep both the CD case and the vinyl built, and switch by visibility. Free them when the screen closes. Do this in the same job as the vinyl layers above.
- **Vinyl parts with no back (owner, 2026-11-29; next update, same vinyl job):**
  - Some printed vinyl parts are a single one-sided plane, e.g. the inner sleeve. Seen from the side or behind, they vanish or flash white at the edges.
  - Give every such part a back. By default it shows the front texture mirrored. The Creator lets you place an image on the back of each part (a "Back" side per part, like the CD panels).
  - Also: the jacket's top and bottom edge strips are light beige and share a depth with the covers, so they flicker white. Inset them slightly and colour them dark or from the cover.

## Playlist import (owner, 2026-11-29): SoundCloud and YouTube playlists
- **SoundCloud:** import the playlist's title, artist, tracklist and artwork. For each track the artist marked as **free download** (downloadable), fetch the audio through SoundCloud's official download link. Tracks without it come in as titles only. This needs a registered SoundCloud API app (client id).
- **YouTube:** metadata only (title, artist, tracklist, thumbnail). No audio, because YouTube's terms don't allow downloading.
- Paste a YouTube playlist link in the Converter, and it makes a **project**: title, artist, tracklist in order, and cover. The cover comes from the video thumbnail at full size, or from a "Search for cover art" step during project setup.
- Audio comes from the user's own files: they drop them on the project and they match to the tracklist by title.
- The app does not download audio or video from YouTube, because that is against YouTube's terms. Publishing a project makes it a local album (keep it, share it, or post it); posting is subject to owners' copyright takedowns.

## The Stream (owner, 2026-11-29) — later update
- A SoundCloud-style stream of posted songs and albums. It **replaces Explore in Social** and can also be a menu page.
- Owners can request copyright and DMCA takedowns; admin panel tools are needed.
