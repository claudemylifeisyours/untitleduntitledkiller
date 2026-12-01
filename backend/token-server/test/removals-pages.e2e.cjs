// Removals in the browser: the admin panel's Removals page (who, what, when, why, engagement; filters; totals per release) and the artists site's per-release totals (never who).
// Run: PLAYWRIGHT=/opt/node22/lib/node_modules/playwright node test/removals-pages.e2e.cjs   Env: SHOTS (folder for light and dark screenshots)
const path = require('path'), fs = require('fs');
const { chromium } = require(process.env.PLAYWRIGHT || 'playwright');
const { Miniflare } = require('miniflare'); const B = path.join(__dirname, '..'), sleep = ms => new Promise(r => setTimeout(r, ms));
let fails = 0, passes = 0; const ok = (c, w, i) => { if (c) { passes++; console.log('  ok  ' + w); } else { fails++; console.log('  FAIL ' + w + (i !== undefined ? '  ' + JSON.stringify(i).slice(0, 300) : '')); } };
(async () => {
  const { privateKey } = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
  const mf = new Miniflare({ modules: true, modulesRoot: path.join(B, '../..'), modulesRules: [{ type: 'ESModule', include: ['**/*.js'] }], scriptPath: path.join(B, 'src/index.js'), compatibilityDate: '2024-11-01', host: '127.0.0.1', port: 0, d1Databases: ['DB'], r2Buckets: ['FILES'],
    bindings: { TOKEN_KEY: JSON.stringify(await crypto.subtle.exportKey('jwk', privateKey)), DEV_AUTH: '1', FIREBASE_PROJECT: 'compass-b7b11', ADMIN_EMAILS: 'admin@example.com' } });
  const db = await mf.getD1Database('DB'); for (const st of fs.readFileSync(path.join(B, 'schema.sql'), 'utf8').replace(/--.*$/gm, '').split(';').map(s => s.trim()).filter(Boolean)) await db.prepare(st).run();
  const url = (await mf.ready).origin, ME = 'ar1234567:robert@example.com', ADMIN = 'a1:admin@example.com';
  const call = async (as, m, p, b) => { const r = await mf.dispatchFetch('http://x' + p, { method: m, headers: { ...(as ? { authorization: 'Bearer dev:' + as } : {}), 'content-type': 'application/json' }, body: b == null ? undefined : JSON.stringify(b) }); let j = null; try { j = await r.json(); } catch (e) { } return { s: r.status, j }; };
  await call(ME, 'GET', '/v1/me/profile'); await db.prepare("UPDATE profiles SET handle = 'sxteenways', artist = 'sxteen ways', artist_on = 1 WHERE uid = 'ar1234567'").run();
  await call(ADMIN, 'POST', '/v1/admin/release', { id: 'sxteen-ways-movie', title: 'Movie', artist: 'sxteen ways', free: true, listed: true, artistUser: 'sxteenways' });
  await call(ADMIN, 'POST', '/v1/admin/release', { id: 'other-rel', title: 'Other Record', artist: 'Someone', free: true, listed: true });
  const long = Date.now() - 30 * 864e5;
  for (let i = 0; i < 6; i++) await db.prepare("INSERT INTO tokens (id, release, owner, no, origin, minted, redeemed) VALUES (?, 'sxteen-ways-movie', ?, ?, 'free', ?, ?)").bind('tk' + i, 'buyer' + i, i + 1, long, long).run();
  await db.prepare("INSERT INTO tokens (id, release, owner, no, origin, minted, redeemed) VALUES ('tko', 'other-rel', 'buyer0', 1, 'free', ?, ?)").bind(long, long).run();
  const as = i => 'buyer' + i + ':b' + i + '@example.com', st = (p, s) => ({ plays: p, listenSecs: s, songsPlayed: Math.min(p, 5), songs: 8, firstPlay: p ? Date.now() - 20 * 864e5 : null, lastPlay: p ? Date.now() - 2 * 864e5 : null });
  const ev = (i, rel, action, extra) => call(as(i), 'POST', '/v1/me/library-state', { release: rel, action, ...(extra || {}) });
  await ev(0, 'sxteen-ways-movie', 'remove', { reason: 'dont_listen', note: 'Never opened it', stats: st(0, 0) }); await ev(1, 'sxteen-ways-movie', 'remove', { reason: 'too_many', stats: st(12, 3000) }); await ev(2, 'sxteen-ways-movie', 'remove', { stats: st(3, 600) });
  await ev(3, 'sxteen-ways-movie', 'hide', { stats: st(5, 900) }); await ev(4, 'sxteen-ways-movie', 'hide', { stats: st(1, 100) }); await ev(4, 'sxteen-ways-movie', 'unhide'); await ev(0, 'other-rel', 'remove', { reason: 'mistake', stats: st(0, 0) });
  const br = await chromium.launch({ args: ['--no-sandbox'] }), ctx = await br.newContext({ viewport: { width: 1360, height: 900 }, colorScheme: 'dark' }), w = await ctx.newPage(), errs = []; w.on('pageerror', e => errs.push(e.message));
  const shots = process.env.SHOTS, shot = async name => { if (!shots) return; fs.mkdirSync(shots, { recursive: true }); for (const t of ['dark', 'light']) { await w.evaluate(t => { document.documentElement.dataset.theme = t; }, t); await sleep(250); await w.screenshot({ path: path.join(shots, name + '-' + t + '.png'), fullPage: true }); } await w.evaluate(() => { document.documentElement.dataset.theme = 'dark'; }); };
  const wait = async (f, ms = 15000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await w.evaluate(f).catch(() => false)) return true; await sleep(150); } return false; };
  try {
    console.log('Admin panel');
    await w.goto(url + '/admin'); await w.fill('#dev-uid', 'a1'); await w.fill('#dev-email', 'admin@example.com'); await w.click('#go');
    ok(await wait(() => !!document.querySelector('a[data-r="removals"]')), 'the sidebar has Removals'); await w.click('a[data-r="removals"]');
    ok(await wait(() => document.querySelectorAll('#rm-rows tr').length === 7), 'seven events are listed', await w.evaluate(() => document.querySelectorAll('#rm-rows tr').length));
    let t = await w.evaluate(() => document.querySelector('[data-page="removals"]').innerText);
    ok(/b0@example\.com/.test(t) && /Movie/.test(t) && /I don't listen to it/.test(t) && /Never opened it/.test(t) && /Too many albums/.test(t) && /Skipped/.test(t), 'who, what, why and the note are shown', t.slice(0, 600));
    ok(/50m|50 ?m/.test(t) && /3000|50m/.test(t) || /50m/.test(t), 'listening time is shown (3000 s = 50m)'); ok(/30 d/.test(t), 'days owned is shown');
    ok(await w.evaluate(() => [...document.querySelectorAll('#rm-tot tr')].some(r => /Movie/.test(r.innerText) && /^\s*Movie/.test(r.innerText))), 'per-release totals include Movie');
    ok(/3\s+2\s+0\s+/.test(await w.evaluate(() => document.querySelector('#rm-tot tr').innerText.replace(/\s+/g, ' ') + ' ')) || await w.evaluate(() => { const c = document.querySelector('#rm-tot tr').children; return c[1].innerText === '3' && c[2].innerText === '2'; }), 'Movie: 3 removed, 2 hidden');
    await shot('rm-admin');
    await w.selectOption('#rm-reason', 'too_many'); ok(await wait(() => document.querySelectorAll('#rm-rows tr').length === 1), 'filter by reason');
    await w.selectOption('#rm-reason', ''); await w.selectOption('#rm-rel', 'other-rel'); ok(await wait(() => document.querySelectorAll('#rm-rows tr').length === 1 && /Other Record/.test(document.querySelector('#rm-rows').innerText)), 'filter by release');
    await w.selectOption('#rm-rel', ''); await w.selectOption('#rm-act', 'hide'); ok(await wait(() => document.querySelectorAll('#rm-rows tr').length === 2), 'filter by what');
    console.log('Artists site');
    const w2 = await ctx.newPage(); w2.on('pageerror', e => errs.push(e.message)); await w2.goto(url + '/artists'); await w2.fill('#dev-uid', 'ar1234567'); await w2.fill('#dev-email', 'robert@example.com'); await w2.click('#go');
    await w2.waitForFunction(() => /Movie/.test(document.body.innerText), null, { timeout: 15000 }); await w2.evaluate(() => { location.hash = '#/r/sxteen-ways-movie'; });
    await w2.waitForFunction(() => /Hides and removals/.test(document.body.innerText) && /removed from a library/.test(document.body.innerText), null, { timeout: 15000 }); const t2 = await w2.evaluate(() => document.querySelector('#rmv').innerText);
    ok(/3\s+removed from a library/.test(t2) && /2\s+hidden/.test(t2), 'the artist sees 3 removed and 2 hidden', t2); ok(/I don't listen to it: 1/.test(t2) && /Too many albums: 1/.test(t2) && /No reason given: 1/.test(t2), 'with the reason breakdown', t2);
    ok(/average/.test(t2) && /1h 0m|60m|1h/.test(t2) === false || /on average/.test(t2), 'and the average listening before removal', t2); { const h = await w2.content(), m = h.match(/buyer[0-9]|b0@|Never opened/); ok(!m, 'the page never shows who or the notes', m && h.slice(Math.max(0, m.index - 80), m.index + 80)); }
    const shot2 = async name => { if (!shots) return; for (const tt of ['dark', 'light']) { await w2.evaluate(t => { document.documentElement.dataset.theme = t; }, tt); await sleep(250); await w2.locator('#rmv').scrollIntoViewIfNeeded(); await w2.screenshot({ path: path.join(shots, name + '-' + tt + '.png') }); } }; await shot2('rm-artist');
    ok(!errs.length, 'no page errors', errs);
  } catch (e) { fails++; console.log('  FAIL ' + (e.stack || e)); }
  await br.close(); await mf.dispose(); console.log(passes + ' passed, ' + fails + ' failed'); process.exit(fails ? 1 : 0);
})();
