// Artist page and profile window end-to-end test in the real Electron app (bh-artist-desk). The Compass server is stubbed in the page
// (UI.tokTest.json: profiles, follows, posts, /v1/artist, /v1/me/artist and its pictures); the Store's own files (/v1/store, covers,
// CD kits) come from the live server, or from STORE_FILES when set.
// Run (Linux):  xvfb-run -a -s "-screen 0 1600x1000x24" node desktop/test/artist-profile.e2e.js     Build first: cd desktop && node make-page.js
// Env: COMPASS_CFG (an app data folder, used as XDG_CONFIG_HOME; it is copied first, so it is never changed), STORE_FILES (optional
// folder with store.json, artist.json, <release>.cover and <release>.<panel> copies of the live files), SHOTS (screenshots folder,
// optional), ELECTRON, PLAYWRIGHT as in cd-creator.e2e.js.
const path = require('path'), fs = require('fs'), os = require('os');
const { _electron } = require(process.env.PLAYWRIGHT || 'playwright');
const D = path.join(__dirname, '..'), W = D, NET = process.env.STORE_FILES ? path.join(process.env.STORE_FILES, '/') : '', SHOTS = process.env.SHOTS ? path.join(process.env.SHOTS, '/') : '';
const EXE = process.env.ELECTRON || path.join(D, 'node_modules/electron/dist/electron'), API = 'https://compass-tokens.compassmusicplayer.workers.dev';
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'compass-artist-')), CFG = path.join(TMP, 'cfg'), AG = path.join(TMP, '/');
const sleep = ms => new Promise(r => setTimeout(r, ms));
let fails = 0, passes = 0; const ok = (c, what, info) => { if (c) { passes++; console.log('  ok  ' + what); } else { fails++; console.log('  FAIL ' + what + (info !== undefined ? '  ' + JSON.stringify(info).slice(0, 600) : '')); } };
(async () => {
  if (process.env.COMPASS_CFG) { fs.cpSync(process.env.COMPASS_CFG, CFG, { recursive: true, preserveTimestamps: true }); for (const d of fs.readdirSync(CFG)) fs.rmSync(path.join(CFG, d, 'live'), { recursive: true, force: true }); }
  const app = await _electron.launch({ executablePath: EXE, args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', D], cwd: D, env: { ...process.env, ...(process.env.COMPASS_CFG ? { XDG_CONFIG_HOME: CFG } : {}) } });
  const w = await app.firstWindow(); const errs = []; w.on('pageerror', e => errs.push(String(e.stack || e.message).slice(0, 500)));
  w.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|net::ERR/.test(m.text())) errs.push('console: ' + m.text().slice(0, 300)); });
  const local = f => NET && fs.existsSync(NET + f) && fs.statSync(NET + f).size > 100 ? fs.readFileSync(NET + f) : null;
  await w.route(API + '/**', async route => { const p = new URL(route.request().url()).pathname; let m, b;
    if (p === '/v1/store' && (b = local('store.json'))) return route.fulfill({ status: 200, contentType: 'application/json', body: b });
    if ((m = p.match(/^\/v1\/store\/([a-z0-9-]+)\/cover$/)) && (b = local(m[1] + '.cover'))) return route.fulfill({ status: 200, contentType: b[0] === 0x89 ? 'image/png' : 'image/jpeg', body: b });
    if ((m = p.match(/^\/v1\/store\/([a-z0-9-]+)\/cd\/([a-zA-Z]+)$/)) && (b = local(m[1] + '.' + m[2]))) return route.fulfill({ status: 200, contentType: 'image/png', body: b });
    return NET ? route.fulfill({ status: 404, contentType: 'application/json', body: '{"error":"Not found"}' }) : route.continue(); });
  await w.setViewportSize({ width: 1500, height: 900 }); await sleep(6500);
  const ev = (f, a) => w.evaluate(f, a);
  const size = async (wd, ht) => { await w.setViewportSize({ width: wd, height: ht }); await sleep(350); };
  const tone = async t => { await ev(t => { S.prefs.skin = 'dk'; S.prefs.theme = t; applyPrefs(); refresh(); if (UI.modal && UI.modal.kind === 'profile') pfPaint(); }, t); await sleep(500); };
  const shot = async (n, sizes = [[1500, 900]], tones = ['dark']) => { if (!SHOTS) return; fs.mkdirSync(SHOTS, { recursive: true }); for (const t of tones) { await tone(t); for (const [a, b] of sizes) { await size(a, b); await sleep(250); await w.screenshot({ path: SHOTS + n + '-' + a + '-' + t + '.png' }); } } await size(1500, 900); await tone('dark'); };
  const ALL = [[1500, 900], [1100, 700]], BOTH = ['dark', 'light'];
  // pictures to upload, drawn in the page: a wide stage photo (hero), a CD Player background, a header and a face
  for (const [name, wd, ht, kind] of [['hero.jpg', 2400, 1400, 'stage'], ['cdbg.jpg', 1920, 1080, 'rings'], ['banner.jpg', 1800, 600, 'band'], ['avatar.jpg', 600, 600, 'face']])
    fs.writeFileSync(AG + name, Buffer.from(await ev(([wd, ht, kind]) => { const c = document.createElement('canvas'); c.width = wd; c.height = ht; const x = c.getContext('2d'), g = x.createLinearGradient(0, 0, kind === 'band' ? wd : 0, kind === 'band' ? 0 : ht);
      g.addColorStop(0, kind === 'face' ? '#1e2838' : '#14325c'); g.addColorStop(1, kind === 'stage' ? '#3a1630' : '#5a2a40'); x.fillStyle = g; x.fillRect(0, 0, wd, ht);
      if (kind === 'stage') { for (const [cx, col] of [[.2, 'rgba(120,170,255,.35)'], [.5, 'rgba(255,190,120,.35)'], [.8, 'rgba(160,120,255,.35)']]) { x.fillStyle = col; x.beginPath(); x.moveTo(wd * cx - 40, 0); x.lineTo(wd * cx + 40, 0); x.lineTo(wd * cx + 420, ht); x.lineTo(wd * cx - 420, ht); x.fill(); } x.fillStyle = '#050609'; x.beginPath(); x.arc(wd / 2, ht * .5, 70, 0, 7); x.fill(); x.fillRect(wd / 2 - 150, ht * .55, 300, ht); }
      if (kind === 'rings') { x.strokeStyle = 'rgba(255,255,255,.5)'; for (let i = 0; i < 40; i++) { x.beginPath(); x.arc((i * 397) % wd, (i * 211) % ht, 20 + (i * 13) % 120, 0, 7); x.stroke(); } }
      if (kind === 'face') { x.fillStyle = '#dcbea0'; x.beginPath(); x.arc(300, 240, 150, 0, 7); x.fill(); x.fillStyle = '#3c5a8c'; x.beginPath(); x.arc(300, 640, 260, 0, 7); x.fill(); }
      return c.toDataURL('image/jpeg', .88).split(',')[1]; }, [wd, ht, kind]), 'base64'));
  try {
    const ART = NET && local('artist.json') ? JSON.parse(local('artist.json')) : await ev(async () => (await fetch(STORE_API + '/v1/artist/sxteenways')).json());
    // ---------- the stand-in Compass server ----------
    await ev(ART => { const now = Date.now(), YEAR = 365 * 864e5;
      const me = { uid: 'u9', handle: 'idris', name: 'Idris', bio: 'Listening to everything.', location: 'Atlanta', website: 'https://idris.example.com', joined: Date.UTC(2026, 9, 2), roles: ['listener'], avatar: null, banner: null, verified: false, counts: { followers: 12, following: 3, releases: 0, collection: 2 }, artist: '', artist_on: false, artist_next: null, skin: 'dk', tone: null };
      const sx = { uid: 'a1', handle: 'sxteenways', name: 'sxteen ways', bio: 'Rapper and producer from the east side.\nMovie out now.', location: 'Detroit, MI', website: 'https://sxteenways.com', joined: Date.UTC(2026, 7, 1), roles: ['artist', 'producer'], avatar: null, banner: null, verified: true, counts: { followers: 1288, following: 41, releases: 2, collection: 4 }, artist: 'sxteen ways', artist_on: true, artist_next: null };
      const art = { artist_on: true, artist: 'sxteen ways', artist_next: null, page: JSON.parse(JSON.stringify(ART.page)), hero: null, cdbg: null };
      const follows = new Set(), calls = [];
      const artI = { artist_on: false, artist: '', artist_next: null, page: JSON.parse(JSON.stringify(ART.page)), hero: null, cdbg: null };
      window.__srv = { me, sx, art, artI, follows, calls, as: 'idris', posts404: true };
      const ok = d => ({ ok: true, data: d }), bad = e => ({ ok: false, error: e });
      const meRow = () => __srv.as === 'sxteenways' ? sx : me;
      const artistPage = () => { const a = __srv.art, rel = ART.releases, by = Object.fromEntries(rel.map(r => [r.id, r]));
        let top = (a.page.top || []).filter(t => by[t.r] && by[t.r].songs.includes(t.s)).map(t => ({ release: t.r, song: t.s, title: t.s.replace(/\.[^.]+$/, '').replace(/^\d+\s*/, ''), album: by[t.r].title, cover: by[t.r].cover, year: 2026 })); if (!top.length) top = ART.top;
        return { ...ART, name: a.artist_on ? a.artist : ART.name, verified: true, self: __srv.as === 'sxteenways', hero: a.hero, cdbgImage: a.cdbg, page: JSON.parse(JSON.stringify(a.page)), bio: sx.bio, location: sx.location, website: sx.website, avatar: __srv.avatar || null,
          following: follows.has('sxteenways') ? 'ok' : null, followers: 1288 + (follows.has('sxteenways') ? 1 : 0), latest: (a.page.featured && by[a.page.featured]) || ART.latest, top }; };
      UI.tokTest = { json: async (m, p, b) => { calls.push([m, p, b ? Object.keys(b).join('+') : '']); await new Promise(r => setTimeout(r, 30)); let x;
        if (p === '/v1/me/profile' && m === 'GET') return ok({ profile: { ...meRow() } });
        if (p === '/v1/me/profile' && m === 'PUT') { const R = meRow(); if (b.website && !/^https:\/\//.test(b.website) && /\s/.test(b.website)) return bad("Website isn't a valid address"); for (const k of ['name', 'bio', 'location', 'website', 'roles', 'skin', 'tone']) if (k in b) R[k] = k === 'website' && b[k] && !/^https:/.test(b[k]) ? 'https://' + b[k] : b[k]; return ok({ ok: true, profile: { ...R } }); }
        if (p === '/v1/me/handle') { meRow().handle = b.handle; return ok({ ok: true, profile: { ...meRow() } }); }
        if (p === '/v1/me/avatar') { meRow().avatar = b.data; __srv.avatarLen = b.data.length; return ok({ ok: true, avatar: b.data }); }
        if (p === '/v1/me/banner') { if (m === 'DELETE') { meRow().banner = null; return ok({ ok: true, banner: null }); } __srv.bannerHead = b.data.slice(0, 23); __srv.bannerLen = b.data.length; const im = new Image(); im.src = b.data; await im.decode(); __srv.bannerSize = [im.naturalWidth, im.naturalHeight]; meRow().banner = b.data; return ok({ ok: true, banner: b.data }); }
        if ((x = p.match(/^\/v1\/u\/([a-z0-9_.]+)\/posts/))) { if (x[1] === 'fan1') return ok({ posts: [{ id: 'p1', text: 'First listen of Movie tonight. Track 2 is the one.', created: now - 3600e3, likes: 14, replies: 2 }, { id: 'p2', text: 'Anyone else waiting on the CD?', created: now - 86400e3 * 3, likes: 3 }], next: null }); return bad('Not found'); }
        if ((x = p.match(/^\/v1\/u\/([a-z0-9_.]+)$/))) { const h = x[1];
          if (h === 'fan1') return ok({ profile: { handle: 'fan1', name: 'Jordan Fan', bio: 'Collector. CDs only.', avatar: null, banner: null, verified: false, private: false, counts: { followers: 88, following: 140, releases: 0, collection: 3 }, location: 'Chicago', website: '', joined: Date.UTC(2026, 10, 1), roles: ['listener'], artist: '', artist_on: false, releases: [], collection: [{ release: 'sxteen-ways-movie', title: 'Movie', artist: 'sxteen ways', cover: '/v1/store/sxteen-ways-movie/cover', no: 12, size: null }, { release: 'sxteen-ways-big-hater', title: 'BIG HATER', artist: 'sxteen ways', cover: '/v1/store/sxteen-ways-big-hater/cover', no: 3 }], me: false, followsYou: true, following: follows.has('fan1') ? 'ok' : null, blocked: false } });
          if (h === 'sxteenways') return ok({ profile: { ...sx, counts: { ...sx.counts, followers: sx.counts.followers + (follows.has('sxteenways') ? 1 : 0) }, artist_on: __srv.art.artist_on, artist: __srv.art.artist, releases: ART.releases.map(r => ({ id: r.id, title: r.title, artist: r.artist, cover: '/v1/store/' + r.id + '/cover', free: r.free, price: r.price, created: r.created })), collection: [], me: __srv.as === 'sxteenways', following: follows.has('sxteenways') ? 'ok' : null } });
          if (h === 'idris') return ok({ profile: { ...me, releases: [], collection: [], me: true } });
          return bad('No such profile'); }
        if ((x = p.match(/^\/v1\/follow\/([a-z0-9_.]+)$/))) { if (m === 'POST') follows.add(x[1]); else follows.delete(x[1]); return ok({ ok: true, following: m === 'POST' ? 'ok' : null }); }
        if ((x = p.match(/^\/v1\/artist\/([a-z0-9_.]+)$/))) return x[1] === 'sxteenways' ? ok(artistPage()) : bad('No such artist');
        if (p === '/v1/me/artist') { const a = __srv.as === 'sxteenways' ? __srv.art : __srv.artI; if (m === 'GET') return ok({ ...a, page: JSON.parse(JSON.stringify(a.page)) });
          if ('artist' in b && b.artist !== a.artist) { if (a.artist_next) return bad(`You can change your artist name once a year. Next change: ${new Date(a.artist_next).toISOString().slice(0, 10)}. To change it sooner, contact support.`); a.artist_next = now + YEAR; a.artist = b.artist; }
          if (b.artist_on === true && !a.artist) return bad('Give your artist profile an artist name first'); if ('artist_on' in b) a.artist_on = b.artist_on;
          if (b.page) { if (b.page.accent && !/^#[0-9a-f]{6}$/i.test(b.page.accent)) return bad('Accent must be a colour like #78bcff'); a.page = { ...a.page, ...JSON.parse(JSON.stringify(b.page)) }; __srv.lastPage = b.page; }
          const R = meRow(); R.artist_on = a.artist_on; R.artist = a.artist; R.artist_next = a.artist_next; return ok({ ok: true, ...a, page: JSON.parse(JSON.stringify(a.page)) }); }
        if ((x = p.match(/^\/v1\/me\/artist\/(hero|cdbg)$/))) { if (m === 'DELETE') { __srv.art[x[1]] = null; return ok({ ok: true, url: null }); } __srv[x[1] + 'Head'] = b.data.slice(0, 23); __srv[x[1] + 'Len'] = b.data.length; __srv.art[x[1]] = b.data; return ok({ ok: true, url: b.data }); }
        return bad('no route ' + m + ' ' + p); } };
      UI.acct = { available: true, signedIn: true, uid: 'u9', name: 'Idris', email: 'x@example.com' }; UI.acctProfile = null; }, ART);
    await ev(() => profSync()); await tone('dark');
    // the library owns Movie (a claimed copy) and not BIG HATER; a library without Movie gets a stand-in copy with three of its songs
    await ev(() => { if (S.cols.some(c => c.srvTok && c.srvTok.rel === 'sxteen-ways-movie' && colTracks(c).length)) return; const base = S.tracks.find(t => srcs[t.ver] || srcs[t.id]); if (!base) return;
      const mk = title => { const t = JSON.parse(JSON.stringify(base)); t.id = uid(); t.title = title; t.artist = 'sxteen ways'; t.ver = t.id; t.versions = (base.versions || []).filter(v => v.id === base.ver).map(v => ({ ...v, id: t.id })); srcs[t.id] = srcs[base.ver] || srcs[base.id]; S.tracks.push(t); return t.id; };
      S.cols.push({ ...newProject('Movie'), id: 'own-mv', artists: ['sxteen ways'], type: 'album', mine: true, tracks: ['Movie Intro', 'Bring It Back', 'The Real Is Back'].map(mk), srvTok: { rel: 'sxteen-ways-movie', id: 'tok1', no: 7, sealed: false } }); });
    ok(await ev(() => UI.acctProfile.username) === 'idris', 'signed in as @idris (stand-in server)');

    console.log('Store links');
    await ev(() => { UI.srv = null; UI.srvAt = 0; act('nav', { dataset: { view: 'store' } }); }); await sleep(1500);
    await w.click('.scard[data-id="sxteen-ways-movie"]'); await sleep(1200);
    ok(await ev(() => $('.srv-by').dataset.id === 'sxteenways' && $('.srv-crumbs [data-act="srv-artist"]').dataset.id === 'sxteenways'), 'the album page "by" link and crumbs carry the linked handle');
    await w.click('.srv-by'); await sleep(900);
    ok(await ev(() => !!(UI.ag && UI.ag.h === 'sxteenways' && $('.ag-hero'))), 'the album page "by" link opens the artist page');
    ok(await ev(() => $('.ag-name').textContent.trim()) === 'sxteen ways', 'the name is large and centred', await ev(() => $('.ag-name') && $('.ag-name').textContent));
    ok(await ev(() => $('.ag-hero').classList.contains('fb')), 'no hero picture: the latest cover, blurred, stands in');
    ok(await ev(() => [...$$('.ag-ctl .btn')].map(b => b.dataset.act).join()) === 'ag-cd,ag-play,ag-follow', 'CD Player, Play, Follow in that order');
    ok(await ev(() => $$('.ag-song').length) === 5 && await ev(() => !!$('.ag-lcard') && $$('.ag-albs .scard').length === 2 && !!$('.ag-about')), 'latest release, 5 top songs, 2 albums and About');
    ok(await ev(() => $$('.ag-song')[0].querySelector('.ag-st small').textContent) === 'Movie · 2026', 'a top song shows album · year', await ev(() => $$('.ag-song')[0].querySelector('.ag-st small').textContent));
    await sleep(800); await shot('artist-nohero', ALL, BOTH);
    await ev(() => { $('#main').scrollTop = 2000; }); await sleep(400); if (SHOTS) await w.screenshot({ path: SHOTS + 'artist-nohero-bottom-1500-dark.png' }); await ev(() => { $('#main').scrollTop = 0; });
    // album page "by" link and crumbs go to the artist page; back returns to the album
    await w.click('.ag-albs .scard >> nth=1'); await sleep(1200);
    ok(await ev(() => UI.srvOpen === 'sxteen-ways-movie' && !!$('.srv-by')), 'an album card opens the Store album');
    ok(await ev(() => $('.srv-by').dataset.id === 'sxteenways' && $('.srv-crumbs [data-act="srv-artist"]').dataset.id === 'sxteenways'), 'the album page "by" link and crumbs carry the handle');
    await w.keyboard.press('Escape'); await sleep(700);
    ok(await ev(() => !UI.srvOpen && !!$('.ag-hero')), 'Escape on that album goes back to the artist page');
    await ev(() => { act('ag-rel', { dataset: { id: 'sxteen-ways-big-hater' } }); }); await sleep(900); await w.click('.srv-by'); await sleep(900);
    ok(await ev(() => !!$('.ag-hero') && UI.ag.back && UI.ag.back.srvOpen === 'sxteen-ways-movie'), 'the "by" link opens the same artist screen (its Back still goes where it came from)');
    await w.click('.ag-back'); await sleep(700); ok(await ev(() => S.view === 'store' && !UI.ag && UI.srvOpen === 'sxteen-ways-movie'), 'Back goes back to the album it was opened from', await ev(() => [S.view, !!UI.ag, UI.srvOpen]));
    await w.click('.srv-crumbs [data-act="srv-artist"]'); await sleep(800); ok(await ev(() => !!$('.ag-hero')), 'the crumbs open the artist page too');
    await w.click('.ag-back'); await sleep(500); await ev(() => act('srv-back', { dataset: {} })); await sleep(400);
    // an unlinked artist keeps the name view
    ok(await ev(() => { UI.srv = [...UI.srv, { id: 'other-x', title: 'Side', artist: 'Nobody Linked', artist_user: null, cover: null, songs: [], free: true }]; act('srv-artist', { dataset: { k: 'Nobody Linked' } }); return !UI.ag && UI.srvArtist === 'Nobody Linked' && !!$('.srv-ah'); }), 'an unlinked artist keeps the name-based artist view');
    await ev(() => { UI.srv = UI.srv.filter(r => r.id !== 'other-x'); act('srv-back', { dataset: {} }); });

    console.log('Follow');
    await ev(() => artOpen('sxteenways')); await sleep(900);
    await w.click('[data-act="ag-follow"]'); await sleep(500);
    ok(await ev(() => __srv.follows.has('sxteenways') && UI.ag.d.following === 'ok' && $('[data-act="ag-follow"]').getAttribute('aria-pressed') === 'true'), 'Follow: POST /v1/follow/sxteenways, the button shows Following');
    ok(await ev(() => /1,?289|1\.3K/.test($('.ag-sub').textContent)), 'the follower count goes up', await ev(() => $('.ag-sub').textContent));
    ok(await ev(() => isFollowing('sxteen ways')), 'the Store\'s own Follow buttons agree');
    await shot('artist-following', [[1500, 900]]);
    await w.click('[data-act="ag-follow"]'); await sleep(500);
    ok(await ev(() => UI.modal && UI.modal.kind === 'confirm' && /Unfollow @sxteenways\?/.test($('#modal').textContent) && __srv.follows.has('sxteenways')), 'Unfollow asks first (bh-social2)');
    await w.click('#modal [data-act="confirm-ok"]'); await sleep(500);
    ok(await ev(() => !__srv.follows.has('sxteenways') && !UI.ag.d.following && !isFollowing('sxteen ways')), 'Unfollow: DELETE, back to Follow');

    console.log('Top songs and Play: albums you don\'t own');
    await w.click('.ag-song >> nth=1'); await sleep(900);
    ok(await ev(() => UI.srvOpen === 'sxteen-ways-big-hater'), 'a song from an album you don\'t own opens that album in the Store to get it', await ev(() => UI.srvOpen));
    await ev(() => act('srv-back', { dataset: {} })); await sleep(500);
    ok(await ev(() => !!$('.ag-hero')), 'back on the artist page');
    await w.click('[data-act="ag-more"] >> nth=1'); await sleep(300);
    ok(await ev(() => !!$('#ctx') && [...$$('#ctx .ctx-i')].map(b => b.dataset.act).join()) === 'ag-rel,ag-rel', 'the ⋯ menu offers Get the album and Open the album', await ev(() => $('#ctx') && $('#ctx').textContent));
    await ev(() => closeCtx()); await sleep(200);
    await w.click('[data-act="ag-more"] >> nth=0'); await sleep(300);
    ok(await ev(() => [...$$('#ctx .ctx-i')].map(b => b.dataset.act).join()) === 'ag-song,ag-rel,col', 'an owned song\'s ⋯ menu: Play, Open the album, Go to the album in your library', await ev(() => $('#ctx') && $('#ctx').textContent));
    await ev(() => closeCtx()); await sleep(200);
    await ev(() => { const c = S.cols.find(c => c.srvTok && c.srvTok.rel === 'sxteen-ways-movie'); c.srvTok.rel = 'hidden-for-test'; act('ag-play', { dataset: {} }); c.srvTok.rel = 'sxteen-ways-movie'; }); await sleep(900);
    ok(await ev(() => UI.srvOpen === 'sxteen-ways-movie'), 'Play with nothing owned opens the album of the first top song to get it', await ev(() => UI.srvOpen));
    await ev(() => act('srv-back', { dataset: {} })); await sleep(500);

    console.log('CD Player (only this artist\'s CDs)');
    await w.click('[data-act="ag-cd"]'); await sleep(2500);
    ok(await ev(() => UI.ag.cd && !!$('.agcd') && !!$('#sp-3d')), 'the CD Player button opens the artist\'s CD Player');
    ok(await ev(() => $$('.agcd-strip button').length) === 2 && await ev(() => $('.agcd-info small').textContent) === 'DISC 01 / 02', 'only their 2 CDs (releases with a CD design)');
    ok(await ev(() => !!($('#sp-3d canvas') || $('#sp-3d img'))), 'the 3D case is on the stage');
    await sleep(2500); ok(await ev(() => !!(UI.srvTmp && UI.srvTmp.kitDone)), 'the release\'s own CD design is loaded', await ev(() => UI.srvTmp && { kit: UI.srvTmp.kitDone, l: UI.srvTmp.kitLoading }));
    ok(await ev(() => /linear-gradient/.test($('.agcd').style.background)), 'the default background is their gradient', await ev(() => $('.agcd').getAttribute('style')));
    await shot('cdplayer-gradient', ALL, BOTH);
    await w.click('[data-act="ag-cdstep"][data-k="1"]'); await sleep(2500);
    ok(await ev(() => $('.agcd-info small').textContent === 'DISC 02 / 02' && $('.agcd-info h2').textContent === 'Movie'), 'the arrow goes to the next CD', await ev(() => $('.agcd-info h2').textContent));
    // colour background
    await ev(async () => { __srv.art.page.cdbg = { kind: 'color', color: '#7a1020', color2: '#06080c' }; await artLoad('sxteenways'); renderMain(); }); await sleep(2500);
    ok(await ev(() => /rgb\(122, 16, 32\)/.test($('.agcd').style.background)), 'a colour background', await ev(() => $('.agcd').style.background));
    await shot('cdplayer-color', [[1500, 900]]);
    await ev(async () => { __srv.art.page.cdbg = { kind: 'color', color: '#e9eef4', color2: '#06080c' }; await artLoad('sxteenways'); renderMain(); }); await sleep(2000);
    ok(await ev(() => $('.agcd').classList.contains('lt')), 'a light colour switches the text to dark');
    await shot('cdplayer-lightcolor', [[1100, 700]]);
    // picture background
    const cdbg = 'data:image/jpeg;base64,' + fs.readFileSync(AG + 'cdbg.jpg').toString('base64');
    await ev(async u => { __srv.art.page.cdbg = { kind: 'image', color: '#0f131a', color2: '#06080c' }; __srv.art.cdbg = u; await artLoad('sxteenways'); renderMain(); }, cdbg); await sleep(2500);
    ok(await ev(() => /url\(/.test($('.agcd').style.background)), 'a picture background');
    await shot('cdplayer-image', [[1500, 900]]);
    await ev(async () => { __srv.art.cdbg = null; await artLoad('sxteenways'); renderMain(); }); await sleep(800);
    ok(await ev(() => /linear-gradient\(165deg/.test($('.agcd').style.background)), 'picture chosen but none uploaded: the gradient shows');
    await ev(async () => { __srv.art.page.cdbg = { kind: 'gradient', color: '#0f131a', color2: '#06080c' }; await artLoad('sxteenways'); });
    await w.keyboard.press('Escape'); await sleep(600);
    ok(await ev(() => !UI.ag.cd && !!$('.ag-hero') && !$('#sp-3d')), 'Escape leaves the CD Player for the artist page');

    console.log('Owning an album: Play plays the top songs');
    const owned = await ev(() => agTopIds(UI.ag.d));
    ok(owned.length === 3, 'the 3 Movie top songs map to tracks in your copy', owned);
    ok(await ev(() => $$('.ag-song.locked').length) === 2, 'songs from Movie are playable; BIG HATER songs say Get', await ev(() => $$('.ag-song.locked').length));
    await w.click('[data-act="ag-play"]'); await sleep(1200);
    ok(await ev(ids => S.cur === ids[0] && S.queue && ids.every(i => S.queue.includes(i)), owned), 'Play plays the top songs you own, in order', await ev(() => [S.cur, S.queue && S.queue.length]));
    ok(await ev(() => $('.ag-song.on .ag-st b') && $('.ag-song.on .ag-st b').textContent) === 'Movie Intro', 'the playing song is marked');
    await w.click('.ag-song >> nth=2'); await sleep(800);
    ok(await ev(ids => S.cur === ids[1], owned), 'clicking a top song plays it', await ev(() => S.cur));
    ok(await ev(() => !!$('.ag-play') && /Pause/.test($('.ag-play').getAttribute('aria-label'))), 'Play turns into Pause while they play');
    await shot('artist-playing', [[1500, 900]]);
    await w.click('[data-act="ag-play"]'); await sleep(400); ok(await ev(() => !S.playing), 'and pauses');

    console.log('Someone else\'s profile');
    await ev(() => openProfile('fan1')); await sleep(900);
    ok(await ev(() => $('.pfx-nm').textContent.trim() === 'Jordan Fan' && /@fan1/.test($('.pfx-hd').textContent) && /Follows you/.test($('.pfx-hd').textContent)), 'name, @handle, Follows you');
    ok(await ev(() => $$('.pfx-post').length) === 2, 'their posts from GET /v1/u/fan1/posts');
    ok(await ev(() => /140\s*Following/.test($('.pfx-cnt').textContent) && /88\s*Followers/.test($('.pfx-cnt').textContent)), 'Following and Followers counts', await ev(() => $('.pfx-cnt').textContent));
    await shot('profile-other', ALL, BOTH);
    await w.click('[data-act="pfx-follow"]'); await sleep(500);
    ok(await ev(() => __srv.follows.has('fan1') && /Following/.test($('[data-act="pfx-follow"]').textContent) && /89\s*Followers/.test($('.pfx-cnt').textContent)), 'Follow from their profile');
    await w.click('[data-act="pfx-follow"]'); await sleep(500); ok(await ev(() => UI.modal && UI.modal.kind === 'confirm' && __srv.follows.has('fan1')), 'unfollowing asks first (bh-social2)');
    await w.click('#modal [data-act="confirm-ok"]'); await sleep(700); ok(await ev(() => UI.modal && UI.modal.kind === 'profile' && !__srv.follows.has('fan1') && /Follow/.test($('[data-act="pfx-follow"]').textContent)), 'and unfollow (the profile window comes back)');
    await w.click('[data-act="pfx-tab"][data-k="collection"]'); await sleep(500);
    ok(await ev(() => $$('.pfx-gi').length) === 2, 'their Collection: a square grid of albums');
    await shot('profile-other-collection', [[1500, 900]]);
    await ev(() => closeModal());

    console.log('Your profile');
    await ev(() => act('ap-profile', { dataset: {} })); await sleep(900);
    ok(await ev(() => UI.modal && UI.modal.kind === 'profile' && $('#modal').classList.contains('pfm') && !!$('.pfx-ban') && !!$('.pfx-av')), 'the profile window: header picture and round picture over it');
    ok(await ev(() => !!$('.pfx-empty') && /No posts yet/.test($('.pfx-tab').textContent)), 'Posts: the route is not live yet (404): a friendly empty state', await ev(() => $('.pfx-tab').textContent));
    ok(await ev(() => /Joined/.test($('.pfx-meta').textContent) && /Atlanta/.test($('.pfx-meta').textContent) && /idris\.example\.com/.test($('.pfx-meta').textContent)), 'location, website, joined');
    ok(/^posts,replies,media,(songs,)?likes,followers,following,friends,collection,artist$/.test(await ev(() => [...$$('.pfx-tabs button')].map(b => b.dataset.k).join())), 'tabs: Posts, Replies, Media, (Songs,) Likes, Followers, Following, Friends, Collection, Artist profile (no Releases without any; bh-social-x)', await ev(() => [...$$('.pfx-tabs button')].map(b => b.dataset.k).join()));
    await shot('profile-own', ALL, BOTH);
    await w.click('[data-act="pfx-tab"][data-k="collection"]'); await sleep(400);
    await shot('profile-own-collection', [[1100, 700]]);
    // Edit profile
    await w.click('.pfx-r1 [data-act="pfx-edit"]'); await sleep(400);
    ok(await ev(() => !!$('.pfe') && $('#pfe-name').value === 'Idris'), 'Edit profile opens a sheet with your details');
    await w.fill('#pfe-name', 'Idris Q'); await w.fill('#pfe-bio', 'Listening to everything.\nCDs on the shelf.'); await w.fill('#pfe-loc', 'Atlanta, GA'); await w.fill('#pfe-web', 'idrisq.example.com');
    await w.locator('.pfe-roles input[value="producer"]').check({ force: true });
    await shot('profile-edit', [[1500, 900], [1100, 700]], BOTH);
    const [fc] = await Promise.all([w.waitForEvent('filechooser', { timeout: 5000 }).catch(() => null), w.click('[data-act="pfx-banner"]')]);
    ok(!!fc, 'Change header opens the file picker'); if (fc) await fc.setFiles(AG + 'banner.jpg'); await sleep(800); ok(await ev(() => !!document.querySelector('.pcrop-fr:not(.round)')), 'the header picture can be sized first (3:1 frame)'); await w.click('.pcrop-ok'); await sleep(1500);
    ok(await ev(() => __srv.bannerHead === 'data:image/webp;base64,' && __srv.bannerSize && __srv.bannerSize[0] === 1500 && __srv.bannerSize[1] === 500), 'the header goes up as a 1500 × 500 WebP (POST /v1/me/banner)', await ev(() => [__srv.bannerHead, __srv.bannerSize, __srv.bannerLen]));
    ok(await ev(() => !!$('.pfe') && $('#pfe-name').value === 'Idris Q'), 'the sheet keeps what you typed while the header uploads', await ev(() => $('#pfe-name') && $('#pfe-name').value));
    const [fc2] = await Promise.all([w.waitForEvent('filechooser', { timeout: 5000 }).catch(() => null), w.click('.pfe [data-act="acct-pic"]')]);
    if (fc2) await fc2.setFiles(AG + 'avatar.jpg'); await sleep(800); ok(await ev(() => !!document.querySelector('.pcrop-fr.round')), 'the profile picture can be sized first (round guide)'); await w.click('.pcrop-ok'); await sleep(1500);
    ok(await ev(() => /^data:image\/webp/.test(__srv.me.avatar || '') && /^data:image\/webp/.test(UI.acctProfile.avatar)), 'the picture goes up (POST /v1/me/avatar)', await ev(() => (__srv.me.avatar || '').slice(0, 30)));
    await w.click('[data-act="pfx-save"]'); await sleep(700);
    ok(await ev(() => __srv.me.name === 'Idris Q' && __srv.me.location === 'Atlanta, GA' && __srv.me.roles.join() === 'listener,producer' && /CDs on the shelf/.test(__srv.me.bio)), 'Save: PUT /v1/me/profile with name, bio, location, website, roles', await ev(() => __srv.me));
    ok(await ev(() => !$('.pfe') && $('.pfx-nm').textContent.trim() === 'Idris Q' && /Producer/.test($('.pfx-roles').textContent) && /idrisq\.example\.com/.test($('.pfx-meta').textContent)), 'the profile shows the new details');
    ok(await ev(() => /url\(/.test($('.pfx-ban').style.backgroundImage) && /url\(/.test($('.pfx-av').style.backgroundImage)), 'header and picture show');
    await shot('profile-own-edited', ALL, BOTH);
    // Artist profile: off -> on (needs a name), the yearly rule, editor
    await w.click('[data-act="pfx-tab"][data-k="artist"]'); await sleep(700);
    ok(await ev(() => !!$('.pfa-on') && !!$('#pfa-name')), 'Artist profile tab: switch it on, with an artist name');
    await w.fill('#pfa-name', ''); await w.click('[data-act="pfa-on"]'); await sleep(300);
    ok(await ev(() => /name first/.test($('#pfa-err').textContent)), 'it needs a name', await ev(() => $('#pfa-err').textContent));
    await shot('artist-off', [[1500, 900], [1100, 700]], BOTH);
    await w.fill('#pfa-name', 'Idris Q'); await w.click('[data-act="pfa-on"]'); await sleep(900);
    ok(await ev(() => __srv.artI.artist_on === true && __srv.artI.artist === 'Idris Q' && !!$('.pfa-head') && /You can change it again on/.test($('.pfa-note').textContent)), 'Switch on with a name: PUT /v1/me/artist {artist_on, artist}; the first name starts the year', await ev(() => [__srv.artI, $('.pfa-note') && $('.pfa-note').textContent]));
    ok(await ev(() => UI.acctProfile.artist_on && /Idris Q/.test($('.pfx-roles').textContent)), 'the profile shows the artist profile chip');
    await shot('artist-on-new', [[1500, 900]]);
  } catch (e) { fails++; console.log('  FAIL threw ' + (e.stack || e.message)); if (SHOTS) await w.screenshot({ path: SHOTS + 'error.png' }).catch(() => { }); }
  // phase 2 in a second script part: as the artist
  try {
    console.log('As the artist (@sxteenways)');
    await ev(async () => { closeModal(); __srv.as = 'sxteenways'; __srv.art.artist_next = Date.UTC(2027, 7, 20); await profSync(); }); await sleep(300);
    ok(await ev(() => UI.acctProfile.username === 'sxteenways' && UI.acctProfile.artist_on), 'signed in as the artist');
    await ev(() => openProfile(null, 'artist')); await sleep(1200);
    ok(await ev(() => !!$('.pfa') && $$('.pfa-ts').length === 25), 'the artist page editor lists the songs of the linked releases', await ev(() => $$('.pfa-ts').length));
    ok(await ev(() => /You can change it again on/.test($('.pfa-note').textContent) && /2027/.test($('.pfa-note').textContent)), 'artist_next shows as "You can change it again on <date>"', await ev(() => $('.pfa-note').textContent));
    ok(/^posts,replies,media,(songs,)?likes,followers,following,friends,collection,releases,artist$/.test(await ev(() => [...$$('.pfx-tabs button')].map(b => b.dataset.k).join())), 'with releases there is a Releases tab (and Followers, Following, Friends: bh-social2; Replies, Media, Songs, Likes: bh-social-x)', await ev(() => [...$$('.pfx-tabs button')].map(b => b.dataset.k).join()));
    await w.fill('#pfa-name', 'Sixteen Ways'); await w.click('[data-act="pfa-name"]'); await sleep(500);
    ok(await ev(() => /once a year/.test($('#pfa-err').textContent) && /2027-08-20/.test($('#pfa-err').textContent)), 'a second name change in the year: the server\'s refusal shows', await ev(() => $('#pfa-err').textContent));
    await shot('artist-editor', ALL, BOTH);
    // hero upload + focus slider
    const [fc] = await Promise.all([w.waitForEvent('filechooser', { timeout: 5000 }).catch(() => null), w.click('[data-act="pfa-pic"][data-k="hero"]')]);
    if (fc) await fc.setFiles(AG + 'hero.jpg'); await sleep(800); ok(await ev(() => { const f = document.querySelector('.pcrop-fr'); return !!f && Math.abs(f.offsetWidth / f.offsetHeight - 2400 / 900) < .02; }), 'the hero picture can be sized first (8:3 frame)'); await w.click('.pcrop-ok'); await sleep(1800);
    ok(await ev(() => __srv.heroHead === 'data:image/webp;base64,' && !!__srv.art.hero), 'the hero picture goes up as JSON (PUT /v1/me/artist/hero {data})', await ev(() => [__srv.heroHead, __srv.heroLen]));
    ok(await ev(() => /url\(/.test($('#pfa-hprev').style.backgroundImage) && !$('#pfa-pos').disabled), 'the preview shows it and the focus slider is on');
    await ev(() => { const r = $('#pfa-pos'); r.value = '72'; r.dispatchEvent(new Event('input', { bubbles: true })); }); await sleep(200);
    ok(await ev(() => /72%/.test($('#pfa-hprev').style.backgroundPosition)), 'the vertical focus slider moves the preview', await ev(() => $('#pfa-hprev').style.backgroundPosition));
    await w.fill('#pfa-tag', 'Movie out now. BIG HATER on CD.');
    await w.locator('#pfa-accon').check({ force: true }); await ev(() => { const c = $('#pfa-acc'); c.value = '#ff8a3d'; c.dispatchEvent(new Event('input', { bubbles: true })); });
    await w.selectOption('#pfa-feat', 'sxteen-ways-movie');
    for (const s of ['02 One More Day', '01 TALK INTRO', '02 Bring It Back']) { const l = w.locator('.pfa-ts', { hasText: s.replace(/^\d+ /, '') }).first(); if (await l.count()) await l.locator('input').check(); await sleep(120); }
    await w.locator('[data-pfsec="about"]').uncheck({ force: true });
    await w.click('[data-act="pfa-bgkind"][data-k="color"]'); await sleep(200);
    await ev(() => { const c = $('#pfa-c1'); c.value = '#203a5c'; c.dispatchEvent(new Event('input', { bubbles: true })); });
    ok(await ev(() => $('#pfa-tag').value === 'Movie out now. BIG HATER on CD.' && /72%/.test($('#pfa-hprev').style.backgroundPosition)), 'switching the background kind keeps what you typed');
    await w.click('[data-act="pfa-save"]'); await sleep(900);
    const pg = await ev(() => __srv.lastPage);
    ok(pg && pg.tagline === 'Movie out now. BIG HATER on CD.' && pg.accent === '#ff8a3d' && pg.heroPos === 72 && pg.featured === 'sxteen-ways-movie' && pg.sections.about === false && pg.cdbg.kind === 'color' && pg.cdbg.color === '#203a5c' && pg.top.length >= 2, 'Save artist page: PUT /v1/me/artist {page}', pg);
    await shot('artist-editor-saved', [[1500, 900]]);
    await w.click('[data-act="pfa-view"]'); await sleep(1500);
    ok(await ev(() => !UI.modal && !!$('.ag-hero.pic') && /72%/.test($('.ag-img').style.backgroundPosition)), 'View artist page: the hero picture at the chosen focus', await ev(() => $('.ag-img') && $('.ag-img').style.backgroundPosition));
    ok(await ev(() => $('.ag-tag').textContent === 'Movie out now. BIG HATER on CD.' && !$('.ag-about') && /Featured release/.test($('.ag-latest .ag-h').textContent)), 'tagline, featured release, About hidden');
    ok(await ev(() => !!$('[data-act="ag-edit"]') && !$('[data-act="ag-follow"]')), 'your own artist page has Edit page instead of Follow');
    ok(await ev(() => getComputedStyle($('.ag')).getPropertyValue('--agc').trim()) === '#ff8a3d', 'the accent colour');
    await shot('artist-hero', ALL, BOTH);
    await w.click('.ag-back'); await sleep(900);
    ok(await ev(() => UI.modal && UI.modal.kind === 'profile'), 'Back returns to the profile window');
    // switch off and on again
    await w.click('[data-act="pfa-off"]'); await sleep(500); await w.click('#modal [data-act="confirm-ok"]'); await sleep(900);
    ok(await ev(() => __srv.art.artist_on === false && !!$('.pfa-on')), 'Switch off (after asking)', await ev(() => [__srv.art.artist_on, UI.modal && UI.modal.kind]));
    await w.click('[data-act="pfa-on"]'); await sleep(900);
    ok(await ev(() => __srv.art.artist_on === true && !!$('.pfa-head')), 'and on again (the name is kept)');
    await ev(() => closeModal());
  } catch (e) { fails++; console.log('  FAIL threw ' + (e.stack || e.message)); if (SHOTS) await w.screenshot({ path: SHOTS + 'error2.png' }).catch(() => { }); }
  console.log(`\n${passes} passing, ${fails} failing`); console.log('errors', JSON.stringify(errs));
  await app.close(); fs.rmSync(TMP, { recursive: true, force: true }); process.exit(fails ? 1 : 0);
})();
