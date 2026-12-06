// Activity status (bh-presence, migration 035): report, read on a profile, hidden, expiry, rate limit, input checks, admin.
// Run: node test/presence.mjs
import { Miniflare } from 'miniflare';
import { readFileSync } from 'node:fs';

const { privateKey } = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
const TOKEN_KEY = JSON.stringify(await crypto.subtle.exportKey('jwk', privateKey));
const mk = async extra => { const mf = new Miniflare({ modules: true, modulesRoot: new URL('../../..', import.meta.url).pathname, modulesRules: [{ type: 'ESModule', include: ['**/*.js'] }], scriptPath: new URL('../src/index.js', import.meta.url).pathname, compatibilityDate: '2025-06-01',
  d1Databases: ['DB'], r2Buckets: ['FILES'], durableObjects: { CHATS: 'ChatRoom', HUBS: 'DeviceHub' }, bindings: { TOKEN_KEY, DEV_AUTH: '1', FIREBASE_PROJECT: 'compass-b7b11', ADMIN_EMAILS: 'admin@example.com', ...extra } });
  const db = await mf.getD1Database('DB'); for (const st of readFileSync(new URL('../schema.sql', import.meta.url), 'utf8').replace(/--.*$/gm, '').split(';').map(s => s.trim()).filter(Boolean)) await db.prepare(st).run(); return { mf, db }; };
const { mf, db } = await mk({});
let fails = 0, n = 0; const ok = (name, v, extra) => { n++; console.log((v ? 'PASS ' : 'FAIL ') + name); if (!v) { fails++; if (extra !== undefined) console.log('   ', JSON.stringify(extra).slice(0, 500)); } };
const mkApi = mf => async (as, path, { method, body, raw, type } = {}) => {
  const r = await mf.dispatchFetch('http://x' + path, { method: method || (body !== undefined || raw !== undefined ? 'POST' : 'GET'), headers: { ...(as ? { authorization: 'Bearer dev:' + as } : {}), 'content-type': type || 'application/json' }, body: raw !== undefined ? raw : body !== undefined ? JSON.stringify(body) : undefined });
  const ct = r.headers.get('content-type') || ''; return { s: r.status, j: ct.includes('json') ? await r.json() : null, t: ct.includes('json') ? '' : await r.text() };
};
const api = mkApi(mf);
const A = 'alice001:alice@example.com', B = 'bob00001:bob@example.com', C = 'cara0001:cara@example.com', ADM = 'adm00001:admin@example.com';
for (const [uid, h, name] of [['alice001', 'alice', 'Alice'], ['bob00001', 'bob', 'Bob'], ['cara0001', 'cara', 'Cara']]) await db.prepare('INSERT INTO profiles (uid, handle, name, joined) VALUES (?, ?, ?, ?)').bind(uid, h, name, Date.now()).run();
await db.prepare("UPDATE profiles SET private = 1 WHERE uid = 'cara0001'").run();
const act = async (viewer, h) => (await api(viewer, '/v1/u/' + h)).j.profile.activity;
const row = uid => db.prepare('SELECT * FROM presence WHERE uid = ?').bind(uid).first();

ok('migration file is in schema.sql', readFileSync(new URL('../schema.sql', import.meta.url), 'utf8').includes(readFileSync(new URL('../migrations-035-presence.sql', import.meta.url), 'utf8').trim()));
ok('signed out is refused', (await api(null, '/v1/me/presence')).s === 401 && (await api(null, '/v1/me/presence', { body: { kind: 'online' } })).s === 401);
ok('nothing reported: no activity on the profile', (await act(B, 'alice')) === undefined);
const r1 = await api(A, '/v1/me/presence', { body: { kind: 'creator', project: 'The Master Plan', song: 'Night Drive', artist: 'sxteen ways', dev: 'desktop' } });
ok('a report is stored', r1.s === 200 && r1.j.stored === true, r1);
let a = await act(B, 'alice');
ok('bob sees online, the activity, the project and the song', a && a.online === true && a.kind === 'creator' && a.project === 'The Master Plan' && a.song === 'Night Drive' && a.artist === 'sxteen ways' && a.playing === true, a);
ok('a signed-out visitor sees it too (everyone who opens the profile)', (await api(null, '/v1/u/alice')).j.profile.activity.online === true);
ok('your own profile shows it', (await act(A, 'alice')).online === true);
await api(A, '/v1/posts', { body: { text: 'hello' } });
{ const f = await api(B, '/v1/u/alice/posts'); ok('the post author gets a dot', f.s === 200 && f.j.posts.length > 0 && f.j.posts[0].author.online === true, f.j); }
{ const f = await api(B, '/v1/u/alice/posts'), x = f.j.posts[0].author.activity; ok('the post author also carries what they are doing (same privacy as the profile: project, song, artist, kind)', !!x && x.kind === 'creator' && x.project === 'The Master Plan' && x.song === 'Night Drive' && x.artist === 'sxteen ways' && x.online === undefined, x); }
const r2 = await api(A, '/v1/me/presence', { body: { kind: 'store', dev: 'desktop' } });
a = await act(B, 'alice'); ok('a change replaces everything: no project or song left', r2.s === 200 && a.kind === 'store' && !('project' in a) && !('song' in a) && !('playing' in a), a);
await api(A, '/v1/me/presence', { body: { kind: 'library', song: 'Only a song', artist: 'x', dev: 'web' } });
a = await act(B, 'alice'); ok('a song counts as playing', a.song === 'Only a song' && a.playing === true && a.artist === 'x');
await api(A, '/v1/me/presence', { body: { kind: 'library', artist: 'orphan artist', playing: true, dev: 'web' } });
a = await act(B, 'alice'); ok('an artist without a song is dropped; playing alone is kept', a.playing === true && !('artist' in a) && !('song' in a), a);

/* expiry: after 2 minutes without a heartbeat only "last active" is left */
await api(A, '/v1/me/presence', { body: { kind: 'creator', project: 'Secret Plan', song: 'S', dev: 'desktop' } });
await db.prepare("UPDATE presence SET at = ? WHERE uid = 'alice001'").bind(Date.now() - 121e3).run();
a = await act(B, 'alice'); ok('after 2 minutes: offline, only the last active time', a.online === false && typeof a.at === 'number' && Object.keys(a).sort().join() === 'at,online', a);
ok('and the post dot is gone', !(await api(B, '/v1/u/alice/posts')).j.posts.some(p => p.author.online));
await db.prepare("UPDATE presence SET at = ? WHERE uid = 'alice001'").bind(Date.now() - 119e3).run();
ok('just under 2 minutes is still online', (await act(B, 'alice')).online === true);
await db.prepare("UPDATE presence SET at = ? WHERE uid = 'alice001'").bind(Date.now() - 31 * 864e5).run();
ok('older than 30 days: nothing', (await act(B, 'alice')) === undefined);
{ const { presenceCleanup } = await import('../src/presence.js'); await db.prepare("UPDATE presence SET at = ? WHERE uid = 'alice001'").bind(Date.now() - 600e3).run();
  await presenceCleanup({ DB: db }); const r = await row('alice001'); ok('hourly cleanup: expired project and song are erased, last active stays', r.project === '' && r.song === '' && r.live === 0 && r.at > 0, r); }

/* bye */
await api(A, '/v1/me/presence', { body: { kind: 'library', dev: 'desktop' } });
await api(A, '/v1/me/presence', { body: { bye: true, dev: 'web' } });
ok('bye from another device does not take the computer offline', (await act(B, 'alice')).online === true);
await api(A, '/v1/me/presence', { body: { bye: true, dev: 'desktop' } });
a = await act(B, 'alice'); ok('bye from the last device: last active just now', a.online === false && Date.now() - a.at < 5000, a);

/* friends online (GET /v1/me/friends) */
await db.prepare("UPDATE presence SET live = 1, at = ?, kind = 'creator' WHERE uid = 'alice001'").bind(Date.now()).run(); // straight in the table: another report would use up the rate limit
for (const [x, y] of [['alice001', 'bob00001'], ['bob00001', 'alice001']]) await db.prepare("INSERT INTO follows (follower, followee, at, state) VALUES (?, ?, ?, 'ok')").bind(x, y, Date.now()).run();
{ const f = (await api(B, '/v1/me/friends')).j, al = f.friends.find(x => x.handle === 'alice'); ok('friends list: alice online with her activity, count 1', al && al.online === true && al.activity && al.activity.kind === 'creator' && f.online === 1, f); }
/* hidden */
await api(A, '/v1/me/presence', { body: { kind: 'creator', project: 'Hidden Soon', song: 'Gone Song', dev: 'desktop' } });
const h1 = await api(A, '/v1/me/presence', { method: 'PUT', body: { hidden: true } });
ok('hiding: ok and says hidden', h1.s === 200 && h1.j.hidden === true && h1.j.activity === null, h1);
{ const f = (await api(B, '/v1/me/friends')).j, al = f.friends.find(x => x.handle === 'alice'); ok('friends list: hidden means not online, no activity', al && al.online === false && !al.activity && f.online === 0, f); }
await db.prepare("DELETE FROM follows WHERE follower IN ('alice001', 'bob00001') AND followee IN ('alice001', 'bob00001')").run();
ok('hidden: the profile has no activity at all', (await act(B, 'alice')) === undefined && !JSON.stringify((await api(B, '/v1/u/alice')).j).includes('activity'));
{ const r = await row('alice001'); ok('hidden: nothing is left in the database', r.hidden === 1 && r.at === 0 && r.project === '' && r.song === '' && r.live === 0, r); }
const r3 = await api(A, '/v1/me/presence', { body: { kind: 'creator', project: 'Leak', song: 'Leak song', dev: 'desktop' } });
ok('hidden: a report is accepted but nothing is stored', r3.s === 200 && r3.j.stored === false && r3.j.hidden === true, r3);
{ const r = await row('alice001'); ok('hidden: still no project, song or time', r.project === '' && r.song === '' && r.at === 0, r); }
ok('hidden: no dot on posts', !(await api(B, '/v1/u/alice/posts')).j.posts.some(p => p.author.online));
ok('GET shows the switch', (await api(A, '/v1/me/presence')).j.hidden === true);
await api(A, '/v1/me/presence', { method: 'PUT', body: { hidden: false } });
ok('on again: nothing until the next report', (await act(B, 'alice')) === undefined);
await api(A, '/v1/me/presence', { body: { kind: 'online', dev: 'web' } });
ok('on again: shows again', (await act(B, 'alice')).online === true);

/* private profiles, blocks */
await api(C, '/v1/me/presence', { body: { kind: 'library', dev: 'web' } });
ok('a private profile gives strangers no activity', (await api(B, '/v1/u/cara')).j.profile.activity === undefined && (await api(C, '/v1/u/cara')).j.profile.activity.online === true);
await db.prepare("INSERT INTO follows (follower, followee, at, state) VALUES ('bob00001', 'cara0001', ?, 'ok')").bind(Date.now()).run();
ok('an approved follower sees it', (await api(B, '/v1/u/cara')).j.profile.activity.online === true);
await db.prepare("INSERT INTO blocks (uid, blocked, at) VALUES ('bob00001', 'alice001', ?)").bind(Date.now()).run();
ok('someone you blocked: no activity', (await api(B, '/v1/u/alice')).j.profile.activity === undefined);
await db.prepare('DELETE FROM blocks').run();

/* inputs */
const bad = async (b, why) => { const r = await api(A, '/v1/me/presence', { body: b }); ok('refused: ' + why, r.s === 400, r); };
await bad({ kind: 'hacking' }, 'unknown kind'); await bad({ kind: 'online', dev: 'tv' }, 'unknown device'); await bad({ kind: 'online', song: 5 }, 'song not text'); await bad({ kind: 'online', playing: 'yes' }, 'playing not boolean'); await bad([1], 'a list'); await bad({}, 'no kind');
ok('refused: hidden not a boolean', (await api(A, '/v1/me/presence', { method: 'PUT', body: { hidden: 'yes' } })).s === 400);
await api(A, '/v1/me/presence', { body: { kind: 'creator', project: 'P'.repeat(300), song: '  Line\none\u0000‮  two  ', artist: 'A'.repeat(300), dev: 'web' } });
a = await act(B, 'alice'); ok('caps (60/80/60) and plain text: control and direction characters removed', a.project.length === 60 && a.song === 'Line one two' && a.artist.length === 60, a);
await api(A, '/v1/me/presence', { body: { kind: 'creator', project: '<img src=x onerror=alert(1)>', dev: 'web' } });
ok('markup is only text (the apps escape it)', (await act(B, 'alice')).project === '<img src=x onerror=alert(1)>');
{ const r = await mf.dispatchFetch('http://x/v1/me/presence', { method: 'POST', headers: { authorization: 'Bearer dev:' + A, 'content-type': 'application/json' }, body: JSON.stringify({ kind: 'online', project: 'x'.repeat(5000) }) }); ok('a body over 2 KB is refused', r.status === 413); }
{ const r = await mf.dispatchFetch('http://x/v1/me/presence', { method: 'POST', headers: { authorization: 'Bearer dev:' + A }, body: '{nope' }); ok('bad JSON is a 400', r.status === 400); }
ok('other methods are refused', (await api(A, '/v1/me/presence', { method: 'DELETE' })).s === 405);

/* rate limit: 30 a minute, per person */
{ let last; for (let i = 0; i < 40; i++) last = await api(B, '/v1/me/presence', { body: { kind: 'online', dev: 'web' } }); ok('rate limit: the 40th report in a minute gets 429', last.s === 429, last); ok('and it is per person', (await api(C, '/v1/me/presence', { body: { kind: 'online', dev: 'web' } })).s === 200); }

/* before migration 035 nothing breaks */
{ const E = await mk({}); await E.db.prepare('DROP TABLE presence').run(); await E.db.prepare('INSERT INTO profiles (uid, handle, name, joined) VALUES (?, ?, ?, ?)').bind('alice001', 'alice', 'Alice', Date.now()).run();
  const a0 = mkApi(E.mf); ok('no table: profile still loads, no activity', (await a0(B, '/v1/u/alice')).s === 200 && (await a0(B, '/v1/u/alice')).j.profile.activity === undefined);
  ok('no table: reports say not available (503)', (await a0(A, '/v1/me/presence', { body: { kind: 'online' } })).s === 503);
  ok('no table: posts still load', (await a0(B, '/v1/u/alice/posts')).s === 200);
  { const r = await a0(ADM, '/v1/admin/presence'); ok('no table: the admin page says apply 035', r.s === 500 && /035/.test(r.j.error), r); }
  ok('no table: status says 035 not applied', (await a0(ADM, '/v1/admin/status')).j.migrations['035'] === false); await E.mf.dispose(); }

/* admin */
ok('status: 035 applied', (await api(ADM, '/v1/admin/status')).j.migrations['035'] === true);
ok('admin routes refuse everyone else', (await api(A, '/v1/admin/presence')).s === 403 && (await api(A, '/v1/admin/presence/clear', { body: { uid: 'bob00001' } })).s === 403 && (await api(A, '/v1/admin/presence/hide', { body: { uid: 'bob00001', hidden: true } })).s === 403 && (await api(null, '/v1/admin/presence')).s === 401);
await api(A, '/v1/me/presence', { body: { kind: 'editing', project: 'Admin sees', song: 'Admin song', artist: 'Art', dev: 'desktop' } });
let L = await api(ADM, '/v1/admin/presence');
ok('admin list: online first, with handle, activity and totals', L.s === 200 && L.j.totals.online >= 1 && L.j.rows[0].online === true && L.j.rows.some(r => r.handle === 'alice' && r.kind === 'editing' && r.project === 'Admin sees' && r.song === 'Admin song' && r.dev === 'desktop' && r.hidden === false && r.adminHidden === false), L.j);
L = await api(ADM, '/v1/admin/presence?q=@ali'); ok('admin search by @username part', L.j.rows.length === 1 && L.j.rows[0].handle === 'alice', L.j);
L = await api(ADM, '/v1/admin/presence?q=bob00001'); ok('admin search by account ID', L.j.rows.length === 1 && L.j.rows[0].handle === 'bob', L.j);
const cl = await api(ADM, '/v1/admin/presence/clear', { body: { handle: 'alice' } });
ok('admin clear: erases the activity and last active', cl.s === 200 && (await act(B, 'alice')) === undefined && (await row('alice001')).project === '');
await api(A, '/v1/me/presence', { body: { kind: 'online', dev: 'web' } });
const hd = await api(ADM, '/v1/admin/presence/hide', { body: { uid: 'alice001', hidden: true } });
ok('admin force-hide: hides at once', hd.s === 200 && (await act(B, 'alice')) === undefined);
ok('force-hidden: reports store nothing', (await api(A, '/v1/me/presence', { body: { kind: 'creator', project: 'No', dev: 'web' } })).j.stored === false && (await row('alice001')).project === '');
ok('the person is told an admin hid it', (await api(A, '/v1/me/presence')).j.adminHidden === true);
await api(A, '/v1/me/presence', { method: 'PUT', body: { hidden: false } }); await api(A, '/v1/me/presence', { body: { kind: 'online', dev: 'web' } });
ok('the person cannot switch it back on', (await act(B, 'alice')) === undefined);
await api(ADM, '/v1/admin/presence/hide', { body: { uid: 'alice001', hidden: false } }); await api(A, '/v1/me/presence', { body: { kind: 'online', dev: 'web' } });
ok('admin allow: works again', (await act(B, 'alice')).online === true);
ok('admin: bad input', (await api(ADM, '/v1/admin/presence/hide', { body: { uid: 'alice001' } })).s === 400 && (await api(ADM, '/v1/admin/presence/clear', { body: { handle: 'nobody' } })).s === 404 && (await api(ADM, '/v1/admin/presence/clear', { body: { uid: 'a b' } })).s === 404);
{ const au = await api(ADM, '/v1/admin/audit'); ok('admin changes are in the audit log', ['presence.clear', 'presence.hide', 'presence.allow'].every(k => JSON.stringify(au.j).includes(k)), au.j); }

/* deleting a profile removes it */
await api(A, '/v1/me/profile', { method: 'DELETE' }); ok('profile deleted: the presence row goes too', !(await row('alice001')));
console.log(fails ? fails + ' of ' + n + ' failed' : 'all ' + n + ' passed'); await mf.dispose(); process.exit(fails ? 1 : 0);
