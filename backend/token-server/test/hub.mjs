// Compass Connect (bh-connect): the worker in Miniflare with the DeviceHub Durable Object; a fake desktop (long-polling, as the
// desktop app does through its sign-in bridge) and a fake phone (WebSocket) exchange commands and now-playing state.
// Run: node test/hub.mjs
import { Miniflare } from 'miniflare';
import { readFileSync } from 'node:fs';
import { cleanArgs, cleanState, cleanDevice, Hub, KINDS, PLATFORMS, deviceLabel } from '../src/hub.js';

const { privateKey } = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
const TOKEN_KEY = JSON.stringify(await crypto.subtle.exportKey('jwk', privateKey));
const mf = new Miniflare({ modules: true, modulesRoot: new URL('../../..', import.meta.url).pathname, modulesRules: [{ type: 'ESModule', include: ['**/*.js'] }], scriptPath: new URL('../src/index.js', import.meta.url).pathname, compatibilityDate: '2025-06-01',
  d1Databases: ['DB'], r2Buckets: ['FILES'], durableObjects: { CHATS: 'ChatRoom', HUBS: 'DeviceHub' }, bindings: { TOKEN_KEY, DEV_AUTH: '1', FIREBASE_PROJECT: 'compass-b7b11', ADMIN_EMAILS: 'admin@example.com' } });
const db = await mf.getD1Database('DB');
for (const st of readFileSync(new URL('../schema.sql', import.meta.url), 'utf8').replace(/--.*$/gm, '').split(';').map(s => s.trim()).filter(Boolean)) await db.prepare(st).run();

let fails = 0; const ok = (name, v, extra) => { console.log((v ? 'PASS ' : 'FAIL ') + name); if (!v) { fails++; if (extra !== undefined) console.log('   ', JSON.stringify(extra).slice(0, 600)); } };
const wait = ms => new Promise(r => setTimeout(r, ms));
const api = async (as, path, { method, body, raw, headers = {} } = {}) => {
  const r = await mf.dispatchFetch('http://x' + path, { method: method || (body !== undefined ? 'POST' : 'GET'), headers: { ...(as ? { authorization: 'Bearer dev:' + as } : {}), 'content-type': 'application/json', ...headers }, body: raw !== undefined ? raw : body !== undefined ? JSON.stringify(body) : undefined });
  const ct = r.headers.get('content-type') || ''; return { s: r.status, j: ct.includes('json') ? await r.json() : new Uint8Array(await r.arrayBuffer()) };
};
const A = 'alice:alice@example.com', B = 'bob:bob@example.com';
const PC = 'desk-0000000001', PH = 'phone-000000001';

/* ---------- unit: validation ---------- */
ok('unit: a bad device id is refused', cleanDevice({ deviceId: 'x', name: 'n' }) === null && cleanDevice({ deviceId: '../../etc', name: 'n' }) === null);
ok('unit: only the desktop can open DAW projects', cleanDevice({ deviceId: PH, kind: 'phone', canOpenDaw: true }).canOpenDaw === false && cleanDevice({ deviceId: PC, kind: 'desktop', canOpenDaw: true }).canOpenDaw === true);
ok('unit: names lose control characters and are capped', cleanDevice({ deviceId: PC, name: 'PC\u0000\u202e' + 'x'.repeat(100) }).name.length === 60 && !/[\u0000\u202e]/.test(cleanDevice({ deviceId: PC, name: 'PC\u0000\u202e' }).name));
ok('unit: unknown commands and bad args are refused', cleanArgs('rm', {}) === null && cleanArgs('seek', { position: 'x' }) === null && cleanArgs('play', {}) === null && cleanArgs('daw-open', { trackId: '../x' }) === null);
ok('unit: play args are clamped', JSON.stringify(cleanArgs('play', { trackIds: ['a', 'b', '<x>'], index: 9, position: -5 })) === JSON.stringify({ colId: null, trackIds: ['a', 'b'], index: 0, position: 0, paused: false }));
ok('unit: a cover must be a cloud key or https', cleanState({ cover: 'javascript:alert(1)' }).cover === '' && cleanState({ cover: 'art:abc' }).cover === 'art:abc' && cleanState({ cover: 'https://x.test/a.png' }).cover === 'https://x.test/a.png' && cleanState({ cover: "https://x.test/a'onerror=1" }).cover === '');
{ let t = 0; const h = new Hub(null, { now: () => t, save() {}, push() {}, sockets: () => 0 }); h.register({ deviceId: PC, kind: 'desktop' }); h.register({ deviceId: PH, kind: 'phone' });
  let lim = 0; for (let i = 0; i < 60; i++) if (h.command(PH, PC, 'pause', {}).error) lim++; ok('unit: commands are rate-limited per device', lim > 0 && lim < 60);
  t = 1e6; ok('unit: a device is offline after 45 s without a sign of life', h.command(PC, PH, 'pause', {}).error[0] === 409); }

/* privacy (owner): only this week's devices show, look-alikes show once, 30-day-old ones are dropped, Forget removes one */
{ let t = 1e9; const D = 864e5, h = new Hub(null, { now: () => t, save() {}, push() {}, sockets: () => 0 });
  h.register({ deviceId: 'web-old-000001', name: 'Chrome', kind: 'web' }); t += 8 * D; h.register({ deviceId: PC, name: 'PC', kind: 'desktop' });
  const ids = () => h.snapshot(PC).devices.map(d => d.id);
  ok('privacy: a device not used for a week is not listed', !ids().includes('web-old-000001') && ids().includes(PC), ids());
  h.register({ deviceId: 'web-a-00000001', name: 'Chrome', kind: 'web' }); t += 60e3; h.register({ deviceId: 'web-b-00000001', name: 'Chrome', kind: 'web' }); t += 60e3; h.touch(PC);
  ok('privacy: look-alike devices (same name and kind) are listed once', ids().filter(i => i.startsWith('web-')).length === 1 && ids().includes('web-b-00000001'), ids());
  t += 31 * D; h.register({ deviceId: PH, name: 'Phone', kind: 'phone' });
  ok('privacy: devices unused for 30 days are dropped from storage', !h.devices['web-old-000001'] && !h.devices['web-a-00000001'] && !h.devices[PC], Object.keys(h.devices));
  h.register({ deviceId: PC, name: 'PC', kind: 'desktop' }); const f = h.forget(PH, PC);
  ok('privacy: Forget removes another device', f.ok && !h.devices[PC] && !f.ok.devices.some(d => d.id === PC));
  ok('privacy: a device cannot forget itself or a missing one', h.forget(PH, PH).error && h.forget(PH, 'nope-00000000').error); }

/* ---------- worker + Durable Object ---------- */
ok('signed out is refused', (await api(null, '/v1/hub?device=' + PC)).s === 401);
const reg = await api(A, '/v1/hub/register', { body: { deviceId: PC, name: 'Windows PC', kind: 'desktop', canPlay: true, canOpenDaw: true } });
ok('the desktop registers', reg.s === 200 && reg.j.devices.length === 1 && reg.j.devices[0].self && reg.j.devices[0].online, reg);
ok('a bad device id is refused by the route', (await api(A, '/v1/hub/register', { body: { deviceId: 'no', kind: 'phone' } })).s === 400);
await api(A, '/v1/hub/register', { body: { deviceId: PH, name: 'iPhone', kind: 'phone', canPlay: true } });
ok('both devices are listed and online', (await api(A, '/v1/hub?device=' + PH)).j.devices.filter(d => d.online).length === 2);

// another user never sees or reaches alice's devices
await api(B, '/v1/hub/register', { body: { deviceId: 'bob-device-01', name: 'Bob phone', kind: 'phone' } });
ok("sec: bob's hub has only his device", (await api(B, '/v1/hub?device=bob-device-01')).j.devices.map(d => d.id).join() === 'bob-device-01');
ok("sec: bob can't command alice's desktop", (await api(B, '/v1/hub/cmd', { body: { device: 'bob-device-01', to: PC, cmd: 'pause' } })).s === 404);
ok("sec: bob can't forget alice's devices", (await api(B, '/v1/hub/forget', { body: { device: 'bob-device-01', id: PC } })).s === 404);
ok("sec: bob can't use alice's device id to read her hub", !(await api(B, '/v1/hub?device=' + PC)).j.devices);

// phone on a WebSocket (ticket, as the browser does)
const tk = await api(A, '/v1/hub/ws-ticket', { body: { device: PH } });
ok('a socket ticket', tk.s === 200 && /^\/v1\/hub\/ws\?t=/.test(tk.j.url));
ok('sec: a ticket is for its own device only', (await mf.dispatchFetch('http://x' + tk.j.url.replace(PH, PC), { headers: { upgrade: 'websocket' } })).status === 401);
const tk2 = await api(A, '/v1/hub/ws-ticket', { body: { device: PH } });
const sr = await mf.dispatchFetch('http://x' + tk2.j.url, { headers: { upgrade: 'websocket' } }); const ws = sr.webSocket; const got = []; ws.addEventListener('message', e => got.push(JSON.parse(e.data))); ws.accept(); ws.send(JSON.stringify({ t: 'ping' })); await wait(100);
ok('the phone socket opens and gets the snapshot', sr.status === 101 && got.some(e => e.t === 'hub' && e.self === PH), got);
ok('sec: a ticket works once', (await mf.dispatchFetch('http://x' + tk2.j.url, { headers: { upgrade: 'websocket' } })).status === 401);
ok('sec: a socket without a ticket is refused', (await mf.dispatchFetch(`http://x/v1/hub/ws?device=${PH}`, { headers: { upgrade: 'websocket' } })).status === 401);

// desktop plays: its state reaches the phone live
let v = (await api(A, '/v1/hub?device=' + PC)).j.v;
const s1 = await api(A, '/v1/hub/state', { body: { device: PC, claim: true, state: { trackId: 't1', trackIds: ['t1', 't2'], index: 0, title: 'Intro', artist: 'sxteen ways', cover: 'art:cv1', position: 3, duration: 120, paused: false, volume: .8 } } });
await wait(100);
ok('the desktop becomes the active player', s1.j.taken && s1.j.active === PC);
ok('the phone hears what the desktop plays', got.some(e => e.t === 'hub' && e.active === PC && e.state && e.state.title === 'Intro' && e.state.device === PC), got.slice(-1));
ok('a periodic report from a device that is not active does not take over', (await api(A, '/v1/hub/state', { body: { device: PH, state: { title: 'x', paused: false } } })).j.taken === false);

// long poll: the desktop waits; the phone sends pause; the poll answers at once with the command
const t0 = Date.now(), pollP = api(A, `/v1/hub?device=${PC}&v=${v + 100}&wait=10`); await wait(150);
ws.send(JSON.stringify({ t: 'cmd', ref: 'r1', to: PC, cmd: 'pause' })); const pr = await pollP;
ok('a waiting desktop poll gets the command right away', pr.s === 200 && pr.j.cmds.length === 1 && pr.j.cmds[0].cmd === 'pause' && pr.j.cmds[0].from === PH && pr.j.cmds[0].fromName === 'iPhone' && Date.now() - t0 < 4000, pr.j);
await wait(50); ok('the phone gets an ok for its command', got.some(e => e.t === 'ok' && e.ref === 'r1'));
ok('a command is delivered once', (await api(A, `/v1/hub?device=${PC}`)).j.cmds.length === 0);

// commands from the desktop to the phone arrive on its socket; transfer moves playback with the position
got.length = 0;
const tr = await api(A, '/v1/hub/cmd', { body: { device: PC, to: PH, cmd: 'transfer', args: { trackIds: ['t1', 't2'], index: 1, position: 42.5 } } }); await wait(100);
ok('transfer to the phone arrives on its socket', tr.s === 200 && got.some(e => e.t === 'cmd' && e.cmd === 'transfer' && e.args.index === 1 && e.args.position === 42.5), got);
// bh-handoff: the transfer carries its id; the target answers the source with handoff-ack (loading / playing / failed)
{ got.length = 0; const x = await api(A, '/v1/hub/cmd', { body: { device: PC, to: PH, cmd: 'transfer', args: { trackIds: ['t1'], xid: 'x-abc123', position: 1 } } }); await wait(100);
  ok('transfer keeps its handoff id', x.s === 200 && got.some(e => e.cmd === 'transfer' && e.args.xid === 'x-abc123'), got);
  const bad = await api(A, '/v1/hub/cmd', { body: { device: PC, to: PH, cmd: 'transfer', args: { trackIds: ['t1'], xid: 'bad id!' } } }); await wait(50);
  ok('a bad handoff id is dropped, the transfer still goes', bad.s === 200 && got.filter(e => e.cmd === 'transfer').pop().args.xid === undefined);
  const pc = await api(A, `/v1/hub?device=${PC}`); void pc;
  ws.send(JSON.stringify({ t: 'cmd', ref: 'ak1', to: PC, cmd: 'handoff-ack', args: { xid: 'x-abc123', state: 'playing' } })); await wait(100);
  const q = (await api(A, `/v1/hub?device=${PC}`)).j; ok('handoff-ack reaches the source', q.cmds.some(c => c.cmd === 'handoff-ack' && c.args.xid === 'x-abc123' && c.args.state === 'playing'), q.cmds);
  ws.send(JSON.stringify({ t: 'cmd', ref: 'ak2', to: PC, cmd: 'handoff-ack', args: { xid: 'x-abc123', state: 'bogus' } })); await wait(100);
  ok('a bad handoff-ack state is refused', got.some(e => e.t === 'error' && e.ref === 'ak2'), got); got.length = 0; }
ws.send(JSON.stringify({ t: 'state', claim: true, state: { trackId: 't2', trackIds: ['t1', 't2'], index: 1, title: 'Bring It Back', position: 42.5, duration: 200, paused: false } })); await wait(100);
const snap = (await api(A, '/v1/hub?device=' + PC)).j;
ok('the phone took over as the active player', snap.active === PH && snap.state.title === 'Bring It Back' && snap.state.position === 42.5);

ok('sec: bad args are refused', (await api(A, '/v1/hub/cmd', { body: { device: PH, to: PC, cmd: 'seek', args: { position: 'soon' } } })).s === 400);
ok('sec: unknown commands are refused', (await api(A, '/v1/hub/cmd', { body: { device: PH, to: PC, cmd: 'exec', args: { file: 'C:/x.exe' } } })).s === 400);
ok('sec: a phone cannot be asked to open a DAW project', (await api(A, '/v1/hub/cmd', { body: { device: PC, to: PH, cmd: 'daw-open', args: { trackId: 't1' } } })).s === 400);
ok('daw-open goes to the desktop', (await api(A, '/v1/hub/cmd', { body: { device: PH, to: PC, cmd: 'daw-open', args: { trackId: 't1' } } })).s === 200 && (await api(A, `/v1/hub?device=${PC}`)).j.cmds[0].args.trackId === 't1');
ok('cloudset: sec: a phone cannot be asked to turn on a cloud library', (await api(A, '/v1/hub/cmd', { body: { device: PC, to: PH, cmd: 'cloud-on' } })).s === 400);
ok('cloudset: cloud-on goes to the desktop', (await api(A, '/v1/hub/cmd', { body: { device: PH, to: PC, cmd: 'cloud-on', args: { x: 1 } } })).s === 200 && (await api(A, `/v1/hub?device=${PC}`)).j.cmds.some(c => c.cmd === 'cloud-on' && !Object.keys(c.args).length));
ok('sec: a device cannot command itself', (await api(A, '/v1/hub/cmd', { body: { device: PC, to: PC, cmd: 'pause' } })).s === 404);

// rate limit
let n429 = 0; for (let i = 0; i < 50; i++) if ((await api(A, '/v1/hub/cmd', { body: { device: PC, to: PH, cmd: 'volume', args: { volume: .5 } } })).s === 429) n429++;
ok('commands are rate-limited', n429 > 0);

// relay: the desktop sends a computer-only song; the phone gets a signed link; it never counts against storage
ok('relay link before the file is there: 404', (await api(A, '/v1/hub/relay-link', { body: { key: 't9' } })).s === 404);
const put = await api(A, '/v1/cloud/file/relay~t9', { method: 'PUT', raw: 'ID3fakeaudio', headers: { 'content-type': 'audio/mpeg' } });
ok('the desktop relays a file through the cloud bridge path', put.s === 200 && put.j.size === 12, put);
ok('sec: relay names are checked', (await api(A, '/v1/cloud/file/relay~' + encodeURIComponent('../x'), { method: 'PUT', raw: 'x' })).s === 400);
const cu = await db.prepare('SELECT bytes FROM cloud_users WHERE uid = ?').bind('alice').first(); ok('relayed files are not counted as cloud storage', !cu || cu.bytes === 0);
const ln = await api(A, '/v1/hub/relay-link', { body: { key: 't9' } });
ok('the phone gets a link', ln.s === 200 && /^\/v1\/s\//.test(ln.j.url));
const fr = await mf.dispatchFetch('http://x' + ln.j.url); ok('the link plays the relayed bytes', fr.status === 200 && (await fr.text()) === 'ID3fakeaudio');
ok("sec: bob can't get alice's relayed file", (await api(B, '/v1/hub/relay-link', { body: { key: 't9' } })).s === 404);
{ const { relayCleanup } = await import('../src/hub.js'); const FILES = await mf.getR2Bucket('FILES'); const n = await relayCleanup({ FILES }, Date.now() + 25 * 3600e3); ok('relayed files are deleted after 24 h', n === 1 && !(await FILES.head('relay/alice/t9'))); }

// going offline
const held = api(A, `/v1/hub?device=${PC}&v=999999&wait=5`); await wait(150);
await api(A, '/v1/hub/bye', { body: { device: PC } }); await held;
ok('after bye the desktop is offline, even with a poll still waiting', (await api(A, '/v1/hub?device=' + PH)).j.devices.find(d => d.id === PC).online === false);
ws.close(); await wait(100);
ok('after bye the desktop is offline and commands to it are refused', (await api(A, '/v1/hub/cmd', { body: { device: PH, to: PC, cmd: 'pause' } })).s === 409);

/* ---------- bh-connect3: same computer, Playback sync, audio sync ---------- */
{ const C = 'carol:carol@example.com', ip = x => ({ headers: { 'cf-connecting-ip': x } });
  const reg = (id, kind, os, addr, extra = {}) => api(C, '/v1/hub/register', { body: { deviceId: id, name: id, kind, os, canPlay: true, canOpenDaw: kind === 'desktop', ...extra }, ...ip(addr) });
  await reg('c-desk-0001', 'desktop', 'windows', '203.0.113.5'); await reg('c-web-00001', 'web', 'windows', '203.0.113.5'); await reg('c-web-00002', 'web', 'windows', '198.51.100.7');
  await reg('c-web-00003', 'web', 'mac', '203.0.113.5'); const ph = await reg('c-phone-001', 'phone', 'ios', '203.0.113.5');
  const near = async (me, other, addr = '203.0.113.5') => (await api(C, '/v1/hub?device=' + me, ip(addr))).j.devices.find(d => d.id === other).near;
  ok('same machine: a browser on the same address and OS as the desktop', await near('c-web-00001', 'c-desk-0001') === true && await near('c-desk-0001', 'c-web-00001') === true);
  ok('not the same machine: another address', await near('c-web-00002', 'c-desk-0001', '198.51.100.7') === false);
  ok('not the same machine: another OS on the same address', await near('c-web-00003', 'c-desk-0001') === false);
  ok('not the same machine: a phone on the same Wi-Fi', await near('c-phone-001', 'c-desk-0001') === false && ph.j.devices.find(d => d.id === 'c-desk-0001').near === false);
  await api(C, '/v1/hub/register', { body: { deviceId: 'c-web-00004', name: 'x', kind: 'web', os: 'windows' } }); ok('not the same machine: no address known', (await api(C, '/v1/hub?device=c-web-00004')).j.devices.find(d => d.id === 'c-desk-0001').near === false);
  ok('sec: the address itself is never sent', !JSON.stringify((await api(C, '/v1/hub?device=c-web-00001', ip('203.0.113.5'))).j).includes('203.0.113') && !JSON.stringify((await api(C, '/v1/hub?device=c-web-00001', ip('203.0.113.5'))).j).includes('iph'));
  ok('the snapshot carries the server time', Math.abs((await api(C, '/v1/hub?device=c-web-00001')).j.now - Date.now()) < 2000);
  // Playback sync off on the desktop: not a player, no playback commands, still sends files
  await api(C, '/v1/hub/state', { body: { device: 'c-desk-0001', claim: true, state: { trackId: 't1', title: 'x', paused: false } } });
  const off = await reg('c-desk-0001', 'desktop', 'windows', '203.0.113.5', { sync: false });
  const dk = off.j.devices.find(d => d.id === 'c-desk-0001');
  ok('sync off: listed as not syncing and not a player', dk.sync === false && dk.canPlay === false && dk.canOpenDaw === false);
  ok('sync off: it stops being the active player', off.j.active === null && off.j.state === null);
  ok('sync off: playback commands to it are refused', (await api(C, '/v1/hub/cmd', { body: { device: 'c-phone-001', to: 'c-desk-0001', cmd: 'pause' } })).s === 409);
  ok('sync off: Open in FL Studio is refused', (await api(C, '/v1/hub/cmd', { body: { device: 'c-phone-001', to: 'c-desk-0001', cmd: 'daw-open', args: { trackId: 't1' } } })).s >= 400);
  ok('sync off: songs only on the computer can still be asked for', (await api(C, '/v1/hub/cmd', { body: { device: 'c-phone-001', to: 'c-desk-0001', cmd: 'file-req', args: { key: 't1' } } })).s === 200);
  ok('sync off: it can answer a file request', (await api(C, '/v1/hub/cmd', { body: { device: 'c-desk-0001', to: 'c-phone-001', cmd: 'file-ready', args: { key: 't1', ok: true } } })).s === 200);
  ok('sync off: it cannot command others', (await api(C, '/v1/hub/cmd', { body: { device: 'c-desk-0001', to: 'c-phone-001', cmd: 'pause' } })).s === 400);
  ok('sync off: its playing state is ignored', (await api(C, '/v1/hub/state', { body: { device: 'c-desk-0001', claim: true, state: { title: 'x', paused: false } } })).j.taken === false);
  await reg('c-desk-0001', 'desktop', 'windows', '203.0.113.5', { sync: true });
  ok('sync back on: a player again', (await api(C, '/v1/hub/cmd', { body: { device: 'c-phone-001', to: 'c-desk-0001', cmd: 'pause' } })).s === 200);
  // position stamps and transfer timing, repeat, mute
  const t0 = Date.now(); await api(C, '/v1/hub/state', { body: { device: 'c-desk-0001', claim: true, state: { trackId: 't1', title: 'x', position: 10, paused: false, age: 400, repeat: 'one', muted: true } } });
  const sn = (await api(C, '/v1/hub?device=c-phone-001')).j.state;
  ok('state: the position is stamped with the server time it was read (age)', sn.updatedAt <= Date.now() - 350 && sn.updatedAt >= t0 - 450 && sn.repeat === 'one' && sn.muted === true && sn.age === undefined, sn);
  const tr = await api(C, '/v1/hub/cmd', { body: { device: 'c-desk-0001', to: 'c-phone-001', cmd: 'transfer', args: { trackIds: ['t1'], position: 12.5, at: Date.now(), repeat: 'all', muted: false } } });
  const got = (await api(C, '/v1/hub?device=c-phone-001')).j.cmds.find(c => c.cmd === 'transfer');
  ok('transfer carries the read time, repeat and mute', tr.s === 200 && got && got.args.at > 0 && got.args.repeat === 'all' && got.args.muted === false, got);
  ok('repeat command', (await api(C, '/v1/hub/cmd', { body: { device: 'c-phone-001', to: 'c-desk-0001', cmd: 'repeat', args: { mode: 'all' } } })).s === 200 && (await api(C, '/v1/hub/cmd', { body: { device: 'c-phone-001', to: 'c-desk-0001', cmd: 'repeat', args: { mode: 'shuffle!' } } })).s === 400);
  // audio settings follow the account
  const st = await api(C, '/v1/hub/settings', { body: { device: 'c-desk-0001', settings: { eq: { on: true, preset: 'bass', g: [6, 3, 0, 0, 0] }, autoNext: false } } });
  ok('settings are saved for the account', st.s === 200 && (await api(C, '/v1/hub?device=c-web-00002', ip('198.51.100.7'))).j.settings.eq.preset === 'bass' && (await api(C, '/v1/hub?device=c-web-00002')).j.settings.autoNext === false);
  ok('settings are checked', (await api(C, '/v1/hub/settings', { body: { device: 'c-desk-0001', settings: { eq: { on: true, g: [99, 0] } } } })).s === 400 && (await api(C, '/v1/hub/settings', { body: { device: 'c-desk-0001', settings: { eq: { on: true, preset: '<b>', g: [99, -99, 0, 0, 0] } } } })).j.settings.eq.g.join() === '12,-12,0,0,0');
}
/* ---------- bh-sendphone: Send to phone ---------- */
{ const S = 'sam:sam@example.com', AD = 'admin:admin@example.com', SD = 'sam-desk-0001', SP = 'sam-phone-001', SP2 = 'sam-phone-002', FILES = await mf.getR2Bucket('FILES');
  const reg = (id, kind) => api(S, '/v1/hub/register', { body: { deviceId: id, name: id, kind, canPlay: true } }); await reg(SD, 'desktop'); await reg(SP, 'phone'); await reg(SP2, 'phone');
  const meta = { title: 'Demo', artist: 'Sam', album: 'Beats', from: 'Sam PC', file: 'demo.mp3', project: 'My Project', dur: 61, type: 'audio/mpeg' };
  const send = async (id, to, bytes = 'ID3sendaudio', m = meta) => { const b = await api(S, '/v1/hub/send-begin', { body: { id, to, size: bytes.length, meta: m } }); if (b.s !== 200) return { b }; return { b, put: await api(S, '/v1/cloud/file/send~' + id, { method: 'PUT', raw: bytes, headers: { 'content-type': 'audio/mpeg' } }) }; };
  const BOB = 'bob:bob@example.com';
  ok('send: signed out is refused', (await api(null, '/v1/hub/sends?device=' + SP)).s === 401 && (await api(null, '/v1/hub/send-begin', { body: { id: 'sendtest01' } })).s === 401);
  ok('send: a bad id is refused', (await api(S, '/v1/hub/send-begin', { body: { id: '../x', size: 1 } })).s === 400);
  ok('send: bytes without a begin are refused', (await api(S, '/v1/cloud/file/send~nothere001', { method: 'PUT', raw: 'x' })).s === 404);
  ok('send: the old relay route cannot make a 7-day file', (await api(S, '/v1/cloud/file/relay~send-abcdefgh', { method: 'PUT', raw: 'x' })).s === 400);
  const r1 = await send('sendtest0001', SP); ok('send: a song is stored with a 7-day life', r1.put && r1.put.s === 200 && r1.put.j.size === 12 && Math.abs(r1.put.j.expires - Date.now() - 7 * 864e5) < 5000, r1);
  const cv = await api(S, '/v1/cloud/file/sendc~sendtest0001', { method: 'PUT', raw: 'PNGcover', headers: { 'content-type': 'image/png' } }); ok('send: its cover is stored', cv.s === 200, cv);
  ok('send: it lives under relay/ with the song and the cover', !!(await FILES.head('relay/sam/send-sendtest0001')) && !!(await FILES.head('relay/sam/sendc-sendtest0001')));
  const cu = await db.prepare('SELECT bytes FROM cloud_users WHERE uid = ?').bind('sam').first(); ok('send: not counted against cloud storage', !cu || cu.bytes === 0);
  const l = await api(S, '/v1/hub/sends?device=' + SP); const it = l.j.sends && l.j.sends[0];
  ok('send: the phone sees it with details, links and expiry', l.s === 200 && l.j.sends.length === 1 && it.title === 'Demo' && it.from === 'Sam PC' && it.project === 'My Project' && it.url.startsWith('/v1/s/') && it.coverUrl.startsWith('/v1/s/') && it.expires - it.sent === 7 * 864e5, l);
  ok("send: another of the person's phones does not get a song sent to this one", (await api(S, '/v1/hub/sends?device=' + SP2)).j.sends.length === 0);
  const dl = await mf.dispatchFetch('http://x' + it.url); ok('send: the link downloads the song', dl.status === 200 && (await dl.text()) === 'ID3sendaudio');
  ok('sec: another account sees nothing waiting', (await api(BOB, '/v1/hub/sends?device=bob-device-01')).j.sends.length === 0);
  ok("sec: another account can't confirm or delete it", (await api(BOB, '/v1/hub/send-done', { body: { id: 'sendtest0001' } })).j.deleted === false && !!(await FILES.head('relay/sam/send-sendtest0001')));
  ok("sec: another account can't write into this id", (await api(BOB, '/v1/cloud/file/send~sendtest0001', { method: 'PUT', raw: 'evil' })).s === 404);
  ok('send: a song-ready message reaches the phone, not the computer', (await api(S, '/v1/hub/cmd', { body: { device: SD, to: SP, cmd: 'send-ready', args: { id: 'sendtest0001' } } })).s === 200 && (await api(S, '/v1/hub/cmd', { body: { device: SP, to: SD, cmd: 'send-ready', args: { id: 'sendtest0001' } } })).s === 400);
  const ad = await api(AD, '/v1/admin/sends/sam'); ok('admin: pending, bytes in flight and 7-day totals', ad.s === 200 && ad.j.pending === 1 && ad.j.bytes === 20 && ad.j.week.files === 1 && ad.j.week.bytes === 20 && ad.j.week.done === 0 && ad.j.days.length === 1, ad);
  ok('admin: the list shows accounts with songs waiting', (await api(AD, '/v1/admin/sends')).j.accounts.some(a => a.uid === 'sam' && a.pending === 1));
  ok('sec: the admin routes are for admins only', (await api(S, '/v1/admin/sends/sam')).s === 403 && (await api(S, '/v1/admin/sends/clear', { body: { uid: 'sam' } })).s === 403);
  const dn = await api(S, '/v1/hub/send-done', { body: { id: 'sendtest0001' } });
  ok('confirm: the download is confirmed and the files are deleted', dn.j.deleted === true && !(await FILES.head('relay/sam/send-sendtest0001')) && !(await FILES.head('relay/sam/sendc-sendtest0001')) && (await api(S, '/v1/hub/sends?device=' + SP)).j.sends.length === 0);
  ok('admin: the confirmed download is counted', (await api(AD, '/v1/admin/sends/sam')).j.week.done === 1 && (await api(AD, '/v1/admin/sends/sam')).j.pending === 0);
  ok('confirm: confirming twice is harmless', (await api(S, '/v1/hub/send-done', { body: { id: 'sendtest0001' } })).j.deleted === false);
  // 7 days
  await send('sendtest0002', ''); await api(S, '/v1/cloud/file/relay~keep24h-x', { method: 'PUT', raw: 'x', headers: { 'content-type': 'audio/mpeg' } });
  { const { relayCleanup } = await import('../src/hub.js'), env2 = { FILES, DB: db }; const n1 = await relayCleanup(env2, Date.now() + 25 * 3600e3);
    ok('life: a sent song is still there after 25 h, a relayed file is not', n1 === 1 && !!(await FILES.head('relay/sam/send-sendtest0002')) && !(await FILES.head('relay/sam/keep24h-x')) && (await api(S, '/v1/hub/sends?device=' + SP)).j.sends.length === 1);
    await db.prepare('UPDATE send_items SET created = ? WHERE id = ?').bind(Date.now() - 8 * 864e5, 'sendtest0002').run();
    ok('life: not offered after 7 days even before cleanup', (await api(S, '/v1/hub/sends?device=' + SP)).j.sends.length === 0);
    await relayCleanup(env2, Date.now() + 8 * 864e5); ok('life: deleted after 7 days', !(await FILES.head('relay/sam/send-sendtest0002')) && !(await db.prepare('SELECT 1 FROM send_items WHERE id = ?').bind('sendtest0002').first())); }
  // limits
  ok('limit: a song over the per-file limit is refused', (await api(S, '/v1/hub/send-begin', { body: { id: 'sendbig0001', size: 96 * 1024 * 1024 } })).s === 413);
  await db.prepare('INSERT OR REPLACE INTO send_daily (uid, day, bytes, files, done) VALUES (?, ?, ?, 5, 0)').bind('sam', new Date().toISOString().slice(0, 10), 2 * 1024 ** 3 - 500).run();
  const lim = await api(S, '/v1/hub/send-begin', { body: { id: 'sendlim0001', size: 1000 } });
  ok('limit: past 2 GB in a day it says so plainly', lim.s === 429 && lim.j.code === 'daily' && /2 GB to your phone today/.test(lim.j.error) && !/sync|cloud/i.test(lim.j.error), lim);
  const small = await send('sendlim0002', SP, 'tiny'); ok('limit: a small song under the cap still goes', small.put && small.put.s === 200, small);
  const over = await send('sendlim0003', SP, 'x'.repeat(600)); ok('limit: the bytes are counted when they arrive too', over.b.s === 429 || (over.put && over.put.s === 429), over);
  ok('limit: it is per account', (await api(BOB, '/v1/hub/send-begin', { body: { id: 'sendlim0004', size: 1000 } })).s === 200);
  // clear
  const cl = await api(AD, '/v1/admin/sends/clear', { body: { uid: 'sam' } }); ok('admin: clearing an account drops what is waiting', cl.s === 200 && cl.j.cleared >= 1 && (await api(AD, '/v1/admin/sends/sam')).j.pending === 0 && !(await FILES.head('relay/sam/send-sendlim0002')), cl);
  ok('admin: clear needs an account', (await api(AD, '/v1/admin/sends/clear', { body: {} })).s === 400);
  { const pg = await (await mf.dispatchFetch('http://x/app')).text(); /* the phone page picks sends up and keeps them on the phone */
    ok('phone page: picks up sends, stores them on the phone, shows the badge, deletes only its own copy', ['/v1/hub/sends?device=', "'/v1/hub/send-done'", "indexedDB.open('compass-phone'", 'On this phone', 'Downloaded on this phone', 'Delete from this phone', "case 'send-ready'"].every(x => pg.includes(x)));
    const blk = pg.slice(pg.indexOf('bh-sendphone): songs the computer sent'), pg.indexOf('CD Player: a jewel case'));
    ok('phone page: the Send to phone words never say sync or cloud, and nothing is uploaded', blk.length > 1000 && !/\bsync/i.test(blk.replace(/Playback sync/g, '')) && !/cloud/i.test(blk) && !/\/v1\/cloud\/(file|put)|method: 'PUT'/.test(blk)); }
  await db.prepare('DELETE FROM send_daily WHERE uid = ?').bind('sam').run(); await send('sendusr0001', SP, 'abc'); ok('send: the person can clear their own waiting songs', (await api(S, '/v1/hub/send-clear', { body: {} })).j.cleared === 1);
}

/* ---------- TV (Fire TV today): controlled by others, controls nothing ---------- */
{
  const TVU = 'tvuser:tv@example.com', TV = 'firetv-00000001', CP = 'tvphone-000001', CD = 'tvdesk-0000001', TV2 = 'firetv-00000002';
  ok('tv unit: kind tv is known and its default name and label are Fire TV', KINDS.includes('tv') && cleanDevice({ deviceId: TV, kind: 'tv', platform: 'firetv' }).name === 'Fire TV' && PLATFORMS.firetv === 'Fire TV');
  ok('tv unit: no platform means the first one; an unknown platform is refused; platform only on a tv', cleanDevice({ deviceId: TV, kind: 'tv' }).platform === 'firetv' && cleanDevice({ deviceId: TV, kind: 'tv', platform: 'toaster' }) === null && cleanDevice({ deviceId: TV, kind: 'phone', platform: 'firetv' }).platform === '' && cleanDevice({ deviceId: TV, kind: 'tv', platform: '__proto__' }) === null);
  ok('tv unit: a tv never opens projects and has no os', (d => !d.canOpenDaw && d.os === '')(cleanDevice({ deviceId: TV, kind: 'tv', platform: 'firetv', canOpenDaw: true, os: 'android' })));
  ok('tv unit: labels', deviceLabel({ kind: 'tv', platform: 'firetv' }) === 'Fire TV' && deviceLabel({ kind: 'desktop', os: 'windows' }) === 'Computer · Windows' && deviceLabel({ kind: 'phone' }) === 'Phone' && deviceLabel({ kind: 'web' }) === 'Web browser' && deviceLabel({ kind: 'desktop' }) === 'Computer');
  const r = await api(TVU, '/v1/hub/register', { body: { deviceId: TV, kind: 'tv', platform: 'firetv', canPlay: true } });
  const me = r.s === 200 && r.j.devices.find(d => d.id === TV);
  ok('tv: registers with kind tv and platform firetv, named Fire TV', !!me && me.kind === 'tv' && me.platform === 'firetv' && me.name === 'Fire TV' && me.label === 'Fire TV' && me.canPlay && me.online, r);
  ok('tv: an unknown platform is refused by the route', (await api(TVU, '/v1/hub/register', { body: { deviceId: TV2, kind: 'tv', platform: 'toaster' } })).s === 400);
  ok('tv: a named tv keeps its name and a platform label', (await api(TVU, '/v1/hub/register', { body: { deviceId: TV, kind: 'tv', platform: 'firetv', name: 'Living room' } })).j.devices.find(d => d.id === TV).name === 'Living room');
  await api(TVU, '/v1/hub/register', { body: { deviceId: CP, name: 'iPhone', kind: 'phone', canPlay: true } });
  await api(TVU, '/v1/hub/register', { body: { deviceId: CD, name: 'PC', kind: 'desktop', os: 'windows', canPlay: true } });
  const snap = (await api(TVU, '/v1/hub?device=' + CP)).j, by = id => snap.devices.find(d => d.id === id);
  ok('tv: every device carries its kind, os and a plain label', by(CP).label === 'Phone' && by(CD).label === 'Computer · Windows' && by(CD).os === 'windows' && by(TV).label === 'Fire TV');
  const play = { colId: 'c1', trackIds: ['t1', 't2'], index: 0 };
  for (const [cmd, args] of [['play', play], ['transfer', play], ['pause', {}], ['resume', {}], ['next', {}], ['prev', {}], ['seek', { position: 5 }], ['volume', { volume: 0.5 }], ['repeat', { mode: 'all' }], ['daw-open', { trackId: 't1' }]]) {
    const x = await api(TVU, '/v1/hub/cmd', { body: { device: TV, to: CD, cmd, args } });
    ok('tv: ' + cmd + ' sent by a tv is refused with 403 and a plain message', x.s === 403 && /TV can't control/.test(x.j.error), x);
  }
  ok('tv: a tv cannot command a phone either', (await api(TVU, '/v1/hub/cmd', { body: { device: TV, to: CP, cmd: 'play', args: play } })).s === 403);
  ok('tv: the phone and the computer can play on the tv', (await api(TVU, '/v1/hub/cmd', { body: { device: CP, to: TV, cmd: 'play', args: play } })).s === 200 && (await api(TVU, '/v1/hub/cmd', { body: { device: CD, to: TV, cmd: 'transfer', args: play } })).s === 200);
  ok('tv: pause, seek and volume reach the tv', (await api(TVU, '/v1/hub/cmd', { body: { device: CP, to: TV, cmd: 'pause' } })).s === 200 && (await api(TVU, '/v1/hub/cmd', { body: { device: CP, to: TV, cmd: 'volume', args: { volume: 0.3 } } })).s === 200);
  const got = (await api(TVU, '/v1/hub?device=' + TV)).j.cmds || [];
  ok('tv: the tv receives them (play, transfer, pause, volume), from the right device', got.map(c => c.cmd).join() === 'play,transfer,pause,volume' && got[0].from === CP, got);
  ok('tv: the tv can still answer a transfer (handoff-ack) and report what it plays', (await api(TVU, '/v1/hub/cmd', { body: { device: TV, to: CD, cmd: 'handoff-ack', args: { xid: 'x1234', state: 'playing' } } })).s === 200 && (await api(TVU, '/v1/hub/state', { body: { device: TV, claim: true, state: { trackIds: ['t1'], trackId: 't1', title: 'Song', paused: false } } })).j.taken === true);
  ok('tv: the other devices see the tv as the active player', (await api(TVU, '/v1/hub?device=' + CP)).j.active === TV);
  ok('tv view: the phone switches the tv between cover art and the 3D model', (await api(TVU, '/v1/hub/cmd', { body: { device: CP, to: TV, cmd: 'view', args: { mode: 'cover' } } })).s === 200 && (await api(TVU, '/v1/hub/cmd', { body: { device: CD, to: TV, cmd: 'view', args: { mode: '3d' } } })).s === 200 && (await api(TVU, '/v1/hub?device=' + TV)).j.cmds.map(c => c.cmd + ':' + c.args.mode).join() === 'view:cover,view:3d');
  ok('tv view: a bad mode is refused, a view command to a non-tv is refused, a tv cannot send it', (await api(TVU, '/v1/hub/cmd', { body: { device: CP, to: TV, cmd: 'view', args: { mode: 'sepia' } } })).s === 400 && (await api(TVU, '/v1/hub/cmd', { body: { device: CP, to: CD, cmd: 'view', args: { mode: 'cover' } } })).s === 400 && (await api(TVU, '/v1/hub/cmd', { body: { device: TV, to: CD, cmd: 'view', args: { mode: 'cover' } } })).s === 403);
  ok('tv view: the tv reports its view in its state', (await api(TVU, '/v1/hub/state', { body: { device: TV, claim: true, state: { trackIds: ['t1'], trackId: 't1', paused: false, view: 'cover' } } })).s === 200 && (await api(TVU, '/v1/hub?device=' + CP)).j.state.view === 'cover' && cleanState({ view: 'x' }).view === '');
  ok('tv: a tv cannot ask a computer for files or open projects', (await api(TVU, '/v1/hub/cmd', { body: { device: TV, to: CD, cmd: 'file-req', args: { key: 'k1' } } })).s === 403);
  ok('tv: a phone cannot ask a tv for files (only a computer can)', (await api(TVU, '/v1/hub/cmd', { body: { device: CP, to: TV, cmd: 'file-req', args: { key: 'k1' } } })).s === 400);
}
await mf.dispose();
console.log(fails ? `${fails} FAILED` : 'all hub tests passed'); process.exit(fails ? 1 : 0);
