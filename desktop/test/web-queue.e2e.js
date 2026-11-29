/* Phone web app: the playing queue follows the project's tracklist (reorder, add, remove, move to another disc, Undesignated, Instrumentals, Play with the album off,
   a change synced from another device), keeps the song playing and the songs added by hand, and stays shuffled over the new set.
   Run: xvfb-run -a node desktop/test/web-queue.e2e.js   (needs backend/token-server/node_modules; SHOTS=<folder> for screenshots) */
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
  const L = x => ev(() => Q.list.map(i => i.n).join(','));
  await ev(() => { const T = ['A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'Loose'].map((n, i) => ({ id: 't' + (i + 1), title: n, ext: 'wav' }));
    st.cloud = { tracks: T, cols: [{ id: 'p1', name: 'Plan', artists: ['x'], tracks: ['t1', 't2', 't3', 't4', 't5', 't6'], covers: [], h1: 220, h2: 280, inCloud: true }] };
    st.have = {}; st.plinks = {}; st.plinkAt = {}; T.forEach(t => { st.have[tkey(t)] = true; st.plinks[tkey(t)] = 'about:blank#' + t.id; st.plinkAt[tkey(t)] = Date.now(); });
    st.haveAt = Date.now() + 6e5; ED.web = false; edFlush = () => {}; /* edits stay local: no server round trip */ st.tab = 'library'; st.proj = 'p1'; render(); });
  await sleep(400);
  const start = async i => { await ev(() => { Q = { list: [], i: -1, rel: null, t: null }; }); await ev(i => playCol(colOf('p1'), i), i); await sleep(500); };
  const cur = () => ev(() => Q.list[Q.i] && Q.list[Q.i].n);
  const reset = () => ev(() => { const c = colOf('p1'); c.tracks = ['t1', 't2', 't3', 't4', 't5', 't6']; c.cuts = []; c.inst = []; delete c.discs; delete c.discOf; });
  await start(1); ok('a project play queues its tracklist', await L() === 'A1,A2,A3,A4,A5,A6', await L());
  await ev(() => edOp({ op: 'reorder', colId: 'p1', order: ['t6', 't4', 't2', 't1', 't3', 't5'] })); await sleep(300);
  ok('reorder: queue follows, A2 keeps playing', await L() === 'A6,A4,A2,A1,A3,A5' && await cur() === 'A2', [await L(), await cur()]);
  await ev(() => playAt(Q.i + 1)); ok('Next follows the new order (A1)', await cur() === 'A1', await cur());
  await ev(() => edOp({ op: 'removeTrack', colId: 'p1', trackId: 't6' })); await sleep(300);
  ok('remove: gone from the queue, A1 plays on', await L() === 'A4,A2,A1,A3,A5' && await cur() === 'A1', [await L(), await cur()]);
  await reset(); await start(2);
  await ev(() => edOp({ op: 'removeTrack', colId: 'p1', trackId: 't3' })); await sleep(300);
  ok('the playing song removed: it keeps playing, the next is the song that took its place', await cur() === 'A3' && await L() === 'A1,A2,A3,A4,A5,A6'.replace(',A3', ',A3').replace('A1,A2,A3,A4', 'A1,A2,A3,A4') && await ev(() => Q.list[Q.i + 1].n) === 'A4', [await L(), await cur()]);
  await reset(); await start(1);
  await ev(() => { const c = colOf('p1'); c.tracks.push('t7'); edOp({ op: 'reorder', colId: 'p1', order: c.tracks }); }); await sleep(300);
  ok('add: a new song joins the queue', await L() === 'A1,A2,A3,A4,A5,A6,Loose', await L());
  await reset(); await start(1);
  await ev(() => edOp({ op: 'moveToCuts', colId: 'p1', trackId: 't4' })); await sleep(300); ok('moved to Undesignated: out of the queue', await L() === 'A1,A2,A3,A5,A6', await L());
  await ev(() => edOp({ op: 'moveToInst', colId: 'p1', trackId: 't5' })); await sleep(300); ok('moved to Instrumentals: out of the queue', await L() === 'A1,A2,A3,A6', await L());
  await reset(); await ev(() => { const c = colOf('p1'); c.discs = [{ id: 'd1', name: 'One' }, { id: 'd2', name: 'Two' }]; c.discOf = { t1: 'd1', t2: 'd1', t3: 'd1', t4: 'd1', t5: 'd2', t6: 'd2' }; }); await start(1);
  await ev(() => edOp({ op: 'moveTrackDisc', colId: 'p1', trackId: 't1', discId: 'd2' })); await sleep(300);
  ok('moved to another disc: queue follows the disc order', await L() === 'A2,A3,A4,A1,A5,A6' && await cur() === 'A2', [await L(), await cur()]);
  await ev(() => edOp({ op: 'setDiscPlay', colId: 'p1', discId: 'd2', on: false })); await sleep(300);
  ok('Play with the album off for a disc: its songs leave the queue', await L() === 'A2,A3,A4', await L());
  await ev(() => edOp({ op: 'setDiscPlay', colId: 'p1', discId: 'd2', on: true })); await sleep(300); ok('and back on: they return', await L() === 'A2,A3,A4,A1,A5,A6', await L());
  await reset(); await start(1);
  await ev(() => { Q.list.splice(Q.i + 1, 0, { n: 'Loose', k: 't7', id: 't7', url: 'about:blank#t7', hand: 1 }); });
  await ev(() => edOp({ op: 'reorder', colId: 'p1', order: ['t6', 't2', 't1'] })); await sleep(300);
  ok('songs added by hand stay next', await L() === 'A6,A2,Loose,A1,A3,A4,A5', await L());
  await reset(); await start(2); await ev(() => pbShuffle(true)); const sh = await ev(() => Q.list.map(i => i.n));
  await ev(() => edOp({ op: 'removeTrack', colId: 'p1', trackId: 't6' })); await sleep(300);
  const s2 = await ev(() => ({ l: Q.list.map(i => i.n), cur: Q.list[Q.i].n, shuf: Q.shuf }));
  ok('shuffle stays on, over the new set only, A3 playing', s2.shuf && s2.cur === 'A3' && s2.l.slice().sort().join() === 'A1,A2,A3,A4,A5' && JSON.stringify(sh.filter(x => s2.l.includes(x))) === JSON.stringify(s2.l), [sh, s2]);
  await ev(() => pbShuffle(false)); ok('shuffle off: the project order, new set', await L() === 'A1,A2,A3,A4,A5', await L());
  /* a change synced from another device: the cloud library stamp moves, the phone reads the list again */
  await reset(); await start(1); await ev(() => { ED.q = []; edKeep(); });
  await ev(() => { st.cinfo = { libraryAt: 1 }; const lib = JSON.parse(JSON.stringify(st.cloud)); lib.cols[0].tracks = ['t5', 't2', 't1']; const real = api; api = async (path, body) => path === '/v1/cloud' ? { libraryAt: 2 } : path === '/v1/cloud/library' ? lib : real(path, body); });
  await ev(() => qPoll()); await sleep(500);
  ok('a synced change to the playing project updates the queue', await L() === 'A5,A2,A1' && await cur() === 'A2', [await L(), await cur()]);
  ok('no page errors', errs.length === 0, errs);
  await browser.close(); await mf.dispose(); console.log(fails ? 'FAILED ' + fails : 'ALL PASS'); process.exit(fails ? 1 : 0);
})();
