// Project quick view (owner): the folder key next to Play opens the project's Cover Art and Songs as icons on a grid, to play and export
// without going through the Content Drawer. Env: ELECTRON, PLAYWRIGHT, COMPASS_CFG (unset: a fresh fixture), SHOTS (screenshots, optional).
const { _electron } = require(process.env.PLAYWRIGHT || 'playwright'); const path = require('path'), fs = require('fs');
const D = path.join(__dirname, '..'), EXE = process.env.ELECTRON || path.join(D, 'node_modules/electron/dist/electron'), SHOTS = process.env.SHOTS || '';
const sleep = ms => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0; const ok = (v, name, info) => { if (v) pass++; else fail++; console.log((v ? 'PASS ' : 'FAIL ') + name + (!v && info !== undefined ? '  ' + JSON.stringify(info).slice(0, 300) : '')); };
(async () => {
  if (!process.env.COMPASS_CFG) process.env.COMPASS_CFG = await require('./make-fixture').fresh();
  const app = await _electron.launch({ executablePath: EXE, args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', D], cwd: D, env: { ...process.env, XDG_CONFIG_HOME: process.env.COMPASS_CFG } });
  const w = await app.firstWindow(), errs = []; w.on('pageerror', e => errs.push(String(e.message))); await w.setViewportSize({ width: 1440, height: 900 }); await sleep(3500);
  const ev = (f, a) => w.evaluate(f, a), shot = async n => { if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await sleep(300); await w.screenshot({ path: path.join(SHOTS, n + '.png') }); } };
  const P = await ev(() => { try { obClose('skip'); } catch (e) { } const c = S.cols.find(x => !x.example && !isFolder(x) && colTracks(x).length); if (DW.open) dwToggle(); act('col', { dataset: { id: c.id } }); return { id: c.id, n: colTracks(c).length, covers: (c.covers || []).length }; });
  await sleep(800);
  const keys = await ev(() => [...document.querySelectorAll('#main .pact > button, #main .pact > span > button')].map(b => b.dataset.act));
  ok(keys.indexOf('qd-open') >= 0 && keys.indexOf('qd-open') === keys.indexOf('play-col') - 1, 'the folder key sits right before Play', keys);
  ok(!keys.includes('dw-toggle'), 'one folder key on the project page (no second drawer key)', keys);
  await w.click('#main .pact [data-act="qd-open"]'); await sleep(400);
  ok(await ev(() => [...document.querySelectorAll('#modal .qd-fold b')].map(b => b.textContent).join()) === 'Cover Art,Songs', 'quick view: Cover Art and Songs');
  ok(await ev(n => document.querySelectorAll('#modal .qd-fold small')[1].textContent === n + ' items', P.n), 'Songs shows how many');
  await shot('qv-root');
  await w.click('#modal [data-k="songs"]'); await sleep(300);
  const songs = await ev(() => ({ n: document.querySelectorAll('#modal .qd-grid .qd-t').length, cols: getComputedStyle(document.querySelector('#modal .qd-grid')).gridTemplateColumns.split(' ').length, back: !!document.querySelector('#modal .qd-back'), sq: [...document.querySelectorAll('#modal .qd-ic')].every(e => e.offsetWidth > 100 && Math.abs(e.offsetWidth - e.offsetHeight) <= 1), keyIn: [...document.querySelectorAll('#modal .qd-t')].every(t => { const a = t.querySelector('.qd-ic').getBoundingClientRect(), b = t.querySelector('.qd-td').getBoundingClientRect(); return b.left >= a.left && b.right <= a.right && b.top >= a.top && b.bottom <= a.bottom; }) }));
  ok(songs.n === P.n && songs.cols >= 3 && songs.back && songs.sq && songs.keyIn, 'Songs: one icon per tracklist song, on a grid, with a way back', songs);
  await shot('qv-songs');
  await ev(() => { window.__exp = []; exportTracks = async ids => { window.__exp.push(ids.join(',')); }; });
  await w.dblclick('#modal .qd-t:nth-child(2) .qd-tb'); await sleep(400);
  ok(await ev(() => !!S.cur && S.cur === colTracks(col(S.colId))[1].id), 'double-click a song: it plays (the window stays open)');
  await ev(() => { QV.sel.clear(); qvMark(); });
  await w.click('#modal .qd-t:nth-child(1) .qd-tb'); ok(await ev(() => QV.sel.size === 1 && document.querySelectorAll('#modal .qd-t.on').length === 1), 'click selects one song');
  await w.click('#modal .qd-t:nth-child(3) .qd-tb', { modifiers: ['Control'] }); ok(await ev(() => QV.sel.size === 2), 'Ctrl+click adds another');
  await w.click('#modal .qd-t:nth-child(3) .qd-tb', { modifiers: ['Control'] }); ok(await ev(() => QV.sel.size === 1), 'Ctrl+click again takes it off');
  await w.click('#modal .qd-t:nth-child(1) .qd-tb'); await w.click('#modal .qd-t:nth-child(3) .qd-tb', { modifiers: ['Shift'] }); ok(await ev(n => QV.sel.size === n, P.n), 'Shift+click selects the range');
  ok(await ev(n => /Export 3 selected|Export \d+ selected/.test(document.querySelector('#qdfoot').textContent), P.n), 'the footer offers Export N selected');
  await w.click('#modal [data-act="qd-clear"]'); ok(await ev(() => QV.sel.size === 0 && !document.querySelector('#modal .qd-t.on')), 'Clear empties the selection');
  await w.keyboard.press('Control+a'); ok(await ev(n => QV.sel.size === n, P.n), 'Ctrl+A selects all');
  if (SHOTS) await shot('qv-songs-sel');
  await w.click('#modal [data-act="qd-expsel"]'); await sleep(200);
  ok(await ev(() => window.__exp[0] === colTracks(col(S.colId)).map(t => t.id).join(',')), 'Export selected exports them, in tracklist order', await ev(() => window.__exp));
  await w.keyboard.press('Escape'); ok(await ev(() => QV.sel.size === 0 && UI.modal && UI.modal.kind === 'qdraw'), 'Esc clears the selection first, the window stays');
  await w.click('#modal .qd-t:nth-child(1) .qd-td'); await sleep(200);
  ok(await ev(() => window.__exp[1] === colTracks(col(S.colId))[0].id), 'a tile\'s Export key exports that song');
  if (P.n > 1) { await w.click('#modal .qd-foot [data-act="bulk-export"]'); await sleep(200); ok(await ev(() => window.__exp[2] === colTracks(col(S.colId)).map(t => t.id).join(',')), 'Export all songs exports the tracklist'); }
  await ev(() => { if (S.playing) toggle(); });
  await w.click('#modal .qd-back'); await sleep(200); await w.click('#modal [data-k="cov"]'); await sleep(300);
  const cov = await ev(() => ({ n: document.querySelectorAll('#modal .qd-grid .qd-t').length, img: document.querySelectorAll('#modal .qd-grid img').length, none: !!document.querySelector('#modal .qd-none') }));
  ok(P.covers ? cov.n === P.covers && cov.img === P.covers : cov.none, 'Cover Art: every cover as a picture (or "No cover art yet")', { P, cov });
  await shot('qv-covers');
  if (P.covers) { await ev(() => { window.__saved = null; claude.use = async () => ({ save: async o => { window.__saved = o.filename; } }); });
    await w.dblclick('#modal .qd-grid .qd-tb'); await sleep(800); ok(await ev(() => /cover\./.test(window.__saved || '')), 'double-click a cover: it is exported', await ev(() => window.__saved)); }
  await w.click('#modal [data-act="close-modal"]'); await sleep(300); ok(await ev(() => !UI.modal), 'Close closes it');
  await ev(() => { localStorage.setItem('tone', 'light'); }).catch(() => {});
  ok(!errs.length, 'no page errors', errs);
  await app.close(); console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
