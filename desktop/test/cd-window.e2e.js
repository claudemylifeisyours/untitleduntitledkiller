// The CD Creator in its own window (bh-cdwin), end to end in the real Electron app with two windows: opening it from the Creator's
// tab bar, the sidebar's CD Creator item and the Window menu; the main window leaving the Creator; one library (a layer dragged and
// undone in the window shows in the main window's data and storage; edits in both windows at once all survive; the window never
// writes storage); play and pause in the window drive the main window's player (no audio in the window); size and place remembered;
// putting it back (undo history comes along); closing with unsaved Blending Options (Cancel, Revert changes, Save); Exit; quitting
// while it is open, then a restart.
// Run (Linux):  xvfb-run -a node desktop/test/cd-window.e2e.js
// Env: ELECTRON (electron binary), PLAYWRIGHT (module path), COMPASS_CFG (a copy of an app data folder holding at least one CD; used
// as XDG_CONFIG_HOME, so it must contain "Tamed Player"; the test changes it), SHOTS (folder for screenshots, optional).
// Build first: cd desktop && node make-page.js
const path = require('path'), fs = require('fs');
const { _electron } = require(process.env.PLAYWRIGHT || 'playwright');
const D = path.join(__dirname, '..'), SHOTS = process.env.SHOTS || '', sleep = ms => new Promise(r => setTimeout(r, ms));
const EXE = process.env.ELECTRON || path.join(D, 'node_modules/electron/dist/electron');
const CFG = process.env.COMPASS_CFG, WINFILE = CFG ? path.join(CFG, 'Tamed Player', 'cd-window.json') : '';
let fails = 0, passes = 0; const ok = (cond, what, info) => { if (cond) { passes++; console.log('  ok  ' + what); } else { fails++; console.log('  FAIL ' + what + (info !== undefined ? '  ' + JSON.stringify(info) : '')); } };
const launch = () => _electron.launch({ executablePath: EXE, args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', D], cwd: D, env: { ...process.env, ...(CFG ? { XDG_CONFIG_HOME: CFG } : {}) } });
const errs = [], watch = (p, who) => p.on('pageerror', e => errs.push(who + ': ' + String(e.stack || e.message).slice(0, 400)));
const shot = async (p, n) => { if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await p.screenshot({ path: path.join(SHOTS, n + '.png') }); } };
const wins = app => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().map(b => ({ title: b.getTitle(), bounds: b.getBounds(), visible: b.isVisible() })));
const cdWin = app => app.evaluate(({ BrowserWindow }) => { const b = BrowserWindow.getAllWindows().find(x => /^CD Creator/.test(x.getTitle())); return b ? { title: b.getTitle(), bounds: b.getBounds() } : null; });
async function child(app, open) { const p = app.waitForEvent('window', { timeout: 20000 }); await open(); const c = await p; watch(c, 'window'); await c.waitForFunction(() => typeof CDW !== 'undefined' && CDW.ready, null, { timeout: 30000 }); await sleep(800); return c; }
const menuItem = (p, label) => p.locator('#ctx .ctx-i', { hasText: label }).first();
(async () => {
  let app = await launch(), w = await app.firstWindow(); watch(w, 'main');
  await sleep(6000);
  const ev = (f, a) => w.evaluate(f, a);
  let c = null;
  try {
    ok(await ev(() => cdList().length > 0 && cdwOk() && !CDW.child), 'there is a CD to edit, and the desktop bridge for the window');
    const CID = await ev(async () => { const t = ms => new Promise(r => setTimeout(r, ms)); S.cd.tool = 'move'; S.prefs.uiMode = 'advanced'; S.prefs.uiModeBy = {}; S.cd.lock = false; act('nav', { dataset: { view: 'cd' } }); await t(800); cdOpenTab(cdList()[0].id, false) /* the CD, not a vinyl tab a previous run left open */; await t(1500); cdAct('cd-view', { dataset: { k: '2d' } }); await t(600); cdAct('cd-sheet', { dataset: { k: 'inside' } }); await t(300); return cdCol().id; });
    /* a layer made in the main window: its undo step must travel with the editor */
    const LID = await ev(async () => { const L = addLayer({ type: 'shape', shape: 'rect', color: '#3a7', w: 24, ar: 1, x: 40, y: 40, name: 'Window test' }); await new Promise(r => setTimeout(r, 900)); save(); return L.id; });
    const steps0 = await ev(() => { cdHist(); return H.stack.length; });
    ok(steps0 > 0, 'the main window has undo history for the CD', steps0);

    console.log('Opening it from the tab bar');
    const tb = await w.locator('.ps-docs').boundingBox();
    await w.mouse.click(tb.x + tb.width - 30, tb.y + tb.height / 2, { button: 'right' }); await sleep(200);
    ok(await menuItem(w, 'Open in its own window').count() === 1, 'right-clicking the tab bar offers "Open in its own window"');
    c = await child(app, () => menuItem(w, 'Open in its own window').click());
    const cev = (f, a) => c.evaluate(f, a);
    const cw = await cdWin(app);
    ok(cw && cw.title === 'CD Creator – Compass Music Player', 'the window is titled "CD Creator – Compass Music Player"', cw);
    ok(await ev(() => S.view !== 'cd' && CDW.on && !$('#ps')), 'the main window leaves the CD Creator', await ev(() => S.view));
    ok(await cev(() => S.view === 'cd' && !!$('#ps') && CDW.child), 'the window shows the CD Creator');
    ok(await cev(id => cdCol().id === id, CID), 'with the same CD open');
    ok(await cev(() => getComputedStyle($('#side')).display === 'none' && getComputedStyle($('#bar')).display === 'none'), 'without the sidebar and the player bar');
    ok(await cev(() => { cdHist(); return H.stack.length; }) === steps0, 'the undo history came along', await cev(() => H.stack.length));
    await cev(() => { window.__writes = 0; const si = Storage.prototype.setItem; Storage.prototype.setItem = function (k) { if (k === KEY) window.__writes++; return si.apply(this, arguments); }; });
    await shot(c, 'cdwin-window'); await shot(w, 'cdwin-main-while-open');

    console.log('One library');
    await cev(() => { cdAct('cd-view', { dataset: { k: '2d' } }); cdAct('cd-sheet', { dataset: { k: 'inside' } }); }); await sleep(600);
    const ctr = id => cev(id => { const L = findLayer(id).L, r = $('#cd2d').getBoundingClientRect(), p = UI.p2d; return [r.left + (L.x + BLEED) * p, r.top + (L.y + BLEED) * p, L.x, L.y]; }, id);
    const [x0, y0, lx0] = await ctr(LID);
    await c.mouse.move(x0, y0); await c.mouse.down(); await c.mouse.move(x0 + 60, y0 + 10, { steps: 8 }); await c.mouse.up(); await sleep(900);
    const lx1 = await cev(id => findLayer(id).L.x, LID);
    ok(lx1 > lx0 + 5, 'a layer dragged in the window moves', [lx0, lx1]);
    const mainL = () => ev(([cid, id]) => { for (const sd of sheetsOf(S.cd.designs[cid])) { const L = (sd.layers || []).find(l => l.id === id); if (L) return L; } return null; }, [CID, LID]);
    const storedL = () => ev(([cid, id]) => { const s = JSON.parse(localStorage.getItem(KEY)); for (const sd of sheetsOf(s.cd.designs[cid])) { const L = (sd.layers || []).find(l => l.id === id); if (L) return L; } return null; }, [CID, LID]);
    ok(Math.abs((await mainL()).x - lx1) < 1e-6, "the main window's library has the change", [(await mainL()).x, lx1]);
    ok(Math.abs((await storedL()).x - lx1) < 1e-6, 'and saved it', (await storedL()).x);
    await c.keyboard.press('Control+z'); await sleep(900);
    ok(Math.abs((await cev(id => findLayer(id).L.x, LID)) - lx0) < 1e-6 && Math.abs((await mainL()).x - lx0) < 1e-6, 'Ctrl+Z in the window undoes it, in both windows', [await cev(id => findLayer(id).L.x, LID), (await mainL()).x]);
    await c.keyboard.press('Control+Shift+z'); await sleep(900);
    ok(Math.abs((await mainL()).x - lx1) < 1e-6, 'Ctrl+Shift+Z redoes it');
    /* tabs, the workspace's panels and the Content Drawer, in the window */
    const other = await cev(() => { const open = cdTabs(cdCol()); const x = cdList().find(c => !open.includes(c.id) && !cdNoEdit(c)); /* a Store album's CD can't be opened for editing */ return x ? x.id : null; });
    if (other) { await cev(id => act('cd-tabopen', { dataset: { id } }), other); await sleep(900); ok(await ev(id => (S.cd.tabs || []).some(k => k.startsWith(id)), other), "a tab opened in the window is in the main window's tabs too"); await cev(id => act('cd-tabopen', { dataset: { id } }), CID); await sleep(700); }
    await c.locator('#psumenu [data-k="window"]').click(); await sleep(200);
    const hasHist = await cev(() => !!psuWhere('history')); await menuItem(c, 'History').click(); await sleep(700);
    ok((await cev(() => !!psuWhere('history'))) !== hasHist && (await ev(() => JSON.stringify(S.cd.ws))) === (await cev(() => JSON.stringify(S.cd.ws))), 'Window > History opens or closes a panel there, and the workspace is shared');
    if (!hasHist) { await c.locator('#psumenu [data-k="window"]').click(); await sleep(200); await menuItem(c, 'History').click(); await sleep(500); }
    await cev(() => dwOpen(true)); await sleep(700); /* the Creator has no drawer button of its own any more: the one Content Drawer opens (Ctrl+Space) */
    ok(await cev(() => $('#psdrawerp').classList.contains('open') && $$('#cdrgrid .cdr-a').length > 0), 'the Content Drawer opens in the window, with its assets');
    await cev(() => drwNewFolder(DRW.loc)); await sleep(300); await c.keyboard.press('Control+a'); await c.keyboard.type('Window folder'); await c.keyboard.press('Enter'); await sleep(900);
    ok(await ev(id => !!(col(id).drawer && col(id).drawer.folders.some(f => f.name === 'Window folder')), CID), "a drawer folder made in the window is in the main window's library");
    await shot(c, 'cdwin-window-drawer');
    await c.keyboard.press('Escape'); await cev(() => { if ($('#psdrawerp')) dwOpen(false); }); await sleep(300);
    /* both windows change things at once: a song title, a project's notes and its tags (the same project), a layer's name */
    const TID = await ev(() => S.tracks[0].id), P2 = await ev(() => S.cols.find(x => !isFolder(x)).id);
    await Promise.all([ev(([t, p]) => { trk(t).title = 'Main title edit'; col(p).desc = 'Main notes'; save(); }, [TID, P2]), cev(([id, p]) => { findLayer(id).L.name = 'Renamed in the window'; col(p).tags = ['window-tag']; save(); }, [LID, P2])]);
    await sleep(1200);
    const both = async (f, a) => [await ev(f, a), await cev(f, a)];
    ok((await both(t => trk(t).title, TID)).every(v => v === 'Main title edit'), "the main window's edit reaches the window", await both(t => trk(t).title, TID));
    ok((await mainL()).name === 'Renamed in the window' && (await cev(id => findLayer(id).L.name, LID)) === 'Renamed in the window', "the window's edit reaches the main window");
    ok((await both(p => col(p).desc + '|' + col(p).tags.join(), P2)).every(v => v === 'Main notes|window-tag'), 'two edits to the same project at once both survive', await both(p => col(p).desc + '|' + col(p).tags.join(), P2));
    ok(await ev(([t, p, id]) => { const s = JSON.parse(localStorage.getItem(KEY)); const cc = s.cols.find(x => x.id === p); return s.tracks.find(x => x.id === t).title === 'Main title edit' && cc.desc === 'Main notes' && cc.tags.join() === 'window-tag' && JSON.stringify(s.cd.designs).includes('Renamed in the window'); }, [TID, P2, LID]), 'all of it is in the saved library');
    ok(await cev(() => window.__writes) === 0, 'the window never writes the saved library itself (one owner)', await cev(() => window.__writes));

    console.log('Playback');
    ok(await cev(() => players.every(p => !p.getAttribute('src'))), 'the window has no audio loaded');
    ok(await c.locator('#pstools [data-act="vw-pp"], #pstools [data-act="vw-prev"], #pstools [data-act="vw-next"]').count() === 0, 'Advanced has no playback buttons in its tool column');
    const wasMode = await cev(() => edMode('cd')); await cev(() => { edModeSet('cd', 'simple'); refresh(); }); await sleep(1200);
    const pp = c.locator('#sxplay [data-act="cd-sx-pp"]');
    ok(await pp.count() === 1, "Simple's playback island has a play button");
    await pp.click(); await sleep(1500);
    const ms = await ev(() => ({ playing: S.playing, cur: S.cur, inCd: colTracks(col(S.cd.colId)).some(t => t.id === S.cur), loaded: audio.dataset.tid === S.cur }));
    ok(ms.playing && ms.inCd && ms.loaded, "play in the window starts the main window's player, on this CD", ms);
    ok(await cev(() => { const d = document.createElement('div'); d.innerHTML = ico('pause', 16); return S.playing && vwMine() && $('#sxplay [data-act="cd-sx-pp"]').innerHTML === d.innerHTML; }), 'the window shows it playing');
    await sleep(1200); ok(await cev(() => Engine.pos()) > 0.3 || !(await ev(() => audio.currentTime > 0.3)), 'and follows the time', [await cev(() => Engine.pos()), await ev(() => audio.currentTime)]);
    await pp.click(); await sleep(900);
    ok(await ev(() => !S.playing && audio.paused), "pause in the window pauses the main window's player");
    ok(await cev(() => !S.playing && players.every(p => !p.getAttribute('src'))), 'still no audio in the window');
    await cev(m => { edModeSet('cd', m); refresh(); }, wasMode); await sleep(1000);

    console.log('Size and place');
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find(x => /^CD Creator/.test(x.getTitle())).setBounds({ x: 70, y: 50, width: 1120, height: 730 })); await sleep(1000);
    let saved = null; try { saved = JSON.parse(fs.readFileSync(WINFILE, 'utf8')); } catch (e) { }
    ok(saved && saved.width === 1120 && saved.height === 730 && saved.x === 70 && saved.y === 50, 'the size and place are written down', saved);

    console.log('Putting it back (Window menu)');
    await c.locator('#psumenu [data-k="window"]').click(); await sleep(200);
    ok(await menuItem(c, 'Put it back in Compass Music Player').count() === 1, 'the Window menu offers "Put it back in Compass Music Player"');
    let gone = c.waitForEvent('close', { timeout: 15000 }); await menuItem(c, 'Put it back in Compass Music Player').click(); await gone; await sleep(1200);
    ok(!(await cdWin(app)), 'the window closes');
    ok(await ev(() => S.view === 'cd' && !CDW.on && !!$('#ps')), 'the main window opens the CD Creator again');
    ok(await ev(id => cdCol().id === id, CID), 'on the same CD');
    const steps1 = await ev(() => { cdHist(); return H.stack.length; });
    ok(steps1 > steps0, "the window's undo steps came back", [steps0, steps1]);
    await w.locator('#psumenu [data-k="edit"]').click(); await sleep(150); await menuItem(w, 'Undo').click(); await sleep(700);
    ok((await mainL()).name === 'Window test' && (await ev(() => H.stack.length)) === steps1 - 1, "Undo in the main window steps back through them (the window's rename is undone)", [(await mainL()).name, await ev(() => H.stack.length), steps1]);
    await shot(w, 'cdwin-main-after-putback');

    console.log('Opening it from the sidebar');
    if (!(await ev(() => navShown('cd')))) { await w.locator('#side .navbtn').first().click({ button: 'right' }); await sleep(150); await menuItem(w, 'Creator').click(); await sleep(400); }
    ok(await w.locator('#side .navbtn[data-view="cd"]').count() === 1, 'CD Creator is in the sidebar menu');
    await w.locator('#side .navbtn[data-view="cd"]').click({ button: 'right' }); await sleep(200);
    const labels = await w.locator('#ctx .ctx-i, #ctx .ctx-head').allInnerTexts();
    ok(labels[0] === 'Open in its own window' && labels.some(l => /^show in menu$/i.test(l)), 'right-clicking CD Creator offers it above the menu checkboxes', labels.slice(0, 3));
    c = await child(app, () => menuItem(w, 'Open in its own window').click());
    const b2 = (await cdWin(app)).bounds;
    ok(b2.width === 1120 && b2.height === 730 && b2.x === 70 && b2.y === 50, 'it opens at the remembered size and place', b2);
    await w.locator('#side .navbtn[data-view="cd"]').click(); await sleep(800);
    ok(await ev(() => S.view !== 'cd' && !$('#ps')), 'clicking CD Creator in the main window brings the window forward instead');
    ok((await app.evaluate(({ BrowserWindow }) => { const f = BrowserWindow.getFocusedWindow(); return f && f.getTitle(); })) !== 'Compass Music Player', 'and the window has the focus');
    await w.locator('#side .navbtn[data-view="cd"]').click({ button: 'right' }); await sleep(200);
    ok(await menuItem(w, 'Show its window').count() === 1 && await menuItem(w, 'Put it back in Compass Music Player').count() === 1, 'while it is open: "Show its window" and "Put it back in Compass Music Player"');
    gone = c.waitForEvent('close', { timeout: 15000 }); await menuItem(w, 'Put it back in Compass Music Player').click(); await gone; await sleep(1200);
    ok(!(await cdWin(app)) && await ev(() => S.view === 'cd' && !!$('#ps')), "Put it back from the main window's menu: the window closes and the CD Creator opens here");
    c = await child(app, () => ev(() => act('cdw-open', { dataset: {} })));

    console.log('Closing it with unsaved changes');
    await c.evaluate(id => { const f = findLayer(id); S.cd.sheet = f.sheet; cdPick(f.sheet, [id]); renderCdPanel(); act('cd-lstyle', { dataset: {} }); }, LID); await sleep(500);
    const op0 = await cev(id => findLayer(id).L.op ?? 1, LID);
    await cev(id => { const L = findLayer(id).L; L.op = 0.25; save(); cdDirty(); }, LID); await sleep(600);
    ok(await cev(() => UI.modal && UI.modal.kind === 'lstyle'), 'Blending Options is open with a change');
    const closeIt = () => app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows().find(x => /^CD Creator/.test(x.getTitle())).close(); });
    await closeIt(); await sleep(800);
    ok(await c.locator('#modal [data-act="cdw-save"]').count() === 1 && await c.locator('#modal [data-act="cdw-revert"]').count() === 1, 'closing asks: Save, Revert changes or Cancel');
    await shot(c, 'cdwin-close-prompt');
    await c.locator('#modal [data-act="close-modal"]', { hasText: 'Cancel' }).click(); await sleep(600);
    ok(!!(await cdWin(app)) && await cev(() => UI.modal && UI.modal.kind === 'lstyle'), 'Cancel keeps the window and Blending Options open');
    await closeIt(); await sleep(800);
    gone = c.waitForEvent('close', { timeout: 15000 }); await c.locator('#modal [data-act="cdw-revert"]').click(); await gone; await sleep(1200);
    ok(!(await cdWin(app)) && (await ev(() => S.view)) === 'cd', 'Revert changes: the window closes and the editor is back in the main window');
    ok(((await mainL()).op ?? 1) === op0, 'with the change undone', [(await mainL()).op, op0]);
    c = await child(app, () => ev(() => act('cdw-open', { dataset: {} })));
    await c.evaluate(id => { const f = findLayer(id); S.cd.sheet = f.sheet; cdPick(f.sheet, [id]); renderCdPanel(); act('cd-lstyle', { dataset: {} }); const L = findLayer(id).L; L.op = 0.5; save(); }, LID); await sleep(600);
    await closeIt(); await sleep(800);
    gone = c.waitForEvent('close', { timeout: 15000 }); await c.locator('#modal [data-act="cdw-save"]').click(); await gone; await sleep(1200);
    ok((await mainL()).op === 0.5 && (await storedL()).op === 0.5, 'Save: the change is kept and saved', (await mainL()).op);

    console.log("The main window's page starts again while it is open (a hotfix)");
    c = await child(app, () => ev(() => act('cdw-open', { dataset: {} })));
    await w.reload(); await sleep(7000);
    ok(await ev(() => CDW.on && S.view !== 'cd' && !$('#ps')), 'the main window knows the CD Creator is in its own window');
    await c.evaluate(id => { findLayer(id).L.name = 'After the reload'; save(); }, LID); await sleep(1200);
    ok((await mainL()).name === 'After the reload' && (await storedL()).name === 'After the reload', "the window's changes still reach it and are saved");
    gone = c.waitForEvent('close', { timeout: 15000 }); await c.evaluate(() => act('cdw-back', { dataset: {} })); await gone; await sleep(1200);
    ok(await ev(() => S.view === 'cd' && !CDW.on && !!$('#ps')), 'and Put it back still works');

    console.log('Exit, and the Window menu in the main window');
    await w.locator('#psumenu [data-k="window"]').click(); await sleep(200);
    ok(await menuItem(w, 'Open in its own window').count() === 1, "the main window's Window menu offers it");
    c = await child(app, () => menuItem(w, 'Open in its own window').click());
    const before = await ev(() => S.view);
    gone = c.waitForEvent('close', { timeout: 15000 }); await c.locator('.cdc-exit').click(); await gone; await sleep(1000);
    ok(!(await cdWin(app)) && (await ev(() => S.view)) === before && before !== 'cd', 'Exit closes the window; the main window stays where it is', [before, await ev(() => S.view)]);

    console.log('Quitting while it is open');
    await ev(() => act('nav', { dataset: { view: 'library' } }));
    c = await child(app, () => ev(() => act('cdw-open', { dataset: {} })));
    await c.evaluate(id => { findLayer(id).L.name = 'Named just before quitting'; save(); }, LID);
    await app.close(); app = null;
    ok(true, 'the app quits with the window open');
    app = await launch(); w = await app.firstWindow(); watch(w, 'main (restart)'); await sleep(6000);
    ok((await mainL()).name === 'Named just before quitting', 'after a restart the last edit made in the window is there', (await mainL()).name);
    ok((await mainL()).op === 0.5 && (await ev(([t]) => trk(t).title, [TID])) === 'Main title edit', 'and so is everything before it');
    ok((await wins(app)).length === 1, 'the app starts with just its main window');
    ok(errs.length === 0, 'no page errors in either window', errs);
  } catch (e) { fails++; console.log('  FAIL ' + (e.stack || e)); }
  finally { if (app) await app.close().catch(() => { }); }
  console.log(`\n${passes} passed, ${fails} failed`); process.exit(fails ? 1 : 0);
})();
