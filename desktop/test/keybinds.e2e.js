// Alexis 0.2 › Controls, end to end in the real Electron app with real key presses:
//  w7  Settings › Keybinds: rebind a shortcut (click the row, press the keys), the new key works and the old one doesn't, a key another
//      shortcut uses asks first ("Use it here" takes it), Enter / Tab are refused for playback, reset one and reset all, the change
//      survives a restart, and no shortcut fires while typing in a text box (Enter never plays).
//  l62 Settings › Notifications › Notifications tab in the Library: on by default, off hides the tab (and leaves it if it was open).
//  d1  Settings › About › Credits: the owner's credits as titled sections in order, the shout-out, and no other lines; About still says Made by sxteen ways and trulytamed.
// Run (Linux):  TMPDIR=/tmp/gbt xvfb-run -a node desktop/test/keybinds.e2e.js     Build first: cd desktop && node make-page.js
// Env: SHOTS (folder: Keybinds and Credits in Crystal and Classic, light and dark, at scale 1), ELECTRON, PLAYWRIGHT.
const path = require('path'), fs = require('fs'), os = require('os');
const { _electron } = require(process.env.PLAYWRIGHT || 'playwright');
const D = path.join(__dirname, '..'), SHOTS = process.env.SHOTS || '', sleep = ms => new Promise(r => setTimeout(r, ms));
const EXE = process.env.ELECTRON || path.join(D, 'node_modules/electron/dist/electron');
const CFG = fs.mkdtempSync(path.join(os.tmpdir(), 'compass-keys-'));
let fails = 0, passes = 0; const ok = (cond, what, info) => { if (cond) { passes++; console.log('  ok  ' + what); } else { fails++; console.log('  FAIL ' + what + (info !== undefined ? '  ' + JSON.stringify(info).slice(0, 600) : '')); } };
const errs = [];
async function open() {
  const app = await _electron.launch({ executablePath: EXE, args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--force-device-scale-factor=1', D], cwd: D, env: { ...process.env, XDG_CONFIG_HOME: CFG } });
  const w = await app.firstWindow(); w.on('pageerror', e => errs.push(String(e.stack || e.message).slice(0, 500)));
  await w.setViewportSize({ width: 1400, height: 900 }).catch(() => { }); await sleep(6000);
  await w.evaluate(() => { if (typeof OB !== 'undefined' && OB.on) obClose('skip'); S.ob = S.ob || 1; closeModal && UI.modal && closeModal(); save(); }); await sleep(300);
  return { app, w };
}
(async () => {
  let { app, w } = await open(); let ev = (f, a) => w.evaluate(f, a); const K = () => w.keyboard;
  const go = async v => { await ev(v => act('nav', { dataset: { view: v } }), v); await sleep(500); };
  const body = () => ev(() => { if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur(); });
  const pick = async id => { await ev(id => { const r = $(`#set-keys [data-km="${id}"]`); r.closest('details').open = true; }, id); await w.locator(`#set-keys [data-km="${id}"] .km-pick`).click(); await sleep(150); };
  const keys = id => ev(id => kmKeys(id), id);
  try {
    await ev(() => { window.__tg = 0; toggle = function () { window.__tg++; }; }); /* count Play or pause without playing anything */
    const tg = () => ev(() => window.__tg);
    console.log('Keybinds card');
    await go('settings');
    ok(await w.locator('#set-keys').count() === 1, 'Settings has a Keybinds card');
    const n = await ev(() => ({ rows: $$('#set-keys [data-km]').length, all: KM.size, groups: $$('#set-keys details.km-g').length, unlabeled: $$('#set-keys .km-pick').filter(b => !b.querySelector('.km-l').textContent.trim() || !b.querySelector('.km-k').textContent.trim()).length }));
    ok(n.rows === n.all && n.rows > 60 && n.unlabeled === 0, 'every shortcut in the keymap has a row with a label and its keys', n);
    ok(await ev(() => { const s = new Set(); for (const [, L] of KM_DEF) for (const a of L) for (const b of L) if (a !== b && kmMeet(a, b) && kmKeys(a.id).some(k => kmKeys(b.id).includes(k))) s.add(a.id + '/' + b.id); return [...s]; }).then(x => x.length === 0), 'the defaults have no clashes');

    console.log('Rebind');
    await pick('tags');
    ok(await w.locator('#set-keys [data-km="tags"].on .km-wait').count() === 1, 'clicking a row waits for the new keys');
    await K().press('k'); await sleep(250);
    ok(JSON.stringify(await keys('tags')) === '["K"]', 'pressing K makes it the song tags key', await keys('tags'));
    ok(await ev(() => JSON.stringify(S.prefs.keys)) === '{"tags":["K"]}', 'only the changed key is stored in prefs', await ev(() => S.prefs.keys));
    ok(await w.locator('#set-keys [data-km="tags"] [data-act="km-reset"]').count() === 1, 'the changed row offers Reset');
    await go('library'); await body();
    let t0 = await ev(() => !!S.prefs.trackTags); await K().press('k'); await sleep(200);
    ok(await ev(() => !!S.prefs.trackTags) !== t0, 'K now shows or hides song tags in the Library');
    t0 = await ev(() => !!S.prefs.trackTags); await K().press('t'); await sleep(200);
    ok(await ev(() => !!S.prefs.trackTags) === t0, 'and T no longer does');

    console.log('Typing is safe');
    await w.locator('#libq').click(); await K().type('kt '); await sleep(200);
    ok(await ev(() => !!S.prefs.trackTags) === t0 && await tg() === 0, 'typing K, T and Space in the Library search fires nothing', { tg: await tg() });
    await K().press('Control+a'); await sleep(100);
    ok(await ev(() => !UI.sel || !UI.sel.size), 'Ctrl+A in the search box selects text, not songs');
    await body(); await K().press('Space'); await sleep(150);
    ok(await tg() === 1, 'Space (not typing) plays or pauses');
    await K().press('Enter'); await sleep(150);
    ok(await tg() === 1, 'Enter does not play or pause');
    /* owner rule: Enter never works a playback control, everywhere. Library: Enter on selected songs, and Enter on a focused play button */
    await ev(async () => { window.__pt = 0; const ids = []; for (const n of ['Enter Test A', 'Enter Test B']) { const t = newTrack(null, n); t.dur = 1; S.tracks.push(t); ids.push(t.id); }
      window.__ids = ids; const real = playTrack; playTrack = function () { window.__pt++; }; window.__realPlay = real; window.__lt = S.libTab; S.libTab = 'tracks'; UI.sel = new Set(ids); refresh(); }); await sleep(400);
    await body(); await K().press('Enter'); await sleep(200);
    ok(await ev(() => window.__pt) === 0 && await tg() === 1 && await ev(() => UI.sel && UI.sel.size === 2), 'Enter on selected songs in the Library does not play them, and they stay selected', { pt: await ev(() => window.__pt), tg: await tg() });
    const rp = await ev(() => { const b = $(`#main [data-act="play"][data-id="${window.__ids[0]}"]`); if (b) b.focus(); return !!b && document.activeElement === b; });
    await K().press('Enter'); await sleep(200); await K().press('NumpadEnter'); await sleep(200);
    ok(rp && await ev(() => window.__pt) === 0 && await tg() === 1, 'Enter (and keypad Enter) on a focused song play button does not play', { rp, pt: await ev(() => window.__pt), tg: await tg() });
    const bp = await ev(() => { const b = $('#bar [data-act="toggle"], #bar .pbtn'); if (b) b.focus(); return !!b; });
    if (bp) { await K().press('Enter'); await sleep(200); ok(await tg() === 1 && await ev(() => window.__pt) === 0, 'Enter on the focused player-bar Play does not play or pause'); }
    await ev(() => { playTrack = window.__realPlay; S.libTab = window.__lt; UI.sel = new Set(); S.tracks = S.tracks.filter(t => !window.__ids.includes(t.id)); refresh(); }); await sleep(200);

    console.log('Refused keys');
    await go('settings'); await pick('play'); await K().press('Enter'); await sleep(200);
    ok(await w.locator('#set-keys [data-km="play"] .km-no').count() === 1 && JSON.stringify(await keys('play')) === '["Space"]', 'Enter is refused for Play or pause, and the key stays Space', await keys('play'));
    await K().press('Tab'); await sleep(200);
    ok(JSON.stringify(await keys('play')) === '["Space"]', 'so is Tab');
    await K().press('Escape'); await sleep(200);
    ok(await w.locator('#set-keys .km-row.on').count() === 0, 'Esc stops waiting without a change');
    await pick('play'); await K().press('F9'); await sleep(200);
    ok(JSON.stringify(await keys('play')) === '["F9"]', 'Play or pause can move to F9', await keys('play'));
    await go('library'); await body(); const g0 = await tg(); await K().press('Space'); await sleep(120); await K().press('F9'); await sleep(120);
    ok(await tg() === g0 + 1, 'F9 plays or pauses, Space does not any more', { g0, now: await tg() });

    console.log('Conflict');
    await go('settings'); await pick('side'); await K().press('Control+s'); await sleep(250);
    const ask = await ev(() => { const a = $('#set-keys [data-km="side"] .km-ask'); return a ? a.textContent : ''; });
    ok(/Ctrl\+S/.test(ask) && /Save now/.test(ask), 'Ctrl+S for the sidebar warns that Save now uses it', ask);
    ok(JSON.stringify(await keys('side')) === '["Ctrl+B"]', 'nothing changes until you choose');
    await w.locator('#set-keys [data-act="km-cancel"]').first().click(); await sleep(200);
    ok(JSON.stringify(await keys('side')) === '["Ctrl+B"]' && await w.locator('#set-keys .km-ask').count() === 0, 'Cancel keeps both as they were');
    await pick('side'); await K().press('Control+s'); await sleep(250); await w.locator('#set-keys [data-act="km-take"]').click(); await sleep(250);
    ok(JSON.stringify(await keys('side')) === '["Ctrl+S"]' && JSON.stringify(await keys('save')) === '[]', 'Use it here moves Ctrl+S to the sidebar; Save now has no key', { side: await keys('side'), save: await keys('save') });
    ok(/Not set/.test(await ev(() => $('#set-keys [data-km="save"]').textContent)), 'Save now shows Not set');
    await body(); const sv = await ev(() => document.body.classList.contains('side-off') || !!S.sideOff); await K().press('Control+s'); await sleep(300);
    ok(await ev(() => document.body.classList.contains('side-off') || !!S.sideOff) !== sv, 'Ctrl+S now hides or shows the sidebar', { before: sv });
    await K().press('Control+s'); await sleep(300);
    await w.locator('#set-keys [data-km="save"] [data-act="km-reset"]').click(); await sleep(300);
    ok(JSON.stringify(await keys('save')) === '["Ctrl+S"]', 'Reset brings Save now back to Ctrl+S');
    if (SHOTS) { await pick('cd-dup'); await K().press('Control+c'); await sleep(250); await ev(() => $('#set-keys').scrollIntoView({ block: 'start' })); await sleep(200);
      const shot = async n => { for (const sk of ['crystal', 'classic']) for (const t of ['light', 'dark']) { await ev(([sk, t]) => { act('pref-skin', { dataset: { k: sk } }); S.prefs.theme = t; applyPrefs(); }, [sk, t]); await sleep(700); await w.screenshot({ path: path.join(SHOTS, `controls-${n}-${sk}-${t}.png`) }); } };
      fs.mkdirSync(SHOTS, { recursive: true }); await shot('keybinds'); await w.locator('#set-keys [data-act="km-cancel"]').first().click(); await sleep(200); }

    console.log('Restart');
    await ev(() => saveFlush && saveFlush()); await app.close(); ({ app, w } = await open()); ev = (f, a) => w.evaluate(f, a);
    ok(JSON.stringify(await ev(() => [kmKeys('tags'), kmKeys('play'), kmKeys('side'), kmKeys('save')])) === '[["K"],["F9"],["Ctrl+S"],["Ctrl+S"]]', 'the keybinds are the same after a restart', await ev(() => S.prefs.keys));
    await ev(() => { window.__tg = 0; toggle = function () { window.__tg++; }; });
    await go('library'); await body(); await K().press('F9'); await sleep(150);
    ok(await ev(() => window.__tg) === 1, 'and F9 still plays or pauses');
    await go('settings'); await ev(() => $('#set-keys').scrollIntoView()); await w.locator('#set-keys [data-act="km-resetall"]').click(); await sleep(400);
    await w.locator('#modal button.primary, #modal [data-act="ok"], #modal .danger').first().click().catch(() => { }); await sleep(400);
    ok(await ev(() => S.prefs.keys === undefined && kmKeys('tags')[0] === 'T' && kmKeys('play')[0] === 'Space' && kmKeys('side')[0] === 'Ctrl+B'), 'Reset all keybinds puts every key back', await ev(() => S.prefs.keys));
    ok(await w.locator('#set-keys [data-act="km-resetall"][disabled]').count() === 1, 'and Reset all is off while nothing is changed');

    console.log('Notifications tab (l62)');
    await go('library');
    ok(await w.locator('.lib-sub [data-act="libtab"][data-k="notifs"]').count() === 1, 'the Library shows the Notifications tab by default');
    await ev(() => { S.libTab = 'notifs'; refresh(); }); await sleep(300);
    await go('settings'); ok(await ev(() => $('[data-act="pref-tog"][data-k="libNotifs"]').getAttribute('aria-checked')) === 'true', 'Settings › Notifications has the switch, on');
    await w.locator('[data-act="pref-tog"][data-k="libNotifs"]').click(); await sleep(300);
    ok(await ev(() => S.prefs.libNotifs === false && $('[data-act="pref-tog"][data-k="libNotifs"]').getAttribute('aria-checked') === 'false'), 'turning it off is saved and the switch shows off');
    await go('library');
    ok(await w.locator('[data-act="libtab"][data-k="notifs"]').count() === 0 && await ev(() => S.libTab) !== 'notifs' && await w.locator('.lib-notifs').count() === 0, 'the tab is gone from the Library, and the Library left it', await ev(() => S.libTab));
    await go('settings'); await w.locator('[data-act="pref-tog"][data-k="libNotifs"]').click(); await sleep(300); await go('library');
    ok(await w.locator('.lib-sub [data-act="libtab"][data-k="notifs"]').count() === 1, 'on again, it is back');

    console.log('Credits (d1)');
    await go('settings');
    const about = await ev(() => { const b = $('[data-act="credits"]'); return b ? b.closest('.set-card').querySelector('h2').textContent : ''; });
    ok(about === 'About' && await w.locator('[data-act="credits"]').count() === 1, 'Credits is in Settings › About', about);
    await w.locator('[data-act="credits"]').click(); await sleep(4500);
    const cr = await ev(() => [...$$('#crinner p')].map(p => p.textContent));
    ok(cr.some(l => /Jesse and Milo/.test(l)), 'a shout-out to Jesse and Milo', cr);
    const CR = ['Credits', 'Created by', 'Idris A. West and Aiden Smith (truly tamed)', 'Lead Developer', 'Idris A. West', 'Lead Cuck Coder', 'Idris A. West', 'Compass Founders', 'Idris A. West and Sean Brady (Kid Scarz)', 'Creative Directors', 'Idris A. West and Sean Brady (Kid Scarz)', 'Lead Message Spammers', 'Sean Brady, Idris A. West', 'Lead Liquid Glass Hater', 'Aiden Smith', 'Motivational Speaker', 'Alexis', 'Music Manager Lead', 'Aiden Smith', 'Guy Who Initially Came Up With This Shit', 'Aiden Smith', 'Robert Wade (Sxteen Ways)', 'Gizmo (Claude)', 'The GM (Claude)', 'Cosmo (Claude)', "Shout-out to Dris's Dad, Jesse and Milo"];
    ok(JSON.stringify(cr) === JSON.stringify(CR), 'the owner\'s credits, word for word and in order, then the shout-out, and nothing else', cr);
    ok(await ev(() => /Made by sxteen ways and trulytamed\./.test(document.body.innerText)) || await ev(() => { act('nav', { dataset: { view: 'settings' } }); return true; }).then(() => ev(() => /Made by sxteen ways and trulytamed\./.test(document.body.innerText))), 'About says Made by sxteen ways and trulytamed');
    await K().press('Escape'); await sleep(800);
    ok(await ev(() => !$('#credits').classList.contains('open')), 'Esc closes the credits');
    if (SHOTS) for (const sk of ['crystal', 'classic']) for (const t of ['light', 'dark']) { await ev(([sk, t]) => { act('pref-skin', { dataset: { k: sk } }); S.prefs.theme = t; applyPrefs(); }, [sk, t]); await sleep(500); await ev(() => openCredits()); await sleep(4500); await w.screenshot({ path: path.join(SHOTS, `controls-credits-${sk}-${t}.png`) }); await ev(() => closeCredits()); await sleep(700); }
    if (SHOTS) { await ev(() => { act('pref-skin', { dataset: { k: 'crystal' } }); S.prefs.theme = 'dark'; applyPrefs(); }); await go('settings'); await ev(() => $('#ntcard').scrollIntoView({ block: 'start' })); await sleep(400); await w.screenshot({ path: path.join(SHOTS, 'controls-notifs-crystal-dark.png') }); }
    ok(!errs.length, 'no page errors', errs);
  } catch (e) { fails++; console.log('  FAIL threw: ' + (e.stack || e)); }
  await app.close().catch(() => { }); fs.rmSync(CFG, { recursive: true, force: true });
  console.log(`\n${passes} passed, ${fails} failed`); process.exit(fails ? 1 : 0);
})();
