/* Phone web app: the project's key saves it for offline (songs + cover into this browser's IndexedDB), shows its state, and plays from storage with no connection.
   Run: PLAYWRIGHT=/opt/node22/lib/node_modules/playwright xvfb-run -a node desktop/test/web-offline.e2e.js   (needs backend/token-server/node_modules; SHOTS=<folder> for screenshots) */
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
  const hits = []; let blocked = false;
  for (const scheme of ['light', 'dark']) {
    const ctx = await browser.newContext({ ...devices['iPhone 13'], colorScheme: scheme });
    await ctx.addInitScript(() => { try { localStorage.setItem('compass.walk', '1'); localStorage.setItem('compass.askedName.ua', '1'); } catch (e) { } });
    await ctx.route('https://www.gstatic.com/**', r => r.fulfill({ contentType: 'application/javascript', body: r.request().url().includes('app-compat') ? fb : '' }));
    await ctx.route('https://files.test/**', r => { if (blocked) return r.abort(); hits.push(r.request().url()); const u = r.request().url(); return u.endsWith('.png') ? r.fulfill({ contentType: 'image/png', body: PNG }) : r.fulfill({ contentType: 'audio/wav', body: wav() }); });
    const p = await ctx.newPage(), errs = []; p.on('pageerror', e => errs.push(e.message));
    await p.goto(base + '/app'); await p.waitForFunction(() => { try { return typeof renderProject === 'function' && typeof st === 'object' && !!HUB; } catch (e) { return false; } }, null, { timeout: 30000 }); await sleep(1500);
    const ev = (fn, a) => p.evaluate(fn, a), shot = async n => { if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await p.locator('#dla').screenshot({ path: path.join(SHOTS, 'btn-' + n + '-' + scheme + '.png') }); await p.screenshot({ path: path.join(SHOTS, 'page-' + n + '-' + scheme + '.png') }); } };
    await ev(() => { const T = ['One', 'Two', 'Three', 'Four'].map((n, i) => ({ id: 't' + (i + 1), title: n, ext: 'wav' }));
      st.cloud = { tracks: T, cols: [{ id: 'p1', name: 'Offline Plan', artists: ['x'], tracks: ['t1', 't2', 't3', 't4'], covers: ['cv1'], cover: 'cv1', h1: 220, h2: 280, inCloud: true }] };
      st.have = {}; st.clinks = {}; st.clinkAt = {}; st.plinks = {}; st.plinkAt = {}; T.forEach(t => { st.have[tkey(t)] = true; st.clinks[tkey(t)] = 'https://files.test/' + t.id + '.wav'; st.clinkAt[tkey(t)] = Date.now(); });
      st.clinks['art:cv1'] = 'https://files.test/cv1.png'; st.clinkAt['art:cv1'] = Date.now();
      /* playback links come from the server in real life; here they are the same cloud URLs */ plinks = async keys => { keys.forEach(k => { st.plinks[k] = st.clinks[k]; }); return st.plinks; };
      st.haveAt = Date.now() + 6e5; ED.web = false; edFlush = () => {}; st.tab = 'library'; st.proj = 'p1'; render(); });
    await sleep(500);
    const btn = () => ev(() => { const b = document.querySelector('#dla'); return b && { st: b.dataset.off, label: b.getAttribute('aria-label'), cls: b.className, w: b.offsetWidth, h: b.offsetHeight }; });
    let b0 = await btn(); ok(scheme + ': key says Save for offline, not saved', b0 && b0.label === 'Save for offline' && b0.st === 'none', b0); await shot('1-notsaved');
    /* progress: hold the third song back to catch the ring */
    let release; const gate = new Promise(r => release = r); await ctx.unroute('https://files.test/**'); await ctx.route('https://files.test/**', async r => { const u = r.request().url(); if (u.includes('t3.wav')) await gate; if (blocked) return r.abort(); hits.push(u); return u.endsWith('.png') ? r.fulfill({ contentType: 'image/png', body: PNG }) : r.fulfill({ contentType: 'audio/wav', body: wav() }); });
    await p.click('#dla'); await sleep(900); const bb = await btn(); ok(scheme + ': ring with progress while saving', bb && bb.st === 'busy' && /Saving for offline, 2 of 4/.test(bb.label), bb); await shot('2-saving');
    ok(scheme + ': a progress line "Saving 3 of 4 for offline…"', await ev(() => /Saving 3 of 4 for offline/.test(document.body.innerText)));
    release(); await p.waitForFunction(() => document.querySelector('#dla') && document.querySelector('#dla').dataset.off === 'saved', null, { timeout: 15000 }); await sleep(300);
    const b2 = await btn(); ok(scheme + ': filled check once the whole project is saved', b2 && b2.label === 'Saved for offline' && /offs/.test(b2.cls) && b2.w === b2.h, b2); await shot('3-saved');
    const rec = await ev(async () => { const d = await SPDB.open(); return new Promise(res => { const q = d.transaction('offline').objectStore('offline').getAllKeys(); q.onsuccess = () => res(q.result); }); });
    ok(scheme + ': 4 songs and the cover are in IndexedDB', rec.length === 5 && rec.filter(k => /\|art:/.test(k)).length === 1, rec);
    const n0 = hits.length; await ev(() => offSave(offColGroup(colOf('p1')))); ok(scheme + ': saving again skips songs already saved', hits.length === n0, hits.length - n0);
    /* offline: the songs and cover come from storage */
    blocked = true; await ctx.setOffline(true); await ev(() => { Q = { list: [], i: -1, rel: null, t: null }; });
    await ev(() => playCol(colOf('p1'), 1)); await sleep(1200);
    const pl = await ev(() => ({ src: A.src, n: Q.list[Q.i] && Q.list[Q.i].n, t: A.currentTime, rs: A.readyState, err: A.error && A.error.code, cover: Q.t.cover })); 
    ok(scheme + ': offline, the song plays from a stored copy (blob:)', /^blob:/.test(pl.src) && pl.n === 'Two' && pl.rs >= 2 && !pl.err, pl);
    ok(scheme + ': offline, the cover comes from storage', /^blob:/.test(pl.cover) && /blob:/.test(await ev(() => colArt(colOf('p1')))), pl.cover);
    await ev(() => playAt(Q.i + 1)); await sleep(800); const nx = await ev(() => ({ src: A.src, n: Q.list[Q.i].n, err: A.error && A.error.code })); ok(scheme + ': Next plays the next stored song offline', /^blob:/.test(nx.src) && nx.n === 'Three' && !nx.err, nx);
    await ctx.setOffline(false); blocked = false;
    /* remove */
    await p.click('#dla'); await sleep(300); ok(scheme + ': tapping a saved project offers Remove offline copy', await ev(() => /Remove offline copy/.test(document.querySelector('#sheet').innerText))); await shot('4-sheet');
    await p.click('#sheet button:has-text("Remove offline copy")'); await sleep(500); const b3 = await btn(); ok(scheme + ': removed: back to the download icon', b3 && b3.st === 'none' && b3.label === 'Save for offline', b3);
    const left = await ev(async () => { const d = await SPDB.open(); return new Promise(res => { const q = d.transaction('offline').objectStore('offline').getAllKeys(); q.onsuccess = () => res(q.result.length); }); }); ok(scheme + ': storage emptied', left === 0, left);
    /* the zip export stays in the ⋯ menu only */
    await p.click('#pmore'); await sleep(300); ok(scheme + ': the project menu keeps Download project (zip)', await ev(() => /Download project \(zip\)/.test(document.querySelector('#sheet').innerText)));
    ok(scheme + ': no page errors', errs.length === 0, errs); await ctx.close();
  }
  await browser.close(); await mf.dispose(); console.log(fails ? fails + ' FAILED' : 'ALL PASSED'); process.exit(fails ? 1 : 0);
})();
