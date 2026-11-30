/* Compass Connect, "Play on": switching between the desktop app and the web app is instant (bh-handoff).
   Real Electron desktop app + real phone web app (Chromium, iPhone) + the real worker (Miniflare, hub websocket and long poll).
   Only the cloud's file side is stood in for: the stream links and the "which songs are in the cloud" answer come from a local
   media server with a delay on every request (MEDIA_LAT), and every hub message gets NET ms each way (a normal connection).
   Measures both ways: time from pressing the device to sound on the target, the overlap (both sounding) and the gap (neither)
   on the source, and that the target is at the right place in the song; plus the queue (next) works on the target at once.
   Run: xvfb-run -a node desktop/test/connect-handoff.e2e.js   (needs backend/token-server/node_modules; Build first: cd desktop && node make-page.js)
   Env: ELECTRON, PLAYWRIGHT, NET (ms each way, default 40), MEDIA_LAT (ms, default 80), SOFT=1 (print the timings, do not fail on them) */
const path = require('path'), fs = require('fs'), http = require('http'), crypto = require('crypto'), os = require('os');
const { _electron, chromium, devices } = require(process.env.PLAYWRIGHT || 'playwright');
const WT = path.join(__dirname, '../..'), D = path.join(__dirname, '..'), sleep = ms => new Promise(r => setTimeout(r, ms));
const { Miniflare } = require(path.join(WT, 'backend/token-server/node_modules/miniflare'));
const EXE = process.env.ELECTRON || path.join(D, 'node_modules/electron/dist/electron');
const NET = +(process.env.NET || 40), MEDIA_LAT = +(process.env.MEDIA_LAT || 80), SOFT = !!process.env.SOFT;
let fails = 0; const ok = (name, v, info) => { console.log((v ? 'PASS ' : 'FAIL ') + name + (!v && info !== undefined ? '  ' + JSON.stringify(info).slice(0, 500) : '')); if (!v) fails++; };
const TOK = 'dev:ua:alice@example.com';

/* 40 s of a quiet tone: 8 kHz, 16 bit, mono */
const wav = (() => { const n = 8000 * 40, b = Buffer.alloc(44 + n * 2); b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(8000, 24); b.writeUInt32LE(16000, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(Math.sin(i / 8000 * 2 * Math.PI * 330) * 3000), 44 + i * 2); return b; })();

(async () => {
  /* the media server: Range requests, a delay on every request */
  const media = { hits: 0 };
  const srv = http.createServer(async (req, res) => { media.hits++; await sleep(MEDIA_LAT); const m = /bytes=(\d+)-(\d*)/.exec(req.headers.range || ''), h = { 'Access-Control-Allow-Origin': '*', 'Accept-Ranges': 'bytes', 'Content-Type': 'audio/wav' };
    if (m) { const a = +m[1], z = m[2] ? Math.min(+m[2], wav.length - 1) : wav.length - 1; res.writeHead(206, { ...h, 'Content-Range': `bytes ${a}-${z}/${wav.length}`, 'Content-Length': z - a + 1 }); res.end(wav.subarray(a, z + 1)); } else { res.writeHead(200, { ...h, 'Content-Length': wav.length }); res.end(wav); } });
  await new Promise(r => srv.listen(0, '127.0.0.1', r)); const MURL = 'http://127.0.0.1:' + srv.address().port + '/song.wav';

  const { privateKey } = await crypto.webcrypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
  const TOKEN_KEY = JSON.stringify(await crypto.webcrypto.subtle.exportKey('jwk', privateKey));
  const mf = new Miniflare({ modules: true, modulesRoot: path.resolve(WT), modulesRules: [{ type: 'ESModule', include: ['**/*.js'] }], scriptPath: WT + '/backend/token-server/src/index.js', compatibilityDate: '2024-11-01', host: '127.0.0.1', port: 0,
    d1Databases: ['DB'], r2Buckets: ['FILES'], durableObjects: { CHATS: 'ChatRoom', CALLBOX: 'CallBox', HUBS: 'DeviceHub' }, bindings: { TOKEN_KEY, DEV_AUTH: '1', FIREBASE_PROJECT: 'compass-b7b11', ADMIN_EMAILS: 'admin@example.com' } });
  const base = String(await mf.ready).replace(/\/$/, ''), db = await mf.getD1Database('DB');
  for (const s of fs.readFileSync(WT + '/backend/token-server/schema.sql', 'utf8').replace(/--.*$/gm, '').split(';').map(s => s.trim()).filter(Boolean)) await db.prepare(s).run();

  /* ---- the phone web app ---- */
  const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const fb = 'window.firebase = { initializeApp(){}, auth: Object.assign(() => window.__auth, { GoogleAuthProvider: function(){ this.setCustomParameters = () => {}; } }) };\n'
    + 'window.__auth = { currentUser: { uid: "ua", displayName: "alice", email: "alice@example.com", photoURL: "", getIdToken: async () => "' + TOK + '" }, getRedirectResult: () => Promise.resolve(), onAuthStateChanged(f) { setTimeout(() => f(this.currentUser), 0); }, signOut: () => Promise.resolve() };';
  const ctx = await browser.newContext({ ...devices['iPhone 13'], colorScheme: 'light' });
  await ctx.addInitScript(([NET]) => { try { localStorage.setItem('compass.walk', '1'); localStorage.setItem('compass.askedName.ua', '1'); localStorage.setItem('compass.hubSync', '1'); } catch (e) { }
    /* a normal connection: every hub websocket message takes NET ms each way */
    const O = window.WebSocket; window.WebSocket = class extends O { send(d) { const s = super.send.bind(this); setTimeout(() => s(d), NET); } set onmessage(f) { super.onmessage = e => setTimeout(() => f.call(this, e), NET); } get onmessage() { return super.onmessage; } }; }, [NET]);
  await ctx.route('https://www.gstatic.com/**', r => r.fulfill({ contentType: 'application/javascript', body: r.request().url().includes('app-compat') ? fb : '' }));
  const p = await ctx.newPage(), errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto(base + '/app'); await p.waitForFunction(() => { try { return typeof hubTo === 'function' && typeof st === 'object' && !!HUB; } catch (e) { return false; } }, null, { timeout: 30000 }); await sleep(1000);
  const IDS = ['hs1', 'hs2', 'hs3'], TITLES = ['Handoff One', 'Handoff Two', 'Handoff Three'];
  await p.evaluate(([IDS, TITLES, MURL, MEDIA_LAT]) => {
    const T = IDS.map((id, i) => ({ id, title: TITLES[i], ext: 'wav' }));
    st.cloud = { tracks: T, cols: [{ id: 'hp1', name: 'Handoff', artists: ['alice'], tracks: IDS, covers: [], h1: 220, h2: 280, inCloud: true }] };
    st.have = {}; st.plinks = {}; st.plinkAt = {}; st.haveAt = Date.now() + 6e5; ED.web = false; edFlush = () => { };
    /* the cloud's file side: stream links and "which songs are in the cloud" take MEDIA_LAT like a normal connection; everything else is the real worker */
    const real = api; api = async (path, body) => { if (path === '/v1/cloud/have') { await new Promise(r => setTimeout(r, MEDIA_LAT)); return { have: body.keys }; }
      if (path === '/v1/cloud/links') { await new Promise(r => setTimeout(r, MEDIA_LAT)); const links = {}; body.keys.forEach(k => { links[k] = MURL + '?k=' + encodeURIComponent(k); }); return { links }; } return real(path, body); };
    window.__ev = []; ['playing', 'pause', 'play', 'seeked'].forEach(n => A.addEventListener(n, () => window.__ev.push({ n, t: Date.now(), pos: A.currentTime })));
    window.__fadeLog = []; }, [IDS, TITLES, MURL, MEDIA_LAT]);

  /* ---- the desktop app ---- */
  fs.mkdirSync(process.env.TMPDIR || os.tmpdir(), { recursive: true });
  const cfg = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'hcfg-'));
  const app = await _electron.launch({ executablePath: EXE, args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required', D], cwd: D, env: { ...process.env, XDG_CONFIG_HOME: cfg } });
  const w = await app.firstWindow(); w.on('pageerror', e => errs.push('desktop: ' + String(e.message))); await w.setViewportSize({ width: 1500, height: 900 }).catch(() => { }); await sleep(5000);
  await w.exposeFunction('__fwd', async (m, pth, b) => { await sleep(NET); let r; try { const x = await fetch(base + pth, { method: m, headers: { Authorization: 'Bearer ' + TOK, 'Content-Type': 'application/json' }, body: m === 'GET' ? undefined : b }); const j = await x.json().catch(() => ({})); r = x.ok ? { ok: true, data: j } : { ok: false, error: j.error || 'Error ' + x.status }; } catch (e) { r = { ok: false, error: String(e.message) }; } await sleep(NET); return r; });
  await w.exposeFunction('__bytes', async () => Array.from(wav.subarray(0, 0)));
  await w.evaluate(async ([IDS, TITLES, b64]) => {
    const bin = Uint8Array.from(atob(b64), c => c.charCodeAt(0));
    for (let i = 0; i < IDS.length; i++) { const t = newTrack('x.wav', TITLES[i], 'alice', { ext: 'wav' }); t.id = IDS[i]; t.ver = IDS[i]; t.dur = 40; const blob = new Blob([bin], { type: 'audio/wav' }); await DB.put(t.id, blob); srcs[t.id] = URL.createObjectURL(blob); S.tracks.push(t); }
    UI.acct = { available: true, signedIn: true, uid: 'ua', name: 'alice', email: 'alice@example.com' };
    UI.cloudTest = { json: (m, p, b) => window.__fwd(m, p, typeof b === 'string' || b == null ? b : JSON.stringify(b)), put: async () => ({ ok: true, data: { ok: true } }), get: async () => ({ ok: false }), big: async () => ({ ok: false }) };
    S.prefs.hubSync = true; window.__ev = []; players.forEach(pl => ['playing', 'pause', 'play'].forEach(n => pl.addEventListener(n, () => { if (pl === audio) window.__ev.push({ n, t: Date.now(), pos: pl.currentTime }); })));
    HUB.on = false; hubStart(); }, [IDS, TITLES, wav.toString('base64')]);
  const wev = (f, a) => w.evaluate(f, a), pev = (f, a) => p.evaluate(f, a);
  const wwait = (f, a, ms = 20000) => w.waitForFunction(f, a, { timeout: ms, polling: 20 }).then(() => true).catch(() => false), pwait = (f, a, ms = 20000) => p.waitForFunction(f, a, { timeout: ms, polling: 20 }).then(() => true).catch(() => false);
  ok('both apps see each other online', await wwait(() => HUB.on && HUB.snap && HUB.snap.devices.filter(d => d.online).length === 2) && await pwait(() => HUB.on && HUB.snap && HUB.snap.devices.filter(d => d.online).length === 2));
  const devW = await pev(() => HUB.id), devD = await wev(() => HUB.id);
  const stat = async () => ({ d: await wev(() => ({ playing: !audio.paused, pos: audio.currentTime, cur: S.cur, q: S.queue })), p: await pev(() => ({ playing: !A.paused, pos: A.currentTime, cur: Q.list[Q.i] && Q.list[Q.i].id, q: Q.list.map(x => x.id), muted: A.muted })) });
  const both = async () => { const s = await stat(); return s.d.playing && s.p.playing; };

  /* measure one handoff: press() starts it; src/dst are 'd' (desktop) or 'p' (web) */
  const evs = async (who) => who === 'd' ? wev(() => window.__ev.splice(0)) : pev(() => window.__ev.splice(0));
  const measure = async (src, dst, press, label, expectCur, expectPos) => {
    await evs('d'); await evs('p'); const t0 = await (src === 'd' ? wev(() => Date.now()) : pev(() => Date.now()));
    const p0 = await (src === 'd' ? wev(() => ({ pos: audio.currentTime, t: Date.now() })) : pev(() => ({ pos: A.currentTime, t: Date.now() })));
    const tPress = await (src === 'd' ? wev(press) : pev(press)); await sleep(1800);
    const sE = await evs(src), dE = await evs(dst), start = dE.find(e => e.n === 'playing' && e.t >= t0), pause = sE.find(e => e.n === 'pause' && e.t >= t0);
    const sound = start ? start.t - t0 : null, overlap = start && pause ? Math.max(0, pause.t - start.t) : null, gap = start && pause ? Math.max(0, start.t - pause.t) : null;
    const dstPos = await (dst === 'd' ? wev(() => ({ pos: audio.currentTime, t: Date.now(), playing: !audio.paused })) : pev(() => ({ pos: A.currentTime, t: Date.now(), playing: !A.paused })));
    const expected = p0.pos + (dstPos.t - p0.t) / 1000, drift = dstPos.pos - expected;
    console.log(`  ${label}: press -> sound ${sound} ms, overlap ${overlap} ms, gap ${gap} ms, position error ${(drift * 1000).toFixed(0)} ms`);
    return { sound, overlap, gap, drift, playing: dstPos.playing, srcPaused: !!pause };
  };
  const MAX = { sound: +(process.env.MAX_SOUND || 400), overlap: 200, gap: 300, drift: 0.5 };
  const check = (label, m) => { ok(label + ': the target plays and the source stopped', m.playing && m.srcPaused, m);
    if (SOFT) return; ok(label + ': sound on the target within ' + MAX.sound + ' ms of pressing', m.sound != null && m.sound <= MAX.sound, m.sound); ok(label + ': both sounding for no more than ' + MAX.overlap + ' ms', m.overlap != null && m.overlap <= MAX.overlap, m.overlap);
    ok(label + ': no gap over ' + MAX.gap + ' ms', m.gap != null && m.gap <= MAX.gap, m.gap); ok(label + ': in the right place in the song (within ' + MAX.drift * 1000 + ' ms)', Math.abs(m.drift) <= MAX.drift, m.drift); };

  /* ---------- desktop -> web ---------- */
  await wev(([IDS]) => { UI.playColId = null; playTrack(IDS[0], IDS); }, [IDS]);
  ok('the desktop plays and is the active device', await wwait(() => HUB.snap && HUB.snap.active === HUB.id && HUB.snap.state && !HUB.snap.state.paused) && await pwait(([d]) => HUB.snap && HUB.snap.active === d && HUB.snap.state && !HUB.snap.state.paused, [devD]));
  await sleep(+(process.env.WARM_WAIT || 2500)); /* time for the web app to warm up the song that plays on the computer */
  const warm = await pev(() => ({ src: !!A.src, rs: A.readyState, cur: Q.list[Q.i] && Q.list[Q.i].id, paused: A.paused }));
  console.log('  web app before the press: ' + JSON.stringify(warm)); ok('the web app has the playing song ready (warm) before it is asked', warm.src && warm.rs >= 3 && warm.cur === IDS[0] && warm.paused, warm);
  await wev(() => { Engine.seek(12); }); await sleep(600);
  const m1 = await measure('d', 'p', () => { const d = hubDev(HUB.snap.devices.find(x => x.kind !== 'desktop').id); return hubTo(d.id); }, 'desktop -> web (warm)');
  check('desktop -> web (warm)', m1);
  const q1 = await pev(() => ({ q: Q.list.map(x => x.id), cur: Q.list[Q.i] && Q.list[Q.i].id, i: Q.i }));
  ok('the web app got the queue with the transfer', q1.q.join() === IDS.join() && q1.cur === IDS[0], q1);
  ok('the desktop shows the web app as the player', await wwait(([d]) => HUB.snap && HUB.snap.active === d, [devW]));
  await pev(() => playAt(Q.i + 1)); await sleep(500); ok('Next on the web plays the next song at once', await pev(() => !A.paused && Q.list[Q.i].id === 'hs2'));

  /* ---------- web -> desktop ---------- */
  await sleep(+(process.env.WARM_WAIT || 2500)); await pev(() => { A.currentTime = 20; }); await sleep(600);
  const dw = await wev(() => ({ cur: S.cur, paused: audio.paused, rs: audio.readyState, q: S.queue }));
  console.log('  desktop before the press: ' + JSON.stringify(dw));
  const m2 = await measure('p', 'd', () => { const d = HUB.snap.devices.find(x => x.kind === 'desktop'); return hubTo(d); }, 'web -> desktop (warm)');
  check('web -> desktop (warm)', m2);
  const q2 = await wev(() => ({ q: S.queue, cur: S.cur }));
  ok('the desktop got the queue with the transfer (hs2 is playing, hs3 next)', q2.cur === 'hs2' && q2.q.join() === IDS.join(), q2);
  await wev(() => { step(1); }); await sleep(500); ok('Next on the desktop plays the next song', await wev(() => S.cur === 'hs3' && !audio.paused));

  /* ---------- a cold target (nothing warmed): the old path, still working and still safe ---------- */
  await pev(() => { A.pause(); A.removeAttribute('src'); A.load(); Q = { list: [], i: -1, rel: null, t: null }; HUB.nowarm = 1; HUB.warmQ = null; st.have = {}; st.plinks = {}; st.plinkAt = {}; }); await wev(() => { HUB.nowarm = 1; });
  await wev(([IDS]) => { UI.playColId = null; HUB.local++; try { playTrack(IDS[0], IDS); } finally { HUB.local--; } }, [IDS]); await sleep(1200); await wev(() => { Engine.seek(8); }); await sleep(300);
  const m3 = await measure('d', 'p', () => hubTo(HUB.snap.devices.find(x => x.kind !== 'desktop').id), 'desktop -> web (cold)');
  ok('cold: the target plays, the source stopped', m3.playing && m3.srcPaused, m3);
  if (!SOFT) ok('cold: no gap over ' + MAX.gap + ' ms, overlap under 250 ms, sound within 600 ms', m3.gap <= MAX.gap && m3.overlap <= 250 && m3.sound <= 600, m3);

  /* ---------- a target that never answers: the source keeps playing ---------- */
  await pev(() => { HUB.nowarm = 0; A.pause(); }); await wev(() => { HUB.nowarm = 0; });
  await wev(([IDS]) => { UI.playColId = null; HUB.local++; try { playTrack(IDS[0], IDS); } finally { HUB.local--; } }, [IDS]); await sleep(1500);
  const hold = await pev(() => { window.__realCmd = hubCmd; hubCmd = async () => { }; return true; });
  await wev(() => { hubTo(HUB.snap.devices.find(x => x.kind !== 'desktop').id); }); await sleep(4500);
  ok('target never answers: the source is still playing', await wev(() => !audio.paused && S.playing));
  await pev(() => { hubCmd = window.__realCmd; });
  ok('no page errors', errs.length === 0, errs);
  await app.close().catch(() => { }); await browser.close(); await mf.dispose(); srv.close(); fs.rmSync(cfg, { recursive: true, force: true }); console.log(fails ? 'FAILED ' + fails : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('CRASH ' + (e && e.stack || e)); process.exit(2); });
