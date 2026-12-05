// Builds ios-app/www: the phone web app (backend/token-server/src/mobile.js, served at /app by the worker) as a page bundled inside the iPhone app.
// - The page is made by the same mobilePage() the worker uses, so the app and /app never drift apart.
// - Firebase, three.js and the GLTF loader are bundled (no CDN), so the app opens and plays downloads offline.
// - Relative API paths (/v1/...) go to the Compass server: a <base> tag sends fetches, audio and pictures there; location.origin is
//   swapped for the server's origin where the page builds links from it. The page itself stays on capacitor://localhost.
// - web/native-pre.js runs before the page script, web/native.js after it (native sign-in, offline files, haptics, status bar).
// Env: ONLINE_JSON (the desktop sign-in config: firebaseApiKey, firebaseProjectId) or FIREBASE_WEB_KEY + FIREBASE_PROJECT;
//      GOOGLE_IOS_CLIENT_ID (Google sign-in; without it the app says sign-in is coming); COMPASS_API (default: the live server);
//      FIREBASE_STUB (tests: a script inlined in place of Firebase).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { extractCore } from './extract-core.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url)), APP = path.join(HERE, '..'), ROOT = path.join(APP, '..');
const WWW = path.join(APP, 'www');
const API = (process.env.COMPASS_API || 'https://compass-tokens.compassmusicplayer.workers.dev').replace(/\/$/, '');

let online = {};
try { online = JSON.parse(process.env.ONLINE_JSON || fs.readFileSync(path.join(ROOT, 'desktop/online.json'), 'utf8')); } catch (e) { }
const projectId = process.env.FIREBASE_PROJECT || online.firebaseProjectId || 'compass-b7b11';
const apiKey = process.env.FIREBASE_WEB_KEY || online.firebaseApiKey || '';
const iosClientId = process.env.GOOGLE_IOS_CLIENT_ID || online.googleIosClientId || '';
if (!apiKey) console.warn('build-www: no Firebase web key (ONLINE_JSON / FIREBASE_WEB_KEY): sign-in will not work in this build');
if (!iosClientId) console.warn('build-www: no GOOGLE_IOS_CLIENT_ID: the app will say sign-in is coming');

// pinned in package.json (firebase 10.12.2 and three r128: the versions the web page loads from CDNs)
const VENDOR = {
  'firebase-app-compat.js': 'firebase/firebase-app-compat.js',
  'firebase-auth-compat.js': 'firebase/firebase-auth-compat.js',
  'three.min.js': 'three/build/three.min.js',
  'GLTFLoader.js': 'three/examples/js/loaders/GLTFLoader.js',
};
const vendor = async name => fs.readFileSync(path.join(APP, 'node_modules', VENDOR[name]), 'utf8').replace(/\n\/\/# sourceMappingURL=\S+\s*$/, '\n');

// one exact edit of the page; the build stops if the page changed and the edit no longer applies
function swap(s, from, to, count = 1) {
  const n = s.split(from).length - 1;
  if (count === 'any' ? n < 1 : n !== count) throw new Error('build-www: expected ' + count + ' of ' + JSON.stringify(from.slice(0, 80)) + ', found ' + n + ' (mobile.js changed: update scripts/build-www.mjs)');
  return s.split(from).join(to);
}
const inlineScript = js => '<script>' + js.replace(/<\/script/gi, '<\\/script') + '</script>';

const { mobilePage } = await import(pathToFileURL(path.join(ROOT, 'backend/token-server/src/mobile.js')).href);
let html = mobilePage({ apiKey, authDomain: projectId + '.firebaseapp.com', projectId, selfAuth: '' });

// Android signs in like the desktop app (an installed-app client; its secret is not confidential and ships in the desktop app too)
const googleClientId = process.env.GOOGLE_CLIENT_ID || online.googleClientId || '', googleClientSecret = process.env.GOOGLE_CLIENT_SECRET || online.googleClientSecret || '';
const googleTvClientId = process.env.GOOGLE_TV_CLIENT_ID || online.googleTvClientId || '', googleTvClientSecret = process.env.GOOGLE_TV_CLIENT_SECRET || online.googleTvClientSecret || '';
const CFG = { api: API, iosClientId, googleClientId, googleClientSecret, googleTvClientId, googleTvClientSecret, built: new Date().toISOString() };
const pre = fs.readFileSync(path.join(APP, 'web/native-pre.js'), 'utf8'), post = fs.readFileSync(path.join(APP, 'web/native.js'), 'utf8') + '\n' + fs.readFileSync(path.join(APP, 'web/tv.js'), 'utf8');

// head: the native config and pre-script first, then <base> so every relative path goes to the Compass server
html = swap(html, '<head><meta charset="utf-8">', '<head><meta charset="utf-8">' + inlineScript('window.CMP_CFG = ' + JSON.stringify(CFG) + ';\n' + pre) + '<base href="' + API + '/">');
html = swap(html, '<link rel="manifest" href="/app/manifest.webmanifest">', '');
html = swap(html, '<meta name="apple-mobile-web-app-capable" content="yes">', '');
// Firebase, bundled
const fbStub = process.env.FIREBASE_STUB ? fs.readFileSync(process.env.FIREBASE_STUB, 'utf8') : null;
html = swap(html, '<script src="https://www.gstatic.com/firebasejs/10.12.2/firebase-app-compat.js"></script><script src="https://www.gstatic.com/firebasejs/10.12.2/firebase-auth-compat.js"></script>',
  fbStub ? inlineScript(fbStub) : inlineScript(await vendor('firebase-app-compat.js')) + inlineScript(await vendor('firebase-auth-compat.js')));
// three.js and the GLTF loader: from the app bundle (absolute local URLs: <base> points elsewhere)
html = swap(html, "loadScript('https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js')", "loadScript(CMP_LOCAL + 'vendor/three.min.js')");
html = swap(html, "loadScript('https://cdn.jsdelivr.net/npm/three@0.128.0/examples/js/loaders/GLTFLoader.js')", "loadScript(CMP_LOCAL + 'vendor/GLTFLoader.js')");
// sign-in redirects don't exist in the app (native sign-in instead): don't ask Firebase for one
html = swap(html, 'auth.getRedirectResult().catch(e => toast(e.message));', '(window.CMPN ? Promise.resolve() : auth.getRedirectResult()).catch(e => toast(e.message));');
// links and sockets built from the page's origin point at the Compass server (same-window messages between panes keep the real origin)
html = html.split('\n').map(l => /postMessage|e\.origin/.test(l) ? l : l.split('location.origin').join('CMP_ORIGIN')).join('\n');
html = swap(html, "(location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host", "CMP_ORIGIN.replace(/^http/, 'ws')");
if (/[^.]location\.host\b/.test(html.replace(/location\.hostname/g, ''))) console.warn('build-www: the page still reads location.host somewhere');
// the app's Apple look (web/apple.css), after the page's own styles
html = swap(html, '</head>', '<style id="cmp-apple">' + fs.readFileSync(path.join(APP, 'web/apple.css'), 'utf8') + '</style><style id="cmp-tv">' + fs.readFileSync(path.join(APP, 'web/tv.css'), 'utf8') + '</style></head>');
// the native layer, after the page script
html = swap(html, '</script></body></html>', '</script>' + inlineScript(post) + '</body></html>');

fs.rmSync(WWW, { recursive: true, force: true });
fs.mkdirSync(path.join(WWW, 'vendor'), { recursive: true });
fs.writeFileSync(path.join(WWW, 'index.html'), html);
for (const n of ['three.min.js', 'GLTFLoader.js']) fs.writeFileSync(path.join(WWW, 'vendor', n), await vendor(n));
// the CD Creator on the phone: the desktop's model and painting (copied out of index.html), then the touch editor
fs.mkdirSync(path.join(WWW, 'creator'), { recursive: true });
const wrap = fs.readFileSync(path.join(APP, 'web/creator/core-wrap.js'), 'utf8');
fs.writeFileSync(path.join(WWW, 'creator/core.js'), swap(wrap, '/*@CORE@*/', extractCore(fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8'))));
for (const n of fs.readdirSync(path.join(APP, 'web/creator'))) if (n !== 'core-wrap.js') fs.copyFileSync(path.join(APP, 'web/creator', n), path.join(WWW, 'creator', n));
console.log('build-www: www/index.html ' + (html.length / 1024 / 1024).toFixed(2) + ' MB, API ' + API + (iosClientId ? ', Google sign-in on' : ', Google sign-in off'));
