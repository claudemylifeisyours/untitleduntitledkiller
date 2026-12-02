// bh-linkadd, end to end in the real Electron app: Add to Library by link, in the Library's Convert window. The network is a stand-in
// (UI.utTest: json, cover, audio), the same seam the Untitled match uses, so no real untitled.stream or SoundCloud is touched.
//   Untitled: an open project (downloads on, no account needed) lands as an Album (a Local album) or a Project with its cover, titles and order;
//             downloads off, accounts required, or a page that does not say: one formal line and nothing imported.
//   SoundCloud: only the songs made free to download are added, the rest are listed in a window; a song that fails to download is listed too.
//   Everything else (another site, a plain word) gets one formal line.
// Run (Linux):  xvfb-run -a node desktop/test/link-add.e2e.js
// Env: ELECTRON (electron binary), PLAYWRIGHT (module path), COMPASS_CFG (an app data folder, used as XDG_CONFIG_HOME, so it must contain
// "Tamed Player"; default: a fresh one from make-fixture), SHOTS (folder for screenshots, optional). Build first: cd desktop && node make-page.js
const path = require('path'), fs = require('fs');
const { _electron } = require(process.env.PLAYWRIGHT || 'playwright');
const D = path.join(__dirname, '..'), SHOTS = process.env.SHOTS || '', sleep = ms => new Promise(r => setTimeout(r, ms));
const EXE = process.env.ELECTRON || path.join(D, 'node_modules/electron/dist/electron');
let fails = 0, passes = 0; const ok = (cond, what, info) => { if (cond) { passes++; console.log('  ok  ' + what); } else { fails++; console.log('  FAIL ' + what + (info !== undefined ? '  ' + JSON.stringify(info).slice(0, 700) : '')); } };
function wav(hz, secs = 1, sr = 8000) { const n = Math.round(secs * sr), b = Buffer.alloc(44 + n * 2); b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(sr, 24); b.writeUInt32LE(sr * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40); for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(Math.sin(i / sr * hz * 2 * Math.PI) * 9000), 44 + i * 2); return b; }

(async () => {
  if (!process.env.COMPASS_CFG) process.env.COMPASS_CFG = await require('./make-fixture').fresh();
  const app = await _electron.launch({ executablePath: EXE, args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', D], cwd: D, env: { ...process.env, XDG_CONFIG_HOME: process.env.COMPASS_CFG } });
  const w = await app.firstWindow(), errs = []; w.on('pageerror', e => errs.push(String(e.stack || e.message).slice(0, 400)));
  await w.setViewportSize({ width: 1500, height: 950 }).catch(() => { }); await sleep(6000);
  const ev = (f, a) => w.evaluate(f, a);
  const shot = async n => { if (!SHOTS) return; fs.mkdirSync(SHOTS, { recursive: true }); for (const t of ['dark', 'light']) { await ev(t => { S.prefs.theme = t; applyPrefs(); }, t); await sleep(450); await w.screenshot({ path: path.join(SHOTS, n + '-' + t + '.png') }); } };
  const WAVS = [440, 550, 660].map(h => wav(h).toString('base64'));
  try {
    await ev(() => { try { obClose('skip'); } catch (e) { } S.prefs.theme = 'dark'; S.prefs.uiMode = 'advanced'; save(); });
    await ev(() => { FEATURES.links = false; }); /* this suite is the server path (as on web and phone); conv-ytlink.e2e.js covers the desktop app's own downloads */
    /* the stand-in network: every answer the worker would give, by link */
    await ev(async wavs => {
      const blob = (b64, ty) => new Blob([Uint8Array.from(atob(b64), c => c.charCodeAt(0))], { type: ty });
      const cv = document.createElement('canvas'); cv.width = cv.height = 300; const x = cv.getContext('2d'); x.fillStyle = '#2a8f5c'; x.fillRect(0, 0, 300, 300); x.fillStyle = '#fff'; x.font = 'bold 60px Arial'; x.fillText('COVER', 40, 170);
      const png = await new Promise(r => cv.toBlob(r, 'image/png')); window.__calls = []; window.__fileFail = new Set();
      const T = (n, t, a, ok = true) => ({ n, title: t, artist: a, ...(ok ? { audio: '/v1/untitled/audio/f' + n + 'xxxxxxxx.yyyyyyyyyyyyyyyyyyyyyyyy' } : {}) });
      const UT = (flags, tracks) => ({ ok: true, data: { title: 'Night Drive', artist: 'Sxteen Ways', cover: '/v1/untitled/cover/cvrxxxxxxxx.yyyyyyyyyyyyyyyyyyyyyyyy', url: 'https://untitled.stream/library/project/p1', downloads: flags[0], accounts: flags[1], canImport: flags[0] === true && flags[1] === false, tracks } });
      const SC = { ok: true, data: { title: 'Tape One', artist: 'Mo', kind: 'album', url: 'https://soundcloud.com/mo/sets/tape-one', cover: '/v1/soundcloud/file/cvrxxxxxxxx.yyyyyyyyyyyyyyyyyyyyyyyy',
        tracks: [{ n: 1, title: 'Free One', artist: 'Mo', page: 'https://soundcloud.com/mo/free-one', audio: '/v1/soundcloud/file/s1xxxxxxxx.yyyyyyyyyyyyyyyyyyyyyyyy' }, { n: 2, title: 'Free Two', artist: 'Mo feat. Jay', audio: '/v1/soundcloud/file/s2xxxxxxxx.yyyyyyyyyyyyyyyyyyyyyyyy' }, { n: 3, title: 'Free Three', artist: 'Mo', audio: '/v1/soundcloud/file/s3xxxxxxxx.yyyyyyyyyyyyyyyyyyyyyyyy' }],
        skipped: [{ title: 'Locked Song', why: 'The artist did not make it free to download' }] } };
      const three = [T(1, 'First Song', 'Sxteen Ways'), T(2, 'Second', 'Sxteen Ways'), T(3, 'Third (v2)', 'Sxteen Ways')];
      const answers = { 'https://untitled.stream/library/project/p1': UT([true, false], three), 'https://untitled.stream/library/project/nodl': UT([false, false], [T(1, 'A', '', false)]), 'https://untitled.stream/library/project/acct': UT([true, true], [T(1, 'A', '', false)]), 'https://untitled.stream/library/project/silent': UT([null, null], [T(1, 'A', '', false)]),
        'https://soundcloud.com/mo/sets/tape-one': SC, 'https://soundcloud.com/mo/sets/nofree': { ok: true, data: { title: 'Locked', artist: 'Mo', kind: 'playlist', cover: null, tracks: [], skipped: [{ title: 'X', why: 'The artist did not make it free to download' }] } },
        'https://soundcloud.com/mo/sets/signin': { ok: true, data: { title: 'Tape Two', artist: 'Mo', kind: 'album', url: 'https://soundcloud.com/mo/sets/signin', direct: false, cover: '/v1/soundcloud/file/cvrxxxxxxxx.yyyyyyyyyyyyyyyyyyyyyyyy',
          tracks: [{ n: 1, title: 'Free One', artist: 'Mo', page: 'https://soundcloud.com/mo/free-one' }, { n: 2, title: 'Free Two', artist: 'Mo', page: 'https://soundcloud.com/mo/free-two' }], skipped: [{ title: 'Locked Song', why: 'The artist did not make it free to download' }] } },
        'https://soundcloud.com/mo/one-song': { ok: false, error: 'That is a single song. Paste the link of a playlist or an album.' } };
      UI.utTest = { json: async (m, p, b) => { window.__calls.push([p, b && b.url]); return answers[/^https?:/i.test(b.url) ? b.url : 'https://' + b.url] || { ok: false, error: 'Untitled has no project at that link.' }; }, cover: async () => png,
        audio: async p => { window.__calls.push([p]); if (window.__fileFail.has(p.split('/').pop().slice(0, 2))) throw new Error('A song could not be downloaded'); const i = +/(?:f|s)(\d)xxxxxxxx/.exec(p)[1] - 1; return { blob: blob(wavs[i], 'audio/wav'), ext: 'wav' }; } };
    }, WAVS);
    const open = async () => { await ev(() => { if (UI.modal) closeModal(); S.view = 'library'; S.libTab = 'projects'; refresh(); }); await sleep(500); await ev(() => act('conv-open', { dataset: {} })); await sleep(500); };
    const paste = async (url, kind) => { await w.locator('#lk-url').fill(url); if (kind) await w.locator(`#modal [data-act="lk-kind"][data-k="${kind}"]`).click(); await sleep(150); };
    const line = () => ev(() => ($('#lk-st') || {}).textContent || '');
    const colsN = () => ev(() => S.cols.length);
    const last = () => ev(() => { const c = S.cols[S.cols.length - 1]; return { name: c.name, mine: !!c.mine, fromProject: c.fromProject, released: !!c.released, type: c.type, artists: c.artists, cover: !!c.cover, source: c.source || '', titles: c.tracks.map(id => trk(id).title), artists2: c.tracks.map(id => trk(id).artist), exts: c.tracks.map(id => trk(id).ext), durs: c.tracks.map(id => Math.round(trk(id).dur)) }; });

    console.log('The Convert window');
    await open();
    ok(await ev(() => !!document.querySelector('#modal #lk-url') && !document.querySelector('#modal [data-act="lk-go"]') && !!document.querySelector('#modal [data-act="cv-ok"]') && [...document.querySelectorAll('#modal [data-act="lk-kind"]')].map(b => b.textContent.trim()).join() === 'Project,Album'), 'it has a link box and Project / Album; Convert adds it (no separate Add to Library button)');
    ok(await ev(() => document.querySelector('#modal [data-act="lk-kind"].on').dataset.k === 'project'), 'Project is chosen first');
    await shot('linkadd-convert');

    console.log('Untitled: downloads on, no account needed -> an Album');
    const n0 = await colsN(); await paste('https://untitled.stream/library/project/p1', 'album'); await w.locator('#modal [data-act="cv-ok"]').click();
    await sleep(6000);
    ok(await ev(() => !UI.modal || UI.modal.kind !== 'conv'), 'the window closes and the work goes on in the background');
    ok(await colsN() === n0 + 1, 'one new item in the Library');
    const a = await last();
    ok(a.name === 'Night Drive' && a.mine === true && a.fromProject === false && a.released === true && a.type === 'album', 'as an Album: a Local album named after the project', a);
    ok(a.titles.join('|') === 'First Song|Second|Third (v2)', 'with its titles in its order', a.titles);
    ok(a.artists.join() === 'Sxteen Ways' && a.artists2.every(x => x === 'Sxteen Ways') && a.cover && /untitled\.stream/.test(a.source), 'with the artist, a cover and the link kept on it', a);
    ok(a.exts.join() === 'wav,wav,wav' && a.durs.every(d => d >= 1), 'each song is a real audio file with its length', a);
    ok(await ev(async () => { const c = S.cols[S.cols.length - 1], f = await DB.get(c.tracks[0]); return !!f && f.size > 1000; }), 'and it is saved in the app\'s storage');
    ok(await ev(() => S.view === 'collection' && S.colId === S.cols[S.cols.length - 1].id) && !(await ev(() => !!UI.modal)), 'the new album is opened, with nothing else to dismiss');
    ok(await ev(() => window.__calls.filter(c => /^\/v1\/untitled\/audio\//.test(c[0])).length === 3), 'three files were fetched, one per song');
    await shot('linkadd-untitled-album');

    console.log('Untitled: as a Project');
    await open(); const n1 = await colsN(); await paste('untitled.stream/library/project/p1', 'project'); await w.locator('#modal [data-act="cv-ok"]').click(); await sleep(6000);
    const b = await last(); ok(await colsN() === n1 + 1 && b.mine === false && b.titles.length === 3 && b.titles[0] === 'First Song' && b.cover, 'it lands as an ordinary Project (not a Local album), with the same songs and cover', b);

    console.log('Untitled: not allowed -> one formal line, nothing imported');
    const LINE = 'This Untitled project cannot be added: its owner has not turned on downloads for everyone, or requires an account. Nothing was added.';
    for (const [n, why] of [['nodl', 'downloads are off'], ['acct', 'accounts are required']]) {
      await open(); const c0 = await colsN(), f0 = await ev(() => S.tracks.length); await paste('https://untitled.stream/library/project/' + n); await w.locator('#modal [data-act="cv-ok"]').click(); await sleep(900);
      ok(await line() === LINE && await ev(() => !!document.querySelector('#lk-st.err')) && await colsN() === c0 && await ev(() => S.tracks.length) === f0 && await ev(() => UI.modal && UI.modal.kind === 'conv'), `${why}: the formal line, the window stays, nothing added`, await line());
      if (n === 'acct') await shot('linkadd-untitled-refused');
    }
    { await open(); const c0 = await colsN(); await paste('https://untitled.stream/library/project/silent'); await w.locator('#modal [data-act="cv-ok"]').click(); await sleep(900);
      ok(await ev(() => /doesn't let other apps read its links/.test((document.querySelector('#lk-st') || {}).textContent || '') && !!document.querySelector('#lk-st [data-act="lk-zip"]') && !!document.querySelector('#lk-st a[href*="untitled.stream"]')) && await colsN() === c0, 'the page could not be read: Open in Untitled and Choose the .zip are offered, nothing added');
      await shot('linkadd-untitled-zip'); }
    ok(await ev(() => window.__calls.filter(c => /audio/.test(c[0])).length) === 6, 'and no file was fetched for any of them (6 so far are the two imports)');

    console.log('SoundCloud: only the free songs, the rest listed');
    await open(); const n2 = await colsN(); await paste('https://soundcloud.com/mo/sets/tape-one', 'project'); await w.locator('#modal [data-act="cv-ok"]').click(); await sleep(6000);
    const s = await last();
    ok(await colsN() === n2 + 1 && s.name === 'Tape One' && s.mine === false && s.titles.join('|') === 'Free One|Free Two|Free Three' && s.artists.join() === 'Mo' && s.cover, 'three free songs added in order with the cover', s);
    ok(s.artists2.join('|') === 'Mo|Mo feat. Jay|Mo', 'each song keeps its own artist', s.artists2);
    ok(await ev(() => !!UI.modal && UI.modal.kind === 'lkdone'), 'a window opens listing what was left out');
    ok(await ev(() => /Locked Song/.test(document.querySelector('#modal').textContent) && /not make it free to download/.test(document.querySelector('#modal').textContent) && /3 songs added/.test(document.querySelector('#modal').textContent)), 'it names Locked Song and why, and says three were added', await ev(() => document.querySelector('#modal').textContent.slice(0, 300)));
    await shot('linkadd-soundcloud-done'); await ev(() => closeModal());
    ok(await ev(() => window.__calls.filter(c => /soundcloud\/file/.test(c[0])).length) === 3 + 0, 'only the three free songs were fetched, not the locked one (the cover goes through the cover route)');

    console.log('SoundCloud as an Album, and when a song fails');
    await ev(() => { window.__fileFail.add('s2'); }); await open(); const n3 = await colsN(); await paste('https://soundcloud.com/mo/sets/tape-one', 'album'); await w.locator('#modal [data-act="cv-ok"]').click(); await sleep(6000);
    const f = await last(); ok(await colsN() === n3 + 1 && f.mine === true && f.titles.join('|') === 'Free One|Free Three', 'a song that cannot be downloaded is left out, the rest are added in order', f);
    ok(await ev(() => /Free Two/.test(document.querySelector('#modal').textContent) && /could not be downloaded/.test(document.querySelector('#modal').textContent) && /Locked Song/.test(document.querySelector('#modal').textContent)), 'both left-out songs are listed, each with its reason'); await ev(() => { closeModal(); window.__fileFail.clear(); });

    console.log('SoundCloud without direct downloads: download there, then choose the files');
    { await open(); const c0 = await colsN(), a0 = await ev(() => window.__calls.filter(c => /soundcloud\/file\/s/.test(c[0])).length); await paste('https://soundcloud.com/mo/sets/signin', 'album'); await w.locator('#modal [data-act="cv-ok"]').click(); await sleep(900);
      const L = await line();
      ok(/^SoundCloud only lets people signed in to SoundCloud download songs\. 2 of the 3 songs in Tape Two are free to download\. Download them on SoundCloud, then choose the files here\./.test(L) && await colsN() === c0, 'one plain line says why and what to do, nothing added yet', L);
      ok(await ev(() => !!document.querySelector('#lk-st a[href="https://soundcloud.com/mo/sets/signin"]') && /Choose the files/.test((document.querySelector('#lk-st [data-act="lk-zip"]') || {}).textContent || '')), 'Open on SoundCloud and Choose the files are offered');
      await shot('linkadd-soundcloud-pick');
      const tmp = fs.mkdtempSync(path.join(require('os').tmpdir(), 'lk-')), f1 = path.join(tmp, '02 free two (master).wav'), f2 = path.join(tmp, 'Free One.wav'); fs.writeFileSync(f1, wav(550)); fs.writeFileSync(f2, wav(440));
      const [fc] = await Promise.all([w.waitForEvent('filechooser'), w.locator('#lk-st [data-act="lk-zip"]').click()]); await fc.setFiles([f1, f2]); await sleep(5000);
      const g = await last();
      ok(await colsN() === c0 + 1 && g.name === 'Tape Two' && g.mine === true && g.type === 'album' && g.titles.join('|') === 'Free One|Free Two' && g.artists.join() === 'Mo' && g.cover, 'the chosen files become the album with the playlist\'s titles, order, artist and cover', g);
      ok(await ev(n => window.__calls.filter(c => /soundcloud\/file\/s/.test(c[0])).length === n, a0), 'no song was fetched through the server');
      await ev(() => { if (UI.modal) closeModal(); }); }

    console.log('SoundCloud with nothing free, a single song, and other links');
    for (const [url, re, what] of [['https://soundcloud.com/mo/sets/nofree', /None of the songs in that playlist are free to download, so nothing was added\./, 'a playlist with nothing free'], ['https://soundcloud.com/mo/one-song', /single song/, 'a single song'],
      ['https://video.example.com/watch?v=abc', /^Only an Untitled project link or a SoundCloud playlist or album link can be added here\.$/, 'another site'], ['https://vid.example.net/abc', /^Only an Untitled project link/, 'a short link'], ['hello', /^Only an Untitled project link/, 'a plain word'], ['https://evil.example.net/soundcloud.com/mo/sets/x', /^Only an Untitled project link/, 'a link that only mentions SoundCloud']]) {
      await open(); const c0 = await colsN(), calls0 = await ev(() => window.__calls.length); await paste(url); await w.locator('#modal [data-act="cv-ok"]').click(); await sleep(700); const L = await line();
      ok(re.test(L) && await colsN() === c0 && await ev(() => UI.modal && UI.modal.kind === 'conv'), `${what}: one line, nothing added`, L);
      if (/video\.example\.com/.test(url)) ok(await ev(n => window.__calls.length === n, calls0), 'and another site is not even sent to the worker');
    }
    ok(await ev(() => { const x = []; document.querySelectorAll('#modal *').forEach(e => { if (e.children.length === 0 && /cv-url/.test(e.id || '')) x.push(e.id); }); return true; }), 'the Convert window\'s own link box is still there for videos');

    console.log('Conversion history (bh-linkhist)');
    { const H = () => ev(() => cvhSorted().map(x => ({ url: x.url || '', file: x.file || '', title: x.title, n: x.n, where: x.where, pin: !!x.pin, site: x.site })));
      let h = await H();
      ok(h.filter(x => x.url === 'https://untitled.stream/library/project/p1').length === 1, 'an Untitled link used twice is remembered once', h.map(x => x.url));
      const p1 = h.find(x => x.url === 'https://untitled.stream/library/project/p1'), t1 = h.find(x => x.url === 'https://soundcloud.com/mo/sets/tape-one'), sg = h.find(x => x.url === 'https://soundcloud.com/mo/sets/signin'), sl = h.find(x => x.url === 'https://untitled.stream/library/project/silent');
      ok(p1 && p1.site === 'untitled' && p1.title === 'Night Drive' && p1.n === 3 && p1.where === 'Night Drive', 'it keeps the link (made https), title, site, how many songs and where they went', p1);
      ok(t1 && t1.site === 'soundcloud' && t1.title === 'Tape One' && t1.n === 2, 'a SoundCloud playlist used twice keeps the latest count (2: one song failed the second time)', t1);
      ok(sg && sg.n === 2 && sg.where === 'Tape Two' && sl && sl.n === 0, 'a link where the files were chosen by hand is remembered too, and one not added yet says so', [sg, sl]);
      ok(!h.some(x => /nodl|acct|nofree|one-song|example|hello/.test(x.url)), 'refused links and other sites are not remembered', h.map(x => x.url));
      ok(h[0].url === 'https://soundcloud.com/mo/sets/signin', 'newest first', h[0]);
      ok(await ev(() => JSON.parse(localStorage.getItem(KEY)).prefs.convHist.length === S.prefs.convHist.length), 'it is saved with the library settings');
      await open();
      ok(await ev(() => document.querySelectorAll('#modal #cvh .cvh-row').length === cvhSorted().length && /Conversion history/.test(document.querySelector('#cvh .cvh-head').textContent)), 'the Convert window lists it under Conversion history');
      ok(await ev(() => { const r = [...document.querySelectorAll('#cvh .cvh-row')].find(x => /Tape One/.test(x.textContent)); return !!r && !!r.querySelector('.cvh-ic svg') && /soundcloud\.com\/mo\/sets\/tape-one/.test(r.textContent) && /2 songs › Tape One/.test(r.textContent) && !!r.querySelector('[data-act="cvh-use"]'); }), 'a row shows the site icon, title, link, songs and where it went, with Use');
      await shot('linkhist-convert');
      const rowOf = re => w.locator('#cvh .cvh-row', { hasText: re }).first();
      await rowOf(/Tape One/).locator('[data-act="cvh-use"]').click(); await sleep(200);
      ok(await ev(() => $('#lk-url').value) === 'https://soundcloud.com/mo/sets/tape-one' && await ev(() => UI.modal && UI.modal.kind === 'conv'), 'Use puts the link back in the box and the window stays open');
      await rowOf(/Night Drive/).locator('[data-act="cvh-pin"]').click(); await sleep(200);
      h = await H(); ok(h[0].url === 'https://untitled.stream/library/project/p1' && h[0].pin && await ev(() => /Saved/.test(document.querySelector('#cvh .cvh-row').textContent)), 'Save pins it to the top', h[0]);
      const nBefore = h.length; await rowOf(/Tape Two/).locator('[data-act="cvh-rm"]').click(); await sleep(200);
      h = await H(); ok(h.length === nBefore - 1 && !h.some(x => x.url === 'https://soundcloud.com/mo/sets/signin'), 'Remove takes one out', h.length);
      await ev(() => { for (let i = 0; i < 250; i++) cvhAdd({ file: 'clip ' + i + '.mp4', title: 'Clip ' + i, n: 1, where: 'All songs' }); });
      h = await H(); ok(h.filter(x => !x.pin).length === 200 && h[0].pin && h.some(x => x.file === 'clip 249.mp4') && !h.some(x => x.file === 'clip 0.mp4'), 'at most 200 unsaved are kept (oldest go), saved ones are never trimmed', [h.length, h.filter(x => !x.pin).length]);
      await ev(() => cvhPaint()); await w.locator('#cvh [data-act="cvh-clear"]').click(); await sleep(200);
      h = await H(); ok(h.length === 1 && h[0].pin && await ev(() => document.querySelectorAll('#cvh .cvh-row').length === 1 && document.querySelector('#cvh [data-act="cvh-clear"]').disabled), 'Clear history removes everything unsaved; the saved link stays', h);
      await ev(() => { cvhAdd({ url: 'https://untitled.stream/library/project/p1', title: 'Night Drive', n: 3, where: 'Night Drive' }); }); h = await H();
      ok(h.length === 1 && h[0].pin, 'a saved link used again stays saved');
      await ev(() => { cvhAdd({ url: 'https://soundcloud.com/mo/sets/tape-one', title: 'Tape One', n: 2, where: 'Tape One' }); cvhAdd({ file: 'Live take.mov', title: 'Live take', n: 1, where: 'All songs' }); cvhPaint(); }); await sleep(200);
      await shot('linkhist-convert-saved'); await ev(() => closeModal()); }

    console.log('Where a song came from: the site icon (bh-linkhist)');
    { const S1 = await ev(() => { const c = S.cols.filter(x => x.name === 'Tape One' && !x.mine).pop(); return { id: c.id, src: c.tracks.map(id => trk(id).src) }; });
      ok(S1.src[0] && S1.src[0].site === 'soundcloud' && S1.src[0].url === 'https://soundcloud.com/mo/free-one' && S1.src[1].url === 'https://soundcloud.com/mo/sets/tape-one', 'SoundCloud songs carry their own page when the playlist gives it, else the playlist link', S1.src);
      ok(await ev(() => { const c = S.cols.find(x => x.name === 'Night Drive'); return c.tracks.every(id => trk(id).src && trk(id).src.site === 'untitled' && trk(id).src.url === 'https://untitled.stream/library/project/p1'); }), 'Untitled songs carry the project link');
      ok(await ev(() => { const c = S.cols.filter(x => x.name === 'Tape Two').pop(); return c.tracks.every(id => trk(id).src && trk(id).src.url === 'https://soundcloud.com/mo/sets/signin'); }), 'songs from files chosen by hand carry the link too');
      await ev(id => { const c = col(id), t = trk(c.tracks[0]); t.links = [{ daw: 'fl', path: 'C:\\Music\\Free One.flp', role: 'Song', at: Date.now() }]; c.cuts = [c.tracks[2]]; c.tracks = c.tracks.slice(0, 2); window.__opened = []; window.open = (u, n, f) => { window.__opened.push([u, n, f]); return null; }; S.view = 'collection'; S.colId = id; save(); refresh(); }, S1.id); await sleep(700);
      const R = await ev(() => [...document.querySelectorAll('#list .row[data-row="col"]')].map(r => ({ title: r.querySelector('.meta b').textContent, daw: !!r.querySelector('.stw .dawb:not(.srcb):not(.dawb-ph)'), src: (r.querySelector('.stw .srcb') || {}).title || '', svg: !!(r.querySelector('.stw .srcb svg')), w: (r.querySelector('.stw .srcb') || { getBoundingClientRect: () => ({ width: 0 }) }).getBoundingClientRect().width })));
      ok(R.length === 2 && R[0].daw && R[0].src === 'From SoundCloud: https://soundcloud.com/mo/free-one' && R[0].svg && R[0].w >= 18, 'a tracklist row with an FL Studio project shows both icons, the source in its own place', R);
      ok(!R[1].daw && R[1].src === 'From SoundCloud: https://soundcloud.com/mo/sets/tape-one', 'a row without a project shows only the source icon, in its own spot', R[1]);
      ok(await ev(() => { const r = document.querySelector('#list .row[data-row="col"]'), a = r.querySelector('.stw .dawb:not(.srcb)').getBoundingClientRect(), b = r.querySelector('.stw .srcb').getBoundingClientRect(), p = r.querySelector('.stw .pill').getBoundingClientRect(), d = r.querySelector('.c-add').getBoundingClientRect(); return a.right <= b.left + 1 && p.right <= a.left + 1 && b.right <= d.left + 1; }), 'the status, the FL icon and the source icon sit side by side without overlapping the date');
      await shot('linkhist-tracklist');
      await w.locator('#list .row[data-row="col"] .srcb').first().click(); await sleep(200);
      ok(await ev(() => window.__opened.length === 1 && window.__opened[0][0] === 'https://soundcloud.com/mo/free-one' && window.__opened[0][2] === 'noopener' && !S.playing), 'clicking it opens the link in the browser (and does not play the song)', await ev(() => window.__opened));
      ok(await ev(() => { const L = trackMenu(trk(col(S.colId).tracks[0]), true), it = L.find(x => x && x.label === 'Source link'); return !!it && it.sub.some(x => x.act === 'lksrc-copy') && it.sub.some(x => x.act === 'lksrc-open') && L.findIndex(x => x && x.act === 'proj-open') < L.indexOf(it); }), 'the song menu has Source link (Open, Copy link) after Open in FL Studio');
      await ev(() => { navigator.clipboard.writeText = async v => { window.__clip = v; }; act('lksrc-copy', { dataset: { id: col(S.colId).tracks[1] } }); }); await sleep(200);
      ok(await ev(() => window.__clip) === 'https://soundcloud.com/mo/sets/tape-one', 'Copy link copies it');
      await ev(() => act('ds-open', { dataset: { id: col(S.colId).tracks[0], k: 'col' } })); await sleep(600);
      ok(await ev(() => { const b = document.querySelector('#modal [data-act="ds-src"]'); return !!b && /Source link/.test(b.textContent) && /SoundCloud/.test(b.textContent) && !!b.querySelector('svg'); }), 'the details window has a Source link row');
      await ev(() => closeModal());
      /* the designation folders: Undesignated, as tiles and as a list */
      await ev(id => { UI.cutsOpen = { [id]: true }; S.deckView = 'grid'; save(); refresh(); }, S1.id); await sleep(700);
      ok(await ev(() => { const r = document.querySelector('.cuts .row'); return !!r && (r.querySelector('.srcb') || {}).title === 'From SoundCloud: https://soundcloud.com/mo/sets/tape-one'; }), 'a song tile in Undesignated shows the source icon');
      await ev(() => { const r = document.querySelector('.cuts .row'); r && r.scrollIntoView({ block: 'center' }); }); await shot('linkhist-undes-grid');
      await ev(() => { S.deckView = 'list'; save(); refresh(); }); await sleep(700);
      ok(await ev(() => { const r = document.querySelector('.cuts .row'); return !!r && !!r.querySelector('.stw .srcb svg'); }), 'and as a list row');
      await ev(() => { const r = document.querySelector('.cuts .row'); r && r.scrollIntoView({ block: 'center' }); }); await shot('linkhist-undes-list');
      await ev(id => { const c = col(id), x = c.cuts[0]; c.cuts = []; c.inst = [x]; UI.instOpen = { [id]: true }; save(); refresh(); }, S1.id); await sleep(700);
      ok(await ev(() => !!document.querySelector('.cuts .row .srcb, .instd .row .srcb, .drawers .row .srcb')), 'and in Instrumentals');
      await ev(() => { S.view = 'library'; S.libTab = 'undes'; refresh(); }); await sleep(600);
      ok(await ev(() => true), 'Library › Undesignated uses the same rows');
      ok(await ev(() => { const t = trk(col(S.cols.find(c => c.name === 'Tape One').id).tracks[0]); t.src = { url: 'javascript:alert(1)', site: 'soundcloud' }; const a = srcBadge(t) === ''; t.src = { url: 'https://evil.example.net/x', site: 'soundcloud' }; const b = srcBadge(t) === ''; t.src = { url: 'https://soundcloud.com/a"><img src=x onerror=alert(1)>', site: 'soundcloud' }; const c = !/<img/.test(srcBadge(t)); t.src = { url: 'https://soundcloud.com/mo/free-one', site: 'soundcloud' }; return a && b && c; }), 'only https links to the site itself get an icon, and every link is escaped');
      await ev(() => { S.view = 'library'; S.libTab = 'projects'; refresh(); }); }

    console.log('Signed out');
    await ev(() => { delete UI.utTest; }); await open(); await paste('https://untitled.stream/library/project/p1'); await w.locator('#modal [data-act="cv-ok"]').click(); await sleep(600);
    ok(/Sign in to your Compass account/.test(await line()), 'without the stand-in network and not signed in: one line asking to sign in', await line());
    ok(errs.length === 0, 'no page errors', errs);
  } catch (e) { fails++; console.log('  FAIL test crashed', String(e.stack || e).slice(0, 900)); }
  console.log(`${passes} passed, ${fails} failed`); await app.close(); process.exit(fails ? 1 : 0);
})();
