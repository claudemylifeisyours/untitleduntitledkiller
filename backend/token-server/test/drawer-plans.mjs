// Plan rules ON (ENFORCE_PLANS=1): the drawer's cloud sync is gated by the plan (cloud_users.plan) on the worker, which only the admin panel sets. Run: node test/drawer-plans.mjs
// Local test of the token server with Miniflare (D1 and R2 simulated in memory). Run: npm test
import { Miniflare } from 'miniflare';
import { readFileSync } from 'node:fs';

const { privateKey, publicKey } = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
const TOKEN_KEY = JSON.stringify(await crypto.subtle.exportKey('jwk', privateKey));
const mf = new Miniflare({ modules: true, modulesRoot: new URL('../../..', import.meta.url).pathname, modulesRules: [{ type: 'ESModule', include: ['**/*.js'] }], scriptPath: new URL('../src/index.js', import.meta.url).pathname, compatibilityDate: '2025-06-01',
  d1Databases: ['DB'], r2Buckets: ['FILES'], bindings: { TOKEN_KEY, DEV_AUTH: '1', ENFORCE_PLANS: '1', FIREBASE_PROJECT: 'compass-b7b11', ADMIN_EMAILS: 'admin@example.com' } });
const db = await mf.getD1Database('DB');
for (const st of readFileSync(new URL('../schema.sql', import.meta.url), 'utf8').replace(/--.*$/gm, '').split(';').map(s => s.trim()).filter(Boolean)) await db.prepare(st).run();
await db.prepare("INSERT INTO settings (key, value) VALUES ('freetracks', '0')").run(); // the plain plan rules; free tracks is tested in run.mjs
let fails = 0; const ok = (name, v) => { console.log((v ? 'PASS ' : 'FAIL ') + name); if (!v) fails++; };
const call = async (path, { as, body } = {}) => { const r = await mf.dispatchFetch('http://x' + path, { method: body ? 'POST' : 'GET', headers: { ...(as ? { authorization: 'Bearer dev:' + as } : {}), 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }); const t = await r.text(); let j; try { j = JSON.parse(t); } catch (e) { j = t; } return { s: r.status, j }; };

const A = { as: 'a1:admin@example.com' }, uid = 'drawer1234', me = { authorization: 'Bearer dev:' + uid + ':x@example.com' }, put = (k, b) => mf.dispatchFetch('http://x/v1/cloud/file/' + k, { method: 'PUT', headers: me, body: b });
const cl = async () => (await mf.dispatchFetch('http://x/v1/cloud', { headers: me })).json(), setPlan = (plan, extra = {}) => call('/v1/admin/plan', { ...A, body: { uid, plan, ...extra } });
{ const c = await cl(); ok('plan rules on: a new account is on the free trial: Free tier, no drawer sync, rules shown as on', c.tier === 'free' && c.drawerSync === false && c.enforced === true); }
ok('plan rules on: Free may still upload ordinary files (nothing existing changes)', (await put('song9', 'AB')).status === 200);
ok('plan rules on: Free is refused a drawer file', (await put('dr:abc1', 'DAW')).status === 403);
ok('plan rules on: and its streaming-copy spelling too', (await put('s:dr:abc1', 'DAW')).status === 403);
ok('plan rules on: a big drawer upload is refused to start', (await mf.dispatchFetch('http://x/v1/cloud/mpu', { method: 'POST', headers: me, body: JSON.stringify({ key: 'dr:big1', size: 6e6 }) })).status === 403);
ok('plan rules on: the app cannot set its own plan', (await mf.dispatchFetch('http://x/v1/admin/plan', { method: 'POST', headers: { ...me, 'content-type': 'application/json' }, body: JSON.stringify({ uid, plan: 'label' }) })).status === 403);
ok('plan rules on: a plan needs a valid name', (await setPlan('Gold Plan!')).s === 400);
{ const r = await setPlan('listener'), c = await cl(); ok('Listener brings 100 GB and no drawer sync', r.s === 200 && c.tier === 'listener' && c.limit === 100 * 1024 ** 3 && c.drawerSync === false && (await put('dr:abc1', 'DAW')).status === 403); }
{ const r = await setPlan('artist'), c = await cl(); ok('Artist brings 500 GB and drawer sync (the app reads it from the worker)', r.s === 200 && c.tier === 'artist' && c.limit === 500 * 1024 ** 3 && c.drawerSync === true && c.plan === 'artist'); }
ok('Artist uploads drawer files', (await put('dr:abc1', 'DAWFILE')).status === 200 && (await put('dr:abc2', 'MORE')).status === 200);
{ const big = await mf.dispatchFetch('http://x/v1/cloud/mpu', { method: 'POST', headers: me, body: JSON.stringify({ key: 'dr:big1', size: 6e6 }) }); ok('Artist may start a big drawer upload', big.status === 200); }
for (const [plan, gbs] of [['producer', 1024], ['collective', 3072], ['label', 10240]]) { await setPlan(plan); const c = await cl(); ok(plan + ' has ' + gbs + ' GB and drawer sync', c.tier === plan && c.limit === gbs * 1024 ** 3 && c.drawerSync); }
await setPlan('supporter', { gb: 500 }); ok('the old supporter plan counts as Artist level (nobody loses anything)', (await cl()).tier === 'artist' && (await cl()).drawerSync === true && (await put('dr:abc4', 'S')).status === 200);
await setPlan('custom', { gb: 50 }); ok('and so does a custom plan', (await cl()).tier === 'artist' && (await cl()).drawerSync === true);
await setPlan('artist');
const a1 = (await call('/v1/admin/account/' + uid, A)).j; ok('admin: account shows the plan, drawer usage and file count, and that rules are on', a1.cloud.tier === 'artist' && a1.cloud.drawerSync === true && a1.enforced === true && a1.drawer.files === 3 && a1.drawer.bytes === 12 && a1.drawer.list.some(f => f[0] === 'dr:abc1' && f[1] === 7));
ok('admin: the accounts list shows the plan', (await call('/v1/admin/accounts', A)).j.accounts.find(x => x.uid === uid).tier === 'artist');
ok('admin: only an admin may take a drawer file down', (await call('/v1/admin/drawer/remove', { as: 'u1:fan@example.com', body: { uid, key: 'dr:abc1' } })).s === 403);
ok('admin: it must be a drawer file', (await call('/v1/admin/drawer/remove', { ...A, body: { uid, key: 'song9' } })).s === 400);
const before = (await cl()).bytes, rm = await call('/v1/admin/drawer/remove', { ...A, body: { uid, key: 'dr:abc1' } });
ok('admin: takes a drawer file down and frees the space', rm.s === 200 && rm.j.freed === 7 && rm.j.drawer.files === 2 && (await cl()).bytes === before - 7 && (await mf.dispatchFetch('http://x/v1/cloud/file/dr:abc1', { headers: me })).status === 404);
ok('admin: the rest of their cloud is untouched', (await mf.dispatchFetch('http://x/v1/cloud/file/song9', { headers: me })).status === 200);
{ const u2 = 'trial98765', h2 = { authorization: 'Bearer dev:' + u2 + ':x@example.com' }; await mf.dispatchFetch('http://x/v1/cloud', { headers: h2 });
  const c0 = await (await mf.dispatchFetch('http://x/v1/cloud', { headers: h2 })).json(); ok('plan rules on: the trial shows its end date again', c0.enforced === true && typeof c0.trialEnds === 'number' && c0.canUpload === true);
  await db.prepare('UPDATE cloud_users SET trial_start = 0 WHERE uid = ?').bind(u2).run();
  ok('plan rules on: after the free week ordinary uploads stop (the same switch)', (await mf.dispatchFetch('http://x/v1/cloud/file/s1', { method: 'PUT', headers: h2, body: 'X' })).status === 402); }
await db.prepare('UPDATE cloud_users SET plan_until = ? WHERE uid = ?').bind(Date.now() - 1, uid).run();
ok('downgrade: an ended plan is Free again: no more drawer uploads', (await cl()).tier === 'free' && (await put('dr:abc3', 'NEW')).status === 403);
ok('downgrade: their files stay, can be read and deleted', (await mf.dispatchFetch('http://x/v1/cloud/file/dr:abc2', { headers: me })).status === 200 && (await mf.dispatchFetch('http://x/v1/cloud/file/dr:abc2', { method: 'DELETE', headers: me })).status === 200);
await setPlan('trial');
{ const pro = v => call('/v1/admin/pro', { ...A, body: { uid, pro: v } });
  ok('pro: only an admin can give Music Player Pro, and it needs true or false', (await call('/v1/admin/pro', { as: 'u1:fan@example.com', body: { uid, pro: true } })).s === 403 && (await pro('yes')).s === 400);
  ok('pro: the app cannot give itself Pro', (await mf.dispatchFetch('http://x/v1/admin/pro', { method: 'POST', headers: { ...me, 'content-type': 'application/json' }, body: JSON.stringify({ uid, pro: true }) })).status === 403);
  ok('pro: a Free account without Pro is still refused drawer sync', (await cl()).drawerSync === false && (await put('dr:pro1', 'X')).status === 403);
  ok('pro: with Pro the drawer gate passes on the free tier', (await pro(true)).j.pro === true && (await cl()).pro === true && (await cl()).tier === 'free' && (await cl()).drawerSync === true && (await put('dr:pro1', 'PRO')).status === 200);
  ok('pro: the admin sees it on the account', (await call('/v1/admin/account/' + uid, A)).j.cloud.pro === true);
  await db.prepare('UPDATE cloud_users SET limit_bytes = 2, plan = ? WHERE uid = ?').bind('custom', uid).run();
  ok('pro: the plan’s cloud space still applies (storage is needed to sync into)', (await put('dr:pro2', 'XXXXXXXX')).status === 413);
  await setPlan('trial'); ok('pro: taking Pro away closes the gate again', (await pro(false)).j.pro === false && (await cl()).drawerSync === false && (await put('dr:pro3', 'X')).status === 403); }
ok('downgrade: back on the trial is Free too', (await cl()).tier === 'free' && (await cl()).drawerSync === false);
await mf.dispose();
console.log(fails ? fails + ' failed' : 'all passed'); process.exit(fails ? 1 : 0);
