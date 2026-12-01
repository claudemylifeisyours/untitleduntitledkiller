// Calls end to end in the real Electron app (bh-calls): two app windows signed in as alice and bob against one local Miniflare
// worker (the real backend/token-server/src/index.js with D1 and the CallBox Durable Object; DEV_AUTH tokens). Real WebRTC
// between the two windows with Chromium's fake microphone and camera (--use-fake-device-for-media-stream; the app's own
// permission handler answers, not a fake prompt) and the real screen through the shell's display-media handler (Xvfb's screen).
// Ring, accept, connected audio (inbound audio stats going up), mute, the in-call bar on every page, camera, the call window,
// screen share start and stop, full screen, hang up, decline, missed, call history lines in the chat, call settings, and that
// the server never saw an SDP. Screenshots at 1500x900, dark and light: the incoming card, the in-call bar, the video window
// and the screen picker.
// Run (Linux): xvfb-run -a -s "-screen 0 1600x1000x24" node desktop/test/calls.e2e.js
// Env: COMPASS_CFG (an app data folder, used as XDG_CONFIG_HOME; copied for each window, never changed), SHOTS (folder for
// screenshots, optional), ELECTRON, PLAYWRIGHT. Build first: cd desktop && node make-page.js; cd backend/token-server && npm install.
const { _electron } = require(process.env.PLAYWRIGHT || 'playwright'); const fs = require('fs'), path = require('path'), os = require('os');
const W = path.join(__dirname, '..'), WT = path.join(__dirname, '../..'), EXE = process.env.ELECTRON || path.join(W, 'node_modules/electron/dist/electron');
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'compass-calls-')), SHOTS = process.env.SHOTS || '';
// Calls need the shell's media permissions and tpDesktop.calls (preload.js, main.js): a checkout whose shell predates them cannot run this suite (it ships with the next installer).
if (!/\bcalls:\s*\{[^}]*tp-call-sources/.test(fs.readFileSync(path.join(W, 'preload.js'), 'utf8'))) { console.log('SKIP calls: this shell has no calls yet (they need the next installer)'); process.exit(0); }
if (!process.env.COMPASS_CFG) { console.error('Set COMPASS_CFG to an app data folder (it holds "Tamed Player")'); process.exit(2); }
const { Miniflare } = require(path.join(WT, 'backend/token-server/node_modules/miniflare'));
const sleep = ms => new Promise(r => setTimeout(r, ms));
let fails = 0, passes = 0; const ok = (name, v, info) => { console.log((v ? 'PASS ' : 'FAIL ') + name + (!v && info !== undefined ? '  ' + JSON.stringify(info).slice(0, 600) : '')); if (v) passes++; else fails++; };

(async () => {
  /* ---------- the server ---------- */
  const { privateKey } = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
  const TOKEN_KEY = JSON.stringify(await crypto.subtle.exportKey('jwk', privateKey));
  const mf = new Miniflare({ modules: true, modulesRoot: path.resolve(WT), modulesRules: [{ type: 'ESModule', include: ['**/*.js'] }], scriptPath: WT + '/backend/token-server/src/index.js', compatibilityDate: '2025-06-01', host: '127.0.0.1', port: 0,
    d1Databases: ['DB'], r2Buckets: ['FILES'], durableObjects: { CHATS: 'ChatRoom', CALLBOX: 'CallBox' }, bindings: { TOKEN_KEY, DEV_AUTH: '1', FIREBASE_PROJECT: 'compass-b7b11', ADMIN_EMAILS: 'admin@example.com' } });
  const base = String(await mf.ready).replace(/\/$/, ''), db = await mf.getD1Database('DB');
  for (const st of fs.readFileSync(WT + '/backend/token-server/schema.sql', 'utf8').replace(/--.*$/gm, '').split(';').map(s => s.trim()).filter(Boolean)) await db.prepare(st).run();
  const call = async (as, p, { method, body } = {}) => { const r = await fetch(base + p, { method: method || (body ? 'POST' : 'GET'), headers: { authorization: 'Bearer dev:' + as, 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }); const j = await r.json().catch(() => ({})); return { s: r.status, j }; };
  const U = { alice: 'ua:alice@example.com', bob: 'ub:bob@example.com', cara: 'uc:cara@example.com' };
  for (const [h, as, name] of [['alice', U.alice, 'Alice Moreno'], ['bob', U.bob, 'Bob Okafor'], ['cara', U.cara, 'Cara Lin']]) { await call(as, '/v1/me/handle', { body: { handle: h } }); await call(as, '/v1/me/profile', { method: 'PUT', body: { name } }); }
  for (const [a, b] of [['ua', 'ub'], ['ub', 'ua'], ['uc', 'ua'], ['ua', 'uc']]) await db.prepare("INSERT INTO follows (follower, followee, at, state) VALUES (?, ?, ?, 'ok')").bind(a, b, Date.now()).run(); // friends: their DM is in the inbox

  /* ---------- app windows ---------- */
  const apps = [];
  /* an install whose shell can't do calls: the same app with the previous preload (no tpDesktop.calls), as an old installer has it */
  let oldDir = null; const oldShell = () => { if (oldDir) return oldDir; oldDir = path.join(TMP, 'old-shell'); fs.cpSync(W, oldDir, { recursive: true, filter: s => !/[\\/](node_modules|dist|test)$/.test(s) }); fs.symlinkSync(path.join(W, 'node_modules'), path.join(oldDir, 'node_modules'));
    const pre = fs.readFileSync(path.join(oldDir, 'preload.js'), 'utf8'), old = pre.replace(/^ *calls: \{ platform: process\.platform.*$/m, ''); if (old === pre) throw new Error('preload.js has no calls line to remove'); fs.writeFileSync(path.join(oldDir, 'preload.js'), old); return oldDir; };
  async function open(who, cfgName, old) {
    const CFG = path.join(TMP, cfgName); fs.rmSync(CFG, { recursive: true, force: true }); fs.cpSync(process.env.COMPASS_CFG, CFG, { recursive: true, preserveTimestamps: true, filter: s => !/[\\/](Cache|GPUCache|Code Cache)([\\/]|$)/.test(s) }); for (const d of fs.readdirSync(CFG)) fs.rmSync(CFG + '/' + d + '/live', { recursive: true, force: true });
    const app = await _electron.launch({ executablePath: EXE, args: ['--no-sandbox', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required', old ? oldShell() : W], cwd: old ? oldShell() : W, env: { ...process.env, XDG_CONFIG_HOME: CFG } });
    const w = await app.firstWindow(); const errs = []; w.on('pageerror', e => errs.push(e.message)); w.on('console', m => { if (m.type() === 'error' && !/ERR_UPLOAD_FILE_CHANGED|ERR_FAILED|ERR_NAME_NOT_RESOLVED|ERR_INTERNET_DISCONNECTED|ERR_CONNECTION|status of 40[349]/.test(m.text())) errs.push('console: ' + m.text()); });
    await w.setViewportSize({ width: 1500, height: 900 }); await sleep(6000);
    const [uid, email] = U[who].split(':');
    await w.evaluate(async ([base, uid, email, name]) => {
      UI.socApi = base;
      UI.tokTest = { json: async (m, p, b) => { const r = await fetch(base + p, { method: m, headers: { authorization: 'Bearer dev:' + uid + ':' + email, 'content-type': 'application/json' }, body: b == null ? undefined : typeof b === 'string' ? b : JSON.stringify(b) }); const j = await r.json().catch(() => ({})); return r.ok ? { ok: true, data: j } : { ok: false, error: j.error || 'HTTP ' + r.status }; } };
      UI.acct = { available: true, signedIn: true, uid, name, email }; UI.acctProfile = null; await profSync(); acctChip();
    }, [base, uid, email, who]);
    const o = { app, w, errs, who }; apps.push(o); return o;
  }
  const go = (o, v) => o.w.evaluate(v => act('nav', { dataset: { view: v } }), v);
  const until = async (o, fn, arg, ms = 20000) => { try { await o.w.waitForFunction(fn, arg, { timeout: ms, polling: 200 }); return true; } catch (e) { return false; } };
  const shot = (o, name) => SHOTS ? (fs.mkdirSync(SHOTS, { recursive: true }), o.w.screenshot({ path: path.join(SHOTS, name + '.png') })) : null;
  const both = async (name, f) => { for (const tone of ['dark', 'light']) { for (const o of apps) await o.w.evaluate(t => act('pref-theme', { dataset: { k: t } }), tone); await sleep(450); await f(tone); } for (const o of apps) await o.w.evaluate(() => act('pref-theme', { dataset: { k: 'dark' } })); };
  const both2 = async (o, name, f) => { for (const tone of ['dark', 'light']) { await o.w.evaluate(t => act('pref-theme', { dataset: { k: t } }), tone); await sleep(450); await f(tone); } await o.w.evaluate(() => act('pref-theme', { dataset: { k: 'dark' } })); };
  const st = o => o.w.evaluate(() => { const c = CALL.cur; return c ? { status: c.status, pc: c.pc && c.pc.connectionState, muted: c.muted, cam: c.camOn, screen: c.screenOn, r: c.rstate } : null; });
  /* the other side's audio: inbound-rtp bytes for the microphone's transceiver */
  const inbound = o => o.w.evaluate(async () => { const c = CALL.cur; if (!c || !c.pc) return null; const s = await c.pc.getStats(); let a = null; s.forEach(x => { if (x.type === 'inbound-rtp' && x.kind === 'audio' && x.mid === '0') a = { bytes: x.bytesReceived, packets: x.packetsReceived }; }); return a; });
  const vidSize = (o, sel) => o.w.evaluate(sel => { const v = document.querySelector(sel); return v ? { w: v.videoWidth, h: v.videoHeight, shown: getComputedStyle(v).display !== 'none' } : null; }, sel);
  const setup = async (o, pin) => { await go(o, 'social'); await until(o, () => !!document.querySelector('#msg-pin2'), null, 30000); await o.w.fill('#msg-pin', pin); await o.w.fill('#msg-pin2', pin); await o.w.click('[data-act="msg-setup"]'); return until(o, () => !!document.querySelector('#soc-ml .sm-search'), null, 40000); };

  const A = await open('alice', 'cfg-a'), B = await open('bob', 'cfg-b');
  ok('alice: messages set up', await setup(A, '1234')); ok('bob: messages set up', await setup(B, '5678'));
  await A.w.click('#soc-mh [data-act="msg-new"]'); await A.w.fill('#msg-to', 'bob'); await A.w.press('#msg-to', 'Enter');
  ok('alice: a chat with @bob', await until(A, () => !!document.querySelector('#soc-mtext')));
  await A.w.click('#soc-mtext'); await A.w.keyboard.type('Call you in a sec'); await A.w.keyboard.press('Enter');
  ok('bob: the chat is in his inbox (friends)', await until(B, () => { const M = msgM(); return M && M.chats.some(c => c.kind === 'dm'); }, null, 30000));
  await B.w.evaluate(() => { const M = msgM(), c = M.chats.find(x => x.kind === 'dm'); msgOpenChat(c.id); });
  const chatId = await A.w.evaluate(() => msgM().open);
  ok('header: voice and video call buttons in the DM', await A.w.evaluate(() => !!document.querySelector('#soc-mch [data-act="call-start"][data-v="0"]') && !!document.querySelector('#soc-mch [data-act="call-start"][data-v="1"]')));
  ok('both apps hold a live call socket', await until(A, () => !!CALL.sock && CALL.sock.readyState === 1) && await until(B, () => !!CALL.sock && CALL.sock.readyState === 1), [await A.w.evaluate(() => [CALL.fails, !!CALL.sock])]);
  ok('settings: a Call ringtone switch under Notifications', await (async () => { await go(B, 'settings'); const has = await until(B, () => !!document.querySelector('#ntcard [data-act="call-ringtog"]')); await go(B, 'social'); return has; })());

  /* ---------- 1. a voice call: ring, accept, audio both ways ---------- */
  await A.w.click('#soc-mch [data-act="call-start"][data-v="0"]');
  ok('alice: the in-call bar says Calling or Ringing', await until(A, () => /Calling|Ringing/.test((document.querySelector('#callbar .cb-st') || {}).textContent || '')));
  ok('bob: an incoming-call card with Accept and Decline, bottom right', await until(B, () => !!document.querySelector('#callnt .ntc-call.ring [data-act="call-accept"]') && !!document.querySelector('#callnt .ntc-call.ring [data-act="call-decline"]')));
  ok('bob: it rings (the ringtone is playing) and the card names alice', await B.w.evaluate(() => !!CALL.tone && /Alice/.test(document.querySelector('#callnt .ntc-call').textContent)));
  ok('bob: the card sits where the notification cards do (bottom right)', await B.w.evaluate(() => { const r = document.querySelector('#callnt .ntc-call').getBoundingClientRect(); return r.right > innerWidth - 60 && r.bottom > innerHeight / 2; }));
  ok('alice: the server stored a ringing call (metadata only)', (await db.prepare("SELECT status, video FROM calls WHERE caller = 'ua' ORDER BY created DESC").first() || {}).status === 'ringing');
  await both('incoming', async tone => { await shot(B, 'incoming-card-' + tone); });
  await B.w.click('#callnt [data-act="call-accept"]');
  ok('connected: both peer connections connect', await until(A, () => CALL.cur && CALL.cur.pc && CALL.cur.pc.connectionState === 'connected', null, 25000) && await until(B, () => CALL.cur && CALL.cur.pc && CALL.cur.pc.connectionState === 'connected', null, 25000), [await st(A), await st(B)]);
  ok('connected: the card is gone, the ringtone stopped, both bars show a timer', await until(B, () => !document.querySelector('#callnt .ntc-call.ring') && !CALL.tone && /^\d+:\d\d$/.test((document.querySelector('#callbar .cb-st') || {}).textContent || '')) && await until(A, () => /^\d+:\d\d$/.test((document.querySelector('#callbar .cb-st') || {}).textContent || '')));
  { const a0 = await inbound(A), b0 = await inbound(B); await sleep(2500); const a1 = await inbound(A), b1 = await inbound(B);
    ok('audio: alice receives bob\'s voice (inbound audio bytes going up)', a0 && a1 && a1.bytes > a0.bytes && a1.packets > a0.packets, [a0, a1]);
    ok('audio: bob receives alice\'s voice', b0 && b1 && b1.bytes > b0.bytes, [b0, b1]); }
  ok('server: the call is active', (await db.prepare("SELECT status FROM calls WHERE caller = 'ua' ORDER BY created DESC").first()).status === 'active');

  /* mute */
  await A.w.click('#callbar [data-act="call-mute"]');
  ok('mute: alice\'s microphone is off, the button says Unmute', await A.w.evaluate(() => CALL.cur.muted && CALL.cur.micTrack.enabled === false && document.querySelector('#callbar [data-act="call-mute"]').getAttribute('aria-pressed') === 'true' && /Unmute/.test(document.querySelector('#callbar [data-act="call-mute"]').title)));
  ok('mute: bob is told (encrypted state)', await until(B, () => CALL.cur && CALL.cur.rstate.mute === true));
  await A.w.click('#callbar [data-act="call-mute"]');
  ok('unmute: back on, both sides', await A.w.evaluate(() => !CALL.cur.muted && CALL.cur.micTrack.enabled) && await until(B, () => CALL.cur.rstate.mute === false));

  /* the bar on every page */
  const pages = [];
  for (const v of ['library', 'cdplayer', 'store', 'settings', 'social']) { await go(A, v); await sleep(500); pages.push([v, await A.w.evaluate(() => { const b = document.querySelector('#callbar'); if (!b) return null; const r = b.getBoundingClientRect(), at = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return { vis: r.width > 200 && r.top >= 0 && r.top < 40, top: !!(at && at.closest('#callbar')), clear: document.querySelector('#main').getBoundingClientRect().top >= r.bottom, view: S.view }; })]); }
  ok('in-call bar: stays visible (and on top) on every page', pages.every(([v, p]) => p && p.vis && p.top), pages);
  ok('in-call bar: the page moves down under it, so it never covers a page\'s header', pages.every(([v, p]) => p && p.clear), pages);
  ok('in-call bar: the call goes on while moving between pages', (await st(A)).pc === 'connected');
  await go(A, 'library'); await sleep(400);
  await both('bar', async tone => { await shot(A, 'in-call-bar-' + tone); });
  await go(A, 'social');

  /* ---------- 2. video: camera on, the call window, the self view ---------- */
  await A.w.click('#callbar [data-act="call-cam"]');
  ok('camera: alice\'s camera is on and her call window opens with her self view', await until(A, () => CALL.cur.camOn && !!document.querySelector('#callwin.l-cam') && document.querySelector('#callwin .cw-lcam').videoWidth > 0));
  ok('camera: bob is told', await until(B, () => CALL.cur.rstate.cam === true));
  await B.w.click('#callbar [data-act="call-win"][data-k="toggle"]');
  ok('call window: bob expands the bar into the call window and sees alice\'s camera', await until(B, () => { const w = document.querySelector('#callwin.r-cam'), v = w && w.querySelector('.cw-rcam'); return v && v.videoWidth > 0 && getComputedStyle(v).display !== 'none'; }), await vidSize(B, '#callwin .cw-rcam'));
  await B.w.click('#callbar [data-act="call-cam"]');
  ok('camera: bob turns his on too; both see each other and themselves', await until(A, () => { const v = document.querySelector('#callwin.r-cam .cw-rcam'); return v && v.videoWidth > 0; }) && await until(B, () => !!document.querySelector('#callwin.l-cam.r-cam')));
  ok('camera: switch camera is there (one fake camera here)', await B.w.evaluate(() => !!document.querySelector('#callwin [data-act="call-camswap"]:not([disabled])')));
  await both('video', async tone => { await shot(B, 'video-window-' + tone); });
  await B.w.click('#callwin [data-act="call-full"]');
  ok('full screen: the call window fills the app\'s window and the shell makes the window full screen', await until(B, () => { const r = document.querySelector('#callwin.full').getBoundingClientRect(); return r.left === 0 && r.top === 0 && Math.abs(r.width - innerWidth) < 2 && Math.abs(r.height - innerHeight) < 2; }) && await B.app.evaluate(({ BrowserWindow }) => new Promise(r => setTimeout(() => r(BrowserWindow.getAllWindows().some(w => w.isFullScreen())), 800))), await B.w.evaluate(() => { const w = document.querySelector('#callwin'); return [w && w.className, w && JSON.stringify(w.getBoundingClientRect()), innerWidth, innerHeight]; }));
  await B.w.keyboard.press('Escape');
  ok('full screen: Esc comes back', await until(B, () => !document.querySelector('#callwin.full')) && await B.app.evaluate(({ BrowserWindow }) => new Promise(r => setTimeout(() => r(!BrowserWindow.getAllWindows().some(w => w.isFullScreen())), 600))));
  /* call settings */
  await B.w.click('#callwin [data-act="call-dev"]');
  ok('call settings: microphone, camera and speakers to pick, and the ringtone', await until(B, () => { const d = document.querySelector('#calldev'); return d && d.querySelectorAll('#call-mic option').length >= 2 && d.querySelectorAll('#call-camsel option').length >= 2 && d.querySelectorAll('#call-out option').length >= 2 && !!d.querySelector('[data-act="call-ringtog"]'); }));
  await B.w.evaluate(() => { const s = document.querySelector('#call-mic'); s.value = s.options[2] ? s.options[2].value : s.options[1].value; s.dispatchEvent(new Event('change', { bubbles: true })); });
  ok('call settings: a different microphone swaps in without dropping the call', await until(B, () => CALL.cur && CALL.cur.micTrack && CALL.cur.micTrack.readyState === 'live' && S.prefs.callMic && CALL.cur.pc.connectionState === 'connected'));
  await B.w.click('#calldev [data-act="call-devx"]');
  await B.w.click('#callwin [data-act="call-cam"]'); await until(A, () => CALL.cur.rstate.cam === false);

  /* ---------- 3. screen share: the picker, sharing, the viewer, stop ---------- */
  await A.w.click('#callwin [data-act="call-share"]');
  ok('share: a picker of screens and windows with thumbnails', await until(A, () => { const s = document.querySelector('#callpick .cp-src'); return s && /url\(/.test(s.querySelector('.cp-th').getAttribute('style') || ''); }), await A.w.evaluate(() => (document.querySelector('#callpick') || {}).textContent));
  ok('share: Screens and Windows tabs', await A.w.evaluate(() => document.querySelectorAll('#callpick [data-act="call-picktab"]').length === 2));
  ok('share: "Include computer sound" is a Windows-only option (not shown on Linux)', await A.w.evaluate(() => !document.querySelector('#callpick #call-snd') === (tpDesktop.calls.platform !== 'win32')));
  await A.w.click('#callpick .cp-src');
  await both('picker', async tone => { await shot(A, 'screen-picker-' + tone); });
  await A.w.click('#callpick [data-act="call-pickgo"]');
  ok('share: alice is sharing (her window says so)', await until(A, () => CALL.cur.screenOn && !!document.querySelector('#callwin.l-scr') && CALL.cur.scrTrack && CALL.cur.scrTrack.readyState === 'live'));
  ok('share: bob sees the share large', await until(B, () => { const w = document.querySelector('#callwin.r-scr'), v = w && w.querySelector('.cw-rscr'); return v && v.videoWidth >= 640 && getComputedStyle(v).display !== 'none' && v.getBoundingClientRect().width > 700; }, null, 25000), await vidSize(B, '#callwin .cw-rscr'));
  await both('share', async tone => { await shot(B, 'screen-share-viewer-' + tone); });
  ok('share: a second getDisplayMedia without a pick in the picker gets nothing (the shell refuses)', await A.w.evaluate(async () => { try { const s = await navigator.mediaDevices.getDisplayMedia({ video: true }); s.getTracks().forEach(t => t.stop()); return false; } catch (e) { return true; } }));
  await A.w.click('#callwin [data-act="call-share"]');
  ok('stop sharing: alice stops; bob\'s window goes back', await until(A, () => !CALL.cur.screenOn && !document.querySelector('#callwin.l-scr')) && await until(B, () => CALL.cur.rstate.screen === false && !document.querySelector('#callwin.r-scr')));
  ok('the call is still connected after camera and screen changes', (await st(A)).pc === 'connected' && (await st(B)).pc === 'connected');

  /* ---------- hang up, and the history lines ---------- */
  await db.prepare("UPDATE calls SET answered = ? WHERE status = 'active'").bind(Date.now() - 192000).run(); /* the server's clock says the call took 3:12 */
  await A.w.click('#callbar [data-act="call-hang"]');
  ok('hang up: both bars and windows close', await until(A, () => !CALL.cur && !document.querySelector('#callbar, #callwin')) && await until(B, () => !CALL.cur && !document.querySelector('#callbar, #callwin')));
  ok('server: ended, with a duration', await (async () => { const r = await db.prepare("SELECT * FROM calls WHERE caller = 'ua' ORDER BY created DESC").first(); return r.status === 'ended' && r.duration >= 192000 && r.duration < 200000; })());
  await go(A, 'social'); await A.w.evaluate(id => msgOpenChat(id), chatId);
  ok('history: "Call · 3:1x" in alice\'s chat', await until(A, () => [...document.querySelectorAll('#soc-mcb .mb-call')].some(e => /^Call · 3:1\d/.test(e.querySelector('b').textContent))), await A.w.evaluate(() => [...document.querySelectorAll('#soc-mcb .mb-call')].map(e => e.textContent)));
  ok('history: and in bob\'s', await until(B, () => [...document.querySelectorAll('#soc-mcb .mb-call')].some(e => /^Call · 3:1\d/.test(e.querySelector('b').textContent))));

  /* ---------- decline ---------- */
  await A.w.click('#soc-mch [data-act="call-start"][data-v="0"]');
  ok('decline: bob is rung again', await until(B, () => !!document.querySelector('#callnt .ntc-call.ring')));
  await B.w.click('#callnt [data-act="call-decline"]');
  ok('decline: alice\'s call ends', await until(A, () => !CALL.cur && !document.querySelector('#callbar')));
  ok('history: "Call declined" for alice, "Declined call" for bob', await until(A, () => [...document.querySelectorAll('#soc-mcb .mb-call b')].some(e => e.textContent === 'Call declined')) && await until(B, () => [...document.querySelectorAll('#soc-mcb .mb-call b')].some(e => e.textContent === 'Declined call')));

  /* ---------- missed (alice gives up) ---------- */
  await A.w.click('#soc-mch [data-act="call-start"][data-v="1"]');
  ok('missed: bob is rung for a video call (Voice and Accept)', await until(B, () => /video call/.test((document.querySelector('#callnt .ntc-call.ring') || {}).textContent || '') && document.querySelectorAll('#callnt [data-act="call-accept"]').length === 2));
  await sleep(1200); await A.w.click('#callbar [data-act="call-hang"]');
  ok('missed: bob\'s card turns into "Missed video call" with Call back', await until(B, () => !document.querySelector('#callnt .ntc-call.ring') && /Missed video call/.test((document.querySelector('#callnt .ntc-call.miss') || {}).textContent || '') && !!document.querySelector('#callnt .ntc-call.miss [data-act="call-start"]')));
  ok('history: "Missed video call" with Call back in bob\'s chat; alice sees "Cancelled video call"', await until(B, () => [...document.querySelectorAll('#soc-mcb .mb-call.miss')].some(e => /Missed video call/.test(e.textContent) && e.querySelector('[data-act="call-start"]'))) && await until(A, () => [...document.querySelectorAll('#soc-mcb .mb-call b')].some(e => e.textContent === 'Cancelled video call')));

  /* ---------- a video call, answered with video, from the missed card's Call back ---------- */
  await B.w.click('#callnt .ntc-call.miss [data-act="call-start"]');
  ok('call back: alice is rung by bob (video)', await until(A, () => document.querySelectorAll('#callnt [data-act="call-accept"]').length === 2));
  await A.w.click('#callnt [data-act="call-accept"][data-v="1"]');
  ok('video call: connects, both cameras on, both windows open', await until(A, () => CALL.cur && CALL.cur.pc && CALL.cur.pc.connectionState === 'connected' && CALL.cur.camOn && !!document.querySelector('#callwin.l-cam.r-cam'), null, 25000) && await until(B, () => CALL.cur && CALL.cur.camOn && !!document.querySelector('#callwin.r-cam'), null, 20000), [await st(A), await st(B)]);
  await B.w.click('#callwin [data-act="call-hang"]');
  ok('video call: hung up from the window', await until(A, () => !CALL.cur) && await until(B, () => !CALL.cur));
  ok('history: a "Video call · 0:0x" line', await until(A, () => [...document.querySelectorAll('#soc-mcb .mb-call b')].some(e => /^Video call · 0:\d\d/.test(e.textContent))));

  /* ---------- no socket: the long poll takes over ---------- */
  await B.w.evaluate(() => { CALL.fails = 3; const s = CALL.sock; CALL.sock = null; s.close(); });
  ok('long poll: when sockets keep failing, bob\'s app polls instead', await until(B, () => CALL.polling && !CALL.sock));
  await sleep(800); await A.w.click('#soc-mch [data-act="call-start"][data-v="0"]');
  ok('long poll: the call still rings', await until(B, () => !!document.querySelector('#callnt .ntc-call.ring')));
  await B.w.click('#callnt [data-act="call-accept"]');
  ok('long poll: and connects', await until(A, () => CALL.cur && CALL.cur.pc && CALL.cur.pc.connectionState === 'connected', null, 25000) && await until(B, () => CALL.cur && CALL.cur.status === 'active'));
  await B.w.click('#callbar [data-act="call-hang"]');
  ok('long poll: alice hears that bob hung up', await until(A, () => !CALL.cur) && await until(B, () => !CALL.cur));
  await B.w.evaluate(() => { CALL.polling = false; CALL.gen++; CALL.fails = 0; }); await until(B, () => !!CALL.sock && CALL.sock.readyState === 1);

  /* ---------- ringtone off ---------- */
  await B.w.evaluate(() => { S.prefs.callRing = false; save(); });
  await A.w.click('#soc-mch [data-act="call-start"][data-v="0"]');
  ok('ringtone off: the card shows, no sound', await until(B, () => !!document.querySelector('#callnt .ntc-call.ring')) && await B.w.evaluate(() => !CALL.tone));
  await A.w.click('#callbar [data-act="call-hang"]'); await until(B, () => !document.querySelector('#callnt .ntc-call.ring'));
  await B.w.evaluate(() => { S.prefs.callRing = true; save(); });

  /* ---------- the server never saw the signaling ---------- */
  const rows = (await db.prepare('SELECT * FROM calls').all()).results;
  ok('server: call rows are metadata only, and no SDP or ICE anywhere in the database', rows.length >= 5 && !/v=0|a=fingerprint|ice-pwd|candidate/.test(JSON.stringify(rows) + JSON.stringify((await db.prepare('SELECT * FROM msg_rate').all()).results)), rows.length);
  ok('server: statuses ended, declined, missed', ['ended', 'declined', 'missed'].every(s => rows.some(r => r.status === s)), rows.map(r => r.status));

  /* ---------- an install whose shell can't do calls ---------- */
  { const O = await open('cara', 'cfg-c', true); apps.splice(apps.indexOf(O), 1);
    ok('old shell: the app has no tpDesktop.calls', await O.w.evaluate(() => !!window.tpDesktop && !tpDesktop.calls));
    ok('old shell: messages set up', await setup(O, '2468'));
    await O.w.click('#soc-mh [data-act="msg-new"]'); await O.w.fill('#msg-to', 'alice'); await O.w.press('#msg-to', 'Enter');
    ok('old shell: a chat with @alice is open', await until(O, () => !!document.querySelector('#soc-mtext') && !!document.querySelector('#soc-mch')));
    await sleep(1500);
    ok('old shell: no call buttons in the chat header', await O.w.evaluate(() => !document.querySelector('[data-act="call-start"]') && !document.querySelector('.call-hb')));
    ok('old shell: no live call socket, no polling', await O.w.evaluate(() => !CALL.sock && !CALL.polling && !CALL.connecting));
    await go(O, 'settings'); ok('old shell: Settings says calls need the next installer, with no ringtone switch', await until(O, () => /Needs the next installer/.test((document.querySelector('#ntcard') || {}).textContent || '') && !document.querySelector('[data-act="call-ringtog"]')));
    await both2(O, 'old-shell-settings', async tone => { await shot(O, 'old-shell-settings-' + tone); });
    ok('old shell: no page errors', !O.errs.filter(x => !/\/sounds\/|ERR_FILE_NOT_FOUND|compassmusicplayer\.workers\.dev|\/v1\/artist\//.test(x)).length, O.errs);
    await O.app.close().catch(() => { }); }

  for (const o of apps) { const e = o.errs.filter(x => !/\/sounds\/|ERR_FILE_NOT_FOUND|compassmusicplayer\.workers\.dev|\/v1\/artist\//.test(x)); ok(`no page errors (${o.who})`, !e.length, e); }
  for (const o of apps) await o.app.close().catch(() => { });
  fs.rmSync(TMP, { recursive: true, force: true });
  await mf.dispose();
  console.log(fails ? `\n${fails} failed, ${passes} passed` : `\nall ${passes} passed`); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); try { fs.rmSync(TMP, { recursive: true, force: true }); } catch (x) { } process.exit(2); });
