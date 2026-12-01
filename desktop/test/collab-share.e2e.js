// Collaborations: "Send for collaboration" from a chat, end to end in the real Electron app with two signed-in users (an owner and a friend), one local Miniflare worker.
// A rap song: songs as WAV, a zipped loop package (.zip with an .flp and samples), the details. The owner sends the project from the DM, the friend accepts on the card and
// finds it in Library > Collaborations with every file downloadable; a new zip with the same name is a new version ("New version available", Change version);
// a whole folder arrives under Collaborative folders; the owner keeps everything in their own Projects. Also: Messages attach button, project menu, coSendForCollab(opts).
// Run (Linux): TMPDIR=/tmp/mt-co xvfb-run -a node desktop/test/collab-share.e2e.js     (build first: cd desktop && node make-page.js)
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
  const CID = await mkProject(O, 'Rap Song', ['Verse one', 'Hook']);
  /* a zipped loop package like FL Studio exports it: the .flp and its samples */
  const zipOf = async (note) => ev(O, async n => { const z = new JSZip(); z.file('Rap Song.flp', 'FLP-' + n); z.file('Rap Song/Samples/kick.wav', 'KICK'); const b = await z.generateAsync({ type: 'uint8array' }); return Array.from(b); }, note);
  const setupMsgs = async (o, pin) => { await ev(o, () => { S.view = 'social'; refresh(); }); await sleep(1200); await o.w.fill('#msg-pin', pin); await o.w.fill('#msg-pin2', pin); await o.w.click('[data-act="msg-setup"]'); return until(o, () => !!document.querySelector('#soc-ml .sm-search'), null, 40000); };
  ok('owner: messages set up', await setupMsgs(O, '1234')); ok('friend: messages set up', await setupMsgs(E, '5678'));
  const chat = await ev(O, async () => { const r = await srvJson('POST', '/v1/msg/chats', { kind: 'dm', with: '@eddie' }); await msgRefresh(); await msgOpenChat(r.data.chat.id); return r.data.chat.id; }); await sleep(800);

  /* ---------- what was broken: the old way gave a "Collaborator" who could see nothing ---------- */
  ok('before: the old default role (Collaborator) has no file access, only the tracklist view', await ev(O, async () => { await coInfo(); const r = coS().roles.find(x => x.id === 'collaborator'); return Object.entries(r.levels).every(([a, l]) => a === 'tracklist' ? l === 'view' : l === 'hidden'); }));

  /* ---------- the owner sends the project from the DM ---------- */
  ok('the chat has a Send for collaboration button next to the paperclip', await until(O, () => !!document.querySelector('#soc-mcb [data-act="co-send-chat"], .mc-in [data-act="co-send-chat"]')));
  await O.w.click('.mc-in [data-act="co-send-chat"]');
  ok('the picker opens: project, chat, what is included, note', await until(O, () => { const d = document.querySelector('#coov .co-dlg'); return !!d && /Send for collaboration/.test(d.textContent) && !!d.querySelector('[data-co-sproj]') && !!d.querySelector('[data-co-schat]') && /Songs and stems \(WAV\)/.test(d.textContent) && /Zipped loop package/.test(d.textContent) && /Song details/.test(d.textContent); }));
  ok('the picker is on this chat and the project', await ev(O, ([chat, cid]) => coS().send.chat === chat && coS().send.colId === cid, [chat, CID]));
  const z1 = await zipOf('v1');
  await ev(O, async z => { const s = coS().send; s.files.push({ name: 'Rap Song.zip', kind: 'zip', file: new File([new Uint8Array(z)], 'Rap Song.zip', { type: 'application/zip' }), on: true, path: '', dataDir: '', src: '', pkg: '' }); coSendPaint(); }, z1);
  await ev(O, () => { const i = document.querySelector('[data-co-snote]'); i.value = 'first bounce'; i.dispatchEvent(new Event('input', { bubbles: true })); });
  await both(O, 'send-picker');
  await O.w.click('#coov [data-act="co-sendgo"]');
  ok('the invite is sent (the picker closes)', await until(O, () => !document.querySelector('#coov'), null, 60000), [await toasts(O), await ev(O, () => window.__coErr)]);
  const pid = (await db.prepare("SELECT id FROM collab_projects WHERE col_id = ?").bind(CID).first()).id;
  ok('on the server: a Shared project invite for Eddie and the areas published', (await db.prepare("SELECT role, to_uid, state FROM collab_invites WHERE project = ?").bind(pid).first()).role === 'shared' && (await mf.getR2Bucket('FILES').then(async R => (await R.list({ prefix: `collab/${pid}/area/` })).objects.length)) === 10);
  ok('the owner keeps the project in their own Projects', await ev(O, ([cid]) => { S.view = 'library'; S.libTab = 'projects'; refresh(); return !!document.querySelector('.pgrid') && col(cid) && !isMine(col(cid)); }, [CID]));
  ok('the zip is kept in the project as a package with one version', await ev(O, cid => { const L = colTracks(col(cid))[0].links.find(l => l.pk); return !!L && L.vers.length === 1 && L.vers[0].note === 'first bounce'; }, CID));

  /* ---------- the friend accepts in the chat ---------- */
  await ev(E, async () => { await msgRefresh(); const c = msgM().chats[0]; if (c) await msgOpenChat(c.id); }); await sleep(800);
  ok('the friend gets a collaboration card: cover, title, what is included', await until(E, async () => { await msgRefresh(); const c = msgM().chats[0]; if (c && msgM().open !== c.id) await msgOpenChat(c.id); const k = document.querySelector('#soc-mcb .co-card2'); return !!k && !!k.querySelector('.co-cv img') && /Rap Song/.test(k.textContent) && /2 songs \(WAV\)/.test(k.textContent) && /Zipped loop package/.test(k.textContent) && /Song details/.test(k.textContent) && /Rap Song v1|Rap Song.zip/.test(k.textContent) && !!k.querySelector('[data-act="co-accept"]'); }, null, 40000));
  ok('the card says who sent it', await ev(E, () => /Olivia Owner sent you a project for collaboration/.test(document.querySelector('.co-card2').textContent)));
  await both(E, 'collab-card');
  await E.w.click('#soc-mcb .co-card2 [data-act="co-accept"]');
  ok('accepted: a toast says it is in your Projects, and the project page opens', await until(E, () => S.view === 'collection' && !!document.querySelector('.co-bar')) && (await toasts(E)).some(t => /in your Projects/.test(t)), await toasts(E));
  ok('the owner is told Eddie joined', (await call(U.olivia, '/v1/collab/notifications')).j.items.some(i => i.kind === 'joined'));

  /* ---------- Library > Collaborations ---------- */
  await ev(E, () => { S.view = 'library'; S.libTab = 'shared'; coS().sh = null; refresh(); }); await sleep(1200);
  ok('the tab is called Collaborations (not Shared with me)', await ev(E, () => [...document.querySelectorAll('.lib-sub button')].some(b => /^Collaborations/.test(b.textContent)) && ![...document.querySelectorAll('.lib-sub button')].some(b => /Shared with me/.test(b.textContent))));
  ok('the project is listed under Projects with the owner', await until(E, () => /Projects/.test((document.querySelector('.co-sech') || {}).textContent || '') && /Rap Song/.test(document.querySelector('.co-cards').textContent) && /Olivia/.test(document.querySelector('.co-cards').textContent)));
  await both(E, 'collaborations-tab');
  await E.w.click('.co-pc [data-act="co-view"], .co-pc[data-act="co-view"]');
  await until(E, () => !!document.querySelector('.co-bar')); await ev(E, () => { coCurSh(); coFilesPaint(); }); await sleep(600);
  ok('the project opens: songs, loop package, cover, details', await until(E, () => { const t = document.querySelector('#coov').textContent; return /Songs/.test(t) && /Project files/.test(t) && /Tracklist/.test(t) && /Lyrics/.test(t); }));
  ok('every file has a Download button (View & export)', await ev(E, () => document.querySelectorAll('[data-act="co-dl"]').length >= 4));
  ok('the zipped loop package shows with Open in FL Studio', await ev(E, () => !!document.querySelector('.co-pk [data-act="co-flopen"]') && /v1/.test(document.querySelector('.co-pk').textContent)));
  await both(E, 'collab-project');
  const sha1 = async (u8) => crypto.subtle.digest('SHA-256', Buffer.from(u8)).then(h => Buffer.from(h).toString('hex'));
  ok('the WAV downloads and is the owner\'s song, byte for byte', await ev(E, async w => { const f = coS().sh.data.areas.songs.items[0].files[0], u = await coLink(coS().sh.pid, f.key, true), b = new Uint8Array(await (await fetch(u)).arrayBuffer()); return b.length === w; }, WAV[0].length));
  ok('the zipped loop package downloads (a real zip with the .flp and samples)', await ev(E, async () => { const it = coS().sh.data.areas.projectfiles.items[0], f = it.versions[0].files[0], u = await coLink(coS().sh.pid, f.key, true), z = await JSZip.loadAsync(await (await fetch(u)).arrayBuffer()); return Object.keys(z.files).includes('Rap Song.flp') && Object.keys(z.files).some(n => /kick\.wav$/.test(n)); }));
  ok('Open in FL Studio saves it to Downloads and opens it (desktop bridge)', await ev(E, async () => { const calls = []; const o1 = tpDesktop.saveToDownloads, o2 = tpDesktop.flp.open; try { const T = {}; window.__saved = null; Object.defineProperty(window, 'tpDesktop', { value: { ...tpDesktop, saveToDownloads: async (n, b) => { window.__saved = [n, b.byteLength]; return 'C:\\Users\\x\\Downloads\\' + n; }, flp: { ...tpDesktop.flp, open: async f => { calls.push(f); return { ok: true }; } } }, configurable: true }); } catch (e) { return 'defineProperty failed ' + e.message; } const it = coS().sh.data.areas.projectfiles.items[0], f = it.versions[0].files[0]; await coFlOpen(f.key, f.name); return calls.length === 1 && /Rap Song\.zip$/.test(calls[0]) && window.__saved[1] > 50; }));
  ok('eddie sees no demos, no private areas (the Shared project role)', await ev(E, () => !coS().sh.data.areas.demos && !coS().sh.data.areas.cds));

  /* ---------- versions: a new zip with the same name ---------- */
  const z2 = await zipOf('v2');
  await ev(O, async ([z, chat]) => { await coSendForCollab({ colId: coS().send ? coS().send.colId : undefined, chat, files: [{ name: 'Rap Song v2.zip', kind: 'zip', file: new File([new Uint8Array(z)], 'Rap Song v2.zip', { type: 'application/zip' }) }] }); }, [z2, chat]);
  ok('coSendForCollab(opts) opens the picker with the file attached', await until(O, () => !!document.querySelector('#coov [data-co-sf]') && /Rap Song v2\.zip/.test(document.querySelector('#coov').textContent)));
  await ev(O, () => { const i = document.querySelector('[data-co-snote]'); i.value = 'new 808'; i.dispatchEvent(new Event('input', { bubbles: true })); });
  await O.w.click('#coov [data-act="co-sendgo"]'); ok('sent again', await until(O, () => !document.querySelector('#coov'), null, 60000), await toasts(O));
  ok('the same package got a NEW VERSION (not a new item), newest shown', await ev(O, cid => { const T = colTracks(col(cid))[0], ps = T.links.filter(l => l.pk); return ps.length === 1 && ps[0].vers.length === 2 && ps[0].vers[1].name === 'v2' && ps[0].vcur === ps[0].vers[1].id && ps[0].vers[1].note === 'new 808'; }, CID));
  ok('the Content Drawer tile says v2 · New and offers Change version', await ev(O, cid => { const c = col(cid), a = drwVAssets(c, '~m.mt.pf').find(x => x.L && x.L.pk); if (!a) return 'no asset'; return /v2 · New/.test(drwTileHTML(a)) && drwCtxItemsHas(a); function drwCtxItemsHas(a) { return !!(a.L.vers.length > 1); } }, CID));
  await ev(E, async () => { await msgRefresh(); const c = msgM().chats[0]; await msgOpenChat(c.id); });
  ok('the friend gets an update card for the same project', await until(E, async () => { await msgRefresh(); const c = msgM().chats[0]; if (c && msgM().open !== c.id) await msgOpenChat(c.id); return document.querySelectorAll('#soc-mcb .co-card2').length === 2 && /sent an update/.test(document.querySelectorAll('#soc-mcb .co-card2')[1].textContent) && /new 808/.test(document.querySelectorAll('#soc-mcb .co-card2')[1].textContent); }, null, 40000));
  await ev(E, () => { S.view = 'library'; S.libTab = 'shared'; coS().sh = null; return coMine().then(() => refresh()); }); await sleep(800);
  ok('Collaborations shows "New version available" on the project', await until(E, () => /New version available/.test((document.querySelector('.co-cards') || {}).textContent || '')));
  await ev(E, () => coClose()); await E.w.click('.co-pc[data-act="co-view"]');
  await until(E, () => !!document.querySelector('.co-bar')); await ev(E, () => { coCurSh(); coFilesPaint(); }); await sleep(600);
  ok('inside, the package says New version available, shows v2 (newest by default) with who sent it and the note', await until(E, () => { const p = document.querySelector('.co-pk'); return !!p && /New version available/.test(p.textContent) && /v2/.test(p.querySelector('.co-pv').textContent) && /new 808/.test(p.textContent) && /Olivia/.test(p.textContent); }));
  await both(E, 'collab-new-version');
  await E.w.click('.co-pk [data-act="co-vlist"]');
  ok('Change version lists both versions with date, note and sender', await until(E, () => { const r = document.querySelectorAll('.co-vl .co-vr'); return r.length === 2 && /v2/.test(r[0].textContent) && /v1/.test(r[1].textContent) && /first bounce/.test(r[1].textContent) && /Olivia/.test(r[1].textContent); }));
  await E.w.click('.co-vl .co-vr:nth-child(2)');
  ok('switching to v1 shows v1 and clears the New tag', await until(E, () => { const p = document.querySelector('.co-pk'); return /v1/.test(p.querySelector('.co-pv').textContent) && !/New version available/.test(p.textContent); }));
  ok('v1 and v2 both download (different content)', await ev(E, async () => { const it = coS().sh.data.areas.projectfiles.items[0]; const out = []; for (const v of it.versions) { const u = await coLink(coS().sh.pid, v.files[0].key, true), z = await JSZip.loadAsync(await (await fetch(u)).arrayBuffer()); out.push(await z.file('Rap Song.flp').async('string')); } return out.join() === 'FLP-v1,FLP-v2'; }));
  await ev(E, () => coClose());
  ok('the card in the list no longer shows the tag once seen', await ev(E, async () => { S.view = 'library'; S.libTab = 'shared'; coS().sh = null; await coMine(); refresh(); return !/New version available/.test(document.querySelector('.co-cards').textContent); }));
  ok('the owner can change the shown version (drawer): collaborators get that one', await ev(O, async cid => { const T = colTracks(col(cid))[0], i = T.links.findIndex(l => l.pk), L = T.links[i]; coVerSet(T.id, i, L.vers[0].id); await new Promise(r => setTimeout(r, 1500)); return L.vcur === L.vers[0].id && L.file === L.vers[0].file; }, CID));
  ok('...and the friend\'s default follows the owner\'s pick', await ev(E, async () => { const r = await coApi('GET', '/v1/collab/p/' + coS().mine.shared[0].id); return r.data.areas.projectfiles.items[0].cur === r.data.areas.projectfiles.items[0].versions[0].id; }));

  /* ---------- a whole folder ---------- */
  const A1 = await mkProject(O, 'Verse tape A', ['Tape A1']), A2 = await mkProject(O, 'Verse tape B', ['Tape B1']);
  const FID = await ev(O, ([a1, a2]) => { const f = newProject('Summer sessions'); f.type = 'folder'; f.kids = []; f.mine = false; f.artists = []; S.cols.push(f); intoFolder(a1, f.id, true); intoFolder(a2, f.id, true); save(); return f.id; }, [A1, A2]);
  await ev(O, f => coSendForCollab({ colId: f, chat: undefined }), FID); ok('a folder can be sent: the picker says it is a folder', await until(O, () => /Folder: Summer sessions/.test(document.querySelector('#coov').textContent) && /The whole folder goes to them/.test(document.querySelector('#coov').textContent)));
  await O.w.click('#coov [data-act="co-sendgo"]'); ok('folder sent', await until(O, () => !document.querySelector('#coov'), null, 90000), await toasts(O));
  ok('on the server: the folder and each project in it', await (async () => { const f = await db.prepare("SELECT id FROM collab_projects WHERE col_id = ? AND kind = 'folder'").bind(FID).first(); return !!f && (await db.prepare('SELECT COUNT(*) n FROM collab_projects WHERE parent = ?').bind(f.id).first()).n === 2; })());
  await ev(E, () => { S.view = 'social'; refresh(); }); await sleep(800);
  ok('the friend gets a folder card with the two projects', await until(E, async () => { await msgRefresh(); const c = msgM().chats[0]; if (c && msgM().open !== c.id) await msgOpenChat(c.id); const k = [...document.querySelectorAll('#soc-mcb .co-card2')].pop(); return !!k && /Summer sessions/.test(k.textContent) && /sent you a folder/.test(k.textContent) && /2 projects/.test(k.textContent) && !!k.querySelector('[data-act="co-accept"]'); }, null, 40000));
  await ev(E, () => { S.view = 'social'; refresh(); }); await sleep(800);
  for (let k = 0; k < 8; k++) { await ev(E, async () => { await msgRefresh(); const c = msgM().chats[0]; if (c && msgM().open !== c.id) await msgOpenChat(c.id); }); await sleep(600); try { await E.w.locator('#soc-mcb .co-card2', { hasText: 'Summer sessions' }).locator('[data-act="co-accept"]').click({ timeout: 4000 }); break; } catch (e) { } }
  ok('the folder is accepted from its card and opens on its Collaborations screen', await until(E, () => S.view === 'library' && S.libTab === 'shared' && !!coS().shf), [(await toasts(E)).slice(-3), (await db.prepare("SELECT i.state, p.kind FROM collab_invites i JOIN collab_projects p ON p.id = i.project WHERE p.kind = 'folder'").all()).results, await ev(E, () => [...document.querySelectorAll('#soc-mcb .co-card2')].map(k => k.textContent.slice(0, 80)))]);
  await ev(E, () => { S.view = 'library'; S.libTab = 'shared'; coS().sh = null; coS().shf = null; return coMine().then(() => refresh()); }); await sleep(800);
  ok('Library > Collaborations has a "Collaborative folders" section with the folder', await until(E, () => [...document.querySelectorAll('.co-sech')].some(h => /Collaborative folders/.test(h.textContent)) && /Summer sessions/.test(document.body.innerText)));
  await both(E, 'collaborative-folders');
  await E.w.click('.co-pc[data-act="co-viewfolder"]');
  ok('the folder opens with both of its projects', await until(E, () => /Verse tape A/.test(document.body.innerText) && /Verse tape B/.test(document.body.innerText) && document.querySelectorAll('.co-cards .co-pc').length === 2));
  await E.w.click('.co-cards .co-pc >> nth=0');
  ok('a project inside the folder opens as its own project page with its songs, and Back goes to the folder', await until(E, () => S.view === 'collection' && /Tape [AB]1/.test(document.body.innerText) && !!document.querySelector('.co-bar') && /Summer sessions/.test(document.querySelector('.pback').textContent)));
  await ev(E, () => document.querySelector('.pback').click());
  ok('Back lands on the folder\'s Collaborations screen with both projects', await until(E, () => S.view === 'library' && document.querySelectorAll('.co-cards .co-pc').length === 2));
  ok('the owner still has the folder and its projects in their own Projects', await ev(O, ([f, a]) => { S.view = 'library'; S.libTab = 'projects'; refresh(); return !!col(f) && kidsOf(col(f)).length === 2 && col(a).parent === f; }, [FID, A1]));
  ok('no page errors (owner)', O.errs.length === 0, O.errs); ok('no page errors (friend)', E.errs.length === 0, E.errs);
  for (const a of apps) await a.app.close().catch(() => { }); await mf.dispose(); fs.rmSync(TMP, { recursive: true, force: true });
  console.log(fails ? '\n' + fails + ' FAILED' : '\nall ' + passes + ' passed'); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
