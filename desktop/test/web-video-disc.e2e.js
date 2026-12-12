/* Alexis 0.4: the Video Disc on the web (wide and phone-width /app). A project's videos list on their own Video Disc (never among the songs),
   each with a ⋯ menu (Export first, Rename, Link to a track, Unlink); a video plays in a window over the page (never full screen), driven by
   the normal player bar; a song starting closes it; Upload video sends a video to the cloud with its video type and adds it with addVideo.
   Run: CLIP=<a 30 s .webm> xvfb-run -a node desktop/test/web-video-disc.e2e.js   (needs backend/token-server/node_modules; SHOTS=<folder> for screenshots) */
const { chromium, devices } = require(process.env.PLAYWRIGHT || 'playwright'); const fs = require('fs'), path = require('path'), crypto = require('crypto');
const WT = path.join(__dirname, '../..'), SHOTS = process.env.SHOTS || '', MEDIA = path.join(__dirname, 'media'), CLIP = process.env.CLIP || path.join(MEDIA, 'clip.webm');
const { Miniflare } = require(path.join(WT, 'backend/token-server/node_modules/miniflare'));
const sleep = ms => new Promise(r => setTimeout(r, ms));
let fails = 0; const ok = (name, v, info) => { console.log((v ? 'PASS ' : 'FAIL ') + name + (!v && info !== undefined ? '  ' + JSON.stringify(info).slice(0, 500) : '')); if (!v) fails++; };
const LIB = () => ({ app: 'Compass', v: 2, cols: [{ id: 'P1', name: 'Night Drive', artists: ['June'], tracks: ['s1', 's2', 'v1', 'v2'], covers: [], inCloud: true, discs: [{ id: 'D1', name: '' }, { id: 'VD1', name: 'Video Disc', video: true, solo: true }], discOf: { s1: 'D1', s2: 'D1', v1: 'VD1', v2: 'VD1' } }],
  tracks: [{ id: 's1', title: 'Night Song', artist: 'June', dur: 3, status: 'final', versions: [] }, { id: 's2', title: 'Second Song', artist: 'June', dur: 3, status: 'demo', versions: [] },
    { id: 'v1', title: 'Studio cut', video: 1, ext: 'webm', dur: 30, mvFor: 's1', status: 'final', versions: [] }, { id: 'v2', title: 'Live take', video: 1, ext: 'webm', dur: 30, status: 'final', versions: [] }] });

(async () => {
  const { privateKey } = await crypto.webcrypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
  const TOKEN_KEY = JSON.stringify(await crypto.webcrypto.subtle.exportKey('jwk', privateKey));
  const mf = new Miniflare({ modules: true, modulesRoot: path.resolve(WT), modulesRules: [{ type: 'ESModule', include: ['**/*.js'] }], scriptPath: WT + '/backend/token-server/src/index.js', compatibilityDate: '2024-11-01', host: '127.0.0.1', port: 0,
    d1Databases: ['DB'], r2Buckets: ['FILES'], durableObjects: { CHATS: 'ChatRoom', CALLBOX: 'CallBox', HUBS: 'DeviceHub' }, bindings: { TOKEN_KEY, DEV_AUTH: '1', FIREBASE_PROJECT: 'compass-b7b11', ADMIN_EMAILS: 'admin@example.com' } });
  const base = String(await mf.ready).replace(/\/$/, ''), db = await mf.getD1Database('DB'), r2 = await mf.getR2Bucket('FILES');
  for (const s of fs.readFileSync(WT + '/backend/token-server/schema.sql', 'utf8').replace(/--.*$/gm, '').split(';').map(s => s.trim()).filter(Boolean)) await db.prepare(s).run();
  const clip = fs.readFileSync(CLIP), wav = (() => { const sr = 22050, n = sr * 3, b = Buffer.alloc(44 + n * 2); b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(sr, 24); b.writeUInt32LE(sr * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40); for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(Math.sin(i / 8) * 6000), 44 + i * 2); return b; })();
  const AB = b => b.buffer.slice(b.byteOffset, b.byteOffset + b.length), seed = async U => { await r2.put('users/' + U + '/library.json', JSON.stringify(LIB())); for (const k of ['v1', 'v2']) await r2.put('users/' + U + '/files/' + k, AB(clip), { httpMetadata: { contentType: 'video/webm' } }); for (const k of ['s1', 's2']) await r2.put('users/' + U + '/files/' + k, AB(wav), { httpMetadata: { contentType: 'audio/wav' } }); };
  const wideU = l => l === 'wide' ? 'ua' : 'ub', hello = async U => { const H = { Authorization: 'Bearer dev:' + U + ':' + U + '@example.com', 'Content-Type': 'application/json' };
    await mf.dispatchFetch(base + '/v1/me/handle', { method: 'POST', headers: H, body: JSON.stringify({ handle: 'user' + U }) }); await mf.dispatchFetch(base + '/v1/me/profile', { method: 'PUT', headers: H, body: JSON.stringify({ name: 'Alice' }) }); };
  const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const fbOf = U => 'window.firebase = { initializeApp(){}, auth: Object.assign(() => window.__auth, { GoogleAuthProvider: function(){ this.setCustomParameters = () => {}; } }) };\n'
    + 'window.__auth = { currentUser: { uid: "' + U + '", displayName: "alice", email: "' + U + '@example.com", photoURL: "", getIdToken: async () => "dev:' + U + ':' + U + '@example.com" }, getRedirectResult: () => Promise.resolve(), onAuthStateChanged(f) { setTimeout(() => f(this.currentUser), 0); }, signOut: () => Promise.resolve() };';
  try {
    for (const [label, dev] of [['wide', { viewport: { width: 1400, height: 900 } }], ['phone', devices['iPhone 13']]]) {
      console.log('— ' + label); const U = wideU(label); await seed(U); await hello(U);
      const ctx = await browser.newContext({ ...dev, colorScheme: 'dark', acceptDownloads: true });
      await ctx.addInitScript(() => { try { localStorage.setItem('compass.walk', '1'); localStorage.setItem('compass.askedName.ua', '1'); localStorage.setItem('compass.askedName.ub', '1'); } catch (e) { } });
      await ctx.route('https://www.gstatic.com/**', r => r.fulfill({ contentType: 'application/javascript', body: r.request().url().includes('app-compat') ? fbOf(U) : '' }));
      const p = await ctx.newPage(), errs = [], got = [], edits = []; p.on('pageerror', e => errs.push(e.message)); p.on('download', d => got.push(d));
      p.on('request', q => { if (/\/v1\/cloud\/edits$/.test(q.url()) && q.method() === 'POST') try { edits.push(...JSON.parse(q.postData()).ops); } catch (e) { } });
      await p.goto(base + '/app'); await p.waitForFunction(() => { try { return typeof st === 'object' && st.cloud && (st.cloud.cols || []).some(c => c.id === 'P1'); } catch (e) { return false; } }, null, { timeout: 30000 }).catch(async e => { console.log('ERRS', errs, await p.evaluate(() => { try { return JSON.stringify(st.cloud).slice(0, 300) + ' tab=' + st.tab; } catch (x) { return String(x); } })); throw e; }); await sleep(800);
      const ev = (fn, a) => p.evaluate(fn, a);
      await ev(() => { st.tab = 'library'; st.acct = false; openItem({ kind: 'col', id: 'P1' }); }); await sleep(900);
      if (process.env.DBG) { console.log(await ev(() => JSON.stringify({ proj: st.proj, tab: st.tab, html: V.innerHTML.slice(0, 600), err: window.__e }))); await p.screenshot({ path: '/tmp/claude-0/s/421452154752/scratchpad/vdw/dbg.png' }); }
      const wide = label === 'wide', songRow = wide ? '.pw-row[data-tid]' : 'ol.songs li[data-tid]';
      ok('the songs list holds only the songs', await ev(s => [...document.querySelectorAll(s)].map(r => r.dataset.tid).join() === 's1,s2', songRow), await ev(s => [...document.querySelectorAll(s)].map(r => r.dataset.tid), songRow));
      ok('the Video Disc lists both videos, numbered, with their length', await ev(() => { const R = [...document.querySelectorAll('.vd-sec .vd-row[data-vid]')]; return R.length === 2 && R[0].querySelector('.vd-n').textContent === '1' && R[1].querySelector('.vd-n').textContent === '2' && R[0].querySelector('.vd-len').textContent === '0:30'; }));
      ok('the linked video says "Music video · Night Song", the other "Not linked to a track"', await ev(() => { const s = [...document.querySelectorAll('.vd-row[data-vid] .vd-tt small')].map(x => x.textContent); return s[0] === 'Music video · Night Song' && s[1] === 'Not linked to a track'; }));
      ok('every video row has a visible ⋯ key', await ev(() => [...document.querySelectorAll('.vd-row[data-vid] .vd-more')].every(b => b.getBoundingClientRect().width >= 32 && b.querySelector('svg'))));
      ok('the linked song shows "has a video"', await ev(s => !!document.querySelector(s + '[data-tid="s1"] .pw-hasv') && !document.querySelector(s + '[data-tid="s2"] .pw-hasv'), songRow));
      ok('an Upload video key is there', await p.locator('#vdadd').isVisible());
      if (wide) ok('the header counts songs, not videos', await ev(() => /2 songs/.test(document.querySelector('.pw').textContent)));
      /* play */
      await p.click('.vd-row[data-vid="v1"] .vd-tt b'); await p.waitForSelector('#wvwin video', { timeout: 8000 });
      await p.waitForFunction(() => WV.el && WV.el.currentTime > .3, null, { timeout: 10000 }).catch(() => {});
      const geo = await ev(() => { const w = WV.win.getBoundingClientRect(), m = document.querySelector('#mini').getBoundingClientRect(), cs = getComputedStyle(WV.win); return { w: [w.left, w.top, w.right, w.bottom], m: [m.top], ih: innerHeight, iw: innerWidth, bc: cs.borderTopColor, r: cs.borderTopLeftRadius }; });
      ok('the video plays in a window over the page, above the player bar, with a blue edge and round corners', await ev(() => !WV.el.paused && WV.el.currentTime > .3) && geo.w[0] >= 0 && geo.w[2] <= geo.iw && geo.w[3] <= geo.m[0] + 1 && geo.w[3] - geo.w[1] > 150 && geo.bc === 'rgb(61, 111, 209)' && parseFloat(geo.r) >= 12, geo);
      ok('no browser controls, no picture-in-picture', await ev(() => !WV.el.controls && WV.el.disablePictureInPicture && WV.el.hasAttribute('disablepictureinpicture') && /nofullscreen/.test(WV.el.getAttribute('controlslist'))));
      ok('a close X and Export are on the window; the foot says what it is', await ev(() => !!document.querySelector('#wvx svg') && /Export/.test(document.querySelector('#wvex').textContent) && document.querySelector('#wvwin .wv-ft b').textContent === 'Studio cut' && document.querySelector('#wvwin .wv-ft small').textContent === 'Music video for Night Song'));
      ok('the player bar shows the video', await ev(() => { const m = document.querySelector('#mini'); return !m.hidden && m.classList.contains('wv') && m.querySelector('#mt b').textContent === 'Studio cut'; }));
      /* never full screen */
      await p.dblclick('#wvwin video'); await sleep(300); const fs1 = await ev(async () => { let rej = false; try { await WV.el.requestFullscreen(); } catch (e) { rej = true; } return { rej, fs: !!document.fullscreenElement }; });
      await p.keyboard.press('f'); await sleep(200);
      ok('double-click, f and requestFullscreen never go full screen', fs1.rej && !fs1.fs && await ev(() => !document.fullscreenElement), fs1);
      await ev(() => { if (WV.el.paused) WV.el.play(); }); await sleep(200);
      /* the bar drives it */
      await p.click('#mp'); await sleep(250); ok('the bar\'s play key pauses the video', await ev(() => WV.el.paused));
      await p.click('#mp'); await sleep(400); ok('and plays it again', await ev(() => !WV.el.paused));
      await ev(() => { WV.el.pause(); WV.el.currentTime = 5; }); await sleep(200); await p.click('#mn'); await sleep(250);
      ok('forward 10 seconds', await ev(() => Math.abs(WV.el.currentTime - 15) < .6), await ev(() => WV.el.currentTime));
      if (wide) { await p.click('#wvb'); await sleep(250); ok('back 10 seconds', await ev(() => Math.abs(WV.el.currentTime - 5) < .6), await ev(() => WV.el.currentTime)); }
      else { await ev(() => pbAct('prev')); await sleep(200); ok('back 10 seconds', await ev(() => Math.abs(WV.el.currentTime - 5) < .6), await ev(() => WV.el.currentTime)); }
      if (wide) { const b = await p.locator('#mw').boundingBox(); await p.mouse.click(b.x + b.width * .5, b.y + b.height / 2); await sleep(250);
        ok('clicking the bar\'s timeline seeks the video', await ev(() => Math.abs(WV.el.currentTime - 15) < 1.2), await ev(() => WV.el.currentTime));
        await ev(() => { const v = document.querySelector('#mvol'); v.value = '0.3'; v.dispatchEvent(new Event('input')); }); ok('the bar\'s volume sets the video\'s', await ev(() => Math.abs(WV.el.volume - .3) < .01));
        await ev(() => { const v = document.querySelector('#mvol'); v.value = '1'; v.dispatchEvent(new Event('input')); });
        ok('the time on the bar is the video\'s', await ev(() => document.querySelector('#mt1').textContent === '00:30')); }
      { const t0 = await ev(() => WV.el.currentTime); await p.keyboard.press('ArrowRight'); await sleep(200); ok('→ skips 10 seconds', await ev(t0 => Math.abs(WV.el.currentTime - t0 - 10) < .6, t0), await ev(() => WV.el.currentTime)); }
      await ev(() => WV.el.play()); await sleep(300);
      const shot = async n => { if (!SHOTS) return; fs.mkdirSync(SHOTS, { recursive: true }); for (const sk of ['crystal', 'classic']) for (const t of ['light', 'dark']) { await ev(([sk, t]) => { document.documentElement.dataset.skin = sk; document.documentElement.dataset.tone = t; requestAnimationFrame(mwDraw); }, [sk, t]); await sleep(350); await p.screenshot({ path: path.join(SHOTS, 'web-vd-' + label + '-' + n + '-' + sk + '-' + t + '.png') }); } };
      await ev(() => WV.el.pause()); await shot('player'); await ev(() => WV.el.play());
      /* a song starting closes the video; the video pauses a song */
      await ev(() => { A.src = (st.clinks || {}).s1 || ''; }); await ev(async () => { const r = await links(['s1']); A.src = r.s1; try { await A.play(); } catch (e) { } }); await sleep(600);
      ok('a song starting closes the video', await ev(() => !document.querySelector('#wvwin') && !WV.el));
      await p.click('.vd-row[data-vid="v2"] .vd-tt b'); await p.waitForSelector('#wvwin video'); await sleep(400);
      ok('opening a video pauses the song', await ev(() => A.paused && !!WV.el));
      await p.click('#wvx'); await sleep(200); ok('the X closes it and stops it', await ev(() => !document.querySelector('#wvwin') && !WV.el && !document.querySelector('#mini').classList.contains('wv')));
      await p.click('.vd-row[data-vid="v2"] .vd-tt b'); await p.waitForSelector('#wvwin video'); await p.keyboard.press('Escape'); await sleep(200); ok('Esc closes it', await ev(() => !document.querySelector('#wvwin')));
      /* the ⋯ menu */
      await p.click('.vd-row[data-vid="v2"] .vd-more'); await sleep(250);
      const items = await ev(() => [...document.querySelectorAll('#sheet .si span')].map(s => s.firstChild.textContent));
      ok('⋯ opens: Export first, then Rename and Link to a track', items[0] === 'Export' && items.includes('Rename') && items.includes('Link to a track as its music video') && !items.some(x => /^Unlink/.test(x)), items);
      await p.locator('#sheet .si', { hasText: 'Export' }).click(); for (let i = 0; i < 40 && !got.length; i++) await sleep(150);
      ok('Export downloads the original file', got.length === 1 && got[0].suggestedFilename() === 'Live take.webm' && fs.statSync(await got[0].path()).size === clip.length, got.map(d => d.suggestedFilename()));
      if (wide) { await p.click('.vd-row[data-vid="v2"]', { button: 'right' }); await sleep(200); ok('right-click opens the same menu', await ev(() => !document.querySelector('#sheet').hidden && document.querySelector('#sheet .si span').firstChild.textContent === 'Export')); await ev(() => { document.querySelector('#sheet').hidden = true; }); }
      await p.click('.vd-row[data-vid="v2"] .vd-more'); await sleep(200); await p.locator('#sheet .si', { hasText: 'Link to a track' }).click(); await sleep(200);
      ok('Link lists the project\'s songs, noting the one that has a video', await ev(() => { const s = [...document.querySelectorAll('#sheet .si')].map(b => b.textContent); return s.length === 2 && /Night Song/.test(s[0]) && /Has a video/.test(s[0]) && /Second Song/.test(s[1]); }));
      await p.locator('#sheet .si', { hasText: 'Night Song' }).click(); await sleep(300);
      ok('linking makes it the song\'s music video (one per song: the old one is unlinked)', await ev(() => { const T = st.cloud.tracks, v1 = T.find(t => t.id === 'v1'), v2 = T.find(t => t.id === 'v2'); return v2.mvFor === 's1' && !v1.mvFor; }) && await ev(() => [...document.querySelectorAll('.vd-row[data-vid] .vd-tt small')].map(x => x.textContent).join('|') === 'Not linked to a track|Music video · Night Song'));
      await p.click('.vd-row[data-vid="v2"] .vd-more'); await sleep(200); await p.locator('#sheet .si', { hasText: 'Rename' }).click(); await sleep(200);
      await p.keyboard.press('Control+a'); await p.keyboard.type('Live cut'); await p.keyboard.press('Enter'); await sleep(300);
      ok('Rename', await ev(() => st.cloud.tracks.find(t => t.id === 'v2').title === 'Live cut' && document.querySelector('.vd-row[data-vid="v2"] .vd-tt b').textContent === 'Live cut'));
      await p.click('.vd-row[data-vid="v2"] .vd-more'); await sleep(200); await p.locator('#sheet .si', { hasText: 'Unlink from Night Song' }).click(); await sleep(300);
      ok('Unlink', await ev(() => !st.cloud.tracks.find(t => t.id === 'v2').mvFor && !document.querySelector('.pw-hasv')));
      await p.click('.vd-row[data-vid="v1"] .vd-more'); await sleep(200); await p.locator('#sheet .si', { hasText: 'Link to a track' }).click(); await sleep(200); await p.locator('#sheet .si', { hasText: 'Night Song' }).click(); await sleep(300);
      await ev(() => { const r = document.querySelector('[data-tid="s1"]'); r.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 300, clientY: 300 })); }); await sleep(250);
      if (!(await ev(() => !document.querySelector('#sheet').hidden))) { await p.click('[data-tid="s1"] ' + (wide ? '[data-pwmore]' : '[data-pmore]')); await sleep(250); }
      const sm = await ev(() => [...document.querySelectorAll('#sheet .si span')].map(s => s.firstChild.textContent));
      ok('the linked song\'s menu has Play music video', sm.includes('Play music video'), sm);
      if (sm.includes('Play music video')) { await p.locator('#sheet .si', { hasText: 'Play music video' }).click(); await p.waitForSelector('#wvwin video', { timeout: 5000 }).catch(() => {}); ok('and it plays the video', await ev(() => WV.t && WV.t.id === 'v1')); await ev(() => wvClose()); }
      /* uploads */
      const tryPick = async files => { await ev(() => { window.__toasts = []; if (!window.__tw) { window.__tw = 1; new MutationObserver(R => R.forEach(r => r.addedNodes.forEach(n => { if (n.classList && n.classList.contains('toast')) window.__toasts.push(n.textContent); }))).observe(document.body, { childList: true }); } }); await p.setInputFiles('#vdfile', files); await sleep(300); return ev(() => window.__toasts.slice()); };
      let ts = await tryPick([path.join(MEDIA, 'tone-cover.mp3')]);
      ok('a non-video file is turned away with the Video Disc rule', ts.some(t => /Videos can only be added inside a dedicated Video Disc/.test(t)) && await ev(() => !document.querySelector('.vd-up')), ts);
      const n0 = await ev(() => st.cloud.tracks.length);
      ts = await tryPick([CLIP, path.join(MEDIA, 'tone-cover.mp3')]);
      ok('mixed: the audio file is left out, the video goes up with progress', ts.some(t => /wasn’t a video/.test(t)) && await ev(() => !!document.querySelector('.vd-up') || st.cloud.tracks.length > 4), ts);
      await p.waitForFunction(n => st.cloud.tracks.length > n && !document.querySelector('.vd-up'), n0, { timeout: 30000 }).catch(() => {});
      const nv = await ev(() => st.cloud.tracks.find(t => t.video && !/^v[12]$/.test(t.id)));
      ok('the upload lands on the Video Disc as a video with its length and picture', nv && nv.video === 1 && nv.ext === 'webm' && Math.abs(nv.dur - 30) < 1.5 && /^data:image\/jpeg;base64,/.test(nv.vthumb || '') && await ev(id => !!document.querySelector('.vd-row[data-vid="' + id + '"]') && st.cloud.cols[0].discOf[id] === 'VD1', nv && nv.id), nv && { ...nv, vthumb: (nv.vthumb || '').length });
      const o = nv && await r2.head('users/' + U + '/files/' + nv.id);
      ok('the file is in the cloud as video (it counts against your own storage)', o && o.size === clip.length && o.httpMetadata.contentType === 'video/webm', o && o.httpMetadata);
      await sleep(2500);
      ok('the edits went to the server (linkVideo, renameTrack, unlinkVideo, addVideo)', ['linkVideo', 'renameTrack', 'unlinkVideo', 'addVideo'].every(k => edits.some(e => e.op === k)), edits.map(e => e.op));
      const sv = await mf.dispatchFetch(base + '/v1/cloud/edits', { headers: { Authorization: 'Bearer dev:' + U + ':' + U + '@example.com' } }).then(r => r.json());
      ok('the server kept them for the desktop', ['linkVideo', 'unlinkVideo', 'addVideo'].every(k => (sv.ops || []).some(e => e.op === k)), (sv.ops || []).map(e => e.op));
      await shot('list');
      ok('no page errors', !errs.length, errs);
      await ctx.close();
    }
  } finally { await browser.close(); await mf.dispose(); }
  console.log(fails ? `\n${fails} FAIL` : '\n0 FAIL'); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
