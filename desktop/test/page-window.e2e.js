// Sidebar pages in their own windows (bh-pagewin), end to end in the real Electron app: the Library and Messages (view 'social') each open from the
// sidebar button's right-click menu in a window of their own; one library (a rename in the window shows in the main window and is saved; a rename in
// the main window reaches the window); play in the window plays in the main window (no audio in the window); the page leaves the sidebar while
// its window is open; the window may only call what it is allowed to; closing the window (and the menu's Put it back) returns the page; open windows
// and their size come back after a restart.
// Run (Linux):  xvfb-run -a node desktop/test/page-window.e2e.js
// Env: ELECTRON, PLAYWRIGHT, COMPASS_CFG (a copy of an app data folder: used as XDG_CONFIG_HOME, must contain "Tamed Player"), SHOTS (screenshots, optional).
// Build first: cd desktop && node make-page.js
const path = require('path'), fs = require('fs');
const { _electron } = require(process.env.PLAYWRIGHT || 'playwright');
const D = path.join(__dirname, '..'), SHOTS = process.env.SHOTS || '', sleep = ms => new Promise(r => setTimeout(r, ms));
const EXE = process.env.ELECTRON || path.join(D, 'node_modules/electron/dist/electron');
const CFG = process.env.COMPASS_CFG, STATE = CFG ? path.join(CFG, 'Tamed Player', 'pagewin.json') : '';
let fails = 0, passes = 0; const ok = (cond, what, info) => { if (cond) { passes++; console.log('  ok  ' + what); } else { fails++; console.log('  FAIL ' + what + (info !== undefined ? '  ' + JSON.stringify(info) : '')); } };
const launch = () => _electron.launch({ executablePath: EXE, args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', D], cwd: D, env: { ...process.env, ...(CFG ? { XDG_CONFIG_HOME: CFG } : {}) } });
const errs = [], watch = (p, who) => p.on('pageerror', e => errs.push(who + ': ' + String(e.stack || e.message).slice(0, 400)));
const shot = async (p, n) => { if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await p.screenshot({ path: path.join(SHOTS, n + '.png') }); } };
const kidWins = app => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().filter(b => /pagewin=/.test(b.webContents.getURL())).map(b => ({ title: b.getTitle(), url: b.webContents.getURL(), bounds: b.getBounds() })));
const menuItem = (p, label) => p.locator('#ctx .ctx-i', { hasText: label }).first();
async function openFrom(app, w, view) {
  const p = app.waitForEvent('window', { timeout: 20000 });
  await w.locator(`#side .navbtn[data-view="${view}"]`).click({ button: 'right' }); await sleep(250);
  await menuItem(w, 'Open in its own window').click();
  const c = await p; watch(c, view + ' window'); await c.waitForFunction(() => typeof CDW !== 'undefined' && CDW.ready, null, { timeout: 30000 }); await sleep(1200); return c;
}
(async () => {
  let app = await launch(), w = await app.firstWindow(); watch(w, 'main');
  await sleep(6000);
  const ev = (f, a) => w.evaluate(f, a);
  try {
    ok(await ev(() => S.tracks.length > 1 && pwOk() && !CDW.child), 'there are songs, and the desktop bridge for windows');
    const TID = await ev(() => S.tracks[0].id), T2 = await ev(() => S.tracks[1].id);
    for (const view of ['library', 'social']) {
      console.log('Opening ' + view);
      await ev(v => { act('nav', { dataset: { view: 'settings' } }); }, view); await sleep(400);
      ok(await w.locator(`#side .navbtn[data-view="${view}"]`).count() === 1, 'the sidebar has the page first');
      const c = await openFrom(app, w, view), cev = (f, a) => c.evaluate(f, a);
      const k = await kidWins(app);
      ok(k.length === 1 && /pagewin=/.test(k[0].url) && k[0].title.endsWith('– Compass Music Player'), 'the window opens, titled for its page', k);
      ok(await w.locator(`#side .navbtn[data-view="${view}"]`).count() === 0, 'the page leaves the sidebar');
      ok(await cev(v => CDW.page === v && S.view === v && !!$('#main') && getComputedStyle($('#side')).display === 'none' && getComputedStyle($('#bar')).display === 'none' && !!$('#pwbar'), view), 'the window shows only that page (no sidebar, no player bar), with its own bar');
      ok(await cev(() => !tpDesktop.cdwin.child && tpDesktop.pagewin.view !== ''), 'it knows it is a page window');
      if (SHOTS) for (const th of ['dark', 'light']) { await ev(t => { S.prefs.theme = t; applyPrefs(); save(); }, th); await sleep(900); await shot(c, 'pagewin-' + view + '-' + th); }
      ok(await cev(() => document.documentElement.dataset.theme) === 'light' || !SHOTS, 'the theme the main window sets reaches the window');
      await ev(() => { S.prefs.theme = 'dark'; applyPrefs(); save(); }); await sleep(600);
      /* what it may call: the read-only version call works, a main-window-only call is refused, an unlisted relay channel is refused */
      ok(await cev(async () => { const r = []; try { await tpDesktop.relaunch(); r.push('relaunch ran'); } catch (e) { r.push(/Not allowed/.test(e.message)); } try { await tpDesktop.gpu.set('saving'); r.push('gpu ran'); } catch (e) { r.push(/Not allowed/.test(e.message)); } try { await tpDesktop.checkForUpdates(false); r.push('updates ran'); } catch (e) { r.push(/Not allowed/.test(e.message)); } return r.every(x => x === true) && !!tpDesktop.version; }), 'the window cannot restart, change graphics or check updates; it has the app version');
      ok(await cev(async () => { try { const r = await tpDesktop.pathsExist(['/definitely/not/here']); return Array.isArray(r) && r[0] === false; } catch (e) { return String(e.message); } }), 'a listed read-only call works through the relay');
      ok(await cev(async () => { try { await tpDesktop.account.signOut(); return false; } catch (e) { return /Not allowed/.test(e.message); } }), 'signing out is not relayed');
      /* one library */
      await cev(() => { window.__writes = 0; const si = Storage.prototype.setItem; Storage.prototype.setItem = function (k) { if (k === KEY) window.__writes++; return si.apply(this, arguments); }; });
      await cev(t => { trk(t).title = 'Renamed in window'; save(); }, TID); await sleep(1100);
      ok(await ev(t => trk(t).title, TID) === 'Renamed in window', 'a rename in the window shows in the main window');
      ok(await ev(t => JSON.parse(localStorage.getItem(KEY)).tracks.find(x => x.id === t).title, TID) === 'Renamed in window', 'and is saved');
      await ev(t => { trk(t).title = 'Renamed in main'; save(); }, TID); await sleep(1100);
      ok(await cev(t => trk(t).title, TID) === 'Renamed in main', 'a rename in the main window reaches the window');
      ok(await cev(() => window.__writes) === 0, 'the window never writes storage');
      /* playback stays in the main window */
      await cev(t => playTrack(t, [t]), T2); await sleep(1200);
      const ms = await ev(() => ({ cur: S.cur, playing: S.playing }));
      ok(ms.cur === T2 && ms.playing, "play in the window plays in the main window", ms);
      ok(await cev(() => S.cur && S.playing && players.every(p => !p.getAttribute('src'))), 'the window shows it playing, with no audio of its own');
      await cev(() => toggle()); await sleep(900);
      ok(await ev(() => !S.playing), "pause in the window pauses the main window's player");
      /* going elsewhere opens in the main window; the window stays on its page */
      await cev(() => { S.view = 'store'; refresh(); }); await sleep(900);
      ok(await cev(v => S.view === v, view) && await ev(() => S.view === 'store'), 'a link to another page opens it in the main window', await ev(() => S.view));
      /* docking another page in the window */
      await cev(() => popOut('settings')); await sleep(500); await cev(() => popDock('settings', 'side')); await sleep(700);
      ok(await cev(() => popOn('settings') && !!popEl('settings') && S.popouts.settings.dock === 'side') && await ev(() => !S.popouts || !S.popouts.settings), 'another page docks in the window, and not in the main window');
      await shot(c, 'pagewin-' + view + '-docked-dark');
      /* the sidebar's menu knows */
      await w.locator('#side .snav').click({ button: 'right', position: { x: 10, y: 4 } }).catch(() => { }); await sleep(250);
      ok(await menuItem(w, 'Put windowed pages back').count() === 1, 'the sidebar menu offers to put windowed pages back'); await w.keyboard.press('Escape'); await sleep(150);
      /* closing returns the page */
      const gone = c.waitForEvent('close', { timeout: 15000 }); await app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows().find(b => /pagewin=/.test(b.webContents.getURL())).close(); }); await gone; await sleep(1200);
      ok((await kidWins(app)).length === 0 && await w.locator(`#side .navbtn[data-view="${view}"]`).count() === 1, 'closing the window puts the page back in the sidebar');
      ok(await ev(t => trk(t).title, TID) === 'Renamed in main', 'with the library as it was');
    }
    console.log('Put it back, bounds, and a restart');
    let c = await openFrom(app, w, 'library');
    await app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows().find(b => /pagewin=/.test(b.webContents.getURL())).setBounds({ x: 40, y: 40, width: 900, height: 640 }); }); await sleep(1000);
    await shot(c, 'pagewin-library-sized');
    let gone = c.waitForEvent('close', { timeout: 15000 }); await c.locator('#pwbar [data-act="cdw-back"]').click(); await gone; await sleep(1200);
    ok(await w.locator('#side .navbtn[data-view="library"]').count() === 1, 'Put it back in the window bar returns the page');
    c = await openFrom(app, w, 'library'); await sleep(600);
    ok(await app.evaluate(({ BrowserWindow }) => { const b = BrowserWindow.getAllWindows().find(x => /pagewin=/.test(x.webContents.getURL())).getBounds(); return b.width === 900 && b.height === 640; }), 'the window opens at the size it had');
    await c.evaluate(() => { popOut('cdplayer'); popDock('cdplayer', 'lside'); }); await sleep(900);
    await app.close(); app = null; await sleep(500);
    ok(!STATE || (JSON.parse(fs.readFileSync(STATE, 'utf8')).open || []).includes('library'), 'the open window is remembered');
    app = await launch(); w = await app.firstWindow(); watch(w, 'main (restart)'); await sleep(9000);
    const k2 = await kidWins(app);
    ok(k2.length === 1 && /pagewin=library/.test(k2[0].url) && k2[0].bounds.width === 900, 'after a restart the window is open again, same size', k2);
    ok(await w.locator('#side .navbtn[data-view="library"]').count() === 0, 'and the Library is out of the sidebar');
    const pages = app.windows(); const c2 = pages.find(p => /pagewin=library/.test(p.url())); await c2.waitForFunction(() => CDW.ready, null, { timeout: 20000 }); await sleep(800);
    ok(await c2.evaluate(() => popOn('cdplayer') && S.popouts.cdplayer.dock === 'lside'), 'its docked page comes back too');
    ok(errs.length === 0, 'no page errors in any window', errs);
  } catch (e) { fails++; console.log('  FAIL ' + (e.stack || e)); }
  finally { if (app) await app.close().catch(() => { }); }
  console.log(`\n${passes} passed, ${fails} failed`); process.exit(fails ? 1 : 0);
})();
