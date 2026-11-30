// Data safety (owner, 2026-11-29): a Store release (releases/<id>/ in R2) and an author's own project (users/<uid>/files/ in the cloud) are two separate things.
// Nothing a person can do to their cloud (remove files, delete one, remove everything, odd or hostile key names, a stolen-looking path) may delete or change a releases/ object,
// and removing a release's files never touches anyone's cloud. Miniflare, D1 and R2 in memory. Run: npm test
import { Miniflare } from 'miniflare';
import { readFileSync } from 'node:fs';
const { privateKey } = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
const mf = new Miniflare({ modules: true, modulesRoot: new URL('../../..', import.meta.url).pathname, modulesRules: [{ type: 'ESModule', include: ['**/*.js'] }], scriptPath: new URL('../src/index.js', import.meta.url).pathname,
  compatibilityDate: '2024-11-01', d1Databases: ['DB'], r2Buckets: ['FILES'], bindings: { TOKEN_KEY: JSON.stringify(await crypto.subtle.exportKey('jwk', privateKey)), DEV_AUTH: '1', FIREBASE_PROJECT: 'compass-b7b11', ADMIN_EMAILS: 'admin@example.com' } });
const db = await mf.getD1Database('DB'), R2 = await mf.getR2Bucket('FILES');
for (const st of readFileSync(new URL('../schema.sql', import.meta.url), 'utf8').replace(/--.*$/gm, '').split(';').map(s => s.trim()).filter(Boolean)) await db.prepare(st).run();
let fails = 0; const ok = (n, v, i) => { console.log((v ? 'PASS ' : 'FAIL ') + n + (!v && i !== undefined ? '  ' + JSON.stringify(i).slice(0, 300) : '')); if (!v) fails++; };
const call = async (path, { as, body, method, raw } = {}) => { const r = await mf.dispatchFetch('http://x' + path, { method: method || (body || raw ? 'POST' : 'GET'), headers: { ...(as ? { authorization: 'Bearer dev:' + as } : {}), 'content-type': 'application/json' }, body: raw ? raw : body ? JSON.stringify(body) : undefined }); let j = null; try { j = await r.clone().json(); } catch (e) { } return { s: r.status, j }; };
const ADMIN = 'a1:admin@example.com', AUTHOR = 'u9999999:author@example.com';
const bytes = n => new Uint8Array(n).fill(5);
const REL = ['releases/sxteen-ways-movie/01 Movie Intro.wav', 'releases/sxteen-ways-movie/02 Bring It Back.wav', 'releases/sxteen-ways-movie/cover.png', 'releases/sxteen-ways-movie/cd/front.png', 'releases/sxteen-ways-movie/vinyl/vFront.png'];
for (const k of REL) await R2.put(k, bytes(50), { httpMetadata: { contentType: 'audio/wav' } });
await call('/v1/admin/release', { as: ADMIN, body: { id: 'sxteen-ways-movie', title: 'Movie', artist: 'sxteen ways', free: true, listed: true, files: ['01 Movie Intro.wav', '02 Bring It Back.wav'] } });
const relKeys = async () => (await R2.list({ prefix: 'releases/' })).objects.map(o => o.key).sort().join('|'), before = await relKeys();
// the author's cloud: the same songs as their project (the app uploads them under the project's own file names)
await call('/v1/cloud/account', { as: AUTHOR });
for (const k of ['t1abc', 't2abc', 'art:cv1']) ok('cloud upload ' + k, (await call('/v1/cloud/file/' + encodeURIComponent(k), { as: AUTHOR, method: 'PUT', raw: bytes(300) })).s === 200);
const own = async () => (await R2.list({ prefix: 'users/u9999999/' })).objects.length;
ok('the author has 3 cloud files', await own() === 3, await own());
// hostile and odd key names: refused or ignored, never reaching releases/
const BAD = ['releases/sxteen-ways-movie/01 Movie Intro.wav', '../releases/sxteen-ways-movie/cover.png', '..%2Freleases%2Fsxteen-ways-movie%2Fcover.png', 'users/u9999999/../../releases/sxteen-ways-movie/cover.png', '/releases/sxteen-ways-movie/cover.png', 'releases:sxteen-ways-movie:cover.png', 'files/../../releases/sxteen-ways-movie/cd/front.png', 'u9999999/files/x'];
for (const k of BAD) { const a = await call('/v1/cloud/remove', { as: AUTHOR, body: { keys: [k] } }), b = await call('/v1/cloud/file/' + encodeURIComponent(k), { as: AUTHOR, method: 'DELETE' }), c = await call('/v1/cloud/file/' + k, { as: AUTHOR, method: 'DELETE' });
  ok('removing "' + k.slice(0, 40) + '" from the cloud leaves releases/ whole', (await relKeys()) === before, [a.s, b.s, c.s]); }
// removing the author's own project files, one by one and all at once
ok('removing a project file removes only that cloud file', (await call('/v1/cloud/remove', { as: AUTHOR, body: { keys: ['t1abc'] } })).s === 200 && await own() === 2 && (await relKeys()) === before);
ok('a name with spaces (like a Store song) is not even a cloud key', (await call('/v1/cloud/file/' + encodeURIComponent('01 Movie Intro.wav'), { as: AUTHOR, method: 'DELETE' })).s === 400 && (await relKeys()) === before);
const all = (await R2.list({ prefix: 'users/u9999999/files/' })).objects.map(o => o.key.slice('users/u9999999/files/'.length));
ok('removing every cloud file (the whole project and more) leaves releases/ whole', (await call('/v1/cloud/remove', { as: AUTHOR, body: { keys: all } })).s === 200 && await own() <= 1 && (await relKeys()) === before, { left: await own() });
ok('another account cannot remove the author\'s cloud files', (await call('/v1/cloud/remove', { as: 'z1:z@example.com', body: { keys: ['t2abc'] } })).s === 200 && (await R2.list({ prefix: 'users/u9999999/' })).objects.length === await own());
// and the other way round: a release's files going away never touches a cloud
await call('/v1/cloud/file/' + encodeURIComponent('t9abc'), { as: AUTHOR, method: 'PUT', raw: bytes(100) }); const cloudBefore = await own();
await call('/v1/admin/file/sxteen-ways-movie/02%20Bring%20It%20Back.wav', { as: ADMIN, method: 'DELETE' });
ok('removing a Store song leaves every cloud untouched', await own() === cloudBefore && !(await relKeys()).includes('02 Bring It Back.wav'));
ok('a stranger cannot delete or edit the release at all', (await call('/v1/me/releases/sxteen-ways-movie', { as: AUTHOR, method: 'DELETE' })).s === 404 && (await call('/v1/me/releases/sxteen-ways-movie/file/delete', { as: AUTHOR, body: { name: '01 Movie Intro.wav' } })).s === 404 && (await R2.head('releases/sxteen-ways-movie/01 Movie Intro.wav')) !== null);
console.log(fails ? fails + ' FAILED' : 'all passed'); await mf.dispose(); process.exit(fails ? 1 : 0);
