// Playback sync with a TV, in real Chromium against the real worker (Miniflare): a TV page (window.CMPN_DEVICE = { kind: 'tv', platform: 'firetv' }), a phone page and a
// browser page of the same account. A TV is controlled from the others and controls nothing: no remote-control UI on it, and the hub refuses its commands.
// The phone and web pages list the TV with its kind and the one-line note. Screenshots (light and dark) go to SHOTS.
// Run: node desktop/test/tv-sync.e2e.js     Env: SHOTS, PLAYWRIGHT.
const fs = require('fs'), path = require('path');
const WT = path.join(__dirname, '../..'), SHOTS = process.env.SHOTS || '';
const { Miniflare } = require(path.join(WT, 'backend/token-server/node_modules/miniflare'));
const sleep = ms => new Promise(r => setTimeout(r, ms));
let fails = 0; const ok = (name, v, info) => { console.log((v ? 'PASS ' : 'FAIL ') + name + (!v && info !== undefined ? '  ' + JSON.stringify(info).slice(0, 500) : '')); if (!v) fails++; };
(async () => {
  const { privateKey } = await globalThis.crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
  const TOKEN_KEY = JSON.stringify(await globalThis.crypto.subtle.exportKey('jwk', privateKey));
  const mf = new Miniflare({ modules: true, modulesRoot: path.resolve(WT), modulesRules: [{ type: 'ESModule', include: ['**/*.js'] }], scriptPath: WT + '/backend/token-server/src/index.js', compatibilityDate: '2024-11-01', host: '127.0.0.1',
    d1Databases: ['DB'], r2Buckets: ['FILES'], durableObjects: { CALLBOX: 'CallBox', CHATS: 'ChatRoom', HUBS: 'DeviceHub' }, bindings: { TOKEN_KEY, DEV_AUTH: '1', FIREBASE_PROJECT: 'compass-b7b11', ADMIN_EMAILS: 'admin@example.com' } });
  const base = String(await mf.ready).replace(/\/$/, ''), db = await mf.getD1Database('DB');
  for (const st of fs.readFileSync(WT + '/backend/token-server/schema.sql', 'utf8').replace(/--.*$/gm, '').split(';').map(s => s.trim()).filter(Boolean)) await db.prepare(st).run();
  const { chromium, devices } = require(process.env.PLAYWRIGHT || 'playwright'); const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const AS = 'ua:alice@example.com';
  const fb = () => 'window.firebase = { initializeApp(){}, auth: Object.assign(() => window.__auth, { GoogleAuthProvider: function(){ this.setCustomParameters = () => {}; } }) };\nwindow.__auth = { currentUser: { uid: "ua", displayName: "alice", email: "alice@example.com", photoURL: "", getIdToken: async () => "dev:' + AS + '" }, getRedirectResult: () => Promise.resolve(), onAuthStateChanged(f) { setTimeout(() => f(this.currentUser), 0); }, signOut: () => Promise.resolve() };';
  const open = async (kind, init) => { const ctx = await browser.newContext(kind === 'phone' ? { ...devices['iPhone 13'], colorScheme: 'dark' } : { viewport: { width: kind === 'tv' ? 1280 : 1100, height: 720 }, colorScheme: 'dark' });
    await ctx.addInitScript(init => { try { localStorage.setItem('compass.walk', '1'); localStorage.setItem('compass.askedName.ua', '1'); if (init.sync) localStorage.setItem('compass.hubSync', '1'); } catch (e) { } if (init.dev) window.CMPN_DEVICE = init.dev; }, init || {});
    await ctx.route('https://www.gstatic.com/**', r => r.fulfill({ contentType: 'application/javascript', body: r.request().url().includes('app-compat') ? fb() : '' }));
    const p = await ctx.newPage(), errs = []; p.on('pageerror', e => errs.push(e.message)); await p.goto(base + '/app'); await p.waitForFunction(() => { try { return typeof hubSheet === 'function' && !!HUB; } catch (e) { return false; } }, null, { timeout: 30000 }); return { p, ctx, errs, kind }; };
  const until = async (o, fn, arg, ms = 15000) => { const end = Date.now() + ms; for (;;) { try { if (await o.p.evaluate(fn, arg)) return true; } catch (e) { } if (Date.now() > end) return false; await sleep(250); } };
  const shots = async (o, name) => { if (!SHOTS) return; fs.mkdirSync(SHOTS, { recursive: true }); for (const t of ['light', 'dark']) { await o.p.emulateMedia({ colorScheme: t }); await o.p.evaluate(t => { localStorage.setItem('tone', t); applyTheme(); }, t); await sleep(500); await o.p.screenshot({ path: path.join(SHOTS, name + '-' + t + '.png') }); } };
  const spy = o => o.p.evaluate(() => { window.__cmds = []; const real = hubCmd; hubCmd = async ev => { window.__cmds.push(ev.cmd); return real(ev); }; });

  const TV = await open('tv', { dev: { kind: 'tv', platform: 'firetv', name: 'Living room' } }), PH = await open('phone', { sync: true }), WB = await open('web', { sync: true });
  await spy(TV);
  ok('tv: the page registers as a tv with its platform and the name it was given', await until(PH, () => { const d = (HUB.snap.devices || []).find(x => x.kind === 'tv'); return !!d && d.platform === 'firetv' && d.name === 'Living room' && d.label === 'Fire TV' && d.online; }));
  ok('tv: Playback sync is on for a TV without being switched on', await TV.p.evaluate(() => hubSyncOn() === true && !localStorage.getItem('compass.hubSync') && HUB.snap.self === HUB.id));
  ok('tv: the page knows it is a tv and its own entry says so', await TV.p.evaluate(() => hubTv() && document.documentElement.classList.contains('hub-tv') && HUB.snap.devices.find(d => d.self).kind === 'tv'));
  ok('phone and web register as phone and web browser', await until(WB, () => { const L = HUB.snap.devices; return L.some(d => d.kind === 'phone' && d.label === 'Phone') && L.some(d => d.kind === 'web' && d.label === 'Web browser'); }));

  /* the phone lists the TV with its kind and the short line, and picks it */
  await PH.p.evaluate(() => hubSheet()); await sleep(400);
  const sheet = await PH.p.evaluate(() => { const s = document.querySelector('#sheet'); return s ? s.innerText : ''; });
  ok('phone: the devices sheet shows "Living room" as a Fire TV with the one-line note', /Living room/.test(sheet) && /Fire TV/.test(sheet) && /Control it from here\. A TV can't control other devices\./.test(sheet) && /Web browser|This phone/.test(sheet), sheet);
  await shots(PH, 'tv-phone-sheet');
  await PH.p.evaluate(() => { const b = [...document.querySelectorAll('#sheet .si')].find(x => /Living room/.test(x.innerText)); b.click(); });
  ok('phone: picking the tv with nothing playing makes the next song or disc play there', await PH.p.evaluate(() => !!hubDrive() && hubDrive().d.kind === 'tv'));
  const sent = await PH.p.evaluate(() => hubCtl('play', { colId: 'c1', trackIds: ['t1', 't2'], index: 1 }));
  ok('phone: starting a song sends it to the tv', sent && await until(TV, () => __cmds.includes('play')));
  for (const [cmd, args] of [['pause', {}], ['resume', {}], ['next', {}], ['prev', {}], ['seek', { position: 20 }], ['volume', { volume: .4 }]]) {
    await PH.p.evaluate(([c, a]) => hubSend(HUB.target, c, a), [cmd, args]); ok('phone: ' + cmd + ' reaches the tv', await until(TV, c => __cmds.includes(c), cmd)); }
  ok('web: also controls the tv', await WB.p.evaluate(async () => { const t = HUB.snap.devices.find(d => d.kind === 'tv'); await hubSend(t.id, 'pause', {}); return true; }) && await until(TV, () => __cmds.filter(c => c === 'pause').length >= 2));

  /* a TV controls nothing */
  const r = await TV.p.evaluate(async () => { const p = HUB.snap.devices.find(d => d.kind === 'phone'); try { await api('/v1/hub/cmd', { device: HUB.id, to: p.id, cmd: 'play', args: { trackIds: ['t1'] } }); return 'sent'; } catch (e) { return e.message; } });
  ok('tv: its own commands are refused with a plain message', /TV can't control/.test(r), r);
  /* the phone starts playing "on its own": the TV reports a state, and the phone then drives it */
  await TV.p.evaluate(() => api('/v1/hub/state', { device: HUB.id, claim: true, state: { colId: 'c1', trackIds: ['t1'], trackId: 't1', title: 'Song', paused: false } }));
  ok('phone: the tv, when it plays, is shown as the player the phone controls', await until(PH, () => { const R = hubRemote(); return !!R && R.d.kind === 'tv'; }));
  ok('tv: it never gets remote-control UI even when another device plays', await TV.p.evaluate(() => { hubApply({ ...HUB.snap, active: HUB.snap.devices.find(d => d.kind === 'phone').id, state: { title: 'x', trackIds: ['t1'], paused: false } }); return hubRemote() === null && hubDrive() === null && hubCtl('pause') === false; }));
  await TV.p.evaluate(() => hubSheet()); ok('tv: the devices sheet never opens on a tv', await TV.p.evaluate(() => { const s = document.querySelector('#sheet'); return !s || s.hidden || !s.innerText.trim(); }));

  /* the TV's CD Player screen: 3D model or flat cover art, from its own button and from the phone */
  const fake = "({ key: 'col:x1', rel: 'p:x1', title: 'Night Drive', artist: 'Bob', art: 'background:linear-gradient(135deg,#3a6df0,#e0508a)', songs: ['One', 'Two'], play() {} })";
  await TV.p.evaluate(f => { try { openCD(eval(f)); } catch (e) { window.__cdErr = String(e); } }, fake); await sleep(800);
  ok('tv view: the CD Player on a tv has a focusable button for cover art / 3D', await TV.p.evaluate(() => { const b = document.querySelector('#cd #tvview'); return !!b && b.tagName === 'BUTTON' && /Cover/.test(b.textContent) && !document.querySelector('#cd').classList.contains('tvflat'); }), await TV.p.evaluate(() => window.__cdErr));
  ok('tv view: the phone has no such button (only a tv)', !(await PH.p.evaluate(() => !!document.querySelector('#tvview'))));
  await shots(TV, 'tv-cd-3d');
  await TV.p.evaluate(() => document.querySelector('#tvview').click()); await sleep(600);
  ok('tv view: pressing the button shows the cover art, remembers it and reports it', await TV.p.evaluate(() => document.querySelector('#cd').classList.contains('tvflat') && localStorage.getItem('compass.tvView') === 'cover' && /3D/.test(document.querySelector('#tvview').textContent)));
  await shots(TV, 'tv-cd-cover');
  await PH.p.evaluate(() => hubSend(HUB.snap.devices.find(d => d.kind === 'tv').id, 'view', { mode: '3d' })); 
  ok('tv view: the phone switches it back to the 3D model', await until(TV, () => !document.querySelector('#cd').classList.contains('tvflat') && localStorage.getItem('compass.tvView') === '3d'));
  await TV.p.evaluate(() => api('/v1/hub/state', { device: HUB.id, claim: true, state: { colId: 'c1', trackIds: ['t1'], trackId: 't1', title: 'Song', paused: false, view: hubView() } })); /* what hubPush sends while the tv plays */
  ok('tv view: the controller sees which view is on (state.view) and offers the switch in the devices sheet', await until(PH, () => { const R = hubRemote(); return !!R && R.s.view === '3d'; }) && (await PH.p.evaluate(() => { hubSheet(); return document.querySelector('#sheet').innerText; })).includes('TV shows: 3D model'));
  await PH.p.evaluate(() => { document.querySelector('#sheet').hidden = true; });

  /* Settings: the device list */
  await PH.p.evaluate(() => { st.acct = true; st.pset = true; render(); }); await sleep(600);
  const dl = await PH.p.evaluate(() => { const e = document.querySelector('#hubdevs'); return e ? e.innerText : null; });
  ok('phone: Settings lists the devices with kind and the tv line', !!dl && /Your devices/.test(dl) && /Living room · Fire TV/.test(dl) && /A TV can't control other devices/.test(dl) && /Web browser/.test(dl), dl);
  await PH.p.evaluate(() => { document.querySelectorAll('#toast,.toast').forEach(e => { e.style.display = 'none'; }); const e = document.querySelector('#hubdevs'); e.scrollIntoView({ block: 'center' }); }); await sleep(300);
  await shots(PH, 'tv-phone-settings');

  /* the hook set later re-registers the page */
  const LT = await open('web', { sync: true }); await LT.p.evaluate(() => { window.CMPN_DEVICE = { kind: 'tv', platform: 'firetv' }; });
  ok('hook: setting window.CMPN_DEVICE later registers the page again as a Fire TV', await until(PH, id => HUB.snap.devices.some(d => d.id === id && d.kind === 'tv' && d.name === 'Fire TV'), await LT.p.evaluate(() => HUB.id)));
  for (const o of [TV, PH, WB, LT]) { const e = o.errs.filter(x => !/ERR_|status of 40[34]|gstatic|favicon/.test(x)); ok('no page errors (' + o.kind + ')', e.length === 0, e); await o.ctx.close(); }
  await browser.close(); await mf.dispose(); console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
