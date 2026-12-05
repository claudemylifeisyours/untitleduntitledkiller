// End-to-end encrypted messages: DMs and groups (docs/plan-messaging.md). The crypto is shared/e2e.js.
// The server stores only ciphertext, signatures and per-device wrapped keys. It never sees text, pictures or file names;
// it knows who talks to whom and when, sizes, and membership (needed for delivery and blocking abuse).
// The one exception is Report: the reporter's device decrypts the messages they choose and sends them on purpose.
//
// All routes are under /v1/msg and need sign-in (Firebase ID token). "who" is a uid, or "@handle".
// Keys and devices
//   GET  /v1/msg/identity                     my identity public keys (or null)
//   POST /v1/msg/identity {ecdh, sign, reset} publish my identity; reset replaces it (old devices are revoked, history is lost)
//   GET  /v1/msg/keys/:who                    someone's identity and devices (to check old messages)
//   POST /v1/msg/devices {id, ecdh, sign, cert, name}   register this device (cert = identity signature; max 10 devices)
//   GET  /v1/msg/devices                      my devices
//   DELETE /v1/msg/devices/:id                remove one of my devices
// PIN backup of the identity
//   PUT  /v1/msg/backup {blob, secret, verifier, vsalt, iter}  GET /v1/msg/backup  POST /v1/msg/backup/unlock {verifier}  DELETE /v1/msg/backup
// Chats
//   POST /v1/msg/chats {kind:'dm', with} | {kind:'group', members, nameEnc}
//   GET  /v1/msg/chats?box=inbox|requests&since=&device=   list, each with members, unread and the last message (polling uses since)
//   GET  /v1/msg/unread                       totals for the sidebar badge
//   GET  /v1/msg/chats/:id?device=            one chat
//   GET  /v1/msg/chats/:id/keys               member identities and devices to encrypt to
//   POST /v1/msg/chats/:id/members {add:[who]}   POST .../members/remove {who}   POST .../leave   POST .../role {who, role}
//   POST /v1/msg/chats/:id/mute {muted}   POST .../name {nameEnc}
//   POST /v1/msg/chats/:id/accept | decline | block       message requests
// Messages
//   POST /v1/msg/chats/:id/messages {id, device, kind, ct, sig, keys:[{device, wrapped}] | skey:{keyId, n}, atts}
//   GET  /v1/msg/chats/:id/messages?device=&after=<ver>|before=<seq>&limit=
//   POST /v1/msg/chats/:id/messages/:mid/edit {device, ct, sig, keys | skey}   POST .../:mid/delete
//   POST /v1/msg/chats/:id/read {seq}   POST /v1/msg/chats/:id/typing
//   PUT  /v1/msg/chats/:id/att (raw bytes, or JSON {data: base64url})   GET /v1/msg/chats/:id/att/:att (?json=1: {data, size, expires, preview})
//   PUT  /v1/msg/chats/:id/att?previewOf=:att  an encrypted MP3 preview of one of my attachments (bh-stream): it expires with it,
//                                             and GET .../att/:att names it in x-preview
//   POST /v1/msg/chats/:id/cloudref {key, name}   GET /v1/msg/chats/:id/ref/:ref (plays the MP3 copy s:<key> when there is one)
//   GET  /v1/msg/chats/:id/ref/:ref?dl=1      the original file, as a download
//   GET  /v1/msg/chats/:id/ws?token=&device=  WebSocket for live events (Durable Object per chat)
// Settings and abuse
//   GET/PUT /v1/msg/settings {allow: everyone|following|friends|nobody}
//          Friends (mutual follows, bh-social2) always land in the inbox, never in Requests (unless you chose nobody).
//   POST /v1/msg/report {chatId, who, reason, messages:[{id, sender, at, text}]}
//   GET  /v1/msg/admin/reports   POST /v1/msg/admin/reports/:id {status}     (admin)
// The admin panel's Messages page (bh-web-messages; admins only; never any message content from an encrypted chat):
//   GET  /v1/msg/admin/stats                  counts: chats by kind, accounts and devices with messages on, messages per day
//                                             (14 days), reports, Messages bans, and the storage chat files use (with the top senders)
//   GET  /v1/msg/admin/channels?q=            public channels (they are not end-to-end encrypted): name, @handle, owner, size, posts
//   GET  /v1/msg/admin/channels/:id           one public channel and its newest 50 posts, readable (an encrypted chat answers 404)
//   POST /v1/msg/admin/channels/:id/takedown {reason}   delete a public channel: its posts, files, members and invite links
//   GET  /v1/msg/admin/bans   POST /v1/msg/admin/bans {who, reason}   POST /v1/msg/admin/bans/:uid/lift
//                                             banning an account from Messages (migration 028): it can still read its chats, leave
//                                             them and delete its own messages, but can't send, start or join chats or upload files
// Telegram-style chats (bh-social-tg, migration 026). TG: what the server learns from each (everything else is inside the encryption):
//   replies, forwards, edits     nothing new: the quote, the "Forwarded from" name and the new text are inside the encrypted message
//                                (an edit is visible as an edit: the message's edited time). The sender's "name me on forwards"
//                                choice is stored for their devices (msg_settings.fwd) and travels inside each message they send.
//   reactions, poll votes        that someone sent a 'react' or 'vote' message, and when; not the emoji, the poll or the answer
//   delete for me                which message ids you hid (msg_hidden), so your other devices hide them too
//   pinned messages              which message ids are pinned in a chat, by whom (chat_pins); the pin bar decrypts them on the device
//   voice messages, any file     an attachment's size and expiry, as for pictures; the audio, waveform, length, file name and type are encrypted
//   Saved Messages               that you have one (a chat kind 'self' with only you in it)
//   folders, pinned, archived    pinned and archived are per-person flags on chat_members; folders (names and which chats) are one
//                                blob encrypted with the account identity (msg_prefs), opaque to the server
//   groups                       roles, bans (chat_bans), invite codes with expiry and use counts (chat_invites); an invite's card
//                                (name, description) is encrypted with a key that only the link carries (after #). The name, description
//                                and photo key are in encrypted 'meta' messages; the server knows which attachment is the photo.
//   disappearing messages        the timer (chats.ttl) and each message's expiry; it deletes them and their files on time
//   channels, private            like a group (end-to-end encrypted), plus view counts (messages.views: how many subscribers' read markers passed a post)
//   channels, public             NOT end-to-end encrypted: anyone can join by @handle, so encryption would hide nothing from whoever
//                                runs the server. Posts, reactions and votes are signed by the sender's device but readable, and so are
//                                the name, description and photo. The apps label them "Public channel, not end-to-end encrypted".
//   search                       nothing: it runs on the device over decrypted messages. Link previews: none yet (no server endpoint).
//   POST /v1/msg/chats {kind:'self'}          Saved Messages: a chat with yourself (one per person)
//   POST /v1/msg/chats {kind:'channel', public, handle, title, about}   a channel: admins post, subscribers read, react and vote
//   GET  /v1/msg/channels/:handle             a public channel's card     POST /v1/msg/channels/:handle/join
//   POST /v1/msg/chats/:id/invites {expires, preview}   GET .../invites   POST .../invites/:code/revoke   (admins)
//   GET  /v1/msg/join/:code                   an invite link's card       POST /v1/msg/join/:code   join by link
//   POST /v1/msg/chats/:id/members/ban {who}  POST .../members/unban {who}   GET .../bans   (admins)
//   POST /v1/msg/chats/:id/pins {message, pin}   pin or unpin a message (DMs: both; groups and channels: admins)
//   POST /v1/msg/chats/:id/ttl {ttl}          disappearing messages: 0 (off), 86400000 (1 day) or 604800000 (1 week)
//   POST /v1/msg/chats/:id/prefs {pinned, archived}   my chat list: pin (at most 5) or archive a chat
//   POST /v1/msg/chats/:id/profile {photo, title, about}   the chat photo (an attachment PUT with ?photo=1); public channels: name and description
//   POST /v1/msg/chats/:id/messages/:mid/hide delete for me (on all my devices)
//   GET  /v1/msg/chats/:id/messages?device=&ids=a,b   particular messages (pinned ones, the one a reply quotes)
//   GET  /v1/msg/chats/:id/messages?device=&kind=meta   the newest meta message (a group's encrypted name, description and photo key)
//   GET/PUT /v1/msg/prefs {blob}              chat folders, encrypted on the device (shared/e2e.js sealForSelf)
import { areFriends } from './friends.js';
import { vaultRoom, vaultAlert } from './vault.js';
import { verifyDevice, verifyMessage, importPublicKeys, b64u, unb64u, utf8 } from '../../../shared/e2e.js';
import { parseRange, readObj } from './limits.js';
import { audit } from './panel-api.js';
import { account as cloudAccount, limitOf as cloudLimitOf, canUpload as cloudCanUpload, take as cloudTake, giveBack as cloudGiveBack, tierAtLeast, hasPro, enforced as plansOn } from './cloud.js';

/* MAX_MEMBERS: groups and private channels are end-to-end encrypted, so every message carries its key wrapped once per member
   device (and identity). 200 people with two devices each is ~600 wrapped keys, ~35 KB and ~600 D1 rows per message, and a
   few hundred milliseconds of key wrapping on the sender's computer: the most that still feels instant. Public channels aren't
   end-to-end encrypted (there is nothing to wrap), so they can be big: MAX_PUBLIC. */
export const MAX_DEVICES = 10, MAX_MEMBERS = 200, MAX_PUBLIC = 100000, MAX_PIN_TRIES = 10, CHANGE_WINDOW = 24 * 3600e3;
export const MAX_CT = 96 * 1024, MAX_ATT = 25 * 1024 * 1024, KINDS = ['msg', 'skey', 'react', 'meta', 'vote'];
/* bh-social-tg: react = an emoji on a message, vote = an answer to a poll; both encrypted like messages (only 'msg' counts as unread) */
export const TTLS = [864e5, 7 * 864e5], MAX_PINS = 50, MAX_PINNED_CHATS = 5, MAX_PHOTO = 2 * 1024 * 1024, MAX_PREFS = 64 * 1024, MAX_INVITES = 20;
const HANDLE_RE = /^[a-z][a-z0-9_]{4,31}$/i; /* public channel handles: 5 to 32 letters, digits or _ */
const multiKind = k => k === 'group' || k === 'channel';
/* files in chats: a file sent in a chat lasts one week and counts against nobody's storage; downloading is free. A file already in your cloud is shared by reference and lasts while it's there. Saving a shared file into your own cloud counts against your storage. */
export const ATT_TTL = 7 * 24 * 3600e3, MAX_ATT_LIVE = 2 * 1024 ** 3; // per person: at most 2 GB of chat files that haven't expired yet
const mediaType = t => { t = String(t || '').toLowerCase().split(';')[0].trim(); return /^(audio|video|model)\/[a-z0-9.+-]+$/.test(t) || (/^image\/[a-z0-9.+-]+$/.test(t) && !t.includes('svg')) ? t : 'application/octet-stream'; };
const fileKeyOk = k => typeof k === 'string' && /^[A-Za-z0-9:._-]{1,200}$/.test(k) && !k.includes('..');
/* Attachments by plan (owner, 2026-12-01): free accounts send files up to 25 MB; paid plans (Listener and above) up to their remaining cloud storage per file, at most 2 GB.
   Up to 25 MB a file is an encrypted attachment (PUT .../att). A bigger file lives in the sender's cloud (their own upload counts against their storage, which is the "remaining
   storage" limit) and is shared by reference (POST .../cloudref); the people in the chat open it through a short signed link (GET .../ref/:ref/link). While ENFORCE_PLANS is
   off (the default, see cloud.js) every account counts as paid, like the Content Drawer. */
export const MAX_FILE_CAP = 2 * 1024 ** 3;
const fmtSize = n => n >= 1024 ** 3 ? (Math.round(n / 1024 ** 3 * 10) / 10) + ' GB' : Math.max(1, Math.round(n / 1024 ** 2)) + ' MB';
export function limitFor(a, env) {
  const paid = !plansOn(env) || tierAtLeast(a, 'listener') || hasPro(a), remaining = Math.max(0, cloudLimitOf(a) - (a.bytes || 0)), max = paid ? Math.max(MAX_ATT, Math.min(MAX_FILE_CAP, remaining)) : MAX_ATT;
  const line = !paid ? 'Files up to 25 MB. Listener plans and above can send files up to 2 GB, within their remaining cloud storage.'
    : max > MAX_ATT ? 'Files up to ' + fmtSize(max) + ' (your remaining cloud storage, at most 2 GB).' : 'Files up to 25 MB. Free some cloud storage to send larger files, up to 2 GB.';
  return { max, base: MAX_ATT, cap: MAX_FILE_CAP, paid, remaining, line };
}
const REF_TTL = 6 * 3600e3;
async function refMac(env) { const { d } = JSON.parse(env.TOKEN_KEY); return crypto.subtle.importKey('raw', await crypto.subtle.digest('SHA-256', utf8('msgref:' + d)), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']); }
const EXPIRED = 'This file expired. Files sent in chats last one week; ask them to send it again.';
/* hourly: delete files sent in chats once their week is up */
export async function msgCleanup(env) { if (!env.DB) return 0; const gone = await expireMessages(env); if (!env.FILES) return gone; const rows = (await env.DB.prepare('SELECT key FROM msg_blobs WHERE expires IS NOT NULL AND expires < ? LIMIT 500').bind(Date.now()).all()).results || []; if (!rows.length) return 0; const keys = rows.map(r => r.key); await env.FILES.delete(keys); await env.DB.prepare('DELETE FROM msg_blobs WHERE key IN (SELECT value FROM json_each(?))').bind(JSON.stringify(keys)).run(); return keys.length + gone; }
/* disappearing messages (bh-social-tg): delete messages whose timer is up, with their wrapped keys, pins and attachments.
   The routes never serve them after that time either, so the hourly run only frees the space. */
export async function expireMessages(env, now = Date.now()) {
  const rows = (await env.DB.prepare('SELECT id, chat_id, atts FROM messages WHERE expires IS NOT NULL AND expires < ? LIMIT 500').bind(now).all()).results || []; if (!rows.length) return 0;
  const ids = JSON.stringify(rows.map(r => r.id)), keys = [];
  for (const r of rows) for (const a of r.atts ? JSON.parse(r.atts) : []) keys.push(`msg/${r.chat_id}/${a}`);
  if (keys.length) for (const p of (await env.DB.prepare('SELECT chat_id, preview FROM msg_blobs WHERE key IN (SELECT value FROM json_each(?)) AND preview IS NOT NULL').bind(JSON.stringify(keys)).all()).results || []) keys.push(`msg/${p.chat_id}/${p.preview}`);
  await env.DB.batch([
    env.DB.prepare('DELETE FROM message_keys WHERE message_id IN (SELECT value FROM json_each(?))').bind(ids),
    env.DB.prepare('DELETE FROM chat_pins WHERE message_id IN (SELECT value FROM json_each(?))').bind(ids),
    env.DB.prepare('DELETE FROM msg_hidden WHERE message_id IN (SELECT value FROM json_each(?))').bind(ids),
    env.DB.prepare('DELETE FROM messages WHERE id IN (SELECT value FROM json_each(?))').bind(ids),
    env.DB.prepare('DELETE FROM msg_blobs WHERE key IN (SELECT value FROM json_each(?))').bind(JSON.stringify(keys))]);
  if (keys.length && env.FILES) await env.FILES.delete(keys);
  return rows.length;
}
// per user: [count, window ms]
export const LIMITS = { send: [60, 60e3], sendDay: [3000, 864e5], typing: [30, 60e3], chat: [30, 3600e3], member: [100, 3600e3], att: [60, 3600e3], unlock: [30, 3600e3], report: [20, 864e5], device: [20, 864e5], identity: [5, 864e5], invite: [30, 3600e3], join: [30, 3600e3], prefs: [120, 3600e3], other: [600, 60e3] };

/* ---------- profiles: handles, follows, blocks ----------
   Profiles (src/profiles.js, branch bh-profiles) own these tables. Until it lands, this reads the tables its plan names
   (profiles, follows, blocks) and treats missing tables as "no handle, no follows, no blocks". To wire it up, point these
   five functions at profiles.js. */
const safe = async (f, dflt) => { try { return await f(); } catch (e) { return dflt; } };
export const social = {
  getUidByHandle: (env, handle) => safe(async () => { const r = await env.DB.prepare('SELECT uid FROM profiles WHERE handle = ? COLLATE NOCASE').bind(String(handle).replace(/^@/, '')).first(); return r ? r.uid : null; }, null),
  handles: (env, uids) => safe(async () => Object.fromEntries((await env.DB.prepare('SELECT uid, handle FROM profiles WHERE uid IN (SELECT value FROM json_each(?))').bind(JSON.stringify(uids)).all()).results.map(r => [r.uid, r.handle])), {}),
  follows: (env, follower, followee) => safe(async () => !!(await env.DB.prepare("SELECT 1 FROM follows WHERE follower = ? AND followee = ? AND state = 'ok'").bind(follower, followee).first()), false),
  isBlocked: (env, a, b) => safe(async () => !!(await env.DB.prepare('SELECT 1 FROM blocks WHERE (uid = ? AND blocked = ?) OR (uid = ? AND blocked = ?)').bind(a, b, b, a).first()), false),
  block: (env, uid, other) => env.DB.prepare('INSERT OR IGNORE INTO blocks (uid, blocked, at) VALUES (?, ?, ?)').bind(uid, other, Date.now()).run(),
};

/* ---------- small helpers ---------- */
/* bh-stream: the previews of these attachments (needs migration 014; before it, none) */
const previewsOf = async (DB, chatId, atts) => !atts.length ? [] : safe(async () => ((await DB.prepare('SELECT preview FROM msg_blobs WHERE key IN (SELECT value FROM json_each(?)) AND preview IS NOT NULL').bind(JSON.stringify(atts.map(a => `msg/${chatId}/${a}`))).all()).results || []).map(r => r.preview), []);
const rid = (n = 16) => b64u(crypto.getRandomValues(new Uint8Array(n)));
const isB64u = (s, max) => typeof s === 'string' && s.length > 0 && s.length <= max && /^[A-Za-z0-9_-]+$/.test(s);
const idOk = (s, min = 8, max = 64) => typeof s === 'string' && s.length >= min && s.length <= max && /^[A-Za-z0-9_-]+$/.test(s);
const uidOk = s => typeof s === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(s);
const jwkOk = j => j && typeof j === 'object' && j.kty === 'EC' && j.crv === 'P-256' && isB64u(j.x, 43) && isB64u(j.y, 43);
const pubJwk = j => ({ kty: 'EC', crv: 'P-256', x: j.x, y: j.y });
const sameString = (a, b) => { a = String(a); b = String(b); let d = a.length ^ b.length; for (let i = 0; i < Math.max(a.length, b.length); i++) d |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0); return d === 0; };

/** PIN check against the stored verifier. Pure, so the lockout rule is easy to test. row: { verifier, tries, locked }. */
export function pinAttempt(row, given) {
  if (row.locked || row.tries >= MAX_PIN_TRIES) return { ok: false, locked: true, triesLeft: 0, row: { ...row, locked: 1 } };
  const ok = sameString(row.verifier, given), tries = ok ? 0 : row.tries + 1, locked = !ok && tries >= MAX_PIN_TRIES ? 1 : 0;
  return { ok, locked: !!locked, triesLeft: MAX_PIN_TRIES - tries, row: { ...row, tries, locked } };
}

/* the server-side pepper: verifiers are stored as an HMAC and the server secret is stored encrypted, so a copy of the
   database alone can't be used to guess PINs. Set MSG_PEPPER as a secret; falls back to the token key. */
let pepperFor = null, pepperKeys = null;
async function pepper(env) {
  const material = env.MSG_PEPPER || (env.TOKEN_KEY ? JSON.parse(env.TOKEN_KEY).d : '');
  if (!material) throw new Error('MSG_PEPPER is not set');
  if (pepperFor !== material) {
    const dig = async s => crypto.subtle.digest('SHA-256', utf8(s));
    pepperKeys = { mac: await crypto.subtle.importKey('raw', await dig('compass-msg-verifier:' + material), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']),
      aes: await crypto.subtle.importKey('raw', await dig('compass-msg-secret:' + material), 'AES-GCM', false, ['encrypt', 'decrypt']) };
    pepperFor = material;
  }
  return pepperKeys;
}
const verifierHash = async (env, v) => b64u(await crypto.subtle.sign('HMAC', (await pepper(env)).mac, unb64u(v)));
async function sealSecret(env, s) { const iv = crypto.getRandomValues(new Uint8Array(12)); const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, (await pepper(env)).aes, unb64u(s))); const o = new Uint8Array(12 + ct.length); o.set(iv); o.set(ct, 12); return b64u(o); }
async function openSecret(env, s) { const b = unb64u(s); return b64u(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b.subarray(0, 12) }, (await pepper(env)).aes, b.subarray(12))); }

/** One PIN try against the account's PIN backup (key_backups), used by the PIN unlock above and by the Partner publish check (src/partner.js).
    A try is taken first, atomically, so guesses sent in parallel can't go past MAX_PIN_TRIES. Returns { ok } or { ok: false, locked, triesLeft, noTry }
    (noTry: no try was left to take). Never logs or stores the PIN; `verifier` is the PBKDF2 value the app derives from it. */
export async function pinCheck(env, uid, verifier, row) {
  const DB = env.DB; row = row || await DB.prepare('SELECT * FROM key_backups WHERE uid = ?').bind(uid).first(); if (!row) return { ok: false, missing: true, locked: false, triesLeft: 0 };
  const got = !row.locked && await DB.prepare('UPDATE key_backups SET tries = tries + 1 WHERE uid = ? AND locked = 0 AND tries < ? RETURNING tries').bind(uid, MAX_PIN_TRIES).first();
  if (!got) { await DB.prepare('UPDATE key_backups SET locked = 1 WHERE uid = ?').bind(uid).run(); return { ok: false, locked: true, triesLeft: 0, noTry: true }; }
  const r = pinAttempt({ verifier: row.verifier, tries: got.tries - 1, locked: 0 }, await verifierHash(env, verifier));
  if (r.ok) { await DB.prepare('UPDATE key_backups SET tries = 0 WHERE uid = ? AND locked = 0').bind(uid).run(); return { ok: true }; }
  if (r.locked) await DB.prepare('UPDATE key_backups SET locked = 1 WHERE uid = ?').bind(uid).run();
  return { ok: false, locked: r.locked, triesLeft: r.triesLeft };
}

/* ---------- rate limits (per user, fixed windows in D1) ---------- */
export async function overLimit(env, uid, action) {
  const [max, ms] = LIMITS[action] || LIMITS.other, now = Date.now(), win = Math.floor(now / ms) * ms;
  const r = await env.DB.prepare('INSERT INTO msg_rate (k, win, n) VALUES (?, ?, 1) ON CONFLICT(k, win) DO UPDATE SET n = n + 1 RETURNING n').bind(uid + ':' + action, win).first();
  if (Math.random() < 0.01) await env.DB.prepare('DELETE FROM msg_rate WHERE win < ?').bind(now - 2 * 864e5).run();
  return r.n > max ? Math.ceil((win + ms - now) / 1000) : 0;
}

/* ---------- real time: fan-out logic (plain class, tested on its own) and the Durable Object around it ---------- */
export class ChatHub {
  /** sockets(): the open sockets; meta(ws): { uid, device }; send/close are the WebSocket methods. */
  constructor({ sockets, meta, now = () => Date.now() }) { this.sockets = sockets; this.meta = meta; this.now = now; this.lastTyping = new Map(); }
  /** Send an event to every socket in the chat (except the device that caused it). Returns how many got it. */
  publish(ev) {
    let n = 0;
    for (const ws of this.sockets()) {
      const m = this.meta(ws) || {};
      if (ev.t === 'kick') { if (m.uid === ev.uid) { try { ws.close(4003, 'Removed from the chat'); } catch (e) { } n++; } continue; }
      if (ev.except && m.device === ev.except) continue;
      try { ws.send(JSON.stringify({ ...ev, except: undefined })); n++; } catch (e) { }
    }
    return n;
  }
  /** A message from a client: ping, or typing (at most one every 2 seconds per socket). */
  receive(ws, data) {
    if (typeof data !== 'string' || data.length > 1000) return;
    let msg; try { msg = JSON.parse(data); } catch (e) { return; }
    const m = this.meta(ws) || {};
    if (msg.t === 'ping') { try { ws.send(JSON.stringify({ t: 'pong', at: this.now() })); } catch (e) { } return; }
    if (msg.t === 'typing') {
      const last = this.lastTyping.get(ws); if (last !== undefined && this.now() - last < 2000) return; this.lastTyping.set(ws, this.now());
      this.publish({ t: 'typing', chatId: m.chatId, uid: m.uid, except: m.device });
    }
  }
}
// One per chat. Holds the WebSockets (hibernation API, so idle chats cost nothing) and fans out events the worker posts.
export class ChatRoom {
  constructor(state, env) { this.state = state; this.hub = new ChatHub({ sockets: () => state.getWebSockets(), meta: ws => ws.deserializeAttachment() }); }
  async fetch(req) {
    const u = new URL(req.url);
    if (u.pathname === '/connect') {
      const pair = new WebSocketPair(), meta = { uid: u.searchParams.get('uid'), device: u.searchParams.get('device'), chatId: u.searchParams.get('chat') };
      this.state.acceptWebSocket(pair[1], [meta.uid]); pair[1].serializeAttachment(meta);
      pair[1].send(JSON.stringify({ t: 'hello', chatId: meta.chatId }));
      return new Response(null, { status: 101, webSocket: pair[0] });
    }
    if (u.pathname === '/event' && req.method === 'POST') return new Response(JSON.stringify({ sent: this.hub.publish(await req.json()) }));
    return new Response('Not found', { status: 404 });
  }
  webSocketMessage(ws, data) { this.hub.receive(ws, data); }
  webSocketClose(ws, code) { try { ws.close(code, 'bye'); } catch (e) { } }
  webSocketError(ws) { try { ws.close(1011, 'error'); } catch (e) { } }
}
async function fanout(env, chatId, ev) {
  if (!env.CHATS) return; // no Durable Object binding: clients poll
  try { await env.CHATS.get(env.CHATS.idFromName(chatId)).fetch('https://chat/event', { method: 'POST', body: JSON.stringify({ chatId, ...ev }) }); } catch (e) { }
}

/* ---------- lookups ---------- */
const identityOut = r => r ? { id: '@' + r.uid, ecdh: JSON.parse(r.ecdh_pub), sign: JSON.parse(r.sign_pub) } : null;
const deviceOut = (d, self) => ({ id: d.device_id, ecdh: JSON.parse(d.ecdh_pub), sign: JSON.parse(d.sign_pub), cert: d.cert, created: d.created, revoked: d.revoked || null, ...(self ? { name: d.name || '', lastSeen: d.last_seen || null } : {}) });
const getIdentity = (env, uid) => env.DB.prepare('SELECT * FROM msg_identities WHERE uid = ?').bind(uid).first();
async function resolve(env, who) {
  if (typeof who !== 'string' || !who) return null;
  if (who.startsWith('@')) return social.getUidByHandle(env, who.slice(1));
  return uidOk(who) ? who : null;
}
async function membership(env, chatId, uid) {
  if (!idOk(chatId)) return null;
  return env.DB.prepare('SELECT c.*, m.role, m.state, m.joined_seq, m.last_read, m.muted, m.invited_by, m.pinned AS pinned_at FROM chats c JOIN chat_members m ON m.chat_id = c.id WHERE c.id = ? AND m.uid = ?').bind(chatId, uid).first();
}
async function myDevice(env, uid, id) {
  if (!idOk(id)) return null;
  return env.DB.prepare('SELECT * FROM devices WHERE device_id = ? AND uid = ? AND revoked IS NULL').bind(id, uid).first();
}
// every device (and identity) a message must be wrapped for: all current members, whatever their inbox state
const COVERAGE = "SELECT d.device_id AS device_id FROM chat_members m JOIN devices d ON d.uid = m.uid AND d.revoked IS NULL WHERE m.chat_id = ? UNION SELECT '@' || m.uid FROM chat_members m JOIN msg_identities i ON i.uid = m.uid WHERE m.chat_id = ?";
const coverage = async (env, chatId) => new Set((await env.DB.prepare(COVERAGE).bind(chatId, chatId).all()).results.map(r => r.device_id));
/** Who to encrypt to: { epoch, members: [{ uid, handle, role, identity, devices }] }. Revoked devices are included (marked) so old messages can be checked. */
async function keyList(env, chat, uid) {
  /* a public channel has nothing to encrypt to: its list is the people who post (to check their signatures) and me */
  const only = chat.public ? " AND (m.role != 'member' OR m.uid = ?2)" : '', args = chat.public ? [chat.id, uid || ''] : [chat.id];
  const mem = (await env.DB.prepare(`SELECT m.uid, m.role, i.uid AS iuid, i.ecdh_pub, i.sign_pub FROM chat_members m LEFT JOIN msg_identities i ON i.uid = m.uid WHERE m.chat_id = ?1${only} ORDER BY m.joined, m.uid`).bind(...args).all()).results;
  const devs = (await env.DB.prepare(`SELECT d.* FROM devices d JOIN chat_members m ON m.uid = d.uid WHERE m.chat_id = ?1${only} ORDER BY d.created`).bind(...args).all()).results;
  const handles = await social.handles(env, mem.map(m => m.uid));
  return { epoch: chat.epoch, members: mem.map(m => ({ uid: m.uid, handle: handles[m.uid] || null, role: m.role, identity: m.iuid ? identityOut({ uid: m.uid, ecdh_pub: m.ecdh_pub, sign_pub: m.sign_pub }) : null, devices: devs.filter(d => d.uid === m.uid).map(d => deviceOut(d)) })) };
}
async function msgSettings(env, uid) { const r = await env.DB.prepare('SELECT * FROM msg_settings WHERE uid = ?').bind(uid).first(); return { allow: r ? r.allow : 'everyone', fwd: r && r.fwd === 'nobody' ? 'nobody' : 'everyone' }; }
const clean = (v, n, lines) => typeof v === 'string' ? v.replace(lines ? /[\u0000-\u0009\u000b-\u001f\u007f]/g : /[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, n) : '';
/** Where a new chat from `from` lands for `to`: 'inbox' (they follow you; friends always), 'request', or null (not allowed).
    allow = friends: only friends (both follow each other) can start a chat. */
export async function gate(env, from, to) {
  if (await social.isBlocked(env, from, to)) return null;
  const { allow } = await msgSettings(env, to);
  if (allow === 'nobody') return null;
  const theyFollow = await social.follows(env, to, from);
  if (allow === 'friends') return await areFriends(env, from, to) ? 'inbox' : null; // C1: friends = mutual approved follows, one rule (src/friends.js)
  if (theyFollow) return 'inbox';
  return allow === 'everyone' ? 'request' : null;
}
/** Two people just became friends (a follow back or an approved request): a DM request between them moves to the inbox. */
export async function friendsInbox(env, a, b) {
  return safe(async () => (await env.DB.prepare("UPDATE chat_members SET state = 'inbox' WHERE state = 'request' AND uid IN (?1, ?2) AND chat_id = (SELECT id FROM chats WHERE dm_key = ?3)").bind(a, b, [a, b].sort().join('|')).run()).meta.changes, 0);
}

const msgOut = r => ({ id: r.id, chatId: r.chat_id, seq: r.seq, ver: r.ver, kind: r.kind, sender: r.sender_uid, device: r.sender_device, at: r.at,
  ct: r.ciphertext || null, sig: r.sig || null, skey: r.skey_id ? (r.skey_n == null ? { keyId: r.skey_id } : { keyId: r.skey_id, n: r.skey_n }) : null,
  wrapped: r.wrapped || null, idWrapped: r.id_wrapped || null, atts: r.atts ? JSON.parse(r.atts) : [], edited: r.edited || null, deleted: r.deleted || null,
  ...(r.expires ? { expires: r.expires } : {}), ...(r.views ? { views: r.views } : {}) });
/* bh-social-tg: what a chat row says about itself beyond the basics. photo: { att } (public channels: { att, ref }) */
const safeJson = s => { try { return JSON.parse(s); } catch (e) { return null; } };
const chatExtra = c => ({ public: !!c.public, handle: c.handle || null, title: c.public ? c.title || null : null, about: c.public ? c.about || null : null,
  photo: c.photo ? safeJson(c.photo) : null, ttl: c.ttl || null, pinned: c.pinned || null, archived: !!c.archived, count: c.count });

async function chatList(env, uid, { ids, box, since = 0, device } = {}) {
  const now = Date.now(), states = box === 'requests' ? ['request'] : box === 'all' ? ['inbox', 'request', 'hidden', 'declined'] : ['inbox'];
  const where = ids ? 'c.id IN (SELECT value FROM json_each(?2))' : 'me.state IN (SELECT value FROM json_each(?2))';
  /* ?5 = now: messages whose disappearing timer is up are gone; hidden ones (delete for me) don't show as the last message */
  const rows = (await env.DB.prepare(`SELECT c.id, c.kind, c.name_enc, c.epoch, c.ver, c.updated, c.created, c.public, c.handle, c.title, c.about, c.photo, c.ttl, me.role, me.state, me.muted, me.last_read, me.joined_seq, me.pinned, me.archived,
      (SELECT COUNT(*) FROM messages x WHERE x.chat_id = c.id AND x.seq > me.last_read AND x.seq > me.joined_seq AND x.kind = 'msg' AND x.sender_uid != me.uid AND (x.expires IS NULL OR x.expires > ?5)) AS unread,
      (SELECT COUNT(*) FROM chat_members t WHERE t.chat_id = c.id) AS count
    FROM chat_members me JOIN chats c ON c.id = me.chat_id
    WHERE me.uid = ?1 AND ${where} AND (c.updated > ?3 OR EXISTS (SELECT 1 FROM chat_members t WHERE t.chat_id = c.id AND t.uid != me.uid AND t.typing_at > ?4))
    ORDER BY c.updated DESC LIMIT 100`).bind(uid, JSON.stringify(ids || states), since, now - 6000, now).all()).results;
  if (!rows.length) return [];
  const cids = JSON.stringify(rows.map(r => r.id));
  /* a channel's subscribers are nobody else's business (and there can be many): only its admins and me are listed, plus count */
  const mem = (await env.DB.prepare("SELECT m.chat_id, m.uid, m.role, m.state, m.last_read, m.delivered, m.typing_at FROM chat_members m JOIN chats c ON c.id = m.chat_id WHERE m.chat_id IN (SELECT value FROM json_each(?1)) AND (c.kind != 'channel' OR m.role != 'member' OR m.uid = ?2) ORDER BY m.joined").bind(cids, uid).all()).results;
  const last = (await env.DB.prepare(`SELECT x.*, k1.wrapped AS wrapped, k2.wrapped AS id_wrapped FROM messages x
      LEFT JOIN message_keys k1 ON k1.message_id = x.id AND k1.device_id = ?1 LEFT JOIN message_keys k2 ON k2.message_id = x.id AND k2.device_id = ?2
      WHERE x.id IN (SELECT (SELECT y.id FROM messages y WHERE y.chat_id = j.value AND y.kind IN ('msg', 'tomb') AND (y.expires IS NULL OR y.expires > ?4)
        AND NOT EXISTS (SELECT 1 FROM msg_hidden h WHERE h.uid = ?5 AND h.message_id = y.id) ORDER BY y.seq DESC LIMIT 1) FROM json_each(?3) j)`).bind(device || '', '@' + uid, cids, now, uid).all()).results;
  const pins = (await env.DB.prepare('SELECT chat_id, message_id FROM chat_pins WHERE chat_id IN (SELECT value FROM json_each(?)) ORDER BY at DESC').bind(cids).all()).results;
  const handles = await social.handles(env, [...new Set(mem.map(m => m.uid))]);
  return rows.map(c => {
    const l = last.find(x => x.chat_id === c.id);
    return { id: c.id, kind: c.kind, nameEnc: c.name_enc || null, epoch: c.epoch, ver: c.ver, updated: c.updated, created: c.created, role: c.role, state: c.state, muted: !!c.muted, lastRead: c.last_read, unread: c.unread,
      members: mem.filter(m => m.chat_id === c.id).map(m => ({ uid: m.uid, handle: handles[m.uid] || null, role: m.role, pending: m.state === 'request', lastRead: m.last_read, delivered: m.delivered, typing: m.uid !== uid && m.typing_at > now - 6000 })),
      last: l && l.seq > c.joined_seq ? msgOut(l) : null, pins: pins.filter(x => x.chat_id === c.id).map(x => x.message_id), ...chatExtra(c) };
  });
}

/* ---------- checking an envelope (send and edit) ---------- */
const STALE = (body, list) => ({ status: 409, body: { ...body, ...list } });
async function checkEnvelope(env, chat, uid, b, msgId, { edit } = {}) {
  const dev = await myDevice(env, uid, b.device); if (!dev) return { status: 403, body: { error: 'Register this device first' } };
  if (!isB64u(b.ct, MAX_CT)) return { status: 400, body: { error: 'The message is missing or too large' } };
  if (!isB64u(b.sig, 200)) return { status: 400, body: { error: 'Signature missing' } };
  /* bh-social-tg: a public channel isn't end-to-end encrypted, so its messages come signed but not encrypted (plain: true, ct is the
     JSON in base64url). Plain is refused everywhere else, so an app can never send readable text into an encrypted chat by mistake. */
  if (!!b.plain !== !!chat.public) return { status: 400, body: { error: chat.public ? 'This is a public channel: send it signed, not encrypted' : 'This chat is end-to-end encrypted: encrypt the message first', code: 'plain-mismatch' } };
  if (!(await verifyMessage({ id: dev.device_id, sign: JSON.parse(dev.sign_pub) }, { chatId: chat.id, id: msgId, device: dev.device_id, ct: b.ct, sig: b.sig }))) return { status: 400, body: { error: 'Bad signature' } };
  const kind = edit ? edit.kind : b.kind;
  let keys = null, skey = null;
  if (chat.public) { if (b.keys || b.skey) return { status: 400, body: { error: 'A public channel has no keys' } }; return { dev, keys, skey }; }
  if (Array.isArray(b.keys)) {
    if (b.keys.length > MAX_MEMBERS * (MAX_DEVICES + 1)) return { status: 400, body: { error: 'Too many keys' } };
    const seen = new Set();
    for (const k of b.keys) {
      if (!k || typeof k.device !== 'string' || k.device.length > 140 || !isB64u(k.wrapped, 100) || seen.has(k.device)) return { status: 400, body: { error: 'Bad key list' } };
      seen.add(k.device);
    }
    const want = await coverage(env, chat.id);
    if (want.size !== seen.size || [...want].some(d => !seen.has(d))) return STALE({ error: 'The devices in this chat changed. Encrypt again.', code: 'stale-devices' }, await keyList(env, chat));
    keys = b.keys;
    if (kind === 'skey') { if (!b.skey || !idOk(b.skey.keyId, 16, 64)) return { status: 400, body: { error: 'Sender key id missing' } }; skey = { keyId: b.skey.keyId, n: null }; }
  } else if (b.skey && multiKind(chat.kind) && kind !== 'skey') {
    if (!idOk(b.skey.keyId, 16, 64) || !Number.isInteger(b.skey.n) || b.skey.n < 0 || b.skey.n > 0xffffffff) return { status: 400, body: { error: 'Invalid sender key' } };
    const sk = await env.DB.prepare('SELECT * FROM sender_keys WHERE chat_id = ? AND device_id = ? AND key_id = ?').bind(chat.id, dev.device_id, b.skey.keyId).first();
    // the key must be from this membership epoch (no one has left since) and must have reached every current device
    const missing = sk && sk.epoch === chat.epoch ? (await env.DB.prepare(`SELECT COUNT(*) AS n FROM (${COVERAGE}) cv WHERE NOT EXISTS (SELECT 1 FROM message_keys k WHERE k.message_id = ? AND k.device_id = cv.device_id)`).bind(chat.id, chat.id, sk.message_id).first()).n : -1;
    if (missing !== 0) return STALE({ error: 'Make and send a new sender key first.', code: 'stale-sender-key' }, await keyList(env, chat));
    skey = { keyId: b.skey.keyId, n: b.skey.n };
  } else return { status: 400, body: { error: multiKind(chat.kind) ? 'Send keys or a sender key' : 'A DM needs a key for every device' } };
  return { dev, keys, skey };
}
function keyInserts(env, msgId, keys) {
  const out = [];
  for (let i = 0; i < keys.length; i += 400) out.push(env.DB.prepare("INSERT INTO message_keys (message_id, device_id, wrapped) SELECT ?, json_extract(value, '$.device'), json_extract(value, '$.wrapped') FROM json_each(?)").bind(msgId, JSON.stringify(keys.slice(i, i + 400).map(k => ({ device: k.device, wrapped: k.wrapped })))));
  return out;
}

/* ---------- the admin panel's Messages page (bh-web-messages) ---------- */
const BANNED = 'Your account can’t send messages: an admin banned it from Messages. You can still read and leave your chats.';
const BAN_OK = /^\/v1\/msg\/(settings|prefs|report|backup|backup\/unlock|devices|identity)$|\/(read|mute|leave|prefs|accept|decline|block|ws-ticket|hide|delete)$/;
/* a public channel's post as text for the panel: public channels are signed, not encrypted (ct is the JSON in base64url) */
function plainPost(r) {
  if (r.kind === 'tomb' || !r.ciphertext) return { deleted: true };
  let j = null; try { j = JSON.parse(new TextDecoder().decode(unb64u(r.ciphertext))); } catch (e) { return { unreadable: true }; }
  const s = (v, n) => typeof v === 'string' ? v.slice(0, n) : '';
  return { text: s(j.text, 4000), poll: j.poll && typeof j.poll.q === 'string' ? { q: s(j.poll.q, 300), opts: Array.isArray(j.poll.opts) ? j.poll.opts.slice(0, 10).map(o => s(o, 100)) : [] } : null,
    file: j.file ? s(j.file.name, 200) || 'File' : null, img: !!j.img, voice: !!j.voice };
}
async function msgAdmin(env, p, m, body, user, { json, fail, now, q }) {
  const DB = env.DB, all = async (sql, ...a) => (await DB.prepare(sql).bind(...a).all()).results, one = async (sql, ...a) => (await DB.prepare(sql).bind(...a).first()) || {};
  if (p === '/v1/msg/admin/stats' && m === 'GET') {
    const day = 864e5, from = Math.floor(now / day) * day - 13 * day;
    const kinds = await all('SELECT kind, public, COUNT(*) AS n FROM chats GROUP BY kind, public'), k = (kind, pub) => kinds.filter(x => x.kind === kind && (pub == null || !!x.public === pub)).reduce((a, x) => a + x.n, 0);
    const per = await all("SELECT CAST(at / 86400000 AS INTEGER) AS d, COUNT(*) AS n FROM messages WHERE at >= ? AND kind IN ('msg', 'tomb') GROUP BY d", from);
    const days = Array.from({ length: 14 }, (_, i) => { const d = from / day + i; return { day: new Date(d * day).toISOString().slice(0, 10), n: (per.find(x => x.d === d) || {}).n || 0 }; });
    const live = await one('SELECT COUNT(*) AS n, COALESCE(SUM(size), 0) AS bytes FROM msg_blobs WHERE expires IS NULL OR expires > ?', now), old = await one('SELECT COUNT(*) AS n, COALESCE(SUM(size), 0) AS bytes FROM msg_blobs WHERE expires IS NOT NULL AND expires <= ?', now);
    const photos = await one('SELECT COUNT(*) AS n, COALESCE(SUM(size), 0) AS bytes FROM msg_blobs WHERE expires IS NULL'), refs = await one('SELECT COUNT(*) AS n, COALESCE(SUM(size), 0) AS bytes FROM msg_refs');
    const top = await all('SELECT uid, COUNT(*) AS files, SUM(size) AS bytes FROM msg_blobs WHERE expires IS NULL OR expires > ? GROUP BY uid ORDER BY bytes DESC LIMIT 10', now), h = await social.handles(env, top.map(x => x.uid));
    const rep = await one("SELECT COUNT(*) AS total, SUM(CASE WHEN status = 'open' THEN 1 ELSE 0 END) AS open FROM msg_reports");
    return json({ chats: { dm: k('dm'), group: k('group'), channelPrivate: k('channel', false), channelPublic: k('channel', true), saved: k('self'), total: kinds.reduce((a, x) => a + x.n, 0) },
      accounts: (await one('SELECT COUNT(*) AS n FROM msg_identities')).n || 0, devices: (await one('SELECT COUNT(*) AS n FROM devices WHERE revoked IS NULL')).n || 0,
      messages: { total: (await one("SELECT COUNT(*) AS n FROM messages WHERE kind = 'msg'")).n || 0, today: days[13].n, days },
      reports: { open: rep.open || 0, total: rep.total || 0 }, bans: await safe(async () => (await one('SELECT COUNT(*) AS n FROM msg_bans')).n || 0, null),
      storage: { files: live.n, bytes: live.bytes, photos: photos.n, photoBytes: photos.bytes, expired: old.n, expiredBytes: old.bytes, cloudRefs: refs.n, cloudRefBytes: refs.bytes, perPersonLimit: MAX_ATT_LIVE, ttlDays: ATT_TTL / 864e5,
        top: top.map(x => ({ uid: x.uid, handle: h[x.uid] || null, files: x.files, bytes: x.bytes })) } });
  }
  if (p === '/v1/msg/admin/channels' && m === 'GET') {
    const t = String(q('q') || '').trim().replace(/^@/, '').slice(0, 64), like = '%' + t.replace(/[%_\\]/g, c => '\\' + c) + '%';
    const rows = await all("SELECT c.id, c.handle, c.title, c.about, c.created, c.updated, (SELECT COUNT(*) FROM chat_members x WHERE x.chat_id = c.id) AS count, (SELECT COUNT(*) FROM messages y WHERE y.chat_id = c.id AND y.kind = 'msg') AS posts, (SELECT uid FROM chat_members o WHERE o.chat_id = c.id AND o.role = 'owner') AS owner FROM chats c WHERE c.kind = 'channel' AND c.public = 1 AND (?1 = '' OR c.handle LIKE ?2 ESCAPE '\\' OR c.title LIKE ?2 ESCAPE '\\') ORDER BY count DESC, c.updated DESC LIMIT 200", t, like);
    const h = await social.handles(env, rows.map(r => r.owner).filter(Boolean));
    return json({ channels: rows.map(r => ({ ...r, ownerHandle: h[r.owner] || null })) });
  }
  { const cm = p.match(/^\/v1\/msg\/admin\/channels\/([A-Za-z0-9_-]{8,64})(\/takedown)?$/); if (cm) {
    const c = await DB.prepare("SELECT * FROM chats WHERE id = ? AND kind = 'channel' AND public = 1").bind(cm[1]).first(); if (!c) return fail(404, 'No such public channel. Encrypted chats are never shown here.');
    if (!cm[2] && m === 'GET') {
      const posts = await all("SELECT id, kind, sender_uid, at, ciphertext, edited, views FROM messages WHERE chat_id = ? AND kind IN ('msg', 'tomb') ORDER BY seq DESC LIMIT 50", c.id), hs = await social.handles(env, [...new Set(posts.map(x => x.sender_uid))]);
      const owner = (await one("SELECT uid FROM chat_members WHERE chat_id = ? AND role = 'owner'", c.id)).uid || null, oh = owner ? await social.handles(env, [owner]) : {};
      return json({ channel: { id: c.id, handle: c.handle, title: c.title, about: c.about, created: c.created, updated: c.updated, owner, ownerHandle: oh[owner] || null, count: (await one('SELECT COUNT(*) AS n FROM chat_members WHERE chat_id = ?', c.id)).n, posts: (await one("SELECT COUNT(*) AS n FROM messages WHERE chat_id = ? AND kind = 'msg'", c.id)).n },
        posts: posts.map(x => ({ id: x.id, at: x.at, sender: x.sender_uid, handle: hs[x.sender_uid] || null, edited: x.edited || null, views: x.views || 0, ...plainPost(x) })) });
    }
    if (cm[2] && m === 'POST') {
      const ids = (await all('SELECT id FROM messages WHERE chat_id = ?', c.id)).map(x => x.id), keys = (await all('SELECT key FROM msg_blobs WHERE chat_id = ?', c.id)).map(x => x.key), members = (await one('SELECT COUNT(*) AS n FROM chat_members WHERE chat_id = ?', c.id)).n;
      const J = JSON.stringify(ids), st = [];
      for (const t of ['message_keys', 'chat_pins', 'msg_hidden']) st.push(DB.prepare('DELETE FROM ' + t + ' WHERE message_id IN (SELECT value FROM json_each(?))').bind(J));
      for (const t of ['messages', 'chat_members', 'chat_invites', 'chat_bans', 'msg_blobs', 'msg_refs', 'sender_keys', 'ws_tickets']) st.push(DB.prepare('DELETE FROM ' + t + ' WHERE chat_id = ?').bind(c.id));
      st.push(DB.prepare('DELETE FROM chats WHERE id = ?').bind(c.id));
      await DB.batch(st); if (keys.length && env.FILES) await env.FILES.delete(keys);
      await fanout(env, c.id, { t: 'chat' });
      await audit(env, user, 'msg-channel-takedown', '@' + c.handle, { id: c.id, title: c.title, members, posts: ids.length, reason: String(body.reason || '').slice(0, 500) || null });
      return json({ ok: true, removed: { posts: ids.length, files: keys.length, members } });
    }
    return fail(404, 'Not found');
  } }
  if (p === '/v1/msg/admin/bans' && m === 'GET') {
    const rows = await safe(() => all('SELECT * FROM msg_bans ORDER BY at DESC LIMIT 500'), null); if (!rows) return fail(500, 'Apply migration 028 (migrations-028-msg-bans.sql) first');
    const h = await social.handles(env, rows.map(r => r.uid)); return json({ bans: rows.map(r => ({ uid: r.uid, handle: h[r.uid] || null, reason: r.reason || null, at: r.at, by: r.by_email || null })) });
  }
  if (p === '/v1/msg/admin/bans' && m === 'POST') {
    const who = await resolve(env, String(body.who || '').trim()); if (!who) return fail(404, 'No such account. Use @username or the account ID.');
    if (who === user.uid) return fail(400, 'You can’t ban yourself');
    try { await DB.prepare('INSERT INTO msg_bans (uid, by_uid, by_email, reason, at) VALUES (?, ?, ?, ?, ?) ON CONFLICT(uid) DO UPDATE SET reason = excluded.reason, by_uid = excluded.by_uid, by_email = excluded.by_email, at = excluded.at').bind(who, user.uid, user.email || null, String(body.reason || '').slice(0, 500) || null, now).run(); }
    catch (e) { if (/msg_bans/.test(String(e && e.message))) return fail(500, 'Apply migration 028 (migrations-028-msg-bans.sql) first'); throw e; }
    await audit(env, user, 'msg-ban', who, { reason: body.reason || null }); return json({ ok: true, uid: who });
  }
  { const bm = p.match(/^\/v1\/msg\/admin\/bans\/([A-Za-z0-9_-]{1,128})\/lift$/); if (bm && m === 'POST') {
    const r = await safe(() => DB.prepare('DELETE FROM msg_bans WHERE uid = ?').bind(bm[1]).run(), null); if (!r) return fail(500, 'Apply migration 028 (migrations-028-msg-bans.sql) first');
    if (!r.meta.changes) return fail(404, 'That account isn’t banned'); await audit(env, user, 'msg-unban', bm[1], null); return json({ ok: true });
  } }
  return null;
}

/* ---------- routes ---------- */
/* a file shared from a cloud: playing gets the sender's MP3 streaming copy (s:<key>) when there is one; dl always gets the original, as a download. Range requests work (video seeks). */
async function serveRef(env, row, dl, rg, fail) {
    /* bh-stream: playing gets the sender's MP3 streaming copy (s:<key>) when there is one; ?dl=1 always gets the original, as a download */
    let key = `users/${row.uid}/files/${row.file_key}`, head = null, stream = false;
    if (!dl && env.FILES && !/^s:/.test(row.file_key)) { const sk = `users/${row.uid}/files/s:${row.file_key}`; head = await env.FILES.head(sk); if (head) { key = sk; stream = true; } }
    if (!head) head = env.FILES && await env.FILES.head(key); if (!head) return fail(410, 'The sender removed this file from their cloud.');
    const type = stream ? 'audio/mpeg' : mediaType(head.httpMetadata && head.httpMetadata.contentType), safe = { 'x-content-type-options': 'nosniff', 'content-security-policy': "default-src 'none'; sandbox", 'accept-ranges': 'bytes', 'cache-control': 'private, max-age=300', 'access-control-allow-origin': '*', ...(dl ? { 'content-disposition': 'attachment; filename*=UTF-8\'\'' + encodeURIComponent(row.name || 'file') } : {}) };
    const R = parseRange(rg, head.size); if (R) { const size = head.size, { start, end } = R; if (R.bad) return new Response(null, { status: 416, headers: { ...safe, 'content-range': `bytes */${size}` } });
      const part = await env.FILES.get(key, { range: { offset: start, length: end - start + 1 } }); return new Response(part.body, { status: 206, headers: { ...safe, 'content-type': type, 'content-range': `bytes ${start}-${end}/${size}`, 'content-length': String(end - start + 1) } }); }
    const obj = await env.FILES.get(key); return new Response(obj.body, { headers: { ...safe, 'content-type': type, 'content-length': String(obj.size) } });
}
export async function msgRoute(req, env, p, m, { firebaseUser, isAdmin, json, fail }) {
  if (!p.startsWith('/v1/msg/')) return null;
  const url = new URL(req.url), q = k => url.searchParams.get(k);
  /* a short signed link to one file shared from someone's cloud (an <video> or a download can't send a sign-in header); made by GET .../ref/:ref/link for a member of the chat */
  { const rl = p.match(/^\/v1\/msg\/rl\/([A-Za-z0-9_-]{20,400})\.([A-Za-z0-9_-]{20,100})$/); if (rl && (m === 'GET' || m === 'HEAD')) {
    let x = null; try { if (await crypto.subtle.verify('HMAC', await refMac(env), unb64u(rl[2]), utf8(rl[1]))) x = JSON.parse(new TextDecoder().decode(unb64u(rl[1]))); } catch (e) { }
    if (!x || !(x.e > Date.now()) || typeof x.r !== 'string') return fail(403, 'This link has expired. Open the chat again.');
    const row = await env.DB.prepare('SELECT * FROM msg_refs WHERE id = ?').bind(x.r).first(); if (!row) return fail(404, 'No such file');
    return serveRef(env, row, q('dl') === '1', req.headers.get('range'), fail); } }
  const sock = p.match(/^\/v1\/msg\/chats\/([^/]+)\/ws$/);
  /* a browser WebSocket can't send headers. bh-sec3: it gets a ticket first (POST /v1/msg/chats/:id/ws-ticket {device}, signed
     in as usual) and connects with ?t=<ticket>: single use, one minute, for that chat and device only, so no sign-in token ends
     up in URLs or logs. ?token= (the old way) still works for one release, then goes. */
  let user = null, ticket = null;
  if (sock && q('t')) { ticket = await env.DB.prepare('DELETE FROM ws_tickets WHERE ticket = ? AND expires > ? RETURNING uid, chat_id, device').bind(String(q('t')).slice(0, 100), Date.now()).first();
    if (!ticket || ticket.chat_id !== sock[1] || ticket.device !== q('device')) return fail(401, 'Sign in first'); user = { uid: ticket.uid, ticket: true }; }
  else user = await firebaseUser(sock && q('token') ? new Request(req.url, { headers: { authorization: 'Bearer ' + q('token') } }) : req, env); // DEPRECATED ?token=: remove in the release after next
  if (!user) return fail(401, 'Sign in first');
  if (user.ticket && !(sock && m === 'GET')) return fail(401, 'Sign in first');
  const uid = user.uid, now = Date.now(), DB = env.DB;
  const limited = async action => { const s = await overLimit(env, uid, action); return s ? json({ error: 'Too many requests. Wait a moment and try again.', retryAfter: s }, 429) : null; };
  if (!(m === 'POST' && /\/(messages|typing)$/.test(p))) { const l = await limited('other'); if (l) return l; } // sending and typing have their own limits
  const body = (m === 'POST' || m === 'PUT') && !/\/att$/.test(p) ? await readObj(req) : {};
  /* bh-web-messages: an account an admin banned from Messages can read, leave and tidy up, but not send, start, join or upload */
  const banned = () => safe(async () => !!(await DB.prepare('SELECT 1 FROM msg_bans WHERE uid = ?').bind(uid).first()), false);
  if ((m === 'POST' || m === 'PUT') && !p.startsWith('/v1/msg/admin/') && !BAN_OK.test(p) && await banned()) return json({ error: BANNED, code: 'msg-banned' }, 403);

  /* identity and devices */
  if (p === '/v1/msg/identity' && m === 'GET') return json({ identity: identityOut(await getIdentity(env, uid)), ...(await banned() ? { banned: true, bannedText: BANNED } : {}) });
  if (p === '/v1/msg/identity' && m === 'POST') {
    if (!jwkOk(body.ecdh) || !jwkOk(body.sign)) return fail(400, 'Bad keys');
    try { await importPublicKeys({ id: '@' + uid, ecdh: pubJwk(body.ecdh), sign: pubJwk(body.sign) }); } catch (e) { return fail(400, 'Bad keys'); }
    const have = await getIdentity(env, uid);
    if (have && !body.reset) return json({ error: 'You already have message keys', identity: identityOut(have) }, 409);
    { const l = await limited('identity'); if (l) return l; }
    const st = [DB.prepare('INSERT INTO msg_identities (uid, ecdh_pub, sign_pub, created) VALUES (?, ?, ?, ?) ON CONFLICT(uid) DO UPDATE SET ecdh_pub = excluded.ecdh_pub, sign_pub = excluded.sign_pub, created = excluded.created').bind(uid, JSON.stringify(pubJwk(body.ecdh)), JSON.stringify(pubJwk(body.sign)), now)];
    if (have) st.push( // a reset: old devices were certified by the old identity, the old backup holds the old key, and group sender keys must be replaced
      DB.prepare('UPDATE devices SET revoked = ? WHERE uid = ? AND revoked IS NULL').bind(now, uid),
      DB.prepare('DELETE FROM key_backups WHERE uid = ?').bind(uid),
      DB.prepare('UPDATE chats SET epoch = epoch + 1, updated = ? WHERE id IN (SELECT chat_id FROM chat_members WHERE uid = ?)').bind(now, uid));
    await DB.batch(st);
    return json({ identity: identityOut(await getIdentity(env, uid)), reset: !!have });
  }
  { const km = p.match(/^\/v1\/msg\/keys\/([^/]+)$/); if (km && m === 'GET') {
    const who = await resolve(env, decodeURIComponent(km[1])); const idr = who && await getIdentity(env, who); if (!idr) return fail(404, "This person has not set up messages");
    const devs = (await DB.prepare('SELECT * FROM devices WHERE uid = ? ORDER BY created').bind(who).all()).results;
    return json({ uid: who, identity: identityOut(idr), devices: devs.map(d => deviceOut(d, who === uid)) });
  } }
  if (p === '/v1/msg/devices' && m === 'GET') return json({ devices: (await DB.prepare('SELECT * FROM devices WHERE uid = ? ORDER BY created').bind(uid).all()).results.map(d => deviceOut(d, true)) });
  if (p === '/v1/msg/devices' && m === 'POST') {
    const idr = await getIdentity(env, uid); if (!idr) return fail(400, 'Set up your message keys first');
    if (!idOk(body.id, 16, 64) || !jwkOk(body.ecdh) || !jwkOk(body.sign) || !isB64u(body.cert, 200)) return fail(400, 'Bad device');
    const dpub = { id: body.id, ecdh: pubJwk(body.ecdh), sign: pubJwk(body.sign) };
    try { await importPublicKeys(dpub); } catch (e) { return fail(400, 'Bad keys'); }
    if (!(await verifyDevice(identityOut(idr), dpub, body.cert))) return fail(400, "This device isn't signed by your message keys");
    const have = await DB.prepare('SELECT * FROM devices WHERE device_id = ?').bind(body.id).first();
    if (have && (have.uid !== uid || have.revoked || have.ecdh_pub !== JSON.stringify(dpub.ecdh) || have.sign_pub !== JSON.stringify(dpub.sign))) return fail(409, 'That device id is taken; make new device keys');
    if (!have) {
      { const l = await limited('device'); if (l) return l; }
      const n = (await DB.prepare('SELECT COUNT(*) AS n FROM devices WHERE uid = ? AND revoked IS NULL').bind(uid).first()).n;
      if (n >= MAX_DEVICES) return fail(409, `You can have ${MAX_DEVICES} devices. Remove one first.`);
      await DB.prepare('INSERT INTO devices (device_id, uid, ecdh_pub, sign_pub, cert, name, created, last_seen) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').bind(body.id, uid, JSON.stringify(dpub.ecdh), JSON.stringify(dpub.sign), body.cert, String(body.name || '').slice(0, 60), now, now).run();
      await DB.prepare('UPDATE chats SET updated = ? WHERE id IN (SELECT chat_id FROM chat_members WHERE uid = ?)').bind(now, uid).run();
    } else if (body.name != null) await DB.prepare('UPDATE devices SET name = ? WHERE device_id = ?').bind(String(body.name).slice(0, 60), body.id).run();
    return json({ device: deviceOut(await DB.prepare('SELECT * FROM devices WHERE device_id = ?').bind(body.id).first(), true) });
  }
  { const dm = p.match(/^\/v1\/msg\/devices\/([^/]+)$/); if (dm && m === 'DELETE') {
    const r = await DB.prepare('UPDATE devices SET revoked = ? WHERE device_id = ? AND uid = ? AND revoked IS NULL').bind(now, decodeURIComponent(dm[1]), uid).run();
    if (!r.meta.changes) return fail(404, 'No such device');
    await DB.prepare('UPDATE chats SET updated = ? WHERE id IN (SELECT chat_id FROM chat_members WHERE uid = ?)').bind(now, uid).run();
    return json({ ok: true });
  } }

  /* PIN backup */
  if (p === '/v1/msg/backup' && m === 'PUT') {
    if (!(await getIdentity(env, uid))) return fail(400, 'Set up your message keys first');
    if (!isB64u(body.blob, 8000) || !isB64u(body.secret, 43) || unb64u(body.secret).length !== 32 || !isB64u(body.verifier, 43) || !isB64u(body.vsalt, 43)) return fail(400, 'Bad backup');
    const iter = body.iter | 0; if (iter < 100000 || iter > 10000000) return fail(400, 'Bad backup');
    await DB.prepare('INSERT INTO key_backups (uid, blob, server_secret, verifier, vsalt, iter, tries, locked, updated) VALUES (?, ?, ?, ?, ?, ?, 0, 0, ?) ON CONFLICT(uid) DO UPDATE SET blob = excluded.blob, server_secret = excluded.server_secret, verifier = excluded.verifier, vsalt = excluded.vsalt, iter = excluded.iter, tries = 0, locked = 0, updated = excluded.updated')
      .bind(uid, body.blob, await sealSecret(env, body.secret), await verifierHash(env, body.verifier), body.vsalt, iter, now).run();
    return json({ ok: true });
  }
  if (p === '/v1/msg/backup' && m === 'GET') {
    const b = await DB.prepare('SELECT vsalt, iter, tries, locked, updated FROM key_backups WHERE uid = ?').bind(uid).first();
    return json(b ? { exists: true, vsalt: b.vsalt, iter: b.iter, triesLeft: b.locked ? 0 : MAX_PIN_TRIES - b.tries, locked: !!b.locked, updated: b.updated } : { exists: false });
  }
  if (p === '/v1/msg/backup' && m === 'DELETE') { await DB.prepare('DELETE FROM key_backups WHERE uid = ?').bind(uid).run(); return json({ ok: true }); }
  if (p === '/v1/msg/backup/unlock' && m === 'POST') {
    { const l = await limited('unlock'); if (l) return l; }
    if (!isB64u(body.verifier, 43)) return fail(400, 'PIN check missing');
    const row = await DB.prepare('SELECT * FROM key_backups WHERE uid = ?').bind(uid).first(); if (!row) return fail(404, 'No backup');
    // take a try first, atomically, so guesses sent in parallel can't go past the limit
    const r = await pinCheck(env, uid, body.verifier, row);
    if (r.ok) return json({ blob: row.blob, secret: await openSecret(env, row.server_secret) });
    if (r.noTry) return json({ error: 'Too many wrong PINs. The backup is locked; reset your message keys to start again.', locked: true, triesLeft: 0 }, 423);
    return json({ error: 'Wrong PIN', triesLeft: r.triesLeft, locked: r.locked }, 403);
  }

  /* settings, badge, reports */
  if (p === '/v1/msg/settings' && m === 'GET') return json(await msgSettings(env, uid));
  if (p === '/v1/msg/settings' && (m === 'PUT' || m === 'POST')) {
    /* fwd (bh-social-tg): whether forwarded copies of my messages may name me. The server only stores the choice for my devices;
       my app puts it inside each message it encrypts, and the forwarding app honours it (a courtesy, like Telegram's) */
    if (body.fwd !== undefined && !['everyone', 'nobody'].includes(body.fwd)) return fail(400, 'Pick everyone or nobody');
    if (body.allow === undefined && body.fwd !== undefined) body.allow = (await msgSettings(env, uid)).allow;
    if (!['everyone', 'following', 'friends', 'nobody'].includes(body.allow)) return fail(400, 'Pick everyone, following, friends or nobody');
    const fwd = body.fwd !== undefined ? body.fwd : (await msgSettings(env, uid)).fwd;
    await DB.prepare('INSERT INTO msg_settings (uid, allow, fwd) VALUES (?, ?, ?) ON CONFLICT(uid) DO UPDATE SET allow = excluded.allow, fwd = excluded.fwd').bind(uid, body.allow, fwd).run(); return json({ allow: body.allow, fwd });
  }
  /* bh-social-tg: chat folders, encrypted on the device (the server keeps an opaque blob) */
  if (p === '/v1/msg/prefs' && m === 'GET') { const r = await DB.prepare('SELECT blob, updated FROM msg_prefs WHERE uid = ?').bind(uid).first(); return json(r ? { blob: r.blob, updated: r.updated } : { blob: null, updated: null }); }
  if (p === '/v1/msg/prefs' && (m === 'PUT' || m === 'POST')) {
    { const l = await limited('prefs'); if (l) return l; }
    if (!isB64u(body.blob, MAX_PREFS)) return fail(400, 'Send your folders encrypted, as base64url');
    await DB.prepare('INSERT INTO msg_prefs (uid, blob, updated) VALUES (?, ?, ?) ON CONFLICT(uid) DO UPDATE SET blob = excluded.blob, updated = excluded.updated').bind(uid, body.blob, now).run();
    return json({ ok: true, updated: now });
  }
  if (p === '/v1/msg/limits' && m === 'GET') return json(limitFor(await cloudAccount(env, uid), env));
  if (p === '/v1/msg/unread' && m === 'GET') {
    const r = await DB.prepare(`SELECT
        (SELECT COUNT(*) FROM chat_members me JOIN messages x ON x.chat_id = me.chat_id AND x.seq > me.last_read AND x.seq > me.joined_seq AND x.kind = 'msg' AND x.sender_uid != me.uid WHERE me.uid = ? AND me.state = 'inbox' AND me.muted = 0) AS unread,
        (SELECT COUNT(*) FROM chat_members WHERE uid = ? AND state = 'request') AS requests`).bind(uid, uid).first();
    return json({ unread: r.unread, requests: r.requests });
  }
  if (p === '/v1/msg/report' && m === 'POST') {
    const chat = await membership(env, body.chatId, uid); if (!chat) return fail(404, 'No such chat');
    { const l = await limited('report'); if (l) return l; }
    const msgs = Array.isArray(body.messages) ? body.messages.slice(0, 50).map(x => ({ id: String(x && x.id || '').slice(0, 64), sender: String(x && x.sender || '').slice(0, 128), at: +(x && x.at) || null, text: String(x && x.text || '').slice(0, 4000) })) : [];
    /* bh-sec3: each reported message must be a real message in this chat; what the server knows about it (sender, device, time,
       its signature and a hash of its ciphertext) is kept with the report, and the sender and time come from there, not the reporter */
    const server = [];
    for (const x of msgs) { const row = await DB.prepare("SELECT id, seq, kind, sender_uid, sender_device, at, sig, ciphertext, edited, deleted FROM messages WHERE id = ? AND chat_id = ?").bind(x.id, chat.id).first();
      if (!row) return fail(400, 'Some of those messages are not in this chat');
      server.push({ id: row.id, seq: row.seq, kind: row.kind, sender: row.sender_uid, device: row.sender_device, at: row.at, sig: row.sig || null, ctHash: row.ciphertext ? b64u(await crypto.subtle.digest('SHA-256', utf8(row.ciphertext))) : null, edited: row.edited || null, deleted: row.deleted || null });
      x.sender = row.sender_uid; x.at = row.at; }
    let who = await resolve(env, body.who) || (msgs.find(x => x.sender && x.sender !== uid) || {}).sender || null;
    if (who && !(await DB.prepare('SELECT 1 FROM chat_members WHERE chat_id = ? AND uid = ?').bind(chat.id, who).first()) && !server.some(x => x.sender === who)) return fail(400, 'That person is not in this chat');
    const r = await DB.prepare('INSERT INTO msg_reports (reporter, chat_id, reported_uid, reason, payload, at) VALUES (?, ?, ?, ?, ?, ?) RETURNING id').bind(uid, chat.id, who, String(body.reason || '').slice(0, 500), JSON.stringify({ messages: msgs, server }), now).first();
    return json({ ok: true, id: r.id });
  }
  if (p.startsWith('/v1/msg/admin/')) {
    if (!isAdmin(user, env)) return fail(403, 'Admins only');
    if (p === '/v1/msg/admin/reports' && m === 'GET') return json({ reports: (await DB.prepare('SELECT * FROM msg_reports ORDER BY at DESC LIMIT 200').all()).results.map(r => ({ ...r, payload: JSON.parse(r.payload) })) });
    const ar = p.match(/^\/v1\/msg\/admin\/reports\/(\d+)$/);
    if (ar && m === 'POST') { await DB.prepare('UPDATE msg_reports SET status = ? WHERE id = ?').bind(['open', 'done', 'dismissed'].includes(body.status) ? body.status : 'done', +ar[1]).run(); return json({ ok: true }); }
    const ad = await msgAdmin(env, p, m, body, user, { json, fail, now, q }); if (ad) return ad;
    return fail(404, 'Not found');
  }

  /* bh-social-tg: joining a group or channel by invite link, or a public channel by its @handle. Joining is your own choice, so it
     goes straight to your chats (no request); bans and blocks (with the owner) still apply. A new member of an end-to-end encrypted
     chat can read only what is sent after they join (nothing older was encrypted to their devices); a public channel shows its history. */
  const joinChat = async c => {
    if (!(await getIdentity(env, uid))) return { status: 400, error: 'Set up your message keys first' };
    if (await DB.prepare('SELECT 1 FROM chat_members WHERE chat_id = ? AND uid = ?').bind(c.id, uid).first()) { await DB.prepare("UPDATE chat_members SET state = 'inbox' WHERE chat_id = ? AND uid = ? AND state != 'inbox'").bind(c.id, uid).run(); return { already: true }; }
    const what = c.kind === 'channel' ? 'channel' : 'group';
    if (await DB.prepare('SELECT 1 FROM chat_bans WHERE chat_id = ? AND uid = ?').bind(c.id, uid).first()) return { status: 403, error: `An admin removed you from this ${what}. You can join again only if they let you back in.` };
    const owner = (await DB.prepare("SELECT uid FROM chat_members WHERE chat_id = ? AND role = 'owner'").bind(c.id).first() || {}).uid;
    if (owner && await social.isBlocked(env, uid, owner)) return { status: 403, error: `You can't join this ${what}` };
    const n = (await DB.prepare('SELECT COUNT(*) AS n FROM chat_members WHERE chat_id = ?').bind(c.id).first()).n;
    if (n >= (c.public ? MAX_PUBLIC : MAX_MEMBERS)) return { status: 409, error: `This ${what} is full` };
    await DB.prepare("INSERT INTO chat_members (chat_id, uid, role, state, joined, joined_seq, invited_by) SELECT ?, ?, 'member', 'inbox', ?, CASE WHEN public = 1 THEN 0 ELSE ver END, NULL FROM chats WHERE id = ?").bind(c.id, uid, now, c.id).run();
    await DB.prepare('UPDATE chats SET updated = ? WHERE id = ?').bind(now, c.id).run(); await fanout(env, c.id, { t: 'members', added: [uid] });
    return { joined: true };
  };
  const cardOf = async (c, extra) => ({ kind: c.kind, public: !!c.public, handle: c.public ? c.handle : null, title: c.public ? c.title : null, about: c.public ? c.about : null, photo: c.public && c.photo ? safeJson(c.photo) : null,
    count: (await DB.prepare('SELECT COUNT(*) AS n FROM chat_members WHERE chat_id = ?').bind(c.id).first()).n, member: !!(await DB.prepare('SELECT 1 FROM chat_members WHERE chat_id = ? AND uid = ?').bind(c.id, uid).first()), ...extra });
  { const jm = p.match(/^\/v1\/msg\/join\/([A-Za-z0-9_-]{8,40})$/); if (jm && (m === 'GET' || m === 'POST')) {
    { const l = await limited('join'); if (l) return l; }
    const inv = await DB.prepare('SELECT * FROM chat_invites WHERE code = ?').bind(jm[1]).first(), c = inv && await DB.prepare('SELECT * FROM chats WHERE id = ?').bind(inv.chat_id).first();
    if (!inv || !c) return fail(404, "This invite link doesn't work. Ask for a new one.");
    if (inv.revoked) return fail(410, 'This invite link was turned off. Ask for a new one.');
    if (inv.expires && now > inv.expires) return fail(410, 'This invite link has expired. Ask for a new one.');
    if (m === 'GET') return json({ card: await cardOf(c, { preview: inv.preview ? safeJson(inv.preview) : null, expires: inv.expires || null }) });
    const r = await joinChat(c); if (r.status) return fail(r.status, r.error);
    if (r.joined) await DB.prepare('UPDATE chat_invites SET uses = uses + 1 WHERE code = ?').bind(inv.code).run();
    return json({ chat: (await chatList(env, uid, { ids: [c.id] }))[0], already: !!r.already });
  } }
  { const chm = p.match(/^\/v1\/msg\/channels\/@?([A-Za-z0-9_]{1,40})(\/join)?$/); if (chm && ((m === 'GET' && !chm[2]) || (m === 'POST' && chm[2]))) {
    if (m === 'POST') { const l = await limited('join'); if (l) return l; }
    const c = await DB.prepare("SELECT * FROM chats WHERE handle = ? COLLATE NOCASE AND kind = 'channel' AND public = 1").bind(chm[1]).first(); if (!c) return fail(404, 'There is no public channel with that name');
    if (m === 'GET') return json({ card: await cardOf(c) });
    const r = await joinChat(c); if (r.status) return fail(r.status, r.error);
    return json({ chat: (await chatList(env, uid, { ids: [c.id] }))[0], already: !!r.already });
  } }

  /* chats */
  if (p === '/v1/msg/chats' && m === 'GET') {
    const device = q('device'); if (device && !(await myDevice(env, uid, device))) return fail(403, 'Register this device first');
    if (device) await DB.prepare('UPDATE devices SET last_seen = ? WHERE device_id = ?').bind(now, device).run();
    return json({ chats: await chatList(env, uid, { box: q('box') || 'inbox', since: +q('since') || 0, device }), now });
  }
  if (p === '/v1/msg/chats' && m === 'POST') {
    if (!(await getIdentity(env, uid))) return fail(400, 'Set up your message keys first');
    { const l = await limited('chat'); if (l) return l; }
    if (body.kind === 'dm') {
      const other = await resolve(env, body.with); if (!other || other === uid) return fail(400, 'Select a recipient');
      if (!(await getIdentity(env, other))) return fail(404, "This person has not set up messages");
      if (await social.isBlocked(env, uid, other)) return fail(403, "You can't message this person");
      const dmKey = [uid, other].sort().join('|'), have = await DB.prepare('SELECT id FROM chats WHERE dm_key = ?').bind(dmKey).first();
      if (have) { await DB.prepare("UPDATE chat_members SET state = 'inbox' WHERE chat_id = ? AND uid = ? AND state IN ('hidden', 'declined')").bind(have.id, uid).run(); return json({ chat: (await chatList(env, uid, { ids: [have.id] }))[0], existing: true }); }
      const where = await gate(env, uid, other); if (!where) return fail(403, "This person does not accept messages from you");
      const id = rid(12);
      await DB.batch([
        DB.prepare("INSERT INTO chats (id, kind, created_by, created, dm_key, updated) VALUES (?, 'dm', ?, ?, ?, ?)").bind(id, uid, now, dmKey, now),
        DB.prepare("INSERT INTO chat_members (chat_id, uid, role, state, joined, invited_by) VALUES (?, ?, 'member', 'inbox', ?, NULL), (?, ?, 'member', ?, ?, ?)").bind(id, uid, now, id, other, where, now, uid)]);
      return json({ chat: (await chatList(env, uid, { ids: [id] }))[0] });
    }
    if (body.kind === 'group') {
      const list = Array.isArray(body.members) ? body.members.slice(0, MAX_MEMBERS * 2) : [];
      if (body.nameEnc != null && !isB64u(body.nameEnc, 4000)) return fail(400, 'Invalid group name');
      const add = [], skipped = [];
      for (const who of list) {
        const u = await resolve(env, who);
        if (!u || u === uid || add.some(a => a.uid === u)) { if (u !== uid) skipped.push({ who, reason: 'unknown' }); continue; }
        if (!(await getIdentity(env, u))) { skipped.push({ who, reason: 'no-keys' }); continue; }
        const where = await gate(env, uid, u); if (!where) { skipped.push({ who, reason: 'not-allowed' }); continue; }
        if (add.length >= MAX_MEMBERS - 1) { skipped.push({ who, reason: 'full' }); continue; }
        add.push({ uid: u, where });
      }
      const id = rid(12);
      await DB.batch([
        DB.prepare("INSERT INTO chats (id, kind, name_enc, created_by, created, updated) VALUES (?, 'group', ?, ?, ?, ?)").bind(id, body.nameEnc || null, uid, now, now),
        DB.prepare("INSERT INTO chat_members (chat_id, uid, role, state, joined) VALUES (?, ?, 'owner', 'inbox', ?)").bind(id, uid, now),
        ...add.map(a => DB.prepare("INSERT INTO chat_members (chat_id, uid, role, state, joined, invited_by) VALUES (?, ?, 'member', ?, ?, ?)").bind(id, a.uid, a.where, now, uid))]);
      return json({ chat: (await chatList(env, uid, { ids: [id] }))[0], skipped });
    }
    /* bh-social-tg: Saved Messages, a chat with yourself (end-to-end encrypted to your own devices) */
    if (body.kind === 'self') {
      const key = 'self|' + uid, have = await DB.prepare('SELECT id FROM chats WHERE dm_key = ?').bind(key).first();
      if (have) { await DB.prepare("UPDATE chat_members SET state = 'inbox' WHERE chat_id = ? AND uid = ?").bind(have.id, uid).run(); return json({ chat: (await chatList(env, uid, { ids: [have.id] }))[0], existing: true }); }
      const id = rid(12);
      await DB.batch([DB.prepare("INSERT INTO chats (id, kind, created_by, created, dm_key, updated) VALUES (?, 'self', ?, ?, ?, ?)").bind(id, uid, now, key, now),
        DB.prepare("INSERT INTO chat_members (chat_id, uid, role, state, joined) VALUES (?, ?, 'owner', 'inbox', ?)").bind(id, uid, now)]);
      return json({ chat: (await chatList(env, uid, { ids: [id] }))[0] });
    }
    /* channels: a private channel is end-to-end encrypted like a group (people join by invite link, up to MAX_MEMBERS); a public one
       has an @handle anyone can find and join, and is NOT end-to-end encrypted (see TG: channels). The kind is fixed when it's made. */
    if (body.kind === 'channel') {
      const pub = !!body.public; let handle = null, title = null, about = null;
      if (pub) {
        handle = String(body.handle || '').trim().replace(/^@/, '');
        if (!HANDLE_RE.test(handle)) return fail(400, 'Pick a username for the channel: 5 to 32 letters, digits or _, starting with a letter');
        if (await DB.prepare('SELECT 1 FROM chats WHERE handle = ? COLLATE NOCASE').bind(handle).first() || await social.getUidByHandle(env, handle)) return fail(409, 'That username is taken');
        title = clean(body.title, 64); about = clean(body.about, 500, true); if (!title) return fail(400, 'Name the channel');
      } else if (body.nameEnc != null && !isB64u(body.nameEnc, 4000)) return fail(400, 'Invalid channel name');
      const id = rid(12);
      try { await DB.batch([
        DB.prepare("INSERT INTO chats (id, kind, name_enc, created_by, created, updated, public, handle, title, about) VALUES (?, 'channel', ?, ?, ?, ?, ?, ?, ?, ?)").bind(id, pub ? null : body.nameEnc || null, uid, now, now, pub ? 1 : 0, handle, title, about || null),
        DB.prepare("INSERT INTO chat_members (chat_id, uid, role, state, joined) VALUES (?, ?, 'owner', 'inbox', ?)").bind(id, uid, now)]); }
      catch (e) { if (/UNIQUE/i.test(String(e && e.message))) return fail(409, 'That username is taken'); throw e; }
      return json({ chat: (await chatList(env, uid, { ids: [id] }))[0] });
    }
    return fail(400, 'kind must be dm, group, self or channel');
  }

  const cm = p.match(/^\/v1\/msg\/chats\/([A-Za-z0-9_-]+)(\/.*)?$/); if (!cm) return fail(404, 'Not found');
  const chat = await membership(env, cm[1], uid); if (!chat) return fail(404, 'No such chat'); // members only, and nobody learns a chat exists
  const sub = cm[2] || '', isGroup = multiKind(chat.kind), isAdminRole = chat.role === 'owner' || chat.role === 'admin'; /* a channel is a group where only admins post */
  const touch = () => DB.prepare('UPDATE chats SET updated = ? WHERE id = ?').bind(now, chat.id).run();

  if (sub === '/ws-ticket' && m === 'POST') {
    const device = String(body.device || ''); if (!(await myDevice(env, uid, device))) return fail(403, 'Register this device first');
    const t = b64u(crypto.getRandomValues(new Uint8Array(24))); await DB.prepare('INSERT INTO ws_tickets (ticket, uid, chat_id, device, expires) VALUES (?, ?, ?, ?, ?)').bind(t, uid, chat.id, device, now + 60e3).run();
    return json({ ticket: t, expires: now + 60e3, url: `/v1/msg/chats/${chat.id}/ws?t=${encodeURIComponent(t)}&device=${encodeURIComponent(device)}` });
  }
  if (sub === '/ws' && m === 'GET') {
    if ((req.headers.get('upgrade') || '').toLowerCase() !== 'websocket') return fail(426, 'Open this as a WebSocket');
    if (!env.CHATS) return fail(503, 'Live updates are off; poll /v1/msg/chats instead');
    const device = q('device'); if (!(await myDevice(env, uid, device))) return fail(403, 'Register this device first');
    // the original request goes on (it carries the upgrade); who and which device are set here, never by the client
    return env.CHATS.get(env.CHATS.idFromName(chat.id)).fetch(new Request(`https://chat/connect?uid=${encodeURIComponent(uid)}&device=${encodeURIComponent(device)}&chat=${chat.id}`, req));
  }
  if (sub === '' && m === 'GET') {
    const device = q('device'); if (device && !(await myDevice(env, uid, device))) return fail(403, 'Register this device first');
    return json({ chat: (await chatList(env, uid, { ids: [chat.id], device }))[0] });
  }
  if (sub === '/keys' && m === 'GET') return json(await keyList(env, chat, uid));

  /* membership */
  if (sub === '/members' && m === 'POST') {
    if (!isGroup) return fail(400, "You can't add people to a DM; start a group");
    if (!isAdminRole) return fail(403, 'Only admins can add people');
    { const l = await limited('member'); if (l) return l; }
    let count = (await DB.prepare('SELECT COUNT(*) AS n FROM chat_members WHERE chat_id = ?').bind(chat.id).first()).n;
    const added = [], skipped = [];
    for (const who of (Array.isArray(body.add) ? body.add : []).slice(0, MAX_MEMBERS)) {
      const u = await resolve(env, who);
      if (!u || u === uid) { skipped.push({ who, reason: 'unknown' }); continue; }
      if (await DB.prepare('SELECT 1 FROM chat_members WHERE chat_id = ? AND uid = ?').bind(chat.id, u).first()) { skipped.push({ who, reason: 'member' }); continue; }
      if (await DB.prepare('SELECT 1 FROM chat_bans WHERE chat_id = ? AND uid = ?').bind(chat.id, u).first()) { skipped.push({ who, reason: 'banned' }); continue; }
      if (!(await getIdentity(env, u))) { skipped.push({ who, reason: 'no-keys' }); continue; }
      const where = await gate(env, uid, u); if (!where) { skipped.push({ who, reason: 'not-allowed' }); continue; }
      if (count >= (chat.public ? MAX_PUBLIC : MAX_MEMBERS)) { skipped.push({ who, reason: 'full' }); continue; }
      // a new member sees only what is sent after they join (a public channel shows its history: it was never encrypted)
      await DB.prepare("INSERT INTO chat_members (chat_id, uid, role, state, joined, joined_seq, invited_by) SELECT ?, ?, 'member', ?, ?, CASE WHEN public = 1 THEN 0 ELSE ver END, ? FROM chats WHERE id = ?").bind(chat.id, u, where, now, uid, chat.id).run();
      added.push(u); count++;
    }
    if (added.length) { await touch(); await fanout(env, chat.id, { t: 'members', added }); }
    return json({ added, skipped });
  }
  const removeMember = async (who, reason) => {
    const st = [DB.prepare('DELETE FROM chat_members WHERE chat_id = ? AND uid = ?').bind(chat.id, who),
      DB.prepare('UPDATE chats SET epoch = epoch + 1, updated = ? WHERE id = ?').bind(now, chat.id)]; // every sender key is replaced
    await DB.batch(st);
    const left = (await DB.prepare("SELECT uid, role FROM chat_members WHERE chat_id = ? ORDER BY CASE role WHEN 'owner' THEN 0 WHEN 'admin' THEN 1 ELSE 2 END, joined").bind(chat.id).all()).results;
    if (left.length && left[0].role !== 'owner') await DB.prepare("UPDATE chat_members SET role = 'owner' WHERE chat_id = ? AND uid = ?").bind(chat.id, left[0].uid).run(); // the group always has an owner
    await fanout(env, chat.id, { t: 'members', removed: who, reason }); await fanout(env, chat.id, { t: 'kick', uid: who });
  };
  if (sub === '/members/remove' && m === 'POST') {
    if (!isGroup) return fail(400, 'This is a direct message');
    const who = await resolve(env, body.who), target = who && await DB.prepare('SELECT role FROM chat_members WHERE chat_id = ? AND uid = ?').bind(chat.id, who).first();
    if (!target) return fail(404, "They aren't in this group");
    if (who === uid) return fail(400, 'Use leave');
    if (!isAdminRole || target.role === 'owner' || (target.role === 'admin' && chat.role !== 'owner')) return fail(403, "You can't remove this person");
    await removeMember(who, 'removed'); return json({ ok: true });
  }
  if (sub === '/leave' && m === 'POST') {
    if (!isGroup) { await DB.prepare("UPDATE chat_members SET state = 'hidden' WHERE chat_id = ? AND uid = ?").bind(chat.id, uid).run(); return json({ ok: true, hidden: true }); }
    await removeMember(uid, 'left'); return json({ ok: true });
  }
  if (sub === '/role' && m === 'POST') {
    if (!isGroup) return fail(400, 'This is a direct message');
    if (chat.role !== 'owner') return fail(403, 'Only the owner can change roles');
    const who = await resolve(env, body.who); if (!who || who === uid || !(await DB.prepare('SELECT 1 FROM chat_members WHERE chat_id = ? AND uid = ?').bind(chat.id, who).first())) return fail(404, "They aren't in this group");
    if (!['admin', 'member', 'owner'].includes(body.role)) return fail(400, 'Role must be admin, member or owner');
    const st = [DB.prepare('UPDATE chat_members SET role = ? WHERE chat_id = ? AND uid = ?').bind(body.role, chat.id, who)];
    if (body.role === 'owner') st.push(DB.prepare("UPDATE chat_members SET role = 'admin' WHERE chat_id = ? AND uid = ?").bind(chat.id, uid));
    await DB.batch(st); await touch(); await fanout(env, chat.id, { t: 'members', role: body.role, uid: who });
    return json({ ok: true });
  }
  /* bh-social-tg: bans. A banned person is removed and can't come back by link or be added until an admin unbans them */
  if ((sub === '/members/ban' || sub === '/members/unban') && m === 'POST') {
    if (!isGroup) return fail(400, 'This is a direct message'); if (!isAdminRole) return fail(403, 'Only admins can ban people');
    { const l = await limited('member'); if (l) return l; }
    const who = await resolve(env, body.who); if (!who || who === uid) return fail(400, 'Select someone');
    if (sub === '/members/unban') { await DB.prepare('DELETE FROM chat_bans WHERE chat_id = ? AND uid = ?').bind(chat.id, who).run(); return json({ ok: true }); }
    const target = await DB.prepare('SELECT role FROM chat_members WHERE chat_id = ? AND uid = ?').bind(chat.id, who).first();
    if (target && (target.role === 'owner' || (target.role === 'admin' && chat.role !== 'owner'))) return fail(403, "You can't ban this person");
    await DB.prepare('INSERT OR REPLACE INTO chat_bans (chat_id, uid, by_uid, at) VALUES (?, ?, ?, ?)').bind(chat.id, who, uid, now).run();
    if (target) await removeMember(who, 'banned');
    return json({ ok: true, removed: !!target });
  }
  if (sub === '/bans' && m === 'GET') {
    if (!isAdminRole) return fail(403, 'Only admins can see who is banned');
    const rows = (await DB.prepare('SELECT uid, by_uid, at FROM chat_bans WHERE chat_id = ? ORDER BY at DESC LIMIT 500').bind(chat.id).all()).results, h = await social.handles(env, rows.map(r => r.uid));
    return json({ bans: rows.map(r => ({ uid: r.uid, handle: h[r.uid] || null, at: r.at })) });
  }
  /* invite links (groups and channels, admins): a code, an optional expiry, and an optional encrypted card. The card's key is only in
     the link (after #), so people with the link see the name before joining and the server never does */
  if (sub === '/invites' && m === 'POST') {
    if (!isGroup) return fail(400, 'Invite links are for groups and channels'); if (!isAdminRole) return fail(403, 'Only admins can make invite links');
    { const l = await limited('invite'); if (l) return l; }
    if ((await DB.prepare('SELECT COUNT(*) AS n FROM chat_invites WHERE chat_id = ? AND revoked IS NULL AND (expires IS NULL OR expires > ?)').bind(chat.id, now).first()).n >= MAX_INVITES) return fail(409, `A chat can have ${MAX_INVITES} invite links. Turn one off first.`);
    const ttl = body.expires == null || body.expires === 0 ? null : Math.max(3600e3, Math.min(365 * 864e5, +body.expires || 0));
    const pv = body.preview; if (pv != null && !(pv && isB64u(pv.blob, 4000) && Number.isInteger(pv.size) && pv.size >= 0 && pv.size < 4000 && Number.isInteger(pv.cs) && pv.cs > 0 && isB64u(pv.hash, 60))) return fail(400, 'Bad invite card');
    const code = rid(12), exp = ttl ? now + ttl : null;
    await DB.prepare('INSERT INTO chat_invites (code, chat_id, by_uid, created, expires, preview) VALUES (?, ?, ?, ?, ?, ?)').bind(code, chat.id, uid, now, exp, pv ? JSON.stringify({ blob: pv.blob, size: pv.size, cs: pv.cs, hash: pv.hash }) : null).run();
    return json({ code, expires: exp });
  }
  if (sub === '/invites' && m === 'GET') {
    if (!isAdminRole) return fail(403, 'Only admins can see invite links');
    const rows = (await DB.prepare('SELECT code, by_uid, created, expires, uses FROM chat_invites WHERE chat_id = ? AND revoked IS NULL AND (expires IS NULL OR expires > ?) ORDER BY created DESC').bind(chat.id, now).all()).results, h = await social.handles(env, rows.map(r => r.by_uid));
    return json({ invites: rows.map(r => ({ code: r.code, by: h[r.by_uid] || null, created: r.created, expires: r.expires || null, uses: r.uses })) });
  }
  { const iv = sub.match(/^\/invites\/([A-Za-z0-9_-]{8,40})\/revoke$/); if (iv && m === 'POST') {
    if (!isAdminRole) return fail(403, 'Only admins can turn off invite links');
    const r = await DB.prepare('UPDATE chat_invites SET revoked = ? WHERE code = ? AND chat_id = ? AND revoked IS NULL').bind(now, iv[1], chat.id).run();
    return r.meta.changes ? json({ ok: true }) : fail(404, 'No such invite link');
  } }
  /* pinned messages: in a DM (or Saved Messages) either person; in groups and channels, admins */
  if (sub === '/pins' && m === 'POST') {
    if (isGroup && !isAdminRole) return fail(403, 'Only admins can pin messages here');
    const msg = typeof body.message === 'string' && await DB.prepare("SELECT id, seq FROM messages WHERE id = ? AND chat_id = ? AND kind = 'msg' AND (expires IS NULL OR expires > ?)").bind(body.message, chat.id, now).first();
    if (!msg || msg.seq <= chat.joined_seq) return fail(404, 'No such message');
    if (body.pin === false) await DB.prepare('DELETE FROM chat_pins WHERE chat_id = ? AND message_id = ?').bind(chat.id, msg.id).run();
    else {
      if (!(await DB.prepare('SELECT 1 FROM chat_pins WHERE chat_id = ? AND message_id = ?').bind(chat.id, msg.id).first()) && (await DB.prepare('SELECT COUNT(*) AS n FROM chat_pins WHERE chat_id = ?').bind(chat.id).first()).n >= MAX_PINS) return fail(409, `A chat can have ${MAX_PINS} pinned messages. Unpin one first.`);
      await DB.prepare('INSERT OR REPLACE INTO chat_pins (chat_id, message_id, by_uid, at) VALUES (?, ?, ?, ?)').bind(chat.id, msg.id, uid, now).run();
    }
    await touch(); await fanout(env, chat.id, { t: 'chat' });
    return json({ pins: (await DB.prepare('SELECT message_id FROM chat_pins WHERE chat_id = ? ORDER BY at DESC').bind(chat.id).all()).results.map(r => r.message_id) });
  }
  /* disappearing messages: messages sent from now on are deleted by the server this long after they were sent */
  if (sub === '/ttl' && m === 'POST') {
    const t = +body.ttl || 0; if (t && !TTLS.includes(t)) return fail(400, 'Pick off, 1 day or 1 week');
    if (isGroup && !isAdminRole) return fail(403, 'Only admins can change this');
    await DB.prepare('UPDATE chats SET ttl = ?, updated = ? WHERE id = ?').bind(t || null, now, chat.id).run(); await fanout(env, chat.id, { t: 'chat' });
    return json({ ok: true, ttl: t || null });
  }
  /* my chat list: pinned chats (at most MAX_PINNED_CHATS) and archived chats. Only these flags are stored, nothing about the chat */
  if (sub === '/prefs' && m === 'POST') {
    if (body.pinned !== undefined) {
      if (body.pinned && !chat.pinned_at && (await DB.prepare('SELECT COUNT(*) AS n FROM chat_members WHERE uid = ? AND pinned IS NOT NULL AND chat_id != ?').bind(uid, chat.id).first()).n >= MAX_PINNED_CHATS) return fail(409, `You can pin ${MAX_PINNED_CHATS} chats. Unpin one first.`);
      await DB.prepare('UPDATE chat_members SET pinned = CASE WHEN ? THEN COALESCE(pinned, ?) ELSE NULL END WHERE chat_id = ? AND uid = ?').bind(body.pinned ? 1 : 0, now, chat.id, uid).run();
    }
    if (body.archived !== undefined) await DB.prepare('UPDATE chat_members SET archived = ? WHERE chat_id = ? AND uid = ?').bind(body.archived ? 1 : 0, chat.id, uid).run();
    await touch(); const r = await DB.prepare('SELECT pinned, archived FROM chat_members WHERE chat_id = ? AND uid = ?').bind(chat.id, uid).first();
    return json({ ok: true, pinned: r.pinned || null, archived: !!r.archived });
  }
  /* the chat photo and, for public channels, the name and description. An end-to-end encrypted chat keeps its name and description in
     an encrypted meta message; the server only knows which attachment is its photo (encrypted; its key is in that meta message) */
  if (sub === '/profile' && m === 'POST') {
    if (!isGroup) return fail(400, 'Only groups and channels have a profile'); if (!isAdminRole) return fail(403, 'Only admins can change this');
    const set = [], args = [];
    if (body.photo !== undefined) {
      let ph = null;
      if (body.photo) {
        const att = body.photo.att, row = idOk(att, 16, 40) && await DB.prepare('SELECT 1 FROM msg_blobs WHERE key = ? AND expires IS NULL').bind(`msg/${chat.id}/${att}`).first(); if (!row) return fail(400, 'Upload the photo first (PUT .../att?photo=1)');
        const rf = body.photo.ref; ph = { att };
        if (chat.public) { if (!(rf && isB64u(rf.k, 43) && Number.isInteger(rf.size) && Number.isInteger(rf.cs) && isB64u(rf.hash, 60))) return fail(400, "A public channel's photo needs its key"); ph.ref = { k: rf.k, size: rf.size, cs: rf.cs, hash: rf.hash, type: /^image\/(webp|jpeg|png)$/.test(rf.type) ? rf.type : 'image/webp' }; }
        else if (rf) return fail(400, "This chat is end-to-end encrypted: the photo's key goes in an encrypted meta message");
      }
      set.push('photo = ?'); args.push(ph ? JSON.stringify(ph) : null);
      // other photos of this chat (attachments that don't expire) go
      const old = (await DB.prepare('SELECT key FROM msg_blobs WHERE chat_id = ? AND expires IS NULL AND key != ?').bind(chat.id, ph ? `msg/${chat.id}/${ph.att}` : '').all()).results.map(r => r.key);
      if (old.length) { await DB.prepare('DELETE FROM msg_blobs WHERE key IN (SELECT value FROM json_each(?))').bind(JSON.stringify(old)).run(); if (env.FILES) await env.FILES.delete(old); }
    }
    if (body.title !== undefined || body.about !== undefined) {
      if (!chat.public) return fail(400, 'This chat is end-to-end encrypted: its name and description go in an encrypted meta message');
      if (body.title !== undefined) { const t = clean(body.title, 64); if (!t) return fail(400, 'Name the channel'); set.push('title = ?'); args.push(t); }
      if (body.about !== undefined) { set.push('about = ?'); args.push(clean(body.about, 500, true) || null); }
    }
    if (!set.length) return fail(400, 'Nothing to change');
    await DB.prepare(`UPDATE chats SET ${set.join(', ')}, updated = ? WHERE id = ?`).bind(...args, now, chat.id).run(); await fanout(env, chat.id, { t: 'chat' });
    return json({ chat: (await chatList(env, uid, { ids: [chat.id] }))[0] });
  }
  if (sub === '/mute' && m === 'POST') { await DB.prepare('UPDATE chat_members SET muted = ? WHERE chat_id = ? AND uid = ?').bind(body.muted ? 1 : 0, chat.id, uid).run(); return json({ ok: true, muted: !!body.muted }); }
  if (sub === '/name' && m === 'POST') {
    if (!isGroup) return fail(400, 'This is a direct message'); if (!isAdminRole) return fail(403, 'Only admins can rename the group');
    if (body.nameEnc != null && !isB64u(body.nameEnc, 4000)) return fail(400, 'Invalid group name');
    await DB.prepare('UPDATE chats SET name_enc = ?, updated = ? WHERE id = ?').bind(body.nameEnc || null, now, chat.id).run(); await fanout(env, chat.id, { t: 'chat' }); return json({ ok: true });
  }

  /* message requests */
  if (sub === '/accept' && m === 'POST') { await DB.prepare("UPDATE chat_members SET state = 'inbox' WHERE chat_id = ? AND uid = ?").bind(chat.id, uid).run(); return json({ ok: true }); }
  if ((sub === '/decline' || sub === '/block') && m === 'POST') {
    const other = isGroup ? chat.invited_by : (await DB.prepare('SELECT uid FROM chat_members WHERE chat_id = ? AND uid != ?').bind(chat.id, uid).first() || {}).uid;
    if (sub === '/block') { if (!other) return fail(400, 'Nobody to block'); await social.block(env, uid, other); }
    if (isGroup) await removeMember(uid, 'left'); else await DB.prepare("UPDATE chat_members SET state = 'declined' WHERE chat_id = ? AND uid = ?").bind(chat.id, uid).run();
    return json({ ok: true, blocked: sub === '/block' ? other : undefined });
  }

  /* messages */
  if (sub === '/messages' && m === 'POST') {
    { const l = await limited('send') || await limited('sendDay'); if (l) return l; }
    if (!idOk(body.id, 16, 64)) return fail(400, 'Message ID is missing');
    if (!KINDS.includes(body.kind || 'msg')) return fail(400, 'Unknown kind'); body.kind = body.kind || 'msg';
    if (!isGroup && body.kind === 'skey') return fail(400, 'DMs have no sender keys');
    /* channels: admins post; subscribers can react and vote */
    if (chat.kind === 'channel' && !isAdminRole && !['react', 'vote'].includes(body.kind)) return fail(403, 'Only admins post in this channel');
    let other = null;
    if (!isGroup) { other = (await DB.prepare('SELECT uid FROM chat_members WHERE chat_id = ? AND uid != ?').bind(chat.id, uid).first() || {}).uid; if (other && await social.isBlocked(env, uid, other)) return fail(403, "You can't message this person"); }
    const atts = Array.isArray(body.atts) ? body.atts.slice(0, 10) : [];
    for (const a of atts) if (!idOk(a, 16, 40) || !(await DB.prepare('SELECT 1 FROM msg_blobs WHERE key = ? AND uid = ?').bind(`msg/${chat.id}/${a}`, uid).first())) return fail(400, 'Unknown attachment');
    const chk = await checkEnvelope(env, chat, uid, body, body.id); if (chk.status) return json(chk.body, chk.status);
    if (await DB.prepare('SELECT 1 FROM messages WHERE id = ?').bind(body.id).first()) return fail(409, 'Message ID is already in use');
    if (chk.skey && body.kind === 'skey' && await DB.prepare('SELECT 1 FROM sender_keys WHERE chat_id = ? AND device_id = ? AND key_id = ?').bind(chat.id, chk.dev.device_id, chk.skey.keyId).first()) return fail(409, 'Make a new sender key; a key is never sent twice');
    const exp = chat.ttl && body.kind !== 'skey' ? now + chat.ttl : null; /* disappearing messages: the chat's timer when it was sent */
    const st = [
      DB.prepare('UPDATE chats SET ver = ver + 1, updated = ? WHERE id = ?').bind(now, chat.id),
      DB.prepare('INSERT INTO messages (id, chat_id, seq, ver, kind, sender_uid, sender_device, at, ciphertext, sig, skey_id, skey_n, atts, size, expires) SELECT ?, ?, ver, ver, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ? FROM chats WHERE id = ?')
        .bind(body.id, chat.id, body.kind, uid, chk.dev.device_id, now, body.ct, body.sig, chk.skey ? chk.skey.keyId : null, chk.skey ? chk.skey.n : null, atts.length ? JSON.stringify(atts) : null, body.ct.length, exp, chat.id),
      // its attachments (and their previews) go when it goes
      ...(exp && atts.length ? [DB.prepare("UPDATE msg_blobs SET expires = MIN(COALESCE(expires, ?1), ?1) WHERE key IN (SELECT value FROM json_each(?2)) OR key IN (SELECT 'msg/' || chat_id || '/' || preview FROM msg_blobs WHERE key IN (SELECT value FROM json_each(?2)) AND preview IS NOT NULL)").bind(exp, JSON.stringify(atts.map(a => `msg/${chat.id}/${a}`)))] : []),
      // a new message brings an archived chat back to the list, unless it's muted (as in Telegram)
      ...(body.kind === 'msg' ? [DB.prepare('UPDATE chat_members SET archived = 0 WHERE chat_id = ? AND uid != ? AND archived = 1 AND muted = 0').bind(chat.id, uid)] : []),
      // in a channel, reacting or voting moves my read marker like reading does, so it counts my views of the posts it passes
      ...(chat.kind === 'channel' ? [DB.prepare("UPDATE messages SET views = views + 1 WHERE chat_id = ? AND seq > ? AND seq <= (SELECT ver FROM chats WHERE id = ?) AND kind = 'msg' AND sender_uid != ?").bind(chat.id, Math.max(chat.last_read, chat.joined_seq), chat.id, uid)] : []),
      ...(chk.keys ? keyInserts(env, body.id, chk.keys) : []),
      // sending reads the chat, accepts a request and brings a hidden chat back; a DM someone hid or declined comes back to them
      DB.prepare("UPDATE chat_members SET last_read = (SELECT ver FROM chats WHERE id = ?), state = CASE WHEN state IN ('request', 'hidden', 'declined') THEN 'inbox' ELSE state END, typing_at = NULL WHERE chat_id = ? AND uid = ?").bind(chat.id, chat.id, uid),
      DB.prepare("UPDATE chat_members SET state = CASE state WHEN 'hidden' THEN 'inbox' WHEN 'declined' THEN 'request' ELSE state END WHERE chat_id = ? AND uid != ?").bind(chat.id, uid),
    ];
    if (body.kind === 'skey') st.push(DB.prepare('INSERT INTO sender_keys (chat_id, device_id, key_id, epoch, message_id, created) VALUES (?, ?, ?, ?, ?, ?)').bind(chat.id, chk.dev.device_id, chk.skey.keyId, chat.epoch, body.id, now));
    await DB.batch(st);
    const saved = await DB.prepare('SELECT seq, ver, at FROM messages WHERE id = ?').bind(body.id).first();
    await fanout(env, chat.id, { t: 'message', id: body.id, seq: saved.seq, ver: saved.ver, kind: body.kind, sender: uid, device: chk.dev.device_id, at: now, except: chk.dev.device_id });
    return json({ id: body.id, seq: saved.seq, ver: saved.ver, at: now });
  }
  if (sub === '/messages' && m === 'GET') {
    const device = q('device'), dev = await myDevice(env, uid, device); if (!dev) return fail(403, 'Register this device first');
    const limit = Math.max(1, Math.min(200, +q('limit') || 100)), before = +q('before') || 0, after = +q('after') || 0;
    const cols = `SELECT x.*, k1.wrapped AS wrapped, k2.wrapped AS id_wrapped FROM messages x LEFT JOIN message_keys k1 ON k1.message_id = x.id AND k1.device_id = ? LEFT JOIN message_keys k2 ON k2.message_id = x.id AND k2.device_id = ?`;
    /* bh-social-tg: never messages whose disappearing timer is up, nor ones I deleted for me */
    const live = 'AND (x.expires IS NULL OR x.expires > ?) AND NOT EXISTS (SELECT 1 FROM msg_hidden h WHERE h.uid = ? AND h.message_id = x.id)', la = [now, uid];
    const ids = q('ids') ? String(q('ids')).split(',').filter(x => idOk(x, 8, 64)).slice(0, 50) : null;
    const rows = ids ? (await DB.prepare(`${cols} WHERE x.chat_id = ? AND x.seq > ? AND x.id IN (SELECT value FROM json_each(?)) ${live} ORDER BY x.seq`).bind(device, '@' + uid, chat.id, chat.joined_seq, JSON.stringify(ids), ...la).all()).results
      : q('kind') === 'meta' ? (await DB.prepare(`${cols} WHERE x.chat_id = ? AND x.seq > ? AND x.kind = 'meta' ${live} ORDER BY x.seq DESC LIMIT 1`).bind(device, '@' + uid, chat.id, chat.joined_seq, ...la).all()).results
      : before
      ? (await DB.prepare(`${cols} WHERE x.chat_id = ? AND x.seq > ? AND x.seq < ? ${live} ORDER BY x.seq DESC LIMIT ?`).bind(device, '@' + uid, chat.id, chat.joined_seq, before, ...la, limit).all()).results.reverse()
      : (await DB.prepare(`${cols} WHERE x.chat_id = ? AND x.seq > ? AND x.ver > ? ${live} ORDER BY x.ver LIMIT ?`).bind(device, '@' + uid, chat.id, chat.joined_seq, after, ...la, limit).all()).results;
    const top = ids || q('kind') ? 0 : rows.reduce((a, r) => Math.max(a, r.seq), 0);
    await DB.batch([DB.prepare('UPDATE devices SET last_seen = ? WHERE device_id = ?').bind(now, device),
      DB.prepare('UPDATE chat_members SET delivered = MAX(delivered, ?) WHERE chat_id = ? AND uid = ?').bind(top, chat.id, uid)]);
    const hidden = (await DB.prepare('SELECT message_id FROM msg_hidden WHERE uid = ? AND chat_id = ? ORDER BY at DESC LIMIT 500').bind(uid, chat.id).all()).results.map(r => r.message_id);
    /* a channel's view counts change without the posts changing: the newest 200 posts' counts come with every fetch */
    const views = chat.kind === 'channel' ? Object.fromEntries((await DB.prepare("SELECT id, views FROM messages WHERE chat_id = ? AND kind = 'msg' AND views > 0 ORDER BY seq DESC LIMIT 200").bind(chat.id).all()).results.map(r => [r.id, r.views])) : null;
    return json({ messages: rows.map(msgOut), ver: chat.ver, more: !ids && !q('kind') && rows.length === limit, hidden, ...(views ? { views } : {}) });
  }
  /* delete for me: hidden on all my devices; nobody else's view changes */
  { const hm = sub.match(/^\/messages\/([A-Za-z0-9_-]+)\/hide$/); if (hm && m === 'POST') {
    const msg = await DB.prepare('SELECT id, seq FROM messages WHERE id = ? AND chat_id = ?').bind(hm[1], chat.id).first(); if (!msg || msg.seq <= chat.joined_seq) return fail(404, 'No such message');
    await DB.prepare('INSERT OR IGNORE INTO msg_hidden (uid, message_id, chat_id, at) VALUES (?, ?, ?, ?)').bind(uid, msg.id, chat.id, now).run();
    return json({ ok: true });
  } }
  { const mm = sub.match(/^\/messages\/([A-Za-z0-9_-]+)\/(edit|delete)$/); if (mm && m === 'POST') {
    const msg = await DB.prepare('SELECT * FROM messages WHERE id = ? AND chat_id = ?').bind(mm[1], chat.id).first();
    if (!msg || msg.deleted) return fail(404, 'No such message');
    /* bh-social-tg: in groups and channels admins can delete other people's messages for everyone (the owner's only by the owner), at any time */
    let modDel = false;
    if (mm[2] === 'delete' && msg.sender_uid !== uid && isGroup && isAdminRole) { const r = await DB.prepare('SELECT role FROM chat_members WHERE chat_id = ? AND uid = ?').bind(chat.id, msg.sender_uid).first(); modDel = !(r && (r.role === 'owner' || (r.role === 'admin' && chat.role !== 'owner'))); }
    if (msg.sender_uid !== uid && !modDel) return fail(403, 'Only the sender can do that');
    if (msg.kind === 'skey') return fail(400, "Sender keys can't be changed");
    if (!modDel && now - msg.at > CHANGE_WINDOW) return fail(403, 'Messages can only be changed for 24 hours');
    if (mm[2] === 'edit') {
      { const l = await limited('send'); if (l) return l; }
      const chk = await checkEnvelope(env, chat, uid, body, msg.id, { edit: msg }); if (chk.status) return json(chk.body, chk.status);
      await DB.batch([
        DB.prepare('UPDATE chats SET ver = ver + 1, updated = ? WHERE id = ?').bind(now, chat.id),
        DB.prepare('UPDATE messages SET ciphertext = ?, sig = ?, sender_device = ?, skey_id = ?, skey_n = ?, size = ?, edited = ?, ver = (SELECT ver FROM chats WHERE id = ?) WHERE id = ?').bind(body.ct, body.sig, chk.dev.device_id, chk.skey ? chk.skey.keyId : null, chk.skey ? chk.skey.n : null, body.ct.length, now, chat.id, msg.id),
        DB.prepare('DELETE FROM message_keys WHERE message_id = ?').bind(msg.id),
        ...(chk.keys ? keyInserts(env, msg.id, chk.keys) : [])]);
    } else {
      const atts = msg.atts ? JSON.parse(msg.atts) : [];
      for (const p of await previewsOf(DB, chat.id, atts)) if (!atts.includes(p)) atts.push(p); /* bh-stream: an attachment's preview goes with it */
      await DB.batch([ // delete for everyone: only a tombstone is left
        DB.prepare('UPDATE chats SET ver = ver + 1, updated = ? WHERE id = ?').bind(now, chat.id),
        DB.prepare("UPDATE messages SET kind = 'tomb', ciphertext = NULL, sig = NULL, skey_id = NULL, skey_n = NULL, atts = NULL, size = 0, deleted = ?, ver = (SELECT ver FROM chats WHERE id = ?) WHERE id = ?").bind(now, chat.id, msg.id),
        DB.prepare('DELETE FROM message_keys WHERE message_id = ?').bind(msg.id),
        DB.prepare('DELETE FROM chat_pins WHERE chat_id = ? AND message_id = ?').bind(chat.id, msg.id),
        DB.prepare('DELETE FROM msg_blobs WHERE key IN (SELECT value FROM json_each(?))').bind(JSON.stringify(atts.map(a => `msg/${chat.id}/${a}`)))]);
      if (env.FILES) for (const a of atts) await env.FILES.delete(`msg/${chat.id}/${a}`);
    }
    const v = (await DB.prepare('SELECT ver FROM messages WHERE id = ?').bind(msg.id).first()).ver;
    await fanout(env, chat.id, { t: mm[2] === 'edit' ? 'edit' : 'delete', id: msg.id, ver: v });
    return json({ ok: true, ver: v });
  } }
  if (sub === '/read' && m === 'POST') {
    const seq = Math.min(Math.max(0, body.seq | 0), chat.ver);
    /* channels have view counts instead of read receipts: a post counts one view per subscriber, when their read marker first passes it */
    if (chat.kind === 'channel') {
      if (seq > chat.last_read) { const r = await DB.prepare('UPDATE chat_members SET last_read = ?, delivered = MAX(delivered, ?) WHERE chat_id = ? AND uid = ? AND last_read = ?').bind(seq, seq, chat.id, uid, chat.last_read).run();
        if (r.meta.changes) await DB.prepare("UPDATE messages SET views = views + 1 WHERE chat_id = ? AND seq > ? AND seq <= ? AND kind = 'msg' AND sender_uid != ?").bind(chat.id, Math.max(chat.last_read, chat.joined_seq), seq, uid).run(); }
      return json({ ok: true, seq: Math.max(seq, chat.last_read) });
    }
    await DB.batch([DB.prepare('UPDATE chat_members SET last_read = MAX(last_read, ?), delivered = MAX(delivered, ?) WHERE chat_id = ? AND uid = ?').bind(seq, seq, chat.id, uid), DB.prepare('UPDATE chats SET updated = ? WHERE id = ?').bind(now, chat.id)]);
    await fanout(env, chat.id, { t: 'read', uid, seq });
    return json({ ok: true, seq });
  }
  if (sub === '/typing' && m === 'POST') {
    if (chat.kind === 'channel' && !isAdminRole) return json({ ok: true }); /* subscribers don't type */
    { const l = await limited('typing'); if (l) return l; }
    await DB.prepare('UPDATE chat_members SET typing_at = ? WHERE chat_id = ? AND uid = ?').bind(now, chat.id, uid).run();
    await fanout(env, chat.id, { t: 'typing', uid });
    return json({ ok: true });
  }

  /* attachments: opaque encrypted blobs, chat members only */
  if (sub === '/att' && m === 'PUT') {
    if (!env.FILES) return fail(503, 'Storage is not enabled');
    { const l = await limited('att'); if (l) return l; }
    if (+(req.headers.get('content-length') || 0) > MAX_ATT) return fail(413, 'Attachments can be up to 25 MB');
    /* bh-social: the desktop app's page can only send JSON, so it may send { data: <base64url of the encrypted blob> } instead of the raw bytes */
    let buf; if (/^application\/json/i.test(req.headers.get('content-type') || '')) { let j = null; try { j = await req.json(); } catch (e) { } let b = null; try { b = j && typeof j.data === 'string' && j.data && unb64u(j.data); } catch (e) { } if (!b) return fail(400, 'Send { data: the encrypted file as base64url }'); buf = b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); }
    else buf = await req.arrayBuffer();
    if (!buf.byteLength) return fail(400, 'Empty attachment'); if (buf.byteLength > MAX_ATT) return fail(413, 'Attachments can be up to 25 MB');
    /* bh-stream: ?previewOf=<att> is a small encrypted MP3 of one of my attachments in this chat, for playing (the server can't
       read either, so the sender's app makes it). One per attachment; it expires when the original does. */
    const of = new URL(req.url).searchParams.get('previewOf'); let exp = now + ATT_TTL;
    /* bh-social-tg: ?photo=1 is a group's or channel's photo: small, it doesn't expire, and POST .../profile makes it the photo */
    if (new URL(req.url).searchParams.get('photo') === '1') {
      if (!isGroup) return fail(400, 'Only groups and channels have a photo'); if (!isAdminRole) return fail(403, 'Only admins can change the photo');
      if (buf.byteLength > MAX_PHOTO) return fail(413, 'A chat photo can be up to 2 MB');
      if ((await DB.prepare('SELECT COUNT(*) AS n FROM msg_blobs WHERE chat_id = ? AND expires IS NULL').bind(chat.id).first()).n >= 4) return fail(409, 'Set the photo you uploaded first');
      exp = null;
    }
    if (of != null) { if (!idOk(of, 16, 40)) return fail(400, 'Unknown attachment');
      const o = await DB.prepare('SELECT * FROM msg_blobs WHERE key = ? AND uid = ?').bind(`msg/${chat.id}/${of}`, uid).first(); if (!o) return fail(404, 'Unknown attachment');
      if (o.expires && now > o.expires) return fail(410, EXPIRED); if (o.preview) return fail(409, 'That attachment already has a preview');
      if (await DB.prepare('SELECT 1 FROM msg_blobs WHERE chat_id = ? AND preview = ?').bind(chat.id, of).first()) return fail(400, "A preview can't have its own preview");
      exp = o.expires || exp; }
    /* C7: ?vault=1 keeps the file in the group's storage vault (no expiry), within the vault's capacity (src/vault.js) */
    const toVault = new URL(req.url).searchParams.get('vault') === '1' && of == null && exp !== null;
    if (toVault) { if (!isGroup || chat.kind !== 'group') return fail(400, 'Only group chats have a storage vault'); const room = await vaultRoom(env, chat.id, buf.byteLength); if (room.error) return json({ error: room.error[1], ...(room.code ? { code: room.code } : {}) }, room.error[0]); exp = null; }
    const att = rid(18), key = `msg/${chat.id}/${att}`;
    // chats aren't free storage: one person's files that haven't expired yet stay under MAX_ATT_LIVE (checked and counted in one step)
    const held = toVault ? await DB.prepare('INSERT INTO msg_blobs (key, chat_id, uid, size, created, expires, vault) VALUES (?1, ?2, ?3, ?4, ?5, NULL, 1)').bind(key, chat.id, uid, buf.byteLength, now).run()
      : await DB.prepare('INSERT INTO msg_blobs (key, chat_id, uid, size, created, expires) SELECT ?1, ?2, ?3, ?4, ?5, ?6 WHERE (SELECT COALESCE(SUM(size), 0) FROM msg_blobs WHERE uid = ?3 AND expires > ?5) + ?4 <= ?7')
      .bind(key, chat.id, uid, buf.byteLength, now, exp, MAX_ATT_LIVE).run();
    if (!held.meta.changes) return fail(413, 'You have sent a lot of files this week. Files sent in chats last one week; try again when some have expired, or share them from your cloud.');
    try { await env.FILES.put(key, buf, { httpMetadata: { contentType: 'application/octet-stream' } }); } catch (e) { await DB.prepare('DELETE FROM msg_blobs WHERE key = ?').bind(key).run(); throw e; }
    if (of != null) { await DB.prepare('UPDATE msg_blobs SET preview = ? WHERE key = ?').bind(att, `msg/${chat.id}/${of}`).run(); return json({ att, previewOf: of, size: buf.byteLength, expires: exp }); }
    if (toVault) return json({ att, size: buf.byteLength, expires: null, vault: await vaultAlert(env, chat.id) }); // C7: usage and the 80% / 90% alert
    return json({ att, size: buf.byteLength, expires: exp });
  }
  { const am = sub.match(/^\/att\/([A-Za-z0-9_-]{16,40})$/); if (am && m === 'GET') {
    const key = `msg/${chat.id}/${am[1]}`, row = await DB.prepare('SELECT * FROM msg_blobs WHERE key = ?').bind(key).first();
    if (row && row.expires && now > row.expires) { if (env.FILES) await env.FILES.delete(key); await DB.prepare('DELETE FROM msg_blobs WHERE key = ?').bind(key).run(); return fail(410, EXPIRED); }
    const obj = env.FILES && await env.FILES.get(key); if (!obj) return fail(row ? 410 : 404, row ? EXPIRED : 'No such attachment');
    const left = row && row.expires ? Math.max(0, Math.floor((row.expires - now) / 1000)) : 31536000;
    if (q('json') === '1') return json({ data: b64u(new Uint8Array(await obj.arrayBuffer())), size: obj.size, expires: row && row.expires || null, preview: row && row.preview || null }); // bh-social: for pages that only read JSON
    return new Response(obj.body, { headers: { 'content-type': 'application/octet-stream', 'content-length': String(obj.size), 'cache-control': 'private, max-age=' + left, ...(row && row.expires ? { 'x-expires': String(row.expires) } : {}), ...(row && row.preview ? { 'x-preview': row.preview } : {}), 'access-control-expose-headers': 'x-expires, x-preview', 'x-content-type-options': 'nosniff', 'access-control-allow-origin': '*' } });
  } }
  /* a file already in your cloud, shared by reference: it lasts as long as it's in your cloud (not end-to-end encrypted: cloud files are stored as uploaded) */
  if (sub === '/cloudref' && m === 'POST') {
    if (!env.FILES) return fail(503, 'Storage is not enabled');
    { const l = await limited('att'); if (l) return l; }
    if (!fileKeyOk(body.key)) return fail(400, 'Select a file from your cloud');
    const head = await env.FILES.head(`users/${uid}/files/${body.key}`); if (!head) return fail(404, "This file is not in your cloud");
    { const lim = limitFor(await cloudAccount(env, uid), env); if (head.size > MAX_FILE_CAP || (head.size > MAX_ATT && !lim.paid)) return fail(413, 'This file is ' + fmtSize(head.size) + '. ' + (lim.paid ? 'Files can be up to 2 GB.' : lim.line)); }
    const ref = rid(18), name = typeof body.name === 'string' ? body.name.replace(/[\u0000-\u001f]/g, '').slice(0, 200) : null;
    await DB.prepare('INSERT INTO msg_refs (id, chat_id, uid, file_key, name, size, created) VALUES (?, ?, ?, ?, ?, ?, ?)').bind(ref, chat.id, uid, body.key, name, head.size, now).run();
    return json({ ref, size: head.size, name, expires: null });
  }
  { const lm = sub.match(/^\/ref\/([A-Za-z0-9_-]{16,40})\/link$/); if (lm && m === 'GET') {
    const row = await DB.prepare('SELECT * FROM msg_refs WHERE id = ? AND chat_id = ?').bind(lm[1], chat.id).first(); if (!row) return fail(404, 'No such file');
    const b = b64u(utf8(JSON.stringify({ r: row.id, e: now + REF_TTL }))); return json({ url: '/v1/msg/rl/' + b + '.' + b64u(await crypto.subtle.sign('HMAC', await refMac(env), utf8(b))), name: row.name, size: row.size, expires: now + REF_TTL }); } }
  { const rm = sub.match(/^\/ref\/([A-Za-z0-9_-]{16,40})$/); if (rm && m === 'GET') {
    const row = await DB.prepare('SELECT * FROM msg_refs WHERE id = ? AND chat_id = ?').bind(rm[1], chat.id).first(); if (!row) return fail(404, 'No such file');
    return serveRef(env, row, new URL(req.url).searchParams.get('dl') === '1', req.headers.get('range'), fail);
  } }
  /* save a file someone shared into your own cloud: it counts against your storage (downloading to your computer is free) */
  if (sub === '/save' && m === 'POST') {
    if (!env.FILES) return fail(503, 'Storage is not enabled');
    if (body.att) return fail(400, 'Files sent in a chat are end-to-end encrypted: the app opens them on your device and uploads them to your cloud.');
    const row = typeof body.ref === 'string' && await DB.prepare('SELECT * FROM msg_refs WHERE id = ? AND chat_id = ?').bind(body.ref, chat.id).first(); if (!row) return fail(404, 'No such file');
    const as = body.as === undefined ? 'shared-' + row.id : body.as; if (!fileKeyOk(as)) return fail(400, 'Bad file name');
    const src = await env.FILES.get(`users/${row.uid}/files/${row.file_key}`); if (!src) return fail(410, 'The sender removed this file from their cloud.');
    const a = await cloudAccount(env, uid), dest = `users/${uid}/files/${as}`, old = await env.FILES.head(dest), grow = src.size - (old ? old.size : 0);
    if (!cloudCanUpload(a)) { src.body.cancel(); return fail(402, 'Your cloud plan has ended. Downloading to your computer is still available at no cost.'); }
    // the same rules as an upload (cloud.js): room is taken in one step, and a file being replaced must still be the one measured
    if (!(await cloudTake(env, uid, grow, cloudLimitOf(a)))) { src.body.cancel(); return fail(413, 'Not enough cloud storage. Downloading to your computer is still available at no cost.'); }
    let w = null; try { w = await env.FILES.put(dest, src.body, { httpMetadata: { contentType: mediaType(src.httpMetadata && src.httpMetadata.contentType) }, ...(old ? { onlyIf: { etagMatches: old.etag } } : {}) }); } finally { if (!w) await cloudGiveBack(env, uid, grow); }
    if (!w) return fail(409, 'The file in your cloud has changed. Try again.');
    if (grow < 0) await cloudGiveBack(env, uid, -grow);
    const bytes = ((await DB.prepare('SELECT bytes FROM cloud_users WHERE uid = ?').bind(uid).first()) || {}).bytes;
    return json({ ok: true, key: as, size: src.size, bytes, limit: cloudLimitOf(a) });
  }
  return fail(404, 'Not found');
}
