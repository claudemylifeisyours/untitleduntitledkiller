// Bad input never makes a 500 (bh-worker-hardening): a JSON body that is null, a list or a bare value, a list field that is not a list,
// and a web address with broken % escapes all get a clean 4xx. Miniflare, D1 and R2 in memory. Run: npm test
import { Miniflare } from 'miniflare';
import { readFileSync } from 'node:fs';

const { privateKey } = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
const TOKEN_KEY = JSON.stringify(await crypto.subtle.exportKey('jwk', privateKey));
const mf = new Miniflare({ modules: true, modulesRoot: new URL('../../..', import.meta.url).pathname, modulesRules: [{ type: 'ESModule', include: ['**/*.js'] }], scriptPath: new URL('../src/index.js', import.meta.url).pathname,
  compatibilityDate: '2024-11-01', d1Databases: ['DB'], r2Buckets: ['FILES'], bindings: { TOKEN_KEY, DEV_AUTH: '1', FIREBASE_PROJECT: 'compass-b7b11', ADMIN_EMAILS: 'admin@example.com' } });
const db = await mf.getD1Database('DB');
for (const st of readFileSync(new URL('../schema.sql', import.meta.url), 'utf8').replace(/--.*$/gm, '').split(';').map(s => s.trim()).filter(Boolean)) await db.prepare(st).run();

let fails = 0; const ok = (name, v, info) => { console.log((v ? 'PASS ' : 'FAIL ') + name + (!v && info !== undefined ? '  ' + JSON.stringify(info).slice(0, 400) : '')); if (!v) fails++; };
const A = 'ua:a@example.com', ADMIN = 'a1:admin@example.com';
const raw = async (path, as, method, body) => { const r = await mf.dispatchFetch('http://x' + path, { method, headers: { authorization: 'Bearer dev:' + as, 'content-type': 'application/json' }, body }); await r.text(); return r.status; };

/* a body that is valid JSON but not an object: every route that reads fields answers, none crashes */
for (const [what, path, method, as] of [['claim', '/v1/claim', 'POST', A], ['redeem a code', '/v1/redeem', 'POST', A], ['stream links', '/v1/stream', 'POST', A], ['the client log', '/v1/log', 'POST', A],
  ['a release', '/v1/admin/release', 'POST', ADMIN], ['codes', '/v1/admin/codes', 'POST', ADMIN], ['cloud have', '/v1/cloud/have', 'POST', A], ['cloud links', '/v1/cloud/links', 'POST', A], ['cloud remove', '/v1/cloud/remove', 'POST', A],
  ['cloud upload start', '/v1/cloud/mpu', 'POST', A], ['cloud upload done', '/v1/cloud/mpu/done', 'POST', A], ['cloud upload abort', '/v1/cloud/mpu/abort', 'POST', A], ['edits ack', '/v1/cloud/edits/ack', 'POST', A],
  ['buy ticket', '/v1/store/checkout/ticket', 'POST', A], ['hub relay link', '/v1/hub/relay-link', 'POST', A], ['hub ws ticket', '/v1/hub/ws-ticket', 'POST', A], ['call ticket', '/v1/call/ws-ticket', 'POST', A],
  ['start a chat', '/v1/msg/chats', 'POST', A]])
  for (const body of ['null', '[]', '"s"', '7'])
    { const s = await raw(path, as, method, body); ok(`${what}: a ${body} body is not a 500`, s < 500 || s === 503, s); } // 503: that feature is switched off in this setup

/* list fields that are not lists */
ok('cloud have: keys that is a string is a clean empty answer', (await raw('/v1/cloud/have', A, 'POST', '{"keys":"abc"}')) === 200);
ok('cloud links: keys that is an object is a clean empty answer', (await raw('/v1/cloud/links', A, 'POST', '{"keys":{"a":1}}')) === 200);
ok('cloud remove: keys that is a number is a clean empty answer', (await raw('/v1/cloud/remove', A, 'POST', '{"keys":5}')) === 200);
ok('cloud upload done: a parts list with nothing real in it is 400, not 500', (await raw('/v1/cloud/mpu/done', A, 'POST', '{"key":"k1","id":"x","parts":[null,5]}')) === 400);
ok('cloud upload: part 0 is refused', (await raw('/v1/cloud/mpu/0?key=k1&id=x', A, 'PUT', 'abc')) === 400);

/* broken % escapes in an address */
for (const path of ['/v1/cloud/file/%E0%A4%A', '/v1/admin/cdkit/%E0%A4%A', '/v1/admin/account/%E0%A4%A', '/v1/store/%E0%A4%A/cover'])
  ok('a broken escape in ' + path.replace(/%E0%A4%A/, '%E0%A4%A') + ' is 400', (await raw(path, ADMIN, 'GET')) === 400);

await mf.dispose(); console.log(fails ? fails + ' failed' : 'all passed'); process.exit(fails ? 1 : 0);
