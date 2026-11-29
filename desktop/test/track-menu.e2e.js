// Song menu after Untitled's (bh-trackmenu), end to end in the real Electron app: the right-click menu and the row ⋯ open the same menu,
// its groups and order (project name on top · Play, Add to queue · Details…, Rename, Edit · Export, Duplicate ›, Add to ›, Song folder ›,
// Status ›, Versions › · Link instrumental… · Move to undesignated, Move to instrumentals, Remove from project, Delete), Versions › lists the versions with the active one ticked and
// switches it, Manage versions… opens the versions screen (Make active in a version's ⋯), and Replace audio adds the new file as a new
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
    const want = ['Play', 'Add to queue', 'Write lyrics', '—', 'Details…', 'Rename', 'Edit', '—', 'Export MP3', 'Export settings… ›', 'Send to phone', 'Move ›', 'Duplicate ›', 'Add to ›', 'Song folder ›', 'Status ›', 'Versions ›', '—', 'Link instrumental…', '—', 'Move to undesignated', 'Move to instrumentals', 'Remove from project', 'Delete']; /* bh-instrumentals: Link instrumental…, Move to instrumentals */
    const got = M.slice(1).filter(x => !/^Open in |^Link DAW/.test(x)), noMove = want.filter(x => x !== 'Move ›'); /* Move › shows only when there is another project to move to */
    ok(JSON.stringify(got) === JSON.stringify(want) || JSON.stringify(got) === JSON.stringify(noMove), 'groups and order match Untitled, plus Versions ›', got);
    ok(await ev(() => !!document.querySelector('#ctx .ctx-i.danger') && document.querySelector('#ctx .ctx-i.danger').textContent.trim() === 'Delete'), 'Delete is the red item');
    ok(/Demo/.test(await w.locator('#ctx .ctx-i.has-sub', { hasText: 'Status' }).textContent()), 'Status › shows the current status');
    ok(/Original/.test(await w.locator('#ctx .ctx-i.has-sub', { hasText: 'Versions' }).textContent()), 'Versions › shows the active version');
    await shot('tm-menu');
    const A = await sub('Add to'); ok(A && A[0] === 'Queue', 'Add to › starts with Queue', A);
    const V = await sub('Versions'); console.log('   ', (V || []).join(' | '));
    ok(V && /^Intro v2/.test(V[0]) && /^Original/.test(V[1]) && V.includes('Add new version…') && V.includes('Manage versions…'), 'Versions › lists the versions newest first, then Add new version… and Manage versions…', V);
    ok(await ev(() => { const r = [...document.querySelectorAll('#ctxsub .ctx-i')]; return !!r[1].querySelector('svg') && !!r[0].querySelector('.ctx-ic'); }), 'the active version (Original) is ticked, the other is not');
    await shot('tm-versions-sub');
    await w.locator('#ctxsub .ctx-i', { hasText: 'Intro v2' }).click(); await sleep(400);
    ok(await ev(([id, v]) => trk(id).ver === v, [P.ids[0], P.vid]), 'clicking a version in Versions › makes it the active one');
    await w.locator(`#list .row[data-id="${P.ids[0]}"]`).click({ button: 'right' }); await sleep(300);
    ok(/Intro v2/.test(await w.locator('#ctx .ctx-i.has-sub', { hasText: 'Versions' }).textContent()), 'the menu now shows Intro v2 as active');
    await sub('Versions'); ok(await ev(() => { const r = [...document.querySelectorAll('#ctxsub .ctx-i')]; return !!r[0].querySelector('svg') && !r[1].querySelector('svg'); }), 'and Versions › ticks it');
    await w.locator('#ctxsub .ctx-i', { hasText: 'Original' }).click(); await sleep(400);
    ok(await ev(([id]) => trk(id).ver === id, [P.ids[0]]), 'and back to the Original');

    console.log('The row ⋯ opens the same menu');
    await ev(() => closeCtx()); await w.locator(`#list .row[data-id="${P.ids[1]}"]`).hover(); await w.locator(`#list .row[data-id="${P.ids[1]}"] [data-act="row-menu"]`).click(); await sleep(300);
    const M2 = await menu('#ctx'); ok(M2 && M2[0] === '#Night Drive' && M2.includes('Versions ›') && M2.includes('Details…'), 'the ⋯ opens the song menu', M2);

    console.log('Manage versions… and the versions screen');
    await sub('Versions'); await w.locator('#ctxsub .ctx-i', { hasText: 'Manage versions' }).click(); await sleep(700);
    ok(await ev(() => UI.modal && UI.modal.kind === 'details' && UI.modal.x.screen === 'info'), 'Manage versions… opens the versions screen');
    ok(await w.locator('#modal .ds-foot', { hasText: 'Add new version' }).count() === 1 && await w.locator('#modal .ds-foot', { hasText: 'Done' }).count() === 1, 'with Add new version and Done');
    await shot('tm-versions-screen');
    await ev(() => closeModal());
    await ev(id => dsOpen(id, { inCol: true, screen: 'info' }), P.ids[0]); await sleep(600);
    ok(await w.locator('#modal .ds-ver.on', { hasText: 'Active Version' }).count() === 1, 'the active version card is labelled Active Version');
    await w.locator('#modal .ds-ver', { hasText: 'Intro v2' }).locator('[data-act="ds-vmenu"]').click(); await sleep(300);
    const VM = await menu('#ctx'); ok(VM && VM.slice(1, 5).join(',') === 'Make active,Rename,Export,—' && VM.includes('Delete'), "a version's ⋯: Make active, Rename, Export, Delete", VM);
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

    console.log('Versions › Add new version…');
    await w.locator(`#list .row[data-id="${P.ids[1]}"]`).click({ button: 'right' }); await sleep(300); await sub('Versions');
    const n1 = await ev(id => trk(id).versions.length, P.ids[1]);
    await w.locator('#ctxsub .ctx-i', { hasText: 'Add new version' }).click(); await w.setInputFiles('#verfile', NEW);
    done = false; for (let i = 0; i < 40 && !done; i++) { await sleep(250); done = await ev(([id, n]) => trk(id).versions.length > n, [P.ids[1], n1]); }
    ok(await ev(id => { const t = trk(id); return t.versions.length === 1 && t.ver === t.versions[0].id; }, P.ids[1]), 'Add new version… adds a version and makes it active');

    ok(!errs.length, 'no page errors', errs);
  } catch (e) { fails++; console.log('  FAIL threw ' + (e.stack || e.message)); }
  await app.close().catch(() => { }); fs.rmSync(tmp, { recursive: true, force: true });
  console.log(`\n${passes} passed, ${fails} failed`); process.exit(fails ? 1 : 0);
})();
