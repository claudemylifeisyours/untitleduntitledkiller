// FL Studio projects from the Launcher: create a new project (from FL Studio's default, an empty project, a .flp template
// or a zipped loop package) and rename one (a project folder and its .flp, a single .flp, or a zipped loop package and the
// .flp inside it). Everything stays inside the user's own folders; nothing is ever overwritten.
const path = require('path');
const fs = require('fs');
const zlib = require('zlib');
const G = require('./guard');

const BAD = /[<>:"/\\|?*\u0000-\u001f]/;
function nameProblem(n) {
  if (typeof n !== 'string' || !n.trim()) return 'Type a name first.';
  if (BAD.test(n)) return 'A name cannot contain < > : " / \\ | ? or *';
  if (/[. ]$/.test(n)) return 'A name cannot end with a dot or a space.';
  if (/^(con|prn|aux|nul|com\d|lpt\d)$/i.test(n)) return 'Windows keeps that name for itself. Choose another.';
  if (n.length > 100) return 'That name is too long.';
  return '';
}
// is anything in dir already called name (folder, .flp or .zip), in any letter case?
function clash(dir, name, except) {
  let list = []; try { list = fs.readdirSync(dir); } catch (e) { return false; }
  const k = name.toLowerCase(), ex = except ? path.basename(except).toLowerCase() : null;
  return list.some(f => { const l = f.toLowerCase(); if (l === ex) return false; return l === k || l === k + '.flp' || l === k + '.zip'; });
}

/* ---- a small zip reader and writer (deflate or stored), enough for loop packages ---- */
const CRC = (() => { const t = new Int32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c; } return t; })();
const crc32 = b => { let c = -1; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ -1) >>> 0; };
function zipRead(file) {
  const buf = fs.readFileSync(file); let e = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) if (buf.readUInt32LE(i) === 0x06054b50) { e = i; break; }
  if (e < 0) throw new Error('That zip could not be read');
  const n = buf.readUInt16LE(e + 10); let p = buf.readUInt32LE(e + 16); const out = [];
  for (let i = 0; i < n; i++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) throw new Error('That zip could not be read');
    const method = buf.readUInt16LE(p + 10), csize = buf.readUInt32LE(p + 20), nl = buf.readUInt16LE(p + 28), xl = buf.readUInt16LE(p + 30), cl = buf.readUInt16LE(p + 32), off = buf.readUInt32LE(p + 42);
    const name = buf.toString('utf8', p + 46, p + 46 + nl); p += 46 + nl + xl + cl;
    const lnl = buf.readUInt16LE(off + 26), lxl = buf.readUInt16LE(off + 28), raw = buf.subarray(off + 30 + lnl + lxl, off + 30 + lnl + lxl + csize);
    if (name.endsWith('/')) { out.push({ name, dir: true }); continue; }
    const data = method === 0 ? Buffer.from(raw) : method === 8 ? zlib.inflateRawSync(raw) : null;
    if (!data) throw new Error('That zip uses a packing method Compass Music Player cannot read');
    out.push({ name, data });
  }
  return out;
}
function zipWrite(file, entries) {
  const parts = [], cds = []; let pos = 0;
  for (const en of entries) { if (en.dir) continue;
    // audio and big files are stored as they are (packing them gains little and takes long); the rest is deflated
    const nb = Buffer.from(en.name, 'utf8'), d = en.data, st = en.store || d.length > 8 * 1048576 || /\.(wav|mp3|flac|ogg|aiff?|m4a|zip|png|jpe?g)$/i.test(en.name), z = st ? d : zlib.deflateRawSync(d), mt = st ? 0 : 8, c = crc32(d), h = Buffer.alloc(30), cd = Buffer.alloc(46);
    h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(0x800, 6); h.writeUInt16LE(mt, 8); h.writeUInt32LE(c, 14); h.writeUInt32LE(z.length, 18); h.writeUInt32LE(d.length, 22); h.writeUInt16LE(nb.length, 26);
    cd.writeUInt32LE(0x02014b50, 0); cd.writeUInt16LE(20, 4); cd.writeUInt16LE(20, 6); cd.writeUInt16LE(0x800, 8); cd.writeUInt16LE(mt, 10); cd.writeUInt32LE(c, 16); cd.writeUInt32LE(z.length, 20); cd.writeUInt32LE(d.length, 24); cd.writeUInt16LE(nb.length, 28); cd.writeUInt32LE(pos, 42);
    parts.push(h, nb, z); cds.push(cd, nb); pos += 30 + nb.length + z.length; }
  const cdb = Buffer.concat(cds), end = Buffer.alloc(22), n = cds.length / 2;
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(n, 8); end.writeUInt16LE(n, 10); end.writeUInt32LE(cdb.length, 12); end.writeUInt32LE(pos, 16);
  const out = Buffer.concat([...parts, cdb, end]); if (file) fs.writeFileSync(file, out); return out;
}
// every file under dir, as zip entries named "<prefix>/<relative path>"
function dirEntries(dir, prefix, out = [], depth = 0) {
  if (depth > 12) return out;
  for (const d of fs.readdirSync(dir, { withFileTypes: true })) { const f = path.join(dir, d.name), n = prefix + '/' + d.name;
    if (d.isDirectory()) dirEntries(f, n, out, depth + 1); else if (d.isFile()) out.push({ name: n, data: fs.readFileSync(f) }); }
  return out;
}
// "New Project 01", "New Project 02"…: the first number nothing in dir uses yet (folders, .flp and .zip, any letter case)
function nextNewName(dir) { for (let i = 1; i < 1000; i++) { const n = 'New Project ' + String(i).padStart(2, '0'); if (!clash(dir, n)) return n; } return 'New Project ' + Date.now(); }
// a path inside the zip that stays inside the target folder
const safeRel = n => { const r = path.normalize(String(n).replace(/\\/g, '/')).replace(/^([/\\])+/, ''); return !r || r.startsWith('..') || path.isAbsolute(r) ? null : r; };

// the smallest project FL Studio opens: a header and an empty data chunk
const EMPTY_FLP = () => { const b = Buffer.alloc(22); b.write('FLhd', 0); b.writeUInt32LE(6, 4); b.writeInt16LE(0, 8); b.writeInt16LE(0, 10); b.writeInt16LE(96, 12); b.write('FLdt', 14); b.writeUInt32LE(0, 18); return b; };

function register(ipcMain, h) { // h: { flUserDir, flTemplates, open(file, exe, o), isOpen(file) }
  const projDir = () => path.join(h.flUserDir(), 'Projects');
  const inMine = (f, dirs) => G.localPathOk(f) && (f.toLowerCase().startsWith(h.flUserDir().toLowerCase()) || (Array.isArray(dirs) ? dirs : []).some(d => typeof d === 'string' && G.localPathOk(d) && f.toLowerCase().startsWith(path.resolve(d).toLowerCase() + path.sep)));
  const fileOk = f => typeof f === 'string' && G.localPathOk(f) && /\.(flp|zip)$/i.test(f) && fs.existsSync(f);
  const isFolderProj = f => /\.flp$/i.test(f) && path.basename(path.dirname(f)).toLowerCase() === path.basename(f, path.extname(f)).toLowerCase() && path.resolve(path.dirname(f)) !== path.resolve(projDir());
  const info = f => fileOk(f) ? { name: path.basename(f, path.extname(f)), kind: /\.zip$/i.test(f) ? 'zip' : isFolderProj(f) ? 'folder' : 'flp', path: f } : null;
  const findTpl = re => { try { return (h.flTemplates([]) || []).find(t => re.test(t.name)); } catch (e) { return null; } };

  ipcMain.handle('tp-fl-proj-info', (e, f, dirs) => { try { return info(f); } catch (err) { return null; } });

  ipcMain.handle('tp-fl-proj-create', async (e, o) => {
    try {
      o = o && typeof o === 'object' ? o : {}; const root = projDir(); fs.mkdirSync(root, { recursive: true });
      const name = o.kind === 'pkg' && !String(o.name || '').trim() ? nextNewName(root) : String(o.name || '').trim(), bad = nameProblem(name); if (bad) return { ok: false, error: bad };
      if (clash(root, name)) return { ok: false, error: `A project called ${name} already exists.` };
      const dir = path.join(root, name), flp = path.join(dir, name + '.flp');
      if (o.kind === 'pkg') { // Launcher › New Project: the default cloned into a zipped loop package, "New Project 01.zip" with "New Project 01.flp" inside
        const from = o.from && typeof o.from === 'object' ? o.from : { kind: 'fl' }; let ents;
        if (from.kind === 'zip') { if (!fileOk(from.src) || !/\.zip$/i.test(from.src)) return { ok: false, error: 'Your default zipped loop package is gone. Choose another default.' };
          ents = zipRead(from.src).filter(x => !x.dir && safeRel(x.name)); const first = ents.find(x => /\.flp$/i.test(x.name)); if (!first) return { ok: false, error: 'That zip has no FL Studio project in it.' };
          first.name = name + '.flp'; ents = [first, ...ents.filter(x => x !== first && x.name.toLowerCase() !== first.name.toLowerCase()).map(x => ({ ...x, name: safeRel(x.name).split(path.sep).join('/') }))]; }
        else { let src = null;
          if (from.kind === 'flp') { if (!fileOk(from.src) || !/\.flp$/i.test(from.src)) return { ok: false, error: 'Your default template is gone. Choose another default.' }; src = from.src; }
          else { const t = findTpl(from.kind === 'empty' ? /^empty$/i : /^default$/i); src = t && t.path; }
          ents = [{ name: name + '.flp', data: src ? fs.readFileSync(src) : EMPTY_FLP() }]; }
        const zf = path.join(root, name + '.zip'); fs.writeFileSync(zf, zipWrite(null, ents), { flag: 'wx' });
        const r = o.open === false ? null : await h.open(zf, o.exe, { bak: o.bak }).catch(err => ({ ok: false, error: err.message }));
        return { ok: true, flp: zf, zip: zf, dir: root, name, openError: r && !r.ok ? r.error : '' };
      }
      if (o.kind === 'zip') {
        if (!fileOk(o.src) || !/\.zip$/i.test(o.src)) return { ok: false, error: 'That zipped loop package is gone.' };
        const ents = zipRead(o.src), first = ents.find(x => !x.dir && /\.flp$/i.test(x.name)); if (!first) return { ok: false, error: 'That zip has no FL Studio project in it.' };
        fs.mkdirSync(dir, { recursive: true });
        for (const x of ents) { const r = safeRel(x.name); if (!r) continue; const to = x === first ? flp : path.join(dir, r); if (x.dir) { fs.mkdirSync(to, { recursive: true }); continue; } fs.mkdirSync(path.dirname(to), { recursive: true }); fs.writeFileSync(to, x.data, { flag: 'wx' }); }
      } else {
        let src = null;
        if (o.kind === 'flp') { if (!fileOk(o.src) || !/\.flp$/i.test(o.src)) return { ok: false, error: 'That template is gone.' }; src = o.src; }
        else if (o.kind === 'fl') { const t = findTpl(/^default$/i); src = t && t.path; }
        else if (o.kind === 'empty') { const t = findTpl(/^empty$/i); src = t && t.path; }
        else return { ok: false, error: 'Choose where the project starts from.' };
        fs.mkdirSync(dir, { recursive: true });
        if (src) fs.copyFileSync(src, flp, fs.constants.COPYFILE_EXCL); else fs.writeFileSync(flp, EMPTY_FLP(), { flag: 'wx' });
      }
      const r = await h.open(flp, o.exe, { bak: o.bak }).catch(err => ({ ok: false, error: err.message }));
      return { ok: true, flp, dir, openError: r && !r.ok ? r.error : '' };
    } catch (err) { return { ok: false, error: err.message }; }
  });

  ipcMain.handle('tp-fl-proj-rename', (e, f, nm, dirs) => {
    try {
      const i = info(f); if (!i) return { ok: false, error: 'That project is gone.' }; if (!inMine(f, dirs)) return { ok: false, error: 'Compass Music Player can only rename projects in your FL Studio folders.' };
      const name = String(nm || '').trim(), bad = nameProblem(name); if (bad) return { ok: false, error: bad };
      if (i.kind === 'folder') {
        const d = path.dirname(f), parent = path.dirname(d); if (clash(parent, name, d)) return { ok: false, error: `A project called ${name} already exists.` };
        const nd = path.join(parent, name); fs.renameSync(d, nd); const inner = path.join(nd, path.basename(f)), to = path.join(nd, name + '.flp');
        if (inner !== to) fs.renameSync(inner, to); return { ok: true, from: f, to, dirFrom: d, dirTo: nd };
      }
      const d = path.dirname(f), to = path.join(d, name + path.extname(f)); if (clash(d, name, f)) return { ok: false, error: `A project called ${name} already exists.` };
      if (i.kind === 'zip') { const ents = zipRead(f); let done = false; for (const x of ents) if (!done && !x.dir && /\.flp$/i.test(x.name)) { const p = x.name.split('/'); p[p.length - 1] = name + '.flp'; x.name = p.join('/'); done = true; }
        const tmp = to + '.part'; zipWrite(tmp, ents); fs.renameSync(tmp, to); if (path.resolve(to).toLowerCase() !== path.resolve(f).toLowerCase()) fs.unlinkSync(f); return { ok: true, from: f, to }; }
      fs.renameSync(f, to); return { ok: true, from: f, to };
    } catch (err) { return { ok: false, error: err.message }; }
  });

  /* Rename that keeps the old state (owner, Dec 5): the project is copied under the new name, the old copy is packed and uploaded to the
     Compass cloud as a version, and only once the cloud has confirmed it is the old local copy deleted (tp-fl-proj-dropold). Offline, not
     signed in, or a failed upload: both copies stay. Blocked while FL Studio has the project open. The page never names a path to delete:
     it gets a one-time token for the old copy this handler made. */
  const pend = new Map(); // token → { kind, old (file or folder), from, name }
  ipcMain.handle('tp-fl-proj-rename-safe', async (e, f, nm, dirs) => {
    try {
      const i = info(f); if (!i) return { ok: false, error: 'That project is gone.' }; if (!inMine(f, dirs)) return { ok: false, error: 'Compass Music Player can only rename projects in your FL Studio folders.' };
      const name = String(nm || '').trim(), bad = nameProblem(name); if (bad) return { ok: false, error: bad };
      if (h.isOpen && await h.isOpen(f)) return { ok: false, open: true, error: `${i.name} is open in FL Studio. Save it and close it in FL Studio, then rename it.` };
      const token = require('crypto').randomBytes(16).toString('hex');
      if (i.kind === 'folder') {
        const d = path.dirname(f), parent = path.dirname(d); if (clash(parent, name, d)) return { ok: false, error: `A project called ${name} already exists.` };
        const nd = path.join(parent, name); fs.cpSync(d, nd, { recursive: true, errorOnExist: true, force: false }); const inner = path.join(nd, path.basename(f)), to = path.join(nd, name + '.flp');
        if (inner !== to) fs.renameSync(inner, to); pend.set(token, { kind: 'folder', old: d, from: f, name: i.name });
        return { ok: true, from: f, to, dirFrom: d, dirTo: nd, token, kept: true };
      }
      const d = path.dirname(f), to = path.join(d, name + path.extname(f)); if (clash(d, name, f)) return { ok: false, error: `A project called ${name} already exists.` };
      if (path.resolve(to).toLowerCase() === path.resolve(f).toLowerCase()) { fs.renameSync(f, to); return { ok: true, from: f, to }; } // only the letter case changed: nothing to keep
      if (i.kind === 'zip') { const ents = zipRead(f); let done = false; for (const x of ents) if (!done && !x.dir && /\.flp$/i.test(x.name)) { const p = x.name.split('/'); p[p.length - 1] = name + '.flp'; x.name = p.join('/'); done = true; }
        fs.writeFileSync(to, zipWrite(null, ents), { flag: 'wx' }); }
      else fs.copyFileSync(f, to, fs.constants.COPYFILE_EXCL);
      pend.set(token, { kind: i.kind, old: f, from: f, name: i.name }); return { ok: true, from: f, to, token, kept: true };
    } catch (err) { return { ok: false, error: err.message }; }
  });
  // the old state as one zip, for the cloud version (a zipped loop package goes as it is)
  ipcMain.handle('tp-fl-proj-pack', (e, token) => {
    try { const p = pend.get(String(token)); if (!p) return { ok: false, error: 'Nothing to upload.' };
      let size = 0; const count = (dir, depth = 0) => { for (const d of fs.readdirSync(dir, { withFileTypes: true })) { const f = path.join(dir, d.name); if (d.isDirectory() && depth < 12) count(f, depth + 1); else if (d.isFile()) size += fs.statSync(f).size; } };
      if (p.kind === 'folder') count(p.old); else size = fs.statSync(p.old).size;
      if (size > 1.5 * 1073741824) return { ok: false, error: 'The old copy is too big to upload in one piece.' };
      const data = p.kind === 'zip' ? fs.readFileSync(p.old) : p.kind === 'folder' ? zipWrite(null, dirEntries(p.old, path.basename(p.old))) : zipWrite(null, [{ name: path.basename(p.old), data: fs.readFileSync(p.old) }]);
      return { ok: true, data: new Uint8Array(data.buffer, data.byteOffset, data.length), name: p.name + '.zip', size: data.length };
    } catch (err) { return { ok: false, error: err.message }; }
  });
  // the cloud has the old state: now the old local copy goes (only the one this handler copied from, and only if FL Studio doesn't have it open)
  ipcMain.handle('tp-fl-proj-dropold', async (e, token) => {
    try { const p = pend.get(String(token)); if (!p) return { ok: false, error: 'Nothing to remove.' };
      if (h.isOpen && await h.isOpen(p.from)) return { ok: false, open: true, error: `${p.name} is open in FL Studio, so the old copy stays.` };
      pend.delete(String(token)); if (!fs.existsSync(p.old)) return { ok: true };
      if (p.kind === 'folder') fs.rmSync(p.old, { recursive: true, force: false }); else fs.unlinkSync(p.old); return { ok: true, removed: p.old };
    } catch (err) { return { ok: false, error: err.message }; }
  });
  ipcMain.handle('tp-fl-proj-keepold', (e, token) => { pend.delete(String(token)); return { ok: true }; });
}
module.exports = { register, nameProblem, zipRead, zipWrite, nextNewName };
