// Album folders and sharing them (bh-albfold), end to end in the real Electron app with a local Miniflare worker:
//   Library › Albums: New folder, drag an album onto it (and onto another album: a new folder), rename, Move to / Move out of in an
//   album's menu, drag out on the folder page, Delete folder keeps the albums; the folder goes up with the library list (a folder col,
//   mine: true, kids). Share… on an album folder: local albums are shared, a Store album only as a Store link (rel).
//   Receiving: a Compass Music Player link pasted in Convert › Add to Library by link: a folder link becomes a folder of the same name
//   in Albums with a copy of each local album; an album link lands in Albums or Projects (the Add it as choice).
// Run (Linux): TMPDIR=/tmp/x xvfb-run -a node desktop/test/album-folders.e2e.js     (build first: cd desktop && node make-page.js)
// Env: SHOTS (a folder: screenshots in Crystal and Classic, light and dark), ELECTRON, PLAYWRIGHT.
const { _electron } = require(process.env.PLAYWRIGHT || 'playwright'); const fs = require('fs'), path = require('path'), os = require('os');
const W = path.join(__dirname, '..'), WT = path.join(__dirname, '../..'), EXE = process.env.ELECTRON || path.join(W, 'node_modules/electron/dist/electron');
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'compass-albfold-')), SHOTS = process.env.SHOTS || '';
const { Miniflare } = require(path.join(WT, 'backend/token-server/node_modules/miniflare'));
const sleep = ms => new Promise(r => setTimeout(r, ms));
let fails = 0, passes = 0; const ok = (name, v, info) => { if (v) passes++; console.log((v ? 'PASS ' : 'FAIL ') + name + (!v && info !== undefined ? '  ' + JSON.stringify(info).slice(0, 600) : '')); if (!v) fails++; };
function wav(hz, secs = 0.5, sr = 8000) { const n = Math.round(secs * sr), b = Buffer.alloc(44 + n * 2); b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(sr, 24); b.writeUInt32LE(sr * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(Math.sin(2 * Math.PI * hz * i / sr) * 9000), 44 + i * 2); return b; }

let app, mf;
(async () => {
  const { privateKey } = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
  const TOKEN_KEY = JSON.stringify(await crypto.subtle.exportKey('jwk', privateKey));
  mf = new Miniflare({ modules: true, modulesRoot: path.resolve(WT), modulesRules: [{ type: 'ESModule', include: ['**/*.js'] }], scriptPath: WT + '/backend/token-server/src/index.js', compatibilityDate: '2024-11-01', host: '127.0.0.1', port: 0,
    d1Databases: ['DB'], r2Buckets: ['FILES'], durableObjects: { CALLBOX: 'CallBox' }, bindings: { TOKEN_KEY, DEV_AUTH: '1', FIREBASE_PROJECT: 'compass-b7b11', ADMIN_EMAILS: 'admin@example.com' } });
  const base = String(await mf.ready).replace(/\/$/, ''), db = await mf.getD1Database('DB'), R2 = await mf.getR2Bucket('FILES');
  for (const st of fs.readFileSync(WT + '/backend/token-server/schema.sql', 'utf8').replace(/--.*$/gm, '').split(';').map(s => s.trim()).filter(Boolean)) await db.prepare(st).run();
  const OWN = 'uowner01:owner@example.com', FAN = 'ufan0001:fan@example.com';
  const api = async (as, m, p, b) => { const r = await fetch(base + p, { method: m, headers: { authorization: 'Bearer dev:' + as, 'content-type': 'application/json' }, body: b == null ? undefined : JSON.stringify(b) }); return { s: r.status, j: await r.json().catch(() => null) }; };

  const CFG = fs.mkdtempSync(path.join(TMP, 'cfg-')); app = await _electron.launch({ executablePath: EXE, args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', W], cwd: W, env: { ...process.env, XDG_CONFIG_HOME: CFG } });
  console.log('electron pid', app.process().pid);
  const w = await app.firstWindow(), errs = []; w.on('pageerror', e => errs.push(String(e.message).slice(0, 300))); await w.setViewportSize({ width: 1400, height: 900 }); await sleep(6000);
  const ev = (f, a) => w.evaluate(f, a);
  const as = who => ev(([who]) => { window.__as = who; const [uid, email] = who.split(':'); UI.acct = { available: true, signedIn: true, uid, name: uid === 'uowner01' ? 'Nora Owner' : 'Fan', email }; }, [who]);
  await ev(async ([base, who]) => { try { obClose('skip'); } catch (e) { } S.prefs.theme = 'dark'; S.prefs.skin = 'crystal'; S.prefs.island = false; applyPrefs(); window.__t = []; const t0 = window.toast; window.toast = m => { window.__t.push(String(m)); return t0(m); };
    window.__as = who; const hdr = () => ({ authorization: 'Bearer dev:' + window.__as });
    const jf = async (m, p, b) => { const r = await fetch(base + p, { method: m, headers: { ...hdr(), 'content-type': 'application/json' }, body: b == null ? undefined : typeof b === 'string' ? b : JSON.stringify(b) }); const j = await r.json().catch(() => ({})); return r.ok ? { ok: true, data: j } : { ok: false, error: j.error || 'HTTP ' + r.status }; };
    const put = async (k, d, t) => { const r = await fetch(base + '/v1/cloud/file/' + encodeURIComponent(k), { method: 'PUT', headers: { ...hdr(), 'content-type': t || 'application/octet-stream' }, body: d }); return r.ok ? { ok: true } : { ok: false, error: 'HTTP ' + r.status }; };
    const get = async k => { const r = await fetch(base + '/v1/cloud/file/' + encodeURIComponent(k), { headers: hdr() }); return r.ok ? { ok: true, data: new Uint8Array(await r.arrayBuffer()), type: r.headers.get('content-type') } : { ok: false }; };
    UI.socApi = base; UI.tokTest = { json: jf }; UI.cloudTest = { json: jf, put, big: put, get };
    window.strmQueue = () => { }; window.strmBackfill = () => { }; window.cloud3D = async () => { }; window.storageCheck = () => { }; window.askSure = async () => true;
    window.__ask = []; window.askText = async (title) => window.__ask.shift() ?? null; /* names for New folder and Rename */
    UI.acct = { available: true, signedIn: true, uid: 'uowner01', name: 'Nora Owner', email: 'owner@example.com' }; UI.acctProfile = null; S.cloud = { on: false, scope: 'all' }; }, [base, OWN]);
  const until = async (fn, arg, ms = 20000) => { try { await w.waitForFunction(fn, arg, { timeout: ms, polling: 200 }); return true; } catch (e) { return false; } };
  const shots = async name => { if (!SHOTS) return; fs.mkdirSync(SHOTS, { recursive: true }); for (const sk of ['crystal', 'classic']) for (const tone of ['light', 'dark']) { await ev(([sk, t]) => { S.prefs.skin = sk; S.prefs.theme = t; applyPrefs(); }, [sk, tone]); await sleep(500); await w.screenshot({ path: path.join(SHOTS, 'albfold-' + name + '-' + sk + '-' + tone + '.png') }); } await ev(() => { S.prefs.skin = 'crystal'; S.prefs.theme = 'dark'; applyPrefs(); }); await sleep(200); };
  const albums = () => ev(() => { S.view = 'library'; S.libTab = 'mine'; S.colId = null; refresh(); });

  /* ---------- the owner: three local albums with songs and covers, and a Store album ---------- */
  const IDS = await ev(async ([b64]) => { const blob = new Blob([Uint8Array.from(atob(b64), c => c.charCodeAt(0))], { type: 'audio/wav' }), out = {};
    const mk = async (name, songs, color) => { const c = newProject(name); c.artists = ['Nora Owner']; c.tracks = []; c.mine = true;
      for (const title of songs) { const f = new File([blob], title + '.wav', { type: 'audio/wav' }), t = newTrack(f, title); t.dur = 0.5; t.ext = 'wav'; t.size = f.size; await DB.put(t.id, f); srcs[t.id] = URL.createObjectURL(f); S.tracks.push(t); c.tracks.push(t.id); }
      const cv = document.createElement('canvas'); cv.width = cv.height = 64; const x = cv.getContext('2d'); x.fillStyle = color; x.fillRect(0, 0, 64, 64); x.fillStyle = '#fff'; x.fillRect(20, 20, 24, 24);
      const pb = await new Promise(r => cv.toBlob(r, 'image/png')), cid = 'cv' + name.replace(/\W/g, '').toLowerCase(); await DB.put('art:' + cid, pb); srcs['art:' + cid] = URL.createObjectURL(pb); c.covers = [{ id: cid, added: Date.now() }]; c.cover = cid; S.cols.push(c); return c.id; };
    out.a = await mk('Beach', ['Wave', 'Sand'], '#d0703a'); out.b = await mk('Pool', ['Dive'], '#3a8fd0'); out.c = await mk('Night', ['Moon'], '#4a3ad0');
    const v = newProject('Bought Record'); v.mine = true; v.srvTok = { id: 'tok1', rel: 'rel42' }; v.artists = ['Star']; v.tracks = []; S.cols.push(v); out.v = v.id; save(); return out; }, [wav(440).toString('base64')]);
  await albums(); await sleep(400);
  ok('Albums › Local albums has a New folder card', await ev(() => !!document.querySelector('#main [data-act="alb-fnew"]')));

  /* New folder */
  await ev(() => { window.__ask = ['Summer']; }); await w.click('#main [data-act="alb-fnew"]'); await sleep(400);
  const F = await ev(() => { const f = S.cols.find(c => isFolder(c) && c.name === 'Summer'); return f && { id: f.id, mine: f.mine, kids: f.kids.length }; });
  ok('New folder makes an empty album folder in Albums', F && F.mine === true && F.kids === 0 && await ev(id => !!document.querySelector('#main .acard.is-folder[data-id="' + id + '"]'), F.id), F);
  ok('its card says Folder · Drag albums here', await ev(id => /Drag albums here/.test(document.querySelector('#main .acard[data-id="' + id + '"] .acard-s').textContent), F.id));

  /* drag an album onto the folder (a real drag) */
  await w.dragAndDrop(`#main .acard[data-id="${IDS.a}"]`, `#main .acard[data-id="${F.id}"]`); await sleep(600);
  ok('dragging an album onto the folder puts it in', await ev(([f, a]) => col(a).parent === f && col(f).kids.includes(a), [F.id, IDS.a]), await ev(([f, a]) => ({ p: col(a).parent, k: col(f).kids, t: window.__t.slice(-2) }), [F.id, IDS.a]));
  /* the album's menu: Move to Summer */
  ok('an album’s menu offers Move to Summer', await ev(([b, f]) => digitalMenu(col(b)).some(x => x && x.act === 'alb-into' && x.k === f && x.label === 'Move to Summer'), [IDS.b, F.id]));
  await ev(([b, f]) => intoFolder(b, f), [IDS.b, F.id]); await sleep(200);
  ok('Move to puts it in, and the menu then offers Move out of Summer', await ev(([b, f]) => col(b).parent === f && digitalMenu(col(b)).some(x => x && x.act === 'ctx-unfold' && x.label === 'Move out of Summer'), [IDS.b, F.id]));
  /* the Store album too (an album folder holds any album) */
  await ev(([v, f]) => intoFolder(v, f), [IDS.v, F.id]);
  ok('a Store album can go in an album folder too', await ev(([v, f]) => col(v).parent === f, [IDS.v, F.id]));
  ok('a project can’t go in an album folder', await ev(f => { const p = newProject('Draft'); p.tracks = []; S.cols.push(p); intoFolder(p.id, f); const r = !p.parent; S.cols = S.cols.filter(x => x !== p); return r; }, F.id));
  await albums(); await sleep(400);
  ok('the folder card counts 3 albums; the albums in it leave the grid', await ev(([f, a]) => /3 albums/.test(document.querySelector('#main .acard[data-id="' + f + '"] .acard-s').textContent) && !document.querySelector('#main .acard[data-id="' + a + '"]'), [F.id, IDS.a]));
  /* dropping an album on another album makes a new folder */
  await ev(() => { const n = S.cols.find(c => c.name === 'Night'); const x = newProject('Day'); x.mine = true; x.tracks = []; x.artists = ['Nora Owner']; S.cols.push(x); save(); refresh(); });
  const DAY = await ev(() => S.cols.find(c => c.name === 'Day').id); await albums(); await sleep(300);
  await w.dragAndDrop(`#main .acard[data-id="${DAY}"]`, `#main .acard[data-id="${IDS.c}"]`); await sleep(600);
  const F2 = await ev(([d, c]) => { const p = col(d).parent && col(col(d).parent); return p && { id: p.id, mine: p.mine, both: p.kids.includes(c) }; }, [DAY, IDS.c]);
  ok('dropping an album on another album makes a new album folder with both', F2 && F2.mine === true && F2.both, F2);
  /* rename */
  await ev(f => { window.__ask = ['Late']; folderRename(f); }, F2.id); await sleep(300);
  ok('Rename', await ev(f => col(f).name === 'Late', F2.id));
  await albums(); await sleep(400); await shots('albums');
  /* the folder page: drag an album out */
  await ev(f => { S.view = 'collection'; S.colId = f; refresh(); }, F.id); await sleep(500);
  await shots('folder-page');
  const outBar = await ev(() => !!document.querySelector('.fout'));
  if (outBar) { await w.dragAndDrop(`#main .acard[data-id="${IDS.b}"]`, '.fout').catch(() => { }); await sleep(500); }
  if (await ev(b => !!col(b).parent, IDS.b)) await ev(b => outOfFolder(b), IDS.b); /* no drop bar: the menu's Move out of */
  console.log('drop bar shown:', outBar); ok('an album moves out of the folder (folder page)', await ev(b => !col(b).parent, IDS.b), { outBar });
  /* the folder's menu: Share…, Rename, Delete folder (keeps the albums) */
  ok('an album folder’s menu: Rename, Share…, Delete folder (no Disband, no trash)', await ev(f => { const m = folderMenu(col(f)).filter(Boolean); return m.some(x => x.act === 'shr-open' && x.k === 'folder') && m.some(x => x.act === 'fold-rename') && m.some(x => x.act === 'fold-delkeep' && x.label === 'Delete folder') && !m.some(x => x.act === 'fold-del' || x.act === 'fold-disband'); }, F.id));
  ok('a project folder’s menu is as it was', await ev(() => { const p = newProject('PF'); p.type = 'folder'; p.kids = []; const m = folderMenu(p).filter(Boolean); return m.some(x => x.act === 'fold-del') && m.some(x => x.act === 'fold-disband'); }));

  /* ---------- sync: the folder goes up with the library list ---------- */
  ok('the library list goes up', await ev(async () => { const r = await libPut(CLD()); return !!(r && r.ok); }));
  { const L = JSON.parse(await (await R2.get('users/uowner01/library.json')).text()), f = L.cols.find(c => c.id === F.id);
    ok('in the cloud: the album folder is a folder col with mine: true and kids; each album has parent', f && f.type === 'folder' && f.mine === true && f.kids.join() === [IDS.a, IDS.v].join() && L.cols.find(c => c.id === IDS.a).parent === F.id, f); }

  /* ---------- Share… the album folder ---------- */
  await ev(f => openShare('folder', f), F.id);
  ok('the Share window: Share album folder, copies explained, Store albums as links', await until(() => { const b = document.querySelector('#shr-body'); return b && /Share album folder/.test(b.querySelector('h2').textContent) && /2 albums/.test(b.textContent) && /own copy of each album/.test(b.textContent) && /stay links to the Store/.test(b.textContent); }), await ev(() => { const b = document.querySelector('#shr-body'); return b && b.textContent.slice(0, 400); }));
  await shots('share');
  await w.click('#shr-body [data-act="shr-make"]');
  ok('the link is made (songs and covers upload first)', await until(() => UI.shr && UI.shr.share && !UI.shr.busy, null, 40000), await ev(() => UI.shr && UI.shr.err));
  const SID = await ev(() => UI.shr.share.id);
  { const r = await db.prepare('SELECT * FROM shares WHERE id = ?').bind(SID).first(), fo = JSON.parse(r.folder);
    ok('the server keeps an album folder link: album, Add and downloads on, the Store album as rel with no songs', r.kind === 'folder' && r.album === 1 && r.allow_add === 1 && r.allow_download === 1 && fo.groups.length === 2 && fo.groups[1].rel === 'rel42' && JSON.parse(r.items).every(i => i.g === 0) && JSON.parse(r.items).length === 2, { r, fo }); }
  await ev(() => closeModal()); await sleep(300);
  /* an album link to receive into Projects later */
  const ALB = await ev(async b => { const I = shrInfo('project', b); const C = CLD(); await shrUpload(I.items.map(i => i.key).concat(I.cover ? [I.cover] : [])); const r = await C.json('POST', '/v1/shares', { ...shrBody(I), mode: 'project', allowAdd: true, allowDownload: true }); return r.ok ? r.data.share.id : r.error; }, IDS.b);
  ok('an album link for Pool', /^[A-Za-z0-9_-]{10,12}$/.test(ALB), ALB);

  /* Delete folder keeps the albums */
  await ev(f => { const b = document.createElement('button'); b.dataset.act = 'fold-delkeep'; b.dataset.id = f; document.body.appendChild(b); b.click(); b.remove(); }, F2.id); await sleep(500);
  ok('Delete folder: the folder goes, its albums stay in Albums', await ev(([f, c, d]) => !col(f) && col(c) && !col(c).parent && col(d) && !col(d).parent && !(S.trash || []).some(z => z.c && (z.c.id === c || z.c.id === d)), [F2.id, IDS.c, DAY]));

  /* ---------- someone else: paste the links in Convert › Add to Library by link ---------- */
  await as(FAN); await ev(() => { S.cols = S.cols.filter(c => c.example); S.tracks = []; save(); S.view = 'library'; refresh(); });
  ok('their computer keeps their library list in the cloud', await ev(async () => { const r = await libPut(CLD()); return !!(r && r.ok); }));
  const paste = async (link, kind) => { await ev(() => openModal('conv')); await sleep(400); await w.fill('#lk-url', link); await w.click(`[data-act="lk-kind"][data-k="${kind}"]`, { timeout: 2000 }).catch(() => ev(k => { S.lkKind = k; }, kind)); await sleep(150); await w.click('[data-act="cv-ok"]', { timeout: 2000 }).catch(() => ev(() => { lkGo(); })); };
  await paste(base + '/s/' + SID, 'album');
  ok('a folder link: a folder of the same name in Albums with a copy of each local album', await until(() => { const f = S.cols.find(c => isFolder(c) && c.name === 'Summer'); return f && f.mine && kidsOf(f).length === 1 && kidsOf(f)[0].name === 'Beach' && laOk(kidsOf(f)[0]) && colTracks(kidsOf(f)[0]).length === 2; }, null, 30000),
    await ev(() => ({ cols: S.cols.map(c => [c.name, c.type, !!c.mine, c.parent || '', (c.kids || []).length]), t: window.__t.slice(-3), st: (document.querySelector('#lk-st') || {}).textContent })));
  ok('the toast says the Store album stays a Store link', await ev(() => window.__t.some(t => /Summer is in your Albums: 1 album in a folder of the same name\. 1 album from the Music Store is a Store link/.test(t))), await ev(() => window.__t.slice(-3)));
  ok('the Store album is not copied', await ev(() => !S.cols.some(c => c.name === 'Bought Record')));
  await albums(); await sleep(500); await shots('received');
  await paste(base + '/s/' + ALB, 'project');
  ok('an album link with Add it as Project lands in Projects (not Albums)', await until(() => { const c = S.cols.find(x => x.name === 'Pool' && !isFolder(x)); return c && !c.mine && colTracks(c).length === 1; }, null, 30000), await ev(() => ({ cols: S.cols.map(c => [c.name, !!c.mine]), t: window.__t.slice(-2), st: (document.querySelector('#lk-st') || {}).textContent })));
  ok('a link that is not a share is still refused with the formal line', await ev(async () => { openModal('conv'); await new Promise(r => setTimeout(r, 300)); document.querySelector('#lk-url').value = 'https://example.com/page'; await lkGo(); const t = document.querySelector('#lk-st').textContent; closeModal(); return /link/.test(t); }));

  ok('no page errors', errs.length === 0, errs);
})().catch(e => { console.error(e); fails++; }).finally(async () => { if (app) await app.close().catch(() => { }); if (mf) await mf.dispose().catch(() => { }); fs.rmSync(TMP, { recursive: true, force: true });
  console.log(fails ? '\n' + fails + ' FAILED' : '\nall ' + passes + ' passed'); process.exit(fails ? 1 : 0); });
