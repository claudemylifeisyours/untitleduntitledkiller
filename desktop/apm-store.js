// APM local version store: content-addressed, streams only (never reads a whole project file into memory). Pure Node.
// Layout:  <root>/objects/<h[0:2]>/<h>      raw object (already-compressed formats)
//          <root>/objects/<h[0:2]>/<h>.gz   gzip level 6 object
//          <root>/projects/<id>/versions/<n>.json   {n, at, name, label?, milestone, tags, files:[{path, hash, size, mtimeMs, z}]}
// Nothing here ever deletes or overwrites user files; restore writes a NEW folder.
// shortcut: a single .flp project is just that .flp (no sibling audio folder), widen later.
// shortcut: no garbage collection of objects, versions are never pruned (pruning belongs to a later step).
const fs = require('fs'), path = require('path'), zlib = require('zlib'), crypto = require('crypto');
const { pipeline } = require('stream/promises');
const ZIP = require('./zip-stream');
const RAW = /\.(mp3|ogg|flac|m4a|aac|opus|zip|7z|rar|png|jpg)$/i;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const idOk = s => typeof s === 'string' && /^[\w.-]{1,80}$/.test(s) && s !== '.' && s !== '..';

function create(root, o = {}) {
  const openRead = o.openRead || (f => fs.createReadStream(f)); // injectable for tests (simulated locks)
  const retries = o.retries || 5, retryMs = o.retryMs == null ? 2000 : o.retryMs;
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
      if (have === null) { fs.mkdirSync(d, { recursive: true }); fs.renameSync(tmp, base + (z ? '.gz' : '')); return { hash: h, size, z, added: true }; }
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
  const get = (id, n) => { try { return readJson(path.join(vdir(id), (n | 0) + '.json')); } catch (e) { return null; } };
  const list = id => versionNums(id).map(n => { const v = get(id, n); return v && { n: v.n, at: v.at, label: v.label, milestone: v.milestone, tags: v.tags, files: v.files.length, size: v.files.reduce((a, f) => a + f.size, 0) }; }).filter(Boolean);

  const snapshot = (src, id, meta = {}) => withLock(id, async () => {
    const st = fs.statSync(src), root0 = st.isDirectory() ? src : path.dirname(src), items = [];
    if (st.isDirectory()) walk(src, '', items); else items.push({ abs: src, rel: path.basename(src) });
    const nums = versionNums(id), prev = nums.length ? get(id, nums[nums.length - 1]) : null, pf = new Map(prev ? prev.files.map(f => [f.path, f]) : []);
    const files = [];
    for (const it of items) {
      const s = fs.statSync(it.abs), p = pf.get(it.rel);
      if (p && p.size === s.size && p.mtimeMs === s.mtimeMs) { files.push({ ...p }); continue; }
      const r = await putRetry(it.abs); // a throw here leaves no manifest
      // the DAW was still writing it: a half-saved file must never land in a version (the next save snapshots again)
      const s2 = fs.statSync(it.abs); if (s2.size !== s.size || s2.mtimeMs !== s.mtimeMs || r.size !== s.size) { const e = new Error('file changed while saving: ' + it.rel); e.code = 'APM_BUSY'; throw e; }
      files.push({ path: it.rel, hash: r.hash, size: r.size, mtimeMs: s.mtimeMs, z: r.z });
    }
    files.sort((a, b) => a.path < b.path ? -1 : 1);
    const same = prev && prev.files.length === files.length && prev.files.every((f, i) => f.path === files[i].path && f.hash === files[i].hash);
    if (same) return prev;
    const n = (nums.length ? nums[nums.length - 1] : 0) + 1;
    const v = { n, at: Date.now(), name: String(meta.name || path.basename(src, path.extname(src))), ...(meta.label ? { label: String(meta.label) } : {}), milestone: false, tags: [], files };
    await writeJson(path.join(vdir(id), n + '.json'), v); return v;
  });

  const setMeta = (id, n, m = {}) => withLock(id, async () => {
    const v = get(id, n); if (!v) throw new Error('no such version');
    if (typeof m.label === 'string') v.label = m.label.slice(0, 200);
    if (typeof m.milestone === 'boolean') v.milestone = m.milestone;
    if (Array.isArray(m.tags)) v.tags = m.tags.filter(t => typeof t === 'string').map(t => t.slice(0, 40)).slice(0, 20);
    await writeJson(path.join(vdir(id), (n | 0) + '.json'), v); return v;
  });

  async function restore(id, n, destDir) {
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
  async function exportZip(id, n, destDir) {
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

  function usage() {
    const sizes = new Map(); let total = 0; const od = path.join(root, 'objects');
    try { for (const a of fs.readdirSync(od, { withFileTypes: true })) { if (!a.isDirectory()) continue;
      for (const f of fs.readdirSync(path.join(od, a.name))) { const s = fs.statSync(path.join(od, a.name, f)).size; total += s; sizes.set(f.replace(/\.gz$/, ''), s); } } } catch (e) { }
    const perProject = {};
    try { for (const id of fs.readdirSync(path.join(root, 'projects'))) { const seen = new Set(); let b = 0;
      for (const n of versionNums(id)) { const v = get(id, n); if (v) for (const f of v.files) if (!seen.has(f.hash)) { seen.add(f.hash); b += sizes.get(f.hash) || 0; } } perProject[id] = b; } } catch (e) { }
    return { total, perProject };
  }
  return { snapshot, list, get, setMeta, restore, exportZip, usage };
}
module.exports = { create };
