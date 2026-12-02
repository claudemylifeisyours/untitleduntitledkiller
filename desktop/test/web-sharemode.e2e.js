/* Phone and wide web app: Share as project / Share as live album (bh-sharemode). The owner's Share window offers both modes; a fan's
   followed live album shows in their library with a Live chip, opens read-only with a Live album banner, blocks downloads the owner
   hasn't allowed, and says Not updating once the link is turned off.
   Run: PLAYWRIGHT=/opt/node22/lib/node_modules/playwright xvfb-run -a node desktop/test/web-sharemode.e2e.js   (needs backend/token-server/node_modules; SHOTS=<folder>) */
const { chromium, devices } = require(process.env.PLAYWRIGHT || 'playwright'); const fs = require('fs'), path = require('path'), crypto = require('crypto');
const WT = path.join(__dirname, '../..'), SHOTS = process.env.SHOTS || '';
const { Miniflare } = require(path.join(WT, 'backend/token-server/node_modules/miniflare'));
const sleep = ms => new Promise(r => setTimeout(r, ms));
let fails = 0; const ok = (name, v, info) => { console.log((v ? 'PASS ' : 'FAIL ') + name + (!v && info !== undefined ? '  ' + JSON.stringify(info).slice(0, 400) : '')); if (!v) fails++; };
const wav = () => { const n = 8000 * 2 * 2, b = Buffer.alloc(44 + n); b.write('RIFF', 0); b.writeUInt32LE(36 + n, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(8000, 24); b.writeUInt32LE(16000, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n, 40); return b; };
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

(async () => {
  const { privateKey } = await crypto.webcrypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
  const TOKEN_KEY = JSON.stringify(await crypto.webcrypto.subtle.exportKey('jwk', privateKey));
  const mf = new Miniflare({ modules: true, modulesRoot: path.resolve(WT), modulesRules: [{ type: 'ESModule', include: ['**/*.js'] }], scriptPath: WT + '/backend/token-server/src/index.js', compatibilityDate: '2024-11-01', host: '127.0.0.1', port: 0,
    d1Databases: ['DB'], r2Buckets: ['FILES'], durableObjects: { CHATS: 'ChatRoom', CALLBOX: 'CallBox', HUBS: 'DeviceHub' }, bindings: { TOKEN_KEY, DEV_AUTH: '1', FIREBASE_PROJECT: 'compass-b7b11', ADMIN_EMAILS: 'admin@example.com' } });
  const base = String(await mf.ready).replace(/\/$/, ''), db = await mf.getD1Database('DB'), R2 = await mf.getR2Bucket('FILES');
  for (const s of fs.readFileSync(WT + '/backend/token-server/schema.sql', 'utf8').replace(/--.*$/gm, '').split(';').map(s => s.trim()).filter(Boolean)) await db.prepare(s).run();
  const U = { olivia: ['wso1', 'olivia@example.com', 'Olivia Owner'], fern: ['wso2', 'fern@example.com', 'Fern Fan'] }, tok = h => U[h][0] + ':' + U[h][1];
  const call = async (h, p, { method, body, raw, type } = {}) => { const r = await fetch(base + p, { method: method || (body || raw ? 'POST' : 'GET'), headers: { authorization: 'Bearer dev:' + tok(h), 'content-type': raw ? type : 'application/json' }, body: raw || (body ? JSON.stringify(body) : undefined) }); return { s: r.status, j: await r.json().catch(() => ({})) }; };
  for (const h of Object.keys(U)) { await call(h, '/v1/me/handle', { body: { handle: h } }); await call(h, '/v1/me/profile', { method: 'PUT', body: { name: U[h][2] } }); }
  /* the owner's project in the cloud: three songs on two discs and a cover */
  for (const k of ['ta', 'tb', 'tc']) { await call('olivia', '/v1/cloud/file/' + k, { method: 'PUT', raw: wav(), type: 'audio/wav' }); await call('olivia', '/v1/cloud/file/s:' + k, { method: 'PUT', raw: Buffer.from('ID3'), type: 'audio/mpeg' }); }
  await call('olivia', '/v1/cloud/file/art:cv1', { method: 'PUT', raw: PNG, type: 'image/png' });
  const lib = { app: 'Compass', v: 2, cols: [{ id: 'P1', name: 'Night Drive', type: 'album', artists: ['Olivia Owner'], covers: [{ id: 'cv1' }], cover: 'cv1', tracks: ['ta', 'tb', 'tc'], discs: [{ id: 'd1', name: 'Side A' }, { id: 'd2', name: 'Side B' }], discOf: { ta: 'd1', tb: 'd1', tc: 'd2' } }],
    tracks: [{ id: 'ta', title: 'Opening', artist: 'Olivia Owner', status: 'final', dur: 2 }, { id: 'tb', title: 'Highway', artist: 'Olivia Owner', status: 'final', dur: 2 }, { id: 'tc', title: 'Last Exit', artist: 'Olivia Owner', status: 'final', dur: 2 }] };
  await R2.put('users/wso1/library.json', JSON.stringify(lib));
  const items = [{ id: 'ta', title: 'Opening', key: 'ta', dur: 2, d: 'Side A' }, { id: 'tb', title: 'Highway', key: 'tb', dur: 2, d: 'Side A' }, { id: 'tc', title: 'Last Exit', key: 'tc', dur: 2, d: 'Side B' }];
  const lv = await call('olivia', '/v1/shares', { body: { kind: 'project', ref: 'P1', title: 'Night Drive', artist: 'Olivia Owner', cover: 'art:cv1', items, mode: 'live' } });
  ok('the owner has a live album link', lv.s === 200 && lv.j.share.mode === 'live', lv); const L = lv.j.share.id;
  const fo = await call('fern', '/v1/shares/' + L + '/follow', { method: 'POST' }); ok('the fan follows it', fo.s === 200 && fo.j.follow.live, fo); const FID = fo.j.follow.id;

  const browser = await chromium.launch();
  const ctxFor = async (h, scheme, dev) => {
    const [uid, email] = U[h], fb = 'window.firebase = { initializeApp(){}, auth: Object.assign(() => window.__auth, { GoogleAuthProvider: function(){ this.setCustomParameters = () => {}; } }) };\n'
      + 'window.__auth = { currentUser: { uid: "' + uid + '", displayName: "' + h + '", email: "' + email + '", photoURL: "", getIdToken: async () => "dev:' + uid + ':' + email + '" }, getRedirectResult: () => Promise.resolve(), onAuthStateChanged(f) { setTimeout(() => f(this.currentUser), 0); }, signOut: () => Promise.resolve() };';
    const ctx = await browser.newContext({ ...dev, colorScheme: scheme, deviceScaleFactor: 1 });
    await ctx.addInitScript(u => { try { localStorage.setItem('compass.walk', '1'); localStorage.setItem('compass.askedName.' + u, '1'); } catch (e) { } }, uid);
    await ctx.route('https://www.gstatic.com/**', r => r.fulfill({ contentType: 'application/javascript', body: r.request().url().includes('app-compat') ? fb : '' }));
    const p = await ctx.newPage(), errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('dialog', d => d.accept());
    await p.goto(base + '/app'); await p.waitForFunction(() => { try { return typeof render === 'function' && !!st.cloud && Array.isArray(st.cloud.cols); } catch (e) { return false; } }, null, { timeout: 30000 }); await sleep(2000);
    const ev = (fn, a) => p.evaluate(fn, a), shot = async n => { if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await p.screenshot({ path: path.join(SHOTS, 'web-' + n + '-' + scheme + '.png') }); } };
    return { ctx, p, ev, shot, errs };
  };
  const phone = devices['iPhone 13'], wide = { viewport: { width: 1280, height: 860 } };

  for (const scheme of ['light', 'dark']) {
    /* ---------- the owner's Share window: two modes ---------- */
    for (const [dname, dev] of [['phone', phone], ['wide', wide]]) {
      const { ctx, p, ev, shot, errs } = await ctxFor('olivia', scheme, dev);
      await ev(() => openShareW('project', 'P1')); await p.waitForFunction(() => document.querySelectorAll('.shw-mode').length === 2 && !SHW.x.busy && SHW.x.share !== undefined, null, { timeout: 15000 }); await sleep(600);
      const m = await ev(() => ({ n: document.querySelectorAll('.shw-mode').length, on: (document.querySelector('.shw-mode.on') || {}).innerText || '', txt: document.querySelector('.shw-modes').innerText, has: document.querySelectorAll('.shw-mode .co-chip').length, smode: SHW.x.smode }));
      ok(scheme + ' ' + dname + ': Share offers Share as project and Share as live album', m.n === 2 && /Share as project/.test(m.txt) && /Share as live album/.test(m.txt), m);
      ok(scheme + ' ' + dname + ': the live album link is picked and marked as having a link', m.smode === 'live' && /live album/.test(m.on) && m.has === 1, m);
      ok(scheme + ' ' + dname + ': live permissions say Follow, not Add', await ev(() => /Follow/.test(document.querySelector('.shw, #sheet').innerText)));
      await shot('share-live-' + dname);
      await p.click('.shw-mode[data-k="project"]'); await sleep(400);
      const pm = await ev(() => ({ smode: SHW.x.smode, share: SHW.x.share, txt: (document.querySelector('.shw') || document.querySelector('#sheet')).innerText }));
      ok(scheme + ' ' + dname + ': picking Share as project shows the copy permission and no link yet', pm.smode === 'project' && !pm.share && /own copy/i.test(pm.txt), pm);
      await shot('share-project-' + dname);
      if (dname === 'phone') { const fits = await ev(() => [...document.querySelectorAll('.shw-mode')].every(b => { const r = b.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth; })); ok(scheme + ' phone: the mode cards fit the screen', fits); }
      ok(scheme + ' ' + dname + ': no page errors', !errs.length, errs);
      await ctx.close();
    }

    /* ---------- the fan's followed live album ---------- */
    const { ctx, p, ev, shot, errs } = await ctxFor('fern', scheme, phone);
    await p.waitForFunction(fid => { try { return lvW.list && lvW.list.length === 1 && !!st.cloud.cols.find(c => c.id === 'lv_' + fid); } catch (e) { return false; } }, FID, { timeout: 20000 });
    await ev(() => { st.tab = 'library'; st.chip = 'projects'; st.lsub = null; st.proj = null; render(); }); await sleep(600);
    ok(scheme + ': the live album is in the Projects list with a Live chip', await ev(() => /Night Drive/.test(V.innerText) && !!V.querySelector('.lv-b:not(.off)')));
    await shot('live-projects');
    await ev(fid => { st.proj = 'lv_' + fid; render(); }, FID); await p.waitForFunction(() => document.querySelector('.alb h2'), null, { timeout: 10000 }); await sleep(800);
    const pg = await ev(() => ({ h2: document.querySelector('.alb h2').innerText, bar: (document.querySelector('.lv-bar') || {}).innerText || '', rows: document.querySelectorAll('.songs li[data-tid]').length, discs: document.querySelectorAll('.disc-h').length }));
    ok(scheme + ': it opens read-only with a Live album banner, its songs and discs', pg.h2 === 'Night Drive' && /LIVE/.test(pg.bar) && /Live album/.test(pg.bar) && /Refresh/.test(pg.bar) && pg.rows === 3 && pg.discs === 2, pg);
    await shot('live-page');
    await p.click('#pmore'); await sleep(400); let t = await ev(() => document.querySelector('#sheet').innerText);
    ok(scheme + ': the project menu has no edit actions, and offers Remove from library', !/Rename|Settings|Move to Undesignated|Delete/.test(t) && /Remove from library/.test(t), t); await ev(() => { document.querySelector('#sheet').hidden = true; });
    await ev(fid => downloadCol(colOf('lv_' + fid)), FID); await sleep(300);
    ok(scheme + ': downloads the owner hasn\'t allowed are refused', await ev(() => /hasn.t allowed downloads/.test(document.body.innerText)));
    /* the owner allows downloads, then turns the link off */
    await call('olivia', '/v1/shares/' + L, { method: 'PATCH', body: { allowDownload: true } }); await ev(() => lvWLoad()); await sleep(800);
    ok(scheme + ': downloads allowed by the owner reach the fan', await ev(fid => colOf('lv_' + fid).co.F.allowDownload === true, FID));
    await call('olivia', '/v1/shares/' + L, { method: 'DELETE' }); await ev(() => lvWLoad()); await sleep(800); await ev(() => render()); await sleep(400);
    const off = await ev(() => ({ bar: (document.querySelector('.lv-bar') || {}).innerText || '', offc: !!document.querySelector('.lv-bar.off'), rows: document.querySelectorAll('.songs li[data-tid]').length }));
    ok(scheme + ': link off: it stays, says Not updating, no Refresh', off.offc && /Not updating/.test(off.bar) && !/Refresh/.test(off.bar) && off.rows === 3, off);
    await shot('live-off');
    ok(scheme + ': no page errors', !errs.length, errs);
    const un = await call('olivia', '/v1/shares/' + L, { method: 'PATCH', body: { disabled: false } }); ok(scheme + ': Undo brings the link back', un.s === 200 && un.j.restored, un); /* for the next scheme */
    await call('olivia', '/v1/shares/' + L, { method: 'PATCH', body: { allowDownload: false } });
    ok(scheme + ': after Undo the follow is live again', ((await call('fern', '/v1/follows')).j.follows || [])[0].live === true);
    await ctx.close();
  }
  /* the fan removes it */
  { const { ctx, p, ev } = await ctxFor('fern', 'dark', phone); await p.waitForFunction(() => { try { return lvW.list && lvW.list.length === 1; } catch (e) { return false; } }, null, { timeout: 20000 });
    await ev(fid => lvWRemove(fid), FID); await sleep(1000);
    ok('the fan removes it from their library: gone there and on the server', await ev(fid => !colOf('lv_' + fid), FID) && ((await call('fern', '/v1/follows')).j.follows || []).length === 0);
    await ctx.close(); }
  await browser.close(); await mf.dispose();
  console.log(fails ? fails + ' FAILED' : 'all passed'); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
