// Welcome album (owner, 2026-12-01): every account gets Movie as a digital album when it first lists its albums; once only; BIG HATER is not given. Run: npm test
import { Miniflare } from 'miniflare';
import { readFileSync } from 'node:fs';

const { privateKey } = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
const TOKEN_KEY = JSON.stringify(await crypto.subtle.exportKey('jwk', privateKey));
const mf = new Miniflare({ modules: true, modulesRoot: new URL('../../..', import.meta.url).pathname, modulesRules: [{ type: 'ESModule', include: ['**/*.js'] }], scriptPath: new URL('../src/index.js', import.meta.url).pathname,
  compatibilityDate: '2024-11-01', d1Databases: ['DB'], r2Buckets: ['FILES'], bindings: { TOKEN_KEY, DEV_AUTH: '1', FIREBASE_PROJECT: 'compass-b7b11', ADMIN_EMAILS: 'admin@example.com' } });
const db = await mf.getD1Database('DB');
for (const st of readFileSync(new URL('../schema.sql', import.meta.url), 'utf8').replace(/--.*$/gm, '').split(';').map(s => s.trim()).filter(Boolean)) await db.prepare(st).run();

let fails = 0; const ok = (name, v, info) => { console.log((v ? 'PASS ' : 'FAIL ') + name + (!v && info !== undefined ? '  ' + JSON.stringify(info).slice(0, 400) : '')); if (!v) fails++; };
const call = async (path, { as, body, method, raw, type } = {}) => { const r = await mf.dispatchFetch('http://x' + path, { method: method || (body || raw ? 'POST' : 'GET'), redirect: 'manual', headers: { ...(as ? { authorization: 'Bearer dev:' + as } : {}), 'content-type': type || 'application/json' }, body: raw || (body ? JSON.stringify(body) : undefined) }); const t = await r.text(); let j; try { j = JSON.parse(t); } catch (e) { j = t; } return { s: r.status, j, h: r.headers }; };


const ADMIN = 'a1:admin@example.com', NEW = 'n1:new@example.com', N2 = 'n2:two@example.com';
await call('/v1/admin/release', { as: ADMIN, body: { id: 'sxteen-ways-movie', title: 'Movie', artist: 'sxteen ways', free: true, listed: true } });
await call('/v1/admin/release', { as: ADMIN, body: { id: 'sxteen-ways-big-hater', title: 'BIG HATER', artist: 'sxteen ways', free: true, listed: true } });
const t1 = await call('/v1/tokens', { as: NEW });
const rels = (t1.j && t1.j.tokens || []).map(t => t.release);
ok('a new account lists Movie in its albums', rels.includes('sxteen-ways-movie'), t1);
ok('BIG HATER is not given (it stays a free Store album)', !rels.includes('sxteen-ways-big-hater'));
const t2 = await call('/v1/tokens', { as: NEW });
ok('listing again gives no second copy', (t2.j.tokens || []).filter(t => t.release === 'sxteen-ways-movie').length === 1);
const uid = (await db.prepare("SELECT owner FROM tokens WHERE release = 'sxteen-ways-movie' LIMIT 1").first()).owner;
await db.prepare("UPDATE tokens SET owner = 'someone-else' WHERE owner = ? AND release = 'sxteen-ways-movie'").bind(uid).run();
const t3 = await call('/v1/tokens', { as: NEW });
ok('an account that already had a copy (traded away) does not get another', !(t3.j.tokens || []).some(t => t.release === 'sxteen-ways-movie'), t3);
const claim = await call('/v1/claim', { as: NEW, body: { release: 'sxteen-ways-big-hater' } });
ok('BIG HATER can still be claimed free in the Store', claim.s === 200, claim);
await db.prepare("UPDATE releases SET listed = 0 WHERE id = 'sxteen-ways-movie'").run();
const t4 = await call('/v1/tokens', { as: N2 });
ok('nothing is given while Movie is not listed', !(t4.j.tokens || []).some(t => t.release === 'sxteen-ways-movie'), t4);
await mf.dispose();
console.log(fails ? fails + ' failed' : 'all welcome checks passed'); process.exit(fails ? 1 : 0);
