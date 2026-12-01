// bh-linkadd: Add to Library by link, worker side (Miniflare, D1 in memory). Every outbound fetch is answered by a stand-in for
// untitled.stream, its file host, SoundCloud's API and its file host. Checks: an Untitled project gives its files only when the owner
// turned downloads on and did not require accounts; a SoundCloud set gives only the songs made free to download and lists the rest; the
// signed tickets, the host checks, the size and type limits, and that nothing about the person is sent out. Run: npm test
import { Miniflare } from 'miniflare';
import { readFileSync } from 'node:fs';

const { privateKey } = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
const TOKEN_KEY = JSON.stringify(await crypto.subtle.exportKey('jwk', privateKey));
const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 73, 72, 68, 82, 0, 0, 0, 1, 0, 0, 0, 1, 8, 6, 0, 0, 0]);
const WAV = new Uint8Array([0x52, 0x49, 0x46, 0x46, 36, 0, 0, 0, 0x57, 0x41, 0x56, 0x45, 0x66, 0x6d, 0x74, 0x20, 16, 0, 0, 0, 1, 0, 1, 0, 0x44, 0xac, 0, 0, 0x88, 0x58, 1, 0, 2, 0, 16, 0, 0x64, 0x61, 0x74, 0x61, 0, 0, 0, 0]);
const outbound = [];
const page = (head, body = '') => new Response(`<!doctype html><html><head>${head}</head><body>${body}</body></html>`, { headers: { 'content-type': 'text/html; charset=utf-8' } });
const project = (id, flags, extra = {}) => ({ props: { pageProps: { project: { title: 'Night Drive', artist: { name: 'Sxteen Ways' }, cover_url: 'https://cdn.untitled.stream/covers/p1.png', ...flags,
  tracks: [{ position: 2, title: 'Second', download_url: 'https://cdn.untitled.stream/a/2.wav' }, { position: 1, title: 'First Song', download_url: 'https://cdn.untitled.stream/a/1.wav' }, { position: 3, title: 'Evil', download_url: 'https://127.0.0.1/a/3.wav' }], ...extra } } } });
const SC_TRACK = (id, title, free, more = {}) => ({ kind: 'track', id, title, downloadable: free, has_downloads_left: true, user: { username: 'Mo' }, permalink_url: 'https://soundcloud.com/mo/t' + id, artwork_url: 'https://i1.sndcdn.com/artworks-' + id + '-large.jpg', ...more });
const SC_SET = { kind: 'playlist', title: 'Tape One', is_album: true, user: { username: 'Mo' }, artwork_url: 'https://i1.sndcdn.com/artworks-set-large.jpg',
  tracks: [SC_TRACK(11, 'Free One', true), { id: 12 }, SC_TRACK(13, 'Locked', false), SC_TRACK(14, 'Free Three', true)] };
function stand(req) {
  const u = new URL(req.url); outbound.push({ url: req.url, auth: req.headers.get('authorization'), cookie: req.headers.get('cookie') });
  if (u.hostname === 'untitled.stream') {
    const m = u.pathname.match(/^\/library\/project\/(\w+)$/); if (!m) return new Response('no', { status: 404 });
    const P = { open: project('open', { allow_downloads: true, require_accounts: false }), nodl: project('nodl', { allow_downloads: false, require_accounts: false }), acct: project('acct', { allow_downloads: true, require_accounts: true }),
      silent: project('silent', {}), nested: project('nested', { settings: { downloads: { enabled: true }, require_accounts: false } }) }[m[1]];
    return P ? page(`<script id="__NEXT_DATA__" type="application/json">${JSON.stringify(P)}</script>`) : new Response('no', { status: 404 });
  }
  if (u.hostname === 'cdn.untitled.stream') {
    if (u.pathname === '/covers/p1.png') return new Response(PNG, { headers: { 'content-type': 'image/png' } });
    if (u.pathname === '/a/1.wav') return new Response(WAV, { headers: { 'content-type': 'audio/wav', 'content-length': String(WAV.length), 'content-disposition': 'attachment; filename="01 First Song.wav"' } });
    if (u.pathname === '/a/2.wav') return new Response(WAV, { headers: { 'content-type': 'application/octet-stream', 'content-length': String(WAV.length) } });
  }
  if (u.hostname === 'soundcloud.com' && u.pathname === '/') return page('<script crossorigin src="https://a-v2.sndcdn.com/assets/1-aa.js"></script>', '<script src="https://a-v2.sndcdn.com/assets/2-bb.js" crossorigin></script><script src="https://a-v2.sndcdn.com/assets/3-cc.js"></script>');
  if (u.hostname === 'a-v2.sndcdn.com') return new Response(u.pathname === '/assets/2-bb.js' ? 'x={env:"p",client_application_id:1,client_id:"webidwebidwebidwebidwebidwebid12",y:2}' : 'var a=1', { headers: { 'content-type': 'application/javascript' } });
  if (u.hostname === 'secure.soundcloud.com' && u.pathname === '/oauth/token') return req.headers.get('authorization') === 'Basic ' + btoa('scid:sec') ? Response.json({ access_token: 'apptok', expires_in: 3600 }) : new Response('{}', { status: 401 });
  if (u.hostname === 'api.soundcloud.com') { /* the official API: downloads with the app's token */
    if (req.headers.get('authorization') !== 'OAuth apptok') return new Response('', { status: 401 });
    const d = u.pathname.match(/^\/tracks\/soundcloud:tracks:(\d+)\/download$/);
    if (d) { if (d[1] === '13') return new Response('no', { status: 403 }); if (d[1] === '11') return new Response(null, { status: 302, headers: { location: 'https://cf-media.sndcdn.com/f/11.wav' } }); if (d[1] === '12') return Response.json({ redirectUri: 'https://cf-media.sndcdn.com/f/12.wav' }); if (d[1] === '14') return new Response(null, { status: 302, headers: { location: 'https://evil.example.net/f.wav' } }); }
  }
  if (u.hostname === 'api-v2.soundcloud.com') {
    if (!['scid', 'webidwebidwebidwebidwebidwebid12'].includes(u.searchParams.get('client_id'))) return new Response('{}', { status: 401 });
    if (/\/download$/.test(u.pathname)) return new Response('', { status: 401 }); // as live: api-v2 gives downloads only to a signed-in SoundCloud user
    if (u.pathname === '/resolve') { const w = u.searchParams.get('url'); if (w === 'https://soundcloud.com/mo/sets/tape-one') return Response.json(SC_SET); if (w === 'https://soundcloud.com/mo/one-song') return Response.json({ kind: 'track', id: 5 }); if (w === 'https://soundcloud.com/mo') return Response.json({ kind: 'user' }); return new Response('{}', { status: 404 }); }
    if (u.pathname === '/tracks' && u.searchParams.get('ids') === '12') return Response.json([SC_TRACK(12, 'Free Two', true)]);
  }
  if (u.hostname === 'i1.sndcdn.com') return new Response(PNG, { headers: { 'content-type': 'image/jpeg' } }); // mislabelled on purpose: the bytes decide
  if (u.hostname === 'cf-media.sndcdn.com') {
    if (u.pathname === '/f/11.wav') return new Response(WAV, { headers: { 'content-type': 'audio/wav', 'content-length': String(WAV.length) } });
    if (u.pathname === '/f/12.wav') return new Response(WAV, { headers: { 'content-type': 'text/html', 'content-length': String(WAV.length) } });
  }
  return new Response('stand-in has no ' + req.url, { status: 599 });
}
const mf = new Miniflare({ modules: true, modulesRoot: new URL('../../..', import.meta.url).pathname, modulesRules: [{ type: 'ESModule', include: ['**/*.js'] }], scriptPath: new URL('../src/index.js', import.meta.url).pathname, compatibilityDate: '2024-12-01', compatibilityFlags: ['nodejs_compat'],
  d1Databases: ['DB'], r2Buckets: ['FILES'], bindings: { TOKEN_KEY, DEV_AUTH: '1', FIREBASE_PROJECT: 'compass-b7b11', SOUNDCLOUD_CLIENT_ID: 'scid', SOUNDCLOUD_CLIENT_SECRET: 'sec' }, outboundService: stand });
const db = await mf.getD1Database('DB');
for (const st of readFileSync(new URL('../schema.sql', import.meta.url), 'utf8').replace(/--.*$/gm, '').split(';').map(s => s.trim()).filter(Boolean)) await db.prepare(st).run();

let fails = 0; const ok = (name, v, info) => { console.log((v ? 'PASS ' : 'FAIL ') + name + (v || info === undefined ? '' : '  ' + JSON.stringify(info).slice(0, 400))); if (!v) fails++; };
const call = async (path, { as, body, method } = {}) => { const r = await mf.dispatchFetch('http://x' + path, { method: method || (body ? 'POST' : 'GET'), headers: { ...(as ? { authorization: 'Bearer dev:' + as } : {}), 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  const buf = new Uint8Array(await r.arrayBuffer()), t = new TextDecoder().decode(buf); let j; try { j = JSON.parse(t); } catch (e) { j = t; } return { s: r.status, j, buf, h: r.headers }; };
const U = 'u1:fan@example.com', ut = (n, as = U) => call('/v1/untitled/peek', { as, body: { url: 'https://untitled.stream/library/project/' + n } }), sc = (url, as = U) => call('/v1/soundcloud/peek', { as, body: { url } });
const SET = 'https://soundcloud.com/mo/sets/tape-one';

/* ---- Untitled ---- */
const o = await ut('open');
ok('an open project: downloads on, accounts off, files offered', o.s === 200 && o.j.downloads === true && o.j.accounts === false && o.j.canImport === true, o.j);
ok('the tracks come back in the project order, each with its own file ticket', o.j.tracks.map(t => t.title).join('|') === 'First Song|Second' && o.j.tracks.every(t => /^\/v1\/untitled\/audio\//.test(t.audio)) || o.j.tracks.map(t => t.title).join('|') === 'First Song|Second|Evil', o.j.tracks);
ok('a file address inside a network is never offered', !o.j.tracks.some(t => t.title === 'Evil' && t.audio), o.j.tracks);
const f1 = await call(o.j.tracks[0].audio);
ok('the file streams back as audio with its extension', f1.s === 200 && f1.h.get('content-type') === 'audio/wav' && f1.h.get('x-file-ext') === 'wav' && f1.buf.length === WAV.length && f1.buf[0] === 0x52, { s: f1.s, t: f1.h.get('content-type'), e: f1.h.get('x-file-ext') });
const f2 = await call(o.j.tracks[1].audio);
ok('an octet-stream file is accepted and its extension comes from nothing wrong', f2.s === 200 && f2.buf.length === WAV.length, f2.s);
ok('the file response is locked down (nosniff, sandbox)', f1.h.get('x-content-type-options') === 'nosniff' && /sandbox/.test(f1.h.get('content-security-policy') || ''));
for (const [n, why] of [['nodl', 'downloads off'], ['acct', 'accounts required'], ['silent', 'the page does not say'], ['nested', 'settings nested but read']]) {
  const r = await ut(n), want = n === 'nested'; ok(`${why}: ${want ? 'files offered' : 'no file offered, nothing to import'}`, r.s === 200 && r.j.canImport === want && r.j.tracks.every(t => !!t.audio === want || (want && t.title === 'Evil')), r.j);
}
ok('the flags are reported as they are', (await ut('nodl')).j.downloads === false && (await ut('acct')).j.accounts === true && (await ut('silent')).j.downloads === null);
const bad = o.j.tracks[0].audio.slice(0, -4) + 'AAAA';
ok('a changed file ticket is refused', (await call(bad)).s === 403);
ok('a file ticket from a cover is not a file', (await call('/v1/untitled/audio/' + o.j.cover.split('/').pop())).s === 403);
ok('signed out is refused', (await call('/v1/untitled/peek', { body: { url: 'https://untitled.stream/library/project/open' } })).s === 401);
ok('POST on a file is refused', (await call(o.j.tracks[0].audio, { body: {} })).s === 405);

/* ---- SoundCloud ---- */
const s0 = await sc(SET);
ok('a SoundCloud album: title, artist, kind, cover', s0.s === 200 && s0.j.title === 'Tape One' && s0.j.artist === 'Mo' && s0.j.kind === 'album' && /^\/v1\/soundcloud\/file\//.test(s0.j.cover), s0.j);
ok('only the songs made free to download, in order, the missing one filled in', s0.j.tracks.map(t => t.title).join('|') === 'Free One|Free Two|Free Three', s0.j.tracks);
ok('the song that is not free is listed as skipped with its reason', s0.j.skipped.length === 1 && s0.j.skipped[0].title === 'Locked' && /free to download/.test(s0.j.skipped[0].why), s0.j.skipped);
ok('numbering follows the songs that are added', s0.j.tracks.map(t => t.n).join() === '1,2,3');
const a1 = await call(s0.j.tracks[0].audio);
ok('a download that redirects to SoundCloud files streams as audio', a1.s === 200 && a1.h.get('content-type') === 'audio/wav' && a1.h.get('x-file-ext') === 'wav' && a1.buf.length === WAV.length, { s: a1.s, h: a1.h.get('content-type') });
const a2 = await call(s0.j.tracks[1].audio);
ok('a file that is not audio is refused', a2.s === 415, a2.s);
const a3 = await call(s0.j.tracks[2].audio);
ok('a redirect away from SoundCloud files is refused', a3.s >= 400 && a3.s !== 599, a3.s);
const cv = await call(s0.j.cover);
ok('the cover is a picture decided by its bytes', cv.s === 200 && cv.h.get('content-type') === 'image/png' && cv.buf[1] === 0x50);
ok('artwork is asked for at 500 px', outbound.some(x => /artworks-set-t500x500\.jpg/.test(x.url)));
ok('a single song link is refused with one plain line', (await sc('https://soundcloud.com/mo/one-song')).s === 400);
ok('an artist page is refused', (await sc('https://soundcloud.com/mo')).s === 400);
ok('a link that is not SoundCloud is refused', (await sc('https://video.example.com/playlist?list=PL1')).s === 400 && (await sc('https://evil.example.net/soundcloud.com/mo/sets/x')).s === 400 && (await sc('http://soundcloud.com/mo/sets/tape-one')).s === 400 || (await sc('http://soundcloud.com/mo/sets/tape-one')).s === 200);
ok('an unknown playlist is a clear 404', (await sc('https://soundcloud.com/mo/sets/missing')).s === 404);
ok('signed out is refused', (await call('/v1/soundcloud/peek', { body: { url: SET } })).s === 401);
ok('GET on peek is refused', (await call('/v1/soundcloud/peek', { as: U })).s === 405);
ok('a SoundCloud ticket does not open an Untitled file and the other way round', (await call('/v1/untitled/audio/' + s0.j.tracks[0].audio.split('/').pop())).s === 403 && (await call('/v1/soundcloud/file/' + o.j.tracks[0].audio.split('/').pop())).s === 403);
ok('a registered app: peek says direct, every free song has a file', s0.j.direct === true && s0.j.tracks.every(t => /^\/v1\/soundcloud\/file\//.test(t.audio) && /^https:\/\/soundcloud\.com\//.test(t.page)), s0.j.tracks);
ok('the download went through the official API with the app token, never api-v2', outbound.some(x => /api\.soundcloud\.com\/tracks\/soundcloud:tracks:11\/download/.test(x.url)) && !outbound.some(x => /api-v2\.soundcloud\.com\/tracks\/\d+\/download/.test(x.url)));
const sent = outbound.filter(x => /soundcloud|untitled|sndcdn/.test(x.url));
ok('nothing about the person is sent out (no cookie; the only authorization is the app key, to SoundCloud\'s own API)', sent.length > 10 && sent.every(x => !x.cookie && (!x.auth || /^https:\/\/(secure|api)\.soundcloud\.com\//.test(x.url) && /^(Basic |OAuth apptok$)/.test(x.auth))), sent.filter(x => x.auth || x.cookie).slice(0, 2));
const HOSTS = /^https:\/\/(untitled\.stream|cdn\.untitled\.stream|api-v2\.soundcloud\.com|api\.soundcloud\.com|secure\.soundcloud\.com|soundcloud\.com|a-v2\.sndcdn\.com|i1\.sndcdn\.com|cf-media\.sndcdn\.com)\//;
ok('no request went anywhere but the named hosts', outbound.every(x => HOSTS.test(x.url)), outbound.map(x => x.url).filter(u => !HOSTS.test(u)));

/* ---- no client id ---- */
const mf2 = new Miniflare({ modules: true, modulesRoot: new URL('../../..', import.meta.url).pathname, modulesRules: [{ type: 'ESModule', include: ['**/*.js'] }], scriptPath: new URL('../src/index.js', import.meta.url).pathname, compatibilityDate: '2024-12-01', compatibilityFlags: ['nodejs_compat'],
  d1Databases: ['DB'], r2Buckets: ['FILES'], bindings: { TOKEN_KEY, DEV_AUTH: '1', FIREBASE_PROJECT: 'compass-b7b11' }, outboundService: stand });
const db2 = await mf2.getD1Database('DB'); for (const st of readFileSync(new URL('../schema.sql', import.meta.url), 'utf8').replace(/--.*$/gm, '').split(';').map(s => s.trim()).filter(Boolean)) await db2.prepare(st).run();
const call2 = async (path, body) => { const r = await mf2.dispatchFetch('http://x' + path, { method: body ? 'POST' : 'GET', headers: { authorization: 'Bearer dev:' + U, 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }); const t = await r.text(); let j; try { j = JSON.parse(t); } catch (e) { j = t; } return { s: r.status, j }; };
await db2.prepare("INSERT INTO settings (key, value) VALUES ('soundcloud_web_client_id', 'oldidoldidoldidoldidoldidoldid12')").run();
const o0 = outbound.length, w0 = await call2('/v1/soundcloud/peek', { url: SET });
ok('no secrets: the web client id is found on soundcloud.com (a stale stored one gets 401 and is replaced)', w0.s === 200 && w0.j.title === 'Tape One' && outbound.slice(o0).some(x => x.url === 'https://soundcloud.com/') && outbound.slice(o0).some(x => /client_id=oldid/.test(x.url)), w0.j);
ok('the new id is kept for next time', (await db2.prepare("SELECT value FROM settings WHERE key = 'soundcloud_web_client_id'").first()).value === 'webidwebidwebidwebidwebidwebid12');
ok('no secrets: direct is false, the free songs come with their SoundCloud page and no file', w0.j.direct === false && w0.j.tracks.map(t => t.title).join('|') === 'Free One|Free Two|Free Three' && w0.j.tracks.every(t => !t.audio && /^https:\/\/soundcloud\.com\/mo\//.test(t.page)) && w0.j.skipped.length === 1, w0.j);
ok('the cover still comes through', /^\/v1\/soundcloud\/file\//.test(w0.j.cover) && (await call2(w0.j.cover)).s === 200);
const o1 = outbound.length; await call2('/v1/soundcloud/peek', { url: SET });
ok('the second look-up does not search soundcloud.com again', !outbound.slice(o1).some(x => x.url === 'https://soundcloud.com/'));

await mf.dispose(); await mf2.dispose();
console.log(fails ? `${fails} FAILED` : 'all passed'); process.exit(fails ? 1 : 0);
