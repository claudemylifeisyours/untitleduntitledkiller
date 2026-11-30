/* Web and phone app: drag a project onto a project (new folder), onto a folder (adds it), back out; mouse drag and touch long-press; synced as edits.
   Run: xvfb-run -a node desktop/test/web-folders.e2e.js   (needs backend/token-server/node_modules; SHOTS=<folder> for screenshots) */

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
  const seed = () => { const cols = [{ id: 'p1', name: 'Alpha', artists: ['A'], tracks: ['t1'], covers: [], h1: 10, h2: 80 }, { id: 'p2', name: 'Beta', artists: ['A'], tracks: ['t2'], covers: [], h1: 120, h2: 200 }, { id: 'p3', name: 'Gamma', artists: ['A'], tracks: ['t3'], covers: [], h1: 260, h2: 320 }];
    st.cloud = st.cloud || {}; st.cloud.tracks = [{ id: 't1', title: 'one' }, { id: 't2', title: 'two' }, { id: 't3', title: 'three' }]; st.cloud.cols = cols; st.have = { t1: true, t2: true, t3: true }; st.haveAt = Date.now() + 6e5; st.tab = 'library'; st.chip = 'projects'; st.proj = null; st.folder = null; st.sort = 'name'; render(); };
  const open = async (opts, scheme) => { const ctx = await browser.newContext({ ...opts, colorScheme: scheme });
    await ctx.addInitScript(() => { try { localStorage.setItem('compass.walk', '1'); localStorage.setItem('compass.askedName.ua', '1'); } catch (e) { } });
    await ctx.route('https://www.gstatic.com/**', r => r.fulfill({ contentType: 'application/javascript', body: r.request().url().includes('app-compat') ? fb : '' }));
    const p = await ctx.newPage(); p.on('pageerror', e => errs.push(e.message)); await p.goto(base + '/app');
    await p.waitForFunction(() => { try { return typeof renderProject === 'function' && typeof st === 'object' && !!HUB; } catch (e) { return false; } }, null, { timeout: 30000 });
    await p.evaluate(seed); await p.evaluate(async () => { await edCall('PUT', '/v1/cloud/library', { app: 'Compass', v: 2, by: 'desktop', at: Date.now(), cols: JSON.parse(JSON.stringify(st.cloud.cols)), tracks: st.cloud.tracks }); ED.web = false; }); await sleep(1500); await p.evaluate(seed); await sleep(500); return { ctx, p }; };
  const errs = [];
  const cardOf = (p, id) => p.locator('[data-fdrag="' + id + '"]');
  const state = p => p.evaluate(() => st.cloud.cols.map(c => ({ id: c.id, n: c.name, t: c.type || '', k: c.kids || null, par: c.parent || null })));
  const synced = async p => { await p.waitForFunction(() => !ED.q.length, null, { timeout: 15000 }).catch(() => { }); return p.evaluate(async () => { const L = await api('/v1/cloud/library').catch(() => null), E = await api('/v1/cloud/edits').catch(() => null); return { q: ED.q.length, lib: L && (L.cols || (L.lib && L.lib.cols)) || null, ops: E && E.ops ? E.ops.map(o => o.op) : [] }; }); };
  const touch = async (ctx, p, type, pts) => { const s = await ctx.newCDPSession(p); await s.send('Input.dispatchTouchEvent', { type, touchPoints: pts }); await s.detach(); };
  const centre = async (p, id) => { const b = await cardOf(p, id).locator('.art').first().boundingBox(); return { x: Math.round(b.x + b.width / 2), y: Math.round(b.y + b.height / 2) }; };
  const longDrag = async (ctx, p, from, to) => { const s = await ctx.newCDPSession(p); const d = (type, x, y) => s.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
    await d('touchStart', from.x, from.y); await sleep(700); for (let i = 1; i <= 8; i++) { await d('touchMove', from.x + (to.x - from.x) * i / 8, from.y + (to.y - from.y) * i / 8); await sleep(40); }
    const mid = await p.evaluate(() => ({ drag: FD.drag, over: !!document.querySelector('.card.over, .row.over, .back.over, .fout.over'), ghost: !!document.querySelector('.fgh') }));
    return { s, d, mid, end: async () => { await d('touchEnd', to.x, to.y); await s.detach(); } }; };

  for (const scheme of ['light', 'dark']) {
    /* ---- phone: touch long-press ---- */
    let { ctx, p } = await open({ ...devices['iPhone 13'] }, scheme);
    ok(scheme + ' phone: cards are draggable', (await p.locator('[data-fdrag]').count()) === 3, await p.evaluate(() => ({ n: document.querySelectorAll('.card').length, cols: (st.cloud.cols || []).length, h: V.innerHTML.slice(0, 300) })));
    /* a quick swipe does not pick the card up */
    { const a = await centre(p, 'p1'); const s = await ctx.newCDPSession(p); await s.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: a.x, y: a.y }] }); await s.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: a.x, y: a.y + 40 }] }); await sleep(600);
      ok(scheme + ' phone: moving before the hold does not start a drag', await p.evaluate(() => !FD.drag && !document.querySelector('.fgh'))); await s.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await s.detach(); }
    let a = await centre(p, 'p1'), b = await centre(p, 'p2');
    let g = await longDrag(ctx, p, a, b);
    ok(scheme + ' phone: long-press lifts the card, shows a ghost and lights the target', g.mid.drag === 'p1' && g.mid.ghost && g.mid.over, g.mid);
    if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await p.screenshot({ path: path.join(SHOTS, 'drag-phone-' + scheme + '.png') }); }
    await g.end(); await sleep(400);
    let S = await state(p), F = S.find(c => c.t === 'folder');
    ok(scheme + ' phone: dropping a project on a project makes a folder named "New folder" holding both', F && F.n === 'New folder' && F.k.length === 2 && F.k.includes('p1') && F.k.includes('p2') && S.find(c => c.id === 'p1').par === F.id, S);
    ok(scheme + ' phone: the Library shows the folder and the loose project only', await p.evaluate(() => document.querySelectorAll('.grid .card').length) === 2);
    if (SHOTS) await p.screenshot({ path: path.join(SHOTS, 'folder-phone-' + scheme + '.png') });
    /* onto the folder */
    a = await centre(p, 'p3'); b = await centre(p, F.id); g = await longDrag(ctx, p, a, b); await g.end(); await sleep(400); S = await state(p);
    ok(scheme + ' phone: dropping a project on a folder adds it', S.find(c => c.id === F.id).k.length === 3 && S.find(c => c.id === 'p3').par === F.id, S);
    /* open the folder, drag one out via the back button */
    await p.evaluate(id => { st.folder = id; render(); }, F.id); await sleep(300);
    await cardOf(p, 'p3').scrollIntoViewIfNeeded(); a = await centre(p, 'p3'); const back = { x: 195, y: 40, width: 0, height: 0 }; g = await longDrag(ctx, p, a, { x: 195, y: 40 });
    ok(scheme + ' phone: in a folder the way out lights up', g.mid.over && await p.evaluate(() => !!document.querySelector('.fout.over')), g.mid); if (SHOTS) await p.screenshot({ path: path.join(SHOTS, 'out-phone-' + scheme + '.png') });
    await g.end(); await sleep(400); S = await state(p);
    ok(scheme + ' phone: dragging out removes it from the folder', !S.find(c => c.id === 'p3').par && !S.find(c => c.id === F.id).k.includes('p3'), S);
    const Y = await synced(p);
    ok(scheme + ' phone: edits reached the server (queue empty, newFolder + moveIntoFolder + moveOutOfFolder)', Y.q === 0 && ['newFolder', 'moveIntoFolder', 'moveOutOfFolder'].every(o => Y.ops.includes(o)) || (Y.q === 0 && Y.lib && Y.lib.some(c => c.type === 'folder' && (c.kids || []).length === 2)), Y);
    await ctx.close();
    /* ---- wide screen: mouse drag ---- */
    ({ ctx, p } = await open({ viewport: { width: 1280, height: 800 } }, scheme));
    await cardOf(p, 'p1').dragTo(cardOf(p, 'p2')); await sleep(400); S = await state(p); F = S.find(c => c.t === 'folder');
    ok(scheme + ' wide: mouse drag of a project onto a project makes a folder with both', F && F.k.length === 2 && F.n === 'New folder', S);
    await cardOf(p, 'p3').dragTo(cardOf(p, F.id)); await sleep(400); S = await state(p);
    ok(scheme + ' wide: mouse drag onto the folder adds it', S.find(c => c.id === F.id).k.length === 3, S);
    await p.evaluate(id => { st.folder = id; render(); }, F.id); await sleep(300);
    await cardOf(p, 'p3').dragTo(p.locator('.back[data-up]'), { force: true }); await sleep(400); S = await state(p);
    ok(scheme + ' wide: mouse drag onto the back button takes it out', !S.find(c => c.id === 'p3').par, S);
    if (SHOTS) await p.screenshot({ path: path.join(SHOTS, 'wide-' + scheme + '.png') });
    await ctx.close();
  }
  ok('no page errors', !errs.length, errs);
  await browser.close(); await mf.dispose(); console.log(fails ? fails + ' failed' : 'all passed'); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
