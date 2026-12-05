/* Runs before the page script, inside the iPhone app (see scripts/build-www.mjs).
   CMP_ORIGIN: the Compass server (the page builds share links, covers and sockets from it). CMP_LOCAL: the app's own files.
   CMPN marks the native app. History entries stay on the app's own page even though <base> points at the server. */
var CMP_ORIGIN = window.CMP_CFG.api;
var CMP_HOST = CMP_ORIGIN.replace(/^https?:\/\//, '');
var CMP_LOCAL = location.href.replace(/[?#].*$/, '').replace(/[^/]*$/, '');
var CMPN = { cfg: window.CMP_CFG };
(function () {
  ['pushState', 'replaceState'].forEach(function (k) {
    var f = History.prototype[k];
    History.prototype[k] = function (s, t, u) {
      if (u != null && u !== '') { try { var p = new URL(String(u), location.href); u = p.origin === location.origin ? p.href : location.href.replace(/#.*$/, '') + p.hash; } catch (e) { } }
      return f.call(this, s, t, u);
    };
  });
  /* offline start: the library, owned albums and cloud info answered last time are kept per account; with no connection the app
     answers from them, so Library opens and saved songs play (offline copies are files in app storage, see native.js) */
  var KEEP = /\/v1\/(cloud\/library|cloud|tokens|me\/profile|cloud\/settings)$/;
  var who = function (h) { try { var t = String(h || '').replace(/^Bearer\s+/, ''); if (/^dev:/.test(t)) return t.split(':')[1]; var p = JSON.parse(atob(t.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))); return p.user_id || p.sub || ''; } catch (e) { return ''; } };
  var f0 = window.fetch.bind(window);
  window.fetch = function (input, init) {
    var url, method, auth;
    try { url = new URL(typeof input === 'string' ? input : input.url, document.baseURI); method = String((init && init.method) || (input && input.method) || 'GET').toUpperCase();
      var h = (init && init.headers) || (input && input.headers) || {}; auth = typeof h.get === 'function' ? h.get('Authorization') : (h.Authorization || h.authorization); } catch (e) { return f0(input, init); }
    if (method !== 'GET' || url.origin !== CMP_ORIGIN || !KEEP.test(url.pathname)) return f0(input, init);
    var u = who(auth), key = 'cmp.last.' + u + '.' + url.pathname; if (!u) return f0(input, init);
    return f0(input, init).then(function (r) {
      if (r.ok) r.clone().text().then(function (t) { try { localStorage.setItem(key, t); } catch (e) { } }).catch(function () { });
      return r;
    }, function (e) {
      var t = null; try { t = localStorage.getItem(key); } catch (x) { }
      if (t == null) throw e;
      try { dispatchEvent(new Event('cmp-offline-library')); } catch (x) { }
      return new Response(t, { status: 200, headers: { 'content-type': 'application/json', 'x-compass-offline': '1' } });
    });
  };
  /* feel like an app: no text selection or callouts on the interface (text fields still select), no page bounce, no double-tap zoom */
  var css = 'html, body { overscroll-behavior: none; -webkit-text-size-adjust: 100%; }'
    + ' body, button, a, img, nav, header, .card, .row { -webkit-user-select: none; user-select: none; -webkit-touch-callout: none; }'
    + ' input, textarea, select, [contenteditable], [contenteditable] * { -webkit-user-select: text; user-select: text; -webkit-touch-callout: default; }'
    + ' * { touch-action: manipulation; }';
  var st = document.createElement('style'); st.id = 'cmp-native-css'; st.textContent = css;
  (document.head || document.documentElement).appendChild(st);
  document.documentElement.classList.add('native-app');
})();
