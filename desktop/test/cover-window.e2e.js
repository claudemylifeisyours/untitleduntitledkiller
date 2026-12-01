// Covers (owner, 2026-12-01): (1) the big cover view tilts with the cursor over a square well around the cover (10% bigger on every side,
// taking in the dots and "Click anywhere to close"), easing in with no jump; (2) the Cover Art window deletes the selected covers (button
// and Delete key) into Recently deleted, with Ctrl+Z and Restore, and never the cover in use.
// Env: ELECTRON, PLAYWRIGHT, COMPASS_CFG (unset: a fresh fixture), SHOTS (screenshots, light and dark, optional).
const { _electron } = require(process.env.PLAYWRIGHT || 'playwright'); const path = require('path'), fs = require('fs');
const D = path.join(__dirname, '..'), EXE = process.env.ELECTRON || path.join(D, 'node_modules/electron/dist/electron'), SHOTS = process.env.SHOTS || '';
const sleep = ms => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0; const ok = (v, name, info) => { if (v) pass++; else fail++; console.log((v ? 'PASS ' : 'FAIL ') + name + (!v && info !== undefined ? '  ' + JSON.stringify(info).slice(0, 400) : '')); };
(async () => {
  if (!process.env.COMPASS_CFG) process.env.COMPASS_CFG = await require('./make-fixture').fresh();
  const app = await _electron.launch({ executablePath: EXE, args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', D], cwd: D, env: { ...process.env, XDG_CONFIG_HOME: process.env.COMPASS_CFG } });
  const w = await app.firstWindow(), errs = []; w.on('pageerror', e => errs.push(String(e.message))); await w.setViewportSize({ width: 1440, height: 900 }); await sleep(3500);
  const ev = (f, a) => w.evaluate(f, a), M = () => w.mouse;
  const tone = t => ev(t => { S.prefs.theme = t; save(); applyPrefs(); refresh(); }, t);
  const shots = async n => { if (!SHOTS) return; fs.mkdirSync(SHOTS, { recursive: true }); for (const t of ['light', 'dark']) { await tone(t); await sleep(450); await w.screenshot({ path: path.join(SHOTS, n + '-' + t + '.png') }); } };
  try {
    /* a project with four covers */
    const P = await ev(async () => { try { obClose('skip'); } catch (e) { } if (DW.open) dwToggle(); const c = S.cols.find(x => !x.example && !isFolder(x) && !isMine(x) && colTracks(x).length);
      const mk = async (col0) => { const cv = document.createElement('canvas'); cv.width = cv.height = 600; const x = cv.getContext('2d'); x.fillStyle = col0; x.fillRect(0, 0, 600, 600); x.fillStyle = '#fff'; x.font = 'bold 120px Arial'; x.fillText('C', 230, 340);
        const b = await new Promise(r => cv.toBlob(r, 'image/png')), id = uid(); await DB.put('art:' + id, b); srcs['art:' + id] = URL.createObjectURL(b); await makeThumb(id, b); return { id, added: Date.now() }; };
      c.covers = c.covers || []; for (const k of ['#3a6ea5', '#a5533a', '#3aa56b']) c.covers.push(await mk(k)); if (!c.cover) c.cover = c.covers[0].id; save(); act('col', { dataset: { id: c.id } }); return { id: c.id, n: c.covers.length, cover: c.cover }; });
    await sleep(900);

    console.log('Big cover view: the square hit area');
    await ev(() => coverPop($('#main .bigcov'))); await sleep(700);
    const hb = await ev(() => { const el = $('#coverpop'), b = el.__hitBox(), t = el.querySelector('span').getBoundingClientRect(), d = el.querySelector('.cp-dots').getBoundingClientRect();
      return { left: b.left, top: b.top, right: b.right, bottom: b.bottom, m: b.m, r: { left: b.r.left, top: b.r.top, right: b.r.right, bottom: b.r.bottom, width: b.r.width, height: b.r.height }, text: t.bottom, dots: d.bottom }; });
    ok(Math.abs((hb.right - hb.left) - (hb.bottom - hb.top)) < 1, 'the area is a square', hb);
    ok(hb.m >= hb.r.width * .1 - .5, 'at least 10% bigger than the cover on every side', hb);
    ok(hb.bottom >= hb.text && hb.bottom >= hb.dots, 'it takes in the dots and "Click anywhere to close"', hb);
    const rot = () => ev(() => { const m = ($('#coverpop .cp-tilt').style.transform || '').match(/rotateY\((-?[\d.e-]+)deg\) rotateX\((-?[\d.e-]+)deg\)/); return m ? [+m[1], +m[2]] : [0, 0]; });
    const cy = (hb.r.top + hb.r.bottom) / 2, cx = (hb.r.left + hb.r.right) / 2;
    await M().move(hb.right + 30, cy); await sleep(800); ok((await rot())[0] === 0, 'outside the square: flat');
    await M().move(hb.r.right + hb.m * .4, cy); await sleep(900); let r = await rot(); ok(r[0] > .5, 'beside the cover, inside the square: it tilts toward the cursor', r);
    await M().move(cx, (hb.text + hb.r.bottom) / 2 + 4); await sleep(900); r = await rot(); ok(Math.abs(r[1]) > .2, 'over the dots and the "Click anywhere to close" line: it reacts too', r);
    await M().move(hb.right - 2, cy); await sleep(900); r = await rot(); ok(Math.abs(r[0]) < .3, 'at the square\'s edge the tilt has faded to almost nothing (no jump on entering)', r);
    /* from outside straight onto the cover's edge: the tilt eases in over several frames */
    await M().move(hb.right + 30, cy); await sleep(1200);
    const steps = await ev(async () => { const out = [], t = $('#coverpop .cp-tilt'), get = () => { const m = (t.style.transform || '').match(/rotateY\((-?[\d.e-]+)deg/); return m ? +m[1] : 0; };
      for (let i = 0; i < 40; i++) { await new Promise(r => requestAnimationFrame(r)); out.push(get()); } return out; }).catch(() => []);
    const easeP = ev(async () => { const out = [], t = $('#coverpop .cp-tilt'), get = () => { const m = (t.style.transform || '').match(/rotateY\((-?[\d.e-]+)deg/); return m ? +m[1] : 0; };
      for (let i = 0; i < 45; i++) { await new Promise(r => requestAnimationFrame(r)); out.push(get()); } return out; });
    await M().move(hb.r.right - 2, cy); const ease = await easeP; const fin = ease[ease.length - 1], firstOn = ease.find(v => v !== 0) || 0;
    const maxJump = Math.max(...ease.slice(1).map((v, i) => Math.abs(v - ease[i])));
    ok(steps.every(v => Math.abs(v) < .02) && fin > 2 && firstOn < fin * .4 && maxJump < fin * .4, 'entering from outside: the tilt grows smoothly over frames, no jump', { steps: steps.slice(0, 5), firstOn, fin, maxJump, ease: ease.map(v => +v.toFixed(2)) });
    await M().move(hb.r.right + hb.m * .3, cy); await sleep(700);
    await shots('coverpop');
    await M().click(hb.right + 60, cy); await sleep(400); ok(await ev(() => !$('#coverpop')), 'a click outside still closes it');

    console.log('Cover Art window: Delete');
    await ev(() => { window.__t = []; const t0 = toast; window.toast = m => { window.__t.push(m); return t0(m); }; });
    await w.click('#main .pact [data-act="qd-open"]'); await sleep(400); await w.click('#modal [data-k="cov"]'); await sleep(400);
    ok(await ev(() => !document.querySelector('#qdfoot [data-act="qd-delsel"]')), 'no Delete button while nothing is selected');
    /* the cover in use alone: says so, nothing happens */
    await w.click('#modal .qd-t:nth-child(1) .qd-tb'); await sleep(150);
    const foot = await ev(() => [...document.querySelectorAll('#qdfoot button')].map(b => b.dataset.act));
    ok(foot.indexOf('qd-delsel') === foot.indexOf('qd-expsel') + 1, 'with a selection: Delete sits next to Export N selected', foot);
    ok(await ev(id => !!document.querySelector('#modal .qd-t:nth-child(1) em') && QV.sel.has(col(id).cover), P.id), 'the first tile is the cover in use, and it is selected');
    await w.click('#qdfoot [data-act="qd-delsel"]'); await sleep(300);
    ok(await ev(n => UI.modal.kind === 'qdraw' && col(UI.modal.id).covers.length === n && window.__t.some(m => /in use, so it can.t be deleted\. Pick another cover first/.test(m)), P.n), 'the cover in use alone: it says plainly to pick another cover first; nothing is deleted', await ev(() => window.__t));
    /* everything: the cover in use stays; Cancel keeps all */
    await w.keyboard.press('Control+a'); await sleep(100); await w.keyboard.press('Delete'); await sleep(400);
    const ask = await ev(() => ({ kind: UI.modal && UI.modal.kind, text: ($('#modal') || {}).textContent || '' }));
    ok(ask.kind === 'confirm' && /Delete 3 covers\?/.test(ask.text) && /Recently deleted/.test(ask.text) && /cover in use stays/.test(ask.text), 'Delete key with all picked: asks about the 3 others and says the cover in use stays', ask);
    await shots('covdel-ask');
    await w.click('#modal [data-act="close-modal"]'); await sleep(400);
    ok(await ev(n => UI.modal && UI.modal.kind === 'qdraw' && QV.f === 'cov' && col(UI.modal.id).covers.length === n && QV.sel.size === n, P.n), 'Cancel: back in the Cover Art window, nothing deleted, the selection kept');
    await w.keyboard.press('Delete'); await sleep(400); await w.click('#modal [data-act="confirm-ok"]'); await sleep(600);
    const after = await ev(async id => { const c = col(id), tr = S.trash.filter(x => x.kind === 'dcover' && x.cid === id); return { n: c.covers.length, cover: c.cover, left: c.covers.map(x => x.id), tr: tr.length, bytes: (await Promise.all(tr.map(x => DB.get('art:' + x.cv.id)))).every(Boolean), modal: UI.modal && UI.modal.kind, tiles: document.querySelectorAll('#modal .qd-t').length, sel: QV.sel.size }; }, P.id);
    ok(after.n === 1 && after.left[0] === P.cover && after.cover === P.cover, 'the 3 others are gone from the project; the cover in use stays', after);
    ok(after.tr === 3 && after.bytes, 'they wait in Recently deleted, their pictures still on this computer', after);
    ok(after.modal === 'qdraw' && after.tiles === 1 && after.sel === 1, 'the window shows what is left', after);
    await shots('covdel-after');
    await w.keyboard.press('Control+z'); await sleep(500);
    ok(await ev(([id, n]) => col(id).covers.length === n && !S.trash.some(x => x.kind === 'dcover') && document.querySelectorAll('#modal .qd-t').length === n, [P.id, P.n]), 'Ctrl+Z in the window brings them back');
    /* one cover with the button; Restore from Settings › Recently deleted */
    await ev(() => { QV.sel.clear(); qvMark(); }); await w.click('#modal .qd-t:nth-child(3) .qd-tb'); await sleep(100);
    const gone = await ev(() => [...QV.sel][0]);
    await w.click('#qdfoot [data-act="qd-delsel"]'); await sleep(300); ok(await ev(() => /Delete this cover\?/.test($('#modal').textContent) && !/cover in use stays/.test($('#modal').textContent)), 'one cover: "Delete this cover?"');
    await w.click('#modal [data-act="confirm-ok"]'); await sleep(500);
    ok(await ev(([id, k]) => !col(id).covers.some(x => x.id === k) && S.trash[0].kind === 'dcover' && trashKind(S.trash[0]) === 'Cover · ' + col(id).name && /cover$/.test(trashName(S.trash[0])), [P.id, gone]), 'it is listed in Recently deleted as a Cover of the project');
    await w.click('#modal [data-act="close-modal"]'); await sleep(300);
    await ev(() => restoreTrash(0)); await sleep(400);
    ok(await ev(([id, k]) => col(id).covers.some(x => x.id === k) && !S.trash.some(x => x.kind === 'dcover'), [P.id, gone]), 'Restore puts it back');
    /* Delete for good only from Recently deleted */
    await ev(([id, k]) => { covTrash(col(id), [k]); save(); }, [P.id, gone]); await ev(() => purgeTrash(0)); await sleep(500);
    ok(await ev(async k => !(await DB.get('art:' + k)) && !srcs['art:' + k], gone), 'Delete for good (Recently deleted) removes the picture');
    ok(await ev(() => !qvCanDel({ id: 'x', mine: true, srvTok: 't', covers: [], tracks: [] }) && qvCanDel(S.cols.find(x => !x.example && !isFolder(x) && !isMine(x)))), 'a digital album has no Delete; a project has');
  } catch (e) { fail++; console.log('FAIL (error) ' + e.stack); }
  ok(!errs.length, 'no page errors', errs);
  await app.close(); console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
