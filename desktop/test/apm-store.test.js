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
  // export zip: names, contents, collision suffix, no overwrite, no leftovers; verified by python's zipfile
  const { spawnSync } = require('child_process');
  const pyZip = z => { const r = spawnSync('python3', ['-I', '-c', 'import sys,zipfile,hashlib,json\nz=zipfile.ZipFile(sys.argv[1])\nbad=z.testzip()\nprint(json.dumps({"bad":bad,"e":{i.filename:hashlib.sha256(z.read(i)).hexdigest() for i in z.infolist()}}))', z], { encoding: 'utf8' }); assert.equal(r.status, 0, r.stderr); return JSON.parse(r.stdout); };
  const ex = path.join(tmp, 'exports'), z1 = await st.exportZip('p1', 1, ex);
  assert.equal(path.basename(z1), 'Song - (Ver. 0.1).zip'); const r1 = pyZip(z1); assert.equal(r1.bad, null);
  assert.deepEqual(Object.keys(r1.e).sort(), v1.files.map(f => f.path).sort()); for (const f of v1.files) assert.equal(r1.e[f.path], f.hash, 'zip content ' + f.path);
  const z1b = await st.exportZip('p1', 1, ex), z1c = await st.exportZip('p1', 1, ex);
  assert.deepEqual([path.basename(z1b), path.basename(z1c)], ['Song - (Ver. 0.1) 2.zip', 'Song - (Ver. 0.1) 3.zip']);
  const p4 = path.join(tmp, 'Two'); fs.mkdirSync(p4); fs.writeFileSync(path.join(p4, 'one.txt'), 'first file'); fs.mkdirSync(path.join(p4, 'sub')); fs.writeFileSync(path.join(p4, 'sub', 'two.bin'), Buffer.from([0, 1, 2, 255]));
  await st.snapshot(p4, 'p4', { name: 'Two' }); const z4 = await st.exportZip('p4', 1, ex), c4 = spawnSync('python3', ['-I', '-m', 'zipfile', '-t', z4], { encoding: 'utf8' }); assert.equal(c4.status, 0, c4.stderr);
  const e4 = pyZip(z4).e, h = b => crypto.createHash('sha256').update(b).digest('hex'); assert.deepEqual(e4, { 'one.txt': h('first file'), 'sub/two.bin': h(Buffer.from([0, 1, 2, 255])) });
  assert.ok(!fs.readdirSync(ex).some(f => f.endsWith('.part')), 'no .part left');
  await assert.rejects(st.exportZip('p4', 9, ex), /no such version/);
  const ZS = require('../zip-stream'); assert.ok(['/a', '\\a', 'C:\\a', 'a/../b', '..\\b', '..'].every(ZS.badName) && !ZS.badName('a/b..c/d'), 'path guard');
  fs.rmSync(ex, { recursive: true, force: true }); fs.rmSync(out, { recursive: true, force: true }); // free disk for the big one
  // memory: 300 MB file
  const p3 = path.join(tmp, 'Big'); fs.mkdirSync(p3); bigFile(path.join(p3, 'Big.flp'), 300);
  const r0 = process.memoryUsage().rss; let peak = r0; const iv = setInterval(() => peak = Math.max(peak, process.memoryUsage().rss), 50);
  await st.snapshot(p3, 'p3'); clearInterval(iv); const grow = (peak - r0) / 1048576; console.log('rss growth MB', grow.toFixed(1)); assert.ok(grow < 150);
  const r1m = process.memoryUsage().rss; peak = r1m; const iv2 = setInterval(() => peak = Math.max(peak, process.memoryUsage().rss), 50);
  const zb = await st.exportZip('p3', 1, ex); clearInterval(iv2); const g2 = (peak - r1m) / 1048576; console.log('export rss growth MB', g2.toFixed(1)); assert.ok(g2 < 150);
  assert.ok(fs.statSync(zb).size > 300 * 1048576); assert.equal(spawnSync('python3', ['-I', '-m', 'zipfile', '-t', zb]).status, 0, '300 MB zip valid'); fs.unlinkSync(zb);
  console.log('apm-store: all tests passed');
})().catch(e => { console.error(e); process.exitCode = 1; }).finally(() => fs.rmSync(tmp, { recursive: true, force: true }));
