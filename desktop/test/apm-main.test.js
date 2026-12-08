// apm-main without Electron: worker snapshots, the cap skip + status event, the opt-in auto-remove, Free up space, delete + GC.
// Plain `node desktop/test/apm-main.test.js`. Small fixtures only.
const fs = require('fs'), os = require('os'), path = require('path'), crypto = require('crypto'), assert = require('assert');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'apmm-')), root = path.join(tmp, 'APM');
process.env.COMPASS_TEST_APM_MINFREE = '0';
const H = {}, events = [], ipc = { handle: (n, fn) => { H[n] = fn; } };
const M = require('../apm-main').register(ipc, { root, notify: (ch, d) => events.push([ch, d]) });
const call = async (n, ...a) => { const r = await H[n]({}, ...a); if (r && r.ok === false) throw new Error(r.error); return r && typeof r === 'object' && 'v' in r ? r.v : r; };
const objBytes = () => { let t = 0; const od = path.join(root, 'objects'); for (const a of fs.existsSync(od) ? fs.readdirSync(od) : []) if (a.length === 2) for (const f of fs.readdirSync(path.join(od, a))) t += fs.statSync(path.join(od, a, f)).size; return t; };
(async () => {
  const dir = path.join(tmp, 'Beat'); fs.mkdirSync(dir); const flp = path.join(dir, 'Beat.flp'); let mt = Date.now() - 1e6;
  const save = n => { fs.writeFileSync(flp, crypto.randomBytes(n)); mt += 5000; fs.utimesSync(flp, mt / 1000, mt / 1000); };
  await call('apm:enabled', true);
  const u0 = await call('apm:usage'); assert.equal(u0.cap, 20 * 1024 ** 3); assert.equal(u0.prune, false); assert.equal(u0.total, 0);
  for (let i = 1; i <= 8; i++) { save(1000 + i); const r = await call('apm:snapshotNow', flp); assert.ok(r.saved && r.n === i, JSON.stringify(r)); }
  const id = M.projectId(flp); let u = await call('apm:usage'); assert.equal(u.total, objBytes()); assert.equal(u.projects[0].versions, 8);
  console.log('  ok  worker snapshots counted in the running total');

  // cap passed: skipped, status event, nothing removed (default)
  await call('apm:config', { cap: u.total + 100 }); save(2500); events.length = 0;
  let r = await call('apm:snapshotNow', flp); assert.equal(r.saved, false); assert.equal(r.code, 'APM_FULL'); assert.ok(r.need > 0);
  const ev = events.filter(e => e[0] === 'apm:status').pop(); assert.ok(ev && ev[1].skips.length === 1 && ev[1].skips[0].kind === 'full' && ev[1].skips[0].name === 'Beat');
  assert.equal((await call('apm:list', id)).length, 8, 'nothing removed by default'); console.log('  ok  over the cap: skipped, told, nothing removed');

  // Free up space: plan first (nothing changes), then remove
  const plan = await call('apm:planFree'); assert.deepEqual(plan.items.map(x => x.n), [1, 2, 3], 'oldest automatic, newest 5 kept'); assert.equal((await call('apm:list', id)).length, 8);
  assert.ok(plan.enough, JSON.stringify(plan));
  await call('apm:setMeta', id, 1, { milestone: true }); // starred after the plan: kept anyway
  const fr = await call('apm:freeUp', plan.items); assert.equal(fr.removed, 2); assert.ok(fr.freed > 0);
  assert.deepEqual((await call('apm:list', id)).map(v => v.n), [1, 4, 5, 6, 7, 8]);
  await new Promise(r => setTimeout(r, 800)); // room again -> the skipped save is retried
  u = await call('apm:usage'); assert.equal(u.total, objBytes());
  console.log('  ok  Free up space: plan then remove, re-checks milestones, GC frees the bytes' + (u.skips.length ? '' : ', skipped save retried'));

  // opt-in auto-remove: oldest automatic versions go to make room; milestones and newest 5 never
  await call('apm:config', { cap: 0 }); for (let i = 0; i < 3; i++) { save(1100 + i); assert.ok((await call('apm:snapshotNow', flp)).saved); }
  const before = (await call('apm:list', id)).map(v => v.n);
  await call('apm:config', { cap: (await call('apm:usage')).total + 50, prune: true }); save(1200);
  r = await call('apm:snapshotNow', flp); const ns = (await call('apm:list', id)).map(v => v.n);
  assert.ok(r.saved, JSON.stringify(r)); assert.ok(ns.includes(1), 'milestone kept'); assert.ok(ns.length < before.length + 1 && ns.slice(-6).length === 6, 'some old ones removed: ' + before + ' -> ' + ns); assert.ok(before.slice(-5).every(n => ns.includes(n)), 'newest 5 kept');
  assert.equal((await call('apm:usage')).total, objBytes()); console.log('  ok  auto-remove (opt-in) makes room: ' + before.join(',') + ' -> ' + ns.join(',') + ' (saved ' + r.n + ')');

  // delete one version: GC frees what only it used; numbers never reused
  await call('apm:config', { cap: 0, prune: false }); const last = ns[ns.length - 1], b = objBytes();
  const d = await call('apm:deleteVersion', id, last); assert.equal(d.removed, 1); assert.ok(objBytes() < b && d.freed === b - objBytes());
  save(900); r = await call('apm:snapshotNow', flp); assert.equal(r.n, last + 1);
  const sc = await call('apm:rescan'); assert.equal(sc.total, objBytes()); console.log('  ok  delete + GC, numbers not reused, rescan agrees');

  // disk guard
  await call('apm:config', { minFree: 1e15 }); save(800); r = await call('apm:snapshotNow', flp); assert.equal(r.code, 'APM_DISK');
  assert.equal((await call('apm:usage')).skips[0].kind, 'disk'); await call('apm:config', { minFree: 0 });
  r = await call('apm:snapshotNow', flp); assert.ok(r.saved); assert.equal((await call('apm:usage')).skips.length, 0); console.log('  ok  free-disk guard skips and clears');
  console.log('apm-main: all tests passed');
})().catch(e => { console.error(e); process.exitCode = 1; }).finally(() => fs.rmSync(tmp, { recursive: true, force: true }));
