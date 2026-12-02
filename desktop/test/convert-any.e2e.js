// The converter, end to end in the real Electron app: any audio or video file to MP3, WAV, FLAC, M4A (AAC), OGG Vorbis, Opus or AIFF,
// through the Convert window (FFmpeg for WebAssembly from lib/, in a worker). Inputs: a WAV made here, and desktop/test/media
// (an MP3 with tags and a cover, a 24-bit 48 kHz FLAC, an M4A, an Opus, a WMA, an MP4 and a WebM with video).
//   - several format pairs and video -> audio, saved to a folder: each output's header, codec, rate, bit depth and length are checked
//     (with ffprobe when it is installed, else by the file header and the page's own reading); the MP3's cover and title are kept;
//   - into the Library: Save to All songs and to a project's Instrumentals; the new songs play and are highlighted;
//   - Cancel stops a running batch; the fallback (converter can't load) still makes WAV and MP3 and explains the rest.
// Run (Linux):  xvfb-run -a node desktop/test/convert-any.e2e.js     Build first: cd desktop && node make-page.js
// Env: ELECTRON, PLAYWRIGHT, COMPASS_CFG (default: a fresh one from make-fixture), SHOTS (screenshots, optional).
const path = require('path'), fs = require('fs'), os = require('os'), { execFileSync } = require('child_process');
const { _electron } = require(process.env.PLAYWRIGHT || 'playwright');
const D = path.join(__dirname, '..'), SHOTS = process.env.SHOTS || '', sleep = ms => new Promise(r => setTimeout(r, ms));
const EXE = process.env.ELECTRON || path.join(D, 'node_modules/electron/dist/electron');
let fails = 0, passes = 0; const ok = (cond, what, info) => { if (cond) { passes++; console.log('  ok  ' + what); } else { fails++; console.log('  FAIL ' + what + (info !== undefined ? '  ' + JSON.stringify(info).slice(0, 700) : '')); } };
function wav(hz, secs, sr = 44100) { const n = Math.round(secs * sr), b = Buffer.alloc(44 + n * 4); b.write('RIFF', 0); b.writeUInt32LE(36 + n * 4, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(2, 22);
  b.writeUInt32LE(sr, 24); b.writeUInt32LE(sr * 4, 28); b.writeUInt16LE(4, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 4, 40); for (let i = 0; i < n; i++) { const v = Math.round(Math.sin(i / sr * hz * 2 * Math.PI) * 9000); b.writeInt16LE(v, 44 + i * 4); b.writeInt16LE(v, 46 + i * 4); } return b; }
const MEDIA = path.join(__dirname, 'media'), IN = { 'tone.wav': wav(440, 3) };
for (const f of fs.readdirSync(MEDIA)) IN[f] = fs.readFileSync(path.join(MEDIA, f));
let FFPROBE = null; try { execFileSync('ffprobe', ['-version'], { stdio: 'ignore' }); FFPROBE = 'ffprobe'; } catch (e) { }
const probe = f => { if (!FFPROBE) return null; try { return JSON.parse(execFileSync(FFPROBE, ['-v', 'error', '-show_entries', 'format=duration,format_name:format_tags=title:stream=codec_name,codec_type,sample_rate,sample_fmt,bits_per_raw_sample,bits_per_sample,channels:stream_disposition=attached_pic', '-of', 'json', f]).toString()); } catch (e) { return { error: String(e.message).slice(0, 200) }; } };
const magic = (b, fmt) => ({ mp3: () => b.slice(0, 3).toString() === 'ID3' || (b[0] === 0xff && (b[1] & 0xe0) === 0xe0), wav: () => b.slice(0, 4).toString() === 'RIFF' && b.slice(8, 12).toString() === 'WAVE', flac: () => b.slice(0, 4).toString() === 'fLaC',
  m4a: () => b.slice(4, 8).toString() === 'ftyp', ogg: () => b.slice(0, 4).toString() === 'OggS', opus: () => b.slice(0, 4).toString() === 'OggS' && b.includes('OpusHead'), aiff: () => b.slice(0, 4).toString() === 'FORM' && b.slice(8, 12).toString() === 'AIFF' })[fmt]();

(async () => {
  if (!process.env.COMPASS_CFG) process.env.COMPASS_CFG = await require('./make-fixture').fresh();
  const OUT = fs.mkdtempSync(path.join(os.tmpdir(), 'cv-out-'));
  const app = await _electron.launch({ executablePath: EXE, args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', D], cwd: D, env: { ...process.env, XDG_CONFIG_HOME: process.env.COMPASS_CFG } });
  const w = await app.firstWindow(), errs = []; w.on('pageerror', e => errs.push(String(e.stack || e.message).slice(0, 400)));
  await w.setViewportSize({ width: 1500, height: 950 }).catch(() => { }); await sleep(6000);
  const ev = (f, a) => w.evaluate(f, a);
  const shot = async n => { if (!SHOTS) return; fs.mkdirSync(SHOTS, { recursive: true }); for (const t of ['dark', 'light']) { await ev(t => { S.prefs.theme = t; applyPrefs(); }, t); await sleep(450); await w.screenshot({ path: path.join(SHOTS, n + '-' + t + '.png') }); } await ev(() => { S.prefs.theme = 'dark'; applyPrefs(); }); };
  try {
    await ev(() => { try { obClose('skip'); } catch (e) { } S.prefs.theme = 'dark'; S.prefs.uiMode = 'advanced'; save(); window.__toasts = []; const t0 = window.toast; window.toast = m => { window.__toasts.push(String(m)); return t0(m); }; });
    const said = re => ev(src => window.__toasts.some(t => new RegExp(src).test(t)), re.source), toasts = () => ev(() => window.__toasts.slice(-4));
    await ev(m => { window.__in = {}; for (const [k, b64] of Object.entries(m)) window.__in[k] = new File([Uint8Array.from(atob(b64), c => c.charCodeAt(0))], k); }, Object.fromEntries(Object.entries(IN).map(([k, b]) => [k, b.toString('base64')])));
    const open = async colId => { await ev(id => { if (UI.modal) closeModal(); S.view = id ? 'collection' : 'library'; if (id) S.colId = id; refresh(); act('conv-open', { dataset: id ? { id } : {} }); }, colId || null); await sleep(500); };
    const convert = async (names, fmt, q, dest, place) => {
      await ev(n => { UI.convFiles = n.map(k => window.__in[k]); }, names);
      await w.locator('#cv-fmt').selectOption(fmt); await sleep(100); if (q) await w.locator('#cv-q').selectOption(q);
      await w.locator('#cv-dest').selectOption(dest); await sleep(100); if (place) await w.locator('#cv-place').selectOption(place);
      const t0 = Date.now(); await w.locator('#modal [data-act="cv-ok"]').click(); await sleep(300);
      for (let i = 0; i < 600 && await ev(() => UI.convBusy); i++) await sleep(200);
      return Date.now() - t0;
    };

    console.log('The Convert window');
    await open();
    ok(await ev(() => [...document.querySelectorAll('#cv-fmt option')].map(o => o.value).join() === 'mp3,wav,flac,m4a,ogg,opus,aiff'), 'Format lists MP3, WAV, FLAC, M4A, OGG Vorbis, Opus and AIFF');
    await w.locator('#cv-fmt').selectOption('wav'); await sleep(100);
    ok(await ev(() => [...document.querySelectorAll('#cv-q option')].map(o => o.textContent).join('|') === '16-bit, 44.1 kHz|16-bit, 48 kHz|24-bit, 44.1 kHz|24-bit, 48 kHz'), 'WAV quality: 16 or 24-bit, 44.1 or 48 kHz');
    await w.locator('#cv-fmt').selectOption('mp3'); await sleep(100);
    ok(await ev(() => [...document.querySelectorAll('#cv-q option')].map(o => o.value).join() === '320,256,192,128'), 'MP3 quality: 320 to 128 kbps');
    await shot('convert-window');

    console.log('Format pairs and video to audio, saved to a folder');
    await ev(d => { S.convDir = d; save(); }, OUT);
    const pairs = [
      ['tone.wav', 'mp3', '320', 3], ['tone-cover.mp3', 'flac', '24-48', 3], ['tone-24.flac', 'wav', '16-44', 3], ['tone.m4a', 'ogg', '6', 3],
      ['clip.mp4', 'm4a', '192', 4], ['clip.webm', 'mp3', '192', 3], ['tone.wma', 'aiff', '24-44', 3], ['tone.opus', 'wav', '24-48', 3],
      ['tone.wav', 'opus', '128', 3], ['tone-cover.mp3', 'm4a', '256', 3], ['clip.mp4', 'wav', '16-48', 4], ['tone-24.flac', 'mp3', '128', 3], ['clip.mov', 'mp3', '192', 4], ['clip.mov', 'wav', '16-44', 4], ['clip.avi', 'm4a', '192', 4], ['clip-hevc.mov', 'mp3', '192', 3]];
    for (const [inp, fmt, q, secs] of pairs) {
      const before = new Set(fs.readdirSync(OUT)); await open(); const ms = await convert([inp], fmt, q, 'folder');
      const made = fs.readdirSync(OUT).filter(f => !before.has(f)), f = made[0] && path.join(OUT, made[0]), b = f ? fs.readFileSync(f) : Buffer.alloc(0), ext = fmt === 'aiff' ? 'aiff' : fmt;
      const p = f && probe(f), a = p && p.streams && p.streams.find(s => s.codec_type === 'audio'), dur = p && p.format ? +p.format.duration : null;
      const want = { mp3: 'mp3', flac: 'flac', wav: /^24/.test(q) ? 'pcm_s24le' : 'pcm_s16le', ogg: 'vorbis', m4a: 'aac', opus: 'opus', aiff: /^24/.test(q) ? 'pcm_s24be' : 'pcm_s16be' }[fmt];
      const rate = /-48$/.test(q) ? 48000 : /-44$/.test(q) ? 44100 : null, bits = /^24/.test(q) ? 24 : /^16/.test(q) ? 16 : null;
      ok(made.length === 1 && made[0].endsWith('.' + ext) && magic(b, fmt), `${inp} -> ${fmt.toUpperCase()} ${q}: ${made[0] || 'no file'} (${b.length} bytes, ${ms} ms)`, made.length ? made : await toasts());
      if (p) {
        ok(a && a.codec_name === want && (!rate || +a.sample_rate === rate) && (!bits || +(a.bits_per_raw_sample || a.bits_per_sample) === bits || (fmt === 'flac' && bits === 24 && a.sample_fmt === 's32')) && Math.abs(dur - secs) < 0.25, `   ${want}, ${a && a.sample_rate} Hz, ${a && (a.bits_per_raw_sample || a.bits_per_sample || a.sample_fmt)}, ${dur && dur.toFixed(2)} s (want ${secs} s)`, p);
        if (/^clip/.test(inp)) ok(!p.streams.some(s => s.codec_type === 'video'), '   the video picture is dropped, only the sound is kept');
        if (inp === 'tone-cover.mp3' && fmt !== 'ogg') ok(p.streams.some(s => s.codec_type === 'video' && s.disposition && s.disposition.attached_pic) && p.format.tags && /Tagged Mp3/i.test(p.format.tags.title || p.format.tags.TITLE || ''), '   the cover and the title are kept', p);
      }
    }
    if (!FFPROBE) console.log('  (ffprobe is not installed: checked headers only)');
    { /* inside a project, a folder save carries the project's title, album and cover (bh-embed-art) */
      const cid = await ev(() => S.cols.find(c => c.name === 'Fixture Album').id), before = new Set(fs.readdirSync(OUT));
      await open(cid); await convert(['clip.mp4'], 'flac', '16-44', 'folder');
      const made = fs.readdirSync(OUT).filter(f => !before.has(f)), p = made[0] && probe(path.join(OUT, made[0]));
      ok(made.length === 1 && /\.flac$/.test(made[0]), 'from inside a project: ' + (made[0] || 'no file'), await toasts());
      if (p) ok(p.streams.some(s => s.codec_type === 'video' && s.disposition && s.disposition.attached_pic) && p.format.tags && /clip/i.test(p.format.tags.title || p.format.tags.TITLE || ''), '   it has the project cover and its title', p); }

    console.log('Into the Library');
    const n0 = await ev(() => S.tracks.length);
    await open(); await convert(['clip.mp4', 'tone.m4a'], 'flac', '16-44', 'songs');
    const lib = await ev(n0 => S.tracks.slice(n0).map(t => ({ id: t.id, title: t.title, ext: t.ext, dur: Math.round(t.dur), hl: (UI.hlNew || new Set()).has(t.id) })), n0);
    ok(lib.length === 2 && lib.every(t => t.ext === 'flac') && lib[0].dur === 4 && lib[1].dur === 3, 'Save to All songs: two FLAC songs with the right lengths (the video file too)', lib);
    ok(lib.every(t => t.hl), 'the new songs are highlighted');
    ok(await ev(async id => { const a = new Audio(srcs[id]); a.muted = true; try { await a.play(); await new Promise(r => setTimeout(r, 400)); const p = a.currentTime > 0; a.pause(); return p; } catch (e) { return false; } }, lib[0].id), 'a converted song plays');
    const cid = await ev(() => S.cols.find(c => c.name === 'Fixture Album').id);
    await open(cid); await convert(['tone.wma'], 'opus', '160', cid, 'inst');
    const inst = await ev(cid => { const c = col(cid), t = trk((c.inst || []).slice(-1)[0]); return t && { ext: t.ext, title: t.title, dur: Math.round(t.dur), hl: (UI.hlNew || new Set()).has(t.id), view: S.view + ':' + S.colId }; }, cid);
    ok(inst && inst.ext === 'opus' && inst.dur === 3 && inst.hl && inst.view === 'collection:' + cid, 'WMA -> Opus into the project\'s Instrumentals, shown and highlighted', inst);
    await shot('convert-instrumentals');
    await open(cid); await w.locator('#cv-place').selectOption('tracks'); await ev(() => { UI.convFiles = []; });
    { await ev(n => { UI.convFiles = [window.__in['tone.wav']]; }); await w.locator('#cv-fmt').selectOption('mp3'); await w.locator('#cv-dest').selectOption(cid); await w.locator('#cv-place').selectOption('tracks'); await w.locator('#modal [data-act="cv-ok"]').click(); await sleep(300); for (let i = 0; i < 300 && await ev(() => UI.convBusy); i++) await sleep(200); }
    await open(cid);
    ok(await ev(() => $('#cv-place').value === 'tracks' && S.prefs.cvPlace === 'tracks'), 'Put it in remembers The tracklist as the default next time');
    await w.locator('#cv-place').selectOption('inst'); await ev(() => { S.prefs.cvPlace = 'inst'; closeModal(); });
    /* bh-linkhist: every converted file is in the Conversion history, with where it went; the song remembers the file it came from (no icon) */
    { const h = await ev(() => cvhSorted().filter(x => x.site === 'file').map(x => ({ file: x.file, where: x.where, n: x.n })));
      ok(h.some(x => x.file === 'tone.wma' && x.where === 'Fixture Album › Instrumentals' && x.n === 1) && h.some(x => x.file === 'clip.mp4' && x.where === 'All songs'), 'converted files are in the Conversion history with where they went', h);
      ok(await ev(cid => { const t = trk((col(cid).inst || []).slice(-1)[0]); return !!t && t.src && t.src.file === 'tone.wma' && srcBadge(t) === ''; }, cid), 'a converted song remembers its file, with no link icon'); }

    { const n = await ev(() => S.tracks.length); await open(); await ev(() => { UI.convFiles = [window.__in['tone.wav']]; }); await w.locator('#cv-fmt').selectOption('aiff'); await w.locator('#cv-dest').selectOption('songs'); await w.locator('#modal [data-act="cv-ok"]').click(); await sleep(300);
      ok(await said(/AIFF songs can't play/) && await ev(n => S.tracks.length === n && !UI.convBusy, n), 'AIFF into the Library is refused with a reason (the player cannot play AIFF)'); await ev(() => closeModal()); }
    console.log('Cancel');
    await ev(() => { window.__in['long.wav'] = new File([(() => { const sr = 48000, n = sr * 240, b = new DataView(new ArrayBuffer(44 + n * 4)), w = (o, s) => [...s].forEach((c, i) => b.setUint8(o + i, c.charCodeAt(0))); w(0, 'RIFF'); b.setUint32(4, 36 + n * 4, true); w(8, 'WAVEfmt '); b.setUint32(16, 16, true); b.setUint16(20, 1, true); b.setUint16(22, 2, true); b.setUint32(24, sr, true); b.setUint32(28, sr * 4, true); b.setUint16(32, 4, true); b.setUint16(34, 16, true); w(36, 'data'); b.setUint32(40, n * 4, true); for (let i = 0; i < n; i++) { const v = Math.round(Math.sin(i / 48) * 8000); b.setInt16(44 + i * 4, v, true); b.setInt16(46 + i * 4, v, true); } return b.buffer; })()], 'long.wav'); });
    const n1 = await ev(() => S.tracks.length); await open();
    await ev(() => { UI.convFiles = ['long.wav', 'long.wav', 'long.wav'].map(k => window.__in[k]); }); await w.locator('#cv-fmt').selectOption('mp3'); await w.locator('#cv-dest').selectOption('songs');
    await w.locator('#modal [data-act="cv-ok"]').click();
    for (let i = 0; i < 100 && !(await ev(() => !!document.querySelector('[data-act="cv-cancel"]'))); i++) await sleep(100);
    await sleep(1200); await shot('convert-running');
    { const pct = await ev(() => (UP.items.find(x => x.st === 'up') || {}).pct || 0); ok(pct > 5 && pct < 99, `the transfer status shows how far along the file is (${Math.round(pct)}%)`); }
    const tc = Date.now(); await w.locator('[data-act="cv-cancel"]').click();
    for (let i = 0; i < 100 && await ev(() => UI.convBusy); i++) await sleep(100);
    const cst = { busy: await ev(() => UI.convBusy), ms: Date.now() - tc, added: (await ev(() => S.tracks.length)) - n1 };
    ok(!cst.busy && cst.ms < 3000 && cst.added < 3, `Cancel stops the batch at once (${cst.ms} ms); ${cst.added} of 3 files were done before it`, cst);
    ok(await said(/Conversion cancelled/), 'it says the conversion was cancelled', await toasts());
    const n1b = await ev(() => S.tracks.length); await open(); await convert(['tone.wav'], 'm4a', '128', 'songs');
    ok(await ev(n => S.tracks.length === n + 1 && S.tracks[n].ext === 'm4a', n1b), 'the next conversion works after a cancel (a fresh worker)', await toasts());

    console.log('Fallback when the converter cannot load');
    await ev(() => { FFA.ready = Promise.reject(Object.assign(new Error('x'), { code: 'load' })); FFA.ready.catch(() => { }); });
    const n2 = await ev(() => S.tracks.length); await open(); await convert(['tone-cover.mp3'], 'wav', '24-48', 'songs');
    const fb = await ev(async n => { const t = S.tracks[n]; if (!t) return null; const b = new Uint8Array(await (await DB.get(t.id)).arrayBuffer()), dv = new DataView(b.buffer); return { ext: t.ext, rate: dv.getUint32(24, true), bits: dv.getUint16(34, true), dur: Math.round(t.dur) }; }, n2);
    ok(fb && fb.ext === 'wav' && fb.rate === 48000 && fb.bits === 24 && fb.dur === 3, 'WAV 24-bit 48 kHz still works through the browser decoder', fb);
    await ev(() => { FFA.ready = Promise.reject(Object.assign(new Error('x'), { code: 'load' })); FFA.ready.catch(() => { }); });
    await open(); await convert(['tone.wav'], 'flac', '16-44', 'songs');
    ok(await said(/FLAC isn't available right now\. Choose MP3 or WAV/), 'FLAC says the converter did not load and to choose MP3 or WAV', await toasts());
    await ev(() => { FFA.ready = null; });
    ok(!errs.length, 'no page errors', errs);
  } catch (e) { fails++; console.log('  FAIL ' + (e.stack || e)); }
  finally { await app.close().catch(() => { }); fs.rmSync(OUT, { recursive: true, force: true }); }
  console.log(`\n${passes} passed, ${fails} failed`); process.exit(fails ? 1 : 0);
})();
