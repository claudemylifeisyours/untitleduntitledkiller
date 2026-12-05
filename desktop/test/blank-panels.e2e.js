// Blank CD panels end-to-end test in the real Electron app (bh-blank-panels). On a CD each panel's Background became its Insert, the
// parent of every other layer on the panel; turning the Insert off leaves the panel blank (no paper insert at all). Checks: saved designs
// move over silently (nothing changes, nothing is sent to the cloud again), the Layers panel shows Insert as the parent with the layers
// nested under it, the Insert's eye, Properties and the panel menu, each part blank in 3D (its pieces are not drawn, picked or exported:
// no front booklet and the disc shows through the lid), children off but Insert on keeps the paper, the print sheet's Blank look, undo,
// print files / CD kit / 3D model with blank parts, Simple's Leave blank switch and tiles, the viewer, the vinyl unchanged, and a restart.
// Run (Linux):  xvfb-run -a -s "-screen 0 1600x1000x24" node desktop/test/blank-panels.e2e.js
// Env: ELECTRON (electron binary), PLAYWRIGHT (module path), COMPASS_CFG (a copy of an app data folder holding at least one CD design;
// used as XDG_CONFIG_HOME, so it must contain "Tamed Player"; the test changes it), SHOTS (folder for screenshots, optional).
// Build first: cd desktop && node make-page.js
const path = require('path'), fs = require('fs');
const { _electron } = require(process.env.PLAYWRIGHT || 'playwright');
const JSZip = require('../app/lib/jszip.min.js');
const D = path.join(__dirname, '..'), SHOTS = process.env.SHOTS || '', sleep = ms => new Promise(r => setTimeout(r, ms));
const EXE = process.env.ELECTRON || path.join(D, 'node_modules/electron/dist/electron');
let fails = 0, passes = 0; const ok = (cond, what, info) => { if (cond) { passes++; console.log('  ok  ' + what); } else { fails++; console.log('  FAIL ' + what + (info !== undefined ? '  ' + JSON.stringify(info) : '')); } };
const launch = async () => {
  const app = await _electron.launch({ executablePath: EXE, args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', D], cwd: D, env: { ...process.env, ...(process.env.COMPASS_CFG ? { XDG_CONFIG_HOME: process.env.COMPASS_CFG } : {}) } });
  const w = await app.firstWindow(), errs = []; w.on('pageerror', e => errs.push(String(e.stack || e.message).slice(0, 400)));
  await w.setViewportSize({ width: 1500, height: 900 }).catch(() => { }); await sleep(6000); return { app, w, errs };
};
/* the JSON chunk of a .glb: which materials its meshes use */
const glbMats = buf => { const b = Buffer.from(buf), n = b.readUInt32LE(12), j = JSON.parse(b.slice(20, 20 + n).toString('utf8')), mats = j.materials || [];
  return (j.meshes || []).flatMap(m => m.primitives.map(p => (mats[p.material] || {}).name || '')); };
(async () => {
  let { app, w, errs } = await launch(); const allErrs = [];
  const shot = async n => { if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await w.screenshot({ path: path.join(SHOTS, n + '.png') }); } };
  const ev = (f, a) => w.evaluate(f, a);
  const wait = (f, a, ms = 8000) => w.waitForFunction(f, a, { timeout: ms }).then(() => true).catch(() => false);
  let id = null;
  try {
    console.log('Saved designs move over');
    /* every saved CD design (and the other designs kept beside it) as it was saved, then as the Creator reads it */
    const mig = await ev(() => { const out = { n: 0, same: 0, fp: 0, fpN: 0, off: 0 }, raw0 = JSON.parse(localStorage.getItem(KEY)) || {}, cd = raw0.cd || {};
      const all = [...Object.entries(cd.designs || {}), ...Object.entries(cd.alts || {}).flatMap(([pid, xs]) => (xs || []).map(x => [pid + '#alt', x]))];
      for (const [pid, D0] of all) { const raw = JSON.stringify(D0), c = col(pid); out.n++; const fx = JSON.stringify(cdInsFix(JSON.parse(raw))); if (fx === raw) out.same++; if (CD_KEYS.some(k => D0[k] && D0[k].off)) out.off++;
        if (c && S.cd.designs[pid]) { out.fpN++; const live = S.cd.designs[pid], a = fp3d(c); S.cd.designs[pid] = Object.assign(JSON.parse(raw), { vinyl: live.vinyl, art: live.art }); const b = fp3d(c); S.cd.designs[pid] = live; if (a === b) out.fp++; } }
      return out; });
    ok(mig.n > 0 && mig.same === mig.n, 'every saved CD design reads back unchanged: its Background is the Insert, its layers the children, in order', mig);
    ok(mig.off === 0, 'no panel starts blank', mig);
    ok(mig.fpN > 0 && mig.fp === mig.fpN, 'the cloud fingerprint of every case is the same as before the move (nothing is sent again)', mig);
    /* an old panel without a colour or a layer list, and a stray off value: tidied, and it paints exactly as before */
    const old = await ev(() => { const L = { id: 'x1', op: 1, rot: 0, type: 'shape', shape: 'rect', color: '#3366ff', w: 40, ar: 1, x: 60, y: 60 }, Dd = { front: { layers: [L] }, inside: { bg: '#222222', off: false, layers: [] }, disc: { bg: 'silver' } };
      Object.defineProperty(Dd, '_fmt', { value: 'cd100', enumerable: false }); const px = k => { const cv = document.createElement('canvas'); cv.width = cv.height = 200; paintSheet(cv.getContext('2d'), k, Dd[k] || { bg: '#ffffff', layers: [] }, 1.5, Dd); return [...cv.getContext('2d').getImageData(0, 0, 200, 200).data].join(); };
      const before = ['front', 'inside'].map(px).join('|'); Dd.disc.layers = Dd.disc.layers || []; cdInsFix(Dd); return { same: ['front', 'inside'].map(px).join('|') === before, front: Dd.front.bg, offGone: !('off' in Dd.inside), disc: Array.isArray(Dd.disc.layers), order: Dd.front.layers[0] === L }; });
    ok(old.same && old.front === '#ffffff' && old.offGone && old.disc && old.order, 'an old panel gets its white Insert and layer list, and looks the same', old);

    /* a jewel case project with a CD design; Advanced, the CD Creator, its CD tab, flat */
    id = await ev(() => { const c = cdList().find(x => S.cd.designs && S.cd.designs[x.id] && !cdNoEdit(x) && cdOk(x) && !x.example && cdDesign(x).front.layers.length); return c ? c.id : null; });
    ok(!!id, 'there is an editable project with a CD design', id);
    await ev(async id => { const t = ms => new Promise(r => setTimeout(r, ms)); S.prefs.theme = 'dark'; applyPrefs(); S.prefs.uiMode = 'advanced'; S.prefs.uiModeBy = {}; S.prefs.sxSeen = 1; S.cd.lock = false; S.cd.tool = 'move'; S.cd.caseType = 'jewel'; S.cd.tray = 'clear';
      act('nav', { dataset: { view: 'cd' } }); await t(800); cdOpenTab(id, false); await t(1200); S.cd.view = '2d'; cdAct('cd-sheet', { dataset: { k: 'front' } }); cdPick('front', []); refresh(); await t(900); }, id);
    const des = () => ev(id => JSON.parse(JSON.stringify(S.cd.designs[id])), id);
    let d0 = await des();

    console.log('Layers: Insert is the parent');
    const lp = await ev(() => { const g = $('#pslayers .psg.open .psg-b'), first = g && g.firstElementChild, kids = g && g.querySelector('.psl-kids'), sd = design(cdCol()).front;
      return { first: first && first.classList.contains('psins'), name: first && first.querySelector('.nm').textContent, kids: kids ? kids.querySelectorAll('[data-psl]').length : -1, n: sd.layers.length, order: kids ? [...kids.querySelectorAll('[data-psl]')].map(r => r.dataset.psl).join() : '', want: [...sd.layers].reverse().map(l => l.id).join(), bg: $$('#pslayers .psbg:not(.psins)').length, indent: kids && kids.querySelector('.psl-m') ? parseFloat(getComputedStyle(kids.querySelector('.psl-m')).paddingLeft) : 0, top: first ? parseFloat(getComputedStyle(first.querySelector('.psl-m')).paddingLeft) : 0 }; });
    ok(lp.first && lp.name === 'Insert', 'the panel\'s first row is its Insert', lp);
    ok(lp.kids === lp.n && lp.order === lp.want, 'every layer on the panel is nested under the Insert, in stacking order', lp);
    ok(lp.bg === 0, 'no Background row on a CD panel', lp);
    ok(lp.indent > lp.top, 'the children are indented under it', lp);
    ok(await ev(() => !$$('#cdpanel .psp-lab').some(e => e.textContent === 'Background') && $$('#cdpanel .psp-lab').some(e => e.textContent === 'Insert') && !!$('#cdpanel [data-act="cd-ieye"]')), 'Properties: Insert with Leave blank');
    ok(await ev(() => panelMenu('front').flatMap(i => i.sub || [i]).some(i => i.act === 'cd-ieye' && i.label === 'Leave panel blank')), 'the panel menu has Leave panel blank');
    /* for the picture: a group under the Insert, and a taller Layers panel */
    const ws0 = await ev(async () => { const sd = design(cdCol()).front, ws = JSON.stringify(S.cd.ws || null); if (sd.layers.length >= 3 && !sd.layers.some(l => l.g)) { const g = uid(); sd.layers.slice(0, 2).forEach(l => { l.g = g; l.gn = 'Background art'; }); save(); }
      S.cd.ws = psuFix({ v: 1, L: { w: 250, g: [] }, R: { w: 340, g: [psuG(['props', 'adjust'], .75), psuG(['layers', 'history'], 2.2)] }, F: [] }); refresh(); await new Promise(r => setTimeout(r, 900)); return ws; });
    await shot('layers-insert');
    await ev(async ws => { S.cd.ws = JSON.parse(ws) || S.cd.ws; refresh(); await new Promise(r => setTimeout(r, 600)); }, ws0); d0 = await des();

    console.log('The Insert eye');
    await w.locator('#pslayers .psins[data-ins="front"] .eye').click(); await sleep(400);
    let d1 = await des();
    ok(d1.front.off === true, 'the Insert eye turns the front booklet blank');
    ok(JSON.stringify({ ...d1.front, off: undefined }) === JSON.stringify({ ...d0.front, off: undefined }), 'its layers are kept as they were (only the Insert is off)');
    ok(await ev(() => !!$('#pslayers .psins.hid') && $('#pslayers .psins .nm').nextElementSibling.textContent === 'Blank' && !!$('#pslayers .psl-kids.off') && $$('#pslayers .psg-blank').length === 1), 'the row shows Blank and the children dim');
    const px2d = await ev(() => { const cv = $('#cd2d'), x = cv.getContext('2d'), r = x.getImageData(Math.round(cv.width / 2), Math.round(cv.height * .3), 1, 1).data; const cv2 = document.createElement('canvas'), sh = SHEETS.front; cv2.width = cv2.height = 60; paintSheet(cv2.getContext('2d'), 'front', design(cdCol()).front, 60 / (sh.w + 2 * BLEED), design(cdCol())); return { edit: [...r], real: [...cv2.getContext('2d').getImageData(0, 0, 60, 60).data].every(v => v === 0) }; });
    ok(px2d.real, 'a blank panel paints nothing at all (fully see-through)', px2d);
    ok(px2d.edit[3] === 255 && px2d.edit[0] > 180, 'the print sheet shows it as a see-through checkerboard', px2d.edit);
    await ev(() => cdUndo()); await sleep(300); ok(!(await des()).front.off, 'undo brings the insert back');
    await ev(() => cdRedo()); await sleep(300); ok((await des()).front.off === true, 'redo leaves it blank again');
    await ev(() => cdAct('cd-ieye', { dataset: { k: 'front' } })); ok(!(await des()).front.off, 'the eye again: the paper is back');

    console.log('Children off, Insert on: the paper stays');
    const paper = await ev(() => { const D = design(cdCol()), sd = D.inside, keep = sd.layers.map(l => !!l.hidden); sd.layers.forEach(l => { l.hidden = true; }); const sh = SHEETS.inside, cv = document.createElement('canvas'); cv.width = cv.height = 80; paintSheet(cv.getContext('2d'), 'inside', sd, 80 / (sh.w + 2 * BLEED), D); const p = cv.getContext('2d').getImageData(40, 40, 1, 1).data; sd.layers.forEach((l, i) => { l.hidden = keep[i]; }); return { a: p[3], rgb: '#' + [p[0], p[1], p[2]].map(v => v.toString(16).padStart(2, '0')).join(''), bg: toHex(sd.bg) }; });
    ok(paper.a === 255 && paper.rgb === paper.bg, 'every child hidden: the Insert\'s paper colour still prints', paper);

    console.log('3D: each part blank');
    const g3 = await ev(async () => { if (c3Off()) return { off: true }; S.cd.view = '3d'; refresh(); const up = () => typeof C3 !== 'undefined' && !!C3 && !!C3.panelMats && C3.panelMats.length > 0; for (let i = 0; i < 60 && !up(); i++) await new Promise(r => setTimeout(r, 200)); cdAct('cd-resetview', { dataset: {} }); await new Promise(r => setTimeout(r, 1500)); return { ok: up() }; });
    ok(g3.ok, '3D case is up', g3);
    const parts = await ev(async () => { const D = design(cdCol()), out = {}, vis = () => Object.fromEntries(CD_KEYS.map(k => [k, C3.panelMats.filter(m => m.userData.part === k).map(m => m.visible)]));
      const all = vis(); out.tagged = CD_KEYS.every(k => all[k].length > 0 && all[k].every(Boolean));
      for (const k of CD_KEYS) { insSet(D, [k], true); cdPaintTex(true); const v = vis(); out[k] = { hid: v[k].every(x => x === false), rest: CD_KEYS.filter(q => q !== k).every(q => v[q].every(Boolean)) }; insSet(D, [k], false); cdPaintTex(true); }
      out.back = Object.values(vis()).flat().every(Boolean); return out; });
    ok(parts.tagged, 'every piece of the case knows its part (front, inside, tray card, under tray, spines, disc)', parts);
    for (const k of ['front', 'inside', 'tray', 'trayIn', 'spineL', 'spineR', 'disc']) ok(parts[k] && parts[k].hid && parts[k].rest, `${k} blank: only its pieces are left out`, parts[k]);
    ok(parts.back, 'every part back on: the whole case shows');
    /* the front booklet's middle on screen: the booklet is picked there; left blank, the ray goes through the lid to what is behind */
    const thru = await ev(async () => { const D = design(cdCol()), bf = C3.print.find(m => m.userData.sheet === 'front'), v = new THREE.Vector3(); C3.root.updateMatrixWorld(true); bf.getWorldPosition(v); v.project(C3.cam);
      const r = C3.r.domElement.getBoundingClientRect(), e = { clientX: r.left + (v.x + 1) / 2 * r.width, clientY: r.top + (1 - v.y) / 2 * r.height }, a = pick(e);
      insSet(D, ['front'], true); cdPaintTex(true); C3.dirty = true; await new Promise(r => setTimeout(r, 700)); const b = pick(e); return { on: a && a.sheet, off: b && b.sheet }; });
    ok(thru.on === 'front' && thru.off && thru.off !== 'front', 'no front booklet: you see (and click) straight through the clear lid', thru);
    await ev(() => { cdPick('front', []); renderCdPanel(); C3.ty = -.42; C3.tx = .18; C3.dirty = true; }); await sleep(1500);
    await shot('3d-no-front-booklet');
    const glb = await ev(async id => { const c = col(id), g = await caseGLB(c, 256, true, 'cd'); return g ? Array.from(new Uint8Array(g)) : null; }, id);
    const gm = glb ? glbMats(glb) : [];
    ok(glb && !gm.includes('panel:front') && gm.includes('panel:inside') && gm.includes('panel:tray'), 'the 3D model (the cloud copy the web and phone show) has no front booklet', gm);
    const fpOn = await ev(id => { const c = col(id), D = design(c), a = fp3d(c); insSet(D, ['front'], false); const b = fp3d(c); insSet(D, ['front'], true); return a !== b; }, id);
    ok(fpOn, 'leaving a part blank sends the cloud a new case');

    console.log('Exports with blank parts');
    await ev(() => { const D = design(cdCol()); insSet(D, ['spineL'], true); save(); window.__saved = []; window.claude.use = async () => ({ save: async ({ filename, data }) => { window.__saved.push({ filename, data: Array.from(new Uint8Array(await data.arrayBuffer())) }); return { status: 'saved' }; } }); cdAct('cd-print', { dataset: {} }); });
    ok(await wait(() => window.__saved.length >= 1, null, 40000), 'print files are saved');
    let sv = await ev(() => window.__saved.map(s => ({ filename: s.filename, data: s.data })));
    let z = await JSZip.loadAsync(Buffer.from(sv[0].data)), names = Object.keys(z.files).sort();
    ok(!names.some(n => /Booklet front/.test(n)) && names.some(n => /Booklet inside/.test(n)) && names.some(n => /Tray card/.test(n)) && names.some(n => /Disc face/.test(n)), 'print files: the blank booklet front has no file; the rest are there', names);
    const specs = await z.file('specs.txt').async('string'); ok(/Left blank \(no insert\): Booklet front, Left spine/.test(specs), 'specs.txt names the blank panels', specs.split('\n').find(l => /blank/i.test(l)));
    const tray = await ev(async b => { const bm = await createImageBitmap(new Blob([new Uint8Array(b)], { type: 'image/png' })), cv = document.createElement('canvas'); cv.width = bm.width; cv.height = bm.height; const x = cv.getContext('2d'); x.drawImage(bm, 0, 0); const a = (u, v) => x.getImageData(Math.round(u * cv.width), Math.round(v * cv.height), 1, 1).data[3]; return { left: a(.01, .5), mid: a(.5, .5), right: a(.99, .5), w: cv.width }; }, Array.from(await z.file(names.find(n => /Tray card/.test(n))).async('uint8array')));
    ok(tray.left === 0 && tray.mid === 255 && tray.right === 255, 'a blank spine is left empty on the tray card file; the rest of the card prints', tray);
    await ev(() => { const ks = printKeys(); window.__saved = []; UI.kit = { scope: 'all', fmt: 'png', guides: 'on', edit: false, sel: new Set(ks) }; cdKitExport(); });
    ok(await wait(() => window.__saved.length >= 1, null, 40000), 'the CD kit is saved');
    sv = await ev(() => window.__saved.map(s => ({ filename: s.filename, data: s.data }))); z = await JSZip.loadAsync(Buffer.from(sv[0].data)); names = Object.keys(z.files);
    ok(!names.some(n => /Booklet front/.test(n)) && names.filter(n => /\.png$/.test(n)).length === (await ev(() => printKeys().length)) - 1, 'CD kit (with guides): the blank panel is left out, no page with crop marks', names);
    const toast0 = await ev(async () => { window.__saved = []; const t = $('#toast') || {}; UI.kit = { scope: 'sel', fmt: 'png', guides: 'off', edit: false, sel: new Set(['front']) }; openModal('cdkit', cdCol().id); await new Promise(r => setTimeout(r, 300)); const lab = ($('#modal [data-kitk="front"]') || {}).parentElement; const txt = lab ? lab.textContent : ''; $$('#modal [data-kitk]').forEach(i => { i.checked = i.dataset.kitk === 'front'; }); await cdKitExport(); await new Promise(r => setTimeout(r, 400)); const open = !!(UI.modal && UI.modal.kind === 'cdkit'); closeModal(); return { saved: window.__saved.length, txt, open, toast: ($('#toast') || t).textContent || '' }; });
    ok(toast0.saved === 0 && /blank/.test(toast0.txt) && /blank/i.test(toast0.toast), 'a kit of only the blank panel: nothing is saved, and it says why', toast0);
    const x3 = await ev(async id => { window.__saved = []; const c = col(id), z = new JSZip(); const okk = await addCD3D(c, z.folder('x')); const n = Object.keys(z.files), kj = JSON.parse(await z.file('x/kit/kit.json').async('string')); return { okk, n: n.filter(f => !z.files[f].dir), kit: kj.keys, blank: kj.blank, readme: (await z.file('x/README.txt').async('string')).split('\n').find(l => /blank/i.test(l)) || '' }; }, id);
    ok(x3.okk && !x3.n.some(f => /print\/.*Booklet front/.test(f)) && x3.n.some(f => /print\/.*Booklet inside/.test(f)) && !x3.kit.includes('front') && x3.blank.includes('front'), '3D model + print files: the blank front has no print or kit picture; kit.json lists it as blank', x3);
    await ev(() => { insSet(design(cdCol()), ['spineL'], false); save(); });

    console.log('The viewer');
    const vw = await ev(async () => { cdPaintTex(true); openViewer('case'); for (let i = 0; i < 40 && !UI.vw; i++) await new Promise(r => setTimeout(r, 150)); await new Promise(r => setTimeout(r, 2500)); const f = C3.panelMats.filter(m => m.userData.part === 'front'), r = { vw: !!UI.vw, hid: f.length > 0 && f.every(m => !m.visible), other: C3.panelMats.filter(m => m.userData.part === 'tray').every(m => m.visible) }; return r; });
    ok(vw.vw && vw.hid && vw.other, 'the viewer shows the case without its front booklet', vw);
    await shot('viewer-no-front');
    await ev(async () => { closeViewer(); await new Promise(r => setTimeout(r, 800)); });

    console.log('Simple: Leave blank');
    await ev(async () => { act('edm-set', { dataset: { ed: 'cd', k: 'simple' } }); await new Promise(r => setTimeout(r, 1200)); S.cd.view = '2d'; sxAct('cd-sx-part', { dataset: { k: 'inside' } }); refresh(); await new Promise(r => setTimeout(r, 900)); });
    const tog = w.locator('#sx .sx-tog[data-act="cd-sx-blank"]');
    ok(await tog.count() === 1 && (await tog.getAttribute('aria-checked')) === 'false' && /Leave the Inside blank/.test(await tog.innerText()), 'the Inside part has a Leave blank switch (off)', await tog.count());
    await tog.click(); await sleep(500);
    ok((await des()).inside.off === true, 'Leave blank turns the Inside\'s Insert off');
    ok(await ev(() => { const t = $('#sxrail .sx-part[data-k="inside"]'); return !!t && t.classList.contains('blank') && t.textContent.includes('Blank'); }), 'its tile shows Blank');
    ok((await w.locator('#sx .sx-tog').getAttribute('aria-checked')) === 'true', 'the switch shows on');
    ok(await ev(() => { const t = $('#sxrail .sx-part[data-k="front"]'); return !!t && t.classList.contains('blank'); }), 'the front (left blank in Advanced) shows Blank too');
    await shot('simple-part-blank');
    await w.locator('#sx .sx-tog').click(); await sleep(400); ok(!(await des()).inside.off, 'the switch again: the Inside has its insert back');
    await ev(async () => { sxAct('cd-sx-part', { dataset: { k: 'spines' } }); await new Promise(r => setTimeout(r, 600)); });
    await w.locator('#sx .sx-tog[data-act="cd-sx-blank"]').click(); await sleep(400);
    let d2 = await des(); ok(d2.spineL.off === true && d2.spineR.off === true, 'Spines: Leave blank leaves both spines blank');
    await w.locator('#sx .sx-tog[data-act="cd-sx-blank"]').click(); await sleep(300); d2 = await des(); ok(!d2.spineL.off && !d2.spineR.off, 'and brings both back');
    await ev(async () => { sxAct('cd-sx-part', { dataset: { k: 'tray' } }); await new Promise(r => setTimeout(r, 400)); sxAct('cd-sx-tool', { dataset: { k: 'bg' } }); await new Promise(r => setTimeout(r, 400)); });
    ok(await w.locator('#sx .sx-sheet .sx-tog[data-k="tray"]').count() === 1, 'the Background tool has the Leave blank switch too');
    await ev(async () => { sxAct('cd-sx-done', { dataset: {} }); act('edm-set', { dataset: { ed: 'cd', k: 'advanced' } }); await new Promise(r => setTimeout(r, 1000)); });

    console.log('Vinyl: no changes');
    const vin = await ev(async id => { const c = col(id); cdOpenTab(id, true); await new Promise(r => setTimeout(r, 1500)); S.cd.view = '2d'; refresh(); await new Promise(r => setTimeout(r, 600)); const D = design(c), k = S.cd.sheet, before = JSON.stringify(D);
      cdAct('cd-ieye', { dataset: { k } }); const after = JSON.stringify(D);
      return { vin: vinOn(c), ins: $$('#pslayers .psins').length, bg: $$('#pslayers .psbg').length, lab: $$('#cdpanel .psp-lab').map(e => e.textContent).includes('Background'), blankBtn: !!$('#cdpanel [data-act="cd-ieye"]'), same: before === after, menu: panelMenu(k).some(i => i.act === 'cd-ieye'), sx: (() => { const keep = S.cd.sheet; return insOn(D); })() }; }, id);
    ok(vin.vin && vin.ins === 0 && vin.bg === 1 && vin.lab && !vin.blankBtn && !vin.menu && !vin.sx, 'the vinyl keeps its Background row, with no Insert or Leave blank', vin);
    ok(vin.same, 'the Insert eye does nothing on a vinyl', vin);
    await ev(async id => { cdOpenTab(id, false); await new Promise(r => setTimeout(r, 1200)); save(); }, id);
    allErrs.push(...errs);

    console.log('After a restart');
    await ev(() => save()); await sleep(1500); await app.close(); ({ app, w, errs } = await launch());
    const rs = await ev(async id => { const t = ms => new Promise(r => setTimeout(r, ms)); act('nav', { dataset: { view: 'cd' } }); await t(800); cdOpenTab(id, false); await t(1200); S.cd.view = '2d'; cdAct('cd-sheet', { dataset: { k: 'front' } }); refresh(); await t(800); const D = S.cd.designs[id]; return { off: D.front.off, others: CD_KEYS.filter(k => k !== 'front').every(k => !D[k].off), row: !!$('#pslayers .psins.hid[data-ins="front"]') }; }, id);
    ok(rs.off === true && rs.others && rs.row, 'the front is still blank after a restart, and nothing else is', rs);
    await ev(id => { insSet(S.cd.designs[id], ['front'], false); save(); }, id);
    allErrs.push(...errs);
  } catch (e) { fails++; console.log('  FAIL threw ' + (e.stack || e)); }
  finally {
    ok(!allErrs.length, 'no page errors', allErrs.slice(0, 5));
    await app.close().catch(() => { });
    console.log(`\n${passes} passed, ${fails} failed`); process.exit(fails ? 1 : 0);
  }
})();
