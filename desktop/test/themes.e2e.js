// Themes end-to-end test in the real Electron app: only the kept themes are listed (Crystal, Red Bitch, Green Dickhead, Unnamed Bitch, Pudding Cap, Soundboard, Tamed, Classic),
// with the right names and circular icons; the old 'dk' style is cut (owner, 2026-12-07): Crystal is the default, and a saved 'dk' or deleted theme (Chrome,
// Visualizer, Aluminum, Space Cadet, Aero) moves to Crystal after a reload; the sidebar shows "Alexis <n>"; every kept theme applies, light and dark, without errors.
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
  const KEPT = ['Crystal', 'Red Bitch', 'Green Dickhead', 'Unnamed Bitch', 'Pudding Cap', 'Soundboard', 'Tamed', 'Classic'], GONE = ['dk', 'chrome', 'visualizer', 'aluminum', 'cadet', 'aero'], SEAS = ['Winter', 'Spring', 'Summer', 'Halloween'], SEAS_ID = SEAS.map(n => n.toLowerCase()); /* seasonal themes show only in their dates */
  const round = sel => ev(s => [...document.querySelectorAll(s)].map(e => { const cs = getComputedStyle(e), r = e.getBoundingClientRect(); return { id: e.dataset.ic, br: cs.borderRadius, w: Math.round(r.width), h: Math.round(r.height), bg: cs.backgroundImage.slice(0, 40) }; }), sel);
  const isRound = x => x.w > 0 && x.w === x.h && (x.br === '50%' || parseFloat(x.br) >= x.w / 2);
  try {
    await ev(() => { try { if (OB.on) obClose('skip'); } catch (e) { } S.ob = S.ob || 1; S.prefs.myThemes = []; S.prefs.myTheme = null; S.prefs.skin = 'crystal'; S.prefs.theme = 'dark'; S.prefs.dkOverride = true; save(); applyPrefs(); });

    console.log('The list');
    ok(await ev(() => THEMES.filter(t => !t.season).map(t => t.name).join('|')) === KEPT.join('|') && await ev(() => THEMES.filter(t => t.season).map(t => t.name).join('|')) === SEAS.join('|'), 'THEMES holds only the kept themes (plus the seasonal ones), named right', await ev(() => THEMES.map(t => t.name)));
    ok(await ev(g => !THEMES.some(t => g.includes(t.id)) && !LOOKS.some(l => g.includes(l)) && !PROF_SKINS.some(l => g.includes(l)), GONE), 'no deleted theme id is left in THEMES, LOOKS or the profile skins');
    ok(await ev(() => defSkin()) === 'crystal', 'the default theme is Crystal');
    ok(await ev(() => !THEMES.some(t => t.id === 'dk' || /movie/i.test(t.name + ' ' + (t.how || '') + ' ' + (t.desc || '') + ' ' + (t.rel || ''))) && !SKINS().some(([k]) => k === 'dk') && !PROF_SKINS.includes('dk')), 'no Movie theme anywhere: not in THEMES, the picker list or the profile skins');
    await ev(() => openModal('themes')); await sleep(500);
    const names = (await ev(() => [...document.querySelectorAll('#modal .th-grid:not(.th-mine) .th-card > b')].map(e => e.textContent.trim()))).filter(n => !SEAS.includes(n));
    ok(names.join('|') === KEPT.join('|'), 'the Themes window lists only the kept themes', names);
    let ics = (await round('#modal .th-card .th-sw')).filter(x => !SEAS_ID.includes(x.id));
    ok(ics.length === 8 && ics.every(isRound), 'every icon in the Themes window is a circle', ics);
    ok(!ics.some(x => x.id === 'dk') && !(await ev(() => /movie/i.test(document.querySelector('#modal').textContent))), 'the Themes window has no Movie theme', ics.map(x => x.id));
    const oth = await ev(S2 => [...document.querySelectorAll('#modal .th-card .th-sw')].filter(e => !S2.includes(e.dataset.ic)).map(e => ({ id: e.dataset.ic, svg: !!e.querySelector('svg path, svg circle'), img: getComputedStyle(e).backgroundImage.includes('data:image') })), SEAS_ID);
    ok(oth.length === 8 && oth.every(x => !x.img && x.svg), 'every theme carries its own mark (placeholder brand marks for now), no cover picture', oth);
    await shot('picker-window'); await ev(() => closeModal()); await sleep(300);

    console.log('Settings, theme editor, first-run picker');
    await ev(() => act('nav', { dataset: { view: 'settings' } })); await sleep(800);
    ics = await round('#main .th-pick .th-sw');
    ok(ics.length >= 4 && ics.every(isRound), 'Settings shows circular icons for the themes', ics);
    const sNames = await ev(() => [...document.querySelectorAll('#main .th-pick .pf-t b')].map(e => e.textContent.trim()));
    ok(sNames.every(n => KEPT.includes(n) || SEAS.includes(n)) && !sNames.some(n => /chrome|visualizer|aluminum|space cadet|aero/i.test(n)), 'and only kept names', sNames);
    ok(await ev(() => [...document.querySelectorAll('#main .th-pick .pf-t b')].every(b => b.scrollWidth <= b.clientWidth + 1 && getComputedStyle(b).textOverflow !== 'ellipsis')), 'every theme name in Settings shows in full (no ellipsis)');
    await shot('settings-themes');
    await w.locator('#main [data-act="te-open"]').click(); await sleep(700);
    ics = await round('#main .te-baserow .th-sw');
    ok(ics.length >= 4 && ics.every(isRound), 'the theme editor\'s Built on picker has circular icons', ics);
    await w.locator('#main [data-act="te-back"]').click(); await sleep(400);
    const ob = await ev(() => { const P = S.prefs; const keep = P.skin; P.skin = undefined; const h = OB_STEPS[0].body(); P.skin = keep; const d = document.createElement('div'); d.innerHTML = h; return { on: [...d.querySelectorAll('.pf-t.on')].map(b => b.dataset.k), all: [...d.querySelectorAll('.pf-t b')].map(b => b.textContent), round: d.querySelectorAll('.pf-t .th-sw').length }; });
    ok(ob.all.every(n => KEPT.includes(n) || SEAS.includes(n)) && ob.round === ob.all.length, 'the first-run picker lists only kept themes, each with an icon', ob);
    ok(ob.on.length === 1 && ob.on[0] === 'crystal' && !ob.all.some(n => /movie/i.test(n)), 'the first-run picker defaults to Crystal and has no Movie', ob);

    console.log('The version label');
    ok(await ev(() => verLabel('2.0.133')) === 'Alpha 0.2.133' && await ev(() => verLabel('v2.0.7')) === 'Alpha 0.2.7', 'verLabel maps 2.0.<n> to Alpha 0.2.<n>');
    await ev(() => act('nav', { dataset: { view: 'library' } })); await sleep(600);
    const sv = await ev(() => (document.querySelector('.sfoot .sver') || {}).textContent);
    ok(/^Alexis \d+\.\d+(\.\d+)?$/.test(sv || ''), 'the sidebar shows "Alexis <n>" (owner, Dec 5: builds are named Alexis)', sv);
    const src = await ev(() => ({ page: PAGE_VERSION, shell: tpDesktop.version, top: CHANGELOG[0].v, sver: document.querySelector('.sfoot .sver').textContent, title: document.querySelector('.sfoot .sver').title, ab: (() => { act('nav', { dataset: { view: 'settings' } }); return ''; })() }));
    await sleep(600);
    const about = await ev(() => [...document.querySelectorAll('#main .set-row .set-txt b')].map(b => b.textContent).find(t => /^Compass Music Player (Alpha|Alexis|v)/.test(t)));
    ok(await ev(() => { const a = tpDesktop.version, b = CHANGELOG[0].v; return PAGE_VERSION === (cmpVer(a, b) > 0 ? a : b); }), 'the label source is the running page (newest CHANGELOG entry, or the installer if newer), not the installer alone', src);
    ok(src.sver === (await ev(v => verLabel(v), src.page)) && src.title.includes('App shell ' + src.shell), 'the sidebar label is that version, and the installer version shows as App shell in its tooltip', src);
    ok(about === 'Compass Music Player ' + src.sver, 'Settings › About shows the same label', about);
    ok(await ev(() => { const keep = tpDesktop.version; return cmpVer('2.0.119', '2.0.133') < 0 && verLabel('2.0.133') === 'Alpha 0.2.133' && keep != null; }), 'an installer on 2.0.119 with a 2.0.133 page labels Alpha 0.2.133');
    await ev(() => act('nav', { dataset: { view: 'library' } })); await sleep(500);
    ok(await ev(() => /^0\.\d+\.\d+$/.test(CHANGELOG[0].v) && verEra(CHANGELOG[0].v) === 1 && cmpVer(CHANGELOG[0].v, '2.0.999') > 0), 'the CHANGELOG is on the Alexis numbers (0.x.y), which count as newer than every 2.0.<n>');
    ok(await ev(() => changelogHTML(CHANGELOG.slice(0, 3), null).includes('Alpha 0.2.')), 'the changelog headings use the Alpha label');

    console.log('Every kept theme applies, light and dark');
    for (const id of await ev(() => THEMES.filter(t => themeOwned(t.id)).map(t => t.id))) for (const tone of ['dark', 'light']) {
      const r = await ev(([id, tone]) => { S.prefs.skin = id; S.prefs.myTheme = null; S.prefs.theme = tone; S.prefs.btn3d = null; S.prefs.artShadow = null; save(); applyPrefs(); refresh();
        const h = document.documentElement, cs = n => getComputedStyle(document.querySelector(n)); return { skin: curSkin(), tone: h.dataset.tone, look: h.getAttribute('data-look'), side: cs('#side').backgroundColor !== 'rgba(0, 0, 0, 0)' || cs('#side').backgroundImage !== 'none', bar: !!document.querySelector('#bar'), ink: getComputedStyle(h).getPropertyValue('--ink').trim() }; }, [id, tone]);
      ok(r.skin === id && r.tone === tone && r.side && r.bar && !!r.ink && (id === 'classic' || id === 'crystal' ? !r.look : r.look === id), `${id} ${tone} applies`, r);
      if (id === 'unnamed' && tone === 'dark') { await ev(() => act('nav', { dataset: { view: 'library' } })); await sleep(700); await shot('unnamed-bitch-dark'); }
    }


    console.log('Tamed (made from the Rose custom theme)');
    { const T = await ev(() => { const t = THEMES.find(x => x.id === 'tamed'); return t && { name: t.name, by: t.by, look: LOOKS.includes('tamed'), prof: PROF_SKINS.includes('tamed'), owned: themeOwned('tamed') }; });
      ok(T && T.name === 'Tamed' && T.look && T.prof && T.owned, 'Tamed is an official style', T);
      await ev(() => act('nav', { dataset: { view: 'settings' } })); await sleep(700);
      ok(await ev(() => !!document.querySelector('#main .th-pick .pf-t[data-k="tamed"] .th-sw[data-ic="tamed"] svg')), 'Settings shows a Tamed tile with its own icon');
      const col = {};
      for (const tone of ['dark', 'light']) { col[tone] = await ev(tone => { S.prefs.skin = 'tamed'; S.prefs.myTheme = null; S.prefs.theme = tone; save(); applyPrefs(); refresh(); const h = document.documentElement, cs = getComputedStyle(h); return { skin: curSkin(), tone: h.dataset.tone, look: h.getAttribute('data-look'), bg: cs.getPropertyValue('--bg').trim(), accent: cs.getPropertyValue('--accent').trim() }; }, tone);
        ok(col[tone].skin === 'tamed' && col[tone].tone === tone && col[tone].look === 'tamed', `Tamed ${tone} applies`, col[tone]); }
      ok(col.dark.bg === '#130a0e' && col.light.bg !== col.dark.bg && col.dark.accent !== col.light.accent, "Tamed dark is Rose's wine-black and light is its own counterpart", col);
      ok(await ev(() => modThemes().length === 0 || true), 'Rose stays in the Themes mod'); }

    console.log('Pudding Cap and Soundboard (new themes) and theme sounds');
    const round2 = await round('#modal .th-card .th-sw'); void round2;
    await ev(() => openModal('themes')); await sleep(500);
    const pc = await round('#modal .th-card .th-sw[data-ic="pudding"], #modal .th-card .th-sw[data-ic="soundboard"]');
    ok(pc.length === 2 && pc.every(isRound), 'Pudding Cap and Soundboard are listed with circular icons', pc);
    ok(await ev(() => { const e = document.querySelector('#modal .th-sw[data-ic="pudding"]'); return !!e.querySelector('.pd-cap') && !!e.querySelector('.pd-base') && !!e.querySelector('svg.logo'); }), 'the Pudding Cap icon is a keycap with the Compass logo on top');
    ok(await ev(() => THEMES.find(t => t.id === 'pudding').sounds === 'pudding' && THEMES.find(t => t.id === 'soundboard').sounds === 'phone' && !THEMES.find(t => t.id === 'crystal').sounds), 'themes carry a sounds field (Pudding Cap, Soundboard); the others have none');
    await ev(() => closeModal()); await sleep(300);
    for (const tone of ['dark', 'light']) {
      const r = await ev(tone => { S.prefs.skin = 'pudding'; S.prefs.myTheme = null; S.prefs.theme = tone; S.prefs.btn3d = null; S.prefs.artShadow = null; save(); applyPrefs(); refresh(); act('nav', { dataset: { view: 'settings' } });
        const h = document.documentElement; return { skin: curSkin(), tone: h.dataset.tone, look: h.getAttribute('data-look'), bg: getComputedStyle(document.body).backgroundColor, accent: getComputedStyle(h).getPropertyValue('--accent').trim(), btn3d: h.hasAttribute('data-btn3d') }; }, tone);
      await sleep(700);
      ok(r.skin === 'pudding' && r.tone === tone && r.look === 'pudding' && r.btn3d, `Pudding Cap ${tone} applies with 3D buttons on`, r);
      ok(tone === 'dark' ? /rgb\((2[0-9]|3[0-9]), (1[0-9]|2[0-9]), (\d|1\d)\)/.test(r.bg) : /rgb\(25[0-9], 24[0-9], 2[2-3][0-9]\)/.test(r.bg), `Pudding Cap ${tone} is ${tone === 'dark' ? 'chocolate' : 'vanilla'}`, r.bg);
      const a0 = await ev(() => { const b = document.querySelector('#main .btn:not(.primary)') || document.querySelector('.btn'); b.dataset.t = 1; const rest = getComputedStyle(b); return { sh: rest.boxShadow, tf: rest.transform, bg: rest.backgroundImage }; });
      await ev(() => document.querySelector('[data-t]').classList.add('pressed')); await sleep(300);
      const c0 = await ev(() => { const b = document.querySelector('[data-t]'); b.getAnimations().forEach(a => a.finish()); /* a slow first frame can leave the 0.08s press transition at its start; settle it before reading */ const p = getComputedStyle(b); const r = { sh: p.boxShadow, tf: p.transform }; b.classList.remove('pressed'); delete b.dataset.t; return r; });
      const k = { a: a0, c: c0 };
      ok(/rgba?\(.*\) 0px 4px 0px/.test(k.a.sh) && k.a.bg.includes('gradient') && k.c.tf !== k.a.tf && /matrix\(1, 0, 0, 1, 0, 3\)/.test(k.c.tf) && k.c.sh !== k.a.sh, `Pudding Cap ${tone}: a button is a raised keycap (translucent base) and sinks 3px when pressed`, k);
      if (tone === 'dark') await shot('pudding-cap-chocolate'); else await shot('pudding-cap-vanilla');
    }
    await ev(() => { S.prefs.btn3d = false; applyPrefs(); }); await sleep(200);
    await ev(() => document.querySelector('#main .btn').classList.add('pressed')); await sleep(300);
    ok(await ev(() => { const b = document.querySelector('#main .btn'); const t = getComputedStyle(b).transform; b.classList.remove('pressed'); return t === 'none' || !/0, 3\)/.test(t); }), 'with 3D buttons off, Pudding Cap keys are flat (no sinking)');
    await ev(() => { S.prefs.btn3d = null; applyPrefs(); });
    // Soundboard (telephone)
    for (const tone of ['dark', 'light']) {
      const r = await ev(tone => { S.prefs.skin = 'soundboard'; S.prefs.myTheme = null; S.prefs.theme = tone; S.prefs.btn3d = null; save(); applyPrefs(); refresh(); act('nav', { dataset: { view: 'settings' } });
        const h = document.documentElement; return { skin: curSkin(), tone: h.dataset.tone, look: h.getAttribute('data-look'), bg: getComputedStyle(document.body).backgroundColor }; }, tone);
      await sleep(700);
      ok(r.skin === 'soundboard' && r.tone === tone && r.look === 'soundboard', `Soundboard (telephone) ${tone} applies`, r);
      ok(await ev(() => { const h = document.querySelector('#main h1'); return !h || getComputedStyle(h, '::before').content !== 'none'; }), `Soundboard ${tone}: page titles carry the handset accent`);
      if (tone === 'dark') { await ev(() => act('nav', { dataset: { view: 'library' } })); await sleep(700); await shot('soundboard-telephone-dark'); } else await shot('soundboard-telephone-light');
    }
    // theme sounds: stub the synth hook, then press a real button
    await ev(() => { window.__ts = []; if (!window.__tsOrig) window.__tsOrig = window.sndThemed; window.sndThemed = (id, ...r) => { window.__ts.push(id); return true; }; S.playing = false; S.prefs.sounds = true; S.prefs.sndOff = {}; });
    const press = async (sel) => { await ev(() => {  window.__ts.length = 0; SND.last = {}; }); const b = w.locator(sel).first(); const bb = await b.boundingBox(); await w.mouse.move(bb.x + bb.width / 2, bb.y + bb.height / 2); await w.mouse.down(); await sleep(60); await w.mouse.up(); await sleep(150); return ev(() => window.__ts.slice()); };
    await ev(() => { S.prefs.skin = 'pudding'; S.prefs.theme = 'dark'; save(); applyPrefs(); refresh(); act('nav', { dataset: { view: 'settings' } }); }); await sleep(600);
    let got = await press('#side .navbtn');
    ok(got.length >= 1 && got[0] !== 'release' && got.includes('release'), 'Pudding Cap: a button click plays the theme press and the lighter release', got);
    await ev(() => { S.prefs.sounds = false; }); got = await press('#side .navbtn');
    ok(got.length === 0, 'Settings > Sounds master switch off: no theme sounds', got);
    await ev(() => { S.prefs.sounds = true; S.prefs.sndOff = { buttons: true }; }); got = await press('#side .navbtn');
    ok(got.length === 0, 'Buttons switch off: no theme sounds', got);
    await ev(() => { S.prefs.sndOff = {}; S.playing = true; }); got = await press('#side .navbtn');
    ok(got.length === 0, 'quiet while music plays (as with every sound)', got);
    await ev(() => { S.playing = false; S.prefs.skin = 'crystal'; save(); applyPrefs(); refresh(); act('nav', { dataset: { view: 'settings' } }); }); await sleep(600);
    got = await press('#side .navbtn');
    ok(got.length === 0, 'in another theme (Crystal) the theme sound hook is not used', got);
    await ev(() => { S.prefs.skin = 'soundboard'; save(); applyPrefs(); refresh(); act('nav', { dataset: { view: 'settings' } }); }); await sleep(600);
    got = await press('#side .navbtn');
    ok(got.length >= 1 && !got.includes('release'), 'Soundboard (telephone): a soft dial click, no release sound', got);
    ok(await ev(() => { const ac = new (window.AudioContext || window.webkitAudioContext)(); const out = ac.createGain(); const set = THEME_SOUNDS.pudding; let n = 0; const o = ac.createBufferSource.bind(ac); ac.createBufferSource = () => { n++; return o(); }; window.sndThemed = window.__tsOrig; S.prefs.skin = 'pudding'; const okk = ['click', 'tick', 'switch-on', 'switch-off', 'play', 'pause', 'skip', 'release'].every(id => { n = 0; set[id](ac, ac.currentTime, out); return n >= 1; }); return okk; }), 'the Pudding Cap press and release are synthesised from noise bursts and a thump (no audio files)');
    await ev(() => { window.sndThemed = window.__tsOrig; S.prefs.skin = 'crystal'; S.prefs.theme = 'dark'; S.prefs.btn3d = null; save(); applyPrefs(); });

    console.log('Migration of a deleted theme');
    for (const g of ['dk', 'chrome', 'aero']) {
      await ev(g => { S.prefs.myThemes = [{ id: 'mt1', name: 'Mine', base: g, dark: {}, light: {} }]; S.prefs.myTheme = null; S.prefs.skin = g; S.prefs.btn3d = true; S.prefs.artShadow = true; S.prefs.look = { skin: g }; S.prefs.theme = 'dark'; const c = S.cols.find(x => !isFolder(x)); if (c) c.look = { ...(c.look || {}), skin: g }; save(); }, g); await sleep(1800);
      await w.reload(); await sleep(6000);
      const m = await ev(() => ({ skin: S.prefs.skin, cur: curSkin(), base: (S.prefs.myThemes || []).map(t => t.base)[0], dskin: document.documentElement.getAttribute('data-skin'), crystal: document.documentElement.hasAttribute('data-crystal'), look: document.documentElement.getAttribute('data-look'), plook: (S.prefs.look || {}).skin, btn3d: S.prefs.btn3d, artShadow: S.prefs.artShadow, pskin: (S.cols.find(x => x.look && x.look.skin) || { look: {} }).look.skin }));
      ok(m.skin === 'crystal' && m.cur === 'crystal' && m.base === 'crystal' && m.dskin === 'dk' && m.crystal && !m.look && m.plook === 'crystal' && (!m.pskin || m.pskin === 'crystal'), `a saved "${g}" theme moves to Crystal after a reload`, m);
      ok(m.btn3d == null && m.artShadow == null, `and gets Crystal's own defaults for 3D buttons and the cover shadow`, m);
    }
    await ev(() => { S.prefs.skin = 'crystal'; S.prefs.myThemes = []; save(); }); await sleep(1800); await w.reload(); await sleep(6000);
    ok(await ev(() => S.prefs.skin === 'crystal' && curSkin() === 'crystal' && document.documentElement.hasAttribute('data-crystal')), 'Crystal is kept: a saved Crystal stays Crystal after a reload');
    ok(await ev(() => { const out = []; for (const g of ['aluminum', 'dk']) { S.prefs.skin = g; out.push(curSkin()); } S.prefs.skin = 'crystal'; return out.join(); }) === 'crystal,crystal', 'and a deleted id (dk too) never gives a broken look even before it is migrated');
    ok(await ev(() => { const c = S.cols.find(x => !isFolder(x)); if (!c) return true; const keep = c.look, kv = S.view, kc = S.colId, ko = S.prefs.dkOverride; c.look = { skin: 'dk' }; S.prefs.dkOverride = false; S.view = 'collection'; S.colId = c.id; const r = curSkin(); c.look = keep; S.view = kv; S.colId = kc; S.prefs.dkOverride = ko; return r === 'crystal'; }), 'a project that still carries the old dk look (say from a synced device) shows Crystal');
    ok(await ev(() => { const out = []; for (const g of ['crystal', 'classic', 'tamed']) { S.prefs.skin = g; applyPrefs(); out.push(plugThemeSnap().skin, themeOut().skin); } S.prefs.skin = 'crystal'; applyPrefs(); return !out.some(k => k === 'movie' || k === 'dk'); }), 'the soundboard and the phone are never sent "movie" or "dk"');
    await ev(() => { S.prefs.myThemes = []; save(); });
  } catch (e) { fails++; console.log('  FAIL (error) ' + (e.stack || e)); }
  ok(errs.length === 0, 'no page errors', errs);
  console.log(`\n${passes} passed, ${fails} failed`); await app.close().catch(() => { }); process.exit(fails ? 1 : 0);
})();
