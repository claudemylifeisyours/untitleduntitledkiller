// Messages on the web and the phone (bh-web-messages) end to end: the real worker (backend/token-server/src/index.js in Miniflare,
// with D1, R2 and the ChatRoom Durable Object for live updates; DEV_AUTH tokens dev:<uid>:<email>) and the real /app page in Chromium,
// Firebase faked so each browser is signed in as one person. Each browser makes its own keys with the real shared/e2e.js.
// Covers: turning messages on (PIN), a DM both ways (decrypted), reply, react, edit, delete for me and for everyone, a group of 3
// (named, a poll), a file and a picture, a voice message (a real MediaRecorder recording from Chromium's fake microphone), the PIN
// unlock on a second device (wrong PIN, tries left, history readable, keys not extractable), blocks and message requests, a public
// channel (labelled not encrypted), joining a group by invite link (/app?join=), and a desktop app window (Electron) talking to a
// browser both ways. Also that the server holds no plaintext from an encrypted chat. Screenshots: phone and wide, dark and light.
// Run (Linux): xvfb-run -a -s "-screen 0 1600x1000x24" node desktop/test/web-messages.e2e.js
// Env: COMPASS_CFG (an app data folder for the desktop window; without it the desktop part is skipped), SHOTS (screenshots folder), TEST_TMP,
//      ELECTRON, PLAYWRIGHT, ONLY=web (skip the desktop part).
// Build first: cd desktop && node make-page.js; backend/token-server needs node_modules (miniflare).
const PW = require(process.env.PLAYWRIGHT || 'playwright'), { chromium, devices, _electron } = PW; const fs = require('fs'), path = require('path'), os = require('os'), crypto = require('crypto');
const W = path.join(__dirname, '..'), WT = path.join(__dirname, '../..'), EXE = process.env.ELECTRON || path.join(W, 'node_modules/electron/dist/electron');
const TMP = fs.mkdtempSync(path.join(process.env.TEST_TMP || os.tmpdir(), 'compass-webmsg-')) /* TEST_TMP: a folder other runs' clean-ups of /tmp/compass-* don't touch */, SHOTS = process.env.SHOTS || '';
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
    const ctx = await browser.newContext(kind === 'phone' ? { ...devices['iPhone 13'], colorScheme: tone, permissions: ['microphone', 'clipboard-read', 'clipboard-write'] } : { viewport: { width: 1400, height: 880 }, colorScheme: tone, permissions: ['microphone', 'clipboard-read', 'clipboard-write'] });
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
  const goMessages = async o => { await o.p.click('nav [data-go="messages"]'); }; /* The Stream is off: Messages is in the phone bar (Library, Messages, Store) and in the sidebar */
  const setPin = (o, pin) => o.p.evaluate(async pin => { await wmE().createPinBackup(WM.id, pin).then(b => apiM('PUT', '/v1/msg/backup', b)); WM.id = await wmLock(WM.id); await WDB.put('keys:' + WM.uid, { identity: WM.id, device: WM.dev }); WM.backup = undefined; return true; }, pin); /* a PIN is optional now: Settings sets it later */
  const setup = async (o, pin) => { await goMessages(o); if (!(await until(o, () => !!document.querySelector('[data-wm="setup"]'), null, 20000))) return false; await o.p.click('[data-wm="setup"]'); return until(o, () => !!document.querySelector('#wm-l .wm-rows'), null, 40000); };
  const openChat = async (o, pred) => { await until(o, pred => WM.chats.concat(WM.reqs).some(new Function('c', 'return ' + pred)), pred, 25000);
    return ev(o, pred => { const c = WM.chats.concat(WM.reqs).find(new Function('c', 'return ' + pred)); if (!c) return false; WM.box = c.state === 'request' ? 'requests' : c.archived ? 'archived' : 'inbox'; wmOpenChat(c.id); return c.id; }, pred); };
  const has = (o, t) => until(o, t => [...document.querySelectorAll('#wm-cb .wm-m:not(.pend) .wm-t')].some(e => e.textContent.includes(t)), t, 25000);
  const say = async (o, t) => { await o.p.fill('#wm-text', t); await o.p.click('[data-wm="send"]'); const r = await until(o, t => [...document.querySelectorAll('#wm-cb .wm-m:not(.pend) .wm-t')].some(e => e.textContent === t), t, 25000); if (!r) console.log('  (' + o.who + ' toasts: ' + JSON.stringify(await ev(o, () => window.__toasts.slice(-4))) + ')'); return r; };
  const bubble = (o, t) => ev(o, t => { const b = [...document.querySelectorAll('#wm-cb .wm-m[data-id]')].find(x => (x.querySelector('.wm-t') || {}).textContent === t); return b ? b.dataset.id : null; }, t);
  const menu = async (o, id, act) => { await o.p.click('#wm-cb .wm-m[data-id="' + id + '"] .wm-bub', { position: { x: 12, y: 10 } }); await until(o, a => !!document.querySelector('#sheet:not([hidden]) [data-wm="' + a + '"]'), act, 5000); await o.p.click('#sheet [data-wm="' + act + '"]' + (act === 'emo' ? '' : '')); };

  const A = await open('alice', 'wide'), B = await open('bob', 'phone'), C = await open('cara', 'wide');
  /* ---------- 1. turning messages on ---------- */
  ok('phone: Messages is in the bar (Library, Messages, Store), not the top bar', await until(B, () => { const v = [...document.querySelectorAll('nav > button')].filter(b => getComputedStyle(b).display !== 'none').map(b => b.getAttribute('aria-label')); return v.join() === 'Library,Messages,Store' && !document.querySelector('.top .wm-hb') || (v.join() === 'Library,Messages,Store' && getComputedStyle(document.querySelector('.top .wm-hb')).display === 'none'); }));
  ok('wide: Messages is in the sidebar', await until(A, () => !!document.querySelector('nav [data-go="messages"]') && getComputedStyle(document.querySelector('nav [data-go="messages"]')).display !== 'none'));
  await goMessages(B); await until(B, () => !!document.querySelector('[data-wm="setup"]')); await shot(B, 'setup');
  ok('setup: one tap, no PIN fields', !(await B.p.evaluate(() => !!document.querySelector('#wm-pin, #wm-pin2'))) && /No PIN is needed/.test(await B.p.evaluate(() => document.querySelector('.wm-setup').textContent)));
  await B.p.click('[data-wm="setup"]');
  ok('setup (phone): bob turns messages on; his chat list shows', await until(B, () => !!document.querySelector('#wm-l .wm-rows'), null, 40000));
  ok('setup (wide): alice and cara too', await setup(A, '1357') && await setup(C, '9753'));
  await setPin(A, '1357'); await setPin(B, '2468'); await setPin(C, '9753'); /* a PIN is set later in Settings: it backs up and locks the keys */
  const keysIdb = o => ev(o, async () => { const k = await WDB.get('keys:' + WM.uid); return { id: k.identity.ecdh.privateKey.extractable === false && k.identity.sign.privateKey.extractable === false, dev: k.device.ecdh.privateKey.extractable === false && k.device.sign.privateKey.extractable === false, type: k.device.ecdh.privateKey.constructor.name }; });
  { const k = await keysIdb(B); ok('keys: kept in IndexedDB as CryptoKeys that can\'t be exported (identity and device)', k.id && k.dev && k.type === 'CryptoKey', k); }
  ok('keys: the server has a PIN backup and both devices', (await db.prepare("SELECT COUNT(*) n FROM key_backups").first()).n === 3 && (await db.prepare("SELECT COUNT(*) n FROM devices WHERE name LIKE 'Compass Music Player · %'").first()).n === 3);
  await shot(A, 'empty-list');

  /* ---------- 2. a DM both ways ---------- */
  await A.p.click('#wm-l [data-wm="new"]'); await until(A, () => !!document.querySelector('#sheet:not([hidden]) #wm-to')); ok('new message: one sheet with search and New group, New channel, Join by link', await ev(A, () => ['newgroup', 'newchan', 'joinask'].every(k => !!document.querySelector('#sheet [data-wm="' + k + '"]')))); await shot(A, 'new-message'); await A.p.fill('#wm-to', 'bob');
  ok('new message: people search finds @bob', await until(A, () => !!document.querySelector('#sheet .wm-pr0[data-h="bob"]')));
  await A.p.click('#sheet .wm-pr0[data-h="bob"]');
  ok('new message: the chat with Bob opens, end-to-end encrypted, with voice and video call buttons', await until(A, () => /Bob Okafor/.test(document.querySelector('#wm-ch').textContent) && /end-to-end encrypted/.test(document.querySelector('#wm-ch').textContent) && document.querySelectorAll('#wm-ch [data-wc="start"]').length === 2));
  for (const t of [secret('The mix is at 92 bpm, does it drag?'), secret('Second take is uploading'), secret('Typo here: teh kick')]) ok('alice sends: ' + t, await say(A, t));
  ok('bob: the unread badge counts them', await until(B, () => /3/.test((document.querySelector('nav [data-go="messages"] .wm-badge, .top .wm-hb .wm-badge, #wm-l .wm-n') || {}).textContent || ''), null, 25000));
  await B.p.click('#wm-l .wm-rm');
  ok('bob (phone): alice\'s messages decrypt', await has(B, '92 bpm'));
  ok('bob (phone): the chat is full screen (list and tab bar hidden)', await ev(B, () => getComputedStyle(document.querySelector('#wm-l')).display === 'none' && getComputedStyle(document.querySelector('nav')).display === 'none'));
  ok('read: alice sees ✓✓ Seen once bob opened it', await until(A, () => [...document.querySelectorAll('#wm-cb .wm-m.me .wm-tk')].some(t => t.title === 'Seen'), null, 25000));
  const first = await bubble(B, 'The mix is at 92 bpm, does it drag?');
  await menu(B, first, 'reply');
  ok('reply: the bar shows the quoted message', await until(B, () => /Reply to/.test(document.querySelector('#wm-bar').textContent) && /92 bpm/.test(document.querySelector('#wm-bar').textContent)));
  ok('bob replies', await say(B, secret('A bit. Try 96 and tighten the hats')));
  ok('reply: alice gets it with the quote (both ways)', await until(A, () => { const q = [...document.querySelectorAll('#wm-cb .wm-m:not(.me) .wm-rq')].find(x => /92 bpm/.test(x.textContent)); return q && /Try 96/.test(q.closest('.wm-m').textContent); }, null, 25000));
  await A.p.evaluate(() => { document.querySelector('#wm-cb').scrollTop = 0; }); await A.p.click('#wm-cb .wm-m:not(.me) .wm-rq');
  ok('reply: tapping the quote jumps to the original', await until(A, id => !!document.querySelector('#wm-cb .wm-m.flash[data-id="' + id + '"]'), first, 5000));
  await menu(B, first, 'emo'); /* the first emoji in the row: 👍 */
  await B.p.click('#wm-cb .wm-m[data-id="' + first + '"] .wm-bub', { position: { x: 12, y: 10 } }); await until(B, () => !!document.querySelector('#sheet:not([hidden]) .wm-emo')); await B.p.click('#sheet .wm-emo [aria-label="React 🔥"]');
  ok('react: bob\'s two reactions show under the message', await until(B, id => { const r = document.querySelector('#wm-cb .wm-m[data-id="' + id + '"] .wm-rx'); return r && r.querySelectorAll('.wm-rc.on').length === 2; }, first));
  ok('react: alice sees 👍 1 and 🔥 1', await until(A, id => { const r = document.querySelector('#wm-cb .wm-m[data-id="' + id + '"] .wm-rx'); return r && /👍1/.test(r.textContent.replace(/\s/g, '')) && /🔥1/.test(r.textContent.replace(/\s/g, '')); }, first, 25000));
  await A.p.click('#wm-cb .wm-m[data-id="' + first + '"] .wm-rc[data-e="🔥"]');
  ok('react: tapping one adds hers (🔥 2)', await until(A, id => /🔥2/.test(document.querySelector('#wm-cb .wm-m[data-id="' + id + '"] .wm-rx').textContent.replace(/\s/g, '')), first));
  await shot(B, 'reply-reactions'); await shot(A, 'reply-reactions');
  const typo = await bubble(A, 'Typo here: teh kick');
  await menu(A, typo, 'edit');
  ok('edit: the composer holds the text, with an Editing bar', await until(A, () => document.querySelector('#wm-text').value === 'Typo here: teh kick' && /Editing message/.test(document.querySelector('#wm-bar').textContent)));
  await A.p.fill('#wm-text', secret('Fixed here: the kick')); await A.p.click('[data-wm="send"]');
  ok('edit: bob sees the new text, labelled edited', await until(B, id => { const b = document.querySelector('#wm-cb .wm-m[data-id="' + id + '"]'); return b && /Fixed here: the kick/.test(b.textContent) && !!b.querySelector('.wm-ed'); }, typo, 25000));
  const second = await bubble(B, 'Second take is uploading');
  await menu(B, second, 'hide');
  ok('delete for me: gone for bob', await until(B, id => !document.querySelector('#wm-cb .wm-m[data-id="' + id + '"]'), second));
  await sleep(1200); ok('delete for me: still there for alice', await ev(A, id => !!document.querySelector('#wm-cb .wm-m[data-id="' + id + '"] .wm-t'), second));
  await menu(A, second, 'del'); await until(A, () => !!document.querySelector('#wm-sure')); await A.p.click('#wm-sure');
  ok('delete for everyone: "Message unsent" for alice', await until(A, id => /Message unsent/.test((document.querySelector('#wm-cb .wm-m[data-id="' + id + '"]') || {}).textContent || ''), second));
  await menu(B, first, 'pin');
  ok('pin: bob pins; alice gets the pin bar', await until(A, () => /Pinned message/.test(document.querySelector('#wm-pinb').textContent) && /92 bpm/.test(document.querySelector('#wm-pinb').textContent), null, 25000));
  ok('live: alice\'s browser has a WebSocket to the chat', await ev(A, () => !!(WM.ws && WM.ws.opened)));
  /* a card pops up for a new message while bob is on another page (no push notifications) */
  await B.p.click('#wm-ch [data-wm="back"]'); await B.p.click('nav [data-go="library"]'); await sleep(600);
  ok('card: alice writes while bob is in his Library', await say(A, secret('Card test: are you there?')));
  ok('card: bob gets a card with the decrypted text', await until(B, () => /Card test: are you there\?/.test((document.querySelector('#wm-nt .wm-card') || {}).textContent || ''), null, 30000));
  await shot(B, 'card', false); await B.p.click('#wm-nt .wm-card .wm-cm');
  ok('card: tapping it opens the chat', await until(B, () => !!WM.open && [...document.querySelectorAll('#wm-cb .wm-t')].some(e => /Card test/.test(e.textContent)), null, 15000));

  /* ---------- Saved Messages, forward, the disappearing timer, a folder, archive ---------- */
  await A.p.click('#wm-l [data-wm="filters"]'); await A.p.click('#sheet [data-wm="saved"]');
  ok('saved: Saved Messages opens (only you, end-to-end encrypted)', await until(A, () => /Saved Messages/.test(document.querySelector('#wm-ch').textContent) && /Only you/.test(document.querySelector('#wm-ch').textContent)));
  const saved = await ev(A, () => WM.open);
  await openChat(A, "c.kind === 'dm' && (c.members || []).some(m => m.handle === 'bob')"); await has(A, '92 bpm');
  await menu(A, first, 'fwd'); await until(A, sv => !!document.querySelector('#sheet [data-fto="' + sv + '"]'), saved); await A.p.check('#sheet [data-fto="' + saved + '"]'); await A.p.click('#sheet [data-wm="fwdgo"]');
  await sleep(800); await openChat(A, "c.kind === 'self'");
  ok('forward: the message is in Saved Messages, marked Forwarded', await until(A, () => [...document.querySelectorAll('#wm-cb .wm-m')].some(m => /92 bpm/.test(m.textContent) && /Forwarded/.test(m.textContent)), null, 20000));
  await openChat(A, "c.kind === 'dm' && (c.members || []).some(m => m.handle === 'bob')"); await has(A, '92 bpm');
  await A.p.click('#wm-ch .ib[data-wm="info"]'); await until(A, () => /Disappearing messages/.test(document.querySelector('#sheet').textContent)); await shot(A, 'dm-info', false);
  await A.p.click('#sheet [data-wm="ttl"][data-k="86400000"]');
  ok('timer: alice turns on 1-day disappearing messages; bob sees it', await until(A, () => !!document.querySelector('#wm-ch .wm-ttlh')) && await until(B, () => /disappear 1 day/.test(document.querySelector('#wm-cb').textContent), null, 25000));
  await A.p.click('#sheet [data-wm="ttl"][data-k="0"]');
  ok('timer: and off again', await until(A, () => !document.querySelector('#wm-ch .wm-ttlh'))); await ev(A, () => wmClose());
  await A.p.click('#wm-l [data-wm="filters"]'); await A.p.click('#sheet [data-wm="folders"]'); await A.p.fill('#wm-fname', 'Studio'); await A.p.check('#sheet [data-fchat="' + (await ev(A, () => WM.open)) + '"]'); await A.p.click('#sheet [data-wm="mkfold"]');
  ok('folder: "Studio" is a chip with the chat in it, saved encrypted', await until(A, () => /Studio/.test((document.querySelector('#wm-l .wm-fsort') || {}).textContent || '') && document.querySelectorAll('#wm-l .wm-row').length === 1) && await until(A, () => true) && !!(await db.prepare("SELECT 1 x FROM msg_prefs WHERE uid = 'ua'").first()));
  await A.p.click('#wm-l [data-wm="filters"]'); await A.p.click('#sheet [data-wm="filter"][data-k="all"]');
  await A.p.click('#wm-l .wm-row[data-chat="' + saved + '"] [data-wm="rowmenu"]'); await A.p.click('#sheet [data-wm="carch"]');
  await A.p.click('#wm-l [data-wm="filters"]'); ok('archive: Saved Messages goes to Archived chats', await until(A, () => /Archived chats \(1\)/.test(document.querySelector('#sheet').textContent)));
  await A.p.click('#sheet [data-wm="filter"][data-k="archived"]'); await A.p.click('#wm-l .wm-row[data-chat="' + saved + '"] [data-wm="rowmenu"]'); await A.p.click('#sheet [data-wm="carch"]'); await A.p.click('#wm-l [data-wm="filter"][data-k="all"]').catch(() => {});
  ok('archive: and back', await until(A, sv => !WM.chats.find(c => c.id === sv).archived, saved));
  await openChat(A, "c.kind === 'dm' && (c.members || []).some(m => m.handle === 'bob')");

  /* ---------- 3. a file and a picture, a voice message ---------- */
  const zip = Buffer.concat([Buffer.from('PK\x03\x04', 'latin1'), crypto.randomBytes(180000)]), zipPath = path.join(TMP, 'Beat tape stems.zip'); fs.writeFileSync(zipPath, zip);
  await A.p.click('[data-wm="attach"]'); const [fc] = await Promise.all([A.p.waitForEvent('filechooser'), A.p.click('#sheet [data-wm="pickfile"]')]); await fc.setFiles(zipPath);
  ok('file: it waits in the composer with its name', await until(A, () => /Beat tape stems\.zip/.test(document.querySelector('#wm-pend').textContent)));
  ok('file: sent with a caption', await say(A, secret('Stems attached')));
  ok('file: bob gets the file card', await until(B, () => /Beat tape stems\.zip/.test(([...document.querySelectorAll('#wm-cb .wm-file')].pop() || {}).textContent || ''), null, 25000));
  { const [dl] = await Promise.all([B.p.waitForEvent('download'), B.p.click('#wm-cb .wm-file [data-wm="fsave"]')]); const f = path.join(TMP, 'dl.zip'); await dl.saveAs(f);
    ok('file: bob downloads it; the bytes are the same, decrypted on his phone', dl.suggestedFilename() === 'Beat tape stems.zip' && Buffer.compare(fs.readFileSync(f), zip) === 0); }
  const png = path.join(TMP, 'pic.png'); await A.p.evaluate(() => 0); fs.writeFileSync(png, Buffer.from(await A.p.evaluate(async () => { const c = document.createElement('canvas'); c.width = 640; c.height = 400; const g = c.getContext('2d'); const gr = g.createLinearGradient(0, 0, 640, 400); gr.addColorStop(0, '#2c5ca0'); gr.addColorStop(1, '#ebd2b4'); g.fillStyle = gr; g.fillRect(0, 0, 640, 400); g.fillStyle = '#fff'; g.font = 'bold 60px Arial'; g.fillText('Studio B', 170, 220); return Array.from(new Uint8Array(await (await new Promise(r => c.toBlob(r, 'image/png'))).arrayBuffer())); })));
  await A.p.click('[data-wm="attach"]'); const [fc2] = await Promise.all([A.p.waitForEvent('filechooser'), A.p.click('#sheet [data-wm="pickfile"]')]); await fc2.setFiles(png);
  await until(A, () => !!document.querySelector('#wm-pend img')); await A.p.click('[data-wm="send"]');
  ok('picture: bob sees it, decrypted', await until(B, () => { const i = [...document.querySelectorAll('#wm-cb .wm-img img')].pop(); return i && i.complete && i.naturalWidth > 100; }, null, 30000));
  await B.p.click('#wm-mic'); await sleep(2200);
  ok('voice (phone): recording shows a timer', await until(B, () => !!document.querySelector('#wm-bar .wm-rec') && document.querySelector('#wm-mic').classList.contains('rec'), null, 5000), await ev(B, () => window.__toasts));
  await shot(B, 'voice-recording', false); await B.p.click('#wm-bar [data-wm="recsend"]');
  ok('voice: sent, with its waveform', await until(B, () => { const v = [...document.querySelectorAll('#wm-cb .wm-m.me .wm-voice')].pop(); return v && v.querySelectorAll('.wm-vw i').length === 48; }, null, 30000));
  ok('voice: alice gets it', await until(A, () => !!document.querySelector('#wm-cb .wm-m:not(.me) .wm-voice'), null, 25000));
  await A.p.click('#wm-cb .wm-m:not(.me) .wm-voice [data-wm="play"]');
  ok('voice: it decrypts and plays in alice\'s browser', await until(A, () => !WA.a.paused && WA.a.currentTime > 0 && /^blob:/.test(WA.a.src), null, 15000));
  await A.p.click('#wm-cb .wm-voice .wm-vs'); ok('voice: playback speed 1.5×', await ev(A, () => WA.a.playbackRate === 1.5)); await A.p.click('#wm-cb .wm-voice .wm-vs'); await A.p.click('#wm-cb .wm-voice .wm-vs'); await ev(A, () => WA.a.pause());
  { const row = await db.prepare("SELECT key FROM msg_blobs ORDER BY created DESC LIMIT 1").first(), blob = Buffer.from(await (await R2.get(row.key)).arrayBuffer());
    ok('voice: the server holds only ciphertext (no WebM header)', blob.length > 1000 && !blob.subarray(0, 64).includes(Buffer.from([0x1a, 0x45, 0xdf, 0xa3]))); }
  await shot(B, 'dm'); await shot(A, 'dm');

  /* ---------- 4. a group of three, a poll ---------- */
  await A.p.click('#wm-l [data-wm="new"]'); await A.p.click('#sheet [data-wm="newgroup"]'); await A.p.fill('#wm-gname', 'Beat tape crew');
  for (const h of ['bob', 'cara']) { await A.p.fill('#wm-gto', h); await until(A, h => !!document.querySelector('#sheet .wm-pr0[data-h="' + h + '"]'), h); await A.p.click('#sheet .wm-pr0[data-h="' + h + '"]'); }
  ok('group: two people picked', await until(A, () => document.querySelectorAll('#wm-gsel .chip').length === 2));
  await A.p.click('#sheet [data-wm="mkgroup"]');
  ok('group: made and named', await until(A, () => /Beat tape crew/.test(document.querySelector('#wm-ch').textContent) && /3 members/.test(document.querySelector('#wm-ch').textContent), null, 25000));
  ok('group: alice posts', await say(A, secret('Session on Friday at 8, studio B')));
  await B.p.click('#wm-ch [data-wm="back"]');
  ok('group: bob sees it by its encrypted name', await until(B, () => [...document.querySelectorAll('#wm-l .wm-rt b')].some(b => /Beat tape crew/.test(b.textContent)), null, 30000));
  await openChat(B, "c.kind === 'group'"); await openChat(C, "c.kind === 'group' && c.state === 'inbox'").catch(() => {});
  if (!(await ev(C, () => WM.open))) await openChat(C, "c.kind === 'group'");
  ok('group: bob and cara decrypt alice\'s message', await has(B, 'studio B') && await has(C, 'studio B'));
  ok('group: cara answers', await say(C, secret('I can bring the 808')));
  ok('group: alice and bob see cara\'s message, with her name', await until(A, () => [...document.querySelectorAll('#wm-cb .wm-m:not(.me)')].some(m => /808/.test(m.textContent) && /Cara Lin/.test(m.textContent)), null, 25000) && await has(B, 'bring the 808'));
  await A.p.click('[data-wm="attach"]'); await A.p.click('#sheet [data-wm="poll"]'); await A.p.fill('#wm-pq', secret('Which snare for the intro?'));
  const poi = await A.p.$$('.wm-poi'); await poi[0].fill('Tight'); await poi[1].fill('Roomy'); await A.p.click('#sheet [data-wm="mkpoll"]');
  ok('poll: bob sees it', await until(B, () => /Which snare/.test(([...document.querySelectorAll('#wm-cb .wm-poll')].pop() || {}).textContent || ''), null, 25000));
  await B.p.click('#wm-cb .wm-poll .wm-po[data-i="1"]');
  ok('poll: bob votes; alice sees Roomy 100%', await until(A, () => { const p = [...document.querySelectorAll('#wm-cb .wm-poll')].pop(); return p && /1 vote/.test(p.textContent) && /Roomy100%/.test(p.textContent.replace(/\s/g, '')); }, null, 25000));
  await shot(A, 'group'); await shot(B, 'group');
  /* invite link: alice makes one; dave (a browser this time) opens /app?join=… */
  await A.p.click('#wm-ch [data-wm="info"]'); await until(A, () => /Invite links/.test(document.querySelector('#sheet').textContent));
  ok('group info: members with roles, invite links, the timer, leave', await until(A, () => { const t = document.querySelector('#sheet').textContent; return /3 members/.test(t) && /Owner/.test(t) && /Disappearing messages/.test(t) && /Leave group/.test(t); }));
  await shot(A, 'group-info', false);
  await A.p.click('#sheet [data-wm="invite"]'); await until(A, () => !!document.querySelector('#sheet .wm-inv b'));
  const link = await ev(A, () => document.querySelector('#sheet .wm-inv b').textContent); A.p.evaluate(() => wmClose());
  ok('invite: a web link with the card key after #', /\/app\?join=[A-Za-z0-9_-]{8,40}#[A-Za-z0-9_-]{20,60}$/.test(link), link);
  const D = await open('dave', 'phone', { url: link.replace(/^https?:\/\/[^/]+/, '') });
  ok('invite: opening the link goes to Messages (set up first)', await until(D, () => !!document.querySelector('[data-wm="setup"]'), null, 20000));
  await D.p.click('[data-wm="setup"]'); await until(D, () => WM && WM.st === 'ready' && !!WM.id, null, 40000); await setPin(D, '8642');
  ok('invite: the card shows the group\'s name (decrypted with the key in the link)', await until(D, () => /Beat tape crew/.test((document.querySelector('#sheet .wm-jc') || {}).textContent || ''), null, 40000));
  await D.p.click('#sheet [data-wm="joingo"]');
  ok('invite: dave joined; the chat opens', await until(D, () => !!WM.open && /Beat tape crew/.test(document.querySelector('#wm-ch').textContent), null, 20000));
  ok('invite: dave reads what is sent after he joined', await say(A, secret('Welcome Dave')) && await has(D, 'Welcome Dave'));

  /* ---------- 5. requests and blocks ---------- */
  await C.p.click('#wm-ch [data-wm="back"]').catch(() => {}); await ev(C, () => { WM.open = null; wmPaint(true); });
  await C.p.click('#wm-l [data-wm="new"]'); await C.p.fill('#wm-to', '@bob'); await C.p.press('#wm-to', 'Enter');
  ok('request: cara (bob doesn\'t follow her) can start a chat', await until(C, () => /@bob|Bob/.test((document.querySelector('#wm-ch') || {}).textContent || ''), null, 20000));
  ok('request: cara writes', await say(C, secret('Hey, can I get the stems too?')));
  await B.p.click('#wm-ch [data-wm="back"]').catch(() => {});
  ok('request: bob gets it under Message requests, not in his chats', await until(B, () => (document.querySelector('#wm-l .wm-fsort .wm-n') || {}).textContent === '1' && WM.reqs.length === 1 && !WM.chats.some(c => c.id === WM.reqs[0].id), null, 25000));
  await shot(B, 'requests', false);
  await B.p.click('#wm-l [data-wm="filters"]'); await B.p.click('#sheet [data-wm="filter"][data-k="requests"]');
  ok('request: the Requests filter lists it with Accept and Delete on the row, and no new-message form', await ev(B, () => !!document.querySelector('#wm-l .wm-row.req [data-wm="racc"]') && !!document.querySelector('#wm-l .wm-row.req [data-wm="rdel"]') && !document.querySelector('#wm-l #wm-to, #sheet:not([hidden]) #wm-to')));
  await shot(B, 'requests-filter');
  await B.p.click('#wm-l .wm-rm');
  ok('request: opening it shows the message and Accept, Delete, Block (no composer)', await has(B, 'stems too') && await ev(B, () => !!document.querySelector('.wm-reqbar [data-wm="block"]') && !document.querySelector('#wm-text')));
  await B.p.click('.wm-reqbar [data-wm="block"]'); await until(B, () => !!document.querySelector('#wm-sure')); await B.p.click('#wm-sure');
  ok('block: bob blocks cara; the request is gone', await until(B, () => !WM.reqs.length && !WM.open, null, 15000));
  ok('block: on the server', !!(await db.prepare("SELECT 1 x FROM blocks WHERE uid = 'ub' AND blocked = 'uc'").first()));
  await C.p.fill('#wm-text', 'Hello?'); await C.p.click('[data-wm="send"]');
  ok('block: cara can\'t send to bob anymore', await until(C, () => !!document.querySelector('#wm-cb .wm-m.pend.bad'), null, 15000));
  ok('block: and can\'t start a new chat with him', (await call(U.cara, '/v1/msg/chats', { body: { kind: 'dm', with: '@bob' } })).s === 403);

  /* ---------- 6. a public channel ---------- */
  await A.p.click('#wm-ch [data-wm="back"]').catch(() => {}); await ev(A, () => { WM.open = null; wmPaint(true); });
  await A.p.click('#wm-l [data-wm="new"]'); await A.p.click('#sheet [data-wm="newchan"]'); await A.p.fill('#wm-cname', 'Alice Drops'); await A.p.check('#wm-cpub'); await A.p.fill('#wm-chandle', 'alicedrops'); await A.p.click('#sheet [data-wm="mkchan"]');
  ok('channel: public, the header says not end-to-end encrypted', await until(A, () => /Public channel · not end-to-end encrypted/.test(document.querySelector('#wm-ch').textContent), null, 20000));
  ok('channel: alice posts', await say(A, 'Night Drive is out Friday'));
  await B.p.click('#wm-l [data-wm="new"]'); await B.p.click('#sheet [data-wm="joinask"]'); await B.p.fill('#wm-jl', '@alicedrops'); await B.p.click('#sheet [data-wm="joinlook"]');
  ok('channel: bob finds it by @handle; the card says not encrypted', await until(B, () => /Alice Drops/.test((document.querySelector('#sheet .wm-jc') || {}).textContent || '') && /not end-to-end encrypted/.test(document.querySelector('#sheet .wm-jc').textContent)));
  await B.p.click('#sheet [data-wm="joingo"]');
  ok('channel: bob reads the post; he can\'t post (no composer)', await has(B, 'Night Drive') && await ev(B, () => !document.querySelector('#wm-text') && /Public channel/.test(document.querySelector('.wm-reqbar').textContent)));
  await shot(B, 'channel', false);

  /* ---------- 7. search in a chat ---------- */
  await openChat(A, "c.kind === 'dm' && (c.members || []).some(m => m.handle === 'bob')"); await has(A, '92 bpm');
  await A.p.click('#wm-ch [data-wm="search"]'); await A.p.fill('#wm-q', 'kick');
  ok('search: finds it in the decrypted messages, highlighted', await until(A, () => /1 of 1/.test(document.querySelector('#wm-qn').textContent) && /kick/i.test((document.querySelector('#wm-cb mark') || {}).textContent || '')));
  await shot(A, 'search', false); await A.p.click('[data-wm="qclose"]');

  /* ---------- 8. the PIN unlock on a second device ---------- */
  const A2 = await open('alice', 'phone', { tone: 'light' }); await goMessages(A2);
  ok('second device: it asks for the messages PIN', await until(A2, () => !!document.querySelector('#wm-pinu'), null, 20000));
  await shot(A2, 'unlock', false);
  await A2.p.fill('#wm-pinu', '0000'); await A2.p.click('[data-wm="unlock"]');
  ok('second device: a wrong PIN says how many tries are left', await until(A2, () => /9 tries left/.test(document.querySelector('.wm-setup').textContent), null, 30000), await A2.p.evaluate(() => (document.querySelector('.wm-setup') || {}).textContent));
  await A2.p.fill('#wm-pinu', '1357'); await A2.p.click('[data-wm="unlock"]');
  ok('second device: the right PIN unlocks; her chats list', await until(A2, () => !!document.querySelector('#wm-l .wm-rows') && WM.chats.length >= 3, null, 40000));
  await openChat(A2, "c.kind === 'dm' && (c.members || []).some(m => m.handle === 'bob')");
  ok('second device: older messages decrypt (history via the identity)', await has(A2, '92 bpm') && await has(A2, 'Try 96'));
  { const k = await keysIdb(A2); ok('second device: the restored identity is stored non-extractable', k.id && k.dev, k); }
  ok('second device: she sends from it; bob reads it', await say(A2, secret('Sent from my phone')) && (await openChat(B, "c.kind === 'dm' && (c.members || []).some(m => m.handle === 'alice')"), await has(B, 'Sent from my phone')));
  ok('locked: after 10 wrong PINs the backup locks (server)', await (async () => { let r; for (let i = 0; i < 10; i++) r = await call(U.dave, '/v1/msg/backup/unlock', { body: { verifier: 'A'.repeat(43) } }); const tenth = r.j.locked === true && r.j.triesLeft === 0; r = await call(U.dave, '/v1/msg/backup/unlock', { body: { verifier: 'A'.repeat(43) } }); return tenth && r.s === 423; })());
  const D2 = await open('dave', 'wide'); await goMessages(D2);
  ok('locked: a new device of a locked account offers only a reset', await until(D2, () => /backup is locked/.test((document.querySelector('.wm-setup') || {}).textContent || '') && !!document.querySelector('[data-wm="reset"]') && !document.querySelector('#wm-pinu'), null, 20000));
  await shot(D2, 'locked', false);

  /* ---------- 9. a desktop app window talks to a browser ---------- */
  if (process.env.COMPASS_CFG && !/web/.test(process.env.ONLY || '')) {
    const CFG = path.join(TMP, 'cfg-e'); fs.cpSync(process.env.COMPASS_CFG, CFG, { recursive: true, preserveTimestamps: true }); for (const d of fs.readdirSync(CFG)) fs.rmSync(CFG + '/' + d + '/live', { recursive: true, force: true });
    await call('ue:erin@example.com', '/v1/me/handle', { body: { handle: 'erin' } }); await call('ue:erin@example.com', '/v1/me/profile', { method: 'PUT', body: { name: 'Erin Desktop' } });
    for (const [a, b] of [['ue', 'ub'], ['ub', 'ue']]) await db.prepare("INSERT INTO follows (follower, followee, at, state) VALUES (?, ?, ?, 'ok')").bind(a, b, Date.now()).run();
    const app = await _electron.launch({ executablePath: EXE, args: ['--no-sandbox', W], cwd: W, env: { ...process.env, XDG_CONFIG_HOME: CFG } }); apps.push(app);
    const w = await app.firstWindow(), E = { p: w, who: 'erin', kind: 'desktop', errs: [] }; w.on('pageerror', e => E.errs.push(e.message));
    await w.setViewportSize({ width: 1500, height: 900 }); await sleep(6000);
    await w.evaluate(async ([base]) => { UI.socApi = base;
      UI.tokTest = { json: async (m, p, b) => { const r = await fetch(base + p, { method: m, headers: { authorization: 'Bearer dev:ue:erin@example.com', 'content-type': 'application/json' }, body: b == null ? undefined : typeof b === 'string' ? b : JSON.stringify(b) }); const j = await r.json().catch(() => ({})); return r.ok ? { ok: true, data: j } : { ok: false, error: j.error || 'HTTP ' + r.status }; } };
      UI.acct = { available: true, signedIn: true, uid: 'ue', name: 'erin', email: 'erin@example.com' }; UI.acctProfile = null; await profSync(); acctChip(); }, [base]);
    await w.evaluate(() => act('nav', { dataset: { view: 'social' } })); await until(E, () => !!document.querySelector('[data-act="msg-setup"]'), null, 30000);
    await w.click('[data-act="msg-setup"]');
    ok('desktop: erin turns messages on in the app', await until(E, () => !!document.querySelector('#soc-ml .sm-search'), null, 40000));
    await w.evaluate(() => { S.socFull = 'msg'; save(); socApplyLay(); socHeads(); msgPaint(); });
    await w.click('#soc-mh [data-act="msg-new"]'); await w.fill('#msg-to', 'bob'); await w.press('#msg-to', 'Enter');
    ok('desktop: a DM with @bob opens', await until(E, () => !!document.querySelector('#soc-mtext') && /Bob/.test(document.querySelector('#soc-mch').textContent)));
    await w.click('#soc-mtext'); await w.keyboard.type(secret('Hi Bob, this is Erin on the desktop app')); await w.keyboard.press('Enter');
    await until(E, () => [...document.querySelectorAll('#soc-mcb .mb.me:not(.pend) .mb-t')].some(e => /desktop app/.test(e.textContent)));
    await B.p.click('#wm-ch [data-wm="back"]').catch(() => {}); await openChat(B, "c.kind === 'dm' && (c.members || []).some(m => m.handle === 'erin')");
    ok('desktop → web: bob (phone browser) decrypts erin\'s desktop message', await has(B, 'Erin on the desktop app'));
    await B.p.fill('#wm-text', secret('Hi Erin, Bob here on my phone')); await B.p.click('[data-wm="send"]');
    ok('web → desktop: erin\'s app decrypts bob\'s reply', await until(E, () => [...document.querySelectorAll('#soc-mcb .mb-t')].some(e => /Bob here on my phone/.test(e.textContent)), null, 30000));
    const eid = await w.evaluate(() => { const b = [...document.querySelectorAll('#soc-mcb .mb[data-id]')].find(x => /Bob here/.test(x.textContent)); return b && b.dataset.id; });
    await w.evaluate(id => tgReact(msgM().open, id, '🔥'), eid);
    ok('desktop reaction shows on the web', await until(B, id => /🔥1/.test(((document.querySelector('#wm-cb .wm-m[data-id="' + id + '"] .wm-rx') || {}).textContent || '').replace(/\s/g, '')), eid, 30000));
    const bid = await bubble(B, 'Hi Bob, this is Erin on the desktop app'); await menu(B, bid, 'reply'); await say(B, secret('Replying from the web'));
    ok('web reply shows its quote in the desktop app', await until(E, () => [...document.querySelectorAll('#soc-mcb .mb:not(.me) .mb-rq')].some(q => /desktop app/.test(q.textContent) && /Replying from the web/.test(q.closest('.mb').textContent)), null, 30000));
    if (SHOTS) { await w.screenshot({ path: path.join(SHOTS, 'web-desktop-to-web-desktop-dark.png') }); shots.push(path.join(SHOTS, 'web-desktop-to-web-desktop-dark.png')); await shot(B, 'desktop-to-web', false); }
    ok('no page errors (desktop)', !E.errs.filter(x => !/\/sounds\/|ERR_FILE_NOT_FOUND|workers\.dev|\/v1\/artist\//.test(x)).length, E.errs);
  } else console.log('SKIP the desktop window (set COMPASS_CFG)');

  /* ---------- the server never holds plaintext from an encrypted chat ---------- */
  { const dump = []; for (const t of ['messages', 'chats', 'chat_members', 'chat_pins', 'chat_invites', 'msg_hidden', 'msg_prefs', 'msg_blobs', 'message_keys', 'key_backups', 'devices']) dump.push(JSON.stringify((await db.prepare('SELECT * FROM ' + t).all()).results));
    for (const o of (await R2.list({ prefix: 'msg/' })).objects) dump.push(Buffer.from(await (await R2.get(o.key)).arrayBuffer()).toString('latin1'));
    const all = dump.join('\n'), found = SECRETS.filter(s => all.includes(s) || all.includes(Buffer.from(s).toString('base64url').slice(0, 16)) || all.includes(Buffer.from(s).toString('base64').slice(0, 16)));
    ok('no plaintext on the server: none of the ' + SECRETS.length + ' things written in encrypted chats is in D1 or R2', !found.length && SECRETS.length >= 12, found); }
  for (const o of pages) ok('no page errors (' + o.who + ', ' + o.kind + ')', !o.errs.length, o.errs);
  if (SHOTS) console.log('screenshots (' + shots.length + '):\n  ' + shots.join('\n  '));
  for (const a of apps) await a.close().catch(() => { }); await browser.close(); fs.rmSync(TMP, { recursive: true, force: true }); await mf.dispose();
  console.log(fails ? '\n' + fails + ' of ' + n + ' failed' : '\nall ' + n + ' passed'); process.exit(fails ? 1 : 0);
})().catch(async e => { console.error(e); for (const a of apps) await a.close().catch(() => { }); try { fs.rmSync(TMP, { recursive: true, force: true }); } catch (x) { } process.exit(2); });
