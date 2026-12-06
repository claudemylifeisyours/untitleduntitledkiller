/* Web and phone app: a GIF cover stays a GIF (cloud file unchanged), is still in the Library and on pages, moves only while its album plays, is still again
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
  const seed = () => { const cols = [{ id: 'p1', name: 'Alpha', artists: ['A'], tracks: ['t1'], covers: [{ id: 'g1' }], cover: 'g1', h1: 10, h2: 80 }, { id: 'p2', name: 'Beta', artists: ['A'], tracks: ['t2'], covers: [], h1: 120, h2: 200 }];
    st.cloud = st.cloud || {}; st.cloud.tracks = [{ id: 't1', title: 'one' }, { id: 't2', title: 'two' }, { id: 't3', title: 'three' }]; st.cloud.cols = cols; st.have = { t1: true, t2: true, t3: true }; st.haveAt = Date.now() + 6e5; st.tab = 'library'; st.chip = 'projects'; st.proj = null; st.folder = null; st.sort = 'name'; render(); };
  const open = async (opts, scheme) => { const ctx = await browser.newContext({ ...opts, colorScheme: scheme });
    await ctx.addInitScript(() => { try { localStorage.setItem('compass.walk', '1'); localStorage.setItem('compass.askedName.ua', '1'); } catch (e) { } });
    await ctx.route('https://www.gstatic.com/**', r => r.fulfill({ contentType: 'application/javascript', body: r.request().url().includes('app-compat') ? fb : '' }));
    const p = await ctx.newPage(); p.on('pageerror', e => errs.push(e.message)); await p.goto(base + '/app');
    await p.waitForFunction(() => { try { return typeof renderProject === 'function' && typeof st === 'object' && !!HUB; } catch (e) { return false; } }, null, { timeout: 30000 });
    await p.evaluate(seed); await p.evaluate(async () => { await edCall('PUT', '/v1/cloud/library', { app: 'Compass', v: 2, by: 'desktop', at: Date.now(), cols: JSON.parse(JSON.stringify(st.cloud.cols)), tracks: st.cloud.tracks }); ED.web = false; }); await sleep(1500); await p.evaluate(seed); await sleep(500); return { ctx, p }; };
  const errs = [];
  const put = await mf.dispatchFetch(base + '/v1/cloud/file/art:g1', { method: 'PUT', headers: { authorization: 'Bearer dev:ua:alice@example.com', 'content-type': 'image/gif' }, body: GIF });
  ok('the cloud takes the GIF cover', put.status === 200, put.status);
  const back = await mf.dispatchFetch(base + '/v1/cloud/file/art:g1', { headers: { authorization: 'Bearer dev:ua:alice@example.com' } }), bb = Buffer.from(await back.arrayBuffer());
  ok('the cloud file is still a GIF with 2 frames', back.headers.get('content-type') === 'image/gif' && bb.slice(0, 6).toString() === 'GIF89a' && frames(bb) === 2 && bb.equals(GIF));

  /* what a cover element shows right now: its address (a blob: copy = the still; the cloud address = the GIF itself) and, sampled twice, its colour */
  const probe = async (p, sel) => { const st0 = await p.evaluate(sel => { const el = document.querySelector(sel); if (!el) return null; el.scrollIntoView({ block: 'center' }); const u = (/url\(["']?([^"')]+)/.exec(el.style.backgroundImage || '') || [])[1] || ''; return { blob: u.startsWith('blob:'), on: !!el.dataset.gifon }; }, sel);
    if (!st0) return null; const L = p.locator(sel).first(); let shots = []; for (let t = 0; t < (st0.on ? 5 : 1); t++) { shots = [await L.screenshot()]; for (const ms of [90, 130, 170, 110]) { await sleep(ms); shots.push(await L.screenshot()); } if (shots.some(x => !x.equals(shots[0]))) break; } return { ...st0, moves: shots.some(x => !x.equals(shots[0])) }; }; /* the GIF has 100 ms frames: sampled at uneven gaps so a still never looks moving and a moving one is always caught */
  const play = p => p.evaluate(async () => { const n = 8000 * 120, b = new ArrayBuffer(44 + n * 2), v = new DataView(b), w = (o, s) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
    w(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); w(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, 8000, true); v.setUint32(28, 16000, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, n * 2, true);
    const url = URL.createObjectURL(new Blob([b], { type: 'audio/wav' })), c = colOf('p1'); Q = { rel: 'p:p1', t: { title: c.name, artist: 'A', art: colArt(c), cover: st.clinks['art:g1'] }, list: [{ n: 'one', url, id: 't1' }], i: -1 }; playAt(0); });

  for (const scheme of (process.env.ONLY_PAGES ? [] : ['light', 'dark'])) for (const kind of ['phone', 'wide']) {
    const tag = scheme + ' ' + kind;
    const ctx0 = await browser.newContext({ ...(kind === 'phone' ? devices['iPhone 13'] : { viewport: { width: 1280, height: 800 } }), colorScheme: scheme }); await ctx0.close();
    let { ctx, p } = await open(kind === 'phone' ? { ...devices['iPhone 13'] } : { viewport: { width: 1280, height: 800 } }, scheme);
    await p.evaluate(async () => { await links(['art:g1'], true); render(); }); await sleep(1200);
    const sel = '.card [data-k="col:p1"] .art, .card [data-k="col:p1"].art, [data-k="col:p1"] .art';
    ok(tag + ': the cloud address of the cover is a link to the GIF', await p.evaluate(() => /^(https?:)?\//.test((st.clinks || {})['art:g1'] || '')));
    ok(tag + ': the Library card shows the cover as a still copy, not the GIF', await (async () => { for (let i = 0; i < 20; i++) { const r = await probe(p, sel); if (r && r.blob) return !r.moves && !r.on; await sleep(250); } return false; })());
    await play(p); await sleep(1200);
    let r = await probe(p, sel);
    ok(tag + ': while it plays the Library cover is the GIF and moves', r && r.on && !r.blob && r.moves, r);
    if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await p.screenshot({ path: path.join(SHOTS, 'web-gif-' + kind + '-' + scheme + '-playing.png') }); }
    await p.evaluate(() => A.pause()); await sleep(600); r = await probe(p, sel);
    ok(tag + ': after pause it is still again', r && !r.on && r.blob && !r.moves, r);
    await p.evaluate(() => A.play()); await sleep(800); r = await probe(p, sel);
    ok(tag + ': playing again it moves again', r && r.on && r.moves, r);
    /* another song playing: this cover stays still */
    await p.evaluate(() => { Q = { rel: 'p:p2', t: { title: 'Beta', artist: 'A', art: colArt(colOf('p2')), cover: '' }, list: Q.list, i: 0 }; A.dispatchEvent(new Event('loadstart')); }); await sleep(600); r = await probe(p, sel);
    ok(tag + ': when another album plays this cover is still', r && !r.on && r.blob && !r.moves, r);
    /* the disc and vinyl art never move */
    ok(tag + ': disc art rules keep CD and vinyl covers out of the moving set', await p.evaluate(() => { const d = document.createElement('div'); d.className = 'disc'; d.dataset.dcu = st.clinks['art:g1']; d.style.backgroundImage = 'url("' + d.dataset.dcu + '")'; document.body.appendChild(d); Q = { rel: 'p:p1', t: { cover: st.clinks['art:g1'], art: '' }, list: [{}], i: 0 }; return new Promise(res => { A.play().catch(() => { }); setTimeout(() => { const on = !!d.dataset.gifon; d.remove(); res(!on); }, 700); }); }));
    await ctx.close();
    /* reduce motion: always still */
    ({ ctx, p } = await (async () => { const o = kind === 'phone' ? { ...devices['iPhone 13'] } : { viewport: { width: 1280, height: 800 } }; return open({ ...o, reducedMotion: 'reduce' }, scheme); })());
    await p.evaluate(async () => { await links(['art:g1'], true); render(); }); await sleep(1200); await play(p); await sleep(1200); r = await probe(p, sel);
    ok(tag + ': with reduced motion the cover stays still while playing', r && !r.on && r.blob && !r.moves, r);
    await ctx.close();
  }
  /* artist site and admin pages: a GIF cover shown directly is a still there (their helper script, run on a page with a GIF and a PNG cover) */
  { const { gifStillJS } = await import(path.join(WT, 'backend/token-server/src/gifstill.js')), ctx = await browser.newContext(), p = await ctx.newPage();
    const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
    await ctx.route('https://site.test/v1/store/g/cover', r => r.fulfill({ contentType: 'image/gif', body: GIF })); await ctx.route('https://site.test/v1/store/n/cover', r => r.fulfill({ contentType: 'image/png', body: PNG }));
    await ctx.route('https://site.test/', r => r.fulfill({ contentType: 'text/html', body: '<!doctype html><body><img id="a" src="/v1/store/g/cover"><div id="b" style="width:50px;height:50px;background-image:url(&quot;/v1/store/g/cover&quot;)"></div><img id="c" src="/v1/store/n/cover"></body>' }));
    await p.goto('https://site.test/'); await p.addScriptTag({ content: gifStillJS }); await sleep(1500);
    const r = await p.evaluate(() => ({ a: document.getElementById('a').src, b: document.getElementById('b').style.backgroundImage, c: document.getElementById('c').src }));
    ok('artist site / admin: a GIF cover image becomes a still copy', r.a.startsWith('blob:'), r); ok('...a GIF cover background too', r.b.indexOf('blob:') >= 0, r); ok('...and a PNG cover is left as it is', r.c === 'https://site.test/v1/store/n/cover', r); await ctx.close(); }
  ok('no page errors', !errs.length, errs);
  await browser.close(); await mf.dispose(); console.log(fails ? fails + ' failed' : 'all passed'); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
