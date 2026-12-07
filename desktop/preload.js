// Gives the page a small, safe bridge to the desktop app: version, update check and the FL Studio link.
const { contextBridge, ipcRenderer, webFrame } = require('electron');
/* a page window (?pagewin=<view>, pagewin-main.js) has no direct line to the app: its tp- calls go through pagewin:rpc, which runs only the channels the main process lists */
const PWV = /[?&]pagewin=([a-z]+)(&|$)/.exec(location.search);
const inv = PWV ? (ch, ...a) => ipcRenderer.invoke('pagewin:rpc', ch, a) : (ch, ...a) => ipcRenderer.invoke(ch, ...a);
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
  checkForUpdates: exp => inv('tp-check-updates', !!exp),
  updateInfo: exp => inv('tp-update-info', !!exp),
  expBuild: on => inv('tp-exp-build', !!on),
  storage: dirs => inv('tp-storage', dirs),
  sounds: { dir: () => inv('tp-sounds-dir'), open: () => inv('tp-sounds-open') },
  pdir: { def: () => inv('tp-pdir-default'), pick: cur => inv('tp-pdir-pick', cur), write: (dir, files) => inv('tp-pdir-write', dir, files), open: dir => inv('tp-pdir-open', dir) },
  proj: { pick: daw => inv('tp-proj-pick', daw), open: (f, exe) => inv('tp-proj-open', f, exe), reveal: f => inv('tp-proj-reveal', f) },
  flProj: { create: o => inv('tp-fl-proj-create', o), info: (f, dirs) => inv('tp-fl-proj-info', f, dirs || []), rename: (f, name, dirs) => inv('tp-fl-proj-rename', f, name, dirs || []),
    renameSafe: (f, name, dirs) => inv('tp-fl-proj-rename-safe', f, name, dirs || []), pack: t => inv('tp-fl-proj-pack', t), dropOld: t => inv('tp-fl-proj-dropold', t), keepOld: t => inv('tp-fl-proj-keepold', t) },
  flCare: { ver: f => inv('tp-fl-care-ver', f), open: (f, exe, o) => inv('tp-fl-care-open', f, exe, o || {}), isOpen: f => inv('tp-fl-care-isopen', f), crashes: () => inv('tp-fl-care-crashes'),
    crash: (id, a) => inv('tp-fl-care-crash', id, a), guide: () => inv('tp-fl-care-guide'), tick: () => inv('tp-fl-care-tick'), onCrash: fn => ipcRenderer.on('tp-fl-crash', (e, c) => fn(c)) },
  apm: { enabled: on => inv('apm:enabled', on === true), list: id => inv('apm:list', id), get: (id, n) => inv('apm:get', id, n), setMeta: (id, n, m) => inv('apm:setMeta', id, n, m), restore: (id, n, dest) => inv('apm:restore', id, n, dest), exportZip: (id, n, dest) => inv('apm:exportZip', id, n, dest), usage: () => inv('apm:usage'), idOf: f => inv('apm:idOf', f), openFolder: d => inv('apm:openFolder', d), snapshotNow: f => inv('apm:snapshotNow', f),
    config: c => inv('apm:config', c), rescan: () => inv('apm:rescan'), planFree: () => inv('apm:planFree'), freeUp: items => inv('apm:freeUp', items), deleteVersion: (id, n) => inv('apm:deleteVersion', id, n),
    onStatus: fn => { const f = (e, st) => fn(st); ipcRenderer.on('apm:status', f); return () => ipcRenderer.removeListener('apm:status', f); } },
  flTpl: { list: dirs => inv('tp-fl-templates', dirs || []), newFrom: (tpl, exe) => inv('tp-fl-newfrom', tpl, exe) },
  flp: { recent: (dirs, opened, n) => inv('tp-fl-recent', dirs, opened, n), all: (dirs, kind, bdir) => inv('tp-fl-all', dirs, kind, bdir), reveal: file => inv('tp-fl-reveal', file), open: (file, exe) => inv('tp-fl-open', file, exe), pick: what => inv('tp-fl-pick', what) },
  daw: { scan: () => inv('tp-daw-scan'), icon: f => inv('tp-daw-icon', f), open: f => inv('tp-daw-open', f), locate: n => inv('tp-daw-locate', n) },
  stems: { info: () => inv('tp-stems-info'), run: chunk => inv('tp-stems-run', chunk), release: () => inv('tp-stems-release') }, // Split stems… (stems-main.js)
  // Match to an Untitled link: a window on untitled.stream in the person's own Untitled session; the page gets back only the project it read
  untitled: { open: url => inv('tp-ut-open', String(url || '')), use: () => inv('tp-ut-use'), close: () => inv('tp-ut-close'), show: () => inv('tp-ut-show'), details: () => inv('tp-ut-details'),
    onState: fn => { const f = (e, st) => fn(st); ipcRenderer.on('tp-ut-state', f); return () => ipcRenderer.removeListener('tp-ut-state', f); } },
  saveToDownloads: (name, data) => inv('tp-save-downloads', name, data),
  conv: { link: url => inv('tp-conv-link', url), save: (name, data, dir, pick) => inv('tp-conv-save', name, data, dir, pick), reveal: f => inv('tp-conv-reveal', f) },
  recover: () => inv('tp-recover'),
  cloud: { json: (m, p, b) => inv('tp-cloud-json', m, p, b), put: (k, d, t) => inv('tp-cloud-put', k, d, t), get: k => inv('tp-cloud-get', k), big: (k, d, t) => inv('tp-cloud-big', k, d, t), onProgress: f => ipcRenderer.on('tp-cloud-progress', (e, k, done, total) => f(k, done, total)) },
  tokens: { list: () => inv('tp-tok-list'), claim: r => inv('tp-tok-claim', r), redeem: c => inv('tp-tok-redeem', c), file: (r, n) => inv('tp-tok-file', r, n) },
  pathsExist: list => inv('tp-paths-exist', list),
  mods: { list: () => inv('tp-mods-list'), folder: () => inv('tp-mods-folder'), get: key => inv('tp-mods-get', key) },
  account: { status: () => inv('tp-acct-status'), username: (n, old) => inv('tp-acct-username', n, old), library: (m, c, v) => inv('tp-acct-library', m, c, v), signIn: () => inv('tp-acct-signin'), signOut: () => inv('tp-acct-signout'), profile: () => inv('tp-acct-profile'), save: p => inv('tp-acct-save', p) },
  // unread messages on the taskbar or dock icon: the count, and (Windows) a small red overlay picture the page draws
  badge: (n, icon) => inv('tp-badge', n, icon),
  openCameraSettings: () => inv('tp-camera-settings'),
  onLiveReady: fn => ipcRenderer.on('tp-live-ready', (e, v) => fn(v)),
  zoom: { get: () => webFrame.getZoomFactor(), set: f => webFrame.setZoomFactor(f) },
  onDownloadDone: fn => ipcRenderer.on('tp-dl-done', (e, state) => fn(state)),
  liveReload: () => inv('tp-live-reload'),
  // Settings › Graphics: the graphics card for the next start ('fast' or 'saving'), and restarting to apply it
  gpu: { get: () => inv('tp-gpu'), set: v => inv('tp-gpu', v === 'saving' ? 'saving' : 'fast') },
  relaunch: () => inv('tp-relaunch'),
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
  // sidebar pages in their own windows (pagewin-main.js): view is the page in a page window, else ''; msg carries patches and play commands (to: a view, or '*')
  pagewin: { view: PWV ? PWV[1] : '', call: (ch, ...a) => /^[a-zA-Z]+$/.test(ch) ? ipcRenderer.invoke('pagewin:' + ch, ...a) : Promise.reject(new Error('Bad call')), send: (m, to) => ipcRenderer.send('pagewin:msg', m, to), on: fn => { const f = (e, m) => fn(m); ipcRenderer.on('pagewin:msg', f); return () => ipcRenderer.removeListener('pagewin:msg', f); } },
  // FL Studio link: install the FL script, keep sent WAVs on disk, and drag them into FL
  fl: {
    install: () => inv('tp-fl-install'),
    status: () => inv('tp-fl-status'),
    save: (name, data) => inv('tp-fl-save', name, data),
    drag: file => ipcRenderer.send('tp-drag', file),
    reveal: file => inv('tp-reveal', file)
  }
});
