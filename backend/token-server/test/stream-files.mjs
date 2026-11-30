// Streaming a claimed album while its copy downloads: only the copy's owner can get stream links or files, a sealed copy gets none,
// and both the signed stream links (/v1/s/...) and the owner's /v1/files route answer HTTP Range (so seeking works). Run: node test/stream-files.mjs
import { Miniflare } from 'miniflare';
import { readFileSync } from 'node:fs';
const { privateKey } = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
const TOKEN_KEY = JSON.stringify(await crypto.subtle.exportKey('jwk', privateKey));
const mf = new Miniflare({ modules: true, modulesRoot: new URL('../../..', import.meta.url).pathname, modulesRules: [{ type: 'ESModule', include: ['**/*.js'] }], scriptPath: new URL('../src/index.js', import.meta.url).pathname, compatibilityDate: '2024-11-01',
  d1Databases: ['DB'], r2Buckets: ['FILES'], bindings: { TOKEN_KEY, DEV_AUTH: '1', FIREBASE_PROJECT: 'compass-b7b11', ADMIN_EMAILS: 'admin@example.com' } });
const db = await mf.getD1Database('DB');
for (const st of readFileSync(new URL('../schema.sql', import.meta.url), 'utf8').replace(/--.*$/gm, '').split(';').map(s => s.trim()).filter(Boolean)) await db.prepare(st).run();
const R2 = await mf.getR2Bucket('FILES'), BYTES = new Uint8Array(1000).map((_, i) => i % 251);
await R2.put('releases/free1/01 One.wav', BYTES, { httpMetadata: { contentType: 'audio/wav' } });
let fails = 0; const ok = (name, v, extra) => { console.log((v ? 'PASS ' : 'FAIL ') + name); if (!v) { fails++; if (extra !== undefined) console.log('   ', JSON.stringify(extra)); } };
const call = async (path, { as, body, headers } = {}) => { const r = await mf.dispatchFetch('http://x' + path, { method: body ? 'POST' : 'GET', headers: { ...(as ? { authorization: 'Bearer dev:' + as } : {}), ...(body ? { 'content-type': 'application/json' } : {}), ...(headers || {}) }, body: body ? JSON.stringify(body) : undefined }); return { s: r.status, r, j: await r.clone().json().catch(() => null) }; };
const A = 'u1:owner@example.com', B = 'u2:other@example.com';
await call('/v1/admin/release', { as: 'a1:admin@example.com', body: { id: 'free1', title: 'Free One', artist: 'sxteen ways', free: true, listed: true, files: ['01 One.wav'] } });
await call('/v1/claim', { as: A, body: { release: 'free1' } });
const t = (await call('/v1/tokens', { as: A })).j.tokens[0];
ok('a new free copy is sealed', t.redeemed === null);
ok('sealed: no stream links', (await call('/v1/stream', { as: A, body: { release: 'free1' } })).s === 409);
ok('sealed: no file, even with Range', (await call('/v1/files/free1/01%20One.wav', { as: A, headers: { range: 'bytes=0-9' } })).s === 409);
ok('opening it (redeem) works', (await call('/v1/tokens/' + t.id + '/redeem', { as: A, body: {} })).j.ok);
const st = await call('/v1/stream', { as: A, body: { release: 'free1' } }), url = st.j && st.j.urls && st.j.urls['01 One.wav'];
ok('the owner gets a stream link for each song', st.s === 200 && /^\/v1\/s\//.test(url), st);
ok('someone who does not own it gets no stream link', (await call('/v1/stream', { as: B, body: { release: 'free1' } })).s === 403);
ok('signed out gets no stream link', (await call('/v1/stream', { body: { release: 'free1' } })).s === 401);
{ const r = await call(url, { headers: { range: 'bytes=100-199' } }), b = new Uint8Array(await r.r.arrayBuffer());
  ok('stream link answers Range with 206 and the right bytes', r.s === 206 && r.r.headers.get('content-range') === 'bytes 100-199/1000' && b.length === 100 && b[0] === 100 % 251 && b[99] === 199 % 251, [r.s, r.r.headers.get('content-range'), b.length]); }
{ const r = await call(url, { headers: { range: 'bytes=900-' } }); ok('open-ended Range reaches the end (seeking near the end)', r.s === 206 && r.r.headers.get('content-range') === 'bytes 900-999/1000'); }
{ const r = await call(url, { headers: { range: 'bytes=5000-6000' } }); ok('a Range past the end is 416', r.s === 416); }
{ const r = await call(url), b = new Uint8Array(await r.r.arrayBuffer()); ok('without Range the whole song comes, and says it accepts ranges', r.s === 200 && b.length === 1000 && r.r.headers.get('accept-ranges') === 'bytes'); }
ok('a changed link is refused', (await call(url.slice(0, -3) + 'AAA')).s === 403);
{ const r = await call('/v1/files/free1/01%20One.wav', { as: A, headers: { range: 'bytes=10-19' } }), b = new Uint8Array(await r.r.arrayBuffer());
  ok('the owner\'s /v1/files route answers Range too', r.s === 206 && r.r.headers.get('content-range') === 'bytes 10-19/1000' && b.length === 10 && b[0] === 10, [r.s, r.r.headers.get('content-range')]); }
{ const r = await call('/v1/files/free1/01%20One.wav', { as: A }), b = new Uint8Array(await r.r.arrayBuffer()); ok('/v1/files without Range is the whole file', r.s === 200 && b.length === 1000 && r.r.headers.get('content-length') === '1000'); }
ok('not the owner: /v1/files is refused', (await call('/v1/files/free1/01%20One.wav', { as: B, headers: { range: 'bytes=0-9' } })).s === 403);
ok('signed out: /v1/files is refused', (await call('/v1/files/free1/01%20One.wav')).s === 401);
await mf.dispose(); console.log(fails ? `${fails} FAILED` : 'all stream tests passed'); process.exit(fails ? 1 : 0);
