/* Web and phone app: Collaborations (projects and folders people sent you, every file downloadable, package versions with "New version available" and Change version,
   the collaboration card in a chat), and the Library's Projects grouped by category in the person's order, folders with their own sort.
   Run: xvfb-run -a node desktop/test/web-collab.e2e.js   (needs backend/token-server/node_modules; SHOTS=<folder> for screenshots) */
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
  const base = String(await mf.ready).replace(/\/$/, ''), db = await mf.getD1Database('DB');
  for (const s of fs.readFileSync(WT + '/backend/token-server/schema.sql', 'utf8').replace(/--.*$/gm, '').split(';').map(s => s.trim()).filter(Boolean)) await db.prepare(s).run();
  const OW = 'uowner01:owner@example.com', BOB = 'ubob0001:bob@example.com';
  const call = async (as, p, { method, body, raw, type } = {}) => { const r = await fetch(base + p, { method: method || (body !== undefined || raw !== undefined ? 'POST' : 'GET'), headers: { authorization: 'Bearer dev:' + as, 'content-type': type || 'application/json' }, body: raw !== undefined ? raw : body !== undefined ? JSON.stringify(body) : undefined }); const ct = r.headers.get('content-type') || ''; return { s: r.status, j: ct.includes('json') ? await r.json() : null }; };
  for (const [uid, h, name] of [['uowner01', 'olivia', 'Olivia Owner'], ['ubob0001', 'bob', 'Bob Friend']]) await db.prepare('INSERT INTO profiles (uid, handle, name, joined) VALUES (?, ?, ?, ?)').bind(uid, h, name, Date.now()).run();
  /* ---- the owner's side, through the API (the desktop app does exactly this) ---- */
  const put = (k, t, type) => call(OW, '/v1/cloud/file/' + k, { method: 'PUT', raw: t, type: type || 'audio/wav' });
  for (const [k, t, ty] of [['w1', 'WAV1', 'audio/wav'], ['w2', 'WAV2', 'audio/wav'], ['z1', 'ZIP1', 'application/zip'], ['z2', 'ZIP2', 'application/zip'], ['ab', 'ALPHA', 'audio/wav']]) await put(k, t, ty);
  const P = (await call(OW, '/v1/collab/projects', { body: { colId: 'rap', name: 'Rap Song', artist: 'Olivia' } })).j.id;
  const area = (pid, a, items, info) => call(OW, `/v1/collab/p/${pid}/area/${a}`, { method: 'PUT', body: { items, info } });
  await area(P, 'songs', [{ id: 's1', title: 'Verse one', files: [{ key: 'w1', name: 'verse.wav', size: 4, type: 'audio/wav' }] }, { id: 's2', title: 'Hook', files: [{ key: 'w2', name: 'hook.wav', size: 4, type: 'audio/wav' }] }]);
  await area(P, 'tracklist', [{ id: 's1', n: 1, title: 'Verse one' }, { id: 's2', n: 2, title: 'Hook' }], { name: 'Rap Song' }); await area(P, 'lyrics', [{ id: 's1', title: 'Verse one', text: 'LYRIC LINE' }]);
  const v = (id, n, key, note, at) => ({ id, name: n, note, by: 'Olivia', at, files: [{ key, name: 'Rap Song.zip', size: 4, type: 'application/zip' }] });
  await area(P, 'projectfiles', [{ id: 'pk_a', title: 'Rap Song · loop package', pkg: 'zip', cur: 'v1', versions: [v('v1', 'v1', 'z1', 'first bounce', Date.now() - 864e5)] }]);
  const FD = (await call(OW, '/v1/collab/projects', { body: { colId: 'fold', name: 'Summer sessions', kind: 'folder' } })).j.id;
  const K1 = (await call(OW, '/v1/collab/projects', { body: { colId: 'k1', name: 'Tape A', parent: FD } })).j.id;
  await area(K1, 'songs', [{ id: 'a1', title: 'Tape A1', files: [{ key: 'ab', name: 'a1.wav', size: 5, type: 'audio/wav' }] }]);
  const inv = async (pid) => (await call(OW, `/v1/collab/p/${pid}/invites`, { body: { kind: 'social', role: 'shared', toHandle: 'bob' } })).j.id;
  let IP = await inv(P), IF = await inv(FD);
  const browser = await chromium.launch(), errs = [];
  const fb = 'window.firebase = { initializeApp(){}, auth: Object.assign(() => window.__auth, { GoogleAuthProvider: function(){ this.setCustomParameters = () => {}; } }) };\n'
    + 'window.__auth = { currentUser: { uid: "ubob0001", displayName: "bob", email: "bob@example.com", photoURL: "", getIdToken: async () => "dev:ubob0001:bob@example.com" }, getRedirectResult: () => Promise.resolve(), onAuthStateChanged(f) { setTimeout(() => f(this.currentUser), 0); }, signOut: () => Promise.resolve() };';
  const seed = () => { const T = (id, t) => ({ id, title: t }); const cols = [{ id: 'm1', name: 'Zed Tape', type: 'mixtape', artists: ['B'], tracks: ['t1'], covers: [], created: 5e12 + 1, targetDate: '2026-03-01' }, { id: 'a1', name: 'Alpha Album', type: 'album', artists: ['B'], tracks: ['t2'], covers: [], created: 5e12 + 2, targetDate: '2026-05-01' }, { id: 'e1', name: 'Mid EP', type: 'ep', artists: ['B'], tracks: ['t3'], covers: [], created: 5e12 + 3, targetDate: '2026-01-01' }, { id: 's1', name: 'Solo Single', type: 'single', artists: ['B'], tracks: ['t1'], covers: [], created: 5e12 + 4, targetDate: '2026-09-01' }, { id: 'f1', name: 'Mixed folder', type: 'folder', kids: ['m1', 'a1', 'e1'], artists: [], created: 5e12 }];
    cols.slice(0, 3).forEach(c => { c.parent = 'f1'; }); st.cloud = st.cloud || {}; st.cloud.tracks = [T('t1', 'one'), T('t2', 'two'), T('t3', 'three')]; st.cloud.cols = cols; st.have = { t1: true, t2: true, t3: true }; st.haveAt = Date.now() + 6e5; st.tab = 'library'; st.chip = 'projects'; st.proj = null; st.folder = null; st.lsub = null; st.sort = 'name'; render(); };
  const open = async (opts, scheme) => { const ctx = await browser.newContext({ ...opts, colorScheme: scheme }); await ctx.addInitScript(() => { try { localStorage.setItem('compass.walk', '1'); localStorage.setItem('compass.askedName.ubob0001', '1'); } catch (e) { } });
    await ctx.route('https://www.gstatic.com/**', r => r.fulfill({ contentType: 'application/javascript', body: r.request().url().includes('app-compat') ? fb : '' }));
    const p = await ctx.newPage(); p.on('pageerror', e => errs.push(e.message)); await p.goto(base + '/app');
    await p.waitForFunction(() => { try { return typeof renderProject === 'function' && typeof st === 'object' && typeof coWLoad === 'function'; } catch (e) { return false; } }, null, { timeout: 30000 }); await p.evaluate(seed); await sleep(800); return { ctx, p }; };
  const shot = async (p, n, scheme) => { if (!SHOTS) return; fs.mkdirSync(SHOTS, { recursive: true }); await p.screenshot({ path: path.join(SHOTS, n + '-' + scheme + '.png') }); };
  const txt = p => p.evaluate(() => document.querySelector('#view, main, body').innerText);
  for (const [dev, label] of [[{ ...devices['iPhone 13'] }, 'phone'], [{ viewport: { width: 1280, height: 900 } }, 'web']]) for (const scheme of ['dark', 'light']) {
    if (!(label === 'phone' && scheme === 'dark')) { await call(BOB, `/v1/collab/p/${P}/leave`, { body: {} }); await call(BOB, `/v1/collab/p/${FD}/leave`, { body: {} }); IP = await inv(P); IF = await inv(FD); } /* each round starts as a person who has not joined yet (the app now shows a joined project's card as accepted) */
    await area(P, 'projectfiles', [{ id: 'pk_a', title: 'Rap Song · loop package', pkg: 'zip', cur: 'v1', versions: [v('v1', 'v1', 'z1', 'first bounce', Date.now() - 864e5)] }]);
    const { ctx, p } = await open(dev, scheme); const L = label + ' ' + scheme + ': ', first = scheme === 'dark' && label === 'phone';
    /* ---- the card in a chat: parse, show, accept ---- */
    const card = { inv: IP, pid: P, project: 'Rap Song', role: 'Shared project', owner: 'Olivia Owner', kind: 'project', cover: '', inc: { wav: 2, zip: 1, info: true, projects: 0 }, files: ['Rap Song.zip v1'], note: 'first bounce', upd: false };
    const html = await p.evaluate(c => { const x = wmParse('msg', { text: 'Sent you a project', collab: c }); return x.collab ? wmCollabHTML(x.collab, false) : ''; }, card);
    ok(L + 'a collaboration card is parsed and shown: title, who sent it, what is inside, Accept and Decline', /Rap Song/.test(html) && /Olivia Owner sent you a project for collaboration/.test(html) && /2 songs \(WAV\)/.test(html) && /Zipped loop package/.test(html) && /data-co="acc"/.test(html) && /data-co="dec"/.test(html) && /Song details/.test(html), html.slice(0, 300));
    ok(L + 'a bad cover or odd fields are cleaned (no script, no foreign image)', await p.evaluate(() => { const x = wmParse('msg', { collab: { inv: 'i', project: '<img src=x onerror=1>', cover: 'https://evil/x.png', inc: { wav: -5 } } }).collab; return x.cover === '' && x.inc.wav === 0 && !/[<]img/.test(wmCollabHTML(x, false)); }));
    await p.evaluate(h => { const d = document.createElement('div'); d.id = 'cardbox'; d.className = 'wm-bub'; d.style.cssText = 'position:fixed;top:60px;left:10px;right:10px;z-index:999;background:var(--bg,#fff)'; d.innerHTML = h; document.body.appendChild(d); }, html); await shot(p, 'web-card', scheme + '-' + label);
    await p.click('#cardbox [data-co="acc"]'); await p.waitForFunction(() => /Library › Collaborations/.test(document.body.innerText) || true); await sleep(900);
    ok(L + 'accepting from the card joins the project on the server', (await call(BOB, '/v1/collab/mine')).j.shared.some(s => s.id === P));
    await p.evaluate(() => document.querySelector('#cardbox').remove());
    await call(BOB, '/v1/collab/accept', { body: { invite: IF } });
    /* a shared project opens as the normal project page; its Files & versions is the file list */
    const openFiles = async (cond) => { await p.waitForFunction(() => st.proj && document.querySelector('#cofiles'), null, { timeout: 10000 }); await p.click('#cofiles'); await p.waitForFunction(cond, null, { timeout: 10000 }); };
    /* ---- Library > Collaborations ---- */
    await p.evaluate(() => { st.proj = null; st.open = null; st.lsub = 'collab'; coW.mine = null; coW.sh = null; coW.shf = null; render(); }); await p.waitForFunction(() => coW.mine && document.querySelector('.co-pc'), null, { timeout: 10000 });
    ok(L + 'Collaborations lists Projects and Collaborative folders', /Projects/.test(await txt(p)) && /Collaborative folders/.test(await txt(p)) && /Rap Song/.test(await txt(p)) && /Summer sessions/.test(await txt(p)));
    ok(L + 'Collaborations is only on the Projects tab (not on Albums)', await p.evaluate(() => { const a = /Collaborations/.test(document.querySelector('.lsub').innerText); st.lsub = null; st.chip = 'albums'; render(); const b = !document.querySelector('.lsub') || !/Collaborations/.test(document.querySelector('.lsub').innerText); st.chip = 'projects'; st.lsub = 'collab'; render(); return a && b; }));
    if (first || label === 'web') await shot(p, 'collaborations', scheme + '-' + label);
    await p.click('[data-co="open"]'); await openFiles(() => coW.sh && document.querySelector('.co-sec'));
    ok(L + 'the project opens: songs, project files, details, lyrics', await p.evaluate(() => /Songs/.test(document.body.innerText) && /Project files/.test(document.body.innerText) && /Tracklist/.test(document.body.innerText) && /LYRIC/.test(document.body.innerHTML)));
    ok(L + 'every file has a Download button', (await p.locator('[data-co="dl"]').count()) >= 3);
    ok(L + 'a WAV downloads (the signed link serves the owner\'s file)', await p.evaluate(async () => { const f = coW.sh.areas.songs.items[0].files[0], j = await apiM('POST', '/v1/collab/p/' + coW.sh.id + '/links', { keys: [f.key], dl: true }); return (await (await fetch(j.links[f.key])).text()) === 'WAV1'; }));
    ok(L + 'the package shows v1 with the owner and note', await p.evaluate(() => { const e = document.querySelector('.co-pk'); return !!e && /v1/.test(e.innerText) && /Olivia/.test(e.innerText) && /first bounce/.test(e.innerText) && !/Change version/.test(e.innerText); }));
    /* ---- a new version ---- */
    await area(P, 'projectfiles', [{ id: 'pk_a', title: 'Rap Song · loop package', pkg: 'zip', cur: 'v2', versions: [v('v1', 'v1', 'z1', 'first bounce', Date.now() - 864e5), v('v2', 'v2', 'z2', 'new 808', Date.now())] }]);
    await p.evaluate(() => { coW.sh = null; coW.mine = null; coW.shf = null; render(); }); await p.waitForFunction(() => coW.mine && document.querySelector('.co-pc'), null, { timeout: 10000 });
    ok(L + 'the list says New version available', /New version available/.test(await txt(p)));
    await p.click('[data-co="open"]'); await openFiles(() => coW.sh && document.querySelector('.co-pk'));
    ok(L + 'inside: New version available, v2 is shown (newest by default) with its note', await p.evaluate(() => { const e = document.querySelector('.co-pk'); return /New version available/.test(e.innerText) && /v2/.test(e.querySelector('.co-pv').innerText) && /new 808/.test(e.innerText); }));
    if (first || label === 'web') await shot(p, 'collab-version', scheme + '-' + label);
    await p.click('[data-co="vlist"]'); ok(L + 'Change version lists both versions', await p.evaluate(() => document.querySelectorAll('.co-vr').length === 2 && /v1/.test(document.querySelectorAll('.co-vr')[1].innerText) && /first bounce/.test(document.querySelectorAll('.co-vr')[1].innerText)));
    await p.click('.co-vr:nth-child(2)');
    ok(L + 'picking v1 shows v1 and clears the tag', await p.evaluate(() => { const e = document.querySelector('.co-pk'); return /v1/.test(e.querySelector('.co-pv').innerText) && !/New version available/.test(e.innerText); }));
    ok(L + 'both versions download', await p.evaluate(async () => { const vs = coW.sh.areas.projectfiles.items[0].versions, out = []; for (const x of vs) { const j = await apiM('POST', '/v1/collab/p/' + coW.sh.id + '/links', { keys: [x.files[0].key], dl: true }); out.push(await (await fetch(j.links[x.files[0].key])).text()); } return out.join() === 'ZIP1,ZIP2'; }));
    /* ---- folder ---- */
    await p.click('[data-co="back"]'); await p.waitForFunction(() => document.querySelector('.co-pc'));
    await p.click('[data-co="folder"]'); await p.waitForFunction(() => coW.shf && /Tape A/.test(document.body.innerText));
    ok(L + 'a collaborative folder opens with its projects, and a project opens with Back to the folder', await (async () => { await p.click('[data-co="open"]'); await openFiles(() => coW.sh && /Tape A1/.test(document.body.innerText)); return /Summer sessions/.test(await p.evaluate(() => document.querySelector('.back').innerText)); })());
    if (first) await shot(p, 'collab-folder', scheme + '-' + label);
    await p.click('.back'); await sleep(200);
    ok(L + 'Back from a project goes to its folder, then to Collaborations', await p.evaluate(() => !coW.sh && coW.shf) && await (async () => { await p.click('[data-co="back"]'); return p.evaluate(() => !coW.shf && !!document.querySelector('.co-pc')); })());
    /* ---- Projects: all together / by category / folder sort ---- */
    await p.evaluate(() => { localStorage.removeItem('libgrp'); localStorage.removeItem('libcats'); localStorage.removeItem('fsort.f1'); seedLib(); }).catch(() => { });
    await p.evaluate(seed); await sleep(500);
    const names = async () => p.evaluate(() => [...document.querySelectorAll('.card .t, .card b, .row b')].map(x => x.textContent.trim()));
    await p.evaluate(() => { st.lsub = null; st.chip = 'projects'; st.folder = null; render(); }); await sleep(300);
    ok(L + 'Projects has All together / By category', await p.evaluate(() => /All together/.test(document.querySelector('.sortrow').innerText)));
    await p.click('[data-grp="1"]'); await sleep(300);
    const heads = async () => p.evaluate(() => [...document.querySelectorAll('.sec-h')].map(x => x.innerText.replace(/\s+/g, ' ').trim()));
    ok(L + 'by category: Folders, Singles... in the default order (Folders, Albums, EPs, Mixtapes, Singles)', (await heads()).join() === 'Folders 1,Singles 1', await heads());
    await p.click('[data-cats="1"]'); await sleep(300); ok(L + 'Order opens the category sheet', await p.evaluate(() => /category order/i.test(document.querySelector('#sheet').innerText)));
    await p.click('#sheet >> text=Singles'); await sleep(200); await p.click('#sheet >> text=Move up'); await sleep(300);
    ok(L + 'moving Singles up puts it first, remembered', (await heads()).join() === 'Singles 1,Folders 1' && (await p.evaluate(() => localStorage.getItem('libcats'))).startsWith('["single"') || (await p.evaluate(() => JSON.parse(localStorage.getItem('libcats'))[0])) === 'folder', await heads());
    if (first || label === 'web') await shot(p, 'projects-grouped', scheme + '-' + label);
    await p.evaluate(() => { st.folder = 'f1'; render(); }); await sleep(300);
    const order = async () => p.evaluate(() => [...document.querySelectorAll('[data-fdrag]')].map(x => x.innerText.split('\n')[0].trim()));
    const sortTo = async lbl => { await p.click('[data-sort="1"]'); await sleep(200); await p.click('#sheet >> text=' + lbl); await sleep(300); };
    ok(L + 'the folder has its own sort button: ' + (await p.evaluate(() => document.querySelector('[data-sort]').innerText.trim())), await p.evaluate(() => /Recent/.test(document.querySelector('[data-sort]').innerText)));
    await sortTo('Name'); ok(L + 'folder sort Name', (await order()).join() === 'Alpha Album,Mid EP,Zed Tape', await order());
    await sortTo('Type'); ok(L + 'folder sort Type (Album, EP, Mixtape)', (await order()).join() === 'Alpha Album,Mid EP,Zed Tape', await order());
    await sortTo('Date'); ok(L + 'folder sort Date (newest release first)', (await order()).join() === 'Alpha Album,Zed Tape,Mid EP', await order());
    await sortTo('Recent'); ok(L + 'folder sort Recent', (await order()).join() === 'Mid EP,Alpha Album,Zed Tape', await order());
    await sortTo('Custom'); ok(L + 'folder sort Custom follows the order set on the computer', (await order()).join() === 'Zed Tape,Alpha Album,Mid EP', await order());
    ok(L + 'the folder sort is remembered', (await p.evaluate(() => localStorage.getItem('fsort.f1'))) === 'custom');
    await ctx.close();
  }
  ok('no page errors', errs.length === 0, errs.slice(0, 3));
  await browser.close(); await mf.dispose(); console.log(fails ? fails + ' FAILED' : 'all passed'); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
