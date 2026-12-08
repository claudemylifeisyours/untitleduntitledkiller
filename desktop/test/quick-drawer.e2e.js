// Quick Drawer and "the drawer opens where you are", end to end in the real Electron app with real clicks, drags and keys.
// The Creator's early built-in drawer is gone: Ctrl+Space in the Creator opens the one app-wide Content Drawer. In the editors (CD, vinyl, cover art)
// the Quick Drawer is a small square window of picture icons (cover art first, searchable, dynamic): drag a picture onto the canvas or a part, or
// double-click it, to place it; one button opens the full Content Drawer in the same folder. Dynamic opening: a closed drawer opens on the project's
// current version (project page), a song's track folder (selected song or its track menu), Materials › CDs / Vinyls / Cover Art (Creator), anywhere
// else where it was last; an open drawer stays put; "Go to current" in its header goes there.
// Run (Linux):  xvfb-run -a node desktop/test/quick-drawer.e2e.js
// Env: ELECTRON, PLAYWRIGHT, COMPASS_CFG (default: a fresh fixture, see make-fixture.js), SHOTS (folder for screenshots, optional).
// Build first: cd desktop && node make-page.js
const path = require('path'), fs = require('fs');
const { _electron } = require(process.env.PLAYWRIGHT || 'playwright');
const D = path.join(__dirname, '..'), SHOTS = process.env.SHOTS || '', sleep = ms => new Promise(r => setTimeout(r, ms));
const EXE = process.env.ELECTRON || path.join(D, 'node_modules/electron/dist/electron');
let fails = 0, passes = 0; const ok = (cond, what, info) => { if (cond) { passes++; console.log('  ok  ' + what); } else { fails++; console.log('  FAIL ' + what + (info !== undefined ? '  ' + JSON.stringify(info).slice(0, 500) : '')); } };
(async () => {
  if (!process.env.COMPASS_CFG) process.env.COMPASS_CFG = await require('./make-fixture').fresh();
  const launch = async () => { const app = await _electron.launch({ executablePath: EXE, args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', D], cwd: D, env: { ...process.env, XDG_CONFIG_HOME: process.env.COMPASS_CFG } });
    const w = await app.firstWindow(); w.on('pageerror', e => errs.push(String(e.stack || e.message).slice(0, 400))); await w.setViewportSize({ width: 1500, height: 950 }).catch(() => { }); await sleep(6000); return { app, w }; };
  const errs = []; let { app, w } = await launch();
  const shot = async n => { if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await w.screenshot({ path: path.join(SHOTS, n + '.png') }); } };
  const ev = (f, a) => w.evaluate(f, a), M = () => w.mouse, K = () => w.keyboard;
  const mid = async loc => { await loc.scrollIntoViewIfNeeded().catch(() => { }); const b = await loc.boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };
  const drag = async (from, to) => { await M().move(from.x, from.y); await M().down(); await M().move(from.x + 12, from.y + 8, { steps: 3 }); await M().move(to.x, to.y, { steps: 10 }); await sleep(150); await M().up(); await sleep(500); };
  const press = async keys => { await ev(() => { if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur(); }); await K().press(keys); await sleep(500); };
  const tab = async (id, kind) => ev(async ([id, kind]) => { const t = ms => new Promise(r => setTimeout(r, ms)); S.prefs.uiMode = 'advanced'; S.prefs.uiModeBy = {}; S.prefs.sxSeen = 1; S.cd.lock = false; S.cd.tool = 'move'; if (S.view !== 'cd') { act('nav', { dataset: { view: 'cd' } }); await t(800); } S.cd.home = false;
    cdOpenTab(id, kind === 'vinyl' ? true : kind === 'art' ? 'a' : false); await t(1300); if (S.cd.view !== '2d') cdAct('cd-view', { dataset: { k: '2d' } }); await t(700); }, [id, kind]);
  const loc = () => ev(() => ({ open: !!document.querySelector('#dwhost #psdrawerp'), loc: DRW.loc, sel: DRW.sel && DRW.sel.k })), here = () => ev(() => dwHere());
  const closeDrawer = async () => { if ((await loc()).open) await press('Control+Space'); };
  const goPage = id => ev(async id => { act('col', { dataset: { id } }); await new Promise(r => setTimeout(r, 800)); }, id);
  try {
    const F = await ev(() => { const c = S.cols.find(x => x.name === 'Fixture Album'); return c ? { id: c.id, cover: 'art:' + c.cover, songs: c.tracks.length } : null; });
    ok(!!F && F.songs === 3, 'the fixture project (3 songs, a cover) is there', F); if (!F) throw new Error('no fixture');
    /* a second picture: an imported logo, named so a search can find it */
    const logo = await ev(async id => { const cv = document.createElement('canvas'); cv.width = 320; cv.height = 120; const x = cv.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, 320, 120); x.fillStyle = '#1060d0'; x.font = 'bold 64px Arial'; x.fillText('LOGO', 70, 85);
      return drwAddFile(col(id), null, await new Promise(r => cv.toBlob(r, 'image/png')), 'Band Logo'); }, F.id);
    ok(/^cdimg:/.test(logo), 'a second picture is imported (Band Logo)', logo);
    await ev(() => { S.prefs.theme = 'dark'; S.prefs.skin = 'crystal'; S.prefs.dwPlace = 'side'; applyPrefs(); save(); });
    const sheetLayers = (src, sheet) => ev(([src, sheet]) => design(cdCol())[sheet || S.cd.sheet].layers.filter(l => l.src === src).length, [src, sheet]);

    console.log('The Creator has no built-in drawer');
    await tab(F.id, 'cd');
    ok(await ev(() => !document.querySelector('#ps #psdrawerp') && !document.querySelector('.pss-cdr') && !document.querySelector('.cdr-launch') && !document.querySelector('#ps .ps-drawer')), 'no drawer, launcher or Content Drawer button inside the Creator');
    ok(await ev(() => !!document.querySelector('#psstatus .pss-qd') && !Object.keys(PSU_P).includes('content')), 'the status bar has a Quick Drawer button; the Content Drawer panel is gone from the workspace');
    ok(await ev(() => !document.querySelector('#cdrdock') && !('drawerDock' in S.cd && S.cd.drawerDock)), 'no Dock in Layout');
    ok(!(await ev(() => !!document.querySelector('#qdrawer'))), 'the Quick Drawer starts closed');

    console.log('Quick Drawer: opens on the project’s pictures');
    await w.locator('#psstatus .pss-qd').click(); await sleep(500);
    let q = await ev(() => { const e = document.querySelector('#qdrawer'), r = e && e.getBoundingClientRect(); return e ? { w: Math.round(r.width), h: Math.round(r.height), tiles: [...document.querySelectorAll('#qdgrid .cdr-a')].map(t => t.dataset.k), names: [...document.querySelectorAll('#qdgrid .qd-n')].map(t => t.textContent), proj: document.querySelector('#qdproj').textContent } : null; });
    ok(q && Math.abs(q.w - 280) <= 2 && Math.abs(q.h - 280) <= 2, 'a small square window, about 280 × 280', q && [q.w, q.h]);
    ok(q && q.tiles[0] === F.cover && q.tiles.length === 2 && q.tiles[1] === logo, 'it shows the project’s covers first, then its other pictures, as icons', q && q.tiles);
    ok(q && q.proj === 'Fixture Album', 'it says which project it shows');
    ok(await ev(() => !document.querySelector('#qdgrid .cdr-a audio, #qdgrid [data-type="audio"]') && [...document.querySelectorAll('#qdgrid .cdr-a img')].every(i => i.naturalWidth > 0)), 'only pictures (no songs or files), every icon loaded');
    ok(await ev(() => document.activeElement && document.activeElement.id === 'qdq'), 'the search box has the focus');
    await shot('quick-drawer-open');
    ok(await ev(() => { const e = document.querySelector('#qdrawer'), cs = getComputedStyle(e), m = cs.backgroundColor.match(/[\d.]+/g) || []; return cs.opacity === '1' && /gradient/.test(cs.backgroundImage) && (m.length < 4 || +m[3] === 1); }), 'it is solid (an opaque ground under its panel colour)');

    console.log('Search');
    await w.locator('#qdq').fill('logo'); await sleep(300);
    ok(await ev(l => [...document.querySelectorAll('#qdgrid .cdr-a')].map(t => t.dataset.k).join() === l, logo), 'typing “logo” keeps only the Band Logo');
    await w.locator('#qdq').fill('zzz'); await sleep(300);
    ok(await ev(() => document.querySelectorAll('#qdgrid .cdr-a').length === 0 && /No picture matches/.test(document.querySelector('#qdgrid').textContent)), 'a search with no match says so');
    await w.locator('#qdq').fill('cover'); await sleep(300);
    ok(await ev(c => [...document.querySelectorAll('#qdgrid .cdr-a')].map(t => t.dataset.k).join() === c, F.cover), 'the type is searched too (“cover”)');
    await K().press('Escape'); await sleep(250);
    ok(await ev(() => document.querySelector('#qdq').value === '' && document.querySelectorAll('#qdgrid .cdr-a').length === 2 && !!document.querySelector('#qdrawer')), 'Esc clears the search, and shows everything again');

    console.log('Placing');
    const sh0 = await ev(() => S.cd.sheet), cb = await w.locator('#cd2d').boundingBox(), p2d = await ev(() => UI.p2d);
    const n0 = await sheetLayers(logo, sh0);
    const tl = k => w.locator(`#qdgrid .cdr-a[data-k="${k}"]`);
    await drag(await mid(tl(logo)), { x: cb.x + cb.width * .3, y: cb.y + 70 });
    const dropped = await ev(([u, s]) => { const L = design(cdCol())[s].layers.filter(l => l.src === u); return L.length ? L[L.length - 1] : null; }, [logo, sh0]);
    ok(await sheetLayers(logo, sh0) === n0 + 1 && dropped && dropped.type === 'img', 'dragging a picture onto the canvas places an image layer', { n0, now: await sheetLayers(logo, sh0) });
    const ex = (cb.width * .3) / p2d - 3.175, ey = 70 / p2d - 3.175;
    ok(dropped && Math.abs(dropped.x - ex) < 3 && Math.abs(dropped.y - ey) < 3, 'at the spot where it was dropped', { got: dropped && [dropped.x, dropped.y], want: [ex, ey] });
    ok(await ev(() => !!document.querySelector('#qdrawer')), 'the Quick Drawer stays open after a drop');
    await tl(F.cover).dblclick(); await sleep(500);
    ok(await sheetLayers(F.cover, sh0) >= 1, 'double-clicking a picture places it too');
    ok(await ev(() => !!document.querySelector('#psfaces').hidden), 'no parts bar on the print sheet');
    const has3d = await ev(async () => { if (c3Off()) return false; cdAct('cd-view', { dataset: { k: '3d' } }); for (let i = 0; i < 80 && !(C3 && !C3.building && C3.r.domElement.isConnected); i++) await new Promise(r => setTimeout(r, 100)); return !!C3; });
    if (!has3d) console.log('  (3D is off here: part-button drop skipped)');
    else { await sleep(800); const pb = w.locator('#psfaces button[data-k="front"]');
      if (await pb.count()) { await drag(await mid(tl(logo)), await mid(pb));
        ok(await ev(u => S.cd.sheet === 'front' && design(cdCol()).front.layers.some(l => l.src === u), logo), 'in the 3D case, dragging a picture onto a part button places it on that part'); }
      else ok(false, 'the 3D case has a parts bar'); }
    await ev(() => cdAct('cd-view', { dataset: { k: '2d' } })); await sleep(700);
    ok(await ev(() => !document.querySelector('#dwhost')), 'placing never needed the full drawer');
    await shot('quick-drawer-placed');

    console.log('The window moves and is remembered');
    const h0 = await ev(() => { const r = document.querySelector('#qdrawer .qd-h').getBoundingClientRect(), e = document.querySelector('#qdrawer').getBoundingClientRect(); return { x: r.x + 60, y: r.y + r.height / 2, left: e.left, top: e.top }; });
    await M().move(h0.x, h0.y); await M().down(); await M().move(h0.x + 120, h0.y - 90, { steps: 8 }); await M().up(); await sleep(300);
    const mv = await ev(() => { const e = document.querySelector('#qdrawer').getBoundingClientRect(); return { left: Math.round(e.left), top: Math.round(e.top), saved: S.prefs.qd }; });
    ok(Math.abs(mv.left - (h0.left + 120)) <= 2 && Math.abs(mv.top - (h0.top - 90)) <= 2, 'dragging its title moves it', { h0, mv });
    ok(mv.saved && mv.saved.x === mv.left && mv.saved.y === mv.top, 'its spot is saved with the settings', mv);
    await ev(() => { save(); }); await sleep(1200);
    await app.close(); ({ app, w } = await launch());
    await tab(F.id, 'cd'); await w.locator('#psstatus .pss-qd').click(); await sleep(500);
    const mv2 = await ev(() => { const e = document.querySelector('#qdrawer').getBoundingClientRect(); return { left: Math.round(e.left), top: Math.round(e.top) }; });
    ok(mv2.left === mv.left && mv2.top === mv.top, 'after a restart it opens in the same spot', { mv, mv2 });
    await w.locator('#qdrawer [data-act="dw-qd"]').click(); await sleep(300);
    ok(await ev(() => !document.querySelector('#qdrawer') && !document.querySelector('#psstatus .pss-qd.on')), 'the close button closes it');

    console.log('Dynamic: it follows the editor (CD, vinyl, cover art)');
    await w.locator('#psstatus .pss-qd').click(); await sleep(400);
    await tab(F.id, 'vinyl'); ok(await ev(c => !!document.querySelector('#qdrawer') && document.querySelector('#qdgrid .cdr-a').dataset.k === c, F.cover), 'it stays open on the vinyl tab, on the same project’s pictures');
    await tab(F.id, 'art'); ok(await ev(() => !!document.querySelector('#qdrawer') && document.querySelectorAll('#qdgrid .cdr-a').length > 0 && artOn(cdCol())), 'and on the cover art tab');
    { const cbA = await w.locator('#cd2d').boundingBox(); const a0 = await ev(() => design(cdCol()).art.layers.length); await drag(await mid(tl(logo)), { x: cbA.x + cbA.width * .5, y: cbA.y + cbA.height * .4 });
      ok(await ev(() => design(cdCol()).art.layers.length) === a0 + 1, 'a picture dragged onto the cover art canvas is placed there', { a0 }); }
    await shot('quick-drawer-art');
    await tab(F.id, 'cd');

    console.log('The button opens the full drawer in the same folder');
    await closeDrawer();
    const h = await here();
    ok(h && h.loc.startsWith(F.id + '/~m.mt.cd.'), 'in a CD the folder is Artwork › CDs of the project', h);
    await w.locator('#qdrawer [data-act="dw-qd-full"]').click(); await sleep(700);
    let L = await loc();
    ok(L.open && L.loc === h.loc, 'the full Content Drawer opens at that same folder', { L, h });
    ok(await ev(() => [...document.querySelectorAll('#cdrcrumbs .cdr-crumb')].map(b => b.textContent).join(' › ').replace(/\s+/g, ' ') ), 'its path bar shows the way');
    ok(await ev(() => !!document.querySelector('#cdrgrid .cdr-a[data-type="cdd"]') && DRW.sel && /^cdd:/.test(DRW.sel.k)), 'with the CD’s own file listed and picked', await ev(() => DRW.sel));
    ok(await ev(() => !document.querySelector('#qdrawer') === false), 'the Quick Drawer is still there');
    await shot('quick-drawer-full-open');
    await ev(() => drwGo('T:albums')); await sleep(300);
    await w.locator('#qdrawer [data-act="dw-qd-full"]').click(); await sleep(500);
    L = await loc(); ok(L.loc === h.loc, 'with the drawer already open somewhere else, the button takes it to the same folder', L);
    await closeDrawer();

    console.log('Dynamic opening of the full drawer');
    await tab(F.id, 'cd'); await ev(() => { DRW.loc = 'T:projects'; DRW.back = []; });
    await press('Control+Space'); L = await loc(); ok(L.open && L.loc.startsWith(F.id + '/~m.mt.cd.'), 'in the Creator on a CD it opens at the project’s Materials › CDs', L);
    ok(await ev(() => !!DRW.sel && /^cdd:/.test(DRW.sel.k)), 'on that CD’s files');
    ok(await ev(() => !!document.querySelector('#cdrhere') && !document.querySelector('#cdrhere').hidden), '“Go to current” shows in the header');
    await ev(() => drwGo('T:acov')); await sleep(300); await press('Control+Space'); await press('Control+Space'); L = await loc();
    ok(L.open && L.loc.startsWith(F.id + '/~m.mt.cd.'), 'closed and opened again it goes to the CD again, not to where it was last', L);
    await closeDrawer(); await tab(F.id, 'vinyl'); await press('Control+Space'); L = await loc();
    ok(L.open && L.loc.startsWith(F.id + '/~m.mt.vy.'), 'on a vinyl it opens at Artwork › Vinyl', L);
    ok(await ev(() => !!DRW.sel && /^vnd:/.test(DRW.sel.k)), 'on that vinyl’s files');
    await closeDrawer(); await tab(F.id, 'art'); await press('Control+Space'); L = await loc();
    ok(L.open && L.loc === F.id + '/~m.mt.cv', 'on cover art it opens at Artwork › Covers', L);
    ok(await ev(() => document.querySelector('#cdrcrumbs .cdr-crumb.on').textContent.trim() === 'Covers'), 'the path ends at Covers', await ev(() => document.querySelector('#cdrcrumbs .cdr-crumb.on').textContent));
    await shot('full-drawer-cover-art');
    /* already open: it stays where it is, until “Go to current” */
    await tab(F.id, 'cd'); await sleep(300);
    L = await loc(); ok(L.open && L.loc === F.id + '/~m.mt.cv', 'an open drawer stays put when you change editor', L);
    await ev(() => drwGo('T:albums')); await sleep(200);
    await w.locator('#cdrhere').click(); await sleep(400); L = await loc();
    ok(L.loc.startsWith(F.id + '/~m.mt.cd.'), '“Go to current” takes it to the CD you are on', L);
    await closeDrawer();

    console.log('A project page, a song, anywhere else');
    await goPage(F.id); await closeDrawer(); await ev(() => { DRW.loc = 'T:projects'; });
    await press('Control+Space'); L = await loc(); ok(L.open && L.loc === F.id, 'on a project page it opens on the project’s own folder', L);
    ok(await ev(() => !document.querySelector('#cdrhere').hidden), '“Go to current” shows there too');
    await ev(() => drwGo('T:albums')); await sleep(200); await w.locator('#cdrhere').click(); await sleep(300);
    ok((await loc()).loc === F.id, 'and takes it back to the project');
    await closeDrawer();
    /* another version picked: the drawer follows the version you were last in */
    const ver = await ev(id => { const c = col(id), v = drwNewVersion(c, 'Deluxe'); return v ? v.id : null; }, F.id);
    ok(!!ver, 'a version (Deluxe) is made', ver);
    await ev(([id, v]) => { drwGo(id + '/~' + v + '.tr', true, true); DRW.loc = 'T:projects'; }, [F.id, ver]);
    await press('Control+Space'); L = await loc(); ok(L.open && L.loc === F.id + '/~' + ver + '.tr', 'with another version picked it opens on that version’s songs', L);
    await closeDrawer(); await ev(() => { delete DW.ver[S.colId]; });
    /* a selected song */
    await goPage(F.id); await sleep(400);
    const row = w.locator('#main .row[data-id]').nth(1); const sid = await row.getAttribute('data-id'); await row.click(); await sleep(300);
    await press('Control+Space'); L = await loc();
    ok(L.open && L.loc === F.id + '/~m.tr.' + sid.replace(/[^\w-]/g, '_'), 'with a song selected it opens on that song’s track folder', { L, sid });
    await closeDrawer();
    /* the track menu open */
    const row0 = w.locator('#main .row[data-id]').nth(2); const sid2 = await row0.getAttribute('data-id'); await row0.click({ button: 'right' }); await sleep(400);
    ok(await ev(() => !!document.querySelector('#ctx')), 'a song’s track menu is open');
    await K().press('Control+Space'); await sleep(600); L = await loc();
    ok(L.open && L.loc === F.id + '/~m.tr.' + sid2.replace(/[^\w-]/g, '_'), 'with its track menu open it opens on that song’s track folder (and the menu closes)', { L, sid2 });
    ok(await ev(() => !document.querySelector('#ctx')), 'the menu closed');
    await closeDrawer();
    /* anywhere else: where it was last */
    await ev(() => { UI.sel.clear(); S.view = 'library'; S.libTab = 'albums'; refresh(); }); await sleep(500);
    ok(await here() === null, 'on the Library there is nothing current');
    await ev(() => { DRW.loc = 'T:albums'; DRW.open = null; });
    await press('Control+Space'); L = await loc(); ok(L.open && L.loc === 'T:albums', 'anywhere else it opens where it was last', L);
    ok(await ev(() => document.querySelector('#cdrhere').hidden), '“Go to current” is hidden when there is no current context');
    await closeDrawer();

    console.log('The sidebar shows the Creator while it is open');
    const side = () => ev(() => ({ items: [...document.querySelectorAll('#side .navbtn')].map(b => b.dataset.view), on: [...document.querySelectorAll('#side .navbtn.on')].map(b => b.dataset.view) }));
    await ev(() => { delete S.navVis; S.view = 'library'; S.libTab = 'albums'; refresh(); }); await sleep(600);
    let sd = await side(); ok(sd.items.includes('cd') && sd.on.join() === 'library', 'by default the sidebar lists Creator, and Library is lit on the Library', sd);
    await w.locator('#main .hact [data-act="go-cdcreator"]').click(); await sleep(1200);
    sd = await side(); ok(await ev(() => S.view === 'cd') && sd.on.join() === 'cd', 'opening the Creator from the Library button lights Creator, not Library', sd);
    await ev(() => { S.view = 'library'; refresh(); }); await sleep(600);
    await w.locator('#side .navbtn[data-view="cd"]').click(); await sleep(1200);
    sd = await side(); ok(await ev(() => S.view === 'cd') && sd.on.join() === 'cd', 'opening it from the sidebar item lights Creator, not Library', sd);
    for (const k of ['vinyl', 'art', 'cd']) { await tab(F.id, k); sd = await side(); ok(sd.on.join() === 'cd', `in the ${k} editor Creator is the lit item`, sd); }
    await ev(() => { S.navVis = { cd: false }; refresh(); }); await sleep(500); sd = await side();
    ok(sd.items.includes('cd') && sd.on.join() === 'cd', 'even a menu that hides Creator shows it while the Creator is open', sd);
    await ev(() => { delete S.navVis; refresh(); });

    console.log('Solid in every look');
    await tab(F.id, 'cd'); await w.locator('#psstatus .pss-qd').click().catch(() => { }); await sleep(300);
    if (!(await ev(() => !!document.querySelector('#qdrawer')))) { await w.locator('#psstatus .pss-qd').click(); await sleep(300); }
    for (const [skin, th] of [['classic', 'dark'], ['classic', 'light'], ['crystal', 'dark'], ['crystal', 'light'], ['aero', 'dark'], ['aero', 'light']]) {
      await ev(([s, t]) => { S.prefs.skin = s; S.prefs.theme = t; applyPrefs(); }, [skin, th]); await sleep(500);
      const r = await ev(() => { const e = document.querySelector('#qdrawer'); if (!e) return null; const cs = getComputedStyle(e), m = cs.backgroundColor.match(/[\d.]+/g) || [], root = document.documentElement.dataset;
        const ink = getComputedStyle(e.querySelector('.qd-n') || e).color, bg = cs.backgroundColor; return { skin: root.skin, look: root.look || '', tone: root.tone, a: m.length < 4 ? 1 : +m[3], grad: /gradient/.test(cs.backgroundImage), ink, bg, font: cs.fontFamily }; });
      ok(r && r.a === 1 && r.grad && /Arial|Helvetica|sans/i.test(r.font), `${skin} ${th}: the Quick Drawer is solid (opaque ground, panel colour on top)`, r);
      if (skin === 'classic' && th === 'dark') await shot('quick-drawer-classic-dark');
    }
    await ev(() => { S.prefs.skin = 'crystal'; S.prefs.theme = 'dark'; applyPrefs(); });
    ok(!errs.length, 'no page errors', errs);
  } catch (e) { fails++; console.log('  FAIL ' + (e.stack || e)); await shot('quick-drawer-failed').catch(() => { }); console.log('  page errors', JSON.stringify(errs)); }
  console.log(`\n${passes} passed, ${fails} failed`); await app.close(); process.exit(fails ? 1 : 0);
})();
