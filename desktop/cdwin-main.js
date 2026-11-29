/* The CD Creator in its own window: the main-process side.
   The window loads the same page as the main window with ?cdwin=1 ("cd-only" mode). The main window stays the one owner of the
   library: only its page writes the saved state (localStorage) and talks to the cloud. The CD window keeps a copy, and every change
   either side makes goes to the other one as a small patch through here (cdwin:msg). Playback stays in the main window: the CD
   window's play controls send commands, there is no second audio engine.
   Every handler checks who is calling: the main window's own page (file:) or the CD window's own page (file: with cdwin=1). */
const { app, ipcMain, BrowserWindow, screen, session } = require('electron');
const path = require('path');
const fs = require('fs');

const TITLE = 'CD Creator – Compass Music Player';
const winFile = () => path.join(app.getPath('userData'), 'cd-window.json');
const alive = w => w && !w.isDestroyed();
let getWin = () => null, opts = {};
let pop = null, hand = null, closing = null, closeT = null, quitting = false, mainDone = null;

const toHost = m => { const w = getWin(); if (alive(w)) w.webContents.send('cdwin:msg', m); };
const toPop = m => { if (alive(pop)) pop.webContents.send('cdwin:msg', m); };
const isFile = f => !!f && /^file:/i.test(f.url || '');
const fromHost = e => { const w = getWin(); return alive(w) && e.sender === w.webContents && !!e.senderFrame && e.senderFrame === w.webContents.mainFrame && isFile(e.senderFrame); };
const fromPop = e => alive(pop) && e.sender === pop.webContents && !!e.senderFrame && e.senderFrame === pop.webContents.mainFrame && isFile(e.senderFrame) && /[?&]cdwin=1(&|$)/.test(e.senderFrame.url);
/* the few Compass calls the CD window may make itself: its version, mods, files that exist, and saving a video to Downloads */
const POP_TP = new Set(['tp-version', 'tp-mods-list', 'tp-paths-exist', 'tp-save-downloads']);
const mayCall = (e, ch) => POP_TP.has(ch) && fromPop(e);

/* ---------- size and place, remembered ---------- */
function loadBounds() {
  try {
    const b = JSON.parse(fs.readFileSync(winFile(), 'utf8')), out = {};
    for (const k of ['x', 'y', 'width', 'height']) if (Number.isFinite(b[k])) out[k] = Math.round(b[k]);
    if (out.width) out.width = Math.max(920, Math.min(out.width, 8000)); if (out.height) out.height = Math.max(600, Math.min(out.height, 5000));
    if (out.x != null && out.y != null) { // only where a screen still is
      const wa = screen.getDisplayMatching({ x: out.x, y: out.y, width: out.width || 1280, height: out.height || 820 }).workArea;
      if (out.x + 80 > wa.x + wa.width || out.x + (out.width || 1280) - 80 < wa.x || out.y < wa.y - 10 || out.y + 40 > wa.y + wa.height) { delete out.x; delete out.y; }
    } else { delete out.x; delete out.y; }
    return { ...out, maximized: !!b.maximized };
  } catch (e) { return {}; }
}
let boundsT = null;
function saveBounds(now) {
  clearTimeout(boundsT);
  const go = () => { if (!alive(pop)) return; try { const n = pop.getNormalBounds(); fs.mkdirSync(path.dirname(winFile()), { recursive: true }); fs.writeFileSync(winFile(), JSON.stringify({ ...n, maximized: pop.isMaximized() })); } catch (e) {} };
  if (now) go(); else boundsT = setTimeout(go, 400);
}

/* ---------- the window ---------- */
function openWindow(h) {
  if (alive(pop)) { if (pop.isMinimized()) pop.restore(); pop.show(); pop.focus(); return { open: true, existed: true }; } // one window, never a second
  hand = h && typeof h === 'object' ? h : {};
  const b = loadBounds(), dark = hand.dark !== false;
  pop = new BrowserWindow({
    width: b.width || 1280, height: b.height || 820, ...(b.x != null ? { x: b.x, y: b.y } : {}), minWidth: 920, minHeight: 600,
    title: TITLE, backgroundColor: dark ? '#06080c' : '#e9edf1', autoHideMenuBar: false, show: false, icon: opts.icon,
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: false, preload: opts.preload }
  }); pop.setMenuBarVisibility(false); /* like the main window: no menu bar, its keyboard shortcuts still work */
  closing = null;
  const wc = pop.webContents;
  wc.setWindowOpenHandler(() => ({ action: 'deny' }));
  wc.on('will-navigate', e => e.preventDefault()); // it stays on the CD Creator
  pop.on('page-title-updated', e => e.preventDefault()); // keeps its own title
  if (b.maximized) pop.maximize();
  pop.once('ready-to-show', () => { if (alive(pop)) { pop.show(); pop.focus(); } });
  for (const ev of ['move', 'resize', 'maximize', 'unmaximize']) pop.on(ev, () => saveBounds());
  const hidden = () => { if (alive(pop)) pop.webContents.send('tp-win-hidden', pop.isMinimized() || !pop.isVisible()); }; // the page freezes its drawing meanwhile
  for (const ev of ['minimize', 'restore', 'hide', 'show']) pop.on(ev, hidden);
  pop.on('close', e => { // the editor saves and goes back to the main window first (it may ask about unsaved changes)
    if (closing === 'done') return;
    e.preventDefault(); if (closing) return;
    saveBounds(true);
    closing = 'asked'; toPop({ t: 'close', quit: quitting });
    clearTimeout(closeT); closeT = setTimeout(() => { if (closing === 'asked') finish(); }, quitting ? 2500 : 4000); // a page that does not answer still closes
  });
  pop.on('closed', () => { clearTimeout(closeT); const was = closing; pop = null; closing = null; hand = null; toHost({ t: 'closed', clean: was === 'done' }); if (mainDone) { const f = mainDone; mainDone = null; f(); } else if (quitting) setImmediate(() => app.quit()); }); // a quit waited for it (Electron calls a quit off when a window holds its close)
  wc.on('render-process-gone', () => { closing = 'done'; if (alive(pop)) pop.destroy(); });
  pop.loadFile(opts.indexPath(), { query: { cdwin: '1' } });
  return { open: true };
}
function finish() { clearTimeout(closeT); closing = 'done'; if (alive(pop)) pop.destroy(); }
/* put it back (or close it, open: false): the page answers with its last changes, then the window goes */
function closeWindow(open = true) { if (!alive(pop)) return Promise.resolve(true); return new Promise(res => { const prev = mainDone; mainDone = () => { if (prev) prev(); res(true); }; toPop({ t: 'putback', open: !!open }); clearTimeout(closeT); closing = 'asked'; closeT = setTimeout(() => { if (closing === 'asked') finish(); }, 4000); }); }

function register(win, o = {}) {
  getWin = win; opts = o;
  const h = (ch, who, fn) => ipcMain.handle('cdwin:' + ch, (e, ...a) => { if (!who(e)) throw new Error('Not allowed'); return fn(...a); });
  const host = fromHost, child = fromPop;
  h('open', host, d => openWindow(d));
  h('state', host, () => ({ open: alive(pop) && closing !== 'done' }));
  h('show', host, () => { if (alive(pop)) { if (pop.isMinimized()) pop.restore(); pop.show(); pop.focus(); } return { open: alive(pop) }; });
  h('close', host, open => closeWindow(open !== false));
  h('hello', child, () => ({ hand: hand || {}, title: TITLE })); // what the main window handed over: undo history, selection
  h('focusMain', child, () => { const w = getWin(); if (alive(w)) { if (w.isMinimized()) w.restore(); w.show(); w.focus(); } return true; });
  h('stay', child, () => { clearTimeout(closeT); if (closing === 'asked') closing = 'prompt'; return true; }); // it is asking about unsaved changes
  h('cancel', child, () => { clearTimeout(closeT); if (closing && closing !== 'done') closing = null; return true; }); // Cancel: the window stays
  /* its last changes and undo history go to the main window, which saves them and answers with cdwin:saved */
  h('back', child, d => { clearTimeout(closeT); closing = 'back'; toHost({ t: 'back', open: !!(d && d.open), hand: d && d.hand, patch: d && d.patch }); closeT = setTimeout(finish, 2500); return true; });
  h('saved', host, () => { if (alive(pop) && closing === 'back') { const w = getWin(); finish(); if (alive(w) && !quitting) { w.show(); w.focus(); } } return true; });
  /* patches, play commands and the play state, passed on as they come (in order) */
  ipcMain.on('cdwin:msg', (e, m) => { if (!m || typeof m !== 'object') return; if (fromHost(e)) toPop(m); else if (fromPop(e)) toHost(m); });
  /* a file saved from the CD window: the page there waits to hear how it went */
  session.defaultSession.on('will-download', (e, item, wc) => { if (alive(pop) && wc === pop.webContents) item.once('done', (ev, st) => { if (alive(pop)) pop.webContents.send('tp-dl-done', st); }); });
  app.on('before-quit', () => { quitting = true; });
}
/* the main window is closing (quit): the CD window hands over its last changes first, then the main window closes */
function mainClosing(e) {
  if (!alive(pop)) return false;
  quitting = true; e.preventDefault();
  const w = getWin();
  closeWindow(false).then(() => { if (alive(w)) w.close(); });
  return true;
}

module.exports = { register, mayCall, closeWindow, mainClosing, _pop: () => pop };
