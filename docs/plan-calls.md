# Calls: voice, video and screen sharing (bh-calls)

Owner request: "calls with screensharing". Built: 1:1 voice and video calls with screen sharing in the desktop app.
Not built yet: calls in the web and phone app (`mobile.js`), group calls, Listen together and voice rooms. The owner decided to leave the web and phone app out for now.

## How it works

- **Media is peer to peer.**
  - WebRTC between the two devices, encrypted with DTLS-SRTP. The server never carries audio, video or screens.
  - Each call has one `RTCPeerConnection` with four fixed transceivers, in this order: microphone, camera, screen, screen sound.
  - Camera and screen on/off only swap a track (`replaceTrack`), so there is no renegotiation. Only the caller makes offers: the first one, and an ICE restart if the connection fails. Offers never cross.
  - Screen sound uses Opus in stereo at 256 kb/s: each side sets it in its own description for the 4th m-line.
- **Signaling goes through the Compass server and is end-to-end encrypted.**
  - Ring, accept, decline, cancel, busy and hang up are routes in `backend/token-server/src/calls.js`.
  - SDP offers and answers, ICE candidates, and mute/camera/screen state are envelopes made with `shared/e2e.js` and the Messages device keys:
    - the envelope's chat is `call:<id>` and its kind is `call`;
    - it is wrapped for the other person's devices in the DM;
    - it is signed by the sending device.
  - The server checks the signature and that the keys are for the right devices. It refuses anything sent in the clear (a plain `sdp` field, say).
- **Delivery uses one Durable Object per person** (`CallBox`, binding `CALLBOX`).
  - Calls must ring on every page. The message `ChatRoom` object is one per chat, and the desktop app doesn't keep it open, so it can't ring.
  - A device reaches its own CallBox in one of two ways:
    - a WebSocket, using a one-minute ticket from `ws_tickets` (the same pattern as Messages), with hibernation so an idle socket costs nothing;
    - a long poll, if sockets keep failing.
  - Everything a device sends goes through the worker routes, so every event is checked against D1 first.
- **Metadata only** goes in the `calls` table (`migrations-027-calls.sql`): who called whom, in which chat, when, how long and how it ended.
- **Who can call:**
  - Only the two people in a DM.
  - Blocks stop calls both ways.
  - You can't call someone while your chat is in their Requests, or after they declined it.
  - A muted chat or a muted person still rings, quietly. The caller can't tell.
  - Calling back from your own Requests accepts the request, as a reply does.
- **NAT traversal:**
  - STUN: `stun.cloudflare.com:3478`.
  - TURN: `GET /v1/call/ice` mints 4-hour Cloudflare TURN credentials when the `TURN_KEY_ID` and `TURN_KEY_TOKEN` secrets are set (Cloudflare dashboard › Realtime › TURN). Without them, calls use STUN only.
- **The desktop shell (`desktop/main.js`, `preload.js`):**
  - It grants the microphone, camera and screen only to the app's own page in the main window.
  - It lists screens and windows with thumbnails for the app's own picker.
  - It gives `getDisplayMedia` exactly the source that was picked. With "Include computer sound" on Windows, it also gives `'loopback'` system audio.
  - It makes the window full screen for the call window.
  - These changes need a full installer build: hotfixes only reach installs whose shell matches.

## Known limits

- **Computer sound includes the call itself.** "Include computer sound" (Windows loopback) captures everything the computer plays, so the other person would hear their own voice. To avoid that, pick other speakers for the call in call settings: loopback captures only the default output device.
- **One device per call.**
  - While a call rings, all of the callee's devices ring. The first to answer takes the call, and the others stop ("Answered on another device").
  - A second call to someone already on a call is refused as busy and shows as a missed call.

## What group calls would need

- **Server:**
  - A `call_members` table (call id, uid, device, joined, left) next to `calls`.
  - `mayCall` per member, using the group's membership.
  - Ring every member's CallBox.
  - `accept` adds a member instead of moving the call to active.
  - Signaling is addressed to one member's device. The `to` field already exists in `Box.push`.
- **Media:**
  - Up to about 4 people, a mesh: one `RTCPeerConnection` per pair, made by the member who joined later, so offers still never cross.
  - More than that needs an SFU. Cloudflare Realtime SFU (Calls) fits next to TURN. The server would then carry encrypted media, so end-to-end encryption needs Insertable Streams / SFrame with a group media key. That key would be sent with the group sender keys that Messages already has.
- **UI:**
  - A grid in the call window.
  - The bar shows how many people are in the call.
  - The incoming card says the group's name.

## Listen together and voice rooms

- **Listen together:**
  - Reuse the call's encrypted signaling channel for "what plays and where": the same shape as the hub's play state in `src/hub.js` (`cleanState`). Both apps play their own copy in sync, using the server clock skew logic that Compass Connect already has.
  - For songs the other person doesn't have, the 4th transceiver (stereo screen sound) can carry the song instead.
- **Voice rooms:** a long-lived group call tied to a group chat, with join and leave instead of ring. They need the SFU above, plus moderation (mute others, remove).
