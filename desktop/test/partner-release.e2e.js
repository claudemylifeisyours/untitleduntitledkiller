// Music Store for Artists in the app (the app only links to the website; editing is on the site) and DATA SAFETY: an author's project and the Store version are two separate albums.
// Real worker (Miniflare, D1 and R2 in memory; the app's Store and account calls are routed to it). Covers: the Artists button on the Store and the profile, the Store page CD | Vinyl switch,
// the split of a published project into project + Store copy, and deleting either one leaves the other whole.
// Run (Linux): xvfb-run -a node desktop/test/partner-release.e2e.js   Env: SHOTS (folder for light and dark screenshots). Needs backend/token-server/node_modules.
const path = require('path'), fs = require('fs'), zlib = require('zlib');
const { _electron } = require(process.env.PLAYWRIGHT || 'playwright');
const D = path.join(__dirname, '..'), B = path.join(D, '../backend/token-server'), sleep = ms => new Promise(r => setTimeout(r, ms));
const EXE = process.env.ELECTRON || path.join(D, 'node_modules/electron/dist/electron');
let fails = 0, passes = 0; const ok = (c, what, info) => { if (c) { passes++; console.log('  ok  ' + what); } else { fails++; console.log('  FAIL ' + what + (info !== undefined ? '  ' + JSON.stringify(info).slice(0, 300) : '')); } };
const crc = (() => { const t = []; for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return b => { let c = 0xffffffff; for (const x of b) c = t[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }; })();
const png = (w, h, f) => { const raw = Buffer.alloc((w * 3 + 1) * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const [r, g, b] = f(x / w, y / h), o = y * (w * 3 + 1) + 1 + x * 3; raw[o] = r; raw[o + 1] = g; raw[o + 2] = b; }
  const ch = (t, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]), c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); }, ih = Buffer.alloc(13); ih.writeUInt32BE(w, 0); ih.writeUInt32BE(h, 4); ih[8] = 8; ih[9] = 2;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), ch('IHDR', ih), ch('IDAT', zlib.deflateSync(raw)), ch('IEND', Buffer.alloc(0))]); };
const wav = bytes => { const h = Buffer.alloc(44); h.write('RIFF', 0); h.writeUInt32LE(36 + bytes, 4); h.write('WAVEfmt ', 8); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22); h.writeUInt32LE(8000, 24); h.writeUInt32LE(8000, 28); h.writeUInt16LE(1, 32); h.writeUInt16LE(8, 34); h.write('data', 36); h.writeUInt32LE(bytes, 40); return Buffer.concat([h, Buffer.alloc(bytes, 128)]); };
(async () => {
  const { Miniflare } = require(path.join(B, 'node_modules/miniflare')); const E = await import(path.join(D, '../shared/e2e.js'));
  const { privateKey } = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
  const mf = new Miniflare({ modules: true, modulesRoot: path.join(B, '../..'), modulesRules: [{ type: 'ESModule', include: ['**/*.js'] }], scriptPath: path.join(B, 'src/index.js'), compatibilityDate: '2024-11-01', d1Databases: ['DB'], r2Buckets: ['FILES'],
    bindings: { TOKEN_KEY: JSON.stringify(await crypto.subtle.exportKey('jwk', privateKey)), DEV_AUTH: '1', FIREBASE_PROJECT: 'compass-b7b11', ADMIN_EMAILS: 'admin@example.com' } });
  const db = await mf.getD1Database('DB'); for (const st of fs.readFileSync(path.join(B, 'schema.sql'), 'utf8').replace(/--.*$/gm, '').split(';').map(s => s.trim()).filter(Boolean)) await db.prepare(st).run();
  let AS = null; const ME = 'pt1234567:robert@example.com', ADMIN = 'a1:admin@example.com';
  const call = async (as, m, p, b) => { const r = await mf.dispatchFetch('http://x' + p, { method: m, headers: { ...(as ? { authorization: 'Bearer dev:' + as } : {}), 'content-type': 'application/json' }, body: b == null ? undefined : JSON.stringify(b) }); let j = null; try { j = await r.clone().json(); } catch (e) { } return { s: r.status, j, r }; };
  // the owner's account is the one linked to the artist "sxteen ways" (profile @sxteenways); Movie was made in the admin panel
  await call(ME, 'GET', '/v1/me/profile'); await db.prepare("UPDATE profiles SET handle = 'sxteenways', artist = 'sxteen ways', artist_on = 1, name = 'Robert' WHERE uid = 'pt1234567'").run();
  await call(ADMIN, 'POST', '/v1/admin/release', { id: 'sxteen-ways-movie', title: 'Movie', artist: 'sxteen ways', free: true, listed: true, artistUser: 'sxteenways', description: 'The mixtape.' });
  const R2x = await mf.getR2Bucket('FILES'), R2 = { put: (k, b, o) => R2x.put(k, Uint8Array.from(b).buffer, o) }; await R2.put('releases/sxteen-ways-movie/cover.png', png(300, 300, (x, y) => [40 + x * 120, 60 + y * 90, 150 + x * 60]), { httpMetadata: { contentType: 'image/png' } });
  await R2.put('releases/sxteen-ways-movie/01 Movie Intro.wav', wav(2000)); await R2.put('releases/sxteen-ways-movie/02 Bring It Back.wav', wav(2000));
  await db.prepare("UPDATE releases SET cover = 'cover.png', files = ? WHERE id = 'sxteen-ways-movie'").bind(JSON.stringify(['01 Movie Intro.wav', '02 Bring It Back.wav'])).run();
  ok((await call(ADMIN, 'POST', '/v1/admin/partners', { handle: 'sxteenways', note: 'owner' })).j.partner_id.startsWith('ptn_'), 'admin makes the owner a partner (by the artist\'s profile handle)');
  const id0 = await E.createIdentity('x'); await call(ME, 'POST', '/v1/msg/identity', { ecdh: id0.pub.ecdh, sign: id0.pub.sign }); await call(ME, 'PUT', '/v1/msg/backup', await E.createPinBackup(id0, '4821'));
  AS = ME; const STORE = 'https://compass-tokens.compassmusicplayer.workers.dev';
  const app = await _electron.launch({ executablePath: EXE, args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', D], cwd: D, env: { ...process.env, ...(process.env.COMPASS_CFG ? { XDG_CONFIG_HOME: process.env.COMPASS_CFG } : {}) } });
  const w = await app.firstWindow(), errs = []; w.on('pageerror', e => errs.push(String(e.stack || e.message).slice(0, 300)));
  const ev = (f, a) => w.evaluate(f, a), shots = process.env.SHOTS; await w.setViewportSize({ width: 1440, height: 900 }); await sleep(5000);
  await w.route(STORE + '/**', async route => { const u = new URL(route.request().url()), r = await mf.dispatchFetch('http://x' + u.pathname + u.search, { method: route.request().method(), headers: { 'content-type': 'application/json' } });
    await route.fulfill({ status: r.status, headers: { 'content-type': r.headers.get('content-type') || 'application/json', 'access-control-allow-origin': '*' }, body: Buffer.from(await r.arrayBuffer()) }); });
  await w.exposeFunction('__srv', async (m, p, b) => { const r = await call(AS, m, p, b); return r.s < 300 ? { ok: true, data: r.j } : { ok: false, error: (r.j && r.j.error) || 'HTTP ' + r.s }; });
  await ev(() => { try { obClose('skip'); } catch (e) { } UI.acct = { signedIn: true, available: true, uid: 'pt1234567' }; UI.tokTest = { json: (m, p, b) => window.__srv(m, p, b), list: async () => ({ ok: true, tokens: [] }), claim: async () => ({ ok: false, error: 'no' }), redeem: async () => ({ ok: false, error: 'no' }), file: async () => ({ ok: false }) }; S.prefs.skin = 'crystal'; save(); });
  const shot = async name => { if (!shots) return; for (const t of ['light', 'dark']) { await ev(t => { S.prefs.theme = t; save(); applyPrefs(); }, t); await sleep(500); await w.screenshot({ timeout: 10000, path: path.join(shots, name + '-' + t + '.png') }).catch(e => console.log('  (screenshot skipped: ' + name + ')')); } };
  const txt = sel => ev(s => ($(s) || {}).textContent || '', sel), click = async sel => { await w.locator(sel).first().click(); await sleep(350); };
  const wait = async (f, ms = 15000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await ev(f).catch(() => false)) return true; await sleep(200); } return false; };
  try {
    console.log('Link to the website');
    await call(ADMIN, 'POST', '/v1/admin/release', { id: 'sxteen-ways-movie', title: 'Movie', artist: 'sxteen ways', free: true, listed: true, artistUser: 'sxteenways' }); // (again: refresh the list below)
    await ev(() => { window.__opened = []; window.open = u => { window.__opened.push(u); return null; }; S.view = 'store'; S.storeSide = 'music'; UI.srv = null; refresh(); }); ok(await wait(() => UI.relOwn && UI.relOwn.has('sxteen-ways-movie')), 'the app knows which releases are the account\'s own');
    await sleep(800); ok(await ev(() => !!$('#main [data-act="artists-site"]') && !$('#main [data-act="rel-edit"]') && !$('#main [data-act="rel-new"]')), 'the Store front links to Music Store for Artists and has no editor'); await shot('01-store-front');
    await click('#main [data-act="artists-site"]'); ok((await ev(() => window.__opened))[0] === STORE + '/artists', 'the button opens the website', await ev(() => window.__opened));
    await ev(() => { UI.srvOpen = 'sxteen-ways-movie'; renderMain(); }); await sleep(800); ok(await ev(() => !!$('#main .srv-buy [data-act="artists-site"]') && !$('#main [data-act="rel-edit"]')), 'the owner\'s album page links to the website, with no in-app editing'); await shot('02-album-page');
    await ev(() => { UI.srvOpen = null; openProfile(); }); await sleep(1200); const hasBtn = await ev(() => !!document.querySelector('[data-act="artists-site"]')); ok(hasBtn, 'the artist profile has the button'); await shot('03-profile'); await ev(() => { closeModal(); });
    console.log('Vinyl in the Store');
    const pnl = png(240, 240, () => [150, 50, 50]); const keys = ['vFront', 'vBack', 'vSpine', 'vInner', 'vInnerB', 'vLabelA', 'vLabelB'];
    for (const k of keys) await call(ME, 'PUT', '/v1/me/releases/sxteen-ways-movie/kit/vinyl/' + k, { data: 'data:image/png;base64,' + pnl.toString('base64') }); await call(ME, 'POST', '/v1/me/releases/sxteen-ways-movie/kit/vinyl', { bleed: 3.175 });
    await ev(() => { UI.srv = null; UI.srvOpen = 'sxteen-ways-movie'; storeLoad(true); }); ok(await wait(() => !!$('#main .srv-fmt')), 'the album page has a CD | Vinyl switch'); await sleep(2500); await shot('04-store-cd');
    await click('.srv-fmt [data-k="vinyl"]'); await sleep(2500); ok(await ev(() => vinOn(UI.srvTmp)), 'Vinyl shows the vinyl case'); await shot('05-store-vinyl');
    console.log('Data safety: split, then delete either one');
    const st = await ev(async () => { UI.srvOpen = null; S.concept = S.concept || {}; S.concept.artist = 'sxteen ways';
      const c = S.cols.find(x => !isFolder(x) && x.tracks.length >= 1 && !x.example) || null; if (!c) return { err: 'no project in the fixture' };
      for (const id of c.tracks) await DB.put(id, new Blob(['audio ' + id])); /* the project's songs are really on this computer */ c.mine = true; c.srvTok = { id: 'tok_split', rel: 'sxteen-ways-movie', no: 1, size: null, at: Date.now(), sealed: false, redeemed: 1, cert: null }; c.name = 'Movie'; c.artists = ['sxteen ways']; cdDesign(c); save();
      const trackIds = [...c.tracks], pid = c.id; await splitMine(); const k = S.cols.find(x => x.srvTok && x.srvTok.id === 'tok_split'), p = col(pid);
      return { pid, kid: k && k.id, trackIds, pMine: p && p.mine, pArch: p && p.archived, pTok: p && !!p.srvTok, pTo: p && p.publishedTo, kMine: k && k.mine, kDesign: !!(k && S.cd.designs && S.cd.designs[k.id]), pDesign: !!(S.cd.designs && S.cd.designs[pid]),
        kTracks: k && [...k.tracks], pTracks: [...p.tracks], shared: k ? k.tracks.filter(t => p.tracks.includes(t)).length : -1, count: S.cols.filter(x => x.name === 'Movie').length }; });
    ok(!st.err && st.kid && st.kid !== st.pid, 'a published project is split into two albums', st);
    ok(st.pMine === false && st.pArch === false && !st.pTok && st.pTo === st.kid && st.pDesign, 'the project stays out of the Archive (owner), keeps its design and no Store token', st);
    ok(st.kMine === true && !st.kDesign && st.shared === 0 && st.kTracks.length === st.pTracks.length, 'the Store version is a read-only digital album with its own copies of the songs', st);
    const inDB = await ev(async ids => { const out = []; for (const id of ids) out.push(!!(await DB.get(id))); return out; }, st.pTracks);
    // delete the Store copy everywhere: only its own files go; the project's songs stay in this computer and are not asked of the cloud
    const del = await ev(async st => { S.cloud = S.cloud || { fp: {}, fp3d: {}, fp3dv: {}, info: {} }; const calls = []; UI.cloudTest = { json: async (m, p, b) => { calls.push([m, p, b && b.keys]); return { ok: true, data: { freed: 0 } }; } }; UI.acct = { ...UI.acct, signedIn: true };
      const k = col(st.kid), before = [...col(st.pid).tracks]; await cmRemove(k, true); trashProject(k);
      const gone = !col(st.kid), p = col(st.pid), keys = calls.flatMap(c => c[2] || []);
      return { gone, projectThere: !!p && !p.remote, tracksSame: JSON.stringify(p.tracks) === JSON.stringify(before), tracksInState: before.every(id => !!trk(id)), keysTouchProject: keys.some(k => before.includes(k) || k.startsWith('art:' + ((p.covers[0] || {}).id || '~'))), designKept: !!(S.cd.designs && S.cd.designs[st.pid]) }; }, st);
    ok(del.gone && del.projectThere && del.tracksSame && del.tracksInState && del.designKept, 'deleting the Store copy leaves the project whole', del); ok(!del.keysTouchProject, 'and asks the cloud to remove none of the project\'s files', del);
    ok((await ev(async ids => { const out = []; for (const id of ids) out.push(!!(await DB.get(id))); return out; }, st.pTracks)).every(Boolean), 'the project\'s songs are still on this computer');
    ok((await call(null, 'GET', '/v1/store')).j.releases.some(r => r.id === 'sxteen-ways-movie') && (await R2x.head('releases/sxteen-ways-movie/01 Movie Intro.wav')) !== null, 'the release on the server is untouched');
    // and the other way: deleting the project never touches the Store release files on the server
    const del2 = await ev(async st => { S.cloud = S.cloud || { fp: {}, fp3d: {}, fp3dv: {}, info: {} }; const calls = []; UI.cloudTest = { json: async (m, p, b) => { calls.push([m, p, b && b.keys]); return { ok: true, data: { freed: 0 } }; } }; const p = col(st.pid); await cmRemove(p, true); trashProject(p); return { gone: !col(st.pid), keys: calls.flatMap(c => c[2] || []) }; }, st);
    ok(del2.gone && del2.keys.every(k => !/releases\//.test(k) && !/^[^:]*\//.test(k)), 'deleting the project only ever names its own cloud files, never releases/ keys', del2);
    ok((await R2x.head('releases/sxteen-ways-movie/01 Movie Intro.wav')) !== null && (await call(null, 'GET', '/v1/store')).j.releases.some(r => r.id === 'sxteen-ways-movie'), 'the Store release is still whole after the project is deleted');
    console.log('Features: tag an artist from Social, and Publish for Partners');
    const FR = 'fe1234567:mina@example.com'; await call(FR, 'GET', '/v1/me/profile'); await db.prepare("UPDATE profiles SET handle = 'minabeats', name = 'Mina Bell', artist = 'MINA', artist_on = 1 WHERE uid = 'fe1234567'").run();
    const tid = await ev(() => { const c = S.cols.find(x => !isFolder(x) && !x.archived && !x.example) || S.cols.find(x => !isFolder(x)), t = S.tracks.find(x => x.id); return { t: t.id, c: c.id, n: S.cols.length }; });
    await ev(id => { UI.tab = null; openFeatures(id); }, tid.t); await sleep(500);
    ok(await ev(() => !!$('#fx-in') && /No features yet/.test(($('#fx-list') || {}).textContent || '')), 'the Features window opens empty');
    await w.locator('#fx-in').click(); await w.keyboard.type('@min', { delay: 40 });
    ok(await wait(() => !!$('#fx-sug [role="option"] .po-av') && /MINA/.test($('#fx-sug').textContent) && /@minabeats/.test($('#fx-sug').textContent) && /Mina Bell/.test($('#fx-sug').textContent)), 'typing @ and letters lists Social profiles: picture, artist name, display name, @handle', await txt('#fx-sug'));
   
    await w.keyboard.press('ArrowDown'); await w.keyboard.press('ArrowUp'); ok(await ev(() => (UI.fxq || {}).i === 0 && $('#fx-sug .on') && $('#fx-in').getAttribute('aria-activedescendant') === 'fx-o' + UI.fxq.i), 'arrow keys move the highlight');
    await w.keyboard.press('Escape'); ok(await ev(() => !$('#fx-sug [role="option"]') && !!UI.modal && UI.modal.kind === 'feat'), 'Esc closes the list first and keeps the window open');
    await w.keyboard.type('@min', { delay: 40 }); ok(await wait(() => !!$('#fx-sug [data-act="fx-pick"] .po-av')), 'the list comes back'); await w.keyboard.press('Enter'); await sleep(300);
    ok(await ev(() => UI.fx.list.length === 1 && UI.fx.list[0].name === 'MINA' && UI.fx.list[0].handle === 'minabeats' && /MINA/.test($('#fx-list').textContent) && !!$('#fx-list [data-act="fx-prof"]')), 'Enter adds a chip with the ARTIST name and keeps the @handle link', await ev(() => UI.fx.list));
    await w.locator('#fx-in').click(); await w.keyboard.type('Plain Guest'); await w.keyboard.press('Enter'); await sleep(250);
    ok(await ev(() => UI.fx.list.length === 2 && UI.fx.list[1].name === 'Plain Guest' && !UI.fx.list[1].handle), 'a plain typed name (no account) is added with Enter');
    await w.locator('#fx-in').click(); await w.keyboard.type('@zzzqq', { delay: 30 }); await sleep(700); ok(await ev(() => /Add .zzzqq/.test($('#fx-sug').textContent)), 'no match: offers to add it as a plain name'); await w.keyboard.press('Escape');
   
    await ev(() => $('[data-act="fx-ok"]').click()); await sleep(350); ok(await ev(id => { const t = trk(id); return JSON.stringify(t.features) === '["MINA","Plain Guest"]' && t.featHandle.MINA === 'minabeats'; }, tid.t), 'Save stores the features and the handle on the song', await ev(id => trk(id).features, tid.t));
    ok(await ev(id => featsIn(trk(id), 'artist').join(',') === 'MINA,Plain Guest' && /MINA/.test(dispArtist(trk(id))), tid.t), 'the features show where they show today (under the title)', await ev(id => dispArtist(trk(id)), tid.t));
    await ev(id => openFeatures(id), tid.t); ok(await ev(() => UI.fx.list[0].handle === 'minabeats' && !!$('#fx-list [data-act="fx-prof"]')), 'reopening keeps the @handle link'); await ev(() => closeModal()); await sleep(250);
    await ev(() => { UI.acct = { signedIn: false }; }); await ev(id => openFeatures(id), tid.t); await w.locator('#fx-in').click(); await w.keyboard.type('@Solo', { delay: 30 }); await sleep(500);
    ok(await ev(() => /Add .Solo/.test($('#fx-sug').textContent) && !$('#fx-sug .po-av')), 'signed out: plain names still work (no Social search)'); await w.keyboard.press('Enter'); await sleep(200); ok(await ev(() => UI.fx.list.some(f => f.name === 'Solo')), 'signed out: Enter adds the plain name'); await ev(() => closeModal()); await sleep(250);
    await ev(() => { UI.acct = { signedIn: true, available: true, uid: 'pt1234567' }; });
    const pubOpen = async () => { await ev(id => { UI.partner = null; openModal('publish', id, { pub: true }); }, tid.c); await sleep(900); };
    await pubOpen(); ok(await wait(() => { const b = $('#pb-store'); return !!b && !$('#pb-partner').hidden; }), 'a Partner sees "Publish to the Music Store" in the Publish window'); ok(await ev(() => !!$('[data-act="pb-save"]')), 'and the local album Publish button is still there');
    await ev(() => { window.__opened = []; window.open = u => { window.__opened.push(u); return null; }; }); await click('#pb-store'); ok((await ev(() => window.__opened))[0] === STORE + '/artists', 'it opens the Music Store for Artists site'); await ev(() => closeModal()); await sleep(250);
    AS = 'np1234567:np@example.com'; await call(AS, 'GET', '/v1/me/profile'); await ev(() => { UI.acct = { signedIn: true, available: true, uid: 'np1234567' }; });
    await pubOpen(); await sleep(600); ok(await ev(() => !!$('#pb-partner') && $('#pb-partner').hidden && !$('#pb-store')), 'a non-Partner does not see it'); await ev(() => closeModal()); await sleep(250); AS = ME;
  } catch (e) { fails++; console.log('  FAIL threw', e && e.message); }
  console.log('page errors:', JSON.stringify(errs)); ok(!errs.length, 'no page errors'); console.log(`${passes} passed, ${fails} failed`); await app.close(); await mf.dispose(); process.exit(fails ? 1 : 0);
})();
