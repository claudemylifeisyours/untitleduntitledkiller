// Compass audio DSP for the track editor (Edit audio), Tighten and Even out loudness. One ES module, no dependencies, plain
// Float32Arrays in and out: it runs unchanged in Node (unit tests: shared/audio-dsp.test.js), in the desktop page
// (desktop/make-page.js puts it in as window.CompassDSPFactory / window.CompassDSP) and in the phone and web app
// (backend/token-server/scripts/dsp-page.mjs makes src/dsp-page.js for /app). Heavy work runs in a Worker made from the same
// source (see `handle` at the bottom): the page sends the audio in (transferred, not copied) and gets the result or WAV bytes back.
//
// Audio is an array of channels (`chs`, one Float32Array per channel, the same length) and a sample rate (`sr`).
// Functions that say "consumes" may change or drop their input arrays to keep memory down on long songs.

/* ---------- trim and split boundaries ---------- */
/** Sample range [a, b) kept by a trim from inT to outT seconds: the start rounds down and the end up, so no sound is lost. */
export function trimRange(sr, n, inT, outT) {
  const a = Math.max(0, Math.min(n, Math.floor(inT * sr))), b = Math.max(a, Math.min(n, Math.ceil(outT * sr)));
  return [a, b];
}
/** Sample ranges of the parts when the kept range is split at the given times. The parts touch exactly: no sample is lost or doubled. */
export function splitRanges(sr, n, inT, outT, splits) {
  const [a, b] = trimRange(sr, n, inT, outT), cut = [a];
  for (const t of [...splits].sort((x, y) => x - y)) { const s = Math.round(t * sr); if (s > cut[cut.length - 1] && s < b) cut.push(s); }
  cut.push(b); const out = [];
  for (let i = 0; i < cut.length - 1; i++) out.push([cut[i], cut[i + 1]]);
  return out;
}
/** Copies of samples a..b; fade: a 3 ms ramp where the cut is inside the audio, so cuts don't click. */
export function slice(chs, a, b, sr, fade) {
  const f = Math.min(Math.round(sr * .003), Math.max(0, (b - a) >> 1));
  return chs.map(x => { const o = x.slice(a, b); if (fade && f > 1) { if (a > 0) for (let i = 0; i < f; i++) o[i] *= i / f; if (b < x.length) for (let i = 0; i < f; i++) o[o.length - 1 - i] *= i / f; } return o; });
}
/** First and last sample louder than thr (linear) on any channel; null when it is all quieter. */
export function silence(chs, thr) {
  const n = chs[0].length; let a = -1, b = -1;
  for (let i = 0; i < n && a < 0; i++) for (let c = 0; c < chs.length; c++) { const v = chs[c][i]; if (v > thr || v < -thr) { a = i; break; } }
  if (a < 0) return null;
  for (let i = n - 1; i >= a && b < 0; i--) for (let c = 0; c < chs.length; c++) { const v = chs[c][i]; if (v > thr || v < -thr) { b = i; break; } }
  return { first: a, last: b };
}

/* ---------- key and tempo ---------- */
/** Linked (like a record): speed (1 = 100%) to semitones, and back. */
export const semiOfSpeed = speed => 12 * Math.log2(speed);
export const speedOfSemi = semi => Math.pow(2, semi / 12);
/** Length in samples after key and tempo: both modes make the song 1/tempo as long. */
export const ktLength = (n, semi, tempo, linked) => linked ? Math.max(1, Math.floor(n / tempo)) : Math.max(1, Math.floor(Math.max(1, Math.round(n * speedOfSemi(semi) / tempo)) / speedOfSemi(semi)));
/** Centred moving average of odd width w, in place (a small ring keeps the samples it still needs). */
export function boxInPlace(x, w) {
  const n = x.length, h = (w - 1) >> 1, R = h + 2, ring = new Float32Array(R); let s = 0, c = 0;
  for (let i = 0; i <= Math.min(h, n - 1); i++) { s += x[i]; c++; }
  for (let i = 0; i < n; i++) { const xi = x[i]; ring[i % R] = xi; const out = s / c, a = i + h + 1, b = i - h;
    if (a < n) { s += x[a]; c++; } if (b >= 0) { s -= ring[b % R]; c--; } x[i] = out; }
  return x;
}
/** Play the samples at `ratio` times the speed (pitch and tempo move together), cubic interpolation. Consumes chs. */
export function resample(chs, ratio) {
  const out = [];
  for (let k = 0; k < chs.length; k++) { const x = chs[k]; chs[k] = null;
    if (ratio > 1.01) { const w = Math.max(3, Math.round(ratio) | 1); boxInPlace(x, w); boxInPlace(x, w); }
    const n = x.length, m = Math.max(1, Math.floor(n / ratio)), o = new Float32Array(m);
    for (let j = 0; j < m; j++) { const p = j * ratio, i = Math.floor(p), f = p - i, a = x[i > 0 ? i - 1 : 0], b = x[i < n ? i : n - 1], c = x[i + 1 < n ? i + 1 : n - 1], d = x[i + 2 < n ? i + 2 : n - 1];
      o[j] = b + .5 * f * (c - a + f * (2 * a - 5 * b + 4 * c - d + f * (3 * (b - c) + d - a))); }
    out.push(o); }
  return out;
}
/** WSOLA time stretch: the length becomes alpha times as long, the pitch stays. Memory: the output, plus a quarter-rate mono guide. */
export function wsola(chs, sr, alpha, prog) {
  const nc = chs.length, n = chs[0].length, N = 1 << Math.max(8, Math.round(Math.log2(sr * 0.04))), Hs = N >> 1, D = 4, tol = N >> 2, outLen = Math.max(1, Math.round(n * alpha));
  const mono = i => { if (i >= n || i < 0) return 0; let s = 0; for (let c = 0; c < nc; c++) s += chs[c][i]; return s / nc; };
  const nd = Math.ceil((n + 3 * N) / D), md = new Float32Array(nd);
  for (let i = 0; i < nd; i++) { let s = 0; const b = i * D; if (b < n) for (let k = 0; k < D; k++) s += mono(b + k); md[i] = s / D; }
  const win = new Float32Array(N), win0 = new Float32Array(N); for (let i = 0; i < N; i++) { win[i] = .5 - .5 * Math.cos(2 * Math.PI * i / N); win0[i] = i < Hs ? 1 : win[i]; }
  /* a periodic Hann at 50% overlap sums to exactly 1, so the frames are just added up (no normalising pass, no extra buffer) */
  const out = chs.map(() => new Float32Array(outLen)), Ld = Hs / D, frames = Math.ceil(outLen / Hs) + 1; let prev = 0;
  for (let k = 0; k < frames; k++) {
    const op = k * Hs; let pos = 0;
    if (k > 0) { const ideal = Math.min(n, Math.round(op / alpha)), lo = Math.max(0, ideal - tol), hi = Math.min(n, ideal + tol), tp = prev + Hs;
      if (tp >= n || hi <= lo) pos = Math.max(0, Math.min(n, ideal));
      else { const tpd = Math.round(tp / D), id = Math.round(ideal / D); let best = -1e30, bd = id;
        for (let d = Math.ceil(lo / D); d <= Math.floor(hi / D); d++) { let cr = 0, en = 0; for (let i = 0; i < Ld; i++) { const a = md[d + i]; cr += a * md[tpd + i]; en += a * a; }
          const sc = cr / Math.sqrt(en + 1e-9) - 1e-7 * Math.abs(d - id); if (sc > best) { best = sc; bd = d; } }
        let bp = bd * D, bs = -1e30; for (let c = Math.max(lo, bp - D); c <= Math.min(hi, bp + D); c++) { let cr = 0, en = 0; for (let i = 0; i < Hs; i += 2) { const a = mono(c + i); cr += a * mono(tp + i); en += a * a; }
          const sc = cr / Math.sqrt(en + 1e-9) - 1e-7 * Math.abs(c - ideal); if (sc > bs) { bs = sc; bp = c; } }
        pos = bp; } }
    const w = k === 0 ? win0 : win, lim = Math.min(N, outLen - op), src = Math.min(N, n - pos);
    for (let c = 0; c < nc; c++) { const xc = chs[c], oc = out[c]; for (let i = 0; i < lim && i < src; i++) oc[op + i] += xc[pos + i] * w[i]; }
    prev = pos; if (prog && (k & 63) === 0) prog(k / frames);
  }
  return out;
}
/** Semitones and tempo (1 = 100%). Linked: one resample (the tempo decides the pitch). Separate: stretch to p/tempo, then resample by p. Consumes chs. */
export function keyTempo(chs, sr, semi, tempo, linked, prog) {
  prog = prog || (() => { }); const p = speedOfSemi(semi);
  if (linked) return Math.abs(tempo - 1) < 1e-4 ? chs : resample(chs, tempo);
  const alpha = p / tempo, rs = Math.abs(p - 1) > 1e-4; let x = chs;
  if (Math.abs(alpha - 1) > 1e-4) { x = wsola(x, sr, alpha, f => prog(f * (rs ? .9 : 1))); chs.length = 0; }
  if (rs) x = resample(x, p);
  return x;
}

/* ---------- loudness (ITU-R BS.1770-4 / EBU R128) ---------- */
/** The two K-weighting biquads for a sample rate: [shelf, high-pass], each { b: [b0, b1, b2], a: [1, a1, a2] }. */
export function kWeighting(sr) {
  let f0 = 1681.974450955533, G = 3.999843853973347, Q = 0.7071752369554196, K = Math.tan(Math.PI * f0 / sr);
  const Vh = Math.pow(10, G / 20), Vb = Math.pow(Vh, 0.4996667741545416), a0 = 1 + K / Q + K * K;
  const shelf = { b: [(Vh + Vb * K / Q + K * K) / a0, 2 * (K * K - Vh) / a0, (Vh - Vb * K / Q + K * K) / a0], a: [1, 2 * (K * K - 1) / a0, (1 - K / Q + K * K) / a0] };
  f0 = 38.13547087602444; Q = 0.5003270373238773; K = Math.tan(Math.PI * f0 / sr); const d = 1 + K / Q + K * K;
  const hp = { b: [1, -2, 1], a: [1, 2 * (K * K - 1) / d, (1 - K / Q + K * K) / d] };
  return [shelf, hp];
}
/**
 * Integrated loudness in LUFS (gated: blocks of 400 ms, 75% overlap, absolute gate -70 LUFS, relative gate -10 LU), plus the sample peak
 * (linear) and the loudest 400 ms block (LUFS). Channels count with weight 1 (mono and stereo; no surround). -Infinity when silent.
 * Streams through the audio once with no full-length buffers.
 */
export function loudness(chs, sr, prog) {
  const n = chs[0].length, step = Math.max(1, Math.round(sr * 0.1)), nsub = Math.ceil(n / step), sub = new Float64Array(nsub), [S, H] = kWeighting(sr); let peak = 0;
  const [b0, b1, b2] = S.b, [, a1, a2] = S.a, [c0, c1, c2] = H.b, [, d1, d2] = H.a;
  for (let c = 0; c < chs.length; c++) { const x = chs[c]; let x1 = 0, x2 = 0, y1 = 0, y2 = 0, w1 = 0, w2 = 0, z1 = 0, z2 = 0;
    for (let s = 0; s < nsub; s++) { const e = Math.min(n, (s + 1) * step); let acc = 0;
      for (let i = s * step; i < e; i++) { const v = x[i], av = v < 0 ? -v : v; if (av > peak) peak = av;
        const y = b0 * v + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2; x2 = x1; x1 = v; y2 = y1; y1 = y;
        const z = c0 * y + c1 * w1 + c2 * w2 - d1 * z1 - d2 * z2; w2 = w1; w1 = y; z2 = z1; z1 = z; acc += z * z; }
      sub[s] += acc; if (prog && (s & 1023) === 0) prog((c + s / nsub) / chs.length); } }
  /* 400 ms blocks every 100 ms: the mean square of four sub-blocks (a song shorter than 400 ms is one block) */
  const nb = Math.max(1, nsub - 3), z = new Float64Array(nb);
  for (let k = 0; k < nb; k++) { let s = 0, len = 0; for (let j = k; j < Math.min(nsub, k + 4); j++) { s += sub[j]; len += Math.min(n, (j + 1) * step) - j * step; } z[k] = len ? s / len : 0; }
  const L = v => v > 0 ? -0.691 + 10 * Math.log10(v) : -Infinity; let max = -Infinity;
  let s1 = 0, n1 = 0; for (let k = 0; k < nb; k++) { const l = L(z[k]); if (l > max) max = l; if (l > -70) { s1 += z[k]; n1++; } }
  if (!n1) return { lufs: -Infinity, peak, max };
  const rel = L(s1 / n1) - 10; let s2 = 0, n2 = 0; for (let k = 0; k < nb; k++) if (L(z[k]) > -70 && L(z[k]) > rel) { s2 += z[k]; n2++; }
  return { lufs: n2 ? L(s2 / n2) : -Infinity, peak, max };
}
export const dbToGain = db => Math.pow(10, db / 20);
export const gainToDb = g => 20 * Math.log10(g);
/** Multiply every sample by a linear gain, in place. */
export function applyGain(chs, g) { if (g === 1) return chs; for (const x of chs) for (let i = 0; i < x.length; i++) x[i] *= g; return chs; }
/** Fade in over fin seconds and out over fout seconds (a quarter sine: smooth, no click), in place. */
export function applyFades(chs, sr, fin, fout) {
  const n = chs[0].length, a = Math.min(n, Math.round((fin || 0) * sr)), b = Math.min(n, Math.round((fout || 0) * sr));
  for (const x of chs) { for (let i = 0; i < a; i++) x[i] *= Math.sin(i / a * Math.PI / 2); for (let i = 0; i < b; i++) x[n - 1 - i] *= Math.sin(i / b * Math.PI / 2); }
  return chs;
}
/** Sample peak (linear) over every channel. */
export function peakOf(chs) { let p = 0; for (const x of chs) for (let i = 0; i < x.length; i++) { const v = x[i] < 0 ? -x[i] : x[i]; if (v > p) p = v; } return p; }
/**
 * Look-ahead peak limiter: no sample ends up above `ceiling` (linear). The gain needed at each sample is spread over `attack` seconds
 * either side (a minimum then an average over the same window, so the result never exceeds what was needed), then recovers over `release`.
 * Offline, so it looks ahead without delaying the audio. In place; returns how much it turned down at most (dB, 0 when untouched).
 */
export function limit(chs, sr, ceiling, attack = 0.0025, release = 0.08) {
  const n = chs[0].length; if (!n || peakOf(chs) <= ceiling) return 0;
  const h = Math.max(1, Math.round(attack * sr)), need = new Float32Array(n), mn = new Float32Array(n);
  for (let i = 0; i < n; i++) { let m = 0; for (const x of chs) { const v = x[i] < 0 ? -x[i] : x[i]; if (v > m) m = v; } need[i] = m > ceiling ? ceiling / m : 1; }
  /* sliding minimum over [i-h, i+h] with a monotonic queue */
  const q = new Int32Array(2 * h + 2), Q = q.length; let qh = 0, qt = 0;
  for (let i = 0; i < n + h; i++) { if (i < n) { while (qt > qh && need[q[(qt - 1) % Q]] >= need[i]) qt--; q[qt % Q] = i; qt++; }
    const j = i - h; if (j < 0) continue; while (q[qh % Q] < j - h) qh++; mn[j] = need[q[qh % Q]]; }
  /* average of the minimum over the same window, written back into need */
  let s = 0; for (let i = 0; i <= Math.min(h, n - 1); i++) s += mn[i];
  for (let i = 0; i < n; i++) { const lo = Math.max(0, i - h), hi = Math.min(n - 1, i + h); need[i] = s / (hi - lo + 1); if (i + h + 1 < n) s += mn[i + h + 1]; if (i - h >= 0) s -= mn[i - h]; }
  const rel = 1 - Math.exp(-1 / (release * sr)); let g = 1, least = 1;
  for (let i = 0; i < n; i++) { const t = need[i]; g = t < g ? t : g + (t - g) * rel; if (g < least) least = g; for (const x of chs) x[i] *= g; }
  /* rounding in the running sums can leave a hair over: clip the last 1e-6 */
  for (const x of chs) for (let i = 0; i < n; i++) { if (x[i] > ceiling) x[i] = ceiling; else if (x[i] < -ceiling) x[i] = -ceiling; }
  return -gainToDb(least);
}
/** Bring a song to a loudness target (LUFS): measure, change the gain, then limit peaks at ceilingDb (dBFS). In place. */
export function normalize(chs, sr, target, ceilingDb = -1) {
  const m = loudness(chs, sr); if (!isFinite(m.lufs)) return { before: m.lufs, gainDb: 0, limitedDb: 0, after: m.lufs };
  const gainDb = target - m.lufs; applyGain(chs, dbToGain(gainDb)); const limitedDb = limit(chs, sr, dbToGain(ceilingDb));
  return { before: m.lufs, gainDb, limitedDb };
}

/* ---------- drawing and files ---------- */
/** Peaks for a bar waveform: for each block of B samples the loudest sample and the mean square (all channels). */
export function wavePeaks(chs, B) {
  const n = chs[0].length, nb = Math.max(1, Math.ceil(n / B)), pk = new Float32Array(nb), sq = new Float32Array(nb), nc = chs.length; let peak = 0;
  for (let b = 0; b < nb; b++) { let m = 0, e = 0; const s1 = Math.min(n, (b + 1) * B); for (let i = b * B; i < s1; i++) for (let c = 0; c < nc; c++) { const v = chs[c][i], a = v < 0 ? -v : v; if (a > m) m = a; e += v * v; }
    pk[b] = m; sq[b] = e / nc / Math.max(1, s1 - b * B); if (m > peak) peak = m; }
  return { n, B, pk, sq, peak };
}
/** A PCM WAV file (16 or 24 bit) as bytes, written straight from the channels. */
export function encodeWav(chs, sr, bits) {
  const by = bits === 24 ? 3 : 2, ch = chs.length, n = chs[0].length, buf = new ArrayBuffer(44 + n * ch * by), dv = new DataView(buf), u8 = new Uint8Array(buf);
  const w = (o, t) => { for (let i = 0; i < t.length; i++) u8[o + i] = t.charCodeAt(i); };
  w(0, 'RIFF'); dv.setUint32(4, 36 + n * ch * by, true); w(8, 'WAVEfmt '); dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, ch, true); dv.setUint32(24, sr, true);
  dv.setUint32(28, sr * ch * by, true); dv.setUint16(32, ch * by, true); dv.setUint16(34, by * 8, true); w(36, 'data'); dv.setUint32(40, n * ch * by, true);
  let o = 44;
  for (let i = 0; i < n; i++) for (let c = 0; c < ch; c++) { let v = chs[c][i]; v = v > 1 ? 1 : v < -1 ? -1 : v;
    if (by === 2) { const x = Math.round(v < 0 ? v * 32768 : v * 32767); u8[o] = x & 255; u8[o + 1] = (x >> 8) & 255; o += 2; }
    else { const x = Math.round(v < 0 ? v * 8388608 : v * 8388607); u8[o] = x & 255; u8[o + 1] = (x >> 8) & 255; u8[o + 2] = (x >> 16) & 255; o += 3; } }
  return buf;
}

/* ---------- the whole edit, and the Worker ---------- */
/**
 * One edit from start to finish, on audio that is already trimmed (the page slices it, so only the kept part travels). Consumes chs.
 * o: { semi, tempo, linked, gainDb, fadeIn, fadeOut, target (LUFS or null), ceilingDb, bits, wav }
 * Returns { chs | wav, sr, n, lufs (after), peak, gainDb (total applied), limitedDb }.
 */
export function render(chs, sr, o, prog) {
  o = o || {}; prog = prog || (() => { });
  let x = chs; const semi = o.semi || 0, tempo = o.tempo || 1, kt = o.linked ? Math.abs(tempo - 1) > 1e-4 : Math.abs(semi) > 1e-4 || Math.abs(tempo - 1) > 1e-4;
  if (kt) x = keyTempo(x, sr, semi, tempo, !!o.linked, f => prog(f * .8));
  let g = o.gainDb || 0, before = null;
  if (o.target != null && isFinite(o.target)) { const m = loudness(x, sr); before = m.lufs; if (isFinite(m.lufs)) g += o.target - m.lufs; }
  applyGain(x, dbToGain(g)); applyFades(x, sr, o.fadeIn, o.fadeOut);
  const limitedDb = (g > 0 || o.target != null || peakOf(x) > 1) ? limit(x, sr, dbToGain(o.ceilingDb == null ? -1 : o.ceilingDb)) : 0;
  prog(.95); const after = o.measure === false ? null : loudness(x, sr);
  const res = { sr, n: x[0].length, gainDb: g, limitedDb, before, lufs: after && after.lufs, peak: after && after.peak };
  if (o.wav) res.wav = encodeWav(x, sr, o.bits || 16); else res.chs = x;
  return res;
}
/**
 * Worker message handler. Message: { op: 'render' | 'measure' | 'normalize', chs, sr, o }. Replies through post(message, transfer):
 * { prog } while working, then { ok: result } or { err }. The page builds the Worker as
 *   `const DSP = (<CompassDSPFactory source>)(); onmessage = e => DSP.handle(e.data, (m, t) => postMessage(m, t || []));`
 */
export function handle(d, post) {
  try {
    const prog = p => post({ prog: p });
    if (d.op === 'measure') return post({ ok: loudness(d.chs, d.sr, prog) });
    if (d.op === 'render') { const r = render(d.chs, d.sr, d.o, prog); return post({ ok: r }, r.wav ? [r.wav] : r.chs.map(a => a.buffer)); }
    post({ err: 'Unknown operation ' + d.op });
  } catch (e) { post({ err: String(e && e.message || e) }); }
}
