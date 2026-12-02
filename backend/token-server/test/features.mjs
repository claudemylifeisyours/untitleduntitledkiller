// Feature switches (src/features.js): The Stream is off until an admin switches it on. Run: node test/features.mjs
import { Miniflare } from 'miniflare';
import { readFileSync } from 'node:fs';
import { adminPage } from '../src/admin.js';

const { privateKey } = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
const mf = new Miniflare({ modules: true, modulesRoot: new URL('../../..', import.meta.url).pathname, modulesRules: [{ type: 'ESModule', include: ['**/*.js'] }], scriptPath: new URL('../src/index.js', import.meta.url).pathname, compatibilityDate: '2024-11-01', compatibilityFlags: ['nodejs_compat'],
  d1Databases: ['DB'], r2Buckets: ['FILES'], bindings: { TOKEN_KEY: JSON.stringify(await crypto.subtle.exportKey('jwk', privateKey)), DEV_AUTH: '1', FIREBASE_PROJECT: 'compass-b7b11', ADMIN_EMAILS: 'admin@example.com' } });
const db = await mf.getD1Database('DB');
for (const st of readFileSync(new URL('../schema.sql', import.meta.url), 'utf8').replace(/--.*$/gm, '').split(';').map(s => s.trim()).filter(Boolean)) await db.prepare(st).run();
let fails = 0; const ok = (name, v, x) => { console.log((v ? 'PASS ' : 'FAIL ') + name); if (!v) { fails++; if (x !== undefined) console.log('   ', JSON.stringify(x).slice(0, 400)); } };
const call = async (path, { as, body, method } = {}) => { const r = await mf.dispatchFetch('http://x' + path, { method: method || (body ? 'POST' : 'GET'), headers: { ...(as ? { authorization: 'Bearer dev:' + as } : {}), 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }); let j = null; try { j = await r.json(); } catch (e) { } return { s: r.status, j }; };
const ADMIN = 'a1:admin@example.com', USER = 'u1:fan@example.com';

const g0 = await call('/v1/features');
ok('signed out can read the switches, and The Stream starts off', g0.s === 200 && g0.j.stream === false, g0);
ok('a non-admin cannot read the admin switch', (await call('/v1/admin/features', { as: USER })).s === 403);
ok('a non-admin cannot change it', (await call('/v1/admin/features', { as: USER, body: { stream: true } })).s === 403);
ok('signed out cannot change it', (await call('/v1/admin/features', { body: { stream: true } })).s === 401);
ok('an admin reads it: off', (await call('/v1/admin/features', { as: ADMIN })).j.stream === false);
ok('a bad value is refused', (await call('/v1/admin/features', { as: ADMIN, body: { stream: 'yes' } })).s === 400);
const on = await call('/v1/admin/features', { as: ADMIN, body: { stream: true } });
ok('an admin switches The Stream on', on.s === 200 && on.j.stream === true && !!on.j.at && on.j.by === 'admin@example.com', on);
ok('the public read follows', (await call('/v1/features')).j.stream === true);
ok('the change is in the audit log', (await db.prepare("SELECT COUNT(*) n FROM admin_audit WHERE action = 'features'").first()).n === 1);
ok('an admin switches it off again', (await call('/v1/admin/features', { as: ADMIN, body: { stream: false } })).j.stream === false && (await call('/v1/features')).j.stream === false);
ok('POST on the public route is refused', (await call('/v1/features', { body: {} })).s === 405);
ok('link downloads start on', (await call('/v1/features')).j.links === true);
const lo = await call('/v1/admin/features', { as: ADMIN, body: { links: false } });
ok('an admin switches link downloads off, The Stream stays as it was', lo.s === 200 && lo.j.links === false && lo.j.stream === false && (await call('/v1/features')).j.links === false, lo);
ok('switching The Stream keeps link downloads off', (await call('/v1/admin/features', { as: ADMIN, body: { stream: true } })).j.links === false);
await call('/v1/admin/features', { as: ADMIN, body: { stream: false, links: true } });
ok('both back', (await call('/v1/features')).j.links === true);
const html = adminPage({}, true);
ok('the admin page has the Stream switch', html.includes('id="ft-toggle"') && html.includes('id="ft-ltoggle"') && html.includes('/v1/admin/features'));
console.log(fails ? fails + ' FAILED' : 'all passed'); await mf.dispose(); process.exit(fails ? 1 : 0);
