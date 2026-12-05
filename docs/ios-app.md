# Compass Music Player for iPhone (TestFlight)

The iPhone app is the phone web app (`backend/token-server/src/mobile.js`, served at `/app`) bundled into a Capacitor app in `ios-app/`, with a native layer for what a web page can't do. Plan: `docs/plan-mobile-port.md`.

## How it's built
- `ios-app/scripts/build-www.mjs` makes `ios-app/www/index.html` from the same `mobilePage()` the worker serves, so the app and `/app` don't drift apart. Firebase and three.js come from npm (pinned), so nothing loads from a CDN and the app opens offline.
  - A `<base>` tag sends relative API paths (`/v1/...`) to the Compass server.
  - `location.origin` is swapped for the server's origin where the page builds links. The page itself runs on `capacitor://localhost`.
  - The build stops with a clear message if `mobile.js` changes so that one of its edits no longer applies.
- `ios-app/web/native-pre.js` runs before the page:
  - server origin
  - history entries kept on the app page
  - the last library kept for offline start
  - no text selection or page bounce
- `ios-app/web/native.js` runs after it:
  - offline songs and covers as files in app storage (Library/NoCloud/Offline)
  - Google sign-in
  - haptics, status bar, launch screen
  - the four app themes
- `ios-app/web/apple.css`: the app's Apple look. Crystal (the default) is in Liquid Glass; Rose, Movie and Classic use Apple's frosted materials. The web page keeps its own look.
- Native code is in `ios-app/ios/App/App/AppDelegate.swift`:
  - audio session for background playback
  - the `CompassNative` plugin, which does Google sign-in through `ASWebAuthenticationSession` with PKCE
- `CapacitorView.swift` registers that plugin and turns off the web view's bounce and link previews.
- Info.plist:
  - background audio
  - 120 Hz on ProMotion (`CADisableMinimumFrameDurationOnPhone`)
  - portrait only
  - no export-compliance prompt

### Run locally (Linux is fine for the web part)
```bash
cd ios-app && npm ci
npm test   # builds www for tests and runs test/app.e2e.mjs at iPhone 13 size, light and dark; screenshots in ios-app/test-shots
```
The Capacitor CLI needs Node 24 (`npx -y node@24 node_modules/.bin/cap sync ios`). Building the Xcode project needs a Mac or the workflow.

## GitHub Actions: `.github/workflows/build-ios.yml`
- A push to `ios-app` that touches the app compiles it for the simulator, unsigned. This is a check only.
- **Actions › Build iOS app › Run workflow**, or a commit message containing the upload tag (`[testflight]` in square brackets), archives, signs and uploads to TestFlight.
- Signing is automatic through the App Store Connect API key. The version comes from the workflow input (default 0.5.0); the build number is the run number.

### Secrets (repository › Settings › Secrets and variables › Actions)
| Secret | What |
|---|---|
| `ASC_KEY_ID` | App Store Connect API key ID |
| `ASC_ISSUER_ID` | Issuer ID (above the keys list) |
| `ASC_KEY_P8` | The whole `.p8` file, BEGIN/END lines included |
| `APPLE_TEAM_ID` | developer.apple.com › Membership details |
| `ONLINE_JSON` | Same as the Windows build: the Firebase web key and project |
| `GOOGLE_IOS_CLIENT_ID` | Google Cloud › project compass-b7b11 › Credentials › OAuth client ID, type **iOS**, bundle `com.compass.musicplayer` |

The API key needs the **Admin** role, so Xcode can create the signing certificate.

### One-time setup in App Store Connect
1. developer.apple.com › Identifiers › + › App ID `com.compass.musicplayer`.
2. App Store Connect › Apps › + › New App: name "Compass Music Player", bundle ID `com.compass.musicplayer`.
3. After an upload is processed (15–30 minutes): TestFlight › Internal Testing › + group › add testers.

## Not done yet
- **Sign in with Apple.** App Review requires it once Google sign-in is offered. It isn't needed for internal TestFlight.
- **Native player.** Playback uses the web view's audio with the media session (lock screen and Control Center). Background play needs checking on a device; if iOS pauses it, the next step is a native AVPlayer plugin.
- **3D CD/vinyl editor (simple) and image editor (simple view).** Owner asked for them on mobile, on every supported iPhone, at 120 Hz and full resolution on ProMotion iPhones. Being ported now.
- **iPad (owner, 2026-12-05; waits for an iPad tester).**
  - iPadOS looks 1:1 like the desktop version: sidebar, Library grid, player bar, pages. The Launcher is left out.
  - Editors offer Simple and Advanced on iPad; iPhone stays Simple only.
  - Until then, iPad runs the phone layout.
- **Saving a song to Files** (the page's download button) depends on the web view's download support. It needs checking on a device.
- **Push notifications**, uploads from the phone, CarPlay.
- To check on a device: that `capacitor://localhost` counts as a secure context, which Messages' end-to-end encryption needs (`crypto.subtle`).

## Worker changes for later (not deployed)
- CORS: the API's JSON and preflight responses already send `Access-Control-Allow-Origin: *`, and the app sends no cookies, so `capacitor://localhost` works today. When CORS is tightened, allow `capacitor://localhost`.
  - Check that every `/v1/cloud/*`, `/v1/store` and `/v1/stream` response (errors included) carries the header.
- The Firebase web API key must not be limited to the worker's HTTP referrer: the app has no `https` referrer.
- Optional: an `/app` build flag so `mobile.js` exposes these hooks directly instead of the build's text edits.
