# Batch mode: off

The owner turned batch mode off on 2026-11-25 ("batchmode off"). Every change ships as soon as it is done (push + Windows build), one version per release.

Last release: 2.0.12 (2.0.13 is on the testing branch) (plain version numbers everywhere). Bug tracker online: https://claude.ai/artifact/VL6gMpzvNqRXFckRY3D1fF (republish docs/bug-tracker.html after docs/tracker/build.py).

## Pending (Dec 8, owner via Gizmo) — for next Windows build
- Instrumental→song link tag, all platforms. In the Instrumentals drawer, an instrumental linked to a song (track.instOf) shows a tag with the song's title. Tapping the tag scrolls the tracklist to that song and HIGHLIGHTS it (scroll+highlight, not play); the row plays from there, and playing clears the highlight. Highlight also clears on a tap on the row / navigating away; no timeout.
  - Desktop/web TODAY: the inline `(Song Name)` tag exists (instTitle, ~8309) but tap PLAYS (inst-play). The scroll+highlight is only the Track Menu's "Go to" (inst-go, ~8384). CHANGE: wire the tag tap to go-to/scroll+highlight; keep play as a separate action.
  - Reverse tag on the song's row already exists as an accent "Instrumental" pill (plays the instrumental). Owner may want the instrumental's title on it ("Instrumental: glue 124") — confirm.
  - Off-tracklist linked song (another project / Undesignated / Alternates): proposed rule — tag always shows; scroll+highlight if in this tracklist, else fall back to play. Confirm with owner.
  - No server change (linkInst/unlinkInst + instOf sync already exist). iOS building the new behavior now (Gizmo).

- Drag a song out of the tracklist as an object, all platforms (Dec 8, owner via Gizmo). Inside the tracklist it reorders as now; pulled off the tracklist it becomes a floating object that can be dropped on a project drawer (Demos/Undesignated/Instrumentals/Alternates) to designate it there, or carried out of the page onto another project (Library grid or sidebar) to move it.
  - Desktop/web TODAY: song→sidebar-project drop exists (copy-on-write add, data-drop ~7986); file→drawer-pill filing exists. MISSING: row pulled off the tracklist as a free-floating object, and row→drawer-pill designate. Build these (iOS's popdesk 'move'/float is the model; desktop uses native drag).
  - Ops: drawer drops = moveToCuts / moveToInst / moveToAlt (+ Demos = moveToCuts + status demo). Cross-project MOVE = addTrack(target) + removeTrack(source), land in target's tracklist end; links/comments carry on the track (verify comments scope). No single move op.
  - cleanOp move-ops fix is DEPLOYED (worker 628ee06e): moveToAlt etc. no longer reject the batch.
  - Drop target must be editable (owner or Contribute); read-only/collab-view rejected. Drop on own project / drawer already-in = no-op.
  - Open Qs for owner: cross-project move land in tracklist (current desktop) or Undesignated? Reverse instrumental tag show title ("Instrumental: glue 124") or stay generic "Instrumental"? Off-tracklist linked song tag: play fallback or jump to where it lives?

- Track menu changes, all platforms (Dec 8, owner screenshots). (1) Remove "Add to queue"; keep "Play next". (2) Remove the separate "Replace audio" button (next to "Make it a project"); keep "Make it a project" and "Fewer options". (3) Rename "Versions" → "Versions / Replace Track"; inside it, an upload action makes the new file the current playing version and pushes the old one into the versions list with the earlier versions (2 → 3, newest active, nothing deleted). iOS: Gizmo building. Desktop/web: build to match.
