// Partners (034, src/partner.js): the admin grants the flag and ID, a partner makes a draft and publishes it with a recent sign-in + PIN, the creator edits
// their own release (and nobody else can), families, vinyl design, takedown. Miniflare, D1 and R2 in memory. Run: npm test
import { Miniflare } from 'miniflare';
import { readFileSync } from 'node:fs';
const { privateKey } = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
const TOKEN_KEY = JSON.stringify(await crypto.subtle.exportKey('jwk', privateKey));
const mf = new Miniflare({ modules: true, modulesRoot: new URL('../../..', import.meta.url).pathname, modulesRules: [{ type: 'ESModule', include: ['**/*.js'] }], scriptPath: new URL('../src/index.js', import.meta.url).pathname,
  compatibilityDate: '2024-11-01', d1Databases: ['DB'], r2Buckets: ['FILES'], bindings: { TOKEN_KEY, DEV_AUTH: '1', FIREBASE_PROJECT: 'compass-b7b11', ADMIN_EMAILS: 'admin@example.com' } });
const db = await mf.getD1Database('DB');
for (const st of readFileSync(new URL('../schema.sql', import.meta.url), 'utf8').replace(/--.*$/gm, '').split(';').map(s => s.trim()).filter(Boolean)) await db.prepare(st).run();
let fails = 0; const ok = (n, v, i) => { console.log((v ? 'PASS ' : 'FAIL ') + n + (!v && i !== undefined ? '  ' + JSON.stringify(i).slice(0, 300) : '')); if (!v) fails++; };
const call = async (path, { as, body, method } = {}) => { const r = await mf.dispatchFetch('http://x' + path, { method: method || (body ? 'POST' : 'GET'), headers: { ...(as ? { authorization: 'Bearer dev:' + as } : {}), 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }); let j = null; try { j = await r.clone().json(); } catch (e) { } return { s: r.status, j, r }; };
const ADMIN = 'a1:admin@example.com', PT = 'p1111111:pt@example.com', FRIEND = 'f2222222:f@example.com', STALE = 'p1111111:pt@example.com:1000';
const PNG = 'data:image/png;base64,' + Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]).toString('base64');
const b64 = n => Buffer.alloc(n, 7).toString('base64'), VER0 = Buffer.alloc(32, 9).toString('base64url');
await call('/v1/me/profile', { as: PT }); await call('/v1/me/profile', { as: FRIEND });
ok('a fan is not a partner', (await call('/v1/me/partner', { as: PT })).j.partner === false);
ok('a fan cannot make a release', (await call('/v1/me/releases', { as: PT, body: { title: 'X', artist: 'X' } })).s === 403);
ok('only admins list partners', (await call('/v1/admin/partners', { as: PT })).s === 403 && (await call('/v1/admin/partners', { as: PT, body: { uid: 'p1111111' } })).s === 403);
const g = await call('/v1/admin/partners', { as: ADMIN, body: { uid: 'p1111111', note: 'test' } });
ok('admin grants partner and gets an ID', g.s === 200 && /^ptn_[a-z0-9]{8}$/.test(g.j.partner_id), g.j);
ok('granting again keeps the same ID', (await call('/v1/admin/partners', { as: ADMIN, body: { uid: 'p1111111' } })).j.partner_id === g.j.partner_id);
ok('me/partner shows the ID', (await call('/v1/me/partner', { as: PT })).j.partnerId === g.j.partner_id);
const c = await call('/v1/me/releases', { as: PT, body: { title: 'Night Drive', artist: 'Pat', price: 500 } });
ok('a partner makes a draft (not listed)', c.s === 200 && c.j.release.listed === false && c.j.release.partner_id === g.j.partner_id, c.j); const id = c.j.release.id;
ok('the draft is not in the Store', !(await call('/v1/store')).j.releases.some(r => r.id === id));
ok('publishing needs a cover and a song', (await call(`/v1/me/releases/${id}/publish`, { as: PT, body: { verifier: VER0 } })).s === 400);
ok('cover upload', (await call(`/v1/me/releases/${id}/cover`, { as: PT, body: { data: PNG } })).s === 200);
ok('a non-image cover is refused', (await call(`/v1/me/releases/${id}/cover`, { as: PT, body: { data: 'data:image/png;base64,' + b64(20) } })).s === 400);
ok('song upload', (await call(`/v1/me/releases/${id}/file`, { as: PT, body: { name: '01 Night Drive.wav', data: b64(2000) } })).s === 200);
ok('a non-audio file is refused', (await call(`/v1/me/releases/${id}/file`, { as: PT, body: { name: 'x.html', data: b64(10) } })).s === 400);
ok('the draft cover is visible to its creator, not to others', (await call(`/v1/store/${id}/cover`, { as: PT })).s === 200 && (await call(`/v1/store/${id}/cover`, { as: FRIEND })).s === 404);
ok('another account cannot edit it', (await call(`/v1/me/releases/${id}`, { as: FRIEND, body: { title: 'Mine now' } })).s === 404);
ok('another account cannot upload or publish', (await call(`/v1/me/releases/${id}/file`, { as: FRIEND, body: { name: 'a.wav', data: b64(10) } })).s === 404 && (await call(`/v1/me/releases/${id}/publish`, { as: FRIEND, body: { verifier: VER0 } })).s === 404);
ok('the creator edits title, price, description', (await call(`/v1/me/releases/${id}`, { as: PT, body: { title: 'Night Drive II', price: 700, description: 'late' } })).j.release.price === 700);
ok('bad price is refused', (await call(`/v1/me/releases/${id}`, { as: PT, body: { price: -5 } })).s === 400);
// multipart song
const up = await call(`/v1/me/releases/${id}/mpu`, { as: PT, body: { name: '02 Long.wav' } }); const P = 5 * 1024 * 1024;
const p1 = await call(`/v1/me/releases/${id}/mpu/1`, { as: PT, body: { name: '02 Long.wav', uploadId: up.j.uploadId, data: b64(P) } }), p2 = await call(`/v1/me/releases/${id}/mpu/2`, { as: PT, body: { name: '02 Long.wav', uploadId: up.j.uploadId, data: b64(1000) } });
const dn = await call(`/v1/me/releases/${id}/mpu/done`, { as: PT, body: { name: '02 Long.wav', uploadId: up.j.uploadId, parts: [p1.j, p2.j] } });
ok('a big song goes up in parts', dn.s === 200 && dn.j.files.includes('02 Long.wav'), [up.j, p1.j, dn.j]);
ok('rename a song', (await call(`/v1/me/releases/${id}/file/rename`, { as: PT, body: { from: '02 Long.wav', to: '02 Longer.wav' } })).j.files.includes('02 Longer.wav'));
ok('reorder the tracklist', (await call(`/v1/me/releases/${id}/tracklist`, { as: PT, body: { order: ['02 Longer.wav', '01 Night Drive.wav', 'cover.png'].filter(f => f !== 'cover.png') } })).j.files[0] === '02 Longer.wav');
ok('a partial order is refused', (await call(`/v1/me/releases/${id}/tracklist`, { as: PT, body: { order: ['01 Night Drive.wav'] } })).s === 400);
// publish: stale sign-in, no PIN, wrong PIN, right PIN
const pubA = as => call(`/v1/me/releases/${id}/publish`, { as, body: { verifier: VER0 } });
const st = await pubA(STALE); ok('an old sign-in must sign in again', st.s === 401 && st.j.code === 'recent_signin', st.j);
ok('no PIN set: refused', (await pubA(PT)).s === 428);
// the account PIN is the messages PIN backup: made with the real crypto, checked through the same code the unlock route uses
const E = await import('../../../shared/e2e.js'); const idn = await E.createIdentity();
ok('message keys set up', (await call('/v1/msg/identity', { as: PT, body: { ecdh: idn.pub.ecdh, sign: idn.pub.sign } })).s === 200);
const bkp = await E.createPinBackup(idn, '4821'); ok('PIN backup saved', (await call('/v1/msg/backup', { as: PT, method: 'PUT', body: bkp })).s === 200);
const info = (await call('/v1/msg/backup', { as: PT })).j; const VER = await E.pinVerifier('4821', info.vsalt, info.iter), BAD = await E.pinVerifier('1111', info.vsalt, info.iter);
const pub = as => call(`/v1/me/releases/${id}/publish`, { as, body: { verifier: VER } });
const wrong = await call(`/v1/me/releases/${id}/publish`, { as: PT, body: { verifier: BAD } });
ok('a wrong PIN says tries left', wrong.s === 403 && typeof wrong.j.triesLeft === 'number' && wrong.j.triesLeft < 10, wrong.j);
ok('the right PIN publishes', (await pub(PT)).s === 200 && (await call('/v1/store')).j.releases.some(r => r.id === id));
ok('the PIN is never in the audit trail', !JSON.stringify((await db.prepare('SELECT * FROM admin_audit').all()).results).includes(VER));
for (let i = 0; i < 12; i++) await call(`/v1/me/releases/${id}/publish`, { as: PT, body: { verifier: BAD } });
const lk = await call(`/v1/me/releases/${id}/publish`, { as: PT, body: { verifier: VER } });
ok('too many wrong PINs lock it (the messages PIN lock)', lk.s === 423 || lk.s === 429, lk.j);
// family
const dl = await call('/v1/me/releases', { as: PT, body: { from: id, edition: 'deluxe' } });
ok('a deluxe joins the family', dl.s === 200 && dl.j.release.edition === 'deluxe' && dl.j.release.family === id && dl.j.release.title === 'Night Drive II (Deluxe)' && dl.j.release.cover, dl.j);
ok('a stranger cannot make a deluxe of it', (await call('/v1/me/releases', { as: FRIEND, body: { from: id, edition: 'deluxe' } })).s === 404);
ok('the Store shows family and edition', (await call('/v1/store')).j.releases.find(r => r.id === id).family === id);
// vinyl
ok('attach a vinyl panel', (await call(`/v1/me/releases/${id}/kit/vinyl/vFront`, { as: PT, method: 'PUT', body: { data: PNG } })).s === 200);
ok('a CD key is not a vinyl key', (await call(`/v1/me/releases/${id}/kit/vinyl/front`, { as: PT, method: 'PUT', body: { data: PNG } })).s === 405);
ok('a stranger cannot attach', (await call(`/v1/me/releases/${id}/kit/vinyl/vBack`, { as: FRIEND, method: 'PUT', body: { data: PNG } })).s === 404);
const vk = await call(`/v1/me/releases/${id}/kit/vinyl`, { as: PT, body: { bleed: 3.175 } });
ok('vinyl details saved', vk.j.vinylkit.keys[0] === 'vFront' && vk.j.vinylkit.bleed === 3.175, vk.j);
ok('the Store lists the vinyl', (await call('/v1/store')).j.releases.find(r => r.id === id).vinylkit.keys.includes('vFront'));
ok('the vinyl panel is public', (await call(`/v1/store/${id}/vinyl/vFront`)).s === 200);
ok('CD attaches the same way', (await call(`/v1/me/releases/${id}/kit/cd/front`, { as: PT, method: 'PUT', body: { data: PNG } })).s === 200 && (await call('/v1/store')).j.releases.find(r => r.id === id).cdkit.keys[0] === 'front');
// ownership of admin-made releases through artist_user
await call('/v1/admin/release', { as: ADMIN, body: { id: 'sxteen-ways-movie', title: 'Movie', artist: 'sxteen ways', free: true, listed: true, artistUser: 'sxteenways' } });
const am = await call('/v1/me/profile', { as: ADMIN }); ok('admin has @sxteenways', am.j.profile && am.j.profile.handle === 'sxteenways');
const owner = 'o3333333:owner@example.com'; await call('/v1/me/profile', { as: owner });
ok('an account without that handle cannot edit Movie', (await call('/v1/me/releases/sxteen-ways-movie', { as: owner, body: { title: 'x' } })).s === 404);
await db.prepare("UPDATE profiles SET handle = 'other' WHERE uid = 'a1'").run();
await db.prepare("UPDATE profiles SET handle = 'sxteenways' WHERE uid = 'o3333333'").run();
ok('the account linked to the artist edits Movie (legacy owner by artist_user)', (await call('/v1/me/releases/sxteen-ways-movie', { as: owner, body: { description: 'hi' } })).s === 200);
ok('and adds a vinyl to Movie', (await call('/v1/me/releases/sxteen-ways-movie/kit/vinyl/vFront', { as: owner, method: 'PUT', body: { data: PNG } })).s === 200);
ok('but is not a partner, so cannot make a brand new release', (await call('/v1/me/releases', { as: owner, body: { title: 'N', artist: 'N' } })).s === 403);
// applications: the Artist plan or higher, an admin decides
const APPLICANT = 'q4444444:app@example.com';
ok('a free account cannot apply', (await call('/v1/me/partner/apply', { as: APPLICANT, body: { note: 'hi' } })).s === 403 && (await call('/v1/me/partner', { as: APPLICANT })).j.canApply === false);
await call('/v1/admin/plan', { as: ADMIN, body: { uid: 'q4444444', plan: 'artist' } });
ok('an Artist plan account can apply', (await call('/v1/me/partner', { as: APPLICANT })).j.canApply === true && (await call('/v1/me/partner/apply', { as: APPLICANT, body: { note: 'I make beats' } })).s === 200);
ok('a second application waits for a decision', (await call('/v1/me/partner/apply', { as: APPLICANT, body: {} })).s === 409);
ok('only admins see applications', (await call('/v1/admin/partner-apps', { as: APPLICANT })).s === 403 && (await call('/v1/admin/partner-apps/q4444444/approve', { as: APPLICANT, body: {} })).s === 403);
const apps = await call('/v1/admin/partner-apps', { as: ADMIN }); ok('admin sees the application with the plan', apps.j.apps[0].uid === 'q4444444' && apps.j.apps[0].status === 'pending' && apps.j.apps[0].plan === 'artist' && apps.j.apps[0].note === 'I make beats', apps.j);
ok('approving makes a partner', (await call('/v1/admin/partner-apps/q4444444/approve', { as: ADMIN, body: {} })).s === 200 && /^ptn_/.test((await call('/v1/me/partner', { as: APPLICANT })).j.partnerId));
ok('a decided application cannot be decided again', (await call('/v1/admin/partner-apps/q4444444/reject', { as: ADMIN, body: {} })).s === 404);
// sales: copies, copies bought, revenue = price x copies bought, per day
const SELL = 'r5555555:s@example.com'; await call('/v1/admin/partners', { as: ADMIN, body: { uid: 'r5555555' } });
const sr = (await call('/v1/me/releases', { as: SELL, body: { title: 'Sold Out', artist: 'Sam', price: 300 } })).j.release; await call(`/v1/me/releases/${sr.id}/cover`, { as: SELL, body: { data: PNG } }); await call(`/v1/me/releases/${sr.id}/file`, { as: SELL, body: { name: '01 a.wav', data: b64(100) } });
await db.prepare("UPDATE releases SET listed = 1 WHERE id = ?").bind(sr.id).run(); const T0 = Date.now() - 864e5;
for (const [i, o] of ['purchase', 'purchase', 'free', 'gift'].entries()) await db.prepare("INSERT INTO tokens (id, release, owner, no, origin, minted) VALUES (?, ?, ?, ?, ?, ?)").bind('tok_t' + i, sr.id, 'buyer' + i, i + 1, o, T0 + i).run();
const sl = await call('/v1/me/sales', { as: SELL }); ok('sales: 4 copies, 2 bought, revenue is price x 2', sl.j.releases[0].copies === 4 && sl.j.releases[0].sold === 2 && sl.j.releases[0].cents === 600 && sl.j.total.cents === 600 && sl.j.days.length === 1 && sl.j.days[0].cents === 600, sl.j);
ok('sales only show my releases', (await call('/v1/me/sales', { as: FRIEND })).j.releases.length === 0);
// the website
const site = await mf.dispatchFetch('http://x/artists'); const html = await site.text();
ok('the Artists site is served as a page', site.status === 200 && /Music Store for Artists/.test(html) && /frame-ancestors/.test(site.headers.get('content-security-policy') || '') && /text\/html/.test(site.headers.get('content-type')));
{ const sc = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(x => x[1]).sort((a, b) => b.length - a.length)[0]; let good = true; try { new Function(sc); } catch (e) { good = e.message; } ok('its script parses', good === true, good); }
// "Add from my library": the artist's cloud library (users/<uid>/library.json) -> a release, copied inside the cloud
{ const R2 = await mf.getR2Bucket('FILES'), put = (k, u8) => R2.put(k, Uint8Array.from(u8).buffer), pngB = Buffer.from(PNG.split(',')[1], 'base64');
  ok('an empty cloud library lists no projects', (await call('/v1/me/library', { as: PT })).j.empty === true);
  ok('the library needs a sign-in', (await call('/v1/me/library')).s === 401);
  await put('users/p1111111/library.json', new TextEncoder().encode(JSON.stringify({ app: 'Compass', v: 2, cols: [{ id: 'col1', name: 'Blue Hour', artists: ['Pat'], type: 'album', cover: 'cv1', tracks: ['t1', 't2', 't3', 't4'], inCloud: true }, { id: 'col2', name: 'Local only', tracks: [], inCloud: false }],
    tracks: [{ id: 't1', title: 'Opening', ext: 'wav' }, { id: 't2', title: 'Mid / Tide', ext: 'mp3', versions: [{ id: 'v2', ext: 'flac' }], ver: 'v2' }, { id: 't3', title: 'Not uploaded', ext: 'wav' }, { id: 't4', title: 'Notes', ext: 'txt' }] })));
  await put('users/p1111111/files/t1', Buffer.alloc(3000, 1)); await put('users/p1111111/files/v2', Buffer.alloc(5000, 2)); await put('users/p1111111/files/art:cv1', pngB);
  const lib = await call('/v1/me/library', { as: PT }); ok('the project list shows cloud projects with song counts and the cover key', lib.j.projects.length === 1 && lib.j.projects[0].name === 'Blue Hour' && lib.j.projects[0].songCount === 3 && lib.j.projects[0].cover === 'art:cv1', lib.j);
  const one = await call('/v1/me/library/col1', { as: PT }); ok('one project lists its audio songs and which are in the cloud', one.s === 200 && one.j.songs.length === 3 && one.j.songs[0].inCloud && one.j.songs[1].ext === 'flac' && one.j.songs[1].inCloud && !one.j.songs[2].inCloud, one.j);
  ok('someone else cannot see it', (await call('/v1/me/library/col1', { as: FRIEND })).s === 404);
  const rr = (await call('/v1/me/releases', { as: ADMIN, body: { title: 'Blue Hour', artist: 'Pat', id: 'blue-hour-test', price: 300 } })).j.release.id;
  await db.prepare("UPDATE releases SET owner_uid = 'p1111111' WHERE id = ?").bind(rr).run();
  const im = await call(`/v1/me/releases/${rr}/import`, { as: PT, body: { colId: 'col1' } });
  ok('import copies cover and the songs that are in the cloud, in order, numbered', im.s === 200 && im.j.cover === true && im.j.added.join('|') === '01 Opening.wav|02 Mid Tide.flac' && im.j.release.songs.join('|') === '01 Opening.wav|02 Mid Tide.flac' && !!im.j.release.cover, im.j);
  ok('songs that are not in the cloud are skipped with a reason', im.j.skipped.length === 2 && /cloud/.test(im.j.skipped[0].why), im.j.skipped);
  ok('the files are stored in the release', !!(await R2.head(`releases/${rr}/cover.png`)) && !!(await R2.head(`releases/${rr}/01 Opening.wav`)));
  const im2 = await call(`/v1/me/releases/${rr}/import`, { as: PT, body: { colId: 'col1', songs: ['t2', 't1'], cover: false } });
  ok('importing again adds the picked songs after the others', im2.s === 200 && im2.j.cover === false && im2.j.added.length === 2 && im2.j.release.songs.length === 4, im2.j);
  ok('an unknown project is refused', (await call(`/v1/me/releases/${rr}/import`, { as: PT, body: { colId: 'nope' } })).s === 404);
  ok('another account cannot import into my release', (await call(`/v1/me/releases/${rr}/import`, { as: FRIEND, body: { colId: 'col1' } })).s === 404);
}
// admin: list, takedown, restore, revoke
const L = await call('/v1/admin/partners', { as: ADMIN }); ok('admin sees the partner and what they published', L.j.partners.find(x => x.uid === 'p1111111').releases.some(r => r.id === id), L.j);
ok('only admins take down', (await call(`/v1/admin/partner-release/${id}/takedown`, { as: PT, body: {} })).s === 403);
ok('admin takes it down', (await call(`/v1/admin/partner-release/${id}/takedown`, { as: ADMIN, body: { note: 'test' } })).s === 200 && !(await call('/v1/store')).j.releases.some(r => r.id === id));
ok('the creator cannot publish it again', (await call(`/v1/me/releases/${id}/publish`, { as: PT, body: { verifier: VER } })).s === 400);
ok('admin restores and relists', (await call(`/v1/admin/partner-release/${id}/restore`, { as: ADMIN, body: { relist: true } })).s === 200 && (await call('/v1/store')).j.releases.some(r => r.id === id));
ok('revoke', (await call(`/v1/admin/partners/p1111111/revoke`, { as: ADMIN, body: {} })).s === 200 && (await call('/v1/me/partner', { as: PT })).j.partner === false);
ok('a revoked partner cannot make new releases', (await call('/v1/me/releases', { as: PT, body: { title: 'Z', artist: 'Z' } })).s === 403);
ok('but still edits their own', (await call(`/v1/me/releases/${id}`, { as: PT, body: { title: 'Night Drive III' } })).s === 200);
ok('admin can edit anyone\'s release', (await call(`/v1/me/releases/${id}`, { as: ADMIN, body: { title: 'Night Drive IV' } })).s === 200);
console.log(fails ? fails + ' FAILED' : 'all passed'); await mf.dispose(); process.exit(fails ? 1 : 0);
