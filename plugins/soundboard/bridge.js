'use strict';
/* Compass Soundboard inside Compass Music Player. The board runs in one of two places, with the same code and the same library:
   - a frame on Compass's Soundboard page: it talks to Compass only through messages, and Compass (host.js) passes on
     the file, library, key and dialog requests it allows;
   - its own window (right-click Soundboard in the sidebar › Open in its own window): there `window.sbWin` (preload.js)
     gives it the same soundboard calls, and nothing else of Compass.
   This file gives app.js and hardware.js the same `dris` / `drisKit` objects the standalone app had. */
(() => {
  const W = window.sbWin || null; // only in the board's own window
  window.sbWindow = !!W;
  document.documentElement.classList.add(W ? 'in-window' : 'in-frame');
  let seq = 0;
  const wait = new Map(), on = {};
  const emit = (ev, data) => (on[ev] || []).forEach((f) => { try { f(data); } catch (err) { console.error(err); } });
  if (W) W.on((ev, data) => emit(ev, data));
  else window.addEventListener('message', (e) => {
    if (e.source !== window.parent) return;
    const m = e.data || {};
    if (m.ns !== 'sb') return;
    if (m.re != null) { const w = wait.get(m.re); if (w) { wait.delete(m.re); if (m.err) w[1](new Error(m.err)); else w[0](m.val); } return; }
    emit(m.ev, m.data);
  });
  const toHost = (msg) => window.parent.postMessage({ ns: 'sb', ...msg }, '*');
  const call = W
    ? (fn, ...args) => fn === 'ipc' ? W.call(...args) : fn === 'ui:confirm' ? window.confirmLocal(...args) : fn === 'ui:ask' ? window.askNameLocal(...args) : Promise.reject(new Error('Unknown request'))
    : (fn, ...args) => new Promise((res, rej) => { const id = ++seq; wait.set(id, [res, rej]); toHost({ id, fn, args }); });
  const listen = (ev, f) => { (on[ev] = on[ev] || []).push(f); };
  window.sbHost = {
    call, on: listen,
    confirm: (title, text, yes) => call('ui:confirm', title, text, yes),
    ask: (title, value) => call('ui:ask', title, value),
    status: (msg) => { if (!W) toHost({ note: 'status', msg }); },
    unmounted: () => { if (W) W.call('popUnmounted').catch(() => {}); else toHost({ note: 'unmounted' }); },
  };
  const ipc = (ch) => (...a) => call('ipc', ch, ...a);
  window.dris = {
    loadLibrary: ipc('lib:load'), saveLibrary: ipc('lib:save'),
    pickSounds: ipc('sounds:pick'), pickOne: ipc('sounds:pickOne'),
    importFiles: async (files) => { // dropped files: send their bytes, no paths needed
      const list = [];
      for (const f of files) { try { list.push({ name: f.name, data: new Uint8Array(await f.arrayBuffer()) }); } catch (e) {} }
      return list.length ? call('ipc', 'sounds:importBytes', list) : [];
    },
    readSound: ipc('sounds:read'), copySound: ipc('sounds:copy'), deleteSound: ipc('sounds:delete'), openSoundsFolder: ipc('sounds:openFolder'),
    exportPreset: ipc('preset:export'), importPreset: ipc('preset:import'),
    setHotkeys: ipc('hotkeys:set'), pauseHotkeys: ipc('hotkeys:pause'),
    setBinds: ipc('binds:set'), // the board's keys, so Compass can play them from its other pages ("Global Keybinds")
    importScan: ipc('import:scan'), importRun: ipc('import:run'), importPick: ipc('import:pick'), // the standalone app's library
    onHotkey: (cb) => listen('hotkey', cb),
    openCable: ipc('openExternal'),
  };
  window.drisKit = { scan: ipc('kit:scan'), folder: ipc('kit:folder'), pickFolder: ipc('kit:pickFolder'), pickFile: ipc('kit:pickFile'), auto: ipc('kit:auto'), read: ipc('kit:read') };

  /* Compass's look: its style (Crystal, Movie, Chrome, Visualizer, Night Shift, Aluminum, Glass Red, Space Cadet or Classic), light or dark, its color tokens and buttons, sent on start and
     whenever any of it changes. Only known tokens, only plain color/gradient values. */
  const TOKENS = /^--(bg|panel2?|panel3|line2?|ink[23]?|onink|accent|field|hover|sel|shadow|scrim|edge|g[12]|hi|lo|isl(-edge|-hi|-lo)?|[bs]-(bg|ink|edge|hi|drop|ledge)|cg[12])$/;
  const safe = (v) => typeof v === 'string' && v.length < 600 && !/url\(|expression|[<>{};\\]/i.test(v);
  listen('theme', (t) => {
    if (!t || typeof t !== 'object') return;
    const r = document.documentElement;
    r.dataset.theme = t.dark === false || t.tone === 'light' ? 'light' : 'dark';
    r.dataset.tone = r.dataset.theme;
    r.dataset.skin = ['crystal', 'movie', 'chrome', 'visualizer', 'nightshift', 'aluminum', 'glassred', 'cadet', 'aero', 'classic'].includes(t.skin) ? t.skin : 'movie';
    r.toggleAttribute('data-btn3d', t.btn3d !== false);
    const vars = { ...(t.vars && typeof t.vars === 'object' ? t.vars : {}) };
    // Classic has no glass or chrome tokens: its plain panels and lines stand in for them
    const fill = { '--line2': '--line', '--isl': '--panel', '--isl-edge': '--line', '--field': '--panel2', '--hover': '--panel2', '--sel': '--panel3' };
    for (const [k, from] of Object.entries(fill)) if (!vars[k] && vars[from]) vars[k] = vars[from];
    for (const k of ['--isl-hi', '--isl-lo']) if (!vars[k]) vars[k] = 'transparent';
    for (const p of [...r.style]) if (p.startsWith('--')) r.style.removeProperty(p);
    if (!vars['--accent'] && safe(t.accent) && t.accent) vars['--accent'] = t.accent;
    if (!vars['--accent']) vars['--accent'] = r.dataset.tone === 'light' ? '#1f6fd6' : '#78bcff'; // Classic has no accent: Compass's blue, dark enough on light
    for (const [k, v] of Object.entries(vars)) if (TOKENS.test(k) && safe(v)) r.style.setProperty(k, v);
    if (W) { // its own window has no Compass page behind it: it takes Compass's background
      document.body.style.backgroundImage = safe(t.bodyBg) ? t.bodyBg : '';
      document.body.style.backgroundColor = safe(t.bodyColor) ? t.bodyColor : '';
    }
    try { window.dispatchEvent(new Event('sb-theme')); } catch (e) {}
  });
  listen('icons', (map) => { window.SB_ICONS = map || {}; document.querySelectorAll('[data-ico]').forEach((el) => { const s = window.SB_ICONS[el.dataset.ico]; if (s) el.insertAdjacentHTML('afterbegin', s); }); });
  /* Compass tells the plug-in whether it is on screen: the Soundboard page in Compass, or its own window shown and not minimized.
     By default the board's keys work only then; Dial Board and Drum Pad keys always only then. */
  window.sbVisible = true;
  /* Compass is minimized or hidden: nothing is drawn (meters, progress bars, the trimmer, animations) until it is back; sounds and keys carry on */
  window.sbPaused = false;
  listen('gfx', (p) => { window.sbPaused = !!p; document.documentElement.classList.toggle('sb-paused', !!p); if (!p) { try { window.dispatchEvent(new Event('sb-resume')); } catch (e) {} } });
  listen('visible', (v) => { window.sbVisible = !!v; try { if (v && window.hardware && (state.tab === 'dial' || state.tab === 'drum')) window.hardware.show(state.tab); } catch (e) {} }); // back on screen: the Dial Board starts drawing again
})();
