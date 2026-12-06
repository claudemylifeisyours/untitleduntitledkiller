// A profile's Albums grid: an unlisted release (a draft the person owns a copy of) shows its cover through a signed, expiring link;
// the plain cover route still refuses everyone else. Against the real worker: Miniflare, D1 and R2 in memory. Run: npm test
import { Miniflare } from 'miniflare';
import { readFileSync } from 'node:fs';

const { privateKey } = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
const TOKEN_KEY = JSON.stringify(await crypto.subtle.exportKey('jwk', privateKey));
const mf = new Miniflare({ modules: true, modulesRoot: new URL('../../..', import.meta.url).pathname, modulesRules: [{ type: 'ESModule', include: ['**/*.js'] }], scriptPath: new URL('../src/index.js', import.meta.url).pathname,
  compatibilityDate: '2024-11-01', d1Databases: ['DB'], r2Buckets: ['FILES'], bindings: { TOKEN_KEY, DEV_AUTH: '1', FIREBASE_PROJECT: 'compass-b7b11', ADMIN_EMAILS: 'admin@example.com' } });
const db = await mf.getD1Database('DB'), files = await mf.getR2Bucket('FILES');
for (const st of readFileSync(new URL('../schema.sql', import.meta.url), 'utf8').replace(/--.*$/gm, '').split(';').map(s => s.trim()).filter(Boolean)) await db.prepare(st).run();
let fails = 0; const ok = (name, v, info) => { console.log((v ? 'PASS ' : 'FAIL ') + name + (!v && info !== undefined ? '  ' + JSON.stringify(info).slice(0, 400) : '')); if (!v) fails++; };
const raw = (path, as) => mf.dispatchFetch('http://x' + path, { headers: as ? { authorization: 'Bearer dev:' + as } : {} });
const call = async (path, { as, body, method } = {}) => { const r = await mf.dispatchFetch('http://x' + path, { method: method || (body ? 'POST' : 'GET'), headers: { ...(as ? { authorization: 'Bearer dev:' + as } : {}), 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }); let j = null; try { j = await r.clone().json(); } catch (e) { } return { s: r.status, j }; };
const ADM = 'a1:admin@example.com', ANN = 'ua:ann@x.com', EVE = 'ue:eve@x.com';
await call('/v1/me/handle', { as: ANN, body: { handle: 'ann' } }); await call('/v1/me/handle', { as: EVE, body: { handle: 'eve' } });
const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
for (const [id, listed] of [['blueprint', false], ['movie', true]]) {
  await call('/v1/admin/release', { as: ADM, body: { id, title: id === 'blueprint' ? 'The Blueprint' : 'Movie', artist: 'sxteen ways', size: 5, listed } });
  await db.prepare('UPDATE releases SET cover = ?, listed = ? WHERE id = ?').bind('cover.png', listed ? 1 : 0, id).run();
  await files.put(`releases/${id}/cover.png`, png, { httpMetadata: { contentType: 'image/png' } });
  const codes = (await call('/v1/admin/codes', { as: ADM, body: { release: id, count: 1, batch: 't' } })).j.codes;
  ok('ann gets a copy of ' + id, (await call('/v1/redeem', { as: ANN, body: { code: codes[0] } })).s === 200);
}
await call('/v1/me/profile', { as: ANN, method: 'PUT', body: { show_collection: true } });
const prof = async () => (await call('/v1/u/ann', { as: EVE })).j, items = (await prof()).profile.collection || [], bp = items.find(x => x.release === 'blueprint'), mv = items.find(x => x.release === 'movie');
ok('collection lists both albums', !!bp && !!mv, items);
ok('the unlisted album gets a signed, expiring cover link', !!bp && /^\/v1\/store\/blueprint\/cover\?e=\d{10,16}&g=[A-Za-z0-9_-]{20,}$/.test(bp.cover), bp);
ok('the listed album keeps the plain public cover link', !!mv && mv.cover === '/v1/store/movie/cover', mv);
ok('albums are marked verified (minted copies)', !!bp && bp.verified === true);
const same = ((await prof()).profile.collection).find(x => x.release === 'blueprint');
ok('the link is stable within the hour (the browser can keep it)', same.cover === bp.cover);
await db.prepare("UPDATE releases SET files = ?, released = '2024-05-01' WHERE id = 'movie'").bind(JSON.stringify([{ name: 'a' }, { name: 'b' }])).run();
{ const mvc = ((await call('/v1/u/ann/collection', { as: EVE })).j.items || []).find(x => x.release === 'movie'); ok('collection items carry song count and year', mvc && mvc.songs === 2 && mvc.year === 2024, mvc); }
await call('/v1/me/profile', { as: ANN, method: 'PUT', body: { show_collection: false } });
{ const h = (await call('/v1/u/ann/collection', { as: EVE })).j; ok('toggle off: others see the count only', h.hidden === true && h.items.length === 0 && h.count === 2, h); }
await call('/v1/me/profile', { as: ANN, method: 'PUT', body: { show_collection: true } });
ok('the collection page endpoint signs too', ((await call('/v1/u/ann/collection', { as: EVE })).j.items || []).some(x => x.release === 'blueprint' && /[?&]g=/.test(x.cover)));
const sOut = await raw(bp.cover);
ok('the signed link opens with no sign-in (a plain image request)', sOut.status === 200 && /image\/png/.test(sOut.headers.get('content-type')) && /private/.test(sOut.headers.get('cache-control')), sOut.status);
ok('the plain cover route still refuses an unlisted cover signed out', (await raw('/v1/store/blueprint/cover')).status === 404);
ok('...and for someone who does not own it', (await raw('/v1/store/blueprint/cover', EVE)).status === 404);
ok('...but opens for its owner', (await raw('/v1/store/blueprint/cover', ANN)).status === 200);
const u = new URL('http://x' + bp.cover), e = u.searchParams.get('e'), g = u.searchParams.get('g');
ok('a changed signature gets nothing', (await raw(`/v1/store/blueprint/cover?e=${e}&g=${g.slice(0, -2)}AA`)).status === 404);
ok('a longer expiry gets nothing', (await raw(`/v1/store/blueprint/cover?e=${+e + 3600e3}&g=${g}`)).status === 404);
await call('/v1/admin/release', { as: ADM, body: { id: 'other', title: 'Other', artist: 'x', size: 5, listed: false } }); await db.prepare("UPDATE releases SET cover = 'cover.png' WHERE id = 'other'").run(); await files.put('releases/other/cover.png', png, { httpMetadata: { contentType: 'image/png' } });
ok('the signature does not open another (unlisted) release', (await raw(`/v1/store/other/cover?e=${e}&g=${g}`)).status === 404);
{ const { d } = JSON.parse(TOKEN_KEY), k = await crypto.subtle.importKey('raw', await crypto.subtle.digest('SHA-256', new TextEncoder().encode('stream:' + d)), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const b64u = b => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const sign = async (id, ex) => b64u(await crypto.subtle.sign('HMAC', k, new TextEncoder().encode('cover|' + id + '|' + ex)));
  const past = Date.now() - 60e3, fut = Math.ceil(Date.now() / 3600e3) * 3600e3 + 3600e3;
  ok('an expired signature (correctly signed) gets nothing', (await raw(`/v1/store/blueprint/cover?e=${past}&g=${await sign('blueprint', past)}`)).status === 404);
  ok('a correctly signed link works (test key matches the worker\'s)', (await raw(`/v1/store/blueprint/cover?e=${fut}&g=${await sign('blueprint', fut)}`)).status === 200);
  ok('a stream-link style body is not a cover signature', (await raw(`/v1/store/blueprint/cover?e=${fut}&g=${b64u(await crypto.subtle.sign('HMAC', k, new TextEncoder().encode('blueprint|' + fut)))}`)).status === 404); }
console.log(fails ? fails + ' FAILED' : 'all passed'); process.exit(fails ? 1 : 0);
