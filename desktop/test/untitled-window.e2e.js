// Match to an Untitled link read in the person's own Untitled window (bh-untitled2), end to end in the real Electron app. A local
// stand-in for untitled.stream (COMPASS_UT_TEST_ORIGIN, honoured only when set) imitates the page shapes the real site could have:
//   api1    a browser check first ("Just a moment...", 403, cf-mitigated), then a single-page app that loads the project as JSON from
//           its own API (tracks out of order, with positions); the cover needs the check's cookie, so it only downloads with the window's session
//   next1   the project in __NEXT_DATA__ (relative cover address)
//   dom1    no data at all: only the page's own rows, a large square cover, a menu and a grid of other projects
//   nolist  a title and a cover but no tracklist
//   none    nothing to read (for Save details for support)
// Checks: the window opens with no app bridge, the bar follows it and Use this project turns on, the order and cover come back right,
// the preview appears and nothing changes before Apply, Apply, Cancel, links away from Untitled are kept out of the window, and the support
// file holds addresses without queries and only titles (no email, name, token or other values).
// Run (Linux):  xvfb-run -a node desktop/test/untitled-window.e2e.js
// Env: ELECTRON (electron binary), PLAYWRIGHT (module path), COMPASS_CFG (a copy of an app data folder, used as XDG_CONFIG_HOME, so it
// must contain "Tamed Player"; the test adds a project to it), SHOTS (folder for screenshots, optional). Build first: cd desktop && node make-page.js
const path = require('path'), fs = require('fs'), os = require('os'), http = require('http'), zlib = require('zlib');
const { _electron } = require(process.env.PLAYWRIGHT || 'playwright');
const D = path.join(__dirname, '..'), SHOTS = process.env.SHOTS || '', sleep = ms => new Promise(r => setTimeout(r, ms));
const EXE = process.env.ELECTRON || path.join(D, 'node_modules/electron/dist/electron');
let fails = 0, passes = 0; const ok = (cond, what, info) => { if (cond) { passes++; console.log('  ok  ' + what); } else { fails++; console.log('  FAIL ' + what + (info !== undefined ? '  ' + JSON.stringify(info).slice(0, 600) : '')); } };

const CRC = (() => { const t = []; for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return buf => { let c = 0xffffffff; for (const x of buf) c = t[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }; })();
function png(w, h, [r, g, b]) { const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]), crc = Buffer.alloc(4); crc.writeUInt32BE(CRC(td)); return Buffer.concat([len, td, crc]); };
  const ih = Buffer.alloc(13); ih.writeUInt32BE(w, 0); ih.writeUInt32BE(h, 4); ih[8] = 8; ih[9] = 2; const row = Buffer.alloc(1 + w * 3); for (let x = 0; x < w; x++) { row[1 + x * 3] = r; row[2 + x * 3] = g; row[3 + x * 3] = b; }
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ih), chunk('IDAT', zlib.deflateSync(Buffer.concat(Array(h).fill(row)))), chunk('IEND', Buffer.alloc(0))]); }
const COVERS = { p1: png(64, 64, [200, 30, 30]), p2: png(64, 64, [30, 160, 40]), p3: png(64, 64, [30, 60, 220]), p4: png(64, 64, [240, 200, 0]), p5: png(64, 64, [120, 0, 160]), avatar: png(16, 16, [9, 9, 9]) };

/* ---------- the stand-in for untitled.stream ---------- */
const OWNER = { name: 'Owner Person', email: 'owner@example.com', display_name: 'Owner P', id: 'u_123' };
const API1 = { project: { id: 'api1', title: 'Night Drive (Deluxe)', artist: { name: 'Sxteen Ways' }, description: 'private liner notes', cover_url: '/covers/p1.png?sig=abc', owner: OWNER,
  tracks: [{ position: 3, title: 'Third (v2)', duration: 200, stream_url: '/a/3.mp3?token=t3' }, { position: 1, title: 'intro', duration: 90, stream_url: '/a/1.mp3?token=t1' },
    { position: 2, title: 'Second Song feat. Guest', duration: 180, stream_url: '/a/2.mp3?token=t2' }, { position: 4, title: 'Not On This Project', duration: 150, stream_url: '/a/4.mp3' }] } };
const LIST = { projects: [{ id: 'x1', title: 'Other One', cover: '/covers/p4.png' }, { id: 'x2', title: 'Other Two', cover: '/covers/p4.png' }], user: OWNER };
const html = (head, body) => `<!doctype html><html><head><meta charset="utf-8">${head}<style>body{font:16px Arial;background:#fff;color:#111;margin:20px} .row,li{padding:6px 0} nav a{margin-right:12px}</style></head><body>${body}</body></html>`;
const NAV = '<header><nav><a href="/">Home</a><a href="/library">Library</a><a href="/settings">Settings</a></nav></header>';
const cookie = req => String(req.headers.cookie || '');
function stand(req, res) {
  const u = new URL(req.url, 'http://x'), p = u.pathname, send = (code, type, body, h = {}) => { res.writeHead(code, { 'content-type': type, 'cache-control': 'no-store', ...h }); res.end(body); };
  const passed = /cf_clearance=ok/.test(cookie(req));
  if (p.startsWith('/covers/')) { const k = p.slice(8).replace(/\.png$/, ''); if (k === 'p1' && !passed) return send(403, 'text/plain', 'no'); return COVERS[k] ? send(200, 'image/png', COVERS[k]) : send(404, 'text/plain', 'none'); }
  if (p === '/api/v1/me') return send(200, 'application/json', JSON.stringify({ user: OWNER, session: { token: 'sess-secret-1' } }));
  if (p === '/api/v1/projects') return send(200, 'application/json', JSON.stringify(LIST));
  if (p === '/api/v1/projects/api1') return passed ? send(200, 'application/json; charset=utf-8', JSON.stringify(API1)) : send(403, 'application/json', '{"error":"check"}');
  if (p === '/library/project/api1') {
    if (!passed) return send(403, 'text/html', html('<title>Just a moment...</title>', '<p>Enable JavaScript and cookies to continue</p><script>setTimeout(() => { document.cookie = "cf_clearance=ok; path=/"; location.reload(); }, 1800)</script>'), { 'cf-mitigated': 'challenge' });
    return send(200, 'text/html', html('<title>Untitled</title>', NAV + `<main id="app">Loading…</main><script>
      fetch('/api/v1/me').then(r => r.json()); fetch('/api/v1/projects?sort=recent&token=list-secret-9').then(r => r.json());
      setTimeout(() => fetch('/api/v1/projects/api1?include=tracks&sig=zzz').then(r => r.json()).then(d => { const P = d.project; document.title = P.title + ' | Untitled';
        app.innerHTML = '<h1>' + P.title + '</h1><img src="' + P.cover_url + '" style="width:260px;height:260px"><ol>' + P.tracks.slice().sort((a, b) => a.position - b.position).map(t => '<li><span>' + t.position + '</span> <span class="title">' + t.title + '</span> <span>3:00</span></li>').join('') + '</ol>'; }), 900);</script>`));
  }
  if (p === '/library/project/next1') { const N = { props: { pageProps: { user: OWNER, project: { title: 'Blue Hour', artist: { name: 'Ana' }, cover: { url: '/covers/p2.png' }, tracks: [{ title: 'Bonus One' }, { title: 'Third' }, { title: 'Intro' }, { title: 'Second Song' }] } } } };
    return send(200, 'text/html', html('<title>Blue Hour | Untitled</title>', NAV + `<h1>Blue Hour</h1><script id="__NEXT_DATA__" type="application/json">${JSON.stringify(N)}</script>`)); }
  if (p === '/library/project/dom1') return send(200, 'text/html', html('<title>Rough Tape | Untitled</title>', NAV + `<img src="/covers/avatar.png" style="width:36px;height:36px">
    <div class="hero"><img src="/covers/p3.png" style="width:280px;height:280px"><h1>Rough Tape</h1></div>
    <div class="tracks">${['Second Song', 'Intro', 'Bonus One', 'Third'].map((t, i) => `<div class="row"><span class="n">${i + 1}</span><span class="t">${t}</span><span class="d">2:1${i}</span></div>`).join('')}</div>
    <section><h2>More projects</h2><div class="grid">${['Other One', 'Other Two', 'Other Three'].map((t, i) => `<a class="card" href="/library/project/o${i}"><img src="/covers/p4.png" style="width:150px;height:150px"><span>${t}</span></a>`).join('')}</div></section>`));
  if (p === '/library/project/nolist') return send(200, 'text/html', html('<title>Loose Tape | Untitled</title><meta property="og:title" content="Loose Tape"><meta property="og:image" content="/covers/p5.png">', NAV + '<h1>Loose Tape</h1><p>Tracks are hidden.</p>'));
  if (p === '/library/project/none') return send(200, 'text/html', html('<title>Untitled</title>', NAV + `<p>Nothing here.</p><script>fetch('/api/v1/me').then(r => r.json()); fetch('/api/v1/projects?token=list-secret-9').then(r => r.json());</script>`));
  if (p === '/away') return send(200, 'text/html', html('<title>Away</title>', '<p>away</p>'));
  return send(404, 'text/html', html('<title>Not found</title>', 'Not found'));
}

(async () => {
  const srv = http.createServer(stand); await new Promise(r => srv.listen(0, '127.0.0.1', r)); const ORIGIN = 'http://127.0.0.1:' + srv.address().port;
  const DL = fs.mkdtempSync(path.join(os.tmpdir(), 'ut-dl-'));
  const app = await _electron.launch({ executablePath: EXE, args: ['--no-sandbox', D], cwd: D, env: { ...process.env, COMPASS_UT_TEST_ORIGIN: ORIGIN, ...(process.env.COMPASS_CFG ? { XDG_CONFIG_HOME: process.env.COMPASS_CFG } : {}) } });
  const w = await app.firstWindow(), errs = []; w.on('pageerror', e => errs.push(String(e.stack || e.message).slice(0, 400)));
  await sleep(6000);
  await app.evaluate(({ app, shell }, dl) => { app.setPath('downloads', dl); global.__opened = []; shell.openExternal = async u => { global.__opened.push(u); }; shell.showItemInFolder = () => { }; }, DL);
  const shot = async (n, pg = w) => { if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await pg.screenshot({ path: path.join(SHOTS, n + '.png') }); } };
  const desk = n => { if (SHOTS && process.env.DISPLAY) try { require('child_process').execFileSync('import', ['-window', 'root', path.join(SHOTS, n + '.png')], { timeout: 15000 }); } catch (e) { } }; // the whole screen: the bar and the Untitled window together (ImageMagick, if present)
  const ev = (f, a) => w.evaluate(f, a);
  const theme = t => ev(t => { S.prefs.theme = t; applyPrefs(); }, t).then(() => sleep(500));
  const wins = () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().filter(b => !b.isDestroyed()).map(b => ({ url: b.webContents.getURL(), parent: !!b.getParentWindow(), title: b.getTitle() })));
  const utPage = async () => { for (let i = 0; i < 40; i++) { const p = app.windows().find(x => { try { return x.url().startsWith(ORIGIN); } catch (e) { return false; } }); if (p) return p; await sleep(250); } return null; };
  const bar = () => ev(() => { const b = $('#utbar'); return b ? { st: $('#utbar-st').textContent, use: !$('#utbar-use').disabled, det: !$('#utbar-det').hidden, found: b.classList.contains('found') } : null; });
  const waitBar = (re, ms = 15000) => w.waitForFunction(re => { const s = document.querySelector('#utbar-st'); return s && new RegExp(re).test(s.textContent); }, re.source, { timeout: ms }).then(() => true, () => false);
  const look = async link => { await w.fill('#ut-link', link); await w.click('#modal [data-act="ut-look"]'); };
  const preview = () => w.waitForFunction(() => UI.modal && UI.modal.kind === 'utmatch' && UI.ut && UI.ut.res && !UI.ut.win, null, { timeout: 15000 }).then(() => sleep(300)).then(() => ev(() => ({
    rows: [...document.querySelectorAll('#ut-body .ut-list')].length ? [...document.querySelectorAll('#ut-body .ut-sec:nth-of-type(2) li')].map(li => li.querySelector('.ut-n').textContent + ' ' + li.querySelector('b').textContent + ' > ' + li.querySelector('small').textContent) : [],
    msg: $('#ut-st').textContent, cover: !!document.querySelector('#ut-body img.ut-cv'), coverErr: (UI.ut.res.coverErr || ''), title: UI.ut.res.title, artist: UI.ut.res.artist, url: UI.ut.res.url, apply: !$('#ut-apply').disabled, diag: !!$('#modal .ut-diag [data-act="ut-details"]') })));
  const coverRGB = id => ev(async id => { const c = col(id), b = await DB.get('art:' + c.cover); const bm = await createImageBitmap(b), cv = document.createElement('canvas'); cv.width = bm.width; cv.height = bm.height; const x = cv.getContext('2d'); x.drawImage(bm, 0, 0); return [...x.getImageData(2, 2, 1, 1).data.slice(0, 3)]; }, id);
  try {
    await theme('dark');
    const A = await ev(async () => { const c = newProject('Night Drive'); c.artists = []; ['Intro', 'Second Song', 'Third', 'Bonus One'].forEach(t => { const tr = newTrack(new File([], t + '.wav'), t); S.tracks.push(tr); c.tracks.push(tr.id); }); S.cols.push(c); save(); act('col', { dataset: { id: c.id } }); await new Promise(r => setTimeout(r, 500)); return c.id; });
    const before = await ev(id => col(id).tracks.map(t => trk(t).title).join('|'), A);

    /* 1. the JSON the page loads, after a browser check */
    await ev(id => utOpen(id), A); await sleep(400);
    ok(await ev(() => /Untitled window/.test($('#modal').textContent)), 'the dialog says the project opens in an Untitled window');
    await look('https://untitled.stream/library/project/api1');
    const uw = await utPage(); ok(!!uw, 'the Untitled window opens');
    const ws = await wins(); ok(ws.length === 2 && ws.some(x => x.parent && x.url.startsWith(ORIGIN)), 'it is a child of the main window, on the link (the stand-in)', ws);
    ok(await ev(() => !UI.modal && !!$('#utbar')), 'the dialog gives way to the bar at the top');
    ok(await waitBar(/checking the browser/, 8000), 'the bar says Untitled is checking the browser', await bar());
    ok(!(await bar()).use, 'Use this project is off during the check');
    const dbg = () => app.evaluate(({ BrowserWindow }) => { const b = BrowserWindow.getAllWindows().find(x => x.getParentWindow()); return b ? b.webContents.debugger.isAttached() : null; });
    ok(await dbg() === false, 'nothing is attached to the page while the browser check runs', await dbg());
    await shot('ut-bar-check');
    ok(await waitBar(/Project found: “Night Drive \(Deluxe\)”, 4 songs/, 15000), 'once the project has loaded the bar says it was found', await bar());
    const b1 = await bar(); ok(b1.use && b1.found, 'Use this project turns on by itself', b1);
    ok(await dbg() === true, 'after the check the window listens to the page\'s own answers again');
    ok(await uw.evaluate(() => typeof window.tpDesktop === 'undefined' && typeof window.require === 'undefined' && typeof window.process === 'undefined'), 'the Untitled page gets no app bridge, no require and no process');
    await shot('ut-bar-found'); if (SHOTS) await shot('ut-window', uw); desk('ut-screen-found'); await theme('light'); await shot('ut-bar-found-light'); await theme('dark');
    /* links away from Untitled stay out of the window */
    await uw.evaluate(() => { const a = document.createElement('a'); a.href = 'https://evil.example.net/x'; document.body.appendChild(a); a.click(); }); await sleep(600);
    await uw.evaluate(() => { window.open('https://evil.example.net/pop'); }); await sleep(600);
    const op = await app.evaluate(() => global.__opened);
    ok(uw.url().startsWith(ORIGIN) && (await wins()).length === 2, 'a link away from Untitled does not open in the window', await wins());
    ok(op.includes('https://evil.example.net/x') && op.includes('https://evil.example.net/pop'), 'it goes to the browser instead', op);
    await w.click('#utbar-use');
    const P1 = await preview();
    ok(P1.rows.join('|') === '1 intro > Matches Intro|2 Second Song feat. Guest > Matches Second Song|3 Third (v2) > Matches Third|4 Not On This Project > Not in this project', 'the tracklist comes back in Untitled\'s order (by position) and matched', P1.rows);
    ok(P1.title === 'Night Drive (Deluxe)' && P1.artist === 'Sxteen Ways' && P1.url === 'https://untitled.stream/library/project/api1', 'title, artist and the Untitled link', P1);
    ok(P1.cover && !P1.coverErr, 'the cover downloaded with the window\'s session (it needs the check\'s cookie)', P1.coverErr);
    ok((await wins()).length === 1, 'the Untitled window closed after use');
    ok(await ev(id => col(id).tracks.map(t => trk(t).title).join('|'), A) === before, 'nothing changed before Apply');
    ok(P1.apply && !P1.diag, 'Apply is on; no support button when the tracklist was read');
    await shot('ut-preview-dark');
    await theme('light'); await shot('ut-preview-light'); await theme('dark');
    await w.click('#ut-apply'); await sleep(900);
    const a1 = await ev(id => { const c = col(id); return { order: c.tracks.map(t => trk(t).title).join('|'), source: c.source, cover: !!c.cover }; }, A);
    ok(a1.order === 'Intro|Second Song|Third|Bonus One' || a1.order === 'Intro|Second Song|Third|Bonus One', 'Apply puts the songs in Untitled\'s order', a1);
    ok(a1.source === 'https://untitled.stream/library/project/api1' && a1.cover, 'Apply keeps the link and sets the cover', a1);
    ok((await coverRGB(A)).join() === '200,30,30', 'the cover is the one from Untitled', await coverRGB(A));

    /* 2. __NEXT_DATA__ */
    await ev(id => utOpen(id), A); await sleep(300); await look('https://untitled.stream/library/project/next1');
    ok(await waitBar(/Project found: “Blue Hour”, 4 songs/), 'the page\'s own data (__NEXT_DATA__) is recognised', await bar());
    await w.click('#utbar-use'); const P2 = await preview();
    ok(P2.rows.map(r => r.split(' > ')[0]).join('|') === '1 Bonus One|2 Third|3 Intro|4 Second Song' && P2.cover && P2.artist === 'Ana', 'order, artist and the relative cover from __NEXT_DATA__', P2);
    await w.click('#ut-apply'); await sleep(900);
    ok(await ev(id => col(id).tracks.map(t => trk(t).title).join('|'), A) === 'Bonus One|Third|Intro|Second Song' && (await coverRGB(A)).join() === '30,160,40', 'Apply again: new order and cover');

    /* 3. the page's own rows only */
    await ev(id => utOpen(id), A); await sleep(300); await look('https://untitled.stream/library/project/dom1');
    ok(await waitBar(/Project found: “Rough Tape”, 4 songs/), 'rows on the page are recognised when there is no data', await bar());
    await w.click('#utbar-use'); const P3 = await preview();
    ok(P3.rows.map(r => r.split(' > ')[0]).join('|') === '1 Second Song|2 Intro|3 Bonus One|4 Third', 'the rows in page order; the menu and the other projects are left out', P3.rows);
    ok(P3.cover && P3.title === 'Rough Tape', 'the largest square picture is the cover', P3);
    await w.click('#ut-apply'); await sleep(900);
    ok((await coverRGB(A)).join() === '30,60,220', 'the DOM cover is applied', await coverRGB(A));

    /* 4. a title and a cover, no tracklist */
    await ev(id => utOpen(id), A); await sleep(300); await look('https://untitled.stream/library/project/nolist');
    ok(await waitBar(/Found “Loose Tape”\. The track order has not been recognised/), 'title and cover without a tracklist: the bar says so', await bar());
    ok((await bar()).use, '…and Use this project is still on');
    await w.click('#utbar-use'); const P4 = await preview();
    ok(/track order could not be read/.test(P4.msg) && P4.cover && P4.title === 'Loose Tape' && !P4.rows.length, 'the preview shows the cover and title and says the order could not be read', P4);
    ok(P4.diag, 'Save details for support is offered', P4);
    ok(await ev(() => $('#ut-o-order').disabled && /could not be read/.test($('#ut-o-order').closest('label').textContent)), 'the order option is off and says why');
    await shot('ut-preview-nolist');
    await w.click('#modal [data-act="close-modal"]'); await sleep(300);

    /* 5. nothing to read: the error, then Save details for support */
    await ev(id => utOpen(id), A); await sleep(300); await look('https://untitled.stream/library/project/none');
    ok(await waitBar(/No project has been recognised/), 'a page with no project: the bar says so', await bar());
    await sleep(800); await w.click('#utbar-use');
    ok(await waitBar(/No project was found in the Untitled window yet/), 'Use this project explains what to do', await bar());
    const b5 = await bar(); ok(b5.det && (await wins()).length === 2, 'the window stays open and Save details for support appears', b5);
    await shot('ut-bar-failed'); desk('ut-screen-failed');
    await w.click('#utbar-det'); await sleep(1200);
    const files = fs.readdirSync(DL).filter(f => /Untitled details.*\.json$/.test(f)); ok(files.length === 1, 'the support file is in Downloads', files);
    if (files.length) { const txt = fs.readFileSync(path.join(DL, files[0]), 'utf8'), j = JSON.parse(txt);
      ok(!/owner@example\.com|Owner P|u_123|sess-secret|list-secret|token=|sig=|\?/.test(txt), 'no email, name, id, token or query string in it', (m => m && txt.slice(Math.max(0, m.index - 300), m.index + 100))(txt.match(/owner@example\.com|Owner P|u_123|sess-secret|list-secret|token=|sig=|\?/)));
      const urls = j.responses.map(r => r.url); ok(urls.includes(ORIGIN + '/api/v1/me') && urls.includes(ORIGIN + '/api/v1/projects'), 'it lists the JSON answers by address', urls);
      const pr = j.responses.find(r => r.url.endsWith('/api/v1/projects')); ok(pr && pr.keys.projects && pr.keys.projects.of.title === 'string: Other One' && pr.keys.projects.of.cover === 'string' && pr.keys.user.name === 'string', 'titles are kept, other values only as types, the user\'s name left out', pr && pr.keys);
      ok(j.page_candidates && Array.isArray(j.page_candidates.rows) && j.page === ORIGIN + '/library/project/none', 'and the page candidates', j.page_candidates); }
    await w.click('[data-act="ut-cancel"]'); await sleep(500);
    ok((await wins()).length === 1 && await ev(() => !$('#utbar') && UI.modal && UI.modal.kind === 'utmatch'), 'Cancel closes the Untitled window and returns to the dialog');

    /* 6. closing the Untitled window itself */
    await look('https://untitled.stream/library/project/dom1'); await utPage(); await waitBar(/Project found/);
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find(b => b.getParentWindow()).close()); await sleep(800);
    ok(await ev(() => !$('#utbar') && UI.modal && UI.modal.kind === 'utgrid' && /window was closed/.test($('#ug-body').textContent) && !!$('[data-act="ug-retry"]')), 'closing the Untitled window brings the dialog back with a message and Retry (bh-utgrid)');
    await ev(() => { closeModal(); utOpen(UI.ut ? UI.ut.id : A); }); await sleep(300);
    ok(await ev(() => { $('#ut-link').value = 'https://evil.example/library/project/x'; return true; }), 'set a bad link');
    await w.click('#modal [data-act="ut-look"]'); await sleep(300);
    ok(/not an Untitled project link/.test(await ev(() => $('#ut-st').textContent)) && (await wins()).length === 1, 'a link that is not untitled.stream opens nothing');
    const r7 = await w.evaluate(() => tpDesktop.untitled.open('http://untitled.stream/x')); ok(!r7.ok && (await wins()).length === 1, 'the shell refuses a link that is not https untitled.stream too', r7);
    await ev(() => act('close-modal', { dataset: {} }));
  } catch (e) { fails++; console.log('  FAIL threw ' + (e.stack || e)); }
  ok(!errs.length, 'no page errors', errs);
  await app.close(); srv.close(); fs.rmSync(DL, { recursive: true, force: true });
  console.log(`\n${passes} passed, ${fails} failed`); process.exit(fails ? 1 : 0);
})();
