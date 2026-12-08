// Content Drawer everywhere (stage 1) end to end in the real Electron app, with real keys, clicks and drags: Ctrl+Space and the drawer buttons on
// the Library and a project page, the placements (Left, the sidebar column; Bottom: replaces the player bar; Right and Floating are in drawer-dock.e2e.js), the sidebar coming back
// on close, the placement kept across a reload, the player island (shows when docked at the bottom, opens into the Now Playing card, folds back on
// Esc and on a click outside, plays and pauses, is dragged and keeps its spot, and can be turned on with the drawer closed), a song dragged out of the
// drawer onto another project's tracklist (Move here / Duplicate here), and nothing cut off at 1100 and 1500 px in Classic and Crystal, dark and light.
// Run (Linux):  xvfb-run -a node desktop/test/drawer-everywhere.e2e.js
// Env: ELECTRON (electron binary), PLAYWRIGHT (module path), COMPASS_CFG (a copy of an app data folder, used as XDG_CONFIG_HOME, so it must contain
// "Tamed Player"; the test adds two projects to it), SHOTS (folder for screenshots, optional). Build first: cd desktop && node make-page.js
const path = require('path'), fs = require('fs');
const { _electron } = require(process.env.PLAYWRIGHT || 'playwright');
const D = path.join(__dirname, '..'), SHOTS = process.env.SHOTS || '', sleep = ms => new Promise(r => setTimeout(r, ms));
const EXE = process.env.ELECTRON || path.join(D, 'node_modules/electron/dist/electron');
let fails = 0, passes = 0; const ok = (cond, what, info) => { if (cond) { passes++; console.log('  ok  ' + what); } else { fails++; console.log('  FAIL ' + what + (info !== undefined ? '  ' + JSON.stringify(info).slice(0, 600) : '')); } };
function wav(hz, secs = 20, sr = 8000) { const n = Math.round(secs * sr), b = Buffer.alloc(44 + n * 2); b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(sr, 24); b.writeUInt32LE(sr * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40); for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(Math.sin(i / sr * hz * 2 * Math.PI) * 9000), 44 + i * 2); return b; }

(async () => {
  if (!process.env.COMPASS_CFG) process.env.COMPASS_CFG = await require('./make-fixture').fresh(); /* the shared profile may be empty: a fresh one with a project, 3 songs, a cover, a CD and a vinyl */
  const launch = () => _electron.launch({ executablePath: EXE, args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', D], cwd: D, env: { ...process.env, ...(process.env.COMPASS_CFG ? { XDG_CONFIG_HOME: process.env.COMPASS_CFG } : {}) } });
  const app = await launch(), errs = []; const w = await app.firstWindow(); w.on('pageerror', e => errs.push(String(e.stack || e.message).slice(0, 400)));
  await sleep(6000);
  /* the window's size (the app's Interface size: Auto scales a small window down, so the page is at least about 1176 CSS px wide) */
  const resize = async (wd, h, big) => { await ev(b => { S.prefs.scale = b ? '1.1' : 'auto'; applyScale(); }, !!big); await app.evaluate(({ BrowserWindow }, [a, b]) => { const x = BrowserWindow.getAllWindows()[0]; x.setMinimumSize(300, 300); x.setContentSize(a, b); }, [wd, h]); await sleep(1600); return ev(() => [innerWidth, innerHeight]); };
  const shot = async n => { if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await w.screenshot({ path: path.join(SHOTS, n + '.png') }); } };
  const ev = (f, a) => w.evaluate(f, a), M = w.mouse, K = w.keyboard;
  const rect = sel => ev(s => { const e = document.querySelector(s); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, r: r.right, b: r.bottom, vis: !!(e.offsetWidth || e.offsetHeight) && getComputedStyle(e).visibility !== 'hidden' }; }, sel);
  const mid = r => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });
  const drag = async (from, to) => { await M.move(from.x, from.y); await M.down(); await M.move(from.x + 12, from.y + 8, { steps: 3 }); await M.move(to.x, to.y, { steps: 12 }); await sleep(150); await M.up(); await sleep(500); };
  const state = () => ev(() => ({ open: !!document.querySelector('#dwhost #psdrawerp'), side: document.body.classList.contains('dw-side'), bottom: document.body.classList.contains('dw-bottom'), place: S.prefs.dwPlace || null }));
  const sideShown = () => ev(() => { const s = document.querySelector('#side'); return !!s && s.offsetWidth > 100; });
  const goLibrary = () => ev(async () => { S.view = 'library'; S.libTab = 'albums'; refresh(); await new Promise(r => setTimeout(r, 500)); });
  const press = async keys => { await w.evaluate(() => { if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur(); }); await K.press(keys); await sleep(500); };
  const noOverflow = async () => ev(() => document.documentElement.scrollWidth <= innerWidth + 1 && document.body.scrollWidth <= innerWidth + 1);
  let [IW, IH] = await resize(1500, 950);
  try {
    await ev(() => { S.prefs.theme = 'dark'; S.prefs.skin = 'crystal'; S.prefs.dwPlace = 'side'; S.prefs.island = false; delete S.prefs.dwIsl; delete S.prefs.dwCard; S.cd.lock = false; applyPrefs(); save(); });
    /* two projects with real songs: Night Drive (Intro, Second Song) and Bonus Disc (Alt Take) */
    const B64 = [440, 550, 660].map(h => wav(h).toString('base64'));
    const P = await ev(async b64 => { const blob = s => new Blob([Uint8Array.from(atob(s), c => c.charCodeAt(0))], { type: 'audio/wav' }), out = {};
      const mk = async (c, t, s) => { const f = new File([blob(s)], t + '.wav', { type: 'audio/wav' }), tr = newTrack(f, t); tr.dur = 20; await DB.put(tr.id, f); srcs[tr.id] = URL.createObjectURL(f); S.tracks.push(tr); c.tracks.push(tr.id); out[t] = tr.id; };
      const a = newProject('Night Drive'); a.artists = ['June']; await mk(a, 'Intro', b64[0]); await mk(a, 'Second Song', b64[1]); const b = newProject('Bonus Disc'); b.artists = ['June']; await mk(b, 'Alt Take', b64[2]);
      S.cols.push(a, b); save(); out.a = a.id; out.b = b.id; return out; }, B64);

    console.log('Ctrl+Space on the Library');
    await goLibrary(); await sleep(400);
    ok((await state()).open === false && await sideShown(), 'the drawer starts closed and the sidebar is showing');
    await press('Control+Space');
    let st = await state(); ok(st.open && st.side && !st.bottom, 'Ctrl+Space opens the drawer in the sidebar column (the default placement)', st);
    ok(!(await sideShown()), 'the drawer replaces the sidebar');
    const dr = await rect('#dwhost'), mn = await rect('#main'); ok(dr && dr.w > 300 && dr.x < 40 && mn && mn.x >= dr.r - 2, 'the drawer fills the left column and the page sits beside it', { dr, mn });
    { const pb = await rect('#bar'); ok(pb && pb.x >= dr.r - 2, 'the player bar stays beside the drawer, not over it', { pb, dr }); }
    ok(await ev(() => document.querySelectorAll('#cdrtree .cdr-tn').length > 3 && document.querySelectorAll('#cdrgrid .cdr-a').length > 3), 'the folder tree and the asset grid are filled');
    ok(!(await ev(() => !!document.querySelector('[data-act="back"], [data-act="lib-back"], [data-act="to-library"]'))), 'no back-to-Library button on a page');
    await shot('drawer-left');
    await press('Control+Space');
    st = await state(); ok(!st.open && !st.side, 'Ctrl+Space again closes it'); ok(await sideShown(), 'the sidebar comes back on close');

    console.log('A project page');
    await ev(async id => { act('col', { dataset: { id } }); await new Promise(r => setTimeout(r, 700)); }, P.a);
    ok((await rect('#main .pact .qd-hero'))?.vis === true, 'the project page has a visible folder button (quick view)');
    await w.locator('#main .pact .qd-hero').click(); await sleep(400);
    ok(await ev(() => UI.modal && UI.modal.kind === 'qdraw' && [...document.querySelectorAll('#modal .qd-fold b')].map(b => b.textContent).join() === 'Cover Art,Songs'), 'it opens the quick view: Cover Art and Songs');
    await w.locator('#modal [data-act="qd-full"]').click(); await sleep(500);
    st = await state(); ok(st.open && st.side && !(await ev(() => !!UI.modal)), 'Open Content Drawer in it opens the drawer');
    ok(await ev(id => DRW.loc === id && [...document.querySelectorAll('#cdrgrid .cdr-a .cdr-n')].some(n => n.textContent === 'Songs'), P.a), 'the drawer opens on this project (its own folder: dynamic opening)');
    await ev(id => drwGo(id), P.a); await sleep(300);
    ok(await ev(() => [...document.querySelectorAll('#cdrgrid .cdr-a .cdr-n')].some(n => n.textContent === 'Songs') && !document.querySelector('#cdrgrid .cdr-a[data-type="audio"]')), 'the project folder is organised: a Songs folder, not a pile of songs');
    await ev(id => drwGo(id + '/~m.tr'), P.a); await sleep(300);
    ok(await ev(id => document.querySelectorAll(`#cdrgrid .cdr-f[data-c="${id}"][data-song]`).length >= 2, P.a), 'its Songs folder has a folder per song (each a song disc, carrying its song)');
    ok(await ev(() => /Night Drive/.test(document.querySelector('#cdrcrumbs').textContent)), 'the path bar shows the project');
    await press('Control+Space'); ok(!(await state()).open, 'Ctrl+Space closes it again on a project page');
    await press('Control+Space'); ok((await state()).open, 'and opens it again');

    console.log('Placements');
    await w.locator('#dwhost .dw-pm').click(); await sleep(300); await w.locator('#ctx [data-act="dw-place"][data-k="bottom"]').click(); await sleep(1100); /* the one placement key opens the placement menu */
    st = await state(); ok(st.open && st.bottom && !st.side && st.place === 'bottom', 'Bottom docks the drawer and remembers the choice in the preferences', st);
    const db = await rect('#dwhost'), bar = await rect('#bar'); ok(db && Math.abs(db.b - (IH - 8)) < 3 && db.w > 1300 && db.h > 250, 'it sits at the bottom across the app', db);
    ok(!bar || !bar.vis, 'it takes the playback deck’s place: the player bar is hidden');
    ok(await sideShown(), 'the sidebar is back in this placement');
    const isl = await rect('#dwisl'); ok(isl && isl.vis && isl.r <= IW && isl.y > (await ev(() => innerHeight)) / 2, 'the player turns into an island, docked low (above the drawer when it is open along the bottom)', isl);
    ok(await ev(() => { const l = document.querySelector('#list'); const r = l && l.getBoundingClientRect(); const d = document.querySelector('#dwhost').getBoundingClientRect(); return !!r && r.top < d.top; }), 'the tracklist is above the drawer, not under it');
    ok(await noOverflow(), 'no horizontal scroll');
    { const X = await ev(() => { const r = s => { const e = document.querySelector(s); if (!e || !e.offsetWidth) return null; const b = e.getBoundingClientRect(); return [b.left, b.top, b.right, b.bottom]; }, hit = (a, b) => !!a && !!b && a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];
        const foot = r('#side .sfoot'), heads = [...document.querySelectorAll('#side .shead, #side .ssec-body')].map(e => { const b = e.getBoundingClientRect(); return e.offsetHeight ? [b.left, b.top, b.right, b.bottom] : null; }).filter(Boolean);
        const sb = r('#side'); return { footIn: !!foot && foot[3] <= sb[3] + 1, foot, sidebarOver: heads.filter(h => hit(foot, h)).length, msg: r('#msgfab'), dr: r('#dwhost'), msgOver: hit(r('#msgfab'), r('#dwhost')) }; });
      ok(X.foot && X.footIn && X.sidebarOver === 0, 'the sidebar footer does not cover a section heading or list (drawer docked at the bottom)', X);
      ok(!X.msg || !X.msgOver, 'the Message button does not cover the drawer', X); }
    ok(!(await ev(() => !!document.querySelector('#dwhost [data-act="dw-place"][data-k="window"], #dwhost [data-act*="window"]'))), 'no own-window button yet (stage 2)');
    await shot('drawer-bottom-island');

    console.log('The island');
    ok(await ev(() => !!document.querySelector('#dwisl .dwi-s .dwi-cov') && !!document.querySelector('#dwisl [data-act="prev"]') && !!document.querySelector('#dwisl [data-act="toggle"]') && !!document.querySelector('#dwisl [data-act="next"]') && !!document.querySelector('#dwisl .dwi-pr')), 'small form: cover, song, previous, play/pause, next and a thin progress bar');
    await ev(async id => { S.queue = []; playTrack(id, [id]); await new Promise(r => setTimeout(r, 900)); }, P.Intro);
    ok(await ev(id => S.cur === id, P.Intro) && /Intro/.test(await ev(() => document.querySelector('#dwisl .dwi-m b').textContent)), 'the island shows the song that plays');
    const was = await ev(() => !!S.playing);
    await w.locator('#dwisl [data-act="toggle"]').click(); await sleep(500);
    const now = await ev(() => !!S.playing); ok(now !== was, 'play/pause from the island works', { was, now });
    await w.locator('#dwisl [data-act="toggle"]').click(); await sleep(400);
    await w.locator('#dwisl .dwi-info').click(); await sleep(500);
    ok(await ev(() => document.querySelector('#dwisl').classList.contains('open') && !!document.querySelector('#dwisl .dwi-big')), 'clicking the island opens the Now Playing card');
    const card = await rect('#dwisl'), big = await rect('#dwisl .dwi-big');
    ok(card && big && Math.abs(big.w - big.h) < 2 && big.w > 150, 'a big square cover', big); ok(card && card.w > card.h && Math.abs(card.w - 520) < 4 && card.h > 170 && card.h < 230, 'the card is a horizontal rectangle, about 520 x 200', card);
    ok(await ev(() => { const c = document.querySelector('#dwisl .dwi-big').getBoundingClientRect(), t = document.querySelector('#dwisl .dwi-tt').getBoundingClientRect(), bar = document.querySelector('#dwisl .dwi-bar').getBoundingClientRect(), pp = document.querySelector('#dwisl .dwi-big-pp').getBoundingClientRect(), row = document.querySelector('#dwisl .dwi-row').getBoundingClientRect(); return c.right <= t.left && c.right <= bar.left && t.top < bar.top && bar.bottom < pp.top && pp.bottom < row.top + 2; }), 'cover on the left; title, progress, transport and the small row stack on the right');
    ok(await ev(() => !!document.querySelector('#dwisl [data-act="dw-pin"]') && !!document.querySelector('#dwisl .dwi-grip')), 'the card has a pin button and a grip');

    console.log('The Message button: only with unread messages, with its own corner');
    await ev(() => { UI.socBadge = 0; S.msgFloat = false; mfSync(); }); await sleep(200);
    ok(await ev(() => document.querySelector('#msgfab').hidden === true), 'with no unread messages the Message button is gone');
    ok(await ev(() => document.body.classList.contains('mf-zone')), 'its corner stays reserved for it even then');
    ok(await ev(() => !!document.querySelector('#side .navbtn[data-view="social"]') && /^\s*Messages/.test(document.querySelector('#side .navbtn[data-view="social"]').textContent)), 'Social (the way to Messages) is in the sidebar, named Messages');
    await ev(() => { UI.socBadge = 3; mfSync(); }); await sleep(250);
    ok(await ev(() => !document.querySelector('#msgfab').hidden && /Message/.test(document.querySelector('#msgfab').textContent)), 'with unread messages the button shows');
    ok(await ev(() => (document.querySelector('#msgfab .soc-badge') || {}).textContent === '3'), 'and carries a badge with the count');
    { const bc = await ev(() => { const b = document.querySelector('#msgfab .soc-badge'), c = getComputedStyle(b); return { bg: c.backgroundColor, col: c.color }; }); ok(bc.bg !== 'rgba(0, 0, 0, 0)' && bc.bg !== 'transparent', 'the badge is a solid pill, not transparent', bc); }
    await ev(() => { UI.socBadge = 250; mfSync(); }); await sleep(250);
    ok(await ev(() => (document.querySelector('#msgfab .soc-badge') || {}).textContent === '99+'), 'the badge is capped at 99+');
    await ev(() => { const u = document.createElement('div'); u.className = 'upw'; u.id = 'tst-upw'; u.style.cssText = 'position:fixed;right:18px;width:300px;height:120px'; document.body.appendChild(u); S.prefs.dwCard = { hx: 'r', dx: 8, hy: 'b', dy: 8, pin: false }; dwIslPlace(); }); await sleep(300);
    { const R = await ev(() => { const r = s => { const e = document.querySelector(s); if (!e || !e.offsetWidth) return null; const b = e.getBoundingClientRect(); return [b.left, b.top, b.right, b.bottom]; }, hit = (a, b) => !!a && !!b && a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];
        return { fab: r('#msgfab'), card: r('#dwisl'), upw: r('#tst-upw'), dr: r('#dwhost'), toCard: hit(r('#msgfab'), r('#dwisl')), toUpw: hit(r('#msgfab'), r('#tst-upw')), toDrawer: hit(r('#msgfab'), r('#dwhost')) }; });
      ok(R.fab && R.card && !R.toCard, 'the card, even dropped in the bottom right corner, never covers the Message button', R);
      ok(R.fab && R.upw && !R.toUpw, 'the download/export stack stacks above the button, not over it', R);
      ok(R.fab && R.dr && !R.toDrawer, 'the bottom-docked drawer does not cover it', R); }
    await ev(() => { document.querySelector('#tst-upw').remove(); delete S.prefs.dwCard; dwIslPlace(); });
    { const idle = await ev(() => { const c = getComputedStyle(document.querySelector('#msgfab')), b = getComputedStyle(document.querySelector('#msgfab'), '::before'); return { bg: c.backgroundColor, bi: c.backgroundImage, sh: c.boxShadow, o: b.opacity }; });
      ok(/rgba\(0, 0, 0, 0\)|transparent/.test(idle.bg) && idle.bi === 'none' && idle.sh === 'none' && idle.o === '0', 'normally its background is transparent: no fill, no shadow, no halo', idle);
      const f = await rect('#msgfab'); await M.move(f.x + f.w / 2, f.y + f.h / 2); await sleep(400);
      const hov = await ev(() => { const c = getComputedStyle(document.querySelector('#msgfab')), b = getComputedStyle(document.querySelector('#msgfab'), '::before'); return { bg: c.backgroundColor, bi: c.backgroundImage, sh: c.boxShadow, o: b.opacity, bf: b.backdropFilter || b.webkitBackdropFilter, hsh: b.boxShadow }; });
      ok((hov.bi !== 'none' || !/rgba\(0, 0, 0, 0\)|transparent/.test(hov.bg)) && hov.sh !== 'none' && hov.o === '1' && /blur/.test(hov.bf || '') && hov.hsh !== 'none', 'on hover it gets a fill, a drop shadow and a blurred halo around it', hov);
      await shot('message-button-hover'); await M.move(300, 300); await sleep(300); }
    await ev(() => { UI.socBadge = 0; mfSync(); });
 ok(card && card.b < IH && card.r <= IW && card.y >= 0, 'the card fits the window', card);
    ok(await ev(() => !!document.querySelector('#dwisl .dwi-tt b') && !!document.querySelector('#dwisl .dwi-dots') && !!document.querySelector('#dwisl .dwi-bar .js-fill') && !!document.querySelector('#dwisl .js-cur') && !!document.querySelector('#dwisl .js-rem') && !!document.querySelector('#dwisl input[data-vol]') && !!document.querySelector('#dwisl [data-act="hub-devs"]')), 'title, artist, ⋯ menu, progress with elapsed and remaining, big controls, volume and Devices');
    ok(await ev(() => ['pb-shuf', 'rep', 'pb-queue', 'dw-goto', 'dw-viz'].every(a => !!document.querySelector(`#dwisl [data-act="${a}"]`))), 'shuffle, repeat, queue, go-to-project (the equalizer moved to the ⋯ menu) and CD visualizer are in a small row');
    await shot('island-expanded-dark');
    await w.locator('#dwisl [data-act="pb-shuf"]').click(); await sleep(300); ok(await ev(() => !!S.shuf), 'shuffle works from the card'); await w.locator('#dwisl [data-act="pb-shuf"]').click(); await sleep(300);
    await w.locator('#dwisl [data-act="rep"]').click(); await sleep(300); ok(await ev(() => !!S.rep), 'repeat works from the card'); await ev(() => { S.rep = false; renderBar(); });
    await w.locator('#dwisl [data-act="pb-queue"]').click(); await sleep(300); ok(await ev(() => !!document.querySelector('#ctx .ctx-i')), 'the queue opens from the card'); await ev(() => closeCtx());
    await w.locator('#dwisl [data-act="hub-devs"]').click(); await sleep(300); ok(await ev(() => !!document.querySelector('#ctx .ctx-i')), 'Devices opens the Compass Connect devices menu'); await ev(() => closeCtx());
    await w.locator('#dwisl .dwi-dots').click(); await sleep(300); ok(await ev(() => /Content Drawer/.test((document.querySelector('#ctx') || {}).textContent || '')), 'the ⋯ menu opens'); await ev(() => closeCtx());
    await K.press('Escape'); await sleep(400);
    ok(await ev(() => !document.querySelector('#dwisl').classList.contains('open')), 'Esc folds the card back');
    await w.locator('#dwisl .dwi-info').click(); await sleep(400); await M.click(700, 400); await sleep(400);
    ok(await ev(() => !document.querySelector('#dwisl').classList.contains('open')), 'a click outside folds it back');

    console.log('Dragging and pinning the card');
    const mini = await rect('#dwisl'); ok(mini && mini.r <= IW && mini.y > (await ev(() => innerHeight)) / 2, 'the small island stays docked low', mini);
    await M.move(mini.x + 60, mini.y + 24); await M.down(); await M.move(mini.x + 20, mini.y + 60, { steps: 4 }); await M.move(mini.x - 300, mini.y + 160, { steps: 8 }); await M.up(); await sleep(400);
    ok(await ev(() => !document.querySelector('#dwisl').classList.contains('open')) && Math.abs(((await rect('#dwisl')).x) - mini.x) > 50, 'the minimized island can be dragged like the card');
    await w.locator('#dwisl .dwi-info').click(); await sleep(500);
    await sleep(600); const i0 = await rect('#dwisl'), from = { x: i0.x + 8, y: i0.y + 100 };
    await M.move(from.x, from.y); await M.down(); await M.move(from.x - 40, from.y + 40, { steps: 4 }); await M.move(from.x - 420, from.y + 160, { steps: 10 }); await M.up(); await sleep(500);
    const i1a = await rect('#dwisl'); ok(Math.abs((i1a.x - i0.x) + 420) < 6 && Math.abs((i1a.y - i0.y) - 160) < 6, 'the card follows the pointer when dragged by its edge to anywhere in the app', { i0, i1a });
    ok(await ev(() => document.querySelector('#dwisl').classList.contains('open')), 'a drag does not fold the card');
    const saved = await ev(() => S.prefs.dwCard); ok(saved && Number.isFinite(saved.dx) && Number.isFinite(saved.dy), 'its spot is kept in the preferences', saved);
    { const g = await rect('#dwisl .dwi-grip'); await M.move(g.x + 8, g.y + 12); await M.down(); await M.move(g.x - 20, g.y + 30, { steps: 4 }); await M.move(g.x - 60, g.y + 60, { steps: 4 }); await M.up(); await sleep(400);
      const i1b = await rect('#dwisl'); ok(Math.abs((i1b.x - i1a.x) + 68) < 8 && Math.abs((i1b.y - i1a.y) - 48) < 8, 'the grip drags it too', { i1a, i1b }); await ev(() => { S.prefs.dwCard = { ...S.prefs.dwCard }; }); }
    { const E = await rect('#dwisl'); await M.move(E.x + 8, E.y + 100); await M.down(); await M.move(E.x + 2, E.y + 100, { steps: 3 }); await M.move(-6, E.y + 100, { steps: 6 }); await M.up(); await sleep(400);
      const e1 = await rect('#dwisl'), ml = await ev(() => Math.max(0, document.querySelector('#main').getBoundingClientRect().left)); ok(Math.abs(e1.x - (ml + 8)) < 2, 'dropped at the left edge it stops at the page area\'s left edge, never over the sidebar', { e1, ml });
      await M.move(e1.x + 8, e1.y + 100); await M.down(); await M.move(e1.x + 20, e1.y + 100, { steps: 3 }); await M.move(e1.x + 300, e1.y + 100, { steps: 6 }); await M.up(); await sleep(400); }
    const i1c = await rect('#dwisl'); const pos = { x: i1c.x, y: i1c.y };
    await w.locator('#dwisl [data-act="dw-pin"]').click(); await sleep(400);
    ok(await ev(() => S.prefs.dwCard.pin === true && document.querySelector('#dwisl [data-act="dw-pin"]').getAttribute('aria-pressed') === 'true'), 'the pin button pins the card');
    await M.click(700, 400); await sleep(400); ok(await ev(() => document.querySelector('#dwisl').classList.contains('open')), 'a click outside does not fold a pinned card');
    await goLibrary(); await ev(async id => { act('col', { dataset: { id } }); await new Promise(r => setTimeout(r, 600)); }, P.a);
    { const k = await rect('#dwisl'); ok(k && k.vis && Math.abs(k.x - pos.x) < 3 && Math.abs(k.y - pos.y) < 3 && await ev(() => document.querySelector('#dwisl').classList.contains('open')), 'it stays open, in place, while the page changes', { k, pos }); }
    const i1 = i1c;
    await ev(() => { save(); }); await sleep(1500);

    console.log('Placement and island kept across a reload');
    await w.reload(); await sleep(6500); [IW, IH] = await resize(1500, 950);
    ok(await ev(() => S.prefs.dwPlace) === 'bottom', 'the placement is remembered after a reload');
    ok((await state()).open === false && await sideShown(), 'the drawer itself starts closed');
    await goLibrary(); await press('Control+Space'); st = await state(); ok(st.open && st.bottom, 'it opens where it was last', st);
    const i2 = await rect('#dwisl'); ok(i2 && Math.abs(i2.x - i1.x) < 3 && Math.abs(i2.y - i1.y) < 3 && await ev(() => S.prefs.dwCard.pin === true && document.querySelector('#dwisl').classList.contains('open')), 'after a reload the card is open, pinned and where it was dragged to', { i1, i2 });
    const [W3, H3] = await resize(1100, 760, true);
    const i3 = await rect('#dwisl'); ok(i3 && i3.x >= 0 && i3.r <= W3 && i3.y >= 0 && i3.b <= H3, 'when the window shrinks the card is clamped into it', { i3, W3, H3 });
    ok(await noOverflow(), 'nothing is cut off in a 1100 px window (Bottom)');
    [IW, IH] = await resize(1500, 950);
    await w.locator('#dwisl [data-act="dw-exp"]').click(); await sleep(500);
    { const m = await rect('#dwisl'); ok(m && !(await ev(() => document.querySelector('#dwisl').classList.contains('open'))) && m.r <= IW && m.y >= 0, 'minimizing keeps the island on screen (where you left it)', m); ok(await ev(() => !S.prefs.dwCard.pin && Number.isFinite(S.prefs.dwCard.dx)), 'and lets go of the pin but remembers the spot'); }
    await ev(() => { delete S.prefs.dwCard; save(); dwSync(); }); await sleep(300);
    await press('Control+Space'); st = await state(); ok(!st.open && !st.bottom, 'closing the bottom drawer lets go of the space');
    ok(await ev(() => { const b = document.querySelector('#bar'); return !!b && b.offsetWidth > 300; }) && !(await rect('#dwisl')), 'the player bar comes back and the island goes');

    console.log('The island with the drawer closed');
    await ev(() => { document.querySelector('#bar').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 500, clientY: 900 })); });
    await sleep(300); await w.locator('#ctx .has-sub', { hasText: 'Player' }).hover(); await sleep(400); ok(await ev(() => /Player island/.test((document.querySelector('#ctxsub') || {}).textContent || '')), 'the player bar’s menu has Player island (under Player)');
    await w.locator('#ctxsub .ctx-i', { hasText: 'Player island' }).click(); await sleep(500);
    ok(await ev(() => S.prefs.island === true) && (await rect('#dwisl'))?.vis === true && !(await rect('#bar'))?.vis, 'turning it on shows the island in place of the bar, drawer closed');
    await ev(async () => { await new Promise(r => setTimeout(r, 100)); }); await w.locator('#dwisl .dwi-info').click(); await sleep(400);
    ok(await ev(() => document.querySelector('#dwisl').classList.contains('open')), 'it opens to the card here too'); await K.press('Escape'); await sleep(300);
    await ev(() => { S.prefs.island = false; save(); dwSync(); }); await sleep(300);

    console.log('The drawer in the sidebar column with the island on');
    await ev(() => { S.prefs.dwPlace = 'side'; S.prefs.island = true; save(); dwSync(); }); await goLibrary();
    await press('Control+Space'); st = await state(); ok(st.open && st.side, 'back to Sidebar');
    ok((await rect('#dwisl'))?.vis === true && (await rect('#dwhost')).w > 300, 'the island and the sidebar drawer work together');
    await ev(() => { S.prefs.island = false; save(); dwSync(); });
    await press('Control+Space');

    console.log('Dragging a song out of the drawer');
    await ev(async id => { S.prefs.dwPlace = 'bottom'; save(); act('col', { dataset: { id } }); await new Promise(r => setTimeout(r, 700)); }, P.b);
    await press('Control+Space'); st = await state(); ok(st.open && st.bottom, 'the drawer is open on Bonus Disc');
    await ev(a => { drwGo(a + '/~m.tr'); }, P.a); await sleep(500);
    const tile = '#cdrgrid .cdr-f[data-song="' + P['Second Song'] + '"]';
    ok(!!(await rect(tile)), 'Night Drive’s song folders are in the grid when its Songs folder is open');
    const row = await rect('#list .row[data-row="col"]'); ok(!!row && row.y + row.h < (await rect('#dwhost')).y, 'Bonus Disc’s tracklist is visible above the drawer', row);
    await drag(mid(await rect(tile)), mid(row));
    const ask = await rect('.dg-ask'); ok(!!ask, 'dropping a song folder on another project’s tracklist asks Move here / Duplicate here');
    ok(await ev(() => /Move here/.test(document.querySelector('.dg-ask')?.textContent || '') && /Duplicate here/.test(document.querySelector('.dg-ask')?.textContent || '')), 'the question offers both');
    await w.locator('.dg-ask [data-k="dup"]').click(); await sleep(700);
    ok(await ev(([b, id]) => col(b).tracks.includes(id), [P.b, P['Second Song']]), 'the song is now on Bonus Disc’s tracklist');
    ok(await ev(([a, id]) => col(a).tracks.includes(id), [P.a, P['Second Song']]), 'and still on Night Drive (Duplicate here)');
    ok(await ev(id => !!document.querySelector(`#list .row[data-id="${id}"]`), P['Second Song']), 'the tracklist shows it');
    ok(await ev(([b, id]) => { drwGo(b + '/~m.tr'); return true; }, [P.b]) && await ev(id => !!document.querySelector(`#cdrgrid .cdr-f[data-song="${id}"]`), P['Second Song']), 'the drawer lists it under Bonus Disc too');
    await press('Control+Space');

    console.log('Opening from the drawer closes it, unless pinned; the sidebar item (owner)');
    { await ev(() => { S.prefs.dwPlace = 'side'; delete S.prefs.dwPin; S.view = 'library'; S.libTab = 'albums'; refresh(); }); await sleep(500);
      const asset = ev(id => { const c = col(id); const a = drwVAll(c).find(x => x.type === 'cdd') || drwVAll(c).find(x => x.type === 'vnd'); return a ? { src: a.src, type: a.type } : null; }, P.a);
      const seed = await ev(async id => { const c = col(id); design(c); await new Promise(r => setTimeout(r, 200)); const a = drwVAll(c).find(x => x.type === 'cdd'); return a ? a.src : null; }, P.a);
      const open = async (pin) => { await ev(pn => { S.cd.home = true; S.view = 'library'; if (pn) S.prefs.dwPin = true; else delete S.prefs.dwPin; refresh(); }, pin); await sleep(400); await ev(() => dwOpen(true)); await sleep(500);
        await ev(([id, src]) => { const c = col(id); drwOpenAsset(drwVAll(c).find(x => x.src === src)); }, [P.a, seed]); await sleep(700); return ev(() => ({ view: S.view, open: !!DW.open, mounted: dwMounted() })); };
      ok(!!seed, 'there is a CD design asset in the drawer to open', seed);
      let r = await open(false); ok(r.view === 'cd' && !r.open && !r.mounted, 'Open in Creator goes to the Creator page and the drawer closes', r);
      r = await open(true); ok(r.view === 'cd' && r.open, 'a pinned drawer stays open after Open in Creator', r);
      await ev(() => { delete S.prefs.dwPin; dwOpen(false); S.view = 'library'; S.libTab = 'albums'; refresh(); }); await sleep(400);
      /* Play: starting a song from the drawer closes it (unless pinned); pausing does not */
      await ev(() => dwOpen(true)); await sleep(400); await ev(id => { const t = col(id).tracks[0]; dwUse({ type: 'audio', src: 'trk:' + t, c: col(id) }); }, P.a); await sleep(500);
      ok(await ev(() => !DW.open), 'Play from the drawer closes it', await ev(() => DW.open));
      await ev(() => { S.prefs.dwPin = true; dwOpen(true); }); await sleep(400); await ev(id => { const t = col(id).tracks[1]; dwUse({ type: 'audio', src: 'trk:' + t, c: col(id) }); }, P.a); await sleep(500);
      ok(await ev(() => DW.open), 'a pinned drawer stays open on Play'); await ev(() => { delete S.prefs.dwPin; dwOpen(false); }); await sleep(300);
      /* the sidebar item */
      await ev(() => { delete S.navVis; delete S.navOrder; S.view = 'library'; refresh(); }); await sleep(400);
      ok(await ev(() => !document.querySelector('#side .snav [data-act="dw-toggle"]') && !!document.querySelector('#side .sfoot [data-act="dw-toggle"]')), 'by default the drawer key is in the sidebar footer, not the menu');
      await w.locator('#side .navbtn').first().click({ button: 'right' }); await sleep(250); await w.locator('#ctx .ctx-i', { hasText: /^Content Drawer/ }).first().click(); await sleep(500);
      const nb = await ev(() => { const b = document.querySelector('#side .snav [data-act="dw-toggle"]'); return b ? { t: b.textContent.trim(), svg: !!b.querySelector('svg path'), w: b.offsetWidth, foot: !!document.querySelector('#side .sfoot [data-act="dw-toggle"]') } : null; });
      ok(nb && nb.t === 'Content Drawer' && nb.svg && nb.w > 80 && !nb.foot, 'ticking Content Drawer in the sidebar menu adds a menu item with a folder icon (one drawer key, not two)', nb);
      await w.locator('#side .snav [data-act="dw-toggle"]').click(); await sleep(600); ok((await state()).open, 'the sidebar item opens the drawer');
      await press('Control+Space'); await sleep(300);
      await w.locator('#side .navbtn').first().click({ button: 'right' }); await sleep(250); await w.locator('#ctx .ctx-i', { hasText: /^Content Drawer/ }).first().click(); await sleep(500);
      ok(await ev(() => !document.querySelector('#side .snav [data-act="dw-toggle"]') && !!document.querySelector('#side .sfoot [data-act="dw-toggle"]')), 'unticking it removes the menu item (the footer key returns)');
      await ev(() => { delete S.navVis; refresh(); }); await sleep(300); }

    console.log('Both widths and themes');
    for (const [skin, th] of [['classic', 'dark'], ['classic', 'light'], ['crystal', 'dark'], ['crystal', 'light']]) {
      await ev(([s, t]) => { S.prefs.skin = s; S.prefs.theme = t; applyPrefs(); S.prefs.dwPlace = 'side'; S.prefs.island = true; save(); }, [skin, th]); await goLibrary(); await sleep(300);
      for (const wd of [1100, 1500]) {
        const [cw, chh] = await resize(wd, 900, wd === 1100);
        for (const pl of ['side', 'bottom']) {
          await ev(p => { S.prefs.dwPlace = p; if (DW.open) dwSetPlace(p); }, pl); await press('Control+Space'); await sleep(200);
          const r = await ev(() => { const h = document.querySelector('#dwhost'), b = document.querySelector('#psdrawer'), i = document.querySelector('#dwisl'); const cs = b && getComputedStyle(b), hr = h && h.getBoundingClientRect(), ir = i && i.getBoundingClientRect(); const px = el => { const c = document.createElement('canvas'); c.width = c.height = 1; return null; };
            return { open: !!b, w: hr && hr.width, right: hr && hr.right, bottom: hr && hr.bottom, solid: !!cs && /gradient/.test(cs.backgroundImage) && !/rgba\(\s*\d+,\s*\d+,\s*\d+,\s*0\)/.test(cs.backgroundColor + cs.backgroundImage.slice(0, 5)), ir: ir && [ir.left, ir.right, ir.top, ir.bottom], cut: [...document.querySelectorAll('#dwhost .cdr-head, #dwhost .cdr-bar')].some(e => e.scrollWidth > e.clientWidth + 2 && getComputedStyle(e).overflow !== 'visible' && false), over: document.documentElement.scrollWidth > innerWidth + 1, font: b && getComputedStyle(b).fontFamily }; });
          ok(r.open && !r.over && r.right <= cw + 1 && r.bottom <= chh + 1 && (!r.ir || (r.ir[0] >= 0 && r.ir[1] <= cw && r.ir[3] <= chh)) && /Arial/i.test(r.font || ''), `${skin} ${th}, ${wd} px window (${cw} px page), ${pl}: fits the window, Arial`, r);
          if (wd === 1100 && skin === 'classic' && th === 'light' && pl === 'side') await shot('drawer-left-light');
          if (wd === 1500 && skin === 'classic' && th === 'light' && pl === 'bottom') { await w.locator('#dwisl .dwi-info').click(); await sleep(500); await shot('island-expanded-light'); await K.press('Escape'); await sleep(300); }
          await press('Control+Space');
        }
      }
    }
    await ev(() => { S.prefs.island = false; S.prefs.skin = 'crystal'; S.prefs.theme = 'dark'; S.prefs.dwPlace = 'side'; applyPrefs(); save(); dwSync(); });
    await resize(1500, 950);
    ok(errs.length === 0, 'no page errors', errs);
  } catch (e) { fails++; console.log('  FAIL test crashed: ' + (e && e.stack || e)); }
  console.log(`\n${passes} passed, ${fails} failed`); await app.close().catch(() => { }); process.exit(fails ? 1 : 0);
})();
