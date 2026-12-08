// FL Studio care for the Launcher (FL Studio only):
//  - which FL Studio version a project was saved in, and the installed versions to open it with (Open in Project's Version / Bring Forward);
//  - is a project open in FL Studio right now (renaming waits for it to close);
//  - crash recovery: a checkpoint copy of the project each time the Launcher opens it, then the backups FL Studio writes and FL Studio's
//    process are watched; when FL Studio is gone and a backup is newer than the last save, the page shows "Crash Backup Detected".
// Nothing here deletes or overwrites a project without keeping a copy first; checkpoints are Compass Music Player's own copies.
const path = require('path');
const fs = require('fs');
const G = require('./guard');

function register(ipcMain, h) { // h: { app, win(), flUserDir(), dataDir(), dawScan(), exeOk(f), installMajor(label), flOpenFile(f, exe), zipRead, zipWrite }
  const app = h.app, TEST = !app.isPackaged && process.env.COMPASS_TEST_FL_STATE ? process.env.COMPASS_TEST_FL_STATE : ''; // tests only: a JSON file stands in for FL Studio
  const testState = () => { try { return JSON.parse(fs.readFileSync(TEST, 'utf8')); } catch (e) { return {}; } };
  const testWrite = st => { try { fs.writeFileSync(TEST, JSON.stringify(st)); } catch (e) { } };
  const stamp = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}${String(d.getMinutes()).padStart(2, '0')}${String(d.getSeconds()).padStart(2, '0')}`;
  const base = f => path.basename(f, path.extname(f));
  const mtime = f => { try { return fs.statSync(f).mtimeMs; } catch (e) { return 0; } };
  const projOk = f => typeof f === 'string' && G.projOk(f, 'fl') && fs.existsSync(f);

  /* ---- is FL Studio running, and what do its windows say (the title names the open project) ---- */
  async function flProcs() {
    if (TEST) { const st = testState(); return { known: true, running: !!st.running, titles: Array.isArray(st.titles) ? st.titles.map(String) : [] }; }
    if (process.platform !== 'win32') return { known: false, running: false, titles: [] };
    const { execFile } = require('child_process');
    const run = img => new Promise(res => execFile('tasklist', ['/v', '/fo', 'csv', '/nh', '/fi', 'imagename eq ' + img], { windowsHide: true, timeout: 10000 }, (err, out) => res(err ? null : String(out || ''))));
    const outs = await Promise.all(['FL64.exe', 'FL.exe'].map(run)); if (outs.every(o => o === null)) return { known: false, running: false, titles: [] };
    const titles = []; let running = false;
    for (const o of outs) for (const line of String(o || '').split(/\r?\n/)) { if (!/^"/.test(line)) continue; const cols = line.match(/"((?:[^"]|"")*)"/g) || []; if (cols.length < 2) continue;
      running = true; const t = cols[cols.length - 1].slice(1, -1).replace(/""/g, '"'); if (t && t !== 'N/A') titles.push(t); }
    return { known: true, running, titles };
  }
  const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  async function isOpen(file) {
    if (typeof file !== 'string' || !file) return false; const n = base(file); if (!n) return false;
    const re = new RegExp('(^|[\\s\\-–—\\[(|])' + esc(n) + '(\\.flp|\\.zip)?($|\\s*[\\-–—|\\])*])', 'i'); // "My Song - FL Studio 2024", "FL Studio 21 - My Song.flp", not "My Song 2"
    const p = await flProcs(); if (p.titles.some(t => re.test(t))) return true;
    if (process.platform === 'win32' && !TEST) { try { const fd = fs.openSync(file, 'r+'); fs.closeSync(fd); } catch (e) { if (e.code === 'EBUSY' || e.code === 'EPERM') return true; } } // a file FL Studio holds locked
    return false;
  }

  /* ---- FL Studio version: event 199 (FLP_Version) in the .flp's data chunk, e.g. "21.2.3.4004" (for a zipped package: the .flp inside) ---- */
  function verOfBuf(b) {
    try { if (!b || b.length < 22 || b.toString('latin1', 0, 4) !== 'FLhd') return '';
      let i = 8 + b.readUInt32LE(4); if (b.toString('latin1', i, i + 4) !== 'FLdt') return ''; i += 8; const n = Math.min(b.length, i + 65536);
      while (i < n) { const id = b[i++]; if (id < 64) i += 1; else if (id < 128) i += 2; else if (id < 192) i += 4;
        else { let len = 0, sh = 0, c; do { c = b[i++]; len |= (c & 127) << sh; sh += 7; } while (c & 128 && i < n && sh < 28);
          if (id === 199) { const v = b.toString('latin1', i, Math.min(n, i + len)).replace(/\0[\s\S]*$/, ''); return /^\d+(\.\d+)*$/.test(v) ? v : ''; } i += len; } }
    } catch (e) { } return '';
  }
  function verOf(file) {
    try { if (/\.zip$/i.test(file)) { const e = h.zipRead(file).find(x => !x.dir && /\.flp$/i.test(x.name)); return e ? verOfBuf(e.data) : ''; }
      const fd = fs.openSync(file, 'r'), b = Buffer.alloc(70000), n = fs.readSync(fd, b, 0, b.length, 0); fs.closeSync(fd); return verOfBuf(b.subarray(0, n)); } catch (e) { return ''; }
  }
  const major = v => { const m = /^(\d+)\./.exec(v || ''); return m ? +m[1] : 0; };
  function installs() {
    let list = []; try { list = ((h.dawScan().versions || {}).fl || []).map(x => ({ label: x.label, path: x.path, major: h.installMajor(x.label) })); } catch (e) { }
    if (TEST) for (const x of (testState().installs || [])) if (x && typeof x.path === 'string') list.push({ label: String(x.label || ''), path: x.path, major: h.installMajor(String(x.label || '')), test: true });
    return list.filter(x => x.major);
  }

  /* ---- checkpoints: Documents\Compass\FL Studio Checkpoints\<project>\<project> (checkpoint 2026-12-05 143000).flp; the newest 20 per project are kept ---- */
  const ckRoot = () => path.join(h.dataDir(), 'FL Studio Checkpoints'), bakHome = () => path.join(h.dataDir(), 'FL Studio Backups');
  function checkpoint(file, why) {
    const n = base(file), dir = path.join(ckRoot(), n.replace(/[<>:"/\\|?*\x00-\x1f]/g, '_')); fs.mkdirSync(dir, { recursive: true });
    let to = path.join(dir, `${n} (${why || 'checkpoint'} ${stamp()})${path.extname(file)}`); for (let i = 2; fs.existsSync(to); i++) to = path.join(dir, `${n} (${why || 'checkpoint'} ${stamp()} ${i})${path.extname(file)}`);
    fs.copyFileSync(file, to, fs.constants.COPYFILE_EXCL);
    try { const mine = fs.readdirSync(dir).filter(f => / \((checkpoint|before promote) \d{4}-\d\d-\d\d \d{6}( \d+)?\)\.(flp|zip)$/i.test(f)).map(f => ({ f: path.join(dir, f), t: mtime(path.join(dir, f)) })).sort((a, b) => b.t - a.t);
      for (const x of mine.slice(20)) fs.unlinkSync(x.f); } catch (e) { }
    return to;
  }

  /* ---- sessions (a project the Launcher opened) and crash notices, kept across restarts ---- */
  const stFile = () => path.join(app.getPath('userData'), 'fl-care.json');
  let ST = { sessions: [], crashes: [] };
  try { const j = JSON.parse(fs.readFileSync(stFile(), 'utf8')); const okp = x => x && G.localPathOk(x.file);
    ST = { sessions: (j.sessions || []).filter(okp), crashes: (j.crashes || []).filter(x => okp(x) && G.localPathOk(x.backup)) }; } catch (e) { }
  const stSave = () => { try { fs.writeFileSync(stFile(), JSON.stringify(ST)); } catch (e) { } };
  const bakDirs = s => [...new Set([...(s.bak || []).filter(d => typeof d === 'string' && G.localPathOk(d)), path.join(h.flUserDir(), 'Projects', 'Backup'), bakHome()].map(d => path.resolve(d)))].filter(d => fs.existsSync(d));
  // FL Studio names backups after the project: "<name> (overwritten at 1532).flp", "<name> (autosave).flp", or "<name>.flp" in its Backup folder
  function newestBackup(s) {
    const n = s.name.toLowerCase(); let best = null;
    const walk = (dir, depth) => { let ents = []; try { ents = fs.readdirSync(dir, { withFileTypes: true }); } catch (e) { return; }
      for (const d of ents) { const f = path.join(dir, d.name); if (d.isDirectory()) { if (depth > 0) walk(f, depth - 1); continue; }
        if (!/\.flp$/i.test(d.name)) continue; const b = base(d.name).toLowerCase(); if (b !== n && !b.startsWith(n + ' (') && !b.startsWith(n + ' -') && !b.startsWith(n + '_')) continue;
        const t = mtime(f); if (!best || t > best.time) best = { path: f, time: t }; } };
    for (const d of bakDirs(s)) walk(d, 1);
    return best;
  }
  const send = (ch, v) => { try { const w = h.win(); if (w && !w.isDestroyed()) w.webContents.send(ch, v); } catch (e) { } };
  function finish(s) {
    ST.sessions = ST.sessions.filter(x => x !== s);
    const bk = newestBackup(s), saved = mtime(s.file);
    if (bk && bk.time > Math.max(saved, s.started) + 1000 && !ST.crashes.some(c => c.backup === bk.path && c.bakTime === bk.time)) {
      const c = { id: require('crypto').randomBytes(8).toString('hex'), file: s.file, name: s.name, backup: bk.path, bakTime: bk.time, savedTime: saved, checkpoint: s.checkpoint || '', bak: s.bak || [], at: Date.now() };
      ST.crashes = [c, ...ST.crashes.filter(x => x.file !== s.file)].slice(0, 20); stSave(); send('tp-fl-crash', c); return c;
    }
    stSave(); return null;
  }
  /* A project opened straight in FL Studio (Explorer, FL's recent list, a double-click) was never watched, so APM only ever
     captured projects launched from Compass's Launcher — the reason version capture "never worked" for normal FL use. While FL
     runs, its window title names the open project; adopt any such project as a watched session so its next save is captured.
     Candidate paths come from the Launcher's recent/known list (h.openPaths); lastMt/lastBak start at "now", so only genuine
     future changes make a version — no baseline churn. */
  function adoptOpen(titles) {
    if (!Array.isArray(titles) || !titles.length) return;
    let paths = []; try { paths = TEST ? (Array.isArray(testState().projects) ? testState().projects : []) : (h.openPaths ? h.openPaths() : []); } catch (e) { paths = []; }
    for (const f of paths) {
      if (!projOk(f)) continue; const n = base(f); if (!n) continue;
      const re = new RegExp('(^|[\\s\\-–—\\[(|])' + esc(n) + '(\\.flp|\\.zip)?($|\\s*[\\-–—|\\])*])', 'i'); // the title names this project (same match as isOpen)
      if (!titles.some(t => re.test(t))) continue;
      const key = path.resolve(f).toLowerCase(); if (ST.sessions.some(s => path.resolve(s.file).toLowerCase() === key)) continue; // already watched
      const s = { file: f, name: n, started: Date.now(), seen: true, adopted: true }; const bk = newestBackup(s); s.lastBak = bk ? bk.time : 0; s.lastMt = mtime(f);
      ST.sessions = [...ST.sessions, s].slice(-20); stSave();
    }
  }
  let ticking = false;
  async function tick() {
    if (ticking) return; ticking = true;
    try { const p = await flProcs(); if (!p.known) return; if (p.running) adoptOpen(p.titles); if (!ST.sessions.length) return; const now = Date.now(); let changed = false;
      for (const s of [...ST.sessions]) {
        if (p.running) { if (!s.seen) { s.seen = true; changed = true; } const bk = newestBackup(s), mt = mtime(s.file); let saved = false;
          if (bk && bk.time !== s.lastBak) { s.lastBak = bk.time; changed = saved = true; }
          if (s.lastMt && mt !== s.lastMt) saved = true; if (mt !== s.lastMt) { s.lastMt = mt; changed = true; }
          if (saved && h.onSave) { try { h.onSave(s.file); } catch (e) { } } continue; } // an FL save: APM captures it (debounced, off-thread, only when enabled)
        if (!s.seen && now - s.started < 120000) continue; // FL Studio is still starting
        finish(s); changed = false; }
      if (changed) stSave();
    } finally { ticking = false; }
  }
  setTimeout(tick, 4000); setInterval(tick, TEST ? 1500 : 6000).unref(); // right after start too: FL Studio may have closed (or crashed) while Compass Music Player was shut

  async function launch(file, exe, o) {
    o = o && typeof o === 'object' ? o : {}; let r;
    if (TEST) { const st = testState(); st.launched = [...(st.launched || []), { file, exe: exe || '', exact: !!o.exact }]; testWrite(st); r = { ok: true }; }
    else if (o.exact) { if (typeof exe === 'string' && /\.exe$/i.test(exe) && h.exeOk(exe)) { try { require('child_process').spawn(exe, [file], { detached: true, stdio: 'ignore', cwd: path.dirname(exe) }).unref(); r = { ok: true }; } catch (err) { r = { ok: false, error: err.message }; } } else r = { ok: false, error: "That FL Studio version was not found. Use Add DAW in the Launcher, then try again." }; }
    else r = await h.flOpenFile(file, exe);
    if (!r || !r.ok || o.care === false) return r;
    let ck = ''; try { ck = checkpoint(file); } catch (e) { }
    const bak = (Array.isArray(o.bak) ? o.bak : []).filter(d => typeof d === 'string' && G.localPathOk(d)).slice(0, 4);
    ST.sessions = [...ST.sessions.filter(s => path.resolve(s.file).toLowerCase() !== path.resolve(file).toLowerCase()), { file, name: base(file), started: Date.now(), checkpoint: ck, bak, seen: false }].slice(-20); stSave();
    return { ...r, checkpoint: ck };
  }

  ipcMain.handle('tp-fl-care-ver', (e, file) => { if (!projOk(file)) return null; const v = verOf(file); return { ver: v, major: major(v), installs: installs().map(({ label, path: p, major: m }) => ({ label, path: p, major: m })) }; });
  ipcMain.handle('tp-fl-care-open', (e, file, exe, o) => { if (!projOk(file)) return { ok: false, error: 'That project file is gone' };
    if (o && o.exact && !installs().some(x => path.resolve(x.path).toLowerCase() === path.resolve(String(exe || '')).toLowerCase())) return { ok: false, error: 'That FL Studio version was not found. Use Add DAW in the Launcher, then try again.' };
    return launch(file, exe, o).catch(err => ({ ok: false, error: err.message })); });
  ipcMain.handle('tp-fl-care-isopen', (e, file) => projOk(file) ? isOpen(file) : false);
  ipcMain.handle('tp-fl-care-crashes', () => ST.crashes.filter(c => fs.existsSync(c.backup)).map(c => ({ ...c })));
  ipcMain.handle('tp-fl-care-tick', async () => { await tick(); return { sessions: ST.sessions.length, crashes: ST.crashes.length }; });
  ipcMain.handle('tp-fl-care-guide', () => { try { const d = bakHome(); fs.mkdirSync(d, { recursive: true }); return { ok: true, dir: d, flDefault: path.join(h.flUserDir(), 'Projects', 'Backup') }; } catch (err) { return { ok: false, error: err.message }; } });
  ipcMain.handle('tp-fl-care-crash', async (e, id, action) => {
    const c = ST.crashes.find(x => x.id === id); if (!c) return { ok: false, error: 'That notice is gone.' };
    const drop = () => { ST.crashes = ST.crashes.filter(x => x !== c); stSave(); };
    try {
      if (action === 'dismiss') { drop(); return { ok: true }; }
      if (!fs.existsSync(c.backup)) { drop(); return { ok: false, error: 'That backup is gone.' }; }
      if (action === 'recover') { // the backup opens as a new project next to yours; yours is untouched
        const dir = path.dirname(c.file); let to = path.join(dir, `${c.name} (recovered ${stamp().slice(0, 15)}).flp`); for (let i = 2; fs.existsSync(to); i++) to = path.join(dir, `${c.name} (recovered ${stamp().slice(0, 15)}) ${i}.flp`);
        fs.copyFileSync(c.backup, to, fs.constants.COPYFILE_EXCL); drop(); const r = await launch(to, '', { bak: c.bak }).catch(err => ({ ok: false, error: err.message }));
        return { ok: true, to, openError: r && !r.ok ? r.error : '' };
      }
      if (action === 'promote') { // the backup becomes the project; the project as it is now is kept as a checkpoint first
        if (!fs.existsSync(c.file)) return { ok: false, error: 'That project is gone.' };
        if (await isOpen(c.file)) return { ok: false, open: true, error: `${c.name} is open in FL Studio. Close it there first.` };
        const kept = checkpoint(c.file, 'before promote');
        if (/\.zip$/i.test(c.file)) { const ents = h.zipRead(c.file), x = ents.find(y => !y.dir && /\.flp$/i.test(y.name)); if (!x) return { ok: false, error: 'That zip has no FL Studio project in it.' };
          x.data = fs.readFileSync(c.backup); const tmp = c.file + '.part'; fs.writeFileSync(tmp, h.zipWrite(null, ents)); fs.renameSync(tmp, c.file); }
        else fs.copyFileSync(c.backup, c.file);
        drop(); return { ok: true, kept };
      }
      return { ok: false, error: 'Unknown choice' };
    } catch (err) { return { ok: false, error: err.message }; }
  });
  return { launch, isOpen };
}
module.exports = { register };
