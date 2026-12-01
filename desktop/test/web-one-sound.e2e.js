/* One sound at a time on the phone/web app (backend/token-server/src/mobile.js) against the real worker (Miniflare): the main player, a song in Messages (WA.a),
   a collaborator's file (a new Audio()), a video with sound and an audio player with controls each pause the others when they start; a muted video stops nothing;
   nothing starts again by itself.
   Run: xvfb-run -a node desktop/test/web-one-sound.e2e.js   (needs backend/token-server/node_modules) */
const { chromium } = require(process.env.PLAYWRIGHT || 'playwright'); const fs = require('fs'), path = require('path'), crypto = require('crypto');
const WT = path.join(__dirname, '../..');
const { Miniflare } = require(path.join(WT, 'backend/token-server/node_modules/miniflare'));
const sleep = ms => new Promise(r => setTimeout(r, ms));
let fails = 0, passes = 0; const ok = (name, v, info) => { if (v) passes++; else fails++; console.log((v ? 'PASS ' : 'FAIL ') + name + (!v && info !== undefined ? '  ' + JSON.stringify(info).slice(0, 500) : '')); };
(async () => {
  const { privateKey } = await crypto.webcrypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
  const TOKEN_KEY = JSON.stringify(await crypto.webcrypto.subtle.exportKey('jwk', privateKey));
  const mf = new Miniflare({ modules: true, modulesRoot: path.resolve(WT), modulesRules: [{ type: 'ESModule', include: ['**/*.js'] }], scriptPath: WT + '/backend/token-server/src/index.js', compatibilityDate: '2024-11-01', host: '127.0.0.1', port: 0,
    d1Databases: ['DB'], r2Buckets: ['FILES'], durableObjects: { CHATS: 'ChatRoom', CALLBOX: 'CallBox', HUBS: 'DeviceHub' }, bindings: { TOKEN_KEY, DEV_AUTH: '1', FIREBASE_PROJECT: 'compass-b7b11', ADMIN_EMAILS: 'admin@example.com' } });
  const base = String(await mf.ready).replace(/\/$/, ''), db = await mf.getD1Database('DB');
  for (const s of fs.readFileSync(WT + '/backend/token-server/schema.sql', 'utf8').replace(/--.*$/gm, '').split(';').map(s => s.trim()).filter(Boolean)) await db.prepare(s).run();
  const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] }), errs = [];
  const who = { uid: 'ua', name: 'Alice', email: 'alice@example.com' };
  const FB = 'window.firebase = { initializeApp(){}, auth: Object.assign(() => window.__auth, { GoogleAuthProvider: function(){ this.setCustomParameters = () => {}; } }) };\n'
    + 'window.__auth = { currentUser: { uid: "ua", displayName: "Alice", email: "alice@example.com", photoURL: "", getIdToken: async () => "dev:ua:alice@example.com" }, getRedirectResult: () => Promise.resolve(), onAuthStateChanged(f) { setTimeout(() => f(this.currentUser), 0); }, signOut: () => Promise.resolve() };';
  try {
    const ctx = await browser.newContext({ viewport: { width: 420, height: 860 } });
    await ctx.addInitScript(u => { try { localStorage.setItem('compass.walk', '1'); localStorage.setItem('compass.askedName.' + u, '1'); } catch (e) { } }, who.uid);
    await ctx.route('https://www.gstatic.com/**', r => r.fulfill({ contentType: 'application/javascript', body: r.request().url().includes('app-compat') ? FB : '' }));
    const p = await ctx.newPage(); p.on('pageerror', e => errs.push(e.message)); const ev = (f, a) => p.evaluate(f, a);
    await p.goto(base + '/app'); await p.waitForFunction(() => { try { return typeof ONE === 'object' && typeof WA === 'object'; } catch (e) { return false; } }, null, { timeout: 30000 }); await sleep(1500);
    await ev(() => { const wav = hz => { const sr = 8000, n = sr * 30, b = new ArrayBuffer(44 + n * 2), v = new DataView(b), wr = (o, s) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
      wr(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); wr(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, sr, true); v.setUint32(28, sr * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); wr(36, 'data'); v.setUint32(40, n * 2, true);
      for (let i = 0; i < n; i++) v.setInt16(44 + i * 2, Math.round(Math.sin(i / sr * hz * 6.283) * 8000), true); return URL.createObjectURL(new Blob([b], { type: 'audio/wav' })); };
      window.__u = [wav(330), wav(440), wav(550), wav(660), wav(770)]; });
    const st = () => ev(() => ({ main: !A.paused, wa: !WA.a.paused, co: window.__co ? !__co.paused : null, vid: window.__vid ? !__vid.paused : null, ctl: window.__ctl ? !__ctl.paused : null, mute: window.__mute ? !__mute.paused : null }));
    await ev(() => { A.src = __u[0]; A.play(); }); await sleep(700); let z = await st(); ok('the main player plays', z.main, z);
    await ev(() => { WA.a.src = __u[1]; WA.a.play(); }); await sleep(700); z = await st(); ok('a song in Messages starts: the main player pauses', z.wa && !z.main, z);
    await ev(() => { window.__co = new Audio(__u[2]); __co.play(); }); await sleep(700); z = await st(); ok('a collaborator\'s file starts: the Messages song pauses', z.co && !z.wa && !z.main, z);
    await ev(() => { const v = window.__vid = document.createElement('video'); v.controls = true; v.src = __u[3]; document.body.appendChild(v); v.play(); }); await sleep(700); z = await st(); ok('a video with sound starts: the collaborator\'s file pauses', z.vid && !z.co, z);
    await ev(() => { const a = window.__ctl = document.createElement('audio'); a.controls = true; a.src = __u[4]; document.body.appendChild(a); HTMLMediaElement.prototype.play.call(a); }); await sleep(700); z = await st(); ok('an audio player with controls starts: the video pauses', z.ctl && !z.vid, z);
    await ev(() => { const v = window.__mute = document.createElement('video'); v.muted = true; v.src = __u[0]; document.body.appendChild(v); v.play(); }); await sleep(700); z = await st(); ok('a muted video stops nothing', z.mute && z.ctl, z);
    await ev(() => A.play()); await sleep(700); z = await st(); ok('the main player again: everything else pauses', z.main && !z.ctl && !z.vid && !z.co && !z.wa, z);
    await ev(() => { WA.a.play(); }); await sleep(300); await ev(() => WA.a.pause()); await sleep(1200); z = await st(); ok('a Messages song that stops does not start the main player again', !z.main && !z.wa, z);
    await ctx.close();
  } catch (e) { fails++; console.log('FAIL threw', e && e.stack || e); }
  ok('no page errors', !errs.length, errs); console.log(passes + ' passed, ' + fails + ' failed'); await browser.close(); await mf.dispose(); process.exit(fails ? 1 : 0);
})();
