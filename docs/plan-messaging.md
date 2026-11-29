# Messaging: end-to-end encrypted DMs and groups (X / Telegram style)

Owner request, 2026-11-25: "encrypted x/telegram style messaging for dms, groups".
Messaging builds on the new profiles (docs/plan-profiles.md): handles, follows and blocks.

## What people get

- **Messages tab** (desktop sidebar page, web and phone tab): a list of chats with picture, name, last message preview (decrypted on the device), time and unread dot. Search people. New message.
- **Chat screen:**
  - bubbles, day separators, delivered/read ticks
  - typing indicator
  - reply to a message, react with an emoji, edit and delete for everyone (within 24 h), copy
- **Attachments:**
  - pictures
  - voice notes
  - songs and projects from your library: they send a share card that plays inline, using the link-sharing system
  - digital albums you own (shows the album card)
- **Groups:** a name and picture, up to 100 members, admins add or remove people, leave the group, mute.
- **Message requests (like X):**
  - People you follow, or who follow you back, land in the inbox.
  - Others land in Requests: accept, delete, or block.
  - A setting "Allow messages from: Everyone / People you follow / Nobody".
- **Encryption badge:** each chat shows a lock and "End-to-end encrypted". A "Verify" screen shows a safety number (a short code to compare in person) per contact.
- **Devices:** the same account on desktop and phone sees the same chats. A new device unlocks the chat history with a PIN (X does the same).

## Sharing files in chats (owner, 2026-11-25)

- **Files sent in a chat** (pictures, voice notes, any file up to 25 MB):
  - They are end-to-end encrypted and count against nobody's cloud storage.
  - Their download link lasts **one week**. After that the link says it expired, and an hourly cleanup deletes the file.
- **Files already in your cloud** (songs, project files):
  - They are shared by reference and **don't expire** while the file stays in your cloud. If you remove it, the link says so.
  - They are not end-to-end encrypted, because cloud files are stored as uploaded. Chat members can play them, with seeking.
- **Downloading** any shared file to your computer or phone is **free**.
- **Saving** a shared file into **your** cloud counts against **your** storage. A full cloud refuses the save, and downloading still works.
- Encrypted chat files are saved by the app: it decrypts them on your device and uploads them like any file.
- Server: migration 012, `PUT /att` (sets `expires`), `POST /cloudref`, `GET /ref/:id`, `POST /save`, and the hourly cron in wrangler.toml.

## Songs in chats play as MP3, download as the original (owner, 2026-11-25, bh-stream)

The owner: "automatically compress and convert non-MP3 files to MP3 when played through links or in chats. When downloaded
they'll get the WAV." Phones can't play every file (iPhone Safari can't decode 32-bit float WAV), and big files stream slowly.

**Cloud files shared by reference** (`POST /cloudref`): the server does it.
- `GET /v1/msg/chats/:id/ref/:ref` plays: it serves the sender's MP3 streaming copy (`s:<key>`, made by the desktop app for
  every non-MP3 song it uploads) when there is one, else the original. Range works; no `content-disposition`.
- `GET /v1/msg/chats/:id/ref/:ref?dl=1` downloads: always the original, as an attachment named after the file.
- Client: play with the plain URL; download with `?dl=1`. If the original is an MP3, turn it into a WAV before saving it:
  decode it with WebAudio at its own sample rate and write a 16-bit PCM WAV with the same channels (`wavBytes`, `mp3Rate`
  and `toWav` in backend/token-server/src/wav.js do exactly this; the share page and the phone app use them). Save it as
  "<title>.wav"; if decoding fails, save the MP3. Show progress for big files.

**End-to-end encrypted attachments** (`PUT /att`): the server can't read them, so the **sender's app** makes the preview.
- Contract, for the chat UI when it's built:
  1. Encrypt and upload the original: `PUT /v1/msg/chats/:id/att` → `{att, expires}`.
  2. If it's audio and not an MP3: decode it, encode an MP3 (192 kbps, 44.1 kHz stereo; the desktop's `strmMp3` in index.html
     does this in a worker), encrypt it with its **own** attachment key (`E.encryptAttachment`), and upload it with
     `PUT /v1/msg/chats/:id/att?previewOf=<att>` → `{att: <previewAtt>, previewOf, expires}`.
     It gets the original's `expires`, so both last the same week and the hourly cleanup deletes both together.
     One preview per attachment; only the attachment's sender can add it; a preview can't have its own preview;
     an expired attachment can't get one (410).
  3. Send the message with both inside the encrypted body, e.g. `{text, att: {id, key, ...ref}, preview: {id, key, ...ref, type: 'audio/mpeg'}}`,
     and list both ids in `atts` (`atts: [att, previewAtt]`) so the server knows they belong to the message.
- Receiving: play the preview (decrypt it, play as `audio/mpeg`); **Download** gets the original (WAV as is; an MP3 original
  is turned into a WAV the same way as above). No preview yet (an old message, or the sender's app couldn't make one): play
  the original, and if it won't play, say "This song is still being prepared for phones" or offer the download.
- `GET /att/:att` names the preview in the `x-preview` header (exposed to browsers), so a client that only has the original's
  id can still find it.
- Deleting a message for everyone deletes its attachments and their previews.
- Server: migration 014 (`msg_blobs.preview`), `PUT /att?previewOf=`, the `x-preview` header; tests in test/messages.mjs.

## Encryption design

The server only ever stores encrypted messages it cannot read.

- **Identity and device keys:**
  - Each device makes its own ECDH P-256 key pair (WebCrypto; works in Electron and every browser) plus an ECDSA signing key.
  - The private keys never leave the device unencrypted.
  - Public keys are published to the server per device.
- **Direct messages:**
  - Each message gets a fresh random AES-256-GCM key.
  - The message is encrypted once.
  - The message key is wrapped for every device of the recipient and of the sender (ECDH + HKDF → AES-KW). The server stores the ciphertext plus one wrapped key per device.
- **Groups:** sender keys.
  - Each member has a group sending key, shared with each member device through the DM wrapping above.
  - The key rotates when someone leaves or is removed, so ex-members can't read new messages.
- **Signatures:** every message is signed with the sender's device signing key. The receiving device checks the signature against the sender's published device list.
- **Safety number:** a hash of both people's identity keys, shown as 60 digits / a QR code. A warning appears when a contact's keys change.
- **History on a new device (PIN backup):**
  - The account's identity key is encrypted with a key derived from the user's 4–6 digit PIN, combined with a random server-held secret.
  - The server releases its secret only after a correct PIN check, with a hard limit: 10 wrong tries locks the backup, and the user must reset, which loses old history but keeps the account.
  - A short PIN therefore can't be brute-forced offline.
- **Attachments:** encrypted on the device with their own key (AES-GCM). They are uploaded to R2 as an opaque blob, and the key travels inside the encrypted message.
- **Server knows only:** who talks to whom and when, message sizes, and group membership. That's needed for delivery and for blocking abuse. It never sees text, pictures or attachment names.

## Server (worker, D1, R2)

- **Tables:**
  - `devices(uid, device_id, ecdh_pub, sign_pub, name, created, last_seen)`
  - `chats(id, kind dm|group, name_enc, created_by, created)`
  - `chat_members(chat_id, uid, role, joined, muted, last_read)`
  - `messages(id, chat_id, sender_uid, sender_device, at, ciphertext, edited, deleted)`
  - `message_keys(message_id, device_id, wrapped)`
  - `key_backups(uid, blob, server_secret, tries, locked)`
  - `msg_settings(uid, allow)`
- **Routes:**
  - device register/list
  - chat create/list, members add/remove/leave
  - send (with wrapped keys)
  - fetch since cursor
  - mark read, typing
  - requests accept/delete
  - backup put/unlock
  - attachment upload/download
- **Real time:**
  - one Durable Object per chat for push over WebSocket (typing, new message)
  - fall back to polling every few seconds when WebSockets are not available
  - unread counts go to the sidebar badge
- **Abuse:**
  - per-user send rate limits
  - blocked users can't message
  - Report sends the reported messages, decrypted by the reporter's device and attached on purpose, to /admin.

## Build order

1. Profiles and follows ship first (in progress).
2. Crypto library: one shared module used by the desktop, web and phone. Unit tests: wrap and unwrap across devices, group key rotation, signature checks, PIN backup lockout.
3. Server routes and the Durable Object, with tests.
4. Web/phone Messages tab.
5. Desktop Messages page (talks to the server through the existing cloud bridge, so no new installer is needed if WebSockets work from the page; otherwise polling).
6. Requests, groups, attachments, safety numbers.

## Desktop client (bh-social, 2026-11-26)

The Social page in index.html (`renderSocial`, `msg*` functions) is the first messaging client.
- **Crypto:** shared/e2e.js, put into the built page as `window.CompassE2E` by `desktop/make-page.js` (no separate file, so it works from file:// and in hotfixes). The web version imports `./shared/e2e.js`.
- **Keys on this computer:** IndexedDB `compass-msg`, store `kv`: `keys:<uid>` = { identity, device } (CryptoKeys; the device's private keys are not extractable), `names:<uid>` (group names), `skeys:<uid>` (sender keys received), `known:<uid>` (each contact's identity key, to warn when it changes).
- **Setup:** no identity on the server → choose a PIN (4–12 digits) → identity + device + PIN backup. An identity on the server but not here → enter the PIN (tries left shown; a locked backup offers only a reset). Reset = new identity (`reset: true`).
- **Sending:** every message, in DMs and groups, is wrapped for every member device and identity (`keys`), like a DM; the desktop doesn't send sender keys. Sender-key messages from other clients are accepted and read.
- **Plaintext:** JSON. `kind: 'msg'` → `{ text, img? }`, where `img` = `{ id: <att>, k, size, cs, hash, type, w, h }` (an `encryptAttachment` ref plus the attachment id). `kind: 'meta'` → `{ name }`: a group's name, sent by whoever names it; the newest one wins. The server's `nameEnc` isn't used (there is no key every member shares).
- **Pictures:** re-encoded to at most 2048 px, encrypted with `encryptAttachment` and sent as JSON (`PUT .../att {data}`, `GET .../att/:att?json=1`), because the page reaches the server only through the shell's JSON bridge.
- **Polling:** while Social is open, the inbox every 3 s with `since`, requests every 12 s, the open chat's messages when its `ver` moves; the sidebar count every minute otherwise.
- **Floating panel (bh-songposts):** the Message button above the player bar opens the same Messages element (`UI.msgBox`, holding `#soc-mh` and `#soc-mb`) in `#msgfloat`; it moves back into the Feed page's Messages panel there, so ids are never doubled. Polling runs while either shows it. `S.msgFloat` remembers open or closed.

## Web and phone client (bh-web-messages, 2026-11-28)

The /app page (backend/token-server/src/mobile.js, section "bh-web-messages") is the third messaging client, with the desktop's
message format, so a browser and the desktop app talk to each other.
- **Crypto:** shared/e2e.js, made into a page script (window.CompassE2E) by `backend/token-server/scripts/e2e-page.mjs` into
  `src/e2e-page.js` (committed: the worker can't read files at run time). `npm test` fails when it is out of date.
- **Keys in the browser:** IndexedDB `compass-msg` (that site only), store `kv`, the same keys as the desktop (`keys:<uid>`, `names:`,
  `meta:`, `skeys:`, `known:`, `e2e:`, `ikeys:`). The device keys are made non-extractable, and the identity (made here or restored from
  the PIN backup) is re-imported non-extractable before it is stored, so a script on the page can use it but never copy it out.
- **Layout:** phones: a chat button in the top bar, the chat list, then one chat full screen (the tab bar and mini player hide);
  computers: Messages in the sidebar, the list and the chat side by side. The theme is the app's (Crystal default, light or dark).
- **Live:** a WebSocket to the open chat (`/ws-ticket`, then `/ws?t=`), and the chat list polled every 3 s while Messages shows
  (every 21 s elsewhere, for the cards that pop up on new messages). No push notifications, no calls.
- **Files:** uploaded as raw encrypted bytes (`PUT .../att`, application/octet-stream) and downloaded raw; a song from the cloud
  library is its MP3 streaming copy when there is one, encrypted and sent like any song. No MP3 preview is made for other audio yet.
- **Invite links** made here are `<origin>/app?join=<code>#<key>`; the desktop's Join accepts them too.
- **Voice:** MediaRecorder (Opus in WebM; AAC in MP4 on iPhone). /app sends `permissions-policy: microphone=(self)` (other pages keep
  `microphone=()`).

## Admin panel: Messages (bh-web-messages)

The panel's Messages page (src/admin.js) uses `/v1/msg/admin/*` (src/messages.js, admins only): counts (chats by kind, accounts and
devices, messages per day for 14 days, reports, bans), chat-file storage (live, photos, expired, cloud links, the top 10 senders),
public channels (list, read the newest 50 posts, take down = delete with posts, files, members and invites, audit-logged), and
banning an account from Messages (migration 028, `msg_bans`): it can read, mark read, leave and delete its own messages, but can't
send, start or join chats, upload files, type or make links. Nothing from an end-to-end encrypted chat is ever shown.
