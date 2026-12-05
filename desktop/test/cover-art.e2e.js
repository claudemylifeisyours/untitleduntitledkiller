// Cover art end-to-end test in the real Electron app (bh-coverart, bh-cover-stickers): a square album cover (3000 × 3000 px) beside a
// project's CD and vinyl. It is its own document and its own panel, not a template: the Template switch is Printer (CD100) | Vinyl, and the
// Cover Art panel (Advanced: Window › Cover Art; Simple: the Cover art tile, in every document) makes it, opens it and holds its layouts,
// title and artist, the Parental Advisory label, Use as cover art and the exports. Saving it puts a 3000 px PNG in the Content Drawer
// (Album Covers › <project>; unchanged: no copy; changed: the same day's file is replaced). Simple shows its Layers in the left column; the
// wheel zooms and pans its flat canvas. The Creator page (one sidebar item) lists projects; a project shows Covers (with PSD and AI files,
// copied into its data folder or linked, and images linked to them), CDs and Vinyls, with New cover / New CD / New vinyl.
// Also: undo kept apart from the CD, the editable design file and cloud sync, and the tab opening again after a restart.
// Run (Linux):  xvfb-run -a -s "-screen 0 1600x1000x24" node desktop/test/cover-art.e2e.js
// Env: ELECTRON (electron binary), PLAYWRIGHT (module path), COMPASS_CFG (a copy of an app data folder holding at least one CD with a cover
// and no cover art yet; used as XDG_CONFIG_HOME, so it must contain "Tamed Player"; the test changes it), SHOTS (folder for screenshots,
// optional). Build first: cd desktop && node make-page.js
const path = require('path'), fs = require('fs'), os = require('os');
const { _electron } = require(process.env.PLAYWRIGHT || 'playwright');
const JSZip = require('../app/lib/jszip.min.js');
const D = path.join(__dirname, '..'), SHOTS = process.env.SHOTS || '', sleep = ms => new Promise(r => setTimeout(r, ms));
const EXE = process.env.ELECTRON || path.join(D, 'node_modules/electron/dist/electron');
let fails = 0, passes = 0; const ok = (cond, what, info) => { if (cond) { passes++; console.log('  ok  ' + what); } else { fails++; console.log('  FAIL ' + what + (info !== undefined ? '  ' + JSON.stringify(info) : '')); } };
/* a data folder the app may write to without asking (the Covers' copied PSDs go there) */
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'compass-art-')), DATA = path.join(TMP, 'data');
const launch = async () => {
  const app = await _electron.launch({ executablePath: EXE, args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', D], cwd: D, env: { ...process.env, ...(process.env.COMPASS_CFG ? { XDG_CONFIG_HOME: process.env.COMPASS_CFG } : {}) } });
  const w = await app.firstWindow(), errs = []; w.on('pageerror', e => errs.push(String(e.stack || e.message).slice(0, 400)));
  await w.setViewportSize({ width: 1500, height: 900 }).catch(() => { }); await sleep(6000); return { app, w, errs };
};
(async () => {
  if (!process.env.COMPASS_CFG) process.env.COMPASS_CFG = await require('./make-fixture').fresh();
  if (process.env.COMPASS_CFG) { const f = path.join(process.env.COMPASS_CFG, 'Tamed Player', 'data-folders.json'); let L = []; try { L = JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { } fs.mkdirSync(DATA, { recursive: true }); fs.writeFileSync(f, JSON.stringify([...L, DATA])); }
  let { app, w, errs } = await launch(); const allErrs = [];
  const shot = async n => { if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await w.screenshot({ path: path.join(SHOTS, n + '.png') }); } };
  const ev = (f, a) => w.evaluate(f, a), K = () => w.keyboard, M = () => w.mouse;
  const wait = (f, a, ms = 6000) => w.waitForFunction(f, a, { timeout: ms }).then(() => true).catch(() => false);
  const P = s => '#ps [data-pb="cover"] ' + s; /* inside the Cover Art panel */
  let id = null;
  try {
    /* a project with a cover and no cover art yet; Advanced, the Creator, its CD tab */
    id = await ev(() => { const c = cdList().find(x => x.cover && srcs['art:' + x.cover] && !artHas(x) && !cdNoEdit(x) && cdOk(x) && !x.example && S.cols.includes(x)); return c ? c.id : null; });
    ok(!!id, 'there is a project with a cover and no cover art', id);
    await ev(async id => { const t = ms => new Promise(r => setTimeout(r, ms)); S.prefs.theme = 'dark'; applyPrefs(); S.prefs.uiMode = 'advanced'; S.prefs.uiModeBy = {}; S.prefs.sxSeen = 1; S.cd.lock = false; S.cd.tool = 'move'; act('nav', { dataset: { view: 'cd' } }); await t(800); S.cd.home = false; cdOpenTab(id, false); await t(1500); S.cd.view = '2d'; refresh(); await t(600); }, id);
    const name = await ev(id => col(id).name, id), cover0 = await ev(id => col(id).cover, id), covers0 = await ev(id => col(id).covers.length, id);
    const cdJson = () => ev(id => { const { vinyl, art, stickers, $, ...cd } = S.cd.designs[id]; return JSON.stringify(cd); }, id);
    const cd0 = await cdJson();

    console.log('Template switch and the Cover Art panel');
    const seg = () => ev(() => [...$$('#cdpanel .seg[data-slide="cdfmt"] button')].map(b => b.dataset.k + (b.classList.contains('on') ? '*' : '')).join());
    await ev(() => { cdPick(S.cd.sheet, []); renderCdPanel(); }); await sleep(300);
    ok(await seg() === 'cd100*,vinyl', 'Template switch: Printer (CD100) | Vinyl only', await seg());
    ok(await ev(() => !!PSU_P.cover && PSU_MENU.window.flatMap(f => f()).some(i => i.act === 'cd-ps-win' && i.k === 'cover')), 'Window › Cover Art lists the panel');
    const im = await ev(() => { const items = PSU_MENU.image.flatMap(f => f()).flatMap(i => [i, ...(i.sub || [])]); return { tmpl: items.filter(i => i.act === 'cd-fmt').map(i => i.k), panel: items.some(i => i.act === 'cd-ps-open' && i.k === 'cover') }; });
    ok(im.tmpl.join() === 'cd100,vinyl' && im.panel, 'Image menu: two templates and Cover Art… (the panel)', im);
    await ev(() => psuOpen('cover')); await sleep(500);
    ok(await w.locator(P('[data-act="cd-artnew"]')).count() === 1 && /New cover art for/.test(await w.locator(P('[data-act="cd-artnew"]')).innerText()), 'the panel offers New cover art for this project');
    await shot('art-panel-advanced-cd');
    await w.locator(P('[data-act="cd-artnew"]')).click(); await sleep(1500);
    const st = await ev(id => { const c = col(id), A = S.cd.designs[id].art, L = A && A.art.layers[0], b = L && lbox(L); return { has: artHas(c), cv: S.cd.cv[id], tabs: S.cd.tabs, sheet: S.cd.sheet, view: S.cd.view, keys: sheetKeys(), first: L && { type: L.type, src: L.src }, box: b, cover: c.cover, on: ($('.psd.on') || {}).textContent || '' }; }, id);
    ok(st.has && st.cv === 'a' && st.tabs.includes(id + '~a'), 'a cover art document is made, in its own tab (id~a)', st);
    ok(st.on.includes('Cover art'), 'its tab is the open one and says Cover art', st.on);
    ok(st.sheet === 'art' && st.keys.length === 1 && st.keys[0] === 'art', 'one square sheet', st.keys);
    ok(await ev(() => SHEETS.art.w === SHEETS.art.h && Math.round(SHEETS.art.w * PRINTMM) === 3000), 'the sheet is square, 3000 px at 300 dpi');
    ok(st.first && st.first.type === 'img' && st.first.src === 'art:' + st.cover && st.box.x0 <= 0 && st.box.y0 <= 0 && st.box.x1 >= 254 && st.box.y1 >= 254, "it starts from the project's cover, filling the square", st);
    ok(st.view === '2d', 'it opens flat (no 3D)');
    ok(await cdJson() === cd0, 'the CD is not changed');
    ok(!(await ev(id => artHas(col(id)) && cdTabMenu(col(id)).flatMap(i => i.sub || [i]).some(i => i.act === 'cd-tabnewa' && i.id === id), id)), 'New cover art is no longer offered for it');
    ok(await ev(() => !$$('#cdpanel .seg[data-slide="cdfmt"]').length), 'the cover art has no Template switch (it is not a template)');

    console.log('No CD-only panels (Advanced)');
    const adv = await ev(() => ({ faces: $('#psfaces').hidden, view: !!$('.psd-view') && $('.psd-view').hidden, cases: $$('#cdpanel [data-act="cd-case"], #cdpanel [data-act="cd-tray"]').length, tl: $$('#psopts [data-act="cd-tracklist"], #psopts [data-act="cd-import"]').length, use: $$('#ps [data-pb="cover"] [data-act="cd-artuse"]').length, meter: $$('#cdpanel .meter').length }));
    ok(adv.faces && adv.view, 'the parts bar and the 3D case | Print sheet switch are hidden', adv);
    ok(!adv.cases && !adv.tl && !adv.meter, 'no case, tray, song time or Update tracklist', adv);
    ok(adv.use === 1, 'the Cover Art panel has Use as cover art', adv);
    ok(await ev(() => { cdAct('cd-view', { dataset: { k: '3d' } }); return S.cd.view; }) === '2d', 'asking for 3D keeps it flat');
    const im2 = await ev(() => { const items = PSU_MENU.image.flatMap(f => f()).flatMap(i => [i, ...(i.sub || [])]); return { case: items.some(i => i.label === 'Case'), lay: items.some(i => i.label === 'Cover Art Layout'), tl: items.some(i => i.act === 'cd-tracklist') }; });
    ok(!im2.case && !im2.tl && im2.lay, 'Image menu: cover layouts, no Case or Update Tracklist', im2);
    ok(await ev(() => !PSU_MENU.view.flatMap(f => f()).some(i => i.label === '3D Case')), 'View menu has no 3D Case');

    console.log('Back and forth');
    await ev(id => cdOpenTab(id, false), id); await sleep(1200); await ev(() => { cdAct('cd-view', { dataset: { k: '2d' } }); psuOpen('cover'); }); await sleep(600);
    let f = await ev(id => ({ cv: S.cd.cv[id] || null, sheet: S.cd.sheet, art: artOn(cdCol()), tabs: S.cd.tabs.filter(k => k.startsWith(id)) }), id);
    ok(!f.cv && !f.art && f.sheet !== 'art' && f.tabs.includes(id + '~a'), 'the CD tab opens; the cover art tab stays', f);
    ok(await w.locator(P('[data-act="cd-artopen"]')).count() >= 1 && await w.locator(P('canvas[data-artprev]')).count() === 1, 'from the CD the panel shows the cover art and Open the cover art');
    await w.locator(P('button.pso-btn[data-act="cd-artopen"]')).click(); await sleep(1200);
    f = await ev(id => ({ cv: S.cd.cv[id], sheet: S.cd.sheet, view: S.cd.view, n: S.cd.tabs.filter(k => k === id + '~a').length }), id);
    ok(f.cv === 'a' && f.sheet === 'art' && f.view === '2d' && f.n === 1, 'Open the cover art goes back to the same tab, flat', f);

    console.log('Edit in Advanced');
    const art = () => ev(id => JSON.parse(JSON.stringify(S.cd.designs[id].art.art.layers)), id);
    const n0 = (await art()).length;
    await w.locator('#pslfoot [data-act="cd-addtext"]').click(); await sleep(400);
    let ls = await art(); const T = ls[ls.length - 1];
    ok(ls.length === n0 + 1 && T.type === 'text', 'New text layer goes on the cover art', ls.length);
    ok(await ev(() => !!$('#pslayers') && $('#pslayers').textContent.includes('Cover art')), 'the Layers panel shows the Cover art group');
    const ctr = await ev(tid => { const f = findLayer(tid), r = $('#cd2d').getBoundingClientRect(), p = UI.p2d; return [r.left + (f.L.x + BLEED) * p, r.top + (f.L.y + BLEED) * p]; }, T.id);
    await M().move(ctr[0], ctr[1]); await M().down(); await M().move(ctr[0] + 60, ctr[1] + 40, { steps: 8 }); await M().up(); await sleep(300);
    const T2 = (await art()).find(l => l.id === T.id);
    ok(T2 && T2.x > T.x + 5 && T2.y > T.y + 3, 'dragging it on the canvas moves it', [T.x, T.y, T2 && T2.x, T2 && T2.y]);
    await ev(() => document.activeElement && document.activeElement.blur && document.activeElement.blur());
    await K().press('Control+z'); await sleep(300); await K().press('Control+z'); await sleep(300);
    ok((await art()).length === n0, 'undo takes the new layer away again', (await art()).length);
    ok(await cdJson() === cd0, 'undo on the cover art never changes the CD');
    await K().press('Escape'); await ev(() => psuOpen('cover')); await sleep(300);
    await w.locator(P('[data-act="cd-artlay"][data-k="corner"]')).click(); await sleep(900);
    ls = await art(); ok(ls.some(l => l.sm === 'title' && l.type === 'text') && ls.some(l => l.sm === 'artist' && l.type === 'text') && ls.some(l => l.type === 'img' && l.sm === 'cover'), 'a cover layout (in the panel) places the cover, the title and the artist', ls.map(l => l.sm));
    ok(await ev(id => designSet(col(id)).alts.some(d => /^Before /.test(d.$.name)), id), 'the design from before is kept under Designs');
    await w.locator(P('[data-act="cd-artadv"]')).click(); await sleep(900);
    ls = await art(); const adL = ls.find(l => l.sm === 'advisory');
    ok(adL && adL.type === 'img' && adL.x > 254 / 2 && adL.y > 254 / 2 && adL.x + adL.w / 2 <= 254 - 12.6, 'Parental advisory label: bottom right, inside the safe line', adL);
    await w.locator(P('[data-act="cd-artplace"][data-k="bottom"]')).click(); await sleep(400);
    ls = await art(); { const t = ls.find(l => l.sm === 'title'), a = ls.find(l => l.sm === 'artist'), lab = ls.find(l => l.sm === 'advisory'), lb = await ev(L => lbox(L), lab), ab = await ev(L => lbox(L), a);
      ok(t.y > 254 / 2 && a.y > t.y && ab.y1 <= lb.y0 + .5, 'Bottom puts the title and artist low, above the label', { t: t.y, a: a.y, ab, lb }); }
    await w.locator(P('[data-act="cd-artplace"][data-k="top"]')).click(); await sleep(400);
    ls = await art(); ok(ls.find(l => l.sm === 'title').y < 254 / 3, 'Top puts them at the top', ls.find(l => l.sm === 'title').y);
    await shot('art-panel-advanced');
    console.log('Wheel (Advanced)');
    { await ev(() => { S.cd.zoom = 1; draw2D(); }); const r = await ev(() => { const b = $('#psscroll').getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2]; }); await M().move(r[0], r[1]);
      for (let i = 0; i < 3; i++) { await M().wheel(0, -120); await sleep(120); } ok(await ev(() => S.cd.zoom > 1), 'the wheel zooms the cover art sheet', await ev(() => S.cd.zoom)); await ev(() => { S.cd.zoom = 1; draw2D(); }); }
    await ev(async () => { S.prefs.theme = 'light'; applyPrefs(); refresh(); await new Promise(r => setTimeout(r, 900)); });
    await shot('art-adv-light');
    ok(await ev(() => { const b = getComputedStyle(document.querySelector('#ps')).backgroundColor; return !!b; }), 'Advanced draws in light mode');

    console.log('Edit in Simple');
    await ev(async () => { S.prefs.theme = 'dark'; applyPrefs(); act('edm-set', { dataset: { ed: 'cd', k: 'simple' } }); await new Promise(r => setTimeout(r, 1200)); });
    const sx = await ev(() => ({ fmt: $('#sx') && $('#sx').dataset.fmt, docs: [...$$('#sx [data-act="cd-sx-fmt"]')].map(b => b.dataset.k + (b.classList.contains('on') ? '*' : '')).join(), doc: !!$('#sx .sx-doc'), view: $$('#sx [data-act="cd-sx-view"]').length, part: $$('#sx [data-act="cd-sx-partmenu"]').length, rail: [...$$('#sxrail .sx-part')].map(b => b.dataset.k), tools: [...$$('#sxslot .sx-tool')].map(b => b.dataset.k) }));
    ok(sx.fmt === 'art' && sx.docs === 'cd,vinyl' && sx.doc, 'Simple: the Template switch is CD | Vinyl; the cover art shows as the open document', sx);
    ok(sx.view === 0 && sx.part === 0, 'Simple: no Flat | 3D switch and no Part menu', sx);
    ok(sx.rail.join() === 'art', 'Simple: the left column shows the cover', sx.rail);
    ok(sx.tools.join() === 'layouts,photo,text,shapes,bg,cover', 'Simple: Layouts, Photo, Text, Shapes, Background and Cover art; no Song list or Case', sx.tools);
    console.log('Layers in the left column (Simple)');
    const rows = () => ev(() => [...$$('#sxrail .sx-rlyr .sx-tlr')].map(r => r.dataset.lid));
    ok(await ev(id => { const n = sxBlocks(S.cd.designs[id].art.art).length; return n > 0 && $$('#sxrail .sx-rlyr .sx-tlr').length === n && $('#sxrail .sx-rlyr').getBoundingClientRect().top > $('#sxrail .sx-part').getBoundingClientRect().bottom; }, id), 'the Layers list sits under the Cover art tile, one row per layer, always shown');
    { const r = await rows(); await w.locator(`#sxrail .sx-tlr[data-lid="${r[1]}"] [data-act="cd-sx-rpick"]`).click(); await sleep(300);
      ok(await ev(lid => UI.cdSel && UI.cdSel.id === lid && UI.sx.tool === 'sel' && $(`#sxrail .sx-tlr[data-lid="${lid}"]`).classList.contains('on'), r[1]), 'clicking a row selects that layer');
      await w.locator(`#sxrail .sx-tlr[data-lid="${r[1]}"] [data-act="cd-sx-lhide"]`).click(); await sleep(300);
      ok(await ev(lid => findLayer(lid).L.hidden === true && $(`#sxrail .sx-tlr[data-lid="${lid}"]`).classList.contains('off'), r[1]), 'the eye hides it');
      await w.locator(`#sxrail .sx-tlr[data-lid="${r[1]}"] [data-act="cd-sx-lhide"]`).click(); await sleep(300);
      await w.locator(`#sxrail .sx-tlr[data-lid="${r[1]}"] [data-act="cd-sx-rren"]`).click(); await sleep(400); await w.locator('#m-ask').fill('My layer'); await w.locator('#modal [data-act="ask-ok"]').click(); await sleep(400);
      ok(await ev(lid => findLayer(lid).L.name === 'My layer' && $(`#sxrail .sx-tlr[data-lid="${lid}"] .nm`).textContent === 'My layer', r[1]), 'Rename names it');
      const a0 = await w.locator(`#sxrail .sx-tlr[data-lid="${r[0]}"]`).boundingBox(), b0 = await w.locator(`#sxrail .sx-tlr[data-lid="${r[r.length - 1]}"]`).boundingBox();
      await w.locator(`#sxrail .sx-tlr[data-lid="${r[r.length - 1]}"]`).dragTo(w.locator(`#sxrail .sx-tlr[data-lid="${r[0]}"]`), { targetPosition: { x: 20, y: 4 } }); await sleep(500);
      ok((await rows())[0] === r[r.length - 1], 'dragging a row to the top brings that layer to the front', { before: r, after: await rows(), a0, b0 });
      const nB = (await rows()).length, top = (await rows())[0]; await w.locator(`#sxrail .sx-tlr[data-lid="${top}"] [data-act="cd-sx-rdel"]`).click(); await sleep(400);
      ok((await rows()).length < nB && !(await ev(lid => !!findLayer(lid), top)), 'the bin deletes it');
      await K().press('Control+z'); await sleep(400); ok((await rows()).length === nB, 'and undo brings it back'); }
    console.log('Wheel (Simple)');
    { const r = await ev(() => { const b = $('#sxcv').getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2]; }); await ev(() => sxAct('cd-sx-zoom', { dataset: { k: 'fit' } })); await M().move(r[0] + 40, r[1] + 30);
      for (let i = 0; i < 3; i++) { await M().wheel(0, -120); await sleep(120); }
      const z1 = await ev(() => UI.sx.z); ok(z1 > 1.3, 'the wheel zooms the flat cover art (it did nothing before)', z1);
      const p0 = await ev(() => [...UI.sx.pan]); await K().down('Shift'); await M().wheel(0, 120); await K().up('Shift'); await sleep(200);
      ok(await ev(p => UI.sx.pan[0] !== p[0] && UI.sx.pan[1] === p[1], p0), 'Shift+wheel pans sideways');
      const p1 = await ev(() => [...UI.sx.pan]); await M().down({ button: 'middle' }); await M().move(r[0] + 100, r[1] + 70, { steps: 6 }); await M().up({ button: 'middle' }); await sleep(200);
      ok(await ev(p => Math.abs(UI.sx.pan[0] - p[0] - 60) < 4 && Math.abs(UI.sx.pan[1] - p[1] - 40) < 4, p1), 'a middle drag pans', await ev(() => UI.sx.pan));
      await K().down('Control'); await M().wheel(0, 120); await K().up('Control'); await sleep(200); ok(await ev(z => UI.sx.z < z, z1), 'Ctrl+wheel zooms too');
      for (let i = 0; i < 8; i++) { await M().wheel(0, 120); await sleep(60); } ok(await ev(() => UI.sx.z === 1), 'and back out to 100%'); }
    const nT = (await art()).length; await w.locator('#sxslot .sx-tool[data-k="text"]').click(); await sleep(300);
    ok(await ev(() => !$$('#sxslot [data-act="cd-sx-addtext"][data-k="songs"]').length), 'Add text has no song list on a cover');
    await w.locator('#sxslot [data-act="cd-sx-addtext"][data-k="own"]').click(); await sleep(400);
    await K().press('Control+a'); await K().type('Deluxe Edition'); await sleep(300); await ev(() => document.activeElement && document.activeElement.blur());
    ls = await art(); ok(ls.length === nT + 1 && ls[ls.length - 1].text === 'Deluxe Edition' && ls[ls.length - 1].size > 10, 'Simple: add text and type its words (sized for the big square)', ls[ls.length - 1]);
    await w.locator('#sxslot [data-act="cd-sx-done"]').first().click(); await sleep(300);
    await w.locator('#sxslot .sx-tool[data-k="layouts"]').click(); await sleep(700);
    ok(await ev(() => $$('#sxslot [data-act="cd-sx-layout"]').length) === 10 && await ev(() => $('#sxslot .sx-seg[aria-label="Use on"]').hidden), 'Simple: ten cover layouts (no Use on choice for one square)');
    await w.locator('#sxslot [data-act="cd-sx-layout"][data-k="big"]').click(); await sleep(500); await w.locator('#sxslot [data-act="cd-sx-luse"]').click(); await sleep(800);
    ls = await art(); ok(ls.some(l => l.name === 'Band') && ls.some(l => l.sm === 'title'), 'Simple: Big title layout applied', ls.map(l => l.name || l.sm));
    await w.locator('#sxslot .sx-tool[data-k="cover"]').click(); await sleep(600);
    ok(await ev(() => $$('#sxslot [data-act="cd-sx-artlay"]').length === 10 && $$('#sxslot [data-act="cd-sx-artuse"]').length === 1 && $$('#sxslot [data-act="cd-sx-artexp"]').length === 4), 'Simple: the Cover art tile holds the layouts, Use as cover art and the exports');
    await w.locator('#sxslot [data-act="cd-sx-artplace"][data-k="middle"]').click(); await sleep(300);
    ls = await art(); { const t = ls.find(l => l.sm === 'title'); ok(Math.abs(t.y - 254 / 2) < 40, 'Simple: Cover art › In the middle', t.y); }
    if (!(await art()).some(l => l.sm === 'advisory')) { await w.locator('#sxslot [data-act="cd-sx-artadv"]').click(); await sleep(900); }
    ok((await art()).some(l => l.sm === 'advisory'), 'Simple: Parental advisory label on');
    await sleep(500); await shot('art-panel-simple');
    await ev(async () => { S.prefs.theme = 'light'; applyPrefs(); refresh(); await new Promise(r => setTimeout(r, 900)); });
    await shot('art-simple-light');
    await ev(async () => { S.prefs.theme = 'dark'; applyPrefs(); refresh(); await new Promise(r => setTimeout(r, 600)); });
    ok(await ev(() => { const r = getComputedStyle($('#sx')); return !!r.getPropertyValue('--sx-acc'); }), 'Simple keeps the theme accent');

    console.log('Template switch (Simple)');
    await w.locator('#sx [data-act="cd-sx-fmt"][data-k="cd"]').click(); await sleep(1200);
    let s2 = await ev(() => ({ fmt: $('#sx').dataset.fmt, rail: $$('#sxrail .sx-part').length, lyr: $$('#sxrail .sx-rlyr').length, tools: [...$$('#sxslot .sx-tool')].map(b => b.dataset.k), cv: S.cd.cv[cdCol().id] || null }));
    ok(s2.fmt === 'cd' && s2.rail > 1 && !s2.lyr && s2.tools.includes('songs') && s2.tools.includes('cover') && !s2.cv, 'CD: its parts and tools come back, with the Cover art tile too', s2);
    await w.locator('#sxslot .sx-tool[data-k="cover"]').click(); await sleep(600);
    ok(await ev(() => !!$('#sxslot canvas[data-artprev]') && $$('#sxslot [data-act="cd-sx-artopen"]').length >= 1), 'from the CD the Cover art tile shows it and Open the cover art');
    await shot('art-panel-simple-cd');
    await w.locator('#sxslot .sx-chip[data-act="cd-sx-artopen"]').click(); await sleep(1200);
    s2 = await ev(() => ({ fmt: $('#sx').dataset.fmt, view: S.cd.view, modal: !!(UI.modal) })); ok(s2.fmt === 'art' && s2.view === '2d' && !s2.modal, 'Cover art again, at once (it exists), flat', s2);

    console.log('Export sizes');
    await ev(() => { window.__saved = []; window.claude.use = async () => ({ save: async ({ filename, data }) => { const b = await createImageBitmap(data); window.__saved.push({ filename, type: data.type, w: b.width, h: b.height, size: data.size }); return { status: 'saved' }; } }); });
    for (const k of ['art-png-3000', 'art-jpg-3000', 'art-png-1500', 'art-jpg-1500']) { await w.locator('#sx [data-act="cd-sx-export"]').click(); await sleep(300); await w.locator(`.sx-eo[data-k="${k}"]`).click(); await wait(n => window.__saved.length >= n, (['art-png-3000', 'art-jpg-3000', 'art-png-1500', 'art-jpg-1500'].indexOf(k) + 1), 20000); }
    let sv = await ev(() => window.__saved);
    const want = [['image/png', 3000], ['image/jpeg', 3000], ['image/png', 1500], ['image/jpeg', 1500]];
    ok(sv.length === 4 && want.every(([t, px], i) => sv[i].type === t && sv[i].w === px && sv[i].h === px), 'Simple Export: PNG and JPEG at 3000 and 1500 px, square', sv);
    ok(sv.every(s => s.filename.startsWith(name.replace(/[\\/:*?"<>|]+/g, ' ').trim()) && /cover art (3000|1500)\.(png|jpg)$/.test(s.filename)), 'file names say cover art and the size', sv.map(s => s.filename));
    await ev(() => { act('edm-set', { dataset: { ed: 'cd', k: 'advanced' } }); }); await sleep(1200);
    await ev(() => { window.__saved = []; }); await w.locator('#pstools [data-act="vw-exportmenu"]').click(); await sleep(300);
    const items = await ev(() => [...$$('#ctx .ctx-i')].map(b => b.dataset.act + ':' + (b.dataset.k || '')));
    ok(items.includes('cd-artuse:') && ['png-3000', 'jpg-3000', 'png-1500', 'jpg-1500'].every(k => items.includes('cd-artexp:' + k)) && !items.some(i => /cd-print|cd-export3d/.test(i)), 'Advanced Export menu: Use as cover art and the four sizes, no print files or 3D', items);
    await w.locator('#ctx .ctx-i[data-act="cd-artexp"][data-k="jpg-1500"]').click(); await wait(() => window.__saved.length >= 1, null, 20000);
    sv = await ev(() => window.__saved); ok(sv.length === 1 && sv[0].type === 'image/jpeg' && sv[0].w === 1500, 'Advanced: JPEG 1500 px saved', sv);
    await ev(() => { window.__saved = []; cdAct('cd-print', { dataset: {} }); }); await wait(() => window.__saved.length >= 1, null, 20000);
    sv = await ev(() => window.__saved); ok(sv.length === 1 && sv[0].type === 'image/png' && sv[0].w === 3000, 'Print files on the cover art: the 3000 px PNG', sv);

    console.log('Use as cover art, and the Content Drawer');
    await ev(() => { closeCtx(); cdPick(S.cd.sheet, []); renderCdPanel(); psuOpen('cover'); }); await sleep(400); await w.locator(P('[data-act="cd-artuse"]')).click();
    ok(await wait(([id, c0]) => col(id).cover !== c0, [id, cover0], 20000), 'Use as cover art changes the project cover');
    const cv = await ev(async ([id]) => { const c = col(id), i = await createImageBitmap(await DB.get('art:' + c.cover)); return { n: c.covers.length, w: i.width, h: i.height, thumb: !!srcs['thumb:' + c.cover], saved: JSON.parse(localStorage.getItem(KEY)).cols.find(x => x.id === id).cover === c.cover }; }, [id]);
    ok(cv.n === covers0 + 1 && cv.w === 3000 && cv.h === 3000, 'the new cover is the 3000 × 3000 picture; the old one stays in the covers', cv);
    ok(cv.saved && cv.thumb, 'and it is saved, with a thumbnail', cv);
    ok(await wait(id => !!(S.cd.artPng || {})[id], id, 20000), 'Use as cover art also saves its PNG to the Content Drawer');
    const pngOf = () => ev(async id => { const c = col(id), R = S.cd.artPng[id], D = c.drawer, f = drwTypeFolder('acov', c), ups = D.ups.filter(u => (D.items[u.src] || {}).f === f.id), b = await DB.get(R.src), bm = b && await createImageBitmap(b);
      return { R, n: ups.length, names: ups.map(u => u.name), type: b && b.type, w: bm && bm.width, h: bm && bm.height, size: b && b.size, path: drwPathTxt(c, f.id, ups[0] && ups[0].name) }; }, id);
    const pg = await pngOf(), day = await ev(() => artDay());
    ok(pg.n === 1 && pg.names[0] === `${name.replace(/[\\/:*?"<>|]+/g, ' ').trim()} cover ${day}.png`, 'it is named "<project> cover <date>.png"', pg.names);
    ok(pg.type === 'image/png' && pg.w === 3000 && pg.h === 3000, 'a full 3000 × 3000 PNG', pg);
    ok(pg.path === `Album Covers / ${name} / ${pg.names[0]}`, 'in Content Drawer › Album Covers › <project>', pg.path);
    await ev(() => saveNow()); await sleep(2500);
    let pg2 = await pngOf(); ok(pg2.n === 1 && pg2.R.src === pg.R.src && pg2.size === pg.size, 'saving again unchanged adds nothing', pg2);
    await ev(id => { const L = S.cd.designs[id].art.art.layers.find(l => l.sm === 'title'); L.text = 'Changed title'; save(); }, id); await ev(() => saveNow()); await wait(([id, fp]) => S.cd.artPng[id].fp !== fp, [id, pg.R.fp], 20000);
    pg2 = await pngOf(); ok(pg2.n === 1 && pg2.R.src === pg.R.src && pg2.R.fp !== pg.R.fp && pg2.size !== pg.size, 'saving a changed cover the same day replaces that day’s file', { a: pg.R, b: pg2.R });
    await ev(id => { S.cd.artPng[id].day = '2026-01-01'; const L = S.cd.designs[id].art.art.layers.find(l => l.sm === 'title'); L.text = 'Changed again'; save(); }, id); await ev(() => saveNow()); await wait(id => S.cd.artPng[id].day !== '2026-01-01', id, 20000);
    pg2 = await pngOf(); ok(pg2.n === 2 && pg2.R.src !== pg.R.src, 'on another day a changed cover adds a new dated file', pg2.names);
    await ev(() => { dwOpen(true); drwGo(''); }); await sleep(500); /* the one app-wide Content Drawer (the Creator has no drawer of its own) */
    ok(await ev(() => [...$$('#cdrgrid .cdr-a')].map(t => t.dataset.k).filter(k => /^T:/.test(k)).join() === 'T:projects,T:albums,T:acov,T:psd,T:cds,T:vinyls'), 'the Content Drawer opens on its projects, then its types: Projects, Albums, Album Covers, CDs, Vinyls');
    await w.locator('#cdrgrid .cdr-a[data-k="T:acov"]').dblclick(); await sleep(300); await w.locator(`#cdrgrid .cdr-a[data-k="${id}/tyacov"]`).dblclick(); await sleep(500);
    ok(await ev(() => [...$$('#cdrcrumbs .cdr-crumb')].map(b => b.textContent).join(' / ')) === `Content Drawer / Album Covers / ${name}` && await ev(() => $$('#cdrgrid .cdr-a[data-kind="a"]').length) === 2, 'Album Covers › <project> holds the saved PNGs');
    await shot('drawer-album-covers');
    await ev(() => dwOpen(false));
    ok(await ev(id => { const c = col(id); return S.cd.designs[id].art.art.layers.length > 0; }, id), 'the cover art keeps its own layers');

    console.log('Design file, cloud sync');
    const dj = await ev(async id => { const c = col(id), b = await cdEditableBlob(c), z = await JSZip.loadAsync(b), m = JSON.parse(await z.file('design.json').async('string')); return { art: m.art, n: m.design.art && m.design.art.art.layers.length, imgs: m.images.length }; }, id);
    ok(dj.art === true && dj.n > 0, 'the editable design file (design.json) holds the cover art', dj);
    const other = await ev(id => { const c = cdList().find(x => x.id !== id && !artHas(x) && !cdNoEdit(x) && !x.example && cdOk(x) && S.cols.includes(x)); return c ? c.id : null; }, id);
    if (other) { const imp = await ev(async ([id, o]) => { const z = await JSZip.loadAsync(await cdEditableBlob(col(id))); const n = await cdEditableImport(col(o), z, 'test'); return { n, has: artHas(col(o)), cv: S.cd.cv[o], srcs: S.cd.designs[o].art.art.layers.filter(l => l.type === 'img').every(l => !!srcs[l.src]) }; }, [id, other]);
      ok(imp.has && imp.cv === 'a' && imp.srcs && imp.n > 0, 'importing it into another project brings the cover art and opens its tab', imp);
      await ev(id => cdOpenTab(id, 'a'), id); await sleep(800); }
    const ck = await ev(id => { const c = col(id), sd = S.cd.designs[id].art.art, f0 = fp3d(c); sd.layers.push({ id: 'zz-test', type: 'img', src: 'cdimg:zz-test', name: 'x', ar: 1, w: 10, x: 50, y: 50, op: 1, rot: 0 }); const oc = S.cloud; S.cloud = { ...(oc || {}), on: true, scope: 'all' }; /* cloudKeys is only asked while sync is on: with it off no project is chosen */ const keys = cloudKeys(); S.cloud = oc; const f1 = fp3d(c); sd.layers = sd.layers.filter(l => l.id !== 'zz-test'); return { inKeys: keys.includes('cdimg:zz-test'), same3d: f0 === f1, png: projKeys(c).has(S.cd.artPng[id].src) }; }, id);
    ok(ck.inKeys, 'cloud sync lists the cover art pictures');
    ok(ck.png, 'and the Album Covers PNG goes up with the project');
    ok(ck.same3d, 'a cover art edit does not send the 3D CD again');
    ok(await ev(id => { const c = col(id); UI.vw = { flat: true }; try { return !artOn(c) && !!design(c).front; } finally { UI.vw = null; } }, id), 'the viewer and the CD Player never show the cover art as the CD');

    console.log('The Creator page');
    ok(await ev(() => { renderSide(); const b = $('#side .navbtn[data-view="cd"]'); return !!b && b.textContent.trim() === 'Creator' && NAV_ITEMS.find(x => x[0] === 'cd')[1] === 'Creator' && !NAV_ITEMS.some(x => /cover/i.test(x[1])); }), 'one sidebar item, Creator (no separate cover art item)');
    await ev(() => { act('cdh-home', { dataset: {} }); UI.cdh.proj = null; UI.cdh.tab = 'files'; renderMain(); }); await sleep(900);
    ok(await ev(() => [...$$('.cdh-side > .btn')].map(b => b.textContent.trim()).join('|')) === 'New cover|New CD|New vinyl|Open…' && await ev(() => $('.cdh-side [data-act="cdh-new"]').classList.contains('primary')), 'the home: New cover, New CD (the main one), New vinyl, then Open…');
    ok(await ev(id => /Projects/.test($('.cdh-main h2').textContent) && !!$(`.cdh-main .cdf[data-act="cdh-proj"][data-id="${id}"], .cdh-main .cdf-stack[data-act="cdh-proj"][data-id="${id}"]`), id), 'it lists projects; each opens its Creator screen');
    await shot('creator-home');
    await w.locator(`.cdh-main [data-act="cdh-proj"][data-id="${id}"]`).first().click(); await sleep(900);
    const pj = await ev(() => ({ h: [...$$('.cdp-sec > h3')].map(h => [...h.childNodes].find(n => n.nodeType === 3 && n.textContent.trim()).textContent.trim()), crumbs: $('.cdh-crumbs').textContent, covers: [...$('.cdp-sec[data-sec="covers"]').querySelectorAll('.cdf')].map(t => t.dataset.act), adds: $$('.cdp .cdp-new').length, plus: $$('.cdp-sec > h3 .cdp-plus').length }));
    ok(pj.h.join() === 'CDs,Vinyls,Covers,Photoshop & Illustrator' && pj.crumbs.includes(name) && !pj.adds && pj.plus === 4, 'a project shows CDs, Vinyls, Covers and Photoshop & Illustrator, CDs first, each with + in its heading and no + tiles (owner; the sections can be dragged into any order)', pj);
    ok(pj.covers[0] === 'cdh-art' && pj.covers.filter(a => a === 'cdh-png').length === 2 && pj.covers.includes('cdh-cov'), 'Covers: the cover art, the project covers and the Album Covers PNGs', pj.covers);
    await ev(() => { S.prefs.cdpOrder = ['covers', 'cds', 'vinyls', 'psd']; renderMain(); }); await sleep(400); /* Covers on top for the rest (the order is the user's choice) */
    /* a PSD with its thumbnail (image resource 1036), and an AI file */
    const jpg = Buffer.from(await ev(() => { const c = document.createElement('canvas'); c.width = c.height = 160; const x = c.getContext('2d'); x.fillStyle = '#1b4f8a'; x.fillRect(0, 0, 160, 160); x.fillStyle = '#fff'; x.font = 'bold 44px Arial'; x.fillText('PSD', 32, 96); return c.toDataURL('image/jpeg').split(',')[1]; }), 'base64');
    const u32 = n => { const b = Buffer.alloc(4); b.writeUInt32BE(n); return b; }, u16 = n => { const b = Buffer.alloc(2); b.writeUInt16BE(n); return b; };
    const res = Buffer.concat([Buffer.from('8BIM'), u16(1036), Buffer.from([0, 0]), u32(28 + jpg.length), Buffer.alloc(28), jpg, Buffer.alloc((28 + jpg.length) % 2)]);
    const psdF = path.join(TMP, 'Night Cover.psd'), aiF = path.join(TMP, 'Logo Art.ai'); fs.writeFileSync(psdF, Buffer.concat([Buffer.from('8BPS'), u16(1), Buffer.alloc(6), u16(3), u32(3000), u32(3000), u16(8), u16(3), u32(0), u32(res.length), res, u32(0), u16(0)])); fs.writeFileSync(aiF, '%PDF-1.5\n%AI test\n');
    await ev(([id, d]) => { col(id).dataDir = d; }, [id, DATA]);
    await w.locator('.cdp .cdp-plus[data-act="cdh-psdadd"]').scrollIntoViewIfNeeded(); await sleep(400); await w.locator('.cdp .cdp-plus[data-act="cdh-psdadd"]').click(); await sleep(300); { const fc = w.waitForEvent('filechooser'); await w.locator('#ctx .ctx-i[data-act="cdh-psdcopy"]').click(); await (await fc).setFiles(psdF); } await wait(id => (col(id).psds || []).length === 1, id, 10000); await sleep(500);
    const ps1 = await ev(id => { const p = col(id).psds[0]; return { ...p, img: !!srcs[p.thumb], tile: !!$(`.cdp .cdf[data-act="cdh-psd"][data-k="${p.id}"] img`) }; }, id);
    ok(fs.existsSync(path.join(DATA, 'Covers', 'Night Cover.psd')) && ps1.how === 'copy' && ps1.path === path.join(DATA, 'Covers', 'Night Cover.psd'), 'Copy a PSD into the Project: it goes to the project’s data folder (Covers)', ps1);
    ok(ps1.w === 3000 && ps1.img && ps1.tile, 'its size and its own thumbnail (read from the file) show', ps1);
    ok(await ev(([id, t]) => drwPathTxt(col(id), drwTypeFolder('psd', col(id)).id) === 'Photoshop & Illustrator / ' + col(id).name && drwAssets(col(id)).some(a => a.src === t && a.type === 'psd' && drwIn(col(id), a) === 'typsd'), [id, ps1.thumb]), 'the Content Drawer shows it in Photoshop & Illustrator › <project>');
    await w.locator('.cdp .cdp-plus[data-act="cdh-psdadd"]').scrollIntoViewIfNeeded(); await sleep(400); await w.locator('.cdp .cdp-plus[data-act="cdh-psdadd"]').click(); await sleep(300); await w.locator('#ctx .ctx-i[data-act="cdh-psdlink"]').click(); await sleep(400); await w.locator('#m-ask').fill(aiF); await w.locator('#modal [data-act="ask-ok"]').click(); await wait(id => (col(id).psds || []).length === 2, id, 8000); await sleep(400);
    const ai = await ev(id => { const p = col(id).psds[1]; return { ...p, badge: ($(`.cdp .cdf[data-k="${p.id}"] .cdp-badge`) || {}).textContent }; }, id);
    ok(ai.how === 'link' && ai.path === aiF && ai.badge === 'AI', 'Find and Link: an Illustrator file is linked where it is (its path kept)', ai);
    const cvId = await ev(id => col(id).covers[0].id, id);
    await w.locator(`.cdp .cdf[data-act="cdh-cov"][data-k="${cvId}"] .ico`).click(); await sleep(300); await w.locator('#ctx .has-sub', { hasText: 'Link to Photoshop or Illustrator File' }).hover(); await sleep(300);
    await w.locator('#ctxsub .ctx-i', { hasText: 'Night Cover.psd' }).click(); await sleep(500);
    ok(await ev(([id, cv]) => srcLinkOf(col(id), 'cover:' + cv) && srcLinkOf(col(id), 'cover:' + cv).name === 'Night Cover.psd' && /Night Cover\.psd/.test($(`.cdp .cdf[data-k="${cv}"] small`).textContent), [id, cvId]), 'an image in Covers is linked to its PSD, and says so');
    await ev(() => { window.__t = []; const t0 = toast; window.toast = m => { window.__t.push(m); return t0(m); }; });
    await w.locator(`.cdp .cdf[data-act="cdh-psd"][data-k="${ps1.id}"] .ico`).scrollIntoViewIfNeeded(); await sleep(400); await w.locator(`.cdp .cdf[data-act="cdh-psd"][data-k="${ps1.id}"] .ico`).click(); await sleep(300);
    ok(await w.locator('#ctx .ctx-i', { hasText: 'Open in Photoshop' }).count() === 1, 'a PSD offers Open in Photoshop');
    await w.locator('#ctx .ctx-i', { hasText: 'Open in Photoshop' }).click(); await sleep(400);
    ok(await ev(() => psdCanOpen() || window.__t.some(m => /needs the next Compass Music Player installer/.test(m))), 'until the shell can open it, it says the next installer is needed', await ev(() => window.__t));
    const aiM = path.join(TMP, 'moved', 'Logo Art.ai'); fs.mkdirSync(path.dirname(aiM)); fs.renameSync(aiF, aiM); await ev(() => { UI.psdCk = null; renderMain(); }); await sleep(1200);
    ok(await ev(p => { const t = $(`.cdp .cdf[data-k="${p}"]`); return !!t && t.classList.contains('gone') && /Missing/.test(t.textContent); }, ai.id), 'a moved linked file shows as Missing');
    await w.locator(`.cdp .cdf[data-act="cdh-psd"][data-k="${ai.id}"] .ico`).scrollIntoViewIfNeeded(); await sleep(400); await w.locator(`.cdp .cdf[data-act="cdh-psd"][data-k="${ai.id}"] .ico`).click(); await sleep(300); await w.locator('#ctx .ctx-i', { hasText: 'Find It…' }).click(); await sleep(400);
    await w.locator('#m-ask').fill(aiM); await w.locator('#modal [data-act="ask-ok"]').click(); await sleep(400);
    ok(await ev(([id, p, f]) => col(id).psds.find(x => x.id === p).path === f, [id, ai.id, aiM]), 'Find It… links it again where it is now');
    await ev(() => window.scrollTo(0, 0)); await shot('creator-project');
    await ev(() => { UI.cdh.proj = null; renderMain(); });

    console.log('Restart');
    await ev(id => { S.cd.home = false; cdOpenTab(id, 'a'); }, id); await sleep(800);
    const before = await ev(id => { act('save-now', { dataset: {} }); return JSON.stringify(S.cd.designs[id].art); }, id);
    await sleep(1500); allErrs.push(...errs); await app.close(); ({ app, w, errs } = await launch());
    await ev(() => { act('nav', { dataset: { view: 'cd' } }); }); await sleep(2500);
    const re = await ev(id => ({ tabs: S.cd.tabs, cv: S.cd.cv[id], col: (cdCol() || {}).id, sheet: S.cd.sheet, on: ($('.psd.on') || {}).textContent || ($('#sx') ? $('#sx').dataset.fmt : ''), art: JSON.stringify(S.cd.designs[id].art), psds: (col(id).psds || []).length }), id);
    ok(re.tabs.includes(id + '~a') && re.cv === 'a' && re.col === id, 'after a restart the cover art tab is still open', re);
    ok(re.sheet === 'art' && /Cover art|art/.test(re.on), 'and it opens on the cover art', re.on);
    ok(re.art === before, 'with every layer as it was');
    ok(re.psds === 2, 'the project keeps its PSD and AI files');
    await shot('art-after-restart');
  } catch (e) { fails++; console.log('  FAIL (error) ' + e.stack); }
  allErrs.push(...errs);
  ok(allErrs.length === 0, 'no page errors', allErrs);
  console.log(`\n${passes} passed, ${fails} failed`); await app.close(); fs.rmSync(TMP, { recursive: true, force: true }); process.exit(fails ? 1 : 0);
})();
