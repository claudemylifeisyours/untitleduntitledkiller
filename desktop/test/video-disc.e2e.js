// Alexis 0.4 › Video Disc, end to end in the real Electron app:
//  the Video Disc lists videos like songs (number, small picture, name, length, "Music video · <song>" when linked, a ⋯ key),
//  a video opens in the built-in window over the main area (never full screen) and the player bar drives it (play/pause,
//  seek, back/forward 10 seconds, volume); closing the window stops it; a song closes it and a video pauses the song;
//  Link to a track / Unlink / Rename / Export from the ⋯ menu (Export first); a linked song shows "has a video" and its
//  menu has Play music video; the web edit log's linkVideo / unlinkVideo / addVideo apply here.
// Run (Linux):  TMPDIR=/tmp/gbt xvfb-run -a node desktop/test/video-disc.e2e.js     Build first: cd desktop && node make-page.js
// Env: SHOTS (folder: the player in Crystal and Classic, light and dark), ELECTRON, PLAYWRIGHT, CLIP (a .webm video), SONG (a .wav).
const path = require('path'), fs = require('fs'), os = require('os');
const { _electron } = require(process.env.PLAYWRIGHT || 'playwright');
const D = path.join(__dirname, '..'), SHOTS = process.env.SHOTS || '', sleep = ms => new Promise(r => setTimeout(r, ms));
const EXE = process.env.ELECTRON || path.join(D, 'node_modules/electron/dist/electron');
const CFG = fs.mkdtempSync(path.join(os.tmpdir(), 'compass-vd-'));
const CLIP = fs.readFileSync(process.env.CLIP), SONG = fs.readFileSync(process.env.SONG);
let fails = 0, passes = 0; const ok = (cond, what, info) => { if (cond) { passes++; console.log('  ok  ' + what); } else { fails++; console.log('  FAIL ' + what + (info !== undefined ? '  ' + JSON.stringify(info).slice(0, 600) : '')); } };
const errs = [];
(async () => {
  const app = await _electron.launch({ executablePath: EXE, args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--force-device-scale-factor=1', '--autoplay-policy=no-user-gesture-required', D], cwd: D, env: { ...process.env, XDG_CONFIG_HOME: CFG } });
  const w = await app.firstWindow(); w.on('pageerror', e => errs.push(String(e.stack || e.message).slice(0, 500)));
  await w.setViewportSize({ width: 1400, height: 900 }).catch(() => { }); await sleep(6000);
  const ev = (f, a) => w.evaluate(f, a), until = async (f, a, ms = 8000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await ev(f, a).catch(() => false)) return true; await sleep(150); } return false; };
  try {
    await ev(() => { if (typeof OB !== 'undefined' && OB.on) obClose('skip'); S.ob = S.ob || 1; if (UI.modal) closeModal(); save(); }); await sleep(300);
    const CID = await ev(async ([song]) => { const c = newProject('Movie'); c.artists = ['sxteen ways']; c.tracks = []; for (const title of ['SMM', 'right now']) { const f = new File([Uint8Array.from(atob(song), x => x.charCodeAt(0))], title + '.wav', { type: 'audio/wav' }), t = newTrack(f, title); t.dur = 20; t.status = 'final'; t.ext = 'wav'; t.size = f.size; await DB.put(t.id, f); srcs[t.id] = URL.createObjectURL(f); S.tracks.push(t); c.tracks.push(t.id); }
      S.cols.push(c); save(); S.view = 'collection'; S.colId = c.id; refresh(); return c.id; }, [SONG.toString('base64')]); await sleep(700);
    await w.click('[data-act="cf-vdisc"]'); await sleep(300);
    const VD = await ev(cid => col(cid).discs.find(x => x.video).id, CID);
    ok(await ev(() => /Add video/.test(document.querySelector('[data-act="cf-vadd"]').textContent)), 'the Video Disc has an Add video key');
    await ev(async ([cid, d, b64]) => { const f = new File([Uint8Array.from(atob(b64), x => x.charCodeAt(0))], 'SMM (Official Video).webm', { type: 'video/webm' }); await cfAddVideos(cid, d, [f]); }, [CID, VD, CLIP.toString('base64')]); await sleep(600);
    /* drop onto the disc too */
    await ev(([d, b64]) => { const f = new File([Uint8Array.from(atob(b64), x => x.charCodeAt(0))], 'Studio cut.webm', { type: 'video/webm' }), dt = new DataTransfer(); dt.items.add(f); const el = document.querySelector(`#list .discol[data-disc="${d}"]`); el.dispatchEvent(new DragEvent('dragover', { dataTransfer: dt, bubbles: true, cancelable: true })); el.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true })); }, [VD, CLIP.toString('base64')]);
    ok(await until(cid => col(cid).tracks.filter(id => trk(id).video).length === 2, CID), 'dropping a video file on the Video Disc adds it');
    const [V1, V2] = await ev(cid => col(cid).tracks.filter(id => trk(id).video), CID), S1 = await ev(cid => col(cid).tracks.find(id => !trk(id).video), CID);
    ok(await until(() => document.querySelectorAll('#list .row.vrow').length === 2), 'videos list as rows on the Video Disc');
    ok(await ev(() => { const r = document.querySelector('#list .row.vrow'); return !!r.querySelector('.num') && !!r.querySelector('.vthumb') && /SMM \(Official Video\)/.test(r.querySelector('.meta b').textContent) && /0:30/.test(r.querySelector('.c-dur').textContent) && /Not linked to a track/.test(r.textContent) && !!r.querySelector('[data-act="vd-menu"]'); }), 'a row: number, picture, name, length, link line and a visible ⋯ key');
    ok(await until(v => !!trk(v).vthumb && !!document.querySelector('#list .vthumb.has'), V1, 15000), 'the small picture is taken from the video and kept on it (vthumb)');
    ok(await ev(cid => !playTracks(col(cid)).some(t => t.video) && !curListIds.some(id => trk(id).video), CID), 'videos never join album playback or the song queue');

    /* the ⋯ menu: Export first */
    await w.click(`#list .row.vrow[data-id="${V1}"] [data-act="vd-menu"]`); await sleep(300);
    const labels = await ev(() => [...document.querySelectorAll('#ctx .ctx-i')].map(x => x.textContent.trim()));
    ok(/^Export/.test(labels[0] || '') && labels.some(l => /^Rename/.test(l)) && labels.some(l => /Link to a track/.test(l)), 'the ⋯ menu: Export first, Rename, Link to a track', labels);
    await ev(() => closeCtx()); await w.click(`#list .row.vrow[data-id="${V2}"]`, { button: 'right' }); await sleep(300);
    ok(await ev(() => /^Export/.test((document.querySelector('#ctx .ctx-i') || {}).textContent.trim())), 'right-click opens the same menu');
    await ev(() => closeCtx());

    /* link */
    await ev(([v, s]) => act('vd-link', { dataset: { id: v, k: s } }), [V1, S1]); await sleep(400);
    ok(await ev(([v, s]) => trk(v).mvFor === s && /Music video · SMM/.test(document.querySelector(`#list .row.vrow[data-id="${v}"]`).textContent), [V1, S1]), 'Link to a track: stored on the video (mvFor) and shown as "Music video · SMM"');
    ok(await ev(s => /has a video/.test(document.querySelector(`#list .row[data-id="${s}"]`).textContent) && trackMenu(trk(s), true).some(x => x.label === 'Play music video'), S1), 'the song shows "has a video" and its menu has Play music video');
    await ev(([v, s]) => act('vd-link', { dataset: { id: v, k: s } }), [V2, S1]); await sleep(200);
    ok(await ev(([a, b, s]) => trk(b).mvFor === s && !trk(a).mvFor, [V1, V2, S1]), 'one music video per song: linking another replaces it');
    await ev(v => act('vd-unlink', { dataset: { id: v } }), V2); await ev(([v, s]) => act('vd-link', { dataset: { id: v, k: s } }), [V1, S1]); await sleep(200);
    ok(await ev(v => !trk(v).mvFor, V2), 'Unlink clears it');

    /* a song playing, then the video */
    await ev(s => playTrack(s), S1); await sleep(800);
    ok(await ev(() => S.playing && !audio.paused), 'a song plays');
    await w.click(`#list .row.vrow[data-id="${V1}"] .meta b`); await sleep(1200);
    ok(await ev(() => vpOn() && !VP.el.paused && VP.el.currentTime > 0), 'clicking the video opens the window and plays it');
    ok(await ev(() => !S.playing && audio.paused), 'opening the video paused the song');
    const g = await ev(() => { const r = VP.win.getBoundingClientRect(), m = $('#main').getBoundingClientRect(), b = $('#bar').getBoundingClientRect(), cs = getComputedStyle(VP.win); return { inMain: r.left >= m.left && r.right <= m.right + 1 && r.top >= m.top && r.bottom <= b.top, radius: parseFloat(cs.borderTopLeftRadius), border: cs.borderTopColor, x: !!VP.win.querySelector('[data-act="vp-close"]') }; });
    if (!g.inMain) { console.log(JSON.stringify(await ev(() => ({ w: VP.win.getBoundingClientRect(), m: $('#main').getBoundingClientRect(), b: $('#bar').getBoundingClientRect() })))); await w.screenshot({ path: '/tmp/claude-0/s/421452154752/scratchpad/vdw/dbg.png' }); }
    ok(g.inMain && g.radius >= 12 && g.border === 'rgb(61, 111, 209)' && g.x, 'the window sits over the main area, rounded, thin blue edge, with a close X', g);
    ok(await ev(() => { const v = VP.el; return !v.controls && v.disablePictureInPicture && /nofullscreen/.test(v.getAttribute('controlslist')); }), 'no browser controls, no picture-in-picture, no full-screen key');
    await w.dblclick('#vpwin video'); await sleep(400); await w.keyboard.press('F11'); await sleep(300);
    const fsr = await ev(async () => { let refused = false; try { await VP.el.requestFullscreen(); } catch (e) { refused = true; } return { refused, fs: !!document.fullscreenElement }; });
    ok(fsr.refused && !fsr.fs && await ev(() => !document.fullscreenElement && vpOn()), 'double-click, F11 and requestFullscreen never go full screen', fsr);
    await ev(() => { if (VP.el.paused) VP.el.play(); });
    ok(await ev(() => document.querySelector('#bar').classList.contains('vp-bar') && /SMM \(Official Video\)/.test(document.querySelector('#bar .now').textContent) && !!document.querySelector('#bar [data-act="vp-skip"][data-k="-10"]') && !!document.querySelector('#bar [data-act="vp-skip"][data-k="10"]')), 'the player bar shows the video with back 10 and forward 10');
    await w.click('#bar [data-act="toggle"]'); await sleep(300);
    ok(await ev(() => VP.el.paused && !S.playing), 'the bar\'s pause pauses the video (not the song)');
    await w.click('#bar [data-act="toggle"]'); await sleep(300);
    ok(await ev(() => !VP.el.paused), 'and play plays it again');
    const t0 = await ev(() => VP.el.currentTime); await w.click('#bar [data-act="vp-skip"][data-k="10"]'); await sleep(200);
    const t1 = await ev(() => VP.el.currentTime); ok(t1 - t0 >= 9, '+10 moves the video 10 seconds forward', { t0, t1 });
    await w.click('#bar [data-act="vp-skip"][data-k="-10"]'); await sleep(200);
    const t2 = await ev(() => VP.el.currentTime); ok(t1 - t2 >= 9, '−10 moves it back', { t1, t2 });
    const sk = await ev(() => { const r = document.querySelector('#bar [data-seek]').getBoundingClientRect(); return { x: r.left + r.width * .75, y: r.top + r.height / 2 }; }); await w.mouse.click(sk.x, sk.y); await sleep(300);
    const t3 = await ev(() => VP.el.currentTime / VP.el.duration); ok(t3 > .65 && t3 < .85, 'clicking the bar\'s strip seeks the video', t3);
    await ev(() => { const v = $('#vol'); v.value = '0.5'; v.dispatchEvent(new Event('input', { bubbles: true })); }); await sleep(200);
    ok(await ev(() => Math.abs(VP.el.volume - .25) < .02), 'the bar\'s volume sets the video volume', await ev(() => VP.el.volume));
    await ev(() => { const v = $('#vol'); v.value = '1'; v.dispatchEvent(new Event('input', { bubbles: true })); });
    await w.keyboard.press('Space'); await sleep(250); ok(await ev(() => VP.el.paused), 'Space pauses the video'); await w.keyboard.press('Space'); await sleep(250);
    if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await ev(() => { VP.el.pause(); VP.el.currentTime = 4; }); await sleep(500);
      for (const sk of ['crystal', 'classic']) for (const t of ['light', 'dark']) { await ev(([sk, t]) => { act('pref-skin', { dataset: { k: sk } }); S.prefs.theme = t; applyPrefs(); renderBar(); }, [sk, t]); await sleep(800); await w.screenshot({ path: path.join(SHOTS, `vd-player-${sk}-${t}.png`) }); }
      await ev(() => vpClose()); await sleep(300);
      for (const sk of ['crystal', 'classic']) for (const t of ['light', 'dark']) { await ev(([sk, t]) => { act('pref-skin', { dataset: { k: sk } }); S.prefs.theme = t; applyPrefs(); }, [sk, t]); await sleep(700); await ev(d => document.querySelector(`#list .discol[data-disc="${d}"]`).scrollIntoView({ block: 'center' }), VD); await sleep(300); await w.screenshot({ path: path.join(SHOTS, `vd-list-${sk}-${t}.png`) }); }
      await ev(() => { act('pref-skin', { dataset: { k: 'crystal' } }); S.prefs.theme = 'dark'; applyPrefs(); }); await ev(v => vpOpen(v), V1); await sleep(800); }

    /* a song closes the video */
    await ev(s => playTrack(s), S1); await sleep(600);
    ok(await ev(() => !vpOn() && !document.querySelector('#vpwin') && S.playing && !document.querySelector('#bar').classList.contains('vp-bar')), 'starting a song closes the video and the bar is the song\'s again');
    await ev(s => act('vp-mv', { dataset: { id: s } }), S1); await sleep(800);
    ok(await ev(v => vpOn() && VP.t.id === v && !S.playing, V1), 'Play music video opens the linked video (and pauses the song)');
    let vref = await ev(() => { window.__v = VP.el; return true; });
    await w.click('#vpwin [data-act="vp-close"]'); await sleep(300);
    ok(await ev(() => !vpOn() && !document.querySelector('#vpwin') && window.__v.paused && !window.__v.getAttribute('src')), 'the X closes the window and stops the video');
    await ev(v => vpOpen(v), V1); await sleep(500); await w.keyboard.press('Escape'); await sleep(300);
    ok(await ev(() => !vpOn()), 'Esc closes it too');

    /* rename and export */
    await ev(v => renameTrack(v), V2); await sleep(200); await w.keyboard.press('Control+a'); await w.keyboard.type('Studio cut (B-roll)'); await w.keyboard.press('Enter'); await sleep(300);
    ok(await ev(v => trk(v).title === 'Studio cut (B-roll)' && /Studio cut \(B-roll\)/.test(document.querySelector(`#list .row.vrow[data-id="${v}"]`).textContent), V2), 'Rename renames the video in place');
    const saved = await ev(async v => { let got = null; const use0 = claude.use; claude.use = async k => k === 'downloads' ? { save: async o => { got = { name: o.filename, size: o.data.size, type: o.data.type }; } } : use0(k); try { await vidExport(v); } finally { claude.use = use0; } return got; }, V1);
    ok(saved && saved.name === 'SMM (Official Video).webm' && saved.size === CLIP.length, 'Export saves the original file through the downloads path', saved);

    /* the web and iPhone edits */
    await ev(async ([v, s, cid]) => { await webEditApply(null, { op: 'linkVideo', trackId: v, songId: s }, { skip: new Set() }); await webEditApply(null, { op: 'unlinkVideo', trackId: (col(cid).tracks.find(id => trk(id).mvFor && id !== v)) || 'none' }, { skip: new Set() }); }, [V2, S1, CID]);
    ok(await ev(([a, b, s]) => trk(b).mvFor === s && !trk(a).mvFor, [V1, V2, S1]), 'linkVideo from the web applies (and replaces the old link); unlinkVideo too');
    await ev(async cid => { window.webDlWant = window.webDlWant || (() => {}); await webEditApply(null, { op: 'addVideo', colId: cid, discId: 'nope', track: { id: 'webvid1', title: 'Phone clip', ext: 'mp4', dur: 12, size: 1000, added: Date.now() } }, { skip: new Set() }); }, CID);
    ok(await ev(([cid, d]) => { const t = trk('webvid1'), c = col(cid); return !!t && t.video === 1 && c.tracks.includes('webvid1') && discOf(c, 'webvid1') === d; }, [CID, VD]), 'addVideo from the web puts the video on the project\'s Video Disc');
    ok(errs.length === 0, 'no page errors', errs);
  } catch (e) { ok(false, 'test crashed', String(e.stack || e)); }
  console.log(`\n${passes} passed, ${fails} FAIL`); await app.close().catch(() => { }); process.exit(fails ? 1 : 0);
})();
