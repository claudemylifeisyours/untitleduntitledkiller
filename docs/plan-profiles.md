# Profiles and accounts, modelled on X (Twitter)

Owner request, 2026-11-25: "review twitter's account and profile system and mirror it."
Also: "reset all profiles and data (keep cloud storage and files)."

## Why the rebuild

Profiles live in Firestore today, guarded by rules that must be pasted into the Firebase console by hand.
- The fixed rules were never published.
- So since Nov 22 nobody can read their own profile: 45 "403 Missing or insufficient permissions" reports from 3 accounts.
- The phone then guessed a username from the names the account holds, which is why the owner showed up as @abu.

The new system keeps profiles in Compass's own database (Cloudflare D1, behind the worker that already checks sign-in). Results:
- No console step.
- The server enforces every rule.
- A reset is one command.

Firebase stays for sign-in only.

## What X has, and the Compass version

| X | Compass |
|---|---|
| Handle `@name`: 4–15 letters, digits, `_`; unique ignoring case; can be changed any time; the old one is freed at once | Same rules, but 2–20 characters and `.` allowed (keeps today's names valid). Unique ignoring case. Changing frees the old one. Reserved names (compass, admin, support, help, official, store, marketplace) can't be taken. |
| Display name, up to 50 characters, not unique | Same |
| Bio, 160 characters | Same |
| Location (30), Website (100) | Same. Website must be https and is shown without `https://`. |
| Birth date with visibility (public, followers, only me) | Same, default "only me" |
| "Joined November 2026" | Same, set by the server on the first sign-in |
| Profile picture (400×400, round) and header (1500×500) | Same sizes, stored as webp in the cloud bucket under `pub/`, cached for a year (the URL changes when the picture changes) |
| Following / Followers counts and lists, Follow / Following (hover: Unfollow), "Follows you" tag | Same |
| Protected account: new followers need approval; content hidden from non-followers | Same ("Private profile"). Follow becomes "Requested". The owner approves in Followers › Requests. |
| Verified checkmark | Verified artist seal, given from /admin (artists with digital albums in the Store) |
| Profile tabs: Posts, Replies, Media, Likes | Releases (digital albums), Projects (only ones marked public), Themes (artist themes), Collection (albums owned, only if the person allows it) |
| Edit profile: one dialog with header and picture (camera buttons), Name, Bio, Location, Website, Birth date, Save at the top | Same dialog, plus "I am a" (Listener, Artist, Producer, Manager) and Artist name |
| Settings › Your account › Account information: username (live "available" check), email, protected, deactivate | Settings › Account: username with live check, email (read-only, from sign-in), Private profile, Delete account (deletes the profile and follows; cloud files follow the existing cloud rules) |
| Block / Mute | Block (they can't see or follow you; their follow is removed). Mute is left for later. |
| Profile link x.com/name | compass web app `/app/@name`; the desktop opens the same profile in its own window |

## Server (worker + D1, migration 009)

Tables:
- `profiles(uid PK, handle UNIQUE NOCASE, name, bio, location, website, birth, birth_vis, avatar, banner, joined, private, verified, roles, artist, skin, tone, updated)`
- `follows(follower, followee, at, state ['ok'|'pending'], PK(follower, followee))`
- `blocks(uid, blocked, at, PK)`
- `reserved_handles(handle PK)`

Routes (signed in unless noted):
- `GET /v1/me/profile`: own profile. Creates the row on the first call with `joined` = now. The owner's account (ADMIN_EMAILS) gets @sxteenways.
- `PUT /v1/me/profile`: name, bio, location, website, birth, birth_vis, roles, artist, skin, tone, private. Every field is checked: length, type, https. Only the fields sent change (merge). A field that already has content is never blanked by an empty value: the server answers 409 `blank_needs_clear` unless the body names it in `clear: ['bio', ...]` (name, bio, location, website, instagram, tiktok, artist, roles, birth).
- `GET /v1/handles/:h`: availability, no sign-in needed.
- `POST /v1/me/handle`: claim or change the handle, in one transaction.
- `POST /v1/me/avatar` and `POST /v1/me/banner`: webp only, size-capped. The old file is deleted.
- `GET /v1/u/:handle`: public profile, no sign-in needed. Respects private profiles and blocks. Includes counts, `followsYou` and `following`.
- `GET /v1/u/:handle/followers` and `GET /v1/u/:handle/following`: paged.
- `POST /v1/follow/:handle` and `DELETE /v1/follow/:handle`: follow or unfollow. Follows of a private profile start as `pending`.
- `GET /v1/me/requests` and `POST /v1/me/requests/:uid` (approve or deny).
- `POST /v1/block/:handle` and `DELETE /v1/block/:handle`.
- Admin: verified seal, rename, and Reset all profiles. The reset empties profiles, follows, blocks and pictures. It keeps cloud files, plans and library lists.

## Apps

- **Phone and web:**
  - The You tab becomes the profile page: header, picture, name, @handle, bio, location/website/joined, Following/Followers, Edit profile, then the tabs.
  - Store artists and @mentions link to `/app/@handle`.
  - With no handle yet, first sign-in asks for one, with a live check.
- **Desktop:**
  - The Profile window has the same layout and talks to the same routes through the existing cloud bridge (`tpDesktop.cloud.json`), so no new installer is needed.
  - Style and light/dark sync go to `PUT /v1/me/profile` instead of Firestore.
- **Firestore:** profiles and usernames are no longer read or written. Library lists stay where they are for now.

## Order

1. Migration 009 and routes, with tests in `backend/token-server/test`.
2. Phone/web profile page, edit dialog, public profiles, follow.
3. Desktop Profile window and theme sync.
4. Reset: empty the new tables (nothing to copy, since the owner asked for a fresh start), seed @sxteenways for the owner, and deploy.
