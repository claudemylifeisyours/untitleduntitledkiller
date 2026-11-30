// Source tags (bh-srctag) end to end in the real Electron app: two app windows signed in as alice and bob, each with UI.tokTest.json
// forwarding to one local Miniflare worker (the real backend/token-server/src/index.js with D1 and R2; DEV_AUTH tokens dev:<uid>:<email>).
// Bob (an artist) sends alice songs in a DM and a group and posts songs (a post, a reply, a thread); alice adds them to her library.
// Each song remembers who it came from (t.from: ids and a name, never the message's words); her own song gets no tag. The chip in
// All songs, its menu (right-click, chevron), the song menu header, Details; clicking it opens Messages at that message, highlighted,
// or the post or thread; duplicate / add to / move keep it, and the cloud list (libDoc) carries it; a deleted message, a chat you
// left and a deleted post say so and offer the profile; blocks either way keep the profile and chat closed; Remove tag, the web's
// clearSource, and the export comment. Screenshots 1500x900.
// Run (Linux): xvfb-run -a -s "-screen 0 1600x1000x24" node desktop/test/source-tag.e2e.js
// Env: COMPASS_CFG (an app data folder, copied for each window), SHOTS (folder for screenshots, optional), ELECTRON, PLAYWRIGHT.
// Build first: cd desktop && node make-page.js; backend/token-server needs node_modules (miniflare).
const { _electron } = require(process.env.PLAYWRIGHT || 'playwright'); const fs = require('fs'), zlib = require('zlib'), path = require('path'), os = require('os'), crypto = require('crypto');
const W = path.join(__dirname, '..'), WT = path.join(__dirname, '../..'), EXE = process.env.ELECTRON || path.join(W, 'node_modules/electron/dist/electron');
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'compass-srctag-')), SHOTS = process.env.SHOTS || '';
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
  const shot = async (o, name, both = true) => { if (!SHOTS) return; fs.mkdirSync(SHOTS, { recursive: true }); await o.w.evaluate(() => { try { NT.list.slice().forEach(n => ntClose(n.id)); } catch (e) { } $('#toast').classList.remove('show'); }).catch(() => { }); await sleep(350); /* no message cards or toasts over the picture */ await o.w.screenshot({ path: path.join(SHOTS, name + '-dark.png') }); shots.push(name + '-dark');
    if (both) { await tone(o, 'light'); await sleep(450); await o.w.screenshot({ path: path.join(SHOTS, name + '-light.png') }); shots.push(name + '-light'); await tone(o, 'dark'); await sleep(250); } };
  const msgFull = o => o.w.evaluate(() => { S.socFull = 'msg'; save(); socApplyLay(); socHeads(); msgPaint(); });
  const openChat = async (o, pred) => { await until(o, pred => msgM().chats.some(new Function('c', 'return ' + pred)), pred, 25000);
    return o.w.evaluate(pred => { const M = msgM(), c = M.chats.find(new Function('c', 'return ' + pred)); if (!c) return false; M.box = c.archived ? 'archived' : 'inbox'; msgOpenChat(c.id); return c.id; }, pred); };
  const texts = o => o.w.evaluate(() => [...document.querySelectorAll('#soc-mcb .mb .mb-t')].map(e => e.textContent));
  const bubble = (o, text) => o.w.evaluate(t => { const b = [...document.querySelectorAll('#soc-mcb .mb[data-id]')].find(x => (x.querySelector('.mb-t') || {}).textContent === t); return b ? b.dataset.id : null; }, text);
  const setup = async (o, pin) => { await go(o, 'social'); await until(o, () => !!document.querySelector('#msg-pin2'), null, 30000); await o.w.fill('#msg-pin', pin); await o.w.fill('#msg-pin2', pin); await o.w.click('[data-act="msg-setup"]'); return until(o, () => !!document.querySelector('#soc-ml .sm-search'), null, 40000); };


  /* bob is an artist (his chip reads his artist name); alice is the one who saves songs */
  await db.prepare("UPDATE profiles SET artist_on = 1, artist = 'Bob Okafor' WHERE uid = 'ub'").run();
  const A = await open('alice', 'cfg-a'), B = await open('bob', 'cfg-b');
  ok('two app windows have messages on (keys made in each)', await setup(A, '1234') && await setup(B, '5678'));
  for (const o of [A, B]) await msgFull(o);
  const wav = (name, hz, secs = 3) => { const rate = 22050, n = rate * secs, b = Buffer.alloc(44 + n * 2); b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVE', 8); b.write('fmt ', 12); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40);
    for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(Math.sin(i / rate * hz * 2 * Math.PI) * 8000), 44 + i * 2); const f = path.join(TMP, name); fs.writeFileSync(f, b); return f; };
  const attach = async (o, file) => { const [fc] = await Promise.all([o.w.waitForEvent('filechooser', { timeout: 5000 }).catch(() => null), o.w.click('[data-act="msg-pic"]')]); if (fc) await fc.setFiles(file); return !!fc && until(o, n => (document.querySelector('#soc-mpic .mc-file') || {}).textContent.includes(n), path.basename(file)); };
  const sendText = async (o, t) => { await o.w.click('#soc-mtext'); await o.w.keyboard.type(t); await o.w.keyboard.press('Enter'); };
  const audIn = (o, name) => o.w.evaluate(n => { const a = [...document.querySelectorAll('#soc-mcb .mb .mb-aud')].find(x => x.textContent.includes(n)); return a ? a.dataset.aud : null; }, name);
  const addToLib = async (o, name) => { const id = await audIn(o, name), n0 = await ev(o, () => S.tracks.length); /* the song's menu, then Add to your Library, in one go: the chat can redraw (and close the menu) while messages arrive */
    const shown = await ev(o, id => { const b = document.querySelector(`.mb-aud[data-aud="${id}"] [data-act="msg-amenu"]`); b.scrollIntoView({ block: 'center' }); b.click(); const it = document.querySelector('#ctx [data-act="msg-alib"]'); if (!it) return false; it.click(); return true; }, id);
    ok('add: the song\'s menu has Add to your Library (' + name + ')', shown); await until(o, n => S.tracks.length === n + 1, n0, 20000); return ev(o, () => S.tracks[S.tracks.length - 1]); };
  const lib = o => ev(o, () => { closeModal(); closeCtx(); { const e = $('#errpop'); if (e) e.remove(); } /* an error card from the step before would cover the rows for a few seconds */ S.view = 'library'; S.libTab = 'tracks'; S.songDir = ''; S.songView = 'list'; refresh(); });

  /* ---------- 1. a song bob sends alice in a DM ---------- */
  await B.w.click('#soc-mh [data-act="msg-new"]'); await B.w.fill('#msg-to', 'alice'); await B.w.press('#msg-to', 'Enter');
  await until(B, () => !!document.querySelector('#soc-mtext') && /alice/i.test(document.querySelector('#soc-mch').textContent));
  const germany = wav('germany 144bpm dminor.wav', 293);
  ok('dm: bob attaches a WAV', await attach(B, germany)); await sendText(B, secret('germany 144bpm dminor @trulytamed'));
  ok('dm: sent', await until(B, () => [...document.querySelectorAll('#soc-mcb .mb.me:not(.pend) .mb-aud b')].some(b => /germany/.test(b.textContent)), null, 30000));
  for (let i = 0; i < 24; i++) await sendText(B, secret('filler line ' + i + ' about the mix'));   /* so the song's message is far up the chat */
  const dmId = await openChat(A, "c.kind === 'dm'");
  ok('dm: alice gets the song', await until(A, () => [...document.querySelectorAll('#soc-mcb .mb:not(.me) .mb-aud b')].some(b => /germany/.test(b.textContent)), null, 30000));
  await until(A, () => /filler line 23/.test(document.querySelector('#soc-mcb').textContent), null, 30000);
  const t1 = await addToLib(A, 'germany');
  const songMsg = await ev(A, n => { const a = [...document.querySelectorAll('#soc-mcb .mb .mb-aud')].find(x => x.textContent.includes(n)); return a.closest('.mb').dataset.id; }, 'germany');
  ok('dm: Add to your Library tags the song with who sent it', t1.from && t1.from.kind === 'dm' && t1.from.handle === 'bob' && t1.from.uid === 'ub' && t1.from.chatId === dmId && t1.from.msgId === songMsg && t1.from.at > 0, t1.from);
  ok('dm: the tag holds ids and a name only (no message text, no keys)', Object.keys(t1.from).every(k => ['kind', 'uid', 'handle', 'artist', 'name', 'chatId', 'msgId', 'at'].includes(k)) && !/trulytamed|filler|key/i.test(JSON.stringify(t1.from)), t1.from);
  /* alice's own song, added from the same chat: never tagged */
  await sendText(A, 'here is mine'); ok('own: alice sends her own song', await attach(A, wav('my own beat.wav', 440, 2)));
  await A.w.click('[data-act="msg-send"]'); await until(A, () => [...document.querySelectorAll('#soc-mcb .mb.me:not(.pend) .mb-aud b')].some(b => /my own beat/.test(b.textContent)), null, 30000);
  const own = await addToLib(A, 'my own beat'); ok('own: a song you sent yourself gets no tag', own && own.from === undefined && /my own beat/.test(own.title), own && own.from);

  /* ---------- 2. the chip in All songs, its menu, the song menu, Details ---------- */
  await lib(A);
  ok('chip: in All songs, reading his artist name with his picture', await until(A, id => { const c = document.querySelector(`#list .row[data-id="${id}"] .src-chip`); return c && /Bob Okafor/.test(c.textContent) && /url\(/.test(c.querySelector('.src-av').getAttribute('style') || ''); }, t1.id, 20000),
    await ev(A, id => (document.querySelector(`#list .row[data-id="${id}"]`) || {}).outerHTML, t1.id));
  ok('chip: none on her own song', await ev(A, id => !document.querySelector(`#list .row[data-id="${id}"] .src-chip`), own.id));
  await ev(A, id => document.querySelector(`#list .row[data-id="${id}"]`).scrollIntoView({ block: 'center' }), t1.id); await shot(A, 'srctag-all-songs');
  await A.w.click(`#list .row[data-id="${t1.id}"] .src-chip .src-n`, { button: 'right' });
  ok('chip menu: right-click shows Go to the message, View profile, Message Bob Okafor, Remove tag', await until(A, () => ['Go to the message', 'View profile', 'Message Bob Okafor', 'Remove tag'].every(l => [...document.querySelectorAll('#ctx .ctx-i span')].some(s => s.textContent === l))));
  await shot(A, 'srctag-chip-menu', false); await ev(A, () => closeCtx());
  await A.w.click(`#list .row[data-id="${t1.id}"] .src-more`);
  ok('chip menu: the chevron opens the same menu', await until(A, () => [...document.querySelectorAll('#ctx .ctx-i span')].some(s => s.textContent === 'Message Bob Okafor'))); await ev(A, () => closeCtx());
  await A.w.click(`#list .row[data-id="${t1.id}"] .meta b`, { button: 'right' });
  ok('song menu: the tag is in its header, Remove tag near the end', await until(A, () => !!document.querySelector('#ctx .ctx-src .src-chip') && [...document.querySelectorAll('#ctx .ctx-i span')].some(s => s.textContent === 'Remove tag')));
  await ev(A, () => closeCtx());
  await ev(A, id => dsOpen(id), t1.id);
  ok('details: the tag shows under the song', await until(A, () => /Bob Okafor/.test((document.querySelector('#modal .ds-l .src-chip') || {}).textContent || '')));
  await sleep(900);
  await shot(A, 'srctag-details', false);

  /* ---------- 3. clicking the tag: Messages at that message, lit up ---------- */
  await ev(A, () => { const M = msgM(); M.open = null; msgPaint(); }); await lib(A);
  await A.w.click(`#list .row[data-id="${t1.id}"] .src-go`);
  ok('origin: Messages opens at the chat', await until(A, id => S.view === 'social' && msgM().open === id, dmId, 15000));
  ok('origin: scrolled to the message it came in and highlighted', await until(A, id => { const b = document.querySelector(`#soc-mcb .mb.src-hl[data-id="${id}"]`), box = document.querySelector('#soc-mcb'); if (!b) return false; const r = b.getBoundingClientRect(), q = box.getBoundingClientRect(); return r.top >= q.top - 4 && r.bottom <= q.bottom + 4; }, songMsg, 15000));
  ok('origin: it was out of sight before (the chat is long)', await ev(A, () => document.querySelector('#soc-mcb').scrollHeight > document.querySelector('#soc-mcb').clientHeight + 200));
  await shot(A, 'srctag-msg-origin', false);

  /* ---------- 4. the tag stays: duplicate, add to a project, move, the cloud list ---------- */
  const keep = await ev(A, async id => { const t = trk(id), proj = S.cols.filter(c => !isFolder(c) && !isMine(c) && !c.archived && !c.example); while (proj.length < 2) { const x = newProject('Extra ' + proj.length); S.cols.push(x); proj.push(x); } /* the shared fixture has one project: this needs two */ const [p1, p2] = proj; if (!p1 || !p2) return { err: 'no projects', n: proj.length };
    await dupTracks([id]); const copy = S.tracks[S.tracks.length - 1];
    S.view = 'library'; sendTracks([id], p1.id, false); S.view = 'collection'; S.colId = p1.id; sendTracks([id], p2.id, true); S.colId = p2.id; refresh(); await new Promise(r => setTimeout(r, 400));
    const doc = libDoc(), up = doc.tracks.find(x => x.id === id);
    return { copy: copy.from && copy.from.msgId === t.from.msgId && copy.id !== id, inP2: p2.tracks.includes(id) && !p1.tracks.includes(id), p2: p2.id, row: !!document.querySelector(`#list .row[data-id="${id}"] .src-chip`), cloud: !!(up && up.from && up.from.handle === 'bob' && up.from.msgId === t.from.msgId), copyId: copy.id }; }, t1.id);
  ok('keep: a duplicate keeps the tag', keep.copy, keep); ok('keep: moved between projects it is the same song, tag and all, shown in the tracklist', keep.inP2 && keep.row, keep);
  ok('keep: the cloud library list (libDoc) carries it, so the phone and web see it', keep.cloud, keep);

  /* ---------- 5. a group ---------- */
  await ev(B, () => msgGroup('Beat swap', '@alice')); await until(B, () => /Beat swap/.test(document.querySelector('#soc-mch').textContent || ''), null, 20000);
  ok('group: bob attaches a song in a group', await attach(B, wav('swap loop.wav', 350, 2))); await B.w.click('[data-act="msg-send"]');
  ok('group: sent', await until(B, () => [...document.querySelectorAll('#soc-mcb .mb.me:not(.pend) .mb-aud b')].some(b => /swap loop/.test(b.textContent)), null, 40000), await ev(B, () => document.querySelector('#soc-mcb').textContent.slice(-300)));
  await go(A, 'social'); await msgFull(A); await ev(A, () => msgRefresh(true)); await until(A, () => [...msgM().chats, ...msgM().reqs].some(c => c.kind === 'group'), null, 25000);
  const grpId = await ev(A, () => { const M = msgM(), c = [...M.chats, ...M.reqs].find(c => c.kind === 'group'); M.box = M.reqs.includes(c) ? 'requests' : 'inbox'; msgOpenChat(c.id); return c.id; });
  ok('group: alice gets it', await until(A, () => [...document.querySelectorAll('#soc-mcb .mb:not(.me) .mb-aud b')].some(b => /swap loop/.test(b.textContent)), null, 40000), await ev(A, () => ({ box: msgM().box, open: msgM().open, txt: (document.querySelector('#soc-mcb') || {}).textContent })));
  const tg = await addToLib(A, 'swap loop'); ok('group: tagged as a group song from @bob in that chat', tg.from && tg.from.kind === 'group' && tg.from.handle === 'bob' && tg.from.chatId === grpId, tg.from);

  /* ---------- 6. songs from the Feed: a post, a reply, a thread ---------- */
  const putSong = async (id, extra) => { const key = 'pub/songs/ub/' + crypto.randomBytes(12).toString('hex') + '.wav'; { const buf = fs.readFileSync(wav(id + '.wav', 500, 2)); await R2.put(key, buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.length)); }
    await db.prepare('INSERT INTO posts (id, uid, text, created, song, reply_to, thread_of, thread_n) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').bind(id, 'ub', extra.text || '', Date.now() - (extra.ago || 0), JSON.stringify({ key, type: 'audio/wav', size: 1000, title: extra.title, duration: 2 }), extra.reply || null, extra.thread || null, extra.n ?? null).run(); };
  await putSong('pRoot00000000001', { title: 'Night Drive', text: 'Night Drive, out now', ago: 5000 });
  await putSong('pReply0000000001', { title: 'Night Drive (alt)', text: 'the alt take', reply: 'pRoot00000000001' });
  await putSong('pThr000000000001', { title: 'Part one', text: 'thread 1/2', ago: 4000, thread: 'pThr000000000001', n: 0 }); await putSong('pThr000000000002', { title: 'Part two', text: 'thread 2/2', ago: 3000, thread: 'pThr000000000001', n: 1, reply: 'pThr000000000001' });
  const saveP = id => ev(A, async id => { const r = await srvJson('GET', '/v1/posts/' + id); if (!r.ok) return { err: r.error }; SB.known.set(id, r.data.post); await sbSave(id); const t = S.tracks.find(x => x.post && x.post.id === id); return t ? { id: t.id, from: t.from } : { err: 'not added' }; }, id);
  const tp = await saveP('pRoot00000000001'), tr = await saveP('pReply0000000001'), tt = await saveP('pThr000000000002');
  ok('feed: a song post saved to the library is tagged as a post by @bob', tp.from && tp.from.kind === 'post' && tp.from.postId === 'pRoot00000000001' && tp.from.handle === 'bob' && !tp.from.threadId, tp);
  ok('feed: a reply\'s song is tagged as a reply', tr.from && tr.from.kind === 'reply' && tr.from.postId === 'pReply0000000001', tr);
  ok('feed: a thread\'s song remembers its thread (a post of the thread, not a reply)', tt.from && tt.from.kind === 'post' && tt.from.threadId === 'pThr000000000001' && tt.from.postId === 'pThr000000000002', tt);
  await lib(A); await until(A, id => !!document.querySelector(`#list .row[data-id="${id}"] .src-chip`), tp.id);
  await A.w.click(`#list .row[data-id="${tp.id}"] .src-go`);
  ok('feed origin: the tag opens the post', await until(A, () => { const s = socScr(); return S.view === 'social' && s && s.k === 'post' && s.id === 'pRoot00000000001' && !!s.post && !!document.querySelector('#soc-fb .po'); }, null, 15000));
  await shot(A, 'srctag-feed-origin', false);
  await lib(A); await A.w.click(`#list .row[data-id="${tt.id}"] .src-go`);
  ok('feed origin: a thread\'s tag opens the thread', await until(A, () => { const s = socScr(); return s && s.k === 'post' && s.id === 'pThr000000000002' && s.thread && s.thread.length === 2; }, null, 15000));
  ok('feed: old post songs (saved before tags) get one, once', await ev(A, () => { const t = S.tracks.find(x => x.post && x.post.id === 'pReply0000000001'); const f = t.from; delete t.from; srcMigrate(); const again = t.from && t.from.kind === 'post' && t.from.handle === 'bob'; t.from = f; return again; }));

  /* ---------- 7. the origin is gone ---------- */
  const t2 = await (async () => { await openChat(B, "c.kind === 'dm'"); await until(B, () => !!document.querySelector('#soc-mtext')); await attach(B, wav('gone soon.wav', 600, 2)); await B.w.click('[data-act="msg-send"]');
    await until(B, () => [...document.querySelectorAll('#soc-mcb .mb.me:not(.pend) .mb-aud b')].some(b => /gone soon/.test(b.textContent)), null, 30000); await go(A, 'social'); await msgFull(A); await openChat(A, "c.kind === 'dm'");
    await until(A, () => [...document.querySelectorAll('#soc-mcb .mb:not(.me) .mb-aud b')].some(b => /gone soon/.test(b.textContent)), null, 30000); return addToLib(A, 'gone soon'); })();
  { const mid = t2.from.msgId; await ev(B, id => { tgDelete(msgM().open, id, true); }, mid); await until(B, () => !!document.querySelector('#modal [data-act="confirm-ok"]')); await B.w.click('#modal [data-act="confirm-ok"]');
    await until(A, id => { const m = (msgM().msgs[msgM().open] || { list: [] }).list.find(x => x.id === id); return !m || (tgP(m) || {}).deleted; }, mid, 25000).catch(() => { }); }
  await lib(A); await A.w.click(`#list .row[data-id="${t2.id}"] .src-go`);
  ok('gone: a deleted message says so kindly and offers the profile', await until(A, () => /The message it came in is gone/.test((document.querySelector('#modal') || {}).textContent || '') && /View profile/.test(document.querySelector('#modal [data-act="confirm-ok"]').textContent), null, 20000));
  await shot(A, 'srctag-gone', false); await A.w.click('#modal [data-act="confirm-ok"]');
  ok('gone: View profile opens bob\'s profile', await until(A, () => (UI.modal && UI.modal.kind === 'profile') || /Bob Okafor/.test((document.querySelector('#modal') || {}).textContent || ''), null, 15000)); await ev(A, () => closeModal());
  ok('gone: a chat you left says so too', await ev(A, async id => { const t = trk(id), f = { ...t.from, chatId: 'nochat00000000' }; t.from = f; act('src-go', { dataset: { id } }); for (let i = 0; i < 60; i++) { await new Promise(r => setTimeout(r, 200)); if (/isn.t in your Messages anymore/.test((document.querySelector('#modal') || {}).textContent || '')) { closeModal(); return true; } } return false; }, t2.id));
  await call(U.bob, '/v1/posts/pRoot00000000001', { method: 'DELETE' });
  await lib(A); await A.w.click(`#list .row[data-id="${tp.id}"] .src-go`);
  ok('gone: a deleted post says so and offers the profile', await until(A, () => /That post is gone/.test((document.querySelector('#modal') || {}).textContent || ''), null, 15000)); await ev(A, () => closeModal());

  /* ---------- 8. blocks: the name shows, the profile and chat don't open ---------- */
  await call(U.alice, '/v1/block/bob', { body: {} });
  const said = (o, a, id) => ev(o, async ([a, id]) => { /* what the app says: a toast, or (for wording it counts as an error) the error card */ const txt = () => $('#toast').textContent || (($('#errpop p') || {}).textContent || ''); $('#toast').textContent = ''; { const e = $('#errpop'); if (e) e.remove(); } act(a, { dataset: { id } }); for (let i = 0; i < 60 && !txt(); i++) await new Promise(r => setTimeout(r, 150)); return { msg: txt(), prof: !!(UI.modal && UI.modal.kind === 'profile'), view: S.view, open: msgM() && msgM().open }; }, [a, id]);
  await ev(A, () => { closeModal(); S.view = 'library'; refresh(); });
  const bp = await said(A, 'src-prof', t1.id), bd = await said(A, 'src-dm', t1.id), bg = await said(A, 'src-go', t1.id);
  const blk = { msg: bd.msg, prof: bp.prof, p: bp.msg, go: bg, menu: await ev(A, id => srcMenuItems(trk(id)).filter(x => x.disabled).map(x => x.label), t1.id) };
  ok('block (you blocked them): View profile, Message and the DM it came in stay closed, and say why', /You blocked/.test(blk.msg) && /You blocked/.test(blk.p) && !blk.prof && /You blocked/.test(blk.go.msg) && blk.go.view === 'library', blk);
  ok('block: the menu shows them as blocked', blk.menu.includes('View profile (blocked)') && blk.menu.includes('Message (blocked)'), blk);
  await call(U.alice, '/v1/block/bob', { method: 'DELETE' }); await call(U.bob, '/v1/block/alice', { body: {} });
  const blk2 = await said(A, 'src-prof', t1.id);
  ok('block (they blocked you): their profile "isn\'t available", nothing opens', /isn.t available/.test(blk2.msg) && !blk2.prof, blk2);
  await call(U.bob, '/v1/block/alice', { method: 'DELETE' });

  /* ---------- 9. Remove tag; the web's Remove tag; export ---------- */
  await lib(A); await A.w.click(`#list .row[data-id="${tg.id}"] .src-more`); await until(A, () => !!document.querySelector('#ctx [data-act="src-rm"]')); await A.w.click('#ctx [data-act="src-rm"]');
  ok('remove tag: from the chip menu, the tag goes', await until(A, id => trk(id).from === null && !document.querySelector(`#list .row[data-id="${id}"] .src-chip`), tg.id));
  ok('remove tag: a post song stays untagged (not tagged again)', await ev(A, id => { const t = trk(id); t.from = null; srcMigrate(); return t.from === null; }, tr.id));
  ok('web: Remove tag from the phone or web (clearSource) applies here', await ev(A, async id => { const r = await webEditApply(null, { op: 'clearSource', trackId: id }, { skip: new Set() }); const again = await webEditApply(null, { op: 'clearSource', trackId: id }, { skip: new Set() }); return r === true && again === false && trk(id).from === null; }, keep.copyId));
  ok('export: a release zip writes the tag in the file\'s comment (WAV, MP3, FLAC)', await ev(A, () => { const w = new Uint8Array(44); w.set([82, 73, 70, 70], 0); w.set([87, 65, 86, 69], 8); w.set([102, 109, 116, 32], 12); w[16] = 16;
    const out = tagSong(w.buffer, 'wav', { n: 1, of: 1, title: 'x', artist: 'y', album: 'z', comment: 'From Bob Okafor on Compass' }), txt = new TextDecoder().decode(out);
    const mp3 = tagSong(new Uint8Array([255, 251, 0, 0]).buffer, 'mp3', { n: 1, of: 1, title: 'x', artist: 'y', album: 'z', comment: 'From @bob on Compass' }), m = new TextDecoder('latin1').decode(mp3);
    return /ICMT/.test(txt) && txt.includes('From Bob Okafor on Compass') && m.includes('COMM') && new TextDecoder('utf-16le').decode(mp3.subarray(m.indexOf('COMM') + 20, m.indexOf('COMM') + 20 + 40)) === 'From @bob on Compass'; }));

  /* ---------- privacy: the server never got a source tag or a chat's words for it ---------- */
  { const dump = []; for (const t of ['messages', 'chats', 'msg_blobs']) dump.push(JSON.stringify((await db.prepare('SELECT * FROM ' + t).all()).results));
    const all = dump.join('\n'), found = SECRETS.filter(s => all.includes(s));
    ok(`privacy: none of the ${SECRETS.length} chat texts is on the server in plain text`, !found.length, found); }
  if (fails) for (const o of apps) console.log('slow or failed calls (' + o.who + '):', JSON.stringify(await o.w.evaluate(() => window.__slow).catch(() => null)));
  for (const o of apps) ok(`no page errors (${o.who})`, !o.errs.filter(x => !/\/sounds\/|ERR_FILE_NOT_FOUND|compassmusicplayer\.workers\.dev|\/v1\/artist\//.test(x)).length, o.errs);
  if (SHOTS) console.log('screenshots (' + shots.length + '): ' + shots.map(s => path.join(SHOTS, s + '.png')).join('\n  '));
  for (const o of apps) await o.app.close().catch(() => { });
  fs.rmSync(TMP, { recursive: true, force: true }); await mf.dispose();
  console.log(fails ? `\n${fails} of ${n} failed` : `\nall ${n} passed`); process.exit(fails ? 1 : 0);
})().catch(async e => { console.error(e); for (const o of apps) console.log('slow or failed calls (' + o.who + '):', JSON.stringify(await o.w.evaluate(() => window.__slow).catch(() => null))); for (const o of apps) await o.app.close().catch(() => { }); try { fs.rmSync(TMP, { recursive: true, force: true }); } catch (x) { } process.exit(2); });

