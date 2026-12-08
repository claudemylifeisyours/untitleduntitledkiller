/* Web and phone app: the folder deck in c.deck.f order with Demos and Videos as locked default folders, songs moved into a folder (Move to folder…),
   folders of your own (New folder…, Rename…, Delete folder…), Remove from the row, and the edit ops it sends (setDeck, newDeckFolder, renameDeckFolder,
   deleteDeckFolder, moveToDeckFolder) as the worker keeps them. Crystal and Classic, light and dark.
   Run: xvfb-run -a node desktop/test/web-deck.e2e.js   (needs backend/token-server/node_modules; SHOTS=<folder> for screenshots) */
const { chromium, devices } = require(process.env.PLAYWRIGHT || 'playwright'); const fs = require('fs'), path = require('path'), crypto = require('crypto');
const WT = path.join(__dirname, '../..'), SHOTS = process.env.SHOTS || '', NM = process.env.TOKEN_NM || path.join(WT, 'backend/token-server/node_modules');
const { Miniflare } = require(path.join(NM, 'miniflare'));
const sleep = ms => new Promise(r => setTimeout(r, ms));
let fails = 0; const ok = (name, v, info) => { console.log((v ? 'PASS ' : 'FAIL ') + name + (!v && info !== undefined ? '  ' + JSON.stringify(info).slice(0, 500) : '')); if (!v) fails++; };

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
  const errs = [], server = async () => (await (await fetch(base + '/v1/cloud/edits', { headers: { authorization: 'Bearer dev:ua:alice@example.com' } })).json()).ops || [];
  const open = async (scheme, skin, wide) => { const ctx = await browser.newContext(wide ? { viewport: { width: 1280, height: 860 }, colorScheme: scheme } : { ...devices['iPhone 13'], colorScheme: scheme });
    await ctx.addInitScript(() => { try { localStorage.setItem('compass.walk', '1'); localStorage.setItem('compass.askedName.ua', '1'); } catch (e) { } });
    await ctx.route('https://www.gstatic.com/**', r => r.fulfill({ contentType: 'application/javascript', body: r.request().url().includes('app-compat') ? fb : '' }));
    const p = await ctx.newPage(); p.on('pageerror', e => errs.push(e.message)); await p.goto(base + '/app');
    await p.waitForFunction(() => { try { return typeof renderProject === 'function' && typeof st === 'object' && !!HUB; } catch (e) { return false; } }, null, { timeout: 30000 }); await sleep(1200);
    await p.evaluate(([scheme, skin]) => { document.documentElement.dataset.skin = skin; document.documentElement.dataset.tone = scheme;
      st.cloud = st.cloud || {}; st.cloud.tracks = [{ id: 't1', title: 'Intro' }, { id: 't2', title: 'Second Song' }, { id: 't4', title: 'Left Out' }, { id: 't5', title: 'Beat' }, { id: 't6', title: 'Rough Take' }];
      st.cloud.cols = [{ id: 'p1', name: 'Night Drive', artists: ['June'], tracks: ['t1', 't2'], cuts: ['t4', 't6'], inst: ['t5'], covers: [], h1: 220, h2: 280, deckOf: { t6: '~m.tr.de' } }];
      ED.web = false; /* a computer keeps this library: edits go to the edit log */ st.have = { t1: true, t2: true, t4: true, t5: true, t6: true }; st.haveAt = Date.now() + 6e5; st.tab = 'library'; st.proj = 'p1'; render(); }, [scheme, skin]);
    await sleep(500); return p; };
  const pills = p => p.evaluate(() => [...document.querySelectorAll('.drawers .cuts-h')].map(b => b.textContent.trim() || (b.dataset.dkplus ? '+' : '')));
  const tap = async (p, label) => { const ok = await p.evaluate(l => { const b = [...document.querySelectorAll('#sheet:not([hidden]) [data-si]')].find(x => x.querySelector('span').textContent === l); if (!b) return false; b.click(); return true; }, label); await sleep(300); return ok; };
  const sheetRows = p => p.evaluate(() => [...document.querySelectorAll('#sheet:not([hidden]) [data-si] span')].map(s => s.textContent));
  const hold = async (p, kind) => { await p.evaluate(k => document.querySelector('.drawers [data-drh="' + k + '"]').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true })), kind); await sleep(300); };

  { console.log('Edits (phone, Crystal dark)');
    const p = await open('dark', 'crystal'), ev = (fn, a) => p.evaluate(fn, a);
    ok('five folders in the default order, Demos counting its filed song, and a + to add one', JSON.stringify(await pills(p)) === JSON.stringify(['Undesignated · 1', 'Instrumentals · 1', 'Alternates · 0', 'Demos · 1', 'Videos · 0', '+']), await pills(p));
    ok('Demos and Videos show a lock; the others do not', await ev(() => !!document.querySelector('[data-drh="f:~m.tr.de"] .dk-lock') && !!document.querySelector('[data-drh="f:~m.tr.vi"] .dk-lock') && !document.querySelector('[data-drh="cuts"] .dk-lock')));
    await p.click('.drawers [data-drh="f:~m.tr.de"]'); await sleep(300);
    ok('Demos opens with its song', JSON.stringify(await ev(() => [...document.querySelectorAll('.dkf.open .dr-row b')].map(b => b.textContent))) === '["Rough Take"]');
    await hold(p, 'f:~m.tr.de'); const m = await sheetRows(p);
    ok('Demos’ menu: Play, Remove from the row, no Rename or Delete, and a note that it is built in', m.includes('Play Demos') && m.includes('Remove from the row') && !m.includes('Rename…') && !m.includes('Delete folder…') && m.some(x => /built-in/.test(x)), m);
    await ev(() => { document.querySelector('#sheet').hidden = true; });
    /* a tracklist song to Videos through Move to folder… */
    await ev(() => songMenu(colOf('p1'), tById('t2'))); ok('a tracklist song’s menu has Move to folder…', (await sheetRows(p)).includes('Move to folder…'));
    await tap(p, 'Move to folder…'); const mv = await sheetRows(p);
    ok('Move to folder… lists every folder and New folder…', ['Undesignated', 'Instrumentals', 'Alternates', 'Demos', 'Videos', 'New folder…'].every(x => mv.includes(x)), mv);
    await tap(p, 'Videos'); await sleep(300);
    ok('the song is in Videos, off the tracklist, and kept in cuts', (await pills(p))[4] === 'Videos · 1' && await ev(() => { const c = colOf('p1'); return c.deckOf.t2 === '~m.tr.vi' && c.cuts.includes('t2') && !c.tracks.includes('t2'); }), await pills(p));
    /* New folder… with a song */
    await ev(() => { window.__ans = 'Stems'; fDialog = async (t, h, b) => b && b.some(x => x.value === 'input') ? window.__ans : 1; });
    await ev(() => drRowMenu(colOf('p1'), tById('t4'), 'cuts')); await tap(p, 'Move to folder…'); await tap(p, 'New folder…'); await sleep(400);
    const F = await ev(() => (colOf('p1').drawer.folders.find(f => f.name === 'Stems') || {}).id);
    ok('New folder… makes Stems on the row and files the song in it', !!F && (await pills(p)).includes('Stems · 1') && (await pills(p))[0] === 'Undesignated · 0' && !(await pills(p)).includes('+'), await pills(p));
    await hold(p, 'f:' + F); ok('a folder of your own has Rename… and Delete folder…', ['Rename…', 'Delete folder…'].every(x => m.length && true) && (await sheetRows(p)).includes('Rename…') && (await sheetRows(p)).includes('Delete folder…'));
    await ev(() => { window.__ans = 'Stem mixes'; }); await tap(p, 'Rename…'); await sleep(300);
    ok('Rename…', (await pills(p)).includes('Stem mixes · 1'), await pills(p));
    await hold(p, 'f:' + F); await tap(p, 'Delete folder…'); await sleep(400);
    ok('Delete folder…: the pill goes and its song is back in Undesignated', !(await pills(p)).some(x => /^Stem/.test(x)) && (await pills(p))[0] === 'Undesignated · 1', await pills(p));
    await hold(p, 'f:~m.tr.vi'); await tap(p, 'Remove from the row'); await sleep(300);
    ok('Remove from the row takes Videos off (its song stays filed) and brings the + back', JSON.stringify(await pills(p)) === JSON.stringify(['Undesignated · 1', 'Instrumentals · 1', 'Alternates · 0', 'Demos · 1', '+']) && await ev(() => colOf('p1').deckOf.t2 === '~m.tr.vi'), await pills(p));
    await p.click('.drawers [data-dkplus]'); await sleep(300); const add = await sheetRows(p);
    ok('the + offers New folder… and Videos', add.includes('New folder…') && add.includes('Videos'), add);
    await tap(p, 'Videos'); await sleep(300); ok('Videos is back at the end', (await pills(p))[4] === 'Videos · 1', await pills(p));
    await p.waitForFunction(() => !ED.q.length, null, { timeout: 15000 }).catch(() => { });
    const S = (await server()).filter(o => /Deck/.test(o.op)), body = o => { const { id, at, ...r } = o; return r; };
    ok('the server keeps every deck op the web sent', ['moveToDeckFolder', 'newDeckFolder', 'renameDeckFolder', 'deleteDeckFolder', 'setDeck'].every(x => S.some(o => o.op === x)), S.map(o => o.op));
    ok('their bodies', JSON.stringify(body(S.find(o => o.op === 'moveToDeckFolder' && o.trackId === 't2'))) === JSON.stringify({ op: 'moveToDeckFolder', colId: 'p1', trackId: 't2', folderId: '~m.tr.vi' })
      && JSON.stringify(body(S.find(o => o.op === 'newDeckFolder'))) === JSON.stringify({ op: 'newDeckFolder', colId: 'p1', folderId: F, name: 'Stems' })
      && JSON.stringify(body(S.find(o => o.op === 'deleteDeckFolder'))) === JSON.stringify({ op: 'deleteDeckFolder', colId: 'p1', folderId: F })
      && JSON.stringify(body(S.filter(o => o.op === 'setDeck').pop())) === JSON.stringify({ op: 'setDeck', colId: 'p1', f: ['~m.tr.un', '~m.tr.in', '~m.tr.al', '~m.tr.de', '~m.tr.vi'] }), S.map(body));
    ok('an older op that moves a filed song clears its folder', await ev(() => { edOp({ op: 'moveFromCuts', colId: 'p1', trackId: 't6' }); const c = colOf('p1'); return !('t6' in c.deckOf) && c.tracks.includes('t6'); }));
    ok('it fits the phone width', await ev(() => [...document.querySelectorAll('.drawers .cuts-h')].every(b => b.getBoundingClientRect().right <= innerWidth)));
    await p.close(); }

  if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); /* the deck in Crystal and Classic, light and dark (wide web) */
    for (const skin of ['crystal', 'classic']) for (const scheme of ['light', 'dark']) { const p = await open(scheme, skin, true);
      await p.evaluate(() => { st.drOpen = { 'f:~m.tr.de:p1': true }; renderProject('p1'); document.querySelector('.drawers').scrollIntoView({ block: 'center' }); }); await sleep(400);
      const r = await p.evaluate(() => { const b = document.querySelector('.drawers').getBoundingClientRect(); return { x: 0, y: Math.max(0, b.top - 120), width: innerWidth, height: Math.min(innerHeight - Math.max(0, b.top - 120), b.height + 240) }; });
      await p.screenshot({ path: path.join(SHOTS, `web-deck-${skin}-${scheme}.png`), clip: r }); await p.close(); } }
  ok('no page errors', !errs.length, errs);
  await browser.close(); await mf.dispose(); console.log(`\n${fails ? fails + ' failed' : 'all passed'}`); process.exit(fails ? 1 : 0);
})();
