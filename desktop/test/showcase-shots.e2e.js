// Showcase pictures in the real Electron app: product shots of a CD and of a vinyl, drawn from the real 3D model. The Creator (Simple and Advanced) and the hub's menus
// offer Showcase; the dialog has Video | Screenshots. Checks the entry points, the presets, each picture's size, a transparent PNG (clear corners, solid middle, soft edges),
// the solid / studio / cover backgrounds, the shadow, JPG, one zip with its files, "Current view" (the camera set with the gizmo), that nothing from the page is in a shot and
// that the 3D view is put back as it was. Also the video tab still opens the video settings.
// Run (Linux):  xvfb-run -a -s "-screen 0 1600x1000x24" node desktop/test/showcase-shots.e2e.js      Build first: cd desktop && node make-page.js
// Env: ELECTRON, PLAYWRIGHT, COMPASS_CFG, SHOTS (folder for light and dark screenshots of the dialog), SAMPLES (folder to keep some of the pictures in)
const path = require('path'), fs = require('fs');
const { _electron } = require(process.env.PLAYWRIGHT || 'playwright');
const D = path.join(__dirname, '..'), SHOTS = process.env.SHOTS || '', SAMPLES = process.env.SAMPLES || '', sleep = ms => new Promise(r => setTimeout(r, ms));
const EXE = process.env.ELECTRON || path.join(D, 'node_modules/electron/dist/electron');
let fails = 0, passes = 0; const ok = (cond, what, info) => { if (cond) { passes++; console.log('  ok  ' + what); } else { fails++; console.log('  FAIL ' + what + (info !== undefined ? '  ' + JSON.stringify(info) : '')); } };
(async () => {
  if (!process.env.COMPASS_CFG) process.env.COMPASS_CFG = await require('./make-fixture').fresh();
  const app = await _electron.launch({ executablePath: EXE, args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', D], cwd: D, env: { ...process.env, XDG_CONFIG_HOME: process.env.COMPASS_CFG } });
  const w = await app.firstWindow(), errs = []; w.on('pageerror', e => errs.push(String(e.stack || e.message).slice(0, 300)));
  await w.setViewportSize({ width: 1500, height: 900 }).catch(() => { }); await sleep(6000);
  const ev = (f, a) => w.evaluate(f, a);
  const shot = async n => { if (!SHOTS) return; fs.mkdirSync(SHOTS, { recursive: true }); for (const t of ['dark', 'light']) { await ev(t => { S.prefs.theme = t; save(); applyPrefs(); }, t); await sleep(400); await w.screenshot({ path: path.join(SHOTS, n + '-' + t + '.png') }); } await ev(() => { S.prefs.theme = 'dark'; save(); applyPrefs(); }); };
  const wait = async (f, ms = 20000, a) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await ev(f, a).catch(() => false)) return true; await sleep(200); } return false; };
  const keep = (name, i = 0) => ev(async ([i]) => { const f = UI.lastShots[i]; const u = new Uint8Array(await f.blob.arrayBuffer()); let s = ''; for (let j = 0; j < u.length; j += 8192) s += String.fromCharCode.apply(null, u.subarray(j, j + 8192)); return btoa(s); }, [i]).then(b => { if (SAMPLES) { fs.mkdirSync(SAMPLES, { recursive: true }); fs.writeFileSync(path.join(SAMPLES, name), Buffer.from(b, 'base64')); } });
  const stats = () => ev(async () => Promise.all(UI.lastShots.map(async f => { const b = await createImageBitmap(f.blob), cv = document.createElement('canvas'); cv.width = b.width; cv.height = b.height; const x = cv.getContext('2d'); x.drawImage(b, 0, 0); const d = x.getImageData(0, 0, b.width, b.height).data; let a0 = 0, a255 = 0, mid = 0, sum = 0; for (let i = 3; i < d.length; i += 4) { const a = d[i]; if (!a) a0++; else if (a === 255) a255++; else mid++; sum += d[i - 3] + d[i - 2] + d[i - 1]; } const px = (X, Y) => Array.from(x.getImageData(X, Y, 1, 1).data);
    let x0 = b.width, x1 = 0, y0 = b.height, y1 = 0; for (let y = 0; y < b.height; y += 2) for (let X = 0; X < b.width; X += 2) if (d[(y * b.width + X) * 4 + 3] > 40) { x0 = Math.min(x0, X); x1 = Math.max(x1, X); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    return { k: f.k, name: f.name, type: f.blob.type, w: b.width, h: b.height, a0, a255, mid, total: d.length / 4, corner: px(2, 2), tr: px(b.width - 3, 2), mid_: px(b.width >> 1, b.height >> 1), box: [x0, y0, x1, y1], sum }; })));
  /* the dialog: choose what to make, then render (the pictures are kept instead of saved) */
  const run = async o => { await ev(() => { UI.keepShots = true; UI.lastShots = null; UI.lastShotZip = null; }); await ev(() => { window.__ex = exportShowcase('shots'); });
    if (!await wait(() => !!document.querySelector('#showdlg #shw-kinds'))) return false;
    await ev(o => { const q = s => document.querySelector('#showdlg ' + s), click = (s, k) => { const b = q(s + ' button[data-k="' + k + '"]'); if (b) b.click(); };
      const want = new Set(o.kinds); q('#shw-kinds').querySelectorAll('button[data-k]').forEach(b => { if (b.classList.contains('armed') !== want.has(b.dataset.k)) b.click(); }); click('#shw-size', o.ratio); click('#shw-res', String(o.res)); click('#shw-bg', o.bg); click('#shw-shadow', o.shadow ? 'on' : 'off'); click('#shw-fmt', o.fmt); click('#shw-out', o.out);
      if (o.bgc) { const i = q('#shw-bgc'); i.value = o.bgc; i.dispatchEvent(new Event('input')); } }, o);
    await ev(() => document.querySelector('#showdlg #shw-go').click()); return wait(() => !!UI.lastShots, 240000); };
  const suite = async (label, fmt) => {
    console.log(label);
    const vin = fmt === 'vinyl', kinds = vin ? ['front', 'back', 'half', 'open', 'hero', 'disc', 'flat'] : ['front', 'back', 'open', 'hero', 'disc', 'flat'];
    const names = await ev(() => { const d = document.querySelector('#showdlg'); return d ? 1 : 0; }); ok(!names, 'no dialog open yet');
    ok(await ev(() => { const k = shotKinds(true).map(x => x[0]).join(), c = shotKinds(false).map(x => x[0]).join(); return k === 'front,back,half,open,hero,disc,flat,view' && c === 'front,back,open,hero,disc,flat,view'; }), 'presets: CD has no record-half-out, vinyl has it, both have Current view');
    /* the dialog */
    await ev(() => { delete S.cd.shotSet; window.__ex = exportShowcase('shots'); }); ok(await wait(() => !!document.querySelector('#showdlg #shw-kinds')), 'Showcase opens on its Screenshots tab');
    const dlg = await ev(() => { const q = s => document.querySelector('#showdlg ' + s); return { tabs: [...q('#shw-mode').querySelectorAll('button')].map(b => b.textContent.trim()), on: q('#shw-mode .armed').textContent.trim(), kinds: [...q('#shw-kinds').querySelectorAll('button[data-k]')].map(b => b.dataset.k + (b.classList.contains('armed') ? '+' : '-')).join(), bg: [...q('#shw-bg').querySelectorAll('button')].map(b => b.textContent.trim()), sizes: [...q('#shw-size').querySelectorAll('button')].map(b => b.textContent.trim()), res: [...q('#shw-res').querySelectorAll('button')].map(b => b.textContent.trim()), fmt: [...q('#shw-fmt').querySelectorAll('button')].map(b => b.textContent.trim()), out: [...q('#shw-out').querySelectorAll('button')].map(b => b.textContent.trim()), sum: q('#shw-sum').textContent, song: !!q('#shw-song') && q('#shw-vsec').hidden, vinyl: /vinyl/.test(q('#shw-sub').textContent) }; });
    ok(dlg.tabs.join() === 'Video,Screenshots' && dlg.on === 'Screenshots', 'the dialog has Video | Screenshots', dlg.tabs); ok(dlg.kinds === kinds.map(k => k + '+').join() + ',view-', 'every preset is ticked, Current view is not', dlg.kinds);
    ok(dlg.bg.join() === 'Transparent,Colour,Soft studio,Cover, blurred' && dlg.sizes.join() === 'Square,4:3,9:16,16:9' && /4K/.test(dlg.res.join()) && /JPG/.test(dlg.fmt.join()) && /zip/.test(dlg.out.join()), 'background, size, resolution, format and save-as choices', dlg);
    ok(dlg.song && dlg.vinyl === vin, 'the video settings are hidden on this tab; the text names the ' + (vin ? 'vinyl' : 'CD'), dlg);
    await ev(() => document.querySelector('#showdlg #shw-res button[data-k="2160"]').click()); await ev(() => document.querySelector('#showdlg #shw-size button[data-k="16:9"]').click()); ok(/3840 × 2160/.test(await ev(() => document.querySelector('#showdlg #shw-sum').textContent)), '4K, 16:9 is 3840 × 2160');
    await ev(() => document.querySelector('#showdlg #shw-size button[data-k="9:16"]').click()); ok(/2160 × 3840/.test(await ev(() => document.querySelector('#showdlg #shw-sum').textContent)), '4K, 9:16 is 2160 × 3840');
    await shot('s1-dialog-' + fmt);
    await ev(() => document.querySelector('#showdlg #shw-mode button[data-k="video"]').click()); ok(await wait(() => !!document.querySelector('#showdlg #shw-song') && !document.querySelector('#showdlg #shw-vsec').hidden), 'the Video tab shows the video settings'); ok(/Export video/.test(await ev(() => document.querySelector('#showdlg #shw-go').textContent)), 'the button says Export video on that tab');
    await ev(() => document.querySelector('#showdlg #shw-cancel').click()); ok(await wait(() => !document.querySelector('#showdlg')), 'Cancel closes it');
    const before = await ev(() => ({ rx: C3.rx, ry: C3.ry, z: C3.z, vis: C3.r.domElement.style.visibility, w: C3.r.domElement.width, giz: !!C3.giz, lid: C3.lid.rotation.y, dx: C3.disc.position.x, kids: C3.root.children.map(o => o.visible).join() }));
    /* transparent PNGs, one of each preset, square 720 */
    ok(await run({ kinds, ratio: '1:1', res: 720, bg: 'clear', shadow: false, fmt: 'png', out: 'files' }), 'rendering finishes: ' + kinds.length + ' pictures'); const st = await stats();
    ok(st.length === kinds.length && st.map(s => s.k).join() === kinds.join(), 'one picture per ticked preset, in order', st.map(s => s.k));
    ok(st.every(s => s.w === 720 && s.h === 720 && /png/.test(s.type)), 'each is a 720 × 720 PNG', st.map(s => [s.w, s.h, s.type]));
    ok(st.every(s => s.corner[3] === 0 && s.tr[3] === 0), 'transparent: the corners are clear', st.map(s => [s.corner[3], s.tr[3]]));
    ok(st.every(s => s.a255 > s.total * .08 && s.a0 > s.total * .08), 'a solid subject on a clear background', st.map(s => [s.k, Math.round(s.a255 / s.total * 100), Math.round(s.a0 / s.total * 100)]));
    ok(st.every(s => s.mid > 100), 'edges are anti-aliased (soft alpha at the rim)', st.map(s => s.mid));
    ok(st.every(s => (s.box[2] - s.box[0]) > 720 * .4 && s.box[0] > 5 && s.box[1] > 5 && s.box[2] < 715 && s.box[3] < 715), 'every subject is framed inside the picture', st.map(s => s.box));
    ok(st.every(s => Math.abs((s.box[0] + s.box[2]) / 2 - 360) < 80 && Math.abs((s.box[1] + s.box[3]) / 2 - 360) < 80), 'and roughly centred', st.map(s => s.box));
    ok(new Set(st.map(s => s.sum)).size === st.length, 'the pictures all differ');
    const after = await ev(() => ({ rx: C3.rx, ry: C3.ry, z: C3.z, vis: C3.r.domElement.style.visibility, w: C3.r.domElement.width, giz: !!C3.giz, lid: C3.lid.rotation.y, dx: C3.disc.position.x, kids: C3.root.children.map(o => o.visible).join(), rec: C3.rec, busy: UI.recBusy }));
    await sleep(800); const after2 = await ev(() => ({ rx: C3.rx, ry: C3.ry, z: C3.z, vis: C3.r.domElement.style.visibility, w: C3.r.domElement.width, giz: !!C3.giz, lid: C3.lid.rotation.y, dx: C3.disc.position.x, kids: C3.root.children.map(o => o.visible).join(), rec: C3.rec, busy: UI.recBusy }));
    ok(!after2.rec && !after2.busy && after2.vis === before.vis && after2.rx === before.rx && after2.ry === before.ry && after2.z === before.z && after2.giz === before.giz && after2.kids === before.kids && after2.lid === before.lid, 'the 3D view is put back as it was', { before, after2 });
    ok(Math.abs(after2.w - before.w) < 4, 'its canvas is back at the screen size', [before.w, after2.w]);
    if (SAMPLES) for (const k of ['front', 'hero', 'open', 'flat', 'half', 'disc']) { const i = kinds.indexOf(k); if (i >= 0) await keep(`${fmt}-${k}-transparent.png`, i); }
    /* soft studio background with a shadow: opaque everywhere, and the shadow darkens the area under the subject */
    ok(await run({ kinds: ['front', 'hero'], ratio: '4:3', res: 720, bg: 'studio', shadow: true, fmt: 'png', out: 'files' }), 'studio background renders'); const s2 = await stats();
    ok(s2.length === 2 && s2.every(s => s.w === 960 && s.h === 720 && s.a0 === 0 && s.corner[3] === 255), '4:3 at 720p is 960 × 720 and the studio fills it', s2.map(s => [s.w, s.h, s.a0]));
    ok(s2.every(s => s.corner[0] > 150 && s.corner[0] < 235), 'the corner is the soft grey of the studio', s2.map(s => s.corner));
    if (SAMPLES) await keep(`${fmt}-hero-studio.png`, 1);
    ok(await run({ kinds: ['front'], ratio: '1:1', res: 720, bg: 'clear', shadow: true, fmt: 'png', out: 'files' }), 'shadow on, transparent'); const s3 = await stats(); const noShadow = st[0];
    ok(s3[0].a0 < noShadow.a0 && s3[0].mid > noShadow.mid, 'the soft shadow adds soft semi-transparent pixels around the subject', [s3[0].a0, noShadow.a0, s3[0].mid, noShadow.mid]);
    ok(await run({ kinds: ['front'], ratio: '1:1', res: 720, bg: 'solid', bgc: '#c0392b', shadow: false, fmt: 'png', out: 'files' }), 'a solid colour background'); const s4 = await stats();
    ok(Math.abs(s4[0].corner[0] - 192) <= 1 && Math.abs(s4[0].corner[1] - 57) <= 1 && Math.abs(s4[0].corner[2] - 43) <= 1 && s4[0].a0 === 0, 'the corner is the chosen colour', s4[0].corner);
    ok(await run({ kinds: ['front'], ratio: '16:9', res: 720, bg: 'cover', shadow: true, fmt: 'png', out: 'files' }), 'the cover, blurred as the background'); const s5 = await stats();
    ok(s5[0].w === 1280 && s5[0].h === 720 && s5[0].a0 === 0, '16:9 at 720p is 1280 × 720 and the cover fills it', [s5[0].w, s5[0].h, s5[0].a0]);
    if (SAMPLES) await keep(`${fmt}-front-cover-bg.png`, 0);
    ok(await run({ kinds: ['front', 'back'], ratio: '9:16', res: 720, bg: 'clear', shadow: false, fmt: 'jpg', out: 'files' }), 'JPG renders'); const s6 = await stats();
    ok(s6.length === 2 && s6.every(s => s.w === 720 && s.h === 1280 && /jpeg/.test(s.type) && /\.jpg$/.test(s.name) && s.a0 === 0 && s.corner[3] === 255), '9:16 at 720p is 720 × 1280, as JPG, with a white (not clear) background', s6.map(s => [s.w, s.h, s.type, s.corner]));
    ok(s6[0].corner[0] > 250 && s6[0].corner[1] > 250, 'the see-through background became white in the JPG', s6[0].corner);
    /* one zip */
    ok(await run({ kinds, ratio: '1:1', res: 720, bg: 'clear', shadow: true, fmt: 'png', out: 'zip' }), 'one .zip renders');
    const z = await ev(async () => { const Z = UI.lastShotZip; if (!Z) return null; const zz = await JSZip.loadAsync(Z.blob); return { name: Z.name, files: Object.keys(zz.files).sort(), n: UI.lastShots.length, proj: safeName(cdCol().name) }; });
    ok(z && z.name === z.proj + ' - ' + (vin ? 'Vinyl' : 'CD') + ' showcase.zip', 'the zip is named "<Project> - ' + (vin ? 'Vinyl' : 'CD') + ' showcase.zip"', z && z.name); ok(z && z.files.length === kinds.length && z.files.every(f => /\.png$/.test(f)) && z.files.every(f => f.startsWith(z.proj + ' - ' + (vin ? 'Vinyl' : 'CD') + ' ')), 'it holds one PNG per picture, named for the project and the shot', z && z.files);
    /* Current view: the camera set with the gizmo */
    await ev(async () => { C3.ty = Math.PI; C3.tx = .5; await new Promise(r => setTimeout(r, 2500)); }); const cam1 = await ev(() => ({ rx: C3.rx, ry: C3.ry, ty: C3.ty })); ok(Math.abs(cam1.ry - Math.PI) < .05 && Math.abs(cam1.rx - .5) < .05, 'the camera is turned to the back and tilted (like the gizmo)', cam1);
    ok(await run({ kinds: ['view', 'front'], ratio: '1:1', res: 720, bg: 'clear', shadow: false, fmt: 'png', out: 'files' }), 'Current view renders'); const s7 = await stats();
    const sv = s7.find(s => s.k === 'view'), sf = s7.find(s => s.k === 'front'); ok(s7.length === 2 && sv && sf && sv.sum !== sf.sum && sv.a255 > sv.total * .01, 'Current view is the camera as the gizmo left it (not the front shot)', s7.map(s => [s.k, s.sum]));
    if (SAMPLES) await keep(`${fmt}-current-view-back.png`, 0);
    const cam2 = await ev(() => ({ ry: C3.ry, ty: C3.ty })); ok(Math.abs(cam2.ry - cam1.ry) < .05 && Math.abs(cam2.ty - cam1.ty) < 1e-6, 'and the gizmo view stays where it was', [cam1, cam2]);
    await ev(() => gzReset());
  };
  try {
    ok(await ev(() => typeof exportShowcase === 'function' && typeof shotKinds === 'function'), 'the showcase code is in the page');
    /* the hub's menus */
    const hub = await ev(() => { const id = cdList().find(x => S.cols.includes(x) && !x.example && cdOk(x) && S.cd.designs && S.cd.designs[x.id]).id, c = col(id), m = cdCardMenu(id), sc = m.find(i => /^Showcase/.test(i.label || '')), vm = cdCardMenu(id, 'vinyl').find(i => /^Showcase/.test(i.label || '')), { D, all } = designSet(c); return { id, both: vinHas(c), top: !!sc, sub: sc && sc.sub && sc.sub.map(x => x.label).join(), vinyl: vm && vm.k, act: sc && (sc.act || (sc.sub && sc.sub[0].act)) }; });
    ok(hub.top && hub.act === 'cdh-showcase' && /^CD/.test(hub.sub || '') && /Vinyl/.test(hub.sub || ''), 'the hub card menu (⋯ and right-click) has Showcase… with CD and Vinyl', hub); ok(hub.vinyl === 'vinyl', 'a vinyl design’s menu has Showcase… for the vinyl', hub);
    await ev(async id => { const t = ms => new Promise(r => setTimeout(r, ms)); S.prefs.uiMode = 'advanced'; S.prefs.uiModeBy = {}; S.prefs.reduceMotion = false; S.cd.lock = false; act('nav', { dataset: { view: 'library' } }); await t(500); act('nav', { dataset: { view: 'cd' } }); await t(800); }, hub.id);
    /* from the hub: opens the viewer in the chosen format, then the pictures dialog */
    await ev(id => { act('cdh-showcase', { dataset: { id, k: 'vinyl' } }); }, hub.id); ok(await wait(() => !!document.querySelector('#showdlg #shw-kinds'), 30000), 'Showcase… from the hub opens the pictures dialog'); ok(await ev(() => !!C3 && C3.vinyl && /vinyl/.test(document.querySelector('#showdlg #shw-sub').textContent)), 'for the vinyl, when Vinyl was chosen');
    await ev(() => document.querySelector('#showdlg #shw-cancel').click()); await ev(() => { closeViewer && closeViewer(); }).catch(() => { }); await sleep(800);
    for (const mode of ['advanced', 'simple']) {
      await ev(async ([mode, id]) => { const t = ms => new Promise(r => setTimeout(r, ms)); if (UI.vw) { try { act('vw-close', { dataset: {} }); } catch (e) { } await t(500); } S.prefs.uiMode = mode; S.prefs.uiModeBy = {}; S.prefs.reduceMotion = false; S.cd.lock = false; act('nav', { dataset: { view: 'library' } }); await t(500); act('nav', { dataset: { view: 'cd' } }); await t(800); S.cd.home = false; cdOpenTab(id, false); await t(1500); if (S.cd.view !== '3d') { if (mode === 'simple') { S.cd.view = '3d'; act('edm-set', { dataset: { ed: 'cd', k: 'simple' } }); } else cdAct('cd-view', { dataset: { k: '3d' } }); } for (let i = 0; i < 80 && !(C3 && !C3.building && C3.r.domElement.isConnected); i++) await t(100); await t(1500); UI.cdv = UI.cdv || {}; UI.cdv.auto = false; if (UI.cdIso) cdIsoSet(null); C3.tx = C3.rx = 0; C3.ty = C3.ry = 0; C3.tz = C3.z = 44; }, [mode, hub.id]);
      ok(await ev(() => !UI.vw && !!C3 && C3.r.domElement.isConnected && S.cd.view === '3d' && !!C3.giz), mode + ': the Creator’s 3D view is up, with the gizmo');
      if (mode === 'simple') { await ev(() => sxExpOpen()); const e = await ev(() => { const b = document.querySelector('.sx-eo[data-k="shots"]'); return b ? { t: b.textContent, dis: b.disabled } : null; }); ok(e && !e.dis && /Showcase pictures/.test(e.t), 'Simple: Export has Showcase pictures', e); await shot('s2-simple-export'); await ev(() => sxAct('cd-sx-expclose')); }
      else { const m = await ev(() => { const b = document.querySelector('[data-act="cd-exportmenu"], [data-act="vw-exportmenu"]'); if (!b) return 'nobtn'; b.click(); return document.body.innerText; }); ok(/Showcase/.test(m || ''), 'Advanced: the Export menu has Showcase…', (m || '').slice(0, 80)); await ev(() => { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); document.body.click(); }); }
      await suite(mode + ' editor: CD', 'cd');
    }
    /* vinyl, in the Creator's vinyl tab */
    await ev(async () => { const t = ms => new Promise(r => setTimeout(r, ms)); S.prefs.uiMode = 'advanced'; const c = cdCol(); S.prefs.uiMode = 'advanced'; S.prefs.uiModeBy = {}; if (UI.vw) { try { act('vw-close', { dataset: {} }); } catch (e) { } await t(500); } act('nav', { dataset: { view: 'library' } }); await t(500); act('nav', { dataset: { view: 'cd' } }); await t(800); S.cd.home = false; cdOpenTab(c.id, true); await t(1500); if (S.cd.view !== '3d') cdAct('cd-view', { dataset: { k: '3d' } }); await t(1500); for (let i = 0; i < 80 && !(C3 && C3.vinyl && !C3.building); i++) await t(100); await t(1500); C3.tx = C3.rx = 0; C3.ty = C3.ry = 0; C3.tz = C3.z = 44; });
    ok(await ev(() => C3 && C3.vinyl && cdActive()), 'the vinyl tab is open in the Creator'); await suite('Advanced editor: vinyl', 'vinyl');
  } catch (e) { fails++; console.log('  FAIL threw', e && e.stack || e); }
  ok(!errs.length, 'no page errors', errs); console.log(passes + ' passed, ' + fails + ' failed'); await app.close().catch(() => { }); process.exit(fails ? 1 : 0);
})();
