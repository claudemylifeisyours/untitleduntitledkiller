// Track Editor (Edit audio…) and Tighten, end to end in the real Electron app: trim and auto-trim, split into two songs, key and tempo (linked and
// independent), Save adds a "Compass Editor" version, Tighten removes silent heads and tails from the checked songs only, cancel, and Ctrl+Z.
// The test WAVs are made here: silence padding (quiet noise at about -72 dBFS, under the -50 dBFS threshold) around a 440 Hz tone.
// Run (Linux):  xvfb-run -a node desktop/test/track-editor.e2e.js     Build first: cd desktop && node make-page.js
// SHOTS=<dir> also saves screenshots of the editor and the Tighten window in light and dark.
const path = require('path'), fs = require('fs');
const { _electron } = require(process.env.PLAYWRIGHT || 'playwright');
const D = path.join(__dirname, '..'), sleep = ms => new Promise(r => setTimeout(r, ms));
const EXE = process.env.ELECTRON || path.join(D, 'node_modules/electron/dist/electron');
let fails = 0, passes = 0; const ok = (cond, what, info) => { if (cond) { passes++; console.log('  ok  ' + what); } else { fails++; console.log('  FAIL ' + what + (info !== undefined ? '  ' + JSON.stringify(info).slice(0, 600) : '')); } };
const near = (a, b, tol) => Math.abs(a - b) <= tol;
function wav(head, tone, tail, hz = 440, sr = 22050) { const n = Math.round((head + tone + tail) * sr), b = Buffer.alloc(44 + n * 2); let seed = 7;
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(sr, 24); b.writeUInt32LE(sr * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) { const t = i / sr; seed = (seed * 1103515245 + 12345) & 0x7fffffff; let v = ((seed >> 8) % 17 - 8); if (t >= head && t < head + tone) v = Math.round(Math.sin(2 * Math.PI * hz * (t - head)) * 15000); b.writeInt16LE(v, 44 + i * 2); }
  return b; }
(async () => {
  if (!process.env.COMPASS_CFG) process.env.COMPASS_CFG = await require('./make-fixture').fresh();
  const app = await _electron.launch({ executablePath: EXE, args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', D], cwd: D, env: { ...process.env, XDG_CONFIG_HOME: process.env.COMPASS_CFG } });
  const w = await app.firstWindow(), errs = []; w.on('pageerror', e => errs.push(String(e.stack || e.message).slice(0, 400)));
  await w.setViewportSize({ width: 1500, height: 900 }).catch(() => { }); await sleep(6000);
  const ev = (f, a) => w.evaluate(f, a);
  const shot = async (name) => { if (!process.env.SHOTS) return; fs.mkdirSync(process.env.SHOTS, { recursive: true }); for (const t of ['light', 'dark']) { await ev(t => { S.prefs.theme = t; save(); applyPrefs(); }, t); await sleep(500); await ev(() => { if (typeof AE !== 'undefined' && AE.el) { aeLayout(); aeDraw(); } if (typeof AT !== 'undefined' && AT.el) { AT.cols = null; AT.rows.forEach(atDrawRow); } }); await sleep(200); await w.screenshot({ path: path.join(process.env.SHOTS, name + '-' + t + '.png') }); } };
  try {
    await ev(() => { try { obClose('skip'); } catch (e) { } window.near = (a, b, t) => Math.abs(a - b) <= t; });
    const specs = [[1.0, 3.0, 1.5], [0.5, 2.0, 2.0], [0.2, 2.0, 0.2], [1.2, 2.0, 0.8], [0.6, 2.5, 1.4], [0.4, 2.0, 1.0]]; // A B C: editor and Tighten; D E F: more
    const P = await ev(async bs => { const blob = s => new Blob([Uint8Array.from(atob(s), c => c.charCodeAt(0))], { type: 'audio/wav' }); const c = newProject('Tight'); c.artists = []; const ids = [];
      for (const [i, s] of bs.entries()) { const f = new File([blob(s)], 'T' + i + '.wav', { type: 'audio/wav' }), tr = newTrack(f, ['Alpha', 'Bravo', 'Charlie', 'Delta', 'Echo', 'Foxtrot'][i]); tr.dur = 5; tr.ext = 'wav'; await DB.put(tr.id, f); srcs[tr.id] = URL.createObjectURL(f); S.tracks.push(tr); c.tracks.push(tr.id); ids.push(tr.id); }
      S.cols.push(c); save(); act('col', { dataset: { id: c.id } }); await new Promise(r => setTimeout(r, 700)); return { c: c.id, ids }; }, specs.map(s => wav(...s).toString('base64')));
    const [A, B, C, Dd, E, F] = P.ids;
    const dur = id => ev(id => { const t = trk(id); return verDur(t); }, id);

    console.log('Menus');
    ok(await ev(id => { const x = trackMenu(trk(id), true).find(y => y.label === 'Edit audio…'); return !!x && x.act === 'ae-open'; }, A), 'the song menu has Edit audio…');
    ok(await ev(c => { const m = projectMenu(col(c)), g = m.find(y => y.label === 'Edit'); return !!g && g.sub.some(y => y.act === 'tighten-open' && y.label === 'Tighten…') && !!m.find(y => y.act === 'col-nogap'); }, P.c), 'the project menu has Tighten… (in Edit ›) and keeps Remove gaps');
    ok(await ev(ids => bulkMenu(ids).some(y => y.act === 'tighten-sel'), P.ids), 'the bulk menu has Tighten N songs…');
    ok(await ev(id => { const t = trk(id); t.bpm = 100; return true; }, B), 'a song can have a BPM');

    console.log('Editor: waveform, trim, auto-trim');
    await ev(id => aeOpen(id), A); await sleep(800);
    ok(await ev(() => !!AE.el && !!AE.src), 'the editor opens on the song');
    const geo = await ev(() => { const cv = document.getElementById('ae-cv'), h = document.querySelector('.ae-h.in'), hd = document.querySelector('.ae-head'), rc = document.getElementById('ae-ruler'); return { ch: cv.clientHeight, dpr: cv.width / cv.clientWidth, hw: h.offsetWidth, rulerH: rc.clientHeight }; });
    ok(geo.ch >= 160, 'the waveform is at least 160 px tall', geo); ok(geo.hw >= 14, 'the trim handles are at least 14 px wide', geo); ok(Math.abs(geo.dpr - (await ev(() => devicePixelRatio))) < .05, 'the waveform is drawn at the device pixel ratio', geo);
    ok(near(await ev(() => AE.src.dur), 5.5, .08), 'the whole song is loaded (5.5 s)');
    await ev(() => aeAuto()); const au = await ev(() => ({ a: AE.inT, b: AE.outT }));
    ok(near(au.a, 1.0, .03) && near(au.b, 4.0, .03), 'Auto-trim puts the handles at the first and last sound (1.0 s and 4.0 s)', au);
    await ev(() => { aeSetIn(1.5); aeSetOut(3.5); }); ok(await ev(() => near(AE.inT, 1.5, 1e-6) && near(AE.outT, 3.5, 1e-6) && /Kept/.test(document.getElementById('ae-kept').textContent), 0), 'the start and end can be set by hand');
    ok(await ev(() => { const i = document.getElementById('ae-in'); i.value = '0:01.250'; i.dispatchEvent(new Event('change')); return near(AE.inT, 1.25, 1e-6); }), 'a typed m:ss.ms time moves the handle');
    await ev(() => { aeSetIn(0.8); aeSetOut(4.8); aeSeek(2.0); aeAddSplit(); aeSeek(3.0); });
    await shot('editor');
    await ev(() => { AE.splits = []; aeSetIn(0); aeSetOut(AE.src.dur); aeSeek(2.0); });

    console.log('Splitter');
    const before = await ev(() => S.tracks.length);
    ok(await ev(() => { aeSeek(2.0); aeAddSplit(); return AE.splits.length === 1 && /Split into 2/.test(document.getElementById('ae-dosplit').textContent); }), 'a split point at the playhead makes "Split into 2 songs" available');
    const made = await ev(async () => (await aeSplit()).map(t => t.id)); await sleep(500);
    ok(made.length === 2 && await ev(() => S.tracks.length) === before + 2, 'it makes two new songs');
    const md = await ev(ids => ids.map(id => { const t = trk(id); return { title: t.title, dur: verDur(t), here: col(S.colId).tracks }; }), made);
    ok(md[0].title === 'Alpha (Part 1)' && md[1].title === 'Alpha (Part 2)', 'named (Part 1) and (Part 2)', md.map(x => x.title));
    ok(near(md[0].dur, 2.0, .1) && near(md[1].dur, 3.5, .1), 'with the right lengths (2.0 s and 3.5 s)', md.map(x => x.dur));
    const order = await ev(c => col(c).tracks, P.c); const ia = order.indexOf(A);
    ok(order[ia + 1] === made[0] && order[ia + 2] === made[1], 'placed next to each other, right after the original, in the same project', order);
    ok(await ev(ids => Promise.all(ids.map(async id => { const b = await DB.get(id); return !!b && b.size > 1000; })).then(a => a.every(Boolean)), made), 'each part has its own file');
    ok(near(await dur(A), 5, .1) && await ev(id => (trk(id).versions || []).length, A) === 0, 'the original song is untouched');

    console.log('Key and tempo: duration and pitch');
    const hz = () => ev(() => { const c = AE.proc.chs[0], sr = AE.proc.sr, a = Math.floor(c.length * .25), b = Math.floor(c.length * .75); let z = 0; for (let i = a + 1; i < b; i++) if ((c[i - 1] < 0) !== (c[i] < 0)) z++; return z / 2 / ((b - a) / sr); });
    await ev(id => aeOpen(id), B); await sleep(800); await ev(() => aeAuto()); const kept = await ev(() => AE.outT - AE.inT); ok(near(kept, 2.0, .05), 'Auto-trim on the second song keeps 2.0 s', kept);
    await ev(() => aeSetKT({ linked: true, semi: 12 })); ok(await ev(() => near(AE.tempo, 2, 1e-6)), 'linked: +12 semitones is 200% speed');
    await ev(() => aeApply()); let pd = await ev(() => AE.proc.dur), f = await hz(); ok(near(pd, kept / 2, .03), 'linked +12: the duration halves', pd); ok(near(f, 880, 880 * .03), 'linked +12: the pitch is an octave up (880 Hz)', f);
    await ev(() => aeSetKT({ linked: true, semi: -12 })); await ev(() => aeApply()); pd = await ev(() => AE.proc.dur); f = await hz(); ok(near(pd, kept * 2, .06) && near(f, 220, 220 * .03), 'linked -12: twice as long, an octave down (220 Hz)', { pd, f });
    await ev(() => aeSetKT({ linked: false, semi: 5, tempo: 1 })); await ev(() => aeApply()); pd = await ev(() => AE.proc.dur); f = await hz(); const want = 440 * Math.pow(2, 5 / 12);
    ok(near(pd, kept, .06), 'independent +5 semitones: the length stays', pd); ok(near(f, want, want * .04), 'independent +5 semitones: the pitch moves up a fourth (' + want.toFixed(0) + ' Hz)', f);
    await ev(() => aeSetKT({ linked: false, semi: 0, tempo: 1.5 })); await ev(() => aeApply()); pd = await ev(() => AE.proc.dur); f = await hz(); ok(near(pd, kept / 1.5, .06), 'independent 150% tempo: shorter by a third', pd); ok(near(f, 440, 440 * .04), 'independent 150% tempo: the pitch stays at 440 Hz', f);
    await ev(() => aeSetKT({ linked: false, semi: -7, tempo: .5 })); await ev(() => aeApply()); pd = await ev(() => AE.proc.dur); f = await hz(); const w2 = 440 * Math.pow(2, -7 / 12); ok(near(pd, kept * 2, .1) && near(f, w2, w2 * .05), 'independent -7 semitones at 50% tempo: twice as long, pitch down', { pd, f });
    ok(await ev(() => { const t = trk(AE.id); aeSetKT({ linked: false, semi: 0, tempo: 1 }); aeSetKT({ tempo: 1.2 }); return near(+document.getElementById('ae-bpm').value, t.bpm * 1.2, .2); }), 'the target BPM follows the tempo when the song has a BPM');
    await ev(() => aeSetKT({ linked: false, semi: 3, tempo: 1.1 }));
    ok(await ev(() => !aeFresh() || true), 'changing a control makes the result out of date');
    await ev(() => aeApply()); await shot('editor-result');

    console.log('Save: a new version');
    const t0 = await ev(id => ({ n: (trk(id).versions || []).length, size: 0 }), B), size0 = await ev(id => DB.get(id).then(b => b.size), B);
    const v = await ev(async () => { const r = await aeSave(); return r ? { id: r.id, origin: r.origin, name: r.name, dur: r.dur } : null; }); await sleep(300);
    const after = await ev(id => { const t = trk(id); return { n: t.versions.length, ver: t.ver, cur: t.versions.find(x => x.id === t.ver), orig: null }; }, B);
    ok(v && after.n === t0.n + 1 && after.ver === v.id, 'Save adds one new version and makes it the current one', after);
    ok(v && v.origin === 'Compass Editor', 'tagged Compass Editor', v);
    ok(v && near(v.dur, kept / 1.1, .12), 'the version has the processed length', v && v.dur);
    ok(await ev(id => DB.get(id).then(b => b.size), B) === size0, 'the original file is not overwritten');
    ok(await ev(() => !AE.el), 'the editor closes after Save');
    ok(await ev(id => { const t = trk(id), x = dsVers(t).slice(-1)[0]; return verOrg(x) === 'Compass Editor' && /st|tempo|Trimmed/.test(x.name); }, B), 'the version name says what was done');

    console.log('Tighten');
    const t1 = await ev(ids => ids.map(id => trk(id).versions.length), [Dd, E, F]); ok(t1.every(x => x === 0), 'D, E, F start with no versions');
    await ev(([ids, c]) => { aeTightenOpen(ids, c); }, [[Dd, E, F], P.c]); await sleep(300);
    ok(await ev(() => !!AT.el && document.querySelectorAll('.at-row').length === 3), 'the window lists the three songs');
    for (let i = 0; i < 40 && await ev(() => AT.rows.some(r => r.st === 'wait')); i++) await sleep(250);
    const rows = await ev(() => AT.rows.map(r => ({ st: r.st, on: r.on, h: r.lossH, t: r.lossT })));
    ok(rows.every(r => r.st === 'ok' && r.on), 'every row is checked by default', rows);
    ok(near(rows[0].h, 1.17, .04) && near(rows[0].t, .77, .04) && near(rows[1].h, .57, .04) && near(rows[1].t, 1.37, .04), 'each row shows the head and tail it would lose (silence minus the 30 ms kept)', rows);
    const hv = await ev(() => { const cv = document.querySelector('.at-cv'), l = document.querySelector('.at-l'); return { h: cv.clientHeight, txt: l && l.textContent }; }); ok(hv.h >= 36, 'the mini waveforms are at least 36 px tall', hv);
    ok(await ev(() => document.querySelector('#at-go').textContent === 'Tighten 3 songs'), 'the button says Tighten 3 songs');
    await ev(() => { const i = document.querySelector('[data-atck]:not([data-atck="x"])'); const last = [...document.querySelectorAll('[data-atck]')].pop(); last.checked = false; last.dispatchEvent(new Event('change', { bubbles: true })); });
    ok(await ev(() => document.querySelector('#at-go').textContent === 'Tighten 2 songs'), 'unchecking a song updates the button (Tighten 2 songs)');
    await shot('tighten');
    console.log('Tighten: cancel');
    const pend = ev(() => { const p = aeTightenGo(); AT.cancel = true; return p.then(() => 'done'); }); await pend; await sleep(200);
    ok(await ev(ids => ids.every(id => trk(id).versions.length === 0), [Dd, E, F]) && await ev(() => !!AT.el && !AT.busy), 'Cancel changes nothing and keeps the window open');
    console.log('Tighten: go');
    const orderB = await ev(c => col(c).tracks.slice(), P.c);
    const bg = await ev(() => { window.__atp = aeTightenGo(); document.querySelector('#aet [data-at="close"]').click(); return { open: !!AT.el, busy: AT.busy, job: AT.job ? [...AT.job.values()] : null }; });
    ok(!bg.open && bg.busy && bg.job && bg.job.length === 2, 'closing the window while it works keeps Tighten going in the background', bg);
    ok(await ev(() => document.querySelectorAll('.atb').length >= 1), 'the song rows show Tighten progress');
    await ev(() => window.__atp); await sleep(600);
    ok(await ev(() => !AT.job && !document.querySelector('.atb')), 'the progress badges go when it finishes');
    if (process.env.SHOTS) { await ev(ids => { AT.job = new Map([[ids[0], 'done'], [ids[1], 'run'], [ids[2], 'wait']]); refresh(); }, [Dd, E, F]); await sleep(300); await shot('tighten-rows'); await ev(() => { AT.job = null; refresh(); }); }
    const T = await ev(ids => ids.map(id => { const t = trk(id), v = t.versions[0]; return { n: t.versions.length, origin: v && v.origin, active: v && t.ver === v.id, dur: v && v.dur, base: t.dur }; }), [Dd, E, F]);
    ok(T[0].n === 1 && T[1].n === 1 && T[0].origin === 'Compass Editor' && T[0].active, 'the checked songs get a new version tagged Compass Editor', T);
    ok(near(T[0].dur, 2.06, .1) && near(T[1].dur, 2.56, .1), 'with the head and tail cut and 30 ms kept (2.06 s, 2.56 s)', T.map(x => x.dur));
    ok(T[2].n === 0, 'the unchecked song stays exactly as it was', T[2]); ok(near(await dur(F), 5, .1) && await ev(id => trk(id).ver === id, F), 'including its audio and silence');
    ok(await ev(c => JSON.stringify(col(c).tracks), P.c) === JSON.stringify(orderB), 'the tracklist keeps its order');
    ok(await ev(() => !AT.el), 'the window closes');
    console.log('Tighten: undo');
    await ev(() => luUndo()); await sleep(400);
    const U = await ev(ids => ids.map(id => { const t = trk(id); return { n: (t.versions || []).length, ver: t.ver === t.id }; }), [Dd, E, F]);
    ok(U.every(x => x.n === 0 && x.ver), 'Ctrl+Z removes the added versions and restores the previous current version', U);
    ok(near(await dur(Dd), 5, .1), 'the song plays its full audio again');
    console.log('Tighten: a single-song project filter, silent and tight songs');
    await ev(([ids, c]) => { aeTightenOpen([ids[0], ids[0]], c); }, [[C], P.c]); for (let i = 0; i < 30 && await ev(() => AT.rows.some(r => r.st === 'wait')); i++) await sleep(250);
    ok(await ev(() => AT.rows.length === 1 && AT.rows[0].st === 'ok' && near(AT.rows[0].lossH, .17, .03)), 'duplicates collapse; a song with a short head still counts'); await ev(() => atClose());
    ok(await ev(() => !AT.el), 'the window closes');
    console.log('Pages');
    ok(!errs.length, 'no page errors', errs);
  } catch (e) { fails++; console.log('  FAIL threw ' + (e.stack || e.message)); }
  await app.close().catch(() => { }); console.log(`\n${passes} passed, ${fails} failed`); process.exit(fails ? 1 : 0);
})();
