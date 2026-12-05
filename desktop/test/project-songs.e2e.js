// Songs are projects (P4) and dropping a project on another (P5), end to end in the real Electron app.
// P4: song menu > Move > Make it a project (undo with the Library undo), a song row dropped on a folder card / project card / the empty grid, a song someone shared arrives as its own project with its sender tag.
// P5: a project dropped on another asks: Make a folder, or Merge into one project (songs added, the dragged project kept hidden, Split back out in the target's menu, undo).
// Run (Linux): xvfb-run -a -s "-screen 0 1600x1000x24" node desktop/test/project-songs.e2e.js     Build first: cd desktop && node make-page.js
// Env: COMPASS_CFG (an app data folder, used as XDG_CONFIG_HOME), ELECTRON, PLAYWRIGHT.
const path = require('path');
const { _electron } = require(process.env.PLAYWRIGHT || 'playwright');
const D = path.join(__dirname, '..'), sleep = ms => new Promise(r => setTimeout(r, ms));
const EXE = process.env.ELECTRON || path.join(D, 'node_modules/electron/dist/electron');
let fails = 0, passes = 0; const ok = (cond, what, info) => { if (cond) { passes++; console.log('  ok  ' + what); } else { fails++; console.log('  FAIL ' + what + (info !== undefined ? '  ' + JSON.stringify(info).slice(0, 500) : '')); } };
(async () => {
  if (!process.env.COMPASS_CFG) process.env.COMPASS_CFG = await require('./make-fixture').fresh();
  const app = await _electron.launch({ executablePath: EXE, args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', D], cwd: D, env: { ...process.env, XDG_CONFIG_HOME: process.env.COMPASS_CFG } });
  const w = await app.firstWindow(), errs = []; w.on('pageerror', e => errs.push(String(e.message).slice(0, 300)));
  await w.setViewportSize({ width: 1440, height: 900 }).catch(() => { }); await sleep(4000);
  const ev = (f, a) => w.evaluate(f, a);
  try {
    await ev(() => { try { obClose('skip'); } catch (e) { } S.prefs.island = false; applyPrefs(); S.cols = S.cols.filter(c => c.example); const mkT = n => { const t = newTrack(new Blob([]), n, 'Olivia'); t.dur = 200; S.tracks.push(t); return t.id; };
      const mk = (n, t, tr) => { const c = newProject(n); c.type = t; c.mine = false; c.artists = ['Olivia']; c.tracks = tr; S.cols.push(c); return c; };
      const ids = ['Alpha', 'Beta', 'Gamma', 'Delta'].map(mkT), A = mk('Night Drive', 'ep', [ids[0], ids[1]]), B = mk('Street Tape', 'mixtape', [ids[2]]), C = mk('Cold Open', 'single', [ids[3]]);
      const f = newProject('Summer sessions'); f.type = 'folder'; f.kids = []; f.mine = false; f.artists = []; S.cols.push(f);
      Object.assign(window, { __ids: ids, __A: A.id, __B: B.id, __C: C.id, __F: f.id }); S.view = 'collection'; S.colId = A.id; save(); refresh(); }); await sleep(800);
    const I = await ev(() => ({ ids: __ids, A: __A, B: __B, C: __C, F: __F }));
    console.log('P4: Make it a project (song menu > Move)');
    await w.locator(`#list .row[data-id="${I.ids[0]}"]`).click({ button: 'right' }); await sleep(300);
    await w.locator('#ctx .ctx-i.has-sub', { hasText: 'Move' }).first().hover(); await sleep(300);
    await w.locator('#ctxsub .ctx-i', { hasText: 'Make it a project' }).first().click(); await sleep(700);
    let R = await ev(i => ({ A: col(i.A).tracks.length, p: S.cols.filter(c => c.tracks.includes(i.ids[0]) && c.id !== i.A).map(c => [c.name, c.type, c.tracks.length, c.artists.join()]) }), I);
    ok(R.A === 1 && R.p.length === 1 && R.p[0][0] === 'Alpha' && R.p[0][1] === 'single' && R.p[0][2] === 1, 'a single project named after the song holds it; it left Night Drive', R);
    await ev(() => luUndo()); await sleep(300);
    R = await ev(i => ({ A: col(i.A).tracks.length, n: S.cols.filter(c => c.tracks.includes(i.ids[0])).length }), I);
    ok(R.A === 2 && R.n === 1, 'Library undo puts it back in Night Drive and removes the new project', R);
    console.log('P4: drag a song row onto the Library grid');
    await ev(() => { S.view = 'library'; S.libTab = 'projects'; S.libGroup = 'all'; refresh(); }); await sleep(700);
    const drag = (src, sel) => ev(async ([src, sel]) => { const tg = document.querySelector(sel); if (!tg) return 'no target'; const dt = new DataTransfer(); dt.setData('text/plain', src); dragId = src.slice(6); const r = tg.getBoundingClientRect(), o = { dataTransfer: dt, bubbles: true, cancelable: true, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 };
      tg.dispatchEvent(new DragEvent('dragover', o)); const over = tg.classList.contains('over') || tg.classList.contains('pgrid'); tg.dispatchEvent(new DragEvent('drop', o)); dragId = null; await new Promise(r => setTimeout(r, 500)); return over; }, [src, sel]);
    await drag('track:' + I.ids[1], `#main .acard[data-id="${I.F}"]`);
    R = await ev(i => ({ kids: kidsOf(col(i.F)).map(c => [c.name, c.type, c.tracks.length]), A: col(i.A).tracks.length }), I);
    ok(R.kids.length === 1 && R.kids[0][0] === 'Beta' && R.kids[0][1] === 'single' && R.A === 1, 'on a folder card: a single project in that folder, the song leaves its project', R);
    await drag('track:' + I.ids[0], `#main .acard[data-id="${I.B}"]`);
    ok(await ev(i => col(i.B).tracks.includes(i.ids[0]), I), 'on a project card: the song is added to it');
    await ev(() => { const t = newTrack(new Blob([]), 'Loose one', ''); S.tracks.push(t); window.__loose = t.id; save(); });
    await drag('track:' + await ev(() => __loose), '#main .pgrid');
    ok(await ev(() => S.cols.some(c => c.type === 'single' && c.name === 'Loose one' && c.tracks.includes(__loose))), 'on the empty grid: a project of its own');
    console.log('P4: a song from someone else arrives as a project');
    await ev(() => { sbLibAdd({ id: 'post1', author: { handle: 'alice' }, song: { title: 'Shared Tune', artist: 'Alice', url: '/x.mp3', duration: 100 } }, { proj: true }); }); await sleep(400);
    R = await ev(() => { const t = S.tracks.find(t => t.title === 'Shared Tune'); return t && { from: t.from && t.from.kind, handle: t.from && t.from.handle, p: S.cols.filter(c => c.tracks.includes(t.id)).map(c => [c.name, c.type]) }; });
    ok(R && R.from === 'post' && R.handle === 'alice' && R.p.length === 1 && R.p[0][1] === 'single', 'a saved post song is a single project and keeps its sender tag', R);
    console.log('P5: drop a project on another');
    await ev(() => { S.view = 'library'; S.libTab = 'projects'; refresh(); }); await sleep(600);
    const dragC = (s, t) => ev(async ([s, t]) => { const a = document.querySelector(`#main .acard[data-id="${s}"]`), b = document.querySelector(`#main .acard[data-id="${t}"]`), dt = new DataTransfer(), r = b.getBoundingClientRect(), o = { dataTransfer: dt, bubbles: true, cancelable: true, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 };
      a.dispatchEvent(new DragEvent('dragstart', o)); b.dispatchEvent(new DragEvent('dragover', o)); b.dispatchEvent(new DragEvent('drop', o)); a.dispatchEvent(new DragEvent('dragend', { bubbles: true })); await new Promise(r => setTimeout(r, 500)); return [...document.querySelectorAll('#ctx .ctx-i')].map(e => e.textContent.trim()); }, [s, t]);
    const nA = await ev(i => col(i.A).tracks.length, I);
    ok((await dragC(I.C, I.A)).join('|') === 'Make a folder|Merge into one project', 'the drop asks: Make a folder or Merge into one project');
    await w.locator('#ctx .ctx-i', { hasText: 'Merge into one project' }).click(); await sleep(600);
    R = await ev(i => ({ A: col(i.A).tracks.length, m: (col(i.A).merged || []).map(x => [x.id, x.name, x.tracks.length]), C: [col(i.C).archived, col(i.C).mergedInto], grid: [...document.querySelectorAll('#main .acard[data-id]')].map(e => e.dataset.id).includes(i.C), arch: [...document.querySelectorAll('.lib-arch')].length }), I);
    ok(R.A === nA + 1 && R.m.length === 1 && R.m[0][0] === I.C && R.C[0] === true && R.C[1] === I.A, 'songs appended to the target; the dragged project is kept (mergedInto) and noted in merged', R);
    ok(!R.grid && !R.arch, 'the merged project is hidden from the Library grid and the Archived list', R);
    await ev(i => { S.view = 'collection'; S.colId = i.A; refresh(); ctxMenu(300, 200, projectMenu(col(i.A))); }, I); await sleep(300);
    await w.locator('#ctx .ctx-i.has-sub', { hasText: 'Family' }).first().hover(); await sleep(300);
    ok(await w.locator('#ctxsub .ctx-i', { hasText: 'Split back out' }).count() === 1, 'Split back out is in the target project menu, inside Family & folder (one submenu level)');
    await w.locator('#ctxsub .ctx-i', { hasText: 'Split back out' }).first().click(); await sleep(500);
    R = await ev(i => ({ A: col(i.A).tracks.length, m: !!col(i.A).merged, C: [col(i.C).archived, col(i.C).mergedInto || null], c: col(i.C).tracks.length }), I);
    ok(R.A === nA && !R.m && R.C[0] === false && R.C[1] === null && R.c === 1, 'split: the songs it added leave the target; the project is back with its song', R);
    await ev(() => luUndo()); await sleep(300);
    R = await ev(i => ({ A: col(i.A).tracks.length, C: col(i.C).archived }), I);
    ok(R.A === nA + 1 && R.C === true, 'undo of the split: merged again', R);
    await ev(() => luUndo()); await sleep(300);
    R = await ev(i => ({ A: col(i.A).tracks.length, m: !!col(i.A).merged, C: [col(i.C).archived, col(i.C).mergedInto || null] }), I);
    ok(R.A === nA && !R.m && !R.C[0] && R.C[1] === null, 'undo of the merge: both projects as they were', R);
    await ev(() => { S.view = 'library'; refresh(); }); await sleep(500);
    await dragC(I.C, I.A); await w.locator('#ctx .ctx-i', { hasText: 'Make a folder' }).click(); await sleep(500);
    R = await ev(() => S.cols.filter(c => c.type === 'folder' && c.name === 'New folder').map(f => kidsOf(f).map(k => k.name)));
    ok(R.length === 1 && R[0].sort().join() === 'Cold Open,Night Drive', 'Make a folder: both projects inside a new folder', R);
    ok(!errs.length, 'no page errors', errs);
  } catch (e) { fails++; console.log('  FAIL threw ' + (e.stack || e.message)); }
  await app.close().catch(() => { }); console.log(`\n${passes} passed, ${fails} failed`); process.exit(fails ? 1 : 0);
})();
