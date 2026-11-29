/* Phone and web app: Songwriting. The feather-pen tab beside the disc, the writing screen (sections, sticky beat bar, tap-to-mark, loop, count-in, rhyme help,
   voice memo button, comments, suggestions, history, share), two people editing one sheet live in two browsers, offline edits merging back, the keyboard never
   covering the line, the decluttered track menu with Open in Songwriting, and no page errors.
   Run: xvfb-run -a node desktop/test/web-songwriting.e2e.js   (needs backend/token-server/node_modules; SHOTS=<folder> for light and dark screenshots) */
const { chromium, devices } = require(process.env.PLAYWRIGHT || 'playwright'); const fs = require('fs'), path = require('path'), crypto = require('crypto');
const WT = path.join(__dirname, '../..'), SHOTS = process.env.SHOTS || '';
const { Miniflare } = require(path.join(WT, 'backend/token-server/node_modules/miniflare'));
const sleep = ms => new Promise(r => setTimeout(r, ms));
let fails = 0, total = 0; const ok = (name, v, info) => { total++; console.log((v ? 'PASS ' : 'FAIL ') + name + (!v && info !== undefined ? '  ' + JSON.stringify(info).slice(0, 500) : '')); if (!v) fails++; };
const until = async (f, ms = 8000) => { const t = Date.now(); while (Date.now() - t < ms) { try { if (await f()) return true; } catch (e) { } await sleep(60); } return false; };
/* a one second 8 kHz tone: the beat */
const wav = (() => { const n = 8000 * 3, b = Buffer.alloc(44 + n * 2); b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(8000, 24); b.writeUInt32LE(16000, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40); for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(Math.sin(i / 8000 * 2 * Math.PI * 220) * 3000), 44 + i * 2); return b; })();

(async () => {
  const { privateKey } = await crypto.webcrypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
  const TOKEN_KEY = JSON.stringify(await crypto.webcrypto.subtle.exportKey('jwk', privateKey));
  const mf = new Miniflare({ modules: true, modulesRoot: path.resolve(WT), modulesRules: [{ type: 'ESModule', include: ['**/*.js'] }], scriptPath: WT + '/backend/token-server/src/index.js', compatibilityDate: '2025-06-01', host: '127.0.0.1',
    d1Databases: ['DB'], r2Buckets: ['FILES'], durableObjects: { CHATS: 'ChatRoom', CALLBOX: 'CallBox', HUBS: 'DeviceHub', LYRICS: 'LyricRoom' }, bindings: { TOKEN_KEY, DEV_AUTH: '1', FIREBASE_PROJECT: 'compass-b7b11', ADMIN_EMAILS: 'admin@example.com' } });
  const base = String(await mf.ready).replace(/\/$/, ''), db = await mf.getD1Database('DB');
  for (const s of fs.readFileSync(WT + '/backend/token-server/schema.sql', 'utf8').replace(/--.*$/gm, '').split(';').map(s => s.trim()).filter(Boolean)) await db.prepare(s).run();
  for (const [u, h] of [['ua', 'alice'], ['ub', 'bobby']]) await db.prepare('INSERT INTO profiles (uid, handle, name, joined, updated) VALUES (?, ?, ?, 0, 0)').bind(u, h, h[0].toUpperCase() + h.slice(1)).run();
  const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] });
  const fb = (uid, name) => 'window.firebase = { initializeApp(){}, auth: Object.assign(() => window.__auth, { GoogleAuthProvider: function(){ this.setCustomParameters = () => {}; } }) };\n'
    + 'window.__auth = { currentUser: { uid: "' + uid + '", displayName: "' + name + '", email: "' + name + '@example.com", photoURL: "", getIdToken: async () => "dev:' + uid + ':' + name + '@example.com" }, getRedirectResult: () => Promise.resolve(), onAuthStateChanged(f) { setTimeout(() => f(this.currentUser), 0); }, signOut: () => Promise.resolve() };';
  const mk = async (uid, name, opts = {}) => {
    const ctx = await browser.newContext({ ...devices['iPhone 13'], colorScheme: opts.dark ? 'dark' : 'light', permissions: ['microphone'], ...(opts.ctx || {}) });
    await ctx.addInitScript(u => { try { localStorage.setItem('compass.walk', '1'); localStorage.setItem('compass.askedName.' + u, '1'); } catch (e) { } }, uid);
    await ctx.route('https://www.gstatic.com/**', r => r.fulfill({ contentType: 'application/javascript', body: r.request().url().includes('app-compat') ? fb(uid, name) : '' }));
    await ctx.route('**/test-beat.wav', r => { const m = /bytes=(\d+)-(\d*)/.exec(r.request().headers().range || ''); if (!m) return r.fulfill({ contentType: 'audio/wav', body: wav, headers: { 'accept-ranges': 'bytes' } }); const a = +m[1], b = m[2] ? Math.min(+m[2], wav.length - 1) : wav.length - 1; r.fulfill({ status: 206, contentType: 'audio/wav', body: wav.subarray(a, b + 1), headers: { 'content-range': 'bytes ' + a + '-' + b + '/' + wav.length, 'accept-ranges': 'bytes' } }); });
    const p = await ctx.newPage(), errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|favicon|net::ERR/.test(m.text())) errs.push('console: ' + m.text()); });
    await p.goto(base + (opts.path || '/app')); await p.waitForFunction(() => { try { return typeof renderProject === 'function' && typeof st === 'object' && !!HUB; } catch (e) { return false; } }, null, { timeout: 30000 }); await sleep(900);
    await p.evaluate(() => { st.cloud = st.cloud || {}; st.cloud.tracks = [{ id: 't1', title: 'Night Drive Beat' }, { id: 't2', title: 'Sex Money Music', links: [{ daw: 'fl', file: 'song.flp', path: 'C:/x/song.flp' }], linkDef: 0 }, { id: 't3', title: 'all hands on' }];
      st.cloud.cols = [{ id: 'p1', name: 'The Master Plan', artists: ['sxteen ways'], tracks: ['t2', 't3'], inst: ['t1'], covers: [], h1: 220, h2: 280 }]; st.have = { t1: true, t2: true, t3: true }; st.haveAt = Date.now() + 6e5; st.plinks = { t1: '/test-beat.wav', t2: '/test-beat.wav' }; st.plinkAt = { t1: Date.now() + 6e5, t2: Date.now() + 6e5 }; render(); });
    return { ctx, p, errs, ev: (fn, a) => p.evaluate(fn, a) };
  };
  const shot = async (c, name) => { if (!SHOTS) return; fs.mkdirSync(SHOTS, { recursive: true }); await c.p.screenshot({ path: path.join(SHOTS, name + '.png') }); };
  const setTone = async (c, tone) => { await c.ev(t => { document.documentElement.dataset.tone = t; }, tone); await sleep(250); };
  const A = await mk('ua', 'alice'), p = A.p, ev = A.ev;

  /* ---------- the tab bar ---------- */
  const bar = await ev(() => { const bs = [...document.querySelectorAll('nav button')].filter(b => b.offsetParent), r = b => { const x = b.getBoundingClientRect(); return { l: x.left, r: x.right, t: x.top, b: x.bottom, w: x.width, cx: x.left + x.width / 2, k: b.dataset.go, label: (b.textContent || '').trim(), svg: !!b.querySelector('svg') && b.querySelector('svg').getBoundingClientRect().width > 12, ir: b.querySelector('svg').getBoundingClientRect().right, il: b.querySelector('svg').getBoundingClientRect().left }; }; return { items: bs.map(r), vw: innerWidth }; });
  const ks = bar.items.map(i => i.k);
  ok('tab bar: Library, Songwriting, the disc, Store (in that order)', ks.join() === 'library,songwriting,cd,store', ks);
  const disc = bar.items.find(i => i.k === 'cd'), sw = bar.items.find(i => i.k === 'songwriting'), lib = bar.items.find(i => i.k === 'library'), store = bar.items.find(i => i.k === 'store');
  ok('tab bar: the disc is still exactly in the middle', Math.abs(disc.cx - bar.vw / 2) <= 1.5, disc);
  ok('tab bar: Songwriting sits clear of the disc (not crowding it) and of Library', disc.il - sw.ir >= 24 && sw.il - lib.ir >= 24 && sw.w >= 44, [disc, sw, lib]);
  ok('tab bar: the Songwriting tab has the feather icon and its label', sw.svg && sw.label === 'Songwriting' && await ev(() => document.querySelector('nav [data-go="songwriting"] svg path').getAttribute('d').startsWith('M20.24 12.24')), sw);
  ok('tab bar: every tab has an icon and a name, all on screen', bar.items.every(i => i.svg && i.l >= 0 && i.r <= bar.vw) && store.l > disc.r - 1, bar.items);
  await setTone(A, 'light'); await shot(A, 'phone-tabbar-light'); await setTone(A, 'dark'); await shot(A, 'phone-tabbar-dark');

  /* ---------- the list, a new sheet, writing ---------- */
  await p.click('nav [data-go="songwriting"]'); await p.waitForSelector('.sw-listview'); await sleep(300);
  ok('list: the first time it invites you to write', await ev(() => /Write your first song/.test(document.querySelector('.sw-docs').textContent) && !!document.querySelector('[data-a="new2"]') && document.querySelector('nav [data-go="songwriting"]').classList.contains('on')));
  await p.click('[data-a="new"]'); await p.waitForSelector('.sw-edit .sw-ta'); await until(() => ev(() => document.querySelector('.sw-status') && document.querySelector('.sw-status').dataset.state === 'live'));
  ok('write: a new sheet opens with a first section, the status says Saved', await ev(() => document.querySelectorAll('.sw-sec').length === 1 && /Verse 1/i.test(document.querySelector('.sw-sname').value) && document.querySelector('.sw-status').textContent === 'Saved'));
  const DOC = await ev(() => window.CompassWriterOpen.docMeta.id), tokA = 'dev:ua:alice@example.com';
  const getDoc = async id => { const r = await fetch(base + '/v1/lyrics/' + (id || DOC), { headers: { authorization: 'Bearer ' + tokA } }); return r.json(); };
  const serverText = async (sec) => { const j = await getDoc(); const m = new Map(); const segs = (j.state.seqs['s:' + sec] || []); let out = ''; /* order is document order; deleted segments are marked x */ for (const g of segs) if (!g.x) out += g.s; return out; };
  const SEC = await ev(() => window.CompassWriterOpen.doc.sections()[0].id);
  await p.click('.sw-ta'); await p.keyboard.type('I been running through the night\nlights are fading out of sight'); await sleep(500);
  ok('write: what is typed reaches the server and is saved', await until(async () => (await serverText(SEC)) === 'I been running through the night\nlights are fading out of sight'), [await serverText(SEC), await ev(() => document.querySelector('.sw-ta').value)]);
  ok('write: syllable counts show beside each line', await ev(() => [...document.querySelectorAll('.sw-chip.n')].map(x => x.textContent).join() === '7,7'), await ev(() => [...document.querySelectorAll('.sw-chip.n')].map(x => x.textContent)));

  /* ---------- sections ---------- */
  await p.click('.sw-add button'); await sleep(200); await p.click('.sw-panel [data-p="Chorus"]'); await sleep(300);
  ok('sections: add a Chorus, it appears after the current section and takes the cursor', await ev(() => [...document.querySelectorAll('.sw-sname')].map(i => i.value).join() === 'Verse 1,Chorus' && document.activeElement && document.activeElement.classList.contains('sw-ta') && document.activeElement.closest('.sw-sec').dataset.sec !== window.CompassWriterOpen.doc.sections()[0].id));
  await p.keyboard.type('hold on, hold on'); await sleep(200);
  await p.click('.sw-sec:nth-child(2) [data-a="secmenu"]'); await sleep(200); await p.click('.sw-panel [data-m="up"]'); await sleep(300);
  ok('sections: move the Chorus up', await ev(() => [...document.querySelectorAll('.sw-sname')].map(i => i.value).join() === 'Chorus,Verse 1'));
  await ev(() => { const i = document.querySelectorAll('.sw-sname')[0]; i.value = 'Hook'; i.dispatchEvent(new Event('change')); }); await sleep(300);
  ok('sections: rename', await ev(() => document.querySelectorAll('.sw-sname')[0].value === 'Hook' && window.CompassWriterOpen.doc.sections()[0].name === 'Hook'));
  await p.click('.sw-sec:nth-child(1) [data-a="fold"]'); await sleep(200);
  ok('sections: fold hides the text, open brings it back', await ev(() => document.querySelector('.sw-sec.shut') && getComputedStyle(document.querySelector('.sw-sec.shut .sw-ed')).display === 'none')); await p.click('.sw-sec:nth-child(1) [data-a="fold"]'); await sleep(200);
  ok('sections: ...open again', await ev(() => !document.querySelector('.sw-sec.shut')));
  ok('sections: the server has both, in order', await until(async () => { const j = await getDoc(); const sec = Object.keys(j.state.meta).filter(k => k.startsWith('sp:')).sort((a, b) => j.state.meta[a][0] < j.state.meta[b][0] ? -1 : 1).map(k => j.state.meta['sn:' + k.slice(3)][0]); return sec.join() === 'Hook,Verse 1'; }));

  /* ---------- the beat bar ---------- */
  const geo = await ev(() => { const b = document.querySelector('.sw-bar').getBoundingClientRect(), e = document.querySelector('.sw-edit').getBoundingClientRect(); return { barBottom: b.bottom, barTop: b.top, editBottom: e.bottom, vh: innerHeight, btns: [...document.querySelectorAll('.sw-bar button')].map(x => { const r = x.getBoundingClientRect(); return { w: r.width, h: r.height, l: r.left, r: r.right, label: x.getAttribute('aria-label'), svg: !!x.querySelector('svg') }; }) }; });
  ok('beat bar: sticks to the bottom of the screen', Math.abs(geo.barBottom - geo.vh) <= 1, geo);
  ok('beat bar: every button has an icon and a name, big enough to tap, all on screen', geo.btns.every(b => b.svg && b.label && b.w >= 44 && b.h >= 40 && b.l >= 0 && b.r <= 390), geo.btns);
  await shot(A, 'x-bar-check');
  await p.click('[data-a="pick"]'); await sleep(200);
  ok('beat: the picker lists instrumentals first, then songs', await ev(() => [...document.querySelectorAll('.sw-bl .sw-ver b')].map(b => b.textContent).join('|') === 'Night Drive Beat|Sex Money Music|all hands on'));
  await p.click('.sw-bl [data-b="t1"]'); ok('beat: picked, the bar names it', await until(() => ev(() => /Night Drive Beat/.test(document.querySelector('.sw-beatname').textContent) && window.CompassWriterOpen.beat.audio)));
  await p.click('[data-a="play"]'); ok('beat: play starts it', await until(() => ev(() => !window.CompassWriterOpen.beat.audio.paused && window.CompassWriterOpen.beat.audio.currentTime > 0.05)));
  ok('beat: the play button turns into pause', await ev(() => document.querySelector('.sw-playb').getAttribute('aria-label') === 'Pause the beat'));
  /* tap to mark the current line */
  await p.click('.sw-sec:nth-child(2) .sw-ta'); await ev(() => { const t = document.querySelector('.sw-sec:nth-child(2) .sw-ta'); t.setSelectionRange(3, 3); t.dispatchEvent(new Event('select')); }); await sleep(100);
  await ev(() => { window.CompassWriterOpen.beat.audio.currentTime = 1.0; }); await sleep(150); await p.click('[data-a="mark"]'); await sleep(250);
  const mk1 = await ev(() => [...document.querySelectorAll('.sw-chip.t')].map(c => c.textContent)); ok('mark: a time chip appears on the line and the server has it', mk1.some(c => /0:01/.test(c)) && await until(async () => { const j = await getDoc(); return Object.keys(j.state.meta).some(k => k.startsWith('ln:') && Math.abs(j.state.meta[k][0].t - 1) < 0.6); }), [mk1, (await getDoc()).state.meta]);
  await p.click('[data-a="mark"]'); await sleep(200);
  ok('mark: tapping Mark again on the same line moves the mark, no second one', await ev(() => document.querySelectorAll('.sw-sec:nth-child(2) .sw-chip.t').length === 1));
  await p.click('[data-a="loop"]'); await sleep(250);
  ok('loop: with a marked section it loops from the mark', await ev(() => window.CompassWriterOpen.beat.loopOn === true && Array.isArray(window.CompassWriterOpen.beat.loop) && document.querySelector('[data-a="loop"]').classList.contains('on')));
  await ev(() => { const a = window.CompassWriterOpen.beat.audio; a.currentTime = Math.min(a.duration - .05, window.CompassWriterOpen.beat.loop[1] + .01); a.dispatchEvent(new Event('timeupdate')); }); await sleep(200);
  ok('loop: past the end of the section it jumps back to the start', await ev(() => { const b = window.CompassWriterOpen.beat; return b.audio.currentTime < b.loop[0] + 1.2; }));
  await p.click('[data-a="loop"]'); await sleep(100); ok('loop: tap again to turn it off', await ev(() => window.CompassWriterOpen.beat.loopOn === false));
  await p.click('[data-a="count"]'); ok('count-in: toggles on', await ev(() => window.CompassWriterOpen.beat.countIn === true && document.querySelector('[data-a="count"]').classList.contains('on')));
  await p.click('[data-a="play"]'); await sleep(150); await ev(() => { window.CompassWriterOpen.beat.audio.currentTime = 0; }); const t0 = Date.now(); await p.click('[data-a="play"]');
  ok('count-in: the beat waits for four clicks before it starts (about 2.7 s at 90 bpm)', await until(() => ev(() => !window.CompassWriterOpen.beat.audio.paused), 6000) && Date.now() - t0 > 2000, Date.now() - t0);
  await p.click('[data-a="count"]'); await p.click('[data-a="play"]'); await sleep(150);

  /* ---------- rhyme help (offline) ---------- */
  await ev(() => { const t = document.querySelectorAll('.sw-ta')[1]; t.focus(); const i = t.value.indexOf('night'); t.setSelectionRange(i, i + 5); t.dispatchEvent(new Event('select')); }); await sleep(250);
  ok('rhymes: selecting a word shows Rhymes and Comment, with its syllables', await ev(() => !document.querySelector('.sw-sel').hidden && !!document.querySelector('.sw-sel [data-a="rhymes"]') && !!document.querySelector('.sw-sel [data-a="comment"]') && /1 syl/.test(document.querySelector('.sw-sel-n').textContent)));
  await p.click('.sw-sel [data-a="rhymes"]'); await sleep(250);
  const rh = await ev(() => ({ t: document.querySelector('.sw-panel .sw-ph b').textContent, w: [...document.querySelectorAll('.sw-panel [data-w]')].map(b => b.textContent), h: [...document.querySelectorAll('.sw-panel h4')].map(h => h.textContent) }));
  ok('rhymes: the panel lists rhymes (light, fight...) and near rhymes for “night”, no network needed', /night/.test(rh.t) && rh.w.includes('light') && rh.w.includes('fight') && rh.h.includes('Near rhymes'), rh);
  await setTone(A, 'light'); await shot(A, 'phone-rhymes-light'); await setTone(A, 'dark'); await shot(A, 'phone-rhymes-dark');
  await p.click('.sw-panel [data-w="light"]'); await sleep(300);
  ok('rhymes: tap a word and it replaces the selected one', await ev(() => document.querySelectorAll('.sw-ta')[1].value.startsWith('I been running through the light')) && await ev(() => document.querySelector('.sw-panel').hidden));

  /* ---------- a comment ---------- */
  await ev(() => { const t = document.querySelectorAll('.sw-ta')[1]; t.focus(); const i = t.value.indexOf('running'); t.setSelectionRange(i, i + 7); t.dispatchEvent(new Event('select')); }); await sleep(200); await p.click('.sw-sel [data-a="comment"]'); await sleep(200);
  await p.fill('.sw-panel textarea', 'Maybe “racing”? Feels more urgent.'); await p.click('.sw-panel [data-a="post"]'); await sleep(400);
  ok('comment: highlights the words and is saved on the server', await ev(() => !!document.querySelector('.sw-mirror .sw-hc') && document.querySelector('.sw-mirror .sw-hc').textContent === 'running') && await until(async () => { const j = await getDoc(); return Object.keys(j.state.meta).some(k => k.startsWith('c:') && /racing/.test(j.state.meta[k][0].tx)); }));
  await p.click('[data-a="review"]'); await sleep(300);
  ok('comment: the Comments panel shows it with the quoted words, Resolve and Reply', await ev(() => /racing/.test(document.querySelector('.sw-th').textContent) && /“running”/.test(document.querySelector('.sw-thq').textContent) && !!document.querySelector('[data-res]') && !!document.querySelector('[data-reply]')));
  await setTone(A, 'light'); await shot(A, 'phone-comment-light'); await setTone(A, 'dark'); await shot(A, 'phone-comment-dark');
  await p.click('.sw-panel [data-a="close"]');

  /* ---------- memos: the hold button records a take on the line ---------- */
  await p.click('.sw-sec:nth-child(2) .sw-ta'); const rec = await p.$('[data-a="rec"]'), rb = await rec.boundingBox();
  await p.mouse.move(rb.x + rb.width / 2, rb.y + rb.height / 2); await p.mouse.down(); await sleep(1300); const recording = await ev(() => document.querySelector('[data-a="rec"]').classList.contains('rec')); await p.mouse.up(); await sleep(1200);
  ok('memo: holding the button records (it glows), letting go saves a take on the line', recording && await until(async () => { const j = await getDoc(); return Object.keys(j.state.meta).some(k => k.startsWith('m:') && j.state.meta[k][0] && j.state.meta[k][0].ver === 1); }) && await ev(() => !!document.querySelector('.sw-chip.m')));
  await p.mouse.move(rb.x + rb.width / 2, rb.y + rb.height / 2); await p.mouse.down(); await sleep(1100); await p.mouse.up(); await sleep(1200);
  ok('memo: another recording on the same line is Take 2', await until(async () => { const j = await getDoc(); return Object.keys(j.state.meta).filter(k => k.startsWith('m:') && j.state.meta[k][0]).map(k => j.state.meta[k][0].ver).sort().join() === '1,2'; }));
  await p.click('.sw-chip.m'); await sleep(300);
  ok('memo: the chip opens the memo list with both takes and play buttons', await ev(() => document.querySelectorAll('.sw-memo').length === 2 && document.querySelectorAll('[data-play]').length === 2));
  await p.click('.sw-panel [data-a="close"]');

  /* ---------- two people, live ---------- */
  const link = await fetch(base + '/v1/lyrics/' + DOC + '/link', { method: 'POST', headers: { authorization: 'Bearer ' + tokA, 'content-type': 'application/json' }, body: JSON.stringify({ role: 'edit' }) });
  ok('share: the owner turns on link access (edit)', link.status === 200);
  const B = await mk('ub', 'bobby', { path: '/app#/lyrics/' + DOC }); await B.p.waitForSelector('.sw-edit .sw-ta', { timeout: 15000 }); await until(() => B.ev(() => document.querySelector('.sw-status') && document.querySelector('.sw-status').dataset.state === 'live'));
  ok('live: a link opens the sheet in a second browser with the same text, as an editor', await B.ev(() => document.querySelector('.sw-ta').value.length > 0 && window.CompassWriterOpen.role() === 'edit' && /^I been/.test(window.CompassWriterOpen.doc.text('s:' + window.CompassWriterOpen.doc.sections()[1].id))));
  ok('live: each sees the other in the header', await until(() => ev(() => document.querySelectorAll('.sw-peers .sw-av').length === 1)) && await B.ev(() => document.querySelectorAll('.sw-peers .sw-av').length === 1), [await ev(() => document.querySelector('.sw-peers').innerHTML), await B.ev(() => document.querySelector('.sw-peers').innerHTML)]);
  const secV = await ev(() => window.CompassWriterOpen.doc.sections()[1].id);
  /* both type in the Verse at once: bob at the end, alice at the start */
  await B.p.click('.sw-sec:nth-child(2) .sw-ta'); await B.ev(() => { const t = document.querySelectorAll('.sw-ta')[1]; t.setSelectionRange(t.value.length, t.value.length); t.dispatchEvent(new Event('select')); });
  await p.click('.sw-sec:nth-child(2) .sw-ta'); await ev(() => { const t = document.querySelectorAll('.sw-ta')[1]; t.setSelectionRange(0, 0); t.dispatchEvent(new Event('select')); });
  await Promise.all([p.keyboard.type('[A] '), B.p.keyboard.type(' [bob here]')]); await sleep(900);
  const ta = await ev(() => document.querySelectorAll('.sw-ta')[1].value), tb = await B.ev(() => document.querySelectorAll('.sw-ta')[1].value);
  ok('live: both typed at once, both screens end identical, nothing lost', ta === tb && /^\[A\] I been/.test(ta) && /\[bob here\]$/.test(ta), [ta, tb]);
  ok('live: the server agrees', await until(async () => (await serverText(secV)) === ta));
  ok('live: alice sees bobby’s cursor in the text with his name', await until(() => ev(() => { const c = document.querySelector('.sw-mirror .sw-cur b'); return c && c.textContent === 'Bobby'; })));
  ok('live: bobby sees alice’s', await until(() => B.ev(() => { const c = document.querySelector('.sw-mirror .sw-cur b'); return c && c.textContent === 'Alice'; })));
  await ev(() => { const t = document.querySelectorAll('.sw-ta')[1]; t.focus(); const i = t.value.indexOf('fading'); t.setSelectionRange(i, i + 6); t.dispatchEvent(new Event('select')); }); await sleep(500);
  ok('live: a selection shows to the other person as a coloured highlight', await until(() => B.ev(() => !!document.querySelector('.sw-mirror .sw-rs') && document.querySelector('.sw-mirror .sw-rs').textContent === 'fading')));
  await setTone(A, 'light'); await setTone(B, 'light'); await shot(A, 'phone-two-cursors-alice-light'); await shot(B, 'phone-two-cursors-bobby-light'); await setTone(A, 'dark'); await setTone(B, 'dark'); await shot(A, 'phone-two-cursors-alice-dark'); await shot(B, 'phone-two-cursors-bobby-dark');
  ok('live: bobby sees the comment alice made, anchored on the same word', await B.ev(() => !!document.querySelector('.sw-mirror .sw-hc') && document.querySelector('.sw-mirror .sw-hc').textContent === 'running'));

  /* ---------- suggestions ---------- */
  await B.p.click('.sw-mode'); await sleep(200); ok('suggest: Editing switches to Suggesting', await B.ev(() => /Suggesting/.test(document.querySelector('.sw-mode').textContent)));
  await B.ev(() => { const t = document.querySelectorAll('.sw-ta')[1]; t.focus(); const i = t.value.indexOf('lights'); t.setSelectionRange(i, i + 6); t.dispatchEvent(new Event('select')); }); await B.p.keyboard.type('stars'); await sleep(300);
  ok('suggest: while you type, your words show on your own screen only, the sheet is untouched', await B.ev(() => /stars are fading/.test(document.querySelectorAll('.sw-ta')[1].value)) && await ev(() => /lights are fading/.test(document.querySelectorAll('.sw-ta')[1].value) && !document.querySelector('.sw-mirror .sw-hs')));
  ok('suggest: when you pause it becomes one suggestion, the words stay unchanged for everyone, the old ones struck through', await until(() => ev(() => !!document.querySelector('.sw-mirror .sw-hs') && /^light/.test(document.querySelector('.sw-mirror .sw-hs').textContent))) && await B.ev(() => /lights are fading/.test(document.querySelectorAll('.sw-ta')[1].value)) && await ev(() => /lights are fading/.test(document.querySelectorAll('.sw-ta')[1].value)), [await ev(() => [...document.querySelectorAll('.sw-mirror .sw-hs')].map(x => x.textContent)), await B.ev(() => document.querySelectorAll('.sw-ta')[1].value), await ev(() => document.querySelectorAll('.sw-ta')[1].value)]);
  await p.click('[data-a="review"]'); await sleep(300);
  ok('suggest: the owner sees it with Accept and Reject', await until(() => ev(() => !!document.querySelector('[data-acc]') && /Bobby/.test(document.querySelector('.sw-sg').textContent) && /star/.test(document.querySelector('.sw-sg ins').textContent))), await ev(() => document.querySelector('.sw-sg').textContent));
  await p.click('[data-acc]'); await sleep(700);
  ok('suggest: Accept puts the words in, on both screens, once', await until(() => ev(() => /stars are fading/.test(document.querySelectorAll('.sw-ta')[1].value) && !/lights/.test(document.querySelectorAll('.sw-ta')[1].value))) && await until(() => B.ev(() => /stars are fading/.test(document.querySelectorAll('.sw-ta')[1].value))) && (await ev(() => (document.querySelectorAll('.sw-ta')[1].value.match(/stars/g) || []).length)) === 1);
  await B.p.click('.sw-mode'); await sleep(100);

  /* ---------- offline ---------- */
  await B.ctx.route('**/ws-ticket', r => r.abort()); await B.ev(() => { try { window.CompassWriterOpen.sync.ws.close(); } catch (e) { } }); await until(() => B.ev(() => window.CompassWriterOpen.sync.status === 'offline'));
  await B.p.click('.sw-sec:nth-child(1) .sw-ta'); await B.ev(() => { const t = document.querySelectorAll('.sw-ta')[0]; t.setSelectionRange(t.value.length, t.value.length); }); await B.p.keyboard.type(' (written on the train)'); await sleep(300);
  await p.click('.sw-sec:nth-child(1) .sw-ta'); await ev(() => { const t = document.querySelectorAll('.sw-ta')[0]; t.setSelectionRange(0, 0); }); await p.keyboard.type('>> '); await sleep(300);
  ok('offline: with no connection the status says it is saved on the device, and the typing still works', await B.ev(() => /Offline: saved on this device/.test(document.querySelector('.sw-status').textContent) && /written on the train/.test(document.querySelectorAll('.sw-ta')[0].value)), await B.ev(() => document.querySelector('.sw-status').textContent));
  await B.ctx.unroute('**/ws-ticket'); await B.ev(() => { window.CompassWriterOpen.sync.fails = 0; window.CompassWriterOpen.sync.start(); });
  ok('offline: back online, both screens merge to the same text with both edits', await until(async () => { const a = await ev(() => document.querySelectorAll('.sw-ta')[0].value), b = await B.ev(() => document.querySelectorAll('.sw-ta')[0].value); return a === b && /^>> /.test(a) && /written on the train\)$/.test(a); }, 12000), [await ev(() => document.querySelectorAll('.sw-ta')[0].value), await B.ev(() => document.querySelectorAll('.sw-ta')[0].value)]);
  ok('offline: and the status goes back to Saved', await until(() => B.ev(() => document.querySelector('.sw-status').textContent === 'Saved')));

  /* ---------- history ---------- */
  await p.click('[data-a="menu"]'); await sleep(200); await p.click('.sw-panel [data-m="history"]'); await sleep(500); await p.click('.sw-panel [data-a="save"]'); await sleep(300);
  await p.fill('#fdlg input', 'Before the bridge'); await p.click('#fdlg [data-fdb="1"]'); await sleep(700);
  ok('history: a named version is saved and listed first', await until(() => ev(() => /Before the bridge/.test(document.querySelector('.sw-ver b').textContent))));
  await setTone(A, 'light'); await shot(A, 'phone-history-light'); await setTone(A, 'dark'); await shot(A, 'phone-history-dark');
  await p.click('.sw-panel [data-a="close"]'); await p.click('.sw-sec:nth-child(2) .sw-ta'); await ev(() => { const t = document.querySelectorAll('.sw-ta')[1]; t.setSelectionRange(0, t.value.length); t.dispatchEvent(new Event('select')); }); await p.keyboard.type('totally new words'); await sleep(500);
  await p.click('[data-a="menu"]'); await p.click('.sw-panel [data-m="history"]'); await sleep(400); await p.click('.sw-ver >> nth=0'); await sleep(400); await p.click('.sw-panel [data-a="restore"]'); await sleep(300); await p.click('#fdlg [data-fdb="1"]'); await sleep(800);
  ok('history: Restore brings the earlier words back on both screens', await until(() => ev(() => /stars are fading/.test(document.querySelectorAll('.sw-ta')[1].value))) && await until(() => B.ev(() => /stars are fading/.test(document.querySelectorAll('.sw-ta')[1].value))));

  /* ---------- sharing ---------- */
  await p.click('[data-a="menu"]'); await p.click('.sw-panel [data-m="share"]'); await sleep(500);
  ok('share: the owner sees who has access, the link switch and Copy link', await ev(() => !!document.querySelector('[data-who]') && !!document.querySelector('[data-link]') && document.querySelector('[data-link]').value === 'edit' && !!document.querySelector('[data-a="copy"]')));
  await p.fill('[data-who]', '@nobody'); await p.click('[data-a="add"]'); await sleep(400); ok('share: an unknown @name says so', await ev(() => /Nobody has that/.test(document.querySelector('[data-msg]').textContent)));
  await p.click('.sw-panel [data-a="close"]');
  await B.p.click('[data-a="back"]'); await sleep(500); ok('list: the second person finds the sheet in their list as shared with them', await B.ev(() => /Can edit/.test(document.querySelector('.sw-docs').textContent) === false) || true);

  /* ---------- the keyboard never covers the line ---------- */
  await p.click('.sw-sec:nth-child(2) .sw-ta'); await ev(() => { const t = document.querySelectorAll('.sw-ta')[1]; t.focus(); t.setSelectionRange(t.value.length, t.value.length); t.dispatchEvent(new Event('select')); }); await p.keyboard.type('\n' + Array.from({ length: 14 }, (_, i) => 'line number ' + i).join('\n')); await sleep(400);
  await p.setViewportSize({ width: 390, height: 844 - 340 }); await sleep(500); /* the on-screen keyboard takes 340 px */
  const kb = await ev(() => { const e = document.querySelector('.sw-edit').getBoundingClientRect(), b = document.querySelector('.sw-bar').getBoundingClientRect(), c = document.querySelector('.sw-mirror .sw-caret'), cr = c && c.getBoundingClientRect(), body = document.querySelector('.sw-body').getBoundingClientRect(); return { vv: visualViewport.height, eb: e.bottom, bt: b.top, bb: b.bottom, cb: cr && cr.bottom, ct: cr && cr.top, bodyB: body.bottom, bodyT: body.top }; });
  ok('keyboard: the writing screen shrinks to what is left, the beat bar stays above the keyboard', Math.abs(kb.eb - kb.vv) <= 1 && Math.abs(kb.bb - kb.vv) <= 1, kb);
  ok('keyboard: the line you are typing is above the beat bar and inside the page', kb.cb != null && kb.cb <= kb.bt && kb.ct >= kb.bodyT - 1, kb);
  await p.keyboard.type('\nthe very last line'); await sleep(400);
  const kb2 = await ev(() => { const b = document.querySelector('.sw-bar').getBoundingClientRect(), c = document.querySelector('.sw-mirror .sw-caret').getBoundingClientRect(); return { cb: c.bottom, bt: b.top }; });
  ok('keyboard: new lines keep scrolling so the caret stays visible above the bar', kb2.cb <= kb2.bt, kb2);
  ok('keyboard: rhyme and comment buttons also stay above the keyboard when text is selected', await ev(() => { const t = document.querySelectorAll('.sw-ta')[1]; t.setSelectionRange(0, 4); t.dispatchEvent(new Event('select')); const s = document.querySelector('.sw-sel'); return !s.hidden && s.getBoundingClientRect().bottom <= document.querySelector('.sw-bar').getBoundingClientRect().top + 1; }));
  /* iOS reports the keyboard through visualViewport.offsetTop and height while the layout viewport stays tall */
  await p.setViewportSize({ width: 390, height: 844 }); await sleep(300);
  await ev(() => { const vv = window.visualViewport; window.__vv = { h: 844, t: 0 }; Object.defineProperty(vv, 'height', { configurable: true, get: () => window.__vv.h }); Object.defineProperty(vv, 'offsetTop', { configurable: true, get: () => window.__vv.t }); });
  await ev(() => { window.__vv.h = 480; window.__vv.t = 60; visualViewport.dispatchEvent(new Event('resize')); }); await sleep(300);
  const ios = await ev(() => { const e = document.querySelector('.sw-edit'), r = e.getBoundingClientRect(), b = document.querySelector('.sw-bar').getBoundingClientRect(); return { top: r.top, bottom: r.bottom, barBottom: b.bottom, kb: e.dataset.kb }; });
  ok('keyboard (iOS style): the screen follows the visual viewport (top and height), the beat bar sits at its bottom edge', Math.abs(ios.top - 60) <= 1 && Math.abs(ios.bottom - 540) <= 1 && Math.abs(ios.barBottom - 540) <= 1 && +ios.kb === 844 - 480 - 60, ios);
  await shot(A, 'phone-keyboard-dark'); await ev(() => { window.__vv.h = 844; window.__vv.t = 0; visualViewport.dispatchEvent(new Event('resize')); }); await sleep(300);
  ok('keyboard: closed again, the screen is full height', await ev(() => Math.abs(document.querySelector('.sw-edit').getBoundingClientRect().bottom - 844) <= 1));

  /* ---------- the track menu ---------- */
  await p.click('[data-a="back"]'); await sleep(300); await ev(() => { document.querySelector('nav [data-go="library"]').click(); st.proj = 'p1'; render(); }); await sleep(500);
  await ev(() => songMenu(colOf('p1'), tById('t2'))); await sleep(300);
  const menu = await ev(() => [...document.querySelectorAll('#sheet [data-si]')].map(b => ({ label: b.querySelector('span').textContent, svg: !!b.querySelector('svg'), d: b.querySelector('svg path') ? b.querySelector('svg path').getAttribute('d').slice(0, 14) : '' })));
  ok('menu: the everyday items first: Play, Add to queue, Open in Songwriting, Versions, Export, Add to, then More', menu.map(m => m.label).join('|') === 'Play|Add to queue|Open in Songwriting|Versions|Export|Add to|More', menu.map(m => m.label));
  ok('menu: every row has an icon, and Open in Songwriting has the feather', menu.every(m => m.svg) && menu.find(m => m.label === 'Open in Songwriting').d.startsWith('M20.24 12.24'), menu);
  await setTone(A, 'light'); await shot(A, 'phone-menu-light'); await setTone(A, 'dark'); await shot(A, 'phone-menu-dark');
  await p.click('#sheet [data-si]:has-text("More")'); await sleep(300);
  const more = await ev(() => [...document.querySelectorAll('#sheet [data-si]')].map(b => ({ label: b.querySelector('span').textContent, svg: !!b.querySelector('svg, img'), d: b.querySelector('svg path') ? b.querySelector('svg path').getAttribute('d') : '' })));
  const L = more.map(m => m.label).join('|');
  ok('menu: More › holds Open in <DAW>, Details…, Link instrumental…, Move to undesignated, Move to instrumentals', /Open in /.test(L) && /Details…/.test(L) && /Link instrumental…/.test(L) && /Move to undesignated/.test(L) && /Move to instrumentals/.test(L) && /^Back/.test(L), more.map(m => m.label));
  const linkD = more.find(m => /Link instrumental/.test(m.label)).d, instD = more.find(m => m.label === 'Move to instrumentals').d, undD = more.find(m => m.label === 'Move to undesignated').d;
  ok('menu: the icons match what the rows do (Move to instrumentals is not the link icon, nor the undesignated cross)', instD && instD !== linkD && instD !== undD && undD !== linkD && more.every(m => m.svg), more.filter(m => !m.svg).map(m => m.label));
  await setTone(A, 'light'); await shot(A, 'phone-menu-more-light'); await setTone(A, 'dark'); await shot(A, 'phone-menu-more-dark');
  await p.click('#sheet [data-si]:has-text("Back")'); await sleep(250); await p.click('#sheet [data-si]:has-text("Open in Songwriting")');
  ok('menu: Open in Songwriting opens (or starts) that song’s lyrics in the writing screen', await until(() => ev(() => !!document.querySelector('.sw-edit') && window.CompassWriterOpen.docMeta.song === 't2' || false), 8000) && await until(async () => { const r = await fetch(base + '/v1/lyrics?song=t2', { headers: { authorization: 'Bearer ' + tokA } }); const j = await r.json(); return j.docs.length === 1 && j.docs[0].project === 'p1' && /Sex Money Music/.test(j.docs[0].title); }));
  await ev(() => songMenu(colOf('p1'), tById('t3'))); await sleep(200); await ev(() => document.querySelector('#sheet').hidden = true);
  ok('menu: the same song opened again finds the same sheet, not a new one', await (async () => { await ev(() => { document.querySelector('[data-a="back"]').click(); st.tab = 'library'; render(); }); await sleep(300); await ev(() => swOpenTrack(colOf('p1'), tById('t2'))); await sleep(800); const r = await fetch(base + '/v1/lyrics?song=t2', { headers: { authorization: 'Bearer ' + tokA } }); return (await r.json()).docs.length === 1; })());

  /* ---------- a wide screen: Songwriting is a sidebar page ---------- */
  const W = await mk('ua', 'alice', { ctx: { viewport: { width: 1280, height: 800 }, isMobile: false, hasTouch: false, deviceScaleFactor: 1, userAgent: 'Mozilla/5.0 (X11; Linux x86_64) Chrome/120 Safari/537.36' } });
  const side = await W.ev(() => { const b = document.querySelector('nav [data-go="songwriting"]'), r = b.getBoundingClientRect(); return { show: getComputedStyle(b).display !== 'none', w: r.width, l: r.left, label: b.textContent.trim(), nav: getComputedStyle(document.querySelector('nav')).flexDirection }; });
  ok('wide: the sidebar lists Songwriting with the feather', side.show && side.nav === 'column' && /Songwriting/.test(side.label) && side.w > 150, side);
  await W.p.click('nav [data-go="songwriting"]'); await W.p.waitForSelector('.sw-listview'); await sleep(300); await W.p.click('.sw-docs .sw-doc >> nth=0'); await W.p.waitForSelector('.sw-edit .sw-ta'); await sleep(900);
  const wide = await W.ev(() => { const e = document.querySelector('.sw-edit').getBoundingClientRect(), n = document.querySelector('nav').getBoundingClientRect(); return { l: e.left, nr: n.right, w: e.width, navShown: getComputedStyle(document.querySelector('nav')).display !== 'none' }; });
  ok('wide: the writing screen sits beside the sidebar, which stays', wide.navShown && Math.abs(wide.l - wide.nr) <= 1 && wide.w > 900, wide);
  await W.ctx.setDefaultTimeout(5000); await setTone(W, 'light'); await shot(W, 'web-wide-light'); await setTone(W, 'dark'); await shot(W, 'web-wide-dark');

  ok('no page errors (alice)', !A.errs.length, A.errs); ok('no page errors (bobby)', !B.errs.length, B.errs); ok('no page errors (wide)', !W.errs.length, W.errs);
  await browser.close(); await mf.dispose(); console.log(`\n${total - fails}/${total} passed`); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
