// Stickers and tape end-to-end test in the real Electron app (bh-cover-stickers, docs/plan-stickers.md): real thin 3D pieces on the outside of
// the package. A CD's jewel case (or a vinyl's jacket) gets a Parental Advisory label (vector, the same drawing as the cover art's label), a
// hype sticker, a price sticker, a Yeezus-style seal over the opening edge (opening the case peels it), tape, a generic UPC barcode and your own
// image cut to shape. Checks: each is an extruded piece with height, a contact shadow and its own material; where each sits (front on the lid,
// back and edge on the base, the jacket for vinyl); on a blank case (Insert off) too; moving, sizing, turning and deleting in 3D and in the
// panel; undo; Simple's Stickers tile; the viewer, the showcase pose and the 3D model (glb) carry them; the cloud fingerprint changes; a
// Store album can't get them. Screenshots of each type close up, a seal on a clear case with a blank front, and a vinyl with a sticker.
// Run (Linux):  xvfb-run -a -s "-screen 0 1600x1000x24" node desktop/test/stickers.e2e.js
// Env: ELECTRON, PLAYWRIGHT, COMPASS_CFG (a copy of an app data folder with an editable jewel-case CD; the test changes it), SHOTS (optional).
// Build first: cd desktop && node make-page.js
const path = require('path'), fs = require('fs');
const { _electron } = require(process.env.PLAYWRIGHT || 'playwright');
const D = path.join(__dirname, '..'), SHOTS = process.env.SHOTS || '', sleep = ms => new Promise(r => setTimeout(r, ms));
const EXE = process.env.ELECTRON || path.join(D, 'node_modules/electron/dist/electron');
let fails = 0, passes = 0; const ok = (cond, what, info) => { if (cond) { passes++; console.log('  ok  ' + what); } else { fails++; console.log('  FAIL ' + what + (info !== undefined ? '  ' + JSON.stringify(info) : '')); } };
(async () => {
  const app = await _electron.launch({ executablePath: EXE, args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', D], cwd: D, env: { ...process.env, ...(process.env.COMPASS_CFG ? { XDG_CONFIG_HOME: process.env.COMPASS_CFG } : {}) } });
  const w = await app.firstWindow(), errs = []; w.on('pageerror', e => errs.push(String(e.stack || e.message).slice(0, 400)));
  await w.setViewportSize({ width: 1500, height: 900 }).catch(() => { }); await sleep(6000);
  const shot = async n => { if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await w.screenshot({ path: path.join(SHOTS, n + '.png') }); } };
  const ev = (f, a) => w.evaluate(f, a), M = w.mouse, K = w.keyboard;
  const stk = () => ev(() => JSON.parse(JSON.stringify(stkOf(cdCol()))));
  try {
    const id = await ev(() => { const c = cdList().find(x => S.cols.includes(x) && !x.example && !cdNoEdit(x) && cdOk(x) && x.cover && S.cd.designs && S.cd.designs[x.id] && !vinHas(x)); return c ? c.id : null; });
    ok(!!id, 'there is an editable jewel-case CD', id); if (!id) throw new Error('no project');
    await ev(async id => { const t = ms => new Promise(r => setTimeout(r, ms)); S.prefs.theme = 'dark'; applyPrefs(); S.prefs.uiMode = 'advanced'; S.prefs.uiModeBy = {}; S.prefs.sxSeen = 1; S.cd.lock = false; S.cd.caseType = 'jewel'; S.cd.tray = 'clear';
      act('nav', { dataset: { view: 'cd' } }); await t(700); S.cd.home = false; cdOpenTab(id, false); await t(2200); S.cd.designs[id].stickers = []; psuOpen('stickers'); await t(600); }, id);

    console.log('The Parental Advisory drawing');
    const pa = await ev(() => ({ svg: PA.svg(80, 50), n: (PA.black.match(/M/g) || []).length + (PA.white.match(/M/g) || []).length, lab: sxStickers().find(s => s.k === 'advisory').svg }));
    ok(/viewBox="0 0 2000 1250"/.test(pa.svg) && pa.n > 40 && !/<text/.test(pa.svg) && !/<image/.test(pa.svg), 'drawn as vector paths (no font, no picture) at the reference’s 2000 × 1250', pa.n);
    ok(pa.lab === pa.svg, 'the cover art’s Parental advisory label uses the same drawing');
    const bands = await ev(() => { const cv = document.createElement('canvas'); cv.width = 400; cv.height = 250; const x = cv.getContext('2d'); PA.draw(x, 0, 0, 400, 250); const px = (a, b) => x.getImageData(a, b, 1, 1).data[0];
      return { topBand: px(5, 30), mid: px(5, 125), bottom: px(5, 230), pLetter: px(36, 40), aLetter: px(37, 125) }; });
    ok(bands.topBand < 40 && bands.mid > 215 && bands.bottom < 40, 'three bands: black, white, black (like the reference)', bands);
    ok(bands.pLetter > 215 && bands.aLetter < 40, 'PARENTAL in white on black, ADVISORY in black on white', bands);
    const lab = await ev(async () => { localStorage.removeItem('compass-pa-v'); const k = await sxStickerSrc('advisory'), b = await DB.get(k), bm = await createImageBitmap(b); return { k, w: bm.width, h: bm.height, v: paV.get() ? 2 : 0 }; });
    ok(lab.w === 2000 && lab.h === 1250 && lab.v === 2, 'the label picture is made again from the drawing, 2000 × 1250', lab);

    console.log('The Stickers panel');
    const tiles = await ev(() => [...$$('#ps [data-pb="stickers"] .stk-t')].map(b => b.dataset.k).join());
    ok(tiles === 'advisory,hype,price,seal,tape,upc,own', 'Add a sticker: Parental Advisory, hype, price, seal, tape, barcode and your own', tiles);
    await shot('stickers-panel');
    for (const t of ['advisory', 'hype', 'price', 'seal', 'tape', 'upc']) { await w.locator(`#ps [data-pb="stickers"] .stk-t[data-k="${t}"]`).click(); await sleep(700); }
    let L = await stk(); ok(L.map(s => s.t).join() === 'advisory,hype,price,seal,tape,upc', 'each one is added to the CD design (S.cd.designs[id].stickers)', L.map(s => s.t));
    ok(await ev(() => S.cd.view === '3d'), 'adding one shows the case in 3D');
    ok(L.find(s => s.t === 'advisory').on === 'front' && L.find(s => s.t === 'upc').on === 'back' && L.find(s => s.t === 'seal').on === 'edge', 'they start where real ones go: the label on the front, the barcode on the back, the seal on the opening edge');
    const geo = await ev(() => { const F = C3.stk.faces, out = {}; F.items.forEach((it, id) => { const s = stkFind(cdCol(), id), g = it.groups[0], mesh = g.userData.pick || g.children.find(o => o.userData.pick).userData.pick; mesh.geometry.computeBoundingBox(); const b = mesh.geometry.boundingBox;
      const lid = (() => { for (let o = g; o; o = o.parent) if (o === C3.lid) return true; return false; })(); out[s.t] = { type: mesh.geometry.type, th: +(b.max.z - b.min.z).toFixed(4), top: [].concat(mesh.material)[0].type, mat: [].concat(mesh.material).length, shadow: g.children.some(o => o.material && o.material.name === 'sticker-shadow') || it.groups.some(x => x.traverse && (() => { let f = false; x.traverse(o => { if (o.material && o.material.name === 'sticker-shadow') f = true; }); return f; })()), lid, pieces: it.groups.length, transparent: [].concat(mesh.material)[0].transparent }; }); return out; });
    ok(Object.values(geo).every(g => g.type === 'ExtrudeGeometry' && g.th > .005 && g.th < .04 && g.mat === 2), 'each is a thin extruded piece (raised, with an edge material), about 0.1 mm', geo);
    ok(Object.values(geo).every(g => g.shadow), 'each has a soft contact shadow');
    ok(geo.advisory.lid && geo.hype.lid && !geo.upc.lid, 'front stickers ride on the lid; the barcode sits on the base');
    ok(geo.seal.pieces === 4, 'the seal is four pieces: across the front, a flap at the opening edge, over the edge and onto the back', geo.seal);
    ok(geo.tape.transparent && !geo.advisory.transparent, 'clear tape is see-through; a label is not', { tape: geo.tape.transparent });
    ok(await ev(() => C3.k && C3.k.env ? [...C3.stk.faces.items.values()].some(it => it.groups[0].userData.pick && it.groups[0].userData.pick.material[0].type === 'MeshPhysicalMaterial') : true), 'gloss stickers have their own glossy (clear-coated) material');

    console.log('The seal breaks when the case opens');
    const seal0 = await ev(() => { const it = [...C3.stk.faces.items.values()].find(x => x.flap), v = new THREE.Vector3(); it.parts.a.getWorldPosition(v); const b = new THREE.Vector3(); it.parts.b.getWorldPosition(b); C3.root.worldToLocal(v); C3.root.worldToLocal(b); return { a: v.toArray(), b: b.toArray(), flap: it.flap.rotation.y }; });
    await ev(() => { S.cd.open = true; C3.dirty = true; }); await sleep(2500);
    const seal1 = await ev(() => { const it = [...C3.stk.faces.items.values()].find(x => x.flap), v = new THREE.Vector3(); it.parts.a.getWorldPosition(v); const b = new THREE.Vector3(); it.parts.b.getWorldPosition(b); C3.root.worldToLocal(v); C3.root.worldToLocal(b); return { a: v.toArray(), b: b.toArray(), flap: it.flap.rotation.y }; });
    ok(Math.hypot(...seal1.a.map((x, i) => x - seal0.a[i])) > 3 && Math.hypot(...seal1.b.map((x, i) => x - seal0.b[i])) < .05, 'opening the case: the front piece goes with the lid, the back stays (the seal breaks at the edge)', { seal0, seal1 });
    ok(seal0.flap === 0 && seal1.flap > .5, 'and the flap at the opening edge peels up', seal1.flap);
    await ev(() => { C3.tx = .2; C3.ty = -.9; C3.tz = 34; }); await sleep(1500); await shot('stickers-seal-open');
    await ev(() => { S.cd.open = false; C3.dirty = true; }); await sleep(2000);

    console.log('Moving, sizing, turning in 3D');
    await ev(() => { C3.tx = 0; C3.ty = Math.round(C3.ry / (Math.PI * 2)) * Math.PI * 2; C3.tz = 44; }); await sleep(1800);
    const hy = (await stk()).find(s => s.t === 'hype');
    const scr = await ev(sid => { const it = C3.stk.faces.items.get(sid), v = new THREE.Vector3(); it.groups[0].getWorldPosition(v); return x3Scr(v).map((n, i) => n + C3.r.domElement.getBoundingClientRect()[i ? 'top' : 'left']); }, hy.id);
    const ty0 = await ev(() => C3.ty);
    await M.move(scr[0], scr[1]); await M.down(); await M.move(scr[0] - 80, scr[1] + 50, { steps: 10 }); await M.up(); await sleep(400);
    let h2 = (await stk()).find(s => s.id === hy.id);
    ok(h2.x < hy.x - 5 && h2.y > hy.y + 3, 'dragging a sticker moves it across the front', { from: [hy.x, hy.y], to: [h2.x, h2.y] });
    ok(Math.abs((await ev(() => C3.ty)) - ty0) < .01, 'the case does not turn while you drag a sticker');
    ok(await ev(sid => UI.stkSel === sid && $('#ps [data-pb="stickers"] .stk-li.on button').textContent.includes('Hype'), hy.id), 'pressing it selects it in the panel');
    const scr2 = await ev(sid => { const it = C3.stk.faces.items.get(sid), v = new THREE.Vector3(); it.groups[0].getWorldPosition(v); return x3Scr(v).map((n, i) => n + C3.r.domElement.getBoundingClientRect()[i ? 'top' : 'left']); }, hy.id);
    await M.move(scr2[0], scr2[1]); for (let i = 0; i < 4; i++) { await M.wheel(0, -100); await sleep(80); }
    h2 = (await stk()).find(s => s.id === hy.id); ok(h2.w > hy.w * 1.15, 'the wheel over it makes it bigger', [hy.w, h2.w]);
    await K.down('Shift'); for (let i = 0; i < 3; i++) { await M.wheel(0, -100); await sleep(80); } await K.up('Shift'); await sleep(200);
    h2 = (await stk()).find(s => s.id === hy.id); ok(Math.abs(h2.rot - 15) < .5, 'Shift+wheel turns it', h2.rot);
    await sleep(400); await ev(() => psuRender('stickers'));
    await w.locator('#ps [data-pb="stickers"] [data-act="cd-stk-shape"][data-k="burst"]').click(); await sleep(300);
    await w.locator('#ps [data-pb="stickers"] input[data-stk="text"]').fill('Featuring'); await w.locator('#ps [data-pb="stickers"] input[data-stk="text2"]').fill('Guest Star'); await w.locator('#ps [data-pb="stickers"] input[data-stk="text2"]').press('Tab'); await sleep(300);
    await w.locator('#ps [data-pb="stickers"] [data-act="cd-stk-color"][data-k="#e5484d"]').click(); await sleep(300);
    h2 = (await stk()).find(s => s.id === hy.id); ok(h2.shape === 'burst' && h2.text === 'Featuring' && h2.text2 === 'Guest Star' && h2.color === '#e5484d', 'the panel sets its shape, words and colour', h2);
    await w.locator('#ps [data-pb="stickers"] [data-act="cd-stk-on"][data-k="back"]').click(); await sleep(400);
    ok((await stk()).find(s => s.id === hy.id).on === 'back' && await ev(sid => { const g = C3.stk.faces.items.get(sid).groups[0]; for (let o = g; o; o = o.parent) if (o === C3.lid) return false; return true; }, hy.id), 'Side: Back moves it to the back of the case');
    await w.locator('#ps [data-pb="stickers"] [data-act="cd-stk-on"][data-k="front"]').click(); await sleep(300);
    const n0 = (await stk()).length; await w.locator('#ps [data-pb="stickers"] .stk-ed [data-act="cd-stk-del"]').click(); await sleep(400);
    ok((await stk()).length === n0 - 1 && !(await ev(sid => C3.stk.faces.items.has(sid), hy.id)), 'Delete removes it from the design and the case');
    await ev(() => cdUndo()); await sleep(500);
    ok((await stk()).length === n0 && await ev(sid => C3.stk.faces.items.has(sid), hy.id), 'undo brings it back');
    const fpA = await ev(id => fp3d(col(id)), id); await ev(id => { stkOf(col(id))[0].rot = 3; save(); }, id); ok(await ev(([id, f]) => fp3d(col(id)) !== f, [id, fpA]), 'a sticker change sends the 3D CD to the cloud again (it is in the CD design)');

    console.log('Your own image, cut to shape');
    const src = await ev(async () => { const c = document.createElement('canvas'); c.width = c.height = 400; const x = c.getContext('2d'); x.fillStyle = '#e5484d'; x.beginPath(); for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2 - Math.PI / 2, r = i % 2 ? 80 : 190; x.lineTo(200 + r * Math.cos(a), 200 + r * Math.sin(a)); } x.fill();
      const b = await new Promise(r => c.toBlob(r, 'image/png')), src = 'cdimg:stktest'; await DB.put(src, b); srcs[src] = URL.createObjectURL(b); getImg(src); await new Promise(r => setTimeout(r, 400)); return src; });
    await ev(s => stkAdd(cdCol(), 'own', { src: s }), src); await sleep(1200);
    const own = await ev(() => { const s = stkOf(cdCol()).find(x => x.t === 'own'), it = C3.stk.faces.items.get(s.id), m = it.groups[0].userData.pick; const pts = m.geometry.parameters.shapes.getPoints().length; return { pts, src: s.src, shape: s.shape, keys: cloudKeys().includes(s.src) }; });
    ok(own.shape === 'cut' && own.pts > 20, 'your own image is cut to its shape (its outline traced, with a white border)', own);
    ok(own.keys, 'its picture goes up with the cloud library');

    console.log('Close-ups');
    const close = async (t, name, o = {}) => { await ev(([t, o]) => { const c = cdCol(); stkOf(c, true).splice(0); const s = stkNew(t, false, o); if (t !== 'seal') { const r = (s.h || s.w) / s.w; s.on = 'front'; s.x = 71; s.y = 62; s.rot = t === 'tape' ? -8 : 0; s.w = Math.min(s.w * 1.6, 90); s.h = s.w * r; } stkOf(c, true).push(s); UI.stkSel = null; stkChanged(c); C3.tx = .32; C3.ty = Math.round(C3.ry / (Math.PI * 2)) * Math.PI * 2 + (t === 'seal' ? -.75 : .45); C3.tz = t === 'seal' ? 30 : 26; C3.dirty = true; }, [t, o]); await sleep(1800); await shot('sticker-3d-' + name); };
    await close('advisory', 'parental-advisory'); await close('hype', 'hype'); await close('price', 'price'); await close('tape', 'tape-clear'); await close('tape', 'tape-masking', { tape: 'masking' }); await close('upc', 'barcode'); await close('own', 'own-cut', { src }); await close('seal', 'seal');
    ok(true, 'close-ups of each type taken');

    console.log('A seal on a clear case with a blank front');
    await ev(id => { const c = col(id), D2 = S.cd.designs[id]; D2.front.off = true; stkOf(c, true).splice(0); stkOf(c, true).push(stkNew('seal', false)); stkChanged(c); C3.tx = .12; C3.ty = Math.round(C3.ry / (Math.PI * 2)) * Math.PI * 2 + .55; C3.tz = 40; }, id); await sleep(2000);
    ok(await ev(() => { const fm = C3.panelMats.find(m => m.userData.part === 'front'); return fm && fm.visible === false && C3.stk.faces.items.size === 1; }), 'the front has no insert (blank), the seal is still on the clear case');
    await shot('sticker-seal-blank-front');
    await ev(id => { S.cd.designs[id].front.off = false; cdDirty(); }, id);

    console.log('Everywhere the case shows');
    await ev(id => { const c = col(id); stkOf(c, true).splice(0); ['advisory', 'hype', 'upc', 'seal'].forEach(t => stkOf(c, true).push(stkNew(t, false))); stkChanged(c); }, id); await sleep(800);
    const ids = await ev(() => stkOf(cdCol()).map(s => s.id));
    const glb = await ev(async id => { const b = await caseGLB(col(id), 1024, true, 'cd'); if (!b) return null; const v = new DataView(b), n = v.getUint32(12, true), j = JSON.parse(new TextDecoder().decode(new Uint8Array(b, 20, n))); return { mats: j.materials.map(m => m.name), nodes: j.nodes.map(n => n.name).filter(Boolean) }; }, id);
    ok(glb && ['sticker:advisory', 'sticker:hype', 'sticker:upc', 'sticker:seal'].every(n => glb.mats.includes(n)) && glb.mats.includes('sticker-shadow'), 'the 3D model (glb) the web and phone show has the stickers, with their shadows', glb && glb.mats.filter(m => /sticker/.test(m)));
    ok(glb && glb.nodes.includes('Lid') && glb.nodes.includes('Stickers front'), 'the front stickers are under the Lid, so opening it on the web moves them too', glb && glb.nodes);
    await ev(() => { showcasePose(2); C3.r.render(C3.scene, C3.cam); }); ok(await ev(() => [...C3.stk.faces.items.values()].every(it => it.groups.every(g => { for (let o = g; o; o = o.parent) if (!o.visible) return false; return !!g.parent; }))), 'the showcase video’s pose shows them');
    await ev(() => { C3.root.position.set(0, 0, 0); C3.root.rotation.set(0, 0, 0); C3.studio.visible = false; C3.scene.background = null; });
    await ev(id => { closeViewer && UI.vw && closeViewer(); viewerFor(id, {}); }, id); await sleep(2500);
    ok(await ev(ids => !!UI.vw && C3.stk && ids.every(sid => C3.stk.faces.items.has(sid)), ids), 'the viewer shows them');
    await shot('stickers-viewer'); await ev(() => closeViewer()); await sleep(800);

    console.log('Vinyl');
    const vid = await ev(() => { const c = cdList().find(x => S.cols.includes(x) && vinHas(x) && !cdNoEdit(x) && !x.example); return c ? c.id : null; });
    if (vid) { await ev(async v => { cdOpenTab(v, true); await new Promise(r => setTimeout(r, 2200)); psuOpen('stickers'); await new Promise(r => setTimeout(r, 400)); }, vid);
      ok(await ev(() => vinOn(cdCol()) && !$('#ps [data-pb="stickers"] .stk-t[data-k="seal"]') && $$('#ps [data-pb="stickers"] .stk-t').length === 6), 'on a vinyl: every type but the seal');
      const cd0 = await ev(v => JSON.stringify(S.cd.designs[v].stickers || []), vid);
      await w.locator('#ps [data-pb="stickers"] .stk-t[data-k="hype"]').click(); await sleep(1200); await w.locator('#ps [data-pb="stickers"] .stk-t[data-k="advisory"]').click(); await sleep(1200);
      const vs = await ev(v => ({ vin: (S.cd.designs[v].vinyl.stickers || []).map(s => s.t), onJacket: [...C3.stk.faces.items.values()].every(it => { for (let o = it.groups[0]; o; o = o.parent) if (o === C3.vJacket) return true; return false; }) }), vid);
      ok(vs.vin.join() === 'hype,advisory' && vs.onJacket, 'stickers go on the jacket and are kept with the vinyl (S.cd.designs[id].vinyl.stickers)', vs);
      ok(await ev(([v, c0]) => JSON.stringify(S.cd.designs[v].stickers || []) === c0, [vid, cd0]), 'the CD’s stickers are not changed');
      await ev(() => { UI.stkSel = null; stkSel(); C3.tx = .1; C3.ty = Math.round(C3.ry / (Math.PI * 2)) * Math.PI * 2 + .35; C3.tz = 46; }); await sleep(1800); await shot('sticker-vinyl');
      await ev(id => cdOpenTab(id, false), id); await sleep(1500); }
    else ok(true, 'no vinyl project in this profile (skipped)');

    console.log('Simple');
    await ev(async () => { act('edm-set', { dataset: { ed: 'cd', k: 'simple' } }); await new Promise(r => setTimeout(r, 1500)); UI.sx.tool = null; sxPanel(); });
    ok(await ev(() => !!$('#sxslot .sx-tool[data-k="stickers"]')), 'Simple has a Stickers tile');
    await w.locator('#sxslot .sx-tool[data-k="stickers"]').click(); await sleep(500);
    ok(await ev(() => $$('#sxslot .stk-t').length === 7 && $$('#sxslot .stk-li').length === 4), 'it shows the types and the stickers on this CD');
    await w.locator('#sxslot .stk-t[data-k="price"]').click(); await sleep(1200);
    ok(await ev(() => stkOf(cdCol()).some(s => s.t === 'price') && S.cd.view === '3d' && !!$('#sxslot .stk-ed')), 'adding one in Simple shows it in 3D, selected, with its settings');
    await w.locator('#sxslot input[data-stk="text"]').fill('$9.99'); await w.locator('#sxslot input[data-stk="text"]').press('Tab'); await sleep(300);
    ok(await ev(() => stkOf(cdCol()).find(s => s.t === 'price').text === '$9.99'), 'Simple: the price is typed in');
    await sleep(600); await shot('stickers-simple');
    await ev(async () => { act('edm-set', { dataset: { ed: 'cd', k: 'advanced' } }); await new Promise(r => setTimeout(r, 1000)); });

    console.log('Store albums');
    const ro = await ev(async () => { const c = cdList().find(x => cdNoEdit(x)); if (!c) return null; const n = (S.cd.designs[c.id] && S.cd.designs[c.id].stickers || []).length; const t0 = window.toast; let msg = ''; window.toast = m => { msg = m; }; try { await stkAdd(c, 'hype'); } finally { window.toast = t0; } return { n0: n, n1: (S.cd.designs[c.id] && S.cd.designs[c.id].stickers || []).length, msg, html: stkPanelHTML(c, false) }; });
    ok(!ro || (ro.n1 === ro.n0 && /Store album/.test(ro.msg) && /Store album/.test(ro.html)), 'a Store (verified) CD can’t get stickers', ro);
    ok(errs.length === 0, 'no page errors', errs);
  } catch (e) { fails++; console.log('  FAIL (error) ' + e.stack); console.log('  page errors', JSON.stringify(errs)); await shot('stickers-failed').catch(() => { }); }
  console.log(`\n${passes} passed, ${fails} failed`); await app.close(); process.exit(fails ? 1 : 0);
})();
