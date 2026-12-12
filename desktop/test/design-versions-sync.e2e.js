// The phone's CD and vinyl versions sync with the desktop (owner, Dec 12). The web edit setDesign carries the main design and,
// optionally, alts (the whole S.cd.alts list for the project) and vo (S.cd.vo: whose vinyl each design holds). The desktop applies
// them, fetches their pictures, and the cloud library it uploads carries cd.alts and cd.vo so the phone can read them.
// Run (Linux):  xvfb-run -a node desktop/test/design-versions-sync.e2e.js     Build first: cd desktop && node make-page.js
// Env: ELECTRON, PLAYWRIGHT.
const path = require('path'), fs = require('fs'), os = require('os');
const { _electron } = require(process.env.PLAYWRIGHT || 'playwright');
const D = path.join(__dirname, '..'), sleep = ms => new Promise(r => setTimeout(r, ms));
const EXE = process.env.ELECTRON || path.join(D, 'node_modules/electron/dist/electron');
const CFG = fs.mkdtempSync(path.join(os.tmpdir(), 'compass-dvs-'));
let fails = 0, passes = 0; const ok = (what, cond, info) => { if (cond) { passes++; console.log('  ok  ' + what); } else { fails++; console.log('  FAIL ' + what + (info !== undefined ? '  ' + JSON.stringify(info).slice(0, 600) : '')); } };
(async () => {
  const app = await _electron.launch({ executablePath: EXE, args: ['--no-sandbox', D], cwd: D, env: { ...process.env, XDG_CONFIG_HOME: CFG } });
  const w = await app.firstWindow(), errs = []; w.on('pageerror', e => errs.push(String(e.message).slice(0, 300)));
  await sleep(5000); const ev = (f, a) => w.evaluate(f, a);
  try {
    await ev(() => { if (typeof OB !== 'undefined' && OB.on) obClose('skip'); S.ob = S.ob || 1; if (UI.modal) closeModal(); save(); });
    const cid = await ev(() => { const c = newProject('Versions'); S.cols.push(c); save(); return c.id; });
    const M = { $: { id: 'dsgA', name: 'Versions CD Case #1', n: 1 }, front: { bg: '#101010', layers: [] } };
    const A2 = { $: { id: 'dsgB', name: 'Versions CD Case #2', n: 2 }, front: { bg: '#202020', layers: [] }, vinyl: { vFront: { bg: '#000000', layers: [] } } };
    const r1 = await ev(async ([c, M, A2]) => webEditApply(null, { op: 'setDesign', colId: c, design: M, alts: [A2], vo: { dsgA: 'dsgB' } }, { skip: new Set() }), [cid, M, A2]);
    const st = await ev(c => ({ main: S.cd.designs[c] && S.cd.designs[c].$.id, alts: ((S.cd.alts || {})[c] || []).map(d => d.$.id), vo: (S.cd.vo || {})[c], all: dsgAll(col(c)).map(d => d.$.name) }), cid);
    ok('setDesign applies the main design and its other versions', r1 === true && st.main === 'dsgA' && st.alts.join() === 'dsgB' && st.vo && st.vo.dsgA === 'dsgB' && st.all.length === 2, st);
    const cdBlock = await ev(() => { const L = libDoc(); return L && L.cd ? { alts: Object.keys(L.cd.alts || {}), vo: Object.keys(L.cd.vo || {}) } : 'no cd'; });
    ok('the cloud library carries cd.alts and cd.vo', cdBlock && cdBlock.alts && cdBlock.alts.includes(cid) && cdBlock.vo.includes(cid), cdBlock);
    const r2 = await ev(async c => webEditApply(null, { op: 'setDesign', colId: c, design: { $: { id: 'dsgA', name: 'Versions CD Case #1', n: 1 }, front: { bg: '#303030', layers: [] } } }, { skip: new Set() }), cid);
    const st2 = await ev(c => ({ bg: S.cd.designs[c].front.bg, alts: ((S.cd.alts || {})[c] || []).length }), cid);
    ok('a setDesign without alts keeps the versions the desktop has (older phones)', r2 === true && st2.bg === '#303030' && st2.alts === 1, st2);
    await ev(async c => webEditApply(null, { op: 'setDesign', colId: c, design: S.cd.designs[c], alts: [], vo: {} }, { skip: new Set() }), cid);
    const st3 = await ev(c => ({ alts: (S.cd.alts || {})[c], vo: (S.cd.vo || {})[c] }), cid);
    ok('an empty list removes the versions', !st3.alts && !st3.vo, st3);
    ok('no page errors', !errs.length, errs);
  } catch (e) { fails++; console.log('  FAIL ' + (e.stack || e)); }
  await app.close().catch(() => { });
  console.log(`\n${passes} passed, ${fails} FAIL`); process.exit(fails ? 1 : 0);
})();
