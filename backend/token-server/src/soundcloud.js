// Add to Library by link, SoundCloud side (bh-linkadd). A SoundCloud playlist or album link becomes a list of the songs the artist made free to
// download, with their titles, their order and the cover. Songs the artist did not make free to download are never fetched: they come back in
// "skipped" so the app can list them. Nothing about the person (name, email, uid) is sent to SoundCloud. No other site.
// Routes:
//   POST /v1/soundcloud/peek {url}   (signed in) { title, artist, kind, url, cover, direct, tracks: [{ n, pos, title, artist, page, audio? }], skipped: [{ pos, title, artist, why, page }] }
//                                    tracks are the free-to-download songs; cover is a /v1/soundcloud/file/<ticket> path, or null.
//                                    direct: true when this worker can fetch the official downloads itself (then each track has audio, a
//                                    /v1/soundcloud/file/<ticket> path). false: SoundCloud gives its downloads only to people signed in to SoundCloud,
//                                    so the app sends the person to SoundCloud to download the songs and has them choose the files.
//   GET  /v1/soundcloud/file/<t>     a song's original download or the cover, streamed (the ticket is signed here and lasts 20 minutes)
// Reading a link (resolve) uses SoundCloud's public web client id: SOUNDCLOUD_CLIENT_ID if set, else the one soundcloud.com's own scripts carry
// (found here, kept in memory and in D1 settings, found again when SoundCloud turns it away with 401).
// Downloads (checked live, 2026-12-01): api-v2's /tracks/<id>/download answers 401 to the web client id, and soundcloud.com's own Download button
// signs the person in first. So the official download needs either the person's own SoundCloud sign-in (the app's fallback) or a registered
// SoundCloud app: with SOUNDCLOUD_CLIENT_ID and SOUNDCLOUD_CLIENT_SECRET both set, this worker gets an app token (client credentials) and asks
// the official API (api.soundcloud.com/tracks/<urn>/download). No stream is ever ripped.
// Only soundcloud.com links are read; every address that comes back from SoundCloud (a download's redirect, the artwork) has to be https on
// sndcdn.com, soundcloud.com or Amazon's file host, and never an address inside a network.
import { hit, clientIp, slowDown } from './limits.js';
import { ticketSign, ticketOpen, fetchAudio, fetchCover, publicHttps } from './untitled.js';

export const SC_HOSTS = ['soundcloud.com', 'www.soundcloud.com', 'm.soundcloud.com', 'on.soundcloud.com'];
const API = 'https://api-v2.soundcloud.com', OFFICIAL = 'https://api.soundcloud.com', TOKEN_URL = 'https://secure.soundcloud.com/oauth/token', WEB = 'https://soundcloud.com/';
const MAX_TRACKS = 100, UA = 'Mozilla/5.0 (compatible; CompassMusicPlayer/1.0; +https://compass-tokens.compassmusicplayer.workers.dev)';
const FILE_HOST = /(^|\.)(sndcdn\.com|soundcloud\.com|amazonaws\.com)$/i;
const err = (status, msg) => Object.assign(new Error(msg), { status });
const clean = (x, n = 200) => typeof x === 'string' ? x.replace(/[\u0000-\u001f\u007f‪-‮⁦-⁩]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n) : '';
const DOWN = 'SoundCloud could not be reached. Try again in a moment.';

export function scUrl(s) {
  s = String(s || '').trim(); if (!s || s.length > 2000) return null;
  if (!/^[a-z][a-z0-9+.-]*:/i.test(s)) s = 'https://' + s.replace(/^\/+/, '');
  let u; try { u = new URL(s); } catch (e) { return null; }
  if (u.protocol !== 'https:' || u.username || u.password || (u.port && u.port !== '443') || !SC_HOSTS.includes(u.hostname.toLowerCase())) return null;
  u.hash = ''; u.search = ''; return u.href;
}
const fileUrl = u => { const x = publicHttps(u); return x && FILE_HOST.test(new URL(x).hostname) ? x : null; };
const bigArt = u => typeof u === 'string' ? u.replace(/-(large|t\d+x\d+|crop|badge|small|tiny|mini)\.(jpg|jpeg|png|gif|webp)(\?.*)?$/i, '-t500x500.$2') : '';
const SAFE = { 'x-content-type-options': 'nosniff', 'content-security-policy': "default-src 'none'; sandbox", 'access-control-allow-origin': '*' };
export const scDirect = env => !!(env.SOUNDCLOUD_CLIENT_ID && env.SOUNDCLOUD_CLIENT_SECRET);

/* ---------- the web client id ---------- */
const CID_KEY = 'soundcloud_web_client_id', CID_RE = /[{,\s]client_id\s*:\s*"([A-Za-z0-9]{20,64})"/;
let cidMem = null;
export function scForget() { cidMem = null; }
/* soundcloud.com's own page loads its app from a-v2.sndcdn.com; one of those scripts (usually the last) carries client_id:"…" */
export async function discoverClientId() {
  let r; try { r = await fetch(WEB, { headers: { 'user-agent': UA, accept: 'text/html' } }); } catch (e) { throw err(502, DOWN); }
  if (!r.ok) throw err(502, DOWN);
  const html = (await r.text()).slice(0, 2e6), srcs = [...html.matchAll(/<script\b[^>]*\bsrc="(https:\/\/a-v2\.sndcdn\.com\/assets\/[A-Za-z0-9._-]+\.js)"/g)].map(m => m[1]);
  for (const s of [...new Set(srcs)].reverse().slice(0, 10)) {
    let t; try { const x = await fetch(s, { headers: { 'user-agent': UA } }); if (!x.ok) continue; t = await x.text(); } catch (e) { continue; }
    const m = CID_RE.exec(t); if (m) return m[1];
  }
  throw err(503, 'Adding from SoundCloud is not working right now. Try again later.');
}
async function webClientId(env, fresh) {
  if (!fresh && cidMem) return cidMem;
  if (!fresh && env.DB) { const r = await env.DB.prepare('SELECT value FROM settings WHERE key = ?').bind(CID_KEY).first().catch(() => null); if (r && /^[A-Za-z0-9]{20,64}$/.test(r.value || '')) return (cidMem = r.value); }
  const id = await discoverClientId(); cidMem = id;
  if (env.DB) await env.DB.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').bind(CID_KEY, id).run().catch(() => { });
  return id;
}

/* api-v2 with the client id; a 401 (the id was changed or is not a web id) finds the current one and tries once more */
async function api(env, path) {
  const ids = env.SOUNDCLOUD_CLIENT_ID ? [() => env.SOUNDCLOUD_CLIENT_ID, () => webClientId(env, false), () => webClientId(env, true)] : [() => webClientId(env, false), () => webClientId(env, true)];
  let last = null;
  for (const get of ids) {
    const id = await get(); if (id === last) continue; last = id;
    let r; try { r = await fetch(API + path + (path.includes('?') ? '&' : '?') + 'client_id=' + encodeURIComponent(id), { headers: { 'user-agent': UA, accept: 'application/json' } }); } catch (e) { throw err(502, DOWN); }
    if (r.status === 401) continue;
    if (r.status === 404 || r.status === 410) throw err(404, 'SoundCloud has no playlist or album at that link, or it is private. Check the link. For a private playlist, use its private share link.');
    if (r.status === 403) throw err(403, 'SoundCloud does not let anyone outside the artist\'s list see that playlist.');
    if (r.status === 429) throw err(503, 'SoundCloud is busy. Try again in a few minutes.');
    if (!r.ok) throw err(502, 'SoundCloud did not answer (' + r.status + '). Try again in a moment.');
    try { return await r.json(); } catch (e) { throw err(502, 'SoundCloud sent something that could not be read'); }
  }
  throw err(502, 'SoundCloud did not accept the request. Try again later.');
}
/* a short link (on.soundcloud.com) leads to the page: followed by hand, every hop on soundcloud.com */
async function expand(href) {
  let u = href; for (let i = 0; i < 4; i++) { const h = new URL(u).hostname.toLowerCase(); if (h !== 'on.soundcloud.com') return u;
    let r; try { r = await fetch(u, { redirect: 'manual', headers: { 'user-agent': UA } }); } catch (e) { throw err(502, DOWN); }
    if (r.status === 404) throw err(404, 'That SoundCloud short link leads nowhere. Check the link.');
    const loc = r.headers.get('location'); const nx = [301, 302, 303, 307, 308].includes(r.status) && loc ? scUrl(new URL(loc, u).href) : null; if (!nx) throw err(400, 'That SoundCloud link could not be followed'); u = nx; }
  throw err(400, 'That SoundCloud link redirects too many times');
}

/* the playlist as { title, artist, kind, cover (absolute https or ''), items: [{ title, artist, id, page, free, why }] } */
export async function readSet(href, env) {
  const pl = await api(env, '/resolve?url=' + encodeURIComponent(await expand(href)));
  if (!pl || pl.kind !== 'playlist' && pl.kind !== 'system-playlist') throw err(400, pl && pl.kind === 'track' ? 'That is a single song. Paste the link of a playlist or an album.' : pl && pl.kind === 'user' ? 'That is an artist page. Paste the link of a playlist or an album.' : 'Paste the link of a SoundCloud playlist or album.');
  let list = Array.isArray(pl.tracks) ? pl.tracks.slice(0, MAX_TRACKS) : []; if (!list.length) throw err(422, 'That playlist has no songs.');
  const need = list.filter(t => t && t.id && !t.title).map(t => t.id);
  if (need.length) { const have = new Map(); for (let i = 0; i < need.length; i += 30) for (const t of (await api(env, '/tracks?ids=' + need.slice(i, i + 30).join(','))) || []) if (t && t.id) have.set(t.id, t); list = list.map(t => t && !t.title ? have.get(t.id) || t : t); }
  const items = list.filter(t => t && t.id).map(t => {
    const title = clean(t.title) || 'Untitled', artist = clean(t.publisher_metadata && t.publisher_metadata.artist || t.user && t.user.username || ''), free = t.downloadable === true && t.has_downloads_left !== false && t.policy !== 'BLOCK';
    const why = free ? '' : !t.title ? 'SoundCloud did not say what this song is' : t.policy === 'BLOCK' ? 'SoundCloud does not offer it here' : t.downloadable === true ? 'Its download limit is reached' : 'The artist did not make it free to download';
    return { id: t.id, title, artist, free, why, page: scUrl(t.permalink_url) || '', art: t.artwork_url || '' };
  });
  const cover = fileUrl(bigArt(pl.artwork_url || (items.find(x => x.art) || {}).art || (pl.user && pl.user.avatar_url) || '')) || '';
  return { title: clean(pl.title) || 'SoundCloud playlist', artist: clean(pl.user && pl.user.username || ''), kind: pl.is_album || pl.set_type === 'album' ? 'album' : 'playlist', cover, items, url: scUrl(pl.permalink_url) || href };
}

/* ---------- the official download (a registered app: SOUNDCLOUD_CLIENT_ID + SOUNDCLOUD_CLIENT_SECRET) ---------- */
let tokMem = null;
async function appToken(env, fresh) {
  if (!fresh && tokMem && tokMem.for === env.SOUNDCLOUD_CLIENT_ID && tokMem.exp > Date.now() + 60e3) return tokMem.t;
  let r; try { r = await fetch(TOKEN_URL, { method: 'POST', headers: { authorization: 'Basic ' + btoa(env.SOUNDCLOUD_CLIENT_ID + ':' + env.SOUNDCLOUD_CLIENT_SECRET), 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json', 'user-agent': UA }, body: 'grant_type=client_credentials' }); } catch (e) { throw err(502, DOWN); }
  const j = r.ok ? await r.json().catch(() => null) : null; if (!j || typeof j.access_token !== 'string') throw err(502, 'SoundCloud did not accept Compass Music Player\'s app key. Try again later.');
  tokMem = { t: j.access_token, for: env.SOUNDCLOUD_CLIENT_ID, exp: Date.now() + Math.max(60, Math.min(+j.expires_in || 3600, 86400)) * 1000 }; return tokMem.t;
}
async function officialFile(env, id) {
  for (const fresh of [false, true]) {
    const tok = await appToken(env, fresh);
    let r; try { r = await fetch(`${OFFICIAL}/tracks/soundcloud:tracks:${id}/download`, { redirect: 'manual', headers: { authorization: 'OAuth ' + tok, accept: 'application/json; charset=utf-8', 'user-agent': UA } }); } catch (e) { throw err(502, DOWN); }
    if (r.status === 401 && !fresh) continue;
    if ([301, 302, 303, 307, 308].includes(r.status)) return fileUrl(new URL(r.headers.get('location') || '', OFFICIAL).href);
    if (r.ok && /json/i.test(r.headers.get('content-type') || '')) { const j = await r.json().catch(() => null); return j && fileUrl(j.redirectUri || j.url || '') || null; }
    if (r.status === 401 || r.status === 403 || r.status === 404) throw err(403, 'The artist has not made this song free to download');
    if (r.status === 429) throw err(503, 'SoundCloud\'s download limit for this song is reached. Try again later.');
    return null;
  }
  return null;
}

export async function soundcloudRoute(req, env, p, m, { firebaseUser, json, fail }) {
  if (!p.startsWith('/v1/soundcloud/')) return null;
  try {
    if (p === '/v1/soundcloud/peek') {
      if (m !== 'POST') return fail(405, 'Not allowed');
      const user = await firebaseUser(req, env); if (!user) return fail(401, 'Sign in first');
      if (await hit(env, user.uid + ':soundcloud', 30, 600e3) || await hit(env, 'ip:' + clientIp(req) + ':soundcloud', 60, 600e3)) return slowDown(json, 600);
      const body = await req.json().catch(() => ({})) || {}, href = scUrl(body.url);
      if (!href) return fail(400, 'Paste the link of a SoundCloud playlist or album (it starts with https://soundcloud.com/)');
      const set = await readSet(href, env), direct = scDirect(env), tracks = [], skipped = [];
      for (const [pos, it] of set.items.entries()) { if (it.free) tracks.push({ n: tracks.length + 1, pos, title: it.title, artist: it.artist, page: it.page, ...(direct ? { audio: '/v1/soundcloud/file/' + await ticketSign(env, 'soundcloud-file', { k: 'a', i: String(it.id) }) } : {}) }); else skipped.push({ pos, title: it.title, artist: it.artist, why: it.why, page: it.page }); } /* pos and page: the desktop app downloads these itself, on the person's computer (index.html lkReadSc); this server never does */
      return json({ title: set.title, artist: set.artist, kind: set.kind, url: set.url, direct, cover: set.cover ? '/v1/soundcloud/file/' + await ticketSign(env, 'soundcloud-file', { k: 'c', u: set.cover }) : null, tracks, skipped });
    }
    const fm = p.match(/^\/v1\/soundcloud\/file\/([A-Za-z0-9_-]{8,2400}\.[A-Za-z0-9_-]{20,100})$/);
    if (fm) {
      if (m !== 'GET') return fail(405, 'Not allowed');
      if (await hit(env, 'ip:' + clientIp(req) + ':scfile', 120, 600e3)) return slowDown(json, 600);
      const x = await ticketOpen(env, 'soundcloud-file', fm[1]); if (!x) return fail(403, 'This download link has expired. Paste the SoundCloud link again.');
      if (x.k === 'c') { const u = fileUrl(x.u); if (!u) return fail(403, 'Not allowed'); const { type, buf } = await fetchCover(u); return new Response(buf, { headers: { 'content-type': type, 'content-length': String(buf.length), 'cache-control': 'private, max-age=600', ...SAFE } }); }
      if (x.k === 'a' && /^\d{1,20}$/.test(String(x.i))) {
        if (!scDirect(env)) return fail(403, 'SoundCloud gives downloads only to people signed in to SoundCloud. Download the song on SoundCloud, then choose the file.');
        const to = await officialFile(env, x.i); if (!to) return fail(502, 'SoundCloud did not give a file for this song');
        return await fetchAudio(to, SAFE, fileUrl);
      }
      return fail(403, 'Not allowed');
    }
    return fail(404, 'Not found');
  } catch (e) { if (e && e.status) return fail(e.status, e.message); throw e; }
}
