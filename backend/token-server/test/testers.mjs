// Tester plan (owner, 2026-12-09): new accounts get the Tester plan while tester_mode is on — unlimited track uploads, plus
// 50 GB of APM (Content Drawer) storage locked until the owner approves the tester in the admin panel. Run: node test/testers.mjs
// Local test with Miniflare (D1 + R2 in memory). ENFORCE_PLANS is on to prove the tester gate holds even with plan rules on.
import { Miniflare } from 'miniflare';
import { readFileSync } from 'node:fs';

const { privateKey } = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
const TOKEN_KEY = JSON.stringify(await crypto.subtle.exportKey('jwk', privateKey));
const mf = new Miniflare({ modules: true, modulesRoot: new URL('../../..', import.meta.url).pathname, modulesRules: [{ type: 'ESModule', include: ['**/*.js'] }], scriptPath: new URL('../src/index.js', import.meta.url).pathname, compatibilityDate: '2025-06-01',
  d1Databases: ['DB'], r2Buckets: ['FILES'], bindings: { TOKEN_KEY, DEV_AUTH: '1', ENFORCE_PLANS: '1', FIREBASE_PROJECT: 'compass-b7b11', ADMIN_EMAILS: 'admin@example.com' } });
const db = await mf.getD1Database('DB');
for (const st of readFileSync(new URL('../schema.sql', import.meta.url), 'utf8').replace(/--.*$/gm, '').split(';').map(s => s.trim()).filter(Boolean)) await db.prepare(st).run();
let fails = 0; const ok = (name, v) => { console.log((v ? 'PASS ' : 'FAIL ') + name); if (!v) fails++; };
const A = { as: 'a1:admin@example.com' };
const call = async (path, { as, body } = {}) => { const r = await mf.dispatchFetch('http://x' + path, { method: body ? 'POST' : 'GET', headers: { ...(as ? { authorization: 'Bearer dev:' + as } : {}), 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }); const t = await r.text(); let j; try { j = JSON.parse(t); } catch (e) { j = t; } return { s: r.status, j }; };
const hdr = uid => ({ authorization: 'Bearer dev:' + uid + ':x@example.com' });
const cl = async uid => (await mf.dispatchFetch('http://x/v1/cloud', { headers: hdr(uid) })).json();
const put = (uid, k, b) => mf.dispatchFetch('http://x/v1/cloud/file/' + k, { method: 'PUT', headers: hdr(uid), body: b });
const mode = on => call('/v1/admin/tester-mode', { ...A, body: { on } });
const approve = (uid, okv) => call('/v1/admin/tester', { ...A, body: { uid, ok: okv } });

// default off: a new account is the plain trial, not a tester
{ const c = await cl('plainuser1'); ok('tester_mode off by default: a new account is the plain trial, not a tester', c.plan === 'trial' && !c.tester && c.apm.enabled === false && c.apm.quotaGb === 0); }

// the app cannot toggle tester_mode or approve; the flags need a boolean
ok('only an admin can switch tester_mode', (await call('/v1/admin/tester-mode', { as: 'u1:fan@example.com', body: { on: true } })).s === 403);
ok('tester_mode needs a boolean', (await mode('yes')).s === 400);
ok('only an admin can approve a tester', (await call('/v1/admin/tester', { as: 'u1:fan@example.com', body: { uid: 'x', ok: true } })).s === 403);
ok('approve needs ok: true or false', (await approve('tester0001', 'yes')).s === 400);

// switch it on; a new account is now a tester
ok('admin switches tester_mode on', (await mode(true)).j.mode === true);
{ const c = await cl('tester0001'); ok('a new account is a tester: unlimited tracks, 50 GB APM pending, drawer locked', c.plan === 'tester' && c.tester === true && c.tracks && c.tracks.unlimited === true && c.apm && c.apm.quotaGb === 50 && c.apm.status === 'pending' && c.testerApproved === false && c.drawerSync === false && c.canUpload === true && c.limit === 50 * 1024 ** 3); }
ok('a tester uploads ordinary track files (unlimited), even with plan rules on', (await put('tester0001', 'song1', 'AUDIO')).status === 200 && (await put('tester0001', 'song2', 'MORE')).status === 200);
ok('a pending tester is refused a drawer (APM) file', (await put('tester0001', 'dr:kit1', 'DAW')).status === 403);
ok('and the streaming-copy spelling too', (await put('tester0001', 's:dr:kit1', 'DAW')).status === 403);
ok('a pending tester cannot start a big drawer upload', (await mf.dispatchFetch('http://x/v1/cloud/mpu', { method: 'POST', headers: hdr('tester0001'), body: JSON.stringify({ key: 'dr:big1', size: 6e6 }) })).status === 403);

// approve: APM unlocks
ok('admin approves the tester', (await approve('tester0001', true)).j.approved === true);
{ const c = await cl('tester0001'); ok('approved: APM is active and the drawer syncs', c.apm.status === 'active' && c.testerApproved === true && c.drawerSync === true); }
ok('an approved tester uploads a drawer (APM) file', (await put('tester0001', 'dr:kit1', 'DAWFILE')).status === 200);

// revoke: APM locks again, uploaded files stay
ok('admin revokes the tester', (await approve('tester0001', false)).j.approved === false);
{ const c = await cl('tester0001'); ok('revoked: APM pending again, drawer locked', c.apm.status === 'pending' && c.drawerSync === false && (await put('tester0001', 'dr:kit2', 'X')).status === 403); }
ok('revoke keeps the already-uploaded drawer file readable', (await mf.dispatchFetch('http://x/v1/cloud/file/dr:kit1', { headers: hdr('tester0001') })).status === 200);

// backfill: an account made while mode was off becomes a tester on next access once mode is on
ok('the plain account from before is still trial while untouched', (await db.prepare('SELECT plan, tester FROM cloud_users WHERE uid = ?').bind('plainuser1').first()).plan === 'trial');
{ const c = await cl('plainuser1'); ok('an existing trial account is backfilled to a tester on next access', c.plan === 'tester' && c.tester === true && c.apm.status === 'pending'); }

// admin testers list: counts, search, mode
{ const l = (await call('/v1/admin/testers', A)).j; ok('testers list: mode on, 50 GB each, two testers (one approved earlier then revoked = both pending)', l.mode === true && l.apmGb === 50 && l.counts.total === 2 && l.counts.pending === 2 && l.counts.approved === 0); }
await approve('tester0001', true);
{ const l = (await call('/v1/admin/testers?status=approved', A)).j; ok('testers list: status=approved shows only the approved one', l.testers.length === 1 && l.testers[0].uid === 'tester0001' && l.testers[0].approved === true); }
{ const l = (await call('/v1/admin/testers?status=pending', A)).j; ok('testers list: status=pending shows only the pending one', l.testers.every(t => !t.approved) && l.testers.some(t => t.uid === 'plainuser1')); }
{ const l = (await call('/v1/admin/testers?q=plainuser1', A)).j; ok('testers list: search by account ID finds the one', l.testers.length === 1 && l.testers[0].uid === 'plainuser1'); }
{ const d = (await call('/v1/admin/account/tester0001', A)).j; ok('admin account view shows tester + apmOk', d.cloud.tester === true && d.cloud.apmOk === true && d.cloud.apmGb === 50); }

// switch off: a brand-new account is the plain trial again (existing testers keep the plan)
ok('admin switches tester_mode off', (await mode(false)).j.mode === false);
{ const c = await cl('plainuser2'); ok('with tester_mode off a brand-new account is the plain trial again', c.plan === 'trial' && !c.tester); }
{ const c = await cl('tester0001'); ok('an existing tester keeps the Tester plan after mode is switched off', c.plan === 'tester' && c.tester === true); }

await mf.dispose();
console.log(fails ? fails + ' failed' : 'all passed'); process.exit(fails ? 1 : 0);
