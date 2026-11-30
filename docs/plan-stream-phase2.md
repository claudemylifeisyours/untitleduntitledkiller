# The Stream, phase 2: releases, versions and uploads (owner, 2026-11-30)

## Uploads
- Unlimited uploads to The Stream for everyone. No ads, anywhere.
- Lossless needs a paid plan: offering lossless (keeping the original WAV/FLAC in the cloud and streaming or selling it) needs a **Listener plan or higher** (`tierAtLeast(a, 'listener')` in src/cloud.js). Free accounts upload and stream a compressed copy only. The upload screen says so in one formal line, with an upgrade link.

## Releasing full projects
- An artist can release a whole project (album, EP, single) to The Stream and **set a price for copies** (or free).
- One formal reminder before release: songs released to The Stream stream royalty-free; the only compensation is from people buying copies.
- Buying a copy uses the existing Store and copies flow: numbered copies, digital album in the Library. The Compass cut follows CLAUDE.md (15% without a paid plan, 8% with one). Stripe's fee comes off the gross first.

## Replacing songs after release (free)
- The artist can replace any song in a released project at any time, free.
- Before confirming, one formal line: people who saved the release keep the original version. Their tracklist updates and plays the newest version first, unless they choose an older one.
- Every replacement is kept as a version of that song (never overwritten). Versions carry date and a short note.

## Versions for listeners (digital albums and saved songs)
- A song with several versions **shows normally**: one row, one title, no clutter.
- The song's ⋯ menu has **Change version**. It lists every version, oldest to newest, with date and note. Picking one makes it that listener's favoured version for that song. Listeners can switch between versions but can't add their own.
- Default playback is the newest version, unless the listener picked another.
- When a song gets a new version:
  - Everyone who owns or saved it gets an in-app notification on their next launch: "<song> by <artist> has a new version."
  - Their tracklist shows a small **New version available** tag on that song.
  - The tag clears when they play the song or switch versions.
- The original release form is always kept: a listener can go back to the version they first got.

## Where it shows
- Desktop (Library digital albums, CD Player tracklists, The Stream's Stream tab, album pages) and web/phone.
- Admin panel: see versions of a released song, take one down, and see who was notified.
- Worker tests for upload limits by plan, release with price, replacement and version history, notifications, and listener version choice.
