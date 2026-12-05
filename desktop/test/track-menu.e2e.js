// Song menu after Untitled's (bh-trackmenu), end to end in the real Electron app: the right-click menu and the row ⋯ open the same menu,
// its short layout (project name on top · Play, Add to queue, Track Menu… · Details…, Rename, Status › · Move ›, Add to › · Export · Delete);
// Track Menu… holds song folders, versions (Use switches the active one), project files, instrumentals, export and Send to phone; Manage versions… opens the versions screen (Make active in a version's ⋯), and Replace audio adds the new file as a new
// version that becomes the active one (the old audio stays under Versions). The Details sheet's cards are checked too.
// Run (Linux):  xvfb-run -a node desktop/test/track-menu.e2e.js
// Env: ELECTRON (electron binary), PLAYWRIGHT (module path), COMPASS_CFG (a copy of an app data folder, used as XDG_CONFIG_HOME, so it
// must contain "Tamed Player"; the test adds a project to it), SHOTS (folder for screenshots, optional). Build first: cd desktop && node make-page.js
const path = require('path'), fs = require('fs'), os = require('os');
const { _electron } = require(process.env.PLAYWRIGHT || 'playwright');
const D = path.join(__dirname, '..'), SHOTS = process.env.SHOTS || '', sleep = ms => new Promise(r => setTimeout(r, ms));
const EXE = process.env.ELECTRON || path.join(D, 'node_modules/electron/dist/electron');
let fails = 0, passes = 0; const ok = (cond, what, info) => { if (cond) { passes++; console.log('  ok  ' + what); } else { fails++; console.log('  FAIL ' + what + (info !== undefined ? '  ' + JSON.stringify(info).slice(0, 600) : '')); } };
/* a short 16-bit mono WAV: a tone at `hz` */
function wav(hz, secs = 1.5, sr = 22050) { const n = Math.round(secs * sr), b = Buffer.alloc(44 + n * 2); b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(sr, 24); b.writeUInt32LE(sr * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40); for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(Math.sin(i / sr * hz * 2 * Math.PI) * 9000), 44 + i * 2); return b; }

(async () => {
  if (!process.env.COMPASS_CFG) process.env.COMPASS_CFG = await require('./make-fixture').fresh(); /* the shared profile may be empty: a fresh one with a project, 3 songs, a cover, a CD and a vinyl */
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-')), NEW = path.join(tmp, 'Night Drive (final mix).wav'); fs.writeFileSync(NEW, wav(660));
  const app = await _electron.launch({ executablePath: EXE, args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', D], cwd: D, env: { ...process.env, ...(process.env.COMPASS_CFG ? { XDG_CONFIG_HOME: process.env.COMPASS_CFG } : {}) } });
  const w = await app.firstWindow(), errs = []; w.on('pageerror', e => errs.push(String(e.stack || e.message).slice(0, 400)));
  await w.setViewportSize({ width: 1500, height: 900 }).catch(() => { }); await sleep(6000);
  const shot = async n => { if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await w.screenshot({ path: path.join(SHOTS, n + '.png') }); } };
  const ev = (f, a) => w.evaluate(f, a);
  const menu = sel => ev(sel => { const m = document.querySelector(sel); if (!m) return null; return [...m.children].map(e => e.classList.contains('ctx-sep') ? '—' : e.classList.contains('ctx-head') ? '#' + e.textContent.trim() : e.querySelector('span:not(.ctx-ic)') ? e.querySelector('span:not(.ctx-ic)').textContent.trim() + (e.classList.contains('has-sub') ? ' ›' : '') : e.textContent.trim()); }, sel);
  const sub = async label => { const b = w.locator('#ctx .ctx-i.has-sub', { hasText: label }).first(); await b.hover(); await sleep(250); return menu('#ctxsub'); };
  try {
    /* a project with two songs; the first has the original plus one version (real audio for both) */
    const P = await ev(async ([a, b]) => { const blob = s => new Blob([Uint8Array.from(atob(s), c => c.charCodeAt(0))], { type: 'audio/wav' });
      const c = newProject('Night Drive'); c.artists = []; const ids = [];
      for (const [t, s] of [['Intro', a], ['Second Song', b]]) { const f = new File([blob(s)], t + '.wav', { type: 'audio/wav' }), tr = newTrack(f, t); await DB.put(tr.id, f); srcs[tr.id] = URL.createObjectURL(f); S.tracks.push(tr); c.tracks.push(tr.id); ids.push(tr.id); }
      const t0 = trk(ids[0]), vid = uid(), vf = new File([blob(b)], 'Intro v2.wav', { type: 'audio/wav' }); await DB.put(vid, vf); srcs[vid] = URL.createObjectURL(vf); t0.versions.push({ id: vid, name: 'Intro v2', dur: 1.5, added: Date.now() }); t0.ver = t0.id;
      S.cols.push(c); save(); act('col', { dataset: { id: c.id } }); await new Promise(r => setTimeout(r, 700)); return { c: c.id, ids, vid }; }, [wav(440).toString('base64'), wav(550).toString('base64')]);
    ok(await w.locator(`#list .row[data-id="${P.ids[0]}"]`).count() === 1, 'the project page shows the songs');

    console.log('The song menu');
    await w.locator(`#list .row[data-id="${P.ids[0]}"]`).click({ button: 'right' }); await sleep(300);
    const M = await menu('#ctx'); console.log('   ', M.join(' | '));
    ok(M[0] === '#Night Drive', 'the project name heads the menu', M[0]);
    const want = ['Play', 'Rename', 'Add to queue', 'Track Menu…', 'Edit audio…', 'Split stems…', 'Link DAW project ›', 'Versions ›', '—', 'Details…', 'Notes…', 'Share ›', 'Status ›', '—', 'Move ›', 'Export MP3', 'Export settings ›', '—', 'Remove from project', 'Delete']; /* owner: Remove from project above Delete; no delete window */ /* owner: Export settings back, simplified (format, cover art, More in Settings…) */ /* the short menu: song folders, versions, project files, instrumentals, Send to phone and Edit moved into Track Menu… */
    const got = M.slice(1).map(x => x.startsWith('Versions') ? 'Versions ›' : x); /* Versions shows the active one's name (owner: versions in the song menu too) */
    ok(JSON.stringify(got) === JSON.stringify(want), 'the short song menu: Play, Add to queue, Track Menu…, Link DAW project, Versions · Details…, Rename, Status · Move, Add to, Export · Delete', got);
    ok(!M.some(x => /^Song folder|Link instrumental|^Edit$|^Send to phone|^Duplicate/.test(x)), 'Song folder, instrumentals, Send to phone, Edit and Duplicate are no longer in the menu', M);
    ok(await ev(() => [...document.querySelectorAll('#ctx .ctx-i')].some(b => b.textContent.trim() === 'Delete')), 'Delete is there');
    ok(/Demo/.test(await w.locator('#ctx .ctx-i.has-sub', { hasText: 'Status' }).textContent()), 'Status › shows the current status');
    await shot('tm-menu');
    const SH = await sub('Share'); ok(SH && SH[0] === 'Share…' && SH.includes('#Post to my profile'), 'Share › holds Share… and Post to my profile', SH);
    const MV = await sub('Move'); ok(MV && ['Move to undesignated', 'Move to instrumentals', 'Remove from project'].every(x => MV.includes(x)), 'Move › has Move to undesignated, Move to instrumentals and Remove from project', MV);
    ok(MV && MV.includes('#Add to') && MV.indexOf('Queue') > MV.indexOf('Remove from project') && MV.includes('Copy here') && MV.some(x => /^Send to phone/.test(x)), 'Add to is a child of Move: Queue, Copy here and Send to phone at its end', MV);

    console.log('Track Menu… holds the rest');
    await w.locator('#ctx .ctx-i', { hasText: 'Track Menu…' }).click(); await sleep(500);
    ok(await ev(() => UI.modal && UI.modal.kind === 'trackmenu'), 'Track Menu… opens the Track Menu screen');
    const tmTxt = await ev(() => document.querySelector('#modal').textContent);
    ok(['Content Drawer', 'Night Drive', 'Versions', 'Project files', 'Instrumentals', 'Song folders', 'Link instrumental…', 'Intro v2', 'Original', 'New folder', 'Done'].every(x => tmTxt.includes(x)) && !/Export|Send to phone|Edit song details/.test(tmTxt), 'it is a folder browser: path, Versions, Project files, Instrumentals, Song folders, New folder, Done; no export/send/edit', tmTxt.slice(0, 400));
    ok(await w.locator('#modal .tm-fold').count() >= 4 && await w.locator('#modal .cdr-crumb').count() === 3, 'folders and the drawer path bar (Content Drawer › project › song)');
    await ev(() => { document.querySelector('#modal .tm-fold[data-fold="sd"]').open = true; }); await sleep(200);
    await shot('tm-screen');
    await ev(() => { document.querySelector('#modal .tm-fold[data-fold="sd"]').open = true; });
    await w.locator('#modal [data-act="tm-sdirnew"]').click(); await sleep(300); await w.locator('#m-ask').fill('Beats'); await w.locator('#m-ask').press('Enter'); await sleep(700);
    ok(await ev(() => UI.modal && UI.modal.kind === 'trackmenu'), 'New song folder… asks for a name and comes back to the Track Menu');
    const fid = await ev(() => songDirs().find(f => f.name === 'Beats').id);
    ok(await w.locator('#modal .tm-sdir.on', { hasText: 'Beats' }).count() === 1, 'a new song folder made in the Track Menu has the song in it (ticked)');
    await w.locator('#modal .tm-sdir', { hasText: 'Beats' }).click(); await sleep(300);
    ok(await ev(([f, id]) => !songDirs().find(x => x.id === f).ids.includes(id), [fid, P.ids[0]]), 'clicking a ticked song folder takes the song out');
    await w.locator('#modal .tm-sdir', { hasText: 'Beats' }).click(); await sleep(300);
    ok(await ev(([f, id]) => songDirs().find(x => x.id === f).ids.includes(id), [fid, P.ids[0]]), 'and clicking it again puts it back');
    ok(await ev(([c, id]) => { const k = drwVKids(col(c), '~m.tr.' + drwEnc(id)), d = k.find(x => x.k === 'sdir'); return !!d && d.name === 'Beats' && drwVKids(col(c), d.id).length === 0 && drwTrackOf(col(c), d.id).sd === true; }, [P.c, P.ids[0]]), 'the song folder shows in the Content Drawer under the song (read only)');
    await w.locator('#modal .tm-i', { hasText: 'Intro v2' }).locator('[data-act="tm-ver"]').click(); await sleep(400);
    ok(await ev(([id, v]) => trk(id).ver === v, [P.ids[0], P.vid]), 'Use on a version in the Track Menu makes it the active one');
    await w.locator('#modal .tm-i', { hasText: 'Original' }).locator('[data-act="tm-ver"]').click(); await sleep(400);
    ok(await ev(([id]) => trk(id).ver === id, [P.ids[0]]), 'and back to the Original');
    await ev(() => closeModal()); await ev(id => act('col', { dataset: { id } }), P.c); await sleep(600);
    await ev(() => { const s = songDirs().find(f => f.name === 'Beats'); window.__sd = s && s.id; });

    console.log('The row ⋯ opens the same menu');
    await ev(() => closeCtx()); await w.locator(`#list .row[data-id="${P.ids[1]}"]`).hover(); await w.locator(`#list .row[data-id="${P.ids[1]}"] [data-act="row-menu"]`).click(); await sleep(300);
    const M2 = await menu('#ctx'); ok(M2 && M2[0] === '#Night Drive' && M2.includes('Track Menu…') && M2.includes('Details…'), 'the ⋯ opens the song menu', M2);
    ok(M2 && M2.some(x => /^Versions/.test(x)), 'the song menu has Versions (owner: in the song menu and the Track Menu)', M2);

    console.log('Manage versions… and the versions screen');
    await ev(id => act('ds-vers', { dataset: { id, k: 'col' } }), P.ids[1]); await sleep(700);
    ok(await ev(() => UI.modal && UI.modal.kind === 'details' && UI.modal.x.screen === 'info'), 'Manage versions… (from Details…) opens the versions screen');
    ok(await w.locator('#modal .ds-foot', { hasText: 'Add new version' }).count() === 1 && await w.locator('#modal .ds-foot', { hasText: 'Done' }).count() === 1, 'with Add new version and Done');
    await shot('tm-versions-screen');
    await ev(() => closeModal());
    await ev(id => dsOpen(id, { inCol: true, screen: 'info' }), P.ids[0]); await sleep(600);
    ok(await w.locator('#modal .ds-ver.on', { hasText: 'Active Version' }).count() === 1, 'the active version card is labelled Active Version');
    await w.locator('#modal .ds-ver', { hasText: 'Intro v2' }).locator('[data-act="ds-vmenu"]').click(); await sleep(300);
    const VM = await menu('#ctx'); ok(VM && VM.slice(1, 6).join(',') === 'Make active,Rename,Origin ›,Export,—' && VM.includes('Delete'), "a version's ⋯: Make active, Rename, Origin ›, Export, Delete", VM);
    await shot('tm-version-dots');
    await w.locator('#ctx .ctx-i', { hasText: 'Make active' }).click(); await sleep(500);
    ok(await ev(([id, v]) => trk(id).ver === v, [P.ids[0], P.vid]), 'Make active switches the version');
    await ev(id => { const t = trk(id); dsWithEdit(id, () => act('ver-set', { dataset: { id } })); }, P.ids[0]); await ev(() => closeModal());

    console.log('The Details sheet');
    await ev(id => dsOpen(id, { inCol: true }), P.ids[0]); await sleep(700);
    const G = await ev(() => [...document.querySelectorAll('#modal .ds-grp')].map(g => [...g.querySelectorAll('.ds-row > span:not(.ds-ik), .ds-rb > span:not(.ds-ik)')].map(s => s.textContent.trim()).filter(Boolean)));
    console.log('   ', JSON.stringify(G));
    const flat = G.flat(); ok(flat.indexOf('Replace audio') > flat.indexOf('Notes') && flat.indexOf('Add to queue') > flat.indexOf('Replace audio'), 'Insights, Notes, Replace audio, Add to queue in one card', G);
    ok(G.some(g => g.join(',').startsWith('Export')) && flat.includes('Duplicate'), 'Export, Move, Duplicate in their card', G);
    ok(G[G.length - 1].includes('Delete'), 'Delete is last', G);
    await shot('tm-details');

    console.log('Replace audio');
    const n0 = await ev(id => trk(id).versions.length, P.ids[0]);
    await w.locator('#modal [data-act="ds-replace"]').click(); await w.setInputFiles('#replaudio', NEW);
    let done = false; for (let i = 0; i < 40 && !done; i++) { await sleep(250); done = await ev(([id, n]) => trk(id).versions.length > n, [P.ids[0], n0]); }
    const R = await ev(id => { const t = trk(id), v = t.versions[t.versions.length - 1]; return { n: t.versions.length, ver: t.ver, vid: v.id, name: v.name, has: !!srcs[v.id], orig: !!srcs[t.id] }; }, P.ids[0]);
    ok(R.n === n0 + 1, 'Replace audio adds a version', R);
    ok(R.ver === R.vid && R.name === 'Night Drive (final mix)', 'the new version is the active one, named after the file', R);
    ok(R.orig, 'the old audio is kept (the Original is still there)', R);
    ok(await ev(vid => DB.get(vid).then(b => !!b && b.size > 1000), R.vid), 'the new audio is saved');
    await sleep(800); ok(await ev(() => UI.modal && UI.modal.kind === 'details'), 'the Details sheet stays open');
    await shot('tm-replaced');
    await ev(() => closeModal());

    console.log('Track Menu › Add a version');
    const n1 = await ev(id => trk(id).versions.length, P.ids[1]);
    await ev(id => { closeModal(); act('ds-vaddm', { dataset: { id } }); }, P.ids[1]); await sleep(300); await w.setInputFiles('#verfile', NEW);
    done = false; for (let i = 0; i < 40 && !done; i++) { await sleep(250); done = await ev(([id, n]) => trk(id).versions.length > n, [P.ids[1], n1]); }
    ok(await ev(id => { const t = trk(id); return t.versions.length === 1 && t.ver === t.versions[0].id; }, P.ids[1]), 'Add new version… adds a version and makes it active');

    console.log('Version origin tags');
    { const id = P.ids[0], vid = P.vid;
      ok(await ev(([id]) => versMenu(trk(id), true).some(x => x.label === 'Origin tag…'), [id]), 'the Versions menu has Origin tag…');
      await ev(([id, vid]) => act('ds-vorg', { dataset: { id, k: vid + '~Compass Editor' } }), [id, vid]);
      ok(await ev(([id, vid]) => trk(id).versions.find(v => v.id === vid).origin === 'Compass Editor' && versMenu(trk(id), true).some(x => x.kbd === 'Compass Editor'), [id, vid]), 'a tag set from the menu is saved on the version and shown in the Versions menu');
      await ev(([id, vid]) => act('ds-vorg', { dataset: { id, k: vid + '~' } }), [id, vid]);
      ok(await ev(([id, vid]) => !('origin' in trk(id).versions.find(v => v.id === vid)), [id, vid]), 'No tag removes it');
      const nv = await ev(async id => { const v = await verAddBlob(trk(id), new File([new Uint8Array(2000)], 'Edit.wav', { type: 'audio/wav' }), { name: 'Edit', origin: 'Compass Editor', active: true }); return [v.origin, trk(id).ver === v.id]; }, id);
      ok(nv[0] === 'Compass Editor' && nv[1], 'a version made by the editor is tagged Compass Editor', nv);
      await ev(() => closeModal()); }

    console.log('Track view mode (T)');
    await ev(([c]) => { closeModal(); closeCtx(); act('col', { dataset: { id: c } }); }, [P.c]); await sleep(600);
    await w.locator('body').press('t'); await sleep(400);
    ok(await ev(() => S.prefs.trackTags === true && document.querySelectorAll('#list .ttag').length > 0), 'T shows tags on the song rows (and remembers the choice)');
    ok(await ev(() => [...document.querySelectorAll('#list .ttag')].some(e => /version/.test(e.textContent))), 'a song with versions is tagged with its version count');
    await w.locator('body').press('t'); await sleep(300);
    ok(await ev(() => S.prefs.trackTags === false && !document.querySelector('#list .ttag')), 'T again hides them');

    console.log('Move: recent project and Select project from library');
    const MVL = id => ev(id => trackMenu(trk(id), true).find(x => x.label === 'Move').sub.map(x => x.sep ? '—' : x.head ? '#' + x.head : x.label), id);
    const O = await ev(() => { const c = newProject('Other Place'); c.artists = []; S.cols.push(c); save(); return c.id; });
    let mv = await MVL(P.ids[1]); ok(mv[0] === 'Select project from library…' && mv[1] === '—', 'with nothing moved yet Move › starts with Select project from library…, a divider, then the places', mv);
    await ev(([o, id]) => act('bulk-copy', { dataset: { id: o, k: id } }), [O, P.ids[1]]);
    mv = await MVL(P.ids[1]); ok(mv[0] === 'Other Place' && mv[1] === 'Select project from library…' && mv[2] === '—' && /^Move to/.test(mv[3]), 'after adding a song to Other Place, Move › starts with that project, then Select project from library…, a divider, then the places', mv);
    await ev(id => act('mv-pick', { dataset: { id, k: 'move' } }), P.ids[1]); await sleep(400);
    ok(await ev(() => UI.modal && UI.modal.kind === 'projpick' && !!document.querySelector('#il-list [data-act="mv-to"]')), 'Select project from library… opens a searchable list of projects');
    await w.locator('#il-q').fill('zzz'); await sleep(200); ok(await ev(() => !document.querySelector('#il-list [data-act="mv-to"]')), 'the search narrows it');
    await w.locator('#il-q').fill('other'); await sleep(200); await w.locator('#il-list [data-act="mv-to"]', { hasText: 'Other Place' }).click(); await sleep(500);
    ok(await ev(([c, o, id]) => !col(c).tracks.includes(id) && col(o).tracks.includes(id), [P.c, O, P.ids[1]]), 'picking a project moves the song there');
    { const bm = await ev(([c]) => { act('col', { dataset: { id: c } }); const ids = col(c).tracks.slice(0, 2); const m = bulkMenu(ids), x = m.find(y => y.label === 'Move'); return { top: m.map(y => y.label || ''), sub: x ? x.sub.map(y => y.sep ? '—' : y.head ? '#' + y.head : y.label) : [] }; }, [O]);
      ok(!bm.top.includes('Add to') && bm.sub.includes('#Add to'), 'the multi-select menu has Add to inside Move ›', bm); }

    ok(!errs.length, 'no page errors', errs);
  } catch (e) { fails++; console.log('  FAIL threw ' + (e.stack || e.message)); }
  await app.close().catch(() => { }); fs.rmSync(tmp, { recursive: true, force: true });
  console.log(`\n${passes} passed, ${fails} failed`); process.exit(fails ? 1 : 0);
})();
