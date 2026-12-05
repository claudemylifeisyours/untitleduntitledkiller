// Group projects (bh-collab): rule number one is tested by trying to break it. A hidden area, a locked folder, a removed member,
// someone else's project, an expired or revoked link. Run: node test/collab.mjs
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
const O = 'owner0001:owner@example.com', E = 'engineer1:eng@example.com', P = 'producer1:prod@example.com', G = 'graphic01:gfx@example.com', X = 'stranger1:x@example.com', ADM = 'adm00001:admin@example.com';
const put = (as, key, text) => api(as, '/v1/cloud/file/' + key, { method: 'PUT', raw: text, type: 'audio/mpeg' });
for (const [uid, h, name] of [['owner0001', 'olivia', 'Olivia Owner'], ['engineer1', 'eddie', 'Eddie Engineer'], ['producer1', 'paula', 'Paula Producer'], ['graphic01', 'gina', 'Gina Graphic'], ['stranger1', 'sam', 'Sam Stranger']])
  await db.prepare('INSERT INTO profiles (uid, handle, name, joined, avatar) VALUES (?, ?, ?, ?, ?)').bind(uid, h, name, Date.now(), 'pub/avatars/' + uid + '/' + 'a'.repeat(24) + '.webp').run();

/* ---------- setup: the owner opens a project and publishes areas ---------- */
const st = await api(E, '/v1/collab/status'); ok('status: areas and role presets come from the server', st.s === 200 && st.j.areas.length === 11 && st.j.roles.length === 8 && st.j.roles.find(r => r.id === 'engineer').levels.songs === 'contribute' && st.j.roles.find(r => r.id === 'collaborator').levels.songs === 'hidden' && st.j.roles.find(r => r.id === 'collaborator').levels.tracklist === 'view', st.j);
ok('signed out is refused', (await api(null, '/v1/collab/mine')).s === 401);
const proj = await api(O, '/v1/collab/projects', { body: { colId: 'col1', name: 'Night Drive', artist: 'Olivia' } }); const PID = proj.j.id; ok('the owner opens a project', proj.s === 200 && /^cp_/.test(PID), proj);
ok('opening it again gives the same project', (await api(O, '/v1/collab/projects', { body: { colId: 'col1', name: 'Night Drive' } })).j.id === PID);
for (const k of ['song1', 'song2', 'demo1', 'cover1', 'inst1', 'lyrics-file']) await put(O, k, 'SECRET-' + k);
const area = (a, items, info) => api(O, `/v1/collab/p/${PID}/area/${a}`, { method: 'PUT', body: { items, info } });
ok('publish songs', (await area('songs', [{ id: 'tA', title: 'Alpha', files: [{ key: 'song1', name: 'alpha.wav', size: 14 }] }, { id: 'tB', title: 'Bravo', files: [{ key: 'song2', name: 'bravo.wav', size: 14 }] }])).j.items === 2);
await area('demos', [{ id: 'tA', title: 'Alpha demo', files: [{ key: 'demo1', name: 'demo.wav', size: 12 }] }]);
await area('coverart', [{ id: 'c1', title: 'TopSecretCoverName', files: [{ key: 'cover1', name: 'topsecret-cover.png', size: 13 }] }]);
await area('instrumentals', [{ id: 'tA', title: 'Alpha inst', files: [{ key: 'inst1', name: 'inst.wav', size: 12 }] }]);
await area('tracklist', [{ id: 'tA', title: 'Alpha', n: 1 }, { id: 'tB', title: 'Bravo', n: 2 }], { release: 'Spring' });
await put(O, 'dr:pkg1', 'ZIP-pkg1'); await area('projectfiles', [{ id: 'zA', title: 'Alpha (zipped loop package)', item: 'tA', files: [{ key: 'dr:pkg1', name: 'Alpha.zip', size: 8, type: 'application/zip' }] }]);
await area('lyrics', [{ id: 'tA', title: 'Alpha', text: 'PRIVATE LYRICS' }]);
ok('only the owner publishes an area', (await api(X, `/v1/collab/p/${PID}/area/songs`, { method: 'PUT', body: { items: [] } })).s === 404);

/* ---------- someone else's project ---------- */
for (const [what, r] of [['the project', await api(X, `/v1/collab/p/${PID}`)], ['a file', await api(X, `/v1/collab/p/${PID}/file/song1`)], ['the contributions', await api(X, `/v1/collab/p/${PID}/contribs`)], ['links', await api(X, `/v1/collab/p/${PID}/links`, { body: { keys: ['song1'] } })], ['a folder', await api(X, `/v1/collab/p/${PID}/folders`, { body: { area: 'songs', name: 'x', member: 'engineer1' } })], ['an invite', await api(X, `/v1/collab/p/${PID}/invites`, { body: { kind: 'link', role: 'engineer' } })], ['members', await api(X, `/v1/collab/p/${PID}/members/engineer1`, { method: 'PUT', body: { role: 'label' } })]])
  ok('a stranger gets nothing: ' + what + ' is 404 (not even "forbidden")', r.s === 404, r);
ok('a stranger can not read the owner\'s cloud file by the collab route either', (await api(X, '/v1/collab/p/' + PID + '/file/song1')).s === 404);

/* ---------- invite by link ---------- */
const li = await api(O, `/v1/collab/p/${PID}/invites`, { body: { kind: 'link', role: 'engineer', days: 7 } }); const CODE = li.j.code, LINK_ID = li.j.id;
ok('an invite link: the code is shown once', li.s === 200 && CODE.length >= 20, li);
const view0 = await api(O, `/v1/collab/p/${PID}`); ok('the owner sees the invite but never the code again', view0.j.invites.length === 1 && !JSON.stringify(view0.j).includes(CODE) && view0.j.invites[0].kind === 'link');
ok('only the hash of the code is stored', !(await db.prepare('SELECT * FROM collab_invites').all()).results.some(r => JSON.stringify(r).includes(CODE)));
const pv = await api(E, '/v1/collab/invites/preview?code=' + CODE); ok('preview: name, owner and role, but no project content', pv.s === 200 && pv.j.project === 'Night Drive' && pv.j.role === 'engineer' && !JSON.stringify(pv.j).includes('Alpha'), pv);
ok('a wrong code is refused', (await api(E, '/v1/collab/invites/preview?code=' + 'z'.repeat(32))).s === 404);
ok('the owner can not join their own project', (await api(O, '/v1/collab/accept', { body: { code: CODE } })).s === 400);
const acc = await api(E, '/v1/collab/accept', { body: { code: 'https://x/collab/join/' + CODE } }); ok('accept by pasting the whole link', acc.s === 200 && acc.j.id === PID, acc);
const mine = await api(E, '/v1/collab/mine'); ok('Shared with me: the project, the owner and the role', mine.j.shared.length === 1 && mine.j.shared[0].owner.name === 'Olivia Owner' && mine.j.shared[0].role === 'engineer' && mine.j.shared[0].owner.avatar.startsWith('/v1/pub/avatars/'), mine.j);
const own = await api(O, '/v1/collab/mine'); ok('the owner lists it with member count', own.j.owned[0].members === 1);
const nn = await api(O, '/v1/collab/notifications'); ok('the owner is told someone joined (Notifications > Projects)', nn.j.items.some(i => i.kind === 'joined') && nn.j.unread >= 1);

/* ---------- rule number one: what the engineer receives ---------- */
const ev = await api(E, `/v1/collab/p/${PID}`), evs = JSON.stringify(ev.j);
ok('engineer: sees songs, demos, instrumentals, tracklist, lyrics', ['songs', 'demos', 'instrumentals', 'tracklist', 'lyrics'].every(a => ev.j.areas[a]), Object.keys(ev.j.areas));
ok('engineer: Cover Art is Hidden, so its data is not in the response at all', !('coverart' in ev.j.areas) && !evs.includes('TopSecretCoverName') && !evs.includes('topsecret-cover') && !evs.includes('cover1') && ev.j.me.levels.coverart === 'hidden');
ok('engineer: no owner-only data (members, invites) in a member view', !('members' in ev.j) && !('invites' in ev.j));
ok('engineer: can play a Songs file', (await api(E, `/v1/collab/p/${PID}/file/song1`)).t === 'SECRET-song1');
ok('engineer: a hidden area\'s file is 404, the same as a file that does not exist', (await api(E, `/v1/collab/p/${PID}/file/cover1`)).s === 404 && (await api(E, `/v1/collab/p/${PID}/file/nothing`)).s === 404);
ok('engineer: View is not export: demos download (dl=1) is refused, playing is fine', (await api(E, `/v1/collab/p/${PID}/file/demo1?dl=1`)).s === 404 && (await api(E, `/v1/collab/p/${PID}/file/demo1`)).s === 200);
ok('engineer: View & export downloads (instrumentals), with a download header', (await mf.dispatchFetch(`http://x/v1/collab/p/${PID}/file/inst1?dl=1`, { headers: { authorization: 'Bearer dev:' + E } })).headers.get('content-disposition').includes('attachment'));
ok('engineer: a member can not publish areas, change members or invite', (await api(E, `/v1/collab/p/${PID}/area/songs`, { method: 'PUT', body: { items: [] } })).s === 403 && (await api(E, `/v1/collab/p/${PID}/invites`, { body: { kind: 'link', role: 'label' } })).s === 403 && (await api(E, `/v1/collab/p/${PID}/members/engineer1`, { method: 'PUT', body: { role: 'label' } })).s === 403);
const lk = await api(E, `/v1/collab/p/${PID}/links`, { body: { keys: ['song1', 'cover1', 'demo1'] } }); ok('links: only for files the area allows', !!lk.j.links.song1 && !!lk.j.links.demo1 && !lk.j.links.cover1, lk.j);
ok('a signed link plays without a header', (await api(null, lk.j.links.song1)).t === 'SECRET-song1');
ok('a tampered link is refused', (await api(null, lk.j.links.song1.slice(0, -3) + 'AAA')).s === 403);
ok('a download link needs View & export', !(await api(E, `/v1/collab/p/${PID}/links`, { body: { keys: ['demo1'], dl: true } })).j.links.demo1);

/* ---------- per-area access is editable; what is hidden stops arriving ---------- */
const lvl = (o = {}) => ({ role: 'custom', levels: { songs: 'hidden', demos: 'hidden', instrumentals: 'hidden', audio: 'hidden', projectfiles: 'hidden', coverart: 'hidden', cds: 'hidden', marketing: 'hidden', tracklist: 'view', lyrics: 'hidden', ...o } });
ok('owner: changes the engineer to view-only Songs', (await api(O, `/v1/collab/p/${PID}/members/engineer1`, { method: 'PUT', body: lvl({ songs: 'view' }) })).s === 200);
{ const v = await api(E, `/v1/collab/p/${PID}`), s = JSON.stringify(v.j); ok('after the change: demos, instrumentals and lyrics are gone from the response', Object.keys(v.j.areas).sort().join() === 'songs,tracklist' && !s.includes('PRIVATE LYRICS') && !s.includes('Alpha inst') && !s.includes('demo.wav') && !s.includes('inst1')); }
ok('after the change: those files are 404 now', (await api(E, `/v1/collab/p/${PID}/file/demo1`)).s === 404 && (await api(E, `/v1/collab/p/${PID}/file/inst1`)).s === 404);
ok('an old signed link stops working when the area is hidden', (await api(null, lk.j.links.demo1)).s === 404);
ok('the owner can see the member\'s grid', (await api(O, `/v1/collab/p/${PID}`)).j.members[0].levels.songs === 'view');
ok('a made-up level is treated as Hidden', (await api(O, `/v1/collab/p/${PID}/members/engineer1`, { method: 'PUT', body: lvl({ songs: 'view', lyrics: 'root' }) })).s === 200 && (await api(E, `/v1/collab/p/${PID}`)).j.me.levels.lyrics === 'hidden');
await api(O, `/v1/collab/p/${PID}/members/engineer1`, { method: 'PUT', body: { role: 'engineer' } });
ok('presets restore the full grid', (await api(E, `/v1/collab/p/${PID}`)).j.me.levels.songs === 'contribute');

/* ---------- a song's zipped loop package (Project files) follows the same grid ---------- */
{ const zip = (who, dl) => api(who, `/v1/collab/p/${PID}/file/dr:pkg1${dl ? '?dl=1' : ''}`);
  await api(O, `/v1/collab/p/${PID}/members/engineer1`, { method: 'PUT', body: lvl({ songs: 'view', projectfiles: 'hidden' }) });
  ok('zip: Project files Hidden: the package is not listed and is 404', !('projectfiles' in (await api(E, `/v1/collab/p/${PID}`)).j.areas) && (await zip(E)).s === 404 && !JSON.stringify((await api(E, `/v1/collab/p/${PID}`)).j).includes('Alpha.zip'));
  await api(O, `/v1/collab/p/${PID}/members/engineer1`, { method: 'PUT', body: lvl({ songs: 'view', projectfiles: 'view' }) });
  ok('zip: View lists it but a download is refused', (await api(E, `/v1/collab/p/${PID}`)).j.areas.projectfiles.items[0].files[0].name === 'Alpha.zip' && (await zip(E, true)).s === 404);
  await api(O, `/v1/collab/p/${PID}/members/engineer1`, { method: 'PUT', body: lvl({ songs: 'view', projectfiles: 'export' }) });
  ok('zip: View & export downloads the package', (await zip(E, true)).s === 200 && (await zip(E, true)).t === 'ZIP-pkg1');
  ok('zip: a stranger gets 404', (await zip(X, true)).s === 404);
  await api(O, `/v1/collab/p/${PID}/members/engineer1`, { method: 'PUT', body: { role: 'engineer' } }); }

/* ---------- a grant scoped to one item (open verses) ---------- */
{ const sc = await api(O, `/v1/collab/p/${PID}/invites`, { body: { kind: 'link', role: 'custom', levels: { songs: 'contribute', audio: 'view' }, scope_item: 'tB', scope_kind: 'openverse' } });
  ok('scoped invite', sc.s === 200); const a2 = await api(G, '/v1/collab/accept', { body: { code: sc.j.code } }); ok('a scoped member joins', a2.s === 200);
  const v = await api(G, `/v1/collab/p/${PID}`), s = JSON.stringify(v.j);
  ok('scoped: only that one song arrives; the other song and its file name are not sent', v.j.areas.songs.items.length === 1 && v.j.areas.songs.items[0].id === 'tB' && !s.includes('Alpha') && !s.includes('alpha.wav') && !('info' in v.j.areas.songs));
  ok('scoped: the other song\'s file is 404, the scoped one plays', (await api(G, `/v1/collab/p/${PID}/file/song1`)).s === 404 && (await api(G, `/v1/collab/p/${PID}/file/song2`)).t === 'SECRET-song2');
  ok('scoped: tracklist is not in the grant, so it is hidden too', !('tracklist' in v.j.areas));
  ok('scoped: a contribution to another item is refused', (await api(G, `/v1/collab/p/${PID}/contribs`, { body: { area: 'songs', source: 'openverse', item: 'tA', files: [{ name: 'x.wav', size: 1 }] } })).s === 403);
  const ov = await api(G, `/v1/collab/p/${PID}/contribs`, { body: { area: 'songs', source: 'openverse', srcProject: 'colX', item: 'tB', offset: 42.5, marker: 'verse 2', what: 'Verse 2 vocal', why: 'wrote it', forWhat: 'open verse', files: [{ name: 'Bravo - Gina - Open verse - vox.wav', size: 3, part: 'vox' }] } });
  ok('an open-verse return can target an item, with an offset and a marker', ov.s === 200); await api(G, `/v1/collab/p/${PID}/contribs/${ov.j.id}/files/0`, { method: 'PUT', raw: 'abc', type: 'audio/wav' });
  ok('...and is submitted as a contribution', (await api(G, `/v1/collab/p/${PID}/contribs/${ov.j.id}/submit`, { body: {} })).s === 200);
  const c = (await api(O, `/v1/collab/p/${PID}/contribs`)).j.contribs.find(x => x.id === ov.j.id); ok('the owner sees source, item, offset and marker', c.source === 'openverse' && c.item === 'tB' && c.offset === 42.5 && c.marker === 'verse 2' && c.srcProject === 'colX', c);
  ok('a folder-based member can not use the open-verse source', (await api(E, `/v1/collab/p/${PID}/contribs`, { body: { area: 'songs', source: 'openverse', files: [{ name: 'x', size: 1 }] } })).s === 403);
  await api(O, `/v1/collab/p/${PID}/members/graphic01/remove`, { body: {} }); }

/* ---------- Social invites ---------- */
const si = await api(O, `/v1/collab/p/${PID}/invites`, { body: { kind: 'social', role: 'producer', toHandle: '@paula' } }); ok('a Social invite to a person', si.s === 200 && si.j.code === null, si);
ok('the person is notified and sees it waiting', (await api(P, '/v1/collab/notifications')).j.items.some(i => i.kind === 'invite') && (await api(P, '/v1/collab/invites/mine')).j.invites.length === 1);
ok('somebody else can not accept it', (await api(X, '/v1/collab/accept', { body: { invite: si.j.id } })).s === 404 && (await api(X, '/v1/collab/invites/' + si.j.id + '/decline', { body: {} })).s === 404);
ok('a Social invite can not be accepted by its code lookup (it has none)', (await api(X, '/v1/collab/accept', { body: { code: si.j.id } })).s === 404);
ok('an unknown person is refused', (await api(O, `/v1/collab/p/${PID}/invites`, { body: { kind: 'social', role: 'producer', toHandle: 'nobody' } })).s === 404);
ok('Paula accepts', (await api(P, '/v1/collab/accept', { body: { invite: si.j.id } })).s === 200 && (await api(P, '/v1/collab/mine')).j.shared.length === 1);
ok('accepting it again is harmless: she is already in, so it is a success (and it is not used twice)', await (async () => { const r = await api(P, '/v1/collab/accept', { body: { invite: si.j.id } }); return r.s === 200 && r.j.already === true && (await api(X, '/v1/collab/accept', { body: { invite: si.j.id } })).s === 404; })());
{ const s2 = await api(O, `/v1/collab/p/${PID}/invites`, { body: { kind: 'social', role: 'graphic', toUid: 'graphic01' } }); ok('a declined invite stays declined', (await api(G, '/v1/collab/invites/' + s2.j.id + '/decline', { body: {} })).s === 200 && (await api(G, '/v1/collab/accept', { body: { invite: s2.j.id } })).s === 410 && (await api(O, `/v1/collab/p/${PID}`)).j.invites.every(i => i.id !== s2.j.id)); }

/* ---------- revoked and expired links ---------- */
{ const l2 = await api(O, `/v1/collab/p/${PID}/invites`, { body: { kind: 'link', role: 'label' } }); const rv = await api(O, `/v1/collab/p/${PID}/invites/${l2.j.id}`, { method: 'DELETE' });
  ok('revoke a link', rv.s === 200); ok('a revoked link is dead (410) for preview and accept', (await api(X, '/v1/collab/invites/preview?code=' + l2.j.code)).s === 410 && (await api(X, '/v1/collab/accept', { body: { code: l2.j.code } })).s === 410);
  const l3 = await api(O, `/v1/collab/p/${PID}/invites`, { body: { kind: 'link', role: 'label', days: 1 } }); await db.prepare('UPDATE collab_invites SET expires = ? WHERE id = ?').bind(Date.now() - 1000, l3.j.id).run();
  ok('an expired link is dead (410)', (await api(X, '/v1/collab/accept', { body: { code: l3.j.code } })).s === 410 && (await api(X, '/v1/collab/invites/preview?code=' + l3.j.code)).s === 410);
  ok('an expired link does not show in the owner\'s list', (await api(O, `/v1/collab/p/${PID}`)).j.invites.every(i => i.id !== l3.j.id));
  ok('the stranger still has no access after all that', (await api(X, `/v1/collab/p/${PID}`)).s === 404 && (await api(X, '/v1/collab/mine')).j.shared.length === 0);
  const l4 = await api(O, `/v1/collab/p/${PID}/invites`, { body: { kind: 'link', role: 'label', maxUses: 1 } }); await api(X, '/v1/collab/accept', { body: { code: l4.j.code } }); ok('a one-use link works once', (await api(G, '/v1/collab/accept', { body: { code: l4.j.code } })).s === 410);
  await api(O, `/v1/collab/p/${PID}/members/stranger1/remove`, { body: {} }); }

/* ---------- collaborator folders ---------- */
ok('a folder asks who it is for', (await api(O, `/v1/collab/p/${PID}/folders`, { body: { area: 'songs', name: 'Eddie mixes' } })).s === 400);
ok('a folder is only for someone who can contribute to that area (engineer has Cover Art hidden)', (await api(O, `/v1/collab/p/${PID}/folders`, { body: { area: 'coverart', name: 'x', member: 'engineer1' } })).s === 400);
ok('a folder for someone not in the project is refused', (await api(O, `/v1/collab/p/${PID}/folders`, { body: { area: 'songs', name: 'x', member: 'graphic01' } })).s === 404);
const fo = await api(O, `/v1/collab/p/${PID}/folders`, { body: { area: 'songs', name: 'Eddie mixes', member: 'engineer1' } }); const FID = fo.j.id; ok('owner makes a collaborator folder for Eddie', fo.s === 200 && /^cf_/.test(FID), fo);
ok('Eddie sees his folder; Paula sees none of it', (await api(E, `/v1/collab/p/${PID}`)).j.folders.some(f => f.id === FID) && (await api(P, `/v1/collab/p/${PID}`)).j.folders.length === 0);
ok('an engineer can not make folders himself', (await api(E, `/v1/collab/p/${PID}/folders`, { body: { area: 'songs', name: 'mine', member: 'engineer1' } })).s === 403);
ok('a Producer makes their own folder in Instrumentals', (await api(P, `/v1/collab/p/${PID}/folders`, { body: { area: 'instrumentals', name: 'Paula beats' } })).s === 200);
ok('...but not in Songs', (await api(P, `/v1/collab/p/${PID}/folders`, { body: { area: 'songs', name: 'x' } })).s === 403);
ok('...and a folder a Producer makes is always for themselves', (await api(O, `/v1/collab/p/${PID}`)).j.folders.filter(f => f.name === 'Paula beats').every(f => f.member === 'producer1'));

/* ---------- contributions ---------- */
const base = { area: 'songs', folder: FID, item: 'tA', what: 'Louder vocals', why: 'the verse was buried', forWhat: 'mixing improvements', files: [{ name: 'alpha-mix2.wav', size: 11, type: 'audio/wav' }, { name: 'alpha-mix2-inst.wav', size: 5, type: 'audio/wav' }] };
ok('can not contribute to an area at View level (looks like nothing is there)', (await api(E, `/v1/collab/p/${PID}/contribs`, { body: { ...base, area: 'demos' } })).s === 404);
ok('can not contribute to a hidden area', (await api(E, `/v1/collab/p/${PID}/contribs`, { body: { ...base, area: 'coverart' } })).s === 404);
ok('can not use somebody else\'s folder', (await api(P, `/v1/collab/p/${PID}/contribs`, { body: base })).s === 404);
ok('an owner does not contribute, they edit', (await api(O, `/v1/collab/p/${PID}/contribs`, { body: base })).s === 400);
ok('a contribution needs a file or a change', (await api(E, `/v1/collab/p/${PID}/contribs`, { body: { ...base, files: [] } })).s === 400);
const cb = await api(E, `/v1/collab/p/${PID}/contribs`, { body: { ...base, what: '', why: '' } }); const CID = cb.j.id; ok('a draft starts', cb.s === 200 && cb.j.files.length === 2, cb);
ok('can not submit without the files', (await api(E, `/v1/collab/p/${PID}/contribs/${CID}/submit`, { body: { what: 'a', why: 'b' } })).s === 400);
const bytesBefore = (await api(O, '/v1/cloud')).j.bytes, eBefore = (await api(E, '/v1/cloud')).j.bytes;
{ const big = await api(E, `/v1/collab/p/${PID}/contribs/${CID}/files/0`, { method: 'PUT', raw: 'X'.repeat(5000), type: 'audio/wav' }); ok('a file bigger than it said is refused', big.s === 413); }
ok('upload file 0 (exact size)', (await api(E, `/v1/collab/p/${PID}/contribs/${CID}/files/0`, { method: 'PUT', raw: '11 bytes!!!', type: 'audio/wav' })).s === 200);
ok('upload file 1', (await api(E, `/v1/collab/p/${PID}/contribs/${CID}/files/1`, { method: 'PUT', raw: 'INST!', type: 'audio/wav' })).s === 200);
ok('the upload counts against the OWNER\'s storage, not the collaborator\'s', (await api(O, '/v1/cloud')).j.bytes === bytesBefore + 16 && (await api(E, '/v1/cloud')).j.bytes === eBefore, { o: (await api(O, '/v1/cloud')).j.bytes, bytesBefore });
ok('nobody else can upload into it', (await api(P, `/v1/collab/p/${PID}/contribs/${CID}/files/0`, { method: 'PUT', raw: 'hack', type: 'audio/wav' })).s === 404 && (await api(O, `/v1/collab/p/${PID}/contribs/${CID}/files/0`, { method: 'PUT', raw: 'hack', type: 'audio/wav' })).s === 403);
ok('submitting needs what and why', (await api(E, `/v1/collab/p/${PID}/contribs/${CID}/submit`, { body: { what: 'x' } })).s === 400);
ok('submit with what, why and what-for', (await api(E, `/v1/collab/p/${PID}/contribs/${CID}/submit`, { body: { what: 'Louder vocals', why: 'the verse was buried', forWhat: 'mixing improvements' } })).s === 200);
ok('a sent contribution can not be sent again or get new files', (await api(E, `/v1/collab/p/${PID}/contribs/${CID}/submit`, { body: {} })).s === 409 && (await api(E, `/v1/collab/p/${PID}/contribs/${CID}/files/0`, { method: 'PUT', raw: 'something', type: 'audio/wav' })).s === 403);
const oc = await api(O, `/v1/collab/p/${PID}/contribs`); const c1 = oc.j.contribs[0]; ok('the owner sees it: who, role, what, why, what-for, status', c1.id === CID && c1.member === 'engineer1' && c1.role === 'engineer' && c1.what === 'Louder vocals' && c1.why.includes('buried') && c1.forWhat === 'mixing improvements' && c1.status === 'pending' && c1.parts.join() === 'f0,f1', c1);
ok('it shows in Notifications > Projects, and in the pending count', (await api(O, '/v1/collab/notifications')).j.items.some(i => i.kind === 'contribution') && (await api(O, '/v1/collab/pending')).j.pending >= 1);
ok('the owner downloads its files', (await api(O, `/v1/collab/p/${PID}/contribs/${CID}/files/0`)).t === '11 bytes!!!');
{ const cl = await api(O, `/v1/collab/p/${PID}/contribs/${CID}/links`, { body: {} }); ok('signed links to a contribution\'s files work without a header, for the owner', cl.s === 200 && (await api(null, cl.j.links[0])).t === '11 bytes!!!');
  ok('...and a member who did not make it gets none', (await api(P, `/v1/collab/p/${PID}/contribs/${CID}/links`, { body: {} })).s === 404 && (await api(X, `/v1/collab/p/${PID}/contribs/${CID}/links`, { body: {} })).s === 404);
  const dr = await api(E, `/v1/collab/p/${PID}/contribs`, { body: { ...base, files: [{ name: 't.wav', size: 4 }] } }), tk = await api(E, `/v1/collab/p/${PID}/contribs/${dr.j.id}/files/0/ticket`, { body: {} });
  ok('an upload ticket lets the app PUT with no header; a tampered one is refused; nobody else can ask for one', tk.s === 200 && (await api(null, tk.j.url.slice(0, -3) + 'AAA', { method: 'PUT', raw: 'abcd', type: 'audio/wav' })).s === 403 && (await api(P, `/v1/collab/p/${PID}/contribs/${dr.j.id}/files/0/ticket`, { body: {} })).s === 404 && (await api(O, `/v1/collab/p/${PID}/contribs/${dr.j.id}/files/0/ticket`, { body: {} })).s === 404);
  ok('...and the ticket upload counts against the owner', (await api(null, tk.j.url, { method: 'PUT', raw: 'abcd', type: 'audio/wav' })).s === 200 && (await api(O, '/v1/cloud')).j.bytes === bytesBefore + 16 + 4);
  await api(E, `/v1/collab/p/${PID}/contribs/${dr.j.id}`, { method: 'DELETE' }); }
ok('Eddie may read his own; Paula and a stranger may not', (await api(E, `/v1/collab/p/${PID}/contribs/${CID}/files/1`)).t === 'INST!' && (await api(P, `/v1/collab/p/${PID}/contribs/${CID}/files/1`)).s === 404 && (await api(X, `/v1/collab/p/${PID}/contribs/${CID}/files/1`)).s === 404);
ok('Paula does not see Eddie\'s contributions', (await api(P, `/v1/collab/p/${PID}`)).j.contribs.length === 0 && (await api(P, `/v1/collab/p/${PID}/contribs`)).j.contribs.length === 0);
ok('the original song is untouched by the contribution (never overwritten)', (await api(O, '/v1/cloud/file/song1')).t === 'SECRET-song1' && (await api(E, `/v1/collab/p/${PID}/file/song1`)).t === 'SECRET-song1');
ok('a member can not decide on their own contribution', (await api(E, `/v1/collab/p/${PID}/contribs/${CID}/decide`, { body: { action: 'commit' } })).s === 403);
ok('an unknown part is refused', (await api(O, `/v1/collab/p/${PID}/contribs/${CID}/decide`, { body: { action: 'commit', parts: ['f9'] } })).s === 400);
const d1 = await api(O, `/v1/collab/p/${PID}/contribs/${CID}/decide`, { body: { action: 'commit', parts: ['f0'] } }); ok('commit only some parts: it is partial and the rest stay waiting', d1.j.status === 'partial' && d1.j.partsDone.join() === 'f0' && (await api(O, '/v1/collab/pending')).j.pending >= 1, d1);
const d2 = await api(O, `/v1/collab/p/${PID}/contribs/${CID}/decide`, { body: { action: 'commit', parts: ['f1'], overwrite: true } }); ok('commit the rest: committed, and Overwrite is recorded only because the owner chose it', d2.j.status === 'committed');
{ const h = (await api(O, `/v1/collab/p/${PID}/contribs`)).j.contribs[0].history; ok('history keeps both commits; only the one with Overwrite says so', h.length === 2 && !h[0].overwrite && h[1].overwrite === true && h[0].parts.join() === 'f0', h); }
ok('Eddie is told about the decision', (await api(E, '/v1/collab/notifications')).j.items.some(i => i.kind === 'decision' && /committed/.test(i.text)));
ok('a committed contribution can be recorded as restored (history), not recommitted', (await api(O, `/v1/collab/p/${PID}/contribs/${CID}/decide`, { body: { action: 'restore' } })).s === 200 && (await api(O, `/v1/collab/p/${PID}/contribs/${CID}/decide`, { body: { action: 'commit' } })).s === 409);
/* keep and decline */
const mkc = async (txt, who = E, fid = FID) => { const r = await api(who, `/v1/collab/p/${PID}/contribs`, { body: { area: 'songs', folder: fid, item: 'tB', what: txt, why: 'because', forWhat: 'arrangement change', files: [{ name: txt + '.wav', size: 3 }] } }); await api(who, `/v1/collab/p/${PID}/contribs/${r.j.id}/files/0`, { method: 'PUT', raw: 'abc', type: 'audio/wav' }); await api(who, `/v1/collab/p/${PID}/contribs/${r.j.id}/submit`, { body: {} }); return r.j.id; };
const K = await mkc('keepme'), DEC = await mkc('declineme');
ok('keep as a version', (await api(O, `/v1/collab/p/${PID}/contribs/${K}/decide`, { body: { action: 'keep' } })).j.status === 'kept');
ok('decline: it stays in the folder, marked declined, and can not be committed later', (await api(O, `/v1/collab/p/${PID}/contribs/${DEC}/decide`, { body: { action: 'decline' } })).j.status === 'declined' && (await api(O, `/v1/collab/p/${PID}/contribs/${DEC}/decide`, { body: { action: 'commit' } })).s === 409 && (await api(E, `/v1/collab/p/${PID}`)).j.contribs.find(c => c.id === DEC).status === 'declined');
ok('a kept one can still be committed later', (await api(O, `/v1/collab/p/${PID}/contribs/${K}/decide`, { body: { action: 'commit' } })).j.status === 'committed');
{ const w = await mkc('withdrawme'); const used = (await api(O, '/v1/cloud')).j.bytes; ok('withdrawing a waiting contribution frees the owner\'s space', (await api(E, `/v1/collab/p/${PID}/contribs/${w}`, { method: 'DELETE' })).s === 200 && (await api(O, '/v1/cloud')).j.bytes === used - 3); }

/* ---------- locking a collaborator out of their folder ---------- */
const PEND = await mkc('pendinglocked');
ok('owner locks the folder', (await api(O, `/v1/collab/p/${PID}/folders/${FID}`, { method: 'PUT', body: { locked: true } })).s === 200);
ok('locked: the folder is gone from Eddie\'s view, with his contributions in it', (await api(E, `/v1/collab/p/${PID}`)).j.folders.length === 0 && (await api(E, `/v1/collab/p/${PID}`)).j.contribs.length === 0);
ok('locked: Eddie can not start, upload, submit, withdraw or read', (await api(E, `/v1/collab/p/${PID}/contribs`, { body: base })).s === 403 && (await api(E, `/v1/collab/p/${PID}/contribs/${PEND}/files/0`)).s === 404 && (await api(E, `/v1/collab/p/${PID}/contribs/${PEND}`, { method: 'DELETE' })).s === 404 && (await api(E, `/v1/collab/p/${PID}/contribs`)).j.contribs.length === 0);
ok('locked: it stays for the owner, read-only (still listed, files still readable)', (await api(O, `/v1/collab/p/${PID}`)).j.folders.find(f => f.id === FID).locked === true && (await api(O, `/v1/collab/p/${PID}/contribs/${PEND}/files/0`)).t === 'abc');
ok('locked: Eddie still sees the rest he is allowed (songs)', !!(await api(E, `/v1/collab/p/${PID}`)).j.areas.songs);
ok('unlock brings it back', (await api(O, `/v1/collab/p/${PID}/folders/${FID}`, { method: 'PUT', body: { locked: false } })).s === 200 && (await api(E, `/v1/collab/p/${PID}`)).j.folders.length === 1);
ok('dropping Contribute on an area closes that area\'s folder by itself', (await api(O, `/v1/collab/p/${PID}/members/engineer1`, { method: 'PUT', body: lvl({ songs: 'view' }) })).s === 200 && (await api(E, `/v1/collab/p/${PID}`)).j.folders.length === 0);
await api(O, `/v1/collab/p/${PID}/members/engineer1`, { method: 'PUT', body: { role: 'engineer' } }); await api(O, `/v1/collab/p/${PID}/folders/${FID}`, { method: 'PUT', body: { locked: false } });

/* ---------- storage: the owner's limit ---------- */
{ const w = await api(E, `/v1/collab/p/${PID}/contribs`, { body: { ...base, files: [{ name: 'big.wav', size: 1000 }] } }); await db.prepare('UPDATE cloud_users SET plan = ?, limit_bytes = bytes + 10 WHERE uid = ?').bind('custom', 'owner0001').run();
  ok('when the owner\'s storage is full the upload stops (413)', (await api(E, `/v1/collab/p/${PID}/contribs/${w.j.id}/files/0`, { method: 'PUT', raw: 'X'.repeat(1000), type: 'audio/wav' })).s === 413);
  await db.prepare('UPDATE cloud_users SET plan = ?, limit_bytes = NULL WHERE uid = ?').bind('trial', 'owner0001').run(); await api(E, `/v1/collab/p/${PID}/contribs/${w.j.id}`, { method: 'DELETE' }); }

/* ---------- removing a member, with and without a copy ---------- */
const lkE = await api(E, `/v1/collab/p/${PID}/links`, { body: { keys: ['song1'] } });
const rmE = await api(O, `/v1/collab/p/${PID}/members/engineer1/remove`, { body: { copy: true } }); ok('remove Eddie and send him a copy', rmE.s === 200 && rmE.j.copied >= 3, rmE);
ok('removed: every route is 404 at once (project, files, links, contributions, folders)', (await api(E, `/v1/collab/p/${PID}`)).s === 404 && (await api(E, `/v1/collab/p/${PID}/file/song1`)).s === 404 && (await api(E, `/v1/collab/p/${PID}/links`, { body: { keys: ['song1'] } })).s === 404 && (await api(E, `/v1/collab/p/${PID}/contribs`)).s === 404 && (await api(E, `/v1/collab/p/${PID}/contribs`, { body: base })).s === 404);
ok('removed: a signed link they already had stops working', (await api(null, lkE.j.links.song1)).s === 404);
ok('removed: gone from Shared with me, and the old link code can not bring them back', (await api(E, '/v1/collab/mine')).j.shared.length === 0 && (await api(E, '/v1/collab/accept', { body: { code: CODE } })).s === 403);
ok('removed: the owner keeps the folder (locked) and the contributions', (await api(O, `/v1/collab/p/${PID}`)).j.folders.find(f => f.id === FID).locked === true && (await api(O, `/v1/collab/p/${PID}`)).j.contribs.length >= 4);
const cp = await api(E, '/v1/collab/copies'); ok('the copy of their own work is waiting for Eddie (his cloud, his Content Drawer)', cp.j.copies.length === 1 && cp.j.copies[0].files.length >= 3 && cp.j.copies[0].project === 'Night Drive', cp.j);
ok('...and he can download it from his own cloud', (await api(E, '/v1/cloud/file/' + cp.j.copies[0].files[0].key)).s === 200 && (await api(E, '/v1/cloud')).j.bytes > 0);
ok('...and the removal told him', (await api(E, '/v1/collab/notifications')).j.items.some(i => i.kind === 'removed'));
ok('ack removes the copy entry', (await api(E, `/v1/collab/copies/${cp.j.copies[0].id}/ack`, { body: {} })).s === 200 && (await api(E, '/v1/collab/copies')).j.copies.length === 0);
{ const l = await api(O, `/v1/collab/p/${PID}/invites`, { body: { kind: 'social', role: 'engineer', toUid: 'engineer1' } }); ok('a removed person can be invited again on purpose', (await api(E, '/v1/collab/accept', { body: { invite: l.j.id } })).s === 200 && (await api(E, `/v1/collab/p/${PID}`)).s === 200); }
const rmP = await api(O, `/v1/collab/p/${PID}/members/producer1/remove`, { body: { copy: false } }); ok('remove Paula without a copy: nothing is sent', rmP.s === 200 && rmP.j.copied === 0 && (await api(P, '/v1/collab/copies')).j.copies.length === 0 && (await api(P, `/v1/collab/p/${PID}`)).s === 404);
ok('only the owner removes people', (await api(E, `/v1/collab/p/${PID}/members/producer1/remove`, { body: {} })).s === 403);
ok('a member can leave; the owner is told, their folder locks', (await api(E, `/v1/collab/p/${PID}/leave`, { body: {} })).s === 200 && (await api(E, `/v1/collab/p/${PID}`)).s === 404 && (await api(O, '/v1/collab/notifications')).j.items.some(i => i.kind === 'left'));

/* ---------- the admin panel ---------- */
ok('admin: the panel has a Collaboration page with the on/off switch', (await api(null, '/admin')).t.includes('data-page="collab"') && (await api(null, '/admin')).t.includes('co-toggle'));
ok('admin: only admins', (await api(X, '/v1/admin/collab')).s === 403 && (await api(null, '/v1/admin/collab')).s === 401);
const al = await api(ADM, '/v1/admin/collab'); ok('admin: projects with members, invites, contributions and storage', al.s === 200 && al.j.on === true && al.j.projects[0].name === 'Night Drive' && al.j.projects[0].contribs >= 4 && al.j.projects[0].bytes > 0 && al.j.projects[0].owner.name === 'Olivia Owner', al.j);
const ad = await api(ADM, '/v1/admin/collab/' + PID), ads = JSON.stringify(ad.j); ok('admin: members, roles and invites, never file contents, area data or the what/why text', ad.s === 200 && ad.j.members.length >= 3 && !ads.includes('SECRET') && !ads.includes('PRIVATE LYRICS') && !ads.includes('Alpha') && !ads.includes('buried') && !ads.includes('Louder'), ad.j);
{ const l = await api(O, `/v1/collab/p/${PID}/invites`, { body: { kind: 'link', role: 'label' } }); ok('admin: revoke an invite link', (await api(ADM, `/v1/admin/collab/${PID}/invites/${l.j.id}/revoke`, { body: {} })).s === 200 && (await api(X, '/v1/collab/accept', { body: { code: l.j.code } })).s === 410); }
{ const l = await api(O, `/v1/collab/p/${PID}/invites`, { body: { kind: 'social', role: 'engineer', toUid: 'engineer1' } }); await api(E, '/v1/collab/accept', { body: { invite: l.j.id } }); }
ok('admin: remove a member', (await api(ADM, `/v1/admin/collab/${PID}/members/engineer1/remove`, { body: {} })).s === 200 && (await api(E, `/v1/collab/p/${PID}`)).s === 404);
ok('admin: a person who is not a member is 404', (await api(ADM, `/v1/admin/collab/${PID}/members/stranger1/remove`, { body: {} })).s === 404);
ok('admin: the switch is admin-only', (await api(X, '/v1/admin/collab/settings', { body: { on: false } })).s === 403 && (await api(ADM, '/v1/admin/collab/settings', { body: { on: 'no' } })).s === 400);
ok('admin: switching Collaboration off stops every collab route', (await api(ADM, '/v1/admin/collab/settings', { body: { on: false } })).j.on === false && (await api(O, '/v1/collab/mine')).s === 503 && (await api(O, `/v1/collab/p/${PID}`)).s === 503 && (await api(null, lk.j.links.song1)).s === 503);
ok('admin: and back on', (await api(ADM, '/v1/admin/collab/settings', { body: { on: true } })).j.on === true && (await api(O, '/v1/collab/mine')).s === 200);
ok('the invite page shows only the code, no project data', (await api(null, '/collab/join/' + CODE)).t.includes(CODE) && !(await api(null, '/collab/join/' + CODE)).t.includes('Night Drive'));
await mf.dispose();

/* ---------- plans: collaboration needs a paid owner once ENFORCE_PLANS is on ---------- */
{ const E2 = await mk({ ENFORCE_PLANS: '1' }), a2 = mkApi(E2.mf);
  ok('plans on: a free owner can not open a project for collaboration (402)', (await a2(O, '/v1/collab/projects', { body: { colId: 'c9', name: 'X' } })).s === 402);
  await a2(ADM, '/v1/admin/plan', { body: { uid: 'owner0001', plan: 'listener' } }); const r = await a2(O, '/v1/collab/projects', { body: { colId: 'c9', name: 'X' } });
  ok('plans on: a paid owner can', r.s === 200); ok('plans on: and invite', (await a2(O, `/v1/collab/p/${r.j.id}/invites`, { body: { kind: 'link', role: 'engineer' } })).s === 200);
  await a2(ADM, '/v1/admin/plan', { body: { uid: 'owner0001', plan: 'trial' } }); ok('plans on: downgraded, they can not invite more', (await a2(O, `/v1/collab/p/${r.j.id}/invites`, { body: { kind: 'link', role: 'engineer' } })).s === 402);
  await E2.mf.dispose(); }
console.log(fails ? fails + ' of ' + n + ' failed' : 'all ' + n + ' passed'); process.exit(fails ? 1 : 0);
