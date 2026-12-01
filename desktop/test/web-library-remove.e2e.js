/* Phone web app: hide and remove a digital album (042): the ⋯ menu has Hide and Remove from library, Hidden shows with Unhide, the reason sheet (and Skip), Settings › Removed albums with Restore,
   every event reaches the server with the plays from the cloud library, and the same state is read back on another load. Light and dark screenshots.
   Run: PLAYWRIGHT=/opt/node22/lib/node_modules/playwright xvfb-run -a node desktop/test/web-library-remove.e2e.js   (needs backend/token-server/node_modules; SHOTS=<folder> for screenshots) */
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
  const tm = Date.now() - 3 * 864e5, now = Date.now();
  await db.prepare("INSERT INTO releases (id, title, artist, free, price, files, listed, created, updated, cover) VALUES ('rel-a', 'Harbor Lights', 'The Tidewater', 1, 0, '[\"01 One.wav\",\"02 Two.wav\"]', 1, 1000, 1000, 'cover.png'), ('rel-b', 'Dawn Chorus', 'The Tidewater', 1, 0, '[\"01 Dawn.wav\"]', 1, 1000, 1000, 'cover.png')").run();
  await db.prepare("INSERT INTO tokens (id, release, owner, no, origin, minted, redeemed) VALUES ('tk-a', 'rel-a', 'ua', 1, 'test', ?, ?), ('tk-b', 'rel-b', 'ua', 2, 'test', ?, ?)").bind(tm, tm, tm, tm).run();
  const events = async () => (await db.prepare('SELECT * FROM lib_events ORDER BY id').all()).results, hold = async rel => (await db.prepare('SELECT state FROM lib_state WHERE uid = ? AND release = ?').bind('ua', rel).first() || {}).state || null;
  for (const scheme of ['light', 'dark']) {
    const ctx = await browser.newContext({ ...devices['iPhone 13'], colorScheme: scheme });
    await ctx.addInitScript(() => { try { localStorage.setItem('compass.walk', '1'); localStorage.setItem('compass.askedName.ua', '1'); } catch (e) { } });
    await ctx.route('https://www.gstatic.com/**', r => r.fulfill({ contentType: 'application/javascript', body: r.request().url().includes('app-compat') ? fb : '' }));
    await ctx.route('https://files.test/**', r => { if (blocked) return r.abort(); hits.push(r.request().url()); const u = r.request().url(); return u.endsWith('.png') ? r.fulfill({ contentType: 'image/png', body: PNG }) : r.fulfill({ contentType: 'audio/wav', body: wav() }); });
    const p = await ctx.newPage(), errs = []; p.on('pageerror', e => errs.push(e.message));
    await p.goto(base + '/app'); await p.waitForFunction(() => { try { return typeof renderProject === 'function' && typeof st === 'object' && !!HUB; } catch (e) { return false; } }, null, { timeout: 30000 }); await sleep(1500);
    const ev = (fn, a) => p.evaluate(fn, a), shot = async n => { if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await p.screenshot({ path: path.join(SHOTS, 'page-' + n + '-' + scheme + '.png') }); } };
    const labels = () => ev(() => [...document.querySelectorAll('#sheet .si span')].map(e => e.textContent));
    const albums = () => ev(() => [...document.querySelectorAll('.albsec')].map(s => ({ h: s.querySelector('.albsec-h b').textContent, titles: [...s.querySelectorAll('.card b, .row b')].map(b => b.textContent.trim()) })));
    await ev(() => { st.cloud = { tracks: [{ id: 'x1', title: 'One', plays: 4, listened: 700, firstPlayed: Date.now() - 2 * 864e5, lastPlayed: Date.now() - 864e5 }, { id: 'x2', title: 'Two', plays: 2, listened: 200, firstPlayed: Date.now() - 864e5, lastPlayed: Date.now() - 36e5 }], cols: [{ id: 'c1', name: 'Harbor Lights', mine: true, srvRel: 'rel-a', srvTok: { id: 'tk-a', rel: 'rel-a' }, tracks: ['x1', 'x2'] }] }; st.mine = null; st.tab = 'library'; st.chip = 'albums'; st.proj = null; st.open = null; st.layout = 'grid'; });
    await ev(async () => { await loadMine(); render(); }); await sleep(600);
    let al = await albums(); ok(scheme + ': both albums under Digital albums', al.length === 1 && al[0].h === 'Digital albums' && al[0].titles.length === 2, al); await shot('1-albums');
    await ev(() => moreSheet('dig:rel-a')); await sleep(300); let L = await labels(); ok(scheme + ': the ⋯ menu has Hide and Remove from library', L.includes('Hide') && L.includes('Remove from library…'), L); await shot('2-menu');
    await p.click('#sheet button:has-text("Hide")'); await sleep(900);
    ok(scheme + ': the server knows it is hidden', (await hold('rel-a')) === 'hidden');
    al = await albums(); ok(scheme + ': it leaves Digital albums and sits under Hidden', al.length === 2 && al[0].titles.join() === 'Dawn Chorus' && al[1].h === 'Hidden' && al[1].titles[0] === 'Harbor Lights', al); ok(scheme + ': Hidden has an Unhide key', await ev(() => !!document.querySelector('.albsec [data-unhide="rel-a"]'))); await shot('3-hidden');
    await p.click('[data-unhide="rel-a"]'); await sleep(900); al = await albums(); ok(scheme + ': Unhide puts it back', al.length === 1 && al[0].titles.length === 2 && (await hold('rel-a')) === null, al);
    await ev(() => moreSheet('dig:rel-a')); await sleep(300); await p.click('#sheet button:has-text("Remove from library")'); await sleep(400);
    ok(scheme + ': the reason sheet', await ev(() => /Why are you removing it/.test(document.querySelector('#sheet').innerText) && document.querySelectorAll('#sheet [data-w]').length === 5 && !!document.querySelector('#rmskip'))); await shot('4-reason');
    await p.click('#sheet [data-w="dislike"]'); await p.fill('#rmnote', 'Not for me'); await p.click('#rmgo'); await sleep(1000);
    const e1 = (await events()).filter(e => e.action === 'remove').pop();
    ok(scheme + ': the event has the reason, the note and the plays from the cloud library', e1 && e1.release === 'rel-a' && e1.reason === 'dislike' && e1.note === 'Not for me' && e1.plays === 6 && e1.listen_secs === 900 && e1.songs_played === 2 && e1.songs === 2 && e1.device === 'web' && e1.email === 'alice@example.com', e1);
    al = await albums(); ok(scheme + ': it is gone from the library, and the server keeps the copy', al.length === 1 && al[0].titles.join() === 'Dawn Chorus' && (await hold('rel-a')) === 'removed' && (await db.prepare("SELECT COUNT(*) c FROM tokens WHERE id='tk-a' AND owner='ua'").first()).c === 1, al);
    await ev(() => { st.mine = null; return loadMine().then(render); }); await sleep(500); ok(scheme + ': the next load reads the same state from the server', (await albums())[0].titles.join() === 'Dawn Chorus');
    await ev(() => settingsSheet()); await sleep(300); L = await labels(); ok(scheme + ': Settings lists Removed albums (1)', L.includes('Removed albums (1)'), L); await shot('5-settings');
    await p.click('#sheet button:has-text("Removed albums")'); await sleep(300); ok(scheme + ': the list offers Restore', (await labels()).some(x => /^Restore Harbor Lights/.test(x))); await shot('6-removed');
    await p.click('#sheet button:has-text("Restore Harbor Lights")'); await sleep(900); al = await albums(); ok(scheme + ': Restore brings it back', al[0].titles.length === 2 && (await hold('rel-a')) === null && (await events()).some(e => e.action === 'restore'), al);
    await ev(() => moreSheet('dig:rel-b')); await sleep(300); await p.click('#sheet button:has-text("Remove from library")'); await sleep(300); await p.click('#rmskip'); await sleep(900);
    const e2 = (await events()).filter(e => e.release === 'rel-b' && e.action === 'remove').pop(); ok(scheme + ': Skip removes it with no reason', e2 && e2.reason === null && e2.note === null && (await hold('rel-b')) === 'removed', e2);
    await ev(() => rmRestoreW(st.mine.find(t => t.release === 'rel-b'))); await sleep(800); ok(scheme + ': restored again', (await hold('rel-b')) === null);
    ok(scheme + ': no page errors', !errs.length, errs);
    await ctx.close();
  }
  await browser.close(); await mf.dispose(); console.log(fails ? fails + ' FAILED' : 'All passed'); process.exit(fails ? 1 : 0);
})();
