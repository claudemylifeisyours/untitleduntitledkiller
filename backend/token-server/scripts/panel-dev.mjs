// Local preview of the admin panel (/admin) with sample data: node scripts/panel-dev.mjs [port]  →  http://localhost:8787/admin
// Miniflare runs the Worker with D1 and R2 in memory and DEV_AUTH=1, so the page offers "Sign in for local tests" (admin@example.com is the admin).
// Until src/artists.js is in the Worker, a small stand-in answers the artist routes here (only when the Worker itself says 404).
// Nothing here talks to Cloudflare, Firebase or Stripe.
import { Miniflare } from 'miniflare';
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';

const PORT = +process.argv[2] || 8787, ADMIN = 'admin@example.com';
const { privateKey } = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
const mf = new Miniflare({ modules: true, modulesRoot: new URL('../../..', import.meta.url).pathname, modulesRules: [{ type: 'ESModule', include: ['**/*.js'] }], scriptPath: new URL('../src/index.js', import.meta.url).pathname, compatibilityDate: '2025-06-01',
  d1Databases: ['DB'], r2Buckets: ['FILES'], bindings: { TOKEN_KEY: JSON.stringify(await crypto.subtle.exportKey('jwk', privateKey)), DEV_AUTH: '1', FIREBASE_PROJECT: 'compass-dev', ADMIN_EMAILS: ADMIN } });
const db = await mf.getD1Database('DB'), files = await mf.getR2Bucket('FILES');
for (const st of readFileSync(new URL('../schema.sql', import.meta.url), 'utf8').replace(/--.*$/gm, '').split(';').map(s => s.trim()).filter(Boolean)) await db.prepare(st).run();

/* ---------- sample data ---------- */
const now = Date.now(), H = 3600e3, DAY = 864e5, run = (sql, ...v) => db.prepare(sql).bind(...v).run();
const cover = (t, a, b) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 600"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs><rect width="600" height="600" fill="url(#g)"/><circle cx="300" cy="270" r="150" fill="none" stroke="rgba(255,255,255,.35)" stroke-width="18"/><text x="300" y="520" font-family="Arial" font-weight="700" font-size="54" fill="#fff" text-anchor="middle">${t}</text></svg>`;
const RELS = [['sxteen-ways-movie', 'Movie', 'sxteen ways', 'sxteenways', 1, 999, 1, '#1d2b4a', '#c0532b'], ['sxteen-ways-movie-2', 'Movie 2', 'sxteen ways', 'sxteenways', 1, 1299, 0, '#0c1424', '#e08a3c'], ['sxteen-ways-the-dark-knight', 'The Dark Knight', 'sxteen ways', 'sxteenways', 1, 899, 0, '#05070a', '#3b4b66'],
  ['nova-lane-glass-city', 'Glass City', 'Nova Lane', 'novalane', 1, 799, 0, '#2a1f4d', '#6fd1ff'], ['nova-lane-afterglow', 'Afterglow (Deluxe)', 'Nova Lane', 'novalane', 0, 1499, 0, '#3d0f2c', '#ff8a5c'], ['the-tidewater-low-tide', 'Low Tide', 'The Tidewater', null, 1, 0, 1, '#0e3b3a', '#9fe3c9'],
  ['the-tidewater-salt', 'Salt', 'The Tidewater', null, 1, 999, 0, '#122a3a', '#d5e6f2'], ['ivy-marlow-paper-moons', 'Paper Moons', 'Ivy Marlow', 'ivymarlow', 1, 1099, 0, '#2b2b2b', '#f2d16b'], ['rookie-of-the-year', 'Rookie of the Year', 'Jay Cole', null, 0, 999, 0, '#4a1010', '#ff4d4d'], ['sampler-2026', 'Compass Sampler 2026', 'Various artists', null, 1, 0, 1, '#203040', '#78bcff']];
const FOLDERS = [['f_singles', 'Singles', 2], ['f_albums', 'Albums', 0], ['f_deluxe', 'Deluxe editions', 1]];
for (const [id, name, sort] of FOLDERS) await run('INSERT INTO release_folders (id, name, sort, created) VALUES (?, ?, ?, ?)', id, name, sort, now - 30 * DAY);
for (const [i, [id, title, artist, au, listed, price, free, c1, c2]] of RELS.entries()) {
  const songs = i === 0 ? ['Intro', 'Movie', 'Night Drive', 'Headlights', 'Credits Roll', 'Second Act', 'Matinee', 'Plot Twist', 'Slow Motion', 'Cut to Black', 'Encore', 'Sequel', 'Outro'].map((t, k) => String(k + 1).padStart(2, '0') + ' ' + t + '.wav') : ['01 Intro.wav', '02 ' + title + '.wav', '03 Night Drive.wav', '04 Outro.wav'], isrcs = i === 0 ? JSON.stringify(Object.fromEntries(songs.slice(0, 3).map((s, k) => [s, 'USS1Z990000' + (k + 1)]))) : '{}';
  await run('INSERT INTO releases (id, title, artist, free, size, minted, files, cover, price, listed, description, created, updated, artist_user, upc, isrcs, checkout, folder) VALUES (?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
    id, title, artist, free, i === 4 ? 500 : null, JSON.stringify(songs), 'cover.svg', price, listed, 'A sample release for the local preview.', now - (40 - i * 3) * DAY, now - i * H, au, i === 0 ? '036000291452' : null, isrcs, i < 2 ? 1 : 0, [null, 'f_albums', 'f_albums', 'f_albums', 'f_deluxe', 'f_singles', 'f_albums', 'f_albums', null, null][i]);
  await files.put('releases/' + id + '/cover.svg', cover(title.length > 14 ? title.slice(0, 13) + '…' : title, c1, c2), { httpMetadata: { contentType: 'image/svg+xml' } });
}
const PROFILES = [['admin1', 'sxteenways', 'sxteen ways', 'sxteen ways', 1, 'artist,producer'], ['usernova', 'novalane', 'Nova Lane', 'Nova Lane', 1, 'artist'], ['userivy', 'ivymarlow', 'Ivy Marlow', 'Ivy Marlow', 0, 'artist'], ['usersam', 'samfan', 'Sam Ortiz', '', 0, 'listener'], ['userrae', 'rae.k', 'Rae Kim', '', 0, 'listener'], ['userjay', 'jaycole', 'Jay Cole', '', 0, 'listener,artist'], ['userlee', 'leebeats', 'Lee Park', 'Lee Beats', 0, 'producer'], ['usermo', 'mo_listens', 'Mo', '', 0, 'listener']];
for (const [i, [uid, handle, name, artist, verified, roles]] of PROFILES.entries()) await run('INSERT INTO profiles (uid, handle, name, artist, verified, roles, joined, artist_changed) VALUES (?, ?, ?, ?, ?, ?, ?, ?)', uid, handle, name, artist, verified, roles, now - (90 - i * 9) * DAY, artist ? now - (i === 1 ? 40 : 400) * DAY : null);
const owners = ['usersam', 'userrae', 'userjay', 'usermo', 'userlee', 'usernova', 'userivy'];
let tn = 0; for (const [ri, rel] of RELS.slice(0, 6).entries()) for (const [k, o] of owners.slice(0, 7 - ri).entries()) { tn++; await run('INSERT INTO tokens (id, release, owner, no, origin, minted, redeemed) VALUES (?, ?, ?, ?, ?, ?, ?)', 'tok_' + tn, rel[0], o, k + 1, k % 3 ? 'purchase' : 'free', now - (20 - k) * DAY, k % 4 === 3 ? null : now - (19 - k) * DAY); await run('UPDATE releases SET minted = minted + 1 WHERE id = ?', rel[0]); }
for (let i = 0; i < 14; i++) await run('INSERT INTO sales (id, release, uid, token, no, amount_cents, currency, country, postal, stripe_session, livemode, created_at, refunded_at, redeemed_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
  'sale_' + i, RELS[i % 2][0], owners[i % owners.length], 'tok_' + (i + 1), i + 1, RELS[i % 2][5], 'usd', i % 5 === 4 ? 'CA' : 'US', '9021' + (i % 10), 'cs_test_' + i, i === 6 ? 0 : 1, now - (i < 5 ? i * 9 * H : (i + 3) * DAY), i === 9 ? now - DAY : null, now - (i < 5 ? i * 8 * H : (i + 2) * DAY));
for (const [i, uid] of owners.entries()) await run('INSERT INTO cloud_users (uid, bytes, trial_start, plan, limit_bytes, library_at) VALUES (?, ?, ?, ?, ?, ?)', uid, Math.round((i + 1) * 0.73 * 1024 ** 3), now - (30 - i) * DAY, i % 3 ? 'trial' : 'supporter', i % 3 ? null : 500 * 1024 ** 3, now - i * 5 * H);
const APPS = ['desktop', 'web', 'phone'], WHAT = ['play failed', 'cloud upload stalled', 'cd render error', 'sign-in popup closed', 'store load failed', 'update check failed'];
for (let i = 129; i >= 0; i--) await run('INSERT INTO client_logs (uid, at, app, what, detail) VALUES (?, ?, ?, ?, ?)', owners[i % owners.length], now - i * 47 * 60e3, APPS[i % 3], WHAT[i % WHAT.length], i % 4 ? 'TypeError: Cannot read properties of undefined (reading "' + ['src', 'buffer', 'width', 'token'][i % 4] + '") at render (app.js:' + (1000 + i * 7) + ')' : 'NetworkError when attempting to fetch resource. Retried 3 times; last status 503 from /v1/cloud/upload after 31.2 s. The upload resumes on the next start.');
const rep = (reporter, who, reason, text, at, status) => run('INSERT INTO msg_reports (reporter, chat_id, reported_uid, reason, payload, at, status) VALUES (?, ?, ?, ?, ?, ?, ?)', reporter, 'chat_1', who, reason, JSON.stringify({ messages: [{ id: 'm1', sender: who, at, text }], server: [] }), at, status);
await rep('usersam', 'usermo', 'Spam links in every message', 'get FREE albums here >>> totally-legit.example', now - 3 * H, 'open');
await rep('userrae', 'userlee', 'Harassment', 'you should quit making music, nobody wants it', now - 26 * H, 'open');
await rep('userjay', 'usermo', '', 'buy followers cheap', now - 4 * DAY, 'done');
await rep('userivy', 'usersam', 'Pretending to be me', 'hi it is ivy marlow, send me your account code', now - 9 * DAY, 'dismissed');

/* ---------- stand-in artist routes (src/artists.js is being written separately) ---------- */
const pics = new Map(), artistOn = new Map(); // `${handle}:hero|cdbg` → { type, buf }
const jsonR = (b, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { 'content-type': 'application/json' } });
async function stub(req, p) {
  const a = req.headers.get('authorization') || '';
  if (!/^Bearer dev:[^:]+:/.test(a)) return jsonR({ error: 'Sign in first' }, 401);
  if (a.split(':')[2] !== ADMIN) return jsonR({ error: 'Admins only' }, 403);
  const m = req.method, body = m === 'POST' ? await req.json().catch(() => ({})) : null;
  if (p === '/v1/admin/artists' && m === 'GET') {
    const profs = (await db.prepare("SELECT * FROM profiles WHERE handle IS NOT NULL AND (artist != '' OR handle IN (SELECT artist_user FROM releases WHERE artist_user IS NOT NULL)) ORDER BY artist COLLATE NOCASE").all()).results;
    const rels = (await db.prepare('SELECT id, artist, artist_user FROM releases ORDER BY created DESC').all()).results;
    const artists = profs.map(r => ({ uid: r.uid, handle: r.handle, name: r.name, artist: r.artist, verified: !!r.verified, avatar: null, hero: pics.has(r.handle + ':hero') ? '/stub/pic/' + r.handle + '/hero?v=' + pics.get(r.handle + ':hero').at : null,
      cdbg: pics.has(r.handle + ':cdbg') ? '/stub/pic/' + r.handle + '/cdbg?v=' + pics.get(r.handle + ':cdbg').at : null, page: JSON.parse(r.artist_page || '{}'), artist_on: artistOn.get(r.handle) !== false,
      artist_changed: r.artist_changed, artist_next: r.artist_changed ? r.artist_changed + 365 * DAY : null, artist_unlock: r.artist_unlock, releases: rels.filter(x => x.artist_user === r.handle).map(x => x.id) }));
    const known = new Set(profs.map(r => r.handle)), groups = {};
    for (const x of rels) if (!x.artist_user || !known.has(x.artist_user)) (groups[x.artist] = groups[x.artist] || []).push(x.id);
    return jsonR({ artists, unlinked: Object.entries(groups).map(([artist, releases]) => ({ artist, releases })) });
  }
  if (p === '/v1/admin/relink' && m === 'POST') { await db.prepare('UPDATE releases SET artist_user = ? WHERE id IN (SELECT value FROM json_each(?))').bind(body.handle || null, JSON.stringify(body.ids || [])).run(); return jsonR({ ok: true }); }
  const am = p.match(/^\/v1\/admin\/artist\/([^/]+)(?:\/(hero|cdbg|unlock))?$/); if (!am) return null;
  const h = decodeURIComponent(am[1]).toLowerCase(), row = await db.prepare('SELECT * FROM profiles WHERE handle = ?').bind(h).first(); if (!row) return jsonR({ error: 'No such profile' }, 404);
  if (am[2] === 'unlock' && m === 'POST') { await db.prepare('UPDATE profiles SET artist_unlock = 1 WHERE uid = ?').bind(row.uid).run(); return jsonR({ ok: true }); }
  if ((am[2] === 'hero' || am[2] === 'cdbg') && m === 'PUT') { const buf = Buffer.from(await req.arrayBuffer()); if (buf.length > 3e6) return jsonR({ error: 'Keep it under 3 MB' }, 413); pics.set(h + ':' + am[2], { type: req.headers.get('content-type'), buf, at: Date.now() }); return jsonR({ ok: true }); }
  if ((am[2] === 'hero' || am[2] === 'cdbg') && m === 'DELETE') { pics.delete(h + ':' + am[2]); return jsonR({ ok: true }); }
  if (!am[2] && m === 'POST') {
    if (typeof body.artist === 'string') await db.prepare('UPDATE profiles SET artist = ?, artist_changed = ?, artist_unlock = 0 WHERE uid = ?').bind(body.artist.slice(0, 60), Date.now(), row.uid).run();
    if (body.page && typeof body.page === 'object') await db.prepare('UPDATE profiles SET artist_page = ? WHERE uid = ?').bind(JSON.stringify(body.page), row.uid).run();
    if (typeof body.artist_on === 'boolean') artistOn.set(h, body.artist_on);
    return jsonR({ ok: true });
  }
  return null;
}

createServer(async (q, s) => {
  try {
    const chunks = []; for await (const c of q) chunks.push(c);
    const url = 'http://localhost:' + PORT + q.url, p = new URL(url).pathname, init = { method: q.method, headers: q.headers, body: ['GET', 'HEAD'].includes(q.method) ? undefined : Buffer.concat(chunks) };
    let r = null;
    const pm = p.match(/^\/stub\/pic\/([^/]+)\/(hero|cdbg)$/); if (pm) { const x = pics.get(pm[1] + ':' + pm[2]); r = x ? new Response(x.buf, { headers: { 'content-type': x.type } }) : new Response('', { status: 404 }); }
    if (!r) { r = await mf.dispatchFetch(url, init); if (r.status === 404 && /^\/v1\/admin\/(artists|artist\/|relink)/.test(p)) { const st = await stub(new Request(url, init), p); if (st) r = st; } }
    const hd = {}; r.headers.forEach((v, k) => { hd[k] = v; }); s.writeHead(r.status, hd); s.end(Buffer.from(await r.arrayBuffer()));
  } catch (e) { s.writeHead(500); s.end(String(e && e.stack || e)); }
}).listen(PORT, () => console.log('Admin panel preview: http://localhost:' + PORT + '/admin  (sign in for local tests as ' + ADMIN + ')'));
