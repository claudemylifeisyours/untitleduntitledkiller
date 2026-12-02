// Social page end to end in the real Electron app (bh-social, bh-social2: friends, search, For you, songs in chats, notification cards): two, then three, app windows signed in as different people,
// each with UI.tokTest.json forwarding to one local Miniflare worker (the real backend/token-server/src/index.js with D1 and R2;
// DEV_AUTH tokens dev:<uid>:<email>). Posts, likes, replies and profiles; encrypted DMs and a group with the real shared/e2e.js
// crypto in each app; PIN restore on a new computer; the server never sees the text; full canvas and Esc; screenshots at
// 1500x900 and 1100x700, dark and light.
// bh-social-x: reposts, quotes, bookmarks, polls, mentions, hashtags and Trending, threads, pinned posts, edits, link cards, views,
// drafts and profile tabs (socialX, at the end).
// bh-feed-earth: the Feed panel's bar (no X-style sidebar), the red founder and green verified badges (badges), a song over 20 MB made
// into an MP3 with its original kept, and the Original / Compressed download choice (bigSong), self-clearing cards, sidebar count badges. SOCIAL_X_ONLY=1 runs only that part (alice and bob, then the checks for errors).
// Link cards: the worker's outbound requests (DNS over HTTPS and one news page) go to a fake internet (outbound, below).
// Run (Linux): xvfb-run -a -s "-screen 0 1600x1000x24" node desktop/test/social.e2e.js
// Env: COMPASS_CFG (an app data folder, used as XDG_CONFIG_HOME; copied for each window, never changed), SHOTS (folder for
// screenshots, optional), ELECTRON, PLAYWRIGHT. Build first: cd desktop && node make-page.js; cd backend/token-server && npm install.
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
async function outbound(req) {
  const u = new URL(req.url);
  if (u.hostname === 'cloudflare-dns.com') { const name = u.searchParams.get('name'), type = u.searchParams.get('type'), ok = /^(news|img)\.example\.org$/.test(name) && type === 'A';
    return new Response(JSON.stringify({ Status: 0, Answer: ok ? [{ name, type: 1, data: '93.184.216.34' }] : [] }), { headers: { 'content-type': 'application/dns-json' } }); }
  if (u.hostname === 'news.example.org') return new Response('<!doctype html><html><head><title>x</title><meta property="og:title" content="Inside the beat tape: how Alice mixes at 3 a.m."><meta property="og:description" content="Drums first, vocals last, and a lot of coffee. We spent a night in the studio."><meta property="og:site_name" content="Example Music News"><meta property="og:image" content="https://img.example.org/studio.png"></head><body></body></html>', { headers: { 'content-type': 'text/html' } });
  if (u.hostname === 'img.example.org') return new Response(scene([24, 30, 54], [255, 170, 60], [16, 22, 30]), { headers: { 'content-type': 'image/png' } });
  return new Response('not here', { status: 404 });
}

(async () => {
  /* ---------- the server ---------- */
  const { privateKey } = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
  const TOKEN_KEY = JSON.stringify(await crypto.subtle.exportKey('jwk', privateKey));
  const mf = new Miniflare({ modules: true, modulesRoot: path.resolve(WT), modulesRules: [{ type: 'ESModule', include: ['**/*.js'] }], scriptPath: WT + '/backend/token-server/src/index.js', compatibilityDate: '2024-11-01', host: '127.0.0.1', port: 0,
    d1Databases: ['DB'], r2Buckets: ['FILES'], durableObjects: { CALLBOX: 'CallBox' }, outboundService: outbound, bindings: { TOKEN_KEY, DEV_AUTH: '1', FIREBASE_PROJECT: 'compass-b7b11', ADMIN_EMAILS: 'admin@example.com' } }); /* CallBox: the app listens for calls (bh-calls) */
  const base = String(await mf.ready).replace(/\/$/, ''), db = await mf.getD1Database('DB');
  for (const st of fs.readFileSync(WT + '/backend/token-server/schema.sql', 'utf8').replace(/--.*$/gm, '').split(';').map(s => s.trim()).filter(Boolean)) await db.prepare(st).run();
  /* The Stream is behind the admin Features switch (off for the launch since 2026-12-01); this suite checks the feed itself, so switch it on here */
  await db.prepare("INSERT INTO settings (key, value) VALUES ('features', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").bind(JSON.stringify({ stream: true, at: Date.now() })).run();
  const call = async (as, p, { method, body, raw, type } = {}) => { const r = await fetch(base + p, { method: method || (body || raw ? 'POST' : 'GET'), headers: { authorization: 'Bearer dev:' + as, 'content-type': type || 'application/json' }, body: raw || (body ? JSON.stringify(body) : undefined) }); const j = await r.json().catch(() => ({})); return { s: r.status, j }; };
  const U = { alice: 'ua:alice@example.com', bob: 'ub:bob@example.com', cara: 'uc:cara@example.com', admin: 'a1:admin@example.com' };
  for (const [h, as, name, c1, c2] of [['alice', U.alice, 'Alice Moreno', [44, 92, 160], [235, 210, 180]], ['bob', U.bob, 'Bob Okafor', [150, 60, 40], [250, 220, 190]], ['cara', U.cara, 'Cara Lin', [40, 120, 90], [245, 230, 210]]]) {
    await call(as, '/v1/me/handle', { body: { handle: h } }); await call(as, '/v1/me/profile', { method: 'PUT', body: { name, bio: h === 'bob' ? 'Producer. Drums, 808s and late nights. Building beats in FL Studio.' : h === 'cara' ? 'Singer-songwriter.' : 'Listening to everything.' } });
    await call(as, '/v1/me/avatar', { body: { data: dataUrl(avatar(c1, c2)) } }); }
  await db.prepare("UPDATE profiles SET verified = 1 WHERE handle = 'bob'").run();
  await call(U.admin, '/v1/admin/release', { body: { id: 'movie', title: 'Movie', artist: 'sxteen ways', free: true, listed: true } });
  await call(U.admin, '/v1/admin/upload/movie/cover.png', { method: 'PUT', raw: png(400, 400, (x, y) => [180 - (y >> 2), 20 + (x >> 3), 40]), type: 'image/png' });
  for (const [a, b] of [['ua', 'ub'], ['ua', 'uc'], ['uc', 'ua']]) await db.prepare("INSERT INTO follows (follower, followee, at, state) VALUES (?, ?, ?, 'ok')").bind(a, b, Date.now()).run();
  const t0 = Date.now();
  const pb = await call(U.bob, '/v1/posts', { body: { text: 'New beat tape is almost done. Mixing the last two tracks this weekend. Which cover do you like more?', media: [{ data: dataUrl(scene([30, 60, 120], [255, 200, 80], [20, 40, 30])) }, { data: dataUrl(scene([120, 40, 90], [255, 240, 200], [40, 20, 40])) }] } });
  const pc = await call(U.cara, '/v1/posts', { body: { text: 'This album has been on repeat all week. @bob you need to hear track 4.', release: 'movie' } });
  await call(U.cara, '/v1/posts', { body: { text: 'Studio day!', media: [{ data: dataUrl(scene([200, 120, 60], [255, 250, 220], [60, 40, 30])) }] } });
  await call(U.bob, '/v1/posts/' + pb.j.post.id + '/like', { body: {} }); await call(U.cara, '/v1/posts/' + pb.j.post.id + '/like', { body: {} });
  await call(U.cara, '/v1/posts', { body: { text: 'The second one!', reply_to: pb.j.post.id } });
  await db.prepare('UPDATE posts SET created = created - ? WHERE id = ?').bind(3 * 3600e3, pb.j.post.id).run();
  ok('server: seeded', pb.s === 200 && pc.s === 200, [pb.j, pc.j]);

  /* ---------- app windows ---------- */
  const apps = [];
  async function open(who, cfgName) {
    const CFG = path.join(TMP, cfgName); fs.rmSync(CFG, { recursive: true, force: true }); fs.cpSync(process.env.COMPASS_CFG, CFG, { recursive: true, preserveTimestamps: true }); for (const d of fs.readdirSync(CFG)) fs.rmSync(CFG + '/' + d + '/live', { recursive: true, force: true });
    const app = await _electron.launch({ executablePath: EXE, args: ['--no-sandbox', W], cwd: W, env: { ...process.env, XDG_CONFIG_HOME: CFG } });
    const w = await app.firstWindow(); const errs = []; w.on('pageerror', e => errs.push(e.message)); w.on('requestfailed', r => { if (/^file:/.test(r.url())) errs.push('failed: ' + r.url().slice(-90)); }); w.on('response', r => { if ((r.status() >= 400 && !/\/v1\/(msg|u|posts|feed|me)\b/.test(r.url())) || r.status() >= 500) errs.push(r.status() + ': ' + r.request().method() + ' ' + r.url().slice(-90)); }); /* a server error (500) always counts, with its address */ w.on('console', m => { if (m.type() === 'error' && !/ERR_UPLOAD_FILE_CHANGED|ERR_FAILED|ERR_NAME_NOT_RESOLVED|ERR_INTERNET_DISCONNECTED|ERR_CONNECTION/.test(m.text())) errs.push('console: ' + m.text()); });
    await w.setViewportSize({ width: 1500, height: 900 }); await sleep(6000);
    await wire(w, who);
    const o = { app, w, errs, who, CFG }; apps.push(o); return o;
  }
  /* point a window at the local worker and sign it in (again after a reload) */
  async function wire(w, who) {
    const [uid, email] = U[who].split(':');
    await w.evaluate(async ([base, uid, email, name]) => {
      UI.socApi = base; await featuresLoad();
      UI.tokTest = { json: async (m, p, b) => { const r = await fetch(base + p, { method: m, headers: { authorization: 'Bearer dev:' + uid + ':' + email, 'content-type': 'application/json' }, body: b == null ? undefined : typeof b === 'string' ? b : JSON.stringify(b) }); const j = await r.json().catch(() => ({})); return r.ok ? { ok: true, data: j } : { ok: false, error: j.error || 'HTTP ' + r.status }; } };
      UI.acct = { available: true, signedIn: true, uid, name, email }; UI.acctProfile = null; await profSync(); acctChip();
      UI.srv = null; /* the Store list comes from the real server; leave it */
    }, [base, uid, email, who]);
  }
  const go = (o, v) => o.w.evaluate(v => act('nav', { dataset: { view: v } }), v);
  const until = async (o, fn, arg, ms = 20000) => { try { await o.w.waitForFunction(fn, arg, { timeout: ms, polling: 250 }); return true; } catch (e) { return false; } };
  const shot = (o, name) => SHOTS ? (fs.mkdirSync(SHOTS, { recursive: true }), o.w.screenshot({ path: path.join(SHOTS, name + '.png') })) : null;

  const A = await open('alice', 'cfg-a');
  const finish = async () => {
    /* not ours: the account button shows the avatar from the real server (profPic), and this test profile has no UI sounds */
    for (const o of apps) { const e = o.errs.filter(x => !/\/sounds\/|ERR_FILE_NOT_FOUND|compassmusicplayer\.workers\.dev\/v1\/pub\/(avatars|posts)|status of 40[34]|\/v1\/artist\//.test(x)); /* 403: the test's own refused upload; /v1/artist/: the profile window asks for a listener's artist page */ ok(`no page errors (${o.who})`, !e.length, e); }
    for (const o of apps) await o.app.close().catch(() => { });
    fs.rmSync(TMP, { recursive: true, force: true });
    await mf.dispose();
    console.log(fails ? `\n${fails} failed` : '\nall passed'); process.exit(fails ? 1 : 0); };
  const X = { A, open, wire, go, until, shot, call, db, U, base, TMP };
  if (process.env.SOCIAL_X_ONLY) { await go(A, 'social'); const B = await open('bob', 'cfg-b'); await go(B, 'social'); await socialX({ ...X, B, fresh: true }); return finish(); }
  /* sidebar: Social sits right above the Music Store, shown by default */
  const nav = await A.w.evaluate(() => [...document.querySelectorAll('#side .navbtn')].map(b => b.dataset.view));
  ok('sidebar: The Stream is right above the Music Store', nav.indexOf('social') >= 0 && nav.indexOf('social') === nav.indexOf('store') - 1, nav);
  ok('sidebar: its icon is drawn', await A.w.evaluate(() => !!document.querySelector('#side .navbtn[data-view="social"] svg path[d]')));
  await go(A, 'social');
  ok('page: no back-to-Library button (it is a page)', await A.w.evaluate(() => !document.querySelector('#main .fl-back, #main [data-act="nav"][data-view="library"]')));
  ok('feed: posts from people alice follows', await until(A, () => document.querySelectorAll('#soc-fb .po[data-post]').length >= 3));
  const feed = await A.w.evaluate(() => ({ names: [...document.querySelectorAll('#soc-fb .po-name')].map(e => e.textContent), seal: !!document.querySelector('#soc-fb .po-seal svg'), imgs: document.querySelectorAll('#soc-fb .po-media img').length, rel: (document.querySelector('#soc-fb .po-rel b') || {}).textContent, likes: (document.querySelector('#soc-fb .po-act.like span') || {}).textContent }));
  ok('feed: names, verified seal, pictures and the album card show', feed.names.includes('Bob Okafor') && feed.names.includes('Cara Lin') && feed.seal && feed.imgs >= 3 && feed.rel === 'Movie', feed);
  await A.w.evaluate(() => { const s = document.querySelector('#soc-fs'); s.scrollTop = s.scrollHeight; }); await sleep(800); await A.w.evaluate(() => { document.querySelector('#soc-fs').scrollTop = 0; });
  ok('feed: pictures load from the server', await until(A, () => [...document.querySelectorAll('#soc-fb .po-media img, #soc-fb .po-rel img')].every(i => i.complete && i.naturalWidth > 0)), await A.w.evaluate(() => [...document.querySelectorAll('#soc-fb .po-media img, #soc-fb .po-rel img')].map(i => [i.src.slice(-40), i.complete, i.naturalWidth])));
  /* post with a picture through the composer */
  await A.w.click('#soc-text'); await A.w.keyboard.type('First post from the desktop app! Listening to @bob all day.');
  const pic = path.join(TMP, 'pick.png'); fs.writeFileSync(pic, scene([20, 90, 140], [255, 230, 120], [30, 60, 40]));
  const [fc] = await Promise.all([A.w.waitForEvent('filechooser', { timeout: 5000 }).catch(() => null), A.w.click('[data-act="soc-addpic"]')]);
  ok('composer: the picture button opens a file dialog', !!fc); if (fc) await fc.setFiles(pic);
  ok('composer: adding a picture opens the compact window (~600 px, centred) with the text carried over, the picture scaled to fit, ✕ top left, Drafts top right, tools and Post at the bottom right', await until(A, () => { const c = document.querySelector('#stm-cmp .cmp-card'); if (!c) return false; const r = c.getBoundingClientRect(), pic = document.querySelector('#stm-cmp .sc-pic'), x = document.querySelector('#stm-cmp [data-act="soc-cmpclose"]').getBoundingClientRect(), d = document.querySelector('#cmp-drafts').getBoundingClientRect(), g = document.querySelector('#stm-cmp .cmp-go').getBoundingClientRect(), pr = pic && pic.getBoundingClientRect(); return r.width > 560 && r.width <= 601 && Math.abs((r.left + r.right) / 2 - innerWidth / 2) < 6 && /First post from the desktop/.test(document.querySelector('#stm-cmp #soc-text').value) && !!pr && pr.bottom <= r.bottom && pr.right <= r.right && pr.height <= innerHeight * .6 + 1 && x.left < r.left + 80 && d.right > r.right - 140 && g.right > r.right - 40 && !document.querySelector('#soc-fb .sc:not(.sc-reply)'); }));
  ok('composer: the picture shows before posting', await until(A, () => document.querySelectorAll('#stm-cmp .sc-pic').length === 1));
  await A.w.keyboard.press('Escape');
  ok('composer: closing with content asks "Discard this post?" with Save as draft', await until(A, () => /Discard this post\?/.test((document.querySelector('#stm-cmp .cmp-ask') || {}).textContent || '') && !!document.querySelector('#stm-cmp [data-act="soc-cmpdraft"]')));
  await A.w.click('#stm-cmp [data-act="soc-cmpkeep"]'); ok('composer: Keep writing returns to the window', await until(A, () => !document.querySelector('#stm-cmp .cmp-ask') && !!document.querySelector('#stm-cmp .sc-pic')));
  await A.w.evaluate(() => act('soc-relpick', { dataset: { k: 'movie' } })); ok('composer: an album can be attached', await until(A, () => !!document.querySelector('#stm-cmp .sc-rel')));
  await A.w.click('[data-act="soc-post"]');
  ok('post: Post closes the window and returns to the inline composer', await until(A, () => !document.querySelector('#stm-cmp') && !!document.querySelector('#soc-fb #soc-text')));
  ok('post: it appears at the top of the feed', await until(A, () => { const p = document.querySelector('#soc-fb .po[data-post]'); return p && /First post from the desktop/.test(p.textContent) && p.querySelectorAll('.po-media img').length === 1 && !!p.querySelector('.po-rel'); }));
  const srvPost = (await db.prepare("SELECT * FROM posts WHERE uid = 'ua'").first());
  ok('post: saved on the server with its picture and album', srvPost && /First post/.test(srvPost.text) && JSON.parse(srvPost.media).length === 1 && srvPost.release === 'movie', srvPost);
  ok('post: an @mention is a link to the profile', await A.w.evaluate(() => !!document.querySelector('#soc-fb .po .po-at[data-k="bob"]')));
  /* like */
  const bobPost = pb.j.post.id;
  await A.w.click(`#soc-fb .po[data-post="${bobPost}"] .po-act.like`);
  ok('like: the heart fills and the count goes up', await until(A, id => { const b = document.querySelector(`#soc-fb .po[data-post="${id}"] .po-act.like`); return b && b.classList.contains('on') && (b.querySelector('span') || { textContent: '' }).textContent.trim() === '3'; }, bobPost));
  ok('like: saved on the server', await (async () => { await sleep(500); return !!(await db.prepare("SELECT 1 FROM post_likes WHERE uid = 'ua' AND post = ?").bind(bobPost).first()); })());
  /* thread and reply */
  await A.w.click(`#soc-fb .po[data-post="${bobPost}"] .po-text`);
  ok('thread: clicking a post opens it with its replies and a Back button', await until(A, () => !!document.querySelector('#soc-fb .po.big') && document.querySelectorAll('#soc-fb .po:not(.big)').length >= 1 && !!document.querySelector('#soc-fh [data-act="soc-back"]')));
  await A.w.click('#soc-rtext'); await A.w.keyboard.type('Love the first cover.'); await A.w.click('[data-act="soc-post"][data-reply="1"]');
  ok('reply: it shows under the post', await until(A, () => [...document.querySelectorAll('#soc-fb .po:not(.big) .po-text')].some(e => /Love the first cover/.test(e.textContent))));
  ok('reply: the post counts it', await A.w.evaluate(() => document.querySelector('#soc-fb .po.big [data-act="soc-reply"] span').textContent === '2'));
  await shot(A, 'thread-1500');
  await A.w.click('#soc-fh [data-act="soc-back"]'); ok('back: the feed again', await until(A, () => !!document.querySelector('#soc-text')));
  /* profile */
  await A.w.click(`#soc-fb .po[data-post="${bobPost}"] .po-name`);
  ok('profile: clicking a name opens their profile window (header, follow button)', await until(A, () => { const b = document.querySelector('#modal .pf'); return b && /Bob Okafor/.test(b.textContent) && /@bob/.test(b.textContent) && /Following/.test(b.textContent); }));
  await shot(A, 'profile-1500');
  await A.w.evaluate(() => closeModal());

  /* ---------- messages: set up, DM, request, pictures, group, history on a new computer ---------- */
  ok('messages: asks to turn on encrypted messages', await until(A, () => !!document.querySelector('[data-act="msg-setup"]')));
  ok('messages: turning them on is one tap, no PIN fields', !(await A.w.evaluate(() => !!document.querySelector('#msg-pin, #msg-pin2'))));
  await A.w.click('[data-act="msg-setup"]');
  ok('messages: set up (identity, device)', await until(A, () => !!document.querySelector('#soc-ml .sm-search'), null, 40000));
  ok('messages: a PIN is set later (Settings)', await A.w.evaluate(async () => { const E = await e2e(), M = msgM(), b = await srvJson('PUT', '/v1/msg/backup', await E.createPinBackup(M.id, '1234')); return !!(b && b.ok); }));
  const idA = await db.prepare("SELECT * FROM msg_identities WHERE uid = 'ua'").first(), devA = (await db.prepare("SELECT * FROM devices WHERE uid = 'ua'").all()).results, bkA = await db.prepare("SELECT * FROM key_backups WHERE uid = 'ua'").first();
  ok('messages: the server has the public keys, one device and a PIN backup', !!idA && devA.length === 1 && !!bkA && !/"d"/.test(idA.ecdh_pub + idA.sign_pub + devA[0].ecdh_pub), { devs: devA.length });
  ok('messages: the keys are kept in this computer\'s IndexedDB, private keys not extractable', await A.w.evaluate(async () => { const k = await MSGDB.get('keys:ua'); return !!k && k.device.ecdh.privateKey instanceof CryptoKey && k.device.ecdh.privateKey.extractable === false && k.identity.id === '@ua'; }));

  const B = await open('bob', 'cfg-b'); await go(B, 'social');
  ok('bob: feed loads in his own window', await until(B, () => document.querySelectorAll('#soc-fb .po[data-post]').length >= 1));
  await B.w.click('[data-act="msg-setup"]');
  ok('bob: messages set up', await until(B, () => !!document.querySelector('#soc-ml .sm-search'), null, 40000));

  await A.w.click('#soc-mh [data-act="msg-new"]'); await A.w.fill('#msg-to', 'bob'); await A.w.press('#msg-to', 'Enter');
  ok('alice: a new chat with @bob opens', await until(A, () => !!document.querySelector('#soc-mtext') && /Bob/.test((document.querySelector('#soc-mch') || {}).textContent || '')));
  await A.w.click('#soc-mtext'); await A.w.keyboard.type('Hey Bob! The beat tape sounds amazing. Secret word: pineapple-71'); await A.w.keyboard.press('Enter');
  ok('alice: her message shows as sent', await until(A, () => [...document.querySelectorAll('#soc-mcb .mb.me:not(.pend) .mb-t')].some(e => /pineapple-71/.test(e.textContent))));
  const [fc2] = await Promise.all([A.w.waitForEvent('filechooser', { timeout: 5000 }).catch(() => null), A.w.click('[data-act="msg-pic"]')]); if (fc2) await fc2.setFiles(pic);
  ok('alice: a picture waits in the composer', await until(A, () => !!document.querySelector('#soc-mpic .mc-chip')));
  await A.w.click('#soc-mtext'); await A.w.keyboard.type('Cover idea'); await A.w.click('[data-act="msg-send"]');
  ok('alice: the picture is sent (encrypted attachment)', await until(A, () => !!document.querySelector('#soc-mcb .mb.me:not(.pend) .mb-img img')));
  /* the server holds only ciphertext */
  const rows = (await db.prepare('SELECT ciphertext FROM messages').all()).results.map(r => r.ciphertext || '').join(' '), blobs = (await db.prepare('SELECT key FROM msg_blobs').all()).results;
  const R2 = await mf.getR2Bucket('FILES'); let blobText = ''; for (const b of blobs) blobText += Buffer.from(await (await R2.get(b.key)).arrayBuffer()).toString('latin1');
  ok('server: no plaintext in messages (not even base64)', rows.length > 100 && !/pineapple/i.test(rows) && !rows.includes(Buffer.from('pineapple').toString('base64').slice(0, 10)) && !/Cover idea/.test(rows));
  ok('server: the picture is stored encrypted (no PNG/WebP header)', blobs.length === 1 && !/PNG|WEBP|RIFF/.test(blobText.slice(0, 64)), blobs.length);
  /* bob: a request (he doesn't follow alice) */
  ok('bob: the chat lands in Requests', await until(B, () => (document.querySelector('#soc-mh .sm-rq') || {}).textContent === '1', null, 20000));
  ok('bob: the sidebar shows a count on Social (the request plus his new notifications)', await until(B, () => { const t = (document.querySelector('#side .navbtn[data-view="social"] em') || {}).textContent; return UI.socBadge === 1 && +t === 1 + (UI.socNotifN || 0); }));
  await B.w.click('#soc-mh [data-act="msg-tg-foldmenu"]'); await B.w.click('#ctx [data-act="msg-tg-folder"][data-k="requests"]');
  ok('requests: the list shows Accept and Delete on the request, and no inline To field, pills or popover', await until(B, () => !!document.querySelector('#soc-ml .sm-reqb [data-act="msg-accept"]') && !!document.querySelector('#soc-ml .sm-reqb [data-act="msg-decline"]') && !document.querySelector('#soc-ml #msg-to, #soc-ml .sm-new, #soc-ml .sm-newb, #msg-newpop')));
  for (const t of ['dark', 'light']) { await B.w.evaluate(t => act('pref-theme', { dataset: { k: t } }), t); await sleep(450); await shot(B, 'requests-filter-' + t); }
  ok('bob: the request preview is decrypted on his computer', await until(B, () => /You: |Cover idea|pineapple/.test((document.querySelector('#soc-ml .sm-row') || {}).textContent || '')));
  await B.w.click('#soc-ml .sm-row');
  ok('bob: the request shows Accept, Delete, Block', await until(B, () => !!document.querySelector('#soc-mc [data-act="msg-accept"]') && !!document.querySelector('#soc-mc [data-act="msg-block"]')));
  ok('bob: alice\'s text decrypts for bob', await until(B, () => [...document.querySelectorAll('#soc-mcb .mb:not(.me) .mb-t')].some(e => /pineapple-71/.test(e.textContent))));
  ok('bob: alice\'s picture decrypts for bob', await until(B, () => { const i = document.querySelector('#soc-mcb .mb:not(.me) .mb-img img'); return i && i.complete && i.naturalWidth > 100; }));
  await B.w.click('#soc-mc [data-act="msg-accept"]');
  ok('bob: accepted, the chat moves to Chats', await until(B, () => !document.querySelector('#soc-mc [data-act="msg-accept"]') && !!document.querySelector('#soc-mtext')));
  ok('alice: her last message shows Seen once bob has read it', await until(A, () => /Seen/.test((document.querySelector('#soc-mcb') || {}).textContent || ''), null, 20000));
  await B.w.evaluate(() => { const M = msgM(); if (!M.open) { const c = M.chats[0]; if (c) msgOpenChat(c.id); } });
  await until(B, () => !!document.querySelector('#soc-mtext'));
  await B.w.click('#soc-mtext'); await B.w.keyboard.type('Thanks Alice! Sending you the stems tonight.'); await B.w.keyboard.press('Enter');
  ok('alice: bob\'s reply arrives by polling and decrypts', await until(A, () => [...document.querySelectorAll('#soc-mcb .mb:not(.me) .mb-t')].some(e => /stems tonight/.test(e.textContent)), null, 20000));
  await shot(A, 'conv-1500'); await shot(B, 'conv-bob-1500');

  /* a group: alice, bob and cara (cara sets up messages from the server side with the same crypto library) */
  await A.w.click('#soc-mh [data-act="msg-new"]'); await A.w.evaluate(() => act('msg-new', { dataset: { k: 'group' } }));
  await A.w.fill('#msg-gname', 'Beat tape crew'); await A.w.fill('#msg-to', '@bob'); await A.w.click('[data-act="msg-mkgroup"]');
  ok('group: made and opened, named for everyone (encrypted meta message)', await until(A, () => /Beat tape crew/.test((document.querySelector('#soc-mch') || {}).textContent || '')));
  await A.w.click('#soc-mtext'); await A.w.keyboard.type('Group chat for the release plan'); await A.w.keyboard.press('Enter');
  ok('group: bob sees it under its name in Requests and can read it', await (async () => { await B.w.evaluate(() => act('msg-box', { dataset: { k: 'requests' } })); const seen = await until(B, () => /Beat tape crew/.test((document.querySelector('#soc-ml') || {}).textContent || ''), null, 20000); if (!seen) return false; await B.w.evaluate(() => { const M = msgM(), c = M.reqs.find(x => x.kind === 'group'); msgOpenChat(c.id); }); return until(B, () => [...document.querySelectorAll('#soc-mcb .mb-t')].some(e => /release plan/.test(e.textContent))); })());

  /* full canvas and Esc */
  await A.w.click('#soc-mh [data-act="soc-full"]');
  ok('full canvas: messages fill the page, the sidebar stays', await A.w.evaluate(() => document.querySelector('.soc').dataset.full === 'msg' && getComputedStyle(document.querySelector('.soc-feed')).display === 'none' && document.querySelector('.soc-msg').getBoundingClientRect().width > 900 && document.querySelector('#side').getBoundingClientRect().width > 100));
  ok('full canvas: chat list and conversation side by side', await A.w.evaluate(() => getComputedStyle(document.querySelector('#soc-ml')).display !== 'none' && getComputedStyle(document.querySelector('#soc-mc')).display !== 'none'));
  await A.w.evaluate(() => act('nav', { dataset: { view: 'library' } })); await sleep(400); await go(A, 'social'); await sleep(600);
  ok('full canvas: remembered when you come back', await A.w.evaluate(() => S.socFull === 'msg' && document.querySelector('.soc').dataset.full === 'msg'));
  await A.w.keyboard.press('Escape'); await sleep(300);
  ok('Esc: back to both columns', await A.w.evaluate(() => !S.socFull && document.querySelector('.soc').dataset.full === '' && getComputedStyle(document.querySelector('.soc-feed')).display !== 'none'));
  await A.w.evaluate(() => act('soc-full', { dataset: { k: 'feed' } })); await sleep(300); /* the Stream header has no fill-the-page button any more (the column is 640 px, centred); the layout switch still exists */
  ok('full canvas: the feed can fill the page too', await A.w.evaluate(() => document.querySelector('.soc').dataset.full === 'feed' && getComputedStyle(document.querySelector('.soc-msg')).display === 'none'));
  await A.w.evaluate(() => act('soc-full', { dataset: { k: 'feed' } })); await sleep(300); ok('its button brings back the split', await A.w.evaluate(() => !S.socFull));

  /* infinite scroll: 30 more posts from bob, in the Following tab (newest first; For you keeps to the last week) */
  await A.w.evaluate(() => socTabSet('following', false));
  { const st = []; for (let i = 0; i < 30; i++) st.push(db.prepare('INSERT INTO posts (id, uid, text, created) VALUES (?, ?, ?, ?)').bind('scroll' + String(i).padStart(10, '0'), 'ub', 'Older post number ' + i, t0 - 86400e3 * (i + 2))); await db.batch(st); }
  await A.w.evaluate(() => act('soc-reload', { dataset: {} })); await until(A, () => document.querySelectorAll('#soc-fb .po[data-post]').length === 20);
  await A.w.evaluate(() => { const s = document.querySelector('#soc-fs'); s.scrollTop = s.scrollHeight; });
  ok('feed: scrolling down loads the next page', await until(A, () => document.querySelectorAll('#soc-fb .po[data-post]').length >= 34));
  await A.w.evaluate(() => { document.querySelector('#soc-fs').scrollTop = 0; socTabSet('foryou'); });

  /* history on a new computer: alice's PIN */
  const A2 = await open('alice', 'cfg-a2'); await go(A2, 'social');
  ok('new computer: asks for the messages PIN', await until(A2, () => !!document.querySelector('#msg-pin') && !document.querySelector('[data-act="msg-setup"]'), null, 30000));
  await A2.w.fill('#msg-pin', '0000'); await A2.w.click('[data-act="msg-unlock"]');
  ok('new computer: a wrong PIN says how many tries are left', await until(A2, () => /9 tries left/.test((document.querySelector('#soc-mb') || {}).textContent || ''), null, 30000));
  await A2.w.fill('#msg-pin', '1234'); await A2.w.click('[data-act="msg-unlock"]');
  ok('new computer: the right PIN unlocks', await until(A2, () => !!document.querySelector('#soc-ml .sm-search'), null, 40000));
  ok('new computer: two devices for alice now', (await db.prepare("SELECT COUNT(*) n FROM devices WHERE uid = 'ua' AND revoked IS NULL").first()).n === 2);
  await A2.w.evaluate(() => { const M = msgM(), c = M.chats.find(x => x.kind === 'dm'); msgOpenChat(c.id); });
  ok('new computer: old messages decrypt with the restored identity', await until(A2, () => [...document.querySelectorAll('#soc-mcb .mb-t')].some(e => /pineapple-71/.test(e.textContent)) && [...document.querySelectorAll('#soc-mcb .mb-t')].some(e => /stems tonight/.test(e.textContent)), null, 20000));
  ok('new computer: old pictures decrypt too', await until(A2, () => { const i = document.querySelector('#soc-mcb .mb-img img'); return i && i.complete && i.naturalWidth > 100; }));
  await A2.w.click('#soc-mtext'); await A2.w.keyboard.type('Sent from my other computer'); await A2.w.keyboard.press('Enter');
  ok('bob reads a message from alice\'s new device', await (async () => { await B.w.evaluate(() => { const M = msgM(), c = M.chats.find(x => x.kind === 'dm'); act('msg-box', { dataset: { k: 'inbox' } }); msgOpenChat(c.id); }); return until(B, () => [...document.querySelectorAll('#soc-mcb .mb-t')].some(e => /other computer/.test(e.textContent)), null, 20000); })());
  ok('alice\'s first computer gets it too (it is encrypted to all her devices)', await until(A, () => [...document.querySelectorAll('#soc-mcb .mb-t')].some(e => /other computer/.test(e.textContent)), null, 20000) || await (async () => { await A.w.evaluate(() => { const M = msgM(), c = M.chats.find(x => x.kind === 'dm'); msgOpenChat(c.id); }); return until(A, () => [...document.querySelectorAll('#soc-mcb .mb-t')].some(e => /other computer/.test(e.textContent)), null, 15000); })());
  ok('server: still no plaintext anywhere in messages', !/other computer|pineapple|release plan|Beat tape/i.test((await db.prepare('SELECT ciphertext FROM messages').all()).results.map(r => r.ciphertext || '').join(' ')));
  await A2.app.close(); apps.splice(apps.indexOf(A2), 1);

  /* ---------- bh-social2: pictures and songs in chats (a real-size photo, a WAV, an MP3 dropped in), notification cards, the badge ---------- */
  const dmId = await A.w.evaluate(() => msgM().chats.find(x => x.kind === 'dm').id);
  const openDm = o => o.w.evaluate(id => { if (S.view !== 'social') act('nav', { dataset: { view: 'social' } }); S.socFull = ''; save(); act('msg-box', { dataset: { k: 'inbox' } }); msgOpenChat(id); }, dmId);
  await openDm(A); await openDm(B); await until(A, () => !!document.querySelector('#soc-mtext')); await until(B, () => !!document.querySelector('#soc-mtext'));
  const b64file = (o, js) => o.w.evaluate(js).then(s => Buffer.from(s, 'base64'));
  const photo = path.join(TMP, 'IMG_2041.jpg'); fs.writeFileSync(photo, await b64file(A, async () => { const W = 3024, H = 4032, c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d'), gr = g.createLinearGradient(0, 0, W, H);
    gr.addColorStop(0, '#2b5876'); gr.addColorStop(1, '#f0a868'); g.fillStyle = gr; g.fillRect(0, 0, W, H); const im = g.getImageData(0, 0, W, H); for (let i = 0; i < im.data.length; i += 4) { const n = (Math.random() * 70) | 0; im.data[i] += n; im.data[i + 1] += n; im.data[i + 2] += n; } g.putImageData(im, 0, 0);
    const b = await new Promise(r => c.toBlob(r, 'image/jpeg', .93)), u = new Uint8Array(await b.arrayBuffer()); let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s); }));
  ok('chat photo: a phone-sized JPEG to send (12 MP, several MB)', fs.statSync(photo).size > 3e6, fs.statSync(photo).size);
  const attach = async (o, file) => { const [fc] = await Promise.all([o.w.waitForEvent('filechooser', { timeout: 5000 }).catch(() => null), o.w.click('[data-act="msg-pic"]')]); if (fc) await fc.setFiles(file); return !!fc; };
  ok('chat photo: the attach button takes pictures and songs', await A.w.evaluate(() => /Send a picture, a song/.test(document.querySelector('[data-act="msg-pic"]').getAttribute('aria-label'))) && await attach(A, photo));
  ok('chat photo: it waits in the composer', await until(A, () => !!document.querySelector('#soc-mpic .mc-chip'), null, 30000));
  await A.w.click('[data-act="msg-send"]');
  ok('chat photo: sent', await until(A, () => document.querySelectorAll('#soc-mcb .mb.me:not(.pend) .mb-img img').length >= 2, null, 40000));
  ok('chat photo: bob sees it, decrypted on his computer', await until(B, () => { const L = [...document.querySelectorAll('#soc-mcb .mb:not(.me) .mb-img img')]; return L.length >= 2 && L.every(i => i.complete && i.naturalWidth > 100); }, null, 40000),
    await B.w.evaluate(() => [...document.querySelectorAll('#soc-mcb .mb-img')].map(b => b.textContent + '|' + (b.querySelector('img') || {}).naturalWidth)));
  ok('chat photo: a picture that failed once is tried again (not "unavailable" for good)', await B.w.evaluate(async () => { const M = msgM(), [id] = Object.keys(M.imgs).slice(-1), real = UI.tokTest.json; let n = 0;
    UI.tokTest.json = async (m, p, b) => /\/att\//.test(p) && !n++ ? { ok: false, error: 'Slow down a little' } : real(m, p, b); const p = [...M.plain.values()].find(v => v && v.img && v.img.id === id); delete M.imgs[id];
    await msgImg(p.img, M.open); const first = M.imgs[id]; M.imgFail[id] = 0; await msgImg(p.img, M.open); UI.tokTest.json = real; return first === 'gone' && /^blob:/.test(M.imgs[id]); }));
  const wavFile = path.join(TMP, 'Stems Preview.wav'); { const rate = 22050, n = rate * 6, b = Buffer.alloc(44 + n * 2); b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVE', 8); b.write('fmt ', 12); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40);
    for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(Math.sin(i / rate * 523 * 2 * Math.PI) * 8000), 44 + i * 2); fs.writeFileSync(wavFile, b); }
  ok('chat song: a WAV goes in the composer', await attach(A, wavFile) && await until(A, () => /Stems Preview\.wav/.test((document.querySelector('#soc-mpic .mc-file') || {}).textContent || '')));
  await A.w.click('#soc-mtext'); await A.w.keyboard.type('Here is the preview'); await A.w.keyboard.press('Enter');
  ok('chat song: sent, with its player', await until(A, () => [...document.querySelectorAll('#soc-mcb .mb.me:not(.pend) .mb-aud b')].some(b => /Stems Preview/.test(b.textContent)), null, 30000));
  { const rows = (await db.prepare('SELECT key, size FROM msg_blobs ORDER BY created DESC LIMIT 1').all()).results, R2b = await mf.getR2Bucket('FILES'), head = Buffer.from(await (await R2b.get(rows[0].key)).arrayBuffer()).subarray(0, 64).toString('latin1');
    ok('chat song: stored encrypted (no RIFF/WAVE header on the server)', rows[0].size === fs.statSync(wavFile).size + 16 && !/RIFF|WAVE/.test(head), rows[0]); }
  ok('chat song: bob sees the song with its name and length', await until(B, () => { const a = [...document.querySelectorAll('#soc-mcb .mb:not(.me) .mb-aud')].find(x => /Stems Preview/.test(x.textContent)); return a && /0:06/.test(a.textContent); }, null, 30000));
  await B.w.click('#soc-mcb .mb:not(.me) .mb-aud [data-act="msg-aplay"]');
  ok('chat song: it decrypts and plays for bob', await until(B, () => !MA.a.paused && MA.a.currentTime > 0.3, null, 20000), await B.w.evaluate(() => ({ id: MA.id, paused: MA.a.paused, t: MA.a.currentTime, err: MA.a.error && MA.a.error.code })));
  ok('chat song: the bytes are the sender\'s file, exactly', await B.w.evaluate(async () => { const g = await msgFileGet(MA.id); return g.blob.size; }) === fs.statSync(wavFile).size);
  ok('chat song: the play button turns into pause, and a progress bar moves', await until(B, () => { const a = document.querySelector(`.mb-aud[data-aud="${MA.id}"]`); return a && a.classList.contains('playing') && parseFloat(a.querySelector('.mb-abar b').style.width) > 0; }));
  await B.w.click('#soc-mcb .mb:not(.me) .mb-aud [data-act="msg-aplay"]'); ok('chat song: pause', await until(B, () => MA.a.paused));
  await shot(B, 'chat-song-1500');
  /* bob drops an MP3 on the chat (made with lamejs in his page) */
  const mp3 = await B.w.evaluate(async () => { if (!window.lamejs) await new Promise((res, rej) => { const s = document.createElement('script'); s.src = 'lib/lame.min.js'; s.onload = res; s.onerror = rej; document.head.appendChild(s); });
    const enc = new lamejs.Mp3Encoder(1, 44100, 128), n = 44100 * 4, pcm = new Int16Array(n); for (let i = 0; i < n; i++) pcm[i] = Math.round(Math.sin(i / 44100 * 392 * 2 * Math.PI) * 9000); const out = [];
    for (let i = 0; i < n; i += 1152) { const b = enc.encodeBuffer(pcm.subarray(i, i + 1152)); if (b.length) out.push(new Uint8Array(b)); } out.push(new Uint8Array(enc.flush())); const blob = new Blob(out, { type: 'audio/mpeg' });
    const dt = new DataTransfer(); dt.items.add(new File([blob], 'Beat 12 (rough).mp3', { type: 'audio/mpeg' })); const box = document.querySelector('#soc-mcb');
    box.dispatchEvent(new DragEvent('dragover', { dataTransfer: dt, bubbles: true, cancelable: true })); box.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true })); return blob.size; });
  ok('chat song: an MP3 dropped on the chat waits in the composer (not imported into the library)', await until(B, () => /Beat 12 \(rough\)\.mp3/.test((document.querySelector('#soc-mpic .mc-file') || {}).textContent || '')) && mp3 > 1000);
  await B.w.click('[data-act="msg-send"]');
  ok('chat song: alice gets the MP3', await until(A, () => [...document.querySelectorAll('#soc-mcb .mb:not(.me) .mb-aud b')].some(b => /Beat 12/.test(b.textContent)), null, 30000));
  { const n0 = await A.w.evaluate(() => S.tracks.length); await A.w.evaluate(() => { const a = [...document.querySelectorAll('#soc-mcb .mb:not(.me) .mb-aud')].find(x => /Beat 12/.test(x.textContent)); return msgAudLib(a.dataset.aud); });
    ok('chat song: Add to your Library makes it a song in the library', await until(A, n => S.tracks.length === n + 1 && /Beat 12/.test(S.tracks[S.tracks.length - 1].title), n0)); }
  ok('chat list: a song shows as Audio, a picture as Photo', await B.w.evaluate(() => { const M = msgM(), c = M.chats.find(x => x.kind === 'dm'); return /Audio/.test(msgRow(c)); }));

  /* notification cards: alice is on another page, bob writes */
  await A.w.evaluate(() => { act('nav', { dataset: { view: 'library' } }); S.prefs.msgToasts = true; S.prefs.socToasts = true; S.prefs.dnd = false; save(); });
  const bobSays = async text => { await B.w.evaluate(() => { const M = msgM(), id = M.chats.find(x => x.kind === 'dm').id; if (M.open !== id) msgOpenChat(id); }); await until(B, () => !!document.querySelector('#soc-mtext'));
    await B.w.fill('#soc-mtext', text); await B.w.click('[data-act="msg-send"]'); await until(B, t => [...document.querySelectorAll('#soc-mcb .mb.me:not(.pend) .mb-t')].some(e => e.textContent === t), text); };
  const tick = o => o.w.evaluate(async () => { UI.socUnAt = 0; UI.socNotifAt = 0; await socTick(); });
  await bobSays('Are you around later?'); await tick(A);
  ok('card: a new message pops up in the corner, decrypted, with name and avatar', await until(A, () => { const c = document.querySelector('#ntstack .ntc-msg'); return c && /Are you around later\?/.test(c.textContent) && /Bob/.test(c.textContent) && !!c.querySelector('.po-av'); }, null, 15000));
  ok('card: Reply, Open, Mute this chat and dismiss', await A.w.evaluate(() => ['msg-ntreply', 'msg-ntopen', 'msg-ntmute', 'msg-ntx'].every(a => !!document.querySelector(`#ntstack .ntc-msg [data-act="${a}"]`))));
  ok('card: above the player bar, bottom right', await A.w.evaluate(() => { const c = document.querySelector('#ntstack .ntc').getBoundingClientRect(), b = document.querySelector('#bar'), bar = b && getComputedStyle(b).display !== 'none' && b.getBoundingClientRect().height ? b.getBoundingClientRect() : { top: innerHeight }; return c.bottom <= bar.top && c.right > innerWidth - 60; }));
  ok('badge: the Social item counts the unread message', await until(A, () => +((document.querySelector('#side .navbtn[data-view="social"] em') || {}).textContent || 0) >= 1));
  await shot(A, 'card-message-1500');
  await A.w.click('#ntstack [data-act="msg-ntreply"]'); ok('card: Reply opens a box right there', await until(A, () => !!document.querySelector('#ntstack .ntc-r input')));
  await A.w.keyboard.type('Yes, after 8!'); await A.w.keyboard.press('Enter');
  ok('card: the reply is sent (bob reads it) and the card goes', await until(B, () => [...document.querySelectorAll('#soc-mcb .mb:not(.me) .mb-t')].some(e => /after 8/.test(e.textContent)), null, 20000) && await until(A, () => !document.querySelector('#ntstack .ntc-msg')));
  /* a picture only: "Photo" */
  await B.w.evaluate(async () => { const M = msgM(), id = M.chats.find(x => x.kind === 'dm').id, p = await socPrepPic(await (await fetch(document.querySelector('#soc-mcb .mb-img img').src)).blob()); (M.dpic = M.dpic || {})[id] = { ...p, url: URL.createObjectURL(await (await fetch(p.data)).blob()) }; await msgSendNow(id); });
  await tick(A); ok('card: a picture says Photo', await until(A, () => /Photo/.test((document.querySelector('#ntstack .ntc-msg .ntc-t') || {}).textContent || ''), null, 15000));
  await A.w.click('#ntstack [data-act="msg-ntx"]'); ok('card: dismiss', await until(A, () => !document.querySelector('#ntstack .ntc')));
  /* stack of three, auto-hide unless hovered */
  await A.w.evaluate(() => { NT.hover = true; }); /* hold them while they pile up */
  for (const t of ['one', 'two', 'three', 'four']) { await bobSays('stack ' + t); await tick(A); await until(A, t => [...document.querySelectorAll('#ntstack .ntc-t')].some(e => e.textContent.includes(t)), 'stack ' + t, 8000); }
  ok('cards: at most three at a time, newest kept', await A.w.evaluate(() => { const L = [...document.querySelectorAll('#ntstack .ntc-t')].map(e => e.textContent); return L.length === 3 && /four/.test(L[2]) && !L.some(x => /stack one/.test(x)); }));
  await A.w.evaluate(() => { NT.hover = false; NT.list.forEach(ntTimer); }); await A.w.hover('#ntstack .ntc'); await sleep(9500);
  ok('cards: they stay while the mouse is over them', await A.w.evaluate(() => document.querySelectorAll('#ntstack .ntc').length === 3));
  await A.w.mouse.move(40, 40); ok('cards: and hide by themselves a few seconds later', await until(A, () => !document.querySelector('#ntstack .ntc'), null, 15000));
  /* Mute this chat */
  await bobSays('mute me'); await tick(A); await until(A, () => !!document.querySelector('#ntstack .ntc-msg'), null, 15000); await A.w.click('#ntstack [data-act="msg-ntmute"]');
  ok('card: Mute this chat mutes it on the server', await (async () => { await sleep(800); return (await db.prepare("SELECT muted FROM chat_members WHERE chat_id = ? AND uid = 'ua'").bind(dmId).first()).muted === 1; })());
  await bobSays('you muted me'); await tick(A); await sleep(1500); ok('card: none for a muted chat', await A.w.evaluate(() => !document.querySelector('#ntstack .ntc')));
  await A.w.evaluate(async id => { await srvJson('POST', `/v1/msg/chats/${id}/mute`, { muted: false }); msgM().chats.find(x => x.id === id).muted = false; }, dmId);
  /* the Settings switch */
  await A.w.evaluate(() => act('nav', { dataset: { view: 'settings' } })); await until(A, () => !!document.querySelector('#ntcard [data-k="msgToasts"]'));
  await shot(A, 'settings-notifications-1500');
  await A.w.click('#ntcard [data-k="msgToasts"]'); ok('settings: Message notifications switch off', await A.w.evaluate(() => S.prefs.msgToasts === false && document.querySelector('#ntcard [data-k="msgToasts"]').getAttribute('aria-checked') === 'false'));
  await bobSays('nobody sees this card'); await tick(A); await sleep(1500); ok('settings: off means no card (the count still shows)', await A.w.evaluate(() => !document.querySelector('#ntstack .ntc') && !!document.querySelector('#side .navbtn[data-view="social"] em')));
  ok('sidebar: the Social count is a "new" badge, and a sidebar redraw keeps it (bh-feed-earth)', await A.w.evaluate(() => { const n0 = document.querySelector('#side .navbtn[data-view="social"] em').textContent; renderSide(); const e = document.querySelector('#side .navbtn[data-view="social"] em'), cs = e && getComputedStyle(e);
    return !!e && e.textContent === n0 && +n0 === socNavCount() && e.classList.contains('new') && parseFloat(cs.borderTopLeftRadius) >= 9 && cs.backgroundColor !== 'rgba(0, 0, 0, 0)' && /new/.test(e.getAttribute('aria-label')); }));
  ok('sidebar: no count shows next to Library (owner)', await A.w.evaluate(() => { const e = document.querySelector('#side .navbtn[data-view="library"] em'); return !e || getComputedStyle(e).display === 'none'; }));
  await A.w.click('#ntcard [data-k="msgToasts"]'); ok('settings: back on', await A.w.evaluate(() => S.prefs.msgToasts === true));
  await A.w.evaluate(() => { S.prefs.dnd = true; save(); }); await bobSays('do not disturb'); await tick(A); await sleep(1500); ok('do not disturb: no cards', await A.w.evaluate(() => !document.querySelector('#ntstack .ntc')));
  await A.w.evaluate(() => { S.prefs.dnd = false; save(); });
  /* Open */
  await bobSays('open me'); await tick(A); await until(A, () => !!document.querySelector('#ntstack .ntc-msg'), null, 15000); await A.w.click('#ntstack [data-act="msg-ntopen"]');
  ok('card: Open goes to the chat', await until(A, id => S.view === 'social' && msgM().open === id && [...document.querySelectorAll('#soc-mcb .mb-t')].some(e => /open me/.test(e.textContent)), dmId, 15000));
  await bobSays('chat is open'); await A.w.evaluate(async () => { UI.socUnAt = 0; await msgRefresh(); }); await sleep(1500);
  ok('card: none for the chat you have open', await A.w.evaluate(() => !document.querySelector('#ntstack .ntc')));
  ok('badge: reading the chat clears its count', await until(A, () => { const M = msgM(); return M.chats.every(c => !c.unread); }, null, 15000));
  /* likes, follows: the same card without Reply */
  await A.w.evaluate(() => act('nav', { dataset: { view: 'library' } })); await A.w.evaluate(async () => { UI.socNotifAt = 0; await socNotifCount(); });
  await call(U.cara, '/v1/posts/' + srvPost.id + '/like', { body: {} }); await tick(A);
  ok('card: a like pops up too, without Reply', await until(A, () => { const c = document.querySelector('#ntstack .ntc-soc'); return c && /liked your post/.test(c.textContent) && /Cara/.test(c.textContent) && !c.querySelector('[data-act="msg-ntreply"]'); }, null, 15000));
  ok('badge: messages and notifications add up on the Social item', await A.w.evaluate(() => +(document.querySelector('#side .navbtn[data-view="social"] em') || {}).textContent === (UI.socBadge || 0) + (UI.socNotifN || 0) && UI.socNotifN >= 1));
  await shot(A, 'card-like-1500');
  ok('card: solid enough to read on any glass (bh-feed-earth: at least 90% opaque, full-strength text)', await A.w.evaluate(() => { const c = document.querySelector('#ntstack .ntc-soc'), m = getComputedStyle(c).backgroundColor.match(/[\d.]+/g).map(Number), s = getComputedStyle(c.querySelector('.ntc-s') || c); return (m.length === 3 || m[3] >= .9) && s.color === getComputedStyle(c).color; }), await A.w.evaluate(() => { const c = document.querySelector('#ntstack .ntc-soc'); if (!c) return 'no card'; const s = c.querySelector('.ntc-s') || c; return [getComputedStyle(c).backgroundColor, getComputedStyle(c).color, getComputedStyle(s).color, document.documentElement.dataset.skin || '', document.documentElement.dataset.tone || '']; }));
  await A.w.click('#ntstack .ntc-soc [data-act="msg-ntopen"]'); ok('card: Open on a like opens the post', await until(A, id => S.view === 'social' && socScr().k === 'post' && socScr().id === id, srvPost.id, 15000));
  await A.w.evaluate(() => socNav('notif')); ok('badge: looking at Notifications clears them', await until(A, () => !UI.socNotifN));
  ok('polling: nothing is asked while the window is hidden', await A.w.evaluate(async () => { const real = UI.tokTest.json; let n = 0; UI.tokTest.json = async (...a) => { n++; return real(...a); }; Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); UI.socUnAt = 0; UI.socNotifAt = 0; await socTick(); delete document.hidden; UI.tokTest.json = real; return n === 0; }));

  /* ---------- friends: Follow back, the Friends label, the lists, Unfollow asks first, the Friends filter ---------- */
  await A.w.evaluate(() => { UI.soc.stack = []; socTabSet('following', true); }); await until(A, () => (UI.soc.feed || {}).loaded);
  ok('friends filter: only friends (cara), not bob yet (he doesn\'t follow alice)', await A.w.evaluate(() => { const L = [...document.querySelectorAll('#soc-fb .po .po-h')].map(e => e.textContent); return L.length > 0 && L.every(h => h === '@cara'); }), await A.w.evaluate(() => [...document.querySelectorAll('#soc-fb .po .po-h')].map(e => e.textContent)));
  await shot(A, 'feed-friends-1500');
  await B.w.evaluate(() => openProfile('alice'));
  ok('profile: alice follows bob, so bob sees Follow back and "Follows you"', await until(B, () => { const b = document.querySelector('#modal [data-act="pfx-follow"]'); return b && /Follow back/.test(b.textContent) && /Follows you/.test(document.querySelector('#modal .pfx-hd').textContent); }));
  await B.w.click('#modal [data-act="pfx-follow"]');
  ok('follow back: Following, and the Friends label', await until(B, () => /Following/.test(document.querySelector('#modal [data-act="pfx-follow"]').textContent) && !!document.querySelector('#modal .pfx-friend')));
  ok('follow back: the server has both follows', !!(await db.prepare("SELECT 1 x FROM follows WHERE follower = 'ub' AND followee = 'ua' AND state = 'ok'").first()));
  await shot(B, 'profile-friends-1500');
  await B.w.click('#modal .pfx-cnt [data-k="friends"]');
  ok('profile: the Friends tab lists alice\'s friends (bob, cara)', await until(B, () => { const L = [...document.querySelectorAll('#modal .pfx-people .sp-t small')].map(e => e.textContent); return L.some(x => /@bob/.test(x)) && L.some(x => /@cara/.test(x)) && L.length === 2; }));
  ok('profile: in the list, bob is "You" and cara has a Follow button', await B.w.evaluate(() => { const rows = [...document.querySelectorAll('#modal .pfx-people .sp-row')]; const me = rows.find(r => /@bob/.test(r.textContent)), c = rows.find(r => /@cara/.test(r.textContent)); return /You/.test(me.textContent) && !me.querySelector('.sp-fol') && /Follow/.test(c.querySelector('.sp-fol').textContent); }));
  await B.w.click('#modal [data-act="pfx-tab"][data-k="followers"]'); /* followers and following open from the counts (owner: tabs are Music, Posts, Replies, Media) */ ok('profile: Followers tab', await until(B, () => [...document.querySelectorAll('#modal .pfx-people .sp-t small')].some(e => /@cara/.test(e.textContent))));
  await B.w.click('#modal [data-act="pfx-tab"][data-k="following"]'); ok('profile: Following tab (bob, cara)', await until(B, () => document.querySelectorAll('#modal .pfx-people .sp-row').length === 2));
  await shot(B, 'profile-following-1500');
  await B.w.click('#modal [data-act="pfx-follow"]');
  ok('unfollow: asks first', await until(B, () => UI.modal && UI.modal.kind === 'confirm' && /Unfollow @alice\?/.test(document.querySelector('#modal').textContent)));
  await shot(B, 'unfollow-ask-1500');
  await B.w.click('#modal [data-act="close-modal"]');
  ok('unfollow: Cancel keeps the follow, and the profile window comes back', await until(B, () => UI.modal && UI.modal.kind === 'profile' && /Following/.test((document.querySelector('#modal [data-act="pfx-follow"]') || {}).textContent || '')) && !!(await db.prepare("SELECT 1 x FROM follows WHERE follower = 'ub' AND followee = 'ua'").first()));
  await B.w.evaluate(() => closeModal());
  await A.w.evaluate(() => { UI.soc.feeds = {}; socTabSet('following', true); }); await until(A, () => (UI.soc.feed || {}).loaded);
  ok('friends filter: bob is a friend now, his posts show', await until(A, () => [...document.querySelectorAll('#soc-fb .po .po-h')].some(e => e.textContent === '@bob' || e.title === '@bob')));
  ok('friends: the feed\'s own profile screen and the search say Friends too', await A.w.evaluate(async () => { const r = await srvJson('GET', '/v1/u/bob'); return r.ok && r.data.profile.friend === true; }));

  /* ---------- For you and Following ---------- */
  await call(U.admin, '/v1/me/handle', { body: { handle: 'dj_echo' } }); await call(U.admin, '/v1/me/profile', { method: 'PUT', body: { name: 'DJ Echo' } });
  const pe = await call(U.admin, '/v1/posts', { body: { text: 'Free sample pack for everyone, link in bio' } }); await call(U.bob, '/v1/posts/' + pe.j.post.id + '/like', { body: {} }); await call(U.cara, '/v1/posts/' + pe.j.post.id + '/like', { body: {} });
  await A.w.evaluate(() => { UI.soc.feeds = {}; socTabSet('foryou'); });
  ok('tabs: For you, Following, Regional, Global and Compass Picks at the top of the feed, For you on', await until(A, () => { const t = [...document.querySelectorAll('#soc-fb .sf-tabs button')]; return t.length === 5 && /For you/.test(t[0].textContent) && t[0].classList.contains('on') && /Following/.test(t[1].textContent) && /Regional/.test(t[2].textContent) && /Global/.test(t[3].textContent) && /Compass Picks/.test(t[4].textContent); }));
  ok('for you: a post from outside alice\'s network (liked by people she follows), marked Suggested', await until(A, id => { const p = document.querySelector(`#soc-fb .po[data-post="${id}"]`); return p && /Suggested for you/.test(p.textContent); }, pe.j.post.id, 15000));
  ok('for you: asked the ranked feed', await A.w.evaluate(() => UI.soc.feeds.foryou && UI.soc.feeds.foryou.loaded && !UI.soc.feeds.following));
  await shot(A, 'feed-foryou-1500');
  await A.w.click('#soc-fb .sf-tabs [data-k="following"]');
  ok('following: newest first, only people alice follows (no suggestion)', await until(A, id => { const L = [...document.querySelectorAll('#soc-fb .po[data-post]')]; return L.length > 2 && !L.some(p => p.dataset.post === id) && !document.querySelector('#soc-fb .po-sugg'); }, pe.j.post.id));
  ok('following: an Everyone / Friends filter', await A.w.evaluate(() => [...document.querySelectorAll('#soc-fb .sf-filt button')].map(b => b.textContent.trim()).join() === 'Everyone,Friends'));
  ok('tabs: remembered', await A.w.evaluate(() => S.socTab === 'following'));
  await A.w.click('#soc-fb .sf-tabs [data-k="foryou"]'); ok('tabs: back to For you', await until(A, () => document.querySelector('#soc-fb .sf-tabs button.on').dataset.k === 'foryou'));

  /* ---------- search: live results, keyboard, the full view ---------- */
  await A.w.click('#soc-q'); await A.w.keyboard.type('bo');
  ok('search: live results under the field, people first', await until(A, () => { const r = document.querySelector('#soc-qres'); return r && !r.hidden && /People/.test(r.textContent) && /@bob/.test((r.querySelector('.ss-ri') || {}).textContent || ''); }, null, 10000));
  await A.w.keyboard.type('b'); /* "bob": posts too */
  ok('search: posts after people', await until(A, () => { const r = document.querySelector('#soc-qres'), t = r ? r.textContent : ''; return UI.soc.qr.q === 'bob' && !UI.soc.qr.busy && /People/.test(t) && /Posts/.test(t) && t.indexOf('People') < t.indexOf('Posts'); }, null, 10000));
  await shot(A, 'search-live-1500');
  await A.w.keyboard.press('ArrowDown');
  ok('search: arrow keys move through the results', await A.w.evaluate(() => document.querySelector('#soc-qres .ss-ri.on') && document.querySelector('#soc-qres .ss-ri.on').getAttribute('aria-selected') === 'true' && document.querySelector('#soc-q').getAttribute('aria-activedescendant') === 'soc-qi-0'));
  await A.w.keyboard.press('Enter');
  ok('search: Enter on a person opens their profile', await until(A, () => UI.modal && UI.modal.kind === 'profile' && UI.pf && UI.pf.h === 'bob'));
  await A.w.evaluate(() => closeModal());
  await A.w.click('#soc-q'); await A.w.fill('#soc-q', 'beat tape'); await sleep(500); await A.w.keyboard.press('Enter');
  ok('search: Enter opens the full results, a screen with Back', await until(A, () => socScr().k === 'search' && !!document.querySelector('#soc-fh [data-act="soc-back"]') && /Search/.test(document.querySelector('#soc-fh h1').textContent)));
  ok('search: People and Posts tabs; the post about the beat tape is under Posts', await (async () => { await A.w.click('#soc-fb .sr-tabs [data-k="posts"]'); return until(A, () => [...document.querySelectorAll('#soc-fb .po-text')].some(e => /beat tape/i.test(e.textContent)), null, 10000); })());
  await shot(A, 'search-posts-1500');
  await A.w.fill('#soc-q2', 'cara'); await A.w.press('#soc-q2', 'Enter'); await A.w.click('#soc-fb .sr-tabs [data-k="people"]');
  ok('search: the full view searches again; People shows Friends and a Following button', await until(A, () => { const r = document.querySelector('#soc-fb .sr-people .sp-row'); return r && /@cara/.test(r.textContent) && /Friends/.test(r.textContent) && /Following/.test(r.querySelector('.sp-fol').textContent); }, null, 10000));
  await shot(A, 'search-people-1500');
  await A.w.click('#soc-fb .sr-people .sp-fol'); ok('search: Following asks before unfollowing', await until(A, () => UI.modal && UI.modal.kind === 'confirm')); await A.w.click('#modal [data-act="close-modal"]');
  await A.w.click('#soc-fh [data-act="soc-back"]'); ok('search: Back leaves the results', await until(A, () => socScr().k !== 'search'));
  await A.w.setViewportSize({ width: 1100, height: 700 }); await sleep(500);
  ok('search: in a small window the bar has a search button that opens the full view', await A.w.evaluate(() => getComputedStyle(document.querySelector('#soc-fh .sfb-q')).display !== 'none' && getComputedStyle(document.querySelector('#soc-fh .ss-q')).display === 'none'));
  await shot(A, 'bar-small-1100');
  await A.w.click('#soc-fh .sfb-q'); ok('search: its field takes the typing', await until(A, () => socScr().k === 'search' && document.activeElement && document.activeElement.id === 'soc-q2'));
  await A.w.evaluate(() => { UI.soc.stack = []; socPaintFeed(); }); await A.w.setViewportSize({ width: 1500, height: 900 }); await sleep(400);

  /* signed out */
  const sOut = await A.w.evaluate(async () => { const keep = UI.acct; UI.acct = { available: true, signedIn: false }; renderMain(); await new Promise(r => setTimeout(r, 300)); const t = [...document.querySelectorAll('.soc .soc-empty h3')].map(e => e.textContent), b = document.querySelectorAll('.soc [data-act="acct-in"]').length; UI.acct = keep; return { t, b }; });
  ok('signed out: a sign-in prompt in both columns (and the sidebar)', sOut.b >= 2 && sOut.t.length === 2, sOut);
  await A.w.evaluate(async () => { renderMain(); });
  await until(A, () => !!document.querySelector('#soc-ml') && msgM().chats.some(x => x.kind === 'dm'), null, 30000); /* the chats load again after signing back in (slow on a busy machine) */


  /* ---------- song posts (bh-songposts): artists only, the player box in its theme, plays, library adds, stats ---------- */
  const wav = (secs, rate = 8000, hz = 440) => { const n = Math.round(secs * rate), b = Buffer.alloc(44 + n * 2); b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVE', 8); b.write('fmt ', 12); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40);
    for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(Math.sin(i / rate * hz * 2 * Math.PI) * 9000 * (1 - (i % rate) / rate * .5)), 44 + i * 2); return b; };
  const longWav = path.join(TMP, 'Night Drive.wav'), shortWav = path.join(TMP, 'Short Loop.wav'); fs.writeFileSync(longWav, wav(380)); fs.writeFileSync(shortWav, wav(7, 8000, 330));
  ok('songs: a long test song (over one 5 MiB part)', fs.statSync(longWav).size > 5.5 * 1024 * 1024);
  /* alice is not an artist: the song button explains and opens the Artist profile tab */
  await go(A, 'social'); await A.w.evaluate(() => { UI.soc.stack = []; S.socFull = ''; save(); renderMain(); socPaintFeed(); }); await sleep(500);
  await A.w.click('#soc-fb [data-act="sb-pick"]');
  ok('songs: a listener sees why songs are locked', await until(A, () => /Switch on your artist profile to post songs/.test((document.querySelector('.scs-lock') || {}).textContent || '')));
  await shot(A, 'song-locked-1500');
  await A.w.click('.scs-lock [data-act="sb-artist"]');
  ok('songs: its button opens the profile at the Artist profile tab', await until(A, () => UI.modal && UI.modal.kind === 'profile' && UI.pf && UI.pf.tab === 'artist'));
  await A.w.evaluate(() => closeModal()); await sleep(300);
  ok('songs: the server refuses a listener\'s upload too', await A.w.evaluate(async () => { const r = await srvJson('POST', '/v1/posts/audio', { size: 1000 }); return !r.ok && /artist profile/i.test(r.error); }));
  /* bob is an artist */
  await db.prepare("UPDATE profiles SET artist_on = 1, artist = 'Bob O' WHERE handle = 'bob'").run();
  await B.w.evaluate(async () => { await profSync(); UI.soc.stack = []; S.socFull = ''; renderMain(); socPaintFeed(); }); await sleep(500);
  const pickFile = async (o, file) => { await o.w.click('#soc-fb [data-act="sb-pick"]'); await until(o, () => !!document.querySelector('#ctx [data-act="sb-file"]'));
    const [fc] = await Promise.all([o.w.waitForEvent('filechooser', { timeout: 5000 }).catch(() => null), o.w.click('#ctx [data-act="sb-file"]')]); if (fc) await fc.setFiles(file); return !!fc; };
  ok('songs: an artist picks a song file', await pickFile(B, longWav));
  ok('songs: the title is filled in from the file', await until(B, () => (document.querySelector('#soc-stitle') || {}).value === 'Night Drive'));
  ok('songs: the player look starts at Current theme, with a preview', await B.w.evaluate(() => document.querySelector('.scs [data-act="sb-theme"][data-k="current"]').classList.contains('on') && !!document.querySelector('.scs-prev .sbx') && !document.querySelector('.scs-prev .sbx').getAttribute('style')));
  await B.w.click('.scs [data-act="sb-theme"][data-k="custom"]');
  await B.w.evaluate(() => { const set = (k, v) => { const i = document.querySelector('#soc-sc-' + k); i.value = v; i.dispatchEvent(new Event('input', { bubbles: true })); }; set('accent', '#ff7a00'); set('bg', '#2a1406'); set('bg2', '#06080c'); set('text', '#fff4e8'); });
  ok('songs: custom colours change the preview live', await B.w.evaluate(() => { const st = document.querySelector('.scs-prev .sbx').getAttribute('style'); return /--sb-acc:#ff7a00/.test(st) && /#2a1406/.test(st) && getComputedStyle(document.querySelector('.scs-prev .sbx-play')).backgroundColor === 'rgb(255, 122, 0)'; }));
  await shot(B, 'song-composer-1500');
  await B.w.click('#soc-text'); await B.w.keyboard.type('Night Drive, out now.'); await B.w.click('[data-act="soc-post"]:not([data-reply="1"])');
  ok('songs: uploading shows progress', await until(B, () => !!document.querySelector('.scs-up'), null, 8000));
  ok('songs: the song post appears with its player in custom colours', await until(B, () => { const b = document.querySelector('#soc-fb .po .sbx'); return b && b.dataset.kind === 'custom' && /--sb-acc:#ff7a00/.test(b.getAttribute('style')) && /Night Drive/.test(b.textContent); }, null, 60000));
  const songRow = await db.prepare("SELECT x.id, x.song FROM posts x WHERE x.uid = 'ub' AND x.song IS NOT NULL ORDER BY x.created DESC").first();
  ok('songs: on the server, a 2-part WAV with its theme', songRow && JSON.parse(songRow.song).size === fs.statSync(longWav).size && JSON.parse(songRow.song).type === 'audio/wav' && JSON.parse(songRow.song).theme.accent === '#ff7a00', songRow && songRow.song);
  /* a short song from a project in the library, with the project's theme (when this test profile has a song with audio) */
  const proj = await B.w.evaluate(async () => { for (const c of S.cols.filter(c => !isFolder(c) && !c.example)) for (const t of colTracks(c)) { if (t.post) continue; const b = await DB.get(keyOf(t)); if (b && b.size < 45e6) return { tid: t.id, cid: c.id, name: c.name, title: t.title }; } return null; });
  if (proj) { await B.w.evaluate(p => sbPickTrack(p.tid, p.cid), proj); await until(B, () => !!document.querySelector('#soc-stitle'));
    ok('songs: from a project, its theme can be chosen', await B.w.evaluate(() => !document.querySelector('.scs [data-act="sb-theme"][data-k="project"]').disabled));
    await B.w.click('.scs [data-act="sb-theme"][data-k="project"]'); await B.w.click('[data-act="soc-post"]:not([data-reply="1"])');
    ok('songs: a project-theme song is posted', await until(B, () => { const b = document.querySelector('#soc-fb .po .sbx'); return b && b.dataset.kind === 'project'; }, null, 120000)); }
  else ok('songs: (this test profile has no project song with audio; project theme checked in the unit of the composer only)', true);
  ok(await pickFile(B, shortWav) && await until(B, () => (document.querySelector('#soc-stitle') || {}).value === 'Short Loop'), 'songs: a short song, current theme');
  /* ui-social: with a cover, so the listener can open it full size */
  const coverPng = path.join(TMP, 'loop-cover.png'); fs.writeFileSync(coverPng, png(700, 700, (x, y) => [40 + (x >> 3), 30, 120 + (y >> 3)]));
  { const [fcv] = await Promise.all([B.w.waitForEvent('filechooser', { timeout: 5000 }).catch(() => null), B.w.click('.scs [data-act="sb-cover"]')]); if (fcv) await fcv.setFiles(coverPng); }
  ok('songs: a cover is added to the short song', await until(B, () => !!(UI.soc.draft.song && UI.soc.draft.song.cover)));
  await B.w.click('[data-act="soc-post"]:not([data-reply="1"])');
  ok('songs: posted in the viewer\'s current theme', await until(B, () => { const b = document.querySelector('#soc-fb .po .sbx'); return b && b.dataset.kind === 'current' && /Short Loop/.test(b.textContent) && !b.getAttribute('style'); }, null, 30000));
  const shortId = await B.w.evaluate(() => document.querySelector('#soc-fb .po .sbx').dataset.song), nightId = songRow.id;
  /* alice listens */
  await A.w.evaluate(() => { UI.soc.feed.at = 0; socFeedLoad(); });
  ok('songs: the listener\'s feed shows the song posts', await until(A, id => !!document.querySelector(`#soc-fb .sbx[data-song="${id}"]`), shortId, 20000));
  /* ui-social (owner): the cover opens full size, with Download cover; Esc closes it and the cover has the focus again */
  ok('cover: the song box\'s cover is a button that opens it (zoom cursor, a name)', await A.w.evaluate(id => { const c = document.querySelector(`#soc-fb .sbx[data-song="${id}"] .sbx-cov`); return !!c && c.tagName === 'BUTTON' && c.dataset.act === 'sb-coverview' && getComputedStyle(c).cursor === 'zoom-in' && /Open the cover of Short Loop/.test(c.getAttribute('aria-label')); }, shortId));
  await A.w.evaluate(id => document.querySelector(`#soc-fb .sbx[data-song="${id}"]`).scrollIntoView({ block: 'center' }), shortId); await sleep(300);
  await A.w.click(`#soc-fb .sbx[data-song="${shortId}"] .sbx-cov`);
  ok('cover: it opens big over the app, the full picture the post has (700 px squared to 600), with Download cover focused', await until(A, () => { const p = document.querySelector('#coverpop.sbcv'), i = p && p.querySelector('img'); return !!i && i.complete && i.naturalWidth >= 600 && i.getBoundingClientRect().width > 400 && document.activeElement && document.activeElement.dataset.act === 'sb-coverdl' && /Download cover/.test(document.activeElement.textContent); }));
  await shot(A, 'song-cover-dark-1500');
  const saved = await A.w.evaluate(async () => { const real = saveBlob; let got = null; saveBlob = async (n, b) => { got = { n, size: b.size, type: b.type }; }; try { document.querySelector('#coverpop [data-act="sb-coverdl"]').click(); for (let i = 0; i < 40 && !got; i++) await new Promise(r => setTimeout(r, 100)); } finally { saveBlob = real; } return { got, open: !!document.querySelector('#coverpop') }; });
  ok('cover: Download cover saves the picture as "Artist - Title cover", and the viewer stays open', !!saved.got && saved.got.n === 'Bob O - Short Loop cover.' + (/png/.test(saved.got.type) ? 'png' : /webp/.test(saved.got.type) ? 'webp' : 'jpg') && saved.got.size > 1000 && saved.open, saved);
  await A.w.evaluate(() => act('pref-theme', { dataset: { k: 'light' } })); await sleep(500); await shot(A, 'song-cover-light-1500'); await A.w.evaluate(() => act('pref-theme', { dataset: { k: 'dark' } })); await sleep(300);
  await A.w.keyboard.press('Escape');
  ok('cover: Esc closes it and the cover has the focus again', await until(A, id => !document.querySelector('#coverpop') && document.activeElement && document.activeElement.classList.contains('sbx-cov') && document.activeElement.closest('.sbx').dataset.song === id, shortId, 5000));
  await A.w.click(`#soc-fb .sbx[data-song="${shortId}"] .sbx-cov`); await until(A, () => !!document.querySelector('#coverpop.sbcv'));
  await A.w.mouse.click(8, 8); ok('cover: a click outside closes it too', await until(A, () => !document.querySelector('#coverpop'), null, 5000));
  ok('songs: "current" uses the listener\'s own theme, custom uses the poster\'s colours', await A.w.evaluate(([s, n]) => { const a = document.querySelector(`#soc-fb .sbx[data-song="${s}"]`), b = document.querySelector(`#soc-fb .sbx[data-song="${n}"]`); return !!a && !!b && !a.getAttribute('style') && getComputedStyle(b.querySelector('.sbx-play')).backgroundColor === 'rgb(255, 122, 0)' && getComputedStyle(a.querySelector('.sbx-play')).backgroundColor !== getComputedStyle(b.querySelector('.sbx-play')).backgroundColor; }, [shortId, nightId]));
  await A.w.evaluate(id => document.querySelector(`#soc-fb .sbx[data-song="${id}"]`).scrollIntoView({ block: 'center' }), nightId); await sleep(400); await shot(A, 'song-feed-1500');
  await A.w.click(`#soc-fb .sbx[data-song="${shortId}"] [data-act="sb-play"]`);
  ok('songs: the box plays through the main player', await until(A, id => !audio.paused && audio.currentTime > 0.3 && S.cur && trk(S.cur).post.id === id && !!document.querySelector('#bar'), shortId, 10000));
  ok('songs: the button turns to pause and time moves', await until(A, id => { const b = document.querySelector(`#soc-fb .sbx[data-song="${id}"]`); return b.classList.contains('playing') && /Pause/.test(b.querySelector('.sbx-play').getAttribute('aria-label')) && b.querySelector('.sbx-cur').textContent !== '0:00' && +b.querySelector('.stm-bars').getAttribute('aria-valuenow') > 1; }, shortId, 8000));
  ok('songs: the song box never has a second audio source playing', await A.w.evaluate(() => SB.a.paused && [players[0], players[1]].filter(a => !a.paused).length === 1));
  ok('songs: a short song counts as a play once it has been heard to the end', await until(A, () => !!LIBP.counted, null, 15000) && await (async () => { await sleep(800); return !!(await db.prepare("SELECT 1 FROM post_plays WHERE post = ? AND uid = 'ua' AND source = 'feed'").bind(shortId).first()); })());
  ok('songs: the public play count goes up in the box', await until(A, id => /1 play/.test(document.querySelector(`#soc-fb .sbx[data-song="${id}"] .sbx-plays`).textContent), shortId));
  await A.w.click(`#soc-fb .sbx[data-song="${shortId}"] [data-act="sb-save"]`); await A.w.click(`#soc-fb .sbx[data-song="${nightId}"] [data-act="sb-save"]`);
  ok('songs: added to the library, streaming from the post', await until(A, ([s, n]) => [s, n].every(id => S.tracks.some(t => t.post && t.post.id === id && srcs[t.id] && /\/v1\/pub\/songs\//.test(srcs[t.id]))), [shortId, nightId]));
  ok('songs: the box says it is in your library', await A.w.evaluate(id => /In your library/.test(document.querySelector(`#soc-fb .sbx[data-song="${id}"] [data-act="sb-save"]`).title), shortId));
  ok('songs: it plays from the Library through the main player', await A.w.evaluate(async id => { const t = S.tracks.find(t => t.post && t.post.id === id); playTrack(t.id); await new Promise(r => setTimeout(r, 1500)); return audio.dataset.tid === t.id && /\/v1\/pub\/songs\//.test(audio.src) && !audio.error && SB.a.paused; }, shortId));
  await A.w.evaluate(() => { if (S.playing) toggle(); });
  await A.w.click(`#soc-fb .sbx[data-song="${nightId}"] .po-act.like, #soc-fb .po[data-post="${nightId}"] .po-act.like`).catch(() => { });
  /* the artist removes Night Drive: library copies say so */
  ok('songs: the artist deletes a song post', await B.w.evaluate(async id => (await srvJson('DELETE', '/v1/posts/' + id)).ok, nightId));
  ok('songs: its audio is gone from the server', !(await (await mf.getR2Bucket('FILES')).head(JSON.parse(songRow.song).key)));
  await A.w.evaluate(async () => { UI.sbSyncAt = 0; await sbLibSync(); });
  ok('songs: the library copy is marked no longer available', await A.w.evaluate(id => { const t = S.tracks.find(t => t.post && t.post.id === id); return !!t && t.post.gone === true && !srcs[t.id]; }, nightId));
  ok('songs: playing it says so instead of failing', await A.w.evaluate(async id => { const t = S.tracks.find(t => t.post && t.post.id === id); playTrack(t.id); await new Promise(r => setTimeout(r, 200)); return /no longer available/.test(document.querySelector('#toast').textContent); }, nightId));
  /* stats for the artist */
  await B.w.evaluate(id => { UI.soc.feed.at = 0; return socFeedLoad(); }, shortId); await until(B, id => !!document.querySelector(`#soc-fb .sbx[data-song="${id}"] [data-act="sb-stats"]`), shortId);
  ok('stats: the listener has no Stats button', await A.w.evaluate(id => !document.querySelector(`.sbx[data-song="${id}"] [data-act="sb-stats"]`), shortId));
  await B.w.click(`#soc-fb .sbx[data-song="${shortId}"] [data-act="sb-stats"]`);
  ok('stats: plays, listeners, library adds and likes for the poster', await until(B, () => { const t = [...document.querySelectorAll('.sgs-t')].map(x => x.textContent); return t.length === 4 && /^1Plays/.test(t[0]) && /^1Listeners/.test(t[1]) && /^1Library adds/.test(t[2]); }, null, 15000), await B.w.evaluate(() => [...document.querySelectorAll('.sgs-t')].map(x => x.textContent)));
  ok('stats: a 7-day chart', await B.w.evaluate(() => document.querySelectorAll('.sgs-ch .sgs-b').length === 7));
  await shot(B, 'song-stats-1500');
  await B.w.click('[data-act="sb-days"][data-k="30"]'); ok('stats: 30 days', await until(B, () => document.querySelectorAll('.sgs-ch .sgs-b').length === 30));
  await B.w.evaluate(() => openProfile(null, 'artist'));
  ok('stats: per song in the artist profile tab', await until(B, () => /Short Loop/.test((document.querySelector('.pfa-songs') || {}).textContent || '') && !!document.querySelector('.pfa-songs [data-act="sb-statsgo"]'), null, 15000));
  await shot(B, 'song-artist-tab-1500'); await B.w.evaluate(() => closeModal());
  /* ---------- big songs (bh-feed-earth): over 20 MB the app makes an MP3 for the post and keeps the original; listeners choose ---------- */
  await bigSong({ A, B, TMP, db, mf, until, shot, pickFile });
  await badges({ A, B, call, db, until, shot });
  /* Explore and Notifications from the Feed panel's bar (bh-feed-earth: it was a sidebar on the right, like X's) */
  await B.w.click('#soc-fh [data-act="soc-nav"][data-k="notif"]');
  ok('notifications: alice\'s follow shows for bob', await until(B, () => [...document.querySelectorAll('.nt')].some(x => /Alice Moreno/.test(x.textContent) && /followed you/.test(x.textContent)), null, 15000));
  await shot(B, 'notifications-1500');
  await A.w.click('#soc-fh [data-act="soc-nav"][data-k="explore"]');
  ok('explore: latest posts and people to follow', await until(A, () => document.querySelectorAll('#soc-fb .po').length > 0 && /Latest posts/.test(document.querySelector('#soc-fb').textContent), null, 15000));
  await shot(A, 'explore-1500');
  await A.w.click('#soc-fh [data-act="soc-nav"][data-k="home"]'); await until(A, () => !!document.querySelector('#soc-text'));

  /* ---------- panels: swap by dragging a header, stack, and the right sidebar ---------- */
  ok('bar: no X-style sidebar (no big Post button, no account row): the panels take the page\'s width', await A.w.evaluate(() => { const c = document.querySelector('.soc-canvas').getBoundingClientRect(), m = document.querySelector('#main').getBoundingClientRect(), app = document.querySelector('#side').getBoundingClientRect(); return !document.querySelector('#soc-side, .ss-post, .ss-me, .ss-nav') && c.right > m.right - 40 && app.right <= c.left + 1; }));
  ok('bar: Home, Explore and Notifications in a segmented switch; search, write, Saved, your profile and More as small buttons (2.0.124: no Messages button, Messages has its own panel)', await A.w.evaluate(() => { const seg = [...document.querySelectorAll('#soc-fh .sfb-seg > button')].map(b => b.dataset.k).join(), ib = [...document.querySelectorAll('#soc-fh .sfb-ib')].map(b => b.dataset.k); return seg === 'home,explore,notif' && document.querySelector('#soc-fh .sfb-seg > button.on').dataset.k === 'home' && ['post', 'bookmarks', 'profile', 'more'].every(k => ib.includes(k)) && !ib.includes('msg') && !!document.querySelector('#soc-fh .search #soc-q'); }));
  ok('bar: every button has a name (title and label) for the keyboard and screen readers', await A.w.evaluate(() => [...document.querySelectorAll('#soc-fh button')].every(b => (b.getAttribute('aria-label') || b.textContent.trim()) && b.tabIndex >= 0)));
  await A.w.focus('#soc-fh .sfb-seg [data-k="explore"]'); await A.w.keyboard.press('Enter');
  ok('bar: the switch works from the keyboard', await until(A, () => socScr().k === 'explore' && document.querySelector('#soc-fh .sfb-seg > button.on').dataset.k === 'explore'));
  await A.w.evaluate(() => act('soc-nav', { dataset: { k: 'home' } })); await until(A, () => !!document.querySelector('#soc-text'));
  await A.w.evaluate(() => { const t = document.querySelector('#soc-text'); t.blur(); document.querySelector('#soc-fs').scrollTop = 400; }); await A.w.click('#soc-fh .sfb-ib[data-k="post"]');
  ok('bar: the write button scrolls up to the composer and puts the cursor in it', await until(A, () => document.activeElement && document.activeElement.id === 'soc-text' && document.querySelector('#soc-fs').scrollTop === 0));
  ok('composer: the button says Post (title and label too), busy text Posting…', await A.w.evaluate(() => { const b = document.querySelector('#soc-fb .sc:not(.sc-reply) .sc-go'); return !!b && b.textContent.trim() === 'Post' && b.title === 'Post' && b.getAttribute('aria-label') === 'Post'; }));
  await A.w.click('#soc-fh .sfb-ib[data-k="more"]');
  ok('bar: More has the panel layouts, Refresh and Settings', await until(A, () => { const t = (document.querySelector('#ctx') || {}).textContent || ''; return /Side by side/.test(t) && /Stacked/.test(t) && /Swap feed and messages/.test(t) && /Refresh the feed/.test(t) && /Settings/.test(t); }));
  await A.w.keyboard.press('Escape'); await A.w.evaluate(() => closeCtx());
  ok('bar: the app\'s own account button is at the right end of The Stream tab bar, clear of its buttons', await A.w.evaluate(() => { const ch = document.querySelector('#acctchip'), r = ch.getBoundingClientRect(), h = document.querySelector('#stm-tabs'); if (getComputedStyle(ch).display === 'none' || !h) return false; const hr = h.getBoundingClientRect(), cy = (r.top + r.bottom) / 2; return cy >= hr.top && cy <= hr.bottom && [...h.querySelectorAll('button')].every(b => b.getBoundingClientRect().right <= r.left - 4); }));
  await A.w.dragAndDrop('#soc-fh', '#soc-mslot .sm-search', { sourcePosition: { x: 5, y: 8 } });
  ok('panels: dragging the feed header onto Messages swaps them', await until(A, () => socLay().first === 'msg' && document.querySelector('.soc-msg').getBoundingClientRect().left < document.querySelector('.soc-feed').getBoundingClientRect().left));
  await shot(A, 'swapped-1500');
  ok('panels: swapped, the account button stays at the right end of the tab bar', await A.w.evaluate(() => { const r = document.querySelector('#acctchip').getBoundingClientRect(), h = document.querySelector('#stm-tabs').getBoundingClientRect(); return (r.top + r.bottom) / 2 >= h.top && (r.top + r.bottom) / 2 <= h.bottom; }));
  await A.w.evaluate(() => socLaySet('stack')); await sleep(400);
  ok('panels: stacked, one above the other', await A.w.evaluate(() => { const a = document.querySelector('.soc-msg').getBoundingClientRect(), b = document.querySelector('.soc-feed').getBoundingClientRect(); return document.querySelector('.soc').dataset.mode === 'stack' && Math.abs(a.left - b.left) < 2 && a.bottom <= b.top + 1; }));
  await shot(A, 'stacked-1500');
  await A.w.evaluate(() => { socLaySet('side'); socLaySet('swap'); }); await sleep(300);
  ok('panels: the arrangement is remembered', await A.w.evaluate(() => S.socLay.mode === 'side' && S.socLay.first === 'feed'));

  /* ---------- the floating Message button ---------- */
  ok('message button: hidden while Messages shows on the Social page', await A.w.evaluate(() => document.querySelector('#msgfab').hidden));
  await A.w.evaluate(() => socLaySet('feed')); await sleep(400);
  ok('message button: with unread messages it shows on the Social page when Messages is hidden, with the count in a badge', await A.w.evaluate(() => { const had = UI.socBadge; UI.socBadge = Math.max(1, had || 0); mfSync(); const f = document.querySelector('#msgfab'), b = f.querySelector('.soc-badge'); return !f.hidden && /Message/.test(f.textContent) && !!b && +b.textContent === UI.socBadge; }));
  ok('message button: with no unread messages it is gone (Messages stay in the Social page)', await A.w.evaluate(() => { const had = UI.socBadge; UI.socBadge = 0; mfSync(); const gone = document.querySelector('#msgfab').hidden; UI.socBadge = Math.max(1, had || 1); mfSync(); return gone; }));
  ok('sidebar: the item is called The Stream (it was Social, before that Feed)', await A.w.evaluate(() => { const t = document.querySelector('#side .navbtn[data-view="social"]').textContent; return /The Stream/.test(t) && !/Social|Feed/.test(t); }));
  ok('message button: its box clears the player card, the download stack and the bottom drawer', await A.w.evaluate(() => { mfSync(); const r = s => { const e = document.querySelector(s); if (!e || !e.offsetWidth) return null; const b = e.getBoundingClientRect(); return [b.left, b.top, b.right, b.bottom]; }, hit = (a, b) => !!a && !!b && a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3], f = r('#msgfab'); return !!f && !hit(f, r('#dwisl')) && !hit(f, r('.upw')) && !hit(f, r('#dwhost')); }));
  await A.w.click('#msgfab'); await sleep(400);
  ok('message button: there it brings Messages back into the page', await A.w.evaluate(() => !S.socFull && document.querySelector('#msgfab').hidden && !!document.querySelector('#soc-mslot #soc-mb')));
  await go(A, 'library'); await sleep(600);
  /* since 2.0.134 the button only shows with unread messages (or while its panel is open): fake one unread for the geometry check */
  const fakeUnread = () => A.w.evaluate(() => { UI.socBadge = Math.max(1, UI.socBadge || 0); mfSync(); });
  await fakeUnread();
  ok('message button: on other pages it shows, as a compact pill above the player bar', await A.w.evaluate(() => { const f = document.querySelector('#msgfab'), r = f.getBoundingClientRect(), bar = document.querySelector('#bar').getBoundingClientRect(); return !f.hidden && r.height >= 44 && r.height <= 52 && r.bottom <= bar.top && r.right > innerWidth - 60; }));
  await fakeUnread(); await A.w.click('#msgfab');
  ok('message button: opens Messages as a floating panel (the same element, no doubled ids)', await until(A, () => !document.querySelector('#msgfloat').hidden && !!document.querySelector('#msgfloat #soc-mb #soc-ml') && document.querySelectorAll('#soc-mb').length === 1 && document.querySelectorAll('#soc-mh').length === 1));
  await A.w.click('#msgfloat .sm-row'); ok('message button: chat list, then a conversation', await until(A, () => !!document.querySelector('#msgfloat #soc-mtext') && [...document.querySelectorAll('#msgfloat .mb-t')].length > 0));
  await shot(A, 'float-1500');
  await B.w.evaluate(async () => { const M = msgM(), c = M.chats.find(x => x.kind === 'dm'); msgOpenChat(c.id); await new Promise(r => setTimeout(r, 800)); const t = document.querySelector('#soc-mtext'); t.value = 'Ping from the Feed page'; msgSendNow(c.id); });
  ok('message button: the floating panel polls like the page does', await until(A, () => [...document.querySelectorAll('#msgfloat .mb-t')].some(e => /Ping from the Feed page/.test(e.textContent)), null, 20000));
  await A.w.keyboard.press('Escape'); await sleep(300);
  ok('message button: Esc closes it, and it is remembered closed', await A.w.evaluate(() => document.querySelector('#msgfloat').hidden && S.msgFloat === false));
  await fakeUnread(); await A.w.click('#msgfab'); await sleep(300); ok('message button: remembered open', await A.w.evaluate(() => S.msgFloat === true && !document.querySelector('#msgfloat').hidden));
  await A.w.evaluate(() => openModal('profile')); await sleep(500);
  ok('message button: hidden while a window is open', await A.w.evaluate(() => document.querySelector('#msgfab').hidden && document.querySelector('#msgfloat').hidden));
  await A.w.evaluate(() => closeModal()); await sleep(500);
  await A.w.evaluate(() => { S.cd.home = false; S.view = 'cd'; refresh(); }); await sleep(900);
  ok('message button: hidden in the CD Creator editor', await A.w.evaluate(() => document.querySelector('#msgfab').hidden));
  await A.w.evaluate(() => { S.cd.home = true; act('nav', { dataset: { view: 'social' } }); }); await sleep(800);
  ok('message button: back on the Social page, Messages is in the page again', await A.w.evaluate(() => document.querySelector('#msgfab').hidden && document.querySelector('#msgfloat').hidden && !!document.querySelector('#soc-mslot #soc-mb')));
  await A.w.evaluate(() => { S.msgFloat = false; save(); });
  /* before the database update (022/023) the feed says so, whether the server answers 503 or the older "Server error" */
  for (const err of ["The feed isn't available yet", 'Server error']) {
    const shown = await A.w.evaluate(async err => { const real = UI.tokTest.json; UI.tokTest.json = async (m, p, b) => /^\/v1\/(feed|explore|notifications)/.test(p) ? { ok: false, error: err } : real(m, p, b);
      UI.soc.feed = null; UI.soc.stack = []; socPaintFeed(); await socFeedLoad(); const t = document.querySelector('#soc-fb').textContent; UI.tokTest.json = real; UI.soc.feed = null; await socFeedLoad(); return t; }, err);
    ok(`not ready: "${err}" shows "The feed isn't available yet"`, /The feed isn't available yet/.test(shown) && !/Server error/.test(shown), shown.slice(0, 200)); }
  await socialX({ ...X, B }); /* bh-social-x */
  /* ---------- screenshots: 1500x900 and 1100x700, dark and light ---------- */
  await A.w.evaluate(() => { const M = msgM(), c = M.chats.find(x => x.kind === 'dm'); act('msg-box', { dataset: { k: 'inbox' } }); msgOpenChat(c.id); });
  for (const [ww, hh] of [[1500, 900], [1100, 700]]) for (const tone of ['dark', 'light']) {
    await A.w.setViewportSize({ width: ww, height: hh }); await A.w.evaluate(t => act('pref-theme', { dataset: { k: t } }), tone); await sleep(500);
    const tag = `${ww}-${tone}`;
    await A.w.evaluate(() => { S.socFull = ''; const M = msgM(); M.open = null; save(); renderMain(); msgPaint(); }); await sleep(700); await shot(A, 'split-' + tag);
    await A.w.evaluate(() => { const M = msgM(), c = M.chats.find(x => x.kind === 'dm'); msgOpenChat(c.id); }); await sleep(1200); await shot(A, 'conv-split-' + tag);
    await A.w.evaluate(() => act('soc-full', { dataset: { k: 'feed' } })); await sleep(600); await shot(A, 'feed-full-' + tag);
    await A.w.evaluate(() => { S.socFull = ''; act('soc-full', { dataset: { k: 'msg' } }); }); await sleep(900); await shot(A, 'msg-full-' + tag);
    const lay = await A.w.evaluate(() => { const r = e => e && e.getBoundingClientRect(), main = r(document.querySelector('#main')), soc = r(document.querySelector('.soc')), bar = r(document.querySelector('#bar')); return { mainW: main.width, socBottom: soc.bottom, barTop: bar && bar.top, hScroll: document.querySelector('#main').scrollWidth > document.querySelector('#main').clientWidth + 1 }; });
    ok(`layout ${tag}: no sideways scroll, clear of the player bar`, !lay.hScroll && (!lay.barTop || lay.socBottom <= lay.barTop + 1), lay);
    await A.w.evaluate(() => { S.socFull = ''; save(); renderMain(); });
    await A.w.evaluate(() => { UI.soc.stack = []; renderMain(); socPaintFeed(); const b = document.querySelector('#soc-fb .sbx'); if (b) b.scrollIntoView({ block: 'center' }); }); await sleep(600); await shot(A, 'songs-split-' + tag);
    await A.w.evaluate(() => { document.querySelector('#soc-fs').scrollTop = 0; act('nav', { dataset: { view: 'library' } }); }); await sleep(500); await A.w.evaluate(() => { S.msgFloat = true; save(); mfSync(); }); await sleep(700); await shot(A, 'float-' + tag);
    ok(`message button ${tag}: the floating panel stays clear of the player bar and inside the window`, await A.w.evaluate(() => { const p = document.querySelector('#msgfloat').getBoundingClientRect(), bar = document.querySelector('#bar').getBoundingClientRect(); return p.bottom <= bar.top && p.top >= 0 && p.left >= 0; }));
    await A.w.evaluate(() => { S.msgFloat = false; save(); act('nav', { dataset: { view: 'social' } }); }); await sleep(600);
  }
  await A.w.evaluate(() => act('pref-theme', { dataset: { k: 'dark' } }));
  await finish();
})().catch(e => { console.error(e); process.exit(2); });

/* ---------- bh-social-x: the X side of the feed, in the real app (alice A and bob B) ---------- */
async function socialX({ A, B, wire, go, until, shot, call, db, U, fresh }) {
  const ev = (o, fn, arg) => o.w.evaluate(fn, arg);
  const tone = (o, t) => ev(o, t => act('pref-theme', { dataset: { k: t } }), t);
  /* every feature in dark and light at 1500x900; prep() puts the screen back after the theme changes */
  const snap = async (o, name, prep) => { await o.w.setViewportSize({ width: 1500, height: 900 }); for (const t of ['dark', 'light']) { await tone(o, t); await sleep(450); if (prep) await prep(); await sleep(350); await shot(o, 'x-' + name + '-' + t); } await tone(o, 'dark'); await sleep(300); if (prep) await prep(); };
  const feedTop = o => ev(o, () => { const p = document.querySelector('#soc-fb .po[data-post]'); return p ? p.dataset.post : null; });
  const home = async (o, tab = 'following') => { await ev(o, tab => { closeModal(); closeCtx();  UI.soc.editing = null; act('soc-nav', { dataset: { k: 'home' } }); socTabSet(tab, false); /* Following: Everyone, not the Friends filter an earlier part left on */ UI.soc.feeds = {}; socFeedLoad(); }, tab); await until(o, () => UI.soc.feed && UI.soc.feed.loaded && !UI.soc.feed.busy); await sleep(300); };
  const compose = async (o, text) => { await o.w.click('#soc-text'); await o.w.fill('#soc-text', text); };
  const post = async (as, text, extra = {}) => (await call(as, '/v1/posts', { body: { text, ...extra } })).j.post;
  const dee = 'ud:dee@example.com';
  await call(dee, '/v1/me/handle', { body: { handle: 'dee' } }); await call(dee, '/v1/me/profile', { method: 'PUT', body: { name: 'Dee Park', bio: 'Promoter. Live music every Friday.' } }); await call(dee, '/v1/me/avatar', { body: { data: dataUrl(avatar([120, 70, 150], [250, 225, 205])) } });
  U.dee = dee;
  if (fresh) { await db.prepare("UPDATE profiles SET artist_on = 1, artist = 'Bob Okafor' WHERE uid = 'ub'").run(); await db.prepare("INSERT OR IGNORE INTO follows (follower, followee, at, state) VALUES ('ub', 'ua', ?, 'ok')").bind(Date.now()).run(); }
  const deePost = await post(dee, 'Live session tonight at the Blue Room. Doors at 8, music at 9. Who\'s coming? #LiveMusic');
  await db.prepare('UPDATE posts SET created = created - 600000 WHERE id = ?').bind(deePost.id).run();

  /* ---------- reposts ---------- */
  await ev(B, id => socThread(id), deePost.id); await until(B, id => !!document.querySelector(`#soc-fb .po.big[data-post="${id}"]`), deePost.id);
  ok('x shout: Shout and Callout are two icon buttons', await until(B, () => { const p = document.querySelector('#soc-fb .po.big'); return !!p && /Shout/.test(p.querySelector('.po-act.rp').title) && /Callout/.test(p.querySelector('.po-act.co').title); }));
  await B.w.click('#soc-fb .po.big .po-act.rp');
  ok('x repost: the button turns green and counts it', await until(B, () => { const b = document.querySelector('#soc-fb .po.big .po-act.rp'); return b && b.classList.contains('on') && (b.querySelector('span') || { textContent: '' }).textContent.trim() === '1'; }));
  ok('x repost: saved on the server', !!(await db.prepare("SELECT 1 x FROM reposts WHERE uid = 'ub' AND post = ?").bind(deePost.id).first()));
  await home(A);
  ok('x shout: alice\'s Following feed shows dee\'s post as "Bob Okafor shouted"', await until(A, id => { const p = document.querySelector(`#soc-fb .po[data-post="${id}"]`); return p && /Bob Okafor\s*shouted/.test((p.querySelector('.po-ctx') || {}).textContent || ''); }, deePost.id));
  await snap(A, 'repost', async () => { await ev(A, () => { document.querySelector('#soc-fs').scrollTop = 0; }); });
  await ev(B, id => act('soc-repost', { dataset: { k: id } }), deePost.id);
  ok('x repost: undo', await until(B, () => { const b = document.querySelector('#soc-fb .po.big .po-act.rp'); return b && !b.classList.contains('on') && (b.querySelector('span') || { textContent: '' }).textContent.trim() === ''; }) && !(await db.prepare("SELECT 1 x FROM reposts WHERE uid = 'ub' AND post = ?").bind(deePost.id).first()));
  await home(A); ok('x repost: gone from alice\'s feed after the undo', await A.w.evaluate(id => !document.querySelector(`#soc-fb .po[data-post="${id}"]`), deePost.id));
  await ev(B, id => act('soc-repost', { dataset: { k: id } }), deePost.id); await sleep(600);

  /* ---------- quote posts ---------- */
  await home(A); await until(A, id => !!document.querySelector(`#soc-fb .po[data-post="${id}"]`), deePost.id);
  await A.w.click(`#soc-fb .po[data-post="${deePost.id}"] .po-act.co`);
  ok('x quote: the composer shows the post being quoted', await until(A, id => !!document.querySelector('#soc-fb .sc .po-q') && /Blue Room/.test(document.querySelector('#soc-fb .sc .po-q').textContent) && document.activeElement.id === 'soc-text', deePost.id));
  await compose(A, 'This is the one. See you there!');
  await snap(A, 'composer-quote', async () => { await ev(A, () => { document.querySelector('#soc-fs').scrollTop = 0; }); });
  await A.w.click('[data-act="soc-post"]:not([data-reply="1"])');
  ok('x quote: posted, with the original embedded', await until(A, () => { const p = document.querySelector('#soc-fb .po[data-post]'); return p && /See you there/.test(p.textContent) && /Blue Room/.test((p.querySelector('.po-q') || {}).textContent || ''); }));
  const quoteId = await feedTop(A);
  ok('x quote: on the server, and counted on dee\'s post (the Callout button counts it)', (await db.prepare('SELECT quote_of FROM posts WHERE id = ?').bind(quoteId).first()).quote_of === deePost.id && await until(A, ([id, n]) => { const b = document.querySelector(`#soc-fb .po[data-post="${id}"] .po-act.co`); return !b || (b.querySelector('span') || { textContent: '' }).textContent.trim() === String(n || ''); }, [deePost.id, (await db.prepare('SELECT COUNT(*) n FROM posts WHERE quote_of = ?').bind(deePost.id).first()).n]));
  await A.w.click(`#soc-fb .po[data-post="${quoteId}"] .po-q`);
  ok('x quote: clicking the embedded post opens it', await until(A, id => socScr().k === 'post' && socScr().id === id, deePost.id));
  await home(A); await snap(A, 'quote', async () => { await ev(A, () => { document.querySelector('#soc-fs').scrollTop = 0; }); });

  /* ---------- bookmarks ---------- */
  await A.w.click(`#soc-fb .po[data-post="${deePost.id}"] .po-act.bm`);
  ok('x bookmark: the button fills', await until(A, id => document.querySelector(`#soc-fb .po[data-post="${id}"] .po-act.bm`).classList.contains('on'), deePost.id));
  ok('x bookmark: saved on the server, privately', !!(await db.prepare("SELECT 1 x FROM bookmarks WHERE uid = 'ua' AND post = ?").bind(deePost.id).first()));
  ok('x bookmark: Bookmarks in the Feed panel\'s bar', await A.w.evaluate(() => !!document.querySelector('#soc-fh .sfb-ib[data-k="bookmarks"]')));
  await A.w.click('#soc-fh .sfb-ib[data-k="bookmarks"]');
  ok('x bookmark: its button shows it is the one open', await until(A, () => document.querySelector('#soc-fh .sfb-ib[data-k="bookmarks"]').getAttribute('aria-pressed') === 'true'));
  ok('x bookmark: the Bookmarks screen lists it, says only you see it, and has no Back button (sidebar root)', await until(A, id => socScr().k === 'bookmarks' && !!document.querySelector(`#soc-fb .po[data-post="${id}"]`) && /Only you can see/.test(document.querySelector('#soc-fb').textContent) && !document.querySelector('#soc-fh [data-act="soc-back"]') && /Saved/.test(document.querySelector('#soc-fh h1').textContent), deePost.id));
  await snap(A, 'bookmarks');
  await A.w.click(`#soc-fb .po[data-post="${deePost.id}"] .po-act.bm`);
  ok('x bookmark: removing it takes it off the list', await until(A, () => /Save posts for later/.test(document.querySelector('#soc-fb').textContent)) && !(await db.prepare("SELECT 1 x FROM bookmarks WHERE uid = 'ua'").first()));
  await ev(A, id => act('soc-bm', { dataset: { k: id } }), deePost.id).catch(() => {});


  /* ---------- @mentions (hashtags stay plain text, not linkified) ---------- */
  await home(A); await compose(A, 'Big thanks to @bob for the drums on the #BeatTape. Mixing tonight. #LiveMusic'); await A.w.click('[data-act="soc-post"]:not([data-reply="1"])');
  await until(A, () => /Big thanks to/.test((document.querySelector('#soc-fb .po[data-post]') || {}).textContent || ''));
  const mentionId = await feedTop(A);
  ok('x mention: @bob is a link; hashtags are plain text (no linkified tags)', await A.w.evaluate(id => { const p = document.querySelector(`#soc-fb .po[data-post="${id}"]`); return !!p.querySelector('.po-at[data-k="bob"]') && !p.querySelector('.po-tag') && /#BeatTape/.test(p.textContent); }, mentionId));
  await ev(B, () => socNav('notif'));
  ok('x mention: bob is notified ("mentioned you", with the post)', await until(B, () => [...document.querySelectorAll('#soc-fb .nt')].some(x => /mentioned you/.test(x.textContent) && /Big thanks to/.test(x.textContent)), null, 20000));
  ok('x mention: one notification for one mention', await B.w.evaluate(() => [...document.querySelectorAll('#soc-fb .nt')].filter(x => /Alice Moreno\s*mentioned you/.test(x.textContent) && /Big thanks to/.test(x.textContent)).length === 1), await B.w.evaluate(() => [...document.querySelectorAll('#soc-fb .nt')].map(x => x.textContent.replace(/\s+/g, ' ').slice(0, 90))));
  await snap(B, 'notifications', async () => { await ev(B, () => { socNav('notif'); }); await until(B, () => !!document.querySelector('#soc-fb .nt')); });

  /* ---------- threads ---------- */
  await home(A); await compose(A, 'How I mix a beat tape, a thread (1/3)');
  await A.w.click('#soc-fb [data-act="soc-thradd"]'); ok('x thread: "+" adds the next post', await until(A, () => !!document.querySelector('#soc-tt-0') && document.activeElement.id === 'soc-tt-0'));
  await A.w.keyboard.type('Drums first: kick, snare, then the hats. Everything else sits around them. (2/3)');
  await A.w.click('#soc-fb [data-act="soc-thradd"]'); await A.w.keyboard.type('Vocals last, with a little room. Then I sleep on it. (3/3)');
  ok('x thread: the button says Post all', await A.w.evaluate(() => /Post all/.test(document.querySelector('[data-act="soc-post"]:not([data-reply="1"])').textContent)));
  await snap(A, 'composer-thread', async () => { await ev(A, () => { document.querySelector('#soc-fs').scrollTop = 0; }); });
  await A.w.click('[data-act="soc-post"]:not([data-reply="1"])');
  ok('x thread: the feed shows its first post with "Show this thread"', await until(A, () => { const p = document.querySelector('#soc-fb .po[data-post]'); return p && /a thread \(1\/3\)/.test(p.textContent) && !!p.querySelector('.po-thrb'); }, null, 20000));
  const rootId = await feedTop(A), thr = (await db.prepare('SELECT id, thread_n, reply_to FROM posts WHERE thread_of = ? ORDER BY thread_n').bind(rootId).all()).results;
  ok('x thread: three posts on the server, joined in order', thr.length === 3 && thr[0].id === rootId && thr[1].reply_to === rootId && thr[2].reply_to === thr[1].id, thr);
  ok('x thread: the composer is empty again', await A.w.evaluate(() => !document.querySelector('#soc-tt-0') && document.querySelector('#soc-text').value === ''));
  await A.w.click(`#soc-fb .po[data-post="${rootId}"] .po-thrb`);
  ok('x thread: opening it shows the three posts joined by a line, the first one big', await until(A, () => document.querySelectorAll('#soc-fb .po.thr').length === 3 && document.querySelector('#soc-fb .po.thr.big') === document.querySelector('#soc-fb .po.thr') && !!document.querySelector('#soc-fb .po.thr.last')));
  await snap(A, 'thread', async () => { await ev(A, () => { document.querySelector('#soc-fs').scrollTop = 0; }); });

  /* ---------- pinned post ---------- */
  await A.w.click(`#soc-fb .po[data-post="${rootId}"] .po-menu`);
  ok('x pin: the post menu has Pin to your profile and Edit post', await until(A, () => !!document.querySelector('#ctx [data-act="soc-pin"]') && /Pin to your profile/.test(document.querySelector('#ctx').textContent) && !!document.querySelector('#ctx [data-act="soc-edit"]')));
  await A.w.click('#ctx [data-act="soc-pin"]');
  ok('x pin: saved on the server', await (async () => { for (let i = 0; i < 20; i++) { if ((await db.prepare("SELECT pinned FROM profiles WHERE uid = 'ua'").first()).pinned === rootId) return true; await sleep(250); } return false; })());
  await ev(A, () => openProfile(null));
  ok('x pin: on top of alice\'s profile, marked Pinned', await until(A, id => { const f = document.querySelector('#modal .pfx-tab .po'); return f && f.dataset.post === id && /Pinned/.test((f.querySelector('.po-ctx') || {}).textContent || ''); }, rootId));
  await snap(A, 'pinned-profile', async () => { await ev(A, () => { if (!(UI.modal && UI.modal.kind === 'profile')) openProfile(null); }); await until(A, () => !!document.querySelector('#modal .pfx-tab .po-ctx.pin')); });

  /* ---------- profile tabs ---------- */
  ok('x tabs: your profile has Posts, Replies, Media, Likes', await A.w.evaluate(() => { const t = [...document.querySelectorAll('#modal .pfx-tabs button')].map(b => b.dataset.k); return ['posts', 'replies', 'media', 'likes'].every(k => t.includes(k)); }));
  await call(U.alice, '/v1/posts/' + deePost.id + '/like', { body: {} }); await call(U.alice, '/v1/posts', { body: { text: 'Studio light today.', media: [{ data: dataUrl(scene([60, 90, 140], [255, 220, 150], [30, 40, 50])) }] } });
  await A.w.click('#modal .pfx-tabs [data-k="likes"]');
  ok('x tabs: Likes lists what you liked, and says only you see it', await until(A, id => !!document.querySelector(`#modal .pfx-tab .po[data-post="${id}"]`) && /Only you can see your likes/.test(document.querySelector('#modal .pfx-tab').textContent), deePost.id));
  await snap(A, 'profile-likes', async () => { await ev(A, () => { if (!(UI.modal && UI.modal.kind === 'profile')) openProfile(null, 'likes'); }); await until(A, () => !!document.querySelector('#modal .pfx-tab .po')); });
  await A.w.click('#modal .pfx-tabs [data-k="media"]'); ok('x tabs: Media lists posts with pictures', await until(A, () => document.querySelectorAll('#modal .pfx-tab .po').length >= 1 && [...document.querySelectorAll('#modal .pfx-tab .po')].every(p => p.querySelector('.po-media'))));
  await snap(A, 'profile-media', async () => { await ev(A, () => { if (!(UI.modal && UI.modal.kind === 'profile')) openProfile(null, 'media'); }); await until(A, () => !!document.querySelector('#modal .pfx-tab .po-media')); });
  await call(U.alice, '/v1/posts', { body: { text: 'Agreed, the second cover.', reply_to: deePost.id } });
  await A.w.click('#modal .pfx-tabs [data-k="replies"]'); ok('x tabs: Replies lists your replies', await until(A, () => [...document.querySelectorAll('#modal .pfx-tab .po-text')].some(e => /second cover/.test(e.textContent))));
  await ev(A, () => openProfile('bob'));
  ok('x tabs: someone else\'s profile: Music, Posts, Replies, Media; no Likes (they are private)', await until(A, () => { const t = [...document.querySelectorAll('#modal .pfx-tabs button')].map(b => b.dataset.k); return t.join() === 'music,posts,replies,media'; }));
  await A.w.click('#modal .pfx-tabs [data-k="music"]');
  ok('x tabs: Music shows bob\'s songs (or says there is no music yet)', await until(A, () => !!document.querySelector('#modal .pfx-tab .sbx') || /No music yet|Songs|Albums|Releases/.test(document.querySelector('#modal .pfx-tab').textContent)));
  await snap(A, 'profile-songs', async () => { await ev(A, () => { if (!(UI.modal && UI.modal.kind === 'profile')) openProfile('bob', 'songs'); }); await sleep(700); });
  ok('x tabs: the server refuses someone else\'s likes', (await call(U.alice, '/v1/u/bob/posts?tab=likes')).s === 403);
  await ev(A, () => closeModal());

  /* ---------- edit ---------- */
  await home(A); await compose(A, 'Tonite at 9: the listening party. Bring a friend.'); await A.w.click('[data-act="soc-post"]:not([data-reply="1"])');
  await until(A, () => /Tonite at 9/.test((document.querySelector('#soc-fb .po[data-post]') || {}).textContent || '')); const editId = await feedTop(A);
  await A.w.click(`#soc-fb .po[data-post="${editId}"] .po-menu`); await A.w.click('#ctx [data-act="soc-edit"]');
  ok('x edit: the text becomes a box with Save, Cancel and the minutes left', await until(A, () => !!document.querySelector('#soc-edit') && /minutes left to edit/.test(document.querySelector('.po-edit').textContent)));
  await A.w.fill('#soc-edit', 'Tonight at 9: the listening party. Bring a friend.'); await A.w.click('[data-act="soc-editsave"]');
  ok('x edit: the new text, marked Edited', await until(A, id => { const p = document.querySelector(`#soc-fb .po[data-post="${id}"]`); return p && /Tonight at 9/.test((p.querySelector('.po-text') || {}).textContent || '') && /Edited/.test((p.querySelector('.po-ed') || {}).textContent || '') && !document.querySelector('#soc-edit'); }, editId));
  ok('x edit: the server keeps the original, apps never get it', (await db.prepare('SELECT text FROM post_edits WHERE post = ?').bind(editId).first()).text === 'Tonite at 9: the listening party. Bring a friend.' && !JSON.stringify((await call(U.bob, '/v1/posts/' + editId)).j).includes('Tonite'));
  await snap(A, 'edited', async () => { await ev(A, () => { document.querySelector('#soc-fs').scrollTop = 0; }); });
  await db.prepare('UPDATE posts SET created = created - ? WHERE id = ?').bind(31 * 60e3, editId).run(); await home(A);
  await ev(A, id => socThread(id), editId); await until(A, id => !!document.querySelector(`#soc-fb .po.big[data-post="${id}"] .po-menu`), editId);
  await A.w.click(`#soc-fb .po.big[data-post="${editId}"] .po-menu`); ok('x edit: after 30 minutes the menu has no Edit', await until(A, () => !!document.querySelector('#ctx') && !document.querySelector('#ctx [data-act="soc-edit"]')), await A.w.evaluate(id => [(document.querySelector('#ctx') || {}).textContent, (socCopies(id)[0] || {}).created, Date.now()], editId)); await ev(A, () => closeCtx());

  /* ---------- link cards ---------- */
  await home(A);
  await compose(A, 'Our interview is up: https://news.example.org/beat-tape-interview'); await A.w.click('[data-act="soc-post"]:not([data-reply="1"])');
  await until(A, () => /interview is up/.test((document.querySelector('#soc-fb .po[data-post]') || {}).textContent || '')); const linkId = await feedTop(A);
  ok('x link card: the server fetched it (title, picture copied to our server)', await (async () => { for (let i = 0; i < 40; i++) { const r = await db.prepare("SELECT ok, image FROM link_previews WHERE url = 'https://news.example.org/beat-tape-interview'").first(); if (r && r.ok && r.image) return true; await sleep(250); } return false; })());
  await home(A);
  ok('x link card: the post shows the card with its picture, title, site and description', await until(A, id => { const c = document.querySelector(`#soc-fb .po[data-post="${id}"] .po-lk`); return c && /Inside the beat tape/.test(c.textContent) && /Example Music News/.test(c.textContent) && /Drums first/.test(c.textContent) && /\/v1\/pub\/links\//.test(c.querySelector('.po-lki').getAttribute('style')); }, linkId), await A.w.evaluate(id => { const p = socCopies(id)[0]; return { p: p && { text: p.text, media: (p.media || []).length, quote: p.quote, preview: p.preview }, dom: ((document.querySelector(`#soc-fb .po[data-post="${id}"]`) || {}).textContent || 'NOT ON SCREEN').slice(0, 200), top: [...document.querySelectorAll('#soc-fb .po[data-post]')].slice(0, 3).map(e => e.textContent.slice(0, 60)) }; }, linkId));
  ok('x link card: its picture loads from our server', await A.w.evaluate(async id => { const s = document.querySelector(`#soc-fb .po[data-post="${id}"] .po-lki`).style.backgroundImage.match(/url\("?([^")]+)/)[1]; const r = await fetch(s); return r.ok && /image\/png/.test(r.headers.get('content-type')); }, linkId));
  await snap(A, 'link-card', async () => { await ev(A, () => { document.querySelector('#soc-fs').scrollTop = 0; }); });

  /* ---------- views ---------- */
  await home(B); await sleep(4500);
  ok('x views: bob\'s feed counted the posts he saw (half on screen for a second)', !!(await db.prepare("SELECT 1 x FROM post_views WHERE uid = 'ub' AND post = ?").bind(linkId).first()));
  ok('x views: his own posts aren\'t counted', !(await db.prepare("SELECT 1 x FROM post_views v JOIN posts x ON x.id = v.post WHERE v.uid = 'ub' AND x.uid = 'ub'").first()));

  /* ---------- drafts ---------- */
  await home(A); await compose(A, 'Half-finished thought about analog synths'); await A.w.click('#soc-fb [data-act="soc-thradd"]'); await A.w.keyboard.type('and the second half');
  await sleep(1500); await A.w.reload(); await sleep(6000); await wire(A.w, 'alice'); await go(A, 'social'); await home(A);
  ok('x drafts: after a restart the composer is as you left it (both posts)', await until(A, () => document.querySelector('#soc-text').value === 'Half-finished thought about analog synths' && (document.querySelector('#soc-tt-0') || {}).value === 'and the second half', null, 20000));
  await A.w.click('#soc-fb [data-act="soc-drafts"]'); await A.w.click('#ctx [data-act="soc-draftsave"]');
  ok('x drafts: Save as a draft empties the composer and counts it', await until(A, () => document.querySelector('#soc-text').value === '' && /Drafts \(1\)/.test(document.querySelector('#soc-fb [data-act="soc-drafts"]').textContent)));
  await snap(A, 'drafts-menu', async () => { await ev(A, () => { closeCtx(); document.querySelector('#soc-fs').scrollTop = 0; }); await A.w.click('#soc-fb [data-act="soc-drafts"]'); await sleep(250); await A.w.hover('#ctx .ctx-i.has-sub'); await sleep(350); });
  ok('x drafts: the menu lists it', await A.w.evaluate(() => /Half-finished thought/.test(document.querySelector('#ctx').textContent)));
  await ev(A, () => { closeCtx(); act('soc-draftopen', { dataset: { k: '0' } }); });
  ok('x drafts: opening it puts it back in the composer, and it leaves the list', await until(A, () => document.querySelector('#soc-text').value === 'Half-finished thought about analog synths' && !!document.querySelector('#soc-tt-0') && !/Drafts \(/.test(document.querySelector('#soc-fb [data-act="soc-drafts"]').textContent)));
  await ev(A, () => { UI.soc.draft = { text: '', pics: [], rel: null }; socPaintFeed(); }); await sleep(900);
  ok('x drafts: an emptied composer leaves nothing behind', await A.w.evaluate(async () => !(await DRDB.get('cur:' + UI.acct.uid))));
  /* ---------- Home again reloads; names update at once; the online dot is on the avatar ---------- */
  await home(A); await until(A, () => !!document.querySelector('#soc-fb .po')); await A.w.evaluate(() => { document.querySelector('#soc-fs').scrollTop = 300; window.__t0 = Date.now(); });
  await A.w.click('#soc-fh .sfb-seg [data-k="home"]');
  ok('home again: pressing Home while on Home shows a brief loading state, reloads and scrolls to the top', await until(A, () => UI.soc.feed.loaded && UI.soc.feed.at >= window.__t0 && document.querySelector('#soc-fs').scrollTop === 0 && !!document.querySelector('#soc-fb .po')));
  const oldName = await A.w.evaluate(() => UI.acctSrv.name || UI.acctSrv.handle), oldHandle = await A.w.evaluate(() => UI.acctSrv.handle);
  await A.w.evaluate(() => profSet({ ...UI.acctSrv, name: 'Alice Renamed' })); /* what the app does with the server's answer after Edit profile */
  ok('name change: her posts in the Feed show the new name at once (no reload), and the cached authors changed', await until(A, old => { const n = [...document.querySelectorAll('#soc-fb .po-name')].map(b => b.textContent); return n.includes('Alice Renamed') && !n.includes(old) && UI.acctProfile.name === 'Alice Renamed' && (UI.soc.feed.posts.find(p => p.author.handle === UI.acctSrv.handle) || { author: { name: 'Alice Renamed' } }).author.name === 'Alice Renamed'; }, oldName));
  await A.w.evaluate(() => profSet({ ...UI.acctSrv, handle: 'alice2' }));
  ok('handle change: the @handle on her posts changes at once', await until(A, () => [...document.querySelectorAll('#soc-fb .po-h')].some(h => h.textContent === '@alice2')));
  await A.w.evaluate(([h, n]) => profSet({ ...UI.acctSrv, handle: h, name: n }), [oldHandle, oldName]);
  ok('name change: and back', await until(A, o => ![...document.querySelectorAll('#soc-fb .po-name')].some(b => b.textContent === 'Alice Renamed'), oldName));
  ok('online dot: on the avatar edge (about 22%), not beside the name; title and label "Online"; the activity replaces the @handle (handle as its title)', await A.w.evaluate(() => { const d = document.createElement('div'); d.style.cssText = 'position:fixed;left:0;top:0;width:700px;z-index:99'; d.className = 'soc'; d.innerHTML = '<div id="soc-fb">' + socPostHTML({ id: 'zz1', author: { handle: 'zed', name: 'Zed', online: true, activity: { kind: 'creator', project: 'The Master Plan' } }, created: Date.now(), text: 'hi', replies: 0, likes: 0, media: [] }) + socPostHTML({ id: 'zz2', author: { handle: 'yan', name: 'Yan' }, created: Date.now(), text: 'yo', replies: 0, likes: 0, media: [] }) + '</div>'; document.body.appendChild(d);
    const a = d.querySelector('[data-post="zz1"]'), dot = a.querySelector('.po-avb .po-av .pres-dot'), av = a.querySelector('.po-av').getBoundingClientRect(), r = dot && dot.getBoundingClientRect(); const ok = !!dot && !a.querySelector('.po-l1 .pres-dot') && dot.title === 'Online' && dot.getAttribute('aria-label') === 'Online' && r.width / av.width > .18 && r.width / av.width < .3 && r.right > av.right - 8 && r.bottom > av.bottom - 8 && /In the Creator|Working on The Master Plan/.test(a.querySelector('.po-l2').textContent) && !/@zed/.test(a.querySelector('.po-l2').textContent) && a.querySelector('.po-ac').title === '@zed' && /@yan/.test(d.querySelector('[data-post="zz2"] .po-l2').textContent); d.remove(); return ok; }));

  /* ---------- notifications for reposts and quotes ---------- */
  await call(U.bob, '/v1/posts/' + rootId + '/repost', { body: {} }); await call(U.bob, '/v1/posts', { body: { text: 'Saving this thread.', quote: rootId } });
  await ev(A, () => socNav('notif'));
  ok('x notifications: alice sees "shouted your post" and "called out your post"', await until(A, () => { const t = [...document.querySelectorAll('#soc-fb .nt')].map(x => x.textContent).join(' | '); return /shouted your post/.test(t) && /called out your post/.test(t) && /Saving this thread/.test(t); }, null, 20000));
  await snap(A, 'notifications', async () => { await ev(A, () => socNav('notif')); await until(A, () => !!document.querySelector('#soc-fb .nt')); });
  await home(A, 'foryou');
}

/* ---------- bh-feed-earth: a song over 20 MB. Bob posts a 22 MB WAV: the app makes a 320 kbps MP3 for the post (with progress) and uploads
   the WAV as the post's private original. Alice downloads: a menu asks Original (lossless) or Compressed (MP3), each with its size. ---------- */
async function bigSong({ A, B, TMP, db, mf, until, shot, pickFile }) {
  const n = 44100 * 125, wavB = Buffer.alloc(44 + n * 4); wavB.write('RIFF', 0); wavB.writeUInt32LE(36 + n * 4, 4); wavB.write('WAVE', 8); wavB.write('fmt ', 12); wavB.writeUInt32LE(16, 16); wavB.writeUInt16LE(1, 20); wavB.writeUInt16LE(2, 22);
  wavB.writeUInt32LE(44100, 24); wavB.writeUInt32LE(44100 * 4, 28); wavB.writeUInt16LE(4, 32); wavB.writeUInt16LE(16, 34); wavB.write('data', 36); wavB.writeUInt32LE(n * 4, 40);
  for (let i = 0; i < n; i++) { const t = i / 44100, v = Math.round(Math.sin(t * 2 * Math.PI * (220 + 110 * Math.sin(t / 3))) * 7000 + Math.sin(t * 2 * Math.PI * 660) * 1500); wavB.writeInt16LE(v, 44 + i * 4); wavB.writeInt16LE(Math.round(v * .8), 46 + i * 4); }
  const big = path.join(TMP, 'Long Mix.wav'); fs.writeFileSync(big, wavB);
  ok('big song: the test WAV is over 20 MB', wavB.length > 20 * 1024 * 1024, wavB.length);
  await B.w.evaluate(() => { UI.soc.stack = []; S.socFull = ''; save(); renderMain(); socPaintFeed(); document.querySelector('#soc-fs').scrollTop = 0; }); await sleep(400);
  ok('big song: picked', await pickFile(B, big) && await until(B, () => (document.querySelector('#soc-stitle') || {}).value === 'Long Mix'));
  ok('big song: it says it is being made into an MP3, with progress', await until(B, () => /Compressing to MP3 \(320 kbps\)/.test((document.querySelector('.scs-up') || {}).textContent || '') && /being made into an MP3/.test((document.querySelector('.scs-big') || {}).textContent || ''), null, 15000));
  await shot(B, 'big-compressing-1500');
  ok('big song: done: the post plays a 320 kbps MP3 under 20 MB, the original is kept', await until(B, () => { const g = UI.soc.draft.song; return g && g.small && g.small.size < 20 * 1024 * 1024 && g.kbps === 320 && /The post plays an MP3 \(320 kbps/.test((document.querySelector('.scs-big') || {}).textContent || '') && !document.querySelector('.scs-up'); }, null, 180000),
    await B.w.evaluate(() => { const g = UI.soc.draft.song || {}; return { small: g.small && g.small.size, kbps: g.kbps, err: g.shrinkErr }; }));
  ok('big song: the MP3 is a real MP3 the app can play', await B.w.evaluate(async () => { const g = UI.soc.draft.song, u = new Uint8Array(await g.small.slice(0, 4).arrayBuffer()); const ok1 = (u[0] === 0x49 && u[1] === 0x44 && u[2] === 0x33) || (u[0] === 0xff && (u[1] & 0xe0) === 0xe0);
    const b = await new OfflineAudioContext(2, 1, 44100).decodeAudioData(await g.small.arrayBuffer()); return ok1 && Math.abs(b.duration - 125) < 1.5; }));
  await B.w.click('#soc-sdl'); ok('big song: downloads switched on (they choose the original or the MP3)', await B.w.evaluate(() => UI.soc.draft.song.dl === true && /choose the original or the MP3/.test(document.querySelector('.scs-dl').textContent)));
  await shot(B, 'big-ready-1500');
  await B.w.click('#soc-text'); await B.w.fill('#soc-text', 'The long mix, lossless if you want it.'); await B.w.click('[data-act="soc-post"]:not([data-reply="1"])');
  ok('big song: uploading the original shows progress too', await until(B, () => /Uploading the (song|original)/.test((document.querySelector('.scs-up') || {}).textContent || ''), null, 20000));
  ok('big song: posted', await until(B, () => { const b = document.querySelector('#soc-fb .po .sbx'); return b && /Long Mix/.test(b.textContent) && !document.querySelector('.scs'); }, null, 120000));
  const row = await db.prepare("SELECT id, song FROM posts WHERE uid = 'ub' AND song IS NOT NULL ORDER BY created DESC").first(), sg = JSON.parse(row.song);
  ok('big song: on the server, the MP3 plays and the WAV is the private original', sg.type === 'audio/mpeg' && sg.size < 20 * 1024 * 1024 && sg.dl === true && sg.orig && sg.orig.size === wavB.length && sg.orig.type === 'audio/wav' && /^orig\/songs\/ub\//.test(sg.orig.key) && /^pub\/songs\/ub\/.+\.mp3$/.test(sg.key), sg);
  const R2 = await mf.getR2Bucket('FILES'), o = await R2.get(sg.orig.key), ob = Buffer.from(await o.arrayBuffer());
  ok('big song: the original in R2 is the untouched file', ob.length === wavB.length && ob.equals(wavB));
  /* alice downloads */
  await A.w.evaluate(() => { window.__saved = []; window.claude = { use: async name => name === 'downloads' ? { save: async ({ filename, data }) => { window.__saved.push({ filename, size: data.size, head: Array.from(new Uint8Array(await data.slice(0, 4).arrayBuffer())) }); return { status: 'saved' }; } } : null };
    UI.soc.stack = []; S.socFull = ''; S.socTab = 'foryou'; save(); renderMain(); UI.soc.feed.at = 0; socFeedLoad(); });
  ok('big song: alice sees it with a Download button', await until(A, id => !!document.querySelector(`#soc-fb .sbx[data-song="${id}"] [data-act="sb-dl"]`), row.id, 20000));
  ok('big song: a song that doesn\'t allow downloads has none', await A.w.evaluate(id => [...document.querySelectorAll('#soc-fb .sbx')].filter(b => b.dataset.song !== id).every(b => !b.querySelector('[data-act="sb-dl"]')), row.id));
  await A.w.evaluate(id => document.querySelector(`#soc-fb .sbx[data-song="${id}"]`).scrollIntoView({ block: 'center' }), row.id); await sleep(300);
  await A.w.click(`#soc-fb .sbx[data-song="${row.id}"] [data-act="sb-dl"]`);
  const mb = x => (x / 1048576).toFixed(1) + ' MB';
  ok('big song: Download asks: Original (lossless) or Compressed (MP3), with their sizes', await until(A, ([a, b]) => { const t = [...document.querySelectorAll('#ctx .ctx-i')].map(x => x.textContent.trim()); return t.length === 2 && t[0] === `Original (lossless, ${a})` && t[1] === `Compressed (MP3, ${b})`; }, [mb(wavB.length), mb(sg.size)]),
    await A.w.evaluate(() => [...document.querySelectorAll('#ctx .ctx-i')].map(x => x.textContent.trim())));
  await shot(A, 'big-download-choice-1500');
  await A.w.click('#ctx .ctx-i[data-k$="|song"]');
  ok('big song: Compressed saves the MP3', await until(A, n => window.__saved.length === 1 && window.__saved[0].filename === 'Long Mix.mp3' && window.__saved[0].size === n, sg.size, 30000), await A.w.evaluate(() => window.__saved));
  await A.w.click(`#soc-fb .sbx[data-song="${row.id}"] [data-act="sb-dl"]`); await until(A, () => !!document.querySelector('#ctx .ctx-i[data-k$="|original"]'));
  await A.w.click('#ctx .ctx-i[data-k$="|original"]');
  ok('big song: Original saves the untouched WAV', await until(A, n => window.__saved.length === 2 && window.__saved[1].filename === 'Long Mix.wav' && window.__saved[1].size === n && String.fromCharCode(...window.__saved[1].head) === 'RIFF', wavB.length, 180000), await A.w.evaluate(() => ({ saved: window.__saved, toast: (document.querySelector('#toast') || {}).textContent, ctx: !!document.querySelector('#ctx') })));
  /* a small song with downloads off: the artist's own box still offers it to the artist (one file, no menu) */
  ok('big song: the artist can download his own songs even with downloads off', await B.w.evaluate(() => [...document.querySelectorAll('#soc-fb .sbx')].every(b => !!b.querySelector('[data-act="sb-dl"]'))));
  ok('big song: someone blocked gets no file: the server refuses the link', await (async () => { await db.prepare("INSERT INTO blocks (uid, blocked, at) VALUES ('ub', 'ua', ?)").bind(Date.now()).run(); const r = await A.w.evaluate(id => srvJson('POST', '/v1/posts/' + id + '/download', { file: 'original' }), row.id);
    await db.prepare("DELETE FROM blocks WHERE uid = 'ub' AND blocked = 'ua'").run(); return r && !r.ok; })());
}

/* ---------- bh-feed-earth: badges. @tamed is a founder (and verified): only the red "Founder of Compass" badge; bob is verified: the green one ---------- */
async function badges({ A, B, call, db, until, shot }) {
  const T = 'ut:tamed@example.com';
  await call(T, '/v1/me/handle', { body: { handle: 'tamed' } }); await call(T, '/v1/me/profile', { method: 'PUT', body: { name: 'Tamed' } });
  await db.prepare("UPDATE profiles SET verified = 1 WHERE handle = 'tamed'").run();
  const tp = (await call(T, '/v1/posts', { body: { text: 'Welcome to Compass Music Player. Post your songs here.' } })).j.post;
  await db.prepare("INSERT OR IGNORE INTO follows (follower, followee, at, state) VALUES ('ua', 'ut', ?, 'ok')").bind(Date.now()).run();
  await A.w.evaluate(() => { UI.soc.stack = []; S.socFull = ''; S.socTab = 'following'; S.socFriends = false; save(); renderMain(); UI.soc.feed = null; socFeedLoad(); });
  ok('badges: the founder\'s post shows', await until(A, id => !!document.querySelector(`#soc-fb .po[data-post="${id}"]`), tp.id, 20000));
  const got = await A.w.evaluate(id => { const p = document.querySelector(`#soc-fb .po[data-post="${id}"] .po-top`), b = [...document.querySelectorAll('#soc-fb .po')].find(x => /@bob/.test(((x.querySelector('.po-h') || {}).textContent || '') + ((x.querySelector('.po-h') || {}).title || '')));
    const f = p.querySelector('.pb-founder'), v = b && b.querySelector('.po-top .pb-verified'), fill = e => e && getComputedStyle(e.querySelector('.seal-f')).fill;
    return { founder: !!f, title: f && f.getAttribute('title'), aria: f && f.getAttribute('aria-label'), alsoGreen: !!p.querySelector('.pb-verified'), fFill: fill(f), bob: !!v, bobTitle: v && v.getAttribute('title'), vFill: fill(v) }; }, tp.id);
  ok('badges: a founder gets the red badge, "Founder of Compass" on hover, and not the green one', got.founder && got.title === 'Founder of Compass' && got.aria === 'Founder of Compass' && !got.alsoGreen && got.fFill === 'rgb(224, 35, 46)', got);
  ok('badges: a verified person gets the green one, "Verified" on hover', got.bob && got.bobTitle === 'Verified' && got.vFill === 'rgb(47, 207, 79)', got);
  await A.w.evaluate(id => document.querySelector(`#soc-fb .po[data-post="${id}"]`).scrollIntoView({ block: 'center' }), tp.id); await sleep(300);
  await A.w.click(`#soc-fb .po[data-post="${tp.id}"] .pb-founder`);
  ok('badges: clicking it says what it means, by the badge (and doesn\'t open the post)', await until(A, () => { const t = document.querySelector('#toast'); return t && t.classList.contains('show') && t.textContent === 'Founder of Compass'; }) && await A.w.evaluate(() => socScr().k === 'feed'));
  await shot(A, 'badges-dark-1500');
  await A.w.evaluate(() => act('pref-theme', { dataset: { k: 'light' } })); await sleep(500);
  const lt = await A.w.evaluate(id => { const f = document.querySelector(`#soc-fb .po[data-post="${id}"] .pb-founder .seal-f`), v = document.querySelector('#soc-fb .pb-verified .seal-f'); return [getComputedStyle(f).fill, v && getComputedStyle(v).fill]; }, tp.id);
  ok('badges: in light themes both are darker, so they read on white', lt[0] === 'rgb(200, 20, 36)' && lt[1] === 'rgb(22, 148, 58)', lt);
  await shot(A, 'badges-light-1500');
  await A.w.evaluate(() => act('pref-theme', { dataset: { k: 'dark' } })); await sleep(300);
  /* everywhere a person is named: search, the profile window, notifications, chats */
  await A.w.evaluate(() => { const q = document.querySelector('#soc-q'); q.focus(); q.value = 'tam'; q.dispatchEvent(new Event('input', { bubbles: true })); });
  ok('badges: in live search results', await until(A, () => !!document.querySelector('#soc-qres .ss-ri .pb-founder'), null, 10000));
  await A.w.evaluate(() => { const q = document.querySelector('#soc-q'); q.value = ''; UI.soc.qr = null; socQPaint(); q.blur(); });
  await A.w.evaluate(() => socProfile('tamed'));
  ok('badges: in the profile window', await until(A, () => !!document.querySelector('#modal .pf .pb-founder'), null, 15000));
  await shot(A, 'badges-profile-1500'); await A.w.evaluate(() => closeModal());
  await call(T, '/v1/posts/' + (await db.prepare("SELECT id FROM posts WHERE uid = 'ub' AND reply_to IS NULL ORDER BY created DESC").first()).id + '/like', { body: {} });
  await B.w.evaluate(() => { UI.socNotifAt = 0; act('soc-nav', { dataset: { k: 'notif' } }); });
  ok('badges: in notifications', await until(B, () => [...document.querySelectorAll('.nt')].some(x => /Tamed/.test(x.textContent) && !!x.querySelector('.pb-founder')), null, 15000));
  ok('badges: in a chat with a verified person (alice\'s chat with bob)', await A.w.evaluate(async () => { const M = msgM(), c = M.chats.find(x => x.kind === 'dm'); if (!c) return false; await srvJson('GET', '/v1/u/bob').then(r => { if (r.ok) UI.soc.people.bob = r.data.profile || r.data; }); msgPaint(); msgOpenChat(c.id); await new Promise(r => setTimeout(r, 600)); return !!document.querySelector('#soc-ml .sm-row .pb-verified') && !!document.querySelector('#soc-mch .pb-verified'); }));
  await A.w.evaluate(() => act('msg-close', { dataset: {} })); await until(A, () => !!document.querySelector('#soc-mslot .sm-search'));
  await B.w.evaluate(() => act('soc-nav', { dataset: { k: 'home' } }));
}
