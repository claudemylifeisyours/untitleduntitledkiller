// Gives the page a small, safe bridge to the desktop app: version, update check and the FL Studio link.
const { contextBridge, ipcRenderer, webFrame } = require('electron');
/* The Compass Soundboard in its own window (compass-plugin://soundboard/): it gets only the soundboard's calls, never Compass's bridge.
   The main process checks again that each call comes from that window and is one the board may make. */
if (location.protocol === 'compass-plugin:') {
  const OK = /^(lib:(load|save)|sounds:(pick|pickOne|importBytes|read|copy|delete|openFolder)|hotkeys:(set|pause)|kit:(scan|folder|pickFolder|pickFile|auto|read)|preset:(export|import)|import:(scan|run|pick)|binds:set|openExternal|popUnmounted)$/;
  if (location.hostname === 'soundboard') contextBridge.exposeInMainWorld('sbWin', {
    call: (ch, ...a) => typeof ch === 'string' && OK.test(ch) ? ipcRenderer.invoke('soundboard:' + ch, ...a) : Promise.reject(new Error('Not allowed: ' + ch)),
    on: fn => { ipcRenderer.on('soundboard:ev', (e, ev, data) => fn(String(ev), data)); }
  });
} else contextBridge.exposeInMainWorld('tpDesktop', {
  version: ipcRenderer.sendSync('tp-version') || '',
  checkForUpdates: exp => ipcRenderer.invoke('tp-check-updates', !!exp),
  updateInfo: exp => ipcRenderer.invoke('tp-update-info', !!exp),
  expBuild: on => ipcRenderer.invoke('tp-exp-build', !!on),
  storage: dirs => ipcRenderer.invoke('tp-storage', dirs),
  sounds: { dir: () => ipcRenderer.invoke('tp-sounds-dir'), open: () => ipcRenderer.invoke('tp-sounds-open') },
  pdir: { def: () => ipcRenderer.invoke('tp-pdir-default'), pick: cur => ipcRenderer.invoke('tp-pdir-pick', cur), write: (dir, files) => ipcRenderer.invoke('tp-pdir-write', dir, files), open: dir => ipcRenderer.invoke('tp-pdir-open', dir) },
  proj: { pick: daw => ipcRenderer.invoke('tp-proj-pick', daw), open: (f, exe) => ipcRenderer.invoke('tp-proj-open', f, exe), reveal: f => ipcRenderer.invoke('tp-proj-reveal', f) },
  flProj: { create: o => ipcRenderer.invoke('tp-fl-proj-create', o), info: (f, dirs) => ipcRenderer.invoke('tp-fl-proj-info', f, dirs || []), rename: (f, name, dirs) => ipcRenderer.invoke('tp-fl-proj-rename', f, name, dirs || []),
    renameSafe: (f, name, dirs) => ipcRenderer.invoke('tp-fl-proj-rename-safe', f, name, dirs || []), pack: t => ipcRenderer.invoke('tp-fl-proj-pack', t), dropOld: t => ipcRenderer.invoke('tp-fl-proj-dropold', t), keepOld: t => ipcRenderer.invoke('tp-fl-proj-keepold', t) },
  flCare: { ver: f => ipcRenderer.invoke('tp-fl-care-ver', f), open: (f, exe, o) => ipcRenderer.invoke('tp-fl-care-open', f, exe, o || {}), isOpen: f => ipcRenderer.invoke('tp-fl-care-isopen', f), crashes: () => ipcRenderer.invoke('tp-fl-care-crashes'),
    crash: (id, a) => ipcRenderer.invoke('tp-fl-care-crash', id, a), guide: () => ipcRenderer.invoke('tp-fl-care-guide'), tick: () => ipcRenderer.invoke('tp-fl-care-tick'), onCrash: fn => ipcRenderer.on('tp-fl-crash', (e, c) => fn(c)) },
  flTpl: { list: dirs => ipcRenderer.invoke('tp-fl-templates', dirs || []), newFrom: (tpl, exe) => ipcRenderer.invoke('tp-fl-newfrom', tpl, exe) },
  flp: { recent: (dirs, opened, n) => ipcRenderer.invoke('tp-fl-recent', dirs, opened, n), all: (dirs, kind, bdir) => ipcRenderer.invoke('tp-fl-all', dirs, kind, bdir), reveal: file => ipcRenderer.invoke('tp-fl-reveal', file), open: (file, exe) => ipcRenderer.invoke('tp-fl-open', file, exe), pick: what => ipcRenderer.invoke('tp-fl-pick', what) },
  daw: { scan: () => ipcRenderer.invoke('tp-daw-scan'), icon: f => ipcRenderer.invoke('tp-daw-icon', f), open: f => ipcRenderer.invoke('tp-daw-open', f), locate: n => ipcRenderer.invoke('tp-daw-locate', n) },
  // Match to an Untitled link: a window on untitled.stream in the person's own Untitled session; the page gets back only the project it read
  untitled: { open: url => ipcRenderer.invoke('tp-ut-open', String(url || '')), use: () => ipcRenderer.invoke('tp-ut-use'), close: () => ipcRenderer.invoke('tp-ut-close'), show: () => ipcRenderer.invoke('tp-ut-show'), details: () => ipcRenderer.invoke('tp-ut-details'),
    onState: fn => { const f = (e, st) => fn(st); ipcRenderer.on('tp-ut-state', f); return () => ipcRenderer.removeListener('tp-ut-state', f); } },
  saveToDownloads: (name, data) => ipcRenderer.invoke('tp-save-downloads', name, data),
  conv: { link: url => ipcRenderer.invoke('tp-conv-link', url), save: (name, data, dir, pick) => ipcRenderer.invoke('tp-conv-save', name, data, dir, pick), reveal: f => ipcRenderer.invoke('tp-conv-reveal', f) },
  recover: () => ipcRenderer.invoke('tp-recover'),
  cloud: { json: (m, p, b) => ipcRenderer.invoke('tp-cloud-json', m, p, b), put: (k, d, t) => ipcRenderer.invoke('tp-cloud-put', k, d, t), get: k => ipcRenderer.invoke('tp-cloud-get', k), big: (k, d, t) => ipcRenderer.invoke('tp-cloud-big', k, d, t), onProgress: f => ipcRenderer.on('tp-cloud-progress', (e, k, done, total) => f(k, done, total)) },
  tokens: { list: () => ipcRenderer.invoke('tp-tok-list'), claim: r => ipcRenderer.invoke('tp-tok-claim', r), redeem: c => ipcRenderer.invoke('tp-tok-redeem', c), file: (r, n) => ipcRenderer.invoke('tp-tok-file', r, n) },
  pathsExist: list => ipcRenderer.invoke('tp-paths-exist', list),
  mods: { list: () => ipcRenderer.invoke('tp-mods-list'), folder: () => ipcRenderer.invoke('tp-mods-folder'), get: key => ipcRenderer.invoke('tp-mods-get', key) },
  account: { status: () => ipcRenderer.invoke('tp-acct-status'), username: (n, old) => ipcRenderer.invoke('tp-acct-username', n, old), library: (m, c, v) => ipcRenderer.invoke('tp-acct-library', m, c, v), signIn: () => ipcRenderer.invoke('tp-acct-signin'), signOut: () => ipcRenderer.invoke('tp-acct-signout'), profile: () => ipcRenderer.invoke('tp-acct-profile'), save: p => ipcRenderer.invoke('tp-acct-save', p) },
  // unread messages on the taskbar or dock icon: the count, and (Windows) a small red overlay picture the page draws
  badge: (n, icon) => ipcRenderer.invoke('tp-badge', n, icon),
  openCameraSettings: () => ipcRenderer.invoke('tp-camera-settings'),
  onLiveReady: fn => ipcRenderer.on('tp-live-ready', (e, v) => fn(v)),
  zoom: { get: () => webFrame.getZoomFactor(), set: f => webFrame.setZoomFactor(f) },
  onDownloadDone: fn => ipcRenderer.on('tp-dl-done', (e, state) => fn(state)),
  liveReload: () => ipcRenderer.invoke('tp-live-reload'),
  // Settings › Graphics: the graphics card for the next start ('fast' or 'saving'), and restarting to apply it
  gpu: { get: () => ipcRenderer.invoke('tp-gpu'), set: v => ipcRenderer.invoke('tp-gpu', v === 'saving' ? 'saving' : 'fast') },
  relaunch: () => ipcRenderer.invoke('tp-relaunch'),
  // the window was minimized or hidden (true), or is back (false): the page freezes its drawing meanwhile
  onHidden: fn => ipcRenderer.on('tp-win-hidden', (e, h) => fn(!!h)),
  // Compass Soundboard plug-in: every call goes to a "soundboard:" handler in the main process
  soundboard: {
    scheme: true, // the plug-in is served from compass-plugin://
    call: (ch, ...a) => /^[a-zA-Z]+(:[a-zA-Z]+)?$/.test(ch) ? ipcRenderer.invoke('soundboard:' + ch, ...a) : Promise.reject(new Error('Bad call')),
    onHotkey: fn => { const f = (e, id) => fn(id); ipcRenderer.on('soundboard:hotkey', f); return () => ipcRenderer.removeListener('soundboard:hotkey', f); },
    on: (ev, fn) => { if (!/^(window|binds)$/.test(ev)) return () => {}; const f = (e, d) => fn(d); ipcRenderer.on('soundboard:' + ev, f); return () => ipcRenderer.removeListener('soundboard:' + ev, f); } // its own window closed; its keys while it is in that window
  },
  onChangelog: fn => ipcRenderer.on('tp-changelog', (e, data) => fn(data)),
  // the CD Creator in its own window (cdwin-main.js): child is true in that window; msg carries patches and play commands between the two
  cdwin: { child: /[?&]cdwin=1(&|$)/.test(location.search), call: (ch, ...a) => /^[a-zA-Z]+$/.test(ch) ? ipcRenderer.invoke('cdwin:' + ch, ...a) : Promise.reject(new Error('Bad call')), send: m => ipcRenderer.send('cdwin:msg', m), on: fn => { const f = (e, m) => fn(m); ipcRenderer.on('cdwin:msg', f); return () => ipcRenderer.removeListener('cdwin:msg', f); } },
  // FL Studio link: install the FL script, keep sent WAVs on disk, and drag them into FL
  fl: {
    install: () => ipcRenderer.invoke('tp-fl-install'),
    status: () => ipcRenderer.invoke('tp-fl-status'),
    save: (name, data) => ipcRenderer.invoke('tp-fl-save', name, data),
    drag: file => ipcRenderer.send('tp-drag', file),
    reveal: file => ipcRenderer.invoke('tp-reveal', file)
  }
});
