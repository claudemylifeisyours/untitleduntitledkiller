// The CD Creator on the web (desktop-width browsers): the Simple Creator, as on the iPhone. The CD (Printer CD100) and the 12 in vinyl.
// A design is the desktop's own JSON (index.html S.cd.designs[projectId]: the CD panels at the top, the vinyl under .vinyl), so a design
// made here opens on the computer and the iPhone unchanged. Built from the desktop's autoDesign / autoVinyl / sxLayoutBuild and drawn with
// its paintSheet / drawLayer / layerBody (ported, not changed). Saved through the web edit log: the op setDesign {colId, design}; new pictures
// are uploaded first as cdimg:<7-char id>. Phones (narrow screens) get a notice instead: the Creator is on the iPhone app and on computers.
// This function is copied into the page by mobile.js (creatorWebJS), like calls-web.js, so it runs in the page's own scope and uses its
// names: st, V, $, esc, toast, sheet, header, edOp, edXhr, links, colOf, colTracks, auth, signIn, loadCloud, report, loadThree, walkPhone.
export const creatorWebCSS = `
/* ---------- the Creator (src/creator-web.js) ---------- */
.cr-home .cr-new { display: flex; gap: 12px; flex-wrap: wrap; margin: 4px 0 10px; } .cr-home .cr-new .btn { height: 48px; font-size: 16px; padding: 0 24px; }
.cr-sub { color: var(--ink2); font-size: 16px; line-height: 1.45; margin: 6px 0 22px; max-width: 760px; }
.cr-h { font-size: 19px; font-weight: 800; margin: 8px 0 14px; }
.cr-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(190px, 1fr)); gap: 24px 20px; }
.cr-card { text-align: left; min-width: 0; } .cr-card .cr-th { display: block; width: 100%; aspect-ratio: 1; border-radius: 14px; background: var(--panel2) center/cover; box-shadow: 0 12px 26px -16px rgba(0,0,0,.7); }
.cr-card b { display: block; margin-top: 9px; font-size: 16px; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; } .cr-card small { display: block; color: var(--ink2); font-size: 14px; margin-top: 2px; }
.cr-note { padding: 18vh 12px 0; text-align: center; font-size: 19px; line-height: 1.5; color: var(--ink); max-width: 560px; margin: 0 auto; } .cr-note svg { width: 54px; height: 54px; color: var(--ink2); display: block; margin: 0 auto 16px; }
.cr-ed { display: flex; flex-direction: column; height: calc(100vh - 40px); min-height: 520px; }
.cr-top { display: flex; align-items: center; gap: 14px; flex-wrap: wrap; } .cr-top .back { margin: 0; font-size: 16px; } .cr-top h2 { margin: 0; font-size: 22px; font-weight: 800; flex: 1; min-width: 0; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.cr-st { color: var(--ink2); font-size: 14px; font-weight: 700; } .cr-st.err { color: #ff8a8a; }
.cr-parts { display: flex; gap: 8px; flex-wrap: wrap; margin: 12px 0 14px; } .cr-parts .chip, .cr-tabs .chip, .cr-vw .chip, .cr-fmt .chip { height: 38px; font-size: 15px; padding: 0 16px; border-radius: 19px; }
.cr-body { flex: 1; min-height: 0; display: grid; grid-template-columns: minmax(0, 1fr) 360px; gap: 18px; }
.cr-stage { position: relative; min-height: 0; border-radius: 18px; background: var(--panel); border: 1px solid var(--line); -webkit-backdrop-filter: var(--glass); backdrop-filter: var(--glass); overflow: hidden; display: grid; place-items: center; }
.cr-stage canvas.cr-cv { touch-action: none; cursor: grab; } .cr-stage canvas.cr-cv.drag { cursor: grabbing; }
.cr-3d { position: absolute; inset: 0; } .cr-3d canvas { width: 100% !important; height: 100% !important; cursor: grab; touch-action: none; }
.cr-vw { position: absolute; top: 12px; right: 12px; display: flex; gap: 6px; z-index: 2; }
.cr-leg { position: absolute; left: 14px; bottom: 12px; display: flex; gap: 14px; flex-wrap: wrap; font-size: 13.5px; font-weight: 700; color: var(--ink2); z-index: 2; } .cr-leg i { display: inline-block; width: 18px; height: 3px; border-radius: 2px; margin-right: 6px; vertical-align: middle; }
.cr-hint { position: absolute; right: 14px; bottom: 12px; font-size: 13.5px; color: var(--ink2); z-index: 2; }
.cr-side { min-height: 0; overflow-y: auto; border-radius: 18px; background: var(--panel); border: 1px solid var(--line); -webkit-backdrop-filter: var(--glass); backdrop-filter: var(--glass); padding: 14px 16px 20px; }
.cr-tabs { display: flex; gap: 6px; flex-wrap: wrap; margin-bottom: 14px; }
.cr-p { color: var(--ink2); font-size: 15px; line-height: 1.45; margin: 0 0 12px; }
.cr-lays { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; } .cr-lay { text-align: center; font-weight: 700; font-size: 14.5px; } .cr-lay canvas { display: block; width: 100%; aspect-ratio: 1; border-radius: 10px; margin-bottom: 6px; background: var(--panel2); border: 2px solid transparent; } .cr-lay:hover canvas { border-color: var(--acc); }
.cr-tx { padding: 12px; border-radius: 14px; background: var(--panel2); margin-bottom: 12px; border: 2px solid transparent; } .cr-tx.on { border-color: var(--acc); } .cr-tx label { display: block; font-weight: 800; font-size: 14.5px; margin-bottom: 6px; }
.cr-in { width: 100%; font: 15px/1.35 Arial, Helvetica, sans-serif; color: var(--ink); background: var(--btn); border: 1px solid var(--line); border-radius: 10px; padding: 8px 10px; }
textarea.cr-in { resize: vertical; min-height: 44px; } select.cr-in { height: 40px; padding: 0 8px; } select.cr-in option { color: #111; background: #fff; }
.cr-row { display: grid; grid-template-columns: minmax(0, 1fr) 78px 46px; gap: 8px; margin-top: 8px; align-items: center; } .cr-row input[type=color] { width: 46px; height: 40px; padding: 2px; border-radius: 10px; border: 1px solid var(--line); background: var(--btn); cursor: pointer; }
.cr-sw { display: flex; flex-wrap: wrap; gap: 10px; margin: 8px 0 14px; } .cr-sw button { width: 40px; height: 40px; border-radius: 12px; border: 2px solid var(--line); } .cr-sw button.on { border-color: var(--acc); box-shadow: 0 0 0 2px var(--acc); }
.cr-btns { display: flex; flex-direction: column; gap: 10px; margin-bottom: 14px; } .cr-btns .btn { width: 100%; font-size: 15.5px; }
@media (max-width: 1180px) { .cr-body { grid-template-columns: minmax(0, 1fr) 310px; } }
`;

function creatorWeb() {
  /* ---------- sheets (the desktop's SHEETS: trim sizes in mm) ---------- */
  const SH = {
    front: { w: 120.65, h: 120.65 }, inside: { w: 120.65, h: 120.65 }, tray: { w: 150, h: 117.5, spine: 6.35 }, trayIn: { w: 137.3, h: 117.5 },
    spineL: { w: 117.5, h: 6.35, strip: 'L' }, spineR: { w: 117.5, h: 6.35, strip: 'R' }, disc: { w: 120, h: 120, disc: 1 },
    vFront: { v: 1, w: 314.3, h: 314.3 }, vBack: { v: 1, w: 314.3, h: 314.3 }, vSpine: { v: 1, w: 314.3, h: 4 }, vInner: { v: 1, w: 302, h: 302 }, vInnerB: { v: 1, w: 302, h: 302 },
    vLabelA: { v: 1, disc: 1, hole: 3.62, w: 101.6, h: 101.6 }, vLabelB: { v: 1, disc: 1, hole: 3.62, w: 101.6, h: 101.6 }
  };
  const BLEED = 3, GB = 3.175; /* BLEED: the desktop's layout margin (pictures reach past it); GB: the CD100 and vinyl print bleed shown on the guides */
  const CD_KEYS = ['front', 'inside', 'tray', 'trayIn', 'spineL', 'spineR', 'disc'], VIN_KEYS = ['vFront', 'vBack', 'vSpine', 'vInner', 'vInnerB', 'vLabelA', 'vLabelB'];
  const PARTS = { cd: [['front', 'Front'], ['inside', 'Inside'], ['tray', 'Back'], ['trayIn', 'Under tray'], ['spineL', 'Spines'], ['disc', 'Disc']],
    vin: [['vFront', 'Front'], ['vBack', 'Back'], ['vSpine', 'Spine'], ['vInner', 'Inner sleeve'], ['vInnerB', 'Inner back'], ['vLabelA', 'Label A'], ['vLabelB', 'Label B']] };
  const FONTS = ['Archivo', 'Archivo Black', 'Anton', 'Bebas Neue', 'Oswald', 'Playfair Display', 'Work Sans', 'Space Grotesk', 'Caveat', 'Permanent Marker', 'Righteous', 'Bungee', 'Arial'];
  const LAYOUTS = [['classic', 'Classic'], ['big', 'Big title'], ['framed', 'Framed'], ['words', 'Words only'], ['mixtape', 'Mixtape'], ['moody', 'Moody'], ['split', 'Split'], ['badge', 'Badge']];
  const LSTYLE = { classic: { f: 'Archivo', t: 'Archivo', look: 'dark' }, big: { f: 'Archivo', t: 'Anton', look: 'black' }, framed: { f: 'Work Sans', t: 'Playfair Display', look: 'paper' }, words: { f: 'Archivo', t: 'Archivo Black', look: 'color' },
    mixtape: { f: 'Caveat', t: 'Permanent Marker', look: 'paper' }, moody: { f: 'Work Sans', t: 'Playfair Display', look: 'night' }, split: { f: 'Space Grotesk', t: 'Space Grotesk', look: 'color' }, badge: { f: 'Righteous', t: 'Bungee', look: 'color2' } };
  const DISP = ['Anton', 'Archivo Black', 'Bungee', 'Permanent Marker', 'Bebas Neue', 'Righteous', 'Caveat'];
  const SM = { title: 'Title', artist: 'Artist', songs: 'Songs', credits: 'Credits', legal: 'Legal line' };
  const CR = { at: 'home', colId: null, vin: false, part: 'front', tool: 'layouts', sel: null, D: null, src: null, view: 'flat', imgs: {}, local: {}, lay: {}, save: { t: 0, state: '' }, ptr: new Map(), three: null };
  const ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="12" r="8"/><circle cx="11" cy="12" r="2.2"/><path d="M15.5 20.5l5-5 1.5 1.5-5 5h-1.5z"/></svg>';

  /* ---------- small helpers ---------- */
  const uid = () => { let s = ''; while (s.length < 7) s += Math.random().toString(36).slice(2); return s.slice(0, 7); }; /* 7 base36 characters, as the desktop's uid() */
  const clone = o => JSON.parse(JSON.stringify(o));
  const toHex = h => { h = String(h || ''); if (/^#[0-9a-f]{6}$/i.test(h)) return h.toLowerCase(); if (/^#[0-9a-f]{3}$/i.test(h)) return '#' + h.slice(1).split('').map(c => c + c).join('').toLowerCase(); const m = h.match(/\d+/g); return m && m.length >= 3 ? '#' + m.slice(0, 3).map(v => Math.min(255, +v).toString(16).padStart(2, '0')).join('') : '#111111'; };
  const shade = (hex, k) => { const h = toHex(hex); return '#' + [1, 3, 5].map(i => Math.min(255, Math.round(parseInt(h.slice(i, i + 2), 16) * k)).toString(16).padStart(2, '0')).join(''); };
  const lum = hex => { const h = toHex(hex); return (parseInt(h.slice(1, 3), 16) * 299 + parseInt(h.slice(3, 5), 16) * 587 + parseInt(h.slice(5, 7), 16) * 114) / 1000; };
  const inkOf = bg => bg === 'silver' || bg === 'none' ? '#111111' : lum(bg) > 150 ? '#111111' : '#ffffff';
  const fmt = s => { s = Math.max(0, Math.round(+s || 0)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
  const hexA = (hex, a) => { const h = toHex(hex); return 'rgba(' + parseInt(h.slice(1, 3), 16) + ',' + parseInt(h.slice(3, 5), 16) + ',' + parseInt(h.slice(5, 7), 16) + ',' + (a == null ? 1 : a) + ')'; };
  const phone = () => typeof walkPhone === 'function' ? walkPhone() : innerWidth < 900;

  /* ---------- the projects and their designs (the cloud library's cd.designs) ---------- */
  const projects = () => ((st.cloud && st.cloud.cols) || []).filter(c => c && c.type !== 'folder' && !c.mine && !c.archived && !c.example);
  const designs = () => { const cd = st.cloud && st.cloud.cd; return cd && cd.designs && typeof cd.designs === 'object' ? cd.designs : {}; };
  const hasCD = id => { const d = designs()[id]; return !!(d && d.front); };
  const hasVin = id => { const d = designs()[id]; return !!(d && d.vinyl && d.vinyl.vFront); };

  /* ---------- pictures: cloud keys (art:…, cdimg:…) through the signed links; pictures added here from memory ---------- */
  function img(key) {
    if (!key) return null; let e = CR.imgs[key]; if (e) return e.ok ? e.im : null;
    e = CR.imgs[key] = { ok: false, err: false, im: new Image(), wait: [] }; const im = e.im;
    im.onload = () => { e.ok = true; e.wait.splice(0).forEach(f => f(im)); redrawSoon(); };
    im.onerror = () => { e.err = true; e.wait.splice(0).forEach(f => f(null)); };
    if (CR.local[key]) im.src = CR.local[key];
    else links([key]).then(L => { if (L && L[key]) im.src = L[key]; else im.onerror(); }).catch(() => im.onerror());
    return null;
  }
  const imgWait = key => new Promise(res => { const v = img(key); if (v) return res(v); const e = CR.imgs[key]; if (e.err) return res(null); e.wait.push(res); setTimeout(() => res(null), 8000); });
  /* the strongest colours of a cover, most saturated first (the desktop's pcolors, as the iPhone does it) */
  function palette(im) {
    try { const n = 8, c = document.createElement('canvas'); c.width = c.height = n; const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(im, 0, 0, n, n); const d = x.getImageData(0, 0, n, n).data, cols = [];
      for (let i = 0; i < n * n; i++) { const r = d[i * 4], g = d[i * 4 + 1], b = d[i * 4 + 2], mx = Math.max(r, g, b), mn = Math.min(r, g, b), s = mx ? (mx - mn) / mx : 0; cols.push([s * (.4 + mx / 255), '#' + [r, g, b].map(v => v.toString(16).padStart(2, '0')).join('')]); }
      cols.sort((a, b) => b[0] - a[0]); const dist = (a, b) => [1, 3, 5].reduce((s, i) => s + Math.abs(parseInt(a.slice(i, i + 2), 16) - parseInt(b.slice(i, i + 2), 16)), 0), out = [];
      for (const c2 of cols) { if (!out.some(o => dist(o, c2[1]) < 60)) out.push(c2[1]); if (out.length === 3) break; } return out; } catch (e) { return []; }
  }
  /* what a design is made from: the project's name, artist, songs, year, cover and colours */
  async function source(c) {
    const cov = c.cover ? 'art:' + c.cover : null; let pal = [];
    if (cov) { const im = await imgWait(cov); if (im) pal = palette(im); }
    return { name: c.name || 'Untitled', artist: (c.artists && c.artists[0]) || c.artist || '', songs: colTracks(c).map(t => ({ title: t.title || 'Untitled', dur: +t.dur || 0 })),
      year: String(c.targetDate || '').slice(0, 4) || String(new Date().getFullYear()), cover: cov, pal };
  }

  /* ---------- building designs (the desktop's autoDesign, autoVinyl and sxLayoutBuild) ---------- */
  const Lr = o => Object.assign({ id: uid(), op: 1, rot: 0 }, o);
  const Tx = (text, o, F) => Lr(Object.assign({ type: 'text', text, size: 4, color: '#ffffff', font: F || 'Archivo', weight: 400, lh: 1.3, ls: 0, align: 'center', w: 100 }, o));
  const tracklist = (s, credits) => s.songs.map((t, i) => String(i + 1).padStart(2, '0') + '  ' + t.title + (credits ? '' : '  ' + fmt(t.dur))).join('\n') || 'Tracklist';
  function smTag(B, TF) { Object.keys(B).filter(k => SH[k] && B[k] && Array.isArray(B[k].layers)).forEach(k => B[k].layers.forEach(l => { if (!l.sm && l.type === 'text') l.sm = l.tl === 'credits' ? 'credits' : l.tl ? 'songs' : (l.weight || 400) >= 700 || l.font === TF ? 'title' : 'artist'; })); return B; }
  function autoDesign(s) {
    const A = s.artist, cov = s.cover, dark = shade(s.pal[2] || s.pal[0] || '#2a2f3a', .45), lines = tracklist(s, false), credit = tracklist(s, true);
    const fw = SH.front.w, tw = SH.tray.w, th = SH.tray.h, sp = SH.tray.spine, spine = (A + '  ·  ' + s.name).toUpperCase();
    return smTag({
      front: { bg: dark, layers: cov ? [Lr({ type: 'img', src: cov, name: 'Project cover', ar: 1, x: fw / 2, y: fw / 2, w: fw + 6, sm: 'cover' })] : [Tx(s.name, { size: 10, weight: 700, x: fw / 2, y: fw / 2 - 6, w: fw - 16, sm: 'title' }), Tx(A, { size: 5, x: fw / 2, y: fw / 2 + 8, w: fw - 16, sm: 'artist' })] },
      inside: { bg: '#f4f4f2', layers: [Tx(s.name, { size: 5.5, weight: 700, color: '#111111', x: fw / 2, y: 16, w: fw - 20, sm: 'title' }), Tx(credit + '\n\nAll songs by ' + A + '\n© ' + s.year + ' ' + A, { tl: 'credits', tlText: credit, size: 3, color: '#222222', align: 'left', x: fw / 2, y: fw / 2 + 12, w: fw - 24, sm: 'credits' })] },
      tray: { bg: dark, layers: [Tx(s.name.toUpperCase(), { size: 5, weight: 800, ls: .08, x: tw / 2, y: 16, w: tw - 2 * sp - 20, sm: 'title' }), Tx(lines, { name: 'Tracklist', tl: 'simple', tlText: lines, size: 3.3, align: 'left', x: tw / 2, y: th / 2 + 6, w: tw - 2 * sp - 30, sm: 'songs' })] },
      trayIn: { bg: '#f4f4f2', layers: [] },
      spineL: { bg: 'none', layers: [Tx(spine, { size: 3, weight: 700, x: th / 2, y: sp / 2, w: th - 12, sm: 'title' })] },
      spineR: { bg: 'none', layers: [Tx(spine, { size: 3, weight: 700, x: th / 2, y: sp / 2, w: th - 12, sm: 'title' })] },
      disc: { bg: 'silver', layers: cov ? [Lr({ type: 'img', src: cov, name: 'Project cover', ar: 1, x: 60, y: 60, w: 120, sm: 'cover' })] : [Tx(s.name, { font: 'Permanent Marker', size: 7, color: '#111111', x: 60, y: 30, w: 90, rot: -6, sm: 'title' }), Tx(A, { font: 'Permanent Marker', size: 4.5, color: '#111111', x: 60, y: 40, w: 90, rot: -6, sm: 'artist' })] }
    }, 'Archivo');
  }
  function autoVinyl(s) {
    const A = s.artist, cov = s.cover, dark = shade(s.pal[2] || s.pal[0] || '#2a2f3a', .45), lab = toHex(s.pal[0] || '#d8d2c4'), ink = lum(lab) > 150 ? '#111111' : '#ffffff';
    const T = (t, o) => Tx(t, Object.assign({ size: 8, w: 200 }, o)), half = Math.ceil(s.songs.length / 2), sides = [s.songs.slice(0, half), s.songs.slice(half)];
    const list = i => sides[i].map((t, j) => 'AB'[i] + (j + 1) + '  ' + t.title + '  ' + fmt(t.dur)).join('\n') || 'AB'[i] + '1  Song';
    const fw = SH.vFront.w, iw = SH.vInner.w, lw = SH.vLabelA.w, spine = (A + '  ·  ' + s.name).toUpperCase();
    const sideCol = (i, x) => { const t = 'SIDE ' + 'AB'[i] + '\n\n' + list(i), n = t.split('\n').length; return T(t, { name: 'Side ' + 'AB'[i], size: 6.5, align: 'left', x, y: 64 + n * 6.5 * 1.3 / 2, w: 130, sm: 'songs' }); };
    const label = i => ({ bg: lab, layers: [T(s.name, { size: 5.5, weight: 700, color: ink, x: lw / 2, y: 22, w: 72, sm: 'title' }), T(A, { size: 4, color: ink, x: lw / 2, y: 30, w: 72, sm: 'artist' }),
      T('SIDE ' + 'AB'[i], { size: 4.5, weight: 800, ls: .1, color: ink, x: 22, y: lw / 2, w: 24 }), T('33⅓ RPM', { size: 3.2, color: ink, x: lw - 22, y: lw / 2, w: 24 }),
      T(sides[i].map((t, j) => 'AB'[i] + (j + 1) + '  ' + t.title).join('\n'), { name: 'Songs', size: 2.6, color: ink, x: lw / 2, y: 72 + sides[i].length * 1.7, w: 64, sm: 'songs' })] });
    return smTag({
      vFront: { bg: dark, layers: cov ? [Lr({ type: 'img', src: cov, name: 'Project cover', ar: 1, x: fw / 2, y: fw / 2, w: fw + 8, sm: 'cover' })] : [T(s.name, { size: 26, weight: 700, x: fw / 2, y: fw / 2 - 14, w: fw - 40, sm: 'title' }), T(A, { size: 12, x: fw / 2, y: fw / 2 + 18, w: fw - 40, sm: 'artist' })] },
      vBack: { bg: dark, layers: [T(s.name.toUpperCase(), { size: 12, weight: 800, ls: .08, x: fw / 2, y: 32, w: fw - 60, sm: 'title' }), sideCol(0, fw * .27), sideCol(1, fw * .73), T('© ' + s.year + ' ' + A, { size: 5, x: fw / 2, y: fw - 22, w: fw - 60, sm: 'legal' })] },
      vSpine: { bg: dark, layers: [T(spine, { size: 2.6, weight: 700, x: fw / 2, y: 2, w: fw - 24, sm: 'title' })] },
      vInner: { bg: dark, layers: [T(s.name, { size: 12, weight: 700, color: '#ffffff', x: iw / 2, y: 30, w: iw - 40, sm: 'title' }), T(tracklist(s, true) + '\n\nAll songs by ' + A + '\n© ' + s.year + ' ' + A, { name: 'Credits', size: 5.5, color: '#e6e6e6', align: 'left', x: iw / 2, y: iw / 2 + 10, w: iw - 60, sm: 'credits' })] },
      vInnerB: { bg: dark, layers: [T(s.name.toUpperCase(), { size: 9, weight: 800, ls: .08, color: '#ffffff', x: iw / 2, y: 30, w: iw - 40, sm: 'title' }), T(A + '\n© ' + s.year + ' ' + A, { name: 'Credits', size: 5.5, color: '#e6e6e6', x: iw / 2, y: iw - 40, w: iw - 60, sm: 'credits' })] },
      vLabelA: label(0), vLabelB: label(1), inner2: 1
    }, 'Archivo');
  }
  /* one of the eight Simple layouts for the whole CD or vinyl, filled from the project (the desktop's sxLayoutBuild) */
  function layoutBuild(id, s, vin) {
    const st0 = LSTYLE[id], B = vin ? autoVinyl(s) : autoDesign(s), pal = s.pal, cov = s.cover, A = s.artist;
    const acc = pal[0] || '#2f6fde', acc2 = pal[1] || shade(acc, .6), bgOf = { dark: shade(toHex(pal[2] || acc), .45), black: '#0b0b0d', paper: '#f4f4f2', color: acc, night: '#0d0f14', color2: acc2 }[st0.look];
    const F = st0.f, TF = st0.t, T = (text, o) => Tx(text, o, F);
    const IMG = (sh, o) => Lr(Object.assign({ type: 'img', src: cov, name: 'Project cover', ar: 1, x: sh.w / 2, y: sh.h / 2, w: Math.max(sh.w, sh.h) + 2 * BLEED + 1, sm: 'cover' }, o));
    const SHP = o => Lr(Object.assign({ type: 'shape', shape: 'rect', color: '#000000' }, o));
    const ADJ = (im, key, adj, n) => { const sh = SH[key], TW = sh.w + 2 * BLEED, TH = sh.h + 2 * BLEED; return { id: uid(), type: 'adj', name: n, adj, op: 1, rot: 0, x: sh.w / 2, y: sh.h / 2, w: TW, ar: TW / TH, clip: true, sm: 'look:' + im.id + ':' + n.toLowerCase() }; };
    const restyle = (sd, bg) => { sd.bg = bg; const ink = inkOf(bg); sd.layers.forEach(l => { if (l.type !== 'text') return; l.color = ink; const big = (l.weight || 400) >= 700; l.font = big ? TF : F; if (big && DISP.includes(l.font)) l.weight = 400; if (st0.look === 'paper' && l.color === '#ffffff') l.color = '#111111'; }); };
    const keys = Object.keys(B).filter(k => SH[k]);
    keys.forEach(k => restyle(B[k], k === 'spineL' || k === 'spineR' ? 'none' : k === 'trayIn' ? '#f4f4f2' : (k === 'inside' || k === 'vInner' || k === 'vInnerB') && id === 'classic' ? B[k].bg : bgOf));
    if (B.inside && id === 'classic') restyle(B.inside, '#f4f4f2');
    const fk = vin ? 'vFront' : 'front', bk = vin ? 'vBack' : 'tray', dks = vin ? ['vLabelA', 'vLabelB'] : ['disc'], fs = SH[fk], sc = fs.w / 120.65, fw = fs.w, title = s.name;
    const tSize = (txt, w, mx) => Math.min(mx, w / Math.max(3, Array.from(txt).length * .56));
    const front = () => { const im = cov ? IMG(fs) : null;
      switch (id) {
        case 'classic': return cov ? { bg: bgOf, layers: [im] } : { bg: bgOf, layers: [T(title, { size: 10 * sc, weight: 700, font: TF, x: fw / 2, y: fw / 2 - 6 * sc, w: fw - 16 * sc, sm: 'title' }), T(A, { size: 5 * sc, x: fw / 2, y: fw / 2 + 8 * sc, w: fw - 16 * sc, sm: 'artist' })] };
        case 'big': return { bg: cov ? '#000000' : acc, layers: [...(im ? [im] : [SHP({ name: 'Gradient', w: fw + 8, ar: 1, x: fw / 2, y: fw / 2, color: acc, fx: { grad: { on: true, c1: acc, c2: shade(acc2, .5), angle: -90, op: 1 } }, sm: 'bg' })]), SHP({ name: 'Band', w: fw + 8, ar: (fw + 8) / (fw * .34), x: fw / 2, y: fw * .83, op: .62 }), T(title.toUpperCase(), { size: tSize(title, fw - 14 * sc, 18 * sc), font: TF, x: fw / 2, y: fw * .79, w: fw - 12 * sc, sm: 'title' }), T(A, { size: 4.6 * sc, x: fw / 2, y: fw * .925, w: fw - 20 * sc, sm: 'artist' })] };
        case 'framed': return { bg: '#f4f4f2', layers: [...(im ? [IMG(fs, { w: fw * .74, x: fw / 2, y: fw * .42, fx: { stroke: { on: true, size: .5 * sc, c: '#111111', op: 1 } } })] : []), T(title, { size: (im ? 7 : 12) * sc, font: TF, weight: 700, color: '#111111', x: fw / 2, y: im ? fw * .86 : fw * .45, w: fw - 20 * sc, sm: 'title' }), T(A, { size: 4.4 * sc, font: TF, italic: true, color: '#333333', x: fw / 2, y: im ? fw * .93 : fw * .58, w: fw - 20 * sc, sm: 'artist' })] };
        case 'words': return { bg: acc, layers: [T(title.toUpperCase(), { size: tSize(title, fw - 14 * sc, 26 * sc), font: TF, color: inkOf(acc), x: fw / 2, y: fw * .45, w: fw - 12 * sc, sm: 'title' }), T(A, { size: 5 * sc, align: 'left', color: inkOf(acc), x: 10 * sc + (fw * .6) / 2, y: fw * .88, w: fw * .6, sm: 'artist' })] };
        case 'mixtape': return { bg: '#f4f4f2', layers: [...(im ? [SHP({ name: 'Photo paper', color: '#ffffff', w: fw * .7, ar: .86, x: fw / 2, y: fw * .45, rot: -4, fx: { shadow: { on: true, dist: 1.2 * sc, size: 2 * sc, op: .35, angle: 120, c: '#000000' } } }), IMG(fs, { w: fw * .6, x: fw / 2 - .4 * sc, y: fw * .41, rot: -4 })] : []), T(title, { size: tSize(title, fw - 20 * sc, 11 * sc), font: TF, color: '#111111', x: fw / 2, y: im ? fw * .86 : fw * .45, w: fw - 16 * sc, rot: -3, sm: 'title' }), T(A, { size: 4.5 * sc, color: '#333333', font: F, x: fw / 2, y: im ? fw * .94 : fw * .6, w: fw - 20 * sc, sm: 'artist' })] };
        case 'moody': { const ls = [T(title, { size: tSize(title, fw - 20 * sc, 12 * sc), font: TF, weight: 700, color: '#ffffff', x: fw / 2, y: fw / 2, w: fw - 16 * sc, fx: { glow: { on: true, size: 2.5 * sc, c: '#ffffff', op: .55 } }, sm: 'title' }), T(A.toUpperCase(), { size: 3.6 * sc, ls: .2, color: '#e6e6e6', x: fw / 2, y: fw / 2 + 11 * sc, w: fw - 20 * sc, sm: 'artist' })];
          return im ? { bg: '#000000', layers: [im, ADJ(im, fk, { k: 'sxadj', b: -38, c: 10, s: -60, w: 0 }, 'Moody'), ...ls] } : { bg: '#0d0f14', layers: ls }; }
        case 'split': return { bg: acc, layers: [...(im ? [im] : []), SHP({ name: 'Colour block', color: acc, w: fw + 8, ar: (fw + 8) / (fw * (im ? .36 : 1) + 4), x: fw / 2, y: im ? fw * .82 + 1 : fw / 2 }), T(title, { size: 8 * sc, font: TF, weight: 700, align: 'left', color: inkOf(acc), x: 8 * sc + fw * .4, y: im ? fw * .77 : fw * .45, w: fw * .8, sm: 'title' }), T(A, { size: 4.6 * sc, font: F, align: 'left', color: inkOf(acc), x: 8 * sc + fw * .4, y: im ? fw * .87 : fw * .55, w: fw * .8, sm: 'artist' })] };
        case 'badge': return { bg: acc2, layers: [SHP({ name: 'Badge', shape: 'ellipse', color: acc, w: fw * .74, ar: 1, x: fw / 2, y: fw * .46 }), T(title.toUpperCase(), { size: tSize(title, fw * .6, 12 * sc), font: TF, color: inkOf(acc), x: fw / 2, y: fw * .46, w: fw * .62, sm: 'title' }), T(A, { size: 5 * sc, font: F, color: inkOf(acc2), x: fw / 2, y: fw * .91, w: fw - 20 * sc, sm: 'artist' })] };
      } };
    B[fk] = front() || B[fk];
    if (id === 'moody' && cov) { const bs = SH[bk], im = IMG(bs, { w: Math.max(bs.w, bs.h) + 8 }); B[bk].layers.unshift(im, ADJ(im, bk, { k: 'sxadj', b: -60, c: 0, s: -70, w: 0 }, 'Moody')); }
    if (id === 'split' && !vin) restyle(B[bk], acc2);
    dks.forEach(dk => { const ds = SH[dk], k2 = ds.w / 120, sd = B[dk];
      if (vin) { if (id === 'badge') restyle(sd, acc); return; }
      if (id === 'classic') return;
      if (id === 'mixtape') { B[dk] = { bg: 'silver', layers: [T(title, { font: 'Permanent Marker', size: 7, color: '#111111', x: 60, y: 30, w: 90, rot: -6, sm: 'title' }), T(A, { font: 'Permanent Marker', size: 4.5, color: '#111111', x: 60, y: 40, w: 90, rot: -6, sm: 'artist' })] }; return; }
      if (id === 'moody' && cov) { const im = IMG(ds, { w: 122 }); B[dk] = { bg: '#000000', layers: [im, ADJ(im, dk, { k: 'sxadj', b: -38, c: 10, s: -60, w: 0 }, 'Moody'), T(title, { size: 6, font: TF, weight: 700, x: 60, y: 30, w: 80, fx: { glow: { on: true, size: 1.5, c: '#ffffff', op: .5 } }, sm: 'title' })] }; return; }
      if (id === 'big' && cov) { const im = IMG(ds, { w: 122 }); B[dk] = { bg: '#000000', layers: [im, T(title.toUpperCase(), { size: 7, font: TF, x: 60, y: 96, w: 70, sm: 'title' })] }; return; }
      const bg = id === 'framed' ? '#ffffff' : id === 'badge' ? acc2 : bgOf, ink = inkOf(bg), ls = [];
      if (id === 'badge') ls.push(SHP({ name: 'Badge ring', shape: 'ellipse', color: acc, w: 76, ar: 1, x: 60, y: 60 }));
      ls.push(T(id === 'words' || id === 'badge' || id === 'big' ? title.toUpperCase() : title, { size: 6.5 * k2, font: TF, weight: 700, color: id === 'badge' ? inkOf(acc) : ink, x: 60, y: 31, w: 74, sm: 'title' }), T(A, { size: 4 * k2, font: F, color: id === 'badge' ? inkOf(acc) : ink, x: 60, y: 40, w: 74, sm: 'artist' }), T('© ' + s.year + ' ' + A, { size: 2.6, font: F, color: ink, x: 60, y: 98, w: 60, sm: 'legal' }));
      B[dk] = { bg, layers: ls }; });
    return smTag(B, TF);
  }
  /* a design as the desktop expects it: CD panels at the top (each with a string bg and a layers array, trayIn and both spines present),
     the vinyl under .vinyl with inner2: 1 (the desktop's vinylOf migration first, so an old sleeve keeps its look) */
  function fixPanels(D, keys) { keys.forEach(k => { const p = D[k] && typeof D[k] === 'object' && !Array.isArray(D[k]) ? D[k] : (D[k] = {}); if (typeof p.bg !== 'string') p.bg = k === 'spineL' || k === 'spineR' ? 'none' : k === 'trayIn' ? '#f4f4f2' : '#111111'; if (!Array.isArray(p.layers)) p.layers = []; p.layers = p.layers.filter(l => l && typeof l === 'object'); }); }
  function normalise(D, s) {
    D = D && typeof D === 'object' && !Array.isArray(D) ? D : {};
    if (!D.front) { const A = autoDesign(s); CD_KEYS.forEach(k => { if (!D[k]) D[k] = A[k]; }); }
    fixPanels(D, CD_KEYS); if (!D.$) D.$ = { id: uid(), name: 'Design 1', n: 1, cover: null };
    if (D.vinyl && typeof D.vinyl === 'object') { const V0 = D.vinyl; if (!V0.vInnerB && V0.vInner) V0.vInnerB = { bg: V0.vInner.bg || '#111111', layers: [] }; fixPanels(V0, VIN_KEYS);
      if (!V0.inner2) { const I = V0.vInner, bb = toHex(V0.vBack.bg === 'none' || V0.vBack.bg === 'silver' ? '#111111' : V0.vBack.bg); if (I.bg === '#f4f4f2') { I.bg = bb; if (lum(bb) < 150) I.layers.forEach(L => { if (L.color === '#111111') L.color = '#ffffff'; else if (L.color === '#222222') L.color = '#e6e6e6'; }); } V0.inner2 = 1; } }
    else delete D.vinyl;
    return D;
  }
  const doc = () => CR.vin ? CR.D.vinyl : CR.D; /* the open document: the CD (the design itself) or its vinyl */
  const panel = () => doc()[CR.part];

  /* ---------- drawing (the desktop's paintSheet, drawLayer, layerBody and paintBg) ---------- */
  const layerH = L => (L.type !== 'text' ? L.w / (L.ar || 1) : Math.max(1, String(L.text).split('\n').length) * L.size * (L.lh == null ? 1.3 : L.lh)) * (L.sy || 1);
  const fontSpec = (L, px) => (L.italic ? 'italic ' : '') + (L.weight || 400) + ' ' + px + 'px "' + (L.font || 'Archivo') + '", Arial, sans-serif';
  const FONT_CSS = 'https://fonts.googleapis.com/css2?family=Anton&family=Archivo+Black&family=Archivo:ital,wght@0,400;0,700;0,800;1,400&family=Bebas+Neue&family=Bungee&family=Caveat:wght@400;700&family=Oswald:wght@400;700&family=Permanent+Marker&family=Playfair+Display:ital,wght@0,400;0,700;1,400&family=Righteous&family=Space+Grotesk:wght@400;700&family=Work+Sans:ital,wght@0,400;0,700;1,400&display=swap';
  const fontAsked = {};
  function fontsOn() { if (document.getElementById('cr-fonts')) return; const l = document.createElement('link'); l.id = 'cr-fonts'; l.rel = 'stylesheet'; l.href = FONT_CSS; document.head.appendChild(l);
    if (document.fonts && document.fonts.addEventListener) document.fonts.addEventListener('loadingdone', () => redrawSoon()); }
  function fontWant(L) { const k = fontSpec(L, 20); if (fontAsked[k] || !document.fonts || !document.fonts.load) return; fontAsked[k] = 1; document.fonts.load(k).then(() => redrawSoon()).catch(() => { }); }
  function paintBg(x, bg, W, H, o) {
    if (bg === 'none') return; if (o) { x.save(); x.translate(o, o); paintBg(x, bg, W, H); x.restore(); return; }
    if (bg === 'silver') { const g = x.createRadialGradient(W / 2, H / 2, 0, W / 2, H / 2, W / 2); g.addColorStop(0, '#c9c9cf'); g.addColorStop(.22, '#ececf0'); g.addColorStop(.6, '#c2c2c8'); g.addColorStop(1, '#e2e2e6'); x.fillStyle = g; x.fillRect(0, 0, W, H);
      if (x.createConicGradient) { const k = x.createConicGradient(.4, W / 2, H / 2); ['#ff9a9a30', '#ffe08030', '#9dffb230', '#8fd2ff30', '#d2a0ff30', '#ff9a9a30'].forEach((c, i, a) => k.addColorStop(i / (a.length - 1), c)); x.fillStyle = k; x.fillRect(0, 0, W, H); } }
    else { x.fillStyle = bg || '#ffffff'; x.fillRect(0, 0, W, H); }
  }
  const lookFilter = a => a.k === 'sxblur' ? 'blur(3px)' : 'brightness(' + (1 + (+a.b || 0) / 200) + ') contrast(' + (1 + (+a.c || 0) / 100) + ') saturate(' + Math.max(0, 1 + (+a.s || 0) / 100) + ')' + ((+a.w || 0) ? ' sepia(' + Math.max(0, (+a.w || 0) / 250) + ')' : '');
  function layerBody(x, L, p, w, h, look) {
    if (L.type === 'shape') { x.fillStyle = L.color || '#ffffff'; x.beginPath(); if (L.shape === 'ellipse') x.ellipse(0, 0, w / 2, h / 2, 0, 0, Math.PI * 2); else if (L.radius && x.roundRect) x.roundRect(-w / 2, -h / 2, w, h, L.radius * p); else x.rect(-w / 2, -h / 2, w, h); x.fill(); return; }
    if (L.type === 'img') { const im = img(L.src);
      if (im) { if (look) x.filter = lookFilter(look); const c = Array.isArray(L.crop) && L.crop.length === 4 ? L.crop : null, iw = im.naturalWidth, ih = im.naturalHeight;
        if (c) x.drawImage(im, c[0] * iw, c[1] * ih, (c[2] - c[0]) * iw, (c[3] - c[1]) * ih, -w / 2, -h / 2, w, h); else x.drawImage(im, -w / 2, -h / 2, w, h); x.filter = 'none'; }
      else { x.fillStyle = 'rgba(128,128,128,.25)'; x.fillRect(-w / 2, -h / 2, w, h); x.strokeStyle = 'rgba(128,128,128,.8)'; x.setLineDash([4, 4]); x.strokeRect(-w / 2, -h / 2, w, h); x.setLineDash([]); }
      return; }
    if (L.type !== 'text') return;
    fontWant(L); if (L.sy && L.sy !== 1) x.scale(1, L.sy);
    x.fillStyle = L.color || '#ffffff'; x.font = fontSpec(L, L.size * p); x.textBaseline = 'middle';
    const al = L.align || 'center', lines = String(L.text).split('\n').map(t => L.caps ? t.toUpperCase() : t), lh = L.size * (L.lh == null ? 1.3 : L.lh) * p, ax = al === 'left' ? -w / 2 : al === 'right' ? w / 2 : 0, sp = (L.ls || 0) * L.size * p;
    lines.forEach((ln, i) => { const y = (i - (lines.length - 1) / 2) * lh, ch = Array.from(ln);
      const spaced = (k, a0) => { const ws = ch.map(c => x.measureText(c).width), tw = ws.reduce((a, b) => a + b, 0) + sp * Math.max(0, ch.length - 1); let cx = al === 'left' ? a0 : al === 'right' ? a0 - tw : -tw / 2; x.textAlign = 'left'; ch.forEach((c, j) => { x.fillText(c, cx, y); cx += ws[j] + sp; }); };
      if (L.fit !== false) { const tw = x.measureText(ln).width + sp * Math.max(0, ch.length - 1); if (tw > w && tw > 0) { x.save(); x.scale(w / tw, 1); const k = tw / w; if (!sp) { x.textAlign = al; x.fillText(ln, ax * k, y); } else spaced(k, ax * k); x.restore(); return; } }
      if (!sp) { x.textAlign = al; x.fillText(ln, ax, y); return; } spaced(1, ax); });
  }
  function drawLayer(x, L, p, look) {
    x.save(); x.globalAlpha = L.op == null ? 1 : L.op; x.translate(L.x * p, L.y * p); x.rotate((L.rot || 0) * Math.PI / 180); if (L.flipX || L.flipY) x.scale(L.flipX ? -1 : 1, L.flipY ? -1 : 1);
    if (L.skx || L.sky) x.transform(1, Math.tan((L.sky || 0) * Math.PI / 180), Math.tan((L.skx || 0) * Math.PI / 180), 1, 0, 0);
    const w = L.w * p, h = layerH(L) * p, f = L.fx || {}, on = k => f[k] && f[k].on, mm = v => (v || 0) * p;
    const fancy = (L.blend && L.blend !== 'source-over') || (L.fill == null ? 1 : L.fill) < 1 || ['stroke', 'shadow', 'glow', 'color', 'grad'].some(on);
    if (!fancy) { layerBody(x, L, p, w, h, look); x.restore(); return; }
    const m = Math.ceil(Math.max(on('stroke') ? mm(f.stroke.size) : 0, on('glow') ? mm(f.glow.size) * 2 : 0, on('shadow') ? mm(f.shadow.dist) + mm(f.shadow.size) * 2 : 0) + 4);
    let W = Math.ceil(w + 2 * m), Hh = Math.ceil(h + 2 * m); const k = Math.min(1, 4096 / Math.max(W, Hh, 1)); W = Math.max(1, Math.ceil(W * k)); Hh = Math.max(1, Math.ceil(Hh * k));
    const mk = () => { const c = document.createElement('canvas'); c.width = W; c.height = Hh; return c; };
    const oc = mk(), o = oc.getContext('2d'); o.setTransform(k, 0, 0, k, W / 2, Hh / 2); layerBody(o, L, p, w, h, look); o.setTransform(1, 0, 0, 1, 0, 0);
    if (on('color')) { o.globalCompositeOperation = 'source-atop'; o.fillStyle = hexA(f.color.c, f.color.op == null ? 1 : f.color.op); o.fillRect(0, 0, W, Hh); }
    if (on('grad')) { const a = (f.grad.angle || 0) * Math.PI / 180, cx = W / 2, cy = Hh / 2, r = Math.max(W, Hh) / 2, g = o.createLinearGradient(cx - Math.cos(a) * r, cy + Math.sin(a) * r, cx + Math.cos(a) * r, cy - Math.sin(a) * r); g.addColorStop(0, hexA(f.grad.c1 || '#000000', f.grad.op == null ? 1 : f.grad.op)); g.addColorStop(1, hexA(f.grad.c2 || '#ffffff', f.grad.op == null ? 1 : f.grad.op)); o.globalCompositeOperation = 'source-atop'; o.fillStyle = g; o.fillRect(0, 0, W, Hh); }
    let out = oc;
    if (on('stroke')) { const sc = mk(), so = sc.getContext('2d'); so.drawImage(oc, 0, 0); so.globalCompositeOperation = 'source-in'; so.fillStyle = hexA(f.stroke.c || '#000000', f.stroke.op == null ? 1 : f.stroke.op); so.fillRect(0, 0, W, Hh);
      const r = Math.max(.5, mm(f.stroke.size) * k), stc = mk(), sx = stc.getContext('2d'), n = Math.min(48, Math.max(12, Math.round(r * 2))); for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2; sx.drawImage(sc, Math.cos(a) * r, Math.sin(a) * r); } sx.drawImage(oc, 0, 0); out = stc; }
    x.globalCompositeOperation = L.blend || 'source-over'; const op = L.op == null ? 1 : L.op, fill = L.fill == null ? 1 : L.fill, put = () => x.drawImage(out, -W / 2 / k, -Hh / 2 / k, W / k, Hh / k);
    if (on('shadow') || on('glow')) { const tr = x.getTransform(), sc = Math.hypot(tr.a, tr.b);
      for (const [kk, dx, dy] of [['shadow', Math.cos(((f.shadow || {}).angle == null ? 120 : f.shadow.angle) * Math.PI / 180), -Math.sin(((f.shadow || {}).angle == null ? 120 : f.shadow.angle) * Math.PI / 180)], ['glow', 0, 0]]) { if (!on(kk)) continue; const e = f[kk];
        x.save(); x.globalAlpha = op; const far = 1e5; x.shadowColor = hexA(e.c || (kk === 'glow' ? '#ffffff' : '#000000'), e.op == null ? (kk === 'glow' ? .75 : .6) : e.op); x.shadowBlur = mm(e.size || 1) * sc * (kk === 'glow' ? 1.5 : 1);
        x.setTransform(1, 0, 0, 1, 0, 0); x.shadowOffsetX = far + dx * mm(e.dist || 0) * sc; x.shadowOffsetY = dy * mm(e.dist || 0) * sc; x.translate(-far, 0); x.transform(tr.a, tr.b, tr.c, tr.d, tr.e, tr.f); put(); x.restore(); } }
    x.globalAlpha = op * fill; put(); x.restore();
  }
  function drawLayers(x, ls, p, fit) { ls.forEach((L, i) => { if (!L || L.hidden || L.type === 'adj') return; const nx = ls[i + 1], look = L.type === 'img' && nx && nx.type === 'adj' && !nx.hidden && nx.clip && nx.adj ? nx.adj : null;
    try { drawLayer(x, fit && L.type === 'text' && L.fit == null ? Object.assign({}, L, { fit: true }) : L, p, look); } catch (e) { } }); }
  const trayBg = D => D && D.tray && !D.tray.off ? D.tray.bg : 'none';
  function stripX(x, side, p) { const sp = SH.tray.spine, ex = side === 'L' ? sp : SH.tray.w; if (side === 'R') { x.translate(ex * p, 0); x.rotate(Math.PI / 2); } else { x.translate((ex - sp) * p, SH.tray.h * p); x.rotate(-Math.PI / 2); } }
  /* one sheet: M is the margin around the trim (mm); real: as it looks on the thing itself (a disc cut round, with its hole) */
  function paintSheet(x, key, sd, p, D, M, real) {
    const sh = SH[key], W = (sh.w + 2 * M) * p, H = (sh.h + 2 * M) * p, off = !!sd.off && !sh.v;
    x.clearRect(0, 0, W, H); if (off && key !== 'tray') return; x.save();
    if (sh.disc && real) { x.beginPath(); x.arc(W / 2, H / 2, (key === 'disc' ? 58 : sh.w / 2) * p, 0, Math.PI * 2); x.clip(); }
    if (!off) paintBg(x, sd.bg === 'none' && sh.strip && D ? trayBg(D) : sd.bg, W, H); x.translate(M * p, M * p);
    const sp = SH.tray.spine, sOff = side => !!(D && D['spine' + side] && D['spine' + side].off);
    const busy = key === 'tray' && D ? ['L', 'R'].filter(s2 => { const ss = D['spine' + s2]; return ss && !sOff(s2) && (ss.bg !== 'none' || ss.layers.some(l => !l.hidden)); }) : [];
    if (busy.length) { x.save(); x.beginPath(); const l0 = busy.includes('L') ? sp : -M, r0 = busy.includes('R') ? sh.w - sp : sh.w + M; x.rect(l0 * p, -M * p, (r0 - l0) * p, (sh.h + 2 * M) * p); x.clip(); }
    if (!off) drawLayers(x, sd.layers, p, !!sh.strip); if (busy.length) x.restore();
    if (key === 'tray' && D) ['L', 'R'].forEach(side => { const ss = D['spine' + side]; if (!ss) return; const ex = side === 'L' ? sp : sh.w;
      if (sOff(side)) { x.clearRect((side === 'L' ? -M : ex - sp) * p, -M * p, (sp + M) * p, (sh.h + 2 * M) * p); return; }
      x.save(); x.beginPath(); x.rect((ex - sp) * p, -M * p, sp * p, (sh.h + 2 * M) * p); x.clip(); stripX(x, side, p); const s2 = SH['spine' + side];
      if (ss.bg !== 'none') paintBg(x, ss.bg, (s2.w + 2 * M) * p, (s2.h + 2 * M) * p, -M * p); else if (busy.includes(side) && !off) paintBg(x, sd.bg, (s2.w + 2 * M) * p, (s2.h + 2 * M) * p, -M * p);
      drawLayers(x, ss.layers, p, true); x.restore(); });
    x.restore();
    if (sh.disc && real) { x.save(); x.globalCompositeOperation = 'destination-out'; x.beginPath(); x.arc(W / 2, H / 2, (sh.hole || 7.5) * p, 0, Math.PI * 2); x.fill(); x.restore(); }
  }
  /* the print guides: blue bleed, pink trim, green safe area (CD100: 3.175 mm inside the trim; the disc prints from 23 to 118 mm round a 15 mm hole) */
  const BL = '#4aa3ff', PK = '#ff4fa3', GR = '#33d17a';
  function paintGuides(x, key, p, M) {
    const sh = SH[key], B = M * p, W = (sh.w + 2 * M) * p, H = (sh.h + 2 * M) * p, lw = Math.max(1.5, p * .25);
    x.save(); x.lineWidth = lw;
    const box = (x0, y0, w, h, col, dash) => { x.strokeStyle = col; x.setLineDash(dash ? [6, 5] : []); x.strokeRect(B + x0 * p, B + y0 * p, w * p, h * p); };
    const ring = (d, col, dash) => { x.strokeStyle = col; x.setLineDash(dash ? [6, 5] : []); x.beginPath(); x.arc(W / 2, H / 2, d / 2 * p, 0, Math.PI * 2); x.stroke(); };
    x.strokeStyle = BL; x.strokeRect(lw / 2, lw / 2, W - lw, H - lw);
    if (sh.disc) {
      x.fillStyle = 'rgba(12,12,14,.4)'; x.beginPath(); x.rect(0, 0, W, H); x.arc(W / 2, H / 2, sh.w / 2 * p, 0, Math.PI * 2, true); x.fill();
      if (key === 'disc') { ring(120, PK); ring(118, GR); ring(23, GR); x.fillStyle = 'rgba(12,12,14,.65)'; x.beginPath(); x.arc(W / 2, H / 2, 7.5 * p, 0, Math.PI * 2); x.fill(); ring(15, BL); }
      else { ring(sh.w, PK); ring(sh.w - 8, GR); x.fillStyle = 'rgba(12,12,14,.65)'; x.beginPath(); x.arc(W / 2, H / 2, sh.hole * p, 0, Math.PI * 2); x.fill(); ring(sh.hole * 2, BL); }
    } else {
      x.fillStyle = 'rgba(12,12,14,.35)'; x.beginPath(); x.rect(0, 0, W, H); x.rect(B, B, sh.w * p, sh.h * p); x.fill('evenodd');
      box(0, 0, sh.w, sh.h, PK);
      const s = sh.v ? (key === 'vSpine' ? .6 : 6.35) : sh.strip ? 1.3 : 3.175;
      if (key === 'tray') { const sp = sh.spine; box(9.13, s, sh.w - 18.26, sh.h - 2 * s, GR); box(1.3, s, sp - 2.6, sh.h - 2 * s, GR); box(sh.w - sp + 1.3, s, sp - 2.6, sh.h - 2 * s, GR);
        x.strokeStyle = PK; x.setLineDash([6, 5]); [sp, sh.w - sp].forEach(fx => { x.beginPath(); x.moveTo(B + fx * p, 0); x.lineTo(B + fx * p, H); x.stroke(); }); }
      else box(s, s, sh.w - 2 * s, sh.h - 2 * s, GR);
    }
    x.restore();
  }

  /* ---------- the flat view ---------- */
  let raf = 0; function redrawSoon() { if (raf) return; raf = requestAnimationFrame(() => { raf = 0; redraw(); }); }
  function redraw() {
    if (CR.at === 'home') return homeThumbs(); if (CR.at !== 'ed' || !CR.D) return;
    layThumbs(); if (CR.view === '3d') return threeSoon();
    const cv = document.getElementById('cr-cv'), stg = document.getElementById('cr-stage'); if (!cv || !stg) return;
    const sh = SH[CR.part], M = GB, aw = stg.clientWidth - 40, ah = stg.clientHeight - 96, p = Math.max(.5, Math.min(aw / (sh.w + 2 * M), ah / (sh.h + 2 * M))), dpr = Math.min(2, devicePixelRatio || 1);
    const W = (sh.w + 2 * M) * p, H = (sh.h + 2 * M) * p; CR.p = p;
    if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); cv.style.width = W + 'px'; cv.style.height = H + 'px'; }
    const x = cv.getContext('2d'); x.setTransform(dpr, 0, 0, dpr, 0, 0); paintSheet(x, CR.part, panel(), p, doc(), M, false); paintGuides(x, CR.part, p, M);
    const L = selL(); if (L) { x.save(); x.translate((M + L.x) * p, (M + L.y) * p); x.rotate((L.rot || 0) * Math.PI / 180); const w = L.w * p, h = layerH(L) * p; x.lineWidth = 2; x.strokeStyle = '#ffffff'; x.setLineDash([]); x.strokeRect(-w / 2 - 2, -h / 2 - 2, w + 4, h + 4); x.strokeStyle = '#2f7bff'; x.setLineDash([7, 5]); x.strokeRect(-w / 2 - 2, -h / 2 - 2, w + 4, h + 4); x.restore(); }
  }
  const selL = () => CR.sel && panel() ? panel().layers.find(l => l && l.id === CR.sel) : null;
  function hit(mx, my) { const ls = panel().layers; for (let i = ls.length - 1; i >= 0; i--) { const L = ls[i]; if (!L || L.hidden || L.type === 'adj' || L.lock || L.locked) continue;
    const a = -(L.rot || 0) * Math.PI / 180, dx = mx - L.x, dy = my - L.y, lx = dx * Math.cos(a) - dy * Math.sin(a), ly = dx * Math.sin(a) + dy * Math.cos(a); if (Math.abs(lx) <= L.w / 2 && Math.abs(ly) <= layerH(L) / 2) return L; } return null; }
  const mmAt = (cv, e) => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) / CR.p - GB, (e.clientY - r.top) / CR.p - GB]; };
  function scaleL(L, k) { if (!L) return; const w = Math.max(2, Math.min(1200, L.w * k)), kk = w / L.w; L.w = +w.toFixed(3); if (L.type === 'text') L.size = +Math.max(.5, L.size * kk).toFixed(3); changed(); }
  function wireStage() {
    const cv = document.getElementById('cr-cv'); if (!cv) return;
    cv.onpointerdown = e => { cv.setPointerCapture(e.pointerId); const [mx, my] = mmAt(cv, e); CR.ptr.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (CR.ptr.size === 2) { const P = [...CR.ptr.values()]; CR.pinch = { d: Math.hypot(P[0].x - P[1].x, P[0].y - P[1].y), w: (selL() || {}).w }; CR.drag = null; return; }
      const L = hit(mx, my); CR.sel = L ? L.id : null; CR.drag = L ? { id: L.id, mx, my, x: L.x, y: L.y } : null; if (L) cv.classList.add('drag'); toolPaint(); redraw(); };
    cv.onpointermove = e => { if (!CR.ptr.has(e.pointerId)) return; CR.ptr.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (CR.pinch && CR.ptr.size === 2) { const P = [...CR.ptr.values()], d = Math.hypot(P[0].x - P[1].x, P[0].y - P[1].y), L = selL(); if (L && CR.pinch.w && CR.pinch.d) scaleL(L, (CR.pinch.w * d / CR.pinch.d) / L.w); return; }
      const D0 = CR.drag; if (!D0) return; const L = selL(); if (!L) return; const [mx, my] = mmAt(cv, e); L.x = +(D0.x + mx - D0.mx).toFixed(3); L.y = +(D0.y + my - D0.my).toFixed(3); changed(); };
    const up = e => { CR.ptr.delete(e.pointerId); if (CR.ptr.size < 2) CR.pinch = null; if (!CR.ptr.size) { CR.drag = null; cv.classList.remove('drag'); } };
    cv.onpointerup = up; cv.onpointercancel = up;
    cv.onwheel = e => { const L = selL(); if (!L) return; e.preventDefault(); scaleL(L, Math.exp(-e.deltaY * .0015)); };
  }
  /* a change: the right spine follows the left one, the view redraws, and the save waits for a pause */
  function changed() { if (!CR.vin && (CR.part === 'spineL')) { const L0 = CR.D.spineL; CR.D.spineR = Object.assign({}, CR.D.spineR || {}, { bg: L0.bg, layers: clone(L0.layers).map(l => Object.assign(l, { id: uid() })) }); }
    redrawSoon(); saveSoon(); }

  /* ---------- saving: the setDesign edit (the web edit log), after a pause ---------- */
  function stPaint() { const el = document.getElementById('cr-st'); if (!el) return; const s = CR.save.state; el.textContent = s === 'wait' ? 'Saving…' : s === 'err' ? 'Not saved: ' + (CR.save.err || 'try again') : s === 'ok' ? 'Saved to your cloud library' : ''; el.classList.toggle('err', s === 'err'); }
  function saveSoon() { CR.save.state = 'wait'; stPaint(); clearTimeout(CR.save.t); CR.save.t = setTimeout(saveNow, 1500); }
  function saveNow() { clearTimeout(CR.save.t); CR.save.t = 0; if (!CR.D || !CR.colId || CR.save.state !== 'wait') return;
    try { edOp({ op: 'setDesign', colId: CR.colId, design: clone(CR.D) }); CR.save.state = 'ok'; } catch (e) { CR.save.state = 'err'; CR.save.err = e.message; try { report('creator-save', e); } catch (x) { } }
    stPaint(); }
  addEventListener('pagehide', () => { if (CR.save.t) saveNow(); });

  /* ---------- pictures added here: made a JPEG (at most 3000 px), uploaded as cdimg:<id>, then used ---------- */
  function pickImage(cb) { const i = document.createElement('input'); i.type = 'file'; i.accept = 'image/jpeg,image/png,image/webp,image/*'; i.hidden = true; document.body.appendChild(i); i.onchange = () => { const f = i.files && i.files[0]; i.remove(); if (f) cb(f); }; i.click(); }
  async function addPicture(f) {
    const u = URL.createObjectURL(f), im = new Image(); im.src = u; try { await im.decode(); } catch (e) { URL.revokeObjectURL(u); throw new Error('That file isn’t a picture this browser can open'); }
    const s = Math.min(1, 3000 / Math.max(im.naturalWidth, im.naturalHeight)), c = document.createElement('canvas'); c.width = Math.max(1, Math.round(im.naturalWidth * s)); c.height = Math.max(1, Math.round(im.naturalHeight * s)); c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); URL.revokeObjectURL(u);
    const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', .9)); if (!blob) throw new Error('The picture could not be prepared');
    const key = 'cdimg:' + uid(); toast('Uploading the picture…');
    await edXhr(null, 'PUT', '/v1/cloud/file/' + encodeURIComponent(key), blob, 'image/jpeg');
    CR.local[key] = URL.createObjectURL(blob); return { key, ar: c.width / c.height };
  }
  function photoAdd() { pickImage(async f => { try { const r = await addPicture(f), sh = SH[CR.part], w = Math.min(sh.w, sh.h) * .6 * Math.max(1, r.ar), L = Lr({ type: 'img', src: r.key, name: 'Photo', ar: r.ar, x: sh.w / 2, y: sh.h / 2, w: +Math.min(w, sh.w).toFixed(3) });
    panel().layers.push(L); CR.sel = L.id; changed(); toolPaint(); toast('Photo added. Drag it to move it; scroll or pinch to resize it.'); } catch (e) { toast(e.message); } }); }
  function photoCover() { pickImage(async f => { try { const r = await addPicture(f), sd = panel(), sh = SH[CR.part]; let L = sd.layers.find(l => l.type === 'img' && l.sm === 'cover') || sd.layers.find(l => l.type === 'img');
    if (L) { const base = L.w / Math.max(1, L.ar || 1); L.src = r.key; L.ar = r.ar; L.w = +(base * Math.max(1, r.ar)).toFixed(3); delete L.crop; } else { L = Lr({ type: 'img', src: r.key, name: 'Project cover', ar: r.ar, x: sh.w / 2, y: sh.h / 2, w: +((Math.max(sh.w, sh.h) + 2 * BLEED + 1) * Math.max(1, r.ar)).toFixed(3), sm: 'cover' }); sd.layers.unshift(L); }
    CR.sel = L.id; changed(); toolPaint(); toast('Cover replaced'); } catch (e) { toast(e.message); } }); }

  /* ---------- song lists: tracklist layers rewritten from the project's songs (the desktop's updateTracklist; the vinyl's sides by name) ---------- */
  function songsUpdate() { const s = CR.src; let n = 0; if (!s) return;
    const fixTl = sd => sd.layers.forEach(L => { if (L.type !== 'text' || !L.tl) return; const t = tracklist(s, L.tl === 'credits'), old = L.tlText || ''; L.text = old && String(L.text).includes(old) ? String(L.text).replace(old, t) : t; L.tlText = t; n++; });
    CD_KEYS.forEach(k => fixTl(CR.D[k]));
    const V0 = CR.D.vinyl; if (V0) { const half = Math.ceil(s.songs.length / 2), sides = [s.songs.slice(0, half), s.songs.slice(half)];
      VIN_KEYS.forEach(k => V0[k].layers.forEach(L => { if (L.type !== 'text') return; const m = /^Side ([AB])$/.exec(L.name || ''); if (m) { const i = m[1] === 'A' ? 0 : 1; L.text = 'SIDE ' + m[1] + '\n\n' + (sides[i].map((t, j) => m[1] + (j + 1) + '  ' + t.title + '  ' + fmt(t.dur)).join('\n') || m[1] + '1  Song'); n++; }
        else if (L.name === 'Songs' && /^vLabel([AB])$/.test(k)) { const i = k === 'vLabelA' ? 0 : 1; L.text = sides[i].map((t, j) => 'AB'[i] + (j + 1) + '  ' + t.title).join('\n'); n++; } else fixTl({ layers: [L] }); })); }
    if (!n) return toast('This design has no song lists to update');
    changed(); toolPaint(); toast('Song lists updated · ' + s.songs.length + (s.songs.length === 1 ? ' song' : ' songs')); }

  /* ---------- pages ---------- */
  function render() {
    fontsOn();
    if (phone()) { CR.at = 'home'; V.innerHTML = header('Creator') + '<div class="cr-note">' + ICON + 'The CD Creator is available in the iPhone app and on the web on a computer.</div>'; return; }
    if (!auth.currentUser) { V.innerHTML = header('Creator') + '<div class="signin"><h1>CD Creator</h1><p>Design a CD or a vinyl for your projects.</p><button class="btn" id="si">Sign in with Google</button></div>'; document.getElementById('si').onclick = signIn; return; }
    if (!st.cloud) { V.innerHTML = header('Creator') + '<div class="empty">Loading…</div>'; loadCloud().then(() => { if (st.tab === 'creator') render(); }).catch(e => { V.innerHTML = header('Creator') + '<div class="empty">' + esc(e.message) + '</div>'; }); return; }
    if (CR.at === 'ed' && CR.D && colOf(CR.colId)) return renderEd();
    CR.at = 'home'; renderHome();
  }
  function renderHome() {
    const P = projects();
    V.innerHTML = header('Creator') + '<div class="cr-home"><div class="cr-new"><button class="btn" data-cr="new-cd">' + ICON.replace('<svg ', '<svg width="20" height="20" ') + ' New CD</button><button class="btn ghost" data-cr="new-vin">New vinyl</button></div>'
      + '<p class="cr-sub">Design the CD or the vinyl for one of your projects: its cases, sleeves, booklet and disc, with a layout to start from. Your design saves to your cloud library, so Compass Music Player on your computer and iPhone opens it too.</p>'
      + '<h3 class="cr-h">Your projects</h3>' + (P.length ? '<div class="cr-grid">' + P.map(c => { const cd = hasCD(c.id), vn = hasVin(c.id);
        return '<button class="cr-card" data-cr="open" data-id="' + esc(c.id) + '"><canvas class="cr-th" data-th="' + esc(c.id) + '" width="360" height="360" style="' + (cd || vn ? '' : esc(colArt(c))) + '"></canvas><b>' + esc(c.name || 'Untitled') + '</b><small>' + (cd && vn ? 'CD and vinyl' : cd ? 'CD' : vn ? 'Vinyl' : 'No design yet') + '</small></button>'; }).join('') + '</div>'
        : '<div class="empty"><p><b>No projects yet</b></p><p>Make a project in your Library, then design its CD or vinyl here.</p></div>') + '</div>';
    homeThumbs();
  }
  function homeThumbs() { V.querySelectorAll('canvas[data-th]').forEach(cv => { const id = cv.dataset.th, D0 = designs()[id]; if (!D0) return; const vin = !D0.front && D0.vinyl, D = vin ? D0.vinyl : D0, key = vin ? 'vFront' : 'front', sd = D[key];
    if (!sd || !Array.isArray(sd.layers)) return; const p = cv.width / SH[key].w, x = cv.getContext('2d'); try { paintSheet(x, key, sd, p, D, 0, true); } catch (e) { } }); }
  function renderEd() {
    const c = colOf(CR.colId), parts = PARTS[CR.vin ? 'vin' : 'cd'], both = hasVin(CR.colId) || !!CR.D.vinyl;
    V.innerHTML = '<div class="cr-ed"><div class="cr-top"><button class="back" data-cr="home">' + I.chevL + ' Creator</button><h2>' + esc(c.name || 'Untitled') + '</h2>'
      + '<span class="cr-fmt" style="display:flex;gap:6px">' + [['cd', 'CD'], ['vin', 'Vinyl']].map(f => '<button class="chip' + ((f[0] === 'vin') === CR.vin ? ' on' : '') + '" data-cr="fmt" data-v="' + f[0] + '"' + (f[0] === 'vin' && !both ? ' title="Make a vinyl for this project"' : '') + '>' + f[1] + (f[0] === 'vin' && !both ? ' +' : '') + '</button>').join('') + '</span>'
      + '<span class="cr-st" id="cr-st" role="status" aria-live="polite"></span></div>'
      + '<div class="cr-parts" role="tablist" aria-label="Parts">' + parts.map(p => '<button class="chip' + (p[0] === CR.part ? ' on' : '') + '" role="tab" aria-selected="' + (p[0] === CR.part) + '" data-cr="part" data-v="' + p[0] + '">' + p[1] + '</button>').join('') + '</div>'
      + '<div class="cr-body"><div class="cr-stage" id="cr-stage"><div class="cr-vw">' + [['flat', 'Flat'], ['3d', '3D']].map(v => '<button class="chip' + (CR.view === v[0] ? ' on' : '') + '" data-cr="view" data-v="' + v[0] + '">' + v[1] + '</button>').join('') + '</div>'
      + (CR.view === '3d' ? '<div class="cr-3d" id="cr-3d"></div><div class="cr-hint">Drag to turn it</div>' : '<canvas class="cr-cv" id="cr-cv" aria-label="' + esc(parts.find(p => p[0] === CR.part)[1]) + ' with print guides"></canvas>'
        + '<div class="cr-leg"><span><i style="background:' + BL + '"></i>Bleed</span><span><i style="background:' + PK + '"></i>Trim</span><span><i style="background:' + GR + '"></i>' + (SH[CR.part].disc && CR.part === 'disc' ? 'Print area' : 'Safe area') + '</span></div><div class="cr-hint">Drag to move · scroll or pinch to resize</div>')
      + '</div><aside class="cr-side"><div class="cr-tabs" role="tablist" aria-label="Tools">' + [['layouts', 'Layouts'], ['photo', 'Photo'], ['text', 'Text'], ['bg', 'Background'], ['songs', 'Song list']].map(t => '<button class="chip' + (CR.tool === t[0] ? ' on' : '') + '" role="tab" aria-selected="' + (CR.tool === t[0]) + '" data-cr="tool" data-v="' + t[0] + '">' + t[1] + '</button>').join('') + '</div><div id="cr-tool"></div></aside></div></div>';
    stPaint(); toolPaint(); wireStage(); if (CR.view === '3d') threeMount(); else threeDrop(); requestAnimationFrame(redraw);
  }
  function toolPaint() {
    const el = document.getElementById('cr-tool'); if (!el || !CR.D) return; const sd = panel(), what = CR.vin ? 'vinyl' : 'CD', L = selL();
    if (CR.tool === 'layouts') { el.innerHTML = '<p class="cr-p">Start from a layout. It redoes the whole ' + what + ' with your cover, title, artist and songs.</p><div class="cr-lays">' + LAYOUTS.map(l => '<button class="cr-lay" data-cr="layout" data-v="' + l[0] + '"><canvas data-lay="' + l[0] + '" width="220" height="220"></canvas>' + l[1] + '</button>').join('') + '</div>'; layThumbs(); return; }
    if (CR.tool === 'photo') { el.innerHTML = '<p class="cr-p">Add a photo to this part, or put a new picture in place of the cover.</p><div class="cr-btns"><button class="btn" data-cr="photo-add">Add a photo</button><button class="btn ghost" data-cr="photo-cover">Replace the cover</button>'
      + (L && L.type === 'img' ? '<button class="btn ghost" data-cr="photo-del">Remove the selected picture</button>' : '') + '</div><p class="cr-p">Drag a picture on the left to move it. Scroll, or pinch on a trackpad, to make it bigger or smaller.</p>'; return; }
    if (CR.tool === 'text') { const T = sd.layers.filter(l => l && l.type === 'text' && SM[l.sm]);
      el.innerHTML = T.length ? T.map(l => '<div class="cr-tx' + (l.id === CR.sel ? ' on' : '') + '" data-tx="' + esc(l.id) + '"><label for="tx-' + esc(l.id) + '">' + SM[l.sm] + '</label><textarea class="cr-in" id="tx-' + esc(l.id) + '" data-f="text" rows="' + Math.min(8, String(l.text).split('\n').length) + '">' + esc(l.text) + '</textarea>'
        + '<div class="cr-row"><select class="cr-in" data-f="font" aria-label="Font">' + (FONTS.includes(l.font) ? FONTS : [l.font].concat(FONTS)).map(f => '<option' + (f === l.font ? ' selected' : '') + '>' + esc(f) + '</option>').join('') + '</select><input class="cr-in" type="number" data-f="size" min="0.5" max="80" step="0.1" value="' + (+l.size).toFixed(1) + '" aria-label="Size in mm" title="Size (mm)"><input type="color" data-f="color" value="' + toHex(l.color) + '" aria-label="Colour"></div></div>').join('')
        : '<p class="cr-p">This part has no title, artist or song text. Try a layout, or another part.</p>'; return; }
    if (CR.tool === 'bg') { const cur = sd.bg, pal = (CR.src && CR.src.pal) || [], sw = [...new Set(pal.map(toHex).concat(['#111111', '#0b0b0d', '#f4f4f2', '#ffffff', '#2a2f3a', '#7a1f2b', '#1f4f7a', '#2f6b3f']))];
      const extra = CR.part === 'disc' ? [['silver', 'Silver disc']] : SH[CR.part].strip ? [['none', 'Same as the back']] : [];
      el.innerHTML = '<p class="cr-p">The colour of this part' + (CR.part === 'spineL' ? ' (both spines)' : '') + '.</p><div class="cr-sw">' + sw.map(h => '<button data-cr="bg" data-v="' + h + '" class="' + (h === cur ? 'on' : '') + '" style="background:' + h + '" aria-label="' + h + '" title="' + h + '"></button>').join('') + '</div>'
        + '<div class="cr-row" style="grid-template-columns:auto 46px;justify-content:start"><label class="cr-p" style="margin:0" for="cr-bgc">Any colour</label><input type="color" id="cr-bgc" value="' + (cur === 'none' || cur === 'silver' ? '#111111' : toHex(cur)) + '"></div>'
        + (extra.length ? '<div class="cr-btns" style="margin-top:14px">' + extra.map(e => '<button class="btn ghost" data-cr="bg" data-v="' + e[0] + '">' + e[1] + (cur === e[0] ? ' ✓' : '') + '</button>').join('') + '</div>' : ''); return; }
    if (CR.tool === 'songs') { const n = CR.src ? CR.src.songs.length : 0; el.innerHTML = '<p class="cr-p">Rewrite the song lists on every part of this design from the project’s songs (' + n + (n === 1 ? ' song' : ' songs') + ' now). Fonts, sizes, colours and places stay as they are.</p><div class="cr-btns"><button class="btn" data-cr="songs">Update song list</button></div>'; }
  }
  function layThumbs() { if (CR.tool !== 'layouts' || !CR.src) return; const key = CR.vin ? 'vFront' : 'front', ck = CR.colId + ':' + CR.vin;
    document.querySelectorAll('#cr-tool canvas[data-lay]').forEach(cv => { const id = cv.dataset.lay, B = CR.lay[ck + ':' + id] || (CR.lay[ck + ':' + id] = layoutBuild(id, CR.src, CR.vin)), p = cv.width / SH[key].w; try { paintSheet(cv.getContext('2d'), key, B[key], p, B, 0, true); } catch (e) { } }); }

  /* ---------- opening a design ---------- */
  async function open(id, vin) {
    const c = colOf(id); if (!c) return; V.innerHTML = header('Creator') + '<div class="empty">Opening ' + esc(c.name || 'the project') + '…</div>';
    const s = await source(c), had = designs()[id], made = !had || !had.front || (vin && !(had.vinyl && had.vinyl.vFront)), D = normalise(had ? clone(had) : null, s);
    if (vin && !D.vinyl) D.vinyl = autoVinyl(s);
    Object.assign(CR, { at: 'ed', colId: id, vin: !!vin, D, src: s, sel: null, part: vin ? 'vFront' : 'front', lay: {} }); CR.save.state = '';
    if (st.tab !== 'creator') return; render(); if (made) saveSoon();
  }
  function chooseProject(vin) { const P = projects(); if (!P.length) return toast('Make a project in your Library first');
    sheet(vin ? 'New vinyl: choose a project' : 'New CD: choose a project', P.map(c => ({ label: c.name || 'Untitled', note: (vin ? hasVin(c.id) : hasCD(c.id)) ? 'Has a ' + (vin ? 'vinyl' : 'CD') + ': opens it' : '', run: () => open(c.id, vin) }))); }
  function openCard(id) { const cd = hasCD(id), vn = hasVin(id), c = colOf(id); if (!c) return;
    if (cd && vn) return sheet(c.name || 'Untitled', [{ label: 'Open the CD', run: () => open(id, false) }, { label: 'Open the vinyl', run: () => open(id, true) }]);
    if (cd || vn) return open(id, vn && !cd);
    sheet(c.name || 'Untitled', [{ label: 'Make a CD', run: () => open(id, false) }, { label: 'Make a vinyl', run: () => open(id, true) }]); }

  /* ---------- taps and typing ---------- */
  document.addEventListener('click', e => { const b = e.target.closest && e.target.closest('[data-cr]'); if (!b || st.tab !== 'creator') return; const a = b.dataset.cr, v = b.dataset.v;
    switch (a) {
      case 'new-cd': return chooseProject(false); case 'new-vin': return chooseProject(true); case 'open': return openCard(b.dataset.id);
      case 'home': if (CR.save.t) saveNow(); threeDrop(); CR.at = 'home'; CR.D = null; return render();
      case 'fmt': { const vin = v === 'vin'; if (vin === CR.vin) return; if (vin && !CR.D.vinyl) { CR.D.vinyl = autoVinyl(CR.src); saveSoon(); } CR.vin = vin; CR.part = vin ? 'vFront' : 'front'; CR.sel = null; return renderEd(); }
      case 'part': CR.part = v; CR.sel = null; return renderEd();
      case 'tool': CR.tool = v; return renderEd();
      case 'view': CR.view = v; return renderEd();
      case 'layout': { const nd = layoutBuild(v, CR.src, CR.vin), D = doc(); (CR.vin ? VIN_KEYS : CD_KEYS).forEach(k => { if (nd[k] && D[k]) { D[k].bg = nd[k].bg; D[k].layers = nd[k].layers; } }); CR.sel = null; redrawSoon(); saveSoon(); return toast(LAYOUTS.find(l => l[0] === v)[1] + ' layout'); }
      case 'photo-add': return photoAdd(); case 'photo-cover': return photoCover();
      case 'photo-del': { const sd = panel(), i = sd.layers.findIndex(l => l.id === CR.sel); if (i < 0) return; const nx = sd.layers[i + 1]; sd.layers.splice(i, nx && nx.type === 'adj' && nx.clip ? 2 : 1); CR.sel = null; changed(); return toolPaint(); }
      case 'bg': panel().bg = v; changed(); return toolPaint();
      case 'songs': return songsUpdate();
    } });
  document.addEventListener('input', e => { const t = e.target; if (!t || st.tab !== 'creator' || CR.at !== 'ed') return;
    if (t.id === 'cr-bgc') { panel().bg = t.value; changed(); return; }
    const box = t.closest && t.closest('[data-tx]'), f = t.dataset && t.dataset.f; if (!box || !f) return; const L = panel().layers.find(l => l.id === box.dataset.tx); if (!L) return;
    if (f === 'size') { const n = parseFloat(t.value); if (!(n > 0)) return; L.size = Math.min(80, n); } else L[f] = t.value; CR.sel = L.id; changed(); });
  document.addEventListener('focusin', e => { const box = e.target.closest && e.target.closest('[data-tx]'); if (!box || st.tab !== 'creator') return; CR.sel = box.dataset.tx; document.querySelectorAll('.cr-tx').forEach(x => x.classList.toggle('on', x === box)); redrawSoon(); });
  document.addEventListener('keydown', e => { if (st.tab !== 'creator' || CR.at !== 'ed' || CR.view !== 'flat') return; const L = selL(); if (!L || /^(INPUT|TEXTAREA|SELECT)$/.test((e.target && e.target.tagName) || '')) return;
    const d = e.shiftKey ? 5 : .5, mv = { ArrowLeft: [-d, 0], ArrowRight: [d, 0], ArrowUp: [0, -d], ArrowDown: [0, d] }[e.key]; if (!mv) return; e.preventDefault(); L.x = +(L.x + mv[0]).toFixed(3); L.y = +(L.y + mv[1]).toFixed(3); changed(); });
  addEventListener('resize', () => { if (st.tab === 'creator') { if (phone() !== !!CR.wasPhone) { CR.wasPhone = phone(); render(); } else redrawSoon(); } });

  /* ---------- 3D preview (three.js, as the CD Player loads it): the jewel case and its disc, or the sleeve and its record ---------- */
  function texOf(key, D, ppm, crop) { const sh = SH[key], c = document.createElement('canvas'); c.width = Math.ceil(sh.w * ppm); c.height = Math.ceil(sh.h * ppm); try { paintSheet(c.getContext('2d'), key, D[key], ppm, D, 0, true); } catch (e) { }
    let src = c; if (crop) { const o = document.createElement('canvas'); o.width = Math.ceil((crop[1] - crop[0]) * ppm); o.height = c.height; o.getContext('2d').drawImage(c, -crop[0] * ppm, 0); src = o; }
    const t = new THREE.CanvasTexture(src); t.encoding = THREE.sRGBEncoding; t.anisotropy = 4; return t; }
  function threeDrop() { const T = CR.three; if (!T) return; cancelAnimationFrame(T.raf); try { T.r.dispose(); } catch (e) { } CR.three = null; }
  function threeMount() { const host = document.getElementById('cr-3d'); if (!host) return; threeDrop(); host.innerHTML = '<div class="empty">Loading 3D…</div>';
    loadThree().then(() => { if (!document.getElementById('cr-3d') || CR.view !== '3d') return; host.innerHTML = '';
      const r = new THREE.WebGLRenderer({ antialias: true, alpha: true }); r.setPixelRatio(Math.min(2, devicePixelRatio || 1)); r.outputEncoding = THREE.sRGBEncoding; host.appendChild(r.domElement);
      const sc = new THREE.Scene(), cam = new THREE.PerspectiveCamera(32, 1, .1, 1000); cam.position.set(0, 0, 40); sc.add(new THREE.AmbientLight(0xffffff, .75)); const dl = new THREE.DirectionalLight(0xffffff, .65); dl.position.set(8, 12, 20); sc.add(dl);
      const T = CR.three = { r, sc, cam, g: null, ry: -.45, rx: .12, raf: 0 }; threeBuild();
      const el = r.domElement; let drag = null; el.onpointerdown = e => { el.setPointerCapture(e.pointerId); drag = { x: e.clientX, y: e.clientY, ry: T.ry, rx: T.rx }; };
      el.onpointermove = e => { if (!drag) return; T.ry = drag.ry + (e.clientX - drag.x) * .01; T.rx = Math.max(-1.2, Math.min(1.2, drag.rx + (e.clientY - drag.y) * .01)); }; el.onpointerup = el.onpointercancel = () => { drag = null; };
      el.onwheel = e => { e.preventDefault(); cam.position.z = Math.max(18, Math.min(90, cam.position.z * Math.exp(e.deltaY * .001))); };
      const loop = () => { if (CR.three !== T) return; const w = host.clientWidth, h = host.clientHeight; if (w && h && (el.width !== Math.round(w * r.getPixelRatio()) || el.height !== Math.round(h * r.getPixelRatio()))) { r.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); }
        if (T.g) { T.g.rotation.y = T.ry; T.g.rotation.x = T.rx; } r.render(sc, cam); T.raf = requestAnimationFrame(loop); }; loop();
    }).catch(e => { host.innerHTML = '<div class="empty">' + esc(e.message) + '</div>'; }); }
  let t3 = 0; function threeSoon() { clearTimeout(t3); t3 = setTimeout(threeBuild, 250); }
  function threeBuild() { const T = CR.three; if (!T || !CR.D) return; if (T.g) { T.sc.remove(T.g); T.g.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) [].concat(o.material).forEach(m => { if (m.map) m.map.dispose(); m.dispose(); }); }); }
    const k = .1, g = T.g = new THREE.Group(), D = doc(), mat = (tex, o) => new THREE.MeshStandardMaterial(Object.assign({ map: tex || null, roughness: .55, metalness: 0, side: THREE.DoubleSide }, o || {}));
    const plane = (w, h, m, x, y, z, ry) => { const p = new THREE.Mesh(new THREE.PlaneGeometry(w * k, h * k), m); p.position.set(x * k, y * k, z * k); if (ry) p.rotation.y = ry; g.add(p); return p; };
    if (!CR.vin) { const cw = 142, ch = 125, cd = 10.4, ox = -70;
      const cs = new THREE.Mesh(new THREE.BoxGeometry(cw * k, ch * k, cd * k), mat(null, { color: 0xdfe8f2, transparent: true, opacity: .18, roughness: .1 })); cs.position.x = ox * k; g.add(cs);
      if (!D.front.off) plane(120.65, 120.65, mat(texOf('front', D, 4)), ox + (cw - 120.65) / 2 - 1, 0, cd / 2 - .3);
      plane(137.3, 117.5, mat(texOf('tray', D, 4, [SH.tray.spine, SH.tray.w - SH.tray.spine])), ox, 0, -cd / 2 + .3, Math.PI);
      ['L', 'R'].forEach(sd => { const tx = texOf('tray', D, 4, sd === 'L' ? [0, SH.tray.spine] : [SH.tray.w - SH.tray.spine, SH.tray.w]); plane(6.35, 117.5, mat(tx), ox + (sd === 'L' ? -cw / 2 + .2 : cw / 2 - .2), 0, 0, sd === 'L' ? -Math.PI / 2 : Math.PI / 2); });
      const dt = texOf('disc', D, 4); const disc = new THREE.Mesh(new THREE.CircleGeometry(58 * k, 96), mat(dt, { transparent: true, metalness: .2 })); disc.position.set(78 * k, 0, 0); g.add(disc);
      const back = new THREE.Mesh(new THREE.RingGeometry(7.5 * k, 60 * k, 96), mat(null, { color: 0xc9ccd2, metalness: .6, roughness: .25 })); back.position.set(78 * k, 0, -.05); back.rotation.y = Math.PI; g.add(back); g.position.x = -4 * k; }
    else { const q = .45, s = 314.3, sl = new THREE.Group(); g.add(sl);
      const front = new THREE.Mesh(new THREE.PlaneGeometry(s * k * q, s * k * q), mat(texOf('vFront', D, 2))); front.position.z = 2 * k * q; sl.add(front);
      const bk = new THREE.Mesh(new THREE.PlaneGeometry(s * k * q, s * k * q), mat(texOf('vBack', D, 2))); bk.position.z = -2 * k * q; bk.rotation.y = Math.PI; sl.add(bk);
      sl.position.x = -40 * k;
      const rec = new THREE.Mesh(new THREE.CircleGeometry(150 * k * q, 120), mat(null, { color: 0x0c0c0e, roughness: .3, metalness: .3 })); rec.position.set(40 * k, 0, -.08); g.add(rec);
      ['vLabelA', 'vLabelB'].forEach((lk, i) => { const m = new THREE.Mesh(new THREE.CircleGeometry(50.8 * k * q, 96), mat(texOf(lk, D, 3), { transparent: true })); m.position.set(40 * k, 0, i ? -.1 : -.06); if (i) m.rotation.y = Math.PI; g.add(m); }); }
    T.sc.add(g); }

  window.crRender = render; window.crIcon = ICON;
}
export const creatorWebJS = '(' + creatorWeb.toString() + ')();';
