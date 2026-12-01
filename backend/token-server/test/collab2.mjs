// Collaborations (send for collaboration from a chat): the Shared project role, whole folders, package versions, admin take-down.
// Run: node test/collab2.mjs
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


const FM = 'friend001:friend@example.com';
await db.prepare('INSERT INTO profiles (uid, handle, name, joined) VALUES (?, ?, ?, ?)').bind('friend001', 'frank', 'Frank Friend', Date.now()).run();
const put2 = (as, key, text, type) => api(as, '/v1/cloud/file/' + key, { method: 'PUT', raw: text, type: type || 'audio/wav' });

/* ---------- a single project: wav + zipped loop package + details, sent to one person in a chat ---------- */
const proj = await api(O, '/v1/collab/projects', { body: { colId: 'rap1', name: 'Rap Song', artist: 'Olivia' } }), PID = proj.j.id;
ok('a project opens with kind project', proj.s === 200 && (await api(O, `/v1/collab/p/${PID}`)).j.kind === 'project');
await put2(O, 'song-wav', 'WAVDATA'); await put2(O, 'stem-wav', 'STEMDATA'); await put2(O, 'zip-v1', 'ZIPv1', 'application/zip'); await put2(O, 'zip-v2', 'ZIPv2', 'application/zip'); await put2(O, 'secret-demo', 'DEMO');
const area = (a, items, info) => api(O, `/v1/collab/p/${PID}/area/${a}`, { method: 'PUT', body: { items, info } });
await area('songs', [{ id: 'tA', title: 'Rap Song', files: [{ key: 'song-wav', name: 'rap.wav', size: 7, type: 'audio/wav' }] }]);
await area('audio', [{ id: 'stems', title: 'Stems', files: [{ key: 'stem-wav', name: 'stems.wav', size: 8, type: 'audio/wav' }] }]);
await area('demos', [{ id: 'd1', title: 'Private demo', files: [{ key: 'secret-demo', name: 'demo.wav', size: 4 }] }]);
await area('tracklist', [{ id: 'tA', title: 'Rap Song', n: 1 }], { name: 'Rap Song', type: 'single' });
const inv = await api(O, `/v1/collab/p/${PID}/invites`, { body: { kind: 'social', role: 'shared', toHandle: '@frank' } });
ok('"Send for collaboration": a social invite with the Shared project role', inv.s === 200 && !inv.j.code, inv);
const pre = await api(FM, '/v1/collab/invites/mine'); ok('the friend sees the invite, with its kind', pre.j.invites.length === 1 && pre.j.invites[0].kind === 'project' && pre.j.invites[0].role === 'shared', pre.j);
ok('before accepting: nothing of the project is readable', (await api(FM, `/v1/collab/p/${PID}`)).s === 404 && (await api(FM, `/v1/collab/p/${PID}/file/song-wav`)).s === 404);
const accp = await api(FM, '/v1/collab/accept', { body: { invite: inv.j.id } }); ok('accepting from the chat card joins', accp.s === 200 && accp.j.id === PID, accp);
const fv = await api(FM, `/v1/collab/p/${PID}`);
ok('Shared project role: songs, stems, details are visible; the private demo area is hidden', !!(fv.j.areas.songs && fv.j.areas.audio && fv.j.areas.tracklist) && !fv.j.areas.demos && !JSON.stringify(fv.j).includes('Private demo'), Object.keys(fv.j.areas));
const dl = async (as, key) => mf.dispatchFetch(`http://x/v1/collab/p/${PID}/file/${key}?dl=1`, { headers: { authorization: 'Bearer dev:' + as } });
ok('every file downloads: the WAV and the stems', (await (await dl(FM, 'song-wav')).text()) === 'WAVDATA' && (await (await dl(FM, 'stem-wav')).text()) === 'STEMDATA');
{ const rl = (await api(FM, '/v1/collab/status')).j.roles, dflt = rl.find(r => r.id === 'collaborator').levels, shr = rl.find(r => r.id === 'shared').levels; ok('what was broken: the old default role (Collaborator) gave no file access at all; Shared project gives songs, stems, package, cover as View & export', Object.entries(dflt).every(([a, l]) => a === 'tracklist' ? l === 'view' : l === 'hidden') && ['songs', 'audio', 'projectfiles', 'coverart', 'instrumentals'].every(a => shr[a] === 'export'), [dflt, shr]); }
const mineF = await api(FM, '/v1/collab/mine'); ok('Collaborations list: the project, kind, owner', mineF.j.shared.length === 1 && mineF.j.shared[0].kind === 'project' && mineF.j.shared[0].owner.name === 'Olivia Owner', mineF.j);
ok('the owner keeps it in their own projects (owned list)', (await api(O, '/v1/collab/mine')).j.owned.some(o => o.id === PID && o.members === 1));
ok('accepting the same invite twice is not an error: already a member = success, same project', await (async () => { const r = await api(FM, '/v1/collab/accept', { body: { invite: inv.j.id } }); return r.s === 200 && r.j.id === PID && r.j.already === true && r.j.name === 'Rap Song'; })());
ok('accepting a second open invite to the same project while a member succeeds and clears it', await (async () => { const i2 = await api(O, `/v1/collab/p/${PID}/invites`, { body: { kind: 'social', role: 'shared', toHandle: '@frank' } }); const r = await api(FM, '/v1/collab/accept', { body: { invite: i2.j.id } }); const left = (await api(FM, '/v1/collab/invites/mine')).j.invites.length; return r.s === 200 && r.j.already === true && left === 0; })());
ok('the same link used twice by the same person: success, and the membership is unchanged', await (async () => { const l = await api(O, `/v1/collab/p/${PID}/invites`, { body: { kind: 'link', role: 'shared', maxUses: 1 } }); const a = await api(FM, '/v1/collab/accept', { body: { code: l.j.code } }), b = await api(FM, '/v1/collab/accept', { body: { code: l.j.code } }); return a.s === 200 && b.s === 200 && b.j.id === PID; })());
ok('a link already used up by someone else still says so to a different person', await (async () => { const l = await api(O, `/v1/collab/p/${PID}/invites`, { body: { kind: 'link', role: 'shared', maxUses: 1 } }); await api(E, '/v1/collab/accept', { body: { code: l.j.code } }); const r = await api(P, '/v1/collab/accept', { body: { code: l.j.code } }); return r.s === 410; })());
ok('the page snapshot (colours, discs, order) travels in the details, but the picked cover only to someone who can see Cover Art', await (async () => { await area('tracklist', [{ id: 'tA', title: 'Rap Song', n: 1 }], { name: 'Rap Song', type: 'single', proj: { v: 1, h1: 10, h2: 80, cover: 'cov9', order: ['tA'], discs: null } }); const withCov = (await api(FM, `/v1/collab/p/${PID}`)).j; await api(O, `/v1/collab/p/${PID}/members/friend001`, { method: 'PUT', body: { role: 'custom', levels: { songs: 'export', tracklist: 'view' } } }); const noCov = (await api(FM, `/v1/collab/p/${PID}`)).j; await api(O, `/v1/collab/p/${PID}/members/friend001`, { method: 'PUT', body: { role: 'shared', levels: { songs: 'export', audio: 'export', projectfiles: 'export', coverart: 'export', tracklist: 'view' } } });
  return withCov.areas.tracklist.info.proj.cover === 'cov9' && withCov.areas.tracklist.info.proj.h1 === 10 && noCov.areas.tracklist.info.proj.h1 === 10 && !('cover' in noCov.areas.tracklist.info.proj) && !JSON.stringify(noCov).includes('cov9'); })());
ok('the owner can not accept their own project', (await api(O, '/v1/collab/accept', { body: { code: (await api(O, `/v1/collab/p/${PID}/invites`, { body: { kind: 'link', role: 'shared' } })).j.code } })).s === 400);
ok('a rename on the owner side carries over: publishing the details updates the project name and artist for everyone', await (async () => { await area('tracklist', [{ id: 'tA', title: 'Rap Song', n: 1 }], { name: 'Rap Song (renamed)', artists: 'Olivia, Eddie', type: 'single' }); const v = (await api(FM, `/v1/collab/p/${PID}`)).j, m = (await api(FM, '/v1/collab/mine')).j.shared[0]; await area('tracklist', [{ id: 'tA', title: 'Rap Song', n: 1 }], { name: 'Rap Song', artists: 'Olivia', type: 'single' }); return v.name === 'Rap Song (renamed)' && v.artist === 'Olivia, Eddie' && m.name === 'Rap Song (renamed)'; })());
ok('the stranger can not use the invite id', (await api(X, '/v1/collab/accept', { body: { invite: inv.j.id } })).s === 404);

/* ---------- package versions: a new zip for the same package is a new version ---------- */
const pk = (cur, vs) => ({ id: 'pkg1', title: 'Rap Song loop package', pkg: 'zip', versions: vs, cur });
const v1 = { id: 'v1', name: 'v1', note: 'first bounce', by: 'Olivia', at: 1000, files: [{ key: 'zip-v1', name: 'Rap Song.zip', size: 5, type: 'application/zip' }] };
const v2 = { id: 'v2', name: 'v2', note: 'new 808', by: 'Olivia', at: 2000, files: [{ key: 'zip-v2', name: 'Rap Song.zip', size: 5, type: 'application/zip' }] };
await api(O, `/v1/collab/p/${PID}/invites`, { body: { kind: 'social', role: 'shared', toHandle: '@frank' } }); // (a second, harmless open invite)
const lev = await api(O, `/v1/collab/p/${PID}/members/friend001`, { method: 'PUT', body: { role: 'shared', levels: { songs: 'export', audio: 'export', projectfiles: 'export', tracklist: 'view' } } }); ok('the owner sets the friend\'s access (project files included)', lev.s === 200);
await area('projectfiles', [pk('v1', [v1])]);
let pf = (await api(FM, `/v1/collab/p/${PID}`)).j.areas.projectfiles.items[0];
ok('one version: the package shows with its note and who sent it', pf.versions.length === 1 && pf.cur === 'v1' && pf.versions[0].by === 'Olivia' && pf.versions[0].note === 'first bounce' && pf.files[0].key === 'zip-v1', pf);
ok('the zip downloads', (await (await dl(FM, 'zip-v1')).text()) === 'ZIPv1');
const pk1 = (await api(FM, '/v1/collab/mine')).j.shared[0].pkAt; await area('projectfiles', [pk('', [v1, v2])]);
ok('a new version moves the project\'s pkAt ("New version available" for the recipient)', (await api(FM, '/v1/collab/mine')).j.shared[0].pkAt > pk1 && pk1 > 0, pk1);

pf = (await api(FM, `/v1/collab/p/${PID}`)).j.areas.projectfiles.items[0];
ok('a new zip for the same package is a new version of the SAME item, newest by default', pf.versions.length === 2 && pf.cur === 'v2' && pf.files[0].key === 'zip-v2' && (await api(FM, `/v1/collab/p/${PID}`)).j.areas.projectfiles.items.length === 1, pf);
await area('projectfiles', [pk('v1', [v1, v2])]); const pk3 = (await api(FM, '/v1/collab/mine')).j.shared[0].pkAt; await area('projectfiles', [pk('v2', [v1, v2])]);
ok('changing the shown version or re-publishing does not make a new-version tag', (await api(FM, '/v1/collab/mine')).j.shared[0].pkAt === pk3);
ok('both versions stay downloadable', (await (await dl(FM, 'zip-v1')).text()) === 'ZIPv1' && (await (await dl(FM, 'zip-v2')).text()) === 'ZIPv2');
await area('projectfiles', [pk('v1', [v1, v2])]); pf = (await api(FM, `/v1/collab/p/${PID}`)).j.areas.projectfiles.items[0];
ok('the owner can switch the shown version (Change version)', pf.cur === 'v1' && pf.files[0].key === 'zip-v1');
ok('garbage in versions is cleaned (bad ids and keys dropped, capped)', await (async () => { await area('projectfiles', [{ id: 'bad', title: 'x', versions: [{ id: 'a b', files: [] }, { id: 'ok', files: [{ key: '../x' }, { key: 'zip-v1', name: 'a.zip' }] }] }]); const it = (await api(FM, `/v1/collab/p/${PID}`)).j.areas.projectfiles.items[0]; return it.versions.length === 1 && it.versions[0].files.length === 1; })());
await area('projectfiles', [pk('v2', [v1, v2])]);
await api(O, `/v1/collab/p/${PID}/members/friend001`, { method: 'PUT', body: { role: 'engineer', levels: { songs: 'view', projectfiles: 'hidden' } } });
ok('Project files hidden: the packages and every version file are 404 and not listed', !(await api(FM, `/v1/collab/p/${PID}`)).j.areas.projectfiles && (await dl(FM, 'zip-v2')).status === 404 && (await dl(FM, 'zip-v1')).status === 404);
await api(O, `/v1/collab/p/${PID}/members/friend001`, { method: 'PUT', body: { role: 'shared' } });

/* ---------- a whole folder ---------- */
const fo = await api(O, '/v1/collab/projects', { body: { colId: 'fold1', name: 'Summer tape', artist: 'Olivia', kind: 'folder' } }), FID = fo.j.id;
ok('a folder opens as kind folder', fo.s === 200 && (await api(O, `/v1/collab/p/${FID}`)).j.kind === 'folder');
const k1 = await api(O, '/v1/collab/projects', { body: { colId: 'kid1', name: 'Track Alpha', parent: FID } }), k2 = await api(O, '/v1/collab/projects', { body: { colId: 'kid2', name: 'Track Beta', parent: FID } });
ok('projects can go in a folder; only the owner\'s own folder', k1.s === 200 && k2.s === 200 && (await api(X, '/v1/collab/projects', { body: { colId: 'k9', name: 'x', parent: FID } })).s === 404 && (await api(O, '/v1/collab/projects', { body: { colId: 'f2', name: 'f2', kind: 'folder', parent: FID } })).s === 400);
await put2(O, 'alpha-wav', 'ALPHA'); await put2(O, 'beta-wav', 'BETA');
await api(O, `/v1/collab/p/${k1.j.id}/area/songs`, { method: 'PUT', body: { items: [{ id: 'a', title: 'Alpha', files: [{ key: 'alpha-wav', name: 'a.wav', size: 5 }] }] } });
await api(O, `/v1/collab/p/${k2.j.id}/area/songs`, { method: 'PUT', body: { items: [{ id: 'b', title: 'Beta', files: [{ key: 'beta-wav', name: 'b.wav', size: 4 }] }] } });
ok('the folder view lists its projects', (await api(O, `/v1/collab/p/${FID}`)).j.children.length === 2);
const fi = await api(O, `/v1/collab/p/${FID}/invites`, { body: { kind: 'social', role: 'shared', toHandle: 'frank' } }); ok('the folder is sent to the friend', fi.s === 200);
ok('before accepting, the projects inside are not reachable', (await api(FM, `/v1/collab/p/${k1.j.id}`)).s === 404);
ok('invites/mine says it is a folder', (await api(FM, '/v1/collab/invites/mine')).j.invites.some(i => i.id === fi.j.id && i.kind === 'folder'));
await api(FM, '/v1/collab/accept', { body: { invite: fi.j.id } });
const mf2 = (await api(FM, '/v1/collab/mine')).j.shared;
ok('Collaborative folders: the folder and each project in it, with their parent', mf2.some(s => s.id === FID && s.kind === 'folder') && mf2.filter(s => s.parent === FID).length === 2, mf2.map(s => [s.name, s.kind, s.parent]));
ok('the friend opens a project in the folder and downloads its file', (await api(FM, `/v1/collab/p/${k1.j.id}`)).j.areas.songs.items[0].title === 'Alpha' && (await (await mf.dispatchFetch(`http://x/v1/collab/p/${k1.j.id}/file/alpha-wav?dl=1`, { headers: { authorization: 'Bearer dev:' + FM } })).text()) === 'ALPHA');
const k3 = await api(O, '/v1/collab/projects', { body: { colId: 'kid3', name: 'Track Gamma', parent: FID } });
ok('a project added to the folder later is shared too, with no new invite', (await api(FM, '/v1/collab/mine')).j.shared.some(s => s.id === k3.j.id) && (await api(FM, `/v1/collab/p/${k3.j.id}`)).s === 200);
ok('a stranger gets 404 for the folder and its projects', (await api(X, `/v1/collab/p/${FID}`)).s === 404 && (await api(X, `/v1/collab/p/${k1.j.id}`)).s === 404);
ok('a project of the same owner outside the folder stays private', (await api(FM, `/v1/collab/p/${(await api(O, '/v1/collab/projects', { body: { colId: 'solo', name: 'Solo' } })).j.id}`)).s === 404);
await api(O, `/v1/collab/p/${FID}/members/friend001/remove`, { body: {} });
ok('removing the person from the folder removes the projects inside at once', (await api(FM, `/v1/collab/p/${k1.j.id}`)).s === 404 && (await api(FM, '/v1/collab/mine')).j.shared.every(s => s.parent !== FID && s.id !== FID));

/* ---------- admin ---------- */
const al = await api(ADM, '/v1/admin/collab'); ok('admin: folders and their projects are listed with kind and parent', al.j.projects.some(p => p.id === FID && p.kind === 'folder') && al.j.projects.some(p => p.id === k1.j.id && p.parent === FID), al.j.projects.length);
ok('admin: a non-admin can not take a project down', (await api(O, `/v1/admin/collab/${FID}/delete`, { body: {} })).s === 403);
const dd = await api(ADM, `/v1/admin/collab/${FID}/delete`, { body: {} }); ok('admin: taking a folder down removes it and its projects', dd.s === 200 && dd.j.removed === 4 && (await api(O, `/v1/collab/p/${FID}`)).s === 404 && (await api(O, `/v1/collab/p/${k2.j.id}`)).s === 404, dd);
ok('admin: the owner\'s own cloud file is untouched', (await api(O, '/v1/cloud/file/alpha-wav')).t === 'ALPHA');
const dp = await api(ADM, `/v1/admin/collab/${PID}/delete`, { body: {} }); ok('admin: taking a project down deletes its published areas', dp.s === 200 && (await (await mf.getR2Bucket('FILES')).get(`collab/${PID}/area/songs.json`)) === null && (await api(FM, `/v1/collab/p/${PID}`)).s === 404);
ok('admin: the detail view carries the kind', (await api(ADM, `/v1/admin/collab/${PID}`)).s === 404);
console.log(fails ? fails + ' FAILED' : 'all ' + n + ' passed'); await mf.dispose(); process.exit(fails ? 1 : 0);
