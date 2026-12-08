// Content Drawer folder styles (docs/plan-drawer-folders.md › Folder style presets), end to end in the real Electron app: the one-time picker (icon and
// description for Artist, Producer, Manager / Label), each style's preset folders, switching that keeps every file, the Manager / Label Quick Drawer
// (artists, then projects or All songs, then songs, never project files or sessions), Producer taking any file type (plugin installers and bundles as plain
// files, shared and exported like other drawer files), Beats with BPM and key, the settings and menu entry points, and no page errors.
// Run (Linux):  xvfb-run -a node desktop/test/drawer-styles.e2e.js
// Env: ELECTRON, PLAYWRIGHT, COMPASS_CFG (a copy of an app data folder, see make-fixture.js), SHOTS (folder for light and dark screenshots, optional).
// Build first: cd desktop && node make-page.js
const path = require('path'), fs = require('fs');
const { _electron } = require(process.env.PLAYWRIGHT || 'playwright');
const D = path.join(__dirname, '..'), SHOTS = process.env.SHOTS || '', sleep = ms => new Promise(r => setTimeout(r, ms));
const EXE = process.env.ELECTRON || path.join(D, 'node_modules/electron/dist/electron');
let fails = 0, passes = 0; const ok = (cond, what, info) => { if (cond) { passes++; console.log('  ok  ' + what); } else { fails++; console.log('  FAIL ' + what + (info !== undefined ? '  ' + JSON.stringify(info) : '')); } };
function wav(hz, secs = 2, sr = 8000) { const n = Math.round(secs * sr), b = Buffer.alloc(44 + n * 2); b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(sr, 24); b.writeUInt32LE(sr * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40); for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(Math.sin(i / sr * hz * 2 * Math.PI) * 9000), 44 + i * 2); return b; }

(async () => {
  if (!process.env.COMPASS_CFG) process.env.COMPASS_CFG = await require('./make-fixture').fresh();
  const app = await _electron.launch({ executablePath: EXE, args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', D], cwd: D, env: { ...process.env, XDG_CONFIG_HOME: process.env.COMPASS_CFG } });
  const w = await app.firstWindow(), errs = []; w.on('pageerror', e => errs.push(String(e.stack || e.message).slice(0, 400)));
  await w.setViewportSize({ width: 1500, height: 950 }).catch(() => { }); await sleep(6000);
  const ev = (f, a) => w.evaluate(f, a), K = w.keyboard;
  const shot = async n => { if (!SHOTS) return; fs.mkdirSync(SHOTS, { recursive: true }); for (const t of ['light', 'dark']) { await ev(t => { S.prefs.theme = t; save(); applyPrefs(); }, t); await sleep(500); await w.screenshot({ path: path.join(SHOTS, n + '-' + t + '.png') }); } await ev(() => { S.prefs.theme = 'dark'; save(); applyPrefs(); }); await sleep(300); };
  const names = () => ev(() => [...document.querySelectorAll('#cdrgrid .cdr-a .cdr-n')].map(e => e.textContent));
  const tnames = () => ev(() => [...document.querySelectorAll('#cdrgrid .cdr-a:not([data-kind="p"]) .cdr-n')].map(e => e.textContent)); /* the top level also lists the projects themselves: these are the folders around them */
  const tree = () => ev(() => [...document.querySelectorAll('#cdrtree .cdr-tn')].map(e => e.querySelector('.cdr-tl span').textContent));
  const go = async loc => { await ev(l => drwGo(l), loc); await sleep(250); };
  const drop = (sel, files) => ev(async ([sel, files]) => { const dt = new DataTransfer(); for (const [n, type, txt] of files) dt.items.add(new File([txt || 'x'], n, { type })); const el = document.querySelector(sel); el.dispatchEvent(new DragEvent('dragover', { dataTransfer: dt, bubbles: true, cancelable: true })); el.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true })); await new Promise(r => setTimeout(r, 700)); }, [sel, files]);
  const menuItems = () => ev(() => [...document.querySelectorAll('#ctx .ctx-i')].map(e => { const c = e.cloneNode(true); c.querySelectorAll('kbd').forEach(k => k.remove()); return c.textContent.trim().replace(/\s+/g, ' '); }));
  const noEmptyBtn = what => ev(() => [...document.querySelectorAll('#modal button, #psdrawerp button, #qdrawer button, #ctx button')].filter(b => !b.closest('[aria-hidden="true"]') && b.getAttribute('aria-hidden') !== 'true' && b.offsetWidth > 0 && b.offsetHeight > 0 && !b.closest('[hidden]') && !b.textContent.trim() && !b.querySelector('svg, img') && !b.getAttribute('aria-label')).length === 0);
  const PROD = ['Drum Kits', 'Samples & One-shots', 'Loops', 'MIDI', 'Presets', 'Plugins & VSTs', 'Templates', 'Beats', 'Stems', 'Sessions', 'Collabs', 'Placements'];
  try {
    await ev(() => { try { obClose('skip'); } catch (e) { } S.prefs.theme = 'dark'; S.prefs.skin = 'crystal'; S.prefs.dwPlace = 'side'; S.cd.drwTree = true; S.prefs.island = false; delete S.prefs.dwIsl; S.cd.lock = false; applyPrefs(); save(); });
    const B64 = [440, 550, 660, 770].map(h => wav(h).toString('base64'));
    const P = await ev(async b64 => { const blob = s => new Blob([Uint8Array.from(atob(s), c => c.charCodeAt(0))], { type: 'audio/wav' }), out = { ids: {} };
      const mk = async (c, t, s, into) => { const f = new File([blob(s)], t + '.wav', { type: 'audio/wav' }), tr = newTrack(f, t); tr.dur = 2; await DB.put(tr.id, f); srcs[tr.id] = URL.createObjectURL(f); S.tracks.push(tr); (into || c.tracks).push(tr.id); out.ids[t] = tr.id; return tr; };
      const a = newProject('Night Drive'); a.artists = ['Mara Vale']; await mk(a, 'Intro', b64[0]); await mk(a, 'Second Song', b64[1]);
      const b = newProject('Glass Rooms'); b.artists = ['Mara Vale', 'Otis Reed']; await mk(b, 'Glass Intro', b64[2]);
      a.inst = []; const inst = await mk(a, 'Night Beat', b64[3], a.inst); inst.bpm = 140; inst.key = 'F# min';
      a.drawer = { v: 1, at: 1, folders: [{ id: 'old1', name: 'Old Folder', p: null }], items: {}, ups: [] };
      /* a session (DAW file) filed on a song and a design file in the project's drawer: the Manager Quick Drawer must never show them */
      const t0 = trk(out.ids.Intro); t0.links = [{ path: 'C:\\Sessions\\SecretSession.flp', daw: 'fl', role: 'project' }]; await drwAddFile(a, 'old1', new Blob(['x']), 'SecretMixdown.psd', null, true);
      const dg = newProject('Store Digital'); Object.assign(dg, { mine: true, fromProject: false, srvTok: 'tok', artists: ['Dig Artist'], released: true }); await mk(dg, 'Digital Song', b64[0]);
      const lo = newProject('Local Disc'); Object.assign(lo, { mine: true, fromProject: false, artists: ['Local Artist'], released: true }); await mk(lo, 'Local Song', b64[1]);
      S.cols.push(a, b, dg, lo); save(); out.a = a.id; out.b = b.id; out.dg = dg.id; out.lo = lo.id; return out; }, B64);
    
    await ev(() => { S.view = 'library'; S.libTab = 'albums'; refresh(); }); await sleep(600);

    console.log('The picker (first use)');
    ok(await ev(() => !S.prefs.drwStyle || true), 'start');
    await ev(() => { delete S.prefs.drwStyle; delete S.prefs.drwStyleAsked; save(); });
    ok(await ev(() => drwStyle() === 'artist'), 'nothing chosen yet: the drawer is the Artist layout, as before');
    await K.press('Control+Space'); await sleep(900);
    ok(await ev(() => !!document.querySelector('#dwhost #psdrawerp') && drwOpenNow()), 'the drawer opens');
    ok(await ev(() => UI.modal && UI.modal.kind === 'dstyle' && !!document.querySelector('#modal .dst-opts')), 'the first use of the drawer asks for the folder style');
    const opts = await ev(() => [...document.querySelectorAll('#modal .dst-o')].map(b => ({ t: b.querySelector('b').textContent, d: b.querySelector('small').textContent.length, ic: !!b.querySelector('.dst-i svg path') })));
    ok(opts.map(o => o.t).join('|') === 'Artist|Producer|Manager / Label' && opts.every(o => o.ic && o.d > 20), 'three choices, each with an icon and a one-line description', opts);
    ok(await noEmptyBtn(), 'no button in the picker is without an icon or a label');
    await shot('picker');
    await ev(() => closeModal()); await sleep(300);
    await ev(() => { dwOpen(false); dwOpen(true); }); await sleep(700);
    ok(await ev(() => !UI.modal), 'asked once: closing the picker and opening the drawer again does not ask again');
    ok(await ev(() => drwStyle() === 'artist' && drwOpenNow()), 'and the style stays Artist');

    console.log('Artist: exactly as today');
    await go(P.a); const root = await names();
    ok(root.slice(0, 7).join() === 'Songs,Tracklist,Artwork,Project files,Drum kits,Soundboard,Other' && root.includes('Old Folder') && !root.some(n => /Master/.test(n)), 'Artist: a project opens on Songs, Artwork, Project files, Drum kits and Other, beside its own folders', root);
    await go('');
    ok((await tree()).join('|').startsWith('Content Drawer|Projects'), 'Artist: the tree is Content Drawer, then the Creator’s types', await tree());
    ok(await ev(() => [...document.querySelectorAll('#cdrgrid .cdr-a[data-kind="t"] .cdr-n')].map(e => e.textContent).join()) === 'Projects,Albums,Album Covers,Photoshop & Illustrator,CDs,Vinyls', 'Artist: the types to browse are Projects, Albums, Album Covers, Photoshop & Illustrator, CDs, Vinyls (the projects themselves are listed above them)');

    console.log('A project’s folder is organised, never one flat pile (every style)');
    const FX = await ev(() => S.cols.find(x => x.name === 'Fixture Album').id);
    await go(FX); await sleep(300);
    const pf = await names(); const loose = await ev(() => document.querySelectorAll('#cdrgrid .cdr-a:not(.cdr-f)').length);
    ok(['Songs', 'Artwork', 'Project files', 'Drum kits', 'Other'].every(n => pf.includes(n)) && !pf.some(n => /Master|Cover Art|CD designs|Vinyl designs/.test(n)), 'the project folder shows Songs, Artwork, Project files, Drum kits and Other: one organization, no duplicate Master or design groups', pf);
    ok(loose === 0, 'no loose song, cover or picture tiles by default', loose);
    await shot('project-folders');
    await go(FX + '/~m.tr'); ok((await names()).sort().join('|') === '01 Intro|02 Second Song|03 Outro', 'Songs holds one folder per song, numbered', await names());
    ok(await ev(a => drwCount(col(a), null) >= 3, FX), 'the project folder still counts everything in it');
    await go(FX + '/~m.mt.cv'); ok((await names()).length >= 1, 'Artwork › Covers holds the covers', await names());
    await go(FX); await w.locator('#cdrflat').click(); await sleep(300);
    const fl = await names(); ok(fl.includes('Intro') && !fl.includes('Songs') && (await w.locator('#cdrflat').innerText()).includes('Show in folders'), 'Show all files is a deliberate choice: the flat list, with a way back', fl);
    await go(P.a); ok(await ev(() => DRW.flat === null) && (await names()).includes('Songs'), 'opening a different project goes back to folders');
    await go(FX); ok((await names()).includes('Songs') && !(await names()).includes('Intro'), 'and coming back to the first project is still folders');
    await ev(() => { DRW.q = 'intro'; drwPaint(); }); await sleep(250);
    ok((await names()).includes('Intro'), 'a search still finds the songs (flat results)', await names());
    await ev(() => { DRW.q = ''; drwPaint(); }); await go('');

    console.log('CDs and Vinyls: one folder per design, with its images and its 3D model');
    const des = await ev(async fx => { const c = col(fx), D = S.cd.designs[fx]; D.$ = D.$ || { id: 'main' }; D.$.name = 'SMM MAIN CD'; D.vinyl = D.vinyl || {}; const cv = document.createElement('canvas'); cv.width = cv.height = 64; const x = cv.getContext('2d'); x.fillStyle = '#c33'; x.fillRect(0, 0, 64, 64);
      const src = await drwAddFile(c, null, await new Promise(r => cv.toBlob(r, 'image/png')), 'Band Logo'); D.front = D.front || { layers: [] }; D.front.layers = D.front.layers || []; D.front.layers.push({ type: 'img', src, name: 'Band Logo', x: 0, y: 0, w: 10 }); save(); renderPsDrawer();
      return { id: drwDesigns(c, false)[0].id, vid: drwDesigns(c, true)[0] && drwDesigns(c, true)[0].id, same: S.cd.designs[fx] === D }; }, FX);
    ok(!!des.id && !!des.vid, 'the fixture project has a CD design and a vinyl design', des);
    await go(FX + '/~m.mt.cd'); ok((await names()).join() === 'SMM MAIN CD', 'Artwork › CDs holds one folder per design, named after the design', await names());
    ok(await ev(() => document.querySelectorAll('#cdrgrid .cdr-a:not(.cdr-f)').length === 0), 'nothing loose at the CDs level');
    await go(FX + '/tycds'); ok((await names()).join() === 'SMM MAIN CD' && await ev(() => document.querySelectorAll('#cdrgrid .cdr-a:not(.cdr-f)').length === 0), 'the top-level CDs folder is the same: only the per-design folders', await names());
    await go(FX + '/~m.mt.cd.' + des.id); const inD = await names();
    ok(inD.includes('CD images') && inD.some(n => /3D model$/.test(n)) && inD.includes('SMM MAIN CD'), 'a design folder holds CD images, the design itself and its 3D model', inD);
    await shot('cds-design');
    await go(FX + '/~m.mt.cd.' + des.id + '.im'); ok((await names()).includes('Band Logo'), 'CD images holds the pictures the design uses', await names());
    await shot('cds-images');
    await go(FX + '/~m.mt.vy'); ok(await ev(() => document.querySelectorAll('#cdrgrid .cdr-a:not(.cdr-f)').length === 0) && (await names()).length >= 1, 'Vinyls: per-design folders, nothing loose', await names());
    await go(FX + '/~m.mt.vy.' + des.vid); ok((await names()).includes('Vinyl images') && (await names()).some(n => /3D model$/.test(n)), 'a vinyl design folder holds Vinyl images and its 3D model', await names());
    ok(await ev(() => drwDesName({ d: { $: {} } }, 0, false) === 'CD 1' && drwDesName({ d: {} }, 1, true) === 'Vinyl 2'), 'CD 1, Vinyl 2… only when a design has no name');
    await go(FX + '/~m.mt.cd.' + des.id);
    await w.locator('#cdrgrid .cdr-a', { hasText: '3D model' }).first().click({ button: 'right' }); await sleep(300);
    const mi3 = await menuItems(); ok(mi3.some(m => /^Export 3D model/.test(m)), 'the 3D model has an Export 3D model… menu item', mi3); await K.press('Escape'); await sleep(200);
    const mdl = await ev(async ([fx, did]) => { const c = col(fx), before = S.cd.designs[fx], a = drwFind(c, 'm3d:c:' + did), r = await drwModelBlob(a); const v = await drwModelBlob(drwFind(c, 'm3d:v:' + (drwDesigns(c, true)[0].id)));
      const head = async b => b ? String.fromCharCode(...new Uint8Array(await b.blob.slice(0, 4).arrayBuffer())) : null; return { cd: r && [await head(r), r.blob.size, r.name], vin: v && [await head(v), v.blob.size, v.name], same: S.cd.designs[fx] === before }; }, [FX, des.id]);
    ok(mdl.cd && mdl.cd[0] === 'glTF' && mdl.cd[1] > 2000 && /CD\.glb$/.test(mdl.cd[2]), 'the CD’s 3D model is built on demand as a real .glb (art baked in)', mdl);
    ok(mdl.vin && mdl.vin[0] === 'glTF' && mdl.vin[1] > 2000 && /Vinyl\.glb$/.test(mdl.vin[2]), 'the vinyl has a 3D model too', mdl);
    ok(mdl.same, 'the design that was open is put back as it was');
    await ev(() => { DRW.q = 'band logo'; drwPaint(); }); await sleep(250); ok((await names()).includes('Band Logo'), 'a search still finds the design’s pictures', await names()); await ev(() => { DRW.q = ''; drwPaint(); }); await go('');

    console.log('Digital albums never, local albums under Albums');
    const anyText = () => ev(() => [document.querySelector('#cdrtree').textContent, document.querySelector('#cdrgrid').textContent].join(' | '));
    await go(''); await ev(() => { ['T:projects', 'T:albums', 'T:local'].forEach(k => DRW.exp.add(k)); drwPaint(); });
    for (const loc of ['', 'T:projects', 'T:albums', 'T:acov', 'T:cds', 'T:vinyls', 'T:local']) { await go(loc); ok(!/Store Digital|Digital Song|Dig Artist/.test(await anyText()), 'a digital album is nowhere in the drawer (' + (loc || 'top level') + ')'); }
    await go('T:projects'); ok(!(await names()).includes('Local Disc') && (await names()).includes('Night Drive'), 'projects are projects: no local or digital album among them', await names());
    ok(await ev(() => { const n = drwProjects().length; return drwProjects().every(c => !isMine(c)) && [...document.querySelectorAll('#cdrgrid .cdr-a')].length === n; }), 'the Projects folder lists exactly the projects (the count excludes digital albums)');
    await go(''); ok(await ev(() => { const t = [...document.querySelectorAll('#cdrgrid .cdr-f[data-kind="t"] span.cdr-ty')].map(e => e.textContent), n = drwProjects().length, w = n + (n === 1 ? ' project' : ' projects'); return t.length >= 5 && t.every(x => x === w); }), 'the "N projects" counts on the type folders leave digital (and local) albums out');
    await go('T:albums'); ok((await names()).includes('Local albums') && !(await names()).includes('Store Digital') && !(await names()).includes('Local Disc'), 'Albums has a Local albums folder', await names());
    await go('T:local'); ok((await names()).join() === 'Local Disc', 'Albums › Local albums holds one folder per local album', await names());
    ok(await ev(() => drwCrumbs('T:local').map(x => x.name).join(' › ') === 'Content Drawer › Albums › Local albums'), 'its path reads Content Drawer › Albums › Local albums');
    ok((await tree()).includes('Local albums') && (await tree()).includes('Local Disc'), 'the tree shows Local albums with the album in it', await tree());
    await shot('local-albums');
    ok(await ev(a => drwParse(a).c === null, P.dg) && await ev(a => drwParse(a + '/~m').c === null, P.dg), 'a digital album cannot be opened in the drawer, even by its address');
    await ev(() => { DRW.q = 'digital'; drwPaint(); }); await sleep(250); ok(!/Digital Song|Store Digital/.test(await anyText()), 'a search never finds a digital album or its songs', await names());
    await ev(() => { DRW.q = 'local'; drwPaint(); }); await sleep(250); ok((await names()).includes('Local Song'), 'a search finds a local album’s songs', await names());
    await ev(() => { DRW.q = ''; drwPaint(); }); await go('');

    console.log('The settings and the ⋯ menu');
    await ev(() => { S.view = 'settings'; refresh(); }); await sleep(500);
    ok(await ev(() => /Content Drawer/.test((document.querySelector('#drwcard') || {}).textContent || '') && document.querySelectorAll('#drwcard .seg button').length === 3), 'Settings › Content Drawer has the folder style, three choices');
    await ev(() => { S.view = 'library'; refresh(); }); await sleep(400);
    await w.locator('#cdrmore').click(); await sleep(300);
    let mi = await menuItems(); ok(['Artist', 'Producer', 'Manager / Label'].every(x => mi.some(m => m.startsWith(x))), 'the drawer ⋯ menu lists Artist, Producer and Manager / Label', mi);
    await K.press('Escape'); await sleep(200);

    console.log('Producer');
    await ev(() => { dwOpen(true); }); await go('');
    await w.locator('#cdrmore').click(); await sleep(300);
    await w.locator('#ctx .ctx-i', { hasText: 'Producer' }).first().click(); await sleep(500);
    ok(await ev(() => S.prefs.drwStyle === 'producer'), 'Producer is chosen from the ⋯ menu and kept in the settings');
    const gp = await names(); ok(gp.slice(0, 12).join('|') === PROD.join('|'), 'Producer: the top level starts with the 12 preset folders, in order', gp);
    ok(gp.slice(-6).join() === 'Projects,Albums,Album Covers,Photoshop & Illustrator,CDs,Vinyls', 'and the Creator’s types follow, untouched', gp);
    ok((await tree()).slice(0, 13).join('|') === ['Content Drawer', ...PROD].join('|'), 'the tree lists them under Content Drawer, in the same order', (await tree()).slice(0, 14));
    ok(await ev(() => [...DRW_STYLES.map(x => x[2]), ...DRW_PROD.map(x => x[2]), ...DRW_MGRX.map(x => x[2]), 'people', 'user', 'disc', 'music', 'chevL'].every(n => !!IC[n])), 'every folder and style icon exists in the icon set');
    ok(await ev(() => [...document.querySelectorAll('#cdrgrid .cdr-a.cdr-f')].slice(0, 12).every(t => t.querySelector('.cdr-tyi svg path'))), 'every Producer folder tile shows an icon');
    ok(await noEmptyBtn(), 'no button in the Producer drawer is without an icon or a label');
    await shot('producer-root');

    console.log('Producer takes any file type');
    await go('~prod/~p-plugins');
    ok((await w.locator('#cdrcrumbs').innerText()).replace(/\s+/g, ' ').trim() === 'Content Drawer Plugins & VSTs', 'the path reads Content Drawer › Plugins & VSTs', await w.locator('#cdrcrumbs').innerText());
    const FILES = [['SetupSynth_1.2.exe', 'application/x-msdownload'], ['Synth.vst3', ''], ['Reverb.component', ''], ['Comp.clap', ''], ['Installer.dmg', 'application/x-apple-diskimage'], ['Pack.pkg', ''], ['Bundle.zip', 'application/zip'], ['Lib.dll', ''], ['License.txt', 'text/plain'], ['noextension', '']];
    await drop('#cdrgrid', FILES.map(([n, t]) => [n, t, 'file ' + n]));
    const got = await ev(() => { const c = col('~prod'); return drwOf(c).ups.map(u => [u.name, !!u.file, (drwOf(c).items[u.src] || {}).f]); });
    ok(FILES.every(([n]) => got.some(g => g[0] === n && g[1] && g[2] === '~p-plugins')), 'every file type is stored as a plain file in the folder (.exe .vst3 .component .clap .dmg .pkg .zip .dll, text, no extension)', got);
    const sh = await names(); ok(FILES.every(([n]) => sh.includes(n)) && sh.length === FILES.length, 'and each shows in the folder under its own name', sh);
    ok(await ev(() => drwAssets(col('~prod')).every(a => a.type === 'file') && !document.querySelector('#cdrgrid .cdr-tag') && !/virus|malware|legal|licen[cs]e check|scan/i.test(document.querySelector('#cdrgrid').textContent.replace(/License\.txt/, ''))), 'plain files: no scanning, no labels, nothing about legality');
    ok(await ev(() => !!DB && true) && await ev(async () => { const c = col('~prod'), u = drwOf(c).ups.find(x => x.name === 'Synth.vst3'); const b = await DB.get(u.src); return !!b && b.size === ('file Synth.vst3').length; }), 'the stored bytes are exactly what was dropped (no special copy)');
    ok(await ev(() => drwCount(col('~prod'), '~p-plugins') === 10 && drwCount(col('~prod'), '~p-beats') >= 1), 'the folder counts what is in it');
    await w.locator('#cdrgrid .cdr-a', { hasText: 'Synth.vst3' }).first().click({ button: 'right' }); await sleep(300);
    mi = await menuItems(); ok(mi.some(m => /^Send to/.test(m)) && mi.some(m => /^Export/.test(m)) && mi.some(m => /^Save a Copy/.test(m)), 'a plugin file can be shared (Send to…) and exported, like other drawer files', mi);
    await K.press('Escape'); await sleep(200);
    ok(await ev(() => { const a = drwFind(col('~prod'), drwOf(col('~prod')).ups.find(u => u.name === 'Synth.vst3').src); return !!a && a.type === 'file' && !drwNoPath(a); }), 'its Export and Send to work on the stored file (found in the drawer as a file)');
    await shot('producer-plugins');

    console.log('Beats show BPM and key');
    await ev(() => { drwOf(col('~prod')); }); await drop('#cdrgrid', []).catch(() => { });
    await go('~prod/~p-beats'); await sleep(300);
    await drop('#cdrgrid', [['Night Shift 128 BPM Am.wav', 'audio/wav', 'beat'], ['Plain Loop.wav', 'audio/wav', 'beat']]);
    const bt = await ev(() => [...document.querySelectorAll('#cdrgrid .cdr-a:not(.cdr-f)')].map(t => [t.querySelector('.cdr-n').textContent, t.querySelector('.cdr-ty').textContent]));
    ok(bt.some(b => /Night Beat/.test(b[0]) && /140 BPM · F# min/.test(b[1])), 'a library instrumental shows in Beats with its BPM and key', bt);
    ok(bt.some(b => /Night Shift/.test(b[0]) && /128 BPM · A min/.test(b[1])), 'a beat filed in Beats shows the BPM and key read from its name', bt);
    ok(bt.some(b => /Plain Loop/.test(b[0]) && !/BPM/.test(b[1])), 'and shows neither when they are not known', bt);
    await go('~prod/~p-loops'); await drop('#cdrgrid', [['Drums 90 BPM.wav', 'audio/wav', 'x']]);
    ok(await ev(() => document.querySelectorAll('#cdrgrid .cdr-a:not(.cdr-f)').length === 1 && ![...document.querySelectorAll('#cdrgrid .cdr-ty')].some(e => /BPM/.test(e.textContent))), 'other folders do not show BPM and key (Loops: a file named with a BPM, no label)');
    await go('~prod/~p-beats'); await shot('producer-beats');

    console.log('Switching keeps every file');
    const before = await ev(() => JSON.stringify({ ups: drwOf(col('~prod')).ups, items: drwOf(col('~prod')).items, cols: S.cols.map(c => [c.id, (c.tracks || []).length, c.drawer ? drwOf(c).ups.length : 0]) }));
    for (const k of ['artist', 'manager', 'producer']) { await ev(k => drwStyleSet(k), k); await sleep(300); }
    ok(await ev(() => JSON.stringify({ ups: drwOf(col('~prod')).ups, items: drwOf(col('~prod')).items, cols: S.cols.map(c => [c.id, (c.tracks || []).length, c.drawer ? drwOf(c).ups.length : 0]) })) === before, 'Artist, Manager / Label, Producer and back: no file, folder or song changed');
    await ev(() => drwStyleSet('artist')); await sleep(300);
    ok((await tnames()).join() === 'Projects,Albums,Album Covers,Photoshop & Illustrator,CDs,Vinyls' && await ev(() => drwParse(DRW.loc).c === null), 'back on Artist the drawer is at the top, with the Artist layout (the Producer folders are hidden, not removed)', await tnames());
    ok(await ev(async () => { const c = col('~prod'), u = drwOf(c).ups.find(x => x.name === 'Synth.vst3'); return !!u && !!(await DB.get(u.src)); }), 'the Producer files are still stored while the style is Artist');
    await ev(() => drwStyleSet('producer')); await sleep(300); await go('~prod/~p-plugins');
    ok((await names()).includes('Synth.vst3'), 'and they are there again when Producer is picked');
    ok(await ev(a => (drwOf(col(a)).ups.some(u => u.name === 'SecretMixdown.psd')) && !!(drwOf(col(a)).folders.find(f => f.id === 'old1')), P.a), 'the project’s own drawer files and folders were never touched');

    console.log('Manager / Label');
    await ev(() => drwStyleSet('manager')); await sleep(400); await go('');
    ok((await tnames())[0] === 'Artists' && (await tnames()).slice(1).join() === 'Projects,Albums,Album Covers,Photoshop & Illustrator,CDs,Vinyls', 'Manager / Label: the top level has a root Artists folder, then the Creator’s types', await names());
    ok((await tree()).slice(0, 2).join('|') === 'Content Drawer|Artists', 'and so does the tree', await tree());
    await go('~mgr/~ma'); const ar = await names();
    const want = await ev(() => { const s = new Set(); S.cols.filter(drwShown).forEach(c => projArtists(c).forEach(n => s.add(n.trim()))); return [...s].sort((a, b) => a.localeCompare(b, undefined, { numeric: true })); });
    ok(ar.join('|') === want.join('|') && ar.includes('Mara Vale') && ar.includes('Otis Reed') && ar.includes('June'), 'one folder per artist, named after them, from the artist names on the projects', { ar, want });
    ok(await ev(() => [...document.querySelectorAll('#cdrgrid .cdr-a.cdr-f')].every(t => t.querySelector('img.cdr-face, .cdr-ini, .cdr-fold img'))), 'each artist folder shows a picture or their initial');
    ok(!ar.includes('Dig Artist') && ar.includes('Local Artist'), 'Manager / Label: no digital album’s artist, a local album’s artist is there', ar);
    ok(await ev(() => drwArtistsShared().length === 0 && typeof drwArtistsShared === 'function'), 'the drwArtistsShared() hook exists and returns [] for now');
    await shot('manager-artists');
    const mara = await ev(() => drwArtists().find(a => a.name === 'Mara Vale').key);
    await go('~mgr/~ma.' + mara); const inA = await names();
    ok(inA.join('|') === 'Projects|All songs|Marketing|Press|Contracts & splits|Release plans', 'inside an artist: Projects, All songs, then Marketing, Press, Contracts & splits, Release plans', inA);
    await go('~mgr/~ma.' + mara + '.pj'); ok((await names()).join('|') === 'Night Drive|Glass Rooms' || (await names()).slice().sort().join('|') === 'Glass Rooms|Night Drive', 'Projects lists the artist’s projects (a project with two artists shows under both)', await names());
    await go('~mgr/~ma.' + mara + '.pj.' + P.a);
    ok((await names()).sort().join('|') === 'Intro|Second Song', 'a project opens on its songs (not its instrumentals or files)', await names());
    await go('~mgr/~ma.' + mara + '.al'); ok((await names()).sort().join('|') === 'Glass Intro|Intro|Second Song', 'All songs lists every song of the artist, across projects', await names());
    await go('~mgr/~ma.' + mara + '.pr');
    await drop('#cdrgrid', [['Press Kit.pdf', 'application/pdf', 'pdf'], ['Contract draft.docx', '', 'doc']]);
    ok((await names()).sort().join('|') === 'Contract draft.docx|Press Kit.pdf', 'files can be filed under an artist’s Press (any type)', await names());
    ok(await ev(() => drwCrumbs(DRW.loc).map(x => x.name).join(' › ')) === 'Content Drawer › Artists › Mara Vale › Press', 'the path reads Content Drawer › Artists › Mara Vale › Press');
    ok(await noEmptyBtn(), 'no button in the Manager drawer is without an icon or a label');
    await go('~mgr/~ma.' + mara); await shot('manager-artist');
    await go('~mgr/~ma'); await shot('manager-drawer');
    await go('~mgr/~ma.' + mara + '.pj.' + P.a); await shot('manager-songs');

    console.log('The Manager / Label Quick Drawer');
    await ev(async () => { dwOpen(false); const t = ms => new Promise(r => setTimeout(r, ms)), c = S.cols.find(x => x.name === 'Fixture Album'); S.cd.lock = false; act('nav', { dataset: { view: 'cd' } }); await t(800); S.cd.home = false; cdOpenTab(c.id, false); await t(1300); }); await sleep(500);
    const cdOn = await ev(() => cdActive());
    ok(cdOn, 'the Creator is open (the Quick Drawer lives there)');
    await ev(() => qdToggle(true)); await sleep(500);
    ok(await ev(() => !!document.querySelector('#qdrawer') && !UI.modal), 'the Quick Drawer opens');
    const qd = () => ev(() => [...document.querySelectorAll('#qdgrid .qd-a .qd-n')].map(e => e.textContent));
    const q0 = await qd(); ok(q0.join('|') === want.join('|'), 'level 1: artist names (every artist, in order)', q0);
    ok(await ev(() => [...document.querySelectorAll('#qdgrid .qd-a')].every(t => t.querySelector('.qd-face .cdr-face, .qd-face .cdr-ini'))), 'each with a picture or their initial');
    ok(await ev(() => !document.querySelector('#qdgrid [data-kind="a"]')), 'no assets, project files or pictures at this level');
    await shot('manager-quick-artists');
    await w.locator('#qdgrid .qd-a', { hasText: 'Mara Vale' }).first().click(); await sleep(300);
    const q1 = await qd(); ok(q1[0] === 'All songs' && q1.slice(1).sort().join('|') === 'Glass Rooms|Night Drive', 'level 2: All songs, then the artist’s projects', q1);
    ok(await ev(() => /Artists › Mara Vale/.test(document.querySelector('#qdproj').textContent) && !!document.querySelector('#qdproj .qd-back svg') && !!document.querySelector('#qdproj .qd-back span')), 'a path and a Back button with icon and label');
    await shot('manager-quick-projects');
    await w.locator('#qdgrid .qd-a', { hasText: 'Night Drive' }).first().click(); await sleep(300);
    const q2 = await qd(); ok(q2.sort().join('|') === 'Intro|Second Song', 'level 3: the project’s songs', q2);
    const qhtml = await ev(() => document.querySelector('#qdrawer').textContent);
    ok(!/SecretSession|SecretMixdown|\.flp|\.psd|Old Folder|Night Beat/.test(qhtml), 'no project files, sessions or drawer folders anywhere in it', qhtml);
    await shot('manager-quick-songs');
    await w.locator('#qdproj .qd-back').click(); await sleep(250); await w.locator('#qdgrid .qd-a', { hasText: 'All songs' }).first().click(); await sleep(300);
    ok((await qd()).sort().join('|') === 'Glass Intro|Intro|Second Song', 'All songs lists the artist’s songs from every project', await qd());
    await w.locator('#qdproj .qd-back').click(); await sleep(200); await w.locator('#qdproj .qd-back').click(); await sleep(200);
    ok((await qd()).join('|') === want.join('|'), 'Back goes up to the artists');
    await w.locator('#qdq').fill('otis'); await sleep(250); ok((await qd()).join('|') === 'Otis Reed', 'search narrows the artists', await qd());
    await w.locator('#qdq').fill(''); await sleep(200);
    ok(await noEmptyBtn(), 'no button in the Quick Drawer is without an icon or a label');
    await ev(() => drwStyleSet('artist')); await sleep(300);
    ok(await ev(() => [...document.querySelectorAll('#qdgrid .qd-sec')].map(e => e.textContent).includes('Cover Art')), 'the Artist Quick Drawer groups pictures under headings (Cover Art…), never one flat pile');
    ok(await ev(() => /Search pictures/.test(document.querySelector('#qdq').placeholder) && !document.querySelector('#qdgrid .qd-m')), 'back on Artist the Quick Drawer is the picture picker again');
    await ev(() => { qdToggle(false); });

    console.log('Pages and no errors');
    ok(await ev(() => !S.prodLib || (S.prodLib.id === '~prod' && S.prodLib.vlib === 'prod')), 'the Producer library is kept in the library data');
    ok(await ev(() => !S.cols.some(c => c.id === '~prod' || c.id === '~mgr') && !drwProjects().some(c => c.vlib)), 'and never shows up as a project');
    ok(!errs.length, 'no page errors', errs);
  } catch (e) { fails++; console.log('  FAIL ' + (e.stack || e)); console.log('  page errors', JSON.stringify(errs)); if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await w.screenshot({ path: path.join(SHOTS, 'drawer-styles-failed.png') }).catch(() => { }); } }
  console.log(`\n${passes} passed, ${fails} failed`); await app.close(); process.exit(fails ? 1 : 0);
})();
