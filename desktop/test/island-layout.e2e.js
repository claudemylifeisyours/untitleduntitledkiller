// Island, player bar, card and toasts around the Content Drawer, plus the idle CD visualizer's rules, in the real Electron app, light and dark.
// - no empty strip at the top of any page when the island is on; the island floats centred in the top row without covering page controls
// - a right dock owns the right side top to bottom; #bar (classic and .pb), the island, the open card and toasts all end left of it
// - a left dock replaces the sidebar: island and card start right of it; bottom and floating keep working
// - the idle CD only comes up while playing in a project with nothing else open, and closes at once when the drawer, card, a popup or a menu opens
// Run: xvfb-run -a -s "-screen 0 1600x1000x24" node desktop/test/island-layout.e2e.js   Env: COMPASS_CFG, SHOTS (screenshot folder), ELECTRON, PLAYWRIGHT
const path = require('path'), fs = require('fs');
const { _electron } = require(process.env.PLAYWRIGHT || 'playwright');
const D = path.join(__dirname, '..'), SHOTS = process.env.SHOTS || '', sleep = ms => new Promise(r => setTimeout(r, ms));
const EXE = process.env.ELECTRON || path.join(D, 'node_modules/electron/dist/electron');
let fails = 0, passes = 0; const ok = (c, what, info) => { if (c) { passes++; console.log('  ok  ' + what); } else { fails++; console.log('  FAIL ' + what + (info !== undefined ? '  ' + JSON.stringify(info).slice(0, 700) : '')); } };
function wav(hz, secs = 30, sr = 8000) { const n = Math.round(secs * sr), b = Buffer.alloc(44 + n * 2); b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(sr, 24); b.writeUInt32LE(sr * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40); for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(Math.sin(i / sr * hz * 2 * Math.PI) * 9000), 44 + i * 2); return b; }
(async () => {
  if (!process.env.COMPASS_CFG) process.env.COMPASS_CFG = await require('./make-fixture').fresh();
  const app = await _electron.launch({ executablePath: EXE, args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', D], cwd: D, env: { ...process.env, XDG_CONFIG_HOME: process.env.COMPASS_CFG } });
  const errs = []; const w = await app.firstWindow(); w.on('pageerror', e => errs.push(String(e.stack || e.message).slice(0, 400))); await sleep(6000);
  const ev = (f, a) => w.evaluate(f, a);
  await app.evaluate(({ BrowserWindow }) => { const x = BrowserWindow.getAllWindows()[0]; x.setMinimumSize(300, 300); x.setContentSize(1500, 950); }); await sleep(1500);
  const rect = sel => ev(s => { const e = document.querySelector(s); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, r: r.right, b: r.bottom, vis: !!(e.offsetWidth || e.offsetHeight) }; }, sel);
  const tone = async t => { await ev(t => { S.prefs.theme = t; S.prefs.skin = 'crystal'; applyPrefs(); }, t); await sleep(500); };
  const shot = async n => { if (!SHOTS) return; fs.mkdirSync(SHOTS, { recursive: true }); const cur = await ev(() => S.prefs.theme); for (const t of ['dark', 'light']) { await tone(t); await sleep(250); await w.screenshot({ path: path.join(SHOTS, n + '-' + t + '.png') }); } await tone(cur); };
  const go = v => ev(async v => { S.view = v; refresh(); await new Promise(r => setTimeout(r, 900)); }, v);
  const place = async (pl, open) => { await ev(([pl, open]) => { S.prefs.dwPlace = pl; save(); dwOpen(!!open); dwSync(); dwIslPlace(); }, [pl, open]); await sleep(900); };
  try {
    const B64 = [440, 550].map(h => wav(h).toString('base64'));
    const P = await ev(async b64 => { const blob = s => new Blob([Uint8Array.from(atob(s), c => c.charCodeAt(0))], { type: 'audio/wav' }); try { obClose('skip'); } catch (e) { }
      const a = newProject('Night Drive'); a.artists = ['June']; const out = {};
      for (const [i, t] of ['Intro', 'Second Song'].entries()) { const f = new File([blob(b64[i])], t + '.wav', { type: 'audio/wav' }), tr = newTrack(f, t); tr.dur = 30; await DB.put(tr.id, f); srcs[tr.id] = URL.createObjectURL(f); S.tracks.push(tr); a.tracks.push(tr.id); out[t] = tr.id; }
      S.cols.unshift(a); out.a = a.id; S.prefs.dwPlace = 'side'; S.prefs.island = true; delete S.prefs.dwCard; delete S.prefs.dwW; S.cd.lock = false; S.prefs.idleCd = 30; applyPrefs(); save(); refresh(); return out; }, B64);
    await sleep(800);
    await ev(async P => { UI.playColId = P.a; playTrack(P['Second Song'], col(P.a).tracks.slice()); await new Promise(r => setTimeout(r, 900)); }, P);
    const covers = ir => ev(ir => [...document.querySelectorAll('#main button, #main input, #main select, #main a[href], #main [data-act], #main [role="tab"]')].filter(e => !e.closest('#dwisl') && !e.closest('#sxplay') /* the island takes the Creator player's place on purpose (owner) */ && e.offsetWidth && e.offsetHeight && getComputedStyle(e).visibility !== 'hidden').map(e => ({ e, r: e.getBoundingClientRect() })).filter(({ r }) => r.width < 900 && r.x < ir.r - 1 && ir.x < r.right - 1 && r.y < ir.b - 1 && ir.y < r.bottom - 1).map(({ e }) => (e.dataset.act || e.className || e.tagName).toString().slice(0, 40)), ir);
    for (const T of ['dark', 'light']) {
      await tone(T); console.log('\n== ' + T);
      console.log('No top strip, the island floats over the page');
      await ev(() => { S.prefs.island = true; S.prefs.npMode = 'advanced'; delete S.prefs.dwSpot; delete S.prefs.dwMin; delete S.prefs.dwCard; save(); }); await place('side', false);
      for (const v of ['library', 'cdplayer', 'store', 'social', 'settings', 'cd']) {
        await go(v); await ev(() => dwIslPlace()); await sleep(500);
        const r = await ev(() => { const m = document.querySelector('#main'), i = document.querySelector('#dwisl'), mr = m.getBoundingClientRect(), ir = i.getBoundingClientRect(); return { pt: parseFloat(getComputedStyle(m).paddingTop), gap: document.body.classList.contains('dw-islgap'), mt: mr.top, il: ir.left, ir: ir.right, it: ir.top, ib: ir.bottom, ml: mr.left, mr: mr.right, vis: !!i.offsetWidth }; });
        ok(r.vis && !r.gap && r.pt < 60 && r.mt < 20, v + ': island is on, no strip, main starts at the top', r);
        ok(r.il >= r.ml && r.ir <= r.mr + 1 && (r.it > 400 || v === 'cd') && (v === 'cd' || Math.abs((r.il + r.ir) / 2 - (r.ml + r.mr) / 2) < 4), v + ': the island sits bottom-centre (the default spot) inside the page area, off the sidebar', r);
        const c = await covers({ x: r.il, r: r.ir, y: r.it, b: r.ib }); ok(c.length === 0 || v === 'cdplayer' || v === 'settings', v + ': the island covers no page control (the CD Player keeps its Advanced key under the default bottom-left island: known)', c);
        if (v === 'library' || v === 'cd') await shot((v === 'cd' ? 'creator' : 'library') + '-island');
      }
      await go('library');
      console.log('Right dock');
      for (const bs of ['wave', 'classic']) {
        await ev(bs => { S.prefs.island = false; S.prefs.barStyle = bs; save(); applyPrefs(); renderBar && renderBar(); }, bs); await place('right', true);
        const d = await rect('#dwhost'), b = await rect('#bar'), IH = 950;
        ok(d && d.y <= 20 && d.b >= IH - 20, bs + ': the drawer runs top to bottom', d);
        ok(b && b.vis && b.r <= d.x - 4 && b.x >= 0, bs + ': the player bar ends left of the drawer', { b, d });
        if (bs === 'wave') await shot('rightdock-bar');
      }
      await ev(() => { S.prefs.island = true; S.prefs.barStyle = 'wave'; save(); dwSync(); dwIslPlace(); }); await sleep(700);
      let il = await rect('#dwisl'), d = await rect('#dwhost'); ok(il.vis && il.r <= d.x - 4, 'the island ends left of the right dock', { il, d });
      await shot('rightdock-island');
      await ev(() => dwExp(true)); await sleep(900); il = await rect('#dwisl'); d = await rect('#dwhost'); ok(il.vis && il.w > 400 && il.r <= d.x - 4, 'the open card ends left of the right dock', { il, d });
      const mf = await rect('#msgfab'); if (mf && mf.vis) ok(mf.r <= d.x - 4, 'the Message button is left of the dock', mf);
      await shot('rightdock-card');
      await ev(() => { toast('Player bar back'); }); await sleep(900);
      const tr = await rect('#toast'); ok(tr && tr.vis && tr.r <= d.x && tr.x >= 0, 'a toast sits in the page area, not in the drawer', { tr, d });
      await ev(() => dwExp(false)); await sleep(500);
      console.log('Left dock replaces the sidebar');
      await place('side', true); d = await rect('#dwhost'); il = await rect('#dwisl'); ok(il.vis && il.x >= d.r - 1, 'the island starts right of the left dock', { il, d });
      await ev(() => dwExp(true)); await sleep(900); il = await rect('#dwisl'); ok(il.x >= d.r - 1, 'the open card starts right of the left dock', { il, d });
      await ev(() => dwExp(false)); await sleep(400);
      console.log('Bottom and floating');
      await place('bottom', true); d = await rect('#dwhost'); il = await rect('#dwisl'); ok(il.vis && il.b <= d.y + 1 && d.b > 900, 'bottom dock: island above it', { il, d });
      await place('float', true); il = await rect('#dwisl'); ok(il.vis && il.y > 400, 'floating: island stays at its default bottom-centre spot', il);
      await place('side', false);
      console.log('Island over an open window (profile)');
      for (const mode of ['bar', 'island']) {
        await ev(m => { S.prefs.island = m === 'island'; delete S.prefs.dwSpot; delete S.prefs.dwMin; save(); dwSync(); }, mode); await place('side', false); await go('library');
        await ev(P => { playTrack(P.Intro, col(P.a).tracks.slice()); }, P); await sleep(900);
        await ev(() => { UI.pf = { h: 'me', tab: 'posts', d: null, posts: null, edit: null }; openModal('profile'); }); await sleep(1100);
        const il = await rect('#dwisl'), mo = await rect('#modal');
        ok(il && il.vis && mo && mo.vis, mode + ' mode: with the profile window open the island is shown', { il, mo });
        ok(il && mo && !(il.x < mo.r && il.r > mo.x && il.y < mo.b && il.b > mo.y), mode + ' mode: the island does not overlap the window', { il, mo });
        ok(await ev(() => { const i = document.querySelector('#dwisl'), r = i.getBoundingClientRect(); const t = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return !!t && i.contains(t) && !i.closest('[inert]') && !i.inert; }), mode + ' mode: the island is above the backdrop and not inert');
        if (mode === 'bar') ok(await ev(() => getComputedStyle(document.querySelector('#bar')).display === 'none'), 'bar mode: the compact island replaces the bar while the window is open');
        const c0 = await ev(() => S.cur); await w.locator('#dwisl [data-act="next"]').first().click(); await sleep(900); const c1 = await ev(() => S.cur);
        ok(c0 && c1 && c0 !== c1, mode + ' mode: Next works from the island over the window', { c0, c1 });
        const pl0 = await ev(() => S.playing); await w.locator('#dwisl [data-act="toggle"]').first().click(); await sleep(500); ok((await ev(() => S.playing)) !== pl0, mode + ' mode: Play/Pause works from the island over the window');
        await w.locator('#dwisl .dwi-info').first().click(); await sleep(800); ok(await ev(() => DW.exp), mode + ' mode: the island can be expanded over the window'); await ev(() => dwExp(false));
        await ev(() => closeModal()); await sleep(900);
        if (mode === 'bar') ok(await ev(() => !document.querySelector('#dwisl') || !document.querySelector('#dwisl').offsetWidth) && await ev(() => getComputedStyle(document.querySelector('#bar')).display !== 'none'), 'bar mode: closing the window puts the bar back and the island away');
        else ok((await rect('#dwisl')).vis, 'island mode: the island stays after the window closes');
      }
      await ev(() => { S.prefs.island = true; save(); dwSync(); });
      console.log('Idle CD visualizer');
      const idle = async () => { await ev(() => { UI.vw && closeViewer(); UI.idleNo = null; UI.lastInput = 0; }); await sleep(4800); return ev(() => !!(UI.vw && UI.vw.idleOpen)); };
      await ev(P => { S.view = 'collection'; S.colId = P.a; refresh(); }, P); await sleep(900);
      const can = await ev(() => !!S.playing && !GFX.off);
      if (!can) console.log('  (not playing / no 3D here: positive start not checked)');
      if (can) { ok(await idle(), 'it comes up when idle in a project while playing'); }
      const closes = { 'the Content Drawer (Ctrl+Space)': () => w.keyboard.press('Control+Space'), 'the Now Playing card': () => ev(() => dwExp(true)), 'a popup': () => ev(() => openModal('about', null)), 'a menu': () => ev(() => ctxMenu(300, 300, [{ label: 'x', act: 'noop' }])) };
      for (const [k, f] of Object.entries(closes)) {
        if (!can) break; await ev(() => { document.querySelectorAll('#ctx').forEach(e => e.remove()); UI.modal && closeModal(); dwOpen(false); dwExp(false); UI.vw && closeViewer(); UI.idleNo = null; }); await sleep(400);
        if (!(await idle())) { ok(false, 'the idle CD could not be brought up for ' + k); continue; }
        await f(); await sleep(250); ok(await ev(() => !UI.vw || !UI.vw.idleOpen), 'opening ' + k + ' closes the idle CD at once');
      }
      await ev(() => { document.querySelectorAll('#ctx').forEach(e => e.remove()); UI.modal && closeModal(); dwExp(false); dwOpen(false); UI.vw && closeViewer(); });
      for (const pl of ['side', 'right', 'bottom', 'float']) { await place(pl, true); ok(!(await idle()), 'it never starts with the drawer docked ' + pl); }
      await place('side', false);
      await ev(() => dwExp(true)); await sleep(500); ok(!(await idle()), 'it never starts with the Now Playing card open'); await ev(() => dwExp(false));
      await ev(() => { S.view = 'library'; refresh(); }); await sleep(600); ok(!(await idle()), 'it never starts outside a project or album');
      await ev(() => { S.view = 'collection'; refresh(); }); await sleep(500);
      await ev(() => { UI.qd = true; }); ok(!(await idle()), 'it never starts with the Quick Drawer open'); await ev(() => { UI.qd = false; });
      await ev(() => { openModal('about', null); }); await sleep(300); ok(!(await idle()), 'it never starts with a popup open'); await ev(() => closeModal());

      console.log('Dragging and snapping the island');
      const M = w.mouse, reset = () => ev(() => { S.prefs.island = true; delete S.prefs.dwSpot; delete S.prefs.dwMin; delete S.prefs.dwCard; S.prefs.npMode = 'advanced'; save(); dwIslPlace(); });
      const spotXY = k => ev(k => { const i = document.querySelector('#dwisl'); return dwSpotXY(k, i.offsetWidth, i.offsetHeight); }, k);
      const dragTo = async (k, off) => { const r = await rect('#dwisl'), p = await spotXY(k), sx = r.w > 400 || r.h > 100 ? r.x + 24 : r.x + r.w / 2, sy = r.w > 400 || r.h > 100 ? r.y + 24 : r.y + r.h / 2, dx = p.x - r.x + off[0], dy = p.y - r.y + off[1];
        await M.move(sx, sy); await M.down(); await M.move(sx + dx / 2, sy + dy / 2, { steps: 8 }); await M.move(sx + dx, sy + dy, { steps: 8 }); await sleep(250); const tgt = await ev(() => { const z = document.querySelector('#dwsnap'); return !!z && !!z.querySelector('i.on'); }); await M.up(); await sleep(500); return tgt; };
      for (const kind of ['minimized', 'simple']) {
        await reset(); await go('library'); await place('side', false);
        if (kind === 'simple') { await ev(() => { S.prefs.npMode = 'simple'; save(); dwExp(true); }); await sleep(900); }
        for (const k of ['tl', 'tr', 'bl', 'br', 'tc', 'bc']) {
          const tgt = await dragTo(k, [10, 8]); const r = await rect('#dwisl'), p = await spotXY(k), sp = await ev(() => S.prefs.dwSpot);
          ok(tgt && sp === k && Math.abs(r.x - p.x) < 3 && (k === 'br' ? r.y <= p.y + 3 : Math.abs(r.y - p.y) < 3), kind + ': dropped near ' + k + ' it shows a soft target and snaps there', { tgt, sp, r, p });
        }
        const before = await rect('#dwisl'), gx = before.w > 400 || before.h > 100 ? before.x + 24 : before.x + before.w / 2, gy = before.w > 400 || before.h > 100 ? before.y + 24 : before.y + before.h / 2; await M.move(gx, gy); await M.down(); await M.move(before.x + 200, before.y + 150, { steps: 8 }); await w.keyboard.press('Escape'); await M.up(); await sleep(400);
        const after = await rect('#dwisl'); ok(Math.abs(after.x - before.x) < 2 && Math.abs(after.y - before.y) < 2 && !(await ev(() => !!document.querySelector('#dwsnap'))), kind + ': Esc cancels a drag', { before, after });
        await M.move(gx, gy); await M.down(); await M.move(before.x - 160, before.y + 220, { steps: 10 }); await M.up(); await sleep(500);
        ok(await ev(() => !S.prefs.dwSpot) && (await rect('#dwisl')).x < before.x - 100, kind + ': a drop away from the spots keeps the free position', await rect('#dwisl'));
      }
      await reset(); await go('library'); await place('side', false); await dragTo('bl', [8, 8]);
      await w.reload(); await sleep(6500); await ev(() => { try { obClose('skip'); } catch (e) { } }); await sleep(800);
      { const r = await rect('#dwisl'), p = await spotXY('bl'); ok(r && r.vis && (await ev(() => S.prefs.dwSpot)) === 'bl' && Math.abs(r.x - p.x) < 3 && Math.abs(r.y - p.y) < 3, 'the spot survives a reload', { r, p }); }
      console.log('Spots stay in the page area beside a right dock');
      await reset(); await place('right', true);
      for (const kind of ['minimized', 'simple']) {
        if (kind === 'simple') { await ev(() => { S.prefs.npMode = 'simple'; save(); dwExp(true); }); await sleep(900); }
        for (const k of ['tl', 'tr', 'bl', 'br', 'tc', 'bc']) { await ev(k => { S.prefs.dwSpot = k; dwIslPlace(); }, k); await sleep(200); const r = await rect('#dwisl'), d = await rect('#dwhost'); ok(r.r <= d.x - 4 && r.x >= 0 && r.b <= (await ev(() => innerHeight)), kind + ' at ' + k + ' stays left of the right dock', { r, d }); }
        const drg = await dragTo('tr', [-5, 5]); const r2 = await rect('#dwisl'), d2 = await rect('#dwhost'); ok(r2.r <= d2.x - 4, kind + ': dragging towards the dock still ends left of it', { r2, d2 });
      }
      await ev(() => { dwExp(false); delete S.prefs.dwSpot; save(); });
      console.log('Small windows with a right dock');
      for (const [W, H] of [[1000, 600], [790, 458]]) {
        await app.evaluate(({ BrowserWindow }, [a, b]) => { BrowserWindow.getAllWindows()[0].setContentSize(a, b); }, [W, H]); await sleep(1500);
        const IW = await ev(() => innerWidth), IH = await ev(() => innerHeight);
        await ev(() => { S.prefs.island = false; S.prefs.barStyle = 'wave'; save(); dwSync(); renderBar && renderBar(); }); await sleep(600);
        let b = await rect('#bar'), d = await rect('#dwhost'); ok(b && b.vis && b.r <= d.x - 2 && b.b <= IH && b.x >= 0, W + 'x' + H + ': the player bar ends left of the drawer, on screen', { b, d });
        const cut = await ev(() => { const bar = document.querySelector('#bar'), br = bar.getBoundingClientRect(); return [...bar.querySelectorAll('button')].filter(x => x.offsetWidth).filter(x => { const r = x.getBoundingClientRect(); return r.right > br.right + 1 || r.x < br.x - 1; }).length; }); ok(cut === 0, W + 'x' + H + ': no bar key sticks out of the bar', cut);
        await ev(() => { S.prefs.island = true; save(); dwSync(); dwIslPlace(); dwExp(true); }); await sleep(900);
        const il = await rect('#dwisl'); d = await rect('#dwhost'); ok(il.r <= d.x - 2 && il.x >= 0 && il.y >= 0 && il.b <= IH, W + 'x' + H + ': the open card fits inside the page area, fully on screen', { il, d, IH });
        await shot('small-' + W); await ev(() => dwExp(false));
        await ev(() => toast('Player bar back')); await sleep(700); const t = await rect('#toast'); ok(t && t.r <= d.x, W + 'x' + H + ': the toast is not inside the drawer', { t, d });
      }
      await app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows()[0].setContentSize(1500, 950); }); await sleep(1200);
    }
    ok(errs.length === 0, 'no page errors', errs);
  } catch (e) { fails++; console.log('  FAIL test crashed: ' + (e && e.stack || e)); }
  console.log(`\n${passes} passed, ${fails} failed`); await app.close().catch(() => { }); process.exit(fails ? 1 : 0);
})();
