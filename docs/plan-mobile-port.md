# Full mobile port: plan (draft, 2026-11-25)

Owner's ask: a full-fledged mobile app. The phone web app (`backend/token-server/src/mobile.js`, served at `/app`) is very limited but is the foundation.

## Approach: one shared web codebase, wrapped with Capacitor

- The desktop UI is web code (`index.html`, vanilla JS/CSS). React Native would mean rewriting it and keeping two UIs forever. Capacitor runs the same JS in the phone's web view, so desktop and phone can share one codebase.
- The three.js CD viewer runs in a web view as-is, so the phone gets the real viewer, not the CSS stand-in.
- Native plugins cover what the web can't do reliably:
  - Background audio and lock-screen controls (iOS stops web audio in the background).
  - Offline downloads (app storage, not browser storage).
  - Native Google and Apple sign-in (Firebase popups don't work in web views; Apple requires Sign in with Apple when Google sign-in is offered).
  - Push notifications.
- The cloud API (`/v1/cloud/*`, `/v1/store`, `/v1/stream`) works unchanged. The Worker needs CORS for the app's origins.

### Sharing code with the desktop
- Split `index.html` step by step into modules under a new `app/` folder:
  - `core/`: state, library model, cloud, store, themes, player engine; no screen code.
  - `ui/`: the render functions.
  - `platform/`: `electron.js`, `capacitor.js` and `web.js` adapters.
- One build makes three targets: the desktop renderer, the phone app, and the `/app` web page. That last one replaces `mobile.js`.
- Phone layout: the same screens, with a phone form (bottom tabs, mini player, Now Playing) switched on by `UI.form = 'phone'`.
- One themes file (Movie, Crystal, Classic; light and dark) for both.
- Extract one module at a time; the desktop keeps working at every step. No big-bang rewrite.

## Feature parity

| Desktop | Phone |
|---|---|
| Library: projects, albums, search | Now |
| Folders, families, archive | Now, read-only first; editing in phase 3 |
| Project and album pages, discs, songs | Now |
| Track Menu: versions | Adapted as a bottom sheet |
| DAW project links, Launcher | Desktop only ("open on desktop") |
| Player bar, queue | Mini player, Now Playing, lock screen |
| Equalizer | Later (needs native audio) |
| CD Player and 3D viewer | Now (shared three.js viewer) |
| CD Creator | Desktop only for now (owner's call); maybe tablets later |
| Music Store, owned copies, seals | Adapted (see purchase rules below) |
| Marketplace | Later (coming soon everywhere) |
| Settings, themes, profile | Now |
| Cloud library | Read now; uploads and edits in phase 3 |
| Updater | App stores, plus live updates for web-layer fixes |

## Phases

**0. Shared core (about 3–4 weeks).** Create `app/` with the modules above. Extract the player, cloud, store, themes and state. The desktop loads the built bundle, and `/app` serves the built web bundle instead of `mobile.js`.

**1. Listening app, in TestFlight and Play testing (about 4–6 weeks).**
- Capacitor project in `mobile/` with native sign-in.
- Phone layouts for Library, project, album and Now Playing.
- Background audio with lock-screen artwork, using a native player plugin from day one.
- The three.js viewer, the Store and the account screen.
- Backend:
  - CORS for the app's origins.
  - Seekable stream links that last long enough to play a whole song.
  - `GET /v1/cloud/library?since=`, so the phone only downloads what changed.

**2. Offline downloads (about 3–4 weeks).**
- Download an album or a disc, with a download queue, a storage manager, offline mode, and Wi-Fi-only downloads by default.
- Backend:
  - `POST /v1/download/grant`, which checks the user owns the album and returns short-lived links.
  - Device list and device cap for owned copies.

**3. Two-way sync, uploads, push (about 4–6 weeks).**
- Edit folders and families, archive, and upload from the phone through the existing multipart upload endpoints.
- Push notifications via FCM, registered with `POST /v1/push/register`. Notify for new releases, cloud requests and receipts.
- Edit conflicts resolve by last write wins, per item.

**4. Buying and polish.**
- Web checkout stays the main way to buy. In the US, the iOS app may link out to the web store. Elsewhere, Apple requires in-app purchase for digital music, or the app has no buy button at all.
- In-app receipts are checked by `POST /v1/iap/verify`, which mints the same numbered copy as a web purchase.
- Tablet layout, CarPlay and Android Auto, and a native EQ.

## Risks
- iOS stops background audio played through the web view, so a native player plugin is needed.
- App Store review:
  - Selling digital albums in the app (the purchase rules in phase 4).
  - Numbered copies must not be described like NFTs.
  - Apps that are "just a website" get rejected; the native player, downloads and push avoid that.
- three.js uses a lot of battery on older phones, so cap its resolution and pause it when hidden.
- Sign-in tokens refreshing while the app is in the background.

## Owner decisions needed
1. Apple Developer ($99/yr) and Google Play Console ($25) accounts: individual or company?
2. App name and bundle ID, e.g. `com.compass.player`. Is the name free on both stores?
3. iOS and Android together, or Android first? Building iOS needs a Mac or a cloud build service.
4. Buying on the phone: in-app purchase (store fees), link out to web checkout where allowed, or view and download only?
5. How many devices can hold offline copies of one owned album? Should downloads be encrypted?
6. Equalizer and CarPlay/Android Auto in version 1?
7. Which push notifications?
8. Phone navigation: bottom tabs, or a sidebar drawer like the desktop?
9. A monthly budget for Firebase/FCM and a live-update service?
10. Approve splitting `index.html` into modules (needed to share one codebase)?
