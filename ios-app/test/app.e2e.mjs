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

/* the app's storage (Filesystem plugin) lives here, in node, and is served like Capacitor's own file URLs */
const FILES = new Map(), CALLS = [];
const native = (plugin, method, o = {}) => { CALLS.push(plugin + '.' + method + (o.style ? ':' + o.style : o.type ? ':' + o.type : ''));
  if (plugin === 'Filesystem') { const k = o.directory + '/' + o.path;
    if (method === 'writeFile') { FILES.set(k, Buffer.from(o.data, 'base64')); return { uri: 'file:///lib/' + k }; }
    if (method === 'appendFile') { FILES.set(k, Buffer.concat([FILES.get(k) || Buffer.alloc(0), Buffer.from(o.data, 'base64')])); return {}; }
    if (method === 'deleteFile') { FILES.delete(k); return {}; }
    if (method === 'getUri') return { uri: 'file:///lib/' + k }; }
  if (plugin === 'CompassNative' && method === 'googleSignIn') throw Object.assign(new Error('Sign-in cancelled'), { code: 'cancelled' });
  return {}; };

const browser = await chromium.launch();
let server = true; /* false: the Compass server can't be reached */
async function context(tone) {
  const ctx = await browser.newContext({ ...devices['iPhone 13'], colorScheme: tone });
  await ctx.exposeFunction('__native', (p, m, o) => { try { return Promise.resolve(native(p, m, o)); } catch (e) { return Promise.reject(e); } });
  await ctx.addInitScript(tone => { try { localStorage.setItem('compass.walk', '1'); localStorage.setItem('compass.askedName.ua', '1'); localStorage.setItem('tone', tone); } catch (e) { }
    window.Capacitor = { isNativePlatform: () => true, getPlatform: () => 'ios', convertFileSrc: u => location.origin + '/_capacitor_file_' + u.replace(/^file:\/\//, ''),
      nativePromise: (p, m, o) => window.__native(p, m, JSON.parse(JSON.stringify(o || {}))).catch(e => { throw Object.assign(new Error(e.message), { code: /cancel/i.test(e.message) ? 'cancelled' : '' }); }) }; }, tone);
  await ctx.route('**/_capacitor_file_/**', r => { const k = new URL(r.request().url()).pathname.replace(/^\/_capacitor_file_\/lib\//, ''), b = FILES.get(decodeURIComponent(k)); return b ? r.fulfill({ body: b, contentType: /\.svg$/.test(k) ? 'image/svg+xml' : /\.wav$/.test(k) ? 'audio/wav' : 'application/octet-stream' }) : r.fulfill({ status: 404 }); });
  const J = (r, o) => r.fulfill({ contentType: 'application/json', body: JSON.stringify(o) });
  await ctx.route('https://files.test/**', r => { if (!server) return r.abort('internetdisconnected'); const n = new URL(r.request().url()).pathname.slice(1); return /^art:/.test(decodeURIComponent(n)) ? r.fulfill({ contentType: 'image/svg+xml', body: svg(decodeURIComponent(n).slice(4).replace(/\..*$/, '')) }) : r.fulfill({ contentType: 'audio/wav', body: wav(3) }); });
  await ctx.route(API + '/**', r => { if (!server) return r.abort('internetdisconnected'); const u = new URL(r.request().url()), p = u.pathname;
    if (p === '/v1/cloud/library') return J(r, lib()); if (p === '/v1/cloud') return J(r, { used: 2e9, quota: 1e11, plan: 'listener' });
    if (p === '/v1/cloud/have') return J(r, { have: (r.request().postDataJSON() || {}).keys || [] });
    if (p === '/v1/cloud/links') { const links = {}; ((r.request().postDataJSON() || {}).keys || []).forEach(k => { links[k] = 'https://files.test/' + encodeURIComponent(k) + (/^art:/.test(k) ? '.svg' : '.wav'); }); return J(r, { links }); }
    if (p === '/v1/features') return J(r, {}); if (p === '/v1/tokens') return J(r, { tokens: [] }); if (p === '/v1/collab/mine') return J(r, { shared: [], owned: [], invites: [] }); if (p === '/v1/store') return J(r, { releases: [] }); if (p === '/v1/me/profile') return J(r, { handle: 'alice', name: 'Alice' });
    if (/^\/app\/icon/.test(p)) return r.fulfill({ status: 404 });
    return J(r, {}); });
  const page = await ctx.newPage(), errs = []; page.on('pageerror', e => errs.push(e.message));
  return { ctx, page, errs };
}
const boot = async page => { await page.goto(LOCAL + '/index.html'); await page.waitForFunction(() => { try { return typeof render === 'function' && typeof st === 'object' && !!st.cloud && typeof CMPN === 'object'; } catch (e) { return false; } }, null, { timeout: 30000 }); await sleep(900); };
const shot = (page, name) => page.screenshot({ path: path.join(SHOTS, name + '.png') });

for (const tone of ['dark', 'light']) {
  server = true; FILES.clear(); CALLS.length = 0;
  const { ctx, page, errs } = await context(tone); const ev = (f, a) => page.evaluate(f, a);
  await boot(page);
  ok(tone + ': the page runs as the app (native layer on, API at the server, history on the app page)', await ev(() => CMP_ORIGIN === 'https://api.test' && document.baseURI === 'https://api.test/' && offPutRec.toString().includes('writeBlob')));
  ok(tone + ': status bar follows the theme', CALLS.includes('StatusBar.setStyle:' + (tone === 'light' ? 'LIGHT' : 'DARK')), CALLS);
  ok(tone + ': the launch screen is hidden', CALLS.includes('SplashScreen.hide'), CALLS);
  ok(tone + ': four app themes, Crystal (Liquid Glass) by default', await ev(() => THEMES.map(t => t[0]).join() === 'crystal,rose,dk,classic' && document.documentElement.dataset.skin === 'crystal' && !!document.getElementById('cmp-apple')), await ev(() => [THEMES.map(t => t[0]).join(), document.documentElement.dataset.skin]));
  ok(tone + ': the tab bar floats as a glass capsule', await ev(() => { const n = getComputedStyle(document.querySelector('nav')); return parseFloat(n.borderTopLeftRadius) >= 28 && parseFloat(n.left) >= 16 && /blur/.test(n.backdropFilter || n.webkitBackdropFilter); }));
  ok(tone + ': interface text is not selectable', await ev(() => getComputedStyle(document.body).webkitUserSelect === 'none' || getComputedStyle(document.body).userSelect === 'none'));
  await ev(() => { st.tab = 'library'; st.chip = 'projects'; render(); }); await sleep(700); await shot(page, tone + '-1-library');
  ok(tone + ': library shows the cloud projects', await ev(() => /Compass Nights/.test(document.getElementById('view').innerText)), await ev(() => document.getElementById('view').innerText.slice(0, 300)));
  /* a project, saved for offline: songs and cover go to app storage */
  await ev(() => { st.proj = 'p1'; render(); }); await sleep(700); await shot(page, tone + '-2-project');
  await ev(() => offSave(offColGroup(colOf('p1')))); await sleep(400);
  const saved = [...FILES.entries()].map(([k, b]) => [k, b.length]);
  ok(tone + ': 3 songs + the cover saved as files in app storage', saved.length === 4 && saved.filter(([, n]) => n === 44 + 8000 * 2 * 3).length === 3 && saved.every(([k]) => k.startsWith('LIBRARY_NO_CLOUD/Offline/')) && saved.filter(([k]) => /\.wav$/.test(k)).length === 3 && saved.filter(([k]) => /\.svg$/.test(k)).length === 1, saved);
  ok(tone + ': records keep the file path, not the bytes', await ev(async () => { const d = await SPDB.open(); return new Promise(res => { const out = [], q = d.transaction('offline').objectStore('offline').openCursor(); q.onsuccess = () => { const c = q.result; if (!c) return res(out.length === 4 && out.every(v => v.file && !v.blob)); out.push(c.value); c.continue(); }; }); }));
  ok(tone + ': a success haptic when the save finishes', CALLS.includes('Haptics.notification:SUCCESS'), CALLS);
  await ev(() => { render(); }); await sleep(300); await shot(page, tone + '-3-saved');
  /* a sheet */
  await ev(() => sheet('Glass Hearts', [{ label: 'Play next', icon: I.lib, run: () => { } }, { label: 'Save for offline', icon: I.lib, run: () => { } }, { label: 'Share', icon: I.share, run: () => { } }])); await sleep(700);
  await shot(page, tone + '-4-sheet'); ok(tone + ': sheet opens with a selection haptic', CALLS.includes('Haptics.selectionChanged'), CALLS);
  await ev(() => { document.getElementById('sheet').hidden = true; });
  /* the other app themes, in Apple style */
  for (const sk of ['rose', 'classic']) { await ev(k => { localStorage.setItem('skin', k); applyTheme(); st.proj = null; st.chip = 'projects'; render(); }, sk); await sleep(500); await shot(page, tone + '-theme-' + sk); }
  await ev(() => { localStorage.removeItem('skin'); applyTheme(); render(); });
  /* the server goes away: the saved project still plays from app storage, with its cover */
  server = false; await boot(page);
  if (process.env.DEBUG) console.log(await ev(() => ({ keys: Object.keys(localStorage), cloud: st.cloud && st.cloud.cols.length, mine: String(loadCloud).slice(0, 80) })));
  await ev(() => { st.chip = 'projects'; render(); }); await sleep(500); await shot(page, tone + '-5-offline-library');
  ok(tone + ': with no server, the saved project shows its cover from app storage', await ev(() => [...document.querySelectorAll('#view [style*="_capacitor_file_"]')].length > 0)); await ev(() => { st.tab = 'library'; st.proj = 'p1'; render(); }); await sleep(600);
  await ev(() => playCol(colOf('p1'), 0)); await sleep(1500);
  const pl = await ev(() => ({ src: A.src, err: A.error && A.error.code, d: A.duration, n: Q.list[Q.i] && Q.list[Q.i].n }));
  ok(tone + ': with no server, Library opens from the last visit', await ev(() => /Compass Nights/.test(document.body.innerText)), await ev(() => document.body.innerText.slice(0, 300)));
  ok(tone + ': with no server, a saved song plays from its app-storage file', /\/_capacitor_file_\/lib\/LIBRARY_NO_CLOUD\/Offline\//.test(pl.src) && !pl.err && Math.abs(pl.d - 3) < 0.3, pl);
  const cov = await ev(() => Object.entries(OFF.urls).filter(([k]) => /art:/.test(k)).map(([, u]) => u));
  ok(tone + ': the offline cover comes from app storage', cov.length === 1 && /_capacitor_file_/.test(cov[0]), cov);
  await ev(() => { const m = document.querySelector('#mini'); if (m) m.click(); }); await sleep(900);
  if (await ev(() => document.getElementById('np').hidden)) await ev(() => openNP()).catch(e => console.log('openNP', e.message)); await sleep(900);
  await shot(page, tone + '-6-nowplaying-offline');
  ok(tone + ': Now Playing is open, with the saved cover', await ev(() => !document.getElementById('np').hidden && /_capacitor_file_/.test(document.getElementById('np').innerHTML)));
  /* sign-in: native sheet (here cancelled), no error toast */
  CALLS.length = 0; await ev(() => signIn()); await sleep(300);
  ok(tone + ': sign-in without a client ID says it is coming, and does not call the native sheet', !CALLS.includes('CompassNative.googleSignIn') && await ev(() => /Sign-in is coming/.test(document.body.innerText)));
  ok(tone + ': no page errors', errs.length === 0, errs);
  await ctx.close();
}
await browser.close(); srv.close();
console.log(fails ? fails + ' FAILED' : 'ALL PASSED'); process.exit(fails ? 1 : 0);
