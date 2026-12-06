#!/bin/bash
# A stand-in for yt-dlp (COMPASS_YTDLP) in conv-ytlink.e2e.js: copies $FAKE_WAV to the -o folder, named after the link, and prints its path
# the way `--print after_move:filepath` does. A link with "fail" in it fails like a missing video; "preview-only" like a SoundCloud song with only a 30-second preview. Every call is logged to $FAKE_LOG.
out=""; url=""; args="$*"
while [ $# -gt 0 ]; do case "$1" in -o) out="$2"; shift;; -f|--js-runtimes|--print) shift;; -*) ;; *) url="$1";; esac; shift; done
echo "$args" >> "${FAKE_LOG:-/dev/null}"
case "$url" in *preview-only*) echo "ERROR: [soundcloud] 123: Requested format is not available. Use --list-formats for a list of available formats" >&2; exit 1;; esac
case "$url" in *fail*) echo "WARNING: [youtube] something" >&2; echo "ERROR: [youtube] abc123: Video unavailable" >&2; exit 1;; esac
name=$(echo "$url" | sed -E 's#^https?://##; s#[?&]#_#g; s#[^A-Za-z0-9_-]+#-#g' | tail -c 40)
f="$(dirname "$out")/Song $name.wav"; cp "$FAKE_WAV" "$f"; echo "$f"
