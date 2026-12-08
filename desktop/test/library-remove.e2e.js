// Hide and remove digital albums (042), in the real Electron app against the real worker (Miniflare): Hide / Unhide (Hidden section in Library › Albums, gone from the sidebar),
// Remove from library with the optional reason sheet (and Skip), the songs leave this computer (but never a song another project uses), the album stays owned on the server,
// Settings › Removed albums with Restore, the CD design comes back, every event reaches the server with the engagement, and a change made on another device is applied here. Light and dark screenshots.
// Run (Linux): export COMPASS_CFG=$(cd desktop && node -e "require('./test/make-fixture').fresh().then(p=>console.log(p))"); xvfb-run -a node desktop/test/library-remove.e2e.js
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
const NAMES = ['01 Opening.wav', '02 Tides.wav', '03 Lanterns.wav'], NAMES2 = ['01 Dawn.wav', '02 Chorus.wav'], SZ = s => 44 + Math.round(s * 44100) * 2;
(async () => {
  const { Miniflare } = require(path.join(B, 'node_modules/miniflare'));
  const { privateKey } = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
  const mf = new Miniflare({ modules: true, modulesRoot: path.join(B, '../..'), modulesRules: [{ type: 'ESModule', include: ['**/*.js'] }], scriptPath: path.join(B, 'src/index.js'), compatibilityDate: '2024-11-01', host: '127.0.0.1', port: 0, d1Databases: ['DB'], r2Buckets: ['FILES'],
    bindings: { TOKEN_KEY: JSON.stringify(await crypto.subtle.exportKey('jwk', privateKey)), DEV_AUTH: '1', FIREBASE_PROJECT: 'compass-b7b11', ADMIN_EMAILS: 'admin@example.com' } });
  const base = String(await mf.ready).replace(/\/$/, ''), db = await mf.getD1Database('DB'), R2x = await mf.getR2Bucket('FILES'), R2 = { put: (k, b, o) => R2x.put(k, Uint8Array.from(b).buffer, o) };
  for (const st of fs.readFileSync(path.join(B, 'schema.sql'), 'utf8').replace(/--.*$/gm, '').split(';').map(s => s.trim()).filter(Boolean)) await db.prepare(st).run();
  const call = async (as, m, p, b) => { const r = await fetch(base + p, { method: m, headers: { ...(as ? { authorization: 'Bearer dev:' + as } : {}), 'content-type': 'application/json' }, body: b == null ? undefined : JSON.stringify(b) }); return { s: r.status, j: await r.json().catch(() => ({})) }; };
  const ME = 'tm1234567:fan@example.com', ADMIN = 'a1:admin@example.com';
  const mk = async (id, title, names, hz) => { await call(ADMIN, 'POST', '/v1/admin/release', { id, title, artist: 'The Tidewater', free: true, listed: true, files: names });
    await R2.put(`releases/${id}/cover.png`, png(300, 300, (x, y) => [30 + x * 150, 70 + y * 90, 160 + x * 60]), { httpMetadata: { contentType: 'image/png' } });
    for (const [i, n] of names.entries()) await R2.put(`releases/${id}/${n}`, wav(2, hz + i * 40), { httpMetadata: { contentType: 'audio/wav' } });
    await db.prepare('UPDATE releases SET cover = ? WHERE id = ?').bind('cover.png', id).run(); };
  await mk('harbor-lights', 'Harbor Lights', NAMES, 220); await mk('dawn-chorus', 'Dawn Chorus', NAMES2, 330);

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
  const blob = id => ev(async id => { const b = await DB.get(id); return b ? b.size : -1; }, id);
  const colOf = rel => ev(rel => { const c = S.cols.find(x => x.srvTok && x.srvTok.rel === rel); return c ? { id: c.id, hidden: !!c.hidden, tracks: c.tracks.slice(), songs: srvTracks(c).length, pend: srvPending(c).length, sealed: isSealed(c) } : null; }, rel);
  const events = async () => (await db.prepare('SELECT * FROM lib_events ORDER BY id').all()).results, hold = async rel => (await call(ME, 'GET', '/v1/tokens')).j.tokens.find(t => t.release === rel).hold;
  const allDown = rel => ev(rel => { const c = S.cols.find(x => x.srvTok && x.srvTok.rel === rel); return !!c && !isSealed(c) && srvTracks(c).length > 0 && srvTracks(c).every(t => !t.pend); }, rel);
  const toLib = () => ev(() => { S.view = 'library'; S.libTab = 'mine'; S.libQ = ''; refresh(); });
  try {
    console.log('Get both albums');
    for (const [rel, n] of [['harbor-lights', 3], ['dawn-chorus', 2]]) {
      await ev(id => act('srv-get', { dataset: { id } }), rel); ok((await wait(`!!S.cols.find(x => x.srvTok && x.srvTok.rel === '${rel}')`)) >= 0, rel + ' arrives');
      await ev(async rel => { try { awardClose(); } catch (e) { } const c = S.cols.find(x => x.srvTok && x.srvTok.rel === rel); if (isSealed(c)) await unsealCol(c); }, rel);
      ok((await wait(`(() => { const c = S.cols.find(x => x.srvTok && x.srvTok.rel === '${rel}'); return !!c && !isSealed(c) && srvTracks(c).length === ${n} && srvTracks(c).every(t => !t.pend); })()`, 60000)) >= 0, rel + ' is open and downloaded'); }
    await ev(() => { try { awardClose(); } catch (e) { } });
    const H = await colOf('harbor-lights'), Dn = await colOf('dawn-chorus');
    // what the app knows of the listening
    const t0 = Date.now() - 4 * 864e5;
    await ev(([ids, t0]) => { ids.forEach((id, i) => { const t = trk(id); t.plays = i === 2 ? 0 : 3 + i; t.listened = i === 2 ? 0 : 400 + i * 100; t.firstPlayed = t0 + i * 1000; t.lastPlayed = t0 + 86400000 + i; }); save(); }, [H.tracks, t0]);
    // a song another project uses must stay
    const keep = H.tracks[0], P = await ev(id => { const p = newProject('Other project'); p.tracks = [id]; S.cols.push(p); save(); return p.id; }, keep);
    await ev(() => { S.cd.designs = S.cd.designs || {}; });
    await ev(id => { S.cd.designs[id] = { marker: 'my-cd-design' }; save(); }, H.id);

    console.log('Menu');
    const menu = await ev(id => projectMenu(col(id)).map(x => x.label || (x.sub ? x.label : '')).filter(Boolean), H.id);
    ok(menu.includes('Hide') && menu.includes('Remove from library…') && !menu.includes('Delete'), 'the digital album menu has Hide and Remove from library, no Delete', menu);
    await toLib(); await sleep(500); await shot('r1-albums');

    console.log('Hide');
    await ev(id => act('rm-hide', { dataset: { id } }), H.id); await sleep(500);
    ok((await colOf('harbor-lights')).hidden && (await colOf('harbor-lights')).songs === 3, 'hidden: still on this computer, with its songs');
    ok(await ev(() => !document.querySelector('.alb-sec[data-alb="digital"] .pcard[data-id], .alb-sec[data-alb="digital"] [data-id]') || ![...document.querySelectorAll('.alb-sec[data-alb="digital"] [data-id]')].some(e => e.dataset.id === S.cols.find(x => x.srvTok && x.srvTok.rel === 'harbor-lights').id)), 'gone from the Digital albums section');
    ok(await ev(() => !![...document.querySelectorAll('#alb-hidden [data-id]')].length && !!document.querySelector('#alb-hidden [data-act="rm-unhide"]')), 'the Hidden section shows it with Unhide');
    ok(await ev(() => ![...document.querySelectorAll('.side [data-id]')].some(e => e.dataset.id === S.cols.find(x => x.srvTok && x.srvTok.rel === 'harbor-lights').id)), 'gone from the sidebar');
    ok((await wait(async () => true)) >= 0 && (await hold('harbor-lights')) === 'hidden', 'the server knows: hold hidden'); await ev(() => { const h = document.querySelector('#alb-hidden'); if (h) h.scrollIntoView({ block: 'end' }); }); await sleep(300); await shot('r2-hidden');
    await ev(() => act('rm-unhide', { dataset: { id: S.cols.find(x => x.srvTok && x.srvTok.rel === 'harbor-lights').id } })); await sleep(500);
    ok(!(await colOf('harbor-lights')).hidden && (await hold('harbor-lights')) === null && !(await ev(() => !!document.querySelector('#alb-hidden'))), 'Unhide: back in Albums, the Hidden section is gone, the server agrees');

    console.log('Remove with a reason');
    await ev(() => { try { tokSync.won = []; awardClose(); } catch (e) { } }); await sleep(400); /* a late "Verified album added" card from the background sync is not part of this check */
    await ev(id => act('rm-remove', { dataset: { id } }), H.id); await sleep(500);
    ok(await w.locator('#modal').getByText('Why are you removing it?').isVisible().catch(() => false), 'the reason sheet opens');
    ok(await w.locator('#modal [data-act="rm-skip"]').isVisible() && (await w.locator('#modal [data-act="rm-why"]').count()) === 5, 'five reasons and a Skip');
    await w.locator('#modal [data-act="rm-why"][data-k="too_many"]').click(); await w.locator('#rm-note').fill('Too many in my library, honestly'); await shot('r3-sheet');
    await w.locator('#modal [data-act="rm-go"]').click(); await sleep(800);
    ok(!(await colOf('harbor-lights')), 'the album is gone from the library');
    ok((await db.prepare("SELECT COUNT(*) c FROM tokens WHERE release='harbor-lights' AND owner='tm1234567'").first()).c === 1 && (await hold('harbor-lights')) === 'removed', 'still owned on the server (the same copy, not destroyed), hold removed');
    let ev1 = (await events()).filter(e => e.action === 'remove')[0];
    ok(ev1 && ev1.reason === 'too_many' && ev1.note === 'Too many in my library, honestly' && ev1.release === 'harbor-lights' && ev1.email === 'fan@example.com', 'the event has account, release, reason and note', ev1);
    ok(ev1 && ev1.plays === 3 + 4 && ev1.listen_secs === 400 + 500 && ev1.songs_played === 2 && ev1.songs === 3 && ev1.first_play === t0 && ev1.last_play === t0 + 86400000 + 2 && ev1.days_owned === 0 && ev1.device === 'desktop', 'and the engagement at that moment', ev1);
    ok((await blob(H.tracks[1])) === -1 && (await blob(H.tracks[2])) === -1, 'the album\'s own songs are deleted from this computer');
    ok((await blob(keep)) === SZ(2) && await ev(id => !!trk(id), keep), 'a song another project uses is kept');
    await ev(() => tokSync()); await sleep(1500); ok(!(await colOf('harbor-lights')), 'a sync does not bring it back');
    await ev(() => { S.view = 'settings'; refresh(); }); await sleep(600);
    ok(await w.locator('#set-removed').getByText('Harbor Lights').isVisible().catch(() => false), 'Settings › Removed albums lists it'); await w.locator('#set-removed').scrollIntoViewIfNeeded(); await shot('r4-settings');

    console.log('Restore');
    await w.locator('#set-removed [data-act="rm-restore"]').click();
    ok((await wait(() => { const c = S.cols.find(x => x.srvTok && x.srvTok.rel === 'harbor-lights'); return !!c && srvTracks(c).length === 3; }, 40000)) >= 0, 'restore: the album is back in the library');
    ok((await wait(() => { const c = S.cols.find(x => x.srvTok && x.srvTok.rel === 'harbor-lights'); return srvTracks(c).every(t => !t.pend); }, 60000)) >= 0, 'its songs download again');
    const H2 = await colOf('harbor-lights'); ok((await hold('harbor-lights')) === null && (await events()).some(e => e.action === 'restore' && e.release === 'harbor-lights'), 'the server knows: restored');
    ok(await ev(id => !!(S.cd.designs[id] && S.cd.designs[id].marker === 'my-cd-design'), H2.id) && !(await ev(() => (S.libRemoved || []).length)), 'the CD design came back with it, and Removed albums is empty');
    ok(!!(await ev(id => !!trk(id), keep)) && (await ev(() => S.tracks.filter(t => t.srcFile && t.srcFile.startsWith('harbor-lights/') && t.id === S.cols.find(c => c.name === 'Other project').tracks[0]).length)) <= 1, 'no duplicate of the shared song');

    console.log('Remove and Skip');
    await ev(id => act('rm-remove', { dataset: { id } }), Dn.id); await sleep(400); await w.locator('#modal [data-act="rm-skip"]').click(); await sleep(800);
    ev1 = (await events()).filter(e => e.action === 'remove' && e.release === 'dawn-chorus')[0];
    ok(!(await colOf('dawn-chorus')) && ev1 && ev1.reason === null && ev1.note === null && ev1.plays === 0, 'Skip removes it without a reason', ev1);
    await ev(() => rmRestore('dawn-chorus')); ok((await wait(() => { const c = S.cols.find(x => x.srvTok && x.srvTok.rel === 'dawn-chorus'); return !!c && srvTracks(c).length === 2; }, 40000)) >= 0, 'restored again');

    console.log('Another device');
    ok((await call(ME, 'POST', '/v1/me/library-state', { release: 'dawn-chorus', action: 'hide', device: 'web' })).j.state === 'hidden', 'the phone hides Dawn Chorus');
    await ev(() => tokSync()); ok((await wait(() => (S.cols.find(x => x.srvTok && x.srvTok.rel === 'dawn-chorus') || {}).hidden === true, 15000)) >= 0, 'this computer hides it too');
    await call(ME, 'POST', '/v1/me/library-state', { release: 'dawn-chorus', action: 'unhide', device: 'web' }); await ev(() => tokSync()); ok((await wait(() => !(S.cols.find(x => x.srvTok && x.srvTok.rel === 'dawn-chorus') || {}).hidden, 15000)) >= 0, 'and shows it again');
    await call(ME, 'POST', '/v1/me/library-state', { release: 'dawn-chorus', action: 'remove', reason: 'mistake', device: 'web' }); await ev(() => tokSync());
    ok((await wait(() => !S.cols.find(x => x.srvTok && x.srvTok.rel === 'dawn-chorus') && (S.libRemoved || []).some(x => x.rel === 'dawn-chorus'), 15000)) >= 0, 'a remove on the phone takes it off this computer and lists it in Removed albums');
    await call(ME, 'POST', '/v1/me/library-state', { release: 'dawn-chorus', action: 'restore', device: 'web' }); await ev(() => tokSync());
    ok((await wait(() => { const c = S.cols.find(x => x.srvTok && x.srvTok.rel === 'dawn-chorus'); return !!c && srvTracks(c).length === 2; }, 40000)) >= 0 && !(await ev(() => (S.libRemoved || []).length)), 'a restore on the phone brings it back here');

    console.log('Offline: events wait');
    await ev(() => { window.__off = true; const j = UI.tokTest.json; UI.tokTest.json = (m, p, b) => window.__off ? Promise.resolve({ ok: false, error: "Couldn't reach Compass" }) : j(m, p, b); });
    const n0 = (await events()).length; await ev(() => rmHide(S.cols.find(x => x.srvTok && x.srvTok.rel === 'dawn-chorus'), true)); await sleep(500);
    ok((await events()).length === n0 && (await ev(() => S.rmQ.length)) === 1 && (await ev(() => S.cols.find(x => x.srvTok && x.srvTok.rel === 'dawn-chorus').hidden)), 'offline: hidden here, the event waits');
    await ev(() => { window.__off = false; }); await ev(() => tokSync()); ok((await wait(() => !S.rmQ.length, 15000)) >= 0 && (await hold('dawn-chorus')) === 'hidden', 'back online: the event is sent and the server agrees');
    const errsNow = errs.filter(e => !/ResizeObserver/.test(e)); ok(!errsNow.length, 'no page errors', errsNow);
  } catch (e) { fails++; console.log('  FAIL ' + (e.stack || e)); }
  await app.close(); await mf.dispose(); console.log(`${passes} passed, ${fails} failed`); process.exit(fails ? 1 : 0);
})();
