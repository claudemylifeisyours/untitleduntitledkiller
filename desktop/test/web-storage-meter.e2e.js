/* Web and phone web: the storage meter (bh-meters, mtrW) fed by a stand-in GET /v1/cloud at 10%, 85%, 95% and 100%: the levels and colours, Settings (the
   account card), Cloud library › Storage (the full view with Free up space), the Library's foot, one notice when full, the cache (one GET a minute, forced
   after uploads), and a too-big upload warned before it starts. Screenshots: Crystal (phone) and Classic (wide browser), light and dark.
   Run: PLAYWRIGHT=/opt/node22/lib/node_modules/playwright xvfb-run -a node desktop/test/web-storage-meter.e2e.js   (needs backend/token-server/node_modules; SHOTS=<folder>) */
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
  const L = 5 * 1024 ** 3; let pct = .1, gets = 0;
  const runs = [['crystal', 'dark', devices['iPhone 13'], .85], ['crystal', 'light', devices['iPhone 13'], 1], ['classic', 'dark', { viewport: { width: 1280, height: 800 } }, .1], ['classic', 'light', { viewport: { width: 1280, height: 800 } }, .95]];
  for (const [skin, scheme, dev, shotAt] of runs) {
    const ctx = await browser.newContext({ ...dev, deviceScaleFactor: 1, colorScheme: scheme });
    await ctx.addInitScript(k => { try { localStorage.setItem('compass.walk', '1'); localStorage.setItem('compass.askedName.ua', '1'); if (k === 'crystal') localStorage.setItem('skin', k); } catch (e) { } }, skin); /* phones: Crystal picked (the default style is another branch's work) */
    await ctx.route('https://www.gstatic.com/**', r => r.fulfill({ contentType: 'application/javascript', body: r.request().url().includes('app-compat') ? fb : '' }));
    await ctx.route(u => new URL(u).pathname === '/v1/cloud', r => { gets++; return r.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ tier: 'free', drawerSync: true, pro: false, enforced: false, bytes: Math.round(pct * L), limit: L, plan: 'trial', trialEnds: null, planUntil: null, canUpload: true, libraryAt: null }) }); });
    const p = await ctx.newPage(), errs = []; p.on('pageerror', e => errs.push(e.message));
    await p.goto(base + '/app'); await p.waitForFunction(() => { try { return typeof mtrW === 'function' && typeof st === 'object' && !!HUB; } catch (e) { return false; } }, null, { timeout: 30000 }); await sleep(1500);
    const ev = (fn, a) => p.evaluate(fn, a), at = async v => { pct = v; await ev(() => mtrWRefresh(true)); await sleep(120); };
    ok(skin + ' ' + scheme + ': the theme', await ev(([k, t]) => document.documentElement.dataset.skin === k && document.documentElement.dataset.tone === t, [skin, scheme]), await ev(() => [document.documentElement.dataset.skin, document.documentElement.dataset.tone]));
    if (skin === 'crystal' && scheme === 'dark') { /* the behaviour, once */
      const look = () => ev(() => { const d = document.createElement('div'); d.innerHTML = mtrW('lg'); document.body.appendChild(d); const r = { cls: d.firstElementChild.className, txt: d.textContent.replace(/\s+/g, ' '), bar: getComputedStyle(d.querySelector('.mtr-bar i')).backgroundColor, free: !!d.querySelector('[data-mtrfree]') }; d.remove(); return r; });
      await at(.1); let m = await look(); ok('10%: 0.5 GB of 5 GB used, Free plan, 4.5 GB left', /mtr-ok/.test(m.cls) && /0\.5 GB of 5 GB used/.test(m.txt) && /Free plan/.test(m.txt) && /4\.5 GB left/.test(m.txt) && !m.free, m);
      await at(.85); m = await look(); ok('85%: amber', /mtr-l80/.test(m.cls) && m.bar === 'rgb(230, 162, 60)', m);
      await at(.95); m = await look(); ok('95%: red-orange, Almost full, Free up space', /mtr-l90/.test(m.cls) && m.bar === 'rgb(240, 112, 58)' && /Almost full/.test(m.txt) && m.free, m);
      const toasts = () => ev(() => [...document.querySelectorAll('.toast')].map(t => t.textContent)); await sleep(100);
      await at(1); m = await look(); ok('100%: Full. Free up space or choose a larger plan.', /mtr-full/.test(m.cls) && m.bar === 'rgb(229, 72, 77)' && /Full\. Free up space or choose a larger plan\./.test(m.txt), m);
      ok('full: one notice', (await toasts()).filter(t => /cloud storage is full/.test(t)).length === 1, await toasts());
      await at(1); ok('full again: no second notice', (await toasts()).filter(t => /cloud storage is full/.test(t)).length === 1);
      let g0 = gets; await ev(async () => { await mtrWRefresh(false); await mtrWRefresh(false); dispatchEvent(new Event('focus')); await new Promise(r => setTimeout(r, 80)); }); ok('fresh info: no new GET for renders or focus', gets === g0, gets - g0);
      g0 = gets; await ev(async () => { MTRW.at = Date.now() - 61e3; dispatchEvent(new Event('focus')); await new Promise(r => setTimeout(r, 300)); dispatchEvent(new Event('focus')); await new Promise(r => setTimeout(r, 300)); }); ok('a minute later, focus asks once', gets === g0 + 1, gets - g0);
      /* a too-big upload: warned before it starts, nothing queued */
      await at(.9); const w = await ev(() => { const c = { id: 'pc1', name: 'Night Drive', tracks: [] }; const f = new File([new Uint8Array(10)], 'Big.wav', { type: 'audio/wav' }); Object.defineProperty(f, 'size', { value: 1024 ** 3 }); window.renderProject = () => { }; edAddFiles(c, [f]); return { warn: ED.warn, queued: ED.upq.length }; });
      ok('too-big upload: warned with the numbers, nothing queued', /This song needs 1 GB, but your cloud has 0\.5 GB left \(4\.5 GB of 5 GB used\)\. Free up space or choose a larger plan\./.test(w.warn) && w.queued === 0, w);
      ok('the drop target and Add tracks say the space left', await ev(() => mtrWLeft()) === '0.5 GB left in your cloud');
      await p.reload(); await p.waitForFunction(() => { try { return typeof mtrW === 'function' && !!HUB; } catch (e) { return false; } }, null, { timeout: 30000 }); await sleep(1200);
    }
    /* Settings (the account card) and Cloud library › Storage */
    await at(shotAt);
    await ev(() => { st.tab = 'library'; st.acct = true; st.pset = true; st.prof = st.prof || { username: 'alice' }; render(); }); await sleep(700);
    let s1 = await ev(() => { const b = [...document.querySelectorAll('.acc-box')].find(x => /Cloud storage/.test(x.textContent)); return b && b.querySelector('.mtr') ? b.textContent.replace(/\s+/g, ' ') : null; });
    ok(skin + ' ' + scheme + ': Settings shows the meter', s1 && / of 5 GB used/.test(s1), s1);
    if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await ev(() => { const b = [...document.querySelectorAll('.acc-box')].find(x => /Cloud storage/.test(x.textContent)); if (b) b.scrollIntoView({ block: 'center' }); }); await sleep(300); await p.screenshot({ path: path.join(SHOTS, `meters-web-settings-${skin}-${scheme}.png`) }); }
    await ev(() => csOpen()); await sleep(1200);
    s1 = await ev(() => { const m = document.querySelector('.cs .mtr-lg'); return m && { txt: m.textContent.replace(/\s+/g, ' '), free: !!m.querySelector('[data-mtrfree]') }; });
    ok(skin + ' ' + scheme + ': Cloud library › Storage: the full meter', s1 && / of 5 GB used/.test(s1.txt) && s1.free === (shotAt >= .9), s1);
    if (SHOTS && skin === 'crystal') await p.screenshot({ path: path.join(SHOTS, `meters-web-cloud-${skin}-${scheme}.png`) });
    ok(skin + ' ' + scheme + ': no page errors', !errs.length, errs);
    await ctx.close();
  }
  await browser.close(); await mf.dispose(); console.log(fails ? fails + ' FAILED' : 'All passed'); process.exit(fails ? 1 : 0);
})();
