// End-to-end test of encrypted messages: the worker in Miniflare (D1, R2, the ChatRoom Durable Object) and simulated users
// whose devices use the real crypto library (shared/e2e.js). Run: node test/messages.mjs
import { Miniflare } from 'miniflare';
import { readFileSync } from 'node:fs';
import * as E from '../../../shared/e2e.js';

const { privateKey } = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
const TOKEN_KEY = JSON.stringify(await crypto.subtle.exportKey('jwk', privateKey));
const mf = new Miniflare({ modules: true, modulesRoot: new URL('../../..', import.meta.url).pathname, modulesRules: [{ type: 'ESModule', include: ['**/*.js'] }], scriptPath: new URL('../src/index.js', import.meta.url).pathname, compatibilityDate: '2025-06-01',
  d1Databases: ['DB'], r2Buckets: ['FILES'], durableObjects: { CHATS: 'ChatRoom' }, bindings: { TOKEN_KEY, DEV_AUTH: '1', FIREBASE_PROJECT: 'compass-b7b11', ADMIN_EMAILS: 'admin@example.com' } });
const db = await mf.getD1Database('DB');
for (const st of readFileSync(new URL('../schema.sql', import.meta.url), 'utf8').replace(/--.*$/gm, '').split(';').map(s => s.trim()).filter(Boolean)) await db.prepare(st).run();
// profiles fixture: the tables docs/plan-profiles.md describes (built on branch bh-profiles)
for (const st of ['CREATE TABLE IF NOT EXISTS profiles (uid TEXT PRIMARY KEY, handle TEXT UNIQUE COLLATE NOCASE)', 'CREATE TABLE IF NOT EXISTS follows (follower TEXT, followee TEXT, at INTEGER, state TEXT, PRIMARY KEY (follower, followee))', 'CREATE TABLE IF NOT EXISTS blocks (uid TEXT, blocked TEXT, at INTEGER, PRIMARY KEY (uid, blocked))']) await db.prepare(st).run();
for (const u of ['alice', 'bob', 'carol', 'dave', 'eve']) await db.prepare('INSERT INTO profiles (uid, handle, joined, updated) VALUES (?, ?, 0, 0)').bind(u, u).run(); /* the real profiles table (migration 009) */
const follow = (a, b) => db.prepare("INSERT OR REPLACE INTO follows (follower, followee, at, state) VALUES (?, ?, 0, 'ok')").bind(a, b).run();

let fails = 0; const ok = (name, v, extra) => { console.log((v ? 'PASS ' : 'FAIL ') + name); if (!v) { fails++; if (extra !== undefined) console.log('   ', JSON.stringify(extra).slice(0, 600)); } };
const rejects = async p => { try { await p; return false; } catch (e) { return true; } };
const api = async (as, path, { method, body, raw, headers = {} } = {}) => {
  const r = await mf.dispatchFetch('http://x' + path, { method: method || (body !== undefined || raw !== undefined ? 'POST' : 'GET'), headers: { ...(as ? { authorization: 'Bearer dev:' + as } : {}), ...(raw === undefined ? { 'content-type': 'application/json' } : {}), ...headers }, body: raw !== undefined ? raw : body !== undefined ? JSON.stringify(body) : undefined });
  const ct = r.headers.get('content-type') || '';
  return { s: r.status, j: ct.includes('json') ? await r.json() : new Uint8Array(await r.arrayBuffer()) };
};
const txt = o => JSON.stringify({ text: o });

class User {
  constructor(uid) { this.uid = uid; this.as = `${uid}:${uid}@example.com`; this.devices = []; this.skeys = {}; this.records = {}; }
  call(path, opt) { return api(this.as, path, opt); }
  async init(n = 2) {
    this.identity = await E.createIdentity(this.uid);
    const r = await this.call('/v1/msg/identity', { body: { ecdh: this.identity.pub.ecdh, sign: this.identity.pub.sign } });
    for (let i = 0; i < n; i++) await this.addDevice();
    return r;
  }
  async addDevice(identity = this.identity) {
    const d = await E.createDevice(), cert = await E.certifyDevice(identity, d.pub);
    const r = await this.call('/v1/msg/devices', { body: { ...d.pub, cert, name: 'device ' + (this.devices.length + 1) } });
    if (r.s === 200) this.devices.push(d); return { d, r };
  }
  async keys(chatId) { return E.verifiedRecipients((await this.call(`/v1/msg/chats/${chatId}/keys`)).j); }
  async send(chatId, text, { device = this.devices[0], to, id, atts, kind } = {}) {
    const env = await E.encryptMessage({ chatId, id, kind, from: device, to: to || (await this.keys(chatId)).recipients, plaintext: typeof text === 'string' ? txt(text) : JSON.stringify(text) });
    return this.call(`/v1/msg/chats/${chatId}/messages`, { body: { ...env, atts } });
  }
  async groupSend(chatId, text, device = this.devices[0]) {
    let rotated = 0;
    for (let i = 0; i < 3; i++) {
      const k = chatId + device.id;
      if (!this.skeys[k]) { // a new sender key, sent to every member device
        const st = E.createSenderKey({ chatId, device }), dist = await E.distributeSenderKey({ state: st, from: device, to: (await this.keys(chatId)).recipients });
        const r = await this.call(`/v1/msg/chats/${chatId}/messages`, { body: dist }); if (r.s !== 200) return r;
        this.skeys[k] = st; rotated++;
      }
      const { state, msg } = await E.groupEncrypt({ state: this.skeys[k], from: device, plaintext: txt(text) });
      const r = await this.call(`/v1/msg/chats/${chatId}/messages`, { body: msg });
      if (r.s === 409 && r.j.code === 'stale-sender-key') { delete this.skeys[k]; continue; }
      this.skeys[k] = state; return { ...r, rotated };
    }
  }
  async fetch(chatId, device = this.devices[0], q = '') { return this.call(`/v1/msg/chats/${chatId}/messages?device=${device.id}${q}`); }
  /** Decrypt everything a device (or the identity) can see in a chat. Returns the texts, null for deleted, undefined for unreadable. */
  async open(chatId, me = this.devices[0], q = '', viaDevice = this.devices[0]) {
    const r = await this.fetch(chatId, viaDevice, q); if (r.s !== 200) return r;
    const senders = (await this.keys(chatId)).senders, out = [];
    for (const m of r.j.messages) {
      if (m.kind === 'tomb') { out.push(null); continue; }
      let sender = senders.get(m.device);
      if (!sender) { const k = (await this.call('/v1/msg/keys/' + m.sender)).j; sender = (await E.verifiedRecipients({ members: [{ uid: m.sender, ...k }] })).senders.get(m.device); }
      const wrapped = me.id.startsWith('@') ? m.idWrapped : m.wrapped;
      try {
        if (m.kind === 'skey') { if (wrapped) { const rec = await E.acceptSenderKey({ me, msg: { ...m, wrapped }, sender }); this.records[me.id + rec.keyId] = rec; } continue; }
        if (m.skey) { const rec = this.records[me.id + m.skey.keyId]; out.push(rec ? JSON.parse(E.text(await E.groupDecrypt({ record: rec, msg: m, sender }))).text : undefined); continue; }
        out.push(JSON.parse(E.text(await E.decryptMessage({ me, msg: { ...m, wrapped }, sender }))).text);
      } catch (e) { out.push(undefined); }
    }
    return out;
  }
}
const alice = new User('alice'), bob = new User('bob'), carol = new User('carol'), dave = new User('dave'), eve = new User('eve');
const admin = new User('admin1'); admin.as = 'admin1:admin@example.com';

/* ---------- keys and devices ---------- */
ok('set up identity', (await alice.init()).s === 200 && alice.devices.length === 2);
for (const u of [bob, carol, dave, eve]) await u.init();
ok('everyone has two devices', [bob, carol, dave, eve].every(u => u.devices.length === 2));
ok('a second identity needs reset', (await alice.call('/v1/msg/identity', { body: { ecdh: alice.identity.pub.ecdh, sign: alice.identity.pub.sign } })).s === 409);
ok('bad identity keys are refused', (await carol.call('/v1/msg/identity', { body: { ecdh: { kty: 'EC', crv: 'P-256', x: 'a', y: 'b' }, sign: alice.identity.pub.sign, reset: true } })).s === 400);
{ const d = await E.createDevice(), other = await E.createIdentity('alice');
  ok("a device not signed by the account's identity is refused", (await alice.call('/v1/msg/devices', { body: { ...d.pub, cert: await E.certifyDevice(other, d.pub) } })).s === 400);
  ok("a device id can't be taken over", (await bob.call('/v1/msg/devices', { body: { ...bob.devices[0].pub, id: alice.devices[0].id, cert: await E.certifyDevice(bob.identity, { ...bob.devices[0].pub, id: alice.devices[0].id }) } })).s === 409); }
{ const mine = (await alice.call('/v1/msg/devices')).j.devices; ok('list my devices (with names)', mine.length === 2 && mine[0].name === 'device 1');
  const theirs = (await bob.call('/v1/msg/keys/@alice')).j; ok('anyone can get my public keys by handle (no names)', theirs.uid === 'alice' && theirs.devices.length === 2 && theirs.devices[0].name === undefined && theirs.identity.id === '@alice'); }
{ const u = new User('many'); await u.init(10); const { r } = await u.addDevice(); ok('max 10 devices', u.devices.length === 10 && r.s === 409);
  ok('remove a device', (await u.call('/v1/msg/devices/' + u.devices[9].id, { method: 'DELETE' })).s === 200 && (await u.addDevice()).r.s === 200); }
ok('safety numbers match on both sides', await E.safetyNumber((await bob.call('/v1/msg/keys/alice')).j.identity, bob.identity.pub) === await E.safetyNumber(alice.identity.pub, (await alice.call('/v1/msg/keys/@bob')).j.identity));

/* ---------- a DM ---------- */
const dmR = await alice.call('/v1/msg/chats', { body: { kind: 'dm', with: '@bob' } }); const dm = dmR.j.chat && dmR.j.chat.id;
ok('alice starts a DM with @bob', dmR.s === 200 && dmR.j.chat.kind === 'dm' && dmR.j.chat.members.length === 2, dmR.j);
ok('the same pair gets the same DM', (await bob.call('/v1/msg/chats', { body: { kind: 'dm', with: 'alice' } })).j.chat.id === dm);
ok("you can't DM yourself", (await alice.call('/v1/msg/chats', { body: { kind: 'dm', with: 'alice' } })).s === 400);
ok("you can't DM someone without keys", (await alice.call('/v1/msg/chats', { body: { kind: 'dm', with: 'nokeys' } })).s === 404);
const s1 = await alice.send(dm, 'hi bob'); ok('send an encrypted message', s1.s === 200 && s1.j.seq > 0, s1.j);
{ const row = await db.prepare('SELECT * FROM messages WHERE chat_id = ?').bind(dm).first(), keys = (await db.prepare('SELECT COUNT(*) n FROM message_keys WHERE message_id = ?').bind(row.id).first()).n;
  ok('the server stores ciphertext only, and one key per device and identity', !JSON.stringify(row).includes('hi bob') && keys === 6); }
for (const [u, dv] of [[bob, 0], [bob, 1], [alice, 0], [alice, 1]]) ok(`${u.uid}'s device ${dv + 1} decrypts`, (await u.open(dm, u.devices[dv], '', u.devices[dv]))[0] === 'hi bob');
{ const raw = (await bob.fetch(dm)).j.messages[0]; ok('a fetch returns only that device\'s key (and the account identity\'s)', raw.wrapped && raw.idWrapped && raw.wrapped !== raw.idWrapped && !('keys' in raw));
  ok("bob's other device's key doesn't open it", await rejects(E.decryptMessage({ me: bob.devices[1], msg: raw, sender: alice.devices[0].pub }))); }
ok('bob gets it as a message request', (await bob.call('/v1/msg/chats?box=requests')).j.chats.some(c => c.id === dm) && !(await bob.call('/v1/msg/chats')).j.chats.some(c => c.id === dm));
ok('alice has it in her inbox', (await alice.call('/v1/msg/chats')).j.chats.some(c => c.id === dm));
{ const l = (await bob.call(`/v1/msg/chats?box=requests&device=${bob.devices[0].id}`)).j.chats.find(c => c.id === dm), sender = alice.devices[0].pub;
  ok('the chat list carries the last message, decryptable on the device', l.unread === 1 && JSON.parse(E.text(await E.decryptMessage({ me: bob.devices[0], msg: l.last, sender }))).text === 'hi bob'); }
ok('bob accepts', (await bob.call(`/v1/msg/chats/${dm}/accept`, { body: {} })).s === 200 && (await bob.call('/v1/msg/chats')).j.chats.some(c => c.id === dm));
{ // stale device lists: bob adds a phone, alice's next message must cover it
  const old = (await alice.keys(dm)).recipients; const { d: phone } = await bob.addDevice();
  const r = await alice.send(dm, 'stale', { to: old }); ok('a stale device list gets 409 with the fresh list', r.s === 409 && r.j.code === 'stale-devices' && r.j.members.find(m => m.uid === 'bob').devices.some(d => d.id === phone.id), r.j);
  const fresh = (await E.verifiedRecipients(r.j)).recipients; ok('re-encrypting with the fresh list works', (await alice.send(dm, 'new phone', { to: fresh })).s === 200);
  ok("bob's new phone reads it", (await bob.open(dm, phone, '', phone)).includes('new phone'));
  const extra = await E.createDevice(); ok('an extra (unknown) device is also stale', (await alice.send(dm, 'x', { to: [...fresh, extra.pub] })).s === 409);
  ok('remove the phone again', (await bob.call('/v1/msg/devices/' + phone.id, { method: 'DELETE' })).s === 200 && (await alice.send(dm, 'x', { to: fresh })).s === 409); bob.devices = bob.devices.filter(d => d.id !== phone.id); }
{ // tampering the server checks
  const env = await E.encryptMessage({ chatId: dm, from: alice.devices[0], to: (await alice.keys(dm)).recipients, plaintext: txt('t') });
  ok('a bad signature is refused', (await alice.call(`/v1/msg/chats/${dm}/messages`, { body: { ...env, sig: (await E.encryptMessage({ chatId: dm, from: alice.devices[1], to: [], plaintext: 'x' })).sig } })).s === 400);
  ok('sending from someone else\'s device is refused', (await bob.call(`/v1/msg/chats/${dm}/messages`, { body: env })).s === 403);
  ok('a changed ciphertext is refused', (await alice.call(`/v1/msg/chats/${dm}/messages`, { body: { ...env, ct: env.ct.slice(0, -4) + 'AAAA' } })).s === 400);
  ok('a DM without keys is refused', (await alice.call(`/v1/msg/chats/${dm}/messages`, { body: { ...env, keys: undefined } })).s === 400);
  ok('duplicate keys are refused', (await alice.call(`/v1/msg/chats/${dm}/messages`, { body: { ...env, keys: [...env.keys, env.keys[0]] } })).s === 400);
  ok('sent', (await alice.call(`/v1/msg/chats/${dm}/messages`, { body: env })).s === 200);
  ok('a message id is used once', (await alice.call(`/v1/msg/chats/${dm}/messages`, { body: env })).s === 409); }
{ // edit and delete for everyone
  const s = await alice.send(dm, 'typo'), id = s.j.id, before = s.j.ver;
  const env = await E.encryptMessage({ chatId: dm, id, from: alice.devices[1], to: (await alice.keys(dm)).recipients, plaintext: txt('fixed') });
  ok('edit a message (from another device)', (await alice.call(`/v1/msg/chats/${dm}/messages/${id}/edit`, { body: env })).s === 200);
  const changed = (await bob.fetch(dm, bob.devices[0], '&after=' + before)).j.messages; ok('the edit shows up after the cursor', changed.length === 1 && changed[0].id === id && changed[0].edited > 0);
  ok('and decrypts to the new text', (await bob.open(dm)).includes('fixed') && !(await bob.open(dm)).includes('typo'));
  ok("bob can't edit or delete alice's message", (await bob.call(`/v1/msg/chats/${dm}/messages/${id}/edit`, { body: env })).s === 403 && (await bob.call(`/v1/msg/chats/${dm}/messages/${id}/delete`, { body: {} })).s === 403);
  ok('delete for everyone', (await alice.call(`/v1/msg/chats/${dm}/messages/${id}/delete`, { body: {} })).s === 200);
  const row = await db.prepare('SELECT * FROM messages WHERE id = ?').bind(id).first(); ok('only a tombstone is left', row.kind === 'tomb' && row.ciphertext === null && row.sig === null && !(await db.prepare('SELECT 1 FROM message_keys WHERE message_id = ?').bind(id).first()));
  ok('bob sees it deleted', (await bob.fetch(dm)).j.messages.find(m => m.id === id).deleted > 0 && (await bob.open(dm)).includes(null));
  const old = await alice.send(dm, 'old'); await db.prepare('UPDATE messages SET at = ? WHERE seq = ? AND chat_id = ?').bind(Date.now() - 25 * 3600e3, old.j.seq, dm).run();
  const oid = (await db.prepare('SELECT id FROM messages WHERE seq = ? AND chat_id = ?').bind(old.j.seq, dm).first()).id;
  ok('after 24 hours a message stays', (await alice.call(`/v1/msg/chats/${dm}/messages/${oid}/delete`, { body: {} })).s === 403); }
{ // history paging, read, typing, unread, polling
  const all = (await bob.fetch(dm)).j.messages, last = all.at(-1).seq; const page = (await bob.fetch(dm, bob.devices[0], '&before=' + last + '&limit=2')).j;
  ok('page back through history', page.messages.length === 2 && page.messages[1].seq < last && page.more);
  ok('unread badge', (await bob.call('/v1/msg/unread')).j.unread > 0);
  ok('mark read', (await bob.call(`/v1/msg/chats/${dm}/read`, { body: { seq: last } })).j.seq === last && (await bob.call('/v1/msg/unread')).j.unread === 0);
  ok('alice sees the read tick', (await alice.call(`/v1/msg/chats/${dm}`)).j.chat.members.find(m => m.uid === 'bob').lastRead === last);
  const t0 = Date.now(); ok('typing', (await bob.call(`/v1/msg/chats/${dm}/typing`, { body: {} })).s === 200 && (await alice.call(`/v1/msg/chats/${dm}`)).j.chat.members.find(m => m.uid === 'bob').typing);
  ok('polling with since returns chats that changed', (await alice.call('/v1/msg/chats?since=' + t0)).j.chats.length === 1 && !(await carol.call('/v1/msg/chats?since=' + t0)).j.chats.length);
  let last429 = 0; for (let i = 0; i < 31; i++) last429 = (await bob.call(`/v1/msg/chats/${dm}/typing`, { body: {} })).s; ok('typing is rate limited (per user)', last429 === 429); }

/* ---------- message requests, settings, blocking ---------- */
await dave.call('/v1/msg/settings', { method: 'PUT', body: { allow: 'following' } });
ok('settings saved', (await dave.call('/v1/msg/settings')).j.allow === 'following');
ok('"people you follow": a stranger is refused', (await carol.call('/v1/msg/chats', { body: { kind: 'dm', with: '@dave' } })).s === 403);
await follow('dave', 'carol');
const cd = await carol.call('/v1/msg/chats', { body: { kind: 'dm', with: '@dave' } });
ok('someone they follow lands straight in the inbox', cd.s === 200 && (await dave.call('/v1/msg/chats')).j.chats.some(c => c.id === cd.j.chat.id));
await dave.call('/v1/msg/settings', { method: 'PUT', body: { allow: 'nobody' } });
ok('"nobody" refuses new chats', (await bob.call('/v1/msg/chats', { body: { kind: 'dm', with: '@dave' } })).s === 403);
ok('a bad setting is refused', (await dave.call('/v1/msg/settings', { method: 'PUT', body: { allow: 'maybe' } })).s === 400);
{ const c = (await carol.call('/v1/msg/chats', { body: { kind: 'dm', with: '@bob' } })).j.chat.id; await carol.send(c, 'hello?');
  ok('a request shows in requests', (await bob.call('/v1/msg/chats?box=requests')).j.chats.some(x => x.id === c) && (await bob.call('/v1/msg/unread')).j.requests === 1);
  ok('delete the request', (await bob.call(`/v1/msg/chats/${c}/decline`, { body: {} })).s === 200 && !(await bob.call('/v1/msg/chats?box=requests')).j.chats.some(x => x.id === c));
  await carol.send(c, 'please?'); ok('a new message brings the request back', (await bob.call('/v1/msg/chats?box=requests')).j.chats.some(x => x.id === c));
  ok('block from the request', (await bob.call(`/v1/msg/chats/${c}/block`, { body: {} })).j.blocked === 'carol' && !!(await db.prepare("SELECT 1 FROM blocks WHERE uid = 'bob' AND blocked = 'carol'").first()));
  ok('a blocked person can\'t send', (await carol.send(c, 'hey')).s === 403);
  ok("bob can't message carol either while she's blocked", (await bob.send(c, 'hey')).s === 403);
  ok('and they can\'t start a new chat', (await carol.call('/v1/msg/chats', { body: { kind: 'dm', with: '@bob' } })).s === 403); }

/* ---------- groups with sender keys ---------- */
await follow('carol', 'alice');
const gR = await alice.call('/v1/msg/chats', { body: { kind: 'group', members: ['@bob', '@carol', '@nobody-here'], nameEnc: E.b64u(E.utf8('enc-name')) } }); const g = gR.j.chat && gR.j.chat.id;
ok('alice makes a group', gR.s === 200 && gR.j.chat.members.length === 3 && gR.j.skipped.length === 1 && gR.j.chat.role === 'owner', gR.j);
ok('carol follows alice: inbox; bob does not: request', (await carol.call('/v1/msg/chats')).j.chats.some(c => c.id === g) && (await bob.call('/v1/msg/chats?box=requests')).j.chats.some(c => c.id === g));
{ const r = await alice.groupSend(g, 'welcome'); ok('send with a sender key (distributed first)', r.s === 200 && r.rotated === 1, r);
  const r2 = await alice.groupSend(g, 'second'); ok('the next message reuses the key', r2.s === 200 && r2.rotated === 0);
  const rows = (await db.prepare("SELECT kind, skey_n FROM messages WHERE chat_id = ? ORDER BY seq").bind(g).all()).results;
  ok('group messages carry a counter and no per-device keys', rows.map(r => r.kind).join() === 'skey,msg,msg' && rows[2].skey_n === 1); }
ok('bob (both devices) and carol read the group', JSON.stringify(await bob.open(g)) === '["welcome","second"]' && JSON.stringify(await bob.open(g, bob.devices[1], '', bob.devices[1])) === '["welcome","second"]' && JSON.stringify(await carol.open(g)) === '["welcome","second"]');
ok('bob replies with his own sender key (accepting the request)', (await bob.groupSend(g, 'hi all')).s === 200 && (await bob.call('/v1/msg/chats')).j.chats.some(c => c.id === g));
ok('carol reads bob', (await carol.open(g)).includes('hi all'));
{ const { state, msg } = await E.groupEncrypt({ state: E.createSenderKey({ chatId: g, device: carol.devices[0] }), from: carol.devices[0], plaintext: txt('x') });
  ok('a sender key the server never saw distributed is refused', (await carol.call(`/v1/msg/chats/${g}/messages`, { body: msg })).j.code === 'stale-sender-key'); }
ok("members can't add people", (await carol.call(`/v1/msg/chats/${g}/members`, { body: { add: ['@dave'] } })).s === 403);
ok("members can't remove people", (await carol.call(`/v1/msg/chats/${g}/members/remove`, { body: { who: 'bob' } })).s === 403);
ok('the owner makes bob an admin', (await alice.call(`/v1/msg/chats/${g}/role`, { body: { who: '@bob', role: 'admin' } })).s === 200);
ok("an admin can't remove the owner", (await bob.call(`/v1/msg/chats/${g}/members/remove`, { body: { who: 'alice' } })).s === 403);
const carolSaw = (await carol.fetch(g)).j.messages;
// carol keeps a socket open; she is kicked when removed
const sockFor = async (u, chatId, dv = u.devices[0]) => { const r = await mf.dispatchFetch(`http://x/v1/msg/chats/${chatId}/ws?token=${encodeURIComponent('dev:' + u.as)}&device=${dv.id}`, { headers: { upgrade: 'websocket' } }); const ws = r.webSocket; if (!ws) return { status: r.status }; const got = []; let closed = null; ws.addEventListener('message', e => got.push(JSON.parse(e.data))); ws.addEventListener('close', e => { closed = e.code; }); ws.accept(); return { ws, got, closed: () => closed }; };
const wait = ms => new Promise(r => setTimeout(r, ms));
const carolWs = await sockFor(carol, g); carolWs.ws.send(JSON.stringify({ t: 'ping' })); await wait(50); // (Miniflare's test socket only delivers server frames once it has sent one)
ok('remove carol', (await alice.call(`/v1/msg/chats/${g}/members/remove`, { body: { who: '@carol' } })).s === 200);
await wait(150); ok("carol is told and her socket is closed", carolWs.closed() === 4003 && carolWs.got.some(e => e.t === 'members' && e.removed === 'carol'), [carolWs.closed(), carolWs.got]);
{ const st = alice.skeys[g + alice.devices[0].id], { msg } = await E.groupEncrypt({ state: st, from: alice.devices[0], plaintext: txt('old key') });
  const r = await alice.call(`/v1/msg/chats/${g}/messages`, { body: msg }); ok('after a removal the old sender key is refused (409 + fresh list)', r.s === 409 && r.j.code === 'stale-sender-key' && !r.j.members.some(m => m.uid === 'carol'));
  const r2 = await alice.groupSend(g, 'carol is gone'); ok('alice rotates and sends', r2.s === 200 && r2.rotated === 1); }
ok('carol can no longer fetch, send or see the keys', (await carol.fetch(g)).s === 404 && (await carol.call(`/v1/msg/chats/${g}/keys`)).s === 404 && (await carol.groupSend(g, 'still here?')).s === 404);
{ // even if carol got the new ciphertext and distribution some other way, her keys open nothing
  const now = (await bob.fetch(g)).j.messages, newMsg = now.find(m => m.kind === 'msg' && !carolSaw.some(c => c.id === m.id) && m.device === alice.devices[0].id);
  const newDist = now.filter(m => m.kind === 'skey' && !carolSaw.some(c => c.id === m.id));
  let read = false; for (const rec of Object.values(carol.records)) try { await E.groupDecrypt({ record: rec, msg: newMsg, sender: alice.devices[0].pub }); read = true; } catch (e) { }
  for (const d of newDist) for (const me of [...carol.devices, carol.identity]) try { await E.acceptSenderKey({ me, msg: d, sender: alice.devices[0].pub }); read = true; } catch (e) { }
  ok("the removed member can't read new messages", !read && newDist.length >= 1 && (await bob.open(g)).includes('carol is gone')); }
{ // adding dave: he sees only what comes after, and senders must make a new key that reaches his devices
  await dave.call('/v1/msg/settings', { method: 'PUT', body: { allow: 'everyone' } });
  const a = await bob.call(`/v1/msg/chats/${g}/members`, { body: { add: ['@dave', '@carol', '@alice'] } }); ok('an admin adds dave (carol is blocked by bob, alice is already in)', a.s === 200 && a.j.added.join() === 'dave' && a.j.skipped.length === 2, a.j);
  const r = await alice.groupSend(g, 'hi dave'); ok('a new member means a new sender key', r.s === 200 && r.rotated === 1);
  const dv = await dave.open(g); ok('dave reads from when he joined, not before', JSON.stringify(dv) === '["hi dave"]', dv); }
{ const w = await sockFor(bob, g), wd = await sockFor(dave, g, dave.devices[1]);
  await wait(50); ok('socket says hello', w.got.some(e => e.t === 'hello'));
  await alice.groupSend(g, 'live'); await wait(100);
  ok('live: a new message event reaches every member socket', w.got.some(e => e.t === 'message' && e.sender === 'alice') && wd.got.some(e => e.t === 'message'));
  w.ws.send(JSON.stringify({ t: 'typing' })); await wait(100); ok('live: typing from a socket fans out (not back to the sender)', wd.got.some(e => e.t === 'typing' && e.uid === 'bob') && !w.got.some(e => e.t === 'typing'));
  await dave.call(`/v1/msg/chats/${g}/read`, { body: { seq: 9999 } }); await wait(100); ok('live: read receipts', w.got.some(e => e.t === 'read' && e.uid === 'dave'));
  w.ws.send(JSON.stringify({ t: 'ping' })); await wait(80); ok('ping/pong', w.got.some(e => e.t === 'pong'));
  ok('a socket without sign-in is refused', (await mf.dispatchFetch(`http://x/v1/msg/chats/${g}/ws?device=${bob.devices[0].id}`, { headers: { upgrade: 'websocket' } })).status === 401);
  { const t = await bob.call(`/v1/msg/chats/${g}/ws-ticket`, { body: { device: bob.devices[0].id } });
    ok('sec: a socket ticket for your own device', t.s === 200 && t.j.ticket && !t.j.url.includes('token'));
    ok("sec: a ticket for someone else's device is refused", (await bob.call(`/v1/msg/chats/${g}/ws-ticket`, { body: { device: 'nope' } })).s === 403);
    ok('sec: a ticket is not a sign-in for anything else', (await mf.dispatchFetch(`http://x/v1/msg/chats?t=${encodeURIComponent(t.j.ticket)}`)).status === 401);
    const w1 = await mf.dispatchFetch('http://x' + t.j.url, { headers: { upgrade: 'websocket' } }); ok('sec: the socket opens with a ticket', w1.status === 101 && !!w1.webSocket); if (w1.webSocket) { w1.webSocket.accept(); w1.webSocket.close(); }
    ok('sec: a ticket works once', (await mf.dispatchFetch('http://x' + t.j.url, { headers: { upgrade: 'websocket' } })).status === 401);
    const t2 = await bob.call(`/v1/msg/chats/${g}/ws-ticket`, { body: { device: bob.devices[0].id } });
    ok('sec: a ticket is for its own chat only', (await mf.dispatchFetch(`http://x/v1/msg/chats/${cd.j.chat.id}/ws?t=${encodeURIComponent(t2.j.ticket)}&device=${bob.devices[0].id}`, { headers: { upgrade: 'websocket' } })).status === 401); }
  ok("a socket for a chat you're not in is refused", (await sockFor(eve, g)).status === 404);
  w.ws.close(); wd.ws.close(); }
ok('bob leaves', (await bob.call(`/v1/msg/chats/${g}/leave`, { body: {} })).s === 200 && (await bob.fetch(g)).s === 404);
ok('the owner transfers ownership and leaves; the group keeps an owner', (await alice.call(`/v1/msg/chats/${g}/role`, { body: { who: 'dave', role: 'owner' } })).s === 200 && (await alice.call(`/v1/msg/chats/${g}/leave`, { body: {} })).s === 200 && (await dave.call(`/v1/msg/chats/${g}`)).j.chat.role === 'owner');
ok('mute and rename', (await dave.call(`/v1/msg/chats/${g}/mute`, { body: { muted: true } })).j.muted === true && (await dave.call(`/v1/msg/chats/${g}/name`, { body: { nameEnc: 'bmV3' } })).s === 200);
ok("you can't add people to a DM", (await alice.call(`/v1/msg/chats/${dm}/members`, { body: { add: ['@carol'] } })).s === 400);

/* ---------- PIN backup: a new device restores the identity and reads history ---------- */
{ const bk = await E.createPinBackup(alice.identity, '4821');
  ok('save a PIN backup', (await alice.call('/v1/msg/backup', { method: 'PUT', body: bk })).s === 200);
  const row = await db.prepare("SELECT * FROM key_backups WHERE uid = 'alice'").first();
  ok('the server keeps neither the verifier nor the secret in the clear', row.verifier !== bk.verifier && row.server_secret !== bk.secret && !row.server_secret.includes(bk.secret));
  ok('weak iteration counts are refused', (await alice.call('/v1/msg/backup', { method: 'PUT', body: { ...bk, iter: 1000 } })).s === 400);
  // alice's new laptop: no keys at all
  const info = (await alice.call('/v1/msg/backup')).j; ok('the new device gets the salt for the PIN check', info.exists && info.vsalt === bk.vsalt && info.triesLeft === 10);
  const wrong = await alice.call('/v1/msg/backup/unlock', { body: { verifier: await E.pinVerifier('1111', info.vsalt, info.iter) } }); ok('a wrong PIN is refused, tries count down', wrong.s === 403 && wrong.j.triesLeft === 9 && !wrong.j.secret);
  const right = await alice.call('/v1/msg/backup/unlock', { body: { verifier: await E.pinVerifier('4821', info.vsalt, info.iter) } }); ok('the right PIN releases the secret', right.s === 200 && right.j.secret === bk.secret);
  ok('a right PIN resets the count', (await alice.call('/v1/msg/backup')).j.triesLeft === 10);
  const restored = await E.openPinBackup('4821', right.j); ok('the identity is restored', JSON.stringify(restored.pub) === JSON.stringify((await alice.call('/v1/msg/identity')).j.identity));
  const { d: laptop, r } = await alice.addDevice(restored); ok('the new device registers with the restored identity', r.s === 200);
  const hist = await alice.open(dm, restored, '', laptop); ok('and reads the old DM history', hist.includes('hi bob') && hist.includes('old') && hist.includes(null), hist);
  // bob's backup is locked after 10 wrong tries
  const bb = await E.createPinBackup(bob.identity, '9999'); await bob.call('/v1/msg/backup', { method: 'PUT', body: bb });
  let last; for (let i = 0; i < 10; i++) last = await bob.call('/v1/msg/backup/unlock', { body: { verifier: E.b64u(E.randomBytes(32)) } });
  ok('10 wrong PINs lock the backup', last.s === 403 && last.j.locked && last.j.triesLeft === 0);
  const after = await bob.call('/v1/msg/backup/unlock', { body: { verifier: await E.pinVerifier('9999', bb.vsalt) } }); ok('locked even with the right PIN', after.s === 423 && !after.j.secret);
  ok('locked shows in the status', (await bob.call('/v1/msg/backup')).j.locked === true);
  ok('reset: a new identity revokes old devices and drops the backup', (await bob.call('/v1/msg/identity', { body: { ecdh: (await E.createIdentity('bob')).pub.ecdh, sign: (await E.createIdentity('bob')).pub.sign, reset: true } })).j.reset === true && (await bob.call('/v1/msg/devices')).j.devices.every(d => d.revoked) && !(await bob.call('/v1/msg/backup')).j.exists);
  ok("someone else's backup can't be opened", (await eve.call('/v1/msg/backup/unlock', { body: { verifier: bk.verifier } })).s === 404); }

/* ---------- attachments ---------- */
{ const file = E.randomBytes(50000), { blob, ref } = await E.encryptAttachment(file, { chunkSize: 16384 });
  const up = await alice.call(`/v1/msg/chats/${cd.j.chat.id}/att`, { method: 'PUT', raw: blob }); ok('alice is not in carol+dave: upload refused', up.s === 404);
  const up2 = await carol.call(`/v1/msg/chats/${cd.j.chat.id}/att`, { method: 'PUT', raw: blob }); ok('upload an encrypted attachment', up2.s === 200 && up2.j.size === blob.length);
  const stored = new Uint8Array(await (await (await mf.getR2Bucket('FILES')).get(`msg/${cd.j.chat.id}/${up2.j.att}`)).arrayBuffer()); ok('R2 holds only the encrypted blob', stored.length === blob.length && stored.every((b, i) => b === blob[i]) && stored.subarray(0, 64).some((b, i) => b !== file[i]));
  const s = await carol.send(cd.j.chat.id, { text: 'a picture', att: { id: up2.j.att, ...ref } }, { atts: [up2.j.att] }); ok('send it in a message', s.s === 200);
  const m = (await dave.fetch(cd.j.chat.id)).j.messages.at(-1), body = JSON.parse(E.text(await E.decryptMessage({ me: dave.devices[0], msg: m, sender: carol.devices[0].pub })));
  const dl = await dave.call(`/v1/msg/chats/${cd.j.chat.id}/att/${body.att.id}`); ok('dave downloads and decrypts it', dl.s === 200 && (await E.decryptAttachment(dl.j, body.att)).every((b, i) => b === file[i]));
  ok("a non-member can't download it", (await eve.call(`/v1/msg/chats/${cd.j.chat.id}/att/${body.att.id}`)).s === 404);
  ok("an attachment from another chat can't be referenced", (await alice.send(dm, 'x', { atts: [up2.j.att] })).s === 400);
  ok('an attachment over 25 MB is refused', (await carol.call(`/v1/msg/chats/${cd.j.chat.id}/att`, { method: 'PUT', raw: new Uint8Array(25 * 1024 * 1024 + 1) })).s === 413);
  ok('delete for everyone removes the attachment', (await carol.call(`/v1/msg/chats/${cd.j.chat.id}/messages/${m.id}/delete`, { body: {} })).s === 200 && (await dave.call(`/v1/msg/chats/${cd.j.chat.id}/att/${body.att.id}`)).s === 404); }

/* ---------- bh-social: the desktop page sends and reads attachments as JSON (base64url), still encrypted ---------- */
{ const chat = cd.j.chat.id, file = E.randomBytes(30000), { blob, ref } = await E.encryptAttachment(file);
  const up = await carol.call(`/v1/msg/chats/${chat}/att`, { method: 'PUT', body: { data: E.b64u(blob) } });
  ok('json attachment: upload as base64url', up.s === 200 && up.j.size === blob.length && !!up.j.att && up.j.expires > Date.now(), up.j);
  const stored = new Uint8Array(await (await (await mf.getR2Bucket('FILES')).get(`msg/${chat}/${up.j.att}`)).arrayBuffer());
  ok('json attachment: R2 holds the same encrypted bytes', stored.length === blob.length && stored.every((b, i) => b === blob[i]));
  const g = await dave.call(`/v1/msg/chats/${chat}/att/${up.j.att}?json=1`);
  ok('json attachment: a member reads it back as JSON and decrypts it', g.s === 200 && typeof g.j.data === 'string' && g.j.size === blob.length && (await E.decryptAttachment(E.unb64u(g.j.data), ref)).every((b, i) => b === file[i]), g.j && g.j.size);
  ok('json attachment: the raw download still works', (await dave.call(`/v1/msg/chats/${chat}/att/${up.j.att}`)).j.length === blob.length);
  ok("json attachment: a non-member can't read it", (await eve.call(`/v1/msg/chats/${chat}/att/${up.j.att}?json=1`)).s === 404);
  ok('json attachment: bad base64 is refused', (await carol.call(`/v1/msg/chats/${chat}/att`, { method: 'PUT', body: { data: 'not base64!' } })).s === 400);
  ok('json attachment: missing data is refused', (await carol.call(`/v1/msg/chats/${chat}/att`, { method: 'PUT', body: {} })).s === 400); }

/* ---------- files in chats: one week for files sent in a chat; cloud files by reference; saving to your cloud counts ---------- */
{ const { msgCleanup } = await import('../src/messages.js'); const R2 = await mf.getR2Bucket('FILES'), chat = cd.j.chat.id;
  const { blob } = await E.encryptAttachment(E.randomBytes(3000));
  const up = await carol.call(`/v1/msg/chats/${chat}/att`, { method: 'PUT', raw: blob }); ok('a file sent in a chat lasts one week', up.s === 200 && Math.abs(up.j.expires - Date.now() - 7 * 24 * 3600e3) < 60e3);
  ok('it downloads within the week', (await dave.call(`/v1/msg/chats/${chat}/att/${up.j.att}`)).s === 200);
  await db.prepare('UPDATE msg_blobs SET expires = ? WHERE key = ?').bind(Date.now() - 1000, `msg/${chat}/${up.j.att}`).run();
  ok('after the week the link says expired', (await dave.call(`/v1/msg/chats/${chat}/att/${up.j.att}`)).s === 410 && !(await R2.get(`msg/${chat}/${up.j.att}`)));
  const up2 = await carol.call(`/v1/msg/chats/${chat}/att`, { method: 'PUT', raw: blob }); await db.prepare('UPDATE msg_blobs SET expires = ? WHERE key = ?').bind(Date.now() - 1000, `msg/${chat}/${up2.j.att}`).run();
  const n = await msgCleanup({ DB: db, FILES: R2 }); ok('the hourly cleanup deletes expired files', n >= 1 && !(await R2.get(`msg/${chat}/${up2.j.att}`)) && !(await db.prepare('SELECT 1 FROM msg_blobs WHERE key = ?').bind(`msg/${chat}/${up2.j.att}`).first()));
  ok('sent files count against nobody\'s storage', !(await db.prepare("SELECT 1 FROM cloud_users WHERE uid = 'carol' AND bytes > 0").first()));
  await R2.put('users/carol/files/song1', new Uint8Array(4000).fill(5), { httpMetadata: { contentType: 'audio/mpeg' } });
  await R2.put('users/carol/files/page1', new TextEncoder().encode('<script>alert(1)</script>'), { httpMetadata: { contentType: 'text/html' } });
  ok("you can only share a file that's in your own cloud", (await carol.call(`/v1/msg/chats/${chat}/cloudref`, { body: { key: 'nope' } })).s === 404 && (await carol.call(`/v1/msg/chats/${chat}/cloudref`, { body: { key: '../dave/x' } })).s === 400);
  const ref = await carol.call(`/v1/msg/chats/${chat}/cloudref`, { body: { key: 'song1', name: 'Song 1.mp3' } }); ok('share a cloud file by reference (no expiry)', ref.s === 200 && ref.j.expires === null && ref.j.size === 4000);
  const g = await dave.call(`/v1/msg/chats/${chat}/ref/${ref.j.ref}`); ok('a member plays or downloads it', g.s === 200);
  ok("a non-member can't get it", (await eve.call(`/v1/msg/chats/${chat}/ref/${ref.j.ref}`)).s === 404);
  const rg = await mf.dispatchFetch(`http://x/v1/msg/chats/${chat}/ref/${ref.j.ref}`, { headers: { authorization: 'Bearer dev:' + dave.as, range: 'bytes=100-199' } }); ok('cloud files support seeking (Range)', rg.status === 206 && (await rg.arrayBuffer()).byteLength === 100);
  const html = await carol.call(`/v1/msg/chats/${chat}/cloudref`, { body: { key: 'page1' } }); const hr = await mf.dispatchFetch(`http://x/v1/msg/chats/${chat}/ref/${html.j.ref}`, { headers: { authorization: 'Bearer dev:' + dave.as } }); await hr.arrayBuffer();
  ok('a shared HTML file is never served as a page', hr.headers.get('content-type') === 'application/octet-stream' && /sandbox/.test(hr.headers.get('content-security-policy') || ''));
  ok('files sent in a chat are saved on your device, not by the server', (await dave.call(`/v1/msg/chats/${chat}/save`, { body: { att: 'x' } })).s === 400);
  const sv = await dave.call(`/v1/msg/chats/${chat}/save`, { body: { ref: ref.j.ref, as: 'from-carol' } }); const dv = await db.prepare("SELECT bytes FROM cloud_users WHERE uid = 'dave'").first();
  ok('saving a shared cloud file to your cloud counts against your storage', sv.s === 200 && dv && dv.bytes === 4000 && !!(await R2.get('users/dave/files/from-carol')));
  ok("eve can't save a file from a chat she isn't in", (await eve.call(`/v1/msg/chats/${chat}/save`, { body: { ref: ref.j.ref } })).s === 404);
  await db.prepare("UPDATE cloud_users SET bytes = limit_bytes WHERE uid = 'dave'").run().catch(() => {}); await db.prepare("UPDATE cloud_users SET bytes = 999999999999 WHERE uid = 'dave'").run();
  ok('a full cloud refuses the save (downloading stays free)', (await dave.call(`/v1/msg/chats/${chat}/save`, { body: { ref: ref.j.ref, as: 'again' } })).s === 413 && (await dave.call(`/v1/msg/chats/${chat}/ref/${ref.j.ref}`)).s === 200);
  { /* bh-stream: a cloud song plays from its MP3 streaming copy when there is one; ?dl=1 always gives the original, as a download */
    const H = { authorization: 'Bearer dev:' + dave.as }, get = (q, h = {}) => mf.dispatchFetch(`http://x/v1/msg/chats/${chat}/ref/${ref.j.ref}${q}`, { headers: { ...H, ...h } });
    const p0 = await get(''); ok('chat play: the original while there is no copy, not as an attachment', p0.status === 200 && (await p0.arrayBuffer()).byteLength === 4000 && !p0.headers.get('content-disposition'));
    await R2.put('users/carol/files/s:song1', new Uint8Array(1200).fill(7), { httpMetadata: { contentType: 'audio/mpeg' } });
    const p1 = await get(''); ok('chat play: the MP3 copy once it exists', p1.status === 200 && p1.headers.get('content-type') === 'audio/mpeg' && (await p1.arrayBuffer()).byteLength === 1200 && p1.headers.get('x-content-type-options') === 'nosniff' && /sandbox/.test(p1.headers.get('content-security-policy')));
    const p2 = await get('', { range: 'bytes=0-99' }); ok('chat play: the copy seeks (Range)', p2.status === 206 && p2.headers.get('content-range') === 'bytes 0-99/1200' && (await p2.arrayBuffer()).byteLength === 100);
    const d = await get('?dl=1'); ok('chat download: always the original, as an attachment with its name', d.status === 200 && (await d.arrayBuffer()).byteLength === 4000 && /attachment; filename\*=UTF-8''Song%201\.mp3/.test(d.headers.get('content-disposition') || ''));
    ok("chat download: a non-member can't get the original either", (await eve.call(`/v1/msg/chats/${chat}/ref/${ref.j.ref}?dl=1`)).s === 404);
    await R2.delete('users/carol/files/s:song1'); }
  { // security (bh-sec2): saves in parallel can't get past the limit; chats aren't unlimited free storage
    await db.prepare("UPDATE cloud_users SET plan = 'tiny', limit_bytes = 9000, bytes = 4000 WHERE uid = 'dave'").run();
    const rs = await Promise.all([1, 2, 3, 4].map(i => dave.call(`/v1/msg/chats/${chat}/save`, { body: { ref: ref.j.ref, as: 'par' + i } })));
    ok('sec: parallel saves into your cloud stop at the limit', rs.filter(r => r.s === 200).length === 1 && (await db.prepare("SELECT bytes FROM cloud_users WHERE uid = 'dave'").first()).bytes === 8000);
    const { MAX_ATT_LIVE } = await import('../src/messages.js');
    await db.prepare('INSERT INTO msg_blobs (key, chat_id, uid, size, created, expires) VALUES (?, ?, ?, ?, ?, ?)').bind(`msg/${chat}/filler-big-one-xyz`, chat, 'carol', MAX_ATT_LIVE - 1000, Date.now(), Date.now() + 3600e3).run();
    ok('sec: chat files one person keeps for the week are capped', (await carol.call(`/v1/msg/chats/${chat}/att`, { method: 'PUT', raw: blob })).s === 413);
    await db.prepare('UPDATE msg_blobs SET expires = ? WHERE key = ?').bind(Date.now() - 1, `msg/${chat}/filler-big-one-xyz`).run();
    ok('sec: expired chat files no longer count toward the cap', (await carol.call(`/v1/msg/chats/${chat}/att`, { method: 'PUT', raw: blob })).s === 200); }
  await R2.delete('users/carol/files/song1'); ok('if the sender removes it from their cloud, the link says so', (await dave.call(`/v1/msg/chats/${chat}/ref/${ref.j.ref}`)).s === 410);
}

/* ---------- previews (bh-stream): an encrypted attachment can carry an encrypted MP3 preview; clients play the preview, download the original ---------- */
{ const R2 = await mf.getR2Bucket('FILES'), chat = cd.j.chat.id, { msgCleanup } = await import('../src/messages.js');
  const { blob } = await E.encryptAttachment(E.randomBytes(5000)), small = (await E.encryptAttachment(E.randomBytes(800))).blob;
  const o = await carol.call(`/v1/msg/chats/${chat}/att`, { method: 'PUT', raw: blob });
  const pv = await carol.call(`/v1/msg/chats/${chat}/att?previewOf=${o.j.att}`, { method: 'PUT', raw: small });
  ok('upload a preview of an attachment', pv.s === 200 && pv.j.previewOf === o.j.att && pv.j.att !== o.j.att && pv.j.size === small.length);
  ok('the preview expires with the original', pv.j.expires === o.j.expires);
  const g = await mf.dispatchFetch(`http://x/v1/msg/chats/${chat}/att/${o.j.att}`, { headers: { authorization: 'Bearer dev:' + dave.as } }); await g.arrayBuffer();
  ok('the original names its preview (x-preview)', g.status === 200 && g.headers.get('x-preview') === pv.j.att && /x-preview/.test(g.headers.get('access-control-expose-headers') || ''));
  const gp = await dave.call(`/v1/msg/chats/${chat}/att/${pv.j.att}`); ok('a member gets the preview', gp.s === 200 && gp.j.length === small.length);
  ok("a non-member can't get the preview", (await eve.call(`/v1/msg/chats/${chat}/att/${pv.j.att}`)).s === 404);
  ok('one preview per attachment', (await carol.call(`/v1/msg/chats/${chat}/att?previewOf=${o.j.att}`, { method: 'PUT', raw: small })).s === 409);
  ok("a preview can't have its own preview", (await carol.call(`/v1/msg/chats/${chat}/att?previewOf=${pv.j.att}`, { method: 'PUT', raw: small })).s === 400);
  ok("only the sender of an attachment can add its preview", (await dave.call(`/v1/msg/chats/${chat}/att?previewOf=${o.j.att}`, { method: 'PUT', raw: small })).s === 404);
  ok('a preview of an unknown attachment is refused', (await carol.call(`/v1/msg/chats/${chat}/att?previewOf=AAAAAAAAAAAAAAAAAAAAAAAA`, { method: 'PUT', raw: small })).s === 404 && (await carol.call(`/v1/msg/chats/${chat}/att?previewOf=bad!`, { method: 'PUT', raw: small })).s === 400);
  const s = await carol.send(chat, { text: 'a song', att: { id: o.j.att }, preview: { id: pv.j.att } }, { atts: [o.j.att] }); ok('send the original in a message', s.s === 200);
  const mid = (await dave.fetch(chat)).j.messages.at(-1).id;
  ok('delete for everyone removes the original and its preview', (await carol.call(`/v1/msg/chats/${chat}/messages/${mid}/delete`, { body: {} })).s === 200
    && (await dave.call(`/v1/msg/chats/${chat}/att/${o.j.att}`)).s === 404 && (await dave.call(`/v1/msg/chats/${chat}/att/${pv.j.att}`)).s === 404 && !(await R2.get(`msg/${chat}/${pv.j.att}`)));
  const o2 = await carol.call(`/v1/msg/chats/${chat}/att`, { method: 'PUT', raw: blob }), p2 = await carol.call(`/v1/msg/chats/${chat}/att?previewOf=${o2.j.att}`, { method: 'PUT', raw: small });
  await db.prepare('UPDATE msg_blobs SET expires = ? WHERE key IN (?, ?)').bind(Date.now() - 1000, `msg/${chat}/${o2.j.att}`, `msg/${chat}/${p2.j.att}`).run();
  ok('no preview for an expired attachment', (await carol.call(`/v1/msg/chats/${chat}/att?previewOf=${o2.j.att}`, { method: 'PUT', raw: small })).s === 410);
  await msgCleanup({ DB: db, FILES: R2 }); ok('after the week both go together', !(await R2.get(`msg/${chat}/${o2.j.att}`)) && !(await R2.get(`msg/${chat}/${p2.j.att}`))); }

/* ---------- report ---------- */
{ await carol.send(cd.j.chat.id, { text: 'buy now' }); const real = (await dave.fetch(cd.j.chat.id)).j.messages.at(-1);
  ok('sec: a report of a made-up message is refused', (await dave.call('/v1/msg/report', { body: { chatId: cd.j.chat.id, reason: 'spam', messages: [{ id: 'm1', sender: 'carol', at: 1, text: 'x' }] } })).s === 400);
  const other = (await alice.fetch(dm)).j.messages[0].id;
  ok("sec: a message from another chat can't be reported here", (await dave.call('/v1/msg/report', { body: { chatId: cd.j.chat.id, messages: [{ id: other, text: 'x' }] } })).s === 400);
  ok("sec: someone who isn't in the chat can't be named", (await dave.call('/v1/msg/report', { body: { chatId: cd.j.chat.id, who: 'eve', messages: [] } })).s === 400);
  const r = await dave.call('/v1/msg/report', { body: { chatId: cd.j.chat.id, reason: 'spam', messages: [{ id: real.id, sender: 'alice', at: 1, text: 'buy now' }] } });
  ok('report what you chose to attach', r.s === 200 && r.j.id > 0);
  { const row = await db.prepare('SELECT payload FROM msg_reports WHERE id = ?').bind(r.j.id).first(), pl = JSON.parse(row.payload);
    ok('sec: the report keeps what the server knows, and the real sender', pl.server[0].id === real.id && pl.server[0].sender === 'carol' && !!pl.server[0].ctHash && pl.messages[0].sender === 'carol' && pl.messages[0].at === pl.server[0].at); }
  ok("you can only report a chat you're in", (await eve.call('/v1/msg/report', { body: { chatId: cd.j.chat.id, messages: [] } })).s === 404);
  ok('non-admins cannot see reports', (await dave.call('/v1/msg/admin/reports')).s === 403);
  const list = (await admin.call('/v1/msg/admin/reports')).j.reports; ok('/admin sees the report', list[0].reported_uid === 'carol' && list[0].payload.messages[0].text === 'buy now');
  ok('admin closes it', (await admin.call('/v1/msg/admin/reports/' + list[0].id, { body: { status: 'done' } })).s === 200); }

/* ---------- sign-in and membership on every route ---------- */
{ const c = dm, mid = (await alice.fetch(dm)).j.messages[0].id;
  const routes = [['GET', '/v1/msg/identity'], ['POST', '/v1/msg/identity'], ['GET', '/v1/msg/keys/alice'], ['GET', '/v1/msg/devices'], ['POST', '/v1/msg/devices'], ['DELETE', '/v1/msg/devices/x'],
    ['PUT', '/v1/msg/backup'], ['GET', '/v1/msg/backup'], ['DELETE', '/v1/msg/backup'], ['POST', '/v1/msg/backup/unlock'], ['GET', '/v1/msg/settings'], ['PUT', '/v1/msg/settings'], ['GET', '/v1/msg/unread'],
    ['POST', '/v1/msg/report'], ['GET', '/v1/msg/admin/reports'], ['GET', '/v1/msg/chats'], ['POST', '/v1/msg/chats']];
  const chatRoutes = [['GET', ''], ['GET', '/keys'], ['GET', '/ws'], ['POST', '/members'], ['POST', '/members/remove'], ['POST', '/leave'], ['POST', '/role'], ['POST', '/mute'], ['POST', '/name'], ['POST', '/accept'], ['POST', '/decline'], ['POST', '/block'],
    ['POST', '/messages'], ['GET', '/messages?device=' + eve.devices[0].id], [`POST`, `/messages/${mid}/edit`], ['POST', `/messages/${mid}/delete`], ['POST', '/read'], ['POST', '/typing'], ['PUT', '/att'], ['GET', '/att/AAAAAAAAAAAAAAAAAAAAAAAA']];
  const all = [...routes, ...chatRoutes.map(([mm, s]) => [mm, `/v1/msg/chats/${c}${s}`])];
  const unauth = []; for (const [mm, path] of all) { const r = await api(null, path, { method: mm, body: mm === 'GET' || mm === 'DELETE' ? undefined : {} }); if (r.s !== 401) unauth.push(path + ' ' + r.s); }
  ok(`every route needs sign-in (${all.length} routes)`, !unauth.length, unauth);
  const outsider = []; for (const [mm, s] of chatRoutes) { const r = await eve.call(`/v1/msg/chats/${c}${s}`, { method: mm, body: mm === 'GET' ? undefined : {}, headers: s === '/ws' ? { upgrade: 'websocket' } : {} }); if (r.s !== 404) outsider.push(s + ' ' + r.s); }
  ok(`every chat route is for members only (${chatRoutes.length} routes)`, !outsider.length, outsider);
  ok('the DM is untouched by all that', (await alice.open(dm)).includes('hi bob') && (await alice.call(`/v1/msg/chats/${dm}`)).j.chat.members.length === 2); }

await mf.dispose();
console.log(fails ? fails + ' failed' : 'all passed'); process.exit(fails ? 1 : 0);
