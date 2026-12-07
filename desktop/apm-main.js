// APM (Advanced Project Management) wiring: IPC + capture of FL Studio saves. Gated by the renderer ('apm:enabled', default off).
// shortcut: flcare's old checkpoint() copies are kept and still run; they go away at the APM migration step.
const path = require('path'), fs = require('fs'), crypto = require('crypto');
const { Worker } = require('worker_threads');
const G = require('./guard');
const store = require('./apm-store');

function register(ipcMain, h) { // h: { root: Documents\Compass\APM, debounceMs? }
  const st = store.create(h.root);
  let enabled = false, debounceMs = h.debounceMs || 4 * 60 * 1000;
  const timers = new Map(), running = new Set();
  const pid = file => crypto.createHash('sha256').update(path.resolve(file).toLowerCase()).digest('hex').slice(0, 16);
  function run(file) {
    const id = pid(file); if (running.has(id)) return schedule(file); running.add(id);
    const done = () => running.delete(id);
    try { const w = new Worker(path.join(__dirname, 'apm-worker.js'), { workerData: { root: h.root, src: file, id, meta: { name: path.basename(file, path.extname(file)) } } });
      w.once('message', done); w.once('error', done); w.once('exit', done);
    } catch (e) { done(); }
  }
  function schedule(file) { const id = pid(file); clearTimeout(timers.get(id)); const t = setTimeout(() => { timers.delete(id); if (enabled) run(file); }, debounceMs); t.unref(); timers.set(id, t); }
  // called by flcare when it sees an FL save; the project id is stable per path
  function onSave(file) { if (!enabled || typeof file !== 'string' || !/\.flp$/i.test(file) || !fs.existsSync(file)) return; schedule(file); }

  const wrap = fn => async (e, ...a) => { try { return { ok: true, v: await fn(...a) }; } catch (err) { return { ok: false, error: err.message }; } };
  ipcMain.handle('apm:enabled', (e, on) => { enabled = on === true; if (!enabled) { for (const t of timers.values()) clearTimeout(t); timers.clear(); } return enabled; });
  ipcMain.handle('apm:list', wrap(id => st.list(id)));
  ipcMain.handle('apm:get', wrap((id, n) => st.get(id, n)));
  ipcMain.handle('apm:setMeta', wrap((id, n, m) => st.setMeta(id, n, m)));
  ipcMain.handle('apm:restore', wrap((id, n, dest) => { if (!G.localPathOk(dest)) throw new Error('bad folder'); return st.restore(id, n, dest); }));
  ipcMain.handle('apm:exportZip', wrap((id, n, dest) => { if (!G.localPathOk(dest)) throw new Error('bad folder'); return st.exportZip(id, n, dest); }));
  ipcMain.handle('apm:idOf', wrap(file => { if (!G.localPathOk(file)) throw new Error('bad file'); return pid(file); }));
  ipcMain.handle('apm:openFolder', wrap(async dir => { if (!G.localPathOk(dir) || !fs.existsSync(dir)) throw new Error('That folder is gone'); const err = await require('electron').shell.openPath(dir); if (err) throw new Error(err); return true; }));
  ipcMain.handle('apm:usage', wrap(() => st.usage()));
  ipcMain.handle('apm:snapshotNow', wrap(file => { if (!G.projOk(file, 'fl') || !fs.existsSync(file)) throw new Error('That project file is gone'); run(file); return pid(file); }));
  return { onSave, projectId: pid };
}
module.exports = { register };
