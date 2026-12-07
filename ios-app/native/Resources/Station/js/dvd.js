/* ============================================================
   KGB — dvd.js — THE KGB DVD CONTENT DATABASE.
   ✏️ EDIT THIS FILE to add discs + videos, then save + redeploy.
   js/theater.js reads window.KGB_DVD and builds the whole page.
   (Cleared 2026-09-15 — waiting on the real content.)

   ------------------------------------------------------------
   latest[]  — the LATEST VIDEOS tab. Paste YouTube links; the
               thumbnail + player are pulled from YouTube for you.

       { "title": "ARTIST — SONG (Official Video)",
         "youtube": "https://www.youtube.com/watch?v=XXXXXXXXXXX" }

   ------------------------------------------------------------
   discs[]   — THE DVD PLAYER. One entry = one disc. The album
               cover is the disc label; every disc is an era.

       {
         "id":      "unique-url-safe-id",
         "title":   "DISC NAME (shown on the DVD menu)",
         "artist":  "WHO",
         "era":     "2026"  (or "THE EARLY DAYS" — anything),
         "art":     "images/cover.jpg"   ← square front cover (the disc label)
         "back":    "images/back.jpg"    ← optional: back tray art, used as the
                                            DVD menu backdrop (front cover otherwise)
         "folder":  "cover"              ← folder in videos/ for mp4s
         "release": "TITLE IN js/data.js" ← optional: adds a STREAM
                                            THIS RELEASE item (Nextel phone)
         "buy":     { "product": "movie-lp", "label": "BUY THE DIGITAL LP", "price": 7.99 }
                    ← optional: links the disc to a store product (js/data.js):
                      a BUY row on the DVD menu + a buy button on the TV
         "jewel":   { "front": …, "back": …, "inside": …, "lidInside": …, "disc": …,
                      "spine": ["ARTIST", "Title"] }
                    ← optional: show this disc in the rack as a 3D JEWEL CASE
                      (drag to rotate, tap to open, FLIP to read the back).
                      front     = booklet cover (seen through the clear lid;
                                  the hinge strip beside it shows the tray
                                  card's spine, cropped from "inside")
                      back      = tray card outside (the tracklist)
                      inside    = tray card inside — under the CD
                      lidInside = the inside of the front cover, opposite
                                  the CD (the booklet's back page)
                      disc      = the CD face
                      spine     = [artist, title] printed along both spines
         "tracks": [ ... ]
       }

     tracks — each one is { "kind", "title", + ONE source }
       kind:  "video" | "track" | "bside" | "bts"
              (the menu groups them: VIDEOS · TRACKS · B-SIDES · BEHIND THE SCENES)

       A track with NO source yet (no spotify / youtube / file) still shows
       up on the menu — the TV says "preview not available yet" and points
       at the BUY link. Fill the Spotify link in when the album is up.

       ▶ MUSIC plays through SPOTIFY — paste the Spotify link:
         "spotify": "https://open.spotify.com/track/XXXXXXXXXXXXXXXXXXXXXX"
           (track, album or episode links all work; ?si=… is fine)
           The TV shows the album cover, track number, name, artist,
           disc + era, length and a live progress bar. Cover + name are
           pulled from Spotify automatically — your "title" is the
           fallback. Visitors hear the 30-second preview until they log
           in to Spotify inside the deck's AUDIO OUT strip.

       ▶ VIDEOS play in the tube — one of:
         "youtube": "https://www.youtube.com/watch?v=XXXXXXXXXXX"
         "file":    "name.mp4"          (inside videos/<folder>/)
         "src":     "https://…/name.mp4" (any full URL)

   ------------------------------------------------------------
   FULL EXAMPLE (copy, un-comment, fill in):

   "discs": [
     {
       "id": "bring-it-back",
       "title": "BRING IT BACK",
       "artist": "SXTEEN WAYS",
       "era": "2026",
       "art": "images/bringitback.png",
       "back": "images/bringitback-back.jpg",
       "folder": "bringitback",
       "release": "BRING IT BACK",
       "tracks": [
         { "kind": "video", "title": "BRING IT BACK (Official Video)",
           "youtube": "https://www.youtube.com/watch?v=NvrjXvlq9V4" },
         { "kind": "track", "title": "BRING IT BACK",
           "spotify": "https://open.spotify.com/track/47xMTvSDuJPKieXc4a96r8" },
         { "kind": "bside", "title": "FREESTYLE",
           "spotify": "https://open.spotify.com/track/…" },
         { "kind": "bts",   "title": "ON SET",
           "file": "on-set.mp4" }
       ]
     }
   ]

   TODO (cloud): when the team uploads content to a database later,
   replace this object with a fetch — theater.js only reads window.KGB_DVD.
   ============================================================ */
window.KGB_DVD = {

  /* ---------- LATEST VIDEOS (YouTube) ---------- */
  "latest": [
    { "title": "SXTEEN WAYS — KEEP GOIN DUMB (Official Music Video)",
      "youtube": "https://www.youtube.com/watch?v=nbGlgMEZDkM" }
  ],

  /* ---------- THE DISCS ---------- */
  "discs": [
    {
      "id": "movie",
      "title": "MOVIE",
      "artist": "SXTEEN WAYS",
      "era": "DIGITAL LP · 2026",
      "art": "images/movie-cover.jpg",
      "back": "images/movie-back.jpg",
      "folder": "movie",
      "buy": { "product": "movie-lp", "label": "FREE ALBUM — CLAIM IT", "price": 0 },
      "jewel": {
        "front":     "images/movie-cover.jpg",
        "back":      "images/movie-back.jpg",
        "inside":    "images/movie-inside.jpg",
        "lidInside": "images/movie-lid.jpg",     /* the sky / face inside-cover art */
        "disc":      "images/movie-disc.jpg",
        "spine":     ["SXTEEN WAYS", "Movie"]
      },
      /* ✏️ TODO: paste each track's Spotify link ("spotify": "…") once the
         album is live on Spotify — until then the TV shows "preview not
         available yet" + the BUY button for these. */
      "tracks": [
        { "kind": "track", "title": "MOVIE INTRO", "file": "01-movie-intro.mp3" },
        { "kind": "track", "title": "BRING IT BACK", "file": "02-bring-it-back.mp3" },
        { "kind": "track", "title": "THE REAL IS BACK", "file": "03-the-real-is-back.mp3" },
        { "kind": "track", "title": "DUMB SHIT", "file": "04-dumb-shit.mp3" },
        { "kind": "track", "title": "TMZ", "file": "05-tmz.mp3" },
        { "kind": "track", "title": "KEEP GOIN DUMB", "file": "06-keep-goin-dumb.mp3" },
        { "kind": "track", "title": "UGH", "file": "07-ugh.mp3" },
        { "kind": "track", "title": "BATTERIES", "file": "08-batteries.mp3" },
        { "kind": "track", "title": "LOVE ME NOW", "file": "09-love-me-now.mp3" },
        { "kind": "track", "title": "BILL PRINTER", "file": "10-bill-printer.mp3" },
        { "kind": "track", "title": "ONE MORE DAY", "file": "11-one-more-day.mp3" },
        { "kind": "track", "title": "MOVIE OUTRO", "file": "12-movie-outro.mp3" },
        { "kind": "track", "title": "TRACK ONE (INTRO TO YOUNG WADE)", "file": "13-track-one.mp3" }
      ]
    },

    /* ---------- THE DARK KNIGHT DEMO — a DIGITAL TOKEN ----------
       Not for sale, never downloads: it only exists on this player. It is
       EARNED on the WS2 console (games.html) — the Konami code, or a
       16 in Flappy Jesse — which grants the unlock key "tdk" (js/unlocks.js);
       until then this disc is not in the rack at all. Streams from
       videos/tdk/ (160k MP3s cut from the WAV masters, which stay outside
       the site in KGB-masters). */
    {
      "id": "tdk",
      "unlock": "tdk",
      "title": "THE DARK KNIGHT DEMO",
      "artist": "SXTEEN WAYS",
      "era": "DEMO · DIGITAL TOKEN",
      "art": "images/tdk-cover.jpg",
      "folder": "tdk",
      "tracks": [
        { "kind": "track", "title": "INTRO",          "file": "01-intro.mp3" },
        { "kind": "track", "title": "RIGHT NOW",      "file": "02-right-now.mp3" },
        { "kind": "track", "title": "OVER THE EDGE",  "file": "03-over-the-edge.mp3" },
        { "kind": "track", "title": "ALL WHITE",      "file": "04-all-white.mp3" },
        { "kind": "track", "title": "AIRIN IT OUT",   "file": "05-airin-it-out.mp3" },
        { "kind": "track", "title": "MOVIE FREAKS",   "file": "06-movie-freaks.mp3" },
        { "kind": "track", "title": "LIFE'S A BITCH", "file": "07-lifes-a-bitch.mp3" },
        { "kind": "track", "title": "ALL WHITE 2",    "file": "08-all-white-2.mp3" },
        { "kind": "track", "title": "MOVE EM AROUND", "file": "09-move-em-around.mp3" }
      ]
    }
  ]

};
