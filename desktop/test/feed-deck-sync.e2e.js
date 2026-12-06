// A song post's player box and the app's playback bar are one player (bh-feed-deck-sync), in the real Electron app against a local Miniflare worker.
// Play from a post: the bar shows the song and pause; pausing in the bar flips the box; seeking in the box moves the bar; a Library song resets the box;
// one media element playing at a time; the post's play count still counts. Light and dark screenshots when SHOTS is set.
// Run (Linux): xvfb-run -a node desktop/test/feed-deck-sync.e2e.js     Env: COMPASS_CFG (optional), SHOTS, ELECTRON, PLAYWRIGHT. Build first: cd desktop && node make-page.js
const { _electron } = require(process.env.PLAYWRIGHT || 'playwright'); const fs = require('fs'), path = require('path'), os = require('os');
const W = path.join(__dirname, '..'), WT = path.join(__dirname, '../..'), EXE = process.env.ELECTRON || path.join(W, 'node_modules/electron/dist/electron'), SHOTS = process.env.SHOTS || '';
const { Miniflare } = require(path.join(WT, 'backend/token-server/node_modules/miniflare')); const sleep = ms => new Promise(r => setTimeout(r, ms));
let fails = 0; const ok = (name, v, info) => { console.log((v ? 'PASS ' : 'FAIL ') + name + (!v && info !== undefined ? '  ' + JSON.stringify(info).slice(0, 500) : '')); if (!v) fails++; };
const wav = (secs, hz, rate = 8000) => { const n = Math.round(secs * rate), b = Buffer.alloc(44 + n * 2); b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(Math.sin(i / rate * hz * 2 * Math.PI) * 8000), 44 + i * 2); return b; };
(async () => {
  if (!process.env.COMPASS_CFG) process.env.COMPASS_CFG = await require('./make-fixture').fresh();
  const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'compass-fds-'));
  const { privateKey } = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']); const TOKEN_KEY = JSON.stringify(await crypto.subtle.exportKey('jwk', privateKey));
  const mf = new Miniflare({ modules: true, modulesRoot: path.resolve(WT), modulesRules: [{ type: 'ESModule', include: ['**/*.js'] }], scriptPath: WT + '/backend/token-server/src/index.js', compatibilityDate: '2024-11-01', host: '127.0.0.1', port: 0,
    d1Databases: ['DB'], r2Buckets: ['FILES'], durableObjects: { CALLBOX: 'CallBox' }, bindings: { TOKEN_KEY, DEV_AUTH: '1', FIREBASE_PROJECT: 'compass-b7b11', ADMIN_EMAILS: 'admin@example.com' } });
  const base = String(await mf.ready).replace(/\/$/, ''), db = await mf.getD1Database('DB'), files = await mf.getR2Bucket('FILES');
  for (const st of fs.readFileSync(WT + '/backend/token-server/schema.sql', 'utf8').replace(/--.*$/gm, '').split(';').map(s => s.trim()).filter(Boolean)) await db.prepare(st).run();
  await db.prepare("INSERT INTO settings (key, value) VALUES ('features', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").bind(JSON.stringify({ stream: true, at: Date.now() })).run(); /* The Stream is behind the admin Features switch (off for the launch since 2026-12-01); this suite checks it switched on */
  const U = { alice: 'ua:alice@example.com', bob: 'ub:bob@example.com' };
  const call = async (as, p, body) => { const r = await fetch(base + p, { method: body ? 'POST' : 'GET', headers: { authorization: 'Bearer dev:' + as, 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }); return { s: r.status, j: await r.json().catch(() => ({})) }; };
  for (const [h, as, name] of [['alice', U.alice, 'Alice Moreno'], ['bob', U.bob, 'Bob Okafor']]) { await call(as, '/v1/me/handle', { handle: h }); await fetch(base + '/v1/me/profile', { method: 'PUT', headers: { authorization: 'Bearer dev:' + as, 'content-type': 'application/json' }, body: JSON.stringify({ name, bio: '' }) }); }
  await db.prepare("INSERT INTO follows (follower, followee, at, state) VALUES ('ua', 'ub', ?, 'ok')").bind(Date.now()).run();
  /* two song posts: a 40 s song and a 25 s one (stored where the worker serves songs) */
  const ids = [];
  for (const [title, secs, hz, hex] of [['Night Drive', 40, 440, 'a1'.repeat(12)], ['Short Loop', 25, 330, 'b2'.repeat(12)]]) {
    const key = `pub/songs/ub/${hex}.wav`; await files.put(key, new Uint8Array(wav(secs, hz)));
    const r = await call(U.bob, '/v1/posts', { text: title + ' is out now' }); ids.push(r.j.post.id);
    await db.prepare('UPDATE posts SET song = ? WHERE id = ?').bind(JSON.stringify({ key, type: 'audio/wav', title, artist: 'Bob O', duration: secs, size: 1000 }), r.j.post.id).run(); }
  const CFG = path.join(TMP, 'cfg'); fs.cpSync(process.env.COMPASS_CFG, CFG, { recursive: true, preserveTimestamps: true }); for (const d of fs.readdirSync(CFG)) fs.rmSync(CFG + '/' + d + '/live', { recursive: true, force: true });
  const app = await _electron.launch({ executablePath: EXE, args: ['--no-sandbox', '--enable-unsafe-swiftshader', W], cwd: W, env: { ...process.env, XDG_CONFIG_HOME: CFG } });
  const w = await app.firstWindow(), errs = []; w.on('pageerror', e => errs.push(e.message)); await w.setViewportSize({ width: 1500, height: 900 }); await sleep(6000);
  const until = async (fn, arg, ms = 15000) => { try { await w.waitForFunction(fn, arg, { timeout: ms, polling: 200 }); return true; } catch (e) { return false; } };
  const shot = async name => { if (!SHOTS) return; fs.mkdirSync(SHOTS, { recursive: true }); for (const t of ['light', 'dark']) { await w.evaluate(t => { S.prefs.theme = t; save(); applyPrefs(); }, t); await sleep(500); await w.screenshot({ path: path.join(SHOTS, name + '-' + t + '.png') }); } };
  try {
    await w.evaluate(async ([base, uid, email]) => { UI.socApi = base; await featuresLoad(); UI.tokTest = { json: async (m, p, b) => { const r = await fetch(base + p, { method: m, headers: { authorization: 'Bearer dev:' + uid + ':' + email, 'content-type': 'application/json' }, body: b == null ? undefined : typeof b === 'string' ? b : JSON.stringify(b) }); const j = await r.json().catch(() => ({})); return r.ok ? { ok: true, data: j } : { ok: false, error: j.error || 'HTTP ' + r.status }; } };
      UI.acct = { available: true, signedIn: true, uid, name: 'Alice', email }; UI.acctProfile = null; await profSync(); acctChip(); try { obClose('skip'); } catch (e) { } }, [base, ...U.alice.split(':')]);
    await w.evaluate(() => { S.prefs.island = true; save(); dwSync(); }); /* the island is opt-in; this suite drives its play button */
    /* a Library song with real audio, to start "another song" */
    await w.evaluate(async b64 => { const f = new File([Uint8Array.from(atob(b64), c => c.charCodeAt(0))], 'Lib Song.wav', { type: 'audio/wav' }), t = newTrack(f, 'Lib Song', 'Me'); t.dur = 30; await DB.put(t.id, f); srcs[t.id] = URL.createObjectURL(f); S.tracks.push(t); window.__lib = t.id; refresh(); }, wav(30, 220).toString('base64'));
    await w.evaluate(() => act('nav', { dataset: { view: 'social' } }));
    ok('feed shows both song boxes', await until(ids => ids.every(id => document.querySelector(`#soc-fb .sbx[data-song="${id}"]`)), ids, 30000));
    const box = id => `#soc-fb .sbx[data-song="${id}"]`, [A, B] = ids;
    const st = id => w.evaluate(id => { const b = document.querySelector(`#soc-fb .sbx[data-song="${id}"]`); return b && { playing: b.classList.contains('playing'), label: b.querySelector('.sbx-play').title, hasIcon: !!b.querySelector('.sbx-play svg'), cur: b.querySelector('.sbx-cur').textContent, seek: +b.querySelector('.stm-bars').getAttribute('aria-valuenow') }; }, id);
    const bar = () => w.evaluate(() => ({ title: (document.querySelector('#bar .now b, #bar .now .t, #bar') || {}).textContent, text: document.querySelector('#bar').textContent, playing: S.playing, tp: !!document.querySelector('#bar [data-act="toggle"] svg'), cur: S.cur, ap: audio.paused, post: ((trk(S.cur) || {}).post || {}).id }));
    const playingEls = () => w.evaluate(() => [...document.querySelectorAll('audio'), ...players, SB.a, MA.a].filter((a, i, l) => l.indexOf(a) === i).filter(a => !a.paused && a.src).length);
    ok('before: boxes idle', !(await st(A)).playing && !(await st(B)).playing);
    await w.click(box(A) + ' [data-act="sb-play"]');
    ok('play from the post: the main player plays it', await until(id => !audio.paused && audio.currentTime > 0.3 && trk(S.cur).post && trk(S.cur).post.id === id, A));
    ok('the bar shows its title and artist', await w.evaluate(() => /Night Drive/.test(document.querySelector('#bar').textContent) && /Bob O/.test(document.querySelector('#bar').textContent)));
    const b1 = await bar(); ok('the bar button shows pause (playing)', b1.playing && await w.evaluate(() => { const b = document.querySelector('#dwisl .dwi-pp'); return !!b && /Pause/i.test((b.getAttribute('aria-label') || '') + (b.title || '')); }), b1);
    ok('the box shows pause and moves with the main player', await until(id => { const b = document.querySelector(`#soc-fb .sbx[data-song="${id}"]`); return b.classList.contains('playing') && b.querySelector('.sbx-play').title === 'Pause' && !!b.querySelector('.stm-bars i.on'); }, A));
    ok('only one media element is playing', await playingEls() === 1);
    await shot('feed-deck-playing');
    await w.click('#dwisl .dwi-pp');
    ok('pausing in the bar flips the box to play', await until(id => { const b = document.querySelector(`#soc-fb .sbx[data-song="${id}"]`); return !b.classList.contains('playing') && b.querySelector('.sbx-play').title === 'Play' && !!b.querySelector('.sbx-play svg'); }, A)  && await w.evaluate(() => audio.paused));
    await w.click(box(A) + ' [data-act="sb-play"]');
    ok('play in the box resumes the same audio (bar plays again)', await until(() => S.playing && !audio.paused));
    { const pt = await w.evaluate(id => { const r = document.querySelector(`#soc-fb .sbx[data-song="${id}"] .stm-bars`).getBoundingClientRect(), d = SB.known.get(id).song.duration || audio.duration; return { x: r.left + r.width * 20 / d, y: r.top + r.height / 2 }; }, A); await w.mouse.click(pt.x, pt.y); }
    ok('seeking in the box moves the main player (and the bar time)', await until(() => audio.currentTime >= 19.5 && /0:2\d/.test(document.querySelector('#bar').textContent.replace(/\s/g, ' ')) ) , await bar());
    await w.evaluate(() => { Engine.seek(5); });
    ok('seeking the bar moves the box', await until(id => { const b = document.querySelector(`#soc-fb .sbx[data-song="${id}"]`); return +b.querySelector('.stm-bars').getAttribute('aria-valuenow') < 8 && /^0:0[5-9]$/.test(b.querySelector('.sbx-cur').textContent); }, A));
    await w.click(box(A) + ' [data-act="sb-play"]'); await sleep(300);
    ok('pause from the box pauses the main player', await w.evaluate(() => !S.playing && audio.paused));
    /* the second post, then a Library song */
    await w.click(box(B) + ' [data-act="sb-play"]');
    ok('another post replaces it: first box resets, second plays', await until(([a, b]) => { const x = document.querySelector(`#soc-fb .sbx[data-song="${a}"]`), y = document.querySelector(`#soc-fb .sbx[data-song="${b}"]`); return !x.classList.contains('playing') && y.classList.contains('playing') && trk(S.cur).post.id === b; }, [A, B]));
    ok('still one media element', await playingEls() === 1);
    await w.evaluate(() => playTrack(window.__lib, [window.__lib]));
    ok('playing a Library song resets the post box', await until(([a, b]) => ![a, b].some(id => { const x = document.querySelector(`#soc-fb .sbx[data-song="${id}"]`); return x.classList.contains('playing') || x.querySelector('.sbx-play').title !== 'Play'; }) && /Lib Song/.test(document.querySelector('#bar').textContent), [A, B]), await st(B));
    ok('...and one media element is playing', await playingEls() === 1);
    await w.click(box(B) + ' [data-act="sb-play"]');
    ok('the post box takes over from the Library song', await until(b => trk(S.cur).post && trk(S.cur).post.id === b && !audio.paused, B) && await playingEls() === 1);
    ok('the post counts a play (play count and stats keep working)', await until(() => !!LIBP.counted, null, 40000) && await (async () => { await sleep(800); return !!(await db.prepare("SELECT 1 FROM post_plays WHERE post = ? AND uid = 'ua' AND source = 'feed'").bind(B).first()); })());
    await w.evaluate(() => { if (S.playing) toggle(); });
    await w.evaluate(id => document.querySelector(`#soc-fb .sbx[data-song="${id}"]`).scrollIntoView({ block: 'center' }), A); await sleep(300);
    await w.click(box(A) + ' [data-act="sb-play"]'); await until(() => !audio.paused); await sleep(1500); await shot('feed-deck-box');
    const e = errs.filter(x => !/ERR_FILE_NOT_FOUND|\/sounds\//.test(x)); ok('no page errors', !e.length, e);
  } catch (e) { ok('suite ran: ' + e.message, false); }
  await app.close().catch(() => { }); await mf.dispose(); fs.rmSync(TMP, { recursive: true, force: true });
  console.log(fails ? `\n${fails} failed` : '\nall passed'); process.exit(fails ? 1 : 0);
})();
