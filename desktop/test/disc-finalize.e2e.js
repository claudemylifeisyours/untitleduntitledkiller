// Finalized discs (L52), end to end in the real Electron app: Finalize a CD and a vinyl in the CD Creator (with a confirm step), the Creator then opens
// it view only, Un-finalize only for a disc you own that is not published, Share as .zip (the editable-design zip with a "final" mark) and adding that
// zip to another library as a locked disc, the greyed-out link item, and publishing an album finalizes its discs.
// Run (Linux): xvfb-run -a node desktop/test/disc-finalize.e2e.js    (build first: cd desktop && node make-page.js)
// Env: ELECTRON, PLAYWRIGHT, COMPASS_CFG (a fixture profile; made when missing), SHOTS (a folder: screenshots, dark and light).
const path = require('path'), fs = require('fs');
const { _electron } = require(process.env.PLAYWRIGHT || 'playwright');
const D = path.join(__dirname, '..'), SHOTS = process.env.SHOTS || '', sleep = ms => new Promise(r => setTimeout(r, ms));
const EXE = process.env.ELECTRON || path.join(D, 'node_modules/electron/dist/electron');
let fails = 0, passes = 0; const ok = (cond, what, info) => { if (cond) { passes++; console.log('  ok  ' + what); } else { fails++; console.log('  FAIL ' + what + (info !== undefined ? '  ' + JSON.stringify(info).slice(0, 500) : '')); } };
(async () => {
  if (!process.env.COMPASS_CFG) process.env.COMPASS_CFG = await require('./make-fixture').fresh();
  const app = await _electron.launch({ executablePath: EXE, args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', D], cwd: D, env: { ...process.env, XDG_CONFIG_HOME: process.env.COMPASS_CFG } });
  const w = await app.firstWindow(), errs = []; w.on('pageerror', e => errs.push(String(e.stack || e.message).slice(0, 400)));
  await w.setViewportSize({ width: 1500, height: 900 }).catch(() => { }); await sleep(6000);
  const ev = (f, a) => w.evaluate(f, a);
  const both = async name => { if (!SHOTS) return; await sleep(1500); fs.mkdirSync(SHOTS, { recursive: true }); for (const t of ['dark', 'light']) { await ev(t => { S.prefs.theme = t; applyPrefs(); }, t); await sleep(500); await w.screenshot({ path: path.join(SHOTS, name + '-' + t + '.png') }); } await ev(() => { S.prefs.theme = 'dark'; applyPrefs(); }); await sleep(300); };
  const confirm = async () => { await sleep(300); await w.locator('#modal [data-act="confirm-ok"]').click(); await sleep(500); };
  try {
    await ev(() => { try { obClose('skip'); } catch (e) { } S.prefs.theme = 'dark'; applyPrefs(); window.__t = []; const t0 = window.toast; window.toast = m => { window.__t.push(String(m)); return t0(m); };
      window.__saved = []; window.claude.use = async () => ({ save: async ({ filename, data }) => { window.__saved.push({ filename, blob: data }); return { status: 'saved' }; } }); UI.canDl = true; });
    const pid = await ev(() => { const c = S.cols.find(x => x.name === 'Fixture Album'); return c && c.id; }); ok(!!pid, 'the fixture project is there');
    await ev(id => { S.cd.lock = false; S.cd.tool = 'move'; S.prefs.uiMode = 'advanced'; S.prefs.uiModeBy = {}; S.view = 'cd'; S.cd.home = false; cdOpenTab(id, false); }, pid); await sleep(2500);

    console.log('Finalize a CD');
    const st = () => ev(id => { const c = col(id); return { fin: !!cdFinRec(c, false), finV: !!cdFinRec(c, true), lock: !!S.cd.lock, cur: cdFinCur(c), t: window.__t.slice(-1)[0] }; }, pid);
    ok(!(await st()).fin, 'a new disc is not final');
    let m = await ev(id => { const it = cdFinMenu(col(id)); return { label: it.label, sub: it.sub.filter(x => !x.sep).map(x => ({ l: x.label, d: !!x.disabled, tip: x.tip, act: x.act })) }; }, pid);
    ok(m.label === 'Finalize' && m.sub.length === 3, 'one Finalize submenu holds the rows (finalize, share .zip, share by link)', m);
    ok(m.sub[1].d && /Finalize the CD first/.test(m.sub[1].tip), 'Share as .zip is greyed out until the disc is final, with a reason', m.sub[1]);
    ok(m.sub[2].d && /server/i.test(m.sub[2].tip) && m.sub[2].act === 'cd-finlink', 'Share by link is greyed out with a short reason (it needs the server)', m.sub[2]);
    // the File menu in the Creator carries the submenu
    await ev(() => psuMenuOpen('file', document.querySelector('#psumenu .psu-mi[data-k="file"]'))); await sleep(400);
    ok(await ev(() => [...document.querySelectorAll('#ctx .ctx-i')].some(b => /^Finalize/.test(b.textContent.trim()) && b.classList.contains('has-sub'))), 'File menu: a Finalize row with a submenu');
    await ev(() => { const b = [...document.querySelectorAll('#ctx .ctx-i')].find(b => /^Finalize/.test(b.textContent.trim())); b.dispatchEvent(new MouseEvent('mouseover', { bubbles: true })); }); await sleep(400);
    await both('menu-finalize'); await ev(() => closeCtx()); await sleep(200);

    await ev(() => act('cd-finalize', { dataset: {} })); await sleep(500);
    ok(await ev(() => UI.modal && UI.modal.kind === 'confirm' && /Finalize this CD/.test(UI.modal.x.title)), 'Finalize asks first (confirm step)');
    ok(!(await st()).fin, 'nothing is final before you confirm');
    await both('confirm-finalize');
    await w.locator('#modal [data-act="close-modal"], #modal [data-act="confirm-no"]').first().click().catch(() => { }); await sleep(300);
    if (await ev(() => !!UI.modal)) await ev(() => closeModal(false));
    ok(!(await st()).fin, 'cancelling leaves the disc editable');
    await ev(() => act('cd-finalize', { dataset: {} })); await confirm();
    let s = await st(); ok(s.fin && s.lock && s.cur, 'confirming finalizes the CD and locks the Creator', s);
    ok(await ev(() => /Finalized CD: locked, no editing/.test(document.querySelector('#psopts').textContent)), 'the options bar says plainly: Finalized CD: locked, no editing');
    ok(await ev(() => !!document.querySelector('#psopts [data-act="cd-unfinalize"]') && !!document.querySelector('#psopts [data-act="cd-finzip"]')), 'the bar offers Un-finalize and Share as .zip');
    await both('creator-finalized');

    console.log('Locked against editing');
    const nl = await ev(() => { const D0 = design(col(S.cd.colId)), n0 = D0.front.layers.length; act('cd-addtext', { dataset: {} }); act('cd-paste', { dataset: {} }); const a = D0.front.layers.length; act('cd-lock', { dataset: {} }); return { n0, a, lock: S.cd.lock, t: window.__t.slice(-1)[0] }; });
    ok(nl.a === nl.n0 && nl.lock, 'adding text or pasting does nothing on a final disc, and Turn editing on is refused', nl);
    ok(/finalized and locked/.test(nl.t), 'and says why', nl.t);
    // another format that is not final is not locked
    await ev(id => { cdTabSet(col(id), true); refresh(); }, pid); await sleep(1500);
    s = await ev(id => { const c = col(id); return { vin: vinOn(c), cur: cdFinCur(c), lock: S.cd.lock }; }, pid);
    ok(s.vin && !s.cur && !s.lock, 'the vinyl is its own disc: not final, so it opens editable', s);
    await ev(id => { cdTabSet(col(id), false); refresh(); }, pid); await sleep(1200);
    ok(await ev(() => !!S.cd.lock && cdFinCur(cdCol())), 'back on the CD it is locked again');

    console.log('Share as .zip, then add it to another library');
    await ev(() => act('cd-finzip', { dataset: {} })); await sleep(1500);
    const z = await ev(async () => { const f = window.__saved[0]; if (!f) return null; const zz = await JSZip.loadAsync(f.blob), m = JSON.parse(await zz.file('design.json').async('string')); return { name: f.filename, kind: m.kind, final: m.final, hasImgs: Object.keys(zz.files).length }; });
    ok(z && /finalized CD\.zip$/.test(z.name) && z.kind === 'cd-design' && z.final && z.final.fmt === 'cd', 'the .zip is saved with the design and a final mark', z);
    const before = await ev(() => ({ n: (S.cds || []).length, cols: S.cols.length }));
    const added = await ev(async () => { const f = window.__saved[0]; const file = new File([f.blob], f.filename, { type: 'application/zip' }); await importFiles([file]); await new Promise(r => setTimeout(r, 800)); const b = (S.cds || []).slice(-1)[0]; const rec = b && cdFinRec(b, false); return { n: (S.cds || []).length, cols: S.cols.length, name: b && b.name, cdOnly: b && b.cdOnly, rec, fmt: b && vinOn(b), unfin: b && cdUnfinReason(b, false), t: window.__t.slice(-1)[0] }; });
    ok(added.n === before.n + 1 && added.cols === before.cols && added.cdOnly && added.rec && added.rec.imp, 'importing the zip adds a new disc to the library (no project changed)', added);
    ok(/finalized CD\) to your library/.test(added.t), 'and tells you', added.t);
    ok(/stays final/.test(added.unfin), 'an added disc can not be un-finalized', added.unfin);
    // the Import-a-case file picker does the same
    const viaImport = await ev(async id => { const f = window.__saved[0]; const file = new File([f.blob], f.filename, { type: 'application/zip' }); const z = await cdEditableFrom([file]); const meta = z && await cdFinMeta(z); const nb = (S.cds || []).length; if (meta) await cdFinAdd(z, 'x'); return { meta: !!meta, grew: (S.cds || []).length === nb + 1, mainUntouched: !cdFinRec(col(id), true) }; }, pid);
    ok(viaImport.meta && viaImport.grew, 'the Creator Import path adds it as a disc too, never replaces a design', viaImport);
    ok(await ev(id => { const b = (S.cds || []).slice(-1)[0]; return !!b && cdFinRec(b, false) && Object.values(S.cd.designs[b.id]).some(sd => sd && sd.layers); }, pid), 'the added disc keeps its layers');
    // open the added disc in the Creator: locked
    await ev(() => { const b = (S.cds || []).slice(-1)[0]; cdOpenTab(b.id, false); }); await sleep(1500);
    ok(await ev(() => !!S.cd.lock && cdFinCur(cdCol()) && !document.querySelector('#psopts [data-act="cd-unfinalize"]')), 'an added disc opens locked with no Un-finalize button');
    ok(await ev(() => /was added from a file/.test(document.querySelector('#psopts').textContent)), 'and the bar says why');
    await both('creator-added-disc');
    ok(await ev(() => { const it = cdFinMenu(cdCol()).sub[0]; return it.disabled && /added from a file/.test(it.tip); }), 'the menu row Un-finalize is greyed out with the reason');

    console.log('Un-finalize (own, not published)');
    await ev(id => { cdOpenTab(id, false); }, pid); await sleep(1500);
    ok(await ev(() => !cdUnfinReason(cdCol(), false)), 'my own unpublished CD may be un-finalized');
    await ev(() => act('cd-unfinalize', { dataset: {} })); await sleep(500);
    s = await st(); ok(!s.fin && !s.lock, 'Un-finalize unlocks the CD for editing', s);
    // published: stays final
    await ev(id => { const c = col(id); act('cd-finalize', { dataset: {} }); }, pid); await confirm();
    ok((await st()).fin, 'finalized again');
    await ev(id => { col(id).release = { digital: 1 }; }, pid);
    ok(await ev(() => /published album/.test(cdUnfinReason(cdCol(), false))), 'once published, it can not be un-finalized');
    await ev(() => act('cd-unfinalize', { dataset: {} })); await sleep(300);
    ok((await st()).fin, 'Un-finalize does nothing for a published disc');
    await ev(id => { delete col(id).release; act('cd-unfinalize', { dataset: {} }); }, pid);

    console.log('Finalize a vinyl');
    await ev(id => { cdTabSet(col(id), true); refresh(); }, pid); await sleep(1500);
    await ev(() => act('cd-finalize', { dataset: {} })); await sleep(400);
    ok(await ev(() => UI.modal && /Finalize this vinyl/.test(UI.modal.x.title)), 'the vinyl asks to finalize as a vinyl'); await confirm();
    s = await st(); ok(s.finV && !s.fin && s.lock, 'only the vinyl is final', s);
    await both('creator-vinyl-finalized');
    await ev(() => act('cd-finzip', { dataset: {} })); await sleep(1500);
    const zv = await ev(async () => { const f = window.__saved.slice(-1)[0], zz = await JSZip.loadAsync(f.blob), m = JSON.parse(await zz.file('design.json').async('string')); return { name: f.filename, fmt: m.final.fmt }; });
    ok(/finalized vinyl\.zip$/.test(zv.name) && zv.fmt === 'vinyl', 'the vinyl exports as its own zip', zv);
    const av = await ev(async () => { const f = window.__saved.slice(-1)[0]; await importFiles([new File([f.blob], f.filename)]); await new Promise(r => setTimeout(r, 600)); const b = (S.cds || []).slice(-1)[0]; return { vin: !!cdFinRec(b, true), cdFin: !!cdFinRec(b, false), shows: !!(S.cd.vin && S.cd.vin[b.id]) }; });
    ok(av.vin && !av.cdFin && av.shows, 'adding a vinyl zip gives a finalized vinyl', av);
    await ev(id => { cdTabSet(col(id), true); act('cd-unfinalize', { dataset: {} }); }, pid); await sleep(400);

    console.log('Publishing an album finalizes its discs');
    const pub = await ev(async id => { const c = col(id); const d = designSet(c); const had = dsgAll(c).length; cdFinAll(c); const all = dsgAll(c); return { n: had, allCd: all.every(d => d.fin), allVin: all.filter(d => d.vinyl).every(d => d.vinyl.fin) }; }, pid);
    ok(pub.allCd && pub.allVin, 'cdFinAll marks every CD and vinyl of the album', pub);
    // the real publish path
    const real = await ev(async id => { const c = col(id); c.tracks.forEach(t => { const T = trk(t); if (T) T.status = 'final'; });
      await Promise.all([]); openModal('publish', c.id, { pub: true }); await new Promise(r => setTimeout(r, 400)); publishSave(); await new Promise(r => setTimeout(r, 2500));
      const n = S.cols.find(x => x.publishedFrom === c.id); return n ? { id: n.id, cd: !!cdFinRec(n, false), vin: vinHas(n) ? !!cdFinRec(n, true) : null, srcStill: !cdFinRec(c, false) || 'src-final', locked: !cdUnfinReason(n, false) } : null; }, pid).catch(e => ({ err: String(e) }));
    ok(real && real.cd && real.vin !== false && real.locked === false, 'Publish: the album\'s CD (and vinyl) are final and stay final', real);
  } catch (e) { fails++; console.log('  FAIL (error) ' + e.stack); }
  ok(errs.length === 0, 'no page errors', errs);
  console.log(`\n${passes} passed, ${fails} failed`); await app.close(); process.exit(fails ? 1 : 0);
})();
