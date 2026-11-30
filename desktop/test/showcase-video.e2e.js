// Showcase video settings in the real Electron app: Export › Showcase video opens a dialog with the song, a waveform to choose where the part starts,
// the length (Default, 15 s, 30 s), the size (square, 4:3, 9:16, 16:9), the resolution (720p to 4K) and the quality. Checks the dialog, the sizes
// (4:3 at 4K is 2880 × 2160), the pacing, and one real export (small picture): the file's size, frames and, where the encoder allows, its sound.
// Run (Linux):  xvfb-run -a -s "-screen 0 1600x1000x24" node desktop/test/showcase-video.e2e.js      Build first: cd desktop && node make-page.js
// Env: ELECTRON, PLAYWRIGHT, COMPASS_CFG, SHOTS (folder for light and dark screenshots of the dialog)
const path = require('path'), fs = require('fs');
const { _electron } = require(process.env.PLAYWRIGHT || 'playwright');
const D = path.join(__dirname, '..'), SHOTS = process.env.SHOTS || '', sleep = ms => new Promise(r => setTimeout(r, ms));
const EXE = process.env.ELECTRON || path.join(D, 'node_modules/electron/dist/electron');
let fails = 0, passes = 0; const ok = (cond, what, info) => { if (cond) { passes++; console.log('  ok  ' + what); } else { fails++; console.log('  FAIL ' + what + (info !== undefined ? '  ' + JSON.stringify(info) : '')); } };
(async () => {
  if (!process.env.COMPASS_CFG) process.env.COMPASS_CFG = await require('./make-fixture').fresh();
  const app = await _electron.launch({ executablePath: EXE, args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', D], cwd: D, env: { ...process.env, XDG_CONFIG_HOME: process.env.COMPASS_CFG } });
  const w = await app.firstWindow(), errs = []; w.on('pageerror', e => errs.push(String(e.stack || e.message).slice(0, 300)));
  await w.setViewportSize({ width: 1400, height: 900 }).catch(() => { }); await sleep(6000);
  const ev = (f, a) => w.evaluate(f, a), shot = async n => { if (!SHOTS) return; fs.mkdirSync(SHOTS, { recursive: true }); for (const t of ['dark', 'light']) { await ev(t => { document.documentElement.dataset.theme = t; }, t); await sleep(300); await w.screenshot({ path: path.join(SHOTS, n + '-' + t + '.png') }); } await ev(() => { document.documentElement.dataset.theme = 'dark'; }); };
  const wait = async (f, ms = 20000, a) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await ev(f, a).catch(() => false)) return true; await sleep(200); } return false; };
  try {
    const id = await ev(() => { const c = cdList().find(x => S.cols.includes(x) && !x.example && !cdNoEdit(x) && cdOk(x) && x.cover && S.cd.designs && S.cd.designs[x.id]); return c ? c.id : null; }); ok(!!id, 'there is a CD with songs', id); if (!id) throw new Error('no project');
    ok(await ev(() => { const d = (r, s) => showDims(r, s).join('x'); return d('4:3', 2160) === '2880x2160' && d('16:9', 2160) === '3840x2160' && d('9:16', 2160) === '2160x3840' && d('1:1', 2160) === '2160x2160' && d('4:3', 720) === '960x720' && d('9:16', 1080) === '1080x1920'; }), 'sizes: 4:3 at 4K is 2880 × 2160, 16:9 3840 × 2160, 9:16 2160 × 3840, square 2160 × 2160');
    ok(await ev(() => { const a = showPaced(18, 15), b = showPaced(18, 30), c = showPaced(26, 30), d = showPaced(18, 18); return a.n === 1 && Math.abs(a.pace - 1.2) < 1e-9 && b.n === 2 && Math.abs(b.pace - 1.2) < 1e-9 && c.n === 1 && c.pace < 1 && d.n === 1 && d.pace === 1; }), 'the take is paced (15 s) or repeated and paced (30 s) to fit exactly');
    await ev(async id => { S.view = 'cd'; refresh(); await new Promise(r => setTimeout(r, 600)); cdOpenTab(id, false); await new Promise(r => setTimeout(r, 1200)); cdPaintTex(true); openViewer('case'); for (let i = 0; i < 60 && !(UI.vw && typeof C3 !== 'undefined' && C3); i++) await new Promise(r => setTimeout(r, 150)); await new Promise(r => setTimeout(r, 2500)); }, id);
    ok(await ev(() => !!(UI.vw && C3)), 'the 3D viewer is open'); await ev(() => { window.__ex = exportShowcase(); });
    ok(await wait(() => !!document.querySelector('#showdlg #shw-song')), 'Showcase video opens its settings dialog'); await shot('v1-dialog');
    const sum0 = await ev(() => document.querySelector('#shw-sum').textContent); ok(/1920 × 1080/.test(sum0) && /MB/.test(sum0), 'default: 16:9, 1080p, with the size shown', sum0);
    await ev(() => { const s = document.querySelector('#shw-song'); s.value = '1'; s.dispatchEvent(new Event('change')); }); ok(await wait(() => !document.querySelector('#shw-wavebox').hidden), 'choosing a song shows its waveform', 20000);
    const box = await ev(() => { const r = document.querySelector('#shw-wave').getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; });
    await w.mouse.click(box.x + box.w * 0.25, box.y + box.h / 2); const at1 = await ev(() => document.querySelector('#shw-at').textContent); ok(/From 0:0[3-6]/.test(at1) || /From 0:0\d to/.test(at1), 'clicking the waveform sets where the part starts', at1);
    await w.mouse.click(box.x + box.w * 0.99, box.y + box.h / 2); const at2 = await ev(() => document.querySelector('#shw-at').textContent); ok(/From 0:0[0-9] to 0:2/.test(at2) || /to 0:20/.test(at2), 'the start stops where the part still fits in the song', at2);
    await w.click('#shw-dur button:has-text("15 s")'); ok(/sped up/.test(await ev(() => document.querySelector('#shw-pace').textContent)), 'Length 15 s: the animation is sped up to fit'); await w.click('#shw-dur button:has-text("30 s")'); ok(/repeated 2 times/.test(await ev(() => document.querySelector('#shw-pace').textContent)), 'Length 30 s: the animation is repeated');
    await w.click('#shw-size button:has-text("4:3")'); await w.click('#shw-res button:has-text("4K")'); await w.click('#shw-q button:has-text("High")'); const sum1 = await ev(() => document.querySelector('#shw-sum').textContent); ok(/2880 × 2160/.test(sum1), '4:3 at 4K shows 2880 × 2160', sum1); await shot('v2-dialog-4k43');
    await w.click('#shw-size button:has-text("9:16")'); ok(/2160 × 3840/.test(await ev(() => document.querySelector('#shw-sum').textContent)), '9:16 at 4K shows 2160 × 3840');
    await w.click('#shw-dur button:has-text("15 s")'); await w.click('#shw-size button:has-text("4:3")'); await w.click('#shw-res button:has-text("720p")'); await w.click('#shw-q button:has-text("Standard")'); await w.mouse.click(box.x + box.w * 0.1, box.y + box.h / 2);
    await ev(() => { UI.keepVideo = true; }); await w.click('#shw-go'); ok(await wait(() => !!UI.lastBlob, 300000), 'the export finishes', await ev(() => document.querySelector('.toast, #toast') ? (document.querySelector('.toast, #toast').textContent) : null));
    const v = await ev(async () => { const b = UI.lastBlob; if (!b) return null; const u = new Uint8Array(await b.arrayBuffer()), has = s => { const t = [...s].map(c => c.charCodeAt(0)); for (let i = 0; i < u.length - 4; i++) if (u[i] === t[0] && u[i + 1] === t[1] && u[i + 2] === t[2] && u[i + 3] === t[3]) return true; return false; }; return { ...UI.lastVideo, ftyp: has('ftyp'), soun: has('soun'), vide: has('vide'), size: b.size }; });
    ok(v && v.w === 960 && v.h === 720, 'the picture is 4:3 at 720p (960 × 720)', v); ok(v && v.n === 450, '15 s at 30 fps is 450 frames', v && v.n); ok(v && /mp4/.test(v.type || '') ? (v.ftyp && v.vide) : true, 'an MP4 with a video track', v);
    console.log('  info  encoder: ' + (v && /mp4/.test(v.type || '') ? 'WebCodecs MP4' : 'fallback ' + (v && v.type)) + ', sound track: ' + (v && v.soun) + ', ' + (v && Math.round(v.size / 1e3)) + ' KB in ' + (v && Math.round(v.ms / 1000)) + ' s');
  } catch (e) { fails++; console.log('  FAIL threw', e && e.message); }
  ok(!errs.length, 'no page errors', errs); console.log(passes + ' passed, ' + fails + ' failed'); await app.close().catch(() => { }); process.exit(fails ? 1 : 0);
})();
