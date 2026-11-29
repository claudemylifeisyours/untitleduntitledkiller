// Telegram-style chats (bh-social-tg, migration 026), end to end: the worker in Miniflare (D1, R2, the ChatRoom Durable Object) and
// simulated people whose devices use the real crypto library (shared/e2e.js). Replies, forwards, reactions, edit and delete (for me,
// for everyone), pins, voice and any file, Saved Messages, folders, pinned and archived chats, channels (public and private), group
// admins, invite links, bans, photos, polls, disappearing messages; and that the server never holds plaintext for any of it.
// Run: node test/chats2.mjs
import { Miniflare } from 'miniflare';
import { readFileSync } from 'node:fs';
import * as E from '../../../shared/e2e.js';
import { expireMessages, msgCleanup, MAX_MEMBERS } from '../src/messages.js';

const { privateKey } = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
const TOKEN_KEY = JSON.stringify(await crypto.subtle.exportKey('jwk', privateKey));
const mf = new Miniflare({ modules: true, modulesRoot: new URL('../../..', import.meta.url).pathname, modulesRules: [{ type: 'ESModule', include: ['**/*.js'] }], scriptPath: new URL('../src/index.js', import.meta.url).pathname, compatibilityDate: '2025-06-01',
  d1Databases: ['DB'], r2Buckets: ['FILES'], durableObjects: { CHATS: 'ChatRoom' }, bindings: { TOKEN_KEY, DEV_AUTH: '1', FIREBASE_PROJECT: 'compass-b7b11', ADMIN_EMAILS: 'admin@example.com' } });
const db = await mf.getD1Database('DB'), R2 = await mf.getR2Bucket('FILES');
for (const st of readFileSync(new URL('../schema.sql', import.meta.url), 'utf8').replace(/--.*$/gm, '').split(';').map(s => s.trim()).filter(Boolean)) await db.prepare(st).run();
const PEOPLE = ['alice', 'bob', 'carol', 'dave', 'eve', 'frank', 'gina'];
for (const u of PEOPLE) await db.prepare('INSERT INTO profiles (uid, handle, joined, updated) VALUES (?, ?, 0, 0)').bind(u, u).run();
const follow = (a, b) => db.prepare("INSERT OR REPLACE INTO follows (follower, followee, at, state) VALUES (?, ?, 0, 'ok')").bind(a, b).run();

let fails = 0, n = 0; const ok = (name, v, extra) => { n++; console.log((v ? 'PASS ' : 'FAIL ') + name); if (!v) { fails++; if (extra !== undefined) console.log('   ', JSON.stringify(extra).slice(0, 700)); } };
const api = async (as, path, { method, body, raw, headers = {} } = {}) => {
  const r = await mf.dispatchFetch('http://x' + path, { method: method || (body !== undefined || raw !== undefined ? 'POST' : 'GET'), headers: { ...(as ? { authorization: 'Bearer dev:' + as } : {}), ...(raw === undefined ? { 'content-type': 'application/json' } : {}), ...headers }, body: raw !== undefined ? raw : body !== undefined ? JSON.stringify(body) : undefined });
  const ct = r.headers.get('content-type') || '';
  return { s: r.status, j: ct.includes('json') ? await r.json() : new Uint8Array(await r.arrayBuffer()) };
};
const SECRETS = []; /* every word sent in an end-to-end encrypted chat: none may ever be found on the server */
const secret = s => { SECRETS.push(s); return s; };

class User {
  constructor(uid) { this.uid = uid; this.as = `${uid}:${uid}@example.com`; this.devices = []; }
  call(path, opt) { return api(this.as, path, opt); }
  async init(n = 2) {
    this.identity = await E.createIdentity(this.uid);
    await this.call('/v1/msg/identity', { body: { ecdh: this.identity.pub.ecdh, sign: this.identity.pub.sign } });
    for (let i = 0; i < n; i++) { const d = await E.createDevice(), cert = await E.certifyDevice(this.identity, d.pub); if ((await this.call('/v1/msg/devices', { body: { ...d.pub, cert } })).s === 200) this.devices.push(d); }
  }
  async keys(chatId) { return E.verifiedRecipients((await this.call(`/v1/msg/chats/${chatId}/keys`)).j); }
  /** Send any payload (an object, JSON-encoded inside the encryption). Public channels: signed, not encrypted. */
  async post(chatId, payload, { kind = 'msg', atts, device = this.devices[0], plain } = {}) {
    const pt = JSON.stringify(payload);
    const env = plain ? await E.signPlain({ chatId, kind, from: device, plaintext: pt }) : await E.encryptMessage({ chatId, kind, from: device, to: (await this.keys(chatId)).recipients, plaintext: pt });
    const r = await this.call(`/v1/msg/chats/${chatId}/messages`, { body: { ...env, atts } }); r.id = env.id; return r;
  }
  async edit(chatId, id, payload, { plain, device = this.devices[0] } = {}) {
    const pt = JSON.stringify(payload);
    const env = plain ? await E.signPlain({ chatId, id, from: device, plaintext: pt }) : await E.encryptMessage({ chatId, id, from: device, to: (await this.keys(chatId)).recipients, plaintext: pt });
    return this.call(`/v1/msg/chats/${chatId}/messages/${id}/edit`, { body: env });
  }
  fetch(chatId, q = '', device = this.devices[0]) { return this.call(`/v1/msg/chats/${chatId}/messages?device=${device.id}${q}`); }
  /** Everything this device can read in a chat: [{ id, kind, sender, body (parsed), deleted, edited, views, expires }]. */
  async read(chatId, q = '', device = this.devices[0]) {
    const r = await this.fetch(chatId, q, device); if (r.s !== 200) return r;
    const out = []; out.hidden = r.j.hidden;
    for (const m of r.j.messages) {
      if (m.kind === 'tomb') { out.push({ id: m.id, deleted: true }); continue; }
      let sender = (await this.keys(chatId)).senders.get(m.device);
      if (!sender) { const k = (await this.call('/v1/msg/keys/' + m.sender)).j; sender = (await E.verifiedRecipients({ members: [{ uid: m.sender, ...k }] })).senders.get(m.device); }
      let body; try { body = JSON.parse(E.text(m.wrapped || m.idWrapped ? await E.decryptMessage({ me: device, msg: m, sender }) : await E.openPlain({ msg: m, sender }))); } catch (e) { body = undefined; }
      out.push({ id: m.id, kind: m.kind, sender: m.sender, body, edited: m.edited, views: m.views || 0, expires: m.expires || null, seq: m.seq });
    }
    return out;
  }
  chat(chatId) { return this.call(`/v1/msg/chats/${chatId}`).then(r => r.j.chat); }
  async upload(chatId, bytes, q = '') { const { blob, ref } = await E.encryptAttachment(bytes); const r = await this.call(`/v1/msg/chats/${chatId}/att${q}`, { method: 'PUT', raw: blob }); return { r, ref: { id: r.j.att, ...ref }, blob }; }
}
const U = Object.fromEntries(PEOPLE.map(p => [p, new User(p)])), { alice, bob, carol, dave, eve, frank, gina } = U;
for (const u of Object.values(U)) await u.init();
await follow('bob', 'alice'); await follow('alice', 'bob'); await follow('carol', 'alice'); await follow('dave', 'alice');

/* ---------- 6. Saved Messages ---------- */
const selfR = await alice.call('/v1/msg/chats', { body: { kind: 'self' } }), saved = selfR.j.chat.id;
ok('saved: Saved Messages is a chat with yourself', selfR.s === 200 && selfR.j.chat.kind === 'self' && selfR.j.chat.members.length === 1 && selfR.j.chat.members[0].uid === 'alice');
ok('saved: asking again gives the same chat', (await alice.call('/v1/msg/chats', { body: { kind: 'self' } })).j.chat.id === saved);
ok('saved: a note is encrypted to my own devices', (await alice.post(saved, { text: secret('note to self: buy strings') })).s === 200);
ok('saved: both my devices read it', (await alice.read(saved))[0].body.text === 'note to self: buy strings' && (await alice.read(saved, '', alice.devices[1]))[0].body.text === 'note to self: buy strings');
ok('saved: its keys are only mine (2 devices + my identity)', (await db.prepare('SELECT COUNT(*) n FROM message_keys k JOIN messages m ON m.id = k.message_id WHERE m.chat_id = ?').bind(saved).first()).n === 3);
ok('saved: nobody else can see it', (await bob.call(`/v1/msg/chats/${saved}`)).s === 404 && (await bob.fetch(saved)).s === 404);
ok('saved: bob has his own', (await bob.call('/v1/msg/chats', { body: { kind: 'self' } })).j.chat.id !== saved);

/* ---------- 1. replies, forwards, reactions ---------- */
const dm = (await alice.call('/v1/msg/chats', { body: { kind: 'dm', with: '@bob' } })).j.chat.id;
const m1 = await alice.post(dm, { text: secret('the mix is at 92 bpm') });
const rep = await bob.post(dm, { text: secret('too slow, try 96'), reply: { id: m1.id, sender: 'alice', snippet: 'the mix is at 92 bpm' } });
{ const got = await alice.read(dm), r = got.find(x => x.id === rep.id);
  ok('reply: the quoted message travels inside the encryption', rep.s === 200 && r.body.reply.id === m1.id && r.body.reply.snippet === 'the mix is at 92 bpm' && r.body.text === 'too slow, try 96'); }
const re1 = await bob.post(dm, { to: m1.id, e: '🔥', on: true }, { kind: 'react' }), re2 = await bob.post(dm, { to: m1.id, e: '👍', on: true }, { kind: 'react' });
{ const c = await alice.chat(dm); ok("reactions: don't count as unread and don't replace the last message", c.unread === 1 && c.last.id === rep.id, c); }
const re3 = await alice.post(dm, { to: rep.id, e: '😂', on: true }, { kind: 'react' });
ok('reactions: several per message, sent as encrypted react messages', re1.s === 200 && re2.s === 200 && re3.s === 200);
{ const got = await alice.read(dm), reacts = got.filter(x => x.kind === 'react').map(x => x.body);
  ok('reactions: each one decrypts (who, which message, which emoji)', reacts.length === 3 && reacts.filter(x => x.to === m1.id).map(x => x.e).join('') === '🔥👍');
}
{ const off = await bob.post(dm, { to: m1.id, e: '🔥', on: false }, { kind: 'react' }); ok('reactions: taking one back is another react message (on: false)', off.s === 200 && (await alice.read(dm)).filter(x => x.kind === 'react' && x.body.to === m1.id && x.body.e === '🔥').map(x => x.body.on).join() === 'true,false'); }
ok('reactions: the emoji is never on the server', !JSON.stringify((await db.prepare("SELECT * FROM messages WHERE kind = 'react'").all()).results).includes(E.b64u(E.utf8('🔥'))) && (await db.prepare("SELECT COUNT(*) n FROM messages WHERE kind = 'react'").first()).n === 4);
/* forwards: the original sender's choice ("name me", or not) travels inside their messages; the forwarding app honours it */
ok('forward: the setting defaults to everyone', (await alice.call('/v1/msg/settings')).j.fwd === 'everyone');
ok('forward: alice hides her name on forwards (and keeps who may message her)', (await alice.call('/v1/msg/settings', { method: 'PUT', body: { fwd: 'nobody' } })).j.fwd === 'nobody' && (await alice.call('/v1/msg/settings')).j.allow === 'everyone');
ok('forward: a bad value is refused', (await alice.call('/v1/msg/settings', { method: 'PUT', body: { fwd: 'maybe' } })).s === 400);
const bobSaved = (await bob.call('/v1/msg/chats', { body: { kind: 'self' } })).j.chat.id;
ok('forward: bob forwards alice\'s message to his Saved Messages', (await bob.post(bobSaved, { text: 'the mix is at 92 bpm', fwd: { name: null, at: Date.now() } })).s === 200 && (await bob.read(bobSaved))[0].body.fwd.name === null);
{ // a file forwarded to another chat: the encrypted bytes are uploaded again there; the key (inside the message) stays the same
  const song = E.randomBytes(30000), up = await alice.upload(dm, song), sent = await alice.post(dm, { text: '', file: { ...up.ref, name: 'take2.wav', kind: 'audio' } }, { atts: [up.ref.id] });
  const msg = (await bob.read(dm)).find(x => x.id === sent.id), dl = await bob.call(`/v1/msg/chats/${dm}/att/${msg.body.file.id}`);
  const again = await bob.call(`/v1/msg/chats/${bobSaved}/att`, { method: 'PUT', raw: dl.j }), f2 = { ...msg.body.file, id: again.j.att };
  const fw = await bob.post(bobSaved, { file: f2, fwd: { name: 'alice' } }, { atts: [again.j.att] });
  const back = (await bob.call(`/v1/msg/chats/${bobSaved}/att/${f2.id}`)).j;
  ok('forward: a file forwards by re-uploading its ciphertext; it decrypts with the same key', fw.s === 200 && Buffer.from(await E.decryptAttachment(back, f2)).equals(Buffer.from(song))); }

/* ---------- 2. edit and delete ---------- */
{ const e = await alice.edit(dm, m1.id, { text: secret('the mix is at 94 bpm') });
  const got = (await bob.read(dm)).find(x => x.id === m1.id);
  ok('edit: re-encrypted, marked edited (the label is from the server, the text from the device)', e.s === 200 && got.body.text === 'the mix is at 94 bpm' && got.edited > 0); }
{ const h = await bob.call(`/v1/msg/chats/${dm}/messages/${rep.id}/hide`, { body: {} });
  const bobSees = await bob.read(dm), aliceSees = await alice.read(dm);
  ok('delete for me: gone for bob on every device, still there for alice', h.s === 200 && !bobSees.some(x => x.id === rep.id) && !(await bob.read(dm, '', bob.devices[1])).some(x => x.id === rep.id) && aliceSees.some(x => x.id === rep.id));
  ok('delete for me: the list of hidden ids comes with the messages (so other devices drop them)', bobSees.hidden.includes(rep.id));
  ok('delete for me: works on other people\'s messages too, and the chat list skips it', (await bob.chat(dm)).last.id !== rep.id);
  ok("delete for me: a message from another chat can't be hidden here", (await bob.call(`/v1/msg/chats/${dm}/messages/${(await alice.read(saved))[0].id}/hide`, { body: {} })).s === 404); }
{ const d = await alice.post(dm, { text: secret('oops wrong chat') }), del = await alice.call(`/v1/msg/chats/${dm}/messages/${d.id}/delete`, { body: {} });
  ok('delete for everyone: a tombstone for both', del.s === 200 && (await bob.read(dm)).find(x => x.id === d.id).deleted && (await alice.read(dm)).find(x => x.id === d.id).deleted); }

/* ---------- 3. pinned messages ---------- */
{ const p1 = await bob.call(`/v1/msg/chats/${dm}/pins`, { body: { message: m1.id } });
  ok('pins: either person pins in a DM', p1.s === 200 && p1.j.pins[0] === m1.id);
  ok('pins: the chat lists its pins (opaque ids only)', (await alice.chat(dm)).pins.join() === m1.id);
  const p2 = await alice.post(dm, { text: secret('second pin') }); await alice.call(`/v1/msg/chats/${dm}/pins`, { body: { message: p2.id } });
  ok('pins: newest first', (await bob.chat(dm)).pins.join() === [p2.id, m1.id].join());
  const one = await bob.read(dm, '&ids=' + p2.id); ok('pins: the pin bar fetches just that message', one.length === 1 && one[0].body.text === 'second pin');
  ok('pins: unpin', (await alice.call(`/v1/msg/chats/${dm}/pins`, { body: { message: p2.id, pin: false } })).j.pins.join() === m1.id);
  await alice.call(`/v1/msg/chats/${dm}/pins`, { body: { message: p2.id } }); await alice.call(`/v1/msg/chats/${dm}/messages/${p2.id}/delete`, { body: {} });
  ok('pins: deleting a message for everyone unpins it', (await bob.chat(dm)).pins.join() === m1.id);
  ok("pins: a reaction can't be pinned", (await alice.call(`/v1/msg/chats/${dm}/pins`, { body: { message: re1.id } })).s === 404); }

/* ---------- 4, 5. voice messages and any file ---------- */
{ const opus = new Uint8Array(40000); opus.set([0x1a, 0x45, 0xdf, 0xa3]); opus.set(E.utf8('webm OpusHead'), 4); /* a WebM/Opus header */
  const up = await bob.upload(dm, opus), wave = Array.from({ length: 48 }, (_, i) => Math.round(50 + 40 * Math.sin(i / 3)));
  const v = await bob.post(dm, { voice: { ...up.ref, type: 'audio/webm;codecs=opus', dur: 4.2, wave } }, { atts: [up.ref.id] });
  const got = (await alice.read(dm)).find(x => x.id === v.id), bytes = (await alice.call(`/v1/msg/chats/${dm}/att/${got.body.voice.id}`)).j;
  ok('voice: an encrypted voice note with its waveform and length inside the message', v.s === 200 && got.body.voice.dur === 4.2 && got.body.voice.wave.length === 48);
  ok('voice: the recording decrypts on the other side, byte for byte', Buffer.from(await E.decryptAttachment(bytes, got.body.voice)).equals(Buffer.from(opus)));
  const stored = Buffer.from(await (await R2.get(`msg/${dm}/${up.ref.id}`)).arrayBuffer()).toString('latin1');
  ok('voice: the server holds no WebM header and no waveform', !/webm|OpusHead/.test(stored) && !/"wave"/.test(JSON.stringify(await db.prepare('SELECT * FROM messages WHERE id = ?').bind(v.id).first()))); }
{ const zip = new Uint8Array(200000); zip.set([0x50, 0x4b, 0x03, 0x04]); zip.set(E.utf8('session.flp'), 30);
  const up = await alice.upload(dm, zip), f = await alice.post(dm, { file: { ...up.ref, kind: 'file', name: secret('Beat tape stems.zip'), type: 'application/zip' } }, { atts: [up.ref.id] });
  const got = (await bob.read(dm)).find(x => x.id === f.id), back = (await bob.call(`/v1/msg/chats/${dm}/att/${got.body.file.id}`)).j;
  ok('files: any type (a zip) with its name and size, encrypted', f.s === 200 && got.body.file.name === 'Beat tape stems.zip' && got.body.file.size === 200000 && Buffer.from(await E.decryptAttachment(back, got.body.file)).equals(Buffer.from(zip)));
  ok('files: the server holds no zip header or file name', !/PK\u0003\u0004|session\.flp/.test(Buffer.from(await (await R2.get(`msg/${dm}/${up.ref.id}`)).arrayBuffer()).toString('latin1')) && !(await db.prepare('SELECT * FROM msg_blobs').all()).results.some(r => /stems/i.test(JSON.stringify(r))));
  const big = await alice.call(`/v1/msg/chats/${dm}/att`, { method: 'PUT', raw: new Uint8Array(25 * 1024 * 1024 + 1) });
  ok('files: over 25 MB is refused', big.s === 413); }

/* ---------- 7. pinned and archived chats, folders ---------- */
{ const pin = await alice.call(`/v1/msg/chats/${dm}/prefs`, { body: { pinned: true } }), c = await alice.chat(dm);
  ok('chat list: pin a chat (for me only)', pin.s === 200 && pin.j.pinned > 0 && c.pinned === pin.j.pinned && !(await bob.chat(dm)).pinned);
  const extra = []; for (const u of [carol, dave, eve, frank, gina]) { await follow(u.uid, 'alice'); extra.push((await alice.call('/v1/msg/chats', { body: { kind: 'dm', with: '@' + u.uid } })).j.chat.id); }
  for (const id of extra.slice(0, 4)) await alice.call(`/v1/msg/chats/${id}/prefs`, { body: { pinned: true } });
  const sixth = await alice.call(`/v1/msg/chats/${extra[4]}/prefs`, { body: { pinned: true } });
  ok('chat list: at most 5 pinned chats', sixth.s === 409, sixth.j);
  ok('chat list: pinning again keeps its place', (await alice.call(`/v1/msg/chats/${dm}/prefs`, { body: { pinned: true } })).j.pinned === pin.j.pinned);
  ok('chat list: unpin', (await alice.call(`/v1/msg/chats/${extra[0]}/prefs`, { body: { pinned: false } })).j.pinned === null);
  const ar = await bob.call(`/v1/msg/chats/${dm}/prefs`, { body: { archived: true } });
  ok('chat list: archive a chat (for me only)', ar.j.archived === true && (await bob.chat(dm)).archived && !(await alice.chat(dm)).archived);
  await alice.post(dm, { text: secret('wake up bob') });
  ok('chat list: a new message brings an archived chat back', !(await bob.chat(dm)).archived);
  await bob.call(`/v1/msg/chats/${dm}/prefs`, { body: { archived: true } }); await bob.call(`/v1/msg/chats/${dm}/mute`, { body: { muted: true } }); await alice.post(dm, { text: secret('still there?') });
  ok('chat list: ... unless it is muted', (await bob.chat(dm)).archived);
  await bob.call(`/v1/msg/chats/${dm}/mute`, { body: { muted: false } }); await bob.call(`/v1/msg/chats/${dm}/prefs`, { body: { archived: false } });
  ok('chat list: reactions don\'t unarchive', await (async () => { await bob.call(`/v1/msg/chats/${dm}/prefs`, { body: { archived: true } }); await alice.post(dm, { to: m1.id, e: '❤️', on: true }, { kind: 'react' }); const a = (await bob.chat(dm)).archived; await bob.call(`/v1/msg/chats/${dm}/prefs`, { body: { archived: false } }); return a; })()); }
{ const folders = { v: 1, folders: [{ id: 'f1', name: secret('Studio people'), chats: [dm, saved] }] }, blob = await E.sealForSelf(alice.identity, folders);
  const put = await alice.call('/v1/msg/prefs', { method: 'PUT', body: { blob } }), got = await alice.call('/v1/msg/prefs');
  ok('folders: saved encrypted, and only my identity opens them', put.s === 200 && (await E.openForSelf(alice.identity, got.j.blob)).folders[0].name === 'Studio people');
  ok("folders: someone else's are their own", (await bob.call('/v1/msg/prefs')).j.blob === null);
  ok('folders: the server holds neither the folder names nor which chats are in them', !JSON.stringify(await db.prepare('SELECT * FROM msg_prefs').all()).includes('Studio') && !JSON.stringify(await db.prepare('SELECT * FROM msg_prefs').all()).includes(dm));
  ok('folders: a blob that is not base64url is refused', (await alice.call('/v1/msg/prefs', { method: 'PUT', body: { blob: 'not base64!' } })).s === 400); }

/* ---------- 9. groups: admins and roles, invite links, remove and ban, name, photo, description, member limit ---------- */
const grp = (await alice.call('/v1/msg/chats', { body: { kind: 'group', members: ['@bob'] } })).j.chat.id;
await alice.post(grp, { name: secret('Night session crew'), about: secret('Mixing notes only'), photo: null }, { kind: 'meta' });
ok('group: its name and description are an encrypted meta message', (await bob.read(grp, '&kind=meta'))[0].body.name === 'Night session crew' && (await bob.read(grp, '&kind=meta'))[0].body.about === 'Mixing notes only');
ok('group: only owners and admins make invite links', (await bob.call(`/v1/msg/chats/${grp}/invites`, { body: {} })).s === 403);
let invite, inviteKey;
{ const card = await E.encryptAttachment(E.utf8(JSON.stringify({ name: 'Night session crew', about: 'Mixing notes only' }))); inviteKey = card.ref.k;
  const r = await alice.call(`/v1/msg/chats/${grp}/invites`, { body: { expires: 7 * 864e5, preview: { blob: E.b64u(card.blob), size: card.ref.size, cs: card.ref.cs, hash: card.ref.hash } } }); invite = r.j.code;
  ok('invites: an admin makes a link that expires in a week', r.s === 200 && r.j.code.length >= 16 && r.j.expires > Date.now() + 6 * 864e5); }
{ const c = await frank.call('/v1/msg/join/' + invite), pv = c.j.card.preview;
  const name = JSON.parse(E.text(await E.decryptAttachment(E.unb64u(pv.blob), { ...pv, k: inviteKey }))).name;
  ok('invites: the link shows a card before joining (members, and the name decrypted with the key from the link)', c.s === 200 && c.j.card.count === 2 && c.j.card.member === false && name === 'Night session crew');
  ok("invites: the server can't read the card", !JSON.stringify(await db.prepare('SELECT * FROM chat_invites').all()).includes('Night')); }
{ const j = await frank.call('/v1/msg/join/' + invite, { body: {} });
  ok('invites: joining by link goes straight to the chats (frank follows nobody: no request)', j.s === 200 && j.j.chat.state === 'inbox' && j.j.chat.kind === 'group');
  ok('invites: the use is counted', (await alice.call(`/v1/msg/chats/${grp}/invites`)).j.invites[0].uses === 1);
  const s = await alice.post(grp, { text: secret('welcome frank') });
  ok('invites: frank reads what is sent after he joined, not before', (await frank.read(grp)).map(x => x.body && x.body.text).join() === 'welcome frank' && s.s === 200);
  ok('invites: joining again changes nothing', (await frank.call('/v1/msg/join/' + invite, { body: {} })).j.already === true); }
{ const short = await alice.call(`/v1/msg/chats/${grp}/invites`, { body: { expires: 3600e3 } });
  await db.prepare('UPDATE chat_invites SET expires = ? WHERE code = ?').bind(Date.now() - 1, short.j.code).run();
  ok('invites: an expired link says so', (await gina.call('/v1/msg/join/' + short.j.code, { body: {} })).s === 410 && (await gina.call('/v1/msg/join/' + short.j.code)).s === 410);
  const rv = await alice.call(`/v1/msg/chats/${grp}/invites`, { body: {} }); ok('invites: no expiry is allowed too', rv.j.expires === null);
  ok('invites: revoke', (await alice.call(`/v1/msg/chats/${grp}/invites/${rv.j.code}/revoke`, { body: {} })).s === 200 && (await gina.call('/v1/msg/join/' + rv.j.code, { body: {} })).s === 410);
  ok('invites: a made-up code', (await gina.call('/v1/msg/join/AAAAAAAAAAAAAAAA')).s === 404);
  ok("invites: a member can't revoke", (await bob.call(`/v1/msg/chats/${grp}/invites/${invite}/revoke`, { body: {} })).s === 403);
  ok('invites: a DM has none', (await alice.call(`/v1/msg/chats/${dm}/invites`, { body: {} })).s === 400); }
{ ok('roles: the owner makes bob an admin', (await alice.call(`/v1/msg/chats/${grp}/role`, { body: { who: '@bob', role: 'admin' } })).s === 200 && (await alice.chat(grp)).members.find(m => m.uid === 'bob').role === 'admin');
  ok('roles: an admin can make invite links now', (await bob.call(`/v1/msg/chats/${grp}/invites`, { body: {} })).s === 200);
  ok("roles: an admin can't remove the owner", (await bob.call(`/v1/msg/chats/${grp}/members/remove`, { body: { who: '@alice' } })).s === 403);
  ok("roles: a member can't ban", (await frank.call(`/v1/msg/chats/${grp}/members/ban`, { body: { who: '@bob' } })).s === 403);
  const f = await frank.post(grp, { text: secret('spam spam') }), d = await bob.call(`/v1/msg/chats/${grp}/messages/${f.id}/delete`, { body: {} });
  ok("roles: an admin deletes a member's message for everyone", d.s === 200 && (await alice.read(grp)).find(x => x.id === f.id).deleted);
  const a = await alice.post(grp, { text: secret('owner words') });
  ok("roles: a member can't delete someone else's message", (await frank.call(`/v1/msg/chats/${grp}/messages/${a.id}/delete`, { body: {} })).s === 403);
  ok("roles: an admin can't delete the owner's message", (await bob.call(`/v1/msg/chats/${grp}/messages/${a.id}/delete`, { body: {} })).s === 403);
  ok('pins: in a group only admins pin', (await frank.call(`/v1/msg/chats/${grp}/pins`, { body: { message: a.id } })).s === 403 && (await bob.call(`/v1/msg/chats/${grp}/pins`, { body: { message: a.id } })).s === 200); }
{ const b = await bob.call(`/v1/msg/chats/${grp}/members/ban`, { body: { who: '@frank' } });
  ok('ban: an admin bans frank: he is removed', b.s === 200 && b.j.removed && !(await alice.chat(grp)).members.some(m => m.uid === 'frank') && (await frank.call(`/v1/msg/chats/${grp}`)).s === 404);
  ok("ban: he can't come back by link", (await frank.call('/v1/msg/join/' + invite, { body: {} })).s === 403);
  ok("ban: nor be added", (await alice.call(`/v1/msg/chats/${grp}/members`, { body: { add: ['@frank'] } })).j.skipped[0].reason === 'banned');
  ok('ban: admins see who is banned', (await alice.call(`/v1/msg/chats/${grp}/bans`)).j.bans.map(x => x.handle).join() === 'frank' && (await carol.call(`/v1/msg/chats/${grp}/bans`)).s === 404);
  ok('ban: unban, and the link works again', (await alice.call(`/v1/msg/chats/${grp}/members/unban`, { body: { who: '@frank' } })).s === 200 && (await frank.call('/v1/msg/join/' + invite, { body: {} })).s === 200);
  ok('remove: an admin removes frank (no ban: he may rejoin)', (await bob.call(`/v1/msg/chats/${grp}/members/remove`, { body: { who: '@frank' } })).s === 200 && (await frank.call('/v1/msg/join/' + invite, { body: {} })).s === 200); }
{ await db.prepare('INSERT INTO blocks (uid, blocked, at) VALUES (?, ?, ?)').bind('alice', 'gina', Date.now()).run();
  ok("blocks: someone the owner blocked can't join by link", (await gina.call('/v1/msg/join/' + invite, { body: {} })).s === 403);
  await db.prepare("DELETE FROM blocks WHERE uid = 'alice' AND blocked = 'gina'").run(); }
{ const pic = E.randomBytes(5000), notAdmin = await frank.upload(grp, pic, '?photo=1');
  ok("photo: a member can't upload the group photo", notAdmin.r.s === 403);
  const up = await alice.upload(grp, pic, '?photo=1');
  ok("photo: an admin's photo upload doesn't expire", up.r.s === 200 && up.r.j.expires === null && (await db.prepare('SELECT expires FROM msg_blobs WHERE key = ?').bind(`msg/${grp}/${up.ref.id}`).first()).expires === null);
  ok("photo: an encrypted chat's photo key isn't given to the server", (await alice.call(`/v1/msg/chats/${grp}/profile`, { body: { photo: { att: up.ref.id, ref: up.ref } } })).s === 400);
  const set = await alice.call(`/v1/msg/chats/${grp}/profile`, { body: { photo: { att: up.ref.id } } });
  await alice.post(grp, { name: 'Night session crew', about: 'Mixing notes only', photo: up.ref }, { kind: 'meta' });
  const meta = (await frank.read(grp, '&kind=meta'))[0].body, img = (await frank.call(`/v1/msg/chats/${grp}/att/${set.j.chat.photo.att}`)).j;
  ok('photo: set; members get the key from the meta message and decrypt it', set.s === 200 && set.j.chat.photo.att === up.ref.id && !set.j.chat.photo.ref && Buffer.from(await E.decryptAttachment(img, meta.photo)).equals(Buffer.from(pic)));
  const up2 = await alice.upload(grp, E.randomBytes(3000), '?photo=1'); await alice.call(`/v1/msg/chats/${grp}/profile`, { body: { photo: { att: up2.ref.id } } });
  ok('photo: a new photo deletes the old one', !(await R2.get(`msg/${grp}/${up.ref.id}`)) && !!(await R2.get(`msg/${grp}/${up2.ref.id}`)));
  ok("photo: a DM has no profile", (await alice.call(`/v1/msg/chats/${dm}/profile`, { body: { photo: null } })).s === 400);
  ok('profile: an encrypted chat\'s name is not given to the server', (await alice.call(`/v1/msg/chats/${grp}/profile`, { body: { title: 'x' } })).s === 400); }
{ ok(`limit: groups and private channels hold ${MAX_MEMBERS} people`, MAX_MEMBERS === 200);
  const st = []; const have = (await alice.chat(grp)).count; for (let i = have; i < MAX_MEMBERS; i++) st.push(db.prepare("INSERT INTO chat_members (chat_id, uid, role, state, joined) VALUES (?, ?, 'member', 'inbox', 0)").bind(grp, 'filler' + i)); await db.batch(st);
  const j = await gina.call('/v1/msg/join/' + invite, { body: {} });
  ok('limit: a full group says so', j.s === 409 && /full/.test(j.j.error), j.j);
  await db.prepare("DELETE FROM chat_members WHERE chat_id = ? AND uid LIKE 'filler%'").bind(grp).run(); }

/* ---------- 8. channels ---------- */
ok('channel: a public channel needs a valid @handle', (await alice.call('/v1/msg/chats', { body: { kind: 'channel', public: true, handle: 'ab', title: 'X' } })).s === 400);
await db.prepare("INSERT INTO profiles (uid, handle, joined, updated) VALUES ('zed', 'zedbeats', 0, 0)").run();
ok("channel: a person's username can't be a channel's", (await alice.call('/v1/msg/chats', { body: { kind: 'channel', public: true, handle: 'zedbeats', title: 'X' } })).s === 409);
const pubR = await alice.call('/v1/msg/chats', { body: { kind: 'channel', public: true, handle: 'AliceDrops', title: 'Alice Drops', about: 'New beats every Friday.\nNo spam.' } }), pub = pubR.j.chat && pubR.j.chat.id;
ok('channel: a public channel with a @handle, name and description', pubR.s === 200 && pubR.j.chat.kind === 'channel' && pubR.j.chat.public === true && pubR.j.chat.handle === 'AliceDrops' && pubR.j.chat.about === 'New beats every Friday.\nNo spam.', pubR.j);
ok('channel: handles are unique (any case)', (await bob.call('/v1/msg/chats', { body: { kind: 'channel', public: true, handle: 'alicedrops', title: 'Fake' } })).s === 409);
{ const enc = await alice.post(pub, { text: 'x' }); ok('channel: an encrypted post to a public channel is refused (it would look private)', enc.s === 400 && enc.j.code === 'plain-mismatch');
  const plain = await alice.post(grp, { text: 'leak' }, { plain: true }); ok('channel: and a plain message to an encrypted chat is refused', plain.s === 400 && plain.j.code === 'plain-mismatch'); }
const post1 = await alice.post(pub, { text: 'Friday drop: Night Drive' }, { plain: true });
ok('channel: the owner posts (signed, not encrypted)', post1.s === 200);
{ const c = await carol.call('/v1/msg/channels/@alicedrops');
  ok('channel: anyone finds it by @handle (name, description, subscribers)', c.s === 200 && c.j.card.title === 'Alice Drops' && c.j.card.count === 1 && c.j.card.member === false);
  ok('channel: a handle that is nobody\'s', (await carol.call('/v1/msg/channels/@nobodyhere')).s === 404);
  const j = await carol.call('/v1/msg/channels/alicedrops/join', { body: {} }); await dave.call('/v1/msg/channels/alicedrops/join', { body: {} }); await eve.call('/v1/msg/channels/alicedrops/join', { body: {} });
  ok('channel: subscribe; history is visible (it was never encrypted)', j.s === 200 && j.j.chat.state === 'inbox' && (await carol.read(pub))[0].body.text === 'Friday drop: Night Drive');
  ok("channel: subscribers can't post", (await carol.post(pub, { text: 'hi' }, { plain: true })).s === 403);
  ok('channel: subscribers react', (await carol.post(pub, { to: post1.id, e: '🔥', on: true }, { kind: 'react', plain: true })).s === 200);
  const cl = await carol.chat(pub);
  ok("channel: subscribers don't see each other, only the admins and the count", cl.count === 4 && cl.members.map(m => m.uid).sort().join() === 'alice,carol', cl.members);
  ok('channel: the key list has only the people who post (and me)', (await carol.call(`/v1/msg/chats/${pub}/keys`)).j.members.map(m => m.uid).sort().join() === 'alice,carol');
  await carol.call(`/v1/msg/chats/${pub}/read`, { body: { seq: cl.ver } }); await dave.call(`/v1/msg/chats/${pub}/read`, { body: { seq: cl.ver } }); await carol.call(`/v1/msg/chats/${pub}/read`, { body: { seq: cl.ver } });
  ok('channel: view counts (each subscriber once)', (await alice.read(pub)).find(x => x.id === post1.id).views === 2);
  ok('channel: the server can read a public channel (and the app says so)', /Night Drive/.test(E.text(E.unb64u((await db.prepare('SELECT ciphertext FROM messages WHERE id = ?').bind(post1.id).first()).ciphertext))));
  ok('channel: admins edit posts', (await alice.edit(pub, post1.id, { text: 'Friday drop: Night Drive (extended)' }, { plain: true })).s === 200 && (await dave.read(pub)).find(x => x.id === post1.id).body.text === 'Friday drop: Night Drive (extended)');
  ok('channel: a public channel\'s name and description change in the open', (await alice.call(`/v1/msg/chats/${pub}/profile`, { body: { title: 'Alice Drops Weekly', about: '' } })).j.chat.title === 'Alice Drops Weekly');
  const ph = await alice.upload(pub, E.randomBytes(2000), '?photo=1'), setp = await alice.call(`/v1/msg/chats/${pub}/profile`, { body: { photo: { att: ph.ref.id, ref: { ...ph.ref, type: 'image/webp' } } } });
  ok("channel: a public channel's photo key is public too (so the card shows it)", setp.s === 200 && (await gina.call('/v1/msg/channels/alicedrops')).j.card.photo.ref.k === ph.ref.k);
  const ban = await alice.call(`/v1/msg/chats/${pub}/members/ban`, { body: { who: '@eve' } });
  ok('channel: ban a subscriber; they can\'t subscribe again', ban.s === 200 && (await eve.call('/v1/msg/channels/alicedrops/join', { body: {} })).s === 403);
  ok('channel: leave', (await dave.call(`/v1/msg/chats/${pub}/leave`, { body: {} })).s === 200 && (await alice.chat(pub)).count === 2); }
const privR = await alice.call('/v1/msg/chats', { body: { kind: 'channel', public: false } }), priv = privR.j.chat.id;
{ ok('channel: a private channel is end-to-end encrypted, with no handle', privR.s === 200 && privR.j.chat.public === false && privR.j.chat.handle === null);
  const early = await alice.post(priv, { text: secret('before anyone joined') });
  const inv = await alice.call(`/v1/msg/chats/${priv}/invites`, { body: {} });
  ok("channel: a private channel isn't findable, only joinable by link", (await gina.call(`/v1/msg/channels/${priv}`)).s === 404 && (await gina.call('/v1/msg/join/' + inv.j.code, { body: {} })).s === 200);
  const p = await alice.post(priv, { text: secret('members only: the stems link') });
  const g = await gina.read(priv);
  ok('channel: a subscriber decrypts posts sent after they joined, not before', early.s === 200 && g.length === 1 && g[0].body.text === 'members only: the stems link');
  ok("channel: private channel subscribers can't post either", (await gina.post(priv, { text: 'x' })).s === 403);
  ok('channel: but can react (encrypted)', (await gina.post(priv, { to: p.id, e: '👍', on: true }, { kind: 'react' })).s === 200);
  await gina.call(`/v1/msg/chats/${priv}/read`, { body: { seq: (await gina.chat(priv)).ver } });
  ok('channel: view counts in private channels too', (await alice.read(priv)).find(x => x.id === p.id).views === 1); }

/* ---------- 10. polls ---------- */
{ const poll = await alice.post(grp, { poll: { q: secret('Which mix goes out?'), opts: ['Mix A', 'Mix B', 'Mix C'], multi: false } });
  await bob.post(grp, { to: poll.id, opts: [1] }, { kind: 'vote' }); await frank.post(grp, { to: poll.id, opts: [1] }, { kind: 'vote' }); await frank.post(grp, { to: poll.id, opts: [2] }, { kind: 'vote' });
  const got = await alice.read(grp), p = got.find(x => x.id === poll.id), votes = got.filter(x => x.kind === 'vote' && x.body.to === poll.id);
  const last = {}; for (const v of votes) last[v.sender] = v.body.opts; const tally = [0, 0, 0]; for (const o of Object.values(last)) for (const i of o) tally[i]++;
  ok('polls: the question and options are encrypted; votes are encrypted vote messages', p.body.poll.q === 'Which mix goes out?' && votes.length === 3);
  ok('polls: the latest vote per person counts (frank changed his)', tally.join() === '0,1,1');
  { const before = (await alice.chat(grp)).unread; await bob.post(grp, { to: poll.id, opts: [0] }, { kind: 'vote' }); ok("polls: votes aren't unread messages", (await alice.chat(grp)).unread === before); }
  ok('polls: subscribers of a channel can vote', (await carol.post(pub, { to: post1.id, opts: [0] }, { kind: 'vote', plain: true })).s === 200); }

/* ---------- 11. disappearing messages ---------- */
{ ok('disappearing: a member can\'t set the group timer', (await frank.call(`/v1/msg/chats/${grp}/ttl`, { body: { ttl: 864e5 } })).s === 403);
  ok('disappearing: only off, 1 day or 1 week', (await alice.call(`/v1/msg/chats/${dm}/ttl`, { body: { ttl: 5000 } })).s === 400);
  const t = await bob.call(`/v1/msg/chats/${dm}/ttl`, { body: { ttl: 864e5 } });
  ok('disappearing: either person turns it on in a DM; the chat says so', t.s === 200 && (await alice.chat(dm)).ttl === 864e5);
  const up = await alice.upload(dm, E.randomBytes(4000)), s = await alice.post(dm, { text: secret('this vanishes'), file: { ...up.ref, name: 'x.bin', kind: 'file' } }, { atts: [up.ref.id] });
  const row = await db.prepare('SELECT expires, at FROM messages WHERE id = ?').bind(s.id).first(), blob = await db.prepare('SELECT expires FROM msg_blobs WHERE key = ?').bind(`msg/${dm}/${up.ref.id}`).first();
  ok('disappearing: the message gets its timer from the chat, and its file goes with it', row.expires === row.at + 864e5 && blob.expires === row.expires);
  ok('disappearing: readable until then', (await bob.read(dm)).some(x => x.id === s.id));
  await db.prepare('UPDATE messages SET expires = ? WHERE id = ?').bind(Date.now() - 1000, s.id).run();
  ok('disappearing: once the time is up the server never serves it (before the hourly clean-up)', !(await bob.read(dm)).some(x => x.id === s.id) && !(await alice.read(dm, '&ids=' + s.id)).length);
  const gone = await expireMessages({ DB: db, FILES: R2 });
  ok('disappearing: the clean-up deletes the ciphertext, its keys and its file', gone >= 1 && !(await db.prepare('SELECT 1 FROM messages WHERE id = ?').bind(s.id).first()) && !(await db.prepare('SELECT 1 FROM message_keys WHERE message_id = ?').bind(s.id).first()) && !(await R2.get(`msg/${dm}/${up.ref.id}`)) && !(await db.prepare('SELECT 1 FROM msg_blobs WHERE key = ?').bind(`msg/${dm}/${up.ref.id}`).first()));
  ok('disappearing: the hourly job runs it (msgCleanup)', typeof (await msgCleanup({ DB: db, FILES: R2 })) === 'number');
  ok('disappearing: turn it off; new messages stay', (await alice.call(`/v1/msg/chats/${dm}/ttl`, { body: { ttl: 0 } })).j.ttl === null && (await db.prepare('SELECT expires FROM messages WHERE id = ?').bind((await alice.post(dm, { text: secret('this stays') })).id).first()).expires === null); }

/* ---------- 12. search and link previews are on the device only ---------- */
ok('search: there is no server search over messages (it runs on the device, over decrypted messages)', (await alice.call('/v1/msg/search?q=mix')).s === 404);

/* ---------- rate limits ---------- */
{ let last = 0; for (let i = 0; i < 31; i++) last = (await dave.call('/v1/msg/join/' + invite)).s;
  ok('rate limit: joining (and looking at invite links) is limited', last === 429); }

/* ---------- sign-in and membership on every new route ---------- */
{ const mid = m1.id, routes = [['GET', '/v1/msg/prefs'], ['PUT', '/v1/msg/prefs'], ['GET', '/v1/msg/join/' + invite], ['POST', '/v1/msg/join/' + invite], ['GET', '/v1/msg/channels/alicedrops'], ['POST', '/v1/msg/channels/alicedrops/join']];
  const chatRoutes = [['POST', '/invites'], ['GET', '/invites'], ['POST', `/invites/${invite}/revoke`], ['POST', '/members/ban'], ['POST', '/members/unban'], ['GET', '/bans'], ['POST', '/pins'], ['POST', '/ttl'], ['POST', '/prefs'], ['POST', '/profile'], ['POST', `/messages/${mid}/hide`], ['GET', `/messages?device=${gina.devices[0].id}&ids=${mid}`], ['GET', `/messages?device=${gina.devices[0].id}&kind=meta`]];
  const all = [...routes, ...chatRoutes.map(([mm, s]) => [mm, `/v1/msg/chats/${dm}${s}`])], unauth = [];
  for (const [mm, path] of all) { const r = await api(null, path, { method: mm, body: mm === 'GET' ? undefined : {} }); if (r.s !== 401) unauth.push(path + ' ' + r.s); }
  ok(`every new route needs sign-in (${all.length} routes)`, !unauth.length, unauth);
  const outsider = []; for (const [mm, s] of chatRoutes) { const r = await gina.call(`/v1/msg/chats/${dm}${s}`, { method: mm, body: mm === 'GET' ? undefined : {} }); if (r.s !== 404) outsider.push(s + ' ' + r.s); }
  ok(`every new chat route is for members only (${chatRoutes.length} routes)`, !outsider.length, outsider); }

/* ---------- the server never holds plaintext ---------- */
{ const dump = [];
  for (const t of ['messages', 'chats', 'chat_members', 'chat_pins', 'chat_invites', 'chat_bans', 'msg_hidden', 'msg_prefs', 'msg_blobs', 'msg_settings', 'message_keys']) dump.push(JSON.stringify((await db.prepare('SELECT * FROM ' + t).all()).results));
  const listed = await R2.list({ prefix: 'msg/' }); for (const o of listed.objects) dump.push(Buffer.from(await (await R2.get(o.key)).arrayBuffer()).toString('latin1'));
  const all = dump.join('\n'), b64 = s => E.b64u(E.utf8(s)), found = SECRETS.filter(s => all.includes(s) || all.includes(b64(s).slice(0, 16)) || all.includes(Buffer.from(s).toString('base64').slice(0, 16)));
  ok(`no plaintext on the server: none of the ${SECRETS.length} secrets from encrypted chats is in D1 or R2 (not even as base64)`, !found.length && SECRETS.length >= 15, found); }

await mf.dispose();
console.log(fails ? `${fails} of ${n} failed` : `all ${n} passed`); process.exit(fails ? 1 : 0);
