// Test fixture: a fresh app data folder (used as COMPASS_CFG / XDG_CONFIG_HOME, "Tamed Player" inside) that holds, made through the app's own
// functions in a real Electron run against an empty folder:
//   - one album project, "Fixture Album", with 3 songs (tiny generated WAVs: Intro, Second Song, Outro);
//   - a cover picture (a generated 600 px PNG), no cover art yet;
//   - one CD design (its Printer CD100 sheets) and one vinyl design.
// Use it from a suite:   process.env.COMPASS_CFG = process.env.COMPASS_CFG || await require('./make-fixture').fresh();
// fresh() builds the base once per TMPDIR (a few seconds), then returns a new COPY, so every suite may change its own.
// Run by hand:  xvfb-run -a node desktop/test/make-fixture.js [folder]   (prints the folder)
const path = require('path'), fs = require('fs'), os = require('os');
const D = path.join(__dirname, '..'), EXE = process.env.ELECTRON || path.join(D, 'node_modules/electron/dist/electron');
const sleep = ms => new Promise(r => setTimeout(r, ms));
function wav(hz, secs = 20, sr = 8000) { const n = Math.round(secs * sr), b = Buffer.alloc(44 + n * 2); b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(sr, 24); b.writeUInt32LE(sr * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40); for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(Math.sin(i / sr * hz * 2 * Math.PI) * 9000), 44 + i * 2); return b; }

async function build(dir) {
  const { _electron } = require(process.env.PLAYWRIGHT || 'playwright');
  fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(path.join(dir, 'Tamed Player'), { recursive: true });
  const app = await _electron.launch({ executablePath: EXE, args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', D], cwd: D, env: { ...process.env, XDG_CONFIG_HOME: dir } });
  try {
    const w = await app.firstWindow(); await w.setViewportSize({ width: 1500, height: 950 }).catch(() => { }); await sleep(6000);
    const B64 = [440, 550, 660].map(h => wav(h).toString('base64'));
    const r = await w.evaluate(async b64 => {
      const t = ms => new Promise(r => setTimeout(r, ms)), blob = (s, ty) => new Blob([Uint8Array.from(atob(s), c => c.charCodeAt(0))], { type: ty });
      const c = newProject('Fixture Album'); c.type = 'album'; c.artists = ['June']; S.cols = S.cols.filter(x => x.example); /* examples stay (the app adds them back); the fixture project goes first, so cdList()[0] is it */
      const names = ['Intro', 'Second Song', 'Outro'];
      for (let i = 0; i < 3; i++) { const f = new File([blob(b64[i], 'audio/wav')], names[i] + '.wav', { type: 'audio/wav' }), tr = newTrack(f, names[i]); tr.dur = 20; await DB.put(tr.id, f); srcs[tr.id] = URL.createObjectURL(f); S.tracks.push(tr); c.tracks.push(tr.id); }
      const cv = document.createElement('canvas'); cv.width = cv.height = 600; const x = cv.getContext('2d'), g = x.createLinearGradient(0, 0, 600, 600); g.addColorStop(0, '#d84a2a'); g.addColorStop(1, '#2a4ad8'); x.fillStyle = g; x.fillRect(0, 0, 600, 600);
      x.fillStyle = '#fff'; x.font = 'bold 90px Arial'; x.fillText('FIXTURE', 90, 330);
      await addCover(c, await new Promise(r => cv.toBlob(r, 'image/png')));
      S.prefs.drwStyle = 'artist'; /* a returning user: the folder style picker (first use of the drawer) has been answered */
      S.cols.unshift(c); save(); await t(300);
      cdDesign(c); cdOpenTab(c.id, true); await t(500); /* the CD design, then a vinyl tab (its design) */
      if (!vinHas(c)) vinylOf(c); cdOpenTab(c.id, false); S.cd.home = false; /* open on the editor, not the Creator's home screen */ await t(500); save(); saveSoon(); await t(2500);
      return { id: c.id, tracks: c.tracks.length, cover: !!c.cover, cd: !!(S.cd.designs && S.cd.designs[c.id]), vinyl: vinHas(c), art: artHas(c) };
    }, B64);
    if (!(r.tracks === 3 && r.cover && r.cd && r.vinyl)) throw new Error('fixture incomplete: ' + JSON.stringify(r));
    await sleep(1500); return r;
  } finally { await app.close().catch(() => { }); }
}
const base = () => path.join(process.env.TMPDIR || os.tmpdir(), 'mt-fixture-base');
async function fresh() {
  const b = base(); if (!fs.existsSync(path.join(b, '.done'))) { await build(b); fs.writeFileSync(path.join(b, '.done'), '1'); }
  const d = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'mt-cfg-')); fs.cpSync(b, d, { recursive: true, preserveTimestamps: true }); fs.rmSync(path.join(d, '.done'), { force: true }); return d;
}
module.exports = { fresh, build };
if (require.main === module) (async () => { const d = process.argv[2] || (await fresh()); if (process.argv[2]) { const r = await build(d); console.log(JSON.stringify(r)); } console.log(d); })().catch(e => { console.error(e); process.exit(1); });
