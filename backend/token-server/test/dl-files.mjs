// The /dl download store (installer, update feed, live app files): file names with spaces and brackets are served
// (store songs like "01 Movie Intro.wav"); paths that climb out of dl/ are not. Run: node test/dl-files.mjs
import { Miniflare } from 'miniflare';
const { privateKey } = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
const TOKEN_KEY = JSON.stringify(await crypto.subtle.exportKey('jwk', privateKey));
const mf = new Miniflare({ modules: true, modulesRoot: new URL('../../..', import.meta.url).pathname, modulesRules: [{ type: 'ESModule', include: ['**/*.js'] }], scriptPath: new URL('../src/index.js', import.meta.url).pathname, compatibilityDate: '2025-06-01',
  d1Databases: ['DB'], r2Buckets: ['FILES'], durableObjects: { CHATS: 'ChatRoom', HUBS: 'DeviceHub' }, bindings: { TOKEN_KEY, DEV_AUTH: '1', FIREBASE_PROJECT: 'compass-b7b11' } });
const R2 = await mf.getR2Bucket('FILES');
let fails = 0; const ok = (name, v, extra) => { console.log((v ? 'PASS ' : 'FAIL ') + name); if (!v) { fails++; if (extra !== undefined) console.log('   ', JSON.stringify(extra)); } };
await R2.put('dl/app/store/movie/01 Movie Intro.wav', 'RIFFintro'); await R2.put('dl/app/lib/a (copy).js', 'x=1'); await R2.put('secret.txt', 'no');
const get = async p => { const r = await mf.dispatchFetch('http://x' + p); return { s: r.status, t: await r.text() }; };
{ const r = await get('/dl/app/store/movie/01%20Movie%20Intro.wav'); ok('a name with spaces downloads', r.s === 200 && r.t === 'RIFFintro', r); }
{ const r = await get('/dl/app/lib/a%20(copy).js'); ok('a name with brackets downloads', r.s === 200 && r.t === 'x=1', r); }
{ const r = await get('/dl/app/store/movie/02%20Missing.wav'); ok('a missing file is 404', r.s === 404, r); }
{ const r = await get('/dl/..%2Fsecret.txt'); ok('climbing out of dl/ is refused', r.s !== 200 && r.t !== 'no', r); }
{ const r = await get('/dl/app//secret.txt'); ok('a double slash is refused', r.s !== 200, r); }
await R2.put('dl/app/index.html', 'NEW'); await R2.put('dl/apps/2.0.9/index.html', 'OLD');
{ const r = await get('/dl/app/index.html?v=2.0.9&t=1'); ok('a versioned request gets that version (mid-publish safe)', r.s === 200 && r.t === 'OLD', r); }
{ const r = await get('/dl/app/index.html?v=2.0.10'); ok('a version not kept falls back to the current file', r.s === 200 && r.t === 'NEW', r); }
{ const r = await get('/dl/app/index.html?v=../x'); ok('a bad version is ignored', r.s === 200 && r.t === 'NEW', r); }
await mf.dispose(); console.log(fails ? `${fails} FAILED` : 'all dl tests passed'); process.exit(fails ? 1 : 0);
