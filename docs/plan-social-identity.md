# Plan: give the social feed its own identity (bh-social-identity)

Owner, 2026-11-28: "it looks TOOOOOO much like X. the whole social thing. bring it
its own identity with similar functions but review what functions can get cut and
cut them. also theres a lot of dead buttons, fix that."

The social app is **Compass** (the company's social side; the app is Compass Music
Player). A later step turns it into its own app ("Twitter for music"). This branch is
the first identity pass: keep the functions, drop the gratuitous X copying, make
**music the centre of gravity**, and clear out anything that looks dead.

A lot of the X-copying was already undone on `bh-feed-earth` (merged, 2.0.121): the
right-rail "Relevant people" / "What's happening" / trends widget and X's sidebar are
**gone**, the section switch (Home / Explore / Notifications) is Compass's own
segmented control, and the feed uses the full width. This branch finishes the job on
what's left: the tab names, the Explore page, the post-action glyphs and the X
vocabulary.

## The new identity (direction)

- **A musicians' community, not a microblog.** A post that carries a song or a release
  is the hero of the feed; plain text posts still work, but they are not the main event.
- **Compass's own look, Movie theme tokens throughout.** The post-action buttons use the
  app's `ico(...)` set and the accent colour, not X's exact glyphs or pills.
- **Music-native wording** that stays plain and intuitive (the owner is dyslexic):
  share, boost, save — not post, repost, bookmark.
- **Explore leads with music** (most-played songs first), then the people and tags.

## Renames (noted for the owner)

| Was (X wording) | Now (Compass) | Why | Internal name kept |
|---|---|---|---|
| **Post** (compose button) | **Share** | Matches the composer's own prompt ("Share a song, an album, a moment"); de-X's the main button. | `data-act="soc-post"`, `/v1/posts` |
| Post all (thread) | **Share all** | same | — |
| Posting… | **Sharing…** | same | — |
| **Repost** / reposted | **Boost** / boosted | "repost" is the clearest X tell. "Boost" is short, plain and music-native (boost a track). | `data-act` `soc-repost`/`soc-rpmenu`, `/v1/posts/:id/repost`, `p.reposted` |
| **Bookmark** / Bookmarks | **Save** / **Saved** | "Saved" reads cleaner and is universal; the ribbon glyph was X-identical. | `data-k="bookmarks"`, `/v1/me/bookmarks`, `p.bookmarked` |
| **For you** (feed tab) | **Mix** | "For you" + "Following" is X's exact tab pair. "Mix" = your personalised blend (Spotify-style), still one plain word. | `data-k="foryou"` |
| Following (feed tab) | Following | Kept — universal and clear; only the pairing with "For you" was the tell. | — |
| **Who to follow** (Explore) | **Artists to follow** | music-community framing | — |
| Quote | Quote | Kept — generic (forums use it), not an X signature. | — |

Design intent for the owner to sign off on later: the wording change is skin-deep —
every data-act, API route and DB column keeps its old name, so nothing downstream moves.

## Icons (away from X's exact glyphs)

The post-action row was reply, like, **repost (X's two-bent-arrow loop)**,
**views (X's bar chart)**, **bookmark (X's ribbon)**. New row:

- Reply — speech bubble (kept; universal, not an X signature).
- Like — heart (kept; universal).
- **Boost** — a new `boost` megaphone glyph (amplify / put a track on blast). Replaces X's loop.
- **Views** — the app's existing `eye` glyph instead of X's bar chart. Kept as a quiet
  muted stat (it already renders with no button chrome), not a dead-looking pill.
- **Save** — a new rounded `savedpost` bookmark, visibly different from X's sharp ribbon.

Same three swaps on web/phone (`MI.rp`, `MI.vw`, `MI.bm`).

## Music as the hero

- Posts that carry a song get a `.po.sng` accent (a soft accent-coloured left edge + tint)
  so a song reads as the hero of the card at a glance, in every theme, light and dark.
- Explore is reordered to lead with **Most played songs this week**, then Artists to
  follow, then Trending, then Latest posts.

---

## Full audit of the social surface

Legend: **(a)** pure X mimicry to drop · **(b)** redundant/merge · **(c)** keep, restyle ·
**(d)** keep as-is.

| Surface / feature | Verdict | Action this branch |
|---|---|---|
| X right-rail: "Relevant people" | (a) | Already removed on bh-feed-earth. Confirmed gone. |
| X right-rail: "What's happening" / trends widget | (a) | Already removed on bh-feed-earth. Confirmed gone. |
| X-style right sidebar nav | (a) | Already removed on bh-feed-earth (now a Compass segmented switch). |
| Feed tabs "For you" / "Following" | (c) | Rename "For you" → "Mix"; keep Following. |
| "Following" sub-filter Everyone / Friends | (d) | Keep. |
| Section switch Home / Explore / Notifications | (d) | Keep (already Compass-style). |
| Post composer (text, up to 4 pics, release, song, poll, thread) | (c)/(d) | Keep; rename the button to "Share". |
| Post-action: reply | (d) | Keep. |
| Post-action: like (heart) | (d) | Keep. |
| Post-action: repost (X loop glyph) | (c) | Restyle → **Boost** (megaphone), rename. |
| Post-action: quote | (d) | Keep (generic wording). |
| Post-action: views (X bar-chart) | (a) | **CUT** — removed from every post (owner's call). |
| Post-action: bookmark (X ribbon) | (c) | Restyle → **Save** (rounded), rename. |
| Explore: Trending (#hashtags, "last 24 hours") | (a) | **CUT** — removed (owner's call). |
| Explore: Who to follow | (c) | Rename → **Artists to follow**. |
| Explore: Most played songs this week | (d) | Keep; promote to the top (music-first). |
| Explore / empty-feed search box | (d) | Keep. |
| Notifications | (d) | Keep (rename "reposted"→"boosted" in text). |
| Saved (bookmarks) screen | (c) | Keep; rename to "Saved". |
| Search (people / posts, @handle, hashtags) | (d) | Keep. |
| Profiles (header, tabs, follow/friends, Likes tab) | (d) | Keep. |
| Polls in posts | (a) | **CUT** — composer button, builder and feed rendering removed (owner's call). |
| Link cards, threads, pinned post, edit, drafts | (d) | Keep. |
| #hashtags | (a) | **CUT** — no longer linkified or tracked in the client; plain text with `#` is fine. |
| @mentions | (d) | Keep. |
| Quote posts | (d) | Keep (owner wants them). |
| Messages (DMs, groups, channels, song/file sends) | (d) | Keep — owner wants it. |
| Founder (red) / verified (green) badges | (d) | Keep — owner wants it. |
| Song posts + original/compressed download choice | (d) | Keep — owner wants it. |
| Source tags on received audio | (d) | Keep — owner wants it. |
| Communities | (future) | Not built; nothing here blocks it. |

### CUT (done in this branch)

First pass (identity): the X character was removed by **restyle + rename** — icons,
tab name, Explore order, vocabulary — with every function, route and DB column intact.

Second pass (owner reviewed and chose these cuts, 2026-11-28): three features removed
from the feed on **both** desktop and web/phone. Server columns/endpoints are left in
place (stored data and other callers unaffected); the client simply stops creating and
showing them.

1. **Per-post view counts — CUT.** The "eye"/views stat is gone from every post
   (feed, post view, song posts), desktop and web. No view number shows anywhere. The
   action row is now reply · like · boost · save (save still right-aligned, no gap).
   The server still records views (worker tests for it pass); nothing is shown.
2. **Trending #hashtags — CUT.** Hashtags are no longer a feature: `#tags` are not
   linkified (plain text with a `#` is fine, just not a button), there is no Trending
   section on Explore, and nothing is hashtag-tracked in the client. Explore stays
   music-first: most-played songs, artists to follow, latest posts. (Server-side
   hashtag extraction in `feed2.js` is untouched.)
3. **Polls — CUT.** The poll button is gone from the composer, the poll builder no
   longer renders, and polls are not rendered in the feed. You can't attach a poll to a
   post. (The poll endpoint/column stay for stored data; the client never creates or
   shows one.) Quote posts are **kept** (owner wants them).

### Kept / still open

- **Quote posts — KEPT** (owner wants them).
- **Public reply/like/boost counts on every card** — not changed. The "everything is a
  number" feel could be softened later (hide zero counts, or show counts only to the
  author). Not done; flag if you want it.

---

## Dead buttons

Method (as asked): cross-referenced every `data-act` value against every handler
`case`/`===` across both files, plus the non-`data-act` interactive attributes
(`data-hold`, `data-slide`, `data-spin`, `data-ptab`, …) and, on web/phone, the
`data-m*` delegated handlers and `id`-wired `on(id,'onclick',…)` buttons. Scripts:
`scratchpad/deadbtn.mjs`, `deadsoc.mjs`, `deadmob.mjs`.

Findings:

- **Desktop `index.html`:** 1014 distinct `data-act` values in use, 1938 handler cases.
  **0 orphaned** — every rendered control resolves to a handler. The 79 `soc-`/`sb-`/`mf-`
  acts all resolve. Dynamic `data-act="${…}"` values all evaluate to handled acts.
  No inline `onclick`, no `href="#"`. The two intentional no-ops (`pfx-noop` on a
  non-owner profile photo, `noop`) are deliberate click-swallowers, not dead buttons.
- **Web/phone `mobile.js`:** the two automated candidates were false positives —
  the `aed…` artist-editor buttons are wired through the `on(id,'onclick',fn)` helper
  (my id scan didn't model that helper), and `data-fout` is handled by its `.fout`
  class in the drag-drop code.
- **Vestigial attribute fixed:** `data-fout="<id>"` on web carried a value nothing ever
  read (the drag code recovers the folder from drag state, not the attribute). Removed
  the dead value; the control still works via its class. (Not a user-visible dead button,
  just dead markup.)

Conclusion: the dead buttons the owner hit were almost certainly the X-sidebar remnants
that **bh-feed-earth already removed**; the current build has no orphaned handlers. The
one thing that *looked* dead — the views count sitting among the action buttons — is kept
as a clearly-muted stat (eye glyph, no button chrome) so it no longer reads as a broken
button. If the owner can point at a specific button that does nothing, it isn't an
orphaned handler and I'll chase it directly.

---

## Verify

- Desktop page rebuilt (`cd desktop && node make-page.js`).
- `mobile.js` syntax-checked (scratchpad `check.mjs`).
- Worker `npm test` (token-server).
- `social` desktop e2e (expectations updated for the renames: Mix tab, Share all,
  Saved title, "boosted" context and notification).
- Before/after screenshots at 1500×900 dark and light (desktop) and phone + wide (web).
