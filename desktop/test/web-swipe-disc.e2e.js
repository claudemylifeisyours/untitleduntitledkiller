/* Phone web app: a disc's ⋯ menu (Save disc for offline, Export disc (zip)), and swipe to close (sheets, Now Playing, pickers drag down) plus the left-edge swipe back.
   Run: PLAYWRIGHT=/opt/node22/lib/node_modules/playwright xvfb-run -a node desktop/test/web-swipe-disc.e2e.js   (needs backend/token-server/node_modules; SHOTS=<folder> for light and dark screenshots) */
const { chromium, devices } = require(process.env.PLAYWRIGHT || 'playwright'); const fs = require('fs'), path = require('path'), crypto = require('crypto');
const WT = path.join(__dirname, '../..'), SHOTS = process.env.SHOTS || '';
const { Miniflare } = require(path.join(WT, 'backend/token-server/node_modules/miniflare'));
const sleep = ms => new Promise(r => setTimeout(r, ms));
let fails = 0; const ok = (name, v, info) => { console.log((v ? 'PASS ' : 'FAIL ') + name + (!v && info !== undefined ? '  ' + JSON.stringify(info).slice(0, 400) : '')); if (!v) fails++; };
const wav = () => { const n = 8000 * 2 * 8, b = Buffer.alloc(44 + n); b.write('RIFF', 0); b.writeUInt32LE(36 + n, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(8000, 24); b.writeUInt32LE(16000, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n, 40); for (let i = 0; i < n / 2; i++) b.writeInt16LE(Math.round(Math.sin(i / 8) * 8000), 44 + i * 2); return b; };
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');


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
  for (const scheme of ['light', 'dark']) {
    const ctx = await browser.newContext({ ...devices['iPhone 13'], colorScheme: scheme, acceptDownloads: true });
    await ctx.addInitScript(() => { try { localStorage.setItem('compass.walk', '1'); localStorage.setItem('compass.askedName.ua', '1'); } catch (e) { } });
    await ctx.route('https://www.gstatic.com/**', r => r.fulfill({ contentType: 'application/javascript', body: r.request().url().includes('app-compat') ? fb : '' }));
    await ctx.route('https://files.test/**', r => { const u = r.request().url(); return u.endsWith('.png') ? r.fulfill({ contentType: 'image/png', body: PNG }) : r.fulfill({ contentType: 'audio/wav', body: wav() }); });
    const p = await ctx.newPage(), errs = []; p.on('pageerror', e => errs.push(e.message)); const cdp = await ctx.newCDPSession(p);
    await p.goto(base + '/app'); await p.waitForFunction(() => { try { return typeof renderProject === 'function' && typeof st === 'object' && !!HUB; } catch (e) { return false; } }, null, { timeout: 30000 }); await sleep(1500);
    const ev = (fn, a) => p.evaluate(fn, a), shot = async n => { if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await p.screenshot({ path: path.join(SHOTS, n + '-' + scheme + '.png') }); } };
    /* a real finger: touch events from x0,y0 to x1,y1 (hold=true keeps it down) */
    const touch = async (x0, y0, x1, y1, o = {}) => { const steps = o.steps || 8, pt = (x, y) => [{ x, y, id: 1 }]; await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pt(x0, y0) });
      for (let i = 1; i <= steps; i++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: pt(x0 + (x1 - x0) * i / steps, y0 + (y1 - y0) * i / steps) }); if (o.gap) await sleep(o.gap); }
      if (o.hold) return; await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); };
    const release = () => cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await ev(() => { const T = ['One', 'Two', 'Three', 'Four'].map((n, i) => ({ id: 't' + (i + 1), title: n, ext: 'wav' }));
      st.cloud = { tracks: T, cols: [{ id: 'p1', name: 'Double LP', artists: ['x'], tracks: ['t1', 't2', 't3', 't4'], covers: [{ id: 'cv1', added: 1700000000000 }, { id: 'cv2', added: 1710000000000 }], cover: 'cv1', h1: 220, h2: 280, inCloud: true, discs: [{ id: 'd1', name: 'Disc 1' }, { id: 'd2', name: 'Disc 2' }], discOf: { t1: 'd1', t2: 'd1', t3: 'd2', t4: 'd2' } }] };
      st.have = {}; st.clinks = {}; st.clinkAt = {}; st.plinks = {}; st.plinkAt = {}; T.forEach(t => { st.have[tkey(t)] = true; st.clinks[tkey(t)] = 'https://files.test/' + t.id + '.wav'; st.clinkAt[tkey(t)] = Date.now(); });
      ['cv1', 'cv2'].forEach(i => { st.clinks['art:' + i] = 'https://files.test/' + i + '.png'; st.clinkAt['art:' + i] = Date.now(); });
      plinks = async keys => { keys.forEach(k => { st.plinks[k] = st.clinks[k]; }); return st.plinks; };
      st.haveAt = Date.now() + 6e5; ED.web = false; edFlush = () => {}; st.tab = 'library'; st.proj = 'p1'; render(); });
    await sleep(600);
    const keys = () => ev(async () => { const d = await SPDB.open(); return new Promise(res => { const q = d.transaction('offline').objectStore('offline').getAllKeys(); q.onsuccess = () => res(q.result); }); });
    const sheetTxt = () => ev(() => { const s = document.querySelector('#sheet'); return s.hidden ? null : s.innerText; });
    /* 1. disc menu */
    ok(scheme + ': each disc heading has a ⋯', await ev(() => document.querySelectorAll('.disc-h [data-dmore]').length) === 2);
    await p.click('[data-dmore="d1"]'); await sleep(400); let t = await sheetTxt();
    ok(scheme + ': disc ⋯ offers Save disc for offline and Export disc (zip)', /Save disc for offline/.test(t) && /Export disc \(zip\)/.test(t), t); await shot('disc-menu');
    await p.click('#sheet button:has-text("Save disc for offline")'); await p.waitForFunction(async () => { const d = await SPDB.open(); return new Promise(res => { const q = d.transaction('offline').objectStore('offline').getAllKeys(); q.onsuccess = () => res(q.result.length >= 3); }); }, null, { timeout: 15000 }); await sleep(500);
    let k = await keys(); ok(scheme + ': only that disc (2 songs) and the cover are saved', k.length === 3 && k.filter(x => /\|art:/.test(x)).length === 1, k);
    ok(scheme + ': the project key is not "saved" yet', await ev(() => document.querySelector('#dla').dataset.off) === 'none');
    await p.click('[data-dmore="d1"]'); await sleep(400); t = await sheetTxt(); ok(scheme + ': disc 1 now shows Saved for offline + Remove offline copy', /Saved for offline/.test(t) && /Remove offline copy/.test(t) && !/Save disc for offline/.test(t), t); await shot('disc-saved');
    await p.keyboard.press('Escape'); await ev(() => { document.querySelector('#sheet').hidden = true; });
    await p.click('[data-dmore="d2"]'); await sleep(400); t = await sheetTxt(); ok(scheme + ': disc 2 is still unsaved', /Save disc for offline/.test(t) && !/Remove offline copy/.test(t), t);
    const dl = p.waitForEvent('download', { timeout: 15000 }); await p.click('#sheet button:has-text("Export disc")'); const d = await dl; ok(scheme + ': export is named "<Project> - <Disc>.zip"', d.suggestedFilename() === 'Double LP - Disc 2.zip', d.suggestedFilename());
    const zp = await d.path(); const zb = fs.readFileSync(zp), nm = zb.toString('latin1').match(/\d\d [A-Za-z]+\.wav/g) || []; ok(scheme + ': the zip holds only Disc 2 songs (Three, Four)', nm.some(x => /Three/.test(x)) && nm.some(x => /Four/.test(x)) && !nm.some(x => /One|Two/.test(x)), nm);
    await sleep(300); await ev(() => { document.querySelector('#sheet').hidden = true; });
    await p.click('[data-dmore="d1"]'); await sleep(300); await p.click('#sheet button:has-text("Remove offline copy")'); await sleep(600); k = await keys(); ok(scheme + ': removing the disc copy empties it (cover goes with the last songs)', k.length === 0, k);
    /* 2. swipe down to close */
    const open = id => ev(i => { const e = document.getElementById(i); return !!e && !e.hidden; }, id);
    await p.click('[data-pmore="0"]'); await sleep(500); ok(scheme + ': song menu open', await open('sheet'));
    await touch(200, 300, 200, 340, { hold: true, steps: 4 }); await sleep(80); let ty = await ev(() => document.querySelector('#sheet > div').style.transform); ok(scheme + ': the sheet follows the finger', /translateY\(\s*[1-9]/.test(ty), ty);
    await release(); await sleep(500); ok(scheme + ': a short drag springs back (still open)', await open('sheet') && (await ev(() => document.querySelector('#sheet > div').style.transform)) === '');
    await shot('sheet-open');
    await touch(200, 420, 200, 840, { steps: 10, gap: 15 }); await sleep(700); ok(scheme + ': a long drag from the body closes it', !(await open('sheet')));
    await p.click('[data-pmore="0"]'); await sleep(500); await touch(200, 560, 200, 600, { steps: 3, gap: 8 }); await sleep(100); const h0 = await open('sheet'); await p.click('[data-pmore="0"]', { trial: true }).catch(() => {}); 
    await ev(() => { document.querySelector('#sheet').hidden = true; });
    await p.click('[data-pmore="0"]'); await sleep(500); await touch(200, 560, 200, 700, { steps: 3, gap: 4 }); await sleep(700); ok(scheme + ': a quick flick closes it', !(await open('sheet')));
    await ev(() => { Q = { list: [{ n: 'One', k: tkey(colTracks(colOf('p1'))[0]), url: 'https://files.test/t1.wav' }], i: 0, rel: 'p:p1', t: { title: 'One' } }; openNP(); }); await sleep(600);
    ok(scheme + ': Now Playing open', await open('np')); await shot('np-open');
    await touch(200, 300, 200, 360, { hold: true, steps: 4 }); await sleep(80); ty = await ev(() => document.querySelector('#np').style.transform); ok(scheme + ': Now Playing follows the finger', /translateY\(\s*[1-9]/.test(ty), ty); await release(); await sleep(500);
    ok(scheme + ': a short drag springs Now Playing back', await open('np'));
    const hs = await ev(() => { const s = document.querySelector('#npart'); return !!s; });
    await touch(300, 400, 80, 410, { steps: 6, gap: 10 }); await sleep(400); ok(scheme + ': a horizontal swipe on Now Playing does not close it', await open('np'));
    await touch(200, 300, 200, 800, { steps: 10, gap: 15 }); await sleep(700); ok(scheme + ': a long drag closes Now Playing', !(await open('np')));
    await ev(() => { Q = { list: [], i: -1, rel: null, t: null }; });
    /* picker */
    await ev(() => { const m = document.createElement('div'); });
    await ev(() => { const m = $('#fim') || (() => { const x = document.createElement('div'); x.id = 'fim'; document.body.appendChild(x); return x; })(); m.hidden = false; m.style.cssText = 'position:fixed;inset:0;z-index:40;background:#0008'; m.innerHTML = '<div style="margin:30vh 20px;padding:20px;background:var(--panel);border-radius:18px;height:300px">Icon picker</div>'; }); await sleep(100);
    await touch(200, 380, 200, 800, { steps: 10, gap: 15 }); await sleep(700); ok(scheme + ': a picker closes on drag down', await ev(() => document.getElementById('fim').hidden));
    /* 3. edge swipe back */
    await ev(() => { st.proj = 'p1'; render(); }); await sleep(400);
    await touch(4, 400, 200, 410, { steps: 8, gap: 10 }); await sleep(600); ok(scheme + ': edge swipe goes project -> Library', await ev(() => !st.proj));
    await ev(() => { st.proj = 'p1'; render(); }); await sleep(400); await touch(120, 400, 300, 410, { steps: 8, gap: 10 }); await sleep(400); ok(scheme + ': a swipe that starts away from the edge does not go back', await ev(() => st.proj === 'p1'));
    await touch(4, 400, 30, 410, { steps: 4, gap: 10 }); await sleep(400); ok(scheme + ': a tiny edge drag springs back (no navigation)', await ev(() => st.proj === 'p1' && document.getElementById('view').style.transform === ''));
    await ev(() => { st.open = null; st.proj = null; st.tab = 'library'; render(); }); await sleep(300); await touch(4, 400, 240, 410, { steps: 8, gap: 10 }); await sleep(300); ok(scheme + ': at Library the edge swipe does nothing', await ev(() => st.tab === 'library'));
    /* 3b. the header and the Cover sheet */
    await ev(() => { st.proj = 'p1'; render(); }); await sleep(500);
    const hd = await ev(() => { const a = document.querySelector('.alb .art').getBoundingClientRect(); return { w: Math.round(a.width), h: document.querySelector('.alb h2').style.cssText, pl: !!document.querySelector('.pacts #pl') }; }); ok(scheme + ': header unchanged (cover 300px max, Play in the key row)', hd.w <= 300 && hd.pl, hd); await shot('project-header');
    await p.click('#pcovb'); await sleep(400); ok(scheme + ': tapping the cover opens the Cover sheet', await ev(() => { const m = document.getElementById('pcv'); return !!m && !m.hidden && /Cover/.test(m.innerText) && /Added/.test(m.innerText) && /Options/.test(m.innerText) && /Add Photo/.test(m.innerText) && m.querySelectorAll('.pcv-th').length === 2; })); await shot('cover-sheet');
    await p.click('.pcv-th >> nth=0'); await p.click('#pcvo'); await sleep(200); const ot = await ev(() => document.querySelector('.pcv-opt').innerText); ok(scheme + ': Options: Set as main cover, Download, Remove', /Set as main cover/.test(ot) && /Download/.test(ot) && /Remove/.test(ot), ot); await shot('cover-options');
    await p.click('.pcv-th >> nth=1'); await sleep(200); ok(scheme + ': thumbnails switch the large cover', await ev(() => document.querySelectorAll('.pcv-th')[1].classList.contains('on')));
    await touch(200, 350, 200, 800, { steps: 10, gap: 15 }); await sleep(700); ok(scheme + ': swipe down closes the Cover sheet', await ev(() => document.getElementById('pcv').hidden));
    await p.click('#pcovb'); await sleep(300); await p.click('.pcv-th >> nth=0'); await p.click('#pcvo'); await p.click('[data-pcvo="set"]'); await sleep(900); ok(scheme + ': Set as main cover changes the project cover', await ev(() => colOf('p1').cover) === 'cv2');
    /* 5. clean rows: only the number, the title and a ⋯; download and share live in the ⋯ menu */
    await ev(() => { st.proj = 'p1'; render(); }); await sleep(500);
    ok(scheme + ': song rows have no download or share icons', await ev(() => !document.querySelector('.songs .sdl, .songs .sshr, .songs [data-shw]') && document.querySelectorAll('.songs .smore').length === 4));
    await p.click('[data-pmore="0"]'); await sleep(400); t = await sheetTxt(); ok(scheme + ': the row menu keeps Export and Share', /Export/.test(t) && /Share/.test(t), t); await shot('rows'); await ev(() => { document.querySelector('#sheet').hidden = true; });
    /* 6. hold and drag to reorder */
    await ev(() => { st.proj = 'p1'; render(); }); await sleep(500);
    const order = () => ev(() => colOf('p1').tracks.join()), disc = id => ev(i => (colOf('p1').discOf || {})[i], id);
    const rowY = i => ev(i => { const r = document.querySelectorAll('.songs li[data-tid]')[i].getBoundingClientRect(); return r.top + r.height / 2; }, i);
    const y0 = await rowY(0), y2 = await rowY(2), y3 = await rowY(3);
    await touch(200, y0, 200, y0 + 6, { hold: true, steps: 1 }); await sleep(600); ok(scheme + ': holding a row lifts it', await ev(() => !!document.querySelector('.songs li.lifted')));
    for (let i = 1; i <= 8; i++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 200, y: y0 + (y3 - y0 + 4) * i / 8, id: 1 }] }); await sleep(30); }
    ok(scheme + ': other rows slide out of the way live', await ev(() => [...document.querySelectorAll('.songs li[data-tid]')].some(r => /translateY\(-?\d/.test(r.style.transform) && !r.classList.contains('lifted')))); await shot('reorder-lifted');
    await release(); await sleep(500); ok(scheme + ': dropping saves the new order (song 1 moved to the end)', (await order()) === 't2,t3,t4,t1', await order());
    ok(scheme + ': dropped across discs: it moved to Disc 2', (await disc('t1')) === 'd2', await disc('t1'));
    await touch(200, await rowY(1), 200, await rowY(1) + 5, { steps: 1 }); await sleep(100); ok(scheme + ': a quick tap does not lift or reorder', (await order()) === 't2,t3,t4,t1');
    /* 4. reduced motion */
    await p.emulateMedia({ reducedMotion: 'reduce', colorScheme: scheme }); await ev(() => { st.proj = 'p1'; render(); }); await sleep(300); await p.click('[data-pmore="0"]'); await sleep(300);
    await touch(200, 420, 200, 840, { steps: 10, gap: 15 }); await sleep(250); ok(scheme + ': reduced motion: it still closes, at once', !(await open('sheet')));
    ok(scheme + ': no page errors', errs.length === 0, errs); await ctx.close();
  }
  await browser.close(); await mf.dispose(); console.log(fails ? fails + ' FAILED' : 'ALL PASSED'); process.exit(fails ? 1 : 0);
})();
