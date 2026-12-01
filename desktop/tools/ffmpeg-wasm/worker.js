/* Converter worker (appended to the FFmpeg glue by build.sh). The page sends:
     { type: 'init', mod: WebAssembly.Module }                      -> { type: 'ready' }
     { type: 'conv', file, fmt, q, meta: { title, artist, album, year, comment }, cover: { bytes, mime } | null }
       -> { type: 'prog', p } ... then { type: 'done', data, ext, mime, dur } or { type: 'err', code, msg }
   fmt: mp3 | wav | flac | m4a | ogg | opus | aiff. q: kbps for mp3/m4a/opus, vorbis quality for ogg, '16-44' style for wav/aiff/flac.
   Progress comes from -progress (one key=value a line; the usual status line ends in \r, which the console never passes on).
   Tags and an embedded cover in the source are kept (cover: mp3, flac, m4a, aiff); meta and cover, when given, replace them. */
var FFA_MOD = null;
var FFA_FMT = {
  mp3: { ext: 'mp3', mime: 'audio/mpeg', pic: 1, lossy: 1 }, wav: { ext: 'wav', mime: 'audio/wav' }, flac: { ext: 'flac', mime: 'audio/flac', pic: 1 },
  m4a: { ext: 'm4a', mime: 'audio/mp4', pic: 1, lossy: 1 }, ogg: { ext: 'ogg', mime: 'audio/ogg', lossy: 1 }, opus: { ext: 'opus', mime: 'audio/ogg; codecs=opus', lossy: 1 },
  aiff: { ext: 'aiff', mime: 'audio/aiff', pic: 1 }
};
function ffaRun(args, onLine) {
  return new Promise(function (resolve, reject) {
    var code = null, M = null;
    createFFmpegAudio({
      noInitialRun: true, print: onLine, printErr: onLine, onExit: function (c) { code = c; },
      instantiateWasm: function (imports, done) { WebAssembly.instantiate(FFA_MOD, imports).then(function (i) { done(i); }, reject); return {}; }
    }).then(function (m) {
      M = m; resolve({ M: M, run: function () { try { var r = M.callMain(args); if (code === null) code = r; } catch (e) { if (e && e.name === 'ExitStatus') code = e.status; else throw e; } return code || 0; } });
    }, reject);
  });
}
function ffaTime(s) { var m = /(\d+):(\d+):(\d+(?:\.\d+)?)/.exec(s); return m ? (+m[1]) * 3600 + (+m[2]) * 60 + parseFloat(m[3]) : 0; }
async function ffaConv(job) {
  var f = FFA_FMT[job.fmt]; if (!f) throw Object.assign(new Error('Unknown format'), { code: 'fmt' });
  var name = 'input' + ((/\.[A-Za-z0-9]{1,5}$/.exec(job.file.name || '') || [''])[0]).toLowerCase();
  var mount = function (M) { try { M.FS.mkdir('/in'); } catch (e) { } M.FS.mount(M.WORKERFS, { blobs: [{ name: name, data: job.file }] }, '/in'); };
  /* 1. probe: streams, duration, channels, an embedded cover */
  var info = [], a = await ffaRun(['-hide_banner', '-nostdin', '-i', '/in/' + name], function (l) { info.push(l); }); mount(a.M); a.run();
  var dur = 0, audio = null, pic = null, chans = 2;
  info.forEach(function (l) {
    var d = /Duration:\s*(\d+:\d+:\d+(?:\.\d+)?)/.exec(l); if (d && !dur) dur = ffaTime(d[1]);
    var s = /Stream #0:(\d+)[^:]*: (Audio|Video): (.*)$/.exec(l); if (!s) return;
    if (s[2] === 'Audio' && audio === null) { audio = +s[1]; chans = /\bmono\b/.test(s[3]) ? 1 : /\bstereo\b/.test(s[3]) ? 2 : (+((/(\d+) channels/.exec(s[3]) || [])[1]) || 6); }
    if (s[2] === 'Video' && pic === null && /attached pic/.test(s[3]) && /mjpeg/.test(s[3]) && /\d+x\d+/.test(s[3])) pic = +s[1]; /* a JPEG cover whose size could be read */
  });
  if (audio === null) throw Object.assign(new Error(info.some(function (l) { return /Invalid data|could not find codec|Unknown/i.test(l); }) ? "This file can't be read" : 'This file has no sound'), { code: 'noaudio' });
  /* 2. convert */
  var out = '/out.' + f.ext, args = ['-hide_banner', '-nostdin', '-nostats', '-progress', 'pipe:2', '-y', '-i', '/in/' + name], useCover = f.pic && job.cover && job.cover.bytes && job.cover.bytes.length && !/png/.test(job.cover.mime || ''); /* covers come in as JPEG */
  if (useCover) args.push('-i', '/cover.' + (/png/.test(job.cover.mime || '') ? 'png' : 'jpg'));
  args.push('-map', '0:' + audio, '-map_metadata', '0');
  if (f.pic && (useCover || pic !== null)) args.push('-map', useCover ? '1:0' : '0:' + pic, '-c:v', 'copy', '-disposition:v:0', 'attached_pic');
  var q = String(job.q || ''), bits = /^24/.test(q) ? 24 : 16, rate = /-48$/.test(q) ? 48000 : /-44$/.test(q) ? 44100 : 0;
  if (job.fmt === 'mp3') args.push('-c:a', 'libmp3lame', '-b:a', (+q || 320) + 'k', '-id3v2_version', '3');
  else if (job.fmt === 'm4a') args.push('-c:a', 'aac', '-b:a', (+q || 256) + 'k', '-f', 'mp4', '-movflags', '+faststart');
  else if (job.fmt === 'opus') args.push('-c:a', 'libopus', '-b:a', (+q || 160) + 'k', '-f', 'opus');
  else if (job.fmt === 'ogg') args.push('-c:a', 'libvorbis', '-q:a', String(+q || 6), '-f', 'ogg');
  else if (job.fmt === 'wav') args.push('-c:a', bits === 24 ? 'pcm_s24le' : 'pcm_s16le');
  else if (job.fmt === 'aiff') args.push('-c:a', bits === 24 ? 'pcm_s24be' : 'pcm_s16be', '-write_id3v2', '1');
  else if (job.fmt === 'flac') args.push('-c:a', 'flac', '-sample_fmt', bits === 24 ? 's32' : 's16');
  if (bits === 24 && job.fmt === 'flac') args.push('-bits_per_raw_sample', '24');
  if (rate && !f.lossy) args.push('-ar', String(rate));
  if (chans > 2 && (f.lossy || job.fmt === 'aiff')) args.push('-ac', '2');
  var m = job.meta || {}; [['title', m.title], ['artist', m.artist], ['album', m.album], ['date', m.year], ['comment', m.comment], ['track', m.n ? m.n + (m.of ? '/' + m.of : '') : '']].forEach(function (kv) { if (kv[1]) args.push('-metadata', kv[0] + '=' + kv[1]); });
  args.push(out);
  var tail = [], last = 0, b = await ffaRun(args, function (l) { if (!/^\w+=/.test(l)) { tail.push(l); if (tail.length > 12) tail.shift(); } var t = /time=\s*(\d+:\d+:\d+(?:\.\d+)?)/.exec(l); if (t && dur) { var p = Math.min(1, ffaTime(t[1]) / dur); if (p - last > .01) { last = p; postMessage({ type: 'prog', p: p }); } } });
  mount(b.M); if (useCover) b.M.FS.writeFile('/cover.' + (/png/.test(job.cover.mime || '') ? 'png' : 'jpg'), job.cover.bytes);
  var code = b.run(), data = null; try { data = b.M.FS.readFile(out); } catch (e) { }
  if (code || !data || !data.length) throw Object.assign(new Error('The conversion failed: ' + tail.slice(-2).join(' ').slice(0, 300)), { code: 'ffmpeg' });
  return { data: data, ext: f.ext, mime: f.mime, dur: dur };
}
self.onmessage = function (e) {
  var d = e.data || {};
  if (d.type === 'init') { FFA_MOD = d.mod; postMessage({ type: 'ready' }); return; }
  if (d.type === 'conv') ffaConv(d).then(function (r) { postMessage({ type: 'done', data: r.data, ext: r.ext, mime: r.mime, dur: r.dur }, [r.data.buffer]); },
    function (err) { postMessage({ type: 'err', code: err && err.code || 'fail', msg: String(err && err.message || err) }); });
};
