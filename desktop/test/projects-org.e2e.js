// Projects organisation, end to end in the real Electron app: types (Mixtape, Album, EP, Single), the Projects view all together or grouped by category with the category
// order chosen by the person (up/down and drag, remembered after a restart), and folders that hold any kind of project, each with its own sort (Recent, Name, Type, Date,
// Custom drag order) that can be changed and is remembered per folder.
// Run (Linux): xvfb-run -a -s "-screen 0 1600x1000x24" node desktop/test/projects-org.e2e.js     Build first: cd desktop && node make-page.js
// Env: COMPASS_CFG (an app data folder, used as XDG_CONFIG_HOME; the test replaces its library), SHOTS (screenshots folder, optional), ELECTRON, PLAYWRIGHT.
const path = require('path'), fs = require('fs');
const { _electron } = require(process.env.PLAYWRIGHT || 'playwright');
const D = path.join(__dirname, '..'), SHOTS = process.env.SHOTS || '', sleep = ms => new Promise(r => setTimeout(r, ms));
const EXE = process.env.ELECTRON || path.join(D, 'node_modules/electron/dist/electron');
let fails = 0, passes = 0; const ok = (cond, what, info) => { if (cond) { passes++; console.log('  ok  ' + what); } else { fails++; console.log('  FAIL ' + what + (info !== undefined ? '  ' + JSON.stringify(info).slice(0, 600) : '')); } };
const errs = [];
const launch = () => _electron.launch({ executablePath: EXE, args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', D], cwd: D, env: { ...process.env, ...(process.env.COMPASS_CFG ? { XDG_CONFIG_HOME: process.env.COMPASS_CFG } : {}) } });
async function open() { const app = await launch(), w = await app.firstWindow(); w.on('pageerror', e => errs.push(String(e.stack || e.message).slice(0, 500))); await w.setViewportSize({ width: 1500, height: 950 }).catch(() => { }); await sleep(6000); return { app, w }; }
(async () => {
  let { app, w } = await open(); const ev = (f, a) => w.evaluate(f, a);
  const shot = async n => { if (!SHOTS) return; fs.mkdirSync(SHOTS, { recursive: true }); for (const t of ['dark', 'light']) { await ev(t => { S.prefs.theme = t; applyPrefs(); }, t); await sleep(500); await w.screenshot({ path: path.join(SHOTS, n + '-' + t + '.png') }); } await ev(() => { S.prefs.theme = 'dark'; applyPrefs(); }); };
  try {
    await ev(() => { try { obClose('skip'); } catch (e) { } S.prefs.theme = 'dark'; S.prefs.island = false; applyPrefs();
      S.cols = S.cols.filter(c => c.example); const mk = (name, type, o) => { const c = newProject(name); c.type = type; c.mine = false; c.artists = ['Test']; Object.assign(c, o || {}); S.cols.push(c); return c; };
      window.__p = { m1: mk('Zed Tape', 'mixtape', { created: 5e12 + 1, targetDate: '2026-03-01' }), a1: mk('Alpha Album', 'album', { created: 5e12 + 2, targetDate: '2026-05-01' }), e1: mk('Mid EP', 'ep', { created: 5e12 + 3, targetDate: '2026-01-01' }), s1: mk('Solo Single', 'single', { created: 5e12 + 4, targetDate: '2026-09-01' }), a2: mk('Beta Album', 'album', { created: 5e12 + 5, targetDate: '2026-07-01' }), m2: mk('Alpha Tape', 'mixtape', { created: 5e12 + 6, targetDate: '2026-06-01' }) };
      S.libTab = 'projects'; S.libSort = 'name'; S.libGroup = 'all'; S.libCats = null; S.view = 'library'; save(); refresh(); });
    await sleep(800);
    const names = () => ev(() => [...document.querySelectorAll('#main .pgrid .acard:not(.acard-new) .acard-t')].map(x => x.textContent.trim()));
    const secs = () => ev(() => [...document.querySelectorAll('#main .lib-cat')].map(s => s.dataset.cat + ':' + [...s.querySelectorAll('.acard-t')].map(x => x.textContent.trim()).join('|')));
    ok(/Mixtape/.test(await ev(() => JSON.stringify(KINDS))) && await ev(() => [...Object.keys(KINDS)].join() === 'album,ep,mixtape,single,folder'), 'project types: Album, EP, Mixtape, Single (and Folder)');
    ok(await ev(() => { openModal && 0; return true; }), 'setup');
    /* ---------- all together ---------- */
    ok((await names()).join() === 'Alpha Album,Alpha Tape,Beta Album,Mid EP,Solo Single,Zed Tape', 'all together: one list, sorted by name', await names());
    ok(await ev(() => !document.querySelector('#main .lib-cat') && [...document.querySelectorAll('.lib-grp button')].map(b => b.textContent).join() === 'All together,By category'), 'the toolbar offers All together / By category');
    await shot('projects-all');
    /* ---------- by category ---------- */
    await w.click('.lib-grp [data-k="type"]'); await sleep(500);
    ok((await secs()).join(' ') === 'album:Alpha Album|Beta Album ep:Mid EP mixtape:Alpha Tape|Zed Tape single:Solo Single', 'grouped: Albums, EPs, Mixtapes, Singles (default order), each sorted by name', await secs());
    ok(await ev(() => [...document.querySelectorAll('.lib-cath')].map(h => h.textContent.replace(/\s+/g, ' ').trim()).join() === 'Albums 2,EPs 1,Mixtapes 2,Singles 1'), 'each category has a heading with its count');
    await shot('projects-grouped');
    await w.click('[data-act="lib-cats"]'); await sleep(400);
    ok(await ev(() => document.querySelectorAll('#coov .lib-catr').length === 5 && /Category order/.test(document.querySelector('#coov').textContent)), 'Order…: a dialog lists the categories (Folders, Albums, EPs, Mixtapes, Singles)');
    await shot('category-order');
    await w.locator('#coov .lib-catr[data-cat="single"] [data-d="-1"]').click(); await w.locator('#coov .lib-catr[data-cat="single"] [data-d="-1"]').click(); await sleep(300);
    ok((await ev(() => S.libCats.join())) === 'folder,album,single,ep,mixtape' && (await secs()).map(x => x.split(':')[0]).join() === 'album,single,ep,mixtape', 'up arrow moves Singles above EPs and Mixtapes', await ev(() => S.libCats));
    await w.locator('#coov .lib-catr[data-cat="album"] [data-d="1"]').click(); await sleep(300);
    ok((await secs()).map(x => x.split(':')[0]).join() === 'single,album,ep,mixtape', 'down arrow moves Albums below Singles');
    /* drag Mixtapes to the top (the folder row is first, drop on the Singles row's upper half) */
    const src = w.locator('#coov .lib-catr[data-cat="mixtape"]'), dst = w.locator('#coov .lib-catr[data-cat="single"]'); const bx = await dst.boundingBox();
    await src.dragTo(dst, { targetPosition: { x: 40, y: 3 } }); await sleep(400);
    ok((await ev(() => S.libCats.join())) === 'folder,mixtape,single,album,ep' && (await secs()).map(x => x.split(':')[0]).join() === 'mixtape,single,album,ep', 'dragging a row reorders the categories', await ev(() => S.libCats));
    await w.click('#coov [data-act="co-close"]'); await sleep(200);
    await shot('projects-reordered');
    /* ---------- folders: any kind of project, each with its own sort ---------- */
    const F = await ev(() => { const f = newProject('Summer sessions'); f.type = 'folder'; f.kids = []; f.mine = false; f.artists = []; S.cols.push(f); const p = window.__p; [p.m1, p.a1, p.e1, p.s1].forEach(c => intoFolder(c.id, f.id, true)); save(); refresh(); return f.id; });
    ok(await ev(f => kidsOf(col(f)).map(c => c.type).sort().join() === 'album,ep,mixtape,single', F), 'a folder holds a mixtape, an album, an EP and a single');
    ok((await secs()).some(s => /^folder:Summer sessions/.test(s)), 'the folder shows in the Folders category');
    await ev(f => { S.view = 'collection'; S.colId = f; refresh(); }, F); await sleep(700);
    const kids = () => ev(() => [...document.querySelectorAll('.fkids .acard .acard-t')].map(x => x.textContent.trim()).join());
    ok(await ev(() => !!document.querySelector('.fkids select[data-fsort]')), 'the folder page has its own sort field');
    await shot('folder-sort');
    const order = {};
    for (const [k, want] of [['name', 'Alpha Album,Mid EP,Solo Single,Zed Tape'], ['type', 'Alpha Album,Mid EP,Zed Tape,Solo Single'], ['date', 'Solo Single,Alpha Album,Zed Tape,Mid EP'], ['recent', 'Solo Single,Mid EP,Alpha Album,Zed Tape']]) { await w.selectOption('.fkids select[data-fsort]', k); await sleep(400); order[k] = await kids(); ok(order[k] === want, 'folder sort ' + k, order[k]); }
    ok((await ev(f => col(f).sort, F)) === 'recent', 'the sort is stored on the folder');
    await w.selectOption('.fkids select[data-fsort]', 'custom'); await sleep(400);
    const cust0 = await kids(); const cards = w.locator('.fkids .acard'); const n = await cards.count();
    await cards.nth(n - 1).dragTo(cards.nth(0), { targetPosition: { x: 8, y: 60 } }); await sleep(500);
    const cust1 = await kids();
    ok(n === 4 && cust1 !== cust0 && cust1.split(',')[0] === cust0.split(',')[3], 'Custom: dragging a project to the front reorders the folder', [cust0, cust1]);
    ok((await ev(f => col(f).sort, F)) === 'custom' && (await ev(f => kidsOf(col(f)).map(c => c.name).join(), F)) === cust1, 'the custom order is stored as the folder order');
    await w.selectOption('.fkids select[data-fsort]', 'name'); await sleep(300);
    ok((await kids()) === 'Alpha Album,Mid EP,Solo Single,Zed Tape', 'the sort can be changed back at any time');
    await w.selectOption('.fkids select[data-fsort]', 'custom'); await sleep(300); ok(await kids() === cust1, 'Custom comes back as the person left it');
    /* a second folder keeps its own sort */
    const F2 = await ev(([a2, m2]) => { const f = newProject('Other folder'); f.type = 'folder'; f.kids = []; f.mine = false; f.artists = []; S.cols.push(f); intoFolder(m2, f.id, true); intoFolder(a2, f.id, true); f.sort = 'type'; save(); return f.id; }, [await ev(() => __p.a2.id), await ev(() => __p.m2.id)]);
    ok((await ev(([a, b]) => [col(a).sort, col(b).sort].join(), [F, F2])) === 'custom,type', 'each folder keeps its own sort');
    /* ---------- remembered after a restart ---------- */
    await ev(() => { S.view = 'library'; S.libGroup = 'type'; save(); }); await sleep(1500); await app.close(); ({ app, w } = await open());
    ok(await w.evaluate(([f, f2]) => S.libGroup === 'type' && S.libCats.join() === 'folder,mixtape,single,album,ep' && col(f).sort === 'custom' && col(f2).sort === 'type', [F, F2]), 'grouping, category order and each folder\'s sort are remembered after a restart');
    ok(errs.length === 0, 'no page errors', errs);
  } catch (e) { fails++; console.log('  FAIL crashed: ' + (e.stack || e)); }
  try { await app.close(); } catch (e) { }
  console.log(fails ? `\n${fails} failed, ${passes} passed` : `\nall ${passes} passed`); process.exit(fails ? 1 : 0);
})();
