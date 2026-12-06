// Stem splitting, the real thing without a window: page/stems-engine.js (chunking, overlap-add) + stems-main.js (onnxruntime-node) + the actual model.
// Needs the model: STEMS_MODEL=/path/htdemucs_fp16weights.onnx (or desktop/models/). Without it the model part is skipped. Takes about a minute on a processor.
// Also checks the browser model's spectrogram code against the same model (STEMS_PIECES=/folder with htdemucs_p00.onnx ... p20.onnx).
process.env.COMPASS_STEMS_MODEL = process.env.COMPASS_STEMS_MODEL || process.env.STEMS_MODEL || '';
const path = require('path'), fs = require('fs'); global.self = global; global.window = undefined;
require('../../page/stems-engine.js'); const C = global.CompassStems, N = C.N;
let pass = 0, fail = 0; const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL ' + m); } };
const rnd = (() => { let s = 7; return () => (s = (s * 16807) % 2147483647) / 2147483647 - .5; })();
function song(sec) { const n = Math.round(sec * 44100), L = new Float32Array(n), R = new Float32Array(n);
  for (let i = 0; i < n; i++) { const t = i / 44100, b = .3 * Math.sin(2 * Math.PI * 55 * t), l = .15 * Math.sin(2 * Math.PI * (440 + 40 * Math.sin(t * 3)) * t), k = (i % 22050) < 3000 ? rnd() * Math.exp(-(i % 22050) / 500) : 0, h = (i % 11025) < 600 ? rnd() * .3 * Math.exp(-(i % 11025) / 100) : 0;
    L[i] = b + l + k + h; R[i] = b * .9 + l * 1.1 + k + h * .8; } return [L, R]; }
(async () => {
  /* chunking and overlap-add, with a stand-in model that returns each stem as the mix times a constant: the joined result must be exact */
  for (const total of [1000, N, N + 1, 2 * N + 5, 1234567]) { const p = C.plan(total); ok(p[0] === 0 && p[p.length - 1] + N >= total || total <= N, 'plan covers ' + total); ok(p.every((s, i) => i === 0 || s > p[i - 1]), 'plan increasing ' + total); ok(p.length === 1 || p[p.length - 1] === total - N, 'last chunk ends at the end ' + total);
    const mix = song(total / 44100); mix[0] = mix[0].subarray(0, total); mix[1] = mix[1].subarray(0, total);
    const seen = []; const out = await C.separate(mix, async (x, k) => { seen.push(k); const y = new Float32Array(8 * N); for (let st = 0; st < 4; st++) for (let c = 0; c < 2; c++) for (let i = 0; i < N; i++) y[(st * 2 + c) * N + i] = x[c * N + i] * (st + 1) * .1; return y; }, {});
    let worst = 0; for (let st = 0; st < 4; st++) for (let c = 0; c < 2; c++) for (let i = 0; i < total; i++) worst = Math.max(worst, Math.abs(out[st][c][i] - mix[c][i] * (st + 1) * .1));
    ok(worst < 1e-5 && seen.length === p.length, 'overlap-add exact for ' + total + ' (worst ' + worst + ')'); }
  { const ac = new AbortController(); let n = 0; try { await C.separate(song(30), async () => { if (++n === 2) ac.abort(); return new Float32Array(8 * N); }, { signal: ac.signal }); ok(false, 'abort'); } catch (e) { ok(e.name === 'AbortError' && n === 2, 'cancel stops between chunks'); } }
  /* the native path with the model */
  const sm = require('../stems-main.js'), handlers = {}, h = sm.register({ handle: (n, f) => { handlers[n] = f; } }), model = sm.modelFile();
  if (!model) console.log('SKIP model: set STEMS_MODEL'); else {
     const info = await handlers['tp-stems-info'](); ok(info.available, 'engine and model found: ' + info.reason);
    const mix = song(20), prog = []; let t0 = Date.now();
    const out = await C.separate(mix, x => handlers['tp-stems-run']({}, x), { onProgress: p => prog.push(p.chunk + '/' + p.chunks) });
    console.log('20 s song:', prog.join(' '), (Date.now() - t0) / 1000 + ' s,', (await handlers['tp-stems-info']()).provider);
    ok(prog.length === C.plan(mix[0].length).length, 'one progress per chunk'); const e = out.map(s => { let a = 0; for (let i = 0; i < s[0].length; i++) a += s[0][i] * s[0][i] + s[1][i] * s[1][i]; return Math.sqrt(a / s[0].length / 2); });
    ok(e.every(Number.isFinite) && out[0][0].length === mix[0].length, 'no NaN, same length'); ok(e[1] > e[3] && e[1] > e[0], 'the bass stem holds the bass (' + e.map(v => v.toFixed(3)).join(' ') + ')');
    let d = 0, a = 0; for (let c = 0; c < 2; c++) for (let i = 0; i < mix[0].length; i++) { const s = out[0][c][i] + out[1][c][i] + out[2][c][i] + out[3][c][i]; d += (s - mix[c][i]) ** 2; a += mix[c][i] ** 2; }
    ok(Math.sqrt(d / a) < .25, 'the four stems add up to the song (error ' + Math.sqrt(d / a).toFixed(3) + ')');
    try { await handlers['tp-stems-run']({}, new Float32Array(10)); ok(false, 'bad size'); } catch (er) { ok(/chunk size/.test(er.message), 'wrong chunk size is refused'); }
    await h.release();
  }
  /* the browser model's code (STFT in, iSTFT out) against the one-file model, one chunk, both on the processor */
  const pdir = process.env.STEMS_PIECES, ort = (() => { try { return require('onnxruntime-node'); } catch (e) { return null; } })(), model2 = require('../stems-main.js').modelFile();
  if (!pdir || !model2 || !ort) console.log('SKIP browser pieces: set STEMS_PIECES'); else {
    const x = new Float32Array(2 * N), m = song(N / 44100); x.set(m[0].subarray(0, N), 0); x.set(m[1].subarray(0, N), N);
    const mono = await ort.InferenceSession.create(model2, { executionProviders: ['cpu'] }), ref = Float32Array.from((await mono.run({ mix: new ort.Tensor('float32', x, [1, 2, N]) })).stems.data); await mono.release();
    const feeds = { mix: new ort.Tensor('float32', x, [1, 2, N]), mag: new ort.Tensor('float32', C.stftMag(x), [1, 4, 2048, 336]) };
    for (const p of C.MODEL.pieces) { const inp = {}; p.inputs.forEach(n => inp[n] = feeds[n]); const s = await ort.InferenceSession.create((f => fs.existsSync(f) ? f : path.join(pdir, 'p' + p.n + '.onnx'))(path.join(pdir, p.file)), { executionProviders: ['cpu'] }); const r = await s.run(inp); await s.release(); p.outputs.forEach(n => feeds[n] = r[n]); }
    const per = 4 * 2048 * 336, out = new Float32Array(8 * N); for (let s = 0; s < 4; s++) C.istftAdd(feeds.x.data.subarray(s * per, (s + 1) * per), feeds.xt.data.subarray(s * 2 * N, (s + 1) * 2 * N), out.subarray(s * 2 * N, (s + 1) * 2 * N));
    for (let s = 0; s < 4; s++) { let a = 0, dd = 0; for (let i = 0; i < 2 * N; i++) { a += ref[s * 2 * N + i] ** 2; dd += (ref[s * 2 * N + i] - out[s * 2 * N + i]) ** 2; } ok(Math.sqrt(dd / (a + 1e-30)) < .03, 'pieces chain matches the one-file model on ' + C.NAMES[s] + ' (' + Math.sqrt(dd / (a + 1e-30)).toFixed(4) + ')'); }
  }
  console.log(pass + ' passed, ' + fail + ' failed'); process.exit(fail ? 1 : 0);
})().catch(e => { console.log('FAIL crash', e); process.exit(1); });
