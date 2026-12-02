/* Pop-out pages on the web app (backend/token-server/src/mobile.js, wide screens) end to end: the real worker (Miniflare, DEV_AUTH) and the real /app page
   in Chromium, Firebase faked. A sidebar page pops out by right-click › Pop out or by dragging it off the sidebar; its panel (the page itself at
   /app?pane=<page> in a same-origin frame) moves, docks to the corners, resizes, comes to the front; the sidebar doesn't list it; it survives a reload;
   a link to it brings its panel forward; typing in a popped-out Messages panel survives a message arriving; it comes back by dragging its title onto
   the sidebar, Return to sidebar or Reset popped-out pages; the main view leaves a page that pops out; Settings pops out and its choices reach the tab;
   its own window (window.open) hides it from the sidebar until it closes; the sidebar reorders by dragging within it (Reset menu restores it); phones and narrow windows have no pop-out.
   Run: xvfb-run -a -s "-screen 0 1600x1000x24" node desktop/test/web-popout.e2e.js   (needs backend/token-server/node_modules). SHOTS=<folder> saves screenshots. */
const { chromium, devices } = require(process.env.PLAYWRIGHT || 'playwright'); const fs = require('fs'), path = require('path'), crypto = require('crypto');
const WT = path.join(__dirname, '../..'), SHOTS = process.env.SHOTS || '';
const { Miniflare } = require(path.join(WT, 'backend/token-server/node_modules/miniflare'));
const sleep = ms => new Promise(r => setTimeout(r, ms));
let fails = 0, passes = 0; const ok = (name, v, info) => { if (v) passes++; else fails++; console.log((v ? 'PASS ' : 'FAIL ') + name + (!v && info !== undefined ? '  ' + JSON.stringify(info).slice(0, 600) : '')); };
(async () => {
  const { privateKey } = await crypto.webcrypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
  const TOKEN_KEY = JSON.stringify(await crypto.webcrypto.subtle.exportKey('jwk', privateKey));
  const mf = new Miniflare({ modules: true, modulesRoot: path.resolve(WT), modulesRules: [{ type: 'ESModule', include: ['**/*.js'] }], scriptPath: WT + '/backend/token-server/src/index.js', compatibilityDate: '2024-11-01', host: '127.0.0.1', port: 0,
    d1Databases: ['DB'], r2Buckets: ['FILES'], durableObjects: { CHATS: 'ChatRoom', CALLBOX: 'CallBox', HUBS: 'DeviceHub' }, bindings: { TOKEN_KEY, DEV_AUTH: '1', FIREBASE_PROJECT: 'compass-b7b11', ADMIN_EMAILS: 'admin@example.com' } });
  const base = String(await mf.ready).replace(/\/$/, ''), db = await mf.getD1Database('DB');
  for (const s of fs.readFileSync(WT + '/backend/token-server/schema.sql', 'utf8').replace(/--.*$/gm, '').split(';').map(s => s.trim()).filter(Boolean)) await db.prepare(s).run();
  const call = async (as, p, { method, body } = {}) => { const r = await fetch(base + p, { method: method || (body ? 'POST' : 'GET'), headers: { authorization: 'Bearer dev:' + as, 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }); return { s: r.status, j: await r.json().catch(() => ({})) }; };
  const U = { alice: 'ua:alice@example.com', bob: 'ub:bob@example.com' };
  for (const [h, as, name] of [['alice', U.alice, 'Alice Moreno'], ['bob', U.bob, 'Bob Okafor']]) { await call(as, '/v1/me/handle', { body: { handle: h } }); await call(as, '/v1/me/profile', { method: 'PUT', body: { name } }); }
  for (const [a, b] of [['ua', 'ub'], ['ub', 'ua']]) await db.prepare("INSERT INTO follows (follower, followee, at, state) VALUES (?, ?, ?, 'ok')").bind(a, b, Date.now()).run();
  { const r = await fetch(base + '/app'), q = await fetch(base + '/app?pane=messages');
    ok('server: /app stays unframeable; /app?pane= may be framed by the app only', r.headers.get('x-frame-options') === 'DENY' && /frame-ancestors 'none'/.test(r.headers.get('content-security-policy')) && q.headers.get('x-frame-options') === 'SAMEORIGIN' && /frame-ancestors 'self'/.test(q.headers.get('content-security-policy')) && !/frame-ancestors 'none'/.test(q.headers.get('content-security-policy'))); }

  const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] }); const errs = [];
  const fb = who => { const [uid, email] = U[who].split(':'); return 'window.firebase = { initializeApp(){}, auth: Object.assign(() => window.__auth, { GoogleAuthProvider: function(){ this.setCustomParameters = () => {}; } }) };\n'
    + 'window.__auth = { currentUser: { uid: ' + JSON.stringify(uid) + ', displayName: ' + JSON.stringify(who) + ', email: ' + JSON.stringify(email) + ', photoURL: "", getIdToken: async () => ' + JSON.stringify('dev:' + uid + ':' + email) + ' }, getRedirectResult: () => Promise.resolve(), onAuthStateChanged(f) { setTimeout(() => f(this.currentUser), 0); }, signOut: () => Promise.resolve() };'; };
  const open = async (who, opt) => { const ctx = await browser.newContext(opt || { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, colorScheme: 'dark' }); const [uid] = U[who].split(':');
    await ctx.addInitScript(uid => { try { localStorage.setItem('compass.walk', '1'); localStorage.setItem('compass.askedName.' + uid, '1'); } catch (e) { } }, uid);
    await ctx.route('https://www.gstatic.com/**', r => r.fulfill({ contentType: 'application/javascript', body: r.request().url().includes('app-compat') ? fb(who) : '' }));
    const p = await ctx.newPage(); p.on('pageerror', e => errs.push(who + ': ' + e.message)); await p.goto(base + '/app'); await p.waitForFunction(() => typeof wmRender === 'function' && typeof popOut === 'function' && !!window.CompassE2E);
    return { who, ctx, p }; };
  const until = async (fr, fn, arg, ms = 15000) => { const end = Date.now() + ms; for (;;) { try { if (await fr.evaluate(fn, arg)) return true; } catch (e) { } if (Date.now() > end) return false; await sleep(200); } };
  const navKeys = p => p.evaluate(() => [...document.querySelectorAll('nav [data-go]')].map(b => b.dataset.go));
  const panel = (p, k) => p.evaluate(k => { const e = document.querySelector('.pop[data-pop="' + k + '"]'); if (!e) return null; const r = e.getBoundingClientRect(), o = POP.m[k] || {}; return { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height), m: o.m, z: +e.style.zIndex, front: e.classList.contains('pop-front'), hl: e.classList.contains('pop-hl'), src: e.querySelector('iframe').getAttribute('src') }; }, k);
  const frame = (p, k) => p.frames().find(f => f.url().includes('pane=' + k));
  const area = p => p.evaluate(() => popArea());
  const drag = async (p, x0, y0, x1, y1, steps = 12) => { await p.mouse.move(x0, y0); await p.mouse.down(); await p.mouse.move(x0 + 6, y0 + 3, { steps: 2 }); await p.mouse.move(x1, y1, { steps }); await p.mouse.up(); await sleep(350); };
  const center = async (p, sel) => { const b = await p.locator(sel).first().boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };
  const menuPick = async (p, sel, label) => { const c = await center(p, sel); await p.mouse.click(c.x, c.y, { button: 'right' }); await p.waitForSelector('#pmenu'); await p.locator('#pmenu button', { hasText: label }).first().click(); await sleep(300); };
  const shot = async (p, name) => { if (!SHOTS) return; fs.mkdirSync(SHOTS, { recursive: true }); await sleep(500); await p.screenshot({ path: path.join(SHOTS, 'web-popout-' + name + '.png') }); console.log('  screenshot ' + path.join(SHOTS, 'web-popout-' + name + '.png')); };
  try {
    const A = await open('alice'), B = await open('bob');
    /* messages on for both, and a chat between them (made in the main view, before anything pops out) */
    for (const o of [A, B]) { await o.p.click('nav [data-go="messages"]'); await until(o.p, () => !!document.querySelector('[data-wm="setup"]'), null, 20000); await o.p.click('[data-wm="setup"]'); ok(o.who + ': messages on', await until(o.p, () => !!document.querySelector('#wm-l .wm-rows'), null, 40000)); }
    await A.p.click('#wm-l [data-wm="new"]'); await until(A.p, () => !!document.querySelector('#sheet:not([hidden]) #wm-to')); await A.p.fill('#wm-to', 'bob'); await until(A.p, () => !!document.querySelector('#sheet .wm-pr0[data-h="bob"]')); await A.p.click('#sheet .wm-pr0[data-h="bob"]');
    await until(A.p, () => !!document.querySelector('#wm-text')); await A.p.fill('#wm-text', 'Hello from the main view'); await A.p.click('[data-wm="send"]');
    ok('a chat exists (alice → bob)', await until(A.p, () => [...document.querySelectorAll('#wm-cb .wm-m:not(.pend) .wm-t')].some(e => e.textContent === 'Hello from the main view'), null, 25000));
    const p = A.p; await p.click('nav [data-go="library"]'); await sleep(400);
    const all0 = await navKeys(p); ok('the sidebar lists every page at the start', ['search', 'library', 'messages', 'cd', 'store', 'account', 'settings'].every(k => all0.includes(k)), all0);

    /* 1. pop out by the sidebar's right-click menu */
    { const c = await center(p, 'nav [data-go="cd"]'); await p.mouse.click(c.x, c.y, { button: 'right' }); await p.waitForSelector('#pmenu');
      ok('the CD Player has no Pop out (it stays in the sidebar)', await p.evaluate(() => ![...document.querySelectorAll('#pmenu button')].some(b => /Pop out/.test(b.textContent)) && /stays in the sidebar/.test(document.querySelector('#pmenu').textContent))); await p.keyboard.press('Escape'); }
    await menuPick(p, 'nav [data-go="messages"]', 'Pop out');
    let m = await panel(p, 'messages'); const a0 = await area(p);
    ok('Pop out: Messages is a panel (its own page in a frame), docked top-right', !!m && /pane=messages/.test(m.src) && m.m === 'tr' && Math.abs(m.x + m.w - a0.r) <= 1 && Math.abs(m.y - a0.t) <= 1, m);
    ok('Pop out: the sidebar no longer lists Messages', !(await navKeys(p)).includes('messages'));
    ok('the main view stays on the Library', await p.evaluate(() => st.tab === 'library' && !st.acct && !!document.querySelector('#view .lchips, #view .grid, #view .empty, #view .signin')));
    const fm = () => frame(p, 'messages');
    ok('the panel runs Messages on its own (signed in, its keys from this browser, the chat list)', await until(fm(), () => typeof WM === 'object' && WM && WM.st === 'ready' && !!document.querySelector('#wm-l .wm-rows') && document.documentElement.classList.contains('pane') && getComputedStyle(document.querySelector('nav')).display === 'none', null, 30000));

    /* 2. pop out by dragging a sidebar item onto the page */
    { const c = await center(p, 'nav [data-go="store"]'); await drag(p, c.x, c.y, 620, 260, 16); }
    let s = await panel(p, 'store');
    ok('Drag off the sidebar: the Store floats where it was dropped', !!s && s.m === 'float' && Math.abs(s.x - 580) < 30 && Math.abs(s.y - 238) < 30, s);
    ok('Drag off the sidebar: the Store is not listed; the click did not open it in the main view', !(await navKeys(p)).includes('store') && await p.evaluate(() => st.tab === 'library'));
    ok('the dropped panel is in front', (await panel(p, 'store')).front && !(await panel(p, 'messages')).front);
    await shot(p, 'two-panels');

    /* 3. move, dock near a corner, resize, the title menu */
    s = await panel(p, 'store'); await drag(p, s.x + 120, s.y + 20, s.x + 120 - 150, s.y + 20 - 90);
    let s2 = await panel(p, 'store'); ok('Move: dragging the title moves the panel (it floats)', s2.m === 'float' && Math.abs(s2.x - (s.x - 150)) <= 3 && Math.abs(s2.y - (s.y - 90)) <= 3, { s, s2 });
    const a1 = await area(p); await drag(p, s2.x + 120, s2.y + 20, a1.l + 30 + 120, (a1.b - s2.h) - 25 + 20);
    s2 = await panel(p, 'store'); ok('Snap: dropped near the bottom-left corner, it docks there', s2.m === 'bl' && Math.abs(s2.x - a1.l) <= 1 && Math.abs(s2.y + s2.h - a1.b) <= 1, { s2, a1 });
    { const w0 = s2.w, h0 = s2.h; await drag(p, s2.x + s2.w + 2, s2.y - 2, s2.x + s2.w + 82, s2.y - 62);
      const s3 = await panel(p, 'store'); ok('Resize from the top-right corner: bigger, still docked bottom-left', s3.m === 'bl' && Math.abs(s3.w - (w0 + 80)) <= 4 && Math.abs(s3.h - (h0 + 60)) <= 4 && Math.abs(s3.x - a1.l) <= 1, { w0, h0, s3 }); }
    { const s3 = await panel(p, 'store'); await drag(p, s3.x - 2, s3.y + 200, s3.x + 40, s3.y + 200); const s4 = await panel(p, 'store'); ok('Resize from the docked edge: it floats', s4.m === 'float' && Math.abs(s4.w - (s3.w - 42)) <= 4, { s3, s4 }); }
    await menuPick(p, '.pop[data-pop="store"] .pop-h b', 'Dock top-left');
    s2 = await panel(p, 'store'); ok('Title menu › Dock top-left', s2.m === 'tl' && Math.abs(s2.x - a1.l) <= 1 && Math.abs(s2.y - a1.t) <= 1, s2);
    await p.click('.pop[data-pop="store"] [data-popa="menu"]'); await p.waitForSelector('#pmenu'); ok('the ⋯ key opens the same menu (four corners, Float, its own window, Return)', await p.evaluate(() => ['Dock top-left', 'Dock top-right', 'Dock bottom-left', 'Dock bottom-right', 'Float', 'Open in its own window', 'Return to sidebar'].every(t => [...document.querySelectorAll('#pmenu button')].some(b => b.textContent === t)))); await p.keyboard.press('Escape');
    ok('Escape closes the menu', await p.evaluate(() => !document.getElementById('pmenu')));
    await p.setViewportSize({ width: 1100, height: 760 }); await sleep(400);
    ok('a smaller window: every panel stays inside it', await p.evaluate(() => [...document.querySelectorAll('.pop')].every(e => { const r = e.getBoundingClientRect(); return r.left >= -1 && r.top >= -1 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1; })));
    await p.setViewportSize({ width: 1440, height: 900 }); await sleep(400);

    /* 4. front: a click inside a panel's page brings it forward */
    await p.click('.pop[data-pop="store"] .pop-h b'); ok('clicking the Store title brings it forward', (await panel(p, 'store')).front);
    { const mm = await panel(p, 'messages'); await p.mouse.click(mm.x + mm.w / 2, mm.y + mm.h - 60); }
    ok('clicking inside the Messages page brings Messages forward', await until(p, () => document.querySelector('.pop[data-pop="messages"]').classList.contains('pop-front'), null, 3000));

    /* 5. typing in the popped-out Messages, while a new message arrives */
    await fm().evaluate(() => { const c = WM.chats.find(c => c.kind === 'dm'); wmOpenChat(c.id); });
    ok('Messages panel: the chat opens inside the panel', await until(fm(), () => !!document.querySelector('#wm-text') && [...document.querySelectorAll('#wm-cb .wm-t')].some(e => e.textContent === 'Hello from the main view'), null, 15000));
    await fm().click('#wm-text'); await fm().type('#wm-text', 'Typing in a panel, ', { delay: 25 });
    await B.p.click('nav [data-go="messages"]'); await until(B.p, () => !!document.querySelector('#wm-l .wm-rm, #wm-l .wm-row'), null, 15000);
    await B.p.evaluate(() => { const c = WM.chats.find(c => c.kind === 'dm'); wmOpenChat(c.id); }); await until(B.p, () => !!document.querySelector('#wm-text')); await B.p.fill('#wm-text', 'Bob says hi while you type'); await B.p.click('[data-wm="send"]');
    ok('Messages panel: bob\'s new message shows up live', await until(fm(), () => [...document.querySelectorAll('#wm-cb .wm-t')].some(e => e.textContent === 'Bob says hi while you type'), null, 25000));
    await fm().type('#wm-text', 'still typing', { delay: 25 });
    ok('Messages panel: the half-typed text survived the update and kept focus', await fm().evaluate(() => document.querySelector('#wm-text').value === 'Typing in a panel, still typing' && document.activeElement === document.querySelector('#wm-text')), await fm().evaluate(() => [document.querySelector('#wm-text').value, document.activeElement && document.activeElement.id]));
    await fm().click('[data-wm="send"]');
    ok('Messages panel: it sends; bob gets it', await until(B.p, () => [...document.querySelectorAll('#wm-cb .wm-t')].some(e => e.textContent === 'Typing in a panel, still typing'), null, 25000));
    ok('the main view was left alone (still the Library)', await p.evaluate(() => st.tab === 'library' && !document.querySelector('#view #wm-text')));
    await shot(p, 'typing');

    /* 6. persistence */
    const before = { m: await panel(p, 'messages'), s: await panel(p, 'store') };
    await p.reload(); await p.waitForFunction(() => typeof popOut === 'function' && !!document.querySelector('.pop[data-pop="store"]')); await sleep(600);
    const after = { m: await panel(p, 'messages'), s: await panel(p, 'store') };
    ok('Reload: both panels come back where they were (corner, size)', after.m && after.s && after.m.m === before.m.m && after.s.m === before.s.m && Math.abs(after.s.w - before.s.w) <= 1 && Math.abs(after.s.h - before.s.h) <= 1 && Math.abs(after.m.x - before.m.x) <= 1, { before, after });
    ok('Reload: the sidebar still leaves them out', await p.evaluate(() => !document.querySelector('nav [data-go="messages"], nav [data-go="store"]')));

    /* 7. a link to a popped-out page brings its panel forward */
    await p.click('.pop[data-pop="store"] .pop-h b'); await sleep(1000);
    await p.evaluate(() => { st.tab = 'messages'; st.acct = false; render(); }); /* what a message notification's Open does */
    ok('Opening Messages from the main view: the Messages panel comes forward, highlighted; the main view stays on the Library', await until(p, () => { const e = document.querySelector('.pop[data-pop="messages"]'); return e.classList.contains('pop-front') && e.classList.contains('pop-hl') && st.tab === 'library' && !document.querySelector('#view #wm-l'); }, null, 3000));
    const fs_ = () => frame(p, 'store'); await until(fs_(), () => !!document.querySelector('#view .top [data-go="search"]'), null, 15000);
    await p.click('.pop[data-pop="store"] .pop-h b'); await sleep(1000);
    await fs_().evaluate(() => { const b = document.createElement('button'); b.id = 'tmsg'; b.dataset.go = 'messages'; b.textContent = 'Messages link'; document.querySelector('#view').prepend(b); }); await fs_().click('#tmsg');
    ok('A Messages link clicked inside the Store panel: the Messages panel comes forward; the Store panel and the main view stay', await until(p, () => document.querySelector('.pop[data-pop="messages"]').classList.contains('pop-front') && st.tab === 'library', null, 3000) && await fs_().evaluate(() => st.tab === 'store'));
    await fs_().click('#view .top [data-go="search"]');
    ok('Search from inside the Store panel opens in the main view', await until(p, () => st.tab === 'search' && !!document.querySelector('#view'), null, 5000) && await fs_().evaluate(() => st.tab === 'store'));

    /* 8. the main view leaves a page that pops out */
    await menuPick(p, 'nav [data-go="search"]', 'Pop out');
    ok('Popping out the page on screen: the main view goes back to the Library', await until(p, () => st.tab === 'library' && !document.querySelector('nav [data-go="search"]'), null, 3000) && !!(await panel(p, 'search')));

    /* 9. Settings pops out too; its choices reach the tab */
    await menuPick(p, 'nav [data-go="settings"]', 'Pop out');
    const fset = () => frame(p, 'settings');
    ok('Settings panel: the Settings list fills it', await until(fset(), () => { const s = document.querySelector('#sheet'); return !s.hidden && s.classList.contains('pane-set') && /Light or dark/i.test(s.textContent); }, null, 20000));
    await fset().locator('#sheet .si', { hasText: /^Light$/ }).click();
    ok('Settings panel: Light reaches the main tab, and the list stays', await until(p, () => document.documentElement.dataset.tone === 'light', null, 5000) && await until(fset(), () => !document.querySelector('#sheet').hidden && /Light or dark/i.test(document.querySelector('#sheet').textContent), null, 3000));
    await shot(p, 'light');
    await fset().locator('#sheet .si', { hasText: /^Dark$/ }).click(); await until(p, () => document.documentElement.dataset.tone === 'dark', null, 5000);

    /* 10. back to the sidebar: drag, menu, Reset */
    { const se = await panel(p, 'search'); const n = await center(p, 'nav [data-go="library"]'); await drag(p, se.x + 100, se.y + 20, n.x, n.y + 40); }
    ok('Drag the Search title onto the sidebar: it is back in the list, its panel gone', await until(p, () => !!document.querySelector('nav [data-go="search"]') && !document.querySelector('.pop[data-pop="search"]'), null, 3000));
    await menuPick(p, '.pop[data-pop="settings"] .pop-h b', 'Return to sidebar');
    ok('Return to sidebar (title menu): Settings is back', await until(p, () => !!document.querySelector('nav [data-go="settings"]') && !document.querySelector('.pop[data-pop="settings"]'), null, 3000));
    await menuPick(p, 'nav [data-go="library"]', 'Reset popped-out pages');
    ok('Reset popped-out pages (sidebar menu): every page is back, nothing saved', await until(p, () => !document.querySelector('.pop') && ['messages', 'store'].every(k => !!document.querySelector('nav [data-go="' + k + '"]')) && !localStorage.getItem('compass.popouts'), null, 3000));

    /* 10b. reorder the sidebar by dragging (desktop's S.navOrder on the web): within the sidebar it reorders, off it pops out */
    { const def = await navKeys(p), a = await center(p, 'nav [data-go="store"]'), b = await center(p, 'nav [data-go="search"]'); await drag(p, a.x, a.y, a.x, b.y - 10, 14);
      const now = await navKeys(p); ok('Reorder: the Store dragged to the top of the sidebar goes first', now[0] === 'store' && now.length === def.length && def.filter(k => k !== 'store').join() === now.slice(1).join(), { def, now });
      ok('Reorder: no panel, the main view did not change, the order is saved', await p.evaluate(() => !document.querySelector('.pop') && st.tab === 'library' && JSON.parse(localStorage.getItem('navOrder'))[0] === 'store'));
      const l = await center(p, 'nav [data-go="library"]'), c = await center(p, 'nav [data-go="cd"]'); await drag(p, c.x, c.y, c.x, l.y - 6, 10);
      const now2 = await navKeys(p); ok('Reorder: the CD Player moves too (above the Library)', now2.indexOf('cd') === now2.indexOf('library') - 1, now2);
      await menuPick(p, 'nav [data-go="messages"]', 'Pop out'); const now3 = await navKeys(p);
      await p.reload(); await p.waitForFunction(() => typeof popOut === 'function'); await sleep(600);
      ok('Reorder: the order survives a reload (and a popped-out page)', (await navKeys(p)).join() === now3.join(), [now3, await navKeys(p)]);
      await menuPick(p, '.pop[data-pop="messages"] .pop-h b', 'Return to sidebar');
      ok('Reorder: a page coming back takes its place in the order', (await navKeys(p)).join() === now2.join(), [now2, await navKeys(p)]);
      await shot(p, 'reordered');
      await menuPick(p, 'nav [data-go="library"]', 'Reset menu');
      ok('Reset menu (sidebar right-click): the first order is back, nothing saved', (await navKeys(p)).join() === def.join() && await p.evaluate(() => !localStorage.getItem('navOrder')), await navKeys(p)); }

    /* 11. its own window */
    const [win] = await Promise.all([A.ctx.waitForEvent('page'), menuPick(p, 'nav [data-go="store"]', 'Open in its own window')]);
    await win.waitForLoadState(); ok('Open in its own window: a window with just the Store', /pane=store/.test(win.url()) && await until(win, () => typeof st === 'object' && st.tab === 'store' && getComputedStyle(document.querySelector('nav')).display === 'none' && /Store/.test(document.title), null, 15000));
    ok('…and the sidebar leaves the Store out while it is open', await until(p, () => !document.querySelector('nav [data-go="store"]') && POP.m.store && POP.m.store.m === 'win', null, 3000));
    await win.evaluate(() => { const b = document.querySelector('#view .top [data-go="search"]'); if (b) b.click(); }); ok('Search asked for in that window opens in the main tab', await until(p, () => st.tab === 'search', null, 5000));
    await p.click('nav [data-go="library"]');
    await win.close(); ok('Closing the window puts the Store back in the sidebar', await until(p, () => !!document.querySelector('nav [data-go="store"]') && !POP.m.store, null, 5000));

    /* 12. the main page itself pops out: the Library */
    await menuPick(p, 'nav [data-go="library"]', 'Pop out');
    ok('Popping out the Library: the main view moves to another page, the Library is a panel', await until(p, () => st.tab !== 'library' && !document.querySelector('nav [data-go="library"]') && !!document.querySelector('.pop[data-pop="library"]'), null, 3000));
    await shot(p, 'library-panel');
    await menuPick(p, 'nav [data-go="store"]', 'Reset popped-out pages');

    /* 13. narrow windows and phones: no pop-out */
    await menuPick(p, 'nav [data-go="messages"]', 'Pop out'); await p.setViewportSize({ width: 820, height: 900 }); await sleep(400);
    { const c = await center(p, 'nav [data-go="library"]'); await p.mouse.click(c.x, c.y, { button: 'right' }); await sleep(200); }
    ok('a narrow window: no menu, panels hidden, the bottom bar shows its usual pages', await p.evaluate(() => !document.getElementById('pmenu') && getComputedStyle(document.getElementById('pops')).display === 'none' && !!document.querySelector('nav [data-go="messages"]')));
    await p.setViewportSize({ width: 1440, height: 900 }); await sleep(400);
    ok('wide again: the panel is back and the sidebar leaves Messages out', await p.evaluate(() => getComputedStyle(document.getElementById('pops')).display === 'block' && !document.querySelector('nav [data-go="messages"]')));
    await p.evaluate(() => popReset());
    const P = await open('alice', { ...devices['iPhone 13'] });
    { const c = await center(P.p, 'nav [data-go="library"]'); await P.p.mouse.click(c.x, c.y, { button: 'right' }); await sleep(200); }
    await P.p.evaluate(() => { localStorage.setItem('navOrder', JSON.stringify(['settings', 'account', 'store', 'cd', 'messages', 'library', 'search'])); renderNav(); });
    ok('phone: the bottom bar keeps its order (a saved sidebar order is not used)', await P.p.evaluate(() => [...document.querySelectorAll('nav [data-go]')].map(b => b.dataset.go).join() === navItems().map(x => x[0]).join()));
    ok('phone: no pop-out menu and no panels', await P.p.evaluate(() => !document.getElementById('pmenu') && getComputedStyle(document.getElementById('pops')).display === 'none' && document.documentElement.classList.contains('is-phone')));
    await P.ctx.close();
    await shot(p, 'end');
    await B.ctx.close(); await A.ctx.close();
  } catch (e) { fails++; console.log('FAIL threw', e && e.stack || e); }
  ok('no page errors (tabs, panels and windows)', !errs.length, errs);
  console.log(passes + ' passed, ' + fails + ' failed'); await browser.close(); await mf.dispose(); process.exit(fails ? 1 : 0);
})();
