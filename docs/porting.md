# Porting Compass Music Player: the pipeline

Owner, 2026-12-05: "i want a Samsung smart tv os, firestick tv, PS5/xbox of the app to all be placed in the pipeline."

Every port starts from the phone web app (`backend/token-server/src/mobile.js`, served at `/app`), the same way the iPhone app does (`ios-app/`, see `docs/ios-app.md`). The phone page is built into each app by a build script, with a small native layer per platform. No port ships before 1.0 rules allow it (owner: no releases until Alexis; the iPhone TestFlight build is the one exception).

## What the TV and console apps are (owner, 2026-12-05)
"these versions of the app will be listen and view cd's only. very simple versions that only allow u to listen to music with CD's and vinyl's cases spinning on the screen. u can also use the music store on it."
- **Listen and look only:** your shelf of CDs and vinyls, the case or jacket turning on screen while the album plays, Open case, CD | Vinyl.
- **The Music Store:** browse and buy; bought albums land on the shelf.
- **Screen (owner's preview, 2026-12-05):** two tabs only, CD Player and Music Store. The turning case on the left; Now Playing (title, artist, songs, progress, back / play / next) on the right; Your shelf below, each album shown as its simple 3D CD or vinyl. No Library tab, clock, account button or CD | Vinyl | Open case buttons.
- **Remote:** Down switches between the CD and the vinyl (on the vinyl, back to the CD). Hints at the bottom show each platform's own buttons: Samsung (ring and OK, Back), Fire TV (ring, rewind / fast-forward, play-pause, Back), PS5 (D-pad, L1 / R1, left stick, cross, circle).
- **Nothing else:** no editing, no uploads, no CD Creator or cover art, no Messages, no Launcher, no Marketplace.
- Preview (made from a real release export, KGB's Ballad Of The Bullshit): CD Player tab with the turning 3D case, Now Playing panel, the shelf and the Store tile, remote hints at the bottom. Not committed: it shows the artist's artwork.

## Order and status
| # | Platform | How it's built | Store / install | Status |
|---|---|---|---|---|
| 1 | iPhone | Capacitor (`ios-app/`), Xcode on GitHub Actions macOS | TestFlight (internal) | In progress: app built; 3D CD/vinyl editor and cover art editor being ported |
| 1b | iPad | The same app, desktop layout without the Launcher | TestFlight | Waits for an iPad tester |
| 2 | Fire TV (Fire Stick) | The **Android** app (`ios-app/android`, the same Capacitor app as the iPhone and Android phone), TV mode in `ios-app/web/tv.js`, Leanback launcher, remote | Amazon Appstore; sideload for testing | Built (APK from Actions › Build Android app); being tested on the owner's Fire TV |
| 3 | Samsung smart TV (Tizen) | Tizen web app (`.wgt`) made from the same page, packaged with the Tizen CLI on GitHub Actions (Linux) | Samsung Seller Office; Developer Mode on the TV for testing | On hold (owner, 2026-12-06: "no xbox or samsung tv yet") |
| 4 | Xbox | Windows app (UWP, or WebView2 in a packaged app) for the Xbox "Apps" category | Microsoft Store (Partner Center); Dev Mode on the console for testing | On hold (owner, 2026-12-06: "no xbox or samsung tv yet") |
| 5 | PS5 | Media app made with Sony's tools | Needs PlayStation Partners approval: Sony accepts media apps by invitation, not open sign-up | On hold (owner, 2026-12-05: "dont develop for playstation yet"); needs Sony approval too |

## What every TV and console port needs (shared work, do once)
- **TV layout ("10-foot" UI):** large type, a focus ring on everything, rows of covers, no hover and no touch. Built once in the page behind a `tv` flag and shared by Fire TV, Samsung, Xbox and PS5.
- **Remote and controller input:** arrows, OK/Enter, Back (Tizen key 10009, Android KEYCODE_BACK, gamepad B), play/pause and media keys. A focus manager in the page moves between rows and items.
- **Sign-in on a TV:** (QR sign-in for TVs and consoles is queued with the main app session as T1, docs/requests-2026-12-05.md on fx-stable.) no keyboard-friendly Google sign-in. Use a device code: the TV shows a short code and a QR, the phone or computer signs in at `/link`. Worker routes for this go in the admin panel (CLAUDE.md: every online feature gets admin controls) with worker tests.
- **Playback:** the page's audio with the platform's media session where one exists (Android MediaSession on Fire TV; Tizen AVPlay or HTML audio; Xbox SMTC through Windows).
- **3D CD Player:** keep it, at 60 Hz, sized for TV GPUs (`devQ`), with the remote turning the case.

## Per platform notes
- **Fire TV:** Android API level and a `LEANBACK_LAUNCHER` intent, a TV banner (320 × 180), `android.software.leanback` not required, touchscreen not required. Same Capacitor plugins as iOS where they exist (Filesystem, Status bar is unused on TV).
- **Samsung (Tizen):** `config.xml` with the TV profile, privileges for internet and media keys (`tizen.tvinputdevice.registerKey`), an author certificate and a Samsung distributor certificate (made in Tizen Studio's Certificate Manager once; kept as GitHub secrets).
- **Xbox:** Partner Center account, app identity, `Windows.Xbox` device family; Xbox apps must handle the controller's B for back and keep inside the TV-safe area.
- **PS5:** apply to PlayStation Partners as a media app. Until Sony accepts, nothing can be built or tested.

## Setup the owner will need (when each port starts)
- Fire TV: an Amazon Developer account (free), a Fire TV Stick with Developer Options (ADB debugging) on.
- Samsung: a Samsung Account for Seller Office, a Samsung TV with Developer Mode on (Apps › 12345 on the remote).
- Xbox: a Microsoft Partner Center developer account, an Xbox in Dev Mode (Dev Mode Activation app).
- PS5: a PlayStation Partners application.
