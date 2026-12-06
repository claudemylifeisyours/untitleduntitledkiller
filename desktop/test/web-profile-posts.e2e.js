/* Phone web app: Portfolio posts with The Stream OFF (owner, 2026-12-02: no global feed; people post to their own profile).
   alice: New post (text and a picture) from her own profile; it lands on her Portfolio.
   bob: on alice's profile, comments (inside the profile), likes and shouts; the shout shows on bob's own Portfolio.
   alice: Notifications on her profile with a count; opening the comment shows the post and the comment; back goes to Notifications.
   Run: PLAYWRIGHT=/opt/node22/lib/node_modules/playwright xvfb-run -a node desktop/test/web-profile-posts.e2e.js   (SHOTS=<folder>) */
const { chromium, devices } = require(process.env.PLAYWRIGHT || 'playwright'); const fs = require('fs'), path = require('path'), crypto = require('crypto');
const WT = path.join(__dirname, '../..'), SHOTS = process.env.SHOTS || '';
const { Miniflare } = require(path.join(WT, 'backend/token-server/node_modules/miniflare'));
const sleep = ms => new Promise(r => setTimeout(r, ms));
let fails = 0; const ok = (name, v, info) => { console.log((v ? 'PASS ' : 'FAIL ') + name + (!v && info !== undefined ? '  ' + JSON.stringify(info).slice(0, 400) : '')); if (!v) fails++; };
(async () => {
  const { privateKey } = await crypto.webcrypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
  const mf = new Miniflare({ modules: true, modulesRoot: path.resolve(WT), modulesRules: [{ type: 'ESModule', include: ['**/*.js'] }], scriptPath: WT + '/backend/token-server/src/index.js', compatibilityDate: '2024-11-01', host: '127.0.0.1', port: 0,
    d1Databases: ['DB'], r2Buckets: ['FILES'], durableObjects: { CHATS: 'ChatRoom', CALLBOX: 'CallBox', HUBS: 'DeviceHub' }, bindings: { TOKEN_KEY: JSON.stringify(await crypto.webcrypto.subtle.exportKey('jwk', privateKey)), DEV_AUTH: '1', FIREBASE_PROJECT: 'compass-b7b11', ADMIN_EMAILS: 'admin@example.com' } });
  const base = String(await mf.ready).replace(/\/$/, ''), db = await mf.getD1Database('DB');
  for (const s of fs.readFileSync(WT + '/backend/token-server/schema.sql', 'utf8').replace(/--.*$/gm, '').split(';').map(s => s.trim()).filter(Boolean)) await db.prepare(s).run();
  const U = { alice: ['ua', 'alice@example.com', 'Alice'], bob: ['ub', 'bob@example.com', 'Bob'] };
  const call = async (who, p, { method, body } = {}) => { const [uid, em] = U[who]; const r = await fetch(base + p, { method: method || (body ? 'POST' : 'GET'), headers: { authorization: 'Bearer dev:' + uid + ':' + em, 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }); return { s: r.status, j: await r.json().catch(() => ({})) }; };
  for (const w of ['alice', 'bob']) { await call(w, '/v1/me/handle', { body: { handle: w } }); await call(w, '/v1/me/profile', { method: 'PUT', body: { name: U[w][2] } }); }
  ok('The Stream is off', (await call('alice', '/v1/features')).j.stream === false);
  await call('alice', '/v1/follow/bob', { method: 'POST' }); await call('bob', '/v1/follow/alice', { method: 'POST' }); /* friends (owner rule, Dec 5): only people who follow each other can comment */
  const browser = await chromium.launch(), pages = {};
  const open = async (who, scheme) => { const [uid, em, nm] = U[who]; const ctx = await browser.newContext({ ...devices['iPhone 13'], colorScheme: scheme });
    const fb = 'window.firebase = { initializeApp(){}, auth: Object.assign(() => window.__auth, { GoogleAuthProvider: function(){ this.setCustomParameters = () => {}; } }) };\n'
      + 'window.__auth = { currentUser: { uid: "' + uid + '", displayName: "' + nm + '", email: "' + em + '", photoURL: "", getIdToken: async () => "dev:' + uid + ':' + em + '" }, getRedirectResult: () => Promise.resolve(), onAuthStateChanged(f) { setTimeout(() => f(this.currentUser), 0); }, signOut: () => Promise.resolve() };';
    await ctx.addInitScript(u => { try { localStorage.setItem('compass.walk', '1'); localStorage.setItem('compass.askedName.' + u, '1'); } catch (e) { } }, uid);
    await ctx.route('https://www.gstatic.com/**', r => r.fulfill({ contentType: 'application/javascript', body: r.request().url().includes('app-compat') ? fb : '' }));
    const p = await ctx.newPage(), errs = []; p.on('pageerror', e => errs.push(e.message)); await p.goto(base + '/app');
    await p.waitForFunction(() => { try { return typeof renderProject === 'function' && !!st.cloud && !!st.prof; } catch (e) { return false; } }, null, { timeout: 30000 }); await sleep(600);
    return { p, ctx, errs, ev: (f, a) => p.evaluate(f, a), shot: async n => { if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await p.screenshot({ path: path.join(SHOTS, n + '-' + scheme + '.png') }); } } }; };
  const until = async (P, f, a, ms = 15000) => { try { await P.p.waitForFunction(f, a, { timeout: ms, polling: 200 }); return true; } catch (e) { return false; } };
  for (const scheme of ['dark', 'light']) {
    await db.prepare('DELETE FROM posts').run().catch(() => { }); await db.prepare("DELETE FROM msg_rate").run().catch(() => { }); await db.prepare('DELETE FROM reposts').run().catch(() => { }); await db.prepare('DELETE FROM likes').run().catch(() => { }); await db.prepare('UPDATE profiles SET pinned = NULL').run().catch(() => { });
    const A = await open('alice', scheme);
    await A.ev(() => rGo('#/u/alice')); ok(scheme + ': her Portfolio has New post and Notifications', await until(A, () => !!document.querySelector('#pfnew') && !!document.querySelector('.pf-sec [data-ptab="notif"]')));
    await A.p.click('#pfnew'); ok(scheme + ': New post opens a sheet', await until(A, () => !!document.querySelector('#sheet:not([hidden]) #mpct')));
    await A.p.fill('#mpct', 'New single out Friday!'); await A.ev(() => { st.mpD.pics.push(document.createElement('canvas').toDataURL('image/jpeg', .8)); }); await A.ev(() => { document.querySelector('#mpct').dispatchEvent(new Event('input')); });
    await A.shot('wpp-compose'); await A.p.click('#mpcgo');
    ok(scheme + ': the post lands on her Portfolio', await until(A, () => [...document.querySelectorAll('.pf-post')].some(e => /New single out Friday/.test(e.textContent)) && document.querySelector('#sheet').hidden));
    const pid = (await call('alice', '/v1/u/alice/posts')).j.posts[0].id; ok(scheme + ': with its picture', ((await call('alice', '/v1/u/alice/posts')).j.posts[0].media || []).length === 1);
    await A.shot('wpp-own');
    const B = await open('bob', scheme); await B.ev(() => rGo('#/u/alice')); await until(B, () => document.querySelectorAll('.pf-post').length >= 1);
    ok(scheme + ': no New post on someone else\'s profile', await B.ev(() => !document.querySelector('#pfnew')));
    await B.ev(id => document.querySelector('[data-mlk="' + id + '"]').click(), pid); ok(scheme + ': like', await until(B, id => { const b = document.querySelector('[data-mlk="' + id + '"]'); return b && b.getAttribute('aria-pressed') === 'true'; }, pid));
    await B.ev(id => document.querySelector('[data-mcm="' + id + '"]').click(), pid);
    ok(scheme + ': comments open inside the profile', await until(B, () => st.ptab === 'post' && st.mpT && !!st.mpT.post && !!document.querySelector('#mprt')));
    await B.p.fill('#mprt', 'Can\'t wait!'); await B.p.click('#mprs');
    ok(scheme + ': the comment shows', await until(B, () => [...document.querySelectorAll('.pf-post')].some(e => /Can't wait!/.test(e.textContent))));
    await B.shot('wpp-comments');
    await B.ev(() => document.querySelector('.pf-pback').click()); await until(B, () => st.ptab === 'posts' && document.querySelectorAll('.pf-post').length >= 1);
    await B.ev(id => document.querySelector('[data-mrp="' + id + '"]').click(), pid); ok(scheme + ': shout', await until(B, id => { const b = document.querySelector('[data-mrp="' + id + '"]'); return b && b.getAttribute('aria-pressed') === 'true'; }, pid));
    await B.ev(() => { if (st.postC) delete st.postC['bob|posts']; rGo('#/u/bob'); }); ok(scheme + ': the shout is on bob\'s Portfolio', await until(B, () => [...document.querySelectorAll('.pf-post')].some(e => /New single out Friday/.test(e.textContent) && /shouted/.test(e.textContent))));
    await A.ev(() => { st.ntAt = 0; if (st.postC) delete st.postC['alice|posts']; rGo('#/library'); }); await sleep(300); await A.ev(() => rGo('#/u/alice'));
    ok(scheme + ': Notifications shows a count', await until(A, () => !!document.querySelector('.pf-nn') && st.ntN >= 3), await A.ev(() => st.ntN));
    await A.p.click('.pf-sec [data-ptab="notif"]'); ok(scheme + ': like, comment and shout are listed', await until(A, () => ['.nt-like', '.nt-reply', '.nt-repost'].every(s => document.querySelector(s))));
    await A.shot('wpp-notifs');
    await A.p.click('.nt-reply'); ok(scheme + ': the comment notification opens the post with the comment', await until(A, () => st.ptab === 'post' && [...document.querySelectorAll('.pf-post')].some(e => /Can't wait!/.test(e.textContent))));
    ok(scheme + ': back goes to Notifications', await A.ev(() => document.querySelector('.pf-pback').dataset.ptab === 'notif'));
    ok(scheme + ': no page errors', !A.errs.length && !B.errs.length, [...A.errs, ...B.errs]);
    await A.ctx.close(); await B.ctx.close();
  }
  await browser.close(); await mf.dispose(); console.log(fails ? fails + ' FAILED' : 'ALL PASSED'); process.exit(fails ? 1 : 0);
})();
