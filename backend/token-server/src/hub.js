// Compass Connect (bh-connect): play music on one of your devices from another, like Spotify Connect.
// One Durable Object per signed-in user (DeviceHub, binding HUBS) knows that user's devices, which one is playing (the active
// device) and what it is playing. Devices talk to it over a WebSocket (phone/web) or by long-polling (the desktop app, whose
// page reaches the server only through its sign-in bridge). Only the same user's devices ever meet: the hub is picked by the
// signed-in uid on the server, never by anything the client sends.
// Routes (signed in):
//   POST /v1/hub/register {deviceId, name, kind, canPlay, canOpenDaw}   add or refresh this device; answers the snapshot
//   GET  /v1/hub?device=&v=&wait=   snapshot {v, devices, active, state, cmds}; wait (s, max 25) holds it until something changes
//   POST /v1/hub/state {device, state, claim}   what this device is playing (claim: the person started playback here)
//   POST /v1/hub/cmd {device, to, cmd, args}    a command to another of your devices (see CMDS)
//   POST /v1/hub/bye {device}                   this device goes offline
//   POST /v1/hub/ws-ticket {device}             one-minute single-use ticket; then GET /v1/hub/ws?t=&device= (WebSocket)
//   PUT  /v1/cloud/file/relay~<key> (or /v1/hub/relay/<key>)  the desktop sends a computer-only file for your phone: kept 24 h,
//        never counted against cloud storage (R2 relay/<uid>/<key>)
//   POST /v1/hub/relay-link {key}               a signed play/download link for a relayed file, or 404
import { hit, slowDown, clientIp, readObj } from './limits.js';

export const RELAY_TTL = 864e5, RELAY_MAX = 95 * 1024 * 1024, MAX_DEVICES = 12, ONLINE_MS = 45e3, CMD_TTL = 60e3;
const ID = /^[A-Za-z0-9_-]{8,64}$/, TID = /^[A-Za-z0-9:_.-]{1,120}$/;
export const KINDS = ['desktop', 'phone', 'web'];
export const CMDS = ['play', 'pause', 'resume', 'seek', 'next', 'prev', 'volume', 'repeat', 'transfer', 'daw-open', 'file-req', 'file-ready', 'cloud-on'];
const PLAY_CMDS = new Set(['play', 'pause', 'resume', 'seek', 'next', 'prev', 'volume', 'repeat', 'transfer']);
/* bh-connect3: with Playback sync off a device is out of the hub, except these (songs only on your computer, and the cloud setting) */
export const ALWAYS = new Set(['file-req', 'file-ready', 'cloud-on']);
export const OSES = ['windows', 'mac', 'linux', 'chromeos', 'ios', 'android'];
const REPEAT = ['off', 'all', 'one'];
/* the Compass Music Player app and a browser on the same computer: same public address (only a salted hash is kept) and same OS */
export const nearBy = (a, b) => !!(a && b && a.id !== b.id && a.iph && a.iph === b.iph && a.os && a.os === b.os && ((a.kind === 'web' && b.kind === 'desktop') || (a.kind === 'desktop' && b.kind === 'web')));
const str = (x, n) => typeof x === 'string' ? x.replace(/[\u0000-\u001f\u007f‪-‮⁦-⁩]/g, '').trim().slice(0, n) : '';
const num = (x, lo, hi) => { const v = Number(x); return Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : null; };
const tid = x => typeof x === 'string' && TID.test(x) ? x : null;
const ids = x => Array.isArray(x) ? x.slice(0, 500).map(tid).filter(Boolean) : [];
const COVER = /^(art:[A-Za-z0-9_.-]{1,100}|\/v1\/[A-Za-z0-9_\-./%?=&:~]{1,400}|https:\/\/[A-Za-z0-9_\-./%?=&:~]{1,400})$/;

export function cleanDevice(b) {
  if (!b || !ID.test(String(b.deviceId || ''))) return null;
  const kind = KINDS.includes(b.kind) ? b.kind : 'web';
  const sync = b.sync !== false; /* Playback sync (bh-connect3): off = not a player, not a remote, no commands but ALWAYS */
  return { id: b.deviceId, name: str(b.name, 60) || (kind === 'desktop' ? 'Computer' : kind === 'phone' ? 'Phone' : 'Web browser'), kind, os: OSES.includes(b.os) ? b.os : '', sync, canPlay: sync && b.canPlay !== false, canOpenDaw: sync && kind === 'desktop' && !!b.canOpenDaw };
}
export function cleanState(s) {
  if (!s || typeof s !== 'object') return null;
  const o = { colId: tid(s.colId), trackId: tid(s.trackId), trackIds: ids(s.trackIds), index: num(s.index, 0, 499) ?? 0, title: str(s.title, 200), artist: str(s.artist, 200), album: str(s.album, 200),
    cover: typeof s.cover === 'string' && COVER.test(s.cover) ? s.cover : '', position: num(s.position, 0, 86400) ?? 0, duration: num(s.duration, 0, 86400) ?? 0, paused: s.paused !== false, volume: num(s.volume, 0, 1) ?? 1, muted: s.muted === true, repeat: REPEAT.includes(s.repeat) ? s.repeat : 'off', age: num(s.age, 0, 5000) ?? 0 };
  o.index = Math.round(o.index); return o;
}
/* every command's arguments, checked; null = refused */
export function cleanArgs(cmd, a) {
  a = a && typeof a === 'object' ? a : {};
  switch (cmd) {
    case 'play': case 'transfer': { const o = { colId: tid(a.colId), trackIds: ids(a.trackIds), index: Math.round(num(a.index, 0, 499) ?? 0), position: num(a.position, 0, 86400) ?? 0, paused: a.paused === true };
      if (!o.trackIds.length && !o.colId) return null; if (o.trackIds.length && o.index >= o.trackIds.length) o.index = 0; if (a.volume != null) o.volume = num(a.volume, 0, 1); if (a.at != null) o.at = num(a.at, 0, 9e15); if (REPEAT.includes(a.repeat)) o.repeat = a.repeat; if (a.muted != null) o.muted = a.muted === true; return o; } /* at: server time the position was read (the target adds what has played since) */
    case 'pause': case 'resume': case 'next': case 'prev': return {};
    case 'seek': { const p = num(a.position, 0, 86400); return p == null ? null : { position: p }; }
    case 'volume': { const v = num(a.volume, 0, 1); return v == null ? null : { volume: v, ...(a.muted != null ? { muted: a.muted === true } : {}) }; }
    case 'repeat': return REPEAT.includes(a.mode) ? { mode: a.mode } : null;
    case 'daw-open': return tid(a.trackId) ? { trackId: a.trackId } : null;
    case 'file-req': return tid(a.key) ? { key: a.key } : null;
    case 'cloud-on': return {}; /* bh-cloudset: the web asks the computer to turn its cloud library on (the account setting is saved first) */
    case 'file-ready': return tid(a.key) ? { key: a.key, ok: a.ok === true, error: str(a.error, 200) } : null;
  }
  return null;
}
/* audio settings that follow the account (bh-connect3): equalizer and auto-play next */
export function cleanSettings(x) {
  if (!x || typeof x !== 'object') return null; const o = {};
  if (x.eq && typeof x.eq === 'object') { const g = Array.isArray(x.eq.g) ? x.eq.g.slice(0, 5).map(v => Math.round(num(v, -12, 12) ?? 0)) : []; if (g.length !== 5) return null; o.eq = { on: x.eq.on === true, preset: str(x.eq.preset, 20).replace(/[^a-z0-9-]/gi, ''), g }; }
  if (x.autoNext != null) o.autoNext = x.autoNext !== false;
  return Object.keys(o).length ? o : null;
}

/* the hub's logic, apart from the Durable Object so tests can drive it directly. io: { now(), save(data), push(deviceId|null, msg), sockets(deviceId) } */
export class Hub {
  constructor(data, io) { this.io = io; const d = data || {}; this.devices = d.devices || {}; this.active = d.active || null; this.state = d.state || null; this.settings = d.settings || null; this.v = d.v || 1; this.q = {}; this.waiters = new Set(); this.rate = {}; this.waiting = {}; }
  persist() { this.io.save({ devices: this.devices, active: this.active, state: this.state, settings: this.settings, v: this.v }); }
  online(id, now = this.io.now()) { const d = this.devices[id]; return !!d && !d.gone && (this.io.sockets(id) > 0 || (this.waiting[id] || 0) > 0 || now - (d.seen || 0) < ONLINE_MS); }
  snapshot(id) { const now = this.io.now(), me = this.devices[id]; return { v: this.v, now, self: id || null, active: this.active, state: this.state, settings: this.settings, devices: Object.values(this.devices).sort((a, b) => (b.seen || 0) - (a.seen || 0)).map(d => ({ id: d.id, name: d.name, kind: d.kind, canPlay: d.canPlay, canOpenDaw: d.canOpenDaw, sync: d.sync !== false, near: nearBy(me, d), online: this.online(d.id, now), lastSeen: d.seen || 0, self: d.id === id })) }; }
  bump(persist = true) { this.v++; if (persist) this.persist(); const w = [...this.waiters]; this.waiters.clear(); w.forEach(f => f()); this.io.push(null, dev => ({ t: 'hub', ...this.snapshot(dev) })); }
  limited(id, n = 40, ms = 10e3) { const now = this.io.now(), r = this.rate[id] && now - this.rate[id].at < ms ? this.rate[id] : (this.rate[id] = { at: now, n: 0 }); return ++r.n > n; }
  touch(id) { const d = this.devices[id]; if (!d) return false; const was = this.online(id); d.seen = this.io.now(); delete d.gone; if (!was) this.bump(); return true; }
  register(b, iph) {
    const d = cleanDevice(b); if (d && iph) d.iph = iph; if (!d) return { error: [400, 'Bad device'] }; if (this.limited('reg:' + d.id, 10, 60e3)) return { error: [429, 'Too many requests. Wait a moment and try again.'] };
    const now = this.io.now(), list = Object.values(this.devices);
    if (!this.devices[d.id] && list.length >= MAX_DEVICES) { const old = list.filter(x => !this.online(x.id, now)).sort((a, b) => (a.seen || 0) - (b.seen || 0))[0]; if (!old) return { error: [429, 'Too many devices are online'] }; delete this.devices[old.id]; delete this.q[old.id]; if (this.active === old.id) this.active = null; }
    this.devices[d.id] = { ...(this.devices[d.id] || {}), ...d, seen: now }; delete this.devices[d.id].gone; if (!d.sync && this.active === d.id) { this.active = null; this.state = null; } this.bump(); return { ok: this.snapshot(d.id) };
  }
  bye(id) { const d = this.devices[id]; if (!d) return { error: [404, 'Register this device first'] }; d.seen = 0; d.gone = true; this.bump(); /* gone until it registers or asks again (a poll still waiting doesn't count) */ return { ok: { ok: true } }; }
  setState(id, s, claim) {
    if (!this.devices[id]) return { error: [404, 'Register this device first'] }; if (this.limited(id)) return { error: [429, 'Too many requests. Wait a moment and try again.'] };
    const st = cleanState(s); if (!st) return { error: [400, 'Bad state'] }; this.devices[id].seen = this.io.now(); if (this.devices[id].sync === false) return { ok: { ok: true, active: this.active, taken: false } };
    // the active device reports freely; another device takes over only when the person started playback there (claim)
    if (this.active !== id && !(claim && !st.paused)) return { ok: { ok: true, active: this.active, taken: false } };
    const { age, ...rest } = st; this.active = id; this.state = { ...rest, device: id, updatedAt: this.io.now() - age }; /* updatedAt: server time the position was read */ this.bump(); return { ok: { ok: true, active: id, taken: true } };
  }
  command(from, to, cmd, a) {
    if (!this.devices[from]) return { error: [404, 'Register this device first'] }; if (this.limited(from)) return { error: [429, 'Too many requests. Wait a moment and try again.'] };
    if (!CMDS.includes(cmd)) return { error: [400, 'Unknown command'] }; const T = this.devices[to]; if (!T || to === from) return { error: [404, 'No such device'] };
    const args = cleanArgs(cmd, a); if (!args) return { error: [400, 'Bad command'] };
    if (!ALWAYS.has(cmd) && this.devices[from].sync === false) return { error: [400, 'Playback sync is off on this device'] };
    if (!ALWAYS.has(cmd) && T.sync === false) return { error: [409, 'Playback sync is off on that device'] };
    if (PLAY_CMDS.has(cmd) && !T.canPlay) return { error: [400, "This device cannot play music"] };
    if ((cmd === 'daw-open' || cmd === 'file-req' || cmd === 'cloud-on') && T.kind !== 'desktop') return { error: [400, 'Only the desktop app can do that'] };
    if (cmd === 'daw-open' && !T.canOpenDaw) return { error: [400, "This computer cannot open projects"] };
    if (!this.online(to)) return { error: [409, 'This device is offline'] };
    const now = this.io.now(); this.devices[from].seen = now;
    const ev = { t: 'cmd', id: crypto.randomUUID(), from, fromName: this.devices[from].name, cmd, args, at: now };
    if (this.io.sockets(to) > 0) this.io.push(to, () => ev);
    else { const q = (this.q[to] = (this.q[to] || []).filter(x => now - x.at < CMD_TTL)); q.push(ev); if (q.length > 50) q.shift(); }
    const w = [...this.waiters]; this.waiters.clear(); w.forEach(f => f());
    return { ok: { ok: true, id: ev.id } };
  }
  setSettings(id, x) { const d = this.devices[id]; if (!d) return { error: [404, 'Register this device first'] }; if (d.sync === false) return { error: [400, 'Playback sync is off on this device'] }; if (this.limited(id)) return { error: [429, 'Too many requests. Wait a moment and try again.'] };
    const c = cleanSettings(x); if (!c) return { error: [400, 'Bad settings'] }; this.settings = { ...(this.settings || {}), ...c, at: this.io.now(), from: id }; this.bump(); return { ok: { ok: true, settings: this.settings } }; }
  setNet(id, iph) { const d = this.devices[id]; if (d && iph && d.iph !== iph) { d.iph = iph; this.persist(); } }
  drain(id) { const now = this.io.now(), q = (this.q[id] || []).filter(x => now - x.at < CMD_TTL); delete this.q[id]; return q; }
  async poll(id, v, wait) {
    if (!this.devices[id]) return { error: [404, 'Register this device first'] }; this.touch(id);
    const ready = () => this.v > v || (this.q[id] && this.q[id].length);
    if (!ready() && wait > 0) { this.waiting[id] = (this.waiting[id] || 0) + 1; let f; await new Promise(res => { f = res; this.waiters.add(res); setTimeout(res, wait * 1000); }); this.waiters.delete(f); this.waiting[id]--; if (this.devices[id] && !this.devices[id].gone) this.devices[id].seen = this.io.now(); }
    return { ok: { ...this.snapshot(id), cmds: this.drain(id) } };
  }
}

/* One per user. WebSockets use the hibernation API; the hub's lasting data (devices, active device, now playing) is kept in storage. */
export class DeviceHub {
  constructor(state, env) {
    this.state = state; this.ready = state.blockConcurrencyWhile(async () => {
      const data = await state.storage.get('hub');
      this.hub = new Hub(data, { now: () => Date.now(), save: d => { this.state.storage.put('hub', d); },
        sockets: id => state.getWebSockets(id).length,
        push: (id, make) => { const list = id ? state.getWebSockets(id) : state.getWebSockets(); if (!list.length) return; for (const ws of list) { try { const meta = ws.deserializeAttachment() || {}; ws.send(JSON.stringify(make(meta.device))); } catch (e) { } } } });
    });
  }
  async fetch(req) {
    await this.ready; const u = new URL(req.url), device = u.searchParams.get('device') || '', H = this.hub, iph = /^[A-Za-z0-9_-]{8,40}$/.test(u.searchParams.get('iph') || '') ? u.searchParams.get('iph') : ''; if (u.pathname !== '/register') H.setNet(device, iph);
    const out = r => r.error ? new Response(JSON.stringify({ error: r.error[1] }), { status: r.error[0], headers: { 'content-type': 'application/json' } }) : new Response(JSON.stringify(r.ok), { headers: { 'content-type': 'application/json' } });
    if (u.pathname === '/connect') {
      if (!H.devices[device]) return new Response('Register this device first', { status: 404 });
      if (this.state.getWebSockets(device).length >= 3) return new Response('Too many connections', { status: 429 });
      const pair = new WebSocketPair(); this.state.acceptWebSocket(pair[1], [device]); pair[1].serializeAttachment({ device });
      H.devices[device].seen = Date.now(); H.bump(false);
      pair[1].send(JSON.stringify({ t: 'hub', ...H.snapshot(device), cmds: H.drain(device) }));
      return new Response(null, { status: 101, webSocket: pair[0] });
    }
    const b = req.method === 'POST' ? await readObj(req) : {};
    switch (u.pathname) {
      case '/register': return out(H.register(b, iph));
      case '/settings': return out(H.setSettings(device, b.settings));
      case '/poll': return out(await H.poll(device, +u.searchParams.get('v') || 0, Math.min(25, Math.max(0, +u.searchParams.get('wait') || 0))));
      case '/state': return out(H.setState(device, b.state, !!b.claim));
      case '/cmd': return out(H.command(device, String(b.to || ''), String(b.cmd || ''), b.args));
      case '/bye': return out(H.bye(device));
    }
    return new Response('Not found', { status: 404 });
  }
  async webSocketMessage(ws, data) {
    await this.ready; const meta = ws.deserializeAttachment() || {}, H = this.hub; let m; try { m = JSON.parse(String(data).slice(0, 65536)); } catch (e) { return; }
    const reply = r => { try { ws.send(JSON.stringify(r.error ? { t: 'error', error: r.error[1], ref: m.ref } : { t: 'ok', ref: m.ref, ...r.ok })); } catch (e) { } };
    if (!H.devices[meta.device]) { try { ws.close(4004, 'gone'); } catch (e) { } return; }
    if (m.t === 'ping') { H.touch(meta.device); try { ws.send(JSON.stringify({ t: 'pong', now: Date.now() })); } catch (e) { } return; }
    if (m.t === 'state') return reply(H.setState(meta.device, m.state, !!m.claim));
    if (m.t === 'settings') return reply(H.setSettings(meta.device, m.settings));
    if (m.t === 'cmd') return reply(H.command(meta.device, String(m.to || ''), String(m.cmd || ''), m.args));
  }
  async webSocketClose(ws) { await this.ready; try { ws.close(1000, 'bye'); } catch (e) { } const d = (ws.deserializeAttachment() || {}).device; if (d && this.hub.devices[d]) { this.hub.devices[d].seen = Date.now(); this.hub.bump(false); } }
  async webSocketError(ws) { try { ws.close(1011, 'error'); } catch (e) { } }
}

const b64u = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export const relayKey = (uid, key) => `relay/${uid}/${key}`;
export async function relayCleanup(env, now = Date.now()) { // hourly: relayed files go after 24 h
  if (!env.FILES) return 0; let n = 0, cursor;
  do { const l = await env.FILES.list({ prefix: 'relay/', cursor, limit: 500 }); for (const o of l.objects) if (now - +(o.uploaded || 0) > RELAY_TTL) { await env.FILES.delete(o.key); n++; } cursor = l.truncated ? l.cursor : null; } while (cursor);
  return n;
}

export async function hubRoute(req, env, p, m, { firebaseUser, json, fail, streamLink }) {
  const relayPut = p.match(/^\/v1\/cloud\/file\/relay~([^/]+)$/) || p.match(/^\/v1\/hub\/relay\/([^/]+)$/);
  if (!p.startsWith('/v1/hub') && !relayPut) return null;
  const url = new URL(req.url), q = k => url.searchParams.get(k);
  let uid = null;
  if (p === '/v1/hub/ws' && q('t')) { const tk = await env.DB.prepare('DELETE FROM ws_tickets WHERE ticket = ? AND expires > ? RETURNING uid, chat_id, device').bind(String(q('t')).slice(0, 100), Date.now()).first();
    if (!tk || tk.chat_id !== 'hub' || tk.device !== q('device')) return fail(401, 'Sign in first'); uid = tk.uid; }
  else { const u = await firebaseUser(req, env); if (!u) return fail(401, 'Sign in first'); uid = u.uid; }
  if (!env.HUBS) return fail(503, 'Connect is not enabled');
  const ip = clientIp(req), iph = ip === 'noip' ? '' : b64u(await crypto.subtle.digest('SHA-256', new TextEncoder().encode('hub|' + uid + '|' + ip))).slice(0, 22); /* same computer check: a salted hash, never the address */
  const hub = env.HUBS.get(env.HUBS.idFromName('u:' + uid)), to = (path, dev, init) => hub.fetch(new Request(`https://hub${path}?device=${encodeURIComponent(dev || '')}&iph=${iph}` + (init && init.qs || ''), init));
  const devOk = d => typeof d === 'string' && ID.test(d);

  if (relayPut) { if (m !== 'PUT') return fail(405, 'Use PUT');
    const key = decodeURIComponent(relayPut[1]); if (!TID.test(key)) return fail(400, 'Invalid file name'); if (!env.FILES) return fail(503, 'Cloud storage is not enabled');
    if (await hit(env, uid + ':relay', 120, 3600e3)) return slowDown(json);
    const len = +(req.headers.get('content-length') || 0); if (len > RELAY_MAX) return fail(413, 'This file is too large to send from your computer');
    const buf = await req.arrayBuffer(); if (buf.byteLength > RELAY_MAX) return fail(413, 'This file is too large to send from your computer'); if (!buf.byteLength) return fail(400, 'Empty file');
    const type = String(req.headers.get('content-type') || 'application/octet-stream'); await env.FILES.put(relayKey(uid, key), buf, { httpMetadata: { contentType: /^(audio|image)\/[a-z0-9.+-]{1,40}$/i.test(type) ? type : 'application/octet-stream' } });
    return json({ ok: true, key, size: buf.byteLength, expires: Date.now() + RELAY_TTL }); }
  if (p === '/v1/hub/relay-link' && m === 'POST') { const b = await readObj(req), key = String(b.key || ''); if (!TID.test(key)) return fail(400, 'Invalid file name');
    const h = env.FILES && await env.FILES.head(relayKey(uid, key)); if (!h || Date.now() - +h.uploaded > RELAY_TTL) return fail(404, 'This file has not been sent');
    return json({ url: await streamLink(env, '~' + uid, key, uid), size: h.size, type: h.httpMetadata && h.httpMetadata.contentType || '' }); }

  if (p === '/v1/hub/ws-ticket' && m === 'POST') { const b = await readObj(req), d = String(b.device || ''); if (!devOk(d)) return fail(400, 'Bad device');
    if (await hit(env, uid + ':hubws', 60, 60e3)) return slowDown(json);
    const t = b64u(crypto.getRandomValues(new Uint8Array(24))); await env.DB.prepare('INSERT INTO ws_tickets (ticket, uid, chat_id, device, expires) VALUES (?, ?, ?, ?, ?)').bind(t, uid, 'hub', d, Date.now() + 60e3).run();
    return json({ ticket: t, url: `/v1/hub/ws?t=${encodeURIComponent(t)}&device=${encodeURIComponent(d)}` }); }
  if (p === '/v1/hub/ws' && m === 'GET') { if ((req.headers.get('upgrade') || '').toLowerCase() !== 'websocket') return fail(426, 'Open this as a WebSocket'); if (!devOk(q('device'))) return fail(400, 'Bad device');
    return hub.fetch(new Request(`https://hub/connect?device=${encodeURIComponent(q('device'))}&iph=${iph}`, req)); }
  if (p === '/v1/hub' && m === 'GET') { if (!devOk(q('device'))) return fail(400, 'Bad device'); return to('/poll', q('device'), { qs: `&v=${+q('v') || 0}&wait=${Math.min(25, +q('wait') || 0)}` }); }
  const post = sub => async () => { const b = await req.json().catch(() => null); if (!b || typeof b !== 'object') return fail(400, 'Bad request'); const d = sub === '/register' ? b.deviceId : b.device; if (!devOk(d)) return fail(400, 'Bad device');
    return to(sub, d, { method: 'POST', body: JSON.stringify(b), headers: { 'content-type': 'application/json' } }); };
  if (m === 'POST' && ['/v1/hub/register', '/v1/hub/state', '/v1/hub/cmd', '/v1/hub/bye', '/v1/hub/settings'].includes(p)) { if (p === '/v1/hub/register' && await hit(env, uid + ':hubreg', 30, 60e3)) return slowDown(json); return post(p.slice(7))(); }
  return fail(404, 'Not found');
}
