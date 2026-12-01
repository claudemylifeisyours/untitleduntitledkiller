// Group projects (bh-collab, docs/plan-collab.md) end to end in the real Electron app: an owner and two collaborators, each in their own app window, signed in
// with DEV_AUTH tokens against one local Miniflare worker (the real backend/token-server with D1 and R2). Covers the invite link, a Social invite (a card in a chat,
// accepted from it), "Collaborations" (was Shared with me), role presets, per-area access (a hidden area's data never arrives), a collaborator folder (it asks who it is for), the
// profile-picture badge on drawer tiles, rows and quick-view tiles, a contribution (what, why, what for), the owner's Notifications > Projects, Commit (all or
// some parts), Keep as a version, Decline, Overwrite only when asked, locking someone out of their folder, removing people with and without a copy, and no page errors.
// Run (Linux): TMPDIR=/tmp/mt-co xvfb-run -a node desktop/test/collab.e2e.js     (build first: cd desktop && node make-page.js)
// Env: SHOTS (a folder: key screenshots, dark and light), ELECTRON, PLAYWRIGHT. The worker's modules need backend/token-server/node_modules (a symlink is fine).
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
  const U = { olivia: 'uolivia1:olivia@example.com', eddie: 'ueddie01:eddie@example.com', gina: 'ugina001:gina@example.com' };
  for (const [h, as, name, c1, c2] of [['olivia', U.olivia, 'Olivia Owner', [44, 92, 160], [235, 210, 180]], ['eddie', U.eddie, 'Eddie Engineer', [190, 80, 40], [250, 225, 190]], ['gina', U.gina, 'Gina Graphic', [40, 140, 90], [245, 235, 215]]]) {
    await call(as, '/v1/me/handle', { body: { handle: h } }); await call(as, '/v1/me/profile', { method: 'PUT', body: { name } }); await call(as, '/v1/me/avatar', { body: { data: dataUrl(avatar(c1, c2)) } }); }
  for (const [a, b] of [['uolivia1', 'ugina001'], ['ugina001', 'uolivia1']]) await db.prepare("INSERT INTO follows (follower, followee, at, state) VALUES (?, ?, ?, 'ok')").bind(a, b, Date.now()).run();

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

  const O = await open('olivia'), E = await open('eddie'), G = await open('gina');
  const WAV = [440, 550, 660, 770, 880].map(h => wav(h)), COVER = png(300, 300, (x, y) => [60 + (x >> 2), 40 + (y >> 2), 150]);

  /* ---------- the owner's project: songs, a demo, an instrumental, lyrics, a cover ---------- */
  const proj = await ev(O, async ([b64, cov]) => { const blob = (s, type) => new Blob([Uint8Array.from(atob(s), c => c.charCodeAt(0))], { type }), c = newProject('Night Drive'); c.artists = ['Olivia'];
    const mk = async (list, title, s, status) => { const f = new File([blob(s, 'audio/wav')], title + '.wav', { type: 'audio/wav' }), t = newTrack(f, title); t.dur = 1; t.status = status; t.ext = 'wav'; t.size = f.size; await DB.put(t.id, f); srcs[t.id] = URL.createObjectURL(f); S.tracks.push(t); list.push(t.id); return t; };
    c.tracks = []; c.cuts = []; c.inst = []; const a = await mk(c.tracks, 'Alpha', b64[0], 'final'), b = await mk(c.tracks, 'Bravo', b64[1], 'demo'), i = await mk(c.inst, 'Alpha instrumental', b64[2], 'final'); a.lyrics = 'PRIVATE LYRICS OF ALPHA';
    const cid = uid(), cb = blob(cov, 'image/png'); await DB.put('art:' + cid, cb); srcs['art:' + cid] = URL.createObjectURL(cb); c.covers = [{ id: cid }]; c.cover = cid; S.cols.push(c); save(); return { c: c.id, a: a.id, b: b.id, i: i.id, cover: cid }; }, [WAV.map(b => b.toString('base64')), COVER.toString('base64')]);
  const CID = proj.c;
  await ev(O, c => { S.view = 'collection'; S.colId = c; refresh(); }, CID); await sleep(800);
  const menuItems = async () => ev(O, () => [...document.querySelectorAll('#ctx > *')].filter(e => !e.classList.contains('ctx-sep')).map(e => e.textContent.trim()));
  const coFromMenu = async () => { await O.w.click('.pact [data-act="proj-more"]'); await sleep(300); const b = O.w.locator('#ctx .ctx-i.has-sub', { hasText: 'Share' }).first(); await b.hover(); await sleep(300); await O.w.locator('#ctxsub .ctx-i', { hasText: 'Collaborators' }).first().click(); };
  await O.w.click('.pact [data-act="proj-more"]'); await sleep(300); const rows0 = await menuItems();
  ok('the project menu stays short: 12 rows at most, and Share › holds Collaborators…', rows0.length <= 13 && rows0.some(r => /^Share/.test(r)) && await (async () => { await O.w.locator('#ctx .ctx-i.has-sub', { hasText: 'Share' }).first().hover(); await sleep(300); return /Collaborators/.test(await ev(O, () => (document.querySelector('#ctxsub') || {}).textContent || '')); })(), rows0);
  await O.w.keyboard.press('Escape'); await ev(O, () => { try { closeCtx(); } catch (e) { } });
  ok('the project page no longer has a separate Collaborators key', await ev(O, () => !document.querySelector('.pact .co-key')));
  await coFromMenu();
  ok('the Collaborators panel opens', await until(O, () => !!document.querySelector('#coov .co-dlg') && /Collaborators/.test(document.querySelector('#coov').textContent) && !!document.querySelector('#co-role')));
  ok('the owner publishes the project (what collaborators can see) to the worker', await until(O, () => /up to date/.test((document.querySelector('#co-msg') || {}).textContent || ''), null, 30000));
  const pid = (await db.prepare('SELECT id FROM collab_projects').first()).id;
  ok('the project is registered on the server and its areas are published', !!pid && (await mf.getR2Bucket('FILES').then(async R => (await R.list({ prefix: `collab/${pid}/area/` })).objects.length)) === 10);

  /* ---------- invite by link ---------- */
  ok('role presets: the list has the seven roles and Shared project (the preset used by Send for collaboration)', await ev(O, () => [...document.querySelectorAll('#co-role option')].map(o => o.textContent).join() === 'Engineer,Producer,Graphic Artist,Manager,Label,Songwriter,Collaborator,Shared project'));
  await O.w.selectOption('#co-role', 'engineer'); await O.w.selectOption('#co-days', '7'); await O.w.click('[data-act="co-mklink"]');
  ok('an invite link is made, with a copy button', await until(O, () => !!document.querySelector('#co-codev') && /\/collab\/join\//.test(document.querySelector('#co-codev').value) && !!document.querySelector('[data-act="co-copy"]')));
  const LINK = await ev(O, () => document.querySelector('#co-codev').value);
  ok('the waiting invites list shows the link with an end date and Revoke', await ev(O, () => /Invite link/.test(document.querySelector('#coov').textContent) && !!document.querySelector('[data-act="co-revoke"]') && /ends/.test(document.querySelector('.co-inv').textContent)));
  /* a revoked link no longer works: make one, revoke it, try it from Eddie */
  await O.w.selectOption('#co-role', 'label'); await O.w.click('[data-act="co-mklink"]'); await until(O, () => document.querySelectorAll('.co-inv').length === 2);
  const L2 = await ev(O, () => document.querySelector('#co-codev').value); await O.w.click('.co-inv:first-of-type [data-act="co-revoke"]'); await until(O, () => document.querySelectorAll('.co-inv').length === 1);
  { const code = L2.split('/').pop(), r = await call(U.eddie, '/v1/collab/invites/preview?code=' + code); ok('a revoked link is dead (410)', r.s === 410 && /revoked/.test(r.j.error), r); }
  /* Eddie joins with the link, from Library > Shared with me */
  await ev(E, () => { S.view = 'library'; S.libTab = 'shared'; refresh(); }); await sleep(600);
  ok('Eddie: Library has a Collaborations tab, empty at first', await until(E, () => /Collaborations/.test((document.querySelector('.lib-sub') || {}).textContent || '') && /Nothing sent to you yet/.test((document.querySelector('#main') || {}).textContent || '')));
  await ev(E, l => { window.askText = async () => l; window.askSure = async () => true; }, LINK); await E.w.click('[data-act="co-join"]');
  ok('Eddie: pasting the link joins the project (name, then Join) and lands on its page', await until(E, () => S.view === 'collection' && /Night Drive/.test((document.querySelector('#p-name') || {}).value || '')));
  await ev(E, () => { S.view = 'library'; S.libTab = 'shared'; refresh(); }); await until(E, () => !!document.querySelector('.co-pc'));
  ok('Collaborations shows the owner, with her picture, and Eddie\'s role', await ev(E, () => { const c = document.querySelector('.co-pc'); return /Olivia Owner/.test(c.textContent) && /Engineer/.test(c.textContent) && !!c.querySelector('.co-bdg img'); }));
  ok('the owner is told Eddie joined (Notifications > Projects)', (await call(U.olivia, '/v1/collab/notifications')).j.items.some(i => i.kind === 'joined' && /Eddie Engineer/.test(i.text)));

  /* ---------- rule number one: what Eddie (Engineer) is sent ---------- */
  await E.w.click('.co-pc'); await until(E, () => !!document.querySelector('.co-bar')); await ev(E, () => { coCurSh(); coFilesPaint(); });
  ok('Eddie: the shared project opens as the project page (read-only: his role, areas and nothing to edit)', await until(E, () => /Night Drive/.test((document.querySelector('#p-name') || {}).value || '') && /Engineer/.test(document.querySelector('.co-bar').textContent)));
  const eView = await ev(E, () => ({ heads: [...document.querySelectorAll('.co-sec h3')].map(h => h.textContent), areas: Object.keys(UI.co.sh.data.areas), raw: JSON.stringify(UI.co.sh.data), html: document.querySelector('#main').textContent, edit: document.querySelectorAll('#main input:not([type=search]):not([readonly]):not([disabled]), #main [contenteditable]').length }));
  ok('Eddie sees Songs, Demos, Instrumentals, Audio, Project files, Tracklist and Lyrics (the Engineer preset)', ['Songs', 'Demos', 'Instrumentals', 'Audio / stems', 'Project files', 'Tracklist & info', 'Lyrics & notes'].every(h => eView.heads.includes(h)), eView.heads);
  ok('Eddie does NOT get Cover Art, CDs or Marketing: their data is not in what was sent at all', !eView.areas.some(a => /coverart|cds|marketing/.test(a)) && !eView.raw.includes(proj.cover) && !/Cover 1/.test(eView.raw) && !eView.heads.some(h => /Cover Art|CDs|Marketing/.test(h)), eView.areas);
  const hid = await call(U.eddie, '/v1/collab/p/' + pid + '/file/art:' + proj.cover); ok('and the cover file itself is refused by the server (404)', hid.s === 404);
  ok('Eddie\'s copy is read-only: no editable fields on the page', eView.edit === 0, eView);
  ok('Eddie can play a song (a signed link, checked again by the server)', await (async () => { await E.w.click('.co-it [data-act="co-play"]'); return until(E, () => !!UI.co.aud.src && /\/v1\/collab\/s\//.test(UI.co.aud.src)); })());
  ok('Instrumentals is View & export: Download is offered there, not on Demos', await ev(E, () => { const secs = [...document.querySelectorAll('.co-sec')], f = n => secs.find(s => s.querySelector('h3').textContent === n); return !!f('Instrumentals').querySelector('[data-act="co-dl"]') && !f('Demos').querySelector('[data-act="co-dl"]'); }));
  ok('the server refuses a download of a View-only area (demos) and allows playing it', (await call(U.eddie, '/v1/collab/p/' + pid + '/file/' + proj.b + '?dl=1')).s === 404 && (await fetch(base + '/v1/collab/p/' + pid + '/file/' + proj.b, { headers: { authorization: 'Bearer dev:' + U.eddie } })).status === 200);
  await both(E, 'shared-with-me-project');

  /* ---------- a Social invite: a card in a chat, accepted from the card ---------- */
  await ev(O, () => coClose()); await ev(O, () => { S.view = 'social'; refresh(); }); await sleep(1200);
  await O.w.fill('#msg-pin', '1234'); await O.w.fill('#msg-pin2', '1234'); await O.w.click('[data-act="msg-setup"]');
  ok('owner: messages set up', await until(O, () => !!document.querySelector('#soc-ml .sm-search'), null, 40000));
  await ev(G, () => { S.view = 'social'; refresh(); }); await sleep(1200);
  await G.w.fill('#msg-pin', '5678'); await G.w.fill('#msg-pin2', '5678'); await G.w.click('[data-act="msg-setup"]');
  ok('gina: messages set up', await until(G, () => !!document.querySelector('#soc-ml .sm-search'), null, 40000));
  await ev(O, c => { S.view = 'collection'; S.colId = c; refresh(); }, CID); await sleep(700); await coFromMenu(); await until(O, () => !!document.querySelector('#co-fh'));
  await O.w.fill('#co-fh', '@gina'); await O.w.selectOption('#co-frole', 'graphic'); await O.w.click('[data-act="co-friend"]');
  ok('owner: the Social invite is sent, with a card in the chat', await until(O, () => /@gina was invited \(a card is in your chat/.test((document.querySelector('#co-msg') || {}).textContent || ''), null, 30000));
  ok('the invite is on the server for Gina, a notification too', (await call(U.gina, '/v1/collab/invites/mine')).j.invites.length === 1 && (await call(U.gina, '/v1/collab/notifications')).j.items.some(i => i.kind === 'invite'));
  await ev(G, async () => { await msgRefresh(); const M = msgM(); const c = M.chats[0]; if (c) await msgOpenChat(c.id); }); await sleep(800);
  ok('gina: the invite card shows in the chat with Accept and Decline', await until(G, async () => { await msgRefresh(); const c = msgM().chats[0]; if (c && msgM().open !== c.id) await msgOpenChat(c.id); return !!document.querySelector('#soc-mcb .co-card [data-act="co-accept"]') && !!document.querySelector('#soc-mcb .co-card [data-act="co-decline"]'); }, null, 40000));
  ok('the card names the project, the owner and the role', await ev(G, () => { const c = document.querySelector('#soc-mcb .co-card'); return /Night Drive/.test(c.textContent) && /Graphic Artist/.test(c.textContent) && /Olivia/.test(c.textContent); }));
  await both(G, 'invite-card-in-dm');
  await G.w.click('#soc-mcb .co-card [data-act="co-accept"]');
  ok('gina accepts from the card: it lands on the project page and the project is in Collaborations', await until(G, () => S.view === 'collection' && !!document.querySelector('.co-bar')) && (await call(U.gina, '/v1/collab/mine')).j.shared.length === 1);

  /* ---------- the Graphic Artist preset, and a different view ---------- */
  await ev(G, () => { S.view = 'library'; S.libTab = 'shared'; refresh(); }); await sleep(600); await until(G, () => !!document.querySelector('.co-pc')); await G.w.click('.co-pc');
  await until(G, () => !!document.querySelector('.co-bar')); await ev(G, () => { coCurSh(); coFilesPaint(); });
  const gView = await ev(G, () => ({ heads: [...document.querySelectorAll('.co-sec h3')].map(h => h.textContent), raw: JSON.stringify(UI.co.sh.data), text: document.querySelector('#coov').textContent }));
  ok('Gina (Graphic Artist) sees Cover Art and the tracklist, and no songs at all', gView.heads.includes('Cover Art') && gView.heads.includes('Tracklist & info') && !gView.heads.includes('Songs') && !gView.heads.includes('Lyrics & notes'), gView.heads);
  ok('Gina is never sent the songs, the demos or the lyrics (not even their names)', !/Alpha instrumental|PRIVATE LYRICS|alpha\.wav|Alpha\.wav/.test(gView.raw) && !/PRIVATE LYRICS/.test(gView.text), gView.raw.slice(0, 300));
  ok('Gina can see the cover picture through her signed link', await until(G, () => { const i = document.querySelector('img[data-co-img]'); return i && i.complete && i.naturalWidth > 0; }, null, 15000) || await (async () => { await ev(G, () => coImgs()); return until(G, () => { const i = document.querySelector('img[data-co-img]'); return i && i.complete && i.naturalWidth > 0; }, null, 15000); })());
  ok('Gina\'s server check: a song file is refused (404)', (await call(U.gina, '/v1/collab/p/' + pid + '/file/' + proj.a)).s === 404);

  /* ---------- the panel with people: roles and the per-area grid are editable ---------- */
  await ev(O, () => coClose()); await ev(O, c => { S.view = 'collection'; S.colId = c; refresh(); }, CID); await sleep(500); await coFromMenu();
  ok('people cards start closed (no area grid), with a summary line', await until(O, () => document.querySelectorAll('.co-mem').length === 2 && !document.querySelector('.co-mem [data-co-area]') && /Contribute|View|hidden/.test(document.querySelector('.co-mem .co-mn small').textContent)));
  await both(O, 'collaborators-closed');
  await O.w.click('.co-mem[data-co-m="ueddie01"] .co-mn'); await O.w.click('.co-mem[data-co-m="ugina001"] [data-act="co-tog"]');
  ok('clicking a card (or its arrow) opens it', await until(O, () => document.querySelectorAll('.co-mem.open').length === 2));
  ok('the panel lists both people with role and a grid of the ten areas', await until(O, () => document.querySelectorAll('.co-mem').length === 2 && document.querySelectorAll('.co-mem')[0].querySelectorAll('[data-co-area]').length === 10));
  const grid = await ev(O, () => { const m = [...document.querySelectorAll('.co-mem')].find(x => /Eddie/.test(x.textContent)); return Object.fromEntries([...m.querySelectorAll('[data-co-area]')].map(s => [s.dataset.coArea, s.value])); });
  ok('Eddie\'s grid is the Engineer preset', grid.songs === 'contribute' && grid.demos === 'view' && grid.instrumentals === 'export' && grid.audio === 'contribute' && grid.coverart === 'hidden' && grid.tracklist === 'view', grid);
  await both(O, 'collaborators-panel');
  /* change one area: Demos -> Hidden; Eddie's next load has no demos at all */
  await O.w.selectOption('.co-mem[data-co-m="ueddie01"] [data-co-area="demos"]', 'hidden');
  ok('changing one area makes the role Custom', await until(O, () => { const m = document.querySelector('.co-mem[data-co-m="ueddie01"]'); return m && /Custom/.test(m.querySelector('.co-mn small').textContent) && m.querySelector('[data-co-area="demos"]').value === 'hidden'; }));
  await ev(E, async () => { await coViewShared(UI.co.sh.pid); coCurSh(); coFilesPaint(); });
  ok('Eddie: Demos is gone from the page and from the data he received', await ev(E, () => !UI.co.sh.data.areas.demos && !/Demos/.test([...document.querySelectorAll('.co-sec h3')].map(h => h.textContent).join()) && !/Bravo\.wav/.test(JSON.stringify(UI.co.sh.data))));
  await O.w.selectOption('.co-mem[data-co-m="ueddie01"] [data-co-area="demos"]', 'view'); await sleep(600);
  await O.w.selectOption('.co-mem[data-co-m="ueddie01"] [data-co-role]', 'engineer'); await until(O, () => /Engineer/.test(document.querySelector('.co-mem[data-co-m="ueddie01"] .co-mn small').textContent)); await O.w.click('[data-act="co-close"]');

  /* ---------- a collaborator folder: it asks who it is for ---------- */
  await ev(O, c => { S.view = 'collection'; S.colId = c; refresh(); }, CID); await sleep(500); await O.w.keyboard.press('Control+Space'); await sleep(900);
  ok('the Content Drawer opens', await ev(O, () => drwOpenNow()));
  await sleep(500); await ev(O, () => { S.prefs.drwStyleAsked = 1; S.prefs.drwStyle = S.prefs.drwStyle || 'artist'; save(); if (UI.modal && UI.modal.kind === 'dstyle') closeModal(); }); /* the folder style question is asked once on first use */
  await ev(O, c => { drwGo(c); }, CID); await sleep(300);
  await ev(O, c => act('co-newfolder', { dataset: { k: c } }), CID);
  ok('New collaborator folder asks who it is for (only people who can contribute)', await until(O, () => !!document.querySelector('#cn-who') && [...document.querySelectorAll('#cn-who option')].map(o => o.textContent).join('|').includes('Eddie') && [...document.querySelectorAll('#cn-who option')].map(o => o.textContent).join('|').includes('Gina')));
  ok('...and in which area (only the areas they can contribute to; not the tracklist)', await ev(O, () => [...document.querySelectorAll('#cn-area option')].map(o => o.value).includes('songs') && !document.querySelector('#cn-area option[value="tracklist"]')));
  await O.w.selectOption('#cn-who', 'ueddie01'); await O.w.selectOption('#cn-area', 'songs'); await O.w.fill('#cn-name', 'Eddie mixes'); await O.w.click('[data-co-ask="yes"]');
  await sleep(800);
  ok('the folder is made for Eddie, and the drawer folder is his', await ev(O, c => { const f = drwOf(col(c)).folders.find(x => x.co); return !!f && f.name === 'Eddie mixes' && f.co.u === 'ueddie01'; }, CID));
  ok('the server has the folder for Eddie in Songs', (await db.prepare('SELECT * FROM collab_folders').all()).results.some(f => f.member === 'ueddie01' && f.area === 'songs' && f.name === 'Eddie mixes'));
  { const r = await call(U.olivia, '/v1/collab/p/' + pid + '/folders', { body: { area: 'coverart', name: 'x', member: 'ueddie01' } }); ok('a folder for an area the person can not contribute to is refused', r.s === 400, r); }
  await ev(O, c => { act('co-newfolder', { dataset: { k: c } }); }, CID); await until(O, () => !!document.querySelector('#cn-who')); await O.w.selectOption('#cn-who', 'ugina001'); await sleep(200); await O.w.fill('#cn-name', 'Gina covers'); await O.w.click('[data-co-ask="yes"]'); await sleep(900);
  ok('a folder for Gina in Cover Art', (await db.prepare('SELECT * FROM collab_folders').all()).results.some(f => f.member === 'ugina001' && f.area === 'coverart'));
  ok('the folder tile in the drawer carries Eddie\'s picture as a badge, poking out of its top-right corner', await ev(O, () => { drwGo(col(S.colId).id); return true; }) && await until(O, () => { const t = [...document.querySelectorAll('#cdrgrid .cdr-f')].find(x => /Eddie mixes/.test(x.textContent)); const b = t && t.querySelector('.co-bdg'); if (!b) return false; const r = b.getBoundingClientRect(), th = t.querySelector('.cdr-th').getBoundingClientRect(); return !!b.querySelector('img') && r.width >= 20 && r.width <= 24 && r.right > th.right - 4 && r.top < th.top + r.height / 2; }));
  ok('the badge is round, 22 px, with a panel-coloured ring', await ev(O, () => { const b = document.querySelector('#cdrgrid .co-bdg'), cs = getComputedStyle(b); return cs.borderRadius.includes('50%') && Math.round(b.getBoundingClientRect().width) === 22 && /rgb/.test(cs.boxShadow); }));

  /* ---------- Eddie: sees his folder, contributes (what, why, what for) ---------- */
  await ev(E, async () => { await coViewShared(UI.co.sh.pid); coCurSh(); coFilesPaint(); }); await sleep(400);
  ok('Eddie: Songs now says Your folder: Eddie mixes, with a Contribute button; View areas have none', await ev(E, () => { const secs = [...document.querySelectorAll('.co-sec')], f = n => secs.find(s => s.querySelector('h3').textContent === n); return /Eddie mixes/.test(f('Songs').textContent) && !!f('Songs').querySelector('[data-act="co-contrib"]') && !f('Instrumentals').querySelector('[data-act="co-contrib"]') && !f('Lyrics & notes').querySelector('[data-act="co-contrib"]'); }));
  await E.w.click('#coov [data-act="co-contrib"][data-k="songs"]');
  ok('the contribution form opens (folder, item, files, what, why, what for)', await until(E, () => !!document.querySelector('#cf-what') && !!document.querySelector('#cf-why') && !!document.querySelector('#cf-for') && !!document.querySelector('#cf-item') && /Eddie mixes/.test(document.querySelector('.co-form').textContent)));
  await E.w.click('[data-act="co-submit"]'); ok('sending with nothing filled in asks for it', await until(E, () => /Describe the changes and the reason/.test((document.querySelector('#cf-err') || {}).textContent || '')));
  await E.w.fill('#cf-what', 'Louder vocals in the second verse'); await E.w.fill('#cf-why', 'They were buried under the guitars'); await E.w.click('[data-act="co-submit"]');
  ok('a contribution needs a file', await until(E, () => /Choose at least one file/.test((document.querySelector('#cf-err') || {}).textContent || '')));
  await chooseFiles(E, [{ name: 'Alpha mix 2.wav', buf: WAV[3] }, { name: 'Alpha vocal stem.wav', buf: WAV[4] }], '[data-act="co-pick"]');
  ok('two files wait in the form', await until(E, () => document.querySelectorAll('.co-fc').length === 2));
  await ev(E, async () => { const mk = (path, txt) => { const f = new File([txt], path.split('/').pop()); Object.defineProperty(f, 'webkitRelativePath', { value: path }); return f; }; await coAddFolder([mk('Alpha FLP/Alpha.flp', 'flp'), mk('Alpha FLP/Samples/kick.wav', 'kick'), mk('Alpha FLP/Samples/snare.wav', 'snare')]); });
  ok('Choose folder: the folder is zipped into one package (name.zip, 3 files) with its folder structure', await until(E, () => { const c = [...document.querySelectorAll('.co-fc')].pop(); return document.querySelectorAll('.co-fc').length === 3 && /Alpha FLP\.zip/.test(c.textContent) && /3 files/.test(c.textContent); }) && await ev(E, async () => { const f = coS().form.files[2], z = await JSZip.loadAsync(f.blob); return f.type === 'application/zip' && !!z.file('Alpha FLP/Samples/kick.wav') && !!z.file('Alpha FLP/Alpha.flp'); }) && await ev(E, () => !!document.querySelector('[data-act="co-pickdir"]')));
  await E.w.click('.co-fc:nth-child(3) [data-act="co-rmfile"]'); await until(E, () => document.querySelectorAll('.co-fc').length === 2);
  await ev(E, () => { const dt = new DataTransfer(); dt.items.add(new File(['x'], 'Dropped take.wav', { type: 'audio/wav' })); document.querySelector('.co-form').dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt })); });
  ok('dropping a file on the Contribute window adds it', await until(E, () => /Dropped take\.wav/.test([...document.querySelectorAll('.co-fc')].map(x => x.textContent).join())));
  await E.w.click('.co-fc:nth-child(3) [data-act="co-rmfile"]'); await until(E, () => document.querySelectorAll('.co-fc').length === 2);
  const store0 = { o: (await db.prepare("SELECT bytes FROM cloud_users WHERE uid = 'uolivia1'").first()).bytes, e: ((await db.prepare("SELECT bytes FROM cloud_users WHERE uid = 'ueddie01'").first()) || { bytes: 0 }).bytes };
  await E.w.selectOption('#cf-item', proj.a); await E.w.selectOption('#cf-for', 'Mixing improvements'); await both(E, 'contribution-form'); await E.w.click('[data-act="co-submit"]');
  ok('Eddie sent it: the form closes and the owner is named', await until(E, () => !document.querySelector('#coov') && (window.__t || []).some(t => /Sent to Olivia Owner/.test(t))));
  const c1 = (await db.prepare('SELECT * FROM collab_contribs').all()).results[0];
  ok('the server holds it: who, role, item, what, why, what for, pending, two files', c1 && c1.member === 'ueddie01' && c1.role === 'engineer' && c1.item === proj.a && c1.what === 'Louder vocals in the second verse' && /buried/.test(c1.why) && c1.for_what === 'Mixing improvements' && c1.status === 'pending' && JSON.parse(c1.files).length === 2, c1);
  { const ob = (await db.prepare("SELECT bytes FROM cloud_users WHERE uid = 'uolivia1'").first()) || {}, eb = (await db.prepare("SELECT bytes FROM cloud_users WHERE uid = 'ueddie01'").first()) || { bytes: 0 }, R = await mf.getR2Bucket('FILES'), n = (await R.list({ prefix: 'users/uolivia1/collab/' })).objects.reduce((a, o) => a + o.size, 0);
    ok('it counts against the OWNER\'s storage, not Eddie\'s', n > 0 && ob.bytes - store0.o >= n && eb.bytes === store0.e, { ob, eb, n, store0 }); }
  ok('Eddie sees on the page that his contribution is waiting for the owner', await ev(E, () => /1 contribution · waiting for Olivia/.test(document.querySelector('.co-bar').textContent)));
  await ev(E, () => { coCurSh(); coFilesPaint(); });
  ok('Eddie sees it in his list: waiting for the owner', await ev(E, () => /Louder vocals/.test(document.querySelector('.co-mine').textContent) && /Waiting for the owner/.test(document.querySelector('.co-mine').textContent)));

  /* ---------- the owner: Notifications > Projects, the badge in the folder, review ---------- */
  await ev(O, () => coSync(true)); await sleep(1500);
  ok('the owner\'s drawer: Eddie\'s files arrive in his folder, each with his badge (icon view)', await ev(O, () => { const c = col(S.colId), f = drwOf(c).folders.find(x => x.co); drwGo(drwLoc(c.id, f.id)); return true; }) && await until(O, () => { const t = [...document.querySelectorAll('#cdrgrid .cdr-a:not(.cdr-f)')]; return t.length === 2 && t.every(x => !!x.querySelector('.co-bdg img')); }, null, 15000));
  ok('...the badge pokes out of the tile\'s top-right corner', await ev(O, () => { const t = document.querySelector('#cdrgrid .cdr-a:not(.cdr-f)'), b = t.querySelector('.co-bdg'), th = t.querySelector('.cdr-th').getBoundingClientRect(), r = b.getBoundingClientRect(); return r.right > th.right - 2 && r.top < th.top + 6 && r.left > th.right - 30; }));
  await both(O, 'collaborator-folder-badges');
  await ev(O, () => { S.cd.drawerView = 'list'; drwPaint(); });
  ok('...and on list rows (Details view)', await until(O, () => { const t = [...document.querySelectorAll('#cdrgrid.cdr-det .cdr-a:not(.cdr-f)')]; return t.length === 2 && t.every(x => !!x.querySelector('.co-bdg')); }));
  await ev(O, () => { S.cd.drawerView = 'icons'; drwPaint(); });
  await ev(O, () => { S.view = 'library'; S.libTab = 'projects'; refresh(); }); await sleep(900);
  ok('Library has a Notifications tab with an unread count (owner: project notifications live in the Library)', await until(O, () => { const b = [...document.querySelectorAll('[data-act="libtab"], .libtabs button, .ltabs button, button')].find(x => /^Notifications/.test(x.textContent.trim())); return !!b && /\d/.test(b.textContent); }));
  await ev(O, () => { S.libTab = 'notifs'; refresh(); }); await sleep(900);
  ok('Projects lists Eddie\'s contribution with a Review button', await until(O, () => [...document.querySelectorAll('.nt-co')].some(n => /Eddie Engineer sent a contribution/.test(n.textContent) && !!n.querySelector('[data-act="co-review"]'))));
  ok('...and who joined', await ev(O, () => [...document.querySelectorAll('.nt-co')].some(n => /Gina Graphic joined/.test(n.textContent))));
  await O.w.click('.nt-co [data-act="co-review"]');
  ok('Review shows who, role, area, what, why, what for, and each part with a player', await until(O, () => { const d = document.querySelector('.co-rev'); return d && /Eddie Engineer/.test(d.textContent) && /Engineer/.test(d.textContent) && /Louder vocals/.test(d.textContent) && /buried/.test(d.textContent) && /Mixing improvements/.test(d.textContent) && d.querySelectorAll('.co-parts li').length === 2 && d.querySelectorAll('.co-parts audio').length === 2; }));
  await both(O, 'review-and-commit');
  const orig = await sha(O, proj.a);
  /* commit only one of two parts, without Overwrite */
  await O.w.uncheck('[data-co-part="f1"]'); ok('the button says how many are selected', await ev(O, () => /Commit 1 selected/.test(document.querySelector('[data-act="co-decide"][data-k="commit"]').textContent)));
  ok('Overwrite is off by default', await ev(O, () => document.querySelector('#co-over').checked === false));
  await O.w.click('[data-act="co-decide"][data-k="commit"]');
  ok('committing part of it: partial on the server, the committed part recorded', await until(O, async () => true) && await (async () => { await sleep(1500); const r = (await db.prepare('SELECT * FROM collab_contribs').first()); return r.status === 'partial' && JSON.parse(r.parts_done).join() === 'f0'; })());
  const a1 = await ev(O, a => { const t = trk(a); return { n: (t.versions || []).length, active: t.ver === t.id, by: t.coBy, v: (t.versions || [])[0] }; }, proj.a);
  ok('the commit is a NEW VERSION of Alpha and the project uses it; the original is still there', a1.n === 1 && !a1.active && a1.by === 'ueddie01' && (await sha(O, proj.a)) === orig, a1);
  ok('...and its history says Overwrite was not used', !JSON.parse((await db.prepare('SELECT history FROM collab_contribs').first()).history)[0].overwrite);
  ok('the drawer items of that contribution say it is partly committed', await ev(O, id => { const D = drwOf(col(S.colId)), its = Object.values(D.items).filter(i => i.cid === id); return its.length === 2 && its.every(i => i.cst === 'partial'); }, c1.id));
  /* commit the rest */
  await ev(O, () => { const x = coS(); coReview(Object.keys(x.owned)[0], x.owned[Object.keys(x.owned)[0]].contribs[0].id); }); await until(O, () => !!document.querySelector('.co-rev'));
  ok('the committed part shows as committed, the other is still ticked', await ev(O, () => /committed/.test(document.querySelector('.co-parts li.done').textContent) && document.querySelector('[data-co-part="f1"]').checked));
  await O.w.click('[data-act="co-decide"][data-k="commit"]'); await sleep(1500);
  ok('the rest is committed: the contribution is committed', (await db.prepare('SELECT * FROM collab_contribs').first()).status === 'committed' && JSON.parse((await db.prepare('SELECT history FROM collab_contribs').first()).history).length === 2);
  ok('Alpha has both versions from Eddie, the original is intact', (await ev(O, a => trk(a).versions.length, proj.a)) === 2 && (await sha(O, proj.a)) === orig);
  ok('the quick view shows Eddie\'s badge on Alpha', await ev(O, c => { const h = qdrawHTML(c, 'songs'); const d = document.createElement('div'); d.innerHTML = h; return !!d.querySelector('.qd-t .co-bdg') && /ueddie01/.test(h); }, CID));
  /* decline / keep / overwrite, with three more contributions */
  const sendFrom = async (who, area, folder, item, what, files) => { const r = await call(U[who], '/v1/collab/p/' + pid + '/contribs', { body: { area, folder, item, what, why: 'because ' + what, forWhat: 'Arrangement change', files: files.map(f => ({ name: f.name, size: f.buf.length, type: f.type })) } }); if (r.s !== 200) return r;
    for (let i = 0; i < files.length; i++) { const t = await call(U[who], `/v1/collab/p/${pid}/contribs/${r.j.id}/files/${i}/ticket`, { body: {} }); await fetch(base + t.j.url, { method: 'PUT', body: files[i].buf }); } await call(U[who], `/v1/collab/p/${pid}/contribs/${r.j.id}/submit`, { body: {} }); return r; };
  const FE = (await db.prepare('SELECT id FROM collab_folders WHERE member = ?').bind('ueddie01').first()).id, FG = (await db.prepare('SELECT id FROM collab_folders WHERE member = ?').bind('ugina001').first()).id;
  const cDec = await sendFrom('eddie', 'songs', FE, proj.b, 'Bravo: new arrangement', [{ name: 'Bravo arr.wav', type: 'audio/wav', buf: WAV[1] }]);
  const cKeep = await sendFrom('eddie', 'songs', FE, proj.b, 'Bravo: stems', [{ name: 'Bravo stems.wav', type: 'audio/wav', buf: WAV[2] }]);
  const cOver = await sendFrom('eddie', 'songs', FE, proj.a, 'Alpha: final master', [{ name: 'Alpha master.wav', type: 'audio/wav', buf: wav(1000, 2) }]);
  await ev(O, () => coSync(true)); await sleep(1500);
  const rv = async (cid, fn) => { await ev(O, x => coReview(x.p, x.c), { p: pid, c: cid }); await until(O, () => !!document.querySelector('.co-rev')); if (fn) await fn(); };
  await rv(cDec.j.id); await O.w.click('[data-act="co-decide"][data-k="decline"]'); await sleep(1500);
  ok('Decline: it stays in Eddie\'s folder marked declined, and Bravo is untouched', (await db.prepare('SELECT status FROM collab_contribs WHERE id = ?').bind(cDec.j.id).first()).status === 'declined' && await ev(O, b => (trk(b).versions || []).length === 0, proj.b) && await ev(O, () => [...drwOf(col(S.colId)).ups].some(u => drwOf(col(S.colId)).items[u.src].cst === 'declined')));
  ok('a declined contribution cannot be committed afterwards', (await call(U.olivia, `/v1/collab/p/${pid}/contribs/${cDec.j.id}/decide`, { body: { action: 'commit' } })).s === 409);
  await rv(cKeep.j.id); await O.w.click('[data-act="co-decide"][data-k="keep"]'); await sleep(1500);
  ok('Keep as a version: Bravo gets a version, the project keeps using the original', (await db.prepare('SELECT status FROM collab_contribs WHERE id = ?').bind(cKeep.j.id).first()).status === 'kept' && await ev(O, b => { const t = trk(b); return (t.versions || []).length === 1 && t.ver === t.id; }, proj.b));
  const before2 = await sha(O, proj.a);
  await rv(cOver.j.id); await O.w.check('#co-over'); await O.w.click('[data-act="co-decide"][data-k="commit"]'); await sleep(1800);
  ok('Overwrite, only because the owner ticked it: Alpha\'s own file is replaced, and the server history says so', (await sha(O, proj.a)) !== before2 && JSON.parse((await db.prepare('SELECT history FROM collab_contribs WHERE id = ?').bind(cOver.j.id).first()).history)[0].overwrite === true);
  ok('...while the earlier commits (no Overwrite) never replaced anything', !JSON.parse((await db.prepare('SELECT history FROM collab_contribs WHERE id = ?').bind(c1.id).first()).history).some(h => h.overwrite));

  /* ---------- Gina: a cover idea, committed; the badge on the quick view cover ---------- */
  await ev(G, async () => { await coViewShared(UI.co.sh.pid); coCurSh(); coFilesPaint(); });
  await G.w.click('#coov [data-act="co-contrib"][data-k="coverart"]'); await until(G, () => !!document.querySelector('#cf-what'));
  await chooseFiles(G, [{ name: 'cover idea.png', type: 'image/png', buf: COVER }], '[data-act="co-pick"]'); await G.w.fill('#cf-what', 'A new cover idea'); await G.w.fill('#cf-why', 'Warmer colours'); await G.w.selectOption('#cf-for', 'New cover idea'); await G.w.click('[data-act="co-submit"]');
  ok('Gina sent a cover idea', await until(G, () => !document.querySelector('#coov') && (window.__t || []).some(t => /Sent to Olivia/.test(t))));
  await ev(O, () => coSync(true)); await sleep(1500); const gc = (await db.prepare("SELECT id FROM collab_contribs WHERE member = 'ugina001'").first()).id;
  await rv(gc); await O.w.click('[data-act="co-decide"][data-k="commit"]'); await sleep(1800);
  ok('the cover idea is committed: it is a new cover of the project, from Gina', await ev(O, c => { const x = col(c); return x.covers.length === 2 && !!x.covers.find(v => v.coBy === 'ugina001') && x.cover === x.covers.find(v => v.coBy === 'ugina001').id; }, CID));
  ok('quick view: Gina\'s badge is on her cover tile', await ev(O, c => { const d = document.createElement('div'); d.innerHTML = qdrawHTML(c, 'cov'); return d.querySelectorAll('.qd-t .co-bdg').length === 1; }, CID));
  await ev(O, c => { S.view = 'collection'; S.colId = c; refresh(); act('qd-open', { dataset: { id: c } }); }, CID); await sleep(900);
  ok('the real quick view opens with the badge on the song tile', await ev(O, () => { act('qd-go', { dataset: { k: 'songs' } }); return true; }) && await until(O, () => !!document.querySelector('#modal .qd-t .co-bdg, #qdrawer .qd-t .co-bdg')));
  await both(O, 'quick-view-badge'); await ev(O, () => closeModal());

  /* ---------- lock Eddie out of his folder ---------- */
  await ev(O, () => { S.view = 'library'; S.libTab = 'projects'; refresh(); }); await ev(O, c => { S.view = 'collection'; S.colId = c; refresh(); }, CID); await sleep(500);
  const loc = await ev(O, () => { const c = col(S.colId), f = drwOf(c).folders.find(x => x.co && x.co.u === 'ueddie01'); return drwLoc(c.id, f.id); });
  await ev(O, l => act('co-lockfolder', { dataset: { k: l } }), loc); await sleep(1200);
  ok('Lock: the folder is locked on the server and still here for the owner, read-only', (await db.prepare('SELECT locked FROM collab_folders WHERE id = ?').bind(FE).first()).locked === 1 && await ev(O, l => { const f = drwFolder(col(S.colId), drwParse(l).fid); return f.co.l === 1 || f.co.l === true; }, loc));
  ok('...its contributions are still in the owner\'s drawer', await ev(O, () => Object.values(drwOf(col(S.colId)).items).filter(i => i.by === 'ueddie01').length >= 3));

  /* ---------- the Track Menu: collaborator folders and the song's zipped loop package ---------- */
  await ev(O, ([c, a]) => { closeModal(); const t = trk(a); t.links = [{ daw: 'fl', path: 'C:\\Music\\Alpha loops.zip', role: 'Song', part: 's', at: Date.now() }]; save(); openModal('trackmenu', a); }, [CID, proj.a]); await sleep(500);
  ok('the Track Menu has a Collaborators folder with Eddie\'s folder and his picture badge', await ev(O, () => { const f = document.querySelector('#modal .tm-fold[data-fold="co"]'); return !!f && f.open && !!f.querySelector('.co-tmf .co-bdg') && /Eddie mixes/.test(f.textContent); }));
  ok('a zip that is only a path on this computer asks to keep a copy before it can be shared', await ev(O, () => /Keep a copy/.test((document.querySelector('#modal .tm-fold[data-fold="co"]') || {}).textContent || '')));
  await both(O, 'track-menu-collaborators');
  { const [ch] = await Promise.all([O.w.waitForEvent('filechooser'), O.w.click('#modal [data-act="co-zipcopy"]')]); await ch.setFiles({ name: 'Alpha loops.zip', mimeType: 'application/zip', buffer: Buffer.from('PK-ZIPPED-LOOP-PACKAGE') }); }
  ok('the copy is kept, linked to the song, and offered under Project files', await until(O, a => { const L = (trk(a).links || [])[0]; return !!(L && L.file); }, proj.a));
  const zk = await ev(O, a => drwCK(trk(a).links[0].file), proj.a);
  ok('the package is published in the Project files area, next to Alpha', await (async () => { for (let i = 0; i < 40; i++) { const r = (await db.prepare("SELECT * FROM collab_files WHERE area = 'projectfiles' AND key = ?").bind(zk).first()); if (r && r.item === proj.a && r.name === 'Alpha loops.zip') return true; await sleep(500); } return false; })());
  { const dl = async who => { const r = await fetch(base + '/v1/collab/p/' + pid + '/file/' + encodeURIComponent(zk) + '?dl=1', { headers: { authorization: 'Bearer dev:' + who } }); return { s: r.status, t: r.ok ? await r.text() : '' }; };
    await until(O, () => true); let got = await dl(U.eddie); for (let i = 0; i < 20 && got.s !== 200; i++) { await sleep(500); got = await dl(U.eddie); }
    ok('Eddie (Project files: Contribute) downloads the zipped loop package', got.s === 200 && got.t === 'PK-ZIPPED-LOOP-PACKAGE', got);
    ok('Gina (Project files hidden) gets 404 for it, and does not see it listed', (await dl(U.gina)).s === 404 && !JSON.stringify((await call(U.gina, '/v1/collab/p/' + pid)).j).includes('Alpha loops')); }
  ok('the quick path: a collaborator folder opens in the Content Drawer from the Track Menu', await (async () => { await O.w.click('#modal .co-tmf'); await sleep(700); return await ev(O, () => !UI.modal && drwOpenNow() && !!drwParse(DRW.loc).fid); })());
  await ev(O, () => { try { dwOpen(false); } catch (e) { } });
  await ev(E, async () => { await coViewShared(UI.co.sh.pid); coCurSh(); coFilesPaint(); });
  ok('Eddie: the folder and his contributions are gone from his view, and the Contribute button with them', await ev(E, () => UI.co.sh.data.folders.length === 0 && UI.co.sh.data.contribs.length === 0 && !document.querySelector('[data-act="co-contrib"]')));
  ok('Eddie: the server refuses a new contribution into the locked folder (403)', (await call(U.eddie, '/v1/collab/p/' + pid + '/contribs', { body: { area: 'songs', folder: FE, item: proj.a, what: 'x', why: 'y', files: [{ name: 'a.wav', size: 3 }] } })).s === 403);
  ok('Eddie can still see and play the songs he is allowed (only his folder is locked)', await ev(E, () => !!UI.co.sh.data.areas.songs && UI.co.sh.data.areas.songs.items.length === 1 && !!UI.co.sh.data.areas.demos));
  await ev(O, l => act('co-lockfolder', { dataset: { k: l } }), loc); await sleep(1000);
  ok('Unlock brings it back for Eddie', (await call(U.eddie, '/v1/collab/p/' + pid)).j.folders.length === 1);

  /* ---------- remove people: with a copy, and without ---------- */
  { const r = await ev(O, async (cid) => { const c = col(cid), t = colTracks(c)[0], out = []; S.coSeen = S.coSeen || {};
      for (const [i, name] of [[0, 'Alpha v2.flp'], [1, 'Alpha live.als']]) { const k = 'coseen-test-' + i; await DB.put(k, new Blob([name])); S.coSeen['xflp:' + i] = k; }
      { const z = new JSZip(); z.file('Alpha Logic/Alpha.logicx/Alternatives/000/ProjectData', 'x'); z.file('Alpha Logic/Audio Files/vox.wav', 'y'); await DB.put('coseen-test-2', await z.generateAsync({ type: 'blob' })); S.coSeen['xflp:2'] = 'coseen-test-2'; }
      const n0 = (t.links || []).length; await coApply({ c, x: { id: 'xflp', area: 'projectfiles', item: t.id, member: 'ueddie01', files: [{ n: 0, name: 'Alpha v2.flp' }, { n: 1, name: 'Alpha live.als' }, { n: 2, name: 'Alpha Logic.zip' }] }, pid: 'p' }, ['f0', 'f1', 'f2']);
      return { added: t.links.length - n0, daws: t.links.slice(n0).map(l => l.daw), paths: t.links.slice(n0).map(l => l.path), def: t.linkDef === t.links.length - 1, old: n0 === 0 || !!t.links[n0 - 1] }; }, CID);
    ok('an updated FLP, an Ableton set and a zipped Logic folder (DAW found inside) from a collaborator becomes a new project file version on the song; the old one is kept', r.added === 3 && r.daws.join() === 'fl,ableton,logic' && r.paths.join() === 'Alpha v2.flp,Alpha live.als,Alpha Logic.zip' && r.def && r.old, r); }
  await ev(O, c => { S.view = 'collection'; S.colId = c; refresh(); }, CID); await sleep(500); await coFromMenu(); await until(O, () => document.querySelectorAll('.co-mem').length === 2);
  await O.w.click('.co-mem[data-co-m="ugina001"] [data-act="co-remove"]');
  ok('Remove asks, with the option to send them a copy of their contributions (off by default)', await until(O, () => !!document.querySelector('.co-ask #co-copy') && document.querySelector('#co-copy').checked === false && /Send them a copy of their contributions/.test(document.querySelector('.co-ask').textContent)));
  await both(O, 'remove-member-ask');
  await O.w.check('#co-copy'); await O.w.click('[data-co-ask="yes"]');
  ok('Gina is removed (with a copy)', await until(O, () => document.querySelectorAll('.co-mem').length === 1, null, 15000) && (await call(U.gina, '/v1/collab/p/' + pid)).s === 404 && (await call(U.gina, '/v1/collab/mine')).j.shared.length === 0);
  ok('...her folder stays with the owner, locked', (await db.prepare('SELECT locked FROM collab_folders WHERE member = ?').bind('ugina001').first()).locked === 1);
  await ev(G, () => coSync(true)); await sleep(1500);
  ok('Gina gets a copy of her own contribution in her own Content Drawer', await ev(G, () => { const c = S.cols.find(x => x.coCopyOf === 'Night Drive'); return !!c && drwOf(c).ups.length === 1 && /cover idea/.test(drwOf(c).ups[0].name); }));
  ok('...and her project is no longer in Collaborations', await ev(G, async () => { await coMine(); return coS().mine.shared.length === 0; }));
  await O.w.click('.co-mem[data-co-m="ueddie01"] [data-act="co-remove"]'); await until(O, () => !!document.querySelector('.co-ask')); await O.w.click('[data-co-ask="yes"]');
  ok('Eddie is removed (no copy)', await until(O, () => document.querySelectorAll('.co-mem').length === 0, null, 15000) && (await call(U.eddie, '/v1/collab/p/' + pid)).s === 404 && (await call(U.eddie, '/v1/collab/copies')).j.copies.length === 0);
  ok('Eddie\'s old signed links and files stop working at once', (await call(U.eddie, '/v1/collab/p/' + pid + '/file/' + proj.a)).s === 404);
  ok('the owner keeps everything Eddie contributed', await ev(O, () => Object.values(drwOf(col(S.colId)).items).filter(i => i.by === 'ueddie01').length >= 3) && (await db.prepare("SELECT COUNT(*) n FROM collab_contribs WHERE member = 'ueddie01'").first()).n === 4);
  await ev(E, async () => { await coSync(true); });
  ok('Eddie\'s Collaborations is empty again', await ev(E, async () => { await coMine(); return coS().mine.shared.length === 0; }));

  /* ---------- no page errors ---------- */
  for (const o of apps) { const e = o.errs.filter(x => !/ERR_FILE_NOT_FOUND|sounds\//.test(x)); ok(`no page errors (${o.who})`, !e.length, e); }
  for (const o of apps) await o.app.close().catch(() => { });
  fs.rmSync(TMP, { recursive: true, force: true }); await mf.dispose();
  console.log(fails ? `\n${fails} failed, ${passes} passed` : `\nall ${passes} passed`); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
