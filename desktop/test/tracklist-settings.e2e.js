// Tracklist settings, end to end in the real Electron app: up to 3 custom tracklists (play and export use the one in use), bulk casing with a preview and undo,
// the featured-artist display (display only), README on export, and the defaults in Settings. Run: xvfb-run -a node desktop/test/tracklist-settings.e2e.js  (build first: cd desktop && node make-page.js)
// Run (Linux):  xvfb-run -a node desktop/test/no-gap.e2e.js     Build first: cd desktop && node make-page.js
const path = require('path'), fs = require('fs'), os = require('os');
const { _electron } = require(process.env.PLAYWRIGHT || 'playwright');
const D = path.join(__dirname, '..'), sleep = ms => new Promise(r => setTimeout(r, ms));
const EXE = process.env.ELECTRON || path.join(D, 'node_modules/electron/dist/electron');
let fails = 0, passes = 0; const ok = (cond, what, info) => { if (cond) { passes++; console.log('  ok  ' + what); } else { fails++; console.log('  FAIL ' + what + (info !== undefined ? '  ' + JSON.stringify(info).slice(0, 600) : '')); } };
function wav(hz, secs, sr = 22050) { const n = Math.round(secs * sr), b = Buffer.alloc(44 + n * 2); b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(sr, 24); b.writeUInt32LE(sr * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40); for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(Math.sin(i / sr * hz * 2 * Math.PI) * 9000), 44 + i * 2); return b; }
(async () => {
  if (!process.env.COMPASS_CFG) process.env.COMPASS_CFG = await require('./make-fixture').fresh();
  const app = await _electron.launch({ executablePath: EXE, args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', D], cwd: D, env: { ...process.env, XDG_CONFIG_HOME: process.env.COMPASS_CFG } });
  const w = await app.firstWindow(), errs = []; w.on('pageerror', e => errs.push(String(e.stack || e.message).slice(0, 400)));
  await w.setViewportSize({ width: 1500, height: 900 }).catch(() => { }); await sleep(6000);
  const ev = (f, a) => w.evaluate(f, a);
  try {
    const P = await ev(async bs => { const blob = s => new Blob([Uint8Array.from(atob(s), c => c.charCodeAt(0))], { type: 'audio/wav' }); const c = newProject('Night Drive'); c.artists = ['Mira']; const ids = [];
      const titles = ['the long way home', 'RUN AWAY', 'Dancing in the Dark', 'one more time'];
      for (const [i, s] of bs.entries()) { const f = new File([blob(s)], 'T' + i + '.wav', { type: 'audio/wav' }), tr = newTrack(f, titles[i]); tr.dur = 5 + i; await DB.put(tr.id, f); srcs[tr.id] = URL.createObjectURL(f); S.tracks.push(tr); c.tracks.push(tr.id); ids.push(tr.id); }
      trk(ids[1]).features = ['Kai']; trk(ids[1]).featPlace = { Kai: 'artist' }; trk(ids[1]).credits = [{ role: 'Producer', name: 'Ola' }];
      S.cols.push(c); save(); act('col', { dataset: { id: c.id } }); await new Promise(r => setTimeout(r, 700)); return { c: c.id, ids }; }, [wav(440, 5), wav(550, 5), wav(660, 5), wav(770, 5)].map(b => b.toString('base64')));
    const C = () => ev(c => col(c), P.c);
    console.log('Menu');
    ok(await ev(c => { const m = compactMenu(projectMenuBase(col(c)), col(c)), g = m.find(x => x.label === 'Edit'); return !!g && g.sub.some(x => x.act === 'tl-open' && x.label === 'Tracklist settings…'); }, P.c), "Edit › Tracklist settings… is in the project's menu");
    await ev(c => act('tl-open', { dataset: { id: c } }), P.c); await sleep(500);
    ok(await ev(() => UI.modal && UI.modal.kind === 'tlset' && !!document.querySelector('#tl-body')), 'the window opens');

    console.log('Custom tracklists');
    for (const nm of ['Clean', 'Radio', 'Vinyl']) { const p = ev(() => act('tl-new', { dataset: { id: '', k: '' } })); await sleep(400); await ev(n => { const i = document.querySelector('#modal input'); i.value = n; document.querySelector('#modal [data-act="ask-ok"], #modal .btn.primary').click(); }, nm); await p.catch(() => { }); await sleep(500); }
    ok(await ev(c => (col(c).tlists || []).map(l => l.name).join(), P.c) === 'Clean,Radio,Vinyl', 'three lists saved from the current tracklist');
    ok(await ev(c => col(c).tlists.every(l => l.ids.length === 4), P.c), 'each starts as a copy of the main one');
    ok(await ev(() => document.querySelector('[data-act="tl-new"]').disabled), 'a fourth one is not allowed');
    await ev(c => { const l = col(c).tlists[1]; l.ids = [l.ids[3], l.ids[1]]; save(); act('tl-use', { dataset: { k: l.id } }); }, P.c); await sleep(300);
    ok(await ev(c => tlTracks(col(c)).map(t => t.title).join('|'), P.c) === 'one more time|RUN AWAY', 'the list in use decides the order and selection');
    ok(await ev(c => playTracks(col(c)).map(t => t.id).join() === col(c).tlists[1].ids.join(), P.c), 'play uses the list in use');
    ok(await ev(c => colTracks(col(c)).length === 4, P.c), 'the main tracklist is untouched');
    await ev(c => act('tl-use', { dataset: { k: 'main' } }), P.c); await sleep(200);
    ok(await ev(c => !col(c).tlActive && playTracks(col(c)).length === 4, P.c), 'Main tracklist goes back to the default');
    await ev(c => act('tl-del', { dataset: { k: col(c).tlists[2].id } }), P.c); await sleep(200);
    ok(await ev(c => col(c).tlists.length === 2 && !document.querySelector('[data-act="tl-new"]').disabled, P.c), 'a list can be deleted');

    console.log('Casing');
    await ev(() => { const s = document.querySelector('[data-tlk="casing"]'); s.value = 'title'; s.dispatchEvent(new Event('change', { bubbles: true })); }); await sleep(300);
    const pv = await ev(() => [...document.querySelectorAll('.tl-pr')].map(x => x.innerText.replace(/\s+/g, ' ')));
    ok(pv.length === 3 && pv.some(x => /Dancing in the Dark/.test(x)) === false && pv.some(x => /The Long Way Home/.test(x)) && pv.some(x => /Run Away/.test(x)), 'the preview lists before and after, only for titles that change', pv);
    { const got = await ev(() => tlCase('the lord of the rings: a tale', 'title') + '|' + tlCase('IT’S a Test.', 'sentence') + '|' + tlCase('x-ray vision', 'title')); ok(got === 'The Lord of the Rings: A Tale|It’s a test.|X-Ray Vision', 'Title Case and Sentence case rules', got); }
    ok(await ev(c => col(c).tlset && col(c).tlset.casing === 'title' && trk(col(c).tracks[0]).title === 'the long way home', P.c), 'choosing a style changes no title yet');
    await ev(() => document.querySelector('[data-act="tl-apply"]').click()); await sleep(400);
    ok(await ev(c => colTracks(col(c)).map(t => t.title).join('|'), P.c) === 'The Long Way Home|Run Away|Dancing in the Dark|One More Time', 'Apply changes the titles');
    await ev(() => luUndo()); await sleep(300);
    ok(await ev(c => colTracks(col(c)).map(t => t.title).join('|'), P.c) === 'the long way home|RUN AWAY|Dancing in the Dark|one more time', 'Ctrl+Z (Library undo) puts the titles back');
    await ev(() => luRedo()); await sleep(200);

    console.log('Featured artists');
    const T = id => ev(id => ({ t: dispTitle(trk(id)), a: dispArtist(trk(id)) }), id), sel = async v => { await ev(v => { const s = document.querySelector('[data-tlk="feats"]'); s.value = v; s.dispatchEvent(new Event('change', { bubbles: true })); }, v); await sleep(250); };
    let r = await T(P.ids[1]); ok(r.t === 'Run Away' && /Kai/.test(r.a), 'each song’s own: Kai under the title', r);
    await sel('title'); r = await T(P.ids[1]); ok(r.t === 'Run Away (feat. Kai)' && !/Kai/.test(r.a), 'In the title', r);
    await sel('hidden'); r = await T(P.ids[1]); ok(r.t === 'Run Away' && !/Kai/.test(r.a), 'Hidden', r);
    await sel('line'); r = await T(P.ids[1]); ok(r.t === 'Run Away' && /Kai/.test(r.a), 'Separate line', r);
    ok(await ev(id => trk(id).featPlace.Kai === 'artist' && trk(id).features.join() === 'Kai', P.ids[1]), 'the stored song data never changes');
    await sel('title');

    console.log('README on export');
    const saved = []; await ev(() => { claude.use = async () => ({ save: async o => { window.__zip = o; } }); });
    const readZip = async mode => { await ev(([c, m]) => { window.__zip = null; return exportDisc(c, m); }, [P.c, mode]); await sleep(1500); return ev(async () => { const z = await JSZip.loadAsync(window.__zip.data); const f = z.file(/README\.txt$/)[0]; return { name: window.__zip.filename, readme: f ? await f.async('string') : null }; }); };
    let z = await readZip('music'); ok(z.readme === null, 'off: no README.txt in the music .zip', z.name);
    await ev(() => { const s = document.querySelector('[data-tlk="readme"]'); s.value = 'on'; s.dispatchEvent(new Event('change', { bubbles: true })); }); await sleep(250);
    z = await readZip('music'); ok(z.readme && /^Night Drive/.test(z.readme) && /Mira/.test(z.readme) && /01\. The Long Way Home\s+0:05/.test(z.readme) && /02\. Run Away \(feat\. Kai\)\s+0:06/.test(z.readme) && /Producer: Ola/.test(z.readme), 'on: README.txt has the name, artist, numbered tracklist with durations and credits', z.readme);
    await ev(c => act('tl-use', { dataset: { k: col(c).tlists[1].id } }), P.c); await sleep(200);
    z = await readZip('music'); ok(/TRACKLIST: RADIO/.test(z.readme) && /01\. One More Time/.test(z.readme) && !/Dancing/.test(z.readme), 'the .zip follows the list in use', z.readme);
    await ev(c => act('tl-use', { dataset: { k: 'main' } }), P.c);
    z = await readZip('full'); ok(/Exported for release/.test(z.readme) && /TRACKLIST/.test(z.readme), 'export for release keeps its own readme and adds the tracklist');

    console.log('Defaults in Settings');
    await ev(() => { closeModal(); S.prefs.tl = { casing: 'upper', feats: 'hidden', readme: true }; save(); });
    ok(await ev(c => { const o = { ...col(c) }; delete o.tlset; const f = { ...tlCfg({}) }; return f.casing === 'upper' && f.feats === 'hidden' && f.readme === true; }, P.c), 'new projects follow the Settings defaults');
    ok(await ev(c => tlCfg(col(c)).casing === 'title' && tlCfg(col(c)).feats === 'title' && tlCfg(col(c)).readme === true, P.c), 'the project’s own choice overrides them');
    await ev(() => act('nav', { dataset: { view: 'settings' } })); await sleep(700);
    ok(await ev(() => /Tracklists/i.test(document.querySelector('#main').innerText) && !!document.querySelector('#main [data-tlk="casing"]') && !!document.querySelector('#main [data-act="tl-def-readme"]')), 'Settings has a Tracklists section');
    await ev(() => { const s = document.querySelector('#main [data-tlk="casing"]'); s.value = 'lower'; s.dispatchEvent(new Event('change', { bubbles: true })); }); await sleep(300);
    ok(await ev(() => S.prefs.tl.casing === 'lower'), 'a default can be changed there');
    ok(!errs.length, 'no page errors', errs);
  } catch (e) { fails++; console.log('  FAIL threw ' + (e.stack || e.message)); }
  await app.close().catch(() => { }); console.log(`\n${passes} passed, ${fails} failed`); process.exit(fails ? 1 : 0);
})();
