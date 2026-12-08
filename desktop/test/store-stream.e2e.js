// Free Store albums arrive at once and stream while they download, in the real Electron app against the real worker (Miniflare, D1 and R2 in memory,
// reached through a small proxy that slows song files down like a home connection).
// Checks: the claim lands on a sealed album with its cover, seal and tracklist; Open album lists every song at once (no wait for the copies);
// the first song plays from the server within a second or two (stream link, HTTP Range, seeking); songs download in the background, first song first,
// at most 3 at a time, with a progress strip on the album page, a bar on the card and a tag per song; queue, next, previous, the island, the CD
// visualizer and the player bar work on a streamed song; a finished copy is used for later plays; stream only (per album and as the Settings default)
// downloads nothing until asked; offline, songs that are not here yet say "Not available yet" and are skipped, and ones that are here play; only the
// copy's owner gets stream links. Timings (claim to album visible, Open to tracklist, Open to first sound) are printed as RESULT {...} and asserted.
// MEASURE_ONLY=1 only measures (used to time the old behavior: the checks for the new behavior are skipped).
// Run (Linux): xvfb-run -a node desktop/test/store-stream.e2e.js   Env: COMPASS_CFG (app data), SHOTS (light and dark screenshots), ELECTRON, PLAYWRIGHT, SLOW (bytes/s per song download, default 600000).
// Needs backend/token-server/node_modules (miniflare).
const path = require('path'), fs = require('fs'), zlib = require('zlib'), http = require('http');
const { _electron } = require(process.env.PLAYWRIGHT || 'playwright');
const D = path.join(__dirname, '..'), B = path.join(D, '../backend/token-server'), sleep = ms => new Promise(r => setTimeout(r, ms));
const EXE = process.env.ELECTRON || path.join(D, 'node_modules/electron/dist/electron'), MEASURE = !!process.env.MEASURE_ONLY, SHOTS = process.env.SHOTS || '';
let fails = 0, passes = 0; const ok = (c, what, info) => { if (c) { passes++; console.log('  ok  ' + what); } else { fails++; console.log('  FAIL ' + what + (info !== undefined ? '  ' + JSON.stringify(info).slice(0, 400) : '')); } };
const crc = (() => { const t = []; for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return b => { let c = 0xffffffff; for (const x of b) c = t[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }; })();
const png = (w, h, f) => { const raw = Buffer.alloc((w * 3 + 1) * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const [r, g, b] = f(x / w, y / h), o = y * (w * 3 + 1) + 1 + x * 3; raw[o] = r; raw[o + 1] = g; raw[o + 2] = b; }
  const ch = (t, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]), c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); }, ih = Buffer.alloc(13); ih.writeUInt32BE(w, 0); ih.writeUInt32BE(h, 4); ih[8] = 8; ih[9] = 2;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), ch('IHDR', ih), ch('IDAT', zlib.deflateSync(raw)), ch('IEND', Buffer.alloc(0))]); };
const wav = (secs, hz) => { const n = Math.round(secs * 44100), d = Buffer.alloc(n * 2), h = Buffer.alloc(44); for (let i = 0; i < n; i++) d.writeInt16LE(Math.round(Math.sin(2 * Math.PI * hz * i / 44100) * 6000), i * 2);
  h.write('RIFF', 0); h.writeUInt32LE(36 + d.length, 4); h.write('WAVEfmt ', 8); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22); h.writeUInt32LE(44100, 24); h.writeUInt32LE(88200, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(d.length, 40); return Buffer.concat([h, d]); };
const NAMES = ['01 Opening', '02 Tides', '03 Lanterns', '04 Static', '05 Harbor', '06 Paper Moon', '07 Low Light', '08 Closing'].map(n => n + '.wav'), SECS = 22;
(async () => {
  const { Miniflare } = require(path.join(B, 'node_modules/miniflare'));
  const { privateKey } = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
  const mf = new Miniflare({ modules: true, modulesRoot: path.join(B, '../..'), modulesRules: [{ type: 'ESModule', include: ['**/*.js'] }], scriptPath: path.join(B, 'src/index.js'), compatibilityDate: '2024-11-01', host: '127.0.0.1', port: 0, d1Databases: ['DB'], r2Buckets: ['FILES'],
    bindings: { TOKEN_KEY: JSON.stringify(await crypto.subtle.exportKey('jwk', privateKey)), DEV_AUTH: '1', FIREBASE_PROJECT: 'compass-b7b11', ADMIN_EMAILS: 'admin@example.com' } });
  const inner = String(await mf.ready).replace(/\/$/, ''), db = await mf.getD1Database('DB'), R2x = await mf.getR2Bucket('FILES'), R2 = { put: (k, b, o) => R2x.put(k, Uint8Array.from(b).buffer, o) };
  for (const st of fs.readFileSync(path.join(B, 'schema.sql'), 'utf8').replace(/--.*$/gm, '').split(';').map(s => s.trim()).filter(Boolean)) await db.prepare(st).run();
  /* a connection like a home line: song files wait 120 ms and come at SLOW bytes per second each; "pause" stops them mid-way (for screenshots) */
  const net = { bw: +process.env.SLOW || 600000, lat: 120, pause: false, full: 0, maxFull: 0, log: [] };
  const proxy = http.createServer(async (req, res) => {
    const hd = { ...req.headers }; delete hd.host; delete hd.connection; const chunks = []; for await (const c of req) chunks.push(c); const body = Buffer.concat(chunks), heavy = /^\/v1\/(s|files)\//.test(req.url), full = heavy && !req.headers.range;
    try { if (heavy) await sleep(net.lat); const up = await fetch(inner + req.url, { method: req.method, headers: hd, body: body.length ? body : undefined }), h = {}; up.headers.forEach((v, k) => { if (!/^(content-encoding|transfer-encoding|connection)$/.test(k)) h[k] = v; });
      res.writeHead(up.status, h); const buf = Buffer.from(await up.arrayBuffer()); if (!heavy || req.method === 'HEAD') return res.end(buf);
      net.log.push({ url: req.url.slice(0, 40), range: req.headers.range || '', at: Date.now() }); if (full) { net.full++; net.maxFull = Math.max(net.maxFull, net.full); }
      try { for (let i = 0; i < buf.length && !res.destroyed; i += 32768) { while (net.pause) await sleep(40); res.write(buf.subarray(i, i + 32768)); await sleep(32768 / net.bw * 1000); } res.end(); } finally { if (full) net.full--; }
    } catch (e) { try { res.end(); } catch (x) { } } });
  await new Promise(r => proxy.listen(0, '127.0.0.1', r)); const base = 'http://127.0.0.1:' + proxy.address().port;
  const call = async (as, m, p, b) => { const r = await fetch(base + p, { method: m, headers: { ...(as ? { authorization: 'Bearer dev:' + as } : {}), 'content-type': 'application/json' }, body: b == null ? undefined : JSON.stringify(b) }); return { s: r.status, j: await r.json().catch(() => null) }; };
  const ME = 'tm1234567:fan@example.com', OTHER = 'ot1234567:other@example.com', ADMIN = 'a1:admin@example.com'; let AS = ME;
  const release = async (id, title, names, secs) => { await call(ADMIN, 'POST', '/v1/admin/release', { id, title, artist: 'The Tidewater', free: true, listed: true, files: names });
    await R2.put(`releases/${id}/cover.png`, png(300, 300, (x, y) => [30 + x * 150, 70 + y * 90, 160 + x * 60]), { httpMetadata: { contentType: 'image/png' } }); for (const [i, n] of names.entries()) await R2.put(`releases/${id}/${n}`, wav(secs, 220 + i * 40), { httpMetadata: { contentType: 'audio/wav' } });
    await db.prepare('UPDATE releases SET cover = ? WHERE id = ?').bind('cover.png', id).run(); };
  await release('harbor-lights', 'Harbor Lights', NAMES, SECS); await release('quiet-water', 'Quiet Water', NAMES.slice(0, 3), 12); await release('slow-tide', 'Slow Tide', NAMES.slice(0, 2), 10);
  const BYTES = wav(SECS, 220).length;

  const app = await _electron.launch({ executablePath: EXE, args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', D], cwd: D, env: { ...process.env, ...(process.env.COMPASS_CFG ? { XDG_CONFIG_HOME: process.env.COMPASS_CFG } : {}) } });
  const w = await app.firstWindow(), errs = []; w.on('pageerror', e => errs.push(String(e.stack || e.message).slice(0, 300))); const ev = (f, a) => w.evaluate(f, a);
  await w.setViewportSize({ width: 1440, height: 900 }); await sleep(5000);
  await w.exposeFunction('__srv', async (m, p, b) => { const r = await call(AS, m, p, b); return r.s < 300 ? { ok: true, data: r.j } : { ok: false, error: (r.j && r.j.error) || 'HTTP ' + r.s }; });
  await w.exposeFunction('__file', async (rel, name) => { const r = await fetch(base + '/v1/files/' + encodeURIComponent(rel) + '/' + encodeURIComponent(name), { headers: { authorization: 'Bearer dev:' + AS } }); return r.ok ? { ok: true, type: r.headers.get('content-type') || '', b64: Buffer.from(await r.arrayBuffer()).toString('base64') } : { ok: false, error: 'HTTP ' + r.status }; });
  await ev(base => { try { obClose('skip'); } catch (e) { } UI.acct = { signedIn: true, available: true, uid: 'tm1234567' }; UI.srvBase = base; S.prefs.skin = 'crystal'; S.prefs.reduceMotion = true; S.prefs.island = false; save();
    window.__until = async (f, ms = 20000) => { const t0 = performance.now(); while (performance.now() - t0 < ms) { if (f()) return Math.round(performance.now() - t0); await new Promise(r => setTimeout(r, 15)); } return -1; };
    UI.tokTest = { json: (m, p, b) => window.__srv(m, p, b), // the same calls the app's shell makes, to the real worker
      list: async () => { const r = await window.__srv('GET', '/v1/tokens'); return r.ok ? { ok: true, tokens: r.data.tokens.map(t => ({ ...t, verified: true })) } : r; },
      claim: async id => { const r = await window.__srv('POST', '/v1/claim', { release: id }); return r.ok ? { ok: true, ...r.data, verified: true } : r; },
      open: async tok => { const r = await window.__srv('POST', '/v1/tokens/' + tok + '/redeem', {}); if (!r.ok) throw new Error(r.error); return r.data; },
      file: async (rel, name) => { const r = await window.__file(rel, name); return r.ok ? { ok: true, type: r.type, data: Uint8Array.from(atob(r.b64), c => c.charCodeAt(0)) } : r; } }; }, base);
  const wait = async (f, ms = 20000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await ev(f).catch(() => false)) return Date.now() - t0; await sleep(40); } return -1; };
  const shot = async name => { if (!SHOTS) return; for (const t of ['light', 'dark']) { await ev(t => { S.prefs.theme = t; save(); applyPrefs(); }, t); await sleep(500); await w.screenshot({ timeout: 10000, path: path.join(SHOTS, name + '-' + t + '.png') }).catch(() => console.log('  (screenshot skipped: ' + name + ')')); } };
  const R = {}; let cidA;
  try {
    console.log('Claim: the album is there at once');
    let t0 = Date.now(); await ev(() => act('srv-get', { dataset: { id: 'harbor-lights' } })); R.claimToVisible = await wait(() => { const c = S.cols.find(x => x.srvTok && x.srvTok.rel === 'harbor-lights'); return !!(c && S.view === 'collection' && S.colId === c.id && document.querySelector('.sealpg')); }) ; R.claimToVisible = R.claimToVisible < 0 ? -1 : Date.now() - t0;
    cidA = await ev(() => S.cols.find(x => x.srvTok && x.srvTok.rel === 'harbor-lights').id);
    const sealed = await ev(() => { const c = col(S.colId); return { title: document.querySelector('.sealpg h1').textContent, sealed: isSealed(c), verified: isVerified(c), songs: document.querySelectorAll('.sealist li').length, note: document.querySelector('.sealpg').textContent }; });
    ok(R.claimToVisible >= 0, 'after Get it free the album page is up (sealed) in ' + R.claimToVisible + ' ms');
    if (!MEASURE) { ok(sealed.sealed && sealed.verified && sealed.title === 'Harbor Lights', 'it is the sealed, verified copy', sealed); ok(sealed.songs === 8, 'its tracklist (8 songs) is already listed', sealed.songs);
      ok(/Digital albums download to this computer\. While they download, songs stream\./.test(sealed.note), 'the page says digital albums download and stream meanwhile'); ok(/Stream only/.test(sealed.note), 'it offers Stream only (don\'t download)'); await shot('01-sealed'); }
    await ev(() => { S.view = 'library'; S.libTab = 'mine'; refresh(); }); await sleep(500); const card = await ev(id => { const e = document.querySelector('.acard[data-id="' + id + '"]'); return e ? { cover: !!e.querySelector('.sealart'), seal: !!e.querySelector('.sealbtn'), text: e.textContent } : null; }, cidA);
    ok(card && /8 songs/.test(card.text), 'the Library card shows the album with its song count at once', card); if (!MEASURE) ok(card && card.cover && card.seal, 'the card has the cover and the verified seal', card);

    console.log('Open album: tracklist and first sound');
    await ev(id => { S.view = 'collection'; S.colId = id; refresh(); }, cidA); await sleep(300);
    t0 = Date.now(); await ev(id => { window.__t = performance.now(); window.__done = []; window.__maxAct = 0; setInterval(() => { if (typeof DLQ !== 'undefined') window.__maxAct = Math.max(window.__maxAct, DLQ.act.size); const c = col(id); if (c) (c.tracks || []).forEach(x => { const t = trk(x); if (t && t.srcFile && !t.pend && !window.__done.includes(t.srcFile)) window.__done.push(t.srcFile); }); }, 30); act('unseal', { dataset: { id } }); }, cidA);
    R.openToList = await wait(() => document.querySelectorAll('#main .row').length === 8, 120000); R.openToList = R.openToList < 0 ? -1 : Date.now() - t0;
    ok(R.openToList >= 0, 'after Open album the 8 songs are listed in ' + R.openToList + ' ms');
    if (!MEASURE) { const v = await ev(() => { const c = S.cols.find(x => x.srvTok && x.srvTok.rel === 'harbor-lights'); return { opened: !isSealed(c), strip: !!document.querySelector('.dlstrip'), stripText: (document.querySelector('.dlstrip') || {}).textContent || '', tags: document.querySelectorAll('#main .row .dltag').length, titles: [...document.querySelectorAll('#main .row .meta b')].map(e => e.textContent), cover: c.covers.length, pend: c.tracks.filter(x => trk(x).pend).length }; });
      ok(v.opened && v.strip && /Downloading/.test(v.stripText) && /songs stream/.test(v.stripText), 'the album page shows the download strip with the note', v.stripText); ok(v.tags >= 6 && v.pend >= 6, 'songs not on this computer yet carry a tag', v); ok(v.titles[0] === 'Opening' && v.titles[7] === 'Closing', 'titles come from the file names, in order', v.titles);
      ok((await wait(() => col(S.colId).covers.length === 1, 8000)) >= 0, 'the cover arrives (it is small, so first)'); }
    await ev(() => { try { awardClose(); } catch (e) { } }); await sleep(500); t0 = Date.now(); await w.locator('#main .row .rowplay').first().click(); R.openToSound = await wait(() => audio.currentTime > 0.15 && !audio.paused, 120000); R.openToSound = R.openToSound < 0 ? -1 : R.openToList + (Date.now() - t0);
    ok(R.openToSound >= 0, 'the first song plays; Open to first sound ' + R.openToSound + ' ms');
    if (!MEASURE) {
      const pl = await ev(() => { const t = trk(S.cur); return { src: audio.src.slice(0, 7), pend: !!t.pend, title: t.title, dur: t.dur }; });
      ok(pl.src === 'http://' && pl.pend, 'it is playing from the server while its copy downloads', pl); ok(Math.abs(pl.dur - SECS) < 0.5, 'its length is known before the copy arrives (' + pl.dur.toFixed(1) + ' s)');
      ok(net.log.some(l => /^bytes=\d+-/.test(l.range)), 'the stream asks the server for ranges');
      await ev(() => { audio.currentTime = 12; }); ok((await wait(() => !audio.seeking && audio.currentTime > 11.9 && audio.currentTime < 14 && !audio.paused, 8000)) >= 0, 'seeking to 0:12 in the streamed song works'); ok(net.log.some(l => { const m = /^bytes=(\d+)-/.exec(l.range); return m && +m[1] > 100000; }), 'a seek fetches the middle of the file (HTTP Range)', net.log.slice(-4));
      const bar = await ev(() => ({ t: (document.querySelector('#bar') || {}).textContent || '' })); ok(/Opening/.test(bar.t) && /0:2[0-3]|0:22|0:21/.test(bar.t), 'the player bar shows the title and its length', bar.t.slice(0, 120));
      await ev(() => { S.prefs.island = true; save(); dwSync(); }); await sleep(600); const isl = await ev(() => { const e = document.querySelector('#dwisl'); return { vis: !!e && e.offsetWidth > 0, t: e ? e.textContent : '' }; }); ok(isl.vis && /Opening/.test(isl.t), 'the island shows the streamed song', isl);
      await ev(() => step(1)); ok((await wait(() => trk(S.cur).title === 'Tides' && audio.currentTime > 0.1 && !audio.paused, 15000)) >= 0, 'next plays the second song (streamed)'); ok(await ev(() => audio.src.startsWith('http') || audio.src.startsWith('blob')), 'it has a source');
      await ev(() => step(-1)); ok((await wait(() => trk(S.cur).title === 'Opening' && !audio.paused, 15000)) >= 0, 'previous goes back to the first song');
      await shot('02-downloading'); await ev(() => { S.view = 'library'; refresh(); }); await sleep(500); const bar2 = await ev(id => { const e = document.querySelector('.acard[data-id="' + id + '"] .dlcard'); return e ? e.firstElementChild.style.width : null; }, cidA); ok(bar2 !== null, 'the Library card shows a progress bar while it downloads', bar2); await shot('03-card-downloading');
      await ev(id => { S.view = 'collection'; S.colId = id; refresh(); }, cidA); await sleep(300);
      console.log('Stalled mid-way (for the screenshot), then finish'); net.pause = true; await sleep(1500); const mid = await ev(() => { const c = S.cols.find(x => x.srvTok && x.srvTok.rel === 'harbor-lights'); return { done: c.tracks.filter(x => !trk(x).pend).length, strip: (document.querySelector('.dlstrip .dl-t') || {}).textContent }; }); ok(mid.done >= 1 && mid.done < 8, 'part of the album is on this computer, the rest still streams', mid); await shot('04-album-mid'); net.pause = false;
      ok((await wait(() => S.cols.find(x => x.srvTok && x.srvTok.rel === 'harbor-lights').tracks.every(x => !trk(x).pend), 120000)) >= 0, 'every song ends up on this computer');
      const order = await ev(() => window.__done); ok([...order.slice(0, 3)].sort().join() === NAMES.slice(0, 3).map(n => 'harbor-lights/' + n).join(), 'the first three songs are the first to arrive (they start in order)', order); ok((await ev(() => window.__maxAct)) === 3, 'copies download 3 at a time, no more (saw ' + await ev(() => window.__maxAct) + ')');
      const fin = await ev(async (bytes) => { const c = S.cols.find(x => x.srvTok && x.srvTok.rel === 'harbor-lights'), t = trk(c.tracks[2]), b = await DB.get(t.id); return { blob: !!b && b.size === bytes, src: srcs[t.id].slice(0, 5), file: t.file, pend: !!t.pend, strip: !!document.querySelector('.dlstrip'), tags: document.querySelectorAll('#main .row .dltag').length, dur: t.dur }; }, BYTES);
      ok(fin.blob && fin.src === 'blob:' && fin.file && !fin.pend, 'a finished song is a real copy on this computer', fin); ok(!fin.strip && fin.tags === 0, 'the strip and the tags are gone when it is all here', fin);
      await ev(() => { playTrack(S.cur === trk(col(S.colId).tracks[2]).id ? col(S.colId).tracks[3] : col(S.colId).tracks[2], col(S.colId).tracks); }); await sleep(600); ok(await ev(() => audio.src.startsWith('blob:')), 'later plays use the copy on this computer');
      await ev(() => { const c = col(S.colId); act('cd-vis', { dataset: { id: c.id } }); }); await sleep(1200); ok(await ev(() => !audio.paused || S.playing), 'the CD visualizer plays the album'); await ev(() => { try { closeViewer(); } catch (e) { } });
    }

    if (!MEASURE) {
      console.log('Stream only: per album');
      await ev(() => act('srv-get', { dataset: { id: 'quiet-water' } })); await wait(() => { const c = S.cols.find(x => x.srvTok && x.srvTok.rel === 'quiet-water'); return !!(c && S.colId === c.id && document.querySelector('.sealpg')); });
      await ev(() => act('srv-mode', { dataset: { id: S.colId } })); const cidB = await ev(() => S.colId); ok(await ev(() => /Download to this computer/.test(document.querySelector('.sp-so').textContent) && col(S.colId).srvStream === true), 'Stream only is chosen on the sealed page');
      await ev(id => act('unseal', { dataset: { id } }), cidB); ok((await wait(() => document.querySelectorAll('#main .row').length === 3)) >= 0, 'Quiet Water opens with its 3 songs listed'); await sleep(2500);
      const so = await ev(() => { const c = col(S.colId); return { pend: c.tracks.filter(x => trk(x).pend).length, text: (document.querySelector('.dlstrip') || {}).textContent || '', bar: !!document.querySelector('.dlstrip .dl-bar'), tag: (document.querySelector('#main .row .dltag') || {}).textContent }; }); ok(so.pend === 3 && /Stream only/.test(so.text) && !so.bar && so.tag === 'Streaming', 'nothing is downloaded; the strip says Stream only', so); await shot('05-stream-only');
      await ev(() => { try { awardClose(); } catch (e) { } }); await sleep(500); await w.locator('#main .row .rowplay').nth(1).click(); ok((await wait(() => audio.currentTime > 0.15 && !audio.paused && audio.src.startsWith('http'), 30000)) >= 0, 'a stream-only song plays from the server');
      console.log('Offline'); await ev(() => { Object.defineProperty(navigator, 'onLine', { get: () => false, configurable: true }); dispatchEvent(new Event('offline')); }); await sleep(400);
      const off = await ev(() => { const r = [...document.querySelectorAll('#main .row')]; return { tags: r.map(x => (x.querySelector('.dltag') || {}).textContent), dim: r.map(x => x.classList.contains('off')) }; }); ok(off.tags.every(t => t === 'Not available yet') && off.dim.every(Boolean), 'offline: streamed songs show "Not available yet", not an error', off); await shot('06-offline');
      const cur0 = await ev(() => S.cur); await ev(() => { window.__toast = []; const t = window.toast; window.toast = m => { window.__toast.push(m); return t(m); }; document.querySelector('#main .row .rowplay').click(); }); await sleep(500);
      const tt = await ev(() => ({ toast: window.__toast, cur: S.cur })); ok(tt.cur === cur0 && tt.toast.some(m => /Not available yet/.test(m)) && !tt.toast.some(m => /could not be played/.test(m)), 'offline: pressing play says it is not available yet and does not break', tt);
      await ev(() => { const c = S.cols.find(x => x.srvTok && x.srvTok.rel === 'harbor-lights'); playTrack(c.tracks[4], c.tracks); }); await sleep(700); ok(await ev(() => audio.src.startsWith('blob:') && !audio.paused), 'offline: songs already on this computer play');
      await ev(() => { const c = S.cols.find(x => x.srvTok && x.srvTok.rel === 'harbor-lights'), q = [c.tracks[7], ...col(S.colId).tracks, c.tracks[0]]; playTrack(c.tracks[7], q); }); await sleep(400); await ev(() => step(1)); await sleep(500); ok(await ev(() => trk(S.cur).srcFile.startsWith('harbor-lights/')), 'offline: next skips songs that are not here yet');
      await ev(() => { delete navigator.onLine; dispatchEvent(new Event('online')); }); await sleep(600);
      console.log('Download later with one click'); await ev(id => { S.view = 'collection'; S.colId = id; refresh(); }, cidB); await sleep(300); await w.locator('.dlstrip [data-act="srv-mode"]').click(); ok((await wait(() => col(S.colId).tracks.every(x => !trk(x).pend), 60000)) >= 0, 'Download to this computer brings the copies in'); ok(await ev(() => !col(S.colId).srvStream), 'and the album is back on download');

      console.log('Settings default: stream only');
      await ev(() => { S.view = 'settings'; refresh(); }); await sleep(500); ok(await ev(() => !!document.querySelector('[data-act="pref-srvdl"][data-k="stream"]')), 'Settings has Digital albums: Download | Stream only'); await shot('07-settings');
      await ev(() => act('pref-srvdl', { dataset: { k: 'stream' } })); await ev(() => act('srv-get', { dataset: { id: 'slow-tide' } })); await wait(() => { const c = S.cols.find(x => x.srvTok && x.srvTok.rel === 'slow-tide'); return !!(c && S.colId === c.id && document.querySelector('.sealpg')); });
      const cidC = await ev(() => S.colId); ok(await ev(() => col(S.colId).srvStream == null && srvMode(col(S.colId)) === 'stream'), 'a new album follows the Settings default (stream only)'); await ev(id => act('unseal', { dataset: { id } }), cidC); await wait(() => document.querySelectorAll('#main .row').length === 2); await sleep(2500);
      ok(await ev(() => col(S.colId).tracks.every(x => trk(x).pend)), 'it downloads nothing');
      await ev(() => act('pref-srvdl', { dataset: { k: 'dl' } })); ok((await wait(() => col(S.colId).tracks.every(x => !trk(x).pend), 60000)) >= 0, 'switching the default back to Download brings it in', await ev(id => ({ pref: S.prefs.srvDl, mode: srvMode(col(id)), q: DLQ.q.length, act: DLQ.act.size, sealed: isSealed(col(id)), pend: col(id).tracks.map(x => !!trk(x).pend) }), cidC));

      console.log('Only the owner streams');
      const mine = await call(ME, 'POST', '/v1/stream', { release: 'harbor-lights' }), other = await call(OTHER, 'POST', '/v1/stream', { release: 'harbor-lights' }), none = await call(null, 'POST', '/v1/stream', { release: 'harbor-lights' });
      ok(mine.s === 200 && other.s === 403 && none.s === 401, 'the owner gets stream links; another account (403) and signed out (401) do not', [mine.s, other.s, none.s]);
      await call(OTHER, 'POST', '/v1/claim', { release: 'slow-tide' }); ok((await call(OTHER, 'POST', '/v1/stream', { release: 'slow-tide' })).s === 409, 'a sealed copy gets no stream links until it is opened');
      ok((await call(OTHER, 'GET', '/v1/files/harbor-lights/' + encodeURIComponent(NAMES[0]))).s === 403, 'another account cannot download the files either');
    }
  } catch (e) { fails++; console.log('  FAIL exception: ' + String(e && e.stack || e).slice(0, 700)); }
  ok(!errs.length, 'no page errors', errs.slice(0, 3));
  console.log('RESULT ' + JSON.stringify({ build: MEASURE ? 'measure' : 'full', claimToAlbumVisibleMs: R.claimToVisible, openToTracklistMs: R.openToList, openToFirstSoundMs: R.openToSound, bytesPerSecond: net.bw, songs: NAMES.length, songBytes: BYTES }));
  if (!MEASURE) { ok(R.claimToVisible >= 0 && R.claimToVisible < 2000, 'claim to album visible under 2 s', R.claimToVisible); ok(R.openToList >= 0 && R.openToList < 2000, 'Open to full tracklist under 2 s', R.openToList); ok(R.openToSound >= 0 && R.openToSound < 4000, 'Open to first sound under 4 s', R.openToSound); }
  console.log(fails ? `${passes} passed, ${fails} failed` : `${passes} passed, 0 failed`);
  await app.close().catch(() => { }); proxy.close(); await mf.dispose().catch(() => { }); process.exit(fails ? 1 : 0);
})();
