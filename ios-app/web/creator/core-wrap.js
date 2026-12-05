/* The CD Creator's model and painting in the iPhone app (window.CMPCore). The middle of this file is the desktop app's own code,
   copied out of index.html at build time by scripts/extract-core.mjs; around it are stand-ins for the desktop globals it reads.
   Nothing here touches the page: the editor (creator.js) owns the screen. */
(function () {
  /* ---------- stand-ins for the desktop app ---------- */
  var S = { cd: { fonts: [], designs: {}, localNames: [] }, prefs: {} };
  var UI = { gLW: 0 };
  var srcs = {};                                   /* picture key (art:<id>, cdimg:<id>) → a URL the page can draw */
  var dirtyFns = [];
  var cdDirty = function () { dirtyFns.forEach(function (f) { try { f(); } catch (e) { } }); };
  var uid = function () { return Math.random().toString(36).slice(2, 9); };
  var LOCAL = { names: [] };
  var isLocalFont = function () { return false; };
  var PX = { live: new Map() };
  var PSR = { pool: [], arr: new WeakMap() };
  /* the library the starter designs read (the cloud library: cols and tracks) */
  var LIB = { tracks: new Map(), cols: [] };
  var trk = function (id) { return LIB.tracks.get(id) || null; };
  var cdLink = function (c) { return c && c.cdOnly && c.linkTo ? LIB.cols.find(function (x) { return x.id === c.linkTo; }) || null : null; };
  var pcolors = function (c) { var cv = c && (c.covers || []).find(function (x) { return x.id === c.cover; }); return cv && cv.colors && cv.colors.length ? cv.colors : gray(c.h1 || 0, c.h2 || 0); };
  var featsIn = function (t, where) { return feats(t).filter(function (n) { return featPlace(t, n) === where; }); };
  var dispTitle = function (t) { return (t.title || 'Song') + (featsIn(t, 'title').length ? ' (feat. ' + andList(featsIn(t, 'title')) + ')' : ''); };
  var verDur = function (t) { var v = (t.versions || []).find(function (x) { return x.id === t.ver; }); return v ? v.dur : t.dur; };
  var yearOf = function (c) { var d = c.targetDate || null; return d ? String(d).slice(0, 4) : new Date(c.created || Date.now()).getFullYear(); };

/*@CORE@*/

  /* ---------- the desktop's later wrappers (bh-psui), as on the computer: adjustment layers, masks and crops draw the same ---------- */
  (function () { var base = drawLayer;
    drawLayer = function (x, L, p) { if (!L || L.hidden) return; if (L.type === 'adj') return psuAdjDraw(x, L, p); if (psuMaskOn(L)) return psuMaskedDraw(x, L, p, base); return base.apply(this, arguments); }; })();
  (function () { var base = paintSheet;
    paintSheet = function (x, key, sd, p, D) { if (sd && sd.layers) sd.layers.forEach(function (l) { PSR.arr.set(l, sd.layers); }); if (key === 'tray' && D) ['spineL', 'spineR'].forEach(function (k) { var s = D[k]; if (s && s.layers) s.layers.forEach(function (l) { PSR.arr.set(l, s.layers); }); }); return base.apply(this, arguments); }; })();
  (function () { var base = layerBody;
    layerBody = function (x, L, p, w, h) { if (L.type === 'img' && L.crop) { var im = getImg(L.src); if (im) { var iw = im.naturalWidth || im.width, ih = im.naturalHeight || im.height, c = L.crop; x.drawImage(im, c[0] * iw, c[1] * ih, Math.max(1e-3, (c[2] - c[0]) * iw), Math.max(1e-3, (c[3] - c[1]) * ih), -w / 2, -h / 2, w, h); return; } } return base.apply(this, arguments); }; })();

  /* ---------- a project's three documents, as the desktop opens them (cdDesign, vinylOf, artDocOf) ---------- */
  var mark = function (D, f) { Object.defineProperty(D, '_fmt', { value: f, configurable: true, writable: true, enumerable: false }); return D; };
  function cdDoc(c, designs) {
    var D = designs[c.id] || (designs[c.id] = autoDesign(c)); mark(D, 'cd100');
    if (!D.trayIn) D.trayIn = { bg: '#f4f4f2', layers: [] };
    cdInsFix(D);
    if (D.tray && !D.spineL) { var sp = SHEETS.tray.spine, tw = SHEETS.tray.w; D.spineL = { bg: 'none', layers: [] }; D.spineR = { bg: 'none', layers: [] };
      D.tray.layers = D.tray.layers.filter(function (L) { var side = L.x < sp ? 'L' : L.x > tw - sp ? 'R' : null; if (!side) return true;
        var sy = stripEdge(side) - L.x; D['spine' + side].layers.push(Object.assign({}, L, { x: L.y, y: sy, rot: ((L.rot - 90 + 540) % 360) - 180 })); return false; }); }
    return D;
  }
  function vinDoc(c, designs) {
    var D = cdDoc(c, designs), V = D.vinyl || (D.vinyl = autoVinyl(c)); mark(V, 'vinyl');
    if (!V.vInnerB && V.vInner) V.vInnerB = { bg: V.vInner.bg || '#111111', layers: [] };
    VIN_KEYS.forEach(function (k) { if (!V[k]) V[k] = { bg: '#111111', layers: [] }; });
    if (!V.inner2) { V.inner2 = 1; var I = V.vInner, bb = toHex(V.vBack.bg === 'none' || V.vBack.bg === 'silver' ? '#111111' : V.vBack.bg);
      if (I.bg === '#f4f4f2') { I.bg = bb; if (sxLum(bb) < 150) I.layers.forEach(function (L) { if (L.color === '#111111') L.color = '#ffffff'; else if (L.color === '#222222') L.color = '#e6e6e6'; }); } }
    return V;
  }
  function artDoc(c, designs) {
    var D = cdDoc(c, designs), A = D.art || (D.art = autoArt(c)); mark(A, 'art');
    if (!A.art || !Array.isArray(A.art.layers)) A.art = { bg: '#111111', layers: [] };
    return A;
  }
  /* a layout for a document ('cd', 'vinyl', 'art'), made from the project's cover, title, artist and songs */
  function layout(id, c, kind) { var B = sxLayoutBuild(id, c, kind === 'art' ? 'art' : kind === 'vinyl'); return mark(B, kind === 'art' ? 'art' : kind === 'vinyl' ? 'vinyl' : 'cd100'); }

  window.CMPCore = {
    S: S, srcs: srcs, imgCache: imgCache, PX: PX,
    BLEED: BLEED, SHEETS: SHEETS, VIN: VIN, VIN_KEYS: VIN_KEYS, VIN_FACES: VIN_FACES, ART: ART, ART_KEYS: ART_KEYS, CD_KEYS: CD_KEYS, T100: T100,
    ART_LAYOUTS: ART_LAYOUTS, SX_LAYOUTS: SX_LAYOUTS, FONT_LIB: FONT_LIB, WEIGHT_NAMES: WEIGHT_NAMES, PSU_ADJ: PSU_ADJ,
    fontEntry: fontEntry, fontWeights: fontWeights, fontStack: fontStack, linkFont: linkFont, ensureFont: ensureFont, fixText: fixText, waitFonts: waitFonts, fontSpec: fontSpec,
    layerH: layerH, hitLayer: hitLayer, toHex: toHex, shade: shade, sxInk: sxInk, sxLum: sxLum, sxPal: sxPal, isVinD: isVinD, isArtD: isArtD, isCD100: isCD100,
    getImg: getImg, paintSheet: function () { return paintSheet.apply(this, arguments); }, paintBg: paintBg, drawLayer: function () { return drawLayer.apply(this, arguments); },
    sheetGuides: sheetGuides, printSheetCanvas: printSheetCanvas, stripEdge: stripEdge, stripXform: stripXform, trayToStrip: trayToStrip, sheetOff: sheetOff, insOn: insOn,
    cdDoc: cdDoc, vinDoc: vinDoc, artDoc: artDoc, layout: layout, mark: mark, uid: uid,
    /* the library the starter designs read */
    useLibrary: function (lib) { LIB.cols = (lib && lib.cols) || []; LIB.tracks = new Map(((lib && lib.tracks) || []).map(function (t) { return [t.id, t]; })); },
    /* called when a picture or a font finishes loading: draw again */
    onDirty: function (f) { dirtyFns.push(f); return function () { dirtyFns = dirtyFns.filter(function (g) { return g !== f; }); }; },
    fonts: function (list) { S.cd.fonts = list || []; },
  };
})();
