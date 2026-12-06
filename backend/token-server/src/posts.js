// Posts for the Social page, like X (migration 022). Kept in D1; pictures in R2 under pub/posts/<uid>/<random>.<ext>.
// Who sees a post follows its author's profile (src/profiles.js): a public profile's posts are readable by anyone, signed out
// too; a private profile's only by its approved followers and itself. A block (either way) hides posts both ways.
//   POST   /v1/posts {text, media: [{data: 'data:image/(webp|jpeg|png);base64,...'}], release?, reply_to?}   → { ok, post }   (signed in, needs a @handle)
//          text up to 500 characters; up to 4 pictures of up to 1.5 MB each (checked by their bytes, not their names); release = a listed Store release
//   GET    /v1/feed?tab=following&cursor=    → { posts, next }: your posts and those of people you follow (approved), newest first   (signed in)
//          tab=friends: only friends' posts (mutual follows), newest first. tab=foryou: ranked (src/rank.js), the cursor holds the
//          moment it was ranked for, so the pages that follow come from the same ranking. No tab = following (older apps).
//          Muted people (024) are left out of every tab and of Explore.
//   GET    /v1/u/:handle/posts?cursor=       → { posts, next }: someone's posts, newest first                                       (optional)
//   GET    /v1/posts/:id                     → { post, replies } (replies oldest first)                                             (optional)
//   DELETE /v1/posts/:id                     the author or an admin; its pictures and likes go with it
//   POST   /v1/posts/:id/like, DELETE /v1/posts/:id/like   → { ok, liked, likes }
//   GET    /v1/pub/posts/:uid/:file          a post's picture, cached for a year                                                    (public)
// Song posts (migration 023; artist profiles only, profiles.artist_on = 1):
//   POST   /v1/posts/audio {size}            -> { id, part }: start uploading a song (up to 50 MB; mp3, m4a/aac, wav, flac, ogg by their bytes)
//   PUT    /v1/posts/audio/:id/:n            part n (1, 2, ...): the raw bytes, or JSON { data: base64 } (the desktop page can only send JSON).
//                                            Every part but the last is exactly `part` bytes (5 MiB); R2 multipart underneath.
//   POST   /v1/posts/audio/:id/done          -> { audio, size, type }: all parts in. Not posted within a day, it is deleted (postsCleanup, hourly).
//   POST   /v1/posts {..., song: { audio, title, duration, cover?: { data }, theme? }}   the song goes with the post (text may then be empty)
//          theme: { kind: 'current' } (the viewer's own theme; the default) | { kind: 'project' | 'custom', accent, bg, bg2?, text, name? } (#rrggbb)
//   GET    /v1/pub/songs/:uid/:file          the audio, public under a name nobody can guess, cached for a year, with Range for seeking
// Big songs (bh-feed-earth): over 20 MB the app compresses the song to an MP3 (320 kbps, else 256 or 192) for the post's player and
// uploads the untouched file as the post's original, which is private (R2 orig/songs/<uid>/<random>.<ext>, never under pub/):
//   POST   /v1/posts/audio {size, original: true}   start uploading an original (up to 500 MB); parts and done as above
//   POST   /v1/posts {..., song: { audio, original?: id, download?: true, ... }}   audio is the playable file (never an original),
//                                            original the private one; download lets listeners download the song (the poster always can)
//   POST   /v1/posts/:id/download {file: 'song' | 'original'}   -> { url, name, size, type }: a link for 30 minutes (signed, works without
//                                            sign-in headers so any app can save it). Only when the post allows downloads (or is yours),
//                                            and only for people who can see the post (blocks and private profiles as everywhere else).
//   GET    /v1/pub/songdl/:token             the file, as an attachment. The post is checked again (deleted, blocked, made private: 404).
//          A song post says song.download (allowed), song.size and song.original: { size, type, lossless } | null (no link: ask for one).
//   POST   /v1/posts/:id/play {source}       count a play once a listener has heard ~30 s (or all of a shorter song): one per listener,
//                                            song and UTC day; the poster's own plays don't count. source: feed, profile, thread, library
//   POST   /v1/posts/:id/save, DELETE        add the song to your library / remove it   -> { ok, saved, saves }
//   GET    /v1/me/saves                      songs you added: { saves: [{ post, at, title, artist, handle, gone, song }] } (gone: post removed or hidden)
//   GET    /v1/posts/:id/stats?days=7|30     the poster (or an admin) only: plays, unique listeners, library adds, likes, per day and by source.
//                                            Totals and counts only: nobody, the poster included, gets listener identities.
//   GET    /v1/me/songs?days=7|30            the same per song, for the artist profile tab
// A post: { id, author: { handle, name, avatar, verified, founder }, text, media: [{ url, w, h }], release: { id, title, artist, cover } | null,
//           song: { url, type, title, artist, duration, cover, theme, plays, saves, saved } | null,
//           reply_to, created, likes, liked, replies }. Lists and replies leave out replies (feed, profile) and authors without a @handle.
// A song's play count is public, like views on X; who listened is not.
// The Social page's sidebar (bh-songposts):
//   GET    /v1/explore?cursor=               -> { posts, next, people, songs }: recent posts from public profiles; on the first page also people
//                                            to follow (most followed first) and the most played songs of the last 7 days      (optional)
//   GET    /v1/notifications?cursor=         -> { items: [{ kind: like|reply|follow|request, at, who, post?, reply? }], next }   (signed in)
//                                            made from likes and replies on your posts and follows of you; blocks hide them both ways
// bh-social-x (migration 025, src/feed2.js): a post also has reposts, reposted, quotes, quote (the embedded post), bookmarked, views,
//   edited, poll, thread ({ root, n, count? }) and preview (a link card); Following, Friends and a profile's Posts tab mix in reposts
//   (repost: { by, at }); GET /v1/u/:handle/posts takes ?tab=posts|replies|media|likes|songs and gives the pinned post on page one;
//   notifications add repost, quote and mention, and leave out people you muted; Explore's first page adds trending.
// Before migrations 022/023/025 are applied the tables are missing: every route here then answers 503 { code: 'feed_not_ready' }.
import { pngSize, jpegSize, webpSize, getProfileByHandle, relation, isFounder } from './profiles.js';
import { artistNames } from './artists.js';
import { onlineViews } from './presence.js';
import { hit, clientIp, slowDown, parseRange } from './limits.js';
import { mutesOn, notMuted } from './profiles.js';
import { areFriends, friendsAmong } from './friends.js'; // C1 / C2
import { rankForYou, rankCursor, readRankCursor } from './rank.js';
import { communityPostOk, communityBadges } from './communities.js'; // posting into a community (036)
import { veteranBadges } from './badges.js'; // CMP Veterans badge (038)
import { streamNotifQueries } from './stream.js'; // tips and timed comments in Notifications (036)
import { extrasFor, pollOut, extrasOnCreate, extrasOnDelete, previewLater, followingFeed, profileTab, notifQueries, trending, cleanPoll, THREAD_MAX } from './feed2.js'; // bh-social-x (025)
import { previewOut } from './linkpreview.js';

export const MAX_TEXT = 500, MAX_MEDIA = 4, MAX_PIC = 1.5 * 1024 * 1024, PAGE = 20, MAX_REPLIES = 200, MAX_SIDE = 8192;
const EXT_TYPES = { webp: 'image/webp', jpg: 'image/jpeg', png: 'image/png' };
const MAX_BODY = (MAX_MEDIA + 1) * (Math.ceil(MAX_PIC * 4 / 3) + 64) + 16 * 1024; // four base64 pictures, a song cover and the text
export const MAX_SONG = 50 * 1024 * 1024, PART = 5 * 1024 * 1024, AUDIO_TTL = 864e5, MAX_TITLE = 100;
export const MAX_ORIG = 500 * 1024 * 1024, DL_TTL = 30 * 60e3; // bh-feed-earth: a big song's original, and how long a download link works
const isVid = A => /^(video$|pub\/videos\/)/.test((A && A.key) || ''); // C3: a video update's upload: 'video' until the first part, then pub/videos/...
export const MAX_VIDEO = 100 * 1024 * 1024;
/** C3: what kind of video these first bytes are (MP4/MOV by their ftyp box, WebM by its EBML header), or null */
export function sniffVideo(b) { if (!b || b.length < 12) return null; const s = (o, n) => String.fromCharCode(...b.subarray(o, o + n));
  if (s(4, 4) === 'ftyp') { const brand = s(8, 4); if (/^(M4A |M4B |M4P )$/.test(brand)) return null; return brand === 'qt  ' ? { ext: 'mov', type: 'video/quicktime' } : { ext: 'mp4', type: 'video/mp4' }; }
  if (b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) return { ext: 'webm', type: 'video/webm' }; return null; }
const isOrig = A => /^orig(\/|$)/.test((A && A.key) || ''); // an original upload: its key is 'orig' until the first part, then orig/songs/... (private)
const LOSSLESS = ['audio/wav', 'audio/flac'];
const b64u = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64u = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), c => c.charCodeAt(0));
let dlKey = null;
async function dlMac(env) { if (!dlKey) { const { d } = JSON.parse(env.TOKEN_KEY); dlKey = await crypto.subtle.importKey('raw', await crypto.subtle.digest('SHA-256', new TextEncoder().encode('songdl:' + d)), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']); } return dlKey; }
async function dlLink(env, x) { const body = b64u(new TextEncoder().encode(JSON.stringify(x))); return '/v1/pub/songdl/' + body + '.' + b64u(await crypto.subtle.sign('HMAC', await dlMac(env), new TextEncoder().encode(body))); }
async function dlRead(env, t) { const [body, sig] = String(t || '').split('.'); if (!body || !sig || body.length > 400) return null; let ok = false;
  try { ok = await crypto.subtle.verify('HMAC', await dlMac(env), unb64u(sig), new TextEncoder().encode(body)); } catch (e) { } if (!ok) return null;
  try { const x = JSON.parse(new TextDecoder().decode(unb64u(body))); return x && x.e > Date.now() && idOk(x.p) && (x.f === 's' || x.f === 'o') ? x : null; } catch (e) { return null; } }
/* a download's file name: the song's title, its kind's extension; an original in the same format as the player's file says so */
const dlName = (s, f) => { const ext = k => (String(k || '').match(/\.([a-z0-9]+)$/) || [, 'mp3'])[1], t = String(s.title || 'Song').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '').trim().slice(0, 100) || 'Song';
  return f === 'o' ? t + (ext(s.orig.key) === ext(s.key) ? ' (original)' : '') + '.' + ext(s.orig.key) : t + '.' + ext(s.key); };
const AUDIO_TYPES = { mp3: 'audio/mpeg', m4a: 'audio/mp4', aac: 'audio/aac', wav: 'audio/wav', flac: 'audio/flac', ogg: 'audio/ogg' };
const PLAY_SOURCES = ['feed', 'profile', 'thread', 'library'];
const ARTIST_ONLY = 'Only artist profiles can post songs. Switch on your artist profile (your profile, Artist profile tab) to post songs.';
const audioIdOk = s => typeof s === 'string' && /^[A-Za-z0-9_-]{16}$/.test(s);
const dayOf = t => new Date(t).toISOString().slice(0, 10);
/** What kind of audio these first bytes are: { ext, type }, or null. The bytes decide, never the name. */
export function sniffAudio(b) {
  if (!b || b.length < 12) return null; const s = (o, n) => String.fromCharCode(...b.subarray(o, o + n));
  if (s(0, 4) === 'RIFF' && s(8, 4) === 'WAVE') return { ext: 'wav', type: AUDIO_TYPES.wav };
  if (s(0, 4) === 'fLaC') return { ext: 'flac', type: AUDIO_TYPES.flac };
  if (s(0, 4) === 'OggS') return { ext: 'ogg', type: AUDIO_TYPES.ogg };
  if (s(4, 4) === 'ftyp') return { ext: 'm4a', type: AUDIO_TYPES.m4a };
  if (s(0, 3) === 'ID3') return { ext: 'mp3', type: AUDIO_TYPES.mp3 };
  if (b[0] === 0xff && (b[1] & 0xf6) === 0xf0) return { ext: 'aac', type: AUDIO_TYPES.aac }; // ADTS
  if (b[0] === 0xff && (b[1] & 0xe0) === 0xe0 && (b[1] & 0x06) !== 0) return { ext: 'mp3', type: AUDIO_TYPES.mp3 }; // an MPEG audio frame
  return null;
}
const HEX = /^#[0-9a-f]{6}$/i;
/** The song player's look: current (the viewer's own theme), project or custom (colours). */
export function cleanTheme(t) {
  if (t == null || (t && t.kind === 'current')) return { value: { kind: 'current' } };
  if (typeof t !== 'object' || Array.isArray(t) || (t.kind !== 'project' && t.kind !== 'custom')) return { error: 'theme.kind must be current, project or custom' };
  const out = { kind: t.kind };
  for (const k of ['accent', 'bg', 'text']) { if (!HEX.test(t[k] || '')) return { error: `theme.${k} must be a colour like #78bcff` }; out[k] = t[k].toLowerCase(); }
  if (t.bg2 != null && t.bg2 !== '') { if (!HEX.test(t.bg2)) return { error: 'theme.bg2 must be a colour like #06080c' }; out.bg2 = t.bg2.toLowerCase(); }
  if (t.name != null && t.name !== '') { if (typeof t.name !== 'string' || CTRL.test(t.name) || [...t.name].length > 60) return { error: 'theme.name can be up to 60 characters' }; out.name = t.name.trim(); }
  return { value: out };
}
/* bh-feed-earth: a 5 MiB part sent as JSON ({ data: base64 }) is read straight from the request's bytes, in one pass, with no 7 MB strings
   (JSON.parse, atob and a per-character Uint8Array.from used enough CPU on a big song's parts for Cloudflare to cut the request off with a bare 503).
   Anything that isn't exactly that shape goes the old, slower way. */
const B64T = (() => { const t = new Int16Array(256).fill(-1), a = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'; for (let i = 0; i < 64; i++) t[a.charCodeAt(i)] = i; t[45] = 62; t[95] = 63; return t; })();
export function b64decode(src, start = 0, end = src.length) {
  const out = new Uint8Array(Math.floor((end - start) * 3 / 4) + 3); let o = 0, acc = 0, bits = 0;
  for (let i = start; i < end; i++) { const c = src[i]; if (c === 61) break; const v = B64T[c]; if (v < 0) { if (c === 10 || c === 13 || c === 32 || c === 9) continue; return null; }
    acc = ((acc << 6) | v) & 0xffffff; bits += 6; if (bits >= 8) { bits -= 8; out[o++] = (acc >> bits) & 255; } }
  return out.subarray(0, o);
}
export function jsonPart(raw) {
  let i = 0; const sp = () => { while (raw[i] === 32 || raw[i] === 10 || raw[i] === 13 || raw[i] === 9) i++; }, at = t => { for (let k = 0; k < t.length; k++) if (raw[i + k] !== t.charCodeAt(k)) return false; i += t.length; return true; };
  sp(); if (at('{')) { sp(); if (at('"data"')) { sp(); if (at(':')) { sp(); if (at('"')) { const end = raw.indexOf(34, i); if (end > i) { const j = end + 1; let k = j; while (raw[k] === 32 || raw[k] === 10 || raw[k] === 13 || raw[k] === 9) k++;
    if (raw[k] === 125) { let r = k + 1; while (r < raw.length && (raw[r] === 32 || raw[r] === 10 || raw[r] === 13 || raw[r] === 9)) r++; if (r === raw.length) return b64decode(raw, i, end); } } } } } }
  let j = null; try { j = JSON.parse(new TextDecoder().decode(raw)); } catch (e) { } return j && typeof j.data === 'string' ? b64bytes(j.data) : null;
}
const b64bytes = d => { try { return Uint8Array.from(atob(String(d).replace(/-/g, '+').replace(/_/g, '/').replace(/\s+/g, '')), c => c.charCodeAt(0)); } catch (e) { return null; } };
/* hourly: songs uploaded but never posted go after a day */
export async function postsCleanup(env, now = Date.now()) {
  if (!env.DB || !env.FILES) return 0; let rows = []; try { rows = (await env.DB.prepare("SELECT * FROM post_audio WHERE state != 'used' AND created < ? LIMIT 200").bind(now - AUDIO_TTL).all()).results; } catch (e) { return 0; } // before 023
  for (const r of rows) await audioDrop(env, r);
  return rows.length;
}
async function audioDrop(env, r) { try { if (r.state === 'open' && r.upload_id) await env.FILES.resumeMultipartUpload(r.key, r.upload_id).abort(); else if (r.key) await env.FILES.delete(r.key); } catch (e) { } await env.DB.prepare('DELETE FROM post_audio WHERE id = ?').bind(r.id).run(); }
const CTRL = /[\u0000-\u0009\u000b-\u001f\u007f]/;
const rand = () => [...crypto.getRandomValues(new Uint8Array(12))].map(b => b.toString(16).padStart(2, '0')).join('');
const newId = () => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(12)))).replace(/\+/g, '-').replace(/\//g, '_');
export const idOk = s => typeof s === 'string' && /^[A-Za-z0-9_-]{16}$/.test(s);
const dec = s => { try { return decodeURIComponent(s); } catch (e) { return null; } };
const pic = k => k ? '/v1/' + k : null;

async function readCapped(req, max) { // the body, or null when it is bigger than max
  const cl = req.headers.get('content-length'); if (cl != null && +cl > max) { if (req.body) req.body.cancel().catch(() => {}); return null; }
  if (!req.body) return new Uint8Array(0);
  const rd = req.body.getReader(), parts = []; let n = 0;
  for (;;) { const { done, value } = await rd.read(); if (done) break; n += value.byteLength; if (n > max) { rd.cancel().catch(() => {}); return null; } parts.push(value); }
  const out = new Uint8Array(n); let o = 0; for (const p of parts) { out.set(p, o); o += p.byteLength; } return out;
}
/** A picture from a data: URL: its bytes, size and kind, or { error }. The bytes decide the kind, never the label. */
export function readPicture(d) {
  const m = typeof d === 'string' && d.match(/^data:image\/(webp|jpeg|png);base64,([A-Za-z0-9+/=\s]+)$/);
  if (!m) return { error: 'Each picture must be a WebP, JPEG or PNG data: URL' };
  if (Math.floor(m[2].length * 3 / 4) > MAX_PIC + 3) return { error: 'Keep each picture under 1.5 MB', status: 413 };
  let b; try { b = Uint8Array.from(atob(m[2].replace(/\s+/g, '')), c => c.charCodeAt(0)); } catch (e) { return { error: 'That picture is not valid base64' }; }
  if (b.byteLength > MAX_PIC) return { error: 'Keep each picture under 1.5 MB', status: 413 };
  const sz = (w => w && { ...w, ext: 'webp' })(webpSize(b)) || pngSize(b) || jpegSize(b);
  if (!sz) return { error: 'Use a WebP, JPEG or PNG picture', status: 415 };
  if (sz.animated) return { error: 'Animated pictures are not supported', status: 415 };
  if (!(sz.w > 0 && sz.h > 0 && sz.w <= MAX_SIDE && sz.h <= MAX_SIDE)) return { error: 'That picture is too large (up to 8192 pixels a side)' };
  return { bytes: b, w: sz.w, h: sz.h, ext: sz.ext };
}
/** Text of a post: trimmed, newlines kept, up to 500 characters. */
export function cleanText(v) {
  if (v == null) return { value: '' };
  if (typeof v !== 'string') return { error: 'The text must be text' };
  const t = v.replace(/\r\n?/g, '\n').trim();
  if (CTRL.test(t)) return { error: 'The text has characters that aren\'t allowed' };
  if ([...t].length > MAX_TEXT) return { error: `A post can be up to ${MAX_TEXT} characters` };
  return { value: t };
}
// cursors: "<created>-<id>", newest first
const cursorOf = s => { const c = String(s || '').match(/^(\d{1,16})-([A-Za-z0-9_-]{16})$/); return c ? [+c[1], c[2]] : [Number.MAX_SAFE_INTEGER, '~']; };

// the columns every list reads: the post, its author's card, and whether the viewer liked, reposted, bookmarked it or voted in its poll
export const COLS = `x.*, p.handle a_handle, p.name a_name, p.avatar a_avatar, p.verified a_verified, p.artist a_artist, p.artist_on a_artist_on, EXISTS(SELECT 1 FROM post_likes l WHERE l.post = x.id AND l.uid = ?1) a_liked, CASE WHEN x.song IS NULL THEN 0 ELSE (SELECT COUNT(*) FROM post_saves sv WHERE sv.post = x.id) END a_saves, EXISTS(SELECT 1 FROM post_saves sv WHERE sv.post = x.id AND sv.uid = ?1) a_saved,
  EXISTS(SELECT 1 FROM reposts rr WHERE rr.post = x.id AND rr.uid = ?1) a_reposted, EXISTS(SELECT 1 FROM bookmarks bk WHERE bk.post = x.id AND bk.uid = ?1) a_bookmarked, CASE WHEN x.poll IS NULL THEN NULL ELSE (SELECT choice FROM poll_votes pv WHERE pv.post = x.id AND pv.uid = ?1) END a_voted`;
// nobody sees posts across a block, whichever side made it
export const NOBLOCK = `NOT EXISTS (SELECT 1 FROM blocks b WHERE (b.uid = ?1 AND b.blocked = x.uid) OR (b.uid = x.uid AND b.blocked = ?1))`;
// a private author's posts: to approved followers and to the author
export const SEEN = `(p.private = 0 OR x.uid = ?1 OR EXISTS (SELECT 1 FROM follows f WHERE f.follower = ?1 AND f.followee = x.uid AND f.state = 'ok'))`;

async function releasesOf(env, ids) {
  const want = [...new Set(ids.filter(Boolean))]; if (!want.length) return {};
  const rows = (await env.DB.prepare('SELECT id, title, artist, cover, updated, artist_user FROM releases WHERE id IN (SELECT value FROM json_each(?))').bind(JSON.stringify(want)).all()).results;
  const names = await artistNames(env, rows.map(r => r.artist_user)), out = {};
  for (const r of rows) out[r.id] = { id: r.id, title: r.title, artist: names[r.artist_user] || r.artist, cover: r.cover ? `/v1/store/${encodeURIComponent(r.id)}/cover?v=${r.updated || 0}` : null };
  return out;
}
/* a song post's player: the public audio link and what the box shows */
function songOut(r) {
  let s = null; try { s = JSON.parse(r.song || 'null'); } catch (e) { } if (!s || !s.key) return null;
  return { url: pic(s.key), type: s.type, title: s.title, artist: (r.a_artist_on && r.a_artist) || r.a_name || r.a_handle || '', duration: s.duration || null, cover: s.cover ? pic(s.cover.key) : null,
    theme: s.theme || { kind: 'current' }, plays: r.plays || 0, saves: r.a_saves || 0, saved: !!r.a_saved,
    version: s.ver || null, // C3: a project version ({ project, tag, note })
    download: !!s.dl, size: s.size || null, original: s.orig ? { size: s.orig.size, type: s.orig.type, lossless: LOSSLESS.includes(s.orig.type) } : null }; // bh-feed-earth
}
/* C3: a video update's player */
function videoOut(r) { let v = null; try { v = JSON.parse(r.video || 'null'); } catch (e) { } if (!v || !v.key) return null; return { url: pic(v.key), type: v.type, size: v.size || null, duration: v.duration || null, title: v.title || '' }; }
/** Posts as apps get them. viewer: who reads (polls, quotes); opt.nested: a quoted post (its own quote isn't embedded again). */
export async function postsOut(env, rows, viewer, opt = {}) {
  if (!rows.length) return [];
  const rels = await releasesOf(env, rows.map(r => r.release)), CB = await communityBadges(env, rows.map(r => r.uid)), VB = await veteranBadges(env, rows.map(r => r.uid)), X = await extrasFor(env, opt.nested ? rows.map(r => ({ ...r, quote_of: null })) : rows, viewer), now = Date.now();
  const online = await onlineViews(env, rows.map(r => r.uid)); // bh-presence: the dot next to a name
  const RL = await socialRules(env), FR = viewer ? await friendsAmong(env, viewer, rows.map(r => r.uid)) : new Set(), own = r => !!viewer && r.uid === viewer, hid = r => RL.hideCounts && !own(r); // C2 / C3
  const cm = r => r.reply_to && !r.thread_of, parents = {}; // C2: who wrote the post each comment is on (its author answers there)
  if (viewer && RL.privateComments) { const ids = [...new Set(rows.filter(cm).map(r => r.reply_to))]; if (ids.length) for (const x of (await env.DB.prepare('SELECT id, uid, reply_to, thread_of FROM posts WHERE id IN (SELECT value FROM json_each(?))').bind(JSON.stringify(ids)).all().catch(() => ({ results: [] }))).results || []) parents[x.id] = x; }
  const canC = r => { if (!viewer) return false; if (!RL.privateComments) return true; if (!cm(r)) return own(r) || FR.has(r.uid); const pa = parents[r.reply_to]; if (!pa || (pa.reply_to && !pa.thread_of)) return false; return pa.uid === viewer || own(r); };
  return rows.map(r => ({ id: r.id, author: { handle: r.a_handle, name: r.a_name || '', avatar: pic(r.a_avatar), verified: !!r.a_verified, founder: isFounder(r.a_handle), artist: !!r.a_artist_on, community: CB[r.uid] || null, veteran: VB[r.uid] || null, ...(online.has(r.uid) ? { online: true, activity: online.get(r.uid) } : {}) }, text: r.text,
    media: (() => { try { return (JSON.parse(r.media || '[]') || []).map(m => ({ url: pic(m.key), w: m.w, h: m.h })); } catch (e) { return []; } })(),
    release: r.release ? rels[r.release] || null : null, song: songOut(r), reply_to: r.reply_to || null, community: r.community || null, created: r.created, likes: hid(r) ? 0 : r.likes, liked: !!r.a_liked, replies: hid(r) ? 0 : r.replies, countsHidden: hid(r),
    commentsPrivate: RL.privateComments, canComment: canC(r), postAuthor: cm(r) && parents[r.reply_to] ? parents[r.reply_to].uid === viewer : undefined, friend: FR.has(r.uid), video: videoOut(r),
    reposts: r.reposts || 0, reposted: !!r.a_reposted, quotes: r.quotes || 0, bookmarked: !!r.a_bookmarked, views: r.views || 0, edited: r.edited || null,
    poll: r.poll ? pollOut(r.poll, X.votes.get(r.id), r.a_voted, !!viewer && r.uid === viewer, now) : null,
    quote: r.quote_of ? (opt.nested ? { id: r.quote_of, nested: true } : X.quoted.get(r.quote_of) || { id: r.quote_of, unavailable: true }) : null,
    thread: r.thread_of ? { root: r.thread_of, n: r.thread_n || 0, ...(r.thread_of === r.id ? { count: X.threads.get(r.id) || 1 } : {}) } : null,
    preview: r.link ? previewOut(X.previews.get(r.link)) : null }));
}
export async function page(env, viewer, where, binds, cursor) {
  const [cAt, cId] = cursorOf(cursor);
  const rows = (await env.DB.prepare(`SELECT ${COLS} FROM posts x JOIN profiles p ON p.uid = x.uid AND p.handle IS NOT NULL
    WHERE ${where} AND ${NOBLOCK} AND (x.created < ?2 OR (x.created = ?2 AND x.id < ?3)) ORDER BY x.created DESC, x.id DESC LIMIT ?4`).bind(viewer || '', cAt, cId, PAGE + 1, ...binds).all()).results;
  const more = rows.length > PAGE, list = rows.slice(0, PAGE), last = list[list.length - 1];
  return { posts: await postsOut(env, list, viewer), next: more ? last.created + '-' + last.id : null };
}
// one post the viewer may see (author has a handle, no block, private only to followers), or null
/* C2 (Collaboration & Friends launch spec): private feedback comments. Only friends (mutual follows, src/friends.js) can comment on a post,
   and a comment is seen only by its writer and the post's author (and, for the author's answer to a comment, that comment's writer).
   Counts are not public (C3: no public counts): likes and comment counts go to the post's author only. Both are admin settings
   (settings key 'social': { privateComments, hideCounts }, on unless switched off; GET/POST /v1/admin/social). */
export async function socialRules(env) { const r = env.DB ? await env.DB.prepare("SELECT value FROM settings WHERE key = 'social'").first().catch(() => null) : null; let v = {}; try { v = JSON.parse((r && r.value) || '{}') || {}; } catch (e) { }
  return { privateComments: v.privateComments !== false, hideCounts: v.hideCounts !== false }; }
/* a comment row (x) is seen by: its writer, the writer of what it answers, and the author of the post at the top. A thread of one's own posts is not a comment. */
export const COMMENT_SEEN = `(x.reply_to IS NULL OR x.thread_of IS NOT NULL OR x.uid = ?1 OR EXISTS (SELECT 1 FROM posts cp WHERE cp.id = x.reply_to AND (cp.uid = ?1 OR EXISTS (SELECT 1 FROM posts cr WHERE cr.id = cp.reply_to AND cr.uid = ?1))))`;
export const visible = async (env, viewer, id) => { const R = await socialRules(env); return env.DB.prepare(`SELECT ${COLS}, p.uid a_uid, p.private a_private FROM posts x JOIN profiles p ON p.uid = x.uid AND p.handle IS NOT NULL WHERE x.id = ?2 AND ${NOBLOCK} AND ${SEEN}${R.privateComments ? ' AND ' + COMMENT_SEEN : ''}`).bind(viewer || '', id).first(); };
/* where a comment would go: the post it is on (root) and whether this person may write it. null = allowed. */
async function commentProblem(env, me, target) {
  const R = await socialRules(env); if (!R.privateComments) return null;
  const isComment = target.reply_to && !target.thread_of;
  if (!isComment) { if (target.uid === me || await areFriends(env, me, target.uid)) return null; return { error: 'Only friends can comment. Friends are people who follow each other.', code: 'friends_only', status: 403 }; }
  const root = await env.DB.prepare('SELECT id, uid, reply_to, thread_of FROM posts WHERE id = ?').bind(target.reply_to).first();
  if (!root || (root.reply_to && !root.thread_of)) return { error: 'Comments go one level deep: answer on the post itself', status: 400 };
  if (root.uid === me) return null; // the post's author answers a comment on their post
  if (target.uid === me && await areFriends(env, me, root.uid)) return null; // the comment's writer follows up on their own comment
  return { error: 'Only the post\'s author can answer a comment', code: 'author_only', status: 403 };
}

/* ---------- "For you" (bh-social2): candidates and their numbers from D1; src/rank.js scores and mixes them ----------
   Everything is read "as of" one moment (the cursor carries it): posts, likes, replies, plays and saves after it don't count,
   so page 2 comes from the same ranking as page 1. Bounded: at most FY.max candidates per request, each query has a LIMIT. */
/* 025: reposts and quote posts as one list of actions (D1 allows only five terms in a UNION, so they share one) */
const RQ = `(SELECT post, uid, at, 'reposts' k FROM reposts UNION ALL SELECT quote_of, uid, created, 'quotes' FROM posts WHERE quote_of IS NOT NULL)`;
export const FY = Object.freeze({ window: 7 * 864e5, popWindow: 3 * 864e5, affWindow: 30 * 864e5, inN: 200, outN: 100, circleN: 60, own: 3, max: 400 });
export async function forYou(env, viewer, cursor, now = Date.now()) {
  const DB = env.DB, cur = cursor ? readRankCursor(cursor, now) : null, moment = cur ? cur.moment : now, offset = cur ? cur.offset : 0;
  const NM = notMuted(await mutesOn(env), 'x.uid'), since = moment - FY.window;
  const base = `FROM posts x JOIN profiles p ON p.uid = x.uid AND p.handle IS NOT NULL WHERE x.reply_to IS NULL AND x.created <= ?2 AND x.created > ?3 AND ${NOBLOCK} AND ${NM}`;
  const FOL = `EXISTS (SELECT 1 FROM follows f WHERE f.follower = ?1 AND f.followee = x.uid AND f.state = 'ok')`, OUT = `p.private = 0 AND x.uid != ?1 AND NOT ${FOL}`;
  const NET = `SELECT l.post id FROM post_likes l JOIN follows f ON f.follower = ?1 AND f.followee = l.uid AND f.state = 'ok' WHERE l.at > ?3 AND l.at <= ?2
    UNION SELECT r.reply_to FROM posts r JOIN follows f ON f.follower = ?1 AND f.followee = r.uid AND f.state = 'ok' WHERE r.reply_to IS NOT NULL AND r.created > ?3 AND r.created <= ?2
    UNION SELECT pp.post FROM post_plays pp JOIN follows f ON f.follower = ?1 AND f.followee = pp.uid AND f.state = 'ok' WHERE pp.at > ?3 AND pp.at <= ?2
    UNION SELECT sv.post FROM post_saves sv JOIN follows f ON f.follower = ?1 AND f.followee = sv.uid AND f.state = 'ok' WHERE sv.at > ?3 AND sv.at <= ?2
    UNION SELECT e.post FROM ${RQ} e JOIN follows f ON f.follower = ?1 AND f.followee = e.uid AND f.state = 'ok' WHERE e.at > ?3 AND e.at <= ?2`; /* 025: reposts and quotes by people you follow */
  const SEL = `SELECT x.id, x.uid, x.created, x.song IS NOT NULL sg, x.media IS NOT NULL pc, x.release IS NOT NULL rl`;
  /* 038: people the people you follow follow, that you don't: their posts and songs join the picks (rel 'out', with the circle that brings them) */
  const circleSet = await DB.prepare("SELECT value FROM settings WHERE key = 'foryou_circle'").first(), circleN = circleSet && circleSet.value === '0' ? 0 : FY.circleN; // the admin can turn it off (stream settings)
  const CIRCLE = `x.uid IN (SELECT f2.followee FROM follows f1 JOIN follows f2 ON f2.follower = f1.followee AND f2.state = 'ok' WHERE f1.follower = ?1 AND f1.state = 'ok')`;
  const [qIn, qOwn, qNet, qPop, qCir] = await DB.batch([
    DB.prepare(`${SEL} ${base} AND ${FOL} ORDER BY x.created DESC LIMIT ?4`).bind(viewer, moment, since, FY.inN),
    DB.prepare(`${SEL} ${base} AND x.uid = ?1 ORDER BY x.created DESC LIMIT ?4`).bind(viewer, moment, since, FY.own),
    DB.prepare(`${SEL} ${base} AND ${OUT} AND x.id IN (SELECT id FROM (${NET}) LIMIT 1000) ORDER BY x.created DESC LIMIT ?4`).bind(viewer, moment, since, FY.outN),
    DB.prepare(`${SEL} ${base} AND ${OUT} AND x.created > ?5 ORDER BY (x.likes + 3 * x.replies + x.plays + 2 * x.reposts + 3 * x.quotes) DESC, x.created DESC LIMIT ?4`).bind(viewer, moment, since, FY.outN, moment - FY.popWindow),
    DB.prepare(`${SEL} ${base} AND ${OUT} AND ${CIRCLE} ORDER BY x.created DESC LIMIT ?4`).bind(viewer, moment, since, circleN)]);
  const rows = new Map(), add = (L, rel) => { for (const r of L.results) if (!rows.has(r.id) && rows.size < FY.max) rows.set(r.id, { ...r, rel }); };
  add(qOwn, 'self'); add(qIn, 'in'); add(qNet, 'out'); add(qCir, 'out'); add(qPop, 'out');
  if (!rows.size) return { posts: [], next: null, moment };
  const ids = JSON.stringify([...rows.keys()]), authors = JSON.stringify([...new Set([...rows.values()].map(r => r.uid))]), IDS = 'SELECT value FROM json_each(?1)';
  const BYF = t => `JOIN follows f ON f.follower = ?3 AND f.followee = ${t}.uid AND f.state = 'ok'`;
  const [cL, cR, cP, cS, proof, aff, fr, cRP, cQ, cF] = await DB.batch([
    DB.prepare(`SELECT post, COUNT(*) n FROM post_likes WHERE post IN (${IDS}) AND at <= ?2 GROUP BY post`).bind(ids, moment),
    DB.prepare(`SELECT reply_to post, COUNT(*) n FROM posts WHERE reply_to IN (${IDS}) AND created <= ?2 GROUP BY reply_to`).bind(ids, moment),
    DB.prepare(`SELECT post, COUNT(*) n FROM post_plays WHERE post IN (${IDS}) AND at <= ?2 GROUP BY post`).bind(ids, moment),
    DB.prepare(`SELECT post, COUNT(*) n FROM post_saves WHERE post IN (${IDS}) AND at <= ?2 GROUP BY post`).bind(ids, moment),
    DB.prepare(`SELECT post, COUNT(DISTINCT who) n FROM (SELECT l.post post, l.uid who FROM post_likes l ${BYF('l')} WHERE l.post IN (${IDS}) AND l.at <= ?2
      UNION ALL SELECT r.reply_to, r.uid FROM posts r ${BYF('r')} WHERE r.reply_to IN (${IDS}) AND r.created <= ?2
      UNION ALL SELECT pp.post, pp.uid FROM post_plays pp ${BYF('pp')} WHERE pp.post IN (${IDS}) AND pp.at <= ?2
      UNION ALL SELECT sv.post, sv.uid FROM post_saves sv ${BYF('sv')} WHERE sv.post IN (${IDS}) AND sv.at <= ?2
      UNION ALL SELECT e.post, e.uid FROM ${RQ} e ${BYF('e')} WHERE e.post IN (${IDS}) AND e.at <= ?2) GROUP BY post`).bind(ids, moment, viewer),
    // the viewer's own actions on each candidate author's posts over the last 30 days: only to weigh them here, never kept
    DB.prepare(`SELECT a, k, COUNT(*) n FROM (SELECT x.uid a, 'likes' k FROM post_likes l JOIN posts x ON x.id = l.post WHERE l.uid = ?1 AND l.at > ?3 AND l.at <= ?2
      UNION ALL SELECT x.uid, 'replies' FROM posts r JOIN posts x ON x.id = r.reply_to WHERE r.uid = ?1 AND r.created > ?3 AND r.created <= ?2
      UNION ALL SELECT x.uid, 'plays' FROM post_plays pp JOIN posts x ON x.id = pp.post WHERE pp.uid = ?1 AND pp.at > ?3 AND pp.at <= ?2
      UNION ALL SELECT x.uid, 'saves' FROM post_saves sv JOIN posts x ON x.id = sv.post WHERE sv.uid = ?1 AND sv.at > ?3 AND sv.at <= ?2
      UNION ALL SELECT x.uid, e.k FROM ${RQ} e JOIN posts x ON x.id = e.post WHERE e.uid = ?1 AND e.at > ?3 AND e.at <= ?2) WHERE a IN (SELECT value FROM json_each(?4)) AND a != ?1 GROUP BY a, k`).bind(viewer, moment, moment - FY.affWindow, authors),
    DB.prepare(`SELECT a.followee uid FROM follows a WHERE a.follower = ?1 AND a.state = 'ok' AND a.followee IN (SELECT value FROM json_each(?2)) AND EXISTS (SELECT 1 FROM follows b WHERE b.follower = a.followee AND b.followee = ?1 AND b.state = 'ok')`).bind(viewer, authors),
    DB.prepare(`SELECT post, COUNT(*) n FROM reposts WHERE post IN (${IDS}) AND at <= ?2 GROUP BY post`).bind(ids, moment),
    DB.prepare(`SELECT quote_of post, COUNT(*) n FROM posts WHERE quote_of IN (${IDS}) AND created <= ?2 GROUP BY quote_of`).bind(ids, moment),
    DB.prepare(`SELECT f2.followee a, COUNT(DISTINCT f1.followee) n FROM follows f1 JOIN follows f2 ON f2.follower = f1.followee AND f2.state = 'ok' WHERE f1.follower = ?1 AND f1.state = 'ok' AND f2.followee != ?1 AND f2.followee IN (SELECT value FROM json_each(?2)) GROUP BY f2.followee`).bind(viewer, authors)]);
  const M = q => new Map(q.results.map(r => [r.post, r.n])), L = M(cL), R = M(cR), P = M(cP), SV = M(cS), PR = M(proof), RP = M(cRP), QT = M(cQ), friends = new Set(fr.results.map(r => r.uid)), FOF = new Map(circleN ? cF.results.map(r => [r.a, r.n]) : []), A = new Map();
  for (const r of aff.results) { const o = A.get(r.a) || {}; o[r.k] = r.n; A.set(r.a, o); }
  const cands = [...rows.values()].map(r => ({ id: r.id, author: r.uid, created: r.created, likes: L.get(r.id) || 0, replies: R.get(r.id) || 0, plays: P.get(r.id) || 0, saves: SV.get(r.id) || 0, reposts: RP.get(r.id) || 0, quotes: QT.get(r.id) || 0,
    song: !!r.sg, pics: !!r.pc, release: !!r.rl, proof: PR.get(r.id) || 0, fof: FOF.get(r.uid) || 0, aff: A.get(r.uid) || {}, rel: r.rel === 'self' ? 'self' : r.rel === 'out' ? 'out' : friends.has(r.uid) ? 'friend' : 'following' }));
  const ranked = rankForYou(cands, moment), slice = ranked.slice(offset, offset + PAGE);
  if (!slice.length) return { posts: [], next: null, moment };
  const sids = JSON.stringify(slice.map(c => c.id)), sauth = JSON.stringify([...new Set(slice.filter(c => c.rel === 'out' && c.fof).map(c => c.author))]), [gotQ, rbQ, viaQ] = await DB.batch([DB.prepare(`SELECT ${COLS} FROM posts x JOIN profiles p ON p.uid = x.uid AND p.handle IS NOT NULL WHERE x.id IN (SELECT value FROM json_each(?2)) AND ${NOBLOCK}`).bind(viewer, sids),
    // who you follow reposted it (the newest such repost): "<name> reposted" instead of "Suggested for you"
    DB.prepare(`SELECT rp.post, MAX(rp.at) at, w.handle, w.name FROM reposts rp JOIN follows f ON f.follower = ?1 AND f.followee = rp.uid AND f.state = 'ok' JOIN profiles w ON w.uid = rp.uid AND w.handle IS NOT NULL
      WHERE rp.post IN (SELECT value FROM json_each(?2)) AND rp.at <= ?3 AND NOT EXISTS (SELECT 1 FROM mutes mu WHERE mu.uid = ?1 AND mu.muted = rp.uid) GROUP BY rp.post`).bind(viewer, sids, moment),
    // 038: which of the people you follow follow this author (the circle that brings a post in)
    DB.prepare(`SELECT f2.followee a, w.handle, w.name FROM follows f1 JOIN follows f2 ON f2.follower = f1.followee AND f2.state = 'ok' JOIN profiles w ON w.uid = f1.followee AND w.handle IS NOT NULL WHERE f1.follower = ?1 AND f1.state = 'ok' AND f2.followee IN (SELECT value FROM json_each(?2)) ORDER BY f1.at DESC LIMIT 300`).bind(viewer, sauth)]);
  const VIA = new Map(); for (const r of viaQ.results) { const l = VIA.get(r.a) || VIA.set(r.a, []).get(r.a); if (l.length < 2) l.push({ handle: r.handle, name: r.name || '' }); }
  const got = gotQ.results, RB = new Map(rbQ.results.map(r => [r.post, r]));
  const byId = new Map(got.map(r => [r.id, r])), keep = slice.filter(c => byId.has(c.id)), posts = await postsOut(env, keep.map(c => byId.get(c.id)), viewer);
  keep.forEach((c, i) => { const rb = RB.get(c.id); if (c.rel === 'out' && rb) posts[i].repost = { by: { handle: rb.handle, name: rb.name || '' }, at: rb.at }; else if (c.rel === 'out') posts[i].suggested = true; if (c.rel === 'out' && c.fof && VIA.get(c.author)) posts[i].circle = { n: c.fof, via: VIA.get(c.author) }; }); // out of your network; circle: followed by people you follow: the app can say why it's there
  return { posts, next: offset + PAGE < ranked.length ? rankCursor(moment, offset + PAGE) : null, moment, ...(cursor && !cur ? { restarted: true } : {}) };
}

export async function postsRoute(req, env, ctx) {
  const p = new URL(req.url).pathname;
  const mine = p === '/v1/feed' || p === '/v1/explore' || p === '/v1/notifications' || p === '/v1/posts' || p.startsWith('/v1/posts/') || p.startsWith('/v1/pub/posts/') || p.startsWith('/v1/pub/songs/') || p.startsWith('/v1/pub/videos/') || p.startsWith('/v1/pub/songdl/') || p === '/v1/me/saves' || p === '/v1/me/songs' || /^\/v1\/u\/[^/]+\/posts$/.test(p);
  if (!mine) return null;
  try { return await postsRoutes(req, env, ctx); }
  catch (e) { if (/no such (table|column)/i.test(String(e && e.message))) return ctx.json({ error: 'The feed isn\'t available yet', code: 'feed_not_ready' }, 503); throw e; } // the database update (022, 023) isn't applied yet
}
async function postsRoutes(req, env, { json, fail, signedIn, isAdmin, waitUntil }) {
  const url = new URL(req.url), p = url.pathname, m = req.method, DB = env.DB;
  const mine = p === '/v1/feed' || p === '/v1/explore' || p === '/v1/notifications' || p === '/v1/posts' || p.startsWith('/v1/posts/') || p.startsWith('/v1/pub/posts/') || p.startsWith('/v1/pub/songs/') || p.startsWith('/v1/pub/videos/') || p.startsWith('/v1/pub/songdl/') || p === '/v1/me/saves' || p === '/v1/me/songs' || /^\/v1\/u\/[^/]+\/posts$/.test(p);
  if (!mine) return null;
  let me; const who = async () => me === undefined ? (me = await signedIn()) : me;

  /* ---------- pictures (public: their names can't be guessed) ---------- */
  if (p.startsWith('/v1/pub/posts/')) {
    const pm = p.match(/^\/v1\/pub\/posts\/([A-Za-z0-9_-]{1,128})\/([a-f0-9]{24})\.(webp|jpg|png)$/); if (!pm) return fail(404, 'No picture');
    if (m !== 'GET') return fail(405, 'Not allowed');
    const obj = env.FILES && await env.FILES.get(`pub/posts/${pm[1]}/${pm[2]}.${pm[3]}`); if (!obj) return fail(404, 'No picture');
    return new Response(obj.body, { headers: { 'content-type': EXT_TYPES[pm[3]], 'content-length': String(obj.size), 'cache-control': 'public, max-age=31536000, immutable', 'x-content-type-options': 'nosniff', 'content-security-policy': "default-src 'none'; sandbox", 'access-control-allow-origin': '*' } });
  }

  /* ---------- songs (public like the pictures; Range so players can seek) ---------- */
  if (p.startsWith('/v1/pub/songs/') || p.startsWith('/v1/pub/videos/')) { // C3: videos are served like songs
    const sm = p.match(/^\/v1\/pub\/songs\/([A-Za-z0-9_-]{1,128})\/([a-f0-9]{24})\.(mp3|m4a|aac|wav|flac|ogg)$/) || p.match(/^\/v1\/pub\/(videos)\/([A-Za-z0-9_-]{1,128})\/([a-f0-9]{24})\.(mp4|mov|webm)$/); if (!sm) return fail(404, 'No song');
    if (m !== 'GET' && m !== 'HEAD') return fail(405, 'Not allowed'); if (!env.FILES) return fail(404, 'No song');
    const isV = sm[1] === 'videos', key = isV ? `pub/videos/${sm[2]}/${sm[3]}.${sm[4]}` : `pub/songs/${sm[1]}/${sm[2]}.${sm[3]}`, hd = { 'content-type': isV ? ({ mp4: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm' })[sm[4]] : AUDIO_TYPES[sm[3]], 'accept-ranges': 'bytes', 'cache-control': 'public, max-age=31536000, immutable', 'x-content-type-options': 'nosniff', 'content-security-policy': "default-src 'none'; sandbox", 'access-control-allow-origin': '*', 'access-control-expose-headers': 'content-range, content-length, accept-ranges' };
    const rg = req.headers.get('range');
    if (rg) { const head = await env.FILES.head(key); if (!head) return fail(404, 'No song'); const R = parseRange(rg, head.size);
      if (R && R.bad) return new Response(null, { status: 416, headers: { ...hd, 'content-range': `bytes */${head.size}` } });
      if (R) { const obj = await env.FILES.get(key, { range: { offset: R.start, length: R.end - R.start + 1 } }); return new Response(m === 'HEAD' ? null : obj.body, { status: 206, headers: { ...hd, 'content-range': `bytes ${R.start}-${R.end}/${head.size}`, 'content-length': String(R.end - R.start + 1) } }); } }
    const obj = await env.FILES.get(key); if (!obj) return fail(404, 'No song');
    return new Response(m === 'HEAD' ? null : obj.body, { headers: { ...hd, 'content-length': String(obj.size) } });
  }

  /* ---------- a download link (bh-feed-earth): the post is checked again, as the person it was made for ---------- */
  if (p.startsWith('/v1/pub/songdl/')) {
    if (m !== 'GET') return fail(405, 'Not allowed'); if (!env.FILES) return fail(404, 'No song');
    const x = await dlRead(env, p.slice('/v1/pub/songdl/'.length)); if (!x) return fail(404, 'This download link has expired. Download the song again.');
    const row = await visible(env, x.u || null, x.p); let s = null; try { s = row && JSON.parse(row.song || 'null'); } catch (e) { }
    if (!s || !s.key || (!s.dl && row.uid !== x.u)) return fail(404, 'This song is gone');
    const f = x.f === 'o' ? s.orig : s; if (!f || !f.key) return fail(404, 'This song has no original file');
    const obj = await env.FILES.get(f.key); if (!obj) return fail(404, 'This song is gone');
    const name = dlName(s, x.f), ascii = name.replace(/[^\x20-\x7e]/g, '_').replace(/"/g, '');
    return new Response(obj.body, { headers: { 'content-type': f.type || 'application/octet-stream', 'content-length': String(obj.size), 'content-disposition': `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(name)}`,
      'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff', 'content-security-policy': "default-src 'none'; sandbox", 'access-control-allow-origin': '*', 'access-control-expose-headers': 'content-disposition, content-length' } });
  }

  /* ---------- explore: public posts, people to follow, the most played songs (signed out too) ---------- */
  if (p === '/v1/explore') {
    if (m !== 'GET') return fail(405, 'Not allowed');
    const u = await who(), viewer = u ? u.uid : null, cur = url.searchParams.get('cursor'), out = await page(env, viewer, 'x.reply_to IS NULL AND p.private = 0 AND ' + notMuted(!!viewer && await mutesOn(env), 'x.uid'), [], cur);
    if (!cur) {
      const ppl = (await DB.prepare(`SELECT p.handle, p.name, p.avatar, p.verified, p.bio, (SELECT COUNT(*) FROM follows f WHERE f.followee = p.uid AND f.state = 'ok') fc FROM profiles p WHERE p.handle IS NOT NULL AND p.uid != ?1
        AND NOT EXISTS (SELECT 1 FROM follows f WHERE f.follower = ?1 AND f.followee = p.uid) AND NOT EXISTS (SELECT 1 FROM blocks b WHERE (b.uid = ?1 AND b.blocked = p.uid) OR (b.uid = p.uid AND b.blocked = ?1))
        ORDER BY fc DESC, p.joined DESC LIMIT 8`).bind(viewer || '').all()).results;
      out.people = ppl.map(x => ({ handle: x.handle, name: x.name || '', avatar: pic(x.avatar), verified: !!x.verified, founder: isFounder(x.handle), bio: x.bio || '', followers: x.fc }));
      const since = dayOf(Date.now() - 6 * 864e5), top = (await DB.prepare(`SELECT ${COLS}, (SELECT COUNT(*) FROM post_plays pp WHERE pp.post = x.id AND pp.day >= ?2) recent FROM posts x JOIN profiles p ON p.uid = x.uid AND p.handle IS NOT NULL
        WHERE x.song IS NOT NULL AND p.private = 0 AND ${NOBLOCK} ORDER BY recent DESC, x.plays DESC, x.created DESC LIMIT 5`).bind(viewer || '', since).all()).results;
      out.songs = await postsOut(env, top, viewer); out.trending = await trending(env, viewer); // 025: Trending #hashtags
    }
    return json(out);
  }

  /* ---------- someone's posts (signed out too) ---------- */
  { const um = p.match(/^\/v1\/u\/([^/]+)\/posts$/); if (um) {
    if (m !== 'GET') return fail(405, 'Not allowed');
    const u = await who(), viewer = u ? u.uid : null, row = await getProfileByHandle(env, dec(um[1]) || ''); if (!row) return fail(404, 'No such profile');
    const r = viewer ? await relation(env, viewer, row.uid) : null;
    if (r && r.blockedBy) return fail(404, 'No such profile'); // they blocked you: you can't see them at all
    if (r && r.blocked) return json({ error: 'You blocked this profile', blocked: true }, 403);
    if (row.private && viewer !== row.uid && !(r && r.following === 'ok')) return json({ error: 'This profile is private', private: true }, 403);
    const tab = url.searchParams.get('tab') || 'posts', out = await profileTab(env, viewer, row, tab, url.searchParams.get('cursor'), page); // 025: tabs, reposts and the pinned post
    if (out.error) return json({ error: out.error, ...(out.status === 403 ? { private: true } : {}) }, out.status);
    return json({ tab, ...out });
  } }

  /* ---------- one post and its replies (signed out too) ---------- */
  const pm = p.match(/^\/v1\/posts\/([^/]+)(\/(?:like|play|save|stats))?$/);
  if (pm && !pm[2] && m === 'GET' && pm[1] !== 'audio') {
    const u = await who(), viewer = u ? u.uid : null, id = dec(pm[1]); if (!idOk(id)) return fail(404, 'No such post');
    const row = await visible(env, viewer, id); if (!row) return fail(404, 'No such post');
    // replies, less the author's own thread (shown as the thread); 025
    const RL = await socialRules(env), root = row.thread_of || '', reps = (await DB.prepare(`SELECT ${COLS} FROM posts x JOIN profiles p ON p.uid = x.uid AND p.handle IS NOT NULL WHERE x.reply_to = ?2 AND (x.thread_of IS NULL OR x.thread_of != ?4) AND ${NOBLOCK} AND ${SEEN}${RL.privateComments ? ' AND ' + COMMENT_SEEN : ''} ORDER BY x.created, x.id LIMIT ?3`).bind(viewer || '', id, MAX_REPLIES, root).all()).results; // C2: comments only for their writer and the post's author
    const thr = root ? (await DB.prepare(`SELECT ${COLS} FROM posts x JOIN profiles p ON p.uid = x.uid AND p.handle IS NOT NULL WHERE x.thread_of = ?2 AND ${NOBLOCK} AND ${SEEN} ORDER BY x.thread_n, x.created LIMIT ?3`).bind(viewer || '', root, THREAD_MAX).all()).results : [];
    const [post] = await postsOut(env, [row], viewer);
    return json({ post, replies: await postsOut(env, reps, viewer), ...(thr.length > 1 ? { thread: await postsOut(env, thr, viewer) } : {}) });
  }

  /* ---------- downloading a song (bh-feed-earth): the player's file or the original, when the post allows it (signed out too) ---------- */
  { const dm = p.match(/^\/v1\/posts\/([A-Za-z0-9_-]{16})\/download$/); if (dm) {
    if (m !== 'POST') return fail(405, 'Not allowed');
    const u = await who(), viewer = u ? u.uid : null, row = await visible(env, viewer, dm[1]); let s = null; try { s = row && JSON.parse(row.song || 'null'); } catch (e) { }
    if (!s || !s.key) return fail(404, 'This song is gone');
    if (!s.dl && row.uid !== viewer) return json({ error: 'The artist doesn\'t allow downloads of this song', code: 'no_download' }, 403);
    if (await hit(env, (viewer || clientIp(req)) + ':songDl', 60, 3600e3)) return slowDown(json, 300);
    const b = await req.json().catch(() => ({})), f = b && b.file === 'original' ? 'o' : 's';
    if (f === 'o' && !(s.orig && s.orig.key)) return fail(404, 'This song has no original file');
    const x = f === 'o' ? s.orig : s;
    return json({ url: await dlLink(env, { p: row.id, f, u: viewer || '', e: Date.now() + DL_TTL }), name: dlName(s, f), size: x.size, type: x.type, file: f === 'o' ? 'original' : 'song' });
  } }

  /* ---------- everything below needs sign-in ---------- */
  const u = await who(); if (!u) return fail(401, 'Sign in first');

  /* ---------- uploading a song, in parts ---------- */
  const am = p.match(/^\/v1\/posts\/audio(?:\/([A-Za-z0-9_-]{16})(?:\/(\d{1,3}|done))?)?$/);
  if (am) {
    if (!env.FILES) return fail(503, 'Storage is not enabled');
    const artist = await DB.prepare('SELECT handle, artist_on FROM profiles WHERE uid = ?').bind(u.uid).first();
    if (!artist || !artist.handle) return fail(409, 'Pick a username first');
    if (!am[1]) { // start
      if (m !== 'POST') return fail(405, 'Not allowed');
      const b = await req.json().catch(() => ({})), size = +(b && b.size), vid = !!b && b.video === true, orig = !vid && !!b && b.original === true; // an original: private, up to 500 MB. C3: a video update (anyone with a username), up to 100 MB
      if (!vid && !artist.artist_on) return json({ error: ARTIST_ONLY, code: 'artist_only' }, 403);
      if (await hit(env, u.uid + ':songUp', 20, 3600e3)) return slowDown(json, 600);
      if (!Number.isSafeInteger(size) || size < 64) return fail(400, 'Send the size of the ' + (vid ? 'video' : 'song') + ' in bytes');
      if (vid && size > MAX_VIDEO) return fail(413, 'Videos can be up to 100 MB');
      if (!vid && size > (orig ? MAX_ORIG : MAX_SONG)) return fail(413, orig ? 'The original file can be up to 500 MB' : 'Songs can be up to 50 MB');
      { /* owner: posting songs stopped working after a few failed posts. Uploads that were never posted no longer block new ones:
           the oldest waiting ones go to make room (at most 5 wait at once; the hourly cleanup still removes them after a day) */
        const wait = (await DB.prepare("SELECT * FROM post_audio WHERE uid = ? AND state != 'used' ORDER BY created").bind(u.uid).all()).results;
        for (const r of wait.slice(0, Math.max(0, wait.length - 4))) await audioDrop(env, r); }
      const id = newId(); await DB.prepare('INSERT INTO post_audio (id, uid, size, key, created) VALUES (?, ?, ?, ?, ?)').bind(id, u.uid, size, orig ? 'orig' : vid ? 'video' : null, Date.now()).run();
      return json({ id, part: PART, parts: Math.max(1, Math.ceil(size / PART)), original: orig, video: vid });
    }
    const A = await DB.prepare('SELECT * FROM post_audio WHERE id = ? AND uid = ?').bind(am[1], u.uid).first();
    if (!A && !artist.artist_on) return json({ error: ARTIST_ONLY, code: 'artist_only' }, 403);
    if (!A || A.state === 'used' || Date.now() - A.created > AUDIO_TTL) return fail(404, 'This upload has expired or was already posted. Upload the song again.');
    if (!isVid(A) && !artist.artist_on) return json({ error: ARTIST_ONLY, code: 'artist_only' }, 403);
    const parts = JSON.parse(A.parts || '[]');
    if (am[2] === 'done') {
      if (m !== 'POST') return fail(405, 'Not allowed');
      if (A.state === 'ready') return json({ audio: A.id, size: A.size, type: A.type, original: isOrig(A) });
      if (A.got !== A.size || !parts.length) return fail(400, 'Some of the song is missing. Upload it again.');
      try { await env.FILES.resumeMultipartUpload(A.key, A.upload_id).complete(parts.map(x => ({ partNumber: x.n, etag: x.etag }))); } catch (e) { return fail(400, 'The song did not finish uploading. Upload it again.'); }
      await DB.prepare("UPDATE post_audio SET state = 'ready' WHERE id = ?").bind(A.id).run();
      return json({ audio: A.id, size: A.size, type: A.type, original: isOrig(A) });
    }
    if (!am[2] || m !== 'PUT') return fail(405, 'Not allowed');
    const n = +am[2]; if (A.state !== 'open' || n !== parts.length + 1) return fail(409, `Send part ${parts.length + 1} next`);
    let bytes; if (/^application\/json/i.test(req.headers.get('content-type') || '')) { const raw = await readCapped(req, Math.ceil(PART * 4 / 3) + 1024); if (!raw) return fail(413, 'That part is too large'); bytes = jsonPart(raw); if (!bytes) return fail(400, 'Send { data: this part as base64 }'); }
    else { bytes = await readCapped(req, PART); if (!bytes) return fail(413, 'That part is too large'); }
    const last = A.got + bytes.length >= A.size;
    if (!bytes.length || A.got + bytes.length > A.size || (!last && bytes.length !== PART)) return fail(400, `Every part but the last must be ${PART} bytes, and all of them together ${A.size}`);
    let key = A.key, up = A.upload_id, type = A.type;
    if (n === 1 && isVid(A)) { const k = sniffVideo(bytes); if (!k) return fail(415, 'Use an MP4 or WebM video');
      key = `pub/videos/${u.uid}/${rand()}.${k.ext}`; type = k.type; up = (await env.FILES.createMultipartUpload(key, { httpMetadata: { contentType: k.type, cacheControl: 'public, max-age=31536000, immutable' } })).uploadId; }
    else if (n === 1) { const k = sniffAudio(bytes); if (!k) return fail(415, 'Use an MP3, M4A/AAC, WAV, FLAC or OGG file');
      const o = isOrig(A); key = `${o ? 'orig' : 'pub'}/songs/${u.uid}/${rand()}.${k.ext}`; type = k.type; up = (await env.FILES.createMultipartUpload(key, { httpMetadata: { contentType: k.type, cacheControl: o ? 'private, no-store' : 'public, max-age=31536000, immutable' } })).uploadId; }
    const part = await env.FILES.resumeMultipartUpload(key, up).uploadPart(n, bytes);
    parts.push({ n, etag: part.etag });
    const r = await DB.prepare("UPDATE post_audio SET key = ?, upload_id = ?, type = ?, parts = ?, got = got + ? WHERE id = ? AND got = ? AND state = 'open'").bind(key, up, type, JSON.stringify(parts), bytes.length, A.id, A.got).run();
    if (!r.meta.changes) return fail(409, 'Send one part at a time');
    return json({ n, got: A.got + bytes.length, size: A.size, type });
  }

  if (p === '/v1/me/saves') {
    if (m !== 'GET') return fail(405, 'Not allowed');
    const rows = (await DB.prepare(`SELECT s.post, s.at, s.title, s.artist, s.handle, x.song, x.uid, CASE WHEN x.id IS NOT NULL AND p.handle IS NOT NULL AND x.song IS NOT NULL AND ${NOBLOCK} AND ${SEEN} THEN 1 ELSE 0 END live
      FROM post_saves s LEFT JOIN posts x ON x.id = s.post LEFT JOIN profiles p ON p.uid = x.uid WHERE s.uid = ?1 ORDER BY s.at DESC LIMIT 500`).bind(u.uid).all()).results;
    return json({ saves: rows.map(r => { const s = r.live ? songOut({ song: r.song }) : null; return { post: r.post, at: r.at, title: r.title, artist: r.artist, handle: r.handle, gone: !r.live, song: s ? { url: s.url, type: s.type, duration: s.duration, cover: s.cover } : null }; }) });
  }
  if (p === '/v1/me/songs') {
    if (m !== 'GET') return fail(405, 'Not allowed');
    const days = url.searchParams.get('days') === '30' ? 30 : 7, from = dayOf(Date.now() - (days - 1) * 864e5);
    const rows = (await DB.prepare(`SELECT x.id, x.song, x.created, x.likes, x.plays, (SELECT COUNT(DISTINCT uid) FROM post_plays pp WHERE pp.post = x.id) listeners, (SELECT COUNT(*) FROM post_saves sv WHERE sv.post = x.id) saves,
      (SELECT COUNT(*) FROM post_plays pp WHERE pp.post = x.id AND pp.day >= ?2) recent FROM posts x WHERE x.uid = ?1 AND x.song IS NOT NULL ORDER BY x.created DESC LIMIT 100`).bind(u.uid, from).all()).results;
    return json({ days, songs: rows.map(r => { const s = songOut({ song: r.song }) || {}; return { id: r.id, title: s.title, cover: s.cover, created: r.created, plays: r.plays, listeners: r.listeners, saves: r.saves, likes: r.likes, recent: r.recent }; }) });
  }

  if (p === '/v1/notifications') {
    if (m !== 'GET') return fail(405, 'Not allowed');
    const before = Math.min(+url.searchParams.get('cursor') || Number.MAX_SAFE_INTEGER, Number.MAX_SAFE_INTEGER), N = 40;
    const WHO = `JOIN profiles w ON w.uid = q.who AND w.handle IS NOT NULL WHERE NOT EXISTS (SELECT 1 FROM blocks b WHERE (b.uid = ?1 AND b.blocked = q.who) OR (b.uid = q.who AND b.blocked = ?1)) AND ${notMuted(await mutesOn(env), 'q.who')}`; // nothing from people you muted (025)
    const [lk, rp, fl, rs, qs, ms, tp, tc] = await DB.batch([
      DB.prepare(`SELECT q.*, w.handle, w.name, w.avatar, w.verified FROM (SELECT l.at, l.uid who, x.id post, x.text ptext, x.song psong FROM post_likes l JOIN posts x ON x.id = l.post WHERE x.uid = ?1 AND l.uid != ?1 AND l.at < ?2 ORDER BY l.at DESC LIMIT ?3) q ${WHO}`).bind(u.uid, before, N),
      DB.prepare(`SELECT q.*, w.handle, w.name, w.avatar, w.verified FROM (SELECT r.created at, r.uid who, r.id reply, r.text rtext, x.id post, x.text ptext, x.song psong FROM posts r JOIN posts x ON x.id = r.reply_to WHERE x.uid = ?1 AND r.uid != ?1 AND r.created < ?2 ORDER BY r.created DESC LIMIT ?3) q ${WHO}`).bind(u.uid, before, N),
      DB.prepare(`SELECT q.*, w.handle, w.name, w.avatar, w.verified FROM (SELECT f.at, f.follower who, f.state FROM follows f WHERE f.followee = ?1 AND f.at < ?2 ORDER BY f.at DESC LIMIT ?3) q ${WHO}`).bind(u.uid, before, N), ...notifQueries(DB, u.uid, before, N, WHO), ...streamNotifQueries(DB, u.uid, before, N, WHO)]);
    const card = r => ({ handle: r.handle, name: r.name || '', avatar: pic(r.avatar), verified: !!r.verified, founder: isFounder(r.handle) });
    const snip = (t, sg) => { let title = ''; try { title = sg ? (JSON.parse(sg) || {}).title || '' : ''; } catch (e) { } return { text: String(t || '').slice(0, 140), song: title || null }; };
    const all = [...lk.results.map(r => ({ kind: 'like', at: r.at, who: card(r), post: { id: r.post, ...snip(r.ptext, r.psong) } })),
      ...rp.results.map(r => ({ kind: 'reply', at: r.at, who: card(r), post: { id: r.post, ...snip(r.ptext, r.psong) }, reply: { id: r.reply, text: String(r.rtext || '').slice(0, 280) } })),
      ...fl.results.map(r => ({ kind: r.state === 'pending' ? 'request' : 'follow', at: r.at, who: r.state === 'pending' ? { ...card(r), uid: r.who } : card(r) })),
      ...rs.results.map(r => ({ kind: 'repost', at: r.at, who: card(r), post: { id: r.post, ...snip(r.ptext, r.psong) } })),
      ...qs.results.map(r => ({ kind: 'quote', at: r.at, who: card(r), post: { id: r.post, ...snip(r.ptext, r.psong) }, reply: { id: r.reply, text: String(r.rtext || '').slice(0, 280) } })),
      ...tp.results.map(r => ({ kind: 'tip', at: r.at, who: card(r), tip: { id: r.tip, gross: r.gross, net: r.net, message: String(r.message || '').slice(0, 140), post: r.post || null } })),
      ...tc.results.map(r => ({ kind: 'tcomment', at: r.at, who: card(r), post: { id: r.post, ...snip(r.ptext, r.psong) }, comment: { id: r.cid, text: String(r.ctext || '').slice(0, 140), at: r.at_ms / 1000 } })),
      ...ms.results.map(r => ({ kind: 'mention', at: r.at, who: card(r), post: { id: r.reply, text: String(r.rtext || '').slice(0, 280), song: null } }))] /* a request carries the uid that approving it needs (as GET /v1/me/requests does) */.sort((a, b) => b.at - a.at);
    const items = all.slice(0, N), more = all.length > N || [lk, rp, fl, rs, qs, ms, tp, tc].some(x => x.results.length === N);
    return json({ items, next: more && items.length ? String(items[items.length - 1].at) : null });
  }

  if (p === '/v1/feed') {
    if (m !== 'GET') return fail(405, 'Not allowed');
    const tab = url.searchParams.get('tab') || 'following', cur = url.searchParams.get('cursor');
    if (tab === 'foryou') { if (await hit(env, u.uid + ':foryou', 120, 60e3)) return slowDown(json, 30); return json({ tab, ...await forYou(env, u.uid, cur) }); }
    if (tab !== 'following' && tab !== 'friends') return fail(400, 'tab must be foryou, following or friends');
    return json({ tab, ...await followingFeed(env, u.uid, tab === 'friends', cur) }); // 025: with reposts ("<name> reposted")
  }

  if (p === '/v1/posts') {
    if (m !== 'POST') return fail(405, 'Not allowed');
    if (await hit(env, u.uid + ':post', 30, 3600e3) || await hit(env, u.uid + ':postDay', 200, 864e5) || await hit(env, 'ip:' + clientIp(req) + ':post', 120, 3600e3)) return slowDown(json, 600);
    const raw = await readCapped(req, MAX_BODY); if (!raw) return fail(413, 'That post is too large (up to 4 pictures of 1.5 MB each)');
    let b; try { b = JSON.parse(new TextDecoder().decode(raw)); } catch (e) { return fail(400, 'Send JSON'); }
    if (!b || typeof b !== 'object' || Array.isArray(b)) return fail(400, 'Send a JSON object');
    const me0 = await DB.prepare('SELECT uid, handle FROM profiles WHERE uid = ?').bind(u.uid).first(); if (!me0 || !me0.handle) return fail(409, 'Pick a username first');
    const t = cleanText(b.text); if (t.error) return json({ error: t.error, field: 'text' }, 400);
    const media = b.media == null ? [] : b.media; if (!Array.isArray(media)) return json({ error: 'media must be a list', field: 'media' }, 400);
    if (media.length > MAX_MEDIA) return json({ error: `Up to ${MAX_MEDIA} pictures`, field: 'media' }, 400);
    const pics = []; for (const x of media) { const r = readPicture(x && x.data); if (r.error) return json({ error: r.error, field: 'media' }, r.status || 400); pics.push(r); }
    let release = null; if (b.release != null && b.release !== '') {
      if (typeof b.release !== 'string' || !(await DB.prepare('SELECT 1 x FROM releases r WHERE r.id = ? AND (r.listed = 1 OR EXISTS (SELECT 1 FROM tokens t WHERE t.release = r.id AND t.owner = ?))').bind(b.release, u.uid).first())) return json({ error: 'That album is not in the Store, and you don\'t own a copy of it', field: 'release' }, 400); /* a listed Store album, or one you own (a digital album that isn't listed) */
      release = b.release; }
    let replyTo = null; if (b.reply_to != null && b.reply_to !== '') {
      const tgt = idOk(b.reply_to) && await visible(env, u.uid, b.reply_to); if (!tgt) return json({ error: 'That post is gone', field: 'reply_to' }, 404);
      const cp = await commentProblem(env, u.uid, tgt); if (cp) return json({ error: cp.error, field: 'reply_to', ...(cp.code ? { code: cp.code } : {}) }, cp.status); // C2: friends only
      replyTo = b.reply_to; }
    /* 025: the next post of your own thread, a quote post, a poll */
    let thread = null; if (b.thread_to != null && b.thread_to !== '') {
      if (replyTo) return json({ error: 'A thread post can\'t also be a reply', field: 'thread_to' }, 400);
      const prev = idOk(b.thread_to) && await DB.prepare('SELECT id, uid, reply_to, thread_of, thread_n FROM posts WHERE id = ?').bind(b.thread_to).first();
      if (!prev || prev.uid !== u.uid) return json({ error: 'That post is gone', field: 'thread_to' }, 404);
      if (prev.reply_to && !prev.thread_of) return json({ error: 'Threads start from a post, not a reply', field: 'thread_to' }, 400);
      const root = prev.thread_of || prev.id, n = prev.thread_n || 0;
      if (await DB.prepare('SELECT 1 x FROM posts WHERE thread_of = ? AND thread_n > ?').bind(root, n).first()) return json({ error: 'Add to the end of the thread', field: 'thread_to' }, 409);
      if (n + 1 >= THREAD_MAX) return json({ error: `A thread can have up to ${THREAD_MAX} posts`, field: 'thread_to' }, 400);
      thread = { prev: prev.id, root, n: n + 1, start: !prev.thread_of }; replyTo = prev.id; }
    let quote = null; if (b.quote != null && b.quote !== '') {
      const q = idOk(b.quote) && await visible(env, u.uid, b.quote); if (!q) return json({ error: 'That post is gone', field: 'quote' }, 404);
      if (q.a_private && q.uid !== u.uid) return json({ error: 'Posts from private profiles can\'t be quoted', field: 'quote', code: 'private' }, 403);
      quote = q.id; }
    let poll = null; if (b.poll != null) { const pl = cleanPoll(b.poll); if (pl.error) return json({ error: pl.error, field: 'poll' }, 400); poll = pl.value; }
    let song = null, audio = null, origA = null; if (b.song != null) {
      const sg = b.song; if (!sg || typeof sg !== 'object' || Array.isArray(sg)) return json({ error: 'song must be an object', field: 'song' }, 400);
      const prof = await DB.prepare('SELECT artist_on FROM profiles WHERE uid = ?').bind(u.uid).first(); if (!prof || !prof.artist_on) return json({ error: ARTIST_ONLY, code: 'artist_only', field: 'song' }, 403);
      if (replyTo) return json({ error: 'A reply can\'t carry a song', field: 'song' }, 400);
      const title = cleanText(sg.title); if (title.error || !title.value || title.value.includes('\n') || [...title.value].length > MAX_TITLE) return json({ error: `The song needs a title (up to ${MAX_TITLE} characters)`, field: 'song.title' }, 400);
      const dur = +sg.duration; if (!(dur > 0 && dur <= 3 * 3600)) return json({ error: 'The song\'s length (seconds) is missing', field: 'song.duration' }, 400);
      const th = cleanTheme(sg.theme); if (th.error) return json({ error: th.error, field: 'song.theme' }, 400);
      audio = audioIdOk(sg.audio) && await DB.prepare("SELECT * FROM post_audio WHERE id = ? AND uid = ? AND state = 'ready'").bind(sg.audio, u.uid).first(); if (!audio) return json({ error: 'Upload the song first (or it has expired: upload it again)', field: 'song.audio' }, 400);
      if (isOrig(audio)) return json({ error: 'The song the post plays must be the compressed file, not the original', field: 'song.audio' }, 400);
      if (sg.download != null && typeof sg.download !== 'boolean') return json({ error: 'song.download must be true or false', field: 'song.download' }, 400);
      if (sg.original != null) { origA = audioIdOk(sg.original) && sg.original !== sg.audio && await DB.prepare("SELECT * FROM post_audio WHERE id = ? AND uid = ? AND state = 'ready'").bind(sg.original, u.uid).first();
        if (!origA || !isOrig(origA)) return json({ error: 'Upload the original file first (or it has expired: upload it again)', field: 'song.original' }, 400); }
      let cover = null; if (sg.cover != null) { const c = readPicture(sg.cover && sg.cover.data); if (c.error) return json({ error: 'Cover: ' + c.error, field: 'song.cover' }, c.status || 400); cover = c; }
      song = { key: audio.key, type: audio.type, size: audio.size, title: title.value, duration: Math.round(dur * 10) / 10, cover, theme: th.value, dl: sg.download === true, ...(origA ? { orig: { key: origA.key, type: origA.type, size: origA.size } } : {}) }; }
    let video = null, vidA = null; if (b.video != null) { // C3: a video update
      const vv = b.video; if (!vv || typeof vv !== 'object' || Array.isArray(vv)) return json({ error: 'video must be an object', field: 'video' }, 400);
      if (replyTo || song) return json({ error: 'A video goes on its own post', field: 'video' }, 400);
      vidA = audioIdOk(vv.id) && await DB.prepare("SELECT * FROM post_audio WHERE id = ? AND uid = ? AND state = 'ready'").bind(vv.id, u.uid).first(); if (!vidA || !isVid(vidA)) return json({ error: 'Upload the video first (or it has expired: upload it again)', field: 'video.id' }, 400);
      const dur = +vv.duration; const vt = cleanText(vv.title || ''); video = { key: vidA.key, type: vidA.type, size: vidA.size, duration: dur > 0 && dur < 6 * 3600 ? Math.round(dur * 10) / 10 : null, title: vt.error ? '' : String(vt.value || '').split('\n')[0].slice(0, MAX_TITLE) }; }
    if (song && b.song && b.song.version != null) { const vr = b.song.version, tg = typeof vr.tag === 'string' ? vr.tag.trim().slice(0, 40) : '', pj = typeof vr.project === 'string' ? vr.project.trim().slice(0, 120) : '';
      if (!vr || typeof vr !== 'object' || !tg) return json({ error: 'A version needs its tag (like v2_drums)', field: 'song.version' }, 400);
      song.ver = { tag: tg.replace(/[\u0000-\u001f]/g, ''), project: pj.replace(/[\u0000-\u001f]/g, ''), note: typeof vr.note === 'string' ? vr.note.replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, 200) : '' }; } // C3: a project version
    if (poll && (pics.length || song || video)) return json({ error: 'A poll can\'t have pictures or a song', field: 'poll' }, 400);
    if (poll && !t.value) return json({ error: 'Ask something: a poll needs a question', field: 'text' }, 400);
    if (!t.value && !pics.length && !release && !song && !poll && !video) return json({ error: quote ? 'Add a comment, or repost it instead' : 'Write something or add a picture', field: 'text' }, 400);
    if (pics.length && !env.FILES) return fail(503, 'Storage is not enabled');
    let community = null; if (b.community != null && b.community !== '') { const cp = await communityPostOk(env, u.uid, b.community); if (cp.error) return json({ error: cp.error, field: 'community' }, cp.status || 400); community = cp.id; }
    const keys = [];
    try { for (const x of pics) { const key = `pub/posts/${u.uid}/${rand()}.${x.ext}`; await env.FILES.put(key, x.bytes, { httpMetadata: { contentType: EXT_TYPES[x.ext], cacheControl: 'public, max-age=31536000, immutable' } }); keys.push({ key, w: x.w, h: x.h }); } }
    catch (e) { if (keys.length) await env.FILES.delete(keys.map(k => k.key)).catch(() => {}); throw e; }
    if (song && song.cover) { const c = song.cover, key = `pub/posts/${u.uid}/${rand()}.${c.ext}`; await env.FILES.put(key, c.bytes, { httpMetadata: { contentType: EXT_TYPES[c.ext], cacheControl: 'public, max-age=31536000, immutable' } }); song.cover = { key, w: c.w, h: c.h }; }
    const id = newId(), now = Date.now(), st = [DB.prepare('INSERT INTO posts (id, uid, text, media, release, reply_to, created) VALUES (?, ?, ?, ?, ?, ?, ?)').bind(id, u.uid, t.value, keys.length ? JSON.stringify(keys) : null, release, replyTo, now)];
    if (song) { st.push(DB.prepare('UPDATE posts SET song = ? WHERE id = ?').bind(JSON.stringify(song), id)); st.push(DB.prepare("UPDATE post_audio SET state = 'used', post = ? WHERE id = ? AND state = 'ready'").bind(id, audio.id)); if (origA) st.push(DB.prepare("UPDATE post_audio SET state = 'used', post = ? WHERE id = ? AND state = 'ready'").bind(id, origA.id)); }
    if (community) st.push(DB.prepare('UPDATE posts SET community = ? WHERE id = ?').bind(community, id));
    if (video) st.push(DB.prepare('UPDATE posts SET video = ? WHERE id = ?').bind(JSON.stringify(video), id), DB.prepare("UPDATE post_audio SET state = 'used', post = ? WHERE id = ? AND state = 'ready'").bind(id, vidA.id));
    if (replyTo) st.push(DB.prepare('UPDATE posts SET replies = replies + 1 WHERE id = ?').bind(replyTo));
    if (quote) st.push(DB.prepare('UPDATE posts SET quote_of = ? WHERE id = ?').bind(quote, id), DB.prepare('UPDATE posts SET quotes = quotes + 1 WHERE id = ?').bind(quote));
    if (poll) st.push(DB.prepare('UPDATE posts SET poll = ? WHERE id = ?').bind(JSON.stringify({ options: poll.options, ends: now + poll.hours * 3600e3 }), id));
    if (thread) { if (thread.start) st.push(DB.prepare('UPDATE posts SET thread_of = id, thread_n = 0 WHERE id = ? AND thread_of IS NULL').bind(thread.prev)); st.push(DB.prepare('UPDATE posts SET thread_of = ?, thread_n = ? WHERE id = ?').bind(thread.root, thread.n, id)); }
    const ex = await extrasOnCreate(DB, { id, uid: u.uid, text: t.value, now }); st.push(...ex.st);
    await DB.batch(st); await previewLater(env, u.uid, ex.link, waitUntil);
    const [post] = await postsOut(env, [await visible(env, u.uid, id)], u.uid);
    return json({ ok: true, post });
  }

  if (pm) {
    const id = dec(pm[1]); if (!idOk(id)) return fail(404, 'No such post');
    if (pm[2] === '/play') {
      if (m !== 'POST') return fail(405, 'Not allowed');
      if (await hit(env, u.uid + ':play', 600, 3600e3)) return slowDown(json);
      const row = await visible(env, u.uid, id); if (!row || !row.song) return fail(404, 'No such song');
      if (row.uid === u.uid) return json({ ok: true, counted: false, own: true, plays: row.plays });
      const b = await req.json().catch(() => ({})), src = PLAY_SOURCES.includes(b && b.source) ? b.source : 'feed', now = Date.now();
      const r = await DB.prepare('INSERT OR IGNORE INTO post_plays (post, uid, day, at, source) VALUES (?, ?, ?, ?, ?)').bind(id, u.uid, dayOf(now), now, src).run();
      if (r.meta.changes) await DB.prepare('UPDATE posts SET plays = plays + 1 WHERE id = ?').bind(id).run();
      return json({ ok: true, counted: !!r.meta.changes, plays: (await DB.prepare('SELECT plays FROM posts WHERE id = ?').bind(id).first()).plays });
    }
    if (pm[2] === '/save') {
      if (m !== 'POST' && m !== 'DELETE') return fail(405, 'Not allowed');
      if (m === 'DELETE') { await DB.prepare('DELETE FROM post_saves WHERE post = ? AND uid = ?').bind(id, u.uid).run(); }
      else { if (await hit(env, u.uid + ':save', 300, 3600e3)) return slowDown(json);
        const row = await visible(env, u.uid, id); if (!row || !row.song) return fail(404, 'No such song'); const s = songOut(row);
        await DB.prepare('INSERT OR IGNORE INTO post_saves (post, uid, at, title, artist, handle) VALUES (?, ?, ?, ?, ?, ?)').bind(id, u.uid, Date.now(), s.title, s.artist, row.a_handle).run(); }
      return json({ ok: true, saved: m === 'POST', saves: (await DB.prepare('SELECT COUNT(*) n FROM post_saves WHERE post = ?').bind(id).first()).n });
    }
    if (pm[2] === '/stats') {
      if (m !== 'GET') return fail(405, 'Not allowed');
      const row = await DB.prepare('SELECT * FROM posts WHERE id = ?').bind(id).first();
      if (!row || (row.uid !== u.uid && !isAdmin(u))) return fail(404, 'No such post'); if (!row.song) return fail(400, 'This post has no song');
      const days = url.searchParams.get('days') === '30' ? 30 : 7, now = Date.now(), from = dayOf(now - (days - 1) * 864e5);
      const [tot, byDay, saveDay, src] = await DB.batch([
        DB.prepare('SELECT COUNT(*) plays, COUNT(DISTINCT uid) listeners, (SELECT COUNT(*) FROM post_saves WHERE post = ?1) saves, COUNT(CASE WHEN day >= ?2 THEN 1 END) wplays, COUNT(DISTINCT CASE WHEN day >= ?2 THEN uid END) wlisteners FROM post_plays WHERE post = ?1').bind(id, from),
        DB.prepare('SELECT day, COUNT(*) n FROM post_plays WHERE post = ? AND day >= ? GROUP BY day').bind(id, from),
        DB.prepare("SELECT strftime('%Y-%m-%d', at / 1000, 'unixepoch') day, COUNT(*) n FROM post_saves WHERE post = ? AND at >= ? GROUP BY day").bind(id, Date.parse(from + 'T00:00:00Z')),
        DB.prepare('SELECT source, COUNT(*) n FROM post_plays WHERE post = ? AND day >= ? GROUP BY source').bind(id, from)]);
      const T = tot.results[0], P = Object.fromEntries(byDay.results.map(x => [x.day, x.n])), SV = Object.fromEntries(saveDay.results.map(x => [x.day, x.n]));
      const list = []; for (let i = days - 1; i >= 0; i--) { const d = dayOf(now - i * 864e5); list.push({ day: d, plays: P[d] || 0, saves: SV[d] || 0 }); }
      return json({ post: id, days, plays: T.plays, listeners: T.listeners, saves: T.saves, likes: row.likes, window: { plays: T.wplays, listeners: T.wlisteners, saves: list.reduce((n, x) => n + x.saves, 0) },
        daily: list, sources: Object.fromEntries(PLAY_SOURCES.map(k => [k, (src.results.find(x => x.source === k) || {}).n || 0])) });
    }
    if (pm[2]) { // like / unlike
      if (m !== 'POST' && m !== 'DELETE') return fail(405, 'Not allowed');
      if (await hit(env, u.uid + ':like', 600, 3600e3)) return slowDown(json);
      if (!(await visible(env, u.uid, id))) return fail(404, 'No such post');
      const r = m === 'POST' ? await DB.prepare('INSERT OR IGNORE INTO post_likes (post, uid, at) VALUES (?, ?, ?)').bind(id, u.uid, Date.now()).run() : await DB.prepare('DELETE FROM post_likes WHERE post = ? AND uid = ?').bind(id, u.uid).run();
      if (r.meta.changes) await DB.prepare(`UPDATE posts SET likes = MAX(0, likes ${m === 'POST' ? '+' : '-'} 1) WHERE id = ?`).bind(id).run();
      const n = await DB.prepare('SELECT likes, uid FROM posts WHERE id = ?').bind(id).first(), hide = n && n.uid !== u.uid && (await socialRules(env)).hideCounts; // C3: no public counts
      return json({ ok: true, liked: m === 'POST', likes: n && !hide ? n.likes : 0, countsHidden: !!hide });
    }
    if (m === 'DELETE') {
      const row = await DB.prepare('SELECT * FROM posts WHERE id = ?').bind(id).first(); if (!row) return fail(404, 'No such post');
      const onMine = row.reply_to && !row.thread_of && (await socialRules(env)).privateComments && !!(await DB.prepare('SELECT 1 x FROM posts a WHERE a.id = ?1 AND (a.uid = ?2 OR EXISTS (SELECT 1 FROM posts b WHERE b.id = a.reply_to AND b.uid = ?2))').bind(row.reply_to, u.uid).first()); // C2: the post's author manages the comments on it
      if (row.uid !== u.uid && !isAdmin(u) && !onMine) { // someone else's: as if it weren't there unless you can see it
        return (await visible(env, u.uid, id)) ? fail(403, 'Only its author can delete this post') : fail(404, 'No such post'); }
      const st = [DB.prepare('DELETE FROM posts WHERE id = ?').bind(id), DB.prepare('DELETE FROM post_likes WHERE post = ?').bind(id), ...extrasOnDelete(DB, row)];
      if (row.reply_to) st.push(DB.prepare('UPDATE posts SET replies = MAX(0, replies - 1) WHERE id = ?').bind(row.reply_to));
      if (row.song) st.push(DB.prepare('DELETE FROM post_plays WHERE post = ?').bind(id), DB.prepare('DELETE FROM post_audio WHERE post = ?').bind(id)); // library adds stay: they then say "no longer available"
      await DB.batch(st);
      let keys = []; try { keys = (JSON.parse(row.media || '[]') || []).map(x => x.key).filter(k => typeof k === 'string' && k.startsWith('pub/posts/')); } catch (e) { }
      if (row.song) { try { const sg = JSON.parse(row.song); if (sg.key && sg.key.startsWith('pub/songs/')) keys.push(sg.key); if (sg.cover && sg.cover.key) keys.push(sg.cover.key); if (sg.orig && /^orig\/songs\//.test(sg.orig.key || '')) keys.push(sg.orig.key); } catch (e) { } }
      if (row.video) { try { const vd = JSON.parse(row.video); if (vd.key && vd.key.startsWith('pub/videos/')) keys.push(vd.key); } catch (e) { } await DB.prepare("DELETE FROM post_audio WHERE post = ?").bind(id).run(); } // C3
      if (keys.length && env.FILES) await env.FILES.delete(keys);
      return json({ ok: true });
    }
    return fail(405, 'Not allowed');
  }
  return fail(404, 'Not found');
}
