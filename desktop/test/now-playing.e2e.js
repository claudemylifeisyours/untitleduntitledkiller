// The Now Playing card end to end in the real Electron app: Simple / Advanced (from the card's ⋯ menu and Settings, remembered across a restart), the
// tracklist that opens under the card (live queue order, current song marked, click to play, animated), the go-to-project key that replaced the
// equalizer key (the equalizer stays in the ⋯ menu), the CD deck drawer (pick a project to play it), Pop out (disabled until the next installer),
// reduced motion, no key without an icon or label in light and dark, and no page errors.
// Run (Linux):  xvfb-run -a node desktop/test/now-playing.e2e.js
// Env: ELECTRON, PLAYWRIGHT, COMPASS_CFG (a copy of an app data folder, used as XDG_CONFIG_HOME). Build first: cd desktop && node make-page.js
const path = require('path');
const { _electron } = require(process.env.PLAYWRIGHT || 'playwright');
const D = path.join(__dirname, '..'), sleep = ms => new Promise(r => setTimeout(r, ms));
const EXE = process.env.ELECTRON || path.join(D, 'node_modules/electron/dist/electron');
let fails = 0, passes = 0; const ok = (cond, what, info) => { if (cond) { passes++; console.log('  ok  ' + what); } else { fails++; console.log('  FAIL ' + what + (info !== undefined ? '  ' + JSON.stringify(info).slice(0, 600) : '')); } };
function wav(hz, secs = 20, sr = 8000) { const n = Math.round(secs * sr), b = Buffer.alloc(44 + n * 2); b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(sr, 24); b.writeUInt32LE(sr * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40); for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(Math.sin(i / sr * hz * 2 * Math.PI) * 9000), 44 + i * 2); return b; }

(async () => {
  if (!process.env.COMPASS_CFG) process.env.COMPASS_CFG = await require('./make-fixture').fresh();
  const launch = () => _electron.launch({ executablePath: EXE, args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', D], cwd: D, env: { ...process.env, XDG_CONFIG_HOME: process.env.COMPASS_CFG } });
  let app = await launch(); const errs = []; let w = await app.firstWindow(); w.on('pageerror', e => errs.push(String(e.stack || e.message).slice(0, 400)));
  await w.setViewportSize({ width: 1500, height: 950 }).catch(() => { }); await sleep(6000);
  const ev = (f, a) => w.evaluate(f, a);
  const q = s => ev(s => !!document.querySelector(s), s), rect = sel => ev(s => { const e = document.querySelector(s); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; }, sel);
  const mode = () => ev(() => ({ pref: S.prefs.npMode || 'advanced', simple: document.querySelector('#dwisl').classList.contains('simple') }));
  try {
    const B64 = [440, 550, 660].map(h => wav(h).toString('base64'));
    const P = await ev(async b64 => { const blob = s => new Blob([Uint8Array.from(atob(s), c => c.charCodeAt(0))], { type: 'audio/wav' }), out = {};
      const mk = async (c, t, s) => { const f = new File([blob(s)], t + '.wav', { type: 'audio/wav' }), tr = newTrack(f, t); tr.dur = 20; await DB.put(tr.id, f); srcs[tr.id] = URL.createObjectURL(f); S.tracks.push(tr); c.tracks.push(tr.id); out[t] = tr.id; };
      const a = newProject('Night Drive'); a.artists = ['June']; await mk(a, 'Intro', b64[0]); await mk(a, 'Second Song', b64[1]); await mk(a, 'City Lights', b64[2]); const b = newProject('Bonus Disc'); b.artists = ['June']; await mk(b, 'Alt Take', b64[2]); await mk(b, 'B Side', b64[0]);
      S.cols.unshift(a, b); out.a = a.id; out.b = b.id; S.prefs.theme = 'dark'; S.prefs.skin = 'dk'; S.prefs.dwPlace = 'side'; S.prefs.island = true; S.prefs.reduceMotion = false; delete S.prefs.npMode; delete S.prefs.dwCard; S.cd.lock = false; applyPrefs(); save(); S.view = 'library'; refresh(); return out; }, B64);
    await sleep(800);
    await ev(async P => { UI.playColId = P.a; S.queue = []; const c = col(P.a); playTrack(c.tracks[1], c.tracks.slice()); await new Promise(r => setTimeout(r, 900)); }, P);
    await ev(() => dwExp(true)); await sleep(700);

    console.log('Advanced is the default card');
    ok(await q('#dwisl.open .dwi-x') && !(await mode()).simple && (await mode()).pref === 'advanced', 'the card opens as Advanced', await mode());
    ok(await ev(() => ['pb-shuf', 'rep', 'pb-queue', 'dw-goto', 'dw-viz', 'dw-list', 'dw-deck', 'hub-devs'].every(a => !!document.querySelector(`#dwisl [data-act="${a}"]`)) && !!document.querySelector('#dwisl .dwi-vol')), 'Advanced has volume, shuffle, repeat, queue, go-to-project, CD visualizer, tracklist, CD deck and Devices');
    ok(!(await q('#dwisl [data-act="eq"]')), 'the sliders (equalizer) key is gone from the card');
    const adv = await rect('#dwisl'); ok(Math.abs(adv.w - 520) < 4, 'Advanced is 520 wide', adv);

    console.log('Equalizer is in the ⋯ menu');
    await w.locator('#dwisl .dwi-dots').click(); await sleep(400);
    ok(await ev(() => { const t = [...document.querySelectorAll('#ctx .ctx-i')].map(b => b.textContent.trim()); return ['Simple', 'Advanced', 'Equalizer', 'Pop out', 'Show the tracklist', 'Open the CD deck'].every(x => t.some(y => y.startsWith(x))); }), 'the ⋯ menu has Simple, Advanced, Equalizer, Pop out, the tracklist and the CD deck');
    const po = await ev(() => { const b = [...document.querySelectorAll('#ctx .ctx-i')].find(x => /^Pop out/.test(x.textContent.trim())); return b && { dis: b.disabled, tip: b.title }; });
    ok(po && po.dis && po.tip === 'Needs the next installer', 'Pop out is disabled and says it needs the next installer', po);
    await w.locator('#ctx [data-act="dw-eq"]').click(); await sleep(600);
    ok(await ev(() => document.querySelector('#eqpop').classList.contains('open') && document.querySelector('#eqpop').offsetHeight > 100), 'Equalizer opens from the ⋯ menu (the player bar has its own key when the island is off)');
    await ev(() => { UI.eqOpen = false; document.querySelector('#eqpop').classList.remove('open'); });

    console.log('Simple / Advanced from the ⋯ menu');
    await w.locator('#dwisl .dwi-dots').click(); await sleep(400); await w.locator('#ctx [data-act="dw-mode"][data-k="simple"]').click(); await sleep(1000);
    let m = await mode(); ok(m.simple && m.pref === 'simple', 'Simple from the ⋯ menu', m);
    ok(await ev(() => ['.dwi-cov', '.dwi-tt b', '.dwi-bar', '[data-act="prev"]', '[data-act="toggle"]', '[data-act="next"]', '[data-act="dw-list"]', '[data-act="dw-goto"]', '[data-act="dw-menu"]'].every(s => !!document.querySelector('#dwisl ' + s))), 'Simple has cover, title, progress, prev/play/next, the tracklist key and the go-to-project key');
    ok(!(await q('#dwisl .dwi-vol')) && !(await q('#dwisl [data-act="pb-shuf"]')), 'Simple leaves out volume, shuffle and the rest');
    const sm = await rect('#dwisl'); ok(sm.w < 420 && sm.w > 330 && sm.h < adv.h + 5, 'Simple is a compact card', sm);
    await ev(() => { S.prefs.theme = 'light'; applyPrefs(); }); await sleep(300);
    ok(await ev(() => { const r = [...document.querySelectorAll('#dwisl button')].filter(b => b.offsetWidth); return r.length > 5 && r.every(b => (b.querySelector('svg path') && b.querySelector('svg path').getAttribute('d')) || b.textContent.trim()); }), 'every key on the Simple card has an icon or a label (light)');
    await ev(() => { S.prefs.theme = 'dark'; applyPrefs(); }); await sleep(300);
    ok(await ev(() => [...document.querySelectorAll('#dwisl button')].filter(b => b.offsetWidth).every(b => (b.querySelector('svg path') && b.querySelector('svg path').getAttribute('d')) || b.textContent.trim())), 'every key on the Simple card has an icon or a label (dark)');
    await w.locator('#dwisl [data-act="toggle"]').click(); await sleep(400); const pl = await ev(() => !!S.playing); await w.locator('#dwisl [data-act="toggle"]').click(); await sleep(400);
    ok(pl !== await ev(() => !!S.playing), 'play and pause work on the Simple card');

    console.log('The setting in Settings, remembered');
    await ev(() => { S.view = 'settings'; refresh(); }); await sleep(700);
    ok(await ev(() => /Now Playing card/.test(document.querySelector('#main').textContent) && !!document.querySelector('#main [data-act="pref-npmode"][data-k="simple"].on')), 'Settings has a Now Playing card row showing Simple');
    await w.locator('#main [data-act="pref-npmode"][data-k="advanced"]').click(); await sleep(1000);
    ok(await ev(() => (S.prefs.npMode || 'advanced') === 'advanced'), 'Advanced from Settings (the click outside folds the card; the choice is kept)');
    await w.locator('#main [data-act="pref-npmode"][data-k="simple"]').click(); await sleep(1000);
    ok(await ev(() => S.prefs.npMode === 'simple' && !!document.querySelector('#main [data-act="pref-npmode"][data-k="simple"].on')), 'Simple from Settings, and the row shows it');
    await ev(() => { saveFlush(); }); await sleep(500); await app.close(); app = await launch(); w = await app.firstWindow(); w.on('pageerror', e => errs.push(String(e.stack || e.message).slice(0, 400))); await w.setViewportSize({ width: 1500, height: 950 }).catch(() => { }); await sleep(6000);
    ok(await ev(() => S.prefs.npMode === 'simple'), 'Simple is remembered after a restart');
    await ev(async P => { S.view = 'library'; S.prefs.island = true; refresh(); UI.playColId = P.a; const c = col(P.a); S.queue = []; playTrack(c.tracks[1], c.tracks.slice()); await new Promise(r => setTimeout(r, 900)); dwExp(true); }, P); await sleep(800);
    ok((await mode()).simple, 'and the card opens as Simple');

    console.log('The tracklist');
    const t0 = await rect('#dwisl'); await ev(() => document.querySelector('#dwisl [data-act="dw-list"]').click());
    await sleep(120); const tMid = await rect('#dwisl'); await sleep(1100); const t1 = await rect('#dwisl');
    ok(t1.h > t0.h + 100, 'the tracklist opens under the card', { t0, t1 });
    ok(tMid.h > t0.h && tMid.h < t1.h, 'and it animates open (the card is mid-height 120 ms in)', { mid: tMid.h, from: t0.h, to: t1.h });
    ok(await ev(() => document.querySelectorAll('#dwisl .dwi-tr').length === 3 && document.querySelector('#dwisl .dwi-tr.cur .tt b').textContent === 'Second Song'), 'it lists the three songs and marks the playing one');
    const cur = await ev(() => { const r = document.querySelector('#dwisl .dwi-tr.cur'), l = document.querySelector('#dwisl .dwi-list').getBoundingClientRect(), b = r.getBoundingClientRect(); return { bg: getComputedStyle(r).backgroundColor, other: getComputedStyle(document.querySelector('#dwisl .dwi-tr:not(.cur)')).backgroundColor, inView: b.top >= l.top && b.bottom <= l.bottom }; });
    ok(cur.bg !== cur.other && cur.inView, 'the playing song is highlighted and in view', cur);
    await w.locator('#dwisl .dwi-tr', { hasText: 'City Lights' }).click(); await sleep(700);
    ok(await ev(P => S.cur === col(P.a).tracks[2] && document.querySelector('#dwisl .dwi-tr.cur .tt b').textContent === 'City Lights', P), 'clicking a song plays it and the highlight moves');
    await ev(() => { S.queue = [...S.queue].reverse(); dwIslPaint(); });
    ok(await ev(() => [...document.querySelectorAll('#dwisl .dwi-tr .tt b')].map(b => b.textContent).join() === S.queue.map(id => dispTitle(trk(id))).join()), 'the list follows the live queue order');
    await w.locator('#dwisl [data-act="dw-list"]').click(); await sleep(1100);
    const t2 = await rect('#dwisl'); ok(Math.abs(t2.h - t0.h) < 3, 'the key closes it again', { t0, t2 });

    console.log('Go to the project');
    await ev(() => { S.view = 'library'; refresh(); }); await sleep(500);
    await w.locator('#dwisl [data-act="dw-goto"]').click(); await sleep(700);
    ok(await ev(P => S.view === 'collection' && S.colId === P.a, P), 'the go-to-project key opens the project that is playing');

    console.log('Advanced again: tracklist and CD deck together');
    await ev(() => dwSetMode('advanced')); await sleep(1100);
    ok(!(await mode()).simple && (await rect('#dwisl')).w > 500, 'back to Advanced');
    await w.locator('#dwisl [data-act="dw-deck"]').click(); await sleep(1200);
    const dk = await ev(() => ({ n: document.querySelectorAll('#dwisl .dwi-dc').length, want: dwDeckCols(dwProj()).length, h: document.querySelector('#dwisl .dwi-deck').offsetHeight, art: [...document.querySelectorAll('#dwisl .dwi-dc .dsk')].filter(d => /url\(|gradient/.test(d.style.backgroundImage)).length, cur: document.querySelector('#dwisl .dwi-dc.cur .nm') && document.querySelector('#dwisl .dwi-dc.cur .nm').textContent }));
    ok(dk.n >= 3 && dk.n === dk.want && dk.h > 60 && dk.art === dk.n && dk.cur === 'Night Drive', 'the CD deck slides out with a disc for each project, the playing one marked', dk);
    await ev(() => { S.prefs.theme = 'light'; applyPrefs(); }); await sleep(300);
    ok(await ev(() => [...document.querySelectorAll('#dwisl button')].filter(b => b.offsetWidth).every(b => (b.querySelector('svg path') && b.querySelector('svg path').getAttribute('d')) || b.textContent.trim() || b.querySelector('.nm'))), 'every key on the Advanced card and deck has an icon or a label (light)');
    await ev(() => { S.prefs.theme = 'dark'; applyPrefs(); });
    await w.locator('#dwisl .dwi-dc', { hasText: 'Bonus Disc' }).click(); await sleep(900);
    ok(await ev(P => col(P.b).tracks.includes(S.cur) && UI.playColId === P.b && S.playing, P), 'picking a disc plays that project');
    ok(await ev(() => document.querySelector('#dwisl .dwi-dc.cur .nm').textContent === 'Bonus Disc'), 'the deck marks the new disc');
    await w.locator('#dwisl [data-act="dw-list"]').click(); await sleep(1100);
    ok(await ev(() => document.querySelectorAll('#dwisl .dwi-tr').length === 2 && document.querySelector('#dwisl .dwi-lh b').textContent === 'Bonus Disc'), 'the tracklist now shows the picked project');
    await w.locator('#dwisl [data-act="dw-deck"]').click(); await sleep(1100);
    ok(await ev(() => document.querySelector('#dwisl .dwi-deck').getBoundingClientRect().height < 2 || document.querySelector('#dwisl .dwi-dkw').getBoundingClientRect().height < 2), 'the key closes the deck');
    const inWin = await rect('#dwisl'); ok(inWin.y >= 0 && inWin.y + inWin.h <= 950, 'the card stays inside the window', inWin);

    console.log('Reduced motion');
    await ev(() => { S.prefs.reduceMotion = true; applyPrefs(); }); await sleep(200);
    ok(await ev(() => parseFloat(getComputedStyle(document.querySelector('#dwisl .dwi-lw')).transitionDuration) < 0.01), 'with Reduce animations on, the tracklist and deck do not animate');
    await ev(() => { S.prefs.reduceMotion = false; applyPrefs(); });

    ok(errs.length === 0, 'no page errors', errs);
  } catch (e) { fails++; console.log('  FAIL test crashed: ' + (e && e.stack || e)); }
  console.log(`\n${passes} passed, ${fails} failed`); await app.close().catch(() => { }); process.exit(fails ? 1 : 0);
})();
