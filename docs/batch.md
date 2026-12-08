# Batch mode: off

The owner turned batch mode off on 2026-11-25 ("batchmode off"). Every change ships as soon as it is done (push + Windows build), one version per release.

Last release: 2.0.12 (2.0.13 is on the testing branch) (plain version numbers everywhere). Bug tracker online: https://claude.ai/artifact/VL6gMpzvNqRXFckRY3D1fF (republish docs/bug-tracker.html after docs/tracker/build.py).

## Pending (Dec 8, owner via Gizmo) — for next Windows build
- Instrumental→song link tag, all platforms. In the Instrumentals drawer, an instrumental linked to a song (track.instOf) shows a tag with the song's title. Tapping the tag scrolls the tracklist to that song and HIGHLIGHTS it (scroll+highlight, not play); the row plays from there, and playing clears the highlight. Highlight also clears on a tap on the row / navigating away; no timeout.
  - Desktop/web TODAY: the inline `(Song Name)` tag exists (instTitle, ~8309) but tap PLAYS (inst-play). The scroll+highlight is only the Track Menu's "Go to" (inst-go, ~8384). CHANGE: wire the tag tap to go-to/scroll+highlight; keep play as a separate action.
  - Reverse tag on the song's row already exists as an accent "Instrumental" pill (plays the instrumental). Owner may want the instrumental's title on it ("Instrumental: glue 124") — confirm.
  - Off-tracklist linked song (another project / Undesignated / Alternates): proposed rule — tag always shows; scroll+highlight if in this tracklist, else fall back to play. Confirm with owner.
  - No server change (linkInst/unlinkInst + instOf sync already exist). iOS building the new behavior now (Gizmo).
