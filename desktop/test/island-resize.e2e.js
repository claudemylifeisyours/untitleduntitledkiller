// The minimized island's top-edge handle: drag up makes the whole island bigger (1 to 1.8), drag down gives it back, the size is saved and restored, double-click resets it, and it always stays inside the page area.
// Run: xvfb-run -a -s "-screen 0 1600x1000x24" node desktop/test/island-resize.e2e.js   Env: COMPASS_CFG, ELECTRON, PLAYWRIGHT
const path = require('path');
const { _electron } = require(process.env.PLAYWRIGHT || 'playwright');
const D = path.join(__dirname, '..'), sleep = ms => new Promise(r => setTimeout(r, ms));
const EXE = process.env.ELECTRON || path.join(D, 'node_modules/electron/dist/electron');
let fails = 0, passes = 0; const ok = (c, what, info) => { if (c) { passes++; console.log('  ok  ' + what); } else { fails++; console.log('  FAIL ' + what + (info !== undefined ? '  ' + JSON.stringify(info) : '')); } };
function wav(hz, secs = 30, sr = 8000) { const n = Math.round(secs * sr), b = Buffer.alloc(44 + n * 2); b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(sr, 24); b.writeUInt32LE(sr * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40); for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(Math.sin(i / sr * hz * 2 * Math.PI) * 9000), 44 + i * 2); return b; }
(async () => {
  if (!process.env.COMPASS_CFG) process.env.COMPASS_CFG = await require('./make-fixture').fresh();
  const app = await _electron.launch({ executablePath: EXE, args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', D], cwd: D, env: { ...process.env, XDG_CONFIG_HOME: process.env.COMPASS_CFG } });
  const errs = []; const w = await app.firstWindow(); w.on('pageerror', e => errs.push(String(e.stack || e.message).slice(0, 400))); await sleep(6000);
  const ev = (f, a) => w.evaluate(f, a);
  await app.evaluate(({ BrowserWindow }) => { const x = BrowserWindow.getAllWindows()[0]; x.setMinimumSize(300, 300); x.setContentSize(1500, 950); }); await sleep(1500);
  const tone = async t => { await ev(t => { S.prefs.theme = t; S.prefs.skin = 'crystal'; applyPrefs(); }, t); await sleep(500); };
  const box = () => ev(() => { const e = document.querySelector('#dwisl'); if (!e) return null; const r = e.getBoundingClientRect(), m = document.querySelector('#main').getBoundingClientRect(), c = e.querySelector('.dwi-cov'), cr = c && c.getBoundingClientRect(), pr = e.querySelector('.dwi-pr'); return { x: r.x, y: r.y, w: r.width, h: r.height, r: r.right, b: r.bottom, ow: e.offsetWidth, oh: e.offsetHeight, mainL: m.left, cw: cr ? cr.width : 0, prw: pr ? pr.getBoundingClientRect().width : 0, k: +getComputedStyle(e.querySelector('.dwi-top')).zoom, pref: S.prefs.dwIslK, IW: innerWidth, IH: innerHeight }; });
  const drag = async (dy) => { const r = await box(), x = r.x + r.w / 2, y = r.y + 3; await w.mouse.move(x, y); await w.mouse.down(); await w.mouse.move(x, y + dy / 2, { steps: 4 }); await w.mouse.move(x, y + dy, { steps: 4 }); await w.mouse.up(); await sleep(500); };
  try {
    const B64 = [440, 550].map(h => wav(h).toString('base64'));
    const P = await ev(async b64 => { const blob = s => new Blob([Uint8Array.from(atob(s), c => c.charCodeAt(0))], { type: 'audio/wav' }); try { obClose('skip'); } catch (e) { }
      const a = newProject('Night Drive'); a.artists = ['June']; const out = {};
      for (const [i, t] of ['Intro', 'Second Song'].entries()) { const f = new File([blob(b64[i])], t + '.wav', { type: 'audio/wav' }), tr = newTrack(f, t); tr.dur = 30; await DB.put(tr.id, f); srcs[tr.id] = URL.createObjectURL(f); a.tracks.push(tr); out[t] = tr.id; }
      S.cols.unshift(a); out.a = a.id; S.prefs.dwPlace = 'side'; S.prefs.island = true; delete S.prefs.dwCard; delete S.prefs.dwW; delete S.prefs.dwIslK; delete S.prefs.dwSpot; delete S.prefs.dwMin; applyPrefs(); save(); refresh(); return out; }, B64);
    await sleep(800);
    await ev(async P => { UI.playColId = P.a; playTrack(P['Second Song'], col(P.a).tracks.slice()); await new Promise(r => setTimeout(r, 900)); }, P);
    for (const T of ['dark', 'light']) {
      await tone(T); console.log('\n== ' + T);
      await ev(() => { delete S.prefs.dwIslK; delete S.prefs.dwSpot; delete S.prefs.dwMin; save(); dwIslPaint(); }); await sleep(600);
      const b0 = await box();
      ok(b0 && b0.k === 1 && !b0.pref, 'default size is 1.0', b0);
      const hz = await ev(() => { const z = document.querySelector('#dwisl .dwi-rz'), r = z && z.getBoundingClientRect(); return r && { h: r.height, cur: getComputedStyle(z).cursor, top: r.top - document.querySelector('#dwisl').getBoundingClientRect().top }; });
      ok(hz && hz.h >= 5 && hz.h <= 8 && hz.cur === 'ns-resize' && hz.top <= 0.5, 'a thin ns-resize hit zone along the top edge', hz);
      await drag(-40); const b1 = await box();
      ok(b1.k > 1.2 && b1.k <= 1.8 && b1.h > b0.h * 1.2, 'dragging the top edge up makes the whole island bigger', { b0, b1 });
      ok(Math.abs(b1.w / b0.w - b1.h / b0.h) < .05 && b1.cw > b0.cw * 1.15 && b1.prw > b0.prw * 1.1, 'width, height, cover and waveform all grow together', { b0, b1 });
      ok(Math.abs(b1.b - b0.b) <= 1 && Math.abs(b1.y - (b0.y - (b1.h - b0.h))) <= 2, 'the bottom stays put, the top edge moves up', { b0, b1 });
      ok(b1.x >= b1.mainL && b1.r <= b1.IW && b1.y >= 0 && b1.b <= b1.IH, 'stays inside the page area, not over the sidebar', b1);
      ok(Math.abs(b1.ow - b1.w) <= 1 && Math.abs(b1.oh - b1.h) <= 1, 'offsetWidth and the rect agree', b1);
      ok(Math.abs((b1.x + b1.w / 2) - (b0.x + b0.w / 2)) <= 2 || b1.x === b1.mainL + 8, 'still centred where it was', { b0, b1 });
      ok(Math.abs(b1.pref - b1.k) < .02, 'the size is saved in S.prefs.dwIslK', b1);
      await drag(-600); const b2 = await box();
      ok(b2.k <= 1.8 && b2.k > b1.k && b2.x >= b2.mainL && b2.y >= 0, 'a huge drag stops at the 1.8 limit and still fits', b2);
      await drag(+25); const b3 = await box();
      ok(b3.k < b2.k && b3.h < b2.h, 'dragging down makes it smaller again', { b2, b3 });
      await drag(+600); const b4 = await box();
      ok(b4.k === 1 && Math.abs(b4.h - b0.h) <= 1 && !b4.pref, 'dragging all the way down is back to 1.0', b4);
      await drag(-30); const b5 = await box(); const sv = b5.pref;
      await ev(() => { dwIslPaint(); dwIslPlace(); }); await sleep(300); const b6 = await box(); ok(sv > 1 && Math.abs(b6.k - sv) < .02, 'the size is restored on a repaint', { sv, b6 });
      await ev(() => { document.querySelector('#dwisl .dwi-rz').dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true })); }); await sleep(400); const b7 = await box();
      ok(b7.k === 1 && !b7.pref && Math.abs(b7.h - b0.h) <= 1, 'double-click on the handle resets to 1.0', b7);
      await drag(-30); const k8 = (await box()).k;
      const mv0 = await box(); const cv = await ev(() => { const r = document.querySelector('#dwisl .dwi-cov').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }); await w.mouse.move(cv.x, cv.y); await w.mouse.down(); await w.mouse.move(cv.x + 150, cv.y - 150, { steps: 8 }); await w.mouse.up(); await sleep(500);
      const mv1 = await box(); ok(Math.abs(mv1.k - k8) < .01 && Math.hypot(mv1.x - mv0.x, mv1.y - mv0.y) > 50 && mv1.x >= mv1.mainL, 'dragging the island by its body still moves it, size kept', { mv0, mv1 });
      await ev(() => { delete S.prefs.dwMin; S.prefs.dwSpot = 'tl'; save(); dwIslPlace(); }); await sleep(400); const tl = await box();
      ok(tl.x >= tl.mainL && tl.y >= 0 && tl.k === k8, 'a snap spot keeps the size and the page area', tl);
      await ev(() => { S.prefs.dwSpot = 'br'; save(); dwIslPlace(); }); await sleep(400); const br = await box(); ok(br.r <= br.IW && br.b <= br.IH, 'the bottom right spot fits too', br);
      await app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows()[0].setContentSize(1000, 700); }); await sleep(1200);
      await ev(() => { S.prefs.dwIslK = 1.8; delete S.prefs.dwSpot; save(); dwIslPlace(); }); await sleep(500); const sm = await box();
      ok(sm.x >= sm.mainL && sm.r <= sm.IW && sm.b <= sm.IH, 'a small window: the biggest size is cut to fit the page area', sm);
      await app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows()[0].setContentSize(1500, 950); }); await sleep(1200);
      await ev(() => { delete S.prefs.dwIslK; delete S.prefs.dwSpot; save(); dwIslPlace(); }); await sleep(300);
      await ev(() => { S.prefs.dwIslK = 1.5; save(); dwExp(true); }); await sleep(900); const op = await box(); ok(op.k === 1 && !(await ev(() => !!document.querySelector('#dwisl.open .dwi-rz') && getComputedStyle(document.querySelector('#dwisl .dwi-rz')).display !== 'none')), 'the open card is not scaled and has no handle', op);
      await ev(() => { dwExp(false); delete S.prefs.dwIslK; save(); dwIslPlace(); }); await sleep(500);
    }
    ok(errs.length === 0, 'no page errors', errs);
  } catch (e) { fails++; console.log('  FAIL test crashed: ' + (e && e.stack || e)); }
  console.log(`\n${passes} passed, ${fails} failed`); await app.close().catch(() => { }); process.exit(fails ? 1 : 0);
})();
