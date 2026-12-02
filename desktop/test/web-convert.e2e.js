/* Phone and wide web app: Settings › Convert audio or video. Any audio or video file to MP3, WAV, FLAC, M4A, OGG, Opus or AIFF in the browser,
   with the same converter as the desktop app (desktop/app/lib/ffmpeg-audio.*), served by the worker from R2 (dl/app/lib, as a hotfix publishes it).
   Checks: the dialog and its options, a batch (audio + video) downloads the right files, Cancel, and the light and dark look.
   Run: xvfb-run -a node desktop/test/web-convert.e2e.js   (needs backend/token-server/node_modules; SHOTS=<folder> for screenshots) */
const { chromium, devices } = require(process.env.PLAYWRIGHT || 'playwright'); const fs = require('fs'), path = require('path'), crypto = require('crypto'), os = require('os'), { execFileSync } = require('child_process');
const WT = path.join(__dirname, '../..'), SHOTS = process.env.SHOTS || '', MEDIA = path.join(__dirname, 'media'), LIB = path.join(__dirname, '../app/lib');
const { Miniflare } = require(path.join(WT, 'backend/token-server/node_modules/miniflare'));
const sleep = ms => new Promise(r => setTimeout(r, ms));
let fails = 0; const ok = (name, v, info) => { console.log((v ? 'PASS ' : 'FAIL ') + name + (!v && info !== undefined ? '  ' + JSON.stringify(info).slice(0, 500) : '')); if (!v) fails++; };
let FFPROBE = true; try { execFileSync('ffprobe', ['-version'], { stdio: 'ignore' }); } catch (e) { FFPROBE = false; }
const probe = f => JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration:stream=codec_name,codec_type,sample_rate', '-of', 'json', f]).toString());

(async () => {
  const { privateKey } = await crypto.webcrypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
  const TOKEN_KEY = JSON.stringify(await crypto.webcrypto.subtle.exportKey('jwk', privateKey));
  const mf = new Miniflare({ modules: true, modulesRoot: path.resolve(WT), modulesRules: [{ type: 'ESModule', include: ['**/*.js'] }], scriptPath: WT + '/backend/token-server/src/index.js', compatibilityDate: '2024-11-01', host: '127.0.0.1', port: 0,
    d1Databases: ['DB'], r2Buckets: ['FILES'], durableObjects: { CHATS: 'ChatRoom', CALLBOX: 'CallBox', HUBS: 'DeviceHub' }, bindings: { TOKEN_KEY, DEV_AUTH: '1', FIREBASE_PROJECT: 'compass-b7b11', ADMIN_EMAILS: 'admin@example.com' } });
  const base = String(await mf.ready).replace(/\/$/, ''), db = await mf.getD1Database('DB'), r2 = await mf.getR2Bucket('FILES');
  for (const s of fs.readFileSync(WT + '/backend/token-server/schema.sql', 'utf8').replace(/--.*$/gm, '').split(';').map(s => s.trim()).filter(Boolean)) await db.prepare(s).run();
  for (const f of ['ffmpeg-audio.js', 'ffmpeg-audio.wasm']) { const b = fs.readFileSync(path.join(LIB, f)); await r2.put('dl/app/lib/' + f, b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); }
  const browser = await chromium.launch(), OUT = fs.mkdtempSync(path.join(os.tmpdir(), 'webcv-'));
  const fb = 'window.firebase = { initializeApp(){}, auth: Object.assign(() => window.__auth, { GoogleAuthProvider: function(){ this.setCustomParameters = () => {}; } }) };\n'
    + 'window.__auth = { currentUser: { uid: "ua", displayName: "alice", email: "alice@example.com", photoURL: "", getIdToken: async () => "dev:ua:alice@example.com" }, getRedirectResult: () => Promise.resolve(), onAuthStateChanged(f) { setTimeout(() => f(this.currentUser), 0); }, signOut: () => Promise.resolve() };';
  try {
    for (const [label, dev] of [['phone', devices['iPhone 13']], ['wide', { viewport: { width: 1400, height: 900 } }]]) {
      console.log('— ' + label);
      const ctx = await browser.newContext({ ...dev, colorScheme: 'dark', acceptDownloads: true });
      await ctx.addInitScript(() => { try { localStorage.setItem('compass.walk', '1'); localStorage.setItem('compass.askedName.ua', '1'); } catch (e) { } });
      await ctx.route('https://www.gstatic.com/**', r => r.fulfill({ contentType: 'application/javascript', body: r.request().url().includes('app-compat') ? fb : '' }));
      const p = await ctx.newPage(), errs = [], got = []; p.on('pageerror', e => errs.push(e.message)); p.on('download', d => got.push(d));
      await p.goto(base + '/app'); await p.waitForFunction(() => { try { return typeof settingsSheet === 'function' && typeof st === 'object'; } catch (e) { return false; } }, null, { timeout: 30000 }); await sleep(1500);
      const ev = (fn, a) => p.evaluate(fn, a);
      const shot = async n => { if (!SHOTS) return; fs.mkdirSync(SHOTS, { recursive: true }); for (const t of ['dark', 'light']) { await ev(t => { localStorage.setItem('tone', t); applyTheme(); }, t); await sleep(300); await p.screenshot({ path: path.join(SHOTS, 'web-convert-' + label + '-' + n + '-' + t + '.png') }); } };
      await ev(() => settingsSheet()); await sleep(300);
      const row = p.locator('#sheet .si', { hasText: 'Convert audio or video' });
      ok('Settings has Convert audio or video', await row.count() === 1);
      await row.click(); await sleep(300);
      ok('the Convert dialog opens with Format and Quality', await ev(() => !!document.querySelector('#fdlg .cvw') && [...document.querySelectorAll('#cvw-fmt option')].map(o => o.value).join() === 'mp3,wav,flac,m4a,ogg,opus,aiff'));
      await p.selectOption('#cvw-fmt', 'flac'); await sleep(100);
      ok('FLAC quality: 16 or 24-bit, 44.1 or 48 kHz', await ev(() => [...document.querySelectorAll('#cvw-q option')].map(o => o.value).join() === '16-44,16-48,24-44,24-48'));
      await p.selectOption('#cvw-q', '24-48');
      const [fc] = await Promise.all([p.waitForEvent('filechooser'), p.click('[data-cvw="pick"]')]);
      await fc.setFiles([path.join(MEDIA, 'clip.mp4'), path.join(MEDIA, 'tone.wma'), path.join(MEDIA, 'tone-cover.mp3')]); await sleep(200);
      ok('three files are listed', await ev(() => document.querySelectorAll('#fdlg .cvw-f').length === 3 && /3 files/.test(document.querySelector('#cvw-n').textContent)));
      await shot('picked');
      const t0 = Date.now(); await p.click('[data-cvw="go"]');
      for (let i = 0; i < 300 && (await ev(() => CVW.busy) || got.length < 3); i++) await sleep(200);
      ok(`three FLAC files download (${Date.now() - t0} ms, the converter loaded from the server)`, got.length === 3 && got.every(d => /\.flac$/.test(d.suggestedFilename())), got.map(d => d.suggestedFilename()));
      for (const d of got) { const f = path.join(OUT, label + '-' + d.suggestedFilename()); await d.saveAs(f); const b = fs.readFileSync(f);
        if (FFPROBE) { const pr = probe(f), a = pr.streams.find(s => s.codec_type === 'audio'); ok('   ' + d.suggestedFilename() + ': flac, 48000 Hz, ' + (+pr.format.duration).toFixed(2) + ' s', b.slice(0, 4).toString() === 'fLaC' && a.codec_name === 'flac' && +a.sample_rate === 48000 && Math.abs(+pr.format.duration - (/clip/.test(f) ? 4 : 3)) < .25, pr); }
        else ok('   ' + d.suggestedFilename() + ' is a FLAC file', b.slice(0, 4).toString() === 'fLaC'); }
      ok('each file shows Done with a Save button', await ev(() => [...document.querySelectorAll('#fdlg .cvw-f')].every(r => /Done/.test(r.textContent) && r.querySelector('[data-cvws]'))));
      await shot('done');
      /* Cancel: a long WAV made here, stopped mid-way */
      await ev(() => { const sr = 48000, n = sr * 240, b = new DataView(new ArrayBuffer(44 + n * 4)), w = (o, s) => [...s].forEach((c, i) => b.setUint8(o + i, c.charCodeAt(0))); w(0, 'RIFF'); b.setUint32(4, 36 + n * 4, true); w(8, 'WAVEfmt '); b.setUint32(16, 16, true); b.setUint16(20, 1, true); b.setUint16(22, 2, true); b.setUint32(24, sr, true); b.setUint32(28, sr * 4, true); b.setUint16(32, 4, true); b.setUint16(34, 16, true); w(36, 'data'); b.setUint32(40, n * 4, true); for (let i = 0; i < n; i++) b.setInt16(44 + i * 4, Math.round(Math.sin(i / 48) * 8000), true);
        CVW.files = [{ file: new File([b.buffer], 'long.wav') }, { file: new File([b.buffer], 'long2.wav') }]; cvwPaint(); });
      await p.selectOption('#cvw-fmt', 'mp3'); const n0 = got.length; await p.click('[data-cvw="go"]'); await sleep(1500);
      ok('while converting, the button says Cancel and the file shows how far along it is', await ev(() => document.querySelector('[data-cvw="x"]').textContent === 'Cancel' && /^[1-9][0-9]*%$/.test(document.querySelector('#fdlg .cvw-f span').textContent)));
      await shot('running');
      await p.click('[data-cvw="x"]'); await sleep(500);
      ok('Cancel stops it and nothing downloads', await ev(() => !CVW.busy && !CVW.w) && got.length === n0);
      await p.click('[data-cvw="x"]'); await sleep(200);
      ok('Close closes the dialog', await ev(() => document.querySelector('#fdlg').hidden));
      /* Add tracks › Convert and add (owner): phones get Convert inside Add tracks; the converted file goes into the project, not downloads */
      if (label === 'phone') {
        await ev(() => { st.cloud = st.cloud || {}; st.cloud.tracks = [{ id: 't1', title: 'Intro' }]; st.cloud.cols = [{ id: 'p1', name: 'Night Drive', artists: ['June'], tracks: ['t1'], covers: [] }]; window.__add = []; edAddFiles = (c, files, disc, inst) => window.__add.push({ c: c.id, names: [...files].map(f => f.name), disc: disc || null, inst: !!inst }); });
        await ev(() => { st.tab = 'library'; st.proj = 'p1'; render(); }); await sleep(400);
        ok('phone: the project page has an Add tracks button', await ev(() => !!document.querySelector('#pmadd')));
        await p.click('#pmadd'); await sleep(300);
        ok('phone: Add tracks offers Choose audio files and Convert audio or video and add', await ev(() => [...document.querySelectorAll('#sheet .si')].map(r => r.textContent.trim()).join('|') === 'Choose audio files|Convert audio or video and add'), await ev(() => [...document.querySelectorAll('#sheet .si')].map(r => r.textContent.trim())));
        await p.locator('#sheet .si', { hasText: 'Convert audio or video and add' }).click(); await sleep(300);
        ok('phone: the dialog says Convert and add, naming the project', await ev(() => document.querySelector('#cvwh').textContent === 'Convert and add' && /Night Drive/.test(document.querySelector('#fdlg .cvw p').textContent)));
        await p.selectOption('#cvw-fmt', 'mp3'); const n1 = got.length;
        const [fc2] = await Promise.all([p.waitForEvent('filechooser'), p.click('[data-cvw="pick"]')]); await fc2.setFiles([path.join(MEDIA, 'clip.mp4')]); await sleep(200);
        await p.click('[data-cvw="go"]'); for (let i = 0; i < 200 && (await ev(() => CVW.busy)); i++) { if (await ev(() => !CVW.busy && window.__add.length)) break; await sleep(200); }
        ok('phone: the converted MP3 goes into the project Instrumentals (the default), nothing downloads', await ev(() => window.__add.length === 1 && window.__add[0].c === 'p1' && window.__add[0].names[0] === 'clip.mp3' && window.__add[0].inst) && got.length === n1, await ev(() => window.__add));
        await p.selectOption('#cvw-place', 'tracks'); await p.click('[data-cvw="x"]'); await sleep(200); await ev(() => cvwOpen({ c: colOf('p1') })); await sleep(200);
        ok('phone: Put it in remembers The tracklist next time', await ev(() => document.querySelector('#cvw-place').value === 'tracks'));
        await ev(() => { CVW.files = [{ file: new File([new Uint8Array(10)], 'x.wav') }]; }); 
        await ev(() => localStorage.setItem('cvPlace', 'inst'));
        await shot('addconv'); await p.click('[data-cvw="x"]'); await sleep(200);
        await ev(() => cvwOpen()); await sleep(200);
        ok('phone: Settings › Convert is plain Convert again afterwards', await ev(() => document.querySelector('#cvwh').textContent === 'Convert'));
        await p.click('[data-cvw="x"]'); await sleep(200);
      } else {
        await ev(() => { st.cloud = st.cloud || {}; st.cloud.tracks = []; st.cloud.cols = [{ id: 'p1', name: 'Night Drive', artists: ['June'], tracks: [], covers: [] }]; }); 
        ok('wide: Add tracks still picks files straight away (Convert has its own place)', await ev(() => { let picked = false; const o = HTMLInputElement.prototype.click; HTMLInputElement.prototype.click = function () { if (this.type === 'file') picked = true; }; try { addTracksPick(colOf('p1')); } finally { HTMLInputElement.prototype.click = o; } return picked && document.querySelector('#sheet').hidden !== false; }));
      }
      ok('no page errors', !errs.length, errs);
      await ctx.close();
    }
  } catch (e) { fails++; console.log('FAIL ' + (e.stack || e)); }
  finally { await browser.close(); await mf.dispose(); fs.rmSync(OUT, { recursive: true, force: true }); }
  console.log(fails ? fails + ' failed' : 'all passed'); process.exit(fails ? 1 : 0);
})();
