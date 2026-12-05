
## CD Player disc screen controls (owner, 2026-11-26): overhaul later
The disc screen under the case (song title, "0:01 – 2:24", the Open case / Disc / Flip / Reset / Songs pill row, the progress bar and the prev / play / next keys) — the owner does not like how it looks and works now. Redesign it in a later update (not now). The owner's main complaint is the progress bar (the thin grey bar with the black square handle and 0:01 / 2:24 under it). Screenshot was the CD Player with "SMM" playing.
Progress bar and keys: done in bh-playerbar (2026-11-26). The disc screen now uses the shared compact controls (shuffle · previous · round play · next · repeat) with the thin timeline under them (0:22 ━━━━──── 2:03, a small thumb only on hover or while dragging). Still open for the later overhaul: the song title and "0:01 – 2:24" caption and the Open case / Disc / Flip / Reset / Songs pill row.

## The box canvas behind the CD case (owner, 2026-12-02): remove later
The large dark rounded panel ("box canvas") that frames the 3D CD case when a single disc is shown (screenshot: Sxteen Ways "Big Hater" case centred in a big gunmetal rounded box). The owner wants that box gone so the case sits on the page itself. Not now; do it in a later pass on every platform where the disc view has that frame.

## Owner requests queued behind the stability pass (owner, 2026-12-02)
1. **Tracklist organizer**: an "Organize tracklist" item in every album and project menu (local albums, projects, and verified Store albums, whose own view can be customised the same way). It opens a window to reorder, group into discs, hide and rename songs easily, and saves presets that can be applied again.
2. **Upload zip / files: "Remove from this computer, keep in the cloud"**: when adding tracks, an option to upload them to the cloud and delete the local copy. Members only (CLAUDE.md: no storage optimization on free accounts).
3. **Links from YouTube and SoundCloud** (owner confirmed, open, not disguised): the desktop app downloads the audio from a pasted link with its built-in tool (one video or song at a time with the current installer; whole playlists need the next installer). Web and phone send the link to the person's own computer ("Download on my computer"); the Compass server never downloads from those sites. Admin kill switch. The owner pointed at musicfetcher.com's SoundCloud playlist downloader as the model for playlists. Work was started on branch fx-ytlink and stopped at the usage limit; nothing was written yet.
4. **Phone: "only on this phone" notice and cloud backup when storage runs out** (owner, 2026-12-02; for release, plan only, no code yet).
   - **The notice.** Whenever someone adds a project on the phone, a small banner says it is kept only on this phone. With a plan they can sync it to the cloud and download it on any device. It has a "Don't show again" choice, saved to the account so it stays hidden on every device. It never shows to people who already have a plan.
   - **Local storage, no cap.** The app doesn't set its own limit: it uses all the space the phone's browser gives it. It asks for persistent storage (`navigator.storage.persist()`) so the browser doesn't clear it. The notice must be honest: Safari can clear a website's files after weeks of no use unless the app is added to the Home Screen, so the banner suggests Add to Home Screen on iPhone.
   - **When the phone is full.** The app watches the free space the browser reports (`navigator.storage.estimate()`) and a failed save (`QuotaExceededError`). Then it opens "Your phone is out of space": get a plan, back up everything to the cloud, and remove the phone copies to free space.
   - **Backup and remove (paid plans only).** This uses the same engine as Settings › "Free up this computer" (task 75) and the Import option (item 2):
     1. Upload each file.
     2. Check its sha256 against the server copy.
     3. Only then remove the phone copy.
     Projects stay in the list with a cloud mark and download again when opened. Nothing is ever removed without the person confirming it, and nothing is removed before the cloud copy is verified (rule: never auto-delete user projects).
   - **Free plan.** No automatic space saving (CLAUDE.md rule). A full phone only shows the prompt, and people can still delete their own files themselves.
   - **Open questions for the owner:**
     - What happens to cloud-only files if the plan ends: a grace period to download them, or read-only?
     - If the backup is bigger than the plan's storage: offer the bigger plan, or let them pick which projects to back up?

- See docs/requests-2026-12-05.md for the Dec 5 request list (68 items + Collaboration & Friends spec).
