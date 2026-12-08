// Song versions in a Store-owned digital album, in the real Electron app against the real worker (Miniflare): the artist replaces a song after release
// (POST /v1/me/releases/:id/replace); on the next launch (tokSync) the owner's copy follows the newest version, the song shows a "New version available" tag and a notification,
// the song menu and the Track Menu have Change version (oldest to newest, date and note), picking a version swaps the file on this computer and clears the tag,
// playing a song clears its tag, and a free release whose author did not keep older versions leaves only the newest. Light and dark screenshots.
// Run (Linux): export COMPASS_CFG=$(cd desktop && node -e "require('./test/make-fixture').fresh().then(p=>console.log(p))"); xvfb-run -a node desktop/test/song-versions.e2e.js
// Env: COMPASS_CFG, SHOTS, ELECTRON, PLAYWRIGHT. Needs backend/token-server/node_modules (miniflare).
const path = require('path'), fs = require('fs'), zlib = require('zlib');
const { _electron } = require(process.env.PLAYWRIGHT || 'playwright');
const D = path.join(__dirname, '..'), B = path.join(D, '../backend/token-server'), sleep = ms => new Promise(r => setTimeout(r, ms));
const EXE = process.env.ELECTRON || path.join(D, 'node_modules/electron/dist/electron'), SHOTS = process.env.SHOTS || '';
let fails = 0, passes = 0; const ok = (c, what, info) => { if (c) { passes++; console.log('  ok  ' + what); } else { fails++; console.log('  FAIL ' + what + (info !== undefined ? '  ' + JSON.stringify(info).slice(0, 400) : '')); } };
const crc = (() => { const t = []; for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return b => { let c = 0xffffffff; for (const x of b) c = t[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }; })();
const png = (w, h, f) => { const raw = Buffer.alloc((w * 3 + 1) * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const [r, g, b] = f(x / w, y / h), o = y * (w * 3 + 1) + 1 + x * 3; raw[o] = r; raw[o + 1] = g; raw[o + 2] = b; }
  const ch = (t, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]), c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); }, ih = Buffer.alloc(13); ih.writeUInt32BE(w, 0); ih.writeUInt32BE(h, 4); ih[8] = 8; ih[9] = 2;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), ch('IHDR', ih), ch('IDAT', zlib.deflateSync(raw)), ch('IEND', Buffer.alloc(0))]); };
const wav = (secs, hz) => { const n = Math.round(secs * 44100), d = Buffer.alloc(n * 2), h = Buffer.alloc(44); for (let i = 0; i < n; i++) d.writeInt16LE(Math.round(Math.sin(2 * Math.PI * hz * i / 44100) * 6000), i * 2);
  h.write('RIFF', 0); h.writeUInt32LE(36 + d.length, 4); h.write('WAVEfmt ', 8); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22); h.writeUInt32LE(44100, 24); h.writeUInt32LE(88200, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(d.length, 40); return Buffer.concat([h, d]); };
const NAMES = ['01 Opening.wav', '02 Tides.wav', '03 Lanterns.wav'], SZ = s => 44 + Math.round(s * 44100) * 2;
(async () => {
  const { Miniflare } = require(path.join(B, 'node_modules/miniflare'));
  const { privateKey } = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
  const mf = new Miniflare({ modules: true, modulesRoot: path.join(B, '../..'), modulesRules: [{ type: 'ESModule', include: ['**/*.js'] }], scriptPath: path.join(B, 'src/index.js'), compatibilityDate: '2024-11-01', host: '127.0.0.1', port: 0, d1Databases: ['DB'], r2Buckets: ['FILES'],
    bindings: { TOKEN_KEY: JSON.stringify(await crypto.subtle.exportKey('jwk', privateKey)), DEV_AUTH: '1', FIREBASE_PROJECT: 'compass-b7b11', ADMIN_EMAILS: 'admin@example.com' } });
  const base = String(await mf.ready).replace(/\/$/, ''), db = await mf.getD1Database('DB'), R2x = await mf.getR2Bucket('FILES'), R2 = { put: (k, b, o) => R2x.put(k, Uint8Array.from(b).buffer, o) };
  for (const st of fs.readFileSync(path.join(B, 'schema.sql'), 'utf8').replace(/--.*$/gm, '').split(';').map(s => s.trim()).filter(Boolean)) await db.prepare(st).run();
  const call = async (as, m, p, b) => { const r = await fetch(base + p, { method: m, headers: { ...(as ? { authorization: 'Bearer dev:' + as } : {}), 'content-type': 'application/json' }, body: b == null ? undefined : JSON.stringify(b) }); return { s: r.status, j: await r.json().catch(() => ({})) }; };
  const ME = 'tm1234567:fan@example.com', ADMIN = 'a1:admin@example.com';
  await call(ADMIN, 'POST', '/v1/admin/release', { id: 'harbor-lights', title: 'Harbor Lights', artist: 'The Tidewater', free: true, listed: true, files: NAMES });
  await R2.put('releases/harbor-lights/cover.png', png(300, 300, (x, y) => [30 + x * 150, 70 + y * 90, 160 + x * 60]), { httpMetadata: { contentType: 'image/png' } });
  for (const [i, n] of NAMES.entries()) await R2.put(`releases/harbor-lights/${n}`, wav(2, 220 + i * 40), { httpMetadata: { contentType: 'audio/wav' } });
  await db.prepare('UPDATE releases SET cover = ? WHERE id = ?').bind('cover.png', 'harbor-lights').run();
  const replace = (name, secs, note, keep) => call(ADMIN, 'POST', '/v1/me/releases/harbor-lights/replace', { name, data: wav(secs, 500).toString('base64'), note, keepOlder: keep });

  const app = await _electron.launch({ executablePath: EXE, args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', D], cwd: D, env: { ...process.env, ...(process.env.COMPASS_CFG ? { XDG_CONFIG_HOME: process.env.COMPASS_CFG } : {}) } });
  const w = await app.firstWindow(), errs = []; w.on('pageerror', e => errs.push(String(e.stack || e.message).slice(0, 300))); const ev = (f, a) => w.evaluate(f, a);
  await w.setViewportSize({ width: 1440, height: 900 }); await sleep(5000);
  await w.exposeFunction('__srv', async (m, p, b) => { const r = await call(ME, m, p, b); return r.s < 300 ? { ok: true, data: r.j } : { ok: false, error: (r.j && r.j.error) || 'HTTP ' + r.s }; });
  await w.exposeFunction('__file', async (rel, name) => { const r = await fetch(base + '/v1/files/' + encodeURIComponent(rel) + '/' + encodeURIComponent(name), { headers: { authorization: 'Bearer dev:' + ME } }); return r.ok ? { ok: true, type: r.headers.get('content-type'), b64: Buffer.from(await r.arrayBuffer()).toString('base64') } : { ok: false, error: 'HTTP ' + r.status }; });
  await ev(base => { try { obClose('skip'); } catch (e) { } UI.acct = { signedIn: true, available: true, uid: 'tm1234567' }; UI.srvBase = base; S.prefs.skin = 'crystal'; S.prefs.reduceMotion = true; S.prefs.island = false; save();
    UI.tokTest = { json: (m, p, b) => window.__srv(m, p, b),
      list: async () => { const r = await window.__srv('GET', '/v1/tokens'); return r.ok ? { ok: true, tokens: r.data.tokens.map(t => ({ ...t, verified: true })) } : r; },
      claim: async id => { const r = await window.__srv('POST', '/v1/claim', { release: id }); return r.ok ? { ok: true, ...r.data, verified: true } : r; },
      open: async tok => { const r = await window.__srv('POST', '/v1/tokens/' + tok + '/redeem', {}); if (!r.ok) throw new Error(r.error); return r.data; },
      file: async (rel, name) => { const r = await window.__file(rel, name); return r.ok ? { ok: true, type: r.type, data: Uint8Array.from(atob(r.b64), c => c.charCodeAt(0)) } : r; } }; }, base);
  const wait = async (f, ms = 20000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await ev(f).catch(() => false)) return Date.now() - t0; await sleep(40); } return -1; };
  const shot = async name => { if (!SHOTS) return; for (const t of ['light', 'dark']) { await ev(t => { S.prefs.theme = t; save(); applyPrefs(); }, t); await sleep(500); await w.screenshot({ timeout: 10000, path: path.join(SHOTS, name + '-' + t + '.png') }).catch(() => console.log('  (screenshot skipped: ' + name + ')')); } };
  const blobSize = id => ev(async id => { const b = await DB.get(id); return b ? b.size : -1; }, id), songId = n => ev(n => { const c = S.cols.find(x => x.srvTok && x.srvTok.rel === 'harbor-lights'); const t = srvTracks(c).find(x => srvName(x, 'harbor-lights') === n); return t ? t.id : null; }, n);
  try {
    console.log('Get the album, open it, let it download');
    await ev(() => act('srv-get', { dataset: { id: 'harbor-lights' } })); ok((await wait(() => !!S.cols.find(x => x.srvTok && x.srvTok.rel === 'harbor-lights') && S.view === 'collection')) >= 0, 'the album arrives');
    const cid = await ev(() => S.cols.find(x => x.srvTok && x.srvTok.rel === 'harbor-lights').id); await ev(id => act('unseal', { dataset: { id } }), cid);
    ok((await wait(() => { const c = S.cols.find(x => x.srvTok && x.srvTok.rel === 'harbor-lights'); return !isSealed(c) && srvTracks(c).length === 3 && srvTracks(c).every(t => !t.pend); }, 60000)) >= 0, 'all three songs are downloaded to this computer');
    await ev(() => { try { awardClose(); } catch (e) { } }); await ev(id => { S.view = 'collection'; S.colId = id; refresh(); }, cid); await sleep(400);
    await ev(() => { window.__T = n => { const c = S.cols.find(x => x.srvTok && x.srvTok.rel === 'harbor-lights'); return srvTracks(c).find(x => srvName(x, 'harbor-lights') === n); }; });
    const s1 = await songId('01 Opening.wav'); ok((await blobSize(s1)) === SZ(2), 'the first song on this computer is the original');
    ok((await ev(() => srvVerNew(trk(S.cols.find(x => x.srvTok).tracks[0])))) === false && (await ev(() => !document.querySelector('.vtag'))), 'no versions yet: no tag, no Change version');

    console.log('The artist replaces a song: next launch');
    const r1 = await replace('01 Opening.wav', 3, 'Louder master', true); ok(r1.s === 200 && r1.j.version.n === 2, 'the artist replaces song 1 (kept as version 2)', r1.j);
    await ev(() => tokSync()); ok((await wait(() => !!document.querySelector('.row .vtag'))) >= 0, 'the song shows "New version available" on the tracklist');
    ok(await ev(() => document.querySelector('.row .vtag').textContent === 'New version available' && document.querySelectorAll('.row .vtag').length === 1), 'only that song has the tag');
    ok((await wait(() => trk(S.cols.find(x => x.srvTok).tracks[0]).srvVid === srvVerItem(trk(S.cols.find(x => x.srvTok).tracks[0])).newest)) >= 0, 'this computer\'s copy follows the newest version by default');
    ok((await blobSize(s1)) === SZ(3), 'the song file on this computer is the new one (3 s)', await blobSize(s1));
    const it = (await call(ME, 'GET', '/v1/me/versions')).j.items[0]; ok(it && !it.notify && it.isNew, 'the notification was delivered once (the server will not send it again); the tag stays until played or switched', it);
    await shot('v1-tag');

    console.log('Change version');
    const menu = await ev(() => { const t = trk(S.cols.find(x => x.srvTok).tracks[0]), m = trackMenuBase(t, true), i = m.find(x => x.label === 'Change version'); return i ? { cur: i.kbd, subs: i.sub.map(x => [x.label, x.kbd, !!x.icon]) } : null; });
    ok(menu && menu.subs.length === 2 && menu.subs[0][0] === 'Original' && menu.subs[1][0] === 'Louder master' && menu.subs[1][2] && /\d{4}/.test(menu.subs[0][1]), 'the song menu has Change version: oldest to newest, with date and note, a check on the one playing', menu);
    ok(menu && !(await ev(() => trackMenuBase(trk(S.cols.find(x => x.srvTok).tracks[0]), true).some(x => x.label === 'Versions'))), 'the plain Versions item is replaced for a Store song');
    await w.locator('.row[data-id="' + s1 + '"]').first().click({ button: 'right' }); await sleep(400);
    ok(await w.getByText('Change version').first().isVisible().catch(() => false), 'right-click shows Change version'); await w.getByText('Change version').first().hover(); await sleep(500); await shot('v2-menu');
    await w.getByText('Original', { exact: true }).last().click(); ok((await wait(() => srvVerItem(trk(S.cols.find(x => x.srvTok).tracks[0])).current !== srvVerItem(trk(S.cols.find(x => x.srvTok).tracks[0])).newest, 15000)) >= 0, 'picking Original in the menu');
    ok((await wait(() => !!trk(S.cols.find(x => x.srvTok).tracks[0]).srvVid && !document.querySelector('.row .vtag'), 15000)) >= 0, 'the tag clears when you switch'); ok((await blobSize(s1)) === SZ(2), 'the file on this computer is now the original (2 s)', await blobSize(s1));
    const it2 = (await call(ME, 'GET', '/v1/me/versions')).j.items[0]; ok(it2.picked && it2.current === it2.versions[0].id && !it2.isNew, 'the server remembers the choice', it2);
    ok((await call(ME, 'POST', '/v1/stream', { release: 'harbor-lights' })).j.versions['01 Opening.wav'] === it2.versions[0].id, 'streams follow the chosen version too');
    await ev(id => openModal('trackmenu', id), s1); await sleep(500); const tm = await ev(() => ({ fold: [...document.querySelectorAll('.tm-fold summary b')].map(e => e.textContent)[0], rows: [...document.querySelectorAll('.tm-fold')[0].querySelectorAll('.tm-i')].map(e => e.querySelector('b').textContent + '|' + e.querySelector('button').textContent), add: !!document.querySelector('.tm-fold [data-act="tm-ver-add"]') }));
    ok(tm.fold === 'Change version' && tm.rows.join(',') === 'Original|In use,Louder master|Use' && !tm.add, 'the Track Menu reuses its Versions list as Change version, Original in use', tm); await shot('v3-track-menu');
    await w.locator('.tm-fold button[data-act="srv-vpick"]:not([disabled])').first().click(); ok((await wait(() => srvVerItem(trk(S.cols.find(x => x.srvTok).tracks[0])).current === srvVerItem(trk(S.cols.find(x => x.srvTok).tracks[0])).newest, 15000)) >= 0 && (await blobSize(s1)) === SZ(3), 'Use in the Track Menu switches back to the newest');
    await ev(() => closeModal());

    console.log('Playing clears the tag');
    const r2 = await replace('02 Tides.wav', 3, 'Fixed a click', true); ok(r2.s === 200, 'a second song is replaced'); await ev(() => tokSync()); ok((await wait(() => document.querySelectorAll('.row .vtag').length === 1)) >= 0, 'its row gets the tag');
    const s2 = await songId('02 Tides.wav'); await w.locator('.row[data-id="' + s2 + '"] .rowplay').first().click(); ok((await wait(() => !document.querySelector('.row .vtag'))) >= 0, 'playing the song clears the tag');
    await sleep(800); ok(!(await call(ME, 'GET', '/v1/me/versions')).j.items.find(i => i.song === '02 Tides.wav').isNew, 'the server knows it was seen'); await ev(() => { audio.pause(); });

    console.log('A free release whose author did not keep older versions');
    const r3 = await replace('03 Lanterns.wav', 4, 'New take', false); ok(r3.s === 200 && r3.j.version.keepOlder === false, 'the third song is replaced without keeping older versions'); await ev(() => tokSync());
    const s3 = await songId('03 Lanterns.wav'); ok((await wait(() => { const t = __T('03 Lanterns.wav'), i = srvVerItem(t); return i && i.versions.length === 1 && t.srvVid === i.newest; }, 20000)) >= 0 && (await blobSize(s3)) === SZ(4), 'the listener gets the new version and only that one is left', await blobSize(s3));
    ok(await ev(id => srvVerMenu(trk(id)).some(x => x.disabled), s3), 'its menu says only one version is available'); await shot('v4-album');
    ok(errs.length === 0, 'no page errors', errs);
  } catch (e) { ok(false, 'crashed: ' + e.message); }
  console.log(fails ? `${passes} passed, ${fails} failed` : `${passes} passed, 0 failed`);
  await app.close().catch(() => { }); await mf.dispose().catch(() => { }); process.exit(fails ? 1 : 0);
})();
