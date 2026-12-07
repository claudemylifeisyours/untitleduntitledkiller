// APM versions list in the FL Studio versions panel: snapshotNow -> Ver. 0.1, label / milestone / tags, Milestones filter, Restore to a temp folder.
// Run (Linux):  TMPDIR=/tmp/gbt xvfb-run -a node desktop/test/apm-versions.e2e.js    Env: ELECTRON, PLAYWRIGHT, COMPASS_CFG, SHOTS. Build first: cd desktop && node make-page.js
const path = require('path'), fs = require('fs'), os = require('os');
const { _electron } = require(process.env.PLAYWRIGHT || 'playwright');
const D = path.join(__dirname, '..'), SHOTS = process.env.SHOTS || '', sleep = ms => new Promise(r => setTimeout(r, ms));
const EXE = process.env.ELECTRON || path.join(D, 'node_modules/electron/dist/electron');
let fails = 0; const ok = (c, what, info) => { if (c) console.log('  ok  ' + what); else { fails++; console.log('  FAIL ' + what + (info !== undefined ? '  ' + JSON.stringify(info).slice(0, 600) : '')); } };
const errs = [];
(async () => {
  if (!process.env.COMPASS_CFG) process.env.COMPASS_CFG = await require('./make-fixture').fresh();
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'apmv-')), proj = path.join(tmp, 'Song'); fs.mkdirSync(proj); const flp = path.join(proj, 'Song.flp'), out = path.join(tmp, 'restored');
  fs.mkdirSync(out); fs.writeFileSync(flp, 'FLhd-first-version');
  const app = await _electron.launch({ executablePath: EXE, args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', D], cwd: D, env: { ...process.env, XDG_CONFIG_HOME: process.env.COMPASS_CFG } });
  const w = await app.firstWindow(); w.on('pageerror', e => errs.push(String(e.stack || e.message).slice(0, 500)));
  await w.setViewportSize({ width: 1300, height: 900 }).catch(() => { }); await sleep(5000);
  const ev = (f, a) => w.evaluate(f, a), click = async sel => { await w.locator(sel).first().click(); await sleep(400); };
  const shot = async n => { if (!SHOTS) return; fs.mkdirSync(SHOTS, { recursive: true }); for (const t of ['light', 'dark']) { await ev(t => { document.documentElement.dataset.theme = t; document.documentElement.dataset.tone = t; }, t); await sleep(400); await w.screenshot({ path: path.join(SHOTS, n + '-' + t + '.png') }); } };
  const txt = () => ev(() => document.querySelector('#modal').innerText);
  try {
    try { await ev(() => obClose('skip')); } catch (e) { }
    ok(await ev(() => !!(window.tpDesktop && tpDesktop.apm && tpDesktop.apm.idOf)), 'tpDesktop.apm.idOf exists');
    await ev(f => { UI.flVersOf = f; openModal('flvers'); }, flp); await sleep(1200);
    ok(/No versions yet\. Every save in FL Studio makes one\./.test(await txt()), 'empty state', await txt());
    await shot('apm-empty');
    await click('[data-act="apm-now"]'); await w.waitForSelector('.apm-row', { timeout: 15000 }); await sleep(300);
    ok(/Ver\. 0\.1/.test(await txt()), 'list shows Ver. 0.1', await txt());
    ok(/\b\d+ files?\b/.test(await txt()) && /\bKB\b|\bMB\b/.test(await txt()), 'row shows size and file count');
    fs.writeFileSync(flp, 'FLhd-second-version-longer'); await click('[data-act="apm-now"]'); await w.waitForFunction(() => document.querySelectorAll('.apm-row').length === 2, null, { timeout: 15000 });
    ok(await ev(() => document.querySelector('.apm-row b').textContent) === 'Ver. 0.2', 'newest first');
    // label on 0.1
    await click('.apm-row[data-n="1"] [data-act="apm-label"]'); await w.fill('#m-ask', 'Verse done'); await click('[data-act="ask-ok"]'); await sleep(600);
    ok(/Verse done/.test(await txt()), 'label shows');
    await click('.apm-row[data-n="1"] [data-act="apm-ms"]'); await sleep(500);
    ok(await ev(() => !!document.querySelector('.apm-row[data-n="1"] .apm-star')), 'milestone star shows');
    await click('.apm-row[data-n="1"] [data-act="apm-tag"]'); await w.fill('#m-ask', 'mix'); await click('[data-act="ask-ok"]'); await sleep(600);
    await click('.apm-row[data-n="1"] [data-act="apm-tag"]'); await w.fill('#m-ask', 'draft'); await click('[data-act="ask-ok"]'); await sleep(600);
    ok(await ev(() => document.querySelectorAll('.apm-row[data-n="1"] .apm-tag').length) === 2, 'two tags');
    await click('.apm-row[data-n="1"] .apm-tag [data-act="apm-untag"]'); await sleep(500);
    ok(await ev(() => [...document.querySelectorAll('.apm-row[data-n="1"] .apm-tag')].map(e => e.textContent.trim()).join()) === 'draft', 'tag removed');
    await shot('apm-list');
    await click('[data-act="apm-filter"][data-k="ms"]');
    ok(await ev(() => document.querySelectorAll('.apm-row').length) === 1, 'Milestones filter shows only the starred version');
    const ids = await ev(f => tpDesktop.apm.idOf(f), flp);
    const st = await ev(id => tpDesktop.apm.list(id), ids.v); const v1 = st.v.find(x => x.n === 1);
    ok(v1 && v1.label === 'Verse done' && v1.milestone && v1.tags.join() === 'draft', 'stored meta', v1);
    // filter remembered
    await ev(() => closeModal()); await ev(f => { UI.flVersOf = f; UI.apmV = null; openModal('flvers'); }, flp); await sleep(1200);
    ok(await ev(() => document.querySelectorAll('.apm-row').length) === 1, 'filter remembered per project');
    await click('.apm-row [data-act="apm-restore"]'); await w.fill('#m-ask', out); await click('[data-act="ask-ok"]'); await sleep(1500);
    ok(/Restored to/.test(await txt()) && !!(await w.locator('[data-act="apm-open"]').count()), 'Restored message with Open folder', await txt());
    const dirs = fs.readdirSync(out); ok(dirs.length === 1 && fs.existsSync(path.join(out, dirs[0], 'Song.flp')) && fs.readFileSync(path.join(out, dirs[0], 'Song.flp'), 'utf8') === 'FLhd-first-version', 'restored file exists with the old content', dirs);
    ok(fs.readFileSync(flp, 'utf8') === 'FLhd-second-version-longer', 'project itself untouched');
    await shot('apm-restored');
    // export zip: asks for the folder, shows Saved <file> + Open folder, writes a real zip
    const zdir = path.join(tmp, 'zips'); fs.mkdirSync(zdir);
    ok(await w.locator('.apm-row [data-act="apm-zip"]').count() === 1 && /Export zip/.test(await txt()), 'Export zip button on the row');
    await click('.apm-row [data-act="apm-zip"]'); ok(await w.inputValue('#m-ask') === proj, 'zip folder defaults to the project folder', await w.inputValue('#m-ask'));
    await w.fill('#m-ask', zdir); await click('[data-act="ask-ok"]'); await sleep(1500);
    const zf = fs.readdirSync(zdir); ok(zf.length === 1 && zf[0] === 'Song - (Ver. 0.1).zip', 'zip named after the version', zf);
    ok(/Saved\s+Song - \(Ver\. 0\.1\)\.zip/.test(await txt()) && !!(await w.locator('[data-act="apm-open"]').count()), 'Saved <file> with Open folder', await txt());
    const zr = require('child_process').spawnSync('python3', ['-I', '-c', 'import sys,zipfile\nz=zipfile.ZipFile(sys.argv[1]);print(z.testzip(),z.namelist(),z.read("Song.flp").decode())', path.join(zdir, zf[0])], { encoding: 'utf8' });
    ok(zr.stdout.trim() === "None ['Song.flp'] FLhd-first-version", 'zip holds the old content', zr.stdout + zr.stderr);
    await shot('apm-export');
    ok(errs.length === 0, 'no page errors', errs);
  } catch (e) { fails++; console.log('  FAIL exception', e.message); }
  await app.close().catch(() => { }); fs.rmSync(tmp, { recursive: true, force: true });
  console.log(fails ? fails + ' failed' : 'all passed'); process.exit(fails ? 1 : 0);
})();
