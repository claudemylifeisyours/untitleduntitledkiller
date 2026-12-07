# Alexis 1.X (owner, 2026-12-07)

The name is literally "Alexis 1.X". Starts after Alexis 0.2 is ready. Not started.

## Debug build on every platform
A build for the owner to view and use the app as any plan: Free, Listener, Artist, Producer, Collective, Label (and lifetime Pro).

- Desktop: a separate debug installer ("Alexis 1.X") from the Windows workflow, installed side by side with the normal app (own app id and data folder).
- Web: the same plan picker on /app, shown only to debug accounts.
- iOS: a debug build on TestFlight (Gizmo).
- Plan picker in the account card: switching it changes what the app allows (uploads, storage limit, Content Drawer sync, APM, Store and so on) exactly as that plan would.
- Safety: the server decides. A `debug` flag on the account, set only from the admin panel, lets the account pick a test plan (`plan_test`, kept apart from its real plan) and turn plan rules on for itself while ENFORCE_PLANS stays off for everyone else. Release builds never show the picker, and the server ignores test-plan requests from accounts without the flag.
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
