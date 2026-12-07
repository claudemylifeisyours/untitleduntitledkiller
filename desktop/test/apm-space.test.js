// APM space: accounting (each object once, only-this-project vs shared), cap and free-disk guard, Free up space plan,
// delete + garbage collection (crash-safe, waits for snapshots). Plain `node desktop/test/apm-space.test.js`. Small fixtures only.
const fs = require('fs'), os = require('os'), path = require('path'), crypto = require('crypto'), assert = require('assert');
const { create, createGate, ixReport } = require('../apm-store');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'apms-')), root = path.join(tmp, 'APM');
const sha = f => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
const rnd = n => crypto.randomBytes(n);
const objFiles = () => { const out = [], od = path.join(root, 'objects'); for (const a of fs.existsSync(od) ? fs.readdirSync(od) : []) if (a.length === 2) for (const f of fs.readdirSync(path.join(od, a))) out.push(path.join(od, a, f)); return out; };
const diskTotal = () => objFiles().reduce((a, f) => a + fs.statSync(f).size, 0);
let mt = Date.now() - 1e6; const touch = f => { mt += 5000; fs.utimesSync(f, mt / 1000, mt / 1000); }; // distinct mtimes so every edit is seen
function proj(name, files) { const d = path.join(tmp, name); for (const [rel, data] of Object.entries(files)) { const f = path.join(d, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, data); touch(f); } return d; }
const edit = (d, rel, data) => { fs.writeFileSync(path.join(d, rel), data); touch(path.join(d, rel)); };
async function restoresOk(st) { // every version on disk restores byte-exact
  for (const id of fs.readdirSync(path.join(root, 'projects'))) for (const n of st.versionNums(id)) { const v = st.get(id, n), out = await st.restore(id, n, path.join(tmp, 'rs'));
    for (const f of v.files) assert.equal(sha(path.join(out, ...f.path.split('/'))), f.hash, `restore ${id} ${n} ${f.path}`); fs.rmSync(out, { recursive: true, force: true }); }
}
let passed = 0; const t = async (name, fn) => { await fn(); passed++; console.log('  ok  ' + name); };
(async () => {
  const st = create(root, { retryMs: 1 });
  const shared = rnd(40000); // the same sample in two projects
  const A = proj('A', { 'A.flp': rnd(3000), 'Audio/kick.wav': shared, 'Audio/a.wav': rnd(20000) });
  const B = proj('B', { 'B.flp': rnd(3000), 'Samples/kick.wav': shared });

  await t('accounting: shared objects count once, per-project unique vs shared, total = bytes on disk', async () => {
    await st.snapshot(A, 'pa', { name: 'A' }); await st.snapshot(B, 'pb', { name: 'B' });
    edit(A, 'A.flp', rnd(3000)); await st.snapshot(A, 'pa'); // v2: only the .flp changed
    const r = st.report(), a = r.projects.find(p => p.id === 'pa'), b = r.projects.find(p => p.id === 'pb');
    assert.equal(r.total, diskTotal(), 'total is the real object bytes');
    assert.equal(r.objects, objFiles().length);
    assert.ok(a.shared > 0 && a.shared === b.shared, 'the shared sample shows as shared in both');
    assert.equal(a.unique + b.unique + a.shared, r.total, 'unique + shared adds up to the total (shared counted once)');
    assert.equal(a.versions, 2); assert.equal(b.versions, 1); assert.equal(a.name, 'A');
    const scan = create(root, { index: false }).scanNow(); assert.deepEqual(ixReport(scan), r, 'running total matches a full rescan');
    const again = create(root); assert.deepEqual(again.report(), r, 'index persisted and reloads the same');
  });

  await t('index repairs itself after a crash between a manifest and the index', async () => {
    edit(B, 'B.flp', rnd(3000)); await create(root, { index: false }).snapshot(B, 'pb'); // manifest written, index not updated (like a worker before main counts it)
    const fresh = create(root), r = fresh.report(); assert.equal(r.projects.find(p => p.id === 'pb').versions, 2); assert.equal(r.total, diskTotal());
    await st.setIndex(fresh.index()); // keep the shared instance in step
  });

  await t('cap: a snapshot that would pass the cap is skipped, nothing written', async () => {
    const before = objFiles().length, used = st.report().total; edit(A, 'Audio/a.wav', rnd(20000));
    await assert.rejects(st.snapshot(A, 'pa', {}, { cap: used + 10000 }), e => e.code === 'APM_FULL' && e.need === used + 20000 - (used + 10000) && e.estimate === 20000);
    assert.equal(objFiles().length, before, 'no object written'); assert.equal(st.list('pa').length, 2, 'no manifest');
    const v = await st.snapshot(A, 'pa', {}, { cap: used + 20000 }); assert.equal(v.n, 3, 'exactly at the cap is fine');
    // an unchanged project adds nothing: never blocked, even when over the cap
    assert.equal((await st.snapshot(A, 'pa', {}, { cap: 1 })).n, 3);
  });

  await t('free-disk guard: skipped when the disk would drop under the minimum', async () => {
    const G2 = 2 * 1024 ** 3, low = create(root, { statfs: () => ({ free: G2 + 5000, total: 100 * G2 }) }); edit(B, 'B.flp', rnd(8000));
    await assert.rejects(low.snapshot(B, 'pb', {}, { minFree: G2 }), e => e.code === 'APM_DISK' && e.need === 3000 && e.free === G2 + 5000);
    const ok = create(root, { statfs: () => ({ free: G2 + 9000, total: 100 * G2 }) }); assert.equal((await ok.snapshot(B, 'pb', {}, { minFree: G2 })).n, 3);
    await st.setIndex(create(root).index());
  });

  await t('Free up space plan: oldest automatic first; never milestones, tagged, renamed or the newest 5', async () => {
    const C = proj('C', { 'C.flp': rnd(1000) });
    for (let i = 0; i < 9; i++) { edit(C, 'C.flp', rnd(10000 + i)); await st.snapshot(C, 'pc', { name: 'C' }); } // 9 versions, each its own .flp
    await st.setMeta('pc', 1, { milestone: true }); await st.setMeta('pc', 2, { tags: ['mix'] }); await st.setMeta('pc', 3, { label: 'Hook idea' });
    const all = st.planFree(null); const ids = all.items.filter(x => x.id === 'pc').map(x => x.n);
    assert.deepEqual(ids, [4], 'only Ver. 4 of C is removable (1-3 kept by meta, 5-9 are the newest 5)');
    assert.ok(all.items.every(x => !(x.id === 'pa' && x.n > st.versionNums('pa').length - 5)));
    const p = st.planFree(5000); assert.ok(p.enough && p.items.length >= 1 && p.freed >= 5000);
    const sorted = [...all.items].sort((a, b) => a.at - b.at); assert.deepEqual(all.items.map(x => x.at), sorted.map(x => x.at), 'oldest first');
    const big = st.planFree(1e12); assert.equal(big.enough, false, 'says when protected versions keep it from reaching the goal');
    // what it says it frees is what removing + GC really frees
    const before = diskTotal(), done = await st.dropPlanned(p.items); assert.equal(done.length, p.items.length);
    const g = await st.gc(); assert.equal(before - diskTotal(), p.freed, 'plan bytes = bytes freed'); assert.equal(g.freed, p.freed);
    assert.equal(st.report().total, diskTotal());
    // re-checked at apply time: a version starred after the plan is kept
    edit(C, 'C.flp', rnd(777)); await st.snapshot(C, 'pc'); const p2 = st.planFree(null), first = p2.items.find(x => x.id === 'pc');
    await st.setMeta('pc', first.n, { milestone: true }); assert.equal((await st.dropPlanned([first])).length, 0); assert.ok(st.get('pc', first.n));
    await restoresOk(st);
  });

  await t('delete version + GC: shared objects stay, unused ones go, everything left restores', async () => {
    const nB = st.versionNums('pb'); for (const n of nB) await st.deleteVersion('pb', n);
    const kick = crypto.createHash('sha256').update(shared).digest('hex');
    const g = await st.gc(); assert.ok(g.removed > 0);
    assert.ok(objFiles().some(f => path.basename(f).startsWith(kick)), 'the sample A still uses is kept');
    assert.ok(!st.report().projects.some(p => p.id === 'pb')); assert.equal(st.report().total, diskTotal()); assert.equal(st.report().orphan, 0);
    await restoresOk(st);
  });

  await t('GC is crash-safe: stopped mid-sweep leaves every version whole; the next run finishes', async () => {
    const D = path.join(tmp, 'D'); fs.mkdirSync(D); for (let i = 0; i < 6; i++) { fs.writeFileSync(path.join(D, i + '.bin'), rnd(2500)); touch(path.join(D, i + '.bin')); }
    await st.snapshot(D, 'pd', { name: 'D' }); edit(D, '0.bin', rnd(2500)); await st.snapshot(D, 'pd'); await st.deleteVersion('pd', 1); // one orphan... plus sweep order varies
    for (let i = 1; i < 6; i++) edit(D, i + '.bin', rnd(2600)); await st.snapshot(D, 'pd'); await st.deleteVersion('pd', 2); // now many orphans
    const orph = st.report().orphan; assert.ok(orph > 10000);
    // the sweep only ever removes objects no manifest names, so a stop at any point = some of those removed. Simulate it:
    const live = new Set(); for (const id of fs.readdirSync(path.join(root, 'projects'))) for (const n of st.versionNums(id)) st.get(id, n).files.forEach(f => live.add(f.hash));
    const dead = objFiles().filter(f => !live.has(path.basename(f).replace(/\.gz$/, ''))); assert.ok(dead.length >= 6);
    dead.slice(0, 3).forEach(f => fs.unlinkSync(f)); // power cut after 3 removals; index.json still counts them
    await restoresOk(st); // every remaining version is whole
    const fresh = create(root); fresh.report(); const r = await fresh.gc(); assert.ok(r.removed > 0, 'the next run removes the rest');
    assert.equal(fresh.report().orphan, 0); assert.equal(fresh.report().total, diskTotal()); await st.setIndex(fresh.index()); await restoresOk(st);
  });

  await t('GC stops (removes nothing) when a version file is damaged', async () => {
    const E = proj('E', { 'E.flp': rnd(1500) }); await st.snapshot(E, 'pe', { name: 'E' }); edit(E, 'E.flp', rnd(1600)); await st.snapshot(E, 'pe'); await st.deleteVersion('pe', 1);
    const bad = path.join(root, 'projects', 'pe', 'versions', '99.json'); fs.writeFileSync(bad, '{"n":99,"files":[{"ha');
    const before = objFiles().length; await assert.rejects(st.gc(), e => e.code === 'APM_GC_STOP'); assert.equal(objFiles().length, before, 'nothing removed');
    fs.unlinkSync(bad); await st.gc(); assert.equal(st.report().orphan, 0);
  });

  await t('old temp files from a crashed snapshot are swept; fresh ones are left', async () => {
    const od = path.join(root, 'objects'), old = path.join(od, '.tmp-old'), fresh = path.join(od, '.tmp-new'); fs.writeFileSync(old, rnd(100)); fs.writeFileSync(fresh, rnd(100));
    const t0 = (Date.now() - 2 * 3600e3) / 1000; fs.utimesSync(old, t0, t0); await st.gc(); assert.ok(!fs.existsSync(old) && fs.existsSync(fresh)); fs.unlinkSync(fresh);
  });

  await t('GC concurrent with a snapshot: GC waits; the new version keeps every object', async () => {
    const gate = createGate(); let release, reading = new Promise(r => { release = r; }), entered;
    const slow = create(root, { gate, openRead: f => { if (!/slow\.wav$/.test(f)) return fs.createReadStream(f); const pt = new (require('stream').PassThrough)(); entered(); reading.then(() => fs.createReadStream(f).pipe(pt)); return pt; } });
    const F = proj('F', { 'F.flp': rnd(1000), 'slow.wav': rnd(30000), 'dup.wav': shared }); // dup.wav dedupes against an object an orphaning delete could free
    const started = new Promise(r => { entered = r; }); const order = [];
    const sp = slow.snapshot(F, 'pf', { name: 'F' }).then(v => { order.push('snapshot'); return v; });
    await started; // snapshot is mid-write: its first objects exist, no manifest yet
    const gp = slow.gc().then(r => { order.push('gc'); return r; });
    await new Promise(r => setTimeout(r, 50)); assert.deepEqual(order, [], 'GC has not run while the snapshot holds the gate'); assert.equal(gate.state().writer, false);
    const sp2 = slow.snapshot(A, 'pa').then(() => order.push('snapshot2')); // arrives after GC asked: waits for GC (no starvation)
    release(); const v = await sp; await gp; await sp2;
    assert.deepEqual(order, ['snapshot', 'gc', 'snapshot2']);
    for (const f of v.files) assert.ok(objFiles().some(o => path.basename(o).startsWith(f.hash)), 'object kept: ' + f.path);
    await st.setIndex(slow.index()); await restoresOk(st);
  });

  await t('delete crash-safety: index written, manifest not yet removed -> reload counts it again', async () => {
    const before = st.report(), v = st.get('pa', 1), ix = JSON.parse(JSON.stringify(st.index()));
    // simulate: what dropVersion writes first, then a crash before the unlink
    const P = ix.proj.pa; Reflect.deleteProperty(P.ns, 1); for (const f of v.files) if (--P.refs[f.hash] <= 0) Reflect.deleteProperty(P.refs, f.hash);
    fs.writeFileSync(path.join(root, 'index.json'), JSON.stringify({ v: 1, obj: ix.obj, proj: ix.proj }));
    assert.deepEqual(create(root).report(), before);
  });

  await t('version numbers are never reused after the newest is deleted', async () => {
    const G = proj('G', { 'G.flp': rnd(500) }); await st.snapshot(G, 'pg', { name: 'G' }); edit(G, 'G.flp', rnd(600)); await st.snapshot(G, 'pg');
    await st.deleteVersion('pg', 2); edit(G, 'G.flp', rnd(700)); assert.equal((await st.snapshot(G, 'pg')).n, 3);
  });

  await t('fast with thousands of objects: report from the running index, no disk reads', async () => {
    const ix = { obj: {}, proj: {} }; for (let i = 0; i < 20000; i++) ix.obj[crypto.createHash('sha256').update('o' + i).digest('hex')] = 50000 + i;
    const hs = Object.keys(ix.obj); for (let p = 0; p < 40; p++) { const P = ix.proj['p' + p] = { name: 'P' + p, ns: {}, refs: {} }; for (let n = 1; n <= 50; n++) P.ns[n] = [n, 0]; for (let j = 0; j < 1500; j++) P.refs[hs[(p * 400 + j) % hs.length]] = 3; }
    const mem = create(path.join(tmp, 'none'), { indexData: ix }), t0 = process.hrtime.bigint(), r = mem.report(), ms = Number(process.hrtime.bigint() - t0) / 1e6;
    console.log('      report over 20000 objects / 2000 versions: ' + ms.toFixed(1) + ' ms'); assert.ok(ms < 250, 'report took ' + ms); assert.equal(r.projects.length, 40);
  });

  console.log(`apm-space: all ${passed} tests passed`);
})().catch(e => { console.error(e); process.exitCode = 1; }).finally(() => fs.rmSync(tmp, { recursive: true, force: true }));
