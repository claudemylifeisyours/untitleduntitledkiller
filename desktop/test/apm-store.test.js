// plain `node desktop/test/apm-store.test.js`
const fs = require('fs'), os = require('os'), path = require('path'), crypto = require('crypto'), assert = require('assert');
const { create } = require('../apm-store');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'apm-')), root = path.join(tmp, 'APM');
const sha = f => new Promise(r => { const h = crypto.createHash('sha256'); fs.createReadStream(f).on('data', c => h.update(c)).on('end', () => r(h.digest('hex'))); });
const objs = () => { let n = 0; const od = path.join(root, 'objects'); for (const a of fs.existsSync(od) ? fs.readdirSync(od) : []) if (a.length === 2) n += fs.readdirSync(path.join(od, a)).length; return n; };
function bigFile(f, mb) { const fd = fs.openSync(f, 'w'); for (let i = 0; i < mb; i++) fs.writeSync(fd, crypto.randomBytes(1 << 20)); fs.closeSync(fd); }
(async () => {
  const st = create(root, { retryMs: 5 });
  const p1 = path.join(tmp, 'Song'); fs.mkdirSync(path.join(p1, 'Audio'), { recursive: true });
  bigFile(path.join(p1, 'Song.flp'), 50); fs.writeFileSync(path.join(p1, 'a.txt'), 'hello'); fs.writeFileSync(path.join(p1, 'Audio', 'k.wav'), 'kick'); fs.writeFileSync(path.join(p1, 'Audio', 'x.mp3'), 'raw!');
  const v1 = await st.snapshot(p1, 'p1', { name: 'Song' });
  assert.equal(v1.n, 1); assert.equal(v1.files.length, 4); assert.equal(objs(), 4); assert.ok(v1.files.find(f => f.path === 'Audio/x.mp3').z === false);
  assert.equal((await st.snapshot(p1, 'p1')).n, 1, 'unchanged -> same version');
  fs.writeFileSync(path.join(p1, 'a.txt'), 'hello world'); const v2 = await st.snapshot(p1, 'p1');
  assert.equal(v2.n, 2); assert.equal(objs(), 5, 'only 1 new object');
  const p2 = path.join(tmp, 'Other'); fs.mkdirSync(p2); fs.writeFileSync(path.join(p2, 'copy.txt'), 'hello world');
  await st.snapshot(p2, 'p2'); assert.equal(objs(), 5, 'cross-project dedupe');
  const out = await st.restore('p1', 1, tmp); assert.ok(/Song \(Ver\. 0\.1 restored\)$/.test(out));
  for (const f of v1.files) assert.equal(await sha(path.join(out, ...f.path.split('/'))), f.hash);
  assert.equal(fs.readFileSync(path.join(p1, 'a.txt'), 'utf8'), 'hello world', 'originals untouched');
  await st.setMeta('p1', 2, { label: 'mix', milestone: true, tags: ['final'] });
  const g = create(root).get('p1', 2); assert.deepEqual([g.label, g.milestone, g.tags], ['mix', true, ['final']]);
  const u = st.usage(); assert.equal(u.total, fs.readdirSync(path.join(root, 'objects')).filter(a => a.length === 2).reduce((s, a) => s + fs.readdirSync(path.join(root, 'objects', a)).reduce((t, f) => t + fs.statSync(path.join(root, 'objects', a, f)).size, 0), 0));
  assert.ok(u.perProject.p1 > u.perProject.p2 && u.perProject.p2 > 0);
  // locked file: every open fails with EBUSY -> no manifest
  let tries = 0; const busy = create(root, { retryMs: 1, openRead: f => { if (/a\.txt$/.test(f)) { tries++; const e = new Error('busy'); e.code = 'EBUSY'; const s = new (require('stream').Readable)({ read() { this.destroy(e); } }); return s; } return fs.createReadStream(f); } });
  fs.writeFileSync(path.join(p1, 'a.txt'), 'changed again'); await assert.rejects(busy.snapshot(p1, 'p1'), { code: 'EBUSY' });
  assert.equal(tries, 5); assert.equal(st.list('p1').length, 2, 'no partial manifest');
  assert.ok(!fs.readdirSync(path.join(root, 'objects')).some(f => f.startsWith('.tmp-')), 'no temp left');
  // mid-write: the file grows while it is read -> APM_BUSY, no manifest
  const midw = create(root, { openRead: f => { const r = fs.createReadStream(f); if (/a\.txt$/.test(f)) r.once('end', () => fs.appendFileSync(f, ' more')); return r; } });
  fs.writeFileSync(path.join(p1, 'a.txt'), 'mid write'); await assert.rejects(midw.snapshot(p1, 'p1'), { code: 'APM_BUSY' });
  assert.equal(st.list('p1').length, 2, 'no half-saved version');
  // memory: 300 MB file
  const p3 = path.join(tmp, 'Big'); fs.mkdirSync(p3); bigFile(path.join(p3, 'Big.flp'), 300);
  const r0 = process.memoryUsage().rss; let peak = r0; const iv = setInterval(() => peak = Math.max(peak, process.memoryUsage().rss), 50);
  await st.snapshot(p3, 'p3'); clearInterval(iv); const grow = (peak - r0) / 1048576; console.log('rss growth MB', grow.toFixed(1)); assert.ok(grow < 150);
  console.log('apm-store: all tests passed');
})().catch(e => { console.error(e); process.exitCode = 1; }).finally(() => fs.rmSync(tmp, { recursive: true, force: true }));
