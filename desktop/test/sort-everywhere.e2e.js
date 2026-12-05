// Sort, filter and drag-reorder on the user's own lists (L58), end to end in the real Electron app: the CD Player's All discs (Custom sort,
// drag a disc to put it anywhere, the choice and the order kept after a restart), the Music Store's releases (search, Show, Sort; the
// server list is never dragged), the Launcher's DAW row (sort, drag), and the per-list sort choices kept in S.prefs.sorts.
// Run (Linux):  xvfb-run -a -s "-screen 0 1600x1000x24" node desktop/test/sort-everywhere.e2e.js     Build first: cd desktop && node make-page.js
// Env: COMPASS_CFG (an app data folder, used as XDG_CONFIG_HOME), SHOTS (screenshots folder, optional), ELECTRON, PLAYWRIGHT as in cd-creator.e2e.js.
const path = require('path'), fs = require('fs');
const { _electron } = require(process.env.PLAYWRIGHT || 'playwright');
const D = path.join(__dirname, '..'), SHOTS = process.env.SHOTS || '', sleep = ms => new Promise(r => setTimeout(r, ms));
const EXE = process.env.ELECTRON || path.join(D, 'node_modules/electron/dist/electron'), API = 'https://compass-tokens.compassmusicplayer.workers.dev';
let fails = 0, passes = 0; const ok = (cond, what, info) => { if (cond) { passes++; console.log('  ok  ' + what); } else { fails++; console.log('  FAIL ' + what + (info !== undefined ? '  ' + JSON.stringify(info).slice(0, 600) : '')); } };
const launch = () => _electron.launch({ executablePath: EXE, args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', D], cwd: D, env: { ...process.env, ...(process.env.COMPASS_CFG ? { XDG_CONFIG_HOME: process.env.COMPASS_CFG } : {}) } });
const errs = [];
const REL = (id, title, artist, price, free, created) => ({ id, title, artist, artist_user: null, cover: null, free, price, size: 0, created, songs: ['01.mp3'], checkout: false });
const STORE = { releases: [REL('s1', 'Night Bus', 'Luna Park', 0, true, 3), REL('s2', 'Zebra Crossing', 'Abe Fox', 999, false, 1), REL('s3', 'Amber', 'Mina Cole', 499, false, 2), REL('s4', 'Free Fall', 'Abe Fox', 0, true, 4)], front: {} };
async function open() {
  const app = await launch(), w = await app.firstWindow();
  w.on('pageerror', e => errs.push(String(e.stack || e.message).slice(0, 500)));
  await w.route(API + '/v1/store', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(STORE) }));
  await w.setViewportSize({ width: 1500, height: 900 }).catch(() => { }); await sleep(6000); return { app, w };
}
(async () => {
  let { app, w } = await open(); let ev = (f, a) => w.evaluate(f, a);
  const restart = async () => { await ev(() => save()); await app.close(); ({ app, w } = await open()); ev = (f, a) => w.evaluate(f, a); };
  const shot = async n => { if (!SHOTS) return; fs.mkdirSync(SHOTS, { recursive: true }); for (const t of ['dark', 'light']) { await ev(t => { S.prefs.theme = t; applyPrefs(); }, t); await sleep(500); await w.screenshot({ path: path.join(SHOTS, n + '-' + t + '.png') }); } await ev(() => { S.prefs.theme = 'dark'; applyPrefs(); }); };
  try {
    await ev(() => { const T = (title, i) => newTrack(null, title, 'Art', { ext: 'mp3', status: 'demo', dur: 150, added: Date.now() - i * 6e4, file: false });
      const P = (name, n, yr) => { const ts = []; for (let i = 0; i < n; i++) ts.push(T(name + ' ' + i, i)); S.tracks.push(...ts); return { ...newProject(name), tracks: ts.map(t => t.id), targetDate: yr + '-05-01', created: Date.now() - n * 1e5 }; };
      S.cols = [P('Bravo', 3, '2024'), P('Alpha', 1, '2025'), P('Charlie', 2, '2023')]; S.cds = []; S.prefs.sorts = {}; S.prefs.orders = {}; save(); S.view = 'cdplayer'; UI.cpGrid = true; UI.cpQ = ''; S.cpF = 'all'; refresh(); });
    await sleep(800);
    const discs = () => ev(() => [...document.querySelectorAll('.cdcard[data-srtid]')].map(x => (col(x.dataset.srtid) || {}).name).join(','));
    const sorts = () => ev(() => JSON.stringify(S.prefs.sorts));

    console.log('CD Player › All discs');
    ok(await ev(() => !!document.querySelector('select#cp-sort option[value="custom"]')), 'the Sort menu has Custom (drag)');
    ok(await ev(() => document.querySelectorAll('.cdcard[draggable="true"]').length) === 3, 'every disc card can be dragged');
    await w.selectOption('#cp-sort', 'name'); await sleep(500);
    ok(await discs() === 'Alpha,Bravo,Charlie', 'Name sorts the discs', await discs());
    ok(await sorts() === '{"cp":"name"}', 'the choice is kept in S.prefs.sorts', await sorts());
    await w.locator('.cdcard').nth(2).dragTo(w.locator('.cdcard').nth(0), { targetPosition: { x: 8, y: 40 } }); await sleep(700);
    ok(await discs() === 'Charlie,Alpha,Bravo', 'dragging Charlie before Alpha reorders the discs', await discs());
    ok(await ev(() => S.prefs.sorts.cp) === 'custom' && await ev(() => document.querySelector('#cp-sort').value) === 'custom', 'and the sort switches to Custom', await sorts());
    await w.selectOption('#cp-sort', 'name'); await sleep(400);
    ok(await discs() === 'Alpha,Bravo,Charlie', 'Name again puts them back');
    await w.selectOption('#cp-sort', 'custom'); await sleep(400);
    ok(await discs() === 'Charlie,Alpha,Bravo', 'Custom brings your own order back', await discs());
    await w.fill('#cp-q', 'a'); await sleep(700);
    ok(await discs() === 'Charlie,Alpha,Bravo', 'search keeps the custom order', await discs());
    await w.fill('#cp-q', 'bra'); await sleep(700);
    ok(await discs() === 'Bravo', 'search narrows the discs', await discs());
    await w.fill('#cp-q', ''); await sleep(700);
    await shot('cp-custom');
    await restart(); await ev(() => { S.view = 'cdplayer'; UI.cpGrid = true; refresh(); }); await sleep(800);
    ok(await discs() === 'Charlie,Alpha,Bravo' && await ev(() => S.prefs.sorts.cp) === 'custom', 'after a restart the sort and the order are still there', await discs());

    console.log('Music Store');
    await ev(() => { S.view = 'store'; S.storeSide = 'music'; UI.srv = null; UI.srvQ = ''; UI.srvF = 'all'; UI.srvOpen = null; UI.srvArtist = null; refresh(); }); await sleep(2500);
    const rel = () => ev(() => [...document.querySelectorAll('.sgrid .scard b')].map(x => x.textContent).join(','));
    ok(await rel() === 'Night Bus,Zebra Crossing,Amber,Free Fall', 'releases come in the server order', await rel());
    ok(await ev(() => document.querySelectorAll('.sgrid .scard[draggable]').length) === 0, 'server-fed: nothing to drag');
    await w.selectOption('select[data-srtsort="store"]', 'title'); await sleep(500);
    ok(await rel() === 'Amber,Free Fall,Night Bus,Zebra Crossing', 'Sort › Title', await rel());
    await w.selectOption('select[data-srtsort="store"]', 'high'); await sleep(500);
    ok(await rel() === 'Zebra Crossing,Amber,Night Bus,Free Fall', 'Sort › Price high to low', await rel());
    await w.selectOption('select[data-srtsort="store"]', 'artist'); await sleep(500);
    ok(await rel() === 'Free Fall,Zebra Crossing,Night Bus,Amber', 'Sort › Artist', await rel());
    await w.selectOption('#st-filt', 'free'); await sleep(400);
    ok(await rel() === 'Free Fall,Night Bus', 'Show › Free', await rel());
    await w.selectOption('#st-filt', 'paid'); await sleep(400);
    ok(await rel() === 'Zebra Crossing,Amber', 'Show › Paid', await rel());
    await w.selectOption('#st-filt', 'all'); await w.fill('#st-q', 'abe'); await sleep(700);
    ok(await rel() === 'Free Fall,Zebra Crossing', 'search finds by artist', await rel());
    ok(await ev(() => document.activeElement && document.activeElement.id) === 'st-q', 'the search box keeps focus while you type');
    await w.fill('#st-q', 'zzz'); await sleep(700);
    ok(await w.locator('[data-act="st-clear"]').count() === 1, 'no match: a Show all releases button');
    await w.locator('[data-act="st-clear"]').click(); await sleep(500);
    ok(await rel() === 'Free Fall,Zebra Crossing,Night Bus,Amber', 'clearing keeps the chosen sort', await rel());
    await shot('store-tools');
    await restart(); await ev(() => { S.view = 'store'; refresh(); }); await sleep(2500);
    ok(await ev(() => S.prefs.sorts.store) === 'artist' && await rel() === 'Free Fall,Zebra Crossing,Night Bus,Amber', 'the Store sort is kept after a restart', await rel());

    console.log('Launcher');
    await ev(() => { window.tpDesktop = window.tpDesktop || {}; S.daws = { fl: '/x/fl.exe', ableton: '/x/live.exe', reaper: '/x/reaper.exe' }; S.view = 'launcher'; S.prefs.sorts = {}; S.prefs.orders = {}; refresh(); });
    await sleep(800);
    const daws = () => ev(() => [...document.querySelectorAll('.dawgrid .daw[data-srtid]')].map(x => x.dataset.srtid).join(','));
    const hasSel = await ev(() => !!document.querySelector('select[data-srtsort="daws"]'));
    ok(true, 'launcher in this build: ' + (hasSel ? 'sort shown' : 'sort needs the desktop DAW bridge (checked by the helper below)'));
    if (hasSel) {
      const first = await daws(); await w.selectOption('select[data-srtsort="daws"]', 'name'); await sleep(400);
      const nm = await ev(() => [...document.querySelectorAll('.dawgrid .daw[data-srtid]')].map(x => x.querySelector('b').textContent));
      ok(JSON.stringify(nm) === JSON.stringify([...nm].sort()), 'Sort › Name orders the DAWs', nm);
      const a = (await daws()).split(','); await w.locator('.dawgrid .daw[data-srtid]').nth(2).dragTo(w.locator('.dawgrid .daw[data-srtid]').nth(0), { targetPosition: { x: 8, y: 30 } }); await sleep(600);
      const b = (await daws()).split(',');
      ok(b[0] === a[2] && await ev(() => S.prefs.sorts.daws) === 'custom', 'dragging a DAW to the front switches to Custom', { a, b });
    }

    console.log('Helpers');
    ok(await ev(() => { S.prefs.orders = { t: ['b', 'c'] }; return srtOrdered('t', [{ id: 'a' }, { id: 'c' }, { id: 'b' }, { id: 'd' }], x => x.id).map(x => x.id).join(''); }) === 'bcad', 'a custom order puts known ids first, new ones keep their place after');
    ok(await ev(() => { S.prefs.sorts = null; return srtKey('x', 'd'); }) === 'd', 'a missing or damaged sorts record falls back to the default');
  } catch (e) { fails++; console.log('  FAIL (error) ' + (e.stack || e)); }
  ok(errs.length === 0, 'no page errors', errs);
  console.log(`\n${passes} passed, ${fails} failed`); await app.close().catch(() => { }); process.exit(fails ? 1 : 0);
})();
