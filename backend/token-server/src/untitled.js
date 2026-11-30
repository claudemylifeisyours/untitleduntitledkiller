// Match to an Untitled link (bh-zipimp). Untitled (untitled.stream) keeps an artist's project with its tracklist and cover. The
// worker reads a public project page. untitled.stream answers servers with Cloudflare's browser check, and /library/project/ pages belong
// to the signed-in Untitled user, so this is only the last-resort path (the web player, and desktop shells before bh-untitled2): a check
// page is a clear error, never an empty result. The desktop app reads the project in the person's own Untitled window (desktop/untitled-win.js).
// Routes:
//   POST /v1/untitled/peek {url}    (signed in) the project's { title, artist, cover, tracks: [{ n, title }] }
//                                   cover is a /v1/untitled/cover/<ticket> path on this worker, or null
//                                   bh-linkadd: also { downloads, accounts } (true / false / null when the page does not say) and, only when the owner turned
//                                   downloads on and did not require accounts, each track's audio as a /v1/untitled/audio/<ticket> path; canImport says so
//   GET  /v1/untitled/audio/<t>     bh-linkadd: that track's file, streamed from the file host the page named (https, never an address inside a network,
//                                   redirects checked at every hop, at most 200 MB, audio only); the ticket is signed here and lasts 20 minutes
//   GET  /v1/untitled/cover/<t>     the cover image: only an image a peek returned (the ticket is signed here and lasts 20 minutes),
//                                   https only, JPEG/PNG/WebP/GIF/AVIF only (never SVG), at most 15 MB
// SSRF: the page fetch only goes to https://untitled.stream (and www.), redirects included, which are followed by hand and
// checked at every hop. The cover fetch only goes to a URL that came out of a peek, never one a client sends, and never to an IP
// address or an internal name. Nothing about the person (name, email, uid) is sent to Untitled.
// The page format: untitled.stream could not be reached while this was written, so the parser tries, in order, embedded JSON
// (__NEXT_DATA__, the Next.js app-router stream self.__next_f, <script type="application/json">, window.__STATE__ = {...}),
// then JSON-LD (MusicAlbum / MusicPlaylist), then og:title / og:image. It is tested against sample pages, not the live site.
import { hit, clientIp, slowDown } from './limits.js';

export const UT_HOSTS = ['untitled.stream', 'www.untitled.stream']; // add a short-link host here if Untitled has one
const PAGE_MAX = 4e6, COVER_MAX = 15 * 1024 * 1024, TICKET_MS = 20 * 60e3, MAX_TRACKS = 300;
const UA = 'Mozilla/5.0 (compatible; CompassMusicPlayer/1.0; +https://compass-tokens.compassmusicplayer.workers.dev)';
const IMG_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif'];
const err = (status, msg) => Object.assign(new Error(msg), { status });

/* ---------- links ---------- */
export function utUrl(s) {
  s = String(s || '').trim(); if (!s || s.length > 2000) return null;
  if (!/^[a-z][a-z0-9+.-]*:/i.test(s)) s = 'https://' + s.replace(/^\/+/, ''); // pasted without https://
  let u; try { u = new URL(s); } catch (e) { return null; }
  if (u.protocol !== 'https:' || u.username || u.password || (u.port && u.port !== '443') || !UT_HOSTS.includes(u.hostname.toLowerCase())) return null;
  u.hash = ''; return u.href;
}
/* a cover can live on Untitled's file host, so any public https host is allowed for it, but never an address inside a network */
export function publicHttps(s, base) {
  let u; try { u = new URL(String(s || ''), base); } catch (e) { return null; }
  if (u.protocol !== 'https:' || u.username || u.password || (u.port && u.port !== '443')) return null;
  const h = u.hostname.toLowerCase().replace(/\.$/, '');
  if (!h.includes('.') || /^[\d.]+$/.test(h) || h.includes(':') || h.startsWith('[') || /(^|\.)(localhost|local|internal|intranet|lan|home|corp|test|invalid|example)$/.test(h)) return null;
  return u.href;
}

/* ---------- reading the page ---------- */
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '–', mdash: '—', hellip: '…', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“' };
export const unent = s => String(s ?? '').replace(/&(#x[0-9a-f]{1,6}|#\d{1,7}|[a-z]{2,8});/gi, (m, k) => { if (k[0] !== '#') return ENT[k.toLowerCase()] ?? m; try { return String.fromCodePoint(k[1] === 'x' || k[1] === 'X' ? parseInt(k.slice(2), 16) : +k.slice(1)); } catch (e) { return m; } });
const clean = (x, n = 200) => typeof x === 'string' ? x.replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n) : typeof x === 'number' && Number.isFinite(x) ? String(x) : '';
const attrs = s => { const o = {}; for (const m of String(s).matchAll(/([a-zA-Z_:][\w:.-]*)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/g)) o[m[1].toLowerCase()] = unent(m[2] ?? m[3] ?? m[4] ?? ''); return o; };
const tryJSON = s => { try { return JSON.parse(s); } catch (e) { return undefined; } };
/* the JSON object or array that starts at s[i], strings and escapes respected */
function balanced(s, i) {
  const open = s[i], close = open === '{' ? '}' : open === '[' ? ']' : null; if (!close) return null;
  let d = 0, q = null;
  for (let j = i; j < s.length && j - i < PAGE_MAX; j++) { const c = s[j];
    if (q) { if (c === '\\') j++; else if (c === q) q = null; continue; }
    if (c === '"' || c === "'") q = c; else if (c === '{' || c === '[') d++; else if (c === '}' || c === ']') { d--; if (!d) return s.slice(i, j + 1); } }
  return null;
}
function pageParts(html) {
  const meta = {}, scripts = [];
  for (const m of html.matchAll(/<meta\b([^>]*)>/gi)) { const a = attrs(m[1]), k = (a.property || a.name || a.itemprop || '').toLowerCase(); if (k && a.content != null && !(k in meta)) meta[k] = a.content; }
  for (const m of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)) scripts.push({ a: attrs(m[1]), body: m[2] });
  const t = html.match(/<title\b[^>]*>([\s\S]*?)<\/title\s*>/i);
  return { meta, scripts, title: t ? unent(t[1]) : '' };
}
/* every JSON value the page carries */
function embedded(scripts) {
  const out = [], flight = [];
  for (const { a, body } of scripts) {
    const type = (a.type || '').toLowerCase();
    if (type === 'application/ld+json') continue;
    if (a.id === '__NEXT_DATA__' || type === 'application/json') { const v = tryJSON(body.trim()); if (v !== undefined) out.push(v); continue; }
    if (type && !/javascript|module/.test(type)) continue;
    for (const m of body.matchAll(/self\.__next_f\.push\(\s*(?=\[)/g)) { const j = balanced(body, m.index + m[0].length), v = j && tryJSON(j); if (Array.isArray(v) && v[0] === 1 && typeof v[1] === 'string') flight.push(v[1]); } // Next.js app router
    for (const m of body.matchAll(/(?:window|self|globalThis)\s*(?:\.\s*([A-Za-z_$][\w$]*)|\[\s*["']([^"']{1,60})["']\s*\])\s*=\s*(?=[{[])/g)) { const j = balanced(body, m.index + m[0].length), v = j && tryJSON(j); if (v !== undefined && v !== null) out.push(v); } // window.__STATE__ = {...}
  }
  if (flight.length) { // "id:payload" lines; a payload may be JSON, or a tag letter and then JSON
    for (const line of flight.join('').split('\n')) { const m = line.match(/^[0-9a-zA-Z]+:([A-Z]{0,2})([[{].*)$/); if (!m) continue; const v = tryJSON(m[2]); if (v !== undefined) out.push(v); }
  }
  return out;
}

/* ---------- finding the project in some JSON ---------- */
const TITLE_K = ['title', 'name', 'track_title', 'trackTitle', 'song_title', 'songTitle', 'display_name', 'displayName', 'filename', 'file_name', 'fileName'];
const POS_K = ['position', 'track_number', 'trackNumber', 'track_no', 'trackNo', 'number', 'order', 'sort_order', 'sortOrder', 'index', 'idx', 'n'];
const TRACKISH = /^(tracks?|songs?|track_?list|tracklist|recordings|audios?|files|items|entries|project_?tracks|projectTracks)$/i;
const NOT_TRACKS = /^(projects?|albums?|playlists?|related|recommended|more|users?|members|collaborators|comments?|followers|following|links|socials?|tags|genres|credits|versions|notifications|nav|menu|breadcrumbs?)$/i;
const AUDIOISH = ['duration', 'length', 'audio', 'audio_url', 'audioUrl', 'stream', 'stream_url', 'streamUrl', 'src', 'url', 'file', 'waveform', 'bpm', 'key', 'mime', 'mimetype', 'mime_type', 'size'];
const pick = (o, ks) => { for (const k of ks) if (o[k] != null && o[k] !== '') return o[k]; return undefined; };
const textOf = v => typeof v === 'string' ? v : v && typeof v === 'object' ? (typeof v.name === 'string' ? v.name : typeof v.title === 'string' ? v.title : typeof v.username === 'string' ? v.username : '') : '';
function inner(el) { if (!el || typeof el !== 'object') return null; for (const k of ['track', 'song', 'item', 'file', 'recording', 'node']) if (el[k] && typeof el[k] === 'object' && !Array.isArray(el[k])) return { ...el[k], _pos: pick(el, POS_K) }; return el; }
function trackTitle(el) { const t = el && pick(el, TITLE_K); if (typeof t !== 'string') return ''; let s = t; if (/\.(mp3|wav|m4a|aac|flac|ogg|opus|aiff?)$/i.test(s)) s = s.replace(/\.[a-z0-9]{2,5}$/i, ''); return clean(s); }
function artistOf(o) {
  const direct = pick(o, ['artist', 'artist_name', 'artistName', 'artists', 'byArtist', 'creator', 'author', 'owner', 'user', 'profile', 'uploader', 'by']);
  if (Array.isArray(direct)) return clean(direct.map(textOf).filter(Boolean).join(', '));
  const t = textOf(direct); if (t) return clean(t);
  return clean(textOf(pick(o, ['artist_display_name', 'artistDisplayName', 'owner_name', 'ownerName', 'username', 'user_name', 'userName'])));
}
function coverOf(o) {
  const v = pick(o, ['cover', 'cover_url', 'coverUrl', 'cover_image', 'coverImage', 'cover_art', 'coverArt', 'artwork', 'artwork_url', 'artworkUrl', 'art', 'art_url', 'image', 'image_url', 'imageUrl', 'picture', 'thumbnail', 'thumbnail_url', 'thumbnailUrl']);
  const s = Array.isArray(v) ? v[0] : v;
  if (typeof s === 'string') return s;
  if (s && typeof s === 'object') { const u = pick(s, ['original', 'full', 'large', 'url', 'src', 'href', 'medium', 'small']); if (typeof u === 'string') return u; if (u && typeof u === 'object') return coverOf({ cover: u }); }
  return '';
}
/* bh-linkadd: has the owner allowed downloads, and do downloads need an account? true / false, or null when the page does not say */
const DL_K = ['allow_downloads', 'allowDownloads', 'downloads_enabled', 'downloadsEnabled', 'download_enabled', 'downloadEnabled', 'enable_downloads', 'enableDownloads', 'downloadable', 'can_download', 'canDownload', 'allow_download', 'allowDownload'];
const ACC_K = ['require_accounts', 'requireAccounts', 'require_account', 'requireAccount', 'requires_account', 'requiresAccount', 'requires_accounts', 'accounts_required', 'accountsRequired', 'account_required', 'accountRequired', 'require_login', 'requireLogin', 'login_required', 'loginRequired', 'require_sign_in', 'requireSignIn', 'signin_required'];
const flag = (o, ks) => { if (!o || typeof o !== 'object') return null; for (const k of ks) { const v = o[k]; if (typeof v === 'boolean') return v; if (v === 0 || v === 1 || v === 'true' || v === 'false') return v === 1 || v === 'true'; } return null; };
const FLAG_BOX = ['settings', 'options', 'downloads', 'download', 'sharing', 'permissions', 'privacy', 'access'];
function flagsOf(o, depth = 0) {
  let d = flag(o, DL_K), a = flag(o, ACC_K); if (!o || typeof o !== 'object' || depth > 2) return { downloads: d, accounts: a };
  for (const k of FLAG_BOX) { const x = o[k]; if (!x || typeof x !== 'object' || Array.isArray(x)) continue; const y = flagsOf(x, depth + 1);
    if (d == null) d = y.downloads != null ? y.downloads : (k === 'downloads' || k === 'download') ? flag(x, ['enabled', 'allowed', 'on']) : null;
    if (a == null) a = y.accounts != null ? y.accounts : flag(x, ['accounts', 'login']); }
  return { downloads: d, accounts: a };
}
const AUDIO_K = ['download_url', 'downloadUrl', 'download', 'file_url', 'fileUrl', 'audio_url', 'audioUrl', 'audio', 'stream_url', 'streamUrl', 'src', 'url', 'file'];
function audioOf(el) { for (const k of AUDIO_K) { let v = el && el[k]; if (v && typeof v === 'object' && !Array.isArray(v)) v = v.url || v.src || v.href; if (typeof v === 'string' && v && !/^(data|blob|javascript):/i.test(v)) return v; } return ''; }
function scoreList(key, arr) {
  if (!Array.isArray(arr) || !arr.length || arr.length > 2000) return null;
  const els = arr.map(inner); const named = els.filter(e => e && trackTitle(e)); if (named.length < Math.max(1, arr.length * 0.6)) return null;
  let s = named.length; if (TRACKISH.test(key)) s += 6; if (/^(tracks?|songs?|track_?list|tracklist)$/i.test(key)) s += 6; if (NOT_TRACKS.test(key)) s -= 20;
  s += named.reduce((a, e) => a + (AUDIOISH.some(k => e[k] != null) ? 0.5 : 0), 0);
  return { s, els: named };
}
function bestProject(root) {
  let best = null, seen = 0; const stack = [[root, 0]];
  while (stack.length && seen < 200000) { const [o, d] = stack.pop(); seen++; if (!o || typeof o !== 'object' || d > 60) continue;
    if (Array.isArray(o)) { for (const x of o) if (x && typeof x === 'object') stack.push([x, d + 1]); continue; }
    for (const [k, v] of Object.entries(o)) {
      if (Array.isArray(v)) { const sc = scoreList(k, v); if (sc) { const title = clean(textOf(pick(o, ['title', 'name', 'project_title', 'projectTitle']))); let s = sc.s + (title ? 3 : 0) + (coverOf(o) ? 2 : 0) + (artistOf(o) ? 2 : 0);
        if (!best || s > best.s) best = { s, title, artist: artistOf(o), cover: coverOf(o), els: sc.els, flags: flagsOf(o) }; } }
      else if (k === 'tracks' && v && typeof v === 'object' && Array.isArray(v.items || v.data || v.nodes || v.edges)) { const arr = v.items || v.data || v.nodes || v.edges; const sc = scoreList('tracks', arr); if (sc) { const title = clean(textOf(pick(o, ['title', 'name']))); const s = sc.s + (title ? 3 : 0) + 2; if (!best || s > best.s) best = { s, title, artist: artistOf(o), cover: coverOf(o), els: sc.els, flags: flagsOf(o) }; } }
      if (v && typeof v === 'object') stack.push([v, d + 1]); }
  }
  return best;
}
function ordered(els) {
  const pos = els.map(e => { const p = e._pos ?? pick(e, POS_K); const n = typeof p === 'string' ? parseInt(p, 10) : p; return Number.isFinite(n) ? n : null; });
  const idx = els.map((e, i) => i), all = pos.every(p => p != null) && new Set(pos).size === pos.length;
  if (all) idx.sort((a, b) => pos[a] - pos[b]);
  return idx.slice(0, MAX_TRACKS).map((i, k) => ({ n: k + 1, title: trackTitle(els[i]), ...(audioOf(els[i]) ? { audio: audioOf(els[i]) } : {}) }));
}

/* ---------- JSON-LD ---------- */
function ldNodes(v, out = [], d = 0) { if (!v || typeof v !== 'object' || d > 8) return out; if (Array.isArray(v)) { v.forEach(x => ldNodes(x, out, d + 1)); return out; } out.push(v); if (v['@graph']) ldNodes(v['@graph'], out, d + 1); return out; }
const ldType = n => [].concat(n['@type'] || []).map(String);
function fromLd(scripts) {
  const nodes = []; for (const { a, body } of scripts) if ((a.type || '').toLowerCase() === 'application/ld+json') { const v = tryJSON(body.trim()); if (v !== undefined) ldNodes(v, nodes); }
  const n = nodes.find(x => ldType(x).some(t => /^(MusicAlbum|MusicPlaylist)$/.test(t))) || nodes.find(x => ldType(x).some(t => /^(MusicRecording|CreativeWork|ItemList)$/.test(t)) && (x.track || x.itemListElement));
  if (!n) return null;
  let list = n.track || n.tracks || n.itemListElement || [];
  if (list && !Array.isArray(list)) list = list.itemListElement || [list];
  const els = list.map(x => { const it = x && x.item && typeof x.item === 'object' ? x.item : x; return it && { title: textOf(it), _pos: x && x.position != null ? +x.position : it && it.position != null ? +it.position : null }; }).filter(x => x && clean(x.title));
  const img = Array.isArray(n.image) ? n.image[0] : n.image;
  return { title: clean(textOf(n)), artist: clean([].concat(n.byArtist || n.author || n.creator || []).map(textOf).filter(Boolean).join(', ')), cover: typeof img === 'string' ? img : img && (img.url || img.contentUrl) || '', els };
}

/* ---------- og: tags ---------- */
function fromOg(meta, title) {
  let t = clean(meta['og:title'] || meta['twitter:title'] || title || ''), artist = clean(meta['music:musician:name'] || meta['og:music:artist'] || meta['author'] || '');
  t = t.replace(/\s*[|·•–—-]\s*untitled(\.stream)?\s*$/i, '').trim();
  const by = t.match(/^(.+?)\s+by\s+(.+)$/i); if (by && !artist) { t = by[1].trim(); artist = by[2].trim(); }
  return { title: t, artist, cover: meta['og:image:secure_url'] || meta['og:image'] || meta['og:image:url'] || meta['twitter:image'] || meta['twitter:image:src'] || '', els: [] };
}

/* the page, read: { title, artist, cover (absolute URL or ''), tracks, via } or null when nothing could be read */
export function parseUntitled(html, pageUrl) {
  const P = pageParts(String(html || '')), found = [];
  for (const v of embedded(P.scripts)) { const b = bestProject(v); if (b) found.push({ ...b, via: 'json' }); }
  found.sort((a, b) => b.s - a.s);
  const ld = fromLd(P.scripts), og = fromOg(P.meta, P.title);
  const srcs = [...found.slice(0, 1), ...(ld ? [{ ...ld, via: 'jsonld' }] : []), { ...og, via: 'og' }];
  const main = srcs.find(x => x.els && x.els.length) || srcs.find(x => x.title) || null;
  if (!main) return null;
  const out = { title: main.title, artist: main.artist, cover: main.cover, tracks: main.els && main.els.length ? ordered(main.els) : [], via: main.via, downloads: main.flags ? main.flags.downloads : null, accounts: main.flags ? main.flags.accounts : null };
  for (const x of srcs) { if (!out.title && x.title) out.title = x.title; if (!out.artist && x.artist) out.artist = x.artist; if (!out.cover && x.cover) out.cover = x.cover; }
  out.cover = out.cover ? publicHttps(unent(out.cover), pageUrl) || '' : '';
  for (const t of out.tracks) if (t.audio) { const u = publicHttps(unent(t.audio), pageUrl); if (u) t.audio = u; else delete t.audio; } // bh-linkadd: only a public https file address is kept
  if (!out.title && !out.tracks.length) return null;
  return out;
}

/* ---------- fetching ---------- */
async function capped(r, max) {
  const len = +r.headers.get('content-length'); if (len > max) return null; if (!r.body) return new Uint8Array(await r.arrayBuffer());
  const rd = r.body.getReader(), parts = []; let n = 0;
  for (;;) { const { done, value } = await rd.read(); if (done) break; n += value.length; if (n > max) { try { await rd.cancel(); } catch (e) { } return null; } parts.push(value); }
  const out = new Uint8Array(n); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; } return out;
}
async function hops(url, check, headers) { // redirects followed by hand: every hop has to pass check()
  let u = url;
  for (let i = 0; i < 5; i++) {
    let r; try { r = await fetch(u, { redirect: 'manual', headers }); } catch (e) { throw err(502, 'Untitled could not be reached. Try again in a moment.'); }
    if ([301, 302, 303, 307, 308].includes(r.status)) { const loc = r.headers.get('location'); let nx = null; try { nx = loc && check(new URL(loc, u).href); } catch (e) { } if (!nx) throw err(400, 'That link leads away from Untitled'); u = nx; continue; }
    return { r, url: u };
  }
  throw err(502, 'That link redirects too many times');
}
/* bh-untitled2: untitled.stream answers servers with Cloudflare's browser check (403, cf-mitigated: challenge, "Just a moment..."). That is
   never got round: the look-up says so plainly, and the desktop app reads the project in the person's own Untitled window instead. */
const CHALLENGE = /<title[^>]*>\s*just a moment|\/cdn-cgi\/challenge-platform\/|cf-chl-|cf_chl_/i;
const CHALLENGE_MSG = 'Untitled asks every browser to pass a security check and to sign in, so its pages cannot be read from here. Untitled links can be matched in the desktop app.';
const challenged = r => /challenge/i.test(r.headers.get('cf-mitigated') || '');
export async function peek(url) {
  const href = utUrl(url); if (!href) throw err(400, 'Paste a link to a project on untitled.stream (it starts with https://untitled.stream/)');
  const { r, url: at } = await hops(href, utUrl, { 'user-agent': UA, accept: 'text/html,application/xhtml+xml', 'accept-language': 'en' });
  if (r.status === 404 || r.status === 410) throw err(404, 'Untitled has no project at that link. Check that the link is right and the project is shared.');
  if (challenged(r) || ((r.status === 403 || r.status === 429 || r.status === 503) && CHALLENGE.test(new TextDecoder().decode(await capped(r, 3e5) || new Uint8Array(0))))) throw err(503, CHALLENGE_MSG);
  if (r.status === 401 || r.status === 403) throw err(403, 'That project is private on Untitled. Ask for a share link, or make it public.');
  if (!r.ok) throw err(502, 'Untitled did not answer (' + r.status + '). Try again in a moment.');
  if (!/text\/html|application\/xhtml/i.test(r.headers.get('content-type') || '')) throw err(422, 'That link is not an Untitled project page');
  const buf = await capped(r, PAGE_MAX); if (!buf) throw err(422, 'That page is too large to read');
  const html = new TextDecoder().decode(buf); if (/<title[^>]*>\s*just a moment/i.test(html)) throw err(503, CHALLENGE_MSG);
  const got = parseUntitled(html, at);
  if (!got) throw err(422, 'Compass Music Player could not read a project on that page. Check that it is a project link and that it is shared.');
  return { ...got, url: at };
}

/* ---------- tickets ---------- */
const b64u = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64u = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), c => c.charCodeAt(0));
let keyP = null, keyFor = null;
function key(env) { if (!keyP || keyFor !== env.TOKEN_KEY) { keyFor = env.TOKEN_KEY; const { d } = JSON.parse(env.TOKEN_KEY); keyP = crypto.subtle.digest('SHA-256', new TextEncoder().encode('untitled-cover:' + d)).then(raw => crypto.subtle.importKey('raw', raw, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify'])); } return keyP; }
/* bh-linkadd: the same signed, 20-minute tickets for other things (a track's file, SoundCloud): salt keeps one kind of ticket from opening another */
export async function ticketSign(env, salt, obj, now = Date.now()) { const k = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(salt + ':' + JSON.parse(env.TOKEN_KEY).d)).then(raw => crypto.subtle.importKey('raw', raw, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify'])), body = b64u(new TextEncoder().encode(JSON.stringify({ ...obj, e: now + TICKET_MS }))); return body + '.' + b64u(await crypto.subtle.sign('HMAC', k, new TextEncoder().encode(body))); }
export async function ticketOpen(env, salt, t, now = Date.now()) {
  const [body, sig, extra] = String(t || '').split('.'); if (!body || !sig || extra !== undefined || t.length > 3000) return null;
  const k = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(salt + ':' + JSON.parse(env.TOKEN_KEY).d)).then(raw => crypto.subtle.importKey('raw', raw, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']));
  let ok = false; try { ok = await crypto.subtle.verify('HMAC', k, unb64u(sig), new TextEncoder().encode(body)); } catch (e) { } if (!ok) return null;
  try { const x = JSON.parse(new TextDecoder().decode(unb64u(body))); return x && x.e > now ? x : null; } catch (e) { return null; }
}
export async function coverTicket(env, url, now = Date.now()) { const body = b64u(new TextEncoder().encode(JSON.stringify({ u: url, e: now + TICKET_MS }))); return body + '.' + b64u(await crypto.subtle.sign('HMAC', await key(env), new TextEncoder().encode(body))); }
export async function coverCheck(env, t, now = Date.now()) {
  const [body, sig, extra] = String(t || '').split('.'); if (!body || !sig || extra !== undefined || t.length > 3000) return null;
  let ok = false; try { ok = await crypto.subtle.verify('HMAC', await key(env), unb64u(sig), new TextEncoder().encode(body)); } catch (e) { } if (!ok) return null;
  try { const x = JSON.parse(new TextDecoder().decode(unb64u(body))); return x && x.e > now && publicHttps(x.u) ? x : null; } catch (e) { return null; }
}
const sniff = b => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff ? 'image/jpeg' : b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 ? 'image/png' : b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46 ? 'image/gif' : String.fromCharCode(...b.slice(0, 4)) === 'RIFF' && String.fromCharCode(...b.slice(8, 12)) === 'WEBP' ? 'image/webp' : String.fromCharCode(...b.slice(4, 12)).startsWith('ftypavi') ? 'image/avif' : '';
export async function fetchCover(url) {
  const { r } = await hops(url, u => publicHttps(u), { 'user-agent': UA, accept: IMG_TYPES.join(',') });
  if (!r.ok) throw err(502, 'The cover could not be downloaded from Untitled');
  const ct = (r.headers.get('content-type') || '').toLowerCase().split(';')[0].trim();
  if (ct && !IMG_TYPES.includes(ct) && ct !== 'application/octet-stream' && ct !== 'binary/octet-stream') throw err(415, 'The cover on Untitled is not a picture Compass Music Player can use');
  const buf = await capped(r, COVER_MAX); if (!buf) throw err(413, 'The cover on Untitled is larger than 15 MB');
  const type = sniff(buf); if (!type) throw err(415, 'The cover on Untitled is not a JPEG, PNG, WebP, GIF or AVIF picture');
  return { type, buf };
}

/* bh-linkadd: a track's file, streamed through (never held in memory here). The size has to be known and at most 200 MB. */
export const AUDIO_MAX = 200 * 1024 * 1024;
const AUDIO_EXT = { 'audio/mpeg': 'mp3', 'audio/mp3': 'mp3', 'audio/wav': 'wav', 'audio/x-wav': 'wav', 'audio/wave': 'wav', 'audio/vnd.wave': 'wav', 'audio/flac': 'flac', 'audio/x-flac': 'flac', 'audio/ogg': 'ogg', 'audio/opus': 'opus', 'audio/mp4': 'm4a', 'audio/x-m4a': 'm4a', 'audio/m4a': 'm4a', 'audio/aac': 'aac', 'audio/aiff': 'aif', 'audio/x-aiff': 'aif', 'video/mp4': 'm4a' };
export function audioExt(ct, disp, url) {
  const m = /filename\*?=(?:UTF-8'')?"?([^";]+)"?/i.exec(disp || ''), n = (m ? decodeURIComponent(m[1]) : '') || String(url || '').split('?')[0], e = (/\.([a-z0-9]{2,5})$/i.exec(n) || [])[1];
  if (e && /^(mp3|wav|flac|ogg|opus|m4a|aac|aif|aiff|wave)$/i.test(e)) return e.toLowerCase().replace('wave', 'wav'); return AUDIO_EXT[String(ct || '').toLowerCase().split(';')[0].trim()] || '';
}
export async function audioResponse(r, url, SAFE) {
  if (!r.ok) throw err(502, 'The file could not be downloaded (' + r.status + ')');
  const ct = (r.headers.get('content-type') || '').toLowerCase().split(';')[0].trim(), len = +r.headers.get('content-length');
  if (!(/^audio\//.test(ct) || ct === 'application/octet-stream' || ct === 'binary/octet-stream' || ct === 'video/mp4')) throw err(415, 'That file is not audio');
  if (!(len > 0)) throw err(413, 'The size of the file is not known, so it is not downloaded'); if (len > AUDIO_MAX) throw err(413, 'That file is larger than 200 MB');
  const ext = audioExt(ct, r.headers.get('content-disposition'), url) || (ct.startsWith('audio/') ? 'mp3' : '');
  return new Response(r.body, { headers: { 'content-type': ct.startsWith('audio/') || ct === 'video/mp4' ? ct : 'application/octet-stream', 'content-length': String(len), 'x-file-ext': ext, 'access-control-expose-headers': 'x-file-ext', 'cache-control': 'private, max-age=600', ...SAFE } });
}
export async function fetchAudio(url, SAFE, check = u => publicHttps(u)) {
  const { r, url: at } = await hops(url, check, { 'user-agent': UA, accept: 'audio/*,application/octet-stream;q=0.8' }); return audioResponse(r, at, SAFE);
}

/* ---------- routes ---------- */
export async function untitledRoute(req, env, p, m, { firebaseUser, json, fail }) {
  if (!p.startsWith('/v1/untitled/')) return null;
  const SAFE = { 'x-content-type-options': 'nosniff', 'content-security-policy': "default-src 'none'; sandbox", 'access-control-allow-origin': '*' };
  try {
    if (p === '/v1/untitled/peek') {
      if (m !== 'POST') return fail(405, 'Not allowed');
      const user = await firebaseUser(req, env); if (!user) return fail(401, 'Sign in first');
      if (await hit(env, user.uid + ':untitled', 30, 600e3) || await hit(env, 'ip:' + clientIp(req) + ':untitled', 60, 600e3)) return slowDown(json, 600);
      const body = await req.json().catch(() => ({})) || {};
      const got = await peek(body.url);
      const can = got.downloads === true && got.accounts === false && got.tracks.some(t => t.audio); // bh-linkadd: files only when downloads are on and no account is needed
      const tracks = await Promise.all(got.tracks.map(async t => ({ n: t.n, title: t.title, ...(can && t.audio ? { audio: '/v1/untitled/audio/' + await ticketSign(env, 'untitled-audio', { u: t.audio }) } : {}) })));
      return json({ title: got.title, artist: got.artist, cover: got.cover ? '/v1/untitled/cover/' + await coverTicket(env, got.cover) : null, tracks, url: got.url, via: got.via, downloads: got.downloads, accounts: got.accounts, canImport: can });
    }
    const am = p.match(/^\/v1\/untitled\/audio\/([A-Za-z0-9_-]{8,2400}\.[A-Za-z0-9_-]{20,100})$/);
    if (am) {
      if (m !== 'GET') return fail(405, 'Not allowed');
      if (await hit(env, 'ip:' + clientIp(req) + ':utaudio', 120, 600e3)) return slowDown(json, 600);
      const x = await ticketOpen(env, 'untitled-audio', am[1]); if (!x || !publicHttps(x.u)) return fail(403, 'This download link has expired. Look up the Untitled link again.');
      return await fetchAudio(x.u, SAFE);
    }
    const cm = p.match(/^\/v1\/untitled\/cover\/([A-Za-z0-9_-]{8,2400}\.[A-Za-z0-9_-]{20,100})$/);
    if (cm) {
      if (m !== 'GET') return fail(405, 'Not allowed');
      if (await hit(env, 'ip:' + clientIp(req) + ':utcover', 60, 600e3)) return slowDown(json, 600);
      const x = await coverCheck(env, cm[1]); if (!x) return fail(403, 'This cover link has expired. Look up the Untitled link again.');
      const { type, buf } = await fetchCover(x.u);
      return new Response(buf, { headers: { 'content-type': type, 'content-length': String(buf.length), 'cache-control': 'private, max-age=600', ...SAFE } });
    }
    return fail(404, 'Not found');
  } catch (e) { if (e && e.status) return fail(e.status, e.message); throw e; }
}
