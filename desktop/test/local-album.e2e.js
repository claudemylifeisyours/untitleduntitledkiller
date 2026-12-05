// Local albums (bh-localalbum), end to end in the real Electron app: a local album (your own album made by Publish or added from files,
// not verified) can be edited (title with Enter / Esc, artists, release date, description, cover, each song's title, artist, features and
// track number) while a verified Store copy stays read-only; and it goes back to projects by dragging it from Albums up onto Projects
// (the section or its heading, with a drop highlight) or by "Back to projects" in its right-click menu (sidebar and Library card):
// with its original project waiting in the Archive it asks (open the original / make a new project), otherwise the album itself
// becomes a project again. Nothing is deleted, the change is saved and the cloud fingerprint changes so the cloud and phone see it.
// Run (Linux):  xvfb-run -a -s "-screen 0 1600x1000x24" node desktop/test/local-album.e2e.js     Build first: cd desktop && node make-page.js
// Env: COMPASS_CFG (an app data folder, used as XDG_CONFIG_HOME; the test replaces its library), SHOTS (screenshots folder, optional), ELECTRON, PLAYWRIGHT.
const path = require('path'), fs = require('fs');
const { _electron } = require(process.env.PLAYWRIGHT || 'playwright');
const D = path.join(__dirname, '..'), SHOTS = process.env.SHOTS || '', sleep = ms => new Promise(r => setTimeout(r, ms));
const EXE = process.env.ELECTRON || path.join(D, 'node_modules/electron/dist/electron');
let fails = 0, passes = 0; const ok = (cond, what, info) => { if (cond) { passes++; console.log('  ok  ' + what); } else { fails++; console.log('  FAIL ' + what + (info !== undefined ? '  ' + JSON.stringify(info).slice(0, 600) : '')); } };
const errs = [];
(async () => {
  const app = await _electron.launch({ executablePath: EXE, args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', D], cwd: D, env: { ...process.env, ...(process.env.COMPASS_CFG ? { XDG_CONFIG_HOME: process.env.COMPASS_CFG } : {}) } });
  const w = await app.firstWindow(); w.on('pageerror', e => errs.push(String(e.stack || e.message).slice(0, 500)));
  await w.setViewportSize({ width: 1500, height: 900 }).catch(() => { }); await sleep(6000);
  const ev = (f, a) => w.evaluate(f, a);
  const shot = async n => { if (!SHOTS) return; fs.mkdirSync(SHOTS, { recursive: true }); for (const t of ['dark', 'light']) { await ev(t => { S.prefs.theme = t; applyPrefs(); }, t); await sleep(500); await w.screenshot({ path: path.join(SHOTS, n + '-' + t + '.png') }); } await ev(() => { S.prefs.theme = 'dark'; applyPrefs(); }); await sleep(200); };
  const setup = () => ev(() => { const T = (title, artist, i) => newTrack(null, title, artist, { ext: 'mp3', status: 'final', dur: 150 + i * 7, added: Date.now() - i * 6e4, file: false });
    const t = { a: T('Song A', 'Tom Ray', 1), b: T('Song B', 'Tom Ray', 2), c: T('Song C', 'Tom Ray', 3), p: T('Proj Song', 'sxteen ways', 4), v: T('Verified Song', 'Luna Park', 5), l: T('Loose Song', 'Tom Ray', 6) };
    const P = (name, ids, x) => ({ ...newProject(name), tracks: ids.map(k => t[k].id), ...x });
    const old = P('LA Old', ['a', 'b', 'c'], { archived: true, artists: ['Tom Ray'] }), loc = P('LA Local', ['a', 'b', 'c'], { mine: true, fromProject: true, publishedFrom: old.id, released: true, targetDate: '2026-05-01', artists: ['Tom Ray'], desc: 'First words' });
    old.publishedTo = loc.id;
    S.tracks = Object.values(t); S.cols = [P('LA Project', ['p'], {}), loc, old, P('LA Loose', ['l'], { mine: true, fromProject: false, released: true, targetDate: '2026-04-01', artists: ['Tom Ray'] }), P('LA Verified', ['v'], { mine: true, released: true, artists: ['Luna Park'], srvTok: { id: 'latok', rel: 'larel', sealed: false } })];
    S.songDirs = []; S.side = { ...S.side, sort: 'custom', type: 'all', rel: 'all', pinOnly: false }; const sc = sideSec(); sc.hide = {}; sc.view = { projects: 'list', albums: 'grid' }; sc.order = ['projects', 'albums'];
    window.__I = { loc: loc.id, old: old.id, loose: S.cols[3].id, ver: S.cols[4].id, proj: S.cols[0].id, tr: Object.fromEntries(Object.entries(t).map(([k, v]) => [k, v.id])) };
    S.prefs.laAsk = false; /* L57: editing a local album normally asks first (album-edit.e2e.js); this suite tests the edits themselves */
    save(); S.view = 'library'; S.libTab = 'mine'; refresh(); });
  const open = id => ev(id => { S.view = 'collection'; S.colId = id; refresh(); }, id);
  const col = k => ev(k => { const c = col(__I[k]); return c && { name: c.name, mine: !!c.mine, archived: !!c.archived, artists: c.artists, date: c.targetDate, desc: c.desc, tracks: c.tracks.length, pf: c.publishedFrom || null, pt: c.publishedTo || null, fp: cloudFp(c) }; }, k);
  const tracks = k => ev(k => col(__I[k]).tracks.map(id => trk(id).title).join('|'), k);
  const sideTiles = () => ev(() => [...document.querySelectorAll('#side [data-sec="albums"] [data-ladrag]')].map(e => e.dataset.ladrag === __I.loc ? 'loc' : e.dataset.ladrag === __I.loose ? 'loose' : '?').join(','));
  try {
    await setup(); await sleep(600);
    console.log('A local album page is editable');
    await open(await ev(() => __I.loc)); await sleep(500);
    ok(await ev(() => !document.querySelector('#p-name').readOnly) && /Local album/.test(await ev(() => document.querySelector('.eyebrow').textContent)), 'its title is a real field (header says Local album)');
    const fp0 = (await col('loc')).fp;
    await sleep(1200); await w.locator('#p-name').click(); await w.keyboard.press('Control+A'); await w.keyboard.type('Renamed Local', { delay: 25 }); await w.keyboard.press('Enter'); await sleep(300);
    ok((await col('loc')).name === 'Renamed Local', 'Enter saves the album title', (await col('loc')).name);
    await w.locator('#p-name').click(); await w.keyboard.press('Control+A'); await w.keyboard.type('Nope Nope', { delay: 25 }); await w.keyboard.press('Escape'); await sleep(300);
    ok((await col('loc')).name === 'Renamed Local' && await ev(() => document.querySelector('#p-name').value) === 'Renamed Local', 'Esc puts the old title back', await col('loc'));
    ok((await col('loc')).fp !== fp0, 'a change moves the cloud fingerprint, so the cloud and the phone get it');
    ok(await ev(() => document.querySelector('.la-desc') && document.querySelector('.la-desc').textContent) === 'First words', 'the description shows under the title');
    await ev(() => { act('proj-edit', { dataset: { id: __I.loc } }); }); await sleep(500);
    ok(await w.locator('#m-pdesc').count() === 1 && await w.locator('#m-pname').count() === 1 && await w.locator('#m-pdate').count() === 1, 'Edit details… has name, artists, date, description and cover');
    await w.locator('#m-pname').fill('Album Two'); await w.locator('#m-pdate').fill('2026-07-04'); await w.locator('#m-pdesc').fill('Now with more words');
    await w.locator('[data-list="partist"] input').first().fill('Tom Ray Jr'); await w.locator('[data-act="meta-add"][data-k="partist"]').click(); await w.locator('[data-list="partist"] input').nth(1).fill('Guest B');
    await ev(async () => { const cv = document.createElement('canvas'); cv.width = cv.height = 64; const g = cv.getContext('2d'); g.fillStyle = '#c33'; g.fillRect(0, 0, 64, 64); const b = await new Promise(r => cv.toBlob(r, 'image/png')); setModalCover(new File([b], 'cover.png', { type: 'image/png' })); });
    await sleep(300); await shot('la-edit-details');
    await ev(() => saveDetails()); await sleep(900);
    let c = await col('loc');
    ok(c.name === 'Album Two' && c.date === '2026-07-04' && c.desc === 'Now with more words' && c.artists.join('|') === 'Tom Ray Jr|Guest B', 'Edit details saves title, artists, release date and description', c);
    ok(await ev(() => !!col(__I.loc).cover), 'and the cover');
    ok(c.mine, 'it is still a local album');
    console.log('its songs');
    await sleep(300); await shot('la-album-page');
    const tid = await ev(() => __I.tr.b);
    await ev(id => renameTrack(id), tid); await sleep(300);
    await w.keyboard.press('Control+A'); await w.keyboard.type('Song B2'); await w.keyboard.press('Enter'); await sleep(400);
    ok(await tracks('loc') === 'Song A|Song B2|Song C', 'Rename types over the song title; Enter saves', await tracks('loc'));
    await ev(id => renameTrack(id), tid); await sleep(300); await w.keyboard.press('Control+A'); await w.keyboard.type('Zzz'); await w.keyboard.press('Escape'); await sleep(400);
    ok(await tracks('loc') === 'Song A|Song B2|Song C', 'Esc keeps the old song title', await tracks('loc'));
    ok(await ev(() => trackMenu(trk(__I.tr.a), true).some(x => x.act === 'edit')), 'the song menu has Edit song details…');
    await ev(() => act('edit', { dataset: { id: __I.tr.c } })); await sleep(500);
    ok(await w.locator('#d-no').count() === 1 && await w.locator('#d-title').count() === 1 && await w.locator('#d-artist').count() === 1 && await w.locator('[data-act="feat-open"]').count() === 1, 'its editor has title, artist, features and track number');
    await w.locator('#d-title').fill('Song C2'); await w.locator('#d-artist').fill('Someone Else'); await w.locator('#d-title').press('Tab'); await sleep(200);
    await w.locator('#d-no').fill('1'); await w.locator('#d-no').press('Tab'); await sleep(400);
    ok(await tracks('loc') === 'Song C2|Song A|Song B2', 'track number 1 moves the song to the top', await tracks('loc'));
    ok(await ev(() => trk(__I.tr.c).artist) === 'Someone Else', 'artist is saved');
    await w.locator('[data-act="feat-open"]').click(); await sleep(400); await w.locator('#fx-in').fill('Guest X'); await w.locator('#fx-in').press('Enter'); await sleep(300);
    await w.locator('[data-act="fx-ok"]').click(); await sleep(500);
    ok(await ev(() => feats(trk(__I.tr.c)).includes('Guest X')), 'Features opens its window and saves a featured artist', await ev(() => feats(trk(__I.tr.c))));
    await ev(() => { closeDrawer(); refresh(); }); await sleep(300);
    console.log('a verified Store copy stays read-only');
    await open(await ev(() => __I.ver)); await sleep(500);
    ok(await ev(() => document.querySelector('#p-name').readOnly), 'its title is read-only');
    ok(await ev(() => { const m = projectMenu(col(__I.ver)).flatMap(x => x.sub || [x]); return !m.some(x => x && ['la-back', 'proj-edit'].includes(x.act)); }), 'no Back to projects, no Edit details in its menu');
    ok(await ev(() => !trackMenu(trk(__I.tr.v), true).some(x => x.act === 'edit')), 'its songs have no Edit song details');
    console.log('back to projects');
    await ev(() => { S.view = 'library'; S.libTab = 'mine'; refresh(); }); await sleep(600);
    ok(await sideTiles() === 'loc,loose', 'the Albums section shows the local albums as draggable tiles', await sideTiles());
    const src = () => w.locator('#side [data-sec="albums"] [data-ladrag]').first(), head = () => w.locator('#side .shead-l[data-act="side-projects"]'), tgt = () => w.locator('#side [data-sec="projects"]');
    const bx = async l => { const b = await l.boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };
    const drag = async (from, to, hold) => { const a = await bx(from), b = await bx(to); await w.mouse.move(a.x, a.y); await w.mouse.down(); await w.mouse.move(a.x + 6, a.y - 6, { steps: 3 }); await w.mouse.move(b.x, b.y, { steps: 12 }); await sleep(300); if (hold) await hold(); await w.mouse.up(); await sleep(700); };
    /* 1) with the original in the Archive: it asks; drop on the heading */
    await drag(src(), head(), async () => {
      ok(await ev(() => document.querySelector('#side [data-sec="projects"]').classList.contains('la-over')), 'dragging over the Projects heading shows the drop highlight');
      ok(await ev(() => { const s = getComputedStyle(document.querySelector('#side [data-sec="projects"]')); return /dashed/.test(s.outlineStyle) && s.outlineWidth !== '0px'; }), 'the highlight is a visible dashed outline');
      await shot('la-drag-over'); });
    ok(await w.locator('#modal [data-act="la-open-orig"]').count() === 1 && await w.locator('#modal [data-act="la-new"]').count() === 1, 'its original is in the Archive: it asks Open the original project / Make a new project from the album');
    ok(await ev(() => !document.querySelector('#side .ssec.la-over')) && (await col('loc')).mine, 'the highlight is gone and nothing changed yet');
    await shot('la-ask');
    await w.locator('#modal [data-act="la-new"]').click(); await sleep(900);
    let n = await ev(() => { const x = S.cols.find(c => c.name === 'Album Two' && !c.mine); return x && { id: x.id, arch: !!x.archived, pf: x.publishedFrom || null, ed: !isFrozen(x), cd: cdOk(x), n: x.tracks.length }; });
    ok(n && !n.arch && !n.pf && n.ed && n.cd && n.n === 3, 'Make a new project from the album: an editable project with the same songs', n);
    ok((await col('loc')).mine && !(await col('loc')).archived, 'the album stays as it was');
    ok(await ev(() => /Album Two/.test(document.querySelector('#side [data-sec="projects"]').textContent) && S.view === 'collection'), 'the new project is in the sidebar and open');
    await sleep(300); await shot('la-new-project');
    /* 2) open the original: right-click menu in the sidebar */
    await ev(() => { S.view = 'library'; S.libTab = 'projects'; refresh(); }); await sleep(500);
    await w.locator('#side [data-sec="albums"] [data-ladrag]').first().click({ button: 'right' }); await sleep(400);
    ok(await w.locator('.ctx [data-act="la-back"], #ctx [data-act="la-back"], .ctxmenu [data-act="la-back"]').count() >= 1 || await ev(() => [...document.querySelectorAll('[data-act="la-back"]')].length >= 1), 'right-click on the album in the sidebar has Back to projects');
    await ev(() => document.querySelector('[data-act="la-back"]').click()); await sleep(500);
    ok(await w.locator('#modal [data-act="la-open-orig"]').count() === 1, 'which asks the same');
    await w.locator('#modal [data-act="la-open-orig"]').click(); await sleep(800);
    ok(!(await col('old')).archived && !(await col('old')).pt && await ev(() => S.colId === __I.old && S.view === 'collection'), 'Open the original project: out of the Archive, editable, open', await col('old'));
    ok((await col('loc')).mine, 'the album is still there');
    /* 3) an album with no original: it becomes a project in place; drop on the section body */
    await ev(() => { S.view = 'library'; S.libTab = 'mine'; refresh(); }); await sleep(500);
    const fpL = (await col('loose')).fp, pc0 = await ev(() => projCount());
    await drag(w.locator('#side [data-sec="albums"] [data-ladrag]').nth(1), w.locator('#side [data-sec="projects"] .colitem').first());
    c = await col('loose');
    ok(c && !c.mine && !c.archived && c.tracks === 1 && c.name === 'LA Loose', 'dropped on a project row: the album itself is a project again', c);
    ok(await ev(() => { const x = col(__I.loose); return !isFrozen(x) && !x.fromProject && cdOk(x) && !isVerified(x); }), 'editable like any project');
    ok(await ev(pc => projCount() === pc + 1, pc0), 'the Projects count goes up');
    ok(c.fp !== fpL, 'the cloud fingerprint changes (the save path is the normal one)');
    ok(await ev(() => !document.querySelector('#side [data-sec="albums"] [data-ladrag="' + __I.loose + '"]')), 'and it leaves Albums');
    ok(await ev(() => /Add songs/.test(document.querySelector('#main').textContent) || !!document.querySelector('#main [data-act="add"]')), 'its page has the project tools back (Add songs)');
    /* 4) the Library card menu, list view of the sidebar */
    await ev(() => { sideSec().view.albums = 'list'; save(); S.view = 'library'; S.libTab = 'mine'; refresh(); renderSide(); }); await sleep(600);
    ok(await ev(() => !!document.querySelector('#side [data-sec="albums"] .colitem[data-ladrag]')), 'list view: the album row is draggable too');
    await w.locator('#main .acard[data-id="' + await ev(() => __I.loc) + '"]').first().click({ button: 'right' }); await sleep(400);
    ok(await ev(() => !!document.querySelector('[data-act="la-back"]')), 'the Library card menu has Back to projects');
    await ev(() => document.querySelector('[data-act="la-back"]').click()); await sleep(500);
    c = await col('loc');
    ok(await ev(() => !UI.modal) && !c.mine && c.name === 'Album Two' && c.tracks === 3, 'the original is already out of the Archive, so there is nothing to ask: the album itself becomes a project', c);
    await shot('la-back-done');
    await sleep(200);
  } catch (e) { fails++; console.log('  FAIL (error) ' + (e.stack || e)); }
  ok(errs.length === 0, 'no page errors', errs);
  console.log(`\n${passes} passed, ${fails} failed`); await app.close().catch(() => { }); process.exit(fails ? 1 : 0);
})();
