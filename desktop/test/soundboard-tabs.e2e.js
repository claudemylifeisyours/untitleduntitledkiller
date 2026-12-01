// Soundboard tabs (owner, 2026-12-01): the Drum Pad is cut (its tab, its screen and its keys); Favorites is a star with no text, first in the
// row: ★ | All | Dial Board. Saved favorites still filter; a tab that no longer exists opens All. Keys 1-4 / Q-R / A-F / Z-V play only
// what the board binds to them now. Env: ELECTRON, PLAYWRIGHT, COMPASS_CFG (unset: a fresh fixture), SHOTS (light and dark, optional).
const { _electron } = require(process.env.PLAYWRIGHT || 'playwright'); const path = require('path'), fs = require('fs');
const D = path.join(__dirname, '..'), EXE = process.env.ELECTRON || path.join(D, 'node_modules/electron/dist/electron'), SHOTS = process.env.SHOTS || '';
const sleep = ms => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0; const ok = (v, name, info) => { if (v) pass++; else fail++; console.log((v ? 'PASS ' : 'FAIL ') + name + (!v && info !== undefined ? '  ' + JSON.stringify(info).slice(0, 400) : '')); };
(async () => {
  if (!process.env.COMPASS_CFG) process.env.COMPASS_CFG = await require('./make-fixture').fresh();
  const app = await _electron.launch({ executablePath: EXE, args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', D], cwd: D, env: { ...process.env, XDG_CONFIG_HOME: process.env.COMPASS_CFG } });
  const w = await app.firstWindow(), errs = []; w.on('pageerror', e => errs.push(String(e.message))); await w.setViewportSize({ width: 1440, height: 900 }); await sleep(3500);
  const ev = (f, a) => w.evaluate(f, a);
  try {
    await ev(async () => { try { obClose('skip'); } catch (e) { } if (DW.open) dwToggle(); if (!plugOn('soundboard')) await plugToggle('soundboard'); }); await sleep(2500);
    await ev(() => act('nav', { dataset: { view: 'plugin:soundboard' } })); await sleep(1500);
    let f = null; for (let i = 0; i < 20 && !f; i++) { f = w.frames().find(x => x.url().includes('soundboard/index.html')); if (!f) await sleep(300); }
    ok(!!f, 'the Soundboard page is open'); if (!f) throw new Error('no soundboard frame');
    await f.waitForFunction(() => typeof state === 'object' && document.querySelector('#tabs button'), null, { timeout: 15000 });
    const tabs = await f.evaluate(() => [...document.querySelectorAll('#tabs button')].map(b => ({ tab: b.dataset.tab, text: b.textContent.trim(), aria: b.getAttribute('aria-label'), title: b.title, active: b.classList.contains('active') })));
    ok(tabs.map(t => t.tab).join() === 'fav,all,dial', 'the row is ★ | All | Dial Board', tabs);
    ok(tabs[0].text === '★' && tabs[0].aria === 'Favorites' && tabs[0].title === 'Favorites', 'Favorites is the star alone, named Favorites for screen readers and on hover', tabs[0]);
    ok(tabs[1].active, 'All is open at the start', tabs);
    ok(await f.evaluate(() => !document.querySelector('#drum') && !document.querySelector('[data-tab="drum"]') && !document.querySelector('.dpad, #dgrid, #kitSynth') && typeof window.drisKit === 'undefined'), 'no Drum Pad tab, screen, pads or kit tools');
    const sb = await f.evaluate(() => { const b = document.querySelector('#tabs [data-tab="fav"]').getBoundingClientRect(); return { w: b.width, h: b.height }; });
    ok(sb.w > 24 && sb.h > 20, 'the star button has a real size', sb);
    /* favorites still filter */
    const wav = (() => { const sr = 8000, n = 4000, b = Buffer.alloc(44 + n * 2); b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(sr, 24); b.writeUInt32LE(sr * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40); for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(Math.sin(i / 8) * 8000), 44 + i * 2); return [...b]; })();
    const ids = await f.evaluate(async (wav) => { state.sounds.splice(0); const fl = ['Kick', 'Snare', 'Horn'].map(n => new File([new Uint8Array(wav)], n + '.wav')); await ingest(await dris.importFiles(fl)); state.sounds[1].fav = true; state.sounds[0].hotkey = 'Q'; save(); await syncHotkeys(); render(); return state.sounds.map(s => s.id); }, wav);
    ok(ids.length === 3, 'three sounds on the board', ids);
    await f.click('#tabs [data-tab="fav"]'); await sleep(300);
    ok(await f.evaluate(() => [...document.querySelectorAll('#grid .pad:not(.add) .pname')].map(p => p.textContent).join() === 'Snare' && document.querySelector('#tabs [data-tab="fav"]').classList.contains('active')), 'the star shows the favorites');
    if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); for (const t of ['light', 'dark']) { await ev(t => { S.prefs.theme = t; save(); applyPrefs(); refresh(); }, t); await sleep(700); await w.screenshot({ path: path.join(SHOTS, 'soundboard-fav-' + t + '.png') }); } }
    await f.click('#tabs [data-tab="all"]'); await sleep(300);
    ok(await f.evaluate(() => document.querySelectorAll('#grid .pad:not(.add)').length === 3), 'All shows every sound');
    await f.click('#tabs [data-tab="dial"]'); await sleep(700);
    ok(await f.evaluate(() => !document.querySelector('#hw').classList.contains('hidden') && !!document.querySelector('#hw #keys .key') && document.querySelector('#grid').classList.contains('hidden')), 'the Dial Board opens as before');
    /* a tab that no longer exists (the old Drum Pad) falls back to All */
    ok(await f.evaluate(() => { state.tab = 'drum'; showView(); render(); return state.tab === 'all' && document.querySelector('#tabs .active').dataset.tab === 'all' && !document.querySelector('#grid').classList.contains('hidden') && document.querySelector('#hw').classList.contains('hidden'); }), 'the old Drum Pad tab opens All');
    /* the old drum keys: Q plays the sound bound to Q; W (unbound) plays nothing */
    const keys = await f.evaluate(async () => { engine.stopAll(); let n = []; const o = engine.play; engine.play = function (s, ...a) { n.push(String(s.id)); return o.call(this, s, ...a); };
      document.body.focus(); for (const [code, key] of [['KeyQ', 'q'], ['KeyW', 'w'], ['Digit1', '1']]) { window.dispatchEvent(new KeyboardEvent('keydown', { code, key, bubbles: true, cancelable: true })); await new Promise(r => setTimeout(r, 120)); }
      engine.play = o; engine.stopAll(); return { n, q: state.sounds[0].id }; });
    ok(!keys.n.some(x => /^drum/.test(x)) && keys.n.filter(x => x === keys.q).length <= 1 && keys.n.every(x => x === keys.q), 'Q, W and 1 no longer hit drum pads (Q plays only the sound bound to it)', keys);
    await f.evaluate(() => { state.sounds.splice(0); save(); render(); });
  } catch (e) { fail++; console.log('FAIL (error) ' + e.stack); }
  ok(!errs.length, 'no page errors', errs);
  await app.close(); console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
