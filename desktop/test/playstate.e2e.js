const { _electron } = require(process.env.PLAYWRIGHT || 'playwright'); const fs = require('fs'), zlib = require('zlib'), path = require('path'), os = require('os');
const W = path.join(__dirname, '..'), WT = path.join(__dirname, '../..'), EXE = process.env.ELECTRON || path.join(W, 'node_modules/electron/dist/electron');
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'compass-social-')), SHOTS = process.env.SHOTS || '';
if (!process.env.COMPASS_CFG) { console.error('Set COMPASS_CFG to an app data folder (it holds "Tamed Player")'); process.exit(2); }
const { Miniflare } = require(path.join(WT, 'backend/token-server/node_modules/miniflare'));
const sleep = ms => new Promise(r => setTimeout(r, ms));
let fails = 0; const ok = (name, v, info) => { console.log((v ? 'PASS ' : 'FAIL ') + name + (!v && info !== undefined ? '  ' + JSON.stringify(info).slice(0, 500) : '')); if (!v) fails++; };

/* a real PNG, drawn by f(x, y) -> [r, g, b] */
function png(w, h, f) { const row = w * 3 + 1, raw = Buffer.alloc(row * h); for (let y = 0; y < h; y++) { raw[y * row] = 0; for (let x = 0; x < w; x++) { const c = f(x, y); raw.set(c, y * row + 1 + x * 3); } }
  const chunk = (t, d) => { const len = Buffer.alloc(4); len.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]), crc = Buffer.alloc(4); crc.writeUInt32BE(zlib.crc32(td)); return Buffer.concat([len, td, crc]); };
  const ih = Buffer.alloc(13); ih.writeUInt32BE(w, 0); ih.writeUInt32BE(h, 4); ih[8] = 8; ih[9] = 2; return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ih), chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]); }
const grad = (a, b) => (x, y, w = 1, h = 1) => a.map((v, i) => Math.round(v + (b[i] - v) * ((x + y) % 997) / 997));
const avatar = (c1, c2) => png(240, 240, (x, y) => { const d = Math.hypot(x - 120, y - 96); return d < 46 ? c2 : (y > 150 && Math.hypot(x - 120, y - 250) < 100) ? c2 : c1; });
const scene = (sky, sun, ground) => png(960, 600, (x, y) => y > 420 + 30 * Math.sin(x / 90) ? ground.map((v, i) => Math.round(v * (0.75 + 0.25 * (y - 400) / 200))) : Math.hypot(x - 690, y - 210) < 80 ? sun : sky.map((v, i) => Math.round(v + (255 - v) * y / 900)));
const dataUrl = b => 'data:image/png;base64,' + b.toString('base64');
/* the worker's outbound requests (link previews): DNS over HTTPS and one page with an Open Graph card */
const STRIPE = []; let stripeFee = 45;
async function outbound(req) {
  const u = new URL(req.url);
  if (u.hostname === 'api.stripe.com') { const body = await req.text(), p = u.pathname; STRIPE.push({ method: req.method, path: p, form: new URLSearchParams(body) });
    if (p === '/v1/checkout/sessions') return Response.json({ id: 'cs_test_' + STRIPE.length, url: 'https://checkout.stripe.com/c/pay/cs_test_' + STRIPE.length });
    if (p.startsWith('/v1/payment_intents/')) return Response.json({ latest_charge: { id: 'ch_1', balance_transaction: { fee: stripeFee } } });
    return Response.json({ error: { message: 'not in this test' } }, { status: 404 }); }
  if (u.hostname === 'cloudflare-dns.com') { const name = u.searchParams.get('name'), type = u.searchParams.get('type'), ok = /^(news|img)\.example\.org$/.test(name) && type === 'A';
    return new Response(JSON.stringify({ Status: 0, Answer: ok ? [{ name, type: 1, data: '93.184.216.34' }] : [] }), { headers: { 'content-type': 'application/dns-json' } }); }
  if (u.hostname === 'news.example.org') return new Response('<!doctype html><html><head><title>x</title><meta property="og:title" content="Inside the beat tape: how Alice mixes at 3 a.m."><meta property="og:description" content="Drums first, vocals last, and a lot of coffee. We spent a night in the studio."><meta property="og:site_name" content="Example Music News"><meta property="og:image" content="https://img.example.org/studio.png"></head><body></body></html>', { headers: { 'content-type': 'text/html' } });
  if (u.hostname === 'img.example.org') return new Response(scene([24, 30, 54], [255, 170, 60], [16, 22, 30]), { headers: { 'content-type': 'image/png' } });
  return new Response('not here', { status: 404 });
}


// The Stream end to end in the real Electron app (the page that replaces Social): four tabs (Feed, Stream, Communities, Messages), the Feed's For you / Following /
// Compass Picks, Suggested artists, timed comments on a song's waveform, Tips through a mocked Stripe Checkout and signed webhook, the artist's earnings with the
// exact split, the Stream tab (songs only), Communities, and the Messages pane (expand, resize, remember its width). Local Miniflare worker; Stripe never called.
// Run (Linux): xvfb-run -a -s "-screen 0 1600x1000x24" node desktop/test/stream.e2e.js     Env: COMPASS_CFG, SHOTS (screenshots, light and dark), ELECTRON, PLAYWRIGHT.
const crypto = require('crypto');
(async () => {
  const { privateKey } = await globalThis.crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
  const TOKEN_KEY = JSON.stringify(await globalThis.crypto.subtle.exportKey('jwk', privateKey)), WHSEC = 'whsec_e2e_stream';
  const mf = new Miniflare({ modules: true, modulesRoot: path.resolve(WT), modulesRules: [{ type: 'ESModule', include: ['**/*.js'] }], scriptPath: WT + '/backend/token-server/src/index.js', compatibilityDate: '2024-11-01', host: '127.0.0.1',
    d1Databases: ['DB'], r2Buckets: ['FILES'], durableObjects: { CALLBOX: 'CallBox' }, outboundService: outbound, bindings: { TOKEN_KEY, DEV_AUTH: '1', FIREBASE_PROJECT: 'compass-b7b11', ADMIN_EMAILS: 'admin@example.com', STRIPE_SECRET_KEY: 'sk_test_e2e', STRIPE_WEBHOOK_SECRET: WHSEC } });
  const base = String(await mf.ready).replace(/\/$/, ''), db = await mf.getD1Database('DB');
  for (const st of fs.readFileSync(WT + '/backend/token-server/schema.sql', 'utf8').replace(/--.*$/gm, '').split(';').map(s => s.trim()).filter(Boolean)) await db.prepare(st).run();
  const call = async (as, p, { method, body, raw, type, headers } = {}) => { const r = await fetch(base + p, { method: method || (body !== undefined || raw !== undefined ? 'POST' : 'GET'), headers: { ...(as ? { authorization: 'Bearer dev:' + as } : {}), 'content-type': type || 'application/json', ...headers }, body: raw !== undefined ? raw : body !== undefined ? JSON.stringify(body) : undefined }); const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch (e) { } return { s: r.status, j, t }; };
  const U = { alice: 'ua:alice@example.com', bob: 'ub:bob@example.com', cara: 'uc:cara@example.com', dave: 'ud:dave@example.com', admin: 'a1:admin@example.com' };
  await call(U.admin, '/v1/admin/features', { body: { stream: true } }); /* the Stream is off at launch; this suite tests it */
  for (const [h, as, name] of [['alice', U.alice, 'Alice Moreno'], ['bob', U.bob, 'Bob Okafor'], ['cara', U.cara, 'Cara Lin'], ['dave', U.dave, 'Dave Reyes']]) { await call(as, '/v1/me/handle', { body: { handle: h } }); await call(as, '/v1/me/profile', { method: 'PUT', body: { name } }); }
  await db.prepare("UPDATE profiles SET verified = 1, artist_on = 1, artist = 'Bob Okafor' WHERE handle = 'bob'").run();
  await db.prepare("UPDATE profiles SET verified = 1, artist_on = 1, artist = 'Dave Reyes' WHERE handle = 'dave'").run();
  for (const [a, b] of [['ua', 'ub'], ['ua', 'uc'], ['ub', 'ud']]) await db.prepare("INSERT INTO follows (follower, followee, at, state) VALUES (?, ?, ?, 'ok')").bind(a, b, Date.now()).run();
  const song = t => JSON.stringify({ key: 'pub/songs/ub/' + crypto.createHash('md5').update(t).digest('hex').slice(0, 24) + '.wav', type: 'audio/wav', title: t, duration: 200, size: 1000 });
  const now = Date.now();
  await db.prepare("INSERT INTO posts (id, uid, text, created, song) VALUES ('SONGnightdrive01', 'ub', 'New single out now #synth', ?, ?)").bind(now - 60e3, song('Night Drive')).run();
  await db.prepare("INSERT INTO posts (id, uid, text, created) VALUES ('TEXTbobplain0001', 'ub', 'Mixing all weekend.', ?)").bind(now - 120e3).run();
  /* two more songs, one in a community, and real audio for all three (a short tone) so the player really plays */
  const wav = (hz, secs = 40, sr = 8000) => { const n = Math.round(secs * sr), b = Buffer.alloc(44 + n * 2); b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(sr, 24); b.writeUInt32LE(sr * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40); for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(Math.sin(2 * Math.PI * hz * i / sr) * 6000), 44 + i * 2); return b; };
  for (const [t, hz] of [['Night Drive', 440], ['Second Song', 550], ['Community Song', 660]]) await (await mf.getR2Bucket('FILES')).put('pub/songs/ub/' + crypto.createHash('md5').update(t).digest('hex').slice(0, 24) + '.wav', new Uint8Array(wav(hz)), { httpMetadata: { contentType: 'audio/wav' } });
  await db.prepare("INSERT INTO posts (id, uid, text, created, song) VALUES ('SONGsecond00001', 'ub', 'Another one', ?, ?)").bind(now - 90e3, song('Second Song')).run();
  await db.prepare("INSERT INTO post_plays (post, uid, day, at, source) VALUES ('SONGsecond00001', 'ux', '2026-01-01', ?, 'feed')").bind(now).run();
  await call(U.bob, '/v1/communities', { body: { name: 'Synth Lovers', about: 'All things synth.' } });
  { const c = await db.prepare("SELECT id FROM communities WHERE slug = 'synth-lovers'").first(); await db.prepare("INSERT INTO posts (id, uid, text, created, song, community) VALUES ('SONGcommunity001', 'ub', 'For the community', ?, ?, ?)").bind(now - 30e3, song('Community Song'), c.id).run(); await db.prepare("INSERT OR IGNORE INTO community_members (community, uid, role, at) VALUES (?, 'ua', 'member', ?)").bind(c.id, now).run(); }
  { const zlib = require('zlib'), W = 96, raw = Buffer.alloc((W * 3 + 1) * W); for (let y = 0; y < W; y++) { raw[y * (W * 3 + 1)] = 0; for (let x = 0; x < W; x++) { const o = y * (W * 3 + 1) + 1 + x * 3; raw[o] = 40 + x; raw[o + 1] = 90 + y; raw[o + 2] = 200 - x; } }
    const crc = b => { let c, t = crc.t || (crc.t = Array.from({ length: 256 }, (_, n) => { c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; })); c = 0xffffffff; for (const x of b) c = t[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
    const ch = (t, d) => { const b = Buffer.concat([Buffer.from(t), d]), o = Buffer.alloc(4), e = Buffer.alloc(4); o.writeUInt32BE(d.length); e.writeUInt32BE(crc(b)); return Buffer.concat([o, b, e]); }, ih = Buffer.alloc(13); ih.writeUInt32BE(W, 0); ih.writeUInt32BE(W, 4); ih[8] = 8; ih[9] = 2;
    const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), ch('IHDR', ih), ch('IDAT', zlib.deflateSync(raw)), ch('IEND', Buffer.alloc(0))]);
    for (const [id, title, listed] of [['the-blueprint', 'The Blueprint', 0], ['night-drive-ep', 'Night Drive EP', 1], ['no-cover-lp', 'Quiet Room', 1]]) {
      await db.prepare("INSERT INTO releases (id, title, artist, free, size, minted, files, cover, price, listed, created) VALUES (?, ?, 'bob', 1, 10, 1, '[]', ?, 0, ?, ?)").bind(id, title, id === 'no-cover-lp' ? null : 'cover.png', listed, now).run();
      if (id !== 'no-cover-lp') await (await mf.getR2Bucket('FILES')).put(`releases/${id}/cover.png`, new Uint8Array(png), { httpMetadata: { contentType: 'image/png' } });
      await db.prepare("INSERT INTO tokens (id, release, owner, no, origin, minted) VALUES (?, ?, 'ub', 1, 'free', ?)").bind('tk-' + id, id, now).run(); }
    await db.prepare("UPDATE profiles SET show_collection = 1 WHERE uid = 'ub'").run(); }
  await db.prepare("INSERT INTO post_tags (post, tag, uid, at) VALUES ('SONGnightdrive01', 'synth', 'ub', ?)").bind(now).run();
  await db.prepare("INSERT INTO post_plays (post, uid, day, at, source) VALUES ('SONGnightdrive01', 'ux', '2026-01-01', ?, 'feed')").bind(now).run();
  const pick = await call(U.admin, '/v1/admin/stream/picks', { body: { post: 'SONGnightdrive01', note: 'Late night drive, perfect synths.' } });
  ok('server: seeded, and a pick added by the admin', pick.s === 200, pick.j);

  { const r = await fetch(base + '/v1/pub/songs/ub/' + crypto.createHash('md5').update('Night Drive').digest('hex').slice(0, 24) + '.wav'), b = Buffer.from(await r.arrayBuffer()); ok('server: the song is served as audio', r.status === 200 && /audio/.test(r.headers.get('content-type')) && b.length > 1000, { s: r.status, t: r.headers.get('content-type'), n: b.length }); }
  const apps = [];
  async function open(who, cfgName) {
    const CFG = path.join(TMP, cfgName); fs.rmSync(CFG, { recursive: true, force: true }); fs.cpSync(process.env.COMPASS_CFG, CFG, { recursive: true, preserveTimestamps: true }); for (const d of fs.readdirSync(CFG)) fs.rmSync(CFG + '/' + d + '/live', { recursive: true, force: true });
    const app = await _electron.launch({ executablePath: EXE, args: ['--no-sandbox', W], cwd: W, env: { ...process.env, XDG_CONFIG_HOME: CFG } });
    const w = await app.firstWindow(); const errs = []; w.on('pageerror', e => errs.push(e.message));
    await w.setViewportSize({ width: 1500, height: 900 }); await sleep(6000);
    const [uid, email] = U[who].split(':');
    await w.evaluate(async ([base, uid, email, name]) => { UI.socApi = base; FEATURES.stream = true; /* the Stream is hidden at launch; this suite tests its feed and song cards */
      UI.tokTest = { json: async (m, p, b) => { const r = await fetch(base + p, { method: m, headers: { authorization: 'Bearer dev:' + uid + ':' + email, 'content-type': 'application/json' }, body: b == null ? undefined : typeof b === 'string' ? b : JSON.stringify(b) }); const j = await r.json().catch(() => ({})); return r.ok ? { ok: true, status: r.status, data: j } : { ok: false, status: r.status, error: j.error || ('HTTP ' + r.status), data: j }; } };
      UI.acct = { available: true, signedIn: true, uid, name, email }; UI.acctProfile = null; await profSync(); acctChip(); window.open = u => { window.__opened = u; return null; }; }, [base, uid, email, who]);
    const o = { app, w, errs, who }; apps.push(o); return o; }
  const go = (o, v) => o.w.evaluate(v => act('nav', { dataset: { view: v } }), v);
  const until = async (o, fn, arg, ms = 20000) => { try { await o.w.waitForFunction(fn, arg, { timeout: ms, polling: 250 }); return true; } catch (e) { return false; } };
  const shots = async (o, name) => { if (!SHOTS) return; fs.mkdirSync(SHOTS, { recursive: true }); for (const t of ['light', 'dark']) { await o.w.evaluate(t => { S.prefs.theme = t; save(); applyPrefs(); }, t); await sleep(500); await o.w.screenshot({ path: path.join(SHOTS, name + '-' + t + '.png') }); } };
  const tab = (o, k) => o.w.click(`#stm-tabs [data-k="${k}"]`);
  /* ---------- helpers: what every play button on screen shows, against what the player is doing ---------- */
  const audit = o => o.w.evaluate(() => { const vis = e => e.offsetParent !== null && e.getClientRects().length > 0, bad = [], seen = []; const icon = e => { const ps = [...e.querySelectorAll('svg path[d]')].map(p => p.getAttribute('d')); return ps.includes(IC.pause) ? 'pause' : ps.includes(IC.play) ? 'play' : ''; };
    for (const e of document.querySelectorAll(PPSEL)) { if (!vis(e)) continue; const want = !!PPK[e.dataset.act](e), ic = icon(e), lab = (e.getAttribute('aria-label') || e.title || '') + '|' + e.textContent.trim(); seen.push(e.dataset.act + ':' + (e.dataset.k || e.dataset.id || '') + '=' + want);
      if (e.classList.contains('pp-live') !== want || (ic && (ic === 'pause') !== want) || (e.tagName === 'BUTTON' && e.getAttribute('aria-label') && (want ? /^\s*Play\b/.test(e.getAttribute('aria-label')) : /^\s*Pause\b/.test(e.getAttribute('aria-label'))))) bad.push({ act: e.dataset.act, k: e.dataset.k || e.dataset.id, want, ic, live: e.classList.contains('pp-live'), lab }); }
    /* any visible play or pause icon on a button the helper does not know */
    const stray = [...document.querySelectorAll('button svg path[d], [role="button"] svg path[d]')].filter(p => [IC.play, IC.pause].includes(p.getAttribute('d'))).map(p => p.closest('button, [role="button"]')).filter((b, i, a) => b && vis(b) && a.indexOf(b) === i && !b.closest('#bar, #pstools, .bar, #msgfloat .mf-call') && !b.matches(PPSEL) && !b.closest(PPSEL) && !b.matches('[data-act="nav"], [data-act="col"], [data-act="cp-step"]')).map(b => (b.dataset.act || b.className || b.id) + ':' + (b.getAttribute('aria-label') || '').slice(0, 30));
    return { bad, seen, stray }; });
  const playing = o => o.w.evaluate(() => ({ p: !audio.paused, t: audio.currentTime, cur: S.cur, sp: S.playing, post: sbPostOf() }));
  const noBad = async (o, name) => { const r = await audit(o); ok(name, r.bad.length === 0 && r.seen.length > 0, r); return r; };
  const waitPlay = (o, on = true) => until(o, on => !audio.paused === on && (!on || audio.currentTime > .4), on, 15000);
  const bar = o => o.w.evaluate(() => toggle());
  const A = await open('alice', 'cfg-a');
  await go(A, 'social');
  ok('feed loads the song cards', await until(A, () => document.querySelectorAll('#soc-fb .po[data-post] .sbx-play').length >= 2));
  await A.w.waitForFunction(() => document.querySelector('#soc-fb .po[data-post="SONGnightdrive01"] .stm-bars i'), null, { timeout: 15000 });

  /* ---------- the Feed song card: play, show pause + the playing look, progress in the waveform and the times ---------- */
  const card = '#soc-fb .po[data-post="SONGnightdrive01"] .sbx';
  await A.w.click(card + ' .sbx-play');
  { const wp = await waitPlay(A); ok('feed card: playing for real', wp && (await playing(A)).post === 'SONGnightdrive01', await A.w.evaluate(() => ({ src: audio.src, err: audio.error && audio.error.code, ns: audio.networkState, rs: audio.readyState, t: audio.currentTime, p: audio.paused, d: audio.duration }))); }
  ok('feed card: the button shows Pause and wears the playing look', await A.w.evaluate(c => { const b = document.querySelector(c + ' .sbx-play'); return b.classList.contains('pp-live') && /^Pause/.test(b.getAttribute('aria-label')) && b.title === 'Pause' && b.querySelector('svg path').getAttribute('d') === IC.pause; }, card));
  await sleep(2600);
  ok('feed card: the waveform fills with the accent as the song plays, the rest stays dim, a playhead line sits at the front', await A.w.evaluate(c => { const w = document.querySelector(c + ' .stm-bars'), bs = [...w.querySelectorAll('i')], on = bs.filter(x => x.classList.contains('on')), first = bs[0], last = bs[bs.length - 1], ph = getComputedStyle(w, '::after'); return on.length > 0 && on.length < bs.length / 2 && first.dataset.f === '100%' && last.dataset.f === '0%' && /gradient/.test(getComputedStyle(first).backgroundImage) && +ph.opacity === 1 && parseFloat(ph.left) > 0 && bs.slice(0, on.length).every(x => x.classList.contains('on')); }, card));
  ok('feed card: the current time moves, the total shows', await A.w.evaluate(c => { const cur = document.querySelector(c + ' .sbx-cur').textContent, dur = document.querySelector(c + ' .sbx-dur').textContent; return cur !== '0:00' && /^\d+:\d\d$/.test(dur) && dur !== '0:00'; }, card));
  const w1 = await A.w.evaluate(c => document.querySelectorAll(c + ' .stm-bars i.on').length, card); await sleep(2200);
  ok('feed card: and keeps moving', (await A.w.evaluate(c => document.querySelectorAll(c + ' .stm-bars i.on').length, card)) > w1);
  ok('feed card: the playhead (aria-valuenow) follows the song', await A.w.evaluate(c => +document.querySelector(c + ' .stm-bars').getAttribute('aria-valuenow') >= 2, card));
  await noBad(A, 'feed: every play button agrees (song 1 playing)');
  await A.w.hover(card + ' .sbx-play'); await sleep(200);
  ok('feed card: still Pause on hover', await A.w.evaluate(c => document.querySelector(c + ' .sbx-play svg path').getAttribute('d') === IC.pause && getComputedStyle(document.querySelector(c + ' .sbx-play svg')).display !== 'none', card));
  await A.w.mouse.move(5, 5);
  await shots(A, 'playstate-feed-playing');
  /* pause from the card */
  await A.w.click(card + ' .sbx-play'); ok('feed card: paused', await waitPlay(A, false));
  await sleep(300); await noBad(A, 'feed: every play button flips back on pause');
  ok('feed card: the pause flips the button, the bars stay where they stopped', await A.w.evaluate(c => document.querySelector(c + ' .sbx-play').getAttribute('aria-label').startsWith('Play') && document.querySelectorAll(c + ' .stm-bars i.on').length > 0, card));
  /* another song */
  await A.w.click(card + ' .sbx-play'); await waitPlay(A);
  const card2 = '#soc-fb .po[data-post="SONGsecond00001"] .sbx'; await A.w.click(card2 + ' .sbx-play'); await until(A, () => sbPostOf() === 'SONGsecond00001' && !audio.paused);
  await sleep(500); await noBad(A, 'feed: another song starts: the first flips back, the second shows Pause');
  ok('feed: exactly one card is live', await A.w.evaluate(() => document.querySelectorAll('#soc-fb .sbx .sbx-play.pp-live').length === 1 && document.querySelector('#soc-fb .po[data-post="SONGsecond00001"] .sbx-play').classList.contains('pp-live')));
  /* from the bottom bar */
  await bar(A); await waitPlay(A, false); await sleep(300); await noBad(A, 'feed: pause from the player bar flips every button');
  await bar(A); await waitPlay(A); await sleep(300); await noBad(A, 'feed: play from the player bar flips every button');
  /* the end of the song */
  await A.w.evaluate(() => { S.prefs.autoNext = false; audio.currentTime = Math.max(0, audio.duration - 0.6); }); await until(A, () => audio.ended || audio.paused, null, 8000); await sleep(600);
  ok('feed: the song ends: every button is back to Play', await until(A, () => !S.playing) && (await audit(A)).bad.length === 0);
  await shots(A, 'playstate-feed-ended');

  /* ---------- Stream tab ---------- */
  await tab(A, 'stream'); await until(A, () => document.querySelectorAll('#soc-fb .po[data-post] .sbx-play').length >= 2);
  ok('stream: Play all is there', await until(A, () => !!document.querySelector('[data-act="stm-playall"]')));
  await A.w.click('[data-act="stm-playall"]'); await waitPlay(A); await sleep(400);
  await noBad(A, 'stream: Play all starts the first song: Play all and that song show Pause');
  ok('stream: Play all reads Pause', await A.w.evaluate(() => /Pause/.test(document.querySelector('[data-act="stm-playall"]').textContent)));
  await shots(A, 'playstate-stream-playing');
  await A.w.click('[data-act="stm-playall"]'); await waitPlay(A, false); await sleep(300);
  await noBad(A, 'stream: Play all again pauses and everything flips back');
  /* the Trending row, in the Feed tab's side card */
  await tab(A, 'feed'); await until(A, () => !!document.querySelector('.stm-tr [data-act="sb-play"]'));
  await A.w.click('.stm-tr [data-act="sb-play"]'); await waitPlay(A); await sleep(400);
  const tr1 = await A.w.evaluate(() => { const b = document.querySelector('.stm-tr [data-act="sb-play"]'); return { live: b.classList.contains('pp-live'), d: b.querySelector('svg path').getAttribute('d') === IC.pause, k: b.dataset.k, lab: b.getAttribute('aria-label') }; });
  ok('trending: the row you started shows Pause + the playing look', tr1.live && tr1.d && /^Pause/.test(tr1.lab), tr1);
  await noBad(A, 'trending: the card and the row agree');
  await shots(A, 'playstate-trending-playing');
  await A.w.hover('.stm-tr [data-act="sb-play"]'); await sleep(200);
  ok('trending: still Pause on hover', await A.w.evaluate(() => document.querySelector('.stm-tr [data-act="sb-play"] svg path').getAttribute('d') === IC.pause));
  await A.w.mouse.move(5, 5); await bar(A); await waitPlay(A, false); await sleep(300); await noBad(A, 'trending: paused: all flip back');

  /* ---------- profile (featured song + the posts) ---------- */
  await A.w.evaluate(() => act('soc-prof', { dataset: { k: 'bob' } })); await until(A, () => !!document.querySelector('.stm-feat [data-act="sb-play"]'));
  await A.w.click('.stm-feat .btn.primary[data-act="sb-play"]'); await waitPlay(A); await sleep(400);
  ok('profile: Play on the featured song reads Pause, and so does its cover', await A.w.evaluate(() => { const b = document.querySelector('.stm-feat .btn[data-act="sb-play"]'), c = document.querySelector('.stm-feat .stm-fc'); return /Pause/.test(b.textContent) && b.classList.contains('pp-live') && c.classList.contains('pp-live') && c.querySelector('.stm-fci path').getAttribute('d') === IC.pause; }));
  await noBad(A, 'profile: every play button agrees');
  await shots(A, 'playstate-profile-playing');
  await A.w.click('.stm-feat .stm-fc'); await waitPlay(A, false); await sleep(300); await noBad(A, 'profile: the cover pauses it, all flip back');
  ok('profile: the cover is a play glyph again', await A.w.evaluate(() => document.querySelector('.stm-feat .stm-fci path').getAttribute('d') === IC.play && /Play/.test(document.querySelector('.stm-feat .btn[data-act="sb-play"]').textContent)));
  await A.w.evaluate(() => { const p = [...document.querySelectorAll('.po[data-post] .sbx-play')][1]; if (p) p.click(); }); await waitPlay(A); await sleep(400); await noBad(A, 'profile: a post below starts: the featured Play, the cover and the post agree'); await bar(A); await waitPlay(A, false);

  /* ---------- community ---------- */
  await A.w.evaluate(() => { if (UI.modal) closeModal(); }); await go(A, 'social'); await tab(A, 'comm'); await until(A, () => !!document.querySelector('#stm-cq'));
  await A.w.evaluate(() => stmCommOpen('synth-lovers')); await until(A, () => !!document.querySelector('.po[data-post="SONGcommunity001"] .sbx-play'));
  await A.w.click('.po[data-post="SONGcommunity001"] .sbx-play'); await waitPlay(A); await sleep(400);
  await noBad(A, 'community: the song post shows Pause while it plays');
  await shots(A, 'playstate-community-playing');
  await A.w.click('.po[data-post="SONGcommunity001"] .sbx-play'); await waitPlay(A, false); await sleep(300); await noBad(A, 'community: paused, flips back');

  /* ---------- Library, collection, CD Player: the local songs of the fixture ---------- */
  await go(A, 'library'); await sleep(800);
  await A.w.evaluate(() => { const c = S.cols[0]; if (c) { S.view = 'collection'; S.colId = c.id; refresh(); } }); await sleep(800);
  ok('collection: the album page shows its songs', await until(A, () => document.querySelectorAll('.row[data-id] .rowplay').length >= 2));
  await A.w.click('[data-act="play-col"].playbig'); await waitPlay(A); await sleep(400);
  ok('collection: the big Play shows Pause and the first row is live', await A.w.evaluate(() => document.querySelector('[data-act="play-col"].playbig').classList.contains('pp-live') && document.querySelector('.row.live .rowplay svg path').getAttribute('d') === IC.pause));
  await noBad(A, 'collection: every play button agrees');
  await shots(A, 'playstate-collection-playing');
  await A.w.hover('[data-act="play-col"].playbig'); await sleep(200);
  ok('collection: still Pause on hover', await A.w.evaluate(() => document.querySelector('[data-act="play-col"].playbig svg path').getAttribute('d') === IC.pause));
  await A.w.mouse.move(5, 5); await A.w.evaluate(() => step(1)); await sleep(700); await noBad(A, 'collection: next song: the row moves, the big Play stays Pause');
  await bar(A); await waitPlay(A, false); await sleep(300); await noBad(A, 'collection: paused: every button back to Play');
  ok('collection: the big Play says Play again', await A.w.evaluate(() => document.querySelector('[data-act="play-col"].playbig').getAttribute('aria-label') === 'Play'));
  /* CD Player */
  await go(A, 'cdplayer'); await sleep(1500);
  await A.w.click('[data-act="cp-pick"]'); await until(A, () => !!document.querySelector('.cp-info'), null, 15000); await sleep(1500);
  ok('cd player: the song panel has Play', await A.w.evaluate(() => !!document.querySelector('[data-act="cp-tpp"]')), await A.w.evaluate(() => ({ v: S.view, cp: (document.querySelector('#main') || {}).innerHTML.slice(0, 300), acts: [...document.querySelectorAll('#main [data-act]')].map(e => e.dataset.act).slice(0, 30) })));
  await A.w.click('[data-act="cp-tpp"]'); await waitPlay(A); await sleep(1500);
  ok('cd player: the panel button shows Pause and wears the playing look while the disc plays', await A.w.evaluate(() => { const b = document.querySelector('[data-act="cp-tpp"]'); return b.classList.contains('pp-live') && b.querySelector('svg path').getAttribute('d') === IC.pause; }));
  await noBad(A, 'cd player: every play button agrees');
  await shots(A, 'playstate-cdplayer-playing');
  await A.w.click('[data-act="cp-tpp"]'); await waitPlay(A, false); await sleep(1500);
  ok('cd player: and Play again after pausing', await A.w.evaluate(() => { const b = document.querySelector('[data-act="cp-tpp"]'); return !b.classList.contains('pp-live') && b.querySelector('svg path').getAttribute('d') === IC.play; }));
  /* ---------- the keys that have no page in this fixture (Store preview rows, Content Drawer, artist page, deck, CD cards, folders): one button each, driven by the player's state ---------- */
  const syn = await A.w.evaluate(() => {
    const t = S.tracks[0], t2 = S.tracks[1], c = S.cols[0], nm = songArtists(t)[0] || 'Nobody', h = document.createElement('div'); h.id = 'pp-syn'; document.body.appendChild(h);
    const kinds = [['sp-prev', `data-id="${t.id}"`, 12], ['cdr-place', `data-src="trk:${t.id}"`, 13], ['dw-song', `data-id="${t.id}"`, 13], ['art-play', `data-k="${nm}"`, 22], ['cdp-play', `data-id="${c.id}"`, 18], ['play-col', `data-id="${c.id}"`, 22], ['ds-play', `data-id="${t.id}"`, 20], ['play', `data-id="${t.id}"`, 16], ['toggle', '', 22]];
    h.innerHTML = kinds.map(([a, at, z]) => `<button data-act="${a}" ${at} aria-label="Play thing">${ico('play', z)} Play</button>`).join('') + `<button data-act="play" data-id="${t2.id}" aria-label="Play other">${ico('play', 16)}</button>`;
    const read = () => [...h.querySelectorAll('button')].map(b => ({ a: b.dataset.act + (b.dataset.id === t2.id ? '#other' : ''), live: b.classList.contains('pp-live'), ic: b.querySelector('svg path').getAttribute('d') === IC.pause ? 'pause' : 'play', al: b.getAttribute('aria-label'), tx: b.textContent.trim() }));
    const out = {}; S.cur = t.id; S.playing = true; if (!c.tracks.includes(t.id)) S.cur = c.tracks[0]; ppPaint(h); out.on = read();
    S.playing = false; ppPaint(h); out.off = read(); const cur = S.cur; S.playing = true; S.cur = t2.id === cur ? t.id : t2.id; ppPaint(h); out.other = read(); S.playing = false; h.remove(); return out; });
  ok('keys: while the song plays every key shows Pause, the playing look and the word Pause', syn.on.every(r => r.a.endsWith('#other') ? !r.live && r.ic === 'play' : r.live && r.ic === 'pause' && /^Pause/.test(r.al)), syn.on.filter(r => !(r.live && r.ic === 'pause')));
  ok('keys: paused: every key is back to Play', syn.off.every(r => !r.live && r.ic === 'play' && /^Play/.test(r.al) && (!r.tx || r.tx === 'Play')), syn.off.filter(r => r.live || r.ic !== 'play'));
  ok('keys: another song playing: the song-specific keys are back to Play', syn.other.filter(r => ['sp-prev', 'cdr-place', 'dw-song', 'ds-play', 'play'].includes(r.a)).every(r => !r.live), syn.other);
  const r = await audit(A); ok('no stray play buttons left unknown to the helper (any view visited)', r.stray.length === 0, r.stray);
  /* ---------- the web page and the phone (/app): Feed song cards, Trending, profiles, and every key of the helper ---------- */
  const { chromium, devices } = require(process.env.PLAYWRIGHT || 'playwright'); const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const fb = who => { const [uid, email] = U[who].split(':'); return 'window.firebase = { initializeApp(){}, auth: Object.assign(() => window.__auth, { GoogleAuthProvider: function(){ this.setCustomParameters = () => {}; } }) };\n'
    + 'window.__auth = { currentUser: { uid: ' + JSON.stringify(uid) + ', displayName: ' + JSON.stringify(who) + ', email: ' + JSON.stringify(email) + ', photoURL: "", getIdToken: async () => ' + JSON.stringify('dev:' + uid + ':' + email) + ' }, getRedirectResult: () => Promise.resolve(), onAuthStateChanged(f) { setTimeout(() => f(this.currentUser), 0); }, signOut: () => Promise.resolve() };'; };
  const webs = [];
  const wopen = async (who, kind, url) => { const ctx = await browser.newContext(kind === 'phone' ? { ...devices['iPhone 13'], colorScheme: 'dark' } : { viewport: { width: 1400, height: 880 }, colorScheme: 'dark' }); const [uid] = U[who].split(':');
    await ctx.addInitScript(uid => { try { localStorage.setItem('compass.walk', '1'); localStorage.setItem('feat.stream', '1'); localStorage.setItem('compass.askedName.' + uid, '1'); } catch (e) { } }, uid);
    await ctx.route('https://www.gstatic.com/**', r => r.fulfill({ contentType: 'application/javascript', body: r.request().url().includes('app-compat') ? fb(who) : '' }));
    const p = await ctx.newPage(), errs = []; p.on('pageerror', e => errs.push(e.message));
    await p.goto(base + url); await p.waitForFunction(() => typeof stmRender === 'function'); const o = { p, ctx, errs, who, kind }; webs.push(o); return o; };
  const wuntil = async (o, fn, arg, ms = 20000) => { const end = Date.now() + ms; for (;;) { try { if (await o.p.evaluate(fn, arg)) return true; } catch (e) { } if (Date.now() > end) return false; await sleep(250); } };
  const wshots = async (o, name) => { if (!SHOTS) return; fs.mkdirSync(SHOTS, { recursive: true }); for (const t of ['light', 'dark']) { await o.p.emulateMedia({ colorScheme: t }); await o.p.evaluate(([t, sc]) => { localStorage.setItem('tone', t); applyTheme(); const e = sc && document.querySelector('.msb-p.pp-live'); if (e) e.scrollIntoView({ block: 'center' }); }, [t, !/trending/.test(name)]); await sleep(500); await o.p.screenshot({ path: path.join(SHOTS, name + '-' + t + '.png') }); } };
  /* what every key on this page shows, against what the player is doing */
  const waudit = o => o.p.evaluate(() => { const vis = e => e.offsetParent !== null && e.getClientRects().length > 0, bad = [], seen = []; const icon = e => { const sv = e.querySelector('svg'); if (!sv) return ''; const d = (sv.querySelector('path') || { getAttribute: () => '' }).getAttribute('d'); return sv.querySelector('rect') || d === 'M8 5v14M16 5v14' ? 'pause' : d === 'M7 4.5v15l13-7.5z' ? 'play' : ''; };
    for (const [sel, f] of PPM) for (const e of document.querySelectorAll(sel)) { if (!vis(e)) continue; let want; try { want = !!f(e); } catch (x) { continue; } const ic = icon(e), al = e.getAttribute('aria-label') || ''; seen.push(sel + '=' + want);
      if (e.classList.contains('pp-live') !== want || (ic && (ic === 'pause') !== want) || (al && (want ? /^Play/.test(al) : /^Pause/.test(al)))) bad.push({ sel, want, ic, live: e.classList.contains('pp-live'), al }); }
    const stray = [...document.querySelectorAll('button svg')].filter(sv => { const d = (sv.querySelector('path') || { getAttribute: () => '' }).getAttribute('d'); return d === 'M7 4.5v15l13-7.5z' || (sv.querySelector('rect') && sv.querySelectorAll('rect').length === 2 && !sv.querySelector('path')); }).map(sv => sv.closest('button')).filter((b, i, a) => b && vis(b) && a.indexOf(b) === i && !b.matches(PPSEL) && !b.closest('#mini, #np, #bar, .pbx, #cd, #pstools')).map(b => (b.className || b.id || b.dataset.stm || '') + ':' + (b.getAttribute('aria-label') || '').slice(0, 30));
    return { bad, seen, stray }; });
  const wbad = async (o, name) => { const r = await waudit(o); ok(name, r.bad.length === 0 && r.seen.length > 0, r); return r; };
  const wplay = (o, on = true) => wuntil(o, on => !!MSB.a && !MSB.a.paused === on && (!on || MSB.a.currentTime > .4), on, 15000);
  const P = await wopen('alice', 'phone', '/app#/stream');
  ok('phone: the Feed shows the song cards', await wuntil(P, () => document.querySelectorAll('.stm .msb .msb-p').length >= 2));
  await P.p.evaluate(() => document.querySelector('.stm .msb[data-msb="SONGnightdrive01"] .msb-p').click());
  ok('phone: the song card plays for real', await wplay(P));
  ok('phone: its key shows Pause, the word Pause and the playing look', await P.p.evaluate(() => { const b = document.querySelector('.msb[data-msb="SONGnightdrive01"] .msb-p'); return b.classList.contains('pp-live') && /^Pause/.test(b.getAttribute('aria-label')) && !!b.querySelector('rect'); }));
  await sleep(2600);
  ok('phone: the waveform fills with the accent as the song plays, a playhead line at the front, the rest dim', await P.p.evaluate(() => { const w = document.querySelector('.msb[data-msb="SONGnightdrive01"] .stm-bars'), bs = [...w.querySelectorAll('i')], on = bs.filter(x => x.classList.contains('on')), ph = getComputedStyle(w, '::after'); return on.length > 0 && on.length < bs.length / 2 && bs[0].dataset.f === '100%' && bs[bs.length - 1].dataset.f === '0%' && /gradient/.test(getComputedStyle(bs[0]).backgroundImage) && +ph.opacity === 1 && parseFloat(ph.left) > 0; }));
  ok('phone: the times move and the total shows', await P.p.evaluate(() => { const b = document.querySelector('.msb[data-msb="SONGnightdrive01"]'); return b.querySelector('.msb-t').textContent !== '0:00' && /^\d+:\d\d$/.test(b.querySelector('.msb-td').textContent) && b.querySelector('.msb-td').textContent !== '0:00'; }));
  const pw1 = await P.p.evaluate(() => document.querySelectorAll('.msb[data-msb="SONGnightdrive01"] .stm-bars i.on').length); await sleep(2200);
  ok('phone: and keeps moving', (await P.p.evaluate(() => document.querySelectorAll('.msb[data-msb="SONGnightdrive01"] .stm-bars i.on').length)) > pw1);
  await wbad(P, 'phone: every play key agrees (song playing)');
  await wshots(P, 'playstate-phone-feed-playing');
  /* Trending today (For you): the row has a key of its own */
  ok('phone: the Trending row has a play key, and the playing song shows Pause on it', await P.p.evaluate(() => { const b = document.querySelector('.stm-tr .stm-pl[data-k="SONGnightdrive01"]'); return !!b && b.classList.contains('pp-live') && !!b.querySelector('rect'); }));
  await P.p.evaluate(() => document.querySelector('.msb[data-msb="SONGnightdrive01"] .msb-p').click()); ok('phone: tap the card key again: paused', await wplay(P, false)); await sleep(300);
  await wbad(P, 'phone: paused: every key is back to Play');
  await P.p.evaluate(() => document.querySelector('.stm-tr .stm-pl[data-k="SONGsecond00001"]').click()); ok('phone: a Trending row plays its song', await wplay(P) && await P.p.evaluate(() => MSB.id === 'SONGsecond00001'));
  await sleep(500); await wbad(P, 'phone: the other song: its row and card show Pause, the first card is back to Play');
  await wshots(P, 'playstate-phone-trending-playing');
  await P.p.evaluate(() => document.querySelector('.stm-tr .stm-pl[data-k="SONGsecond00001"]').click()); await wplay(P, false); await sleep(300); await wbad(P, 'phone: the row pauses it, all flip back');
  /* the end of the song */
  await P.p.evaluate(() => document.querySelector('.msb[data-msb="SONGnightdrive01"] .msb-p').click()); await wplay(P);
  await P.p.evaluate(() => { MSB.a.currentTime = Math.max(0, MSB.a.duration - 0.6); }); await wplay(P, false); await sleep(900);
  await wbad(P, 'phone: the song ends: every key is back to Play');
  /* a profile page (the waveform used to move only on the Stream page) */
  await P.p.evaluate(() => { location.hash = '#/u/bob'; }); await wuntil(P, () => !!document.querySelector('.msb[data-msb] .msb-p'), null, 15000); await sleep(800);
  await P.p.evaluate(() => document.querySelector('.msb[data-msb] .msb-p').click()); await wplay(P); await sleep(2800);
  ok('phone: on a profile page the progress moves too', await P.p.evaluate(() => { const b = document.querySelector('.msb[data-msb="' + MSB.id + '"]'); if (!b) return false; const w = b.querySelector('.stm-bars'); return w ? w.querySelectorAll('i.on').length > 0 : +b.querySelector('.msb-s').value > 1; }));
  await wshots(P, 'playstate-phone-profile-playing');
  await P.p.evaluate(() => MSB.a.pause());
  /* the keys that have no page in this fixture: one button each, driven by the player's state */
  const wsyn = await P.p.evaluate(() => {
    const h = document.createElement('div'); h.id = 'pp-syn'; document.body.appendChild(h);
    const sv = k => k === 'play' ? I.play : I.pause, kinds = [['pwplay', 'id', 'x'], ['pl', 'id', 'x'], ['playk', 'data-playk', ''], ['fplay', 'data-fplay', 'F1'], ['apk', 'data-apk', 'REL1']];
    h.innerHTML = '<button id="pwplay" aria-label="Play">' + I.play + '</button><button class="pbtn" data-playk="1" data-k="dig:REL1" aria-label="Play Album">' + I.play + '</button><button class="rplay" data-fplay="F1" aria-label="Play" title="Play">' + I.play + '</button><button class="rplay ap-pk" data-apk="REL1" aria-label="Play Album" title="Play">' + I.play + '</button>';
    const read = () => [...h.querySelectorAll('button')].map(b => ({ b: b.id || b.className, live: b.classList.contains('pp-live'), ic: b.querySelector('rect') ? 'pause' : 'play', al: b.getAttribute('aria-label') }));
    const out = {}, was = { i: Q.i, list: Q.list, rel: Q.rel, st: { open: st.open, proj: st.proj } }; Q.list = [{ k: 'k', rel: 'REL1', file: 'f' }]; Q.i = 0; Q.rel = 'REL1'; st.open = 'REL1';
    Object.defineProperty(A, 'paused', { get: () => false, configurable: true }); ppPaint(h); out.on = read();
    Object.defineProperty(A, 'paused', { get: () => true, configurable: true }); ppPaint(h); out.off = read();
    Q.rel = 'f:F1'; Object.defineProperty(A, 'paused', { get: () => false, configurable: true }); ppPaint(h); out.folder = read();
    Q.rel = 'other'; Object.defineProperty(A, 'paused', { get: () => false, configurable: true }); ppPaint(h); out.other = read();
    delete A.paused; Q.i = was.i; Q.list = was.list; Q.rel = was.rel; st.open = was.st.open; h.remove(); return out; });
  ok('phone keys: the page key, the Library card and the album key show Pause while their album plays (the folder key does not)', wsyn.on.every(r => r.b === 'rplay' ? !r.live && r.ic === 'play' : r.live && r.ic === 'pause' && /^Pause/.test(r.al)), wsyn.on);
  ok('phone keys: while the folder plays its key shows Pause', wsyn.folder.filter(r => r.live).length === 1 && wsyn.folder.some(r => r.b === 'rplay pp-live' && r.ic === 'pause'), wsyn.folder);
  ok('phone keys: paused: all back to Play', wsyn.off.every(r => !r.live && r.ic === 'play' && /^Play/.test(r.al)), wsyn.off);
  ok('phone keys: another album plays: all back to Play', wsyn.other.every(r => !r.live && r.ic === 'play'), wsyn.other);
  /* the wide web page */
  const WB = await wopen('alice', 'wide', '/app#/stream');
  ok('web (wide): the Feed song cards show', await wuntil(WB, () => document.querySelectorAll('.stm .msb .msb-p').length >= 2));
  await WB.p.evaluate(() => document.querySelector('.stm .msb[data-msb="SONGnightdrive01"] .msb-p').click()); ok('web (wide): plays', await wplay(WB)); await sleep(2400);
  await wbad(WB, 'web (wide): every play key agrees (song playing)');
  ok('web (wide): the waveform moves', await WB.p.evaluate(() => document.querySelectorAll('.msb[data-msb="SONGnightdrive01"] .stm-bars i.on').length > 0));
  await wshots(WB, 'playstate-web-feed-playing');
  await WB.p.evaluate(() => document.querySelector('.stm .msb[data-msb="SONGnightdrive01"] .msb-p').click()); await wplay(WB, false); await sleep(300); await wbad(WB, 'web (wide): paused: all flip back');
  { const r = await waudit(P); ok('phone: no play key unknown to the helper on the pages visited', r.stray.length === 0, r.stray); }
  for (const o of webs) { const e = o.errs.filter(x => !/ERR_|status of 40[34]|gstatic|favicon|\/v1\/(msg|me|hub)/.test(x)); ok(`no page errors (${o.who} ${o.kind} web)`, e.length === 0, e); await o.ctx.close(); } await browser.close();
  for (const o of apps) { const e = o.errs.filter(x => !/\/sounds\/|ERR_FILE_NOT_FOUND|status of 40[34]/.test(x)); ok(`no page errors (${o.who})`, e.length === 0, e); }
  for (const o of apps) await o.app.close().catch(() => { });
  fs.rmSync(TMP, { recursive: true, force: true }); await mf.dispose();
  console.log(fails ? `\n${fails} failed` : '\nall passed'); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
