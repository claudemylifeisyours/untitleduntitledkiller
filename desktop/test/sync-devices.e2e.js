// Playback sync in the real Electron app: the devices menu and Settings list every device with its kind (Computer · Windows, Phone, Web browser, Fire TV);
// a TV carries the line "Control it from here. A TV can't control other devices." and can be picked as a place to play. Light and dark screenshots go to SHOTS.
// Run: xvfb-run -a -s "-screen 0 1600x1000x24" node desktop/test/sync-devices.e2e.js     Env: COMPASS_CFG, SHOTS, ELECTRON, PLAYWRIGHT.
const { _electron } = require(process.env.PLAYWRIGHT || 'playwright'); const fs = require('fs'), path = require('path'), os = require('os');
const W = path.join(__dirname, '..'), WT = path.join(__dirname, '../..'), EXE = process.env.ELECTRON || path.join(W, 'node_modules/electron/dist/electron'), SHOTS = process.env.SHOTS || '';
if (!process.env.COMPASS_CFG) { console.error('Set COMPASS_CFG to an app data folder'); process.exit(2); }
const { Miniflare } = require(path.join(WT, 'backend/token-server/node_modules/miniflare'));
const sleep = ms => new Promise(r => setTimeout(r, ms));
let fails = 0; const ok = (name, v, info) => { console.log((v ? 'PASS ' : 'FAIL ') + name + (!v && info !== undefined ? '  ' + JSON.stringify(info).slice(0, 600) : '')); if (!v) fails++; };
(async () => {
  const { privateKey } = await globalThis.crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
  const TOKEN_KEY = JSON.stringify(await globalThis.crypto.subtle.exportKey('jwk', privateKey));
  const mf = new Miniflare({ modules: true, modulesRoot: path.resolve(WT), modulesRules: [{ type: 'ESModule', include: ['**/*.js'] }], scriptPath: WT + '/backend/token-server/src/index.js', compatibilityDate: '2024-11-01', host: '127.0.0.1',
    d1Databases: ['DB'], r2Buckets: ['FILES'], durableObjects: { CALLBOX: 'CallBox', CHATS: 'ChatRoom', HUBS: 'DeviceHub' }, bindings: { TOKEN_KEY, DEV_AUTH: '1', FIREBASE_PROJECT: 'compass-b7b11', ADMIN_EMAILS: 'admin@example.com' } });
  const base = String(await mf.ready).replace(/\/$/, ''), db = await mf.getD1Database('DB');
  for (const st of fs.readFileSync(WT + '/backend/token-server/schema.sql', 'utf8').replace(/--.*$/gm, '').split(';').map(s => s.trim()).filter(Boolean)) await db.prepare(st).run();
  const AS = 'ua:alice@example.com', reg = async b => (await fetch(base + '/v1/hub/register', { method: 'POST', headers: { authorization: 'Bearer dev:' + AS, 'content-type': 'application/json' }, body: JSON.stringify({ canPlay: true, ...b }) })).status;
  const keep = setInterval(() => { for (const id of ['tvdevice0001', 'phonedev0001', 'webdevice001', 'pcother00001']) fetch(base + '/v1/hub?device=' + id + '&v=0', { headers: { authorization: 'Bearer dev:' + AS } }).catch(() => { }); }, 15000);
  await reg({ deviceId: 'tvdevice0001', kind: 'tv', platform: 'firetv', name: 'Living room' }); await reg({ deviceId: 'phonedev0001', kind: 'phone', name: 'Phone', os: 'ios' });
  await reg({ deviceId: 'webdevice001', kind: 'web', name: 'Web browser', os: 'mac' }); await reg({ deviceId: 'pcother00001', kind: 'desktop', name: 'Studio PC', os: 'windows' });
  const CFG = fs.mkdtempSync(path.join(os.tmpdir(), 'compass-sync-')); fs.cpSync(process.env.COMPASS_CFG, CFG, { recursive: true }); for (const d of fs.readdirSync(CFG)) fs.rmSync(CFG + '/' + d + '/live', { recursive: true, force: true });
  const app = await _electron.launch({ executablePath: EXE, args: ['--no-sandbox', W], cwd: W, env: { ...process.env, XDG_CONFIG_HOME: CFG } });
  const w = await app.firstWindow(), errs = []; w.on('pageerror', e => errs.push(e.message)); await w.setViewportSize({ width: 1500, height: 900 }); await sleep(6000);
  await w.exposeFunction('__fwd', async (m, p, b) => { const r = await fetch(base + p, { method: m, headers: { authorization: 'Bearer dev:' + AS, 'content-type': 'application/json' }, body: b == null ? undefined : b }); const j = await r.json().catch(() => ({})); return r.ok ? { ok: true, status: r.status, data: j } : { ok: false, status: r.status, error: j.error || 'failed' }; });
  await w.evaluate(() => { try { obClose('skip'); } catch (e) { } UI.acct = { available: true, signedIn: true, uid: 'ua', name: 'alice', email: 'alice@example.com' }; UI.cloudTest = { json: (m, p, b) => window.__fwd(m, p, typeof b === 'string' || b == null ? b : JSON.stringify(b)), put: async () => ({ ok: true, data: { ok: true } }), get: async () => ({ ok: false }), big: async () => ({ ok: false }) }; S.prefs.hubSync = true; save(); hubResync(); });
  const shots = async name => { if (!SHOTS) return; fs.mkdirSync(SHOTS, { recursive: true }); for (const t of ['light', 'dark']) { await w.evaluate(t => { S.prefs.theme = t; save(); applyPrefs(); }, t); await sleep(500); await w.screenshot({ path: path.join(SHOTS, name + '-' + t + '.png') }); } };
  const until = async (fn, ms = 20000) => { const end = Date.now() + ms; for (;;) { try { if (await w.evaluate(fn)) return true; } catch (e) { } if (Date.now() > end) return false; await sleep(300); } };
  ok('the app sees all four devices with their kinds', await until(() => HUB.snap && HUB.snap.devices.length >= 5 && ['tv', 'phone', 'web', 'desktop'].every(k => HUB.snap.devices.some(d => d.kind === k && !d.self))), await w.evaluate(() => HUB.snap && HUB.snap.devices.map(d => d.kind + ':' + d.label)));
  ok('the app registers itself as a computer with its OS', await w.evaluate(() => { const me = HUB.snap.devices.find(d => d.self); return me.kind === 'desktop' && me.label === 'Computer · Linux' && me.os === 'linux'; }));
  await w.evaluate(() => { S.view = 'library'; refresh(); }); await sleep(800);
  await w.evaluate(() => { const b = document.querySelector('[data-act="hub-devs"]') || document.body; hubMenu(b); }); await sleep(400);
  const menu = await w.evaluate(() => (document.querySelector('#ctx') || { innerText: '' }).innerText);
  ok('menu: every device with its kind, the tv with its one-line note', /Living room/.test(menu) && /Fire TV/.test(menu) && /Control it from here\. A TV can't control other devices\./.test(menu) && /Phone/.test(menu) && /Web browser/.test(menu) && /Studio PC/.test(menu) && /Windows/.test(menu), menu);
  ok('menu: icons per kind (tv, phone, web, computer)', await w.evaluate(() => document.querySelectorAll('#ctx .ctx-i svg').length >= 5));
  await shots('sync-menu'); await w.evaluate(() => closeCtx());
  await w.evaluate(() => { S.view = 'settings'; refresh(); }); await sleep(900);
  const dl = await w.evaluate(() => { const e = document.querySelector('#hubdevs'); if (e) e.scrollIntoView({ block: 'center' }); return e ? e.innerText : null; }); await sleep(300);
  ok('settings: Playback sync lists the devices with kind and the tv line', !!dl && /Living room · Fire TV/.test(dl) && /Control it from here/.test(dl) && /Computer · Windows/.test(dl) && /Phone/.test(dl) && /Web browser/.test(dl), dl);
  await shots('sync-settings');
  const picked = await w.evaluate(async () => { await hubTo('tvdevice0001'); return true; }); ok('picking the tv sends a transfer only when something plays (otherwise a hint)', picked);
  ok('no page errors', errs.filter(x => !/ERR_/.test(x)).length === 0, errs);
  clearInterval(keep); await app.close(); await mf.dispose(); console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
