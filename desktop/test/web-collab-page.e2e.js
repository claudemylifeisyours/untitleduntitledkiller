/* Phone web app, two users: a project shared for collaboration opens as the normal phone project page (cover, title, artist, discs, play, offline key, CD) with a
   "Collaborating with @owner" line, no edit actions, a Collab badge in Projects, and a cover on its Collaborations card.
   Run: PLAYWRIGHT=/opt/node22/lib/node_modules/playwright xvfb-run -a node desktop/test/web-collab-page.e2e.js   (needs backend/token-server/node_modules; SHOTS=<folder>) */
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
  const O = 'uolivia1:olivia@example.com', E = 'ueddie01:eddie@example.com';
  const call = async (as, p, { method, body, raw, type } = {}) => { const r = await fetch(base + p, { method: method || (body || raw ? 'POST' : 'GET'), headers: { authorization: 'Bearer dev:' + as, ...(raw ? { 'content-type': type } : { 'content-type': 'application/json' }) }, body: raw || (body ? JSON.stringify(body) : undefined) }); return { s: r.status, j: await r.json().catch(() => ({})) }; };
  for (const [h, as, name] of [['olivia', O, 'Olivia Owner'], ['eddie', E, 'Eddie Engineer']]) { await call(as, '/v1/me/handle', { body: { handle: h } }); await call(as, '/v1/me/profile', { method: 'PUT', body: { name } }); }
  /* the owner publishes: three songs on two discs, a cover */
  const pr = await call(O, '/v1/collab/projects', { body: { colId: 'p9', name: 'Double Plan', artist: 'Olivia Owner' } }); ok('owner opens a collaboration', pr.s === 200 && pr.j.id, pr); const PID = pr.j.id;
  const put = (k, d, t) => call(O, '/v1/cloud/file/' + k, { method: 'PUT', raw: d, type: t });
  await put('co-s1', wav(), 'audio/wav'); await put('co-s2', wav(), 'audio/wav'); await put('co-s3', wav(), 'audio/wav'); await put('co-cv', PNG, 'image/png');
  const area = (a, items, info) => call(O, '/v1/collab/p/' + PID + '/area/' + a, { method: 'PUT', body: { items, info } });
  const F = (k, n, ty) => [{ key: k, name: n, size: 100, type: ty || 'audio/wav' }];
  await area('songs', [{ id: 'a', title: 'Alpha', files: F('co-s1', 'alpha.wav') }, { id: 'b', title: 'Bravo', files: F('co-s2', 'bravo.wav') }, { id: 'c', title: 'Charlie', files: F('co-s3', 'charlie.wav') }]);
  await area('coverart', [{ id: 'cv1', title: 'Cover', files: F('co-cv', 'cover.png', 'image/png') }]);
  await area('tracklist', [{ id: 'a', title: 'Alpha', n: 1 }, { id: 'b', title: 'Bravo', n: 2 }, { id: 'c', title: 'Charlie', n: 3 }], { name: 'Double Plan', artists: 'Olivia Owner', type: 'album', proj: { v: 1, h1: 210, h2: 280, cover: 'cv1', order: ['a', 'b', 'c'], discs: [{ id: 'd1', name: 'Side A' }, { id: 'd2', name: 'Side B' }], discOf: { a: 'd1', b: 'd1', c: 'd2' } } });
  const inv = await call(O, '/v1/collab/p/' + PID + '/invites', { body: { kind: 'link', role: 'shared' } }); const acc = await call(E, '/v1/collab/accept', { body: { code: inv.j.code } }); ok('eddie joins', acc.s === 200, acc);
  await call(O, '/v1/collab/p/' + PID + '/members/ueddie01', { method: 'PUT', body: { role: 'custom', levels: { songs: 'export', coverart: 'export', tracklist: 'view' } } });
  const browser = await chromium.launch();
  const fb = 'window.firebase = { initializeApp(){}, auth: Object.assign(() => window.__auth, { GoogleAuthProvider: function(){ this.setCustomParameters = () => {}; } }) };\n'
    + 'window.__auth = { currentUser: { uid: "ueddie01", displayName: "eddie", email: "eddie@example.com", photoURL: "", getIdToken: async () => "dev:ueddie01:eddie@example.com" }, getRedirectResult: () => Promise.resolve(), onAuthStateChanged(f) { setTimeout(() => f(this.currentUser), 0); }, signOut: () => Promise.resolve() };';
  for (const scheme of ['light', 'dark']) {
    const ctx = await browser.newContext({ ...devices['iPhone 13'], colorScheme: scheme });
    await ctx.addInitScript(() => { try { localStorage.setItem('compass.walk', '1'); localStorage.setItem('compass.askedName.ueddie01', '1'); } catch (e) { } });
    await ctx.route('https://www.gstatic.com/**', r => r.fulfill({ contentType: 'application/javascript', body: r.request().url().includes('app-compat') ? fb : '' }));
    const p = await ctx.newPage(), errs = []; p.on('pageerror', e => errs.push(e.message));
    await p.goto(base + '/app'); await p.waitForFunction(() => { try { return typeof renderProject === 'function' && !!st.cloud && !!coW.mine && coWInj.size > 0; } catch (e) { return false; } }, null, { timeout: 30000 }); await sleep(2500);
    const ev = (fn, a) => p.evaluate(fn, a), shot = async n => { if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await p.screenshot({ path: path.join(SHOTS, n + '-' + scheme + '.png') }); } };
    /* Projects list: the shared project with a badge and its cover */
    await ev(() => { st.tab = 'library'; st.chip = 'projects'; st.lsub = null; st.proj = null; render(); }); await sleep(600);
    ok(scheme + ': it is in the normal Projects list', await ev(() => /Double Plan/.test(V.innerText)));
    ok(scheme + ': with a small Collab badge', await ev(() => !!V.querySelector('.co-b'))); await shot('collab-projects');
    await ev(() => { st.lsub = 'collab'; render(); }); await sleep(500);
    ok(scheme + ': the Collaborations card shows the cover', await ev(() => { const a = V.querySelector('.co-pc .co-art'); return !!a && /url\(/.test(a.getAttribute('style') || ''); })); await shot('collab-list');
    await p.click('.co-pc'); await p.waitForFunction(() => st.proj && document.querySelector('.alb h2'), null, { timeout: 15000 }); await sleep(1200);
    const pg = await ev(() => ({ h2: document.querySelector('.alb h2').innerText, bar: (document.querySelector('.co-bar') || {}).innerText || '', discs: [...document.querySelectorAll('.disc-h')].map(x => x.innerText.trim()), art: /url\(/.test(document.querySelector('.alb .art').getAttribute('style') || ''), pl: !!document.querySelector('#pl'), dla: !!document.querySelector('#dla'), cdv: !!document.querySelector('#cdv'), rows: document.querySelectorAll('.songs li[data-tid]').length }));
    ok(scheme + ': it opens as the normal project page (cover, title, discs, play, offline, CD)', pg.h2 === 'Double Plan' && pg.art && pg.discs.length === 2 && pg.pl && pg.dla && pg.cdv && pg.rows === 3, pg);
    ok(scheme + ': with a plain Collaborating banner', /^Collaborating/.test(pg.bar) && !/@olivia|You|Collaborator|Contributor/.test(pg.bar), pg.bar); await shot('collab-page');
    ok(scheme + ': under the title, the owner\'s artist name is an accent link', await ev(() => { const b = document.querySelector('#coown'); return !!b && /Olivia Owner/.test(b.innerText) && getComputedStyle(b).color !== getComputedStyle(document.querySelector('.alb p')).color; }));
    await p.click('#coown'); await sleep(300); const ot0 = await ev(() => document.querySelector('#sheet').innerText); ok(scheme + ': the link offers View profile and Message', /View profile/.test(ot0) && /Message/.test(ot0), ot0); await shot('collab-owner-sheet'); await ev(() => { document.querySelector('#sheet').hidden = true; });
    await p.click('#pmore'); await sleep(400); let t = await ev(() => document.querySelector('#sheet').innerText); ok(scheme + ': the project menu has no edit actions', !/Rename|Settings|Move to Undesignated|Delete/.test(t) && /Files & versions/.test(t), t); await ev(() => { document.querySelector('#sheet').hidden = true; });
    await p.click('[data-pmore="0"]'); await sleep(400); t = await ev(() => document.querySelector('#sheet').innerText); ok(scheme + ': the song menu has no edit actions', !/Remove from project|Rename|Duplicate|Status/.test(t) && /Details|Add to queue|Play/.test(t), t); await ev(() => { document.querySelector('#sheet').hidden = true; });
    ok(scheme + ': no cover editing (cover sheet has no Add Photo)', await (async () => { await p.click('#pcovb'); await sleep(300); const r = await ev(() => !document.querySelector('#pcvadd')); await ev(() => pcvClose()); return r; })());
    const y0 = await ev(() => { const r = document.querySelector('.songs li[data-tid]').getBoundingClientRect(); return r.top + r.height / 2; }); const cdp = await ctx.newCDPSession(p);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 200, y: y0, id: 1 }] }); await sleep(600); ok(scheme + ': holding a row does not lift it (read-only)', await ev(() => !document.querySelector('.songs li.lifted'))); await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await p.click('#pl'); await sleep(1500); ok(scheme + ': Play plays the owner\'s song', await ev(() => Q.i >= 0 && Q.list.length === 3 && /collab/.test(A.src || Q.list[Q.i].url || '')), await ev(() => ({ i: Q.i, n: Q.list.length, src: A.src })));
    await ev(() => { A.pause(); }); await p.click('#cofiles'); await sleep(500); ok(scheme + ': Files & versions opens the file list', await ev(() => /Back|Collaborations/.test(V.innerText) && !!V.querySelector('.co-sec')));
    ok(scheme + ': no page errors', errs.length === 0, errs); await ctx.close();
  }
  await browser.close(); await mf.dispose(); console.log(fails ? fails + ' FAILED' : 'ALL PASSED'); process.exit(fails ? 1 : 0);
})();
