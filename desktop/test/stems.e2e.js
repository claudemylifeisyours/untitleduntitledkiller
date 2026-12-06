// Split stems (AI tools), end to end in the real Electron app. The engine is stubbed (a fake CompassStems.stemSplit that reports progress and returns four tones),
// so this checks everything around it: the entry points (song menu, bulk menu, Track Menu, Song Details, stemsOpen for the Track Editor), the window (explanation, progress,
// Cancel, the four stems with waveforms, solo / mute, checkboxes), Save (versions tagged Stems in a Track Menu folder called Stems, the audio really stored), a bulk run over two songs,
// and Settings › AI tools hiding every entry point. With COMPASS_STEMS_MODEL=/path/htdemucs_fp16weights.onnx it also runs the real thing once through the preload bridge (native onnxruntime).
// Run (Linux): xvfb-run -a node desktop/test/stems.e2e.js     Env: COMPASS_CFG, SHOTS (screenshots, light and dark), ELECTRON, PLAYWRIGHT, COMPASS_STEMS_MODEL.
const path = require('path'), fs = require('fs');
const { _electron } = require(process.env.PLAYWRIGHT || 'playwright');
const D = path.join(__dirname, '..'), SHOTS = process.env.SHOTS || '', sleep = ms => new Promise(r => setTimeout(r, ms));
const EXE = process.env.ELECTRON || path.join(D, 'node_modules/electron/dist/electron');
let fails = 0, passes = 0; const ok = (c, what, info) => { if (c) { passes++; console.log('  ok  ' + what); } else { fails++; console.log('  FAIL ' + what + (info !== undefined ? '  ' + JSON.stringify(info).slice(0, 500) : '')); } };
(async () => {
  if (!process.env.COMPASS_CFG) process.env.COMPASS_CFG = await require('./make-fixture').fresh();
  const app = await _electron.launch({ executablePath: EXE, args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', D], cwd: D, env: { ...process.env, XDG_CONFIG_HOME: process.env.COMPASS_CFG } });
  const w = await app.firstWindow(), errs = []; w.on('pageerror', e => errs.push(String(e.stack || e.message).slice(0, 400)));
  await w.setViewportSize({ width: 1500, height: 950 }).catch(() => { }); await sleep(6000);
  w.setDefaultTimeout(20000); const ev = (f, a) => w.evaluate(f, a);
  const wait = async (f, ms = 15000, a) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await ev(f, a).catch(() => false)) return true; await sleep(60); } return false; };
  const shot = async n => { if (!SHOTS) return; fs.mkdirSync(SHOTS, { recursive: true }); for (const t of ['light', 'dark']) { await ev(t => { S.prefs.theme = t; save(); applyPrefs(); }, t); await sleep(500); await w.screenshot({ path: path.join(SHOTS, n + '-' + t + '.png') }); } };
  const items = sel => ev(sel => [...document.querySelectorAll(sel + ' .ctx-i')].map(e => e.textContent.trim().replace(/\s+/g, ' ')), sel);
  try {
    const P = await ev(async () => { const c = S.cols.find(x => x.name === 'Fixture Album'); act('col', { dataset: { id: c.id } }); await new Promise(r => setTimeout(r, 800)); return { c: c.id, ids: c.tracks.slice() }; });
    ok(P.ids.length === 3, 'fixture project has 3 songs');
    /* the stub */
    await ev(() => { window.__gate = null; window.__ran = 0; const real = CompassStems.stemSplit; window.__real = real;
      window.__stub = CompassStems.stemSplit = async (buf, o) => { window.__ran++; window.__lastBuf = { sr: buf.sampleRate, n: buf.length }; const N = 4;
        for (let i = 1; i <= N; i++) { if (o.signal.aborted) throw Object.assign(new Error('Cancelled'), { name: 'AbortError' }); await new Promise(r => setTimeout(r, 150)); if (window.__gate && i === 2) await window.__gate; if (o.signal.aborted) throw Object.assign(new Error('Cancelled'), { name: 'AbortError' }); o.onProgress({ chunk: i, chunks: N, fraction: i / N }); }
        const n = 44100 * 3, mk = hz => { const l = new Float32Array(n), r = new Float32Array(n); for (let i = 0; i < n; i++) { l[i] = r[i] = .4 * Math.sin(2 * Math.PI * hz * i / 44100) * (hz > 400 ? (1 + Math.sin(i / 4000)) / 2 : 1); } return { l, r }; };
        return { names: ['drums', 'bass', 'other', 'vocals'], sampleRate: 44100, backend: 'custom', provider: 'Test stub', stems: [100, 220, 330, 660].map((hz, i) => { const { l, r } = mk(hz); return { name: ['drums', 'bass', 'other', 'vocals'][i], left: l, right: r, toBuffer: () => { const b = new AudioBuffer({ length: n, sampleRate: 44100, numberOfChannels: 2 }); b.copyToChannel(l, 0); b.copyToChannel(r, 1); return b; } }; }) }; }; });
    ok(await ev(() => typeof stemsOpen === 'function' && typeof openStemSplitter === 'function' && aiOn() === true && S.prefs.ai === true), 'stemsOpen exists, AI tools default to on');
    ok(await ev(() => !!(window.tpDesktop && tpDesktop.stems && tpDesktop.stems.run && tpDesktop.stems.info)), 'the preload exposes tpDesktop.stems');
    const info = await ev(() => tpDesktop.stems.info()); ok(info && typeof info.available === 'boolean', 'stems.info answers', info); console.log('    native engine:', JSON.stringify(info));

    console.log('Entry points');
    await w.locator(`#list .row[data-id="${P.ids[0]}"]`).click({ button: 'right' }); await sleep(300);
    let M = await items('#ctx'); ok(M.some(x => /^Split stems…/.test(x)), 'the song menu has Split stems…', M);
    ok(M.indexOf(M.find(x => /^Edit audio…/.test(x))) + 1 === M.indexOf(M.find(x => /^Split stems…/.test(x))), 'it sits with Track Menu…, right under Edit audio…', M);
    await ev(() => closeCtx());
    await ev(ids => { UI.sel = new Set(ids); const e = document.createElement('i'); const r = document.querySelector('#list').getBoundingClientRect(); ctxMenu(r.left + 80, r.top + 80, bulkMenu(ids)); }, P.ids.slice(0, 2)).catch(() => { });
    const bm = await ev(ids => bulkMenu(ids).map(x => x.label || ''), P.ids.slice(0, 2)); ok(bm.includes('Split stems…'), 'the bulk menu has Split stems…', bm);
    await ev(() => { try { closeCtx(); } catch (e) { } UI.sel = new Set(); });
    await ev(id => openModal('trackmenu', id), P.ids[0]); await sleep(300);
    ok(await w.locator('#modal [data-act="stems-open"]').count() === 1, 'the Track Menu has a Split stems row'); await ev(() => closeModal());
    await ev(id => dsOpen(id), P.ids[0]); await sleep(300);
    ok(await w.locator('#modal [data-act="ds-stems"]').count() === 1, 'Song Details has Split stems'); await ev(() => closeModal());

    console.log('The window');
    await ev(id => stemsOpen(id), P.ids[0]); ok(await wait(() => !!document.querySelector('#modal .stm-body') && !!STM.env), 'stemsOpen opens the window');
    const intro = await ev(() => document.querySelector('#modal').innerText);
    ok(/drums.*bass.*other.*vocals/is.test(intro) && /stays on this device/i.test(intro) && /never uploaded/i.test(intro), 'it explains the four stems and that it is local', intro.slice(0, 300));
    ok(await ev(() => !!document.querySelector('[data-act="stems-go"]') && /Split into stems|Download model/.test(document.querySelector('[data-act="stems-go"]').textContent)), 'a Split button is there'); await shot('stems-1-intro');
    await ev(() => { window.__gate = new Promise(r => { window.__open = r; }); }); await w.locator('[data-act="stems-go"]').click();
    ok(await wait(() => STM.phase === 'work' && /Splitting|Reading|Starting/.test(document.querySelector('#stm-stage').textContent)), 'progress shows while it works');
    ok(await wait(() => /Part [12] of 4/.test(document.querySelector('#stm-sub').textContent)), 'it reports each part', await ev(() => document.querySelector('#modal').innerText)); await shot('stems-2-progress');
    ok(await ev(() => window.__lastBuf.sr === 44100), 'the song was handed over at 44.1 kHz');
    await w.locator('[data-act="stems-cancel"]').click(); ok(await wait(() => STM.phase === 'intro' && !!document.querySelector('[data-act="stems-go"]')), 'Cancel goes back to the start'); await ev(() => window.__open());
    await sleep(500); ok(await ev(() => STM.phase === 'intro'), 'a cancelled run does not deliver stems later');
    await ev(() => { window.__gate = null; }); await w.locator('[data-act="stems-go"]').click();
    ok(await wait(() => STM.phase === 'done', 20000), 'it finishes with the four stems');
    ok(await ev(() => document.querySelectorAll('.stm-row').length === 4 && [...document.querySelectorAll('.stm-row .stm-ck span')].map(e => e.textContent).join() === 'Drums,Bass,Other,Vocals'), 'four rows: Drums, Bass, Other, Vocals');
    ok(await ev(() => [...document.querySelectorAll('canvas[data-stmcv]')].every(c => { const g = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; for (let i = 3; i < g.length; i += 4) if (g[i]) return true; return false; })), 'each stem has a drawn waveform');
    /* preview */
    await w.locator('.stm-pp').click(); ok(await wait(() => STM.playing && STM.srcs.length === 4), 'Play starts all four stems together');
    ok(await ev(() => STM.gains.every(g => g.gain.value === 1 || g.gain.value > .5)), 'all stems audible at first');
    await w.locator('[data-act="stems-solo"][data-k="1"]').click(); await sleep(200);
    ok(await ev(() => STM.solo.has(1) && [0, 1, 2, 3].every(i => stemsAudible(i) === (i === 1))), 'Solo plays only that stem');
    await w.locator('[data-act="stems-solo"][data-k="1"]').click(); await w.locator('[data-act="stems-mute"][data-k="3"]').click(); await sleep(200);
    ok(await ev(() => STM.mute.has(3) && stemsAudible(0) && !stemsAudible(3)), 'Mute silences one stem'); await sleep(500);
    ok(await ev(() => stemsNow() > .3), 'the position moves'); await shot('stems-3-done');
    await w.locator('.stm-pp').click(); ok(await wait(() => !STM.playing), 'Pause stops it');
    /* Export: the ticked stems as "<song> - <Stem>.wav" into the picked folder (the folder is stubbed; the write is the real one) */
    ok(await ev(() => !!document.querySelector('#modal .cov-foot [data-act="stems-export"]')), 'the window has an Export button next to Save');
    const exDir = path.join(await ev(() => tpDesktop.pdir.def()), 'stm-export'); fs.rmSync(exDir, { recursive: true, force: true }); /* inside the default data folder, which the shell lets the page write to without the folder dialog */
    await ev(d => { window.showDirPick = async () => d; window.showDirOk = () => true; window.__w = null; const w0 = tpDesktop.pdir.write; }, exDir);
    await w.locator('[data-stmck="3"]').uncheck(); await w.locator('#modal [data-act="stems-export"]').click(); await sleep(1500);
    const exFiles = fs.existsSync(exDir) ? fs.readdirSync(exDir).sort() : [], tt = await ev(id => dispTitle(trk(id)), P.ids[0]);
    ok(exFiles.length === 3 && exFiles.every(f => /^.+ - (Drums|Bass|Other)\.wav$/.test(f)) && exFiles.every(f => f.startsWith(tt.replace(/[\\/:*?"<>|]+/g, ' ').trim())), 'Export writes three WAV files named song - Stem into the folder', exFiles);
    await w.locator('[data-stmck="3"]').check();
    /* checkboxes and save */
    await w.locator('[data-stmck="3"]').uncheck(); ok(await ev(() => STM.sel.size === 3), 'unticking Vocals leaves three');
    ok(await ev(() => /Save 3 stems/.test(document.querySelector('#stm-save').textContent)), 'the Save button counts the ticked stems', await ev(() => document.querySelector('#stm-save').textContent));
    const before = await ev(id => (trk(id).versions || []).length, P.ids[0]);
    await w.locator('#stm-save').click(); ok(await wait(() => !UI.modal || UI.modal.kind !== 'stems', 20000), 'Save closes the window');
    const R = await ev(async id => { const t = trk(id), g = (t.tmGroups || []).find(x => x.name === 'Stems'), vs = t.versions.filter(v => v.origin === 'Stems'); const sizes = []; for (const v of vs) { const b = await DB.get(v.id); sizes.push(b ? b.size : -1); }
      return { n: t.versions.length, g: !!g, names: vs.map(v => v.name), inG: vs.every(v => (t.tmIn || {})['v:' + v.id] === (g && g.id)), sizes, active: t.ver, orig: t.id, origSize: (await DB.get(t.id)).size }; }, P.ids[0]);
    ok(R.n === before + 3 && R.names.length === 3, 'three versions added', R); ok(R.g && R.inG, 'they are in a Track Menu folder called Stems', R);
    ok(R.names.some(n => /\(Drums\)$/.test(n)) && R.names.some(n => /\(Bass\)$/.test(n)) && R.names.some(n => /\(Other\)$/.test(n)) && !R.names.some(n => /Vocals/.test(n)), 'named after the song and the stem', R.names);
    ok(R.sizes.every(s => s > 44 + 3 * 44100 * 2 * 3 - 10), 'the WAV audio is stored (24-bit stereo)', R.sizes); ok(R.active === R.orig, 'the original stays the active version');
    await ev(id => openModal('trackmenu', id), P.ids[0]); await sleep(300);
    ok(await ev(() => /Stems/.test(document.querySelector('#modal').innerText) && document.querySelectorAll('.tm-fold[data-fold^="g"] .tm-i').length >= 3), 'the Track Menu shows the Stems folder with the stems'); await shot('stems-4-trackmenu'); await ev(() => closeModal());
    const tag = await ev(id => verOrg((trk(id).versions || []).find(v => v.origin === 'Stems')), P.ids[0]); ok(tag === 'Stems', 'the versions carry the Stems tag');

    console.log('Bulk: two songs, one after the other');
    await ev(ids => stemsOpen(ids), P.ids.slice(1)); ok(await wait(() => !!document.querySelector('.stm-song') && /Song 1 of 2/.test(document.querySelector('.stm-song').innerText)), 'the window says Song 1 of 2');
    await w.locator('[data-act="stems-go"]').click(); ok(await wait(() => STM.phase === 'done', 20000), 'first song done'); ok(await ev(() => /and continue/.test(document.querySelector('#stm-save').textContent)), 'Save says and continue');
    await w.locator('#stm-save').click(); ok(await wait(() => STM.i === 1 && (STM.phase === 'work' || STM.phase === 'done'), 20000), 'the second song starts by itself');
    ok(await wait(() => STM.phase === 'done', 20000), 'second song done'); await w.locator('#stm-save').click(); ok(await wait(() => !UI.modal || UI.modal.kind !== 'stems', 20000), 'finished');
    ok(await ev(ids => ids.every(id => trk(id).versions.filter(v => v.origin === 'Stems').length === 4), P.ids.slice(1)), 'both songs got four stems');
    /* the same stem name twice: no clash */
    await ev(id => stemsOpen(id), P.ids[0]); await w.locator('[data-act="stems-go"]').click(); await wait(() => STM.phase === 'done', 20000); await w.locator('#stm-save').click(); await wait(() => !UI.modal || UI.modal.kind !== 'stems', 20000);
    ok(await ev(id => { const n = trk(id).versions.map(v => v.name); return new Set(n).size === n.length && n.some(x => /Drums 2\)$/.test(x)); }, P.ids[0]), 'splitting again does not reuse a name');

    console.log('Errors and closing');
    await ev(() => { CompassStems.stemSplit = async () => { throw Object.assign(new Error('Stem splitting needs a browser with WebGPU'), { code: 'nowebgpu' }); }; }); await ev(id => stemsOpen(id), P.ids[2]); await w.locator('[data-act="stems-go"]').click();
    ok(await wait(() => STM.phase === 'error'), 'an engine error shows a message'); ok(await ev(() => /WebGPU/.test(document.querySelector('.stm-err').textContent)), 'the message is readable'); await shot('stems-5-error');
    await w.locator('.cov-foot [data-act="stems-x"]').click(); ok(await wait(() => !UI.modal), 'Close closes it');

    console.log('Settings › AI tools');
    await ev(() => { S.view = 'settings'; refresh(); }); await sleep(600); ok(await w.locator('#set-ai .switch[data-k="ai"]').count() === 1, 'Settings has the AI tools switch');
    ok(/never uploaded/i.test(await ev(() => document.querySelector('#set-ai').innerText)), 'with a plain description'); await ev(() => document.querySelector('#set-ai').scrollIntoView({ block: 'center' })); await sleep(300); await shot('stems-6-settings');
    await ev(() => document.querySelector('#set-ai').scrollIntoView({ block: 'center' })); await w.locator('#set-ai .switch[data-k="ai"]').click(); await sleep(400);
    ok(await ev(() => S.prefs.ai === false && aiOn() === false), 'the switch turns AI tools off');
    await ev(() => { S.view = 'collection'; S.colId = S.cols.find(x => x.name === 'Fixture Album').id; refresh(); }); await sleep(500);
    await w.locator(`#list .row[data-id="${P.ids[0]}"]`).click({ button: 'right' }); await sleep(300); M = await items('#ctx'); ok(!M.some(x => /Split stems/.test(x)) && M.some(x => /^Track Menu…/.test(x)), 'off: the song menu has no Split stems', M); await ev(() => closeCtx());
    ok(await ev(ids => !bulkMenu(ids).some(x => /Split stems/.test(x.label || '')), P.ids), 'off: the bulk menu has none');
    await ev(id => openModal('trackmenu', id), P.ids[0]); await sleep(300); ok(await w.locator('#modal [data-act="stems-open"]').count() === 0, 'off: the Track Menu has none'); await ev(() => closeModal());
    await ev(id => dsOpen(id), P.ids[0]); await sleep(300); ok(await w.locator('#modal [data-act="ds-stems"]').count() === 0, 'off: Song Details has none'); await ev(() => closeModal());
    await ev(id => stemsOpen(id), P.ids[0]); await sleep(300); ok(await ev(() => !UI.modal || UI.modal.kind !== 'stems'), 'off: stemsOpen does not open the window');
    await ev(() => { S.prefs.ai = true; save(); }); ok(await ev(() => aiOn()), 'turning it back on brings it back');


    console.log('As a panel (the editor\'s Stems tab): stemsMount');
    await ev(() => { CompassStems.stemSplit = window.__stub; });
    await ev(id => { const d = document.createElement('div'); d.id = 'stm-host'; d.style.cssText = 'position:fixed;left:40px;top:40px;width:560px;z-index:99;padding:18px;background:var(--panel)'; document.body.appendChild(d); window.__mh = stemsMount(d, id); }, P.ids[2]);
    ok(await wait(() => !!document.querySelector('#stm-host .stm-flat [data-act="stems-go"]') && !!STM.env), 'stemsMount fills the container with a start button'); ok(await ev(() => !document.querySelector('#modal.open .stm-body') && !document.querySelector('#stm-host .cov-head')), 'no window around it');
    await shot('stems-8-panel-intro');
    await w.locator('#stm-host [data-act="stems-go"]').click(); ok(await wait(() => STM.phase === 'done', 20000), 'it splits inside the panel');
    ok(await ev(() => [...document.querySelectorAll('#stm-host .stm-row .stm-ck span')].map(e => e.textContent).join() === 'Vocals,Drums,Bass,Other'), 'the list reads Vocals, Drums, Bass, Other');
    ok(await ev(() => !!document.querySelector('#stm-host [data-act="stems-save"]') && !!document.querySelector('#stm-host [data-act="stems-export"]') && document.querySelectorAll('#stm-host [data-act="stems-mute"]').length === 4 && document.querySelectorAll('#stm-host [data-act="stems-solo"]').length === 4), 'mute, solo, Save stems and Export are there');
    await w.locator('#stm-host .stm-pp').click(); await w.locator('#stm-host [data-act="stems-solo"][data-k="3"]').click(); await sleep(400); await shot('stems-9-panel-done');
    ok(await ev(() => STM.playing && stemsAudible(3) && !stemsAudible(0)), 'solo works in the panel'); await w.locator('#stm-host .stm-pp').click();
    const nb = await ev(id => trk(id).versions.length, P.ids[2]); await w.locator('#stm-host [data-stmck="2"]').uncheck(); await w.locator('#stm-host #stm-save').click();
    ok(await wait(() => STM.phase === 'intro' && !!document.querySelector('#stm-host [data-act="stems-go"]'), 20000), 'Save stems returns the panel to the start'); ok(await ev(([id, nb]) => trk(id).versions.length === nb + 3, [P.ids[2], nb]), 'three stems saved from the panel');
    await ev(() => { window.__mh.destroy(); document.querySelector('#stm-host').remove(); }); ok(await ev(() => !STM.host), 'destroy lets go of the container');
    const real = process.env.COMPASS_STEMS_MODEL;
    if (real && fs.existsSync(real)) {
      console.log('The real engine through the app (native onnxruntime, first song, 20 s)');
      await ev(() => { CompassStems.stemSplit = window.__real; }); const i2 = await ev(() => tpDesktop.stems.info()); ok(i2.available, 'the shell finds the model', i2);
      await ev(id => stemsOpen(id), P.ids[2]); await w.locator('[data-act="stems-go"]').click(); ok(await wait(() => STM.phase === 'done' || STM.phase === 'error', 240000), 'the real split finishes'); const st = await ev(() => ({ ph: STM.phase, err: STM.err, prov: STM.res && STM.res.provider, back: STM.res && STM.res.backend, len: STM.res && STM.res.stems[0].left.length }));
      ok(st.ph === 'done' && st.back === 'native' && st.len === 20 * 44100, 'four real stems of the right length', st); console.log('    provider:', st.prov); await shot('stems-7-real');
      ok(await ev(() => STM.res.stems.every(s => { let e = 0; for (let i = 0; i < s.left.length; i += 50) e += s.left[i] * s.left[i]; return Number.isFinite(e); })), 'the stems hold real numbers'); await ev(() => closeModal());
    } else console.log('  (set COMPASS_STEMS_MODEL to also run the real model)');
    ok(errs.length === 0, 'no page errors', errs);
  } catch (e) { fails++; console.log('  FAIL crash', e && e.stack || e); }
  await app.close().catch(() => { }); console.log(`${passes} passed, ${fails} failed`); process.exit(fails ? 1 : 0);
})();
