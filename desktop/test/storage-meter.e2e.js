// Storage meters (bh-meters), end to end in the real Electron app: one meter component (mtrHTML) fed by a stand-in GET /v1/cloud at 10%, 85%, 95% and 100%.
// Covers: the levels and their colours, the account pop-up, Settings › Storage (the full view, with this computer's data folder), the cloud manager,
// the upload dialog (space left, a too-big choice is refused before anything starts), Upload songs warned before it starts, one notice when full
// (not repeated, again only after there was room), and the cache (at most one GET /v1/cloud a minute; forced after uploads and removals).
// Run (Linux):  cd desktop && node make-page.js && cd .. && TMPDIR=/tmp/gbt xvfb-run -a node desktop/test/storage-meter.e2e.js
// Env: ELECTRON, PLAYWRIGHT, SHOTS (optional: a folder for the Crystal/Classic light/dark screenshots).
const path = require('path'), fs = require('fs'), os = require('os');
const { _electron } = require(process.env.PLAYWRIGHT || 'playwright');
const D = path.join(__dirname, '..'), sleep = ms => new Promise(r => setTimeout(r, ms)), SHOTS = process.env.SHOTS || '';
const EXE = process.env.ELECTRON || path.join(D, 'node_modules/electron/dist/electron');
let fails = 0, passes = 0; const ok = (cond, what, info) => { if (cond) { passes++; console.log('  ok  ' + what); } else { fails++; console.log('  FAIL ' + what + (info !== undefined ? '  ' + JSON.stringify(info).slice(0, 500) : '')); } };
const GB = 1024 ** 3;

(async () => {
  const cfg = fs.mkdtempSync(path.join(os.tmpdir(), 'mtr-'));
  const app = await _electron.launch({ executablePath: EXE, args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--force-device-scale-factor=1', D], cwd: D, env: { ...process.env, XDG_CONFIG_HOME: cfg } });
  const w = await app.firstWindow(), errs = []; w.on('pageerror', e => errs.push(String(e.stack || e.message).slice(0, 400)));
  await w.setViewportSize({ width: 1280, height: 800 }).catch(() => { }); await sleep(5000);
  const ev = (f, a) => w.evaluate(f, a);
  try {
    await ev(() => { try { obClose('skip'); } catch (e) { } S.prefs.skin = 'crystal'; S.prefs.theme = 'dark'; applyPrefs();
      window.__t = []; const t0 = window.toast; window.toast = m => { window.__t.push(String(m)); return t0(m); };
      window.__pct = .1; window.__gets = 0; window.__puts = [];
      UI.acct = { signedIn: true, uid: 'tester1', name: 'Test Person', email: 'test@example.com' }; S.cloud = { on: false, scope: 'pick' }; MTR.info = null; MTR.at = 0; S.mtrFull = 0;
      const info = () => ({ tier: 'free', drawerSync: true, pro: false, enforced: false, bytes: Math.round(window.__pct * 5 * 1024 ** 3), limit: 5 * 1024 ** 3, plan: 'trial', trialEnds: null, planUntil: null, canUpload: true, libraryAt: null });
      UI.cloudTest = { json: async (m, p, b) => { if (p === '/v1/cloud' && m === 'GET') { window.__gets++; return { ok: true, data: info() }; }
          if (p === '/v1/cloud/files') return { ok: true, data: { files: [], ...info() } }; if (p === '/v1/cloud/have') return { ok: true, data: { have: [] } };
          if (p === '/v1/cloud/library' && m === 'GET') return { ok: true, data: { empty: true } }; if (p === '/v1/cloud/remove') return { ok: true, data: { freed: 0, ...info() } };
          await new Promise(r => setTimeout(r, 1500)); /* anything else (the Connect hub's long polls): slow, like the real server, so no poller spins */ return { ok: true, data: { ops: [], edits: [], requests: [], have: [], on: null } }; },
        get: async () => null, put: async k => { window.__puts.push(k); return { ok: true }; }, big: async k => { window.__puts.push(k); return { ok: true }; } };
      window.strmQueue = () => { }; window.strmBackfill = () => { }; window.cloud3D = async () => { };
      const c = newProject('Big Record'); c.tracks = []; for (let i = 0; i < 3; i++) { const t = { id: 'mt' + i, title: 'Song ' + i, size: 1.2 * 1024 ** 3, added: Date.now() }; S.tracks.push(t); c.tracks.push(t.id); } S.cols.push(c);
      const s = newProject('Small Demo'); s.tracks = []; const t = { id: 'ms0', title: 'Demo', size: 40 * 1024 ** 2, added: Date.now() }; S.tracks.push(t); s.tracks.push(t.id); S.cols.push(s); window.__big = c.id; window.__small = s.id; save(); });
    const at = async p => { await ev(async p => { window.__pct = p; await mtrRefresh(true); }, p); await sleep(150); };

    /* the component */
    await at(.1);
    let m = await ev(() => { const d = document.createElement('div'); d.innerHTML = mtrHTML('sm'); document.body.appendChild(d); const r = { cls: d.firstElementChild.className, txt: d.textContent.replace(/\s+/g, ' '), bar: getComputedStyle(d.querySelector('.mtr-bar i')).backgroundColor, now: d.querySelector('[role=progressbar]').getAttribute('aria-valuenow') }; d.remove(); return r; });
    ok(/mtr-ok/.test(m.cls) && /0\.5 GB of 5 GB used/.test(m.txt) && /Free plan/.test(m.txt) && /4\.5 GB left/.test(m.txt) && /10%/.test(m.txt) && m.now === '10', '10%: "0.5 GB of 5 GB used", Free plan, 4.5 GB left, the accent colour', m);
    const lvl = async p => { await at(p); return ev(() => { const d = document.createElement('div'); d.innerHTML = mtrHTML('lg'); document.body.appendChild(d); const r = { cls: d.firstElementChild.className, txt: d.textContent.replace(/\s+/g, ' '), bar: getComputedStyle(d.querySelector('.mtr-bar i')).backgroundColor, free: !!d.querySelector('[data-act="cm-open"]') }; d.remove(); return r; }); };
    const ok10 = m.bar; m = await lvl(.85); ok(/mtr-l80/.test(m.cls) && m.bar === 'rgb(230, 162, 60)' && m.bar !== ok10 && /85%/.test(m.txt) && !m.free, '85%: amber, no Free up space button yet', m);
    m = await lvl(.95); ok(/mtr-l90/.test(m.cls) && m.bar === 'rgb(240, 112, 58)' && /Almost full/.test(m.txt) && m.free, '95%: red-orange, Almost full, Free up space', m);
    const t0 = (await ev(() => window.__t.length));
    m = await lvl(1); ok(/mtr-full/.test(m.cls) && m.bar === 'rgb(229, 72, 77)' && /Full\. Free up space or choose a larger plan\./.test(m.txt) && /5 GB of 5 GB used/.test(m.txt) && m.free, '100%: red, "Full. Free up space or choose a larger plan."', m);
    let T = await ev(() => window.__t.slice()); ok(T.slice(t0).filter(x => /cloud storage is full/.test(x)).length === 1, 'full: one notice', T.slice(t0));
    await at(1); await at(1); T = await ev(() => window.__t.slice()); ok(T.slice(t0).filter(x => /cloud storage is full/.test(x)).length === 1, 'full again on the next answers: no second notice');
    await at(.5); await at(1); T = await ev(() => window.__t.slice()); ok(T.slice(t0).filter(x => /cloud storage is full/.test(x)).length === 2, 'after there was room, filling up again gives one new notice');
    ok(await ev(() => cloudIsFull()), 'cloudIsFull reads the meter');

    /* the cache: at most one GET a minute, unless forced */
    let g = await ev(async () => { const a = window.__gets; await mtrRefresh(false); await mtrRefresh(false); window.dispatchEvent(new Event('focus')); await new Promise(r => setTimeout(r, 50)); return window.__gets - a; });
    ok(g === 0, 'fresh info: no new GET /v1/cloud for renders, the pop-up or focus', g);
    g = await ev(async () => { const a = window.__gets; MTR.at = Date.now() - 61e3; window.dispatchEvent(new Event('focus')); await new Promise(r => setTimeout(r, 80)); window.dispatchEvent(new Event("focus")); await new Promise(r => setTimeout(r, 80)); return window.__gets - a; });
    ok(g === 1, 'a minute later, focus asks once', g);
    g = await ev(async () => { const a = window.__gets; await mtrRefresh(true); return window.__gets - a; }); ok(g === 1, 'forced (after an upload or removal): asks at once', g);
    ok(await ev(() => !('files' in (S.cloud.info || {})) && S.cloud.info.limit === 5 * 1024 ** 3), 'S.cloud.info keeps only the meter fields (no file lists in the saved state)');

    /* the account pop-up and Settings › Storage */
    await at(.1); await ev(() => { S.view = 'settings'; refresh(); }); await sleep(900); await ev(() => acctPop()); await sleep(400);
    m = await ev(() => { const p = document.querySelector('#acctpop .ap-mtr'); return p && p.textContent.replace(/\s+/g, ' '); }); ok(/Cloud storage/.test(m || '') && /0\.5 GB of 5 GB used/.test(m || ''), 'the account pop-up shows the meter', m);
    await ev(() => storageCheck(true)); await sleep(1200);
    m = await ev(() => { const c = document.querySelector('#storecard'); return c && { lg: !!c.querySelector('.mtr-lg'), txt: c.textContent.replace(/\s+/g, ' '), local: (c.querySelector('.mtr-local') || {}).textContent || '' }; });
    ok(m && m.lg && /0\.5 GB of 5 GB used/.test(m.txt), 'Settings › Storage: the full meter', m && m.txt.slice(0, 300));
    ok(m && /Data folder/.test(m.local), "Settings › Storage: this computer's data folder", m && m.local);
    await at(.85); ok(await ev(() => /4\.3 GB of 5 GB used/.test(document.querySelector('#acctpop .ap-mtr').textContent) && !!document.querySelector('#storecard .mtr-l80')), 'new info repaints every meter on screen (pop-up and Settings)');
    await ev(() => { const p = document.querySelector('#acctpop'); if (p) p.remove(); });

    /* before uploads */
    await at(.7); await ev(() => openModal('cloudask')); await sleep(500);
    m = await ev(() => document.querySelector('#modal .ca-mtr') && document.querySelector('#modal .ca-mtr').textContent.replace(/\s+/g, ' ')); ok(/3\.5 GB of 5 GB used/.test(m || '') && /1\.5 GB left/.test(m || ''), 'the upload dialog shows the meter and the space left', m);
    await ev(id => { document.querySelectorAll('#ca-list [data-caid]').forEach(i => { i.checked = i.dataset.caid === id; }); caCount(); }, await ev(() => window.__big)); await sleep(100);
    m = await ev(() => ({ n: document.querySelector('#ca-n').textContent, err: document.querySelector('#ca-err').textContent }));
    ok(/about 3\.6 GB/.test(m.n) && /1\.5 GB left/.test(m.n) && /more than the 1\.5 GB left/.test(m.err), 'choosing too much: the size, the space left and a warning', m);
    await ev(() => act('cloud-on', { dataset: {} })); await sleep(300);
    ok(await ev(() => !(S.cloud && S.cloud.on) && !!document.querySelector('#modal #ca-list')), 'too big: Turn on does nothing, the dialog stays open');
    await ev(id => { document.querySelectorAll('#ca-list [data-caid]').forEach(i => { i.checked = i.dataset.caid === id; }); caCount(); }, await ev(() => window.__small)); await sleep(100);
    m = await ev(() => ({ n: document.querySelector('#ca-n').textContent, err: document.querySelector('#ca-err').textContent })); ok(/about 40 MB/.test(m.n) && !m.err, 'a choice that fits: no warning', m);
    await ev(() => closeModal()); await sleep(300);
    await ev(id => act('cm-up', { dataset: { id } }), await ev(() => window.__big)); await sleep(700);
    m = await ev(() => ({ t: (document.querySelector('#modal h2') || {}).textContent, p: (document.querySelector('#modal p') || {}).textContent, big: S.cols.find(c => c.id === window.__big).cloud }));
    ok(m.t === 'Not enough cloud space' && /needs about 3\.6 GB, but your cloud has 1\.5 GB left/.test(m.p) && !m.big, 'Upload songs that do not fit: warned before it starts, nothing marked for upload', m);
    await ev(() => closeModal()); await sleep(300);

    /* screenshots: Settings › Storage with the account pop-up over it, in Crystal and Classic, light and dark (one level each) */
    if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true });
      for (const [skin, tone, p] of [['crystal', 'dark', .85], ['crystal', 'light', 1], ['classic', 'dark', .1], ['classic', 'light', .95]]) {
        await ev(([k, t]) => { S.prefs.skin = k; S.prefs.theme = t; applyPrefs(); S.view = 'settings'; refresh(); }, [skin, tone]); await at(p); await sleep(700);
        await ev(() => { const c = document.querySelector('#storecard'); if (c) c.scrollIntoView({ block: 'start' }); acctPop(); }); await sleep(700);
        await ev(p => { const t = document.querySelector('#toast'); if (t && p < 1) t.classList.remove('show'); }, p); await w.screenshot({ path: path.join(SHOTS, `meters-desktop-${skin}-${tone}.png`) }); await ev(() => { const x = document.querySelector('#acctpop'); if (x) x.remove(); }); } }
    ok(!errs.length, 'no page errors', errs);
  } catch (e) { fails++; console.log('  FAIL threw ' + (e.stack || e)); }
  const pid = app.process().pid; await app.close().catch(() => { try { process.kill(pid, 'SIGKILL'); } catch (e) { } });
  try { fs.rmSync(cfg, { recursive: true, force: true }); } catch (e) { }
  console.log(`${passes} passed, ${fails} failed`); process.exit(fails ? 1 : 0);
})();
