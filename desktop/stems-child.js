// Stem splitting, the part that runs the model. Started by stems-main.js as a separate plain-Node process (ELECTRON_RUN_AS_NODE): onnxruntime-node crashes
// Electron's own process ("Trace/breakpoint trap" on the first run: Electron does not allow the external memory buffers it hands out), and a separate
// process also gives all of the model's memory back when it is not needed. One chunk in, four stems out. Messages: { id, op: 'run', x } -> { id, y, provider } | { id, err }.
const N = 343980; // one chunk: 7.8 s at 44.1 kHz
const MODEL = process.env.COMPASS_STEMS_MODEL;
let ort = null, sess = null, provider = '';
async function open(kind) {
  const o = { executionProviders: [kind], graphOptimizationLevel: 'all', enableMemPattern: false }; // without this the second run crashes Electron's Node (SIGTRAP); DirectML requires it as well
  if (kind === 'dml') o.executionMode = 'sequential';
  sess = await ort.InferenceSession.create(MODEL, o); provider = kind;
}
async function run(x) {
  if (!(x instanceof Float32Array) || x.length !== 2 * N) throw new Error('Wrong chunk size');
  if (!ort) ort = require('onnxruntime-node');
  const t = () => new ort.Tensor('float32', x, [1, 2, N]);
  if (!sess) { if (process.platform === 'win32') { try { await open('dml'); } catch (e) { sess = null; } } if (!sess) await open('cpu'); }
  let r;
  try { r = await sess.run({ mix: t() }); }
  catch (e) { if (provider !== 'dml') throw e; try { await sess.release(); } catch (e2) { /* gone */ } sess = null; await open('cpu'); r = await sess.run({ mix: t() }); } // the graphics card refused: the processor does it
  const d = r.stems.data; return Float32Array.from(d); // a copy: the runtime's own memory is an external buffer that Electron's V8 refuses to serialize
}
process.on('message', async m => {
  if (!m || m.op !== 'run') return;
  try { const y = await run(m.x); process.send({ id: m.id, y, provider }); } catch (e) { process.send({ id: m.id, err: String(e && e.message || e) }); }
});
process.on('disconnect', () => process.exit(0)); // the app closed
