// GIF covers: a cover that is a GIF stays the GIF file everywhere on the server (cloud files, Store release covers, share links).
// The GIF is built here from bytes: 2 frames, 1x1. Run: node test/gif-covers.mjs
import { Miniflare } from 'miniflare';
import { readFileSync } from 'node:fs';

const { privateKey } = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
const TOKEN_KEY = JSON.stringify(await crypto.subtle.exportKey('jwk', privateKey));
const mf = new Miniflare({ modules: true, modulesRoot: new URL('../../..', import.meta.url).pathname, modulesRules: [{ type: 'ESModule', include: ['**/*.js'] }], scriptPath: new URL('../src/index.js', import.meta.url).pathname,
  compatibilityDate: '2025-06-01', d1Databases: ['DB'], r2Buckets: ['FILES'], durableObjects: { CHATS: 'ChatRoom', HUBS: 'DeviceHub' }, bindings: { TOKEN_KEY, DEV_AUTH: '1', FIREBASE_PROJECT: 'compass-b7b11', ADMIN_EMAILS: 'admin@example.com' } });
const db = await mf.getD1Database('DB');
for (const st of readFileSync(new URL('../schema.sql', import.meta.url), 'utf8').replace(/--.*$/gm, '').split(';').map(s => s.trim()).filter(Boolean)) await db.prepare(st).run();
let fails = 0; const ok = (n, v, i) => { console.log((v ? 'PASS ' : 'FAIL ') + n + (!v && i !== undefined ? '  ' + JSON.stringify(i).slice(0, 300) : '')); if (!v) fails++; };
const hdr = as => as ? { authorization: 'Bearer dev:' + as } : {};
const call = async (path, { as, body, method } = {}) => { const r = await mf.dispatchFetch('http://x' + path, { method: method || (body ? 'POST' : 'GET'), headers: { ...hdr(as), 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }); const t = await r.text(); let j; try { j = JSON.parse(t); } catch (e) { j = t; } return { s: r.status, j }; };
const U = 'c1111111:cov@example.com', ADMIN = 'a1:admin@example.com', PT = 'p1111111:pt@example.com';

/* a 1x1, two-frame GIF89a: global palette (black, white), a graphic control extension and an image per frame */
const frame = idx => [0x21, 0xf9, 0x04, 0x00, 0x0a, 0x00, 0x00, 0x00, 0x2c, 0, 0, 0, 0, 1, 0, 1, 0, 0, 0x02, 0x02, 0x44 | idx, 0x01, 0x00];
const GIF = new Uint8Array([0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 1, 0, 1, 0, 0x80, 0, 0, 0, 0, 0, 255, 255, 255, 0x21, 0xff, 0x0b, ...Buffer.from('NETSCAPE2.0'), 0x03, 0x01, 0, 0, 0, ...frame(0), ...frame(1), 0x3b]);
const frames = b => { let n = 0; for (let i = 0; i < b.length - 1; i++) if (b[i] === 0x21 && b[i + 1] === 0xf9) n++; return n; };
const put = (as, key, body, type) => mf.dispatchFetch('http://x/v1/cloud/file/' + key, { method: 'PUT', headers: { ...hdr(as), ...(type ? { 'content-type': type } : {}) }, body });
const get = async (as, key) => { const r = await mf.dispatchFetch('http://x/v1/cloud/file/' + key, { headers: hdr(as) }); return { s: r.status, type: r.headers.get('content-type'), bytes: new Uint8Array(await r.arrayBuffer()) }; };
const head = b => String.fromCharCode(...b.slice(0, 6));
await call('/v1/me/profile', { as: U });
ok('the test GIF has two frames', frames(GIF) === 2 && head(GIF) === 'GIF89a');

/* the cloud keeps a GIF cover byte for byte */
const up = await put(U, 'art:gif1', GIF, 'image/gif');
ok('the cloud accepts a GIF cover', up.status === 200, up.status);
const g1 = await get(U, 'art:gif1');
ok('it comes back as image/gif', g1.s === 200 && g1.type === 'image/gif', g1.type);
ok('the file is unchanged (GIF89a, 2 frames)', head(g1.bytes) === 'GIF89a' && frames(g1.bytes) === 2 && g1.bytes.length === GIF.length && g1.bytes.every((v, i) => v === GIF[i]));

/* from a client that did not say what it was sending */
await put(U, 'art:gif2', GIF, 'application/octet-stream');
const g2 = await get(U, 'art:gif2');
ok('a GIF cover sent without a type is served as a GIF', g2.type === 'image/gif' && head(g2.bytes) === 'GIF89a', g2.type);

/* other covers are untouched */
await put(U, 'art:jpg1', new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2]), 'image/jpeg');
ok('a JPEG cover keeps its type', (await get(U, 'art:jpg1')).type === 'image/jpeg');

/* size: GIF covers up to 15 MB */
const big = await put(U, 'art:gifbig', new Uint8Array(15 * 1048576 + 1024).fill(1), 'image/gif');
ok('a GIF cover over 15 MB is refused with a plain message', big.status === 413 && /15 MB/.test(await big.text()), big.status);
ok('a GIF cover just under 15 MB is accepted', (await put(U, 'art:gifok', new Uint8Array(14 * 1048576), 'image/gif')).status === 200);

/* the Store: a partner's release takes a GIF cover and serves it as a GIF */
await call('/v1/me/profile', { as: PT });
await call('/v1/admin/partners', { as: ADMIN, body: { uid: 'p1111111', note: 'test' } });
const rel = (await call('/v1/me/releases', { as: PT, body: { title: 'Moving Cover', artist: 'Pat', price: 500 } })).j.release, dataUrl = b => 'data:image/gif;base64,' + Buffer.from(b).toString('base64');
const cv = await call(`/v1/me/releases/${rel.id}/cover`, { as: PT, body: { data: dataUrl(GIF) } });
ok('a release accepts a GIF cover', cv.s === 200, cv.j);
const sc = await mf.dispatchFetch(`http://x/v1/store/${rel.id}/cover`, { headers: hdr(PT) }), sb = new Uint8Array(await sc.arrayBuffer());
ok('the Store serves it as the same GIF', sc.status === 200 && sc.headers.get('content-type') === 'image/gif' && head(sb) === 'GIF89a' && frames(sb) === 2, sc.headers.get('content-type'));
const fake = await call(`/v1/me/releases/${rel.id}/cover`, { as: PT, body: { data: 'data:image/gif;base64,' + Buffer.alloc(20, 7).toString('base64') } });
ok('a file that is not a GIF is refused as one', fake.s === 400, fake.s);

console.log(fails ? fails + ' FAILED' : 'all passed'); await mf.dispose(); process.exit(fails ? 1 : 0);
