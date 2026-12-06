// Convert window, desktop: YouTube and SoundCloud links downloaded on this computer (owner, 2026-12-02), end to end in the real Electron app.
// The shell's link tool (yt-dlp) is a stand-in (fake-ytdlp.sh through COMPASS_YTDLP) and the worker is UI.utTest, so no site is touched.
//   YouTube: a video link becomes a project named after the download, its song tagged with the YouTube icon; youtu.be and music.youtube work;
//            a playlist-only link says playlists come with the next update; a video that fails says why.
//   SoundCloud: a playlist keeps its order; free songs come through the server, the others are downloaded here; a single song link
//            (the server reads only playlists) is downloaded here.
//   The admin switch (FEATURES.links off): YouTube is refused and SoundCloud goes back to free songs only.
// Run (Linux):  xvfb-run -a node desktop/test/conv-ytlink.e2e.js        Build first: cd desktop && node make-page.js
const path = require('path'), fs = require('fs'), os = require('os');
const { _electron } = require(process.env.PLAYWRIGHT || 'playwright');
const D = path.join(__dirname, '..'), SHOTS = process.env.SHOTS || '', sleep = ms => new Promise(r => setTimeout(r, ms));
const EXE = process.env.ELECTRON || path.join(D, 'node_modules/electron/dist/electron');
let fails = 0, passes = 0; const ok = (cond, what, info) => { if (cond) { passes++; console.log('  ok  ' + what); } else { fails++; console.log('  FAIL ' + what + (info !== undefined ? '  ' + JSON.stringify(info).slice(0, 700) : '')); } };
function wav(hz, secs = 1, sr = 8000) { const n = Math.round(secs * sr), b = Buffer.alloc(44 + n * 2); b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(sr, 24); b.writeUInt32LE(sr * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40); for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(Math.sin(i / sr * hz * 2 * Math.PI) * 9000), 44 + i * 2); return b; }
(async () => {
  if (!process.env.COMPASS_CFG) process.env.COMPASS_CFG = await require('./make-fixture').fresh();
  const T = fs.mkdtempSync(path.join(os.tmpdir(), 'ytl-')), WAV = path.join(T, 'a.wav'), LOG = path.join(T, 'calls.log'); fs.writeFileSync(WAV, wav(440)); fs.writeFileSync(LOG, '');
  const app = await _electron.launch({ executablePath: EXE, args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', D], cwd: D,
    env: { ...process.env, XDG_CONFIG_HOME: process.env.COMPASS_CFG, COMPASS_YTDLP: path.join(__dirname, 'fake-ytdlp.sh'), FAKE_WAV: WAV, FAKE_LOG: LOG } });
  const w = await app.firstWindow(), errs = []; w.on('pageerror', e => errs.push(String(e.stack || e.message).slice(0, 400)));
  await w.setViewportSize({ width: 1500, height: 950 }).catch(() => { }); await sleep(6000);
  const ev = (f, a) => w.evaluate(f, a);
  const shot = async n => { if (!SHOTS) return; fs.mkdirSync(SHOTS, { recursive: true }); for (const t of ['dark', 'light']) { await ev(t => { S.prefs.theme = t; applyPrefs(); }, t); await sleep(450); await w.screenshot({ path: path.join(SHOTS, n + '-' + t + '.png') }); } await ev(() => { S.prefs.theme = 'dark'; applyPrefs(); }); };
  const calls = () => fs.readFileSync(LOG, 'utf8').trim().split('\n').filter(Boolean);
  try {
    await ev(() => { try { obClose('skip'); } catch (e) { } S.prefs.theme = 'dark'; S.prefs.uiMode = 'advanced'; FEATURES.links = true; save(); const o = toast; toast = m => { (window.__t = window.__t || []).push(String(m)); return o(m); }; });
    await ev(b64 => { const blob = () => new Blob([Uint8Array.from(atob(b64), c => c.charCodeAt(0))], { type: 'audio/wav' }); window.__srv = [];
      const SC = { ok: true, data: { title: 'Tape Three', artist: 'Mo', kind: 'album', url: 'https://soundcloud.com/mo/sets/tape-three', direct: true, cover: null,
        tracks: [{ n: 1, pos: 1, title: 'Free Song', artist: 'Mo', page: 'https://soundcloud.com/mo/free-song', audio: '/v1/soundcloud/file/s1xxxxxxxx.yyyyyyyyyyyyyyyyyyyyyyyy' }],
        skipped: [{ pos: 0, title: 'Locked Opener', artist: 'Mo', why: 'The artist did not make it free to download', page: 'https://soundcloud.com/mo/locked-opener' }, { pos: 2, title: 'Locked Closer', artist: 'Mo', why: 'x', page: 'https://soundcloud.com/mo/locked-closer' }] } };
      UI.utTest = { json: async (m, p, b) => { window.__srv.push(b && b.url); return /sets\/tape-three/.test(b.url) ? SC : { ok: false, error: 'That is a single song. Paste the link of a playlist or an album.' }; }, cover: async () => null,
        audio: async p => { window.__srv.push(p); return { blob: blob(), ext: 'wav' }; } };
    }, fs.readFileSync(WAV).toString('base64'));
    const open = async () => { await ev(() => { if (UI.modal) closeModal(); S.view = 'library'; refresh(); }); await sleep(400); await ev(() => act('conv-open', { dataset: {} })); await sleep(500); };
    const go = async (url, kind = 'project') => { await open(); await w.locator('#lk-url').fill(url); await w.locator(`#modal [data-act="lk-kind"][data-k="${kind}"]`).click(); await w.locator('#modal [data-act="cv-ok"]').click(); };
    const line = () => ev(() => ($('#lk-st') || {}).textContent || '');
    const last = () => ev(() => { const c = S.cols[S.cols.length - 1]; return { name: c.name, titles: c.tracks.map(id => trk(id).title), src: c.tracks.map(id => trk(id).src || null), n: S.cols.length }; });
    const until = async (f, a, ms = 15000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await ev(f, a)) return true; await sleep(250); } return false; };

    console.log('The Convert window says what links it takes');
    await open(); ok(await ev(() => $('#lk-url').placeholder) === 'YouTube, SoundCloud or Untitled link', 'the link box names YouTube, SoundCloud and Untitled');
    await shot('ytlink-window');

    console.log('YouTube: one video');
    let n0 = await ev(() => S.cols.length); await go('https://www.youtube.com/watch?v=abc123&list=RDabc');
    ok(await until(() => UI.lkBusy === false && S.cols.length > 0 && S.cols[S.cols.length - 1].tracks.length > 0 && !UP.on) && (await last()).n === n0 + 1, 'a project is added');
    let L = await last(); ok(/^Song .*watch_v-abc123_list-RDabc$/.test(L.name) && L.titles.length === 1 && L.titles[0] === L.name, 'it is named after the download', L);
    ok(L.src[0] && L.src[0].site === 'youtube' && L.src[0].url === 'https://www.youtube.com/watch?v=abc123&list=RDabc', 'the song carries the YouTube link', L.src);
    ok(calls().pop().includes('--no-playlist'), 'one video only (the link tool gets --no-playlist)');
    ok(await ev(() => { const c = S.cols[S.cols.length - 1]; S.view = 'collection'; S.colId = c.id; refresh(); return true; }) && await until(() => !!document.querySelector('.srcb-youtube svg')), 'the tracklist shows the YouTube icon');
    ok(await ev(() => cvhList().some(x => x.url === 'https://www.youtube.com/watch?v=abc123&list=RDabc' && x.site === 'youtube')), 'the link is in Conversion history with the YouTube icon');
    await shot('ytlink-tracklist');
    for (const u of ['https://youtu.be/xyz789', 'music.youtube.com/watch?v=mm1']) { n0 = await ev(() => S.cols.length); await go(u, 'album'); ok(await until(n => S.cols.length === n + 1 && S.cols[S.cols.length - 1].tracks.length > 0, n0), u + ' works too'); await until(() => UI.lkBusy === false); }
    ok(await ev(() => { const c = S.cols[S.cols.length - 1]; return c.mine && c.type === 'album'; }), 'Album makes a Local album');

    console.log('YouTube: playlists and failures');
    n0 = await ev(() => S.cols.length); const k0 = calls().length; await go('https://www.youtube.com/playlist?list=PL123'); await sleep(600);
    ok(/Whole YouTube playlists come with the next app update/.test(await line()) && calls().length === k0 && await ev(() => S.cols.length) === n0, 'a playlist-only link says playlists come next and downloads nothing', await line());
    await go('https://www.youtube.com/watch?v=fail1'); ok(await until(() => UI.lkBusy === false && (window.__t || []).some(m => /^Couldn't download it: abc123: Video unavailable/.test(m))), 'a failed video says why', await ev(() => window.__t));
    ok(await ev(() => S.cols.length) === n0, 'and adds nothing');

    console.log('SoundCloud');
    n0 = await ev(() => S.cols.length); await go('https://soundcloud.com/mo/sets/tape-three', 'album');
    ok(await until(() => S.cols.length > 0 && S.cols[S.cols.length - 1].name === 'Tape Three' && S.cols[S.cols.length - 1].tracks.length === 3 && UI.lkBusy === false), 'every song of the playlist is added, not just the free one');
    L = await last(); ok(L.titles.join('|') === 'Locked Opener|Free Song|Locked Closer', 'in the playlist order', L.titles);
    ok(await ev(() => window.__srv.some(x => /soundcloud\/file\/s1/.test(x || ''))) && calls().some(c => c.includes('soundcloud.com/mo/locked-opener')) && calls().some(c => c.includes('soundcloud.com/mo/locked-closer')) && !calls().some(c => c.includes('free-song')), 'the free song comes through the server, the others are downloaded on this computer');
    ok(L.src.map(s => s && s.url).join('|') === 'https://soundcloud.com/mo/locked-opener|https://soundcloud.com/mo/free-song|https://soundcloud.com/mo/locked-closer', 'each song carries its own SoundCloud page', L.src);
    n0 = await ev(() => S.cols.length); await go('https://soundcloud.com/mo/one-song');
    ok(await until(n => S.cols.length === n + 1 && S.cols[S.cols.length - 1].tracks.length === 1 && UI.lkBusy === false, n0), 'a single SoundCloud song link is downloaded here');
    ok((await last()).src[0].site === 'soundcloud', 'with the SoundCloud icon');
    ok(calls().pop().includes('bestaudio[format_id!*=preview]'), 'the link tool is told never to take a 30-second preview');
    n0 = await ev(() => S.cols.length); await go('https://soundcloud.com/mo/preview-only');
    ok(await until(() => UI.lkBusy === false && (window.__t || []).some(m => /Only a 30-second preview is available/.test(m))) && await ev(() => S.cols.length) === n0, 'a song SoundCloud only previews is not added, and says why', await ev(() => window.__t));

    console.log('The admin switch');
    await ev(() => { FEATURES.links = false; }); n0 = await ev(() => S.cols.length); await go('https://www.youtube.com/watch?v=abc123'); await sleep(500);
    ok(/YouTube links work in the desktop app/.test(await line()) || /Only an Untitled/.test(await line()), 'switched off: YouTube is refused', await line());
    await open(); ok(await ev(() => $('#lk-url').placeholder) === 'Untitled or SoundCloud link', 'and the box names only Untitled and SoundCloud');
    ok(await ev(() => S.cols.length) === n0, 'nothing added');
    ok(!errs.length, 'no page errors', errs);
  } catch (e) { fails++; console.log('  FAIL test crashed', String(e.stack || e).slice(0, 900)); }
  console.log(`${passes} passed, ${fails} failed`); await app.close(); fs.rmSync(T, { recursive: true, force: true }); process.exit(fails ? 1 : 0);
})();
