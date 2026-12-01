// Replace a song on the Music Store for Artists page, in a real browser against the real worker (Miniflare): the formal line for paid and free releases, the versions list,
// light and dark screenshots. Run: node test/artists-versions.e2e.cjs   Env: SHOTS (folder for screenshots), PLAYWRIGHT
const path = require('path'), fs = require('fs');
const { chromium } = require(process.env.PLAYWRIGHT || 'playwright');
const { Miniflare } = require('miniflare'); const B = path.join(__dirname, '..'), sleep = ms => new Promise(r => setTimeout(r, ms));
let fails = 0; const ok = (c, w, i) => { console.log((c ? '  ok  ' : '  FAIL ') + w + (!c && i !== undefined ? '  ' + JSON.stringify(i).slice(0, 300) : '')); if (!c) fails++; };
const wav = (n, v) => { const h = Buffer.alloc(44); h.write('RIFF', 0); h.writeUInt32LE(36 + n, 4); h.write('WAVEfmt ', 8); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22); h.writeUInt32LE(8000, 24); h.writeUInt32LE(8000, 28); h.writeUInt16LE(1, 32); h.writeUInt16LE(8, 34); h.write('data', 36); h.writeUInt32LE(n, 40); return Buffer.concat([h, Buffer.alloc(n, v)]); };
(async () => {
  const { privateKey } = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
  const mf = new Miniflare({ modules: true, modulesRoot: path.join(B, '../..'), modulesRules: [{ type: 'ESModule', include: ['**/*.js'] }], scriptPath: path.join(B, 'src/index.js'), compatibilityDate: '2024-11-01', d1Databases: ['DB'], r2Buckets: ['FILES'],
    bindings: { TOKEN_KEY: JSON.stringify(await crypto.subtle.exportKey('jwk', privateKey)), DEV_AUTH: '1', FIREBASE_PROJECT: 'compass-b7b11', ADMIN_EMAILS: 'admin@example.com' } });
  const db = await mf.getD1Database('DB'); for (const st of fs.readFileSync(path.join(B, 'schema.sql'), 'utf8').replace(/--.*$/gm, '').split(';').map(s => s.trim()).filter(Boolean)) await db.prepare(st).run();
  const R2 = await mf.getR2Bucket('FILES'), url = (await mf.ready).origin;
  for (const [id, free, price] of [['free-one', 1, 0], ['paid-one', 0, 700]]) { await db.prepare("INSERT INTO releases (id, title, artist, free, price, files, listed, created, updated, owner_uid) VALUES (?, ?, 'Pat', ?, ?, ?, 1, 1000, 1000, 'ar1234567')").bind(id, id === 'free-one' ? 'Free One' : 'Paid One', free, price, JSON.stringify(['01 Opening.wav', '02 Closer.wav'])).run(); await R2.put(`releases/${id}/01 Opening.wav`, new Uint8Array(wav(3000, 1))); await R2.put(`releases/${id}/02 Closer.wav`, new Uint8Array(wav(3000, 2))); }
  const br = await chromium.launch({ args: ['--no-sandbox'] }), ctx = await br.newContext({ viewport: { width: 1100, height: 900 }, colorScheme: 'dark' }), w = await ctx.newPage(), errs = []; w.on('pageerror', e => errs.push(String(e)));
  const shots = process.env.SHOTS, shot = async name => { if (!shots) return; for (const t of ['dark', 'light']) { await w.evaluate(t => { document.documentElement.dataset.theme = t; }, t); await sleep(250); await w.screenshot({ path: path.join(shots, name + '-' + t + '.png') }); } await w.evaluate(() => { document.documentElement.dataset.theme = 'dark'; }); };
  const wait = async (f, ms = 20000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await w.evaluate(f).catch(() => false)) return true; await sleep(150); } return false; };
  const click = async sel => { await w.locator(sel).first().click(); await sleep(300); }, txt = () => w.evaluate(() => document.body.innerText);
  try {
    await w.goto(url + '/artists'); await w.fill('#dev-uid', 'ar1234567'); await w.fill('#dev-email', 'pat@example.com'); await click('#go');
    await wait(() => !!document.querySelector('[data-a="open"][data-id="paid-one"]')); await click('[data-a="open"][data-id="paid-one"]'); ok(await wait(() => !!document.querySelector('[data-a="rep"]')), 'every song has a Replace button');
    await click('[data-a="rep"][data-id="0"]'); ok(/Paid release: everyone who bought a copy keeps every version/.test(await txt()) && !(await w.$('#rep-keep')), 'paid: the formal line says buyers keep every version, no choice offered'); await shot('v1-paid-panel');
    await click('[data-a="repgo"]'); ok(/Choose the new file first/.test(await txt()), 'confirming with no file asks for one');
    await w.setInputFiles('#rep-f', { name: 'x.mp3', mimeType: 'audio/mpeg', buffer: Buffer.alloc(50) }); await click('[data-a="repgo"]'); ok(/same kind as the current one/.test(await txt()), 'a different file type is refused');
    await w.fill('#rep-note', 'Louder master'); await w.setInputFiles('#rep-f', { name: 'new master.wav', mimeType: 'audio/wav', buffer: wav(4000, 9) }); await click('[data-a="repgo"]');
    ok(await wait(() => /was replaced/.test(document.body.innerText) && /Versions \(2\)/.test(document.body.innerText)), 'replaced: the song shows Versions (2)', await txt());
    ok((await R2.head('releases/paid-one/01 Opening.wav')).size === 44 + 4000, 'the song file is the new one'); await click('[data-a="vers"][data-id="0"]'); ok(/Louder master/.test(await txt()) && /Original/.test(await txt()), 'the versions list shows both, with dates and notes'); await shot('v2-paid-versions');
    await click('[data-a="home"]'); await click('[data-a="open"][data-id="free-one"]'); await wait(() => !!document.querySelector('[data-a="rep"]')); await click('[data-a="rep"][data-id="1"]');
    ok(/older versions kept: listeners get the new version and can switch back/.test(await txt()), 'free, default: listeners keep older versions'); await click('#rep-keep');
    ok(/older versions not kept: listeners get the new version, and the older ones are removed/.test(await txt()), 'unticking changes the formal line before confirming'); await shot('v3-free-panel');
    await w.setInputFiles('#rep-f', { name: 'c.wav', mimeType: 'audio/wav', buffer: wav(5000, 8) }); await click('[data-a="repgo"]'); ok(await wait(() => /Versions \(2\)/.test(document.body.innerText)), 'free replacement saved');
    const v = (await db.prepare("SELECT n, keep_older FROM song_versions WHERE release = 'free-one' ORDER BY n").all()).results; ok(v.length === 2 && v[1].keep_older === 0, 'the choice is stored per replacement', v);
    { const ap = await ctx.newPage(), aerr = []; ap.on('pageerror', e => aerr.push(String(e))); await ap.addInitScript(() => { try { sessionStorage.setItem('cpDevUser', JSON.stringify({ uid: 'a1', email: 'admin@example.com' })); } catch (e) { } });
      await ap.setViewportSize({ width: 1200, height: 1000 }); await ap.goto(url + '/admin#/releases/paid-one'); const aw = async (f) => { for (let i = 0; i < 100; i++) { if (await ap.evaluate(f).catch(() => false)) return true; await sleep(150); } return false; };
      await ap.evaluate(() => { const d = document.querySelector('#sec-r-vers'); if (d) d.open = true; });
      ok(await aw(() => /Louder master/.test((document.querySelector('#vers') || {}).innerText || '')), 'admin panel: the release lists the song versions', await ap.evaluate(() => (document.querySelector('#vers') || {}).innerText));
      ap.on('dialog', d => d.accept('wrong mix')); await ap.locator('#vers button[data-vact="takedown"]').last().click(); ok(await aw(() => /Taken down: wrong mix/.test(document.querySelector('#vers').innerText)), 'admin panel: take a version down, with a note');
      ok((await db.prepare("SELECT COUNT(*) c FROM song_versions WHERE release = 'paid-one' AND down_at IS NOT NULL").first()).c === 1, 'it is stored as taken down'); await ap.locator('#sec-r-vers').scrollIntoViewIfNeeded();
      if (shots) for (const t of ['dark', 'light']) { await ap.evaluate(t => { document.documentElement.dataset.theme = t; }, t); await sleep(250); await ap.locator('#sec-r-vers').screenshot({ path: path.join(shots, 'v5-admin-' + t + '.png') }); }
      await ap.locator('#vers button[data-vact="restore"]').click(); ok(await aw(() => !/Taken down/.test(document.querySelector('#vers').innerText)), 'admin panel: put it back'); ok(aerr.length === 0, 'no admin page errors', aerr); await ap.close(); }
    await w.setViewportSize({ width: 390, height: 800 }); await sleep(200); ok(await w.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'phone width: no sideways scroll'); await shot('v4-phone');
    ok(errs.length === 0, 'no page errors', errs);
  } catch (e) { ok(false, 'crashed: ' + e.message); } await br.close(); await mf.dispose(); console.log(fails ? fails + ' FAILED' : 'All passed'); process.exit(fails ? 1 : 0);
})();
