// Share as project / Share as live album (bh-sharemode), end to end in the real Electron app with a local Miniflare worker.
// The owner shares one project both ways from the Share window (the choice, the permissions each mode has, both links made, files uploaded);
// the owner's later changes reach the live album link by themselves after a sync. Then the same app as someone else: they follow the live
// album (it shows in the Library and the sidebar with a LIVE chip, read-only: edits refused, downloads refused while the owner says no),
// it plays from the link, the owner's changes show on the next look, downloads follow the owner's switch, and when the owner turns the link
// off the album stays (marked Not updating) until they remove it. The project link gives them a full copy (discs, covers, songs) that is
// theirs to edit, and the owner deleting files afterwards doesn't touch it.
// Run (Linux): TMPDIR=/tmp/mt-sm xvfb-run -a node desktop/test/share-mode.e2e.js     (build first: cd desktop && node make-page.js)
// Env: SHOTS (a folder: key screenshots, dark and light), ELECTRON, PLAYWRIGHT.
const { _electron } = require(process.env.PLAYWRIGHT || 'playwright'); const fs = require('fs'), path = require('path'), os = require('os');
const W = path.join(__dirname, '..'), WT = path.join(__dirname, '../..'), EXE = process.env.ELECTRON || path.join(W, 'node_modules/electron/dist/electron');
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'compass-smode-')), SHOTS = process.env.SHOTS || '';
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

  /* ---------- the owner: one project, two discs, a cover ---------- */
  const CID = await ev(async ([b64]) => { const blob = new Blob([Uint8Array.from(atob(b64), c => c.charCodeAt(0))], { type: 'audio/wav' }), c = newProject('Night Drive'); c.artists = ['Nora Owner']; c.tracks = [];
    for (const title of ['Opening', 'Highway', 'Last Exit']) { const f = new File([blob], title + '.wav', { type: 'audio/wav' }), t = newTrack(f, title); t.dur = 1; t.ext = 'wav'; t.size = f.size; await DB.put(t.id, f); srcs[t.id] = URL.createObjectURL(f); S.tracks.push(t); c.tracks.push(t.id); }
    c.discs = [{ id: 'd1', name: 'Side A' }, { id: 'd2', name: 'Side B' }]; c.discOf = {}; c.tracks.forEach((id, i) => { c.discOf[id] = i < 2 ? 'd1' : 'd2'; });
    const cv = document.createElement('canvas'); cv.width = cv.height = 64; const x = cv.getContext('2d'); x.fillStyle = '#3a6fd0'; x.fillRect(0, 0, 64, 64); x.fillStyle = '#f0c040'; x.fillRect(16, 16, 32, 32);
    const pb = await new Promise(r => cv.toBlob(r, 'image/png')), cid = 'cvnight1'; await DB.put('art:' + cid, pb); srcs['art:' + cid] = URL.createObjectURL(pb); c.covers = [{ id: cid, added: Date.now() }]; c.cover = cid;
    S.cols.push(c); save(); S.view = 'collection'; S.colId = c.id; refresh(); return c.id; }, [wav(440).toString('base64')]);

  await ev(id => openShare('project', id), CID);
  ok('the Share window offers the choice: Share as project or Share as live album (live picked first)', await until(() => { const b = document.querySelector('#shr-body'); return b && b.querySelectorAll('[data-act="shr-smode"]').length === 2 && b.querySelector('[data-act="shr-smode"][data-k="live"]').getAttribute('aria-checked') === 'true' && /Share as project/.test(b.textContent) && /Share as live album/.test(b.textContent) && !!b.querySelector('[data-act="shr-make"]'); }, null, 30000));
  ok('live album: Follow always on, Downloads is the owner’s choice (off), no Add to library', await ev(() => { const p = document.querySelector('#shr-body .shr-perms'); return /Follow/.test(p.textContent) && !!p.querySelector('[data-act="shr-np"][data-k="allowDownload"][aria-checked="false"]') && !p.querySelector('[data-k="allowAdd"]'); }));
  await both('01-share-live');
  await click('#shr-body [data-act="shr-make"]');
  ok('the live album link is made (songs and cover upload first)', await until(() => UI.shr.share && UI.shr.share.mode === 'live' && !UI.shr.busy, null, 40000));
  const L = await ev(() => UI.shr.share.id);
  await click('#shr-body [data-act="shr-smode"][data-k="project"]');
  ok('project: Their own copy always on, no Downloads switch (a copy has the files), and the window says so', await ev(() => { const b = document.querySelector('#shr-body'), p = b.querySelector('.shr-perms'); return UI.shr.share === null && /Their own copy/.test(p.textContent) && /every song file/.test(p.textContent) && !p.querySelector('[data-k="allowDownload"]') && !p.querySelector('[data-k="allowAdd"]') && !!b.querySelector('[data-act="shr-make"]'); }));
  await both('02-share-project');
  await click('#shr-body [data-act="shr-make"]');
  ok('the project link is made next to it', await until(() => UI.shr.share && UI.shr.share.mode === 'project' && !UI.shr.busy, null, 30000));
  const P = await ev(() => UI.shr.share.id);
  { const a = await row(L), b = await row(P); ok('the server has both: live (no copy, no downloads) and project (copy and files)', a.mode === 'live' && !a.allow_add && !a.allow_download && b.mode === 'project' && b.allow_add === 1 && b.allow_download === 1, { a, b }); }
  ok('both modes show they have a link; two links is the limit', await ev(() => document.querySelectorAll('#shr-body .shr-mode .co-chip').length === 2 && shrFull(UI.shr)));
  await click('#shr-body [data-act="shr-smode"][data-k="live"]');
  ok('switching back shows the live album link with its settings', await ev(L => UI.shr.share && UI.shr.share.id === L && !!document.querySelector('#shr-body [data-act="shr-perm"][data-k="allowDownload"]') && /stop getting your changes/.test(document.querySelector('#shr-body').textContent), L));
  await both('03-share-live-made');
  await ev(() => closeModal()); await sleep(300);
  ok('the owner’s library list goes up (as a sync does)', await ev(async () => { const r = await libPut(CLD()); return !!(r && r.ok); }));
  /* the owner renames a song: after a sync the live album link has it, without opening the Share window */
  await ev(id => { const c = col(id), t = trk(c.tracks[1]); t.title = 'Highway (Night Mix)'; save(); }, CID);
  await ev(() => shrLiveSync());
  ok('after a sync both links follow the owner’s change by themselves (the live album, and the project link copies are made from)', [await row(L), await row(P)].every(r => JSON.parse(r.items).map(i => i.title).join() === 'Opening,Highway (Night Mix),Last Exit'));
  { const h = await (await fetch(base + '/s/' + L)).text(), m = await api(FAN, 'GET', '/s/' + L + '/meta'), mp = await api(FAN, 'GET', '/s/' + P + '/meta');
    ok('the pages: the live album offers Follow this album, the project link Get a copy', h.includes('Follow this album') && m.j.mode === 'live' && !m.j.allowAdd && mp.j.mode === 'project' && mp.j.allowAdd); }

  /* ---------- someone else, on their computer: follows the live album ---------- */
  await as(FAN); await ev(() => { S.cols = S.cols.filter(c => c.example); save(); S.view = 'library'; refresh(); });
  const fo = await api(FAN, 'POST', '/v1/shares/' + L + '/follow'); const FID = fo.j && fo.j.follow.id;
  ok('they follow it (Follow this album)', fo.s === 200 && !!FID);
  await ev(() => lvLoad());
  const PID = 'lv_' + FID;
  ok('it is in their Library and sidebar with a LIVE chip', await until(pid => !!COV.get(pid) && [...document.querySelectorAll('.lv-mk')].length >= 1, PID));
  await both('04-library-live');
  await ev(pid => { S.view = 'collection'; S.colId = pid; refresh(); }, PID);
  ok('the album page: Live album from the owner, read-only, its songs and discs', await until(() => { const b = document.querySelector('.lv-bar'); return b && /Live album/.test(b.textContent) && /Nora Owner/.test(b.textContent) && /Only Nora Owner can change it/.test(b.textContent); }) && await ev(pid => { const c = col(pid); return isFrozen(c) && c.tracks.length === 3 && c.discs.length === 2 && c.discs[1].name === 'Side B' && document.querySelector('#p-name').readOnly; }, PID));
  await sleep(600); await both('05-live-page');
  ok('editing is refused (rename, add songs, delete) with a plain reason', await ev(pid => { window.__t = []; ['proj-rename', 'add-track', 'ctx-delproj'].forEach(a => act(a, { dataset: { id: pid } })); return window.__t.length === 3 && window.__t.every(t => /live album/.test(t) && /only they can change it/.test(t)) && !!col(pid); }, PID));
  const t0 = await ev(pid => col(pid).tracks[0], PID);
  ok('downloads are refused while the owner says no', await ev(tid => { window.__t = []; act('dl-track', { dataset: { id: tid } }); return /hasn.t allowed downloads/.test(window.__t.join()); }, t0));
  { const it = JSON.parse((await row(L)).items); await fetch(base + '/v1/cloud/file/' + encodeURIComponent('s:' + it[0].key), { method: 'PUT', headers: { authorization: 'Bearer dev:' + OWN, 'content-type': 'audio/mpeg' }, body: Buffer.from('ID3fake-mp3-copy') }); } /* the owner's app makes the MP3 streaming copy (strmQueue); with downloads off only that plays */
  ok('a song plays from the link', await ev(async tid => coPrime(trk(tid)), t0) && await ev(tid => !!srcs[tid], t0));
  /* the owner changes it: a new song and a new order (as their app does after a sync) */
  await fetch(base + '/v1/cloud/file/newsong', { method: 'PUT', headers: { authorization: 'Bearer dev:' + OWN, 'content-type': 'audio/wav' }, body: wav(660) });
  { const s = await row(L), it = JSON.parse(s.items); await api(OWN, 'PUT', '/v1/shares/' + L, { items: [it[2], it[0], it[1], { id: 'nw1', title: 'Sunrise', key: 'newsong', dur: 1, d: 'Side B' }], title: 'Night Drive (Deluxe)' }); }
  await ev(() => lvLoad(true));
  ok('the owner’s changes show: new title, new song, new order', await until(pid => { const c = col(pid); return c && c.name === 'Night Drive (Deluxe)' && c.tracks.length === 4 && trk(c.tracks[0]).title === 'Last Exit' && trk(c.tracks[3]).title === 'Sunrise'; }, PID) && await until(() => /Night Drive \(Deluxe\)/.test((document.querySelector('#p-name') || {}).value || '')));
  await api(OWN, 'PUT', '/v1/shares/' + L, { allowDownload: true }); await ev(() => lvLoad());
  ok('the owner allows downloads: the album says so and its songs can be saved', await until(pid => { const c = col(pid); return c.co.F.allowDownload && trk(c.tracks[0]).co.dl && /save the songs/.test((document.querySelector('.lv-bar') || {}).textContent || ''); }, PID));
  /* the owner turns the link off */
  await api(OWN, 'DELETE', '/v1/shares/' + L); await ev(() => lvLoad());
  ok('link off: the album stays as it last was, marked Not updating, with Remove from library', await until(pid => { const c = col(pid), b = document.querySelector('.lv-bar.off'); return c && c.tracks.length === 4 && b && /Not updating/.test(b.textContent) && /turned this link off/.test(b.textContent) && !!b.querySelector('[data-act="co-lvrm"]'); }, PID));
  await both('06-live-off');
  await click('.lv-bar [data-act="co-lvrm"]');
  ok('they remove it themselves: gone from the library and the server', await until(pid => !COV.get(pid) && S.view === 'library', PID) && (await api(FAN, 'GET', '/v1/follows')).j.follows.length === 0);

  /* ---------- the project link: their own copy ---------- */
  ok('their computer keeps their library list in the cloud (so the copy arrives as edits it applies)', await ev(async () => { const r = await libPut(CLD()); return !!(r && r.ok); }));
  const cp = await api(FAN, 'POST', '/v1/shares/' + P + '/add', { mode: 'album' });
  ok('Get a copy: the whole project is copied into their cloud', cp.s === 200 && cp.j.added === 3, cp.j);
  const pulled = await ev(async () => { const C = CLD(), E = await webEditsPull(C), n = E.applied, later = E.later.map(o => o.op); await webEditsFinish(C, E); return { n, ids: E.ids.length, later }; });
  if (process.env.DEBUG) console.log('pulled', JSON.stringify(pulled), JSON.stringify(cp.j.edits.map(o => o.op)));
  const copy = await ev(id => { const c = col(id); return c && { name: c.name, n: c.tracks.length, discs: (c.discs || []).map(d => d.name), frozen: isFrozen(c), co: !!c.co, cover: !!c.cover, titles: c.tracks.map(id => trk(id).title) }; }, cp.j.colId);
  ok('their copy is in their library: songs in order, both discs, the cover, and it is theirs to edit', copy && copy.name === 'Night Drive' && copy.n === 3 && copy.discs.join() === 'Side A,Side B' && copy.cover && !copy.frozen && !copy.co && copy.titles.join() === 'Opening,Highway (Night Mix),Last Exit', copy);
  await ev(id => { S.view = 'collection'; S.colId = id; refresh(); }, cp.j.colId); await sleep(500);
  ok('the copy has no live banner and its title can be changed', await ev(() => !document.querySelector('.lv-bar') && !document.querySelector('#p-name').readOnly));
  await both('07-copy');
  /* the owner deletes their files: the copy keeps its own */
  for (const o of (await R2.list({ prefix: 'users/uowner01/files/' })).objects) await R2.delete(o.key);
  const mine = (await R2.list({ prefix: 'users/ufan0001/files/' })).objects.map(o => o.key.split('/').pop());
  ok('the owner deleting every file never touches the copy (it has its own files)', cp.j.tracks.every(id => mine.includes(id)) && mine.some(k => /^art:/.test(k)));

  ok('no page errors', errs.length === 0, errs);
  await app.close().catch(() => { }); await mf.dispose(); fs.rmSync(TMP, { recursive: true, force: true });
  console.log(fails ? '\n' + fails + ' FAILED' : '\nall ' + passes + ' passed'); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
