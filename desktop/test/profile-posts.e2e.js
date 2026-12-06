// Portfolio posts in the profile window (owner, 2026-12-02), end to end in the real Electron app with The Stream switched OFF (as live):
// there is no global feed, so people post to their own profile. One app window signs in as alice, then bob, then alice again (UI.tokTest.json
// forwards to one local Miniflare worker, the real backend/token-server/src/index.js; DEV_AUTH tokens dev:<uid>:<email>).
//   alice: New post on her own Portfolio (the composer window), the post lands at the top of her Portfolio.
//   bob: opens alice's profile, likes, comments inside the profile window (no Stream page), shouts; the shout shows on bob's own Portfolio.
//   alice: Notifications (like, comment, shout) on her own profile with a count; opening one shows the post and its comment; pin to the top.
// Run (Linux): xvfb-run -a -s "-screen 0 1600x1000x24" node desktop/test/profile-posts.e2e.js     Env: COMPASS_CFG, SHOTS, ELECTRON, PLAYWRIGHT.
const { _electron } = require(process.env.PLAYWRIGHT || 'playwright'); const fs = require('fs'), path = require('path'), os = require('os');
const W = path.join(__dirname, '..'), WT = path.join(__dirname, '../..'), EXE = process.env.ELECTRON || path.join(W, 'node_modules/electron/dist/electron');
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'compass-pp-')), SHOTS = process.env.SHOTS || '';
const { Miniflare } = require(path.join(WT, 'backend/token-server/node_modules/miniflare'));
const sleep = ms => new Promise(r => setTimeout(r, ms));
let fails = 0, passes = 0; const ok = (name, v, info) => { console.log((v ? '  ok  ' : '  FAIL ') + name + (!v && info !== undefined ? '  ' + JSON.stringify(info).slice(0, 500) : '')); if (v) passes++; else fails++; };
(async () => {
  if (!process.env.COMPASS_CFG) process.env.COMPASS_CFG = await require('./make-fixture').fresh();
  const { privateKey } = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
  const mf = new Miniflare({ modules: true, modulesRoot: path.resolve(WT), modulesRules: [{ type: 'ESModule', include: ['**/*.js'] }], scriptPath: WT + '/backend/token-server/src/index.js', compatibilityDate: '2024-11-01', host: '127.0.0.1', port: 0,
    d1Databases: ['DB'], r2Buckets: ['FILES'], durableObjects: { CALLBOX: 'CallBox' }, bindings: { TOKEN_KEY: JSON.stringify(await crypto.subtle.exportKey('jwk', privateKey)), DEV_AUTH: '1', FIREBASE_PROJECT: 'compass-b7b11', ADMIN_EMAILS: 'admin@example.com' } });
  const base = String(await mf.ready).replace(/\/$/, ''), db = await mf.getD1Database('DB');
  for (const st of fs.readFileSync(WT + '/backend/token-server/schema.sql', 'utf8').replace(/--.*$/gm, '').split(';').map(s => s.trim()).filter(Boolean)) await db.prepare(st).run();
  const call = async (as, p, { method, body } = {}) => { const r = await fetch(base + p, { method: method || (body ? 'POST' : 'GET'), headers: { authorization: 'Bearer dev:' + as, 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }); return { s: r.status, j: await r.json().catch(() => ({})) }; };
  const U = { alice: 'ua:alice@example.com', bob: 'ub:bob@example.com' };
  for (const [a, b] of [['ua', 'ub'], ['ub', 'ua']]) await db.prepare("INSERT INTO follows (follower, followee, at, state) VALUES (?, ?, ?, 'ok')").bind(a, b, Date.now()).run(); // C2: only friends (mutual follows) comment
  for (const [h, as, name] of [['alice', U.alice, 'Alice Moreno'], ['bob', U.bob, 'Bob Okafor']]) { await call(as, '/v1/me/handle', { body: { handle: h } }); await call(as, '/v1/me/profile', { method: 'PUT', body: { name, bio: name + ' makes music.' } }); }
  ok('The Stream is off on this server (as live)', (await call(U.alice, '/v1/features')).j.stream === false);

  const CFG = path.join(TMP, 'cfg'); fs.cpSync(process.env.COMPASS_CFG, CFG, { recursive: true });
  const app = await _electron.launch({ executablePath: EXE, args: ['--no-sandbox', W], cwd: W, env: { ...process.env, XDG_CONFIG_HOME: CFG } });
  const w = await app.firstWindow(), errs = []; w.on('pageerror', e => errs.push(e.message)); await w.setViewportSize({ width: 1500, height: 900 }); await sleep(6000);
  const ev = (f, a) => w.evaluate(f, a);
  const until = async (f, a, ms = 15000) => { try { await w.waitForFunction(f, a, { timeout: ms, polling: 200 }); return true; } catch (e) { return false; } };
  const shot = async n => { if (!SHOTS) return; fs.mkdirSync(SHOTS, { recursive: true }); for (const t of ['dark', 'light']) { await ev(t => { S.prefs.theme = t; applyPrefs(); }, t); await sleep(400); await w.screenshot({ path: path.join(SHOTS, n + '-' + t + '.png') }); } await ev(() => { S.prefs.theme = 'dark'; applyPrefs(); }); };
  const as = async who => { const [uid, email] = U[who].split(':'); await ev(async ([base, uid, email, name]) => { if (UI.modal) closeModal(); UI.socApi = base; await featuresLoad();
      UI.tokTest = { json: async (m, p, b) => { const r = await fetch(base + p, { method: m, headers: { authorization: 'Bearer dev:' + uid + ':' + email, 'content-type': 'application/json' }, body: b == null ? undefined : typeof b === 'string' ? b : JSON.stringify(b) }); const j = await r.json().catch(() => ({})); return r.ok ? { ok: true, data: j } : { ok: false, error: j.error || 'HTTP ' + r.status }; } };
      UI.acct = { available: true, signedIn: true, uid, name, email }; UI.acctProfile = null; UI.soc.pins = undefined; UI.pfNotifAt = 0; await profSync(); acctChip(); }, [base, uid, email, who]); await sleep(500); };
  try {
    await ev(() => { try { obClose('skip'); } catch (e) { } S.prefs.theme = 'dark'; save(); });
    await as('alice');
    ok('no Stream page: the sidebar item is Messages', await ev(() => !FEATURES.stream && NAV_ITEMS.find(n => n[0] === 'social')[1] === 'Messages'));

    console.log('alice posts to her Portfolio');
    await ev(() => openProfile()); ok('her profile opens on Portfolio', await until(() => UI.pf && UI.pf.tab === 'posts' && !!document.querySelector('#modal .pfx-sec')));
    ok('Portfolio has New post and Notifications', await until(() => !!document.querySelector('#modal [data-act="pfx-new"]') && !!document.querySelector('#modal [data-act="pfx-tab"][data-k="notif"]')));
    await shot('pp-own-empty');
    await w.locator('#modal [data-act="pfx-new"]').click(); ok('New post opens the composer', await until(() => !!document.querySelector('#stm-cmp.open #soc-text')));
    await w.locator('#soc-text').fill('First beat tape is done. Mixing all week.'); await shot('pp-composer');
    await w.locator('#stm-cmp [data-act="soc-post"]').click();
    ok('the post lands on her Portfolio', await until(() => [...document.querySelectorAll('#modal .pfx-tab .po')].some(e => /First beat tape is done/.test(e.textContent)) && !document.querySelector('#stm-cmp')));
    const pid = (await call(U.alice, '/v1/u/alice/posts')).j.posts[0].id; ok('the server has it', !!pid);
    await call(U.alice, '/v1/posts', { body: { text: 'Second post, older news.' } });
    await shot('pp-own-post');

    console.log('bob likes, comments and shouts');
    await as('bob'); await ev(() => openProfile('alice'));
    ok('alice\'s Portfolio shows her posts', await until(() => document.querySelectorAll('#modal .pfx-tab .po').length >= 2));
    ok('no New post on someone else\'s profile', await ev(() => !document.querySelector('#modal [data-act="pfx-new"]')));
    await ev(id => document.querySelector(`#modal .po-act.like[data-k="${id}"]`).click(), pid);
    ok('like counts', await until(id => { const b = document.querySelector(`#modal .po-act.like[data-k="${id}"]`); return b && b.getAttribute('aria-pressed') === 'true'; }, pid));
    await ev(id => document.querySelector(`#modal [data-act="soc-reply"][data-k="${id}"]`).click(), pid);
    ok('comments open inside the profile window, not a Stream page', await until(id => UI.modal && UI.modal.kind === 'profile' && UI.pf.tab === 'post' && UI.pf.thr && UI.pf.thr.post && UI.pf.thr.id === id && !!document.querySelector('#pfr-text'), pid) && await ev(() => S.view !== 'social'));
    await w.locator('#pfr-text').fill('This is going to be big!'); await w.locator('#modal [data-act="pfx-rsend"]').click();
    ok('the comment shows under the post', await until(() => [...document.querySelectorAll('#modal .pfx-tab .po')].some(e => /This is going to be big!/.test(e.textContent)) && UI.pf.thr.post.replies === 1));
    await shot('pp-comments');
    await w.locator('#modal [data-act="pfx-tab"][data-k="posts"]').click(); await until(() => UI.pf.tab === 'posts');
    ok('back to the Portfolio', await until(() => document.querySelectorAll('#modal .pfx-tab .po').length >= 2));
    await ev(id => document.querySelector(`#modal [data-act="soc-repost"][data-k="${id}"]`).click(), pid);
    ok('shout', await until(id => { const b = document.querySelector(`#modal [data-act="soc-repost"][data-k="${id}"]`); return b && b.getAttribute('aria-pressed') === 'true'; }, pid), await ev(() => document.querySelector('#modal [data-act="soc-repost"]') ? document.querySelector('#modal [data-act="soc-repost"]').outerHTML.slice(0, 300) : 'none'));
    await ev(() => { closeModal(); openProfile(); });
    ok('the shout is on bob\'s own Portfolio', await until(() => [...document.querySelectorAll('#modal .pfx-tab .po')].some(e => /First beat tape is done/.test(e.textContent))));
    await shot('pp-shout-on-bob');

    console.log('alice: notifications and pins');
    await as('alice'); await ev(() => openProfile());
    ok('Notifications shows a count', await until(() => UI.pfNotifN >= 3 && !!document.querySelector('#modal .pfx-nn')), await ev(() => UI.pfNotifN));
    await w.locator('#modal [data-act="pfx-tab"][data-k="notif"]').click();
    ok('like, comment and shout are listed', await until(() => ['.nt-like', '.nt-reply', '.nt-repost'].every(s => document.querySelector('#modal ' + s))), await ev(() => (UI.pf.nt || {}).items));
    ok('the count clears', await ev(() => !UI.pfNotifN));
    await shot('pp-notifs');
    await w.locator('#modal .nt-reply').click();
    ok('opening the comment notification shows the post with its comment, in the profile window', await until(() => UI.pf.tab === 'post' && UI.pf.thr && UI.pf.thr.post && [...document.querySelectorAll('#modal .pfx-tab .po')].some(e => /going to be big/.test(e.textContent))));
    ok('back goes to Notifications', await ev(() => document.querySelector('#modal .pfx-pback').dataset.k === 'notif'));
    await w.locator('#modal .pfx-pback').click(); await until(() => UI.pf.tab === 'notif');
    await ev(() => act('pfx-tab', { dataset: { k: 'posts' } })); await until(() => document.querySelectorAll('#modal .pfx-tab .po').length >= 2);
    const old = (await call(U.alice, '/v1/u/alice/posts')).j.posts.find(p => /Second post/.test(p.text)).id;
    await ev(id => { const b = document.querySelector(`#modal [data-act="soc-pmenu"][data-k="${id}"]`); b.click(); }, old); await sleep(300);
    ok('the post menu offers Pin to Portfolio', await until(() => [...document.querySelectorAll('.ctx [data-act="soc-pin"], #ctx [data-act="soc-pin"]')].some(e => /Pin to Portfolio/.test(e.textContent))));
    await ev(() => { const b = [...document.querySelectorAll('[data-act="soc-pin"]')].find(e => /Pin to Portfolio/.test(e.textContent)); b.click(); });
    ok('the pinned post shows first', await until(() => { const f = document.querySelector('#modal .pfx-tab .po'); return f && /Second post/.test(f.textContent); }));
    await shot('pp-pinned');
    ok('no page errors', !errs.length, errs);
  } catch (e) { fails++; console.log('  FAIL test crashed', String(e.stack || e).slice(0, 900)); }
  console.log(`${passes} passed, ${fails} failed`); await app.close().catch(() => { }); await mf.dispose(); fs.rmSync(TMP, { recursive: true, force: true }); process.exit(fails ? 1 : 0);
})();
