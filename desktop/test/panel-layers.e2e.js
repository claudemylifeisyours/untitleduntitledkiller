// Creator, Simple: the part's Layers in the right-hand panel, under the tool grid (owner: "layers"). Select, drag to reorder, show or hide,
// lock, rename and delete from the panel; Background stays; the list follows edits; the floating Layers button only while the panel is closed.
// 3D and Flat, docked and floated; Advanced keeps its own Layers panel.
// Run (Linux):  xvfb-run -a -s "-screen 0 1600x1000x24" node desktop/test/panel-layers.e2e.js   (build first: cd desktop && node make-page.js)
// Env: ELECTRON, PLAYWRIGHT, COMPASS_CFG, SHOTS (screenshot folder: light and dark)
const path = require('path'), fs = require('fs');
const { _electron } = require(process.env.PLAYWRIGHT || 'playwright');
const D = path.join(__dirname, '..'), SHOTS = process.env.SHOTS || '', sleep = ms => new Promise(r => setTimeout(r, ms));
const EXE = process.env.ELECTRON || path.join(D, 'node_modules/electron/dist/electron');
let fails = 0; const ok = (c, what, info) => { if (c) console.log('  ok  ' + what); else { fails++; console.log('  FAIL ' + what + (info !== undefined ? '  ' + JSON.stringify(info) : '')); } };
(async () => {
  const cfg = process.env.COMPASS_CFG || await require('./make-fixture').fresh();
  const app = await _electron.launch({ executablePath: EXE, args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', D], cwd: D, env: { ...process.env, XDG_CONFIG_HOME: cfg } });
  const w = await app.firstWindow(), errs = []; w.on('pageerror', e => errs.push(String(e.stack || e.message).slice(0, 400))); await w.setViewportSize({ width: 1700, height: 930 }); await sleep(5000);
  const ev = (f, a) => w.evaluate(f, a);
  const shot = async n => { if (!SHOTS) return; fs.mkdirSync(SHOTS, { recursive: true }); for (const t of ['light', 'dark']) { await ev(t => { S.prefs.theme = t; save(); applyPrefs(); }, t); await sleep(700); await w.screenshot({ path: path.join(SHOTS, n + '-' + t + '.png') }); } };
  const order = () => ev(() => design(cdCol()).front.layers.map(l => l.name).join(''));
  const rows = () => ev(() => [...$$('#sxplyr .sx-tlr[data-lid]')].map(r => r.dataset.lid));
  const row = id => w.locator(`#sxplyr .sx-tlr[data-lid="${id}"]`);
  const lay = id => ev(id => { const f = findLayer(id); return f ? JSON.parse(JSON.stringify(f.L)) : null; }, id);
  const btnShown = () => ev(() => { const b = $('#sx .sx-lyr'); return !!b && getComputedStyle(b).display !== 'none' && b.getBoundingClientRect().width > 0; });
  try {
    await ev(() => { try { obClose('skip'); } catch (e) { } });
    await ev(async () => { const t = ms => new Promise(r => setTimeout(r, ms)); S.prefs.uiMode = 'simple'; S.prefs.uiModeBy = {}; S.prefs.sxDock = { m: 'right', off: false }; S.prefs.sxPLyrShut = false; S.prefs.sxPLyrAll = false; S.prefs.sxPLyrX = {}; S.prefs.sxSeen = 1; S.cd.lock = false;
      act('nav', { dataset: { view: 'library' } }); await t(500); act('nav', { dataset: { view: 'cd' } }); await t(800); S.cd.home = false; const c = cdList().find(x => !cdNoEdit(x) && !x.example) || cdList()[0]; cdOpenTab(c.id, false); await t(1500);
      if (artOn(cdCol())) { cdAct('cd-fmt', { dataset: { k: 'cd' } }); await t(800); } S.cd.view = '3d'; act('edm-set', { dataset: { ed: 'cd', k: 'simple' } }); await t(1200);
      sxAct('cd-sx-part', { dataset: { k: 'front' } }); await t(600);
      const sd = design(cdCol()).front; sd.layers = sd.layers.filter(l => !['A', 'B', 'C'].includes(l.name));
      ['A', 'B', 'C'].forEach((n, i) => sd.layers.push({ id: 'pl-' + n, op: 1, rot: 0, type: 'shape', shape: 'rect', color: ['#e33333', '#33cc33', '#3333ee'][i], w: 20, ar: 1, x: 30 + i * 35, y: 60, name: n }));
      cdPick('front', []); UI.sx.tool = null; refresh(); await t(1500); for (let i = 0; i < 60 && !(C3 && C3.r && C3.r.domElement.isConnected); i++) await t(100); await t(800); });
    console.log('Docked panel, 3D');
    const g = await ev(() => { const p = $('#sxplyr'), tl = $('#sxslot .sx-tools'), sl = $('#sxslot'); if (!p) return null; const r = p.getBoundingClientRect(), tr = tl.getBoundingClientRect(), sr = sl.getBoundingClientRect(), sd = design(cdCol()).front;
      return { inSlot: sl.contains(p), below: r.top >= tr.bottom - 1, fills: sr.bottom - r.bottom < 4, head: p.querySelector('.sx-plh h3').textContent, n: p.querySelectorAll('.sx-tlr[data-lid]').length, want: sxBlocks(sd).length, bg: p.querySelectorAll('.sx-tlbg').length, bgDel: p.querySelectorAll('.sx-tlbg [data-act="cd-sx-rdel"]').length, bgDrag: p.querySelector('.sx-tlbg').getAttribute('draggable'), three: S.cd.view, font: parseFloat(getComputedStyle(p.querySelector('.sx-tlr .nm')).fontSize) }; });
    ok(g && g.inSlot && g.below && g.fills, 'the panel shows Layers under the tool grid, filling the space below it', g);
    ok(g && /Layers/.test(g.head) && /Front/.test(g.head), 'a Layers heading naming the part', g && g.head);
    ok(g && g.n === g.want && g.n >= 3, 'one row per layer on the part', g);
    ok(g && g.bg === 1 && g.bgDel === 0 && g.bgDrag !== 'true', 'Background is the last row: it cannot be deleted or dragged', g);
    ok(g && g.font >= 14, 'names are large enough to read', g && g.font);
    ok(!(await btnShown()), 'the floating Layers button is gone while the panel is open');
    ok(await ev(() => { const e = $('#c3giz'), s = $('#sxstage'); return !!e && e.getBoundingClientRect().top - s.getBoundingClientRect().top < 30; }), 'the 3D gizmo moves up into the free corner');
    let r = await rows(); ok(r.slice(0, 3).join() === 'pl-C,pl-B,pl-A', 'front first: C, B, A', r);
    await shot('layers-3d-docked');
    /* select */
    await row('pl-B').locator('.nm').click(); await sleep(400);
    ok(await ev(() => UI.cdSel && UI.cdSel.id === 'pl-B' && $('#sxplyr .sx-tlr[data-lid="pl-B"]').classList.contains('on') && $('#sxplyr .sx-tlr[data-lid="pl-B"]').getAttribute('aria-selected') === 'true'), 'clicking a row selects that layer and lights it');
    ok(await ev(() => !!$('#sxslot .sx-sheet') && !!$('#sxplyr') && $('#sxplyr').getBoundingClientRect().top >= $('#sxslot .sx-sheet').getBoundingClientRect().bottom - 1), 'its sheet opens above, the Layers stay under it');
    await shot('layers-3d-selected');
    /* selection made elsewhere shows too */
    await ev(() => { cdPick('front', ['pl-A']); sxPanel(); }); await sleep(200);
    ok(await ev(() => $('#sxplyr .sx-tlr.on') && $('#sxplyr .sx-tlr.on').dataset.lid === 'pl-A'), 'a selection made on the case lights its row');
    /* reorder by drag: A (back) to the top */
    await row('pl-A').dragTo(row('pl-C'), { targetPosition: { x: 60, y: 4 } }); await sleep(500);
    ok((await order()).replace(/[^ABC]/g, '').endsWith('BCA') && (await rows())[0] === 'pl-A', 'dragging a row reorders the layers', [await order(), await rows()]);
    /* show / hide */
    await row('pl-B').locator('[data-act="cd-sx-lhide"]').click(); await sleep(300);
    ok((await lay('pl-B')).hidden === true && await ev(() => $('#sxplyr .sx-tlr[data-lid="pl-B"]').classList.contains('off')), 'the eye hides a layer');
    await row('pl-B').locator('[data-act="cd-sx-lhide"]').click(); await sleep(300); ok(!(await lay('pl-B')).hidden, 'and shows it again');
    /* lock */
    await row('pl-C').locator('[data-act="cd-sx-llock"]').click(); await sleep(300);
    ok((await lay('pl-C')).locked === true && await ev(() => $('#sxplyr .sx-tlr[data-lid="pl-C"] [data-act="cd-sx-llock"]').classList.contains('on')), 'the lock locks it');
    await row('pl-C').locator('[data-act="cd-sx-llock"]').click(); await sleep(300); ok(!(await lay('pl-C')).locked, 'and unlocks it');
    /* rename */
    await row('pl-C').locator('[data-act="cd-sx-rren"]').click(); await sleep(400); await w.locator('#m-ask').fill('Blue box'); await w.locator('#modal [data-act="ask-ok"]').click(); await sleep(400);
    ok((await lay('pl-C')).name === 'Blue box' && await ev(() => $('#sxplyr .sx-tlr[data-lid="pl-C"] .nm').textContent.trim() === 'Blue box'), 'Rename names it');
    /* live: an edit made elsewhere shows without a click */
    await ev(() => { const L = findLayer('pl-C').L; L.name = L.uname = 'Navy box'; cdDirty(); }); await sleep(450);
    ok(await ev(() => $('#sxplyr .sx-tlr[data-lid="pl-C"] .nm').textContent.trim() === 'Navy box'), 'the list follows edits as they happen');
    await ev(() => { design(cdCol()).front.layers.push({ id: 'pl-D', op: 1, rot: 0, type: 'shape', shape: 'circle', color: '#ffaa00', w: 15, ar: 1, x: 60, y: 30, name: 'D' }); cdDirty(); }); await sleep(450);
    ok((await rows())[0] === 'pl-D', 'a new layer appears at the top of the list');
    /* delete */
    await row('pl-D').locator('[data-act="cd-sx-rdel"]').click(); await sleep(400);
    ok(!(await lay('pl-D')) && !(await rows()).includes('pl-D'), 'Delete removes it');
    /* Background row opens the Background tool */
    await w.locator('#sxplyr .sx-tlbg [data-act="cd-sx-plbg"]').click(); await sleep(400);
    ok(await ev(() => UI.sx.tool === 'bg' && $('#sxplyr .sx-tlbg').classList.contains('on')), 'the Background row opens Background');
    await ev(() => { UI.sx.tool = null; cdPick('front', []); sxPanel(); }); await sleep(200);
    /* long list scrolls inside the panel */
    await ev(() => { const sd = design(cdCol()).front; for (let i = 0; i < 30; i++) sd.layers.push({ id: 'pl-x' + i, op: 1, rot: 0, type: 'shape', shape: 'rect', color: '#888888', w: 6, ar: 1, x: 10 + i * 3, y: 100, name: 'Extra ' + (i + 1) }); cdDirty(); sxPanel(); }); await sleep(400);
    const sc = await ev(() => { const t = $('#sxplyr .sx-tl'), s = $('#sxslot').getBoundingClientRect(), p = $('#sxplyr').getBoundingClientRect(); return { sh: t.scrollHeight, ch: t.clientHeight, inside: p.bottom <= s.bottom + 1, tools: $('#sxslot .sx-tools').getBoundingClientRect().height }; });
    ok(sc.sh > sc.ch + 20 && sc.inside && sc.tools > 100, 'a long list scrolls inside the panel; the tool grid keeps its size', sc);
    await ev(() => { cdPick('front', ['pl-x0']); sxPanel(); }); await sleep(300);
    ok(await ev(() => { const t = $('#sxplyr .sx-tl'), o = $('#sxplyr .sx-tlr.on'); if (!o) return false; const a = o.getBoundingClientRect(), b = t.getBoundingClientRect(); return a.top >= b.top - 1 && a.bottom <= b.bottom + 1; }), 'the list scrolls to a layer picked on the case');
    await ev(() => { const sd = design(cdCol()).front; sd.layers = sd.layers.filter(l => !/^pl-x/.test(l.id)); cdPick('front', []); UI.sx.tool = null; cdDirty(); sxPanel(); }); await sleep(300);
    /* fold away */
    await w.locator('#sxplyr [data-act="cd-sx-plshut"]').click(); await sleep(250);
    ok(await ev(() => $('#sxplyr.shut') && !$('#sxplyr .sx-tl')), 'the heading folds the list away');
    await w.locator('#sxplyr [data-act="cd-sx-plshut"]').click(); await sleep(250); ok(await ev(() => !!$('#sxplyr .sx-tl')), 'and back');
    /* panel closed: the floating button returns and opens it */
    await w.locator('#sx .sx-top [data-act="cd-sx-panel"]').click(); await sleep(400);
    ok(await btnShown(), 'panel closed: the floating Layers button is back');
    await shot('layers-3d-panel-closed');
    await w.locator('#sx .sx-lyr button').click(); await sleep(500);
    ok(await ev(() => !sxDock().off && !!$('#sxplyr .sx-tl')) && !(await btnShown()), 'the button opens the panel with the Layers, and hides again');
    console.log('Floated panel');
    await w.locator('#sxdh [data-act="cd-sx-dock"]').click(); await sleep(600);
    const fl = await ev(() => { const s = $('#sxslot').getBoundingClientRect(), st = $('#sxstage').getBoundingClientRect(), p = $('#sxplyr'); return { float: $('#sx').classList.contains('dk-float'), rows: p ? p.querySelectorAll('.sx-tlr[data-lid]').length : 0, inside: s.bottom <= st.bottom + 1 && s.top >= st.top - 1 }; });
    ok(fl.float && fl.rows >= 3 && fl.inside, 'floated: the Layers show inside the floating panel', fl);
    ok(!(await btnShown()), 'floated: no floating Layers button');
    await shot('layers-3d-floated');
    await w.locator('#sxdh [data-act="cd-sx-dock"]').click(); await sleep(500);
    console.log('Flat');
    await w.locator('#sx [data-act="cd-sx-view"][data-k="2d"]').click(); await sleep(1200);
    ok(await ev(() => S.cd.view === '2d' && !!$('#sxcv') && $$('#sxplyr .sx-tlr[data-lid]').length >= 3), 'Flat: the panel shows the Layers too');
    ok(!(await btnShown()), 'Flat: no floating Layers button while the panel is open');
    await row('pl-A').locator('.nm').click(); await sleep(300); ok(await ev(() => UI.cdSel && UI.cdSel.id === 'pl-A'), 'Flat: selecting from the panel');
    await ev(() => { cdPick('front', []); UI.sx.tool = null; sxPanel(); });
    await shot('layers-flat');
    /* another part: the list follows it */
    await ev(() => sxAct('cd-sx-part', { dataset: { k: 'tray' } })); await sleep(600);
    ok(await ev(() => /Back/.test($('#sxplyr .sx-plh').textContent) && !$('#sxplyr .sx-tlr[data-lid="pl-A"]')), 'switching part shows that part\'s Layers');
    await ev(() => sxAct('cd-sx-part', { dataset: { k: 'spines' } })); await sleep(600);
    ok(await ev(() => !!$('#sxplyr') && /Spine/.test($('#sxplyr .sx-plh').textContent)), 'Spines: its Layers show under the spine controls');
    await ev(() => sxAct('cd-sx-part', { dataset: { k: 'front' } })); await sleep(500);
    console.log('Global view');
    await ev(() => { const sd = design(cdCol()).tray; sd.layers = sd.layers.filter(l => l.id !== 'pl-T'); sd.layers.push({ id: 'pl-T', op: 1, rot: 0, type: 'shape', shape: 'rect', color: '#ffaa00', w: 20, ar: 1, x: 40, y: 40, name: 'T' }); cdPick('front', []); UI.sx.tool = null; cdDirty(); sxPanel(); }); await sleep(300);
    await w.locator('#sxplyr [data-act="cd-sx-plmode"]').click(); await sleep(300);
    const gv = await ev(() => ({ on: S.prefs.sxPLyrAll === true, groups: $$('#sxplyr .sx-plg').map(g => g.dataset.part + (g.classList.contains('open') ? '+' : '') + (g.classList.contains('cur') ? '*' : '')), want: sxParts(cdCol()).map(p => p[0]), label: $('#sxplyr [data-act="cd-sx-plmode"]').textContent.trim() }));
    ok(gv.on && gv.groups.length === gv.want.length && gv.groups[0] === 'front+*' && gv.groups.slice(1).every(g => !/[+*]/.test(g)), 'Global view: one group per part, the current part open and marked', gv);
    ok(gv.label === 'Global', 'the toggle says which view it is', gv.label);
    await w.locator('#sxplyr .sx-plg[data-part="tray"] .sx-plgh').click(); await sleep(300);
    ok(await ev(() => !!$('#sxplyr .sx-plg[data-part="tray"].open .sx-tlr[data-lid="pl-T"]') && !!$('#sxplyr .sx-plg[data-part="front"].open')), 'a group opens with its own layers');
    await w.locator('#sxplyr .sx-plg[data-part="spines"] .sx-plgh').click(); await sleep(300);
    ok(await ev(() => $$('#sxplyr .sx-plg[data-part="spines"] .sx-tl').length === 2), 'Spines shows both spines');
    await shot('layers-global');
    { console.log('Height: drag the bar on top of the panel');
      const box = async () => ev(() => { const p = $('#sxplyr'), g = p && p.querySelector('.sx-plrs'); if (!g) return null; const r = p.getBoundingClientRect(), b = g.getBoundingClientRect(); return { h: Math.round(r.height), gx: b.left + b.width / 2, gy: b.top + b.height / 2 }; });
      const b0 = await box(); ok(b0 && b0.h > 0, 'the panel has a height bar on top', b0);
      await w.mouse.move(b0.gx, b0.gy); await w.mouse.down(); await w.mouse.move(b0.gx, b0.gy - 60, { steps: 6 }); await w.mouse.move(b0.gx, b0.gy - 140, { steps: 6 }); await w.mouse.up(); await sleep(300);
      const b1 = await box(); ok(b1 && b1.h >= b0.h + 120, 'dragging the bar up makes the panel taller', [b0.h, b1 && b1.h]);
      ok(await ev(h => Math.abs(S.prefs.sxPLyrH - h) <= 2, b1.h), 'the height is remembered');
      await ev(() => refresh()); await sleep(600); const b2 = await box(); ok(b2 && Math.abs(b2.h - b1.h) <= 2, 'the panel keeps its height when it redraws', [b1.h, b2 && b2.h]);
      await shot('layers-taller');
      await w.locator('#sxplyr .sx-plrs').focus(); await w.keyboard.press('ArrowDown'); await w.keyboard.press('ArrowDown'); await sleep(200); const b3 = await box(); ok(b3.h <= b2.h - 40, 'the arrow keys change the height too', [b2.h, b3.h]);
      await w.mouse.move(b3.gx, b3.gy); await w.mouse.down(); await w.mouse.move(b3.gx, 0, { steps: 6 }); await w.mouse.up(); await sleep(300);
      ok(await ev(() => { const p = $('#sxplyr'), sl = $('#sxslot'); return p.getBoundingClientRect().top - sl.getBoundingClientRect().top >= 60; }), 'it never grows past the top of the side panel');
      await w.locator('#sxplyr .sx-plrs').dblclick(); await sleep(300); const b4 = await box();
      ok(await ev(() => S.prefs.sxPLyrH === undefined && !$('#sxplyr').classList.contains('sized')) && Math.abs(b4.h - b0.h) <= 3, 'double-click puts the height back', [b0.h, b4.h]); }
    await row('pl-T').locator('.nm').click(); await sleep(700);
    ok(await ev(() => S.cd.sheet === 'tray' && UI.cdSel && UI.cdSel.id === 'pl-T' && $('#sxplyr .sx-plg[data-part="tray"]').classList.contains('cur') && $('#sxplyr .sx-tlr[data-lid="pl-T"]').classList.contains('on')), 'clicking a layer on another part opens that part and selects it');
    const fo = async () => ev(() => $('#sxplyr .sx-plg[data-part="front"]').classList.contains('open')), f0 = await fo();
    await w.locator('#sxplyr .sx-plg[data-part="front"] .sx-plgh').click(); await sleep(250); const f1 = await fo(); await w.locator('#sxplyr .sx-plg[data-part="front"] .sx-plgh').click(); await sleep(250);
    ok(f1 !== f0 && (await fo()) === f0, 'groups fold and unfold', [f0, f1]);
    await w.locator('#sxplyr [data-act="cd-sx-plmode"]').click(); await sleep(300);
    ok(await ev(() => S.prefs.sxPLyrAll === false && !$('#sxplyr .sx-plg') && /Back/.test($('#sxplyr .sx-plh').textContent) && !!$('#sxplyr .sx-tlr[data-lid="pl-T"]')), 'Exclusive view: only this part’s layers; the choice is remembered');
    await ev(() => { const sd = design(cdCol()).tray; sd.layers = sd.layers.filter(l => l.id !== 'pl-T'); cdPick('tray', []); UI.sx.tool = null; sxAct('cd-sx-part', { dataset: { k: 'front' } }); }); await sleep(600);
    console.log('Photo tool: no picture grid');
    const logo = await ev(async () => { const cv = document.createElement('canvas'); cv.width = 200; cv.height = 200; const x = cv.getContext('2d'); x.fillStyle = '#1060d0'; x.fillRect(0, 0, 200, 200); return drwAddFile(cdCol(), null, await new Promise(r => cv.toBlob(r, 'image/png')), 'Band Logo'); });
    await ev(() => { cdPick('front', []); UI.sx.tool = null; sxPanel(); }); await sleep(200);
    await w.locator('#sxslot .sx-tool[data-k="photo"]').click(); await sleep(700);
    const ph = await ev(() => ({ imgs: $$('#sxslot .sx-sheet .sx-tile img, #sxslot .sx-sheet .sx-tile canvas[data-lay]').length, pills: $$('#sxslot .sx-pill').map(b => b.textContent), qd: !!$('#qdrawer'), btn: !!$('#sxslot [data-act="cd-sx-qd"]'), file: !!$('#sxslot [data-act="cd-sx-file"]'), stickers: $$('#sxslot [data-act="cd-sx-sticker"]').length }));
    ok(ph.imgs === 0 && !ph.pills.length, 'Photo: no grid of pictures and no This project / Other projects tabs', ph);
    ok(ph.qd && ph.btn && ph.file, 'Photo opens the Quick Drawer; From your computer stays', ph);
    await shot('photo-tool');
    await ev(async () => { const c = cdCol(), cov = drwAssets(c).find(a => a.type === 'cover'); const ar = await imgAR(srcs[cov.src]); addLayer({ type: 'img', src: cov.src, name: 'Pic', ar, w: 40, x: 60, y: 60 }); UI.sx.tool = 'sel'; sxPanel(); }); await sleep(400);
    const pp = await ev(() => ({ pills: $$('#sxslot .sx-pill').map(b => b.textContent), rep: !!$('#sxslot [data-act="cd-sx-replace"]'), imgs: $$('#sxslot .sx-sheet .sx-tile img').length }));
    ok(pp.pills.join() === 'Fit,Adjust,Border' && pp.rep && pp.imgs === 0, 'a selected photo: Fit, Adjust, Border, and the Replace button (no grid)', pp);
    await w.locator('#sxslot [data-act="cd-sx-replace"]').click(); await sleep(500);
    ok(await ev(() => UI.sx.replace && !!$('#sxslot .sx-rep') && !!$('#qdrawer')), 'Replace asks for a picture from the Quick Drawer');
    await shot('photo-replace');
    await w.locator(`#qdgrid .cdr-a[data-k="${logo}"]`).dblclick(); await sleep(600);
    ok(await ev(l => { const L = sxSel(); return !!L && L.src === l && !UI.sx.replace && !$('#sxslot .sx-rep'); }, logo), 'double-clicking a picture in the Quick Drawer replaces the photo');
    await ev(() => { const L = sxSel(); if (L) sxDel(L); qdToggle(false); UI.sx.tool = null; sxPanel(); }); await sleep(200);
    console.log('Advanced');
    await ev(async () => { act('edm-set', { dataset: { ed: 'cd', k: 'advanced' } }); await new Promise(r => setTimeout(r, 1500)); });
    ok(await ev(() => !$('#sx') && !!$('#pslayers') && $('#pslayers').textContent.includes('A')), 'Advanced: its Layers panel lists the part\'s layers');
    await shot('layers-advanced');
    await ev(async () => { act('edm-set', { dataset: { ed: 'cd', k: 'simple' } }); await new Promise(r => setTimeout(r, 1200)); const sd = design(cdCol()).front; sd.layers = sd.layers.filter(l => !/^pl-/.test(l.id)); cdDirty(); save(); });
    ok(errs.length === 0, 'no page errors', errs);
  } catch (e) { fails++; console.log('  FAIL ' + (e && e.stack || e)); }
  await app.close(); console.log(fails ? fails + ' FAILED' : 'all passed'); process.exit(fails ? 1 : 0);
})();
