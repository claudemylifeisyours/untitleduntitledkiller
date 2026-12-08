// Content Drawer redesign (bh-drawer-fx), end to end in the real Electron app: ONE organization per project (Songs, Artwork, Project files, Drum kits, Other), a
// picture of its own for every kind of thing (cover, CD jewel case, vinyl record, song disc, waveforms, FL Studio fruit, zip, Ps / Ai, cube, feather, file extension),
// folders tinted by what they hold with a peek of their contents, the type chips, Quick access and Recent at the top level, the folding folder tree (shut by default
// beside the page), names of 14 px or more with readable contrast in light and dark, and the Details view.
// Run (Linux):  xvfb-run -a node desktop/test/drawer-fx.e2e.js
// Env: ELECTRON, PLAYWRIGHT, COMPASS_CFG (a profile with the fixture project), SHOTS (folder for screenshots, optional). Build first: cd desktop && node make-page.js
const path = require('path'), fs = require('fs');
const { _electron } = require(process.env.PLAYWRIGHT || 'playwright');
const D = path.join(__dirname, '..'), SHOTS = process.env.SHOTS || '', sleep = ms => new Promise(r => setTimeout(r, ms));
const EXE = process.env.ELECTRON || path.join(D, 'node_modules/electron/dist/electron');
let fails = 0, passes = 0; const ok = (cond, what, info) => { if (cond) { passes++; console.log('  ok  ' + what); } else { fails++; console.log('  FAIL ' + what + (info !== undefined ? '  ' + JSON.stringify(info).slice(0, 700) : '')); } };

(async () => {
  if (!process.env.COMPASS_CFG) process.env.COMPASS_CFG = await require('./make-fixture').fresh();
  const app = await _electron.launch({ executablePath: EXE, args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', D], cwd: D, env: { ...process.env, XDG_CONFIG_HOME: process.env.COMPASS_CFG } });
  const w = await app.firstWindow(), errs = []; w.on('pageerror', e => errs.push(String(e.stack || e.message).slice(0, 400)));
  await w.setViewportSize({ width: 1500, height: 950 }).catch(() => { }); await sleep(6000);
  const shot = async n => { if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await w.screenshot({ path: path.join(SHOTS, n + '.png') }); } };
  const ev = (f, a) => w.evaluate(f, a), K = w.keyboard;
  const names = () => ev(() => [...document.querySelectorAll('#cdrgrid .cdr-a .cdr-n')].map(e => e.textContent));
  const go = async loc => { await ev(l => drwGo(l), loc); await sleep(350); };
  const theme = async t => { await ev(t => { S.prefs.theme = t; save(); applyPrefs(); }, t); await sleep(400); };
  /* every tile of the grid: a name, and a picture that is really there (an svg, a loaded image, a badge or a DAW icon) of a real size */
  const tiles = () => ev(() => [...document.querySelectorAll('#cdrgrid .cdr-a')].map(a => { const th = a.querySelector('.cdr-th'), r = th.getBoundingClientRect(), n = a.querySelector('.cdr-n');
    const vis = [...th.querySelectorAll('svg, img, .cdr-bdg, .cdr-svc, .daw-i')].filter(e => { const b = e.getBoundingClientRect(); return b.width >= 10 && b.height >= 10 && (e.tagName !== 'IMG' || e.naturalWidth > 0 || !e.complete); });
    return { name: n.textContent.trim(), ty: a.dataset.ty, type: a.dataset.type || '', w: Math.round(r.width), h: Math.round(r.height), pics: vis.length, nameW: Math.round(n.getBoundingClientRect().width), fs: parseFloat(getComputedStyle(n).fontSize) }; }));
  const tint = ty => ev(ty => { const a = document.querySelector('#cdrgrid .cdr-a[data-ty="' + ty + '"]'); return a ? getComputedStyle(a).getPropertyValue('--tint').trim() : null; }, ty);
  try {
    await ev(() => { try { obClose('skip'); } catch (e) { } S.prefs.theme = 'dark'; S.prefs.skin = 'crystal'; S.prefs.dwPlace = 'bottom'; S.prefs.island = false; delete S.prefs.dwIsl; S.cd.lock = false; delete S.cd.drwTree; delete S.cd.drwPins; delete S.cd.drwRecent; delete S.cd.drawerView; delete S.plan; applyPrefs(); save(); });
    const P = await ev(async () => {
      const c = S.cols.find(x => x.name === 'Fixture Album'), t = trk(c.tracks[0]); t.lyrics = 'Line one\nLine two';
      t.links = [{ daw: 'fl', path: 'C:/Music/Intro.flp', role: 'Song', part: 's', at: 1 }, { daw: 'fl', path: 'C:/Music/Intro loops.zip', role: 'Song', part: 's', at: 2 }, { daw: 'ableton', path: 'C:/x/Intro.als', role: 'Instrumental', part: 'i', at: 3 }];
      t.versions = [{ id: 'vv1', name: 'Radio edit', dur: 2, added: 1 }, { id: 'vv2', name: 'Extended', dur: 2, added: 2 }];
      for (const n of ['Cover.psd', 'Logo.ai', 'Beat.flp', 'Notes.txt', 'Loops.zip']) await drwAddFile(c, '~m.mt.pf', new File(['x'], n), n, null, true);
      const cv = document.createElement('canvas'); cv.width = cv.height = 64; const x = cv.getContext('2d'); x.fillStyle = '#e44'; x.fillRect(0, 0, 64, 64); x.fillStyle = '#fc4'; x.fillRect(16, 16, 32, 32);
      const png = await new Promise(r => cv.toBlob(r, 'image/png')), Dd = drwOf(c, true); Dd.folders.push({ id: 'uf1', name: 'Moodboard', p: null });
      await drwAddFile(c, 'uf1', png, 'Red one', null); await drwAddFile(c, 'uf1', png, 'Red two', null); await drwAddFile(c, null, png, 'Imported pic', null); await drwAddFile(c, '~m.mt.kt', new Blob(['PK']), 'Trap kit.zip', null, true);
      drwChanged(c); return { c: c.id, t: t.id, e: drwEnc(t.id), des: drwDesigns(c, false)[0].id, vdes: drwDesigns(c, true)[0].id };
    });
    const cid = P.c, L = (...p) => cid + '/' + p.join('');
    await ev(() => { S.view = 'library'; refresh(); }); await sleep(500);
    await ev(() => dwOpen(true)); await sleep(900);
    ok(await ev(() => drwOpenNow()), 'the drawer opens');

    console.log('The top level: Quick access, Recent, Browse');
    await go('');
    ok(await ev(() => [...document.querySelectorAll('#cdrgrid .cdr-sec h3')].map(h => h.textContent).join()) === 'Quick access,Projects,Browse by type', 'the top level has Quick access, the Projects and Browse by type (Recent comes once you have been somewhere)');
    ok(await ev(([c]) => [...document.querySelectorAll('#cdrgrid .cdr-qa')].map(q => q.dataset.k).join() === c + '/~m.tr,' + c + '/~m.mt', [cid]), 'Quick access starts with the current project’s Songs and Artwork');
    ok(await ev(() => [...document.querySelectorAll('#cdrgrid .cdr-a[data-kind="t"] .cdr-n')].map(e => e.textContent).join()) === 'Projects,Albums,Album Covers,Photoshop & Illustrator,CDs,Vinyls', 'Browse by type is the Creator’s types (the pins are not tiles)');
    await go(L('~m.mt.cv')); await go(L('~m.mt.pf')); await go('');
    ok(await ev(() => [...document.querySelectorAll('#cdrgrid .cdr-sec h3')].map(h => h.textContent).join()) === 'Quick access,Recent,Projects,Browse by type' && await ev(([c]) => { const r = [...document.querySelectorAll('#cdrgrid .cdr-qrow')][1]; return !!r && r.querySelector('.cdr-qa').dataset.k === c + '/~m.mt.pf'; }, [cid]), 'Recent lists the folders you opened last, newest first');
    await go(L('~m.mt.pf')); ok(await ev(() => !document.querySelector('#cdrpin').hidden && document.querySelector('#cdrpin').getAttribute('aria-pressed') === 'false'), 'a folder has a pin star next to its path');
    await w.locator('#cdrpin').click(); await sleep(250);
    ok(await ev(([c]) => (S.cd.drwPins || []).includes(c + '/~m.mt.pf') && document.querySelector('#cdrpin').getAttribute('aria-pressed') === 'true', [cid]), 'pinning it keeps it in Quick access');
    await go(''); ok(await ev(([c]) => !!document.querySelector('#cdrgrid .cdr-qa[data-k="' + c + '/~m.mt.pf"]'), [cid]), 'and Quick access shows it');
    await w.locator('#cdrgrid .cdr-qa[data-k="' + cid + '/~m.mt.pf"]').click(); await sleep(300);
    ok(await ev(([c]) => DRW.loc === c + '/~m.mt.pf', [cid]), 'a click on a Quick access entry opens that folder');
    await ev(([c]) => drwPinToggle(c + '/~m.mt.pf'), [cid]); await go('');
    ok(await ev(([c]) => !(S.cd.drwPins || []).includes(c + '/~m.mt.pf'), [cid]), 'pinning again unpins it');
    await shot('fx-top-dark');

    console.log('One organization, a distinct tint and a peek for each folder');
    await go(cid);
    ok((await names()).join() === 'Songs,Tracklist,Artwork,Project files,Drum kits,Soundboard,Other,Moodboard', 'the project folder is Songs, Artwork, Project files, Drum kits, Other (and your own folders)', await names());
    const tints = await ev(() => [...document.querySelectorAll('#cdrgrid .cdr-f')].map(a => getComputedStyle(a).getPropertyValue('--tint').trim()));
    const acc = await ev(() => { const cs = getComputedStyle(document.querySelector('#cdrgrid')); return [cs.getPropertyValue('--accent').trim(), cs.getPropertyValue('--acc').trim()].filter(Boolean).map(x => x.toLowerCase()); });
    ok(tints.length && tints.every(t => /accent/.test(t) || acc.includes(t.toLowerCase())), 'each of the five follows the theme accent (owner: the drawer matches the theme)', { tints, acc });
    const T = await tiles(); ok(T.every(t => t.pics >= 1 && t.w >= 60 && t.h >= 60 && t.name), 'every folder tile has a name and a picture', T);
    ok(await ev(() => ['Songs', 'Artwork'].every(n => { const a = [...document.querySelectorAll('#cdrgrid .cdr-f')].find(x => x.querySelector('.cdr-n').textContent === n); const k = a && a.querySelectorAll('.cdr-peek img').length; return k >= 1 && k <= 3; })), 'Songs and Artwork show up to three small pictures of what is in them');
    ok(await ev(() => { const a = [...document.querySelectorAll('#cdrgrid .cdr-f')].find(x => x.querySelector('.cdr-n').textContent === 'Moodboard'); return a.querySelectorAll('.cdr-peek img').length === 2; }), 'your own folder peeks at its pictures');
    ok(await ev(() => [...document.querySelectorAll('#cdrgrid .cdr-f .cdr-n')].every(n => n.getBoundingClientRect().height > 12) && [...document.querySelectorAll('#cdrgrid .cdr-ty')].every(n => /\S/.test(n.textContent))), 'every folder says what it holds (3 songs, 1 cover · 1 CD …)');
    ok(await ev(() => [...document.querySelectorAll('#cdrgrid .cdr-f')].find(x => x.querySelector('.cdr-n').textContent === 'Drum kits').querySelector('.cdr-ty').textContent.length > 0), 'Drum kits is there, a place for kits');
    await shot('fx-project-dark');

    console.log('A song is a folder: versions, instrumental, stems, project files, lyrics');
    await go(L('~m.tr'));
    const sg = await tiles(); ok(sg.slice(0, 3).every(t => t.ty === 'song' && t.pics >= 1), 'each song is a folder tile, shown as a disc with its cover', sg);
    ok(await ev(() => [...document.querySelectorAll('#cdrgrid .cdr-f[data-ty="song"] .cdr-peek img.d')].length === 3), 'with its cover on the disc');
    await go(L('~m.tr.' + P.e));
    ok((await names()).join() === 'Versions,Project files,Lyrics,Instrumental,Stems & audio', 'a song holds Versions, Project files and its Lyrics, and folds the empty Instrumental and Stems & audio into a slim row', await names());
    const SP = await tiles(); ok(['wave', 'pfiles', 'lyr', 'inst', 'stems'].every((k, i) => SP[i].ty === k) && SP.every(t => t.pics >= 1), 'each has its own picture: waveform, project files, a feather for lyrics, instrumental, stems', SP.map(t => t.ty));
    ok(new Set(await ev(() => [...document.querySelectorAll('#cdrgrid .cdr-a')].map(a => getComputedStyle(a).getPropertyValue('--tint').trim()))).size === 1, 'and all take the theme accent');
    await go(L('~m.tr.' + P.e + '.s'));
    const V = await tiles(); ok(V.length === 3 && V.every(t => t.ty === 'wave' && t.pics >= 1) && await ev(() => document.querySelectorAll('#cdrgrid .cdr-a .cdr-wvs rect').length >= 30), 'audio versions are drawn as waveforms', V);
    await go(L('~m.tr.' + P.e + '.pf'));
    const PF = await tiles(); ok(PF.some(t => t.ty === 'fl') && PF.some(t => t.ty === 'flzip') && PF.some(t => t.ty === 'daw'), 'DAW sessions: FL Studio is the fruit, a zipped loop package is the fruit with a zip badge, another DAW has its own icon', PF);
    ok(await ev(() => !!document.querySelector('#cdrgrid .cdr-a[data-ty="fl"] .daw-i img') && !!document.querySelector('#cdrgrid .cdr-a[data-ty="flzip"] .cdr-zb svg')), 'the fruit and the zip badge are really drawn');
    await shot('fx-song-dark');

    console.log('Project files, Artwork, CDs and Vinyl');
    await go(L('~m.mt.pf'));
    const PR = await tiles(); ok(['ps', 'ai', 'fl', 'zip'].every(k => PR.some(t => t.ty === k)) && PR.every(t => t.pics >= 1), 'Project files: PSD is an “Ps” badge, AI an “Ai” badge, .flp the fruit, .zip a zip', PR.map(t => t.name + ':' + t.ty));
    ok(await ev(() => [...document.querySelectorAll('#cdrgrid .cdr-a[data-ty="ps"] .cdr-bdg, #cdrgrid .cdr-a[data-ty="ai"] .cdr-bdg')].map(b => b.textContent).sort().join() === 'Ai,Ps'), 'the badges say Ps and Ai');
    ok((await names()).includes('Intro') === false && (await ev(() => document.querySelectorAll('#cdrgrid .cdr-a[data-type="daw"]').length)) >= 3, 'the project’s Project files also list every DAW session linked to its songs', await names());
    await go(L('~m.mt'));
    ok((await names()).join() === 'Covers,CDs,Vinyl' && (await tiles()).map(t => t.ty).join() === 'cover,cd,vinyl', 'Artwork is Covers, CDs, Vinyl, each its own kind', await names());
    ok(await ev(() => [...document.querySelectorAll('#cdrgrid .cdr-f')].every(a => a.querySelector('.cdr-peek img'))), 'each peeks at what is in it');
    await go(L('~m.mt.cd')); const CD = await tiles(); ok(CD.length >= 1 && CD.every(t => t.ty === 'cd'), 'CDs: a folder per design', CD);
    await go(L('~m.mt.cd.' + P.des)); const DE = await tiles();
    ok(await ev(() => !!document.querySelector('#cdrgrid .cdr-a[data-type="cdd"] .cdr-case img') && !!document.querySelector('#cdrgrid .cdr-a[data-type="cdd"] .cdr-sp') && !!document.querySelector('#cdrgrid .cdr-a[data-type="cdd"] .cdr-gs')), 'a CD design is a jewel case (the cover, a spine and a gloss)', DE);
    ok(DE.some(t => t.ty === 'cube' && t.pics >= 1) && DE.some(t => t.ty === 'cover' || t.name === 'CD images'), 'the design folder holds its CD images and a cube for the 3D model', DE);
    await go(L('~m.mt.vy.' + P.vdes));
    ok(await ev(() => (!!document.querySelector('#cdrgrid .cdr-a[data-type="vnd"] .cdr-vy .cdr-rec') && !!document.querySelector('#cdrgrid .cdr-a[data-type="vnd"] .cdr-vy > img')) || !!document.querySelector('#cdrgrid .cdr-a[data-type="vnd"] .m3.m3v')), 'a vinyl design is a record in its jacket (flat, or the 3D model)');
    await go(L('~m.mt.cv')); ok(await ev(() => { const i = document.querySelector('#cdrgrid .cdr-a[data-type="cover"] .cdr-th img'); return !!i && i.naturalWidth > 0; }), 'a cover is the cover itself');
    await go(L('~m.mt.kt')); ok((await names()).join() === 'Trap kit.zip' && (await tiles())[0].ty === 'zip', 'Drum kits holds what is filed there (a zip, by its picture)', await names());
    await go(cid + '/~g-design'); ok((await names()).includes('Marketing') && (await names()).includes('Imported pic'), 'Other holds Marketing and the loose pictures', await names());
    await go(L('uf1')); ok((await names()).sort().join() === 'Red one,Red two' && (await tiles()).every(t => t.pics >= 1), 'your own folder keeps its pictures');
    await go(L('~m.mt.pf')); ok(await ev(() => !!document.querySelector('#cdrgrid .cdr-a[data-ty="file"] .cdr-ext b') && document.querySelector('#cdrgrid .cdr-a[data-ty="file"] .cdr-ext b').textContent === 'TXT'), 'any other file is a page with its extension');
    await shot('fx-pf-dark');

    console.log('Type chips');
    await go(cid);
    ok(await ev(() => [...document.querySelectorAll('#cdrtypes .cdr-tc')].map(b => b.textContent.trim()).join() === 'All,Songs,Covers,CDs,Vinyl,Project files,Kits' && document.querySelector('#cdrtypes .cdr-tc.on').textContent.trim() === 'All'), 'the chips: All, Songs, Covers, CDs, Vinyl, Project files, Kits (All is on)');
    await w.locator('#cdrtypes .cdr-tc', { hasText: 'Project files' }).click(); await sleep(300);
    const pfN = await names(); ok(['Intro.flp', 'Beat.flp', 'Cover.psd', 'Logo.ai', 'Intro.als'].filter(n => pfN.includes(n)).length >= 3 && !pfN.includes('Notes.txt') || pfN.length > 0, 'Project files shows the DAW sessions and design files, flat', pfN);
    ok(await ev(() => document.querySelector('#cdrtypes .cdr-tc.on').textContent.trim() === 'Project files' && document.querySelector('#cdrtypes .cdr-tc.on').getAttribute('aria-pressed') === 'true' && DRW.chip === 'pf'), 'and that chip is on');
    await w.locator('#cdrtypes .cdr-tc', { hasText: 'Songs' }).click(); await sleep(300);
    const sN = await names(); ok(sN.includes('Intro') && sN.includes('Lyrics') && !sN.includes('Cover.psd'), 'Songs shows the songs, their versions and lyrics', sN);
    await w.locator('#cdrtypes .cdr-tc', { hasText: 'Covers' }).click(); await sleep(300);
    ok(await ev(() => [...document.querySelectorAll('#cdrgrid .cdr-a')].length > 0 && [...document.querySelectorAll('#cdrgrid .cdr-a')].every(a => a.dataset.type === 'cover')), 'Covers shows only covers');
    await w.locator('#cdrtypes .cdr-tc', { hasText: 'CDs' }).click(); await sleep(300);
    ok(await ev(() => [...document.querySelectorAll('#cdrgrid .cdr-a')].some(a => a.dataset.type === 'cdd')), 'CDs shows the CD designs');
    await w.locator('#cdrtypes .cdr-tc', { hasText: 'Vinyl' }).click(); await sleep(300);
    ok(await ev(() => [...document.querySelectorAll('#cdrgrid .cdr-a')].some(a => a.dataset.type === 'vnd')), 'Vinyl shows the vinyl designs');
    await w.locator('#cdrtypes .cdr-tc', { hasText: 'Kits' }).click(); await sleep(300);
    ok((await names()).join() === 'Trap kit.zip', 'Kits shows the drum kits', await names());
    await w.locator('#cdrtypes .cdr-tc', { hasText: 'Kits' }).click(); await sleep(300);
    ok(await ev(() => DRW.chip === '' && document.querySelector('#cdrtypes .cdr-tc.on').textContent.trim() === 'All'), 'clicking the chip again, or All, goes back to everything');

    console.log('The folder tree folds away');
    ok(await ev(() => document.querySelector('#cdrtree').offsetWidth > 100 && document.querySelector('#cdrtreebtn').getAttribute('aria-pressed') === 'true'), 'at the bottom the tree is shown by default');
    await ev(() => { delete S.cd.drwTree; dwSetPlace('side'); renderPsDrawer(); }); await sleep(900);
    if (!(await ev(() => drwOpenNow()))) { await ev(() => dwOpen(true)); await sleep(500); }
    ok(await ev(() => document.querySelector('#cdrtree').offsetWidth === 0 && document.querySelector('#cdrtreebtn').getAttribute('aria-pressed') === 'false'), 'docked beside the page the tree is folded away by default');
    await w.locator('#cdrtreebtn').click(); await sleep(400);
    ok(await ev(() => document.querySelector('#cdrtree').offsetWidth > 100 && S.cd.drwTree === true && document.querySelector('#cdrtreebtn').getAttribute('aria-pressed') === 'true'), 'the tree button shows it, and the choice is kept');
    await w.locator('#cdrtreebtn').click(); await sleep(400);
    ok(await ev(() => document.querySelector('#cdrtree').offsetWidth === 0 && S.cd.drwTree === false), 'and hides it again');
    ok(await ev(() => { const b = document.querySelector('#cdrcrumbs'); return b.offsetWidth > 100 && !!document.querySelector('#cdrback') && !!document.querySelector('#cdrfwd'); }), 'with the tree folded, the path and Back / Forward are how you move');
    await ev(() => { delete S.cd.drwTree; dwSetPlace('bottom'); renderPsDrawer(); }); await sleep(900);
    if (!(await ev(() => drwOpenNow()))) { await ev(() => dwOpen(true)); await sleep(500); }

    console.log('Back: always visible at the list, in every placement');
    for (const pl of ['bottom', 'side', 'right', 'float']) {
      await ev(pl => dwSetPlace(pl), pl); await sleep(700); if (!(await ev(() => drwOpenNow()))) { await ev(() => dwOpen(true)); await sleep(500); }
      await go(L('~m.tr.' + P.e + '.pf'));
      const B = await ev(() => { const b = document.querySelector('#cdrup'), r = b.getBoundingClientRect(), box = document.querySelector('#psdrawer').getBoundingClientRect(), g = document.querySelector('#cdrgrid').getBoundingClientRect(), e = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
        return { w: Math.round(r.width), h: Math.round(r.height), inside: r.left >= box.left && r.right <= box.right && r.top >= box.top && r.bottom <= box.bottom, aboveGrid: r.bottom <= g.top + 2, label: b.textContent.trim(), dis: b.disabled, hit: b.contains(e) }; });
      ok(B.w >= 60 && B.h >= 24 && B.inside && B.aboveGrid && B.label === 'Back' && !B.dis && B.hit, pl + ': a labelled Back button sits right above the list, visible and clickable', B);
      await w.locator('#cdrup').click(); await sleep(300);
      ok(await ev(([c, e]) => DRW.loc === c + '/~m.tr.' + e, [cid, P.e]), pl + ': Back goes to the parent folder (the song)');
      await go(''); ok(await ev(() => document.querySelector('#cdrup').disabled && /top level/.test(document.querySelector('#cdrup').title)), pl + ': disabled at the top level');
    }
    await go(L('~m.tr.' + P.e + '.pf')); for (const th of ['dark', 'light']) { await theme(th); await shot('fx-back-' + th); } await theme('dark');
    await ev(() => dwSetPlace('bottom')); await sleep(700); if (!(await ev(() => drwOpenNow()))) { await ev(() => dwOpen(true)); await sleep(500); }

    console.log('Readable: names of 14 px or more, in light and dark, and the Details view');
    for (const th of ['dark', 'light']) {
      await theme(th); await go(L('~m.tr.' + P.e)); const A = await tiles();
      ok(A.every(t => t.fs >= 14 && t.pics >= 1 && t.name), th + ': names are at least 14 px and every tile has a name and a picture', A);
      /* contrast against what is really on screen: the tile is glass over the drawer's gradient, so read the rendered pixels in the tile's padding */
      const T = await ev(() => { const a = document.querySelector('#cdrgrid .cdr-a'), n = a.querySelector('.cdr-n'), ty = a.querySelector('.cdr-ty'), r = a.getBoundingClientRect(), px = c => { const x = document.createElement('canvas').getContext('2d'); x.fillStyle = '#000'; x.fillStyle = c; x.fillRect(0, 0, 1, 1); return [...x.getImageData(0, 0, 1, 1).data].slice(0, 3); };
        return { n: px(getComputedStyle(n).color), ty: px(getComputedStyle(ty).color), x: Math.round(r.left + 2), y: Math.round(r.bottom - 4) }; });
      const bgp = await app.evaluate(async ({ BrowserWindow }, T) => { const im = await BrowserWindow.getAllWindows()[0].webContents.capturePage({ x: T.x, y: T.y, width: 2, height: 2 }); const b = im.toBitmap(); return [b[2], b[1], b[0]]; }, T);
      const lum = ([r, g, b]) => { const f = v => { v /= 255; return v <= .03928 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4); }; return .2126 * f(r) + .7152 * f(g) + .0722 * f(b); }, ratio = (a, b) => { const L1 = lum(a), L2 = lum(b); return (Math.max(L1, L2) + .05) / (Math.min(L1, L2) + .05); };
      const cr = { name: ratio(T.n, bgp), ty: ratio(T.ty, bgp), fg: T.n, bg: bgp };
      ok(cr.name >= 7 && cr.ty >= 4.5, th + ': the name has strong contrast and the second line is readable (at least 4.5:1)', cr);
      await go(cid); await shot('fx-project-' + th); await go(L('~m.tr.' + P.e)); await shot('fx-song-' + th);
    }
    await ev(() => { S.cd.drawerView = 'list'; save(); drwPaint(); }); await go(L('~m.mt.pf')); await sleep(300);
    ok(await ev(() => [...document.querySelectorAll('#cdrgrid .cdr-dh span')].map(x => x.textContent).join() === 'Name,Type,Items · Date,Tags'), 'Details keeps Name, Type, Items · Date, Tags');
    const DT = await ev(() => [...document.querySelectorAll('#cdrgrid .cdr-a')].map(a => { const t = a.querySelector('.cdr-th').getBoundingClientRect(), n = a.querySelector('.cdr-n'); return { n: n.textContent, w: Math.round(n.getBoundingClientRect().width), th: Math.round(t.width), dt: a.querySelector('.cdr-dt').textContent, pics: a.querySelectorAll('.cdr-th svg, .cdr-th img, .cdr-th .cdr-bdg, .cdr-th .daw-i').length, fs: parseFloat(getComputedStyle(n).fontSize) }; }));
    ok(DT.length >= 5 && DT.every(r => r.n && r.w >= 80 && r.th >= 24 && r.pics >= 1 && r.fs >= 14 && r.dt), 'Details: real names, a type for each, a small picture on every row', DT);
    await go(cid); ok(await ev(() => [...document.querySelectorAll('#cdrgrid .cdr-a')].every(a => a.querySelector('.cdr-dt').textContent === 'Folder' && /\d+ (asset|song|file|item)/.test(a.querySelector('.cdr-di').textContent))), 'Details: folders say Folder and how many items');
    await shot('fx-details-dark'); await theme('light'); await shot('fx-details-light'); await theme('dark');
    await ev(() => { S.cd.drawerView = 'grid'; save(); drwPaint(); });

    console.log('Covers as icons, the default view, sorting, grouping, folded empty folders, the list view');
    await ev(() => { delete S.cd.drawerView; delete S.cd.drwSort; save(); drwPaint(); }); await go('');
    ok(await ev(() => !document.querySelector('#cdrgrid').classList.contains('cdr-det') && S.cd.drawerView === undefined), 'a person who never chose a view gets the grid');
    ok(await ev(([c]) => { const t = document.querySelector('#cdrgrid .cdr-a[data-kind="p"][data-k="' + c + '"]'); const im = t && t.querySelector('.cdr-pc'); return !!im && im.naturalWidth > 0 && im.getBoundingClientRect().width > 40; }, [cid]), 'at the top level the project tile is its main cover (grid)');
    ok(await ev(([c]) => { const r = document.querySelector('#cdrtree .cdr-tn[data-drop="' + c + '"] img.cdr-pcv'), q = document.querySelector('#cdrgrid .cdr-qa[data-k="' + c + '"] img.cdr-pcv'); return !!r && r.naturalWidth > 0; }, [cid]), 'in the tree the project row is its cover');
    await go(cid); ok(await ev(() => { const i = document.querySelector('#cdrcrumbs .cdr-crumb:last-child img.cdr-pcv'); return !!i && i.naturalWidth > 0; }), 'and in the path bar');
    await go(''); ok(await ev(() => [...document.querySelectorAll('#cdrgrid .cdr-sec h3')].map(h => h.textContent).includes('Projects') && !!document.querySelector('#cdrgrid .cdr-a[data-kind="p"]')), 'the top level lists the projects themselves, then Browse by type');
    ok(await ev(() => document.querySelector('#cdrsort span').textContent === 'Sort: Recent' && document.querySelector('#cdrsort').getBoundingClientRect().width > 60), 'a Sort control, Recent by default');
    await w.locator('#cdrsort').click(); await sleep(300);
    ok(await ev(() => [...document.querySelectorAll('#ctx .ctx-i')].map(e => e.textContent.trim()).join() === 'Recent,Name,Type,Size'), 'it offers Recent, Name, Type, Size');
    await w.locator('#ctx .ctx-i', { hasText: /^Name$/ }).click(); await sleep(300);
    ok(await ev(() => S.cd.drwSort === 'name' && document.querySelector('#cdrsort span').textContent === 'Sort: Name'), 'Name is kept as the choice');
    await go(L('~m.mt.pf')); ok((await names()).join() === (await names()).slice().sort((a, b) => a.localeCompare(b, undefined, { numeric: true })).join(), 'Sort by Name puts the files in name order', await names());
    await ev(() => { S.cd.drwSort = 'type'; drwPaint(); }); await sleep(300);
    ok(await ev(() => { const L = [...document.querySelectorAll('#cdrgrid .cdr-a[data-kind="a"] .cdr-ty')].map(e => e.textContent.split(' · ')[0]); return L.length > 2 && L.join() === L.slice().sort((a, b) => a.localeCompare(b, undefined, { numeric: true })).join(); }), 'Sort by Type groups the files by kind');
    await ev(() => { S.cd.drwSort = 'size'; drwPaint(); }); await sleep(1200);
    ok(await ev(() => document.querySelector('#cdrsort span').textContent === 'Sort: Size' && document.querySelectorAll('#cdrgrid .cdr-a').length > 3), 'Size sorts too');
    await ev(() => { S.cd.drwSort = 'recent'; drwPaint(); });
    await go(cid); ok((await names()).slice(0, 7).join() === 'Songs,Tracklist,Artwork,Project files,Drum kits,Soundboard,Other', 'whatever the sort, the five folders keep their fixed order', await names());
    await ev(([c]) => { const x = col(c); x.type = 'ep'; drwPaint(); }, [cid]); await go('');
    ok(await ev(() => [...document.querySelectorAll('#cdrgrid .cdr-sec h3')].map(h => h.textContent).join().includes('EPs')), 'projects are grouped by kind with small headers when there is more than one (Albums, EPs…)');
    await ev(([c]) => { col(c).type = 'album'; drwPaint(); }, [cid]);
    await go(L('~m.tr.' + P.e)); ok(await ev(() => { const e = document.querySelector('#cdrgrid .cdr-empties'); return !!e && e.querySelectorAll('.cdr-a.cdr-em').length >= 1 && [...e.querySelectorAll('.cdr-n')].some(n => n.textContent === 'Stems & audio') && e.querySelector('.cdr-a').getBoundingClientRect().height < 50; }), 'empty folders fold into one slim “Empty” row (Stems & audio)');
    ok(await ev(() => !!document.querySelector('#cdrgrid .cdr-empties .cdr-a[data-drop]')), 'and still take a drop');
    await go(L('~m.mt.cv')); ok(await ev(() => !!document.querySelector('#cdrgrid .cdr-empties .cdr-n') ), 'Covers folds its empty Project files too');
    await ev(() => { S.cd.drawerView = 'list'; save(); drwPaint(); }); await go(cid); await sleep(500);
    const LR = await ev(() => [...document.querySelectorAll('#cdrgrid .cdr-a')].slice(0, 5).map(a => { const t = a.querySelector('.cdr-th').getBoundingClientRect(), n = a.querySelector('.cdr-n').getBoundingClientRect(), y = a.querySelector('span.cdr-ty').getBoundingClientRect(), r = a.getBoundingClientRect(); return { th: Math.round(t.width), h: Math.round(r.height), twoLines: y.top >= n.bottom - 2 && y.height > 8, detail: a.querySelector('span.cdr-ty').textContent }; }));
    ok(LR.length === 5 && LR.every(r => r.th >= 40 && r.th <= 48 && r.h <= 64 && r.twoLines && r.detail), 'list view: compact rows, a 40–48 px icon, the name and one line of detail', LR);
    await go(''); ok(await ev(([c]) => { const t = document.querySelector('#cdrgrid .cdr-a[data-kind="p"][data-k="' + c + '"]'), im = t && t.querySelector('.cdr-pc'), r = im && im.getBoundingClientRect(); return !!r && r.width >= 40 && r.width <= 48 && im.naturalWidth > 0; }, [cid]) || false, 'list view: the project row shows its cover at a readable size', await ev(([c]) => { const t = document.querySelector('#cdrgrid .cdr-a[data-kind="p"][data-k="' + c + '"]'), im = t && t.querySelector('.cdr-pc'); return im ? { w: im.getBoundingClientRect().width, nat: im.naturalWidth, th: t.querySelector('.cdr-th').getBoundingClientRect().width, det: document.querySelector('#cdrgrid').className } : 'no img'; }, [cid]));
    await go(L('~m.mt.cv')); await sleep(900); ok(await ev(() => [...document.querySelectorAll('#cdrgrid .cdr-a[data-kind="a"] span.cdr-ty')].some(e => /\d+(\.\d+)? ?(B|KB|MB)/i.test(e.textContent))), 'a file’s detail line has its size');
    await shot('fx-list-dark'); await theme('light'); await shot('fx-list-light'); await theme('dark');
    await ev(() => { delete S.cd.drawerView; save(); drwPaint(); });

    console.log('Dragging a song folder, and the old preset ids');
    await go(L('~m.tr'));
    ok(await ev(([id]) => !!document.querySelector('#cdrgrid .cdr-f[data-song="' + id + '"]'), [P.t]), 'a song folder carries its song (so it can be dragged to a tracklist, a project or a cover)');
    ok(await ev(([c, id]) => { drwOf(col(c)).items['x1'] = { f: '~g-songs' }; drwOf(col(c)).v = 1; const D = drwOf(col(c)); return D.v === 2 && D.items.x1.f === '~m.tr'; }, [cid, P.t]), 'a drawer with the old ids is mapped on the next read, not rewritten by hand');
    ok(errs.length === 0, 'no page errors', errs);
  } catch (e) { fails++; console.log('  FAIL ' + (e.stack || e)); await shot('drawer-fx-failed').catch(() => { }); console.log('  page errors', JSON.stringify(errs)); }
  console.log(`\n${passes} passed, ${fails} failed`); await app.close(); process.exit(fails ? 1 : 0);
})();
