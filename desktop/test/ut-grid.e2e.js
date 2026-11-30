// bh-utgrid, end to end in the real Electron app: the Untitled dialog (project menu › Match to an Untitled link). A link (or, with the desktop's Untitled
// window, no link) gives a grid of project cards; Match to <project> goes to the review-and-apply flow, Download project imports as an Album or Project
// (only when downloads are on and no account is needed, else one formal line). Untitled's window is a stand-in (UI.utWin) that this test drives through
// its states (check, sign-in, found, closed); the worker is a stand-in too (UI.utTest). Checks: no dead ends (waiting shows a spinner and what to do, the
// grid returns by itself, a closed window shows Retry), the formal line, Cancel closes the window.
// Run (Linux):  xvfb-run -a node desktop/test/ut-grid.e2e.js
// Env: ELECTRON, PLAYWRIGHT, COMPASS_CFG (default: a fresh fixture), SHOTS (screenshots folder, optional). Build first: cd desktop && node make-page.js
const path = require('path'), fs = require('fs');
const { _electron } = require(process.env.PLAYWRIGHT || 'playwright');
const D = path.join(__dirname, '..'), SHOTS = process.env.SHOTS || '', sleep = ms => new Promise(r => setTimeout(r, ms));
const EXE = process.env.ELECTRON || path.join(D, 'node_modules/electron/dist/electron');
let fails = 0, passes = 0; const ok = (cond, what, info) => { if (cond) { passes++; console.log('  ok  ' + what); } else { fails++; console.log('  FAIL ' + what + (info !== undefined ? '  ' + JSON.stringify(info).slice(0, 700) : '')); } };
function wav(hz, secs = 1, sr = 8000) { const n = Math.round(secs * sr), b = Buffer.alloc(44 + n * 2); b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(sr, 24); b.writeUInt32LE(sr * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40); for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(Math.sin(i / sr * hz * 2 * Math.PI) * 9000), 44 + i * 2); return b; }

(async () => {
  if (!process.env.COMPASS_CFG) process.env.COMPASS_CFG = await require('./make-fixture').fresh();
  const app = await _electron.launch({ executablePath: EXE, args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', D], cwd: D, env: { ...process.env, XDG_CONFIG_HOME: process.env.COMPASS_CFG } });
  const w = await app.firstWindow(), errs = []; w.on('pageerror', e => errs.push(String(e.stack || e.message).slice(0, 400)));
  await w.setViewportSize({ width: 1500, height: 950 }).catch(() => { }); await sleep(6000);
  const ev = (f, a) => w.evaluate(f, a);
  const shot = async n => { if (!SHOTS) return; fs.mkdirSync(SHOTS, { recursive: true }); for (const t of ['dark', 'light']) { await ev(t => { S.prefs.theme = t; applyPrefs(); }, t); await sleep(450); await w.screenshot({ path: path.join(SHOTS, n + '-' + t + '.png') }); } };
  const WAVS = [440, 550, 660].map(h => wav(h).toString('base64'));
  try {
    await ev(() => { try { obClose('skip'); } catch (e) { } S.prefs.theme = 'dark'; save(); });
    const P = await ev(async wavs => {
      const blob = (b64, ty) => new Blob([Uint8Array.from(atob(b64), c => c.charCodeAt(0))], { type: ty });
      const cv = document.createElement('canvas'); cv.width = cv.height = 300; const x = cv.getContext('2d'); x.fillStyle = '#b5472a'; x.fillRect(0, 0, 300, 300); x.fillStyle = '#fff'; x.font = 'bold 60px Arial'; x.fillText('NIGHT', 50, 170);
      const png = await new Promise(r => cv.toBlob(r, 'image/png')); window.__log = [];
      const T = (n, t) => ({ n, title: t, audio: '/v1/untitled/audio/f' + n + 'xxxxxxxx.yyyyyyyyyyyyyyyyyyyyyyyy' });
      const UT = (can, flags) => ({ ok: true, data: { title: 'Night Drive', artist: 'Sxteen Ways', cover: '/v1/untitled/cover/cvrxxxxxxxx.yyyyyyyyyyyyyyyyyyyyyyyy', url: 'https://untitled.stream/library/project/p1', downloads: flags[0], accounts: flags[1], canImport: can,
        tracks: [{ n: 1, title: 'Intro' }, { n: 2, title: 'Second Song' }, { n: 3, title: 'Outro' }].map((t, i) => can ? T(t.n, t.title) : t) } });
      const answers = { 'https://untitled.stream/library/project/p1': UT(true, [true, false]), 'https://untitled.stream/library/project/nodl': UT(false, [false, false]) };
      UI.utTest = { json: async (m, p, b) => { window.__log.push(p); return answers[/^https?:/i.test(b.url) ? b.url : 'https://' + b.url] || { ok: false, error: 'Untitled has no project at that link.' }; }, cover: async () => png,
        audio: async p => { const i = +/f(\d)xxxxxxxx/.exec(p)[1] - 1; return { blob: blob(wavs[i], 'audio/wav'), ext: 'wav' }; } };
      UI.utWin = false; return { c: cdList()[0].id, n: S.cols.length };
    }, WAVS);
    const open = async () => { await ev(c => { if (UI.modal) closeModal(); S.view = 'collection'; S.colId = c; refresh(); }, P.c); await sleep(400); await ev(c => act('ut-open', { dataset: { id: c } }), P.c); await sleep(400); };
    const text = () => ev(() => (document.querySelector('#ug-body') || {}).textContent || '');
    const kind = () => ev(() => UI.modal && UI.modal.kind);
    const find = async link => { await w.locator('#ug-link').fill(link); await w.locator('#ug-find').click(); await sleep(900); };

    console.log('A link gives a grid of project cards (the worker reads it)');
    await open(); ok(await kind() === 'utgrid', 'the project menu opens the new dialog');
    ok(!(await ev(() => !!document.querySelector('[data-act="ug-browse"]'))), 'without the Untitled window there is no My library button');
    await find('https://untitled.stream/library/project/p1');
    const card = await ev(() => { const c = document.querySelector('.ug-card'); return c && { n: document.querySelectorAll('.ug-card').length, img: !!c.querySelector('img'), t: [...c.querySelectorAll('b, small')].map(e => e.textContent), on: c.classList.contains('on') }; });
    ok(card && card.n === 1 && card.img && card.t.join('|') === 'Night Drive|Sxteen Ways|3 songs' && card.on, 'one card: cover, title, artist, song count, selected', card);
    ok(await ev(() => /Match to Fixture Album/.test(document.querySelector('[data-act="ug-match"]').textContent) && !!document.querySelector('[data-act="ug-dl"]')), 'with the two buttons: Match to Fixture Album and Download project');
    await shot('utgrid-grid');
    await w.locator('[data-act="ug-match"]').click(); await sleep(900);
    ok(await kind() === 'utmatch' && await ev(() => /Found .Night Drive. by Sxteen Ways, 3 songs/.test(UI.ut.msg) && !!document.querySelector('#ut-apply')), 'Match opens the review-and-apply flow with what was found');
    await ev(() => closeModal());

    console.log('Download project');
    await open(); await find('https://untitled.stream/library/project/nodl'); const n0 = await ev(() => S.cols.length);
    await w.locator('[data-act="ug-dl"]').click(); await sleep(700);
    ok(/cannot be added: its owner has not turned on downloads for everyone, or requires an account\. Nothing was added/.test(await ev(() => document.querySelector('#ug-st').textContent)) && await kind() === 'utgrid' && await ev(() => S.cols.length) === n0 && await ev(() => !!document.querySelector('.ug-card')), 'downloads off: one formal line, the grid stays, nothing added');
    await shot('utgrid-refused');
    await ev(() => closeModal()); await open(); await find('https://untitled.stream/library/project/p1'); await w.locator('#modal [data-act="ug-kind"][data-k="project"]').click(); await w.locator('[data-act="ug-dl"]').click(); await w.waitForFunction(n => S.cols.length > n && S.cols[S.cols.length - 1].tracks.length === 3, n0, { timeout: 30000 }).catch(() => { }); await sleep(500);
    const d = await ev(() => { const c = S.cols[S.cols.length - 1]; return { n: S.cols.length, name: c.name, mine: !!c.mine, titles: c.tracks.map(id => trk(id).title), cover: !!c.cover }; });
    ok(d.n === n0 + 1 && d.name === 'Night Drive' && !d.mine && d.titles.join('|') === 'Intro|Second Song|Outro' && d.cover, 'downloads on, no account: it lands as a new Project with cover, titles and order', d);
    ok(await kind() !== 'utgrid', 'and the dialog is closed');

    console.log('Not a link, nothing typed');
    await open(); await find('hello'); ok(/not an Untitled project link/.test(await text()), 'a wrong link: one line', await text());
    await find(''); ok(/Paste the link to a project on Untitled/.test(await text()), 'no link and no Untitled window: one line', await text());
    await ev(() => closeModal());

    console.log('With Untitled\'s window: waiting, signing in, back to the grid by itself');
    await ev(() => { window.__w = { opens: [], closes: 0, cb: null, use: null }; UI.ugListen = null;
      UI.utWin = { open: async u => { window.__w.opens.push(u); return { ok: true }; }, use: async () => window.__w.use || { ok: false, error: 'not ready' }, close: async () => { window.__w.closes++; }, show: async () => { window.__w.shown = (window.__w.shown || 0) + 1; }, onState: cb => { window.__w.cb = cb; } }; });
    await open(); ok(await ev(() => !!document.querySelector('[data-act="ug-browse"]')), 'the My library button is there');
    await find('https://untitled.stream/library/project/p9');
    ok(await ev(() => window.__w.opens.join() === 'https://untitled.stream/library/project/p9' && !!document.querySelector('.ug-spin')), 'Find opens the Untitled window and the dialog waits with a spinner');
    await ev(() => window.__w.cb({ phase: 'check' })); await sleep(200); ok(/Complete the browser check in the Untitled window/.test(await text()), 'browser check: it says what to do', await text());
    await ev(() => window.__w.cb({ phase: 'signin' })); await sleep(200); ok(/Finish signing in to Untitled in the window/.test(await text()) && await kind() === 'utgrid', 'sign-in: "Finish signing in to Untitled in the window", the dialog stays', await text());
    await shot('utgrid-waiting');
    await w.locator('[data-act="ug-show"]').click(); ok(await ev(() => window.__w.shown === 1), 'Show window brings Untitled to the front');
    await ev(async () => { const cv = document.createElement('canvas'); cv.width = cv.height = 64; cv.getContext('2d').fillRect(0, 0, 64, 64); const b = await new Promise(r => cv.toBlob(r, 'image/png')); const bytes = new Uint8Array(await b.arrayBuffer());
      window.__w.use = { ok: true, data: { title: 'Window Project', artist: 'Mo', tracks: [{ n: 1, title: 'Intro' }, { n: 2, title: 'Outro' }], url: 'https://untitled.stream/library/project/p9', via: 'json', cover: { type: 'image/png', bytes } } }; window.__w.cb({ phase: 'found', title: 'Window Project', count: 2 }); });
    await sleep(900);
    ok(await ev(() => document.querySelectorAll('.ug-card').length === 1 && !document.querySelector('.ug-spin') && /Window Project/.test(document.querySelector('.ug-card').textContent) && /2 songs/.test(document.querySelector('.ug-card').textContent)), 'when the project is recognised the dialog returns to the grid by itself');
    await w.locator('[data-act="ug-dl"]').click(); await sleep(700);
    ok(/This project cannot be downloaded/.test(await ev(() => document.querySelector('#ug-st').textContent)), 'Download for a window-read project the worker cannot confirm: one formal line, nothing added', await ev(() => document.querySelector('#ug-st').textContent));
    await w.locator('[data-act="ug-match"]').click(); await sleep(800); ok(await kind() === 'utmatch' && await ev(() => /Window Project/.test(UI.ut.msg)), 'Match works for a project read in the window');
    await ev(() => closeModal());

    console.log('Closed or cancelled: Retry, never stuck');
    await open(); await find('https://untitled.stream/library/project/p9'); await ev(() => window.__w.cb({ phase: 'loading' }));
    await ev(() => window.__w.cb({ phase: 'closed' })); await sleep(300);
    ok(/The Untitled window was closed before a project was found/.test(await text()) && await ev(() => !!document.querySelector('[data-act="ug-retry"]')) && await kind() === 'utgrid', 'a closed window: a clear message and a Retry button in the dialog', await text());
    await shot('utgrid-closed');
    const o0 = await ev(() => window.__w.opens.length); await w.locator('[data-act="ug-retry"]').click(); await sleep(500);
    ok(await ev(n => window.__w.opens.length === n + 1 && !!document.querySelector('.ug-spin'), o0), 'Retry opens the window again and waits');
    const c0 = await ev(() => window.__w.closes); await w.locator('[data-act="ug-cancel"]').click(); await sleep(300);
    ok(await ev(n => window.__w.closes === n + 1 && !document.querySelector('.ug-spin'), c0) && await kind() === 'utgrid', 'Cancel closes the Untitled window and leaves the dialog usable');
    await w.locator('#ug-link').fill(''); await w.locator('[data-act="ug-browse"]').click(); await sleep(400);
    ok(await ev(() => window.__w.opens.slice(-1)[0] === 'https://untitled.stream/library'), 'My library (or no link) opens the Untitled library page');
    await ev(() => window.__w.cb({ phase: 'failed', error: 'Untitled could not be opened.' })); await sleep(200); ok(/Untitled could not be opened/.test(await text()) && await ev(() => !!document.querySelector('[data-act="ug-retry"]')), 'a failure shows its reason and Retry');
    const c1 = await ev(() => window.__w.closes); await ev(() => { UI.ug.phase = 'wait'; ugPaint(); closeModal(); }); ok(await ev(n => window.__w.closes === n + 1, c1), 'closing the dialog while it waits closes the Untitled window too');
    ok(errs.length === 0, 'no page errors', errs);
  } catch (e) { fails++; console.log('  FAIL test crashed', String(e.stack || e).slice(0, 900)); }
  console.log(`${passes} passed, ${fails} failed`); await app.close(); process.exit(fails ? 1 : 0);
})();
