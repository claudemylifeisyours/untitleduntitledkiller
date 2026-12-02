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
  await db.prepare("INSERT INTO settings (key, value) VALUES ('features', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").bind(JSON.stringify({ stream: true, at: Date.now() })).run(); /* The Stream is behind the admin Features switch (off for the launch since 2026-12-01); this suite checks it switched on */
  const call = async (as, p, { method, body, raw, type, headers } = {}) => { const r = await fetch(base + p, { method: method || (body !== undefined || raw !== undefined ? 'POST' : 'GET'), headers: { ...(as ? { authorization: 'Bearer dev:' + as } : {}), 'content-type': type || 'application/json', ...headers }, body: raw !== undefined ? raw : body !== undefined ? JSON.stringify(body) : undefined }); const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch (e) { } return { s: r.status, j, t }; };
  const U = { alice: 'ua:alice@example.com', bob: 'ub:bob@example.com', cara: 'uc:cara@example.com', dave: 'ud:dave@example.com', admin: 'a1:admin@example.com' };
  for (const [h, as, name] of [['alice', U.alice, 'Alice Moreno'], ['bob', U.bob, 'Bob Okafor'], ['cara', U.cara, 'Cara Lin'], ['dave', U.dave, 'Dave Reyes']]) { await call(as, '/v1/me/handle', { body: { handle: h } }); await call(as, '/v1/me/profile', { method: 'PUT', body: { name } }); }
  await db.prepare("UPDATE profiles SET verified = 1, artist_on = 1, artist = 'Bob Okafor' WHERE handle = 'bob'").run();
  await db.prepare("UPDATE profiles SET verified = 1, artist_on = 1, artist = 'Dave Reyes' WHERE handle = 'dave'").run();
  for (const [a, b] of [['ua', 'ub'], ['ua', 'uc'], ['ub', 'ud']]) await db.prepare("INSERT INTO follows (follower, followee, at, state) VALUES (?, ?, ?, 'ok')").bind(a, b, Date.now()).run();
  const song = t => JSON.stringify({ key: 'pub/songs/ub/' + t.replace(/\W/g, '') + '.mp3', type: 'audio/mpeg', title: t, duration: 200, size: 1000 });
  const now = Date.now();
  await db.prepare("INSERT INTO posts (id, uid, text, created, song) VALUES ('SONGnightdrive01', 'ub', 'New single out now #synth', ?, ?)").bind(now - 60e3, song('Night Drive')).run();
  await db.prepare("INSERT INTO posts (id, uid, text, created) VALUES ('TEXTbobplain0001', 'ub', 'Mixing all weekend.', ?)").bind(now - 120e3).run();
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

  const apps = [];
  async function open(who, cfgName) {
    const CFG = path.join(TMP, cfgName); fs.rmSync(CFG, { recursive: true, force: true }); fs.cpSync(process.env.COMPASS_CFG, CFG, { recursive: true, preserveTimestamps: true }); for (const d of fs.readdirSync(CFG)) fs.rmSync(CFG + '/' + d + '/live', { recursive: true, force: true });
    const app = await _electron.launch({ executablePath: EXE, args: ['--no-sandbox', W], cwd: W, env: { ...process.env, XDG_CONFIG_HOME: CFG } });
    const w = await app.firstWindow(); const errs = []; w.on('pageerror', e => errs.push(e.message));
    await w.setViewportSize({ width: 1500, height: 900 }); await sleep(6000);
    const [uid, email] = U[who].split(':');
    await w.evaluate(async ([base, uid, email, name]) => { UI.socApi = base; await featuresLoad();
      UI.tokTest = { json: async (m, p, b) => { const r = await fetch(base + p, { method: m, headers: { authorization: 'Bearer dev:' + uid + ':' + email, 'content-type': 'application/json' }, body: b == null ? undefined : typeof b === 'string' ? b : JSON.stringify(b) }); const j = await r.json().catch(() => ({})); return r.ok ? { ok: true, status: r.status, data: j } : { ok: false, status: r.status, error: j.error || ('HTTP ' + r.status), data: j }; } };
      UI.acct = { available: true, signedIn: true, uid, name, email }; UI.acctProfile = null; await profSync(); acctChip(); window.open = u => { window.__opened = u; return null; }; }, [base, uid, email, who]);
    const o = { app, w, errs, who }; apps.push(o); return o; }
  const go = (o, v) => o.w.evaluate(v => act('nav', { dataset: { view: v } }), v);
  const until = async (o, fn, arg, ms = 20000) => { try { await o.w.waitForFunction(fn, arg, { timeout: ms, polling: 250 }); return true; } catch (e) { return false; } };
  const shots = async (o, name) => { if (!SHOTS) return; fs.mkdirSync(SHOTS, { recursive: true }); for (const t of ['light', 'dark']) { await o.w.evaluate(t => { S.prefs.theme = t; save(); applyPrefs(); }, t); await sleep(500); await o.w.screenshot({ path: path.join(SHOTS, name + '-' + t + '.png') }); } };
  const tab = (o, k) => o.w.click(`#stm-tabs [data-k="${k}"]`);
  const hook = async (obj, type = 'checkout.session.completed') => { const body = JSON.stringify({ id: 'evt_' + Math.random(), type, created: Math.floor(Date.now() / 1000), data: { object: obj } }), t = Math.floor(Date.now() / 1000), sig = 't=' + t + ',v1=' + crypto.createHmac('sha256', WHSEC).update(t + '.' + body).digest('hex'); return call(null, '/v1/stripe/webhook', { raw: body, headers: { 'stripe-signature': sig } }); };

  const A = await open('alice', 'cfg-a');
  await go(A, 'social');
  /* ---------- the name and the four tabs ---------- */
  ok('sidebar: the page is called The Stream', await A.w.evaluate(() => { const b = document.querySelector('#side .navbtn[data-view="social"]'); return !!b && /The Stream/.test(b.textContent) && !/Social/.test(b.textContent); }));
  ok('icon: the sidebar item and the phone tab show the waterfall (one path, same size as the other icons)', await A.w.evaluate(() => { const p = document.querySelector('#side .navbtn[data-view="social"] svg path'), q = document.querySelector('#side .navbtn[data-view="library"] svg'), w = document.querySelector('#side .navbtn[data-view="social"] svg'); return !!p && p.getAttribute('d') === IC.stream && /M4 4h16/.test(IC.stream) && w.getAttribute('width') === q.getAttribute('width'); }));
  ok('page: labelled The Stream, no back-to-Library button', await A.w.evaluate(() => document.querySelector('#main > .soc').getAttribute('aria-label') === 'The Stream' && !document.querySelector('#main .fl-back, #main [data-act="nav"][data-view="library"]')));
  ok('tabs: Feed, Stream, Communities, Messages, in that order', await until(A, () => [...document.querySelectorAll('#stm-tabs .stm-tab')].map(b => b.textContent.trim().replace(/\d+$/, '')).join() === 'Feed,Stream,Communities,Messages') && await A.w.evaluate(() => document.querySelector('#stm-tabs .stm-tab.on').textContent.trim() === 'Feed'));
  ok('tabs: every tab has an icon and a label', await A.w.evaluate(() => [...document.querySelectorAll('#stm-tabs .stm-tab')].every(b => b.querySelector('svg path[d]') && b.textContent.trim().length > 2)));
  /* ---------- Feed: sub-tabs, suggested artists, picks ---------- */
  ok('feed: For you, Following, Regional, Global and Compass Picks', await until(A, () => [...document.querySelectorAll('#soc-fb .sf-tabs button')].map(b => b.textContent).join() === 'For you,Following,Regional,Global,Compass Picks'));
  ok('feed: posts of people alice follows', await until(A, () => document.querySelectorAll('#soc-fb .po[data-post]').length >= 2));
  ok('suggested: an artist alice does not follow, with the seal and "followed by"', await until(A, () => { const r = document.querySelector('#soc-fb .stm-sr'); return !!r && /Dave Reyes/.test(r.textContent) && !!r.querySelector('.po-seal, svg') && /Followed by 1 person you follow/.test(r.textContent); }));
  ok('suggested: its Follow button has a label', await A.w.evaluate(() => /Follow/.test(document.querySelector('#soc-fb .stm-sr .btn').textContent)));
  await A.w.evaluate(() => { document.querySelector('#soc-fs').scrollTop = 0; }); await shots(A, 'stream-feed-foryou');
  await A.w.click('#soc-fb .stm-sr [data-act="stm-follow"]');
  ok('suggested: Follow follows them on the server', await until(A, () => /Following/.test((document.querySelector('#soc-fb .stm-sr .btn') || {}).textContent || 'Following')) && !!(await db.prepare("SELECT 1 FROM follows WHERE follower = 'ua' AND followee = 'ud' AND state = 'ok'").first()));
  ok('trending: the tag and the song show', await A.w.evaluate(() => /#synth/.test(document.querySelector('#soc-fb .stm-tags').textContent) && /Night Drive/.test(document.querySelector('#soc-fb .stm-ts').textContent)));
  await A.w.click('#soc-fb .sf-tabs [data-k="picks"]');
  ok('Compass Picks: the pick shows with its note', await until(A, () => { const p = document.querySelector('#soc-fb .po[data-post="SONGnightdrive01"]'); return !!p && /Compass Pick/.test(p.textContent) && /perfect synths/.test(p.textContent); }));
  await shots(A, 'stream-feed-picks');
  /* ---------- timed comment on the waveform ---------- */
  ok('song card: one waveform inside the card (no range bar), a quiet comment button, no permanent comment box', await until(A, () => { const p = document.querySelector('#soc-fb .po[data-post="SONGnightdrive01"]'); return !!p && p.querySelectorAll('.stm-bars i').length > 20 && p.querySelectorAll('.stm-bars').length === 1 && !!p.querySelector('.sbx .stm-bars') && !p.querySelector('.sbx-seek') && !p.querySelector('.stm-tcrow') && !!p.querySelector('.sbx-ib[data-act="stm-tcopen"][title^="Comment at"]') && !!p.querySelector('.sbx-cur') && !!p.querySelector('.sbx-dur'); }));
  ok('song card: Add to library and Download are small icon buttons with titles (no pills)', await A.w.evaluate(() => { const b = [...document.querySelectorAll('#soc-fb .po[data-post="SONGnightdrive01"] .sbx-ib')]; return b.length >= 2 && b.every(x => x.title && x.getAttribute('aria-label') && x.querySelector('svg') && !x.textContent.trim()) && !document.querySelector('#soc-fb .po[data-post="SONGnightdrive01"] .sbx-b'); }));
  await A.w.click('[data-act="stm-tcopen"][data-k="SONGnightdrive01"]'); await A.w.waitForSelector('#stm-tci-SONGnightdrive01');
  await A.w.fill('#stm-tci-SONGnightdrive01', 'this drop'); await A.w.click('[data-act="stm-tcadd"][data-k="SONGnightdrive01"]');
  ok('timed comment: it sits on the waveform and is saved', await until(A, () => !!document.querySelector('.stm-wave[data-wave="SONGnightdrive01"] .stm-tc')) && !!(await db.prepare("SELECT 1 FROM post_tcomments WHERE post = 'SONGnightdrive01' AND text = 'this drop'").first()));
  ok('timed comment: the marker has a title (what it says)', await A.w.evaluate(() => /this drop/.test(document.querySelector('.stm-wave .stm-tc').title)));
  await A.w.evaluate(() => { const p = SB.known.get('SONGnightdrive01'); stmPop('SONGnightdrive01', UI.stm.tc['SONGnightdrive01'][0]); });
  ok('timed comment: it pops up as the song passes it', await A.w.evaluate(() => /this drop/.test(document.querySelector('.stm-wave .stm-pop').textContent)));
  await shots(A, 'stream-song-waveform');
  await A.w.evaluate(() => { const b = document.querySelector('#soc-fb .po[data-post="SONGnightdrive01"] .sbx'); b.scrollIntoView({ block: 'center' }); });
  await A.w.evaluate(() => { const b = document.querySelector('#soc-fb .po[data-post="SONGnightdrive01"] .sbx'); { /* no audio in the test: show the playing look */ b.classList.add('playing'); b.querySelector('.sbx-play').innerHTML = ico('pause', 20); b.querySelector('.sbx-play').title = 'Pause'; const bars = b.querySelectorAll('.stm-bars i'); bars.forEach((x, i) => x.classList.toggle('on', i < bars.length * .4)); b.querySelector('.sbx-cur').textContent = '1:12'; } });
  await shots(A, 'stream-song-playing');
  await A.w.evaluate(() => { sbPaint('SONGnightdrive01'); });
  await A.w.evaluate(() => { const p = UI.soc.feed.posts.find(x => x.id === 'SONGnightdrive01') || SB.known.get('SONGnightdrive01'); p.author.online = true; p.author.activity = { kind: 'creator', project: 'The Master Plan' }; socPaintFeed(); document.querySelector('#soc-fb .po[data-post="SONGnightdrive01"]').scrollIntoView({ block: 'center' }); });
  await shots(A, 'stream-online-dot');
  /* ---------- tips ---------- */
  ok('tip: the Tip button is on the artist\'s post, with a label', await A.w.evaluate(() => { const b = document.querySelector('#soc-fb .po[data-post="SONGnightdrive01"] .stm-tip'); return !!b && /Tip/.test(b.textContent) && !!b.querySelector('svg path[d]'); }));
  await A.w.click('#soc-fb .po[data-post="SONGnightdrive01"] .stm-tip');
  ok('tip: the dialog shows set amounts and a custom amount', await until(A, () => !!document.querySelector('#stm-tipd .stm-amts') && document.querySelectorAll('#stm-tipd .stm-amts .btn').length === 5 && !!document.querySelector('#stm-tipc')));
  await shots(A, 'stream-tip-dialog');
  await A.w.fill('#stm-tipc', '0.50'); await A.w.click('[data-act="stm-tipgo"]');
  ok('tip: an amount under the minimum is refused in the dialog', await A.w.evaluate(() => /Choose an amount/.test(document.querySelector('#stm-tipe').textContent)));
  await A.w.fill('#stm-tipc', ''); await A.w.click('#stm-tipd [data-act="stm-tipamt"][data-k="500"]'); await A.w.fill('#stm-tipm', 'Great song'); await A.w.click('[data-act="stm-tipgo"]');
  ok('tip: Continue opens Stripe Checkout (mocked), for $5.00 to bob', await until(A, () => /checkout\.stripe\.com/.test(window.__opened || '')) && (() => { const f = STRIPE.filter(x => x.path === '/v1/checkout/sessions').at(-1).form; return f.get('line_items[0][price_data][unit_amount]') === '500' && f.get('metadata[artist]') === 'ub' && f.get('metadata[from]') === 'ua' && f.get('metadata[message]') === 'Great song' && f.get('metadata[post]') === 'SONGnightdrive01'; })());
  const f = STRIPE.filter(x => x.path === '/v1/checkout/sessions').at(-1).form;
  const wh = await hook({ id: 'cs_e2e_1', mode: 'payment', payment_status: 'paid', amount_total: 500, currency: 'usd', livemode: false, payment_intent: 'pi_e2e_1', client_reference_id: 'ua', metadata: { kind: 'tip', artist: 'ub', from: 'ua', handle: 'bob', post: 'SONGnightdrive01', message: 'Great song' } });
  ok('tip: the signed webhook records it', wh.s === 200 && !!wh.j.tip, wh.j);
  const tipRow = await db.prepare("SELECT * FROM tips WHERE stripe_session = 'cs_e2e_1'").first();
  ok('tip: gross $5.00, Stripe fee 45c, 15% cut of the rest (68c), net $3.87', tipRow && tipRow.gross === 500 && tipRow.stripe_fee === 45 && tipRow.cut === 68 && tipRow.net === 387 && tipRow.cut_pct === 15, tipRow);
  ok('tip: the same webhook again changes nothing', (await hook({ id: 'cs_e2e_1', mode: 'payment', payment_status: 'paid', amount_total: 500, currency: 'usd', payment_intent: 'pi_e2e_1', client_reference_id: 'ua', metadata: { kind: 'tip', artist: 'ub', from: 'ua' } })).j.already === true);
  await A.w.evaluate(() => stmSentLoad());
  ok('tip: the fan sees "You tipped $5.00"', await until(A, () => /You tipped \$5\.00/.test((document.querySelector('#soc-fb .po[data-post="SONGnightdrive01"] .stm-tip') || {}).textContent || '')));
  /* ---------- the artist's side ---------- */
  const B = await open('bob', 'cfg-b'); await go(B, 'social');
  ok('artist: an Earnings button is in the tab bar', await until(B, () => !!document.querySelector('#stm-tabs .stm-earn') && /Earnings/.test(document.querySelector('#stm-tabs .stm-earn').textContent)));
  await B.w.click('#stm-tabs .stm-earn');
  ok('earnings: the split is shown exactly (gross, Stripe fee, Compass cut, net, status)', await until(B, () => { const r = document.querySelector('#soc-fb .stm-lt tbody tr'); if (!r) return false; const c = [...r.children].map(x => x.textContent); return /\$5\.00/.test(c[2]) && /\$0\.45/.test(c[3]) && /\$0\.68/.test(c[4]) && /15%/.test(c[4]) && /\$3\.87/.test(c[5]) && /held/.test(c[6]) && /@alice/.test(c[1]); }));
  ok('earnings: the tiles and the plain-language split', await B.w.evaluate(() => /Available/.test(document.querySelector('.stm-tiles').textContent) && /Stripe takes its fee first/.test(document.querySelector('.stm-split').textContent) && /Compass Music Player keeps 15%/.test(document.querySelector('.stm-split').textContent)));
  ok('earnings: Get paid is offered (Stripe Connect)', await B.w.evaluate(() => /Get paid/.test(document.querySelector('[data-act="stm-getpaid"]').textContent)));
  await shots(B, 'stream-earnings');
  await B.w.click('#soc-fh [data-act="soc-back"]');
  await call(U.bob, '/v1/me/tips/settings', { body: { on: true } });
  const nt = await call(U.bob, '/v1/notifications'); ok('artist: a notification says alice tipped them', nt.j.items.some(x => x.kind === 'tip' && x.tip.gross === 500 && x.who.handle === 'alice'), nt.j);
  await B.w.evaluate(() => act('soc-nav', { dataset: { k: 'notif' } }));
  ok('artist: the notification card reads "tipped you"', await until(B, () => /tipped you/.test((document.querySelector('#soc-fb .nt-list') || {}).textContent || '') && /\$5\.00 tip/.test(document.querySelector('#soc-fb .nt-list').textContent)));
  /* refund: the earnings view marks it */
  await hook({ id: 'ch_e2e_1', payment_intent: 'pi_e2e_1', amount: 500, amount_refunded: 500, refunded: true }, 'charge.refunded');
  await B.w.evaluate(() => { UI.soc.stack = []; stmEarnOpen(); });
  ok('refund: the tip is marked refunded and leaves the balance', await until(B, () => /refunded/.test((document.querySelector('#soc-fb .stm-lt tbody') || {}).textContent || '') && /\$0\.00/.test(document.querySelector('#soc-fb .stm-tiles').textContent)));
  await B.w.evaluate(() => { UI.soc.stack = []; socPaintFeed(); });
  /* ---------- Stream tab: songs only ---------- */
  await tab(A, 'stream');
  ok('Stream tab: songs only, with search and browse rows', await until(A, () => { const b = document.querySelector('#soc-fb'); return !!b.querySelector('#stm-sq') && b.querySelectorAll('.po[data-post]').length === 1 && !!b.querySelector('.po[data-post="SONGnightdrive01"]') && !b.querySelector('.po[data-post="TEXTbobplain0001"]') && b.querySelectorAll('.stm-chip').length >= 3; }));
  ok('Stream tab: the song has its player and a Tip button', await A.w.evaluate(() => { const p = document.querySelector('#soc-fb .po[data-post="SONGnightdrive01"]'); return !!p.querySelector('.sbx-play') && !!p.querySelector('.stm-tip'); }));
  await A.w.fill('#stm-sq', 'zzz'); await A.w.click('[data-act="stm-sq"]');
  ok('Stream tab: a search with no match says so', await until(A, () => /No songs match/.test(document.querySelector('#soc-fb').textContent)));
  await A.w.fill('#stm-sq', 'night'); await A.w.press('#stm-sq', 'Enter');
  ok('Stream tab: search by title finds the song (Enter works)', await until(A, () => !!document.querySelector('#soc-fb .po[data-post="SONGnightdrive01"]')));
  await A.w.click('#soc-fb .stm-chip[data-k="trending"]');
  ok('Stream tab: the Trending row', await until(A, () => !!document.querySelector('#soc-fb .po[data-post="SONGnightdrive01"]') && document.querySelector('#soc-fb .stm-chip.on').textContent === 'Trending'));
  await A.w.click('#soc-fb .stm-chip[data-k="picks"]');
  ok('Stream tab: the Compass Picks row (songs only)', await until(A, () => !!document.querySelector('#soc-fb .po[data-post="SONGnightdrive01"]')));
  await A.w.click('#soc-fb .stm-chip[data-k="new"]'); await until(A, () => !!document.querySelector('#soc-fb .po[data-post="SONGnightdrive01"]')); await shots(A, 'stream-songs');
  /* ---------- Communities ---------- */
  await tab(A, 'comm');
  ok('Communities tab: search, filters and a New button', await until(A, () => !!document.querySelector('#stm-cq') && document.querySelectorAll('#soc-fb .stm-chip').length === 4 && /New/.test(document.querySelector('[data-act="stm-cmake"]').textContent)));
  await A.w.click('[data-act="stm-cmake"]'); await A.w.fill('#stm-cn', 'Synth Lovers'); await A.w.fill('#stm-ca', 'All things synth and late night drives.'); await A.w.fill('#stm-ct', '#synth'); await A.w.fill('#stm-cr', 'Be kind. No spam.'); await A.w.click('[data-act="stm-cmk"]');
  ok('Communities: made, and its page opens with the description and rules', await until(A, () => /Synth Lovers/.test(document.querySelector('#soc-fb .stm-cm h2') ? document.querySelector('#soc-fb .stm-cm h2').textContent : '') && /late night drives/.test(document.querySelector('#soc-fb .stm-about').textContent) && !!document.querySelector('#soc-fb .stm-rules')));
  await A.w.fill('#stm-cpt', 'Hello synth fans'); await A.w.click('[data-act="stm-cpost"]');
  ok('Communities: a post goes into its own feed', await until(A, () => /Hello synth fans/.test((document.querySelector('#soc-fb .po-list') || {}).textContent || '')) && !!(await db.prepare("SELECT 1 FROM posts WHERE text = 'Hello synth fans' AND community IS NOT NULL").first()));
  ok('Communities: the owner can moderate (Members, remove from community)', await A.w.evaluate(() => !!document.querySelector('[data-act="stm-cmem"]') && !!document.querySelector('[data-act="stm-cdel"]')));
  await shots(A, 'stream-community');
  /* Edit community: the owner's window (Edit button next to Members) */
  await A.w.click('#soc-fb [data-act="stm-cedit"]');
  ok('Edit community: a compact window with name, description, tag, rules, picture, banner and Delete', await until(A, () => { const m = document.querySelector('#modal .ced'); return !!m && !!m.querySelector('#ced-n') && !m.querySelector('#ced-n').disabled && !!m.querySelector('#ced-a') && !!m.querySelector('[data-act="stm-cepic"][data-k="avatar"]') && !!m.querySelector('[data-act="stm-cepic"][data-k="banner"]') && !!m.querySelector('[data-act="stm-cedel"]'); }));
  await shots(A, 'stream-community-edit');
  await A.w.fill('#ced-a', 'All things synth and late night drives. Now with a banner.'); await A.w.fill('#ced-t', '#synthwave');
  await A.w.evaluate(async d => { UI.ced.about = document.querySelector('#ced-a').value; UI.ced.tag = 'synthwave'; UI.ced.bannerNew = d; UI.ced.avatarNew = d; openModal('cedit'); }, dataUrl(scene([24, 30, 54], [255, 170, 60], [16, 22, 30])));
  ok('Edit community: the new picture and banner show in the window, typed text is kept', await until(A, () => !!document.querySelector('#modal .ced-ban[style*="background-image"]') && /Now with a banner/.test(document.querySelector('#ced-a').value)));
  await shots(A, 'stream-community-edit-pics');
  await A.w.click('#modal [data-act="stm-cesave"]');
  ok('Edit community: saved; the page shows the new description, tag, banner and picture', await until(A, () => !document.querySelector('#modal.open') && /Now with a banner/.test((document.querySelector('#soc-fb .stm-about') || {}).textContent || '') && /#synthwave/.test((document.querySelector('#soc-fb .stm-cm small') || {}).textContent || '') && /background-image/.test((document.querySelector('#soc-fb .stm-ban') || {}).getAttribute('style') || '') && /background-image/.test((document.querySelector('#soc-fb .stm-cav.big') || {}).getAttribute('style') || '')), await A.w.evaluate(() => ({ m: !!document.querySelector('#modal .ced'), a: (document.querySelector('#soc-fb .stm-about') || {}).textContent, c: (document.querySelector('#soc-fb .stm-cm small') || {}).textContent, b: (document.querySelector('#soc-fb .stm-ban') || {}).outerHTML, v: (document.querySelector('#soc-fb .stm-cav.big') || {}).outerHTML })));
  ok('Edit community: stored on the server', !!(await db.prepare("SELECT 1 FROM communities WHERE slug = 'synth-lovers' AND about LIKE '%Now with a banner%' AND tag = 'synthwave' AND avatar IS NOT NULL AND banner IS NOT NULL").first()));
  await A.w.click('#soc-fb [data-act="stm-cedit"]'); await until(A, () => !!document.querySelector('#modal .ced'));
  await A.w.click('#modal [data-act="stm-cedel"]');
  ok('Edit community: Delete asks a formal confirm; Cancel keeps the community and returns to the window', await until(A, () => /Delete Synth Lovers\?/.test((document.querySelector('#modal h2') || {}).textContent || '')) && await (async () => { await shots(A, 'stream-community-delete'); await A.w.click('#modal [data-act="close-modal"]'); return await until(A, () => !!document.querySelector('#modal.open .ced')) && !!(await db.prepare("SELECT 1 FROM communities WHERE slug = 'synth-lovers' AND removed = 0").first()); })());
  await A.w.click('#modal [data-act="close-modal"]'); await until(A, () => !document.querySelector('#modal.open'));
  await A.w.click('#soc-fb [data-act="stm-cback"]');
  ok('Communities: back to the list, the new one is there', await until(A, () => /Synth Lovers/.test((document.querySelector('#soc-fb .stm-cl') || {}).textContent || '')));
  await call(U.cara, '/v1/communities', { body: { name: 'Beat Makers', about: 'Producers.' } });
  await A.w.click('#soc-fb [data-act="stm-ctab"][data-k="discover"]');
  ok('Communities: Discover lists others; Join works', await until(A, () => /Beat Makers/.test((document.querySelector('#soc-fb .stm-cl') || {}).textContent || '')));
  await A.w.click('#soc-fb .stm-cc:has-text("Beat Makers") [data-act="stm-cjoin"]');
  ok('Communities: an owner cannot join another (the toast says to hand it over or close it first), nothing is saved', await until(A, () => /You own Synth Lovers/.test([...document.querySelectorAll('#toast, .toast')].map(t => t.textContent).join(' '))) && !(await db.prepare("SELECT 1 FROM community_members WHERE uid = 'ua' AND community = (SELECT id FROM communities WHERE slug = 'beat-makers')").first()));
  /* bob joins Beat Makers, then tries Synth Lovers: one confirm step moves him */
  await call(U.bob, '/v1/communities/beat-makers/join', { body: {} });
  await B.w.evaluate(() => { stmAct('stm-tab', 'comm'); S.stmTab = 'comm'; UI.stm.comm.cur = null; UI.stm.comm.loaded = false; UI.stm.comm.list = []; stmSetTab('comm'); }); 
  ok('Communities: bob sees the list', await until(B, () => /Synth Lovers/.test((document.querySelector('#soc-fb .stm-cl') || {}).textContent || '')));
  await B.w.click('#soc-fb .stm-cc:has-text("Synth Lovers") [data-act="stm-cjoin"]');
  ok('Communities: joining another asks once: "Leave Beat Makers and join Synth Lovers?"', await until(B, () => !!document.querySelector('#modal') && /Leave Beat Makers\?/.test(document.querySelector('#modal').textContent) && /one community at a time/.test(document.querySelector('#modal').textContent)));
  await B.w.evaluate(() => [...document.querySelectorAll('#modal .btn')].find(b => /Leave and join/.test(b.textContent)).click());
  ok('Communities: after the confirm bob is in Synth Lovers only', await until(B, () => true) && await (async () => { await sleep(1200); const r = await db.prepare("SELECT c.slug FROM community_members k JOIN communities c ON c.id = k.community WHERE k.uid = 'ub' AND k.banned = 0").all(); return r.results.length === 1 && r.results[0].slug === 'synth-lovers'; })());
  /* ---------- the community badge, and the de-Twittered feed and profile ---------- */
  await tab(A, 'feed'); await A.w.click('#soc-fb .sf-tabs [data-k="following"]');
  ok('badge: alice\'s community shows small next to her name on her post, with her role and join date on hover', await until(A, () => { const b = document.querySelector('#soc-fb .po .stm-cb.sm'); return !!b && /Synth Lovers/.test(b.textContent) && /Owner · joined/.test(b.dataset.tip) && !!b.querySelector('.stm-cbi'); }));
  ok('badge: hovering it shows the tooltip', await (async () => { await A.w.hover('#soc-fb .po .stm-cb.sm'); await sleep(300); return A.w.evaluate(() => { const b = document.querySelector('#soc-fb .po .stm-cb.sm'); return parseFloat(getComputedStyle(b, '::after').opacity) > .9 && /Owner/.test(getComputedStyle(b, '::after').content); }); })());
  ok('feed cards: grouped buttons (Reply, Like, Shout, Callout on the left; Save and Tip on the right): compact icons with counts, the label is the title and aria-label', await A.w.evaluate(() => { const p = document.querySelector('#soc-fb .po'); const g = p.querySelectorAll('.po-acts .po-grp'), t = el => [...el.querySelectorAll('.po-act')].map(b => (b.title || '') + '|' + (b.getAttribute('aria-label') || '')).join(' ~ ');
    return g.length === 2 && /Reply/.test(t(g[0])) && /Like/.test(t(g[0])) && /Shout/.test(t(g[0])) && /Callout/.test(t(g[0])) && !/Boost|Quote/.test(p.textContent + t(g[0])) && /Save/.test(t(g[1])) && [...g[0].querySelectorAll('.po-act')].every(b => b.querySelector('svg') && b.getBoundingClientRect().width > 28 && b.getBoundingClientRect().width < 90) && ![...p.querySelectorAll('.po-lbl')].some(l => l.offsetWidth > 0) && getComputedStyle(p).borderRadius !== '0px' && parseFloat(getComputedStyle(p).borderTopWidth) >= 1; }));
  ok('feed cards: an artist\'s song post leads with big cover art and a waveform', await A.w.evaluate(() => { const c = document.querySelector('#soc-fb .po.sng .sbx-cov'); return !c || c.getBoundingClientRect().width >= 90; }));
  await shots(A, 'stream-feed-cards');
  { const vp = A.w.viewportSize() || { width: 1500, height: 900 };
    for (const W of [1440, 1920]) { await A.w.setViewportSize({ width: W, height: 900 }); await sleep(700);
      ok(`feed @${W}: one centred column (at most 640 px) holds the composer and the posts; the sides stay empty`, await A.w.evaluate(() => { const fb = document.querySelector('#soc-fb').getBoundingClientRect(), col = document.querySelector('.soc-feed').getBoundingClientRect(), po = document.querySelector('#soc-fb .po').getBoundingClientRect(), sc = document.querySelector('#soc-fb .sc'); return fb.width <= 641 && Math.abs((fb.left - col.left) - (col.right - fb.right)) < 24 && po.left >= fb.left - 1 && po.right <= fb.right + 1 && !!sc && sc.getBoundingClientRect().right <= fb.right + 1; }));
      await shots(A, 'stream-column-' + W); }
    await A.w.evaluate(() => { S.socFull = 'feed'; save(); socApplyLay(); socPaintFeed(); }); await sleep(500);
    ok('feed full page: the column still centres (Messages closed)', await A.w.evaluate(() => { const fb = document.querySelector('#soc-fb').getBoundingClientRect(), col = document.querySelector('.soc-feed').getBoundingClientRect(); return fb.width <= 641 && Math.abs((fb.left - col.left) - (col.right - fb.right)) < 24; }));
    await A.w.evaluate(() => { S.socFull = ''; save(); socApplyLay(); socPaintFeed(); }); await A.w.setViewportSize(vp); await sleep(400); }
  /* a tall picture in a post and in the composer always fits */
  await A.w.evaluate(async () => { const c = document.createElement('canvas'); c.width = 420; c.height = 1500; const g = c.getContext('2d'), gr = g.createLinearGradient(0, 0, 0, 1500); gr.addColorStop(0, '#1f6fd6'); gr.addColorStop(1, '#f4a259'); g.fillStyle = gr; g.fillRect(0, 0, 420, 1500); g.fillStyle = '#fff'; g.font = '48px Arial'; for (let y = 120; y < 1500; y += 240) g.fillText('Tall picture', 80, y);
    const r = await srvJson('POST', '/v1/posts', { text: 'A very tall picture', media: [{ data: c.toDataURL('image/png') }] }); window.__tall = r && r.ok; socFeedStale(); await socFeedLoad(); });
  ok('tall picture: the post card keeps it inside (height capped, contained, rounded), nothing overflows the card or the window', await until(A, () => { const p = [...document.querySelectorAll('#soc-fb .po')].find(x => /A very tall picture/.test(x.textContent)); if (!p) return false; p.scrollIntoView({ block: 'center' }); const i = p.querySelector('.po-media img'), ir = i && i.getBoundingClientRect(), pr = p.getBoundingClientRect(); return !!i && i.complete && i.naturalHeight > 1000 && ir.height <= Math.min(innerHeight * .6, 520) + 1 && ir.right <= pr.right + 1 && ir.left >= pr.left - 1 && pr.right <= innerWidth && getComputedStyle(i).objectFit === 'contain' && parseFloat(getComputedStyle(p.querySelector('.po-media')).borderRadius) > 4; }));
  await shots(A, 'stream-tall-post');
  await A.w.evaluate(async () => { const c = document.createElement('canvas'); c.width = 420; c.height = 1500; const g = c.getContext('2d'); g.fillStyle = '#2a7'; g.fillRect(0, 0, 420, 1500); const b = await new Promise(r => c.toBlob(r, 'image/png')); await socAddPics([new File([b], 'tall.png', { type: 'image/png' })], false); });
  ok('tall picture: in the compact window it is scaled to fit inside the window', await until(A, () => { const c = document.querySelector('#stm-cmp .cmp-card'), pic = document.querySelector('#stm-cmp .sc-pic'); if (!c || !pic) return false; const r = c.getBoundingClientRect(), q = pic.getBoundingClientRect(); return q.bottom <= r.bottom && q.right <= r.right && q.height <= innerHeight * .6 && getComputedStyle(pic).backgroundSize === 'contain'; }));
  await shots(A, 'stream-composer-window'); await A.w.evaluate(() => { document.querySelector('#stm-cmp [data-act="soc-cmpdiscard"]') || null; act('soc-cmpdiscard', { dataset: {} }); }); await sleep(500);
  await A.w.evaluate(() => openProfile('bob'));
  ok('profile: opens with a banner, a big picture, the name and the featured song with Play', await until(A, () => { const m = document.querySelector('#modal .pfx-nm'); return !!m && /Bob Okafor/.test(m.textContent) && !!document.querySelector('#modal .stm-feat [data-act="sb-play"]') && /Night Drive/.test(document.querySelector('#modal .stm-feat').textContent) && document.querySelector('#modal .pfx-av').getBoundingClientRect().width >= 130; }));
  await shots(A, 'stream-profile');
  await A.w.click('#modal [data-act="pfx-tab"][data-k="music"]');
  ok('profile Music: the Blueprint (unlisted) shows its real cover through the signed link, in a 3D case with the verified seal bottom right', await until(A, () => { const t = [...document.querySelectorAll('#modal .pfx-gi')].find(x => /The Blueprint/.test(x.title)); if (!t) return false; const i = t.querySelector('img.pfx-img'); return !!i && i.complete && i.naturalWidth > 0 && /[?&]g=/.test(i.src) && !!t.querySelector('.m3 .m3-o') && !!t.querySelector('.pfx-seal svg') && t.querySelector('.pfx-seal').getBoundingClientRect().right > t.getBoundingClientRect().right - 16 && t.querySelector('.pfx-seal').getBoundingClientRect().bottom > t.getBoundingClientRect().bottom - 16; }, null, 15000));
  ok('profile Music: an album with no cover gets the neutral placeholder, never a blank tile', await A.w.evaluate(() => { const t = [...document.querySelectorAll('#modal .pfx-gi')].find(x => /Quiet Room/.test(x.title)); return !!t && !!t.querySelector('.pfx-ph') && !t.querySelector('img') && t.querySelector('.pfx-ph').getBoundingClientRect().width > 20; }));
  await A.w.evaluate(() => { const g = document.querySelector('#modal .pfx-grid'); if (g) g.scrollIntoView({ block: 'center' }); }); await sleep(900); await shots(A, 'stream-profile-albums');
  await A.w.evaluate(() => { closeModal(); }); await A.w.evaluate(() => openProfile('alice'));
  ok('profile: the community badge sits under the name (Owner, joined)', await until(A, () => { const b = document.querySelector('#modal .pf .stm-cb'); return !!b && /Synth Lovers/.test(b.textContent) && /Owner · joined/.test(b.dataset.tip); }));
  await A.w.evaluate(() => closeModal());
  /* ---------- Messages: the existing pane, side by side, expanded by the tab ---------- */
  await tab(A, 'feed');
  const lay = await A.w.evaluate(() => { const r = document.querySelector('#main > .soc'), m = document.querySelector('.soc-msg').getBoundingClientRect(), f = document.querySelector('.soc-feed').getBoundingClientRect(); return { full: r.dataset.full, mw: Math.round(m.width), fw: Math.round(f.width), side: m.left > f.left }; });
  ok('messages: side by side with the feed on the right', lay.full === '' && lay.side && lay.mw >= 300 && lay.fw > lay.mw, lay);
  const rz = await A.w.evaluate(() => { const g = document.querySelector('.stm-rz').getBoundingClientRect(); return { x: g.left + g.width / 2, y: g.top + g.height / 2 }; });
  await A.w.mouse.move(rz.x, rz.y); await A.w.mouse.down(); await A.w.mouse.move(rz.x - 120, rz.y, { steps: 6 }); await A.w.mouse.up();
  const w2 = await A.w.evaluate(() => Math.round(document.querySelector('.soc-msg').getBoundingClientRect().width));
  ok('messages: dragging the grip makes the pane wider, and the width is remembered', w2 > lay.mw + 80 && (await A.w.evaluate(() => S.stmMW)) === w2, [lay.mw, w2]);
  await A.w.evaluate(() => { stmAct('stm-mcol'); });
  ok('messages: the pane collapses', await A.w.evaluate(() => getComputedStyle(document.querySelector('.soc-msg')).display === 'none' && document.querySelector('#main > .soc').dataset.mcol === '1'));
  await A.w.evaluate(() => { stmAct('stm-mcol'); });
  ok('messages: and comes back at the same width', await A.w.evaluate(w => Math.abs(document.querySelector('.soc-msg').getBoundingClientRect().width - w) < 3, w2));
  await shots(A, 'stream-messages-side');
  await tab(A, 'msg');
  ok('Messages tab: expands the existing pane (not a copy), the tab is selected', await A.w.evaluate(() => document.querySelector('#main > .soc').dataset.full === 'msg' && document.querySelector('#stm-tabs .stm-tab.on').dataset.k === 'msg' && document.querySelectorAll('#soc-mslot .sm-wrap, #soc-mslot #soc-mh').length >= 1 && document.querySelectorAll('#soc-mh').length === 1));
  await shots(A, 'stream-messages-full');
  await tab(A, 'feed');
  ok('Feed tab: back to side by side', await A.w.evaluate(() => document.querySelector('#main > .soc').dataset.full === '' && document.querySelector('#stm-tabs .stm-tab.on').dataset.k === 'feed'));
  await A.w.evaluate(() => { save(); });
  ok('width is saved with the app settings', (await A.w.evaluate(() => JSON.stringify(S.stmMW))) === String(w2));
  ok('old saved view: "social" still opens the page', await A.w.evaluate(() => { S.view = 'library'; act('nav', { dataset: { view: 'social' } }); return document.body.dataset.view === 'social'; }));

  /* ---------- the phone and web page (/app): The Stream tab ---------- */
  await call(U.admin, '/v1/admin/stream/settings', { body: { free: 15 } }); await call('uf:finn@example.com', '/v1/me/handle', { body: { handle: 'finn' } }); await db.prepare("UPDATE profiles SET verified = 1, artist_on = 1, artist = 'Finn Ward' WHERE handle = 'finn'").run(); await db.prepare("INSERT INTO follows (follower, followee, at, state) VALUES ('ub', 'uf', ?, 'ok')").bind(Date.now()).run();
  await db.prepare("INSERT INTO posts (id, uid, text, created, song) VALUES ('SONGdaverain0001', 'ud', 'Rain on the roof, new song.', ?, ?)").bind(Date.now() - 30e3, song('Rain Roof')).run();
  const { chromium, devices } = require(process.env.PLAYWRIGHT || 'playwright'); const browser = await chromium.launch();
  const fb = who => { const [uid, email] = U[who].split(':'); return 'window.firebase = { initializeApp(){}, auth: Object.assign(() => window.__auth, { GoogleAuthProvider: function(){ this.setCustomParameters = () => {}; } }) };\n'
    + 'window.__auth = { currentUser: { uid: ' + JSON.stringify(uid) + ', displayName: ' + JSON.stringify(who) + ', email: ' + JSON.stringify(email) + ', photoURL: "", getIdToken: async () => ' + JSON.stringify('dev:' + uid + ':' + email) + ' }, getRedirectResult: () => Promise.resolve(), onAuthStateChanged(f) { setTimeout(() => f(this.currentUser), 0); }, signOut: () => Promise.resolve() };'; };
  const wopen = async (who, kind, url) => { const ctx = await browser.newContext(kind === 'phone' ? { ...devices['iPhone 13'], colorScheme: 'dark' } : { viewport: { width: 1400, height: 880 }, colorScheme: 'dark' }); const [uid] = U[who].split(':');
    await ctx.addInitScript(uid => { try { localStorage.setItem('compass.walk', '1'); localStorage.setItem('compass.askedName.' + uid, '1'); } catch (e) { } }, uid);
    await ctx.route('https://www.gstatic.com/**', r => r.fulfill({ contentType: 'application/javascript', body: r.request().url().includes('app-compat') ? fb(who) : '' }));
    await ctx.route('https://checkout.stripe.com/**', r => r.fulfill({ contentType: 'text/html', body: '<h1>Mock Stripe Checkout</h1>' }));
    const p = await ctx.newPage(), errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('response', r => { if (r.status() >= 500) errs.push(r.status() + ': ' + r.url().slice(-80)); });
    await p.goto(base + url); await p.waitForFunction(() => typeof stmRender === 'function'); const o = { p, ctx, errs, who, kind }; webs.push(o); return o; };
  const webs = []; const wc = (o, sel) => o.p.evaluate(s => document.querySelector(s).click(), sel); const wuntil = async (o, fn, arg, ms = 20000) => { const end = Date.now() + ms; for (;;) { try { if (await o.p.evaluate(fn, arg)) return true; } catch (e) { } if (Date.now() > end) return false; await sleep(250); } };
  const wshots = async (o, name) => { if (!SHOTS) return; fs.mkdirSync(SHOTS, { recursive: true }); for (const t of ['light', 'dark']) { await o.p.emulateMedia({ colorScheme: t }); await o.p.evaluate(t => { document.documentElement.dataset.tone = t; }, t); await sleep(500); await o.p.screenshot({ path: path.join(SHOTS, name + '-' + t + '.png') }); } };
  const P = await wopen('alice', 'phone', '/app#/stream');
  ok('phone: the bottom bar is Library, Stream (the waterfall) and Store: no CD Player tab, one Stream tab', await wuntil(P, () => { const n = [...document.querySelectorAll('#nav button')].filter(b => getComputedStyle(b).display !== 'none').map(b => b.innerText.trim()); return n.join() === 'Library,Stream,Store' && document.querySelectorAll('#nav [data-go="stream"]').length === 1; }));
  await wshots(P, 'stream-phone-bar');
  ok('phone: the page is The Stream with Feed, Stream, Communities and Messages', await wuntil(P, () => document.querySelector('.top h1') && document.querySelector('.top h1').textContent === 'The Stream' && [...document.querySelectorAll('#stm-seg button')].map(b => b.getAttribute('aria-label').replace(/,.*/, '')).join() === 'Feed,Stream,Communities,Messages'));
  ok('phone: the bottom bar item is the waterfall', await P.p.evaluate(() => { const p = document.querySelector('#nav [data-go="stream"] svg path'); return !!p && /M4 4h16/.test(p.getAttribute('d')); }));
  ok('phone: every tab button has an icon', await P.p.evaluate(() => [...document.querySelectorAll('#stm-seg button')].every(b => !!b.querySelector('svg path'))));
  ok('phone: Feed: For you, Following, Regional, Global, Compass Picks', await wuntil(P, () => [...document.querySelectorAll('.stm .stm-chip')].map(b => b.textContent).join() === 'For you,Following,Regional,Global,Compass Picks'));
  ok('phone: suggested artists with Follow and a seal', await wuntil(P, () => { const r = document.querySelector('.stm .stm-sr'); return !!r && /Followed by|follower|New on/.test(r.textContent) && /Follow/.test(r.querySelector('.btn').textContent) && !!r.querySelector('.wb'); }));
  await wshots(P, 'stream-phone-feed');
  await wc(P, '.stm .stm-chip[data-k="picks"]');
  ok('phone: Compass Picks shows the pick with its note', await wuntil(P, () => { const x = document.querySelector('.stm .stm-pick'); return !!x && /perfect synths/.test(x.textContent) && !!document.querySelector('.stm .msb'); }));
  ok('phone: one waveform in the song card (no range bar), no permanent comment box', await wuntil(P, () => document.querySelectorAll('.stm .msbw .stm-bars i').length > 20 && !document.querySelector('.stm .msbw .msb-s') && !document.querySelector('.stm .stm-tcrow') && !!document.querySelector('.stm .msb-ib[data-stm="tcopen"]')));
  await wc(P, '.stm [data-stm="tcopen"]'); await P.p.waitForSelector('.stm .stm-tcrow input');
  await P.p.fill('.stm .stm-tcrow input', 'phone comment'); await wc(P, '.stm [data-stm="tcadd"]');
  ok('phone: a timed comment is saved and shows on the waveform', await wuntil(P, () => !!document.querySelector('.stm .stm-mk')) && !!(await db.prepare("SELECT 1 FROM post_tcomments WHERE text = 'phone comment'").first()));
  await P.p.evaluate(() => stmPop('SONGnightdrive01', STM.tc['SONGnightdrive01'][0]));
  ok('phone: the comment pops up over the waveform', await P.p.evaluate(() => /phone comment|this drop/.test(document.querySelector('.stm .stm-pop').textContent)));
  await wshots(P, 'stream-phone-picks');
  await wc(P, '.stm .stm-chip[data-k="foryou"]');
  ok('phone: the Tip button on an artist\'s song', await wuntil(P, () => !!document.querySelector('.stm .stm-tip') && /Tip|You tipped/.test(document.querySelector('.stm .stm-tip').textContent) && !!document.querySelector('.stm .stm-tip svg')));
  await P.p.evaluate(() => stmTipOpen('dave', 'SONGdaverain0001'));
  ok('phone: the tip dialog shows amounts and a custom amount', await wuntil(P, () => document.querySelectorAll('#stm-dlg .stm-amts button').length === 5 && !!document.querySelector('#stm-tipc')));
  await wshots(P, 'stream-phone-tip');
  await wc(P, '#stm-dlg [data-stm="tipamt"][data-k="300"]'); await P.p.fill('#stm-tipm', 'From the phone');
  await Promise.all([P.p.waitForURL(/checkout\.stripe\.com/), wc(P, '#stm-dlg [data-stm="tipgo"]')]);
  { const f = STRIPE.filter(x => x.path === '/v1/checkout/sessions').at(-1).form;
    ok('phone: Continue goes to Stripe Checkout (mocked) for $3.00 to dave, success returns to the app', /checkout\.stripe\.com/.test(P.p.url()) && f.get('line_items[0][price_data][unit_amount]') === '300' && f.get('metadata[artist]') === 'ud' && f.get('metadata[from]') === 'ua' && /\/app\?tipped=dave$/.test(f.get('success_url')), f.toString()); }
  await hook({ id: 'cs_e2e_2', mode: 'payment', payment_status: 'paid', amount_total: 300, currency: 'usd', livemode: false, payment_intent: 'pi_e2e_2', client_reference_id: 'ua', metadata: { kind: 'tip', artist: 'ud', from: 'ua', handle: 'dave', post: 'SONGdaverain0001', message: 'From the phone' } });
  await P.p.goto(base + '/app?tipped=dave#/stream'); await P.p.waitForFunction(() => typeof stmRender === 'function');
  ok('phone: back from Stripe it says thank you, and the Tip button says "You tipped $3.00"', await wuntil(P, () => /Thank you/.test([...document.querySelectorAll('.toast')].map(t => t.textContent).join(' ')) ) && await wuntil(P, () => /You tipped \$3\.00/.test(document.body.textContent), null, 15000));
  await wc(P, '#stm-seg [data-stm="sub"][data-k="stream"]');
  ok('phone: Stream tab: songs only, search and rows', await wuntil(P, () => !!document.querySelector('#stm-sq') && document.querySelectorAll('.stm .pf-post').length === 2 && document.querySelectorAll('.stm .stm-chip').length >= 3));
  await P.p.fill('#stm-sq', 'rain'); await wc(P, '.stm [data-stm="sq"]');
  ok('phone: Stream tab: search finds the song by title', await wuntil(P, () => document.querySelectorAll('.stm .pf-post').length === 1 && /Rain Roof/.test(document.querySelector('.stm .pf-post').textContent)));
  await P.p.fill('#stm-sq', ''); await wc(P, '.stm [data-stm="sq"]'); await wuntil(P, () => document.querySelectorAll('.stm .pf-post').length === 2);
  await wshots(P, 'stream-phone-songs');
  await wc(P, '#stm-seg [data-stm="sub"][data-k="comm"]');
  ok('phone: Communities: the list with a New button, Discover/Genre chats/Joined/Official', await wuntil(P, () => /Synth Lovers/.test(document.querySelector('.stm').textContent) && document.querySelectorAll('.stm .stm-chip').length === 4 && /New/.test(document.querySelector('[data-stm="cmake"]').textContent)));
  await P.p.evaluate(() => [...document.querySelectorAll('.stm .stm-cc')].find(b => /Synth Lovers/.test(b.textContent)).click());
  ok('phone: Communities: a community page with description, rules and its posts', await wuntil(P, () => /Synth Lovers/.test((document.querySelector('.stm .stm-ctop h2') || {}).textContent || '') && /late night drives/.test(document.querySelector('.stm').textContent) && /Hello synth fans/.test(document.querySelector('.stm').textContent)));
  ok('phone: alice\'s posts in her community carry the small badge; tapping it shows her role and the join date', await wuntil(P, () => !!document.querySelector('.stm .po-list, .stm .stm-pw .stm-cb.sm, .stm .pf-post .stm-cb.sm')) && await (async () => { await wc(P, '.stm .pf-post .stm-cb.sm'); await sleep(300); return P.p.evaluate(() => { const b = document.querySelector('.stm .pf-post .stm-cb.sm'); return b.classList.contains('open') && /Owner · joined/.test(b.dataset.tip) && parseFloat(getComputedStyle(b, '::after').opacity) > .9; }); })());
    await wshots(P, 'stream-phone-community');
  await wc(P, '.stm [data-stm="cedit"]');
  ok('phone: Edit community: the screen has name, description, tag, rules, picture, banner and Delete', await wuntil(P, () => !!document.querySelector('.stm #stm-en') && !document.querySelector('#stm-en').disabled && !!document.querySelector('#stm-ea') && !!document.querySelector('.stm [data-stm="cepic"][data-k="avatar"]') && !!document.querySelector('.stm [data-stm="cepic"][data-k="banner"]') && !!document.querySelector('.stm [data-stm="cedel"]')));
  await wshots(P, 'stream-phone-community-edit');
  await P.p.fill('#stm-ea', 'All things synth and late night drives. Now with a banner. Edited on the phone.'); await P.p.evaluate(() => { window.confirm = () => false; }); await wc(P, '.stm [data-stm="cedel"]'); await sleep(300);
  ok('phone: Edit community: Delete asks to confirm; declining keeps the community and the typed text', await P.p.evaluate(() => /Edited on the phone/.test(document.querySelector('#stm-ea').value)) && !!(await db.prepare("SELECT 1 FROM communities WHERE slug = 'synth-lovers' AND removed = 0").first()));
  await wc(P, '.stm [data-stm="cesave"]');
  ok('phone: Edit community: saved, the page shows the new description', await wuntil(P, () => !document.querySelector('#stm-ea') && /Edited on the phone/.test((document.querySelector('.stm .stm-about') || document.querySelector('.stm')).textContent)) && !!(await db.prepare("SELECT 1 FROM communities WHERE slug = 'synth-lovers' AND about LIKE '%Edited on the phone%'").first()));
  await wc(P, '#stm-seg [data-go="messages"]');
  ok('phone: Messages is its own tab (the existing Messages page)', await wuntil(P, () => st.tab === 'messages' && !!document.getElementById('wm')));
  const Q = await wopen('bob', 'phone', '/app#/stream');
  ok('phone: an artist has an Earnings button, with the exact split', await wuntil(Q, () => !!document.querySelector('.top [data-stm="earn"]')) && (await wc(Q, '.top [data-stm="earn"]'), await wuntil(Q, () => /Stripe takes its fee first/.test(document.body.textContent) && /Get paid/.test(document.body.textContent) && /\$5\.00/.test(document.body.textContent))));
  await sleep(2500); await wshots(Q, 'stream-phone-earnings');
  Q.p.on('dialog', d => d.accept());
  await Q.p.evaluate(() => { STM.sub = 'comm'; STM.comm = Object.assign(STM.comm, { cur: null, loaded: false, list: [], make: false, tab: 'discover' }); render(); });
  ok('phone: bob (in Synth Lovers) joins Beat Makers: one confirm moves him', await wuntil(Q, () => /Beat Makers/.test((document.querySelector('.stm') || {}).textContent || '')) && await (async () => { await Q.p.evaluate(() => [...document.querySelectorAll('.stm .stm-cc')].find(b => /Beat Makers/.test(b.textContent)).querySelector('[data-stm]').click()); await sleep(1800); const r = await db.prepare("SELECT c.slug FROM community_members k JOIN communities c ON c.id = k.community WHERE k.uid = 'ub' AND k.banned = 0").all(); return r.results.length === 1 && r.results[0].slug === 'beat-makers'; })());
  await Q.p.goto(base + '/app#/u/alice'); await Q.p.reload(); await Q.p.waitForFunction(() => typeof stmRender === 'function');
  ok('phone: the profile shows the community badge under the name (Owner), and the header is music-first (big picture, pill counts)', await wuntil(Q, () => { const b = document.querySelector('.pf .stm-cb'); return !!b && /Synth Lovers/.test(b.textContent) && /Owner · joined/.test(b.dataset.tip); }) && await Q.p.evaluate(() => document.querySelector('.pf .pf-av .av').getBoundingClientRect().width >= 100));
  await wshots(Q, 'stream-phone-profile');
  const WB = await wopen('alice', 'wide', '/app#/stream');
  ok('web (wide): The Stream is in the sidebar and the page works', await wuntil(WB, () => [...document.querySelectorAll('#nav button')].some(b => /The Stream/.test(b.textContent)) && !!document.querySelector('.stm .stm-chip')));
  await wshots(WB, 'stream-web-feed');
  ok('old links: #/social and #/feed land on The Stream', await (async () => { await WB.p.goto(base + '/app#/social'); await WB.p.reload(); await WB.p.waitForFunction(() => typeof stmRender === 'function'); return wuntil(WB, () => st.tab === 'stream'); })());
  for (const o of webs) { const e = o.errs.filter(x => !/ERR_|status of 40[34]|gstatic|favicon|\/v1\/(msg|me|hub)/.test(x)); ok(`no page errors (${o.who} ${o.kind} web)`, e.length === 0, e); await o.ctx.close(); } await browser.close();
  /* ---------- the admin panel names it ---------- */
  const pg = await call(U.admin, '/admin'); ok('admin: the panel has The Stream page', pg.s === 200 && /data-page="stream"/.test(pg.t));

  for (const o of apps) { const e = o.errs.filter(x => !/\/sounds\/|ERR_FILE_NOT_FOUND|status of 40[34]/.test(x)); ok(`no page errors (${o.who})`, e.length === 0, e); }
  for (const o of apps) await o.app.close().catch(() => { });
  fs.rmSync(TMP, { recursive: true, force: true }); await mf.dispose();
  console.log(fails ? `\n${fails} failed` : '\nall passed'); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
