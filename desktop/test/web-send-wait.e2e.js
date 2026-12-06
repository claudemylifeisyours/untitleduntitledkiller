/* Web and phone app: songs sent from the computer. Up to 3 come straight down; more wait for Download (or Skip) on the Library page.
   Run: xvfb-run -a node desktop/test/web-send-wait.e2e.js   (SHOTS=<folder> for screenshots)
   (was: a GIF cover stays a GIF (cloud file unchanged), is still in the Library and on pages, moves only while its album plays, is still again
   after pause and with reduced motion, and the CD / disc art never moves. Light and dark, phone and wide.
   Run: xvfb-run -a node desktop/test/web-gif-covers.e2e.js   (SHOTS=<folder> for screenshots) */

const { chromium, devices } = require(process.env.PLAYWRIGHT || 'playwright'); const fs = require('fs'), path = require('path'), crypto = require('crypto');
const WT = path.join(__dirname, '../..'), SHOTS = process.env.SHOTS || '';
const { Miniflare } = require(path.join(WT, 'backend/token-server/node_modules/miniflare'));
const sleep = ms => new Promise(r => setTimeout(r, ms));
let fails = 0; const ok = (name, v, info) => { console.log((v ? 'PASS ' : 'FAIL ') + name + (!v && info !== undefined ? '  ' + JSON.stringify(info).slice(0, 400) : '')); if (!v) fails++; };
/* a 2-frame GIF (red, blue; 100 ms each; 1x1 pixel, stretched by the page), built from bytes */
const frame = idx => [0x21, 0xf9, 0x04, 0x00, 0x0a, 0x00, 0x00, 0x00, 0x2c, 0, 0, 0, 0, 1, 0, 1, 0, 0, 0x02, 0x02, 0x44 | (idx << 3), 0x01, 0x00];
const GIF = Buffer.from([0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 1, 0, 1, 0, 0x80, 0, 0, 230, 40, 40, 40, 90, 240, 0x21, 0xff, 0x0b, ...Buffer.from('NETSCAPE2.0'), 0x03, 0x01, 0, 0, 0, ...frame(0), ...frame(1), 0x3b]);
const frames = b => { let n = 0; for (let i = 0; i < b.length - 1; i++) if (b[i] === 0x21 && b[i + 1] === 0xf9) n++; return n; };

(async () => {
  const { privateKey } = await crypto.webcrypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
  const TOKEN_KEY = JSON.stringify(await crypto.webcrypto.subtle.exportKey('jwk', privateKey));
  const mf = new Miniflare({ modules: true, modulesRoot: path.resolve(WT), modulesRules: [{ type: 'ESModule', include: ['**/*.js'] }], scriptPath: WT + '/backend/token-server/src/index.js', compatibilityDate: '2024-11-01', host: '127.0.0.1', port: 0,
    d1Databases: ['DB'], r2Buckets: ['FILES'], durableObjects: { CHATS: 'ChatRoom', CALLBOX: 'CallBox', HUBS: 'DeviceHub' }, bindings: { TOKEN_KEY, DEV_AUTH: '1', FIREBASE_PROJECT: 'compass-b7b11', ADMIN_EMAILS: 'admin@example.com' } });
  const base = String(await mf.ready).replace(/\/$/, ''), db = await mf.getD1Database('DB');
  for (const s of fs.readFileSync(WT + '/backend/token-server/schema.sql', 'utf8').replace(/--.*$/gm, '').split(';').map(s => s.trim()).filter(Boolean)) await db.prepare(s).run();
  const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const fb = 'window.firebase = { initializeApp(){}, auth: Object.assign(() => window.__auth, { GoogleAuthProvider: function(){ this.setCustomParameters = () => {}; } }) };\n'
    + 'window.__auth = { currentUser: { uid: "ua", displayName: "alice", email: "alice@example.com", photoURL: "", getIdToken: async () => "dev:ua:alice@example.com" }, getRedirectResult: () => Promise.resolve(), onAuthStateChanged(f) { setTimeout(() => f(this.currentUser), 0); }, signOut: () => Promise.resolve() };';
  const errs = [];
  const open = async (opts, scheme) => { const ctx = await browser.newContext({ ...opts, colorScheme: scheme });
    await ctx.addInitScript(() => { try { localStorage.setItem('compass.walk', '1'); localStorage.setItem('compass.askedName.ua', '1'); } catch (e) { } });
    await ctx.route('https://www.gstatic.com/**', r => r.fulfill({ contentType: 'application/javascript', body: r.request().url().includes('app-compat') ? fb : '' }));
    const p = await ctx.newPage(); p.on('pageerror', e => errs.push(e.message)); await p.goto(base + '/app');
    await p.waitForFunction(() => { try { return typeof sendsPull === 'function' && !!HUB && !!HUB.id; } catch (e) { return false; } }, null, { timeout: 30000 }); await sleep(800); return { ctx, p }; };
  const H = { authorization: 'Bearer dev:ua:alice@example.com', 'content-type': 'application/json' };
  const send = async (id, to) => { await mf.dispatchFetch(base + '/v1/hub/send-begin', { method: 'POST', headers: H, body: JSON.stringify({ id, to, size: 9, meta: { title: 'Song ' + id, from: 'PC' } }) });
    const r = await mf.dispatchFetch(base + '/v1/cloud/file/send~' + id, { method: 'PUT', headers: { ...H, 'content-type': 'audio/mpeg' }, body: 'ID3audio!' }); return r.status; };
  const waiting = async () => (await (await mf.dispatchFetch(base + '/v1/hub/sends?device=' + dev, { headers: H })).json()).sends.length;
  let dev = '';
  for (const scheme of ['dark', 'light']) {
    const { ctx, p } = await open({ ...devices['iPhone 13'] }, scheme); dev = await p.evaluate(() => HUB.id);
    for (let i = 0; i < 5; i++) await send(scheme + 'big' + i + 'xx', dev);
    await p.evaluate(() => { st.tab = 'library'; st.chip = 'projects'; st.proj = null; st.lsub = null; render(); return sendsPull(true); }); await sleep(400);
    const a = await p.evaluate(async () => ({ wait: SP.wait.length, have: (await SPDB.all()).length, banner: !!document.querySelector('.spwait [data-spgo]') }));
    ok(scheme + ': 5 songs from the computer are not downloaded by themselves', a.wait === 5 && a.have === 0, a);
    ok(scheme + ': the Library shows them with Download and Skip', a.banner && /5 from your computer/.test(await p.evaluate(() => document.querySelector('.spwait').innerText)));
    if (SHOTS) await p.screenshot({ path: path.join(SHOTS, 'send-wait-' + scheme + '.png') });
    if (scheme === 'dark') {
      await p.click('[data-spgo]'); for (let i = 0; i < 40 && (await p.evaluate(async () => (await SPDB.all()).length)) < 5; i++) await sleep(250);
      ok('Download brings all 5 down', (await p.evaluate(async () => (await SPDB.all()).length)) === 5 && !(await p.$('.spwait')));
      for (let i = 0; i < 2; i++) await send('small' + i + 'xxxx', dev); await p.evaluate(() => sendsPull(true)); await sleep(600);
      ok('2 songs come straight down, no question', (await p.evaluate(async () => (await SPDB.all()).length)) === 7 && !(await p.$('.spwait')));
    } else {
      await p.click('[data-spno]'); await sleep(800);
      ok('Skip clears them from the computer queue and downloads nothing', (await waiting()) === 0 && (await p.evaluate(async () => (await SPDB.all()).filter(x => /^light/.test(x.id)).length)) === 0 && !(await p.$('.spwait')));
    }
    await ctx.close();
  }
  ok('no page errors', !errs.length, errs);
  await browser.close(); await mf.dispose(); console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
