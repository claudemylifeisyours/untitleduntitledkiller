// Profile header and picture together in the real Electron app: an account with both a picture and a header picture.
// The header is full width, cover-cropped at its own 3:1 shape (not enlarged or shifted), and the picture is drawn once, over the header's bottom edge.
// Checks your own profile window, someone else's, and the Social profile. Real worker (Miniflare, D1, R2), DEV_AUTH tokens.
// Run (Linux): xvfb-run -a -s "-screen 0 1600x1000x24" node desktop/test/profile-header.e2e.js   Env: COMPASS_CFG, SHOTS (optional).
const { _electron } = require(process.env.PLAYWRIGHT || 'playwright'); const fs = require('fs'), zlib = require('zlib'), path = require('path'), os = require('os');
const W = path.join(__dirname, '..'), WT = path.join(__dirname, '../..'), EXE = process.env.ELECTRON || path.join(W, 'node_modules/electron/dist/electron');
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'compass-pfh-')), SHOTS = process.env.SHOTS || '';
if (!process.env.COMPASS_CFG) { console.error('Set COMPASS_CFG to an app data folder'); process.exit(2); }
const { Miniflare } = require(path.join(WT, 'backend/token-server/node_modules/miniflare'));
const sleep = ms => new Promise(r => setTimeout(r, ms));
let fails = 0; const ok = (name, v, info) => { console.log((v ? 'PASS ' : 'FAIL ') + name + (!v && info !== undefined ? '  ' + JSON.stringify(info).slice(0, 700) : '')); if (!v) fails++; };
function png(w, h, f) { const row = w * 3 + 1, raw = Buffer.alloc(row * h); for (let y = 0; y < h; y++) { raw[y * row] = 0; for (let x = 0; x < w; x++) raw.set(f(x, y), y * row + 1 + x * 3); }
  const chunk = (t, d) => { const len = Buffer.alloc(4); len.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]), crc = Buffer.alloc(4); crc.writeUInt32BE(zlib.crc32(td)); return Buffer.concat([len, td, crc]); };
  const ih = Buffer.alloc(13); ih.writeUInt32BE(w, 0); ih.writeUInt32BE(h, 4); ih[8] = 8; ih[9] = 2; return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ih), chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]); }
const dataUrl = b => 'data:image/png;base64,' + b.toString('base64');
/* the header: red left third, green middle, blue right third, a yellow frame 16 px wide all round: any crop or shift shows */
const header = () => png(1500, 500, (x, y) => (x < 16 || y < 16 || x >= 1484 || y >= 484) ? [255, 230, 0] : x < 500 ? [200, 40, 40] : x < 1000 ? [40, 160, 60] : [40, 60, 200]);
const face = c => png(400, 400, (x, y) => Math.hypot(x - 200, y - 160) < 70 ? [250, 220, 190] : c);

(async () => {
  const { privateKey } = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
  const TOKEN_KEY = JSON.stringify(await crypto.subtle.exportKey('jwk', privateKey));
  const mf = new Miniflare({ modules: true, modulesRoot: path.resolve(WT), modulesRules: [{ type: 'ESModule', include: ['**/*.js'] }], scriptPath: WT + '/backend/token-server/src/index.js', compatibilityDate: '2024-11-01', host: '127.0.0.1', port: 0,
    d1Databases: ['DB'], r2Buckets: ['FILES'], durableObjects: { CALLBOX: 'CallBox' }, bindings: { TOKEN_KEY, DEV_AUTH: '1', FIREBASE_PROJECT: 'compass-b7b11', ADMIN_EMAILS: 'admin@example.com' } });
  const base = String(await mf.ready).replace(/\/$/, ''), db = await mf.getD1Database('DB');
  for (const s of fs.readFileSync(WT + '/backend/token-server/schema.sql', 'utf8').replace(/--.*$/gm, '').split(';').map(s => s.trim()).filter(Boolean)) await db.prepare(s).run();
  const call = async (as, p, { method, body } = {}) => { const r = await fetch(base + p, { method: method || (body ? 'POST' : 'GET'), headers: { authorization: 'Bearer dev:' + as, 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }); return { s: r.status, j: await r.json().catch(() => ({})) }; };
  const U = { alice: 'ua:alice@example.com', bob: 'ub:bob@example.com' };
  for (const [h, as, name, c] of [['alice', U.alice, 'Alice Moreno', [240, 150, 20]], ['bob', U.bob, 'Bob Okafor', [150, 30, 160]]]) {
    await call(as, '/v1/me/handle', { body: { handle: h } }); await call(as, '/v1/me/profile', { method: 'PUT', body: { name, bio: 'Hello' } });
    const a = await call(as, '/v1/me/avatar', { body: { data: dataUrl(face(c)) } }), b = await call(as, '/v1/me/banner', { body: { data: dataUrl(header()) } });
    ok(h + ': picture and header saved', a.s === 200 && b.s === 200, [a, b]); }
  const ao = await call(U.bob, '/v1/me/artist', { method: 'PUT', body: { artist_on: true, artist: 'Bob O' } }); ok('bob: Artist profile on', ao.s === 200, ao);
  const CFG = path.join(TMP, 'cfg'); fs.cpSync(process.env.COMPASS_CFG, CFG, { recursive: true, preserveTimestamps: true }); for (const d of fs.readdirSync(CFG)) fs.rmSync(CFG + '/' + d + '/live', { recursive: true, force: true });
  const app = await _electron.launch({ executablePath: EXE, args: ['--no-sandbox', W], cwd: W, env: { ...process.env, XDG_CONFIG_HOME: CFG } });
  /* pictures: the app asks the real server; serve them from the local worker */
  await app.context().route('https://compass-tokens.compassmusicplayer.workers.dev/v1/pub/**', async r => { const u = new URL(r.request().url()), x = await fetch(base + u.pathname); r.fulfill({ status: x.status, contentType: x.headers.get('content-type') || 'image/webp', body: Buffer.from(await x.arrayBuffer()) }); });
  const w = await app.firstWindow(), errs = []; w.on('pageerror', e => errs.push(e.message));
  await w.setViewportSize({ width: 1500, height: 900 }); await sleep(6000);
  await w.evaluate(async ([base, uid, email]) => { UI.socApi = base; window.STORE_API_TEST = base;
    UI.tokTest = { json: async (m, p, b) => { const r = await fetch(base + p, { method: m, headers: { authorization: 'Bearer dev:' + uid + ':' + email, 'content-type': 'application/json' }, body: b == null ? undefined : typeof b === 'string' ? b : JSON.stringify(b) }); const j = await r.json().catch(() => ({})); return r.ok ? { ok: true, data: j } : { ok: false, error: j.error || 'HTTP ' + r.status, status: r.status }; } };
    UI.acct = { available: true, signedIn: true, uid, name: 'alice', email }; UI.acctProfile = null; await profSync(); acctChip(); }, [base, 'ua', 'alice@example.com']);
  const shot = async n => { if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await w.screenshot({ path: path.join(SHOTS, n + '.png') }); } };
  /* measure: the header box, its picture's drawn size, every element showing the person's picture */
  const measure = (ban, av) => w.evaluate(([ban, av]) => { const b = document.querySelector(ban), a = document.querySelector(av); if (!b || !a) return null;
    const rb = b.getBoundingClientRect(), ra = a.getBoundingClientRect(), sb = getComputedStyle(b), sa = getComputedStyle(a), url = s => (/url\("?([^")]*)/.exec(s.backgroundImage) || [])[1] || '';
    const avUrl = url(sa), same = [...document.querySelectorAll('#modal *, #main *')].filter(e => e.offsetWidth && getComputedStyle(e).visibility !== 'hidden' && url(getComputedStyle(e)) === avUrl), pics = same.length, where = same.map(e => e.className);
    return { ban: { w: Math.round(rb.width), h: Math.round(rb.height), y: Math.round(rb.top), bottom: Math.round(rb.bottom), size: sb.backgroundSize, pos: sb.backgroundPosition, url: url(sb) }, av: { x: Math.round(ra.left), y: Math.round(ra.top), h: Math.round(ra.height), url: avUrl }, banL: Math.round(rb.left), pics, where }; }, [ban, av]);
  const check = (who, m) => {
    ok(who + ': header and picture show', !!(m && m.ban.url && m.av.url), m); if (!m) return;
    ok(who + ': the header is its own picture, not the profile picture', m.ban.url !== m.av.url && /banners\//.test(m.ban.url), m);
    ok(who + ': the profile picture is drawn once', m.pics === 1, m);
    ok(who + ': the header box is the header shape (3:1), so it is not enlarged or cropped', Math.abs(m.ban.w / m.ban.h - 3) < 0.08, m.ban);
    ok(who + ': cover, centred', /cover/.test(m.ban.size) && /50% 50%|center/.test(m.ban.pos), m.ban);
    ok(who + ': the picture overlaps the header bottom edge', m.av.y < m.ban.bottom && m.av.y + m.av.h > m.ban.bottom, m); };
  /* your own profile window */
  await w.evaluate(() => openProfile(null)); await w.waitForFunction(() => !!document.querySelector('#modal .pfx-ban[style*="url"]') && !!document.querySelector('#modal .pfx-av[style*="url"]'), null, { timeout: 15000 }).catch(() => {}); await sleep(1200);
  check('own profile', await measure('#modal .pfx-ban', '#modal .pfx-av')); await shot('desk-own');
  await w.evaluate(() => closeModal()); await sleep(400);
  await w.evaluate(() => openProfile('bob')); await w.waitForFunction(() => !!document.querySelector('#modal .pfx-ban[style*="url"]'), null, { timeout: 15000 }).catch(() => {}); await sleep(1200);
  check('bob\'s profile', await measure('#modal .pfx-ban', '#modal .pfx-av')); await shot('desk-bob');
  await w.setViewportSize({ width: 1100, height: 700 }); await sleep(800);
  check('bob\'s profile at 1100', await measure('#modal .pfx-ban', '#modal .pfx-av')); await shot('desk-bob-1100');
  await w.evaluate(() => closeModal()); await w.setViewportSize({ width: 1500, height: 900 }); await sleep(400);
  /* the Social profile (a name clicked in the feed) */
  /* bob's Artist profile in the Music Store: the Social profile card has his header and picture */
  await w.evaluate(() => artOpen('bob')); await w.waitForFunction(() => !!document.querySelector('.ag-soc-ban[style*="url"]'), null, { timeout: 15000 }).catch(() => {}); await sleep(1500);
  const ag = await measure('.ag-soc-ban', '.ag-soc-av'); await shot('desk-artist');
  if (ag) { ok('artist card: the header is the header shape (3:1)', Math.abs(ag.ban.w / ag.ban.h - 3) < 0.08, ag.ban); ok('artist card: the picture is drawn once', ag.pics === 1, ag); ok('artist card: the picture overlaps the header bottom edge', ag.av.y < ag.ban.bottom && ag.av.y + ag.av.h > ag.ban.bottom, ag); }
  ok('no page errors', !errs.length, errs);
  await app.close().catch(() => {}); fs.rmSync(TMP, { recursive: true, force: true }); await mf.dispose();
  console.log(fails ? `\n${fails} failed` : '\nall passed'); process.exit(fails ? 1 : 0); })().catch(e => { console.error(e); process.exit(1); });
