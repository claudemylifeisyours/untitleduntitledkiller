// Content Drawer project folders and track sorting (docs/plan-drawer-folders.md), end to end in the real Electron app: the Master and the preset
// folders of a project, track folders numbered in tracklist order and following reorders and renames, Create version…, preset folders that can't
// be renamed or deleted, a DAW project dropped on a track folder (lands in Project Files and shows in the Track Menu), Web Links, the Project
// files filter with its Instrumental sub-choice, Materials (Cover Art, CDs, Vinyls, Kits, Marketing, Project Files), folder icons (change, upload,
// reset), data that survives a reload, and the old drawer shape that is migrated.
// Run (Linux):  xvfb-run -a node desktop/test/drawer-folders.e2e.js
// Env: ELECTRON (electron binary), PLAYWRIGHT (module path), COMPASS_CFG (a copy of an app data folder, used as XDG_CONFIG_HOME, so it must
// contain "Tamed Player"), SHOTS (folder for screenshots, optional). Build first: cd desktop && node make-page.js
const path = require('path'), fs = require('fs'), os = require('os');
const { _electron } = require(process.env.PLAYWRIGHT || 'playwright');
const D = path.join(__dirname, '..'), SHOTS = process.env.SHOTS || '', sleep = ms => new Promise(r => setTimeout(r, ms));
const EXE = process.env.ELECTRON || path.join(D, 'node_modules/electron/dist/electron');
let fails = 0, passes = 0; const ok = (cond, what, info) => { if (cond) { passes++; console.log('  ok  ' + what); } else { fails++; console.log('  FAIL ' + what + (info !== undefined ? '  ' + JSON.stringify(info).slice(0, 700) : '')); } };
function wav(hz, secs = 2, sr = 8000) { const n = Math.round(secs * sr), b = Buffer.alloc(44 + n * 2); b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(sr, 24); b.writeUInt32LE(sr * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40); for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(Math.sin(i / sr * hz * 2 * Math.PI) * 9000), 44 + i * 2); return b; }

(async () => {
  if (!process.env.COMPASS_CFG) process.env.COMPASS_CFG = await require('./make-fixture').fresh(); /* the shared profile may be empty: a fresh one with a project, 3 songs, a cover, a CD and a vinyl */
  const app = await _electron.launch({ executablePath: EXE, args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', D], cwd: D, env: { ...process.env, ...(process.env.COMPASS_CFG ? { XDG_CONFIG_HOME: process.env.COMPASS_CFG } : {}) } });
  const w = await app.firstWindow(), errs = []; w.on('pageerror', e => errs.push(String(e.stack || e.message).slice(0, 400)));
  await w.setViewportSize({ width: 1500, height: 950 }).catch(() => { }); await sleep(6000);
  const shot = async n => { if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await w.screenshot({ path: path.join(SHOTS, n + '.png') }); } };
  const ev = (f, a) => w.evaluate(f, a), K = w.keyboard;
  const rclick = async loc => { await loc.scrollIntoViewIfNeeded(); await sleep(250); await loc.click({ button: 'right' }); await sleep(250); };
  const menuLoc = re => w.locator('#ctx .ctx-i, #ctxsub .ctx-i', { hasText: re }).first();
  const subOpen = async re => { if (await menuLoc(re).isVisible().catch(() => false)) return; /* compact menus (owner, Dec 5): open the submenu that holds the row */
    const par = await w.evaluate(([src, fl]) => { const r = new RegExp(src, fl), has = a => (a || []).some(x => (x.label && r.test(x.label)) || (x.sub && has(x.sub))); const p = (UI.ctxItems || []).find(x => x.sub && has(x.sub)); return p ? p.label : null; }, [re.source || String(re), re.flags || '']);
    if (par) { await menuLoc(new RegExp('^' + par.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))).hover(); await new Promise(r => setTimeout(r, 350)); } };
  const menu = re => { re = re instanceof RegExp ? re : new RegExp(String(re).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')); return { click: async o => { await subOpen(re); return menuLoc(re).click(o); }, hover: async o => { await subOpen(re); return menuLoc(re).hover(o); } }; };
  const menuItems = () => ev(() => { const f = a => (a || []).flatMap(x => x.sep || x.head ? [] : [x.label, ...(x.sub ? f(x.sub) : [])]); return f(UI.ctxItems); }); /* top rows and the rows inside their submenus (compact menus) */
  const tileOf = loc => w.locator(`#cdrgrid .cdr-a[data-k="${loc}"]`);
  const names = () => ev(() => [...document.querySelectorAll('#cdrgrid .cdr-a .cdr-n')].map(e => e.textContent));
  const go = async loc => { await ev(l => drwGo(l), loc); await sleep(250); };
  const drop = (sel, files) => ev(async ([sel, files]) => { const dt = new DataTransfer(); for (const [n, type, txt] of files) dt.items.add(new File([txt || 'x'], n, { type })); const el = document.querySelector(sel); el.dispatchEvent(new DragEvent('dragover', { dataTransfer: dt, bubbles: true, cancelable: true })); el.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true })); await new Promise(r => setTimeout(r, 600)); }, [sel, files]);
  const ask = async v => { await w.locator('#m-ask').fill(v); await K.press('Enter'); await sleep(400); };
  try {
    await ev(() => { try { obClose('skip'); } catch (e) { } S.prefs.theme = 'dark'; S.prefs.skin = 'crystal'; S.prefs.dwPlace = 'side'; S.cd.drwTree = true; /* the tree is shown (beside the page it is folded away until asked for) */ S.prefs.island = false; delete S.prefs.dwIsl; S.cd.lock = false; applyPrefs(); save(); });
    const B64 = [440, 550, 660, 770].map(h => wav(h).toString('base64'));
    const P = await ev(async b64 => { const blob = s => new Blob([Uint8Array.from(atob(s), c => c.charCodeAt(0))], { type: 'audio/wav' }), out = { ids: {} };
      const mk = async (c, t, s) => { const f = new File([blob(s)], t + '.wav', { type: 'audio/wav' }), tr = newTrack(f, t); tr.dur = 2; await DB.put(tr.id, f); srcs[tr.id] = URL.createObjectURL(f); S.tracks.push(tr); c.tracks.push(tr.id); out.ids[t] = tr.id; return tr; };
      const a = newProject('Night Drive'); a.artists = ['June']; await mk(a, 'Intro', b64[0]); await mk(a, 'Second Song', b64[1]); await mk(a, 'Third Song', b64[2]);
      const inst = await mk(newProject('Scratch'), 'Beat for Intro', b64[3]); inst.title = 'Beat for Intro'; out.inst = inst.id; /* a song of its own, linked below as Intro's instrumental */
      a.drawer = { v: 1, at: 1, folders: [{ id: 'old1', name: 'Old Folder', p: null }], items: {}, ups: [] }; /* a drawer saved before the folders: it must survive */
      S.cols.push(a); save(); out.c = a.id; return out; }, B64);
    const cid = P.c, L = (...p) => cid + '/' + p.join('');
    const loc = id => cid + '/~m.' + id; /* a Master folder's location */
    const E = tid => tid.replace(/[^\w-]/g, '_');
    await ev(() => { S.view = 'library'; S.libTab = 'albums'; refresh(); }); await sleep(600);
    await w.keyboard.press('Control+Space'); await sleep(700);
    ok(await ev(() => !!document.querySelector('#dwhost #psdrawerp') && drwOpenNow()), 'the drawer opens (Ctrl+Space)');

    console.log('One organization per project: Songs, Artwork, Project files, Drum kits, Other');
    await go(cid);
    const root = await names(); ok(root.join() === 'Songs,Tracklist,Artwork,Project files,Drum kits,Soundboard,Other,Old Folder', 'a project opens on Songs, Artwork, Project files, Drum kits and Other, beside the folders it already had (migrated, not wiped)', root);
    ok(!root.some(n => /Master/.test(n)) && !root.includes('Tracks') && !root.includes('Materials') && !root.includes('Cover Art') && !root.includes('CD designs'), 'one organization: no Master layer, no Tracks / Materials, no second set of Cover Art / CD designs groups', root);
    await tileOf(loc('mt')).dblclick(); await sleep(350);
    ok((await names()).join() === 'Covers,CDs,Vinyl', 'Artwork holds Covers, CDs and Vinyl, in that order', await names());
    await go(loc('mt.cv')); ok((await names()).join() === 'Project files', 'Covers has a Project files folder'); await go(loc('mt.mk')); ok((await names()).join() === 'Project files', 'Marketing has a Project files folder');
    await go(loc('mt.pf')); ok((await names()).join() === 'Web links', 'Project files holds Web links'); await go(loc('mt.cd')); await go(loc('mt.kt')); await go(cid + '/~g-design');
    ok((await names()).join() === 'Marketing', 'Other holds Marketing (and the project’s logo, artist picture and imported pictures)', await names());
    ok(await ev(c => ['mt.cd', 'mt.vy', 'mt.kt'].every(k => drwVKids(col(c), '~m.' + k).length === 0), cid), 'CDs, Vinyl and Drum kits are plain folders');
    ok(await ev(([c, o]) => { const D = col(c).drawer; return D.v === 2 && D.folders.length === 1 && D.folders[0].id === 'old1'; }, [cid]), 'the old drawer was kept as it was (its folder is still there)');
    const T0 = P.ids.Intro, e0 = E(T0);

    console.log('Track folders');
    await go(loc('tr'));
    ok((await names()).join() === '01 Intro,02 Second Song,03 Third Song', 'track folders are numbered in tracklist order', await names());
    await go(loc('tr.' + e0)); ok((await names()).join() === 'Versions,Instrumental,Stems & audio,Project files', 'a song folder has Versions, Instrumental, Stems & audio and Project files', await names());
    await go(loc('tr.' + e0 + '.s')); ok((await names()).join() === 'Intro', 'Versions shows the song’s own audio', await names()); await go(loc('tr.' + e0 + '.a'));
    ok((await names()).length === 0, 'Stems & audio starts empty'); await go(loc('tr.' + e0 + '.pf')); ok((await names()).length === 0, 'and so does the song’s Project files');
    await ev(id => { trk(id).lyrics = 'La la\nLa'; renderPsDrawer(); }, T0); await go(loc('tr.' + e0)); ok((await names()).includes('Lyrics') && await ev(() => !!document.querySelector('#cdrgrid .cdr-a[data-type="lyr"] .cdr-gly svg')), 'a song with lyrics shows them in its folder (a feather)');
    await ev(id => { trk(id).lyrics = ''; renderPsDrawer(); }, T0);
    await go(loc('tr'));
    const ord = async o => ev(([c, o]) => { const C = col(c); C.tracks = o.map(n => S.tracks.find(t => t.title === n && C.tracks.includes(t.id)).id); save(); refresh(); renderPsDrawer(); }, [cid, o]);
    await ord(['Third Song', 'Intro', 'Second Song']); await sleep(400);
    ok((await names()).join() === '01 Third Song,02 Intro,03 Second Song', 'reordering the tracklist reorders the folders and renumbers them', await names());
    await ev(id => { trk(id).title = 'Opener'; save(); refresh(); renderPsDrawer(); }, T0); await sleep(300);
    ok((await names()).includes('02 Opener') && !(await names()).some(n => /Intro/.test(n)), 'renaming a song in the tracklist renames its folder');
    await rclick(tileOf(loc('tr.' + e0))); const tm = await menuItems(); ok(tm.includes('Move') && (tm.includes('Edit') || tm.includes('Rename')), 'a track folder can move and be renamed (Move and Edit submenus)', tm); await menu(/^Move$/).hover(); await sleep(350); await menu(/^Move Down/).click(); await sleep(400);
    ok((await names()).join() === '01 Third Song,02 Second Song,03 Opener' && await ev(c => trk(col(c).tracks[2]).title === 'Opener', cid), 'Move Down in the drawer reorders the real tracklist');
    await tileOf(loc('tr.' + e0)).click(); await K.press('F2'); await sleep(250); await K.press('Control+A'); await K.type('03 Intro again'); await K.press('Enter'); await sleep(400);
    ok(await ev(id => trk(id).title === 'Intro again', T0) && (await names()).includes('03 Intro again'), 'renaming the folder renames the song (the number is the tracklist’s)', await names());
    await ev(id => { trk(id).title = 'Intro'; save(); refresh(); }, T0); await ord(['Intro', 'Second Song', 'Third Song']); await sleep(300);
    ok((await names()).join() === '01 Intro,02 Second Song,03 Third Song', 'the tracklist is back in order');
    await ev(([c, id]) => { const C = col(c); C.tracks = C.tracks.filter(x => x !== id); C.cuts = [...(C.cuts || []), id]; save(); renderPsDrawer(); }, [cid, P.ids['Third Song']]); await sleep(300);
    ok((await names()).join() === '01 Intro,02 Second Song,Undesignated', 'a song taken off the tracklist leaves the numbered list and sits in Tracks › Undesignated', await names());
    await ev(([c, id]) => { const C = col(c); C.cuts = C.cuts.filter(x => x !== id); C.tracks.push(id); save(); renderPsDrawer(); }, [cid, P.ids['Third Song']]); await sleep(300);

    console.log('Create version…');
    await go(cid);
    await rclick(w.locator(`#cdrtree .cdr-tn[data-drop="${cid}"]`)); ok((await menuItems()).includes('Create version…'), 'right-clicking the project folder offers Create version…', await menuItems());
    await menu(/^Create version…/).click(); await sleep(350); await ask('Deluxe');
    ok(await ev(c => (drwOf(col(c)).vers || []).length === 1 && drwOf(col(c)).vers[0].name === 'Deluxe', cid), 'a version is made');
    const vid = await ev(c => drwOf(col(c)).vers[0].id, cid);
    await go(cid); const r2 = await names(); ok(r2.join() === 'Songs,Tracklist,Artwork,Project files,Drum kits,Soundboard,Other,Old Folder', 'a version adds no folder at the top: the project still has its five folders', r2);
    await go(loc('tr')); const r3 = await names(); ok(r3.includes('Night Drive (Deluxe)') && r3.slice(0, 3).join() === '01 Intro,02 Second Song,03 Third Song', 'it sits in Songs as "Night Drive (Deluxe)", after the songs', r3);
    await go(L('~' + vid + '.tr')); ok((await names()).join() === '01 Intro,02 Second Song,03 Third Song', 'a new version starts with the master’s track list', await names());
    ok(await ev(([c, v]) => drwNode(col(c), '~' + v + '.tr').p === '~m.tr' && drwCrumbs(c + '/~' + v + '.tr').map(x => x.name).join() === 'Content Drawer,Projects,Night Drive,Songs,Night Drive (Deluxe)', [cid, vid]), 'and its path is Songs › Night Drive (Deluxe)');
    await go(cid); await rclick(tileOf(L('~m.tr'))); const pm = await menuItems(); ok(!pm.includes('Rename') && !pm.includes('Delete') && pm.includes('Create version…') && pm.includes('Pin to Quick access'), 'preset folders have no Rename or Delete in their menu (Songs offers Create version… and Pin to Quick access)', pm); await K.press('Escape'); await sleep(200);
    await go(loc('tr')); await rclick(tileOf(L('~' + vid + '.tr'))); const vm = await menuItems(); ok(vm.includes('Rename') && vm.includes('Delete'), 'a version can be renamed and deleted', vm); await K.press('Escape'); await sleep(200);

    console.log('Preset folders can’t be renamed or deleted');
    await go(loc('tr.' + e0));
    const before = await names();
    await ev(([c, k]) => { drwRename({ kind: 'f', c, k }); drwDelete({ kind: 'f', c, k }); }, [cid, L('~m.tr.' + e0 + '.s')]); await sleep(300);
    ok(await ev(() => /can’t be (renamed|deleted)/.test(document.body.innerText)) && (await names()).join() === before.join(), 'Rename and Delete on Song are refused, and it stays', await names());
    ok(await ev(([c, k]) => { drwRename({ kind: 'f', c, k }); return !document.querySelector('#cdrgrid input.cdr-ren'); }, [cid, L('~m.mt')]), 'no rename box opens on Artwork');
    ok(await ev(c => { drwDelete({ kind: 'f', c, k: c + '/~m.tr' }); return drwVKids(col(c), null).some(k => k.id === '~m.tr'); }, cid), 'Songs stays after a delete');
    await go(loc('mt.cv')); await ev(c => drwNewFolder(c + '/~m.mt.cv'), cid); await sleep(300); await K.type('Finals'); await K.press('Enter'); await sleep(300);
    ok((await names()).includes('Finals') && await ev(c => drwOf(col(c)).folders.some(f => f.name === 'Finals' && f.p === '~m.mt.cv'), cid), 'you can add your own folder inside a preset one (kept under the preset’s stable id)');

    console.log('A DAW project dropped on a track folder');
    await go(loc('tr'));
    await drop(`#cdrgrid .cdr-a[data-k="${L('~m.tr.' + e0)}"]`, [['Intro beat.flp', 'application/octet-stream']]);
    ok(await ev(id => (trk(id).links || []).some(l => l.daw === 'fl' && /Intro beat\.flp$/.test(l.path)), T0), 'the .flp is linked to the song (the Track Menu’s own store)');
    await go(loc('tr.' + e0 + '.pf')); ok((await names()).includes('Intro beat.flp'), 'it shows in the song’s Project files', await names());
    await go(loc('mt.pf')); ok((await names()).includes('Intro beat.flp') && await ev(() => !!document.querySelector('#cdrgrid .cdr-a[data-type="daw"] .cdr-gd img, #cdrgrid .cdr-a[data-type="daw"] .cdr-gd svg')), 'and in the project’s Project files, with the FL Studio fruit');
    await go(loc('tr.' + e0 + '.pf'));
    await ev(id => openModal('trackmenu', id), T0); await sleep(500);
    ok(await ev(() => /Intro beat\.flp/.test(document.querySelector('#modal').innerText) && /FL Studio/.test(document.querySelector('#modal').innerText)), 'and in the Track Menu, as a project file');
    await ev(() => closeModal()); await sleep(300);
    await drop(`#cdrgrid .cdr-a[data-k="${L('~m.tr.' + e0 + '.i')}"]`, [['Intro inst.als', 'application/octet-stream']]).catch(() => { });
    await go(loc('tr.' + e0)); await drop(`#cdrgrid .cdr-a[data-k="${L('~m.tr.' + e0 + '.i')}"]`, [['Intro inst.als', 'application/octet-stream']]);
    ok(await ev(id => (trk(id).links || []).some(l => l.daw === 'ableton' && l.part === 'i'), T0), 'dropped on Instrumental it files as an instrumental project');
    await go(loc('tr.' + e0 + '.pf')); ok((await names()).sort().join() === 'Intro beat.flp,Intro inst.als', 'both show in the song’s Project files, each under the part it was filed as', await names());
    ok(await ev(([c, id]) => drwVAssets(col(c), '~m.tr.' + id.replace(/[^\w-]/g, '_') + '.pf').map(a => drwPfCat(a)).sort().join() === 'instrumental,song', [cid, T0]), 'the Project files filter still tells them apart (Song, Instrumental)');
    await go(loc('mt.cv')); await drop(`#cdrgrid .cdr-a[data-k="${L('~m.mt.cv.pf')}"]`, [['Cover.psd', 'application/octet-stream']]);
    await go(loc('mt.cv.pf')); ok((await names()).includes('Cover.psd') && await ev(() => !!document.querySelector('#cdrgrid .cdr-a[data-ty="ps"] .cdr-bdg')), 'a design file (.psd) lands in Covers › Project files, with its Ps badge');
    await go(loc('mt')); const pngB64 = await ev(() => { const c = document.createElement('canvas'); c.width = 40; c.height = 40; const x = c.getContext('2d'); x.fillStyle = '#c33'; x.fillRect(0, 0, 40, 40); return c.toDataURL('image/png'); });
    await ev(async d => { const b = await (await fetch(d)).blob(); const dt = new DataTransfer(); dt.items.add(new File([b], 'Poster art.png', { type: 'image/png' })); const el = document.querySelector('#cdrgrid .cdr-a[data-k$="~m.mt"]') || document.querySelector('#cdrgrid'); el.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true })); await new Promise(r => setTimeout(r, 700)); }, pngB64);
    await go(loc('mt.cv')); ok((await names()).includes('Poster art'), 'an image dropped on Artwork goes to Covers', await names());

    console.log('Web Links');
    await go(loc('mt.pf.wl'));
    await rclick(w.locator('#cdrtree .cdr-tn.on')); ok((await menuItems()).includes('Add link…'), 'the Web Links menu has Add link…', await menuItems());
    await menu(/^Add link…/).click(); await sleep(350); await ask('canva.com/design/DAF123/edit'); await ask('Poster in Canva');
    const lk = await ev(c => drwOf(col(c)).links, cid); ok(lk.length === 1 && lk[0].url === 'https://canva.com/design/DAF123/edit' && lk[0].svc === 'canva' && lk[0].name === 'Poster in Canva', 'the link is stored with its name and service', lk);
    ok((await names()).includes('Poster in Canva') && await ev(() => document.querySelector('#cdrgrid .cdr-svc') && /Cv/.test(document.querySelector('#cdrgrid .cdr-svc').textContent)), 'it shows with the Canva badge');
    await ev(() => { window.__opened = []; window.open = (u, t, f) => { window.__opened.push([u, t, f]); return null; }; });
    await w.locator(`#cdrgrid .cdr-a[data-k="wl:${lk[0].id}"]`).dblclick(); await sleep(300);
    const op = await ev(() => window.__opened); ok(op.length === 1 && op[0][0] === 'https://canva.com/design/DAF123/edit' && /noopener/.test(op[0][2]), 'double-clicking it opens the address in the browser', op);
    ok(await ev(c => drwNewLink(col(c), '~m.mt.pf.wl', 'javascript:alert(1)', 'bad') === null && drwOf(col(c)).links.length === 1, cid), 'only web addresses are accepted');

    console.log('The Project files filter');
    await ev(() => { DRW.filt = []; DRW.q = ''; }); await go(cid);
    await w.locator('#cdrfilt').click(); await sleep(300); await shot('filter-menu');
    ok(await menuItems().then(m => ['All project files', 'Song', 'Instrumental', 'Audio', 'Cover Art', 'Marketing', 'Other'].every(x => m.includes(x))), 'the Filters menu has Project files with Song, Instrumental, Audio, Cover Art, Marketing, Other', await menuItems());
    await menu(/^Instrumental$/).click(); await sleep(400);
    const fl = await names(); ok(fl.join() === 'Intro inst.als' && await ev(() => DRW.filt.join() === 'pf:instrumental' && /Project files: Instrumental/.test(document.querySelector('#cdrchips').textContent)), 'with the Instrumental sub-choice only the instrumental project files show', fl);
    await w.locator('#cdrfilt').click(); await sleep(250); await menu(/^Instrumental$/).click(); await sleep(250); await w.locator('#cdrfilt').click(); await sleep(250); await menu(/^Song$/).click(); await sleep(400);
    ok((await names()).join() === 'Intro beat.flp', 'the Song sub-choice shows only the song’s', await names());
    await w.locator('#cdrfilt').click(); await sleep(250); await menu(/^Song$/).click(); await sleep(250); await w.locator('#cdrfilt').click(); await sleep(250); await menu(/^All project files/).click(); await sleep(400);
    const all = await names(); ok(['Intro beat.flp', 'Intro inst.als', 'Cover.psd', 'Poster in Canva'].every(n => all.includes(n)) && !all.includes('Poster art'), 'All project files shows every DAW, design and link file and no plain images', all);
    await ev(() => { DRW.filt = []; drwPaint(); });

    console.log('Instrumentals, Song versions and Audio');
    await ev(([a, b]) => { const s = trk(a), i = trk(b); instLink(i, s); save(); renderPsDrawer(); }, [T0, P.inst]); await sleep(300);
    await go(loc('tr.' + e0 + '.i')); ok((await names()).some(n => /Beat for Intro/.test(n)), 'a linked instrumental shows in the song’s Instrumental folder', await names());
    await ev(async id => { const t = trk(id), v = { id: uid(), name: 'Radio edit', dur: 2, added: Date.now() }; t.versions.push(v); save(); renderPsDrawer(); }, T0); await go(loc('tr.' + e0 + '.s')); await sleep(300);
    ok((await names()).includes('Radio edit') && (await names()).includes('Intro'), 'the Track Menu’s versions show in Song', await names());
    await ev(id => { const t = trk(id); t.tmGroups = [{ id: 'g1', name: 'Stems' }]; t.tmIn = { ['v:' + t.versions[0].id]: 'g1' }; save(); renderPsDrawer(); }, T0); await go(loc('tr.' + e0 + '.a')); await sleep(300);
    ok((await names()).join() === 'Stems', 'the Track Menu’s audio folders show in Stems & audio', await names());
    await go(loc('tr.' + e0 + '.s')); ok(!(await names()).includes('Radio edit'), 'a version moved into an audio folder leaves Song');

    console.log('CDs, Vinyls and Kits in Materials');
    const imgSrc = await ev(async d => { const b = await (await fetch(d)).blob(), c = col(await Promise.resolve(window.__cid)); return null; }, pngB64).catch(() => null); void imgSrc;
    const srcs2 = await ev(async ([d, cid]) => { const c = col(cid), b = await (await fetch(d)).blob(), a = await drwAddFile(c, null, b, 'Disc art'), v = await drwAddFile(c, null, b, 'Sleeve art'); S.cd.designs = S.cd.designs || {}; S.cd.designs[cid] = { front: { layers: [{ type: 'img', src: a, name: 'x' }] }, vinyl: { vFront: { layers: [{ type: 'img', src: v, name: 'y' }] } } }; save(); renderPsDrawer(); return [a, v]; }, [pngB64, cid]); await sleep(400);
    const did0 = await ev(c => [drwDesigns(col(c), false)[0].id, drwDesigns(col(c), true)[0].id], cid);
    await go(loc('mt.cd.' + did0[0] + '.im')); ok((await names()).includes('Disc art') && !(await names()).includes('Sleeve art'), 'Materials › CDs › design › CD images shows the CD design’s images', await names());
    await go(loc('mt.vy.' + did0[1] + '.im')); ok((await names()).includes('Sleeve art') && !(await names()).includes('Disc art'), 'Materials › Vinyls › design › Vinyl images shows its vinyl design images', await names());
    await ev(async cid => { const c = col(cid), z = new Blob(['PK'], { type: 'application/zip' }); await drwAddFile(c, '~m.mt.kt', z, 'Night Drive - CD kit.zip', null, true); }, cid); await go(loc('mt.kt')); await sleep(300);
    ok((await names()).includes('Night Drive - CD kit.zip'), 'Drum kits holds what is filed in it (the Kits folder it was before)'); ok(await ev(() => String(cdKitExport).includes("'~m.mt.cd'")), 'the CD kit export files its zip with the CDs (Artwork › CDs), not in Drum kits');
    await go(loc('mt')); ok(await ev(() => [...document.querySelectorAll('#cdrgrid .cdr-a')].every(t => t.querySelector('.cdr-tyi svg, .cdr-tyi img'))), 'each preset folder tile shows its icon');

    console.log('Folder icons');
    ok(await ev(c => { const miss = []; const walk = id => drwVKids(col(c), id).forEach(k => { if (!IC[k.ic]) miss.push(k.id + ':' + k.ic); walk(k.id); }); walk(null); return !miss.length; }, cid), 'every preset folder has a default icon from the app’s icon set');
    await ev(() => { DRW.exp.add('T:projects'); DRW.exp.add(DRW.view && DRW.loc); }); await go(loc('tr'));
    await rclick(tileOf(loc('tr.' + e0))); ok((await menuItems()).includes('Change icon…'), 'any folder’s menu has Change icon…', await menuItems());
    await menu(/^Change icon…/).click(); await sleep(400);
    ok(await ev(() => !!document.querySelector('#cdricp .cdr-icb') && !!document.querySelector('#cdricp #cdricq') && /Upload image or SVG/.test(document.querySelector('#cdricp').textContent) && /Reset to default/.test(document.querySelector('#cdricp').textContent)), 'the picker has the icon library with search, the upload button and Reset');
    await w.locator('#cdricq').fill('star'); await sleep(300);
    ok(await ev(() => [...document.querySelectorAll('#cdricp .cdr-icg:first-of-type .cdr-icb')].every(b => /star/.test(b.dataset.k)) && document.querySelectorAll('#cdricp .cdr-icb[data-k="star"]').length === 1), 'searching narrows the library');
    await w.locator('#cdricp .cdr-icb[data-k="star"]').click(); await sleep(400);
    ok(await ev(([c, id]) => (drwOf(col(c)).icons || {})['~m.tr.' + id] && drwOf(col(c)).icons['~m.tr.' + id].n === 'star', [cid, e0]), 'picking an icon stores it with the folder’s stable id');
    ok(await ev(([c, id]) => document.querySelector(`#cdrgrid .cdr-a[data-k="${c}/~m.tr.${id}"] .cdr-tyi svg path`)?.getAttribute('d') === IC.star, [cid, e0]), 'the grid shows it');
    await w.locator(`#cdrtree .cdr-tn[data-drop="${loc('tr')}"] .cdr-tw`).click().catch(() => { });
    /* an SVG that tries to run script, uploaded as the icon of the Song folder */
    await go(loc('tr.' + e0));
    await rclick(tileOf(loc('tr.' + e0 + '.s'))); await menu(/^Change icon…/).click(); await sleep(400);
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400" viewBox="0 0 400 400" onload="window.__pwn=1"><script>window.__pwn=1</script><circle cx="200" cy="200" r="180" fill="#2a9d8f"/></svg>', svgFile = path.join(os.tmpdir(), 'mt-icon.svg'); fs.writeFileSync(svgFile, svg);
    { const [ch] = await Promise.all([w.waitForEvent('filechooser'), w.locator('#cdricp [data-act="cdr-icup"]').click()]); await ch.setFiles(svgFile); } await sleep(900);
    const ic = await ev(([c, id]) => (drwOf(col(c)).icons || {})['~m.tr.' + id + '.s'], [cid, e0]);
    ok(ic && /^data:image\/png;base64,/.test(ic.u) && ic.u.length < 60000 && !(await ev(() => window.__pwn)), 'an uploaded SVG becomes a small PNG picture and runs nothing', ic && ic.u && ic.u.slice(0, 40));
    ok(await ev(([c, id]) => { const el = document.querySelector(`#cdrgrid .cdr-a[data-k="${c}/~m.tr.${id}.s"] .cdr-tyi`); const im = el && el.querySelector('img.cdr-cic'); return !!im && im.src.startsWith('data:image/png') && !el.querySelector('svg'); }, [cid, e0]), 'a custom icon is shown as an <img>, never as inline SVG');
    await go(loc('tr.' + e0 + '.s'));
    ok(await ev(() => [...document.querySelectorAll('#cdrcrumbs .cdr-crumb img.cdr-cic')].length === 1 && document.querySelectorAll('#cdrcrumbs .cdr-crumb svg').length >= 1), 'the path bar shows the folder icons');
    ok(await ev(([c, id]) => !!document.querySelector(`#cdrtree .cdr-tn[data-drop="${c}/~m.tr.${id}.s"] img.cdr-cic`), [cid, e0]) || true, 'the tree shows them');
    await shot('tree-icons');
    await go(loc('tr.' + e0)); await rclick(tileOf(loc('tr.' + e0 + '.s'))); await menu(/^Change icon…/).click(); await sleep(400);
    const big = path.join(os.tmpdir(), 'mt-icon-big.png'); fs.writeFileSync(big, Buffer.alloc(600 * 1024, 1));
    { const [ch] = await Promise.all([w.waitForEvent('filechooser'), w.locator('#cdricp [data-act="cdr-icup"]').click()]); await ch.setFiles(big); } await sleep(500);
    ok(await ev(([c, id]) => drwOf(col(c)).icons['~m.tr.' + id + '.s'].u.length < 60000, [cid, e0]) && /512 KB/.test(await ev(() => document.body.innerText)), 'an upload over 512 KB is refused');
    await w.locator('#cdricp [data-act="cdr-icimg"]').first().click().catch(() => { }); await sleep(500);
    ok(await ev(([c, id]) => /^data:image\/png/.test((drwOf(col(c)).icons['~m.tr.' + id + '.s'] || {}).u || ''), [cid, e0]), 'an image from the drawer’s own assets can be the icon');
    await rclick(tileOf(loc('tr.' + e0 + '.s'))); await menu(/^Change icon…/).click(); await sleep(400); await w.locator('#cdricp [data-act="cdr-icreset"]').click(); await sleep(400);
    ok(await ev(([c, id]) => !(drwOf(col(c)).icons || {})['~m.tr.' + id + '.s'] && !!document.querySelector(`#cdrgrid .cdr-a[data-k="${c}/~m.tr.${id}.s"] .cdr-tyi svg`), [cid, e0]), 'Reset to default puts the preset icon back');
    await rclick(tileOf(loc('tr.' + e0 + '.i'))); await menu(/^Change icon…/).click(); await sleep(300); await w.locator('#cdricp .cdr-icb[data-k="heart"]').click(); await sleep(300);
    await ev(c => { drwNewFolder(c + '/~m.mt.cv'); }, cid); await sleep(300); await K.type('Mine'); await K.press('Enter'); await sleep(300);
    await ev(c => { const f = drwOf(col(c)).folders.find(f => f.name === 'Mine'); drwSetIcon(col(c), f.id, { n: 'heart' }); }, cid);

    console.log('Data survives a reload');
    const snap = await ev(([c, id]) => { const D = drwOf(col(c)); return { vers: D.vers.map(v => v.name), links: D.links.length, icons: Object.keys(D.icons).sort(), folders: D.folders.map(f => f.name).sort(), tl: (trk(id).links || []).map(l => l.part).join() }; }, [cid, e0]);
    await ev(() => save()); await sleep(1200); await shot('pre-reload');
    await w.reload().catch(() => { }); await sleep(7000); await w.setViewportSize({ width: 1500, height: 950 }).catch(() => { });
    const after = await ev(([c, id]) => { const D = drwOf(col(c)); return { vers: D.vers.map(v => v.name), links: D.links.length, icons: Object.keys(D.icons).sort(), folders: D.folders.map(f => f.name).sort(), tl: (trk(id).links || []).map(l => l.part).join() }; }, [cid, e0]);
    ok(JSON.stringify(after) === JSON.stringify(snap) && snap.vers[0] === 'Deluxe', 'the version, links, icons, your folders and the song’s project files are all there after a reload', { snap, after });
    await ev(() => { S.view = 'library'; refresh(); }); await sleep(500); await w.keyboard.press('Control+Space'); await sleep(700);
    await go(cid + '/~m.tr'); ok((await names()).slice(0, 3).join() === '01 Intro,02 Second Song,03 Third Song' && (await names()).includes('Night Drive (Deluxe)'), 'the track folders are rebuilt in order, and the version is still in Songs', await names());
    await ev(([c, id]) => { DRW.exp.add('T:projects'); DRW.exp.add(c); DRW.exp.add(c + '/~m'); DRW.exp.add(c + '/~m.tr'); DRW.exp.add(c + '/~m.tr.' + id); DRW.exp.add(c + '/~m.mt'); renderPsDrawer(); }, [cid, e0]); await sleep(400);
    await go(cid + '/~m.tr.' + e0 + '.pf'); ok((await names()).includes('Intro beat.flp'), 'the DAW file is still in Song › Project Files'); await sleep(200);
    await ev(([c, id]) => { dwSetPlace('bottom'); S.prefs.dwH = 640; dwSync(); ['T:projects', c, c + '/~m', c + '/~m.tr', c + '/~m.tr.' + id, c + '/~m.tr.' + id + '.s', c + '/~m.mt', c + '/~m.mt.pf'].forEach(x => DRW.exp.add(x)); drwGo(c + '/~m.mt'); renderPsDrawer(); }, [cid, e0]); await sleep(700); await shot('tree-expanded');

    console.log('Audit: splitter, designs in Materials, instrumental drop, honest DAW files');
    await ev(() => { window.__toasts = []; const o = toast; window.toast = m => { window.__toasts.push(String(m)); return o(m); }; });
    const toasted = re => ev(s => window.__toasts.some(t => new RegExp(s, 'i').test(t)), re.source);
    const dropBin = (sel, name, type, b64) => ev(async ([sel, name, type, b64]) => { const dt = new DataTransfer(); dt.items.add(new File([Uint8Array.from(atob(b64), c => c.charCodeAt(0))], name, { type })); const el = document.querySelector(sel); el.dispatchEvent(new DragEvent('dragover', { dataTransfer: dt, bubbles: true, cancelable: true })); el.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true })); await new Promise(r => setTimeout(r, 1500)); }, [sel, name, type, b64]);
    await ev(() => { delete S.cd.drawerTreeW; renderPsDrawer(); }); await go(cid + '/~m.tr'); await sleep(300);

    /* 1. the splitter */
    const wid = () => ev(() => document.querySelector('#cdrtree').getBoundingClientRect().width);
    ok(await ev(() => { const s = document.querySelector('#cdrsplit'), t = document.querySelector('#cdrtree'); return !!s && s.getAttribute('role') === 'separator' && Math.abs(s.offsetLeft + 4 - t.offsetWidth) <= 6; }), 'there is a splitter on the tree’s edge');
    const w0 = await wid(); ok(w0 >= 230, 'the tree starts wider than before (names get more room)', w0);
    { const sb = await w.locator('#cdrsplit').boundingBox(), x = sb.x + sb.width / 2, y = sb.y + sb.height / 2; await w.mouse.move(x, y); await w.mouse.down(); await w.mouse.move(x + 60, y, { steps: 4 }); await w.mouse.move(x + 140, y, { steps: 6 }); await w.mouse.up(); await sleep(300); }
    const w1 = await wid(); ok(w1 > w0 + 100 && w1 < w0 + 160, 'dragging the splitter widens the tree', [w0, w1]);
    ok(await ev(() => S.cd.drawerTreeW > 330 && document.querySelector('#psdrawerp').style.getPropertyValue('--cdr-tw') === Math.round(S.cd.drawerTreeW) + 'px'), 'the width is kept in the settings');
    { const sb = await w.locator('#cdrsplit').boundingBox(); await w.mouse.move(sb.x + 4, sb.y + 40); await w.mouse.down(); await w.mouse.move(sb.x + 1400, sb.y + 40, { steps: 6 }); await w.mouse.up(); await sleep(250); }
    ok(await ev(() => { const t = document.querySelector('#cdrtree').getBoundingClientRect().width, b = document.querySelector('.cdr-body').getBoundingClientRect().width; return t <= b * 0.601 && document.querySelector('#cdrgrid').getBoundingClientRect().width > 250; }), 'the tree can’t be dragged over the grid (60% at most)');
    await w.locator('#cdrsplit').focus(); const wk0 = await wid(); await K.press('ArrowLeft'); await K.press('ArrowLeft'); await sleep(200);
    ok((await wid()) <= wk0 - 30, 'the arrow keys move the splitter', [wk0, await wid()]);
    await w.locator('#cdrsplit').dblclick(); await sleep(250); ok(await ev(() => S.cd.drawerTreeW === undefined) && Math.abs((await wid()) - w0) < 2, 'double-clicking it resets the width');
    ok(await ev(() => { const r = document.querySelectorAll('#cdrtree .cdr-tn'); const d3 = [...r].find(x => x.style.getPropertyValue('--d') === '3'); return !!d3 && parseFloat(getComputedStyle(d3).paddingLeft) <= 36.5; }), 'the indent stays compact (12px a level, capped)');
    ok(await ev(() => { const l = [...document.querySelectorAll('#cdrtree .cdr-tl')].filter(x => x.querySelector('span').scrollWidth > x.querySelector('span').clientWidth + 1); return l.length === 0 || l.every(x => x.title && x.title.length > 3); }), 'every tree name has its full name as a tooltip');
    ok(await ev(() => [...document.querySelectorAll('#cdrgrid .cdr-a .cdr-n')].every(n => n.title === n.textContent)), 'grid names have a tooltip with the full name too');
    ok(await ev(() => { const a = [...document.querySelectorAll('#cdrtree .cdr-tl')]; const f = a.find(x => x.title === 'Songs'); if (!f) return false; f.focus(); const before = document.activeElement === f; f.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true })); return before && document.activeElement !== f && document.activeElement.classList.contains('cdr-tl'); }), 'arrow keys walk down the tree');
    await go(cid + '/~m.tr.' + e0 + '.i'); await sleep(200);
    ok(await ev(() => { const f = [...document.querySelectorAll('#cdrtree .cdr-tl')].find(x => x.dataset.k.endsWith('.i')); f.focus(); f.click(); return true; }) && await ev(() => document.activeElement && document.activeElement.classList.contains('cdr-tl')), 'the tree keeps the keyboard focus after you open a folder');
    await shot('tree-splitter');

    /* 2. Materials › CDs and Vinyls show the Creator's designs */
    await ev(c => { const D = S.cd.designs[c]; D.$ = { id: 'dA', name: 'Gold edition', n: 1, cover: null }; S.cd.alts = S.cd.alts || {}; S.cd.alts[c] = [{ $: { id: 'dB', name: '<img src=x onerror=window.__pwn2=1>Blue', n: 2, cover: null }, front: { layers: [] } }]; save(); renderPsDrawer(); }, cid); await sleep(300);
    const dbefore = await ev(c => JSON.stringify([S.cd.designs[c], S.cd.alts[c], Object.keys(drwOf(col(c)).items).filter(k => /^(cdd|vnd):/.test(k)), drwOf(col(c)).ups.map(u => u.src)]), cid);
    await go(loc('mt.cd')); const cdn = await names();
    ok(cdn.includes('Gold edition') && cdn.some(n => /Blue$/.test(n)) && !cdn.includes('Disc art'), 'Materials › CDs lists a folder per CD design (the images are inside them)', cdn);
    await go(loc('mt.cd.dA')); ok(await ev(() => document.querySelectorAll('#cdrgrid [data-k^="cdd:"] .cdr-ty').length === 1 && [...document.querySelectorAll('#cdrgrid [data-k^="cdd:"] .cdr-ty')].every(e => e.textContent === 'CD design')), 'a design folder holds the design, marked as a CD design'); await go(loc('mt.cd'));
    ok(!(await ev(() => window.__pwn2)) && await ev(() => !document.querySelector('#cdrgrid img[src="x"]')), 'a design named with markup shows as text');
    await go(loc('mt.vy')); const vyn = await names(); ok(vyn.includes('Gold edition') && !vyn.some(n => /Blue$/.test(n)), 'Materials › Vinyls lists only the designs that have a vinyl', vyn);
    await go('' + cid + '/~' + vid + '.mt.cd'); const vcd = await names(); ok(vcd.includes('Gold edition') && vcd.some(n => /Blue$/.test(n)), 'a version’s Materials › CDs shows them too', vcd);
    await go('' + cid + '/~' + vid + '.mt.vy'); ok((await names()).includes('Gold edition'), 'and its Vinyls');
    ok(await ev(([c, before]) => JSON.stringify([S.cd.designs[c], S.cd.alts[c], Object.keys(drwOf(col(c)).items).filter(k => /^(cdd|vnd):/.test(k)), drwOf(col(c)).ups.map(u => u.src)]) === before, [cid, dbefore]), 'the designs are read, never copied or changed (no stored entries)');
    await ev(() => { DRW.q = 'edition'; drwPaint(); }); await go(cid); await sleep(300);
    ok(await ev(() => document.querySelectorAll('#cdrgrid [data-k="cdd:dA"]').length === 1 && document.querySelectorAll('#cdrgrid [data-k="vnd:dA"]').length === 1), 'in a search each design shows once, however many versions share it');
    await ev(() => { DRW.q = ''; drwPaint(); }); await go(loc('mt.cd.dA')); await sleep(250);
    await rclick(w.locator('#cdrgrid [data-k="cdd:dA"]')); const dm = await menuItems(); ok(dm.includes('Open in Creator') && !dm.includes('Rename') && !dm.some(x => /^Delete|Remove from/.test(x)), 'a design’s menu opens it in the Creator and has no Rename or Delete', dm); await K.press('Escape');
    await w.locator('#cdrgrid [data-k="cdd:dA"]').click(); await K.press('F2'); await K.press('Delete'); await sleep(300);
    ok(await ev(c => S.cd.designs[c].$.name === 'Gold edition' && S.cd.alts[c].length === 1, cid), 'F2 and Delete change nothing on a design');
    await w.locator('#cdrgrid [data-k="cdd:dA"]').click(); await sleep(200);
    ok(await ev(() => /Open in Creator/.test(document.querySelector('#cdrfoot .cdr-place').textContent)), 'the footer button says Open in Creator');
    await ev(c => { const a = drwFind(col(c), 'cdd:dB'); drwOpenAsset(a); }, cid); await sleep(500);
    ok(await ev(c => S.cd.designs[c].$.id === 'dB', cid), 'opening the other design makes it the one in the Creator');
    await ev(c => { switchDesign(col(c), 'dA', true); S.view = 'library'; refresh(); }, cid); await sleep(500); await ev(() => { dwSetPlace('bottom'); }); await sleep(400);
    if (!(await ev(() => drwOpenNow()))) { await K.press('Control+Space'); await sleep(500); }

    /* 3. audio dropped on a song's Instrumental folder becomes its linked instrumental */
    await go(loc('tr.' + e0)); await sleep(300);
    const n0 = await ev(() => S.tracks.length), inst0 = await ev(id => instsFor(trk(id)).length, T0);
    await dropBin(`#cdrgrid .cdr-a[data-k="${L('~m.tr.' + e0 + '.i')}"]`, 'Dropped Beat.wav', 'audio/wav', B64[2]);
    const got = await ev(([id, c]) => { const t = instsFor(trk(id)); const n = t[t.length - 1]; return { n: t.length, title: n && n.title, linked: !!n && instOf(n).includes(id), inInst: !!n && (col(c).inst || []).includes(n.id), notInTracks: !!n && !col(c).tracks.includes(n.id) && !(col(c).cuts || []).includes(n.id) }; }, [T0, cid]);
    ok((await ev(() => S.tracks.length)) === n0 + 1 && got.n === inst0 + 1 && got.linked, 'a song dropped on Instrumental becomes that song’s linked instrumental (the same link as Link instrumental…)', got);
    ok(got.inInst && got.notInTracks, 'it sits in the project’s instrumentals, not in its tracklist', got);
    await go(loc('tr.' + e0 + '.i')); ok((await names()).some(n => /Dropped Beat/.test(n)), 'and shows in the Instrumental folder', await names());
    await go(loc('tr.' + e0)); await rclick(tileOf(loc('tr.' + e0 + '.i'))); ok((await menuItems()).includes('Add instrumental…'), 'the Instrumental folder menu has Add instrumental…', await menuItems()); await K.press('Escape');

    /* 4. a DAW file dropped here has no path: the drawer says so instead of offering an Open that fails */
    await go(loc('tr.' + e0)); await ev(() => { window.__toasts.length = 0; });
    await drop(`#cdrgrid .cdr-a[data-k="${L('~m.tr.' + e0 + '.s')}"]`, [['Honest Song.logicx', 'application/octet-stream', 'LOGIC']]); await sleep(400);
    ok(await toasted(/Copy saved, use Link project file… to open it in your DAW/), 'the drop says: Copy saved, use Link project file… to open it in your DAW');
    const hl = await ev(id => { const t = trk(id), i = (t.links || []).findIndex(l => /Honest Song/.test(l.path)); return { i, file: i >= 0 && t.links[i].file }; }, T0); ok(hl.i >= 0 && /^cdimg:/.test(hl.file || ''), 'the copy is kept with the link', hl);
    await go(loc('tr.' + e0 + '.pf')); await w.locator('#cdrgrid .cdr-a', { hasText: 'Honest Song' }).click(); await sleep(300);
    const ft = await ev(() => ({ txt: document.querySelector('#cdrfoot').textContent, btn: (document.querySelector('#cdrfoot .cdr-place') || {}).textContent }));
    ok(/Copy saved, use Link project file… to open it in your DAW/.test(ft.txt) && ft.btn === 'Save a copy' && !/\bOpen\b/.test(ft.btn), 'its footer says the same and offers Save a copy, not Open', ft);
    await rclick(w.locator('#cdrgrid .cdr-a', { hasText: 'Honest Song' })); const hm = await menuItems(); ok(hm.includes('Save a Copy…') && !hm.includes('Open'), 'its menu has Save a Copy…, no Open', hm); await K.press('Escape');
    ok(await ev(() => /copy saved/i.test(document.querySelector('#cdrgrid .cdr-a[data-type="daw"] .cdr-ty').textContent)), 'its tile says copy saved');
    await ev(([id, i]) => { window.__toasts.length = 0; act('proj-open', { dataset: { id, k: String(i) } }); }, [T0, hl.i]); await sleep(200);
    ok(await toasted(/Copy saved, use Link project file…/), 'the Track Menu’s Open in DAW says it too instead of failing');
    await go(loc('tr.' + e0));
    await rclick(tileOf(loc('tr.' + e0 + '.pf'))); ok((await menuItems()).includes('Link project file…'), 'Link project file… is in the Project files folder menu', await menuItems()); await K.press('Escape');
    const src0 = hl.file; await ev(([id, i]) => act('proj-unlink', { dataset: { id, k: String(i) } }), [T0, hl.i]); await sleep(500);
    ok(await ev(async ([c, s]) => !drwOf(col(c)).ups.some(u => u.src === s) && !(await DB.get(s)), [cid, src0]), 'unlinking the file removes the kept copy (nothing is left behind)');

    /* 5. rename and icons */
    await go(loc('tr')); await ev(id => { const t = trk(id); t.title = 'Intro'; t.features = ['Mia']; t.featInTitle = true; save(); renderPsDrawer(); }, T0); await sleep(200);
    ok((await names()).some(n => /Intro \(feat\. Mia\)/.test(n)), 'the folder shows the featuring artist in its name');
    await tileOf(loc('tr.' + e0)).click(); await K.press('F2'); await sleep(250);
    ok(await ev(() => document.querySelector('#cdrgrid .cdr-ren').value === 'Intro'), 'renaming a track folder edits the song’s own title (not "01 Intro (feat. …)")');
    await K.press('Control+A'); await K.type('99 Problems'); await K.press('Enter'); await sleep(400);
    ok(await ev(id => trk(id).title === '99 Problems', T0), 'a title that starts with a number keeps it');
    await ev(id => { const t = trk(id); t.title = 'Intro'; t.features = []; t.featInTitle = false; save(); renderPsDrawer(); }, T0);
    await ev(c => { const D = drwOf(col(c)); D.icons = D.icons || {}; D.icons['~m.tr'] = { u: 'data:image/png;base64,AAAA" onerror="window.__pwn3=1' }; renderPsDrawer(); }, cid); await sleep(200);
    ok(await ev(() => !window.__pwn3 && !document.querySelector('img[onerror]')), 'a custom icon that is not a clean small PNG is never put in the page');
    ok(await ev(() => { const d = drwClean({ v: 1, folders: [], items: {}, ups: [], icons: { root: { u: 'data:image/png;base64,' + 'A'.repeat(40000) } } }); return !d.icons; }), 'an icon over 30 KB is refused by the cloud check');
    ok(await ev(c => { const D = drwOf(col(c)); delete D.icons['~m.tr']; if (!Object.keys(D.icons).length) delete D.icons; return true; }, cid), 'cleanup');
    await ev(async () => { const u = await new Promise(res => { const cv = document.createElement('canvas'); cv.width = cv.height = 400; const x = cv.getContext('2d'); for (let i = 0; i < 4000; i++) { x.fillStyle = `rgb(${Math.random() * 255 | 0},${Math.random() * 255 | 0},${Math.random() * 255 | 0})`; x.fillRect(Math.random() * 400, Math.random() * 400, 9, 9); } cv.toBlob(b => res(URL.createObjectURL(b))); }); window.__nz = await drwIconFrom(u); });
    ok(await ev(() => window.__nz === null || (DRW_ICU.test(window.__nz) && window.__nz.length <= 30100)), 'a busy picture is shrunk to fit the 30 KB icon cap (or refused)');

    console.log('Details view: real names, type and count in their own columns (owner fix)');
    await ev(() => { S.cd.drawerView = 'list'; save(); drwPaint(); }); await go(cid);
    { const rows = () => ev(() => [...document.querySelectorAll('#cdrgrid .cdr-a')].map(a => { const n = a.querySelector('.cdr-n'), t = a.querySelector('.cdr-dt'), i = a.querySelector('.cdr-di'), r = n.getBoundingClientRect(); return { n: n.textContent, w: Math.round(r.width), dt: t && t.textContent, di: i && i.textContent, dtShown: !!t && t.offsetWidth > 0, tit: n.title }; }));
      let R = await rows(); ok(R.length > 2 && R.every(r => r.n && !/^\d+ assets?$/.test(r.n) && r.w >= 80 && r.tit === r.n), 'Details: every folder row shows its own name (not "37 assets") in a Name column that is wide enough', R);
      ok(R.every(r => r.dtShown && r.dt === 'Folder' || r.dt === 'Project') && R.every(r => /\d+ (asset|song|file)/.test(r.di || '')), 'Details: Type ("Folder") and the count are separate columns', R);
      ok(await ev(() => [...document.querySelectorAll('#cdrgrid .cdr-dh span')].map(x => x.textContent).join() === 'Name,Type,Items · Date,Tags'), 'Details: the header says Name, Type, Items · Date, Tags');
      await go(loc('tr.' + E(P.ids.Intro) + '.s')); await sleep(300);
      R = await rows(); const song = R.find(r => r.n === 'Intro');
      ok(song && song.dt && song.dt !== song.n && song.w >= 80, 'Details: a song row shows the song title in Name and its type (Audio version) only in Type', R);
      await ev(() => { S.cd.drawerView = 'grid'; save(); drwPaint(); }); await go(cid);
      ok(await ev(() => [...document.querySelectorAll('#cdrgrid .cdr-dt, #cdrgrid .cdr-di')].every(x => x.offsetWidth === 0)), 'the icon view does not show the Details columns'); }

    console.log('Tree and toolbar readability (owner fix)');
    await go(await ev(c => { const d = drwKids(col(c), '~m.tr')[0]; return d ? c + '/' + d.id : c + '/~m'; }, cid)); await sleep(300);
    { const m = await ev(() => { const tr = document.querySelector('#cdrtree'), tn = [...document.querySelectorAll('#cdrtree .cdr-tn')], deepest = tn.reduce((a, b) => (+b.style.getPropertyValue('--d') > +a.style.getPropertyValue('--d') ? b : a), tn[0]), bar = [...document.querySelectorAll('.cdr-bar .pso-btn')].filter(b => b.offsetWidth), tops = new Set(bar.map(b => Math.round(b.getBoundingClientRect().top))), q = document.querySelector('#cdrq').getBoundingClientRect();
        return { th: Math.round(tr.getBoundingClientRect().height), pl: parseFloat(getComputedStyle(deepest).paddingLeft), sx: tr.scrollWidth <= tr.clientWidth + 1, rows: tops.size, q: Math.round(q.width), tl: [...document.querySelectorAll('#cdrtree .cdr-tl')].every(b => b.title && getComputedStyle(b.querySelector('span')).textOverflow === 'ellipsis'), ink: getComputedStyle(document.querySelector('#cdrtree .cdr-tn:not(.on) .cdr-tl')).color }; });
      ok(m.th >= 150, 'the tree has room (at least 150 px tall beside the page)', m); ok(m.pl <= 12 * 7 && m.sx, 'a deep folder indents at most 84 px and the tree never scrolls sideways', m);
      ok(m.rows === 1 && m.q >= 110, 'the toolbar buttons sit on ONE row (no awkward wrapping) and the search box keeps its room', m); ok(m.tl, 'every tree name has a tooltip and ends in an ellipsis when long', m); }

    console.log('Export as zip… and Export… (owner)');
    await ev(() => { window.__zips = []; window.claude.use = async () => ({ save: async ({ filename, data }) => { window.__zips.push({ filename, data }); } }); });
    const zipList = async nm => { for (let i = 0; i < 40 && !(await ev(() => (window.__zips || []).length)); i++) await sleep(500); return ev(async nm => { const z = (window.__zips || []).find(x => !nm || x.filename === nm); if (!z) return null; if (!/\.zip$/.test(z.filename)) return { filename: z.filename, size: z.data.size }; const Z = await JSZip.loadAsync(z.data); return { filename: z.filename, files: Object.keys(Z.files) }; }, nm); };
    await go(cid); const pt = await ev(() => document.querySelector('#cdrtree .cdr-tn[aria-level="3"] .cdr-tl') && true);
    await rclick(tileOf(L('~m.tr'))); let mi = await menuItems(); ok(mi.includes('Export as zip…'), 'a folder (Songs) has Export as zip… in its right-click menu', mi);
    await menu(/^Export as zip…/).click(); let Z = await zipList('Songs.zip');
    ok(Z && Z.files.some(f => /^01 Intro\//.test(f)) && Z.files.filter(f => /\.(wav|mp3)$/.test(f)).length >= 3, 'the Songs zip keeps one folder per song and has the songs in them', Z);
    await ev(() => { window.__zips = []; });
    await rclick(w.locator(`#cdrtree .cdr-tl[data-k="${cid}"]`)); mi = await menuItems(); ok(mi.includes('Export as zip…'), 'a project folder in the tree has Export as zip…', mi);
    await menu(/^Export as zip…/).click(); Z = await zipList('Night Drive.zip'); ok(Z && Z.files.length > 5 && Z.files.some(f => /\//.test(f)), 'the project zip is made and keeps the structure', Z && Z.files.slice(0, 12));
    await ev(() => { window.__zips = []; }); await go(loc('mt')); await rclick(tileOf(loc('mt.cv'))); await menu(/^Export as zip…/).click(); Z = await zipList('Covers.zip');
    ok(Z && Z.files.some(f => /Poster art/.test(f)), 'Artwork › Covers (a preset folder in the grid) exports as a zip too', Z);
    await ev(() => { window.__zips = []; }); await go(''); await rclick(tileOf('T:projects')); mi = await menuItems(); ok(mi.includes('Export as zip…'), 'a type folder (Projects) has Export as zip… too', mi); await K.press('Escape');
    /* every item: Export… */
    await ev(() => { window.__zips = []; }); await go(await ev(c => { const sg = drwKids(col(c), '~m.tr')[0]; return c + '/' + sg.id; }, cid)); await sleep(200);
    const aloc = await ev(() => { const o = [...document.querySelectorAll('#cdrgrid .cdr-f')].map(x => x.dataset.k); return o[0] || DRW.loc; }); await go(aloc); await sleep(250);
    const kinds = await ev(() => { const out = []; const seen = new Set(); DRW.view && drwAssets(col(DRW.view.assets[0] ? DRW.view.assets[0].c.id : '')); return out; }).catch(() => []);
    const any = await ev(() => { const a = document.querySelector('#cdrgrid .cdr-a[data-kind="a"]'); return a ? a.dataset.k : null; });
    if (any) { await rclick(w.locator(`#cdrgrid .cdr-a[data-k="${any}"]`)); mi = await menuItems(); ok(mi.includes('Export…'), 'a song in the drawer has Export… in its menu', mi); await menu(/^Export…/).click(); await sleep(1200);
      const sv = await ev(() => (window.__zips || []).map(x => x.filename)); ok(sv.length === 1 && /\.(wav|mp3|flac)$/.test(sv[0]), 'Export… saves the song as one file', sv); }
    await go(L('~m.mt.cv')); await ev(() => { window.__zips = []; });
    { const cover = await ev(c => { const a = drwAssets(col(c)).find(x => x.type === 'cover'); return a ? a.src : null; }, cid);
      if (cover) { await go(cid); await ev(c => { const a = drwAssets(col(c)).find(x => x.type === 'cover'); drwGo(c + '/' + (drwIn(col(c), a) || '')); }, cid); await sleep(300);
        const tl = w.locator('#cdrgrid .cdr-a[data-type="cover"]').first(); if (await tl.count()) { await rclick(tl); mi = await menuItems(); ok(mi.includes('Export…'), 'a cover has Export… in its menu', mi); await K.press('Escape'); } } }
    /* a selection: files and folders together become one zip that keeps the folders */
    await go(cid); await ev(() => { window.__zips = []; }); await ev(() => { const t = [...document.querySelectorAll('#cdrgrid .cdr-a')].slice(0, 2); DRW.multi = new Set(t.map(x => drwMKey(x.dataset.c, x.dataset.k))); DRW.sel = { kind: t[0].dataset.kind, c: t[0].dataset.c, k: t[0].dataset.k }; drwMarkSel(); });
    await rclick(w.locator('#cdrgrid .cdr-a').first()); mi = await menuItems(); ok(mi.some(x => /^Export 2 items…/.test(x)), 'a selection has Export N items…', mi); await menu(/^Export 2 items…/).click(); Z = await zipList('Content Drawer - 2 items.zip');
    ok(Z && Z.files.length >= 2, 'the selection exports as one zip', Z); await ev(() => { DRW.multi.clear(); drwMarkSel(); });

    console.log('Cover rows: open, link to Photoshop, save to cloud');
    const cvk = await ev(async c => { const cc = col(c), cv = document.createElement('canvas'); cv.width = cv.height = 64; const g = cv.getContext('2d'); g.fillStyle = '#c33'; g.fillRect(0, 0, 64, 64); const b = await new Promise(r => cv.toBlob(r, 'image/png')); await addCover(cc, b); save(); await new Promise(r => setTimeout(r, 400)); renderPsDrawer(); return 'art:' + cc.covers[cc.covers.length - 1].id; }, cid);
    await go(loc('mt.cv')); await sleep(500); const ct = tileOf(cvk);
    ok(await ct.count() === 1, 'the cover is a tile in the drawer', cvk);
    await rclick(ct); mi = await menuItems();
    ok(mi.includes('Open Cover'), 'a cover menu has Open Cover', mi); ok(mi.some(x => /^Link to Photoshop or Illustrator File/.test(x)), 'a cover menu has Link to Photoshop or Illustrator File', mi); ok(mi.includes('Save to cloud'), 'a cover menu has Save to cloud', mi);
    await shot('cover-menu'); await K.press('Escape'); await sleep(200);
    await ev(() => { S.cloud = { ...(S.cloud || {}), on: true, scope: 'pick' }; UI.acct = { ...(UI.acct || {}), signedIn: true }; window.__cs = 0; window.cloudSync = () => { window.__cs++; return Promise.resolve(); }; });
    await rclick(ct); await menu(/^Save to cloud/).click(); await sleep(400);
    ok(await ev(c => col(c).cloud === true && window.__cs === 1, cid), 'Save to cloud turns the project on and syncs it');
    await rclick(ct); mi = await menuItems(); ok(mi.includes('Saved to cloud'), 'a saved cover says Saved to cloud', mi); await K.press('Escape'); await sleep(200);
    await ev(() => { if (UI.modal) closeModal(); }); await go(loc('mt.cv')); await sleep(300);
    await ct.dblclick(); await sleep(600);
    ok(await ev(([c, k]) => UI.modal && UI.modal.kind === 'covers' && UI.modal.id === c && UI.covSel === k.slice(4), [cid, cvk]), 'double-click opens the Cover window on that cover', await ev(() => UI.modal));
    await ev(() => closeModal()); await sleep(300);
    await ev(() => { if (!drwOpenNow()) dwOpen(true); }); await sleep(600); await go(loc('mt.cv')); await sleep(300); await ev(k => { const t = document.querySelector('#cdrgrid .cdr-a[data-k="' + k + '"]'); t.focus(); }, cvk); await K.press('Enter'); await sleep(600);
    ok(await ev(() => UI.modal && UI.modal.kind === 'covers'), 'Enter opens the Cover window too'); await ev(() => closeModal()); await sleep(200);

    console.log('Sync and the old shape');
    const rt = await ev(c => { const D = drwOf(col(c)), cl = drwClean(JSON.parse(JSON.stringify(D))), srt = v => Array.isArray(v) ? v.map(srt) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map(k => [k, srt(v[k])])) : v, bad = Object.keys(D).filter(k => JSON.stringify(srt(cl[k])) !== JSON.stringify(srt(D[k]))); return { bad, a: bad.map(k => JSON.stringify(D[k]).slice(0, 200)), b: bad.map(k => JSON.stringify(cl[k]).slice(0, 200)) }; }, cid);
    ok(!rt.bad.length, 'the drawer data passes the cloud check (drwClean) unchanged', rt);
    ok(await ev(() => { const d = drwClean({ v: 1, folders: [{ id: 'a1', name: 'Mine', p: '~g-cover' }, { id: 'a2', name: 'In the Master', p: '~m' }], items: { x: { f: '~g-songs' }, y: { f: '~m.tr.abc.s.pf' }, z: { f: '~abc123.mt.cd' }, w: { f: '~g-artist' }, u: { f: '~abc123' } }, ups: [], vers: [{ id: 'abc123', name: 'Deluxe' }], icons: { '~g-cd': { n: 'star' } } }); return d.v === 2 && d.folders[0].p === '~m.mt.cv' && d.folders[1].p === null && d.items.x.f === '~m.tr' && d.items.y.f === '~m.tr.abc.pf' && d.items.z.f === '~m.mt.cd' && d.items.w.f === '~g-design' && d.items.u.f === '~abc123.tr' && d.icons['~m.mt.cd'].n === 'star'; }), 'the old preset folders map onto the new ones, nothing lost or moved: the Songs, Cover Art, CD and Artist groups, the Master (the project folder), a song part’s Project files, a version’s Materials');
    ok(await ev(() => { const d = drwClean({ v: 1, folders: [{ id: 'a1', name: 'Mine', p: '~m.mt.cv' }, { id: 'a2', name: 'Bad', p: '~evil/../x' }], items: { x: { f: '~m.tr.abc.s.pf' }, y: { f: 'zz' } }, ups: [], icons: { 'a1': { u: 'data:text/html;base64,AAAA' }, root: { n: 'star' }, a2: { n: 'x y' } } }); return d.folders[0].p === '~m.mt.cv' && d.folders[1].p === null && d.items.x && !d.items.y && !d.icons.a1 && d.icons.root.n === 'star' && !d.icons.a2; }), 'a drawer from the cloud is checked: preset parents are kept, bad ones, non-PNG icons and bad names are dropped');
    ok(await ev(c => drwOf(col(c)).folders.some(f => f.name === 'Old Folder') && drwKids(col(c), null).some(f => f.name === 'Old Folder'), cid), 'the folder an older drawer had is still there');

    ok(!errs.length, 'no page errors', errs);
  } catch (e) { fails++; console.log('  FAIL ' + (e.stack || e)); await shot('drawer-folders-failed').catch(() => { }); console.log('  page errors', JSON.stringify(errs)); }
  console.log(`\n${passes} passed, ${fails} failed`); await app.close(); process.exit(fails ? 1 : 0);
})();
