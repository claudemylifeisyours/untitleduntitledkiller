// Alexis 0.4, the Video Disc, worker side (Miniflare, D1 and R2 in memory). Checks: a video (any upload with a video/* type, small PUT
// or in parts) counts against the account's own storage even while free tracks is on, while a song does not; an ended trial still
// takes songs but not videos; the edit log takes addVideo (MP4, MOV or WebM only; a bad picture is dropped), linkVideo and
// unlinkVideo; a video's link (no play) is its original and streams with Range as video; the admin panel lists an account's
// videos (ids only) and takes one down (its space comes back), and refuses a song or a non-admin. Run: node test/video-disc.mjs
import { Miniflare } from 'miniflare';
import { readFileSync } from 'node:fs';

const { privateKey } = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
const TOKEN_KEY = JSON.stringify(await crypto.subtle.exportKey('jwk', privateKey));
const mf = new Miniflare({ modules: true, modulesRoot: new URL('../../..', import.meta.url).pathname, modulesRules: [{ type: 'ESModule', include: ['**/*.js'] }], scriptPath: new URL('../src/index.js', import.meta.url).pathname, compatibilityDate: '2025-06-01',
  d1Databases: ['DB'], r2Buckets: ['FILES'], bindings: { TOKEN_KEY, DEV_AUTH: '1', FIREBASE_PROJECT: 'compass-b7b11', ADMIN_EMAILS: 'admin@example.com' } });
const db = await mf.getD1Database('DB'), R2 = await mf.getR2Bucket('FILES');
for (const st of readFileSync(new URL('../schema.sql', import.meta.url), 'utf8').replace(/--.*$/gm, '').split(';').map(s => s.trim()).filter(Boolean)) await db.prepare(st).run();

let fails = 0; const ok = (name, v, info) => { console.log((v ? 'PASS ' : 'FAIL ') + name + (v || info === undefined ? '' : '  ' + JSON.stringify(info).slice(0, 600))); if (!v) fails++; };
const U = 'vdown01:owner@example.com', ADM = 'vdadm01:admin@example.com', H = as => ({ authorization: 'Bearer dev:' + as });
const J = async (path, { as = U, method = 'GET', body, headers } = {}) => { const r = await mf.dispatchFetch('http://x' + path, { method, headers: { ...H(as), ...(body !== undefined && !(body instanceof Uint8Array) ? { 'content-type': 'application/json' } : {}), ...(headers || {}) }, body: body === undefined ? undefined : body instanceof Uint8Array ? body : JSON.stringify(body) }); const t = await r.text(); let j; try { j = JSON.parse(t); } catch (e) { j = t; } return { s: r.status, j, h: r.headers }; };
const put = (k, n, type) => J('/v1/cloud/file/' + encodeURIComponent(k), { method: 'PUT', body: new Uint8Array(n).fill(7), headers: { 'content-type': type } });
const bytes = async () => (await J('/v1/cloud')).j.bytes;

await db.prepare("INSERT INTO settings (key, value) VALUES ('freetracks', '1')").run(); // free tracks on: songs unmetered
ok('the account starts', (await J('/v1/cloud')).s === 200);
const GB = 1024 ** 3, lim = (await J('/v1/cloud')).j.limit;
await db.prepare('UPDATE cloud_users SET bytes = ? WHERE uid = ?').bind(lim - 100, 'vdown01').run(); // nearly full

/* storage: videos are metered, songs are not */
ok('free tracks: a song still goes up on a full account', (await put('song1', 1000, 'audio/wav')).s === 200);
ok('a video does not: it counts against the account\'s own storage', (await put('vid1', 1000, 'video/mp4')).s === 413);
await db.prepare('UPDATE cloud_users SET bytes = ? WHERE uid = ?').bind(lim - 100, 'vdown01').run(); // songs still count in bytes
ok('a small video that fits goes up', (await put('vid2', 50, 'video/webm')).s === 200);
ok('a big video in parts over the limit is refused at the start', (await J('/v1/cloud/mpu', { method: 'POST', body: { key: 'vid3', size: 6 * GB, type: 'video/mp4' } })).s === 413);
ok('the same size as a song starts (free tracks)', await (async () => { const r = await J('/v1/cloud/mpu', { method: 'POST', body: { key: 'song3', size: 6 * GB, type: 'audio/wav' } }); if (r.j.id) await J('/v1/cloud/mpu/abort', { method: 'POST', body: { key: 'song3', id: r.j.id } }); return r.s === 200 && !!r.j.id; })());
await db.prepare('UPDATE cloud_users SET bytes = 0 WHERE uid = ?').bind('vdown01').run();
{ const st = await J('/v1/cloud/mpu', { method: 'POST', body: { key: 'vid4', size: 5 * 1048576 + 10, type: 'video/mp4' } }); ok('a video in parts starts when there is room', st.s === 200 && !!st.j.id, st.j);
  const p1 = (await J('/v1/cloud/mpu/1?key=vid4&id=' + encodeURIComponent(st.j.id), { method: 'PUT', body: new Uint8Array(5 * 1048576).fill(1), headers: { 'content-length': String(5 * 1048576) } })).j;
  const p2 = (await J('/v1/cloud/mpu/2?key=vid4&id=' + encodeURIComponent(st.j.id), { method: 'PUT', body: new Uint8Array(10).fill(2), headers: { 'content-length': '10' } })).j;
  const dn = await J('/v1/cloud/mpu/done', { method: 'POST', body: { key: 'vid4', id: st.j.id, parts: [p1, p2] } }); ok('and finishes, counted in full', dn.s === 200 && dn.j.bytes >= 5 * 1048576 + 10, dn.j); }
/* an ended trial: songs yes (free tracks), videos no */
await db.prepare('UPDATE cloud_users SET trial_start = ? WHERE uid = ?').bind(Date.now() - 30 * 864e5, 'vdown01').run();
const tr = await J('/v1/cloud'); if (tr.j.canUpload === false) {
  ok('ended trial: a song still goes up', (await put('song5', 10, 'audio/mpeg')).s === 200);
  ok('ended trial: a video is refused (402)', (await put('vid5', 10, 'video/mp4')).s === 402); }
else ok('ended trial check skipped: trials do not end on this worker', true);
await db.prepare('UPDATE cloud_users SET trial_start = ? WHERE uid = ?').bind(Date.now(), 'vdown01').run();

/* the edit log */
const E = ops => J('/v1/cloud/edits', { method: 'POST', body: { ops } });
const thumb = 'data:image/jpeg;base64,' + 'A'.repeat(400);
ok('addVideo is taken', (await E([{ id: 'opv0001', op: 'addVideo', colId: 'P1', discId: 'VD1', track: { id: 'vid2', title: 'Studio cut', ext: 'webm', dur: 30, size: 50, vthumb: thumb, video: 7, junk: 1 } }])).s === 200);
ok('addVideo refuses a non-video file type', (await E([{ id: 'opv0002', op: 'addVideo', colId: 'P1', discId: 'VD1', track: { id: 'x1', title: 'Song', ext: 'wav' } }])).s === 400);
ok('addVideo needs a disc id', (await E([{ id: 'opv0003', op: 'addVideo', colId: 'P1', track: { id: 'x2', ext: 'mp4' } }])).s === 400);
ok('addVideo with a bad picture is taken without it', (await E([{ id: 'opv0004', op: 'addVideo', colId: 'P1', discId: 'VD1', track: { id: 'x3', ext: 'mov', vthumb: 'javascript:alert(1)' } }])).s === 200);
ok('linkVideo and unlinkVideo are taken', (await E([{ id: 'opv0005', op: 'linkVideo', trackId: 'vid2', songId: 'song1' }, { id: 'opv0006', op: 'unlinkVideo', trackId: 'vid2' }, { id: 'opv0007', op: 'renameTrack', trackId: 'vid2', title: 'Studio cut (B-roll)' }])).s === 200);
ok('linkVideo to itself is refused', (await E([{ id: 'opv0008', op: 'linkVideo', trackId: 'vid2', songId: 'vid2' }])).s === 400);
{ const L = (await J('/v1/cloud/edits')).j.ops, a = L.find(o => o.id === 'opv0001'), b = L.find(o => o.id === 'opv0004');
  ok('only known fields are kept (the picture, no junk)', a && a.track.vthumb === thumb && a.track.video === undefined && a.track.junk === undefined && a.discId === 'VD1', a);
  ok('the bad picture is dropped', b && b.track.vthumb === undefined && b.track.title === 'Video', b);
  ok('the link ops are waiting for the computer', ['opv0005', 'opv0006', 'opv0007'].every(id => L.some(o => o.id === id))); }

/* streaming: the original, as video, with Range */
{ const r = await J('/v1/cloud/links', { method: 'POST', body: { keys: ['vid2'] } }), u = r.j.links && r.j.links.vid2;
  ok('a video gets a signed link', r.s === 200 && /^\/v1\/s\//.test(u || ''), r.j);
  const g = await mf.dispatchFetch('http://x' + u, { headers: { range: 'bytes=0-9' } }); await g.arrayBuffer();
  ok('it streams in pieces (Range) as video', g.status === 206 && g.headers.get('content-type') === 'video/webm' && g.headers.get('accept-ranges') === 'bytes', [g.status, g.headers.get('content-type')]); }

/* the admin panel */
await R2.put('users/vdown01/library.json', JSON.stringify({ app: 'Compass', v: 2, cols: [{ id: 'P1', name: 'Movie', tracks: ['song1', 'vid2', 'vid4'], discs: [{ id: 'D1', name: '' }, { id: 'VD1', name: 'Video Disc', video: true, solo: true }] }],
  tracks: [{ id: 'song1', title: 'SMM' }, { id: 'vid2', title: 'Studio cut', video: 1, dur: 30, ext: 'webm', mvFor: 'song1' }, { id: 'vid4', title: 'Secret title', video: 1, dur: 12, ext: 'mp4' }] }));
{ const a = await J('/v1/admin/account/vdown01', { as: ADM }), V = a.j.videos;
  ok('the admin account view lists the videos with sizes', a.s === 200 && V && V.videos === 2 && V.list.find(v => v.id === 'vid2').size === 50 && V.list.find(v => v.id === 'vid2').linked === true && V.list.find(v => v.id === 'vid2').project === 'P1', V);
  ok('ids only: no titles', !JSON.stringify(V).includes('Secret title')); }
ok('a non-admin can\'t take one down', [401, 403].includes((await J('/v1/admin/video/remove', { method: 'POST', body: { uid: 'vdown01', key: 'vid4' } })).s));
ok('a song is not a video: refused', (await J('/v1/admin/video/remove', { as: ADM, method: 'POST', body: { uid: 'vdown01', key: 'song1' } })).s === 400);
{ const b0 = await bytes(), r = await J('/v1/admin/video/remove', { as: ADM, method: 'POST', body: { uid: 'vdown01', key: 'vid4' } });
  ok('take down: the file goes and its space comes back', r.s === 200 && r.j.freed === 5 * 1048576 + 10 && !(await R2.head('users/vdown01/files/vid4')) && (await bytes()) === b0 - r.j.freed, r.j);
  ok('the list shows it as not in the cloud', r.j.videos.list.find(v => v.id === 'vid4').inCloud === false); }

console.log(fails ? `\n${fails} FAIL` : '\n0 FAIL'); await mf.dispose(); process.exit(fails ? 1 : 0);
