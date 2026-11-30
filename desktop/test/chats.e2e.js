// Telegram-style chats (bh-social-tg) end to end in the real Electron app: three app windows signed in as alice, bob and cara, each
// with UI.tokTest.json forwarding to one local Miniflare worker (the real backend/token-server/src/index.js with D1 and R2;
// DEV_AUTH tokens dev:<uid>:<email>) and each with its own keys made by the real shared/e2e.js in the page.
// Replies (quote, tap to jump), reactions, edit ("edited"), delete for me and for everyone, pinned messages, voice messages (a real
// MediaRecorder recording, Opus in WebM, waveform, 1.5x and 2x), any file, forwards ("Forwarded from", and the hide-my-name setting),
// Saved Messages, folders, pinned and archived chats, groups (admins, invite links with a card, joining, bans, photo, description),
// polls, disappearing messages, public and private channels (view counts, subscribers can't post, the not-encrypted label), search
// in a chat; and that the server never holds plaintext from an encrypted chat. Screenshots of each, 1500x900, dark and light.
// This is its own file (not more of social.e2e.js) so it runs on its own in a few minutes, beside the feed's suite.
// Run (Linux): xvfb-run -a -s "-screen 0 1600x1000x24" node desktop/test/chats.e2e.js
// Env: COMPASS_CFG (an app data folder, copied for each window), SHOTS (folder for screenshots, optional), ELECTRON, PLAYWRIGHT.
// Build first: cd desktop && node make-page.js; backend/token-server needs node_modules (miniflare).
const { _electron } = require(process.env.PLAYWRIGHT || 'playwright'); const fs = require('fs'), zlib = require('zlib'), path = require('path'), os = require('os'), crypto = require('crypto');
const W = path.join(__dirname, '..'), WT = path.join(__dirname, '../..'), EXE = process.env.ELECTRON || path.join(W, 'node_modules/electron/dist/electron');
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'compass-chats-')), SHOTS = process.env.SHOTS || '';
if (!process.env.COMPASS_CFG) { console.error('Set COMPASS_CFG to an app data folder (it holds "Tamed Player")'); process.exit(2); }
const { Miniflare } = require(path.join(WT, 'backend/token-server/node_modules/miniflare'));
const sleep = ms => new Promise(r => setTimeout(r, ms));
let fails = 0, n = 0; const ok = (name, v, info) => { n++; console.log((v ? 'PASS ' : 'FAIL ') + name + (!v && info !== undefined ? '  ' + JSON.stringify(info).slice(0, 600) : '')); if (!v) fails++; };
function png(w, h, f) { const row = w * 3 + 1, raw = Buffer.alloc(row * h); for (let y = 0; y < h; y++) { raw[y * row] = 0; for (let x = 0; x < w; x++) raw.set(f(x, y), y * row + 1 + x * 3); }
  const chunk = (t, d) => { const len = Buffer.alloc(4); len.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]), crc = Buffer.alloc(4); crc.writeUInt32BE(zlib.crc32(td)); return Buffer.concat([len, td, crc]); };
  const ih = Buffer.alloc(13); ih.writeUInt32BE(w, 0); ih.writeUInt32BE(h, 4); ih[8] = 8; ih[9] = 2; return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ih), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]); }
const avatar = (c1, c2) => png(240, 240, (x, y) => Math.hypot(x - 120, y - 96) < 46 || (y > 150 && Math.hypot(x - 120, y - 250) < 100) ? c2 : c1);
const dataUrl = b => 'data:image/png;base64,' + b.toString('base64');
const SECRETS = []; const secret = s => (SECRETS.push(s), s);
const apps = [], want = k => !process.env.ONLY || process.env.ONLY.split(',').includes(k); /* ONLY=dm,group,chan runs just those parts */

(async () => {
  /* ---------- the server ---------- */
  const { privateKey } = await crypto.webcrypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
  const TOKEN_KEY = JSON.stringify(await crypto.webcrypto.subtle.exportKey('jwk', privateKey));
  const mf = new Miniflare({ modules: true, modulesRoot: path.resolve(WT), modulesRules: [{ type: 'ESModule', include: ['**/*.js'] }], scriptPath: WT + '/backend/token-server/src/index.js', compatibilityDate: '2024-11-01', host: '127.0.0.1', port: 0,
    d1Databases: ['DB'], r2Buckets: ['FILES'], durableObjects: { CALLBOX: 'CallBox' } /* the app listens for calls (bh-calls) */, bindings: { TOKEN_KEY, DEV_AUTH: '1', FIREBASE_PROJECT: 'compass-b7b11', ADMIN_EMAILS: 'admin@example.com' } });
  const base = String(await mf.ready).replace(/\/$/, ''), db = await mf.getD1Database('DB'), R2 = await mf.getR2Bucket('FILES');
  for (const st of fs.readFileSync(WT + '/backend/token-server/schema.sql', 'utf8').replace(/--.*$/gm, '').split(';').map(s => s.trim()).filter(Boolean)) await db.prepare(st).run();
  const call = async (as, p, { method, body } = {}) => { const r = await fetch(base + p, { method: method || (body ? 'POST' : 'GET'), headers: { authorization: 'Bearer dev:' + as, 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }); return { s: r.status, j: await r.json().catch(() => ({})) }; };
  const U = { alice: 'ua:alice@example.com', bob: 'ub:bob@example.com', cara: 'uc:cara@example.com' };
  for (const [h, as, name, c1, c2] of [['alice', U.alice, 'Alice Moreno', [44, 92, 160], [235, 210, 180]], ['bob', U.bob, 'Bob Okafor', [150, 60, 40], [250, 220, 190]], ['cara', U.cara, 'Cara Lin', [40, 120, 90], [245, 230, 210]]]) {
    await call(as, '/v1/me/handle', { body: { handle: h } }); await call(as, '/v1/me/profile', { method: 'PUT', body: { name } }); await call(as, '/v1/me/avatar', { body: { data: dataUrl(avatar(c1, c2)) } }); }
  for (const [a, b] of [['ua', 'ub'], ['ub', 'ua'], ['uc', 'ua']]) await db.prepare("INSERT INTO follows (follower, followee, at, state) VALUES (?, ?, ?, 'ok')").bind(a, b, Date.now()).run();

  /* ---------- app windows ---------- */
  async function open(who, cfgName) {
    const CFG = path.join(TMP, cfgName); fs.cpSync(process.env.COMPASS_CFG, CFG, { recursive: true, preserveTimestamps: true }); for (const d of fs.readdirSync(CFG)) fs.rmSync(CFG + '/' + d + '/live', { recursive: true, force: true });
    const app = await _electron.launch({ executablePath: EXE, args: ['--no-sandbox', W], cwd: W, env: { ...process.env, XDG_CONFIG_HOME: CFG } });
    const w = await app.firstWindow(), errs = []; w.on('pageerror', e => errs.push(e.message)); w.on('response', r => { if (r.status() >= 500) errs.push(r.status() + ': ' + r.request().method() + ' ' + r.url().slice(-90)); }); w.on('console', m => { if (m.type() === 'error' && !/ERR_|status of 40[0-9]/.test(m.text())) errs.push('console: ' + m.text()); });
    await w.setViewportSize({ width: 1500, height: 900 }); await sleep(6000);
    const [uid, email] = U[who].split(':');
    await w.evaluate(async ([base, uid, email, name]) => {
      UI.socApi = base;
      const t0 = Date.now(); window.__slow = []; /* slow server calls, printed at the end if anything failed */
      UI.tokTest = { json: async (m, p, b) => { const t = Date.now(), r = await fetch(base + p, { method: m, headers: { authorization: 'Bearer dev:' + uid + ':' + email, 'content-type': 'application/json' }, body: b == null ? undefined : typeof b === 'string' ? b : JSON.stringify(b) }); const j = await r.json().catch(() => ({})); if (Date.now() - t > 1500 || !r.ok) window.__slow.push([Math.round((t - t0) / 1000), m, p.slice(0, 70), Date.now() - t, r.status, r.ok ? '' : j.error]); return r.ok ? { ok: true, data: j } : { ok: false, error: j.error || 'HTTP ' + r.status }; } };
      UI.acct = { available: true, signedIn: true, uid, name, email }; UI.acctProfile = null; await profSync(); acctChip();
      /* the microphone: a real MediaStream (a warbling tone) instead of the sound card; the shell allows only the soundboard's window to use the real one */
      UI.micTest = async () => { const ac = new AudioContext(); await ac.resume().catch(() => { }); const o = ac.createOscillator(), g = ac.createGain(), lfo = ac.createOscillator(), lg = ac.createGain(), d = ac.createMediaStreamDestination(); o.frequency.value = 330; lfo.frequency.value = 3; lg.gain.value = .45; g.gain.value = .5; lfo.connect(lg).connect(g.gain); o.connect(g).connect(d); o.start(); lfo.start(); return d.stream; };
      /* downloads land here, so the test can check the bytes */
      window.claude = { use: async name => name === 'downloads' ? { save: async ({ filename, data }) => { window.__saved = { filename, bytes: Array.from(new Uint8Array(await data.arrayBuffer())) }; return { status: 'saved' }; } } : null };
    }, [base, uid, email, who]);
    const o = { app, w, errs, who }; apps.push(o); return o;
  }
  const go = (o, v) => o.w.evaluate(v => act('nav', { dataset: { view: v } }), v);
  /* polls a check in the page; a check that throws (an element not there yet) counts as not yet */
  const until = async (o, fn, arg, ms = 20000) => { const end = Date.now() + ms; for (;;) { try { if (await o.w.evaluate(fn, arg)) return true; } catch (e) { } if (Date.now() > end) return false; await sleep(250); } };
  const ev = (o, fn, arg) => o.w.evaluate(fn, arg);
  const tone = (o, t) => o.w.evaluate(t => act('pref-theme', { dataset: { k: t } }), t);
  const shots = [];
  const shot = async (o, name, both = true) => { if (!SHOTS) return; fs.mkdirSync(SHOTS, { recursive: true }); await sleep(350); await o.w.screenshot({ path: path.join(SHOTS, name + '-dark.png') }); shots.push(name + '-dark');
    if (both) { await tone(o, 'light'); await sleep(450); await o.w.screenshot({ path: path.join(SHOTS, name + '-light.png') }); shots.push(name + '-light'); await tone(o, 'dark'); await sleep(250); } };
  const msgFull = o => o.w.evaluate(() => { S.socFull = 'msg'; save(); socApplyLay(); socHeads(); msgPaint(); });
  const openChat = async (o, pred) => { await until(o, pred => msgM().chats.some(new Function('c', 'return ' + pred)), pred, 25000);
    return o.w.evaluate(pred => { const M = msgM(), c = M.chats.find(new Function('c', 'return ' + pred)); if (!c) return false; M.box = c.archived ? 'archived' : 'inbox'; msgOpenChat(c.id); return c.id; }, pred); };
  const texts = o => o.w.evaluate(() => [...document.querySelectorAll('#soc-mcb .mb .mb-t')].map(e => e.textContent));
  const bubble = (o, text) => o.w.evaluate(t => { const b = [...document.querySelectorAll('#soc-mcb .mb[data-id]')].find(x => (x.querySelector('.mb-t') || {}).textContent === t); return b ? b.dataset.id : null; }, text);
  const setup = async (o, pin) => { await go(o, 'social'); await until(o, () => !!document.querySelector('#msg-pin2'), null, 30000); await o.w.fill('#msg-pin', pin); await o.w.fill('#msg-pin2', pin); await o.w.click('[data-act="msg-setup"]'); return until(o, () => !!document.querySelector('#soc-ml .sm-search'), null, 40000); };

  const A = await open('alice', 'cfg-a'), B = await open('bob', 'cfg-b'), C = await open('cara', 'cfg-c');
  ok('three app windows have messages on (keys made in each)', await setup(A, '1234') && await setup(B, '5678') && await setup(C, '2468'));
  for (const o of [A, B, C]) await msgFull(o);

  if (want('dm')) {
  /* ---------- 1. replies, reactions ---------- */
  /* bh-msgui: New message is a small popover; it opens only from its button and never stays */
  const pop = () => A.w.evaluate(() => !!document.querySelector('#msg-newpop'));
  ok('new message: closed to start with; the list has no inline To field, pills or tabs', !(await pop()) && await A.w.evaluate(() => !document.querySelector('#soc-ml #msg-to, #soc-ml .sm-new, #soc-ml .sm-tabs, #soc-ml .sm-newb')));
  await A.w.click('#soc-mh [data-act="msg-new"]'); await until(A, () => !!document.querySelector('#msg-newpop'));
  ok('new message: a search field and New group, New channel and Join by link', await A.w.evaluate(() => { const p = document.querySelector('#msg-newpop'); return !!p.querySelector('input#msg-to') && ['New group', 'New channel', 'Join by link'].every(t => [...p.querySelectorAll('.mnp-a')].some(b => b.textContent.trim() === t)); }));
  await tone(A, 'dark'); await shot(A, 'new-message');
  await A.w.keyboard.press('Escape'); ok('new message: Esc closes it', !(await pop()));
  await A.w.click('#soc-mh [data-act="msg-new"]'); await A.w.click('#soc-ml .sm-search input'); ok('new message: a click outside closes it', !(await pop()));
  await A.w.click('#soc-mh [data-act="msg-new"]'); await A.w.click('#soc-mh [data-act="msg-tg-foldmenu"]'); ok('new message: switching filters closes it', !(await pop())); await A.w.keyboard.press('Escape');
  ok('new message: nothing about it is saved', await A.w.evaluate(() => !/newOpen|newpop/i.test(JSON.stringify(S)) && !/newpop/i.test(JSON.stringify(Object.assign({}, localStorage)))));
  await A.w.click('#soc-mh [data-act="msg-new"]'); await A.w.fill('#msg-to', 'bob'); await A.w.press('#msg-to', 'Enter');
  ok('alice: a DM with @bob opens', await until(A, () => !!document.querySelector('#soc-mtext') && /Bob/.test(document.querySelector('#soc-mch').textContent)));
  ok('new message: starting a chat closes it', !(await pop()));
  for (const t of [secret('The mix is at 92 bpm, does it drag?'), secret('Second take is uploading'), secret('Typo here: teh kick')]) { await A.w.click('#soc-mtext'); await A.w.keyboard.type(t); await A.w.keyboard.press('Enter'); await until(A, t => [...document.querySelectorAll('#soc-mcb .mb.me:not(.pend) .mb-t')].some(e => e.textContent === t), t); }
  await openChat(B, "c.kind === 'dm'");
  ok('bob: alice\'s messages decrypt in his app', await until(B, () => [...document.querySelectorAll('#soc-mcb .mb-t')].some(e => /92 bpm/.test(e.textContent))));
  const first = await bubble(B, 'The mix is at 92 bpm, does it drag?');
  await B.w.hover(`#soc-mcb .mb[data-id="${first}"] .mb-bub`); await B.w.click(`#soc-mcb .mb[data-id="${first}"] [data-act="msg-tg-reply"]`);
  ok('reply: the reply bar shows the quoted message', await until(B, () => /Reply to/.test((document.querySelector('#soc-mbar') || {}).textContent || '') && /92 bpm/.test(document.querySelector('#soc-mbar').textContent)));
  await B.w.click('#soc-mtext'); await B.w.keyboard.type(secret('A bit. Try 96 and tighten the hats')); await B.w.keyboard.press('Enter');
  ok('reply: alice gets it with the quote above it', await until(A, () => { const q = [...document.querySelectorAll('#soc-mcb .mb:not(.me) .mb-rq')].find(x => /92 bpm/.test(x.textContent)); return q && /Try 96/.test(q.closest('.mb').textContent); }, null, 25000));
  await A.w.evaluate(() => { document.querySelector('#soc-mcb').scrollTop = 0; }); await A.w.click('#soc-mcb .mb:not(.me) .mb-rq');
  ok('reply: tapping the quote jumps to the original (it flashes)', await until(A, id => !!document.querySelector(`#soc-mcb .mb.flash[data-id="${id}"]`), first, 5000));
  await B.w.hover(`#soc-mcb .mb[data-id="${first}"] .mb-bub`); await B.w.click(`#soc-mcb .mb[data-id="${first}"] [data-act="msg-tg-emo"]`);
  ok('reactions: the emoji bar opens', await until(B, () => document.querySelectorAll('#tg-emo button').length === 8));
  await B.w.click('#tg-emo button[aria-label="React 🔥"]');
  await B.w.evaluate(id => tgReact(msgM().open, id, '🎧'), first);
  ok('reactions: several per message, shown under it (bob\'s app)', await until(B, id => { const r = document.querySelector(`#soc-mcb .mb[data-id="${id}"] .mb-rx`); return r && r.querySelectorAll('.mb-rc.on').length === 2; }, first));
  ok('reactions: alice sees 🔥 1 and 🎧 1 under her message', await until(A, id => { const r = document.querySelector(`#soc-mcb .mb[data-id="${id}"] .mb-rx`); return r && /🔥1/.test(r.textContent.replace(/\s/g, '')) && /🎧1/.test(r.textContent.replace(/\s/g, '')); }, first, 25000));
  await A.w.click(`#soc-mcb .mb[data-id="${first}"] .mb-rc[data-e="🔥"]`);
  ok('reactions: tapping one adds hers (🔥 2)', await until(A, id => /🔥2/.test((document.querySelector(`#soc-mcb .mb[data-id="${id}"] .mb-rx`) || {}).textContent.replace(/\s/g, '')), first));
  await shot(A, 'reply-reactions');

  /* ---------- 2. edit, delete for me, delete for everyone ---------- */
  const typo = await bubble(A, 'Typo here: teh kick');
  await A.w.click(`#soc-mcb .mb[data-id="${typo}"] .mb-bub`, { button: 'right' });
  ok('edit: right-click a message for its menu (Reply, React, Copy, Forward, Pin, Edit, Delete…)', await until(A, () => ['Reply', 'React', 'Copy text', 'Forward…', 'Pin', 'Edit', 'Delete for me', 'Delete for everyone'].every(l => [...document.querySelectorAll('#ctx .ctx-i span')].some(s => s.textContent === l))));
  await A.w.click('#ctx .ctx-i[data-act="msg-tg-edit"]');
  ok('edit: the composer holds the text, with an Editing bar', await until(A, () => document.querySelector('#soc-mtext').value === 'Typo here: teh kick' && /Editing message/.test(document.querySelector('#soc-mbar').textContent)));
  await A.w.fill('#soc-mtext', secret('Fixed here: the kick')); await A.w.press('#soc-mtext', 'Enter');
  ok('edit: bob sees the new text, labelled edited', await until(B, id => { const b = document.querySelector(`#soc-mcb .mb[data-id="${id}"]`); return b && /Fixed here: the kick/.test(b.textContent) && !!b.querySelector('.mb-ed'); }, typo, 25000));
  const second = await bubble(B, 'Second take is uploading');
  await B.w.evaluate(id => tgDelete(msgM().open, id, false), second);
  ok('delete for me: gone in bob\'s app', await until(B, id => !document.querySelector(`#soc-mcb .mb[data-id="${id}"]`), second));
  await sleep(1500); ok('delete for me: still there for alice', await A.w.evaluate(id => !!document.querySelector(`#soc-mcb .mb[data-id="${id}"] .mb-t`), second));
  await A.w.click(`#soc-mcb .mb[data-id="${second}"] .mb-bub`, { button: 'right' }); await A.w.click('#ctx .ctx-i[data-act="msg-tg-delete"]');
  ok('delete for everyone: it asks first', await until(A, () => /Delete for everyone/.test((document.querySelector('#modal') || {}).textContent || '')));
  await A.w.click('#modal [data-act="confirm-ok"]');
  ok('delete for everyone: "Message deleted" for alice', await until(A, id => /Message deleted/.test((document.querySelector(`#soc-mcb .mb[data-id="${id}"]`) || {}).textContent || ''), second));

  /* ---------- 3. pinned messages ---------- */
  await B.w.click(`#soc-mcb .mb[data-id="${first}"] .mb-bub`, { button: 'right' }); await B.w.click('#ctx .ctx-i[data-act="msg-tg-pin"]');
  ok('pins: bob pins a message; the pin bar shows it', await until(B, () => /Pinned message/.test((document.querySelector('#soc-mpinb') || {}).textContent || '') && /92 bpm/.test(document.querySelector('#soc-mpinb').textContent)));
  ok('pins: alice gets the pin bar too', await until(A, () => /92 bpm/.test((document.querySelector('#soc-mpinb') || {}).textContent || ''), null, 25000));
  await A.w.evaluate(() => { document.querySelector('#soc-mcb').scrollTop = 0; }); await A.w.click('#soc-mpinb .mc-pinb');
  ok('pins: tapping the bar jumps to the message', await until(A, id => !!document.querySelector(`#soc-mcb .mb.flash[data-id="${id}"]`), first, 5000));
  await shot(A, 'pinned-message');

  /* ---------- 4. voice messages ---------- */
  await A.w.hover('#soc-mmic'); await A.w.mouse.down(); await sleep(700);
  ok('voice: holding the microphone records (red dot, timer)', await until(A, () => !!document.querySelector('#soc-mbar .mc-rec') && document.querySelector('#soc-mmic').classList.contains('rec'), null, 5000));
  await shot(A, 'voice-recording', false); await sleep(1700); await A.w.mouse.up();
  ok('voice: letting go sends it (encrypted), with its waveform', await until(A, () => { const v = document.querySelector('#soc-mcb .mb.me:not(.pend) .mb-voice'); return v && v.querySelectorAll('.mb-vw i').length === 48; }, null, 30000));
  const vrow = await db.prepare("SELECT key, size FROM msg_blobs ORDER BY created DESC LIMIT 1").first(), vblob = Buffer.from(await (await R2.get(vrow.key)).arrayBuffer());
  ok('voice: the server holds only ciphertext (no WebM header)', vblob.length > 1000 && !vblob.subarray(0, 64).includes(Buffer.from([0x1a, 0x45, 0xdf, 0xa3])) && !/webm|Opus/i.test(vblob.toString('latin1')));
  ok('voice: bob gets the voice message', await until(B, () => !!document.querySelector('#soc-mcb .mb:not(.me) .mb-voice'), null, 25000));
  await B.w.click('#soc-mcb .mb:not(.me) .mb-voice [data-act="msg-tg-vplay"]');
  ok('voice: it decrypts and plays in bob\'s app (about 2 seconds of Opus)', await until(B, () => !MA.a.paused && MA.a.currentTime > 0 && /^blob:/.test(MA.a.src), null, 15000));
  const vmeta = await B.w.evaluate(() => { for (const p of msgM().plain.values()) if (p && p.voice) return { dur: p.voice.dur, type: p.voice.type, wave: p.voice.wave.length }; });
  ok('voice: Opus in WebM, its length and waveform travel inside the message', vmeta && /^audio\/webm/.test(vmeta.type) && vmeta.dur > 1.5 && vmeta.dur < 4 && vmeta.wave === 48, vmeta);
  await B.w.click('#soc-mcb .mb-voice .mb-vs');
  ok('voice: playback speed 1.5×', await B.w.evaluate(() => MA.a.playbackRate === 1.5 && document.querySelector('.mb-vs').textContent === '1.5×'));
  await B.w.click('#soc-mcb .mb-voice .mb-vs'); ok('voice: then 2×', await B.w.evaluate(() => MA.a.playbackRate === 2)); await B.w.click('#soc-mcb .mb-voice .mb-vs'); ok('voice: and back to 1×', await B.w.evaluate(() => MA.a.playbackRate === 1));
  await shot(B, 'voice-message'); await B.w.evaluate(() => MA.a.pause());

  /* ---------- 5. any file ---------- */
  const zip = Buffer.concat([Buffer.from('PK\x03\x04', 'latin1'), crypto.randomBytes(180000)]), zipPath = path.join(TMP, 'Beat tape stems.zip'); fs.writeFileSync(zipPath, zip);
  const [fc] = await Promise.all([A.w.waitForEvent('filechooser', { timeout: 5000 }).catch(() => null), A.w.click('[data-act="msg-pic"]')]); if (fc) await fc.setFiles(zipPath);
  ok('files: any file waits in the composer with its name', await until(A, () => /Beat tape stems\.zip/.test((document.querySelector('#soc-mpic') || {}).textContent || '')));
  await A.w.click('#soc-mtext'); await A.w.keyboard.type(secret('Stems attached')); await A.w.keyboard.press('Enter');
  ok('files: bob sees the file, its name and size', await until(B, () => { const f = document.querySelector('#soc-mcb .mb:not(.me) .mb-file'); return f && /Beat tape stems\.zip/.test(f.textContent) && /176 KB|0\.2 MB|175 KB/.test(f.textContent); }, null, 25000));
  await B.w.click('#soc-mcb .mb:not(.me) .mb-file [data-act="msg-tg-fsave"]');
  ok('files: Download decrypts it byte for byte', await until(B, () => !!window.__saved) && await B.w.evaluate(n => window.__saved.filename === 'Beat tape stems.zip' && window.__saved.bytes.length === n, zip.length) && Buffer.from(await B.w.evaluate(() => window.__saved.bytes)).equals(zip));
  await shot(B, 'file-message');

  /* ---------- 6. Saved Messages and 1. forwards ---------- */
  await B.w.click(`#soc-mcb .mb[data-id="${first}"] .mb-bub`, { button: 'right' }); await B.w.click('#ctx .ctx-i[data-act="msg-tg-fwd"]');
  ok('forward: a window lists his chats, Saved Messages first', await until(B, () => /Forward to/.test(document.querySelector('#modal').textContent) && /Saved Messages/.test(document.querySelector('#modal .tg-pick').textContent)));
  await shot(B, 'forward-window', false);
  await B.w.check('#modal [data-fwd="@self"]'); await B.w.click('#modal [data-act="msg-tg-fwdgo"]');
  await until(B, () => msgM().chats.some(c => c.kind === 'self'), null, 15000); await openChat(B, "c.kind === 'self'");
  ok('forward: in Saved Messages, "Forwarded from @alice"', await until(B, () => /Forwarded from @alice/.test((document.querySelector('#soc-mcb .mb-fw') || {}).textContent || '') && /92 bpm/.test(document.querySelector('#soc-mcb').textContent), null, 20000));
  await B.w.click('#soc-mtext'); await B.w.keyboard.type(secret('Note: buy new hi-hat samples')); await B.w.keyboard.press('Enter');
  ok('saved: a note to himself', await until(B, () => [...document.querySelectorAll('#soc-mcb .mb-t')].some(e => /hi-hat samples/.test(e.textContent))));
  ok('saved: the header says Saved Messages, only you', await B.w.evaluate(() => /Saved Messages/.test(document.querySelector('#soc-mch').textContent) && /Only you/.test(document.querySelector('#soc-mch').textContent)));
  await shot(B, 'saved-messages');
  await A.w.evaluate(() => act('msg-tg-fwdset', { dataset: {} }));
  ok('forward: alice hides her name on forwards (setting)', await until(A, () => msgM().fwdNobody === true, null, 8000));
  await A.w.click('#soc-mtext'); await A.w.keyboard.type(secret('Do not tell anyone this is mine')); await A.w.keyboard.press('Enter');
  await openChat(B, "c.kind === 'dm'"); const hid = await (async () => { await until(B, () => [...document.querySelectorAll('#soc-mcb .mb-t')].some(e => /Do not tell/.test(e.textContent)), null, 25000); return bubble(B, 'Do not tell anyone this is mine'); })();
  const selfId = await B.w.evaluate(() => msgM().chats.find(c => c.kind === 'self').id);
  await B.w.evaluate(([id, s]) => tgForward(msgM().open, id, [s]), [hid, selfId]); await openChat(B, "c.kind === 'self'");
  ok('forward: her later message forwards as just "Forwarded"', await until(B, () => [...document.querySelectorAll('#soc-mcb .mb')].some(b => /Do not tell/.test(b.textContent) && /^\s*Forwarded\s*$/.test((b.querySelector('.mb-fw') || {}).textContent || '')), null, 20000));
  await A.w.evaluate(() => act('msg-tg-fwdset', { dataset: {} }));

  /* ---------- 7. folders, pinned and archived chats ---------- */
  const pickFold = async k => { await A.w.click('#soc-mh [data-act="msg-tg-foldmenu"]'); await until(A, () => !!document.querySelector('#ctx')); await A.w.click(`#ctx [data-act="msg-tg-folder"][data-k="${k}"]`); }; /* owner: the folders are one sorting key with a menu */
  await A.w.click('#soc-mh [data-act="msg-tg-foldmenu"]'); await until(A, () => !!document.querySelector('#ctx'));
  ok('folders: one sorting key; its menu has All, Personal, Groups, Channels, Unread and New folder', await A.w.evaluate(() => ['All', 'Personal', 'Groups', 'Channels', 'Unread'].every(l => [...document.querySelectorAll('#ctx [data-act="msg-tg-folder"]')].some(b => b.textContent.startsWith(l))) && !!document.querySelector('#ctx [data-act="msg-tg-newfolder"]') && document.querySelectorAll('#soc-ml .sm-folds [data-act="msg-tg-folder"]').length === 0));
  await A.w.keyboard.press('Escape');
  await A.w.click('#soc-mh [data-act="msg-tg-foldmenu"]'); await until(A, () => !!document.querySelector('#ctx')); await A.w.click('#ctx [data-act="msg-tg-saved"]'); await until(A, () => msgM().chats.some(c => c.kind === 'self'));
  await A.w.click('#soc-mtext'); await A.w.keyboard.type(secret('Alice notes: master by Friday')); await A.w.keyboard.press('Enter'); await sleep(800);
  await A.w.click('#soc-mh [data-act="msg-tg-foldmenu"]'); await until(A, () => !!document.querySelector('#ctx')); await A.w.click('#ctx [data-act="msg-tg-newfolder"]'); await until(A, () => !!document.querySelector('#tg-fname'));
  await A.w.fill('#tg-fname', secret('Studio crew')); const dmA = await A.w.evaluate(() => msgM().chats.find(c => c.kind === 'dm').id); await A.w.check(`#modal [data-fchat="${dmA}"]`);
  await shot(A, 'folder-window', false); await A.w.click('#modal [data-act="msg-tg-foldsave"]');
  ok('folders: a custom folder shows only its chats', await until(A, () => { const on = document.querySelector('#soc-mh .sm-fsort'); return on && /Studio crew/.test(on.textContent) && document.querySelectorAll('#soc-ml .sm-row').length === 1; }));
  ok('folders: saved encrypted on the server (no folder name, no chat ids)', await (async () => { await sleep(800); const r = await db.prepare("SELECT blob FROM msg_prefs WHERE uid = 'ua'").first(); return r && r.blob.length > 40 && !r.blob.includes('Studio') && !Buffer.from(r.blob, 'base64').toString('latin1').includes('Studio'); })());
  await pickFold('personal'); ok('folders: Personal has the DM and Saved Messages', await until(A, () => document.querySelectorAll('#soc-ml .sm-row').length === 2));
  await pickFold('all');
  await A.w.click(`#soc-ml .sm-row[data-k="${dmA}"]`, { button: 'right' }); await A.w.click('#ctx .ctx-i[data-act="msg-tg-cpin"]');
  ok('chat list: pin a chat to the top', await until(A, id => document.querySelector('#soc-ml .sm-row').dataset.k === id && !!document.querySelector(`#soc-ml .sm-row[data-k="${id}"] .sm-pinned`), dmA));
  const selfA = await A.w.evaluate(() => msgM().chats.find(c => c.kind === 'self').id);
  await A.w.click(`#soc-ml .sm-row[data-k="${selfA}"]`, { button: 'right' }); await A.w.click('#ctx .ctx-i[data-act="msg-tg-carch"]');
  ok('chat list: archive a chat; it leaves the list', await until(A, id => !document.querySelector(`#soc-ml .sm-row[data-k="${id}"]`), selfA)); await A.w.click('#soc-mh [data-act="msg-tg-foldmenu"]'); ok('chat list: the filter menu counts the archive', await until(A, () => /\(1\)/.test((document.querySelector('#ctx [data-act="msg-tg-archbox"]') || {}).textContent || ''))); await A.w.click('#ctx [data-act="msg-tg-archbox"]'); ok('chat list: Archived chats lists it', await until(A, id => !!document.querySelector(`#soc-ml .sm-row[data-k="${id}"]`), selfA));
  await shot(A, 'archived-chats');
  await A.w.click('#soc-ml [data-act="msg-tg-unarch"]'); await A.w.evaluate(id => tgPrefs(id, { archived: false }), selfA);
  await pickFold('all'); await shot(A, 'folders-pinned');
  /* bh-msgui: the hover ⋯ menu and the right-click menu, the unread count and the online dot */
  await A.w.evaluate(() => { UI.msgPres = { bob: { at: Date.now() + 6e5, on: true } }; msgPaintRows(); });
  ok('list: the green online dot sits on the avatar where activity is shared', await A.w.evaluate(() => !!document.querySelector('#soc-ml .sm-row .sm-on')));
  await A.w.hover('#soc-ml .sm-rw'); await A.w.click('#soc-ml .sm-rw .sm-more'); await until(A, () => !!document.querySelector('#ctx'));
  ok('list: the ⋯ menu has Pin or Unpin, Mute and Delete', await A.w.evaluate(() => { const t = [...document.querySelectorAll('#ctx .ctx-i')].map(b => b.textContent.trim()); return /^(Pin|Unpin)$/.test(t[0]) && /^(Mute|Unmute)$/.test(t[1]) && t.includes('Delete'); }));
  await shot(A, 'list-more-menu', false); await A.w.keyboard.press('Escape'); await A.w.click('#soc-ml .sm-row', { button: 'right' }); await until(A, () => !!document.querySelector('#ctx'));
  ok('list: a right-click opens the same menu', await A.w.evaluate(() => { const t = [...document.querySelectorAll('#ctx .ctx-i')].map(b => b.textContent.trim()); return /^(Pin|Unpin)$/.test(t[0]) && /^(Mute|Unmute)$/.test(t[1]) && t.includes('Delete'); }));
  await A.w.keyboard.press('Escape'); await A.w.hover('#soc-ml .sm-rw'); await shot(A, 'list-online-hover'); await A.w.evaluate(() => { UI.msgPres = {}; msgPaintRows(); });
  ok('list: the search field filters by name and preview', await (async () => { await A.w.fill('#msg-lq', 'zzzz-nothing'); const none = await until(A, () => !document.querySelector('#soc-ml .sm-row') && /No chats match/.test(document.querySelector('#soc-ml').textContent)); await A.w.fill('#msg-lq', ''); return none && await until(A, () => !!document.querySelector('#soc-ml .sm-row')); })());

  }
  if (want('group')) {
  /* ---------- 9. a group: invite link with a card, joining, admins, photo, description, ban; 10. a poll; 11. disappearing ---------- */
  await A.w.click('#soc-mh [data-act="msg-new"]'); await A.w.evaluate(() => act('msg-new', { dataset: { k: 'group' } }));
  await A.w.evaluate(() => { const real = UI.tokTest.json, t0 = Date.now(); window.__log = []; UI.tokTest.json = async (m, p, b) => { const t = Date.now(), r = await real(m, p, b); window.__log.push([t - t0, m, p.slice(0, 60), Date.now() - t, r.ok ? 'ok' : r.error]); return r; }; });
  await A.w.fill('#msg-gname', secret('Beat tape crew')); await A.w.fill('#msg-to', '@bob'); await A.w.click('[data-act="msg-mkgroup"]');
  ok('group: made', await until(A, () => /Beat tape crew/.test((document.querySelector('#soc-mch') || {}).textContent || ''), null, 40000), await A.w.evaluate(() => ({ open: msgM().open, log: window.__log.filter(x => !/chats\?box|unread|notif/.test(x[2])) })));
  const grp = await A.w.evaluate(() => msgM().open);
  await A.w.click('#soc-mch .mc-who'); ok('group info: opens from the header', await until(A, () => /Invite links/.test((document.querySelector('#modal') || {}).textContent || '') && /Members/.test(document.querySelector('#modal').textContent)));
  await A.w.fill('#tg-iabout', secret('Mixing notes and stems only')); await A.w.click('#modal [data-act="msg-tg-isave"]');
  const gpic = path.join(TMP, 'group.png'); fs.writeFileSync(gpic, png(320, 320, (x, y) => [30 + (x >> 2), 60, 140 + (y >> 2)]));
  const [fc2] = await Promise.all([A.w.waitForEvent('filechooser', { timeout: 5000 }).catch(() => null), A.w.click('#modal [data-act="msg-tg-iphoto"]')]); if (fc2) await fc2.setFiles(gpic);
  ok('group photo: set (encrypted, its key in the meta message)', await until(A, () => /background-image/.test(document.querySelector('#modal .tgm-av .po-av').getAttribute('style') || ''), null, 15000));
  await A.w.click('#modal [data-act="msg-tg-invmake"][data-k$="|86400000"]');
  ok('invite link: made (expires in a day), with its key after #', await until(A, () => /compass:join\//.test(document.querySelector('#modal .tg-invs').textContent) && /expires/.test(document.querySelector('#modal .tg-invs').textContent)));
  const link = await A.w.evaluate(() => { const M = msgM(), code = Object.keys(M.ikeys)[0]; return tgLink(code, M.ikeys[code]); });
  await shot(A, 'group-info');
  await A.w.evaluate(() => closeModal());
  await C.w.click('#soc-mh [data-act="msg-new"]'); await C.w.click('[data-act="msg-tg-join"]'); await C.w.fill('#tg-jq', link); await C.w.click('#modal [data-act="msg-tg-jlook"]');
  ok('join: the card shows the group\'s name, decrypted with the key in the link', await until(C, () => /Beat tape crew/.test((document.querySelector('#modal .tg-card') || {}).textContent || '') && /2 members/.test(document.querySelector('#modal .tg-card').textContent)));
  await shot(C, 'join-card');
  await C.w.click('#modal [data-act="msg-tg-jgo"]');
  ok('join: cara is in, the group is in her chats under its name', await until(C, () => /Beat tape crew/.test(document.querySelector('#soc-mch').textContent)));
  ok("join: alice's app sends the group's details again for the newcomer (description, photo)", await until(C, g => !!msgM().meta[g] && /Mixing notes/.test(msgM().meta[g].about) && !!msgM().meta[g].photo, grp, 40000));
  ok('group photo: cara sees it', await until(C, () => /background-image/.test((document.querySelector('#soc-mch .po-av') || {}).getAttribute && document.querySelector('#soc-mch .po-av').getAttribute('style') || ''), null, 20000));
  await openChat(A, `c.id === '${grp}'`); await A.w.click('#soc-mtext'); await A.w.keyboard.type(secret('Welcome Cara, plan for the drop below')); await A.w.keyboard.press('Enter');
  ok('group: cara reads what is sent after she joined', await until(C, () => [...document.querySelectorAll('#soc-mcb .mb-t')].some(e => /Welcome Cara/.test(e.textContent)), null, 25000));
  await A.w.click('[data-act="msg-tg-poll"]'); await until(A, () => !!document.querySelector('#tg-pq'));
  await A.w.fill('#tg-pq', secret('Which mix goes out Friday?')); const po = await A.w.$$('#modal [data-popt]'); await po[0].fill('Mix A (warm)'); await po[1].fill('Mix B (bright)'); await A.w.click('#modal [data-act="msg-tg-popadd"]'); await (await A.w.$$('#modal [data-popt]'))[2].fill('Mix C (loud)');
  await shot(A, 'poll-window', false); await A.w.click('#modal [data-act="msg-tg-pollgo"]');
  ok('poll: sent', await until(A, () => /Which mix goes out Friday/.test((document.querySelector('#soc-mcb .mb-poll') || {}).textContent || '')));
  await until(C, () => !!document.querySelector('#soc-mcb .mb-poll'), null, 25000); await C.w.click('#soc-mcb .mb-poll .mb-po[data-i="1"]');
  await openChat(B, `c.id === '${grp}'`); await until(B, () => !!document.querySelector('#soc-mcb .mb-poll'), null, 25000); await B.w.click('#soc-mcb .mb-poll .mb-po[data-i="1"]');
  ok('poll: bob and cara vote; alice sees 2 votes, 100% for Mix B', await until(A, () => { const p = document.querySelector('#soc-mcb .mb-poll'); return p && /2 votes/.test(p.textContent) && /100%/.test(p.querySelector('.mb-po[data-i="1"]').textContent); }, null, 25000));
  await shot(A, 'poll-results');
  await A.w.evaluate(g => tgTtl(g, 864e5), grp);
  ok('disappearing: 1 day; the header and the chat say so', await until(A, () => /1 day/.test(document.querySelector('#soc-mch .mc-ttl').textContent) && /disappear 1 day/.test(document.querySelector('#soc-mcb').textContent)));
  await A.w.click('#soc-mtext'); await A.w.keyboard.type(secret('This one vanishes tomorrow')); await A.w.keyboard.press('Enter'); await sleep(1500);
  { const r = await db.prepare("SELECT at, expires FROM messages WHERE chat_id = ? AND kind = 'msg' ORDER BY seq DESC LIMIT 1").bind(grp).first(); ok('disappearing: the server will delete it after a day', r && r.expires === r.at + 864e5, r); }
  ok('disappearing: bob sees the timer on it', await until(B, () => [...document.querySelectorAll('#soc-mcb .mb')].some(b => /vanishes tomorrow/.test(b.textContent) && /Disappears/.test(b.querySelector('.mb-meta i[title]') ? b.querySelector('.mb-meta i[title^="Disappears"]').title : '')), null, 25000));
  await shot(A, 'disappearing');
  await A.w.evaluate(g => tgMemberAct(g, 'admin', 'bob'), grp);
  ok('roles: alice makes bob an admin', await until(B, g => (msgM().chats.find(c => c.id === g) || {}).role === 'admin', grp, 30000));
  await B.w.evaluate(g => { msgM().open = g; act('msg-tg-info', { dataset: { k: g } }); }, grp);
  ok('roles: bob (admin) sees invite links and member tools', await until(B, () => /Invite links/.test((document.querySelector('#modal') || {}).textContent || '') && !!document.querySelector('#modal [data-act="msg-tg-mmenu"]')));
  await B.w.evaluate(() => closeModal()); await B.w.evaluate(g => { tgMemberAct(g, 'ban', 'cara'); }, grp); await until(B, () => /Ban @cara/.test((document.querySelector('#modal') || {}).textContent || '')); await B.w.click('#modal [data-act="confirm-ok"]');
  ok('ban: bob bans cara; she is out', await until(B, g => !(msgM().chats.find(c => c.id === g).members || []).some(m => m.handle === 'cara'), grp, 20000));
  await C.w.evaluate(() => act('msg-tg-join', { dataset: {} })); await C.w.fill('#tg-jq', link); await C.w.click('#modal [data-act="msg-tg-jlook"]'); await until(C, () => !!document.querySelector('#modal .tg-card')); await C.w.click('#modal [data-act="msg-tg-jgo"]');
  ok("ban: cara can't come back with the link", await until(C, () => /removed you/.test((document.querySelector('#modal .soc-err') || {}).textContent || '')));
  await C.w.evaluate(() => closeModal());

  }
  if (want('chan')) {
  /* ---------- 8. channels: public (not end-to-end encrypted, labelled) and private ---------- */
  await A.w.evaluate(() => act('msg-tg-newchan', { dataset: {} })); await A.w.fill('#tg-cname', 'Alice Drops'); await A.w.fill('#tg-cabout', 'New beats every Friday');
  await A.w.click('#modal [data-act="msg-tg-chanpub"][data-k="1"]'); await A.w.fill('#tg-chandle', 'alicedrops');
  ok('channel: choosing Public warns it is not end-to-end encrypted', await A.w.evaluate(() => /not end-to-end encrypted/.test(document.querySelector('#modal .tg-warn').textContent)));
  await shot(A, 'new-public-channel', false); await A.w.click('#modal [data-act="msg-tg-mkchan"]');
  ok('channel: made; the header says "Public channel, not end-to-end encrypted"', await until(A, () => /Public channel, not end-to-end encrypted/.test((document.querySelector('#soc-mch .mc-pub') || {}).textContent || '') && /@alicedrops/.test(document.querySelector('#soc-mch').textContent)));
  await A.w.click('#soc-mtext'); await A.w.keyboard.type('Friday drop: Night Drive is out'); await A.w.keyboard.press('Enter');
  ok('channel: the owner posts', await until(A, () => [...document.querySelectorAll('#soc-mcb .mb-t')].some(e => /Night Drive/.test(e.textContent))));
  for (const o of [B, C]) { await o.w.evaluate(() => act('msg-tg-join', { dataset: {} })); await o.w.fill('#tg-jq', '@alicedrops'); await o.w.click('#modal [data-act="msg-tg-jlook"]'); }
  ok('channel: found by @handle; the card warns it is not encrypted', await until(B, () => /Alice Drops/.test((document.querySelector('#modal .tg-card') || {}).textContent || '') && /Not end-to-end encrypted/.test(document.querySelector('#modal .tg-card').textContent)));
  await shot(B, 'channel-card', false);
  for (const o of [B, C]) { await until(o, () => !!document.querySelector('#modal [data-act="msg-tg-jgo"]')); await o.w.click('#modal [data-act="msg-tg-jgo"]'); }
  ok('channel: subscribers see the post (history: it was never encrypted)', await until(B, () => [...document.querySelectorAll('#soc-mcb .mb-t')].some(e => /Night Drive/.test(e.textContent)), null, 20000) && await until(C, () => [...document.querySelectorAll('#soc-mcb .mb-t')].some(e => /Night Drive/.test(e.textContent)), null, 20000));
  ok("channel: subscribers can't post (Mute and Leave instead of the composer); the label shows for them too", await B.w.evaluate(() => !!document.querySelector('#soc-mc .mc-sub') && document.querySelector('#soc-mc .mc-in').classList.contains('off') && !!document.querySelector('#soc-mch .mc-pub')));
  const post = await bubble(B, 'Friday drop: Night Drive is out'); await B.w.evaluate(id => tgReact(msgM().open, id, '🔥'), post); await C.w.evaluate(id => tgReact(msgM().open, id, '🔥'), post);
  ok('channel: subscribers react; alice sees 🔥 2 and 2 views', await until(A, id => { const b = document.querySelector(`#soc-mcb .mb[data-id="${id}"]`); return b && /🔥2/.test(b.textContent.replace(/\s/g, '')) && b.querySelector('.mb-meta i[title$="views"]') && /2 views/.test(b.querySelector('.mb-meta i[title$="views"]').title); }, post, 30000));
  ok('channel: the server can read a public channel (as labelled)', /Night Drive/.test((await db.prepare("SELECT ciphertext FROM messages m JOIN chats c ON c.id = m.chat_id WHERE c.public = 1 AND m.kind = 'msg'").all()).results.map(r => Buffer.from(r.ciphertext, 'base64url').toString()).join(' ')));
  await shot(A, 'channel-public-admin'); await shot(B, 'channel-public-subscriber');
  await A.w.evaluate(() => act('msg-tg-newchan', { dataset: {} })); await A.w.fill('#tg-cname', secret('Alice Close Friends')); await A.w.click('#modal [data-act="msg-tg-mkchan"]');
  ok('private channel: made, end-to-end encrypted (no public label)', await until(A, () => /Private channel/.test(document.querySelector('#soc-mch').textContent) && !document.querySelector('#soc-mch .mc-pub')));
  const pch = await A.w.evaluate(() => msgM().open);
  await A.w.evaluate(async c => { msgM().open = c; await tgInviteMake(c, 0); }, pch); const plink = await A.w.evaluate(() => { const M = msgM(), code = Object.keys(M.ikeys).pop(); return tgLink(code, M.ikeys[code]); });
  await C.w.evaluate(() => act('msg-tg-join', { dataset: {} })); await C.w.fill('#tg-jq', plink); await C.w.click('#modal [data-act="msg-tg-jlook"]');
  ok('private channel: the link\'s card has its name (decrypted with the key in the link)', await until(C, () => /Alice Close Friends/.test((document.querySelector('#modal .tg-card') || {}).textContent || '') && /Private channel/.test(document.querySelector('#modal .tg-card').textContent)));
  await C.w.click('#modal [data-act="msg-tg-jgo"]'); await until(C, c => msgM().open === c, pch);
  await openChat(A, `c.id === '${pch}'`); await A.w.click('#soc-mtext'); await A.w.keyboard.type(secret('Unreleased snippet for close friends')); await A.w.keyboard.press('Enter');
  ok('private channel: cara decrypts the post', await until(C, () => [...document.querySelectorAll('#soc-mcb .mb-t')].some(e => /Unreleased snippet/.test(e.textContent)), null, 25000));
  await shot(C, 'channel-private');

  }
  if (want('dm')) {
  /* ---------- 12. search in a chat ---------- */
  await openChat(A, "c.kind === 'dm'"); await A.w.click('#soc-mch [data-act="msg-tg-search"]'); await A.w.fill('#tg-q', 'kick');
  ok('search: finds it in the decrypted messages, highlighted, "1 of 1"', await until(A, () => /1 of 1/.test(document.querySelector('#tg-qn').textContent) && /kick/i.test((document.querySelector('#soc-mcb mark') || {}).textContent || '')));
  await A.w.fill('#tg-q', 'zzznothing'); ok('search: says when nothing matches', await until(A, () => /No matches/.test(document.querySelector('#tg-qn').textContent)));
  await A.w.fill('#tg-q', '96'); await until(A, () => /1 of 1/.test(document.querySelector('#tg-qn').textContent)); await shot(A, 'search');
  ok('search: nothing is asked of the server for it', !(await db.prepare("SELECT 1 FROM msg_rate WHERE k LIKE '%search%'").first()));

  }
  /* ---------- the server never holds plaintext from an encrypted chat ---------- */
  { const dump = []; for (const t of ['messages', 'chats', 'chat_members', 'chat_pins', 'chat_invites', 'msg_hidden', 'msg_prefs', 'msg_blobs', 'message_keys']) dump.push(JSON.stringify((await db.prepare('SELECT * FROM ' + t).all()).results));
    for (const o of (await R2.list({ prefix: 'msg/' })).objects) dump.push(Buffer.from(await (await R2.get(o.key)).arrayBuffer()).toString('latin1'));
    const all = dump.join('\n'), found = SECRETS.filter(s => all.includes(s) || all.includes(Buffer.from(s).toString('base64url').slice(0, 16)) || all.includes(Buffer.from(s).toString('base64').slice(0, 16)));
    ok(`no plaintext on the server: none of the ${SECRETS.length} things written in encrypted chats is in D1 or R2`, !found.length && SECRETS.length >= (process.env.ONLY ? 1 : 15), found); }
  if (fails) for (const o of apps) console.log('slow or failed calls (' + o.who + '):', JSON.stringify(await o.w.evaluate(() => window.__slow).catch(() => null)));
  for (const o of apps) ok(`no page errors (${o.who})`, !o.errs.filter(x => !/\/sounds\/|ERR_FILE_NOT_FOUND|compassmusicplayer\.workers\.dev|\/v1\/artist\//.test(x)).length, o.errs);
  if (SHOTS) console.log('screenshots (' + shots.length + '): ' + shots.map(s => path.join(SHOTS, s + '.png')).join('\n  '));
  for (const o of apps) await o.app.close().catch(() => { });
  fs.rmSync(TMP, { recursive: true, force: true }); await mf.dispose();
  console.log(fails ? `\n${fails} of ${n} failed` : `\nall ${n} passed`); process.exit(fails ? 1 : 0);
})().catch(async e => { console.error(e); for (const o of apps) console.log('slow or failed calls (' + o.who + '):', JSON.stringify(await o.w.evaluate(() => window.__slow).catch(() => null))); for (const o of apps) await o.app.close().catch(() => { }); try { fs.rmSync(TMP, { recursive: true, force: true }); } catch (x) { } process.exit(2); });
