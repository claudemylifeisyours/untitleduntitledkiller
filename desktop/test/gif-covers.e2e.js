// Animated GIF covers in the real Electron app: a GIF set as a cover stays the GIF in storage (GIF89a, 2 frames), every list and thumb shows a still,
// the cover of the playing album moves (album page, player bar), is still again after pause, with reduced motion and when another album plays,
// discs never move, and exports use a still PNG. Light and dark screenshots. The GIF is built here from bytes.
// Run: T=/tmp/rg-gif-$RANDOM; mkdir -p $T; TMPDIR=$T xvfb-run -a node desktop/test/make-fixture.js $T/fx; TMPDIR=$T COMPASS_CFG=$T/fx XDG_CONFIG_HOME=$T/fx xvfb-run -a -s "-screen 0 1600x1000x24" node desktop/test/gif-covers.e2e.js
// Env: ELECTRON, PLAYWRIGHT, COMPASS_CFG (fixture folder), SHOTS (screenshot folder, optional). Build first: cd desktop && node make-page.js
const path = require('path'), fs = require('fs');
const { _electron } = require(process.env.PLAYWRIGHT || 'playwright');
const D = path.join(__dirname, '..'), SHOTS = process.env.SHOTS || '', sleep = ms => new Promise(r => setTimeout(r, ms));
const EXE = process.env.ELECTRON || path.join(D, 'node_modules/electron/dist/electron');
let fails = 0; const ok = (cond, what, info) => { console.log((cond ? '  ok  ' : '  FAIL ') + what + (!cond && info !== undefined ? '  ' + JSON.stringify(info).slice(0, 300) : '')); if (!cond) fails++; };
/* a 2-frame GIF (red, blue; 100 ms each; 1x1 pixel, shown stretched) */
const frame = idx => [0x21, 0xf9, 0x04, 0x00, 0x0a, 0x00, 0x00, 0x00, 0x2c, 0, 0, 0, 0, 1, 0, 1, 0, 0, 0x02, 0x02, 0x44 | (idx << 3), 0x01, 0x00];
const GIF = [0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 1, 0, 1, 0, 0x80, 0, 0, 230, 40, 40, 40, 90, 240, 0x21, 0xff, 0x0b, ...Buffer.from('NETSCAPE2.0'), 0x03, 0x01, 0, 0, 0, ...frame(0), ...frame(1), 0x3b];
(async () => {
  if (!process.env.COMPASS_CFG) process.env.COMPASS_CFG = await require('./make-fixture').fresh();
  const app = await _electron.launch({ executablePath: EXE, args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', D], cwd: D, env: { ...process.env, XDG_CONFIG_HOME: process.env.COMPASS_CFG } });
  const w = await app.firstWindow(), errs = []; w.on('pageerror', e => errs.push(String(e.message).slice(0, 300))); await w.setViewportSize({ width: 1500, height: 900 }).catch(() => { }); await sleep(6000);
  const ev = (f, a) => w.evaluate(f, a), wait = (f, a, ms = 8000) => w.waitForFunction(f, a, { timeout: ms }).then(() => true).catch(() => false);
  const shot = async n => { if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await w.screenshot({ path: path.join(SHOTS, n + '.png') }); } };
  /* what a cover element shows: the file itself (on) or a still copy; sampled over time with element screenshots so a still never looks moving */
  const probe = async sel => { const s0 = await ev(sel => { const el = document.querySelector(sel); if (!el) return null; const u = el.tagName === 'IMG' ? el.getAttribute('src') : (/url\(["']?([^"')]+)/.exec(el.style.backgroundImage || '') || [])[1] || ''; return { on: !!el.dataset.gifon, file: u === srcs['art:' + S.cols.find(c => c.id === window.__gc).cover] }; }, sel);
    if (!s0) return null; const L = w.locator(sel).first(); let shots = []; for (let t = 0; t < (s0.on ? 5 : 1); t++) { shots = [await L.screenshot()]; for (const ms of [90, 130, 170, 110]) { await sleep(ms); shots.push(await L.screenshot()); } if (shots.some(x => !x.equals(shots[0]))) break; } return { ...s0, moves: shots.some(x => !x.equals(shots[0])) }; };
  try {
    const cid = await ev(async bytes => { const c = S.cols.find(x => !x.example && !isFolder(x) && x.tracks.length); if (!c) return null; window.__gc = c.id; S.prefs.theme = 'dark'; applyPrefs();
      await addCover(c, new Blob([new Uint8Array(bytes)], { type: 'image/gif' }), 'moving'); save(); S.view = 'collection'; S.colId = c.id; refresh(); return c.id; }, GIF);
    ok(!!cid, 'a project with songs takes the GIF as its cover');
    await sleep(1500);
    const st = await ev(async () => { const c = col(window.__gc), id = c.cover, b = await DB.get('art:' + id), h = new Uint8Array(await b.slice(0, 6).arrayBuffer()), all = new Uint8Array(await b.arrayBuffer()); let n = 0; for (let i = 0; i < all.length - 1; i++) if (all[i] === 0x21 && all[i + 1] === 0xf9) n++;
      const th = await DB.get('thumb:' + id), tb = th && new Uint8Array(await th.slice(0, 4).arrayBuffer()); return { head: String.fromCharCode(...h), frames: n, type: b.type, size: b.size, thumb: !!th, thumbPng: !!tb && tb[1] === 0x50 && tb[2] === 0x4e, art: artOf(c) === srcs['thumb:' + id], full: artFull(c) === srcs['art:' + id] }; });
    ok(st.head === 'GIF89a' && st.frames === 2 && st.size === GIF.length && st.type === 'image/gif', 'the stored cover file is still the GIF (GIF89a, 2 frames, same bytes)', st);
    ok(st.thumb && st.thumbPng && st.art && st.full, 'lists read a still first-frame thumb; the album page can reach the file', st);
    ok(await wait(() => !!document.querySelector('.bigcov[data-lodbig]')), 'the album page shows the cover');
    for (const scheme of ['dark', 'light']) {
      await ev(s => { S.prefs.theme = s; applyPrefs(); document.body.classList.remove('reduce-motion'); S.playing = false; playPaint(); }, scheme); await sleep(1500);
      let r = await probe('.bigcov');
      ok(r && !r.on && !r.file && !r.moves, scheme + ': not playing: the album page cover is a still (not the file, not moving)', r); await shot('desktop-gif-' + scheme + '-still');
      await ev(() => { const c = col(window.__gc); UI.playColId = c.id; S.cur = c.tracks[0]; S.playing = true; playPaint(); }); await sleep(1200);
      r = await probe('.bigcov'); ok(r && r.on && r.file && r.moves, scheme + ': playing: the album page cover is the GIF and moves', r);
      const bar = await ev(() => { const el = document.querySelector('#bar .now .cov[data-lodbig]'); return el ? { on: !!el.dataset.gifon } : null; }); ok(bar && bar.on, scheme + ': playing: the player bar cover is the GIF too', bar); await shot('desktop-gif-' + scheme + '-playing');
      await ev(() => { S.playing = false; playPaint(); }); await sleep(900); r = await probe('.bigcov'); ok(r && !r.on && !r.file && !r.moves, scheme + ': after pause the cover is still again', r);
      await ev(() => { S.playing = true; document.body.classList.add('reduce-motion'); playPaint(); }); await sleep(900); r = await probe('.bigcov'); ok(r && !r.on && !r.moves, scheme + ': reduce motion: playing but still', r);
      await ev(() => { document.body.classList.remove('reduce-motion'); let o = S.cols.find(x => x.id === 'gifother'); if (!o) { o = newProject('Other album'); o.id = 'gifother'; o.tracks = [col(window.__gc).tracks[1]]; S.cols.push(o); } UI.playColId = o.id; S.cur = o.tracks[0]; playPaint(); }); await sleep(900); r = await probe('.bigcov'); ok(r && !r.on && !r.moves, scheme + ': another album playing: this cover is still', r);
    }
    /* a disc / CD tile of the playing album never moves */
    await ev(() => { S.cols = S.cols.filter(x => x.id !== 'gifother'); });
    ok(await ev(() => { const c = col(window.__gc); UI.playColId = c.id; S.cur = c.tracks[0]; S.playing = true; const d = document.createElement('div'); d.className = 'cdf'; d.dataset.lodbig = srcs['thumb:' + c.cover]; d.dataset.lodb = '256'; d.style.backgroundImage = 'url("' + srcs['thumb:' + c.cover] + '")'; document.querySelector('#main').appendChild(d); gifSync(); const on = !!d.dataset.gifon; d.remove(); return !on; }), 'CD tiles and discs are kept out of the moving set');
    /* exports: a still PNG */
    const ex = await ev(async () => { const b = await DB.get('art:' + col(window.__gc).cover), s = await stillBlob(b), h = new Uint8Array(await s.slice(0, 4).arrayBuffer()); return { type: s.type, png: h[1] === 0x50 && h[2] === 0x4e && h[3] === 0x47 }; });
    ok(ex.png && ex.type === 'image/png', 'exports use a still PNG of the first frame', ex);
    ok(await ev(() => { const f = new File([new Uint8Array(16 * 1048576)], 'big.gif', { type: 'image/gif' }); return gifBig(f); }), 'a GIF over 15 MB is refused with a plain message');
    ok(!errs.length, 'no page errors', errs);
  } catch (e) { fails++; console.log('  FAIL exception ' + (e.stack || e)); }
  await app.close().catch(() => { }); console.log(fails ? fails + ' FAILED' : 'all passed'); process.exit(fails ? 1 : 0);
})();
