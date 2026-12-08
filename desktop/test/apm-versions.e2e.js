// APM versions list in the FL Studio versions panel: snapshotNow -> Ver. 0.1, label / milestone / tags, Milestones filter, Restore to a temp folder,
// Export zip; space: the meter, Delete version, the cap and Free up space, the free-disk guard, Settings › Storage › FL Studio versions.
// The APM store goes to a temp Documents folder (user-dirs.dirs in the fixture), never the real one.
// Run (Linux):  TMPDIR=/tmp/gbt xvfb-run -a node desktop/test/apm-versions.e2e.js    Env: ELECTRON, PLAYWRIGHT, COMPASS_CFG, SHOTS. Build first: cd desktop && node make-page.js
const path = require('path'), fs = require('fs'), os = require('os');
const { _electron } = require(process.env.PLAYWRIGHT || 'playwright');
const D = path.join(__dirname, '..'), SHOTS = process.env.SHOTS || '', sleep = ms => new Promise(r => setTimeout(r, ms));
const EXE = process.env.ELECTRON || path.join(D, 'node_modules/electron/dist/electron');
let fails = 0; const ok = (c, what, info) => { if (c) console.log('  ok  ' + what); else { fails++; console.log('  FAIL ' + what + (info !== undefined ? '  ' + JSON.stringify(info).slice(0, 600) : '')); } };
const errs = [];
(async () => {
  const madeCfg = !process.env.COMPASS_CFG; if (madeCfg) process.env.COMPASS_CFG = await require('./make-fixture').fresh();
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'apmv-')), proj = path.join(tmp, 'Song'); fs.mkdirSync(proj); const flp = path.join(proj, 'Song.flp'), out = path.join(tmp, 'restored');
  fs.mkdirSync(out); fs.writeFileSync(flp, 'FLhd-first-version');
  const DOCS = path.join(tmp, 'Docs'), APM = path.join(DOCS, 'Compass', 'APM'); fs.mkdirSync(DOCS); fs.writeFileSync(path.join(process.env.COMPASS_CFG, 'user-dirs.dirs'), `XDG_DOCUMENTS_DIR="${DOCS}"\n`);
  const app = await _electron.launch({ executablePath: EXE, args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', D], cwd: D, env: { ...process.env, XDG_CONFIG_HOME: process.env.COMPASS_CFG, COMPASS_TEST_APM_MINFREE: '0' } });
  const w = await app.firstWindow(); w.on('pageerror', e => errs.push(String(e.stack || e.message).slice(0, 500)));
  await w.setViewportSize({ width: 1300, height: 900 }).catch(() => { }); await sleep(5000);
  const ev = (f, a) => w.evaluate(f, a), click = async sel => { await w.locator(sel).first().click(); await sleep(400); };
  const shot = async n => { if (!SHOTS) return; fs.mkdirSync(SHOTS, { recursive: true }); for (const t of ['light', 'dark']) { await ev(t => { document.documentElement.dataset.theme = t; document.documentElement.dataset.tone = t; }, t); await sleep(400); await w.screenshot({ path: path.join(SHOTS, n + '-' + t + '.png') }); } };
  const txt = () => ev(() => document.querySelector('#modal').innerText);
  const objBytes = () => { let t = 0; const od = path.join(APM, 'objects'); for (const a of fs.existsSync(od) ? fs.readdirSync(od) : []) if (a.length === 2) for (const f of fs.readdirSync(path.join(od, a))) t += fs.statSync(path.join(od, a, f)).size; return t; };
  const usage = async () => (await ev(() => tpDesktop.apm.usage())).v;
  const LOOKS = [['crystal', 'light'], ['crystal', 'dark'], ['classic', 'light'], ['classic', 'dark']];
  const look = (sk, t) => ev(([sk, t]) => { S.prefs.skin = sk; S.prefs.theme = t; save(); applySkin(); applyPrefs(); document.documentElement.dataset.theme = t; document.documentElement.dataset.tone = t; }, [sk, t]);
  const shots4 = async (n, redraw) => { if (!SHOTS) return; fs.mkdirSync(SHOTS, { recursive: true }); for (const [sk, t] of LOOKS) { await look(sk, t); if (redraw) await redraw(); await sleep(500); await w.screenshot({ path: path.join(SHOTS, `apm-meter-${n}-${sk}-${t}.png`) }); } };
  const vers = async () => { await ev(f => { closeModal(); UI.flVersOf = f; UI.apmV = null; openModal('flvers'); }, flp); await w.waitForSelector('.apm-row', { timeout: 10000 }); await sleep(600); };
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
    // ---- space: the meter, Delete version, the cap and Free up space, the free-disk guard, Settings › Storage ----
    await click('[data-act="apm-filter"][data-k="all"]');
    await w.waitForFunction(() => /Versions use .+ on this computer/.test((document.querySelector('#modal .apm-use') || {}).innerText || ''), null, { timeout: 10000 });
    const useTxt = () => ev(() => (document.querySelector('#modal .apm-use') || {}).innerText || '');
    ok(/Versions use \d+(\.\d)? KB on this computer \(0% of 20 GB\)/.test(await useTxt()), 'top line: Versions use … on this computer (0% of 20 GB)', await useTxt());
    ok(fs.existsSync(path.join(APM, 'index.json')), 'store and its index are in the test Documents folder');
    let u = await usage(); ok(u.total === objBytes() && u.cap === 20 * 1024 ** 3 && u.prune === false, 'usage = real object bytes; defaults 20 GB, no auto-remove', { total: u.total, disk: objBytes(), cap: u.cap, prune: u.prune });
    ok(u.projects.length === 1 && u.projects[0].name === 'Song' && u.projects[0].versions === 2, 'per-project row', u.projects);
    for (let i = 3; i <= 8; i++) { fs.writeFileSync(flp, 'FLhd-v' + i + '-' + 'x'.repeat(i * 400)); const r = await ev(f => tpDesktop.apm.snapshotNow(f), flp); if (!(r.ok && r.v.saved && r.v.n === i)) ok(false, 'snapshot ' + i, r); }
    await vers(); ok(await ev(() => document.querySelectorAll('.apm-row').length) === 8, '8 versions');
    ok(await w.locator('.apm-row[data-n="8"] [data-act="apm-del"]').count() === 1, 'Delete on each row');
    const b8 = objBytes(); await click('.apm-row[data-n="8"] [data-act="apm-del"]');
    ok(/Delete Ver\. 0\.8\?/.test(await txt()) && /removed from this computer for good/.test(await txt()), 'asks before deleting', await txt());
    await click('[data-act="confirm-ok"]'); await w.waitForFunction(() => document.querySelectorAll('.apm-row').length === 7, null, { timeout: 10000 });
    ok(!(await ev(() => !!document.querySelector('.apm-row[data-n="8"]'))), 'Ver. 0.8 gone');
    u = await usage(); ok(objBytes() < b8 && u.total === objBytes(), 'its file was removed and the total follows', { before: b8, after: objBytes(), total: u.total });
    // the cap: a save that would pass it is skipped and the Versions window says so
    await ev(c => tpDesktop.apm.config({ cap: c }), u.total + 50); fs.writeFileSync(flp, 'FLhd-too-big-' + 'y'.repeat(5000));
    await click('[data-act="apm-now"]'); await w.waitForSelector('#modal .apm-warn', { timeout: 15000 }); await sleep(400);
    ok(/No new version of Song was saved: FL Studio versions have reached their .+ limit\./.test(await useTxt()) && await w.locator('.apm-use [data-act="apm-free"]').count() === 1, 'skipped save: notice with Free up space', await useTxt());
    ok(await ev(() => document.querySelectorAll('.apm-row').length) === 7, 'no version made');
    await shots4('versions-full', async () => { await vers(); });
    // Free up space: lists what goes and what it frees, before doing anything (v1 is a milestone, 3-7 are the newest 5: only 0.2 may go)
    await click('.apm-use [data-act="apm-free"]'); await w.waitForSelector('#modal .apm-fl li', { timeout: 10000 }); await sleep(300);
    const fl = await ev(() => [...document.querySelectorAll('#modal .apm-fl li')].map(e => e.innerText.replace(/\s+/g, ' ')));
    ok(fl.length === 1 && /Song · Ver\. 0\.2/.test(fl[0]) && /frees \d/.test(fl[0]), 'plan: only the old automatic Ver. 0.2', fl);
    ok(/1 version would be removed, freeing/.test(await txt()) && /isn't enough/.test(await txt()), 'says what it frees and that it is not enough', await txt());
    ok(await ev(() => document.querySelectorAll('.apm-row').length) === 0 && fs.existsSync(path.join(APM, 'projects', ids.v, 'versions', '2.json')), 'nothing removed yet');
    await shots4('free', async () => { await ev(() => openModal('apmfree')); });
    await click('[data-act="apm-freego"]'); await w.waitForSelector('.apm-row', { timeout: 10000 }); await sleep(800);
    ok(!fs.existsSync(path.join(APM, 'projects', ids.v, 'versions', '2.json')) && fs.existsSync(path.join(APM, 'projects', ids.v, 'versions', '1.json')), 'Ver. 0.2 removed, the milestone kept');
    // the free-disk guard
    await ev(() => tpDesktop.apm.config({ cap: 20 * 1024 ** 3, minFree: 1e15 })); await sleep(800); fs.writeFileSync(flp, 'FLhd-disk-' + 'z'.repeat(3000));
    await vers(); await click('[data-act="apm-now"]'); await w.waitForFunction(() => /free on this disk/.test((document.querySelector('#modal .apm-use') || {}).innerText || ''), null, { timeout: 15000 });
    ok(/No new version of Song was saved: only .+ is free on this disk, and Compass Music Player keeps 2 GB free\./.test(await useTxt()), 'disk guard notice', await useTxt());
    await ev(() => tpDesktop.apm.config({ minFree: 0 })); const nb = await ev(() => document.querySelectorAll('.apm-row').length);
    await click('[data-act="apm-now"]'); await w.waitForFunction(n => document.querySelectorAll('.apm-row').length === n + 1, nb, { timeout: 15000 }); await sleep(500);
    ok(!(await ev(() => !!document.querySelector('#modal .apm-warn'))), 'saved again: notice gone');
    ok(await ev(() => document.querySelector('.apm-row b').textContent) === 'Ver. 0.9', 'numbers never reused (0.8 was deleted, next is 0.9)', await ev(() => document.querySelector('.apm-row b').textContent));
    await shots4('versions', async () => { await vers(); });
    // Settings › Storage › FL Studio versions
    await ev(() => { closeModal(); act('nav', { dataset: { view: 'settings' } }); }); await w.waitForSelector('#apmstore .cap-bar', { timeout: 15000 });
    const st1 = await ev(() => document.querySelector('#apmstore').innerText);
    ok(/FL Studio versions/.test(st1) && /used \(0%\)/.test(st1) && /left of 20 GB/.test(st1) && /Space for versions/.test(st1) && /When full: remove oldest automatic versions/.test(st1), 'Settings row with bar and settings', st1);
    ok(await ev(() => document.querySelector('#apmstore [data-act="apm-cap"][data-k="20"]').classList.contains('on')), '20 GB picked by default');
    await ev(() => { const d = document.querySelector('#apmstore .apm-plist'); d.open = true; UI.apmOpen = true; });
    ok(/Song/.test(await ev(() => document.querySelector('#apmstore .apm-pl').innerText)) && /7 versions/.test(await ev(() => document.querySelector("#apmstore .apm-pl").innerText)), 'per-project list', await ev(() => document.querySelector('#apmstore .apm-pl').innerText));
    await click('#apmstore [data-act="apm-cap"][data-k="5"]'); await sleep(600);
    u = await usage(); ok(u.cap === 5 * 1024 ** 3 && await ev(() => S.prefs.apmCap) === 5, 'cap 5 GB reaches the app', u.cap);
    await click('#apmstore [data-act="pref-tog"][data-k="apmPrune"]'); await sleep(600); ok((await usage()).prune === true, 'auto-remove setting reaches the app');
    await click('#apmstore [data-act="pref-tog"][data-k="apmPrune"]'); await sleep(600); ok((await usage()).prune === false, 'and off again');
    // free plan: auto-remove is a paid tool (same check as the Content Drawer's, drwPaid); Free up space stays
    await click('#apmstore [data-act="pref-tog"][data-k="apmPrune"]'); await sleep(600); ok((await usage()).prune === true, 'auto-remove on (paid / plans not enforced)');
    await ev(() => { window.__plan0 = S.plan; S.plan = { uid: (UI.acct && UI.acct.uid) || 'u-test', tier: 'free', sync: false, at: Date.now() }; apmConfig(); storagePaint(); }); await sleep(700);
    const fr = await ev(() => ({ sw: !!document.querySelector('#apmstore [data-act="pref-tog"][data-k="apmPrune"]'), lock: !!document.querySelector('#apmstore [data-apm-lock]'), free: !!document.querySelector('#apmstore [data-act="apm-sfree"]') }));
    ok(!fr.sw && fr.lock && fr.free, 'free plan: auto-remove is locked (Artist plan and higher), Free up space still there', fr);
    ok((await usage()).prune === false, 'free plan: the app does not auto-remove even though the switch was on');
    await ev(() => act('pref-tog', { dataset: { k: 'apmPrune' }, setAttribute() { } })); await sleep(400);
    ok((await usage()).prune === false && await ev(() => S.prefs.apmPrune) === true, 'free plan: the toggle is refused and the saved choice is kept');
    await ev(() => { S.plan = window.__plan0; apmConfig(); storagePaint(); }); await sleep(600);
    ok((await usage()).prune === true, 'back on a paid plan, the saved choice applies again');
    await click('#apmstore [data-act="pref-tog"][data-k="apmPrune"]'); await sleep(600);
    await click('#apmstore [data-act="apm-cap"][data-k="20"]'); await sleep(400);
    await click('#apmstore [data-act="apm-rescan"]'); await sleep(1500); u = await usage(); ok(u.total === objBytes(), 'Recount matches the disk');
    await shots4('settings', async () => { await ev(() => { renderMain(); }); await sleep(300); await ev(() => { const d = document.querySelector('#apmstore .apm-plist'); if (d) d.open = true; document.querySelector('#apmstore').scrollIntoView({ block: 'center' }); }); });
    ok(!fs.existsSync(path.join(os.homedir(), 'Documents', 'Compass', 'APM', 'projects', ids.v)), 'never wrote to the real Documents folder');
    ok(errs.length === 0, 'no page errors', errs);
  } catch (e) { fails++; console.log('  FAIL exception', e.message); }
  await app.close().catch(() => { }); fs.rmSync(tmp, { recursive: true, force: true }); if (madeCfg) fs.rmSync(process.env.COMPASS_CFG, { recursive: true, force: true }); /* disk is tight */
  console.log(fails ? fails + ' failed' : 'all passed'); process.exit(fails ? 1 : 0);
})();
