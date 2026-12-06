// Pages that show a cover directly (artist site, admin): a GIF cover is shown as its first frame there. The file itself is never changed.
// Runs in the page: looks at pictures and background pictures as they appear and swaps a GIF for a still copy (made once per address).
export const gifStillJS = `(function () {
  var made = {}, busy = {};
  function stillOf(u) {
    if (made[u]) return Promise.resolve(made[u]);
    if (busy[u]) return busy[u];
    var ac = window.AbortController ? new AbortController() : null, p = fetch(u, ac ? { signal: ac.signal } : {}).then(function (r) {
      if (!r.ok || !/^image\\/gif/i.test(r.headers.get('content-type') || '')) { if (ac) ac.abort(); return u; }
      return r.blob().then(createImageBitmap).then(function (bm) {
        var k = Math.min(1, 1024 / Math.max(bm.width, bm.height)), c = document.createElement('canvas'); c.width = Math.max(1, Math.round(bm.width * k)); c.height = Math.max(1, Math.round(bm.height * k)); c.getContext('2d').drawImage(bm, 0, 0, c.width, c.height);
        return new Promise(function (ok) { c.toBlob(function (b) { ok(b ? URL.createObjectURL(b) : u); }, 'image/webp', .9); }); });
    }).catch(function () { return u; }).then(function (v) { made[u] = v; delete busy[u]; return v; });
    return (busy[u] = p);
  }
  var cover = function (u) { return /^blob:/.test(u) || /\\/cover(\\?|$)/.test(u) || /\\/cover\\//.test(u); };
  function fix(el) {
    if (el.tagName === 'IMG') { var s = el.getAttribute('src') || ''; if (s && cover(s) && el.dataset.still !== s) { el.dataset.still = s; stillOf(s).then(function (v) { if (v !== s && el.getAttribute('src') === s) el.src = v; }); } return; }
    var m = /url\\(["']?([^"')]+)["']?\\)/.exec(el.style && el.style.backgroundImage || ''); if (!m || !cover(m[1]) || el.dataset.still === m[1]) return; var u = m[1]; el.dataset.still = u;
    stillOf(u).then(function (v) { if (v !== u) el.style.backgroundImage = 'url("' + v + '")'; });
  }
  function scan(n) { if (n.nodeType !== 1) return; fix(n); var l = n.querySelectorAll('img, [style*="background-image"]'); for (var i = 0; i < l.length; i++) fix(l[i]); }
  new MutationObserver(function (ms) { ms.forEach(function (m) { if (m.type === 'attributes') fix(m.target); else m.addedNodes.forEach(scan); }); }).observe(document.documentElement, { subtree: true, childList: true, attributes: true, attributeFilter: ['src', 'style'] });
  scan(document.documentElement);
})();`;
