// The Content Drawer end to end in the real Electron app, with real mouse clicks, drags and keys, in the Creator (the one app-wide drawer: the Creator's
// early built-in drawer is gone): opening and closing (Ctrl+Space), project folders and subfolders, moving assets by dragging, import, tags, part
// designation, filters and search, placing assets (double-click, drag onto the canvas, drag onto a part button), rename (F2), delete, the tooltip,
// thumbnail size, saving across a reload and the cloud library (libDoc, project keys, fingerprint, merge from another device).
// The Quick Drawer and where the drawer opens are in quick-drawer.e2e.js.
// Run (Linux):  xvfb-run -a node desktop/test/content-drawer.e2e.js
// Env: ELECTRON (electron binary), PLAYWRIGHT (module path), COMPASS_CFG (an app data folder used as XDG_CONFIG_HOME, so it must contain
// "Tamed Player"; default: a fresh one from make-fixture.js), SHOTS (folder for screenshots, optional). Build first: cd desktop && node make-page.js
const path = require('path'), fs = require('fs'), os = require('os');
const { _electron } = require(process.env.PLAYWRIGHT || 'playwright');
const D = path.join(__dirname, '..'), SHOTS = process.env.SHOTS || '', sleep = ms => new Promise(r => setTimeout(r, ms));
const EXE = process.env.ELECTRON || path.join(D, 'node_modules/electron/dist/electron');
let fails = 0, passes = 0; const ok = (cond, what, info) => { if (cond) { passes++; console.log('  ok  ' + what); } else { fails++; console.log('  FAIL ' + what + (info !== undefined ? '  ' + JSON.stringify(info) : '')); } };
(async () => {
  if (!process.env.COMPASS_CFG) process.env.COMPASS_CFG = await require('./make-fixture').fresh();
  const app = await _electron.launch({ executablePath: EXE, args: ['--no-sandbox', D], cwd: D, env: { ...process.env, ...(process.env.COMPASS_CFG ? { XDG_CONFIG_HOME: process.env.COMPASS_CFG } : {}) } });
  const w = await app.firstWindow(), errs = []; w.on('pageerror', e => errs.push(String(e.stack || e.message).slice(0, 400)));
  await w.setViewportSize({ width: 1500, height: 950 }).catch(() => { }); await sleep(6000);
  const shot = async n => { if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await w.screenshot({ path: path.join(SHOTS, n + '.png') }); } };
  const ev = (f, a) => w.evaluate(f, a), M = w.mouse, K = w.keyboard;
  const mid = async loc => { const b = await loc.boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };
  const drag = async (from, to) => { await M.move(from.x, from.y); await M.down(); await M.move(from.x + 12, from.y + 8, { steps: 3 }); await M.move(to.x, to.y, { steps: 10 }); await sleep(120); await M.up(); await sleep(350); };
  const tile = (kind, k) => w.locator(`#cdrgrid .cdr-a[data-kind="${kind}"][data-k="${k}"]`);
  const rclick = async loc => { await loc.scrollIntoViewIfNeeded(); await sleep(250); await loc.click({ button: 'right' }); await sleep(250); }; /* scrolled first: a scroll closes menus */
  const menuLoc = re => w.locator('#ctx .ctx-i, #ctxsub .ctx-i', { hasText: re }).first();
  const subOpen = async re => { if (await menuLoc(re).isVisible().catch(() => false)) return; /* compact menus (owner, Dec 5): open the submenu that holds the row */
    const par = await w.evaluate(([src, fl]) => { const r = new RegExp(src, fl), has = a => (a || []).some(x => (x.label && r.test(x.label)) || (x.sub && has(x.sub))); const p = (UI.ctxItems || []).find(x => x.sub && has(x.sub)); return p ? p.label : null; }, [re.source || String(re), re.flags || '']);
    if (par) { await menuLoc(new RegExp('^' + par.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))).hover(); await new Promise(r => setTimeout(r, 350)); } };
  const menu = re => { re = re instanceof RegExp ? re : new RegExp(String(re).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')); return { click: async o => { await subOpen(re); return menuLoc(re).click(o); }, hover: async o => { await subOpen(re); return menuLoc(re).hover(o); } }; };
  const openCreator = async id => { await ev(async id => { const t = ms => new Promise(r => setTimeout(r, ms)); S.prefs.uiMode = 'advanced'; S.prefs.uiModeBy = {}; S.cd.lock = false; act('nav', { dataset: { view: 'cd' } }); await t(700); cdOpenTab(id, false) /* the CD, not a vinyl tab a previous run left open */; await t(1200); if (S.cd.view !== '2d') cdAct('cd-view', { dataset: { k: '2d' } }); await t(500); }, id); };
  const png = await ev(() => { const c = document.createElement('canvas'); c.width = 320; c.height = 120; const x = c.getContext('2d'); x.fillStyle = '#ffffff'; x.fillRect(0, 0, 320, 120); x.fillStyle = '#1060d0'; x.font = 'bold 64px Arial'; x.fillText('LOGO', 70, 85); return c.toDataURL('image/png').split(',')[1]; });
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cdr-')), file = path.join(tmp, 'Band Logo.png'); fs.writeFileSync(file, Buffer.from(png, 'base64'));
  try {
    const cid = await ev(() => { const c = cdList().find(x => S.cols.includes(x) && (x.covers || []).length); if (!c) return null; delete c.drawer; S.cd.drawerTile = 84; DRW.open = null; DRW.loc = ''; DRW.back = []; DRW.fwd = []; DRW.q = ''; DRW.filt = []; DRW.part = false; save(); return c.id; });
    ok(!!cid, 'there is a project with a cover'); if (!cid) throw new Error('no project');
    await openCreator(cid);
    const cover = await ev(id => 'art:' + col(id).covers[0].id, cid);

    await ev(() => { S.prefs.dwPlace = 'bottom'; save(); }); /* docked at the bottom its header keeps the Import button (in the sidebar column it is in the Add menu) */
    console.log('One drawer, opening and closing');
    ok(await ev(() => !$('#ps #psdrawerp') && !$('.pss-cdr') && !$('.cdr-launch') && !$('#ps .ps-drawer') && !$('#cdrdock')), 'the Creator has no drawer of its own: no launcher, no drawer in the canvas, no Dock in Layout');
    ok(await ev(() => !$('#dwhost') && !!$('#psstatus .pss-qd')), 'the app-wide drawer starts closed; the status bar has the Quick Drawer button');
    await shot('drawer-closed');
    await K.press('Control+Space'); await sleep(500);
    ok(await ev(() => !!$('#dwhost #psdrawerp.open') && $('#psdrawer').offsetHeight > 150), 'Ctrl+Space in the Creator opens the app-wide Content Drawer');
    ok(await ev(id => DRW.loc === id + '/~m.mt.cd' || DRW.loc.startsWith(id + '/~m.mt.cd.'), cid), 'and it opens on this CD (Materials > CDs, its own design folder): dynamic opening', await ev(() => DRW.loc));
    await ev(() => drwGo('')); await sleep(300);
    const types = await ev(() => [...$$('#cdrgrid .cdr-a:not([data-kind="p"])')].map(t => t.dataset.kind + ':' + t.dataset.k).join());
    ok(types === 't:T:projects,t:T:albums,t:T:acov,t:T:psd,t:T:cds,t:T:vinyls', 'its top level is the folder types, in order: Projects, Albums, Album Covers, Photoshop & Illustrator, CDs, Vinyls', types);
    ok(await ev(() => [...$$('#cdrgrid .cdr-a:not([data-kind="p"]) .cdr-n')].map(t => t.textContent).join() === 'Projects,Albums,Album Covers,Photoshop & Illustrator,CDs,Vinyls' && DRW_KINDS.some(k => k[0] === 'mkt') && !drwKinds().some(k => k[0] === 'mkt')), 'their names; Marketing is kept for later and not shown');
    await tile('t', 'T:projects').dblclick(); await sleep(300);
    const first = await ev(() => [...$$('#cdrgrid .cdr-a')].slice(0, 2).map(t => t.dataset.kind + ':' + t.dataset.k));
    ok(first[0] === 'p:' + cid && (!first[1] || first[1].startsWith('p:')), 'Projects holds one folder per project, the one being edited first', first);
    ok(await ev(id => { const r = $$('#cdrtree .cdr-tn'); return r[0].dataset.drop === '' && r[1].dataset.drop === 'T:projects' && r[2].dataset.drop === id; }, cid), 'the folder tree lists the drawer, Projects, then the edited project first');
    await K.press('Control+Space'); await sleep(400);
    ok(await ev(() => !$('#dwhost') && !$('#psdrawerp')), 'Ctrl+Space closes it');
    await K.press('Control+Space'); await sleep(400);
    ok(await ev(() => !!$('#dwhost #psdrawerp.open')), 'and opens it again');

    console.log('Folders');
    await ev(() => drwGo('T:projects')); await sleep(300); /* reopening went to the CD (dynamic opening) */
    await tile('p', cid).dblclick(); await sleep(300);
    ok(await ev(id => DRW.loc === id, cid), 'double-clicking a project folder opens it');
    ok(await ev(([id, k]) => !!drwFind(col(id), k), [cid, cover]), 'the project folder holds the project cover (in its own subfolder: the drawer is organized)');
    await ev(() => act('cdr-flat', { dataset: {} })); await sleep(300); /* Show all files: the flat view the rest of this test works in */
    ok(await tile('a', cover).count() === 1, 'Show all files lists the cover at the project folder');
    ok(await ev(() => [...$$('#cdrcrumbs .cdr-crumb')].map(b => b.textContent).join(' › ') === 'Content Drawer › Projects › ' + cdCol().name), 'the path bar shows Content Drawer › Projects › the project');
    const gb = await w.locator('#cdrgrid').boundingBox();
    await M.click(gb.x + gb.width - 30, gb.y + gb.height - 20, { button: 'right' }); await sleep(250);
    await menu(/^New Folder/).click(); await sleep(250);
    ok(await ev(() => document.activeElement && document.activeElement.classList.contains('cdr-ren')), 'New Folder starts an inline rename');
    await K.press('Control+A'); await K.type('Logos'); await K.press('Enter'); await sleep(300);
    const fid = await ev(id => { const f = (col(id).drawer.folders || []).find(x => x.name === 'Logos'); return f ? f.id : null; }, cid);
    ok(!!fid, 'the folder is created and named', fid);
    ok(await w.locator(`#cdrtree .cdr-tn[data-drop="${cid}/${fid}"]`).count() === 1, 'the tree shows the new folder under its project');
    await drag(await mid(tile('a', cover)), await mid(tile('f', cid + '/' + fid)));
    ok(await ev(([id, cv, f]) => (col(id).drawer.items[cv] || {}).f === f, [cid, cover, fid]), 'dragging an asset onto a folder moves it there');
    ok(await tile('a', cover).count() === 0, 'it leaves the project folder');
    await tile('f', cid + '/' + fid).dblclick(); await sleep(250);
    ok(await tile('a', cover).count() === 1 && await ev(() => $$('#cdrcrumbs .cdr-crumb').length === 4), 'opening the subfolder shows the asset, and the path has four steps');
    await w.locator('#cdrback').click(); await sleep(200); ok(await ev(id => DRW.loc === id, cid), 'Back goes up the history');
    await w.locator('#cdrfwd').click(); await sleep(200); ok(await ev(([id, f]) => DRW.loc === id + '/' + f, [cid, fid]), 'Forward comes back');
    await w.locator('#cdrcrumbs .cdr-crumb').nth(2).click(); await sleep(200); ok(await ev(id => DRW.loc === id, cid), 'a path step opens that folder');
    console.log('Type folders');
    await w.locator('#cdrcrumbs .cdr-crumb').nth(0).click(); await sleep(200); await tile('t', 'T:acov').dblclick(); await sleep(300);
    ok(await tile('p', cid + '/tyacov').count() === 1, 'Album Covers holds a folder per project');
    await tile('p', cid + '/tyacov').dblclick(); await sleep(300);
    ok(await ev(id => DRW.loc === id + '/tyacov' && !!drwTypeFolder('acov', id) && [...$$('#cdrcrumbs .cdr-crumb')].map(b => b.textContent).join(' › ') === 'Content Drawer › Album Covers › ' + col(id).name, cid), 'Album Covers › <project> is made when it opens, named after the project');
    ok(await ev(id => { const n0 = col(id).name; col(id).name = n0 + ' X'; const t = drwCrumbs(id + '/tyacov').pop().name === n0 + ' X'; col(id).name = n0; return t; }, cid), 'a renamed project takes its folder’s name with it (found by id)');
    await ev(id => { const T = { kind: 'f', c: id, k: id + '/tyacov' }; drwRename(T); drwDelete(T); }, cid); await sleep(300);
    ok(await ev(id => !!drwTypeFolder('acov', id) && drwTypeFolder('acov', id).name === 'Album Covers' && !UI.modal, cid), 'the Creator’s folders can’t be renamed or deleted');
    await shot('drawer-types');
    await w.locator('#cdrcrumbs .cdr-crumb').nth(0).click(); await sleep(200); await tile('t', 'T:albums').dblclick(); await sleep(200); await tile('p', cid + '/tyalbm').dblclick(); await sleep(300);
    ok(await tile('a', cover).count() === 1, 'Albums › <project> shows the album’s cover');
    await ev(id => drwGo(id), cid); await sleep(200);
    ok(await ev(id => !$(`#cdrgrid .cdr-a[data-k="${id}/tyacov"]`) && !$(`#cdrgrid .cdr-a[data-k="${id}/tyalbm"]`), cid), 'the type folders don’t show again inside Projects › <project>');

    console.log('Import, tags and parts');
    const fc = w.waitForEvent('filechooser'); await w.locator('#psdrawer [data-act="cdr-import"]').first().click(); await (await fc).setFiles(file); await sleep(900);
    const up = await ev(id => { const u = (col(id).drawer.ups || [])[0]; return u ? u.src : null; }, cid);
    ok(!!up && /^cdimg:/.test(up), 'Import stores the image in the project folder', up);
    ok(await ev(u => !!(DRW.sel && DRW.sel.k === u) && !!$('#cdrfoot .cdr-place'), up), 'the imported image is selected and its details show in the footer');
    await ev(id => drwGo(id + '/~g-design'), cid); await sleep(300); /* an imported picture sits in the project’s Other folder */
    await rclick(tile('a', up)); await sleep(250); await menu(/^Edit Tags/).click(); await sleep(250);
    ok(await w.locator('#cdrpop').isVisible(), 'Edit Tags opens the tag editor');
    await w.locator('#cdrpop .cdr-sugg [data-k="logo"]').click(); await sleep(200);
    await w.locator('#cdrtagin').click(); await K.type('Brand Mark, Front'); await K.press('Enter'); await sleep(250);
    ok(await ev(([id, u]) => JSON.stringify(col(id).drawer.items[u].tags), [cid, up]) === '["logo","brand mark","front"]', 'suggested and typed tags are added (comma separated, lower case)', await ev(([id, u]) => col(id).drawer.items[u].tags, [cid, up]));
    await w.locator('#cdrpop [data-act="cdr-untag"][data-k="front"]').click(); await sleep(200);
    ok(await ev(([id, u]) => !col(id).drawer.items[u].tags.includes('front'), [cid, up]), 'a tag is removed from its chip');
    await K.press('Escape'); await sleep(150); ok(await w.locator('#cdrpop').count() === 0, 'Esc closes the tag editor');
    ok(await ev(u => [...$$(`#cdrgrid .cdr-a[data-k="${u}"] .cdr-tag`)].map(x => x.textContent).join(','), up) === 'logo,brand mark', 'tags show as chips on the tile');
    for (const part of [/^Disc$/, /^Back \(tray card\)/]) { await rclick(tile('a', up)); await sleep(200); await menu(/^Assign to Part/).hover(); await sleep(300); await w.locator('#ctxsub .ctx-i', { hasText: part }).click(); await sleep(250); }
    ok(await ev(([id, u]) => JSON.stringify(col(id).drawer.items[u].parts), [cid, up]) === '["disc","tray"]', 'Assign to Part designates the asset to the Disc and the Back');
    ok(await ev(u => $(`#cdrgrid .cdr-a[data-k="${u}"] .cdr-pin`).textContent, up) === '2 parts', 'the tile shows its parts');
    await shot('drawer-tags');

    console.log('Filters and search');
    await w.evaluate(() => cdAct('cd-sheet', { dataset: { k: 'front' } })); await sleep(400); /* the parts bar is the 3D case's: on the print sheet a part is picked by the sheet itself */
    ok(await ev(() => $('#psdrawerp').classList.contains('open') && S.cd.sheet === 'front'), 'the parts bar works with the drawer open');
    await w.locator('#cdrpartf').click(); await sleep(200);
    ok(await ev(() => $$('#cdrgrid .cdr-a').length === 0 && !!$('#cdrgrid .cdr-empty')), 'For this part: Front shows nothing yet');
    await w.evaluate(() => cdAct('cd-sheet', { dataset: { k: 'disc' } })); await sleep(400);
    ok(await ev(u => $$('#cdrgrid .cdr-a').length === 1 && !!$(`#cdrgrid .cdr-a[data-k="${u}"]`), up), 'on the Disc it shows the asset designated to the disc (subfolders included)');
    ok(await ev(() => /Disc/.test($('#cdrpartf').textContent)), 'the filter names the part being edited');
    await w.locator('#cdrpartf').click(); await sleep(200);
    await w.locator('#cdrq').fill('brand'); await sleep(300);
    ok(await ev(u => $$('#cdrgrid .cdr-a').length === 1 && !!$(`#cdrgrid .cdr-a[data-k="${u}"]`), up), 'search matches tags');
    await w.locator('#cdrq').fill(''); await sleep(250);
    await w.locator('#cdrfilt').click(); await sleep(200); await w.locator('#ctx .ctx-i', { hasText: /^logo$/ }).click(); await sleep(250);
    ok(await ev(u => DRW.filt.join() === 'tag:logo' && $$('#cdrgrid .cdr-a').length === 1 && !!$(`#cdrgrid .cdr-a[data-k="${u}"]`), up), 'the Filters menu filters by tag and shows a chip');
    await w.locator('#cdrchips .cdr-chip').first().click(); await sleep(200);
    ok(await ev(() => !DRW.filt.length), 'clicking the chip removes the filter');

    console.log('Saving and the cloud library');
    await ev(() => save()); await sleep(800);
    await w.reload().catch(() => { }); await sleep(7000); await w.setViewportSize({ width: 1500, height: 950 }).catch(() => { });
    const kept = await w.evaluate(([id, u, cv]) => { const d = col(id).drawer; return { f: d.folders.filter(x => !DRW_SYS[x.id]).map(x => x.name).join(), tags: (d.items[u].tags || []).join(), parts: (d.items[u].parts || []).join(), moved: !!d.items[cv].f, img: !!srcs[u] || null }; }, [cid, up, cover]);
    ok(kept.f === 'Logos' && kept.tags === 'logo,brand mark' && kept.parts === 'disc,tray' && kept.moved, 'folders, tags, parts and moves are saved', kept);
    const cl = await w.evaluate(([id, u]) => { const c = col(id), doc = libDoc().cols.find(x => x.id === id), fp0 = cloudFp(c); c.drawer.items[u].tags.push('photo'); const fp1 = cloudFp(c); c.drawer.items[u].tags.pop();
      const bad = drwClean({ folders: [{ id: 'a', name: 'A', p: 'b' }, { id: 'b', name: 'B', p: 'a' }, { id: '../x', name: 'Bad' }], items: { __proto__: { x: 1 }, k: { tags: ['  Logo ', 7, 'x'.repeat(90)], parts: ['disc', 'nope'], f: 'zz' } }, ups: [{ src: 'http://evil', name: 'x' }, { src: 'cdimg:abc', name: 'ok' }] });
      return { inDoc: !!(doc && doc.drawer && doc.drawer.ups.length === 1 && doc.drawer.folders.filter(x => !DRW_SYS[x.id]).length === 1), keys: projKeys(c).has(u), fp: fp0 !== fp1, bad: JSON.stringify({ f: bad.folders.map(f => f.id + ':' + (f.p || '')), k: bad.items.k, u: bad.ups.map(x => x.src) }) }; }, [cid, up]);
    ok(cl.inDoc, 'the cloud library document carries the drawer with the project');
    ok(cl.keys, 'an imported image is one of the project’s files to upload and download');
    ok(cl.fp, 'a drawer change marks the project as changed for sync');
    ok(cl.bad === JSON.stringify({ f: ['a:', 'b:a'], k: { tags: ['logo', 'x'.repeat(24)], parts: ['disc'] }, u: ['cdimg:abc'] }), 'a drawer from the cloud is checked (no loops, bad ids, bad parts or foreign files)', cl.bad);
    const merged = await w.evaluate(async ([id, u]) => { const doc = JSON.parse(JSON.stringify(libDoc())), dc = doc.cols.find(x => x.id === id); dc.drawer.items[u].tags = ['texture']; dc.drawer.at = Date.now() + 5000;
      const old = doc.cols.find(x => x.id !== id && x.drawer); const acct = UI.acct, test = UI.cloudTest; UI.acct = { ...(acct || {}), signedIn: true };
      UI.cloudTest = { json: async (m, p) => p === '/v1/cloud/library' && m === 'GET' ? { ok: true, data: doc } : { ok: true, data: { edits: [], have: [] } }, get: async () => null, put: async () => ({ ok: true }) };
      try { await cloudPull(); } finally { UI.acct = acct; UI.cloudTest = test; } const d = col(id).drawer; return (d.items[u].tags || []).join(); }, [cid, up]);
    ok(merged === 'texture', 'a newer drawer from another device replaces the older one here', merged);
    await w.evaluate(([id, u]) => { col(id).drawer.items[u].tags = ['logo', 'brand mark']; save(); }, [cid, up]);
    await openCreator(cid); await w.evaluate(() => { DRW.open = null; }); await w.keyboard.press('Control+Space'); await sleep(400);
    await w.locator(`#cdrtree .cdr-tl[data-k="${cid}"]`).click(); await sleep(300);
    ok(await w.evaluate(id => DRW.loc === id, cid), 'a project in the tree opens with one click');

    console.log('Placing assets');
    const n0 = await w.evaluate(u => design(cdCol())[S.cd.sheet].layers.filter(l => l.src === u).length, up), sh0 = await w.evaluate(() => S.cd.sheet);
    await w.evaluate(id => drwGo(id + '/~g-design'), cid); await sleep(300);
    await w.locator(`#cdrgrid .cdr-a[data-k="${up}"]`).dblclick(); await sleep(500);
    ok(await w.evaluate(([u, s]) => design(cdCol())[s].layers.filter(l => l.src === u).length, [up, sh0]) === n0 + 1, 'double-clicking an asset adds it as an image layer on the part being edited');
    const cb = await w.locator('#cd2d').boundingBox(), p2d = await w.evaluate(() => UI.p2d);
    await drag(await mid(w.locator(`#cdrgrid .cdr-a[data-k="${up}"]`)), { x: cb.x + cb.width * .3, y: cb.y + 60 });
    const dropped = await w.evaluate(([u, s]) => { const L = design(cdCol())[s].layers.filter(l => l.src === u); return L.length ? L[L.length - 1] : null; }, [up, sh0]);
    const ex = (cb.width * .3) / p2d - 3.175, ey = 60 / p2d - 3.175;
    ok(dropped && Math.abs(dropped.x - ex) < 3 && Math.abs(dropped.y - ey) < 3, 'dragging an asset onto the canvas places it where it is dropped', { got: dropped && [dropped.x, dropped.y], want: [ex, ey] });
    ok(await w.evaluate(() => $('#psdrawerp').classList.contains('open')), 'the drawer stays open after a drag onto the canvas');
    ok(await w.evaluate(() => !!$('#psfaces').hidden), 'the print sheet has no parts bar (it is the 3D case\u2019s)');
    await shot('drawer-placed');

    console.log('Tooltip, size, rename, delete');
    { const L = w.locator(`#cdrgrid .cdr-a[data-k="${up}"]`); await L.scrollIntoViewIfNeeded(); await sleep(250); await L.hover(); await sleep(900); }
    const tip = await w.evaluate(() => { const t = $('#cdrtip'); return t ? t.textContent : ''; });
    ok(/Band Logo/.test(tip) && /320 × 120 px/.test(tip) && /brand mark/.test(tip) && /Disc, Back/.test(tip), 'hovering shows name, dimensions, tags and parts', tip);
    const t0 = await w.evaluate(() => S.cd.drawerTile || 84); await K.down('Control'); await M.wheel(0, -120); await K.up('Control'); await sleep(200);
    ok(await w.evaluate(t => S.cd.drawerTile > t && +$('#cdrsize').value === S.cd.drawerTile && $('#psdrawerp').style.getPropertyValue('--cdr-tile') === S.cd.drawerTile + 'px', t0), 'Ctrl+wheel over the grid enlarges the thumbnails and moves the slider');
    await w.locator(`#cdrgrid .cdr-a[data-k="${up}"]`).click(); await K.press('F2'); await sleep(200);
    await K.press('Control+A'); await K.type('Mark'); await K.press('Enter'); await sleep(250);
    ok(await w.evaluate(([id, u]) => drwFind(col(id), u).name === 'Mark', [cid, up]), 'F2 renames the selected asset');
    await w.evaluate(([id, f]) => { const x = drwFolder(col(id), f); drwGo(drwLoc(id, x && x.p)); }, [cid, fid]); await sleep(300);
    await rclick(w.locator(`#cdrgrid .cdr-a[data-k="${cid}/${fid}"]`)); await sleep(200); await menu(/^Delete/).click(); await sleep(300); await w.locator('#modal [data-act="confirm-ok"]').click(); await sleep(400);
    ok(await w.evaluate(([id, cv]) => !col(id).drawer.folders.some(f => !DRW_SYS[f.id]) && !col(id).drawer.items[cv].f, [cid, cover]), 'deleting a folder moves its assets up to its parent');
    await w.evaluate(id => drwGo(id + '/~m.mt.cv'), cid); await sleep(300); /* a cover is shown in Artwork › Covers */
    await w.locator(`#cdrgrid .cdr-a[data-k="${cover}"]`).click(); await K.press('Delete'); await sleep(300); await w.locator('#modal [data-act="confirm-ok"]').click(); await sleep(400);
    ok(await w.evaluate(([id, cv]) => col(id).drawer.items[cv].hid === 1 && !$(`#cdrgrid .cdr-a[data-k="${cv}"]`) && col(id).covers.length > 0, [cid, cover]), 'Delete on a cover only removes it from the drawer; the project keeps it');
    await rclick(w.locator(`#cdrtree .cdr-tn[data-drop="${cid}"]`)); await sleep(200); await menu(/^Restore Removed Assets/).click(); await sleep(300);
    ok(await w.evaluate(cv => !!$(`#cdrgrid .cdr-a[data-k="${cv}"]`), cover), 'Restore Removed Assets brings it back');
    await w.evaluate(id => drwGo(id + '/~g-design'), cid); await sleep(300);
    await w.locator(`#cdrgrid .cdr-a[data-k="${up}"]`).click(); await K.press('Delete'); await sleep(300); await w.locator('#modal [data-act="confirm-ok"]').click(); await sleep(400);
    ok(await w.evaluate(([id, u]) => !col(id).drawer.ups.length && !$(`#cdrgrid .cdr-a[data-k="${u}"]`) && !!srcs[u], [cid, up]), 'Delete removes an imported image; layers that use it keep it');
    await shot('drawer-in-creator');
    console.log('Vinyl');
    await w.evaluate(() => { cdAct('cd-fmt', { dataset: { k: 'vinyl' } }); S.cd.view = '2d'; refresh(); }); /* the vinyl opens as its own tab (bh-vinsplit), in 3D since 2.0.105: this step works on the flat sheet */ await sleep(700); await ev(() => { if (!DW.open) dwOpen(true); drwGo(cdCol().id); }); await sleep(400); /* the drawer is already open: it stays where it is, so go to the project */
    await w.evaluate(() => cdAct('cd-sheet', { dataset: { k: 'vLabelA' } })); await sleep(400);
    await w.evaluate(id => drwGo(id + '/~m.mt.cv'), cid); await sleep(300);
    { const b = await w.locator('#cd2d').boundingBox(); /* the visible art above the open drawer and the parts bar */ await drag(await mid(w.locator(`#cdrgrid .cdr-a[data-k="${cover}"]`)), { x: b.x + b.width / 2, y: b.y + Math.min(b.height * .25, 120) }); }
    ok(await w.evaluate(cv => S.cd.sheet === 'vLabelA' && design(cdCol()).vLabelA.layers.some(l => l.src === cv), cover), 'on a vinyl design an asset is placed on the record label');
    await rclick(w.locator(`#cdrgrid .cdr-a[data-k="${cover}"]`)); await menu(/^Assign to Part/).hover(); await sleep(300); await w.locator('#ctxsub .ctx-i', { hasText: /^Label A$/ }).click(); await sleep(250);
    await w.locator('#cdrpartf').click(); await sleep(250);
    ok(await w.evaluate(cv => /Label A/.test($('#cdrpartf').textContent) && $$('#cdrgrid .cdr-a').length === 1 && !!$(`#cdrgrid .cdr-a[data-k="${cv}"]`), cover), 'For this part works on vinyl parts (Label A)');
    await w.locator('#cdrpartf').click(); await w.evaluate(() => { cdAct('cd-fmt', { dataset: { k: 'cd100' } }); refresh(); }); await sleep(500);
    ok(!errs.length, 'no page errors', errs);
  } catch (e) { fails++; console.log('  FAIL ' + (e.stack || e)); await shot('drawer-failed').catch(() => { }); console.log('  page errors', JSON.stringify(errs)); }
  fs.rmSync(tmp, { recursive: true, force: true });
  console.log(`\n${passes} passed, ${fails} failed`); await app.close(); process.exit(fails ? 1 : 0);
})();
