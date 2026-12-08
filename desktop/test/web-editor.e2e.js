/* Phone and web app: Edit audio (Alexis 0.2, x65). The song's Details sheet has Edit audio; the editor has the playhead in the middle, an overview strip,
   Adjust | Stems | FX; trim, speed (linked: live), save uploads a WAV as a NEW VERSION tagged Compass Editor (the server keeps the tag) and makes it
   active; split uploads the parts as new songs right after the song. Screenshots in Crystal and Classic, light and dark (SHOTS=<folder>).
   Run: PLAYWRIGHT=/opt/node22/lib/node_modules/playwright xvfb-run -a node desktop/test/web-editor.e2e.js   (needs backend/token-server/node_modules) */
const { chromium, devices } = require(process.env.PLAYWRIGHT || 'playwright'); const fs = require('fs'), path = require('path'), crypto = require('crypto');
const WT = path.join(__dirname, '../..'), SHOTS = process.env.SHOTS || '';
const { Miniflare } = require(path.join(WT, 'backend/token-server/node_modules/miniflare'));
const sleep = ms => new Promise(r => setTimeout(r, ms));
let fails = 0; const ok = (name, v, info) => { console.log((v ? 'PASS ' : 'FAIL ') + name + (!v && info !== undefined ? '  ' + JSON.stringify(info).slice(0, 400) : '')); if (!v) fails++; };
function wav(head, tone, tail, hz = 440, sr = 22050) { const n = Math.round((head + tone + tail) * sr), b = Buffer.alloc(44 + n * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(sr, 24); b.writeUInt32LE(sr * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) { const t = i / sr; b.writeInt16LE(t >= head && t < head + tone ? Math.round(Math.sin(2 * Math.PI * hz * (t - head)) * 12000) : 0, 44 + i * 2); } return b; }
(async () => {
  const { privateKey } = await crypto.webcrypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
  const TOKEN_KEY = JSON.stringify(await crypto.webcrypto.subtle.exportKey('jwk', privateKey));
  const mf = new Miniflare({ modules: true, modulesRoot: path.resolve(WT), modulesRules: [{ type: 'ESModule', include: ['**/*.js'] }], scriptPath: WT + '/backend/token-server/src/index.js', compatibilityDate: '2024-11-01', host: '127.0.0.1', port: 0,
    d1Databases: ['DB'], r2Buckets: ['FILES'], durableObjects: { CHATS: 'ChatRoom', CALLBOX: 'CallBox', HUBS: 'DeviceHub' }, bindings: { TOKEN_KEY, DEV_AUTH: '1', FIREBASE_PROJECT: 'compass-b7b11', ADMIN_EMAILS: 'admin@example.com' } });
  const base = String(await mf.ready).replace(/\/$/, ''), db = await mf.getD1Database('DB');
  for (const s of fs.readFileSync(WT + '/backend/token-server/schema.sql', 'utf8').replace(/--.*$/gm, '').split(';').map(s => s.trim()).filter(Boolean)) await db.prepare(s).run();
  const browser = await chromium.launch();
  const fb = 'window.firebase = { initializeApp(){}, auth: Object.assign(() => window.__auth, { GoogleAuthProvider: function(){ this.setCustomParameters = () => {}; } }) };\n'
    + 'window.__auth = { currentUser: { uid: "ua", displayName: "alice", email: "alice@example.com", photoURL: "", getIdToken: async () => "dev:ua:alice@example.com" }, getRedirectResult: () => Promise.resolve(), onAuthStateChanged(f) { setTimeout(() => f(this.currentUser), 0); }, signOut: () => Promise.resolve() };';
  const W = wav(1, 3, 1).toString('base64');
  try {
    const ctx = await browser.newContext({ ...devices['iPhone 13'], colorScheme: 'dark' });
    await ctx.addInitScript(() => { try { localStorage.setItem('compass.walk', '1'); localStorage.setItem('compass.askedName.ua', '1'); localStorage.setItem('skin', 'crystal'); } catch (e) { } });
    await ctx.route('https://www.gstatic.com/**', r => r.fulfill({ contentType: 'application/javascript', body: r.request().url().includes('app-compat') ? fb : '' }));
    const p = await ctx.newPage(), errs = []; p.on('pageerror', e => errs.push(e.message));
    await p.goto(base + '/app'); await p.waitForFunction(() => { try { return typeof renderProject === 'function' && typeof st === 'object' && typeof meOpen === 'function'; } catch (e) { return false; } }, null, { timeout: 30000 }); await sleep(1200);
    const ev = (fn, a) => p.evaluate(fn, a);
    ok('the editor’s audio math is on the page (shared/audio-dsp.js)', await ev(() => typeof CompassDSP === 'object' && typeof CompassDSPFactory === 'function' && typeof CompassDSP.loudness === 'function'));
    /* a project with one song whose file is in the cloud */
    await ev(async b64 => { const bytes = Uint8Array.from(atob(b64), c => c.charCodeAt(0)), f = new File([bytes], 'Song.wav', { type: 'audio/wav' });
      await edXhr({}, 'PUT', '/v1/cloud/file/t1', f, 'audio/wav');
      await edCall('PUT', '/v1/cloud/library', { app: 'Compass', v: 2, by: 'desktop', at: Date.now(), cols: [{ id: 'c1', name: 'Demo Album', type: 'album', tracks: ['t1', 't0'] }], tracks: [{ id: 't1', title: 'Harbor', ext: 'wav', dur: 5, versions: [] }, { id: 't0', title: 'After', ext: 'wav', dur: 5, versions: [] }] });
      st.cloud = null; await loadCloud(); (st.have = st.have || {}).t1 = true; render(); }, W); await sleep(1200);
    const C = () => ev(() => { const c = (st.cloud.cols || []).find(x => x.id === 'c1'), t = (st.cloud.tracks || []).find(x => x.id === 't1'); return { c: !!c, t: !!t }; });
    ok('the project and song load', (await C()).c && (await C()).t, await C());
    await ev(() => { const c = st.cloud.cols.find(x => x.id === 'c1'), t = st.cloud.tracks.find(x => x.id === 't1'); dswOpen(c, t, 'main'); }); await sleep(400);
    ok('the song sheet has Edit audio', await ev(() => !!document.querySelector('#dsw [data-dsw="aedit"]')));
    await ev(() => document.querySelector('#dsw [data-dsw="aedit"]').click()); await p.waitForFunction(() => !!(ME.el && ME.src), null, { timeout: 15000 });
    const g = await ev(() => { const w = document.getElementById('me-wave').getBoundingClientRect(), ph = document.querySelector('.me-ph').getBoundingClientRect(); return { dur: ME.src.dur, h: w.height, centre: Math.abs(ph.left + ph.width / 2 - (w.left + w.width / 2)), tabs: [...document.querySelectorAll('[data-me="tab"]')].map(b => b.textContent), ov: document.getElementById('me-ov').clientHeight, wide: document.documentElement.scrollWidth <= innerWidth + 1 }; });
    ok('it opens on the song (5 s)', Math.abs(g.dur - 5) < .01, g); ok('the waveform is big and the playhead sits in the middle', g.h >= 140 && g.centre < 2, g); ok('an overview strip', g.ov >= 40, g);
    ok('tabs Adjust | Stems | FX', g.tabs.join() === 'Adjust,Stems,FX', g.tabs); ok('nothing is wider than the phone', g.wide);
    await ev(() => meAct('auto')); const tr = await ev(() => [ME.inT, ME.outT]); ok('Auto-trim finds the sound (1 s to 4 s)', Math.abs(tr[0] - 1) < .02 && Math.abs(tr[1] - 4) < .02, tr);
    await ev(() => { ME.linked = false; meRange('speed', 150); }); ok('separate speed needs a rendered preview', await ev(() => meMode() === 'render'));
    await ev(() => { meSetKT({ linked: true }); meRange('speed', 150); }); await ev(() => meToggle()); await sleep(400); const pl = await ev(() => ({ rate: ME.pl && ME.pl.rate, mode: meMode(), semi: ME.semi })); await ev(() => meStop());
    ok('linked: 150% speed plays live and moves the pitch', pl.rate === 1.5 && pl.mode === 'rate' && Math.abs(pl.semi - 7.02) < .01, pl);
    if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); for (const [skin, tone] of [['crystal', 'dark'], ['crystal', 'light'], ['classic', 'dark'], ['classic', 'light']]) { await ev(([s, t]) => { localStorage.setItem('skin', s); localStorage.setItem('tone', t); applyTheme(); ME.ovKey = ''; meDraw(); }, [skin, tone]); await sleep(300); await p.screenshot({ path: path.join(SHOTS, `editor-web-${skin}-${tone}.png`) }); } }
    await ev(() => meTab('stems')); ok('Stems says it runs in the desktop app', await ev(() => /desktop app/.test(document.getElementById('me-panel').textContent)));
    await ev(() => meTab('fx')); await p.waitForFunction(() => ME.lufs && ME.lufs !== 'busy', null, { timeout: 10000 }); await ev(() => meAct('norm'));
    ok('FX measures the loudness and Even out loudness turns on', await ev(() => ME.fx.norm && /LUFS/.test(document.getElementById('me-meter').textContent)));
    console.log('Save');
    const vid = await ev(() => meSave()); await sleep(800);
    const sv = await ev(vid => { const t = st.cloud.tracks.find(x => x.id === 't1'), v = (t.versions || []).find(x => x.id === vid); return { v, ver: t.ver, open: !!ME.el }; }, vid);
    ok('Save adds a new version tagged Compass Editor and makes it active', sv.v && sv.v.origin === 'Compass Editor' && sv.ver === vid && /Trimmed, 150% speed, -14 LUFS/.test(sv.v.name), sv);
    ok('the new version is the trimmed, faster song (2 s)', sv.v && Math.abs(sv.v.dur - 2) < .05, sv.v); ok('the editor closes', !sv.open);
    await p.waitForFunction(() => !ED.q.length, null, { timeout: 15000 }).catch(() => { });
    const ops = await ev(async () => (await api('/v1/cloud/edits')).ops); const add = ops.find(o => o.op === 'addVersion');
    ok('the server keeps the version with its tag', add && add.version.origin === 'Compass Editor' && ops.some(o => o.op === 'setActiveVersion'), ops.map(o => o.op));
    const file = await ev(async vid => { const r = await fetch('/v1/cloud/file/' + vid, { headers: { Authorization: 'Bearer dev:ua:alice@example.com' } }); const b = await r.arrayBuffer(), ac = new AudioContext(), buf = await ac.decodeAudioData(b); const L = CompassDSP.loudness([buf.getChannelData(0)], buf.sampleRate); return { ok: r.ok, dur: buf.duration, lufs: L.lufs }; }, vid);
    ok('the uploaded file is the edit, at -14 LUFS', file.ok && Math.abs(file.dur - 2) < .05 && Math.abs(file.lufs + 14) < .6, file);
    console.log('Split');
    await ev(() => { const c = st.cloud.cols.find(x => x.id === 'c1'), t = st.cloud.tracks.find(x => x.id === 't1'); t.ver = 't1'; return meOpen(c, t); }); await p.waitForFunction(() => !!(ME.el && ME.src), null, { timeout: 15000 });
    await ev(() => { ME.head = 2.5; meAct('addsplit'); }); ok('a split point makes Split into 2 songs', await ev(() => document.getElementById('me-dosplit').textContent === 'Split into 2 songs'));
    const made = await ev(async () => (await meSplit() || []).map(x => x.id)); await sleep(500);
    const order = await ev(() => st.cloud.cols.find(x => x.id === 'c1').tracks), titles = await ev(ids => ids.map(id => (st.cloud.tracks.find(x => x.id === id) || {}).title), made);
    ok('two new songs, right after the song', made.length === 2 && order.join() === ['t1', ...made, 't0'].join(), { order, made });
    ok('named (Part 1) and (Part 2)', titles.join() === 'Harbor (Part 1),Harbor (Part 2)', titles);
    ok('no page errors', !errs.length, errs);
  } catch (e) { fails++; console.log('FAIL threw ' + (e.stack || e.message)); }
  await browser.close(); await mf.dispose(); console.log(fails ? fails + ' failed' : 'all passed'); process.exit(fails ? 1 : 0);
})();
