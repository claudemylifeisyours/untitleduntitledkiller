// Content Drawer round 2: the Tracklist folder (every tracklist song with its audio, to select, play and drag), the Soundboard folder (a sound filed there registers on the Soundboard),
// folder previews stay inside their folder, drag ghosts show the right icon.
// Run (Linux):  xvfb-run -a node desktop/test/drawer-round2.e2e.js    Env: ELECTRON, PLAYWRIGHT, COMPASS_CFG, SHOTS (screenshot folder, optional). Build first: cd desktop && node make-page.js
const path = require('path'), fs = require('fs');
const { _electron } = require(process.env.PLAYWRIGHT || 'playwright');
const D = path.join(__dirname, '..'), SHOTS = process.env.SHOTS || '', sleep = ms => new Promise(r => setTimeout(r, ms));
const EXE = process.env.ELECTRON || path.join(D, 'node_modules/electron/dist/electron');
let fails = 0, passes = 0; const ok = (cond, what, info) => { if (cond) { passes++; console.log('  ok  ' + what); } else { fails++; console.log('  FAIL ' + what + (info !== undefined ? '  ' + JSON.stringify(info).slice(0, 600) : '')); } };
const errs = [];
(async () => {
  if (!process.env.COMPASS_CFG) process.env.COMPASS_CFG = await require('./make-fixture').fresh();
  const app = await _electron.launch({ executablePath: EXE, args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', D], cwd: D, env: { ...process.env, XDG_CONFIG_HOME: process.env.COMPASS_CFG } });
  const w = await app.firstWindow(); w.on('pageerror', e => errs.push(String(e.stack || e.message).slice(0, 500)));
  await w.setViewportSize({ width: 1500, height: 950 }).catch(() => { }); await sleep(6000);
  const ev = (f, a) => w.evaluate(f, a), K = w.keyboard;
  const shot = async n => { if (!SHOTS) return; fs.mkdirSync(SHOTS, { recursive: true }); for (const t of ['dark', 'light']) { await ev(t => { S.prefs.theme = t; applyPrefs(); }, t); await sleep(500); await w.screenshot({ path: path.join(SHOTS, n + '-' + t + '.png') }); } await ev(() => { S.prefs.theme = 'dark'; applyPrefs(); }); };
  const go = async loc => { await ev(l => drwGo(l), loc); await sleep(350); };
  const ctxLabels = () => ev(() => [...document.querySelectorAll('#ctx .ctx-i span:not(.ctx-ic)')].map(e => e.textContent));
  try {
    const P = await ev(async () => {
      try { obClose('skip'); } catch (e) { } S.prefs.theme = 'dark'; S.prefs.skin = 'crystal'; S.prefs.dwPlace = 'bottom'; S.prefs.island = false; S.cd.lock = false;
      const mk = async (title, i) => { const t = newTrack(null, title, 'Tom Ray', { ext: 'mp3', status: 'demo', dur: 120 + i, added: Date.now() - i * 6e4, file: false }); await DB.put(t.id, new Blob(['audio ' + title], { type: 'audio/mpeg' })); return t; };
      const a = await mk('Song A', 1), b = await mk('Song B', 2); await DB.put('vv9', new Blob(['v'], { type: 'audio/mpeg' })); b.versions = [{ id: 'vv9', name: 'Radio edit', dur: 100, added: 5 }];
      const c = newProject('Round Two'); c.tracks = [a.id, b.id]; S.tracks.push(a, b); S.cols.push(c); save(); S.view = 'library'; refresh();
      return { c: c.id, a: a.id, b: b.id };
    }); await sleep(500);
    await ev(() => { S.prefs.dwPin = true; dwOpen(true); }); await sleep(900);
    await ev(() => drwGo('')); await sleep(300);
    await ev(c => drwGo(c), P.c); await sleep(500);
    const L = n => P.c + '/' + n;
    const fn = await ev(() => [...document.querySelectorAll('#cdrgrid .cdr-a[data-kind="f"] .cdr-n')].map(e => e.textContent));
    ok(fn.includes('Tracklist') && fn.includes('Soundboard') && fn.includes('Songs'), 'the project shows Songs, Tracklist and Soundboard folders', fn);
    await shot('drawer2-project');
    const spill = await ev(() => [...document.querySelectorAll('#cdrgrid .cdr-fold')].filter(f => { const pk = f.querySelector('.cdr-peek'); if (!pk) return false; const a = f.getBoundingClientRect(); return [...pk.children].some(k => { const r = k.getBoundingClientRect(); const pr = pk.getBoundingClientRect(); return r.right > pr.right + 1 || r.left < pr.left - 1 ? false : (r.right > a.right + 1 || r.left < a.left - 1 || r.bottom > a.bottom + 1); }); }).length);
    ok(spill === 0, 'folder previews stay inside their folder');

    console.log('Tracklist mode');
    await ev(l => drwGo(l), L('~m.tl')); await sleep(500);
    const tl = await ev(() => [...document.querySelectorAll('#cdrgrid .cdr-a[data-kind="a"]')].map(e => e.dataset.type + ':' + e.querySelector('.cdr-n').textContent));
    ok(tl.length === 3 && tl[0].startsWith('audio:') && /Song A/.test(tl[0]) && /Song B/.test(tl[1]) && tl[2].startsWith('ver:') && /Radio edit/.test(tl[2]), 'Tracklist lists every song with its audio versions, in order', tl);
    const tiles = w.locator('#cdrgrid .cdr-a[data-kind="a"]'); await tiles.nth(0).click(); await tiles.nth(1).click({ modifiers: ['Control'] }); await sleep(200);
    ok(await ev(() => DRW.multi.size === 2), 'Ctrl+click selects several');
    await K.press('Control+c'); await sleep(150);
    await shot('drawer2-tracklist');
    await ev(() => { drwClearSel(); }); const vb = await tiles.nth(1).boundingBox(); await w.mouse.move(vb.x + vb.width / 2, vb.y + vb.height / 2); await w.mouse.down(); await w.mouse.move(vb.x + vb.width / 2 + 60, vb.y + vb.height / 2 + 30, { steps: 8 }); await sleep(150);
    const gh = await ev(() => { const e = document.querySelector('.cdr-ghost'); return e ? { svg: !!e.querySelector('svg'), img: !!e.querySelector('img') } : null; });
    ok(gh && (gh.svg || gh.img), 'dragging a song shows a song ghost (not a folder)', gh); await w.mouse.up(); await sleep(200);
    await tiles.nth(0).dblclick(); await sleep(600);
    ok(await ev(a => S.cur === a, P.a), 'double-click plays the song');

    console.log('Soundboard folder'); await ev(() => { const o = document.querySelector('#errpop'); if (o) o.remove(); }); await ev(async () => { S.prefs.plugins = { ...(S.prefs.plugins || {}), soundboard: true }; await tpDesktop.soundboard.call('enable', true); });
    await ev(l => drwGo(l), L('~m.sb')); await sleep(400);
    ok(await ev(() => document.querySelectorAll('#cdrgrid .cdr-a').length) === 0, 'it starts empty');
    const src = await ev(async c => { const wav = new Uint8Array(44 + 800); wav.set([82, 73, 70, 70, 36, 3, 0, 0, 87, 65, 86, 69, 102, 109, 116, 32, 16, 0, 0, 0, 1, 0, 1, 0, 64, 31, 0, 0, 128, 62, 0, 0, 2, 0, 16, 0, 100, 97, 116, 97, 0, 3, 0, 0]);
      await drwDrop([new File([wav], 'Test Kick.wav', { type: 'audio/wav' })], col(c), '~m.sb'); await new Promise(r => setTimeout(r, 1200));
      const D = drwOf(col(c)), u = D.ups.find(x => x.name === 'Test Kick.wav'); return u ? u.src : null; }, P.c);
    ok(!!src, 'an audio file dropped there is kept as a drawer file');
    const lib = await ev(() => tpDesktop.soundboard.call('lib:load'));
    const sounds = lib ? (lib.presets || []).flatMap(p => p.sounds || []) : [];
    ok(sounds.some(s => s.drw === src && /Test Kick/.test(s.name)), 'and it is registered on the Soundboard', sounds.map(s => s.name));
    await sleep(300); await shot('drawer2-soundboard');
    ok(await ev(() => document.querySelectorAll('#cdrgrid .cdr-a').length) === 1, 'the folder shows the sound');
    await ev(c => { const D = drwOf(col(c)); window.__n = D.ups.length; drwChanged(col(c)); }, P.c); await sleep(800);
    const lib2 = await ev(() => tpDesktop.soundboard.call('lib:load'));
    ok((lib2.presets || []).flatMap(p => p.sounds || []).filter(s => s.drw === src).length === 1, 'syncing again does not add it twice');
  } catch (e) { fails++; console.log('  FAIL (error) ' + (e.stack || e)); }
  ok(errs.length === 0, 'no page errors', errs);
  console.log(`\n${passes} passed, ${fails} failed`); await app.close().catch(() => { }); process.exit(fails ? 1 : 0);
})();
