// Phone apps on the download routes: /download/android (Compass's own APK copy only), /download/iphone (the TestFlight invite, a
// worker setting), /download/available (what the web app shows), and the /download page's cards. Run: node test/dl-phone.mjs
import { Miniflare } from 'miniflare';
const { privateKey } = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
const TOKEN_KEY = JSON.stringify(await crypto.subtle.exportKey('jwk', privateKey));
let fails = 0; const ok = (name, v, extra) => { console.log((v ? 'PASS ' : 'FAIL ') + name); if (!v) { fails++; if (extra !== undefined) console.log('   ', JSON.stringify(extra)); } };
const make = b => new Miniflare({ modules: true, modulesRoot: new URL('../../..', import.meta.url).pathname, modulesRules: [{ type: 'ESModule', include: ['**/*.js'] }], scriptPath: new URL('../src/index.js', import.meta.url).pathname,
  d1Databases: ['DB'], r2Buckets: ['FILES'], durableObjects: { CHATS: 'ChatRoom', HUBS: 'DeviceHub' }, bindings: { TOKEN_KEY, DEV_AUTH: '1', FIREBASE_PROJECT: 'compass-b7b11', ...b } });
const go = async (mf, p) => { const r = await mf.dispatchFetch('http://x' + p, { redirect: 'manual' }); return { s: r.status, loc: r.headers.get('location'), t: await r.text(), h: r.headers }; };
{ const mf = make({});
  let r = await go(mf, '/download/available'); ok('nothing yet: no Android, no iPhone', r.s === 200 && JSON.parse(r.t).android === false && JSON.parse(r.t).iphone === false, r.t);
  r = await go(mf, '/download/android'); ok('no APK yet: Android goes to the download page, never GitHub', r.s === 302 && r.loc === '/download#android', r.loc);
  r = await go(mf, '/download/iphone'); ok('no TestFlight link: iPhone goes to the download page', r.s === 302 && r.loc === '/download#iphone', r.loc);
  r = await go(mf, '/download'); ok('the page has no Android or iPhone card yet', r.s === 200 && !/data-os="android"/.test(r.t) && !/data-os="iphone"/.test(r.t));
  const R2 = await mf.getR2Bucket('FILES'); await R2.put('dl/Compass-Music-Player.apk', 'PK-apk', { httpMetadata: { contentType: 'application/vnd.android.package-archive' } });
  r = await go(mf, '/download/android'); ok('with the APK in Compass storage: Android gets it', r.s === 302 && r.loc === '/dl/Compass-Music-Player.apk', r.loc);
  r = await go(mf, '/dl/Compass-Music-Player.apk'); ok('the APK downloads as a file', r.s === 200 && r.t === 'PK-apk' && /attachment/.test(r.h.get('content-disposition') || '') && /android/.test(r.h.get('content-type') || ''), [r.s, r.h.get('content-disposition')]);
  r = await go(mf, '/download/available'); ok('the web app is told Android is there', JSON.parse(r.t).android === true, r.t);
  await mf.dispose(); }
{ const mf = make({ TESTFLIGHT_URL: 'https://testflight.apple.com/join/AbC123xy' });
  let r = await go(mf, '/download/iphone'); ok('with TESTFLIGHT_URL set: iPhone goes to the invite', r.s === 302 && r.loc === 'https://testflight.apple.com/join/AbC123xy', r.loc);
  r = await go(mf, '/download/available'); ok('and the web app is told iPhone is there', JSON.parse(r.t).iphone === true, r.t);
  r = await go(mf, '/download'); ok('the page shows the iPhone (TestFlight) card', /data-os="iphone"/.test(r.t) && /TestFlight/.test(r.t));
  await mf.dispose(); }
{ const mf = make({ TESTFLIGHT_URL: 'https://evil.example/join/x' });
  const r = await go(mf, '/download/iphone'); ok('a setting that is not a TestFlight invite is ignored', r.loc === '/download#iphone', r.loc); await mf.dispose(); }
console.log(fails ? `${fails} FAILED` : 'all phone download tests passed'); process.exit(fails ? 1 : 0);
