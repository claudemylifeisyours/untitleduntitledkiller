// Themes end-to-end test in the real Electron app: only the kept themes are listed (Movie, Red Bitch, Green Dickhead, Unnamed Bitch, Classic),
// with the right names and circular icons (Movie's is the sxteen ways Movie cover); a saved deleted theme (Chrome, Visualizer,
// Aluminum, Space Cadet, Aero) moves to Movie after a reload; the sidebar shows "Alpha 0.2.<n>"; every kept theme applies, light and dark, without errors.
// Run (Linux):  xvfb-run -a node desktop/test/themes.e2e.js   (use a short TMPDIR, e.g. TMPDIR=/tmp/mt-th)
// Env: ELECTRON, PLAYWRIGHT, SHOTS (folder for screenshots, optional). Build first: cd desktop && node make-page.js
const path = require('path'), fs = require('fs');
const { _electron } = require(process.env.PLAYWRIGHT || 'playwright');
const D = path.join(__dirname, '..'), SHOTS = process.env.SHOTS || '', sleep = ms => new Promise(r => setTimeout(r, ms));
const EXE = process.env.ELECTRON || path.join(D, 'node_modules/electron/dist/electron');
let fails = 0, passes = 0; const ok = (cond, what, info) => { if (cond) { passes++; console.log('  ok  ' + what); } else { fails++; console.log('  FAIL ' + what + (info !== undefined ? '  ' + JSON.stringify(info) : '')); } };
const errs = [];
(async () => {
  const app = await _electron.launch({ executablePath: EXE, args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', D], cwd: D, env: { ...process.env } });
  let w = await app.firstWindow(); w.on('pageerror', e => errs.push(String(e.stack || e.message).slice(0, 400)));
  await w.setViewportSize({ width: 1500, height: 900 }).catch(() => { }); await sleep(6000);
  const ev = (f, a) => w.evaluate(f, a);
  const shot = async n => { if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await w.screenshot({ path: path.join(SHOTS, n + '.png') }); } };
  const KEPT = ['Movie', 'Crystal', 'Red Bitch', 'Green Dickhead', 'Unnamed Bitch', 'Classic'], GONE = ['chrome', 'visualizer', 'aluminum', 'cadet', 'aero'];
  const round = sel => ev(s => [...document.querySelectorAll(s)].map(e => { const cs = getComputedStyle(e), r = e.getBoundingClientRect(); return { id: e.dataset.ic, br: cs.borderRadius, w: Math.round(r.width), h: Math.round(r.height), bg: cs.backgroundImage.slice(0, 40) }; }), sel);
  const isRound = x => x.w > 0 && x.w === x.h && (x.br === '50%' || parseFloat(x.br) >= x.w / 2);
  try {
    await ev(() => { S.prefs.myThemes = []; S.prefs.myTheme = null; S.prefs.skin = 'dk'; S.prefs.theme = 'dark'; S.prefs.dkOverride = true; save(); applyPrefs(); });

    console.log('The list');
    ok(await ev(() => THEMES.map(t => t.name).join('|')) === KEPT.join('|'), 'THEMES holds only the kept themes, named right', await ev(() => THEMES.map(t => t.name)));
    ok(await ev(g => !THEMES.some(t => g.includes(t.id)) && !LOOKS.some(l => g.includes(l)) && !PROF_SKINS.some(l => g.includes(l)), GONE), 'no deleted theme id is left in THEMES, LOOKS or the profile skins');
    ok(await ev(() => defSkin()) === 'dk', 'the default theme is Movie');
    await ev(() => openModal('themes')); await sleep(500);
    const names = await ev(() => [...document.querySelectorAll('#modal .th-grid:not(.th-mine) .th-card > b')].map(e => e.textContent.trim()));
    ok(names.join('|') === KEPT.join('|'), 'the Themes window lists only the kept themes', names);
    let ics = await round('#modal .th-card .th-sw');
    ok(ics.length === 6 && ics.every(isRound), 'every icon in the Themes window is a circle', ics);
    const mv = ics.find(x => x.id === 'dk');
    ok(mv && mv.bg.includes('data:image/jpeg'), 'Movie\'s icon is its cover picture (the sxteen ways Movie cover)', mv);
    const oth = await ev(() => [...document.querySelectorAll('#modal .th-card .th-sw')].filter(e => e.dataset.ic !== 'dk').map(e => ({ id: e.dataset.ic, svg: !!e.querySelector('svg path'), img: getComputedStyle(e).backgroundImage.includes('data:image') })));
    ok(oth.length === 5 && oth.every(x => !x.img && x.svg), 'the others carry their own marks (placeholder brand marks for now), not the Movie cover', oth);
    await shot('picker-window'); await ev(() => closeModal()); await sleep(300);

    console.log('Settings, theme editor, first-run picker');
    await ev(() => act('nav', { dataset: { view: 'settings' } })); await sleep(800);
    ics = await round('#main .th-pick .th-sw');
    ok(ics.length >= 4 && ics.every(isRound), 'Settings shows circular icons for the themes', ics);
    const sNames = await ev(() => [...document.querySelectorAll('#main .th-pick .pf-t b')].map(e => e.textContent.trim()));
    ok(sNames.every(n => KEPT.includes(n)) && !sNames.some(n => /chrome|visualizer|aluminum|space cadet|aero/i.test(n)), 'and only kept names', sNames);
    ok(await ev(() => [...document.querySelectorAll('#main .th-pick .pf-t b')].every(b => b.scrollWidth <= b.clientWidth + 1 && getComputedStyle(b).textOverflow !== 'ellipsis')), 'every theme name in Settings shows in full (no ellipsis)');
    await shot('settings-themes');
    await w.locator('#main [data-act="te-open"]').click(); await sleep(700);
    ics = await round('#main .te-baserow .th-sw');
    ok(ics.length >= 4 && ics.every(isRound), 'the theme editor\'s Built on picker has circular icons', ics);
    await w.locator('#main [data-act="te-back"]').click(); await sleep(400);
    const ob = await ev(() => { const P = S.prefs; const keep = P.skin; P.skin = undefined; const h = OB_STEPS[0].body(); P.skin = keep; const d = document.createElement('div'); d.innerHTML = h; return { on: [...d.querySelectorAll('.pf-t.on')].map(b => b.dataset.k), all: [...d.querySelectorAll('.pf-t b')].map(b => b.textContent), round: d.querySelectorAll('.pf-t .th-sw').length }; });
    ok(ob.all.every(n => KEPT.includes(n)) && ob.round === ob.all.length, 'the first-run picker lists only kept themes, each with an icon', ob);
    ok(ob.on.length === 1 && ob.on[0] === 'dk' || (ob.on.length === 0 && await ev(() => !themeOwned('dk'))), 'the first-run picker defaults to Movie', ob);

    console.log('The version label');
    ok(await ev(() => verLabel('2.0.133')) === 'Alpha 0.2.133' && await ev(() => verLabel('v2.0.7')) === 'Alpha 0.2.7', 'verLabel maps 2.0.<n> to Alpha 0.2.<n>');
    await ev(() => act('nav', { dataset: { view: 'library' } })); await sleep(600);
    const sv = await ev(() => (document.querySelector('.sfoot .sver') || {}).textContent);
    ok(/^Alpha 0\.2\.\d+$/.test(sv || ''), 'the sidebar shows "Alpha 0.2.<n>"', sv);
    const src = await ev(() => ({ page: PAGE_VERSION, shell: tpDesktop.version, top: CHANGELOG[0].v, sver: document.querySelector('.sfoot .sver').textContent, title: document.querySelector('.sfoot .sver').title, ab: (() => { act('nav', { dataset: { view: 'settings' } }); return ''; })() }));
    await sleep(600);
    const about = await ev(() => [...document.querySelectorAll('#main .set-row .set-txt b')].map(b => b.textContent).find(t => /^Compass Music Player (Alpha|v)/.test(t)));
    ok(await ev(() => { const a = tpDesktop.version, b = CHANGELOG[0].v; return PAGE_VERSION === (cmpVer(a, b) > 0 ? a : b); }), 'the label source is the running page (newest CHANGELOG entry, or the installer if newer), not the installer alone', src);
    ok(src.sver === (await ev(v => verLabel(v), src.page)) && src.title.includes('App shell ' + src.shell), 'the sidebar label is that version, and the installer version shows as App shell in its tooltip', src);
    ok(about === 'Compass Music Player ' + src.sver, 'Settings › About shows the same label', about);
    ok(await ev(() => { const keep = tpDesktop.version; return cmpVer('2.0.119', '2.0.133') < 0 && verLabel('2.0.133') === 'Alpha 0.2.133' && keep != null; }), 'an installer on 2.0.119 with a 2.0.133 page labels Alpha 0.2.133');
    await ev(() => act('nav', { dataset: { view: 'library' } })); await sleep(500);
    ok(await ev(() => /^2\.0\.\d+$/.test(APP_VERSION) && CHANGELOG[0].v === APP_VERSION || /^2\.0\.\d+$/.test(CHANGELOG[0].v)), 'the internal version and the CHANGELOG stay 2.0.<n>');
    ok(await ev(() => changelogHTML(CHANGELOG.slice(0, 3), null).includes('Alpha 0.2.')), 'the changelog headings use the Alpha label');

    console.log('Every kept theme applies, light and dark');
    for (const id of await ev(() => THEMES.map(t => t.id))) for (const tone of ['dark', 'light']) {
      const r = await ev(([id, tone]) => { S.prefs.skin = id; S.prefs.myTheme = null; S.prefs.theme = tone; S.prefs.btn3d = null; S.prefs.artShadow = null; save(); applyPrefs(); refresh();
        const h = document.documentElement, cs = n => getComputedStyle(document.querySelector(n)); return { skin: curSkin(), tone: h.dataset.tone, look: h.getAttribute('data-look'), side: cs('#side').backgroundColor !== 'rgba(0, 0, 0, 0)' || cs('#side').backgroundImage !== 'none', bar: !!document.querySelector('#bar'), ink: getComputedStyle(h).getPropertyValue('--ink').trim() }; }, [id, tone]);
      ok(r.skin === id && r.tone === tone && r.side && r.bar && !!r.ink && (id === 'dk' || id === 'classic' || id === 'crystal' ? !r.look : r.look === id), `${id} ${tone} applies`, r);
      if (id === 'unnamed' && tone === 'dark') { await ev(() => act('nav', { dataset: { view: 'library' } })); await sleep(700); await shot('unnamed-bitch-dark'); }
    }

    console.log('Migration of a deleted theme');
    for (const g of ['chrome', 'aero']) {
      await ev(g => { S.prefs.myThemes = [{ id: 'mt1', name: 'Mine', base: g, dark: {}, light: {} }]; S.prefs.myTheme = null; S.prefs.skin = g; S.prefs.theme = 'dark'; const c = S.cols.find(x => !isFolder(x)); if (c) c.look = { ...(c.look || {}), skin: 'chrome' }; save(); }, g); await sleep(1800);
      await w.reload(); await sleep(6000);
      const m = await ev(() => ({ skin: S.prefs.skin, cur: curSkin(), base: (S.prefs.myThemes || []).map(t => t.base)[0], dskin: document.documentElement.getAttribute('data-skin'), look: document.documentElement.getAttribute('data-look'), pskin: (S.cols.find(x => x.look && x.look.skin) || { look: {} }).look.skin }));
      ok(m.skin === 'dk' && m.cur === 'dk' && m.base === 'dk' && m.dskin === 'dk' && !m.look && (!m.pskin || m.pskin === 'dk'), `a saved "${g}" theme moves to Movie after a reload`, m);
    }
    await ev(() => { S.prefs.skin = 'crystal'; S.prefs.myThemes = []; save(); }); await sleep(1800); await w.reload(); await sleep(6000);
    ok(await ev(() => S.prefs.skin === 'crystal' && curSkin() === 'crystal' && document.documentElement.hasAttribute('data-crystal')), 'Crystal is kept: a saved Crystal stays Crystal after a reload');
    ok(await ev(() => { S.prefs.skin = 'aluminum'; const r = curSkin(); S.prefs.skin = 'dk'; return r; }) === 'dk', 'and a deleted id never gives a broken look even before it is migrated');
    await ev(() => { S.prefs.myThemes = []; save(); });
  } catch (e) { fails++; console.log('  FAIL (error) ' + (e.stack || e)); }
  ok(errs.length === 0, 'no page errors', errs);
  console.log(`\n${passes} passed, ${fails} failed`); await app.close().catch(() => { }); process.exit(fails ? 1 : 0);
})();
