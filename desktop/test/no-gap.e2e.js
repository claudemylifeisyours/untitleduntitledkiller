// Remove gap / auto-transition, end to end in the real Electron app: a song with "Remove gap" (or any song of a project with "Remove gaps") starts the next song
// about 1.5 s before it ends and cross-fades, so there is no silence; without it the next song starts when the first ends. Undo (Ctrl+Z) takes the toggles back.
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
    const P = await ev(async bs => { const blob = s => new Blob([Uint8Array.from(atob(s), c => c.charCodeAt(0))], { type: 'audio/wav' }); const c = newProject('Flow'); c.artists = []; const ids = [];
      for (const [i, s] of bs.entries()) { const f = new File([blob(s)], 'T' + i + '.wav', { type: 'audio/wav' }), tr = newTrack(f, 'Song ' + (i + 1)); tr.dur = 5; await DB.put(tr.id, f); srcs[tr.id] = URL.createObjectURL(f); S.tracks.push(tr); c.tracks.push(tr.id); ids.push(tr.id); }
      S.cols.push(c); save(); act('col', { dataset: { id: c.id } }); await new Promise(r => setTimeout(r, 700)); return { c: c.id, ids }; }, [wav(440, 5), wav(550, 5), wav(660, 5)].map(b => b.toString('base64')));
    await ev(() => { window.gapItem = id => trackMenu(trk(id), true).find(y => y.label === 'Move').sub.find(y => y.label === 'Remove gap'); });
    console.log('Menus');
    ok(await ev(([id]) => { const x = gapItem(id); return !!x && x.act === 'tr-nogap' && !x.on; }, [P.ids[0]]), 'the song menu has a Remove gap toggle (in Move ›, off)');
    ok(await ev(([c]) => { const x = projectMenuBase(col(c)).find(y => y.label === 'Remove gaps'); return !!x && x.act === 'col-nogap' && !x.on; }, [P.c]), "the project's menu has a Remove gaps toggle (off)");

    const play = async (i, at) => { await ev(([c, id, ids]) => { UI.playColId = c; playTrack(id, ids); }, [P.c, P.ids[i], P.ids]); await sleep(2200); await ev(t => { audio.currentTime = t; }, at); };
    const cur = () => ev(() => S.cur);
    console.log('Without it: the next song starts when this one ends');
    await play(0, 3.2); await sleep(900); ok(await cur() === P.ids[0], 'with 0.9 s left the first song is still the one playing');
    await sleep(1500); ok(await cur() === P.ids[1], 'and the second starts once it has ended');

    console.log('Remove gap on one song');
    await ev(([id]) => act('tr-nogap', { dataset: { id } }), [P.ids[0]]); await sleep(300);
    ok(await ev(([id]) => trk(id).noGap === true && gapItem(id).on === true, [P.ids[0]]), 'the toggle is on and shown ticked');
    await play(0, 3.0); await sleep(300); ok(await cur() === P.ids[0], 'with 1.7 s left it has not started the next one yet');
    await sleep(700);
    const mid = await ev(() => ({ cur: S.cur, a: audio.dataset.tid, o: !otherPlayer().paused, ov: otherPlayer().volume, v: audio.volume, left: otherPlayer().duration - otherPlayer().currentTime }));
    ok(mid.cur === P.ids[1] && mid.o, 'about 1 s before the end the second song is already playing (the first fades out under it)', mid);
    await sleep(1800); ok(await ev(id => S.cur === id && S.playing && otherPlayer().paused, P.ids[1]), 'afterwards only the second song plays');
    await ev(([id]) => act('tr-nogap', { dataset: { id } }), [P.ids[0]]);

    console.log('Remove gaps for the whole tracklist');
    await ev(([c]) => act('col-nogap', { dataset: { id: c } }), [P.c]); await sleep(300);
    ok(await ev(([c]) => col(c).noGap === true && projectMenuBase(col(c)).find(y => y.label === 'Remove gaps').on === true, [P.c]), 'the project toggle is on');
    await play(1, 3.0); await sleep(1000); ok(await cur() === P.ids[2], 'the second song flows into the third with no per-song setting');
    await sleep(2000);

    console.log('Undo');
    await ev(() => { try { luUndo(); } catch (e) { } }); await sleep(300);
    ok(await ev(([c]) => !col(c).noGap, [P.c]), 'Ctrl+Z (the Library undo) takes the project toggle back');
    ok(!errs.length, 'no page errors', errs);
  } catch (e) { fails++; console.log('  FAIL threw ' + (e.stack || e.message)); }
  await app.close().catch(() => { }); console.log(`\n${passes} passed, ${fails} failed`); process.exit(fails ? 1 : 0);
})();
