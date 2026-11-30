// Calls (bh-calls) against the real worker: Miniflare with D1 and the CallBox Durable Object, and simulated people whose
// devices use the real message crypto (shared/e2e.js). Covers signaling routing (ring, accept, taken, decline, cancel, busy,
// hang up, ICE between the right devices), who may call whom (DMs only; blocks, Requests, declined chats; mutes ring
// quietly), that the server only ever sees encrypted signaling (no SDP), call history rows, the TURN route with and
// without its secrets, and rate limits. Run: node test/calls.mjs
import { Miniflare } from 'miniflare';
import { readFileSync } from 'node:fs';
import * as E from '../../../shared/e2e.js';
import { checkEnv, Box, callOut, RING_MS, LIMITS } from '../src/calls.js';

const { privateKey } = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
const TOKEN_KEY = JSON.stringify(await crypto.subtle.exportKey('jwk', privateKey));
const base = { modules: true, modulesRoot: new URL('../../..', import.meta.url).pathname, modulesRules: [{ type: 'ESModule', include: ['**/*.js'] }], scriptPath: new URL('../src/index.js', import.meta.url).pathname, compatibilityDate: '2025-06-01',
  d1Databases: ['DB'], r2Buckets: ['FILES'], durableObjects: { CHATS: 'ChatRoom', CALLBOX: 'CallBox' } };
const vars = { TOKEN_KEY, DEV_AUTH: '1', FIREBASE_PROJECT: 'compass-b7b11', ADMIN_EMAILS: 'admin@example.com' };
const mf = new Miniflare({ ...base, bindings: vars });
const db = await mf.getD1Database('DB');
const SCHEMA = readFileSync(new URL('../schema.sql', import.meta.url), 'utf8').replace(/--.*$/gm, '').split(';').map(s => s.trim()).filter(Boolean);
for (const st of SCHEMA) await db.prepare(st).run();

let fails = 0, passes = 0; const ok = (name, v, extra) => { console.log((v ? 'PASS ' : 'FAIL ') + name); if (v) passes++; else { fails++; if (extra !== undefined) console.log('   ', JSON.stringify(extra).slice(0, 700)); } };
const wait = ms => new Promise(r => setTimeout(r, ms));
const api = async (as, path, { method, body, headers = {} } = {}, M = mf) => {
  const r = await M.dispatchFetch('http://x' + path, { method: method || (body !== undefined ? 'POST' : 'GET'), headers: { ...(as ? { authorization: 'Bearer dev:' + as } : {}), 'content-type': 'application/json', ...headers }, body: body !== undefined ? JSON.stringify(body) : undefined });
  let j = null; try { j = await r.json(); } catch (e) { } return { s: r.status, j };
};
const SDP = 'v=0\r\no=- 4611731400430051336 2 IN IP4 127.0.0.1\r\ns=-\r\nt=0 0\r\na=group:BUNDLE 0\r\nm=audio 9 UDP/TLS/RTP/SAVPF 111\r\nc=IN IP4 192.168.1.20\r\na=ice-ufrag:Ab12\r\na=ice-pwd:secretsecretsecretsecret\r\na=fingerprint:sha-256 AA:BB:CC\r\na=setup:actpass\r\na=mid:0\r\na=rtpmap:111 opus/48000/2\r\n';
const CAND = 'candidate:842163049 1 udp 1677729535 203.0.113.7 46154 typ srflx raddr 192.168.1.20 rport 46154 generation 0';

class Person {
  constructor(uid) { this.uid = uid; this.as = `${uid}:${uid}@example.com`; this.devices = []; this.socks = []; }
  call(path, opt) { return api(this.as, path, opt); }
  async init(n = 1) {
    await this.call('/v1/me/handle', { body: { handle: this.uid } });
    this.identity = await E.createIdentity(this.uid);
    await this.call('/v1/msg/identity', { body: { ecdh: this.identity.pub.ecdh, sign: this.identity.pub.sign } });
    for (let i = 0; i < n; i++) { const d = await E.createDevice(), cert = await E.certifyDevice(this.identity, d.pub); const r = await this.call('/v1/msg/devices', { body: { ...d.pub, cert, name: 'device ' + (i + 1) } }); if (r.s === 200) this.devices.push(d); }
    return this;
  }
  /** a WebSocket to my CallBox, the way the desktop app opens it: a ticket, then ?t= */
  async sock(dev = this.devices[0], after = 0) {
    const t = await this.call('/v1/call/ws-ticket', { body: { device: dev.id } }); if (t.s !== 200) return { status: t.s };
    const r = await mf.dispatchFetch('http://x' + t.j.url + '&after=' + after, { headers: { upgrade: 'websocket' } }); const ws = r.webSocket; if (!ws) return { status: r.status };
    const got = []; let closed = null; ws.addEventListener('message', e => got.push(JSON.parse(e.data))); ws.addEventListener('close', e => { closed = e.code; }); ws.accept();
    ws.send(JSON.stringify({ t: 'ping' })); await wait(60); /* Miniflare's test socket delivers server frames once it has sent one */
    const s = { ws, got, dev, closed: () => closed, of: t => got.filter(e => e.t === t) }; this.socks.push(s); return s;
  }
}
const envFor = async (from, callId, toDevs, payload, { chatId } = {}) => { const m = await E.encryptMessage({ chatId: chatId || 'call:' + callId, kind: 'call', from, to: toDevs.map(d => d.pub || d), plaintext: JSON.stringify(payload) }); return { id: m.id, ct: m.ct, sig: m.sig, keys: m.keys }; };
const openEnv = async (me, callId, env, sender) => JSON.parse(E.text(await E.decryptMessage({ me, msg: { id: env.id, chatId: 'call:' + callId, kind: 'call', device: env.device, ct: env.ct, sig: env.sig, wrapped: (env.keys.find(k => k.device === me.id) || {}).wrapped }, sender: sender.pub })));
const cid = () => E.newId();
const dm = async (a, b) => (await a.call('/v1/msg/chats', { body: { kind: 'dm', with: '@' + b.uid } })).j.chat.id;
const follow = (a, b) => a.call('/v1/follow/' + b.uid, { body: {} });
const start = (who, chatId, to, { id = cid(), dev = who.devices[0], video = false, payload = { type: 'offer', sdp: SDP } } = {}) => envFor(dev, id, to.devices, payload).then(env => who.call('/v1/call/start', { body: { id, chatId, device: dev.id, video, env } }).then(r => ({ ...r, id })));
const post = (who, id, what, body = {}) => who.call(`/v1/call/${id}/${what}`, { body: { device: who.devices[0].id, ...body } });

/* ---------- unit ---------- */
{ const d = await E.createDevice(), other = await E.createDevice(), dev = { device_id: d.id, sign_pub: JSON.stringify(d.pub.sign) }, id = cid(), allowed = new Set([other.id]);
  const good = await envFor(d, id, [other], { type: 'offer', sdp: SDP });
  ok('unit: a signed envelope for the right device passes, and comes out with only id, device, ct, sig and keys', (r => r.env && Object.keys(r.env).sort().join() === 'ct,device,id,keys,sig')(await checkEnv(dev, id, good, allowed)));
  ok('unit: a plain SDP next to the envelope is refused (signaling must be encrypted)', (await checkEnv(dev, id, { ...good, sdp: SDP })).code === 'plaintext' && (await checkEnv(dev, id, { type: 'offer', sdp: SDP })).code === 'plaintext');
  ok('unit: an envelope for another call (or chat) fails its signature', (await checkEnv(dev, cid(), good, allowed)).error === 'Bad signature' && (await checkEnv(dev, id, await envFor(d, id, [other], {}, { chatId: 'someChat1234' }), allowed)).error === 'Bad signature');
  ok('unit: keys for a device outside the call are refused', (await checkEnv(dev, id, good, new Set(['someoneElse1']))).code === 'stale-devices');
  ok('unit: a changed ciphertext fails its signature', (await checkEnv(dev, id, { ...good, ct: good.ct.slice(0, -4) + 'AAAA' }, allowed)).error === 'Bad signature');
  let t = 1000; const sent = []; const B = new Box({ now: () => t, sockets: () => [{ device: 'd1', send: x => sent.push(['d1', JSON.parse(x).t]) }, { device: 'd2', send: x => sent.push(['d2', JSON.parse(x).t]) }] });
  B.push({ t: 'ring' }); B.push({ t: 'accepted' }, { to: 'd2' }); B.push({ t: 'taken' }, { except: 'd2' });
  ok('unit: the box sends to every device, one device, or all but one', JSON.stringify(sent) === JSON.stringify([['d1', 'ring'], ['d2', 'ring'], ['d2', 'accepted'], ['d1', 'taken']]), sent);
  ok('unit: a device that reconnects gets what it missed, for itself only', B.since('d1', B.q[0].seq).map(e => e.t).join() === 'taken' && B.since('d2', 0).map(e => e.t).join() === 'ring,accepted');
  t += RING_MS + 1; ok('unit: a fresh device is not rung for a call older than the ring time', B.since('d1', 0).length === 0);
  ok('unit: the callee sees silent, the caller does not', callOut({ id: 'x', caller: 'a', callee: 'b', silent: 1, status: 'ringing' }, 'b').silent === true && callOut({ id: 'x', caller: 'a', callee: 'b', silent: 1 }, 'a').silent === undefined); }

/* ---------- people ---------- */
const ann = await new Person('ann').init(2), ben = await new Person('ben').init(1), cat = await new Person('cat').init(1), dan = await new Person('dan').init(1), eve = await new Person('eve').init(1), fay = await new Person('fay').init(1), gus = await new Person('gus').init(1);
for (const [a, b] of [[ann, ben], [ben, ann], [ann, eve], [eve, ann], [ann, dan], [dan, ann], [ben, gus], [gus, ben]]) await follow(a, b); // friends: their DMs land in the inbox
const AB = await dm(ben, ann), AE = await dm(eve, ann), AD = await dm(dan, ann), BG = await dm(gus, ben);
const AC = await dm(cat, ann); // cat follows nobody ann knows: this DM is in ann's Requests

ok('signed out: refused', (await api(null, '/v1/call/ice')).s === 401 && (await api(null, '/v1/call/start', { body: {} })).s === 401);
{ const r = await ann.call('/v1/call/ice');
  ok('ICE without TURN secrets: Cloudflare STUN only, and says so', r.s === 200 && r.j.turn === false && JSON.stringify(r.j.iceServers) === JSON.stringify([{ urls: ['stun:stun.cloudflare.com:3478'] }]), r.j); }

/* ---------- sockets ---------- */
ok("a ticket only for my own device", (await ann.call('/v1/call/ws-ticket', { body: { device: ben.devices[0].id } })).s === 403);
{ const t = await ann.call('/v1/call/ws-ticket', { body: { device: ann.devices[0].id } });
  ok('a ticket for one device can\'t open another device\'s socket', (await mf.dispatchFetch('http://x/v1/call/ws?t=' + t.j.ticket + '&device=' + ann.devices[1].id, { headers: { upgrade: 'websocket' } })).status === 401);
  ok('a ticket works once', (await mf.dispatchFetch('http://x' + t.j.url, { headers: { upgrade: 'websocket' } })).status === 401);
  ok('a message socket ticket is not a call ticket', await (async () => { const m = await ann.call(`/v1/msg/chats/${AB}/ws-ticket`, { body: { device: ann.devices[0].id } }); return (await mf.dispatchFetch(`http://x/v1/call/ws?t=${m.j.ticket}&device=${ann.devices[0].id}`, { headers: { upgrade: 'websocket' } })).status === 401; })()); }
const a1 = await ann.sock(ann.devices[0]), a2 = await ann.sock(ann.devices[1]), b1 = await ben.sock();
ok('sockets open with a hello', !!a1.ws && !!a2.ws && !!b1.ws && a1.got[0] && a1.got[0].t === 'hello', [a1.status, a1.got]);

/* ---------- a call: ring, ICE while ringing, accept on one device, taken on the other, media signaling, hang up ---------- */
let c1;
{ const r = await start(ben, AB, ann, { video: true }); c1 = r.id;
  ok('start: ben rings ann (ringing, video)', r.s === 200 && r.j.call.status === 'ringing' && r.j.call.video === true && r.j.call.outgoing === true && r.j.call.peer.handle === 'ann', r.j);
  await wait(150);
  const ring1 = a1.of('ring')[0], ring2 = a2.of('ring')[0];
  ok('ring: both of ann\'s devices ring, with who calls and the encrypted offer', ring1 && ring2 && ring1.call.id === c1 && ring1.call.outgoing === false && ring1.call.peer.handle === 'ben' && !!ring1.env.ct, [a1.got, a2.got]);
  ok('ring: each of ann\'s devices decrypts the offer', ring1 && (await openEnv(ann.devices[0], c1, ring1.env, ben.devices[0])).sdp === SDP && (await openEnv(ann.devices[1], c1, ring2.env, ben.devices[0])).sdp === SDP);
  ok('ring: the event carries no SDP, address or fingerprint in the clear', ring1 && !/v=0|a=fingerprint|192\.168|ice-pwd/.test(JSON.stringify(ring1)));
  ok('ring: ben\'s own socket is not rung', !b1.of('ring').length);
  ok('a long poll gets the ring too (no socket)', await (async () => { const r = await ann.call(`/v1/call/poll?device=${ann.devices[1].id}&after=0`); return r.s === 200 && r.j.events.some(e => e.t === 'ring' && e.call.id === c1); })());
  const s = await post(ben, c1, 'signal', { env: await envFor(ben.devices[0], c1, ann.devices, { type: 'ice', cands: [CAND] }) });
  ok('signal while ringing: ben\'s candidates go to every device that may answer', s.s === 200 && (await wait(120), a1.of('signal').length === 1 && a2.of('signal').length === 1));
  ok('signal while ringing: the candidate decrypts on ann\'s device', (await openEnv(ann.devices[0], c1, a1.of('signal')[0].env, ben.devices[0])).cands[0] === CAND);
  ok("signal: ann can't send ICE before she answers", (await post(ann, c1, 'signal', { env: await envFor(ann.devices[0], c1, ben.devices, { type: 'ice' }) })).s === 403);
  ok("accept: ben can't answer his own call", (await post(ben, c1, 'accept', { env: await envFor(ben.devices[0], c1, ann.devices, {}) })).s === 400);
  ok('accept: an answer encrypted for the wrong device is refused', (await ann.call(`/v1/call/${c1}/accept`, { body: { device: ann.devices[1].id, env: await envFor(ann.devices[1], c1, [cat.devices[0]], { type: 'answer', sdp: SDP }) } })).s === 400);
  ok('accept: a plain answer is refused (signaling must be encrypted)', (await ann.call(`/v1/call/${c1}/accept`, { body: { device: ann.devices[1].id, env: { type: 'answer', sdp: SDP } } })).j.code === 'plaintext');
  const acc = await ann.call(`/v1/call/${c1}/accept`, { body: { device: ann.devices[1].id, env: await envFor(ann.devices[1], c1, ben.devices, { type: 'answer', sdp: SDP.replace('actpass', 'active') }) } });
  ok('accept: ann answers on her second device', acc.s === 200 && acc.j.call.status === 'active' && acc.j.call.answered > 0, acc.j);
  await wait(150);
  ok('accepted: ben gets the encrypted answer from that device', b1.of('accepted').length === 1 && b1.of('accepted')[0].env.device === ann.devices[1].id && /active/.test((await openEnv(ben.devices[0], c1, b1.of('accepted')[0].env, ann.devices[1])).sdp));
  ok('taken: ann\'s first device stops ringing (answered elsewhere), the answering one isn\'t told', a1.of('taken').length === 1 && !a2.of('taken').length);
  ok('accept: a second answer is refused', (await ann.call(`/v1/call/${c1}/accept`, { body: { device: ann.devices[0].id, env: await envFor(ann.devices[0], c1, ben.devices, {}) } })).s === 409);
  ok("signal: the device that didn't answer can't signal", (await ann.call(`/v1/call/${c1}/signal`, { body: { device: ann.devices[0].id, env: await envFor(ann.devices[0], c1, ben.devices, {}) } })).s === 403);
  const s2 = await ann.call(`/v1/call/${c1}/signal`, { body: { device: ann.devices[1].id, env: await envFor(ann.devices[1], c1, ben.devices, { type: 'state', mute: true, cam: false, screen: true }) } });
  ok('signal while on the call: goes to the other device only', s2.s === 200 && (await wait(120), b1.of('signal').length === 1 && a1.of('signal').length === 1));
  ok('signal: ben\'s next candidates now go to the answering device only', (await post(ben, c1, 'signal', { env: await envFor(ben.devices[0], c1, ann.devices, { type: 'ice' }) })).j.code === 'stale-devices' && (await post(ben, c1, 'signal', { env: await envFor(ben.devices[0], c1, [ann.devices[1]], { type: 'ice', cands: [CAND] }) })).s === 200);
  await wait(120); ok('signal: ... and only that device gets them', a2.of('signal').length === 2 && a1.of('signal').length === 1);
  ok('beat: still on the call', (await post(ben, c1, 'beat')).j.call.status === 'active');
  ok('active: both see the call', (await ann.call('/v1/call/active')).j.call.id === c1 && (await ben.call('/v1/call/active')).j.call.status === 'active');
  ok("someone else can't hang up (or learn about) the call", (await post(cat, c1, 'hangup')).s === 404 && (await post(cat, c1, 'beat')).s === 404);
  await db.prepare('UPDATE calls SET answered = answered - 192000 WHERE id = ?').bind(c1).run(); // as if it lasted 3:12
  const h = await post(ben, c1, 'hangup');
  ok('hang up: ended, with its duration', h.s === 200 && h.j.call.status === 'ended' && h.j.call.duration >= 192000 && h.j.call.duration < 200000, h.j);
  await wait(150); ok('hang up: ann\'s device on the call is told', a2.of('ended').length === 1);
  ok('hang up: twice is fine (409 ended)', (await post(ben, c1, 'hangup')).j.code === 'ended');
  ok('no more signaling after the end', (await post(ben, c1, 'signal', { env: await envFor(ben.devices[0], c1, [ann.devices[1]], {}) })).s === 409); }

/* ---------- one socket per device: a reconnect replaces the old one ---------- */
{ const again = await ben.sock(); await wait(100);
  ok('reconnect: the device\'s old socket is closed (4001), the new one gets events', b1.closed() === 4001 && !!again.ws, [b1.closed()]);
  b1.ws = again.ws; b1.got = again.got; b1.of = again.of; }

/* ---------- busy ---------- */
{ const r = await start(ben, AB, ann); const id = r.id; await wait(100);
  const e = await start(eve, AE, ann);
  ok('busy: eve calls ann while ben\'s call rings: 409 busy', e.s === 409 && e.j.code === 'busy' && e.j.call.status === 'busy', e.j);
  await wait(150); ok('busy: ann gets a missed call from eve', a1.of('missed').some(x => x.call.peer.handle === 'eve'));
  ok("busy: ben can't place a second call", (await start(ben, BG, gus)).s === 409);
  /* ann's second device says busy (she is on a call elsewhere) */
  const d = await ann.call(`/v1/call/${id}/decline`, { body: { device: ann.devices[1].id, busy: true } });
  ok('decline busy: recorded as busy, ben is told', d.s === 200 && d.j.call.status === 'busy' && (await wait(120), b1.of('declined').some(x => x.call.id === id))); }

/* ---------- decline, cancel, timeout ---------- */
let cDecl, cCancel;
{ const r = await start(ben, AB, ann); cDecl = r.id; await wait(100);
  const d = await post(ann, cDecl, 'decline');
  ok('decline: declined, ben is told, ann\'s other device stops ringing', d.s === 200 && d.j.call.status === 'declined' && (await wait(120), b1.of('declined').some(x => x.call.id === cDecl) && a2.of('ended').some(x => x.call.id === cDecl)));
  const r2 = await start(ben, AB, ann); cCancel = r2.id; await wait(80);
  ok("cancel: only the caller can cancel", (await post(ann, cCancel, 'cancel')).s === 400);
  const c = await post(ben, cCancel, 'cancel', { reason: 'timeout' });
  ok('cancel (no answer): missed, reason timeout, ann\'s devices stop ringing', c.s === 200 && c.j.call.status === 'missed' && c.j.call.reason === 'timeout' && (await wait(120), a1.of('cancelled').some(x => x.call.id === cCancel) && a2.of('cancelled').some(x => x.call.id === cCancel)));
  ok("accept after cancel: ended", (await ann.call(`/v1/call/${cCancel}/accept`, { body: { device: ann.devices[0].id, env: await envFor(ann.devices[0], cCancel, ben.devices, {}) } })).j.code === 'ended');
  /* a caller that vanished: the ring runs out on the server too */
  const r3 = await start(ben, AB, ann); await db.prepare('UPDATE calls SET created = created - ? WHERE id = ?').bind(RING_MS + 20e3, r3.id).run();
  ok('timeout: a ring older than the ring time is a missed call', (await ann.call('/v1/call/active')).j.call === null && (await db.prepare('SELECT status, reason FROM calls WHERE id = ?').bind(r3.id).first()).status === 'missed');
  ok('timeout: answering it is refused', (await ann.call(`/v1/call/${r3.id}/accept`, { body: { device: ann.devices[0].id, env: await envFor(ann.devices[0], r3.id, ben.devices, {}) } })).j.code === 'ended');
  /* a call where both apps went away: no heartbeat for 90 s ends it */
  const r4 = await start(ben, AB, ann); await ann.call(`/v1/call/${r4.id}/accept`, { body: { device: ann.devices[0].id, env: await envFor(ann.devices[0], r4.id, ben.devices, {}) } });
  await db.prepare('UPDATE calls SET seen = seen - 100000, answered = answered - 160000 WHERE id = ?').bind(r4.id).run();
  ok('lost: an active call without a heartbeat ends, so nobody stays busy', (await ben.call('/v1/call/active')).j.call === null && (r => r.status === 'ended' && r.reason === 'lost' && r.duration === 60000)(await db.prepare('SELECT * FROM calls WHERE id = ?').bind(r4.id).first())); }

/* ---------- who may call whom ---------- */
{ const r = await start(cat, AC, ann);
  ok('requests: cat\'s DM is in ann\'s Requests, so cat can\'t ring her', r.s === 403 && r.j.code === 'request', r.j);
  ok('requests: nothing rang', !a1.of('ring').some(x => x.call.peer.handle === 'cat'));
  const back = await start(ann, AC, cat);
  ok('requests: ann can call cat back (it accepts the request, as a reply does)', back.s === 200 && (await db.prepare('SELECT state FROM chat_members WHERE chat_id = ? AND uid = ?').bind(AC, 'ann').first()).state === 'inbox', back.j);
  await post(ann, back.id, 'cancel');
  await ann.call('/v1/block/dan', { body: {} });
  ok('blocks: dan can\'t call ann after she blocked him', (r => r.s === 403 && r.j.code === 'blocked')(await start(dan, AD, ann)));
  ok('blocks: ...and ann can\'t call dan either', (await start(ann, AD, dan)).j.code === 'blocked');
  const g = (await ben.call('/v1/msg/chats', { body: { kind: 'group', members: ['@ann', '@gus'] } })).j.chat.id;
  ok('groups: no group calls yet', (r => r.s === 400 && r.j.code === 'group')(await start(ben, g, ann)));
  ok("a chat you're not in: 404", (await start(cat, AB, ann)).s === 404 && (await cat.call('/v1/call/history?chat=' + AB)).s === 404);
  await eve.call(`/v1/msg/chats/${AE}/leave`, { body: {} }); /* a DM eve hid still rings her, like a message brings it back */
  const ev = await start(ann, AE, eve); ok('hidden: a DM the other person hid still rings', ev.s === 200, ev.j); await post(ann, ev.id, 'cancel');
  await ann.call(`/v1/msg/chats/${AC}/decline`, { body: {} }); await cat.call(`/v1/msg/chats/${AC}/decline`, { body: {} });
  ok('declined: a DM the other person declined doesn\'t ring', (await start(ann, AC, cat)).j.code === 'declined');
  ok('keys: an offer that isn\'t for ann\'s devices: 409 with her devices', await (async () => { const id = cid(), env = await envFor(ben.devices[0], id, [cat.devices[0]], {}); const r = await ben.call('/v1/call/start', { body: { id, chatId: AB, device: ben.devices[0].id, env } }); return r.s === 409 && r.j.code === 'stale-devices' && r.j.devices.length === 2; })());
  ok('devices: an unregistered device can\'t place a call', await (async () => { const d = await E.createDevice(), id = cid(); return (await ben.call('/v1/call/start', { body: { id, chatId: AB, device: d.id, env: await envFor(d, id, ann.devices, {}) } })).s === 403; })()); }

/* ---------- mutes: it still rings, quietly ---------- */
{ await ann.call('/v1/mute/ben', { body: {} });
  const r = await start(ben, AB, ann); await wait(150); const ring = a1.of('ring').find(x => x.call.id === r.id);
  ok('mutes: ann muted ben: the call rings quietly (silent) and ben can\'t tell', ring && ring.call.silent === true && r.j.call.silent === undefined, [ring, r.j]);
  await post(ben, r.id, 'cancel'); await ann.call('/v1/mute/ben', { method: 'DELETE' });
  await ann.call(`/v1/msg/chats/${AB}/mute`, { body: { muted: true } });
  const r2 = await start(ben, AB, ann); await wait(150);
  ok('mutes: a muted chat rings quietly too', (a1.of('ring').find(x => x.call.id === r2.id) || {}).call.silent === true);
  await post(ben, r2.id, 'cancel'); await ann.call(`/v1/msg/chats/${AB}/mute`, { body: { muted: false } });
  const r3 = await start(ben, AB, ann); await wait(150);
  ok('mutes: unmuted rings normally', (a1.of('ring').find(x => x.call.id === r3.id) || { call: { silent: 1 } }).call.silent === undefined);
  await post(ben, r3.id, 'cancel'); }

/* ---------- history: metadata only ---------- */
{ const h = await ann.call('/v1/call/history?chat=' + AB), hb = await ben.call('/v1/call/history?chat=' + AB);
  const one = h.j.calls.find(x => x.id === c1), dec = h.j.calls.find(x => x.id === cDecl), mis = h.j.calls.find(x => x.id === cCancel);
  ok('history: the chat\'s calls, newest first', h.s === 200 && h.j.calls.length >= 6 && h.j.calls[0].created >= h.j.calls[h.j.calls.length - 1].created, h.j.calls.length);
  ok('history: "Call · 3:12" (ended, video, its duration)', one && one.status === 'ended' && one.video === true && Math.floor(one.duration / 1000) === 192 && one.outgoing === false, one);
  ok('history: declined and missed (no answer) rows', dec && dec.status === 'declined' && mis && mis.status === 'missed' && mis.reason === 'timeout');
  ok('history: each side sees its own direction', hb.j.calls.find(x => x.id === c1).outgoing === true);
  ok("history: eve's busy call is a missed call in ann's chat with eve", (await ann.call('/v1/call/history?chat=' + AE)).j.calls.some(x => x.status === 'busy' && !x.outgoing));
  const cols = (await db.prepare('PRAGMA table_info(calls)').all()).results.map(c => c.name);
  ok('history: the calls table holds metadata only (no SDP, ICE or keys)', !cols.some(c => /sdp|cand|wrapped|cipher|^ice|^env|^keys?$|^ct$/.test(c)), cols);
  const all = JSON.stringify((await db.prepare('SELECT * FROM calls').all()).results) + JSON.stringify((await db.prepare('SELECT * FROM ws_tickets').all()).results);
  ok('the database never saw an SDP or a candidate', !/v=0|fingerprint|ice-pwd|192\.168|203\.0\.113|candidate/.test(all));
  const sockText = JSON.stringify([...a1.got, ...a2.got, ...b1.got]);
  ok('every event the devices got had the signaling encrypted', !/v=0|fingerprint|ice-pwd|192\.168|203\.0\.113|candidate:/.test(sockText) && /"ct":/.test(sockText)); }

/* ---------- admin panel: call visibility, never content ---------- */
{ const ADM = 'adm1:admin@example.com', now = Date.now();
  ok('admin calls: refused for a non-admin (403) and signed out (401)', (await api(ann.as, '/v1/admin/calls')).s === 403 && (await api(null, '/v1/admin/calls')).s === 401);
  const ins = (id, a, b, status, o = {}) => db.prepare('INSERT INTO calls (id, chat_id, caller, callee, caller_device, video, status, created, answered, ended, seen, duration, silent) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)').bind(id, 'chat-secret-' + id, a, b, 'dev-' + a, o.video ? 1 : 0, status, o.created ?? now - 1000, o.answered ?? null, o.ended ?? null, o.seen ?? (o.created ?? now - 1000), o.duration ?? null).run();
  await ins('adm-live-ring-0000001', 'ann', 'ben', 'ringing', { created: now - 5000 });
  await ins('adm-live-act-00000001', 'cat', 'dan', 'active', { video: true, created: now - 60e3, answered: now - 50e3, seen: now - 10e3 });
  await ins('adm-stale-ring-000001', 'eve', 'fay', 'ringing', { created: now - 10 * 60e3 });
  await ins('adm-stale-act-0000001', 'eve', 'fay', 'active', { created: now - 3600e3, answered: now - 3590e3, seen: now - 3500e3 });
  await ins('adm-old-0000000000001', 'ann', 'cat', 'ended', { created: now - 20 * 864e5, answered: now - 20 * 864e5 + 1e3, ended: now - 20 * 864e5 + 61e3, duration: 60e3 });
  const r = await api(ADM, '/v1/admin/calls'), j = r.j;
  ok('admin calls: answers with totals, going now, busiest accounts and newest calls', r.s === 200 && j.totals && Array.isArray(j.active) && Array.isArray(j.accounts) && Array.isArray(j.recent), r);
  ok('admin calls: going now lists the ringing and the active call, not the stale ones', j.active.length === 2 && j.totals.now === 2 && j.active.some(c => c.id === 'adm-live-ring-0000001' && c.status === 'ringing') && j.active.some(c => c.id === 'adm-live-act-00000001' && c.video === true) && !j.active.some(c => /stale/.test(c.id)), j.active.map(c => c.id));
  ok('admin calls: callers and callees come with their @handles', j.active.some(c => c.caller.handle === 'ann' && c.callee.handle === 'ben'), j.active[0]);
  ok('admin calls: counts cover 24 hours, 7 days and 30 days (the 20-day-old call is only in 30)', j.totals.month.placed === j.totals.day.placed + 1 && j.totals.month.talk >= j.totals.day.talk + 60e3 && j.totals.week.placed === j.totals.day.placed, j.totals);
  ok('admin calls: the busiest accounts add up placed and received', (a => a && a.placed >= 3 && a.received >= 0)(j.accounts.find(x => x.handle === 'ann')) && j.accounts.every((x, i, l) => !i || l[i - 1].placed + l[i - 1].received >= x.placed + x.received), j.accounts.slice(0, 3));
  const raw = JSON.stringify(r.j);
  ok('admin calls: no chat id, no devices, no encrypted signaling and no SDP anywhere in the answer', !/chat-secret|chat_id|chatId|dev-|"env"|"keys"|v=0|candidate|fingerprint/.test(raw), raw.slice(0, 300));
  const one = (await api(ADM, '/v1/admin/calls?q=@ann')).j;
  ok('admin calls: a search by @handle shows only that account\'s calls', one.recent.length >= 3 && one.recent.every(c => c.caller.handle === 'ann' || c.callee.handle === 'ann') && one.active.length === 1 && one.accounts.length === 0, one.recent.map(c => [c.caller.handle, c.callee.handle]));
  { const x = await api(ADM, '/v1/admin/calls?q=nobodyhere'); ok('admin calls: an unknown account is an empty answer, not an error', x.s === 200 && x.j.recent.length === 0 && x.j.active.length === 0, x); }
  ok('admin calls: limit is respected and bounded', (await api(ADM, '/v1/admin/calls?limit=2')).j.recent.length === 2 && (await api(ADM, '/v1/admin/calls?limit=99999')).j.recent.length <= 100);
  ok('admin calls: read only (POST is not a route)', (await api(ADM, '/v1/admin/calls', { body: {} })).s !== 200);
  const m4 = new Miniflare({ ...base, bindings: vars }), d4 = await m4.getD1Database('DB'); for (const st of SCHEMA) await d4.prepare(st).run(); await d4.prepare('DROP TABLE calls').run();
  const nt = await api(ADM, '/v1/admin/calls', {}, m4); ok('admin calls: without migration 027 the panel says to apply it', nt.s === 500 && /027/.test(nt.j.error), nt); await m4.dispose();
  const page = await (await mf.dispatchFetch('http://x/admin')).text(); ok('admin page: a Calls item in the sidebar and a Calls page', /data-r="calls"|href="#\/calls"/.test(page) && /data-page="calls"/.test(page) && /id="cl-tiles"/.test(page)); }

/* ---------- rate limits ---------- */
{ let codes = []; for (let i = 0; i < LIMITS.ice[0] + 1; i++) codes.push((await fay.call('/v1/call/ice')).s);
  ok(`rate limit: ICE servers, ${LIMITS.ice[0]} an hour`, codes.slice(0, -1).every(c => c === 200) && codes[codes.length - 1] === 429, codes.slice(-3));
  codes = []; for (let i = 0; i < LIMITS.start[0] + 1; i++) codes.push((await gus.call('/v1/call/start', { body: {} })).s);
  ok(`rate limit: starting calls, ${LIMITS.start[0]} an hour (counted before anything else is checked)`, codes.slice(0, -1).every(c => c !== 429) && codes[codes.length - 1] === 429, codes.slice(-3));
  const r = await gus.call('/v1/call/start', { body: {} }); ok('rate limit: says when to try again', r.s === 429 && r.j.retryAfter > 0); }

/* ---------- TURN: with the secrets, short-lived credentials from Cloudflare ---------- */
{ const seen = [];
  const mk = answer => new Miniflare({ ...base, bindings: { ...vars, TURN_KEY_ID: 'key123', TURN_KEY_TOKEN: 'tok-secret' }, outboundService: async req => { seen.push({ url: req.url, auth: req.headers.get('authorization'), body: await req.text() }); return answer(); } });
  const m2 = mk(() => new Response(JSON.stringify({ iceServers: [{ urls: ['stun:stun.cloudflare.com:3478', 'stun:stun.cloudflare.com:53'] }, { urls: ['turn:turn.cloudflare.com:3478?transport=udp', 'turn:turn.cloudflare.com:53?transport=udp', 'turn:turn.cloudflare.com:3478?transport=tcp', 'turns:turn.cloudflare.com:5349?transport=tcp', 'javascript:alert(1)'], username: 'u-short', credential: 'c-short' }] }), { headers: { 'content-type': 'application/json' } }));
  const d2 = await m2.getD1Database('DB'); for (const st of SCHEMA) await d2.prepare(st).run();
  const r = await api(ann.as, '/v1/call/ice', {}, m2), turn = r.j.iceServers.find(s => s.username);
  ok('TURN: asks Cloudflare with the key id and token, for a short-lived credential', seen.length === 1 && seen[0].url === 'https://rtc.live.cloudflare.com/v1/turn/keys/key123/credentials/generate-ice-servers' && seen[0].auth === 'Bearer tok-secret' && JSON.parse(seen[0].body).ttl === 4 * 3600, seen);
  ok('TURN: STUN plus TURN (udp, tcp, tls) with the credential; port 53 and anything odd left out', r.j.turn === true && r.j.ttl === 14400 && turn && turn.credential === 'c-short' && turn.urls.length === 3 && !turn.urls.some(u => /:53\b|javascript/.test(u)) && r.j.iceServers[0].urls[0] === 'stun:stun.cloudflare.com:3478', r.j);
  ok('TURN: the token never reaches the app', !JSON.stringify(r.j).includes('tok-secret'));
  await m2.dispose();
  const m3 = mk(() => new Response('nope', { status: 500 })), d3 = await m3.getD1Database('DB'); for (const st of SCHEMA) await d3.prepare(st).run();
  const r3 = await api(ann.as, '/v1/call/ice', {}, m3);
  ok('TURN: when Cloudflare fails, calls still get STUN', r3.s === 200 && r3.j.turn === false && r3.j.iceServers.length === 1, r3.j);
  await m3.dispose(); }

for (const p of [ann, ben]) for (const s of p.socks) try { s.ws.close(); } catch (e) { }
await mf.dispose();
console.log(fails ? `\n${fails} failed, ${passes} passed` : `\nall ${passes} passed`); process.exit(fails ? 1 : 0);
