// Content Drawer: File Explorer controls (bh-drawer-explorer), end to end in the real Electron app.
// Covers: click / Ctrl+click / Shift+click selection, Ctrl+A, Esc (clears first, then closes), the drag selection box (plain and Ctrl) and its colour (black in
// light mode, red in dark mode, solid border + faint fill, from the one --selbox variable), arrows / Shift+arrows / Home / End, Ctrl+C / X / V (a linked light copy,
// a move, a folder move), Delete on a whole selection, Backspace and Alt+Up (parent folder), F5, Ctrl+Shift+N (and its plan gate), right-click on a selection,
// the "N items selected" footer, and the Details view.
// Run (Linux):  xvfb-run -a node desktop/test/drawer-explorer.e2e.js
// Env: ELECTRON, PLAYWRIGHT, SHOTS (optional folder: saves the selection box in dark and light). Build first: cd desktop && node make-page.js
const path = require('path'), fs = require('fs');
const { _electron } = require(process.env.PLAYWRIGHT || 'playwright');
const D = path.join(__dirname, '..'), sleep = ms => new Promise(r => setTimeout(r, ms)), SHOTS = process.env.SHOTS;
const EXE = process.env.ELECTRON || path.join(D, 'node_modules/electron/dist/electron');
let fails = 0, passes = 0; const ok = (cond, what, info) => { if (cond) { passes++; console.log('  ok  ' + what); } else { fails++; console.log('  FAIL ' + what + (info !== undefined ? '  ' + JSON.stringify(info).slice(0, 700) : '')); } };

(async () => {
  const app = await _electron.launch({ executablePath: EXE, args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', D], cwd: D, env: { ...process.env, XDG_CONFIG_HOME: process.env.COMPASS_CFG || fs.mkdtempSync(path.join(require('os').tmpdir(), 'mt-cfg-')) } });
  app.process().on('exit', (c, s) => console.log('   APP EXIT', c, s)); const w = await app.firstWindow(), errs = []; w.on('pageerror', e => errs.push(String(e.stack || e.message).slice(0, 400)));
  await w.setViewportSize({ width: 1500, height: 950 }).catch(() => { }); await sleep(6000);
  const ev = (f, a) => w.evaluate(f, a), K = w.keyboard, M = w.mouse;
  const names = () => ev(() => [...document.querySelectorAll('#cdrgrid .cdr-a .cdr-n')].map(e => e.textContent));
  const selNames = () => ev(() => [...document.querySelectorAll('#cdrgrid .cdr-a.cdr-sel .cdr-n')].map(e => e.textContent));
  const go = async loc => { await ev(l => drwGo(l), loc); await sleep(300); };
  const toasts = () => ev(() => window.__t.slice());
  const tile = name => w.locator('#cdrgrid .cdr-a', { has: w.locator('.cdr-n', { hasText: new RegExp('^' + name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$') }) });
  const nth = i => w.locator('#cdrgrid .cdr-a').nth(i);
  const menuItems = () => ev(() => [...document.querySelectorAll('#ctx .ctx-i, #ctx .ctx-h')].map(e => { const c = e.cloneNode(true); c.querySelectorAll('kbd').forEach(k => k.remove()); return c.textContent.trim().replace(/\s+/g, ' '); }));
  const foot = () => ev(() => document.querySelector('#cdrfoot').textContent.replace(/\s+/g, ' ').trim());
  const focusTile = () => ev(() => { const a = document.activeElement; return a && a.classList.contains('cdr-a') ? a.querySelector('.cdr-n').textContent : a ? a.id || a.tagName : null; });
  const ups = cid => ev(c => drwOf(col(c)).ups.map(u => ({ name: u.name, src: u.src, lk: u.lk || null, f: (drwOf(col(c)).items[u.src] || {}).f || null })), cid);
  const rect = i => ev(i => { const r = document.querySelectorAll('#cdrgrid .cdr-a')[i].getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom }; }, i);
  const boxStyle = () => ev(() => { const b = document.querySelector('.dg-marq'); if (!b) return null; const s = getComputedStyle(b); return { color: s.borderTopColor, style: s.borderTopStyle, width: s.borderTopWidth, bg: s.backgroundColor, pos: s.position }; });
  const touching = (b) => ev(b => [...document.querySelectorAll('#cdrgrid .cdr-a')].filter(t => { const r = t.getBoundingClientRect(); return r.right > b.l && r.left < b.r && r.bottom > b.t && r.top < b.b; }).map(t => t.querySelector('.cdr-n').textContent), b);
  /* a point of empty grid space: beside the last tile of a part-filled last row, or under the tiles */
  const blank = () => ev(() => { const g = document.querySelector('#cdrgrid'), gr = g.getBoundingClientRect(), t = [...g.querySelectorAll('.cdr-a')], last = t[t.length - 1], lr = last.getBoundingClientRect(), right = gr.left + g.clientWidth - 8;
    if (lr.right + 24 < right) return { x: lr.right + 20, y: lr.top + 14 }; if (lr.bottom + 20 < gr.top + g.clientHeight) return { x: gr.left + 14, y: lr.bottom + 14 }; return null; });
  const foc = () => ev(() => document.querySelector('#psdrawer').focus({ preventScroll: true }));
  const confirm = async () => { await sleep(300); await w.locator('#modal [data-act="confirm-ok"]').click(); await sleep(500); };
  try {
    await ev(() => { try { obClose('skip'); } catch (e) { } S.prefs.theme = 'dark'; S.prefs.skin = 'crystal'; S.prefs.dwPlace = 'side'; S.prefs.island = false; delete S.prefs.dwIsl; S.cd.lock = false; delete S.cd.drawerView; delete S.plan; applyPrefs();
      window.__t = []; const t0 = window.toast; window.toast = m => { window.__t.push(String(m)); return t0(m); }; });
    const P = await ev(async () => { const A = newProject('Night Drive'); S.cols.push(A);
      A.drawer = { v: 1, at: 1, folders: [{ id: 'st', name: 'Stems', p: null }, { id: 'mx', name: 'Mixes', p: null }, { id: 'sb', name: 'Sub', p: 'st' }], items: {}, ups: [] };
      const f = n => new File([n], n, { type: 'application/octet-stream' }), src = {};
      for (let i = 1; i <= 15; i++) src['s' + i] = await drwAddFile(A, 'st', f('s' + i + '.fxp'), 's' + i + '.fxp', null, true);
      src.m1 = await drwAddFile(A, 'mx', f('m1.fxp'), 'm1.fxp', null, true); save(); return { A: A.id, src }; });
    const A = P.A, ST = A + '/st', MX = A + '/mx', SB = A + '/sb';
    await ev(() => { S.view = 'library'; S.libTab = 'albums'; refresh(); }); await sleep(500);
    await K.press('Control+Space'); await sleep(700); await go(ST);
    ok(await ev(() => drwOpenNow()), 'the drawer opens'); const all = await names();
    ok(all.length === 16 && all.includes('Sub'), 'Stems shows the Sub folder and 15 files', all);

    console.log('Click, Ctrl+click, Shift+click');
    await nth(2).click(); await sleep(150);
    ok((await selNames()).join() === all[2], 'a click selects just that item', await selNames());
    await nth(4).click(); await sleep(150);
    ok((await selNames()).join() === all[4], 'clicking another item moves the selection', await selNames());
    await nth(1).click({ modifiers: ['Control'] }); await sleep(150);
    ok((await selNames()).sort().join() === [all[1], all[4]].sort().join(), 'Ctrl+click adds an item', await selNames());
    ok(/2 items selected/.test(await foot()), 'the footer says 2 items selected', await foot());
    await nth(4).click({ modifiers: ['Control'] }); await sleep(150);
    ok((await selNames()).join() === all[1], 'Ctrl+click on a selected item takes it out', await selNames());
    await nth(2).click(); await nth(5).click({ modifiers: ['Shift'] }); await sleep(150);
    ok((await selNames()).join() === all.slice(2, 6).join(), 'Shift+click selects the range', await selNames());
    ok(/4 items selected/.test(await foot()), 'the footer says 4 items selected', await foot());
    await nth(3).click({ modifiers: ['Shift'] }); await sleep(150);
    ok((await selNames()).join() === all.slice(2, 4).join(), 'a second Shift+click re-ranges from the same start', await selNames());
    await nth(8).click({ modifiers: ['Control', 'Shift'] }); await sleep(150);
    ok((await selNames()).length === 7, 'Ctrl+Shift+click adds a range to the selection', await selNames());

    console.log('Ctrl+A, Esc');
    await K.press('Control+a'); await sleep(150);
    ok((await selNames()).length === 16, 'Ctrl+A selects everything', (await selNames()).length);
    ok(/16 items selected/.test(await foot()), 'the footer says 16 items selected', await foot());
    await K.press('Escape'); await sleep(200);
    ok((await selNames()).length === 0 && await ev(() => drwOpenNow()), 'Esc clears the selection and the drawer stays open');
    ok(/16 items/.test(await foot()) && !/selected/.test(await foot()), 'the footer shows the item count again', await foot());
    await K.press('Escape'); await sleep(300);
    ok(await ev(() => !drwOpenNow()), 'Esc with nothing selected closes the drawer');
    await K.press('Control+Space'); await sleep(600); await go(ST);

    console.log('Selection box');
    for (const tone of ['dark', 'light']) {
      await ev(t => { S.prefs.theme = t; applyPrefs(); }, tone); await sleep(300);
      const css = await ev(() => { const s = getComputedStyle(document.documentElement); return { v: s.getPropertyValue('--selbox').trim(), f: s.getPropertyValue('--selbox-fill').trim() }; });
      ok(css.v === (tone === 'dark' ? '#ff2a2a' : '#000000'), `${tone} mode: --selbox is ${tone === 'dark' ? 'red' : 'black'}`, css);
      await ev(() => { const g = document.querySelector('#cdrgrid'); g.scrollTop = g.scrollHeight; }); await sleep(150);
      const n = await ev(() => document.querySelectorAll('#cdrgrid .cdr-a').length), cols = await ev(() => { const t = [...document.querySelectorAll('#cdrgrid .cdr-a')], y = t[0].getBoundingClientRect().top; return t.filter(x => Math.abs(x.getBoundingClientRect().top - y) < 3).length; });
      if (tone === 'dark') ok(cols >= 2 && n % cols !== 0 || n / cols > 1, `the grid has ${cols} columns and ${n} items`, { cols, n });
      let b = await blank();
      if (!b) { console.log('  note: no blank space found for the box'); continue; }
      const last = n - 1, lr = await rect(last), tgt = await rect(Math.max(0, last - cols - 1));
      await M.move(b.x, b.y); await M.down(); await M.move(b.x - 30, b.y - 30, { steps: 4 }); await M.move(tgt.l + 8, tgt.t + 8, { steps: 8 }); await sleep(200);
      const bs = await boxStyle();
      ok(bs && bs.style === 'solid' && parseFloat(bs.width) >= 1 && parseFloat(bs.width) <= 1.5 && bs.pos === 'fixed', `${tone} mode: the box has a solid 1 to 1.5px border`, bs);
      ok(bs && bs.color === (tone === 'dark' ? 'rgb(255, 42, 42)' : 'rgb(0, 0, 0)'), `${tone} mode: the box border is ${tone === 'dark' ? 'red' : 'black'}`, bs);
      ok(bs && /^rgba\((255, 42, 42|0, 0, 0), 0?\.\d+\)$/.test(bs.bg), `${tone} mode: the box fill is a faint tint of the same colour`, bs);
      const bb = await ev(() => { const r = document.querySelector('.dg-marq').getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom }; });
      const want = (await touching(bb)).sort(); await sleep(100);
      ok(want.length > 1 && (await selNames()).sort().join() === want.join(), `${tone} mode: dragging a box selects exactly the items it touches (${want.length})`, { want, got: await selNames() });
      if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await w.screenshot({ path: path.join(SHOTS, 'selbox-' + tone + '.png') }); }
      await M.up(); await sleep(200);
      ok(await ev(() => !document.querySelector('.dg-marq')), `${tone} mode: the box goes away on release`);
      ok((await selNames()).sort().join() === want.join() && /items selected/.test(await foot()), 'the items stay selected after the drag', await foot());
      if (tone === 'dark') {
        /* Ctrl+drag adds to the selection */
        await nth(0).click(); const first = (await selNames())[0]; b = await blank(); const t2 = await rect(last - 1);
        await M.move(b.x, b.y); await M.down({}); await K.down('Control'); await M.move(t2.l + 6, t2.t + 6, { steps: 8 }); await M.up(); await K.up('Control'); await sleep(200);
        const sn = await selNames(); ok(sn.includes(first) && sn.length > 1, 'Ctrl+drag adds the box to what was selected', sn);
      }
    }
    /* a click on empty space lets go of the selection */
    { await sleep(450); await nth(0).click(); await sleep(250); await ev(() => { const g = document.querySelector('#cdrgrid'); g.scrollTop = g.scrollHeight; }); await sleep(150); const b = await blank(); await M.click(b.x, b.y); await sleep(250); ok((await selNames()).length === 0, "a click on empty space clears the selection", await selNames()); }
    await ev(() => { S.prefs.theme = 'dark'; applyPrefs(); });
    ok(await ev(() => /--selbox/.test([...document.styleSheets].flatMap(s => { try { return [...s.cssRules].map(r => r.cssText); } catch (e) { return []; } }).join(''))), 'the colour lives in the --selbox variable');
    ok(await ev(() => { const r = [...document.styleSheets].flatMap(s => { try { return [...s.cssRules]; } catch (e) { return []; } }).find(r => r.selectorText === '.dg-marq'); return !!r && /var\(--selbox\)/.test(r.cssText) && /var\(--selbox-fill\)/.test(r.cssText); }), 'the Library and track list box uses the same variable');

    console.log('Arrow keys');
    await go(ST); await nth(5).click(); await sleep(150);
    const cols = await ev(() => { const t = [...document.querySelectorAll('#cdrgrid .cdr-a')], y = t[0].getBoundingClientRect().top; return t.filter(x => Math.abs(x.getBoundingClientRect().top - y) < 3).length; });
    await K.press('ArrowRight'); await sleep(150);
    ok((await selNames()).join() === all[6] && await focusTile() === all[6], 'ArrowRight moves the selection and the focus', [await selNames(), await focusTile()]);
    await K.press('ArrowLeft'); await sleep(100); ok((await selNames()).join() === all[5], 'ArrowLeft goes back', await selNames());
    await K.press('ArrowDown'); await sleep(150);
    ok((await selNames()).join() === all[5 + cols], 'ArrowDown moves one row down', [await selNames(), cols]);
    await K.press('ArrowUp'); await sleep(150); ok((await selNames()).join() === all[5], 'ArrowUp moves one row up', await selNames());
    await K.press('Shift+ArrowRight'); await K.press('Shift+ArrowRight'); await sleep(150);
    ok((await selNames()).join() === all.slice(5, 8).join(), 'Shift+ArrowRight extends the selection', await selNames());
    await K.press('Shift+ArrowLeft'); await sleep(150); ok((await selNames()).join() === all.slice(5, 7).join(), 'Shift+ArrowLeft shrinks it', await selNames());
    await K.press('Home'); await sleep(150); ok((await selNames()).join() === all[0], 'Home selects the first item', await selNames());
    await K.press('End'); await sleep(150); ok((await selNames()).join() === all[all.length - 1], 'End selects the last item', await selNames());
    await K.press('Shift+Home'); await sleep(150); ok((await selNames()).length === all.length, 'Shift+Home selects back to the first', (await selNames()).length);
    await K.press('Control+ArrowLeft'); await sleep(100); ok((await selNames()).length === all.length, 'Ctrl+arrow moves only the focus', (await selNames()).length);

    console.log('Copy, cut and paste');
    const n0 = (await ups(A)).length;
    await tile('s1.fxp').click(); await K.press('Control+c'); await sleep(200);
    ok((await toasts()).some(t => /1 item copied/.test(t)), 'Ctrl+C copies', await toasts());
    await go(MX); await K.press('Control+v'); await sleep(600);
    let u = await ups(A);
    ok(u.length === n0 + 1 && (await names()).includes('s1.fxp') && (await names()).includes('m1.fxp'), 'Ctrl+V pastes a copy into Mixes', await names());
    ok(u.filter(x => x.name === 's1.fxp').length === 2 && u.filter(x => x.name === 's1.fxp').some(x => x.lk), 'it is a linked light copy (nothing new stored), the original stays', u.filter(x => x.name === 's1.fxp'));
    await tile('s1.fxp').click(); await K.press('Control+c'); await K.press('Control+v'); await sleep(600);
    ok((await names()).includes('s1.fxp - Copy'), 'pasting into the same folder makes “name - Copy”', await names());
    await tile('s1.fxp - Copy').click(); await tile('m1.fxp').click({ modifiers: ['Control'] }); await K.press('Control+x'); await sleep(200);
    ok(await ev(() => document.querySelectorAll('#cdrgrid .cdr-a.cdr-cut').length === 2), 'Ctrl+X dims the cut items', await ev(() => document.querySelectorAll('#cdrgrid .cdr-cut').length));
    await go(ST); await K.press('Control+v'); await sleep(600);
    u = await ups(A);
    ok((await names()).includes('m1.fxp') && (await names()).includes('s1.fxp - Copy') && u.length === n0 + 2, 'Ctrl+V after Ctrl+X moves them into Stems', await names());
    await go(MX); ok(!(await names()).includes('m1.fxp') && !(await names()).includes('s1.fxp - Copy'), 'and they are gone from Mixes', await names());
    await go(ST); await tile('Sub').click(); await K.press('Control+x'); await go(MX); await K.press('Control+v'); await sleep(500);
    ok((await names()).includes('Sub') && (await ev(a => drwOf(col(a)).folders.find(f => f.id === 'sb').p, A)) === 'mx', 'a folder can be cut and pasted into another folder', await names());
    await tile('s1.fxp').click(); await K.press('Control+c'); await tile('Sub').click(); await K.press('Control+v'); await sleep(500);
    ok((await ev(a => drwOf(col(a)).ups.filter(x => x.name === 's1.fxp').map(x => (drwOf(col(a)).items[x.src] || {}).f), A)).includes('sb'), 'with a folder selected, Ctrl+V pastes into that folder', await ev(a => drwOf(col(a)).ups.filter(x => x.name === 's1.fxp').map(x => (drwOf(col(a)).items[x.src] || {}).f), A));

    console.log('Delete on a selection');
    await go(ST); const before = await names(), nU = (await ups(A)).length;
    await nth(1).click(); await nth(2).click({ modifiers: ['Control'] }); await nth(3).click({ modifiers: ['Control'] }); await K.press('Delete'); await sleep(400);
    ok(await ev(() => /Delete 3 items\?/.test(document.querySelector('#modal').innerText)), 'Delete asks once for the whole selection', await ev(() => document.querySelector('#modal') && document.querySelector('#modal').innerText));
    await confirm();
    const after = await names();
    ok(after.length === before.length - 3 && !after.includes(before[1]) && !after.includes(before[3]) && (await ups(A)).length === nU - 3, 'all three are deleted', after);
    ok((await toasts()).some(t => /Deleted 3 items/.test(t)), 'it says so', await toasts());
    await K.press('ArrowRight'); await sleep(100); ok(await focusTile() !== null, 'the keyboard still works after the grid repaints', await focusTile());

    console.log('Right-click on a selection');
    await nth(1).click(); await nth(2).click({ modifiers: ['Control'] }); await nth(3).click({ modifiers: ['Control'] });
    await nth(2).click({ button: 'right' }); await sleep(300);
    const mi = await menuItems();
    ok(await ev(() => /^3 items selected/i.test(document.querySelector('#ctx').innerText.trim())) && mi.includes('Send 3 files to…') && mi.includes('Cut') && mi.includes('Copy') && mi.includes('Delete'), 'the menu acts on all 3 selected items', mi);
    ok((await selNames()).length === 3, 'and the selection stays', await selNames());
    await w.locator('#ctx .ctx-i', { hasText: /^Send 3 files to…/ }).click(); await sleep(400);
    ok(await ev(() => /^3 files/.test(document.querySelector('#modal .cov-body p').textContent.trim())), 'Send to… takes all 3', await ev(() => document.querySelector('#modal .cov-body p').textContent));
    await ev(() => closeModal()); await sleep(200);
    await nth(2).click({ button: 'right' }); await sleep(300); await w.locator('#ctx .ctx-i', { hasText: /^Delete/ }).click(); await sleep(400);
    ok(await ev(() => /Delete 3 items\?/.test(document.querySelector('#modal').innerText)), 'Delete in the menu deletes all 3', 0);
    await ev(() => closeModal()); await sleep(200);

    console.log('Parent folder, refresh, new folder');
    await go(SB); await foc(); await K.press('Backspace'); await sleep(300);
    ok(await ev(() => DRW.loc) === MX, 'Backspace opens the parent folder', await ev(() => DRW.loc));
    await K.press('Alt+ArrowUp'); await sleep(300);
    ok(await ev(() => drwParse(DRW.loc).fid || null) === null && await ev(() => drwParse(DRW.loc).kind || null) !== null || await ev(() => DRW.loc) !== MX, 'Alt+Up goes up again', await ev(() => DRW.loc));
    await go(ST); await foc(); await ev(() => { window.__t.length = 0; }); await K.press('F5'); await sleep(300);
    ok((await toasts()).includes('Refreshed') && await ev(() => drwOpenNow()), 'F5 refreshes (and does not reload the window)', await toasts());
    const fo = await ev(a => drwOf(col(a)).folders.length, A);
    await K.press('Control+Shift+n'); await sleep(500);
    ok(await ev(a => drwOf(col(a)).folders.length, A) === fo + 1 && await ev(() => !!document.querySelector('#cdrgrid input.cdr-ren')), 'Ctrl+Shift+N makes a new folder and starts renaming it', await ev(a => drwOf(col(a)).folders.length, A));
    await K.press('Enter'); await sleep(400);
    await ev(() => { S.plan = { uid: 'x', tier: 'free', sync: false }; }); await ev(() => { window.__t.length = 0; });
    await tile('s5.fxp').click(); await K.press('Control+Shift+n'); await sleep(400);
    ok(await ev(a => drwOf(col(a)).folders.length, A) === fo + 1 && (await toasts()).some(t => /Artist plan/.test(t)), 'on a free plan Ctrl+Shift+N is gated like the New Folder menu item', await toasts());
    await ev(() => { delete S.plan; });

    console.log('Details view');
    await go(ST); await w.locator('#cdrview').click(); await sleep(300);
    ok(await ev(() => document.querySelector('#cdrgrid').classList.contains('cdr-det') && !!document.querySelector('#cdrgrid .cdr-dh') && S.cd.drawerView === 'list'), 'the view button switches to Details (a header and a row per item)');
    const rows = await ev(() => [...document.querySelectorAll('#cdrgrid .cdr-a')].slice(0, 3).map(t => { const r = t.getBoundingClientRect(); return { l: Math.round(r.left), t: Math.round(r.top), h: Math.round(r.height), fd: getComputedStyle(t).flexDirection }; }));
    ok(rows.every(r => r.fd === 'row' && r.l === rows[0].l) && rows[1].t > rows[0].t && rows[1].t < rows[0].t + 60, 'items are single rows under each other', rows);
    await nth(2).click(); await K.press('ArrowDown'); await sleep(150);
    ok((await selNames()).length === 1 && (await selNames())[0] === (await names())[3], 'arrows move down the rows', await selNames());
    await nth(1).click(); await nth(4).click({ modifiers: ['Shift'] }); ok((await selNames()).length === 4, 'Shift+click ranges in Details too', await selNames());
    if (SHOTS) await w.screenshot({ path: path.join(SHOTS, 'details.png') });
    await w.locator('#cdrview').click(); await sleep(300);
    ok(await ev(() => !document.querySelector('#cdrgrid').classList.contains('cdr-det') && !document.querySelector('#cdrgrid .cdr-dh')), 'and back to Large icons');

    ok(errs.length === 0, 'no page errors', errs);
  } catch (e) { fails++; console.log('  FAIL test crashed: ' + (e.stack || e)); }
  console.log(`\n${passes} passed, ${fails} failed`);
  await app.close().catch(() => { }); process.exit(fails ? 1 : 0);
})();
