/* Phone web app motion: tabs and projects animate once and never replay on a redraw, sheets spring up and drag down to close, toasts spring in,
   reduced motion turns it all off, the bar highlight follows the tab, and none of it throws.
   Run: TMPDIR=/tmp/mt-mo xvfb-run -a node desktop/test/web-motion.e2e.js   (needs backend/token-server/node_modules; SHOTS=<folder> for light and dark screenshots) */
const { chromium, devices } = require(process.env.PLAYWRIGHT || 'playwright'); const fs = require('fs'), path = require('path'), crypto = require('crypto');
const WT = path.join(__dirname, '../..'), SHOTS = process.env.SHOTS || '';
const { Miniflare } = require(path.join(WT, 'backend/token-server/node_modules/miniflare'));
const sleep = ms => new Promise(r => setTimeout(r, ms));
let fails = 0; const ok = (name, v, info) => { console.log((v ? 'PASS ' : 'FAIL ') + name + (!v && info !== undefined ? '  ' + JSON.stringify(info).slice(0, 400) : '')); if (!v) fails++; };

(async () => {
  const { privateKey } = await crypto.webcrypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
  const TOKEN_KEY = JSON.stringify(await crypto.webcrypto.subtle.exportKey('jwk', privateKey));
  const mf = new Miniflare({ modules: true, modulesRoot: path.resolve(WT), modulesRules: [{ type: 'ESModule', include: ['**/*.js'] }], scriptPath: WT + '/backend/token-server/src/index.js', compatibilityDate: '2024-11-01', host: '127.0.0.1', port: 0,
    d1Databases: ['DB'], r2Buckets: ['FILES'], durableObjects: { CHATS: 'ChatRoom', CALLBOX: 'CallBox', HUBS: 'DeviceHub' }, bindings: { TOKEN_KEY, DEV_AUTH: '1', FIREBASE_PROJECT: 'compass-b7b11', ADMIN_EMAILS: 'admin@example.com' } });
  const base = String(await mf.ready).replace(/\/$/, ''), db = await mf.getD1Database('DB');
  for (const s of fs.readFileSync(WT + '/backend/token-server/schema.sql', 'utf8').replace(/--.*$/gm, '').split(';').map(s => s.trim()).filter(Boolean)) await db.prepare(s).run();
  const browser = await chromium.launch();
  const fb = 'window.firebase = { initializeApp(){}, auth: Object.assign(() => window.__auth, { GoogleAuthProvider: function(){ this.setCustomParameters = () => {}; } }) };\n'
    + 'window.__auth = { currentUser: { uid: "ua", displayName: "alice", email: "alice@example.com", photoURL: "", getIdToken: async () => "dev:ua:alice@example.com" }, getRedirectResult: () => Promise.resolve(), onAuthStateChanged(f) { setTimeout(() => f(this.currentUser), 0); }, signOut: () => Promise.resolve() };';
  const ctx = await browser.newContext({ ...devices['iPhone 13'], colorScheme: 'light' });
  await ctx.addInitScript(() => { try { localStorage.setItem('compass.walk', '1'); localStorage.setItem('compass.askedName.ua', '1'); } catch (e) { } });
  await ctx.route('https://www.gstatic.com/**', r => r.fulfill({ contentType: 'application/javascript', body: r.request().url().includes('app-compat') ? fb : '' }));
  const p = await ctx.newPage(), errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto(base + '/app'); await p.waitForFunction(() => { try { return typeof renderProject === 'function' && typeof st === 'object' && !!HUB; } catch (e) { return false; } }, null, { timeout: 30000 }); await sleep(1500);
  const ev = (fn, a) => p.evaluate(fn, a), nAnim = sel => ev(s => [...document.querySelectorAll(s)].reduce((a, e) => a + e.getAnimations().length, 0), sel);
  const shot = async n => { if (!SHOTS) return; fs.mkdirSync(SHOTS, { recursive: true }); for (const t of ['light', 'dark']) { await ev(t => { document.documentElement.dataset.tone = t; }, t); await sleep(350); await p.screenshot({ path: path.join(SHOTS, n + '-' + t + '.png') }); } };
  const SH = () => ev(() => sheet('Test sheet', [{ label: 'One', icon: '', run() { } }, { label: 'Two', icon: '', run() { } }, { label: 'Three', icon: '', run() { } }]));
  await ev(() => { st.cloud = st.cloud || {}; st.cloud.tracks = [{ id: 't1', title: 'Song One' }, { id: 't2', title: 'Song Two' }]; st.cloud.cols = [{ id: 'p1', name: 'The Master Plan', artists: ['sxteen ways'], tracks: ['t1', 't2'], covers: [], h1: 220, h2: 280 }]; st.have = { t1: true, t2: true }; st.haveAt = Date.now() + 6e5; st.tab = 'library'; st.proj = null; render(); });
  await sleep(1200);
  const vars = await ev(() => ['--spring', '--ease-out', '--d-fast', '--d-med', '--d-slow', '--d-page'].map(k => getComputedStyle(document.documentElement).getPropertyValue(k).trim()));
  ok('the motion variables exist', vars.every(Boolean), vars);
  await ev(() => { st.tab = 'store'; render(); }); await sleep(30);
  ok('switching tabs animates the new screen', await nAnim('#view > *') > 0);
  await sleep(900); await ev(() => { render(); render(); }); await sleep(30);
  ok('a redraw of the same screen plays nothing', await nAnim('#view > *') === 0);
  await ev(() => { st.tab = 'library'; render(); }); await sleep(900);
  await ev(() => { st.proj = 'p1'; render(); }); await sleep(30);
  ok('opening a project slides it in', await nAnim('#view > *') > 0);
  await sleep(900); await ev(() => { st.proj = null; render(); }); await sleep(30);
  ok('closing it animates back', await nAnim('#view > *') > 0); await sleep(900);
  const navOn = await ev(() => { const n = document.querySelector('nav'); return { on: n.classList.contains('nt-on'), w: n.style.getPropertyValue('--iw'), x: n.style.getPropertyValue('--ix') }; });
  ok("the bar's highlight is placed on the current tab", navOn.on && parseFloat(navOn.w) > 10, navOn);
  await ev(() => { st.tab = 'store'; render(); }); await sleep(900); const x2 = await ev(() => document.querySelector('nav').style.getPropertyValue('--ix'));
  ok('and slides to the next tab', x2 && x2 !== navOn.x, { x2, x1: navOn.x });
  await ev(() => { st.tab = 'library'; render(); }); await sleep(600);
  await SH(); await sleep(40);
  const sa = await ev(() => { const s = document.getElementById('sheet'); return { box: s.firstElementChild.getAnimations().length, back: s.getAnimations().length }; });
  ok('a sheet springs up over a fading glass backdrop', sa.box > 0 && sa.back > 0, sa);
  await sleep(800);
  await SH(); await sleep(30);
  ok('repainting an open sheet does not replay it', await nAnim('#sheet, #sheet > *') === 0);
  await sleep(500); await shot('sheet');
  const g = await p.locator('#sheet .grab').boundingBox();
  await p.mouse.move(g.x + g.width / 2, g.y + 4); await p.mouse.down(); await p.mouse.move(g.x + g.width / 2, g.y + 60, { steps: 4 }); await p.mouse.move(g.x + g.width / 2, g.y + 240, { steps: 6 });
  const mid = await ev(() => document.getElementById('sheet').firstElementChild.style.transform); await p.mouse.up(); await sleep(700);
  ok('the sheet follows a finger dragged down', /translateY\(/.test(mid), mid); ok('and a long drag down closes it', await ev(() => document.getElementById('sheet').hidden));
  await SH(); await sleep(700);
  const g2 = await p.locator('#sheet .grab').boundingBox(); await p.mouse.move(g2.x + g2.width / 2, g2.y + 4); await p.mouse.down(); await p.mouse.move(g2.x + g2.width / 2, g2.y + 24, { steps: 3 }); await p.mouse.up(); await sleep(800);
  ok('a short drag springs back and keeps it open', await ev(() => !document.getElementById('sheet').hidden && getComputedStyle(document.getElementById('sheet').firstElementChild).transform === 'none'));
  await ev(() => { document.getElementById('sheet').hidden = true; toast('Motion toast'); }); await sleep(120);
  ok('a toast springs in', await nAnim('.toast') > 0); await shot('toast'); await sleep(3000); ok('and leaves again', await ev(() => !document.querySelector('.toast')));
  await p.emulateMedia({ reducedMotion: 'reduce' }); await sleep(100);
  const rm = await ev(async () => { st.tab = 'store'; render(); await new Promise(r => setTimeout(r, 30)); const a = [...document.querySelectorAll('#view > *')].reduce((n, e) => n + e.getAnimations().length, 0); sheet('x', [{ label: 'a', icon: '', run() { } }]); await new Promise(r => setTimeout(r, 30)); const b = document.getElementById('sheet').firstElementChild.getAnimations().length; return { a, b, d: getComputedStyle(document.documentElement).getPropertyValue('--d-med').trim() }; });
  ok('with reduced motion, tabs and sheets do not animate', rm.a === 0 && rm.b === 0 && parseFloat(rm.d) < 1, rm);
  ok('no page errors', !errs.length, errs);
  await browser.close(); await mf.dispose(); console.log(`\n${fails ? fails + ' failed' : 'all passed'}`); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
