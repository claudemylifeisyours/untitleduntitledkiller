// Project zip import and Match to an Untitled link (bh-zipimp), end to end in the real Electron app: zips made here with tiny WAV
// files are dropped on an empty project page with real drag-and-drop events (dragenter, dragover, drop, a DataTransfer holding the
// File); the drop overlay, the track order and titles (numbered names, a disc folder, a zip inside the zip, macOS leftovers), the cover
// (a named cover, else the largest square picture), our own project download and Export for release, a second drop of the same zip
// (nothing added twice) and Add songs with a zip. Then the Untitled match with the worker call stubbed in the page (UI.utTest): the
// preview (matched order, songs missing on either side, the new cover), nothing changed before Apply, and what Apply changes.
// Run (Linux):  xvfb-run -a node desktop/test/zip-import.e2e.js
// Env: ELECTRON (electron binary), PLAYWRIGHT (module path), COMPASS_CFG (a copy of an app data folder, used as XDG_CONFIG_HOME, so it
// must contain "Tamed Player"; the test adds projects to it), SHOTS (folder for screenshots, optional). Build first: cd desktop && node make-page.js
const path = require('path'), fs = require('fs'), zlib = require('zlib');
const { _electron } = require(process.env.PLAYWRIGHT || 'playwright');
const JSZip = require('../app/lib/jszip.min.js');
const D = path.join(__dirname, '..'), SHOTS = process.env.SHOTS || '', sleep = ms => new Promise(r => setTimeout(r, ms));
const EXE = process.env.ELECTRON || path.join(D, 'node_modules/electron/dist/electron');
let fails = 0, passes = 0; const ok = (cond, what, info) => { if (cond) { passes++; console.log('  ok  ' + what); } else { fails++; console.log('  FAIL ' + what + (info !== undefined ? '  ' + JSON.stringify(info) : '')); } };

/* ---------- test files ---------- */
function wav(ms, hz = 8000) { const n = Math.round(hz * ms / 1000), b = Buffer.alloc(44 + n); b.write('RIFF', 0); b.writeUInt32LE(36 + n, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(hz, 24); b.writeUInt32LE(hz, 28); b.writeUInt16LE(1, 32); b.writeUInt16LE(8, 34); b.write('data', 36); b.writeUInt32LE(n, 40); for (let i = 0; i < n; i++) b[44 + i] = 128 + Math.round(40 * Math.sin(i / 6)); return b; }
const CRC = (() => { const t = []; for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return buf => { let c = 0xffffffff; for (const x of buf) c = t[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }; })();
function png(w, h, [r, g, b]) { const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]), crc = Buffer.alloc(4); crc.writeUInt32BE(CRC(td)); return Buffer.concat([len, td, crc]); };
  const ih = Buffer.alloc(13); ih.writeUInt32BE(w, 0); ih.writeUInt32BE(h, 4); ih[8] = 8; ih[9] = 2; const row = Buffer.alloc(1 + w * 3); for (let x = 0; x < w; x++) { row[1 + x * 3] = r; row[2 + x * 3] = g; row[3 + x * 3] = b; }
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ih), chunk('IDAT', zlib.deflateSync(Buffer.concat(Array(h).fill(row)))), chunk('IEND', Buffer.alloc(0))]); }
const zipOf = async files => { const z = new JSZip(); for (const [p, d] of Object.entries(files)) z.file(p, d); return z.generateAsync({ type: 'nodebuffer' }); };

(async () => {
  const inner = await zipOf({ 'Disc 2/03 Bonus Three.wav': wav(330) });
  const zipA = await zipOf({ 'Night Drive/01 - Intro.wav': wav(200), 'Night Drive/02. Second Song (feat. Guest).wav': wav(210), 'Night Drive/3 Third.wav': wav(220),
    'Night Drive/Disc 2/01 Bonus One.wav': wav(310), 'Night Drive/Disc 2/02 Bonus Two.wav': wav(320), 'Night Drive/extras.zip': inner,
    'Night Drive/cover.png': png(64, 64, [200, 40, 40]), 'Night Drive/wide banner.png': png(400, 100, [0, 0, 200]), 'Night Drive/.DS_Store': Buffer.from('junk'),
    '__MACOSX/Night Drive/._01 - Intro.wav': wav(50), '__MACOSX/Night Drive/._cover.png': Buffer.from('junk'), 'Night Drive/notes.txt': 'liner notes' });
  const zipB = await zipOf({ 'b/Alpha.wav': wav(150), 'b/Beta.wav': wav(160), 'b/promo.png': png(300, 300, [20, 160, 60]), 'b/poster.png': png(600, 200, [9, 9, 9]), 'b/tiny.png': png(40, 40, [250, 250, 0]) });
  const proj = { app: 'Compass', format: 1, artist: 'June', project: { name: 'Loose Ends', artists: ['June'], type: 'ep', covers: [{ id: 'c1', file: 'cover.png', active: true }] }, tracks: [
    { title: 'Zed', artist: 'June', file: '01 Zed.wav', status: 'final', versions: [] }, { title: 'Ay', artist: 'June', file: '02 Ay.wav', status: 'demo', versions: [] }] };
  const zipP = await zipOf({ 'Loose Ends/project.json': JSON.stringify(proj), 'Loose Ends/01 Zed.wav': wav(140), 'Loose Ends/02 Ay.wav': wav(145), 'Loose Ends/cover.png': png(32, 32, [90, 0, 90]) });
  const rel = { app: 'Compass', kind: 'release', v: 1, title: 'Blue Hour', artist: 'Ana', type: 'album', tracks: [{ n: 1, title: 'One: Part 1', artist: 'Ana' }, { n: 2, title: 'What?', artist: 'Ana' }] };
  const zipR = await zipOf({ 'Ana - Blue Hour (2026-01-01)/Tracks/01 One Part 1.wav': wav(150), 'Ana - Blue Hour (2026-01-01)/Tracks/02 What.wav': wav(155), 'Ana - Blue Hour (2026-01-01)/release.json': JSON.stringify(rel),
    'Ana - Blue Hour (2026-01-01)/Artwork/Cover.png': png(48, 48, [0, 120, 255]), 'Ana - Blue Hour (2026-01-01)/3D CD/print/disc.png': png(500, 500, [0, 0, 0]) });

  const app = await _electron.launch({ executablePath: EXE, args: ['--no-sandbox', D], cwd: D, env: { ...process.env, ...(process.env.COMPASS_CFG ? { XDG_CONFIG_HOME: process.env.COMPASS_CFG } : {}) } });
  const w = await app.firstWindow(), errs = []; w.on('pageerror', e => errs.push(String(e.stack || e.message).slice(0, 400)));
  await w.setViewportSize({ width: 1400, height: 900 }).catch(() => { }); await sleep(6000);
  const shot = async n => { if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await w.screenshot({ path: path.join(SHOTS, n + '.png') }); } };
  const ev = (f, a) => w.evaluate(f, a);
  const theme = t => ev(t => { S.prefs.theme = t; applyPrefs(); }, t).then(() => sleep(500));
  const newProj = () => ev(async () => { const c = newProject(); c.artists = []; S.cols.push(c); act('col', { dataset: { id: c.id } }); await new Promise(r => setTimeout(r, 500)); return c.id; });
  /* a real drag and drop: dragenter, dragover and drop on an element, with a DataTransfer holding the zip as a File */
  const drag = (sel, name, buf, stage) => ev(async ([sel, name, b64, stage]) => { const el = document.querySelector(sel), r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
    const bytes = Uint8Array.from(atob(b64), ch => ch.charCodeAt(0)), dt = new DataTransfer(); dt.items.add(new File([bytes], name, { type: 'application/zip' }));
    const fire = k => el.dispatchEvent(new DragEvent(k, { dataTransfer: dt, bubbles: true, cancelable: true, composed: true, clientX: x, clientY: y }));
    fire('dragenter'); const prevented = !fire('dragover'); const z = document.getElementById('zdrop'); const over = { prevented, shown: !!z && !z.hidden, text: z ? z.textContent : '' };
    if (stage === 'over') return over; fire('drop'); return over; }, [sel, name, buf.toString('base64'), stage]);
  const done = () => w.waitForFunction(() => !UI.zipBusy && UI.modal && UI.modal.kind === 'zipdone', null, { timeout: 30000 }).then(() => sleep(300));
  const info = id => ev(id => { const c = col(id); return { name: c.name, artist: projArtist(c), titles: colTracks(c).map(t => t.title), feats: colTracks(c).map(t => (t.features || []).join('+')), discs: hasDiscs(c) ? c.discs.length : 1,
    discOf: hasDiscs(c) ? colTracks(c).map(t => c.discs.findIndex(d => d.id === discOf(c, t.id)) + 1) : [], covers: c.covers.length, cover: c.cover, stored: colTracks(c).every(t => !!srcs[t.id] && t.size > 0), status: colTracks(c).map(t => t.status) }; }, id);
  const coverRGB = id => ev(async id => { const c = col(id), b = await DB.get('art:' + c.cover); const bm = await createImageBitmap(b), cv = document.createElement('canvas'); cv.width = bm.width; cv.height = bm.height; const x = cv.getContext('2d'); x.drawImage(bm, 0, 0); const d = x.getImageData(1, 1, 1, 1).data; return [bm.width, bm.height, d[0], d[1], d[2]]; }, id);
  try {
    /* 1. the empty project page: drop overlay, then the drop */
    await theme('dark'); const A = await newProj();
    ok(await ev(() => !!document.querySelector('#list .empty') && /project \.zip/.test(document.querySelector('#list .empty').textContent)), 'the empty project says a project .zip can be dropped');
    const ov = await drag('#list .empty', 'Night Drive.zip', zipA, 'over');
    ok(ov.prevented && ov.shown && /Drop to import into Untitled project/.test(ov.text), 'dragging a zip over the empty "No songs" box shows the drop overlay', ov);
    await shot('zip-overlay-dark'); await theme('light'); await drag('#list .empty', 'Night Drive.zip', zipA, 'over'); await shot('zip-overlay-light'); await theme('dark');
    await ev(() => document.dispatchEvent(new DragEvent('dragleave', { bubbles: true }))); ok(await ev(() => document.getElementById('zdrop').hidden), 'the overlay goes away when the drag leaves the window');
    await drag('#list .empty', 'Night Drive.zip', zipA, 'drop'); await done();
    let a = await info(A);
    ok(JSON.stringify(a.titles) === JSON.stringify(['Intro', 'Second Song', 'Third', 'Bonus One', 'Bonus Two', 'Bonus Three']), 'track order and titles from the numbers, the disc folder and the zip inside the zip; numbers stripped', a.titles);
    ok(a.feats[1] === 'Guest', '"(feat. Guest)" becomes a feature', a.feats);
    ok(a.discs === 2 && JSON.stringify(a.discOf) === '[1,1,1,2,2,2]', 'the Disc 2 folder (and the nested zip\'s Disc 2) becomes disc 2', a);
    ok(a.titles.length === 6, 'macOS leftovers (__MACOSX, ._*, .DS_Store) and the text file are skipped');
    ok(a.covers === 1 && JSON.stringify((await coverRGB(A)).slice(0, 5)) === '[64,64,200,40,40]', 'cover.png is the cover, not the larger non-square banner', await coverRGB(A));
    ok(a.stored, 'every song is stored and has its size');
    ok(await ev(() => /6 songs added/.test($('#modal').textContent) && !!$('#modal [data-act="ut-open"]')), 'the import result lists the songs and offers Match to an Untitled link');
    await shot('zip-result-dark');
    await ev(() => act('close-modal', { dataset: {} }));
    /* the same zip again: nothing added twice */
    await drag('#list', 'Night Drive.zip', zipA, 'drop'); await done();
    ok((await info(A)).titles.length === 6 && await ev(() => /already in this project/.test($('#modal').textContent)), 'dropping the same zip again adds nothing');
    await ev(() => act('close-modal', { dataset: {} }));

    /* 2. the largest square picture, and Add songs with a zip */
    const B = await newProj();
    const zb = path.join(process.env.COMPASS_CFG || '/tmp', 'b.zip'); fs.writeFileSync(zb, zipB);
    ok(await ev(() => { const f = $('#file'), k = f.click; f.click = () => { }; act('add', { dataset: {} }); f.click = k; return /zip/.test(f.accept); }), 'Add songs on a project accepts a zip'); // (no file dialog in the test)
    await w.setInputFiles('#file', zb); await done(); fs.rmSync(zb, { force: true });
    const b = await info(B); ok(JSON.stringify(b.titles) === '["Alpha","Beta"]', 'Add songs with a zip imports into the project', b.titles);
    ok(JSON.stringify((await coverRGB(B)).slice(0, 5)) === '[300,300,20,160,60]', 'with no named cover, the largest square picture is the cover', await coverRGB(B));
    await ev(() => act('close-modal', { dataset: {} }));

    /* a big zip shows its progress in the upload widget (off by default since 2.0.105: switched on here) */
    await ev(() => { S.prefs.upHide = false; });
    const G = await newProj(), big = await zipOf({ 'Long Take.wav': wav(800000) }), seen = w.waitForSelector('#upw', { timeout: 20000 }).then(() => ev(() => ({ label: UP.label, text: $('#upw').textContent }))).catch(() => null);
    await drag('#list .empty', 'Big.zip', big, 'drop'); const up = await seen; await done();
    ok(up && up.label === 'Importing' && /Big\.zip|Importing/.test(up.text) && (await ev(() => S.xferLog[0].verb + ' ' + S.xferLog[0].name)) === 'Imported Big.zip', 'a zip over 5 MB shows its progress in the upload widget', up);
    ok((await info(G)).titles.join() === 'Long Take', 'the big zip is imported');
    await ev(() => act('close-modal', { dataset: {} }));

    /* 3. our own project download (project.json) and Export for release (release.json) */
    const P = await newProj(); await drag('#main', 'Loose Ends.zip', zipP, 'drop'); await done();
    const p = await info(P); ok(JSON.stringify(p.titles) === '["Zed","Ay"]' && p.status.join() === 'final,demo' && p.name === 'Loose Ends' && p.artist === 'June' && p.covers === 1, 'a project download goes into the open project: songs, status, name, artist, cover', p);
    await ev(() => act('close-modal', { dataset: {} }));
    const Rz = await newProj(); await drag('#list .empty', 'Ana - Blue Hour (2026-01-01).zip', zipR, 'drop'); await done();
    const r = await info(Rz); ok(JSON.stringify(r.titles) === '["One: Part 1","What?"]' && r.name === 'Blue Hour' && r.artist === 'Ana', 'Export for release: exact titles from release.json, name and artist', r);
    ok(JSON.stringify((await coverRGB(Rz)).slice(0, 2)) === '[48,48]', 'Export for release: Artwork/Cover, not the 3D CD print', await coverRGB(Rz));
    await ev(() => act('close-modal', { dataset: {} }));

    /* 4. Match to an Untitled link, the worker stubbed */
    await ev(id => act('col', { dataset: { id } }), A); await sleep(400);
    ok(await ev(id => JSON.stringify(projectMenu(col(id))).includes('Match to an Untitled link'), A), "the project's ⋯ menu has Match to an Untitled link");
    await ev(() => { UI.utCalls = []; UI.utTest = { json: async (m, p, b) => { UI.utCalls.push([m, p, b]); await new Promise(r => setTimeout(r, 150)); return { ok: true, data: { title: 'Night Drive (Deluxe)', artist: 'Sxteen Ways', url: 'https://untitled.stream/library/project/abc', cover: '/v1/untitled/cover/t.s',
      tracks: [{ n: 1, title: 'Third (v2)' }, { n: 2, title: 'intro' }, { n: 3, title: 'Bonus One - master' }, { n: 4, title: 'SECOND SONG feat. Guest' }, { n: 5, title: 'Not On This Project' }, { n: 6, title: 'Bonus Twoo' }] } }; },
      cover: async () => { const cv = document.createElement('canvas'); cv.width = cv.height = 80; const x = cv.getContext('2d'); x.fillStyle = '#28a0ff'; x.fillRect(0, 0, 80, 80); return new Promise(r => cv.toBlob(r, 'image/png')); } }; });
    const before = await info(A);
    await ev(id => act('ut-open', { dataset: { id } }), A); await sleep(500);
    await w.fill('#ut-link', 'https://untitled.stream/library/project/abc'); await w.click('#modal [data-act="ut-look"]');
    await w.waitForFunction(() => UI.ut && UI.ut.res && !UI.ut.busy && document.querySelector('#ut-body .ut-list'), null, { timeout: 10000 }); await sleep(300);
    const pv = await ev(() => ({ rows: [...document.querySelectorAll('#ut-body .ut-sec:nth-of-type(2) li')].map(li => li.className + ':' + li.querySelector('b').textContent + ':' + li.querySelector('small').textContent),
      extra: [...document.querySelectorAll('#ut-body .ut-sec:nth-of-type(3) li b')].map(b => b.textContent), cover: !!document.querySelector('#ut-body img.ut-cv'), order: $('#ut-o-order').checked, cov: $('#ut-o-cover').checked, name: !!$('#ut-o-name') && !$('#ut-o-name').checked, apply: !$('#ut-apply').disabled, call: UI.utCalls[0] }));
    ok(JSON.stringify(pv.call) === JSON.stringify(['POST', '/v1/untitled/peek', { url: 'https://untitled.stream/library/project/abc' }]), 'the page asks the worker for the link', pv.call);
    ok(pv.rows.length === 6 && /^ok:Third \(v2\):Matches Third$/.test(pv.rows[0]) && /^ok:intro:Matches Intro$/.test(pv.rows[1]) && /^ok:Bonus One - master:Matches Bonus One$/.test(pv.rows[2]) && /^ok:SECOND SONG feat\. Guest:Matches Second Song \(feat\. Guest\)$/.test(pv.rows[3]) && /^miss:Not On This Project:Not in this project$/.test(pv.rows[4]) && /^close:Bonus Twoo:Close match: Bonus Two$/.test(pv.rows[5]), 'the preview matches by title (case, version tags, feat., a close spelling) and shows what Untitled has that the project lacks', pv.rows);
    ok(JSON.stringify(pv.extra) === '["Bonus Three"]', 'the preview lists the project song that is not on Untitled', pv.extra);
    ok(pv.cover && pv.order && pv.cov && pv.name && pv.apply, 'the preview shows the new cover; order and cover are on, the title is offered but off', pv);
    ok(JSON.stringify(await info(A)) === JSON.stringify(before), 'nothing has changed before Apply');
    await shot('untitled-preview-dark'); await theme('light'); await sleep(300); await shot('untitled-preview-light'); await theme('dark');
    await w.check('#ut-o-name'); await w.click('#ut-apply'); await sleep(800);
    const after = await info(A);
    ok(JSON.stringify(after.titles) === JSON.stringify(['Third', 'Intro', 'Second Song', 'Bonus One', 'Bonus Two', 'Bonus Three']) && after.discs === 2, 'Apply puts the tracklist in Untitled’s order, each song on its disc', after.titles);
    ok(await ev(id => { const c = col(id); return c.tracks.map(i => trk(i).title).join('|'); }, A) === 'Third|Intro|Bonus One|Second Song|Bonus Two|Bonus Three', 'the project keeps Untitled’s order, the unmatched song last');
    ok(after.covers === before.covers + 1 && after.cover !== before.cover && JSON.stringify((await coverRGB(A)).slice(0, 5)) === '[80,80,40,160,255]', 'Apply sets the Untitled cover and keeps the old one', { after, rgb: await coverRGB(A) });
    ok(after.name === 'Night Drive (Deluxe)' && after.artist === before.artist, 'the title is taken (it was ticked); the artist was not', after);
    ok(await ev(id => col(id).source === 'https://untitled.stream/library/project/abc' && !UI.modal, A), 'the link is kept on the project and the window closes');
    /* a failed look-up says why and changes nothing */
    await ev(id => { UI.utTest.json = async () => ({ ok: false, error: 'That project is private on Untitled.' }); act('ut-open', { dataset: { id } }); }, A); await sleep(300);
    await w.fill('#ut-link', 'https://evil.example/x'); await w.click('#modal [data-act="ut-look"]'); await sleep(200);
    ok(/not an Untitled project link/.test(await ev(() => $('#ut-st').textContent)), 'a link that is not Untitled is refused in the page');
    await w.fill('#ut-link', 'https://untitled.stream/library/project/private'); await w.press('#ut-link', 'Enter'); await sleep(300);
    ok(/private on Untitled/.test(await ev(() => $('#ut-st').textContent)) && await ev(() => $('#ut-apply').disabled), 'a failed look-up shows the reason and Apply stays off');
    await ev(() => { act('close-modal', { dataset: {} }); UI.utTest = null; });
    /* tidy up the profile copy */
    await ev(ids => { S.cols = S.cols.filter(c => !ids.includes(c.id)); save(); act('nav', { dataset: { view: 'library' } }); }, [A, B, G, P, Rz]);
  } catch (e) { fails++; console.log('  FAIL threw ' + (e.stack || e)); }
  ok(!errs.length, 'no page errors', errs);
  console.log(`${passes} passed, ${fails} failed`); await app.close(); process.exit(fails ? 1 : 0);
})();
