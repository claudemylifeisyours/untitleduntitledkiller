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
    try { devQ = () => ({ dpr: 1, aa: false, tex: 1024 }); } catch (e) { }
    /* owner: light mode on the TV. The theme is yours (Settings), or localStorage tvskin */
    try { const own = themePick; themePick = () => { let k = ''; try { k = localStorage.getItem('tvskin') || ''; } catch (e) { } return k || own(); }; tonePick = () => 'light'; applyTheme(); } catch (e) { }
    try { localStorage.setItem('compass.walk', String(Date.now())); walkAuto = () => { }; walkStart = () => { }; getAppSheet = () => { }; } catch (e) { }
    /* owner: "when they're loading inside the CD player they should show a 2d cover and transition to the 3d version once loaded".
       The flat cover shows at once; the 3D canvas stays clear until its pictures are decoded and it has drawn, then fades in over it. */
    let pics = 0;
    if (window.createImageBitmap) { const cib = window.createImageBitmap.bind(window);
      window.createImageBitmap = (...a) => { pics++; const p = cib(...a); p.then(() => pics--, () => pics--); return p; }; }
    const reveal = cv => { const t0 = performance.now(); let calm = 0;
      const step = () => { if (!cv.isConnected) return; const c = cv.closest('#cd'); if (!c) return;
        calm = pics ? 0 : calm + 1; /* pictures decoded for several frames in a row, or 8 s at most */
        if ((calm > 12 && performance.now() - t0 > 500) || performance.now() - t0 > 8000) { c.classList.add('tv3d'); return; }
        requestAnimationFrame(step); };
      requestAnimationFrame(step); };
    /* a 3D case the GPU drops (context lost) falls back to the flat case instead of a blank or white box */
    document.addEventListener('webglcontextlost', e => { const cv = e.target; if (!cv || !cv.classList || !cv.classList.contains('cd3d')) return; const c = cv.closest('#cd'); cv.remove();
      if (c) { c.classList.remove('has3d', 'lt3d', 'tv3d'); const b = c.querySelector('.case'); if (b) b.style.visibility = ''; } }, true);
    const bar = document.createElement('div'); bar.id = 'tvbar'; bar.setAttribute('role', 'tablist');
    bar.innerHTML = '<span class="tv-logo" aria-label="Compass Music Player"><i></i></span>' + [['lib', 'Library'], ['cd', 'Music Player'], ['store', 'Music Store']].map(([k, n]) => '<button data-tv="' + k + '">' + n + '</button>').join('')
      + '<button data-tv="set" class="tv-set" aria-label="Settings">' + ((typeof I === 'object' && I.gear) || '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>') + '</button>'
      ;
    document.body.appendChild(bar);
    const G = { ring: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="3.4" fill="currentColor"/></svg>' };
    let tab = 'cd';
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
    const home = () => { if (!auth.currentUser) return signedOut(); signedIn();
      let L = []; try { L = discs(); } catch (e) { }
      if (L.length) { if (!player() && !grid() && tab === 'cd') go('cd'); return; }
      if (++tries < 60) setTimeout(home, 500); };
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
    const vis = el => { if (el.closest('[hidden], .tl, .cdtools, .cdtop-l')) return false; const r = el.getBoundingClientRect(); return r.width > 2 && r.height > 2 && r.bottom > 0 && r.top < innerHeight + 400 && getComputedStyle(el).visibility !== 'hidden'; };
    const scope = () => sheetOpen() ? document.getElementById('sheet') : si || (grid() || player() ? cd() : tab === 'store' ? document.getElementById('view') : null);
    function focusFirst(root) { if (!root) return; const L = [...root.querySelectorAll(FOC)].filter(vis).filter(x => !x.classList.contains('x')); const f = L.find(x => x.matches('#cdpp, [data-cdk], [data-store]')) || L[0]; if (f) { f.focus(); f.scrollIntoView({ block: 'nearest' }); } }
    function move(dir) {
      const root = scope(), cur = document.activeElement;
      const L = [...(root || document).querySelectorAll(FOC)].filter(vis).filter(x => x !== cur);
      if (!cur || cur === document.body || !(root || document).contains(cur)) { focusFirst(root); return true; }
      const a = cur.getBoundingClientRect(), ax = a.left + a.width / 2, ay = a.top + a.height / 2;
      let best = null, bs = Infinity;
      for (const el of L) { const r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2, dx = x - ax, dy = y - ay;
        const main = dir === 'left' ? -dx : dir === 'right' ? dx : dir === 'up' ? -dy : dy, side = dir === 'left' || dir === 'right' ? Math.abs(dy) : Math.abs(dx);
        if (main <= 4) continue; const s = main + side * 2.2; if (s < bs) { bs = s; best = el; } }
      if (best) { best.focus(); best.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' }); return true; }
      return false;
    }
    const inBar = () => bar.contains(document.activeElement);
    const barFocus = () => { const b = bar.querySelector('[data-tv="' + tab + '"]') || bar.querySelector('[data-tv]'); b.focus(); };
    const click = id => { const b = document.getElementById(id) || document.querySelector(id); if (b && !b.hidden) { b.click(); return true; } return false; };

    function back() {
      if (sheetOpen()) { const s = document.getElementById('sheet'); if (s) s.hidden = true; return; }
      if (inBar()) { document.activeElement.blur(); focusFirst(scope()); return; }
      if (si) { N('App', 'exitApp').catch(() => { }); return; }
      if (tab === 'store' && (st.open || st.uview || location.hash.length > 1)) { history.back(); return; }
      if (tab !== 'cd' || !player()) { go('cd'); return; }
      N('App', 'exitApp').catch(() => { });
    }
    try { C.addListener('App', 'backButton', back); } catch (e) { console.warn('tv back', e); }

    document.addEventListener('keydown', e => {
      const k = e.key, tag = (e.target && e.target.tagName) || '';
      if ((tag === 'INPUT' || tag === 'TEXTAREA') && (k === 'ArrowLeft' || k === 'ArrowRight')) return;
      const media = { MediaPlayPause: 'pp', MediaPlay: 'pp', MediaPause: 'pp', ' ': 'pp', MediaRewind: 'prev', MediaTrackPrevious: 'prev', MediaFastForward: 'next', MediaTrackNext: 'next' }[k];
      if (media) { e.preventDefault(); if (media === 'pp') { if (player()) click('cdpp'); else if (Q.i >= 0) (A.paused ? A.play() : A.pause()); } else if (media === 'prev') (A.currentTime > 3 ? (A.currentTime = 0) : playAt(Q.i - 1)); else playAt(Q.i + 1); return; }
      if (k === 'Escape' || k === 'GoBack' || k === 'BrowserBack') { e.preventDefault(); back(); return; }
      const dir = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down' }[k];
      if (inBar()) { if (dir === 'down') { e.preventDefault(); document.activeElement.blur(); focusFirst(scope()); }
        else if (dir === 'left' || dir === 'right') { e.preventDefault(); const bs = [...bar.querySelectorAll('[data-tv]')], i = bs.indexOf(document.activeElement); const n = bs[Math.max(0, Math.min(bs.length - 1, i + (dir === 'left' ? -1 : 1)))]; if (n) n.focus(); }
        return; }
      if (dir) { e.preventDefault(); if (!move(dir) && dir === 'up' && !sheetOpen() && !si) barFocus(); }
    }, true);

    /* the page's own view changes: keep the tab in step */
    const v = document.getElementById('view');
    if (v) new MutationObserver(() => { if (tab === 'store' && (!document.activeElement || document.activeElement === document.body || !document.activeElement.isConnected)) focusFirst(scope()); }).observe(v, { childList: true });
    const sh = document.getElementById('sheet'); if (sh) new MutationObserver(() => { if (!sh.hidden) setTimeout(() => { sh.querySelectorAll('button').forEach(b => { if (/desktop app/i.test(b.textContent)) b.hidden = true; }); focusFirst(sh); }, 30); }).observe(sh, { attributes: true, attributeFilter: ['hidden'] });
    new MutationObserver(() => { const now = player() ? 'cd' : grid() ? 'lib' : tab; if (now !== tab) { tab = now; paintTabs(); } }).observe(cd(), { childList: true, attributes: true, attributeFilter: ['hidden', 'class'] });
    /* the playing song is lit in the CD Player's song list */
    const lit = () => { const l = document.getElementById('cdlist'); if (!l) return; const here = typeof cdD !== 'undefined' && cdD && Q.rel === cdD.rel && Q.i >= 0;
      l.querySelectorAll('li').forEach((li, i) => { li.classList.toggle('on', here && i === Q.i); li.classList.toggle('paused', here && i === Q.i && A.paused); }); };
    ['play', 'pause', 'loadstart'].forEach(ev => A.addEventListener(ev, () => setTimeout(lit, 30)));
    /* the case gets the whole height: the page frames it between the title and the song line, which sit in the side panel on a TV */
    /* owner: "cd is way too zoomed in". The page sizes the case to the room between .cap-top and #cdcap: an invisible marker and the
       hidden song line keep that room to the middle two thirds of the screen, centred (the page measures from the top of the window). */
    let was = '';
    document.addEventListener('focusin', e => { const t = e.target; if (cd() && cd().contains(t)) was = t.id || (t.dataset.fmt ? '[data-fmt="' + t.dataset.fmt + '"]' : ''); });
    new MutationObserver(muts => { const c = cd(), t = document.querySelector('#cd > .cap-top:not(.tv-room)');
      for (const m of muts) for (const n of m.addedNodes) if (n.classList && n.classList.contains('cd3d')) reveal(n);
      if (t) { c.classList.remove('tv3d'); t.classList.remove('cap-top'); t.classList.add('tv-title'); const m = document.createElement('div'); m.className = 'cap-top tv-room'; c.appendChild(m); setTimeout(() => dispatchEvent(new Event('resize')), 50);
        /* a new disc rebuilds the screen: the ring stays on the key you pressed (the disc arrow), or goes to Play */
        if (!inBar() && !si && !sheetOpen() && player()) setTimeout(() => { const b = (was && (document.getElementById(was) || c.querySelector(was))) || document.getElementById('cdpp'); if (b && vis(b)) b.focus(); }, 60); }
      H.classList.toggle('tv-cd', player()); if (t) tint();
      seals(); setTimeout(seals, 300);
      setTimeout(lit, 30); }).observe(cd(), { childList: true });
    /* the screensaver stays away while music plays */
    const awake = () => N('CompassNative', 'keepOn', { on: !A.paused }).catch(() => { });
    ['play', 'pause', 'ended'].forEach(ev => A.addEventListener(ev, awake));
    /* the backdrop behind the player (tv.css), and a see-through 3D studio: the page gives the case a backdrop of its own (scene.background),
       which the TV drops so the case sits on the same background as the text */
    const bg = document.createElement('div'); bg.id = 'tvbg'; document.body.appendChild(bg);
    const clear3d = () => { const T = window.THREE; if (!T || !T.Scene) return setTimeout(clear3d, 50); if (T.Scene.prototype.__tv) return; T.Scene.prototype.__tv = 1;
      Object.defineProperty(T.Scene.prototype, 'background', { configurable: true, get() { return null; }, set(v) { } }); };
    /* three.js loads later, on the first disc: catch it the moment it arrives, before the first case is made */
    if (!window.THREE) try { Object.defineProperty(window, 'THREE', { configurable: true, get() { }, set(v) { delete window.THREE; window.THREE = v; setTimeout(clear3d, 0); } }); } catch (e) { }
    clear3d();
    new MutationObserver(() => H.classList.toggle('tv-cd', player())).observe(cd(), { attributes: true, attributeFilter: ['hidden', 'class'] });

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
      c.querySelectorAll('.cdg-i[data-cdk]').forEach(b => { if (!b.querySelector('.tv-vs') && isVer(b.dataset.cdk)) b.insertAdjacentHTML('beforeend', '<i class="tv-vs" title="Verified">' + SEAL() + '</i>'); }); }
    new MutationObserver(seals).observe(cd(), { childList: true, subtree: false });

    paintTabs(); setTimeout(home, 300);
  }
})();
