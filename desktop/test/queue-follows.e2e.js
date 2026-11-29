// The playing queue follows the tracklist: while a project's (or disc's, drawer's) list plays, reorder / add / remove / move to another disc /
// move to Undesignated or Instrumentals / "Play with the album" off / a synced change all rebuild what plays next. The song playing keeps playing;
// Next and Previous follow the new order from where it sits; songs added by hand stay; shuffle stays shuffled, over the new set. Real Electron app.
// Run (Linux):  TMPDIR=/tmp/mt-q xvfb-run -a node desktop/test/queue-follows.e2e.js     Build first: cd desktop && node make-page.js
const path = require('path');
const { _electron } = require(process.env.PLAYWRIGHT || 'playwright');
const D = path.join(__dirname, '..'), sleep = ms => new Promise(r => setTimeout(r, ms));
const EXE = process.env.ELECTRON || path.join(D, 'node_modules/electron/dist/electron');
let fails = 0, passes = 0; const ok = (cond, what, info) => { if (cond) { passes++; console.log('  ok  ' + what); } else { fails++; console.log('  FAIL ' + what + (info !== undefined ? '  ' + JSON.stringify(info).slice(0, 700) : '')); } };
function wav(hz, secs = 1, sr = 8000) { const n = Math.round(secs * sr), b = Buffer.alloc(44 + n * 2); b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(sr, 24); b.writeUInt32LE(sr * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40); for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(Math.sin(i / sr * hz * 2 * Math.PI) * 9000), 44 + i * 2); return b; }
(async () => {
  if (!process.env.COMPASS_CFG) process.env.COMPASS_CFG = await require('./make-fixture').fresh();
  const app = await _electron.launch({ executablePath: EXE, args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', D], cwd: D, env: { ...process.env, XDG_CONFIG_HOME: process.env.COMPASS_CFG } });
  const w = await app.firstWindow(), errs = []; w.on('pageerror', e => errs.push(String(e.message).slice(0, 300)));
  await w.setViewportSize({ width: 1500, height: 950 }).catch(() => { }); await sleep(6000);
  const ev = (f, a) => w.evaluate(f, a), B64 = wav(440, 30).toString('base64');
  const names = ['A1', 'A2', 'A3', 'A4', 'A5', 'A6'];
  try {
    const P = await ev(async b64 => { try { obClose('skip'); } catch (e) { } const c = S.cols.find(x => !x.example && !isFolder(x)); S.cd.lock = false; c.tracks = []; const ids = {};
      for (const n of ['A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'Loose']) { const f = new File([Uint8Array.from(atob(b64), x => x.charCodeAt(0))], n + '.wav', { type: 'audio/wav' }), tr = newTrack(f, n); tr.dur = 30; await DB.put(tr.id, f); srcs[tr.id] = URL.createObjectURL(f); S.tracks.push(tr); ids[n] = tr.id; if (n !== 'Loose') c.tracks.push(tr.id); }
      save(); S.view = 'collection'; S.colId = c.id; refresh(); return { c: c.id, ids }; }, B64);
    await sleep(600);
    const I = P.ids, nm = a => a.map(x => Object.keys(I).find(k => I[k] === x) || x).join(','), q = async () => nm(await ev(() => S.queue)), cur = async () => nm([await ev(() => S.cur)]);
    const start = async n => { await ev(([id]) => { S.shuf = false; UI.qAdd = null; playTrack(id, rowQueue(id)); }, [I[n]]); await sleep(300); };
    const edit = f => ev(([c, f]) => { const C = col(c); new Function('C', 'c', 'return (' + f + ')(C, c)')(C, c); save(); }, [P.c, f.toString()]);
    const reset = () => edit(`(C) => { C.cuts = []; C.inst = []; delete C.discs; delete C.discOf; C.tracks = ${JSON.stringify([])}.concat(window.__order || []); }`);
    await ev(([o]) => { window.__order = o; }, [Object.values(I).slice(0, 6)]);

    console.log('Reorder'); await start('A2'); ok((await q()) === 'A1,A2,A3,A4,A5,A6', 'a project play queues its tracklist', await q());
    await edit('(C) => { C.tracks = [C.tracks[5], C.tracks[3], C.tracks[1], C.tracks[0], C.tracks[2], C.tracks[4]]; }');
    ok((await q()) === 'A6,A4,A2,A1,A3,A5' && (await cur()) === 'A2', 'a reorder rebuilds the queue; A2 keeps playing', [await q(), await cur()]);
    await ev(() => step(1)); await sleep(200); ok((await cur()) === 'A1', 'Next follows the new order from where A2 now sits', await cur());
    await ev(() => step(-1)); await sleep(200); ok((await cur()) === 'A2' || (await cur()) === 'A4', 'Previous follows the new order too', await cur());

    console.log('Add and remove'); await start('A3'); await reset();
    await edit(`(C) => { C.tracks.push(${JSON.stringify(I.Loose)}); }`); ok((await q()) === 'A1,A2,A3,A4,A5,A6,Loose', 'a song added to the project joins the queue', await q());
    await edit(`(C) => { C.tracks = C.tracks.filter(x => x !== ${JSON.stringify(I.A5)} && x !== ${JSON.stringify(I.Loose)}); }`); ok((await q()) === 'A1,A2,A3,A4,A6' && (await cur()) === 'A3', 'removed songs leave the queue; A3 plays on', await q());
    await edit(`(C) => { C.tracks = C.tracks.filter(x => x !== ${JSON.stringify(I.A3)}); }`);
    ok((await cur()) === 'A3' && (await q()) === 'A1,A2,A3,A4,A6', 'the playing song removed: it keeps playing', await q());
    await ev(() => { const n = nextId(); return n; }).then(async n => ok(nm([n]) === 'A4', 'and Next is the song that took its place (A4)', nm([n])));

    console.log('Undesignated, Instrumentals, discs'); await reset(); await start('A2');
    await edit(`(C) => { const id = ${JSON.stringify(I.A4)}; C.tracks = C.tracks.filter(x => x !== id); C.cuts = [id]; }`); ok((await q()) === 'A1,A2,A3,A5,A6', 'moved to Undesignated: out of the queue', await q());
    await edit(`(C) => { const id = ${JSON.stringify(I.A5)}; C.tracks = C.tracks.filter(x => x !== id); C.inst = [id]; }`); ok((await q()) === 'A1,A2,A3,A6', 'moved to Instrumentals: out of the queue', await q());
    await reset(); await ev(([c]) => { const C = col(c); addDisc(C, 'Two', [C.tracks[4], C.tracks[5]]); save(); }, [P.c]); await sleep(200); await start('A2');
    ok((await q()) === 'A1,A2,A3,A4,A5,A6', 'two discs play as one queue', await q());
    await ev(([c, id]) => { const C = col(c); C.discOf[id] = C.discs[1].id; C.tracks = C.tracks.filter(x => x !== id).concat([id]); save(); }, [P.c, I.A1]);
    ok((await q()) === 'A2,A3,A4,A5,A6,A1' && (await cur()) === 'A2', 'moved to another disc: queue follows the discs', await q());
    await ev(([c]) => { const C = col(c); C.discs[1].solo = true; save(); }, [P.c]);
    ok((await q()) === 'A2,A3,A4', 'Play with the album off for a disc: its songs leave the queue', await q());
    await ev(([c]) => { const C = col(c); delete C.discs[1].solo; save(); }, [P.c]); ok((await q()) === 'A2,A3,A4,A5,A6,A1', 'and back on: they return', await q());

    console.log('Hand-queued songs stay'); await reset(); await start('A2');
    await ev(([id]) => dsQueueAdd([id]), [I.Loose]); ok((await q()) === 'A1,A2,Loose,A3,A4,A5,A6', 'Add to queue puts Loose next', await q());
    await edit('(C) => { C.tracks = [C.tracks[5], C.tracks[1], C.tracks[0]]; }'); ok((await q()) === 'A6,A2,Loose,A1', 'the project changes: Loose still plays next', await q());

    console.log('Shuffle'); await reset(); await ev(([id]) => { playTrack(id, rowQueue(id)); S.shuf = true; document.querySelector('[data-act="pb-shuf"]') ? 0 : 0; }, [I.A3]);
    await ev(() => { S.shuf = false; document.querySelector('[data-act="pb-shuf"]').click(); }); await sleep(200);
    const sh = await ev(() => ({ s: S.shuf, q: S.queue.slice() })); ok(sh.s, 'shuffle is on', nm(sh.q));
    await edit(`(C) => { C.tracks = C.tracks.filter(x => x !== ${JSON.stringify(I.A6)}); C.tracks.push(${JSON.stringify(I.Loose)}); }`);
    const s2 = await ev(() => ({ q: S.queue.slice(), cur: S.cur, shuf: S.shuf }));
    ok(s2.shuf && s2.cur === I.A3 && [...s2.q].sort().join() === [I.A1, I.A2, I.A3, I.A4, I.A5, I.Loose].sort().join(), 'shuffled queue holds exactly the new set, A3 playing', nm(s2.q));
    ok(JSON.stringify(sh.q.filter(x => s2.q.includes(x))) === JSON.stringify(s2.q.filter(x => sh.q.includes(x))), 'and the old shuffled order is kept (no reshuffle)');

    console.log('A synced change'); await ev(() => { S.shuf = false; UI.pbOrder = null; }); await reset(); await start('A2');
    await ev(([c, o]) => { const C = col(c); C.tracks = o; save(); }, [P.c, [I.A6, I.A5, I.A2, I.A1]]); ok((await q()) === 'A6,A5,A2,A1', 'a library change applied from the cloud (save) updates the queue', await q());
    ok(errs.length === 0, 'no page errors', errs);
  } catch (e) { fails++; console.log('  FAIL crashed: ' + (e.stack || e)); }
  await app.close(); console.log(`\n${passes} passed, ${fails} failed`); process.exit(fails ? 1 : 0);
})();
