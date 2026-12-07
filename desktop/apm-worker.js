// Runs one APM snapshot off the main thread so hashing never blocks the app.
const { parentPort, workerData } = require('worker_threads');
require('./apm-store').create(workerData.root).snapshot(workerData.src, workerData.id, workerData.meta)
  .then(v => parentPort.postMessage({ ok: true, n: v.n }), e => parentPort.postMessage({ ok: false, error: String(e && e.message || e) }));
