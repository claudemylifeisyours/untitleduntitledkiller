// Stem splitting, the native half (Split stems…). Runs htdemucs with onnxruntime-node: DirectML (the graphics card) on Windows when it works,
// otherwise the processor. The page (page/stems-engine.js) cuts the song into 7.8 s chunks and joins the results; this file only runs one chunk at a time.
// The model runs in a child process (stems-child.js, Electron as plain Node): onnxruntime-node crashes inside Electron itself.
// The model (htdemucs_fp16weights.onnx, 166 MB) is not in git: the Windows build downloads it from a pinned revision, checks its SHA-256 and ships it in resources/models.
const path = require('path');
const fs = require('fs');
const { fork } = require('child_process');

const N = 343980; // one chunk: 7.8 s at 44.1 kHz
const FILE = 'htdemucs_fp16weights.onnx';
const IDLE_MS = 5 * 60 * 1000; // the child holds a few hundred MB: it is stopped after five quiet minutes

function modelFile(extra) {
  const c = [process.env.COMPASS_STEMS_MODEL, extra, process.resourcesPath && path.join(process.resourcesPath, 'models', FILE), path.join(__dirname, 'models', FILE)];
  for (const f of c) { try { if (f && fs.statSync(f).size > 1e6) return f; } catch (e) { /* next */ } }
  return null;
}
function ortThere() { try { require.resolve('onnxruntime-node'); return true; } catch (e) { return false; } }

function register(ipcMain, opts) {
  opts = opts || {};
  let kid = null, provider = '', timer = null, seq = 0, chain = Promise.resolve(); const pending = new Map();
  const info = () => { const f = modelFile(opts.modelPath), o = ortThere();
    return { available: !!(f && o), provider, reason: !o ? 'The stem engine is not part of this install.' : !f ? 'The stem model is not part of this install.' : '', platform: process.platform }; };
  function child() {
    if (kid) return kid;
    const k = fork(path.join(__dirname, 'stems-child.js'), [], { env: { ...process.env, ELECTRON_RUN_AS_NODE: '1', COMPASS_STEMS_MODEL: modelFile(opts.modelPath) || '' }, serialization: 'advanced', execArgv: [], stdio: ['ignore', 'ignore', 'ignore', 'ipc'] });
    k.on('message', m => { const p = pending.get(m.id); if (!p) return; pending.delete(m.id); if (m.err) p.rej(new Error(m.err)); else { provider = m.provider || provider; p.res(m.y); } });
    k.on('exit', () => { if (kid === k) kid = null; provider = ''; for (const [id, p] of pending) { pending.delete(id); p.rej(new Error('The stem engine stopped. Try again.')); } });
    k.on('error', () => { });
    kid = k; return k;
  }
  function run(x) {
    if (!(x instanceof Float32Array) || x.length !== 2 * N) return Promise.reject(new Error('Wrong chunk size'));
    return new Promise((res, rej) => { const id = ++seq; pending.set(id, { res, rej }); try { child().send({ id, op: 'run', x }); } catch (e) { pending.delete(id); rej(e); } });
  }
  async function release() { const k = kid; kid = null; provider = ''; if (k) { try { k.kill(); } catch (e) { /* gone */ } } }
  ipcMain.handle('tp-stems-info', () => info());
  ipcMain.handle('tp-stems-run', (e, x) => {
    const go = chain.then(async () => { if (!info().available) throw new Error(info().reason); clearTimeout(timer); try { return await run(x); } finally { timer = setTimeout(release, IDLE_MS); if (timer.unref) timer.unref(); } });
    chain = go.catch(() => { }); return go;
  });
  ipcMain.handle('tp-stems-release', () => chain.then(release));
  return { info, run, release };
}
module.exports = { register, modelFile, N };
