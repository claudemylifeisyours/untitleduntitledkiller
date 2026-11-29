// bh-embed-art end to end in the real Electron app: the Settings toggle, and a real exported file that carries its cover.
// Builds a project with a cover and a WAV track in the page, exports the single track through exportTracks (the stubbed
// downloads save captures the bytes), and reads the cover back out: the WAV's trailing 'id3 ' chunk via readID3, and an
// MP3 tagged with the project's real (canvas-resized) cover via readID3's APIC. Renders the read-back cover and screenshots it.
// Run (Linux): xvfb-run -a -s "-screen 0 1600x1000x24" node desktop/test/embed-art.e2e.js
// Env: ELECTRON, PLAYWRIGHT, COMPASS_CFG (holds "Tamed Player"), SHOTS (optional).
const path = require('path'), fs = require('fs'), os = require('os'), zlib = require('zlib');
const { _electron } = require(process.env.PLAYWRIGHT || 'playwright');
const W = path.join(__dirname, '..'), EXE = process.env.ELECTRON || path.join(W, 'node_modules/electron/dist/electron');
const SHOTS = process.env.SHOTS || '', sleep = ms => new Promise(r => setTimeout(r, ms));
if (!process.env.COMPASS_CFG) { console.error('Set COMPASS_CFG (a folder that holds "Tamed Player")'); process.exit(2); }
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'compass-embedart-'));
let fails = 0, n = 0; const ok = (v, name, info) => { n++; console.log((v ? 'PASS ' : 'FAIL ') + name + (!v && info !== undefined ? '  ' + JSON.stringify(info).slice(0, 400) : '')); if (!v) fails++; };

// a colourful PNG cover (rings), built in node
function png(w, h, f) { const row = w * 3 + 1, raw = Buffer.alloc(row * h); for (let y = 0; y < h; y++) { raw[y * row] = 0; for (let x = 0; x < w; x++) raw.set(f(x, y), y * row + 1 + x * 3); }
  const chunk = (t, d) => { const len = Buffer.alloc(4); len.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]), crc = Buffer.alloc(4); crc.writeUInt32BE(zlib.crc32(td)); return Buffer.concat([len, td, crc]); };
  const ih = Buffer.alloc(13); ih.writeUInt32BE(w, 0); ih.writeUInt32BE(h, 4); ih[8] = 8; ih[9] = 2; return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ih), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]); }
const cover = png(600, 600, (x, y) => { const d = Math.hypot(x - 300, y - 300); return [((d * 2) | 0) % 256, (120 + x / 4) | 0, (200 - y / 5) | 0]; });
const coverUrl = 'data:image/png;base64,' + cover.toString('base64');
// a tiny real WAV (sine)
function wav(hz, secs) { const rate = 22050, len = rate * secs, b = Buffer.alloc(44 + len * 2); b.write('RIFF', 0); b.writeUInt32LE(36 + len * 2, 4); b.write('WAVE', 8); b.write('fmt ', 12); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(len * 2, 40); for (let i = 0; i < len; i++) b.writeInt16LE(Math.round(Math.sin(i / rate * hz * 6.283) * 8000), 44 + i * 2); return Array.from(b); }
const mp3 = Array.from(Buffer.from([0xFF, 0xFB, 0x90, 0x00, ...Array.from({ length: 800 }, (_, i) => (i * 13) & 0xff)]));

(async () => {
  const CFG = path.join(TMP, 'cfg'); fs.cpSync(process.env.COMPASS_CFG, CFG, { recursive: true, preserveTimestamps: true }); for (const d of fs.readdirSync(CFG)) fs.rmSync(CFG + '/' + d + '/live', { recursive: true, force: true });
  const app = await _electron.launch({ executablePath: EXE, args: ['--no-sandbox', W], cwd: W, env: { ...process.env, XDG_CONFIG_HOME: CFG } });
  const w = await app.firstWindow(), errs = []; w.on('pageerror', e => errs.push(e.message)); w.on('console', m => { if (m.type() === 'error' && !/ERR_|status of 40[0-9]|sounds\//.test(m.text())) errs.push('console: ' + m.text()); });
  await w.setViewportSize({ width: 1500, height: 950 }); await sleep(6000);
  await w.evaluate(() => { window.claude = { use: async name => name === 'downloads' ? { save: async ({ filename, data }) => { window.__saved = { filename, bytes: Array.from(new Uint8Array(await data.arrayBuffer())) }; return { status: 'saved' }; } } : null }; });

  // 1) the Settings toggle
  await w.evaluate(() => { S.view = 'settings'; refresh(); });
  await sleep(600);
  const tog = await w.evaluate(() => { const card = [...document.querySelectorAll('.set-card h2')].find(h => h.textContent === 'Exported files'); if (!card) return null; const sec = card.closest('.set-card'); const sw = sec.querySelector('[data-act="pref-tog"][data-k="embedArt"]'); return { label: sec.querySelector('.set-row-t, .srow-t, label, b, strong') ? sec.textContent.replace(/\s+/g, ' ').trim().slice(0, 140) : sec.textContent.replace(/\s+/g, ' ').trim().slice(0, 140), on: sw && sw.getAttribute('aria-checked'), has: !!sw, dflt: (S.prefs || {}).embedArt }; });
  ok(tog && tog.has && tog.on === 'true' && tog.dflt !== false, 'Settings has the "Exported files" toggle, on by default', tog);
  if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await w.evaluate(() => { const c = [...document.querySelectorAll('.set-card h2')].find(h => h.textContent === 'Exported files'); if (c) c.closest('.set-card').scrollIntoView({ block: 'center' }); }); await sleep(400); await w.screenshot({ path: path.join(SHOTS, 'embedart-settings-dark.png') }); }

  // 2) build a project with a cover + a WAV track
  const ids = await w.evaluate(async ([coverUrl, wavBytes]) => {
    const c = newProject('Neon Nights'); c.targetDate = '2026-03-01'; c.artists = ['Bob Okafor']; S.cols.push(c);
    const cov = await (await fetch(coverUrl)).blob(); await addCover(c, cov);
    const t = await addAudioBlob(new Blob([new Uint8Array(wavBytes)], { type: 'audio/wav' }), 'Night Drive', c.id);
    S.view = 'collection'; S.colId = c.id; save(); refresh();
    return { cid: c.id, tid: t.id, cover: c.cover };
  }, [coverUrl, wav(330, 1)]);
  ok(!!ids.cover, 'project has a cover set', ids);

  // 3) coverArt() turns the real cover into JPEG bytes via canvas
  const ca = await w.evaluate(async cid => { const c = col(cid); const a = await coverArt(c.cover); return a && { mime: a.mime, len: a.bytes.length, w: a.w, h: a.h, jpeg: a.bytes[0] === 0xFF && a.bytes[1] === 0xD8 }; }, ids.cid);
  ok(ca && ca.jpeg && ca.mime === 'image/jpeg' && ca.len > 1000 && ca.len < 1500000, 'coverArt() resizes the project cover to a capped JPEG', ca);

  // 4) export the single track as Original (WAV passthrough); the saved WAV carries the cover in its 'id3 ' chunk
  await w.evaluate(() => { S.prefs.exp = { fmt: 'orig' }; window.__saved = null; });
  await w.evaluate(tid => exportTracks([tid]), ids.tid);
  await w.waitForFunction(() => window.__saved, null, { timeout: 10000 });
  const wavCheck = await w.evaluate(() => {
    const u = new Uint8Array(window.__saved.bytes), str = (o, l) => String.fromCharCode(...u.subarray(o, o + l)), dv = new DataView(u.buffer);
    let p = 12, id3 = null, data = null; while (p + 8 <= u.length) { const id = str(p, 4), sz = dv.getUint32(p + 4, true); if (id === 'id3 ') id3 = u.subarray(p + 8, p + 8 + sz); if (id === 'data') data = sz; p += 8 + sz + (sz & 1); }
    return { filename: window.__saved.filename, riff: str(0, 4), wave: str(8, 4), dataLen: data, hasId3: !!id3, id3: id3 ? Array.from(id3) : null };
  });
  ok(wavCheck.riff === 'RIFF' && wavCheck.wave === 'WAVE' && wavCheck.hasId3, 'exported WAV is valid and has a trailing id3 chunk with the cover', { filename: wavCheck.filename, dataLen: wavCheck.dataLen, hasId3: wavCheck.hasId3 });
  const wavApic = await w.evaluate(async id3 => { const r = await readID3(new Blob([new Uint8Array(id3)])); return r.APIC ? { type: r.APIC.type, size: r.APIC.size } : null; }, wavCheck.id3);
  ok(wavApic && wavApic.size > 1000, 'the exported WAV cover reads back as an APIC image (readID3)', wavApic);

  // 5) an MP3 tagged with the project's real cover reads its APIC back; render it and screenshot as proof
  const mp3Check = await w.evaluate(async ([cid, mp3Bytes]) => {
    const c = col(cid), art = await coverArt(c.cover);
    const out = tagSong(new Uint8Array(mp3Bytes).buffer, 'mp3', { n: 1, of: 1, title: 'Night Drive', artist: 'Bob Okafor', album: c.name, year: '2026', comment: '', art });
    const u = new Uint8Array(out), start = 10 + ((u[6] & 127) << 21 | (u[7] & 127) << 14 | (u[8] & 127) << 7 | (u[9] & 127));
    const payloadSame = u.subarray(start).length === mp3Bytes.length && mp3Bytes.every((b, i) => b === u[start + i]);
    const r = await readID3(new Blob([out]));
    let shown = false;
    if (r.APIC) { const url = URL.createObjectURL(r.APIC); const box = document.createElement('div'); box.id = 'art-proof'; box.style.cssText = 'position:fixed;inset:0;z-index:99999;background:#06080c;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:16px;font:600 22px Arial;color:#eef3fa'; box.innerHTML = '<div>Cover read back out of the exported MP3 (readID3 APIC):</div><img style="width:360px;height:360px;border:2px solid #78bcff;border-radius:8px" src="' + url + '"><div style="font-weight:400;color:#78bcff">' + r.TIT2 + ' — ' + r.TPE1 + ' · ' + r.TALB + '</div>'; document.body.appendChild(box); shown = true; await new Promise(r2 => (box.querySelector('img').onload = r2)); }
    return { tit2: r.TIT2, tpe1: r.TPE1, talb: r.TALB, apic: r.APIC ? { type: r.APIC.type, size: r.APIC.size } : null, payloadSame, shown };
  }, [ids.cid, mp3]);
  ok(mp3Check.payloadSame, 'MP3 audio payload is byte-identical after tagging', { payloadSame: mp3Check.payloadSame });
  ok(mp3Check.apic && mp3Check.apic.size > 1000 && mp3Check.tit2 === 'Night Drive' && mp3Check.talb === 'Neon Nights', 'MP3 reads back its text frames and the cover APIC', mp3Check);
  if (SHOTS && mp3Check.shown) { await sleep(400); await w.screenshot({ path: path.join(SHOTS, 'embedart-readback-dark.png') }); await w.evaluate(() => { const b = document.getElementById('art-proof'); if (b) b.remove(); }); }

  // 6) the song menu carries Export <TYPE> + Export settings for a project song, and the format label follows the setting
  const menuProj = await w.evaluate(tid => { S.prefs.exp = { fmt: 'mp3' }; const t = trk(tid); const items = exportItems(t).map(i => i.label || (i.head ? 'H:' + i.head : '')); const full = trackMenu(t, true).map(i => i.label || '').filter(Boolean);
    const setItem = exportItems(t).find(i => i.sub); const sub = setItem ? setItem.sub.map(i => i.label || (i.head ? 'H:' + i.head : '')) : [];
    return { items, inFull: full.includes('Export MP3') && full.includes('Export settings…'), sub }; }, ids.tid);
  ok(menuProj.items.includes('Export MP3') && menuProj.items.some(l => l === 'Export settings…'), 'song menu has "Export MP3" and "Export settings…" (project song)', menuProj.items);
  ok(menuProj.inFull, 'the full track menu includes them', menuProj.items);
  ok(menuProj.sub.includes('MP3') && menuProj.sub.includes('WAV') && menuProj.sub.some(l => /Original/.test(l)) && menuProj.sub.some(l => /320 kbps/.test(l)) && menuProj.sub.some(l => /Title/.test(l)), 'Export settings menu offers format, MP3 quality and file name', menuProj.sub);
  const labelWav = await w.evaluate(tid => { S.prefs.exp = { fmt: 'wav' }; return exportItems(trk(tid)).map(i => i.label); }, ids.tid);
  ok(labelWav.includes('Export WAV'), 'the Export label follows the chosen format (WAV)', labelWav);

  // 7) a digital-store album song stays download-only: no format items, just "Export"
  const dig = await w.evaluate(async ([coverUrl, wavBytes]) => {
    const c = newProject('Bought Album'); c.mine = true; S.cols.push(c); await addCover(c, await (await fetch(coverUrl)).blob());
    const t = newTrack(new File([new Uint8Array(wavBytes)], 'x.wav', { type: 'audio/wav' }), 'Purchased Song', 'Someone', { ext: 'wav' }); await DB.put(t.id, new Blob([new Uint8Array(wavBytes)], { type: 'audio/wav' })); S.tracks.push(t); c.tracks.push(t.id); save();
    return { digital: digitalSong(t), labels: exportItems(t).map(i => i.label) };
  }, [coverUrl, wav(440, 1)]);
  ok(dig.digital && dig.labels.length === 1 && dig.labels[0] === 'Export' && !dig.labels.some(l => /MP3|WAV|settings/.test(l)), 'digital-store song stays download-only (plain "Export", no format or settings)', dig);

  // 8) Settings "Exported files" card has the new format/quality/name controls
  await w.evaluate(() => { S.prefs.exp = { fmt: 'mp3' }; S.view = 'settings'; refresh(); }); await sleep(400);
  const setCard = await w.evaluate(() => { const card = [...document.querySelectorAll('.set-card h2')].find(h => h.textContent === 'Exported files'); if (!card) return null; const sec = card.closest('.set-card'); return { fmt: !!sec.querySelector('[data-act="exp-fmt"]'), kbps: !!sec.querySelector('[data-act="exp-kbps"]'), name: !!sec.querySelector('[data-act="exp-name"]'), embed: !!sec.querySelector('[data-k="embedArt"]') }; });
  ok(setCard && setCard.fmt && setCard.kbps && setCard.name && setCard.embed, 'Settings card exposes format, MP3 quality, file name and the cover toggle', setCard);

  // 9) a chosen-format export really makes that file type carrying its cover: set MP3, export, confirm it's an MP3 with an APIC
  const lame = path.join(W, 'app/lib/lame.min.js');
  if (fs.existsSync(lame)) { await w.addScriptTag({ path: lame }); // load the bundled encoder so the test needs no network
    await w.evaluate(() => { S.prefs.exp = { fmt: 'mp3', mp3kbps: 192 }; S.view = 'collection'; S.colId = S.cols.find(c => c.name === 'Neon Nights').id; window.__saved = null; });
    await w.evaluate(tid => exportTracks([tid]), ids.tid);
    await w.waitForFunction(() => window.__saved, null, { timeout: 20000 });
    const mp3Exp = await w.evaluate(async () => { const u = new Uint8Array(window.__saved.bytes); const isId3 = u[0] === 0x49 && u[1] === 0x44 && u[2] === 0x33; const r = await readID3(new Blob([u])); return { filename: window.__saved.filename, isId3, apic: r.APIC ? { type: r.APIC.type, size: r.APIC.size } : null, tit2: r.TIT2 }; });
    ok(/\.mp3$/.test(mp3Exp.filename) && mp3Exp.isId3 && mp3Exp.apic && mp3Exp.apic.size > 1000, 'choosing MP3 exports an .mp3 (ID3) carrying its APIC cover', mp3Exp);
  } else ok(false, 'bundled lame.min.js present for the MP3-format check', { lame });

  ok(!errs.length, 'no page errors', errs);
  if (SHOTS) console.log('screenshots: ' + fs.readdirSync(SHOTS).filter(f => f.startsWith('embedart')).map(f => path.join(SHOTS, f)).join('\n  '));
  await app.close().catch(() => {}); fs.rmSync(TMP, { recursive: true, force: true });
  console.log(fails ? `\n${fails} of ${n} failed` : `\nall ${n} passed`); process.exit(fails ? 1 : 0);
})().catch(async e => { console.error(e); try { fs.rmSync(TMP, { recursive: true, force: true }); } catch (x) {} process.exit(2); });
