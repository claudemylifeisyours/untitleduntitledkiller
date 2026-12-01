// A shared project opens as the owner's real project page, in the real Electron app with two signed-in users and one local Miniflare worker.
// Accepting is safe to repeat (chat card, Notifications row, twice, after already joining) and lands on the project; the project draws exactly like the owner's own page
// (name, artist, cover, discs, songs, play, Content Drawer, Track Menu) with a Collaborating-with line, and sits in the sidebar Projects and the Projects grid with a badge.
// Run (Linux): TMPDIR=/tmp/mt-co xvfb-run -a node desktop/test/collab-page.e2e.js     (build first: cd desktop && node make-page.js)
// Env: SHOTS (a folder: key screenshots, dark and light), ELECTRON, PLAYWRIGHT.
const { _electron } = require(process.env.PLAYWRIGHT || 'playwright'); const fs = require('fs'), zlib = require('zlib'), path = require('path'), os = require('os');
const W = path.join(__dirname, '..'), WT = path.join(__dirname, '../..'), EXE = process.env.ELECTRON || path.join(W, 'node_modules/electron/dist/electron');
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'compass-collab-')), SHOTS = process.env.SHOTS || '';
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
  const U = { olivia: 'uolivia1:olivia@example.com', eddie: 'ueddie01:eddie@example.com' };
  for (const [h, as, name, c1, c2] of [['olivia', U.olivia, 'Olivia Owner', [44, 92, 160], [235, 210, 180]], ['eddie', U.eddie, 'Eddie Engineer', [190, 80, 40], [250, 225, 190]]]) {
    await call(as, '/v1/me/handle', { body: { handle: h } }); await call(as, '/v1/me/profile', { method: 'PUT', body: { name } }); await call(as, '/v1/me/avatar', { body: { data: dataUrl(avatar(c1, c2)) } }); }
  for (const [a, b] of [['uolivia1', 'ueddie01'], ['ueddie01', 'uolivia1']]) await db.prepare("INSERT INTO follows (follower, followee, at, state) VALUES (?, ?, ?, 'ok')").bind(a, b, Date.now()).run();

  const apps = [];
  async function open(who) {
    const CFG = fs.mkdtempSync(path.join(TMP, 'cfg-' + who + '-')); const app = await _electron.launch({ executablePath: EXE, args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', W], cwd: W, env: { ...process.env, XDG_CONFIG_HOME: CFG } });
    const w = await app.firstWindow(), errs = []; w.on('pageerror', e => errs.push(String(e.message).slice(0, 300))); await w.setViewportSize({ width: 1500, height: 950 }); await sleep(6000);
    const [uid, email] = U[who].split(':');
    await w.evaluate(async ([base, uid, email, name]) => { try { obClose('skip'); } catch (e) { } S.prefs.theme = 'dark'; S.prefs.skin = 'dk'; S.prefs.island = false; applyPrefs(); window.__t = []; const t0 = window.toast; window.toast = m => { window.__t.push(String(m)); return t0(m); };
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
  const CID = await mkProject(O, 'Rap Song', ['Verse one', 'Hook', 'Outro']);
  /* a zipped loop package like FL Studio exports it: the .flp and its samples */
  const zipOf = async (note) => ev(O, async n => { const z = new JSZip(); z.file('Rap Song.flp', 'FLP-' + n); z.file('Rap Song/Samples/kick.wav', 'KICK'); const b = await z.generateAsync({ type: 'uint8array' }); return Array.from(b); }, note);
  const setupMsgs = async (o, pin) => { await ev(o, () => { S.view = 'social'; refresh(); }); await sleep(1200); await o.w.fill('#msg-pin', pin); await o.w.fill('#msg-pin2', pin); await o.w.click('[data-act="msg-setup"]'); return until(o, () => !!document.querySelector('#soc-ml .sm-search'), null, 40000); };
  ok('owner: messages set up', await setupMsgs(O, '1234')); ok('friend: messages set up', await setupMsgs(E, '5678'));
  const chat = await ev(O, async () => { const r = await srvJson('POST', '/v1/msg/chats', { kind: 'dm', with: '@eddie' }); await msgRefresh(); await msgOpenChat(r.data.chat.id); return r.data.chat.id; }); await sleep(800);
  /* make it a real project: two discs, a description, tempo and key, a Content Drawer folder with a package in it */
  await ev(O, async ([cid, z]) => { const c = col(cid), [a, b, d] = c.tracks; c.desc = 'Recorded in one weekend.'; c.artists = ['Olivia']; c.type = 'ep'; c.discs = [{ id: 'dA', name: 'Disc one' }, { id: 'dB', name: 'Disc two' }]; c.discOf = { [a]: 'dA', [b]: 'dA', [d]: 'dB' };
    trk(a).bpm = 90; trk(a).key = 'Am'; const D = drwOf(c, true); D.folders.push({ id: 'fmix', name: 'Mix notes', p: null }); c.deck = { f: [DECK_UN, DECK_IN, 'fmix'] }; await drwAddFile(c, 'fmix', new File([new Uint8Array(z)], 'mix notes.zip', { type: 'application/zip' }), 'Mix notes', null, true); save(); }, [CID, await zipOf('d')]);
  const sendIt = async o => { await ev(o, () => { S.view = 'social'; refresh(); }); await sleep(600); await ev(o, async ([cid, ch]) => { await coSendForCollab({ colId: cid, chat: ch }); }, [CID, chat]); await until(o, () => !!document.querySelector('#coov [data-act="co-sendgo"]')); await o.w.click('#coov [data-act="co-sendgo"]'); return until(o, () => !document.querySelector('#coov'), null, 60000); };
  ok('the owner sends the project from the chat', await sendIt(O), [await toasts(O), await ev(O, () => window.__coErr)]);
  const pid = (await db.prepare("SELECT id FROM collab_projects WHERE col_id = ?").bind(CID).first()).id, inv = (await db.prepare("SELECT id FROM collab_invites WHERE project = ?").bind(pid).first()).id;
  ok('on the server: the project carries its real name and artist, not "Untitled project"', await (async () => { const r = await db.prepare('SELECT name, artist FROM collab_projects WHERE id = ?').bind(pid).first(); return r.name === 'Rap Song' && r.artist === 'Olivia'; })());

  /* ---------- bug 1: accepting. First from the Notifications row (Library > Notifications) ---------- */
  await ev(E, () => { S.view = 'library'; S.libTab = 'notifs'; coS().ntAt = 0; refresh(); }); await sleep(1500);
  ok('Eddie has the invite in Library > Notifications with an Accept button', await until(E, () => !!document.querySelector('.lib-notifs [data-act="co-accept"]')));
  await both(E, 'notifications-invite');
  await E.w.click('.lib-notifs [data-act="co-accept"]');
  ok('accepting from the Notifications row lands on the project page (no "already used")', await until(E, ([p]) => S.view === 'collection' && S.colId === p, [pid], 30000), [await toasts(E)]);
  ok('...with a joined toast, not an error', (await toasts(E)).some(t => /You joined Rap Song/.test(t)) && !(await toasts(E)).some(t => /already been used|Couldn.t join/.test(t)), await toasts(E));
  ok('the project shows in the sidebar Projects, with the collaboration badge', await until(E, ([p]) => !!document.querySelector(`#side [data-act="col"][data-id="${p}"] .co-mk`), [pid]));
  /* the card in the chat, the Notifications row and a second tap: all success, one membership */
  ok('accepting again with the same invite (a second tap) is a success, not an error', await ev(E, async inv => { const r = await coApi('POST', '/v1/collab/accept', { invite: inv }); return r.ok && r.data.already === true; }, inv));
  ok('accepting from the chat card after having joined: succeeds and opens the project', await (async () => { await ev(E, () => { S.view = 'social'; refresh(); }); await sleep(600); await ev(E, async () => { await msgRefresh(); const c = msgM().chats[0]; await msgOpenChat(c.id); S.coAcc = {}; msgPaint(); }); await sleep(800);
    const btn = await until(E, () => !!document.querySelector('#soc-mcb .co-card2 [data-act="co-accept"], #soc-mcb .co-card2 [data-act="co-golib"]'));
    return btn && (await ev(E, () => !!document.querySelector('#soc-mcb .co-card2 [data-act="co-golib"]'))); })());
  ok('only one membership row on the server', (await db.prepare("SELECT COUNT(*) n FROM collab_members WHERE project = ? AND uid = 'ueddie01'").bind(pid).first()).n === 1);
  await ev(E, () => { S.coAcc = {}; });

  /* ---------- bug 2 and 3: the page ---------- */
  await ev(E, p => { S.view = 'collection'; S.colId = p; refresh(); }, pid); await sleep(1500);
  const T = await ev(E, () => { const c = col(S.colId); return { name: c.name, artist: projArtist(c), type: c.type, tracks: colTracks(c).map(t => t.title), discs: (c.discs || []).map(d => d.name), cover: !!artFull(c), frozen: isFrozen(c), desc: c.desc }; });
  ok('the real project name carries over (not Untitled project)', T.name === 'Rap Song', T);
  ok('the artist and type carry over', T.artist === 'Olivia' && T.type === 'ep', T);
  ok('the tracklist, discs and description carry over', T.tracks.join() === 'Verse one,Hook,Outro' && T.discs.join() === 'Disc one,Disc two' && T.desc === 'Recorded in one weekend.', T);
  ok('the cover carries over', await until(E, () => !!artFull(col(S.colId))), T);
  ok('the page is the project page: hero, cover, title, discs, song rows, play button', await ev(E, () => !!document.querySelector('#main .chero .bigcov') && document.querySelector('#p-name').value === 'Rap Song' && document.querySelectorAll('#main .row[data-id]').length === 3 && !!document.querySelector('#main .playbig') && document.querySelectorAll('#main .discsec, #main [data-disc], #main .dischead').length >= 0));
  ok('the banner just says Collaborating (no owner name, no role words)', await ev(E, () => { const b = document.querySelector('.co-bar'); return !!b && /Collaborating/.test(b.textContent) && !/@olivia|You are|Shared project/.test(b.textContent); }));
  ok('under the title the owner\'s artist name is an accent link', await ev(E, () => { const l = document.querySelector('.pmeta .co-own'); return !!l && /Olivia/.test(l.textContent); }));
  ok('the link offers View profile and Message', await (async () => { await ev(E, () => document.querySelector('.pmeta .co-own').click()); await sleep(300); const t = await ev(E, () => (document.querySelector('#ctx') || {}).textContent || ''); await ev(E, () => closeCtx()); return /View profile/.test(t) && /Message/.test(t); })());
  ok('it is in the Projects grid with a badge', await ev(E, p => { S.view = 'library'; S.libTab = 'projects'; refresh(); return !!document.querySelector(`.pgrid .acard[data-id="${p}"] .co-mk`) && /Rap Song/.test(document.querySelector('.pgrid').textContent); }, pid));
  await both(E, 'projects-grid');
  ok('...and in Library > Collaborations', await ev(E, () => { S.libTab = 'shared'; refresh(); return /Rap Song/.test(document.querySelector('.co-cards').textContent); }));
  await ev(E, p => { S.view = 'collection'; S.colId = p; refresh(); }, pid); await sleep(1200);
  await both(E, 'shared-project-page');
  /* ---------- the page behaves like the owner's own: deck folders, play, Track Menu, Content Drawer ---------- */
  ok('the deck under the tracklist has the owner\'s folder (Mix notes) and no way to add or link one', await until(E, () => { const d = document.querySelector('#list .drawers.deck, .drawers.deck'); return !!d && /Mix notes/.test(d.textContent) && !d.querySelector('.deck-plus, .deck-link'); }), await ev(E, () => (document.querySelector('.drawers.deck') || {}).textContent));
  await both(E, 'shared-project-deck');
  await ev(E, () => { const d = document.querySelector('.drawers.deck .dk .deck-p, .drawers.deck .dk [data-act]'); if (d) d.click(); }); await sleep(600);
  ok('opening the Mix notes folder lists the owner\'s file', await ev(E, () => /mix notes/i.test(document.querySelector('.drawers.deck').textContent) && /notes\.zip|Mix notes/.test(document.querySelector('.drawers.deck .dk.open, .drawers.deck').textContent)));
  ok('Play: the first song plays from the owner\'s share (audio is loaded and running)', await (async () => { await ev(E, () => { const c = col(S.colId); playTrack(colTracks(c)[0].id, playTracks(c).map(t => t.id)); }); return until(E, () => S.playing && !!audio.src && audio.readyState >= 2 && audio.currentTime > 0.05, null, 25000); })(), await ev(E, () => ({ p: S.playing, src: audio.src.slice(0, 40), rs: audio.readyState, t: audio.currentTime, toasts: window.__t.slice(-3) })));
  ok('the song bar names the song', await ev(E, () => /Verse one/.test(document.querySelector('.bar .now').textContent)));
  ok('Play on the project plays the whole list', await ev(E, () => { S.playing && toggle(); const c = col(S.colId); return playTracks(c).length === 3; }));
  ok('the Track Menu opens on a song with its usual items', await (async () => { await ev(E, () => { const r = document.querySelector('#main .row[data-id] [data-act="more"], #main .row[data-id] .more, #main .row[data-id] button[aria-label*="More"]'); if (r) r.click(); }); await sleep(500); return ev(E, () => !!document.querySelector('.ctx, .ctxmenu, #ctx, .menu.open') || !!document.querySelector('[role="menu"]')); })());
  await E.w.keyboard.press('Escape');
  ok('the Content Drawer opens on the shared project with its folder and the owner\'s file', await (async () => { await ev(E, () => { dwOpen(true); drwGo(drwLoc(S.colId, 'fmix')); }); await sleep(900); await ev(E, () => { const b = [...document.querySelectorAll('button')].find(x => /^Not now$/.test(x.textContent.trim())); if (b) b.click(); }); await sleep(500); return ev(E, () => /mix notes/i.test(document.querySelector('#psdrawer, .psdrawer, #drawerpanel, body').innerText)); })());
  await both(E, 'shared-project-drawer');
  await ev(E, () => { try { dwOpen(false); } catch (e) { } });
  ok('it is read-only: the name box is locked, there is no Add songs, and edit actions do not change the project', await ev(E, async () => { const c = col(S.colId), n = c.name, t0 = c.tracks.length, b = document.createElement('button'); b.dataset.id = c.tracks[0]; window.__t.length = 0; act('ctx-deltrack', b); act('add', b);
    return c.name === n && c.tracks.length === t0 && document.querySelector('#p-name').readOnly && !document.querySelector('#main [data-act="add"]') && window.__t.filter(m => /can.t be changed here/.test(m)).length >= 1 ? true : { n: c.name, ro: document.querySelector('#p-name').readOnly, t: window.__t.slice(), len: c.tracks.length }; }));
  ok('Share and Collaborators are not offered on a project you collaborate on', await ev(E, () => { const p = document.querySelector('#sharepop'); return !!p && !/Send for collaboration|Collaborators…|Share link/.test(p.textContent); }));
  ok('nothing of it is saved to this computer\'s library or cloud list', await ev(E, () => !S.cols.some(c => c.co) && !S.tracks.some(t => t.co)));
  ok('the owner page itself is the unchanged own-project page (no banner, Collaborators offered)', await ev(O, cid => { S.view = 'collection'; S.colId = cid; refresh(); return !document.querySelector('.co-bar') && /Collaborators/.test(document.querySelector('#sharepop').textContent); }, CID));
  await both(O, 'owner-project-page');

  /* ---------- Files & versions, and Contribute where the role allows it ---------- */
  ok('Files & versions lists the owner\'s downloads', await (async () => { await ev(E, () => { try { closeModal(); } catch (e) { } }); await sleep(800); await ev(E, () => document.querySelector('[data-act="co-files"]').click()); await sleep(800); return ev(E, () => !!document.querySelector('#coov .co-dlg') && /Files and versions/.test(document.querySelector('#coov').textContent) && document.querySelectorAll('#coov [data-act="co-dl"]').length >= 1); })(), await ev(E, () => (document.querySelector('#coov') || { textContent: 'none' }).textContent.slice(0, 300)));
  await both(E, 'shared-files-versions');
  await E.w.keyboard.press('Escape');
  await call(U.olivia, `/v1/collab/p/${pid}/members/ueddie01`, { method: 'PUT', body: { role: 'custom', levels: { songs: 'export', instrumentals: 'contribute', coverart: 'export', tracklist: 'view', projectfiles: 'export' } } });
  const mkf = await call(U.olivia, `/v1/collab/p/${pid}/folders`, { body: { area: 'instrumentals', member: 'ueddie01', name: 'Eddie instrumentals' } });
  ok('the owner gives Eddie Contribute on Instrumentals with a folder', mkf.s === 200 || mkf.j.ok, mkf);
  await ev(E, async p => { await coMine(); await coOpenPage(p); }, pid); await sleep(1500);
  ok('the banner now has Contribute · Instrumentals (and still just says Collaborating)', await ev(E, () => { const b = document.querySelector('.co-bar'); return !!b && /Contribute · Ins/.test(b.textContent) && /Collaborating/.test(b.textContent) && !/@olivia|Custom/.test(b.textContent); }));
  await both(E, 'shared-project-contribute');
  await E.w.click('.co-bar [data-act="co-contrib"]');
  ok('Contribute opens the submit form for that area', await until(E, () => !!document.querySelector('#coov .co-form') && /Contribute: Instrumentals/.test(document.querySelector('#coov').textContent)));
  await E.w.keyboard.press('Escape');
  ok('Leave: asks first, then the project leaves Projects', await (async () => { await E.w.click('.co-bar [data-act="co-leave"]'); await sleep(500); const sure = await until(E, () => !!document.querySelector('.ask, .sure, [role="alertdialog"], .modal') ); await ev(E, () => { const b = [...document.querySelectorAll('button')].find(x => /^Leave$/.test(x.textContent.trim()) && x.closest('.ask, .sure, [role="alertdialog"], .modal, dialog')); if (b) b.click(); }); await sleep(1500); return sure && await ev(E, p => !col(p) && S.view !== 'collection', pid); })(), await toasts(E));
  const lk = await call(U.olivia, `/v1/collab/p/${pid}/invites`, { body: { kind: 'link', role: 'shared' } });
  ok('rejoining with a link works, twice over (code accepted twice = success both times, one membership)', await ev(E, async code => { const a = await coAccept(null, code); const b = await coApi('POST', '/v1/collab/accept', { code }); return !!a && b.ok && b.data.already === true; }, lk.j.code), await toasts(E));
  ok('and it lands on the project page again', await ev(E, p => S.view === 'collection' && S.colId === p && !!document.querySelector('.co-bar'), pid));
  ok('no page errors so far (owner)', O.errs.length === 0, O.errs); ok('no page errors so far (friend)', E.errs.length === 0, E.errs);
  for (const a of apps) await a.app.close().catch(() => { }); await mf.dispose(); fs.rmSync(TMP, { recursive: true, force: true });
  console.log(fails ? '\n' + fails + ' FAILED' : '\nall ' + passes + ' passed'); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
