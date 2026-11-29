// bh-contrast: the contrast guard. Text checks the background it really sits on (solid colours, the app's washes and
// gradients, background layers and the average colour of background images), and when that background makes it hard to
// read it switches to a readable light or dark set. Used by the phone app (mobile.js) and the share page (share.js);
// the desktop page (index.html) carries the same function word for word (test/inkguard.test.mjs keeps the two identical).
export function inkGuard(opt) {
  /* Regions: { sel } re-inks text with CSS variables (--ink, --ink2, --ink3 and any hard-coded colour that fails; strict: true also
     fixes text that is merely too faint, for backgrounds that come from covers) ·
     { sel, cls } toggles a class meaning "light background, dark text" (the CD viewer's vw-light) · layers: background
     layers that are siblings, not ancestors (washes, the viewer's background) · watch: [selector, MutationObserver options]. */
  const O = Object.assign({ regions: [], layers: '', watch: [], cap: 5000, probes: 90, min: 4.5, large: 3, gap: 150 }, opt || {});
  const D = document, CK = new Map(), PG = new Map(), IMG = new Map(), LIGHT = [245, 247, 250], DARK = [10, 13, 18];
  let cv = null, cx = null, st = null, mo = null, pend = 0, last = 0, keyN = 0, gc = null;
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const gcs = (el, ps) => { const k = ps ? el.tagName + ps : ''; let m = gc.get(el); if (!m) gc.set(el, m = {}); return m[k] || (m[k] = getComputedStyle(el, ps || null)); }; /* computed styles, cached for one check */
  function col(s) { /* any CSS colour → [r, g, b, a] (0–255, alpha 0–1) or null */
    s = (s || '').trim(); if (!s) return null; if (CK.has(s)) return CK.get(s); let v = null, m;
    const al = x => x == null ? 1 : x.endsWith('%') ? parseFloat(x) / 100 : +x;
    if ((m = /^rgba?\(\s*([-\d.e]+)[,\s]+([-\d.e]+)[,\s]+([-\d.e]+)(?:\s*[,/]\s*([-\d.e]+%?))?\s*\)$/i.exec(s))) v = [+m[1], +m[2], +m[3], al(m[4])];
    else if ((m = /^color\(srgb\s+([-\d.e]+)\s+([-\d.e]+)\s+([-\d.e]+)(?:\s*\/\s*([-\d.e]+%?))?\s*\)$/i.exec(s))) v = [m[1] * 255, m[2] * 255, m[3] * 255, al(m[4])];
    else if (s === 'transparent') v = [0, 0, 0, 0];
    else if (!/^(none|auto|inherit|initial|unset|currentcolor)$/i.test(s) && !/^[-\d.]/.test(s)) {
      if (!cv) { cv = D.createElement('canvas'); cv.width = cv.height = 1; cx = cv.getContext('2d', { willReadFrequently: true }); }
      cx.fillStyle = '#000'; const was = cx.fillStyle; cx.fillStyle = s;
      if (cx.fillStyle !== was || /^(#000|#000000|black)$/i.test(s)) { cx.clearRect(0, 0, 1, 1); cx.fillRect(0, 0, 1, 1); const d = cx.getImageData(0, 0, 1, 1).data; v = [d[0], d[1], d[2], d[3] / 255]; } }
    if (v && v.some(x => isNaN(x))) v = null; if (v) v = [clamp(v[0], 0, 255), clamp(v[1], 0, 255), clamp(v[2], 0, 255), clamp(v[3], 0, 1)];
    CK.set(s, v); return v; }
  const lin = c => { c /= 255; return c <= .04045 ? c / 12.92 : Math.pow((c + .055) / 1.055, 2.4); };
  const lum = c => .2126 * lin(c[0]) + .7152 * lin(c[1]) + .0722 * lin(c[2]);
  const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); };
  const over = (f, b) => { const a = f[3]; return [f[0] * a + b[0] * (1 - a), f[1] * a + b[1] * (1 - a), f[2] * a + b[2] * (1 - a), 1]; };
  const pm = c => [c[0] * c[3], c[1] * c[3], c[2] * c[3], c[3]]; /* premultiplied */
  const under = (acc, p) => { const k = 1 - acc[3]; if (k <= 0 || !p) return; acc[0] += p[0] * k; acc[1] += p[1] * k; acc[2] += p[2] * k; acc[3] += p[3] * k; }; /* p painted beneath acc */
  const rgbaS = (c, a) => `rgba(${Math.round(c[0])}, ${Math.round(c[1])}, ${Math.round(c[2])}, ${+(a == null ? c[3] : a).toFixed(3)})`;
  function split(s, sep) { /* split at top-level separators (outside brackets) */
    const out = []; let d = 0, q = '', b = 0;
    for (let i = 0; i < s.length; i++) { const c = s[i]; if (q) { if (c === q) q = ''; continue; } if (c === '"' || c === "'") q = c; else if (c === '(') d++; else if (c === ')') d--;
      else if (!d && (sep === ' ' ? /\s/.test(c) : c === sep)) { const t = s.slice(b, i).trim(); if (t) out.push(t); b = i + 1; } }
    const t = s.slice(b).trim(); if (t) out.push(t); return out; }
  const len = (t, full) => { if (t == null) return null; if (t.endsWith('%')) return parseFloat(t) / 100 * full; if (t.endsWith('px')) return parseFloat(t); const n = parseFloat(t); return isNaN(n) ? null : n; };
  function grad(s) { /* parse a computed gradient once */
    if (PG.has(s)) return PG.get(s); let g = null; const m = /^(repeating-)?(linear|radial|conic)-gradient\(([\s\S]*)\)$/.exec(s);
    if (m) { const a = split(m[3], ','), stops = []; let geo = '';
      if (a.length && !col(split(a[0], ' ')[0])) geo = a.shift();
      a.forEach(x => { const t = split(x, ' '), c = col(t[0]); if (!c) return; const p = t.slice(1); if (!p.length) stops.push({ c, p: null }); p.slice(0, 2).forEach(q => stops.push({ c, p: q })); });
      if (stops.length) g = { rep: !!m[1], kind: m[2], geo, stops, a: stops.reduce((s, x) => s + x.c[3], 0) / stops.length }; }
    PG.set(s, g); return g; }
  function stopsAt(g, L) { /* stop positions as fractions of the gradient line (length L px) */
    const P = g.stops.map(x => { if (x.p == null) return null; if (/deg$/.test(x.p)) return parseFloat(x.p) / 360; if (/turn$/.test(x.p)) return parseFloat(x.p); const v = len(x.p, 1); return x.p.endsWith('%') ? v : v / (L || 1); });
    if (P[0] == null) P[0] = 0; if (P[P.length - 1] == null) P[P.length - 1] = 1;
    for (let i = 1; i < P.length; i++) { if (P[i] == null) { let j = i; while (P[j] == null) j++; for (let k = i; k < j; k++) P[k] = P[i - 1] + (P[j] - P[i - 1]) * (k - i + 1) / (j - i + 1); } P[i] = Math.max(P[i], P[i - 1]); }
    return P; }
  function evalStops(g, P, t) {
    if (g.rep) { const a = P[0], per = P[P.length - 1] - a; if (per > 1e-6) t = a + (((t - a) % per) + per) % per; }
    const S = g.stops; if (t <= P[0]) return pm(S[0].c); if (t >= P[P.length - 1]) return pm(S[S.length - 1].c);
    for (let i = 1; i < P.length; i++) if (t <= P[i]) { const f = P[i] - P[i - 1] > 1e-9 ? (t - P[i - 1]) / (P[i] - P[i - 1]) : 1, A = pm(S[i - 1].c), B = pm(S[i].c); return A.map((v, k) => v + (B[k] - v) * f); }
    return pm(S[S.length - 1].c); }
  function posOf(t, box) { /* "at x y" → px */
    let k = split(t || '', ' '); if (!k.length) k = ['50%', '50%']; if (k.length === 1) k.push(/^(top|bottom)$/.test(k[0]) ? '50%' : '50%');
    if (/^(top|bottom)$/.test(k[0]) || /^(left|right)$/.test(k[1])) k = [k[1], k[0]];
    const kw = { left: '0%', center: '50%', right: '100%', top: '0%', bottom: '100%' };
    return [box.left + (len(kw[k[0]] || k[0], box.width) || 0), box.top + (len(kw[k[1]] || k[1], box.height) || 0)]; }
  function gradAt(g, box, x, y) {
    const w = box.width || 1, h = box.height || 1;
    if (g.kind === 'linear') { let a = Math.PI; const geo = g.geo.trim();
      if (/^to\s/.test(geo)) { const s = geo.slice(3); const dx = /right/.test(s) ? 1 : /left/.test(s) ? -1 : 0, dy = /bottom/.test(s) ? 1 : /top/.test(s) ? -1 : 0; a = dx && dy ? Math.atan2(dx * h, -dy * w) : Math.atan2(dx, -dy); }
      else if (geo) { const n = parseFloat(geo); a = /turn$/.test(geo) ? n * 2 * Math.PI : /grad$/.test(geo) ? n * Math.PI / 200 : /rad$/.test(geo) ? n : n * Math.PI / 180; }
      const sx = Math.sin(a), sy = -Math.cos(a), L = Math.abs(w * Math.sin(a)) + Math.abs(h * Math.cos(a));
      const t = ((x - box.left - w / 2) * sx + (y - box.top - h / 2) * sy) / (L || 1) + .5; return evalStops(g, stopsAt(g, L), t); }
    const parts = g.geo.split(/\s+at\s+|^at\s+/), shape = g.kind === 'radial' ? (parts[0] || '') : '', [cx0, cy0] = posOf(parts.length > 1 ? parts[1] : (/^at\s/.test(g.geo) ? g.geo.slice(3) : (g.kind === 'conic' && /\sat\s/.test(' ' + g.geo) ? g.geo.split(/\sat\s/)[1] : '')), box);
    const dx = x - cx0, dy = y - cy0;
    if (g.kind === 'conic') { const f = /from\s+([-\d.]+)(deg|turn|rad)?/.exec(g.geo), from = f ? (f[2] === 'turn' ? +f[1] * 2 * Math.PI : f[2] === 'rad' ? +f[1] : +f[1] * Math.PI / 180) : 0;
      let t = (Math.atan2(dx, -dy) - from) / (2 * Math.PI); t = ((t % 1) + 1) % 1; return evalStops(g, stopsAt(g, 1), t); }
    const l = cx0 - box.left, r = box.left + w - cx0, tp = cy0 - box.top, bt = box.top + h - cy0, circle = /circle/.test(shape), sz = split(shape.replace(/circle|ellipse/g, ''), ' ');
    let rx, ry; const kw = sz.find(z => /side|corner/.test(z)) || (sz.length ? '' : 'farthest-corner');
    if (!kw) { rx = len(sz[0], w); ry = sz.length > 1 ? len(sz[1], h) : rx; }
    else { const fx = /closest/.test(kw) ? Math.min(Math.abs(l), Math.abs(r)) : Math.max(Math.abs(l), Math.abs(r)), fy = /closest/.test(kw) ? Math.min(Math.abs(tp), Math.abs(bt)) : Math.max(Math.abs(tp), Math.abs(bt));
      if (circle) { rx = ry = /corner/.test(kw) ? Math.hypot(fx, fy) : (/closest/.test(kw) ? Math.min(fx, fy) : Math.max(fx, fy)); } else { const k = /corner/.test(kw) ? Math.SQRT2 : 1; rx = fx * k; ry = fy * k; } }
    rx = Math.max(rx || 1, 1e-3); ry = Math.max(ry || 1, 1e-3);
    return evalStops(g, stopsAt(g, rx), Math.hypot(dx / rx, dy / ry)); }
  function imgAt(u, box, x, y, size, pos) { /* a background image: its colour near (x, y) from an 8×8 copy; undefined while it loads, null if it can't be read */
    let e = IMG.get(u);
    if (!e) { e = { s: 0 }; IMG.set(u, e); const im = new Image(); if (/^https?:/i.test(u) && new URL(u, location.href).origin !== location.origin) im.crossOrigin = 'anonymous';
      im.onload = () => { try { const c = D.createElement('canvas'); c.width = c.height = 8; const x2 = c.getContext('2d', { willReadFrequently: true }); x2.drawImage(im, 0, 0, 8, 8); e.d = x2.getImageData(0, 0, 8, 8).data; e.w = im.naturalWidth || 8; e.h = im.naturalHeight || 8; e.s = 1; } catch (er) { e.s = -1; } soon(); };
      im.onerror = () => { e.s = -1; soon(); }; im.src = u; }
    if (e.s === 0) return undefined; if (e.s < 0) return null;
    let dw = box.width, dh = box.height; const sz = split(size || 'auto', ' ');
    if (sz[0] === 'cover' || sz[0] === 'contain') { const k = (sz[0] === 'cover' ? Math.max : Math.min)(box.width / e.w, box.height / e.h); dw = e.w * k; dh = e.h * k; }
    else if (sz[0] !== 'auto') { dw = len(sz[0], box.width) || box.width; dh = sz[1] && sz[1] !== 'auto' ? len(sz[1], box.height) : dw * e.h / e.w; }
    else { dw = e.w; dh = e.h; }
    const pp = split(pos || '0% 0%', ' '), px = pp[0] && pp[0].endsWith('%') ? (box.width - dw) * parseFloat(pp[0]) / 100 : len(pp[0], 1) || 0, py = pp[1] && pp[1].endsWith('%') ? (box.height - dh) * parseFloat(pp[1]) / 100 : len(pp[1], 1) || 0;
    let u0 = (x - box.left - px) / (dw || 1), v0 = (y - box.top - py) / (dh || 1); u0 = ((u0 % 1) + 1) % 1; v0 = ((v0 % 1) + 1) % 1;
    const i = (Math.min(7, Math.floor(v0 * 8)) * 8 + Math.min(7, Math.floor(u0 * 8))) * 4, d = e.d; return pm([d[i], d[i + 1], d[i + 2], d[i + 3] / 255]); }
  const VW = () => ({ left: 0, top: 0, width: innerWidth, height: innerHeight, right: innerWidth, bottom: innerHeight });
  const inside = (r, x, y) => x >= r.left - .5 && x <= r.right + .5 && y >= r.top - .5 && y <= r.bottom + .5;
  function own(el, cs, box, x, y) { /* the element's own background at (x, y), premultiplied; undefined while an image loads */
    const acc = [0, 0, 0, 0], im = cs.backgroundImage; let wait = false;
    if (im && im !== 'none' && !/text/.test(cs.backgroundClip || cs.webkitBackgroundClip || '')) {
      const L = split(im, ','), SZ = split(cs.backgroundSize || '', ','), AT = split(cs.backgroundAttachment || '', ','), PS = split(cs.backgroundPosition || '', ',');
      for (let i = 0; i < L.length; i++) { const b = (AT[i % (AT.length || 1)] || '') === 'fixed' ? VW() : box; let c = null;
        const u = /^url\(\s*["']?([^"')]*)["']?\s*\)$/.exec(L[i]);
        if (u) { c = imgAt(u[1], b, x, y, SZ[i % (SZ.length || 1)], PS[i % (PS.length || 1)]); if (c === undefined) { wait = true; c = null; } }
        else { const g = grad(L[i]); if (g) c = gradAt(g, b, x, y); }
        under(acc, c); } }
    const bc = col(cs.backgroundColor); if (bc && bc[3]) under(acc, pm(bc));
    let k = +cs.opacity; if (isNaN(k)) k = 1; const f = cs.filter || ''; let br = 1;
    if (f && f !== 'none') { const b = /brightness\(([\d.]+)(%?)\)/.exec(f); if (b) br = b[2] ? b[1] / 100 : +b[1]; const o = /opacity\(([\d.]+)(%?)\)/.exec(f); if (o) k *= o[2] ? o[1] / 100 : +o[1]; }
    const out = [Math.min(255 * acc[3], acc[0] * br) * k, Math.min(255 * acc[3], acc[1] * br) * k, Math.min(255 * acc[3], acc[2] * br) * k, acc[3] * k];
    return wait ? undefined : out; }
  function stack(el, x, y, acc, op, depth) { /* a background layer and what's painted inside it, top first, beneath acc */
    const cs = gcs(el); if (cs.display === 'none' || cs.visibility === 'hidden') return true; const o = op * (+cs.opacity || 0); if (o <= .01) return true;
    const r = el.getBoundingClientRect(); if (!(r.width || r.height) || !inside(r, x, y)) return true; let ok = true;
    const one = (c2, self) => { const p = own(el, c2, r, x, y); if (p === undefined) { ok = false; return; } const k = self ? o / (+cs.opacity || 1) : o; under(acc, p.map(v => v * k)); };
    const a = gcs(el, '::after'); if (a.content && a.content !== 'none' && a.display !== 'none') one(a, false);
    if (depth < 3) [...el.children].reverse().forEach(k => { if (!stack(k, x, y, acc, o, depth + 1)) ok = false; });
    const b = gcs(el, '::before'); if (b.content && b.content !== 'none' && b.display !== 'none') one(b, false);
    one(cs, true); return ok; }
  const under1 = k => { /* a positioned box with no text that paints behind its siblings (a sliding highlight, a backdrop) */
    if (SKIP.test(k.tagName)) return false; const c = gcs(k); return (c.position === 'absolute' || c.position === 'fixed') && !/\S/.test(k.textContent) && !k.querySelector('img, svg, canvas, video') && !!surf(k, c); };
  function bgAt(el, x, y) { /* the opaque colour behind (x, y) under el: its own background, its ancestors' and the layers between them; null if unknown */
    const acc = [0, 0, 0, 0]; let child = null, node = el, ok = true;
    while (node && node.nodeType === 1 && acc[3] < .995) {
      const cs = gcs(node), top = node === D.documentElement || node === D.body, r = top ? VW() : node.getBoundingClientRect();
      if (top || !(r.width || r.height) || inside(r, x, y)) {
        if (O.layers && node.children.length) { const m = gc.get(node) || {}; gc.set(node, m); if (!m.L) m.L = [...node.children].filter(k => k.matches(O.layers) || under1(k)).map((k, i) => [k, +gcs(k).zIndex || 0, i]).sort((a, b) => b[1] - a[1] || b[2] - a[2]);
          m.L.forEach(([k]) => { if (k !== child && !stack(k, x, y, acc, 1, 0)) ok = false; }); }
        const fx = ps => { const p = gcs(node, ps); if (p.content && p.content !== 'none' && p.position === 'fixed') { const q = own(node, p, VW(), x, y); if (q === undefined) ok = false; else under(acc, q); } };
        fx('::after'); const z = gcs(node, '::before'), neg = z.position === 'fixed' && (parseInt(z.zIndex) || 0) < 0;
        if (!neg) fx('::before');
        const p = own(node, cs, r, x, y); if (p === undefined) ok = false; else under(acc, p);
        if (neg) fx('::before'); }
      child = node; node = node.parentElement; }
    if (!ok) return null;
    return over([acc[3] ? acc[0] / acc[3] : 0, acc[3] ? acc[1] / acc[3] : 0, acc[3] ? acc[2] / acc[3] : 0, acc[3]], [255, 255, 255, 1]); }
  const SKIP = /^(SVG|svg|CANVAS|IMG|VIDEO|AUDIO|IFRAME|SCRIPT|STYLE|TEMPLATE|INPUT|TEXTAREA|SELECT|OPTION|NOSCRIPT|PICTURE|OBJECT)$/;
  function surf(el, cs) { /* has a background of its own: 'solid' (trust the theme inside), 'image' (a cover: trust it), 'glass' (see-through: check it on its own) or '' */
    if (cs.transformStyle === 'preserve-3d') return 'solid'; /* a 3D model (a CD case): its printing is its own */
    const im = cs.backgroundImage, a = (col(cs.backgroundColor) || [0, 0, 0, 0])[3], bf = cs.backdropFilter && cs.backdropFilter !== 'none';
    if (im && im !== 'none' && !/text/.test(cs.backgroundClip || cs.webkitBackgroundClip || '')) {
      if (/url\(/.test(im)) return 'image'; const gs = split(im, ',').map(grad).filter(Boolean), ga = gs.length ? Math.max(...gs.map(g => g.a)) : 0;
      if (a >= .9 || ga >= .9) return 'solid'; if (a >= .3 || ga >= .3 || bf) return 'glass'; return ''; }
    if (a >= .9) return 'solid'; if (a >= .3 || (bf && a > .02)) return 'glass'; return ''; }
  const hasText = el => { for (const n of el.childNodes) if (n.nodeType === 3 && /\S/.test(n.data)) return true; return false; };
  function scan(root, full) { /* the text that sits on root's own background (probes) and the boxes inside with backgrounds of their own (surfaces) */
    const out = { probes: [], surf: [] }, rr = root.getBoundingClientRect(), V = VW(), clip = { left: Math.max(rr.left, 0), top: Math.max(rr.top, 0), right: Math.min(rr.right, V.width), bottom: Math.min(rr.bottom, V.height) };
    const st2 = [...root.children].reverse().map(e => [e, 1]); let n = 0;
    while (st2.length && n++ < O.cap) { const [el, op] = st2.pop(); if (SKIP.test(el.tagName) || el.hasAttribute('data-ink-skip')) continue;
      const cs = gcs(el); if (cs.display === 'none') continue; const o = op * (+cs.opacity || 0); if (o < .25 && !full) continue;
      const r = el.getBoundingClientRect(), dc = cs.display === 'contents', vis = dc || ((r.width || r.height) && r.bottom > clip.top && r.top < clip.bottom && r.right > clip.left && r.left < clip.right);
      const s = dc ? '' : surf(el, cs); if (s) { out.surf.push({ el, cs, r, s, vis: !!vis && o >= .25 }); continue; }
      if (vis && o >= .25 && cs.visibility !== 'hidden' && out.probes.length < O.probes && hasText(el)) out.probes.push({ el, cs, r });
      if (vis || full) for (let i = el.children.length - 1; i >= 0; i--) st2.push([el.children[i], o]); }
    return out; }
  const bigText = cs => { const f = parseFloat(cs.fontSize) || 14, w = +cs.fontWeight || 400; return f >= 24 || (f >= 18.66 && w >= 700); };
  const need = large => large ? O.large : O.min;
  function verdict(c, bg, large, strict) { /* how c reads on bg: { r, bad } (bad: below the line and the wrong way round, or hard to read at all) */
    const t = over(c, bg), r = ratio(t, bg), want = lum(bg) > .179 ? 'dark' : 'light', is = lum(t) < lum(bg) ? 'dark' : 'light';
    return { r, bad: r < need(large) && (strict || r < 3 || (want !== is && ratio((want === 'dark' ? DARK : LIGHT).concat(1), bg) > r + 1.5)) }; } /* close calls (a mid-tone background) are left to the theme */
  const sample = p => { const R = p.el.getClientRects()[0] || p.r, V = VW(); return [clamp(R.left + Math.min(R.width, 40) / 2, 0, V.width - 1), clamp(R.top + R.height / 2, 0, V.height - 1)]; };
  function pick(bgs) { /* the readable set (light or dark) that does best on all these backgrounds */
    const m = base => Math.min(...bgs.map(b => ratio(base, b))); const l = m(LIGHT.concat(1)), d = m(DARK.concat(1)); return l >= d ? 'light' : 'dark'; }
  function tune(P, bgs, a0, want) { /* the faintest alpha (from a0 up) that still reads on every background */
    const base = P === 'light' ? LIGHT : DARK; for (let a = a0; a < 1; a += .02) if (Math.min(...bgs.map(b => ratio(over(base.concat(a), b), b))) >= want) return rgbaS(base, a); return rgbaS(base, 1); }
  function shade(c, P, bgs, want) { /* its own colour (an accent stays an accent), moved toward light or dark just far enough to read */
    const base = P === 'light' ? LIGHT : DARK, o = c[3] < 1 ? over(c, bgs[0]) : c;
    for (let f = .1; f < 1; f += .1) { const m = [0, 1, 2].map(i => o[i] + (base[i] - o[i]) * f).concat(1); if (Math.min(...bgs.map(b => ratio(m, b))) >= want) return rgbaS(m, 1); }
    return rgbaS(P === 'light' ? [255, 255, 255] : [0, 0, 0], 1); } /* a mid-tone background: as far as it goes (and a soft halo, below) */
  const sigOf = (el, root) => { /* what the text is: its tag and classes and those of up to two boxes around it (so a playing row keeps its own fix) */
    const parts = []; let e = el; for (let i = 0; e && e !== root && i < 3; i++, e = e.parentElement) { const c = [...e.classList].filter(x => /^[a-zA-Z_-][\w-]*$/.test(x)).map(x => '.' + x).join('');
      if (e.id && /^[a-zA-Z][\w-]*$/.test(e.id)) { parts.unshift('#' + e.id + c); break; } parts.unshift(e.tagName.toLowerCase() + c); }
    return parts.join(' > '); };
  const report = [], mem = new Map(); let lastKey = null, clean = false;
  const same = (a, b) => !!(a && b) && ratio(a, b) < 1.03 && Math.abs(a[3] - b[3]) < .03;
  const ownInk = (R, was) => { /* the region's own --ink, --ink2, --ink3 as the page draws them. Re-inked: read with this guard's rules off (not from the
     parent: a region can set its own ink, like a project page's Text & fonts colour, and reading the parent's made the fix switch on and off) */
    if (!was || !st || st.disabled) return ['--ink', '--ink2', '--ink3'].map(v => gcs(R).getPropertyValue(v).trim());
    st.disabled = true; const cs = getComputedStyle(R), t = ['--ink', '--ink2', '--ink3'].map(v => cs.getPropertyValue(v).trim()); st.disabled = false; return t; };
  function region(R, mode, out, depth, TT) {
    const k = String(++keyN), info = { sel: mode.sel, key: k }; report.push(info);
    const sc = scan(R, false), cs = gcs(R), was = !clean && R.getAttribute('data-ink'); /* already re-inked: the theme's ink is read from outside */
    const T = TT || ownInk(R, was), TV = T.map(col), t1 = TV[0];
    const S = sc.probes.map(p => { const [x, y] = sample(p), bg = bgAt(p.el, x, y); let c = col(p.cs.webkitTextFillColor) || col(p.cs.color); if (!bg || !c || c[3] <= .05) return null;
      const g = sigOf(p.el, R), m = g && mem.get(mode.sel + '|' + g); if (m && same(c, m.ours)) c = m.clean; /* it shows our fix: judge its own colour */
      return { el: p.el, bg, c, g, large: bigText(p.cs) }; }).filter(Boolean);
    if (!S.length && depth) { report.pop(); return; } /* a see-through box with no text of its own */
    if (!S.length) { const rr = R.getBoundingClientRect(), V = VW(), x = clamp(rr.left + rr.width / 2, 0, V.width - 1), y = clamp(rr.top + Math.min(rr.height, V.height) / 2, 0, V.height - 1), bg = rr.width && rr.height ? bgAt(R, x, y) : null, c = t1 || col(cs.color); if (bg && c) S.push({ el: null, bg, c, large: false }); }
    info.probes = S.length; if (!S.length) return; Object.defineProperty(info, 'S', { value: S });
    const bgs = S.map(s => s.bg); info.bg = rgbaS(bgs[0]); info.lum = +lum(bgs[0]).toFixed(3);
    info.before = +Math.min(...S.map(s => ratio(over(s.c, s.bg), s.bg))).toFixed(2);
    if (mode.cls) { /* a "light background" class: keep it unless the text can't be read and the other way reads clearly better */
      if (!S[0].el) { const L = lum(bgs[0]), has = R.classList.contains(mode.cls); if (has ? L < .12 : L > .25) { out.cls.push([R, mode.cls, !has]); info.flip = has ? 'light' : 'dark'; } return; } /* no text on it: go by the background */
      if (!S.some(s => verdict(s.c, s.bg, s.large).bad)) return;
      const has = R.classList.contains(mode.cls), alt = has ? LIGHT.concat(1) : [18, 22, 29, 1], am = Math.min(...bgs.map(b => ratio(alt, b)));
      if (am > info.before + .2) { out.cls.push([R, mode.cls, !has]); info.flip = has ? 'light' : 'dark'; } return; }
    const P = pick(bgs), bad = t1 ? S.filter(s => verdict(t1, s.bg, s.large).bad).length : 0;
    const flip = !!t1 && bad > 0 && bad * 3 >= S.length && (P === 'light') !== (lum(t1) > .179); /* the theme's ink is the wrong way round for this background */
    const rules = [], i1 = rgbaS(P === 'light' ? LIGHT : DARK, 1), I1 = col(i1);
    if (flip) { const i2 = tune(P, bgs, .84, O.min), i3 = tune(P, bgs, .7, O.min), back = `--ink: ${T[0]} !important; --ink2: ${T[1]} !important; --ink3: ${T[2]} !important;`;
      rules.push(`[data-ink-k="${k}"] { --ink: ${i1} !important; --ink2: ${i2} !important; --ink3: ${i3} !important;${same(col(cs.color), t1) || same(col(cs.color), I1) ? ' color: var(--ink);' : ''} }`,
        `[data-ink-k="${k}"] [data-ink-s="t"] { ${back} }`, `[data-ink-k="${k}"] [data-ink-s="i"] { ${back} color: var(--ink); }`);
      info.flip = P; out.attr.push([R, 'data-ink', P]); }
    if (!!was !== flip) out.again = true; /* switched: look once more with the new ink in place */
    const groups = new Map(); /* text with its own colour that still can't be read: fixed by what it is (its classes) */
    S.forEach(s => { if (!s.el || !s.g || !verdict(s.c, s.bg, s.large, mode.strict).bad) return; if (flip && (TV.some(v => same(v, s.c)) || same(s.c, I1))) return; /* follows the variables: already fixed */
      const e = groups.get(s.g) || { bgs: [], c: s.c, large: true }; e.bgs.push(s.bg); e.large = e.large && s.large; groups.set(s.g, e); });
    groups.forEach((e, g) => { const c = shade(e.c, flip ? P : pick(e.bgs), e.bgs, need(e.large)); mem.set(mode.sel + '|' + g, { clean: e.c, ours: col(c) });
      const halo = Math.min(...e.bgs.map(b => ratio(col(c), b))) < need(e.large) ? ` text-shadow: 0 0 6px ${lum(col(c)) > .5 ? 'rgba(0, 0, 0, .55)' : 'rgba(255, 255, 255, .6)'};` : '';
      rules.push(`[data-ink-k="${k}"] ${g} { color: ${c} !important;${halo} }`); });
    info.fixed = groups.size; if (groups.size) info.sigs = [...groups.keys()];
    if (rules.length) { out.attr.push([R, 'data-ink-k', k]); out.css.push(...rules); }
    const back = f => { const c = col(f.cs.color); out.attr.push([f.el, 'data-ink-s', same(c, t1) || same(c, I1) ? 'i' : 't']); };
    (flip ? scan(R, true).surf : sc.surf).forEach(f => { /* boxes with their own background: see-through ones are checked on their own, the rest keep the theme's ink */
      if (f.s === 'glass' && f.vis && depth < 2) { const n = out.attr.length; region(f.el, { sel: mode.sel + ' › ' + (f.el.id ? '#' + f.el.id : '.' + [...f.el.classList].join('.')), strict: mode.strict }, out, depth + 1, T); if (flip && !out.attr.slice(n).some(a => a[0] === f.el && a[1] === 'data-ink')) back(f); return; }
      if (flip) back(f); }); }
  function measure() { /* after: how every checked piece of text reads now (and which reads worst) */
    gc = new Map(); report.forEach(info => { if (!info.S) return; let w = 99, wi = null; info.S.forEach(s => { const cs = s.el && getComputedStyle(s.el), c = cs ? (col(cs.webkitTextFillColor) || col(cs.color)) : s.c, r = c ? ratio(over(c, s.bg), s.bg) : 99; if (r < w) { w = r; wi = s; } });
      info.after = +w.toFixed(2); if (wi && wi.g) info.worst = wi.g; }); gc = null; }
  /* the theme's own colours change only with the page's theme attributes or its style sheets: then everything is read afresh */
  const themeKey = () => [...D.documentElement.attributes].filter(a => !/^data-ink/.test(a.name)).map(a => a.name + '=' + a.value).join(' ') + '|' + [...D.styleSheets].map(s => { try { return s.ownerNode && s.ownerNode.id === 'inkguard' ? '' : s.cssRules.length; } catch (e) { return 'x'; } }).join(',');
  function run(meas) {
    const t0 = performance.now(); gc = new Map(); keyN = 0; report.length = 0;
    if (!st) { st = D.createElement('style'); st.id = 'inkguard'; (D.head || D.documentElement).appendChild(st); }
    const tk = themeKey(); clean = !!meas || tk !== lastKey; if (tk !== lastKey) mem.clear(); lastKey = tk;
    if (clean) st.disabled = true; /* a new theme (or a measurement): read everything as the theme draws it; otherwise read in place (cheap) */
    const out = { attr: [], css: [], cls: [], again: false };
    O.regions.forEach(m => D.querySelectorAll(m.sel).forEach(R => { try { region(R, m, out, 0); } catch (e) { report.push({ sel: m.sel, err: String(e && e.message || e) }); } }));
    const want = new Map(); out.attr.forEach(([e, a, v]) => { const m = want.get(e) || {}; m[a] = v; want.set(e, m); }); /* only what changed is written */
    D.querySelectorAll('[data-ink-k], [data-ink], [data-ink-s]').forEach(e => { const m = want.get(e) || {}; ['data-ink-k', 'data-ink', 'data-ink-s'].forEach(a => { if (!(a in m) && e.hasAttribute(a)) e.removeAttribute(a); }); });
    want.forEach((m, e) => Object.keys(m).forEach(a => { if (e.getAttribute(a) !== m[a]) e.setAttribute(a, m[a]); }));
    const css = out.css.join('\n'); if (st.textContent !== css) st.textContent = css; st.disabled = false; out.cls.forEach(([e, c, on]) => e.classList.toggle(c, on));
    gc = null; const ms = +(performance.now() - t0).toFixed(1); if (meas) measure(); if (mo) mo.takeRecords(); if (out.again && !clean) soon(); api.n = (api.n || 0) + 1; api.last = { ms, clean, regions: report.slice() }; return api.last; }
  function soon() { if (pend || api.paused) return; pend = 1; const go = () => requestAnimationFrame(() => { pend = 0; last = performance.now(); try { run(); } catch (e) { } }); const dt = performance.now() - last; if (dt > O.gap) go(); else setTimeout(go, O.gap - dt); }
  const api = { run, soon, bgAt: (el, x, y) => { gc = new Map(); const b = bgAt(el, x, y); gc = null; return b; }, col, ratio, lum, last: null };
  if (typeof MutationObserver === 'function') { mo = new MutationObserver(soon); const hook = () => O.watch.forEach(([s, o]) => D.querySelectorAll(s).forEach(e => mo.observe(e, o))); if (D.readyState === 'loading') D.addEventListener('DOMContentLoaded', () => { hook(); soon(); }); else { hook(); soon(); } api.hook = hook; }
  addEventListener('resize', soon); D.addEventListener('scroll', () => { clearTimeout(api.sct); api.sct = setTimeout(soon, 180); }, true);
  return api;
}
export const inkGuardJS = 'var inkGuard = ' + inkGuard.toString() + ';';
