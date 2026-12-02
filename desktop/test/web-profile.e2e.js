/* Phone web app profile: one "Portfolio" section (no Likes/Followers/Following/Friends tabs; the count chips stay), compact posts, up to 3 pinned posts (post menu: Pin to Portfolio / Unpin, synced
   through the worker), and the green-square avatar and green-circle post glitches stay fixed (the online dot is small, on the avatar edge only).
   Run: PLAYWRIGHT=/opt/node22/lib/node_modules/playwright xvfb-run -a node desktop/test/web-profile.e2e.js   (needs backend/token-server/node_modules; SHOTS=<folder>) */
const { chromium, devices } = require(process.env.PLAYWRIGHT || 'playwright'); const fs = require('fs'), path = require('path'), crypto = require('crypto');
const WT = path.join(__dirname, '../..'), SHOTS = process.env.SHOTS || '';
const { Miniflare } = require(path.join(WT, 'backend/token-server/node_modules/miniflare'));
const sleep = ms => new Promise(r => setTimeout(r, ms));
let fails = 0; const ok = (name, v, info) => { console.log((v ? 'PASS ' : 'FAIL ') + name + (!v && info !== undefined ? '  ' + JSON.stringify(info).slice(0, 400) : '')); if (!v) fails++; };
const wav = () => { const n = 8000 * 2 * 8, b = Buffer.alloc(44 + n); b.write('RIFF', 0); b.writeUInt32LE(36 + n, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(8000, 24); b.writeUInt32LE(16000, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n, 40); for (let i = 0; i < n / 2; i++) b.writeInt16LE(Math.round(Math.sin(i / 8) * 8000), 44 + i * 2); return b; };
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');


(async () => {
  const { privateKey } = await crypto.webcrypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
  const TOKEN_KEY = JSON.stringify(await crypto.webcrypto.subtle.exportKey('jwk', privateKey));
  const mf = new Miniflare({ modules: true, modulesRoot: path.resolve(WT), modulesRules: [{ type: 'ESModule', include: ['**/*.js'] }], scriptPath: WT + '/backend/token-server/src/index.js', compatibilityDate: '2024-11-01', host: '127.0.0.1', port: 0,
    d1Databases: ['DB'], r2Buckets: ['FILES'], durableObjects: { CHATS: 'ChatRoom', CALLBOX: 'CallBox', HUBS: 'DeviceHub' }, bindings: { TOKEN_KEY, DEV_AUTH: '1', FIREBASE_PROJECT: 'compass-b7b11', ADMIN_EMAILS: 'admin@example.com' } });
  const base = String(await mf.ready).replace(/\/$/, ''), db = await mf.getD1Database('DB');
  for (const s of fs.readFileSync(WT + '/backend/token-server/schema.sql', 'utf8').replace(/--.*$/gm, '').split(';').map(s => s.trim()).filter(Boolean)) await db.prepare(s).run();
  const A = 'ua:alice@example.com';
  const call = async (p, { method, body } = {}) => { const r = await fetch(base + p, { method: method || (body ? 'POST' : 'GET'), headers: { authorization: 'Bearer dev:' + A, 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }); return { s: r.status, j: await r.json().catch(() => ({})) }; };
  await call('/v1/me/handle', { body: { handle: 'alice' } }); await call('/v1/me/profile', { method: 'PUT', body: { name: 'Alice' } });
  const ids = []; for (const t of ['First post', 'Second post', 'Third post', 'Fourth post']) { await db.prepare("DELETE FROM msg_rate WHERE k LIKE '%:post' OR k LIKE '%:postDay'").run(); const r = await call('/v1/posts', { body: { text: t } }); ids.push(r.j.id || (r.j.post && r.j.post.id)); }
  ok('four posts exist', ids.every(Boolean), ids);
  const browser = await chromium.launch();
  const fb = 'window.firebase = { initializeApp(){}, auth: Object.assign(() => window.__auth, { GoogleAuthProvider: function(){ this.setCustomParameters = () => {}; } }) };\n'
    + 'window.__auth = { currentUser: { uid: "ua", displayName: "alice", email: "alice@example.com", photoURL: "", getIdToken: async () => "dev:ua:alice@example.com" }, getRedirectResult: () => Promise.resolve(), onAuthStateChanged(f) { setTimeout(() => f(this.currentUser), 0); }, signOut: () => Promise.resolve() };';
  for (const scheme of ['light', 'dark']) {
    const ctx = await browser.newContext({ ...devices['iPhone 13'], colorScheme: scheme });
    await ctx.addInitScript(() => { try { localStorage.setItem('compass.walk', '1'); localStorage.setItem('compass.askedName.ua', '1'); } catch (e) { } });
    await ctx.route('https://www.gstatic.com/**', r => r.fulfill({ contentType: 'application/javascript', body: r.request().url().includes('app-compat') ? fb : '' }));
    const p = await ctx.newPage(), errs = []; p.on('pageerror', e => errs.push(e.message));
    await p.goto(base + '/app'); await p.waitForFunction(() => { try { return typeof renderProject === 'function' && !!st.cloud && !!st.prof; } catch (e) { return false; } }, null, { timeout: 30000 }); await sleep(800);
    const ev = (fn, a) => p.evaluate(fn, a), shot = async n => { if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await p.screenshot({ path: path.join(SHOTS, n + '-' + scheme + '.png') }); } };
    for (const q of (await call('/v1/u/alice/posts')).j.pins || []) await fetch(base + '/v1/posts/' + q.id + '/pin', { method: 'DELETE', headers: { authorization: 'Bearer dev:' + A } });
    await ev(() => { rGo('#/u/alice'); }); await p.waitForSelector('.pf-post', { timeout: 15000 }); await sleep(500);
    const pg = await ev(() => ({ tabs: !!document.querySelector('.pf-tabs'), tabBtns: [...document.querySelectorAll('[role=tab]')].length, sec: (document.querySelector('.pf-sec') || {}).innerText, chips: [...document.querySelectorAll('.pf-cnt button')].map(b => b.innerText.replace(/\n/g, ' ')), posts: document.querySelectorAll('.pf-post').length }));
    ok(scheme + ': one section titled Portfolio, no tab row', !pg.tabs && pg.tabBtns === 0 && /^Portfolio\b/.test(pg.sec), pg);
    ok(scheme + ': the Following / Followers / Friends count chips stay', pg.chips.length >= 2 && pg.chips.some(c => /Following/.test(c)) && pg.chips.some(c => /Follower/.test(c)), pg.chips);
    ok(scheme + ': it shows the posts', pg.posts === 4, pg.posts);
    const sz = await ev(() => { const r = document.querySelector('.pf-post').getBoundingClientRect(), a = document.querySelector('.pf-post .mp-acts').getBoundingClientRect(); return { h: Math.round(r.height), acts: Math.round(a.height) }; }); ok(scheme + ': posts are compact, with a one-line action row', sz.h <= 130 && sz.acts <= 44, sz);
    /* pinning */
    const pin = async i => { await ev(i => document.querySelectorAll('.pf-post .mo')[i].click(), i); await sleep(300); const t = await ev(() => document.querySelector('#sheet').innerText); return t; };
    let t = await pin(0); ok(scheme + ': the post menu offers Pin to Portfolio', /Pin to Portfolio/.test(t), t); await p.click('#sheet button:has-text("Pin to Portfolio")'); await sleep(900);
    for (let k = 0; k < 2; k++) { await ev(() => { const m = document.querySelector('.pf-post:not([data-pinned]) .mo'); }); const n = await ev(() => [...document.querySelectorAll('.pf-post')].findIndex((e, i) => !e.querySelector('.mp-ctx'))); await ev(i => document.querySelectorAll('.pf-post .mo')[i].click(), n); await sleep(300); await p.click('#sheet button:has-text("Pin to Portfolio")'); await sleep(900); }
    const srv = (await call('/v1/u/alice/posts')).j; ok(scheme + ': three pins saved on the server (desktop sees them), newest first', srv.pins && srv.pins.length === 3 && srv.pinned.id === srv.pins[0].id, srv.pins && srv.pins.length);
    ok(scheme + ': pinned posts show a pin mark and sit at the top', await ev(() => { const L = [...document.querySelectorAll('.pf-post')]; return L.slice(0, 3).every(e => /Pinned/.test((e.querySelector('.mp-ctx') || {}).innerText || '')) && !/Pinned/.test((L[3].querySelector('.mp-ctx') || {}).innerText || ''); })); await shot('portfolio');
    t = await pin(3); ok(scheme + ': a fourth pin is not offered (up to 3)', /up to 3/i.test(t) && await ev(() => document.querySelector('#sheet button.si').disabled || document.querySelector('#sheet button.si').style.opacity === '0.45'), t); await ev(() => { document.querySelector('#sheet').hidden = true; });
    t = await pin(0); ok(scheme + ': a pinned post offers Unpin', /Unpin from Portfolio/.test(t), t); await p.click('#sheet button:has-text("Unpin")'); await sleep(900); ok(scheme + ': unpin saved', (await call('/v1/u/alice/posts')).j.pins.length === 2);
    /* the green glitches: the online dot is small, on the avatar edge; the avatar itself is not a green square */
    await ev(() => { const o = st.pfo; o.activity = { online: true, at: Date.now() }; const C = st.postC['alice|posts']; C.posts.forEach(x => { x.author = Object.assign({}, x.author, { online: true }); }); if (C.pins) C.pins.forEach(x => { x.author = Object.assign({}, x.author, { online: true }); }); pfRender(o); }); await sleep(500);
    const dots = await ev(() => { const green = [...document.querySelectorAll('.pf *')].filter(e => { const r = e.getBoundingClientRect(), c = getComputedStyle(e).backgroundColor; return r.width > 0 && c === 'rgb(34, 180, 85)'; }).map(e => ({ cls: e.className, w: Math.round(e.getBoundingClientRect().width), h: Math.round(e.getBoundingClientRect().height) })); const av = document.querySelector('.pf-av .av:not(.pres-dot)'); return { green, av: av && Math.round(av.getBoundingClientRect().width), dotsInActs: document.querySelectorAll('.mp-acts .pres-dot').length }; });
    ok(scheme + ': the profile picture is the avatar with a small green dot (no big green square)', dots.green.length >= 1 && dots.green.every(g => g.w <= 34 && Math.abs(g.w - g.h) <= 2) && dots.av >= 90, dots);
    ok(scheme + ': no green circle in the post action row', dots.dotsInActs === 0 && await ev(() => [...document.querySelectorAll('.mp-acts *')].every(e => getComputedStyle(e).backgroundColor !== 'rgb(34, 180, 85)'))); await shot('online-dot');
    await ev(() => { document.querySelector('.pf-cnt [data-ptab="followers"]').click(); }); await sleep(500); ok(scheme + ': a count chip opens its list, with a way back to Portfolio', await ev(() => /Followers/.test(document.querySelector('.pf-sec').innerText) && !!document.querySelector('.pf-pback'))); await p.click('.pf-pback'); await sleep(400); ok(scheme + ': back to the Portfolio posts', await ev(() => document.querySelectorAll('.pf-post').length === 4));
    ok(scheme + ': no page errors', errs.length === 0, errs); await ctx.close();
  }
  await browser.close(); await mf.dispose(); console.log(fails ? fails + ' FAILED' : 'ALL PASSED'); process.exit(fails ? 1 : 0);
})();
