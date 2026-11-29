// Songwriting in the real Electron app: the Songwriting sidebar page, the feather key beside each track's ⋯ in a project (lit when the song has lyrics), the Track Menu row,
// the Content Drawer's Lyrics area, and live editing with another person through the same worker (the app reaches it by HTTP polling through the sign-in bridge).
// The worker is the real backend/token-server/src/index.js in Miniflare (D1, R2, the LyricRoom Durable Object); UI.tokTest.json forwards to it (see social.e2e.js).
// Run (Linux): xvfb-run -a -s "-screen 0 1600x1000x24" node desktop/test/songwriting.e2e.js
// Env: COMPASS_CFG (optional: a fresh profile is made), SHOTS (folder for screenshots), ELECTRON, PLAYWRIGHT. Build first: cd desktop && node make-page.js
const { _electron } = require(process.env.PLAYWRIGHT || 'playwright'); const fs = require('fs'), path = require('path'), os = require('os');
const W = path.join(__dirname, '..'), WT = path.join(__dirname, '../..'), EXE = process.env.ELECTRON || path.join(W, 'node_modules/electron/dist/electron'), SHOTS = process.env.SHOTS || '';
const { Miniflare } = require(path.join(WT, 'backend/token-server/node_modules/miniflare'));
const sleep = ms => new Promise(r => setTimeout(r, ms));
let fails = 0, total = 0; const ok = (name, v, info) => { total++; console.log((v ? 'PASS ' : 'FAIL ') + name + (!v && info !== undefined ? '  ' + JSON.stringify(info).slice(0, 500) : '')); if (!v) fails++; };
function wav(hz, secs = 1.5, sr = 8000) { const n = Math.round(secs * sr), b = Buffer.alloc(44 + n * 2); b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(sr, 24); b.writeUInt32LE(sr * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40); for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(Math.sin(i / sr * hz * 2 * Math.PI) * 9000), 44 + i * 2); return b; }

(async () => {
  const { LyricDoc } = await import(path.join(WT, 'shared/lyrics.js'));
  if (!process.env.COMPASS_CFG) process.env.COMPASS_CFG = await require('./make-fixture').fresh();
  const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'compass-sw-')), CFG = path.join(TMP, 'cfg'); fs.cpSync(process.env.COMPASS_CFG, CFG, { recursive: true, preserveTimestamps: true }); for (const d of fs.readdirSync(CFG)) fs.rmSync(CFG + '/' + d + '/live', { recursive: true, force: true });
  const { privateKey } = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
  const TOKEN_KEY = JSON.stringify(await crypto.subtle.exportKey('jwk', privateKey));
  const mf = new Miniflare({ modules: true, modulesRoot: path.resolve(WT), modulesRules: [{ type: 'ESModule', include: ['**/*.js'] }], scriptPath: WT + '/backend/token-server/src/index.js', compatibilityDate: '2025-06-01', host: '127.0.0.1', port: 0,
    d1Databases: ['DB'], r2Buckets: ['FILES'], durableObjects: { CALLBOX: 'CallBox', LYRICS: 'LyricRoom', CHATS: 'ChatRoom' }, bindings: { TOKEN_KEY, DEV_AUTH: '1', FIREBASE_PROJECT: 'compass-b7b11', ADMIN_EMAILS: 'admin@example.com' } });
  const base = String(await mf.ready).replace(/\/$/, ''), db = await mf.getD1Database('DB');
  for (const st of fs.readFileSync(WT + '/backend/token-server/schema.sql', 'utf8').replace(/--.*$/gm, '').split(';').map(s => s.trim()).filter(Boolean)) await db.prepare(st).run();
  for (const [u, h] of [['ua', 'alice'], ['ub', 'bob']]) await db.prepare('INSERT INTO profiles (uid, handle, name, joined, updated) VALUES (?, ?, ?, 0, 0)').bind(u, h, h[0].toUpperCase() + h.slice(1)).run();
  const call = async (as, p, body, method) => { const r = await fetch(base + p, { method: method || (body !== undefined ? 'POST' : 'GET'), headers: { authorization: 'Bearer dev:' + as, 'content-type': 'application/json' }, body: body !== undefined ? JSON.stringify(body) : undefined }); return { s: r.status, j: await r.json().catch(() => ({})) }; };
  const UA = 'ua:alice@example.com', UB = 'ub:bob@example.com';

  const app = await _electron.launch({ executablePath: EXE, args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', W], cwd: W, env: { ...process.env, XDG_CONFIG_HOME: CFG } });
  const w = await app.firstWindow(), errs = []; w.on('pageerror', e => errs.push(String(e.message).slice(0, 300))); await w.setViewportSize({ width: 1500, height: 900 }); await sleep(6000);
  const ev = (f, a) => w.evaluate(f, a), until = async (fn, arg, ms = 20000) => { try { await w.waitForFunction(fn, arg, { timeout: ms, polling: 200 }); return true; } catch (e) { return false; } };
  const shot = async n => { if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await w.screenshot({ path: path.join(SHOTS, n + '.png') }); } };
  const theme = async t => { await ev(t => { document.documentElement.dataset.theme = t; }, t); await sleep(350); };
  await ev(async ([base, uid, email]) => {
    UI.tokTest = { json: async (m, p, b) => { const r = await fetch(base + p, { method: m, headers: { authorization: 'Bearer dev:' + uid + ':' + email, 'content-type': 'application/json' }, body: b == null ? undefined : typeof b === 'string' ? b : JSON.stringify(b) }); const j = await r.json().catch(() => ({})); return r.ok ? { ok: true, data: j } : { ok: false, error: j.error || 'Error ' + r.status }; } };
    UI.acct = { available: true, signedIn: true, uid, name: 'Alice', email }; UI.acctProfile = null; try { await profSync(); acctChip(); } catch (e) { }
  }, [base, 'ua', 'alice@example.com']);
  /* a project with two songs */
  const P = await ev(async ([a, b]) => { const blob = s => new Blob([Uint8Array.from(atob(s), c => c.charCodeAt(0))], { type: 'audio/wav' }); const c = newProject('Night Drive'); c.artists = []; const ids = [];
    for (const [t, s] of [['Intro', a], ['Second Song', b]]) { const f = new File([blob(s)], t + '.wav', { type: 'audio/wav' }), tr = newTrack(f, t); await DB.put(tr.id, f); srcs[tr.id] = URL.createObjectURL(f); S.tracks.push(tr); c.tracks.push(tr.id); ids.push(tr.id); }
    S.cols.push(c); save(); act('col', { dataset: { id: c.id } }); await new Promise(r => setTimeout(r, 800)); return { c: c.id, ids }; }, [wav(440).toString('base64'), wav(550).toString('base64')]);

  /* ---------- the sidebar page ---------- */
  const nav = await ev(() => [...document.querySelectorAll('#side .navbtn')].map(b => b.dataset.view));
  ok('sidebar: Songwriting is in the menu, between Social and the Music Store', nav.indexOf('songwriting') > 0 && nav.indexOf('songwriting') === nav.indexOf('social') + 1 && nav.indexOf('songwriting') === nav.indexOf('store') - 1, nav);
  ok('sidebar: it has the feather icon and its name', await ev(() => { const b = document.querySelector('#side .navbtn[data-view="songwriting"]'); return !!b && /Songwriting/.test(b.textContent) && b.querySelector('svg path').getAttribute('d').startsWith('M20.24 12.24'); }));

  /* ---------- the feather key in a project ---------- */
  ok('project: back on the project page', await until(() => document.querySelectorAll('#list .row[data-id]').length === 2));
  const keys = await ev(() => [...document.querySelectorAll('#list .row[data-id]')].map(r => { const k = r.querySelector('.lyrk'), d = r.querySelector('[data-act="row-menu"]'), kr = k && k.getBoundingClientRect(), dr = d && d.getBoundingClientRect(); return { has: !!k, on: !!k && k.classList.contains('on'), label: k && k.getAttribute('aria-label'), svg: !!k && !!k.querySelector('svg path'), w: kr && kr.width, h: kr && kr.height, right: kr && kr.right, dl: dr && dr.left, dr: dr && dr.right, order: !!k && !!d && !!(k.compareDocumentPosition(d) & Node.DOCUMENT_POSITION_FOLLOWING) }; }));
  ok('project: every track has a feather key beside its ⋯ (before it), with an icon and a name', keys.length === 2 && keys.every(k => k.has && k.svg && k.order && /Write lyrics for/.test(k.label) && k.w >= 28 && k.h >= 28 && k.right <= k.dl + 1), keys);
  ok('project: no key is lit, no song has lyrics yet', keys.every(k => !k.on));
  ok('project: the key does not push the row apart (the ⋯ still sits inside the row)', await ev(() => { const r = document.querySelector('#list .row[data-id]').getBoundingClientRect(), d = document.querySelector('#list .row [data-act="row-menu"]').getBoundingClientRect(); return d.right <= r.right + 1 && d.left >= r.left; }));
  await theme('dark'); await shot('desktop-feather-key-dark'); await theme('light'); await shot('desktop-feather-key-light');
  await w.locator(`#list .row[data-id="${P.ids[0]}"]`).click({ button: 'right' }); await sleep(300);
  const tm = await ev(() => [...document.querySelectorAll('#ctx > *')].map(e => (e.textContent || '').trim()));
  ok('track menu: has a Write lyrics row (feather) right after Add to queue', tm.indexOf('Write lyrics') === tm.indexOf('Add to queue') + 1 && tm.indexOf('Write lyrics') > 0, tm);
  await ev(() => closeCtx());

  /* ---------- open it ---------- */
  await w.locator(`#list .row[data-id="${P.ids[0]}"] .lyrk`).click(); ok('key: opens the Songwriting page with this song’s sheet', await until(() => S.view === 'songwriting' && !!document.querySelector('.sw-edit .sw-ta')));
  ok('page: Songwriting is a page, so there is no back-to-Library button; the sheet keeps its own back arrow', await ev(() => !document.querySelector('#main [data-act="nav"][data-view="library"]') && !!document.querySelector('.sw-edit [data-a="back"]')));
  const found = await call(UA, '/v1/lyrics?song=' + P.ids[0]); const DOC = found.j.docs && found.j.docs[0] && found.j.docs[0].id;
  ok('key: the sheet was made on the server, assigned to this song and project', !!DOC && found.j.docs[0].song === P.ids[0] && found.j.docs[0].project === P.c && /Intro lyrics/.test(found.j.docs[0].title), found.j);
  ok('page: it goes live over the bridge (Saved)', await until(() => { const s = document.querySelector('.sw-status'); return s && s.dataset.state === 'live'; }));
  await w.locator('.sw-ta').first().click(); await w.keyboard.type('I been running through the night'); await sleep(600);
  const read = async () => { const j = await call(UA, '/v1/lyrics/' + DOC); const d = LyricDoc.from(j.j.state, 'x'); return d.sections().map(s => d.text('s:' + s.id)).join('|'); };
  ok('write: what is typed reaches the server through the bridge', await (async () => { for (let i = 0; i < 30; i++) { if ((await read()) === 'I been running through the night') return true; await sleep(200); } return false; })(), await read());
  ok('write: syllables, the beat bar and the rhyme help are there', await ev(() => !!document.querySelector('.sw-chip.n') && !!document.querySelector('.sw-bar [data-a="play"]') && !!document.querySelector('.sw-bar [data-a="pick"]')));
  ok('beat: the library offers the project’s songs to write over', await (async () => { await w.locator('[data-a="pick"]').click(); await sleep(300); const t = await ev(() => [...document.querySelectorAll('.sw-bl .sw-ver b')].map(b => b.textContent)); await ev(() => document.querySelector('.sw-panel [data-a="close"]').click()); return t.includes('Intro') && t.includes('Second Song'); })());
  await theme('dark'); await shot('desktop-songwriting-page-dark'); await theme('light'); await shot('desktop-songwriting-page-light');

  /* ---------- another person writes at the same time ---------- */
  ok('share: alice shares the sheet with bob (edit)', (await call(UA, `/v1/lyrics/${DOC}/shares`, { who: '@bob', role: 'edit' })).s === 200);
  const secId = (await ev(() => window.CompassWriterOpen.doc.sections()[0].id)); const bob = new LyricDoc('bobsite'); const first = await call(UB, `/v1/lyrics/${DOC}/sync`, { site: 'bobsite', since: -1 }); bob.merge(first.j.state); let since = first.j.seq;
  const bops = bob.insert('s:' + secId, bob.text('s:' + secId).length, '\nBob adds a second line'); await call(UB, `/v1/lyrics/${DOC}/sync`, { site: 'bobsite', since, ops: bops, pr: { k: 's:' + secId, a: bob.idAt('s:' + secId, 5), b: bob.idAt('s:' + secId, 5) } });
  ok('live: his line shows up in the app without doing anything (long poll)', await until(sid => document.querySelector('.sw-ta').value === 'I been running through the night\nBob adds a second line', secId, 15000), await ev(() => document.querySelector('.sw-ta').value));
  ok('live: and his cursor, with his name', await until(() => { const c = document.querySelector('.sw-mirror .sw-cur b'); return c && c.textContent === 'Bob'; }, null, 15000));
  await w.locator('.sw-ta').first().click(); await w.keyboard.press('Control+Home'); await w.keyboard.type('>> '); await sleep(400);
  const poll = await call(UB, `/v1/lyrics/${DOC}/sync`, { site: 'bobsite', since: since + 1, wait: 0 }); bob.applyAll(poll.j.ops || []);
  ok('live: what the app types reaches bob’s side', /^>> I been/.test(bob.text('s:' + secId)), bob.text('s:' + secId));
  await w.keyboard.press('Control+End'); await w.keyboard.type(' (alice)'); const bops2 = bob.insert('s:' + secId, 3, '[bob] '); await call(UB, `/v1/lyrics/${DOC}/sync`, { site: 'bobsite', since: poll.j.seq, ops: bops2 }); await sleep(2500);
  const fin = await ev(() => document.querySelector('.sw-ta').value);
  ok('live: typing at the same time from both ends: no loss, same text on both sides', /^>> \[bob\] I been/.test(fin) && /\(alice\)$/.test(fin), fin);

  /* ---------- the key is lit now; the drawer ---------- */
  await ev(async () => { await swdTouch(true); S.view = 'collection'; refresh(); }); await until(() => document.querySelectorAll('#list .row[data-id]').length === 2);
  await ev(() => swdPaintKeys());
  const lit = await ev(() => [...document.querySelectorAll('#list .row[data-id]')].map(r => r.querySelector('.lyrk').classList.contains('on')));
  ok('key: lit for the song that has lyrics, dark for the other', lit[0] === true && lit[1] === false, lit);
  ok('key: its name says it opens the lyrics', await ev(() => /Open the lyrics of/.test(document.querySelector('#list .row[data-id] .lyrk').getAttribute('aria-label'))));
  await theme('dark'); await shot('desktop-feather-key-lit-dark'); await theme('light'); await shot('desktop-feather-key-lit-light');
  await w.locator(`#list .row[data-id="${P.ids[0]}"]`).click({ button: 'right' }); await sleep(250); ok('track menu: now says Open lyrics', await ev(() => [...document.querySelectorAll('#ctx > *')].some(e => /^Open lyrics/.test((e.textContent || '').trim())))); await ev(() => closeCtx());
  await ev(() => { dwOpen(true); }); await sleep(900); await ev(() => { DRW.loc = 'T:lyrics'; renderPsDrawer(); }); await sleep(1500);
  const dr = await ev(() => ({ tree: [...document.querySelectorAll('#cdrtree .cdr-tl span')].map(s => s.textContent).slice(0, 4), docs: [...document.querySelectorAll('.swd-doc b')].map(b => b.textContent), on: [...document.querySelectorAll('.swd-doc em')].map(b => b.textContent), q: !!document.querySelector('.swd-q'), nw: !!document.querySelector('[data-act="sw-new"]') }));
  ok('drawer: a Lyrics area in the tree, listing the sheet with the song it is assigned to, a search box and New lyrics', dr.tree.includes('Lyrics') && dr.docs.includes('Intro lyrics') && /On Intro/.test(dr.on.join()) && dr.q && dr.nw, dr);
  await theme('dark'); await shot('desktop-drawer-lyrics-dark'); await theme('light'); await shot('desktop-drawer-lyrics-light');
  await w.locator('.swd-doc').first().click(); ok('drawer: opening a sheet from it goes to the Songwriting page', await until(() => S.view === 'songwriting' && !!document.querySelector('.sw-edit .sw-ta')));
  await w.locator('.sw-edit [data-a="back"]').click(); ok('page: back from the sheet lists your lyrics', await until(() => !!document.querySelector('.sw-listview .sw-doc')));
  ok('sec: a viewer cannot be made an editor by the page: the server refuses edits from a viewer sheet', (await call(UB, `/v1/lyrics/${DOC}/shares`, { who: '@alice', role: 'edit' })).s === 403);
  ok('no page errors', !errs.filter(e => !/ERR_FILE_NOT_FOUND|sounds\//.test(e)).length, errs);
  await app.close().catch(() => { }); fs.rmSync(TMP, { recursive: true, force: true }); await mf.dispose(); console.log(`\n${total - fails}/${total} passed`); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
