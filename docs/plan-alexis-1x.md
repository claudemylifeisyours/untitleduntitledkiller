# Alexis 1.X (owner, 2026-12-07)

The name is literally "Alexis 1.X". Starts after Alexis 0.2 is ready. Not started.

## Debug mode on every platform (owner, 2026-12-07)
Not a separate build: a debug mode included in every test build (desktop, web, iOS), for the owner to view and use the app as any plan: Free, Listener, Artist, Producer, Collective, Label (and lifetime Pro).

- Plan picker (in the account card, shown only in debug mode): switching it changes what the app allows (uploads, storage limit, Content Drawer sync, APM, Store and so on) exactly as that plan would.
- Release builds: debug mode and every trace of it are removed. All debug code sits between `DEBUG-START` / `DEBUG-END` markers (desktop and web) or behind a compile flag (iOS, Debug/TestFlight configuration only), and the release build strips it. A release check fails the build if any marker, debug route name or debug string is left in the shipped files.
- After release it stays our own internal testing tool: test builds keep it, public builds never have it. It is proprietary and never documented for users.
- Server: a `debug` flag on the account, set only from the admin panel, lets that account pick a test plan (`plan_test`, kept apart from its real plan) and turn plan rules on for itself while ENFORCE_PLANS stays off for everyone else. The server ignores debug requests from accounts without the flag, so a public build could never use it even if code were left in.
- Needs a worker deploy (owner OK first).

## Publishing on mobile (App Store)
Gizmo builds; this list is what Apple checks. To be expanded into a full checklist when work starts.
- Paid plans bought in the app go through StoreKit (in-app purchase).
- Sign in with Apple next to Google sign-in.
- Delete your account from inside the app (matches the Accounts rule: only users delete).
- Messages, profiles and posts: report, block and a way to hide objectionable content.
- Privacy policy URL, App Privacy answers, encryption export answer (Messages are encrypted).
- Age rating (explicit songs, theme names).
- No other companies' marks: the placeholder theme icons (docs/placeholders.md) must be replaced first.
- Store listing: name "Compass Music Player", screenshots, description, support URL.

## Storage meters everywhere
Cloud storage used of the plan's limit, shown on desktop, web and phone: account card, Settings › Storage, before uploads, and when full. APM versions have their own meter on desktop (fx-apm).
