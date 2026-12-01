# The Stream, phase 2: releases, versions and uploads (owner, 2026-11-30)

The Stream's icon is a **waterfall** everywhere: sidebar, tabs, phone, badges.

## Listening
- The Stream is **free for everyone**: streaming, search, Feed, Communities and Messages. No ads.
- **Offline downloads** (saving a stream song or release to play without a connection) need a **Listener plan or higher**, and count against the person's storage limits: what their plan allows, and their local disk space. When either is full, the app says so in one formal line and offers to free space or upgrade. Paid copies bought in the Store are not limited by this; they download as they do today.

## Stream-only library items (not owned)
- Saving a Stream release to your library adds it as **stream only**. It is not owned.
- **Badge:** a stream-only project or album gets a **hollow grey verification seal with The Stream's waterfall icon inside it**: the same seal shape as the green verified one, outline only, plain grey, deliberately plain. Hover or tap shows "Only available in your library for streaming." plus a **Purchase to keep forever** button when the release is for sale (it opens the normal buy flow; free Store releases say "Claim to keep forever").
- **Owning:** you own a project only when you bought it, or claimed it free in the Store. Owned copies keep the green seal and numbered copy.
- **Revoking:** stream-only music can be revoked at any moment if the artist or Compass removes it. It disappears from the library and the Stream.
  - **Offline downloads stay on the device** they were downloaded to. They are not synced to the cloud or to other devices.
  - **Keeping a copy:** the option appears **only once a release has been removed or delisted**, never before. On the person's offline download it shows **Duplicate to Local albums**. That makes a local album, their own copy on that device. Before removal there is no keep option: stream-only stays stream-only.
  - When a release they downloaded is removed, one formal line explains it and offers Duplicate to Local albums.
  - **Storage:** stream-only projects use **none of the person's cloud space** while they're on the platform; they live on Compass's servers.
    - Once a release is removed or delisted, a copy the person duplicated to Local albums is **their own file**. It counts against their storage like any other project, and preserving it is up to them.
    - When a release they kept a copy of is delisted, say so in one formal line, with the storage it now uses.
- **Converting:** an artist can turn a streaming release into a **digital album** and give out copies.
  - When they do, everyone who has it saved as stream only gets their entry converted into an owned digital album copy, numbered like any other copy, with a notification.
  - The artist chooses this in one confirm step, which says how many copies it creates.

## Uploads
- Unlimited uploads to The Stream for everyone. No ads, anywhere.
- Lossless needs a paid plan: offering lossless (keeping the original WAV/FLAC in the cloud and streaming or selling it) needs a **Listener plan or higher** (`tierAtLeast(a, 'listener')` in src/cloud.js). Free accounts upload and stream a compressed copy only. The upload screen says so in one formal line, with an upgrade link.

## Releasing full projects
- An artist can release a whole project (album, EP, single) to The Stream and **set a price for copies** (or free).
- One formal reminder before release: songs released to The Stream stream royalty-free; the only compensation is from people buying copies.
- Buying a copy uses the existing Store and copies flow: numbered copies, digital album in the Library. The Compass cut follows CLAUDE.md (15% without a paid plan, 8% with one). Stripe's fee comes off the gross first.

## One upload, Store and Stream (owner, 2026-11-30)
- One upload screen releases a project to the Store (copies for sale) and The Stream (free streaming) at the same time, or to either one. Same files, same versions, one release page.
- Stream music can be featured on the artist profile exactly like Store music.

## Video (owner, 2026-11-30)
- A video player in the app (music videos, visualizers, clips). Videos can be posted to The Stream's Feed and play inline in the post. Video files are managed in the Content Drawer and saved to the cloud like other drawer items.
- Adobe project files (PSD, AI, PRPROJ, AEP) are stored with the project and in the cloud.

## Replacing songs after release (free)
- The artist can replace any song in a released project at any time, free.
- Who keeps older versions (owner, later the same day):
  - **Paid copies:** buyers always keep every version they had. They paid for their copy and own it. Their tracklist plays the newest version first, unless they choose an older one.
  - **Free releases saved to someone's library:** keeping older versions is **the author's choice**. A setting on the release and on each replacement ("Listeners can keep older versions", on or off). When it's off, free listeners get the new version and the old one is gone from their library. When it's on, it works like a paid copy.
  - Before confirming a replacement, the author sees one formal line that says which applies.
- Every replacement is kept as a version of that song (never overwritten). Versions carry date and a short note.

## Versions for listeners (digital albums and saved songs)
- A song with several versions **shows normally**: one row, one title, no clutter.
- The song's ⋯ menu has **Change version**. It lists every version, oldest to newest, with date and note. Picking one makes it that listener's favoured version for that song. Listeners can switch between versions but can't add their own.
- Default playback is the newest version, unless the listener picked another.
- When a song gets a new version:
  - Everyone who owns or saved it gets an in-app notification on their next launch: "<song> by <artist> has a new version."
  - Their tracklist shows a small **New version available** tag on that song.
  - The tag clears when they play the song or switch versions.
- Paid copies always keep the original release form; free saves keep it only when the author allows older versions.

## Where it shows
- Desktop (Library digital albums, CD Player tracklists, The Stream's Stream tab, album pages) and web/phone.
- Admin panel: see versions of a released song, take one down, and see who was notified.
- Worker tests for upload limits by plan, release with price, replacement and version history, notifications, and listener version choice.

## Next big update: ground The Stream in Compass (owner, 2026-11-30)
The owner's verdict on the first Stream: "the ux/ui of stream just looks like an AI slop version of twitter. lets ground it back into compass." Redesign it in the next big update, built from Compass's own design language rather than a social-network template:
- **Music and physical media first:**
  - Posts and songs read like objects from the app: CD and vinyl cases, disc art, spines and tracklists, the CD Player's look and motion, the Content Drawer's tiles.
  - No generic timeline of text rows.
- **The app's own chrome:** chrome 3D buttons, the silver main button, Movie theme panels, Arial and the app's icons. It follows the person's theme like the rest of the app (Liquid Glass or Plain).
- **Calm and structured:** fewer boxes and pills, clear hierarchy, generous covers, and one place for each action.
- **Communities, Messages and profiles** use the same language; profiles look like an artist's shelf.
- Start with a few mock-ups, and get the owner's sign-off before building.

## Add to library by link (owner, 2026-11-30)
- Goes in the Library's existing **Convert** window (the Convert button next to Add music): paste an Untitled project link or a SoundCloud playlist/album link; choose Album or Project; it lands in the Library with cover, titles and order.
- Untitled: only links whose owner turned on downloads and turned off "require accounts". Otherwise say so in one formal line and import nothing.
- SoundCloud: only tracks the artist made free to download. Others are skipped, and the app lists them.
- Built (bh-linkadd): the Convert window has "Add to Library by link" with Album (a Local album) or Project. The worker reads the link (`/v1/untitled/peek` now says downloads and accounts and offers files only when downloads are on and no account is needed; `/v1/soundcloud/peek`) and streams each file (`/v1/untitled/audio/<ticket>`, `/v1/soundcloud/file/<ticket>`); the page adds the songs and cover like any added audio. Worker tests: `test/linkadd.mjs`; app tests: `desktop/test/link-add.e2e.js`.
- SoundCloud: the worker finds SoundCloud's public web client id on soundcloud.com by itself (`SOUNDCLOUD_CLIENT_ID` overrides it) and reads any public playlist. SoundCloud's downloads need a SoundCloud sign-in, so without more the app sends the person to SoundCloud to download the free songs and has them choose the files. With a registered SoundCloud app (`SOUNDCLOUD_CLIENT_ID` and `SOUNDCLOUD_CLIENT_SECRET`), the worker fetches the official downloads itself.
- Untitled: the desktop's own Untitled window (untitled-win.js) reads titles and the cover only, never the download settings or file addresses, so the import goes through the worker. untitled.stream answers servers with Cloudflare's browser check, so on the live site this works only if Untitled lets the worker through; making the window report the download settings and fetch the files in the person's own session needs a shell change (installer).
