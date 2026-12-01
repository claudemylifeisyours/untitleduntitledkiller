// Calls on the web and the phone, end to end: the real worker (backend/token-server/src/index.js in Miniflare, with D1, R2 and the
// ChatRoom and CallBox Durable Objects; DEV_AUTH tokens) and the real /app page in Chromium, Firebase faked so each browser is signed
// in as one person (a wide browser as alice, an iPhone-sized one as bob). Real WebRTC between the two browsers with Chromium's fake
// microphone and camera (--use-fake-device-for-media-stream, --use-fake-ui-for-media-stream). Covers: call buttons in a DM's header,
// ring (the incoming-call card with Accept and Decline, the ringtone), accept, connected audio (inbound bytes going up), mute and
// unmute (the other side is told), camera on, flip camera, minimise and open, hang up, decline, a cancelled call (Missed + Call back),
// a video call answered with video, the call lines in the chat, the long poll when sockets fail, and that the server never saw an SDP.
// Then a desktop app window (Electron, needs COMPASS_CFG) calls and is called by the browser, with its screen share shown on the phone.
// Screenshots (SHOTS): phone and wide, dark and light.
// Run (Linux): xvfb-run -a -s "-screen 0 1600x1000x24" node desktop/test/web-calls.e2e.js
// Env: COMPASS_CFG (an app data folder for the desktop window; without it the desktop part is skipped), SHOTS, TEST_TMP, ELECTRON, PLAYWRIGHT, ONLY=web.
// Build first: cd desktop && node make-page.js; backend/token-server needs node_modules (miniflare).
const PW = require(process.env.PLAYWRIGHT || 'playwright'), { chromium, devices, _electron } = PW; const fs = require('fs'), path = require('path'), os = require('os'), crypto = require('crypto');
const W = path.join(__dirname, '..'), WT = path.join(__dirname, '../..'), EXE = process.env.ELECTRON || path.join(W, 'node_modules/electron/dist/electron');
const TMP = fs.mkdtempSync(path.join(process.env.TEST_TMP || os.tmpdir(), 'compass-webcalls-')) /* TEST_TMP: a folder other runs' clean-ups of /tmp/compass-* don't touch */, SHOTS = process.env.SHOTS || '';
const { Miniflare } = require(path.join(WT, 'backend/token-server/node_modules/miniflare'));
const sleep = ms => new Promise(r => setTimeout(r, ms));
let fails = 0, n = 0; const ok = (name, v, info) => { n++; console.log((v ? 'PASS ' : 'FAIL ') + name + (!v && info !== undefined ? '  ' + JSON.stringify(info).slice(0, 600) : '')); if (!v) fails++; };
const SECRETS = []; const secret = s => (SECRETS.push(s), s);
const pages = [], apps = [];

(async () => {
  /* ---------- the server ---------- */
  const { privateKey } = await crypto.webcrypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
  const TOKEN_KEY = JSON.stringify(await crypto.webcrypto.subtle.exportKey('jwk', privateKey));
  const mf = new Miniflare({ modules: true, modulesRoot: path.resolve(WT), modulesRules: [{ type: 'ESModule', include: ['**/*.js'] }], scriptPath: WT + '/backend/token-server/src/index.js', compatibilityDate: '2024-11-01', host: '127.0.0.1', port: 0,
    d1Databases: ['DB'], r2Buckets: ['FILES'], durableObjects: { CHATS: 'ChatRoom', CALLBOX: 'CallBox', HUBS: 'DeviceHub' }, bindings: { TOKEN_KEY, DEV_AUTH: '1', FIREBASE_PROJECT: 'compass-b7b11', ADMIN_EMAILS: 'admin@example.com' } });
  const base = String(await mf.ready).replace(/\/$/, ''), db = await mf.getD1Database('DB'), R2 = await mf.getR2Bucket('FILES');
  for (const st of fs.readFileSync(WT + '/backend/token-server/schema.sql', 'utf8').replace(/--.*$/gm, '').split(';').map(s => s.trim()).filter(Boolean)) await db.prepare(st).run();
  const call = async (as, p, { method, body } = {}) => { const r = await fetch(base + p, { method: method || (body ? 'POST' : 'GET'), headers: { authorization: 'Bearer dev:' + as, 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }); return { s: r.status, j: await r.json().catch(() => ({})) }; };
  const U = { alice: 'ua:alice@example.com', bob: 'ub:bob@example.com', cara: 'uc:cara@example.com', dave: 'ud:dave@example.com' };
  for (const [h, as, name] of [['alice', U.alice, 'Alice Moreno'], ['bob', U.bob, 'Bob Okafor'], ['cara', U.cara, 'Cara Lin'], ['dave', U.dave, 'Dave Desk']]) { await call(as, '/v1/me/handle', { body: { handle: h } }); await call(as, '/v1/me/profile', { method: 'PUT', body: { name } }); }
  /* alice and bob are friends; cara follows alice; dave (desktop) and bob follow each other. cara and bob don't: cara lands in bob's requests */
  for (const [a, b] of [['ua', 'ub'], ['ub', 'ua'], ['uc', 'ua'], ['ua', 'uc'], ['ud', 'ub'], ['ub', 'ud']]) await db.prepare("INSERT INTO follows (follower, followee, at, state) VALUES (?, ?, ?, 'ok')").bind(a, b, Date.now()).run();

  /* ---------- browsers ---------- */
  const browser = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'] });
  const fb = who => { const [uid, email] = U[who].split(':'); return 'window.firebase = { initializeApp(){}, auth: Object.assign(() => window.__auth, { GoogleAuthProvider: function(){ this.setCustomParameters = () => {}; } }) };\n'
    + 'window.__auth = { currentUser: { uid: ' + JSON.stringify(uid) + ', displayName: ' + JSON.stringify(who) + ', email: ' + JSON.stringify(email) + ', photoURL: "", getIdToken: async () => ' + JSON.stringify('dev:' + uid + ':' + email) + ' }, getRedirectResult: () => Promise.resolve(), onAuthStateChanged(f) { setTimeout(() => f(this.currentUser), 0); }, signOut: () => Promise.resolve() };'; };
  async function open(who, kind, { url = '/app', tone = 'dark' } = {}) {
    const ctx = await browser.newContext(kind === 'phone' ? { ...devices['iPhone 13'], colorScheme: tone, permissions: ['microphone', 'camera', 'clipboard-read', 'clipboard-write'] } : { viewport: { width: 1400, height: 880 }, colorScheme: tone, permissions: ['microphone', 'camera', 'clipboard-read', 'clipboard-write'] });
    const [uid] = U[who].split(':');
    await ctx.addInitScript(uid => { try { localStorage.setItem('compass.walk', '1'); localStorage.setItem('compass.askedName.' + uid, '1'); } catch (e) { } }, uid);
    await ctx.addInitScript(() => { window.__toasts = []; addEventListener('DOMContentLoaded', () => new MutationObserver(ms => { for (const m of ms) for (const x of m.addedNodes) if (x.classList && x.classList.contains('toast')) window.__toasts.push(x.textContent); }).observe(document.body, { childList: true })); });
    await ctx.route('https://www.gstatic.com/**', r => r.fulfill({ contentType: 'application/javascript', body: r.request().url().includes('app-compat') ? fb(who) : '' }));
    const p = await ctx.newPage(), errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('response', r => { if (r.status() >= 500) errs.push(r.status() + ': ' + r.request().method() + ' ' + r.url().slice(-90)); });
    await p.goto(base + url); await p.waitForFunction(() => typeof wmRender === 'function' && !!window.CompassE2E);
    const o = { who, kind, ctx, p, errs }; pages.push(o); return o; }
  const until = async (o, fn, arg, ms = 20000) => { const end = Date.now() + ms; for (;;) { try { if (await o.p.evaluate(fn, arg)) return true; } catch (e) { } if (Date.now() > end) return false; await sleep(250); } };
  const ev = (o, fn, arg) => o.p.evaluate(fn, arg);
  const shots = []; const shot = async (o, name, both = true) => { if (!SHOTS) return; fs.mkdirSync(SHOTS, { recursive: true }); await sleep(400); const f = (t) => path.join(SHOTS, 'web-' + name + '-' + o.kind + '-' + t + '.png');
    await o.p.screenshot({ path: f('dark') }); shots.push(f('dark'));
    if (both) { await ev(o, () => { localStorage.setItem('tone', 'light'); applyTheme(); }); await sleep(450); await o.p.screenshot({ path: f('light') }); shots.push(f('light')); await ev(o, () => { localStorage.setItem('tone', 'dark'); applyTheme(); }); await sleep(200); } };
  const goMessages = async o => { await o.p.click(o.kind === 'phone' ? '.top .wm-hb' : 'nav [data-go="messages"]'); };
  const setup = async (o, pin) => { await goMessages(o); if (!(await until(o, () => !!document.querySelector('#wm-pin2'), null, 20000))) return false; await o.p.fill('#wm-pin', pin); await o.p.fill('#wm-pin2', pin); await o.p.click('[data-wm="setup"]'); return until(o, () => !!document.querySelector('#wm-l .wm-rows'), null, 40000); };
  const openChat = async (o, pred) => { await until(o, pred => WM.chats.concat(WM.reqs).some(new Function('c', 'return ' + pred)), pred, 25000);
    return ev(o, pred => { const c = WM.chats.concat(WM.reqs).find(new Function('c', 'return ' + pred)); if (!c) return false; WM.box = c.state === 'request' ? 'requests' : c.archived ? 'archived' : 'inbox'; wmOpenChat(c.id); return c.id; }, pred); };
  const has = (o, t) => until(o, t => [...document.querySelectorAll('#wm-cb .wm-m:not(.pend) .wm-t')].some(e => e.textContent.includes(t)), t, 25000);
  const say = async (o, t) => { await o.p.fill('#wm-text', t); await o.p.click('[data-wm="send"]'); const r = await until(o, t => [...document.querySelectorAll('#wm-cb .wm-m:not(.pend) .wm-t')].some(e => e.textContent === t), t, 25000); if (!r) console.log('  (' + o.who + ' toasts: ' + JSON.stringify(await ev(o, () => window.__toasts.slice(-4))) + ')'); return r; };
  const bubble = (o, t) => ev(o, t => { const b = [...document.querySelectorAll('#wm-cb .wm-m[data-id]')].find(x => (x.querySelector('.wm-t') || {}).textContent === t); return b ? b.dataset.id : null; }, t);
  const menu = async (o, id, act) => { await o.p.click('#wm-cb .wm-m[data-id="' + id + '"] .wm-bub', { position: { x: 12, y: 10 } }); await until(o, a => !!document.querySelector('#sheet:not([hidden]) [data-wm="' + a + '"]'), act, 5000); await o.p.click('#sheet [data-wm="' + act + '"]' + (act === 'emo' ? '' : '')); };


  const A = await open('alice', 'wide'), B = await open('bob', 'phone');
  ok('setup: alice (wide) and bob (phone) turn messages on', await setup(A, '1357') && await setup(B, '2468'));
  await A.p.click('#wm-l [data-wm="new"]'); await A.p.fill('#wm-to', 'bob'); await until(A, () => !!document.querySelector('#sheet .wm-pr0[data-h="bob"]')); await A.p.click('#sheet .wm-pr0[data-h="bob"]');
  ok('alice: the chat with Bob is open', await until(A, () => /Bob Okafor/.test(document.querySelector('#wm-ch').textContent)));
  ok('alice: says hi', await say(A, 'Call you in a sec'));
  const chatId = await ev(A, () => WM.open);
  const bobChat = await openChat(B, "c.kind === 'dm'"); ok('bob: opens the chat', !!bobChat);
  ok('header: voice and video call buttons, each with an icon and a label, on both', await Promise.all([A, B].map(o => ev(o, () => { const bs = [...document.querySelectorAll('#wm-ch [data-wc="start"]')]; return bs.length === 2 && bs.every(b => b.querySelector('svg path') && /call/i.test(b.getAttribute('aria-label')) && b.getBoundingClientRect().width >= 36); }))).then(r => r.every(Boolean)));
  ok('both browsers hold a live call socket', await until(A, () => !!WC.sock && WC.sock.readyState === 1, null, 20000) && await until(B, () => !!WC.sock && WC.sock.readyState === 1, null, 20000), await ev(A, () => [WC.fails, !!WC.sock, WC.off]));
  await shot(B, 'call-chat-header');
  const stat = o => ev(o, () => { const c = WC.cur; return c ? { status: c.status, pc: c.pc && c.pc.connectionState, muted: c.muted, cam: c.camOn, r: c.rstate } : null; });
  const inbound = o => ev(o, async () => { const c = WC.cur; if (!c || !c.pc) return null; const s = await c.pc.getStats(); let a = null; s.forEach(x => { if (x.type === 'inbound-rtp' && x.kind === 'audio' && x.mid === '0') a = { bytes: x.bytesReceived, packets: x.packetsReceived }; }); return a; });
  const connected = (o, ms = 25000) => until(o, () => WC.cur && WC.cur.pc && WC.cur.pc.connectionState === 'connected', null, ms);

  /* ---------- 1. a voice call: ring, accept, audio both ways ---------- */
  await A.p.click('#wm-ch [data-wc="start"][data-v="0"]');
  ok('alice: the call screen says Calling or Ringing, with Mute, Camera on and End', await until(A, () => !!document.querySelector('#wc') && /Calling|Ringing/.test(document.querySelector('#wc-st').textContent) && !!document.querySelector('#wc [data-wc="mute"]') && !!document.querySelector('#wc [data-wc="cam"]') && !!document.querySelector('#wc [data-wc="end"]')));
  ok('bob (phone): an incoming-call card with Decline and Accept, naming alice', await until(B, () => !!document.querySelector('#wc-in [data-wc="decline"]') && !!document.querySelector('#wc-in [data-wc="accept"]') && /Alice Moreno/.test(document.querySelector('#wc-in').textContent) && /Incoming call/.test(document.querySelector('#wc-in').textContent)));
  ok('bob: it rings (the ringtone is playing)', await ev(B, () => !!WC.tone));
  ok('bob: the card buttons have an icon and a label', await ev(B, () => [...document.querySelectorAll('#wc-in .wc-btn')].every(b => b.querySelector('svg path') && b.textContent.trim().length > 2 && b.getBoundingClientRect().height >= 44)));
  ok('server: a ringing call, metadata only', (await db.prepare("SELECT status, video FROM calls WHERE caller = 'ua' ORDER BY created DESC").first() || {}).status === 'ringing');
  await shot(B, 'call-incoming'); await shot(A, 'call-calling');
  await B.p.click('#wc-in [data-wc="accept"]');
  ok('connected: both peer connections connect', await connected(A) && await connected(B), [await stat(A), await stat(B)]);
  ok('connected: the card and the ringtone are gone, both screens show a timer', await until(B, () => !document.querySelector('#wc-in') && !WC.tone && /^\d+:\d\d$/.test(document.querySelector('#wc-st').textContent)) && await until(A, () => /^\d+:\d\d$/.test(document.querySelector('#wc-st').textContent)));
  { const a0 = await inbound(A), b0 = await inbound(B); await sleep(2500); const a1 = await inbound(A), b1 = await inbound(B);
    ok('audio: alice receives bob\'s voice (inbound audio bytes going up)', a0 && a1 && a1.bytes > a0.bytes && a1.packets > a0.packets, [a0, a1]);
    ok('audio: bob receives alice\'s voice', b0 && b1 && b1.bytes > b0.bytes, [b0, b1]); }
  ok('audio: the remote sound is attached to an audio element that plays', await ev(B, () => { const a = WC.cur.aud; return !!a && !!a.srcObject && a.srcObject.getAudioTracks().length >= 1 && !a.paused; }));
  ok('server: the call is active', (await db.prepare("SELECT status FROM calls WHERE caller = 'ua' ORDER BY created DESC").first()).status === 'active');
  await shot(B, 'call-voice'); await shot(A, 'call-voice-wide');
  await B.p.click('#wc [data-wc="mute"]');
  ok('mute: bob\'s microphone is off and the button says Unmute', await ev(B, () => WC.cur.muted && WC.cur.micTrack.enabled === false && document.querySelector('#wc [data-wc="mute"]').getAttribute('aria-pressed') === 'true' && /Unmute/.test(document.querySelector('#wc [data-wc="mute"]').textContent)));
  ok('mute: alice is told', await until(A, () => WC.cur.rstate.mute === true && /Muted/.test(document.querySelector('#wc-rs').textContent)));
  await B.p.click('#wc [data-wc="mute"]');
  ok('unmute: back on, both sides', await ev(B, () => !WC.cur.muted && WC.cur.micTrack.enabled) && await until(A, () => WC.cur.rstate.mute === false));
  /* camera */
  await B.p.click('#wc [data-wc="cam"]');
  ok('camera: bob\'s camera is on, his self view shows, alice is told', await until(B, () => WC.cur.camOn && document.querySelector('#wc .wc-lv').videoWidth > 0 && document.querySelector('#wc.vid')) && await until(A, () => WC.cur.rstate.cam === true));
  ok('camera: alice sees bob\'s video large', await until(A, () => { const v = document.querySelector('#wc .wc-rv'); return v && v.videoWidth > 0 && getComputedStyle(v).display !== 'none'; }));
  ok('camera: a Flip camera button with an icon and a label', await ev(B, () => { const b = document.querySelector('#wc [data-wc="flip"]'); return !!b && !!b.querySelector('svg path') && /Flip/.test(b.textContent); }));
  await shot(B, 'call-video'); await shot(A, 'call-video-wide');
  await B.p.click('#wc [data-wc="min"]');
  ok('minimise: the call becomes a bar at the top with Mute, Camera, End and Open, and the page is usable', await until(B, () => { const w = document.querySelector('#wc.min'); return !!w && w.getBoundingClientRect().height < 90 && !!w.querySelector('[data-wc="max"]') && !!w.querySelector('[data-wc="end"]') && /^\d+:\d\d$/.test(document.querySelector('#wc-mt').textContent); }));
  await shot(B, 'call-minimised');
  await B.p.click('#wc [data-wc="max"]'); ok('open: back to the call screen', await until(B, () => !!document.querySelector('#wc:not(.min)')));
  await B.p.click('#wc [data-wc="cam"]'); await until(A, () => WC.cur.rstate.cam === false);
  ok('the call is still connected after the camera changes', (await stat(A)).pc === 'connected' && (await stat(B)).pc === 'connected');
  await db.prepare("UPDATE calls SET answered = ? WHERE status = 'active'").bind(Date.now() - 192000).run();
  await A.p.click('#wc [data-wc="end"]');
  ok('hang up: both screens close and the page is back', await until(A, () => !WC.cur && !document.querySelector('#wc')) && await until(B, () => !WC.cur && !document.querySelector('#wc, #wc-in')));
  ok('server: ended, with a duration', await (async () => { const r = await db.prepare("SELECT * FROM calls WHERE caller = 'ua' ORDER BY created DESC").first(); return r.status === 'ended' && r.duration >= 192000 && r.duration < 200000; })());
  ok('history: "Call · 3:1x" line in alice\'s chat and in bob\'s', await until(A, () => [...document.querySelectorAll('#wm-cb .wc-line b')].some(e => /^Call · 3:1\d/.test(e.textContent))) && await until(B, () => [...document.querySelectorAll('#wm-cb .wc-line b')].some(e => /^Call · 3:1\d/.test(e.textContent))));

  /* ---------- 2. decline ---------- */
  await A.p.click('#wm-ch [data-wc="start"][data-v="0"]');
  ok('decline: bob is rung again', await until(B, () => !!document.querySelector('#wc-in [data-wc="decline"]')));
  await B.p.click('#wc-in [data-wc="decline"]');
  ok('decline: alice\'s call ends and both chats say so', await until(A, () => !WC.cur && !document.querySelector('#wc')) && await until(A, () => [...document.querySelectorAll('#wm-cb .wc-line b')].some(e => e.textContent === 'Call declined')) && await until(B, () => [...document.querySelectorAll('#wm-cb .wc-line b')].some(e => e.textContent === 'Declined call')));

  /* ---------- 3. cancelled before an answer: missed, with Call back ---------- */
  await A.p.click('#wm-ch [data-wc="start"][data-v="1"]');
  ok('missed: bob is rung for a video call with Voice and Video buttons', await until(B, () => /Incoming video call/.test((document.querySelector('#wc-in') || {}).textContent || '') && document.querySelectorAll('#wc-in [data-wc="accept"]').length === 2));
  await shot(B, 'call-incoming-video');
  await sleep(1200); await A.p.click('#wc [data-wc="end"]');
  ok('missed: bob\'s card goes and his chat shows "Missed video call" with Call back', await until(B, () => !document.querySelector('#wc-in') && [...document.querySelectorAll('#wm-cb .wc-line.miss')].some(e => /Missed video call/.test(e.textContent) && !!e.querySelector('[data-wc="start"]'))));
  ok('missed: alice sees "Cancelled video call"', await until(A, () => [...document.querySelectorAll('#wm-cb .wc-line b')].some(e => /Cancelled video call/.test(e.textContent))));
  await shot(B, 'call-history');

  /* ---------- 4. Call back, answered with video ---------- */
  await B.p.click('#wm-cb .wc-line.miss [data-wc="start"]');
  ok('call back: alice is rung by bob (video)', await until(A, () => document.querySelectorAll('#wc-in [data-wc="accept"]').length === 2));
  await A.p.click('#wc-in [data-wc="accept"][data-v="1"]');
  ok('video call: connects with both cameras on', await connected(A) && await connected(B) && await until(A, () => WC.cur.camOn && document.querySelector('#wc .wc-rv').videoWidth > 0) && await until(B, () => WC.cur.camOn && document.querySelector('#wc .wc-rv').videoWidth > 0));
  await shot(A, 'call-video-both-wide');
  await B.p.click('#wc [data-wc="end"]');
  ok('video call: hung up from the phone', await until(A, () => !WC.cur) && await until(B, () => !WC.cur));
  ok('history: a "Video call · 0:0x" line', await until(A, () => [...document.querySelectorAll('#wm-cb .wc-line b')].some(e => /^Video call · 0:\d\d/.test(e.textContent))));

  /* ---------- 5. no socket: the long poll takes over ---------- */
  await ev(B, () => { WC.fails = 3; const s = WC.sock; WC.sock = null; s.close(); });
  ok('long poll: when sockets keep failing, the phone polls instead', await until(B, () => WC.polling && !WC.sock));
  await sleep(800); await A.p.click('#wm-ch [data-wc="start"][data-v="0"]');
  ok('long poll: the call still rings', await until(B, () => !!document.querySelector('#wc-in')));
  await B.p.click('#wc-in [data-wc="accept"]');
  ok('long poll: and connects', await connected(A) && await connected(B));
  await B.p.click('#wc [data-wc="end"]'); ok('long poll: alice hears that bob hung up', await until(A, () => !WC.cur));
  await ev(B, () => { WC.polling = false; WC.gen++; WC.fails = 0; });

  /* ---------- 6. light mode shots of the call screen ---------- */
  /* (shot() takes dark and light of each) */

  /* ---------- the server never saw the signaling ---------- */
  { const rows = (await db.prepare('SELECT * FROM calls').all()).results;
    ok('server: call rows are metadata only, and no SDP or ICE anywhere in the database', rows.length >= 5 && !/v=0|a=fingerprint|ice-pwd|candidate/.test(JSON.stringify(rows) + JSON.stringify((await db.prepare('SELECT * FROM msg_rate').all()).results)), rows.length);
    ok('server: statuses ended, declined, missed', ['ended', 'declined', 'missed'].every(s => rows.some(r => r.status === s)), rows.map(r => r.status)); }

  /* ---------- 7. a desktop app window and a browser call each other ---------- */
  // the desktop window needs a shell that has calls (preload.js tpDesktop.calls, main.js permissions); an installer older than that has no call buttons
  const SHELL_CALLS = /\bcalls:\s*\{[^}]*tp-call-sources/.test(fs.readFileSync(path.join(W, 'preload.js'), 'utf8'));
  if (process.env.COMPASS_CFG && SHELL_CALLS && !/web/.test(process.env.ONLY || '')) {
    const CFG = path.join(TMP, 'cfg-e'); fs.cpSync(process.env.COMPASS_CFG, CFG, { recursive: true, preserveTimestamps: true }); for (const d of fs.readdirSync(CFG)) fs.rmSync(CFG + '/' + d + '/live', { recursive: true, force: true });
    await call('ue:erin@example.com', '/v1/me/handle', { body: { handle: 'erin' } }); await call('ue:erin@example.com', '/v1/me/profile', { method: 'PUT', body: { name: 'Erin Desktop' } });
    for (const [a, b] of [['ue', 'ub'], ['ub', 'ue']]) await db.prepare("INSERT INTO follows (follower, followee, at, state) VALUES (?, ?, ?, 'ok')").bind(a, b, Date.now()).run();
    const app = await _electron.launch({ executablePath: EXE, args: ['--no-sandbox', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required', W], cwd: W, env: { ...process.env, XDG_CONFIG_HOME: CFG } }); apps.push(app);
    const w = await app.firstWindow(), E = { p: w, who: 'erin', kind: 'desktop', errs: [] }; w.on('pageerror', e => E.errs.push(e.message));
    await w.setViewportSize({ width: 1500, height: 900 }); await sleep(6000);
    await w.evaluate(async ([base]) => { UI.socApi = base;
      UI.tokTest = { json: async (m, p, b) => { const r = await fetch(base + p, { method: m, headers: { authorization: 'Bearer dev:ue:erin@example.com', 'content-type': 'application/json' }, body: b == null ? undefined : typeof b === 'string' ? b : JSON.stringify(b) }); const j = await r.json().catch(() => ({})); return r.ok ? { ok: true, data: j } : { ok: false, error: j.error || 'HTTP ' + r.status }; } };
      UI.acct = { available: true, signedIn: true, uid: 'ue', name: 'erin', email: 'erin@example.com' }; UI.acctProfile = null; await profSync(); acctChip(); }, [base]);
    await w.evaluate(() => act('nav', { dataset: { view: 'social' } })); await until(E, () => !!document.querySelector('#msg-pin2'), null, 30000);
    await w.fill('#msg-pin', '1122'); await w.fill('#msg-pin2', '1122'); await w.click('[data-act="msg-setup"]');
    ok('desktop: erin turns messages on in the app', await until(E, () => !!document.querySelector('#soc-ml .sm-search'), null, 40000));
    await w.click('#soc-mh [data-act="msg-new"]'); await w.fill('#msg-to', 'bob'); await w.press('#msg-to', 'Enter');
    ok('desktop: a DM with @bob opens, with call buttons', await until(E, () => !!document.querySelector('#soc-mtext') && !!document.querySelector('#soc-mch [data-act="call-start"][data-v="0"]')));
    await w.click('#soc-mtext'); await w.keyboard.type('Hi Bob, calling from the desktop app'); await w.keyboard.press('Enter');
    ok('bob (phone): has the chat with erin', await until(B, () => WM.chats.some(c => c.kind === 'dm' && (c.members || []).some(m => m.handle === 'erin')), null, 30000));
    await ev(B, () => { const c = WM.chats.find(c => c.kind === 'dm' && (c.members || []).some(m => m.handle === 'erin')); WM.box = 'inbox'; wmOpenChat(c.id); });
    ok('desktop: erin\'s app holds a live call socket', await until(E, () => !!CALL.sock && CALL.sock.readyState === 1, null, 20000));
    /* desktop → web */
    await w.click('#soc-mch [data-act="call-start"][data-v="0"]');
    ok('desktop → web: bob\'s phone rings with the incoming-call card naming erin', await until(B, () => !!document.querySelector('#wc-in [data-wc="accept"]') && /Erin Desktop/.test(document.querySelector('#wc-in').textContent)));
    await B.p.click('#wc-in [data-wc="accept"]');
    ok('desktop → web: connected on both sides', await connected(B) && await until(E, () => CALL.cur && CALL.cur.pc && CALL.cur.pc.connectionState === 'connected', null, 25000), [await stat(B)]);
    { const inb = async () => B.p.evaluate(async () => { const s = await WC.cur.pc.getStats(); let a = null; s.forEach(x => { if (x.type === 'inbound-rtp' && x.kind === 'audio' && x.mid === '0') a = x.bytesReceived; }); return a; }), dIn = () => w.evaluate(async () => { const s = await CALL.cur.pc.getStats(); let a = null; s.forEach(x => { if (x.type === 'inbound-rtp' && x.kind === 'audio' && x.mid === '0') a = x.bytesReceived; }); return a; });
      const b0 = await inb(), d0 = await dIn(); await sleep(2500); const b1 = await inb(), d1 = await dIn();
      ok('desktop → web: the phone hears the desktop, the desktop hears the phone', b1 > b0 && d1 > d0, [b0, b1, d0, d1]); }
    await B.p.click('#wc [data-wc="mute"]');
    ok('web → desktop: the desktop\'s call bar knows the phone muted', await until(E, () => CALL.cur && CALL.cur.rstate.mute === true));
    await B.p.click('#wc [data-wc="cam"]');
    ok('web → desktop: the phone\'s camera shows in the desktop\'s call window', await until(E, () => { const v = document.querySelector('#callwin.r-cam .cw-rcam'); return v && v.videoWidth > 0; }) || (await w.click('#callbar [data-act="call-win"][data-k="toggle"]'), await until(E, () => { const v = document.querySelector('#callwin.r-cam .cw-rcam'); return v && v.videoWidth > 0; })));
    /* the desktop shares its screen: the phone shows it large */
    await w.evaluate(async () => { const s = await tpDesktop.calls.sources(); await callShare(s[0].id, false); });
    ok('desktop → web: the phone shows the shared screen large', await until(B, () => { const c = WC.cur, v = document.querySelector('#wc .wc-rv'); return c.rstate.screen === true && v && v.videoWidth >= 640 && !!v.srcObject && v.srcObject === c.remote.scr; }, null, 20000));
    await shot(B, 'call-desktop-screen-share'); if (SHOTS) { await w.screenshot({ path: path.join(SHOTS, 'web-call-desktop-side-dark.png') }); shots.push(path.join(SHOTS, 'web-call-desktop-side-dark.png')); }
    await B.p.click('#wc [data-wc="end"]');
    ok('desktop: hears that the phone hung up', await until(E, () => !CALL.cur, null, 15000));
    /* web → desktop */
    await B.p.click('#wm-ch [data-wc="start"][data-v="0"]');
    ok('web → desktop: the desktop app rings with Accept and Decline', await until(E, () => !!document.querySelector('#callnt .ntc-call.ring [data-act="call-accept"]') && /Bob/.test(document.querySelector('#callnt .ntc-call').textContent)));
    await w.click('#callnt [data-act="call-accept"]');
    ok('web → desktop: connected on both sides', await connected(B) && await until(E, () => CALL.cur && CALL.cur.pc && CALL.cur.pc.connectionState === 'connected', null, 25000));
    await w.click('#callbar [data-act="call-hang"]');
    ok('web → desktop: the desktop hangs up and the phone\'s screen closes', await until(B, () => !WC.cur && !document.querySelector('#wc')) && await until(E, () => !CALL.cur));
    ok('no page errors (desktop)', !E.errs.filter(x => !/\/sounds\/|ERR_FILE_NOT_FOUND|workers\.dev|\/v1\/artist\//.test(x)).length, E.errs);
  } else console.log(SHELL_CALLS ? 'SKIP the desktop window (set COMPASS_CFG)' : 'SKIP the desktop window (this shell has no calls yet: they need the next installer)');

  for (const o of pages) ok('no page errors (' + o.who + ', ' + o.kind + ')', !o.errs.filter(x => !/\/v1\/artist\//.test(x)).length, o.errs);
  if (SHOTS) console.log('screenshots (' + shots.length + '):\n  ' + shots.join('\n  '));
  for (const a of apps) await a.close().catch(() => { }); await browser.close(); fs.rmSync(TMP, { recursive: true, force: true }); await mf.dispose();
  console.log(fails ? '\n' + fails + ' of ' + n + ' failed' : '\nall ' + n + ' passed'); process.exit(fails ? 1 : 0);
})().catch(async e => { console.error(e); for (const a of apps) await a.close().catch(() => { }); try { fs.rmSync(TMP, { recursive: true, force: true }); } catch (x) { } process.exit(2); });
