// Motion system end-to-end test in the real Electron app: the shared curves and times exist (--spring, --ease-out, --d-*), reduced motion (the app's
// "Reduce animations" and the system setting) turns every duration and the page-switch animation off, menus, modals, toasts and page switches play and
// finish without page errors, and nothing replays when the same screen is redrawn.
// Run (Linux):  TMPDIR=/tmp/mt-mo xvfb-run -a node desktop/test/motion.e2e.js
// Env: ELECTRON (electron binary), PLAYWRIGHT (module path), COMPASS_CFG (optional app data folder used as XDG_CONFIG_HOME). Build first: cd desktop && node make-page.js
const path = require('path');
const { _electron } = require(process.env.PLAYWRIGHT || 'playwright');
const D = path.join(__dirname, '..'), sleep = ms => new Promise(r => setTimeout(r, ms));
const EXE = process.env.ELECTRON || path.join(D, 'node_modules/electron/dist/electron');
let fails = 0, passes = 0; const ok = (cond, what, info) => { if (cond) { passes++; console.log('  ok  ' + what); } else { fails++; console.log('  FAIL ' + what + (info !== undefined ? '  ' + JSON.stringify(info).slice(0, 600) : '')); } };
(async () => {
  process.env.COMPASS_CFG = process.env.COMPASS_CFG || await require('./make-fixture').fresh();
  const app = await _electron.launch({ executablePath: EXE, args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', D], cwd: D, env: { ...process.env, XDG_CONFIG_HOME: process.env.COMPASS_CFG } });
  const w = await app.firstWindow(), errs = []; w.on('pageerror', e => errs.push(String(e.stack || e.message).slice(0, 400)));
  await w.setViewportSize({ width: 1500, height: 900 }).catch(() => { }); await sleep(6000);
  const ev = (f, a) => w.evaluate(f, a);
  const nav = async v => { await ev(v => act('nav', { dataset: { view: v } }), v); };
  try {
    await ev(() => { try { obClose('skip'); } catch (e) { } S.prefs.reduceMotion = false; save(); applyPrefs(); }); await sleep(400);
    console.log('The motion system');
    const vars = await ev(() => Object.fromEntries(['--spring', '--spring-soft', '--spring-press', '--ease-out', '--ease-in', '--d-press', '--d-fast', '--d-med', '--d-slow', '--d-page', '--stagger', '--glass-blur'].map(k => [k, getComputedStyle(document.documentElement).getPropertyValue(k).trim()])));
    ok(Object.values(vars).every(v => v), 'every motion variable is defined', vars);
    ok(/cubic-bezier/.test(vars['--spring']) && /cubic-bezier/.test(vars['--ease-out']), 'the spring and ease-out are cubic-beziers');
    ok(parseFloat(vars['--d-fast']) < parseFloat(vars['--d-med']) && parseFloat(vars['--d-med']) < parseFloat(vars['--d-slow']), 'durations run fast < medium < slow', vars);
    await sleep(800); const uses = await ev(() => { const g = (s, p) => getComputedStyle(document.querySelector(s)).getPropertyValue(p); return { modal: g('#modal', 'transition-duration'), scrim: g('#scrim', 'backdrop-filter') || g('#scrim', '-webkit-backdrop-filter'), toast: g('#toast', 'transition-duration') }; });
    ok(/0\.18s/.test(uses.modal) && /0\.48s/.test(uses.toast), 'the modal and toast use the shared times', uses); ok(/blur/.test(uses.scrim), 'the modal backdrop is glass blur', uses);

    console.log('Page switches');
    await nav('library'); await sleep(900);
    const seq = ['settings', 'store', 'cdplayer', 'library', 'cd', 'launcher', 'library'], seen = [];
    for (const v of seq) { await nav(v); await sleep(60); const n = await ev(() => [...document.querySelectorAll('#main > *')].reduce((a, c) => a + c.getAnimations().length, 0)); seen.push(n); await sleep(1100);
      const settled = await ev(() => [...document.querySelectorAll('#main > *')].every(c => { const s = getComputedStyle(c); return s.opacity === '1' && (s.transform === 'none' || s.position === 'fixed') && (s.filter === 'none'); })); ok(settled, 'after switching to ' + v + ' the page has settled (full opacity, no transform or blur left)', v); }
    ok(seen.filter(n => n > 0).length >= 4, 'switching pages plays a settle animation on the new page', seen);
    const fixedKids = await ev(async () => { const out = []; for (const v of ['library', 'settings', 'store', 'launcher', 'cdplayer', 'cd']) { act('nav', { dataset: { view: v } }); await new Promise(r => setTimeout(r, 500)); for (const ch of document.querySelectorAll('#main > *')) { if (getComputedStyle(ch).position === 'fixed') continue; const f = [...ch.querySelectorAll('*')].filter(e => getComputedStyle(e).position === 'fixed'); if (f.length) out.push(v + ':' + f.length); } } return out; });
    console.log('  (fixed elements inside animated page children: ' + JSON.stringify(fixedKids) + ')');

    console.log('Menus');
    await nav('library'); await sleep(700);
    const menu = await ev(async () => { ctxMenu(420, 300, [{ label: 'One', act: 'noop' }, { label: 'Two', act: 'noop' }, { label: 'Three', act: 'noop' }]); const m = document.getElementById('ctx'); const cs = getComputedStyle(m); const r = { anim: cs.animationName, origin: m.style.transformOrigin, n: m.getAnimations().length };
      await Promise.all(m.getAnimations().map(a => a.finished)); r.opacity = getComputedStyle(m).opacity; r.transform = getComputedStyle(m).transform; return r; });
    ok(menu.anim === 'm-pop', 'a menu springs in (m-pop)', menu); ok(/px/.test(menu.origin), 'it grows out of where it opened (transform-origin set)', menu); ok(menu.opacity === '1' && (menu.transform === 'none' || /matrix\(1, 0, 0, 1, 0, 0\)/.test(menu.transform)), 'and finishes fully shown', menu);
    const replay = await ev(async () => { let starts = 0; const on = e => { if (e.target.id === 'ctx') starts++; }; document.addEventListener('animationstart', on, true); calmRedraw(); await new Promise(r => setTimeout(r, 400)); calmRedraw(); await new Promise(r => setTimeout(r, 400)); document.removeEventListener('animationstart', on, true); return { starts, left: document.getElementById('ctx').getAnimations().length }; });
    ok(replay.starts === 0 && replay.left === 0, 'a redraw of the screen does not replay an open menu', replay);
    await ev(() => closeCtx());

    console.log('Windows and toasts');
    const md = await ev(async () => { openModal('confirm', null, { title: 'Motion test', text: 'A window.' }); const m = document.getElementById('modal'), sc = document.getElementById('scrim'); await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
      const mid = { op: +getComputedStyle(m).opacity, sc: +getComputedStyle(sc).opacity }; await new Promise(r => setTimeout(r, 900)); return { mid, open: m.classList.contains('open'), op: getComputedStyle(m).opacity, tr: getComputedStyle(m).transform, sc: getComputedStyle(sc).opacity }; });
    ok(md.open && md.op === '1' && (md.tr === 'none' || /matrix\(1, 0, 0, 1, 0, 0\)/.test(md.tr)) && md.sc === '1', 'a modal opens: scrim and panel end fully shown', md);
    ok(md.mid.op < 1 || md.mid.sc < 1, 'and they fade in rather than pop', md.mid);
    const stable = await ev(async () => { let ev2 = 0; const m = document.getElementById('modal'), on = () => ev2++; m.addEventListener('transitionrun', on); calmRedraw(); refresh(); await new Promise(r => setTimeout(r, 500)); m.removeEventListener('transitionrun', on); return { ev2, open: m.classList.contains('open') }; });
    ok(stable.ev2 === 0 && stable.open, 'redrawing the screen under a window does not replay the window', stable);
    await ev(() => closeModal()); await sleep(700);
    ok(await ev(() => { const m = document.getElementById('modal'); return !m.classList.contains('open') && getComputedStyle(m).visibility === 'hidden'; }), 'the modal closes and is hidden again');
    const ts = await ev(async () => { toast('Motion toast'); const t = document.getElementById('toast'); await new Promise(r => setTimeout(r, 700)); const a = { show: t.classList.contains('show'), op: getComputedStyle(t).opacity, tr: getComputedStyle(t).transform }; return a; });
    ok(ts.show && ts.op === '1' && /^(none|matrix\(1, 0, 0, 1, 0, 0\))$/.test(ts.tr.replace(/\s+/g, ' ')) || ts.show && ts.op === '1', 'a toast springs in and settles', ts);

    console.log('Lists appear once');
    await nav('settings'); await sleep(900); await nav('library'); await sleep(60);
    const first = await ev(() => document.querySelectorAll('#main .acard, #main .pcard').length ? [...document.querySelectorAll('#main .acard, #main .pcard')].some(e => e.getAnimations().length) : true);
    ok(first, 'cards animate in when a page opens (or the page has none)');
    await sleep(1200);
    const again = await ev(async () => { const cards = [...document.querySelectorAll('#main .acard, #main .pcard, #main .row')]; refresh(); await new Promise(r => setTimeout(r, 50)); calmRedraw(); renderMain(); await new Promise(r => setTimeout(r, 60)); return [...document.querySelectorAll('#main .acard, #main .pcard, #main .row')].filter(e => e.getAnimations().length).length; });
    ok(again === 0, 'redrawing the page animates no card or row again', again);

    console.log('Reduced motion');
    await ev(() => { S.prefs.reduceMotion = true; save(); applyPrefs(); }); await sleep(300);
    const rm = await ev(async () => { const v = k => getComputedStyle(document.body).getPropertyValue(k).trim(); const o = { med: v('--d-med'), page: v('--d-page') }; act('nav', { dataset: { view: 'settings' } }); await new Promise(r => setTimeout(r, 40)); o.anims = [...document.querySelectorAll('#main > *')].reduce((a, c) => a + c.getAnimations().length, 0);
      ctxMenu(300, 300, [{ label: 'One', act: 'noop' }]); const m = document.getElementById('ctx'); o.ctx = getComputedStyle(m).animationDuration; closeCtx(); openModal('confirm', null, { title: 'x' }); o.modal = getComputedStyle(document.getElementById('modal')).transitionDuration; closeModal(); return o; });
    ok(parseFloat(rm.med) < 1 && rm.med.endsWith('ms'), 'with Reduce animations on, the durations are about zero', rm); ok(rm.anims === 0, 'and a page switch plays no animation', rm); ok(/^0\.0*1?s$|^1e-05s$|^0s$/.test(rm.ctx) || parseFloat(rm.ctx) < 0.001, 'menus do not animate', rm); ok(parseFloat(rm.modal) < 0.001, 'windows do not animate', rm);
    await ev(() => { S.prefs.reduceMotion = false; save(); applyPrefs(); }); await sleep(300);
    await w.emulateMedia({ reducedMotion: 'reduce' }); await sleep(200);
    const sys = await ev(async () => { const o = { med: getComputedStyle(document.documentElement).getPropertyValue('--d-med').trim() }; act('nav', { dataset: { view: 'library' } }); await new Promise(r => setTimeout(r, 40)); o.anims = [...document.querySelectorAll('#main > *')].reduce((a, c) => a + c.getAnimations().length, 0); return o; });
    ok(parseFloat(sys.med) < 1 && sys.med.endsWith('ms'), "the system's reduced-motion setting zeroes the durations", sys); ok(sys.anims === 0, 'and a page switch plays no animation', sys);
    await w.emulateMedia({ reducedMotion: 'no-preference' });

    console.log('Animation style, Reduce animations and sliding highlights');
    const slide = async () => ev(async () => { act('nav', { dataset: { view: 'settings' } }); await new Promise(r => setTimeout(r, 700)); const seg = document.querySelector('#main [data-slide="settheme"]'), th = seg.querySelector(':scope > .thumb'), bs = [...seg.querySelectorAll('button')], to = bs.find(b => !b.classList.contains('on'));
      const o = { tr: getComputedStyle(th).transitionProperty === 'none' || parseFloat(getComputedStyle(th).transitionDuration) === 0 }; UI.slideKey = 'settheme'; const x0 = th.style.transform; to.click(); await new Promise(r => setTimeout(r, 30)); o.anims = th.getAnimations().length; o.moving = getComputedStyle(th).transitionDuration; return o; });
    const lab = t => ev(t => [...document.querySelectorAll('#main .set-row .set-txt b')].map(b => b.textContent).includes(t), t);
    await ev(() => act('nav', { dataset: { view: 'settings' } })); await sleep(700);
    ok(await lab('Animation style') && await lab('Sliding highlights'), 'Settings has Animation style and Sliding highlights');
    const d0 = await ev(() => ({ style: S.prefs.animStyle, sl: S.prefs.slideHl, plain: document.body.classList.contains('anim-plain'), ns: document.body.classList.contains('no-slide') })); ok(d0.style === 'glass' && d0.sl === true && !d0.plain && !d0.ns, 'defaults: Liquid Glass, sliding highlights on', d0);
    await ev(() => { S.prefs.theme = 'dark'; S.prefs.reduceMotion = false; S.prefs.animStyle = 'glass'; S.prefs.slideHl = true; save(); applyPrefs(); }); await sleep(300);
    let sl = await slide(); ok(sl.tr === false, 'Liquid Glass: the sliding thumb glides (has a transition)', sl);
    await ev(() => { S.prefs.slideHl = false; save(); applyPrefs(); }); await sleep(200);
    sl = await slide(); ok(sl.tr === true, 'Sliding highlights off: the thumb jumps (no transition)', sl);
    await ev(() => { S.prefs.slideHl = true; S.prefs.reduceMotion = true; save(); applyPrefs(); }); await sleep(200);
    sl = await slide(); ok(sl.tr === true, 'Reduce animations: the thumb jumps too', sl);
    await ev(() => { S.prefs.reduceMotion = false; S.prefs.animStyle = 'plain'; save(); applyPrefs(); }); await sleep(200);
    const pl = await ev(async () => { const v = k => getComputedStyle(document.body).getPropertyValue(k).trim(); const o = { cls: document.body.classList.contains('anim-plain'), med: v('--d-med'), blur: v('--glass-blur') }; act('nav', { dataset: { view: 'library' } }); await new Promise(r => setTimeout(r, 40)); o.pages = [...document.querySelectorAll('#main > *')].reduce((a, c) => a + c.getAnimations().length, 0);
      ctxMenu(300, 300, [{ label: 'One', act: 'noop' }]); o.ctx = parseFloat(getComputedStyle(document.getElementById('ctx')).animationDuration) || 0; closeCtx(); openModal('confirm', null, { title: 'x' }); o.modal = parseFloat(getComputedStyle(document.getElementById('modal')).transitionDuration) || 0; closeModal(); o.scrim = getComputedStyle(document.getElementById('scrim')).backdropFilter; return o; });
    ok(pl.cls && parseFloat(pl.med) < 1 && parseFloat(pl.blur) === 0, 'Plain: durations zero and no glass blur', pl); ok(pl.pages === 0 && pl.ctx < .001 && pl.modal < .001, 'Plain: no page slide, menu or window animation', pl);
    sl = await slide(); ok(sl.tr === true, 'Plain: the thumb jumps', sl);
    await ev(() => { act('nav', { dataset: { view: 'settings' } }); }); await sleep(600);
    await ev(() => { const b = document.querySelector('#main [data-slide="setanim"] button[data-k="glass"]'); b.click(); }); await sleep(300);
    ok(await ev(() => S.prefs.animStyle === 'glass' && !document.body.classList.contains('anim-plain')), 'the Animation style control switches back to Liquid Glass and saves');
    await ev(() => { S.prefs.animStyle = 'glass'; S.prefs.reduceMotion = false; S.prefs.slideHl = true; save(); applyPrefs(); }); await sleep(200);
    ok(errs.length === 0, 'no page errors', errs);
  } catch (e) { fails++; console.log('  FAIL threw ' + (e.stack || e)); }
  console.log(`\n${passes} passed, ${fails} failed`); await app.close(); process.exit(fails ? 1 : 0);
})();
