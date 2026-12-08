// The Content Drawer docks anywhere, end to end in the real Electron app with real mouse drags and clicks: the four placements (Left, Right, Bottom,
// Floating) from the one placement menu, drag-to-dock (drop zones at the left, right and bottom edges; a drop anywhere else floats it), a floating
// panel moved by its header and resized from its corner and edges, docked columns resized by their inner edge (min and max, kept per placement),
// the page beside a left or right dock reflowing (nothing covered) with the player bar and island still usable, everything kept across a reload,
// Pin (reopens at launch), "Pop out to a window" shown but disabled, Ctrl+Space, and no page errors.
// Run (Linux):  xvfb-run -a node desktop/test/drawer-dock.e2e.js
// Env: ELECTRON, PLAYWRIGHT, COMPASS_CFG (a copy of an app data folder), SHOTS (folder for screenshots, optional: each placement and the drop
// zones are saved in dark and light). Build first: cd desktop && node make-page.js
const path = require('path'), fs = require('fs');
const { _electron } = require(process.env.PLAYWRIGHT || 'playwright');
const D = path.join(__dirname, '..'), SHOTS = process.env.SHOTS || '', sleep = ms => new Promise(r => setTimeout(r, ms));
const EXE = process.env.ELECTRON || path.join(D, 'node_modules/electron/dist/electron');
let fails = 0, passes = 0; const ok = (cond, what, info) => { if (cond) { passes++; console.log('  ok  ' + what); } else { fails++; console.log('  FAIL ' + what + (info !== undefined ? '  ' + JSON.stringify(info).slice(0, 600) : '')); } };

(async () => {
  if (!process.env.COMPASS_CFG) process.env.COMPASS_CFG = await require('./make-fixture').fresh();
  const launch = () => _electron.launch({ executablePath: EXE, args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', D], cwd: D, env: { ...process.env, XDG_CONFIG_HOME: process.env.COMPASS_CFG } });
  const app = await launch(), errs = []; const w = await app.firstWindow(); w.on('pageerror', e => errs.push(String(e.stack || e.message).slice(0, 400)));
  await sleep(6000);
  const ev = (f, a) => w.evaluate(f, a), M = w.mouse, K = w.keyboard;
  const resize = async (wd, h) => { await ev(() => { S.prefs.scale = 'auto'; applyScale(); }); await app.evaluate(({ BrowserWindow }, [a, b]) => { const x = BrowserWindow.getAllWindows()[0]; x.setMinimumSize(300, 300); x.setContentSize(a, b); }, [wd, h]); await sleep(1600); return ev(() => [innerWidth, innerHeight]); };
  const tone = async t => { await ev(t => { S.prefs.theme = t; S.prefs.skin = 'crystal'; applyPrefs(); }, t); await sleep(500); };
  const shot = async n => { if (!SHOTS) return; fs.mkdirSync(SHOTS, { recursive: true }); for (const t of ['dark', 'light']) { await tone(t); await sleep(250); await w.screenshot({ path: path.join(SHOTS, n + '-' + t + '.png') }); } await tone('dark'); };
  const rect = sel => ev(s => { const e = document.querySelector(s); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, r: r.right, b: r.bottom, vis: !!(e.offsetWidth || e.offsetHeight) && getComputedStyle(e).visibility !== 'hidden' }; }, sel);
  const mid = r => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });
  const press = async keys => { await ev(() => { if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur(); }); await K.press(keys); await sleep(650); };
  const goLibrary = () => ev(async () => { S.view = 'library'; S.libTab = 'albums'; refresh(); await new Promise(r => setTimeout(r, 500)); });
  const place = () => ev(() => ({ pl: S.prefs.dwPlace, open: !!document.querySelector('#dwhost #psdrawerp'), cls: ['dw-side', 'dw-right', 'dw-bottom', 'dw-float'].filter(c => document.body.classList.contains(c)), host: document.querySelector('#dwhost') && document.querySelector('#dwhost').className }));
  const noOverflow = () => ev(() => document.documentElement.scrollWidth <= innerWidth + 1 && document.body.scrollWidth <= innerWidth + 1);
  const overlap = (a, b) => !!a && !!b && a.x < b.r - 1 && b.x < a.r - 1 && a.y < b.b - 1 && b.y < a.b - 1;
  const settle = async () => { await ev(() => Promise.all(document.getAnimations().map(a => a.finished.catch(() => { })))); await sleep(150); };
  const pick = async k => { await w.locator('#dwhost .dw-pm').click(); await sleep(300); await w.locator(`#ctx [data-act="dw-place"][data-k="${k}"]`).click(); await sleep(500); await settle(); };
  /* a real drag with the mouse: down at a, a few steps, hold over the target so the zones show, up */
  const drag = async (from, to, hold) => { await M.move(from.x, from.y); await M.down(); await M.move(from.x + 14, from.y + 10, { steps: 3 }); await M.move(to.x, to.y, { steps: 14 }); await sleep(hold || 450); };
  const drop = async () => { await M.up(); await sleep(500); await settle(); };
  let [IW, IH] = await resize(1500, 950);
  try {
    await ev(() => { try { obClose('skip'); } catch (e) { } S.prefs.theme = 'dark'; S.prefs.skin = 'crystal'; S.prefs.dwPlace = 'side'; delete S.prefs.dwW; delete S.prefs.dwF; delete S.prefs.dwH; delete S.prefs.dwPin; S.prefs.island = false; delete S.prefs.dwIsl; delete S.prefs.dwCard; S.cd.lock = false; applyPrefs(); save(); });
    await goLibrary();
    ok(await ev(() => !!cdCol()), 'there is a project for the drawer to file things by');

    console.log('Left (the sidebar\'s place)');
    await press('Control+Space'); let st = await place(); ok(st.open && st.pl === 'side' && st.cls.join() === 'dw-side', 'Ctrl+Space opens it on the left, in the sidebar\'s place', st);
    const hd = await ev(() => { const h = document.querySelector('#dwhost .cdr-head'); return { keys: [...h.querySelectorAll('.dw-pm, .dw-pb')].length, pm: !!h.querySelector('.dw-pm'), pb: !!h.querySelector('.dw-pb'), grab: !!h.querySelector('.dw-grab') }; });
    ok(hd.keys === 1 && hd.pm && !hd.pb && hd.grab, 'the header has ONE placement key (it replaced the two) and a grip to drag', hd);
    ok(await ev(() => [...document.querySelectorAll('#dwhost .cdr-head button, #dwhost .cdr-head .dw-grab')].every(b => b.getBoundingClientRect().width < 2 || !!(b.querySelector('svg, img') || b.textContent.trim()))), 'no blank buttons in the header: every key has an icon or a label');
    const dl = await rect('#dwhost'), mainL = await rect('#main'); ok(dl && dl.x < 40 && dl.w >= 300 && dl.w <= 440 && !overlap(dl, mainL), 'the left dock sits at the left edge and the page is beside it, not under it', { dl, mainL });
    await shot('dock-left');
    await w.locator('#dwhost .dw-pm').click(); await sleep(350);
    const menu = await ev(() => [...document.querySelectorAll('#ctx .ctx-i')].map(b => ({ t: b.textContent.trim(), act: b.dataset.act, k: b.dataset.k, dis: b.disabled, title: b.title, ic: !!b.querySelector('svg'), on: b.getAttribute('aria-checked') })));
    ok(['Left', 'Right', 'Bottom', 'Floating'].every((n, i) => menu[i] && menu[i].t === n && menu[i].act === 'dw-place' && menu[i].ic), 'the placement menu lists Left, Right, Bottom and Floating, each with an icon', menu);
    ok(menu[0].on === 'true' && menu.slice(1, 4).every(m => m.on === 'false'), 'the current placement is ticked', menu);
    const po = menu.find(m => /Pop out/.test(m.t)); ok(po && po.dis && po.title === 'Needs the next installer' && po.ic, 'Pop out to a window is there, disabled, with the tooltip "Needs the next installer"', po);
    await shot('dock-menu');
    await K.press('Escape'); await sleep(300); if (await ev(() => !!document.querySelector('#ctx'))) await ev(() => closeCtx());

    console.log('Right');
    await pick('right'); st = await place(); ok(st.pl === 'right' && st.cls.join() === 'dw-right' && /dwright/.test(st.host), 'Right docks the drawer on the right edge and remembers it', st);
    const dr = await rect('#dwhost'), mr = await rect('#main'), sd = await rect('#side'), bar = await rect('#bar');
    ok(dr && Math.abs(dr.r - (IW - 16)) < 3 && dr.w >= 300 && dr.w <= 640 && dr.h > IH - 100, 'it is a column on the right edge of the window', dr);
    ok(mr && !overlap(dr, mr) && mr.r <= dr.x + 2, 'the page reflows beside it: the main area is not covered', { mr, dr });
    ok(sd && sd.vis && sd.w > 100, 'the sidebar is back (only Left uses its place)');
    ok(bar && bar.vis && bar.r <= dr.x + 2 && bar.x >= 0 && !overlap(bar, dr), 'the player bar shrinks to the page and stays usable', { bar, dr });
    ok(await noOverflow(), 'no horizontal scroll');
    await shot('dock-right');
    /* the bar is still usable: a click on play reaches it */
    ok(await ev(() => { const b = document.querySelector('#bar [data-act="toggle"]'); if (!b) return false; const r = b.getBoundingClientRect(), t = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return !!t && (t === b || b.contains(t)); }), 'the play button in the bar can be reached (nothing on top of it)');

    console.log('Resize a docked column by its inner edge');
    const eh = await rect('#dwhost .dw-rz[data-e="w"]'); ok(eh && eh.w >= 8 && eh.h > 300, 'the right dock has a resize handle on its inner (left) edge', eh);
    const x0 = dr.x + 1, ym = IH / 2; await M.move(x0, ym); await M.down(); await M.move(x0 - 80, ym, { steps: 8 }); await M.move(x0 - 120, ym, { steps: 4 }); await M.up(); await sleep(700);
    let dr2 = await rect('#dwhost'), mr2 = await rect('#main'); ok(dr2 && dr2.w > dr.w + 90 && Math.abs(dr2.r - dr.r) < 3, 'dragging the inner edge left makes the right dock wider', { was: dr.w, now: dr2.w });
    ok(mr2 && mr2.w < mr.w - 80 && !overlap(dr2, mr2), 'the page narrows with it and is still not covered', { mr, mr2 });
    await M.move(dr2.x + 1, ym); await M.down(); await M.move(dr2.x - 500, ym, { steps: 10 }); await M.up(); await sleep(600);
    dr2 = await rect('#dwhost'); ok(dr2 && dr2.w <= 640.5 && dr2.w >= 600, 'it stops at the maximum width (640 px)', dr2.w);
    await M.move(dr2.x + 1, ym); await M.down(); await M.move(dr2.x + 700, ym, { steps: 10 }); await M.up(); await sleep(600);
    dr2 = await rect('#dwhost'); ok(dr2 && dr2.w >= 299.5 && dr2.w <= 305, 'and at the minimum width (300 px)', dr2.w);
    await M.move(dr2.x + 1, ym); await M.down(); await M.move(dr2.x - 40, ym, { steps: 5 }); await M.up(); await sleep(500);
    const rw = (await rect('#dwhost')).w; ok(await ev(() => (S.prefs.dwW || {}).right) === Math.round(rw), 'the width is kept in the preferences, for the right dock', rw);
    await pick('side'); const lw = await rect('#dwhost'); ok(lw && Math.abs(lw.w - rw) > 20, 'the left dock has its own width (remembered per placement)', { lw: lw.w, rw });
    const hl = await rect('#dwhost .dw-rz[data-e="e"]'); await M.move(hl.x + hl.w / 2, ym); await M.down(); await M.move(hl.x + 90, ym, { steps: 8 }); await M.up(); await sleep(600);
    const lw2 = await rect('#dwhost'), ml = await rect('#main'); ok(lw2 && lw2.w > lw.w + 60 && !overlap(lw2, ml) && ml.x >= lw2.r, 'the left dock widens by its inner (right) edge and the page keeps beside it', { lw: lw.w, lw2: lw2.w });
    await ev(() => { delete S.prefs.dwW; save(); dwSync(); }); await sleep(400);

    console.log('Bottom');
    await pick('bottom'); st = await place(); ok(st.pl === 'bottom' && st.cls.join() === 'dw-bottom', 'Bottom docks it at the bottom', st);
    const db = await rect('#dwhost'); ok(db && Math.abs(db.b - (IH - 8)) < 3 && db.w > IW - 40, 'across the bottom of the window', db);
    ok(await ev(() => document.querySelector('#list') ? document.querySelector('#list').getBoundingClientRect().top < document.querySelector('#dwhost').getBoundingClientRect().top : true), 'the page is above it, not under it');
    ok(await ev(() => { const i = document.querySelector('#dwisl'); return !!i && !!i.offsetWidth; }), 'the player is an island, still usable');
    const gr = await rect('#dwhost .cdr-grip'); if (gr) { await M.move(gr.x + gr.w / 2, gr.y + gr.h / 2); await M.down(); await M.move(gr.x + gr.w / 2, gr.y - 60, { steps: 6 }); await M.up(); await sleep(500); const db2 = await rect('#dwhost'); ok(db2.h > db.h + 40, 'its top edge resizes it (taller)', { was: db.h, now: db2.h }); }
    else ok(false, 'the bottom dock keeps its resize grip');
    ok(await ev(() => dwH() >= 200 && dwH() <= innerHeight - 140), 'the bottom height stays between its minimum and maximum');
    await shot('dock-bottom');

    console.log('Floating');
    await pick('float'); st = await place(); ok(st.pl === 'float' && st.cls.join() === 'dw-float' && /dwfloat/.test(st.host), 'Floating turns it into a free panel', st);
    let fl = await rect('#dwhost'); ok(fl && fl.w >= 360 && fl.h >= 280 && fl.x >= 0 && fl.r <= IW && fl.b <= IH, 'a panel inside the window', fl);
    ok(await ev(() => getComputedStyle(document.querySelector('#dwhost .cdr-box')).backdropFilter.includes('blur')), 'the floating panel has the soft blur');
    const mf = await rect('#main'); ok(mf && await ev(() => !document.body.classList.contains('dw-side') && !document.body.classList.contains('dw-right') && parseFloat(getComputedStyle(document.querySelector('.app')).paddingRight) <= 17 && parseFloat(getComputedStyle(document.querySelector('.app')).paddingBottom) < 17), 'floating takes no room from the page (it floats above)', mf);
    ok(await ev(() => parseInt(getComputedStyle(document.querySelector('#dwhost')).zIndex) < parseInt(getComputedStyle(document.querySelector('#bar')).zIndex)), 'it floats under the player bar, so the bar stays usable');
    await shot('dock-float');
    /* move by the header */
    const grip = await rect('#dwhost .dw-grab'), start = { x: grip.x + grip.w / 2, y: grip.y + grip.h / 2 };
    await drag(start, { x: start.x - 300, y: start.y + 160 }, 300); const zonesWhileFloat = await ev(() => !!document.querySelector('#dwzones'));
    await drop(); const fm = await rect('#dwhost'); ok(zonesWhileFloat, 'dragging the header shows the drop zones'); ok(fm && Math.abs((fm.x - fl.x) + 300) < 6 && Math.abs((fm.y - fl.y) - 160) < 6 && (await place()).pl === 'float', 'the panel moves with the pointer and stays floating where it was dropped', { fl, fm });
    ok(await ev(() => !document.querySelector('#dwzones') && !document.querySelector('#dwghost')), 'the zones go away after the drop');
    /* resize from the corner and an edge */
    const se = await rect('#dwhost .dw-rz[data-e="se"]'); ok(se && se.w >= 14, 'the floating panel has handles on its corners and edges', se);
    await drag({ x: se.x + se.w / 2, y: se.y + se.h / 2 }, { x: se.x + se.w / 2 + 90, y: se.y + se.h / 2 + 60 }, 100); await drop(); const fr = await rect('#dwhost');
    ok(fr && Math.abs(fr.w - (fm.w + 90)) < 8 && Math.abs(fr.h - (fm.h + 60)) < 8 && Math.abs(fr.x - fm.x) < 2, 'dragging the bottom-right corner resizes it', { fm, fr });
    const wh = await rect('#dwhost .dw-rz[data-e="w"]'); await drag({ x: wh.x + wh.w / 2, y: wh.y + wh.h / 2 }, { x: wh.x + wh.w / 2 - 70, y: wh.y + wh.h / 2 }, 100); await drop(); const fw = await rect('#dwhost');
    ok(fw && Math.abs(fw.w - (fr.w + 70)) < 8 && Math.abs(fw.r - fr.r) < 2, 'dragging the left edge resizes it from that side', { fr, fw });
    const nh = await rect('#dwhost .dw-rz[data-e="n"]'); await drag({ x: nh.x + nh.w / 2, y: nh.y + nh.h / 2 }, { x: nh.x + nh.w / 2, y: nh.y + nh.h / 2 + 40 }, 100); await drop(); const fn = await rect('#dwhost');
    ok(fn && Math.abs(fn.h - (fw.h - 40)) < 8 && Math.abs(fn.b - fw.b) < 2, 'dragging the top edge resizes it from the top', { fw, fn });
    const se2 = await rect('#dwhost .dw-rz[data-e="se"]'); await drag({ x: se2.x + 9, y: se2.y + 9 }, { x: 20, y: 20 }, 100); await drop(); const fmin = await rect('#dwhost'); ok(fmin && fmin.w >= 359 && fmin.h >= 279 && fmin.w < 400 && fmin.h < 320, 'it cannot be made smaller than its minimum size', fmin);
    const se3 = await rect('#dwhost .dw-rz[data-e="se"]'); await drag({ x: se3.x + 9, y: se3.y + 9 }, { x: IW + 400, y: IH + 400 }, 100); await drop(); const fmax = await rect('#dwhost'); ok(fmax && fmax.r <= IW - 7 && fmax.b <= IH - 7, 'nor out of the window', fmax);
    const wantF = await ev(() => dwF()); await ev(() => { S.prefs.dwF = { x: 260, y: 140, w: 720, h: 500 }; save(); dwSync(); }); await sleep(500);

    console.log('Drag to dock');
    let g = await rect('#dwhost .dw-grab'); await drag({ x: g.x + g.w / 2, y: g.y + g.h / 2 }, { x: 40, y: 400 }, 600);
    const zs = await ev(() => ({ n: document.querySelectorAll('#dwzones .dwz').length, on: [...document.querySelectorAll('#dwzones .dwz.on')].map(z => z.dataset.z), labels: [...document.querySelectorAll('#dwzones .dwz b')].map(b => b.textContent.trim()), hasIcons: [...document.querySelectorAll('#dwzones .dwz b')].every(b => !!b.querySelector('svg')) }));
    ok(zs.n === 3 && zs.labels.join() === 'Left,Right,Bottom' && zs.hasIcons, 'three drop zones show with icons and labels', zs); ok(zs.on.join() === 'side', 'the zone under the pointer lights up', zs);
    await shot('dock-zones-left'); await drop(); st = await place(); ok(st.pl === 'side' && st.cls.join() === 'dw-side', 'dropping on the left zone docks it on the left', st);
    g = await rect('#dwhost .dw-grab'); await drag({ x: g.x + g.w / 2, y: g.y + g.h / 2 }, { x: IW - 30, y: 300 }, 600); ok((await ev(() => [...document.querySelectorAll('#dwzones .dwz.on')].map(z => z.dataset.z))).join() === 'right', 'the right zone lights up near the right edge'); await shot('dock-zones-right'); await drop();
    st = await place(); ok(st.pl === 'right' && st.cls.join() === 'dw-right', 'dropping on the right zone docks it on the right', st);
    g = await rect('#dwhost .dw-grab'); await drag({ x: g.x + g.w / 2, y: g.y + g.h / 2 }, { x: 700, y: IH - 30 }, 600); ok((await ev(() => [...document.querySelectorAll('#dwzones .dwz.on')].map(z => z.dataset.z))).join() === 'bottom', 'the bottom zone lights up near the bottom edge'); await shot('dock-zones-bottom'); await drop();
    st = await place(); ok(st.pl === 'bottom' && st.cls.join() === 'dw-bottom', 'dropping on the bottom zone docks it at the bottom', st);
    g = await rect('#dwhost .dw-grab'); await drag({ x: g.x + g.w / 2, y: g.y + g.h / 2 }, { x: 800, y: 380 }, 500);
    ok(await ev(() => !!document.querySelector('#dwghost') && !document.querySelector('#dwzones .dwz.on')), 'in the middle no zone is lit: it will float'); await drop();
    st = await place(); fl = await rect('#dwhost'); ok(st.pl === 'float' && fl && fl.x < 800 && fl.r > 800 && fl.y < 400 && fl.y > 330, 'dropping anywhere else floats it, under the pointer', { st, fl });
    g = await rect('#dwhost .dw-grab'); await drag({ x: g.x + g.w / 2, y: g.y + g.h / 2 }, { x: IW - 40, y: 500 }, 400); await drop(); st = await place(); ok(st.pl === 'right', 'a floating panel dragged to an edge docks there too', st);
    g = await rect('#dwhost .dw-grab'); await drag({ x: g.x + g.w / 2, y: g.y + g.h / 2 }, { x: 600, y: 300 }, 300); await K.press('Escape'); await sleep(500); await M.up(); await sleep(400);
    st = await place(); ok(st.pl === 'right' && await ev(() => !document.querySelector('#dwzones') && !document.querySelector('#dwghost')), 'Esc cancels a drag: nothing changes', st);
    ok(await ev(() => !!document.querySelector('#dwhost .cdr-head .dw-pm')), 'the placement key is still there after docking');

    console.log('The player island and the page stay usable');
    await ev(() => { S.prefs.island = true; save(); dwSync(); }); await sleep(500);
    let il = await rect('#dwisl'), dk = await rect('#dwhost'); ok(il && il.vis && !overlap(il, dk), 'with a right dock open the island stays clear of it', { il, dk });
    await w.locator('#dwisl .dwi-info').click(); await sleep(600); il = await rect('#dwisl'); dk = await rect('#dwhost'); ok(il && il.vis && il.r <= dk.x + 1, 'and the open Now Playing card does too', { il, dk });
    await K.press('Escape'); await sleep(400);
    await pick('float'); await ev(() => { S.prefs.dwF = { x: 40, y: 200, w: 700, h: 480 }; save(); dwSync(); }); await sleep(500);
    il = await rect('#dwisl'); ok(il && il.vis && await ev(() => { const i = document.querySelector('#dwisl'), r = i.getBoundingClientRect(), t = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return i.contains(t); }), 'the island is reachable with the panel floating', il);
    await ev(() => { S.prefs.island = false; save(); dwSync(); }); await sleep(400);
    await ev(ih => { S.prefs.dwF = { x: 40, y: ih - 560, w: 700, h: 540 }; dwSync(); }, IH); await sleep(400);
    ok(await ev(() => { const b = document.querySelector('#bar [data-act="toggle"]'); if (!b) return true; const r = b.getBoundingClientRect(), t = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return b.contains(t); }), 'a panel floated over the player bar leaves the bar\'s buttons clickable');

    console.log('Kept across a reload; Pin; Ctrl+Space');
    const keep = { pl: 'float', f: { x: 180, y: 120, w: 640, h: 420 } };
    await ev(k => { S.prefs.dwPlace = k.pl; S.prefs.dwF = k.f; S.prefs.dwPin = false; save(); }, keep); await sleep(1200);
    await w.reload(); await sleep(6500); [IW, IH] = await resize(1500, 950);
    ok((await ev(() => ({ pl: S.prefs.dwPlace, f: S.prefs.dwF }))).pl === 'float' && await ev(() => JSON.stringify(S.prefs.dwF)) === JSON.stringify(keep.f), 'the placement and the panel\'s position and size are remembered after a reload');
    ok(!(await place()).open, 'without Pin the drawer starts closed');
    await goLibrary(); await press('Control+Space'); st = await place(); fl = await rect('#dwhost'); ok(st.open && st.pl === 'float' && fl && Math.abs(fl.x - 180) < 3 && Math.abs(fl.y - 120) < 3 && Math.abs(fl.w - 640) < 3 && Math.abs(fl.h - 420) < 3, 'Ctrl+Space opens it where it was left, at the same size', { st, fl });
    await press('Control+Space'); ok(!(await place()).open, 'and Ctrl+Space closes it');
    await press('Control+Space'); await w.locator('#dwhost .dw-pm').click(); await sleep(300); await w.locator('#ctx [data-act="dw-dockpin"]').click(); await sleep(500);
    ok(await ev(() => S.prefs.dwPin === true), 'Pin here is in the placement menu and turns on'); await ev(() => { S.prefs.dwPlace = 'right'; S.prefs.dwW = { right: 420 }; save(); }); await sleep(1200);
    await w.reload(); await sleep(7500); [IW, IH] = await resize(1500, 950);
    st = await place(); const pr = await rect('#dwhost'); ok(st.open && st.pl === 'right' && pr && Math.abs(pr.w - 420) < 3, 'with Pin on, it comes back open at launch in its placement and size, whatever page is showing', { st, pr });
    await ev(() => { S.prefs.dwPin = false; save(); });

    console.log('Pop out');
    await w.locator('#dwhost .dw-pm').click(); await sleep(300);
    ok(await ev(() => { const b = [...document.querySelectorAll('#ctx .ctx-i')].find(x => /Pop out/.test(x.textContent)); return !!b && b.disabled && b.title === 'Needs the next installer'; }), 'Pop out to a window stays disabled ("Needs the next installer")');
    await w.locator('#ctx .ctx-i', { hasText: 'Pop out' }).click({ force: true, timeout: 1500 }).catch(() => { }); await sleep(300);
    ok((await place()).pl === 'right' && !(await ev(() => !!(window.compass && window.compass.drawerWindow))), 'clicking it does nothing'); await ev(() => closeCtx());

    console.log('Motion');
    ok(await ev(() => { const z = document.createElement('i'); z.className = 'dwz'; document.body.appendChild(z); const t = getComputedStyle(z).transitionTimingFunction; z.remove(); return /cubic-bezier\(0\.2, 0\.9, 0\.25, 1\.15\)/.test(t); }), 'the docking zones use the spring curve cubic-bezier(.2,.9,.25,1.15)');
    const anim = await ev(async () => { const h = document.querySelector('#dwhost'); let seen = null; const o = h.animate; h.animate = function (k, opt) { seen = opt; return o.apply(this, arguments); }; dwSetPlace('bottom'); await new Promise(r => setTimeout(r, 120)); h.animate = o; return seen; });
    ok(anim && /cubic-bezier\(\.2,\s*\.9,\s*\.25,\s*1\.15\)/.test(anim.easing) && anim.duration >= 300, 'changing placement springs the panel from where it was to where it is', anim);
    await w.emulateMedia({ reducedMotion: 'reduce' });
    const anim2 = await ev(async () => { const h = document.querySelector('#dwhost'); let seen = null; const o = h.animate; h.animate = function (k, opt) { seen = opt; return o.apply(this, arguments); }; dwSetPlace('right'); await new Promise(r => setTimeout(r, 120)); h.animate = o; return seen; });
    ok(anim2 === null && await ev(() => getComputedStyle(document.querySelector('.app')).transitionDuration.split(',').every(d => parseFloat(d) < 0.05)), 'with reduced motion there is no spring and the page does not animate', anim2);
    await w.emulateMedia({ reducedMotion: 'no-preference' });

    await ev(() => { S.prefs.dwPlace = 'side'; S.prefs.dwPin = false; delete S.prefs.dwW; delete S.prefs.dwF; applyPrefs(); save(); dwSync(); });
    ok(errs.length === 0, 'no page errors', errs);
  } catch (e) { fails++; console.log('  FAIL test crashed: ' + (e && e.stack || e)); }
  console.log(`\n${passes} passed, ${fails} failed`); await app.close().catch(() => { }); process.exit(fails ? 1 : 0);
})();
