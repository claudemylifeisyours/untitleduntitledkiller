// bh-sharemode: Share as project (an independent copy) and Share as live album (followed read-only), worker side (Miniflare, D1 and R2
// in memory). Checks: the modes on links (and older links), the copy is full and independent (the sharer changing or deleting things
// never reaches it), a live album can't be copied or edited, followers see the owner's changes, downloads follow the owner's setting
// on the server, and a link turned off / reset / made a project link stops the updates without removing the album. Run: npm test
import { Miniflare } from 'miniflare';
import { readFileSync } from 'node:fs';

const { privateKey } = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
const TOKEN_KEY = JSON.stringify(await crypto.subtle.exportKey('jwk', privateKey));
const mf = new Miniflare({ modules: true, modulesRoot: new URL('../../..', import.meta.url).pathname, modulesRules: [{ type: 'ESModule', include: ['**/*.js'] }], scriptPath: new URL('../src/index.js', import.meta.url).pathname, compatibilityDate: '2025-06-01',
  d1Databases: ['DB'], r2Buckets: ['FILES'], bindings: { TOKEN_KEY, DEV_AUTH: '1', FIREBASE_PROJECT: 'compass-b7b11', ADMIN_EMAILS: 'admin@example.com' } });
const db = await mf.getD1Database('DB'), R2 = await mf.getR2Bucket('FILES');
for (const st of readFileSync(new URL('../schema.sql', import.meta.url), 'utf8').replace(/--.*$/gm, '').split(';').map(s => s.trim()).filter(Boolean)) await db.prepare(st).run();

let fails = 0; const ok = (name, v, info) => { console.log((v ? 'PASS ' : 'FAIL ') + name + (v || info === undefined ? '' : '  ' + JSON.stringify(info).slice(0, 500))); if (!v) fails++; };
const H = as => ({ authorization: 'Bearer dev:' + as });
const req = (path, { as, method = 'GET', body, headers } = {}) => mf.dispatchFetch('http://x' + path, { method, headers: { ...(as ? H(as) : {}), ...(body ? { 'content-type': 'application/json' } : {}), ...(headers || {}) }, body: body ? JSON.stringify(body) : undefined });
const J = async (path, o) => { const r = await req(path, o); const t = await r.text(); let j; try { j = JSON.parse(t); } catch (e) { j = t; } return { s: r.status, j, r }; };
const O = 'so1:owner@example.com', C = 'so2:copier@example.com', F = 'so3:fan@example.com', G = 'so4:other@example.com';
const up = (k, data, type) => mf.dispatchFetch('http://x/v1/cloud/file/' + encodeURIComponent(k), { method: 'PUT', headers: { ...H(O), 'content-type': type }, body: data });
const rel = u => u.replace(/^http:\/\/x/, '');

/* the owner's project: two discs, two covers, a logo, details */
for (const [k, d, t] of [['kA', 'AUDIO-A-v1', 'audio/wav'], ['kB', 'AUDIO-B', 'audio/mpeg'], ['kC', 'AUDIO-C', 'audio/mpeg'], ['s:kA', 'MP3A', 'audio/mpeg'], ['art:cv1', 'PNG1', 'image/png'], ['art:cv2', 'PNG2', 'image/png'], ['logo:lg1', 'LOGO', 'image/png']]) await up(k, d, t);
const lib = { app: 'Compass', v: 2, cols: [{ id: 'P1', name: 'Night Drive', type: 'album', artists: ['Owner', 'Guest'], h1: 12, h2: 34, desc: 'Late songs.', meta: { genre: 'House' }, covers: [{ id: 'cv1' }, { id: 'cv2' }], cover: 'cv2', tracks: ['ta', 'tb', 'tc'] }],
  tracks: [{ id: 'ta', title: 'Alpha', artist: 'Owner', bpm: 120, key: 'Am', status: 'final' }, { id: 'tb', title: 'Beta', artist: 'Owner' }, { id: 'tc', title: 'Gamma', artist: 'Owner' }] };
await R2.put('users/so1/library.json', JSON.stringify(lib));
const items = [{ id: 'ta', title: 'Alpha', key: 'kA', dur: 100, d: 'Side A' }, { id: 'tb', title: 'Beta', key: 'kB', dur: 50, d: 'Side A' }, { id: 'tc', title: 'Gamma', key: 'kC', dur: 70, d: 'Side B' }];
const base = { kind: 'project', ref: 'P1', title: 'Night Drive', artist: 'Owner', cover: 'art:cv2', logo: 'logo:lg1', items };

/* ---------- modes on links ---------- */
const pj = await J('/v1/shares', { as: O, method: 'POST', body: { ...base, mode: 'project' } });
ok('a project link: mode project, a copy and its files come with it', pj.s === 200 && pj.j.share.mode === 'project' && pj.j.share.allowAdd && pj.j.share.allowDownload, pj.j);
const lv = await J('/v1/shares', { as: O, method: 'POST', body: { ...base, mode: 'live', allowAdd: true } });
ok('a live album link: its own link next to the project link, never copyable, downloads off by default', lv.s === 200 && lv.j.share.id !== pj.j.share.id && lv.j.share.mode === 'live' && !lv.j.share.allowAdd && !lv.j.share.allowDownload, lv.j);
const P = pj.j.share.id, L = lv.j.share.id;
ok('asking again with a mode returns that mode’s link', (await J('/v1/shares', { as: O, method: 'POST', body: { ...base, mode: 'live' } })).j.share.id === L && (await J('/v1/shares', { as: O, method: 'POST', body: { ...base, mode: 'project' } })).j.share.id === P);
ok('the owner’s list has both, each with its mode', (await J('/v1/shares?ref=P1&kind=project', { as: O })).j.shares.map(s => s.mode).sort().join() === 'live,project');
ok('two links per project still: a third (a part) is refused', (await J('/v1/shares', { as: O, method: 'POST', body: { ...base, mode: 'live', sel: { mode: 'discs', discs: ['Side B'] } } })).s === 409);
ok('a song link has no mode and refuses one', (await J('/v1/shares', { as: O, method: 'POST', body: { kind: 'track', ref: 'ta', items: [items[0]], mode: 'live' } })).s === 400 && (await J('/v1/shares', { as: O, method: 'POST', body: { kind: 'track', ref: 'ta', items: [items[0]] } })).j.share.mode === '');
ok('a bad mode is refused', (await J('/v1/shares', { as: O, method: 'POST', body: { ...base, mode: 'edit' } })).s === 400);
ok('turning Add to library on for a live album is refused by the unique link (a project link already exists)', (await J('/v1/shares/' + L, { as: O, method: 'PATCH', body: { mode: 'project' } })).s === 409);
ok('the page is told the mode', (await J('/s/' + P + '/meta')).j.mode === 'project' && (await J('/s/' + L + '/meta')).j.mode === 'live' && (await J('/s/' + L + '/meta')).j.allowAdd === false);
{ const h = await (await req('/s/' + L)).text(); ok('the page has Follow this album and Get a copy in its script', h.includes('Follow this album') && h.includes('Get a copy of this project')); }

/* ---------- Share as project: a full, independent copy ---------- */
ok('a live album can’t be copied', (await J('/v1/shares/' + L + '/add', { as: C, method: 'POST', body: { mode: 'album' } })).s === 403);
const cp = await J('/v1/shares/' + P + '/add', { as: C, method: 'POST', body: { mode: 'album' } }), lib2 = (await J('/v1/cloud/library', { as: C })).j;
const cc = lib2.cols && lib2.cols.find(c => c.id === cp.j.colId);
ok('copy: a new project of their own with every song in order', cp.s === 200 && cp.j.added === 3 && cc && cc.name === 'Night Drive' && cc.tracks.length === 3 && cc.tracks.map(id => lib2.tracks.find(t => t.id === id).title).join() === 'Alpha,Beta,Gamma', { cp: cp.j, cc });
ok('copy: the details, colours and artists come with it', cc && cc.desc === 'Late songs.' && cc.meta.genre === 'House' && cc.h1 === 12 && cc.artists.join() === 'Owner,Guest', cc);
ok('copy: both covers, the main one chosen, and the logo', cc && cc.covers.length === 2 && cc.cover && cc.cover === cc.covers.find(x => x.id === cc.cover).id && /^logo:/.test(cc.logo || '') && !!(await R2.head('users/so2/files/' + cc.logo)) && cc.covers.every(x => x.id !== 'cv1' && x.id !== 'cv2'), cc);
ok('copy: the discs, named, with their songs', cc && cc.discs.length === 2 && cc.discs.map(d => d.name).join() === 'Side A,Side B' && cc.discOf[cc.tracks[2]] === cc.discs[1].id && cc.discOf[cc.tracks[0]] === cc.discs[0].id, cc);
ok('copy: the files are copies in their own cloud (new ids, same bytes)', (await (await R2.get('users/so2/files/' + cc.tracks[0])).text()) === 'AUDIO-A-v1' && !!(await R2.head('users/so2/files/s:' + cc.tracks[0])) && cc.tracks.every(id => !['ta', 'tb', 'tc', 'kA'].includes(id)));
/* the sharer changes and deletes things: none of it reaches the copy */
await up('kA', 'AUDIO-A-v2', 'audio/wav'); await R2.delete('users/so1/files/kB'); await R2.delete('users/so1/files/art:cv2');
await J('/v1/shares/' + P, { as: O, method: 'PATCH', body: { title: 'Night Drive (new)', items: [items[2], items[0]] } });
const lib3 = (await J('/v1/cloud/library', { as: C })).j, c3 = lib3.cols.find(c => c.id === cp.j.colId);
ok('copy is independent: the sharer’s new file, deleted song and cover and new order don’t touch it', (await (await R2.get('users/so2/files/' + c3.tracks[0])).text()) === 'AUDIO-A-v1' && !!(await R2.head('users/so2/files/' + c3.tracks[1])) && !!(await R2.head('users/so2/files/art:' + c3.cover)) && c3.name === 'Night Drive' && c3.tracks.length === 3);
ok('copy is theirs: they can edit it (their edit log takes changes to it)', (await J('/v1/cloud/edits', { as: C, method: 'POST', body: { ops: [{ id: 'smren01', op: 'renameProject', colId: cp.j.colId, name: 'My Night Drive' }] } })).s === 200);
ok('their edit never reaches the sharer’s project or link', JSON.parse(await (await R2.get('users/so1/library.json')).text()).cols[0].name === 'Night Drive' && (await J('/s/' + P + '/meta')).j.title === 'Night Drive (new)');
await up('kB', 'AUDIO-B', 'audio/mpeg'); await up('art:cv2', 'PNG2', 'image/png');

/* ---------- Share as live album: followed, read-only ---------- */
ok('signed out can’t follow', (await J('/v1/shares/' + L + '/follow', { method: 'POST' })).s === 401);
ok('the owner can’t follow their own album', (await J('/v1/shares/' + L + '/follow', { as: O, method: 'POST' })).s === 400);
ok('a project link can’t be followed', (await J('/v1/shares/' + P + '/follow', { as: F, method: 'POST' })).s === 400);
const fo = await J('/v1/shares/' + L + '/follow', { as: F, method: 'POST' }), fid = fo.j.follow && fo.j.follow.id;
ok('a fan follows the live album: it is live, with its songs, discs and the owner', fo.s === 200 && fo.j.follow.live && fo.j.follow.items.length === 3 && fo.j.follow.items[2].d === 'Side B' && fo.j.follow.title === 'Night Drive' && !!fo.j.follow.cover, fo.j);
ok('following again is the same follow', (await J('/v1/shares/' + L + '/follow', { as: F, method: 'POST' })).j.follow.id === fid);
ok('the page knows they follow it', (await J('/s/' + L + '/meta', { as: F })).j.following === true && (await J('/s/' + L + '/meta', { as: G })).j.following === false);
let f1 = (await J('/v1/follows', { as: F })).j.follows;
ok('their library list has it', f1.length === 1 && f1[0].id === fid && f1[0].share === L);
{ const a = await req(rel(f1[0].items[1].src)); ok('it plays', a.status === 200 && (await a.text()) === 'AUDIO-B'); }
ok('downloads off: no download address, and the download route refuses', f1[0].allowDownload === false && f1[0].items.every(i => i.dl === null) && (await req('/s/' + L + '/d/0', { as: F })).status === 403);
{ const a = await req(rel(f1[0].items[0].src)); ok('downloads off: a lossless original is never streamed (only the MP3 copy)', a.status === 200 && (await a.text()) === 'MP3A' && a.headers.get('content-type') === 'audio/mpeg'); }
/* the owner changes the album: a new version, a reorder, a new song, a new title */
await up('kA2', 'AUDIO-A-v3', 'audio/wav'); await up('kD', 'AUDIO-D', 'audio/mpeg');
const v0 = f1[0].items[0].v;
await J('/v1/shares', { as: O, method: 'POST', body: { ...base, mode: 'live', title: 'Night Drive II', items: [{ ...items[2] }, { ...items[0], key: 'kA2' }, items[1], { id: 'td', title: 'Delta', key: 'kD', dur: 30, d: 'Side B' }] } });
f1 = (await J('/v1/follows', { as: F })).j.follows;
ok('followers see the owner’s changes: title, order, the new song', f1[0].live && f1[0].title === 'Night Drive II' && f1[0].items.map(i => i.title).join() === 'Gamma,Alpha,Beta,Delta', f1[0]);
ok('a new version of a song is marked (v changes) and plays', f1[0].items[1].v !== v0 && f1[0].items[1].id === 'ta');
ok('followers can’t edit: the link’s settings, songs, reset and off are the owner’s only', (await J('/v1/shares/' + L, { as: F, method: 'PATCH', body: { title: 'Mine now', allowDownload: true } })).s === 404 && (await J('/v1/shares/' + L + '/reset', { as: F, method: 'POST' })).s === 404 && (await J('/v1/shares/' + L, { as: F, method: 'DELETE' })).s === 404 && (await J('/v1/shares', { as: F, method: 'POST', body: { ...base, mode: 'live' } })).s === 409);
ok('followers can’t copy it either', (await J('/v1/shares/' + L + '/add', { as: F, method: 'POST', body: { mode: 'album' } })).s === 403);
/* the owner allows downloads */
await J('/v1/shares/' + L, { as: O, method: 'PATCH', body: { allowDownload: true } });
f1 = (await J('/v1/follows', { as: F })).j.follows;
{ const d = await req(rel(f1[0].items[1].dl)); ok('downloads on: a download address, the original file', f1[0].allowDownload && d.status === 200 && (await d.text()) === 'AUDIO-A-v3' && /attachment/.test(d.headers.get('content-disposition') || '')); }
/* signed-in only links: the follower's addresses carry a pass */
await J('/v1/shares/' + L, { as: O, method: 'PATCH', body: { requireAccount: true } });
f1 = (await J('/v1/follows', { as: F })).j.follows;
ok('signed-in only: addresses carry a play pass that works without a header', /[?&]t=/.test(f1[0].items[0].src) && (await req(rel(f1[0].items[0].src))).status === 200 && (await req('/s/' + L + '/a/0')).status === 401);
/* link off: updates stop, the album stays */
await J('/v1/shares/' + L, { as: O, method: 'DELETE' });
f1 = (await J('/v1/follows', { as: F })).j.follows;
ok('link off: the album stays in their library, marked not updating, as it last was, nothing playable', f1.length === 1 && f1[0].live === false && f1[0].why === 'off' && f1[0].title === 'Night Drive II' && f1[0].items.length === 4 && f1[0].items.every(i => !i.src && !i.dl), f1[0]);
await J('/v1/shares/' + L, { as: O, method: 'PATCH', body: { disabled: false } });
ok('Undo brings the updates back', (await J('/v1/follows', { as: F })).j.follows[0].live === true);
await J('/v1/shares/' + L, { as: O, method: 'DELETE' }); await db.prepare('UPDATE shares SET updated = ? WHERE id = ?').bind(Date.now() - 120e3, L).run(); await J('/v1/shares?ref=P1', { as: O });
f1 = (await J('/v1/follows', { as: F })).j.follows;
ok('deleted for good: still in their library, not updating', !(await db.prepare('SELECT 1 FROM shares WHERE id = ?').bind(L).first()) && f1.length === 1 && !f1[0].live && f1[0].items.length === 4);
/* reset, and changing the mode */
const L2 = (await J('/v1/shares', { as: O, method: 'POST', body: { ...base, mode: 'live' } })).j.share.id; await J('/v1/shares/' + L2 + '/follow', { as: G, method: 'POST' });
const rs = (await J('/v1/shares/' + L2 + '/reset', { as: O, method: 'POST' })).j.share.id;
ok('reset: the old address stops the updates for its followers', (await J('/v1/follows', { as: G })).j.follows[0].live === false && rs !== L2);
await J('/v1/shares/' + rs + '/follow', { as: G, method: 'POST' }); await J('/v1/shares/' + P, { as: O, method: 'DELETE' });
const ch = await J('/v1/shares/' + rs, { as: O, method: 'PATCH', body: { mode: 'project' } });
ok('a live album made a project link: copies allowed, followers stop getting updates (marked changed)', ch.s === 200 && ch.j.share.mode === 'project' && ch.j.share.allowAdd === true && (await J('/v1/follows', { as: G })).j.follows.find(f => f.share === rs).why === 'changed');
/* removing it is the follower's choice */
const gl = (await J('/v1/follows', { as: G })).j.follows;
ok('someone else can’t see or remove your follows', (await J('/v1/follows/' + fid, { as: G })).s === 404 && (await J('/v1/follows/' + fid, { as: G, method: 'DELETE' })).s === 404);
ok('the follower removes it from their library', (await J('/v1/follows/' + fid, { as: F, method: 'DELETE' })).j.removed === fid && (await J('/v1/follows', { as: F })).j.follows.length === 0 && gl.length === 2);
ok('signed out: no follows', (await J('/v1/follows')).s === 401);

/* ---------- older links: Add to library on means a project link ---------- */
const old = await J('/v1/shares', { as: O, method: 'POST', body: { ...base, ref: 'P9', allowAdd: true } }), old2 = await J('/v1/shares', { as: O, method: 'POST', body: { ...base, ref: 'P8' } });
ok('no mode sent: Add to library on makes a project link, off a live album', old.j.share.mode === 'project' && old2.j.share.mode === 'live');
ok('an older app turning Add to library on makes it a project link', (await J('/v1/shares/' + old2.j.share.id, { as: O, method: 'PATCH', body: { allowAdd: true } })).j.share.mode === 'project');

/* ---------- a local album's link (bh-sharealbum): the copy is a local album ---------- */
{ const al = (await J('/v1/shares', { as: O, method: 'POST', body: { ...base, ref: 'P1', mode: 'project', album: true, title: 'Night Drive (album)' } }));
  ok('an album link is made on a project link of its own mode', al.s === 200 || al.s === 409, al.j);
  const fresh = (await J('/v1/shares', { as: O, method: 'POST', body: { ...base, ref: 'AL1', mode: 'project', album: true, title: 'Local Album' } })).j.share;
  ok('a local album link says album (older links never do)', fresh && fresh.album === true && !pj.j.share.album && (await J('/s/' + fresh.id + '/meta')).j.album === true && !(await J('/s/' + P + '/meta')).j.album, fresh);
  const lv2 = (await J('/v1/shares', { as: O, method: 'POST', body: { ...base, ref: 'AL2', mode: 'live', album: true } })).j.share; ok('a live link never carries album', lv2 && !lv2.album);
  const g = await J('/v1/shares/' + fresh.id + '/add', { as: G, method: 'POST', body: { mode: 'album' } });
  const lg = (await J('/v1/cloud/library', { as: G })).j, ag = lg.cols && lg.cols.find(c => c.id === g.j.colId);
  ok('Get a copy of a local album link: it lands as a local album (mine) with every song', g.s === 200 && g.j.added === 3 && ag && ag.mine === true && ag.tracks.length === 3 && g.j.edits[0].col.mine === true, g.j);
  const pp = (await J('/v1/shares', { as: O, method: 'POST', body: { ...base, ref: 'PX', mode: 'project' } })).j.share, g2 = await J('/v1/shares/' + pp.id + '/add', { as: G, method: 'POST', body: { mode: 'album' } }); const lg2 = (await J('/v1/cloud/library', { as: G })).j;
  ok('a project link still copies as a plain project', g2.s === 200 && !(lg2.cols.find(c => c.id === g2.j.colId) || {}).mine, g2);
  const g3 = await J('/v1/shares/' + fresh.id + '/add', { as: G, method: 'POST', body: { mode: 'album', as: 'project' } }), g4 = await J('/v1/shares/' + pp.id + '/add', { as: G, method: 'POST', body: { mode: 'album', as: 'album' } }); const lg3 = (await J('/v1/cloud/library', { as: G })).j;
  ok('as: project puts an album link\'s copy in Projects', g3.s === 200 && g3.j.colId !== g.j.colId && !(lg3.cols.find(c => c.id === g3.j.colId) || {}).mine, g3.j);
  ok('as: album puts a project link\'s copy in Albums', g4.s === 200 && (lg3.cols.find(c => c.id === g4.j.colId) || {}).mine === true, g4.j); }
/* ---------- admin panel: Share links ---------- */
{ const A = 'adm:admin@example.com';
  ok('admin share links: only admins', (await J('/v1/admin/shares', { as: G })).s === 403 && (await J('/v1/admin/shares')).s === 401);
  const L = await J('/v1/admin/shares', { as: A }); ok('admin share links: lists links with mode, owner and followers', L.s === 200 && L.j.totals.links >= 2 && L.j.links.some(l => l.kind === 'project' && (l.mode === 'live' || l.mode === 'project')) && L.j.links.every(l => l.owner && 'followers' in l), L.j);
  const S = await J('/v1/admin/shares?q=' + encodeURIComponent('Night'), { as: A }); ok('admin share links: search by title', S.s === 200 && S.j.links.length >= 1 && S.j.links.every(l => /Night/.test(l.title)), S.j);
  const lv = (await J('/v1/shares', { as: O, method: 'POST', body: { ...base, ref: 'PA', mode: 'live' } })).j.share; await J('/v1/shares/' + lv.id + '/follow', { as: F, method: 'POST', body: {} });
  const one = await J('/v1/admin/shares/' + lv.id, { as: A }); ok('admin share links: one link shows its followers, never song files', one.s === 200 && one.j.followers.length === 1 && !JSON.stringify(one.j).includes('kA'), one.j);
  const fol = one.j.followers[0];
  ok('admin share links: remove a follower', fol && (await J('/v1/admin/shares/' + lv.id + '/followers/' + fol.id + '/remove', { as: A, method: 'POST', body: {} })).s === 200 && !(await J('/v1/follows', { as: F })).j.follows.some(f => f.share === lv.id));
  ok('admin share links: take a link down', (await J('/v1/admin/shares/' + lv.id + '/off', { as: A, method: 'POST', body: {} })).s === 200 && (await J('/v1/admin/shares/' + lv.id, { as: A })).j.link.on === false);
  ok('admin share links: the owner can’t undo a take-down', (await J('/v1/shares/' + lv.id, { as: O, method: 'PATCH', body: { disabled: false } })).s === 404);
  ok('admin share links: someone else’s link ID is a 404', (await J('/v1/admin/shares/nope123', { as: A })).s === 404); }

await mf.dispose();
console.log(fails ? `${fails} FAILED` : 'all passed'); process.exit(fails ? 1 : 0);
