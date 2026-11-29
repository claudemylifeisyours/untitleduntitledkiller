// Downloads are always WAV (bh-stream). Songs play from small MP3 streaming copies (s:<key> in the owner's cloud), but a
// download gives the original file. When the original is itself an MP3, the browser turns it into a WAV at download time:
// nothing extra is stored on the server. These three functions run in the browser: the share page (share.js) and the
// phone app (mobile.js) include them as text with .toString(), so they use nothing from outside themselves, and plain
// ES5 (the share page's script is ES5). test/run.mjs checks wavBytes and mp3Rate.

/* 16-bit PCM WAV from channel data: chans is an array of Float32Arrays (one per channel, the same length), rate in Hz. */
export function wavBytes(chans, rate) {
  var ch = chans.length, n = ch ? chans[0].length : 0, data = n * ch * 2, buf = new ArrayBuffer(44 + data), v = new DataView(buf), i, c, o, s;
  var w = function (at, t) { for (var k = 0; k < t.length; k++) v.setUint8(at + k, t.charCodeAt(k)); };
  w(0, 'RIFF'); v.setUint32(4, 36 + data, true); w(8, 'WAVE'); w(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, ch, true);
  v.setUint32(24, rate, true); v.setUint32(28, rate * ch * 2, true); v.setUint16(32, ch * 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, data, true);
  o = 44; for (i = 0; i < n; i++) for (c = 0; c < ch; c++) { s = chans[c][i]; s = s > 1 ? 1 : s < -1 ? -1 : s || 0; v.setInt16(o, s < 0 ? s * 32768 : s * 32767, true); o += 2; }
  return new Uint8Array(buf);
}

/* The sample rate of an MP3 (from its first frame, after any ID3 tag), or 0 when the bytes are not an MP3.
   Telling MP3 apart from everything else matters: only MP3 originals are turned into WAV. */
export function mp3Rate(u) {
  var p = 0, RATES = [[11025, 12000, 8000], [0, 0, 0], [22050, 24000, 16000], [44100, 48000, 32000]], tag = function (at) { return String.fromCharCode(u[at], u[at + 1], u[at + 2], u[at + 3]); };
  if (u.length < 4 || /^(RIFF|RIFX|RF64|FORM|fLaC|OggS|ADIF|caff|wvpk)$/.test(tag(0)) || (u.length > 8 && tag(4) === 'ftyp')) return 0; /* WAV, AIFF, FLAC, OGG, AAC, M4A...: their samples can look like MP3 frames */
  if (u.length > 10 && u[0] === 0x49 && u[1] === 0x44 && u[2] === 0x33) p = 10 + ((u[6] & 127) << 21 | (u[7] & 127) << 14 | (u[8] & 127) << 7 | (u[9] & 127)) + (u[5] & 16 ? 10 : 0);
  for (var end = Math.min(u.length - 4, p + 8192); p < end; p++) {
    if (u[p] !== 0xFF || (u[p + 1] & 0xE0) !== 0xE0) continue;
    var ver = (u[p + 1] >> 3) & 3, layer = (u[p + 1] >> 1) & 3, br = u[p + 2] >> 4, sr = (u[p + 2] >> 2) & 3;
    if (ver === 1 || layer !== 1 || br === 0 || br === 15 || sr === 3) continue; /* Layer III only (ADTS AAC has layer 0) */
    return RATES[ver][sr];
  }
  return 0;
}

/* Fetch a song for download. An MP3 comes back as a WAV ({blob, wav: true}) with the MP3's own sample rate and channels;
   anything else comes back as is ({blob, wav: false}). onPct(0..1) reports progress. If the MP3 can't be decoded, the
   MP3 itself comes back, so a download never fails because of the conversion. opt.peek: stop early for a non-MP3 and
   return {skip: true} instead (the caller then lets the browser download it directly). */
export function toWav(url, onPct, opt) {
  opt = opt || {}; var say = function (f) { try { if (onPct) onPct(Math.max(0, Math.min(1, f))); } catch (e) { } };
  return fetch(url).then(function (r) {
    if (!r.ok) throw new Error('Download failed (' + r.status + ')');
    var type = (r.headers.get('content-type') || '').split(';')[0].trim(), total = +r.headers.get('content-length') || 0;
    if (opt.peek && type && !/^audio\/(mpeg|mp3)$/i.test(type)) { try { r.body && r.body.cancel(); } catch (e) { } return { skip: true, type: type }; }
    if (!r.body || !r.body.getReader || !total) return r.arrayBuffer().then(function (ab) { return { ab: ab, type: type }; });
    var rd = r.body.getReader(), parts = [], got = 0;
    var pump = function () { return rd.read().then(function (x) { if (x.done) return; parts.push(x.value); got += x.value.length; say(got / total * .8); return pump(); }); };
    return pump().then(function () { var u = new Uint8Array(got), o = 0; for (var i = 0; i < parts.length; i++) { u.set(parts[i], o); o += parts[i].length; } return { ab: u.buffer, type: type }; });
  }).then(function (x) {
    if (x.skip) return x;
    var u = new Uint8Array(x.ab), rate = /^audio\/(?!mpeg$|mp3$)/i.test(x.type || '') ? 0 : mp3Rate(u), orig = function () { say(1); return { blob: new Blob([x.ab], { type: x.type || 'application/octet-stream' }), wav: false }; };
    if (!rate) return orig();
    var Ctx = window.OfflineAudioContext || window.webkitOfflineAudioContext; if (!Ctx) return orig();
    say(.85);
    return new Promise(function (ok, no) { var ctx = new Ctx(2, 1, rate), pr = ctx.decodeAudioData(x.ab.slice(0), ok, no); if (pr && pr.then) pr.then(ok, no); }).then(function (b) {
      say(.92); var chans = []; for (var c = 0; c < b.numberOfChannels; c++) chans.push(b.getChannelData(c));
      var out = wavBytes(chans, b.sampleRate); say(1); return { blob: new Blob([out], { type: 'audio/wav' }), wav: true };
    }, orig);
  });
}
