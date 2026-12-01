/* Phone web app: offline copies follow new versions. A saved song that gets a new version (project: active version; Store album: replaced / chosen version) is downloaded again on load,
   the old copy goes only after the new one is stored; a song removed from its project loses its copy; a failed download keeps the old copy.
   Run: PLAYWRIGHT=/opt/node22/lib/node_modules/playwright xvfb-run -a node desktop/test/web-offline-sync.e2e.js   (needs backend/token-server/node_modules; SHOTS=<folder> for screenshots) */
const { chromium, devices } = require(process.env.PLAYWRIGHT || 'playwright'); const fs = require('fs'), path = require('path'), crypto = require('crypto');
const WT = path.join(__dirname, '../..'), SHOTS = process.env.SHOTS || '';
const { Miniflare } = require(path.join(WT, 'backend/token-server/node_modules/miniflare'));
const sleep = ms => new Promise(r => setTimeout(r, ms));
let fails = 0; const ok = (name, v, info) => { console.log((v ? 'PASS ' : 'FAIL ') + name + (!v && info !== undefined ? '  ' + JSON.stringify(info).slice(0, 400) : '')); if (!v) fails++; };
const wav = (secs = 8) => { const n = 8000 * 2 * secs, b = Buffer.alloc(44 + n); b.write('RIFF', 0); b.writeUInt32LE(36 + n, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(8000, 24); b.writeUInt32LE(16000, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n, 40); for (let i = 0; i < n / 2; i++) b.writeInt16LE(Math.round(Math.sin(i / 8) * 8000), 44 + i * 2); return b; };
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
  /* the fixture: what the server says now. Songs t1..t3 in project p1; audio length tells the version apart (v1 = 3 s, v2 = 5 s). */
  const F = { ver: { t2: null }, tracks: ['t1', 't2', 't3'], failNew: false, albumV: '', albumFiles: ['01 a.wav', '02 b.wav'], hits: [] };
  const lib = () => ({ tracks: ['t1', 't2', 't3'].map((id, i) => ({ id, title: 'Song ' + (i + 1), ext: 'wav', ...(id === 't2' && F.ver.t2 ? { ver: F.ver.t2, versions: [{ id: F.ver.t2, name: 'v2' }] } : {}) })),
    cols: [{ id: 'p1', name: 'Sync Plan', artists: ['x'], tracks: F.tracks, covers: [], h1: 220, h2: 280, inCloud: true }] });
  const secsOf = k => k === 'newv' || /^vnew/.test(k) ? 5 : 3;
  const ctx = await browser.newContext({ ...devices['iPhone 13'] });
  await ctx.addInitScript(() => { try { localStorage.setItem('compass.walk', '1'); localStorage.setItem('compass.askedName.ua', '1'); } catch (e) { } setInterval(() => { try { const m = /Updated \d+ offline songs? to (its|their) new versions?\./.exec(document.body && document.body.innerText); if (m) sessionStorage.setItem('upd', m[0]); } catch (e) { } }, 100); });
  await ctx.route('https://www.gstatic.com/**', r => r.fulfill({ contentType: 'application/javascript', body: r.request().url().includes('app-compat') ? fb : '' }));
  await ctx.route('https://files.test/**', r => { const u = new URL(r.request().url()); F.hits.push(u.pathname); if (F.failNew && /vnew|\/a-v2/.test(u.pathname)) return r.abort(); return r.fulfill({ contentType: 'audio/wav', body: wav(/vnew|a-v2/.test(u.pathname) ? 5 : 3) }); });
  const J = (r, o) => r.fulfill({ contentType: 'application/json', body: JSON.stringify(o) });
  await ctx.route(base + '/v1/cloud/library', r => J(r, lib())); await ctx.route(base + '/v1/cloud', r => J(r, { used: 0, quota: 1e12 }));
  await ctx.route(base + '/v1/cloud/have', r => { const ks = (r.request().postDataJSON() || {}).keys || []; J(r, { have: ks }); });
  await ctx.route(base + '/v1/cloud/links', r => { const ks = (r.request().postDataJSON() || {}).keys || [], links = {}; ks.forEach(k => { links[k] = 'https://files.test/' + k + '.wav'; }); J(r, { links }); });
  await ctx.route(base + '/v1/stream', r => { const urls = {}, versions = {}; F.albumFiles.forEach(f => { urls[f] = 'https://files.test/' + (f.startsWith('01') && F.albumV ? 'a-v2' : 'a-v1-' + f.slice(0, 2)) + '.wav'; }); if (F.albumV) versions['01 a.wav'] = F.albumV; J(r, { urls, versions }); });
  const p = await ctx.newPage(), errs = []; p.on('pageerror', e => errs.push(e.message)); const ev = (fn, a) => p.evaluate(fn, a);
  const boot = async () => { await p.goto(base + '/app'); await p.waitForFunction(() => { try { return typeof renderProject === 'function' && typeof st === 'object' && !!HUB && !!st.cloud; } catch (e) { return false; } }, null, { timeout: 30000 }); };
  const recs = () => ev(async () => { const d = await SPDB.open(); return new Promise(res => { const out = {}, q = d.transaction('offline').objectStore('offline').openCursor(); q.onsuccess = () => { const c = q.result; if (!c) return res(out); out[c.key.replace(/^ua\|/, '')] = { size: c.value.size, vid: c.value.vid, tid: c.value.tid }; c.continue(); }; }); });
  const until = async (f, ms = 15000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await f()) return true; await sleep(250); } return false; };
  const sz = s => 44 + 8000 * 2 * s;
  await boot(); await sleep(800);
  /* save the project (t1..t3) and an album (two songs) offline */
  await ev(() => { st.tab = 'library'; st.proj = 'p1'; render(); }); await sleep(500);
  await ev(() => offSave(offColGroup(colOf('p1')))); let R = await recs();
  ok('saved: 3 project songs, keyed by song', ['t1', 't2', 't3'].every(k => R[k] && R[k].size === sz(3) && R[k].tid === k), R);
  await ev(() => offSave(offAlbumGroup({ release: 'r1', title: 'Alb', files: ['01 a.wav', '02 b.wav'] }))); R = await recs();
  ok('saved: 2 album songs with the version they play (original = empty)', R['a:r1:01 a.wav'] && R['a:r1:01 a.wav'].vid === '' && R['a:r1:02 b.wav'], R);
  /* 1. a quiet reload with nothing new: nothing is downloaded again */
  F.hits.length = 0; await boot(); await sleep(2500); ok('reload with no change: nothing downloaded again', F.hits.length === 0, F.hits);
  /* 2. t2 gets a new version, t3 leaves the project, the album song 01 is replaced on the artists site */
  F.ver.t2 = 'vnew2'; F.tracks = ['t1', 't2']; F.albumV = 'vnewA';
  F.failNew = true; F.hits.length = 0; await boot(); await sleep(3000); R = await recs();
  ok('download fails: the old copy of t2 stays (never a gap)', R.t2 && R.t2.size === sz(3) && !R.vnew2, R);
  ok('download fails: the old album song stays', R['a:r1:01 a.wav'] && R['a:r1:01 a.wav'].size === sz(3) && R['a:r1:01 a.wav'].vid === '', R);
  ok('the song removed from the project loses its offline copy', !R.t3, R);
  ok('the key stays a check while the swap is waiting', await ev(() => { st.proj = 'p1'; render(); return offState(offColGroup(colOf('p1'))); }) === 'saved');
  F.failNew = false; F.hits.length = 0; await boot(); await sleep(500);
  ok('retry on the next load: new version stored, the old record gone', await until(async () => { const r = await recs(); return r.vnew2 && !r.t2; }), await recs());
  R = await recs(); ok('the new t2 blob is the 5 s version', R.vnew2 && R.vnew2.size === sz(5) && R.vnew2.tid === 't2' && R.vnew2.vid === 'vnew2', R);
  ok('the album song was replaced in place by its new version (same key, new blob and version id)', await until(async () => { const r = (await recs())['a:r1:01 a.wav']; return r && r.size === sz(5) && r.vid === 'vnewA'; }), (await recs())['a:r1:01 a.wav']);
  R = await recs(); ok('the other songs are untouched (t1, album 02)', R.t1.size === sz(3) && R['a:r1:02 b.wav'].size === sz(3) && Object.keys(R).length === 4, Object.keys(R));
  ok('a quiet line says the songs were updated', /^Updated 2 offline songs to their new versions\.$/.test(await ev(() => sessionStorage.getItem('upd'))), await ev(() => sessionStorage.getItem('upd')));
  /* 3. the listener picked an older album version: that one is kept (the link plays it) */
  F.albumV = 'vold1'; await boot(); await until(async () => ((await recs())['a:r1:01 a.wav'] || {}).vid === 'vold1'); R = await recs();
  ok('a chosen older version is the one kept', R['a:r1:01 a.wav'].vid === 'vold1', R);
  /* 4. playing a swapped song uses the new stored copy */
  await boot(); await ev(() => { st.tab = 'library'; st.proj = 'p1'; render(); }); await sleep(400); await ev(() => playCol(colOf('p1'), 1)); await sleep(1200);
  const pl = await ev(() => ({ src: A.src, err: A.error && A.error.code, n: Q.list[Q.i] && Q.list[Q.i].n, d: A.duration }));
  ok('the swapped song plays from the new stored copy', /^blob:/.test(pl.src) && !pl.err && Math.abs(pl.d - 5) < 0.3, pl);
  ok('no page errors', errs.length === 0, errs);
  await browser.close(); await mf.dispose(); console.log(fails ? fails + ' FAILED' : 'ALL PASSED'); process.exit(fails ? 1 : 0);
})();
