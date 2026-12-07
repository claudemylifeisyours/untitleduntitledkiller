// Runs APM work off the main thread so hashing, scanning and cleanup never block the app.
// task 'snapshot' (default): one version; reports the objects it wrote even when it fails, so main can count them.
// task 'gc': mark and sweep (main holds the exclusive gate). task 'scan': rebuild the space index. task 'plan': what Free up space would remove.
const { parentPort, workerData: W } = require('worker_threads');
const store = require('./apm-store');
const added = [];
const st = store.create(W.root, { index: W.task === 'plan' ? undefined : false, indexData: W.indexData, onAdded: (hash, disk) => added.push({ hash, disk }) });
const send = m => parentPort.postMessage(m);
const fail = e => send({ ok: false, error: String(e && e.message || e), code: e && e.code, need: e && e.need, free: e && e.free, estimate: e && e.estimate, added });
(async () => {
  const t = W.task || 'snapshot';
  if (t === 'snapshot') { const v = await st.snapshot(W.src, W.id, W.meta, W.lim); return send({ ok: true, n: v.n, added }); }
  if (t === 'gc') { const r = st.gcNow(W.opt); return send({ ok: true, freed: r.freed, removed: r.removed, index: { obj: r.index.obj, proj: r.index.proj } }); }
  if (t === 'scan') { const ix = st.scanNow(); return send({ ok: true, index: { obj: ix.obj, proj: ix.proj } }); }
  if (t === 'plan') return send({ ok: true, plan: st.planFree(W.need, W.opt) });
  throw new Error('unknown task');
})().catch(fail);
