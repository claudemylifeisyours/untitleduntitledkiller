/* The iPhone app's page (ios-app/www) at iPhone size, with the native bridge stood in for: a signed-in library, Now Playing, a sheet,
   and an album saved for offline into app storage (the Filesystem plugin), then played and shown with its cover with the server gone.
   Light and dark screenshots go to ios-app/test-shots (SHOTS=<folder> for another place).
   Run: COMPASS_API=https://api.test FIREBASE_STUB=test/firebase-stub.js node scripts/build-www.mjs && node test/app.e2e.mjs  (npm test does both) */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium, devices } = require(process.env.PLAYWRIGHT || 'playwright');
const APP = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), WWW = path.join(APP, 'www');
const SHOTS = process.env.SHOTS || path.join(APP, 'test-shots'); fs.mkdirSync(SHOTS, { recursive: true });
const API = 'https://api.test';
const sleep = ms => new Promise(r => setTimeout(r, ms));
let fails = 0; const ok = (name, v, info) => { console.log((v ? 'PASS ' : 'FAIL ') + name + (!v && info !== undefined ? '  ' + JSON.stringify(info).slice(0, 400) : '')); if (!v) fails++; };
const html = fs.readFileSync(path.join(WWW, 'index.html'), 'utf8');
if (!html.includes('<base href="' + API + '/">') || !html.includes('__auth')) { console.error('Build www for tests first: COMPASS_API=' + API + ' FIREBASE_STUB=test/firebase-stub.js node scripts/build-www.mjs'); process.exit(2); }

const wav = (secs = 3) => { const n = 8000 * 2 * secs, b = Buffer.alloc(44 + n); b.write('RIFF', 0); b.writeUInt32LE(36 + n, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(8000, 24); b.writeUInt32LE(16000, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n, 40); for (let i = 0; i < n / 2; i++) b.writeInt16LE(Math.round(Math.sin(i / 8) * 6000), 44 + i * 2); return b; };
const COLORS = { p1: ['#1d3b6e', '#78bcff'], p2: ['#5a1d3b', '#ff8a9a'], p3: ['#1d5a3b', '#8affc0'], p4: ['#5a4a1d', '#ffd88a'] };
const svg = id => { const [a, b] = COLORS[id] || ['#333', '#999']; return `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="600"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs><rect width="600" height="600" fill="url(#g)"/><circle cx="300" cy="300" r="170" fill="none" stroke="#fff" stroke-opacity=".35" stroke-width="18"/><circle cx="300" cy="300" r="36" fill="#fff" fill-opacity=".5"/></svg>`; };
const lib = () => ({ tracks: ['t1', 't2', 't3', 't4', 't5', 't6'].map((id, i) => ({ id, title: ['Night Drive', 'Glass City', 'Northern Line', 'Low Tide', 'Paper Planes', 'Afterglow'][i], ext: 'wav' })),
  cols: [{ id: 'p1', name: 'Compass Nights', artists: ['Alexis'], tracks: ['t1', 't2', 't3'], cover: 'p1', covers: [], h1: 210, h2: 260, inCloud: true },
    { id: 'p2', name: 'Glass Hearts', artists: ['Alexis'], tracks: ['t4'], cover: 'p2', covers: [], h1: 330, h2: 20, inCloud: true },
    { id: 'p3', name: 'Low Tide EP', artists: ['Marlo'], tracks: ['t5'], cover: 'p3', covers: [], h1: 150, h2: 120, inCloud: true },
    { id: 'p4', name: 'Paper Planes', artists: ['June'], tracks: ['t6'], cover: 'p4', covers: [], h1: 40, h2: 60, inCloud: true }] });

const srv = http.createServer((q, r) => { const u = decodeURIComponent(q.url.split('?')[0]); const f = path.join(WWW, u === '/' ? 'index.html' : u); if (!f.startsWith(WWW) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': f.endsWith('.html') ? 'text/html' : 'application/javascript' }); fs.createReadStream(f).pipe(r); });
await new Promise(r => srv.listen(0, '127.0.0.1', r)); const LOCAL = 'http://127.0.0.1:' + srv.address().port;

const SH = process.env.SHOTS_TV || SHOTS;
/* TV mode (Fire TV), 960 x 540 at 2x like a 1080p Fire TV. COVERS: a folder of cov-p1.png... (WebGL can't use the SVG covers). */
/* the app's storage (Filesystem plugin) lives here, in node, and is served like Capacitor's own file URLs */
const FILES = new Map(), CALLS = [];
const native = (plugin, method, o = {}) => { CALLS.push(plugin + '.' + method + (o.style ? ':' + o.style : o.type ? ':' + o.type : ''));
  if (plugin === 'Filesystem') { const k = o.directory + '/' + o.path;
    if (method === 'writeFile') { FILES.set(k, Buffer.from(o.data, 'base64')); return { uri: 'file:///lib/' + k }; }
    if (method === 'appendFile') { FILES.set(k, Buffer.concat([FILES.get(k) || Buffer.alloc(0), Buffer.from(o.data, 'base64')])); return {}; }
    if (method === 'deleteFile') { FILES.delete(k); return {}; }
    if (method === 'getUri') return { uri: 'file:///lib/' + k }; }
  if (plugin === 'CompassNative' && method === 'isTV') return { tv: true };
  if (plugin === 'CompassNative' && method === 'googleSignIn') throw Object.assign(new Error('Sign-in cancelled'), { code: 'cancelled' });
  return {}; };

const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
let server = true; /* false: the Compass server can't be reached */
async function context(tone) {
  const ctx = await browser.newContext({ viewport: { width: 960, height: 540 }, deviceScaleFactor: 2, userAgent: 'Mozilla/5.0 (Linux; Android 11; AFTKA Build/RS8131; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/120.0 Mobile Safari/537.36', colorScheme: tone });
  await ctx.exposeFunction('__native', (p, m, o) => { try { return Promise.resolve(native(p, m, o)); } catch (e) { return Promise.reject(e); } });
  await ctx.addInitScript(tone => { try { localStorage.setItem('compass.walk', '1'); localStorage.setItem('compass.askedName.ua', '1'); localStorage.setItem('tone', tone); } catch (e) { }
    window.Capacitor = { isNativePlatform: () => true, getPlatform: () => 'android', addListener: (p, e, f) => { (window.__lis = window.__lis || {})[p + '.' + e] = f; return 1; }, convertFileSrc: u => location.origin + '/_capacitor_file_' + u.replace(/^file:\/\//, ''),
      nativePromise: (p, m, o) => window.__native(p, m, JSON.parse(JSON.stringify(o || {}))).catch(e => { throw Object.assign(new Error(e.message), { code: /cancel/i.test(e.message) ? 'cancelled' : '' }); }) }; }, tone);
  await ctx.route('**/_capacitor_file_/**', r => { const k = new URL(r.request().url()).pathname.replace(/^\/_capacitor_file_\/lib\//, ''), b = FILES.get(decodeURIComponent(k)); return b ? r.fulfill({ body: b, contentType: /\.svg$/.test(k) ? 'image/svg+xml' : /\.wav$/.test(k) ? 'audio/wav' : 'application/octet-stream' }) : r.fulfill({ status: 404 }); });
  const J = (r, o) => r.fulfill({ contentType: 'application/json', body: JSON.stringify(o) });
  await ctx.route('https://files.test/**', r => { if (!server) return r.abort('internetdisconnected'); const n = new URL(r.request().url()).pathname.slice(1); if (decodeURIComponent(n).startsWith('art:p2')) return r.fulfill({ status: 404 }); /* a cover the TV can't fetch */ return /^art:/.test(decodeURIComponent(n)) ? (process.env.COVERS ? r.fulfill({ contentType: 'image/png', headers: { 'access-control-allow-origin': '*' }, body: fs.readFileSync(path.join(process.env.COVERS, 'cov-' + decodeURIComponent(n).slice(4).replace(/\..*$/, '') + '.png')) }) : r.fulfill({ contentType: 'image/svg+xml', headers: { 'access-control-allow-origin': '*' }, body: svg(decodeURIComponent(n).slice(4).replace(/\..*$/, '')) })) : r.fulfill({ contentType: 'audio/wav', body: wav(3) }); });
  await ctx.route(API + '/**', r => { if (!server) return r.abort('internetdisconnected'); const u = new URL(r.request().url()), p = u.pathname;
    if (p === '/v1/cloud/library') return J(r, lib()); if (p === '/v1/cloud') return J(r, { used: 2e9, quota: 1e11, plan: 'listener' });
    if (p === '/v1/cloud/have') return J(r, { have: (r.request().postDataJSON() || {}).keys || [] });
    if (p === '/v1/cloud/links') { const links = {}; ((r.request().postDataJSON() || {}).keys || []).forEach(k => { links[k] = 'https://files.test/' + encodeURIComponent(k) + (/^art:/.test(k) ? '.svg' : '.wav'); }); return J(r, { links }); }
    if (p === '/v1/features') return J(r, {}); if (p === '/v1/tokens') return J(r, { tokens: [] }); if (p === '/v1/collab/mine') return J(r, { shared: [], owned: [], invites: [] }); if (p === '/v1/store') return J(r, { releases: [['s1', 'Midnight Static', 'Nova'], ['s2', 'Gold Coast', 'Nova'], ['s3', 'Satellites', 'Ember'], ['s4', 'Hollow Pines', 'Ember'], ['s5', 'Afterhours', 'Ember']].map(([id, title, artist]) => ({ id, title, artist, songs: ['One', 'Two'], price: 0 })) });
    if (/^\/v1\/store\/[^/]+\/cover/.test(p) || /cover/.test(p)) return r.fulfill({ contentType: 'image/svg+xml', body: svg(['p1','p2','p3','p4'][p.length % 4]) }); if (p === '/v1/me/profile') return J(r, { handle: 'alice', name: 'Alice' });
    if (/^\/app\/icon/.test(p)) return r.fulfill({ status: 404 });
    return J(r, {}); });
  const page = await ctx.newPage(), errs = []; page.on('pageerror', e => errs.push(e.message)); page.on('crash', () => console.log('PAGE CRASH'));
  return { ctx, page, errs };
}
const boot = async page => { await page.goto(LOCAL + '/index.html'); await page.waitForFunction(() => { try { return typeof render === 'function' && typeof st === 'object' && !!st.cloud && typeof CMPN === 'object'; } catch (e) { return false; } }, null, { timeout: 30000 }); await sleep(900); };
const shot = (page, name) => page.screenshot({ path: path.join(SH, name + '.png') });


const { page, errs } = await context('dark');
if (process.env.TV_SKIN) await page.addInitScript(k => localStorage.setItem('tvskin', k), process.env.TV_SKIN);
await boot(page);
await page.evaluate(() => { const c = (st.cloud.cols || []).find(x => x.type !== 'folder'); if (c) c.verified = true; }); /* one verified album: its seal shows */
const key = async (k, n = 1) => { for (let i = 0; i < n; i++) { await page.keyboard.press(k); await sleep(350); } };
page.on("console", m => { if (/tv/.test(m.text())) console.log("console:", m.text()); });
/* owner: the app opens in the Library */
await page.waitForFunction(() => document.documentElement.classList.contains("tv") && document.querySelector('#cd.grid-on .cdg-i'), null, { timeout: 20000 }).catch(() => { });
console.log('boots in', await page.evaluate(() => [[...document.querySelectorAll('#tvbar .on')].map(b => b.textContent).join(), document.getElementById('cd').classList.contains('grid-on')])); await shot(page, 'tv-00-boot');
await page.evaluate(() => document.querySelector('#tvbar [data-tv="cd"]').click());
await page.waitForFunction(() => document.documentElement.classList.contains("tv") && !!document.getElementById("cdpp"), null, { timeout: 20000 }).catch(async e => { console.log("state", await page.evaluate(() => [document.documentElement.className, !!document.getElementById("cdpp"), !!document.getElementById("tvsignin")]), errs); throw e; });
await sleep(150); await shot(page, 'tv-0-flat-cover');
await sleep(2500); await shot(page, 'tv-1-player');
if (process.env.TV_PERF) { const cdp = await page.context().newCDPSession(page); await cdp.send('Performance.enable'); await cdp.send('Emulation.setCPUThrottlingRate', { rate: 6 });
  const M = async () => Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(m => [m.name, m.value]));
  const meas = async (name, ms) => { const a = await M(); await sleep(ms); const b = await M(); const d = k => ((b[k] - a[k]) / (ms / 1000) * 100).toFixed(0) + '%';
    console.log('perf', name, 'task', d('TaskDuration'), 'script', d('ScriptDuration'), 'style', d('RecalcStyleDuration'), 'layout', d('LayoutDuration'), 'styleN', ((b.RecalcStyleCount - a.RecalcStyleCount) / (ms / 1000)).toFixed(0) + '/s'); };
  await page.evaluate(() => document.getElementById('cdpp').click()); await sleep(4000); await meas('player playing', 5000);
  await page.evaluate(() => A.pause()); await sleep(1000); await meas('player paused', 5000);
  console.log('mutations', await page.evaluate(() => new Promise(r => { const n = {}; const mo = new MutationObserver(ms => ms.forEach(m => { const t = m.target, k = m.type + ':' + (m.attributeName || '') + ':' + (t.id || t.className && String(t.className).slice(0, 30) || t.nodeName); n[k] = (n[k] || 0) + 1; })); mo.observe(document.body, { subtree: true, attributes: true, childList: true, characterData: true }); setTimeout(() => { mo.disconnect(); r(JSON.stringify(n)); }, 1000); })));
  await page.evaluate(() => document.querySelector('#tvbar [data-tv="lib"]').click()); await sleep(3000); await meas('library', 5000);
  await page.evaluate(() => A.play()); await sleep(3000); await meas('library playing (mini)', 5000);
  process.exit(0); }
const foc = () => page.evaluate(() => { const a = document.activeElement; return a ? (a.id || a.getAttribute('aria-label') || a.dataset.fmt || a.textContent.trim().slice(0, 20)) : ''; });
console.log('starts on', await foc());
{ const walk = []; for (const k of ['ArrowLeft', 'ArrowLeft', 'ArrowRight', 'ArrowRight', 'ArrowUp', 'ArrowUp', 'ArrowUp', 'ArrowDown', 'ArrowDown', 'ArrowDown', 'ArrowLeft', 'ArrowUp', 'ArrowDown']) { await key(k); walk.push(k.replace('Arrow', '') + '>' + await foc()); } console.log('walk:', walk.join(' ')); await page.evaluate(() => document.getElementById('cdpp').focus()); }
await key('Enter'); await sleep(1500); await shot(page, 'tv-2-playing');
await key('ArrowUp'); for (let i = 0; i < 4 && (await foc()) !== 'dnext'; i++) await key('ArrowRight');
console.log('up and right to', await foc()); await key('Enter'); await sleep(2200); await shot(page, 'tv-3-next-disc'); console.log('after new disc', await foc());
await key('ArrowDown'); console.log('down to', await foc()); await key('ArrowRight'); console.log('then', await foc()); await key('Enter'); await sleep(2200); await shot(page, 'tv-4-vinyl');
for (let i = 0; i < 6 && !(await page.evaluate(() => !!document.activeElement.closest('#tvbar'))); i++) await key('ArrowUp');
await key('ArrowLeft'); await shot(page, 'tv-5-tabs');
await key('Enter'); await sleep(900); await key('ArrowRight'); await shot(page, 'tv-6-library'); await page.evaluate(() => document.querySelector('#cd [data-cdf="albums"]').focus()); await sleep(300); await shot(page, 'tv-6b-chips'); await key('Enter'); await sleep(300); await shot(page, 'tv-6b2-chips'); console.log('chip-walk', await page.evaluate(() => [document.activeElement.tagName + '.' + document.activeElement.className + ':' + document.activeElement.textContent, document.querySelector('#cd [data-cdf].on').textContent, document.querySelectorAll('#cdg .cdg-i').length])); await key('Enter'); await sleep(300); console.log('chip-walk back', await page.evaluate(() => [document.activeElement.tagName + '.' + document.activeElement.className + ':' + document.activeElement.textContent, document.querySelector('#cd [data-cdf].on').textContent, document.querySelectorAll('#cdg .cdg-i').length]));
await key('ArrowDown'); await sleep(500); await shot(page, 'tv-6c-picked');
await page.keyboard.press('Enter'); for (const t of [120, 280, 300, 300, 300, 400]) { await sleep(t); await shot(page, 'tv-6d-intro-' + t + '-' + Date.now() % 100000); }
await sleep(1200); await shot(page, 'tv-6e-after-intro'); await page.evaluate(() => openDiscs()); await sleep(800);
await page.evaluate(() => window.__lis['App.backButton']()); await sleep(1200);
await key('ArrowUp'); await key('ArrowRight'); await key('Enter'); await sleep(1500); await key('ArrowDown'); await shot(page, 'tv-7-store');
await page.evaluate(() => document.querySelector('#tvbar [data-tv="set"]').click()); await sleep(1200); await shot(page, 'tv-8-settings');
/* the idle screen after 15 s without the remote, while a song plays */
await key('Escape'); await sleep(500);
await page.evaluate(() => { const L = discs(); openCD(L[0]); }); await sleep(1500); await page.evaluate(() => document.getElementById('cdpp').click()); await sleep(16500); await shot(page, 'tv-9-idle');
await key('ArrowDown'); await sleep(800); await shot(page, 'tv-9b-awake');
/* the mini player in the Library while the song plays; Down from the grid reaches it */
await page.evaluate(() => document.querySelector('#tvbar [data-tv="lib"]').click()); await sleep(1500); await shot(page, 'tv-10-mini');
for (let i = 0; i < 6; i++) await key('ArrowDown'); await key('ArrowRight'); await sleep(300); console.log('mini focus:', await page.evaluate(() => document.activeElement.closest('#tvmini') ? document.activeElement.dataset.m : document.activeElement.className));
await page.evaluate(() => document.querySelector('#tvbar [data-tv="store"]').click()); await sleep(1500); await shot(page, 'tv-11-mini-store');
/* memory: flick through discs many times; only one WebGL context may stay alive */
await page.evaluate(() => { window.__gl = 0; const g = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (k, o) { const c = g.call(this, k, o); if (c && /webgl/.test(k) && !this.__c) { this.__c = 1; window.__gl++; this.addEventListener('webglcontextlost', () => window.__gl--); } return c; }; });
await page.evaluate(() => { const L = discs(); openCD(L[0]); }); await sleep(800);
for (let i = 0; i < 8; i++) { await page.evaluate(() => document.getElementById('dnext').click()); await sleep(1400); }
await sleep(3500); console.log('contexts alive:', await page.evaluate(() => window.__gl));
const st0 = await page.evaluate(() => ({ tv: document.documentElement.className, tab: [...document.querySelectorAll('#tvbar .on')].map(b => b.textContent), playing: Q.i, fmt: (document.querySelector('#cd [data-fmt].on') || {}).textContent }));
console.log(JSON.stringify(st0), 'errors:', errs);
/* a disc whose cover can't be fetched keeps its flat cover, no blank 3D case (owner: "should still have cover"); one that can goes 3D */
await page.evaluate(() => { const s = document.getElementById('tvsignin'); if (s) s.remove(); });
await page.evaluate(() => openCD(discFor('col:p1'))); await sleep(9000); const ok3d = await page.evaluate(() => document.getElementById('cd').classList.contains('tv3d')); console.log('p1 state', await page.evaluate(() => [document.getElementById('cd').className, !!document.querySelector('#cd canvas.cd3d'), !!window.THREE, document.documentElement.className]));
await page.evaluate(() => openCD(discFor('col:p2'))); await sleep(9000);
console.log('3D on good cover:', ok3d, '| bad cover stays flat:', await page.evaluate(() => { const c = document.getElementById('cd'); return !c.classList.contains('tv3d') && !c.querySelector('canvas.cd3d'); }));
if (process.env.TV_QUICK === '1') process.exit(0);
await key('ArrowLeft'); await sleep(300); await shot(page, 'tv-13-badcover');
/* holding fast-forward seeks, a press changes song */
await page.evaluate(() => { openCD(discFor('col:p1')); }); await sleep(1200); await page.evaluate(() => document.getElementById('cdpp').click()); await sleep(1200);
{ const t0 = await page.evaluate(() => A.currentTime); const ev = (t, rep) => page.evaluate(([t, rep]) => document.dispatchEvent(new KeyboardEvent(t, { key: 'MediaFastForward', repeat: rep, bubbles: true })), [t, rep]);
  await ev('keydown', false); for (let i = 0; i < 3; i++) await ev('keydown', true); await ev('keyup', false);
  console.log('hold seek', t0.toFixed(1), '->', (await page.evaluate(() => A.currentTime)).toFixed(1), 'song', await page.evaluate(() => Q.i)); }
/* the time line: Down from Play reaches it; Right moves through the song */
{ await page.evaluate(() => { document.getElementById('cdpp').focus(); A.currentTime = 0; }); await key('ArrowDown'); const on = await page.evaluate(() => document.activeElement.className);
  await key('ArrowRight'); console.log('time line', on, '->', (await page.evaluate(() => A.currentTime)).toFixed(1)); await shot(page, 'tv-13t-timeline'); await key('ArrowUp'); }
{ const r = await page.evaluate(async () => { playAt(Q.list.length - 1); await new Promise(r => setTimeout(r, 400)); const last = Q.i; document.getElementById('cdnext').click(); await new Promise(r => setTimeout(r, 400)); return [last, Q.i]; }); console.log('next on last ->', r); }
/* the CD / Vinyl keys: twice for the flat cover (and back), held 3 s for the disc out of its case (and back in) */
const fmtFocus = () => page.evaluate(() => { if (!document.querySelector('#cd [data-fmt]')) document.getElementById('cd').insertAdjacentHTML('beforeend', '<div class="cdfmt"><button data-fmt="cd" class="on">CD</button></div>'); /* a vinyl disc's keys (the test discs have none) */ const b = document.querySelector('#cd [data-fmt].on') || document.querySelector('#cd [data-fmt]'); if (b) b.focus(); return !!b; });
await fmtFocus(); await sleep(300); await shot(page, 'tv-14k-key'); console.log('plain case faces front', await page.evaluate(() => [cdRot.ry, cdRot.rx]));
await fmtFocus(); await page.keyboard.press('Enter'); await sleep(150); await page.keyboard.press('Enter'); await sleep(1500);
const v1 = await page.evaluate(() => hubView()); await shot(page, 'tv-14f-flat');
await fmtFocus(); await page.keyboard.press('Enter'); await sleep(150); await page.keyboard.press('Enter'); await sleep(1500);
console.log('double press', v1, '->', await page.evaluate(() => hubView())); await sleep(6000);
/* (the test discs have no vinyl, so no CD / Vinyl keys: the hold is called straight) */ await page.evaluate(() => window.__tvOut());
for (const ms of [500, 500, 500, 600, 700]) { await sleep(ms); await shot(page, 'tv-14o-out-' + ms + '-' + Date.now() % 1000); } await sleep(1500); await page.evaluate(() => { if (A.paused) A.play(); }); await sleep(800);
console.log('disc view', await page.evaluate(() => ['Disc', !!document.querySelector('#cd > .tvdv'), document.getElementById('cd').classList.contains('tv-spin'), 'disc3d:' + !!(document.getElementById('cddisc') && document.getElementById('cddisc').classList.contains('on')), document.getElementById('cd').classList.contains('tv3d')]).catch(e => e.message));
await shot(page, 'tv-14-disc');
await page.evaluate(() => A.pause()); await sleep(2500); await shot(page, 'tv-14b-disc-paused');
await page.evaluate(() => window.__tvOut());
for (const ms of [500, 700, 900, 1200]) { await sleep(ms); await shot(page, 'tv-14i-in-' + ms + '-' + Date.now() % 1000); } await sleep(1500);
if (process.env.TV_QUICK === '2') { console.log('back in case', await page.evaluate(() => [!!(cdCase.isDisc && cdCase.isDisc()), !!(cdCase.isOpen && cdCase.isOpen())])); process.exit(0); }
console.log('back in case', await page.evaluate(() => [!!(cdCase.isDisc && cdCase.isDisc()), !!(cdCase.isOpen && cdCase.isOpen())]));
/* dark mode: a toggle under Theme in Settings */
{ await page.evaluate(() => settingsSheet()); await sleep(400);
  const r = await page.evaluate(() => { const b = [...document.querySelectorAll('#sheet button, #sheet [role="button"], #sheet .row, #sheet li')].find(x => /Dark mode/.test(x.textContent)); if (!b) return 'no toggle'; b.click(); return document.documentElement.dataset.tone; });
  await sleep(400); await shot(page, 'tv-8d-dark'); console.log('dark mode toggle ->', r);
  await page.evaluate(() => { localStorage.removeItem('tvtone'); applyTheme(); const s = document.getElementById('sheet'); if (s) s.hidden = true; }); await sleep(300); }
/* a short press of the menu key: the song list alone, compact */
await page.evaluate(() => { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ContextMenu', bubbles: true })); document.dispatchEvent(new KeyboardEvent('keyup', { key: 'ContextMenu', bubbles: true })); }); await sleep(600);
console.log('list only', await page.evaluate(() => [document.getElementById('cd').classList.contains('tv-listonly'), document.activeElement.textContent.trim()])); await shot(page, 'tv-15-listonly');
await key('Escape'); await sleep(300);
/* the menu key held refreshes from the cloud, in the Library and on the player (the song keeps playing) */
{ const n0 = await page.evaluate(() => { window.__lib = 0; const f0 = window.fetch; window.fetch = (u, o) => { if (/cloud\/library/.test(String(u))) window.__lib++; return f0(u, o); }; return [Q.i, A.paused]; });
  await page.evaluate(() => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ContextMenu', bubbles: true }))); await sleep(1500); await page.evaluate(() => document.dispatchEvent(new KeyboardEvent('keyup', { key: 'ContextMenu', bubbles: true })));
  console.log('refresh on player', n0, '->', await page.evaluate(() => [Q.i, A.paused, window.__lib, (document.querySelector('.toast, #toast') || {}).textContent])); }
/* the signed-out screen covers the page completely (owner: it was see-through on Crystal) */
/* the Library: hold Play on an album, let go: it plays and the idle screen comes up */
{ await page.evaluate(() => { A.pause(); openDiscs(); }); await sleep(900);
  await page.evaluate(() => { const b = [...document.querySelectorAll('#cd .cdg-i[data-cdk]')][1]; b.focus(); });
  await page.evaluate(() => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'MediaPlayPause', bubbles: true })));
  await sleep(800); await page.evaluate(() => document.dispatchEvent(new KeyboardEvent('keyup', { key: 'MediaPlayPause', bubbles: true })));
  await sleep(5000);
  const r = await page.evaluate(() => [document.documentElement.classList.contains('tv-idle'), Q.i, A.paused, typeof cdD !== 'undefined' && cdD && cdD.rel === Q.rel]);
  console.log('hold play in library ->', r); await shot(page, 'tv-16-holdplay'); }
await page.evaluate(() => { const d = document.createElement('div'); d.id = 'tvsignin'; d.innerHTML = '<div><h1>Compass Music Player</h1><p>Sign in to play your albums and projects on this TV.</p><button class="tv-big">Sign in with Google</button></div>'; document.body.appendChild(d); }); await sleep(400); await shot(page, 'tv-12-signin');
await browser.close(); srv.close();
