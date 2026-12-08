// Sharing a local album (bh-sharealbum), end to end in the real Electron app with a local Miniflare worker: Share… in its menu (never on Store albums), the window offers only the copy mode, the link, and the recipient's Get a copy lands as a local album.
// Run (Linux): TMPDIR=/tmp/mt-sla xvfb-run -a node desktop/test/share-local-album.e2e.js     (build first: cd desktop && node make-page.js)
// Env: SHOTS (a folder: screenshots, dark and light), ELECTRON, PLAYWRIGHT.
const { _electron } = require(process.env.PLAYWRIGHT || 'playwright'); const fs = require('fs'), path = require('path'), os = require('os');
const W = path.join(__dirname, '..'), WT = path.join(__dirname, '../..'), EXE = process.env.ELECTRON || path.join(W, 'node_modules/electron/dist/electron');
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'compass-slalbum-')), SHOTS = process.env.SHOTS || '';
const { Miniflare } = require(path.join(WT, 'backend/token-server/node_modules/miniflare'));
const sleep = ms => new Promise(r => setTimeout(r, ms));
let fails = 0, passes = 0; const ok = (name, v, info) => { if (v) passes++; console.log((v ? 'PASS ' : 'FAIL ') + name + (!v && info !== undefined ? '  ' + JSON.stringify(info).slice(0, 600) : '')); if (!v) fails++; };
function wav(hz, secs = 1, sr = 8000) { const n = Math.round(secs * sr), b = Buffer.alloc(44 + n * 2); b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(sr, 24); b.writeUInt32LE(sr * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(Math.sin(2 * Math.PI * hz * i / sr) * 9000), 44 + i * 2); return b; }

(async () => {
  const { privateKey } = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
  const TOKEN_KEY = JSON.stringify(await crypto.subtle.exportKey('jwk', privateKey));
  const mf = new Miniflare({ modules: true, modulesRoot: path.resolve(WT), modulesRules: [{ type: 'ESModule', include: ['**/*.js'] }], scriptPath: WT + '/backend/token-server/src/index.js', compatibilityDate: '2024-11-01', host: '127.0.0.1', port: 0,
    d1Databases: ['DB'], r2Buckets: ['FILES'], durableObjects: { CALLBOX: 'CallBox' }, bindings: { TOKEN_KEY, DEV_AUTH: '1', FIREBASE_PROJECT: 'compass-b7b11', ADMIN_EMAILS: 'admin@example.com' } });
  const base = String(await mf.ready).replace(/\/$/, ''), db = await mf.getD1Database('DB'), R2 = await mf.getR2Bucket('FILES');
  for (const st of fs.readFileSync(WT + '/backend/token-server/schema.sql', 'utf8').replace(/--.*$/gm, '').split(';').map(s => s.trim()).filter(Boolean)) await db.prepare(st).run();
  const OWN = 'uowner01:owner@example.com', FAN = 'ufan0001:fan@example.com';
  await db.prepare("INSERT INTO profiles (uid, handle, name) VALUES ('uowner01', 'nightowner', 'Nora Owner')").run().catch(() => { });
  const api = async (as, m, p, b) => { const r = await fetch(base + p, { method: m, headers: { authorization: 'Bearer dev:' + as, 'content-type': 'application/json' }, body: b == null ? undefined : JSON.stringify(b) }); return { s: r.status, j: await r.json().catch(() => null) }; };

  const CFG = fs.mkdtempSync(path.join(TMP, 'cfg-')); const app = await _electron.launch({ executablePath: EXE, args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', W], cwd: W, env: { ...process.env, XDG_CONFIG_HOME: CFG } });
  const w = await app.firstWindow(), errs = []; w.on('pageerror', e => errs.push(String(e.message).slice(0, 300))); await w.setViewportSize({ width: 1500, height: 1000 }); await sleep(6000);
  const as = who => w.evaluate(([who]) => { window.__as = who; const [uid, email] = who.split(':'); UI.acct = { available: true, signedIn: true, uid, name: uid === 'uowner01' ? 'Nora Owner' : 'Fan', email }; }, [who]);
  await w.evaluate(async ([base, who]) => { try { obClose('skip'); } catch (e) { } S.prefs.theme = 'dark'; S.prefs.skin = 'crystal'; S.prefs.island = false; applyPrefs(); window.__t = []; const t0 = window.toast; window.toast = m => { window.__t.push(String(m)); return t0(m); };
    window.__as = who; const hdr = () => ({ authorization: 'Bearer dev:' + window.__as });
    const jf = async (m, p, b) => { const r = await fetch(base + p, { method: m, headers: { ...hdr(), 'content-type': 'application/json' }, body: b == null ? undefined : typeof b === 'string' ? b : JSON.stringify(b) }); const j = await r.json().catch(() => ({})); return r.ok ? { ok: true, data: j } : { ok: false, error: j.error || 'HTTP ' + r.status }; };
    const put = async (k, d, t) => { const r = await fetch(base + '/v1/cloud/file/' + encodeURIComponent(k), { method: 'PUT', headers: { ...hdr(), 'content-type': t || 'application/octet-stream' }, body: d }); return r.ok ? { ok: true } : { ok: false, error: 'HTTP ' + r.status }; };
    const get = async k => { const r = await fetch(base + '/v1/cloud/file/' + encodeURIComponent(k), { headers: hdr() }); return r.ok ? { ok: true, data: new Uint8Array(await r.arrayBuffer()), type: r.headers.get('content-type') } : { ok: false }; };
    UI.socApi = base; UI.tokTest = { json: jf }; UI.cloudTest = { json: jf, put, big: put, get };
    window.strmQueue = () => { }; window.strmBackfill = () => { }; window.cloud3D = async () => { }; window.storageCheck = () => { }; window.askSure = async () => true;
    UI.acct = { available: true, signedIn: true, uid: 'uowner01', name: 'Nora Owner', email: 'owner@example.com' }; UI.acctProfile = null; S.cloud = { on: false, scope: 'all' }; }, [base, OWN]);
  const ev = (f, a) => w.evaluate(f, a);
  const until = async (fn, arg, ms = 20000) => { try { await w.waitForFunction(fn, arg, { timeout: ms, polling: 200 }); return true; } catch (e) { return false; } };
  const both = async name => { if (!SHOTS) return; fs.mkdirSync(SHOTS, { recursive: true }); for (const tone of ['dark', 'light']) { await ev(t => { S.prefs.theme = t; applyPrefs(); }, tone); await sleep(450); await w.screenshot({ path: path.join(SHOTS, name + '-' + tone + '.png') }); } await ev(() => { S.prefs.theme = 'dark'; applyPrefs(); }); await sleep(250); };
  const click = async sel => { await w.click(sel); await sleep(150); };
  const row = id => db.prepare('SELECT * FROM shares WHERE id = ?').bind(id).first();

  /* ---------- the owner: a local album (mine, not verified) with three songs and a cover ---------- */
  const CID = await ev(async ([b64]) => { const blob = new Blob([Uint8Array.from(atob(b64), c => c.charCodeAt(0))], { type: 'audio/wav' }), c = newProject('Night Drive'); c.artists = ['Nora Owner']; c.tracks = [];
    for (const title of ['Opening', 'Highway', 'Last Exit']) { const f = new File([blob], title + '.wav', { type: 'audio/wav' }), t = newTrack(f, title); t.dur = 1; t.ext = 'wav'; t.size = f.size; await DB.put(t.id, f); srcs[t.id] = URL.createObjectURL(f); S.tracks.push(t); c.tracks.push(t.id); }
    const cv = document.createElement('canvas'); cv.width = cv.height = 64; const x = cv.getContext('2d'); x.fillStyle = '#3a6fd0'; x.fillRect(0, 0, 64, 64); x.fillStyle = '#f0c040'; x.fillRect(16, 16, 32, 32);
    const pb = await new Promise(r => cv.toBlob(r, 'image/png')), cid = 'cvnight1'; await DB.put('art:' + cid, pb); srcs['art:' + cid] = URL.createObjectURL(pb); c.covers = [{ id: cid, added: Date.now() }]; c.cover = cid;
    c.mine = true; S.cols.push(c); save(); S.view = 'collection'; S.colId = c.id; refresh(); return c.id; }, [wav(440).toString('base64')]);
  const VID = await ev(() => { const v = newProject('Store Record'); v.mine = true; v.srvTok = 'tok-test'; v.tracks = [S.tracks[0].id]; S.cols.push(v); save(); return v.id; });

  /* a reorder from the phone/web sticks on the owner's own local album (was: acked then reverted) — and is still refused on a verified Store album */
  ok('web reorder sticks on a local album (dark knight revert bug)', await ev(async id => { const c = col(id); const orig = [...c.tracks], want = [...orig].reverse();
    const r = await webEditApply(null, { op: 'reorder', colId: id, order: want }, { skip: new Set() }); const applied = r === true && col(id).tracks.join() === want.join();
    const r2 = await webEditApply(null, { op: 'reorder', colId: id, order: orig }, { skip: new Set() }); /* restore order for the rest of the test */
    return applied && r2 === true && col(id).tracks.join() === orig.join(); }, CID));
  ok('web reorder is refused on a verified (Store) album', await ev(async id => { const c = col(id); const before = c.tracks.join();
    const r = await webEditApply(null, { op: 'reorder', colId: id, order: [...c.tracks].reverse() }, { skip: new Set() }); return r === false && col(id).tracks.join() === before; }, VID));

  ok('a local album’s ⋯ menu has Share…', await ev(id => { const m = digitalMenu(col(id)); return m.some(x => x && x.act === 'shr-open' && x.k === 'project' && x.label === 'Share…'); }, CID));
  ok('a verified (Store) album’s menu does not', await ev(id => !digitalMenu(col(id)).some(x => x && x.act === 'shr-open'), VID));
  ok('a verified album can’t be opened for sharing', await ev(id => { window.__t = []; openShare('project', id); return !document.querySelector('#shr-body') && /Store albums can/.test(window.__t.join()); }, VID));
  ok('the album page has a Share link button, a Store album page does not', await ev(([a, b]) => { S.view = 'collection'; S.colId = a; refresh(); const x = !!document.querySelector('[data-act="shr-open"][data-id="' + a + '"]'); S.colId = b; refresh(); const y = !!document.querySelector('[data-act="shr-open"][data-id="' + b + '"]'); S.colId = a; refresh(); return x && !y; }, [CID, VID]));

  await sleep(9000); /* the refusal pop-up above leaves before the window is photographed */
  await ev(id => openShare('project', id), CID);
  ok('the Share window says Share album and offers only the copy mode (no live album)', await until(() => { const b = document.querySelector('#shr-body'); return b && /Share album/.test(b.querySelector('h2').textContent) && b.querySelectorAll('[data-act="shr-smode"]').length === 1 && !/live album/i.test(b.querySelector('.shr-modes').textContent) && /own copy of this album: every song, the cover and details/.test(b.querySelector('.shr-modes').textContent) && UI.shr.smode === 'project'; }));
  await both('01-share-album');
  await click('#shr-body [data-act="shr-smode"]');
  ok('clicking the only option keeps it a copy', await ev(() => UI.shr.smode === 'project'));
  await click('#shr-body [data-act="shr-make"]');
  ok('the link is made (songs and cover upload first)', await until(() => UI.shr.share && UI.shr.share.mode === 'project' && !UI.shr.busy, null, 40000));
  const P = await ev(() => UI.shr.share.id);
  { const r = await row(P); ok('the server keeps it as an album link: project mode, copy and downloads on', r.mode === 'project' && r.album === 1 && r.allow_add === 1, r); }
  ok('the link has no live album next to it', await ev(() => (UI.shr.wholes || []).every(w => w.mode === 'project')));
  await both('02-share-album-made');
  await ev(() => closeModal()); await sleep(300);
  ok('the owner’s library list goes up (as a sync does)', await ev(async () => { const r = await libPut(CLD()); return !!(r && r.ok); }));

  /* ---------- someone else: Get a copy ---------- */
  await as(FAN); await ev(() => { S.cols = S.cols.filter(c => c.example); save(); S.view = 'library'; refresh(); });
  ok('their computer keeps their library list in the cloud', await ev(async () => { const r = await libPut(CLD()); return !!(r && r.ok); }));
  { const m = await api(FAN, 'GET', '/s/' + P + '/meta'); ok('the link page is told it is an album', m.j.album === true && m.j.allowAdd === true && m.j.mode === 'project', m.j); }
  const cp = await api(FAN, 'POST', '/v1/shares/' + P + '/add', { mode: 'album' });
  ok('Get a copy: the whole album is copied into their cloud', cp.s === 200 && cp.j.added === 3, cp.j);
  await ev(async () => { const C = CLD(), E = await webEditsPull(C); await webEditsFinish(C, E); });
  const copy = await ev(id => { const c = col(id); return c && { name: c.name, mine: c.mine === true, la: laOk(c), verified: isVerified(c), ro: edRO(c), n: c.tracks.length, cover: !!c.cover, titles: c.tracks.map(t => trk(t).title) }; }, cp.j.colId);
  ok('it is a local album in their library: songs in order, the cover, not verified, not locked', copy && copy.name === 'Night Drive' && copy.mine && copy.la && !copy.verified && !copy.ro && copy.n === 3 && copy.cover && copy.titles.join() === 'Opening,Highway,Last Exit', copy);
  ok('it shows under Albums (Library › Local albums), not among the projects', await ev(id => { const c = col(id); return laOk(c) && S.cols.filter(x => laOk(x)).includes(c) && !S.cols.filter(x => !isMine(x) && !isFolder(x)).includes(c); }, cp.j.colId));
  await ev(id => { S.view = 'collection'; S.colId = id; refresh(); }, cp.j.colId); await sleep(500);
  ok('the album page is the local album one: editable title, no live banner', await ev(() => { const n = document.querySelector('#p-name'); return !document.querySelector('.lv-bar') && (!n || !n.readOnly); }));
  ok('and its ⋯ menu has Share… again (they can pass it on) and Edit details…', await ev(id => { const m = digitalMenu(col(id)); return m.some(x => x && x.act === 'shr-open') && m.some(x => x && x.act === 'proj-edit'); }, cp.j.colId));
  await ev(id => { const c = col(id); c.name = 'Night Drive (mine)'; save(); }, cp.j.colId);
  ok('they can rename it', await ev(id => col(id).name === 'Night Drive (mine)', cp.j.colId));
  await both('03-copy');
  ok('no page errors', errs.length === 0, errs);
  await app.close().catch(() => { }); await mf.dispose(); fs.rmSync(TMP, { recursive: true, force: true });
  console.log(fails ? '\n' + fails + ' FAILED' : '\nall ' + passes + ' passed'); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
