// Music Store page with a Music | Marketplace switch (store-merge): one sidebar item, the switch flips sides and is remembered, old marketplace
// links land on the Marketplace side, Ctrl+scroll still cycles pages, nothing overlaps the switch at 1100 and 1500 px.
// Run (Linux):  xvfb-run -a node desktop/test/store-merge.e2e.js   Env: SHOTS (folder for screenshots). Build first: cd desktop && node make-page.js
const path = require('path');
const { _electron } = require(process.env.PLAYWRIGHT || 'playwright');
const D = path.join(__dirname, '..'), sleep = ms => new Promise(r => setTimeout(r, ms));
const EXE = process.env.ELECTRON || path.join(D, 'node_modules/electron/dist/electron');
let fails = 0, passes = 0; const ok = (cond, what, info) => { if (cond) { passes++; console.log('  ok  ' + what); } else { fails++; console.log('  FAIL ' + what + (info !== undefined ? '  ' + JSON.stringify(info).slice(0, 600) : '')); } };
(async () => {
  const app = await _electron.launch({ executablePath: EXE, args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', D], cwd: D, env: { ...process.env, ...(process.env.COMPASS_CFG ? { XDG_CONFIG_HOME: process.env.COMPASS_CFG } : {}) } });
  const w = await app.firstWindow(), errs = []; w.on('pageerror', e => errs.push(String(e.stack || e.message).slice(0, 400)));
  const ev = (f, a) => w.evaluate(f, a), shots = process.env.SHOTS;
  await w.setViewportSize({ width: 1500, height: 900 }).catch(() => { }); await sleep(6000);
  const go = async v => { await ev(v => act('nav', { dataset: { view: v } }), v); await sleep(600); };
  const side = () => ev(() => S.storeSide), view = () => ev(() => S.view);
  try {
    console.log('Sidebar');
    await ev(() => { Reflect.deleteProperty(S, 'navOrder'); Reflect.deleteProperty(S, 'navVis'); S.prefs.wheelNav = true; save(); refresh(); }); await sleep(500);
    const labels = await ev(() => [...$$('#side .snav .navbtn')].map(b => b.textContent.trim()));
    ok(labels.includes('Music Store') && !labels.some(l => /Marketplace/.test(l)), 'the sidebar has Music Store and no Marketplace', labels);
    console.log('Switch');
    await ev(() => { S.prefs.skin = 'crystal'; S.prefs.myTheme = null; S.prefs.theme = 'dark'; save(); applyPrefs(); }); /* Crystal, dark */
    await go('store'); await ev(() => { S.storeSide = 'music'; refresh(); }); await sleep(500);
    ok(await ev(() => !!$('#main .store-sw .seg') && $$('#main .store-sw button').map(b => b.textContent).join('|') === 'Music|Marketplace'), 'the top centre switch reads Music | Marketplace');
    ok(await ev(() => { const r = $('#main .store-sw .seg').getBoundingClientRect(), m = $('#main').getBoundingClientRect(); return Math.abs((r.left + r.right) / 2 - (m.left + m.right) / 2) < 30; }), 'it is centred');
    ok(await ev(() => !$('#main [data-act="nav"][data-view="library"]')), 'no back-to-Library button on the page');
    if (shots) await w.screenshot({ path: path.join(shots, 'music-dark.png') });
    await w.locator('#main .store-sw button', { hasText: 'Marketplace' }).click(); await sleep(1000);
    ok(await side() === 'market' && await ev(() => !!$('#main .mk-soon') && !!$('#main .store-sw')), 'Marketplace shows the marketplace page, switch still on top');
    if (shots) await w.screenshot({ path: path.join(shots, 'marketplace-dark.png') });
    await sleep(600); await w.reload(); await sleep(6000);
    ok(await side() === 'market' && await view() === 'store' && await ev(() => !!$('#main .mk-soon')), 'the side is remembered after a reload', { s: await side(), v: await view() });
    await w.locator('#main .store-sw button', { hasText: 'Music' }).click(); await sleep(500);
    ok(await side() === 'music' && await ev(() => !$('#main .mk-soon')), 'switching back shows the Music Store');
    console.log('Old links');
    await ev(() => { S.storeSide = 'music'; }); await go('market');
    ok(await view() === 'store' && await side() === 'market' && await ev(() => !!$('#main .mk-soon')), 'an old marketplace link lands on the Marketplace side', { v: await view(), s: await side() });
    console.log('Saved menu');
    await ev(() => { S.navOrder = ['library', 'market', 'settings']; S.navVis = { store: false, market: true }; S.view = 'library'; save(); });
    await sleep(600); await w.reload(); await sleep(6000);
    const mig = await ev(() => ({ o: S.navOrder, vis: S.navVis, l: [...$$('#side .snav .navbtn')].map(b => b.dataset.view) }));
    ok(mig.l.filter(v => v === 'store').length === 1 && !mig.l.includes('market') && mig.vis && mig.vis.store === true && !('market' in mig.vis) && !(mig.o || []).includes('market'), 'a saved menu with Marketplace but a hidden Store keeps one Music Store', mig);
    await ev(() => { Reflect.deleteProperty(S, 'navOrder'); Reflect.deleteProperty(S, 'navVis'); save(); refresh(); }); await sleep(500);
    console.log('Ctrl + scroll');
    const order = await ev(() => [...$$('#side .snav .navbtn')].map(b => b.dataset.view)), i = order.indexOf('store');
    await go(order[i - 1]); await w.mouse.move(800, 450); await w.keyboard.down('Control'); await w.mouse.wheel(0, 100); await sleep(60); await w.keyboard.up('Control'); await sleep(500);
    ok(await view() === 'store', 'Ctrl+wheel down reaches Music Store', await view());
    await w.keyboard.down('Control'); await w.mouse.wheel(0, 100); await sleep(60); await w.keyboard.up('Control'); await sleep(500);
    ok(await view() === order[i + 1], 'and goes on to the next page after it (no Marketplace stop)', await view());
    console.log('Artist badges');
    await ev(() => { S.prefs.skin = 'crystal'; S.prefs.theme = 'dark'; S.storeSide = 'music'; UI.soc.people.vera = { handle: 'vera', verified: true }; UI.soc.people.nobody = { handle: 'nobody' };
      const mk = (id, artist, u) => ({ id, title: 'T ' + id, artist, artist_user: u, free: 1, price: 0, songs: ['a.mp3'], cover: null, created: 1 });
      UI.srv = [mk('r1', 'Vera', 'vera'), mk('r2', 'No Body', 'nobody'), mk('r3', 'sxteen ways', null)]; UI.srvAt = Date.now(); UI.srvFront = {}; UI.srvOpen = null; UI.srvArtist = null; act('nav', { dataset: { view: 'store' } }); refresh(); }); await sleep(900);
    const bd = await ev(() => $$('#main .scard').map(c => ({ t: c.querySelector('b').textContent, v: !!c.querySelector('.pb-verified'), f: !!c.querySelector('.pb-founder') })));
    ok(bd.length === 3 && bd.every(x => !x.v && !x.f), "album cards show no artist badge (owner: the verified seal already says it); the artist page still does", bd);
    ok(await ev(() => !!$('#main .shero .pb')), 'the New Releases hero shows the artist badge too');
    await ev(() => { UI.srvOpen = 'r1'; refresh(); }); await sleep(900);
    ok(await ev(() => !!$('#main .srv-by + .pb-verified')), 'the album screen shows the badge next to the artist');
    await ev(() => { UI.srvOpen = null; UI.srvArtist = 'Vera'; refresh(); }); await sleep(700);
    ok(await ev(() => !!$('#main .srv-ah h1 .pb-verified')), 'the artist screen shows the badge next to the name');
    await ev(() => { UI.srvArtist = null; refresh(); });
    console.log('Switch contrast');
    /* the active label against its pill, the other label against the switch's track: both sides, Classic / Crystal / the Red, Green and Unnamed themes, light and dark */
    const probe = () => ev(() => {
      const num = s => (s.match(/rgba?\([^)]*\)/g) || []).map(c => c.match(/[\d.]+/g).map(Number)).map(a => ({ r: a[0], g: a[1], b: a[2], a: a.length > 3 ? a[3] : 1 }));
      const over = (f, b) => ({ r: f.r * f.a + b.r * (1 - f.a), g: f.g * f.a + b.g * (1 - f.a), b: f.b * f.a + b.b * (1 - f.a), a: 1 });
      const avg = L => L.length ? { r: L.reduce((s, x) => s + x.r, 0) / L.length, g: L.reduce((s, x) => s + x.g, 0) / L.length, b: L.reduce((s, x) => s + x.b, 0) / L.length, a: L.reduce((s, x) => s + x.a, 0) / L.length } : { r: 0, g: 0, b: 0, a: 0 };
      const lum = c => { const f = v => { v /= 255; return v <= .03928 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4); }; return .2126 * f(c.r) + .7152 * f(c.g) + .0722 * f(c.b); };
      const cr = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); };
      /* what is behind the switch: first opaque background up the tree (the page wash is approximated by the page's own colour) */
      let page = { r: 128, g: 128, b: 128, a: 1 }; for (let e = $('#main .store-sw'); e; e = e.parentElement) { const c = num(getComputedStyle(e).backgroundColor)[0]; if (c && c.a > .9) { page = c; break; } }
      const seg = $('#main .store-sw .seg'), th = seg.querySelector('.thumb'), on = seg.querySelector('button.on'), off = seg.querySelector('button:not(.on)');
      const segBg = over(avg(num(getComputedStyle(seg).backgroundImage).concat(num(getComputedStyle(seg).backgroundColor))), page);
      const thv = getComputedStyle(th), thBg = thv.display !== 'none' && (num(thv.backgroundImage).length || num(thv.backgroundColor)[0].a > 0) ? over(avg(num(thv.backgroundImage).concat(num(thv.backgroundColor)[0].a > 0 ? num(thv.backgroundColor) : [])), segBg) : null;
      const onBg = thBg || over(avg(num(getComputedStyle(on).backgroundImage).concat(num(getComputedStyle(on).backgroundColor))), segBg);
      const ink = b => { const c = num(getComputedStyle(b).color)[0]; return { r: c.r, g: c.g, b: c.b, a: c.a }; };
      return { on: cr(over(ink(on), onBg), onBg), off: cr(over(ink(off), segBg), segBg), onC: getComputedStyle(on).color, offC: getComputedStyle(off).color };
    });
    for (const [sk, tn] of [['classic', 'dark'], ['classic', 'light'], ['crystal', 'dark'], ['crystal', 'light'], ['glassred', 'dark'], ['glassred', 'light'], ['nightshift', 'dark'], ['nightshift', 'light'], ['unnamed', 'dark'], ['unnamed', 'light']]) for (const sd of ['music', 'market']) {
      await ev(([sk, tn, sd]) => { S.prefs.skin = sk; S.prefs.myTheme = null; S.prefs.theme = tn; S.storeSide = sd; save(); applyPrefs(); act('nav', { dataset: { view: 'store' } }); refresh(); }, [sk, tn, sd]); await sleep(1200);
      const c = await probe(); ok(c.on >= 3.5 && c.off >= 3.5, `switch labels are readable: ${sk} ${tn}, ${sd} side (active ${c.on.toFixed(1)}:1, other ${c.off.toFixed(1)}:1)`, c);
      if (shots && sk === 'classic' && tn === 'dark') await w.screenshot({ path: path.join(shots, 'switch-' + sd + '-dark.png'), clip: { x: 600, y: 0, width: 600, height: 100 } });
    }
    await ev(() => { S.prefs.skin = 'crystal'; S.prefs.theme = 'dark'; S.storeSide = 'music'; save(); applyPrefs(); refresh(); }); await sleep(600);
    console.log('Overlap');
    for (const W of [1100, 1500]) for (const sd of ['music', 'market']) {
      await w.setViewportSize({ width: W, height: 900 }).catch(() => { }); await ev(sd => { S.storeSide = sd; act('nav', { dataset: { view: 'store' } }); refresh(); }, sd); await sleep(900);
      const r = await ev(() => { const sw = $('#main .store-sw .seg').getBoundingClientRect(); const bad = [...$('#main').querySelectorAll('h1,h2,h3,p,button,.shero,.sgrid,.head,.mk-soon,.empty')].filter(e => !e.closest('.store-sw')).filter(e => { const b = e.getBoundingClientRect(); return b.width && b.height && b.left < sw.right && b.right > sw.left && b.top < sw.bottom - 1 && b.bottom > sw.top + 1; }).map(e => e.className || e.tagName); return { bad, over: document.documentElement.scrollWidth > innerWidth }; });
      ok(!r.bad.length && !r.over, `nothing overlaps the switch, ${sd} side at ${W}`, r);
    }
    ok(!errs.length, 'no page errors', errs);
  } catch (e) { fails++; console.log('  FAIL threw', e && e.message); }
  console.log(`\n${passes} passed, ${fails} failed`); await app.close(); process.exit(fails ? 1 : 0);
})();
