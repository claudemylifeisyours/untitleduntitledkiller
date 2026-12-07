// APM local version store: content-addressed, streams only (never reads a whole project file into memory). Pure Node.
// Layout:  <root>/objects/<h[0:2]>/<h>      raw object (already-compressed formats)
//          <root>/objects/<h[0:2]>/<h>.gz   gzip level 6 object
//          <root>/projects/<id>/versions/<n>.json   {n, at, name, label?, milestone, tags, files:[{path, hash, size, mtimeMs, z}]}
//          <root>/index.json   accounting index (see Acct below): disk bytes per object, per-project reference counts
// Space: the index keeps a running total (updated on snapshot / delete); a full rescan or GC rebuilds it from disk.
// Nothing here ever deletes or overwrites user files; restore writes a NEW folder.
// shortcut: a single .flp project is just that .flp (no sibling audio folder), widen later.
// Deleting: only deleteVersion (asked for by the user, or by the opt-in "remove oldest automatic versions") and gc (objects no manifest references).
const fs = require('fs'), path = require('path'), zlib = require('zlib'), crypto = require('crypto');
const { pipeline } = require('stream/promises');
const ZIP = require('./zip-stream');
const RAW = /\.(mp3|ogg|flac|m4a|aac|opus|zip|7z|rar|png|jpg)$/i;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const GB = 1024 ** 3;
const keepOf = v => !!(v && (v.milestone || (v.tags && v.tags.length) || v.label)); // milestones, tagged and renamed versions are never removed for space
const coded = (code, msg, x) => Object.assign(new Error(msg), { code }, x || {});

// Readers-writer gate: snapshots, exports, restores, label changes and deletes share it; GC and rescans hold it alone.
// FIFO: a waiting GC blocks later readers, so it can't starve. Main wraps its worker jobs in the same gate.
function createGate() {
  let readers = 0, writer = false; const q = [];
  const pump = () => { while (q.length) { const h = q[0]; if (h.ex) { if (readers || writer) return; writer = true; q.shift(); h.go(); return; } if (writer) return; readers++; q.shift(); h.go(); } };
  const enter = ex => new Promise(r => { q.push({ ex, go: r }); pump(); });
  const leave = ex => { if (ex) writer = false; else readers--; pump(); };
  const run = ex => async fn => { await enter(ex); try { return await fn(); } finally { leave(ex); } };
  return { shared: run(false), exclusive: run(true), busy: () => readers > 0 || writer || q.length > 0, state: () => ({ readers, writer, queued: q.length }) };
}

// Accounting index (plain data so it can cross to a worker):  { obj: {hash: bytes on disk}, proj: {id: {name, ns: {n: [at, keep]}, refs: {hash: count}}} }
// Every object counts once in the total, however many versions and projects use it.
function ixNew() { return { obj: {}, proj: {}, total: 0 }; }
function ixReport(ix) {
  const own = new Map(); for (const id in ix.proj) for (const h in ix.proj[id].refs) { const o = own.get(h); own.set(h, o === undefined || o === id ? id : '*'); }
  const projects = Object.keys(ix.proj).map(id => { const P = ix.proj[id]; let unique = 0, shared = 0; for (const h in P.refs) { const b = ix.obj[h] || 0; if (own.get(h) === id) unique += b; else shared += b; }
    const ns = Object.keys(P.ns); return { id, name: P.name || id, versions: ns.length, unique, shared, last: ns.reduce((a, n) => Math.max(a, P.ns[n][0] || 0), 0) }; });
  let orphan = 0; for (const h in ix.obj) if (!own.has(h)) orphan += ix.obj[h];
  projects.sort((a, b) => (b.unique + b.shared) - (a.unique + a.shared) || a.name.localeCompare(b.name));
  return { total: ix.total, orphan, objects: Object.keys(ix.obj).length, projects };
}
const idOk = s => typeof s === 'string' && /^[\w.-]{1,80}$/.test(s) && s !== '.' && s !== '..';

function create(root, o = {}) {
  const openRead = o.openRead || (f => fs.createReadStream(f)); // injectable for tests (simulated locks)
  const retries = o.retries || 5, retryMs = o.retryMs == null ? 2000 : o.retryMs;
  const gate = o.gate || createGate(), useIdx = o.index !== false, persist = useIdx && !o.indexData, onAdded = o.onAdded || null;
  const statfs = o.statfs || (d => { const x = fs.statfsSync(d); return { free: x.bavail * x.bsize, total: x.blocks * x.bsize }; });
  const ixFile = path.join(root, 'index.json'); let IX = o.indexData ? ixTotal({ obj: o.indexData.obj, proj: o.indexData.proj, total: 0 }) : null;
  const objDir = h => path.join(root, 'objects', h.slice(0, 2));
  const vdir = id => { if (!idOk(id)) throw new Error('bad project id'); return path.join(root, 'projects', id, 'versions'); };
  const locks = new Map();
  const withLock = (id, fn) => { const p = (locks.get(id) || Promise.resolve()).catch(() => { }).then(fn); locks.set(id, p); p.catch(() => { }).then(() => { if (locks.get(id) === p) locks.delete(id); }); return p; };
  const tmpName = d => path.join(d, '.tmp-' + crypto.randomBytes(6).toString('hex'));
  async function writeJson(f, v) { fs.mkdirSync(path.dirname(f), { recursive: true }); const t = tmpName(path.dirname(f)); fs.writeFileSync(t, JSON.stringify(v)); fs.renameSync(t, f); }
  const readJson = f => JSON.parse(fs.readFileSync(f, 'utf8'));
  const exists = f => { try { fs.statSync(f); return true; } catch (e) { return false; } };

  // one pass: hash while writing a temp object; the temp is dropped if that object already exists (dedupe)
  async function putFile(f) {
    const z = !RAW.test(f), tdir = path.join(root, 'objects'); fs.mkdirSync(tdir, { recursive: true });
    const tmp = tmpName(tdir), hash = crypto.createHash('sha256'); let size = 0;
    try {
      const src = openRead(f); src.on('data', c => { hash.update(c); size += c.length; });
      await pipeline(src, ...(z ? [zlib.createGzip({ level: 6 })] : []), fs.createWriteStream(tmp));
      const h = hash.digest('hex'), d = objDir(h), base = path.join(d, h);
      const have = exists(base + '.gz') ? true : exists(base) ? false : null;
      if (have === null) { fs.mkdirSync(d, { recursive: true }); const fin = base + (z ? '.gz' : ''); fs.renameSync(tmp, fin); const disk = fs.statSync(fin).size; noteObj(h, disk); return { hash: h, size, z, added: true, disk }; }
      fs.unlinkSync(tmp); return { hash: h, size, z: have, added: false };
    } catch (e) { try { fs.unlinkSync(tmp); } catch (x) { } throw e; }
  }
  async function putRetry(f) { // FL Studio may hold the file: retry, then give up on the whole snapshot
    for (let i = 1; ; i++) { try { return await putFile(f); } catch (e) { if (!(e.code === 'EBUSY' || e.code === 'EPERM') || i >= retries) throw e; await sleep(retryMs); } }
  }
  function walk(dir, rel, out) {
    for (const d of fs.readdirSync(dir, { withFileTypes: true })) { const p = path.join(dir, d.name), r = rel ? rel + '/' + d.name : d.name;
      if (d.isDirectory()) walk(p, r, out); else if (d.isFile()) out.push({ abs: p, rel: r }); }
  }
  const versionNums = id => { try { return fs.readdirSync(vdir(id)).map(f => /^(\d+)\.json$/.exec(f)).filter(Boolean).map(m => +m[1]).sort((a, b) => a - b); } catch (e) { return []; } };
  const lastN = id => { try { return readJson(path.join(root, 'projects', id, 'last.json')).n | 0; } catch (e) { return 0; } };
  const get = (id, n) => { try { return readJson(path.join(vdir(id), (n | 0) + '.json')); } catch (e) { return null; } };
  const list = id => versionNums(id).map(n => { const v = get(id, n); return v && { n: v.n, at: v.at, label: v.label, milestone: v.milestone, tags: v.tags, files: v.files.length, size: v.files.reduce((a, f) => a + f.size, 0) }; }).filter(Boolean);

  // lim: { cap (bytes, 0 = no limit), used (bytes now; default the index total), minFree (bytes that must stay free on the disk) }
  function checkRoom(est, lim) {
    if (!est || !lim) return;
    if (lim.minFree) { const d = diskOf(); if (d && d.free - est < lim.minFree) throw coded('APM_DISK', 'Not enough free disk space for a new version', { need: lim.minFree + est - d.free, free: d.free, estimate: est }); }
    const used = lim.used != null ? lim.used : useIdx ? acct().total : 0;
    if (lim.cap && used + est > lim.cap) throw coded('APM_FULL', 'Versions are at their space limit', { need: used + est - lim.cap, used, cap: lim.cap, estimate: est });
  }
  function diskOf() { let d = root; for (let i = 0; i < 40 && !exists(d); i++) d = path.dirname(d); try { return statfs(d); } catch (e) { return null; } }
  const snapshot = (src, id, meta = {}, lim = null) => gate.shared(() => withLock(id, async () => {
    const st = fs.statSync(src), root0 = st.isDirectory() ? src : path.dirname(src), items = [];
    if (st.isDirectory()) walk(src, '', items); else items.push({ abs: src, rel: path.basename(src) });
    const nums = versionNums(id), prev = nums.length ? get(id, nums[nums.length - 1]) : null, pf = new Map(prev ? prev.files.map(f => [f.path, f]) : []);
    const files = [], stats = items.map(it => ({ it, s: fs.statSync(it.abs) }));
    // upper bound of what this version adds: the raw size of every changed file (dedupe and gzip can only make it smaller)
    checkRoom(stats.reduce((a, { it, s }) => { const p = pf.get(it.rel); return p && p.size === s.size && p.mtimeMs === s.mtimeMs ? a : a + s.size; }, 0), lim);
    for (const { it, s } of stats) {
      const p = pf.get(it.rel);
      if (p && p.size === s.size && p.mtimeMs === s.mtimeMs) { files.push({ ...p }); continue; }
      const r = await putRetry(it.abs); // a throw here leaves no manifest
      // the DAW was still writing it: a half-saved file must never land in a version (the next save snapshots again)
      const s2 = fs.statSync(it.abs); if (s2.size !== s.size || s2.mtimeMs !== s.mtimeMs || r.size !== s.size) { const e = new Error('file changed while saving: ' + it.rel); e.code = 'APM_BUSY'; throw e; }
      files.push({ path: it.rel, hash: r.hash, size: r.size, mtimeMs: s.mtimeMs, z: r.z });
    }
    files.sort((a, b) => a.path < b.path ? -1 : 1);
    const same = prev && prev.files.length === files.length && prev.files.every((f, i) => f.path === files[i].path && f.hash === files[i].hash);
    if (same) return prev;
    const n = Math.max(nums.length ? nums[nums.length - 1] : 0, lastN(id)) + 1; // numbers are never reused, even after the newest was deleted
    const v = { n, at: Date.now(), name: String(meta.name || path.basename(src, path.extname(src))), ...(meta.label ? { label: String(meta.label) } : {}), milestone: false, tags: [], files };
    await writeJson(path.join(vdir(id), n + '.json'), v); try { await writeJson(path.join(root, 'projects', id, 'last.json'), { n }); } catch (e) { }
    if (useIdx) { ixAdd(acct(), id, v); await saveIndex(); }
    return v;
  }));

  const setMeta = (id, n, m = {}) => gate.shared(() => withLock(id, async () => {
    const v = get(id, n); if (!v) throw new Error('no such version');
    if (typeof m.label === 'string') v.label = m.label.slice(0, 200);
    if (typeof m.milestone === 'boolean') v.milestone = m.milestone;
    if (Array.isArray(m.tags)) v.tags = m.tags.filter(t => typeof t === 'string').map(t => t.slice(0, 40)).slice(0, 20);
    await writeJson(path.join(vdir(id), (n | 0) + '.json'), v);
    if (useIdx) { const P = acct().proj[id]; if (P && P.ns[v.n]) { P.ns[v.n][1] = keepOf(v) ? 1 : 0; await saveIndex(); } }
    return v;
  }));

  const restore = (id, n, destDir) => gate.shared(() => restoreNow(id, n, destDir));
  async function restoreNow(id, n, destDir) {
    const v = get(id, n); if (!v) throw new Error('no such version');
    const safeName = String(v.name).replace(/[<>:"/\\|?*\x00-\x1f]/g, '_') || 'project';
    let out = path.join(destDir, `${safeName} (Ver. 0.${v.n} restored)`); for (let i = 2; exists(out); i++) out = path.join(destDir, `${safeName} (Ver. 0.${v.n} restored) ${i}`);
    fs.mkdirSync(out, { recursive: true });
    for (const f of v.files) {
      const dest = path.resolve(out, ...f.path.split('/')); if (!dest.startsWith(path.resolve(out) + path.sep)) throw new Error('bad path in version'); // never write outside the new folder
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      const obj = path.join(objDir(f.hash), f.hash + (f.z ? '.gz' : '')), tmp = dest + '.part';
      await pipeline(fs.createReadStream(obj), ...(f.z ? [zlib.createGunzip()] : []), fs.createWriteStream(tmp)); fs.renameSync(tmp, dest);
    }
    return out;
  }

  // streams every object (gunzipped when z) into a store-only zip at its stored path; .part then rename; never overwrites
  const exportZip = (id, n, destDir) => gate.shared(() => exportNow(id, n, destDir));
  async function exportNow(id, n, destDir) {
    const v = get(id, n); if (!v) throw new Error('no such version');
    const safeName = String(v.name).replace(/[<>:"/\\|?*\x00-\x1f]/g, '_') || 'project', base = `${safeName} - (Ver. 0.${v.n})`;
    for (const f of v.files) if (ZIP.badName(f.path)) throw new Error('bad path in version');
    fs.mkdirSync(destDir, { recursive: true });
    let out = path.join(destDir, base + '.zip'); for (let i = 2; exists(out); i++) out = path.join(destDir, `${base} ${i}.zip`);
    const part = out + '.part', z = ZIP.create(part); let cur = null;
    try {
      for (const f of v.files) { const obj = path.join(objDir(f.hash), f.hash + (f.z ? '.gz' : '')), rs = fs.createReadStream(obj), src = f.z ? rs.pipe(zlib.createGunzip()) : rs;
        rs.on('error', e => src.destroy(e)); cur = [rs, src]; await z.add(f.path, src, f.size, f.mtimeMs); }
      await z.finish(); if (exists(out)) throw new Error('file exists'); fs.renameSync(part, out);
    } catch (e) { if (cur) cur.forEach(x => x.destroy()); z.abort(); try { fs.unlinkSync(part); } catch (x) { } throw e; }
    return out;
  }

  // ---- accounting index ----
  const objFile = (h, z) => path.join(objDir(h), h + (z ? '.gz' : ''));
  const objSize = f => { try { return fs.statSync(objFile(f.hash, f.z)).size; } catch (e) { try { return fs.statSync(objFile(f.hash, !f.z)).size; } catch (x) { return 0; } } };
  function noteObj(h, disk) { if (onAdded) onAdded(h, disk); if (useIdx && IX && !(h in IX.obj)) { IX.obj[h] = disk; IX.total += disk; } }
  function ixAdd(ix, id, v) {
    const P = ix.proj[id] = ix.proj[id] || { name: v.name, ns: {}, refs: {} }; if (P.ns[v.n]) return;
    const top = Object.keys(P.ns).reduce((a, k) => Math.max(a, +k), 0); if (v.n >= top) P.name = v.name;
    P.ns[v.n] = [v.at, keepOf(v) ? 1 : 0];
    for (const f of v.files) { P.refs[f.hash] = (P.refs[f.hash] || 0) + 1; if (!(f.hash in ix.obj)) { const b = objSize(f); ix.obj[f.hash] = b; ix.total += b; } }
  }
  function ixRemove(ix, id, v) {
    const P = ix.proj[id]; if (!P || !P.ns[v.n]) return; Reflect.deleteProperty(P.ns, v.n);
    for (const f of v.files) if (P.refs[f.hash] && --P.refs[f.hash] <= 0) Reflect.deleteProperty(P.refs, f.hash); // the object stays counted until GC removes it
    if (!Object.keys(P.ns).length) Reflect.deleteProperty(ix.proj, id);
  }
  function ixTotal(ix) { let t = 0; for (const h in ix.obj) t += ix.obj[h]; ix.total = t; return ix; }
  // bring a saved index up to date with the manifests on disk (a crash between a manifest write and the index write is repaired here)
  function reconcile(ix) {
    let ids = []; try { ids = fs.readdirSync(path.join(root, 'projects')).filter(idOk); } catch (e) { }
    for (const id of Object.keys(ix.proj)) if (!ids.includes(id)) Reflect.deleteProperty(ix.proj, id);
    for (const id of ids) {
      const nums = versionNums(id), P = ix.proj[id];
      if (P && Object.keys(P.ns).some(n => !nums.includes(+n))) Reflect.deleteProperty(ix.proj, id); // a manifest vanished: recount this project
      const Q = ix.proj[id]; for (const n of nums) if (!Q || !Q.ns[n]) { const v = get(id, n); if (v && Array.isArray(v.files)) ixAdd(ix, id, v); }
    }
    return ixTotal(ix);
  }
  function loadIndex() { let ix = null; try { const j = readJson(ixFile); if (j && j.obj && j.proj) ix = { obj: j.obj, proj: j.proj, total: 0 }; } catch (e) { } return reconcile(ix || ixNew()); }
  function acct() { if (!IX) IX = loadIndex(); return IX; }
  let saveP = Promise.resolve();
  const writeIndex = async () => { if (!persist || !IX) return; fs.mkdirSync(root, { recursive: true }); const t = tmpName(root); await fs.promises.writeFile(t, JSON.stringify({ v: 1, obj: IX.obj, proj: IX.proj })); await fs.promises.rename(t, ixFile); };
  const saveIndex = () => (saveP = saveP.then(writeIndex, writeIndex));
  function setIndex(ix) { IX = ixTotal({ obj: ix.obj, proj: ix.proj, total: 0 }); return saveIndex(); }

  // full rebuild from disk: every object file once, every manifest. Read-only. (Runs in a worker in the app.)
  function scanNow() {
    const ix = ixNew(), od = path.join(root, 'objects');
    for (const a of (() => { try { return fs.readdirSync(od, { withFileTypes: true }); } catch (e) { return []; } })()) { if (!a.isDirectory() || a.name.length !== 2) continue;
      for (const f of fs.readdirSync(path.join(od, a.name))) { if (f.startsWith('.tmp-')) continue; try { ix.obj[f.replace(/\.gz$/, '')] = fs.statSync(path.join(od, a.name, f)).size; } catch (e) { } } }
    let ids = []; try { ids = fs.readdirSync(path.join(root, 'projects')).filter(idOk); } catch (e) { }
    for (const id of ids) for (const n of versionNums(id)) { const v = get(id, n); if (v && Array.isArray(v.files)) ixAdd(ix, id, v); }
    return ixTotal(ix);
  }
  const rescan = () => gate.exclusive(async () => { const ix = scanNow(); if (useIdx) await setIndex(ix); return ixReport(ix); });

  // ---- garbage collection: mark from every manifest, then sweep. Crash-safe: marking only reads, sweeping only removes
  // objects no manifest names, so stopping at any point leaves every version whole. A manifest that can't be read stops it.
  // The caller must hold the gate alone (gc() does; the app's worker job runs inside main's exclusive section).
  function gcNow(opt = {}) {
    const tmpAge = opt.tmpAgeMs == null ? 3600e3 : opt.tmpAgeMs, now = Date.now(), live = new Set(), ix = ixNew();
    let ids = []; try { ids = fs.readdirSync(path.join(root, 'projects')).filter(idOk); } catch (e) { }
    for (const id of ids) {
      const vd = vdir(id); let names = []; try { names = fs.readdirSync(vd); } catch (e) { continue; }
      for (const f of names) {
        if (f.startsWith('.tmp-')) { try { if (now - fs.statSync(path.join(vd, f)).mtimeMs > tmpAge) fs.unlinkSync(path.join(vd, f)); } catch (e) { } continue; }
        if (!/^\d+\.json$/.test(f)) continue;
        let v; try { v = readJson(path.join(vd, f)); } catch (e) { throw coded('APM_GC_STOP', 'Cleanup stopped: a version file could not be read (' + id + '/' + f + '). Nothing was removed.'); }
        if (!v || !Array.isArray(v.files)) throw coded('APM_GC_STOP', 'Cleanup stopped: a version file is damaged (' + id + '/' + f + '). Nothing was removed.');
        for (const x of v.files) live.add(x.hash); ix.proj[id] = ix.proj[id] || { name: v.name, ns: {}, refs: {} }; ixAddMark(ix, id, v);
      }
    }
    let freed = 0, removed = 0; const od = path.join(root, 'objects');
    for (const a of (() => { try { return fs.readdirSync(od, { withFileTypes: true }); } catch (e) { return []; } })()) {
      const p0 = path.join(od, a.name);
      if (a.isFile() && a.name.startsWith('.tmp-')) { try { const st = fs.statSync(p0); if (now - st.mtimeMs > tmpAge) { fs.unlinkSync(p0); freed += st.size; } } catch (e) { } continue; }
      if (!a.isDirectory() || a.name.length !== 2) continue;
      for (const f of fs.readdirSync(p0)) { const p = path.join(p0, f), h = f.replace(/\.gz$/, ''); let size = 0; try { size = fs.statSync(p).size; } catch (e) { continue; }
        if (live.has(h)) { ix.obj[h] = size; continue; }
        try { fs.unlinkSync(p); freed += size; removed++; } catch (e) { ix.obj[h] = size; } }
      try { if (!fs.readdirSync(p0).length) fs.rmdirSync(p0); } catch (e) { }
    }
    for (const id in ix.proj) for (const h in ix.proj[id].refs) if (!(h in ix.obj)) ix.obj[h] = 0; // named by a version but missing on disk
    return { freed, removed, index: ixTotal(ix) };
  }
  function ixAddMark(ix, id, v) { const P = ix.proj[id], top = Object.keys(P.ns).reduce((a, k) => Math.max(a, +k), 0); if (v.n >= top) P.name = v.name; P.ns[v.n] = [v.at, keepOf(v) ? 1 : 0]; for (const f of v.files) P.refs[f.hash] = (P.refs[f.hash] || 0) + 1; }
  const gc = opt => gate.exclusive(async () => { const r = gcNow(opt); if (useIdx) await setIndex(r.index); return { freed: r.freed, removed: r.removed }; });

  // ---- deleting versions (asked for by the user; never automatic unless the "remove oldest automatic versions" setting is on)
  async function dropVersion(id, n) { // no gate: callers hold it
    const v = get(id, n); if (!v) return null;
    if (useIdx) { ixRemove(acct(), id, v); await saveIndex(); } // index first: a crash before the unlink is repaired by reconcile
    try { fs.unlinkSync(path.join(vdir(id), (n | 0) + '.json')); } catch (e) { if (e.code !== 'ENOENT') { if (useIdx) { ixAdd(acct(), id, v); await saveIndex(); } throw e; } }
    return v;
  }
  const deleteVersion = (id, n) => gate.shared(() => withLock(id, () => dropVersion(id, n)));

  // Which automatic versions "Free up space" would remove, oldest first, until `need` bytes would be freed.
  // Never: milestones, tagged or renamed versions, or the newest `keepNewest` (5) of a project. Reads only the candidates' manifests.
  function planFree(need, opt = {}) {
    const ix = acct(), keepNewest = opt.keepNewest == null ? 5 : opt.keepNewest, cnt = new Map();
    for (const id in ix.proj) for (const h in ix.proj[id].refs) cnt.set(h, (cnt.get(h) || 0) + ix.proj[id].refs[h]);
    let freed = 0; for (const h in ix.obj) if (!cnt.get(h)) freed += ix.obj[h]; // already unreferenced: the cleanup removes these anyway
    const orphan = freed, cands = [];
    for (const id in ix.proj) { const P = ix.proj[id], ns = Object.keys(P.ns).map(Number).sort((a, b) => b - a);
      ns.slice(keepNewest).forEach(n => { if (!P.ns[n][1]) cands.push({ id, n, at: P.ns[n][0], name: P.name || id }); }); }
    cands.sort((a, b) => a.at - b.at || a.n - b.n);
    const items = [];
    for (const c of cands) { if (need != null && freed >= need) break;
      const v = get(c.id, c.n); if (!v || keepOf(v)) continue; let f = 0;
      for (const x of v.files) { const k = (cnt.get(x.hash) || 0) - 1; cnt.set(x.hash, k); if (k === 0) f += ix.obj[x.hash] || 0; }
      freed += f; items.push({ ...c, freed: f, size: v.files.reduce((a, x) => a + x.size, 0) }); }
    return { items, freed, orphan, need: need == null ? null : need, enough: need == null || freed >= need, protectedCount: Object.values(ix.proj).reduce((a, P) => a + Object.keys(P.ns).length, 0) - cands.length };
  }
  // re-checks each version (it may have been starred or tagged since the plan), then removes them; GC runs after (the caller's job in the app)
  async function dropPlanned(items, opt = {}) {
    const keepNewest = opt.keepNewest == null ? 5 : opt.keepNewest, done = [];
    for (const it of items || []) { if (!idOk(it.id)) continue; const nums = versionNums(it.id); if (nums.slice(-keepNewest).includes(+it.n)) continue;
      const v = get(it.id, it.n); if (!v || keepOf(v)) continue; if (await dropVersion(it.id, it.n)) done.push({ id: it.id, n: +it.n }); }
    return done;
  }

  // main thread: count what a worker snapshot wrote (objects even when it failed; the manifest when it made one)
  async function noteSnapshot(id, n, added) { const ix = acct(); for (const a of added || []) if (a && typeof a.hash === 'string' && !(a.hash in ix.obj)) { ix.obj[a.hash] = +a.disk || 0; ix.total += +a.disk || 0; }
    if (n) { const v = get(id, n); if (v && Array.isArray(v.files)) ixAdd(ix, id, v); } await saveIndex(); }
  const report = () => ixReport(acct());
  function usage() { const r = report(), perProject = {}; for (const p of r.projects) perProject[p.id] = p.unique + p.shared; return { ...r, perProject }; }
  return { snapshot, list, get, setMeta, restore, exportZip, usage, report, rescan, scanNow, gc, gcNow, deleteVersion, dropVersion, planFree, dropPlanned, setIndex, noteSnapshot, gate, index: () => acct(), versionNums, diskOf };
}
module.exports = { create, createGate, ixReport, keepOf, GB };
