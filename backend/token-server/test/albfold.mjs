// bh-albfold: album folders and sharing them by link, worker side (Miniflare, D1 and R2 in memory). Checks: an album folder link
// (kind 'folder', album: true) keeps Store albums as Store links (rel), gives copies by default, and POST /v1/shares/:id/add
// {mode: 'folder'} copies every local album into a new album folder of the same name (web-kept library and edit log), Store
// albums only listed as links; the same add twice is the first result; a project folder link gives a project folder; the edit
// log takes newFolder with mine; and an album link's copy lands in Albums or Projects (as). Run: node test/albfold.mjs
import { Miniflare } from 'miniflare';
import { readFileSync } from 'node:fs';

const { privateKey } = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
const TOKEN_KEY = JSON.stringify(await crypto.subtle.exportKey('jwk', privateKey));
const mf = new Miniflare({ modules: true, modulesRoot: new URL('../../..', import.meta.url).pathname, modulesRules: [{ type: 'ESModule', include: ['**/*.js'] }], scriptPath: new URL('../src/index.js', import.meta.url).pathname, compatibilityDate: '2025-06-01',
  d1Databases: ['DB'], r2Buckets: ['FILES'], bindings: { TOKEN_KEY, DEV_AUTH: '1', FIREBASE_PROJECT: 'compass-b7b11', ADMIN_EMAILS: 'admin@example.com' } });
const db = await mf.getD1Database('DB'), R2 = await mf.getR2Bucket('FILES');
for (const st of readFileSync(new URL('../schema.sql', import.meta.url), 'utf8').replace(/--.*$/gm, '').split(';').map(s => s.trim()).filter(Boolean)) await db.prepare(st).run();

let fails = 0; const ok = (name, v, info) => { console.log((v ? 'PASS ' : 'FAIL ') + name + (v || info === undefined ? '' : '  ' + JSON.stringify(info).slice(0, 600))); if (!v) fails++; };
const H = as => ({ authorization: 'Bearer dev:' + as });
const req = (path, { as, method = 'GET', body } = {}) => mf.dispatchFetch('http://x' + path, { method, headers: { ...(as ? H(as) : {}), ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
const J = async (path, o) => { const r = await req(path, o); const t = await r.text(); let j; try { j = JSON.parse(t); } catch (e) { j = t; } return { s: r.status, j }; };
const O = 'af1:owner@example.com', W = 'af2:web@example.com', D = 'af3:desk@example.com', P = 'af4:proj@example.com';
const up = (k, data, type) => mf.dispatchFetch('http://x/v1/cloud/file/' + encodeURIComponent(k), { method: 'PUT', headers: { ...H(O), 'content-type': type }, body: data });

/* the owner: an album folder "Summer" with two local albums and a Store album */
for (const [k, d, t] of [['kA', 'AUD-A', 'audio/wav'], ['kB', 'AUD-B', 'audio/mpeg'], ['kC', 'AUD-C', 'audio/mpeg'], ['s:kA', 'MP3A', 'audio/mpeg'], ['art:cv1', 'PNG1', 'image/png'], ['art:cv2', 'PNG2', 'image/png']]) await up(k, d, t);
await R2.put('users/af1/library.json', JSON.stringify({ app: 'Compass', v: 2, cols: [
  { id: 'F1', name: 'Summer', type: 'folder', mine: true, kids: ['A1', 'A2', 'V1'] },
  { id: 'A1', name: 'Beach', type: 'ep', mine: true, parent: 'F1', artists: ['Owner'], desc: 'Sun.', covers: [{ id: 'cv1' }], cover: 'cv1', tracks: ['ta', 'tb'] },
  { id: 'A2', name: 'Pool', type: 'album', mine: true, parent: 'F1', artists: ['Owner'], covers: [{ id: 'cv2' }], cover: 'cv2', tracks: ['tc'] },
  { id: 'V1', name: 'Bought', type: 'album', mine: true, parent: 'F1', srvTok: { rel: 'rel42' }, tracks: [] }],
  tracks: [{ id: 'ta', title: 'Wave', artist: 'Owner', bpm: 100 }, { id: 'tb', title: 'Sand', artist: 'Owner' }, { id: 'tc', title: 'Dive', artist: 'Owner' }] }));
const folder = { groups: [{ id: 'A1', title: 'Beach', artist: 'Owner', cover: 'art:cv1' }, { id: 'A2', title: 'Pool', artist: 'Owner', cover: 'art:cv2' }, { id: 'V1', title: 'Bought', artist: 'Star', rel: 'rel42' }], icon: { color: '#3366ff', g: 'star' } };
const items = [{ id: 'ta', title: 'Wave', key: 'kA', dur: 60, g: 0 }, { id: 'tb', title: 'Sand', key: 'kB', dur: 30, g: 0 }, { id: 'tc', title: 'Dive', key: 'kC', dur: 40, g: 1 }];

const mk = await J('/v1/shares', { as: O, method: 'POST', body: { kind: 'folder', ref: 'F1', title: 'Summer', album: true, items, folder } });
ok('an album folder link: copy (Add) and downloads on by default, marked album', mk.s === 200 && mk.j.share.album === true && mk.j.share.allowAdd && mk.j.share.allowDownload && mk.j.share.kind === 'folder', mk.j);
const S = mk.j.share.id;
ok('the Store album is kept as a Store release (rel), with no songs', mk.j.share.folder.groups[2].rel === 'rel42' && !mk.j.share.items.some(i => i.g === 2));
ok('a bad rel is dropped', (await J('/v1/shares', { as: O, method: 'POST', body: { kind: 'folder', ref: 'F9', title: 'X', items: [items[0]], folder: { groups: [{ id: 'A1', title: 'Beach', rel: '../x' }] } } })).j.share.folder.groups[0].rel === undefined);
const meta = await J('/s/' + S + '/meta');
ok('the page is told: album, and the Store album is a Store link', meta.j.album === true && meta.j.groups.length === 3 && /\/app#\/album\/rel42$/.test(meta.j.groups[2].store || '') && !meta.j.groups[0].store, meta.j.groups);
{ const h = await (await req('/s/' + S)).text(); ok('the page says albums and has the folder copy and Store link wording', h.includes('3 albums') && h.includes('Copy this album folder') && h.includes('Open in the Store')); }
ok('a project link (not a folder) refuses mode folder', (await J('/v1/shares', { as: O, method: 'POST', body: { kind: 'project', ref: 'A1', title: 'Beach', mode: 'project', album: true, items: items.slice(0, 2) } })).s === 200);
{ const pl = (await J('/v1/shares?ref=A1&kind=project', { as: O })).j.share; ok('… mode folder on it is a 400', (await J('/v1/shares/' + pl.id + '/add', { as: W, method: 'POST', body: { mode: 'folder' } })).s === 400); }

/* GET: what the add window shows */
const info = await J('/v1/shares/' + S + '/add', { as: W });
ok('GET /add on a folder link lists its albums, songs and Store links', info.s === 200 && info.j.kind === 'folder' && info.j.folder.album === true && info.j.folder.groups.map(g => g.songs).join() === '2,1,0' && info.j.folder.groups[2].rel === 'rel42' && /album\/rel42/.test(info.j.folder.groups[2].store), info.j);

/* a web-kept library (no computer yet): applied straight into the list */
const add = await J('/v1/shares/' + S + '/add', { as: W, method: 'POST', body: { mode: 'folder' } });
ok('mode folder: two local albums copied, the Store album listed as a link', add.s === 200 && add.j.albums === 2 && add.j.added === 3 && add.j.album === true && add.j.store.length === 1 && add.j.store[0].rel === 'rel42' && /\/app#\/album\/rel42$/.test(add.j.store[0].url), add.j);
const L = (await J('/v1/cloud/library', { as: W })).j, F = L.cols.find(c => c.id === add.j.folderId);
ok('a folder of the same name in Albums (mine), holding both copies', F && F.type === 'folder' && F.name === 'Summer' && F.mine === true && F.kids.length === 2 && F.kids.join() === add.j.cols.join(), F);
const cs = add.j.cols.map(id => L.cols.find(c => c.id === id));
ok('each copy is a local album (mine) in the folder, with its songs in order, cover and details', cs.every(c => c && c.mine === true && c.parent === F.id) && cs[0].name === 'Beach' && cs[0].type === 'ep' && cs[0].desc === 'Sun.' && cs[0].tracks.map(id => L.tracks.find(t => t.id === id).title).join() === 'Wave,Sand' && cs[1].tracks.length === 1 && !!cs[0].cover && !!cs[1].cover, cs);
ok('the folder keeps its icon', F.icon && F.icon.kind === 'glyph' && F.icon.g === 'star' && F.icon.color === '#3366ff', F.icon);
ok('the files are copies in their own cloud', (await (await R2.get('users/af2/files/' + cs[0].tracks[0])).text()) === 'AUD-A' && !!(await R2.head('users/af2/files/art:' + cs[1].cover)) && !(await R2.head('users/af2/files/kA')));
ok('nothing from the Store album is copied', !L.cols.some(c => c.name === 'Bought'));
const again = await J('/v1/shares/' + S + '/add', { as: W, method: 'POST', body: { mode: 'folder' } });
ok('the same add twice is the first result (no second folder)', again.s === 200 && again.j.already && again.j.folderId === add.j.folderId && (await J('/v1/cloud/library', { as: W })).j.cols.filter(c => c.type === 'folder').length === 1);

/* a library a computer keeps: edits for the desktop to apply */
await R2.put('users/af3/library.json', JSON.stringify({ app: 'Compass', v: 2, cols: [], tracks: [] }));
const dk = await J('/v1/shares/' + S + '/add', { as: D, method: 'POST', body: { mode: 'folder' } });
const E = (await J('/v1/cloud/edits', { as: D })).j, ops = (E.ops || []).map(o => o.op);
ok('desktop library: the edits are newProject ×2 (mine), importTrack ×3, newFolder (mine), setFolderIcon, moveIntoFolder ×2', dk.s === 200 && ops.filter(o => o === 'newProject').length === 2 && ops.filter(o => o === 'importTrack').length === 3 && ops.includes('setFolderIcon') && ops.filter(o => o === 'moveIntoFolder').length === 2
  && E.ops.find(o => o.op === 'newFolder').col.mine === true && E.ops.filter(o => o.op === 'newProject').every(o => o.col.mine === true) && ops.lastIndexOf('newProject') < ops.indexOf('newFolder') && ops.indexOf('newFolder') < ops.indexOf('moveIntoFolder'), ops);

/* a project folder link: a project folder */
const pf = await J('/v1/shares', { as: O, method: 'POST', body: { kind: 'folder', ref: 'F2', title: 'Ideas', items, folder: { groups: folder.groups.slice(0, 2) }, allowAdd: true } });
const pa = await J('/v1/shares/' + pf.j.share.id + '/add', { as: P, method: 'POST', body: { mode: 'folder' } }), PL = (await J('/v1/cloud/library', { as: P })).j;
ok('a project folder link: projects (not albums) in a project folder', pa.s === 200 && pa.j.album === false && PL.cols.find(c => c.id === pa.j.folderId).mine === false && pa.j.cols.every(id => !PL.cols.find(c => c.id === id).mine), pa.j);
ok('a project folder link without Add is refused', (await J('/v1/shares/' + (await J('/v1/shares', { as: O, method: 'POST', body: { kind: 'folder', ref: 'F3', title: 'Closed', items, allowAdd: false, folder: { groups: folder.groups.slice(0, 2) } } })).j.share.id + '/add', { as: P, method: 'POST', body: { mode: 'folder' } })).s === 403);
ok('the owner can’t add their own folder link', (await J('/v1/shares/' + S + '/add', { as: O, method: 'POST', body: { mode: 'folder' } })).s === 400);

/* a folder with only Store albums: nothing to copy */
const so = await J('/v1/shares', { as: O, method: 'POST', body: { kind: 'folder', ref: 'F4', title: 'Store only', album: true, items: [{ ...items[0], g: 0 }], folder: { groups: [{ id: 'A1', title: 'Beach' }, { id: 'V1', title: 'Bought', rel: 'rel42' }] } } });
ok('a mixed folder link still works for its local album', so.s === 200);

/* the edit log: newFolder keeps mine */
await R2.put('users/af4/library.json', JSON.stringify({ app: 'Compass', v: 2, cols: [], tracks: [] }));
const ne = await J('/v1/cloud/edits', { as: P, method: 'POST', body: { ops: [{ id: 'afnew001', op: 'newFolder', col: { id: 'fz1', name: 'Mine', mine: true } }, { id: 'afnew002', op: 'newFolder', col: { id: 'fz2', name: 'Theirs', mine: 'yes' } }] } });
const NE = (await J('/v1/cloud/edits', { as: P })).j.ops.filter(o => o.op === 'newFolder' && /^fz/.test(o.col.id));
ok('newFolder in the edit log keeps mine: true (an album folder), nothing else', ne.s === 200 && NE.find(o => o.col.id === 'fz1').col.mine === true && NE.find(o => o.col.id === 'fz2').col.mine === undefined, NE);

/* an album link: the copy lands in Albums or Projects */
const al = (await J('/v1/shares?ref=A1&kind=project', { as: O })).j.share;
const asP = await J('/v1/shares/' + al.id + '/add', { as: P, method: 'POST', body: { mode: 'album', as: 'project' } }), asA = await J('/v1/shares/' + al.id + '/add', { as: P, method: 'POST', body: { mode: 'album', as: 'album' } });
ok('an album link: as project lands in Projects, as album in Albums', asP.s === 200 && !asP.j.edits[0].col.mine && asA.s === 200 && asA.j.edits[0].col.mine === true && asP.j.colId !== asA.j.colId, [asP.j.edits && asP.j.edits[0], asA.j.edits && asA.j.edits[0]]);
ok('the web app has the album-folder wording and the Albums/Projects choice', (await (await req('/app')).text()).includes('Copy this album folder') && (await (await req('/app')).text()).includes('Add to Projects'));

await mf.dispose();
console.log(fails ? `${fails} FAILED` : 'all passed'); process.exit(fails ? 1 : 0);
