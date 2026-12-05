// Launcher › FL Studio care (Dec 5 items 48–51): New Project as a zipped package (New Project 01…, Ver. 0.1), rename that keeps the old state
// (cloud version first, old local copy deleted only after the cloud confirms; offline / signed out / failed upload keep both; blocked while FL has it
// open), FL Studio version prompt (Open in Project's Version / Bring Forward, Launcher Settings, official download link), crash recovery
// (backup folder guide, checkpoint on launch, watching backups and FL Studio's exit, Crash Backup Detected with Recover / Promote).
// Real Electron, temp HOME with fake FL Studio folders and fake .flp files. FL Studio itself is stood in for by COMPASS_TEST_FL_STATE (a JSON file:
// running, window titles, installed versions; launches are written into it).
// Run (Linux):  xvfb-run -a node desktop/test/fl-care.e2e.js     Build first: cd desktop && node make-page.js
const path = require('path'), fs = require('fs'), os = require('os');
const { _electron } = require(process.env.PLAYWRIGHT || 'playwright');
const { zipRead, zipWrite } = require('../flproj-main');
const D = path.join(__dirname, '..'), sleep = ms => new Promise(r => setTimeout(r, ms));
const EXE = process.env.ELECTRON || path.join(D, 'node_modules/electron/dist/electron');
let fails = 0; const ok = (c, what, info) => { if (c) console.log('  ok  ' + what); else { fails++; console.log('  FAIL ' + what + (info !== undefined ? '  ' + JSON.stringify(info).slice(0, 500) : '')); } };
// an .flp with FL_Version (event 199) and a text event holding a marker, so copies can be told apart
function mkFlp(file, ver, mark) {
  const ev = (id, str) => { const b = Buffer.from(str + '\0', 'latin1'); return Buffer.concat([Buffer.from([id, b.length]), b]); };
  const data = Buffer.concat([Buffer.from([0x43, 0x01, 0x00]), ev(199, ver), ev(194, mark || 'x')]);
  const hd = Buffer.alloc(14); hd.write('FLhd', 0); hd.writeUInt32LE(6, 4); hd.writeInt16LE(0, 8); hd.writeInt16LE(1, 10); hd.writeInt16LE(96, 12);
  const dt = Buffer.alloc(8); dt.write('FLdt', 0); dt.writeUInt32LE(data.length, 4); fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, Buffer.concat([hd, dt, data])); return file;
}
const has = (file, mark) => fs.readFileSync(file).includes(Buffer.from(mark, 'latin1'));
(async () => {
  if (!process.env.COMPASS_CFG) process.env.COMPASS_CFG = await require('./make-fixture').fresh();
  const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'flcare-')), STF = path.join(HOME, 'fl-state.json'), errs = [];
  const F20 = path.join(HOME, 'Programs', 'FL Studio 20', 'FL64.exe'), F24 = path.join(HOME, 'Programs', 'FL Studio 2024', 'FL64.exe');
  const st = o => { const cur = (() => { try { return JSON.parse(fs.readFileSync(STF, 'utf8')); } catch (e) { return {}; } })(); if (o) fs.writeFileSync(STF, JSON.stringify({ ...cur, ...o })); return o ? null : cur; };
  st({ running: false, titles: [], installs: [{ label: 'FL Studio 20', path: F20 }, { label: 'FL Studio 2024', path: F24 }], launched: [] });
  const app = await _electron.launch({ executablePath: EXE, args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', D], cwd: D, env: { ...process.env, HOME, XDG_CONFIG_HOME: process.env.COMPASS_CFG, COMPASS_TEST_FL_STATE: STF } });
  try {
    const docs = await app.evaluate(({ app }) => app.getPath('documents')), PR = path.join(docs, 'Image-Line', 'FL Studio', 'Projects'), CMP = path.join(docs, 'Compass');
    fs.mkdirSync(path.join(PR, 'Templates'), { recursive: true });
    const DEF = mkFlp(path.join(PR, 'Templates', 'My Default.flp'), '21.2.3.4004', 'DEFAULT-BODY');
    const LOOP = path.join(PR, 'Loop Pack.zip'); fs.writeFileSync(LOOP, zipWrite(null, [{ name: 'Loop Pack.flp', data: fs.readFileSync(DEF) }, { name: 'Samples/kick.wav', data: Buffer.from('KICK') }]));
    const w = await app.firstWindow(); w.on('pageerror', e => errs.push(String(e.message).slice(0, 300))); await w.setViewportSize({ width: 1500, height: 950 }).catch(() => { }); await sleep(5000);
    const ev = (f, a) => w.evaluate(f, a), act = (a, k) => ev(([a, k]) => act(a, { dataset: { k } }), [a, k]);
    await ev(() => { try { obClose('skip'); } catch (e) { } window.__t = []; const o = toast; toast = m => { __t.push(String(m)); return o(m); }; S.view = 'launcher'; UI.flScreen = true; UI.flRecent = null; renderMain(); }); await sleep(1200);
    const toasts = () => ev(() => __t.splice(0)), modal = () => ev(() => UI.modal && UI.modal.kind), launched = () => st().launched || [];
    const waitFor = async (f, ms = 8000) => { for (let t = 0; t < ms; t += 250) { if (await f()) return true; await sleep(250); } return false; };

    console.log('48. New Project: the default cloned into a zipped package, New Project XX, Ver. 0.1');
    ok(await ev(() => !!document.querySelector('.fl-head [data-act="fl-newpkg"]') && !!document.querySelector('.fl-head [data-act="flset"]')), 'New Project and Settings are in the FL Studio header');
    await ev(p => { S.flNewDef = { path: p }; save(); }, DEF); await act('fl-newpkg'); await sleep(1500);
    const N1 = path.join(PR, 'New Project 01.zip'); ok(fs.existsSync(N1), 'New Project 01.zip is made in Projects');
    const e1 = fs.existsSync(N1) ? zipRead(N1) : []; ok(e1.length === 1 && e1[0].name === 'New Project 01.flp' && e1[0].data.includes(Buffer.from('DEFAULT-BODY')), 'with the default inside, renamed New Project 01.flp', e1.map(x => x.name));
    ok(await ev(p => { const r = flPVOf(p); return !!r && r.v === 1; }, N1), 'it starts at Ver. 0.1');
    ok(launched().some(x => x.file === N1), 'and it opens in FL Studio', launched());
    ok(fs.existsSync(path.join(CMP, 'FL Studio Checkpoints', 'New Project 01')) && fs.readdirSync(path.join(CMP, 'FL Studio Checkpoints', 'New Project 01')).length === 1, 'a checkpoint was kept when it opened');
    await sleep(800); ok(await ev(() => flTab() === 'zip' && [...document.querySelectorAll('#fl-all-list .flr .flr-n')].some(e => /New Project 01/.test(e.textContent) && /Ver\. 0\.1/.test(e.textContent))), 'the Zipped loops tab shows it with Ver. 0.1');
    await act('fl-newpkg'); await sleep(1200); ok(fs.existsSync(path.join(PR, 'New Project 02.zip')), 'the next one is New Project 02');
    await ev(p => { S.flNewDef = { path: p }; save(); }, LOOP); await act('fl-newpkg'); await sleep(1200);
    const e3 = zipRead(path.join(PR, 'New Project 03.zip')); ok(e3.some(x => x.name === 'New Project 03.flp') && e3.some(x => x.name === 'Samples/kick.wav' && String(x.data) === 'KICK'), 'from a zipped loop package: the .flp renamed and the samples kept', e3.map(x => x.name));
    ok(fs.existsSync(LOOP) && has(DEF, 'DEFAULT-BODY'), 'the default itself is untouched');
    await toasts();

    console.log('49. Rename keeps the old state');
    const BA = mkFlp(path.join(PR, 'Beat A', 'Beat A.flp'), '21.2.3.4004', 'BEAT-A');
    await ev(f => { flRename(f); }, BA); await sleep(500); await ev(() => closeModal('Beat A2')); await sleep(1500);
    ok(fs.existsSync(path.join(PR, 'Beat A2', 'Beat A2.flp')) && fs.existsSync(BA), 'signed out: renamed copy made and the old one kept');
    ok((await toasts()).some(t => /not signed in/.test(t) && /Nothing was deleted/.test(t)), 'and it says why both stay');
    // a stand-in Compass cloud
    await ev(() => { window.__up = []; window.__fail = ''; window.__deny = false; UI.acct = { ...(UI.acct || {}), signedIn: true };
      UI.cloudTest = { put: async (k, d) => { if (__fail) return { ok: false, error: __fail }; __up.push({ k, n: d.length, d: Array.from(d.slice(0, 4)), all: d }); return { ok: true, data: {} }; },
        json: async (m, p, b) => p === '/v1/cloud/have' ? { ok: true, data: { have: __deny ? [] : __up.map(x => x.k).filter(k => JSON.parse(b).keys.includes(k)) } } : { ok: false, error: 'test' },
        get: async k => { const u = __up.find(x => x.k === k); return u ? { ok: true, data: u.all, type: 'application/zip' } : { ok: false }; } }; });
    const BB = mkFlp(path.join(PR, 'Beat B', 'Beat B.flp'), '21.2.3.4004', 'BEAT-B'); fs.writeFileSync(path.join(PR, 'Beat B', 'vocal.wav'), 'VOX');
    await ev(f => { flRename(f); }, BB); await sleep(500); await ev(() => closeModal('Beat B2')); await sleep(2500);
    const up = await ev(() => __up.map(x => ({ k: x.k, n: x.n, d: x.d })));
    ok(up.length === 1 && /^flver-[a-z0-9]+-Beat_B\.zip$/.test(up[0].k) && up[0].d[0] === 0x50 && up[0].d[1] === 0x4b, 'signed in: the old state is uploaded as a zip', up);
    const upz = await ev(() => Array.from(__up[0].all)); const tmpz = path.join(HOME, 'up.zip'); fs.writeFileSync(tmpz, Buffer.from(upz));
    ok(zipRead(tmpz).map(x => x.name).sort().join() === 'Beat B/Beat B.flp,Beat B/vocal.wav', 'with the whole old folder in it', zipRead(tmpz).map(x => x.name));
    ok(!fs.existsSync(path.join(PR, 'Beat B')) && has(path.join(PR, 'Beat B2', 'Beat B2.flp'), 'BEAT-B') && fs.existsSync(path.join(PR, 'Beat B2', 'vocal.wav')), 'after the cloud confirmed it, the old local copy is gone and the new one has everything');
    ok(await ev(p => { const r = flPVOf(p); return !!r && r.v === 2 && r.hist.some(h => h.key && h.v === 1); }, path.join(PR, 'Beat B2', 'Beat B2.flp')), 'the cloud copy is Ver. 0.1 and the project moves to Ver. 0.2');
    ok((await toasts()).some(t => /saved in your Compass cloud as Ver\. 0\.1, and the old copy was removed/.test(t)), 'and it says so');
    await act('fl-vers', path.join(PR, 'Beat B2', 'Beat B2.flp')); await sleep(400);
    ok(await modal() === 'flvers' && await ev(() => /Ver\. 0\.2/.test(document.querySelector('#modal').textContent) && !!document.querySelector('#modal [data-act="fl-vdl"]')), 'Versions… lists them, with Download for the cloud copy');
    await ev(() => closeModal());
    const BC = mkFlp(path.join(PR, 'Beat C.flp'), '21.2.3.4004', 'BEAT-C'); await ev(() => { __fail = 'boom'; });
    await ev(f => { flRename(f); }, BC); await sleep(500); await ev(() => closeModal('Beat C2')); await sleep(1500);
    ok(fs.existsSync(BC) && fs.existsSync(path.join(PR, 'Beat C2.flp')), 'a failed upload keeps both'); ok((await toasts()).some(t => /didn't finish \(boom\)/.test(t)), 'and says the upload failed');
    const BD = mkFlp(path.join(PR, 'Beat D.flp'), '21.2.3.4004', 'BEAT-D'); await ev(() => { __fail = ''; __deny = true; });
    await ev(f => { flRename(f); }, BD); await sleep(500); await ev(() => closeModal('Beat D2')); await sleep(1500);
    ok(fs.existsSync(BD) && fs.existsSync(path.join(PR, 'Beat D2.flp')), 'an upload the cloud does not confirm keeps both'); ok((await toasts()).some(t => /didn't confirm/.test(t)), 'and says so');
    await ev(() => { __deny = false; });
    const BE = mkFlp(path.join(PR, 'Beat E.flp'), '21.2.3.4004', 'BEAT-E'); st({ running: true, titles: ['Beat E.flp - FL Studio 2024'] });
    await ev(f => { flRename(f); }, BE); await sleep(500); await ev(() => closeModal('Beat E2')); await sleep(1000);
    ok(fs.existsSync(BE) && !fs.existsSync(path.join(PR, 'Beat E2.flp')), 'while FL Studio has it open, nothing is copied or renamed');
    ok(await modal() === 'confirm' && await ev(() => /open in FL Studio/.test(document.querySelector('#modal').textContent)), 'and it asks to close it in FL Studio first'); await ev(() => closeModal(false));
    st({ running: false, titles: [] }); await ev(f => { flRename(f); }, BE); await sleep(500); await ev(() => closeModal('Beat E2')); await sleep(1500);
    ok(!fs.existsSync(BE) && has(path.join(PR, 'Beat E2.flp'), 'BEAT-E'), 'once it is closed, a single .flp renames the same way (uploaded, then the old one removed)');
    await ev(() => { UI.acct = { ...(UI.acct || {}), signedIn: false }; UI.cloudTest = null; }); await toasts();

    console.log('50. FL Studio version: Open in Project\'s Version / Bring Forward');
    const OLD = mkFlp(path.join(PR, 'Old Twenty.flp'), '20.9.2.2963', 'OLD-20'), SAME = mkFlp(path.join(PR, 'Same.flp'), '24.1.1.4234', 'SAME'), ANCIENT = mkFlp(path.join(PR, 'Ancient.flp'), '12.5.1.5', 'ANC');
    ok(await ev(f => tpDesktop.flCare.ver(f).then(v => v.ver + '|' + v.major), OLD) === '20.9.2.2963|20', "the project's version is read from the .flp");
    st({ launched: [] }); await ev(f => flOpen(f), OLD); await sleep(600);
    ok(await modal() === 'flver' && await ev(() => /FL Studio 20/.test(document.querySelector('#modal').textContent) && /FL Studio 2024/.test(document.querySelector('#modal').textContent)), 'saved in 20, preferred is the newest installed (2024): it asks');
    ok(await ev(() => { const b = document.querySelector('#modal [data-act="flver-go"][data-k="project"]'); return !!b && !b.disabled && /Open in Project's Version/.test(b.textContent) && /Bring Forward/.test(document.querySelector('#modal [data-k="forward"]').textContent); }), "Open in Project's Version and Bring Forward are offered");
    await ev(() => act('flver-go', { dataset: { k: 'project' } })); await sleep(800);
    let L = launched(); ok(L.length === 1 && L[0].file === OLD && L[0].exe === F20 && L[0].exact, "Open in Project's Version uses FL Studio 20", L);
    await ev(f => flOpen(f), OLD); await sleep(500); await ev(() => act('flver-go', { dataset: { k: 'forward' } })); await sleep(800);
    L = launched(); ok(L.length === 2 && L[1].exe === F24 && L[1].exact, 'Bring Forward uses FL Studio 2024', L);
    await ev(f => flOpen(f), OLD); await sleep(500); await ev(() => { $('#flver-rem').checked = true; act('flver-go', { dataset: { k: 'forward' } }); }); await sleep(800);
    ok(await ev(() => S.flVerMode === 'forward'), 'Remember my choice is saved');
    await ev(f => flOpen(f), OLD); await sleep(800); L = launched(); ok(await modal() !== 'flver' && L.length === 4 && L[3].exe === F24, 'and from then on it does not ask', L);
    await ev(() => { S.flVerMode = 'ask'; save(); }); await ev(f => flOpen(f), SAME); await sleep(800); L = launched();
    ok(await modal() !== 'flver' && L.length === 5 && L[4].file === SAME && !L[4].exact, 'the same version as preferred opens straight away', L);
    await ev(f => flOpen(f), ANCIENT); await sleep(600);
    ok(await modal() === 'flver' && await ev(() => document.querySelector('#modal [data-k="project"]').disabled && /isn't installed/.test(document.querySelector('#modal').textContent)), "a version that isn't installed: Open in Project's Version is off and says why");
    ok(await ev(() => { const a = document.querySelector('#modal .fl-dl a'); return !!a && a.href === 'https://www.image-line.com/fl-studio-download/' && a.target === '_blank' && /official FL Studio download page/.test(document.querySelector('#modal .fl-dl').textContent) && /isn't made by Image-Line/.test(document.querySelector('#modal .fl-dl').textContent); }), 'the official FL Studio download button is there, with the disclosure');
    await ev(() => closeModal());
    await ev(([a, b]) => { UI.dawScan = { ...(UI.dawScan && UI.dawScan !== 'busy' ? UI.dawScan : {}), versions: { fl: [{ label: 'FL Studio 20', path: a }, { label: 'FL Studio 2024', path: b }] } }; }, [F20, F24]);
    await act('flset'); await sleep(500);
    ok(await modal() === 'flset' && await ev(() => /Launcher Settings/.test(document.querySelector('#modal h2').textContent) && [...document.querySelectorAll('#fs-pref option')].map(o => o.textContent).join('|') === 'FL Studio 2024 (newest installed)|FL Studio 20' && !!document.querySelector('#modal [data-act="flset-mode"][data-k="ask"]') && !!document.querySelector('#modal [data-act="flset-crash"]') && !!document.querySelector('#modal .fl-dl a')), 'Launcher Settings: preferred version, the ask/project/forward choice, crash recovery and the download button');
    await ev(() => { const s = $('#fs-pref'); s.value = '20'; s.dispatchEvent(new Event('change', { bubbles: true })); }); await sleep(200); ok(await ev(() => S.flPrefVer === 20), 'the preferred version can be changed');
    await ev(() => act('flset-mode', { dataset: { k: 'project' } })); await sleep(200); ok(await ev(() => S.flVerMode === 'project'), 'and the choice');
    await ev(() => { S.flPrefVer = 0; S.flVerMode = 'ask'; save(); closeModal(); }); await toasts();

    console.log('51. Crash recovery');
    await act('flguide'); await sleep(800); const BAKD = path.join(CMP, 'FL Studio Backups');
    ok(await modal() === 'flguide' && fs.existsSync(BAKD) && await ev(d => $('#flg-dir').textContent === d && /Options › File settings/.test(document.querySelector('#modal').textContent), BAKD), "the guide makes Compass's backup folder and shows the steps");
    await ev(() => act('flguide-use', { dataset: {} })); await sleep(300); ok(await ev(d => S.flBackupDir === d, BAKD), 'Use this folder points the Launcher at it'); await ev(() => closeModal());
    const CR = mkFlp(path.join(PR, 'Crash Me', 'Crash Me.flp'), '24.1.1.4234', 'SAVED-1'); const past = Date.now() / 1000 - 3600; fs.utimesSync(CR, past, past);
    const runCrash = async (mark) => { await ev(f => flOpen(f), CR); await sleep(800); st({ running: true, titles: ['Crash Me - FL Studio 2024'] }); await ev(() => tpDesktop.flCare.tick()); await sleep(300);
      const bk = mkFlp(path.join(BAKD, 'Crash Me (autosave).flp'), '24.1.1.4234', mark); const fut = Date.now() / 1000 + 30; fs.utimesSync(bk, fut, fut);
      st({ running: false, titles: [] }); await ev(() => tpDesktop.flCare.tick()); return waitFor(async () => await modal() === 'flcrash'); };
    const ck0 = () => { try { return fs.readdirSync(path.join(CMP, 'FL Studio Checkpoints', 'Crash Me')); } catch (e) { return []; } };
    ok(await runCrash('BACKUP-1'), 'FL Studio gone and a backup newer than the last save: Crash Backup Detected');
    ok(ck0().some(f => /\(checkpoint /.test(f)), 'a checkpoint was taken when the Launcher opened it', ck0());
    ok(await ev(() => /Crash Backup Detected/.test(document.querySelector('#modal h2').textContent) && !!document.querySelector('#modal [data-k="recover"]') && !!document.querySelector('#modal [data-k="promote"]')), 'with Recover and Promote');
    st({ launched: [] }); await ev(() => act('flcrash-go', { dataset: { k: 'recover' } })); await sleep(1200);
    const rec = fs.readdirSync(path.join(PR, 'Crash Me')).find(f => /\(recovered /.test(f));
    ok(rec && has(path.join(PR, 'Crash Me', rec), 'BACKUP-1') && has(CR, 'SAVED-1'), 'Recover: the backup is a new project next to yours, yours untouched', fs.readdirSync(path.join(PR, 'Crash Me')));
    ok(launched().some(x => x.file === path.join(PR, 'Crash Me', rec)), 'and it opens in FL Studio');
    fs.utimesSync(CR, past, past); ok(await runCrash('BACKUP-2'), 'a second crash');
    await ev(() => act('flcrash-go', { dataset: { k: 'promote' } })); await sleep(1000);
    ok(has(CR, 'BACKUP-2'), 'Promote: the backup becomes the project'); ok(ck0().some(f => /\(before promote /.test(f) && has(path.join(CMP, 'FL Studio Checkpoints', 'Crash Me', f), 'SAVED-1')), 'and the file before it is kept as a checkpoint', ck0());
    fs.utimesSync(CR, past, past); ok(await runCrash('BACKUP-3'), 'a third crash'); await ev(() => closeModal()); await sleep(300);
    ok(await ev(() => tpDesktop.flCare.crashes().then(L => L.length === 1)), 'Not now keeps the notice for the next start');
    await ev(() => tpDesktop.flCare.crashes().then(L => tpDesktop.flCare.crash(L[0].id, 'dismiss'))); ok(await ev(() => tpDesktop.flCare.crashes().then(L => !L.length)), 'Ignore this backup clears it');
    // a clean close: saved after the last backup
    await ev(f => flOpen(f), CR); await sleep(800); st({ running: true }); await ev(() => tpDesktop.flCare.tick());
    const bk4 = path.join(BAKD, 'Crash Me (autosave).flp'); const t4 = Date.now() / 1000 - 60; fs.utimesSync(bk4, t4, t4); mkFlp(CR, '24.1.1.4234', 'SAVED-2');
    st({ running: false }); await ev(() => tpDesktop.flCare.tick()); await sleep(1500);
    ok(await modal() !== 'flcrash' && await ev(() => tpDesktop.flCare.crashes().then(L => !L.length)), 'saved before closing: no notice');
    await ev(() => { S.flCrashOff = true; save(); }); const nck = ck0().length; await ev(f => flOpen(f), CR); await sleep(800); ok(ck0().length === nck, 'with crash recovery off, no checkpoint is taken');
    console.log(errs.length ? 'page errors: ' + JSON.stringify(errs) : 'no page errors'); ok(!errs.length, 'no page errors');
  } finally { await app.close(); fs.rmSync(HOME, { recursive: true, force: true }); }
  console.log(fails ? fails + ' FAILED' : 'all passed'); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
