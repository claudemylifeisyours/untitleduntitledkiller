// The Showcase window in the real Electron app: the part of the song (its highlighted window moves as a whole when dragged, a click outside it jumps it there,
// the From time can be typed, the mouse wheel moves it 1 s or 5 s with Shift, over the waveform and over the time, and the page does not scroll), the last
// choices kept across opens and a restart (song, its start, length, size, resolution, quality; the pictures' views, background, shadow, size, resolution,
// format and folder or zip), the pictures saved as one folder ("<Project> - CD showcase") in the chosen place, and one sound at a time: the Showcase preview,
// the main player, a message's song, a video's sound and an audio player with controls stop each other (a muted video does not).
// Run (Linux):  xvfb-run -a -s "-screen 0 1600x1000x24" node desktop/test/showcase-window.e2e.js      Build first: cd desktop && node make-page.js
// Env: ELECTRON, PLAYWRIGHT, COMPASS_CFG, SHOTS (folder for light and dark screenshots)
const path = require('path'), fs = require('fs');
const { _electron } = require(process.env.PLAYWRIGHT || 'playwright');
const D = path.join(__dirname, '..'), SHOTS = process.env.SHOTS || '', sleep = ms => new Promise(r => setTimeout(r, ms));
const EXE = process.env.ELECTRON || path.join(D, 'node_modules/electron/dist/electron');
let fails = 0, passes = 0; const ok = (cond, what, info) => { if (cond) { passes++; console.log('  ok  ' + what); } else { fails++; console.log('  FAIL ' + what + (info !== undefined ? '  ' + JSON.stringify(info) : '')); } };
const launch = async () => { const app = await _electron.launch({ executablePath: EXE, args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required', D], cwd: D, env: { ...process.env, XDG_CONFIG_HOME: process.env.COMPASS_CFG } });
  const w = await app.firstWindow(), errs = []; w.on('pageerror', e => errs.push(String(e.stack || e.message).slice(0, 300))); await w.setViewportSize({ width: 1400, height: 900 }).catch(() => { }); await sleep(6000); return { app, w, errs }; };
(async () => {
  if (!process.env.COMPASS_CFG) process.env.COMPASS_CFG = await require('./make-fixture').fresh();
  let { app, w, errs } = await launch(), outDir = null;
  const ev = (f, a) => w.evaluate(f, a), wait = async (f, ms = 20000, a) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await ev(f, a).catch(() => false)) return true; await sleep(200); } return false; };
  const shot = async n => { if (!SHOTS) return; fs.mkdirSync(SHOTS, { recursive: true }); for (const t of ['dark', 'light']) { await ev(t => { S.prefs.theme = t; applyPrefs(); }, t); await sleep(400); await w.screenshot({ path: path.join(SHOTS, n + '-' + t + '.png') }); } await ev(() => { S.prefs.theme = 'dark'; applyPrefs(); }); };
  const open3d = async id => ev(async id => { S.view = 'cd'; refresh(); await new Promise(r => setTimeout(r, 600)); cdOpenTab(id, false); await new Promise(r => setTimeout(r, 1200)); cdPaintTex(true); openViewer('case'); for (let i = 0; i < 60 && !(UI.vw && typeof C3 !== 'undefined' && C3); i++) await new Promise(r => setTimeout(r, 150)); await new Promise(r => setTimeout(r, 2000)); }, id);
  const from = () => ev(() => ({ v: document.querySelector('#shw-from').value, s: +document.querySelector('#shw-wave').getAttribute('aria-valuenow'), at: document.querySelector('#shw-at').textContent }));
  const startOf = () => ev(() => +document.querySelector('#shw-wave').getAttribute('aria-valuenow'));
  try {
    /* a 2-minute song in the fixture's project, so the part has room to move */
    const id = await ev(async () => { const c = cdList().find(x => S.cols.includes(x) && !x.example && cdOk(x) && S.cd.designs && S.cd.designs[x.id]); if (!c) return null;
      const sr = 8000, n = sr * 120, b = new ArrayBuffer(44 + n * 2), v = new DataView(b), wr = (o, s) => [...s].forEach((ch, i) => v.setUint8(o + i, ch.charCodeAt(0)));
      wr(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); wr(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, sr, true); v.setUint32(28, sr * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); wr(36, 'data'); v.setUint32(40, n * 2, true);
      for (let i = 0; i < n; i++) v.setInt16(44 + i * 2, Math.round(Math.sin(i / sr * 330 * 2 * Math.PI) * 8000 * (0.3 + 0.7 * Math.abs(Math.sin(i / sr / 3)))), true);
      const f = new File([b], 'Long Song.wav', { type: 'audio/wav' }), tr = newTrack(f, 'Long Song'); tr.dur = 120; await DB.put(tr.id, f); srcs[tr.id] = URL.createObjectURL(f); S.tracks.push(tr); c.tracks.push(tr.id); delete S.cd.vidSet; delete S.cd.shotSet; delete S.prefs.showDir; save(); saveNow && saveNow(); return c.id; });
    ok(!!id, 'a project with a CD and a 2-minute song', id); if (!id) throw new Error('no project');
    await open3d(id); ok(await ev(() => !!(UI.vw && C3)), 'the 3D viewer is open');
    await ev(() => { window.__ex = exportShowcase(); }); ok(await wait(() => !!document.querySelector('#showdlg #shw-song')), 'Showcase opens');
    const li = await ev(() => { const s = document.querySelector('#shw-song'), o = [...s.options].find(o => o.textContent === 'Long Song'); s.value = o.value; s.dispatchEvent(new Event('change')); return o.value; });
    ok(await wait(() => !document.querySelector('#shw-wavebox').hidden && !!document.querySelector('#shw-from').value), 'the Long Song shows its waveform and the From time');
    await ev(() => document.querySelector('#showdlg #shw-dur button[data-k="15"]').click());
    let f0 = await from(); ok(f0.v === '0:00' && /to 0:15 of 2:00/.test(f0.at), 'it starts at 0:00: From 0:00 to 0:15 of 2:00', f0);
    const box = await ev(() => { const r = document.querySelector('#shw-wave').getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; }), X = s => box.x + box.w * s / 120, Y = box.y + box.h / 2;
    /* drag: grab the middle of the window (7.5 s) and slide it 30 s: the whole window moves, the start goes to 30 s (not to where the pointer is) */
    await w.mouse.move(X(7.5), Y); await w.mouse.down(); for (let i = 1; i <= 10; i++) { await w.mouse.move(X(7.5 + i * 3), Y); await sleep(30); } await w.mouse.up();
    let s1 = await startOf(); ok(Math.abs(s1 - 30) <= 1, 'dragging the highlight moves the whole window: grabbed at 7.5 s, moved 30 s, it starts at 0:30', s1);
    f0 = await from(); ok(f0.v === '0:30' || f0.v === '0:29' || f0.v === '0:31', 'the From time follows', f0);
    /* grabbing near its end does not pin the start to the pointer either */
    await w.mouse.move(X(43), Y); await w.mouse.down(); await w.mouse.move(X(53), Y, { steps: 5 }); await w.mouse.up(); s1 = await startOf(); ok(Math.abs(s1 - 40) <= 1, 'grabbed near its end and moved 10 s: it starts at 0:40', s1);
    /* a click outside the window: it jumps there (starting at the click) */
    await w.mouse.click(X(90), Y); s1 = await startOf(); ok(Math.abs(s1 - 90) <= 1, 'a click outside the highlight starts it there (1:30)', s1);
    await w.mouse.click(X(119), Y); s1 = await startOf(); ok(Math.abs(s1 - 105) <= 0.6, 'near the end it stops where the part still fits (1:45 for 15 s of 2:00)', s1);
    await shot('w1-window');
    /* typing the time */
    const type = async v => { await w.click('#shw-from', { clickCount: 3 }); await w.keyboard.type(v); await w.keyboard.press('Enter'); await sleep(250); return from(); };
    let t = await type('1:05'); ok(t.v === '1:05' && t.s === 65 && /to 1:20/.test(t.at), 'typing 1:05 moves the part to 1:05–1:20', t);
    t = await type('42'); ok(t.v === '0:42' && t.s === 42, 'typing 42 (seconds) works too', t);
    t = await type('9:99'); ok(t.s === 105 && t.v === '1:45', 'a time past the end is held to the song length minus the part (1:45)', t);
    t = await type('abc'); ok(t.s === 105 && t.v === '1:45', 'something that is not a time is put back', t);
    await w.click('#shw-from', { clickCount: 3 }); await w.keyboard.type('0:2'); await sleep(250); t = await from(); ok(t.s === 2, 'the part moves while typing', t); await w.keyboard.type('0'); await sleep(250); t = await from(); ok(t.s === 20, 'and again (0:20)', t); await w.keyboard.press('Tab'); await sleep(200);
    /* the wheel: 1 s a notch, Shift 5 s, smooth, and the page does not scroll */
    const scr = () => ev(() => { const d = document.querySelector('#showdlg'); return [d.scrollTop, document.querySelector('#showdlg > div').scrollTop, document.scrollingElement.scrollTop]; });
    await w.mouse.move(X(60), Y); const sc0 = await scr();
    await w.mouse.wheel(0, -100); await sleep(60); const mid = await ev(() => ({ s: +document.querySelector('#shw-wave').getAttribute('aria-valuenow') })); await sleep(500); s1 = await startOf(); ok(s1 === 21, 'wheel up over the waveform: 1 s later (0:21)', s1);
    await w.mouse.wheel(0, 100); await w.mouse.wheel(0, 100); await sleep(500); s1 = await startOf(); ok(s1 === 19, 'two notches down: 2 s earlier (0:19)', s1);
    await w.keyboard.down('Shift'); await w.mouse.wheel(0, -100); await w.keyboard.up('Shift'); await sleep(500); s1 = await startOf(); ok(s1 === 24, 'Shift + wheel: 5 s (0:24)', s1);
    await ev(() => { const cv = document.querySelector('#shw-wave'); for (let i = 0; i < 8; i++) cv.dispatchEvent(new WheelEvent('wheel', { deltaY: -12, bubbles: true, cancelable: true })); }); await sleep(500); s1 = await startOf(); ok(s1 === 25, 'small touchpad moves add up to one step', s1);
    ok(JSON.stringify(await scr()) === JSON.stringify(sc0), 'the page and the window did not scroll', [sc0, await scr()]);
    const glides = await ev(async () => { const cv = document.querySelector('#shw-wave'), seen = []; cv.dispatchEvent(new WheelEvent('wheel', { deltaY: -100, bubbles: true, cancelable: true })); for (let i = 0; i < 6; i++) { await new Promise(r => requestAnimationFrame(r)); seen.push(cv.toDataURL().length); } return new Set(seen).size; });
    ok(glides >= 3, 'the highlight glides to its new place over a few frames', glides); s1 = await startOf(); ok(s1 === 26, '(one more second: 0:26)', s1);
    const fb = await ev(() => { const r = document.querySelector('#shw-from').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
    await w.mouse.move(fb.x, fb.y); await w.mouse.wheel(0, -100); await sleep(400); s1 = await startOf(); ok(s1 === 27, 'the wheel over the time field works the same (0:27)', s1);
    await w.keyboard.down('Shift'); await w.mouse.wheel(0, 100); await w.keyboard.up('Shift'); await sleep(400); s1 = await startOf(); ok(s1 === 22, 'Shift + wheel down over the time field: 5 s earlier (0:22)', s1);
    /* one sound at a time: the main player, the Showcase preview, a message's song, a video's sound, an audio player with controls */
    const snd = () => ev(() => ({ main: players.some(p => !p.paused), sp: S.playing, show: document.querySelector('#shw-play') ? document.querySelector('#shw-play').textContent : null, ma: !MA.a.paused, vid: window.__vid ? !__vid.paused : null, ctl: window.__ctl ? !__ctl.paused : null, mute: window.__mute ? !__mute.paused : null }));
    await ev(() => { const t = S.tracks.find(x => x.title === 'Long Song'); playTrack(t.id); }); ok(await wait(() => players.some(p => !p.paused) && S.playing), 'the main player plays');
    await ev(() => document.querySelector('#shw-play').click()); await sleep(500); let z = await snd(); ok(z.show === 'Stop' && !z.main && !z.sp, 'Play this part: the main player pauses (and shows Play)', z);
    await sleep(800); z = await snd(); ok(z.show === 'Stop' && !z.main, 'and it stays paused while the preview plays', z);
    await ev(() => { const t = S.tracks.find(x => x.title === 'Intro'); MA.a.src = srcs[t.id]; MA.a.play(); }); await sleep(600); z = await snd(); ok(z.ma && z.show === 'Play this part' && !z.main, 'a message\'s song starts: the Showcase preview stops', z);
    await ev(() => { const t = S.tracks.find(x => x.title === 'Outro'), v = window.__vid = document.createElement('video'); v.controls = true; v.src = srcs[t.id]; v.style.cssText = 'position:fixed;left:0;bottom:0;width:80px;height:40px;z-index:99999'; document.body.appendChild(v); v.play(); }); await sleep(600); z = await snd(); ok(z.vid && !z.ma && !z.main, 'a video with sound starts: the message\'s song stops', z);
    await ev(() => { const t = S.tracks.find(x => x.title === 'Second Song'), a = window.__ctl = document.createElement('audio'); a.controls = true; a.src = srcs[t.id]; document.body.appendChild(a); a.dispatchEvent(new Event('play')); HTMLMediaElement.prototype.play.call(a); }); await sleep(600); z = await snd(); ok(z.ctl && !z.vid, 'an audio player with controls starts: the video stops', z);
    await ev(() => { const t = S.tracks.find(x => x.title === 'Intro'), v = window.__mute = document.createElement('video'); v.muted = true; v.src = srcs[t.id]; document.body.appendChild(v); v.play(); }); await sleep(600); z = await snd(); ok(z.mute && z.ctl, 'a muted video does not stop anything', z);
    await ev(() => toggle()); await sleep(700); z = await snd(); ok(z.main && z.sp && !z.ctl && !z.vid && !z.ma && z.show === 'Play this part', 'Play on the main player stops all of them', z);
    await ev(() => document.querySelector('#shw-play').click()); await sleep(500); z = await snd(); ok(!z.main && z.show === 'Stop', 'the preview again pauses the main player', z);
    await ev(() => document.querySelector('#shw-play').click()); await sleep(1200); z = await snd(); ok(!z.main && !z.sp && z.show === 'Play this part', 'stopping the preview does not start the main player again by itself', z);
    ok(await ev(() => { const L = ONE.log.slice(-12); return ['main', 'show'].every(k => L.includes(k)) && L.some(k => /^media/.test(k)); }), 'every source went through the one guard', await ev(() => ONE.log.slice(-12)));
    await ev(() => { [window.__vid, window.__ctl, window.__mute].forEach(v => { if (v) { v.pause(); v.remove(); } }); MA.a.pause(); });
    /* the last choices are kept: video tab */
    await w.click('#shw-size button:has-text("9:16")'); await w.click('#shw-res button:has-text("720p")'); await w.click('#shw-q button:has-text("High")'); await ev(() => document.querySelector('#showdlg #shw-mode button[data-k="shots"]').click());
    ok(await ev(() => document.querySelector('#shw-size .armed').dataset.k === '16:9' && document.querySelector('#shw-res .armed').dataset.k === '1080'), 'the Screenshots tab has its own size and resolution');
    await ev(() => { const q = s => document.querySelector('#showdlg ' + s); q('#shw-kinds').querySelectorAll('button[data-k]').forEach(b => { if (b.classList.contains('armed') !== ['front', 'hero', 'disc'].includes(b.dataset.k)) b.click(); }); q('#shw-bg button[data-k="solid"]').click(); const i = q('#shw-bgc'); i.value = '#336699'; i.dispatchEvent(new Event('input')); q('#shw-shadow button[data-k="off"]').click(); q('#shw-size button[data-k="1:1"]').click(); q('#shw-res button[data-k="720"]').click(); q('#shw-fmt button[data-k="jpg"]').click(); q('#shw-out button[data-k="zip"]').click(); q('#shw-out button[data-k="files"]').click(); });
    const lab = await ev(() => ({ out: [...document.querySelectorAll('#shw-out button')].map(b => b.textContent), dir: document.querySelector('#shw-dirrow').hidden ? null : document.querySelector('#shw-dir').textContent }));
    ok(lab.out.join() === 'A folder,One .zip' && /^Downloads › Fixture Album - CD showcase$/.test(lab.dir || ''), 'Save as: A folder (in Downloads › "<Project> - CD showcase") or One .zip', lab); await shot('w2-shots-folder');
    await ev(() => document.querySelector('#shw-cancel').click()); await sleep(800);
    const kept = await ev(() => ({ v: S.cd.vidSet, s: S.cd.shotSet }));
    ok(kept.v && kept.v.dur === 15 && kept.v.ratio === '9:16' && kept.v.res === 720 && kept.v.q === 'high' && kept.v.songs && kept.v.starts && Math.abs(Object.values(kept.v.starts).pop() - 22) < .2, 'closing keeps the video choices (length, size, resolution, quality, song and its start)', kept.v);
    ok(kept.s && kept.s.sel.join() === 'front,hero,disc' && kept.s.bg === 'solid' && kept.s.bgc === '#336699' && kept.s.shadow === false && kept.s.ratio === '1:1' && kept.s.res === 720 && kept.s.fmt === 'jpg' && kept.s.out === 'files', 'and the pictures choices', kept.s);
    await ev(() => { saveNow(); }); await sleep(800); await app.close(); ({ app, w, errs } = await launch());
    ok(await wait(() => typeof exportShowcase === 'function' && !!cdList().length), 'the app starts again');
    await open3d(id); await ev(() => { window.__ex = exportShowcase(); }); ok(await wait(() => !!document.querySelector('#showdlg #shw-song') && !document.querySelector('#shw-wavebox').hidden, 30000), 'after a restart, Showcase opens with the song read again');
    const r1 = await ev(() => { const q = s => document.querySelector('#showdlg ' + s); return { song: q('#shw-song').selectedOptions[0].textContent, from: q('#shw-from').value, dur: q('#shw-dur .armed').dataset.k, size: q('#shw-size .armed').dataset.k, res: q('#shw-res .armed').dataset.k, q: q('#shw-q .armed').dataset.k }; });
    ok(r1.song === 'Long Song' && r1.from === '0:22' && r1.dur === '15' && r1.size === '9:16' && r1.res === '720' && r1.q === 'high', 'after a restart: the same song from 0:22, 15 s, 9:16, 720p, High', r1); await shot('w3-restored');
    await ev(() => document.querySelector('#showdlg #shw-mode button[data-k="shots"]').click());
    const r2 = await ev(() => { const q = s => document.querySelector('#showdlg ' + s); return { sel: [...q('#shw-kinds').querySelectorAll('button.armed[data-k]')].map(b => b.dataset.k).join(), bg: q('#shw-bg .armed').dataset.k, bgc: q('#shw-bgc') && q('#shw-bgc').value, sh: q('#shw-shadow .armed').dataset.k, size: q('#shw-size .armed').dataset.k, res: q('#shw-res .armed').dataset.k, fmt: q('#shw-fmt .armed').dataset.k, out: q('#shw-out .armed').dataset.k }; });
    ok(r2.sel === 'front,hero,disc' && r2.bg === 'solid' && r2.bgc === '#336699' && r2.sh === 'off' && r2.size === '1:1' && r2.res === '720' && r2.fmt === 'jpg' && r2.out === 'files', 'and the Screenshots tab as it was left', r2);
    /* pictures as one folder, in the chosen place */
    outDir = await ev(async () => { const d = pjoin(await tpDesktop.pdir.def(), 'showcase-test-' + Date.now()); S.prefs.showDir = d; UI.noReveal = true; UI.keepShots = false; return d; }); fs.mkdirSync(outDir, { recursive: true });
    await ev(() => { const q = s => document.querySelector('#showdlg ' + s); q('#shw-fmt button[data-k="png"]').click(); q('#shw-out button[data-k="files"]').click(); });
    ok(/showcase-test-\d+ › Fixture Album - CD showcase$/.test(await ev(() => document.querySelector('#shw-dir').textContent)), 'Save in names the chosen place and the folder');
    await ev(() => { UI.lastShotDir = null; document.querySelector('#showdlg #shw-go').click(); }); ok(await wait(() => !!UI.lastShotDir, 240000), 'the pictures are rendered and saved');
    const want = path.join(outDir, 'Fixture Album - CD showcase'), got = fs.existsSync(want) ? fs.readdirSync(want).sort() : null;
    ok(got && got.join('|') === ['Fixture Album - CD angled.png', 'Fixture Album - CD disc alone.png', 'Fixture Album - CD front.png'].join('|'), 'one folder "Fixture Album - CD showcase" holds the 3 pictures', got);
    ok(got && got.every(f => fs.statSync(path.join(want, f)).size > 2000), 'each is a real picture');
    ok(fs.readdirSync(outDir).length === 1, 'nothing else was put next to the folder', fs.readdirSync(outDir));
    await ev(() => { UI.lastShotDir = null; window.__ex = exportShowcase('shots'); }); await wait(() => !!document.querySelector('#showdlg #shw-go')); await ev(() => document.querySelector('#showdlg #shw-go').click()); ok(await wait(() => !!UI.lastShotDir, 240000), 'exporting again');
    ok(fs.existsSync(path.join(outDir, 'Fixture Album - CD showcase (2)')) && fs.readdirSync(path.join(outDir, 'Fixture Album - CD showcase (2)')).length === 3, 'goes into a new folder "… (2)"; the first one is untouched', fs.readdirSync(outDir));
    const tst = await ev(() => [...document.querySelectorAll('.toast, #toast')].map(t => t.textContent).join(' | ')); ok(/in the folder "Fixture Album - CD showcase \(2\)"/.test(tst), 'the message names the folder', tst);
  } catch (e) { fails++; console.log('  FAIL threw', e && e.stack || e); }
  if (outDir) fs.rmSync(outDir, { recursive: true, force: true });
  ok(!errs.length, 'no page errors', errs); console.log(passes + ' passed, ' + fails + ' failed'); await app.close().catch(() => { }); process.exit(fails ? 1 : 0);
})();
