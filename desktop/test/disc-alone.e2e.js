// Creator, 3D view: choosing the Disc part shows ONLY the 3D disc (no case), centred and large; every other part keeps showing the case.
// Run (Linux):  xvfb-run -a -s "-screen 0 1600x1000x24" node desktop/test/disc-alone.e2e.js
// Env: ELECTRON, PLAYWRIGHT, COMPASS_CFG (default: a fresh fixture), SHOTS (screenshot folder: light and dark). Build first: cd desktop && node make-page.js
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
  try {
    await ev(() => { try { obClose('skip'); } catch (e) { } });
    await ev(async () => { const t = ms => new Promise(r => setTimeout(r, ms)); S.prefs.uiMode = 'simple'; S.prefs.uiModeBy = {}; act('nav', { dataset: { view: 'cd' } }); await t(800); S.cd.home = false; cdOpenTab(cdList()[0].id, false); await t(1500); S.cd.view = '3d'; act('edm-set', { dataset: { ed: 'cd', k: 'simple' } }); await t(2500); });
    const state = () => ev(() => { const ch = C3.root.children, vis = ch.filter(o => o.visible); return { iso: UI.cdIso || null, sheet: S.cd.sheet, view: S.cd.view, simple: !!document.getElementById('sx'), total: ch.length, shown: vis.length, discShown: !!C3.disc && C3.disc.visible, onlyDisc: vis.length > 0 && vis.every(o => o === C3.disc || (C3.isoSet && C3.isoSet.has(o))), isoSize: C3.isoSet ? C3.isoSet.size : 0, tz: C3.tz, tx: C3.tx, alone: !!S.prefs.sxAlone }; });
    const pick = k => ev(async k => { sxAct('cd-sx-part', { dataset: { k } }); await new Promise(r => setTimeout(r, 1600)); }, k);
    const shot = async n => { if (!SHOTS) return; fs.mkdirSync(SHOTS, { recursive: true }); for (const t of ['light', 'dark']) { await ev(t => { S.prefs.theme = t; save(); applyPrefs(); }, t); await sleep(500); await w.screenshot({ path: path.join(SHOTS, n + '-' + t + '.png') }); } };
    let s = await state(); ok(s.simple && s.view === '3d', 'Simple creator is open in 3D', s);
    await ev(() => { S.prefs.sxAlone = false; save(); });
    await pick('front'); s = await state(); ok(!s.iso && s.shown >= 3 && s.discShown !== undefined, 'Front: the whole case shows (Part alone is off)', s); await shot('creator-front');
    await pick('disc'); s = await state(); ok(s.iso === 'disc' && s.sheet === 'disc', 'Disc: the part is shown alone', s);
    ok(s.onlyDisc && s.shown >= 1 && s.shown === s.isoSize, 'Disc: the disc is the only thing drawn (no case, no tray, no lid)', s);
    ok(s.tx === 0 && s.tz >= 22 && s.tz <= 80, 'Disc: faces you, centred, framed large', s);
    const box = await ev(() => { const c = $('#cdview canvas') || document.querySelector('#sx canvas'); const r = c && c.getBoundingClientRect(); return r ? { w: r.width, h: r.height } : null; }); ok(box && box.w > 400, 'the 3D stage is on screen', box);
    await shot('creator-disc');
    await pick('tray'); s = await state(); ok(!s.iso && s.shown >= 3, 'Back: the case is back', s);
    await pick('disc'); await pick('inside'); s = await state(); ok(!s.iso && s.shown >= 3, 'Disc then Inside: the case comes back', s);
    await pick('trayIn'); s = await state(); ok(!s.iso && s.shown >= 3, 'Under tray keeps the case', s);
    await pick('spines'); s = await state(); ok(s.iso && /spine/i.test(s.iso) || !s.iso, 'Spines unchanged (they were already shown alone)', s);
    await ev(() => { S.prefs.sxAlone = true; save(); }); await pick('disc'); s = await state(); ok(s.iso === 'disc' && s.onlyDisc, 'Part alone on: the disc is still alone', s);
    await ev(() => { S.prefs.sxAlone = false; save(); }); await pick('front'); s = await state(); ok(!s.iso, 'Part alone off again: the case is back', s);
    ok(errs.length === 0, 'no page errors', errs);
  } catch (e) { fails++; console.log('  FAIL ' + (e && e.stack || e)); }
  await app.close(); console.log(fails ? fails + ' FAILED' : 'all passed'); process.exit(fails ? 1 : 0);
})();
