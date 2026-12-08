/* Web and phone app (bh-albfold): album folders show in Albums (not Projects) with their albums and songs, and an album folder link
   (/app?add=<id>) offers Copy this album folder: a folder of the same name lands in Albums with a copy of each local album.
   Run: xvfb-run -a node desktop/test/web-album-folders.e2e.js   (needs backend/token-server/node_modules; SHOTS=<folder> for screenshots) */
const { chromium, devices } = require(process.env.PLAYWRIGHT || 'playwright'); const fs = require('fs'), path = require('path'), crypto = require('crypto');
const WT = path.join(__dirname, '../..'), SHOTS = process.env.SHOTS || '';
const { Miniflare } = require(path.join(WT, 'backend/token-server/node_modules/miniflare'));
const sleep = ms => new Promise(r => setTimeout(r, ms));
let fails = 0; const ok = (name, v, info) => { console.log((v ? 'PASS ' : 'FAIL ') + name + (!v && info !== undefined ? '  ' + JSON.stringify(info).slice(0, 500) : '')); if (!v) fails++; };

(async () => {
  const { privateKey } = await crypto.webcrypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
  const TOKEN_KEY = JSON.stringify(await crypto.webcrypto.subtle.exportKey('jwk', privateKey));
  const mf = new Miniflare({ modules: true, modulesRoot: path.resolve(WT), modulesRules: [{ type: 'ESModule', include: ['**/*.js'] }], scriptPath: WT + '/backend/token-server/src/index.js', compatibilityDate: '2024-11-01', host: '127.0.0.1', port: 0,
    d1Databases: ['DB'], r2Buckets: ['FILES'], durableObjects: { CHATS: 'ChatRoom', CALLBOX: 'CallBox', HUBS: 'DeviceHub' }, bindings: { TOKEN_KEY, DEV_AUTH: '1', FIREBASE_PROJECT: 'compass-b7b11', ADMIN_EMAILS: 'admin@example.com' } });
  const base = String(await mf.ready).replace(/\/$/, ''), db = await mf.getD1Database('DB'), R2 = await mf.getR2Bucket('FILES');
  for (const s of fs.readFileSync(WT + '/backend/token-server/schema.sql', 'utf8').replace(/--.*$/gm, '').split(';').map(s => s.trim()).filter(Boolean)) await db.prepare(s).run();
  const O = 'uo:owner@example.com', H = as => ({ authorization: 'Bearer dev:' + as });
  /* the owner shares an album folder (one local album, one Store album) */
  for (const [k, d] of [['kA', 'AUD-A'], ['kB', 'AUD-B'], ['art:cv1', 'PNG']]) await fetch(base + '/v1/cloud/file/' + encodeURIComponent(k), { method: 'PUT', headers: { ...H(O), 'content-type': 'audio/wav' }, body: d });
  await R2.put('users/uo/library.json', JSON.stringify({ app: 'Compass', v: 2, cols: [{ id: 'A1', name: 'Beach', type: 'album', mine: true, artists: ['Owner'], tracks: ['ta', 'tb'] }], tracks: [{ id: 'ta', title: 'Wave' }, { id: 'tb', title: 'Sand' }] }));
  const sh = await (await fetch(base + '/v1/shares', { method: 'POST', headers: { ...H(O), 'content-type': 'application/json' }, body: JSON.stringify({ kind: 'folder', ref: 'F1', title: 'Summer', album: true, items: [{ id: 'ta', title: 'Wave', key: 'kA', g: 0 }, { id: 'tb', title: 'Sand', key: 'kB', g: 0 }], folder: { groups: [{ id: 'A1', title: 'Beach', artist: 'Owner', cover: 'art:cv1' }, { id: 'V1', title: 'Bought', artist: 'Star', rel: 'rel42' }] } }) })).json();
  const SID = sh.share.id;

  const browser = await chromium.launch(), errs = [];
  const fb = 'window.firebase = { initializeApp(){}, auth: Object.assign(() => window.__auth, { GoogleAuthProvider: function(){ this.setCustomParameters = () => {}; } }) };\n'
    + 'window.__auth = { currentUser: { uid: "ua", displayName: "alice", email: "alice@example.com", photoURL: "", getIdToken: async () => "dev:ua:alice@example.com" }, getRedirectResult: () => Promise.resolve(), onAuthStateChanged(f) { setTimeout(() => f(this.currentUser), 0); }, signOut: () => Promise.resolve() };';
  const seed = () => { st.cloud = st.cloud || {}; st.cloud.tracks = [{ id: 't1', title: 'one' }, { id: 't2', title: 'two' }, { id: 't3', title: 'three' }];
    st.cloud.cols = [{ id: 'af', name: 'Late night', type: 'folder', mine: true, kids: ['a1', 'a2'] }, { id: 'a1', name: 'Moon', mine: true, parent: 'af', artists: ['Me'], tracks: ['t1', 't2'], covers: [], h1: 40, h2: 200 }, { id: 'a2', name: 'Stars', mine: true, parent: 'af', artists: ['Me'], tracks: ['t3'], covers: [], h1: 260, h2: 320 },
      { id: 'p1', name: 'Draft', artists: ['Me'], tracks: [], covers: [] }];
    st.have = { t1: true, t2: true, t3: true }; st.haveAt = Date.now() + 6e5; st.tab = 'library'; st.chip = 'albums'; st.proj = null; st.folder = null; st.sort = 'name'; render(); };
  const open = async (opts, q) => { const ctx = await browser.newContext({ ...opts });
    await ctx.addInitScript(() => { try { localStorage.setItem('compass.walk', '1'); localStorage.setItem('compass.askedName.ua', '1'); } catch (e) { } });
    await ctx.route('https://www.gstatic.com/**', r => r.fulfill({ contentType: 'application/javascript', body: r.request().url().includes('app-compat') ? fb : '' }));
    const p = await ctx.newPage(); p.on('pageerror', e => errs.push(e.message)); await p.goto(base + '/app' + (q || ''));
    await p.waitForFunction(() => { try { return typeof renderProject === 'function' && typeof st === 'object' && !!HUB; } catch (e) { return false; } }, null, { timeout: 30000 }); return { ctx, p }; };
  const shots = async (p, name) => { if (!SHOTS) return; fs.mkdirSync(SHOTS, { recursive: true }); for (const sk of ['crystal', 'classic']) for (const tone of ['light', 'dark']) { await p.evaluate(([sk, t]) => { document.documentElement.dataset.skin = sk; document.documentElement.dataset.tone = t; }, [sk, tone]); await sleep(300); await p.screenshot({ path: path.join(SHOTS, 'albfold-web-' + name + '-' + sk + '-' + tone + '.png') }); } };

  for (const [label, opts] of [['wide', { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 }], ['phone', { ...devices['iPhone 13'], deviceScaleFactor: 1 }]]) {
    const { ctx, p } = await open(opts); await p.evaluate(seed); await p.evaluate(async () => { await edCall('PUT', '/v1/cloud/library', { app: 'Compass', v: 2, by: 'desktop', at: Date.now(), cols: JSON.parse(JSON.stringify(st.cloud.cols)), tracks: st.cloud.tracks }); ED.web = false; }); await sleep(1500); await p.evaluate(seed); await sleep(500); /* the library is in the cloud too, so a reload keeps it */
    const card = await p.evaluate(() => { const c = document.querySelector('[data-fdrag="af"]') || [...document.querySelectorAll('.card')].find(x => /Late night/.test(x.textContent)); return c ? c.textContent.replace(/\s+/g, ' ').trim() : null; });
    ok(label + ': Albums shows the album folder card with its album count', !!card && /Late night/.test(card) && /2 albums/.test(card), card);
    ok(label + ': the albums inside it are not loose in Albums', await p.evaluate(() => !items().some(x => x.id === 'a1')));
    await p.evaluate(() => { st.chip = 'projects'; render(); }); await sleep(200);
    ok(label + ': Projects does not show it', await p.evaluate(() => !document.body.textContent.includes('Late night')));
    await p.evaluate(() => { st.chip = 'albums'; render(); }); await sleep(200);
    if (label === 'wide') await shots(p, 'albums');
    await p.evaluate(() => { st.folder = 'af'; render(); }); await sleep(400);
    ok(label + ': the folder opens with its albums and says 2 albums · 3 songs', await p.evaluate(() => /Moon/.test(document.body.textContent) && /Stars/.test(document.body.textContent) && /2 albums · 3 songs/.test(document.body.textContent)), await p.evaluate(() => document.querySelector('.fh') && document.querySelector('.fh').textContent));
    if (label === 'phone') await shots(p, 'folder');
    await ctx.close();
  }
  /* the folder link: Copy this album folder */
  { const { ctx, p } = await open({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 }, '?add=' + SID);
    ok('the add sheet offers Copy this album folder, with the Store album noted', await p.waitForFunction(() => /Copy this album folder/.test((document.querySelector('#sheet') || {}).textContent || '') && /from the Music Store stays a Store link/.test(document.querySelector('#sheet').textContent), null, { timeout: 20000 }).then(() => true, () => false));
    await shots(p, 'add');
    await p.evaluate(() => [...document.querySelectorAll('#sheet [data-si]')].find(b => /Copy this album folder/.test(b.textContent)).click());
    ok('the copy lands: a Summer album folder in Albums with Beach in it', await p.waitForFunction(() => { const f = st.cloud && (st.cloud.cols || []).find(c => c.type === 'folder' && c.name === 'Summer'); return f && f.mine && (f.kids || []).length === 1 && st.chip === 'albums'; }, null, { timeout: 20000 }).then(() => true, () => false), await p.evaluate(() => st.cloud && st.cloud.cols));
    await ctx.close(); }
  ok('no page errors', errs.length === 0, errs);
  await browser.close(); await mf.dispose(); console.log(fails ? fails + ' FAILED' : 'all passed'); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
