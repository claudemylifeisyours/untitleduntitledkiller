'use strict';
/* Compass Music Player plug-in host. Loaded only when a plug-in is turned on (Settings › Plug-ins).
   Each plug-in runs in its own frame, so its styles, globals and key listeners can't reach Compass's page,
   and removing the frame takes everything it created with it. */
(() => {
  const plugins = window.CompassPlugins = window.CompassPlugins || {};

  plugins.soundboard = (() => {
    let frame = null, host = null, env = null, offHotkey = null, onMsg = null, done = null;
    const post = (m) => { if (frame && frame.contentWindow) frame.contentWindow.postMessage({ ns: 'sb', ...m }, '*'); };
    const IPC_OK = /^(lib:(load|save)|sounds:(pick|pickOne|importBytes|read|copy|delete|openFolder)|hotkeys:(set|pause)|kit:(scan|folder|pickFolder|pickFile|auto|read)|preset:(export|import)|import:(scan|run|pick)|openExternal)$/;

    /* ---------- the board's keys on Compass's own page ----------
       The board tells Compass its keys. Compass plays them when a key goes down on its page (not inside the board's frame,
       which handles its own): on the Soundboard page, or on any page with "Keys work everywhere", never while you type. */
    let binds = { map: new Map(), everywhere: false };
    const setBinds = (b) => { const map = new Map(); for (const x of (b && Array.isArray(b.list) ? b.list : [])) if (x && typeof x.accel === 'string' && typeof x.id === 'string' && !map.has(x.accel)) map.set(x.accel, x.id); binds = { map, everywhere: !!(b && b.everywhere) }; };
    const CODES = { Space: 'Space', Enter: 'Return', Tab: 'Tab', ArrowUp: 'Up', ArrowDown: 'Down', ArrowLeft: 'Left', ArrowRight: 'Right', Minus: '-', Equal: '=', BracketLeft: '[', BracketRight: ']', Semicolon: ';', Quote: "'", Comma: ',', Period: '.', Slash: '/', Backslash: '\\', Backquote: '`', NumpadAdd: 'numadd', NumpadSubtract: 'numsub', NumpadMultiply: 'nummult', NumpadDivide: 'numdiv', NumpadDecimal: 'numdec', Home: 'Home', End: 'End', PageUp: 'PageUp', PageDown: 'PageDown', Insert: 'Insert' };
    const accel = (e) => { // same names as the board (app.js accelFromEvent) and Electron
      const c = e.code; let k = /^Key[A-Z]$/.test(c) ? c.slice(3) : /^Digit\d$/.test(c) ? c.slice(5) : /^F\d{1,2}$/.test(c) ? c : /^Numpad\d$/.test(c) ? 'num' + c.slice(6) : CODES[c] || null;
      if (!k) return null; const m = []; if (e.ctrlKey) m.push('Ctrl'); if (e.altKey) m.push('Alt'); if (e.shiftKey) m.push('Shift'); if (e.metaKey) m.push('Super'); return [...m, k].join('+');
    };
    const typing = (el) => !!el && (el.isContentEditable || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || (el.tagName === 'INPUT' && !/^(checkbox|radio|range|button|submit|color)$/i.test(el.type)));
    window.addEventListener('keydown', (e) => {
      if (!env || e.repeat || e.defaultPrevented || !binds.map.size) return;
      if (!binds.everywhere && !env.visible()) return;
      if (document.querySelector('[data-own-keys]')) return; // a full-screen overlay (cover viewer) is using the keys
      if (typing(document.activeElement) || document.activeElement === frame) return;
      const a = accel(e), id = a && binds.map.get(a); if (!id) return;
      e.preventDefault(); e.stopPropagation(); // the board's key wins over Compass's own shortcut for it
      if (frame) post({ ev: 'hotkey', data: id }); else if (env.popped()) env.ipc('fire', id).catch(() => {});
    }, true);

    async function handle(m) {
      const reply = (val, err) => post({ re: m.id, val, err });
      try {
        if (m.fn === 'ipc') {
          const [ch, ...a] = m.args || [];
          if (ch === 'binds:set') { setBinds(a[0]); return reply(true); } // kept here: the frame's keys, for this page
          if (!IPC_OK.test(ch)) throw new Error('Not allowed: ' + ch);
          const v = await host.ipc(ch, ...a);
          if (ch === 'preset:import' && v && v.error) { host.status(v.error); return reply(null); }
          return reply(v);
        }
        if (m.fn === 'ui:confirm') return reply(await host.confirm(...(m.args || [])));
        if (m.fn === 'ui:ask') return reply(await host.ask(...(m.args || [])));
        throw new Error('Unknown request');
      } catch (e) { reply(null, String((e && e.message) || e)); }
    }

    return {
      /* Compass's page, before the frame mounts or while the board is in its own window */
      setup(h) {
        if (env) return; env = h;
        if (h.onBinds) h.onBinds((b) => { if (!frame) setBinds(b); }); // the board in its own window sends its keys through the main process
      },
      mount(container, h) {
        if (frame) return frame; // already running: never a second copy
        host = h; this.setup(h);
        frame = document.createElement('iframe');
        frame.className = 'plug-frame';
        frame.title = 'Compass Soundboard';
        frame.setAttribute('allow', 'microphone; speaker-selection; autoplay');
        // its own private, secure address: a different site from Compass, so it can't reach the app's bridge, but it keeps audio devices and the mic
        frame.src = host.scheme ? 'compass-plugin://soundboard/index.html' : 'plugins/soundboard/index.html';
        onMsg = (e) => {
          if (!frame || e.source !== frame.contentWindow) return; // we go by which window sent it
          const m = e.data || {};
          if (m.ns !== 'sb') return;
          if (m.note === 'status') return host.status(String(m.msg || '').slice(0, 300));
          if (m.note === 'unmounted') { if (done) done(); return; }
          if (m.fn) handle(m);
        };
        window.addEventListener('message', onMsg);
        offHotkey = host.onHotkey((id) => post({ ev: 'hotkey', data: id }));
        frame.addEventListener('load', () => { post({ ev: 'theme', data: host.theme() }); post({ ev: 'icons', data: host.icons() }); post({ ev: 'visible', data: host.visible() }); });
        container.appendChild(frame);
        return frame;
      },
      theme(t) { if (frame) post({ ev: 'theme', data: t || host.theme() }); },
      visible(v) { if (frame) post({ ev: 'visible', data: !!v }); },
      ingest(list) { if (!frame) return false; post({ ev: 'ingest', data: list }); return true; }, /* sounds filed in the Content Drawer's Soundboard folder: the open board adds them */
      paused(v) { if (frame) post({ ev: 'gfx', data: !!v }); }, // Compass is minimized or hidden: the board stops drawing (its sounds and keys carry on)
      async unmount() {
        if (!frame) return;
        await new Promise((res) => { done = res; post({ ev: 'unmount' }); setTimeout(res, 1500); }); // the plug-in stops its sounds, mic and keys, and saves
        done = null;
        try { await host.ipc('hotkeys:pause'); } catch (e) {} // and its keys are released even if it didn't answer
        window.removeEventListener('message', onMsg); onMsg = null;
        if (offHotkey) offHotkey(); offHotkey = null;
        frame.src = 'about:blank'; frame.remove(); frame = null; host = null;
      },
      off() { binds = { map: new Map(), everywhere: false }; }, // the plug-in was turned off: no keys at all
      running: () => !!frame,
      _binds: () => ({ everywhere: binds.everywhere, keys: [...binds.map.keys()] }),
    };
  })();
})();
