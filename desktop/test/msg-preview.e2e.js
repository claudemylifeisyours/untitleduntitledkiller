// Songs in Messages (owner, Dec 7): your own song goes whole with its link (the card shows without the address); a song of a Store album
// you BOUGHT goes as a preview of 30 seconds or less, "Preview · title · artist" and the Store link <api>/app#/album/<release>; and a received
// preview of an album you own offers the whole song. Real Electron app, no server.
// Run (Linux): TMPDIR=/tmp/gbt xvfb-run -a node desktop/test/msg-preview.e2e.js     (build first: cd desktop && node make-page.js)
const { _electron } = require(process.env.PLAYWRIGHT || 'playwright'); const fs = require('fs'), path = require('path'), os = require('os');
const W = path.join(__dirname, '..'), EXE = process.env.ELECTRON || path.join(W, 'node_modules/electron/dist/electron');
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'compass-mp-')), SHOTS = process.env.SHOTS || '';
const sleep = ms => new Promise(r => setTimeout(r, ms));
let fails = 0, passes = 0; const ok = (name, v, info) => { if (v) passes++; console.log((v ? 'PASS ' : 'FAIL ') + name + (!v && info !== undefined ? '  ' + JSON.stringify(info).slice(0, 600) : '')); if (!v) fails++; };
function wav(secs, sr = 8000) { const n = Math.round(secs * sr), b = Buffer.alloc(44 + n * 2); b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(sr, 24); b.writeUInt32LE(sr * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(Math.sin(2 * Math.PI * 440 * i / sr) * 9000), 44 + i * 2); return b; }
(async () => {
  const CFG = fs.mkdtempSync(path.join(TMP, 'cfg-')); const app = await _electron.launch({ executablePath: EXE, args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', W], cwd: W, env: { ...process.env, XDG_CONFIG_HOME: CFG } });
  const w = await app.firstWindow(), errs = []; w.on('pageerror', e => errs.push(String(e.message).slice(0, 300))); await w.setViewportSize({ width: 1500, height: 1000 }); await sleep(6000);
  await w.evaluate(() => { try { obClose('skip'); } catch (e) { } });
  const R = await w.evaluate(async b64 => {
    const blob = new Blob([Uint8Array.from(atob(b64), c => c.charCodeAt(0))], { type: 'audio/wav' }), mk = async (c, title, artist) => { const f = new File([blob], title + '.wav', { type: 'audio/wav' }), t = newTrack(f, title); t.artist = artist; t.dur = 90; t.ext = 'wav'; t.size = f.size; await DB.put(t.id, f); srcs[t.id] = URL.createObjectURL(f); S.tracks.push(t); c.tracks.push(t.id); return t; };
    const bought = newProject('Movie'); bought.artists = ['Luna Park']; bought.tracks = []; bought.srvTok = { id: 'tok1', rel: 'rel_movie', no: 3, sealed: false }; const tb = await mk(bought, 'Opening', 'Luna Park');
    const mine = newProject('Demos'); mine.artists = ['Me']; mine.tracks = []; const tm = await mk(mine, 'Sketch', 'Me'); S.cols.push(bought, mine); save();
    const out = {}; UI.relOwn = new Set();
    const pb = await msgSongPart(tb, 'https://x/s/abc'); const ab = await decodeAny(await pb.g.file.arrayBuffer());
    out.prev = { preview: pb.preview, text: pb.text, name: pb.g.name, dur: pb.g.dur, real: ab.duration, size: pb.g.size };
    const pm = await msgSongPart(tm, 'https://x/s/abcdefghij12'); out.own = { preview: pm.preview, text: pm.text, size: pm.g.size, whole: blob.size };
    UI.relOwn = new Set(['rel_movie']); const po = await msgSongPart(tb, ''); out.ownRel = { preview: po.preview, size: po.g.size };
    UI.relOwn = new Set(); out.bought = !!msgBoughtCol(tb); out.srvBase = srvBase();
    out.full = msgOwnedFull(pb.text) === tb.id; out.fullBtn = msgOwnedFullHTML(pb.text).includes('Play the whole song'); out.noFull = msgOwnedFull('Preview · Other · X\n' + srvBase() + '/app#/album/zzz');
    return out; }, wav(80).toString('base64'));
  ok('a bought album song is a preview', R.prev.preview === true && R.bought);
  ok('the preview is 30 s or less (and not empty)', R.prev.dur <= 30 && R.prev.dur > 25 && R.prev.real <= 30.05 && R.prev.real > 25, R.prev);
  ok('its text is "Preview · title · artist" and the Store link', R.prev.text === 'Preview · Opening · Luna Park\n' + R.srvBase + '/app#/album/rel_movie', R.prev.text);
  ok('the preview file is named "(preview)" and small enough to send (under 6 MB)', /\(preview\)\.wav$/.test(R.prev.name) && R.prev.size < 6e6, R.prev);
  ok('your own song goes whole, with its share link', R.own.preview === false && R.own.size === R.own.whole && /^Sketch · Me\nhttps:\/\/x\/s\/abcdefghij12$/.test(R.own.text), R.own);
  ok('your own release (a verified project) goes whole too', R.ownRel.preview === false && R.ownRel.size === R.own.whole, R.ownRel);
  ok('a received preview of an album you own offers "Play the whole song" (matched by release and title)', R.full && R.fullBtn && R.noFull === null);
  ok('no page errors', errs.length === 0, errs);
  await app.close().catch(() => { }); fs.rmSync(TMP, { recursive: true, force: true });
  console.log(fails ? '\n' + fails + ' FAILED' : '\nall ' + passes + ' passed'); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
