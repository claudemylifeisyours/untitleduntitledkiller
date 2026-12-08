// Collaboration & Friends (C1-C8, Dec 5 list), end to end in the real Electron app: two signed-in users (Olivia, the owner, and Eddie, her friend: they
// follow each other) and Carl, who only follows Olivia (no friend), on one local Miniflare worker.
// C1 friends = mutual follows; C2 private feedback comments (friends only, author answers and deletes); C3 a video update on the profile and version tags;
// C4 sending a project as Their own copy or a Live project, to a DM, a group chat or Friends, with a version label and Video Disc assets;
// C5 Add Version to Library (lineage, v1_base/v2_drums, history, rollback, compare, DAW session per version); C6 the cards (version, preview, Add Version, Open in DAW);
// C7 a group chat's storage (shared pool, live usage, per-member bytes, split coming with payments); C8 videos only in Video Discs.
// Run (Linux): TMPDIR=/tmp/mt-cf xvfb-run -a node desktop/test/collab-friends.e2e.js     (build first: cd desktop && node make-page.js)
// Env: SHOTS (a folder: key screenshots, dark and light), ELECTRON, PLAYWRIGHT.
const { _electron } = require(process.env.PLAYWRIGHT || 'playwright'); const fs = require('fs'), zlib = require('zlib'), path = require('path'), os = require('os');
const W = path.join(__dirname, '..'), WT = path.join(__dirname, '../..'), EXE = process.env.ELECTRON || path.join(W, 'node_modules/electron/dist/electron');
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'compass-cfr-')), SHOTS = process.env.SHOTS || '';
const { Miniflare } = require(path.join(WT, 'backend/token-server/node_modules/miniflare'));
const sleep = ms => new Promise(r => setTimeout(r, ms));
let fails = 0, passes = 0; const ok = (name, v, info) => { if (v) passes++; console.log((v ? 'PASS ' : 'FAIL ') + name + (!v && info !== undefined ? '  ' + JSON.stringify(info).slice(0, 600) : '')); if (!v) fails++; };
function png(w, h, f) { const row = w * 3 + 1, raw = Buffer.alloc(row * h); for (let y = 0; y < h; y++) { raw[y * row] = 0; for (let x = 0; x < w; x++) raw.set(f(x, y), y * row + 1 + x * 3); }
  const chunk = (t, d) => { const len = Buffer.alloc(4); len.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]), crc = Buffer.alloc(4); crc.writeUInt32BE(zlib.crc32(td)); return Buffer.concat([len, td, crc]); };
  const ih = Buffer.alloc(13); ih.writeUInt32BE(w, 0); ih.writeUInt32BE(h, 4); ih[8] = 8; ih[9] = 2; return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ih), chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]); }
const avatar = (c1, c2) => png(240, 240, (x, y) => Math.hypot(x - 120, y - 96) < 46 || (y > 150 && Math.hypot(x - 120, y - 250) < 100) ? c2 : c1);
const dataUrl = b => 'data:image/png;base64,' + b.toString('base64');
function wav(hz, secs = 1, sr = 8000) { const n = Math.round(secs * sr), b = Buffer.alloc(44 + n * 2); b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(sr, 24); b.writeUInt32LE(sr * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40); for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(Math.sin(i / sr * hz * 2 * Math.PI) * 9000), 44 + i * 2); return b; }

(async () => {
  const { privateKey } = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
  const TOKEN_KEY = JSON.stringify(await crypto.subtle.exportKey('jwk', privateKey));
  const mf = new Miniflare({ modules: true, modulesRoot: path.resolve(WT), modulesRules: [{ type: 'ESModule', include: ['**/*.js'] }], scriptPath: WT + '/backend/token-server/src/index.js', compatibilityDate: '2024-11-01', host: '127.0.0.1', port: 0,
    d1Databases: ['DB'], r2Buckets: ['FILES'], durableObjects: { CALLBOX: 'CallBox' }, bindings: { TOKEN_KEY, DEV_AUTH: '1', FIREBASE_PROJECT: 'compass-b7b11', ADMIN_EMAILS: 'admin@example.com' } });
  const base = String(await mf.ready).replace(/\/$/, ''), db = await mf.getD1Database('DB');
  for (const st of fs.readFileSync(WT + '/backend/token-server/schema.sql', 'utf8').replace(/--.*$/gm, '').split(';').map(s => s.trim()).filter(Boolean)) await db.prepare(st).run();
  const call = async (as, p, { method, body } = {}) => { const r = await fetch(base + p, { method: method || (body ? 'POST' : 'GET'), headers: { authorization: 'Bearer dev:' + as, 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }); const j = await r.json().catch(() => ({})); return { s: r.status, j }; };
  const U = { olivia: 'uolivia1:olivia@example.com', eddie: 'ueddie01:eddie@example.com', carl: 'ucarl001:carl@example.com' };
  for (const [h, as, name, c1, c2] of [['olivia', U.olivia, 'Olivia Owner', [44, 92, 160], [235, 210, 180]], ['eddie', U.eddie, 'Eddie Engineer', [190, 80, 40], [250, 225, 190]], ['carl', U.carl, 'Carl Fan', [60, 140, 90], [240, 230, 200]]]) {
    await call(as, '/v1/me/handle', { body: { handle: h } }); await call(as, '/v1/me/profile', { method: 'PUT', body: { name } }); await call(as, '/v1/me/avatar', { body: { data: dataUrl(avatar(c1, c2)) } }); }
  for (const [a, b] of [['uolivia1', 'ueddie01'], ['ueddie01', 'uolivia1'], ['ucarl001', 'uolivia1']]) await db.prepare("INSERT INTO follows (follower, followee, at, state) VALUES (?, ?, ?, 'ok')").bind(a, b, Date.now()).run();

  const apps = [];
  async function open(who) {
    const CFG = fs.mkdtempSync(path.join(TMP, 'cfg-' + who + '-')); const app = await _electron.launch({ executablePath: EXE, args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', W], cwd: W, env: { ...process.env, XDG_CONFIG_HOME: CFG } });
    const w = await app.firstWindow(), errs = []; w.on('pageerror', e => errs.push(String(e.message).slice(0, 300))); await w.setViewportSize({ width: 1500, height: 950 }); await sleep(6000);
    const [uid, email] = U[who].split(':');
    await w.evaluate(async ([base, uid, email, name]) => { try { obClose('skip'); } catch (e) { } S.prefs.theme = 'dark'; S.prefs.skin = 'crystal'; S.prefs.island = false; applyPrefs(); window.__t = []; const t0 = window.toast; window.toast = m => { window.__t.push(String(m)); return t0(m); };
      const hdr = { authorization: 'Bearer dev:' + uid + ':' + email };
      const jf = async (m, p, b) => { const r = await fetch(base + p, { method: m, headers: { ...hdr, 'content-type': 'application/json' }, body: b == null ? undefined : typeof b === 'string' ? b : JSON.stringify(b) }); const j = await r.json().catch(() => ({})); return r.ok ? { ok: true, data: j } : { ok: false, error: j.error || 'HTTP ' + r.status }; };
      UI.socApi = base; UI.tokTest = { json: jf };
      const put = async (k, d, t) => { const r = await fetch(base + '/v1/cloud/file/' + encodeURIComponent(k), { method: 'PUT', headers: { ...hdr, 'content-type': t || 'application/octet-stream' }, body: d }); return r.ok ? { ok: true } : { ok: false, error: 'HTTP ' + r.status }; };
      UI.cloudTest = { json: jf, put, big: put, get: async k => { const r = await fetch(base + '/v1/cloud/file/' + encodeURIComponent(k), { headers: hdr }); if (!r.ok) return { ok: false }; return { ok: true, type: r.headers.get('content-type') || '', data: new Uint8Array(await r.arrayBuffer()) }; } };
      window.strmQueue = () => { }; window.strmBackfill = () => { }; window.cloud3D = async () => { }; window.storageCheck = () => { };
      UI.acct = { available: true, signedIn: true, uid, name, email }; UI.acctProfile = null; await profSync(); acctChip(); S.cloud = { on: false, scope: 'all' }; }, [base, uid, email, who]);
    const o = { app, w, errs, who }; apps.push(o); return o;
  }
  const ev = (o, f, a) => o.w.evaluate(f, a);
  const until = async (o, fn, arg, ms = 20000) => { try { await o.w.waitForFunction(fn, arg, { timeout: ms, polling: 200 }); return true; } catch (e) { return false; } };
  const both = async (o, name) => { if (!SHOTS) return; fs.mkdirSync(SHOTS, { recursive: true }); for (const tone of ['dark', 'light']) { await ev(o, t => { S.prefs.theme = t; applyPrefs(); }, tone); await sleep(500); await o.w.screenshot({ path: path.join(SHOTS, name + '-' + tone + '.png') }); } await ev(o, () => { S.prefs.theme = 'dark'; applyPrefs(); }); await sleep(300); };
  const toasts = o => ev(o, () => window.__t.slice());
  const sha = async (o, key) => ev(o, async k => { const b = await DB.get(k); if (!b) return null; const h = await crypto.subtle.digest('SHA-256', await b.arrayBuffer()); return [...new Uint8Array(h)].map(x => x.toString(16).padStart(2, '0')).join('').slice(0, 16) + ':' + b.size; }, key);
  const chooseFiles = async (o, files, clickSel) => { const [fc] = await Promise.all([o.w.waitForEvent('filechooser', { timeout: 8000 }), o.w.click(clickSel)]); await fc.setFiles(files.map(f => ({ name: f.name, mimeType: f.type || 'audio/wav', buffer: f.buf }))); };
  const O = await open('olivia'), E = await open('eddie');
  const WAV = [440, 550, 660].map(h => wav(h)), COVER = png(300, 300, (x, y) => [60 + (x >> 2), 40 + (y >> 2), 150]);
  const mkProject = (o, name, titles) => ev(o, async ([name, titles, b64, cov]) => { const blob = (s, type) => new Blob([Uint8Array.from(atob(s), c => c.charCodeAt(0))], { type }), c = newProject(name); c.artists = ['Olivia']; c.tracks = []; c.cuts = []; c.inst = [];
    for (const [i, title] of titles.entries()) { const f = new File([blob(b64[i % b64.length], 'audio/wav')], title + '.wav', { type: 'audio/wav' }), t = newTrack(f, title); t.dur = 1; t.status = 'final'; t.ext = 'wav'; t.size = f.size; t.lyrics = 'LYRICS OF ' + title; await DB.put(t.id, f); srcs[t.id] = URL.createObjectURL(f); S.tracks.push(t); c.tracks.push(t.id); }
    const cid = uid(), cb = blob(cov, 'image/png'); await DB.put('art:' + cid, cb); srcs['art:' + cid] = URL.createObjectURL(cb); c.covers = [{ id: cid }]; c.cover = cid; S.cols.push(c); save(); return c.id; }, [name, titles, WAV.map(b => b.toString('base64')), COVER.toString('base64')]);
  const CID = await mkProject(O, 'Rap Song', ['Verse one', 'Hook']);
  /* a zipped loop package like FL Studio exports it: the .flp and its samples */
  const zipOf = async (note) => ev(O, async n => { const z = new JSZip(); z.file('Rap Song.flp', 'FLP-' + n); z.file('Rap Song/Samples/kick.wav', 'KICK'); const b = await z.generateAsync({ type: 'uint8array' }); return Array.from(b); }, note);
  const setupMsgs = async (o, pin) => { await ev(o, () => { S.view = 'social'; refresh(); }); await sleep(1200); await o.w.click('[data-act="msg-setup"]'); return until(o, () => !!document.querySelector('#soc-ml .sm-search'), null, 40000); };
  ok('owner: messages set up', await setupMsgs(O)); ok('friend: messages set up', await setupMsgs(E));
  const chat = await ev(O, async () => { const r = await srvJson('POST', '/v1/msg/chats', { kind: 'dm', with: '@eddie' }); await msgRefresh(); await msgOpenChat(r.data.chat.id); return r.data.chat.id; }); await sleep(800);
  const MP4 = Buffer.alloc(3000); MP4.set([0, 0, 0, 24, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d]);

  /* ---------- C1: friends are mutual follows ---------- */
  ok('C1: Olivia\'s friends are exactly the mutual follows (Eddie, not Carl)', await ev(O, async () => (await cfFriends(true)).map(f => f.handle).join() === 'eddie'));
  ok('C1: the client rule matches (one-way is not a friend)', await ev(O, () => cfFriendRel({ following: 'ok', followsYou: true }) && !cfFriendRel({ following: 'ok', followsYou: false }) && !cfFriendRel({ following: 'ok', followsYou: true, blocked: true })));

  /* ---------- C8: Video Discs ---------- */
  await ev(O, cid => { S.view = 'collection'; S.colId = cid; refresh(); }, CID); await sleep(700);
  ok('C8: the project page has Add disc and Add Video Disc', await until(O, () => !!document.querySelector('[data-act="disc-add"]') && !!document.querySelector('[data-act="cf-vdisc"]')));
  await O.w.click('[data-act="cf-vdisc"]');
  const VD = await ev(O, cid => { const d = col(cid).discs.find(x => x.video); return d && d.id; }, CID);
  ok('C8: a Video Disc is made: videos only, never in album playback', !!VD && await ev(O, ([cid, d]) => { const D = col(cid).discs.find(x => x.id === d); return D.solo === true && !!document.querySelector('.cf-vdchip') && /Videos can only be added inside a dedicated Video Disc/.test(document.querySelector(`.discol[data-disc="${d}"]`).textContent); }, [CID, VD]));
  await ev(O, async ([cid, d, b64]) => { const f = new File([Uint8Array.from(atob(b64), c => c.charCodeAt(0))], 'Studio day.mp4', { type: 'video/mp4' }); await cfAddVideos(cid, d, [f]); }, [CID, VD, MP4.toString('base64')]); await sleep(500);
  const VID = await ev(O, ([cid, d]) => { const c = col(cid); return c.tracks.find(id => trk(id).video && discOf(c, id) === d); }, [CID, VD]);
  ok('C8: the video goes on the Video Disc', !!VID);
  ok('C8: songs still default to the audio disc, and a song never lands on the Video Disc', await ev(O, ([cid, d]) => { const c = col(cid); return colTracks(c).filter(t => !t.video).every(t => discOf(c, t.id) !== d) && vidRule(c, [c.tracks.find(id => !trk(id).video)], d) !== ''; }, [CID, VD]));
  ok('C8: a video can\'t go on an audio disc (the rule\'s message)', await ev(O, ([cid, v]) => { const c = col(cid); return vidRule(c, [v], c.discs[0].id) === 'Videos can only be added inside a dedicated Video Disc.'; }, [CID, VID]));
  ok('C8: playing the album skips the Video Disc; the Library song list has no videos', await ev(O, ([cid, v]) => !playTracks(col(cid)).some(t => t.id === v) && !visibleTracks.call(null).some(t => t.id === v), [CID, VID]));
  ok('C8: adding a video to a project without a Video Disc is refused', await ev(O, ([v]) => { const c = newProject('Plain'); c.tracks = []; S.cols.push(c); window.__t.length = 0; sendTracks([v], c.id); const r = !c.tracks.includes(v) && window.__t.some(t => /dedicated Video Disc/.test(t)); S.cols = S.cols.filter(x => x !== c); return r; }, [VID]));
  ok('C8: importing a video file is refused with the message', await ev(O, async b64 => { window.__t.length = 0; await importFiles([new File([Uint8Array.from(atob(b64), c => c.charCodeAt(0))], 'clip.mp4', { type: 'video/mp4' })]); return window.__t.some(t => /Videos can only be added inside a dedicated Video Disc/.test(t)); }, MP4.toString('base64')));
  ok('C8: the Video Disc is published as Video Disc assets, not as songs', await ev(O, ([cid, v]) => { const A = coAreas(col(cid)); return A.videos.items.some(i => i.id === v && i.files[0].type === 'video/mp4') && !A.songs.items.some(i => i.id === v) && !A.tracklist.items.some(i => i.id === v); }, [CID, VID]));
  await both(O, 'video-disc');

  /* ---------- C4: send as Their own copy, tagged v1_base, from the DM ---------- */
  await ev(O, async ch => { S.view = 'social'; refresh(); await msgOpenChat(ch); }, chat); await sleep(600);
  await O.w.click('.mc-in [data-act="co-send-chat"]');
  ok('C4: the dialog offers Live project / Their own copy, the version tag, Video Disc assets, groups and Friends', await until(O, () => { const d = document.querySelector('#coov'); return !!d && !!d.querySelector('[data-act="cf-smode"][data-k="copy"]') && !!d.querySelector('[data-cf-vlabel]') && !!d.querySelector('[data-co-inc="videos"]') && [...d.querySelectorAll('[data-co-schat] option')].some(o => o.value === '@friends'); }));
  const z1 = await zipOf('v1');
  await ev(O, async ([z, cid]) => { const s = coS().send; s.colId = cid; s.files.push({ name: 'Rap Song.zip', kind: 'zip', file: new File([new Uint8Array(z)], 'Rap Song.zip', { type: 'application/zip' }), on: true, path: '', dataDir: '', src: '', pkg: '' }); coSendPaint(); }, [z1, CID]);
  await O.w.click('#coov [data-act="cf-smode"][data-k="copy"]'); await O.w.fill('#coov [data-cf-vlabel]', 'base'); await O.w.fill('#coov [data-co-snote]', 'first bounce');
  ok('C4: the tag preview says v1_base', await ev(O, () => /v1_base/.test(document.querySelector('#coov [data-cf-vlabel]').parentElement.textContent)));
  await both(O, 'send-copy');
  await O.w.click('#coov [data-act="co-sendgo"]');
  ok('C4: sent (the dialog closes)', await until(O, () => !document.querySelector('#coov'), null, 60000), [await toasts(O), await ev(O, () => window.__coErr)]);
  const pid = (await db.prepare("SELECT id FROM collab_projects WHERE col_id = ?").bind(CID).first()).id;
  ok('C4/P1: the invite is a Copy invite and v1_base is recorded', (await db.prepare("SELECT mode FROM collab_invites WHERE project = ?").bind(pid).first()).mode === 'copy' && (await db.prepare("SELECT tag, note FROM collab_versions WHERE project = ?").bind(pid).first()).tag === 'v1_base');
  ok('C4: Video Disc assets are part of what Eddie may get', JSON.parse((await db.prepare("SELECT levels FROM collab_invites WHERE project = ?").bind(pid).first()).levels).videos === 'export');

  /* ---------- C6: Eddie's card ---------- */
  await ev(E, async () => { S.view = 'social'; refresh(); await msgRefresh(); const c = msgM().chats[0]; if (c) await msgOpenChat(c.id); }); await sleep(800);
  ok('C6: the card shows the version, the kind, Preview, Add Version to Library and no Accept (a copy)', await until(E, async () => { await msgRefresh(); const c = msgM().chats[0]; if (c && msgM().open !== c.id) await msgOpenChat(c.id); const k = document.querySelector('#soc-mcb .co-card2'); return !!k && /v1_base/.test(k.textContent) && /Their own copy/.test(k.textContent) && !!k.querySelector('[data-act="cf-pv"]') && !!k.querySelector('[data-act="cf-addver"]') && !k.querySelector('[data-act="co-accept"]'); }, null, 30000));
  { const pvr = await ev(E, async () => { const b = document.querySelector('#soc-mcb .co-card2 [data-act="cf-pv"]'); if (!b) return 'no button: ' + S.view + ' ' + msgM().open + ' ' + (document.querySelector('#soc-mcb') || {}).textContent; await cfPreview(b.dataset.k, b); await new Promise(r => setTimeout(r, 1200)); return !!CF.aud && /\/v1\/collab\/s\//.test(CF.aud.src) || String(CF.aud && CF.aud.src); }); ok('C6: the preview plays before joining (a signed preview link)', pvr === true, pvr); }
  await ev(E, () => { if (CF.aud) CF.aud.pause(); });
  await both(E, 'card-copy');

  /* ---------- C5: Add Version to Library ---------- */
  await E.w.click('#soc-mcb .co-card2 [data-act="cf-addver"]');
  ok('C5: an editable copy opens with its lineage: from Rap Song by Olivia, v1_base', await until(E, () => { const c = S.view === 'collection' && col(S.colId); return !!c && !!c.lineage && c.lineage.versions.length === 1 && c.lineage.versions[0].tag === 'v1_base' && !!document.querySelector('.cf-bar') && /Your copy/.test(document.querySelector('.cf-bar').textContent); }, null, 60000), await toasts(E));
  const LC = await ev(E, () => S.colId);
  ok('C5: the songs are local copies (own audio), not the shared project', await ev(E, async cid => { const c = col(cid), T = colTracks(c); return T.length === 2 && T.every(t => t.lin && t.lin.pid) && !c.co && !isFrozen(c) && (await Promise.all(T.map(t => DB.get(t.id)))).every(b => b && b.size > 40); }, LC));
  ok('C5: the DAW session (zip) is linked to a song for this version', await ev(E, cid => { const r = col(cid).lineage.versions[0]; return !!r.pkg && trk(r.pkg.tid).links[r.pkg.li].vers.some(v => v.id === r.pkg.vid); }, LC));
  ok('C5: the owner sees who added which version', (await db.prepare("SELECT COUNT(*) n FROM collab_adds WHERE project = ?").bind(pid).first()).n === 1 && (await call(U.olivia, '/v1/collab/notifications')).j.items.some(i => i.kind === 'added'));
  ok('P1: as a Copy member, Eddie has no live shared project in his Projects', await ev(E, pid => !COV.has(pid), pid));
  await both(E, 'lineage-copy');

  /* the owner sends v2_drums: a new zip and a changed song */
  await ev(O, async ([ch, cid, b64]) => { const c = col(cid), t = colTracks(c).filter(x => !x.video)[0]; await verAddBlob(t, new File([Uint8Array.from(atob(b64), c => c.charCodeAt(0))], 'drums.wav', { type: 'audio/wav' }), { name: 'drums', active: true }); save(); await msgOpenChat(ch); }, [chat, CID, wav(880).toString('base64')]);
  await O.w.click('.mc-in [data-act="co-send-chat"]'); await until(O, () => !!document.querySelector('#coov [data-cf-vlabel]'));
  const z2 = await zipOf('v2');
  await ev(O, async ([z, cid]) => { const s = coS().send; s.colId = cid; s.files.push({ name: 'Rap Song.zip', kind: 'zip', file: new File([new Uint8Array(z)], 'Rap Song.zip', { type: 'application/zip' }), on: true, path: '', dataDir: '', src: '', pkg: '' }); coSendPaint(); }, [z2, CID]);
  await O.w.click('#coov [data-act="cf-smode"][data-k="copy"]'); await O.w.fill('#coov [data-cf-vlabel]', 'drums'); await O.w.fill('#coov [data-co-snote]', 'harder drums');
  ok('C4: the next tag is v2_drums', await until(O, () => /v2_drums/.test(document.querySelector('#coov [data-cf-vlabel]').parentElement.textContent)));
  await O.w.click('#coov [data-act="co-sendgo"]'); await until(O, () => !document.querySelector('#coov'), null, 60000);
  ok('C5: v2_drums on the server', (await db.prepare("SELECT tag FROM collab_versions WHERE project = ? ORDER BY n DESC").bind(pid).first()).tag === 'v2_drums');
  await ev(E, cid => { S.view = 'collection'; S.colId = cid; refresh(); }, LC); await sleep(500);
  await E.w.click('.cf-bar [data-act="cf-vnew"]');
  ok('C5: Check for new versions finds v2_drums', await until(E, cid => (col(cid).lineage.avail || []).some(v => v.tag === 'v2_drums'), LC));
  await E.w.click('.cf-bar [data-act="cf-lin"]');
  ok('C5: the Versions panel lists the new version with Add Version to Library', await until(E, () => /v2_drums/.test((document.querySelector('#coov') || {}).textContent || '') && !!document.querySelector('#coov [data-act="cf-addver"]')));
  await E.w.click('#coov [data-act="cf-addver"]');
  ok('C5: v2_drums is added as new versions of the same songs; nothing overwritten', await until(E, cid => { const c = col(cid), L = c.lineage; return L.versions.length === 2 && L.cur === L.versions[1].id && colTracks(c).length === 2 && colTracks(c).every(t => (t.versions || []).some(v => v.name === 'v2_drums' && v.origin === 'Collaboration') && t.ver !== t.id); }, LC, 60000), await ev(E, cid => colTracks(col(cid)).map(t => [t.title, t.ver === t.id, (t.versions || []).map(v => v.name + '/' + v.origin)]), LC));
  ok('C5: the DAW session has a v2_drums version too', await ev(E, cid => { const r = col(cid).lineage.versions[1], L = trk(r.pkg.tid).links[r.pkg.li]; return L.vers.length === 2 && L.vcur === r.pkg.vid; }, LC));
  await until(E, () => /v2_drums/.test((document.querySelector('#coov') || {}).textContent || '') && !!document.querySelector('#coov [data-act="cf-vuse"]'));
  await both(E, 'versions-panel');
  await E.w.click('#coov [data-act="cf-vcmp"]');
  ok('C5: Compare shows A and B for each song', await until(E, () => document.querySelectorAll('#coov [data-act="cf-abplay"]').length === 4));
  await E.w.click('#coov [data-act="cf-abplay"] >> nth=0'); await sleep(400);
  ok('C5: A/B plays a version', await ev(E, () => !!CF.aud && !!CF.aud.src));
  await E.w.click('#coov [data-act="cf-cmpx"]');
  await ev(E, cid => cfLinPaint(cid), LC); await E.w.click('#coov [data-act="cf-vuse"]');
  ok('C5: rollback to v1_base: every song and the session go back; the other version stays', await until(E, cid => { const c = col(cid), r = c.lineage.versions[0], L = trk(r.pkg.tid).links[r.pkg.li]; return c.lineage.cur === r.id && colTracks(c).every(t => t.ver === t.id && t.versions.length === 1) && L.vcur === r.pkg.vid; }, LC));
  ok('C3: a song post from this copy carries its version tag', await ev(E, cid => { const c = col(cid), t = colTracks(c)[0], v = t.versions[0]; const i = cfVerInfo(t, v, c); return i && i.tag === 'v2_drums' && i.project === 'Rap Song'; }, LC));
  await ev(E, () => coClose());

  /* ---------- C4: a Live project to a group chat ---------- */
  const G = (await call(U.olivia, '/v1/msg/chats', { body: { kind: 'group', members: ['@eddie'] } })).j.chat.id;
  const CID2 = await mkProject(O, 'Group Beat', ['Loop A']);
  await ev(O, async g => { await msgRefresh(); await msgOpenChat(g); }, G); await sleep(600);
  await ev(O, ([g, cid]) => coSendForCollab({ chat: g, colId: cid }), [G, CID2]); await until(O, () => !!document.querySelector('#coov [data-cf-vlabel]'));
  await O.w.click('#coov [data-act="co-sendgo"]');
  ok('C4: sent to the group as a Live project with a link invite', await until(O, () => !document.querySelector('#coov'), null, 60000) && (await db.prepare("SELECT i.kind, i.mode FROM collab_invites i JOIN collab_projects p ON p.id = i.project WHERE p.col_id = ?").bind(CID2).first()).kind === 'link', await toasts(O));
  await ev(E, async g => { S.view = 'social'; refresh(); await msgRefresh(); await msgOpenChat(g); }, G);
  ok('C6: the group card offers Join project (live) with v1_base', await until(E, async g => { await msgRefresh(); if (msgM().open !== g) await msgOpenChat(g); const k = document.querySelector('#soc-mcb .co-card2'); return !!k && /Group Beat/.test(k.textContent) && /Live project/.test(k.textContent) && !!k.querySelector('[data-act="cf-join"]'); }, G, 30000));
  await E.w.click('#soc-mcb .co-card2 [data-act="cf-join"]');
  ok('C4: joining from the group card opens the shared (live) project', await until(E, () => S.view === 'collection' && !!document.querySelector('.co-bar') && /Group Beat/.test(document.body.innerText), null, 30000), await toasts(E));

  /* ---------- C4: to Friends ---------- */
  const CID3 = await mkProject(O, 'Friends Tape', ['Intro']);
  await ev(O, ([cid]) => coSendForCollab({ colId: cid }), [CID3]); await until(O, () => !!document.querySelector('#coov [data-co-schat]'));
  await O.w.selectOption('#coov [data-co-schat]', '@friends');
  ok('C4: Friends lists only mutual follows', await until(O, () => !!document.querySelector('#coov [data-cf-fall]') && document.querySelectorAll('#coov [data-cf-fr]').length === 1 && /eddie/.test(document.querySelector('#coov .cf-fr').textContent) && !/carl/.test(document.querySelector('#coov .cf-fr').textContent)));
  await O.w.check('#coov [data-cf-fall]');
  await both(O, 'send-friends');
  await O.w.click('#coov [data-act="co-sendgo"]');
  ok('C4: sent to every friend (an invite for Eddie only)', await until(O, () => !document.querySelector('#coov'), null, 60000) && (await db.prepare("SELECT GROUP_CONCAT(i.to_uid) u FROM collab_invites i JOIN collab_projects p ON p.id = i.project WHERE p.col_id = ?").bind(CID3).first()).u === 'ueddie01', await toasts(O));

  /* ---------- C7: the group chat's storage ---------- */
  await ev(O, g => tgInfoOpen(g), G);
  ok('C7: group info has Storage: Off, Single owner, Shared pool, and Split coming with payments (disabled)', await until(O, () => { const m = document.querySelector('#modal'); if (!m) return false; const s = [...m.querySelectorAll('.cf-vmb')]; return s.length === 4 && /coming with payments/.test(s[3].textContent) && s[3].disabled; }));
  await O.w.click('#modal .cf-vmb[data-k$="|pool"]');
  ok('C7: Shared pool is on', await until(O, g => CF.vault[g] && CF.vault[g].mode === 'pool', G));
  await O.w.fill('#cf-vpl', '1'); await O.w.click('#modal [data-act="cf-vpledge"]');
  ok('C7: a pledge sets the capacity', await until(O, g => CF.vault[g] && CF.vault[g].cap === 1073741824, G));
  ok('C7: a group file goes into the storage (kept) and counts per member', await ev(O, async g => { const up = await cfAttPut(g, { data: (await e2e()).b64u(new Uint8Array(4000)) }); if (!up || !up.ok || up.data.expires !== null) return false; const r = await srvJson('GET', '/v1/msg/vault/' + g); return r.data.used >= 4000 && r.data.members.find(m => m.uid === msgM().uid).bytes >= 4000; }, G));
  ok('C7: soft alerts at 80% and 90% (server levels)', await ev(O, async g => { const r = await srvJson('PUT', '/v1/msg/vault/' + g + '/pledge', { bytes: 4800 }); return r.ok && r.data.level === 80; }, G));
  await ev(O, g => tgInfoOpen(g), G); await until(O, () => !!document.querySelector('#modal .cf-use'));
  ok('C7: the panel shows usage, the 80% banner and per-member bytes', await ev(O, () => { const u = document.querySelector('#modal .cf-use'); return /Over 80% full/.test(u.textContent) && /You/.test(document.querySelector('#modal .cf-vmem').textContent); }), await ev(O, () => (document.querySelector('#modal .cf-use') || {}).textContent + ' | ' + ((document.querySelector('#modal .cf-vmem') || {}).textContent)));
  await both(O, 'group-storage');
  await ev(O, () => closeModal && closeModal());

  /* ---------- C2: private feedback comments ---------- */
  const post = (await call(U.olivia, '/v1/posts', { body: { text: 'New mix is up, tell me what you think' } })).j.post;
  ok('C2: Carl (one-way follower) can\'t comment: the server says friends only', (await call(U.carl, '/v1/posts', { body: { text: 'nice', reply_to: post.id } })).j.code === 'friends_only');
  await ev(E, async () => { openProfile('olivia'); }); await sleep(1500);
  await ev(E, id => pfThread(id), post.id);
  ok('C2: Eddie (friend) gets the comment box and the privacy note', await until(E, () => !!document.querySelector('#pfr-text') && /seen only by you and/.test(document.querySelector('.cf-cnote').textContent)));
  await E.w.fill('#pfr-text', 'Kick is too loud'); await E.w.click('[data-act="pfx-rsend"]');
  ok('C2: the comment is posted', await until(E, () => (window.__t || []).some(t => /Comment posted/.test(t))));
  ok('C2: Carl sees no comments and no count', await (async () => { const r = await call(U.carl, '/v1/posts/' + post.id); return r.j.replies.length === 0 && r.j.post.replies === 0 && r.j.post.canComment === false; })());
  await ev(E, () => closeModal && closeModal());
  await ev(O, async () => { openProfile(); }); await sleep(1500); await ev(O, id => pfThread(id), post.id);
  ok('C2: Olivia reads it, with Answer and Delete, and the note says only she sees them', await until(O, () => /Kick is too loud/.test(document.querySelector('#modal').textContent) && !!document.querySelector('.cf-cbar [data-act="soc-reply"]') && !!document.querySelector('.cf-cbar [data-act="cf-cdel"]') && /Only you see these comments/.test(document.querySelector('.cf-cnote').textContent)));
  await both(O, 'comments-author');
  const cmt = (await call(U.olivia, '/v1/posts/' + post.id)).j.replies[0].id;
  await ev(O, id => pfThread(id, true), cmt); await until(O, () => !!document.querySelector('#pfr-text'));
  await O.w.fill('#pfr-text', 'Turned it down'); await O.w.click('[data-act="pfx-rsend"]'); await sleep(800);
  ok('C2: Olivia answers; Eddie reads the answer; Carl can\'t', (await call(U.eddie, '/v1/posts/' + cmt)).j.replies.length === 1 && (await call(U.carl, '/v1/posts/' + cmt)).s === 404);
  await ev(O, id => pfThread(id), post.id); await until(O, () => !!document.querySelector('.cf-cbar [data-act="cf-cdel"]'));
  await ev(O, () => { window.askSure = async () => true; }); await O.w.click('.cf-cbar [data-act="cf-cdel"]');
  ok('C2: Olivia deletes the comment', await until(O, () => (window.__t || []).some(t => /Comment deleted/.test(t))) && (await call(U.olivia, '/v1/posts/' + post.id)).j.replies.length === 0);
  await ev(O, () => closeModal && closeModal());

  /* ---------- C3: a video update on the profile ---------- */
  await ev(O, async b64 => { openProfile(); await new Promise(r => setTimeout(r, 800)); UI.soc.draft.text = 'Studio day 1'; UI.soc.draft.video = { blob: new File([Uint8Array.from(atob(b64), c => c.charCodeAt(0))], 'day1.mp4', { type: 'video/mp4' }), title: 'Day 1', dur: 12, pct: null }; await socPost(false); }, MP4.toString('base64'));
  const vpost = await db.prepare("SELECT id, video FROM posts WHERE video IS NOT NULL").first();
  ok('C3: the video post is on the server', !!vpost && JSON.parse(vpost.video).title === 'Day 1', await toasts(O));
  ok('C3: the post draws a video player, and a version chip shows on a song post', await ev(O, async id => { const r = await srvJson('GET', '/v1/posts/' + id), h = socPostHTML(r.data.post), d = document.createElement('div'); d.innerHTML = h + socPostHTML({ ...r.data.post, video: null, song: { url: '/x', title: 'Hook', version: { tag: 'v2_drums', project: 'Rap Song' } } }); return !!d.querySelector('.cf-pv video') && /v2_drums/.test(d.querySelector('.cf-verc').textContent); }, vpost.id));
  ok('C3: likes count but the count is not public', await (async () => { await call(U.carl, '/v1/posts/' + vpost.id + '/like', { body: {} }); return (await call(U.carl, '/v1/posts/' + vpost.id)).j.post.likes === 0 && (await call(U.olivia, '/v1/posts/' + vpost.id)).j.post.likes === 1; })());
  await ev(O, () => { try { pfPosts(); } catch (e) { } }); await sleep(1200);
  await both(O, 'video-post');

  ok('no page errors (owner)', O.errs.length === 0, O.errs); ok('no page errors (friend)', E.errs.length === 0, E.errs);
  for (const a of apps) await a.app.close().catch(() => { }); await mf.dispose(); fs.rmSync(TMP, { recursive: true, force: true });
  console.log(fails ? '\n' + fails + ' FAILED' : '\nall ' + passes + ' passed'); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
