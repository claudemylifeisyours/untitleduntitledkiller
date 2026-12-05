/* The CD Creator on iPhone: a touch-first Simple editor for a project's CD, vinyl and cover art (the image editor's simple view).
   Same documents as the desktop (window.CMPCore: the desktop's own model and painting), so a design looks the same everywhere.
   - One part at a time on the canvas: tap to pick a layer, drag to move, pinch to size, twist to turn, double-tap text to edit.
   - Tools: Layouts, Text, Photo, Shape, Background; the picked layer gets Edit, Colour, Forward, Back, Copy, Delete. Undo and redo.
   - 3D: the case (or the LP jacket and record) with the parts painted on, live; drag to turn, pinch to zoom. It draws only when
     something moves, at the screen's full rate (120 Hz on ProMotion iPhones) and its full pixel density.
   - Saved on this iPhone (per account) as soon as anything changes. Sending designs to the cloud waits for the server's setDesign
     edit (committed, not deployed). Photos you add are kept in app storage. */
(function () {
  const K = () => window.CMPCore;
  const $ = (q, r) => (r || document).querySelector(q), $$ = (q, r) => [...(r || document).querySelectorAll(q)];
  const H = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const native = () => !!(window.Capacitor && Capacitor.isNativePlatform && Capacitor.isNativePlatform());
  const buzz = (s = 'LIGHT') => { try { if (native()) Capacitor.nativePromise('Haptics', 'impact', { style: s }).catch(() => { }); } catch (e) { } };
  const say = t => { try { if (typeof toast === 'function') toast(t); } catch (e) { } };
  const clone = o => JSON.parse(JSON.stringify(o));
  const DPR = () => Math.min(window.devicePixelRatio || 1, 3);

  const PARTS = {
    cd: [['front', 'Front'], ['inside', 'Inside'], ['tray', 'Back'], ['trayIn', 'Under tray'], ['spineL', 'Left spine'], ['spineR', 'Right spine'], ['disc', 'Disc']],
    vinyl: [['vFront', 'Front'], ['vBack', 'Back'], ['vSpine', 'Spine'], ['vInner', 'Inner sleeve'], ['vInnerB', 'Inner back'], ['vLabelA', 'Side A'], ['vLabelB', 'Side B']],
    art: [['art', 'Cover art']] };
  const FONTS = ['Archivo', 'Work Sans', 'Space Grotesk', 'Syne', 'Oswald', 'Anton', 'Bebas Neue', 'Archivo Black', 'Playfair Display', 'Fraunces', 'Abril Fatface', 'Righteous', 'Bungee', 'Permanent Marker', 'Caveat', 'Space Mono', 'Arial', 'Georgia'];
  const INKS = ['#ffffff', '#111111', '#e6e6e6', '#78bcff', '#ff5f6d', '#ffd166', '#06d6a0', '#8e7dff', '#ff8fb8', '#f4f4f2'];

  /* ---------- storage: designs and photos on this iPhone, per account ---------- */
  const who = () => { try { return (auth.currentUser && auth.currentUser.uid) || 'guest'; } catch (e) { return 'guest'; } };
  const STORE = () => 'cmp.designs.' + who(), PIMG = () => 'cmp.dimg.' + who();
  const readJ = k => { try { return JSON.parse(localStorage.getItem(k) || '{}') || {}; } catch (e) { return {}; } };
  const writeJ = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } };
  async function photoKeep(blob) { /* a photo you add: app storage (Library/NoCloud/Designs), drawn from its file URL */
    const key = 'pimg:' + K().uid() + K().uid();
    if (native()) { try {
      const b64 = await new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(String(fr.result).split(',')[1]); fr.onerror = rej; fr.readAsDataURL(blob); });
      const p = 'Designs/' + key.slice(5) + '.jpg';
      await Capacitor.nativePromise('Filesystem', 'writeFile', { path: p, data: b64, directory: 'LIBRARY_NO_CLOUD', recursive: true });
      const u = await Capacitor.nativePromise('Filesystem', 'getUri', { path: p, directory: 'LIBRARY_NO_CLOUD' });
      const m = readJ(PIMG()); m[key] = u.uri; writeJ(PIMG(), m); K().srcs[key] = Capacitor.convertFileSrc(u.uri); return key; } catch (e) { console.warn('photo keep', e); } }
    K().srcs[key] = URL.createObjectURL(blob); return key;
  }
  /* pictures the design uses: saved photos from app storage; cloud pictures (covers, the computer's images) fetched once and drawn
     from blob URLs, so the canvases stay clean for the 3D textures and the cover art export */
  async function picsIn(D, c) {
    const keys = new Set(c.cover ? ['art:' + c.cover] : []);
    const walk = o => { if (!o || typeof o !== 'object') return; if (Array.isArray(o)) return o.forEach(walk); if (o.src && typeof o.src === 'string') keys.add(o.src); if (o.mask && o.mask.src) keys.add(o.mask.src); Object.values(o).forEach(v => { if (v && typeof v === 'object') walk(v); }); };
    walk(D); const S = K().srcs, saved = readJ(PIMG()), need = [];
    keys.forEach(k => { if (S[k]) return; if (/^pimg:/.test(k) && saved[k]) S[k] = native() ? Capacitor.convertFileSrc(saved[k]) : saved[k]; else if (/^(art|cdimg):/.test(k)) need.push(k); });
    if (!need.length) return;
    let L = {}; try { L = typeof links === 'function' ? await links(need) : {}; } catch (e) { }
    await Promise.all(need.map(async k => { const u = L[k]; if (!u) return; try { const r = await fetch(u); if (!r.ok) return; S[k] = URL.createObjectURL(await r.blob()); K().getImg(k); } catch (e) { } }));
    await Promise.all([...keys].map(k => new Promise(res => { const im = K().getImg(k); if (im || !S[k]) return res(); const i2 = K().imgCache[k]; if (!i2) return res(); i2.addEventListener('load', res, { once: true }); i2.addEventListener('error', res, { once: true }); setTimeout(res, 4000); })));
  }

  /* ---------- the editor's state ---------- */
  const E = { c: null, kind: 'cd', all: null, D: null, part: 'front', sel: null, undo: [], redo: [], view: '2d', panel: null, raf: 0, stopDirty: null };
  const SH = () => K().SHEETS[E.part], SD = () => E.D[E.part];
  const docOf = kind => kind === 'vinyl' ? K().vinDoc(E.c, E.all) : kind === 'art' ? K().artDoc(E.c, E.all) : K().cdDoc(E.c, E.all);
  const selL = () => E.sel && SD() ? SD().layers.find(l => l.id === E.sel) || null : null;
  function snap() { E.undo.push(JSON.stringify(E.all[E.c.id])); if (E.undo.length > 60) E.undo.shift(); E.redo = []; tools(); }
  function back(from, to) { if (!from.length) return; to.push(JSON.stringify(E.all[E.c.id])); E.all[E.c.id] = JSON.parse(from.pop()); E.D = docOf(E.kind); if (!selL()) E.sel = null; changed(true); tools(); buzz(); }
  let saveT = 0;
  function save() { clearTimeout(saveT); saveT = setTimeout(() => { const m = readJ(STORE()); m[E.c.id] = { at: Date.now(), d: E.all[E.c.id] }; if (!writeJ(STORE(), m)) say('This iPhone is out of space for designs'); }, 250); }
  function changed(noSave) { E.tex3 = null; kick(); if (!noSave) save(); }

  /* ---------- open and close ---------- */
  async function open(c, kind) {
    if (!c || !K()) return; E.c = c; E.kind = kind || 'cd'; E.sel = null; E.undo = []; E.redo = []; E.view = '2d'; E.panel = null;
    K().useLibrary(st.cloud || {}); K().fonts((st.cloud && st.cloud.cd && st.cloud.cd.fonts) || []);
    const mine = readJ(STORE())[c.id], cloud = st.cloud && st.cloud.cd && st.cloud.cd.designs && st.cloud.cd.designs[c.id];
    E.all = {}; if (mine && mine.d) E.all[c.id] = clone(mine.d); else if (cloud) E.all[c.id] = clone(cloud);
    build(); $('#cre').classList.add('busy');
    try { await picsIn(E.all[c.id] || {}, c); } catch (e) { }
    E.D = docOf(E.kind); E.part = PARTS[E.kind][0][0];
    try { await K().waitFonts(Object.keys(E.D).filter(k => K().SHEETS[k]).flatMap(k => E.D[k].layers || [])); } catch (e) { }
    $('#cre').classList.remove('busy'); E.stopDirty = K().onDirty(() => changed(true));
    parts(); tools(); kick(); history.pushState({ cre: 1 }, ''); buzz('MEDIUM');
  }
  function close() { save(); if (E.stopDirty) E.stopDirty(); E.stopDirty = null; three.dispose(); const n = $('#cre'); if (n) n.remove(); document.documentElement.classList.remove('cre-on'); E.c = null; }
  addEventListener('popstate', () => { if (E.c && $('#cre')) close(); });

  function build() {
    const old = $('#cre'); if (old) old.remove();
    const n = document.createElement('div'); n.id = 'cre'; n.className = 'cre'; document.body.appendChild(n); document.documentElement.classList.add('cre-on');
    n.innerHTML = `<header class="cre-top">
        <button class="cre-ib" data-c="close" aria-label="Done"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg></button>
        <div class="cre-seg" role="tablist">${[['cd', 'CD'], ['vinyl', 'Vinyl'], ['art', 'Cover art']].map(([k, t]) => `<button data-kind="${k}" class="${k === E.kind ? 'on' : ''}">${t}</button>`).join('')}</div>
        <button class="cre-ib" data-c="undo" aria-label="Undo"><svg viewBox="0 0 24 24"><path d="M9 7 4 12l5 5M4 12h11a5 5 0 0 1 0 10h-3"/></svg></button>
        <button class="cre-ib" data-c="redo" aria-label="Redo"><svg viewBox="0 0 24 24"><path d="m15 7 5 5-5 5M20 12H9a5 5 0 0 0 0 10h3"/></svg></button></header>
      <div class="cre-stage"><canvas id="cre-cv"></canvas><canvas id="cre-3d" hidden></canvas><div class="cre-wait">Getting your design…</div>
        <button class="cre-3dbtn" data-c="3d">3D</button></div>
      <div class="cre-parts" id="cre-parts"></div>
      <div class="cre-sel" id="cre-sel" hidden></div>
      <nav class="cre-tools" id="cre-tools"></nav>
      <div class="cre-panel" id="cre-panel" hidden></div>`;
    n.addEventListener('click', onClick); wireStage();
    new ResizeObserver(() => { three.size(); kick(); }).observe($('.cre-stage', n));
  }

  /* ---------- the part rail, the tool bar and the picked layer's actions ---------- */
  function parts() {
    const r = $('#cre-parts'); if (!r) return;
    r.innerHTML = E.view === '3d' ? '' : PARTS[E.kind].map(([k, t]) => `<button data-part="${k}" class="${k === E.part ? 'on' : ''}">${t}</button>`).join('');
    r.hidden = E.kind === 'art' || E.view === '3d';
    $('.cre-3dbtn').hidden = E.kind === 'art'; $('.cre-3dbtn').classList.toggle('on', E.view === '3d'); $('.cre-3dbtn').textContent = E.view === '3d' ? 'Edit' : '3D';
    $$('.cre-seg button').forEach(b => b.classList.toggle('on', b.dataset.kind === E.kind));
  }
  const IC = {
    lay: '<path d="M4 4h7v7H4zM13 4h7v4h-7zM13 10h7v10h-7zM4 13h7v7H4z"/>', text: '<path d="M5 6V4h14v2M12 4v16M9 20h6"/>', photo: '<rect x="3.5" y="4.5" width="17" height="15" rx="2.5"/><circle cx="9" cy="10" r="1.8"/><path d="m20 16-5-5-9 9"/>',
    shape: '<rect x="3.5" y="9.5" width="10" height="10" rx="1.5"/><circle cx="15.5" cy="8.5" r="5"/>', bg: '<path d="M4 20 20 4M4 13 13 4M11 20l9-9"/><rect x="3.5" y="3.5" width="17" height="17" rx="3"/>',
    save: '<path d="M12 4v11M7.5 10.5 12 15l4.5-4.5M5 20h14"/>', edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/>', ink: '<circle cx="12" cy="12" r="8"/><path d="M12 4a8 8 0 0 0 0 16z" fill="currentColor"/>',
    up: '<path d="M12 19V6M6.5 11.5 12 6l5.5 5.5"/>', down: '<path d="M12 5v13M6.5 12.5 12 18l5.5-5.5"/>', copy: '<rect x="8.5" y="8.5" width="11" height="11" rx="2"/><path d="M5.5 15.5h-1v-11h11v1"/>', del: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>' };
  const ico = k => `<svg viewBox="0 0 24 24">${IC[k]}</svg>`;
  function tools() {
    const t = $('#cre-tools'); if (!t) return;
    const list = E.view === '3d' ? [] : [['lay', 'Layouts'], ['text', 'Text'], ['photo', 'Photo'], ['shape', 'Shape'], ['bg', 'Background'], ...(E.kind === 'art' ? [['save', 'Save image']] : [])];
    t.innerHTML = list.map(([k, n]) => `<button data-tool="${k}" class="${E.panel === k ? 'on' : ''}">${ico(k)}<span>${n}</span></button>`).join('');
    t.hidden = !list.length;
    const L = selL(), s = $('#cre-sel'); s.hidden = !L || E.view === '3d';
    if (L) s.innerHTML = [...(L.type === 'text' ? [['edit', 'Edit']] : []), ['ink', L.type === 'img' ? 'Opacity' : 'Colour'], ['up', 'Forward'], ['down', 'Back'], ['copy', 'Copy'], ['del', 'Delete']]
      .map(([k, n]) => `<button data-act="${k}">${ico(k)}<span>${n}</span></button>`).join('');
    $('[data-c="undo"]').disabled = !E.undo.length; $('[data-c="redo"]').disabled = !E.redo.length;
  }

  function onClick(e) {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.c === 'close') { history.back(); return; }
    if (b.dataset.c === 'undo') return back(E.undo, E.redo);
    if (b.dataset.c === 'redo') return back(E.redo, E.undo);
    if (b.dataset.c === '3d') { E.view = E.view === '3d' ? '2d' : '3d'; E.panel = null; panel(); three.show(E.view === '3d'); parts(); tools(); kick(); buzz(); return; }
    if (b.dataset.kind && b.dataset.kind !== E.kind) { E.kind = b.dataset.kind; E.D = docOf(E.kind); E.part = PARTS[E.kind][0][0]; E.sel = null; E.panel = null; if (E.kind === 'art') { E.view = '2d'; three.show(false); } else three.rebuild(); panel(); parts(); tools(); changed(true); buzz(); return; }
    if (b.dataset.part) { E.part = b.dataset.part; E.sel = null; parts(); tools(); if (E.panel === 'bg') panel(); kick(); buzz(); b.scrollIntoView({ inline: 'center', behavior: 'smooth', block: 'nearest' }); return; }
    if (b.dataset.tool) { const k = b.dataset.tool; if (k === 'photo') return pickPhoto(); if (k === 'save') return saveImage(); E.panel = E.panel === k ? null : k; if (k === 'text' && E.panel && !(selL() && selL().type === 'text')) addText(); panel(); tools(); buzz(); return; }
    if (b.dataset.act) return act(b.dataset.act);
    if (b.dataset.font) return setL(L => { L.font = b.dataset.font; K().linkFont(K().fontEntry(L.font)); }, true);
    if (b.dataset.ink) return E.panel === 'bg' ? setBg(b.dataset.ink) : setL(L => { L.color = b.dataset.ink; }, true);
    if (b.dataset.align) return setL(L => { L.align = b.dataset.align; }, true);
    if (b.dataset.tog) return setL(L => { const k = b.dataset.tog; if (k === 'bold') L.weight = (L.weight || 400) >= 700 ? 400 : 700; else L[k] = !L[k]; }, true);
    if (b.dataset.shape) return addShape(b.dataset.shape);
    if (b.dataset.layout) return applyLayout(b.dataset.layout);
    if (b.dataset.pclose) { E.panel = null; panel(); tools(); }
  }

  /* ---------- layers ---------- */
  function setL(f, rebuildPanel) { const L = selL(); if (!L || L.locked) return; snap(); f(L); changed(); if (rebuildPanel) panel(); else tools(); }
  function setBg(v) { snap(); SD().bg = v; if (E.D[E.part].off) delete E.D[E.part].off; changed(); panel(); }
  const center = () => ({ x: SH().w / 2, y: SH().h / 2 });
  function addLayer(L) { snap(); SD().layers.push(L); E.sel = L.id; changed(); tools(); buzz('MEDIUM'); }
  function addText() { const sh = SH(), ink = K().sxInk(SD().bg); addLayer({ id: K().uid(), type: 'text', name: 'Text', text: 'Your words', op: 1, rot: 0, ...center(), w: Math.min(sh.w, sh.h > 20 ? sh.w : sh.w) * .7, size: Math.max(2.4, Math.min(sh.w, sh.h) / 10), color: ink, font: 'Archivo', weight: 700, lh: 1.2, ls: 0, align: 'center' }); }
  function addShape(kind) { const sh = SH(), s = Math.min(sh.w, sh.h) * .4; addLayer({ id: K().uid(), type: 'shape', name: kind === 'ellipse' ? 'Circle' : 'Box', shape: kind === 'ellipse' ? 'ellipse' : 'rect', radius: kind === 'round' ? s * .12 : 0, color: '#78bcff', op: 1, rot: 0, ...center(), w: s, ar: 1 }); }
  function pickPhoto() { const i = document.createElement('input'); i.type = 'file'; i.accept = 'image/*'; i.onchange = async () => { const f = i.files && i.files[0]; if (!f) return; $('#cre').classList.add('busy');
      try { const bm = await createImageBitmap(f), k = Math.min(1, 3000 / Math.max(bm.width, bm.height)), cv = document.createElement('canvas'); cv.width = Math.round(bm.width * k); cv.height = Math.round(bm.height * k); cv.getContext('2d').drawImage(bm, 0, 0, cv.width, cv.height);
        const blob = await new Promise(r => cv.toBlob(r, 'image/jpeg', .9)), key = await photoKeep(blob), ar = cv.width / cv.height, sh = SH(), full = Math.max(sh.w, sh.h * ar) + 2 * K().BLEED;
        await new Promise(res => { K().getImg(key); const im = K().imgCache[key]; if (!im || im.complete) return res(); im.onload = res; im.onerror = res; });
        addLayer({ id: K().uid(), type: 'img', name: 'Photo', src: key, ar, op: 1, rot: 0, ...center(), w: sh.disc ? sh.w * .9 : full }); } catch (e) { say('That photo could not be opened'); }
      $('#cre').classList.remove('busy'); }; i.click(); }
  function act(k) { const L = selL(); if (!L) return; const ls = SD().layers, i = ls.indexOf(L);
    if (k === 'edit') { E.panel = 'text'; panel(); tools(); setTimeout(() => { const t = $('#cre-text'); if (t) { t.focus(); t.select(); } }, 50); return; }
    if (k === 'ink') { E.panel = L.type === 'text' ? 'text' : L.type === 'img' ? 'fade' : 'ink'; panel(); tools(); return; }
    snap();
    if (k === 'up' && i < ls.length - 1) { ls.splice(i, 1); ls.splice(i + 1, 0, L); }
    if (k === 'down' && i > 0) { ls.splice(i, 1); ls.splice(i - 1, 0, L); }
    if (k === 'copy') { const c2 = { ...clone(L), id: K().uid(), x: L.x + 4, y: L.y + 4 }; ls.splice(i + 1, 0, c2); E.sel = c2.id; }
    if (k === 'del') { ls.splice(i, 1); E.sel = null; E.panel = null; panel(); buzz('MEDIUM'); }
    changed(); tools(); buzz(); }
  function applyLayout(id) { snap(); const nd = K().layout(id, E.c, E.kind); Object.keys(nd).filter(k => K().SHEETS[k] && E.D[k]).forEach(k => { E.D[k].bg = nd[k].bg; E.D[k].layers = nd[k].layers; delete E.D[k].off; });
    E.sel = null; K().waitFonts(Object.keys(E.D).filter(k => K().SHEETS[k]).flatMap(k => E.D[k].layers || [])).then(() => changed(true)); changed(); tools(); buzz('MEDIUM'); say('Layout applied. Undo takes it back.'); }

  /* ---------- the tool panel ---------- */
  const swatches = (cur, extra) => { const pal = K().sxPal(E.c).concat(INKS).filter((v, i, a) => a.indexOf(v) === i).slice(0, 14);
    return `<div class="cre-sw">${(extra || []).map(([v, n]) => `<button data-ink="${v}" class="sw-word ${cur === v ? 'on' : ''}">${n}</button>`).join('')}${pal.map(v => `<button data-ink="${v}" class="${String(cur).toLowerCase() === v.toLowerCase() ? 'on' : ''}" style="--c:${v}" aria-label="${v}"></button>`).join('')}<label class="cre-custom" aria-label="Custom colour"><input type="color" value="${K().toHex(cur && cur[0] === '#' ? cur : '#ffffff')}" id="cre-pick"></label></div>`; };
  function panel() {
    const p = $('#cre-panel'); if (!p) return; const L = selL(), k = E.panel;
    p.hidden = !k; if (!k) { p.innerHTML = ''; return; }
    const head = t => `<div class="cre-ph"><b>${t}</b><button data-pclose="1" aria-label="Close">Done</button></div>`;
    if (k === 'text' && L && L.type === 'text') {
      FONTS.forEach(f => K().linkFont(K().fontEntry(f)));
      p.innerHTML = head('Text') + `<textarea id="cre-text" rows="2" spellcheck="false">${H(L.text)}</textarea>
        <div class="cre-row cre-fonts">${FONTS.map(f => `<button data-font="${H(f)}" class="${L.font === f ? 'on' : ''}" style="font-family:${H(K().fontStack(f))}">${H(f)}</button>`).join('')}</div>
        <div class="cre-row"><span class="cre-lab">Size</span><input type="range" id="cre-size" min="1" max="${Math.round(Math.max(30, Math.min(SH().w, SH().h) / 2))}" step=".1" value="${L.size}"></div>
        <div class="cre-row cre-btns">${[['left', 'Left'], ['center', 'Centre'], ['right', 'Right']].map(([a, n]) => `<button data-align="${a}" class="${L.align === a ? 'on' : ''}">${n}</button>`).join('')}
          <button data-tog="bold" class="${(L.weight || 400) >= 700 ? 'on' : ''}"><b>B</b></button><button data-tog="italic" class="${L.italic ? 'on' : ''}"><i>I</i></button><button data-tog="caps" class="${L.caps ? 'on' : ''}">AA</button></div>` + swatches(L.color);
      const ta = $('#cre-text'); let typed = false; ta.oninput = () => { if (!typed) { snap(); typed = true; } L.text = ta.value; changed(); };
      const sz = $('#cre-size'); let slid = false; sz.oninput = () => { if (!slid) { snap(); slid = true; } L.size = +sz.value; changed(); }; sz.onchange = () => { slid = false; };
    } else if (k === 'ink' && L) { p.innerHTML = head(L.type === 'shape' ? 'Shape colour' : 'Colour') + swatches(L.color) + fade(L);
    } else if (k === 'fade' && L) { p.innerHTML = head('Photo') + fade(L);
    } else if (k === 'shape') { p.innerHTML = head('Shape') + `<div class="cre-row cre-shapes"><button data-shape="rect"><i class="sq"></i>Box</button><button data-shape="round"><i class="rd"></i>Rounded</button><button data-shape="ellipse"><i class="ci"></i>Circle</button></div>`;
    } else if (k === 'bg') { const sh = SH(), sd = SD(); p.innerHTML = head('Background · ' + (PARTS[E.kind].find(x => x[0] === E.part) || [0, ''])[1]) + swatches(sd.bg, [...(sh.disc && !sh.vinyl ? [['silver', 'Silver']] : []), ...(sh.strip ? [['none', 'Back card']] : [])]);
    } else if (k === 'lay') { const list = E.kind === 'art' ? K().ART_LAYOUTS : K().SX_LAYOUTS;
      p.innerHTML = head('Layouts') + `<p class="cre-note">Made from your cover, title, artist and songs. Undo takes it back.</p><div class="cre-lays">${list.map(l => `<button data-layout="${l.id}"><canvas data-lthumb="${l.id}" width="160" height="160"></canvas><span>${H(l.n)}</span></button>`).join('')}</div>`;
      requestAnimationFrame(layThumbs);
    } else { E.panel = null; p.hidden = true; p.innerHTML = ''; return; }
    const pick = $('#cre-pick'); if (pick) { pick.oninput = () => { if (E.panel === 'bg') { SD().bg = pick.value; changed(); } else { const l = selL(); if (l) { l.color = pick.value; changed(); } } }; pick.onfocus = () => snap(); }
    const op = $('#cre-op'); if (op) { let s = false; op.oninput = () => { const l = selL(); if (!l) return; if (!s) { snap(); s = true; } l.op = +op.value / 100; changed(); }; op.onchange = () => { s = false; }; }
  }
  const fade = L => `<div class="cre-row"><span class="cre-lab">Opacity</span><input type="range" id="cre-op" min="5" max="100" value="${Math.round((L.op ?? 1) * 100)}"></div>`;
  function layThumbs() { const fk = E.kind === 'art' ? 'art' : E.kind === 'vinyl' ? 'vFront' : 'front', sh = K().SHEETS[fk];
    $$('canvas[data-lthumb]').forEach(cv => { try { const B = K().layout(cv.dataset.lthumb, E.c, E.kind), p = cv.width / sh.w, o = document.createElement('canvas'), Bl = K().BLEED;
      o.width = Math.ceil((sh.w + 2 * Bl) * p); o.height = Math.ceil((sh.h + 2 * Bl) * p); K().paintSheet(o.getContext('2d'), fk, B[fk], p, B);
      const x = cv.getContext('2d'); x.clearRect(0, 0, cv.width, cv.height); x.drawImage(o, Bl * p, Bl * p, sh.w * p, sh.h * p, 0, 0, cv.width, cv.height); } catch (e) { } }); }

  /* ---------- the 2D canvas: one part, guides, the picked layer's box; touch to move, pinch to size, twist to turn ---------- */
  const V = { s: 1, ox: 0, oy: 0, off: null };
  function fit() { const cv = $('#cre-cv'), st0 = $('.cre-stage'); if (!cv || !st0) return null; const w = st0.clientWidth, h = st0.clientHeight, d = DPR(), sh = SH(), B = K().BLEED;
    if (cv.width !== Math.round(w * d) || cv.height !== Math.round(h * d)) { cv.width = Math.round(w * d); cv.height = Math.round(h * d); }
    const TW = sh.w + 2 * B, TH = sh.h + 2 * B, pad = sh.strip || sh.h < 10 ? 16 : 22; V.s = Math.min((w - 2 * pad) / TW, (h - 2 * pad - 56) / TH); V.ox = (w - TW * V.s) / 2; V.oy = (h - 56 - TH * V.s) / 2 + 4; return { w, h, d }; }
  function draw2d() {
    const f = fit(); if (!f || !E.D) return; const cv = $('#cre-cv'), x = cv.getContext('2d'), sh = SH(), B = K().BLEED, p = V.s * f.d;
    const o = V.off = V.off || document.createElement('canvas'); o.width = Math.ceil((sh.w + 2 * B) * p); o.height = Math.ceil((sh.h + 2 * B) * p);
    const ox = o.getContext('2d'); K().paintSheet(ox, E.part, SD(), p, E.D, 'edit'); K().sheetGuides(ox, E.part, p, E.D);
    x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, cv.width, cv.height);
    x.save(); x.shadowColor = 'rgba(0,0,0,.45)'; x.shadowBlur = 24 * f.d; x.shadowOffsetY = 8 * f.d; x.drawImage(o, Math.round(V.ox * f.d), Math.round(V.oy * f.d)); x.restore();
    const L = selL(); if (L) { const w = L.w * p, h = K().layerH(L) * p; x.save(); x.translate((V.ox + (L.x + B) * V.s) * f.d, (V.oy + (L.y + B) * V.s) * f.d); x.rotate((L.rot || 0) * Math.PI / 180);
      x.strokeStyle = '#78bcff'; x.lineWidth = 2 * f.d; x.setLineDash(L.locked ? [6 * f.d, 5 * f.d] : []); x.strokeRect(-w / 2, -h / 2, w, h);
      if (!L.locked) { x.fillStyle = '#fff'; [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([a, b]) => { x.beginPath(); x.arc(a * w / 2, b * h / 2, 5 * f.d, 0, Math.PI * 2); x.fill(); x.stroke(); }); }
      x.restore(); }
  }
  const toMM = e => { const r = $('#cre-cv').getBoundingClientRect(), B = K().BLEED; return { x: (e.clientX - r.left - V.ox) / V.s - B, y: (e.clientY - r.top - V.oy) / V.s - B }; };
  function wireStage() {
    const cv = $('#cre-cv'), P = new Map(); let g = null, lastTap = { t: 0, id: null };
    cv.addEventListener('pointerdown', e => { cv.setPointerCapture(e.pointerId); P.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (P.size === 1) { const m = toMM(e), sd = SD(), hit = sd && K().hitLayer(sd, m.x, m.y), now = performance.now();
        if (hit && !hit.locked) { const again = lastTap.id === hit.id && now - lastTap.t < 320; lastTap = { t: now, id: hit.id }; if (E.sel !== hit.id) buzz(); E.sel = hit.id; g = { kind: 'move', m0: m, x0: hit.x, y0: hit.y, moved: false };
          if (again && hit.type === 'text') { E.panel = 'text'; panel(); setTimeout(() => { const t = $('#cre-text'); if (t) { t.focus(); t.select(); } }, 60); } }
        else { if (E.sel) { E.sel = null; if (E.panel && E.panel !== 'lay' && E.panel !== 'bg' && E.panel !== 'shape') { E.panel = null; panel(); } } g = null; }
        tools(); kick(); }
      else if (P.size === 2) { const L = selL(); if (!L || L.locked) { g = null; return; } const [a, b] = [...P.values()]; g = { kind: 'pinch', d0: Math.hypot(b.x - a.x, b.y - a.y), a0: Math.atan2(b.y - a.y, b.x - a.x), w0: L.w, size0: L.size, rot0: L.rot || 0, moved: false }; } });
    cv.addEventListener('pointermove', e => { if (!P.has(e.pointerId)) return; P.set(e.pointerId, { x: e.clientX, y: e.clientY }); const L = selL(); if (!g || !L) return;
      if (!g.moved) { snap(); g.moved = true; }
      if (g.kind === 'move' && P.size === 1) { const m = toMM(e); L.x = g.x0 + m.x - g.m0.x; L.y = g.y0 + m.y - g.m0.y; const sh = SH();
        if (Math.abs(L.x - sh.w / 2) < 1.2 / V.s * 4) { if (L.x !== sh.w / 2 && !g.snapX) buzz('LIGHT'); L.x = sh.w / 2; g.snapX = 1; } else g.snapX = 0; }
      if (g.kind === 'pinch' && P.size === 2) { const [a, b] = [...P.values()], k = Math.max(.08, Math.hypot(b.x - a.x, b.y - a.y) / g.d0), r = (Math.atan2(b.y - a.y, b.x - a.x) - g.a0) * 180 / Math.PI;
        L.w = Math.max(2, g.w0 * k); if (L.type === 'text') L.size = Math.max(.8, g.size0 * k); let rot = g.rot0 + r; for (const s of [-180, -90, 0, 90, 180]) if (Math.abs(rot - s) < 4) rot = s; L.rot = ((rot + 540) % 360) - 180; }
      changed(true); });
    const up = e => { P.delete(e.pointerId); if (g && g.moved && !P.size) save(); if (P.size < 2 && g && g.kind === 'pinch') g = null; if (!P.size) g = null; };
    cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
    const c3 = $('#cre-3d'); c3.addEventListener('pointerdown', e => three.down(e)); c3.addEventListener('pointermove', e => three.move(e)); c3.addEventListener('pointerup', e => three.up(e)); c3.addEventListener('pointercancel', e => three.up(e));
  }

  /* ---------- draw on demand: one frame per change, at the display's own rate ---------- */
  function kick() { if (!E.raf) E.raf = requestAnimationFrame(frame); }
  function frame() { E.raf = 0; if (!E.c || !$('#cre')) return; if (E.view === '3d') { if (three.frame()) kick(); } else draw2d(); }

  /* ---------- 3D: the jewel case or the LP, painted with the design, drawn only while something moves ---------- */
  const three = (() => {
    let R = null, scene = null, cam = null, pivot = null, obj = null, tex = {}, kind = null, rx = -.12, ry = -.55, vrx = 0, vry = 0, zoom = 1, P = new Map(), g = null, t0 = 0, base = 10;
    const T = () => window.THREE;
    async function ensure() { if (T()) return true; try { await (typeof loadThree === 'function' ? loadThree() : Promise.reject(new Error('no 3D'))); return !!T(); } catch (e) { say('3D needs the 3D library, which did not load'); return false; } }
    function paintTex(key, px) { const sh = K().SHEETS[key], B = K().BLEED, p = px / Math.max(sh.w + 2 * B, sh.h + 2 * B), cv = (tex[key] && tex[key].image) || document.createElement('canvas');
      cv.width = Math.ceil((sh.w + 2 * B) * p); cv.height = Math.ceil((sh.h + 2 * B) * p); K().paintSheet(cv.getContext('2d'), key, E.D[key], p, E.D);
      let t = tex[key]; if (!t) { t = tex[key] = new (T().CanvasTexture)(cv); t.encoding = T().sRGBEncoding; t.anisotropy = R ? R.capabilities.getMaxAnisotropy() : 4; t.offset.set(B / (sh.w + 2 * B), B / (sh.h + 2 * B)); t.repeat.set(sh.w / (sh.w + 2 * B), sh.h / (sh.h + 2 * B)); }
      t.needsUpdate = true; return t; }
    const TEXPX = () => (navigator.deviceMemory || 4) < 4 ? 1536 : 2048;
    function repaint() { if (!obj) return; Object.keys(tex).forEach(k => paintTex(k, k === 'vSpine' || /^spine/.test(k) ? 1024 : TEXPX())); E.tex3 = 1; }
    function mat(key, o = {}) { return new (T().MeshStandardMaterial)({ map: paintTex(key, /spine/i.test(key) ? 1024 : TEXPX()), roughness: .6, metalness: 0, ...o }); }
    function cdModel() { const T3 = T(), W = 14.2, Hh = 12.5, root = new T3.Group(), D = E.D, off = k => K().sheetOff(D, k);
      const clear = new T3.MeshPhysicalMaterial({ color: 0xffffff, roughness: .06, transparent: true, opacity: .2, clearcoat: 1, clearcoatRoughness: .05, side: T3.DoubleSide, depthWrite: false });
      const black = new T3.MeshStandardMaterial({ color: 0x0d0e10, roughness: .55, metalness: .1 });
      const tray = new T3.Mesh(new T3.BoxGeometry(W, Hh, .62), black); tray.position.z = -.31; root.add(tray);
      if (!off('tray')) { const back = new T3.Mesh(new T3.PlaneGeometry(W - .5, Hh - .3), mat('tray')); back.rotation.y = Math.PI; back.position.z = -.635; root.add(back); }
      [['spineL', -1], ['spineR', 1]].forEach(([k, s]) => { if (off(k)) return; const m = new T3.Mesh(new T3.PlaneGeometry(Hh - .3, .58), mat(k)); m.rotation.set(0, s * Math.PI / 2, s > 0 ? Math.PI / 2 : -Math.PI / 2); m.position.set(s * (W / 2 + .004), 0, -.31); root.add(m); });
      const disc = new T3.Group(); disc.name = 'Disc'; const face = new T3.Mesh(new T3.CircleGeometry(5.9, 128), off('disc') ? new T3.MeshStandardMaterial({ color: 0xc9ccd2, metalness: .9, roughness: .25 }) : mat('disc', { transparent: true })); face.position.z = .07; disc.add(face);
      const edge = new T3.Mesh(new T3.CylinderGeometry(5.9, 5.9, .12, 128, 1, true), new T3.MeshStandardMaterial({ color: 0xc9ccd2, metalness: .9, roughness: .25 })); edge.rotation.x = Math.PI / 2; disc.add(edge);
      disc.position.set(.25, 0, .02); root.add(disc);
      const lid = new T3.Group(); lid.name = 'Lid'; lid.position.set(-W / 2, 0, .2); root.add(lid);
      const shell = new T3.Mesh(new T3.BoxGeometry(W, Hh, .26), clear); shell.position.set(W / 2, 0, .13); lid.add(shell);
      if (!off('front')) { const f = new T3.Mesh(new T3.PlaneGeometry(W - .9, Hh - .35), mat('front')); f.position.set(W / 2 + .3, 0, .005); lid.add(f); }
      if (!off('inside')) { const i = new T3.Mesh(new T3.PlaneGeometry(W - .9, Hh - .35), mat('inside')); i.rotation.y = Math.PI; i.position.set(W / 2 + .3, 0, .002); lid.add(i); }
      return root; }
    function vinylModel() { const T3 = T(), S0 = 12.4, t = .32, R0 = 6, lr = 2.05, root = new T3.Group(), card = new T3.MeshStandardMaterial({ color: 0xd8d2c4, roughness: .9 });
      const J = new T3.Group(); root.add(J); const f = new T3.Mesh(new T3.PlaneGeometry(S0, S0), mat('vFront')); f.position.z = t / 2; J.add(f);
      const b = new T3.Mesh(new T3.PlaneGeometry(S0, S0), mat('vBack')); b.rotation.y = Math.PI; b.position.z = -t / 2; J.add(b);
      [1, -1].forEach(sy => { const e = new T3.Mesh(new T3.BoxGeometry(S0, .03, t), card); e.position.y = sy * (S0 / 2 - .015); J.add(e); });
      const sp = new T3.Mesh(new T3.PlaneGeometry(S0, t), mat('vSpine')); sp.rotation.set(0, -Math.PI / 2, Math.PI / 2); sp.position.x = -S0 / 2 - .002; J.add(sp);
      const D = new T3.Group(); root.add(D); const gcv = document.createElement('canvas'); gcv.width = gcv.height = 1024; { const x = gcv.getContext('2d'); x.fillStyle = '#0c0c0e'; x.fillRect(0, 0, 1024, 1024);
        for (let r = 180; r < 512; r += 2) { x.strokeStyle = 'rgba(255,255,255,' + (.02 + .03 * Math.abs(Math.sin(r * .37))).toFixed(3) + ')'; x.lineWidth = 1; x.beginPath(); x.arc(512, 512, r, 0, Math.PI * 2); x.stroke(); } }
      const gt = new T3.CanvasTexture(gcv); gt.encoding = T3.sRGBEncoding; const vm = new T3.MeshStandardMaterial({ map: gt, roughness: .3, metalness: .25 });
      [1, -1].forEach(sz => { const m = new T3.Mesh(new T3.RingGeometry(lr * .97, R0, 160, 1), vm); m.position.z = sz * .04; if (sz < 0) m.rotation.y = Math.PI; D.add(m); });
      [['vLabelA', 1], ['vLabelB', -1]].forEach(([k, sz]) => { const m = new T3.Mesh(new T3.CircleGeometry(lr, 96), mat(k, { polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4, transparent: true })); m.position.z = sz * .046; if (sz < 0) m.rotation.y = Math.PI; D.add(m); });
      const pk = 4.6, lo = Math.min(-S0 / 2, pk - R0), hi = Math.max(S0 / 2, pk + R0), cx = (lo + hi) / 2; J.position.x = -cx; D.position.set(pk - cx, 0, -.02); return root; }
    function studio() { const T3 = T(), pm = new T3.PMREMGenerator(R), es = new T3.Scene(), sg = new T3.SphereGeometry(30, 32, 16), cols = [], pos = sg.attributes.position;
      for (let i = 0; i < pos.count; i++) { const k = .12 + .75 * Math.max(0, pos.getY(i) / 30); cols.push(k, k, k * 1.03); }
      sg.setAttribute('color', new T3.Float32BufferAttribute(cols, 3)); es.add(new T3.Mesh(sg, new T3.MeshBasicMaterial({ vertexColors: true, side: T3.BackSide })));
      [[16, 7, -10, 14, 14], [5, 20, 18, 2, 8], [14, 3, 0, -9, 18]].forEach(([w, h, x, y, z]) => { const m = new T3.Mesh(new T3.PlaneGeometry(w, h), new T3.MeshBasicMaterial({ color: 0xffffff, side: T3.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); es.add(m); });
      scene.environment = pm.fromScene(es, .03).texture; pm.dispose();
      scene.add(new T3.HemisphereLight(0xffffff, 0x333338, .55)); const dl = new T3.DirectionalLight(0xffffff, .9); dl.position.set(6, 10, 14); scene.add(dl); const rim = new T3.DirectionalLight(0xdfe8ff, .7); rim.position.set(-12, 6, -10); scene.add(rim); }
    function size() { if (!R) return; const st0 = $('.cre-stage'); if (!st0) return; const w = st0.clientWidth, h = st0.clientHeight; R.setPixelRatio(DPR()); R.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); place(); }
    function place() { if (!obj) return; const T3 = T(), bb = new T3.Box3().setFromObject(obj), sz = bb.getSize(new T3.Vector3()), tv = Math.tan(cam.fov * Math.PI / 360), r = Math.max(sz.x, sz.y) * .58;
      base = Math.max(r / tv, r / (tv * cam.aspect)) * 1.08; cam.position.set(0, 0, base * zoom); cam.lookAt(0, -.3, 0); }
    async function rebuild() { if (!(await ensure()) || !E.D) return; const T3 = T();
      if (!R) { R = new T3.WebGLRenderer({ canvas: $('#cre-3d'), antialias: true, alpha: true, powerPreference: 'high-performance' }); R.outputEncoding = T3.sRGBEncoding; R.toneMapping = T3.ACESFilmicToneMapping; R.toneMappingExposure = 1.05;
        scene = new T3.Scene(); cam = new T3.PerspectiveCamera(28, 1, .05, 200); pivot = new T3.Group(); scene.add(pivot); studio(); }
      if (obj) { pivot.remove(obj); obj.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) [].concat(o.material).forEach(m => m.dispose()); }); }
      Object.values(tex).forEach(t => t.dispose()); tex = {}; kind = E.kind;
      obj = E.kind === 'vinyl' ? vinylModel() : cdModel(); const bb = new T3.Box3().setFromObject(obj); obj.position.sub(bb.getCenter(new T3.Vector3())); pivot.add(obj); E.tex3 = 1; size(); kick(); }
    function show(on) { $('#cre-3d').hidden = !on; $('#cre-cv').hidden = on; if (on) { if (!obj || kind !== E.kind) rebuild(); else { repaint(); size(); } } }
    function frame() { if (!R || !obj) return false; if (!E.tex3) repaint(); const now = performance.now(), dt = Math.min(.05, (now - (t0 || now)) / 1000); t0 = now;
      let more = false; if (!g && (Math.abs(vry) > .0005 || Math.abs(vrx) > .0005)) { ry += vry; rx += vrx; vry *= Math.pow(.05, dt); vrx *= Math.pow(.05, dt); more = true; }
      if (!g && Math.abs(rx + .12) > .001 && Math.abs(vrx) < .002) { rx += (-.12 - rx) * Math.min(1, dt * 4); more = true; }
      pivot.rotation.set(rx, ry, 0); cam.position.z = base * zoom; R.render(scene, cam); if (!more) t0 = 0; return more || !!g; }
    function down(e) { e.target.setPointerCapture(e.pointerId); P.set(e.pointerId, { x: e.clientX, y: e.clientY }); vrx = vry = 0;
      g = P.size === 2 ? (() => { const [a, b] = [...P.values()]; return { pinch: Math.hypot(b.x - a.x, b.y - a.y), z0: zoom }; })() : { x: e.clientX, y: e.clientY, t: performance.now() }; kick(); }
    function move(e) { if (!P.has(e.pointerId) || !g) return; const prev = P.get(e.pointerId); P.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (g.pinch && P.size === 2) { const [a, b] = [...P.values()]; zoom = Math.max(.45, Math.min(2.2, g.z0 * g.pinch / Math.max(1, Math.hypot(b.x - a.x, b.y - a.y)))); }
      else if (!g.pinch) { const dx = e.clientX - prev.x, dy = e.clientY - prev.y; vry = dx * .0085; vrx = dy * .006; ry += vry; rx = Math.max(-1.2, Math.min(1.2, rx + vrx)); }
      kick(); }
    function up(e) { P.delete(e.pointerId); if (!P.size) g = null; else if (P.size === 1) { const [p] = [...P.values()]; g = { x: p.x, y: p.y }; } kick(); }
    function dispose() { if (R) { R.dispose(); R = null; } Object.values(tex).forEach(t => t.dispose()); tex = {}; obj = null; scene = null; P.clear(); g = null; }
    return { show, rebuild, frame, size, down, move, up, dispose, get on() { return !!R; } };
  })();

  /* ---------- cover art: save the 3000 × 3000 picture ---------- */
  async function saveImage() { try { buzz('MEDIUM'); const cv = K().printSheetCanvas('art', E.D, false), blob = await new Promise(r => cv.toBlob(r, 'image/png')), name = (E.c.name || 'Cover').replace(/[^\w\- ]+/g, '').trim() + ' cover.png', file = new File([blob], name, { type: 'image/png' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title: E.c.name }); return; }
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); say('Cover saved'); } catch (e) { if (e && e.name !== 'AbortError') say('The cover could not be saved'); } }

  window.CMPCreator = { open, close, get state() { return E; } };
})();
