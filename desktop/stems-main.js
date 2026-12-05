// Stem splitting, the native half (Split stems…). Runs htdemucs with onnxruntime-node: DirectML (the graphics card) on Windows when it works,
// otherwise the processor. The page (page/stems-engine.js) cuts the song into 7.8 s chunks and joins the results; this file only runs one chunk at a time.
// The model (htdemucs_fp16weights.onnx, 166 MB) is not in git: the Windows build downloads it from a pinned revision, checks its SHA-256 and ships it in resources/models.
const path = require('path');
const fs = require('fs');

const N = 343980; // one chunk: 7.8 s at 44.1 kHz
const FILE = 'htdemucs_fp16weights.onnx';
const IDLE_MS = 5 * 60 * 1000; // the session holds a few hundred MB: let it go after five quiet minutes

function modelFile(extra) {
  const c = [process.env.COMPASS_STEMS_MODEL, extra, process.resourcesPath && path.join(process.resourcesPath, 'models', FILE), path.join(__dirname, 'models', FILE)];
  for (const f of c) { try { if (f && fs.statSync(f).size > 1e6) return f; } catch (e) { /* next */ } }
  return null;
}

function register(ipcMain, opts) {
  opts = opts || {};
  let ort = null, ortErr = '', sess = null, provider = '', timer = null, chain = Promise.resolve();
  const load = () => { if (ort || ortErr) return ort; try { ort = require('onnxruntime-node'); } catch (e) { ortErr = String(e && e.message || e).split('\n')[0]; } return ort; };
  const info = () => { const f = modelFile(opts.modelPath), o = load();
    return { available: !!(f && o), provider, reason: !o ? 'The stem engine is not part of this install.' : !f ? 'The stem model is not part of this install.' : '', platform: process.platform }; };
  async function open(kind) {
    const o = { executionProviders: [kind], graphOptimizationLevel: 'all' };
    if (kind === 'dml') { o.enableMemPattern = false; o.executionMode = 'sequential'; } // DirectML requires both
    sess = await ort.InferenceSession.create(modelFile(opts.modelPath), o); provider = kind;
  }
  async function run(x) {
    if (!(x instanceof Float32Array) || x.length !== 2 * N) throw new Error('Wrong chunk size');
    const t = () => new ort.Tensor('float32', x, [1, 2, N]);
    if (!sess) { if (process.platform === 'win32') { try { await open('dml'); } catch (e) { sess = null; } } if (!sess) await open('cpu'); }
    let r;
    try { r = await sess.run({ mix: t() }); }
    catch (e) { if (provider !== 'dml') throw e; try { await sess.release(); } catch (e2) { /* gone */ } sess = null; await open('cpu'); r = await sess.run({ mix: t() }); } // the graphics card refused: the processor does it
    const d = r.stems.data; return d instanceof Float32Array ? d : Float32Array.from(d);
  }
  ipcMain.handle('tp-stems-info', () => info());
  ipcMain.handle('tp-stems-run', (e, x) => {
    const go = chain.then(async () => { if (!load() || !modelFile(opts.modelPath)) throw new Error(info().reason); clearTimeout(timer); try { return await run(x); } finally { timer = setTimeout(release, IDLE_MS); if (timer.unref) timer.unref(); } });
    chain = go.catch(() => { }); return go;
  });
  async function release() { const s = sess; sess = null; provider = ''; if (s) { try { await s.release(); } catch (e) { /* already gone */ } } }
  ipcMain.handle('tp-stems-release', () => chain.then(release));
  return { info, run, release };
}
module.exports = { register, modelFile, N };
