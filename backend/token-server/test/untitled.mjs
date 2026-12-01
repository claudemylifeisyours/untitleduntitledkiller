// bh-zipimp: the Untitled routes through the whole worker (Miniflare, D1 in memory), with every outbound fetch answered by a stand-in
// for untitled.stream and its file host. Run: npm test
import { Miniflare } from 'miniflare';
import { readFileSync } from 'node:fs';

const { privateKey } = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
const TOKEN_KEY = JSON.stringify(await crypto.subtle.exportKey('jwk', privateKey));
const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 73, 72, 68, 82, 0, 0, 0, 1, 0, 0, 0, 1, 8, 6, 0, 0, 0]);
const outbound = []; // every request the worker made
const page = (head, body = '') => new Response(`<!doctype html><html><head>${head}</head><body>${body}</body></html>`, { headers: { 'content-type': 'text/html; charset=utf-8' } });
const NEXT = { props: { pageProps: { project: { title: 'Night Drive', artist: { name: 'Sxteen Ways' }, cover_url: 'https://cdn.untitled.stream/covers/p1.png', tracks: [{ position: 1, title: 'First Song' }, { position: 2, title: 'Second' }] } } } };
function stand(req) {
  const u = new URL(req.url); outbound.push({ url: req.url, ua: req.headers.get('user-agent') || '', auth: req.headers.get('authorization'), cookie: req.headers.get('cookie') });
  if (u.hostname === 'untitled.stream') {
    if (u.pathname === '/library/project/p1') return page(`<script id="__NEXT_DATA__" type="application/json">${JSON.stringify(NEXT)}</script>`);
    if (u.pathname === '/s/short') return new Response(null, { status: 302, headers: { location: '/library/project/p1' } });
    if (u.pathname === '/s/away') return new Response(null, { status: 302, headers: { location: 'https://evil.example.net/steal' } });
    if (u.pathname === '/s/inside') return new Response(null, { status: 302, headers: { location: 'https://169.254.169.254/latest/meta-data' } });
    if (u.pathname === '/library/project/og') return page('<meta property="og:title" content="Tape by Mo | Untitled"><meta property="og:image" content="https://cdn.untitled.stream/covers/svg">');
    if (u.pathname === '/library/project/big') return page('<meta property="og:title" content="Big"><meta property="og:image" content="https://cdn.untitled.stream/covers/big">');
    if (u.pathname === '/library/project/inner') return page('<meta property="og:title" content="Inner"><meta property="og:image" content="https://cdn.untitled.stream/covers/hop">');
    if (u.pathname === '/library/project/private') return new Response('no', { status: 403 });
    if (u.pathname === '/library/project/cf') return new Response('<!DOCTYPE html><html><head><title>Just a moment...</title></head><body>Enable JavaScript and cookies to continue</body></html>', { status: 403, headers: { 'content-type': 'text/html', 'cf-mitigated': 'challenge' } });
    if (u.pathname === '/library/project/cf2') return new Response('<!DOCTYPE html><html><head><title>Just a moment...</title></head><body><script src="/cdn-cgi/challenge-platform/h/g/orchestrate/chl_page/v1"></script></body></html>', { status: 403, headers: { 'content-type': 'text/html' } });
    if (u.pathname === '/library/project/cf3') return page('<title>Just a moment...</title>');
    if (u.pathname === '/library/project/json') return new Response('{}', { headers: { 'content-type': 'application/json' } });
    if (u.pathname === '/library/project/empty') return page('<title></title>');
    return new Response('not found', { status: 404 });
  }
  if (u.hostname === 'cdn.untitled.stream') {
    if (u.pathname === '/covers/p1.png') return new Response(PNG, { headers: { 'content-type': 'image/png' } });
    if (u.pathname === '/covers/svg') return new Response('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>', { headers: { 'content-type': 'image/svg+xml' } });
    if (u.pathname === '/covers/big') return new Response(PNG, { headers: { 'content-type': 'image/png', 'content-length': String(16 * 1024 * 1024) } });
    if (u.pathname === '/covers/hop') return new Response(null, { status: 302, headers: { location: 'https://127.0.0.1/secret.png' } });
  }
  return new Response('stand-in has no ' + req.url, { status: 599 });
}
const mf = new Miniflare({ modules: true, modulesRoot: new URL('../../..', import.meta.url).pathname, modulesRules: [{ type: 'ESModule', include: ['**/*.js'] }], scriptPath: new URL('../src/index.js', import.meta.url).pathname, compatibilityDate: '2025-06-01',
  d1Databases: ['DB'], r2Buckets: ['FILES'], bindings: { TOKEN_KEY, DEV_AUTH: '1', FIREBASE_PROJECT: 'compass-b7b11' }, outboundService: stand });
const db = await mf.getD1Database('DB');
for (const st of readFileSync(new URL('../schema.sql', import.meta.url), 'utf8').replace(/--.*$/gm, '').split(';').map(s => s.trim()).filter(Boolean)) await db.prepare(st).run();

let fails = 0; const ok = (name, v, info) => { console.log((v ? 'PASS ' : 'FAIL ') + name + (v || info === undefined ? '' : '  ' + JSON.stringify(info))); if (!v) fails++; };
const call = async (path, { as, body, method } = {}) => { const r = await mf.dispatchFetch('http://x' + path, { method: method || (body ? 'POST' : 'GET'), headers: { ...(as ? { authorization: 'Bearer dev:' + as } : {}), 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  const buf = new Uint8Array(await r.arrayBuffer()), t = new TextDecoder().decode(buf); let j; try { j = JSON.parse(t); } catch (e) { j = t; } return { s: r.status, j, buf, type: r.headers.get('content-type'), h: r.headers }; };
const peek = (url, as = 'u1:fan@example.com') => call('/v1/untitled/peek', { as, body: { url } });
const sent = () => outbound.length;

ok('signed out is refused', (await call('/v1/untitled/peek', { body: { url: 'https://untitled.stream/library/project/p1' } })).s === 401);
ok('GET on peek is refused', (await call('/v1/untitled/peek', { as: 'u1:fan@example.com' })).s === 405);
{ const n = sent(); for (const bad of ['https://evil.example.net/library/project/p1', 'http://untitled.stream/library/project/p1', 'https://untitled.stream.evil.example.net/x', 'https://127.0.0.1/x', 'file:///etc/passwd', '']) { const r = await peek(bad); ok('refused without fetching: ' + (bad || '(empty)'), r.s === 400 && /untitled\.stream/.test(r.j.error), r); }
  ok('nothing was fetched for refused links', sent() === n); }

const r1 = await peek('https://untitled.stream/library/project/p1');
ok('peek reads the project', r1.s === 200 && r1.j.title === 'Night Drive' && r1.j.artist === 'Sxteen Ways' && r1.j.tracks.map(t => t.n + ' ' + t.title).join('|') === '1 First Song|2 Second', r1);
ok('the cover comes back as a link on this worker', /^\/v1\/untitled\/cover\/[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(r1.j.cover), r1.j.cover);
ok('nothing about the person goes to Untitled', outbound.every(o => !o.auth && !o.cookie && !/fan@example\.com|u1/.test(o.url + o.ua)));
const c1 = await call(r1.j.cover);
ok('the cover downloads through the worker as a PNG', c1.s === 200 && c1.type === 'image/png' && c1.buf.length === PNG.length && c1.h.get('access-control-allow-origin') === '*' && c1.h.get('x-content-type-options') === 'nosniff', { s: c1.s, type: c1.type });
{ const t = r1.j.cover.split('/').pop(), [body, sig] = t.split('.');
  const forged = btoa(JSON.stringify({ u: 'https://evil.example.net/x.png', e: Date.now() + 6e5 })).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  ok('a changed cover link is refused', (await call('/v1/untitled/cover/' + forged + '.' + sig)).s === 403);
  ok('a cover link with a bad signature is refused', (await call('/v1/untitled/cover/' + body + '.' + sig.slice(0, -3) + 'AAA')).s === 403);
  ok('the cover route only answers GET', (await call(r1.j.cover, { method: 'DELETE' })).s === 405); }

const r2 = await peek('untitled.stream/s/short');
ok('a redirect inside untitled.stream is followed', r2.s === 200 && r2.j.title === 'Night Drive' && r2.j.url === 'https://untitled.stream/library/project/p1', r2);
{ const n = sent(); const r = await peek('https://untitled.stream/s/away'); ok('a redirect away from Untitled is refused', r.s === 400 && /away from Untitled/.test(r.j.error), r); ok('…and not followed', !outbound.slice(n).some(o => /evil/.test(o.url))); }
{ const n = sent(); const r = await peek('https://untitled.stream/s/inside'); ok('a redirect to an internal address is refused', r.s === 400 && !outbound.slice(n).some(o => /169\.254/.test(o.url)), r); }
ok('a private project says so', (await peek('https://untitled.stream/library/project/private')).s === 403);
for (const p of ['cf', 'cf2', 'cf3']) { const r = await peek('https://untitled.stream/library/project/' + p); ok('Cloudflare\'s browser check is a clear error, not an empty result (' + p + ')', r.s === 503 && /doesn't let other apps read its pages/.test(r.j.error) && /desktop app/.test(r.j.error) && !r.j.tracks, r); }
ok('a plain 403 still says private', /private on Untitled/.test((await peek('https://untitled.stream/library/project/private')).j.error));
ok('a missing project says so', (await peek('https://untitled.stream/library/project/nope')).s === 404);
ok('a page that is not HTML is refused', (await peek('https://untitled.stream/library/project/json')).s === 422);
ok('a page with nothing on it is refused', (await peek('https://untitled.stream/library/project/empty')).s === 422);
{ const r = await peek('https://untitled.stream/library/project/og'); ok('og: only: title and artist, no tracks', r.s === 200 && r.j.title === 'Tape' && r.j.artist === 'Mo' && r.j.tracks.length === 0 && r.j.via === 'og', r);
  const c = await call(r.j.cover); ok('an SVG cover is refused', c.s === 415, { s: c.s, j: c.j }); }
{ const r = await peek('https://untitled.stream/library/project/big'); const c = await call(r.j.cover); ok('a cover over 15 MB is refused', c.s === 413, { s: c.s, j: c.j }); }
{ const r = await peek('https://untitled.stream/library/project/inner'); const n = sent(); const c = await call(r.j.cover); ok('a cover that redirects inside a network is refused', c.s === 400 && !outbound.slice(n).some(o => /127\.0\.0\.1/.test(o.url)), { s: c.s, j: c.j }); }

{ let last; for (let i = 0; i < 31; i++) last = await peek('https://untitled.stream/library/project/p1', 'u7:busy@example.com'); ok('more than 30 lookups in 10 minutes slow down', last.s === 429, last.s); }

await mf.dispose();
console.log(fails ? `${fails} FAILED` : 'all untitled checks passed'); process.exit(fails ? 1 : 0);
