// The admin panel's Messages page (bh-web-messages): counts, public channels (list, view, take down), banning an account from
// Messages (migration 028) and the storage chat files use. Admin routes refuse everyone else, and never show anything from an
// end-to-end encrypted chat. Also: the /app page carries the shared crypto (src/e2e-page.js) and lets the microphone record.
// Run: node test/msg-admin.mjs
import { Miniflare } from 'miniflare';
import { readFileSync } from 'node:fs';
import * as E from '../../../shared/e2e.js';
import { E2E_PAGE } from '../src/e2e-page.js';

const { privateKey } = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
const mf = new Miniflare({ modules: true, modulesRoot: new URL('../../..', import.meta.url).pathname, modulesRules: [{ type: 'ESModule', include: ['**/*.js'] }], scriptPath: new URL('../src/index.js', import.meta.url).pathname, compatibilityDate: '2025-06-01',
  d1Databases: ['DB'], r2Buckets: ['FILES'], durableObjects: { CHATS: 'ChatRoom' }, bindings: { TOKEN_KEY: JSON.stringify(await crypto.subtle.exportKey('jwk', privateKey)), DEV_AUTH: '1', FIREBASE_PROJECT: 'compass-b7b11', ADMIN_EMAILS: 'admin@example.com' } });
const db = await mf.getD1Database('DB'), R2 = await mf.getR2Bucket('FILES');
for (const st of readFileSync(new URL('../schema.sql', import.meta.url), 'utf8').replace(/--.*$/gm, '').split(';').map(s => s.trim()).filter(Boolean)) await db.prepare(st).run();
for (const u of ['alice', 'bob', 'carol']) await db.prepare('INSERT INTO profiles (uid, handle, joined, updated) VALUES (?, ?, 0, 0)').bind(u, u).run();
for (const [a, b] of [['alice', 'bob'], ['bob', 'alice']]) await db.prepare("INSERT INTO follows (follower, followee, at, state) VALUES (?, ?, 0, 'ok')").bind(a, b).run();

let fails = 0, n = 0; const ok = (name, v, extra) => { n++; console.log((v ? 'PASS ' : 'FAIL ') + name); if (!v) { fails++; if (extra !== undefined) console.log('   ', JSON.stringify(extra).slice(0, 700)); } };
const api = async (as, path, { method, body, raw } = {}) => { const r = await mf.dispatchFetch('http://x' + path, { method: method || (body !== undefined || raw !== undefined ? 'POST' : 'GET'), headers: { ...(as ? { authorization: 'Bearer dev:' + as } : {}), ...(raw === undefined ? { 'content-type': 'application/json' } : {}) }, body: raw !== undefined ? raw : body !== undefined ? JSON.stringify(body) : undefined });
  const ct = r.headers.get('content-type') || ''; return { s: r.status, h: r.headers, j: ct.includes('json') ? await r.json() : await r.text() }; };
const ADMIN = 'adm:admin@example.com';
class User { constructor(uid) { this.uid = uid; this.as = uid + ':' + uid + '@example.com'; }
  call(p, o) { return api(this.as, p, o); }
  async init() { this.id = await E.createIdentity(this.uid); await this.call('/v1/msg/identity', { body: { ecdh: this.id.pub.ecdh, sign: this.id.pub.sign } }); this.dev = await E.createDevice(); await this.call('/v1/msg/devices', { body: { ...this.dev.pub, cert: await E.certifyDevice(this.id, this.dev.pub) } }); }
  async post(chatId, payload, { plain, atts } = {}) { const pt = JSON.stringify(payload);
    const env = plain ? await E.signPlain({ chatId, from: this.dev, plaintext: JSON.stringify({ ...payload, k: 'msg' }) }) : await E.encryptMessage({ chatId, from: this.dev, to: (await E.verifiedRecipients((await this.call('/v1/msg/chats/' + chatId + '/keys')).j)).recipients, plaintext: pt });
    return this.call('/v1/msg/chats/' + chatId + '/messages', { body: { ...env, atts } }); } }
const [alice, bob, carol] = [new User('alice'), new User('bob'), new User('carol')]; for (const u of [alice, bob, carol]) await u.init();

/* some traffic: an encrypted DM with a file, a group, a public channel with two posts, a private channel */
const dm = (await alice.call('/v1/msg/chats', { body: { kind: 'dm', with: '@bob' } })).j.chat;
const SECRET = 'meet me at the studio at 9, code 4471';
ok('setup: an encrypted DM message', (await alice.post(dm.id, { text: SECRET })).s === 200);
const blob = (await E.encryptAttachment(new Uint8Array(50000).fill(7))).blob, att = (await alice.call('/v1/msg/chats/' + dm.id + '/att', { method: 'PUT', raw: blob })).j.att;
ok('setup: a 50 KB file in it', !!att && (await alice.post(dm.id, { text: 'file' }, { atts: [att] })).s === 200);
const grp = (await alice.call('/v1/msg/chats', { body: { kind: 'group', members: ['@bob'] } })).j.chat; await alice.post(grp.id, { text: 'group hello' });
const pub = (await alice.call('/v1/msg/chats', { body: { kind: 'channel', public: true, handle: 'alicedrops', title: 'Alice Drops', about: 'New music every Friday' } })).j.chat;
ok('setup: a public channel with two posts', (await alice.post(pub.id, { text: 'Night Drive is out Friday' }, { plain: true })).s === 200 && (await alice.post(pub.id, { text: 'Tickets on sale', poll: { q: 'Which city?', opts: ['Lagos', 'Paris'] } }, { plain: true })).s === 200);
await bob.call('/v1/msg/channels/alicedrops/join', { body: {} }); await carol.call('/v1/msg/channels/alicedrops/join', { body: {} });
const priv = (await alice.call('/v1/msg/chats', { body: { kind: 'channel', public: false } })).j.chat; await alice.post(priv.id, { text: 'private post' });
await carol.call('/v1/msg/report', { body: { chatId: pub.id, who: '@alice', reason: 'spam', messages: [] } });

/* ---------- only admins ---------- */
for (const p of ['/v1/msg/admin/stats', '/v1/msg/admin/channels', '/v1/msg/admin/bans', '/v1/msg/admin/channels/' + pub.id]) ok('admins only: ' + p, (await bob.call(p)).s === 403 && (await api(null, p)).s === 401);
ok('admins only: take down and ban', (await bob.call('/v1/msg/admin/channels/' + pub.id + '/takedown', { body: {} })).s === 403 && (await bob.call('/v1/msg/admin/bans', { body: { who: '@carol' } })).s === 403);

/* ---------- counts ---------- */
const S = await api(ADMIN, '/v1/msg/admin/stats');
ok('stats: chats by kind', S.s === 200 && S.j.chats.dm === 1 && S.j.chats.group === 1 && S.j.chats.channelPublic === 1 && S.j.chats.channelPrivate === 1 && S.j.chats.total === 4, S.j.chats);
ok('stats: accounts and devices with messages on', S.j.accounts === 3 && S.j.devices === 3);
ok('stats: messages per day, 14 days, today counted', S.j.messages.days.length === 14 && S.j.messages.today === 6 && S.j.messages.days[13].day === new Date().toISOString().slice(0, 10), S.j.messages);
ok('stats: reports', S.j.reports.open === 1 && S.j.reports.total === 1);
ok('stats: chat file storage, with who sends the most', S.j.storage.files === 1 && S.j.storage.bytes === blob.length && S.j.storage.top[0].handle === 'alice' && S.j.storage.top[0].bytes === blob.length && S.j.storage.perPersonLimit === 2 * 1024 ** 3, S.j.storage);
ok('stats: never any message content', !JSON.stringify(S.j).includes('studio') && !JSON.stringify(S.j).includes('group hello'));

/* ---------- public channels ---------- */
const L = await api(ADMIN, '/v1/msg/admin/channels');
ok('channels: lists public channels only (not the private one)', L.s === 200 && L.j.channels.length === 1 && L.j.channels[0].handle === 'alicedrops' && L.j.channels[0].count === 3 && L.j.channels[0].posts === 2 && L.j.channels[0].ownerHandle === 'alice', L.j);
ok('channels: search by name and @handle', (await api(ADMIN, '/v1/msg/admin/channels?q=drops')).j.channels.length === 1 && (await api(ADMIN, '/v1/msg/admin/channels?q=%40alicedrops')).j.channels.length === 1 && (await api(ADMIN, '/v1/msg/admin/channels?q=zzz')).j.channels.length === 0);
ok('channels: a % in the search is literal', (await api(ADMIN, '/v1/msg/admin/channels?q=%25')).j.channels.length === 0);
const V = await api(ADMIN, '/v1/msg/admin/channels/' + pub.id);
ok('channel view: the posts are readable (public channels are not encrypted)', V.s === 200 && V.j.posts.length === 2 && V.j.posts.some(x => x.text === 'Night Drive is out Friday' && x.handle === 'alice') && V.j.posts.some(x => x.poll && x.poll.q === 'Which city?'), V.j);
ok('channel view: an encrypted chat is never shown (404)', (await api(ADMIN, '/v1/msg/admin/channels/' + priv.id)).s === 404 && (await api(ADMIN, '/v1/msg/admin/channels/' + dm.id)).s === 404 && (await api(ADMIN, '/v1/msg/admin/channels/' + grp.id)).s === 404);
ok('take down: an encrypted chat can\'t be taken down here', (await api(ADMIN, '/v1/msg/admin/channels/' + grp.id + '/takedown', { body: {} })).s === 404);
const T = await api(ADMIN, '/v1/msg/admin/channels/' + pub.id + '/takedown', { body: { reason: 'spam' } });
ok('take down: the channel, its posts and members are deleted', T.s === 200 && T.j.removed.posts === 2 && T.j.removed.members === 3 && !(await db.prepare('SELECT 1 FROM chats WHERE id = ?').bind(pub.id).first()) && !(await db.prepare('SELECT 1 FROM messages WHERE chat_id = ?').bind(pub.id).first()) && !(await db.prepare('SELECT 1 FROM chat_members WHERE chat_id = ?').bind(pub.id).first()), T.j);
ok('take down: gone for subscribers, and the @handle can be found no more', (await bob.call('/v1/msg/chats/' + pub.id)).s === 404 && (await bob.call('/v1/msg/channels/alicedrops')).s === 404);
ok('take down: in the audit log, with the reason', !!(await db.prepare("SELECT 1 FROM admin_audit WHERE action = 'msg-channel-takedown' AND target = '@alicedrops' AND detail LIKE '%spam%'").first()));
ok('take down: the other chats are untouched', (await alice.call('/v1/msg/chats/' + grp.id)).s === 200 && (await alice.call('/v1/msg/chats/' + dm.id)).s === 200);

/* ---------- banning an account from Messages ---------- */
ok('ban: someone unknown', (await api(ADMIN, '/v1/msg/admin/bans', { body: { who: '@nobody' } })).s === 404);
ok('ban: not yourself', (await api(ADMIN, '/v1/msg/admin/bans', { body: { who: 'adm' } })).s === 400);
ok('ban: bob is banned by @handle', (await api(ADMIN, '/v1/msg/admin/bans', { body: { who: '@bob', reason: 'harassment' } })).s === 200);
const B = await api(ADMIN, '/v1/msg/admin/bans');
ok('ban: listed with the reason and who banned him', B.j.bans.length === 1 && B.j.bans[0].handle === 'bob' && B.j.bans[0].reason === 'harassment' && B.j.bans[0].by === 'admin@example.com');
const sent = await bob.post(dm.id, { text: 'hello again' });
ok('ban: bob can\'t send', sent.s === 403 && sent.j.code === 'msg-banned', sent);
ok('ban: nor start a chat, upload a file or join', (await bob.call('/v1/msg/chats', { body: { kind: 'self' } })).s === 403 && (await bob.call('/v1/msg/chats/' + dm.id + '/att', { method: 'PUT', raw: new Uint8Array(40) })).s === 403 && (await bob.call('/v1/msg/chats/' + grp.id + '/typing', { body: {} })).s === 403);
ok('ban: he still reads his chats, marks them read and can leave a group', (await bob.call('/v1/msg/chats?box=inbox')).s === 200 && (await bob.call('/v1/msg/chats/' + dm.id + '/read', { body: { seq: 1 } })).s === 200 && (await bob.call('/v1/msg/chats/' + grp.id + '/leave', { body: {} })).s === 200);
ok('ban: the apps are told', (await bob.call('/v1/msg/identity')).j.banned === true && !(await alice.call('/v1/msg/identity')).j.banned);
ok('ban: others are not affected', (await alice.post(dm.id, { text: 'still fine' })).s === 200);
ok('ban: lift it', (await api(ADMIN, '/v1/msg/admin/bans/bob/lift', { body: {} })).s === 200 && (await api(ADMIN, '/v1/msg/admin/bans')).j.bans.length === 0);
ok('ban: bob sends again', (await bob.post(dm.id, { text: 'sorry' })).s === 200);
ok('ban: lifting twice says so', (await api(ADMIN, '/v1/msg/admin/bans/bob/lift', { body: {} })).s === 404);
ok('ban and unban are in the audit log', (await db.prepare("SELECT COUNT(*) n FROM admin_audit WHERE action IN ('msg-ban', 'msg-unban') AND target = 'bob'").first()).n === 2);

/* ---------- the /app page ---------- */
const page = await api(null, '/app');
ok('/app: carries the shared crypto as window.CompassE2E', page.s === 200 && page.j.includes(E2E_PAGE) && page.j.includes('window.CompassE2E = Object.freeze'));
ok('/app: the microphone may record there (voice messages), nowhere else', /microphone=\(self\)/.test(page.h.get('permissions-policy')) && /microphone=\(\)/.test((await api(null, '/admin')).h.get('permissions-policy')));
ok('/app: has the Messages section', page.j.includes('bh-web-messages (start)') && page.j.includes('function wmRender'));

await mf.dispose();
console.log(fails ? '\n' + fails + ' of ' + n + ' failed' : '\nall ' + n + ' passed'); process.exit(fails ? 1 : 0);
