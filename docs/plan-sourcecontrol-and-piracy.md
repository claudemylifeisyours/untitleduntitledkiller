# New home, Cloudflare builds, and stopping piracy

Owner wants three things (after GitHub is back and the suspension is sorted):
1. Move the code to a new, private repo.
2. Keep the app, the installers and the updates on Cloudflare, not GitHub.
3. Hard emphasis on source control and on stopping people modding the app to cut Compass out of its dues.

## The honest truth about piracy first

Compass Music Player is an Electron app. That means the whole app is JavaScript on the
person's computer. **Anyone determined can read it and change it.** Obfuscation, packing and
"anti-tamper" only slow people down; they never stop a skilled person. So the plan does **not**
try to make the app un-moddable. That is a losing fight.

Instead the plan makes **a modded app worthless**: every action that owes Compass money, or
that creates something of value (a numbered copy, a sale, a Pro unlock, a cloud upload), is
**decided on Compass's server, not in the app.** A cracked app can change its own buttons, but
it cannot mint a numbered token, take a payment, or unlock Pro, because the server does that and
checks who is asking. That is how Spotify, Steam and every music service survive being on open
computers.

## Part A — the move (one afternoon, once GitHub is back)

1. Make a new **private** repo under a company GitHub org (not a personal account), named e.g.
   `compass-app`. A company org is harder to suspend by mistake and can have more than one owner.
2. Push the current code there, full history.
3. Turn on branch protection on `main`: no direct pushes, changes go through a pull request,
   at least one review, and the build must pass. This is the "source control" the owner asked for.
4. Keep `ship-big` (the installer branch with the calls + widgets shell) as a protected branch too.
5. Move the two GitHub Actions (installer build, hotfix) to the new repo. Store `ONLINE_JSON`
   and the signing secrets there.
6. Delete the old suspended repo once the new one is live, or leave it dead.

## Part B — builds and updates on Cloudflare (stop depending on GitHub for serving)

Already done in this session as the emergency fix (commit on rel-work, not yet pushed):
- The Windows installer, its update feed (`latest.json`) and the icon are served from Compass's
  own storage at `/dl/...`, GitHub only as a fallback. This is why downloads work right now even
  with GitHub down.

To finish, so GitHub going down never breaks the app again:
1. **Updates come from Compass, not GitHub.** Change `desktop/main.js` so the app checks
   `https://compass-tokens.compassmusicplayer.workers.dev/latest.json` (served from Cloudflare),
   not `raw.githubusercontent.com`. This is a shell change, so it needs one more installer built
   the old way; after that, every future update is Cloudflare-served. **This breaks the GitHub
   dependency for good.**
2. **The build uploads straight to Cloudflare.** The GitHub Action still builds the Windows
   installer (needs a real Windows machine), but its last step uploads `Compass-Setup.exe` and
   `latest.json` into the Cloudflare bucket (R2) instead of committing an 85 MB file into git.
   This also fixes the thing that probably got us suspended: no more giant binaries in the repo.
3. **Mac builds** upload their `.dmg` to R2 the same way.
4. R2 is cheap and made for this; serving the app from it is allowed, unlike GitHub.

## Part C — making a modded app worthless (the real anti-piracy)

This is where the effort goes. Most of it is already true; the plan is to tighten it and close holes.

**1. Every "dues" action is server-decided and signed.**
   - A numbered copy (token) is minted by the worker, signed with the Ed25519 key that only the
     server holds. The app cannot make one. (Already true — keep it that way; never move minting
     into the client.)
   - A sale / Pro purchase / subscription is confirmed by the payment provider's webhook to the
     server, and the server records the unlock against the account. The app only *shows* Pro; it
     asks the server "is this account Pro?" and the server answers. A cracked client that flips a
     local "pro = true" gets nothing that touches the server: no cloud, no uploads, no real tokens.
   - Cloud storage and uploads already require a signed-in account with room on its plan. Keep the
     limit check on the server.

**2. The valuable stuff lives on the server, not in the download.**
   - Other people's songs, numbered-copy audio, and paid content stream from the worker behind a
     short-lived signed URL that checks the account each time (already the pattern for post audio
     and downloads). A modded app still has to ask the server, and the server still says no.
   - Never ship paid audio or unreleased catalog inside the installer.

**3. Tie value to the account, not the app.**
   - Because everything that matters is keyed to a signed-in Compass account and enforced server-
     side, a modded `.exe` is just a skin. It can't manufacture money or copies. This is the whole
     game.

**4. Make a forked/unofficial build obvious and cut it off (nice-to-have, later).**
   - The official app sends a per-build signed identifier the server can recognise. The server can
     refuse minting/sales from clients that don't present a valid official build signature, while
     still letting the free local player work. This stops a reskinned "Compass" from using our
     server to sell. (Note: this is an arms race and can be bypassed; it's a speed bump, not a wall.)
   - Watermark numbered-copy audio with the buyer's token id, so a leaked file can be traced.

**5. What NOT to waste time on**
   - Heavy client-side obfuscation / "anti-debug": slows honest debugging more than it slows pirates.
   - DRM that tries to stop the local free player from running offline: punishes paying users,
     pirates route around it.

## Order of work (after GitHub is back)
1. Push the download fix already committed.
2. New private org repo + branch protection + move the Actions and secrets.
3. One installer built the old way that points updates at Cloudflare (Part B.1) — this is the
   release that frees us from GitHub for serving.
4. Build step uploads to R2 instead of committing binaries (Part B.2, B.3).
5. Audit that no dues action can be forced from the client (Part C.1–C.3) — write tests that a
   modded client can't mint a token, unlock Pro, or pull paid audio.
6. Later: official-build signature and audio watermarking (Part C.4).

## Owner's answers (2026-11-28)
- **New org/repo name:** `compass` (company org, add a backup owner so one suspension can't lock us out).
- **Code-signing:** no budget for now ("im poor"). Ship unsigned for now; users see an "unknown
  publisher" warning on install. Revisit when there's budget — signing is the fix.
- **Payments:** **Stripe** on desktop/web, **Apple** in-app on iOS/iPad, **Google** in-app on Android.
  The server-side Pro/purchase unlock (Part C.1) verifies each provider's webhook/receipt and records
  the unlock against the Compass account; the client never decides Pro on its own.
