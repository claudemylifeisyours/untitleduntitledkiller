// Compass Connect (bh-connect): play music on one of your devices from another, like Spotify Connect.
// One Durable Object per signed-in user (DeviceHub, binding HUBS) knows that user's devices, which one is playing (the active
// device) and what it is playing. Devices talk to it over a WebSocket (phone/web) or by long-polling (the desktop app, whose
// page reaches the server only through its sign-in bridge). Only the same user's devices ever meet: the hub is picked by the
// signed-in uid on the server, never by anything the client sends.
// Routes (signed in):
//   POST /v1/hub/register {deviceId, name, kind, os, platform, sync, canPlay, canOpenDaw}   add or refresh this device; answers the snapshot
//        kind: 'desktop' (the Windows/Mac/Linux app; os says which), 'phone' (phone app or a browser on a phone), 'web' (any other
//        browser) or 'tv'. A TV also sends platform, one of PLATFORMS below (today only 'firetv', shown as "Fire TV"; a new TV
//        platform such as 'tizen' = Samsung TV is one more entry in PLATFORMS). A TV with no platform is taken as the first one.
//        A TV can be controlled from any other device but cannot control anything: /v1/hub/cmd with a play or transfer
//        command sent by a TV answers 403. cmd 'view' {mode:'cover'|'3d'} (only TO a TV) switches its CD Player screen between the flat cover
//        art and the 3D model; the TV reports its current view as state.view.
//        A TV with a play or transfer command sent by it answers 403. A TV still reports what it plays (/v1/hub/state) and answers a transfer (handoff-ack).
//        Snapshot devices carry {id, name, kind, os, platform, label, ...}; label is the plain-words kind ("Fire TV", "Computer · Windows", "Phone", "Web browser").
//   GET  /v1/hub?device=&v=&wait=   snapshot {v, devices, active, state, cmds}; wait (s, max 25) holds it until something changes
//   POST /v1/hub/state {device, state, claim}   what this device is playing (claim: the person started playback here)
//   POST /v1/hub/cmd {device, to, cmd, args}    a command to another of your devices (see CMDS)
//   POST /v1/hub/bye {device}                   this device goes offline
//   POST /v1/hub/forget {device, id}            remove another of your devices from the list (it comes back only if it signs in and opens again)
//   POST /v1/hub/ws-ticket {device}             one-minute single-use ticket; then GET /v1/hub/ws?t=&device= (WebSocket)
//   PUT  /v1/cloud/file/relay~<key> (or /v1/hub/relay/<key>)  the desktop sends a computer-only file for your phone: kept 24 h,
//        never counted against cloud storage (R2 relay/<uid>/<key>)
//   POST /v1/hub/relay-link {key}               a signed play/download link for a relayed file, or 404
// Send to phone (bh-sendphone): the desktop app puts a song on the account's phone as a plain download. Same R2 relay area, but kept 7 days,
// deleted when the phone confirms, 2 GB a day per account, and never counted against cloud storage. Nothing is synced.
//   POST /v1/hub/send-begin {id, to, size, meta}      say what is coming (title, artist, album, from, file, project, dur, type)
//   PUT  /v1/cloud/file/send~<id> | sendc~<id>        the song | its cover (the desktop bridge only reaches /v1/cloud/file/)
//   GET  /v1/hub/sends?device=                        what is waiting for this device, with signed links
//   POST /v1/hub/send-done {id}                       the phone has it: delete it from the server
//   POST /v1/hub/send-clear                           drop everything waiting for this account
import { hit, slowDown, clientIp, readObj } from './limits.js';

export const RELAY_TTL = 864e5, RELAY_MAX = 95 * 1024 * 1024, MAX_DEVICES = 12, ONLINE_MS = 45e3, SHOW_MS = 7 * 864e5, KEEP_MS = 30 * 864e5, CMD_TTL = 60e3;
const ID = /^[A-Za-z0-9_-]{8,64}$/, TID = /^[A-Za-z0-9:_.-]{1,120}$/;
export const KINDS = ['desktop', 'phone', 'web', 'tv'];
/* TV platforms we ship on: key -> label. Add a line here for a new one (e.g. tizen: 'Samsung TV'); nothing else changes. */
export const PLATFORMS = { firetv: 'Fire TV' };
const OS_LABEL = { windows: 'Windows', mac: 'Mac', linux: 'Linux', chromeos: 'ChromeOS', ios: 'iPhone', android: 'Android' };
export const CMDS = ['play', 'pause', 'resume', 'seek', 'next', 'prev', 'volume', 'repeat', 'transfer', 'daw-open', 'file-req', 'file-ready', 'cloud-on', 'send-ready', 'handoff-ack', 'view'];
/* what a TV may not send (besides every play command); it may still answer a transfer (handoff-ack) */
const TV_NO = new Set(['daw-open', 'file-req', 'cloud-on', 'send-ready', 'view']);
export const VIEWS = ['cover', '3d']; /* what a TV's CD Player screen shows: the flat cover art or the 3D model */
const PLAY_CMDS = new Set(['play', 'pause', 'resume', 'seek', 'next', 'prev', 'volume', 'repeat', 'transfer']);
/* bh-connect3: with Playback sync off a device is out of the hub, except these (songs only on your computer, and the cloud setting) */
export const ALWAYS = new Set(['file-req', 'file-ready', 'cloud-on', 'send-ready']);
export const OSES = ['windows', 'mac', 'linux', 'chromeos', 'ios', 'android'];
const REPEAT = ['off', 'all', 'one'];
/* the plain-words kind of a device, for menus: "Fire TV", "Computer · Windows", "Phone", "Web browser" */
export const deviceLabel = d => d.kind === 'tv' ? PLATFORMS[d.platform] || 'TV' : d.kind === 'desktop' ? 'Computer' + (OS_LABEL[d.os] ? ' · ' + OS_LABEL[d.os] : '') : d.kind === 'phone' ? 'Phone' : 'Web browser';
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
  const platform = kind !== 'tv' ? '' : b.platform == null || b.platform === '' ? Object.keys(PLATFORMS)[0] : Object.hasOwn(PLATFORMS, b.platform) ? b.platform : null;
  if (platform === null) return null; /* an unknown TV platform is refused, not guessed */
  const sync = b.sync !== false; /* Playback sync (bh-connect3): off = not a player, not a remote, no commands but ALWAYS */
  return { id: b.deviceId, name: str(b.name, 60) || (kind === 'tv' ? PLATFORMS[platform] : kind === 'desktop' ? 'Computer' : kind === 'phone' ? 'Phone' : 'Web browser'), kind, platform, os: kind !== 'tv' && OSES.includes(b.os) ? b.os : '', sync, canPlay: sync && b.canPlay !== false, canOpenDaw: sync && kind === 'desktop' && !!b.canOpenDaw };
}
export function cleanState(s) {
  if (!s || typeof s !== 'object') return null;
  const o = { colId: tid(s.colId), trackId: tid(s.trackId), trackIds: ids(s.trackIds), index: num(s.index, 0, 499) ?? 0, title: str(s.title, 200), artist: str(s.artist, 200), album: str(s.album, 200),
    cover: typeof s.cover === 'string' && COVER.test(s.cover) ? s.cover : '', position: num(s.position, 0, 86400) ?? 0, duration: num(s.duration, 0, 86400) ?? 0, paused: s.paused !== false, volume: num(s.volume, 0, 1) ?? 1, muted: s.muted === true, repeat: REPEAT.includes(s.repeat) ? s.repeat : 'off', view: VIEWS.includes(s.view) ? s.view : '', age: num(s.age, 0, 5000) ?? 0 };
  o.index = Math.round(o.index); return o;
}
/* every command's arguments, checked; null = refused */
export function cleanArgs(cmd, a) {
  a = a && typeof a === 'object' ? a : {};
  switch (cmd) {
    case 'play': case 'transfer': { const o = { colId: tid(a.colId), trackIds: ids(a.trackIds), index: Math.round(num(a.index, 0, 499) ?? 0), position: num(a.position, 0, 86400) ?? 0, paused: a.paused === true };
      if (!o.trackIds.length && !o.colId) return null; if (o.trackIds.length && o.index >= o.trackIds.length) o.index = 0; if (a.volume != null) o.volume = num(a.volume, 0, 1); if (a.at != null) o.at = num(a.at, 0, 9e15); if (REPEAT.includes(a.repeat)) o.repeat = a.repeat; if (a.muted != null) o.muted = a.muted === true; if (a.xid != null && /^[A-Za-z0-9_-]{4,40}$/.test(String(a.xid))) o.xid = String(a.xid); return o; } /* at: server time the position was read (the target adds what has played since) */
    case 'handoff-ack': return /^[A-Za-z0-9_-]{4,40}$/.test(String(a.xid || '')) && ['loading', 'playing', 'failed'].includes(a.state) ? { xid: String(a.xid), state: a.state } : null; /* bh-handoff: the target tells the source it is loading / playing / could not start */
    case 'view': return VIEWS.includes(a.mode) ? { mode: a.mode } : null; /* only TO a TV: show the cover art or the 3D model */
    case 'pause': case 'resume': case 'next': case 'prev': return {};
    case 'seek': { const p = num(a.position, 0, 86400); return p == null ? null : { position: p }; }
    case 'volume': { const v = num(a.volume, 0, 1); return v == null ? null : { volume: v, ...(a.muted != null ? { muted: a.muted === true } : {}) }; }
    case 'repeat': return REPEAT.includes(a.mode) ? { mode: a.mode } : null;
    case 'daw-open': return tid(a.trackId) ? { trackId: a.trackId } : null;
    case 'file-req': return tid(a.key) ? { key: a.key } : null;
    case 'send-ready': return /^[A-Za-z0-9_-]{8,64}$/.test(String(a.id || '')) ? { id: a.id } : null; /* bh-sendphone: a song is waiting for you */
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
  snapshot(id) { const now = this.io.now(), me = this.devices[id]; return { v: this.v, now, self: id || null, active: this.active, state: this.state, settings: this.settings, devices: this.visible(id, now).map(d => ({ id: d.id, name: d.name, kind: d.kind, os: d.os || '', platform: d.platform || '', label: deviceLabel(d), canPlay: d.canPlay, canOpenDaw: d.canOpenDaw, sync: d.sync !== false, near: nearBy(me, d), online: this.online(d.id, now), lastSeen: d.seen || 0, self: d.id === id })) }; }
  /* owner, privacy: the list shows only devices that are on now or were used this week, and one row for devices that look the same
     (a reinstall or a new browser gets a new id); older ones are dropped from storage after 30 days. Forget removes one at once. */
  visible(id, now = this.io.now()) { const seen = new Map();
    const L = Object.values(this.devices).filter(d => d.id === id || this.online(d.id, now) || now - (d.last || d.seen || 0) < SHOW_MS)
      .sort((a, b) => (b.id === id) - (a.id === id) || this.online(b.id, now) - this.online(a.id, now) || (b.last || b.seen || 0) - (a.last || a.seen || 0));
    return L.filter(d => { const k = [d.name, d.kind, d.os || '', d.platform || ''].join('|'); if (seen.has(k) && d.id !== id && !this.online(d.id, now)) return false; seen.set(k, 1); return true; }); }
  prune(now = this.io.now()) { let n = 0; for (const d of Object.values(this.devices)) if (!this.online(d.id, now) && now - (d.last || d.seen || 0) > KEEP_MS) { delete this.devices[d.id]; delete this.q[d.id]; if (this.active === d.id) { this.active = null; this.state = null; } n++; } return n; }
  forget(from, id) { if (!this.devices[from]) return { error: [404, 'Register this device first'] }; if (!this.devices[id] || id === from) return { error: [404, 'No such device'] };
    delete this.devices[id]; delete this.q[id]; if (this.active === id) { this.active = null; this.state = null; } this.io.push(id, () => ({ t: 'forgot' })); this.bump(); return { ok: this.snapshot(from) }; }
  bump(persist = true) { this.v++; if (persist) this.persist(); const w = [...this.waiters]; this.waiters.clear(); w.forEach(f => f()); this.io.push(null, dev => ({ t: 'hub', ...this.snapshot(dev) })); }
  limited(id, n = 40, ms = 10e3) { const now = this.io.now(), r = this.rate[id] && now - this.rate[id].at < ms ? this.rate[id] : (this.rate[id] = { at: now, n: 0 }); return ++r.n > n; }
  touch(id) { const d = this.devices[id]; if (!d) return false; const was = this.online(id); d.seen = d.last = this.io.now(); delete d.gone; if (!was) this.bump(); return true; }
  register(b, iph) {
    const d = cleanDevice(b); if (d && iph) d.iph = iph; if (!d) return { error: [400, 'Bad device'] }; if (this.limited('reg:' + d.id, 10, 60e3)) return { error: [429, 'Too many requests. Wait a moment and try again.'] };
    const now = this.io.now(); this.prune(now); const list = Object.values(this.devices);
    if (!this.devices[d.id] && list.length >= MAX_DEVICES) { const old = list.filter(x => !this.online(x.id, now)).sort((a, b) => (a.seen || 0) - (b.seen || 0))[0]; if (!old) return { error: [429, 'Too many devices are online'] }; delete this.devices[old.id]; delete this.q[old.id]; if (this.active === old.id) this.active = null; }
    this.devices[d.id] = { ...(this.devices[d.id] || {}), ...d, seen: now, last: now }; delete this.devices[d.id].gone; if (!d.sync && this.active === d.id) { this.active = null; this.state = null; } this.bump(); return { ok: this.snapshot(d.id) };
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
    if (!CMDS.includes(cmd)) return { error: [400, 'Unknown command'] };
    if (this.devices[from].kind === 'tv' && (PLAY_CMDS.has(cmd) || TV_NO.has(cmd))) return { error: [403, "A TV can't control other devices. Control it from your phone, computer or the web."] };
    const T = this.devices[to]; if (!T || to === from) return { error: [404, 'No such device'] };
    const args = cleanArgs(cmd, a); if (!args) return { error: [400, 'Bad command'] };
    if (!ALWAYS.has(cmd) && this.devices[from].sync === false) return { error: [400, 'Playback sync is off on this device'] };
    if (!ALWAYS.has(cmd) && T.sync === false) return { error: [409, 'Playback sync is off on that device'] };
    if (PLAY_CMDS.has(cmd) && !T.canPlay) return { error: [400, "This device cannot play music"] };
    if ((cmd === 'daw-open' || cmd === 'file-req' || cmd === 'cloud-on') && T.kind !== 'desktop') return { error: [400, 'Only the desktop app can do that'] };
    if (cmd === 'view' && T.kind !== 'tv') return { error: [400, 'Only a TV has that'] };
    if (cmd === 'send-ready' && T.kind === 'desktop') return { error: [400, 'Songs are sent to a phone or browser'] };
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
      case '/forget': return out(H.forget(device, String(b.id || '')));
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
/* Send to phone (bh-sendphone): R2 names send-<id> (song) and sendc-<id> (cover) under relay/<uid>/; D1 send_items says what is waiting */
export const SEND_TTL = 7 * 864e5, SEND_DAY_MAX = 2 * 1024 ** 3, SEND_PENDING_MAX = 500, SEND_COVER_MAX = 3 * 1024 * 1024;
const SID = /^[A-Za-z0-9_-]{8,64}$/, isSend = name => /^sendc?-/.test(name);
const dayKey = (t = Date.now()) => new Date(t).toISOString().slice(0, 10);
export async function relayCleanup(env, now = Date.now()) { // hourly: relayed files go after 24 h, songs sent to a phone after 7 days
  if (!env.FILES) return 0; let n = 0, cursor;
  do { const l = await env.FILES.list({ prefix: 'relay/', cursor, limit: 500 }); for (const o of l.objects) if (now - +(o.uploaded || 0) > (isSend(o.key.split('/').pop()) ? SEND_TTL : RELAY_TTL)) { await env.FILES.delete(o.key); n++; } cursor = l.truncated ? l.cursor : null; } while (cursor);
  if (env.DB) { await env.DB.prepare('DELETE FROM send_items WHERE created < ?').bind(now - SEND_TTL).run().catch(() => 0); await env.DB.prepare('DELETE FROM send_daily WHERE day < ?').bind(dayKey(now - 30 * 864e5)).run().catch(() => 0); }
  return n;
}
export async function clearSends(env, uid) { // every song waiting for this account goes; returns how many
  const rows = (await env.DB.prepare('SELECT id FROM send_items WHERE uid = ?').bind(uid).all()).results || [];
  for (const r of rows) await env.FILES.delete([relayKey(uid, 'send-' + r.id), relayKey(uid, 'sendc-' + r.id)]).catch(() => 0);
  await env.DB.prepare('DELETE FROM send_items WHERE uid = ?').bind(uid).run(); return rows.length;
}
const sendMeta = o => { o = o && typeof o === 'object' ? o : {};
  return { title: str(o.title, 200), artist: str(o.artist, 200), album: str(o.album, 200), from: str(o.from, 60), file: str(o.file, 120), project: str(o.project, 120), dur: num(o.dur, 0, 86400) ?? 0, type: /^audio\/[a-z0-9.+-]{1,40}$/i.test(o.type || '') ? o.type : '' }; };
/* admin: what is waiting and the last 7 days for one account, or the accounts with songs waiting */
export async function sendAdminRoute(env, p, m, body, { json, fail }) {
  if (!p.startsWith('/v1/admin/sends')) return null; if (!env.DB) return fail(503, 'No database');
  if (p === '/v1/admin/sends/clear' && m === 'POST') { const uid = String(body.uid || ''); if (!uid || uid.length > 128) return fail(400, 'Which account?'); if (!env.FILES) return fail(503, 'No storage'); return json({ ok: true, cleared: await clearSends(env, uid) }); }
  if (p === '/v1/admin/sends' && m === 'GET') { const rows = (await env.DB.prepare('SELECT uid, COUNT(*) n, SUM(size + cover) bytes FROM send_items GROUP BY uid ORDER BY bytes DESC LIMIT 50').all()).results || []; return json({ accounts: rows.map(r => ({ uid: r.uid, pending: r.n, bytes: r.bytes || 0 })) }); }
  const am = p.match(/^\/v1\/admin\/sends\/([^/]+)$/); if (am && m === 'GET') { const uid = decodeURIComponent(am[1]);
    const cur = await env.DB.prepare('SELECT COUNT(*) n, COALESCE(SUM(size + cover), 0) bytes, MIN(created) oldest FROM send_items WHERE uid = ? AND ready = 1').bind(uid).first();
    const since = dayKey(Date.now() - 6 * 864e5), days = (await env.DB.prepare('SELECT day, bytes, files, done FROM send_daily WHERE uid = ? AND day >= ? ORDER BY day').bind(uid, since).all()).results || [];
    return json({ pending: cur.n, bytes: cur.bytes, oldest: cur.oldest || null, days, week: { bytes: days.reduce((a, d) => a + d.bytes, 0), files: days.reduce((a, d) => a + d.files, 0), done: days.reduce((a, d) => a + d.done, 0) }, dayMax: SEND_DAY_MAX }); }
  return fail(404, 'Not found');
}

export async function hubRoute(req, env, p, m, { firebaseUser, json, fail, streamLink }) {
  const relayPut = p.match(/^\/v1\/cloud\/file\/relay~([^/]+)$/) || p.match(/^\/v1\/hub\/relay\/([^/]+)$/);
  const sendPut = p.match(/^\/v1\/cloud\/file\/(send|sendc)~([^/]+)$/);
  if (!p.startsWith('/v1/hub') && !relayPut && !sendPut) return null;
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
    const key = decodeURIComponent(relayPut[1]); if (!TID.test(key) || isSend(key)) return fail(400, 'Invalid file name'); if (!env.FILES) return fail(503, 'Cloud storage is not enabled');
    if (await hit(env, uid + ':relay', 120, 3600e3)) return slowDown(json);
    const len = +(req.headers.get('content-length') || 0); if (len > RELAY_MAX) return fail(413, 'This file is too large to send from your computer');
    const buf = await req.arrayBuffer(); if (buf.byteLength > RELAY_MAX) return fail(413, 'This file is too large to send from your computer'); if (!buf.byteLength) return fail(400, 'Empty file');
    const type = String(req.headers.get('content-type') || 'application/octet-stream'); await env.FILES.put(relayKey(uid, key), buf, { httpMetadata: { contentType: /^(audio|image)\/[a-z0-9.+-]{1,40}$/i.test(type) ? type : 'application/octet-stream' } });
    return json({ ok: true, key, size: buf.byteLength, expires: Date.now() + RELAY_TTL }); }
  if (p === '/v1/hub/relay-link' && m === 'POST') { const b = await readObj(req), key = String(b.key || ''); if (!TID.test(key)) return fail(400, 'Invalid file name');
    const h = env.FILES && await env.FILES.head(relayKey(uid, key)); if (!h || Date.now() - +h.uploaded > RELAY_TTL) return fail(404, 'This file has not been sent');
    return json({ url: await streamLink(env, '~' + uid, key, uid), size: h.size, type: h.httpMetadata && h.httpMetadata.contentType || '' }); }

  /* ---- Send to phone (bh-sendphone) ---- */
  const dayFull = () => json({ error: 'You have sent 2 GB to your phone today. More can be sent tomorrow.', code: 'daily' }, 429);
  const usedToday = async () => ((await env.DB.prepare('SELECT bytes FROM send_daily WHERE uid = ? AND day = ?').bind(uid, dayKey()).first()) || { bytes: 0 }).bytes;
  if (p === '/v1/hub/send-begin' && m === 'POST') { const b = await readObj(req), id = String(b.id || ''), to = String(b.to || ''), size = +b.size || 0; if (!SID.test(id)) return fail(400, 'Invalid file name'); if (to && !devOk(to)) return fail(400, 'Bad device');
    if (!env.FILES) return fail(503, 'Sending to your phone is not enabled'); if (await hit(env, uid + ':sendput', 600, 3600e3)) return slowDown(json);
    if (size > RELAY_MAX) return fail(413, 'This song is too large to send to your phone'); if (await usedToday() + size > SEND_DAY_MAX) return dayFull();
    const c = await env.DB.prepare('SELECT COUNT(*) n FROM send_items WHERE uid = ? AND id != ?').bind(uid, id).first(); if (c.n >= SEND_PENDING_MAX) return json({ error: 'Your phone has ' + SEND_PENDING_MAX + ' songs waiting. Open Compass Music Player on your phone to download them.', code: 'pending' }, 429);
    await env.DB.prepare('INSERT OR REPLACE INTO send_items (uid, id, size, cover, to_dev, meta, created, ready) VALUES (?, ?, 0, 0, ?, ?, ?, 0)').bind(uid, id, to, JSON.stringify(sendMeta(b.meta)), Date.now()).run();
    return json({ ok: true, id }); }
  if (sendPut) { if (m !== 'PUT') return fail(405, 'Use PUT'); const cover = sendPut[1] === 'sendc', id = decodeURIComponent(sendPut[2]); if (!SID.test(id)) return fail(400, 'Invalid file name'); if (!env.FILES) return fail(503, 'Sending to your phone is not enabled');
    const row = await env.DB.prepare('SELECT id FROM send_items WHERE uid = ? AND id = ?').bind(uid, id).first(); if (!row) return fail(404, 'Say what you are sending first');
    const max = cover ? SEND_COVER_MAX : RELAY_MAX, big = () => fail(413, 'This song is too large to send to your phone'), len = +(req.headers.get('content-length') || 0); if (len > max) return big();
    const used = await usedToday(); if (used + len > SEND_DAY_MAX) return dayFull();
    const buf = await req.arrayBuffer(); if (buf.byteLength > max) return big(); if (!buf.byteLength) return fail(400, 'Empty file'); if (used + buf.byteLength > SEND_DAY_MAX) return dayFull();
    const type = String(req.headers.get('content-type') || ''), okType = new RegExp('^' + (cover ? 'image' : 'audio') + '/[a-z0-9.+-]{1,40}$', 'i').test(type);
    await env.FILES.put(relayKey(uid, (cover ? 'sendc-' : 'send-') + id), buf, { httpMetadata: { contentType: okType ? type : 'application/octet-stream' } });
    await env.DB.prepare('INSERT INTO send_daily (uid, day, bytes, files, done) VALUES (?, ?, ?, ?, 0) ON CONFLICT(uid, day) DO UPDATE SET bytes = bytes + excluded.bytes, files = files + excluded.files').bind(uid, dayKey(), buf.byteLength, cover ? 0 : 1).run();
    await env.DB.prepare(cover ? 'UPDATE send_items SET cover = ? WHERE uid = ? AND id = ?' : 'UPDATE send_items SET size = ?, ready = 1 WHERE uid = ? AND id = ?').bind(buf.byteLength, uid, id).run();
    return json({ ok: true, id, size: buf.byteLength, expires: Date.now() + SEND_TTL }); }
  if (p === '/v1/hub/sends' && m === 'GET') { const dev = q('device') || ''; if (!devOk(dev)) return fail(400, 'Bad device');
    const rows = (await env.DB.prepare("SELECT id, size, cover, meta, created FROM send_items WHERE uid = ? AND ready = 1 AND created > ? AND (to_dev = '' OR to_dev = ?) ORDER BY created LIMIT 100").bind(uid, Date.now() - SEND_TTL, dev).all()).results || [], out = [];
    for (const r of rows) { let meta = {}; try { meta = JSON.parse(r.meta); } catch (e) { }
      out.push({ id: r.id, size: r.size, ...meta, sent: r.created, expires: r.created + SEND_TTL, url: await streamLink(env, '~' + uid, 'send-' + r.id, uid), coverUrl: r.cover ? await streamLink(env, '~' + uid, 'sendc-' + r.id, uid) : '' }); }
    return json({ sends: out }); }
  if (p === '/v1/hub/send-done' && m === 'POST') { const b = await readObj(req), id = String(b.id || ''); if (!SID.test(id)) return fail(400, 'Invalid file name');
    const del = await env.DB.prepare('DELETE FROM send_items WHERE uid = ? AND id = ? RETURNING id').bind(uid, id).first(); if (env.FILES) await env.FILES.delete([relayKey(uid, 'send-' + id), relayKey(uid, 'sendc-' + id)]);
    if (del) await env.DB.prepare('UPDATE send_daily SET done = done + 1 WHERE uid = ? AND day = ?').bind(uid, dayKey()).run().catch(() => 0);
    return json({ ok: true, deleted: !!del }); }
  if (p === '/v1/hub/send-clear' && m === 'POST') return json({ ok: true, cleared: env.FILES ? await clearSends(env, uid) : 0 });

  if (p === '/v1/hub/ws-ticket' && m === 'POST') { const b = await readObj(req), d = String(b.device || ''); if (!devOk(d)) return fail(400, 'Bad device');
    if (await hit(env, uid + ':hubws', 60, 60e3)) return slowDown(json);
    const t = b64u(crypto.getRandomValues(new Uint8Array(24))); await env.DB.prepare('INSERT INTO ws_tickets (ticket, uid, chat_id, device, expires) VALUES (?, ?, ?, ?, ?)').bind(t, uid, 'hub', d, Date.now() + 60e3).run();
    return json({ ticket: t, url: `/v1/hub/ws?t=${encodeURIComponent(t)}&device=${encodeURIComponent(d)}` }); }
  if (p === '/v1/hub/ws' && m === 'GET') { if ((req.headers.get('upgrade') || '').toLowerCase() !== 'websocket') return fail(426, 'Open this as a WebSocket'); if (!devOk(q('device'))) return fail(400, 'Bad device');
    return hub.fetch(new Request(`https://hub/connect?device=${encodeURIComponent(q('device'))}&iph=${iph}`, req)); }
  if (p === '/v1/hub' && m === 'GET') { if (!devOk(q('device'))) return fail(400, 'Bad device'); return to('/poll', q('device'), { qs: `&v=${+q('v') || 0}&wait=${Math.min(25, +q('wait') || 0)}` }); }
  const post = sub => async () => { const b = await req.json().catch(() => null); if (!b || typeof b !== 'object') return fail(400, 'Bad request'); const d = sub === '/register' ? b.deviceId : b.device; if (!devOk(d)) return fail(400, 'Bad device');
    return to(sub, d, { method: 'POST', body: JSON.stringify(b), headers: { 'content-type': 'application/json' } }); };
  if (m === 'POST' && ['/v1/hub/register', '/v1/hub/state', '/v1/hub/cmd', '/v1/hub/bye', '/v1/hub/settings', '/v1/hub/forget'].includes(p)) { if (p === '/v1/hub/register' && await hit(env, uid + ':hubreg', 30, 60e3)) return slowDown(json); return post(p.slice(7))(); }
  return fail(404, 'Not found');
}
