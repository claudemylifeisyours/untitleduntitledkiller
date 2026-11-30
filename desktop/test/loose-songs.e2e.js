// Library › All songs › "Not in a project" (the loose songs): a song leaves that list, and its count, the moment it is moved, added or duplicated into a project.
// Run (Linux):  xvfb-run -a -s "-screen 0 1600x1000x24" node desktop/test/loose-songs.e2e.js     Build first: cd desktop && node make-page.js
// Env: COMPASS_CFG (an app data folder, used as XDG_CONFIG_HOME; the test replaces its library), SHOTS (screenshots folder, light and dark), ELECTRON, PLAYWRIGHT.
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
  const shot = async n => { if (!SHOTS) return; fs.mkdirSync(SHOTS, { recursive: true }); for (const t of ['dark', 'light']) { await ev(t => { S.prefs.theme = t; applyPrefs(); }, t); await sleep(500); await w.screenshot({ path: path.join(SHOTS, n + '-' + t + '.png') }); } };
  try {
    await ev(() => { const T = (title, i) => newTrack(null, title, 'Tom Ray', { ext: 'mp3', status: 'demo', dur: 150 + i * 7, added: Date.now() - i * 6e4, file: false });
      const t = {}; ['Alpha', 'Bravo', 'Charlie', 'Delta', 'Echo', 'Foxtrot', 'Golf'].forEach((n, i) => { t[n] = T('Loose ' + n, i + 1); }); t.In = T('Already In', 9);
      const P = (name, ids) => ({ ...newProject(name), tracks: ids.map(k => t[k].id) });
      S.tracks = Object.values(t); S.cols = [P('Project One', ['In']), P('Project Two', [])];
      S.songDirs = []; S.songDir = 'loose'; S.filter = 'all'; S.q = ''; Reflect.deleteProperty(S.prefs, 'songSrc');
      window.__T = Object.fromEntries(Object.entries(t).map(([k, v]) => [k, v.id])); save(); S.view = 'library'; S.libTab = 'tracks'; refresh(); });
    await sleep(500);
    const rows = () => ev(() => [...document.querySelectorAll('#list .row[data-id]')].map(r => (trk(r.dataset.id) || {}).title).sort());
    const chip = () => ev(() => +document.querySelector('.sdir[data-k="loose"] em').textContent);
    const ids = (...n) => ev(n => n.map(k => __T[k]), n);
    const P = n => ev(n => S.cols.find(c => c.name === n).id, n);
    const names = a => a.map(x => 'Loose ' + x).sort();
    console.log('Not in a project');
    ok(JSON.stringify(await rows()) === JSON.stringify(names(['Alpha', 'Bravo', 'Charlie', 'Delta', 'Echo', 'Foxtrot', 'Golf'])) && await chip() === 7, 'it lists the 7 songs that are in no project, and the count says 7', [await rows(), await chip()]);
    await shot('loose-start');

    await ev(a => { sendTracks([a[0]], a[1], false); }, [(await ids('Alpha'))[0], await P('Project One')]); await sleep(400);
    ok(!(await rows()).includes('Loose Alpha') && await chip() === 6, 'Add to a project: the song leaves the list and the count goes to 6', [await rows(), await chip()]);

    await ev(a => { sendTracks([a[0]], a[1], true); }, [(await ids('Bravo'))[0], await P('Project Two')]); await sleep(400);
    ok(!(await rows()).includes('Loose Bravo') && await chip() === 5, 'Move to a project: the song leaves the list and the count goes to 5', [await rows(), await chip()]);

    await ev(a => dupTracks([a[0]], a[1]), [(await ids('Charlie'))[0], await P('Project One')]); await sleep(600);
    ok(!(await rows()).some(x => /Charlie/.test(x)) && await chip() === 4, 'Duplicate › To another project: the original leaves the list and the count goes to 4 (the copy is in the project)', [await rows(), await chip()]);
    ok(await ev(() => S.cols.find(c => c.name === 'Project One').tracks.some(id => /Charlie \(copy\)/.test(trk(id).title))), 'and the copy is in that project');

    await ev(a => { UI.sel.add(a[0]); UI.sel.add(a[1]); act('bulk-copy', { dataset: { k: a.slice(0, 2).join(','), id: a[2] } }); }, [...(await ids('Delta', 'Echo')), await P('Project Two')]); await sleep(400);
    ok(JSON.stringify(await rows()) === JSON.stringify(names(['Foxtrot', 'Golf'])) && await chip() === 2, 'several songs at once (the Add to menu): both leave, the count goes to 2', [await rows(), await chip()]);

    await ev(a => dupTracks([a[0]]), [(await ids('Foxtrot'))[0]]); await sleep(600);
    ok(await chip() === 3 && (await rows()).includes('Loose Foxtrot') && (await rows()).includes('Loose Foxtrot (copy)'), 'Duplicate › Here: the song stays and its copy joins it, both in no project (3)', [await rows(), await chip()]);

    await ev(() => { S.songDir = ''; refresh(); }); await sleep(300);
    const all = await rows();
    ok(all.includes('Loose Alpha') && all.includes('Loose Charlie') && all.includes('Loose Echo'), 'All songs still has every song');
    await ev(() => { S.songDir = 'loose'; refresh(); }); await sleep(300);
    ok(await ev(() => /Delete songs in no project \(3\)/.test((document.querySelector('[data-act="loose-del"]') || {}).textContent || '')), 'the "Delete songs in no project" button follows the same count (3)');
    await shot('loose-after');

    await ev(() => { S.cols.find(c => c.name === 'Project Two').tracks = []; S.cols.find(c => c.name === 'Project One').tracks = []; save(); refresh(); }); await sleep(400);
    ok(await chip() >= 7, 'if the projects no longer hold the songs they are back in the list (nothing is hidden for good)', await chip());
  } catch (e) { fails++; console.log('  FAIL (error) ' + (e.stack || e)); }
  ok(errs.length === 0, 'no page errors', errs);
  console.log(`\n${passes} passed, ${fails} failed`); await app.close().catch(() => { }); process.exit(fails ? 1 : 0);
})();
