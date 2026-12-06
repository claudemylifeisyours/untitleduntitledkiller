// Ctrl + scroll wheel switches sidebar pages (bh-wheelnav), end to end in the real Electron app with real wheel events: next / previous page
// from over the main content, one notch = one page, wrap-around, hidden items skipped, standing down over the Creator canvas (where Ctrl+wheel
// zooms), the setting off, and the setting surviving a reload.
// Run (Linux):  xvfb-run -a node desktop/test/wheel-nav.e2e.js
// Env: ELECTRON (electron binary), PLAYWRIGHT (module path), COMPASS_CFG (optional app data folder used as XDG_CONFIG_HOME). Build first: cd desktop && node make-page.js
const path = require('path');
const { _electron } = require(process.env.PLAYWRIGHT || 'playwright');
const D = path.join(__dirname, '..'), sleep = ms => new Promise(r => setTimeout(r, ms));
const EXE = process.env.ELECTRON || path.join(D, 'node_modules/electron/dist/electron');
let fails = 0, passes = 0; const ok = (cond, what, info) => { if (cond) { passes++; console.log('  ok  ' + what); } else { fails++; console.log('  FAIL ' + what + (info !== undefined ? '  ' + JSON.stringify(info).slice(0, 600) : '')); } };
(async () => {
  const app = await _electron.launch({ executablePath: EXE, args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', D], cwd: D, env: { ...process.env, ...(process.env.COMPASS_CFG ? { XDG_CONFIG_HOME: process.env.COMPASS_CFG } : {}) } });
  const w = await app.firstWindow(), errs = []; w.on('pageerror', e => errs.push(String(e.stack || e.message).slice(0, 400)));
  await w.setViewportSize({ width: 1500, height: 900 }).catch(() => { }); await sleep(6000);
  const ev = (f, a) => w.evaluate(f, a), M = w.mouse, K = w.keyboard;
  const view = () => ev(() => S.view), order = () => ev(() => [...$$('#side .snav .navbtn')].map(b => b.dataset.view));
  const go = async v => { await ev(v => { S.prefs.wheelNav = true; act('nav', { dataset: { view: v } }); }, v); await sleep(500); };
  /* one wheel notch with Ctrl held, over (x, y); then wait out the cooldown */
  const notch = async (dy, x = 800, y = 450) => { await M.move(x, y); await K.down('Control'); await M.wheel(0, dy); await sleep(60); await K.up('Control'); await sleep(350); };
  try {
    await ev(() => { Reflect.deleteProperty(S, 'navOrder'); Reflect.deleteProperty(S, 'navVis'); S.prefs.wheelNav = true; save(); refresh(); }); await sleep(500);
    const o = await order(); ok(o.length >= 5 && o[0] === 'library' && !o.includes('settings'), 'the sidebar lists its pages', o);
    await go('library'); await sleep(300);
    console.log('Next and previous');
    await notch(100); ok(await view() === o[1], 'Ctrl+wheel down goes to the next page, from over the main content', await view());
    await notch(100); ok(await view() === o[2], '... and the next again', await view());
    await notch(-100); ok(await view() === o[1], 'Ctrl+wheel up goes to the previous page', await view());
    ok(await ev(() => $('#side .navbtn.on') && $('#side .navbtn.on').dataset.view) === o[1], 'the sidebar highlight follows');
    console.log('One notch, one page');
    /* three notches in the same tick (a free-spinning wheel), dispatched on the main area */
    await ev(() => { const m = $('#main'); for (let i = 0; i < 3; i++) m.dispatchEvent(new WheelEvent('wheel', { deltaY: 100, ctrlKey: true, bubbles: true, cancelable: true })); }); await sleep(500);
    ok(await view() === o[2], 'a quick burst of three notches moves one page only', await view());
    const v1 = await view(); await K.down('Control'); for (let i = 0; i < 3; i++) { await M.wheel(0, 8); await sleep(10); } await K.up('Control'); await sleep(400);
    ok(await view() === v1, 'small trackpad-like deltas below one notch do not move', await view());
    console.log('Wrap-around');
    await go(o[o.length - 1]); await notch(100, 100, 450); ok(await view() === o[0], 'down from the last page wraps to the first', await view());
    await notch(-100, 100, 450); ok(await view() === o[o.length - 1], 'up from the first page wraps to the last', await view());
    console.log('Hidden items');
    await ev(() => { S.navVis = { launcher: false, cdplayer: true }; save(); refresh(); }); await sleep(500);
    const o2 = await order(); ok(!o2.includes('launcher') && o2.includes('cdplayer'), 'Launcher is hidden from the menu', o2);
    await go('cdplayer'); await notch(100); ok(await view() === o2[o2.indexOf('cdplayer') + 1] && await view() !== 'launcher', 'down from CD Player skips the hidden Launcher', await view());
    await notch(-100); ok(await view() === 'cdplayer', 'and up comes back', await view());
    await ev(() => { S.navOrder = ['settings', 'library']; save(); refresh(); }); await sleep(500);
    const o3 = await order(); await go(o3[0]); await notch(100); ok(await view() === o3[1], 'it follows a reordered menu', { o3, v: await view() });
    await ev(() => { Reflect.deleteProperty(S, 'navOrder'); Reflect.deleteProperty(S, 'navVis'); save(); refresh(); }); await sleep(500);
    console.log('Creator canvas');
    const cvOk = await ev(async () => { const c = newProject('Wheel Test'); S.cols.push(c); save(); S.prefs.uiMode = 'advanced'; S.prefs.uiModeBy = {}; S.cd.lock = false; S.cd.view = '2d'; act('nav', { dataset: { view: 'cd' } }); await new Promise(r => setTimeout(r, 700)); cdOpenTab(c.id, false); await new Promise(r => setTimeout(r, 1500)); if (S.cd.view !== '2d') cdAct('cd-view', { dataset: { k: '2d' } }); await new Promise(r => setTimeout(r, 600)); return S.view; });
    ok(cvOk === 'cd', 'the Creator is open', cvOk);
    const cb = await w.locator('#cd2d').boundingBox().catch(() => null); ok(!!cb, 'the Creator canvas is showing');
    if (cb) { await notch(100, cb.x + cb.width / 2, cb.y + cb.height / 2);
      ok(await view() === 'cd', 'Ctrl+wheel over the canvas zooms and does not change the page', await view()); }
    const side = await w.locator('#side .navbtn').first().boundingBox(); await notch(100, side.x + side.width / 2, side.y + side.height / 2);
    ok(await view() !== 'cd', 'but over the sidebar it does change the page', await view());
    console.log('Setting');
    await go('library'); await ev(() => { S.prefs.wheelNav = false; save(); }); await notch(100); ok(await view() === 'library', 'with the setting off, Ctrl+wheel changes nothing', await view());
    await ev(() => act('nav', { dataset: { view: 'settings' } })); await sleep(600);
    ok(await ev(() => !!$('#set-sidebar [data-k="wheelNav"][aria-checked="false"]')), 'Settings › Sidebar shows the switch, off');
    await w.locator('#set-sidebar [data-k="wheelNav"]').click(); await sleep(300);
    ok(await ev(() => S.prefs.wheelNav === true), 'clicking it turns it on');
    await w.locator('#set-sidebar [data-k="wheelNav"]').click(); await sleep(300);
    ok(await ev(() => S.prefs.wheelNav === false), 'and off again');
    await sleep(400); await w.reload(); await sleep(6000);
    ok(await ev(() => S.prefs.wheelNav === false), 'the setting survives a reload (off)');
    await ev(() => { act('nav', { dataset: { view: 'library' } }); }); await sleep(300); await notch(100); ok(await view() === 'library', 'still off after the reload', await view());
    await ev(() => { S.prefs.wheelNav = true; save(); }); await sleep(400); await w.reload(); await sleep(6000);
    ok(await ev(() => S.prefs.wheelNav !== false), 'the setting survives a reload (on)');
    await ev(() => act('nav', { dataset: { view: 'library' } })); await sleep(300);
    await notch(100); ok(await view() !== 'library', 'and works after the reload', await view());
    ok(errs.length === 0, 'no page errors', errs);
  } catch (e) { fails++; console.log('  FAIL threw ' + (e.stack || e)); }
  console.log(`\n${passes} passed, ${fails} failed`); await app.close(); process.exit(fails ? 1 : 0);
})();
