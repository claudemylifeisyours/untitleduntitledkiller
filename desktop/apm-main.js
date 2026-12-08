// APM (Advanced Project Management) wiring: IPC + capture of FL Studio saves. Gated by the renderer ('apm:enabled', default off).
// shortcut: flcare's old checkpoint() copies are kept and still run; they go away at the APM migration step.
// Space: a running total in the store's index (updated after each snapshot and delete; full rescan on demand, in a worker).
// Before each snapshot the worker checks the room: the "Space for versions" cap (default 20 GB) and 2 GB that must stay free on the disk.
// When a snapshot would pass the cap it is skipped and the renderer is told; nothing is removed unless the user turned on
// "When full: remove oldest automatic versions" (off by default) or chose Free up space.
const path = require('path'), fs = require('fs'), crypto = require('crypto');
const { Worker } = require('worker_threads');
const G = require('./guard');
const store = require('./apm-store');
const GB = store.GB, MIN_FREE = 2 * GB, DEFAULT_CAP = 20 * GB;

function register(ipcMain, h) { // h: { root: Documents\Compass\APM, debounceMs?, notify?(channel, data) }
  const st = store.create(h.root);
  let enabled = false, debounceMs = h.debounceMs || 4 * 60 * 1000;
  const TEST = process.env.COMPASS_TEST_APM_MINFREE != null; // tests only: the cloud container has under 2 GB free
  const cfg = { cap: DEFAULT_CAP, prune: false, minFree: TEST ? +process.env.COMPASS_TEST_APM_MINFREE : MIN_FREE };
  const timers = new Map(), running = new Set(), skips = new Map(); // skips: project id -> why its last snapshot was not saved
  let cleaning = false;
  const pid = file => crypto.createHash('sha256').update(path.resolve(file).toLowerCase()).digest('hex').slice(0, 16);
  const notify = (ch, d) => { try { if (h.notify) h.notify(ch, d); } catch (e) { } };
  function job(data) { // one worker per job; resolves with its message (never rejects)
    return new Promise(res => { let w; try { w = new Worker(path.join(__dirname, 'apm-worker.js'), { workerData: { root: h.root, ...data } }); } catch (e) { return res({ ok: false, error: e.message }); }
      let done = false; const fin = m => { if (!done) { done = true; res(m); } };
      w.once('message', fin); w.once('error', e => fin({ ok: false, error: e.message })); w.once('exit', c => fin({ ok: false, error: 'stopped (' + c + ')' })); });
  }
  const snap = (file, id) => st.gate.shared(async () => {
    const r = await job({ task: 'snapshot', src: file, id, meta: { name: path.basename(file, path.extname(file)) }, lim: { cap: cfg.cap, used: st.index().total, minFree: cfg.minFree } });
    await st.noteSnapshot(id, r.ok ? r.n : 0, r.added).catch(() => { }); return r;
  });
  async function run(file) {
    const id = pid(file); if (running.has(id)) { schedule(file); return { ok: false, code: 'APM_QUEUED', error: 'A version of this project is being saved' } } running.add(id);
    try {
      let r = await snap(file, id);
      if (!r.ok && r.code === 'APM_FULL' && cfg.prune) { const p = await plan(r.need); if (p.ok && p.plan.enough && p.plan.items.length) { await cleanup(p.plan.items, true); r = await snap(file, id); } }
      if (r.ok) { if (skips.delete(id)) notify('apm:status', status()); }
      else if (r.code === 'APM_FULL' || r.code === 'APM_DISK') { skips.set(id, { id, file, name: path.basename(file, path.extname(file)), kind: r.code === 'APM_FULL' ? 'full' : 'disk', need: r.need || 0, free: r.free, at: Date.now() }); notify('apm:status', status()); }
      return r;
    } finally { running.delete(id); }
  }
  function schedule(file) { const id = pid(file); clearTimeout(timers.get(id)); const t = setTimeout(() => { timers.delete(id); if (enabled) run(file); }, debounceMs); t.unref(); timers.set(id, t); }
  // called by flcare when it sees an FL save; the project id is stable per path
  function onSave(file) { if (!enabled || typeof file !== 'string' || !/\.flp$/i.test(file) || !fs.existsSync(file)) return; schedule(file); }

  const plan = need => st.gate.shared(() => { const ix = st.index(); return job({ task: 'plan', need, indexData: { obj: ix.obj, proj: ix.proj } }); });
  // removes versions (already chosen) and then every object no version uses; GC runs alone: no snapshot, export or restore meanwhile
  async function cleanup(items, auto) {
    cleaning = true; notify('apm:status', status());
    try {
      const r = await st.gate.exclusive(async () => {
        const before = st.index().total, done = auto === 'one' ? [await st.dropVersion(items[0].id, items[0].n)].filter(Boolean) : await st.dropPlanned(items);
        const g = await job({ task: 'gc' }); if (g.ok) await st.setIndex(g.index);
        return { removed: done.length, freed: Math.max(0, before - st.index().total), error: g.ok ? '' : g.error };
      });
      if (st.index().total < cfg.cap || !cfg.cap) for (const s of [...skips.values()]) if (s.kind === 'full' && fs.existsSync(s.file)) setTimeout(() => { if (enabled) run(s.file); }, 50); // room again: save what was skipped
      return r;
    } finally { cleaning = false; notify('apm:status', status()); }
  }
  function status() { const ix = st.index(); return { total: ix.total, cap: cfg.cap, prune: cfg.prune, minFree: cfg.minFree, skips: [...skips.values()], cleaning }; }
  function usage() { return { ...st.report(), ...status(), disk: st.diskOf() }; }
  // how much Free up space aims for: back under 80% of the cap, and enough for whatever was skipped
  function target() { const ix = st.index(); let need = cfg.cap ? Math.max(0, ix.total - 0.8 * cfg.cap) : 0;
    for (const s of skips.values()) need = Math.max(need, s.need || 0); return Math.ceil(need); }

  const wrap = fn => async (e, ...a) => { try { return { ok: true, v: await fn(...a) }; } catch (err) { return { ok: false, error: err.message }; } };
  ipcMain.handle('apm:enabled', (e, on) => { enabled = on === true; if (!enabled) { for (const t of timers.values()) clearTimeout(t); timers.clear(); } return enabled; });
  ipcMain.handle('apm:list', wrap(id => st.list(id)));
  ipcMain.handle('apm:get', wrap((id, n) => st.get(id, n)));
  ipcMain.handle('apm:setMeta', wrap((id, n, m) => st.setMeta(id, n, m)));
  ipcMain.handle('apm:restore', wrap((id, n, dest) => { if (!G.localPathOk(dest)) throw new Error('bad folder'); return st.restore(id, n, dest); }));
  ipcMain.handle('apm:exportZip', wrap((id, n, dest) => { if (!G.localPathOk(dest)) throw new Error('bad folder'); return st.exportZip(id, n, dest); }));
  ipcMain.handle('apm:idOf', wrap(file => { if (!G.localPathOk(file)) throw new Error('bad file'); return pid(file); }));
  ipcMain.handle('apm:openFolder', wrap(async dir => { if (!G.localPathOk(dir) || !fs.existsSync(dir)) throw new Error('That folder is gone'); const err = await require('electron').shell.openPath(dir); if (err) throw new Error(err); return true; }));
  ipcMain.handle('apm:usage', wrap(() => usage()));
  ipcMain.handle('apm:config', wrap(c => { c = c || {};
    if (c.cap != null) { const n = +c.cap; if (!(n >= 0) || !isFinite(n)) throw new Error('bad limit'); cfg.cap = Math.round(n); }
    if (typeof c.prune === 'boolean') cfg.prune = c.prune;
    if (TEST && c.minFree != null) cfg.minFree = +c.minFree || 0;
    if (skips.size && [...skips.values()].some(s => s.kind === 'full') && (!cfg.cap || st.index().total < cfg.cap)) for (const s of [...skips.values()]) if (s.kind === 'full' && fs.existsSync(s.file)) setTimeout(() => { if (enabled) run(s.file); }, 50);
    return status(); }));
  ipcMain.handle('apm:rescan', wrap(() => st.gate.exclusive(async () => { const r = await job({ task: 'scan' }); if (!r.ok) throw new Error(r.error); await st.setIndex(r.index); return usage(); })));
  ipcMain.handle('apm:planFree', wrap(async () => { const need = target(), r = await plan(need); if (!r.ok) throw new Error(r.error); return { ...r.plan, total: st.index().total, cap: cfg.cap }; }));
  ipcMain.handle('apm:freeUp', wrap(items => { if (!Array.isArray(items)) throw new Error('nothing chosen'); return cleanup(items.slice(0, 5000).map(x => ({ id: String(x.id), n: x.n | 0 })), false); }));
  ipcMain.handle('apm:deleteVersion', wrap((id, n) => { if (typeof id !== 'string' || !(n > 0)) throw new Error('no such version'); if (!st.get(id, n)) throw new Error('no such version'); return cleanup([{ id, n: n | 0 }], 'one'); }));
  ipcMain.handle('apm:snapshotNow', wrap(async file => { if (!G.projOk(file, 'fl') || !fs.existsSync(file)) throw new Error('That project file is gone'); const r = await run(file);
    return { id: pid(file), n: r.n || 0, saved: !!r.ok, code: r.code || '', need: r.need || 0, free: r.free, error: r.ok ? '' : r.error }; }));
  return { onSave, projectId: pid, usage, cfg };
}
module.exports = { register, MIN_FREE, DEFAULT_CAP };
