// Post to my profile from a song's or a project's right-click menu (owner, 2026-12-02), in the real Electron app against a local Miniflare worker
// (backend/token-server/src/index.js, DEV_AUTH). The song menu lists the song's versions (Original and each added one); picking one opens the
// post window on the Portfolio with that version's audio. A listener is sent to Artist profile; the project menu also posts the cover and name.
// Run (Linux): xvfb-run -a -s "-screen 0 1600x1000x24" node desktop/test/post-from-menu.e2e.js     Env: COMPASS_CFG, SHOTS, ELECTRON, PLAYWRIGHT.
const { _electron } = require(process.env.PLAYWRIGHT || 'playwright'); const fs = require('fs'), path = require('path'), os = require('os');
const W = path.join(__dirname, '..'), WT = path.join(__dirname, '../..'), EXE = process.env.ELECTRON || path.join(W, 'node_modules/electron/dist/electron');
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'compass-pm-')), SHOTS = process.env.SHOTS || '';
const { Miniflare } = require(path.join(WT, 'backend/token-server/node_modules/miniflare'));
const sleep = ms => new Promise(r => setTimeout(r, ms));
let fails = 0, passes = 0; const ok = (name, v, info) => { console.log((v ? '  ok  ' : '  FAIL ') + name + (!v && info !== undefined ? '  ' + JSON.stringify(info).slice(0, 500) : '')); if (v) passes++; else fails++; };
const wav = (secs, hz) => { const rate = 8000, n = Math.round(secs * rate), b = Buffer.alloc(44 + n * 2); b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVE', 8); b.write('fmt ', 12); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(Math.sin(i / rate * hz * 2 * Math.PI) * 9000), 44 + i * 2); return b; };
(async () => {
  if (!process.env.COMPASS_CFG) process.env.COMPASS_CFG = await require('./make-fixture').fresh();
  const { privateKey } = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
  const mf = new Miniflare({ modules: true, modulesRoot: path.resolve(WT), modulesRules: [{ type: 'ESModule', include: ['**/*.js'] }], scriptPath: WT + '/backend/token-server/src/index.js', compatibilityDate: '2024-11-01', host: '127.0.0.1', port: 0,
    d1Databases: ['DB'], r2Buckets: ['FILES'], durableObjects: { CALLBOX: 'CallBox' }, bindings: { TOKEN_KEY: JSON.stringify(await crypto.subtle.exportKey('jwk', privateKey)), DEV_AUTH: '1', FIREBASE_PROJECT: 'compass-b7b11', ADMIN_EMAILS: 'admin@example.com' } });
  const base = String(await mf.ready).replace(/\/$/, ''), db = await mf.getD1Database('DB');
  for (const st of fs.readFileSync(WT + '/backend/token-server/schema.sql', 'utf8').replace(/--.*$/gm, '').split(';').map(s => s.trim()).filter(Boolean)) await db.prepare(st).run();
  const call = async (as, p, { method, body } = {}) => { const r = await fetch(base + p, { method: method || (body ? 'POST' : 'GET'), headers: { authorization: 'Bearer dev:' + as, 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }); return { s: r.status, j: await r.json().catch(() => ({})) }; };
  const ME = 'ua:alice@example.com'; await call(ME, '/v1/me/handle', { body: { handle: 'alice' } }); await call(ME, '/v1/me/profile', { method: 'PUT', body: { name: 'Alice Moreno' } });

  const CFG = path.join(TMP, 'cfg'); fs.cpSync(process.env.COMPASS_CFG, CFG, { recursive: true });
  const app = await _electron.launch({ executablePath: EXE, args: ['--no-sandbox', W], cwd: W, env: { ...process.env, XDG_CONFIG_HOME: CFG } });
  const w = await app.firstWindow(), errs = []; w.on('pageerror', e => errs.push(e.message)); await w.setViewportSize({ width: 1500, height: 900 }); await sleep(6000);
  const ev = (f, a) => w.evaluate(f, a);
  const until = async (f, a, ms = 15000) => { try { await w.waitForFunction(f, a, { timeout: ms, polling: 200 }); return true; } catch (e) { return false; } };
  const shot = async n => { if (!SHOTS) return; fs.mkdirSync(SHOTS, { recursive: true }); for (const t of ['dark', 'light']) { await ev(t => { S.prefs.theme = t; applyPrefs(); }, t); await sleep(400); await w.screenshot({ path: path.join(SHOTS, n + '-' + t + '.png') }); } await ev(() => { S.prefs.theme = 'dark'; applyPrefs(); }); };
  const signIn = () => ev(async ([base, uid, email]) => { UI.socApi = base; await featuresLoad();
    UI.tokTest = { json: async (m, p, b) => { const r = await fetch(base + p, { method: m, headers: { authorization: 'Bearer dev:' + uid + ':' + email, 'content-type': 'application/json' }, body: b == null ? undefined : typeof b === 'string' ? b : JSON.stringify(b) }); const j = await r.json().catch(() => ({})); return r.ok ? { ok: true, data: j } : { ok: false, error: j.error || 'HTTP ' + r.status }; } };
    UI.acct = { available: true, signedIn: true, uid, name: 'alice', email }; UI.acctProfile = null; await profSync(); acctChip(); }, [base, 'ua', 'alice@example.com']);
  const menuItems = () => ev(() => [...document.querySelectorAll('#ctx .ctx-i, #ctxsub .ctx-i, #ctxsub .ctx-head')].map(e => e.textContent.trim()));
  const openSub = () => ev(() => { const b = [...document.querySelectorAll('#ctx .ctx-i.has-sub')].find(e => /^Share/.test(e.textContent.trim())); if (!b) return false; ctxOpenSub(b); return !!document.querySelector('#ctxsub'); }); /* the song menu: Share › holds Post to my profile */
  try {
    await ev(() => { try { obClose('skip'); } catch (e) { } S.prefs.theme = 'dark'; save(); }); await signIn(); await ev(() => { window.__t = []; const o = toast; window.toast = (m, ...r) => { window.__t.push(String(m)); return o(m, ...r); }; });
    /* a project with two songs; the first gets a second version */
    const ids = await ev(async ([a, b, v]) => { const fl = [new File([new Uint8Array(a)], '01 Night Drive.wav', { type: 'audio/wav' }), new File([new Uint8Array(b)], '02 Low Tide.wav', { type: 'audio/wav' })];
      const c = newProject('Night Tapes'); c.type = 'ep'; S.cols.unshift(c);
      for (const [i, f] of fl.entries()) { const t = newTrack(f, i ? 'Low Tide' : 'Night Drive', 'Alice M', { status: 'final', ext: 'wav' }); const u = URL.createObjectURL(f); t.dur = await probeDur(u); srcs[t.id] = u; await DB.put(t.id, f); t.size = f.size; S.tracks.push(t); c.tracks.push(t.id); }
      const t = colTracks(c).find(t => /Night Drive/.test(t.title)); const vid = uid(), f = new File([new Uint8Array(v)], 'Night Drive (radio).wav', { type: 'audio/wav' }); srcs[vid] = URL.createObjectURL(f); await DB.put(vid, f);
      t.versions = [...(t.versions || []), { id: vid, name: 'Radio edit', dur: 3, added: Date.now() }]; save(); act('col', { dataset: { id: c.id } }); return { cid: c.id, tid: t.id, vid }; }, [[...wav(5, 440)], [...wav(4, 330)], [...wav(3, 550)]]);
    ok('a project with a two-version song', !!ids, ids); if (!ids) throw new Error('no project');
    await sleep(800);

    console.log('song menu, listener');
    await ev(([tid, cid]) => { ctxMenu(300, 200, trackMenu(trk(tid), true)); }, [ids.tid, ids.cid]);
    ok('the song menu has Share ›, with Post to my profile in it', await openSub() && (await menuItems()).some(t => /Post to my profile/.test(t)), await menuItems());
    ok('its sub-menu lists the versions, playing one first', await openSub() && await ev(() => { const L = [...document.querySelectorAll('#ctxsub .ctx-i')].map(e => e.textContent.trim()); return L.length === 3 && /^Share/.test(L[0]) && /Original \(playing now\)/.test(L[1]) && /Radio edit/.test(L[2]); }), await menuItems());
    await shot('pm-song-menu');
    await ev(() => [...document.querySelectorAll('#ctxsub .ctx-i')].find(e => /Radio edit/.test(e.textContent)).click());
    ok('a listener is sent to Artist profile', await until(() => UI.modal && UI.modal.kind === 'profile' && UI.pf && UI.pf.tab === 'artist'), await ev(() => ({ toasts: window.__t, modal: UI.modal && UI.modal.kind, tab: UI.pf && UI.pf.tab, me: socMe(), ctx: !!document.querySelector('#ctx') })));
    await ev(() => closeModal()); await sleep(300);

    console.log('song menu, artist');
    await db.prepare("UPDATE profiles SET artist_on = 1, artist = 'Alice M' WHERE handle = 'alice'").run(); await ev(() => profSync());
    await ev(([tid]) => { ctxMenu(300, 200, trackMenu(trk(tid), true)); }, [ids.tid]); await openSub();
    await ev(() => [...document.querySelectorAll('#ctxsub .ctx-i')].find(e => /Radio edit/.test(e.textContent)).click());
    ok('the post window opens on her Portfolio with the Radio edit', await until(() => UI.modal && UI.modal.kind === 'profile' && pfOwn() && !!document.querySelector('#stm-cmp.open') && UI.soc.draft.song && /Night Drive \(Radio edit\)/.test(UI.soc.draft.song.title)), await ev(() => UI.soc.draft.song && UI.soc.draft.song.title));
    ok('it carries that version\'s audio', await ev(async vid => { const b = await DB.get(vid); return UI.soc.draft.song.blob.size === b.size; }, ids.vid));
    ok('with the project\'s name', await ev(() => UI.soc.draft.song.name === 'Night Tapes'));
    await shot('pm-song-composer');
    await w.locator('#soc-text').fill('Radio edit of Night Drive.'); await w.locator('#stm-cmp [data-act="soc-post"]').click();
    ok('posted: it lands on her Portfolio as a song post', await until(() => [...document.querySelectorAll('#modal .pfx-tab .po')].some(e => /Radio edit of Night Drive/.test(e.textContent) && e.querySelector('.sbx')), null, 40000));
    const row = await db.prepare("SELECT song FROM posts WHERE uid = 'ua' AND song IS NOT NULL").first();
    ok('the server has the song with that version\'s size', row && JSON.parse(row.song).size === wav(3, 550).length, row);
    await shot('pm-song-posted'); await ev(() => closeModal()); await sleep(300);

    console.log('project menu');
    await ev(cid => ctxMenu(300, 200, projectMenu(col(cid))), ids.cid);
    ok('the project menu stays at 12 rows at most', await ev(() => document.querySelectorAll('#ctx > .ctx-i').length <= 12), await menuItems());
    ok('Share holds Post to my profile…', await ev(() => { const b = [...document.querySelectorAll('#ctx .ctx-i.has-sub')].find(e => /^Share/.test(e.textContent.trim())); if (!b) return false; ctxOpenSub(b); const p = [...document.querySelectorAll('#ctxsub .ctx-i')].find(e => /Post to my profile/.test(e.textContent)); if (!p) return false; p.click(); return true; }), await menuItems());
    await sleep(300);
    ok('with the cover and name, each song and each version on its own row', await ev(() => { const L = [...document.querySelectorAll('#ctx .ctx-i')].map(e => e.textContent.trim()); return /cover and name/.test(L[0]) && L.some(t => /Night Drive · Original/.test(t)) && L.some(t => /Night Drive · Radio edit/.test(t)) && L.some(t => /^Low Tide$/.test(t)); }), await menuItems());
    await shot('pm-proj-menu');
    await ev(() => [...document.querySelectorAll('#ctx .ctx-i')].find(e => /cover and name/.test(e.textContent)).click());
    ok('the cover-and-name post opens with the project name', await until(() => !!document.querySelector('#stm-cmp.open') && /Night Tapes/.test(document.querySelector('#soc-text').value)), await ev(() => (document.querySelector('#soc-text') || {}).value));
    await ev(() => socCmpClose(true)); await sleep(300);
    ok('no page errors', !errs.length, errs);
  } catch (e) { fails++; console.log('  FAIL test crashed', String(e.stack || e).slice(0, 900)); }
  console.log(`${passes} passed, ${fails} failed`); await app.close().catch(() => { }); await mf.dispose(); fs.rmSync(TMP, { recursive: true, force: true }); process.exit(fails ? 1 : 0);
})();
