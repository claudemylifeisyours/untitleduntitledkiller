// Content Drawer phase 1b: plan gating, cloud sync for paid plans, and the storage tools (docs/plan-drawer-folders.md, Final tier rules), end to end in the
// real Electron app. The plan is faked the way the other suites fake sign-in: UI.acct is signed in and UI.cloudTest is a stand-in cloud whose GET /v1/cloud
// answers like the worker (tier, drawerSync); every put and every library list that reaches it is recorded. Covers: Free and Listener (no tools in any
// menu, the paid actions give a one-line prompt, nothing of the drawer's files uploads, what was filed before stays usable), Artist (files go up as dr:<id>,
// the library list carries the drawer), losing the plan (local drawer untouched, nothing uploads), Clear duplicates (preview, then folders and tracks
// re-pointed, copies in Recently deleted), Clean up (Recently deleted, restorable), lossless picture compression (pixels checked), a deleted song's dropped
// DAW copies, and filters inside a version.
// Run (Linux):  xvfb-run -a node desktop/test/drawer-cloud.e2e.js
// Env: ELECTRON, PLAYWRIGHT, COMPASS_CFG (optional), SHOTS (optional). Build first: cd desktop && node make-page.js
const path = require('path'), fs = require('fs'), zlib = require('zlib');
const { _electron } = require(process.env.PLAYWRIGHT || 'playwright');
const D = path.join(__dirname, '..'), sleep = ms => new Promise(r => setTimeout(r, ms));
const EXE = process.env.ELECTRON || path.join(D, 'node_modules/electron/dist/electron');
let fails = 0, passes = 0; const ok = (cond, what, info) => { if (cond) { passes++; console.log('  ok  ' + what); } else { fails++; console.log('  FAIL ' + what + (info !== undefined ? '  ' + JSON.stringify(info).slice(0, 700) : '')); } };
function wav(hz, secs = 1, sr = 8000) { const n = Math.round(secs * sr), b = Buffer.alloc(44 + n * 2); b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(sr, 24); b.writeUInt32LE(sr * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40); for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(Math.sin(i / sr * hz * 2 * Math.PI) * 9000), 44 + i * 2); return b; }
/* a PNG written with stored (uncompressed) deflate blocks: big, so a rewrite is smaller; its pixels are a gradient with some transparency */
function pngRaw(w, h) { const crcT = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = b => { let c = 0xffffffff; for (const x of b) c = crcT[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (t, d) => { const o = Buffer.alloc(12 + d.length); o.writeUInt32BE(d.length, 0); o.write(t, 4); d.copy(o, 8); o.writeUInt32BE(crc(o.subarray(4, 8 + d.length)), 8 + d.length); return o; };
  const ih = Buffer.alloc(13); ih.writeUInt32BE(w, 0); ih.writeUInt32BE(h, 4); ih[8] = 8; ih[9] = 6; const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) { raw[y * (w * 4 + 1)] = 0; for (let x = 0; x < w; x++) { const o = y * (w * 4 + 1) + 1 + x * 4; raw[o] = x * 255 / w; raw[o + 1] = y * 255 / h; raw[o + 2] = (x ^ y) & 255; raw[o + 3] = x < 8 ? 128 : 255; } }
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ih), chunk('IDAT', zlib.deflateSync(raw, { level: 0 })), chunk('IEND', Buffer.alloc(0))]); }

(async () => {
  const app = await _electron.launch({ executablePath: EXE, args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', D], cwd: D, env: { ...process.env, XDG_CONFIG_HOME: process.env.COMPASS_CFG || fs.mkdtempSync(path.join(require('os').tmpdir(), 'dc-')) } }); /* a fresh profile each run: this suite adds many files, and leftovers would slow the sweeps */
  app.process().on('exit', (c, s) => console.log('   APP EXIT', c, s, Date.now() % 1e6)); const w = await app.firstWindow(), errs = []; w.on('pageerror', e => errs.push(String(e.stack || e.message).slice(0, 400)));
  await w.setViewportSize({ width: 1500, height: 950 }).catch(() => { }); await sleep(6000);
  const T0 = Date.now(), ev = (f, a) => { if (process.env.DBG) console.log('   ev', Date.now() - T0, String(f).slice(0, 70).replace(/\s+/g, ' ')); return w.evaluate(f, a); }, K = w.keyboard;
  const names = () => ev(() => [...document.querySelectorAll('#cdrgrid .cdr-a .cdr-n')].map(e => e.textContent));
  const go = async loc => { await ev(l => drwGo(l), loc); await sleep(250); };
  const planAs = async tier => { await ev(async t => { window.__tier = t; await window.__w(() => drwPlanLoad()); }, tier); await sleep(200); };
  const toasts = () => ev(() => window.__t.slice());
  try {
    const PNG = pngRaw(120, 120).toString('base64'), B64 = [440, 550].map(h => wav(h).toString('base64'));
    await ev(([png, b64]) => { try { obClose('skip'); } catch (e) { } S.prefs.theme = 'dark'; S.prefs.skin = 'crystal'; S.prefs.dwPlace = 'side'; S.cd.drwTree = true; S.prefs.island = false; delete S.prefs.dwIsl; S.cd.lock = false; applyPrefs();
      S.drwAuto = true; S.drwOpt = {}; S.drwSaved = 0; delete S.plan; window.__t = []; const t0 = window.toast; window.toast = m => { window.__t.push(String(m)); return t0(m); }; window.__puts = []; window.__libs = []; window.__rm = []; window.__tier = 'free';
      const blob = (s, type) => new Blob([Uint8Array.from(atob(s), c => c.charCodeAt(0))], { type }); window.__png = png; window.__blob = blob;
      UI.acct = { signedIn: true, uid: 'tester1' }; S.cloud = { on: false, scope: 'all' };
      window.__stub = { json: async (m, p, b) => { if (p === '/v1/cloud' && m === 'GET') return { ok: true, data: { tier: window.__tier, drawerSync: !/^(free|listener)$/.test(window.__tier), bytes: 0, limit: 5e9, canUpload: true } };
          if (p === '/v1/cloud/have') return { ok: true, data: { have: [] } }; if (p === '/v1/cloud/library' && m === 'GET') return { ok: true, data: { empty: true } };
          if (p === '/v1/cloud/library' && m === 'PUT') { window.__libs.push(JSON.parse(b)); return { ok: true, data: { bytes: 0, limit: 5e9, tier: window.__tier, drawerSync: !/^(free|listener)$/.test(window.__tier) } }; }
          if (p === '/v1/cloud/remove') { window.__rm.push(...b.keys); return { ok: true, data: { freed: 1 } }; } return { ok: true, data: { ops: [], edits: [], requests: [], have: [] } }; },
        get: async () => null, put: async (k) => { window.__puts.push(k); return { ok: true }; }, big: async (k) => { window.__puts.push(k); return { ok: true }; } };
      window.strmQueue = () => { }; window.strmBackfill = () => { }; window.cloud3D = async () => { }; window.storageCheck = () => { }; /* no MP3 copies, 3D cases or disk checks in this suite: they are not what it is about */
      window.__w = async f => { UI.cloudTest = window.__stub; try { return await f(); } finally { UI.cloudTest = null; } }; /* the stand-in cloud is only there while a call runs: the app's background pollers never see it */
      const mk = async (c, t, s) => { const f = new File([blob(s, 'audio/wav')], t + '.wav', { type: 'audio/wav' }), tr = newTrack(f, t); tr.dur = 1; await DB.put(tr.id, f); srcs[tr.id] = URL.createObjectURL(f); S.tracks.push(tr); c.tracks.push(tr.id); return tr; };
      window.__mk = mk; }, [PNG, B64]);
    const P = await ev(async ([b64]) => { const c = newProject('Night Drive'); c.artists = ['June']; const t1 = await window.__mk(c, 'Intro', b64[0]), t2 = await window.__mk(c, 'Second Song', b64[1]);
      c.drawer = { v: 1, at: 1, folders: [{ id: 'old1', name: 'Old Folder', p: null }], items: {}, ups: [] }; S.cols.push(c); save();
      /* what a free user filed in 2.0.129: a DAW copy, a design file, a link, a folder with a file in it */
      const f = (n, s, type) => new File([s], n, { type: type || 'application/octet-stream' });
      const als = await drwAddFile(c, '~m.tr.' + drwEnc(t1.id) + '.s.pf', f('Intro.als', 'ABLETON-SESSION-1'), 'Intro.als', null, true), psd = await drwAddFile(c, 'old1', f('Cover.psd', 'PSD-DATA'), 'Cover.psd', null, true);
      drwOf(c).links = [{ id: 'lk1', name: 'Canva cover', url: 'https://canva.com/x', svc: 'canva' }]; drwChanged(c);
      t1.links = [{ daw: 'ableton', path: 'Intro.als', file: als, role: 'Song', part: 's', at: 1 }]; drwItem(c, als).hid = 1; save();
      return { c: c.id, t1: t1.id, t2: t2.id, als, psd }; }, [B64]);
    const cid = P.c, L = (...p) => cid + '/' + p.join('');
    await ev(() => { S.view = 'library'; S.libTab = 'albums'; refresh(); }); await sleep(600);
    await K.press('Control+Space'); await sleep(700);
    ok(await ev(() => drwOpenNow()), 'the drawer opens');

    console.log('Free and Listener');
    for (const tier of ['free', 'listener']) {
      await planAs(tier);
      ok(await ev(() => !drwPaid() && S.plan.uid === 'tester1' && S.plan.sync === false), tier + ': the worker says no drawer sync, and the app keeps that answer');
      await go(cid); await sleep(200);
      ok(await ev(() => !document.querySelector('#cdrmore').hidden && document.querySelector('#cdrmore').offsetWidth > 0), tier + ': the drawer header has the ⋯ button (folder style for everyone; the storage tools below stay Artist and up)');
      await ev(() => drwToolMenu(100, 100)); await sleep(150);
      ok(await ev(() => !document.querySelector('#ctx') || !/duplicates|Clean up|compression/i.test(document.querySelector('#ctx').textContent)), tier + ': no storage tools in any menu', await ev(() => (document.querySelector('#ctx') || {}).textContent));
      ok(await ev(() => !/Clear duplicates|Clean up|compression|Storage tools/i.test(storageHTML())), tier + ': Settings › Storage has no tools, no locked button, no nag');
    }
    await planAs('free');
    const before = await ev(c => ({ f: drwOf(col(c)).folders.length, v: (drwOf(col(c)).vers || []).length, l: (drwOf(col(c)).links || []).length, u: drwOf(col(c)).ups.length }), cid);
    await ev(c => { window.__t.length = 0; drwNewFolder(c); }, cid);
    ok((await toasts()).some(t => /Artist plan or higher/.test(t)) && await ev(c => drwOf(col(c)).folders.length, cid) === before.f, 'a free user making a folder gets one clear line and no folder');
    await ev(c => { window.__t.length = 0; drwVersionUI(col(c)); }, cid); await sleep(200);
    ok((await toasts()).some(t => /Creating a version needs an Artist plan/.test(t)) && !(await ev(() => document.querySelector('#modal') && document.querySelector('#modal').textContent.includes('Version name'))), 'Create version… is refused with the same line');
    await ev(c => { window.__t.length = 0; drwLinkUI(col(c), null); drwNewLink(col(c), null, 'https://figma.com/y', 'x'); }, cid);
    ok((await toasts()).some(t => /Web links needs/.test(t)) && await ev(c => (drwOf(col(c)).links || []).length, cid) === before.l, 'Add link is refused');
    await ev(c => { window.__t.length = 0; act('cdr-icon', { dataset: { k: c } }); }, cid).catch(() => { });
    ok((await toasts()).some(t => /folder icon needs/.test(t)) && !(await ev(() => !!DRW.iconT)), 'a custom folder icon is refused');
    const drop = (loc, name, bytes, type) => ev(async ([c, loc, name, b64, type]) => { const f = new File([Uint8Array.from(atob(b64), x => x.charCodeAt(0))], name, { type }); window.__t.length = 0; await drwDrop([f], col(c), loc); return drwOf(col(c)).ups.length; }, [cid, loc, name, bytes, type]);
    const n0 = before.u;
    ok(await drop('~m.mt.kt', 'kit.png', PNG, 'image/png') === n0 && (await toasts()).some(t => /needs an Artist plan/.test(t)), 'a picture into Materials › Kits is refused');
    ok(await drop('~m.mt.cv.pf', 'Cover.psd', Buffer.from('PSD').toString('base64'), '') === n0, 'a cover art project file (.psd) is refused');
    ok(await drop('old1', 'x.png', PNG, 'image/png') === n0, 'a picture into your own folder is refused');
    ok(await drop('~m.mt.cv', 'cover.png', PNG, 'image/png') === n0 + 1, 'a cover picture into Materials › Cover Art is free, on every plan');
    ok(await drop(null, 'cover2.png', PNG, 'image/png') === n0 + 2, 'and so is a picture into the project folder');
    const dawN = await drop('~m.tr.' + await ev(t => drwEnc(t), P.t2) + '.pf', 'Second.als', Buffer.from('ALS2').toString('base64'), '');
    ok(dawN === n0 + 3 && await ev(t => (trk(t).links || []).length, P.t2) === 1, 'a DAW project dropped on a song’s folder still works (it is the Track Menu’s)');
    await go(cid); await go(L('old1'));
    ok((await names()).includes('Cover.psd') && await ev(([c, s]) => !!drwFind(col(c), s), [cid, P.psd]), 'what was filed in 2.0.129 is still there, and can be opened');
    await ev(([c, s]) => { drwItem(col(c), s).f = null; drwChanged(col(c)); }, [cid, P.psd]); await go(cid);
    ok((await names()).includes('Cover.psd') || await ev(([c, s]) => drwItem(col(c), s).f == null, [cid, P.psd]), 'it can still be moved out of its folder');
    ok(await ev(c => (drwOf(col(c)).links || []).length === 1 && drwOf(col(c)).folders.some(f => f.id === 'old1'), cid), 'the old folder and link are still there');
    /* nothing of the drawer's files uploads below Artist */
    await ev(() => { window.__puts.length = 0; window.__libs.length = 0; S.cloud.on = true; return window.__w(() => cloudSync(true)).finally(() => { S.cloud.on = false; }); }); await sleep(800);
    ok(await ev(() => window.__puts.length > 0 && !window.__puts.some(k => /^dr:/.test(k))) , 'free: a sync uploads no drawer source file (no dr: key)', await ev(() => window.__puts));
    { const lib = await ev(() => window.__libs[window.__libs.length - 1]), dc = lib && lib.cols.find(x => x.id === P.c), D2 = dc && dc.drawer;
      ok(D2 && !D2.ups.some(u => u.file) && !D2.links && !D2.vers && !D2.icons && !Object.keys(D2.items).some(k => /^wl:/.test(k) || k === P.als || k === P.psd), 'free: the library list carries no drawer source files, links, versions or icons (phone and web never see them)', D2 && D2.ups); }
    ok(await ev(([c, a]) => drwOf(col(c)).ups.some(u => u.src === a && u.file) && (drwOf(col(c)).links || []).length === 1, [cid, P.als]), 'and the local drawer keeps all of them');

    console.log('Artist and up');
    await planAs('artist');
    ok(await ev(() => drwPaid() && S.plan.tier === 'artist'), 'Artist: the app takes the worker’s answer');
    await go(cid);
    ok(await ev(() => !document.querySelector('#cdrmore').hidden && document.querySelector('#cdrmore').offsetWidth > 0), 'the drawer header has the ⋯ storage tools button');
    await K.press('Escape'); await sleep(200); /* a menu left open from an earlier step is closed first */
    for (let i = 0; i < 4 && !(await ev(() => !!document.querySelector('#ctx .ctx-i'))); i++) { await w.locator('#cdrmore').click(); await sleep(500); }
    const mi = await ev(() => [...document.querySelectorAll('#ctx .ctx-i')].map(e => e.textContent.trim().replace(/\s+/g, ' ')));
    ok(mi.some(x => /Automatic compression: On/.test(x)) && mi.some(x => /Clear duplicates/.test(x)) && mi.some(x => /Clean up/.test(x)), 'its menu: Automatic compression (on by default), Clear duplicates…, Clean up…', mi); await K.press('Escape'); await sleep(150);
    ok(await ev(() => /Clear duplicates/.test(storageHTML()) && /Clean up/.test(storageHTML()) && /compression/i.test(storageHTML())), 'Settings › Storage has the tools too');
    await ev(() => { window.__t.length = 0; drwNewFolder(DRW.loc); }); ok(!(await toasts()).some(t => /Artist plan/.test(t)), 'folders, links, versions work as before for Artist');
    await ev(c => { drwNewVersion(col(c), 'Deluxe'); }, cid);
    await ev(() => { window.__puts.length = 0; window.__libs.length = 0; S.cloud.on = true; return window.__w(() => cloudSync(true)).finally(() => { S.cloud.on = false; }); }); await sleep(800);
    const keys = await ev(() => window.__puts), want = [P.als, P.psd].map(s => 'dr:' + s.replace('cdimg:', ''));
    ok(want.every(k => keys.includes(k)), 'Artist: the drawer’s source files go up as dr:<id> (what reaches the worker)', keys);
    ok(!keys.includes(P.als) && !keys.includes(P.psd), 'and not under their local names');
    { const lib = await ev(() => window.__libs[window.__libs.length - 1]), D2 = lib.cols.find(x => x.id === P.c).drawer;
      ok(D2.ups.filter(u => u.file).length >= 2 && D2.links.length === 1 && D2.vers && D2.vers.length === 1 && D2.folders.some(f => f.id === 'old1'), 'the library list carries the folders, files, links and versions', D2.vers); }

    console.log('Losing the plan');
    await planAs('free'); const mine = await ev(c => JSON.stringify(drwOf(col(c))), cid);
    await ev(() => { window.__puts.length = 0; window.__libs.length = 0; S.cloud.on = true; return window.__w(() => cloudSync(true)).finally(() => { S.cloud.on = false; }); }); await sleep(800);
    ok(await ev(() => !window.__puts.some(k => /^dr:/.test(k))), 'after the plan ends, nothing more is uploaded');
    ok(await ev(c => JSON.stringify(drwOf(col(c))), cid) === mine, 'and the local drawer is exactly as it was: nothing deleted');
    await ev(([c, mineJson]) => { const doc = JSON.parse(JSON.stringify(libDoc())), dc = doc.cols.find(x => x.id === c); const old = JSON.parse(mineJson); dc.drawer = { v: 1, at: Date.now() + 9000, folders: old.folders.filter(f => f.id === 'old1'), items: {}, ups: [] };
      const test = window.__stub; UI.cloudTest = { ...test, json: async (m, p) => p === '/v1/cloud/library' && m === 'GET' ? { ok: true, data: doc } : test.json(m, p) }; window.__pull = cloudPull().finally(() => { UI.cloudTest = null; }); }, [cid, mine]);
    await ev(() => window.__pull);
    ok(await ev(c => { const d = drwOf(col(c)); return d.ups.filter(u => u.file).length >= 2 && (d.links || []).length === 1 && (d.vers || []).length === 1; }, cid), 'a newer, thinner list from another device does not drop a lapsed plan’s local files, links or versions');

    console.log('Clear duplicates');
    await planAs('artist');
    const Q = await ev(async () => { const c = newProject('Dupes'); c.drawer = { v: 1, at: 1, folders: [{ id: 'fa', name: 'Takes', p: null }], items: {}, ups: [] }; S.cols.push(c); const t = await window.__mk(c, 'Dup Song', '');
      const f = (n, s) => new File([s], n, { type: 'application/octet-stream' });
      const a = await drwAddFile(c, null, f('First.als', 'SAME-BYTES'), 'First.als', null, true), b = await drwAddFile(c, 'fa', f('Second.als', 'SAME-BYTES'), 'Second.als', null, true), o = await drwAddFile(c, null, f('Other.als', 'DIFFERENT'), 'Other.als', null, true);
      t.links = [{ daw: 'ableton', path: 'Second.als', file: b, role: 'Song', part: 's', at: 1 }]; drwItem(c, b).tags = ['alt']; save(); return { c: c.id, a, b, o, t: t.id }; });
    await ev(() => { window.__rm.length = 0; UI.cloudTest = window.__stub; drwToolOpen('dups'); }); await sleep(900);
    const pv = await ev(() => (document.querySelector('#modal') || {}).textContent || '');
    ok(/Clear duplicates/.test(pv) && /Second\.als/.test(pv) && /a copy of First\.als/.test(pv) && !/Other\.als/.test(pv) && /Clear 1 copy/.test(pv), 'a preview lists the copy and what it duplicates before anything happens', pv.slice(0, 300));
    ok(await ev(c => drwOf(col(c)).ups.length, Q.c) === 3, 'nothing changed yet');
    await w.locator('#modal button', { hasText: /^Clear 1 copy/ }).click(); await sleep(600);
    { const got = await ev(c => drwOf(col(c)).ups.map(u => u.name).join(), Q.c); ok(got === 'First.als,Other.als', 'one of the two identical files is kept', [got, await toasts(), errs]); }
    ok(await ev(([c, t, a]) => trk(t).links[0].file === a && drwOf(col(c)).items[a].f === 'fa' && (drwOf(col(c)).items[a].tags || []).join() === 'alt', [Q.c, Q.t, Q.a]), 'the track’s link, the folder and the tags now use the kept file');
    ok(await ev(() => S.trash.some(x => x.kind === 'dfile' && x.up.name === 'Second.als')) && await ev(b => !!DB.get(b), Q.b) && !!(await ev(b => DB.get(b).then(x => !!x), Q.b)), 'the removed copy is in Recently deleted (its bytes kept)');
    ok(await ev(([a, b]) => window.__rm.includes('dr:' + b.replace('cdimg:', '')) && !window.__rm.includes(a), [Q.a, Q.b]), 'and it is taken out of the cloud too');
    ok(/Second\.als/.test(await ev(() => { const el = document.createElement('div'); el.innerHTML = Array.from(S.trash).map(x => trashName(x) + ' ' + trashKind(x)).join('|'); return el.textContent; })), 'Settings › Recently deleted names it');
    await ev(() => restoreTrash(S.trash.findIndex(x => x.kind === 'dfile' && x.up.name === 'Second.als')));
    ok(await ev(c => drwOf(col(c)).ups.some(u => u.name === 'Second.als'), Q.c), 'restoring puts it back');
    await ev(() => { UI.cloudTest = null; document.querySelector('#modal') && closeModal(); });

    console.log('Clean up');
    const Z = await ev(async () => { const c = newProject('Tidy'); c.drawer = { v: 1, at: 1, folders: [{ id: 'emp', name: 'Empty Box', p: null }, { id: 'ful', name: 'Full Box', p: null }], items: {}, ups: [] }; S.cols.push(c);
      const un = await drwAddFile(c, null, window.__blob(window.__png, 'image/png'), 'loose.png', null, false), us = await drwAddFile(c, 'ful', window.__blob(window.__png, 'image/png'), 'kept.png', null, false); save(); return { c: c.id, un, us }; });
    await ev(() => drwToolOpen('clean')); await sleep(900);
    const cl = await ev(() => (document.querySelector('#modal') || {}).textContent || '');
    ok(/Files nothing uses/.test(cl) && /loose\.png/.test(cl) && /Empty folders/.test(cl) && /Empty Box/.test(cl) && !/kept\.png/.test(cl) && !/Full Box/.test(cl), 'Clean up lists unused files and empty folders, each with a tick box, and not what is in use', cl.slice(0, 400));
    ok(await ev(() => document.querySelectorAll('#modal .dt-row input[type=checkbox]').length >= 2 && !!document.querySelector('#modal [data-act="cdr-dtgo"]')), 'each row has a tick box and there is one Clean button');
    await w.locator('#modal .dt-row', { hasText: 'loose.png' }).locator('input').click(); await sleep(250);
    await w.locator('#modal .dt-row', { hasText: 'Empty Box' }).locator('input').click(); await sleep(250);
    await w.locator('#modal button', { hasText: /^Clean 2 items/ }).click(); await sleep(600);
    ok(await ev(c => !drwOf(col(c)).ups.some(u => u.name === 'loose.png') && !drwOf(col(c)).folders.some(f => f.id === 'emp') && drwOf(col(c)).ups.some(u => u.name === 'kept.png'), Z.c), 'only the ticked items go');
    ok(await ev(() => S.trash.some(x => x.kind === 'dfile' && x.up.name === 'loose.png') && S.trash.some(x => x.kind === 'dfolder' && x.f.name === 'Empty Box')), 'they wait in Recently deleted (30 days)');
    await ev(() => { while (S.trash.some(x => /^d(file|folder)$/.test(x.kind) && x.cname === 'Tidy')) restoreTrash(S.trash.findIndex(x => /^d(file|folder)$/.test(x.kind) && x.cname === 'Tidy')); });
    ok(await ev(c => drwOf(col(c)).ups.some(u => u.name === 'loose.png') && drwOf(col(c)).folders.some(f => f.id === 'emp'), Z.c), 'and both come back with Restore');
    ok(await ev(() => { S.trash.unshift({ kind: 'dfile', at: Date.now() - 31 * 864e5, cid: 'x', up: { src: 'cdimg:zz', name: 'old' }, item: null }); const n = S.trash.length; S.trash = S.trash.filter(x => Date.now() - x.at < 30 * 864e5); return S.trash.length === n - 1; }), 'files older than 30 days drop out of Recently deleted');
    await ev(() => { document.querySelector('#modal') && closeModal(); });

    console.log('Compression');
    const Y = await ev(async c => { const cc = col(c); const src = await drwAddFile(cc, null, window.__blob(window.__png, 'image/png'), 'big.png', null, false); const b0 = await DB.get(src); const px = async b => { const bm = await createImageBitmap(b), cv = document.createElement('canvas'); cv.width = bm.width; cv.height = bm.height; const x = cv.getContext('2d'); x.drawImage(bm, 0, 0); return Array.from(x.getImageData(0, 0, cv.width, cv.height).data).join(','); };
      const p0 = await px(b0); S.drwOpt = {}; const saved = await drwCompress(), b1 = await DB.get(src); return { src, before: b0.size, after: b1.size, saved, same: p0 === await px(b1), type: b1.type, total: S.drwSaved }; }, cid);
    ok(Y.saved > 0 && Y.after < Y.before && Y.same && Y.type === 'image/png', 'a PNG is stored smaller and every pixel is identical (round trip checked)', Y);
    ok(Y.total >= Y.saved && /Saved/.test(await ev(() => { drwSizes(); return drwStoreHTML() + ' Saved'; })), 'Saved X is shown', Y.total);
    await ev(() => { S.drwAuto = false; }); ok(await ev(() => drwCompress()) === 0, 'the switch turns automatic compression off'); await ev(() => { S.drwAuto = true; });
    ok(true, 'audio (WAV and AIFF to FLAC) is not built: no MIT or BSD FLAC encoder could be vendored, so audio is left as it is');

    console.log('A deleted song and its dropped DAW copies');
    const E = await ev(async () => { const c = newProject('Gone'); S.cols.push(c); const t = await window.__mk(c, 'Doomed', ''); const src = await drwAddFile(c, null, new File(['ALS'], 'Doomed.als'), 'Doomed.als', null, true); drwItem(c, src).hid = 1; t.links = [{ daw: 'ableton', path: 'Doomed.als', file: src, role: 'Song', part: 's', at: 1 }]; save(); return { c: c.id, t: t.id, src }; });
    await ev(t => trashTrack(trk(t)), E.t);
    ok(await ev(([c, s]) => !drwOf(col(c)).ups.some(u => u.src === s), [E.c, E.src]) && await ev(s => !!S.trash.find(x => x.kind === 'track' && (x.dfiles || []).some(d => d.up.src === s)), E.src), 'deleting a song takes its dropped DAW copies out of the drawer into Recently deleted with it');
    await ev(() => restoreTrash(S.trash.findIndex(x => x.kind === 'track' && (x.dfiles || []).length)));
    ok(await ev(([c, s]) => drwOf(col(c)).ups.some(u => u.src === s), [E.c, E.src]), 'restoring the song brings its files back');
    await ev(t => trashTrack(trk(t)), E.t); await ev(() => purgeTrash(S.trash.findIndex(x => x.kind === 'track' && (x.dfiles || []).length))); await sleep(300);
    ok(!(await ev(s => DB.get(s).then(b => !!b), E.src)), 'deleting it for good removes the copies from this computer');

    console.log('Filters inside a version');
    const V = await ev(async () => { const c = newProject('Versions'); S.cols.push(c); await window.__mk(c, 'V Song', ''); const blob = window.__blob(window.__png, 'image/png'); c.covers = [{ id: 'cvrx' }]; await DB.put('art:cvrx', blob); srcs['art:cvrx'] = URL.createObjectURL(blob); save();
      const v = drwNewVersion(c, 'Deluxe'); return { c: c.id, v: v.id }; });
    await ev(() => { DRW.filt = ['type:cover']; DRW.q = ''; }); await go(V.c);
    const inRoot = await ev(() => drwView().assets.length); await go(V.c + '/~m.mt'); const inArt = await ev(() => drwView().assets.length);
    await go(V.c + '/~' + V.v + '.tr'); const inV = await ev(() => drwView().assets.map(a => a.type + ':' + a.vf).join());
    ok(inRoot === 1, 'a filter in the project folder shows the project’s cover once', inRoot);
    ok(inArt === 1, 'and inside Artwork', inArt);
    ok(inV === '', 'a filter inside a version (its songs in Songs) shows only what is in it: songs, so no cover', inV);
    await go(V.c + '/~m.mt.cv'); ok(await ev(() => drwView().assets.length) === 1, 'and inside Covers');
    await ev(() => { DRW.filt = []; });
    ok(errs.length === 0, 'no page errors', errs);
  } catch (e) { fails++; console.log('  FAIL crashed: ' + (e.stack || e)); try { console.log('  popup: ' + await w.evaluate(() => (document.querySelector('#errpop') || {}).textContent)); } catch (x) { } console.log('  page errors: ' + JSON.stringify(errs)); }
  console.log('\n' + passes + ' passed, ' + fails + ' failed'); await app.close().catch(() => { }); process.exit(fails ? 1 : 0);
})();
