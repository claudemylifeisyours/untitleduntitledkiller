# Server log

Every worker deploy (backend/token-server, which also serves web and phone web) goes here, newest first.
Deploys before 2026-12-07 are not listed: see git history and the wrangler dashboard.

## Waiting to go up

| Branch | Commit | What | Migrations | Blocked on |
|---|---|---|---|---|
| deck-ops | (branch head) | Folder deck ops: `setDeck`, `newDeckFolder`, `renameDeckFolder`, `deleteDeckFolder`, `moveToDeckFolder` in the edit log (Demos and Videos locked); `c.deckOf`; web/phone show the deck in `c.deck.f` order with Demos and Videos (docs/ports.md › Deck) | none | full regression + owner OK; the desktop part ships with its Alexis build |
| fx-pricing | 0c069d4 | New plans (Listener 100 GB, Artist 250 GB, Producer 500 GB, Collective 1 TB/5 seats, Label 3 TB/15 seats), cuts by tier, admin panel labels. Existing accounts keep what they have. | none | full regression + owner OK |
| fx-dawlaunch | (branch head) | Launcher works with sync off (server part) | none | full regression + owner OK |
| fx-msgsong | d82e5af | Web Messages: own songs go whole with their share card (no address shown); bought Store songs go as a 30 s preview with the Store link; Play the whole song for owners | none | full regression + owner OK (desktop part ships in Alexis 0.2) |
| fx-addas | 773f0d8 | Add to library: `as: 'album'|'project'` picks where a copied album/project lands (iOS sends it) | none | full regression + owner OK |
| fx-nomovie | (branch head) | Movie theme cut: profiles, shares and the release theme no longer take 'dk'; a saved or incoming 'dk'/'movie' skin reads as Crystal; web/phone default theme is Crystal; admin release theme list drops Movie | none | full regression + owner OK |
| fx-albfold | (branch head, includes fx-addas) | Album folders: folder links can be album folders (`album: true`, Store albums as `rel` groups shown as Store links); `POST /v1/shares/:id/add {mode:'folder'}` copies every local album into a folder of the same name; `GET /v1/shares/:id/add` returns `folder`; edit-log `newFolder` keeps `mine`; share page and web app: Get a copy of an album folder, Add to Albums / Add to Projects; web shows album folders under Albums. Tests: test/albfold.mjs | none | full regression + owner OK (desktop part ships in Alexis 0.2) |

## Deployed

| Date | Branch | Commit | What | Migrations | Version ID |
|---|---|---|---|---|---|
| waiting | fx-altops | worker accepts moveToAlt, moveFromAlt, linkAlt, unlinkAlt (phone and web sent them; the whole batch was refused) | no migration |
