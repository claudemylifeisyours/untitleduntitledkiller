// Add to Library by link, SoundCloud side (bh-linkadd). A SoundCloud playlist or album link becomes a list of the songs the artist made free to
// download, with their titles, their order and the cover. Songs the artist did not make free to download are never fetched: they come back in
// "skipped" so the app can list them. Nothing about the person (name, email, uid) is sent to SoundCloud. No YouTube, no other site.
// Routes:
//   POST /v1/soundcloud/peek {url}   (signed in) { title, artist, kind, url, cover, tracks: [{ n, title, artist, audio }], skipped: [{ title, why }] }
//                                    audio is a /v1/soundcloud/file/<ticket> path; cover is one too, or null
//   GET  /v1/soundcloud/file/<t>     a song's original download or the cover, streamed (the ticket is signed here and lasts 20 minutes)
// The worker needs SoundCloud's public client id as the secret SOUNDCLOUD_CLIENT_ID (wrangler secret put SOUNDCLOUD_CLIENT_ID). Without it the
// routes answer 503 with one plain line. Only soundcloud.com links are read; every address that comes back from SoundCloud (a download's
// redirect, the artwork) has to be https on sndcdn.com, soundcloud.com or Amazon's file host, and never an address inside a network.
import { hit, clientIp, slowDown } from './limits.js';
import { ticketSign, ticketOpen, fetchAudio, fetchCover, publicHttps } from './untitled.js';

export const SC_HOSTS = ['soundcloud.com', 'www.soundcloud.com', 'm.soundcloud.com', 'on.soundcloud.com'];
const API = 'https://api-v2.soundcloud.com', MAX_TRACKS = 100, UA = 'Mozilla/5.0 (compatible; CompassMusicPlayer/1.0; +https://compass-tokens.compassmusicplayer.workers.dev)';
const FILE_HOST = /(^|\.)(sndcdn\.com|soundcloud\.com|amazonaws\.com)$/i;
const err = (status, msg) => Object.assign(new Error(msg), { status });
const clean = (x, n = 200) => typeof x === 'string' ? x.replace(/[\u0000-\u001f\u007f‪-‮⁦-⁩]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n) : '';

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

async function api(path, id) {
  let r; try { r = await fetch(API + path + (path.includes('?') ? '&' : '?') + 'client_id=' + encodeURIComponent(id), { headers: { 'user-agent': UA, accept: 'application/json' } }); } catch (e) { throw err(502, 'SoundCloud could not be reached. Try again in a moment.'); }
  if (r.status === 404 || r.status === 410) throw err(404, 'SoundCloud has no playlist or album at that link. Check that the link is right and that it is public.');
  if (r.status === 401 || r.status === 403) throw err(502, 'SoundCloud did not accept the request. Try again later.');
  if (r.status === 429) throw err(503, 'SoundCloud is busy. Try again in a few minutes.');
  if (!r.ok) throw err(502, 'SoundCloud did not answer (' + r.status + '). Try again in a moment.');
  try { return await r.json(); } catch (e) { throw err(502, 'SoundCloud sent something that could not be read'); }
}
/* a short link (on.soundcloud.com) leads to the page: followed by hand, every hop on soundcloud.com */
async function expand(href) {
  let u = href; for (let i = 0; i < 4; i++) { const h = new URL(u).hostname.toLowerCase(); if (h !== 'on.soundcloud.com') return u;
    let r; try { r = await fetch(u, { redirect: 'manual', headers: { 'user-agent': UA } }); } catch (e) { throw err(502, 'SoundCloud could not be reached. Try again in a moment.'); }
    const loc = r.headers.get('location'); const nx = [301, 302, 303, 307, 308].includes(r.status) && loc ? scUrl(new URL(loc, u).href) : null; if (!nx) throw err(400, 'That SoundCloud link could not be followed'); u = nx; }
  throw err(400, 'That SoundCloud link redirects too many times');
}

/* the playlist as { title, artist, kind, cover (absolute https or ''), items: [{ title, artist, id, free, why }] } */
export async function readSet(href, clientId) {
  const pl = await api('/resolve?url=' + encodeURIComponent(await expand(href)), clientId);
  if (!pl || pl.kind !== 'playlist' && pl.kind !== 'system-playlist') throw err(400, pl && pl.kind === 'track' ? 'That is a single song. Paste the link of a playlist or an album.' : pl && pl.kind === 'user' ? 'That is an artist page. Paste the link of a playlist or an album.' : 'Paste the link of a SoundCloud playlist or album.');
  let list = Array.isArray(pl.tracks) ? pl.tracks.slice(0, MAX_TRACKS) : []; if (!list.length) throw err(422, 'That playlist has no songs.');
  const need = list.filter(t => t && t.id && !t.title).map(t => t.id);
  if (need.length) { const have = new Map(); for (let i = 0; i < need.length; i += 30) for (const t of (await api('/tracks?ids=' + need.slice(i, i + 30).join(','), clientId)) || []) if (t && t.id) have.set(t.id, t); list = list.map(t => t && !t.title ? have.get(t.id) || t : t); }
  const items = list.filter(t => t && t.id).map(t => {
    const title = clean(t.title) || 'Untitled', artist = clean(t.publisher_metadata && t.publisher_metadata.artist || t.user && t.user.username || ''), free = t.downloadable === true && t.has_downloads_left !== false && t.policy !== 'BLOCK';
    return { id: t.id, title, artist, free, why: free ? '' : t.downloadable === true ? 'Its download limit is reached' : 'The artist did not make it free to download', art: t.artwork_url || '' };
  });
  const cover = fileUrl(bigArt(pl.artwork_url || (items.find(x => x.art) || {}).art || (pl.user && pl.user.avatar_url) || '')) || '';
  return { title: clean(pl.title) || 'SoundCloud playlist', artist: clean(pl.user && pl.user.username || ''), kind: pl.is_album || pl.set_type === 'album' ? 'album' : 'playlist', cover, items };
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
      if (!env.SOUNDCLOUD_CLIENT_ID) return fail(503, 'Adding from SoundCloud is not available yet.');
      const set = await readSet(href, env.SOUNDCLOUD_CLIENT_ID), tracks = [], skipped = [];
      for (const it of set.items) { if (it.free) tracks.push({ n: tracks.length + 1, title: it.title, artist: it.artist, audio: '/v1/soundcloud/file/' + await ticketSign(env, 'soundcloud-file', { k: 'a', i: String(it.id) }) }); else skipped.push({ title: it.title, why: it.why }); }
      return json({ title: set.title, artist: set.artist, kind: set.kind, url: href, cover: set.cover ? '/v1/soundcloud/file/' + await ticketSign(env, 'soundcloud-file', { k: 'c', u: set.cover }) : null, tracks, skipped });
    }
    const fm = p.match(/^\/v1\/soundcloud\/file\/([A-Za-z0-9_-]{8,2400}\.[A-Za-z0-9_-]{20,100})$/);
    if (fm) {
      if (m !== 'GET') return fail(405, 'Not allowed');
      if (await hit(env, 'ip:' + clientIp(req) + ':scfile', 120, 600e3)) return slowDown(json, 600);
      const x = await ticketOpen(env, 'soundcloud-file', fm[1]); if (!x) return fail(403, 'This download link has expired. Paste the SoundCloud link again.');
      if (x.k === 'c') { const u = fileUrl(x.u); if (!u) return fail(403, 'Not allowed'); const { type, buf } = await fetchCover(u); return new Response(buf, { headers: { 'content-type': type, 'content-length': String(buf.length), 'cache-control': 'private, max-age=600', ...SAFE } }); }
      if (x.k === 'a' && /^\d{1,20}$/.test(String(x.i)) && env.SOUNDCLOUD_CLIENT_ID) {
        /* the original file of a track the artist made free to download: SoundCloud answers with its address (JSON) or a redirect to it */
        let r; try { r = await fetch(`${API}/tracks/${x.i}/download?client_id=${encodeURIComponent(env.SOUNDCLOUD_CLIENT_ID)}`, { redirect: 'manual', headers: { 'user-agent': UA, accept: 'application/json' } }); } catch (e) { return fail(502, 'SoundCloud could not be reached. Try again in a moment.'); }
        let to = null; if ([301, 302, 303, 307, 308].includes(r.status)) to = fileUrl(new URL(r.headers.get('location') || '', API).href);
        else if (r.ok && /json/i.test(r.headers.get('content-type') || '')) { const j = await r.json().catch(() => null); to = j && fileUrl(j.redirectUri || j.url || ''); }
        else if (r.status === 401 || r.status === 403 || r.status === 404) return fail(403, 'The artist has not made this song free to download');
        if (!to) return fail(502, 'SoundCloud did not give a file for this song');
        return await fetchAudio(to, SAFE, fileUrl);
      }
      return fail(403, 'Not allowed');
    }
    return fail(404, 'Not found');
  } catch (e) { if (e && e.status) return fail(e.status, e.message); throw e; }
}
