/* TV mode (Fire TV; later Android TV): the listening player only, run by the remote. Runs after native.js in the page's global scope.
   Owner, 2026-12-05: "listen and view cd's only... CD's and vinyl's cases spinning on the screen. u can also use the music store on it."
   - Three tabs at the top: Library (all your discs), Music Player (the CD Player: the turning 3D case, the home screen; owner named the tab), Music Store.
   - CD Player: the arrows move a focus ring over what's on screen (the disc arrows beside the case, CD / Vinyl under it, the songs,
     the play keys); OK presses it. It starts on Play. Rewind / fast-forward change song, play-pause plays or pauses.
     Back: from the tabs or a list to the player; on the player, leave.
   - Library and Music Store: the arrows move a focus ring between items (nearest in that direction), OK opens.
   - Nothing else: no editing, uploads, Creator, Messages, Launcher or Marketplace (those buttons are hidden on the TV). */
(() => {
  const C = window.Capacitor;
  if (!C || !(C.isNativePlatform && C.isNativePlatform()) || C.getPlatform() !== 'android') return;
  const N = (p, m, o) => C.nativePromise(p, m, o || {});
  const guess = /\bAFT|Android TV|GoogleTV|BRAVIA|SMART-TV/i.test(navigator.userAgent);
  let on = false;
  const start = () => { if (on) return; on = true; try { boot(); } catch (e) { console.warn('tv', e); } };
  if (guess) start();
  N('CompassNative', 'isTV').then(r => { if (r && r.tv) start(); }).catch(() => { });

  function boot() {
    const H = document.documentElement; H.classList.add('tv');
    /* playback sync (Cosmo's hub): this TV is a device the phone controls; it shows no remote-control UI of its own */
    window.CMPN_DEVICE = { kind: 'tv', platform: /\bAFT/.test(navigator.userAgent) ? 'firetv' : 'androidtv', name: /\bAFT/.test(navigator.userAgent) ? 'Fire TV' : 'Android TV' };
    /* owner, Fire TV: "WAYYY too slow", the 3D case "flickers". The TV's GPU draws the case at screen pixels (not twice them), without antialiasing,
       with small textures; no glass blur; the desktop-app walkthrough ("download the Windows version") never shows. */
    try { devQ = () => ({ dpr: 1, aa: true, tex: 1024 }); /* smoothed edges (owner: the case's outline was jagged and flickered); affordable at 30 fps */ } catch (e) { }
    /* owner: "switching is just so goddamn slow". Building a 3D case freezes the TV for a moment, so it waits until you stay on a disc
       (the flat cover shows at once); flicking through discs never builds the ones you pass. */
    try { const cd3d0 = cd3d; let t3 = 0; cd3d = (c, d, f) => { clearTimeout(t3); t3 = setTimeout(() => { if (!c.hidden && cdD === d) { art = []; cd3d0(c, d, f); } }, 300); }; } catch (e) { }
    /* owner: light mode on the TV. The theme is yours (Settings), or localStorage tvskin */
    try { const own = themePick; themePick = () => { let k = ''; try { k = localStorage.getItem('tvskin') || ''; } catch (e) { } return k || own(); }; tonePick = () => 'light'; applyTheme(); } catch (e) { }
    /* owner: "bring back dark mode as a toggle in theme settings": Light by default; Dark mode On / Off sits under Theme in Settings */
    const tvDark = () => { try { return localStorage.getItem('tvtone') === 'dark'; } catch (e) { return false; } };
    try { tonePick = () => tvDark() ? 'dark' : 'light'; applyTheme(); } catch (e) { }
    try { const sh0 = sheet; sheet = (title, items, ...rest) => { if (title === 'Settings' && Array.isArray(items)) { try {
        const h = items.findIndex(x => x && x.head === 'Light or dark'); if (h >= 0) { let n = h + 1; while (n < items.length && items[n] && /^(Match this phone|Light|Dark)$/.test(items[n].label || '')) n++; items.splice(h, n - h); }
        const t = items.findIndex(x => x && x.head === 'Theme'); let at = t + 1; while (at < items.length && items[at] && !items[at].head) at++;
        if (t >= 0) items.splice(at, 0, { label: 'Dark mode: ' + (tvDark() ? 'On' : 'Off'), on: tvDark(), icon: (typeof I === 'object' && I.gear) || '', run: () => { try { localStorage.setItem('tvtone', tvDark() ? 'light' : 'dark'); } catch (e) { } try { applyTheme(); render(); } catch (e) { } try { settingsSheet(); } catch (e) { } } });
      } catch (e) { } } return sh0(title, items, ...rest); }; } catch (e) { }
    try { localStorage.setItem('compass.walk', String(Date.now())); walkAuto = () => { }; walkStart = () => { }; getAppSheet = () => { }; } catch (e) { }
    /* owner: "when they're loading inside the CD player they should show a 2d cover and transition to the 3d version once loaded".
       The flat cover shows at once; the 3D canvas stays clear until its pictures are decoded and it has drawn, then fades in over it. */
    let pics = 0, art = [];
    /* owner: "disc ain't loading, should still have cover". The 3D case paints the album's colours when its cover can't be fetched or
       decoded, a dark blank box: the case's pictures are logged (ok / failed), and when the cover fails the flat cover stays. Pictures
       are also decoded at 768 px at most (the Fire Stick is slow), so a huge cover doesn't run the TV out of memory. */
    /* a failed picture counts only when it is this disc's (a late failure from the disc before must not hide this one's case) */
    const mine = u => { try { const d = cdD; if (!d || !u) return false; const U = decodeURIComponent(String(u)), id = String(d.key).split(':').slice(1).join(':');
      return U.includes(id) || (!!d.artKey && U.includes(d.artKey.replace(/^art:/, ''))); } catch (e) { return false; } };
    if (window.createImageBitmap) { const cib = window.createImageBitmap.bind(window);
      window.createImageBitmap = (...a) => { pics++; const plain = a.length === 1 && a[0] instanceof Blob;
        const p = plain ? cib(a[0], { resizeWidth: 768, resizeQuality: 'medium' }).catch(() => cib(a[0])) : cib(...a);
        p.then(() => { pics--; if (plain) art.push('ok'); }, () => pics--); return p; }; }
    { const w0 = console.warn.bind(console); console.warn = (...a) => { if (a[0] === 'cd art' && mine(a[1])) art.push('x'); w0(...a); }; }
    const coverFailed = () => art[0] === 'x' && art[1] === 'x', coverKnown = () => art[0] === 'ok' || art[1] === 'ok' || coverFailed();
    const flat = c => { try { if (cdD) c.dataset.nogl = cdD.key; } catch (e) { } const w = c.querySelector(':scope > .tvwait'); if (w) w.remove(); const cv = c.querySelector('canvas.cd3d'); if (cv) cv.remove(); c.classList.remove('has3d', 'lt3d', 'tv3d'); const b = c.querySelector('.case'); if (b) b.style.visibility = ''; };
    /* owner's TV showed a blank white box where the case should be: the 3D case only shows once its canvas really has a picture
       (sampled small: not one flat colour); one that never draws leaves the flat cover */
    const probe = document.createElement('canvas'); probe.width = probe.height = 24;
    const drew = cv => { try { const g = probe.getContext('2d', { willReadFrequently: true }); g.clearRect(0, 0, 24, 24); g.drawImage(cv, 0, 0, 24, 24);
      const d = g.getImageData(0, 0, 24, 24).data; let mn = 765, mx = 0, seen = 0;
      for (let i = 0; i < d.length; i += 4) { if (d[i + 3] < 40) continue; seen++; const v = d[i] + d[i + 1] + d[i + 2]; if (v < mn) mn = v; if (v > mx) mx = v; }
      return seen > 20 && mx - mn > 60; } catch (e) { return true; } };
    /* owner: while the 3D case loads, the Compass mark turns in the middle of the cover */
    const spinMark = (c, on) => { let m = c.querySelector(':scope > .tvwait');
      if (!on) { if (m) m.remove(); return; }
      if (!m) { m = document.createElement('i'); m.className = 'tvwait'; c.appendChild(m); }
      const b = c.querySelector(':scope > .case'); if (!b) return; const r = b.getBoundingClientRect(), cr = c.getBoundingClientRect(); if (!r.height) return;
      m.style.left = (r.left - cr.left + r.width / 2) + 'px'; m.style.top = (r.top - cr.top + r.height / 2) + 'px'; };
    const reveal = cv => { if (cv.__tvRev && performance.now() - (cv.__tvLast || 0) < 600) return; cv.__tvRev = 1; cv.__tvLast = performance.now(); const t0 = performance.now(); let calm = 0;
      const step = () => { cv.__tvLast = performance.now(); const c0 = document.getElementById('cd'); if (!cv.isConnected) { if (c0 && !c0.querySelector('canvas.cd3d')) spinMark(c0, false); return; } const c = cv.closest('#cd'); if (!c) return; const dt = performance.now() - t0;
        spinMark(c, !c.classList.contains('tv3d') && dt < 9500);
        if (coverFailed()) { flat(c); return; } /* no cover picture: the flat cover stays */
        calm = pics ? 0 : calm + 1; /* pictures decoded for several frames in a row, or 8 s at most */
        if (!c.classList.contains('tv3d') && (coverKnown() || (!art.length && dt > 2500)) && ((calm > 12 && dt > 500) || dt > 8000)) { if (dt - (cv.__tvP || -1e9) > 300) { cv.__tvP = dt; const dw = drew(cv); if (dw) { cv.__tvOk = 1; c.classList.add('tv3d'); setTimeout(warm, 600); } else if (dt > 9000) { flat(c); return; } } } /* looked at 3 times a second: reading a WebGL picture back is slow on a Fire Stick */
        if (dt > 20000) return; /* a cover that fails late (the model, then the cover) still falls back to the flat cover */ /* a project's own 3D model brings its pictures inside: nothing to wait for */
        requestAnimationFrame(step); };
      requestAnimationFrame(step); };
    /* a 3D case the GPU drops (context lost) falls back to the flat case instead of a blank or white box */
    document.addEventListener('webglcontextlost', e => { const cv = e.target; if (!cv || !cv.classList || !cv.classList.contains('cd3d')) return; const c = cv.closest('#cd'); cv.remove();
      if (c) { c.classList.remove('has3d', 'lt3d', 'tv3d'); const b = c.querySelector('.case'); if (b) b.style.visibility = ''; } }, true);
    const bar = document.createElement('div'); bar.id = 'tvbar'; bar.setAttribute('role', 'tablist');
    bar.innerHTML = '<span class="tv-logo" aria-label="Compass Music Player"><i></i></span>' + [['lib', 'Library'], ['cd', 'Music Player']].map(([k, n]) => '<button data-tv="' + k + '">' + n + '</button>').join('')
      /* owner: the Music Store is a cart key, next to Settings */
      + '<button data-tv="store" class="tv-set tv-cart" aria-label="Music Store"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="20" r="1.4"/><circle cx="18" cy="20" r="1.4"/><path d="M2.5 3.5h3l2.6 11.6a1.6 1.6 0 0 0 1.6 1.2h8.2a1.6 1.6 0 0 0 1.6-1.2L21.5 7H6.4"/></svg></button>'
      + '<button data-tv="set" class="tv-set" aria-label="Settings">' + ((typeof I === 'object' && I.gear) || '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>') + '</button>'
      ;
    document.body.appendChild(bar);
    const G = { ring: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="3.4" fill="currentColor"/></svg>' };
    let tab = 'lib'; /* owner: the app opens in the Library, not on a disc */
    const cd = () => document.getElementById('cd');
    const player = () => { const c = cd(); return c && !c.hidden && !c.classList.contains('grid-on') && !!document.getElementById('cdpp'); };
    const grid = () => { const c = cd(); return c && !c.hidden && c.classList.contains('grid-on'); };
    const sheetOpen = () => { const s = document.getElementById('sheet'); return s && !s.hidden; };
    const paintTabs = () => { bar.querySelectorAll('[data-tv]').forEach(b => b.classList.toggle('on', b.dataset.tv === tab)); };

    function go(k) {
      if (k !== 'set') { tab = k; paintTabs(); }
      if (k === 'set') { try { settingsSheet(); } catch (e) { } return; } /* the settings sheet opens over the screen you're on */
      if (k === 'store') { try { cdHide(); } catch (e) { } rHome('store'); setTimeout(() => focusFirst(document.getElementById('view') || document.body), 300); return; }
      if (k === 'lib') { try { if (!grid()) openDiscs(); } catch (e) { } setTimeout(() => focusFirst(cd()), 200); return; }
      try { if (!player()) openCD(); } catch (e) { } setTimeout(() => focusFirst(cd()), 120);
    }
    bar.addEventListener('click', e => { const b = e.target.closest('[data-tv]'); if (b) go(b.dataset.tv); });

    /* the case keeps turning while you listen: open the player once the library is in, and come back to it after any sign-in */
    let tries = 0;
    /* the loading screen stays until your account and library are in (owner: the Sign in button flashed before the account loaded):
       "signed out" only counts once it has held for 2.5 s; 15 s at most */
    const load = document.createElement('div'); load.id = 'tvload'; load.innerHTML = '<i></i>'; document.body.appendChild(load);
    const loaded = () => { if (!load.isConnected) return; load.classList.add('off'); setTimeout(() => load.remove(), 500); };
    setTimeout(loaded, 16000);
    let outT = 0;
    const home = () => { if (!auth.currentUser) { clearTimeout(outT); const was = (() => { try { return localStorage.getItem('tv.wasIn') === '1'; } catch (e) { return false; } })();
        outT = setTimeout(() => { if (!auth.currentUser) { try { localStorage.removeItem('tv.wasIn'); } catch (e) { } signedOut(); loaded(); } }, load.isConnected ? (was ? 12000 : 2500) : 0); return; }
      clearTimeout(outT); signedIn(); try { localStorage.setItem('tv.wasIn', '1'); } catch (e) { } /* owner: the sign-in flashed at boot on a slow Fire Stick: signed in before, it waits up to 12 s for the account */
      let L = []; try { L = discs(); } catch (e) { }
      if (L.length) { if (!player() && !grid()) go(tab); setTimeout(loaded, 600); return; }
      if (++tries < 60) setTimeout(home, 500); else loaded(); };
    auth.onAuthStateChanged(() => { tries = 0; setTimeout(home, 400); });

    /* sign-in on the TV */
    let si = null;
    function signedIn() { if (si) { si.remove(); si = null; } }
    function signedOut() { if (si) return; si = document.createElement('div'); si.id = 'tvsignin';
      si.innerHTML = '<div><h1>Compass Music Player</h1><p>Sign in to play your albums and projects on this TV.</p><button id="tvsi" class="tv-big">Sign in with Google</button><p class="tv-code" id="tvcode" hidden></p>'
        + '<button id="tvstore" class="tv-ghost">Browse the Music Store</button></div>';
      document.body.appendChild(si); const b = si.querySelector('#tvsi');
      b.onclick = () => tvSignIn(si.querySelector('#tvcode'), b);
      si.querySelector('#tvstore').onclick = () => { si.remove(); si = null; go('store'); };
      setTimeout(() => b.focus(), 50); }

    /* With a TV sign-in client (GOOGLE_TV_CLIENT_ID): a code to type at google.com/device on a phone or computer, no typing on the TV.
       Without one: Google in the TV's browser, as on the phone. */
    let polling = 0;
    async function tvSignIn(box, btn) {
      const id = CMPN.cfg.googleTvClientId;
      if (!id) return signIn();
      try { btn.disabled = true; const run = ++polling;
        const d = await N('CompassNative', 'deviceCode', { clientId: id });
        box.hidden = false; box.innerHTML = 'On your phone or computer, go to <b>' + String(d.verification_url || 'google.com/device').replace(/^https?:\/\//, '') + '</b><br>and enter <span class="tv-uc">' + d.user_code + '</span>';
        const until = Date.now() + (d.expires_in || 900) * 1000; let wait = Math.max(5, d.interval || 5) * 1000;
        while (run === polling && Date.now() < until && !auth.currentUser) {
          await new Promise(r => setTimeout(r, wait));
          const r = await N('CompassNative', 'devicePoll', { clientId: id, clientSecret: CMPN.cfg.googleTvClientSecret || '', deviceCode: d.device_code });
          if (r.idToken) { await auth.signInWithCredential(firebase.auth.GoogleAuthProvider.credential(r.idToken, r.accessToken || null)); return; }
          if (r.error === 'slow_down') wait += 5000; else if (r.error && r.error !== 'authorization_pending') throw new Error(r.error === 'access_denied' ? 'Sign-in was cancelled' : r.error);
        }
        if (!auth.currentUser) { box.textContent = 'The code ran out. Choose Sign in to get a new one.'; }
      } catch (e) { box.hidden = false; box.textContent = (e && e.message) || 'Could not sign in'; }
      finally { btn.disabled = false; }
    }

    /* ---------- focus: the nearest item in the arrow's direction ---------- */
    const FOC = 'button:not([disabled]), a[href], input, select, [tabindex]:not([tabindex="-1"])';
    const vis = el => { if (el.closest('[hidden]:not(#cdlist), .cdtools, .cdtop-l')) return false; if (el.closest('.tl') && !(el.classList.contains('tl-bar') && el.closest('#cd .tv-card'))) return false; /* the player's time line can be picked (owner: seeking was missing) */ const r = el.getBoundingClientRect(); return r.width > 2 && r.height > 2 && r.bottom > 0 && r.top < innerHeight + 400 && getComputedStyle(el).visibility !== 'hidden'; };
    const scope = () => sheetOpen() ? document.getElementById('sheet') : si || (grid() || player() ? cd() : tab === 'store' ? document.getElementById('view') : null);
    function focusFirst(root) { if (!root) return; const L = [...root.querySelectorAll(FOC)].filter(vis).filter(x => !x.classList.contains('x')); const f = L.find(x => x.matches('#cdpp, [data-cdk], [data-store]')) || L[0]; if (f) { f.focus(); f.scrollIntoView({ block: 'nearest' }); } }
    function move(dir) {
      const root = scope(), cur = document.activeElement;
      const M = mini.classList.contains('on') && !sheetOpen() && !si ? [...mini.querySelectorAll('button')] : [];
      const L = [...(root || document).querySelectorAll(FOC), ...M].filter(vis).filter(x => x !== cur);
      if (!cur || cur === document.body || !((root || document).contains(cur) || mini.contains(cur))) { focusFirst(root); return true; }
      const a = cur.getBoundingClientRect(), ax = a.left + a.width / 2, ay = a.top + a.height / 2;
      let best = null, bs = Infinity;
      for (const el of L) { const r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2, dx = x - ax, dy = y - ay;
        const main = dir === 'left' ? -dx : dir === 'right' ? dx : dir === 'up' ? -dy : dy, side = dir === 'left' || dir === 'right' ? Math.abs(dy) : Math.abs(dx);
        if (main <= 4) continue; let s = main + side * 2.2;
        /* on the player, Up and Down stay on their side: the songs and play keys on the right, the disc keys on the left */
        if ((dir === 'up' || dir === 'down') && player() && side0(cur) !== side0(el)) s += 5000;
        if (s < bs) { bs = s; best = el; } }
      if (best) { best.focus(); best.scrollIntoView({ block: 'nearest', inline: 'nearest' }); return true; }
      return false;
    }
    const side0 = el => !!(el.closest && el.closest('.tv-side'));
    let hold = null;
    let libHold = null, tlRep = 0;
    /* owner: Next on the last song starts the album or project again from the first song (a skip only: an album that plays to its end still stops) */
    try { const pa0 = playAt; playAt = i => { if (Q.list && Q.list.length && i >= Q.list.length && !A.ended) i = 0; return pa0(i); }; } catch (e) { }
    /* owner: no "All discs" chip; Albums and Projects are toggles: pressing the one that's on shows all discs again */
    document.addEventListener('click', e => { const f = e.target.closest && e.target.closest('#cd [data-cdf]'); if (!f || f.dataset.cdf === 'all' || !f.classList.contains('on')) return;
      const a = f.parentNode.querySelector('[data-cdf="all"]'); if (!a) return; e.preventDefault(); e.stopPropagation(); a.click(); f.focus(); }, true);
    document.addEventListener('keyup', e => { if (!libHold || e.key !== libHold.k) return; const h = libHold; libHold = null; clearTimeout(h.t); h.b.classList.remove('tv-held'); e.preventDefault();
      if (!h.held) { if (Q.i >= 0) (A.paused ? A.play() : A.pause()); return; }
      h.b.click(); /* opens the album (the intro), then plays it from the top and goes to the idle screen */
      let n = 0; const go2 = () => { if (++n > 80) return; const pp = document.getElementById('cdpp');
        if (!player() || !pp || document.getElementById('tvintro')) return setTimeout(go2, 100);
        const k0 = typeof cdD !== 'undefined' && cdD && cdD.rel; if (!(Q.rel === k0 && Q.i >= 0 && !A.paused)) pp.click();
        let m = 0; const idle2 = () => { if (!A.paused && Q.i >= 0) return idleSet(true); if (++m < 60) setTimeout(idle2, 100); }; setTimeout(idle2, 200); };
      setTimeout(go2, 100); }, true);
    document.addEventListener('keyup', e => { if (!hold || e.key !== hold.k) return; const h = hold; hold = null; if (h.n) return;
      if (/Rewind|Previous/.test(h.k)) (A.currentTime > 3 ? (A.currentTime = 0) : playAt(Q.i - 1)); else playAt(Q.i + 1); }, true);
    /* while seeking, the time shows at the bottom of the screen */
    const seekBox = document.createElement('div'); seekBox.id = 'tvseek'; document.body.appendChild(seekBox); let seekT = 0;
    const seekShow = () => { const f = x => { x = Math.max(0, Math.floor(x || 0)); return Math.floor(x / 60) + ':' + String(x % 60).padStart(2, '0'); };
      seekBox.innerHTML = '<b>' + f(A.currentTime) + ' / ' + f(A.duration) + '</b><i style="transform:scaleX(' + (A.duration ? A.currentTime / A.duration : 0) + ')"></i>';
      seekBox.classList.add('on'); clearTimeout(seekT); seekT = setTimeout(() => seekBox.classList.remove('on'), 1200); };
    /* refresh (owner: the menu key held): the latest library from the cloud. In the Library the new list shows at once (before any disc
       opens). On the player: a disc that isn't playing is shown afresh; the playing one keeps its songs, and only its names change. */
    let menuT = 0, busy = false;
    let menuHeld = false, menuDown = false;
    /* a short press of the menu key on the player shows or hides the song list (owner) */
    document.addEventListener('keyup', e => { if (!(e.key === 'ContextMenu' || e.key === 'Menu' || e.keyCode === 82)) return; clearTimeout(menuT); if (!menuDown) return; menuDown = false;
      if (!menuHeld && player()) { const c = cd(), on = c.classList.toggle('tv-listonly');
        /* list only: the play keys step aside, compact rows; the ring goes to the playing song (or the first), and back to Play after */
        setTimeout(() => { const l = document.getElementById('cdlist'), b = on ? (l && (l.querySelector('li.on button') || l.querySelector('li button'))) : document.getElementById('cdpp'); if (b) { b.focus(); b.scrollIntoView({ block: 'nearest' }); } }, 30); } }, true);
    async function refresh() {
      if (busy) return; busy = true; const say = m => { try { toast(m); } catch (e) { } }; say('Refreshing…');
      try {
        await Promise.all([loadCloud(), loadMine().catch(() => { }), loadStore().catch(() => { })]);
        DISC.clear(); THUMB.clear(); try { Object.keys(localStorage).filter(k => k.startsWith('tvdisc:')).forEach(k => localStorage.removeItem(k)); } catch (e) { }
        if (Q.i >= 0 && Q.rel && Q.rel.startsWith('p:')) { const c = colOf(Q.rel.slice(2)); if (c) { const T = colTracks(c); Q.t.title = c.name; Q.t.artist = (c.artists && c.artists[0]) || Q.t.artist;
          Q.list.forEach(x => { const t = x.k && T.find(t => tkey(t) === x.k); if (t) x.n = t.title; }); } }
        if (grid()) openDiscs(); else if (player() && cdD) { const d = discFor(cdD.key); if (d) openCD(d); }
        say('Up to date');
      } catch (e) { say('Could not refresh: ' + ((e && e.message) || 'no connection')); }
      finally { busy = false; }
    }
    const inBar = () => bar.contains(document.activeElement);
    const barFocus = () => { const b = bar.querySelector('[data-tv="' + tab + '"]') || bar.querySelector('[data-tv]'); b.focus(); };
    const click = id => { const b = document.getElementById(id) || document.querySelector(id); if (b && !b.hidden) { b.click(); return true; } return false; };

    /* owner: "back just takes us home or crashes the app". The Library is home now: Back closes what's open, then goes to the Library;
       in the Library a second Back within 2 s leaves the app. One press is one step (the remote's Back can arrive twice). */
    let backAt = 0, exitAt = 0;
    function back() { const t = performance.now(); if (t - backAt < 250) return; backAt = t;
      try { if (typeof idleOn !== 'undefined' && idleOn) { idleSet(false); return; } } catch (e) { }
      if (player() && cd().classList.contains('tv-listonly')) { cd().classList.remove('tv-listonly'); const b = document.getElementById('cdpp'); if (b) b.focus(); return; }
      if (sheetOpen()) { const s = document.getElementById('sheet'); if (s) s.hidden = true; return; }
      if (inBar()) { document.activeElement.blur(); focusFirst(scope()); return; }
      if (si) { N('App', 'exitApp').catch(() => { }); return; }
      if (tab === 'store' && (st.open || st.uview || location.hash.length > 1)) { history.back(); return; }
      if (tab !== 'lib' || !grid()) { go('lib'); return; }
      if (t - exitAt < 2000) { N('App', 'exitApp').catch(() => { }); return; }
      exitAt = t; try { toast('Press Back again to leave Compass Music Player'); } catch (e) { }
    }
    try { C.addListener('App', 'backButton', back); } catch (e) { console.warn('tv back', e); }

    document.addEventListener('keydown', e => {
      if (skip) { e.preventDefault(); skip(); return; } /* a key during the intro skips it */
      const k = e.key, tag = (e.target && e.target.tagName) || '';
      if ((tag === 'INPUT' || tag === 'TEXTAREA') && (k === 'ArrowLeft' || k === 'ArrowRight') && e.target.value) return; /* typing: the arrows move the caret; an empty box lets the remote move on */
      const media = { MediaPlayPause: 'pp', MediaPlay: 'pp', MediaPause: 'pp', ' ': 'pp', MediaRewind: 'prev', MediaTrackPrevious: 'prev', MediaFastForward: 'next', MediaTrackNext: 'next' }[k];
      /* owner: "holding forward and backward can adjust playback position": held, fast-forward / rewind seek (faster the longer you hold);
         a quick press still changes song (on release) */
      if (media === 'next' || media === 'prev') { e.preventDefault(); if (Q.i < 0) return;
        if (!e.repeat) { hold = { k, n: 0 }; return; }
        if (hold && hold.k === k && A.duration) { hold.n++; const step = hold.n < 8 ? 5 : hold.n < 20 ? 10 : 20; A.currentTime = Math.max(0, Math.min(A.duration - 1, A.currentTime + (media === 'next' ? step : -step))); seekShow(); }
        return; }
      /* owner: in the Library, holding Play on an album and letting go plays it and goes straight to the idle CD screen; a quick press is play / pause */
      if (media === 'pp' && grid() && document.activeElement && document.activeElement.closest && document.activeElement.closest('#cd .cdg-i[data-cdk]')) { e.preventDefault();
        if (!e.repeat && !libHold) { const b = document.activeElement.closest('#cd .cdg-i[data-cdk]'); libHold = { k, b, held: false }; libHold.t = setTimeout(() => { if (libHold) { libHold.held = true; b.classList.add('tv-held'); } }, 550); }
        return; }
      if (media) { e.preventDefault(); if (media === 'pp') { if (player() && !H.classList.contains('tv-idle')) click('cdpp'); else if (Q.i >= 0) (A.paused ? A.play() : A.pause()); } return; }
      /* the menu key (three lines) held: refresh from the cloud */
      if (k === 'ContextMenu' || k === 'Menu' || e.keyCode === 82) { e.preventDefault(); if (!e.repeat) { clearTimeout(menuT); menuHeld = false; menuDown = true; menuT = setTimeout(() => { menuHeld = true; refresh(); }, 700); } return; }
      if (H.classList.contains('tv-idle')) return; /* the idle screen's own key handler wakes it; the playback keys above work on it */
      if (k === 'Escape' || k === 'GoBack' || k === 'BrowserBack') { e.preventDefault(); back(); return; }
      const dir = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down' }[k];
      /* Down from any play key goes to the time line; Up from it goes back to Play (owner: there was no way to move through the song) */
      { const ae = document.activeElement, bar = document.querySelector('#cd .tv-card .tl-bar');
        if (bar && ae && dir === 'down' && ae.closest && ae.closest('#cd .tv-card .pbx')) { e.preventDefault(); e.stopPropagation(); bar.focus(); return; }
        if (bar && ae === bar && dir === 'up') { e.preventDefault(); e.stopPropagation(); const pp = document.getElementById('cdpp'); if (pp) pp.focus(); return; } }
      /* on the time line, left / right move through the song (5 s a press; held, faster) */
      if ((dir === 'left' || dir === 'right') && document.activeElement && document.activeElement.classList && document.activeElement.classList.contains('tl-bar')) { e.preventDefault(); e.stopPropagation();
        if (Q.i < 0 || !A.duration) return; tlRep = e.repeat ? tlRep + 1 : 0; const st2 = tlRep < 6 ? 5 : tlRep < 16 ? 10 : 20;
        A.currentTime = Math.max(0, Math.min(A.duration - 1, A.currentTime + (dir === 'right' ? st2 : -st2))); seekShow(); return; }
      if (inBar()) { if (dir === 'down') { e.preventDefault(); document.activeElement.blur(); focusFirst(scope()); }
        else if (dir === 'left' || dir === 'right') { e.preventDefault(); const bs = [...bar.querySelectorAll('[data-tv]')], i = bs.indexOf(document.activeElement); const n = bs[Math.max(0, Math.min(bs.length - 1, i + (dir === 'left' ? -1 : 1)))]; if (n) n.focus(); }
        return; }
      if (dir) { e.preventDefault(); if (!move(dir) && dir === 'up' && !sheetOpen() && !si) barFocus(); }
    }, true);

    /* the page's own view changes: keep the tab in step */
    const v = document.getElementById('view');
    if (v) new MutationObserver(() => { if (tab === 'store' && (!document.activeElement || document.activeElement === document.body || !document.activeElement.isConnected)) focusFirst(scope()); }).observe(v, { childList: true });
    const sh = document.getElementById('sheet'); if (sh) new MutationObserver(() => { if (!sh.hidden) setTimeout(() => { sh.querySelectorAll('button').forEach(b => { if (/desktop app/i.test(b.textContent)) b.hidden = true; }); ver(sh); focusFirst(sh); }, 30); }).observe(sh, { attributes: true, attributeFilter: ['hidden'] });
    new MutationObserver(() => { const now = player() ? 'cd' : grid() ? 'lib' : tab; if (now !== tab) { tab = now; paintTabs(); } }).observe(cd(), { childList: true, attributes: true, attributeFilter: ['hidden', 'class'] });
    /* the playing song is lit in the CD Player's song list */
    const lit = () => { const l = document.getElementById('cdlist'); if (!l) return; const here = typeof cdD !== 'undefined' && cdD && Q.rel === cdD.rel && Q.i >= 0;
      l.querySelectorAll('li').forEach((li, i) => { li.classList.toggle('on', here && i === Q.i); li.classList.toggle('paused', here && i === Q.i && A.paused); });
      const on = l.querySelector('li.on'); if (on && !l.contains(document.activeElement)) { const r = on.getBoundingClientRect(), lr = l.getBoundingClientRect(); if (r.top < lr.top || r.bottom > lr.bottom) l.scrollTop += r.top - lr.top - lr.height / 3; } };
    ['play', 'pause', 'loadstart'].forEach(ev => A.addEventListener(ev, () => setTimeout(lit, 30)));
    /* the case gets the whole height: the page frames it between the title and the song line, which sit in the side panel on a TV */
    /* owner: "cd is way too zoomed in". The page sizes the case to the room between .cap-top and #cdcap: an invisible marker and the
       hidden song line keep that room to the middle two thirds of the screen, centred (the page measures from the top of the window). */
    let was = '';
    document.addEventListener('focusin', e => { const t = e.target; if (cd() && cd().contains(t)) was = t.id || (t.dataset.fmt ? '[data-fmt="' + t.dataset.fmt + '"]' : ''); });
    new MutationObserver(muts => { const c = cd(), t = document.querySelector('#cd > .cap-top:not(.tv-room)');
      for (const m of muts) for (const n of m.addedNodes) if (n.classList && n.classList.contains('cd3d')) reveal(n);
      const tvv = c.querySelector('.cdtop-l #tvview'); if (tvv) c.appendChild(tvv); /* Cosmo's cover / 3D key: out of the hidden top-left group, under the case */
      if (t) layout(c, t);
      views(c);
      if (t) { const cv0 = c.querySelector(':scope > canvas.cd3d'); if (!(cv0 && cv0.__tvOk)) c.classList.remove('tv3d'); t.classList.remove('cap-top'); t.classList.add('tv-title'); const m = document.createElement('div'); m.className = 'cap-top tv-room'; c.appendChild(m); setTimeout(() => dispatchEvent(new Event('resize')), 50);
        /* a new disc rebuilds the screen: the ring stays on the key you pressed (the disc arrow), or goes to Play */
        if (!inBar() && !si && !sheetOpen() && player()) setTimeout(() => { const b = (was && (document.getElementById(was) || c.querySelector(was))) || document.getElementById('cdpp'); if (b && vis(b)) b.focus(); }, 60); }
      H.classList.toggle('tv-cd', player() || grid()); if (t) tint();
      seals(); setTimeout(seals, 300);
      setTimeout(lit, 30); setTimeout(() => { nowLine(); listNames(); }, 40); }).observe(cd(), { childList: true });
    /* the screensaver stays away while music plays */
    const awake = () => N('CompassNative', 'keepOn', { on: !A.paused }).catch(() => { });
    ['play', 'pause', 'ended'].forEach(ev => A.addEventListener(ev, awake));
    /* the backdrop behind the player (tv.css), and a see-through 3D studio: the page gives the case a backdrop of its own (scene.background),
       which the TV drops so the case sits on the same background as the text */
    const bg = document.createElement('div'); bg.id = 'tvbg'; document.body.appendChild(bg);
    let sc3 = null; /* the 3D case's scene, for the disc-out animation */
    const clear3d = () => { const T = window.THREE; if (!T || !T.Scene) return setTimeout(clear3d, 50); if (T.Scene.prototype.__tv) return; T.Scene.prototype.__tv = 1;
      Object.defineProperty(T.Scene.prototype, 'background', { configurable: true, get() { return null; }, set(v) { } });
      /* owner: the Fire Stick is slow. The case is drawn 30 times a second, not 60 (a frame skipped is drawn a moment later, so it
         never stops on an old picture) */
      /* the 3D disc out of its case turns in its own plane, slowly while the song plays (the page spins it fast, always); paused, it
         carries on to upright and stops there, so the art reads the right way */
      if (T.Object3D && !T.Object3D.prototype.__tvSpin) { const ro = T.Object3D.prototype.rotateOnAxis; T.Object3D.prototype.__tvSpin = 1;
        T.Object3D.prototype.rotateOnAxis = function (ax, a) {
          if (this.__tvDisc === undefined) this.__tvDisc = !!(this.isGroup && this.children.some(o => o.name === 'Disc'));
          if (!this.__tvDisc || Math.abs(a) > .2) return ro.call(this, ax, a);
          const c = document.getElementById('cd'), play = !!(c && c.classList.contains('tv-spin')), TAU = Math.PI * 2; this.__acc = this.__acc || 0;
          let step;
          if (play) step = a * (.7 / 2.4);
          else { const r = ((-this.__acc % TAU) + TAU) % TAU, left = r < .002 ? 0 : TAU - r; step = left < .002 ? 0 : -Math.min(left, Math.max(.004, left * .05)); }
          if (!step) return this; this.__acc += step; return ro.call(this, ax, step); }; }
      if (T.WebGLRenderer && !T.WebGLRenderer.prototype.__tv30) { const R0 = T.WebGLRenderer.prototype.render; T.WebGLRenderer.prototype.__tv30 = 1;
        T.WebGLRenderer.prototype.render = function (sc, cam) { const now = performance.now(); clearTimeout(this.__tvT); if (this.domElement && this.domElement.classList.contains('cd3d')) sc3 = sc;
          if (now - (this.__tvAt || 0) < 30) { this.__tvT = setTimeout(() => { this.__tvAt = performance.now(); R0.call(this, sc, cam); }, 34); return; }
          this.__tvAt = now; return R0.call(this, sc, cam); }; }
      /* owner: "app keeps freezing or reloading". Every disc made a WebGL renderer and the old ones were never freed: the TV ran out of
         graphics memory and Android killed the page (the app then reloads it). A renderer whose canvas has left the page is now released. */
      const R0 = T.WebGLRenderer, live = new Set();
      const sweep = () => { for (const r of live) if (!r.domElement.isConnected) { live.delete(r); try { r.dispose(); } catch (e) { } try { r.forceContextLoss(); } catch (e) { } } };
      /* three.js r128 gives each renderer its own render(): the 30-a-second limit and the scene capture go on each one */
      T.WebGLRenderer = function (p) { sweep(); const r = new R0(p); live.add(r);
        if (r.render && !r.__tvR) { const R1 = r.render; r.__tvR = 1;
          r.render = function (sc, cam) { const now = performance.now(); clearTimeout(this.__tvT); if (this.domElement && this.domElement.classList.contains('cd3d')) sc3 = sc;
            if (now - (this.__tvAt || 0) < 30) { this.__tvT = setTimeout(() => { this.__tvAt = performance.now(); R1.call(this, sc, cam); }, 34); return; }
            this.__tvAt = now; return R1.call(this, sc, cam); }; }
        return r; }; T.WebGLRenderer.prototype = R0.prototype;
      setInterval(sweep, 3000); };
    /* three.js loads later, on the first disc: catch it the moment it arrives, before the first case is made */
    if (!window.THREE) try { Object.defineProperty(window, 'THREE', { configurable: true, get() { }, set(v) { delete window.THREE; window.THREE = v; setTimeout(clear3d, 0); } }); } catch (e) { }
    clear3d();
    new MutationObserver(() => H.classList.toggle('tv-cd', player() || grid())).observe(cd(), { attributes: true, attributeFilter: ['hidden', 'class'] });

    /* Crystal follows the album (owner: "on crystal the whole app is synced to the album cover art as is everywhere else"): the playing
       disc's cover gives the whole app its backdrop and accent. Other themes keep their own colours. */
    const TINT = ['--bg', '--bgimg', '--acc', '--onacc', '--bar'];
    const rgb = c => 'rgb(' + c.map(Math.round).join(',') + ')', rgba = (c, a) => 'rgba(' + c.map(Math.round).join(',') + ',' + a + ')';
    const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
    const lum = c => { const f = v => { v /= 255; return v <= .03928 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4); }; return .2126 * f(c[0]) + .7152 * f(c[1]) + .0722 * f(c[2]); };
    let tintKey = '';
    new MutationObserver(() => { tintKey = tintKey && 'x'; tint(); }).observe(H, { attributes: true, attributeFilter: ['data-skin'] }); /* a theme picked in Settings */
    async function tint() {
      const R = H.style;
      if (H.dataset.skin !== 'crystal') { if (tintKey) { TINT.forEach(k => R.removeProperty(k)); tintKey = ''; } return; }
      const art = document.querySelector('#cd .case .cart'), m = art && /url\(["']?(.*?)["']?\)/.exec(getComputedStyle(art).backgroundImage || '');
      if (!m || m[1] === tintKey) return; const url = m[1];
      try {
        const bmp = await createImageBitmap(await (await fetch(url)).blob(), { resizeWidth: 24, resizeHeight: 24 });
        const k = document.createElement('canvas'); k.width = k.height = 24; const x = k.getContext('2d'); x.drawImage(bmp, 0, 0, 24, 24);
        const px = x.getImageData(0, 0, 24, 24).data, all = [];
        for (let i = 0; i < px.length; i += 4) { const c = [px[i], px[i + 1], px[i + 2]], mx = Math.max(...c), mn = Math.min(...c); all.push({ c, s: mx ? (mx - mn) / mx : 0, v: mx }); }
        const avg = all.reduce((a, p) => a.map((v, i) => v + p.c[i] / all.length), [0, 0, 0]);
        const vivid = all.filter(p => p.v > 50).sort((a, b) => b.s - a.s);
        const c1 = (vivid[0] || { c: avg }).c, c2 = (vivid.find(p => Math.hypot(p.c[0] - c1[0], p.c[1] - c1[1], p.c[2] - c1[2]) > 90) || vivid[Math.floor(vivid.length / 3)] || { c: avg }).c;
        let acc = c1.slice(); for (let i = 0; i < 12 && (1.05 / (lum(acc) + .05)) < 4.5; i++) acc = mix(acc, [0, 0, 0], .15); /* readable white text on the accent */
        const W = [255, 255, 255];
        R.setProperty('--bg', rgb(mix(avg, W, .84)));
        R.setProperty('--bgimg', 'radial-gradient(120% 70% at 10% 0%, ' + rgba(c1, .42) + ', transparent 60%), radial-gradient(90% 60% at 100% 35%, ' + rgba(c2, .38) + ', transparent 62%), linear-gradient(180deg, ' + rgb(mix(avg, W, .88)) + ', ' + rgb(mix(avg, W, .74)) + ')');
        R.setProperty('--bar', rgba(mix(avg, W, .9), .9));
        R.setProperty('--acc', rgb(acc)); R.setProperty('--onacc', '#fff');
        tintKey = url;
      } catch (e) { console.warn('tv tint', e); }
    }

    /* verified albums keep their green seal on the TV (owner): after the title on the player, on the tile in Library */
    const isVer = k => { k = String(k || ''); if (k.startsWith('dig:')) return true; if (!k.startsWith('col:')) return false; try { const c = colOf(k.slice(4)); return !!(c && verified(c)); } catch (e) { return false; } };
    const SEAL = () => (typeof I === 'object' && I.seal) || '';
    function seals() { const c = cd(); if (!c || !SEAL()) return;
      const t = c.querySelector('.tv-title span'); if (t && !t.querySelector('.seal') && typeof cdD !== 'undefined' && cdD && isVer(cdD.key)) t.insertAdjacentHTML('beforeend', ' <i class="tv-seal" title="Verified">' + SEAL() + '</i>');
      c.querySelectorAll('.cdg-i[data-cdk] .jc:not(.vin)').forEach(j => { if (j.querySelector('.tv-disc')) return; const a = j.querySelector('.jc-art'), bg = a && a.style.backgroundImage;
        j.insertAdjacentHTML('afterbegin', '<i class="tv-disc"' + (bg ? ' style="--art:' + bg.replace(/"/g, "'") + '"' : '') + '></i>'); discOn(j.querySelector('.tv-disc'), j.closest('[data-cdk]').dataset.cdk); });
      c.querySelectorAll('.cdg-i[data-cdk]').forEach(b => { const t = b.querySelector('b'); if (t && !t.querySelector('.tv-seal') && isVer(b.dataset.cdk)) t.insertAdjacentHTML('beforeend', '\u00a0<i class="tv-seal" title="Verified">' + SEAL() + '</i>'); }); }
    new MutationObserver(seals).observe(cd(), { childList: true, subtree: true }); /* the Library repaints its grid on its own (chips, search) */

    /* the build in Settings, so you can tell which one is installed */
    let info = null; N('App', 'getInfo').then(r => { info = r; }).catch(() => { });
    function ver(sh) { const box = sh.firstElementChild; if (!box || !info || box.querySelector('#tvver')) return; box.insertAdjacentHTML('beforeend', '<p id="tvver">Compass Music Player ' + (info.version || '') + ' (build ' + (info.build || '?') + ')</p>'); }

    /* the real disc (owner: "the actual CD the author made for it, but image version"): a store album's disc panel, the same picture its
       3D disc wears, shrunk once to 256 px and kept; projects (their disc is only inside the 3D model) wear the cover as the label */
    const DISC = new Map(); let discQ = Promise.resolve();
    /* a project's disc is only inside its 3D model (the computer names that part "Disc"): its picture is read out of the model once,
       shrunk, and kept on the TV (owner: "certain discs that I know are made aren't showing") */
    async function glbDisc(url) {
      const buf = await (await fetch(url)).arrayBuffer(), dv = new DataView(buf); if (dv.getUint32(0, true) !== 0x46546C67) throw new Error('not a glb');
      const jl = dv.getUint32(12, true), J = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 20, jl))), bin = 20 + jl + 8;
      const N = J.nodes || [], root = N.find(n => n.name === 'Disc'); if (!root) return null;
      const meshes = [], walk = n => { if (n.mesh != null) meshes.push(J.meshes[n.mesh]); (n.children || []).forEach(i => walk(N[i])); }; walk(root);
      let best = null;
      for (const m of meshes) for (const pr of m.primitives || []) { const mt = J.materials && J.materials[pr.material], t = mt && mt.pbrMetallicRoughness && mt.pbrMetallicRoughness.baseColorTexture;
        const im = t && J.textures[t.index] && J.images[J.textures[t.index].source], bv = im && J.bufferViews[im.bufferView];
        if (bv && (!best || bv.byteLength > best.bv.byteLength)) best = { bv, type: im.mimeType || 'image/png' }; }
      return best ? new Blob([new Uint8Array(buf, bin + (best.bv.byteOffset || 0), best.bv.byteLength)], { type: best.type }) : null;
    }
    const shrink = async blob => { const bm = await createImageBitmap(blob, { resizeWidth: 256, resizeHeight: 256, resizeQuality: 'medium' });
      const cv = document.createElement('canvas'); cv.width = cv.height = 256; cv.getContext('2d').drawImage(bm, 0, 0); bm.close && bm.close();
      return new Promise(res => cv.toBlob(res, 'image/webp', .85)); };
    const DAY = 864e5;
    function discURL(k) {
      if (DISC.has(k)) return DISC.get(k);
      let d = null; try { d = discFor(k); } catch (e) { }
      if (!d) return Promise.resolve(null);
      if (k.startsWith('dig:') && !st.store) return Promise.resolve(null); /* the store list isn't in yet: ask again later, don't remember "none" */
      const K = d.kit, src = K && K.base && (K.keys || []).includes('disc') ? K.base + 'disc' : null;
      const LS = 'tvdisc:' + k; let kept = null; try { kept = JSON.parse(localStorage.getItem(LS) || 'null'); } catch (e) { }
      if (kept && Date.now() - kept.t < (kept.u ? 7 : 1) * DAY) { const p = Promise.resolve(kept.u || null); DISC.set(k, p); return p; }
      const model = !src && typeof d.model === 'function' ? d.model : null;
      if (!src && !model) return Promise.resolve(null);
      const p = discQ = discQ.then(async () => { /* one at a time: the TV stays responsive */
        let blob;
        if (src) { const r = await fetch(src); if (!r.ok) throw new Error('HTTP ' + r.status); blob = await r.blob(); }
        else { const u = await model(); if (!u) return null; blob = await glbDisc(u); if (!blob) throw new Error('no disc in the model'); }
        const small = await shrink(blob);
        const du = await new Promise(res => { const f = new FileReader(); f.onload = () => res(f.result); f.readAsDataURL(small); });
        try { localStorage.setItem(LS, JSON.stringify({ u: du, t: Date.now() })); } catch (e) { }
        return du; }).catch(e => { console.warn('tv disc', k, e); try { localStorage.setItem(LS, JSON.stringify({ u: '', t: Date.now() })); } catch (x) { } return null; }); /* no disc in it: not asked again for a day */
      DISC.set(k, p); return p;
    }
    function discOn(el, k) { if (!el || !k) return; discURL(k).then(u => { if (u && el.isConnected) { el.style.setProperty('--disc', "url('" + u + "')"); el.classList.add('img'); } }); }

    /* Library: the other discs dim while one is picked */
    /* the Albums / Projects chips change on OK only (owner: they're toggles; the one that's on, pressed again, shows all discs) */
    document.addEventListener('focusin', () => { const c = cd(); if (c) c.classList.toggle('tv-dim', grid() && !!(document.activeElement && document.activeElement.closest && document.activeElement.closest('#cd .cdg-i'))); });

    /* opening a disc from the Library (owner: "think gamecube start up intro"): the disc flies to the middle spinning, turns into the Compass mark,
       which grows over the screen; the player opens underneath and shows when it clears. Any key skips it. */
    let pass = null, skip = null;
    document.addEventListener('click', e => { const b = e.target.closest && e.target.closest('#cd .cdg-i[data-cdk]'); if (!b || b === pass || !grid() || document.getElementById('tvintro')) return;
      e.preventDefault(); e.stopPropagation(); intro(b); }, true);
    function intro(b) {
      const src = b.querySelector('.tv-disc, .jc-rec, .jc') || b, r = src.getBoundingClientRect(), a = b.querySelector('.jc-art'), art = a && a.style.backgroundImage;
      const o = document.createElement('div'); o.id = 'tvintro';
      o.innerHTML = '<i class="tvi-bg"></i><div class="tvi-spin"><i class="tvi-face"' + (art ? ' style="--art:' + art.replace(/"/g, "'") + '"' : '') + '></i><i class="tvi-logo"></i></div>';
      document.body.appendChild(o);
      const td = b.querySelector('.tv-disc.img'); if (td) { const f = o.querySelector('.tvi-face'); f.style.setProperty('--disc', td.style.getPropertyValue('--disc')); f.classList.add('img'); }
      const sp = o.querySelector('.tvi-spin'), D = sp.getBoundingClientRect().width || 1, dx = r.left + r.width / 2 - innerWidth / 2, dy = r.top + r.height / 2 - innerHeight / 2, s0 = r.width / D;
      const T = 1150, opts = (d, x) => Object.assign({ duration: d, fill: 'forwards', easing: 'cubic-bezier(.3,.7,.2,1)' }, x || {});
      const anims = [
        o.querySelector('.tvi-bg').animate([{ opacity: 0 }, { opacity: 1 }], opts(380, { easing: 'ease-out' })),
        sp.animate([
          { transform: 'translate(' + dx + 'px,' + dy + 'px) scale(' + s0 + ') rotate(0deg)' },
          { offset: .42, transform: 'translate(0,0) scale(' + (1 / 3) + ') rotate(420deg)' },
          { offset: .72, transform: 'translate(0,0) scale(' + (1.05 / 3) + ') rotate(760deg)' },
          { transform: 'translate(0,0) scale(4) rotate(1060deg)', easing: 'ease-in' }], opts(T, { easing: 'linear' })),
        o.querySelector('.tvi-face').animate([{ opacity: 1 }, { offset: .42, opacity: 1 }, { offset: .64, opacity: 0 }, { opacity: 0 }], opts(T, { easing: 'linear' })),
        o.querySelector('.tvi-logo').animate([{ opacity: 0 }, { offset: .46, opacity: 0 }, { offset: .66, opacity: 1 }, { opacity: 1 }], opts(T, { easing: 'linear' }))];
      /* the screen is covered: open the player underneath, so the case loads during the intro */
      const open = setTimeout(() => { pass = b; try { b.click(); } finally { pass = null; } }, 360);
      let done = false;
      const end = () => { if (done) return; done = true; skip = null; clearTimeout(open); if (grid()) { pass = b; try { b.click(); } finally { pass = null; } }
        const f = o.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 320, fill: 'forwards' }); f.onfinish = () => o.remove(); setTimeout(() => o.remove(), 600); };
      skip = end; setTimeout(end, T);
    }

    /* speed: with the 3D case on screen the TV draws it at 30 frames a second, leaving time for the remote */
    const raf0 = window.requestAnimationFrame.bind(window); let odd = false;
    window.requestAnimationFrame = cb => raf0(function f(t) { if (H.classList.contains('tv-cd') && player() && !document.getElementById('tvintro') && (odd = !odd)) return raf0(f); cb(t); });

    /* the player, laid out like the desktop's (owner): the case in the middle, CD / Vinyl above it; at the top right the title between the
       disc arrows, with "artist · N songs"; under it a card with the play keys, the time line and the songs */
    function layout(c, t) {
      if (c.querySelector('.tv-side')) return;
      const side = document.createElement('div'), head = document.createElement('div'), card = document.createElement('div');
      side.className = 'tv-side'; head.className = 'tv-head'; card.className = 'tv-card';
      const pv = c.querySelector('#dprev'), nx = c.querySelector('#dnext');
      if (pv) head.appendChild(pv); head.appendChild(t); if (nx) head.appendChild(nx);
      const sub = t.querySelector('span + span'); if (sub && typeof cdD !== 'undefined' && cdD) { const n = (cdD.songs || []).length; sub.textContent = (cdD.artist ? cdD.artist + ' · ' : '') + n + (n === 1 ? ' song' : ' songs'); }
      const cc = c.querySelector(':scope > .cdc'), list = c.querySelector('#cdlist');
      if (cc) card.appendChild(cc); if (list) card.appendChild(list);
      /* owner: two dots under the card show which one you're on: the playback island, then the song list (the three-lines key switches) */
      const dots = document.createElement('div'); dots.className = 'tv-dots'; dots.innerHTML = '<i></i><i></i>';
      side.appendChild(head); side.appendChild(card); side.appendChild(dots); c.appendChild(side);
    }

    /* how the player shows the album (owner): 3D by default. The 3D / Cover / Disc island is gone (owner: "broken, remove it"); on the
       CD and Vinyl keys instead: press twice for the flat cover (twice again for 3D); hold 3 s and the disc (or the record) comes out of
       its case, hold 3 s again and it goes back in. Out stays for that disc only. */
    let outFor = ''; /* the disc that is out of its case */
    try { localStorage.removeItem('tv.disc'); if (hubView() === 'cover') hubSetView('3d'); } catch (e) { } /* owner: "by default it should be 3D" */
    const curMode = () => { try { if (cdD && outFor === cdD.key) return 'disc'; } catch (e) { } let v = '3d'; try { v = hubView(); } catch (e) { } return v === 'cover' ? 'cover' : '3d'; };
    let discOut = false; /* the drawn disc (no 3D): comes out of its drawn case (views) */
    const fmtNow = () => { const b = cd() && cd().querySelector('[data-fmt].on'); return b ? b.dataset.fmt : undefined; };
    /* owner: a disc with its full 3D kit turns; the case made from the cover only floats, its cover facing the front */
    /* a full kit is a model from the cloud; the case made from the cover says so (made) */
    const madeFor = new Map(); try { const cm0 = caseModel; caseModel = async d => { const e = await cm0(d); try { madeFor.set(d.modelKey || d.model || d.key, !!(e && e.made)); madeFor.set('last', !!(e && e.made)); } catch (x) { } return e; }; } catch (e) { }
    const kit = () => { try { if (!cdD) return false; const m = modelOf(cdD, fmtNow()); if (!m.model) return false; const k = m.modelKey || m.model || m.key; return madeFor.has(k) ? !madeFor.get(k) : false; } catch (e) { return false; } };
    let fAt = 0, fV = false; const front = () => { const t = performance.now(); if (t - fAt < 150) return fV; fAt = t; try { fV = !!cdD && !kit() && !(cdCase.isDisc && cdCase.isDisc()); } catch (e) { fV = false; } return fV; };
    let bumpOn = 0; const bump = () => { bumpOn = 1; cdRot.n++; bumpOn = 0; }; /* draw the case again (the plain case is otherwise drawn only when it moves) */
    try { const R3 = { rx: cdRot.rx, ry: cdRot.ry, n: cdRot.n }; let wasF = false;
      ['rx', 'ry', 'n'].forEach(k => Object.defineProperty(cdRot, k, { configurable: true,
        get: () => { const f = front(); if (f !== wasF) { wasF = f; R3.n++; } return f && k !== 'n' ? 0 : R3[k]; },
        set: v => { if (k === 'n' && front() && !bumpOn) return; R3[k] = v; } })); } catch (e) { }
    const flatToggle = () => { let v = '3d'; try { v = hubView(); } catch (e) { } try { hubSetView(v === 'cover' ? '3d' : 'cover'); } catch (e) { } };
    const wait = ms => new Promise(r => setTimeout(r, ms));
    const ease = k => k < .5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
    /* never stuck: a frame that fails, or frames that stop coming, still end it */
    const tween = (ms, fn) => new Promise(r => { let t0 = 0, done = false; const end = () => { if (!done) { done = true; try { fn(1); bump(); } catch (e) { } r(); } }; setTimeout(end, ms + 400);
      const st = t => { if (done) return; t0 = t0 || t; const k = Math.min(1, (t - t0) / ms); try { fn(ease(k)); bump(); } catch (e) { console.warn('tv tween', e && e.message); return end(); } if (k < 1) requestAnimationFrame(st); else end(); }; requestAnimationFrame(st); });
    const find3 = n => { let f = null; try { sc3 && sc3.traverse(o => { if (!f && o.name === n) f = o; }); } catch (e) { } return f; };
    const fade = (cv, to, ms) => new Promise(r => { if (!cv || !cv.animate) return r(); setTimeout(r, ms + 300); const a = cv.animate([{ opacity: to ? 0 : 1 }, { opacity: to ? 1 : 0 }], { duration: ms, fill: 'forwards' }); a.onfinish = () => { r(); setTimeout(() => a.cancel(), 50); }; });
    /* where the CD sits when it has come out of the open case: to the right of it and a little towards you */
    const outAt = dObj => { const V = THREE.Vector3, box = new THREE.Box3().setFromObject(dObj), w = box.getSize(new V()).x, wp = dObj.getWorldPosition(new V());
      return dObj.parent.worldToLocal(wp.add(new V(w * .78, 0, w * .12))); };
    let moving = false;
    /* the CD: the lid swings open, the disc slides out of the tray, then it turns on its own, centred; back: the reverse */
    window.__tvOut = () => outToggle(); /* the tests */
    async function cdOut(c, cv, on) { const o = document.getElementById('cdopen'), dB = document.getElementById('cddisc');
      if (on) { if (!(cdCase.isOpen && cdCase.isOpen())) o.click(); await wait(950); const dObj = find3('Disc');
        if (dObj && dB && !dB.hidden) { const p0 = dObj.position.clone(), p1 = outAt(dObj); await tween(900, k => dObj.position.lerpVectors(p0, p1, k));
          await fade(cv, 0, 220); dObj.position.copy(p0); dB.click(); await wait(80); await fade(cv, 1, 380); } return; }
      if (cdCase.isDisc && cdCase.isDisc()) { await fade(cv, 0, 220); dB.click(); const dObj = find3('Disc'); let p0 = null, p1 = null;
        if (dObj) { p0 = dObj.position.clone(); p1 = outAt(dObj); dObj.position.copy(p1); } o.click(); bump(); await fade(cv, 1, 300); await wait(700);
        if (dObj) await tween(900, k => dObj.position.lerpVectors(p1, p0, k)); await wait(150); }
      if (cdCase.isOpen && cdCase.isOpen()) o.click(); }
    async function outToggle() { const c = cd(); if (!c || !player() || moving || typeof cdD === 'undefined' || !cdD) return; moving = true;
      const on = outFor !== cdD.key; outFor = on ? cdD.key : ''; const cv = c.querySelector(':scope > canvas.cd3d');
      try { if (c.classList.contains('tv3d') && cv && cdCase.toggle) { const vin = fmtNow() === 'vinyl', dB = document.getElementById('cddisc');
          if (vin || !dB || dB.hidden) { const o = document.getElementById('cdopen'); if (!!(cdCase.isOpen && cdCase.isOpen()) !== on) o.click(); await wait(2200); } /* a record: the page's own slide out of the jacket */
          else await cdOut(c, cv, on); }
        else { discOut = on; views(c); } } catch (e) { console.warn('tv out', e); }
      moving = false; }
    /* the CD and Vinyl keys: a double press, or a 3 s hold (remote: OK held; touch or mouse: pressed and held) */
    { let last = { k: '', t: 0 }, hT = 0, held = false, hb = null;
      const isF = b => !!(b && b.matches && b.matches('#cd [data-fmt]'));
      const stop = () => { clearTimeout(hT); hT = 0; if (hb) hb.classList.remove('tv-hold'); hb = null; setTimeout(() => { held = false; }, 60); };
      const go = b => { stop(); held = false; hb = b; b.classList.add('tv-hold'); hT = setTimeout(() => { held = true; if (hb) hb.classList.remove('tv-hold'); last.k = ''; outToggle(); }, 3000); };
      addEventListener('keydown', e => { if (!(e.key === 'Enter' || e.key === ' ')) return; const b = document.activeElement; if (!isF(b)) return;
        if (e.repeat || hT || held) { e.preventDefault(); e.stopImmediatePropagation(); return; } /* a held key doesn't press it again */
        go(b); }, true);
      addEventListener('keyup', e => { if (e.key === 'Enter' || e.key === ' ') stop(); }, true);
      addEventListener('pointerdown', e => { const b = e.target.closest && e.target.closest('#cd [data-fmt]'); if (b) go(b); }, true);
      ['pointerup', 'pointercancel'].forEach(ev => addEventListener(ev, stop, true));
      addEventListener('click', e => { const b = e.target.closest && e.target.closest('#cd [data-fmt]'); if (!b) return;
        if (held) { e.preventDefault(); e.stopImmediatePropagation(); return; }
        const now = performance.now(), k = b.dataset.fmt;
        if (last.k === k && now - last.t < 500) { last.k = ''; e.preventDefault(); e.stopImmediatePropagation(); was = '[data-fmt="' + k + '"]'; flatToggle(); return; }
        last = { k, t: now }; }, true); }
    /* owner: "make sure it's all loaded beforehand". The 3D library, the cases (with the full kit) and the covers of this disc and the
       ones either side are fetched ahead, so the next case is ready when you get there */
    /* owner: "laggy". Unpacking a 3D model freezes a Fire Stick for a moment, so only the next disc's model is fetched ahead, and only
       once the remote has been still for 4 s and the current case is up; covers either side are fetched too (cheap) */
    const warmed = new Set(); let lastKey = performance.now();
    addEventListener('keydown', () => { lastKey = performance.now(); }, true);
    function warm() { try { if (performance.now() - lastKey < 4000) return; const L = discs(); if (!L || !L.length) return; let i = L.findIndex(x => typeof cdD !== 'undefined' && cdD && x.key === cdD.key); if (i < 0) return;
        const c = cd(); if (!c || !c.classList.contains('tv3d')) return;
        [1, -1].forEach(j => { const d = L[(i + j + L.length) % L.length]; if (!d) return; const a = (/url\(["']?(.*?)["']?\)/.exec(d.art || '') || [])[1]; if (a && !warmed.has('a' + a)) { warmed.add('a' + a); const im = new Image(); im.decoding = 'async'; im.src = a; } });
        const d = L[(i + 1) % L.length]; if (d && !warmed.has(d.key)) { warmed.add(d.key); try { const m = modelOf(d); if (m.model && typeof caseModel === 'function') setTimeout(() => caseModel(m).catch(() => { }), 0); } catch (e) { } } } catch (e) { } }
    setInterval(() => { if (player()) warm(); }, 2500);
    setTimeout(() => { try { if (typeof loadThree === 'function') loadThree().catch(() => { }); } catch (e) { } }, 4000); /* the 3D library, once, while the Library is up: the first disc then opens in 3D straight away */
    setInterval(() => { const cv = document.querySelector('#cd > canvas.cd3d'); if (cv && !cv.__tvOk) reveal(cv); }, 300);
    function views(c) {
      if (!player()) return; const m = curMode();
      { const bx = c.querySelector(':scope > #tvmodes'); if (bx) bx.remove(); }
      { const g = c.querySelector(':scope > .cdfmt.tv-one'); if (g) g.remove(); } /* owner: no vinyl, no CD key */
      const disc = m === 'disc' && (c.classList.contains('tvflat') || (typeof cdD !== 'undefined' && !!cdD && c.dataset.nogl === cdD.key)); c.classList.toggle('tv-discv', disc);
      /* vinyl (owner): while the 3D record loads, and in Cover, the simple vinyl (the jacket with the record peeking out), not a CD case */
      { const fb = c.querySelector('[data-fmt].on'), vin = !disc && !!(fb && fb.dataset.fmt === 'vinyl'); c.classList.toggle('tv-vinf', vin); let vv = c.querySelector(':scope > .tvvin');
        if (!vin) { if (vv) vv.remove(); } else if (!vv && typeof cdD !== 'undefined' && cdD) { vv = document.createElement('i'); vv.className = 'tvvin';
          const a0 = (/url\([^)]*\)/.exec(cdD.art || '') || [''])[0]; if (a0) vv.style.setProperty('--art', a0.replace(/"/g, "'")); vv.innerHTML = '<i class="tvv-rec"></i><i class="tvv-jk"></i>'; c.appendChild(vv); align(); setTimeout(align, 120); } }
      let dv = c.querySelector(':scope > .tvdv'); if (!disc) { if (dv) dv.remove(); return; }
      const d = typeof cdD !== 'undefined' && cdD; if (!d) return; const fb = c.querySelector('[data-fmt].on'), vin = !!(fb && fb.dataset.fmt === 'vinyl');
      const key = d.key + (vin ? ':v' : ''); if (dv && dv.dataset.k === key) return; if (dv) dv.remove();
      dv = document.createElement('i'); dv.className = 'tvdv ' + (vin ? 'rec' : 'tvdv-cd'); dv.dataset.k = key; dv.innerHTML = '<i class="tvdv-edge"></i><i class="tvdv-face"></i>';
      const artBg = (/url\([^)]*\)/.exec(d.art || '') || [''])[0]; if (artBg) dv.style.setProperty('--art', artBg.replace(/"/g, "'")); /* inherited by the face */
      c.appendChild(dv); if (!vin) discOn(dv.querySelector('.tvdv-face'), d.key); spin(); align(); setTimeout(align, 120); discGo();
      if (discOut) { discOut = false; outOfCase(c, dv, vin, artBg); } }
    /* owner: switching to Disc, the case opens, the disc comes out, the case goes and the disc takes its place
       (a record slides out of its jacket) */
    function outOfCase(c, dv, vin, art) {
      const b = c.querySelector(':scope > .case'); if (!b || !dv.animate) return; const r = b.getBoundingClientRect(), cr = c.getBoundingClientRect(); if (!r.height) return;
      const h = r.height, w = vin ? h : h * 1.1, x = r.left - cr.left + r.width / 2 - w / 2, y = r.top - cr.top + r.height / 2 - h / 2;
      const mk = cls => { const e = document.createElement('i'); e.className = 'tvout ' + cls; Object.assign(e.style, { left: x + 'px', top: y + 'px', width: w + 'px', height: h + 'px' }); if (art) e.style.setProperty('--art', art.replace(/"/g, "'")); c.appendChild(e); return e; };
      const T = 1500, o = { duration: T, easing: 'cubic-bezier(.45,.05,.25,1)', fill: 'both' };
      const gone = [{ opacity: 1 }, { offset: .5, opacity: 1 }, { offset: .78, opacity: 0 }, { opacity: 0 }];
      if (vin) { const jk = mk('tvo-jk');
        jk.animate(gone, o);
        dv.animate([{ translate: '0 0', scale: .97, zIndex: 0 }, { offset: .45, translate: (w * .62) + 'px 0', scale: .97 }, { offset: .6, translate: (w * .62) + 'px 0', scale: 1, zIndex: 3 }, { translate: '0 0', scale: 1, zIndex: 3 }], o);
        setTimeout(() => jk.remove(), T + 50); return; }
      const tray = mk('tvo-tray'), lid = mk('tvo-lid');
      lid.animate([{ transform: 'perspective(1200px) rotateY(0deg)', opacity: 1 }, { offset: .3, transform: 'perspective(1200px) rotateY(-118deg)', opacity: 1 }, { offset: .55, transform: 'perspective(1200px) rotateY(-118deg)', opacity: 1 }, { offset: .78, transform: 'perspective(1200px) rotateY(-118deg)', opacity: 0 }, { transform: 'perspective(1200px) rotateY(-118deg)', opacity: 0 }], o);
      tray.animate(gone, o);
      dv.animate([{ scale: .9, translate: '0 0' }, { offset: .3, scale: .9, translate: '0 0' }, { offset: .55, scale: 1.08, translate: '0 -4%' }, { scale: 1, translate: '0 0' }], o);
      setTimeout(() => { tray.remove(); lid.remove(); }, T + 50); }
    /* the disc and the simple vinyl sit exactly where the case is */
    const align = () => { const c = cd(); if (!c) return; const b = c.querySelector(':scope > .case'); if (!b) return; const r = b.getBoundingClientRect(), cr = c.getBoundingClientRect(); if (!r.height) return;
      c.querySelectorAll(':scope > .tvdv, :scope > .tvvin').forEach(el => { const h = r.height, w = el.classList.contains('tvdv') ? h : h * 1.45;
        el.style.left = (r.left - cr.left + r.width / 2 - w / 2) + 'px'; el.style.top = (r.top - cr.top + r.height / 2 - h / 2) + 'px'; el.style.height = h + 'px'; el.style.width = w + 'px'; }); };
    /* the disc (owner): tilted in 3D and turning slowly while it plays; paused, it turns on to its upright position and lies flat, so the art
       reads the right way (it eases there, no snap) */
    let ang = 0, tilt = 0, spinOn = false, lastT = 0;
    function discLoop(t) { const dv = document.querySelector('#cd > .tvdv'); if (!dv) { spinOn = false; return; }
      const dt = Math.min(.1, lastT ? (t - lastT) / 1000 : 0); lastT = t; const play = cd().classList.contains('tv-spin'), rec = dv.classList.contains('rec');
      if (play) { ang = (ang + dt * (rec ? 90 : 40)) % 360; tilt += (24 - tilt) * Math.min(1, dt * 2.5); }
      else { const left = (360 - ang) % 360; if (left > .3) ang = (ang + Math.max(.4, left * Math.min(1, dt * 2.2))) % 360; else ang = 0; tilt += (0 - tilt) * Math.min(1, dt * 2.5); }
      if (!play && ang === 0 && Math.abs(tilt) < .05) { tilt = 0; spinOn = false; dv.style.transform = 'perspective(1100px) rotateX(0deg)'; dv.querySelector('.tvdv-face').style.transform = 'rotate(0deg)'; return; } /* at rest: no more frames */
      dv.style.transform = 'perspective(1100px) rotateX(' + tilt.toFixed(2) + 'deg)'; dv.querySelector('.tvdv-face').style.transform = 'rotate(' + ang.toFixed(2) + 'deg)'; /* it turns in its own plane, as in a disc player; the tilt only shows it in 3D */
      requestAnimationFrame(discLoop); }
    const discGo = () => { if (!spinOn) { spinOn = true; lastT = 0; requestAnimationFrame(discLoop); } };
    addEventListener('resize', () => setTimeout(align, 60));
    const spin = () => { const c = cd(); if (c) c.classList.toggle('tv-spin', !A.paused && Q.i >= 0 && typeof cdD !== 'undefined' && !!cdD && Q.rel === cdD.rel); if (c && c.querySelector(':scope > .tvdv')) discGo(); };
    ['play', 'pause', 'ended', 'loadstart'].forEach(ev => A.addEventListener(ev, () => setTimeout(spin, 30)));
    /* owner: "the spinning randomly stops". A rebuilt player (new disc, Disc / Cover / 3D) lost the "playing" mark until the next
       play or pause: it's set again whenever the player changes, and checked every second */
    new MutationObserver(() => setTimeout(spin, 30)).observe(cd(), { childList: true, attributes: true, attributeFilter: ['class'] });
    setInterval(() => { if (player()) spin(); }, 1000);
    /* owner: "fix spin as it keeps stopping". The page's own turn switches off now and then; when the 3D case hasn't moved for a
       moment (and isn't open or showing its disc), the TV turns it itself, slowly */
    { let myN = -1, still = 0, t0 = 0;
      const turn = t => { requestAnimationFrame(turn); const dt = t0 ? Math.min(.1, (t - t0) / 1000) : 0; t0 = t;
        const c = cd(); if (!c || !player() || !c.classList.contains('tv3d') || typeof cdRot === 'undefined') { still = 0; return; }
        let busy = false; try { busy = !!((cdCase.isOpen && cdCase.isOpen()) || (cdCase.isDisc && cdCase.isDisc())); } catch (e) { }
        if (busy || front()) { still = 0; myN = cdRot.n; return; }
        if (cdRot.n !== myN) { still = 0; myN = cdRot.n; return; } /* the page is turning it */
        if (++still < 20) return;
        cdRot.ry += dt * 15; cdRot.n++; myN = cdRot.n; };
      requestAnimationFrame(turn); }

    /* Library speed (owner: "app is laggiest in library ... lower resolution images"): every tile's cover is shrunk once to 160 px and
       kept, so the grid paints small pictures instead of full covers; one at a time, the remote stays quick */
    const THUMB = new Map(), THUMBOK = new Map(); let thumbQ = Promise.resolve();
    function thumb(url) {
      if (THUMB.has(url)) return THUMB.get(url);
      const p = thumbQ = thumbQ.then(async () => { const r = await fetch(url); if (!r.ok) throw new Error('HTTP ' + r.status);
        const bm = await createImageBitmap(await r.blob(), { resizeWidth: 160, resizeHeight: 160, resizeQuality: 'medium' });
        const cv = document.createElement('canvas'); cv.width = cv.height = 160; cv.getContext('2d').drawImage(bm, 0, 0); bm.close && bm.close();
        const u = URL.createObjectURL(await new Promise(res => cv.toBlob(res, 'image/webp', .8))); THUMBOK.set(url, u); return u; }).catch(() => null);
      THUMB.set(url, p); return p;
    }
    const artOf = el => { const m = /url\(["']?(.*?)["']?\)/.exec(el.style.backgroundImage || ''); return m && !m[1].startsWith('blob:') ? m[1] : null; };
    function smalls() { const c = cd(); if (!c || !grid()) return;
      c.querySelectorAll('.cdg-i .jc-art, .cdg-i .jc-lab, .cdg-i .tv-disc').forEach(el => {
        const st0 = el.classList.contains('tv-disc') ? el.style.getPropertyValue('--art') : null;
        const u = st0 != null ? (/url\(["']?(.*?)["']?\)/.exec(st0) || [])[1] : artOf(el); if (!u || u.startsWith('blob:')) return;
        const put = s => { if (!s || !el.isConnected) return; if (st0 != null) el.style.setProperty('--art', "url('" + s + "')"); else el.style.backgroundImage = "url('" + s + "')"; };
        if (THUMBOK.has(u)) put(THUMBOK.get(u)); else thumb(u).then(put); }); }
    new MutationObserver(() => smalls()).observe(cd(), { childList: true, subtree: true });

    /* the mini player (owner: "a dynamic island player that travels outside the music player screen during playback ... dock to the bottom
       right", in the theme's colours, see-through): away from the player while a song is on, a pill at the bottom right with the cover,
       the song, the artist, back / play / next and the time line. It grows out of the player when you leave it. */
    const mini = document.createElement('div'); mini.id = 'tvmini';
    mini.innerHTML = '<i class="tvm-art"></i><div class="tvm-t"><b></b><small></small></div><button class="tvm-b" data-m="prev" aria-label="Previous">' + (I.prev || '') + '</button><button class="tvm-b tvm-pp" data-m="pp" aria-label="Play or pause"></button><button class="tvm-b" data-m="next" aria-label="Next">' + (I.next || '') + '</button><span class="tvm-bar"><i></i></span>';
    document.body.appendChild(mini);
    /* owner: pressing the island itself (its cover and song name) takes you to the playing album on the player */
    { const t = mini.querySelector('.tvm-t'); if (t) { t.tabIndex = 0; t.setAttribute('role', 'button'); t.setAttribute('aria-label', 'Open the playing album'); } }
    const toPlaying = () => { let d = null; try { d = discs().find(x => x.rel === Q.rel); } catch (e) { } if (!d) return; tab = 'cd'; paintTabs(); try { openCD(d); } catch (e) { } setTimeout(() => { const pp = document.getElementById('cdpp'); if (pp) pp.focus(); }, 400); };
    mini.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.classList && e.target.classList.contains('tvm-t')) { e.preventDefault(); toPlaying(); } });
    mini.addEventListener('click', e => { const b = e.target.closest('[data-m]'); if (!b) { if (e.target.closest('.tvm-t, .tvm-art')) toPlaying(); return; } const m = b.dataset.m;
      if (m === 'pp') (A.paused ? A.play() : A.pause()); else if (m === 'prev') (A.currentTime > 3 ? (A.currentTime = 0) : playAt(Q.i - 1)); else playAt(Q.i + 1); miniPaint(); });
    let miniArt = '';
    function miniPaint() {
      /* also on the player when it shows another album than the one playing (owner: after the disc arrows, bring up the island) */
      const on = Q.i >= 0 && !!Q.list[Q.i] && (!player() || !(typeof cdD !== 'undefined' && cdD && Q.rel === cdD.rel)) && !idleOn && !document.getElementById('tvintro');
      mini.classList.toggle('dock', !player()); /* owner: docked in the bottom-right corner off the player; on the player (another album shown) it sits at the bottom middle */
      if (on !== mini.classList.contains('on')) { mini.classList.toggle('on', on); if (!on && mini.contains(document.activeElement)) focusFirst(scope()); }
      if (!on) return;
      mini.querySelector('b').textContent = nowName(); mini.querySelector('small').textContent = (Q.t && Q.t.artist) || '';
      const pp = mini.querySelector('.tvm-pp'), want = A.paused ? 'play' : 'pause'; if (pp.dataset.s !== want) { pp.dataset.s = want; pp.innerHTML = (A.paused ? I.play : I.pause) || ''; }
      const u = Q.t && Q.t.cover; if (u && u !== miniArt) { miniArt = u; const a = mini.querySelector('.tvm-art'); a.style.backgroundImage = "url('" + u + "')"; thumb(u).then(s => { if (s && miniArt === u) a.style.backgroundImage = "url('" + s + "')"; }); }
      mini.querySelector('.tvm-bar i').style.transform = 'scaleX(' + (A.duration ? Math.min(1, A.currentTime / A.duration) : 0) + ')';
    }
    ['play', 'pause', 'loadstart', 'ended'].forEach(ev => A.addEventListener(ev, () => setTimeout(miniPaint, 30)));
    setInterval(miniPaint, 1000);
    new MutationObserver(() => setTimeout(miniPaint, 0)).observe(cd(), { attributes: true, attributeFilter: ['hidden', 'class'], childList: true });

    /* featured artists in song titles (owner: "Song (featuring Name)"), from the project's track; titles that already say it stay as they are */
    const trackOf = x => { try { return x && x.id && ((st.cloud && st.cloud.tracks) || []).find(t => t.id === x.id); } catch (e) { return null; } };
    const ft = (name, t) => { const F = t && !t.featInTitle && Array.isArray(t.features) ? t.features.filter(Boolean) : []; return F.length && !/\b(feat\.?|ft\.|featuring)\b/i.test(name || '') ? name + ' (featuring ' + F.join(', ') + ')' : name || ''; };
    const nowName = () => Q.i >= 0 && Q.list[Q.i] ? ft(Q.list[Q.i].n, trackOf(Q.list[Q.i])) : '';
    const here = () => typeof cdD !== 'undefined' && !!cdD && Q.rel === cdD.rel && Q.i >= 0;
    /* under the album's name and song count: the song playing, in bold, with moving bars while it plays (owner) */
    function nowLine() { const c = cd(); const h = c && c.querySelector('.tv-head .tv-title'); if (!h) return; let n = h.querySelector('.tv-now');
      if (!here()) { if (n) n.remove(); return; }
      if (!n) { n = document.createElement('span'); n.className = 'tv-now'; n.innerHTML = '<i class="tv-wave"><i></i><i></i><i></i><i></i></i><b></b>'; h.appendChild(n); }
      n.querySelector('b').textContent = nowName(); n.classList.toggle('on', !A.paused); }
    /* the songs in the list get their featured artists too (projects) */
    function listNames() { const l = document.getElementById('cdlist'); if (!l || typeof cdD === 'undefined' || !cdD || !String(cdD.key).startsWith('col:')) return;
      let T = []; try { T = colTracks(colOf(cdD.key.slice(4))); } catch (e) { return; }
      l.querySelectorAll('li').forEach((li, i) => { const b = li.querySelector('button'), t = T[i]; if (!b || !t || b.dataset.ft) return; const w = [...b.childNodes].find(n => n.nodeType === 3 && n.textContent.trim()) || b.querySelector('b, span:last-child');
        if (w && w.textContent.trim() === (t.title || '').trim()) { w.textContent = ft(t.title, t); b.dataset.ft = 1; }
        const sec = +(t.dur || t.duration || 0); if (sec > 0 && !b.querySelector('.tv-dur')) b.insertAdjacentHTML('beforeend', '<em class="tv-dur">' + mmss(sec) + '</em>'); }); }
    ['play', 'pause', 'loadstart', 'ended'].forEach(ev => A.addEventListener(ev, () => setTimeout(() => { nowLine(); listNames(); }, 40)));

    /* the idle screen (owner): 15 s without the remote on the player, only the case stays, with the album above it and the song and its
       time below; any key brings the player back (that key does nothing else) */
    const idle = document.createElement('div'); idle.id = 'tvidle'; idle.innerHTML = '<div class="tvi-top"><b></b><span></span></div><div class="tvi-bot"><b></b><span></span></div>'; document.body.appendChild(idle);
    let idleT = 0, idleOn = false;
    const mmss = x => { x = Math.max(0, Math.floor(x || 0)); return Math.floor(x / 60) + ':' + String(x % 60).padStart(2, '0'); };
    function idlePaint() { if (!idleOn) return; const d = typeof cdD !== 'undefined' && cdD; const here = d && Q.rel === d.rel && Q.i >= 0;
      idle.querySelector('.tvi-top b').textContent = d ? d.title : ''; idle.querySelector('.tvi-top span').textContent = d ? d.artist || '' : '';
      idle.querySelector('.tvi-bot b').textContent = here ? nowName() || (d.songs || [])[Q.i] || '' : '';
      idle.querySelector('.tvi-bot span').textContent = here ? mmss(A.currentTime) + ' / ' + mmss(A.duration) : ''; }
    /* the idle screen's backdrop comes from the playing album's cover (owner), darkened so the white words stay readable */
    let idleKey = '';
    async function idleTint() { if (H.dataset.skin !== 'crystal') return; /* Crystal only (owner); the other themes keep their own */ const u = Q.t && Q.t.cover; if (!u || u === idleKey) return; idleKey = u;
      try { const bmp = await createImageBitmap(await (await fetch(u)).blob(), { resizeWidth: 24, resizeHeight: 24 });
        const k = document.createElement('canvas'); k.width = k.height = 24; const x = k.getContext('2d'); x.drawImage(bmp, 0, 0, 24, 24); bmp.close && bmp.close();
        const px = x.getImageData(0, 0, 24, 24).data, all = [];
        for (let i = 0; i < px.length; i += 4) { const c = [px[i], px[i + 1], px[i + 2]], mx = Math.max(...c), mn = Math.min(...c); all.push({ c, s: mx ? (mx - mn) / mx : 0, v: mx }); }
        const avg = all.reduce((a, p) => a.map((v, i) => v + p.c[i] / all.length), [0, 0, 0]), vivid = all.filter(p => p.v > 40).sort((a, b) => b.s - a.s);
        const c1 = (vivid[0] || { c: avg }).c, c2 = (vivid.find(p => Math.hypot(p.c[0] - c1[0], p.c[1] - c1[1], p.c[2] - c1[2]) > 90) || vivid[Math.floor(vivid.length / 3)] || { c: avg }).c;
        /* every colour is pulled down until white text has at least 7:1 contrast on it */
        const dark = c => { for (let i = 0; i < 20 && (1.05 / (lum(c) + .05)) < 7; i++) c = mix(c, [0, 0, 0], .12); return c; };
        H.style.setProperty('--idlebg', 'radial-gradient(90% 80% at 15% 10%, ' + rgb(dark(c1)) + ', transparent 70%), radial-gradient(80% 70% at 90% 90%, ' + rgb(dark(c2)) + ', transparent 70%), ' + rgb(dark(mix(avg, [0, 0, 0], .3))));
      } catch (e) { idleKey = ''; } }
    function idleSet(on) { if (on) idleTint(); if (on === idleOn) return; idleOn = on; H.classList.toggle('tv-idle', on); idlePaint(); miniPaint(); setTimeout(() => dispatchEvent(new Event('resize')), 30); }
    /* the idle screen only while a song plays, and only on the player showing that album, or left alone in the Library (owner): from the
       Library the playing album opens first */
    const idleOk = () => Q.i >= 0 && !A.paused && !sheetOpen() && !si && !document.getElementById('tvintro') && ((player() && here()) || grid());
    const idleArm = () => { clearTimeout(idleT); idleT = setTimeout(() => { if (!idleOk()) return idleArm();
      if (player()) return idleSet(true);
      let d = null; try { d = discs().find(x => x.rel === Q.rel); } catch (e) { } if (!d) return idleArm();
      try { openCD(d); } catch (e) { return idleArm(); }
      setTimeout(() => { if (player() && here() && !A.paused) idleSet(true); else idleArm(); }, 1500); }, 15000); };
    /* the idle screen goes when the player stops showing the playing album */
    setInterval(() => { if (idleOn && (!player() || !here())) idleSet(false); }, 1000);
    document.addEventListener('keydown', e => { if (idleOn && !/^Media|^ $/.test(e.key)) { e.preventDefault(); e.stopImmediatePropagation(); idleSet(false); } idleArm(); }, true);
    setInterval(idlePaint, 1000); A.addEventListener('pause', idleArm); A.addEventListener('play', idleArm); A.addEventListener('loadstart', () => setTimeout(() => { idlePaint(); if (idleOn) idleTint(); }, 100)); idleArm();

    /* the Library's search sits in the top bar, after the last tab */
    const tabsEnd = () => { const b = bar.querySelector('[data-tv="cd"]'); if (b) H.style.setProperty('--tvtabs', Math.round(b.getBoundingClientRect().right + 18) + 'px'); };
    addEventListener('resize', tabsEnd); setTimeout(tabsEnd, 50); setTimeout(tabsEnd, 1000);
    paintTabs(); setTimeout(home, 300);
  }
})();
