// Instrumentals, Undesignated playback, discs off album playback and Library › Undesignated (bh-instrumentals), end to end in the real
// Electron app. A project gets the Instrumentals drawer next to Undesignated (both handles side by side); an instrumental is linked to its
// song: it is listed as "Name (Song)" with the song a button that plays it, the song gets an Instrumental label, and the track menu has
// Play song / Play instrumental, Go to…, Link…, Unlink…. Each drawer plays as its own list and never with the project; a disc set off
// "Play with the album" is skipped by the project and plays alone. Moves in and out of the drawer (menu, real drag events, audio files
// dropped on it), deleting a linked song, Duplicate, the export zip (an Instrumentals folder; release.json keeps the links) and importing
// it back, the project download (project.json) back in, the web edit ops (webEditApply), Library › Undesignated (grouped by project,
// folders, drag onto a folder, Convert to project) and Move to Undesignated (a folder, then the project archived).
// Run (Linux):  xvfb-run -a node desktop/test/instrumentals.e2e.js
// Env: ELECTRON (electron binary), PLAYWRIGHT (module path), COMPASS_CFG (a copy of an app data folder, used as XDG_CONFIG_HOME, so it
// must contain "Tamed Player"; the test adds projects to it), SHOTS (folder for screenshots, optional). Build first: cd desktop && node make-page.js
const path = require('path'), fs = require('fs'), os = require('os');
const { _electron } = require(process.env.PLAYWRIGHT || 'playwright');
const JSZip = require('../app/lib/jszip.min.js');
const D = path.join(__dirname, '..'), SHOTS = process.env.SHOTS || '', sleep = ms => new Promise(r => setTimeout(r, ms));
const EXE = process.env.ELECTRON || path.join(D, 'node_modules/electron/dist/electron');
let fails = 0, passes = 0; const ok = (cond, what, info) => { if (cond) { passes++; console.log('  ok  ' + what); } else { fails++; console.log('  FAIL ' + what + (info !== undefined ? '  ' + JSON.stringify(info).slice(0, 700) : '')); } };
function wav(hz, secs = 1, sr = 16000) { const n = Math.round(secs * sr), b = Buffer.alloc(44 + n * 2); b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(sr, 24); b.writeUInt32LE(sr * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40); for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(Math.sin(i / sr * hz * 2 * Math.PI) * 9000), 44 + i * 2); return b; }

(async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'compass-inst-')); let pdDir = '';
  const app = await _electron.launch({ executablePath: EXE, args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', D], cwd: D, env: { ...process.env, ...(process.env.COMPASS_CFG ? { XDG_CONFIG_HOME: process.env.COMPASS_CFG } : {}) } });
  const w = await app.firstWindow(), errs = []; w.on('pageerror', e => errs.push(String(e.stack || e.message).slice(0, 400)));
  await w.setViewportSize({ width: 1500, height: 900 }).catch(() => { }); await sleep(6000);
  const shot = async n => { if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await w.screenshot({ path: path.join(SHOTS, n + '.png') }); } };
  const ev = (f, a) => w.evaluate(f, a);
  const menu = sel => ev(sel => { const m = document.querySelector(sel); if (!m) return null; return [...m.children].map(e => e.classList.contains('ctx-sep') ? '—' : e.classList.contains('ctx-head') ? '#' + e.textContent.trim() : e.querySelector('span:not(.ctx-ic)') ? e.querySelector('span:not(.ctx-ic)').textContent.trim() + (e.classList.contains('has-sub') ? ' ›' : '') : e.textContent.trim()); }, sel);
  const closeAll = () => ev(() => { closeCtx(); if (UI.modal) closeModal(); });
  const B64 = hz => wav(hz).toString('base64');
  /* a real drag: dragstart on a row, dragover and drop on a target (DataTransfer from the page) */
  const dragTo = (from, to) => ev(async ([from, to]) => { const a = document.querySelector(from), b = document.querySelector(to); if (!a || !b) return 'missing ' + (a ? to : from); const dt = new DataTransfer(), r = b.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
    a.dispatchEvent(new DragEvent('dragstart', { dataTransfer: dt, bubbles: true, cancelable: true })); b.dispatchEvent(new DragEvent('dragover', { dataTransfer: dt, bubbles: true, cancelable: true, clientX: x, clientY: y }));
    b.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true, clientX: x, clientY: y })); a.dispatchEvent(new DragEvent('dragend', { bubbles: true })); await new Promise(r => setTimeout(r, 400)); return 'ok'; }, [from, to]);
  try {
    await ev(() => { S.prefs.theme = 'dark'; applyPrefs(); });
    /* Night Drive: Intro and Second Song on disc 1, Bonus Track on disc 2, Left Out in Undesignated, Intro Beat in Instrumentals (linked to Intro), Loose Beat */
    const P = await ev(async (b64) => { const blob = s => new Blob([Uint8Array.from(atob(s), c => c.charCodeAt(0))], { type: 'audio/wav' }), ids = {};
      const mk = async (t, s) => { const f = new File([blob(s)], t + '.wav', { type: 'audio/wav' }), tr = newTrack(f, t); tr.dur = 1; tr.size = f.size; await DB.put(tr.id, f); srcs[tr.id] = URL.createObjectURL(f); S.tracks.push(tr); ids[t] = tr.id; return tr; };
      const c = newProject('Night Drive'); c.artists = ['June']; for (const [i, t] of ['Intro', 'Second Song', 'Bonus Track', 'Left Out', 'Intro Beat', 'Loose Beat', 'Spare', 'Ends'].entries()) await mk(t, b64[i % b64.length]);
      c.tracks = [ids.Intro, ids['Second Song'], ids['Bonus Track']]; c.discs = [{ id: 'dk1', name: '' }, { id: 'dk2', name: 'Bonus' }]; c.discOf = { [ids['Bonus Track']]: 'dk2' }; c.cuts = [ids['Left Out']]; c.inst = [ids['Intro Beat'], ids['Loose Beat']];
      instLink(trk(ids['Intro Beat']), trk(ids.Intro)); const c2 = newProject('Loose Ends'); c2.artists = ['June']; c2.tracks = [ids.Ends]; c2.cuts = [ids.Spare];
      S.cols.push(c, c2); save(); act('col', { dataset: { id: c.id } }); await new Promise(r => setTimeout(r, 700)); return { c: c.id, c2: c2.id, ids }; }, [B64(440), B64(550), B64(660)]);
    const I = P.ids;

    console.log('The Instrumentals drawer next to Undesignated');
    const hs = await ev(() => [...document.querySelectorAll('#list .drawers .cuts-h')].map(b => { const r = b.getBoundingClientRect(); return { t: b.textContent.trim(), top: Math.round(r.top), left: Math.round(r.left) }; }));
    ok(hs.length >= 2 && hs.length <= 5 ? hs[0].t === 'Undesignated · 1' && hs[1].t === 'Instrumentals · 2' && (hs.length === 2 || hs[2].t === 'Alternates · 0') && hs.slice(3).every((h, i) => h.t === ['Demos · 0', 'Videos · 0'][i]) : false, 'the drawer handles (Undesignated, Instrumentals, Alternates) are under the tracklist', hs);
    ok(hs.length >= 2 && hs[0].top === hs[1].top && hs[1].left > hs[0].left, 'side by side (Instrumentals to the right of Undesignated)', hs);
    await ev(() => { act('cuts-tog', { dataset: { id: S.colId } }); act('inst-tog', { dataset: { id: S.colId } }); }); await sleep(400);
    const rows = await ev(() => [...document.querySelectorAll('#list .cuts-list .row')].map(r => [r.dataset.row, r.querySelector('.meta b').textContent.trim()]));
    ok(JSON.stringify(rows) === JSON.stringify([['cut', 'Left Out'], ['inst', 'Intro Beat (Intro)'], ['inst', 'Loose Beat']]), 'the open drawers list their songs; the instrumental reads "Intro Beat (Intro)"', rows);
    ok(await ev(id => { const b = document.querySelector(`#list .row[data-id="${id}"] .meta b`); return b.scrollWidth <= b.clientWidth + 1; }, I['Intro Beat']), 'the whole "Intro Beat (Intro)" fits (the drawers span both discs)');
    ok(await ev(id => { const b = document.querySelector(`#list .row[data-id="${id}"] .meta b button.inst-of`); return !!b && b.dataset.id && trk(b.dataset.id).title === 'Intro' && b.tabIndex === 0; }, I['Intro Beat']), 'the bracket is a real, focusable button for the song');
    ok(await ev(id => /Instrumental/.test((document.querySelector(`#list .row[data-row="col"][data-id="${id}"] .inst-chip`) || {}).textContent || ''), I.Intro), 'the song has a small Instrumental label');
    await ev(() => { const d = document.querySelector('#list .drawers'); d.scrollIntoView({ block: 'center' }); }); await sleep(400); await shot('inst-drawers-dark');

    console.log('Playback: each drawer is its own list; discs off album playback');
    await w.locator(`#list .row[data-id="${I['Intro Beat']}"] .inst-of`).click({ force: true }); await sleep(500); /* force: hovering the row first swaps its number for a play icon, which shifts the title a few pixels */
    ok(await ev(id => S.cur === id, I.Intro), 'clicking the bracket plays the linked song, not the instrumental');
    await w.locator(`#list .row[data-id="${I['Intro Beat']}"] .meta`).click({ position: { x: 4, y: 4 }, force: true }); await sleep(500);
    ok(await ev(([a, b]) => S.cur === a && JSON.stringify(S.queue) === JSON.stringify([a, b]), [I['Intro Beat'], I['Loose Beat']]), 'clicking the rest of the row plays the instrumental; the queue is just Instrumentals');
    await w.locator(`#list .row[data-id="${I['Left Out']}"] .meta`).click({ position: { x: 4, y: 4 }, force: true }); await sleep(500);
    ok(await ev(id => S.cur === id && JSON.stringify(S.queue) === JSON.stringify([id]), I['Left Out']), 'a song in Undesignated plays Undesignated alone');
    await ev(id => act('play-col', { dataset: { id } }), P.c); await sleep(500);
    ok(await ev(ids => JSON.stringify(S.queue) === JSON.stringify(ids) && S.cur === ids[0], [I.Intro, I['Second Song'], I['Bonus Track']]), 'Play plays the tracklist, every disc in order, never the drawers');
    await ev(() => { closeCtx(); act('disc-solo', { dataset: { k: 'dk2' } }); }); await sleep(400);
    ok(await ev(() => col(S.colId).discs[1].solo === true && /Not in album playback/.test(document.querySelector('.dischead[data-disc="dk2"]').textContent)), 'turning off Play with the album marks the disc header');
    await ev(id => { if (S.playing) toggle(); act('play-col', { dataset: { id } }); }, P.c); await sleep(500);
    ok(await ev(ids => JSON.stringify(S.queue) === JSON.stringify(ids), [I.Intro, I['Second Song']]), 'Play skips that disc');
    await ev(() => act('col-queue', { dataset: { id: S.colId } })); ok(await ev(id => !S.queue.slice(2).includes(id), I['Bonus Track']), 'Add to queue for the project skips it too');
    await w.locator(`#list .row[data-id="${I['Bonus Track']}"] .meta`).click({ position: { x: 4, y: 4 }, force: true }); await sleep(500);
    ok(await ev(id => S.cur === id && JSON.stringify(S.queue) === JSON.stringify([id]), I['Bonus Track']), 'a song on that disc plays the disc alone');
    await ev(() => { const r = document.querySelector('[data-act="disc-menu"][data-k="dk2"]'); act('disc-menu', r); }); await sleep(300);
    const dm = await menu('#ctx'); ok(dm && dm.includes('Play with the album'), 'the disc ⋯ has Play with the album', dm); await shot('inst-disc-menu'); await closeAll();
    await ev(() => { if (S.playing) toggle(); });

    console.log('The track menu');
    const rcl = async sel => { await w.locator(sel).first().evaluate(e => e.scrollIntoView({ block: 'center' })); await sleep(400); await w.locator(sel).first().click({ button: 'right' }); await sleep(500); }; /* scroll first: a scroll closes the menu */
    await rcl(`#list .row[data-id="${I['Intro Beat']}"] .meta`);
    let M = await menu('#ctx'); console.log('   ', M.join(' | '));
    ok(M[0] === '#Intro Beat (Intro)' && await ev(() => !!document.querySelector('#ctx .ctx-head button.inst-of')), 'an instrumental\'s menu is headed "Intro Beat (Intro)", the song a button', M[0]);
    const flatL = (id, inCol) => ev(([id, inCol]) => { const f = x => x.flatMap(i => [i.label, ...(i.sub ? f(i.sub) : [])]).filter(Boolean); return f(trackMenu(trk(id), inCol)); }, [id, inCol]);
    const tmText = async id => { await ev(id => { closeCtx(); openModal('trackmenu', id); }, id); await sleep(300); const t = await ev(() => document.querySelector('#modal').textContent); await ev(() => closeModal()); return t; };
    let FL = await flatL(I['Intro Beat'], false);
    ok(M.includes('Track Menu…') && ['Move to tracklist', 'Move to disc', 'Move to undesignated', 'Remove from project'].every(x => FL.includes(x)), 'the menu has Track Menu… and the drawer moves under Move ›', M);
    let TT = await tmText(I['Intro Beat']); ok(['Play song', 'Go to song', 'Link to song…', 'Unlink song'].every(x => TT.includes(x)), 'Play song, Go to song, Link to song…, Unlink song are in the Track Menu', TT.slice(0, 300));
    await w.locator(`#list .row[data-row="col"][data-id="${I['Intro Beat']}"]`).click({ button: 'right' }).catch(() => { }); await sleep(200);
    await shot('inst-track-menu'); await closeAll();
    await rcl(`#list .row[data-row="col"][data-id="${I.Intro}"]`); M = await menu('#ctx');
    FL = await flatL(I.Intro, true); TT = await tmText(I.Intro);
    ok(M.includes('Track Menu…') && ['Move to undesignated', 'Move to instrumentals'].every(x => FL.includes(x)), 'a song\'s menu: Track Menu… and Move to instrumentals under Move ›', M);
    ok(['Play instrumental', 'Go to instrumental', 'Link instrumental…', 'Unlink instrumental'].every(x => TT.includes(x)), 'a song\'s Track Menu: Play instrumental, Link instrumental…, Unlink', TT.slice(0, 300));
    await shot('inst-song-menu');
    await ev(id => { closeCtx(); openModal('trackmenu', id); }, I.Intro); await sleep(300);
    await w.locator('#modal .tm-row button', { hasText: 'Play instrumental' }).click(); await sleep(500); ok(await ev(id => S.cur === id, I['Intro Beat']), 'Play instrumental plays it'); await ev(() => { if (S.playing) toggle(); });
    await ev(id => act('inst-go', { dataset: { id } }), I.Intro); await sleep(300); ok(await ev(id => UI.sel.has(id), I.Intro), 'Go to song picks the song on its page');

    console.log('Linking');
    await ev(id => act('inst-link', { dataset: { id, k: 'song' } }), I['Second Song']); await sleep(400);
    const lm = await ev(() => ({ h: document.querySelector('#modal h2').textContent, heads: [...document.querySelectorAll('#il-list .il-h')].map(x => x.textContent), first: [...document.querySelectorAll('#il-list .il-r b')].slice(0, 2).map(x => x.textContent) }));
    ok(lm.h === 'Link instrumental' && lm.heads[0] === 'This project’s instrumentals' && lm.heads[1] === 'Other songs in your library' && lm.first[0] === 'Intro Beat', 'Link instrumental… offers the project\'s instrumentals, then the library', lm);
    await w.locator('#il-list .il-r', { hasText: 'Loose Beat' }).click(); await sleep(300);
    ok(await ev(([i, s]) => instOf(trk(i)).includes(s), [I['Loose Beat'], I['Second Song']]), 'picking one links it (it is the instrumental of Second Song)');
    await w.locator('#il-list .il-r', { hasText: 'Intro Beat' }).click(); await sleep(300);
    ok(await ev(([i, s]) => instOf(trk(i)).includes(s) && instsFor(trk(s)).length === 2, [I['Intro Beat'], I['Second Song']]), 'a song can have more than one instrumental');
    ok(await ev(() => /Linked · click to unlink/.test(document.querySelector('#il-list').textContent)), 'linked ones say so'); await shot('inst-link-window');
    await w.locator('#il-list .il-r', { hasText: 'Intro Beat' }).click(); await sleep(300);
    ok(await ev(([i, s]) => !instOf(trk(i)).includes(s), [I['Intro Beat'], I['Second Song']]), 'clicking a linked one unlinks it'); await closeAll();
    await ev(([i, s]) => act('inst-unlink', { dataset: { id: i, k: s } }), [I['Loose Beat'], I['Second Song']]); ok(await ev(id => !trk(id).instOf, I['Loose Beat']), 'Unlink from the menu');

    console.log('Moving in and out');
    await ev(id => act('inst-out', { dataset: { id, k: 'dk2' } }), I['Loose Beat']); await sleep(300);
    ok(await ev(id => { const c = col(S.colId); return c.tracks.includes(id) && discOf(c, id) === 'dk2' && !instIds(c).includes(id); }, I['Loose Beat']), 'Move to disc › puts an instrumental on that disc');
    await ev(id => act('inst-in', { dataset: { id } }), I['Loose Beat']); await sleep(300);
    ok(await ev(id => { const c = col(S.colId); return !c.tracks.includes(id) && instIds(c).includes(id) && !(c.discOf || {})[id]; }, I['Loose Beat']), 'Move to instrumentals takes it off the tracklist');
    await ev(id => act('inst-cuts', { dataset: { id } }), I['Loose Beat']); await sleep(300);
    ok(await ev(id => { const c = col(S.colId); return cutIds(c).includes(id) && !instIds(c).includes(id); }, I['Loose Beat']), 'Move to undesignated from Instrumentals');
    await ev(() => { UI.instOpen = { [S.colId]: true }; UI.cutsOpen = { [S.colId]: true }; renderList(); }); await sleep(300);
    ok(await dragTo(`#list .row[data-row="cut"][data-id="${I['Loose Beat']}"]`, '#list .instd .cuts-h') === 'ok' && await ev(id => instIds(col(S.colId)).includes(id) && !cutIds(col(S.colId)).includes(id), I['Loose Beat']), 'dragging a song from Undesignated onto Instrumentals moves it');
    ok(await dragTo(`#list .row[data-row="inst"][data-id="${I['Loose Beat']}"]`, `#list .row[data-row="col"][data-id="${I['Second Song']}"]`) === 'ok' && await ev(id => col(S.colId).tracks.includes(id), I['Loose Beat']), 'dragging it out onto the tracklist puts it there');
    ok(await dragTo(`#list .row[data-row="col"][data-id="${I['Loose Beat']}"]`, '#list .instd .cuts-list') === 'ok' && await ev(id => instIds(col(S.colId)).includes(id) && !col(S.colId).tracks.includes(id), I['Loose Beat']), 'and back into the open Instrumentals list');
    const dropped = await ev(async b64 => { const c = col(S.colId), before = new Set(S.tracks.map(t => t.id)), dt = new DataTransfer(); dt.items.add(new File([Uint8Array.from(atob(b64), x => x.charCodeAt(0))], 'Outro Beat.wav', { type: 'audio/wav' }));
      const el = document.querySelector('#list .instd .cuts-h'), r = el.getBoundingClientRect(), o = { dataTransfer: dt, bubbles: true, cancelable: true, clientX: r.left + 5, clientY: r.top + 5 }; el.dispatchEvent(new DragEvent('dragover', o)); el.dispatchEvent(new DragEvent('drop', o));
      await new Promise(r => setTimeout(r, 2500)); const n = S.tracks.filter(t => !before.has(t.id)); return { n: n.map(t => t.title), inInst: n.every(t => instIds(c).includes(t.id)), onTl: n.some(t => c.tracks.includes(t.id)) }; }, B64(330));
    ok(dropped.n.length === 1 && dropped.inInst && !dropped.onTl, 'audio files dropped on the drawer go straight into it', dropped);

    console.log('Deleting a song drops its links; Duplicate keeps them');
    const dup = await ev(async id => { await duplicateProject(id, true); const src = col(id), c = S.cols[S.cols.indexOf(src) + 1]; return { name: c.name, inst: instIds(c).map(x => trk(x).title), link: instOf(trk(c.inst.find(x => trk(x).title === 'Intro Beat'))).map(x => trk(x).title) }; }, P.c);
    ok(dup.name === 'Night Drive (copy)' && dup.inst.includes('Intro Beat') && JSON.stringify(dup.link) === '["Intro"]', 'Duplicate keeps the drawer and the links in the copy', dup);
    const del = await ev(([s, i]) => { const x = newTrack(null, 'Temp'); x.instOf = [s]; S.tracks.push(x); instLink(trk(i), x); trashTrack(x); return { gone: !instOf(trk(i)).includes(x.id) && !(trk(i).instOf || []).includes(x.id) }; }, [I.Intro, I['Intro Beat']]);
    ok(del.gone, 'deleting a linked song removes the link from its instrumental');

    console.log('Export zip and import');
    const zipB64 = await ev(async id => { const real = window.claude; let got = null; window.claude = { use: async () => ({ save: async ({ filename, data }) => { got = { filename, data }; return { status: 'saved' }; } }) };
      try { await exportDisc(id, 'full'); } finally { window.claude = real; } const ab = await got.data.arrayBuffer(); let s = ''; const u = new Uint8Array(ab); for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768)); return btoa(s); }, P.c);
    const Z = await JSZip.loadAsync(Buffer.from(zipB64, 'base64')), names = Object.keys(Z.files), relF = names.find(n => /release\.json$/.test(n)), rel = relF && JSON.parse(await Z.file(relF).async('string'));
    ok(names.some(n => /\/Instrumentals\/Intro Beat\.wav$/.test(n)) && names.some(n => /\/Instrumentals\/Loose Beat\.wav$/.test(n)) && names.some(n => /\/Tracks\/01 Intro\.wav$/.test(n)), 'the export has the instrumentals in an Instrumentals folder', names.filter(n => !/3D CD/.test(n)));
    ok(rel && Array.isArray(rel.instrumentals) && rel.instrumentals.some(x => x.title === 'Intro Beat' && x.of[0] === 'Intro' && x.n[0] === 1), 'release.json keeps the links', rel && rel.instrumentals);
    fs.writeFileSync(path.join(tmp, 'export.zip'), Buffer.from(zipB64, 'base64'));
    const imp = await ev(async b64 => { const c = newProject('Imported'); c.artists = []; S.cols.push(c); act('col', { dataset: { id: c.id } }); await new Promise(r => setTimeout(r, 300));
      await importZipInto(c, [new File([Uint8Array.from(atob(b64), x => x.charCodeAt(0))], 'export.zip', { type: 'application/zip' })]); await new Promise(r => setTimeout(r, 300)); if (UI.modal) closeModal(); /* after the window has opened (it opens on the next frame) */
      return { tl: colTracks(c).map(t => t.title), inst: instIds(c).map(x => trk(x).title), link: instIds(c).map(x => instOf(trk(x)).map(y => trk(y).title).join('+')), mine: instIds(c).every(x => !c.tracks.includes(x)) }; }, zipB64);
    ok(JSON.stringify(imp.tl.slice(0, 2)) === '["Intro","Second Song"]' && imp.inst.includes('Intro Beat') && imp.mine, 'importing the export puts the Instrumentals folder into the drawer', imp);
    ok(imp.link[imp.inst.indexOf('Intro Beat')] === 'Intro', 'and links Intro Beat to the imported Intro again', imp);
    /* the project download (project.json): saved to a folder here, zipped, imported into a new project */
    /* (into a folder under the default data folder: anywhere else the app first asks whether to allow it) */
    const PD = await ev(async id => { const d = (await tpDesktop.pdir.def()).replace(/[\\/]+$/, '') + '/compass-e2e-inst-' + uid(); await saveToDataFolder(col(id), { dir: d, quiet: true }); return d; }, P.c); pdDir = PD;
    const pz = new JSZip(); for (const f of fs.readdirSync(PD, { recursive: true })) { const full = path.join(PD, f); if (fs.statSync(full).isFile()) pz.file('Night Drive/' + f.split(path.sep).join('/'), fs.readFileSync(full)); }
    const pj = JSON.parse(fs.readFileSync(path.join(PD, 'project.json'), 'utf8')); ok(pj.tracks.some(t => t.place === 'inst' && t.title === 'Intro Beat' && /^Instrumentals\//.test(t.file)), 'the project download has the instrumentals (place "inst", their own folder)');
    const pzB64 = (await pz.generateAsync({ type: 'nodebuffer' })).toString('base64');
    const imp2 = await ev(async b64 => { const c = newProject('Restored'); c.artists = []; S.cols.push(c); await importZipInto(c, [new File([Uint8Array.from(atob(b64), x => x.charCodeAt(0))], 'Night Drive.zip', { type: 'application/zip' })]); await new Promise(r => setTimeout(r, 300)); if (UI.modal) closeModal();
      const T = c.tracks.map(trk); return { tl: T.map(t => t.title), inst: instIds(c).map(x => trk(x).title), link: instIds(c).map(x => instOf(trk(x)).map(y => c.tracks.includes(y) ? 'here:' + trk(y).title : 'other').join('+')) }; }, pzB64);
    ok(imp2.inst.includes('Intro Beat') && !imp2.tl.includes('Intro Beat') && imp2.link[imp2.inst.indexOf('Intro Beat')] === 'here:Intro', 'importing the project download keeps the drawer and links the new copies', imp2);

    console.log('Web edits (webEditApply)');
    const we = await ev(async ([c, s, ins, lo]) => { const E = { skip: new Set() }, ap = o => webEditApply(null, o, E), C = col(c), out = {};
      out.toInst = await ap({ op: 'moveToInst', colId: c, trackId: s }); out.inInst = instIds(C).includes(s) && !C.tracks.includes(s);
      out.fromInst = await ap({ op: 'moveFromInst', colId: c, trackId: s, to: 'tracks', disc: 'dk1' }); out.back = C.tracks.includes(s);
      out.link = await ap({ op: 'linkInst', trackId: lo, songId: s }); out.linked = instOf(trk(lo)).includes(s); out.unlink = await ap({ op: 'unlinkInst', trackId: lo, songId: s }); out.unlinked = !instOf(trk(lo)).includes(s);
      out.disc = await ap({ op: 'setDiscPlay', colId: c, discId: 'dk2', on: true }); out.discOn = !C.discs[1].solo;
      out.hide = await ap({ op: 'setProjectMeta', colId: c, fields: { instHidden: true } }); out.hidden = C.instHidden === true; C.instHidden = false;
      await ap({ op: 'moveToCuts', colId: c, trackId: lo }); out.rmCut = await ap({ op: 'removeTrack', colId: c, trackId: lo }); out.cutGone = !cutIds(C).includes(lo);
      out.add = await ap({ op: 'addTrack', colId: c, inst: true, track: { id: 'webinst1', title: 'Web Beat', ext: 'mp3' } }); out.addInst = (C.inst || []).includes('webinst1') && !C.tracks.includes('webinst1'); return out; }, [P.c, I['Second Song'], I['Intro Beat'], I['Loose Beat']]);
    ok(we.toInst === true && we.inInst && we.fromInst === true && we.back, 'moveToInst and moveFromInst', we);
    ok(we.link === true && we.linked && we.unlink === true && we.unlinked, 'linkInst and unlinkInst', we);
    ok(we.disc === true && we.discOn && we.hide === true && we.hidden, 'setDiscPlay and instHidden', we);
    ok(we.rmCut === true && we.cutGone, 'removeTrack from the web takes a song out of Undesignated (was ignored)', we);
    ok(we.add === true && we.addInst, 'addTrack with inst puts a web upload into Instrumentals', we);

    console.log('Library › Undesignated');
    await closeAll(); await sleep(300);
    await ev(() => { act('nav', { dataset: { view: 'library' } }); S.view = 'library'; act('libtab', { dataset: { k: 'undes' } }); }); await sleep(600);
    const ul = await ev(() => ({ foot: ((document.querySelector('.songs-foot') || {}).textContent || '').trim(), groups: [...document.querySelectorAll('#list .ud-g .ud-h b')].map(b => b.textContent), rows: [...document.querySelectorAll('#list .row[data-row="undes"]')].length, n: undesCount() }));
    ok(/^Undesignated · \d+/.test(ul.foot) && /All songs/.test(ul.foot) && /Artists/.test(ul.foot), 'the Songs button at the bottom shows Undesignated · N, switches to All songs, with Artists beside it', ul);
    ok(ul.groups.includes('Loose Ends') && ul.groups.includes('Night Drive') && ul.rows === ul.n, 'every undesignated song, grouped by project', ul);
    await shot('inst-lib-undes');
    await w.locator(`#list .row[data-row="undes"][data-id="${I.Spare}"] .meta`).click({ position: { x: 4, y: 4 }, force: true }); await sleep(500);
    ok(await ev(id => S.cur === id && JSON.stringify(S.queue) === JSON.stringify([id]), I.Spare), 'a tap plays that project\'s Undesignated alone'); await ev(() => { if (S.playing) toggle(); });
    await w.locator(`#list .row[data-row="undes"][data-id="${I.Spare}"]`).click({ button: 'right' }); await sleep(600); M = await menu('#ctx');
    ok(['Move ›', 'Versions ›', 'Status ›', 'Notes…', 'Share ›', 'Remove from Undesignated', 'Track Menu…'].every(x => M.includes(x)), 'its track menu: the project song menu, with Move (tracklist, instrumentals, project, folder)', M);
    { const mv = await ev(id => { const m = udMenu(trk(id), (udHome(id) || {}).id), x = m.find(y => y.label === 'Move'); return x ? x.sub.map(y => y.label) : []; }, I.Spare); ok(['Select project from library…', 'Move to tracklist', 'Move to instrumentals', 'Move to folder'].every(x => mv.includes(x)) && mv.indexOf('Select project from library…') < mv.indexOf('Move to tracklist'), 'Move holds Select project from library…, then tracklist, instrumentals and folder', mv); } await closeAll();
    const f1 = await ev(() => { const f = udNewDir('Ideas'); save(); refresh(); return f.id; }); await sleep(400);
    ok(await dragTo(`#list .row[data-row="undes"][data-id="${I.Spare}"]`, `.ud-dirs [data-udrop="${f1}"]`) === 'ok' && await ev(([f, id]) => cutDirs().find(x => x.id === f).ids.includes(id), [f1, I.Spare]), 'dragging a song onto a folder files it there');
    ok(await ev(id => udDirOf(id) && !document.querySelector(`#list .ud-g .row[data-id="${id}"]`), I.Spare), 'and it leaves its project group');
    await ev(f => act('ud-open', { dataset: { k: f } }), f1); await sleep(400);
    ok(await ev(id => /Ideas/.test(document.querySelector('.ud-name').textContent) && !!document.querySelector(`#list .row[data-id="${id}"]`), I.Spare), 'opening the folder lists its songs'); await shot('inst-lib-folder');
    await ev(f => act('ud-open', { dataset: { k: '' } }), f1); await sleep(300);
    await w.locator(`.ud-dirs [data-udrop="${f1}"]`).click({ button: 'right' }); await sleep(600); M = await menu('#ctx'); ok(M.includes('Convert to project') && M.includes('Delete folder') && M.includes('Rename…'), 'right-click a folder: Rename, Convert to project, Delete', M);
    await shot('inst-folder-menu'); await w.locator('#ctx .ctx-i', { hasText: 'Convert to project' }).click(); await sleep(400); await w.locator('[data-act="confirm-ok"]').click(); await sleep(600);
    ok(await ev(([id, c2]) => { const c = col(S.colId); return S.view === 'collection' && c.name === 'Ideas' && JSON.stringify(c.tracks) === JSON.stringify([id]) && !cutIds(col(c2)).includes(id) && !cutDirs().some(f => f.name === 'Ideas'); }, [I.Spare, P.c2]), 'Convert to project: a new project with the folder\'s songs, out of their old drawer; the folder goes');
    await ev(c => act('proj-undes', { dataset: { id: c } }), P.c2); await sleep(400); await w.locator('[data-act="confirm-ok"]').click(); await sleep(600);
    ok(await ev(([c, e]) => { const C = col(c), f = cutDirs().find(x => x.name === 'Loose Ends (undesignated)'); return C.archived === true && JSON.stringify(C.tracks) === JSON.stringify([e]) && !!f && f.ids.includes(e) && S.libTab === 'undes' && UI.udDir === f.id; }, [P.c2, I.Ends]), 'Move to Undesignated: a folder "Loose Ends (undesignated)", the project archived as it was');
    await ev(() => { refresh(); }); await sleep(300); await shot('inst-after-move-to-undes');
    const doc = await ev(() => { const d = libDoc(); return { dirs: Array.isArray(d.cutDirs) && d.cutDirs.length, inst: d.cols.some(c => Array.isArray(c.inst) && c.inst.length), link: d.tracks.some(t => Array.isArray(t.instOf)), solo: d.cols.some(c => (c.discs || []).some(x => 'solo' in x) || true) }; });
    ok(doc.dirs && doc.inst && doc.link, 'the cloud library carries cutDirs, c.inst and t.instOf', doc);
    const bad = errs.filter(e => !/play\(\)|NotSupported|interrupted|AbortError/.test(e)); ok(!bad.length, 'no page errors', bad);
  } catch (e) { fails++; console.log('  FAIL crashed: ' + (e.stack || e)); }
  finally { fs.rmSync(tmp, { recursive: true, force: true }); if (pdDir && /compass-e2e-inst-/.test(pdDir)) fs.rmSync(pdDir, { recursive: true, force: true }); await app.close().catch(() => { }); console.log(`\n${passes} passed, ${fails} failed`); process.exit(fails ? 1 : 0); }
})();
