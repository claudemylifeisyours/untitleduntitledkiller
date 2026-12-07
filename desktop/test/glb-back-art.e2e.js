// 3D model upload keeps the chosen back art (owner, Dec 7: Power Of The Dollar's vinyl showed a plain template back on iPhone).
// An image layer whose picture was not loaded yet was skipped, so the glb went up with a bare back. Checks: caseGLB loads the
// picture from this computer first, and the CD model's stamp (cd3d) is in the library list next to vinyl3d.
// Run (Linux): COMPASS_CFG=<fixture> xvfb-run -a -s "-screen 0 1600x1000x24" node desktop/test/glb-back-art.e2e.js
const path = require('path');
const { _electron } = require(process.env.PLAYWRIGHT || 'playwright');
const D = path.join(__dirname, '..'), sleep = ms => new Promise(r => setTimeout(r, ms));
const EXE = process.env.ELECTRON || path.join(D, 'node_modules/electron/dist/electron');
if (!process.env.COMPASS_CFG) { console.log('Set COMPASS_CFG'); process.exit(2); }
let fails = 0, passes = 0; const ok = (c, w, i) => { if (c) { passes++; console.log('  ok  ' + w); } else { fails++; console.log('  FAIL ' + w + (i !== undefined ? '  ' + JSON.stringify(i) : '')); } };
(async () => {
  const app = await _electron.launch({ executablePath: EXE, args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', D], cwd: D, env: { ...process.env, XDG_CONFIG_HOME: process.env.COMPASS_CFG } });
  const w = await app.firstWindow(), errs = []; w.on('pageerror', e => errs.push(String(e.message).slice(0, 300))); await sleep(6000);
  try {
    const r = await w.evaluate(async () => {
      const c = S.cols.find(x => S.cd.designs && S.cd.designs[x.id]); if (!c) return { none: true };
      /* a small red picture saved on this computer but not loaded: the back of the case */
      const cv = document.createElement('canvas'); cv.width = cv.height = 8; const g = cv.getContext('2d'); g.fillStyle = '#ff0000'; g.fillRect(0, 0, 8, 8);
      const blob = await new Promise(r => cv.toBlob(r, 'image/png')), k = 'img-backtest'; await DB.put(k, blob); delete srcs[k];
      const D = S.cd.designs[c.id], sheet = D.tray || D.back || Object.values(D).find(v => v && Array.isArray(v.layers));
      sheet.layers.push({ id: 'bt1', op: 1, rot: 0, type: 'img', src: k, name: 'Back art', ar: 1, x: 50, y: 50, w: 60 });
      const glb = await caseGLB(c, 256, true, 'cd');
      const lib = libDoc().cols.find(x => x.id === c.id);
      sheet.layers.pop(); return { glb: !!glb, loaded: !!srcs[k], hasCd3dKey: 'cd3d' in lib };
    });
    ok(!r.none, 'the fixture has a project with a CD design', r);
    ok(r.glb, 'the 3D model is built', r);
    ok(r.loaded, 'a back picture that was not loaded is loaded before the model is made', r);
    ok(r.hasCd3dKey, 'the library list carries the CD model stamp (cd3d)', r);
    ok(!errs.length, 'no page errors', errs);
  } catch (e) { fails++; console.log('  FAIL ' + e.message); }
  await app.close().catch(() => { });
  console.log(`\n${passes} passed, ${fails} failed`); process.exit(fails ? 1 : 0);
})();
