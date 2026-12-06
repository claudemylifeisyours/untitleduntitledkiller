// Creator, 3D view (Simple and Advanced): the navigation gizmo. Clicking an axis ball snaps the camera to look along that axis,
// the same axis again flips to the other side, dragging orbits, +/- zoom, reset restores the view; Reduce animations makes it instant.
// Run (Linux):  xvfb-run -a -s "-screen 0 1600x1000x24" node desktop/test/creator-gizmo.e2e.js   (build first: cd desktop && node make-page.js)
// Env: ELECTRON, PLAYWRIGHT, COMPASS_CFG, SHOTS (screenshot folder: light and dark)
const path = require('path'), fs = require('fs');
const { _electron } = require(process.env.PLAYWRIGHT || 'playwright');
const D = path.join(__dirname, '..'), SHOTS = process.env.SHOTS || '', sleep = ms => new Promise(r => setTimeout(r, ms));
const EXE = process.env.ELECTRON || path.join(D, 'node_modules/electron/dist/electron');
let fails = 0; const ok = (c, what, info) => { if (c) console.log('  ok  ' + what); else { fails++; console.log('  FAIL ' + what + (info !== undefined ? '  ' + JSON.stringify(info) : '')); } };
(async () => {
  const cfg = process.env.COMPASS_CFG || await require('./make-fixture').fresh();
  const app = await _electron.launch({ executablePath: EXE, args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', D], cwd: D, env: { ...process.env, XDG_CONFIG_HOME: cfg } });
  const w = await app.firstWindow(), errs = []; w.on('pageerror', e => errs.push(String(e.message).slice(0, 300))); await w.setViewportSize({ width: 1500, height: 900 }); await sleep(5000);
  const ev = (f, a) => w.evaluate(f, a);
  const near = (a, b) => { const m = Math.abs(a - b) % (Math.PI * 2); return Math.min(m, Math.PI * 2 - m) < .05; };
  const cam = () => ev(() => ({ rx: C3.rx, ry: C3.ry, tx: C3.tx, ty: C3.ty, tz: C3.tz, z: C3.z }));
  const settle = async () => { for (let i = 0; i < 40; i++) { const c = await cam(); if (Math.abs(c.rx - c.tx) < .01 && Math.abs(c.ry - c.ty) < .01 && Math.abs(c.z - c.tz) < .1) return c; await sleep(100); } return cam(); };
  /* click a ball the way a person would: find its place from the gizmo's drawn balls */
  const clickBall = async (k, sg) => { const p = await ev(([k, sg]) => { const G = C3.giz, b = G.balls.find(o => o.k === k && o.sg === sg), r = G.cv.getBoundingClientRect(); return { x: r.left + b.sx / 92 * r.width, y: r.top + b.sy / 92 * r.height }; }, [k, sg]); await w.mouse.click(p.x, p.y); };
  const shot = async n => { if (!SHOTS) return; fs.mkdirSync(SHOTS, { recursive: true }); for (const t of ['light', 'dark']) { await ev(t => { S.prefs.theme = t; save(); applyPrefs(); }, t); await sleep(600); await w.screenshot({ path: path.join(SHOTS, n + '-' + t + '.png') }); } };
  const suite = async mode => {
    console.log(mode + ' editor');
    await ev(async mode => { const t = ms => new Promise(r => setTimeout(r, ms)); S.prefs.uiMode = mode; S.prefs.uiModeBy = {}; S.prefs.reduceMotion = false; S.cd.lock = false; act('nav', { dataset: { view: 'library' } }); await t(500); act('nav', { dataset: { view: 'cd' } }); await t(800); S.cd.home = false; cdOpenTab(cdList()[0].id, false); await t(1500); if (S.cd.view !== '3d') { if (mode === 'simple') { S.cd.view = '3d'; act('edm-set', { dataset: { ed: 'cd', k: 'simple' } }); } else cdAct('cd-view', { dataset: { k: '3d' } }); } for (let i = 0; i < 80 && !(C3 && !C3.building && C3.r.domElement.isConnected); i++) await t(100); await t(1500); UI.cdv = UI.cdv || {}; UI.cdv.auto = false; if (UI.cdIso) cdIsoSet(null); C3.tx = C3.rx = 0; C3.ty = C3.ry = 0; C3.tz = C3.z = 44; }, mode);
    const g = await ev(() => { const e = document.getElementById('c3giz'); if (!e) return null; const r = e.getBoundingClientRect(), c = document.getElementById('cdview').getBoundingClientRect(); return { l: r.left, t: r.top, w: r.width, h: r.height, cr: c.right, ct: c.top, cl: c.left, btns: e.querySelectorAll('button').length, ballsN: C3.giz.balls.length }; });
    ok(g && g.btns === 3 && g.ballsN === 6, 'gizmo is on the 3D stage with 6 balls and 3 buttons', g);
    ok(g && g.w <= 100 && g.t - g.ct <= 70 && g.cr - (g.l + g.w) <= 20, 'small, in the top-right corner', g);
    const cover = await ev(() => { const e = document.getElementById('c3giz').getBoundingClientRect(), hits = []; document.querySelectorAll('#cdview ~ *, #pstools, #psfaces, #pslayers, .ps-panel, .sx-rail, .sx-3dc, .sx-play, .sx-lyr, .sx-slot').forEach(n => { const r = n.getBoundingClientRect(); if (r.width && r.height && getComputedStyle(n).visibility !== 'hidden' && r.left < e.right && r.right > e.left && r.top < e.bottom && r.bottom > e.top) hits.push(n.id || n.className); }); return hits; });
    ok(cover.length === 0, 'does not cover the parts list or toolbar', cover);
    await shot('gizmo-' + mode + '-front');
    const views = [['x', 1, 0, -Math.PI / 2], ['x', -1, 0, Math.PI / 2], ['y', 1, Math.PI / 2, null], ['y', -1, -Math.PI / 2, null], ['z', 1, 0, 0], ['z', -1, 0, Math.PI]];
    for (const [k, sg, tx, ty] of views) {
      const before = await ev(() => C3.ty); await clickBall(k, sg); const mid = await cam(); const c = await settle();
      ok(near(c.rx, tx) && (ty === null || near(c.ry, ty)), `click ${sg > 0 ? '+' : '-'}${k.toUpperCase()}: camera looks along it`, c);
      if (k === 'x' && sg === 1) { ok(Math.abs(mid.rx - tx) > .001 || Math.abs(mid.ry - ty) > .05 || near(before, ty), 'it glides there (not instant)', { before, mid }); await shot('gizmo-' + mode + '-right'); }
      if (k === 'y' && sg === 1) await shot('gizmo-' + mode + '-top');
    }
    /* the same axis again flips to the other side */
    await clickBall('z', 1); await settle(); await clickBall('z', 1); let c = await settle(); ok(near(c.ry, Math.PI) && near(c.rx, 0), 'click +Z twice: flips to -Z (back)', c);
    await clickBall('x', 1); await settle(); await clickBall('x', 1); c = await settle(); ok(near(c.ry, Math.PI / 2), 'click +X twice: flips to -X (left)', c);
    await clickBall('y', 1); await settle(); await clickBall('y', 1); c = await settle(); ok(near(c.rx, -Math.PI / 2), 'click +Y twice: flips to -Y (bottom)', c);
    /* drag orbits */
    await clickBall('z', 1); await settle(); const p = await ev(() => { const r = C3.giz.cv.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + 4 }; });
    await w.mouse.move(p.x, p.y); await w.mouse.down(); await w.mouse.move(p.x + 30, p.y + 10, { steps: 5 }); await w.mouse.up(); c = await settle();
    ok(Math.abs(c.ty) > .15 && Math.abs(c.tx) > .03, 'dragging the gizmo orbits the view', c);
    /* zoom and reset */
    const z0 = (await cam()).tz; await w.click('#c3giz [data-g=in]'); let z1 = (await settle()).tz; await w.click('#c3giz [data-g=out]'); await w.click('#c3giz [data-g=out]'); const z2 = (await settle()).tz;
    ok(z1 < z0 && z2 > z1, 'plus zooms in, minus zooms out', { z0, z1, z2 });
    await w.click('#c3giz [data-g=reset]'); c = await settle(); ok(near(c.rx, 0) && near(c.ry, 0) && Math.abs(c.z - 44) < .5, 'reset view returns to the front at the default zoom', c);
    /* Reduce animations: instant */
    await ev(() => { S.prefs.reduceMotion = true; save(); applyPrefs(); }); await clickBall('x', 1); c = await cam(); ok(near(c.rx, 0) && near(c.ry, -Math.PI / 2), 'Reduce animations: the snap is instant', c);
    await ev(() => { S.prefs.reduceMotion = false; save(); applyPrefs(); });
    /* auto-rotate stops when the gizmo takes the view */
    await ev(() => { UI.cdv.auto = true; }); await clickBall('z', 1); ok(await ev(() => !UI.cdv.auto), 'choosing a view ends Auto-rotate');
    /* the canvas still orbits and the gizmo follows */
    await ev(() => { C3.tx = C3.rx = 0; C3.ty = C3.ry = 0; C3.dirty = true; }); await sleep(300);
    const mv = await ev(() => { const r = C3.r.domElement.getBoundingClientRect(); return { x: r.left + 40, y: r.top + r.height / 2 }; /* clear of the island, which floats over the canvas's bottom corner */ }); await w.mouse.move(mv.x, mv.y); await w.mouse.down(); await w.mouse.move(mv.x + 60, mv.y, { steps: 6 }); await w.mouse.up(); await sleep(500);
    const f = await ev(() => { const o = C3.giz.balls.find(b => b.k === 'z' && b.sg === 1), x = C3.giz.balls.find(b => b.k === 'x' && b.sg === 1); return { zx: o.sx - 46, xz: x.z, ry: C3.ry }; });
    ok(Math.abs(f.ry) > .2 && Math.abs(f.zx) > 3, 'orbiting the canvas turns the gizmo live', f);
  };
  try {
    await ev(() => { try { obClose('skip'); } catch (e) { } });
    await suite('simple'); await suite('advanced');
    ok(errs.length === 0, 'no page errors', errs);
  } catch (e) { fails++; console.log('  FAIL ' + (e && e.stack || e)); }
  await app.close(); console.log(fails ? fails + ' FAILED' : 'all passed'); process.exit(fails ? 1 : 0);
})();
