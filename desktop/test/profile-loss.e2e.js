// Profile data loss (fx-profloss) end to end: the real worker (Miniflare, D1 + R2) and the real Electron app. A Mac user reported that when the profile loaded badly the
// picture showed as a plain square and the info they had added was gone: the Edit form filled its boxes from a profile that had not loaded and Save sent every field empty.
// Proves nothing is lost when: the profile load fails, is slow, the avatar fails to load, the activity switch is toggled, the name or @handle is changed, or another
// account signs in on a failed load. Also checks the server refuses blanks that were not asked for.
// Run (Linux): xvfb-run -a -s "-screen 0 1600x1000x24" node desktop/test/profile-loss.e2e.js     Env: COMPASS_CFG (app data folder), ELECTRON, PLAYWRIGHT.
// Build first: cd desktop && node make-page.js
const PW = require(process.env.PLAYWRIGHT || 'playwright'), { _electron } = PW; const fs = require('fs'), path = require('path'), os = require('os');
const W = path.join(__dirname, '..'), WT = path.join(__dirname, '../..'), EXE = process.env.ELECTRON || path.join(W, 'node_modules/electron/dist/electron');
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'compass-pl-'));
if (!process.env.COMPASS_CFG) { console.error('Set COMPASS_CFG to an app data folder (it holds "Tamed Player")'); process.exit(2); }
const { Miniflare } = require(path.join(WT, 'backend/token-server/node_modules/miniflare'));
const sleep = ms => new Promise(r => setTimeout(r, ms));
let fails = 0, n = 0; const ok = (name, v, info) => { n++; console.log((v ? 'PASS ' : 'FAIL ') + name + (!v && info !== undefined ? '  ' + JSON.stringify(info).slice(0, 700) : '')); if (!v) fails++; };
let app, mf;

(async () => {
  const { privateKey } = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
  const TOKEN_KEY = JSON.stringify(await crypto.subtle.exportKey('jwk', privateKey));
  mf = new Miniflare({ modules: true, modulesRoot: path.resolve(WT), modulesRules: [{ type: 'ESModule', include: ['**/*.js'] }], scriptPath: WT + '/backend/token-server/src/index.js', compatibilityDate: '2024-11-01', host: '127.0.0.1', port: 0,
    d1Databases: ['DB'], r2Buckets: ['FILES'], durableObjects: { CHATS: 'ChatRoom', CALLBOX: 'CallBox', HUBS: 'DeviceHub' }, bindings: { TOKEN_KEY, DEV_AUTH: '1', FIREBASE_PROJECT: 'compass-b7b11', ADMIN_EMAILS: 'admin@example.com' } });
  const base = String(await mf.ready).replace(/\/$/, ''), db = await mf.getD1Database('DB');
  for (const st of fs.readFileSync(WT + '/backend/token-server/schema.sql', 'utf8').replace(/--.*$/gm, '').split(';').map(s => s.trim()).filter(Boolean)) await db.prepare(st).run();
  const call = async (as, p, { method, body } = {}) => { const r = await fetch(base + p, { method: method || (body ? 'POST' : 'GET'), headers: { authorization: 'Bearer dev:' + as, 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }); return { s: r.status, j: await r.json().catch(() => ({})) }; };
  const U = { alice: 'ua:alice@example.com', bob: 'ub:bob@example.com' };
  const FULL = { name: 'Alice Moreno', bio: 'Producer from Oslo. Beats all night.', location: 'Oslo', website: 'https://alice.example.com', instagram: 'alice_ig', tiktok: 'alice.tt', roles: ['artist', 'producer'] };
  await call(U.alice, '/v1/me/handle', { body: { handle: 'alice' } }); await call(U.alice, '/v1/me/profile', { method: 'PUT', body: FULL });
  await call(U.bob, '/v1/me/handle', { body: { handle: 'bob' } }); await call(U.bob, '/v1/me/profile', { method: 'PUT', body: { name: 'Bob', bio: 'Bobs bio' } });
  const server = async (as = U.alice) => { const p = (await call(as, '/v1/me/profile')).j.profile; return { name: p.name, bio: p.bio, location: p.location, website: p.website, instagram: p.instagram, tiktok: p.tiktok, roles: p.roles, avatar: p.avatar }; };

  /* alice has a real picture on the server */
  const CFG = path.join(TMP, 'cfg'); fs.cpSync(process.env.COMPASS_CFG, CFG, { recursive: true, preserveTimestamps: true }); for (const d of fs.readdirSync(CFG)) fs.rmSync(CFG + '/' + d + '/live', { recursive: true, force: true });
  app = await _electron.launch({ executablePath: EXE, args: ['--no-sandbox', W], cwd: W, env: { ...process.env, XDG_CONFIG_HOME: CFG } });
  const w = await app.firstWindow(), errs = []; w.on('pageerror', e => errs.push(e.message)); await w.setViewportSize({ width: 1500, height: 900 }); await sleep(6000);
  const png = await w.evaluate(() => { const c = document.createElement('canvas'); c.width = c.height = 400; const x = c.getContext('2d'); x.fillStyle = '#c33'; x.fillRect(0, 0, 400, 400); return c.toDataURL('image/png'); });
  const up = await call(U.alice, '/v1/me/avatar', { body: { data: png } }); ok('alice has a picture on the server', up.s === 200 && !!up.j.avatar, up);
  const GOOD = await server(); const GOODSTR = JSON.stringify(GOOD);

  /* every request the app makes to the profile / picture routes is recorded; the GET of the profile can be failed or delayed */
  await w.evaluate(async ([base, as]) => { try { obClose('skip'); } catch (e) { }
    window.__log = []; window.__ctl = { failGet: 0, delayGet: 0, failAll: false, as }; UI.socApi = base;
    UI.tokTest = { json: async (m, p, b) => { const C = window.__ctl; if (/\/v1\/me\/(profile|handle|avatar|banner|presence)/.test(p) && m !== 'GET') window.__log.push({ m, p, b: typeof b === 'string' ? JSON.parse(b) : b });
      if (/^\/v1\/me\/profile$/.test(p) && m === 'GET') { if (C.delayGet) await new Promise(r => setTimeout(r, C.delayGet)); if (C.failAll || C.failGet > 0) { C.failGet--; return { ok: false, error: 'offline' }; } }
      const [uid, email] = C.as.split(':'); const r = await fetch(base + p, { method: m, headers: { authorization: 'Bearer dev:' + uid + ':' + email, 'content-type': 'application/json' }, body: b == null ? undefined : typeof b === 'string' ? b : JSON.stringify(b) }); const j = await r.json().catch(() => ({})); return r.ok ? { ok: true, data: j } : { ok: false, error: j.error, status: r.status, data: j }; }, };
  }, [base, U.alice]);
  const signIn = (as, name) => w.evaluate(async ([as, name]) => { const [uid, email] = as.split(':'); window.__ctl.as = as; UI.acct = { available: true, signedIn: true, uid, name, email }; UI.acctProfile = null; UI.acctSrv = null; UI.profBusy = false; UI.profP = null; clearTimeout(UI.profRT); return profSync(); }, [as, name]);
  const puts = () => w.evaluate(() => window.__log.filter(x => x.m !== 'GET' && /me\/profile/.test(x.p)));
  const logAll = () => w.evaluate(() => window.__log.slice());
  const reset = () => w.evaluate(() => { window.__log = []; });
  const openMine = async () => { await w.evaluate(() => { UI.modal && closeModal(); openProfile(); }); await w.waitForSelector('#modal .pf', { timeout: 15000 }); await sleep(600); };
  const until = async (fn, arg, ms = 20000) => { try { await w.waitForFunction(fn, arg, { timeout: ms, polling: 200 }); return true; } catch (e) { return false; } };
  const editing = () => w.evaluate(() => !!(UI.pf && UI.pf.edit === 'profile' && document.querySelector('#pfe-name')));
  const boxes = () => w.evaluate(() => { const g = id => (document.getElementById(id) || {}).value; return { name: g('pfe-name'), bio: g('pfe-bio'), loc: g('pfe-loc'), web: g('pfe-web'), ig: g('pfe-ig'), tt: g('pfe-tt'), roles: [...document.querySelectorAll('.pfe-roles input:checked')].map(x => x.value) }; });

  /* ---------- 1. the profile load fails (offline blip, a 5xx, a bad token refresh) ---------- */
  await w.evaluate(() => { window.__ctl.failAll = true; });
  const okLoad = await signIn(U.alice, 'Alice');
  ok('the failed load is reported as not loaded', okLoad === false && await w.evaluate(() => !UI.acctSrv));
  ok('the app does not treat the stand-in as a loaded profile', await w.evaluate(() => !profReady() && !!(UI.acctProfile && UI.acctProfile._partial)));
  await openMine();
  await reset(); await w.evaluate(() => act('pfx-edit', { dataset: {} })); await sleep(1500);
  ok('Edit profile does not open an empty form while the profile has not loaded', !(await editing()), await boxes());
  /* even if something forces the form open and Save is pressed with empty boxes, nothing is sent */
  await w.evaluate(() => { UI.pf.edit = 'profile'; UI.pf.ed = null; pfPaint(); }); await sleep(400);
  const empties = await boxes(); ok('(forced open) the boxes are empty, as in the bug report', !empties.name && !empties.bio, empties);
  await w.evaluate(() => pfSave()); await sleep(800);
  ok('Save with empty boxes sends nothing to the server', (await puts()).length === 0, await puts());
  ok('and shows why', await w.evaluate(() => /hasn't loaded/.test((document.getElementById('pfe-err') || {}).textContent || '')));
  ok('the server profile is untouched', JSON.stringify(await server()) === GOODSTR, await server());
  await w.evaluate(() => { UI.pf.edit = null; pfPaint(); });
  /* the app keeps trying by itself and recovers when the network does */
  await w.evaluate(() => { window.__ctl.failAll = false; profRetry(0); });
  ok('the profile loads by itself after the network comes back (no restart)', await until(() => !!UI.acctSrv && UI.acctSrv.bio, null, 15000));
  ok('what loaded is the real profile', await w.evaluate(() => UI.acctSrv.bio) === FULL.bio && await w.evaluate(() => UI.acctSrv.location) === FULL.location);

  /* ---------- 2. a slow profile load: Edit during the wait ---------- */
  await w.evaluate(() => { window.__ctl.delayGet = 4000; });
  const slow = signIn(U.alice, 'Alice'); await sleep(300);
  await openMine(); await reset(); await w.evaluate(() => act('pfx-edit', { dataset: {} })); await sleep(500);
  ok('during a slow load Edit waits instead of opening an empty form', !(await editing()));
  await slow; ok('the slow load finishes', await w.evaluate(() => profReady()));
  await w.evaluate(() => { window.__ctl.delayGet = 0; });
  ok('the form opens by itself once the profile arrived, filled in', await until(() => !!document.querySelector('#pfe-bio') && document.querySelector('#pfe-bio').value.length > 3, null, 15000));
  let b = await boxes(); ok('every box shows the saved value', b.name === FULL.name && b.bio === FULL.bio && b.loc === FULL.location && b.web === FULL.website && b.ig === '@alice_ig' && b.tt === '@alice.tt' && b.roles.sort().join() === 'artist,producer', b);
  await w.evaluate(() => pfSave()); await sleep(900);
  ok('saving without changes sends nothing', (await puts()).length === 0, await puts());
  ok('the server profile is untouched', JSON.stringify(await server()) === GOODSTR);

  /* ---------- 3. a failed picture load ---------- */
  const hits = { n: 0, ok: 0 };
  await w.route('**/v1/pub/**', async route => { hits.n++; const u = new URL(route.request().url()); if (hits.n <= 2) return route.abort('failed'); const r = await fetch(base + u.pathname); hits.ok++; return route.fulfill({ status: r.status, headers: { 'content-type': r.headers.get('content-type') || 'image/png' }, body: Buffer.from(await r.arrayBuffer()) }); });
  await w.evaluate(() => { UI.modal && closeModal(); }); await reset();
  await w.evaluate(() => { profSet(UI.acctSrv); }); // loads the picture: the first two requests are dropped
  ok('the avatar is retried and loads', await until(() => /[?&]r=\d/.test((UI.acctProfile || {}).avatar || ''), null, 20000), { hits, av: await w.evaluate(() => (UI.acctProfile || {}).avatar) });
  ok('the avatar URL is still the real picture (not blanked)', await w.evaluate(() => !!UI.acctProfile.avatar && !!UI.acctSrv.avatar));
  /* the picture never loads at all: the app re-reads the profile, shows the stand-in, and writes nothing back */
  await w.unroute('**/v1/pub/**'); await w.route('**/v1/pub/**', r => r.abort('failed')); await reset();
  await w.evaluate(() => { UI.profPicTry = null; profSet(UI.acctSrv); });
  await sleep(26000);
  ok('a picture that never loads makes the app re-read the profile, not save', (await logAll()).filter(x => x.m !== 'GET').length === 0, await logAll());
  ok('the server still has the picture and every field', JSON.stringify(await server()) === GOODSTR, await server());
  ok('the app still holds the real avatar address (only the display fell back)', await w.evaluate(() => !!UI.acctSrv.avatar && !!UI.acctProfile.avatar));
  await w.unroute('**/v1/pub/**');

  /* ---------- 4. toggling "Show my activity" ---------- */
  await reset();
  await w.evaluate(() => presLoad()); await until(() => UI.pres && UI.pres.loaded);
  for (let i = 0; i < 3; i++) { await w.evaluate(() => presToggle()); await sleep(500); }
  const lg = await logAll();
  ok('toggling the activity switch sends only presence requests, never a profile save', lg.length >= 3 && lg.every(x => /presence/.test(x.p)), lg);
  ok('the profile is untouched after toggling', JSON.stringify(await server()) === GOODSTR);

  /* ---------- 5. renaming ---------- */
  await openMine(); await w.evaluate(() => act('pfx-edit', { dataset: {} })); await until(() => !!document.querySelector('#pfe-name')); await reset();
  await w.evaluate(() => { const e = document.getElementById('pfe-name'); e.value = 'Alice M'; }); await w.evaluate(() => pfSave()); await sleep(1200);
  const p1 = await puts();
  ok('renaming sends only the name', p1.length === 1 && JSON.stringify(Object.keys(p1[0].b)) === '["name"]', p1);
  let sv = await server(); ok('the server has the new name and everything else', sv.name === 'Alice M' && sv.bio === FULL.bio && sv.location === FULL.location && sv.website === FULL.website && sv.instagram === 'alice_ig' && sv.tiktok === 'alice.tt' && sv.roles.join() === 'artist,producer' && sv.avatar === GOOD.avatar, sv);
  /* the live update path after a rename (socMeChanged) writes nothing */
  await reset(); await w.evaluate(async () => { const r = await srvJson('POST', '/v1/me/handle', { handle: 'alice2' }); profSet(r.data.profile); }); await sleep(600);
  sv = await server(); ok('changing the @handle keeps every field', sv.name === 'Alice M' && sv.bio === FULL.bio && sv.location === FULL.location && sv.avatar === GOOD.avatar, sv);
  ok('the handle change sent one handle request and no profile save', (await logAll()).every(x => /handle/.test(x.p)));
  await w.evaluate(() => srvJson('POST', '/v1/me/handle', { handle: 'alice' }).then(r => profSet(r.data.profile)));
  /* emptying a box on purpose still works, and only that box */
  await openMine(); await w.evaluate(() => act('pfx-edit', { dataset: {} })); await until(() => !!document.querySelector('#pfe-bio')); await reset();
  await w.evaluate(() => { document.getElementById('pfe-bio').value = ''; }); await w.evaluate(() => pfSave()); await sleep(1200);
  const p2 = await puts(); ok('emptying the bio is sent as an explicit clear of only the bio', p2.length === 1 && JSON.stringify(p2[0].b) === '{"clear":["bio"]}', p2);
  sv = await server(); ok('the bio is gone on purpose and nothing else', sv.bio === '' && sv.name === 'Alice M' && sv.location === FULL.location && sv.website === FULL.website && sv.roles.join() === 'artist,producer', sv);

  /* ---------- 6. the server itself refuses a blanking save ---------- */
  const keep = await server(); const wipe = await call(U.alice, '/v1/me/profile', { method: 'PUT', body: { name: '', bio: '', location: '', website: '', instagram: '', tiktok: '', roles: [] } });
  ok('an all-blank save from any client (an old app, the phone) is refused', wipe.s === 409 && wipe.j.code === 'blank_needs_clear', wipe);
  ok('and nothing changed', JSON.stringify(await server()) === JSON.stringify(keep));

  /* ---------- 7. another account signing in on a failed load does not get alice's data ---------- */
  await w.evaluate(() => { window.__ctl.failAll = true; }); await signIn(U.bob, 'Bob');
  ok("bob's failed load does not leave alice's profile in the app", await w.evaluate(() => !UI.acctSrv && !(UI.acctProfile && UI.acctProfile.username)));
  await openMine(); await reset(); await w.evaluate(() => { UI.pf.edit = 'profile'; UI.pf.ed = null; pfPaint(); }); await w.evaluate(() => pfSave()); await sleep(600);
  ok("nothing is saved onto bob's profile", (await puts()).length === 0 && (await server(U.bob)).bio === 'Bobs bio', await server(U.bob));
  ok('no page errors', errs.length === 0, errs);

  console.log(fails ? fails + ' of ' + n + ' failed' : 'all ' + n + ' passed');
})().catch(e => { console.error(e); fails++; }).finally(async () => { try { await app.close(); } catch (e) { } try { await mf.dispose(); } catch (e) { } fs.rmSync(TMP, { recursive: true, force: true }); process.exit(fails ? 1 : 0); });
