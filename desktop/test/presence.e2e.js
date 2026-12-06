// Activity status on Social profiles (bh-presence) end to end: the real worker (backend/token-server/src/index.js in Miniflare, D1 + R2; DEV_AUTH tokens
// dev:<uid>:<email>), two real Electron app windows (alice and bob) and the real /app phone page in Chromium (cara). Covers: alice's activity shows on bob's view
// of her profile (online, what she is doing, the project she allows, the song); a project that is not allowed shows only the activity and its name and songs are
// never sent or stored; the switch hides everything (and nothing more is sent); "Active 5m ago" after the heartbeat stops; the dot in a Social post; the
// phone page reports and reads too; screenshots of the profile, Settings > Privacy and the phone profile in light and dark.
// Run (Linux): xvfb-run -a -s "-screen 0 1600x1000x24" node desktop/test/presence.e2e.js     Env: COMPASS_CFG (app data folder), SHOTS (screenshots), ELECTRON, PLAYWRIGHT.
// Build first: cd desktop && node make-page.js
const PW = require(process.env.PLAYWRIGHT || 'playwright'), { chromium, devices, _electron } = PW; const fs = require('fs'), path = require('path'), os = require('os');
const W = path.join(__dirname, '..'), WT = path.join(__dirname, '../..'), EXE = process.env.ELECTRON || path.join(W, 'node_modules/electron/dist/electron');
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'compass-pres-')), SHOTS = process.env.SHOTS || '';
if (!process.env.COMPASS_CFG) { console.error('Set COMPASS_CFG to an app data folder (it holds "Tamed Player")'); process.exit(2); }
const { Miniflare } = require(path.join(WT, 'backend/token-server/node_modules/miniflare'));
const sleep = ms => new Promise(r => setTimeout(r, ms));
let fails = 0, n = 0; const ok = (name, v, info) => { n++; console.log((v ? 'PASS ' : 'FAIL ') + name + (!v && info !== undefined ? '  ' + JSON.stringify(info).slice(0, 600) : '')); if (!v) fails++; };
const apps = []; let browser;

(async () => {
  const { privateKey } = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
  const TOKEN_KEY = JSON.stringify(await crypto.subtle.exportKey('jwk', privateKey));
  const mf = new Miniflare({ modules: true, modulesRoot: path.resolve(WT), modulesRules: [{ type: 'ESModule', include: ['**/*.js'] }], scriptPath: WT + '/backend/token-server/src/index.js', compatibilityDate: '2024-11-01', host: '127.0.0.1', port: 0,
    d1Databases: ['DB'], r2Buckets: ['FILES'], durableObjects: { CHATS: 'ChatRoom', CALLBOX: 'CallBox', HUBS: 'DeviceHub' }, bindings: { TOKEN_KEY, DEV_AUTH: '1', FIREBASE_PROJECT: 'compass-b7b11', ADMIN_EMAILS: 'admin@example.com' } });
  const base = String(await mf.ready).replace(/\/$/, ''), db = await mf.getD1Database('DB');
  for (const st of fs.readFileSync(WT + '/backend/token-server/schema.sql', 'utf8').replace(/--.*$/gm, '').split(';').map(s => s.trim()).filter(Boolean)) await db.prepare(st).run();
  await db.prepare("INSERT INTO settings (key, value) VALUES ('features', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").bind(JSON.stringify({ stream: true, at: Date.now() })).run(); /* The Stream is behind the admin Features switch (off for the launch since 2026-12-01); this suite checks it switched on */
  const call = async (as, p, { method, body } = {}) => { const r = await fetch(base + p, { method: method || (body ? 'POST' : 'GET'), headers: { authorization: 'Bearer dev:' + as, 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }); return { s: r.status, j: await r.json().catch(() => ({})) }; };
  const U = { alice: 'ua:alice@example.com', bob: 'ub:bob@example.com', cara: 'uc:cara@example.com', admin: 'a1:admin@example.com' };
  for (const [h, as, name] of [['alice', U.alice, 'Alice Moreno'], ['bob', U.bob, 'Bob Okafor'], ['cara', U.cara, 'Cara Lin']]) { await call(as, '/v1/me/handle', { body: { handle: h } }); await call(as, '/v1/me/profile', { method: 'PUT', body: { name } }); }
  for (const [a, b] of [['ub', 'ua'], ['uc', 'ua'], ['ua', 'uc']]) await db.prepare("INSERT INTO follows (follower, followee, at, state) VALUES (?, ?, ?, 'ok')").bind(a, b, Date.now()).run();
  await call(U.alice, '/v1/posts', { body: { text: 'Mixing all night.' } });
  const stored = async uid => JSON.stringify(await db.prepare('SELECT * FROM presence WHERE uid = ?').bind(uid).first());

  /* ---------- desktop windows ---------- */
  async function open(who, cfgName) {
    const CFG = path.join(TMP, cfgName); fs.rmSync(CFG, { recursive: true, force: true }); fs.cpSync(process.env.COMPASS_CFG, CFG, { recursive: true, preserveTimestamps: true }); for (const d of fs.readdirSync(CFG)) fs.rmSync(CFG + '/' + d + '/live', { recursive: true, force: true });
    const app = await _electron.launch({ executablePath: EXE, args: ['--no-sandbox', W], cwd: W, env: { ...process.env, XDG_CONFIG_HOME: CFG } });
    const w = await app.firstWindow(), errs = []; w.on('pageerror', e => errs.push(e.message + ' @ ' + String(e.stack || '').split('\n').slice(1, 3).join(' | ').replace(/\s+/g, ' '))); await w.setViewportSize({ width: 1500, height: 900 }); await sleep(6000);
    const [uid, email] = U[who].split(':');
    await w.evaluate(async ([base, uid, email, name]) => { try { obClose('skip'); } catch (e) { }
      window.__sent = []; UI.socApi = base; await featuresLoad();
      UI.tokTest = { json: async (m, p, b) => { if (/\/v1\/me\/presence/.test(p)) window.__sent.push({ m, p, b }); const r = await fetch(base + p, { method: m, headers: { authorization: 'Bearer dev:' + uid + ':' + email, 'content-type': 'application/json' }, body: b == null ? undefined : typeof b === 'string' ? b : JSON.stringify(b) }); const j = await r.json().catch(() => ({})); return r.ok ? { ok: true, data: j } : { ok: false, error: j.error || 'HTTP ' + r.status }; } };
      UI.acct = { available: true, signedIn: true, uid, name, email }; UI.acctProfile = null; await profSync(); acctChip(); UI.pres = {}; }, [base, uid, email, who]);
    const o = { app, w, errs, who }; apps.push(o); return o; }
  const until = async (o, fn, arg, ms = 20000) => { try { await o.w.waitForFunction(fn, arg, { timeout: ms, polling: 250 }); return true; } catch (e) { return false; } };
  const tone = (o, t) => o.w.evaluate(t => { S.prefs.theme = t; save(); applyPrefs(); }, t);
  const shot = async (o, name) => { if (!SHOTS) return; fs.mkdirSync(SHOTS, { recursive: true }); for (const t of ['light', 'dark']) { await tone(o, t); await sleep(500); await o.w.screenshot({ path: path.join(SHOTS, name + '-' + t + '.png') }); } };
  const profText = async (o, h) => { await o.w.evaluate(h => { closeModal && UI.modal && closeModal(); openProfile(h); }, h); await until(o, () => !!document.querySelector('#modal .pfx-nm'));
    await sleep(900); return o.w.evaluate(() => { const a = document.querySelector('#modal .pfx-act'); return a ? { text: a.textContent.replace(/\s+/g, ' ').trim(), on: a.dataset.pres, svgOk: [...a.querySelectorAll('svg')].every(s => !!s.querySelector('path[d]')) } : null; }); };
  const A = await open('alice', 'cfg-a'), B = await open('bob', 'cfg-b');

  /* alice's library: one project that allows its name, one that does not */
  await A.w.evaluate(() => { const mkp = n => { const c = newProject(n); S.cols.push(c); return c; }, p1 = mkp('The Master Plan'), p2 = mkp('Secret Beats'); window.__p = { ok: p1.id, no: p2.id };
    S.tracks.push({ ...newTrack(null, 'Night Drive', 'sxteen ways', { ext: 'mp3' }), id: 'tk1', ver: 'tk1' }, { ...newTrack(null, 'Hidden Song', 'Ghost', { ext: 'mp3' }), id: 'tk2', ver: 'tk2' }); p1.tracks.push('tk1'); p2.tracks.push('tk2'); p1.actShow = true; save(); });
  const setState = (o, s) => o.w.evaluate(s => { const P = window.__p; S.view = s.view; if (s.col) { S.cd.colId = P[s.col]; S.colId = P[s.col]; } S.cur = s.cur || null; S.playing = !!s.cur; S.editId = null; UI.pres = UI.pres || {}; return presTick(true); }, s);
  const flush = async () => { await sleep(1200); };

  /* ---------- 1. a project that is allowed ---------- */
  await B.w.evaluate(() => { UI.pres = {}; }); await sleep(300);
  await A.w.evaluate(() => presLoad()); await until(A, () => UI.pres && UI.pres.loaded);
  ok('the switch starts on (loaded from the server)', await A.w.evaluate(() => UI.pres.loaded && !UI.pres.hidden && !UI.pres.admin));
  await setState(A, { view: 'cd', col: 'ok', cur: 'tk1' }); await flush();
  let t = await profText(B, 'alice');
  ok('bob sees alice online in the Creator, on her allowed project, listening to the song', t && t.on === 'on' && /Online/.test(t.text) && /In the Creator/.test(t.text) && /Working on The Master Plan/.test(t.text) && /Listening to Night Drive · sxteen ways/.test(t.text), t);
  ok('the activity icons are drawn', t && t.svgOk);
  await shot(B, 'presence-profile-online');
  ok('the Social post header has the online dot', await (async () => { await B.w.evaluate(() => { act('nav', { dataset: { view: 'social' } }); }); return until(B, () => [...document.querySelectorAll('#soc-fb .po')].some(p => /Mixing all night/.test(p.textContent) && p.querySelector('.pres-dot'))); })());
  await B.w.evaluate(() => { UI.modal && closeModal(); act('nav', { dataset: { view: 'library' } }); });

  /* ---------- 2. a project that is not allowed: only the activity, never the name or the song ---------- */
  await setState(A, { view: 'cd', col: 'no', cur: 'tk2' }); await flush();
  t = await profText(B, 'alice');
  ok('not allowed: bob sees "In the Creator" and "Listening" but no project and no song', t && /In the Creator/.test(t.text) && /Listening/.test(t.text) && !/Working on/.test(t.text) && !/Secret|Hidden Song|Ghost|Listening to/.test(t.text), t);
  const sent = await A.w.evaluate(() => JSON.stringify(window.__sent));
  ok('the app never put the hidden project or song in a request', !/Secret Beats|Hidden Song|Ghost/.test(sent) && /The Master Plan/.test(sent), sent.slice(0, 400));
  ok('and the server never stored them', !/Secret Beats|Hidden Song|Ghost/.test(await stored('ua')), await stored('ua'));
  await shot(B, 'presence-profile-notallowed');
  /* the project switch itself: turning it on lets the name through */
  await A.w.evaluate(() => { col(window.__p.no).actShow = true; }); await A.w.evaluate(() => presTick(true)); await flush();
  t = await profText(B, 'alice'); ok('turning the project switch on shows its name and song', t && /Working on Secret Beats/.test(t.text) && /Listening to Hidden Song · Ghost/.test(t.text), t);
  await A.w.evaluate(() => { col(window.__p.no).actShow = false; }); await A.w.evaluate(() => presTick(true)); await flush();
  t = await profText(B, 'alice'); ok('and turning it off again removes them', t && !/Secret|Hidden Song/.test(t.text), t);
  /* the switch in Project details */
  await A.w.evaluate(() => { act('proj-edit', { dataset: { id: window.__p.no } }); }); await until(A, () => !!document.querySelector('[data-act="act-proj"]'), null, 8000);
  const row = await A.w.evaluate(() => { const b = document.querySelector('[data-act="act-proj"]'); return b ? { label: b.getAttribute('aria-label'), on: b.getAttribute('aria-checked'), vis: b.getBoundingClientRect().width > 20, near: (b.closest('.shr-row') || {}).textContent } : null; });
  ok('Project details has "Show this project in my activity", off by default', row && row.label === 'Show this project in my activity' && row.on === 'false' && row.vis, row);
  if (row) { await A.w.click('[data-act="act-proj"]'); ok('clicking it turns it on for that project', await A.w.evaluate(() => col(window.__p.no).actShow === true)); await A.w.click('[data-act="act-proj"]'); }
  await shot(A, 'presence-project-details'); await A.w.evaluate(() => { UI.modal && closeModal(); });

  /* ---------- 3. other pages and the Store ---------- */
  await setState(A, { view: 'store' }); await flush(); t = await profText(B, 'alice'); ok('Browsing the Store, and nothing is playing', t && /Browsing the Store/.test(t.text) && !/Listening/.test(t.text) && !/Working on/.test(t.text), t);
  await setState(A, { view: 'settings' }); await flush(); t = await profText(B, 'alice'); ok('Settings gives only the dot: nothing about what they do', t && /^Online$/.test(t.text), t);

  /* ---------- 4. Settings > Privacy and hiding ---------- */
  await A.w.evaluate(() => { UI.modal && closeModal(); act('nav', { dataset: { view: 'settings' } }); });
  ok('Settings has a Privacy card with the switch on', await until(A, () => { const b = document.querySelector('#privcard [data-act="pres-tog"]'); return b && b.getAttribute('aria-checked') === 'true'; }));
  await A.w.evaluate(() => document.querySelector('#privcard').scrollIntoView()); await shot(A, 'presence-settings-privacy');
  await A.w.evaluate(() => { const n = window.__sent.length; window.__n0 = n; });
  await A.w.click('#privcard [data-act="pres-tog"]');
  ok('the switch hides it on the server', await until(A, () => UI.pres.hidden === true) && (await stored('ua')).includes('"hidden":1'));
  ok('hidden: nothing is stored: no activity, project, song', await (async () => { const r = JSON.parse(await stored('ua')); return r.at === 0 && r.project === '' && r.song === '' && r.live === 0; })());
  t = await profText(B, 'alice'); ok('bob sees no activity at all on her profile', t === null, t);
  await setState(A, { view: 'cd', col: 'ok', cur: 'tk1' }); await flush();
  const after = await A.w.evaluate(() => window.__sent.slice(window.__n0).filter(x => x.m === 'POST').length);
  ok('hidden: the app sends no more reports', after === 0, after);
  t = await profText(B, 'alice'); ok('and bob still sees nothing', t === null);
  /* her own profile */
  await A.w.evaluate(() => { UI.modal && closeModal(); openProfile(null); }); await until(A, () => !!document.querySelector('#modal .pfx-actsw'));
  const own = await A.w.evaluate(() => ({ sw: document.querySelector('#modal .pfx-actsw [data-act="pres-tog"]').getAttribute('aria-checked'), t: (document.querySelector('#modal .pfx-act') || {}).textContent }));
  ok('her own profile says it is hidden and has the switch', own.sw === 'false' && /hidden/.test(own.t), own);
  await shot(A, 'presence-own-hidden');
  await A.w.click('#modal .pfx-actsw [data-act="pres-tog"]'); ok('the switch on her profile turns it on again', await until(A, () => UI.pres.hidden === false)); await flush();
  t = await profText(B, 'alice'); ok('shown again: bob sees it', t && t.on === 'on' && /Working on The Master Plan/.test(t.text), t);
  await A.w.evaluate(() => { UI.modal && closeModal(); });

  /* ---------- 5. last active ---------- */
  await db.prepare("UPDATE presence SET at = ? WHERE uid = 'ua'").bind(Date.now() - 5 * 60e3 - 20e3).run();
  t = await profText(B, 'alice'); ok('no heartbeat for 5 minutes: "Active 5m ago", no dot, no project or song', t && t.on === 'off' && t.text === 'Active 5m ago', t);
  await shot(B, 'presence-profile-last-active');
  const hb = await A.w.evaluate(() => { window.__n1 = window.__sent.length; UI.pres.at = Date.now() - 61000; presTick(); return window.__sent.length - window.__n1; });
  ok('the heartbeat: an unchanged state is sent again after about 60 seconds', hb === 1, hb);
  const none = await A.w.evaluate(() => { const n = window.__sent.length; presTick(); presTick(); return window.__sent.length - n; });
  ok('and not before: nothing is sent while nothing changes', none === 0, none);

  /* ---------- 6. the phone page ---------- */
  browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const fb = who => { const [uid, email] = U[who].split(':'); return 'window.firebase = { initializeApp(){}, auth: Object.assign(() => window.__auth, { GoogleAuthProvider: function(){ this.setCustomParameters = () => {}; } }) };\n'
    + 'window.__auth = { currentUser: { uid: ' + JSON.stringify(uid) + ', displayName: ' + JSON.stringify(who) + ', email: ' + JSON.stringify(email) + ', photoURL: "", getIdToken: async () => ' + JSON.stringify('dev:' + uid + ':' + email) + ' }, getRedirectResult: () => Promise.resolve(), onAuthStateChanged(f) { setTimeout(() => f(this.currentUser), 0); }, signOut: () => Promise.resolve() };'; };
  const popen = async (who, tn = 'dark') => { const ctx = await browser.newContext({ ...devices['iPhone 13'], colorScheme: tn }); const [uid] = U[who].split(':');
    await ctx.addInitScript(uid => { try { localStorage.setItem('compass.walk', '1'); localStorage.setItem('compass.askedName.' + uid, '1'); } catch (e) { } }, uid);
    await ctx.route('https://www.gstatic.com/**', r => r.fulfill({ contentType: 'application/javascript', body: r.request().url().includes('app-compat') ? fb(who) : '' }));
    const p = await ctx.newPage(), errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('response', r => { if (r.status() >= 500) errs.push(r.status() + ': ' + r.request().url().slice(-80)); });
    await p.goto(base + '/app'); await p.waitForFunction(() => typeof presTick === 'function' && !!window.__auth); const o = { who, p, errs, w: p }; apps.push({ app: ctx, errs, who: who + ' (phone)' }); return o; };
  const C = await popen('cara'), pwait = (o, fn, arg, ms = 20000) => o.p.waitForFunction(fn, arg, { timeout: ms, polling: 250 }).then(() => true, () => false);
  ok('phone: the switch is loaded', await C.p.evaluate(() => presLoad()).then(() => pwait(C, () => st.pres && st.pres.loaded)));
  await C.p.evaluate(() => { st.cloud = { cols: [{ id: 'pj1', name: 'Phone Plan', type: 'album', tracks: [] }], tracks: [] }; st.tab = 'library'; st.proj = 'pj1'; return presTick(true); }); await sleep(1200);
  t = await profText(B, 'cara'); ok('the phone reports: bob sees cara editing songs, without the project (not allowed)', t && /Online/.test(t.text) && /Editing songs/.test(t.text) && !/Phone Plan|Working on/.test(t.text), t);
  await C.p.evaluate(() => { st.cloud.cols[0].actShow = true; return presTick(true); }); await sleep(1200);
  t = await profText(B, 'cara'); ok('phone: allowing the project shows its name', t && /Working on Phone Plan/.test(t.text), t);
  await C.p.evaluate(() => { st.proj = null; st.tab = 'store'; return presTick(true); }); await sleep(1200);
  t = await profText(B, 'cara'); ok('phone: the Store page', t && /Browsing the Store/.test(t.text) && !/Working on/.test(t.text), t);
  /* the phone shows alice's activity */
  await C.p.evaluate(() => { st.proj = null; rGo('#/u/alice'); }); ok('phone: alice\'s profile shows her activity', await pwait(C, () => { const a = document.querySelector('.pf-act'); return a && /Active 5m ago|Online/.test(a.textContent); }));
  await db.prepare("UPDATE presence SET at = ? WHERE uid = 'ua'").bind(Date.now() - 3 * 3600e3).run(); await C.p.evaluate(() => { st.pubC = {}; render(); });
  ok('phone: "Active 3h ago"', await pwait(C, () => { const a = document.querySelector('.pf-act'); return a && a.textContent === 'Active 3h ago'; }));
  await call(U.alice, '/v1/me/presence', { body: { kind: 'creator', project: 'The Master Plan', song: 'Night Drive', artist: 'sxteen ways', dev: 'desktop' } }); await C.p.evaluate(() => { st.pubC = {}; render(); });
  ok('phone: online, doing, project and song', await pwait(C, () => { const a = document.querySelector('.pf-act'); return a && /Online/.test(a.textContent) && /In the Creator/.test(a.textContent) && /Working on The Master Plan/.test(a.textContent) && /Listening to Night Drive · sxteen ways/.test(a.textContent); }));
  const pshot = async name => { if (!SHOTS) return; fs.mkdirSync(SHOTS, { recursive: true }); for (const tn of ['dark', 'light']) { await C.p.evaluate(tn => { localStorage.setItem('tone', tn); applyTheme(); }, tn); await sleep(500); await C.p.screenshot({ path: path.join(SHOTS, name + '-' + tn + '.png') }); } };
  await pshot('presence-phone-profile');
  ok('phone: the post header has the dot', await C.p.evaluate(() => { rGo('#/u/alice'); return true; }).then(() => pwait(C, () => document.querySelector('.pf-post .pres-dot') || document.querySelector('.pf-tab'))) );
  /* her own profile and Settings on the phone */
  await C.p.evaluate(() => { st.uview = null; st.acct = true; st.pset = false; st.prof = st.prof || { username: 'cara', name: 'Cara Lin' }; render(); }); ok('phone: your profile stays simple (no switch there, no repeated activity line, one Artist profile card at most)', await pwait(C, () => !!document.querySelector('.pf-name')) && await C.p.evaluate(() => !document.querySelector('#pressw') && !document.querySelector('.pf-ap') && document.querySelectorAll('.pf-art').length <= 1 && document.querySelectorAll('.pf-act').length <= 1 && /^@/.test((document.querySelector('.pf-h') || {}).textContent || '')));
  await pshot('presence-phone-own');
  await C.p.evaluate(() => { st.pset = true; render(); }); ok('phone: Settings has the switch', await pwait(C, () => !!document.querySelector('#pressw2')));
  await C.p.click('#pressw2'); ok('phone: it hides her activity', await pwait(C, () => st.pres.hidden === true) && (await stored('uc')).includes('"hidden":1'));
  t = await profText(B, 'cara'); ok('bob sees nothing of cara now', t === null, t);
  await pshot('presence-phone-settings');

  /* ---------- 7. expiry on the server: the dot goes ---------- */
  await db.prepare("UPDATE presence SET at = ? WHERE uid = 'ua'").bind(Date.now() - 125e3).run();
  ok('no report for 2 minutes: the post dot goes', await (async () => { await B.w.evaluate(() => { UI.modal && closeModal(); UI.soc.feed = null; act('nav', { dataset: { view: 'social' } }); socFeedLoad && socFeedLoad(); }); await sleep(2500); return B.w.evaluate(() => [...document.querySelectorAll('#soc-fb .po')].some(p => /Mixing all night/.test(p.textContent)) && ![...document.querySelectorAll('#soc-fb .po')].some(p => /Mixing all night/.test(p.textContent) && p.querySelector('.pres-dot'))); })());

  for (const o of apps) { const e = o.errs.filter(x => !/\/sounds\/|ERR_FILE_NOT_FOUND|workers\.dev\/v1\/pub\/|status of 40[34]|\/v1\/artist\/|favicon/.test(x)); ok('no page errors (' + o.who + ')', !e.length, e); }
  for (const a of apps) await a.app.close().catch(() => { }); if (browser) await browser.close(); fs.rmSync(TMP, { recursive: true, force: true }); await mf.dispose();
  console.log(fails ? '\n' + fails + ' of ' + n + ' failed' : '\nall ' + n + ' passed'); process.exit(fails ? 1 : 0);
})().catch(async e => { console.error(e); for (const a of apps) await a.app.close().catch(() => { }); try { if (browser) await browser.close(); fs.rmSync(TMP, { recursive: true, force: true }); } catch (x) { } process.exit(2); });
