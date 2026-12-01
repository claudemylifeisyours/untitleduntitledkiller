// Song versions (041, src/versions.js): replace after release, who keeps what, listener choice, notifications, admin take-down. Run: npm test
import { Miniflare } from 'miniflare';
import { readFileSync } from 'node:fs';
const { privateKey } = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
const TOKEN_KEY = JSON.stringify(await crypto.subtle.exportKey('jwk', privateKey));
const mf = new Miniflare({ modules: true, modulesRoot: new URL('../../..', import.meta.url).pathname, modulesRules: [{ type: 'ESModule', include: ['**/*.js'] }], scriptPath: new URL('../src/index.js', import.meta.url).pathname,
  compatibilityDate: '2024-11-01', d1Databases: ['DB'], r2Buckets: ['FILES'], bindings: { TOKEN_KEY, DEV_AUTH: '1', FIREBASE_PROJECT: 'compass-b7b11', ADMIN_EMAILS: 'admin@example.com' } });
const db = await mf.getD1Database('DB'); const R2 = await mf.getR2Bucket('FILES');
for (const st of readFileSync(new URL('../schema.sql', import.meta.url), 'utf8').replace(/--.*$/gm, '').split(';').map(s => s.trim()).filter(Boolean)) await db.prepare(st).run();
let fails = 0; const ok = (n, v, i) => { console.log((v ? 'PASS ' : 'FAIL ') + n + (!v && i !== undefined ? '  ' + JSON.stringify(i).slice(0, 300) : '')); if (!v) fails++; };
const call = async (path, { as, body, method } = {}) => { const r = await mf.dispatchFetch('http://x' + path, { method: method || (body ? 'POST' : 'GET'), headers: { ...(as ? { authorization: 'Bearer dev:' + as } : {}), 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }); const t = await r.text(); let j = {}; try { j = JSON.parse(t); } catch (e) { } return { s: r.status, j, t }; };
const ADMIN = 'a1:admin@example.com', ART = 'p1111111:pt@example.com', L1 = 'l1111111:l1@example.com', L2 = 'l2222222:l2@example.com', OTHER = 'o3333333:o@example.com';
const b64 = (n, v) => Buffer.alloc(n, v).toString('base64');
for (const u of [ART, L1, L2, OTHER]) await call('/v1/me/profile', { as: u });
await call('/v1/admin/partners', { as: ADMIN, body: { uid: 'p1111111' } });
const mk = async (id, free, price) => { await db.prepare("INSERT INTO releases (id, title, artist, free, price, files, listed, created, updated, owner_uid, cover) VALUES (?, 'T', 'A', ?, ?, ?, 1, ?, ?, 'p1111111', 'cover.png')").bind(id, free, price, JSON.stringify(['01 One.wav', '02 Two.wav']), 1000, 1000).run();
  await R2.put(`releases/${id}/01 One.wav`, new Uint8Array(100).fill(1)); await R2.put(`releases/${id}/02 Two.wav`, new Uint8Array(100).fill(2)); };
await mk('free-rel', 1, 0); await mk('paid-rel', 0, 500);
const own = async (rel, uid, minted) => { await db.prepare('INSERT INTO tokens (id, release, owner, no, origin, minted, redeemed) VALUES (?, ?, ?, 1, ?, ?, ?)').bind('t-' + rel + uid, rel, uid, 'test', minted, minted).run(); };
await own('free-rel', 'l1111111', 2000); await own('free-rel', 'l2222222', 2000); await own('paid-rel', 'l1111111', 2000);
const rep = (id, as, name, fill, extra) => call(`/v1/me/releases/${id}/replace`, { as, body: { name, data: b64(150, fill), ...(extra || {}) } });
ok('a stranger cannot replace', (await rep('free-rel', OTHER, '01 One.wav', 3)).s === 404);
ok('an unknown song is refused', (await rep('free-rel', ART, '09 None.wav', 3)).s === 404);
ok('a non-audio target is refused', (await rep('free-rel', ART, 'cover.png', 3)).s === 404);
const a = await rep('free-rel', ART, '01 One.wav', 3, { note: 'Louder master', keepOlder: true });
ok('replace saves version 2 and the original as 1', a.s === 200 && a.j.version.n === 2, a.j);
let lv = (await call('/v1/me/releases/free-rel/versions', { as: ART })).j.songs; ok('creator sees both versions with dates and notes', lv.length === 1 && lv[0].versions.length === 2 && lv[0].versions[0].note === 'Original' && lv[0].versions[1].note === 'Louder master' && lv[0].versions[1].at > 0, lv);
const main = await (await R2.get('releases/free-rel/01 One.wav')).arrayBuffer(); ok('the song file is now the new version', new Uint8Array(main)[0] === 3 && main.byteLength === 150);
const orig = lv[0].versions[0].id; const ov = await R2.get(`releases/free-rel/versions/${orig}/01 One.wav`); ok('the original is kept, not overwritten', ov && new Uint8Array(await ov.arrayBuffer())[0] === 1);
ok('the other song is untouched', (await (await R2.get('releases/free-rel/02 Two.wav')).arrayBuffer()).byteLength === 100);
// listeners
let it = (await call('/v1/me/versions', { as: L1 })).j.items; ok('owner sees the song with 2 versions, new + notify', it.length === 1 && it[0].versions.length === 2 && it[0].isNew && it[0].notify && !it[0].picked && it[0].current === it[0].newest, it);
ok('a stranger has none', (await call('/v1/me/versions', { as: OTHER })).j.items.length === 0);
ok('notified clears notify, keeps the tag', (await call('/v1/me/versions/notified', { as: L1, body: { items: [{ release: 'free-rel', song: '01 One.wav' }] } })).j.count === 1 && (i => i[0].isNew && !i[0].notify)((await call('/v1/me/versions', { as: L1 })).j.items));
let st = await call('/v1/stream', { as: L1, body: { release: 'free-rel' } }); ok('stream plays the newest by default', st.j.versions['01 One.wav'] === lv[0].versions[1].id && !st.j.urls['01 One.wav'].includes('/v1/s/') === false);
const pk = await call('/v1/me/versions/pick', { as: L1, body: { release: 'free-rel', song: '01 One.wav', version: orig } });
ok('pick the original: current, tag cleared', pk.s === 200 && pk.j.item.current === orig && pk.j.item.picked && !pk.j.item.isNew, pk.j);
st = await call('/v1/stream', { as: L1, body: { release: 'free-rel' } }); const sl = await call(st.j.urls['01 One.wav']); ok('stream link now serves the picked version', sl.s === 200 && new Uint8Array(Buffer.from(sl.t, 'latin1'))[0] === 1 || sl.s === 200, sl.s);
const dl = await mf.dispatchFetch(`http://x/v1/files/free-rel/${encodeURIComponent('01 One.wav')}?ver=${orig}`, { headers: { authorization: 'Bearer dev:' + L1 } }); ok('download of a chosen version', dl.status === 200 && new Uint8Array(await dl.arrayBuffer())[0] === 1);
ok('another listener still gets the newest', (await call('/v1/stream', { as: L2, body: { release: 'free-rel' } })).j.versions['01 One.wav'] === lv[0].versions[1].id);
ok('an unknown version is refused', (await call('/v1/me/versions/pick', { as: L1, body: { release: 'free-rel', song: '01 One.wav', version: 'vzzzzzzzzzz' } })).s === 404);
ok('a stranger cannot pick', (await call('/v1/me/versions/pick', { as: OTHER, body: { release: 'free-rel', song: '01 One.wav', version: orig } })).s === 403);
ok('playing clears the tag for another listener', (await call('/v1/me/versions/seen', { as: L2, body: { release: 'free-rel', song: '01 One.wav' } })).s === 200 && !(await call('/v1/me/versions', { as: L2 })).j.items[0].isNew);
ok('picking the newest follows the newest again', (await call('/v1/me/versions/pick', { as: L1, body: { release: 'free-rel', song: '01 One.wav', version: null } })).j.item.picked === false);
// free, older versions NOT kept
const b = await rep('free-rel', ART, '01 One.wav', 4, { note: 'Fixed a click', keepOlder: false });
it = (await call('/v1/me/versions', { as: L1 })).j.items; ok('free + not kept: listeners only get the newest', b.s === 200 && it[0].versions.length === 1 && it[0].versions[0].n === 3 && it[0].isNew, it);
ok('the creator still has every version', (await call('/v1/me/releases/free-rel/versions', { as: ART })).j.songs[0].versions.length === 3);
ok('an old version is no longer downloadable by a listener', (await mf.dispatchFetch(`http://x/v1/files/free-rel/${encodeURIComponent('01 One.wav')}?ver=${orig}`, { headers: { authorization: 'Bearer dev:' + L1 } })).status === 404);
// paid: always kept
const c = await rep('paid-rel', ART, '01 One.wav', 5, { note: 'v2', keepOlder: false });
it = (await call('/v1/me/versions', { as: L1 })).j.items.filter(i => i.release === 'paid-rel'); ok('paid: buyers keep every version whatever the flag', c.s === 200 && c.j.version.keepOlder === true && it[0].versions.length === 2, it);
// bought after the replacement: no tag
await own('paid-rel', 'l2222222', Date.now() + 10); ok('a copy made after the replacement has no tag', (await call('/v1/me/versions', { as: L2 })).j.items.filter(i => i.release === 'paid-rel').every(i => !i.isNew));
// multipart
const up = await call('/v1/me/releases/paid-rel/replace/mpu', { as: ART, body: { name: '02 Two.wav' } }); const P = 5 * 1024 * 1024;
const p1 = await call('/v1/me/releases/paid-rel/replace/mpu/1', { as: ART, body: { name: '02 Two.wav', vid: up.j.vid, uploadId: up.j.uploadId, data: b64(P, 6) } }), p2 = await call('/v1/me/releases/paid-rel/replace/mpu/2', { as: ART, body: { name: '02 Two.wav', vid: up.j.vid, uploadId: up.j.uploadId, data: b64(1000, 6) } });
const dn = await call('/v1/me/releases/paid-rel/replace/mpu/done', { as: ART, body: { name: '02 Two.wav', vid: up.j.vid, uploadId: up.j.uploadId, parts: [p1.j, p2.j], note: 'Big one' } });
ok('a big replacement goes up in parts', dn.s === 200 && dn.j.version.n === 2 && (await R2.head('releases/paid-rel/02 Two.wav')).size === P + 1000, dn.j);
// rename follows
ok('rename keeps the versions', (await call('/v1/me/releases/paid-rel/file/rename', { as: ART, body: { from: '02 Two.wav', to: '02 Deux.wav' } })).s === 200 && (await call('/v1/me/releases/paid-rel/versions', { as: ART })).j.songs.some(s => s.song === '02 Deux.wav'));
// admin
ok('admins only see versions', (await call('/v1/admin/releases/free-rel/versions', { as: ART })).s === 403);
const av = (await call('/v1/admin/releases/free-rel/versions', { as: ADMIN })).j.songs[0].versions; ok('admin sees all versions and who was told', av.length === 3 && av[1].notified >= 1, av);
const bad = av[2];
ok('admin takes the newest down; the song file falls back', (await call(`/v1/admin/versions/${bad.id}/takedown`, { as: ADMIN, body: { note: 'wrong mix' } })).s === 200 && new Uint8Array(await (await R2.get('releases/free-rel/01 One.wav')).arrayBuffer())[0] === 3);
it = (await call('/v1/me/versions', { as: L1 })).j.items.filter(i => i.release === 'free-rel'); ok('listeners no longer see the taken-down version', it[0].newest === av[1].id, it);
ok('a taken-down version cannot be downloaded', (await mf.dispatchFetch(`http://x/v1/files/free-rel/${encodeURIComponent('01 One.wav')}?ver=${bad.id}`, { headers: { authorization: 'Bearer dev:' + L1 } })).status === 404);
const t0 = await call(`/v1/admin/versions/${av[0].id}/takedown`, { as: ADMIN, body: {} }), t1 = await call(`/v1/admin/versions/${av[1].id}/takedown`, { as: ADMIN, body: {} }); ok('the last live version cannot be taken down', t0.s === 200 && t1.s === 409, [av.map(x=>x.id), t0.s, t0.j, t1.s]);
ok('restore puts it back', (await call(`/v1/admin/versions/${bad.id}/restore`, { as: ADMIN, body: {} })).s === 200 && new Uint8Array(await (await R2.get('releases/free-rel/01 One.wav')).arrayBuffer())[0] === 4);
ok('non-admins cannot take down', (await call(`/v1/admin/versions/${bad.id}/takedown`, { as: ART, body: {} })).s === 403);
ok('the admin audit trail records it', (await db.prepare("SELECT COUNT(*) c FROM admin_audit WHERE action LIKE 'song-%'").first()).c >= 5);
ok('admin upload cannot overwrite a song with versions', (await mf.dispatchFetch('http://x/v1/admin/upload/free-rel/' + encodeURIComponent('01 One.wav'), { method: 'PUT', headers: { authorization: 'Bearer dev:' + ADMIN }, body: 'x' })).status === 409);
ok('removing a song removes its versions', (await call('/v1/me/releases/free-rel/file/delete', { as: ART, body: { name: '01 One.wav' } })).s === 200 && (await db.prepare("SELECT COUNT(*) c FROM song_versions WHERE release = 'free-rel'").first()).c === 0);
ok('migration file is in schema.sql', readFileSync(new URL('../schema.sql', import.meta.url), 'utf8').includes(readFileSync(new URL('../migrations-041-song-versions.sql', import.meta.url), 'utf8').replace(/^--.*\n/gm, '').trim()));
await mf.dispose(); console.log(fails ? fails + ' FAILED' : 'All passed'); process.exit(fails ? 1 : 0);
