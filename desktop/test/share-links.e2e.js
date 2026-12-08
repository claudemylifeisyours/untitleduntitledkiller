// Share links (bh-links2), end to end in the real Electron app with a local Miniflare worker:
// turning a link off deletes it (gone from the list, the address stops working) with Undo for a few seconds; at most two links per
// project (the whole link and links for parts together), and the same part again reuses its link; per-link permissions (play is
// always on; downloads, add to library, ask to collaborate) set when making the link and changed after, and the server enforces them.
// Run (Linux): TMPDIR=/tmp/mt-sl xvfb-run -a node desktop/test/share-links.e2e.js     (build first: cd desktop && node make-page.js)
// Env: SHOTS (a folder: key screenshots, dark and light), ELECTRON, PLAYWRIGHT.
const { _electron } = require(process.env.PLAYWRIGHT || 'playwright'); const fs = require('fs'), path = require('path'), os = require('os');
const W = path.join(__dirname, '..'), WT = path.join(__dirname, '../..'), EXE = process.env.ELECTRON || path.join(W, 'node_modules/electron/dist/electron');
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'compass-links-')), SHOTS = process.env.SHOTS || '';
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
  const base = String(await mf.ready).replace(/\/$/, ''), db = await mf.getD1Database('DB');
  for (const st of fs.readFileSync(WT + '/backend/token-server/schema.sql', 'utf8').replace(/--.*$/gm, '').split(';').map(s => s.trim()).filter(Boolean)) await db.prepare(st).run();
  const UID = 'uowner01', EMAIL = 'owner@example.com', VIS = 'uvisit01:visitor@example.com';
  const pub = async (p, opt = {}) => { const r = await fetch(base + p, opt); return { s: r.status, j: await r.json().catch(() => null) }; };

  const CFG = fs.mkdtempSync(path.join(TMP, 'cfg-')); const app = await _electron.launch({ executablePath: EXE, args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', W], cwd: W, env: { ...process.env, XDG_CONFIG_HOME: CFG } });
  const w = await app.firstWindow(), errs = []; w.on('pageerror', e => errs.push(String(e.message).slice(0, 300))); await w.setViewportSize({ width: 1500, height: 1000 }); await sleep(6000);
  await w.evaluate(async ([base, uid, email]) => { try { obClose('skip'); } catch (e) { } S.prefs.theme = 'dark'; S.prefs.skin = 'crystal'; S.prefs.island = false; applyPrefs(); window.__t = []; const t0 = window.toast; window.toast = m => { window.__t.push(String(m)); return t0(m); };
    const hdr = { authorization: 'Bearer dev:' + uid + ':' + email };
    const jf = async (m, p, b) => { const r = await fetch(base + p, { method: m, headers: { ...hdr, 'content-type': 'application/json' }, body: b == null ? undefined : typeof b === 'string' ? b : JSON.stringify(b) }); const j = await r.json().catch(() => ({})); return r.ok ? { ok: true, data: j } : { ok: false, error: j.error || 'HTTP ' + r.status }; };
    UI.socApi = base; UI.tokTest = { json: jf };
    const put = async (k, d, t) => { const r = await fetch(base + '/v1/cloud/file/' + encodeURIComponent(k), { method: 'PUT', headers: { ...hdr, 'content-type': t || 'application/octet-stream' }, body: d }); return r.ok ? { ok: true } : { ok: false, error: 'HTTP ' + r.status }; };
    UI.cloudTest = { json: jf, put, big: put };
    window.strmQueue = () => { }; window.strmBackfill = () => { }; window.cloud3D = async () => { }; window.storageCheck = () => { };
    UI.acct = { available: true, signedIn: true, uid, name: 'Owner', email }; UI.acctProfile = null; S.cloud = { on: false, scope: 'all' }; }, [base, UID, EMAIL]);
  const ev = (f, a) => w.evaluate(f, a);
  const until = async (fn, arg, ms = 20000) => { try { await w.waitForFunction(fn, arg, { timeout: ms, polling: 200 }); return true; } catch (e) { return false; } };
  const both = async name => { if (!SHOTS) return; fs.mkdirSync(SHOTS, { recursive: true }); for (const tone of ['dark', 'light']) { await ev(t => { S.prefs.theme = t; applyPrefs(); }, tone); await sleep(450); await w.screenshot({ path: path.join(SHOTS, name + '-' + tone + '.png') }); } await ev(() => { S.prefs.theme = 'dark'; applyPrefs(); }); await sleep(250); };
  const row = id => db.prepare('SELECT * FROM shares WHERE id = ?').bind(id).first();
  const click = async sel => { await w.click(sel); await sleep(150); };

  /* a project with two discs: Movie (Deluxe), 3 songs on Disc 2 */
  const CID = await ev(async ([b64]) => { const blob = new Blob([Uint8Array.from(atob(b64), c => c.charCodeAt(0))], { type: 'audio/wav' }), c = newProject('Movie (Deluxe)'); c.artists = ['Owner']; c.tracks = [];
    for (const title of ['Opening', 'Theme', 'Bonus One', 'Bonus Two', 'Bonus Three']) { const f = new File([blob], title + '.wav', { type: 'audio/wav' }), t = newTrack(f, title); t.dur = 1; t.ext = 'wav'; t.size = f.size; await DB.put(t.id, f); srcs[t.id] = URL.createObjectURL(f); S.tracks.push(t); c.tracks.push(t.id); }
    c.discs = [{ id: 'd1', name: 'Disc 1' }, { id: 'd2', name: 'Disc 2' }]; c.discOf = {}; c.tracks.forEach((id, i) => { c.discOf[id] = i < 2 ? 'd1' : 'd2'; });
    S.cols.push(c); save(); S.view = 'collection'; S.colId = c.id; refresh(); return c.id; }, [wav(440).toString('base64')]);

  await ev(id => openShare('project', id), CID);
  ok('the share window opens with Permissions before the link is made: Play and Follow always on (a live album by default), the rest off', await until(() => { const b = document.querySelector('#shr-body'); if (!b || !b.querySelector('[data-act="shr-make"]')) return false; const sw = [...b.querySelectorAll('.shr-perms .switch')]; return sw.length === 4 && sw[0].disabled && sw[1].disabled && sw.slice(0, 2).every(x => x.getAttribute('aria-checked') === 'true') && sw.slice(2).every(x => x.getAttribute('aria-checked') === 'false') && /Ask to collaborate/.test(b.textContent) && !/Add to library/.test(b.querySelector('.shr-perms').textContent); }, null, 30000));
  await both('01-create-permissions');
  await click('#shr-body [data-act="shr-np"][data-k="allowDownload"]');
  await click('#shr-body [data-act="shr-make"]');
  ok('the whole-project link is made (songs upload first)', await until(() => UI.shr.share && UI.shr.share.url && !UI.shr.busy, null, 40000));
  const whole = await ev(() => UI.shr.share.id);
  { const r = await row(whole); ok('it was made with the permissions picked: a live album, downloads on, add and collaborate off', r && r.mode === 'live' && r.allow_download === 1 && r.allow_add === 0 && r.allow_collab === 0, r); }
  ok('the link shows its Permissions (Downloads on)', await ev(() => { const b = document.querySelector('#shr-body [data-act="shr-perm"][data-k="allowDownload"]'); return !!b && b.getAttribute('aria-checked') === 'true'; }));
  await click('#shr-body [data-act="shr-perm"][data-k="allowCollab"]');
  ok('a permission can be changed after: Ask to collaborate on', await until(() => UI.shr.share.allowCollab === true && !UI.shr.busy) && (await row(whole)).allow_collab === 1);
  ok('the page is told: Ask to collaborate is offered', (await pub('/s/' + whole + '/meta')).j.allowCollab === true);

  /* a link for Disc 2 */
  await click('#shr-body [data-act="shr-mode"][data-k="discs"]');
  await click('#shr-body [data-act="shr-pd"][data-k="Disc 2"]');
  ok('making a part link also shows Permissions', await ev(() => document.querySelectorAll('#shr-body .shr-perms [data-act="shr-np"]').length === 2));
  await click('#shr-body [data-act="shr-mksel"]');
  ok('the Disc 2 link is made', await until(() => (UI.shr.links || []).length === 1 && !UI.shr.busy));
  const part = await ev(() => UI.shr.links[0].id);
  ok('the same disc again: the window says it has a link and offers to copy it', await ev(() => /already has a link/.test(document.querySelector('#shr-body').textContent) && !document.querySelector('#shr-body [data-act="shr-mksel"]').disabled));
  await click('#shr-body [data-act="shr-mksel"]');
  ok('the same disc again reuses its link: no duplicate card', await until(() => !UI.shr.busy) && await ev(() => UI.shr.links.length === 1 && document.querySelectorAll('#shr-body .shr-ln').length === 1) && (await db.prepare("SELECT COUNT(*) n FROM shares WHERE ref = ? AND disabled = 0").bind(CID).first()).n === 2);
  ok('the toast says it copied the link it already had', await ev(() => new Promise(r => setTimeout(() => r(window.__t.some(t => /already had a link/.test(t))), 600))));
  await click('#shr-body [data-act="shr-pd"][data-k="Disc 2"]'); await click('#shr-body [data-act="shr-pd"][data-k="Disc 1"]');
  ok('at two links, a new one is blocked and the window says why', await ev(() => { const b = document.querySelector('#shr-body'); return /You can have two links for this\./.test(b.textContent) && /Turn one off first/.test(b.textContent) && b.querySelector('[data-act="shr-mksel"]').disabled; }));
  await both('02-limit');
  ok('the server refuses a third link too', (await ev(async ([cid]) => { const I = shrInfo('project', cid); const r = await CLD().json('POST', '/v1/shares', { ...shrBody(I), title: 'x', sel: { mode: 'discs', discs: ['Disc 1'] } }); return r.ok ? 'made' : r.error; }, [CID])) === 'You can have two links for this. Turn one off first.');

  /* the part link's Permissions */
  await click(`#shr-body [data-act="shr-lperm"][data-id="${part}"]`);
  ok('each part card has a Permissions control that opens its switches', await ev(id => document.querySelectorAll(`#shr-body .shr-ln [data-act="shr-lp"][data-id="${id}"]`).length === 2, part));
  await both('03-part-permissions');
  await click(`#shr-body [data-act="shr-lp"][data-id="${part}"][data-k="allowCollab"]`);
  ok('a part link permission changes: Ask to collaborate on', await until(id => (UI.shr.links.find(x => x.id === id) || {}).allowCollab === true && !UI.shr.busy, part) && (await row(part)).allow_collab === 1);
  ok('the server enforces: downloads are off on the part link', (await fetch(base + '/s/' + part + '/d/0')).status === 403 && (await pub('/s/' + part + '/meta')).j.allowDownload === false);

  /* turning a link off deletes it, with Undo */
  await click(`#shr-body [data-act="shr-loff"][data-id="${part}"]`);
  ok('turning the part link off takes it out of the list at once', await until(() => !UI.shr.busy && UI.shr.links.length === 0 && !document.querySelector('#shr-body .shr-ln')));
  ok('an Undo shows for a few seconds', await ev(() => !!document.querySelector('#shr-body .shr-undo [data-act="shr-undo"]')));
  await both('04-undo');
  ok('the address stops working', (await fetch(base + '/s/' + part)).status === 410);
  await click('#shr-body [data-act="shr-undo"]');
  ok('Undo brings it back, same address, same permissions', await until(() => !UI.shr.busy && UI.shr.links.length === 1) && (await fetch(base + '/s/' + part)).status === 200 && (await row(part)).allow_collab === 1);
  await click(`#shr-body [data-act="shr-loff"][data-id="${part}"]`); await until(() => !UI.shr.busy && UI.shr.links.length === 0);
  ok('the Undo goes away by itself', await until(() => !document.querySelector('#shr-body .shr-undo'), null, 12000));
  await db.prepare('UPDATE shares SET updated = ? WHERE id = ?').bind(Date.now() - 120e3, part).run();
  await click('#shr-body [data-act="shr-mode"][data-k="whole"]');
  await click('#shr-body [data-act="shr-off"]');
  ok('turning the whole link off: one click, the window goes back to Create link', await until(() => !UI.shr.busy && UI.shr.share === null && !!document.querySelector('#shr-body [data-act="shr-make"]')));
  ok('both rows are gone from the database (the old one for good), the addresses are dead', !(await row(part)) && (await fetch(base + '/s/' + part)).status === 404 && (await fetch(base + '/s/' + whole)).status === 410);
  await ev(() => { closeModal(); }); await sleep(300); await ev(id => openShare('project', id), CID);
  ok('opened again: no links listed', await until(() => UI.shr && UI.shr.share === null && UI.shr.need !== null && (UI.shr.links || []).length === 0 && !!document.querySelector('#shr-body [data-act="shr-make"]'), null, 20000));
  ok('a visitor cannot ask on a link that is gone', (await pub('/s/' + whole + '/ask', { method: 'POST', headers: { authorization: 'Bearer dev:' + VIS, 'content-type': 'application/json' }, body: '{}' })).s === 410);
  ok('no page errors', errs.length === 0, errs);
  await app.close().catch(() => { }); await mf.dispose(); fs.rmSync(TMP, { recursive: true, force: true });
  console.log(fails ? '\n' + fails + ' FAILED' : '\nall ' + passes + ' passed'); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
