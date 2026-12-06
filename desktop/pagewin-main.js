/* Sidebar pages in their own windows: the main-process side. One window per page (Library, CD Player, Launcher, Messages, Music Store, Settings).
   A window loads the same page as the main window with ?pagewin=<view> and shows only that page (plus panels docked into it). The main
   window stays the one owner of the library: only its page writes the saved state (localStorage) and talks to the cloud. A page window
   keeps a copy and every change either side makes goes to the other one as a small patch through here (pagewin:msg). Playback stays in
   the main window: a page window's play controls send commands, there is no second audio engine.
   Which windows are open, where they are and how big, and the panels docked into them are remembered (pagewin.json): they open again at the
   next start. Every handler checks who is calling: the main window's own page (file:), or a page window's own page (file: with its own
   ?pagewin=<view>). A page window never gets Compass's bridge: its few direct calls are read-only (tp-version); everything else goes through
   pagewin:rpc, which runs only the channels on RELAY, as the main window. */
const { app, ipcMain, BrowserWindow, screen, session } = require('electron');
const path = require('path');
const fs = require('fs');

const VIEWS = ['library', 'cdplayer', 'launcher', 'social', 'store', 'settings']; /* the sidebar pages that can have a window (not the player, not the Soundboard: it has its own) */
const stateFile = () => path.join(app.getPath('userData'), 'pagewin.json');
const alive = w => w && !w.isDestroyed();
let getWin = () => null, opts = {}, quitting = false, mainDone = null;
const kids = new Map(); /* view -> { win, hand, closing, closeT, boundsT } */

const isFile = f => !!f && /^file:/i.test(f.url || '');
const fromHost = e => { const w = getWin(); return alive(w) && e.sender === w.webContents && !!e.senderFrame && e.senderFrame === w.webContents.mainFrame && isFile(e.senderFrame); };
/* the page window an event came from (its view), or null */
const kidOf = e => { for (const [v, k] of kids) if (alive(k.win) && e.sender === k.win.webContents && !!e.senderFrame && e.senderFrame === k.win.webContents.mainFrame && isFile(e.senderFrame) && new RegExp('[?&]pagewin=' + v + '(&|$)').test(e.senderFrame.url)) return v; return null; };
/* the one direct call a page window may make (its version, read once at start); the rest goes through pagewin:rpc */
const mayCall = (e, ch) => ch === 'tp-version' && !!kidOf(e);
/* what a page window may ask for, as the main window: its pages' reading and saving of account, cloud, files, FL Studio and Launcher data.
   Never: updates, restarting, graphics, the Untitled window, recovery, sign-in or sign-out, or the camera settings. */
const RELAY = /^tp-(cloud-(json|put|get|big)|acct-(status|username|library|profile|save)|tok-(list|claim|redeem|file)|paths-exist|save-downloads|storage|mods-(list|folder|get)|sounds-(dir|open)|stems-(info|run|release)|fl-(status|proj-create|proj-info|proj-rename|proj-rename-safe|proj-pack|proj-dropold|proj-keepold|care-(ver|open|isopen|crashes|crash|guide|tick)|templates|newfrom|recent|all|reveal|open|pick|save)|daw-(scan|icon|open|locate)|proj-(pick|open|reveal)|pdir-(default|pick|write|open)|conv-(link|save|reveal)|reveal)$/;

/* ---------- what is remembered ---------- */
function readState() { try { const s = JSON.parse(fs.readFileSync(stateFile(), 'utf8')); return { open: Array.isArray(s.open) ? s.open.filter(v => VIEWS.includes(v)) : [], bounds: s.bounds && typeof s.bounds === 'object' ? s.bounds : {}, layout: s.layout && typeof s.layout === 'object' ? s.layout : {} }; } catch (e) { return { open: [], bounds: {}, layout: {} }; } }
let st = null;
function state() { return st || (st = readState()); }
let stT = null;
function writeState(now) { clearTimeout(stT); const go = () => { try { fs.mkdirSync(path.dirname(stateFile()), { recursive: true }); fs.writeFileSync(stateFile(), JSON.stringify(state())); } catch (e) {} }; if (now) go(); else stT = setTimeout(go, 400); }
function cleanBounds(b) {
  const out = {}; if (!b || typeof b !== 'object') return {};
  for (const k of ['x', 'y', 'width', 'height']) if (Number.isFinite(b[k])) out[k] = Math.round(b[k]);
  if (out.width) out.width = Math.max(560, Math.min(out.width, 8000)); if (out.height) out.height = Math.max(420, Math.min(out.height, 5000));
  if (out.x != null && out.y != null) { // only where a screen still is
    try { const wa = screen.getDisplayMatching({ x: out.x, y: out.y, width: out.width || 1100, height: out.height || 760 }).workArea;
      if (out.x + 80 > wa.x + wa.width || out.x + (out.width || 1100) - 80 < wa.x || out.y < wa.y - 10 || out.y + 40 > wa.y + wa.height) { delete out.x; delete out.y; } } catch (e) { delete out.x; delete out.y; }
  } else { delete out.x; delete out.y; }
  return { ...out, maximized: !!b.maximized };
}
const setOpen = (v, on) => { if (quitting) return; const s = state(), has = s.open.includes(v); if (on && !has) s.open.push(v); else if (!on && has) s.open = s.open.filter(x => x !== v); writeState(); };

/* ---------- messages ---------- */
const toHost = m => { const w = getWin(); if (alive(w)) w.webContents.send('pagewin:msg', m); };
const toKid = (v, m) => { const k = kids.get(v); if (k && alive(k.win)) k.win.webContents.send('pagewin:msg', m); };

/* ---------- a window ---------- */
function saveBounds(v, now) {
  const k = kids.get(v); if (!k) return; clearTimeout(k.boundsT);
  const go = () => { if (!alive(k.win)) return; try { state().bounds[v] = { ...k.win.getNormalBounds(), maximized: k.win.isMaximized() }; writeState(); } catch (e) {} };
  if (now) go(); else k.boundsT = setTimeout(go, 400);
}
function openWindow(v, h) {
  if (!VIEWS.includes(v)) throw new Error('Bad page');
  const old = kids.get(v);
  if (old && alive(old.win)) { const w = old.win; if (w.isMinimized()) w.restore(); w.show(); w.focus(); return { open: true, existed: true }; } // one window per page, never a second
  const hand = h && typeof h === 'object' ? h : {}, b = cleanBounds(state().bounds[v]), dark = hand.dark !== false;
  const title = (typeof hand.name === 'string' && hand.name.trim() ? hand.name.trim().slice(0, 40) : v) + ' – Compass Music Player';
  const win = new BrowserWindow({
    width: b.width || 1100, height: b.height || 760, ...(b.x != null ? { x: b.x, y: b.y } : {}), minWidth: 560, minHeight: 420,
    title, backgroundColor: dark ? '#06080c' : '#e9edf1', autoHideMenuBar: false, show: false, icon: opts.icon,
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: false, preload: opts.preload }
  }); win.setMenuBarVisibility(false);
  const k = { win, hand: { dark, name: hand.name }, closing: null, closeT: null, boundsT: null, title }; kids.set(v, k);
  const wc = win.webContents;
  wc.setWindowOpenHandler(() => ({ action: 'deny' }));
  wc.on('will-navigate', e => e.preventDefault()); // it stays on its page
  win.on('page-title-updated', e => e.preventDefault()); // keeps its own title
  if (b.maximized) win.maximize();
  win.once('ready-to-show', () => { if (alive(win)) { win.show(); win.focus(); } });
  for (const ev of ['move', 'resize', 'maximize', 'unmaximize']) win.on(ev, () => saveBounds(v));
  const hidden = () => { if (alive(win)) win.webContents.send('tp-win-hidden', win.isMinimized() || !win.isVisible()); };
  for (const ev of ['minimize', 'restore', 'hide', 'show']) win.on(ev, hidden);
  win.on('close', e => { // the page hands over its last changes and goes back to the main window first (it may ask about unsaved changes)
    if (k.closing === 'done') return;
    e.preventDefault(); if (k.closing) return;
    saveBounds(v, true);
    k.closing = 'asked'; toKid(v, { t: 'close', quit: quitting });
    clearTimeout(k.closeT); k.closeT = setTimeout(() => { if (k.closing === 'asked') finish(v); }, quitting ? 2500 : 4000); // a page that does not answer still closes
  });
  win.on('closed', () => {
    clearTimeout(k.closeT); clearTimeout(k.boundsT); const was = k.closing; if (kids.get(v) === k) kids.delete(v);
    setOpen(v, false);
    toHost({ t: 'closed', v, clean: was === 'done' });
    if (!kids.size && mainDone) { const f = mainDone; mainDone = null; f(); } else if (!kids.size && quitting) setImmediate(() => app.quit());
  });
  wc.on('render-process-gone', () => { k.closing = 'done'; if (alive(win)) win.destroy(); });
  setOpen(v, true);
  win.loadFile(opts.indexPath(), { query: { pagewin: v } });
  return { open: true };
}
function finish(v) { const k = kids.get(v); if (!k) return; clearTimeout(k.closeT); k.closing = 'done'; if (alive(k.win)) k.win.destroy(); }
/* put it back: the page answers with its last changes, then the window goes */
function closeWindow(v, remember) {
  const k = kids.get(v); if (!k || !alive(k.win)) return Promise.resolve(true);
  return new Promise(res => { const was = k.win; was.once('closed', () => res(true)); toKid(v, { t: 'putback' }); clearTimeout(k.closeT); k.closing = 'asked'; k.closeT = setTimeout(() => { if (k.closing === 'asked') finish(v); }, 4000); });
}

function register(win, o = {}) {
  getWin = win; opts = o;
  const h = (ch, who, fn) => ipcMain.handle('pagewin:' + ch, (e, ...a) => { const w = who(e); if (!w) throw new Error('Not allowed'); return fn(w, ...a); });
  const host = e => fromHost(e) ? true : null, child = e => kidOf(e);
  const vw = v => (typeof v === 'string' && VIEWS.includes(v) ? v : null);
  h('open', host, (_, v, d) => { if (!vw(v)) throw new Error('Bad page'); return openWindow(v, d); });
  h('state', host, () => ({ open: [...kids].filter(([, k]) => alive(k.win) && k.closing !== 'done').map(([v]) => v), remembered: state().open.filter(v => !kids.has(v)) }));
  h('show', host, (_, v) => { const k = kids.get(vw(v)); if (k && alive(k.win)) { if (k.win.isMinimized()) k.win.restore(); k.win.show(); k.win.focus(); } return { open: !!(k && alive(k.win)) }; });
  h('close', host, (_, v) => closeWindow(vw(v)));
  h('forget', host, (_, v) => { setOpen(vw(v), false); return true; });
  h('hello', child, v => { const k = kids.get(v), lay = state().layout[v]; return { hand: k ? k.hand : {}, layout: lay && typeof lay === 'object' ? lay : {}, title: k ? k.title : '', view: v }; });
  h('focusMain', child, () => { const w = getWin(); if (alive(w)) { if (w.isMinimized()) w.restore(); w.show(); w.focus(); } return true; });
  h('stay', child, v => { const k = kids.get(v); if (k) { clearTimeout(k.closeT); if (k.closing === 'asked') k.closing = 'prompt'; } return true; }); // it is asking about unsaved changes
  h('cancel', child, v => { const k = kids.get(v); if (k) { clearTimeout(k.closeT); if (k.closing && k.closing !== 'done') k.closing = null; } return true; }); // Cancel: the window stays
  h('layout', child, (v, lay) => { if (lay && typeof lay === 'object' && !Array.isArray(lay)) { const clean = {}; for (const [p, P] of Object.entries(lay)) if (/^[a-z:]{3,24}$/.test(p) && P && typeof P === 'object') clean[p] = JSON.parse(JSON.stringify(P)); state().layout[v] = clean; writeState(); } return true; });
  /* its last changes go to the main window, which saves them and answers with pagewin:saved */
  h('back', child, (v, d) => { const k = kids.get(v); if (!k) return true; clearTimeout(k.closeT); k.closing = 'back'; toHost({ t: 'back', v, patch: d && d.patch }); k.closeT = setTimeout(() => finish(v), 2500); return true; });
  h('saved', host, (_, v) => { const k = kids.get(vw(v)); if (k && alive(k.win) && k.closing === 'back') { const w = getWin(); finish(v); if (alive(w) && !quitting) { w.show(); w.focus(); } } return true; });
  /* a page window asks the main window's own handlers for something on its behalf; only the channels on RELAY */
  h('rpc', child, (v, ch, args) => { if (typeof ch !== 'string' || !RELAY.test(ch)) throw new Error('Not allowed'); const w = getWin(); if (!alive(w) || typeof opts.call !== 'function') throw new Error('Not allowed'); return opts.call(ch, Array.isArray(args) ? args : []); });
  /* patches, play commands and the play state, passed on as they come (in order). From the main window: to a page window (to = its view, or '*' for all); from one: to the main window */
  ipcMain.on('pagewin:msg', (e, m, to) => {
    if (!m || typeof m !== 'object') return;
    if (fromHost(e)) { if (to === '*') for (const v of kids.keys()) toKid(v, m); else if (typeof to === 'string' && kids.has(to)) toKid(to, m); return; }
    const v = kidOf(e); if (v) toHost({ ...m, v });
  });
  /* a file saved from a page window: the page there waits to hear how it went */
  session.defaultSession.on('will-download', (e, item, wc) => { for (const k of kids.values()) if (alive(k.win) && wc === k.win.webContents) item.once('done', (ev, s) => { if (alive(k.win)) k.win.webContents.send('tp-dl-done', s); }); });
  app.on('before-quit', () => { quitting = true; });
}
/* the main window is closing (quit): the page windows hand over their last changes first, then the main window closes. They stay on the list: they open again at the next start. */
function mainClosing(e) {
  if (![...kids.values()].some(k => alive(k.win))) return false;
  quitting = true; e.preventDefault();
  const w = getWin();
  Promise.all([...kids.keys()].map(v => closeWindow(v))).then(() => { if (alive(w)) w.close(); });
  return true;
}

module.exports = { register, mayCall, mainClosing, VIEWS, RELAY, _kids: () => kids };
