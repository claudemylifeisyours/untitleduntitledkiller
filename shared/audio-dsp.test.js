// Unit tests for shared/audio-dsp.js (the track editor's audio math). Run: node --test shared/audio-dsp.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as D from './audio-dsp.js';

const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what || ''} ${a} is not within ${tol} of ${b}`);
const sine = (sr, sec, hz, amp, ch = 1) => { const n = Math.round(sr * sec); return [...Array(ch)].map(() => { const x = new Float32Array(n); for (let i = 0; i < n; i++) x[i] = amp * Math.sin(2 * Math.PI * hz * i / sr); return x; }); };
const hzOf = (x, sr) => { const a = Math.floor(x.length * .25), b = Math.floor(x.length * .75); let z = 0; for (let i = a + 1; i < b; i++) if ((x[i - 1] < 0) !== (x[i] < 0)) z++; return z / 2 / ((b - a) / sr); };

test('trim: the start rounds down, the end rounds up, clamped to the song', () => {
  assert.deepEqual(D.trimRange(1000, 5000, 1.0004, 3.0001), [1000, 3001]);
  assert.deepEqual(D.trimRange(1000, 5000, -1, 99), [0, 5000]);
  assert.deepEqual(D.trimRange(1000, 5000, 4, 2), [4000, 4000]);
});

test('split: parts touch exactly, cover the kept range, ignore points outside it or doubled', () => {
  const sr = 44100, n = sr * 10, parts = D.splitRanges(sr, n, 1.25, 9.5, [7.123456, 3.3, 0.5, 9.9, 3.3]);
  assert.equal(parts.length, 3);
  assert.equal(parts[0][0], D.trimRange(sr, n, 1.25, 9.5)[0]); assert.equal(parts[2][1], D.trimRange(sr, n, 1.25, 9.5)[1]);
  for (let i = 1; i < parts.length; i++) assert.equal(parts[i][0], parts[i - 1][1], 'no gap or overlap');
  assert.equal(parts[1][0], Math.round(3.3 * sr)); assert.equal(parts[2][0], Math.round(7.123456 * sr));
  const total = parts.reduce((s, [a, b]) => s + b - a, 0), [a, b] = D.trimRange(sr, n, 1.25, 9.5); assert.equal(total, b - a);
  assert.equal(D.splitRanges(sr, n, 0, 10, []).length, 1);
});

test('slice: copies, with a 3 ms declick ramp only where the cut is inside the audio', () => {
  const x = new Float32Array(1000).fill(1), [o] = D.slice([x], 100, 900, 1000, true);
  assert.equal(o.length, 800); assert.equal(o[0], 0); assert.equal(o[400], 1); assert.ok(o[799] < .5); assert.equal(x[100], 1, 'source untouched');
  const [o2] = D.slice([x], 0, 1000, 1000, true); assert.equal(o2[0], 1); assert.equal(o2[999], 1);
});

test('silence: first and last sample above the threshold', () => {
  const x = new Float32Array(100); x[10] = .5; x[80] = -.5; assert.deepEqual(D.silence([x], .1), { first: 10, last: 80 });
  assert.equal(D.silence([new Float32Array(50)], .1), null);
});

test('boxInPlace matches a plain centred moving average', () => {
  const x = Float32Array.from({ length: 200 }, (_, i) => Math.sin(i * .37) + (i % 7) * .1), w = 5, h = 2, want = new Float32Array(200);
  for (let i = 0; i < 200; i++) { let s = 0, c = 0; for (let j = i - h; j <= i + h; j++) if (j >= 0 && j < 200) { s += x[j]; c++; } want[i] = s / c; }
  const got = D.boxInPlace(x.slice(), w); for (let i = 0; i < 200; i++) near(got[i], want[i], 1e-5, 'sample ' + i);
});

test('linked speed: +12 semitones is 200% speed; the length halves and the pitch doubles', () => {
  near(D.speedOfSemi(12), 2, 1e-12); near(D.semiOfSpeed(1.5), 7.019550008653875, 1e-9); near(D.speedOfSemi(D.semiOfSpeed(.8)), .8, 1e-12);
  const sr = 22050, [x] = sine(sr, 2, 440, .5), [y] = D.keyTempo([x], sr, 12, 2, true);
  assert.equal(y.length, D.ktLength(sr * 2, 12, 2, true)); near(y.length, sr, 2); near(hzOf(y, sr), 880, 880 * .02, 'Hz');
  const [z] = D.keyTempo(sine(sr, 2, 440, .5), sr, -12, .5, true); near(z.length, sr * 4, 2); near(hzOf(z, sr), 220, 220 * .02, 'Hz');
});

test('separate key and tempo: pitch without length, length without pitch', () => {
  const sr = 22050, n = sr * 2;
  const [a] = D.keyTempo(sine(sr, 2, 440, .5), sr, 5, 1, false), want = 440 * Math.pow(2, 5 / 12);
  near(a.length, n, n * .01, 'length stays'); near(hzOf(a, sr), want, want * .03, '+5 st Hz'); near(a.length, D.ktLength(n, 5, 1, false), 2);
  const [b] = D.keyTempo(sine(sr, 2, 440, .5), sr, 0, 1.5, false); near(b.length, n / 1.5, n * .01, '150% tempo length'); near(hzOf(b, sr), 440, 440 * .03, 'pitch stays');
  const [c] = D.keyTempo(sine(sr, 2, 440, .5), sr, -7, .5, false), w2 = 440 * Math.pow(2, -7 / 12); near(c.length, n * 2, n * .02); near(hzOf(c, sr), w2, w2 * .04);
  const x = sine(sr, 1, 440, .5); assert.equal(D.keyTempo(x, sr, 0, 1, false)[0].length, sr, 'no change is no change');
});

test('wsola keeps the level (the Hann frames add up to 1)', () => {
  const sr = 22050, [y] = D.wsola(sine(sr, 2, 300, .5), sr, 1.3); let m = 0; for (let i = sr; i < y.length - sr * .2; i++) m = Math.max(m, Math.abs(y[i])); near(m, .5, .05, 'peak');
});

test('K-weighting coefficients at 48 kHz match BS.1770-4', () => {
  const [s, h] = D.kWeighting(48000);
  [1.53512485958697, -2.69169618940638, 1.19839281085285].forEach((v, i) => near(s.b[i], v, 1e-9));
  [-1.69065929318241, 0.73248077421585].forEach((v, i) => near(s.a[i + 1], v, 1e-9));
  [-1.99004745483398, 0.99007225036621].forEach((v, i) => near(h.a[i + 1], v, 1e-9));
});

test('loudness: a 1 kHz sine at -20 dBFS in both channels reads -20 LUFS; in one channel -23 LUFS', () => {
  for (const sr of [44100, 48000]) {
    const st = D.loudness(sine(sr, 5, 1000, .1, 2), sr); near(st.lufs, -20, .1, 'stereo @' + sr); near(st.peak, .1, 1e-4);
    near(D.loudness(sine(sr, 5, 1000, .1, 1), sr).lufs, -23.01, .1, 'mono @' + sr);
  }
  assert.equal(D.loudness([new Float32Array(48000)], 48000).lufs, -Infinity, 'silence');
});

test('loudness gating: silence between loud parts does not pull the level down', () => {
  const sr = 48000, [a] = sine(sr, 3, 1000, .1, 1), x = new Float32Array(sr * 9); x.set(a, 0); x.set(a, sr * 6);
  near(D.loudness([x], sr).lufs, D.loudness([a], sr).lufs, .3); /* only the blocks that straddle an edge count a little low */
  const q = Float32Array.from(x, (v, i) => i >= sr * 3 && i < sr * 6 ? Math.sin(2 * Math.PI * 1000 * i / sr) * .001 : v); /* -60 dB: under the relative gate */
  near(D.loudness([q], sr).lufs, D.loudness([a], sr).lufs, .3);
});

test('normalize brings songs of different levels to the same LUFS and keeps peaks under the ceiling', () => {
  const sr = 44100, loud = sine(sr, 3, 220, .9, 2), quiet = sine(sr, 3, 220, .05, 2);
  const r1 = D.normalize(loud, sr, -14), r2 = D.normalize(quiet, sr, -14);
  near(D.loudness(loud, sr).lufs, -14, .3, 'loud'); near(D.loudness(quiet, sr).lufs, -14, .3, 'quiet'); assert.ok(r1.gainDb < 0 && r2.gainDb > 0);
  assert.ok(D.peakOf(loud) <= D.dbToGain(-1) + 1e-6 && D.peakOf(quiet) <= D.dbToGain(-1) + 1e-6);
});

test('limiter: nothing above the ceiling, quiet parts untouched, no clicks', () => {
  const sr = 44100, n = sr * 2, x = new Float32Array(n); for (let i = 0; i < n; i++) x[i] = (i > sr * .5 && i < sr * .6 ? 1.6 : .2) * Math.sin(2 * Math.PI * 200 * i / sr);
  const red = D.limit([x], sr, .5); assert.ok(red > 9 && red < 11, 'about 10 dB off the loud burst: ' + red);
  assert.ok(D.peakOf([x]) <= .5 + 1e-6); near(x[Math.round(sr * 1.5) + 55], .2 * Math.sin(2 * Math.PI * 200 * (Math.round(sr * 1.5) + 55) / sr), 1e-4, 'recovered');
  let jump = 0; for (let i = 1; i < n; i++) jump = Math.max(jump, Math.abs(x[i] - x[i - 1])); assert.ok(jump < .06, 'smooth: ' + jump);
  assert.equal(D.limit([new Float32Array(10).fill(.1)], sr, .5), 0, 'under the ceiling: untouched');
});

test('fades and gain', () => {
  const x = [new Float32Array(1000).fill(1)]; D.applyFades(x, 1000, .1, .2); assert.equal(x[0][0], 0); near(x[0][100], 1, 1e-9); near(x[0][999], 0, 1e-9); assert.ok(x[0][900] < 1);
  const y = [new Float32Array(4).fill(.5)]; D.applyGain(y, D.dbToGain(6.0206)); near(y[0][0], 1, 1e-4); near(D.gainToDb(2), 6.0206, 1e-4);
});

test('render: trim is done by the page; key, tempo, loudness and fades in one go, as WAV bytes', () => {
  const sr = 22050, r = D.render(sine(sr, 2, 440, .3, 2), sr, { semi: 0, tempo: 1.25, linked: false, target: -16, fadeIn: .1, fadeOut: .1, wav: true, bits: 16 });
  near(r.n, sr * 2 / 1.25, sr * .02); near(r.lufs, -16, .4); assert.ok(r.wav instanceof ArrayBuffer);
  const dv = new DataView(r.wav); assert.equal(String.fromCharCode(...new Uint8Array(r.wav, 0, 4)), 'RIFF'); assert.equal(dv.getUint16(22, true), 2); assert.equal(dv.getUint32(24, true), sr); assert.equal(dv.getUint32(40, true), r.n * 4);
  assert.equal(r.wav.byteLength, 44 + r.n * 4);
});

test('encodeWav: 24-bit full scale and sign', () => {
  const b = D.encodeWav([Float32Array.from([1, -1, 0, 2])], 8000, 24), u = new Uint8Array(b);
  assert.deepEqual([...u.slice(44, 47)], [0xff, 0xff, 0x7f]); assert.deepEqual([...u.slice(47, 50)], [0, 0, 0x80]); assert.deepEqual([...u.slice(53, 56)], [0xff, 0xff, 0x7f], 'clipped');
});

test('handle: the Worker protocol answers progress and a result, and errors as messages', () => {
  const got = []; D.handle({ op: 'measure', chs: sine(8000, 1, 500, .1, 1), sr: 8000 }, m => got.push(m));
  assert.ok(got.some(m => 'prog' in m)); const last = got[got.length - 1]; assert.ok(last.ok && isFinite(last.ok.lufs));
  const e = []; D.handle({ op: 'nope' }, m => e.push(m)); assert.ok(e[0].err);
});
