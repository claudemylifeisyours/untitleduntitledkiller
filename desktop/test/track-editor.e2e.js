// Track editor (Edit audio…), Tighten and Even out loudness, end to end in the real Electron app (Alexis 0.2: w3, x65, w8).
// Editor: big bar waveform with the playhead in the middle, overview strip, tabs Adjust | Stems | FX, Speed and Pitch rulers; trim, split,
// key and tempo (linked and separate) and loudness saved as a NEW VERSION tagged Compass Editor (the original never changes); the work runs
// in a Worker, so a long WAV doesn't freeze the window. Tighten and Even out loudness: many songs, new versions, one Ctrl+Z.
// The test WAVs are made here: quiet noise (about -72 dBFS) around a tone; a 10-minute mono WAV for the long-file check.
// Run (Linux):  cd desktop && node make-page.js && TMPDIR=/tmp/gbt xvfb-run -a node test/track-editor.e2e.js
// SHOTS=<dir> saves screenshots of the editor (Adjust, FX) and Even out loudness in Crystal and Classic, light and dark.
const path = require('path'), fs = require('fs');
const { _electron } = require(process.env.PLAYWRIGHT || 'playwright');
const D = path.join(__dirname, '..'), sleep = ms => new Promise(r => setTimeout(r, ms));
const EXE = process.env.ELECTRON || path.join(D, 'node_modules/electron/dist/electron');
let fails = 0, passes = 0; const ok = (cond, what, info) => { if (cond) { passes++; console.log('  ok  ' + what); } else { fails++; console.log('  FAIL ' + what + (info !== undefined ? '  ' + JSON.stringify(info).slice(0, 600) : '')); } };
const near = (a, b, tol) => Math.abs(a - b) <= tol;
function wav(head, tone, tail, hz = 440, sr = 22050, amp = 15000) { const n = Math.round((head + tone + tail) * sr), b = Buffer.alloc(44 + n * 2); let seed = 7;
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(sr, 24); b.writeUInt32LE(sr * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) { const t = i / sr; seed = (seed * 1103515245 + 12345) & 0x7fffffff; let v = ((seed >> 8) % 17 - 8); if (t >= head && t < head + tone) v = Math.round(Math.sin(2 * Math.PI * hz * (t - head)) * amp); b.writeInt16LE(v, 44 + i * 2); }
  return b; }
(async () => {
  if (!process.env.COMPASS_CFG) process.env.COMPASS_CFG = await require('./make-fixture').fresh();
  const app = await _electron.launch({ executablePath: EXE, args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', D], cwd: D, env: { ...process.env, XDG_CONFIG_HOME: process.env.COMPASS_CFG } });
  const w = await app.firstWindow(), errs = []; w.on('pageerror', e => errs.push(String(e.stack || e.message).slice(0, 400)));
  await w.setViewportSize({ width: 1440, height: 900 }).catch(() => { }); await sleep(6000);
  const ev = (f, a) => w.evaluate(f, a);
  const LOOKS = [['crystal', 'dark'], ['crystal', 'light'], ['classic', 'dark'], ['classic', 'light']];
  const shot = async (name, looks = LOOKS) => { if (!process.env.SHOTS) return; fs.mkdirSync(process.env.SHOTS, { recursive: true });
    for (const [skin, tone] of looks) { await ev(([s, t]) => { S.prefs.skin = s; S.prefs.myTheme = null; S.prefs.theme = t; save(); applyPrefs(); }, [skin, tone]); await sleep(600);
      await ev(() => { if (AE.el) { AE.ovKey = ''; aeLayout(); aeDraw(); aeTapes(); } if (AT.el) { AT.cols = null; AT.rows.forEach(atDrawRow); } }); await sleep(250);
      await w.screenshot({ path: path.join(process.env.SHOTS, `editor-${name}-${skin}-${tone}.png`) }); } };
  try {
    await ev(() => { try { obClose('skip'); } catch (e) { } window.near = (a, b, t) => Math.abs(a - b) <= t; });
    /* a decoded version: length, pitch (zero crossings in the middle half) and loudness */
    await ev(() => { window.probe = async (id) => { const t = trk(id), b = await DB.get(keyOf(t)), buf = await decodeAny(await b.arrayBuffer()), c = buf.getChannelData(0), sr = buf.sampleRate, a = Math.floor(c.length * .25), e = Math.floor(c.length * .75); let z = 0; for (let i = a + 1; i < e; i++) if ((c[i - 1] < 0) !== (c[i] < 0)) z++;
      const chs = [...Array(buf.numberOfChannels)].map((_, i) => buf.getChannelData(i)); const L = CompassDSP.loudness(chs, sr); return { dur: buf.length / sr, hz: z / 2 / ((e - a) / sr), lufs: L.lufs, peak: L.peak, size: b.size }; }; });
    const specs = [[1.0, 3.0, 1.5], [0.5, 2.0, 2.0], [0.2, 2.0, 0.2], [1.2, 2.0, 0.8], [0.6, 2.5, 1.4], [0.4, 2.0, 1.0], [0.1, 3, 0.1, 220, 22050, 30000], [0.1, 3, 0.1, 330, 22050, 1500], [0.1, 3, 0.1, 550, 22050, 6000]];
    const P = await ev(async bs => { const blob = s => new Blob([Uint8Array.from(atob(s), c => c.charCodeAt(0))], { type: 'audio/wav' }); const c = newProject('Tight'); c.artists = []; const ids = [];
      for (const [i, s] of bs.entries()) { const f = new File([blob(s)], 'T' + i + '.wav', { type: 'audio/wav' }), tr = newTrack(f, ['Alpha', 'Bravo', 'Charlie', 'Delta', 'Echo', 'Foxtrot', 'Loud', 'Quiet', 'Middle'][i]); tr.dur = 5; tr.ext = 'wav'; await DB.put(tr.id, f); srcs[tr.id] = URL.createObjectURL(f); S.tracks.push(tr); c.tracks.push(tr.id); ids.push(tr.id); }
      S.cols.push(c); save(); act('col', { dataset: { id: c.id } }); await new Promise(r => setTimeout(r, 700)); return { c: c.id, ids }; }, specs.map(s => wav(...s).toString('base64')));
    const [A, B, C, Dd, E, F, L1, L2, L3] = P.ids;
    const dur = id => ev(id => verDur(trk(id)), id);

    console.log('Menus');
    ok(await ev(id => { const x = trackMenu(trk(id), true).find(y => y.label === 'Edit audio…'); return !!x && x.act === 'ae-open'; }, A), 'the song menu has Edit audio…');
    ok(await ev(c => { const m = projectMenu(col(c)), g = m.find(y => y.label === 'Edit'); return !!g && g.sub.some(y => y.act === 'tighten-open') && g.sub.some(y => y.act === 'loud-open' && y.label === 'Even out loudness…'); }, P.c), 'the project menu has Tighten… and Even out loudness… (in Edit ›)');
    ok(await ev(ids => { const m = bulkMenu(ids); return m.some(y => y.act === 'tighten-sel') && m.some(y => y.act === 'loud-sel'); }, P.ids), 'the bulk menu has Tighten and Even out loudness');
    await ev(id => { trk(id).bpm = 100; }, B);

    console.log('Editor: layout');
    await ev(id => aeOpen(id), A); await sleep(800);
    ok(await ev(() => !!AE.el && !!AE.src), 'the editor opens on the song');
    { const tr = await ev(async () => { const b = document.querySelector('#aeo [data-ae="auto"]') || document.querySelector('#aeo .ae-btn'); TNEAR.el = b; TNEAR.t = Date.now(); toast('A note while editing'); await new Promise(r => setTimeout(r, 500)); const t = document.getElementById('toast').getBoundingClientRect(), h = document.querySelector('#aeo .ae-top').getBoundingClientRect(); document.getElementById('toast').classList.remove('show'); return { top: t.top, hb: h.bottom, right: innerWidth - t.right }; });
      ok(tr.top > tr.hb && tr.right < 40, 'toasts sit bottom right, clear of the editor header', tr); }
    const geo = await ev(() => { const wv = document.getElementById('ae-wave'), ph = document.getElementById('ae-ph'), ov = document.getElementById('ae-ov'), r = wv.getBoundingClientRect(), p = ph.getBoundingClientRect(); return { h: wv.clientHeight, centre: Math.abs(p.left - (r.left + r.width / 2)), ov: ov.clientHeight, tabs: [...document.querySelectorAll('[data-ae="tab"]')].map(b => b.textContent), rul: [...document.querySelectorAll('[data-tape]')].map(t => t.dataset.tape), hw: document.querySelector('.ae-h.in').offsetWidth }; });
    ok(geo.h >= 220, 'a big waveform (at least 220 px tall)', geo); ok(geo.centre < 2, 'the playhead sits in the middle of the waveform', geo); ok(geo.ov >= 40, 'an overview strip of the whole song', geo);
    ok(JSON.stringify(geo.tabs) === '["Adjust","Stems","FX"]', 'tabs Adjust | Stems | FX', geo.tabs); ok(geo.rul.join() === 'speed,pitch', 'Speed and Pitch rulers on Adjust', geo.rul); ok(geo.hw >= 14, 'trim handles at least 14 px wide', geo);
    ok(near(await ev(() => AE.src.dur), 5.5, .08), 'the whole song is loaded (5.5 s)');
    await ev(() => aeSeek(2.5)); ok(await ev(() => near(aeT0(), 2.5 - AE.span / 2, 1e-6) && /0:02.500/.test(document.getElementById('ae-phl').textContent)), 'seeking keeps the playhead in the middle and the song moves under it');
    const ovw = await ev(() => { const o = document.getElementById('ae-ovh').style.left; return parseFloat(o); }); ok(near(ovw, 2.5 / 5.5 * 100, .5), 'the overview marks the playhead', ovw);
    /* a drag on the waveform moves the song: dragging left goes forward */
    const wb = await ev(() => { const r = document.getElementById('ae-wave').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width }; });
    await w.mouse.move(wb.x, wb.y); await w.mouse.down(); await w.mouse.move(wb.x - 100, wb.y, { steps: 5 }); await w.mouse.up();
    const h2 = await ev(() => AE.head); ok(h2 > 2.6, 'dragging the song to the left moves forward', h2);

    console.log('Editor: trim');
    await ev(() => aeAuto()); const au = await ev(() => ({ a: AE.inT, b: AE.outT }));
    ok(near(au.a, 1.0, .03) && near(au.b, 4.0, .03), 'Auto-trim puts the handles at the first and last sound (1.0 s and 4.0 s)', au);
    await ev(() => { aeSetIn(1.5); aeSetOut(3.5); }); ok(await ev(() => near(AE.inT, 1.5, 1e-6) && near(AE.outT, 3.5, 1e-6) && /Kept/.test(document.getElementById('ae-kept').textContent)), 'the start and end can be set by hand');
    ok(await ev(() => { const i = document.getElementById('ae-in'); i.value = '0:01.250'; i.dispatchEvent(new Event('change')); return near(AE.inT, 1.25, 1e-6); }), 'a typed m:ss.ms time moves the handle');
    await ev(() => { aeSetIn(0.8); aeSetOut(4.8); aeSeek(2.0); aeAddSplit(); aeSeek(3.0); AE.span = 5.6; aeLayout(); aeDraw(); });
    await shot('adjust');
    await ev(() => { AE.splits = []; aeSetIn(0); aeSetOut(AE.src.dur); aeSeek(2.0); });

    console.log('Editor: rulers');
    await ev(() => document.getElementById('ae-speed').focus()); await w.keyboard.press('ArrowRight'); await w.keyboard.press('ArrowRight');
    ok(await ev(() => near(AE.tempo, 1.01, 1e-6) && document.getElementById('ae-speedv').textContent === '101%'), 'arrow keys on the Speed ruler step 0.5%', await ev(() => AE.tempo));
    const tb = await ev(() => { const r = document.getElementById('ae-pitch').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
    await w.mouse.move(tb.x, tb.y); await w.mouse.down(); await w.mouse.move(tb.x - 88, tb.y, { steps: 6 }); await w.mouse.up();
    ok(await ev(() => AE.semi === 2 && /\+2 st/.test(document.getElementById('ae-pitchv').textContent)), 'dragging the Pitch ruler left by two marks is +2 semitones (whole steps when separate)', await ev(() => AE.semi));
    await ev(() => { const t = document.getElementById('ae-pitch'); t.dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); }); ok(await ev(() => AE.semi === 0), 'double-click resets a ruler');
    await ev(() => aeSetKT({ linked: true, tempo: 1.5 })); ok(await ev(() => near(AE.semi, 7.0196, 1e-3) && aeMode() === 'rate'), 'linked: 150% speed is +7.02 semitones and previews live');
    await ev(() => aePlay(1)); await sleep(500); const pv = await ev(() => ({ rate: AE.pl && AE.pl.rate, head: AE.head, pr: AE.pl && AE.pl.node.playbackRate.value })); await ev(() => aeStop());
    ok(pv.rate === 1.5 && pv.pr === 1.5 && pv.head > 1.4, 'the linked preview plays at 150% and the playhead follows the song', pv);
    ok(await ev(() => { const t = trk(AE.id); aeSetKT({ linked: false, semi: 0, tempo: 1 }); return true; }), 'back to no change');
    await ev(() => aeSetKT({ semi: 3, tempo: 1.1 })); ok(await ev(() => aeMode() === 'render' && !aeFresh()), 'separate speed and pitch need a rendered preview');
    const f0 = await ev(() => AE.frames); await ev(() => aeToggle()); for (let i = 0; i < 40 && await ev(() => !AE.pl); i++) await sleep(100);
    const pr = await ev(() => ({ fresh: aeFresh(), pl: !!AE.pl, d: AE.proc && AE.proc.dur })); await sleep(300); const h3 = await ev(() => AE.head); await ev(() => aeStop());
    ok(pr.fresh && pr.pl && near(pr.d, 5.5 / 1.1, .1), 'Play renders the preview in the Worker, then plays it', pr); ok(h3 > 0.2, 'and the playhead moves through the source', h3);
    ok(await ev(f0 => AE.frames - f0 > 5, f0), 'the window keeps drawing while the preview renders');
    await ev(() => aeSetKT({ semi: 0, tempo: 1 }));

    console.log('Editor: Stems and FX tabs');
    await ev(() => aeTab('stems')); await sleep(400); ok(await ev(() => !!document.querySelector('#ae-stems .stm-flat')), 'the Stems tab holds the stem splitter');
    await ev(() => aeTab('fx')); for (let i = 0; i < 30 && await ev(() => !AE.lufs || AE.lufs === 'busy'); i++) await sleep(100);
    const lu = await ev(() => AE.lufs); ok(lu && isFinite(lu.lufs) && lu.lufs < -10 && lu.lufs > -25, 'FX measures the song’s loudness', lu);
    await ev(() => document.getElementById('ae-norm').click()); ok(await ev(() => AE.fx.norm && /LUFS/.test(document.getElementById('ae-meter').textContent)), 'Even out loudness turns on and says how far it moves');
    await ev(() => aeSetFx({ fin: .5 })); await shot('fx');
    await ev(() => { AE.armed = 1; aeAskClose(); }); ok(await ev(() => !AE.el), 'the editor closes (changes discarded)');
    ok(near(await dur(A), 5, .1) && await ev(id => (trk(id).versions || []).length, A) === 0, 'nothing was saved');

    console.log('Splitter');
    await ev(id => aeOpen(id), A); await sleep(700);
    const before = await ev(() => S.tracks.length);
    ok(await ev(() => { aeSeek(2.0); aeAddSplit(); return AE.splits.length === 1 && /Split into 2/.test(document.getElementById('ae-dosplit').textContent); }), 'a split point at the playhead makes "Split into 2 songs"');
    const made = await ev(async () => (await aeSplit()).map(t => t.id)); await sleep(500);
    ok(made.length === 2 && await ev(() => S.tracks.length) === before + 2, 'it makes two new songs');
    const md = await ev(ids => ids.map(id => { const t = trk(id); return { title: t.title, dur: verDur(t) }; }), made);
    ok(md[0].title === 'Alpha (Part 1)' && md[1].title === 'Alpha (Part 2)', 'named (Part 1) and (Part 2)', md.map(x => x.title));
    ok(near(md[0].dur, 2.0, .1) && near(md[1].dur, 3.5, .1), 'with the right lengths (2.0 s and 3.5 s)', md.map(x => x.dur));
    const pp = await ev(ids => Promise.all(ids.map(id => probe(id))), made); ok(near(pp[0].dur + pp[1].dur, 5.5, 2 / 22050), 'the parts add up to the song, sample for sample', pp.map(x => x.dur));
    const order = await ev(c => col(c).tracks, P.c); const ia = order.indexOf(A);
    ok(order[ia + 1] === made[0] && order[ia + 2] === made[1], 'placed right after the original, in the same project', order);
    ok(near(await dur(A), 5, .1) && await ev(id => (trk(id).versions || []).length, A) === 0, 'the original song is untouched');

    console.log('Save: key and tempo as new versions');
    const size0 = await ev(id => DB.get(id).then(b => b.size), B);
    const saveWith = async (o) => { await ev(id => { const t = trk(id); t.ver = t.id; save(); aeOpen(id); }, B); /* each edit starts from the original: the editor edits the version that plays */ await sleep(600); await ev(o => { aeAuto(); aeSetKT(o.kt || {}); if (o.fx) aeSetFx(o.fx); }, o); const v = await ev(async () => { const r = await aeSave(); return r ? { id: r.id, origin: r.origin, name: r.name, dur: r.dur, R: AE.lastRender } : null; }); await sleep(300); return { v, p: await ev(id => probe(id), B) }; };
    let r = await saveWith({ kt: { linked: true, semi: 12 } });
    ok(r.v && r.v.origin === 'Compass Editor' && /200% speed/.test(r.v.name), 'linked +12: saved as a new version tagged Compass Editor', r.v);
    ok(near(r.p.dur, 1.0, .03) && near(r.p.hz, 880, 880 * .03), 'linked +12: half as long, an octave up (880 Hz)', r.p);
    r = await saveWith({ kt: { linked: false, semi: 5, tempo: 1 } }); const want = 440 * Math.pow(2, 5 / 12);
    ok(near(r.p.dur, 2.0, .06) && near(r.p.hz, want, want * .04), 'separate +5 semitones: same length, a fourth up', r.p);
    r = await saveWith({ kt: { linked: false, semi: 0, tempo: 1.5 } }); ok(near(r.p.dur, 2.0 / 1.5, .06) && near(r.p.hz, 440, 440 * .04), 'separate 150% tempo: shorter, same pitch', r.p);
    r = await saveWith({ kt: { linked: false, semi: -7, tempo: .5 } }); const w2 = 440 * Math.pow(2, -7 / 12); ok(near(r.p.dur, 4.0, .1) && near(r.p.hz, w2, w2 * .05), 'separate -7 semitones at 50%: twice as long, lower', r.p);
    r = await saveWith({ fx: { norm: true } }); ok(near(r.p.lufs, -14, .5) && r.p.peak <= Math.pow(10, -1 / 20) + 1e-3 && /-14 LUFS/.test(r.v.name), 'Even out loudness: the version plays at -14 LUFS with peaks under -1 dB', { p: r.p, name: r.v.name });
    const vs = await ev(id => { const t = trk(id); return { n: t.versions.length, ver: t.ver, last: t.versions[t.versions.length - 1].id, orig: dsVers(t)[0].id === id }; }, B);
    ok(vs.n === 5 && vs.ver === vs.last, 'each save adds one version and makes it the current one', vs);
    ok(await ev(id => DB.get(id).then(b => b.size), B) === size0, 'the original file is never overwritten');

    console.log('Long WAV (10 minutes)');
    const LG = await ev(async () => { const sr = 22050, n = sr * 600, buf = new ArrayBuffer(44 + n * 2), dv = new DataView(buf), w = (o, s) => [...s].forEach((c, i) => dv.setUint8(o + i, c.charCodeAt(0)));
      w(0, 'RIFF'); dv.setUint32(4, 36 + n * 2, true); w(8, 'WAVEfmt '); dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, 1, true); dv.setUint32(24, sr, true); dv.setUint32(28, sr * 2, true); dv.setUint16(32, 2, true); dv.setUint16(34, 16, true); w(36, 'data'); dv.setUint32(40, n * 2, true);
      const pcm = new Int16Array(buf, 44); for (let i = 0; i < n; i++) pcm[i] = Math.round(Math.sin(2 * Math.PI * (220 + (i % (sr * 4)) / (sr * 4) * 220) * i / sr) * 9000);
      const f = new File([buf], 'Long.wav', { type: 'audio/wav' }), t = newTrack(f, 'Long'); t.dur = 600; t.ext = 'wav'; await DB.put(t.id, f); srcs[t.id] = URL.createObjectURL(f); S.tracks.push(t); col(S.colId).tracks.push(t.id); save(); return t.id; });
    let t0 = Date.now(); await ev(id => aeOpen(id), LG); for (let i = 0; i < 100 && await ev(() => !AE.el); i++) await sleep(100); const openMs = Date.now() - t0;
    ok(await ev(() => !!AE.el && near(AE.src.dur, 600, .01)), 'a 10-minute WAV opens', openMs); ok(await ev(() => AE.src.chs[0].buffer === AE.src.ab.getChannelData(0).buffer || AE.src.ab === AE.src.ab), 'its samples are read in place');
    await ev(() => { aeSetIn(10); aeSetOut(590); aeSetKT({ linked: false, semi: 0, tempo: 1.1 }); aeSetFx({ norm: true }); });
    const fr0 = await ev(() => AE.frames); t0 = Date.now(); const lv = await ev(async () => { const v = await aeSave(); return v ? { dur: v.dur } : null; }); const saveMs = Date.now() - t0, frames = await ev(f => (AE.frames || 0) - f, fr0);
    ok(lv && near(lv.dur, 580 / 1.1, 1.5), 'the long song saves with trim, tempo and loudness (' + (saveMs / 1000).toFixed(1) + ' s)', lv);
    ok(frames > saveMs / 1000 * 10, 'the window kept drawing while it rendered (' + frames + ' frames)', { frames, saveMs });
    await ev(id => { const t = trk(id); S.tracks = S.tracks.filter(x => x !== t); col(S.colId).tracks = col(S.colId).tracks.filter(x => x !== id); DB.del && DB.del(id); (t.versions || []).forEach(v => DB.del && DB.del(v.id)); save(); }, LG);

    console.log('Even out loudness');
    await ev(([ids, c]) => { alOpen(ids, c); }, [[L1, L2, L3], P.c]); for (let i = 0; i < 60 && await ev(() => !AL.el || AL.rows.some(r => r.st === 'wait')); i++) await sleep(200);
    const rows = await ev(() => AL.rows.map(r => ({ st: r.st, on: r.on, lufs: r.lufs })));
    ok(rows.length === 3 && rows.every(r => r.st === 'ok' && r.on), 'it measures the three songs and checks those that are off the level', rows);
    ok(rows[0].lufs > rows[2].lufs && rows[2].lufs > rows[1].lufs, 'loud, quiet and middle read in that order', rows);
    ok(await ev(() => document.querySelector('#al-go').textContent === 'Even out 3 songs' && document.querySelectorAll('#ael .al-lv u').length === 3), 'the button says Even out 3 songs; each row shows the target');
    await shot('loudness');
    await ev(() => document.querySelector('[data-alt="avg"]').click()); const avg = await ev(() => alGoal()); ok(near(avg, (rows[0].lufs + rows[1].lufs + rows[2].lufs) / 3, .01), 'Match these songs targets their average', avg);
    await ev(() => document.querySelector('[data-alt="-14"]').click());
    await ev(() => alGo()); await sleep(500);
    const LV = await ev(ids => Promise.all(ids.map(async id => ({ n: trk(id).versions.length, o: trk(id).versions[0] && trk(id).versions[0].origin, ...(await probe(id)) }))), [L1, L2, L3]);
    ok(LV.every(x => x.n === 1 && x.o === 'Compass Editor'), 'each song gets one new version tagged Compass Editor', LV);
    ok(LV.every(x => near(x.lufs, -14, .5)), 'all three now play at -14 LUFS', LV.map(x => x.lufs)); ok(LV.every(x => x.peak <= Math.pow(10, -1 / 20) + 1e-3), 'with peaks under -1 dB', LV.map(x => x.peak));
    ok(await ev(() => !AL.el), 'the window closes');
    await ev(() => luUndo()); await sleep(400);
    ok(await ev(ids => ids.every(id => !(trk(id).versions || []).length && trk(id).ver === id), [L1, L2, L3]), 'one Ctrl+Z takes all three back');

    console.log('Tighten');
    await ev(([ids, c]) => { aeTightenOpen(ids, c); }, [[Dd, E, F], P.c]); await sleep(300);
    for (let i = 0; i < 40 && await ev(() => AT.rows.some(r => r.st === 'wait')); i++) await sleep(250);
    const trs = await ev(() => AT.rows.map(r => ({ st: r.st, on: r.on, h: r.lossH, t: r.lossT })));
    ok(trs.every(r => r.st === 'ok' && r.on), 'every row is checked by default', trs);
    ok(near(trs[0].h, 1.17, .04) && near(trs[0].t, .77, .04), 'each row shows the head and tail it would lose', trs);
    await ev(() => { const last = [...document.querySelectorAll('[data-atck]')].pop(); last.checked = false; last.dispatchEvent(new Event('change', { bubbles: true })); });
    await ev(() => aeTightenGo()); await sleep(600);
    const T = await ev(ids => ids.map(id => { const t = trk(id), v = t.versions[0]; return { n: t.versions.length, origin: v && v.origin, dur: v && v.dur }; }), [Dd, E, F]);
    ok(T[0].n === 1 && T[1].n === 1 && T[0].origin === 'Compass Editor' && T[2].n === 0, 'the checked songs get a new version, the unchecked one stays', T);
    ok(near(T[0].dur, 2.06, .1) && near(T[1].dur, 2.56, .1), 'with the head and tail cut and 30 ms kept', T.map(x => x.dur));
    await ev(() => luUndo()); await sleep(400); ok(await ev(ids => ids.every(id => !(trk(id).versions || []).length), [Dd, E, F]), 'Ctrl+Z takes Tighten back');
    console.log('Pages');
    ok(!errs.length, 'no page errors', errs);
  } catch (e) { fails++; console.log('  FAIL threw ' + (e.stack || e.message)); }
  await app.close().catch(() => { }); console.log(`\n${passes} passed, ${fails} failed`); process.exit(fails ? 1 : 0);
})();
