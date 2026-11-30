# Compass Charts (draft, 2026-11-30)

Compass's own charts, inside the app. Separate from the Billboard sales reporting in `src/charts.js` and `docs/plan-charts.md`; the two share the tracking week and the sales records, nothing else.

## Two families, one shape
- **Streaming charts** and **Sales charts** are built the same way and show the same fields. Only the number swaps: streams on one, sales on the other.
- Tracks are not sold on Compass today, so:

| Chart | Streaming | Sales |
|---|---|---|
| Top Albums | yes (the album's song streams added up) | yes (copies sold) |
| Top Songs | yes | not yet: needs track sales (placeholder) |
| Genre: Albums | yes, one chart per genre | yes, one per genre |
| Genre: Songs | yes, one per genre | not yet |

## Fields on every row (both families)
- Rank, last week's rank, and the movement arrow (up, down, new, re-entry).
- Peak position, and weeks on the chart.
- Cover, title, artist (verified seal), and genre.
- **The number:** streams or sales for the week, plus the change from last week in %.
- Tags: **New**, **Re-entry**, **Biggest gainer**, **Hot shot debut** (the highest new entry).

## Genres (counted)
- Every release gets a **primary genre** from a fixed list, and optionally a secondary one. The artist sets them in the artists site and in the Publish window; an admin can correct them. This is the first place releases carry a genre.
- **Only the primary genre counts.** A release appears on its primary genre's chart. The secondary genre is shown, but doesn't put it on a second chart, so nothing is counted twice.
- Starting list (admin-editable): Hip-Hop/Rap, R&B, Pop, Rock, Alternative, Electronic, Dance, Country, Latin, Jazz, Gospel, Soundtrack, Other.
- A genre chart only shows once it has at least 10 entries that week.

## The week
- Friday 00:00 to Thursday 23:59 Eastern, the same week the Billboard reporting uses (`weekOf` in src/charts.js).
- The charts are published every Friday morning as a frozen snapshot.
- A live **This week so far** view updates during the week. It is marked as not final.

## What counts
- **A stream:**
  - 30 seconds or more of one song, by a signed-in listener, from Compass's own players (desktop, web, phone, The Stream, the Store and the CD Player).
  - At most **10 streams per listener per song per day** count.
  - The artist's own plays, and plays by their collaborators on that release, never count.
  - Offline plays count when the device next comes online, with the play's own time, up to 7 days late.
  - Album streams = the sum of its songs' counted streams that week.
- **A sale:**
  - A paid copy of an album from the Store, at the price paid, $1 or more. Free claims, card codes and admin grants are not sales.
  - One counted sale per account per release.
  - Refunds and chargebacks remove the sale, even from a later week's figures for that week.
- **Stream-only releases** (not sold) appear on streaming charts only. Paid releases appear on both.

## Keeping it honest
- Hashed device and IP fingerprints. Sudden spikes from new accounts are flagged, not counted, until an admin clears them.
- The admin panel's Charts page can:
  - see the counting for any item;
  - void streams or sales (with a reason, audited);
  - hold an item off a week's chart;
  - re-run a week before it's frozen;
  - edit the genre list.

## Where it shows
- **The Stream › Stream tab:** a Charts row (Top Songs, Top Albums) with a Streaming | Sales switch on the Albums chart, and a genre picker.
- **Store:** Top Selling albums (the sales chart) and genre shelves.
- **Artist profile:** the release's peak, and "N weeks on the chart". Chart history on the release page.
- **Notifications:** "Your album entered the Compass Top Albums at #12" to the artist.
- **Desktop, web and phone:** the same.

## Data (one migration)
- `chart_plays (day, song, release, uid_hash, n)`: per-day counted plays. Raw play events are not kept, only the daily counts after the per-listener cap.
- `release_genres (release, primary, secondary)`.
- `chart_weeks (week, family, kind, genre, frozen_at)` and `chart_rows (week, family, kind, genre, rank, item, value, last, peak, weeks, tags)`: the frozen weekly charts. Peak and weeks are read from earlier rows.
- Sales come from the existing sales records (src/charts.js), so the sales chart and the Billboard report always agree on the copies sold.

## Decided (owner, 2026-11-30)
1. Every counted stream is equal. Paid streams are not weighted, because Compass doesn't pay per stream yet. Revisit if per-stream payouts start.
2. Top Songs counts every song wherever it was played, inside albums included.
3. The backend tracks everything from day one: weekly charts, year-end and all-time totals are all kept, with daily counts and frozen weekly rows that are never deleted. The app shows weekly charts first; year-end and all-time views can be switched on later without losing history.
