/* Web and phone app: the Alternates drawer next to Undesignated and Instrumentals (list and play), an alternate's "(alternate of Parent)", the parent's
   "N alternates" chip with Play / Open, the row menu, and the edit ops it sends. Light and dark.
   Run: xvfb-run -a node desktop/test/web-alternates.e2e.js   (needs backend/token-server/node_modules; SHOTS=<folder> for screenshots) */
const { chromium, devices } = require(process.env.PLAYWRIGHT || 'playwright'); const fs = require('fs'), path = require('path'), crypto = require('crypto');
const WT = path.join(__dirname, '../..'), SHOTS = process.env.SHOTS || '', NM = process.env.TOKEN_NM || path.join(WT, 'backend/token-server/node_modules');
const { Miniflare } = require(path.join(NM, 'miniflare'));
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
  const errs = [];
  const open = async scheme => { const ctx = await browser.newContext({ ...devices['iPhone 13'], colorScheme: scheme });
    await ctx.addInitScript(() => { try { localStorage.setItem('compass.walk', '1'); localStorage.setItem('compass.askedName.ua', '1'); } catch (e) { } });
    await ctx.route('https://www.gstatic.com/**', r => r.fulfill({ contentType: 'application/javascript', body: r.request().url().includes('app-compat') ? fb : '' }));
    const p = await ctx.newPage(); p.on('pageerror', e => errs.push(e.message)); await p.goto(base + '/app');
    await p.waitForFunction(() => { try { return typeof renderProject === 'function' && typeof st === 'object' && !!HUB; } catch (e) { return false; } }, null, { timeout: 30000 }); await sleep(1200);
    await p.evaluate(() => { st.cloud = st.cloud || {}; st.cloud.tracks = [{ id: 't1', title: 'Intro' }, { id: 't2', title: 'Second Song' }, { id: 't3', title: 'Intro Radio Edit', altOf: 't1' }, { id: 't4', title: 'Left Out' }, { id: 't5', title: 'Beat' }];
      st.cloud.cols = [{ id: 'p1', name: 'Night Drive', artists: ['June'], tracks: ['t1', 't2'], cuts: ['t4'], inst: ['t5'], alt: ['t3'], covers: [], h1: 220, h2: 280 }];
      st.have = { t1: true, t2: true, t3: true, t4: true, t5: true }; st.haveAt = Date.now() + 6e5; window.__did = []; playIds = (c, ids, i, rel) => window.__did.push('play:' + rel + ':' + ids.join(',') + ':' + i); st.tab = 'library'; st.proj = 'p1'; render(); });
    await sleep(500); return p; };
  for (const scheme of ['light', 'dark']) {
    console.log(scheme);
    const p = await open(scheme), ev = (fn, a) => p.evaluate(fn, a);
    const hs = await ev(() => [...document.querySelectorAll('.drawers .cuts-h')].slice(0, 3).map(b => { const r = b.getBoundingClientRect(); return { t: b.textContent.trim(), top: Math.round(r.top), left: Math.round(r.left), right: Math.round(r.right) }; }));
    ok(scheme + ': three handles side by side: Undesignated, Instrumentals, Alternates', hs.length === 3 && hs[0].t === 'Undesignated · 1' && hs[1].t === 'Instrumentals · 1' && hs[2].t === 'Alternates · 1' && hs[0].top === hs[1].top && hs[1].left > hs[0].left && (hs[2].top > hs[1].top || hs[2].left > hs[1].left), hs); /* the third wraps under on a phone */
    ok(scheme + ': they fit the phone width', hs.every(h => h.right <= 390), hs);
    ok(scheme + ': Demos and Videos follow them (the folder deck), then a +', JSON.stringify(await ev(() => [...document.querySelectorAll('.drawers .cuts-h')].slice(3).map(b => b.textContent.trim() || '+'))) === JSON.stringify(['Demos · 0', 'Videos · 0', '+']));
    await p.click('.drawers [data-drh="alt"]'); await sleep(300);
    const rows = await ev(() => [...document.querySelectorAll('.altd .cuts-list .dr-row')].map(r => r.querySelector('b').textContent));
    ok(scheme + ': it lists the alternate as "Name (alternate of Parent)"', rows.length === 1 && rows[0] === 'Intro Radio Edit (alternate of Intro)', rows);
    ok(scheme + ': the parent in the bracket is a button', await ev(() => !!document.querySelector('.altd .dr-row .inst-of[data-insplay="t1"]')));
    if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await ev(() => document.querySelector('.drawers').scrollIntoView({ block: 'center' })); await sleep(200); await p.screenshot({ path: path.join(SHOTS, 'web-alt-' + scheme + '.png') }); }
    await ev(() => { window.__did = []; }); await p.click('.altd .dr-row .dr-n'); await sleep(200);
    ok(scheme + ': a tap plays Alternates alone', await ev(() => window.__did.join('|')) === 'play:pa:p1:t3:0', await ev(() => window.__did));
    await ev(() => { window.__did = []; }); await p.click('.altd .dr-row .inst-of'); await sleep(300);
    ok(scheme + ': the bracket plays the parent, not the row', await ev(() => !window.__did.some(x => x.startsWith('play:pa:'))), await ev(() => window.__did));
    const chip = await ev(() => { const c = document.querySelector('.pw-tt .alt-chip, .alt-chip'); return c ? c.textContent.trim() : null; });
    ok(scheme + ': the parent shows an "1 alternate" chip', chip === '1 alternate', chip);
    await ev(() => { document.querySelector('.alt-chip').click(); }); await sleep(300);
    const sh = await ev(() => [...document.querySelectorAll('#sheet:not([hidden]) [data-si] span')].map(s => s.textContent));
    ok(scheme + ': the chip lists the alternate: Play and Open', sh.includes('Play Intro Radio Edit') && sh.includes('Open Intro Radio Edit'), sh);
    if (SHOTS) await p.screenshot({ path: path.join(SHOTS, 'web-alt-chip-' + scheme + '.png') });
    await ev(() => { document.querySelector('#sheet').hidden = true; });
    await ev(() => { document.querySelector('.altd .dr-row .more').click(); }); await sleep(300);
    const rm = await ev(() => [...document.querySelectorAll('#sheet:not([hidden]) [data-si] span')].map(s => s.textContent));
    ok(scheme + ': the row menu has Play parent, Go to parent and Move to tracklist', ['Play parent', 'Go to parent', 'Move to tracklist'].every(x => rm.includes(x)), rm);
    await ev(() => { document.querySelector('#sheet').hidden = true; });
    ok(scheme + ': the project play list never includes it', await ev(() => colTracks(colOf('p1')).every(t => t.id !== 't3')));
    await p.close();
  }
  ok('no page errors', !errs.length, errs);
  await browser.close(); await mf.dispose(); console.log(`\n${fails ? fails + ' failed' : 'all passed'}`); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
