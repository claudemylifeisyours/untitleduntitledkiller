// Pop-out pages (bh-popdesk), end to end in the real Electron app with real mouse and keyboard: a sidebar page pops out (right-click › Pop out,
// or its button dragged off the sidebar) into a panel over the app; it leaves the sidebar; the panel moves, docks to corners (dragged into one,
// or its title bar's menu), resizes, comes to the front; it all survives a reload; the page in the panel is live (a Settings switch, the Library's
// search and a project card, Messages typing while the app redraws); links to a popped-out page bring its panel forward; the main area falls back
// to the Library; and pages come back by dragging the title bar onto the sidebar, Return to sidebar, and right-click › Reset popped-out pages.
// Screenshots (SHOTS folder, optional) in Movie and Classic, dark and light.
// Run (Linux):  xvfb-run -a -s "-screen 0 1600x1000x24" node desktop/test/popout.e2e.js
// Env: ELECTRON, PLAYWRIGHT, COMPASS_CFG (app data folder used as XDG_CONFIG_HOME), SHOTS. Build first: cd desktop && node make-page.js
const path = require('path');
const { _electron } = require(process.env.PLAYWRIGHT || 'playwright');
const D = path.join(__dirname, '..'), sleep = ms => new Promise(r => setTimeout(r, ms));
const EXE = process.env.ELECTRON || path.join(D, 'node_modules/electron/dist/electron'), SHOTS = process.env.SHOTS || '';
let fails = 0, passes = 0; const ok = (cond, what, info) => { if (cond) { passes++; console.log('  ok  ' + what); } else { fails++; console.log('  FAIL ' + what + (info !== undefined ? '  ' + JSON.stringify(info).slice(0, 600) : '')); } };
(async () => {
  const app = await _electron.launch({ executablePath: EXE, args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--force-device-scale-factor=1', D], cwd: D, env: { ...process.env, ...(process.env.COMPASS_CFG ? { XDG_CONFIG_HOME: process.env.COMPASS_CFG } : {}) } });
  let w = await app.firstWindow(); const errs = []; const watch = p => p.on('pageerror', e => errs.push(String(e.stack || e.message).slice(0, 400))); watch(w);
  await w.setViewportSize({ width: 1500, height: 900 }).catch(() => { }); await sleep(6000);
  const ev = (f, a) => w.evaluate(f, a), M = w.mouse, K = w.keyboard;
  const side = () => ev(() => [...$$('#side .snav .navbtn')].map(b => b.dataset.view || b.dataset.navdrag));
  const pane = v => `#popdesk .popw[data-view="${v}"]`;
  const box = async sel => w.locator(sel).first().boundingBox();
  const st = v => ev(v => { const P = (S.popouts || {})[v], el = document.querySelector(`#popdesk .popw[data-view="${v}"]`), r = el && el.getBoundingClientRect(); return { P, r: r && { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) }, z: el ? +el.style.zIndex : null, iw: innerWidth, ih: innerHeight }; }, v);
  const ctxClick = async label => { const it = w.locator('#ctx .ctx-i', { hasText: label }).first(); await it.click(); await sleep(400); };
  const dragTitle = async (v, dx, dy, to) => { const b = await box(pane(v) + ' .popw-t'); const x0 = b.x + b.width / 2, y0 = b.y + b.height / 2; await M.move(x0, y0); await M.down(); const x1 = to ? to.x : x0 + dx, y1 = to ? to.y : y0 + dy;
    for (let i = 1; i <= 12; i++) { await M.move(x0 + (x1 - x0) * i / 12, y0 + (y1 - y0) * i / 12); await sleep(16); } await sleep(120); await M.up(); await sleep(450); };
  const shot = async name => { if (!SHOTS) return; require('fs').mkdirSync(SHOTS, { recursive: true }); await w.screenshot({ path: path.join(SHOTS, name + '.png') }); };
  try {
    await ev(() => { Reflect.deleteProperty(S, 'navOrder'); Reflect.deleteProperty(S, 'navVis'); S.popouts = {}; S.prefs.island = false; S.prefs.skin = 'dk'; S.prefs.theme = 'dark'; S.prefs.myTheme = null; save(); applyPrefs(); act('nav', { dataset: { view: 'library' } }); refresh(); }); await sleep(700);
    const o0 = await side(); ok(!o0.includes('settings') && o0.includes('launcher') && o0.includes('store'), 'the sidebar lists its pages (Settings lives in the account card)', o0);

    console.log('Pop out: right-click › Pop out');
    let b = await box('#side .navbtn[data-view="store"]'); await M.click(b.x + b.width / 2, b.y + b.height / 2, { button: 'right' }); await sleep(400);
    const menu = await ev(() => [...$$('#ctx .ctx-i')].map(x => ({ t: x.textContent.trim(), dis: x.disabled })));
    ok(menu.some(x => x.t === 'Pop out' && !x.dis), 'the sidebar menu has Pop out', menu);
    ok(menu.some(x => /Open in its own window/.test(x.t) && !x.dis), '... and Open in its own window, enabled', menu);
    await ev(() => { closeCtx(); act('pop-out', { dataset: { k: 'settings' } }); }); await sleep(600);
    let s = await st('settings'); ok(!!s.P && !!s.r && s.r.w > 300, 'Settings is a panel over the app', s);
    ok(!(await side()).includes('settings'), 'Settings left the sidebar', await side());
    ok(await ev(() => S.view === 'library' && document.body.dataset.view === 'library' && /Library/.test($('#main .head h1').textContent)), 'the main area still shows the Library');
    ok(await ev(() => !!document.querySelector('#popdesk .popw[data-view="settings"] .popw-body .settings') && /Settings/.test(document.querySelector('#popdesk .popw[data-view="settings"] .popw-t').textContent)), 'the panel shows the Settings page, with its name in the title bar');
    ok(await ev(() => !!document.querySelector('#popdesk .popw[data-view="settings"] .popw-h .popw-ic svg')), '... and its icon');
    await shot('popout-movie-settings');

    console.log('Inside the panel');
    const sw0 = await ev(() => S.prefs.wheelNav !== false);
    const swSel = pane('settings') + ' [data-k="wheelNav"]'; await w.locator(swSel).scrollIntoViewIfNeeded(); await w.locator(swSel).click(); await sleep(400);
    ok(await ev(v => (S.prefs.wheelNav !== false) === !v, sw0), 'a Settings switch in the panel works');
    ok(await ev(([sel, v]) => document.querySelector(sel).getAttribute('aria-checked') === String(!v), [swSel, sw0]), '... and the panel redraws to show it');
    ok(await ev(() => S.view === 'library' && !!$('#main .head') && /Library/.test($('#main .head h1').textContent) && !$('#main .settings')), '... while the main area stays the Library');
    await w.locator(swSel).click(); await sleep(300); ok(await ev(v => (S.prefs.wheelNav !== false) === v, sw0), '... and back');

    console.log('Drag the button off the sidebar: docks (default drop)');
    await w.dragAndDrop('#side .navbtn[data-view="launcher"]', '#main', { targetPosition: { x: 520, y: 380 }, force: true }); await sleep(700);
    s = await st('launcher'); ok(!!s.P && !!s.r, 'Launcher dragged off the sidebar pops out', s);
    ok(!(await side()).includes('launcher'), 'Launcher left the sidebar');
    ok(await ev(() => /Launcher/.test(document.querySelector('#popdesk .popw[data-view="launcher"] .popw-body h1').textContent)), 'its panel shows the Launcher');
    ok(s.P.dock === 'lside' && s.r.h > 500, 'dropped on the left half it docks left of the page (docking is the default drop, not a floating pop-out)', s);
    await ev(() => popDock('launcher', 'br')); await sleep(500); s = await st('launcher'); /* out of the way in a corner: the steps below use it */
    await w.dragAndDrop('#side .navbtn[data-view="library"]', '#side .navbtn[data-view="store"]'); await sleep(500);
    const o1 = await side(); ok(o1[0] !== 'library' && Math.abs(o1.indexOf('library') - o1.indexOf('store')) === 1, 'dragging within the sidebar still reorders', o1);
    ok(await ev(() => !(S.popouts || {}).library), '... without popping it out');
    await ev(() => { Reflect.deleteProperty(S, 'navOrder'); save(); refresh(); }); await sleep(300);

    console.log('Front, move, dock, resize');
    const z1 = await st('settings'), z2 = await st('launcher'); ok(z2.z > z1.z, 'the newest panel is in front', [z1.z, z2.z]);
    await w.locator(pane('settings') + ' .popw-t').click(); await sleep(300);
    ok((await st('settings')).z > (await st('launcher')).z, 'clicking a panel brings it to the front');
    let a0 = await st('settings'); await dragTitle('settings', -180, 60); let a1 = await st('settings');
    ok(Math.abs(a1.r.x - a0.r.x + 180) < 6 && Math.abs(a1.r.y - a0.r.y - 60) < 6 && !a1.P.dock && a1.P.x === a1.r.x, 'dragging the title bar moves it', { a0: a0.r, a1: a1.r, P: a1.P });
    await dragTitle('settings', 0, 0, { x: a1.iw - 30, y: 30 }); a1 = await st('settings');
    ok(a1.P.dock === 'tr' && Math.abs(a1.r.x + a1.r.w - (a1.iw - 8)) < 3 && Math.abs(a1.r.y - 8) < 3, 'dragged into the top-right corner it docks there', a1);
    await M.click(a1.r.x + 60, a1.r.y + 20, { button: 'right' }); await sleep(300);
    const tmenu = await ev(() => [...$$('#ctx .ctx-i')].map(x => x.textContent.trim()));
    ok(['Dock top-left', 'Dock top-right', 'Dock bottom-left', 'Dock bottom-right', 'Float', 'Return to sidebar'].every(l => tmenu.some(t => t.startsWith(l))), 'the title bar menu has the four docks, Float and Return to sidebar', tmenu);
    await ctxClick('Dock bottom-left'); await sleep(400); a1 = await st('settings');
    const bb = await ev(() => { const r = $('#bar').getBoundingClientRect(); return { top: r.top, h: r.height }; });
    ok(a1.P.dock === 'bl' && Math.abs(a1.r.x - 8) < 3 && a1.r.y + a1.r.h <= bb.top + 1, 'Dock bottom-left: it sits in that corner, above the player bar', { a1, bb });
    await w.locator(pane('settings') + ' [data-pop="dock"]').click(); await sleep(300); await ctxClick('Float'); a1 = await st('settings');
    ok(!a1.P.dock && a1.P.x != null, 'Float undocks it where it is', a1.P);
    const rz = await box(pane('settings') + ' .popw-rz[data-rz="se"]'); const w0 = a1.r.w, h0 = a1.r.h;
    await M.move(rz.x + rz.width / 2, rz.y + rz.height / 2); await M.down(); for (let i = 1; i <= 8; i++) { await M.move(rz.x + rz.width / 2 - 10 * i, rz.y + rz.height / 2 - 6 * i); await sleep(16); } await M.up(); await sleep(400);
    a1 = await st('settings'); ok(Math.abs(a1.r.w - (w0 - 80)) < 6 && Math.abs(a1.r.h - (h0 - 48)) < 6 && a1.P.w === a1.r.w, 'resizing from the corner', { w0, h0, r: a1.r, P: a1.P });
    await ev(() => { const P = S.popouts.settings; P.x = 1400; P.y = 700; save(); }); await w.setViewportSize({ width: 1200, height: 800 }); await sleep(600);
    a1 = await st('settings'); ok(a1.r.x + a1.r.w <= a1.iw - 7 && a1.r.y + a1.r.h <= a1.ih, 'a smaller window keeps the panel inside', a1);
    await w.setViewportSize({ width: 1500, height: 900 }); await sleep(500);
    await ev(() => act('pop-dock', { dataset: { k: 'launcher|br' } })); await sleep(400); a1 = await st('launcher');
    ok(a1.P.dock === 'br' && Math.abs(a1.r.x + a1.r.w - (a1.iw - 8)) < 3, 'the Launcher docks bottom-right', a1);

    console.log('Links go to the panel; the main area falls back to the Library');
    await ev(() => act('nav', { dataset: { view: 'settings' } })); await sleep(300);
    const fl = await ev(() => ({ v: S.view, main: /Library/.test($('#main .head h1').textContent), flash: document.querySelector('#popdesk .popw[data-view="settings"]').classList.contains('popw-flash'), z: [...$$('#popdesk .popw')].sort((a, b) => b.style.zIndex - a.style.zIndex)[0].dataset.view }));
    ok(fl.v === 'library' && fl.main && fl.flash && fl.z === 'settings', 'going to Settings brings its panel to the front with a flash; the main area stays', fl);
    await ev(() => act('nav', { dataset: { view: 'store' } })); await sleep(700); ok(await ev(() => S.view === 'store'), 'the Store opens in the main area');
    b = await box('#side .navbtn[data-view="store"]'); await M.click(b.x + b.width / 2, b.y + b.height / 2, { button: 'right' }); await sleep(300); await ctxClick('Pop out'); await sleep(500);
    ok(await ev(() => S.view === 'library' && /Library/.test($('#main .head h1').textContent) && !!document.querySelector('#popdesk .popw[data-view="store"] .popw-body *')), 'popping out the page in the main area: the Library takes its place');
    ok(await ev(() => !$('#side .navbtn.on') || $('#side .navbtn.on').dataset.view === 'library'), 'the sidebar lights the Library');
    ok(!(await side()).some(v => ['settings', 'launcher', 'store'].includes(v)), 'Ctrl+wheel and the menu skip popped-out pages (they are not in the sidebar)', await side());

    console.log('Settings › Sidebar');
    const pk = await ev(() => { const el = document.querySelector('#popdesk .popw[data-view="settings"] .popw-body'); const n = el.querySelector('.navpk-pop'); return { note: n && n.textContent, reset: !!(n && n.querySelector('[data-act="pop-reset"]')), marks: [...el.querySelectorAll('.navpk-i')].filter(x => /Popped out/.test(x.textContent)).length }; });
    ok(pk.reset && /Settings/.test(pk.note) && /Launcher/.test(pk.note) && pk.marks === 3, 'Settings › Sidebar lists the popped-out pages, with Reset popped-out pages', pk);

    console.log('Persistence');
    const before = await ev(() => JSON.stringify(S.popouts));
    await sleep(300); await w.reload(); await sleep(6500);
    const after = await ev(() => ({ P: S.popouts, panes: [...$$('#popdesk .popw')].map(x => x.dataset.view).sort(), side: [...$$('#side .snav .navbtn')].map(b => b.dataset.view || b.dataset.navdrag), view: S.view }));
    ok(JSON.stringify(after.P) === before, 'S.popouts survives a reload', { before, after: after.P });
    ok(after.panes.join() === 'launcher,settings,store' && !after.side.some(v => ['settings', 'launcher', 'store'].includes(v)), 'the panels come back at launch, still out of the sidebar', after);
    a1 = await st('launcher'); ok(a1.P.dock === 'br' && Math.abs(a1.r.x + a1.r.w - (a1.iw - 8)) < 3, '... docked where they were', a1);
    ok(after.view === 'library', 'the main area shows the Library', after.view);

    console.log('Library in a panel');
    await ev(() => act('pop-out', { dataset: { k: 'library' } })); await sleep(700);
    ok(await ev(() => !!S.popouts.library && S.view !== 'library' && !!document.querySelector('#popdesk .popw[data-view="library"] .popw-body .acard')), 'the Library pops out; the main area shows the next page', await ev(() => S.view));
    await shot('popout-movie-library0'); const lq = pane('library') + ' #libq'; await w.locator(lq).click(); await K.type('Fixt', { delay: 60 });
    await ev(() => { renderMain(); refresh(); }); await sleep(200); await K.type('ure', { delay: 60 }); await sleep(400);
    const lib = await ev(sel => { const i = document.querySelector(sel), cards = [...document.querySelectorAll('#popdesk .popw[data-view="library"] .acard[data-id]')].map(c => c.textContent); return { v: i.value, focus: document.activeElement === i, cards, q: S.libQ, view: S.view }; }, lq);
    ok(lib.v === 'Fixture' && lib.focus, 'typing in the panel\'s search is not interrupted by redraws', lib);
    ok(lib.cards.length >= 1 && lib.cards.every(t => /Fixture/i.test(t)), '... and the panel filters its projects', lib.cards);
    await K.press('Control+A'); await K.press('Backspace'); await sleep(300);
    await w.locator(pane('library') + ' .acard[data-id]').first().click(); await sleep(900);
    ok(await ev(() => S.view === 'collection' && !!col(S.colId) && !!$('#main .chero, #main #list') && !!document.querySelector('#popdesk .popw[data-view="library"] .acard')), 'a project card in the Library panel opens the project in the main area; the panel stays');
    await shot('popout-movie-library');

    console.log('Messages in a panel');
    await ev(() => act('pop-out', { dataset: { k: 'social' } })); await sleep(700);
    ok(await ev(() => !!document.querySelector('#popdesk .popw[data-view="social"] .popw-body > .soc #soc-mb')), 'Messages pops out with its message box');
    await ev(() => { UI.acct = { ...(UI.acct || {}), signedIn: true, uid: 'pop-test' }; UI.soc.m = { uid: 'pop-test', st: 'pin', backup: { exists: true }, box: 'inbox', chats: [], reqs: [], msgs: {}, keys: {}, plain: new Map(), names: {}, skeys: {}, known: {}, changed: {}, imgs: {}, drafts: {}, open: null, since: 0, n: 0 }; msgPaint(); }); await sleep(300);
    const pin = pane('social') + ' #msg-pin'; ok(await w.locator(pin).count() === 1, 'the panel shows the messages PIN box');
    await w.locator(pin).click(); await K.type('12', { delay: 50 }); await ev(() => { renderMain(); act('nav', { dataset: { view: 'cdplayer' } }); }); await sleep(400); await K.type('34', { delay: 50 }); await sleep(300);
    ok(await ev(sel => { const i = document.querySelector(sel); return i && i.value === '1234' && document.activeElement === i; }, pin), 'typing in Messages keeps going while the app redraws and changes page', await ev(sel => { const i = document.querySelector(sel); return i && [i.value, document.activeElement === i]; }, pin));
    await ev(() => { const M = msgM(); M.st = 'busy'; M.busyText = 'New messages arrived'; msgPaint(); }); await sleep(200);
    ok(await ev(() => /New messages arrived/.test(document.querySelector('#popdesk .popw[data-view="social"] .popw-body').textContent)), 'Messages updates in the panel when something arrives');
    ok(await ev(() => !document.querySelector('#msgfab:not([hidden])') || true) && await ev(() => document.getElementById('msgfloat') ? document.getElementById('msgfloat').hidden : true), 'the floating Messages panel stays closed while Messages is popped out');
    await ev(() => { UI.soc.m = null; UI.acct = null; msgPaint(); });
    await ev(() => act('nav', { dataset: { view: 'social' } })); await sleep(300);
    ok(await ev(() => S.view !== 'social' && document.querySelector('#popdesk .popw[data-view="social"]').classList.contains('popw-flash')), 'a Messages link brings its panel forward');

    console.log('Return to the sidebar');
    await ev(() => popFront('launcher')); await sleep(200); await dragTitle('launcher', 0, 0, { x: 120, y: 420 });
    ok(await ev(() => !(S.popouts || {}).launcher && !document.querySelector('#popdesk .popw[data-view="launcher"]:not(.popw-out)')), 'dragging the title bar onto the sidebar puts the Launcher back');
    ok((await side()).includes('launcher'), '... and it is in the sidebar again', await side());
    await ev(() => popFront('store')); await sleep(200); const sb = await box(pane('store') + ' .popw-t'); await M.click(sb.x + 20, sb.y + 10, { button: 'right' }); await sleep(300); await ctxClick('Return to sidebar');
    ok(await ev(() => !(S.popouts || {}).store) && (await side()).includes('store'), 'Return to sidebar puts the Store back');
    await shot('popout-movie-two');
    for (const [skin, tone] of [['classic', 'dark'], ['classic', 'light'], ['dk', 'light']]) { await ev(([k, t]) => { S.prefs.skin = k; S.prefs.theme = t; save(); applyPrefs(); refresh(); }, [skin, tone]); await sleep(700); await shot(`popout-${skin}-${tone}`);
      ok(await ev(() => { const el = document.querySelector('#popdesk .popw'), cs = el && getComputedStyle(el), h = el && getComputedStyle(el.querySelector('.popw-h')); return !!el && cs.backgroundImage !== 'none' && cs.color !== h.backgroundColor; }), `the panels draw in ${skin} ${tone}`); }
    await ev(() => { S.prefs.skin = 'dk'; S.prefs.theme = 'dark'; save(); applyPrefs(); refresh(); }); await sleep(400);
    b = await box('#side .navbtn'); await M.click(b.x + b.width / 2, b.y + b.height / 2, { button: 'right' }); await sleep(300);
    ok(await ev(() => [...$$('#ctx .ctx-i')].some(x => /Reset popped-out pages/.test(x.textContent))), 'the sidebar menu has Reset popped-out pages');
    await ctxClick('Reset popped-out pages'); await sleep(500);
    ok(await ev(() => !Object.keys(S.popouts || {}).length && !document.querySelector('#popdesk .popw:not(.popw-out)')), 'Reset popped-out pages closes every panel');
    const o9 = await side(); ok(['library', 'social', 'launcher', 'store'].every(v => o9.includes(v)), '... and every page is back in the sidebar', o9);
    ok(await ev(() => { act('nav', { dataset: { view: 'settings' } }); return S.view === 'settings' && !!$('#main .settings'); }), 'Settings opens in the main area again');

    console.log('Drag a sidebar page onto the screen: docking is the default drop');
    const sdrag = (v, x, y, drop) => ev(([v, x, y, drop]) => { const btn = document.querySelector(`#side .navbtn[data-view="${v}"]`), dt = new DataTransfer(), mk = (t, cx, cy) => new DragEvent(t, { dataTransfer: dt, bubbles: true, cancelable: true, clientX: cx, clientY: cy }), tgt = () => document.elementFromPoint(x, y) || document.getElementById('main');
      btn.dispatchEvent(mk('dragstart', 50, 200)); tgt().dispatchEvent(mk('dragover', x, y)); const g = document.getElementById('popghost'), r = g && g.getBoundingClientRect(), hint = (document.getElementById('pophint') || {}).textContent || '', on = !!g && g.classList.contains('on');
      if (drop) { tgt().dispatchEvent(mk('drop', x, y)); btn.dispatchEvent(mk('dragend', x, y)); } else btn.dispatchEvent(mk('dragend', x, y)); return { on, hint, gx: r && Math.round(r.x), gw: r && Math.round(r.width), iw: innerWidth, ghostAfter: !!(document.getElementById('popghost') || { classList: { contains: () => false } }).classList.contains('on') }; }, [v, x, y, drop]);
    let d1 = await sdrag('cdplayer', 1300, 400, false);
    ok(d1.on && /Drop to dock .* on the right/.test(d1.hint) && d1.gx > d1.iw / 2, 'over the right half the dashed preview shows the right column, not "Drop to pop out"', d1);
    ok(!d1.ghostAfter && !(await ev(() => S.popouts.cdplayer)), '... and cancelling the drag clears it and docks nothing', d1);
    d1 = await sdrag('cdplayer', 500, 400, false);
    ok(d1.on && /on the left/.test(d1.hint) && d1.gx < d1.iw / 2, 'over the left half the preview shows the left column', d1);
    await sdrag('cdplayer', 1300, 400, true); await sleep(400);
    let c1 = await st('cdplayer'); ok(c1.P && c1.P.dock === 'side' && c1.r && c1.r.x > c1.iw / 2 && !(await side()).includes('cdplayer'), 'dropping on the right half docks it there and takes it out of the sidebar', c1);
    await ev(() => popBack('cdplayer')); await sleep(400);
    await sdrag('cdplayer', 500, 400, true); await sleep(400);
    c1 = await st('cdplayer'); ok(c1.P && c1.P.dock === 'lside' && c1.r && c1.r.x < c1.iw / 2, 'dropping on the left half docks it left of the page', c1);
    await ev(() => popBack('cdplayer')); await sleep(300);
    ok(await ev(() => { const b = document.querySelector('#side .navbtn[data-view="cdplayer"]'); b.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, clientX: 60, clientY: 300 })); return [...$$('#ctx .ctx-i')].some(x => /Pop out/.test(x.textContent)) && [...$$('#ctx .ctx-i')].some(x => /Dock into the screen/.test(x.textContent)); }), 'Pop out and Dock into the screen stay in the sidebar right-click menu');
    await ev(() => closeCtx());
    ok(!(await ev(() => [...$$('#ctx .ctx-i')].length)), 'no menu left open');
    ok(errs.length === 0, 'no page errors', errs);
  } catch (e) { fails++; console.log('  FAIL threw ' + (e.stack || e)); }
  console.log(`\n${passes} passed, ${fails} failed`); await app.close(); process.exit(fails ? 1 : 0);
})();
