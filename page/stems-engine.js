/* Stem splitting engine (shared by the desktop app, the web version and the phone).
   Splits a song into drums, bass, other and vocals with htdemucs (Demucs v4, MIT licence, Meta AI). Everything runs on the user's own device.

   CompassStems.stemSplit(audioBuffer, { onProgress, signal }) -> { names, sampleRate, backend, provider, stems: [{ name, left, right, toBuffer() }] }
   - resamples to 44.1 kHz and makes mono / multichannel songs stereo, cuts the song into 7.8 s chunks that overlap by an eighth, and joins
     the results with a linear cross-fade (every sample is divided by the sum of the fade weights that reached it);
   - desktop (window.tpDesktop.stems): the chunks go to onnxruntime-node in the app's shell (DirectML on Windows when it works, else the processor);
   - web and phone: onnxruntime-web on WebGPU, in a Worker, with the 21-piece browser export of htdemucs (monteslu/htdemucs-web-onnx). The pieces are
     downloaded once from a pinned Hugging Face revision, checked against their SHA-256 and kept in Cache Storage. Without WebGPU the same pieces run
     on the processor through WebAssembly (checked: same result, about 10 times slower).
   The same file is the Worker's code (compassStemsFactory is stringified into the Worker), so it must stay a single self-contained function. */
function compassStemsFactory(G) {
  'use strict';
  const SR = 44100, N = 343980, OV = N >> 3, STRIDE = N - OV, NAMES = ['drums', 'bass', 'other', 'vocals'];
  const NFFT = 4096, HOP = 1024, FR = 2048, TF = 336; /* htdemucs spectrogram: 4096-point FFT, hop 1024, 2048 bins kept, 336 frames per chunk */
  const MAX_SECONDS = 15 * 60; /* four stems of float32 stereo take about 1.3 GB at this length */
  const ORT_VER = '1.20.1', ORT_BASE = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@' + ORT_VER + '/dist/';
  /* desktop model: one file, shipped in the installer (see .github/workflows/build-windows.yml, which downloads it from this pinned revision and checks the hash) */
  const NATIVE = { repo: 'adowu/htdemucs-onnx', rev: 'e6b688a9a9f977e2efaba79d0f18b9b0cfc606ea', file: 'htdemucs_fp16weights.onnx', size: 165612636, sha256: 'd05c269d0178d2a72ad484b10b11dd370193fc923201c3b27a99f848745db70a' };
  /* browser model: 21 pieces run in order, each fed from a name -> tensor map that starts with mix and mag */
  const WEB_REPO = 'monteslu/htdemucs-web-onnx', WEB_REV = 'a4a57cc0cf707e5b9a3e6ad3c2c4b21fcbe608c1', CACHE = 'compass-stems-htdemucs-web-1';
  const PIECES = [
    ['00', 28110, 'dc981b294afd05180890334d7a1994bd01af049c828634f5e9589c996baf9342', ['mag', 'mix'], ['/Div_1_output_0', '/Unsqueeze_1_output_0', '/Unsqueeze_2_output_0', '/Unsqueeze_3_output_0', '/Unsqueeze_output_0', '/encoder.0/dconv/Add_output_0']],
    ['01', 16551977, 'a3dbe16bfa14cc438bc9906e7949658794d4df8a23260815d4ebc7bbaa0e2cba', ['/encoder.0/dconv/Add_output_0'], ['/Add_2_output_0']],
    ['02', 293808, '2dd65ec05b6d1b3eba32394b7c39c3081d7086542373a5011e01a414b4f8504e', ['/Add_2_output_0'], ['/encoder.1/Mul_2_output_0']],
    ['03', 6207085, 'e306ad650ef8f41c34f5c68b0f25fbc2d9944ebecc810dddfd00e96f9370bf82', ['/encoder.1/Mul_2_output_0'], ['/crosstransformer/Reshape_5_output_0', '/encoder.2/Mul_2_output_0', '/encoder.3/Mul_2_output_0']],
    ['04', 21052, 'b67b06ddbacdce6d25f3c2390018b1c3cac81124e85e99abeaab223b7a5ea4bd', ['/Div_1_output_0'], ['/tencoder.0/dconv/Add_output_0']],
    ['05', 36401, '72800f59b4897a8d4768ae89a60712c24c3b35528348b6d3298a53cceed1df2a', ['/tencoder.0/dconv/Add_output_0'], ['/tencoder.0/Mul_2_output_0']],
    ['06', 293435, '3a13a16ba15a5a6b1afb99597ab4dc72333d002d634964017244b46fec14be7d', ['/tencoder.0/Mul_2_output_0'], ['/tencoder.1/Mul_2_output_0']],
    ['07', 6205601, '745602c473ea3887e483fd2ced4ed191356294c9591d0cf595c9cf048c81ebf1', ['/tencoder.1/Mul_2_output_0'], ['/crosstransformer/Transpose_6_output_0', '/tencoder.2/Mul_2_output_0', '/tencoder.3/Mul_2_output_0']],
    ['08', 16789948, '9885a20cd42090b0033c2dc9be4f236b15e930896d0040caf684f0600402e0a0', ['/crosstransformer/Reshape_5_output_0', '/crosstransformer/Transpose_6_output_0'], ['/crosstransformer/layers.0/norm_out/Transpose_1_output_0', '/crosstransformer/layers_t.0/norm_out/Transpose_1_output_0', 'Transpose_token_200_out0', 'Transpose_token_206_out0']],
    ['09', 12663168, 'c477f4ce84e2a936effab2a2c6260dba42a4062e02fddeb5f18afe1d2c757615', ['/crosstransformer/layers.0/norm_out/Transpose_1_output_0', '/crosstransformer/layers_t.0/norm_out/Transpose_1_output_0', 'Transpose_token_200_out0', 'Transpose_token_206_out0'], ['/crosstransformer/layers.1/norm_out/Transpose_1_output_0', '/crosstransformer/layers_t.1/norm_out/Transpose_1_output_0', 'Transpose_token_203_out0', 'Transpose_token_209_out0']],
    ['10', 12656234, '56cc39a9bb812a5cd4daefe0a0d903dc7b752866d88694b4e7063dcf764a6060', ['/crosstransformer/layers.1/norm_out/Transpose_1_output_0', '/crosstransformer/layers_t.1/norm_out/Transpose_1_output_0', 'Transpose_token_203_out0', 'Transpose_token_209_out0'], ['/crosstransformer/layers.2/norm_out/Transpose_1_output_0', '/crosstransformer/layers_t.2/norm_out/Transpose_1_output_0', 'Transpose_token_212_out0', 'Transpose_token_218_out0']],
    ['11', 12663251, '6bbb50b8afe31ea1dce6c9c2a5025d5dd35a05331841eeeade983ac443b21e09', ['/crosstransformer/layers.2/norm_out/Transpose_1_output_0', '/crosstransformer/layers_t.2/norm_out/Transpose_1_output_0', 'Transpose_token_212_out0', 'Transpose_token_218_out0'], ['/crosstransformer/layers.3/norm_out/Transpose_1_output_0', '/crosstransformer/layers_t.3/norm_out/Transpose_1_output_0', 'Transpose_token_215_out0', 'Transpose_token_221_out0']],
    ['12', 12655956, '857583f4618a255f675cb146aef3276cf3aca682a0df34c05c2913ef6197ed50', ['/crosstransformer/layers.3/norm_out/Transpose_1_output_0', '/crosstransformer/layers_t.3/norm_out/Transpose_1_output_0', 'Transpose_token_215_out0', 'Transpose_token_221_out0'], ['/Reshape_2_output_0', '/crosstransformer/layers_t.4/norm_out/Add_output_0']],
    ['13', 22007636, 'a72774f04ee131596066c9768f430f8671e85635a44b56972310e368a3a5f71b', ['/Reshape_2_output_0', '/crosstransformer/layers_t.4/norm_out/Add_output_0', '/encoder.3/Mul_2_output_0', '/tencoder.3/Mul_2_output_0'], ['/decoder.0/Mul_2_output_0', '/tdecoder.0/Mul_2_output_0']],
    ['14', 5149584, '90542229d4662c01e428282838d1b39b840dfce7f2081a4ac5157e7b6fd3b6e3', ['/decoder.0/Mul_2_output_0', '/encoder.2/Mul_2_output_0', '/tdecoder.0/Mul_2_output_0', '/tencoder.2/Mul_2_output_0'], ['/decoder.1/Mul_2_output_0', '/tdecoder.1/Mul_2_output_0']],
    ['15', 884773, 'e46d3a24d84627ed85b13328a07e2717a9ddfdfb7fe8e318739d08db022b97c3', ['/Add_2_output_0', '/decoder.1/Mul_2_output_0', '/encoder.1/Mul_2_output_0'], ['/decoder.3/Add_output_0']],
    ['16', 441716, '1f4acdec85a277613cc7929d4f51601ce0a58bee5f77034f437192b7a8db0d66', ['/tdecoder.1/Mul_2_output_0', '/tencoder.0/Mul_2_output_0', '/tencoder.1/Mul_2_output_0'], ['/tdecoder.3/Add_output_0']],
    ['17', 184145, '396a306a69ab388eb4b6773106c10862bb3249808109144c2d8e9b49c1d28988', ['/decoder.3/Add_output_0'], ['/decoder.3/dconv/Add_output_0']],
    ['18', 43437, '488d9cb2672cb1211a719a9170c76eef1cf1d278d832f8a756ce4cfa85836346', ['/Unsqueeze_1_output_0', '/Unsqueeze_output_0', '/decoder.3/dconv/Add_output_0'], ['x']],
    ['19', 73203, '331d197571f917b752416592b3cc776ede027a87258adf461d65bfd5753db327', ['/tdecoder.3/Add_output_0'], ['/tdecoder.3/dconv/Add_output_0']],
    ['20', 30725, 'b7acdfcda80ca8d1f23768af12ec8b93d5b46d5f3918629859380ee5d864777e', ['/Unsqueeze_2_output_0', '/Unsqueeze_3_output_0', '/tdecoder.3/dconv/Add_output_0'], ['xt']]
  ].map(([n, size, sha256, inputs, outputs]) => ({ n, file: 'htdemucs_p' + n + '.onnx', size, sha256, inputs, outputs, url: 'https://huggingface.co/' + WEB_REPO + '/resolve/' + WEB_REV + '/htdemucs_p' + n + '.onnx' }));
  const WEB_BYTES = PIECES.reduce((a, p) => a + p.size, 0);
  /* piece 0 starts with a normalisation that goes wrong in fp16 on WebGPU: those nodes stay on the CPU (from the model's README) */
  const CPU_NODES = ['/ReduceMean', '/Sub', '/Pow', '/ReduceMean_1', '/Clip', '/Sqrt', '/Add', '/Div', '/ReduceMean_2', '/Sub_1', '/Pow_1', '/ReduceMean_3', '/Clip_1', '/Sqrt_1', '/Add_1', '/Div_1'];

  const err = (message, code) => Object.assign(new Error(message), code ? { code } : {});
  const abortErr = () => Object.assign(new Error('Cancelled'), { name: 'AbortError', code: 'aborted' });

  /* ---------- chunking and overlap-add (shared by every backend; pure, testable in Node) ---------- */
  function plan(total) { /* where the chunks start; the last one is pulled back so it ends exactly at the end instead of being padded with silence */
    if (total <= N) return [0];
    const n = Math.ceil((total - N) / STRIDE) + 1, a = []; for (let i = 0; i < n; i++) a.push(Math.min(i * STRIDE, total - N)); return a; }
  function makeWindow() { /* linear fade in and out over the overlap; never exactly 0, so the very first and last samples still get a weight */
    const w = new Float32Array(N); for (let i = 0; i < N; i++) w[i] = Math.min(1, (i + 1) / (OV + 1), (N - i) / (OV + 1)); return w; }
  /* mix: [left, right] Float32Arrays at 44.1 kHz. runChunk(x: Float32Array(2 * N) as left then right, index) -> Float32Array(4 * 2 * N), laid out [stem][channel][sample].
     Returns [[left, right] x 4] in the order drums, bass, other, vocals. */
  async function separate(mix, runChunk, o) {
    o = o || {}; const total = mix[0].length, starts = plan(total), W = makeWindow();
    const out = NAMES.map(() => [new Float32Array(total), new Float32Array(total)]), wsum = new Float32Array(total);
    const start = k => { const s = starts[k], len = Math.min(N, total - s), x = new Float32Array(2 * N); x.set(mix[0].subarray(s, s + len), 0); x.set(mix[1].subarray(s, s + len), N); return runChunk(x, k); };
    let next = null; /* o.pipeline (desktop): the next chunk is sent before this one is joined, so the model never waits for the page */
    for (let k = 0; k < starts.length; k++) {
      if (o.signal && o.signal.aborted) throw abortErr();
      const s = starts[k], len = Math.min(N, total - s);
      const cur = next || start(k); next = null;
      if (o.pipeline && k + 1 < starts.length) { next = start(k + 1); next.catch(() => { }); }
      const y = await cur;
      if (o.signal && o.signal.aborted) throw abortErr();
      if (!y || y.length !== 8 * N) throw err('The model returned an unexpected result.', 'badout');
      let probe = 0; for (let i = 0; i < y.length; i += 997) probe += y[i];
      if (!isFinite(probe)) throw err('The model produced invalid audio on this device.', 'nan');
      for (let st = 0; st < 4; st++) for (let c = 0; c < 2; c++) { const b = (st * 2 + c) * N, d = out[st][c]; for (let i = 0; i < len; i++) d[s + i] += y[b + i] * W[i]; }
      for (let i = 0; i < len; i++) wsum[s + i] += W[i];
      if (o.onProgress) o.onProgress({ chunk: k + 1, chunks: starts.length, fraction: (k + 1) / starts.length });
    }
    for (let st = 0; st < 4; st++) for (let c = 0; c < 2; c++) { const d = out[st][c]; for (let i = 0; i < total; i++) d[i] /= wsum[i]; }
    return out;
  }

  /* ---------- the browser model needs the spectrogram done outside it: STFT in, iSTFT out (torch conventions: periodic Hann, normalized, reflect padding) ---------- */
  const FFT = (() => { /* complex radix-2 FFT of NFFT points */
    const rev = new Uint16Array(NFFT), cos = new Float64Array(NFFT / 2), sin = new Float64Array(NFFT / 2);
    for (let i = 0, b = Math.log2(NFFT); i < NFFT; i++) { let r = 0; for (let j = 0; j < b; j++) if (i & (1 << j)) r |= 1 << (b - 1 - j); rev[i] = r; }
    for (let i = 0; i < NFFT / 2; i++) { cos[i] = Math.cos(2 * Math.PI * i / NFFT); sin[i] = Math.sin(2 * Math.PI * i / NFFT); }
    return (re, im, inverse) => { /* in place; the inverse is not scaled */
      for (let i = 0; i < NFFT; i++) { const j = rev[i]; if (j > i) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
      const sg = inverse ? 1 : -1;
      for (let size = 2; size <= NFFT; size <<= 1) { const half = size >> 1, step = NFFT / size;
        for (let i = 0; i < NFFT; i += size) for (let j = 0, k = 0; j < half; j++, k += step) { const wr = cos[k], wi = sg * sin[k], a = i + j, b = a + half, tr = re[b] * wr - im[b] * wi, ti = re[b] * wi + im[b] * wr;
          re[b] = re[a] - tr; im[b] = im[a] - ti; re[a] += tr; im[a] += ti; } } };
  })();
  const HANN = (() => { const w = new Float64Array(NFFT); for (let i = 0; i < NFFT; i++) w[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / NFFT); return w; })();
  /* x: Float32Array(2 * N) (left, right) -> Float32Array(4 * FR * TF): channel (c * 2 + part) holds the real (0) or imaginary (1) part of channel c, [bin][frame] */
  function stftMag(x) {
    const PAD = HOP / 2 * 3, LE = HOP * Math.ceil(N / HOP), L1 = N + PAD + (PAD + LE - N), mag = new Float32Array(4 * FR * TF), re = new Float64Array(NFFT), im = new Float64Array(NFFT), sc = 1 / Math.sqrt(NFFT);
    const x1 = new Float32Array(L1);
    for (let c = 0; c < 2; c++) {
      const o = c * N; x1.set(x.subarray(o, o + N), PAD);
      for (let i = 1; i <= PAD; i++) x1[PAD - i] = x[o + i]; /* reflect, without repeating the edge sample */
      for (let i = 1; i <= L1 - PAD - N; i++) x1[PAD + N - 1 + i] = x[o + N - 1 - i];
      for (let t = 0; t < TF; t++) { const s = t * HOP; /* frame t of the trimmed spectrogram starts at sample t * HOP of the padded signal */
        for (let i = 0; i < NFFT; i++) { re[i] = x1[s + i] * HANN[i]; im[i] = 0; }
        FFT(re, im, false);
        for (let f = 0; f < FR; f++) { mag[(c * 2) * FR * TF + f * TF + t] = re[f] * sc; mag[(c * 2 + 1) * FR * TF + f * TF + t] = im[f] * sc; } } }
    return mag;
  }
  /* freq: the model's output for one stem, Float32Array(4 * FR * TF) laid out like the input; time: that stem's time branch, Float32Array(2 * N). Writes left, right into dst (2 * N). */
  function istftAdd(freq, time, dst) {
    const PAD = HOP / 2 * 3, FRAMES = TF + 4, LEN = HOP * (FRAMES - 1) + NFFT, re = new Float64Array(NFFT), im = new Float64Array(NFFT), env = new Float64Array(LEN), sc = Math.sqrt(NFFT);
    for (let i = 0; i < FRAMES; i++) for (let j = 0; j < NFFT; j++) env[i * HOP + j] += HANN[j] * HANN[j];
    for (let c = 0; c < 2; c++) {
      const y = new Float64Array(LEN), R = (c * 2) * FR * TF, I = (c * 2 + 1) * FR * TF;
      for (let t = 0; t < FRAMES; t++) {
        const tt = t - 2; /* two empty frames on each side, an empty bin above the 2048 kept */
        for (let f = 0; f < FR; f++) { const a = tt >= 0 && tt < TF ? freq[R + f * TF + tt] : 0, b = tt >= 0 && tt < TF ? freq[I + f * TF + tt] : 0; re[f] = a; im[f] = b; }
        re[FR] = 0; im[FR] = 0;
        for (let f = 1; f < FR; f++) { re[NFFT - f] = re[f]; im[NFFT - f] = -im[f]; } /* mirror: a real signal's spectrum */
        for (let f = FR + 1; f < NFFT; f++) { if (f > NFFT - FR) continue; re[f] = 0; im[f] = 0; }
        im[0] = 0; /* the DC bin of an irfft ignores its imaginary part */
        FFT(re, im, true);
        const s = t * HOP; for (let j = 0; j < NFFT; j++) y[s + j] += re[j] / NFFT * sc * HANN[j];
      }
      const base = c * N, off = NFFT / 2 + PAD; /* centre trim of the STFT, then the model's own padding */
      for (let i = 0; i < N; i++) { const e = env[off + i]; dst[base + i] = y[off + i] / (e > 1e-11 ? e : 1) + time[base + i]; }
    }
  }

  /* ---------- the browser backend: runs inside a Worker ---------- */
  const hex = buf => Array.from(new Uint8Array(buf), b => b.toString(16).padStart(2, '0')).join('');
  async function sha256(buf) { return hex(await crypto.subtle.digest('SHA-256', buf)); }
  async function fetchPiece(p, cache, onBytes) { /* from Cache Storage, else downloaded, checked and cached */
    const hit = await cache.match(p.url); if (hit) { const b = await hit.arrayBuffer(); if (b.byteLength === p.size) { onBytes(p.size, true); return b; } await cache.delete(p.url); }
    const r = await fetch(p.url, { credentials: 'omit' }); if (!r.ok || !r.body) throw err('The stem model could not be downloaded (' + r.status + ').', 'download');
    const rd = r.body.getReader(), parts = []; let got = 0;
    for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); got += value.length; onBytes(value.length, false); }
    const buf = new Uint8Array(got); let o = 0; for (const c of parts) { buf.set(c, o); o += c.length; }
    if (got !== p.size || (await sha256(buf.buffer)) !== p.sha256) throw err('The downloaded stem model did not match its checksum, so it was not used.', 'checksum');
    try { await cache.put(p.url, new Response(buf.slice(0), { headers: { 'content-type': 'application/octet-stream' } })); } catch (e) { /* storage full or blocked: it still works this time */ }
    return buf.buffer;
  }
  let ort = null, sessions = null;
  let provider = '';
  async function webInit(post, o) { /* WebGPU when the browser has it, else the processor through WebAssembly (about ten times slower) */
    let ad = null; try { ad = G.navigator && G.navigator.gpu ? await G.navigator.gpu.requestAdapter() : null; } catch (e) { }
    const want = o && o.provider === 'wasm' ? 'wasm' : ad ? 'webgpu' : 'wasm';
    if (!ort) { G.importScripts(ORT_BASE + 'ort.webgpu.min.js'); ort = G.ort; ort.env.wasm.wasmPaths = ORT_BASE; ort.env.wasm.proxy = false;
      ort.env.wasm.numThreads = G.crossOriginIsolated ? Math.max(1, Math.min(4, (G.navigator && G.navigator.hardwareConcurrency || 2) - 1)) : 1; }
    if (sessions && provider === want) return;
    const cache = await G.caches.open(CACHE); let have = 0; const list = [];
    for (const p of PIECES) { const buf = await fetchPiece(p, cache, (n, cached) => { have += n; post({ t: 'dl', done: have, total: WEB_BYTES, cached }); }); list.push(buf); }
    post({ t: 'dl', done: WEB_BYTES, total: WEB_BYTES, cached: true, ready: true });
    const make = async prov => { const ss = [];
      for (let i = 0; i < PIECES.length; i++) {
        const opt = prov === 'webgpu' ? { executionProviders: i === 0 ? [{ name: 'webgpu', forceCpuNodeNames: CPU_NODES }] : ['webgpu'], graphOptimizationLevel: 'all', preferredOutputLocation: 'gpu-buffer' } : { executionProviders: ['wasm'], graphOptimizationLevel: 'all' };
        ss.push(await ort.InferenceSession.create(new Uint8Array(list[i]), opt)); post({ t: 'load', done: i + 1, total: PIECES.length }); }
      return ss; };
    try { sessions = await make(want); provider = want; }
    catch (e) { if (want === 'webgpu') { try { sessions = await make('wasm'); provider = 'wasm'; } catch (e2) { throw err('The stem model could not start on this device (' + (e2 && e2.message || e2) + ').', 'session'); } } else throw err('The stem model could not start on this device (' + (e && e.message || e) + ').', 'session'); }
    post({ t: 'prov', provider });
  }
  const lastUse = (() => { const m = {}; PIECES.forEach((p, i) => p.inputs.forEach(n => { m[n] = i; })); return m; })();
  async function webChunk(x) {
    const feeds = { mix: new ort.Tensor('float32', x, [1, 2, N]), mag: new ort.Tensor('float32', stftMag(x), [1, 4, FR, TF]) };
    for (let i = 0; i < PIECES.length; i++) {
      const p = PIECES[i], inp = {}; p.inputs.forEach(n => { inp[n] = feeds[n]; });
      const r = await sessions[i].run(inp); for (const n of p.outputs) feeds[n] = r[n];
      for (const n of p.inputs) if (lastUse[n] === i && feeds[n]) { try { feeds[n].dispose(); } catch (e) { } delete feeds[n]; }
      await new Promise(res => setTimeout(res, 0)); /* let a message (Cancel) in between pieces */
    }
    const X = await feeds.x.getData(), XT = await feeds.xt.getData(); feeds.x.dispose(); feeds.xt.dispose();
    const out = new Float32Array(8 * N), per = 4 * FR * TF;
    for (let st = 0; st < 4; st++) istftAdd(X.subarray(st * per, (st + 1) * per), XT.subarray(st * 2 * N, (st + 1) * 2 * N), out.subarray(st * 2 * N, (st + 1) * 2 * N));
    return out;
  }
  function workerMain() {
    G.onmessage = async e => {
      const m = e.data; if (!m || m.t !== 'run') return; const post = (d, tr) => G.postMessage(d, tr || []);
      try {
        const go = async () => { await webInit(post, m); post({ t: 'ready' }); return separate([m.left, m.right], x => webChunk(x), { onProgress: p => post({ t: 'prog', chunk: p.chunk, chunks: p.chunks }) }); };
        let res; try { res = await go(); } catch (ex) { if (provider === 'webgpu' && ex && (ex.code === 'nan' || ex.code === 'badout')) { m.provider = 'wasm'; res = await go(); } else throw ex; } /* a graphics card that gives garbage: start over on the processor */
        const tr = []; res.forEach(s => s.forEach(a => tr.push(a.buffer))); post({ t: 'done', stems: res }, tr);
      } catch (ex) { post({ t: 'err', message: String(ex && ex.message || ex), code: ex && ex.code || 'failed' }); }
    };
  }

  /* ---------- the page side ---------- */
  async function prepare(ab) { /* planar [left, right] at 44.1 kHz, always copies */
    if (ab.sampleRate === SR && ab.numberOfChannels === 2) return [Float32Array.from(ab.getChannelData(0)), Float32Array.from(ab.getChannelData(1))];
    const Ctx = G.OfflineAudioContext || G.webkitOfflineAudioContext, oc = new Ctx(2, Math.max(1, Math.round(ab.length * SR / ab.sampleRate)), SR), src = oc.createBufferSource();
    src.buffer = ab; src.connect(oc.destination); src.start(); const r = await oc.startRendering(); /* a mono song is copied to both sides, a surround song folded down */
    return [Float32Array.from(r.getChannelData(0)), Float32Array.from(r.getChannelData(1))];
  }
  function webSeparate(mix, o) {
    const src = '(' + compassStemsFactory.toString() + ')(self);self.CompassStems.workerMain();';
    const url = URL.createObjectURL(new Blob([src], { type: 'text/javascript' })), w = new Worker(url);
    let prov = '';
    return new Promise((resolve, reject) => {
      const end = fn => v => { try { w.terminate(); } catch (e) { } URL.revokeObjectURL(url); if (o.signal) o.signal.removeEventListener('abort', onAbort); fn(v); };
      const ok = end(resolve), bad = end(reject), onAbort = () => bad(abortErr());
      if (o.signal) { if (o.signal.aborted) return bad(abortErr()); o.signal.addEventListener('abort', onAbort); }
      w.onmessage = e => { const m = e.data;
        if (m.t === 'prov') { prov = m.provider === 'wasm' ? 'Processor (WebAssembly)' : 'WebGPU'; if (o.onStatus) o.onStatus(m); }
        else if (m.t === 'dl' || m.t === 'load' || m.t === 'ready') { if (o.onStatus) o.onStatus(m); }
        else if (m.t === 'prog') { if (o.onProgress) o.onProgress({ chunk: m.chunk, chunks: m.chunks, fraction: m.chunk / m.chunks }); }
        else if (m.t === 'done') ok({ stems: m.stems, provider: prov });
        else if (m.t === 'err') bad(err(m.message, m.code)); };
      w.onerror = ev => bad(err('The stem splitter stopped: ' + (ev && ev.message || 'unknown error'), 'worker'));
      w.postMessage({ t: 'run', provider: o.provider, left: mix[0], right: mix[1] }, [mix[0].buffer, mix[1].buffer]);
    });
  }
  const toBuf = (l, r) => () => { const b = new G.AudioBuffer({ length: l.length, sampleRate: SR, numberOfChannels: 2 }); b.copyToChannel(l, 0); b.copyToChannel(r, 1); return b; };
  async function stemSplit(audioBuffer, o) {
    o = o || {}; if (!audioBuffer || !audioBuffer.length) throw err('There is no audio to split.', 'empty');
    if (audioBuffer.duration > MAX_SECONDS) throw err('This song is longer than 15 minutes. Cut it shorter first.', 'toolong');
    const nat = o.backend ? null : G.tpDesktop && G.tpDesktop.stems, custom = o.backend && o.backend.run ? o.backend : null;
    if (!nat && !custom && !(G.Worker && G.caches && G.WebAssembly && G.isSecureContext !== false)) throw err('Stem splitting needs a newer browser (Web Workers, WebAssembly and Cache Storage).', 'nosupport');
    const mix = await prepare(audioBuffer); if (o.signal && o.signal.aborted) throw abortErr();
    let res, backend, provider = '';
    if (nat || custom) { backend = custom ? 'custom' : 'native'; const run = custom ? (x, k) => custom.run(x, k) : async x => { const r = await nat.run(x); return r instanceof Float32Array ? r : new Float32Array(r.buffer || r); };
      if (nat && nat.info) { try { const i = await nat.info(); provider = i && i.provider || ''; } catch (e) { } }
      res = await separate(mix, run, Object.assign({ pipeline: !!nat && !custom }, o)); if (nat && nat.info) { try { const i = await nat.info(); provider = i && i.provider || provider; } catch (e) { } } }
    else { backend = 'web'; const r = await webSeparate(mix, o); res = r.stems; provider = r.provider; }
    return { names: NAMES.slice(), sampleRate: SR, backend, provider, stems: res.map((s, i) => ({ name: NAMES[i], left: s[0], right: s[1], toBuffer: toBuf(s[0], s[1]) })) };
  }
  async function webModelState() { /* is the browser model already on this device? */
    try { const c = await G.caches.open(CACHE); let n = 0; for (const p of PIECES) if (await c.match(p.url)) n++; return { have: n, total: PIECES.length, ready: n === PIECES.length, bytes: WEB_BYTES }; } catch (e) { return { have: 0, total: PIECES.length, ready: false, bytes: WEB_BYTES }; } }
  async function webModelClear() { try { return await G.caches.delete(CACHE); } catch (e) { return false; } }
  async function webGpuOk() { try { return !!(G.navigator && G.navigator.gpu && await G.navigator.gpu.requestAdapter()); } catch (e) { return false; } }

  G.CompassStems = { NAMES, SR, N, OV, MODEL: { native: NATIVE, webRepo: WEB_REPO, webRev: WEB_REV, webBytes: WEB_BYTES, pieces: PIECES, ortVersion: ORT_VER }, MAX_SECONDS,
    plan, makeWindow, separate, stftMag, istftAdd, prepare, stemSplit, workerMain, webModelState, webModelClear, webGpuOk, CPU_NODES };
}
compassStemsFactory(typeof window !== 'undefined' ? window : self);
