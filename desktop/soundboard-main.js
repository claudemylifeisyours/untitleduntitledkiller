/* Compass Soundboard plug-in: the main-process side.
   Ported from compass-soundboard v1.0.9 (src/main.js). Not ported on purpose: the single-instance lock,
   app.setPath('userData') and the updater; Compass Music Player's own versions stay in charge.
   Every handler is named "soundboard:*", checks who is calling and its arguments, and only reads:
   - the plug-in's data folder (<userData>/plugins/soundboard),
   - files and folders the user picked in a dialog during this session,
   - the FL Studio sample-pack folders it finds itself (Image-Line folders),
   - the standalone app's own data folder (%APPDATA%\Compass Soundboard, or its older names), to import it.
   Callers: Compass's own page (the main window, file://) and the board's own window (compass-plugin://soundboard/).
   The board's frame inside Compass never calls here directly; Compass's page passes on what host.js allows. */
const { app, ipcMain, dialog, globalShortcut, shell, BrowserWindow, screen } = require('electron');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');

const AUDIO_EXT = ['mp3', 'wav', 'ogg', 'oga', 'flac', 'm4a', 'aac', 'opus', 'webm', 'wma'];
const isAudio = n => typeof n === 'string' && AUDIO_EXT.includes(path.extname(n).slice(1).toLowerCase());
const dataDir = () => path.join(app.getPath('userData'), 'plugins', 'soundboard');
const soundsDir = () => path.join(dataDir(), 'sounds');
const libFile = () => path.join(dataDir(), 'library.json');
const winFile = () => path.join(dataDir(), 'window.json');
/* the standalone app's data folder: %APPDATA%\Compass Soundboard; before its rename it was "Dris Board" / "dris-board" */
const OLD_NAMES = ['Compass Soundboard', 'Dris Board', 'dris-board'];
const oldDirs = () => OLD_NAMES.map(n => path.join(app.getPath('appData'), n));
const str = (v, max = 4096) => { if (typeof v !== 'string' || !v || v.length > max || v.includes('\0')) throw new Error('Bad argument'); return v; };
const soundName = f => { const b = path.basename(str(f, 200)); if (b !== f || !isAudio(b)) throw new Error('Bad sound file name'); return b; };
const sha1 = b => crypto.createHash('sha1').update(b).digest('hex');

/* paths the user picked this session (dialogs), and found FL folders: the only places outside the data folder we read */
const picked = new Set();
const under = (p, root) => { const r = path.resolve(root) + path.sep; return (path.resolve(p) + path.sep).startsWith(r) || path.resolve(p) === path.resolve(root); };
const mayRead = p => [...picked].some(r => under(p, r)) || flRoots().some(r => under(p, r));

let state = { win: null, on: false };
let pop = null, popReady = false, lastTheme = null, popClosing = null, popDone = null, popGone = [];
const alive = w => w && !w.isDestroyed();
const send = (ch, ...a) => { const w = state.win; if (alive(w)) w.webContents.send(ch, ...a); };
const toPop = (ev, data) => { if (alive(pop)) pop.webContents.send('soundboard:ev', ev, data); };
/* the board runs in one place at a time: its own window when that is open, otherwise the frame in Compass's page */
const toBoard = (ev, data) => { if (alive(pop)) toPop(ev, data); else send('soundboard:' + ev, data); };

/* ---------- hotkeys: only the soundboard's own keys, never anyone else's ---------- */
/* OS-wide keys need a modifier, an F-key or the numpad: a bare letter or digit would swallow normal typing in every other app.
   Plain keys still work inside Compass Music Player: the page matches them itself (see host.js and the board's own keydown). */
const GLOBAL_OK = /^(?:(?:Ctrl|Alt|Shift|Super|CmdOrCtrl|Command)\+)+.+$|^F(?:[1-9]|1\d|2[0-4])$|^num/i;
const mine = new Map(); // accelerator -> id
const pressers = new Map(); // accelerator -> what its key does (tests press it with _press: an OS-wide key can't be typed in CI)
function releaseKeys() { for (const a of mine.keys()) { try { globalShortcut.unregister(a); } catch (e) {} } mine.clear(); pressers.clear(); }
function setKeys(list) {
  releaseKeys();
  const failed = [];
  if (!state.on || !Array.isArray(list)) return failed;
  for (const it of list.slice(0, 400)) {
    const id = it && typeof it.id === 'string' ? it.id.slice(0, 80) : null, accel = it && typeof it.accel === 'string' ? it.accel.slice(0, 60) : '';
    if (!id || !accel) continue;
    if (!GLOBAL_OK.test(accel)) { failed.push(id); continue; }
    if (mine.has(accel) || globalShortcut.isRegistered(accel)) { failed.push(id); continue; } // duplicated, or taken by Compass
    let ok = false;
    const press = () => toBoard('hotkey', id);
    try { ok = globalShortcut.register(accel, press); } catch (e) {}
    if (ok) { mine.set(accel, id); pressers.set(accel, press); } else failed.push(id); // false: another app has it
  }
  return failed;
}

/* ---------- library ---------- */
function ensure() { fs.mkdirSync(soundsDir(), { recursive: true }); }
function loadLib() { ensure(); try { return JSON.parse(fs.readFileSync(libFile(), 'utf8')); } catch (e) { return null; } } // no library: an empty board (the 61 MB starter sound is not bundled)
function saveLib(data) {
  if (!data || typeof data !== 'object') throw new Error('Bad library');
  const txt = JSON.stringify(data); if (txt.length > 20e6) throw new Error('Library too large');
  ensure(); const tmp = libFile() + '.tmp'; fs.writeFileSync(tmp, txt); fs.renameSync(tmp, libFile()); return true;
}
function importFiles(paths) {
  ensure(); const out = [];
  for (const p of paths) {
    try {
      if (!isAudio(p)) continue;
      const ext = path.extname(p).slice(1).toLowerCase(), id = crypto.randomUUID(), file = `${id}.${ext}`;
      fs.copyFileSync(p, path.join(soundsDir(), file));
      out.push({ id, file, name: path.basename(p, path.extname(p)).replace(/[_]+/g, ' ') });
    } catch (e) { console.error('soundboard import failed', e); }
  }
  return out;
}
function importBytes(list) { // files dropped onto the board: the page sends their bytes, so no path is needed
  ensure(); const out = [];
  for (const it of Array.isArray(list) ? list.slice(0, 200) : []) {
    try {
      const name = str(it.name, 260); if (!isAudio(name) || !(it.data instanceof Uint8Array) || it.data.byteLength > 300e6) continue;
      const ext = path.extname(name).slice(1).toLowerCase(), id = crypto.randomUUID(), file = `${id}.${ext}`;
      fs.writeFileSync(path.join(soundsDir(), file), it.data);
      out.push({ id, file, name: path.basename(name, path.extname(name)).replace(/[_]+/g, ' ') });
    } catch (e) {}
  }
  return out;
}

/* ---------- drum kits (FL Studio packs) ---------- */
const walk = (dir, depth, cb) => { let ents; try { ents = fs.readdirSync(dir, { withFileTypes: true }); } catch (e) { return; } cb(dir, ents); if (depth <= 0) return; for (const e of ents) if (e.isDirectory()) walk(path.join(dir, e.name), depth - 1, cb); };
let flCache = null;
function flRoots() {
  if (flCache) return flCache;
  const roots = [], bases = [process.env.ProgramFiles, process.env['ProgramFiles(x86)'], 'D:/Program Files', 'D:/', 'E:/'].filter(Boolean).map(b => path.join(b, 'Image-Line'));
  bases.push(path.join(app.getPath('documents'), 'Image-Line'));
  const subs = [path.join('Data', 'Patches', 'Packs'), path.join('Presets', 'Packs'), path.join('Data', 'FL Studio', 'Presets', 'Packs')];
  for (const b of bases) {
    if (!fs.existsSync(b)) continue;
    let kids = []; try { kids = fs.readdirSync(b, { withFileTypes: true }).filter(d => d.isDirectory()); } catch (e) {}
    for (const k of kids) for (const sub of subs) { const p = path.join(b, k.name, sub); if (fs.existsSync(p) && !roots.includes(p)) roots.push(p); }
    for (const sub of [path.join('FL Studio', 'Presets', 'Packs'), path.join('Data', 'FL Studio', 'Presets', 'Packs')]) { const p = path.join(b, sub); if (fs.existsSync(p) && !roots.includes(p)) roots.push(p); }
  }
  return (flCache = roots);
}
function folderSlots(dir) {
  let files = [];
  walk(dir, 0, (d, ents) => { files = ents.filter(e => e.isFile() && isAudio(e.name)).map(e => path.join(d, e.name)); });
  if (!files.length) walk(dir, 3, (d, ents) => { for (const e of ents) if (e.isFile() && isAudio(e.name)) files.push(path.join(d, e.name)); });
  files.sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  return Array.from({ length: 16 }, (_, i) => (files[i] ? { path: files[i], name: path.basename(files[i], path.extname(files[i])) } : null));
}
const CATS = [['kick', /kick|(^|[\/_\- ])bd([\/_\- \d]|$)/], ['snare', /snare|snr/], ['clap', /clap/], ['chat', /(closed|chh|c[ _\-.]?hat)/], ['ohat', /(open|ohh|o[ _\-.]?hat)/], ['rim', /rim|snap|stick/], ['tom', /tom/], ['perc', /perc|conga|bongo|clave|block/], ['shaker', /shaker|tamb|egg/], ['bell', /cowbell|bell/], ['crash', /crash|cymbal|ride/], ['sub', /808|sub|bass/], ['fx', /fx|riser|impact|sweep|hit/], ['hat', /hat/]];
const LAYOUT = ['kick', 'kick', 'snare', 'clap', 'chat', 'ohat', 'rim', 'tom', 'perc', 'shaker', 'bell', 'crash', 'sub', 'tom', 'perc', 'fx'];

/* ---------- the standalone app's library: found, merged in, never changed ----------
   The standalone app kept everything in <appData>/Compass Soundboard/library.json: pages ("presets") of sounds, each with its
   trim (start/end, seconds), volume, name, hotkey, color, fade, loop and favorite, plus its settings; the audio in sounds/.
   Importing merges that into the plug-in's library. Every imported sound remembers where it came from (imp: source, original id,
   a fingerprint of its edits), so running it again changes nothing unless the original was edited since, never adds a second copy,
   and does not bring back a sound you deleted from the board. A sound you had added by hand from the same audio file gets the
   original's edits instead of a twin. */
const EDIT_KEYS = ['name', 'hotkey', 'color', 'emoji', 'volume', 'start', 'end', 'loop', 'fade', 'fadeIn', 'fav', 'rate'];
const num = (v, lo, hi) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : undefined);
function cleanSound(s) {
  if (!s || typeof s !== 'object' || typeof s.file !== 'string' || !isAudio(s.file) || path.basename(s.file) !== s.file) return null;
  const o = { id: typeof s.id === 'string' && s.id ? s.id.slice(0, 80) : crypto.randomUUID(), file: s.file };
  o.name = typeof s.name === 'string' ? s.name.slice(0, 80) : path.basename(s.file, path.extname(s.file));
  o.hotkey = typeof s.hotkey === 'string' ? s.hotkey.slice(0, 60) : '';
  o.color = typeof s.color === 'string' && /^#[0-9a-f]{3,8}$/i.test(s.color) ? s.color : '#ff0000';
  o.emoji = typeof s.emoji === 'string' ? s.emoji.slice(0, 8) : '';
  o.volume = num(s.volume, 0, 400) ?? 100;
  o.start = num(s.start, 0, 86400) ?? 0;
  o.end = s.end == null ? null : (num(s.end, 0, 86400) ?? null);
  o.loop = !!s.loop; o.fav = !!s.fav;
  o.fade = num(s.fade, 0, 60000) ?? 0;
  if (s.fadeIn != null) o.fadeIn = num(s.fadeIn, 0, 60000) ?? 0;
  if (s.rate != null) o.rate = num(s.rate, 0.25, 4) ?? 1;
  if (o.start > 0 || o.end != null) o.trimmed = true; // you trimmed it in the original: the automatic start trim leaves it alone
  return o;
}
function readOldLib(dir) {
  const lib = JSON.parse(fs.readFileSync(path.join(dir, 'library.json'), 'utf8'));
  if (!lib || typeof lib !== 'object') throw new Error('Not a soundboard library');
  const presets = (Array.isArray(lib.presets) ? lib.presets : [{ id: 'main', name: 'Main', sounds: Array.isArray(lib.sounds) ? lib.sounds : [] }])
    .filter(p => p && Array.isArray(p.sounds)).slice(0, 200).map((p, i) => ({ id: typeof p.id === 'string' && p.id ? p.id.slice(0, 80) : 'page' + i, name: typeof p.name === 'string' && p.name.trim() ? p.name.trim().slice(0, 80) : 'Page ' + (i + 1), sounds: p.sounds.slice(0, 2000) }));
  return { presets, active: lib.active, settings: lib.settings && typeof lib.settings === 'object' && !Array.isArray(lib.settings) ? lib.settings : {} };
}
const okSource = dir => typeof dir === 'string' && (oldDirs().some(d => path.resolve(d) === path.resolve(dir)) || [...picked].some(p => path.resolve(p) === path.resolve(dir)));
function scanOld() {
  const cur = loadLib() || {}, done = (cur && cur.imports) || {}, out = [];
  const dirs = oldDirs(), primary = dirs.find(d => fs.existsSync(path.join(d, 'library.json')));
  for (const dir of [...new Set([...dirs, ...picked])]) {
    try {
      const lib = readOldLib(dir), d = path.resolve(dir), rec = done[d];
      out.push({ dir: d, name: path.basename(d), presets: lib.presets.length, sounds: lib.presets.reduce((n, p) => n + p.sounds.length, 0), primary: d === (primary && path.resolve(primary)), importedAt: rec && rec.at || 0 });
    } catch (e) {}
  }
  return out;
}
function importOld(dir) {
  if (!okSource(dir)) throw new Error('That folder was not picked');
  const src = path.resolve(dir), old = readOldLib(src);
  ensure();
  let cur = loadLib(); if (!cur || typeof cur !== 'object') cur = {};
  if (!Array.isArray(cur.presets)) cur.presets = Array.isArray(cur.sounds) && cur.sounds.length ? [{ id: crypto.randomUUID(), name: 'Main', sounds: cur.sounds }] : [];
  delete cur.sounds;
  cur.presets = cur.presets.filter(p => p && typeof p === 'object'); cur.presets.forEach(p => { if (!Array.isArray(p.sounds)) p.sounds = []; });
  cur.settings = cur.settings && typeof cur.settings === 'object' ? cur.settings : {};
  cur.imports = cur.imports && typeof cur.imports === 'object' ? cur.imports : {};
  const rec = cur.imports[src] = cur.imports[src] && typeof cur.imports[src] === 'object' ? cur.imports[src] : {};
  rec.seen = rec.seen && typeof rec.seen === 'object' ? rec.seen : {};
  const first = !rec.at, empty = cur.presets.every(p => !p.sounds.length);
  if (empty) cur.presets = []; // an empty board simply takes the original's pages, in its order
  const pairs = () => cur.presets.flatMap(p => p.sounds.map(s => [p, s]));
  const ids = new Set(pairs().map(([, s]) => s.id)), pids = new Set(cur.presets.map(p => p.id));
  let byHash = null; // our sound files by content, only worked out if needed
  const ourByHash = h => { if (!byHash) { byHash = new Map(); for (const f of fs.readdirSync(soundsDir())) if (isAudio(f)) { try { byHash.set(sha1(fs.readFileSync(path.join(soundsDir(), f))), f); } catch (e) {} } } return byHash.get(h); };
  const report = { source: src, name: path.basename(src), first, pages: [], added: [], updated: [], same: 0, kept: 0, missing: [], files: 0, settings: [] };
  const pmap = {}, claimed = new Set(); // a board sound takes the edits of one original sound per run, never two
  for (const op of old.presets) {
    let p = cur.presets.find(x => x.imp && x.imp.src === src && x.imp.id === op.id) || cur.presets.find(x => x.id === op.id);
    if (!p) { // copied in by the first version of this import under another name ("… (imported)"): the preset holding most of its sounds
      const want = new Set(op.sounds.map(x => x && x.id)); let n = 0;
      for (const q of cur.presets) { const k = q.sounds.filter(x => want.has(x.imp && x.imp.src === src ? x.imp.id : x.id)).length; if (k > n) { n = k; p = q; } }
    }
    const isNew = !p;
    if (!p) { p = { id: pids.has(op.id) ? crypto.randomUUID() : op.id, name: op.name, sounds: [] }; pids.add(p.id); cur.presets.push(p); }
    p.imp = { src, id: op.id }; pmap[op.id] = p.id;
    const pr = { name: p.name, isNew, added: 0, updated: 0, same: 0 };
    for (const raw of op.sounds) {
      const os = cleanSound(raw); if (!os) continue;
      const was = {}; for (const k of EDIT_KEYS) if (os[k] !== undefined) was[k] = os[k]; // the original's edits as imported: next time only what changed there comes over
      const sig = sha1(JSON.stringify(EDIT_KEYS.map(k => os[k] === undefined ? null : os[k])) + '|' + os.file);
      const oldFile = path.join(src, 'sounds', os.file);
      let h = null; const oldHash = () => h || (h = sha1(fs.readFileSync(oldFile)));
      const find = test => { let m = null; for (const [q, s] of pairs()) if (!claimed.has(s) && test(s)) { if (q === p) return s; m = m || s; } return m; };
      let m = find(s => s.imp && s.imp.src === src && s.imp.id === os.id) // imported before
        || find(s => !s.imp && s.id === os.id); // copied by the first version of this import, which kept the ids
      if (!m && fs.existsSync(oldFile)) { const f = ourByHash(oldHash()); if (f) m = find(s => !s.imp && s.file === f); } // you added the same audio by hand
      if (!m && rec.seen[os.id]) { report.kept++; continue; } // imported before and deleted from the board since: it stays deleted
      let file = m && fs.existsSync(path.join(soundsDir(), m.file)) ? m.file : null;
      if (!file) {
        if (!fs.existsSync(oldFile)) { report.missing.push(os.name); continue; }
        file = ourByHash(oldHash());
        if (!file) { file = fs.existsSync(path.join(soundsDir(), os.file)) ? crypto.randomUUID() + path.extname(os.file).toLowerCase() : os.file; fs.copyFileSync(oldFile, path.join(soundsDir(), file)); byHash.set(oldHash(), file); report.files++; }
      }
      if (!m) {
        const id = ids.has(os.id) ? crypto.randomUUID() : os.id; ids.add(id);
        p.sounds.push({ ...os, id, file, imp: { src, id: os.id, sig, was } });
        report.added.push({ name: os.name, page: p.name, hotkey: os.hotkey, start: os.start, end: os.end, volume: os.volume, color: os.color }); pr.added++;
      } else if (m.imp && m.imp.sig === sig) { report.same++; pr.same++; }
      else {
        // imported before: only what was edited in the original since then (your edits on the board stay); first match: all of it
        const prev = m.imp && m.imp.was && typeof m.imp.was === 'object' ? m.imp.was : null;
        const changed = EDIT_KEYS.filter(k => os[k] !== undefined && (prev ? JSON.stringify(prev[k]) !== JSON.stringify(os[k]) : true) && JSON.stringify(m[k]) !== JSON.stringify(os[k]));
        for (const k of changed) m[k] = os[k];
        if (os.trimmed) m.trimmed = true;
        if (changed.includes('start') || changed.includes('end')) delete m.auto; // a new start from the original: its silence is cut again
        m.file = file; m.imp = { src, id: os.id, sig, was };
        if (changed.length) { report.updated.push({ name: m.name, page: p.name, fields: changed }); pr.updated++; } else { report.same++; pr.same++; }
      }
      if (m) claimed.add(m);
      rec.seen[os.id] = sig;
    }
    report.pages.push(pr);
  }
  if (first) { // the original's settings come along the first time; after that the board's own settings stay yours
    for (const [k, v] of Object.entries(old.settings)) {
      if (!/^[a-zA-Z]{1,30}$/.test(k) || JSON.stringify(v === undefined ? null : v).length > 20000) continue;
      if (JSON.stringify(cur.settings[k]) !== JSON.stringify(v)) { cur.settings[k] = v; report.settings.push(k); }
    }
  }
  if (empty || !cur.presets.some(p => p.id === cur.active)) cur.active = pmap[old.active] || (cur.presets[0] && cur.presets[0].id);
  if (!cur.presets.length) { cur.presets = [{ id: crypto.randomUUID(), name: 'Main', sounds: [] }]; cur.active = cur.presets[0].id; }
  rec.at = Date.now(); rec.name = path.basename(src);
  saveLib(cur);
  return report;
}

/* ---------- the board in its own window ---------- */
let popOpts = {};
function loadBounds() {
  try {
    const b = JSON.parse(fs.readFileSync(winFile(), 'utf8')), out = {};
    for (const k of ['x', 'y', 'width', 'height']) if (Number.isFinite(b[k])) out[k] = Math.round(b[k]);
    if (out.width) out.width = Math.max(720, Math.min(out.width, 6000)); if (out.height) out.height = Math.max(480, Math.min(out.height, 4000));
    if (out.x != null && out.y != null) { // only where a screen still is
      const wa = screen.getDisplayMatching({ x: out.x, y: out.y, width: out.width || 900, height: out.height || 600 }).workArea;
      if (out.x + 80 > wa.x + wa.width || out.x + (out.width || 900) - 80 < wa.x || out.y < wa.y - 10 || out.y + 40 > wa.y + wa.height) { delete out.x; delete out.y; }
    } else { delete out.x; delete out.y; }
    return { ...out, maximized: !!b.maximized };
  } catch (e) { return {}; }
}
let boundsT = null;
function saveBounds() {
  clearTimeout(boundsT);
  boundsT = setTimeout(() => { if (!alive(pop)) return; try { ensure(); const n = pop.getNormalBounds(); fs.writeFileSync(winFile(), JSON.stringify({ ...n, maximized: pop.isMaximized() })); } catch (e) {} }, 400);
}
const popVisible = () => alive(pop) && pop.isVisible() && !pop.isMinimized();
function openWindow() {
  if (!state.on) throw new Error('The soundboard plug-in is off');
  if (alive(pop)) { if (pop.isMinimized()) pop.restore(); pop.show(); pop.focus(); return { open: true, existed: true }; } // one window, never a second
  releaseKeys(); // the board in the page has handed over; the window registers its own keys
  const b = loadBounds(), dark = !(lastTheme && lastTheme.tone === 'light');
  pop = new BrowserWindow({
    width: b.width || 1100, height: b.height || 760, ...(b.x != null ? { x: b.x, y: b.y } : {}), minWidth: 720, minHeight: 480,
    title: 'Compass Soundboard', backgroundColor: dark ? '#06080c' : '#e9edf1', autoHideMenuBar: false, show: false, icon: popOpts.icon,
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: false, preload: popOpts.preload,
      backgroundThrottling: false, autoplayPolicy: 'no-user-gesture-required' } // sounds and keys stay snappy behind a game
  }); pop.setMenuBarVisibility(false); /* no File/Edit/View menu bar, not even with Alt; its keyboard shortcuts still work */
  popReady = false;
  const wc = pop.webContents;
  wc.setWindowOpenHandler(() => ({ action: 'deny' })); // the one outside link (VB-Cable) goes through soundboard:openExternal
  wc.on('will-navigate', e => e.preventDefault()); // it stays on the board
  wc.on('will-redirect', e => e.preventDefault());
  wc.on('did-finish-load', () => { popReady = true; if (lastTheme) toPop('theme', lastTheme); toPop('visible', popVisible()); });
  if (b.maximized) pop.maximize();
  pop.once('ready-to-show', () => { if (alive(pop)) pop.show(); });
  for (const ev of ['move', 'resize', 'maximize', 'unmaximize']) pop.on(ev, saveBounds);
  for (const ev of ['show', 'hide', 'minimize', 'restore', 'focus']) pop.on(ev, () => toPop('visible', popVisible()));
  pop.on('close', e => { // the board saves and lets go of its keys and mic first
    if (popClosing === 'done') return;
    e.preventDefault(); if (popClosing) return;
    saveBounds();
    popClosing = new Promise(res => { const t = setTimeout(res, 1500); popDone = () => { clearTimeout(t); popDone = null; res(); }; toPop('unmount'); })
      .then(() => { popClosing = 'done'; if (alive(pop)) pop.destroy(); });
  });
  pop.on('closed', () => { pop = null; popReady = false; popClosing = null; popDone = null; releaseKeys(); send('soundboard:window', { open: false }); popGone.splice(0).forEach(f => f()); });
  pop.loadURL('compass-plugin://soundboard/index.html?window=1');
  return { open: true };
}
function closeWindow() { if (!alive(pop)) return Promise.resolve(true); return new Promise(res => { popGone.push(() => res(true)); pop.close(); }); } // resolves once it saved and closed

/* ---------- who may call ---------- */
const fromHost = e => { const w = state.win; return alive(w) && e.sender === w.webContents && !!e.senderFrame && e.senderFrame === w.webContents.mainFrame && /^file:/i.test(e.senderFrame.url); };
const fromPop = e => alive(pop) && e.sender === pop.webContents && !!e.senderFrame && e.senderFrame === pop.webContents.mainFrame && e.senderFrame.url.startsWith('compass-plugin://soundboard/');
/* what the board itself may ask for: the same list Compass's page (host.js) passes on for the frame */
const BOARD_OK = /^(lib:(load|save)|sounds:(pick|pickOne|importBytes|read|copy|delete|openFolder)|hotkeys:(set|pause)|kit:(scan|folder|pickFolder|pickFile|auto|read)|preset:(export|import)|import:(scan|run|pick)|binds:set|openExternal|popUnmounted)$/;

function register(getWin, opts = {}) {
  popOpts = opts;
  Object.defineProperty(state, 'win', { get: getWin });
  const h = (ch, fn) => ipcMain.handle('soundboard:' + ch, async (e, ...a) => {
    const host = fromHost(e);
    if (!host && !(fromPop(e) && BOARD_OK.test(ch))) throw new Error('Not allowed');
    if (!state.on && ch !== 'enable') throw new Error('The soundboard plug-in is off');
    return fn(...a);
  });
  h('enable', async on => { if (!on) { await closeWindow(); state.on = false; releaseKeys(); } else { state.on = true; ensure(); } return { dir: dataDir() }; });
  h('lib:load', () => loadLib());
  h('lib:save', d => saveLib(d));
  h('sounds:pick', async () => { const r = await dialog.showOpenDialog(alive(pop) ? pop : state.win, { title: 'Add sounds to the soundboard', properties: ['openFile', 'multiSelections'], filters: [{ name: 'Audio', extensions: AUDIO_EXT }] }); return r.canceled ? [] : importFiles(r.filePaths); });
  h('sounds:pickOne', async () => { const r = await dialog.showOpenDialog(alive(pop) ? pop : state.win, { title: 'Pick the new audio for this button', properties: ['openFile'], filters: [{ name: 'Audio', extensions: AUDIO_EXT }] }); return r.canceled ? null : importFiles(r.filePaths)[0] || null; });
  h('sounds:importBytes', list => importBytes(list));
  h('sounds:read', f => { const b = fs.readFileSync(path.join(soundsDir(), soundName(f))); return new Uint8Array(b.buffer, b.byteOffset, b.byteLength); });
  h('sounds:copy', f => { const src = path.join(soundsDir(), soundName(f)), id = crypto.randomUUID(), nf = id + path.extname(src).toLowerCase(); fs.copyFileSync(src, path.join(soundsDir(), nf)); return { id, file: nf }; });
  h('sounds:delete', f => { try { fs.unlinkSync(path.join(soundsDir(), soundName(f))); } catch (e) {} return true; });
  h('sounds:openFolder', () => { ensure(); return shell.openPath(soundsDir()); });
  h('hotkeys:set', list => setKeys(list));
  h('hotkeys:pause', () => { releaseKeys(); return true; });
  /* the board's keys, so Compass's page can play them from any page ("Keys work everywhere") while the board is in its own window */
  h('binds:set', b => { const list = (b && Array.isArray(b.list) ? b.list : []).slice(0, 400).filter(x => x && typeof x.id === 'string' && typeof x.accel === 'string').map(x => ({ id: x.id.slice(0, 80), accel: x.accel.slice(0, 60) })); send('soundboard:binds', { list, everywhere: !!(b && b.everywhere) }); return true; });
  h('fire', id => { if (typeof id !== 'string' || id.length > 80) throw new Error('Bad argument'); if (alive(pop)) toPop('hotkey', id); return true; }); // Compass's page matched one of the board's keys
  h('import:scan', () => scanOld());
  h('import:run', dir => importOld(str(dir)));
  h('import:pick', async () => {
    const r = await dialog.showOpenDialog(alive(pop) ? pop : state.win, { title: 'Find the Compass Soundboard data folder (the one with library.json)', properties: ['openDirectory'], defaultPath: oldDirs()[0] });
    if (r.canceled) return null; const d = r.filePaths[0];
    if (!fs.existsSync(path.join(d, 'library.json'))) return { error: 'That folder has no library.json. Pick the folder that holds library.json and the sounds folder.' };
    picked.add(path.resolve(d)); return scanOld().find(x => x.dir === path.resolve(d)) || { error: 'That library.json could not be read.' };
  });
  h('window:open', () => openWindow());
  h('window:close', () => closeWindow());
  h('window:state', () => ({ open: alive(pop) }));
  h('theme', t => { if (t && typeof t === 'object' && JSON.stringify(t).length < 60000) { lastTheme = t; if (popReady) toPop('theme', t); } return true; });
  h('popUnmounted', () => { if (popDone) popDone(); return true; });
  h('kit:scan', () => {
    const roots = flRoots(), folders = [];
    for (const root of roots) walk(root, 5, (dir, ents) => { const n = ents.filter(e => e.isFile() && isAudio(e.name)).length; if (n && folders.length < 800) folders.push({ name: path.relative(root, dir) || path.basename(root), path: dir, count: n }); });
    folders.sort((a, b) => a.name.localeCompare(b.name)); return { roots, folders };
  });
  h('kit:folder', dir => { str(dir); if (!mayRead(dir)) throw new Error('That folder was not picked'); return { name: path.basename(dir), slots: folderSlots(dir) }; });
  h('kit:pickFolder', async () => { const r = await dialog.showOpenDialog(alive(pop) ? pop : state.win, { title: 'Choose a folder of drum samples (e.g. an FL Studio pack)', properties: ['openDirectory'], defaultPath: flRoots()[0] }); if (r.canceled) return null; picked.add(r.filePaths[0]); return { name: path.basename(r.filePaths[0]), slots: folderSlots(r.filePaths[0]) }; });
  h('kit:pickFile', async () => { const r = await dialog.showOpenDialog(alive(pop) ? pop : state.win, { title: 'Choose a sample for this pad', properties: ['openFile'], filters: [{ name: 'Audio', extensions: AUDIO_EXT }], defaultPath: flRoots()[0] }); if (r.canceled) return null; const p = r.filePaths[0]; picked.add(p); return { path: p, name: path.basename(p, path.extname(p)) }; });
  h('kit:auto', () => {
    const roots = flRoots(); if (!roots.length) return null;
    const buckets = {}; let total = 0;
    for (const root of roots) { const start = fs.existsSync(path.join(root, 'Drums')) ? path.join(root, 'Drums') : root; walk(start, 6, (dir, ents) => { for (const e of ents) { if (!e.isFile() || !isAudio(e.name) || total > 6000) continue; const full = path.join(dir, e.name), cat = CATS.find(([, re]) => re.test(full.toLowerCase())); if (cat) { (buckets[cat[0]] = buckets[cat[0]] || []).push(full); total++; } } }); }
    if (!total) return null;
    const used = new Set(), slots = LAYOUT.map(cat => { const pool = (buckets[cat] || []).concat(cat === 'chat' || cat === 'ohat' ? buckets.hat || [] : []).filter(f => !used.has(f)); if (!pool.length) return null; const f = pool[Math.floor(Math.random() * pool.length)]; used.add(f); return { path: f, name: path.basename(f, path.extname(f)) }; });
    return { name: 'FL Studio · random kit', slots };
  });
  h('kit:read', p => { str(p); if (!isAudio(p)) throw new Error('Not an audio file'); if (!mayRead(p)) throw new Error('That file was not picked'); const b = fs.readFileSync(p); return new Uint8Array(b.buffer, b.byteOffset, b.byteLength); });
  h('preset:export', async preset => {
    if (!preset || typeof preset.name !== 'string' || !Array.isArray(preset.sounds)) throw new Error('Bad preset');
    // straight to Downloads, no Save window (owner, Dec 12)
    const r = { filePath: (() => { const dir = app.getPath('downloads'), base = path.join(dir, preset.name.replace(/[\\/:*?"<>|]/g, '').slice(0, 80) || 'preset'); let f = base + '.compasspreset'; for (let i = 2; fs.existsSync(f); i++) f = `${base} (${i}).compasspreset`; return f; })() };
    const files = {}; for (const s of preset.sounds) { if (s && typeof s.file === 'string' && !files[s.file]) { try { files[s.file] = fs.readFileSync(path.join(soundsDir(), soundName(s.file))).toString('base64'); } catch (e) {} } }
    fs.writeFileSync(r.filePath, JSON.stringify({ format: 'compass-preset', version: 1, name: preset.name, sounds: preset.sounds, files })); // same format as the standalone app shell.showItemInFolder(r.filePath);
    return true;
  });
  h('preset:import', async () => {
    const r = await dialog.showOpenDialog(alive(pop) ? pop : state.win, { title: 'Import preset', properties: ['openFile'], filters: [{ name: 'Compass preset', extensions: ['compasspreset', 'json'] }] });
    if (r.canceled) return null;
    try {
      const data = JSON.parse(fs.readFileSync(r.filePaths[0], 'utf8')); if (data.format !== 'compass-preset') throw new Error('not a preset');
      ensure(); const map = {};
      for (const [old, b64] of Object.entries(data.files || {})) { if (!isAudio(old) || typeof b64 !== 'string') continue; const nf = crypto.randomUUID() + path.extname(old).toLowerCase(); fs.writeFileSync(path.join(soundsDir(), nf), Buffer.from(b64, 'base64')); map[old] = nf; }
      const sounds = (data.sounds || []).filter(s => s && map[s.file]).map(s => ({ ...s, id: crypto.randomUUID(), file: map[s.file] }));
      return { id: crypto.randomUUID(), name: String(data.name || 'Imported').slice(0, 80), sounds };
    } catch (e) { return { error: 'That file is not a Compass preset.' }; }
  });
  h('openExternal', url => { if (url === 'https://vb-audio.com/Cable/') shell.openExternal(url); return true; }); // the one link the plug-in opens
  app.on('will-quit', releaseKeys);
}
/* microphone: only the soundboard's own page (its frame in Compass, or its window), only while the plug-in is on */
const micAllowed = (details, url) => state.on && /^compass-plugin:\/\/soundboard\/|\/plugins\/soundboard\/index\.html/.test(String((details && details.requestingUrl) || url || ''));

module.exports = { register, micAllowed, releaseKeys, closeWindow, _setKeys: setKeys, _state: state, _importOld: importOld, _press: a => { const f = pressers.get(a); if (f) f(); return !!f; }, _keys: () => [...mine.keys()], _pop: () => pop };
