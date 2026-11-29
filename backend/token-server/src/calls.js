// Voice and video calls with screen sharing (bh-calls): 1:1 calls between two people who can already message each other.
// Media (voice, camera, screen and its sound) goes straight between the two devices with WebRTC, encrypted with DTLS-SRTP;
// this server never carries it. It carries the signaling: ring, accept, decline, cancel, busy, hang up, and the SDP offers,
// answers and ICE candidates. Those are end-to-end encrypted to the other person's devices with the message crypto
// (shared/e2e.js, the same device keys as Messages; an envelope's "chat" is call:<id> and its kind "call"). The server only
// checks the sender device's signature and that the keys are for the right devices, so it can't read an SDP or a candidate
// (no addresses, no fingerprints). Only call metadata is kept: who called whom, in which chat, when, how long and how it
// ended (table calls, migrations-027-calls.sql).
//
// Live delivery: one Durable Object per person (CallBox, binding CALLBOX). Calls must ring on whatever page the app is on,
// and the message ChatRoom is one object per chat that the desktop app doesn't keep open, so it can't ring anyone. A
// device reaches its own CallBox with a WebSocket (a one-minute ticket from ws_tickets, as Messages does; hibernation, so
// an idle socket costs nothing) or, if a socket can't be opened, a long poll. Everything a device sends goes through the
// routes below, so every call is checked against D1 (blocks, the chat, the call's two devices) before it reaches anyone.
//
// Who can call: the two people in a DM. Not if either blocked the other, not while the call would land in the other
// person's message Requests (they haven't accepted you yet) or in a chat they declined. A chat or a person they muted
// still rings, quietly (silent: no ringtone). Calling from a request you got accepts it, as replying does.
//
// Routes (all signed in; device = this device's id in Messages):
//   GET  /v1/call/ice                          ICE servers: Cloudflare STUN, plus short-lived TURN credentials when the
//                                              TURN_KEY_ID and TURN_KEY_TOKEN secrets are set (Cloudflare Realtime › TURN)
//   POST /v1/call/ws-ticket {device}           a one-minute single-use ticket, then GET /v1/call/ws?t=&device=&after= (WebSocket)
//   GET  /v1/call/poll?device=&after=&wait=    the same events by long poll (wait: seconds, at most 25)
//   POST /v1/call/start {id, chatId, device, video, env}     ring the other person in this DM (env: the encrypted offer)
//   POST /v1/call/:id/accept {device, env}     answer (env: the encrypted answer, for the caller's device only)
//   POST /v1/call/:id/decline {device, busy}   say no (busy: already on a call)
//   POST /v1/call/:id/cancel {device, reason}  the caller gives up before an answer (reason: cancel | timeout)
//   POST /v1/call/:id/hangup {device, reason}  end it (either side); reason: hangup | failed
//   POST /v1/call/:id/signal {device, env}     ICE candidates, a new offer or answer (an ICE restart), camera/screen state
//   POST /v1/call/:id/beat {device}            still on the call (every 30 s); answers the call's status
//   GET  /v1/call/active                       my ringing or active call, if any
//   GET  /v1/call/history?chat=&limit=         the calls of one chat, newest first (the "Missed call" lines in the chat)
// Events (WebSocket or poll): ring, accepted, declined, cancelled, ended, taken (answered on another of my devices), missed
// (busy: rang while I was on another call), signal. Each has { t, seq, call } and, where it carries one, env.
//
// Group calls, Listen together and voice rooms are not here yet; see docs/plan-calls.md for what they'd need.
import { verifyMessage } from '../../../shared/e2e.js';
import { social } from './messages.js';
import { hit, readObj } from './limits.js';

export const RING_MS = 45e3, BEAT_MS = 90e3, KEEP_MS = 120e3, MAX_CT = 48 * 1024, MAX_KEYS = 12, TURN_TTL = 4 * 3600, MAX_SOCKETS = 5;
// per person: [count, window ms]
export const LIMITS = { start: [30, 3600e3], signal: [600, 60e3], ice: [60, 3600e3], ticket: [60, 60e3], other: [300, 60e3] };
export const STUN = { urls: ['stun:stun.cloudflare.com:3478'] };
const TURN_API = 'https://rtc.live.cloudflare.com/v1/turn/keys/';
const ID = /^[A-Za-z0-9_-]{16,64}$/, DEV = /^[A-Za-z0-9_-]{8,64}$/;
const isB64u = (s, max) => typeof s === 'string' && s.length > 0 && s.length <= max && /^[A-Za-z0-9_-]+$/.test(s);
const b64u = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const box = (env, uid) => env.CALLBOX.get(env.CALLBOX.idFromName('u:' + uid));

/* ---------- ICE servers ---------- */
/** STUN always; TURN (relayed through Cloudflare when a direct path can't be found) when the TURN key is set. Port 53 is left
    out: browsers block it and trying it only slows the call down. */
export async function iceServers(env) {
  if (!env.TURN_KEY_ID || !env.TURN_KEY_TOKEN) return { iceServers: [STUN], turn: false };
  try {
    const r = await fetch(TURN_API + encodeURIComponent(env.TURN_KEY_ID) + '/credentials/generate-ice-servers', { method: 'POST', headers: { authorization: 'Bearer ' + env.TURN_KEY_TOKEN, 'content-type': 'application/json' }, body: JSON.stringify({ ttl: TURN_TTL }) });
    if (!r.ok) throw new Error('TURN ' + r.status);
    const j = await r.json(), list = Array.isArray(j.iceServers) ? j.iceServers : j.iceServers ? [j.iceServers] : [], out = [STUN];
    for (const s of list) {
      const urls = (Array.isArray(s.urls) ? s.urls : [s.urls]).filter(u => typeof u === 'string' && /^(stun|turns?):[A-Za-z0-9.:?=_-]{3,200}$/.test(u) && !/:53(\?|$)/.test(u));
      const turn = urls.filter(u => /^turns?:/.test(u)); if (!turn.length) continue;
      if (typeof s.username !== 'string' || typeof s.credential !== 'string') continue;
      out.push({ urls: turn, username: s.username.slice(0, 500), credential: s.credential.slice(0, 500) });
    }
    return out.length > 1 ? { iceServers: out, turn: true, ttl: TURN_TTL } : { iceServers: [STUN], turn: false };
  } catch (e) { return { iceServers: [STUN], turn: false, error: 'TURN is not available right now' }; }
}

/* ---------- one person's live events (the Durable Object's logic, apart so tests can drive it) ---------- */
export class Box {
  /** io: { now(), sockets(): [{ device, send(text) }] } */
  constructor(io) { this.io = io; this.q = []; this.seq = 0; this.waiters = new Set(); }
  /** an event for this person's devices: all of them, only `to`, or all but `except`. Returns how many sockets got it. */
  push(ev, { to, except } = {}) {
    const now = this.io.now(); this.seq = Math.max(this.seq + 1, now); const item = { seq: this.seq, at: now, to: to || null, except: except || null, ev: { ...ev, seq: this.seq } };
    this.q = this.q.filter(x => now - x.at < KEEP_MS).slice(-299); this.q.push(item);
    let n = 0; for (const s of this.io.sockets()) if (this.for(item, s.device)) { try { s.send(JSON.stringify(item.ev)); n++; } catch (e) { } }
    const w = [...this.waiters]; this.waiters.clear(); w.forEach(f => f());
    return n;
  }
  for(item, device) { return (!item.to || item.to === device) && (!item.except || item.except !== device); }
  /** events after `after` for this device; a device that has seen nothing yet (after 0) gets the last RING_MS, so a call that is ringing still rings */
  since(device, after) { const now = this.io.now(), from = after > 0 ? after : now - RING_MS; return this.q.filter(x => (after > 0 ? x.seq > from : x.at >= from) && now - x.at < KEEP_MS && this.for(x, device)).map(x => x.ev); }
  async poll(device, after, wait) {
    if (!this.since(device, after).length && wait > 0 && after > 0) { let f; await new Promise(res => { f = res; this.waiters.add(res); setTimeout(res, wait * 1000); }); this.waiters.delete(f); }
    return { events: this.since(device, after), seq: Math.max(this.seq, after > 0 ? after : 0) || this.io.now(), now: this.io.now() };
  }
}
/* One per person: their devices' sockets (hibernation API) and the last two minutes of events for a device that reconnects or polls. */
export class CallBox {
  constructor(state) { this.state = state; this.box = new Box({ now: () => Date.now(), sockets: () => state.getWebSockets().map(ws => ({ device: (ws.deserializeAttachment() || {}).device, send: t => ws.send(t) })) }); }
  async fetch(req) {
    const u = new URL(req.url), device = u.searchParams.get('device') || '', after = +u.searchParams.get('after') || 0, j = o => new Response(JSON.stringify(o), { headers: { 'content-type': 'application/json' } });
    if (u.pathname === '/push' && req.method === 'POST') { const b = await req.json(); return j({ sent: this.box.push(b.ev, b) }); }
    if (u.pathname === '/poll') return j(await this.box.poll(device, after, Math.min(25, Math.max(0, +u.searchParams.get('wait') || 0))));
    if (u.pathname === '/connect') {
      const mine = this.state.getWebSockets().filter(ws => (ws.deserializeAttachment() || {}).device === device);
      for (const ws of mine) { try { ws.close(4001, 'Replaced'); } catch (e) { } } /* one socket per device: a reconnect replaces the old one */
      if (this.state.getWebSockets().length >= MAX_SOCKETS * 2) return new Response('Too many connections', { status: 429 });
      const pair = new WebSocketPair(); this.state.acceptWebSocket(pair[1], [device]); pair[1].serializeAttachment({ device });
      pair[1].send(JSON.stringify({ t: 'hello', seq: this.box.seq || Date.now(), events: this.box.since(device, after) }));
      return new Response(null, { status: 101, webSocket: pair[0] });
    }
    return new Response('Not found', { status: 404 });
  }
  webSocketMessage(ws, data) { let m; try { m = JSON.parse(String(data).slice(0, 2000)); } catch (e) { return; } if (m && m.t === 'ping') { try { ws.send(JSON.stringify({ t: 'pong', now: Date.now() })); } catch (e) { } } }
  webSocketClose(ws, code) { try { ws.close(code === 1005 ? 1000 : code, 'bye'); } catch (e) { } }
  webSocketError(ws) { try { ws.close(1011, 'error'); } catch (e) { } }
}
async function push(env, uid, ev, opt = {}) {
  if (!env.CALLBOX) return 0;
  try { const r = await box(env, uid).fetch('https://box/push', { method: 'POST', body: JSON.stringify({ ev, to: opt.to || null, except: opt.except || null }) }); return ((await r.json()) || {}).sent | 0; } catch (e) { return 0; }
}

/* ---------- checks ---------- */
const myDevice = (env, uid, id) => DEV.test(String(id || '')) ? env.DB.prepare('SELECT * FROM devices WHERE device_id = ? AND uid = ? AND revoked IS NULL').bind(id, uid).first() : null;
const devicesOf = async (env, uid) => new Set(((await env.DB.prepare('SELECT device_id FROM devices WHERE uid = ? AND revoked IS NULL').bind(uid).all()).results || []).map(r => r.device_id));
const ENV_KEYS = new Set(['id', 'ct', 'sig', 'keys']);
/** An encrypted signaling envelope from `dev` for call `callId`, wrapped only for devices in `allowed`. Anything else in it
    (a plain "sdp", "candidate", "type") is refused: signaling is end-to-end encrypted or it doesn't go. Returns the clean
    envelope, or { error }. */
export async function checkEnv(dev, callId, e, allowed) {
  if (!e || typeof e !== 'object' || Array.isArray(e)) return { error: 'The call details are missing' };
  if (Object.keys(e).some(k => !ENV_KEYS.has(k))) return { error: 'Signaling must be end-to-end encrypted', code: 'plaintext' };
  if (!ID.test(String(e.id || '')) || !isB64u(e.ct, MAX_CT) || !isB64u(e.sig, 200) || !Array.isArray(e.keys) || !e.keys.length || e.keys.length > MAX_KEYS) return { error: 'The call details are damaged or too large' };
  const keys = [], seen = new Set();
  for (const k of e.keys) {
    if (!k || typeof k !== 'object' || !DEV.test(String(k.device || '')) || !isB64u(k.wrapped, 100) || seen.has(k.device)) return { error: 'Bad key list' };
    if (!allowed.has(k.device)) return { error: "Those keys aren't for this call's devices", code: 'stale-devices', devices: [...allowed] };
    seen.add(k.device); keys.push({ device: k.device, wrapped: k.wrapped });
  }
  let pub; try { pub = { id: dev.device_id, sign: JSON.parse(dev.sign_pub) }; } catch (x) { return { error: 'Register this device first' }; }
  if (!(await verifyMessage(pub, { chatId: 'call:' + callId, id: e.id, device: dev.device_id, ct: e.ct, sig: e.sig }))) return { error: 'Bad signature' };
  return { env: { id: e.id, device: dev.device_id, ct: e.ct, sig: e.sig, keys } };
}
/** May `uid` call the other person in DM `chatId`? { other, silent } or { status, error, code }. */
export async function mayCall(env, uid, chatId) {
  if (!/^[A-Za-z0-9_-]{8,64}$/.test(String(chatId || ''))) return { status: 404, error: 'No such chat' };
  const chat = await env.DB.prepare('SELECT id, kind FROM chats WHERE id = ?').bind(chatId).first();
  const mem = chat ? (await env.DB.prepare('SELECT uid, state, muted FROM chat_members WHERE chat_id = ?').bind(chatId).all()).results : [];
  const me = mem.find(x => x.uid === uid); if (!chat || !me) return { status: 404, error: 'No such chat' };
  if (chat.kind !== 'dm') return { status: 400, error: 'Group calls are not available yet', code: 'group' };
  const o = mem.find(x => x.uid !== uid); if (!o || mem.length !== 2) return { status: 404, error: 'Nobody to call' };
  if (await social.isBlocked(env, uid, o.uid)) return { status: 403, error: "You can't call this person", code: 'blocked' };
  if (o.state === 'request') return { status: 403, error: "They haven't accepted your messages yet. You can call once they do.", code: 'request' };
  if (o.state === 'declined') return { status: 403, error: "This person doesn't take calls from you", code: 'declined' };
  const mutedMe = await env.DB.prepare('SELECT 1 FROM mutes WHERE uid = ? AND muted = ?').bind(o.uid, uid).first().catch(() => null);
  return { other: o.uid, mine: me, silent: !!o.muted || !!mutedMe };
}
/** Calls that can't still be going: ringing past RING_MS is missed, active without a heartbeat for BEAT_MS ended. */
export async function tidy(env, uids, now = Date.now()) {
  const a = uids[0], b = uids[1] || uids[0];
  await env.DB.batch([
    env.DB.prepare("UPDATE calls SET status = 'missed', reason = 'timeout', ended = created + ?1 WHERE status = 'ringing' AND created < ?2 AND (caller IN (?3, ?4) OR callee IN (?3, ?4))").bind(RING_MS, now - RING_MS - 10e3, a, b),
    env.DB.prepare("UPDATE calls SET status = 'ended', reason = 'lost', ended = seen, duration = MAX(0, seen - answered) WHERE status = 'active' AND seen < ?1 AND (caller IN (?2, ?3) OR callee IN (?2, ?3))").bind(now - BEAT_MS, a, b)]);
}
const busyWith = (env, uid) => env.DB.prepare("SELECT * FROM calls WHERE status IN ('ringing', 'active') AND (caller = ?1 OR callee = ?1) ORDER BY created DESC LIMIT 1").bind(uid).first();
/** what a person sees of a call: the metadata, from their side */
export function callOut(r, me, handles = {}) {
  const peer = r.caller === me ? r.callee : r.caller;
  return { id: r.id, chatId: r.chat_id, outgoing: r.caller === me, peer: { uid: peer, handle: handles[peer] || null }, video: !!r.video, status: r.status, reason: r.reason || null,
    created: r.created, answered: r.answered || null, ended: r.ended || null, duration: r.duration || (r.status === 'ended' && r.answered && r.ended ? r.ended - r.answered : null), ...(r.callee === me && r.silent ? { silent: true } : {}) };
}
const outFor = async (env, r, me) => callOut(r, me, await social.handles(env, [r.caller, r.callee]));

/* ---------- routes ---------- */
export async function callRoute(req, env, p, m, { firebaseUser, json, fail }) {
  if (!p.startsWith('/v1/call/')) return null;
  const url = new URL(req.url), q = k => url.searchParams.get(k);
  let uid = null;
  if (p === '/v1/call/ws' && q('t')) { const tk = await env.DB.prepare('DELETE FROM ws_tickets WHERE ticket = ? AND expires > ? RETURNING uid, chat_id, device').bind(String(q('t')).slice(0, 100), Date.now()).first();
    if (!tk || tk.chat_id !== 'call' || tk.device !== q('device')) return fail(401, 'Sign in first'); uid = tk.uid; }
  else { const u = await firebaseUser(req, env); if (!u) return fail(401, 'Sign in first'); uid = u.uid; }
  const DB = env.DB, now = Date.now();
  const limited = async what => { const [max, ms] = LIMITS[what] || LIMITS.other; if (!(await hit(env, uid + ':call-' + what, max, ms))) return null; const win = Math.floor(now / ms) * ms; return json({ error: 'Too many requests. Wait a moment and try again.', retryAfter: Math.ceil((win + ms - now) / 1000) }, 429); };

  if (p === '/v1/call/ws' && m === 'GET') {
    if ((req.headers.get('upgrade') || '').toLowerCase() !== 'websocket') return fail(426, 'Open this as a WebSocket');
    if (!env.CALLBOX) return fail(503, 'Calls are not enabled');
    return box(env, uid).fetch(new Request(`https://box/connect?device=${encodeURIComponent(q('device'))}&after=${+q('after') || 0}`, req)); // who is set here, from the ticket
  }
  { const l = await limited(p === '/v1/call/ice' ? 'ice' : p === '/v1/call/ws-ticket' ? 'ticket' : p === '/v1/call/start' ? 'start' : /\/signal$/.test(p) ? 'signal' : 'other'); if (l) return l; }
  if (p === '/v1/call/ice' && m === 'GET') return json(await iceServers(env));
  if (p === '/v1/call/active' && m === 'GET') { await tidy(env, [uid], now); const r = await busyWith(env, uid); return json({ call: r ? await outFor(env, r, uid) : null }); }
  if (p === '/v1/call/history' && m === 'GET') {
    const chat = q('chat'); if (!/^[A-Za-z0-9_-]{8,64}$/.test(String(chat || '')) || !(await DB.prepare('SELECT 1 FROM chat_members WHERE chat_id = ? AND uid = ?').bind(chat, uid).first())) return fail(404, 'No such chat');
    await tidy(env, [uid], now);
    const rows = (await DB.prepare('SELECT * FROM calls WHERE chat_id = ?1 AND (caller = ?2 OR callee = ?2) ORDER BY created DESC LIMIT ?3').bind(chat, uid, Math.max(1, Math.min(200, +q('limit') || 100))).all()).results;
    const handles = await social.handles(env, [...new Set(rows.flatMap(r => [r.caller, r.callee]))]);
    return json({ calls: rows.map(r => callOut(r, uid, handles)) });
  }
  /* the rest needs the CallBox (live delivery); history works without it */
  if (!env.CALLBOX) return fail(503, 'Calls are not enabled');
  const body = m === 'POST' ? await readObj(req) : {};
  if (p === '/v1/call/ws-ticket' && m === 'POST') {
    const d = String(body.device || ''); if (!(await myDevice(env, uid, d))) return fail(403, 'Register this device first');
    const t = b64u(crypto.getRandomValues(new Uint8Array(24))); await DB.prepare('INSERT INTO ws_tickets (ticket, uid, chat_id, device, expires) VALUES (?, ?, ?, ?, ?)').bind(t, uid, 'call', d, now + 60e3).run();
    return json({ ticket: t, expires: now + 60e3, url: `/v1/call/ws?t=${encodeURIComponent(t)}&device=${encodeURIComponent(d)}` });
  }
  if (p === '/v1/call/poll' && m === 'GET') {
    const d = q('device'); if (!(await myDevice(env, uid, d))) return fail(403, 'Register this device first');
    const r = await box(env, uid).fetch(`https://box/poll?device=${encodeURIComponent(d)}&after=${+q('after') || 0}&wait=${Math.min(25, Math.max(0, +q('wait') || 0))}`); return json(await r.json());
  }
  if (p === '/v1/call/start' && m === 'POST') {
    const dev = await myDevice(env, uid, body.device); if (!dev) return fail(403, 'Register this device first');
    if (!ID.test(String(body.id || ''))) return fail(400, 'Call id missing');
    const g = await mayCall(env, uid, body.chatId); if (g.error) return json({ error: g.error, ...(g.code ? { code: g.code } : {}) }, g.status);
    const theirs = await devicesOf(env, g.other); if (!theirs.size) return fail(404, "This person can't take calls yet");
    const ck = await checkEnv(dev, body.id, body.env, theirs); if (ck.error) return json(ck, ck.code === 'stale-devices' ? 409 : 400);
    if (await DB.prepare('SELECT 1 FROM calls WHERE id = ?').bind(body.id).first()) return fail(409, 'Call id is already in use');
    await tidy(env, [uid, g.other], now);
    if (await busyWith(env, uid)) return fail(409, "You're already on a call");
    const video = body.video === true ? 1 : 0, row = { id: body.id, chat_id: body.chatId, caller: uid, callee: g.other, caller_device: dev.device_id, callee_device: null, video, created: now, seen: now, silent: g.silent ? 1 : 0, answered: null, ended: null, duration: null, reason: null };
    if (await busyWith(env, g.other)) { /* they're on another call: busy for me, a missed call for them */
      Object.assign(row, { status: 'busy', ended: now, reason: 'busy' });
      await DB.prepare('INSERT INTO calls (id, chat_id, caller, callee, caller_device, video, status, reason, created, ended, seen, silent) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').bind(row.id, row.chat_id, uid, g.other, row.caller_device, video, 'busy', 'busy', now, now, now, row.silent).run();
      await push(env, g.other, { t: 'missed', call: await outFor(env, row, g.other) });
      return json({ error: 'Busy', code: 'busy', call: await outFor(env, row, uid) }, 409);
    }
    row.status = 'ringing';
    await DB.batch([DB.prepare('INSERT INTO calls (id, chat_id, caller, callee, caller_device, video, status, created, seen, silent) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').bind(row.id, row.chat_id, uid, g.other, row.caller_device, video, 'ringing', now, now, row.silent),
      DB.prepare("UPDATE chat_members SET state = 'inbox' WHERE chat_id = ? AND uid = ? AND state IN ('request', 'hidden', 'declined')").bind(row.chat_id, uid), /* calling back from Requests accepts it, as a reply does */
      DB.prepare("UPDATE chat_members SET state = 'inbox' WHERE chat_id = ? AND uid = ? AND state = 'hidden'").bind(row.chat_id, g.other)]);
    const sent = await push(env, g.other, { t: 'ring', call: await outFor(env, row, g.other), env: ck.env });
    return json({ call: await outFor(env, row, uid), delivered: sent });
  }

  const cm = p.match(/^\/v1\/call\/([A-Za-z0-9_-]{16,64})\/(accept|decline|cancel|hangup|signal|beat)$/); if (!cm || m !== 'POST') return fail(404, 'Not found');
  const id = cm[1], what = cm[2];
  let row = await DB.prepare('SELECT * FROM calls WHERE id = ?').bind(id).first();
  if (!row || (row.caller !== uid && row.callee !== uid)) return fail(404, 'No such call'); // only the two people learn a call exists
  const dev = await myDevice(env, uid, body.device); if (!dev) return fail(403, 'Register this device first');
  const caller = row.caller === uid, peer = caller ? row.callee : row.caller, myDev = caller ? row.caller_device : row.callee_device, peerDev = caller ? row.callee_device : row.caller_device;
  if (row.status === 'ringing' && now - row.created > RING_MS + 10e3) { await tidy(env, [uid], now); row = await DB.prepare('SELECT * FROM calls WHERE id = ?').bind(id).first(); }
  const live = row.status === 'ringing' || row.status === 'active';
  const ended = async () => json({ error: 'This call has ended', code: 'ended', call: await outFor(env, row, uid) }, 409);
  const fresh = async () => outFor(env, await DB.prepare('SELECT * FROM calls WHERE id = ?').bind(id).first(), uid);
  const tell = async (who, t, opt) => push(env, who, { t, call: await outFor(env, await DB.prepare('SELECT * FROM calls WHERE id = ?').bind(id).first(), who), ...(opt && opt.env ? { env: opt.env } : {}) }, opt);
  /* this side's device: the one that placed or took the call (while it rings, any of the callee's devices may answer or decline) */
  const onMyDevice = myDev ? myDev === dev.device_id : !caller;

  if (what === 'beat') { if (!onMyDevice) return fail(403, 'This call is on another device'); if (row.status === 'active') await DB.prepare('UPDATE calls SET seen = ? WHERE id = ?').bind(now, id).run(); return json({ call: await fresh() }); }
  if (!live) return ended();
  if (what === 'accept') {
    if (caller) return fail(400, "You can't answer your own call"); if (row.status !== 'ringing') return fail(409, 'This call was answered on another device');
    const ck = await checkEnv(dev, id, body.env, new Set([row.caller_device])); if (ck.error) return json(ck, 400);
    const r = await DB.prepare("UPDATE calls SET status = 'active', answered = ?1, seen = ?1, callee_device = ?2 WHERE id = ?3 AND status = 'ringing'").bind(now, dev.device_id, id).run();
    if (!r.meta.changes) return fail(409, 'This call was answered on another device');
    await tell(row.caller, 'accepted', { to: row.caller_device, env: ck.env }); await tell(uid, 'taken', { except: dev.device_id });
    return json({ call: await fresh() });
  }
  if (what === 'decline' || (what === 'hangup' && !caller && row.status === 'ringing')) {
    if (caller) return fail(400, 'Use cancel or hangup');
    if (row.status !== 'ringing') { if (what === 'decline') return fail(409, 'This call was answered on another device'); }
    const busy = what === 'decline' && body.busy === true;
    const r = await DB.prepare("UPDATE calls SET status = ?1, reason = ?2, ended = ?3 WHERE id = ?4 AND status = 'ringing'").bind(busy ? 'busy' : 'declined', busy ? 'busy' : 'declined', now, id).run();
    if (!r.meta.changes) return ended();
    await tell(row.caller, 'declined', { to: row.caller_device }); await tell(uid, 'ended', { except: dev.device_id });
    return json({ call: await fresh() });
  }
  if (what === 'cancel' || (what === 'hangup' && caller && row.status === 'ringing')) {
    if (!caller) return fail(400, 'Use decline'); if (!onMyDevice) return fail(403, 'This call is on another device');
    if (row.status !== 'ringing') return fail(409, 'They answered; hang up instead');
    const reason = body.reason === 'timeout' ? 'timeout' : 'cancel';
    const r = await DB.prepare("UPDATE calls SET status = 'missed', reason = ?1, ended = ?2 WHERE id = ?3 AND status = 'ringing'").bind(reason, now, id).run();
    if (!r.meta.changes) return ended();
    await tell(peer, 'cancelled'); return json({ call: await fresh() });
  }
  if (what === 'hangup') {
    if (!onMyDevice) return fail(403, 'This call is on another device');
    const reason = body.reason === 'failed' ? 'failed' : 'hangup';
    const r = await DB.prepare("UPDATE calls SET status = 'ended', reason = ?1, ended = ?2, seen = ?2, duration = MAX(0, ?2 - answered) WHERE id = ?3 AND status = 'active'").bind(reason, now, id).run();
    if (!r.meta.changes) return ended();
    await tell(peer, 'ended', { to: peerDev }); await tell(uid, 'ended', { except: dev.device_id });
    return json({ call: await fresh() });
  }
  if (what === 'signal') {
    if (!onMyDevice || (!caller && row.status !== 'active')) return fail(403, 'This call is on another device');
    const allowed = peerDev ? new Set([peerDev]) : await devicesOf(env, peer); /* while it rings, the caller's candidates go to every device that may answer */
    const ck = await checkEnv(dev, id, body.env, allowed); if (ck.error) return json(ck, 400);
    if (row.status === 'active') await DB.prepare('UPDATE calls SET seen = ? WHERE id = ?').bind(now, id).run();
    await push(env, peer, { t: 'signal', call: { id }, env: ck.env }, peerDev ? { to: peerDev } : {});
    return json({ ok: true });
  }
  return fail(404, 'Not found');
}
