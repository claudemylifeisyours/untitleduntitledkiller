/* Web and phone app: the release date and song titles an admin sets (migration 044) show on the album page: under the title
   ("JAŸ-Z · 3 songs · Released Sep 11, 2001", or "Releases …" for a date still to come), in the song rows (the admin's title, not the file name),
   and in the player's queue. An owned copy and a Store album you don't own. Wide (1600 px) and phone, light and dark.
   Run: xvfb-run -a node desktop/test/web-reldate.e2e.js   (needs backend/token-server/node_modules; SHOTS=<folder> for screenshots) */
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
  const base = String(await mf.ready).replace(/\/$/, ''), db = await mf.getD1Database('DB'), R2 = await mf.getR2Bucket('FILES');
  for (const s of fs.readFileSync(WT + '/backend/token-server/schema.sql', 'utf8').replace(/--.*$/gm, '').split(';').map(s => s.trim()).filter(Boolean)) await db.prepare(s).run();
  const api = async (p, body, who = 'a1:admin@example.com') => { const r = await fetch(base + p, { method: body ? 'POST' : 'GET', headers: { authorization: 'Bearer dev:' + who, 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }); return { s: r.status, j: await r.json().catch(() => null) }; };
  // the admin's save (the same call the admin panel's Save release makes)
  const files = ['01 The Ruler’s Back.wav', '02 Takeover.wav', '03 izzo_final_v3.wav'];
  for (const f of files) await R2.put('releases/blueprint/' + f, 'RIFF0000WAVEfmt ', { httpMetadata: { contentType: 'audio/wav' } });
  const sv = await api('/v1/admin/release', { id: 'blueprint', title: 'The Blueprint', artist: 'JAŸ-Z', free: true, listed: true, files, released: '2001-09-11', titles: { '03 izzo_final_v3.wav': 'Izzo (H.O.V.A.)', '02 Takeover.wav': 'Takeover' } });
  ok('admin saves the date and titles', sv.s === 200, sv);
  ok('admin saves a future album', (await api('/v1/admin/release', { id: 'next-one', title: 'Next One', artist: 'JAŸ-Z', free: true, listed: true, files: ['01 first idea.wav', '02 Song Two.wav'], released: '2027-04-30', titles: { '01 first idea.wav': 'First Light' } })).s === 200);
  const cl = await api('/v1/claim', { release: 'blueprint' }, 'ua:alice@example.com'); await api('/v1/tokens/' + cl.j.token + '/redeem', {}, 'ua:alice@example.com');
  ok('the fan owns an opened copy', cl.s === 200);

  const browser = await chromium.launch();
  const fb = 'window.firebase = { initializeApp(){}, auth: Object.assign(() => window.__auth, { GoogleAuthProvider: function(){ this.setCustomParameters = () => {}; } }) };\n'
    + 'window.__auth = { currentUser: { uid: "ua", displayName: "alice", email: "alice@example.com", photoURL: "", getIdToken: async () => "dev:ua:alice@example.com" }, getRedirectResult: () => Promise.resolve(), onAuthStateChanged(f) { setTimeout(() => f(this.currentUser), 0); }, signOut: () => Promise.resolve() };';
  const errs = [];
  const open = async (scheme, wide) => { const ctx = await browser.newContext(wide ? { viewport: { width: 1600, height: 1000 }, deviceScaleFactor: 1, colorScheme: scheme } : { ...devices['iPhone 13'], deviceScaleFactor: 1, colorScheme: scheme });
    await ctx.addInitScript(() => { try { localStorage.setItem('compass.walk', '1'); localStorage.setItem('compass.askedName.ua', '1'); } catch (e) { } });
    await ctx.route('https://www.gstatic.com/**', r => r.fulfill({ contentType: 'application/javascript', body: r.request().url().includes('app-compat') ? fb : '' }));
    const p = await ctx.newPage(); p.on('pageerror', e => errs.push(e.message)); await p.goto(base + '/app');
    await p.waitForFunction(() => { try { return typeof renderAlbum === 'function' && typeof st === 'object' && typeof loadMine === 'function'; } catch (e) { return false; } }, null, { timeout: 30000 }); await sleep(1200);
    await p.evaluate(async () => { await loadMine(); await loadStore(); }); return p; };
  const look = p => p.evaluate(() => ({ sub: (document.querySelector('.alb .alb-sub') || {}).textContent || '', by: (document.querySelector('.alb h2 + p') || {}).textContent || '', songs: [...document.querySelectorAll('.alb .songs li b')].map(b => b.textContent) }));
  for (const wide of [true, false]) for (const scheme of ['light', 'dark']) {
    const tag = (wide ? 'wide' : 'phone') + ' ' + scheme; console.log(tag);
    const p = await open(scheme, wide), ev = (fn, a) => p.evaluate(fn, a);
    await ev(() => { st.tab = 'library'; st.open = 'blueprint'; render(); }); await sleep(400);
    let L = await look(p);
    ok(tag + ': owned album: "JAŸ-Z · 3 songs · Released Sep 11, 2001"', L.by.replace(/ · #1$/, '') === 'JAŸ-Z · 3 songs · Released Sep 11, 2001', L);
    ok(tag + ': owned album: the admin\'s titles, the file name where none is set', JSON.stringify(L.songs) === JSON.stringify(['The Ruler’s Back', 'Takeover', 'Izzo (H.O.V.A.)']), L.songs);
    const fit = await ev(() => { const e = document.querySelector('.alb .alb-rel'), r = e.getBoundingClientRect(); return r.width > 0 && r.right <= innerWidth && getComputedStyle(e).whiteSpace === 'nowrap'; });
    ok(tag + ': the date stays on one line, on screen', fit);
    if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await p.screenshot({ path: path.join(SHOTS, 'web-reldate-owned-' + tag.replace(' ', '-') + '.png') }); }
    if (!wide && scheme === 'light') { // the player's queue and the offline list use the same titles
      const q = await ev(async () => { const t = st.mine.find(x => x.release === 'blueprint'); await albumQ(t); return { q: Q.list.map(x => x.n), off: offAlbumGroup(t).items.map(x => x.title), disc: discFor('dig:blueprint').songs }; });
      ok('queue: the admin\'s titles', JSON.stringify(q.q) === JSON.stringify(['The Ruler’s Back', 'Takeover', 'Izzo (H.O.V.A.)']), q);
      ok('offline list and CD Player disc: the same titles', JSON.stringify(q.off) === JSON.stringify(q.q) && JSON.stringify(q.disc) === JSON.stringify(q.q), q); }
    await ev(() => { st.tab = 'store'; st.open = 'next-one'; render(); }); await sleep(400);
    L = await look(p);
    ok(tag + ': Store album: "Releases Apr 30, 2027" for a date still to come', L.by === 'JAŸ-Z · 2 songs · Releases Apr 30, 2027', L);
    ok(tag + ': Store album: the admin\'s title', JSON.stringify(L.songs) === JSON.stringify(['First Light', 'Song Two']), L.songs);
    if (SHOTS) await p.screenshot({ path: path.join(SHOTS, 'web-reldate-store-' + tag.replace(' ', '-') + '.png') });
    await p.context().close();
  }
  // the admin clears the date: the line goes back to artist and songs
  await api('/v1/admin/release', { id: 'next-one', title: 'Next One', artist: 'JAŸ-Z', free: true, listed: true, released: '', titles: {} });
  { const p = await open('dark', true); await p.evaluate(() => { st.tab = 'store'; st.open = 'next-one'; render(); }); await sleep(300); const L = await look(p);
    ok('cleared: no date, file names again', L.by === 'JAŸ-Z · 2 songs' && JSON.stringify(L.songs) === JSON.stringify(['first idea', 'Song Two']), L); await p.context().close(); }
  // the admin panel: Releases › The Blueprint › Details (Release date) and Songs (Title shown), saved with Save release
  { const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 1, colorScheme: 'dark' }), w = await ctx.newPage(); w.on('pageerror', e => errs.push('admin: ' + e.message));
    const wait = async (f, ms = 15000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await w.evaluate(f).catch(() => false)) return true; await sleep(150); } return false; };
    await w.goto(base + '/admin'); await w.fill('#dev-uid', 'a1'); await w.fill('#dev-email', 'admin@example.com'); await w.click('#go');
    await wait(() => !!document.querySelector('a[data-r="releases"]')); await w.evaluate(() => { location.hash = '#/releases/blueprint'; });
    ok('admin: Details shows the release date', await wait(() => document.querySelector('#f-released').value === '2001-09-11' && !document.querySelector('#edit').hidden), await w.evaluate(() => document.querySelector('#f-released').value));
    ok('admin: the date reads back under the field', await w.evaluate(() => document.querySelector('#f-relmsg').textContent === 'Released Sep 11, 2001'));
    const rows = await w.evaluate(() => [...document.querySelectorAll('#files input[data-title]')].map(i => [i.dataset.title, i.value, i.placeholder]));
    ok('admin: Songs has a title for each song (empty: the file name shows as the hint)', JSON.stringify(rows) === JSON.stringify([['01 The Ruler’s Back.wav', '', 'The Ruler’s Back'], ['02 Takeover.wav', 'Takeover', 'Takeover'], ['03 izzo_final_v3.wav', 'Izzo (H.O.V.A.)', 'izzo_final_v3']]), rows);
    ok('admin: the Details summary has the date', /Released Sep 11, 2001/.test(await w.evaluate(() => document.querySelector('#sec-r-details').innerText)));
    if (SHOTS) for (const t of ['dark', 'light']) { await w.evaluate(t => { document.documentElement.dataset.theme = t; document.querySelectorAll('#edit details, #edit .sec').forEach(d => { if ('open' in d) d.open = true; }); }, t); await sleep(250);
      await (await w.$('#sec-r-details')).screenshot({ path: path.join(SHOTS, 'admin-details-' + t + '.png') }); await (await w.$('#sec-r-songs')).screenshot({ path: path.join(SHOTS, 'admin-songs-' + t + '.png') }); }
    await w.evaluate(() => { document.documentElement.dataset.theme = 'dark'; document.querySelectorAll('#edit details.sec').forEach(d => { d.open = true; }); });
    await w.fill('#f-released', '2001-09-12'); await w.fill('#files input[data-title="02 Takeover.wav"]', 'Takeover (Remastered)'); await w.fill('#files input[data-title="03 izzo_final_v3.wav"]', '');
    ok('admin: the hint follows the date as you type', await w.evaluate(() => document.querySelector('#f-relmsg').textContent === 'Released Sep 12, 2001'));
    await w.click('#save'); ok('admin: Save release', await wait(() => /Saved/.test(document.querySelector('#emsg').textContent)), await w.evaluate(() => document.querySelector('#emsg').textContent));
    const row = await db.prepare("SELECT released, titles, files FROM releases WHERE id = 'blueprint'").first();
    ok('admin: saved to the release; file names unchanged', row.released === '2001-09-12' && row.titles === JSON.stringify({ '02 Takeover.wav': 'Takeover (Remastered)' }) && row.files === JSON.stringify(files), row);
    ok('admin: the page reloads with the saved values', await wait(() => document.querySelector('#f-released').value === '2001-09-12' && document.querySelector('#files input[data-title="02 Takeover.wav"]').value === 'Takeover (Remastered)'));
    await ctx.close(); }
  ok('no page errors', !errs.length, errs);
  await browser.close(); await mf.dispose(); console.log(`\n${fails ? fails + ' failed' : 'all passed'}`); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
