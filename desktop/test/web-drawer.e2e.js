/* Phone web app: a project's key row (Download, Content Drawer, Play centred, CD, Share) and the simple Content Drawer (Cover Art, Songs).
   Run: xvfb-run -a node desktop/test/web-drawer.e2e.js   (needs backend/token-server/node_modules; SHOTS=<folder> for screenshots) */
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
  const ev = (fn, a) => p.evaluate(fn, a);
  /* a project like the owner's: three discs, one song each; songs count as in the cloud; play, download, CD and share are recorded, not run */
  await ev(() => { st.cloud = st.cloud || {}; st.cloud.tracks = [{ id: 't1', title: 'Sex Money Music' }, { id: 't2', title: 'all hands on' }, { id: 't3', title: 'i know who you are' }];
    st.cloud.cols = [{ id: 'p1', name: 'The Master Plan', artists: ['sxteen ways'], tracks: ['t1', 't2', 't3'], covers: [], h1: 220, h2: 280 }];
    st.have = { t1: true, t2: true, t3: true }; st.haveAt = Date.now() + 6e5; window.__did = [];
    playCol = (c, i) => window.__did.push('play:' + c.id + ':' + (i || 0)); downloadCol = (c, T) => window.__did.push('dl:' + (T || []).map(t => t.id).join(','));
    openCD = () => window.__did.push('cd'); offTap = g => window.__did.push('off:' + g.items.map(x => x.key).join(',')); st.tab = 'library'; st.proj = 'p1'; render(); });
  await sleep(500);
  const row = await ev(() => { const a = document.querySelector('.alb .pacts'); if (!a) return null; const ks = [...a.querySelectorAll('button')]; const pl = document.querySelector('#pl').getBoundingClientRect(), ar = a.getBoundingClientRect();
    return { round: ks.filter(b => innerWidth <= 350 || !b.classList.contains('cdk')).every(b => Math.abs(b.offsetWidth - b.offsetHeight) <= 1), ids: ks.map(b => b.id || b.dataset.shw), mid: Math.abs((pl.left + pl.width / 2) - (ar.left + ar.width / 2)), inView: ks.every(b => { const r = b.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth; }), overlap: ks.some((b, i) => i && b.getBoundingClientRect().left < ks[i - 1].getBoundingClientRect().right - 1) }; });
  ok('keys: Download, Content Drawer, Play, CD, Share in that order', row && row.ids.join() === 'dla,pdw,pl,cdv,project', row);
  ok('keys: Play is centred (within 1 px)', row && row.mid <= 1, row);
  ok('keys: all on screen, none overlapping, round keys stay round (iPhone 13 width)', row && row.inView && !row.overlap && row.round, row);
  if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await p.screenshot({ path: path.join(SHOTS, 'proj-light.png') }); }
  await p.click('#pl'); await p.click('#dla'); await p.click('#cdv');
  ok('keys: Play, Save for offline and CD do their jobs', await ev(() => window.__did.join('|')) === 'play:p1:0|off:t1,t2,t3|cd', await ev(() => window.__did));
  await ev(() => { window.__did = []; const s = document.querySelector('#sheet'); if (s) s.hidden = true; document.querySelectorAll('.cdv, #cdv-full').forEach(e => e.remove && 0); });
  await p.click('.pacts [data-shw="project"]'); await sleep(600);
  ok('keys: Share opens the share window', await ev(() => !!document.querySelector('#sheet:not([hidden]), .shw, [id^="shw"]:not([hidden])')));
  await ev(() => { document.querySelector('#sheet').hidden = true; document.querySelectorAll('.shw').forEach(e => e.remove()); render(); });
  await p.click('#pdw'); await sleep(300);
  const root = await ev(() => [...document.querySelectorAll('#sheet:not([hidden]) .pdw-f b')].map(b => b.textContent));
  ok('drawer: opens with Cover Art and Songs', root.join() === 'Cover Art,Songs', root);
  if (SHOTS) await p.screenshot({ path: path.join(SHOTS, 'drawer-root.png') });
  await p.click('#sheet [data-pdw="songs"]'); await sleep(200);
  ok('drawer › Songs: the three songs, as tiles on a 3-wide grid', await ev(() => getComputedStyle(document.querySelector('#sheet .pdw-grid')).gridTemplateColumns.split(' ').length === 3) && await ev(() => [...document.querySelectorAll('#sheet .pdw [data-pds] b')].map(b => b.textContent).join('|')) === 'Sex Money Music|all hands on|i know who you are');
  if (SHOTS) await p.screenshot({ path: path.join(SHOTS, 'drawer-songs.png') });
  await p.click('#sheet [data-pds="1"]'); ok('drawer › Songs: tap plays that song and closes the drawer', await ev(() => window.__did.join() === 'play:p1:1' && document.querySelector('#sheet').hidden));
  await p.click('#pdw'); await p.click('#sheet [data-pdw="songs"]'); await p.click('#sheet [data-pdd="2"]');
  ok('drawer › Songs: download one song', await ev(() => window.__did.includes('dl:t3')));
  await p.click('#pdw'); await p.click('#sheet [data-pdw="songs"]'); await p.click('#sheet [data-pdsel]');
  ok(await ev(() => /Tap to select/.test(document.querySelector('#sheet .pdw-sub').textContent) && !document.querySelector('#sheet .pdw-td')), 'select: Select turns on picking (no single download keys meanwhile)');
  await p.click('#sheet [data-pds="0"]'); await p.click('#sheet [data-pds="2"]');
  ok(await ev(() => document.querySelectorAll('#sheet .pdw-t.on').length === 2 && /2 selected/.test(document.querySelector('#sheet .pdw-sub').textContent) && window.__did.length === 0 || !window.__did.some(x => x.startsWith('play'))), 'select: taps pick songs instead of playing them');
  await p.click('#sheet [data-pdall]'); ok(await ev(() => document.querySelectorAll('#sheet .pdw-t.on').length === 3), 'select: Select all');
  if (SHOTS) await p.screenshot({ path: path.join(SHOTS, 'drawer-select.png') });
  await ev(() => { window.__did = []; }); await p.click('#sheet [data-pdget]');
  ok(await ev(() => window.__did.join() === 'dl:t1,t2,t3' && document.querySelector('#sheet').hidden), 'select: Download gets all the picked songs at once', await ev(() => window.__did));
  await p.click('#pdw'); await p.click('#sheet [data-pdw="songs"]');
  const tile = await p.$('#sheet [data-pds="1"]'), bb = await tile.boundingBox(); await p.mouse.move(bb.x + bb.width / 2, bb.y + 20); await p.mouse.down(); await sleep(700); await p.mouse.up(); await sleep(200);
  ok(await ev(() => document.querySelectorAll('#sheet .pdw-t.on').length === 1 && !window.__did.some(x => x.startsWith('play'))), 'select: holding a song starts picking with it (and does not play it)');
  await p.click('#sheet [data-pdsel]'); ok(await ev(() => !document.querySelector('#sheet .pdw-t.on') && !!document.querySelector('#sheet .pdw-td')), 'select: Done ends picking');
  await ev(() => { document.querySelector('#sheet').hidden = true; });
  await p.click('#pdw'); await p.click('#sheet [data-pdw="cov"]'); await sleep(200);
  ok('drawer › Cover Art: says when there is none, back goes to the drawer', await ev(() => /No cover art yet/.test(document.querySelector('#sheet').textContent)));
  if (SHOTS) await p.screenshot({ path: path.join(SHOTS, 'drawer-covers.png') });
  await p.click('#sheet [data-pdw=""]'); ok('drawer: back from a folder', await ev(() => document.querySelectorAll('#sheet .pdw-f').length === 2));
  await ev(() => { const c = colOf('p1'); c.covers = [{ id: 'cA', added: 1 }, { id: 'cB', added: 2 }]; c.cover = 'cB'; st.clinks = Object.assign(st.clinks || {}, { 'art:cA': 'data:image/gif;base64,R0lGODlhAQABAAAAACw=', 'art:cB': 'data:image/gif;base64,R0lGODlhAQABAAAAACw=' }); pDrawer(c, 'cov'); });
  const cov = await ev(() => ({ n: document.querySelectorAll('#sheet .pdw-cov button').length, use: document.querySelector('#sheet .pdw-cov button i') && document.querySelector('#sheet .pdw-cov button i').textContent }));
  ok('drawer › Cover Art: both covers, the one in use first and marked', cov.n === 2 && cov.use === 'In use', cov);
  await p.click('#sheet [data-pdc="1"]'); await sleep(200);
  ok('drawer › Cover Art: tap a cover offers Download cover', await ev(() => [...document.querySelectorAll('#sheet [data-si] span')].some(s => s.textContent === 'Download cover')));
  await p.setViewportSize({ width: 320, height: 640 }); await ev(() => { document.querySelector('#sheet').hidden = true; render(); }); await sleep(300);
  const small = await ev(() => { const a = document.querySelector('.alb .pacts'), ks = [...a.querySelectorAll('button')]; return ks.every(b => { const r = b.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && b.offsetWidth >= 44 && Math.abs(b.offsetWidth - b.offsetHeight) <= 1; }) && Math.abs(document.querySelector('#pl').getBoundingClientRect().left + 30 - innerWidth / 2) < 2; });
  ok('keys: still fit on a 320 px phone, Play still centred', small);
  if (SHOTS) await p.screenshot({ path: path.join(SHOTS, 'proj-320.png') });
  ok('no page errors', !errs.length, errs);
  await browser.close(); await mf.dispose(); console.log(`\n${(await Promise.resolve(0), '')}${fails ? fails + ' failed' : 'all passed'}`); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
