// bh-cdlink, end to end in the real Electron app: a CD or vinyl design made in the Creator can be linked to another project (the same design, so an
// edit shows in both, and the link comes back after a restart), duplicated to another project (an independent copy), and made the project's main CD
// or main vinyl in one click, each independent of the other, with a small Main tag on the current main one. The same menu is in the Creator's design
// list, the CD Player (its Designs button and a disc's right-click menu) and the Content Drawer (Artwork › CDs and Vinyl).
// Run (Linux):  xvfb-run -a node desktop/test/cd-link.e2e.js
// Env: ELECTRON (electron binary), PLAYWRIGHT (module path), COMPASS_CFG (an app data folder, used as XDG_CONFIG_HOME, so it must contain
// "Tamed Player"; default: a fresh one from make-fixture), SHOTS (folder for screenshots, optional). Build first: cd desktop && node make-page.js
const path = require('path'), fs = require('fs');
const { _electron } = require(process.env.PLAYWRIGHT || 'playwright');
const D = path.join(__dirname, '..'), SHOTS = process.env.SHOTS || '', sleep = ms => new Promise(r => setTimeout(r, ms));
const EXE = process.env.ELECTRON || path.join(D, 'node_modules/electron/dist/electron');
let fails = 0, passes = 0; const ok = (cond, what, info) => { if (cond) { passes++; console.log('  ok  ' + what); } else { fails++; console.log('  FAIL ' + what + (info !== undefined ? '  ' + JSON.stringify(info).slice(0, 700) : '')); } };

(async () => {
  if (!process.env.COMPASS_CFG) process.env.COMPASS_CFG = await require('./make-fixture').fresh();
  const launch = () => _electron.launch({ executablePath: EXE, args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', D], cwd: D, env: { ...process.env, XDG_CONFIG_HOME: process.env.COMPASS_CFG } });
  let app = await launch(), w = await app.firstWindow(); const errs = []; w.on('pageerror', e => errs.push(String(e.stack || e.message).slice(0, 400)));
  await w.setViewportSize({ width: 1500, height: 950 }).catch(() => { }); await sleep(6000);
  const ev = (f, a) => w.evaluate(f, a);
  const shot = async n => { if (!SHOTS) return; fs.mkdirSync(SHOTS, { recursive: true }); for (const t of ['dark', 'light']) { await ev(t => { S.prefs.theme = t; applyPrefs(); }, t); await sleep(450); await w.screenshot({ path: path.join(SHOTS, n + '-' + t + '.png') }); } };
  const rclick = async loc => { for (let n = 0; n < 5; n++) { await sleep(700); await loc.scrollIntoViewIfNeeded(); await sleep(200); await loc.click({ button: 'right' }); await sleep(350); if (await ev(() => !!document.querySelector('#ctx'))) return; } }; /* a panel that is still repainting can swallow the first click */
  const menuItems = () => ev(() => [...document.querySelectorAll('#ctx .ctx-i')].map(e => { const c = e.cloneNode(true); c.querySelectorAll('kbd, svg').forEach(k => k.remove()); return c.textContent.trim().replace(/\s+/g, ' '); }));
  const pick = async (a, b) => { await w.locator('#ctx .ctx-i', { hasText: a }).first().hover(); await sleep(350); await w.locator(b ? '#ctxsub .ctx-i' : '#ctx .ctx-i', { hasText: b || a }).first().click(); await sleep(500); };
  try {
    await ev(() => { try { obClose('skip'); } catch (e) { } S.prefs.theme = 'dark'; S.prefs.uiMode = 'advanced'; S.prefs.uiModeBy = {}; save(); });
    /* the project, its design and vinyl (from the fixture), a second design with its own vinyl, and two empty targets */
    const P = await ev(() => {
      const c = cdList().find(x => x.name === 'Fixture Album') || cdList()[0], { D, alts } = designSet(c); D.$.name = 'Design 1'; D.$.id = 'dA'; vinylOf(c, D);
      const B = autoDesign(c); B.$ = { id: 'dB', name: 'Design B', n: 2, cover: null }; alts.length = 0; alts.push(B); vinylOf(c, B); B.vinyl.vBack.layers.push({ id: 'markB', type: 'text', text: 'B vinyl', x: 10, y: 10, size: 6, color: '#fff' }); D.vinyl.vBack.layers.push({ id: 'markA', type: 'text', text: 'A vinyl', x: 10, y: 10, size: 6, color: '#fff' });
      const T1 = newProject('Target One'), T2 = newProject('Target Two'); S.cols.push(T1, T2); save(); return { c: c.id, t1: T1.id, t2: T2.id };
    });
    const st = () => ev(([c]) => { const D = S.cd.designs[c], al = S.cd.alts[c] || []; return { main: D.$.id, alts: al.map(x => x.$.id), vin: (D.vinyl.vBack.layers.find(l => /^mark/.test(l.id)) || {}).id, cdTags: dsgAll(col(c)).map(d => d.$.id + ':' + dsgTags(col(c), d).join('+')), vnd: drwDesigns(col(c), true).map(x => x.id + ':' + x.name + ':' + (x.d === D ? 'main' : '')) }; }, [P.c]);
    const s0 = await st(); ok(s0.main === 'dA' && s0.vin === 'markA', 'start: Design 1 is the main CD with its own vinyl', s0);

    console.log('The Creator design list');
    await ev(c => { act('nav', { dataset: { view: 'cd' } }); S.cd.home = false; cdOpenTab(c, false); }, P.c); await sleep(2500);
    ok(await ev(() => document.querySelectorAll('.dsg-list .dsg').length === 2), 'the Creator lists both designs', await ev(() => document.querySelector('.dsg-list') && document.querySelector('.dsg-list').outerHTML.slice(0, 300)));
    const tag = n => ev(n => [...document.querySelectorAll('.dsg-list .dsg')].find(x => x.dataset.k === n).querySelectorAll('.dsg-tag') && [...[...document.querySelectorAll('.dsg-list .dsg')].find(x => x.dataset.k === n).querySelectorAll('.dsg-tag')].map(e => e.textContent).join('+'), n);
    ok(await tag('dA') === 'Main CD+Main vinyl' && await tag('dB') === '', 'the main design carries the small Main CD and Main vinyl tags', [await tag('dA'), await tag('dB')]);
    await shot('cdlink-creator-list');
    await rclick(w.locator('.dsg-list .dsg[data-k="dB"]')); const m1 = await menuItems();
    ok(['Make main CD', 'Make main vinyl', 'Link to project', 'Duplicate to project'].every(x => m1.includes(x)) && !m1.includes('Unlink (keep a copy here)'), 'right-click on a design: Make main CD, Make main vinyl, Link to project, Duplicate to project', m1);
    await shot('cdlink-creator-menu');
    await pick('Make main vinyl');
    let s = await st(); ok(s.main === 'dA' && s.vin === 'markB', 'Make main vinyl: the main CD stays Design 1, the vinyl is Design B\'s', s);
    ok(await tag('dA') === 'Main CD' && await tag('dB') === 'Main vinyl', 'the tags follow: Main CD on Design 1, Main vinyl on Design B', [await tag('dA'), await tag('dB')]);
    ok(s.vnd[0] === 'dB:Design B:main' && /^dA:.+ #1:$/.test(s.vnd[1]), 'the drawer lists the vinyls with their own names, Design B\'s the main one', s.vnd);
    await rclick(w.locator('.dsg-list .dsg[data-k="dB"]')); const m2 = await menuItems(); ok(!m2.includes('Make main vinyl') && m2.includes('Make main CD'), 'a main vinyl no longer offers Make main vinyl', m2); await w.keyboard.press('Escape');
    await rclick(w.locator('.dsg-list .dsg[data-k="dB"]')); await pick('Make main CD');
    s = await st(); ok(s.main === 'dB' && s.vin === 'markB' && s.alts.join() === 'dA', 'Make main CD: Design B is the main CD and the vinyl stays Design B\'s', s);
    ok(await tag('dB') === 'Main CD+Main vinyl' && await tag('dA') === '', 'both tags now sit on Design B', [await tag('dA'), await tag('dB')]);
    await rclick(w.locator('.dsg-list .dsg[data-k="dA"]')); await pick('Make main vinyl'); await rclick(w.locator('.dsg-list .dsg[data-k="dA"]')); await pick('Make main CD');
    s = await st(); ok(s.main === 'dA' && s.vin === 'markA', 'both back on Design 1', s);
    ok(await ev(c => dsgAll(col(c)).every(d => d.vinyl && (d.vinyl.vBack.layers.find(l => /^mark/.test(l.id)) || {}).id === 'mark' + d.$.id.slice(1)), P.c), 'no vinyl was lost or doubled by the swaps');

    console.log('Link to project: the same design in both');
    await rclick(w.locator('.dsg-list .dsg[data-k="dB"]')); await pick('Link to project', 'Target One');
    ok(await ev(([c, t]) => { const a = S.cd.alts[c].find(x => x.$.id === 'dB'), b = S.cd.designs[t]; return a === b && !!S.cd.ln[t].dB; }, [P.c, P.t1]), 'Design B is now also the design of Target One (the very same design)');
    ok(await ev(([c]) => /Linked/.test(dsgTags(col(c), S.cd.alts[c].find(x => x.$.id === 'dB')).join()), [P.c]) && /Linked/.test(await tag('dB')), 'it shows a Linked tag', await tag('dB'));
    await ev(([c]) => { S.cd.alts[c].find(x => x.$.id === 'dB').front.layers.push({ id: 'edit1', type: 'text', text: 'edited', x: 5, y: 5, size: 5, color: '#fff' }); save(); }, [P.c]);
    ok(await ev(([t]) => S.cd.designs[t].front.layers.some(l => l.id === 'edit1'), [P.t1]), 'an edit made in one project shows in the other');
    await rclick(w.locator('.dsg-list .dsg[data-k="dB"]')); ok((await menuItems()).includes('Unlink (keep a copy here)'), 'a linked design offers Unlink'); await w.keyboard.press('Escape');
    await rclick(w.locator('.dsg-list .dsg[data-k="dB"]')); await pick('Link to project', 'Target One'); await sleep(300);
    ok(await ev(([t]) => S.cd.designs[t] && !S.cd.alts[t], [P.t1]), 'linking the same design twice does nothing');

    console.log('Duplicate to project: an independent copy');
    await rclick(w.locator('.dsg-list .dsg[data-k="dA"]')); await pick('Duplicate to project', 'Target Two');
    ok(await ev(([c, t]) => { const a = S.cd.designs[c], b = S.cd.designs[t]; return !!b && a !== b && b.$.id !== a.$.id && b.$.name === a.$.name && !S.cd.ln[t] && !!b.vinyl && b.vinyl !== a.vinyl; }, [P.c, P.t2]), 'Target Two has a separate copy with its own id, front and vinyl');
    await ev(([c]) => { S.cd.designs[c].front.layers.push({ id: 'edit2', type: 'text', text: 'only here', x: 5, y: 6, size: 5, color: '#fff' }); save(); }, [P.c]);
    ok(await ev(([t]) => !S.cd.designs[t].front.layers.some(l => l.id === 'edit2'), [P.t2]), 'an edit to the original does not reach the copy');

    console.log('The link survives a restart');
    await ev(() => save()); await sleep(800); await app.close(); app = await launch(); w = await app.firstWindow(); w.on('pageerror', e => errs.push(String(e.stack || e.message).slice(0, 400))); await w.setViewportSize({ width: 1500, height: 950 }).catch(() => { }); await sleep(6000);
    await ev(() => { try { obClose('skip'); } catch (e) { } });
    ok(await ev(([c, t, t2]) => { const a = S.cd.alts[c].find(x => x.$.id === 'dB'); return a === S.cd.designs[t] && S.cd.designs[t].front.layers.some(l => l.id === 'edit1') && S.cd.designs[t2] !== S.cd.designs[c]; }, [P.c, P.t1, P.t2]), 'after a restart Target One and the project still share Design B, and the copy is still separate');
    await ev(([c, t]) => { S.cd.designs[t].front.layers.push({ id: 'edit3', type: 'text', text: 'after restart', x: 5, y: 7, size: 5, color: '#fff' }); }, [P.c, P.t1]);
    ok(await ev(([c]) => S.cd.alts[c].find(x => x.$.id === 'dB').front.layers.some(l => l.id === 'edit3'), [P.c]), 'and an edit still shows in both');
    await ev(([t]) => { dsgUnlink(col(t), 'dB'); }, [P.t1]);
    ok(await ev(([c, t]) => S.cd.designs[t] !== S.cd.alts[c].find(x => x.$.id === 'dB') && !(S.cd.ln && S.cd.ln[t]), [P.c, P.t1]), 'Unlink makes it a copy again');

    console.log('The CD Player');
    await ev(() => { S.prefs.uiMode = 'simple'; S.prefs.uiModeBy = {}; if (UI.vw) closeViewer(); act('nav', { dataset: { view: 'cdplayer' } }); }, 0); await sleep(2500); /* the simple player (the advanced one opens the full viewer) */
    await ev(c => { UI.cpId = c; UI.cpGrid = false; renderMain(); }, P.c); await sleep(2000);
    ok(await ev(() => !document.querySelector('[data-act="cp-dsgmenu"]') && !!document.querySelector('.cp-crbig[data-act="cd-fromplayer"]')), 'the CD Player has no Designs button, and a big Creator button in its bottom-right corner (owner)');
    { const r = await ev(() => { const b = document.querySelector('.cp-crbig').getBoundingClientRect(), m = document.querySelector('#main').getBoundingClientRect(); return { dr: m.right - b.right, db: m.bottom - b.bottom, h: b.height }; }); ok(r.h >= 44 && r.dr < 40 && r.db < 120, 'the Creator button is big and sits in the bottom-right corner', r); }
    await shot('cdlink-player-creator');
    await ev(() => { UI.cpGrid = true; renderMain(); }, 0); await sleep(1500);
    await rclick(w.locator('.cdcard').first()); const gm = await menuItems(); ok(gm.includes('Link to project') && gm.includes('Duplicate to project') && gm.includes('Play CD'), 'a disc in All discs has the same items in its right-click menu', gm); await w.keyboard.press('Escape'); await ev(() => closeCtx());
    await ev(() => { UI.cpGrid = false; }, 0);

    console.log('The Content Drawer');
    await ev(c => { S.prefs.uiMode = 'advanced'; S.prefs.uiModeBy = {}; if (UI.vw) closeViewer(); S.view = 'library'; S.libTab = 'albums'; refresh(); }, P.c); await sleep(600);
    await ev(() => { S.prefs.skin = 'crystal'; S.prefs.dwPlace = 'side'; S.cd.drwTree = true; S.prefs.island = false; delete S.prefs.dwIsl; S.prefs.drwStyle = 'artist'; applyPrefs(); save(); }); await sleep(500);
    await w.keyboard.press('Control+Space'); await sleep(1200);
    const go = async l => { await ev(l => drwGo(l), l); await sleep(300); };
    const dclick = async sel => { await sleep(500); await ev(sel => { const e = document.querySelector(sel); const r = e.getBoundingClientRect(); e.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: Math.max(20, r.left + 10), clientY: Math.max(20, Math.min(innerHeight - 20, r.top + 10)) })); }, sel); await sleep(350); }; /* the small drawer window of this test window scrolls: send the right-click straight to the tile */
    await go(P.c + '/~m.mt.cd'); const dnames = await ev(() => [...document.querySelectorAll('#cdrgrid .cdr-a .cdr-n')].map(e => e.textContent));
    ok(dnames.includes('Design 1') && dnames.includes('Design B'), 'Artwork › CDs lists the designs', dnames);
    ok(await ev(c => { const t = document.querySelector(`#cdrgrid [data-k="${c}/~m.mt.cd.dA"] .cdr-main`), u = document.querySelector(`#cdrgrid [data-k="${c}/~m.mt.cd.dB"] .cdr-main`); return !!t && t.textContent === 'Main' && !u; }, P.c), 'the main CD\'s folder has a small Main tag, the other does not');
    await go(P.c + '/~m.mt.cd.dA'); ok(await ev(() => !!document.querySelector('#cdrgrid [data-k="cdd:dA"] .cdr-main')), 'and the design inside it has one too'); await go(P.c + '/~m.mt.cd.dB'); ok(await ev(() => !document.querySelector('#cdrgrid [data-k="cdd:dB"] .cdr-main')), 'but not the other design');
    await shot('cdlink-drawer-cds');
    await dclick('#cdrgrid [data-k="cdd:dB"]'); const dm = await menuItems();
    ok(dm.includes('Open in Creator') && dm.includes('Make main CD') && !dm.includes('Make main vinyl') && dm.includes('Link to project') && dm.includes('Duplicate to project'), 'a CD design\'s menu: Make main CD, Link to project, Duplicate to project', dm);
    await shot('cdlink-drawer-menu');
    await pick('Make main CD');
    ok(await ev(c => S.cd.designs[c].$.id === 'dB', P.c), 'Make main CD from the drawer works');
    await go(P.c + '/~m.mt.vy'); ok(await ev(c => !!document.querySelector(`#cdrgrid [data-k="${c}/~m.mt.vy.dA"] .cdr-main`) && !document.querySelector(`#cdrgrid [data-k="${c}/~m.mt.vy.dB"] .cdr-main`), P.c), 'in Vinyl the Main tag stayed on Design 1\'s vinyl although the main CD changed');
    await go(P.c + '/~m.mt.vy.dA'); await dclick('#cdrgrid [data-k="vnd:dA"]'); const vm0 = await menuItems(); ok(!vm0.includes('Make main vinyl') && !vm0.includes('Make main CD'), 'the main vinyl does not offer Make main vinyl', vm0); await w.keyboard.press('Escape');
    await go(P.c + '/~m.mt.vy.dB'); await dclick('#cdrgrid [data-k="vnd:dB"]'); const vm = await menuItems();
    ok(vm.includes('Make main vinyl') && !vm.includes('Make main CD'), 'another vinyl\'s menu offers Make main vinyl only', vm);
    await pick('Make main vinyl');
    ok(await ev(c => (S.cd.designs[c].vinyl.vBack.layers.find(l => /^mark/.test(l.id)) || {}).id === 'markB' && S.cd.designs[c].$.id === 'dB', P.c), 'Make main vinyl from the drawer changes the vinyl only');
    await go(P.c + '/~m.mt.vy'); ok(await ev(c => !!document.querySelector(`#cdrgrid [data-k="${c}/~m.mt.vy.dB"] .cdr-main`) && !document.querySelector(`#cdrgrid [data-k="${c}/~m.mt.vy.dA"] .cdr-main`), P.c), 'the Main tag follows the vinyl');

    console.log('Read only albums offer none of it');
    ok(await ev(() => { const c = newProject('Store copy'); Object.assign(c, { mine: true, srvTok: 'x', fromProject: true }); return dsgItems(c, 'dA').length === 0 && dsgPlayerItems(c).length === 0; }), 'a verified Store album has no design menu items');
    ok(errs.length === 0, 'no page errors', errs);
  } catch (e) { fails++; console.log('  FAIL test crashed', String(e.stack || e).slice(0, 900)); }
  console.log(`${passes} passed, ${fails} failed`); await app.close(); process.exit(fails ? 1 : 0);
})();
