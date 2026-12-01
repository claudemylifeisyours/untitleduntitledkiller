// The Library's two tabs (Projects, Albums) can be swapped, and the first one is the tab the Library opens on, end to end in the
// real Electron app: dragging one tab onto the other swaps them (the drag is not a click: the open tab stays), a tap still switches
// tabs, the order is kept after a restart and decides the tab shown at launch (not the last one used), and Settings › Library opens
// on sets the order too.
// Run (Linux):  xvfb-run -a -s "-screen 0 1600x1000x24" node desktop/test/library-order.e2e.js     Build first: cd desktop && node make-page.js
// Env: COMPASS_CFG (an app data folder, used as XDG_CONFIG_HOME), ELECTRON, PLAYWRIGHT as in cd-creator.e2e.js.
const path = require('path');
const { _electron } = require(process.env.PLAYWRIGHT || 'playwright');
const D = path.join(__dirname, '..'), sleep = ms => new Promise(r => setTimeout(r, ms));
const EXE = process.env.ELECTRON || path.join(D, 'node_modules/electron/dist/electron');
let fails = 0, passes = 0; const ok = (cond, what, info) => { if (cond) { passes++; console.log('  ok  ' + what); } else { fails++; console.log('  FAIL ' + what + (info !== undefined ? '  ' + JSON.stringify(info).slice(0, 600) : '')); } };
const launch = () => _electron.launch({ executablePath: EXE, args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', D], cwd: D, env: { ...process.env, ...(process.env.COMPASS_CFG ? { XDG_CONFIG_HOME: process.env.COMPASS_CFG } : {}) } });
const errs = [];
async function open() {
  const app = await launch(), w = await app.firstWindow();
  w.on('pageerror', e => errs.push(String(e.stack || e.message).slice(0, 500)));
  await w.setViewportSize({ width: 1500, height: 900 }).catch(() => { }); await sleep(6000); return { app, w };
}
(async () => {
  let { app, w } = await open(); let ev = (f, a) => w.evaluate(f, a);
  const order = () => ev(() => [...document.querySelectorAll('.lib-order button[data-k]')].map(b => b.dataset.k).join(','));
  const restart = async () => { await ev(() => save()); await app.close(); ({ app, w } = await open()); ev = (f, a) => w.evaluate(f, a); };
  const center = async sel => { const b = await w.locator(sel).boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };
  try {
    console.log('Fresh start');
    ok(await ev(() => S.prefs.libFirst) === 'projects' && await ev(() => S.libTab) === 'projects', 'Projects comes first by default and the Library opens on it', await ev(() => [S.prefs.libFirst, S.libTab]));
    await ev(() => { S.view = 'library'; S.libTab = 'projects'; refresh(); }); await sleep(500);
    ok(await order() === 'projects,mine', 'the tabs read Projects, Albums', await order());

    console.log('Drag Albums onto Projects');
    const a = await center('.lib-order button[data-k="mine"]'), p = await center('.lib-order button[data-k="projects"]');
    await w.mouse.move(a.x, a.y); await w.mouse.down();
    for (let i = 1; i <= 10; i++) { await w.mouse.move(a.x + (p.x - a.x) * i / 10, a.y); await sleep(30); }
    ok(await w.locator('.lib-order button.lt-drop[data-k="projects"]').count() === 1, 'Projects lights up as the drop spot');
    await w.mouse.up(); await sleep(600);
    ok(await ev(() => S.prefs.libFirst) === 'mine', 'Albums is first now', await ev(() => S.prefs.libFirst));
    ok(await order() === 'mine,projects', 'the tabs read Albums, Projects', await order());
    ok(await ev(() => S.libTab) === 'projects', 'the drag was not a click: Projects stays open', await ev(() => S.libTab));
    await w.locator('.lib-order button[data-k="mine"]').click(); await sleep(400);
    ok(await ev(() => S.libTab) === 'mine', 'a tap still switches tabs');
    await w.locator('.lib-order button[data-k="projects"]').click(); await sleep(400);
    ok(await ev(() => S.libTab) === 'projects' && await ev(() => S.prefs.libFirst) === 'mine', 'and back, without changing the order');

    console.log('Restart');
    await ev(() => { S.libTab = 'tracks'; refresh(); }); await restart();
    ok(await ev(() => S.libTab) === 'mine', 'the Library opens on Albums (the first tab), not the last tab used', await ev(() => S.libTab));
    await ev(() => { S.view = 'library'; refresh(); }); await sleep(500);
    ok(await order() === 'mine,projects', 'and still reads Albums, Projects', await order());

    console.log('Settings › Library opens on');
    await ev(() => { S.view = 'settings'; refresh(); }); await sleep(800);
    const sel = () => ev(() => { const b = document.querySelector('[data-act="pref-libfirst"].on'); return b && b.dataset.k; });
    ok(await sel() === 'mine', 'the setting shows Albums', await sel());
    await w.locator('[data-act="pref-libfirst"][data-k="projects"]').click(); await sleep(500);
    ok(await ev(() => S.prefs.libFirst) === 'projects', 'choosing Projects puts it first');
    await restart();
    ok(await ev(() => S.libTab) === 'projects', 'after a restart the Library opens on Projects', await ev(() => S.libTab));
    await ev(() => { S.view = 'library'; refresh(); }); await sleep(500);
    ok(await order() === 'projects,mine', 'and the tabs read Projects, Albums', await order());
  } catch (e) { fails++; console.log('  FAIL (error) ' + (e.stack || e)); }
  ok(errs.length === 0, 'no page errors', errs);
  console.log(`\n${passes} passed, ${fails} failed`); await app.close().catch(() => { }); process.exit(fails ? 1 : 0);
})();
