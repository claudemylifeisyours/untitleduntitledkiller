/* The iPhone app's native layer. Runs right after the page script (the phone web app, mobile.js), in the same global scope,
   so it can swap the page's own functions (offline storage, sign-in) for native ones. Talks to the native plugins straight
   through the Capacitor bridge (Capacitor.nativePromise), so no bundler is needed. Outside the app it does nothing. */
(() => {
  const C = window.Capacitor;
  if (!C || typeof C.nativePromise !== 'function' || !(C.isNativePlatform && C.isNativePlatform())) return;
  const N = (plugin, method, opts) => C.nativePromise(plugin, method, opts || {});
  const ANDROID = C.getPlatform && C.getPlatform() === 'android';
  document.documentElement.classList.add(ANDROID ? 'android-app' : 'ios-app');
  const quiet = p => { try { return Promise.resolve(p).catch(() => {}); } catch (e) { return Promise.resolve(); } };

  /* ---------- haptics on key actions ---------- */
  const tap = (style) => quiet(N('Haptics', 'impact', { style: style || 'LIGHT' }));
  const buzz = (type) => quiet(N('Haptics', 'notification', { type: type || 'SUCCESS' }));
  try { navigator.vibrate = () => { tap('MEDIUM'); return true; }; } catch (e) { } /* the page's long-press feedback */
  const KEY = '#nav button, nav [data-go], #mini button, #np .npb button, .rplay, .rkey, .pbtn, #dla, .btn.pri, [data-chip], .tabs button, .seg button';
  document.addEventListener('click', e => { const b = e.target.closest && e.target.closest(KEY); if (b && !b.disabled) tap(b.matches('#np .npb .pp, .rplay, #mini .pp') ? 'MEDIUM' : 'LIGHT'); }, true);
  const opened = (id, fn) => { const el = document.getElementById(id); if (el) new MutationObserver(() => { if (!el.hidden) fn(); }).observe(el, { attributes: true, attributeFilter: ['hidden'] }); };
  opened('sheet', () => quiet(N('Haptics', 'selectionChanged')));
  opened('np', () => tap('LIGHT'));

  /* ---------- themes: the app has four, in Apple's style (web/apple.css): Crystal in Liquid Glass (the default), Rose, Movie, Classic ---------- */
  try {
    const byKey = {}; THEMES.forEach(t => { byKey[t[0]] = t; }); byKey.rose = ['rose', 'Rose', ['#130a0e', '#ff8fb8', '#321d28']];
    THEMES.splice(0, THEMES.length, ...['crystal', 'rose', 'dk', 'classic'].map(k => byKey[k]).filter(Boolean));
    themePick = function () { const loc = localStorage.getItem('skin'), pr = (st.prof || {}).skin; for (const k of [loc, pr]) if (k && THEMES.some(t => t[0] === k) && themeOk(k)) return k; return 'crystal'; };
    try { THEME_IC.rose = 'background: radial-gradient(circle at 35% 30%, #ffd1e2, #ff8fb8 45%, #5a1d3b 100%);'; } catch (e) { }
    applyTheme();
  } catch (e) { console.warn('native themes', e); }

  /* ---------- status bar follows the theme (light text on dark themes) ---------- */
  const bar = () => { const light = document.documentElement.dataset.tone === 'light'; quiet(N('StatusBar', 'setStyle', { style: light ? 'LIGHT' : 'DARK' })); };
  new MutationObserver(bar).observe(document.documentElement, { attributes: true, attributeFilter: ['data-tone'] }); bar();
  quiet(N('StatusBar', 'setOverlaysWebView', { overlay: true }));
  const hideSplash = () => quiet(N('SplashScreen', 'hide', { fadeOutDuration: 250 }));
  if (document.readyState === 'complete') setTimeout(hideSplash, 150); else addEventListener('load', () => setTimeout(hideSplash, 150));
  setTimeout(hideSplash, 4000); /* never stuck on the launch screen */

  /* ---------- offline copies live in the app's own storage (not browser storage, which iOS may clear) ----------
     The page keeps its records in IndexedDB (title, version, group...). Here the song or cover bytes go to a file in
     Library/NoCloud/Offline (not backed up to iCloud) and the record keeps only its path. Playback and covers use the file's
     local URL, so they work with no connection. */
  const DIR = ANDROID ? 'DATA' : 'LIBRARY_NO_CLOUD', FOLDER = 'Offline/';
  const EXT = { 'audio/mpeg': 'mp3', 'audio/mp3': 'mp3', 'audio/wav': 'wav', 'audio/x-wav': 'wav', 'audio/wave': 'wav', 'audio/mp4': 'm4a', 'audio/x-m4a': 'm4a', 'audio/aac': 'aac', 'audio/flac': 'flac', 'audio/x-flac': 'flac', 'audio/aiff': 'aiff', 'audio/x-aiff': 'aiff', 'audio/ogg': 'ogg', 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif', 'image/svg+xml': 'svg' };
  /* the extension tells iOS what the file is (the player and pictures need it) */
  const extOf = (type, key) => EXT[String(type || '').split(';')[0].trim().toLowerCase()] || ((/\.([a-z0-9]{2,4})$/i.exec(key) || [])[1] || (/art:|\0cover/.test(key) ? 'jpg' : 'mp3')).toLowerCase();
  const fileName0 = id => { let h = 0x811c9dc5; for (let i = 0; i < id.length; i++) { h ^= id.charCodeAt(i); h = Math.imul(h, 0x01000193); } return FOLDER + (h >>> 0).toString(36) + '-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7); };
  const b64 = blob => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).replace(/^data:[^,]*,/, '')); r.onerror = () => rej(r.error || new Error('Could not read the download')); r.readAsDataURL(blob); });
  const CHUNK = 3 * 1024 * 1024; /* multiple of 3: base64 chunks join cleanly */
  async function writeBlob(p, blob) {
    if (!blob.size) { await N('Filesystem', 'writeFile', { path: p, data: '', directory: DIR, recursive: true }); return; }
    for (let at = 0; at < blob.size; at += CHUNK) {
      const data = await b64(blob.slice(at, at + CHUNK));
      await N('Filesystem', at ? 'appendFile' : 'writeFile', at ? { path: p, data, directory: DIR } : { path: p, data, directory: DIR, recursive: true });
    }
  }
  const fileUrl = async p => { const r = await N('Filesystem', 'getUri', { path: p, directory: DIR }); return C.convertFileSrc(r.uri); };
  const isFull = e => /space|full|quota|ENOSPC/i.test(String(e && (e.message || e)));
  const getRec = id => offTx('readonly', o => o.get(id));

  try {
    offPutRec = async function (key, rec) {
      const id = offId(key);
      if (rec && rec.blob) {
        const blob = rec.blob, p = fileName0(id) + '.' + extOf(rec.type || blob.type, key);
        try { await writeBlob(p, blob); } catch (e) { quiet(N('Filesystem', 'deleteFile', { path: p, directory: DIR })); const er = new Error(isFull(e) ? 'This phone is full' : (e && e.message) || 'Could not save'); if (isFull(e)) er.name = 'QuotaExceededError'; throw er; }
        const old = await getRec(id).catch(() => null);
        rec = Object.assign({}, rec, { file: p }); delete rec.blob;
        await offTx('readwrite', o => o.put(rec, id));
        if (old && old.file && old.file !== p) quiet(N('Filesystem', 'deleteFile', { path: old.file, directory: DIR }));
      } else await offTx('readwrite', o => o.put(rec, id));
      OFF.keys.add(id); OFF.meta.set(id, { tid: rec.tid, group: rec.group, vid: rec.vid, title: rec.title }); offForget(key, true);
      if (rec.file && /art:|\0cover/.test(key)) { try { OFF.urls[id] = await fileUrl(rec.file); } catch (e) { } }
    };
    offDelRec = async function (key) {
      const id = offId(key), old = await getRec(id).catch(() => null);
      await offTx('readwrite', o => o.delete(id)); OFF.keys.delete(id); OFF.meta.delete(id); offForget(key);
      if (old && old.file) quiet(N('Filesystem', 'deleteFile', { path: old.file, directory: DIR }));
    };
    offUrl = async function (k) {
      const id = offId(k); if (OFF.urls[id]) return OFF.urls[id];
      const b = await getRec(id);
      if (b && b.file) return OFF.urls[id] = await fileUrl(b.file);
      if (!b || !b.blob) { OFF.keys.delete(id); throw new Error('Offline copy missing'); }
      return OFF.urls[id] = URL.createObjectURL(b.blob);
    };
    offLoad = async function () {
      try { OFF.meta = await offMeta(); OFF.keys = new Set(OFF.meta.keys());
        for (const id of OFF.keys) if (/^[^|]*\|(art:|a:[^:]*:\0cover)/.test(id) && !OFF.urls[id]) { const b = await getRec(id); if (b && b.file) OFF.urls[id] = await fileUrl(b.file).catch(() => ''); else if (b && b.blob) OFF.urls[id] = URL.createObjectURL(b.blob); }
      } catch (e) { OFF.keys = new Set(); OFF.meta = new Map(); }
      if (coverIn() && st.cloud) { try { render(); } catch (e) { } } };
    /* saved covers stand in for the cloud's cover links: they show with no connection, and load from the phone even with one */
    const coverIn = () => { let n = 0; st.clinks = st.clinks || {}; const pre = offId(''); for (const id of Object.keys(OFF.urls)) if (id.indexOf(pre) === 0 && /^art:/.test(id.slice(pre.length)) && OFF.urls[id] && st.clinks[id.slice(pre.length)] !== OFF.urls[id]) { st.clinks[id.slice(pre.length)] = OFF.urls[id]; n++; } return n; };
    const links0 = links;
    links = async function (keys) { try { await links0.apply(this, arguments); } catch (e) { if (!(navigator.onLine === false || (e && e.name === 'TypeError'))) throw e; } coverIn(); return st.clinks; };
    /* the page set OFF.urls for a new cover from the blob; a file URL replaces it once stored (above). A success buzz when a save finishes. */
    const save0 = offSave;
    offSave = async function (g) { const r = await save0.apply(this, arguments); try { if (offState(g) === 'saved') buzz('SUCCESS'); } catch (e) { } return r; };
    /* the page asks the browser how much room is left; the app's files are not counted there, so ask once and trust iOS errors after */
    if (auth.currentUser) (OFF.loading = offLoad());
  } catch (e) { console.warn('native offline layer', e); }
  try { spRoom = async () => true; } catch (e) { }

  /* offline start (the cache itself is in native-pre.js): say once that the library is from the last visit */
  addEventListener('cmp-offline-library', () => setTimeout(() => { try { toast('You’re offline. Your library is from your last visit; saved songs play.'); } catch (e) { } }, 600), { once: true });

  /* ---------- sign-in: Google in the system sign-in sheet, then Firebase with that Google token ---------- */
  try {
    signIn = async function () {
      /* iPhone: Google's sign-in sheet (an iOS client). Android: Google in the phone's browser, as on the computer (the desktop client). */
      const id = ANDROID ? CMPN.cfg.googleClientId : CMPN.cfg.iosClientId;
      if (!id) return toast('Sign-in is coming to the app in the next build. You can still play downloads and browse the Store.');
      try {
        tap('LIGHT');
        const r = await N('CompassNative', 'googleSignIn', ANDROID ? { clientId: id, clientSecret: CMPN.cfg.googleClientSecret || '' } : { clientId: id });
        await auth.signInWithCredential(firebase.auth.GoogleAuthProvider.credential(r.idToken, r.accessToken || null));
        buzz('SUCCESS');
      } catch (e) { if (!/cancel/i.test(String((e && (e.code || e.message)) || ''))) { buzz('ERROR'); toast((e && e.message) || 'Could not sign in'); } }
    };
  } catch (e) { console.warn('native sign-in', e); }

  /* keep the audio session ready to play in the background after a call or another app took it */
  const A0 = document.getElementById('audio'); if (A0) A0.addEventListener('play', () => quiet(N('CompassNative', 'audioActive')));
})();
