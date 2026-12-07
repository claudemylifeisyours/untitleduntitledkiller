# Store, tokens and releasing: decisions so far

Status: partly built (2026-12-07): tokens, editions and serials, the events log, claims and codes, and Stripe Checkout (off until its keys are set) are in the worker. Transfers, loans, account deletion and sale payouts are not built.

## Decided

### Tokens (digital albums)
- Digital albums are tokens: permanent proof of ownership of an album. The audio can be copied; the token can't.
- The token ledger lives on a server only Compass can write to. Proposed: Cloudflare Worker + D1 database. Album files go in Cloudflare R2. Not chosen yet; this is part of the research.
- No blockchain for now. The server signs each token like a certificate, and the app checks the signature for the verified seal. It can be anchored to a public chain later if ever wanted.
- Proposed tables: `releases`, `tokens`, `events` (append-only history), `codes` (QR and wholesale, stored as hashes, each works once), `loans`, `listings`.

### Who can release, and approval
- **Music Store submissions (selling)** need approval before they go live.
- **AI copyright scanner** checks every submission, like DistroKid's:
  - artist names: no releasing as, or impersonating, an artist who isn't you;
  - the music itself: no uploading other people's songs (audio fingerprint matching).
- **Label plan:** a label on the label plan can get verified by Compass. Verified labels release freely for the specific artists they're verified for, without waiting for approval.
- **Streaming platform:** anyone can upload with no approval. The copyright scanner still checks every upload.
- **Takedowns:** labels can issue takedowns of music on the streaming platform.
- **Upload checks:** the "I own the rights" confirmation **plus** automatic matching against known music.

### Awards (QR cards, free Store albums)
- Today a QR scan (or Get on the free Store album) makes a local placeholder album. On a computer without the real songs and cover, it is only a name (the second "Movie").
- With the token system, the server API mints the token and puts the digital files into the person's account. The album then downloads with its real songs and cover, and the placeholder goes away.

## Server (decided 2026-11-22)
- Sign-in stays on Firebase. The ledger, files and payment hooks run on Cloudflare: Workers (server code), D1 (ledger), R2 (album files and cloud storage). The owner's Cloudflare account is set up.
- Payments: Stripe Checkout for purchases, Stripe Billing for subscriptions, Stripe Connect (Express) for paying artists and sellers, under Keep Getting Bigger's Stripe account.
- Build order: tokens without money (free Store albums, QR codes, downloads) first, then Store payments and payouts, then subscriptions and cloud storage. Approvals, the copyright scanner, the Marketplace and sharing come after.

## Still open
- Which fingerprint service the scanner uses for music matching, and how it checks artist names.
- The approval queue: who reviews, and the tools they use.
- Label verification steps and the takedown process (notice, counter-notice, appeal).
- Fees, already set: Store 15% (8% for cloud subscribers); Marketplace 25% (3% for subscribers); permanent storage $25 per TB.

## Themes on releases and shared projects (owner's direction, 2026-11-22)
- A project's theme (theme, background, fonts and colors, frosted panels) is saved with the project and travels with it: publishing to a digital album, deluxe, new version, duplicate, exports and imports. Built.
- Looks can be saved as presets (Theme & background › Presets) and applied to other projects, then changed. Built.
- Only an owner can change a theme. A streaming version of a project shows the artist's theme and can't be changed. The app checks this with `canTheme()`; streaming copies will carry `stream: true`.
- Later: on streaming and digital albums, the theme unlocks for changes only after the listener has played the album all the way through.
- Later, with sharing: shared project links (edit and listen-only) carry the project's theme.

## Gifts and several copies (UI done in the app, server side comes with Stripe)
- Buying N copies: Stripe Checkout with quantity N. On payment the server mints 1 token for the buyer (if they don't own it yet) and makes the rest as redeem codes tied to the buyer (codes table, batch = "gift from <uid>").
- Gift when you already own it: same flow, all N copies become codes.
- The app lists the buyer's unused gift codes (copy / share), and each code redeems one numbered copy, like card codes.
- Limited editions: the codes count against the edition when they're made, so a gift can't sell the album out from under the buyer's friend.

## Account deletion and albums (owner, 2026-12-07)
- Only the user deletes their account; Compass never does (admins can disable, and a disabled account keeps its albums).
- Before deleting, the app offers, per album (token):
  - **Move** it to another account of their own.
  - **Send** it to a friend: the friend is offered ownership and can accept it, or choose to **hold** it for the sender until the sender is back in good standing with a new account, then hand it back.
  - **Lend** it to a friend (a loan, returned later).
- Albums left unclaimed: kept for **60 days** after deletion. If the person doesn't come back, claim them and move them in that time, they **return to the Store and are resold**. The artist or distributor sets the resale price, which matters most for limited editions (rare serials). The serial number stays with the copy.
- Every move, send, hold, lend and return is written to `events`.
- Resale of an unclaimed album: the artist gets **50%**, Compass keeps the rest (owner, 2026-12-07; an admin-panel setting, default 50).
- The Terms and the delete screen say plainly that unclaimed albums are given up after 60 days, so the irrevocable lease holds while the account (or a claim) exists.
- **ID verification (owner, 2026-12-07):** albums show on any account with their badge, and they play; full activation (reselling, lending, sending, and claiming albums back after a deletion) needs an ID-verified account. Proposed: Stripe Identity (we already use Stripe).
