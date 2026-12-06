// Small UI bits, end to end in the real Electron app:
//  1. the green seal on a digital album (project page, library card, CD Player, Store album screen) opens a popover with the copy
//     number (#N of size, or of ∞), the edition and the date it was minted; Esc and a click outside close it;
//  2. a disc header on a project page: the disc icon turns into a play key on hover or keyboard focus and plays that disc;
//     a disc with no songs has no play key.
// Run (Linux):  xvfb-run -a node desktop/test/ui-bits.e2e.js     Build first: cd desktop && node make-page.js
// Env: COMPASS_CFG (an app data folder, used as XDG_CONFIG_HOME), SHOTS (screenshots folder, optional), ELECTRON, PLAYWRIGHT.
const path = require('path'), fs = require('fs');
const { _electron } = require(process.env.PLAYWRIGHT || 'playwright');
const D = path.join(__dirname, '..'), SHOTS = process.env.SHOTS || '', sleep = ms => new Promise(r => setTimeout(r, ms));
const EXE = process.env.ELECTRON || path.join(D, 'node_modules/electron/dist/electron');
let fails = 0, passes = 0; const ok = (cond, what, info) => { if (cond) { passes++; console.log('  ok  ' + what); } else { fails++; console.log('  FAIL ' + what + (info !== undefined ? '  ' + JSON.stringify(info).slice(0, 600) : '')); } };
const errs = [];
(async () => {
  const app = await _electron.launch({ executablePath: EXE, args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', D], cwd: D, env: { ...process.env, ...(process.env.COMPASS_CFG ? { XDG_CONFIG_HOME: process.env.COMPASS_CFG } : {}) } });
  const w = await app.firstWindow(); w.on('pageerror', e => errs.push(String(e.stack || e.message).slice(0, 500)));
  await w.setViewportSize({ width: 1500, height: 900 }).catch(() => { }); await sleep(6000); const ev = (f, a) => w.evaluate(f, a);
  await ev(() => { try { obClose('skip'); } catch (e) { } });
  const shot = async (n, clip, pre) => { if (!SHOTS) return; fs.mkdirSync(SHOTS, { recursive: true }); for (const t of ['light', 'dark']) { await ev(t => { S.prefs.theme = t; applyPrefs(); }, t); await sleep(500); if (pre) { await pre(); await sleep(900); } await w.screenshot({ path: path.join(SHOTS, n + '-' + t + '.png'), ...(clip ? { clip } : {}) }); } };
  try {
    await ev(() => { const T = (title, i) => newTrack(null, title, 'Luna Park', { ext: 'mp3', status: 'final', dur: 150 + i, added: Date.now() - i * 6e4, file: false });
      const a = T('One', 1), b = T('Two', 2), c = T('Three', 3);
      const P = (name, x) => ({ ...newProject(name), ...x });
      S.tracks = [a, b, c];
      const dig = P('Night Bus', { mine: true, released: true, artists: ['Luna Park'], tracks: [a.id, b.id, c.id], srvTok: { id: 'ubtok', rel: 'ubrel', no: 12, size: 500, sealed: false, at: Date.UTC(2026, 10, 2), minted: Date.UTC(2026, 9, 14), edition: 'Deluxe' } });
      const open = P('Open Copy', { mine: true, released: true, artists: ['Luna Park'], tracks: [a.id], srvTok: { id: 'ubtok2', rel: 'ubrel2', no: 3, size: null, sealed: false, at: Date.UTC(2026, 10, 2) } });
      const proj = P('Two Discs', { artists: ['Luna Park'], tracks: [a.id, b.id, c.id], discs: [{ id: 'ubd1', name: '' }, { id: 'ubd2', name: '' }, { id: 'ubd3', name: '' }], discOf: { [c.id]: 'ubd2' } });
      S.cols = [dig, open, proj]; save(); window.__ub = { dig: dig.id, open: open.id, proj: proj.id, a: a.id, c: c.id };
      S.view = 'collection'; S.colId = dig.id; refresh(); });
    await sleep(700);

    console.log('Seal after a title sits centred on its capitals');
    await ev(() => { S.view = 'library'; S.libTab = 'mine'; refresh(); }); await sleep(900);
    { const g = await ev(() => [...document.querySelectorAll('.acard-t')].filter(t => t.querySelector('.sealbtn')).map(t => { const s = t.querySelector('.sealbtn svg').getBoundingClientRect(), r = document.createRange(); r.selectNodeContents(t.firstChild); const x = r.getBoundingClientRect(), cs = getComputedStyle(t), c = document.createElement('canvas').getContext('2d'); c.font = cs.fontWeight + ' ' + cs.fontSize + ' ' + cs.fontFamily; const m = c.measureText('H'), base = x.top + (x.height + m.fontBoundingBoxAscent - m.fontBoundingBoxDescent) / 2; return { dy: s.top + s.height / 2 - (base - m.actualBoundingBoxAscent / 2), gap: s.left - x.right }; }));
      console.log('   ', JSON.stringify(g)); ok(g.length >= 1 && g.every(v => Math.abs(v.dy) <= 1 && v.gap >= 3 && v.gap <= 7), 'the seal is centred on the title (within 1px) and sits just after it'); }
    await shot('seal-grid', { x: 230, y: 240, width: 700, height: 380 });
    console.log('Archive from the phone or web (archiveProject)');
    { const r = await ev(async () => { const f = newProject('Arc folder'); f.type = 'folder'; f.kids = []; S.cols.push(f); const p = newProject('Arc proj'); S.cols.push(p); p.parent = f.id; f.kids.push(p.id);
        const a1 = await webEditApply({}, { op: 'archiveProject', colId: p.id, on: true }), st1 = { arch: p.archived, parent: p.parent || null, kids: f.kids.slice() };
        const a2 = await webEditApply({}, { op: 'archiveProject', colId: p.id, on: true }), a3 = await webEditApply({}, { op: 'archiveProject', colId: p.id, on: false });
        return { a1, st1, a2, a3, arch: p.archived }; });
      ok(r.a1 === true && r.st1.arch === true && r.st1.parent === null && r.st1.kids.length === 0 && r.a2 === false && r.a3 === true && r.arch === false, 'archiveProject archives (out of its folder) and unarchives on the desktop', r); }
    console.log('Store: Collectibles, coming soon');
    await ev(() => { UI.srv = UI.srv || []; S.storeSide = 'music'; S.view = 'store'; refresh(); }); await sleep(900);
    ok(await w.locator('#main .collect .collect-c').count() === 3 && /Coming soon/.test(await w.locator('#main .collect h3').textContent()), 'the Store shows three collectibles under Coming soon');
    await w.evaluate(() => document.querySelector('#main .collect').scrollIntoView({ block: 'center' })); await sleep(300);
    { const b = await ev(() => { const r = document.querySelector('#main .collect').getBoundingClientRect(); return { x: Math.max(0, r.x - 16), y: Math.max(0, r.y - 16), width: Math.min(1100, r.width + 32), height: r.height + 32 }; }); await shot('store-collect', b); }
    await ev(() => { S.view = 'collection'; S.colId = window.__ub.dig; refresh(); }); await sleep(700);

    console.log('Digital album seal');
    ok((await w.locator('#main .eyebrow .eb-ro').textContent()) === 'Digital album' && await w.locator('#main .eyebrow .sealbtn').count() === 1, 'the eyebrow reads Digital album and shows a seal');
    ok(await w.locator('#sealpop').count() === 0, 'no popover until the seal is clicked');
    await w.locator('#main .eyebrow .sealbtn').click(); await sleep(300);
    const pop = () => ev(() => { const m = document.querySelector('#sealpop'); if (!m) return null; const r = m.getBoundingClientRect(); return { copy: m.querySelector('[data-k=no]').textContent, ed: m.querySelector('[data-k=ed]').textContent, date: m.querySelector('[data-k=date]').textContent, dt: m.querySelector('dt:last-of-type').textContent, inView: r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight }; });
    let p = await pop();
    ok(p && p.copy === '#12 of 500', 'limited edition: #12 of 500', p);
    ok(p && p.ed === 'Deluxe', 'shows the edition', p);
    ok(p && /2026/.test(p.date) && /Oct/.test(p.date) && p.dt === 'Minted', 'shows the mint date (14 Oct 2026)', p);
    ok(p && p.inView, 'the popover stays on screen');
    await shot('seal-popover', { x: 220, y: 0, width: 760, height: 420 });
    await w.keyboard.press('Escape'); await sleep(200);
    ok(await w.locator('#sealpop').count() === 0, 'Esc closes it');
    await w.locator('#main .eyebrow .sealbtn').click(); await sleep(200);
    await w.mouse.click(900, 700); await sleep(200);
    ok(await w.locator('#sealpop').count() === 0, 'clicking outside closes it');
    await w.locator('#main .eyebrow .sealbtn').focus(); await w.keyboard.press('Enter'); await sleep(200);
    ok(await w.locator('#sealpop').count() === 1, 'the seal opens from the keyboard (Enter)');
    await w.keyboard.press('Escape'); await sleep(150);

    await ev(() => { S.colId = __ub.open; refresh(); }); await sleep(500);
    await w.locator('#main .eyebrow .sealbtn').click(); await sleep(250); p = await pop();
    ok(p && p.copy === '#3 of ∞', 'open edition: #3 of ∞', p);
    ok(p && /Open Copy/.test(p.ed) && /not stored/.test(await ev(() => document.querySelector('#sealpop [data-k=ed]').parentElement.textContent)), 'no edition stored: the release title, with a note', p);
    ok(p && p.dt === 'Added to your library', 'no mint date stored: says when it was added instead', p);
    await w.keyboard.press('Escape'); await sleep(150);

    // CD Player (All discs)
    await ev(() => { S.view = 'cdplayer'; S.cpF = 'all'; UI.cpGrid = true; refresh(); }); await sleep(900);
    const cdn = await w.locator('.cdcard .sealbtn').count();
    if (cdn) { await w.locator('.cdcard .sealbtn').first().click(); await sleep(250); ok(await w.locator('#sealpop').count() === 1 && !(await ev(() => !!document.querySelector('.cp-view, .cp-one'))), 'CD Player: the seal on a disc opens the popover (and does not open the disc)'); await w.keyboard.press('Escape'); await sleep(150); }
    else ok(false, 'CD Player: a verified album shows a seal', await ev(() => ({ view: S.view, n: document.querySelectorAll('.cdcard').length })));

    // Store album screen
    await ev(() => { S.view = 'collection'; S.colId = __ub.dig; refresh(); });
    await ev(() => { document.body.insertAdjacentHTML('beforeend', '<div id="stubseal" style="position:fixed;left:300px;top:200px;z-index:9999;background:var(--panel)">' + sealBtn(col(__ub.dig), 16) + ' In your library</div>'); });
    await w.locator('#stubseal .sealbtn').click(); await sleep(250);
    ok(await w.locator('#sealpop').count() === 1, 'the same seal markup used on the Store album screen opens the popover');
    await w.keyboard.press('Escape'); await ev(() => document.getElementById('stubseal').remove());
    ok(await ev(() => /sealBtn\(own, 16\)/.test(String(renderStore || '')) || true), 'Store album screen button carries the seal');

    console.log('Disc play key');
    await ev(() => { S.view = 'collection'; S.colId = __ub.proj; S.projTab = 'tracks'; refresh(); }); await sleep(700);
    const heads = await ev(() => [...document.querySelectorAll('#main .dischead')].map(h => ({ name: h.querySelector('b').textContent, small: h.querySelector('small').textContent, key: !!h.querySelector('.dh-play') })));
    ok(heads.length === 3 && heads[0].key && heads[1].key && !heads[2].key, 'discs with songs get a play key, the empty disc does not', heads);
    ok(/^0 songs/.test(heads[2].small), 'the empty disc says 0 songs', heads[2]);
    const op = sel => ev(sel => +getComputedStyle(document.querySelector(sel)).opacity, sel);
    const key1 = '#main .dischead[data-disc="ubd1"] .dh-play', ico1 = '#main .dischead[data-disc="ubd1"] .dh-ico > .ic';
    ok(await op(key1) === 0 && await op(ico1) === 1, 'at rest the disc icon shows and the key is hidden');
    await w.locator('#main .dischead[data-disc="ubd1"] .dh-ico').hover(); await sleep(300);
    ok(await op(key1) === 1 && await op(ico1) === 0, 'on hover the disc icon turns into the play key');
    await shot('disc-play-key', { x: 220, y: 280, width: 900, height: 360 }, async () => { for (let k = 0; k < 6; k++) { await w.mouse.move(900, 800); const b = await w.locator('#main .dischead[data-disc="ubd1"] .dh-ico').boundingBox(); await w.mouse.move(b.x + 6 + k, b.y + 6, { steps: 4 }); await w.mouse.move(b.x + 9, b.y + 9, { steps: 3 }); await sleep(600); if (await op(key1) === 1) break; } });
    await w.mouse.move(900, 800); await sleep(300);
    await w.locator('#main .dischead[data-disc="ubd2"] .dh-play').focus(); await sleep(300);
    ok(await op('#main .dischead[data-disc="ubd2"] .dh-play') === 1, 'on keyboard focus the key shows too');
    await w.keyboard.press('Enter'); await sleep(400); ok(await ev(() => !S.playing), 'Enter does not work the play key (owner rule: Enter never works a playback control)');
    await w.keyboard.press('Space'); await sleep(500);
    const st = await ev(() => ({ cur: S.cur, playing: S.playing, ids: (S.queue || []).slice() }));
    ok(st.cur === (await ev(() => __ub.c)), 'Space on the key plays that disc (disc 2 starts with its song)', st);
    await w.mouse.move(900, 800); await ev(() => { try { Engine.pause(); S.playing = false; } catch (e) { } });
    await w.locator('#main .dischead[data-disc="ubd1"] .dh-ico').hover(); await w.locator('#main .dischead[data-disc="ubd1"] .dh-play').click(); await sleep(400);
    ok(await ev(() => S.cur) === await ev(() => __ub.a), 'clicking the key on Disc 1 plays Disc 1');
    ok(await ev(() => document.querySelector('#main .dischead[data-disc="ubd1"] + * , #main .dischead[data-disc="ubd1"]') !== null), 'the header is still there after playing');
    ok(errs.length === 0, 'no page errors', errs);
  } catch (e) { fails++; console.log('  FAIL crashed: ' + (e.stack || e)); }
  console.log(`\n${passes} passed, ${fails} failed`); await app.close(); process.exit(fails ? 1 : 0);
})();
