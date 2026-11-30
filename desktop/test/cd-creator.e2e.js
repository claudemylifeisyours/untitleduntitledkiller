// CD Creator end-to-end test in the real Electron app: the layer system (selection, groups, transform, panel controls),
// right/middle-drag panning of the print sheet and the 3D camera, the parts bar above the scroll bar, and typeable slider values.
// Run (Linux):  xvfb-run -a node desktop/test/cd-creator.e2e.js
// Env: ELECTRON (electron binary), PLAYWRIGHT (module path), COMPASS_CFG (a copy of an app data folder holding at least one CD; used as
// XDG_CONFIG_HOME, so it must contain "Tamed Player"), SHOTS (folder for screenshots, optional). Build first: cd desktop && node make-page.js
const path = require('path'), fs = require('fs');
const { _electron } = require(process.env.PLAYWRIGHT || 'playwright');
const D = path.join(__dirname, '..'), SHOTS = process.env.SHOTS || '', sleep = ms => new Promise(r => setTimeout(r, ms));
const EXE = process.env.ELECTRON || path.join(D, 'node_modules/electron/dist/electron');
let fails = 0, passes = 0; const ok = (cond, what, info) => { if (cond) { passes++; console.log('  ok  ' + what); } else { fails++; console.log('  FAIL ' + what + (info !== undefined ? '  ' + JSON.stringify(info) : '')); } };
(async () => {
  if (!process.env.COMPASS_CFG) process.env.COMPASS_CFG = await require('./make-fixture').fresh(); /* the shared profile may be empty: a fresh one with a project, 3 songs, a cover, a CD and a vinyl */
  const app = await _electron.launch({ executablePath: EXE, args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', D], cwd: D, env: { ...process.env, ...(process.env.COMPASS_CFG ? { XDG_CONFIG_HOME: process.env.COMPASS_CFG } : {}) } });
  const w = await app.firstWindow(), errs = []; w.on('pageerror', e => errs.push(String(e.stack || e.message).slice(0, 400)));
  await w.setViewportSize({ width: 1500, height: 900 }).catch(() => { }); await sleep(6000);
  const shot = async n => { if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await w.screenshot({ path: path.join(SHOTS, n + '.png') }); } };
  const ev = (f, a) => w.evaluate(f, a), M = w.mouse, K = w.keyboard;
  try {
    ok(await ev(() => cdList().length > 0), 'there is a CD to edit');
    await ev(async () => { const t = ms => new Promise(r => setTimeout(r, ms)); S.cd.tool = 'move'; S.prefs.uiMode = 'advanced'; S.prefs.uiModeBy = {}; S.cd.lock = false; act('nav', { dataset: { view: 'cd' } }); await t(800); cdOpenTab(cdList()[0].id, false) /* the CD, not a vinyl tab a previous run left open */; await t(1500); cdAct('cd-view', { dataset: { k: '2d' } }); await t(600); });
    /* three square layers A, B, C in a row on a panel; returns their ids */
    const setup = (sheet = 'inside', y = 40) => ev(async ([sheet, y]) => { S.cd.zoom = 1; cdAct('cd-sheet', { dataset: { k: sheet } }); const sd = design(cdCol())[sheet]; sd.layers = [];
      const ids = {}; ['A', 'B', 'C'].forEach((n, i) => { ids[n] = addLayer({ type: 'shape', shape: 'rect', color: ['#e33', '#3c3', '#33e'][i], w: 20, ar: 1, x: 25 + i * 35, y, name: n }).id; });
      cdPick(sheet, []); renderCdPanel(); draw2D(); await new Promise(r => setTimeout(r, 250)); return ids; }, [sheet, y]);
    const at = (mx, my) => ev(([mx, my]) => { const r = $('#cd2d').getBoundingClientRect(), p = UI.p2d; return [r.left + (mx + BLEED) * p, r.top + (my + BLEED) * p]; }, [mx, my]);
    const ctr = id => ev(id => { const L = findLayer(id).L, r = $('#cd2d').getBoundingClientRect(), p = UI.p2d; return [r.left + (L.x + BLEED) * p, r.top + (L.y + BLEED) * p]; }, id);
    const sel = () => ev(() => selLayers().map(l => l.name).sort().join(''));
    const lay = id => ev(id => { const f = findLayer(id); return f ? JSON.parse(JSON.stringify(f.L)) : null; }, id);
    const order = () => ev(() => design(cdCol())[S.cd.sheet].layers.map(l => l.name).join(''));
    const row = id => w.locator(`#pslayers .psl[data-psl="${id}"]`);
    const click = async (x, y, mods = []) => { for (const m of mods) await K.down(m); await M.click(x, y); for (const m of mods) await K.up(m); await sleep(60); };
    const drag = async (x0, y0, x1, y1, o = {}) => { await M.move(x0, y0); await M.down(o); await M.move(x1, y1, { steps: 8 }); await M.up(o); await sleep(80); };

    console.log('Layers panel');
    let I = await setup();
    await row(I.A).locator('.psl-m').click(); ok(await sel() === 'A', 'click a row selects it');
    await row(I.C).locator('.psl-m').click({ modifiers: ['Shift'] }); ok(await sel() === 'ABC', 'Shift-click picks the run of rows', await sel());
    await row(I.B).locator('.psl-m').click({ modifiers: ['Control'] }); ok(await sel() === 'AC', 'Ctrl-click takes a row out', await sel());
    await row(I.B).locator('.psl-m').click({ modifiers: ['Control'] }); ok(await sel() === 'ABC', 'Ctrl-click adds a row back', await sel());
    await K.press('Control+,'); ok(await ev(() => design(cdCol()).inside.layers.every(l => l.hidden)), 'Ctrl+, hides every selected layer');
    await K.press('Control+,'); ok(await ev(() => design(cdCol()).inside.layers.every(l => !l.hidden)), 'and shows them again');
    await row(I.B).locator('.eye').click(); ok((await lay(I.B)).hidden && !(await lay(I.A)).hidden, 'the eye hides only its own layer');
    await row(I.B).locator('.eye').click(); ok(!(await lay(I.B)).hidden, 'the eye shows it again');
    await row(I.C).locator('.lk').click(); ok((await lay(I.C)).locked, 'the lock button locks its layer');
    await K.press('Escape'); ok(await sel() === '', 'Esc lets go of the selection');
    await K.press('Control+a'); ok(await sel() === 'ABC', 'Ctrl+A selects every layer on the panel', await sel());
    const a0 = await lay(I.A), c0 = await lay(I.C); await K.press('ArrowRight'); await K.press('Shift+ArrowDown');
    const a1 = await lay(I.A), b1 = await lay(I.B), c1 = await lay(I.C);
    ok(Math.abs(a1.x - a0.x - .5) < 1e-6 && Math.abs(a1.y - a0.y - 5) < 1e-6 && Math.abs(b1.x - 60.5) < 1e-6, 'arrow keys nudge every selected layer', [a1.x, a1.y, b1.x]);
    ok(c1.x === c0.x && c1.y === c0.y, 'a locked layer stays put');
    await row(I.C).locator('.lk').click(); ok(!(await lay(I.C)).locked, 'unlock');
    await K.press('Escape');
    await row(I.A).locator('.psl-m').dragTo(row(I.C).locator('.psl-m')); ok(await order() === 'BCA', 'drag a row onto another to restack', await order());
    await row(I.A).locator('.psl-m').click(); await row(I.B).locator('.psl-m').click({ modifiers: ['Control'] });
    await row(I.B).locator('.psl-m').dragTo(row(I.C).locator('.psl-m')); ok(await order() === 'CBA', 'dragging a selected row brings the whole selection (in its own order)', await order());
    await K.press('Control+j'); ok(await ev(() => design(cdCol()).inside.layers.length) === 5 && (await sel()) === 'A copyB copy', 'Ctrl+J duplicates every selected layer and selects the copies', [await order(), await sel()]);
    await K.press('Delete'); ok(await order() === 'CBA', 'Delete removes every selected layer', await order());
    await row(I.B).locator('.psl-m').click(); await w.locator('#pslfoot [data-act="cd-dup"]').click(); ok(await ev(() => design(cdCol()).inside.layers.length) === 4, 'the Duplicate button');
    await w.locator('#pslfoot [data-act="cd-del"]').click(); ok(await order() === 'CBA', 'the Delete button', await order());
    await K.press('Escape');
    await row(I.A).locator('.nm').dblclick(); await sleep(150); ok(await w.locator('#pslayers input.rename').count() === 1 && (await sel()) === 'A', 'double-click a name to rename (the rows stay put when a layer is picked)', await sel());
    await K.press('Control+a'); await K.type('Alpha'); await K.press('Enter'); ok((await lay(I.A)).name === 'Alpha', 'rename', (await lay(I.A)).name);
    await ev(id => { findLayer(id).L.name = 'A'; renderPsLayers(); }, I.A);
    await row(I.A).locator('.psl-m').click(); await row(I.B).locator('.psl-m').click({ modifiers: ['Control'] });
    await w.locator('.psl-top select').selectOption('multiply'); ok((await lay(I.A)).blend === 'multiply' && (await lay(I.B)).blend === 'multiply' && !(await lay(I.C)).blend, 'blend mode applies to the selection');
    await w.locator('.psl-top input').fill('40'); await w.locator('.psl-top input').press('Enter'); ok((await lay(I.A)).op === .4 && (await lay(I.B)).op === .4 && (await lay(I.C)).op === 1, 'opacity applies to the selection', [(await lay(I.A)).op, (await lay(I.B)).op]);
    await ev(() => document.activeElement.blur()); await K.press('Escape'); ok(await w.locator('.psl-top select').isDisabled(), 'blend and opacity stay in place (disabled) with nothing selected');

    console.log('Groups');
    await row(I.A).locator('.psl-m').click(); await row(I.B).locator('.psl-m').click({ modifiers: ['Control'] }); await K.press('Control+g');
    const g = await ev(() => design(cdCol()).inside.layers.map(l => l.g || '-'));
    ok(g.filter(x => x !== '-').length === 2 && new Set(g.filter(x => x !== '-')).size === 1 && await w.locator('#pslayers .psgrp').count() === 1, 'Ctrl+G groups the selection (a group row in the panel)', g);
    await K.press('Escape'); let [x, y] = await ctr(I.A); await click(x, y); ok(await sel() === 'AB', 'clicking a member on the canvas picks the whole group', await sel());
    await K.press('Escape'); await w.locator('#pslayers .psgrp .psl-m').click(); ok(await sel() === 'AB', 'clicking the group row picks its layers');
    await w.locator('#pslayers .psgrp .eye').click(); ok((await lay(I.A)).hidden && (await lay(I.B)).hidden && !(await lay(I.C)).hidden, 'the group eye hides the group');
    await w.locator('#pslayers .psgrp .eye').click(); ok(!(await lay(I.A)).hidden, 'and shows it');
    await w.locator('#pslayers .psgrp .nm').dblclick(); await sleep(100); await K.press('Control+a'); await K.type('Logo'); await K.press('Enter'); ok((await lay(I.A)).gn === 'Logo' && (await lay(I.B)).gn === 'Logo', 'rename a group');
    await shot('cd-group-panel');
    await w.locator('#pslayers .psgrp .psl-m').click(); await K.press('Control+Shift+G'); ok(!(await lay(I.A)).g && !(await lay(I.B)).g && await w.locator('#pslayers .psgrp').count() === 0, 'Ctrl+Shift+G ungroups');

    console.log('Canvas selection and transform');
    I = await setup();
    [x, y] = await ctr(I.A); await click(x, y); ok(await sel() === 'A', 'click a layer on the canvas');
    [x, y] = await ctr(I.C); await click(x, y, ['Shift']); ok(await sel() === 'AC', 'Shift-click adds a layer', await sel());
    [x, y] = await ctr(I.B); await click(x, y, ['Control']); ok(await sel() === 'ABC', 'Ctrl-click adds a layer', await sel());
    [x, y] = await ctr(I.A); await click(x, y, ['Control']); ok(await sel() === 'BC', 'Ctrl-click takes one out', await sel());
    [x, y] = await at(60, 100); await click(x, y); ok(await sel() === '', 'clicking empty space lets go of the selection and hides the transform box (owner, 2026-11-28)', await sel());
    [x, y] = await ctr(I.B); await click(x, y); await w.keyboard.press('Escape'); await sleep(100); ok(await sel() === '', 'Esc lets go', await sel());
    let [p0, q0] = await at(8, 22), [p1, q1] = await at(70, 56);
    await M.move(p0, q0); await M.down(); await M.move((p0 + p1) / 2, (q0 + q1) / 2, { steps: 4 }); await M.move(p1, q1, { steps: 4 }); await sleep(100); await shot('cd-marquee'); await M.up(); await sleep(80);
    ok(await sel() === 'AB', 'dragging a box on empty space selects the layers it touches', await sel());
    [p0, q0] = await at(80, 22); [p1, q1] = await at(110, 56); await K.down('Shift'); await drag(p0, q0, p1, q1); await K.up('Shift'); ok(await sel() === 'ABC', 'Shift + box adds to the selection', await sel());
    const xs0 = await ev(() => design(cdCol()).inside.layers.map(l => [l.x, l.y]));
    [x, y] = await ctr(I.B); await drag(x, y, x + 37, y + 23, {}); const xs1 = await ev(() => design(cdCol()).inside.layers.map(l => [l.x, l.y]));
    const dd = xs1.map((v, i) => [v[0] - xs0[i][0], v[1] - xs0[i][1]]);
    ok(Math.abs(dd[0][0]) > 2 && dd.every(d => Math.abs(d[0] - dd[0][0]) < 1e-6 && Math.abs(d[1] - dd[0][1]) < 1e-6), 'dragging moves the selected layers together', dd);
    await shot('cd-multi-selected');
    const B0 = await ev(() => grpBox(selLayers())), ws0 = await ev(() => selLayers().map(l => l.w));
    [x, y] = await at(B0.x1, B0.y1); const [x2, y2] = await at(B0.x1 + 20, B0.y1 + 20 * (B0.y1 - B0.y0) / (B0.x1 - B0.x0)); await drag(x, y, x2, y2);
    const B1 = await ev(() => grpBox(selLayers())), ws1 = await ev(() => selLayers().map(l => l.w)), k = ws1[0] / ws0[0];
    ok(k > 1.1 && ws1.every((v, i) => Math.abs(v / ws0[i] - k) < .01) && Math.abs(B1.x0 - B0.x0) < .05 && Math.abs(B1.y0 - B0.y0) < .05, 'the group box corner resizes every selected layer, the far corner stays put', { k, ws0, ws1, B0, B1 });
    await shot('cd-group-resized');
    await K.press('Escape');

    console.log('Handles past the sheet edge (spine)');
    const sp = await ev(async () => { cdAct('cd-sheet', { dataset: { k: 'spineL' } }); const sh = SHEETS.spineL, sd = design(cdCol()).spineL; sd.layers = sd.layers.filter(l => l.name !== 'Tall');
      const L = addLayer({ type: 'shape', shape: 'rect', color: '#f80', w: 18, ar: 1, x: sh.w / 2, y: sh.h / 2, name: 'Tall' }); draw2D(); await new Promise(r => setTimeout(r, 200)); const r = $('#cd2d').getBoundingClientRect(), p = UI.p2d;
      return { id: L.id, top: r.top, bottom: r.bottom, hx: r.left + (L.x + BLEED) * p, hy: r.top + (L.y - 9 + BLEED) * p, h0: layerH(L) }; });
    ok(sp.hy < sp.top - 10, 'the layer reaches past the thin spine', sp);
    const px = await ev(([x, y]) => { const ov = $('#cd2dx'), v = $('#cdview').getBoundingClientRect(), c = ov.getContext('2d'), d = Math.min(2, devicePixelRatio || 1), q = c.getImageData(Math.round((x - v.left) * d), Math.round((y - v.top) * d), 1, 1).data; return [...q]; }, [sp.hx, sp.hy]);
    ok(px[3] > 200, 'its top handle is drawn on the overlay outside the sheet', px);
    await shot('cd-spine-handles');
    await drag(sp.hx, sp.hy, sp.hx, sp.hy - 40); const h1 = await ev(id => layerH(findLayer(id).L), sp.id);
    ok(h1 > sp.h0 + 3, 'and it can be grabbed there to resize', [sp.h0, h1]);
    await ev(() => { design(cdCol()).spineL.layers = design(cdCol()).spineL.layers.filter(l => l.name !== 'Tall'); cdPick('spineL', []); renderCdPanel(); draw2D(); });

    console.log('Pan with the right or middle mouse button (print sheet)');
    I = await setup();
    await ev(async () => { S.cd.zoom = 3; draw2D(); await new Promise(r => setTimeout(r, 200)); const s = $('#psscroll'); s.scrollLeft = s.scrollWidth / 3; s.scrollTop = s.scrollHeight / 3; });
    const scv = () => ev(() => { const s = $('#psscroll'); return [s.scrollLeft, s.scrollTop]; });
    const sb = await ev(() => { const s = $('#psscroll'), r = s.getBoundingClientRect(); return { cx: r.left + s.clientWidth / 2, cy: r.top + s.clientHeight / 2 }; });
    let s0 = await scv(); await drag(sb.cx, sb.cy, sb.cx - 120, sb.cy - 80, { button: 'right' }); let s1 = await scv();
    ok(Math.abs(s1[0] - s0[0] - 120) < 3 && Math.abs(s1[1] - s0[1] - 80) < 3, 'right-drag pans the sheet', [s0, s1]);
    ok(await w.locator('#ctx').count() === 0, 'no menu after a right-drag');
    s0 = await scv(); await drag(sb.cx, sb.cy, sb.cx + 60, sb.cy + 40, { button: 'middle' }); s1 = await scv();
    ok(Math.abs(s0[0] - s1[0] - 60) < 3 && Math.abs(s0[1] - s1[1] - 40) < 3, 'middle-drag pans too', [s0, s1]);
    await M.click(sb.cx, sb.cy, { button: 'right' }); await sleep(200); ok(await w.locator('#ctx').count() === 1, 'a plain right click still opens the menu');
    await K.press('Escape'); await sleep(100); if (await w.locator('#ctx').count()) await ev(() => closeCtx());

    console.log('Parts bar and scroll bars (the Content Drawer is the app-wide one now: it is not in the canvas)');
    const geo = await ev(() => { const s = $('#psscroll'), r = s.getBoundingClientRect(), bar = r.top + s.clientHeight, f = $('#psfaces').getBoundingClientRect(), th = getComputedStyle(s, '::-webkit-scrollbar-thumb').backgroundColor;
      return { sbH: s.offsetHeight - s.clientHeight, sbW: s.offsetWidth - s.clientWidth, bar, faces: f.bottom, thumb: th, hasX: s.scrollWidth > s.clientWidth }; });
    ok(geo.hasX && geo.sbH > 0 && geo.sbH <= 12 && geo.sbW <= 12, 'thin scroll bars', geo);
    ok(geo.faces <= geo.bar - 11.5, 'the parts bar sits 12px above the scroll bar', geo);
    await shot('cd-scrollbar-light');
    await ev(() => { S.prefs.theme = 'dark'; applyPrefs(); draw2D(); }); await sleep(400); await shot('cd-scrollbar-dark');
    await ev(() => { S.prefs.theme = 'light'; applyPrefs(); draw2D(); }); await sleep(300);

    console.log('Parts bar: 3D case only, compact, foldable');
    ok(await ev(() => S.cd.view === '2d' && $('#psfaces').hidden && !$('#psfaces').innerHTML), 'the parts bar is hidden on the print sheet');
    { const has = await ev(async () => { if (c3Off()) return false; cdAct('cd-view', { dataset: { k: '3d' } }); for (let i = 0; i < 80 && !(C3 && !C3.building && C3.r.domElement.isConnected); i++) await new Promise(r => setTimeout(r, 100)); return !!C3; });
      if (!has) console.log('  (3D is off here: skipped)');
      else { await sleep(800); await ev(() => { S.prefs.psfFold = false; renderPsFaces(); });
        const g = () => ev(() => { const f = $('#psfaces'), r = f.getBoundingClientRect(), cv = $('#cdview').getBoundingClientRect(); return { hidden: f.hidden, folded: f.classList.contains('psf-folded'), h: Math.round(r.height), w: Math.round(r.width), mid: Math.abs((r.left + r.right) / 2 - (cv.left + cv.right) / 2) < 40, low: r.bottom > cv.bottom - 60, btns: [...f.querySelectorAll('button')].map(b => b.textContent.trim()), toggle: f.querySelectorAll('.psf-tog').length, fold: S.prefs.psfFold }; });
        let b = await g(); ok(!b.hidden && !b.folded && b.mid && b.low && b.toggle === 1 && (b.btns.includes('Assembled') || b.btns.includes('All parts')), 'shown in the 3D case at the lower centre, with one Assembled / All parts toggle', b);
        ok(b.h <= 32, 'compact: small pills', b.h); await shot('cd-parts-bar-3d');
        await w.locator('#psfaces .psf-fold').click(); await sleep(300); b = await g();
        ok(b.folded && b.fold === true && b.btns.length === 1 && b.w < 220, 'the chevron folds it to a slim tab showing the current part', b);
        await ev(() => save()); await sleep(1200); await w.reload().catch(() => { }); await sleep(7000); await w.setViewportSize({ width: 1500, height: 900 }).catch(() => { });
        await ev(async () => { const t = ms => new Promise(r => setTimeout(r, ms)); S.prefs.uiMode = 'advanced'; act('nav', { dataset: { view: 'cd' } }); await t(800); S.cd.home = false; cdOpenTab(cdList()[0].id, false); await t(1500); if (S.cd.view !== '3d') cdAct('cd-view', { dataset: { k: '3d' } }); await t(2500); });
        b = await g(); ok(b.folded && !b.hidden, 'the folded state survives a reload', b);
        await w.locator('#psfaces .psf-fold').click(); await sleep(300); b = await g(); ok(!b.folded && b.btns.length > 3 && b.fold === false, 'a click on the tab expands it again', b);
        await ev(() => { cdAct('cd-view', { dataset: { k: '2d' } }); }); await sleep(800);
        ok(await ev(() => $('#psfaces').hidden), 'back on the print sheet it is hidden again'); } }

    console.log('Typeable slider values');
    I = await setup(); await row(I.A).locator('.psl-m').click();
    const rv = k => w.locator(`#cdpanel input[data-rv="${k}"]`);
    await rv('rot').click(); ok(await ev(() => { const t = document.activeElement; return t.dataset.rv === 'rot' && t.selectionStart === 0 && t.selectionEnd === t.value.length; }), 'clicking the value selects it');
    await K.type('200'); await K.press('Enter'); ok((await lay(I.A)).rot === -160 && await ev(() => $('#cdpanel input[type=range][data-cdl="rot"]').value) === '-160', 'typed turn wraps to -180..180 and the slider follows', (await lay(I.A)).rot);
    await rv('w').click(); await K.type('999'); await K.press('Enter'); ok((await lay(I.A)).w === 260, "typed width is held to the slider's range", (await lay(I.A)).w);
    await rv('rot').click(); await K.press('ArrowUp'); ok((await lay(I.A)).rot === -159, 'Up adds 1'); await K.press('Shift+ArrowUp'); ok((await lay(I.A)).rot === -149, 'Shift+Up adds 10');
    await K.type('45'); await K.press('Escape'); ok((await lay(I.A)).rot === -149 && await rv('rot').inputValue() === '-149', 'Esc cancels');
    await rv('w').click(); await K.type('42.5'); await w.locator('#pslayers .psl-top').first().click({ position: { x: 5, y: 5 } }).catch(() => { }); /* the empty strip at the top of the layer list (not a panel tab) */ await sleep(100); ok((await lay(I.A)).w === 42.5, 'clicking away applies', (await lay(I.A)).w);
    ok(await ev(() => $('#cdpanel input[data-rv="w"] + em').textContent) === 'mm', 'the unit follows the number');
    await rv('rot').click(); await K.type('12'); await shot('cd-typeable-value'); await K.press('Enter');

    console.log('3D view');
    const has3d = await ev(async () => { if (c3Off()) return false; cdAct('cd-view', { dataset: { k: '3d' } }); for (let i = 0; i < 80 && !(C3 && !C3.building && C3.r.domElement.isConnected); i++) await new Promise(r => setTimeout(r, 100)); return !!C3; });
    if (!has3d) console.log('  (3D is off here: skipped)');
    else {
      I = await ev(async () => { cdAct('cd-sheet', { dataset: { k: 'front' } }); const sd = design(cdCol()).front; sd.layers = sd.layers.filter(l => !['A3', 'B3'].includes(l.name)); const ids = {};
        [['A3', 35], ['B3', 85]].forEach(([n, x]) => { ids[n] = addLayer({ type: 'shape', shape: 'rect', color: '#fff', w: 22, ar: 1, x, y: 40, name: n }).id; }); cdPick('front', []); renderCdPanel(); cdDirty(); await new Promise(r => setTimeout(r, 2200)); return ids; });
      const scr = id => ev(id => { const L = findLayer(id).L, F = x3Frame('front', L.x, L.y), q = x3Scr(x3W(F, L.x, L.y)), r = C3.r.domElement.getBoundingClientRect(); return [r.left + q[0], r.top + q[1]]; }, id);
      [x, y] = await scr(I.A3); await click(x, y); [x, y] = await scr(I.B3); await click(x, y, ['Shift']); ok(await sel() === 'A3B3', '3D: Shift-click selects several layers', await sel());
      const t0 = [await lay(I.A3), await lay(I.B3)]; [x, y] = await scr(I.A3); await drag(x, y, x + 40, y + 25); const t1 = [await lay(I.A3), await lay(I.B3)];
      const d0 = [t1[0].x - t0[0].x, t1[0].y - t0[0].y], d1 = [t1[1].x - t0[1].x, t1[1].y - t0[1].y];
      ok(Math.abs(d0[0]) > 2 && Math.abs(d0[0] - d1[0]) < 1e-6 && Math.abs(d0[1] - d1[1]) < 1e-6, '3D: dragging moves the selected layers together', [d0, d1]);
      await shot('cd-3d-multi');
      const c0 = await ev(() => ({ px: C3.px || 0, py: C3.py || 0, ry: C3.ty, rx: C3.tx })), cv = await ev(() => { const r = C3.r.domElement.getBoundingClientRect(); return [r.left + 60, r.top + 60]; });
      await drag(cv[0], cv[1], cv[0] + 150, cv[1] + 60, { button: 'right' }); await sleep(600);
      const c1 = await ev(() => ({ px: C3.px || 0, py: C3.py || 0, ry: C3.ty, rx: C3.tx, cam: [C3.cam.position.x, C3.cam.position.y] }));
      ok(c1.px < c0.px - 1 && c1.py > c0.py + .3 && c1.ry === c0.ry && c1.rx === c0.rx, '3D: right-drag slides the camera, it does not turn the case', [c0, c1]);
      ok(await w.locator('#ctx').count() === 0, '3D: no menu after a right-drag');
      await shot('cd-3d-panned');
      await drag(cv[0], cv[1], cv[0] - 50, cv[1], { button: 'middle' }); ok(await ev(() => C3.px) > c1.px + .3, '3D: middle-drag pans too');
      await M.click(cv[0], cv[1], { button: 'right' }); await sleep(200); ok(await w.locator('#ctx').count() === 1, '3D: a plain right click opens the menu');
      await K.press('Escape'); if (await w.locator('#ctx').count()) await ev(() => closeCtx());
      await ev(() => cdAct('cd-resetview', { dataset: {} })); ok(await ev(() => !C3.px && !C3.py), 'Reset view centres the camera again');
      await ev(() => { const sd = design(cdCol()).front; sd.layers = sd.layers.filter(l => !['A3', 'B3'].includes(l.name)); cdPick('front', []); renderCdPanel(); cdDirty(); });
    }
    console.log('Simple view: the 3D case sits still');
    { const spin = async mode => ev(async mode => { const t = ms => new Promise(r => setTimeout(r, ms)); S.prefs.uiMode = mode; S.prefs.uiModeBy = {}; UI.cdv = UI.cdv || {}; UI.cdv.auto = true; /* Auto-rotate left on */ act('nav', { dataset: { view: 'library' } }); await t(500); act('nav', { dataset: { view: 'cd' } }); await t(1000); cdOpenTab(cdList()[0].id, false); await t(1200); S.cd.view = '3d'; refresh(); await t(1500);
        const a = C3.ty; await t(1200); return { sx: !!document.getElementById('sx'), auto: !!cdV().auto, moved: Math.abs(C3.ty - a), btn: ([...document.querySelectorAll('.sx-3dc .btn')].find(b => /spin/i.test(b.textContent)) || {}).textContent }; }, mode);
      const sm = await spin('simple'); ok(sm.sx && !sm.auto && sm.moved < .001 && sm.btn === 'Spin', 'Simple view: the case does not auto-spin, even if Auto-rotate was left on', sm);
      const st = await ev(async () => { const t = ms => new Promise(r => setTimeout(r, ms)); await t(100); const b = [...document.querySelectorAll('.sx-3dc .btn')].find(x => /spin/i.test(x.textContent)); b.click(); await t(200); const a = C3.ty; await t(1000); return { auto: !!cdV().auto, label: ([...document.querySelectorAll('.sx-3dc .btn')].find(x => /spin/i.test(x.textContent)) || {}).textContent, moved: C3.ty - a }; });
      ok(st.auto && st.label === 'Stop spin' && st.moved > .02, 'the Spin key still starts it in Simple view', st);
      const ad = await spin('advanced'); ok(!ad.sx && ad.auto && ad.moved > .02, 'Advanced keeps its current behavior (Auto-rotate on spins)', ad);
      await ev(() => { cdV().auto = false; }); }
  } catch (e) { fails++; console.log('  FAIL (error) ' + e.stack); }
  try { /* the vinyl jacket: its top and bottom edge strips sit behind the front and back faces, so the card colour cannot z-fight through the print */
    const j = await ev(async () => { const t = ms => new Promise(r => setTimeout(r, ms)); const c = cdCol(); cdTabSet(c, true); await t(1500); if (!C3 || !C3.vinyl) { buildCase(); await t(800); } const J = C3 && C3.vJacket; if (!J) return null; const edge = J.children.find(m => m.geometry && m.geometry.type === 'BufferGeometry' && !m.userData.sheet), face = J.children.find(m => m.userData.sheet === 'vFront'); edge.geometry.computeBoundingBox(); return { depth: edge.geometry.boundingBox.max.z - edge.geometry.boundingBox.min.z, edgeZ: edge.geometry.boundingBox.max.z, faceZ: face.position.z }; });
    ok(j && j.edgeZ < j.faceZ - .01, 'vinyl jacket: top/bottom edge strips are set back from the front face (no z-fighting)', j);
  } catch (e) { fails++; console.log('  FAIL (vinyl jacket) ' + e.stack); }
  ok(errs.length === 0, 'no page errors', errs);
  console.log(`\n${passes} passed, ${fails} failed`); await app.close(); process.exit(fails ? 1 : 0);
})();
