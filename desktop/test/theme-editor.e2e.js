// App theme editor end-to-end test in the real Electron app (bh-themeed): opening it from Settings and from the Themes window, fonts from
// the computer's installed fonts (search, previews, a missing font falls back to Arial), text colour, accent, light and dark versions,
// the contrast warning, corner roundness, save, rename, use, a restart, a project's look as an app theme, delete, and the
// theme-specific 3D buttons and cover shadow (Classic turns them off, switching back on holds, Movie turns them on). Also: a project's
// Text & fonts choices apply live, even while the style overrides project themes.
// Run (Linux):  xvfb-run -a node desktop/test/theme-editor.e2e.js
// Env: ELECTRON (electron binary), PLAYWRIGHT (module path), COMPASS_CFG (a copy of an app data folder holding at least one project with
// songs; used as XDG_CONFIG_HOME, so it must contain "Tamed Player"; the test changes it), SHOTS (folder for screenshots, optional).
// Build first: cd desktop && node make-page.js
const path = require('path'), fs = require('fs');
const { _electron } = require(process.env.PLAYWRIGHT || 'playwright');
const D = path.join(__dirname, '..'), SHOTS = process.env.SHOTS || '', sleep = ms => new Promise(r => setTimeout(r, ms));
const EXE = process.env.ELECTRON || path.join(D, 'node_modules/electron/dist/electron'), CFG = process.env.COMPASS_CFG;
let fails = 0, passes = 0; const ok = (cond, what, info) => { if (cond) { passes++; console.log('  ok  ' + what); } else { fails++; console.log('  FAIL ' + what + (info !== undefined ? '  ' + JSON.stringify(info) : '')); } };
const launch = () => _electron.launch({ executablePath: EXE, args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', D], cwd: D, env: { ...process.env, ...(CFG ? { XDG_CONFIG_HOME: CFG } : {}) } });
const errs = [];
(async () => {
  let app = await launch(), w = await app.firstWindow(); w.on('pageerror', e => errs.push(String(e.stack || e.message).slice(0, 400)));
  await w.setViewportSize({ width: 1500, height: 900 }).catch(() => { }); await sleep(6000);
  const shot = async n => { if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await w.screenshot({ path: path.join(SHOTS, n + '.png') }); } };
  const ev = (f, a) => w.evaluate(f, a);
  const nav = v => ev(v => act('nav', { dataset: { view: v } }), v).then(() => sleep(700));
  const rootVar = k => ev(k => getComputedStyle(document.documentElement).getPropertyValue(k).trim(), k);
  const bodyFont = () => ev(() => getComputedStyle(document.body).fontFamily);
  const attrs = () => ev(() => { const r = document.documentElement; return { flat: r.hasAttribute('data-flatbtn'), b3: r.hasAttribute('data-btn3d'), noSh: r.hasAttribute('data-noartsh') }; });
  const pickColour = async (k, v) => { await w.locator(`#main input[data-tec="${k}"]`).fill(v); await sleep(250); };
  const confirm = async () => { await w.locator('#modal [data-act="confirm-ok"]').click(); await sleep(500); };
  try {
    await ev(() => { S.prefs.myThemes = []; S.prefs.myTheme = null; S.prefs.skin = 'dk'; S.prefs.btn3d = null; S.prefs.artShadow = null; S.prefs.dkOverride = true; S.prefs.theme = 'dark'; save(); applyPrefs(); });

    console.log('Opening the editor');
    await nav('settings');
    await w.locator('#main [data-act="te-open"]').click(); await sleep(600);
    ok(await w.locator('#main .te h1').innerText() === 'App theme editor', 'Settings › App theme editor opens the editor');
    ok(await w.locator('#main [data-act="te-back"]').count() === 1, 'it is a screen inside Settings, with a back button');
    await w.locator('#main [data-act="te-back"]').click(); await sleep(500);
    ok(await w.locator('#main .te').count() === 0 && await w.locator('#main [data-act="te-open"]').count() === 1, 'Back goes to Settings');
    await ev(() => openModal('themes')); await sleep(400);
    await w.locator('#modal [data-act="te-open"]').first().click(); await sleep(600);
    ok(await w.locator('#main .te h1').count() === 1 && !(await ev(() => UI.modal)), 'the Themes window links to the editor (and closes)');
    ok(await ev(() => UI.te.d.base) === 'dk' && !(await ev(() => UI.te.id)), 'a new theme starts from the theme in use (Movie)');

    console.log('Fonts');
    await w.locator('#main [data-act="te-fopen"][data-k="font"]').click(); await sleep(1500);
    const nFonts = await w.locator('#te-flist .te-fi').count();
    ok(nFonts > 5, 'the font list shows the fonts installed on this computer', nFonts);
    ok(await ev(() => [...document.querySelectorAll('#te-flist .te-fi')].slice(0, 8).every(b => b.style.fontFamily.includes(b.dataset.k))), 'each font is previewed in its own face');
    await w.locator('#te-fq').fill('serif'); await sleep(300);
    const names = await ev(() => [...document.querySelectorAll('#te-flist .te-fi')].map(b => b.dataset.k));
    ok(names.length > 0 && names.every(n => /serif/i.test(n)), 'the search box narrows the list', names);
    const pick = names.find(n => n !== 'Arial');
    await w.locator(`#te-flist .te-fi[data-k="${pick}"]`).click(); await sleep(400);
    ok((await bodyFont()).startsWith(`"${pick}"`) && (await bodyFont()).includes('Arial'), 'the app font applies to the whole app right away, with Arial behind it', await bodyFont());
    await w.locator('#main [data-act="te-fopen"][data-k="tfont"]').click(); await sleep(600);
    await w.locator('#te-fq').fill('mono'); await sleep(300);
    const mono = await ev(() => [...document.querySelectorAll('#te-flist .te-fi')].map(b => b.dataset.k).find(n => n));
    if (mono) { await w.locator(`#te-flist .te-fi[data-k="${mono}"]`).click(); await sleep(400); }
    ok(!mono || (await ev(() => getComputedStyle($('#main .te h1')).fontFamily)).startsWith(`"${mono}"`), 'the title font applies to headings', mono);
    ok(await ev(() => { const x = document.createElement('canvas').getContext('2d'), t = 'Compass Music Player 0123'; x.font = '30px ' + myFontStack('No Such Font Installed'); const a = x.measureText(t).width; x.font = '30px Arial'; return Math.abs(a - x.measureText(t).width) < .01; }), 'a font that is not installed falls back to Arial');
    await ev(() => { $('#main').scrollTop = 0; }); await sleep(200); await shot('editor-dark');

    console.log('Colours');
    await pickColour('accent', '#ff8800');
    ok(await rootVar('--accent') === '#ff8800', 'the accent applies to the app as you pick it', await rootVar('--accent'));
    await pickColour('ink', '#f5f0e6');
    ok(await ev(() => getComputedStyle(document.body).color) === 'rgb(245, 240, 230)', 'the text colour applies to the app', await ev(() => getComputedStyle(document.body).color));
    await pickColour('bg', '#14101c'); await pickColour('panel', '#221a2e');
    ok(await w.locator('#te-warn .te-warn.ok').count() === 1, 'readable colours: no warning');
    await pickColour('ink', '#2a2a2a');
    ok(await w.locator('#te-warn .te-warn.bad').count() === 1 && /4\.5:1/.test(await w.locator('#te-warn').innerText()), 'text under 4.5:1 on the background shows a warning', await w.locator('#te-warn').innerText());
    await pickColour('ink', '#f5f0e6');
    ok(await w.locator('#te-warn .te-warn.ok').count() === 1, 'and the warning goes when it is readable again');
    await w.locator('#main [data-act="te-tone"][data-k="light"]').click(); await sleep(500);
    ok(await ev(() => document.documentElement.dataset.tone) === 'light' && !(await rootVar('--accent')).includes('ff8800'), 'the light version has its own colours (the app shows it while you edit it)');
    await pickColour('accent', '#b04a00'); await pickColour('bg', '#f4efe6');
    await ev(() => { $('#main').scrollTop = 0; }); await sleep(200); await shot('editor-light');
    await w.locator('#main [data-act="te-tone"][data-k="dark"]').click(); await sleep(500);
    ok(await rootVar('--accent') === '#ff8800', 'back to the dark version');
    await w.locator('#te-r').fill('3'); await sleep(300);
    ok(await ev(() => getComputedStyle($('#main [data-act="te-save"]')).borderTopLeftRadius) === '3px', 'corner roundness applies to buttons');
    await w.locator('#main .switch[data-act="te-tog"][data-k="btn3d"]').click(); await sleep(300);
    ok((await attrs()).flat && await ev(() => UI.te.d.btn3d === false), 'the 3D buttons switch previews flat buttons');

    console.log('Save, rename, use');
    await w.locator('#main [data-act="te-save"]').click(); await sleep(400);
    const tid = await ev(() => UI.te.id);
    ok(!!tid && await ev(() => S.prefs.myThemes.length) === 1 && await ev(() => !S.prefs.myTheme), 'Save keeps it as one of your themes (not in use yet)');
    await w.locator('#te-name').fill('Ember Test'); await w.locator('#te-name').press('Tab'); await sleep(400);
    ok(await ev(id => myTheme(id).name, tid) === 'Ember Test', 'renaming a saved theme saves the new name');
    await w.locator('#main [data-act="te-apply"]').click(); await sleep(500);
    ok(await ev(() => S.prefs.myTheme) === tid && await ev(() => S.prefs.skin) === 'dk', 'Use as app theme makes it the app theme (on its Movie base)');
    await w.locator('#main [data-act="te-back"]').click(); await sleep(500);
    ok(await w.locator(`#main [data-act="pref-skin"][data-k="my:${tid}"].on`).count() === 1, 'Settings › Style lists it, in use');
    await nav('library');
    ok((await bodyFont()).startsWith(`"${pick}"`) && await rootVar('--accent') === '#ff8800' && (await attrs()).flat, 'it applies everywhere: font, accent and flat buttons', [await bodyFont(), await rootVar('--accent')]);
    await shot('app-custom-dark');
    await ev(() => { S.prefs.theme = 'light'; applyPrefs(); }); await sleep(500);
    ok(await rootVar('--accent') === '#b04a00', 'in light it uses its light version');
    await shot('app-custom-light');
    await ev(() => { S.prefs.theme = 'dark'; save(); applyPrefs(); }); await sleep(300);

    console.log('Restart');
    await ev(() => save()); await sleep(400); await app.close(); app = null;
    app = await launch(); w = await app.firstWindow(); w.on('pageerror', e => errs.push('restart: ' + String(e.stack || e.message).slice(0, 400)));
    await w.setViewportSize({ width: 1500, height: 900 }).catch(() => { }); await sleep(6000);
    ok(await ev(() => S.prefs.myTheme) === tid && await ev(() => document.documentElement.hasAttribute('data-myth')), 'after a restart your theme is still in use');
    ok((await bodyFont()).startsWith(`"${pick}"`) && await rootVar('--accent') === '#ff8800' && (await attrs()).flat, 'with its font, accent and flat buttons', [await bodyFont(), await rootVar('--accent')]);
    await ev(() => openModal('themes')); await sleep(400);
    ok(await w.locator(`#modal .th-mine .th-card.on[data-my="${tid}"]`).count() === 1 && await w.locator('#modal .th-card.on').count() === 1, 'the Themes window shows it under Your themes, in use');
    await ev(() => closeModal()); await sleep(200);

    console.log('3D buttons and cover shadow follow the theme');
    await nav('settings');
    await w.locator('#main [data-act="pref-skin"][data-k="classic"]').click(); await sleep(500);
    let A = await attrs(); ok(A.flat && A.noSh && await ev(() => !S.prefs.myTheme), 'picking Classic turns 3D buttons and the cover shadow off', A);
    await w.locator('#main .switch[data-k="btn3d"]').click(); await w.locator('#main .switch[data-k="artShadow"]').click(); await sleep(300);
    A = await attrs(); ok(A.b3 && !A.noSh, 'you can turn them back on', A);
    await nav('library'); await nav('settings');
    A = await attrs(); ok(A.b3 && !A.noSh && await w.locator('#main .switch[data-k="btn3d"][aria-checked="true"]').count() === 1, 'and that holds', A);
    await ev(() => { S.themeGifts = [...new Set([...(S.themeGifts || []), 'dk'])]; }); /* Movie comes with owning the Movie release: the fixture has none, so it is gifted */
    await ev(() => act('pref-skin', { dataset: { k: 'dk' } })); await sleep(500);
    A = await attrs(); ok(A.b3 && !A.noSh, 'picking Movie turns them on', A);
    await ev(() => act('pref-skin', { dataset: { k: 'crystal' } })); await sleep(500);
    A = await attrs(); ok(A.flat && !A.noSh, 'Crystal starts with flat buttons (owner) and keeps the cover shadow', A);
    await ev(() => act('pref-skin', { dataset: { k: 'dk' } })); await sleep(500);
    await w.locator('#main [data-act="pref-skin"][data-k="nightshift"]').click(); await sleep(500);
    A = await attrs(); ok(A.flat && A.noSh, 'Night Shift turns them off', A);
    await w.locator('#main .switch[data-k="btn3d"]').click(); await sleep(200);
    await w.locator(`#main [data-act="pref-skin"][data-k="my:${tid}"]`).click(); await sleep(500);
    A = await attrs(); ok(A.flat && !A.noSh && await ev(() => S.prefs.myTheme) === tid, 'picking your theme gives it what it was saved with (flat buttons, with the shadow)', A);

    console.log('Project Text & fonts');
    const pid = await ev(() => { const c = S.cols.find(x => !isFolder(x) && canTheme(x) && x.tracks.length && !x.archived); if (c) { c.look = { ...(c.look || {}), text: {} }; save(); } return c && c.id; });
    ok(!!pid, 'there is a project with songs'); if (!pid) throw new Error('no project');
    await ev(() => { S.prefs.myTheme = null; S.prefs.skin = 'dk'; S.prefs.dkOverride = true; save(); applyPrefs(); });
    await ev(id => act('col', { dataset: { id } }), pid); await sleep(1200);
    await ev(id => openModal('looktext', id), pid); await sleep(500);
    await w.locator('#modal input[type="color"][data-lkpart="title"]').fill('#ff2266'); await sleep(400);
    ok(await ev(() => getComputedStyle($('#main .title-in')).color) === 'rgb(255, 34, 102)' && await ev(() => skinOver()), 'a Text & fonts colour shows on the page as you pick it, while Movie overrides project themes');
    await w.locator('#modal select[data-lkpart="title"]').selectOption('Courier New'); await sleep(300);
    ok((await ev(() => getComputedStyle($('#main .title-in')).fontFamily)).includes('Courier New'), 'and so does a font');
    const steady = async what => { const s = []; await sleep(700); /* let the colour transitions of the step before finish: the check is for flicker, not for a fade that is still running */ await ev(() => { window.__inkN = 0; window.__inkMo = window.__inkMo || new MutationObserver(m => { window.__inkN += m.length; }); __inkMo.observe(document.body, { subtree: true, attributes: true, attributeFilter: ['data-ink', 'data-ink-k', 'data-ink-s'] }); });
      for (let i = 0; i < 20; i++) { s.push(await ev(() => [$('#lookcss').textContent, ($('#inkguard') || {}).textContent, getComputedStyle($('#main .title-in')).color, ...[...document.querySelectorAll('#main .pmeta, #main .list .row .meta b, #main .playbig, #main .pbtn')].slice(0, 6).map(e => getComputedStyle(e).color)].join('|'))); await sleep(100); }
      const n = await ev(() => window.__inkN); ok(new Set(s).size === 1 && n < 4, what + ': the page stays steady for 2 seconds (no flicker)', { states: new Set(s).size, inkChanges: n }); };
    await steady('after a title colour and font');
    await w.locator('#modal .lt-sw[data-act="look-sw"][data-id="all"]').first().click(); await sleep(300); /* the cover's own colour for the whole page: dark on a dark page, so the contrast guard steps in */
    await steady('after a whole-page colour');
    await w.locator('#modal select[data-lkpart="all"]').selectOption('Georgia'); await sleep(300);
    await steady('after a whole-page font');
    ok(await ev(() => getComputedStyle($('#main .pmeta')).fontFamily.includes('Georgia') && skinOver()), 'the whole-page font applies while Movie overrides project themes');
    await ev(() => closeModal()); await sleep(300);
    await steady('with the window closed');
    await nav('library');
    ok(await ev(() => !document.getElementById('lookcss').textContent.includes('body[data-view="collection"]') || [...document.querySelectorAll('#main .list .row .meta b')].every(b => getComputedStyle(b).color !== 'rgb(255, 34, 102)')), 'a project\'s text colours stay on its own page');

    console.log('A project\'s look as an app theme');
    await ev(id => act('col', { dataset: { id } }), pid); await sleep(800);
    await ev(id => act('look-open', { dataset: { id } }), pid); await sleep(500);
    await w.locator('#modal [data-act="look-asapp"]').click(); await sleep(700);
    const pt = await ev(id => { const t = myActive(); return t && { from: t.from, name: t.name, dark: t.dark, light: t.light, tfont: t.tfont, n: S.prefs.myThemes.length, pname: col(id).name }; }, pid);
    ok(pt && pt.from === pid && pt.n === 2 && pt.name.startsWith(pt.pname.slice(0, 20)), 'Use as app theme makes a new app theme from the project and uses it', pt);
    ok(pt && /^#[0-9a-f]{6}$/.test(pt.dark.bg) && /^#[0-9a-f]{6}$/.test(pt.dark.accent) && /^#[0-9a-f]{6}$/.test(pt.light.bg) && pt.tfont === 'Courier New', 'with the project\'s colours for light and dark, and its title font', pt);
    await nav('library');
    ok(await ev(() => document.documentElement.hasAttribute('data-mybg') && getComputedStyle(document.body).backgroundImage.includes('gradient')), 'its gradient fills the app everywhere');
    ok(await ev(() => { const r = teRGB(myActive().dark.accent), b = teRGB(myActive().dark.panel); return teRatio(r, b) >= 3; }), 'its accent is readable on its panels');

    console.log('Delete');
    await ev(() => openModal('themes')); await sleep(400);
    await w.locator(`#modal .th-card[data-my="${tid}"] [data-act="te-open"]`).click(); await sleep(600);
    ok(await ev(() => UI.te && UI.te.id) === tid, 'Edit in the Themes window opens that theme in the editor');
    await w.locator('#main [data-act="te-del"]').click(); await sleep(400); await confirm();
    ok(await ev(id => !myTheme(id) && S.prefs.myThemes.length === 1, tid), 'Delete removes it');
    ok(await w.locator(`#main #te-which option[value="${tid}"]`).count() === 0, 'and it is gone from the editor\'s list');
    const pti = await ev(() => S.prefs.myTheme);
    await ev(id => openModal('themes'), null); await sleep(300); await w.locator(`#modal .th-card[data-my="${pti}"] [data-act="te-open"]`).click(); await sleep(500);
    await w.locator('#main [data-act="te-del"]').click(); await sleep(400); await confirm();
    ok(await ev(() => !S.prefs.myTheme && UI.te && !UI.te.id), 'deleting the theme in use stops using it; the editor starts a new one');
    await w.locator('#main [data-act="te-back"]').click(); await sleep(400);
    ok(await ev(() => !document.documentElement.hasAttribute('data-myth') && !document.documentElement.style.getPropertyValue('--accent') && curSkin() === 'dk'), 'and the app is back on its style', await ev(() => document.documentElement.getAttribute('style')));
  } catch (e) { fails++; console.log('  FAIL (error) ' + (e.stack || e)); }
  ok(errs.length === 0, 'no page errors', errs);
  console.log(`\n${passes} passed, ${fails} failed`); if (app) await app.close().catch(() => { }); process.exit(fails ? 1 : 0);
})();
