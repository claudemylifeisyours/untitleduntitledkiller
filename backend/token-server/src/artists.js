// Artist pages (021). The social profile (profiles) is the parent; its artist profile is optional (artist_on) and is shown as an
// artist page: a hero picture, the artist name, Play, Follow, a CD Player of the artist's own CDs, the latest release, top songs,
// albums and about. Releases join an artist with releases.artist_user = the profile's @handle (relinked from the admin panel).
// The artist name (profiles.artist) is what the Store shows for linked releases. It can change once every 365 days; the first
// name is free, and support can allow one more change (artist_unlock, from the admin panel).
//
//   GET    /v1/artist/:handle                 the artist page (optional sign-in: says if you follow them)          (public)
//   PUT    /v1/me/artist  {artist_on?, artist?, bio?, location?, website?, instagram?, tiktok?, page?}   your Artist profile: switch it on or off, the name, its own bio and links (033: separate from the Social profile), the page settings
//   PUT    /v1/me/artist/(avatar|hero|herom|cdbg)    upload the artist's own round picture (avatar), the hero picture (herom: the phone one, portrait) or the CD Player background: raw WebP, JPEG or PNG bytes,
//                                             or JSON { data: 'data:image/(webp|jpeg|png);base64,...' } (the desktop app)
//   DELETE /v1/me/artist/(avatar|hero|cdbg)   remove it
//   GET    /v1/pub/artist/:uid/:file          a picture, cached for a year                                           (public)
//   GET    /v1/admin/artists                  every artist profile, and release artists not linked to one           (admin)
//   POST   /v1/admin/artist/:handle {artist?, artist_on?, page?}   (admin; the name skips the once-a-year rule)
//   PUT|DELETE /v1/admin/artist/:handle/(hero|cdbg)                                                                 (admin)
//   POST   /v1/admin/artist/:handle/unlock    allow one artist-name change now (a support ticket)                     (admin)
//   POST   /v1/admin/relink {ids: [release ids], handle: 'name' | null}   link releases to a profile, or unlink        (admin)
//   GET    /artist/:handle                    the public page: opens the web app on the artist                       (public)
//
// page JSON: { tagline (<=120), accent '#rrggbb'|'', heroPos 0-100 (vertical focus), featured release id|'',
//   top [{ r: release id, s: song file }] (<=10; empty = automatic), sections { latest, top, albums (also Singles & EPs), cds, about } (booleans),
//   cdbg { kind: 'color'|'gradient'|'image', color '#rrggbb', color2 '#rrggbb' } }
import { veteranBadges, officialCommunities } from './badges.js';
import { isFounder, FIELDS } from './profiles.js'; // bh-feed-earth: founders' red badge (the list is in profiles.js)

const YEAR = 365 * 864e5, HANDLE = /^[a-z0-9_.]{2,20}$/, HEX = /^#[0-9a-f]{6}$/i, CTRL = /[\u0000-\u001f\u007f-\u009f‪-‮⁦-⁩]/;
const PICS = { avatar: { col: 'artist_avatar', max: 1e6 }, hero: { col: 'artist_hero', max: 3e6 }, herom: { page: 'heroM', max: 3e6 }, cdbg: { col: 'artist_cdbg', max: 3e6 } }; /* herom: the hero for phones (portrait), kept in artist_page */
const TYPES = { 'image/webp': 'webp', 'image/jpeg': 'jpg', 'image/png': 'png' };
const rand = () => [...crypto.getRandomValues(new Uint8Array(12))].map(b => b.toString(16).padStart(2, '0')).join('');
const normHandle = h => typeof h === 'string' ? h.trim().replace(/^@+/, '').toLowerCase() : '';
const dec = s => { try { return decodeURIComponent(s); } catch (e) { return ''; } };
const jparse = (s, d) => { try { return s ? JSON.parse(s) : d; } catch (e) { return d; } };
const pic = k => k ? '/v1/pub/artist/' + k.split('/').slice(2).join('/') : null; // pub/artist/<uid>/<file> -> /v1/pub/artist/<uid>/<file>
const avPic = k => k ? (k.startsWith('pub/artist/') ? pic(k) : '/v1/' + k) : null; // the artist's own picture, or the social picture's key it still shares
const AF = ['bio', 'location', 'website', 'instagram', 'tiktok']; // 033: the Artist profile's own copies (artist_bio, ...); NULL = not set yet, show the social one
const own = (row, f) => { const v = row['artist_' + f]; return v == null ? row[f] || '' : v; };
const ownOut = row => ({ bio: own(row, 'bio'), location: own(row, 'location'), website: own(row, 'website'), instagram: own(row, 'instagram'), tiktok: own(row, 'tiktok'), avatar: avPic(row.artist_avatar == null ? row.avatar : row.artist_avatar) });
const isAudio = n => /\.(wav|mp3|m4a|aac|flac|ogg|opus|aif|aiff)$/i.test(n);
export const songTitle = n => String(n).replace(/\.[^.]+$/, '').replace(/^\s*\d{1,3}\s*[-._)]?\s+/, '').trim() || String(n);
export const artistNext = row => { if (!row || !row.artist || row.artist_unlock || !row.artist_changed) return null; const t = row.artist_changed + YEAR; return t > Date.now() ? t : null; };

/* ---------- the page settings: checked and cleaned ---------- */
const pageOut = pg => { const o = { ...pg }; delete o.heroM; return o; };
export function cleanPage(v, old) {
  const o = { ...{ tagline: '', accent: '', heroPos: 30, featured: '', top: [], sections: { latest: true, top: true, albums: true, cds: true, about: true }, cdbg: { kind: 'gradient', color: '#0f131a', color2: '#06080c' } }, ...(old || {}) };
  if (!v || typeof v !== 'object' || Array.isArray(v)) return { error: 'page must be an object' };
  if ('tagline' in v) { const t = String(v.tagline ?? '').trim(); if ([...t].length > 120) return { error: 'Tagline can be up to 120 characters' }; if (CTRL.test(t)) return { error: 'Tagline has characters that are not allowed' }; o.tagline = t; }
  if ('accent' in v) { const a = String(v.accent || ''); if (a && !HEX.test(a)) return { error: 'Accent must be a colour like #78bcff' }; o.accent = a.toLowerCase(); }
  if ('heroPos' in v) { const n = Number(v.heroPos); if (!Number.isFinite(n)) return { error: 'heroPos must be a number' }; o.heroPos = Math.max(0, Math.min(100, Math.round(n))); }
  if ('featured' in v) { const f = String(v.featured || ''); if (f && !/^[a-z0-9-]{3,64}$/.test(f)) return { error: 'featured must be a release id' }; o.featured = f; }
  if ('top' in v) { if (!Array.isArray(v.top) || v.top.length > 10) return { error: 'top is a list of up to 10 songs' };
    const t = []; for (const x of v.top) { if (!x || !/^[a-z0-9-]{3,64}$/.test(String(x.r || '')) || typeof x.s !== 'string' || !x.s || x.s.length > 200) return { error: 'Each top song needs r (release id) and s (song file)' }; t.push({ r: String(x.r), s: x.s }); } o.top = t; }
  if ('sections' in v) { if (!v.sections || typeof v.sections !== 'object') return { error: 'sections must be an object' }; o.sections = { ...o.sections }; for (const k of ['latest', 'top', 'albums', 'cds', 'about']) if (k in v.sections) o.sections[k] = !!v.sections[k]; }
  if ('cdbg' in v) { const c = v.cdbg || {}; if (!['color', 'gradient', 'image'].includes(c.kind)) return { error: 'cdbg.kind must be color, gradient or image' };
    for (const k of ['color', 'color2']) if (c[k] != null && c[k] !== '' && !HEX.test(String(c[k]))) return { error: 'cdbg colours must look like #0f131a' };
    o.cdbg = { kind: c.kind, color: String(c.color || o.cdbg.color || '#0f131a').toLowerCase(), color2: String(c.color2 || o.cdbg.color2 || '#06080c').toLowerCase() }; }
  return { value: o };
}
const nameCheck = v => { if (typeof v !== 'string') return { error: 'Artist name must be text' }; const t = v.trim().replace(/\s+/g, ' '); if ([...t].length > 50) return { error: 'Artist name can be up to 50 characters' }; if (CTRL.test(t)) return { error: 'Artist name has characters that are not allowed' }; return { value: t }; };

/* ---------- what the Store and the artist page show ---------- */
// the display name of each linked handle: its artist name when the artist profile is on, else nothing (the release keeps its own)
export async function artistNames(env, handles) {
  const hs = [...new Set(handles.filter(Boolean))]; if (!hs.length) return {};
  try { const rows = (await env.DB.prepare(`SELECT handle, artist, artist_on FROM profiles WHERE handle IN (${hs.map(() => '?').join(',')})`).bind(...hs).all()).results;
    const out = {}; for (const r of rows) if (r.artist && r.artist_on) out[r.handle] = r.artist; return out; } catch (e) { return {}; } // before 021
}
const relOut = (r, name) => ({ id: r.id, title: r.title, artist: name || r.artist, artist_user: r.artist_user, cover: r.cover ? '/v1/store/' + encodeURIComponent(r.id) + '/cover?v=' + (r.updated || 0) : null,
  free: !!r.free, price: r.price, size: r.size, created: r.created, songs: jparse(r.files, []).filter(isAudio), released: r.released || null, titles: (t => t && typeof t === 'object' && !Array.isArray(t) ? t : {})(jparse(r.titles, {})), cdkit: (() => { const k = jparse(r.cdkit, null); return k && k.keys && k.keys.length ? k : null; })() });

// Appears on: other artists' listed releases with a song that names this artist ("Song (feat. Name)", "Song (with Name)", "Song [ft. Name]")
const esc = s => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export async function appearsOn(env, handle, name) {
  const n = String(name || '').trim(); if ([...n].length < 3) return [];
  try { const like = '%' + n.toLowerCase().replace(/[\\%_]/g, c => '\\' + c) + '%', rows = (await env.DB.prepare("SELECT * FROM releases WHERE listed = 1 AND COALESCE(artist_user, '') != ? AND LOWER(artist) != ? AND LOWER(files) LIKE ? ESCAPE '\\' ORDER BY created DESC LIMIT 40").bind(handle, n.toLowerCase(), like).all()).results;
    const re = new RegExp('(?:\\b(?:feat\\.?|ft\\.?|featuring|with|w\\/)\\s+[^()\\[\\]]*|[(\\[][^)\\]]*)' + '(?<![\\w])' + esc(n) + '(?![\\w])', 'i'), out = [];
    for (const r of rows) { const song = jparse(r.files, []).filter(isAudio).find(f => re.test(songTitle(f))); if (song) out.push({ ...relOut(r), song: songTitle(song) }); if (out.length >= 12) break; }
    return out; } catch (e) { return []; }
}
async function pageOf(env, handle, viewer) {
  const DB = env.DB; let row = null; try { row = await DB.prepare('SELECT * FROM profiles WHERE handle = ?').bind(handle).first(); } catch (e) { }
  const rels = (await DB.prepare('SELECT * FROM releases WHERE artist_user = ? AND listed = 1 ORDER BY created DESC').bind(handle).all()).results;
  if (!row && !rels.length) return null;
  if (row && !row.artist_on && !rels.length) return null; // a social profile without an artist profile has no artist page
  const page = cleanPage({}, jparse(row && row.artist_page, null)).value, name = (row && row.artist_on && row.artist) || (rels[0] && rels[0].artist) || (row && (row.artist || row.name)) || '@' + handle;
  const owners = {}; if (rels.length) for (const o of (await DB.prepare(`SELECT release, COUNT(*) n FROM tokens WHERE release IN (${rels.map(() => '?').join(',')}) GROUP BY release`).bind(...rels.map(r => r.id)).all()).results) owners[o.release] = o.n;
  const out = rels.map(r => relOut(r, name)), byId = Object.fromEntries(out.map(r => [r.id, r]));
  // top songs: the artist's own pick, else the first songs of the most-owned albums, newest first on a tie
  let top = page.top.filter(t => byId[t.r] && byId[t.r].songs.includes(t.s)).map(t => ({ release: t.r, song: t.s }));
  if (!top.length) { const ranked = [...out].sort((a, b) => (owners[b.id] || 0) - (owners[a.id] || 0) || b.created - a.created);
    for (let i = 0; top.length < 5 && i < 20; i++) { let any = false; for (const r of ranked) { if (r.songs[i]) { any = true; if (top.length < 5) top.push({ release: r.id, song: r.songs[i] }); } } if (!any) break; } }
  top = top.map(t => ({ ...t, title: songTitle(t.song), album: byId[t.release].title, cover: byId[t.release].cover, year: new Date(byId[t.release].created).getUTCFullYear() }));
  const latest = (page.featured && byId[page.featured]) || out[0] || null;
  let followers = 0, following = null, self = false, social = null;
  if (row) { followers = (await DB.prepare("SELECT COUNT(*) n FROM follows WHERE followee = ? AND state = 'ok'").bind(row.uid).first()).n;
    if (viewer) { self = viewer === row.uid; const f = await DB.prepare('SELECT state FROM follows WHERE follower = ? AND followee = ?').bind(viewer, row.uid).first(); following = f ? f.state : null; }
    const see = !row.private || self || following === 'ok'; // the Social profile, shown beside the Artist profile: its own picture, name and bio (a private one shows only its card)
    social = row.handle ? { handle: row.handle, name: row.name || '', bio: see ? row.bio : '', avatar: row.avatar ? '/v1/pub/' + row.avatar.split('/').slice(1).join('/') : null, banner: see && row.banner ? '/v1/pub/' + row.banner.split('/').slice(1).join('/') : null,
      verified: !!row.verified, founder: isFounder(row.handle), private: !!row.private, followers, following, location: see ? row.location : '', website: see ? row.website : '', instagram: see ? row.instagram || '' : '', tiktok: see ? row.tiktok || '' : '' } : null; }
  const o = row ? ownOut(row) : { bio: '', location: '', website: '', instagram: '', tiktok: '', avatar: null };
  const vet = row ? (await veteranBadges(env, [row.uid]))[row.uid] || null : null, offc = row ? (await officialCommunities(env, [row.uid]))[row.uid] || null : null; // 038: CMP Veteran place, the official community
  return { handle, profile: !!row, self, name, verified: !!(row && row.verified), founder: !!row && isFounder(row.handle), avatar: o.avatar, veteran: vet, official_community: offc,
    hero: pic(row && row.artist_hero), heroPhone: pic(page.heroM), cdbgImage: pic(row && row.artist_cdbg), bio: o.bio, location: o.location, website: o.website, instagram: o.instagram, tiktok: o.tiktok, social,
    page: pageOut(page), followers, following, latest, top, releases: out, appears: await appearsOn(env, handle, row && row.artist_on && row.artist ? row.artist : name), cds: out.filter(r => r.cdkit).map(r => r.id) };
}

async function audit(env, user, action, target, detail) { try { await env.DB.prepare('INSERT INTO admin_audit (at, uid, email, action, target, detail) VALUES (?, ?, ?, ?, ?, ?)').bind(Date.now(), user.uid, user.email || null, action, target || null, detail ? JSON.stringify(detail).slice(0, 2000) : null).run(); } catch (e) { } }
const NEED033 = 'Apply migration 033 first (migrations-033-artist-profile.sql)';
const NEED021 = 'Apply migration 021 first (migrations-021-artists-panel.sql)';

// one place for a change to an artist profile, from its owner or an admin
async function applyArtist(env, row, v, admin) {
  const set = {}, now = Date.now();
  for (const f of AF) if (('artist_' + f) in row && row['artist_' + f] == null) set['artist_' + f] = row[f] || ''; // 033: keep what the artist profile showed before it has its own
  if ('artist_avatar' in row && row.artist_avatar == null) set.artist_avatar = row.avatar || '';
  for (const f of AF) if (f in v) { const r = FIELDS[f](v[f]); if (r.error) return { error: r.error }; set['artist_' + f] = r.value; }
  if ('artist_on' in v) { if (typeof v.artist_on !== 'boolean') return { error: 'artist_on must be true or false' }; set.artist_on = v.artist_on ? 1 : 0; }
  if ('artist' in v) { const n = nameCheck(v.artist); if (n.error) return n;
    if (n.value !== row.artist) {
      const next = artistNext(row); if (next && !admin) return { error: `You can change your artist name once a year. Next change: ${new Date(next).toISOString().slice(0, 10)}. To change it sooner, contact support.`, code: 'artist_locked', next };
      set.artist = n.value; set.artist_changed = row.artist ? now : (row.artist_changed || now); if (row.artist_unlock) set.artist_unlock = 0; } }
  if ('page' in v) { const pg = cleanPage(v.page, jparse(row.artist_page, null)); if (pg.error) return pg; set.artist_page = JSON.stringify(pg.value); }
  if (v.artist_on === true && !(set.artist ?? row.artist)) return { error: 'Give your artist profile an artist name first' };
  const cols = Object.keys(set); if (!cols.length) return { ok: true };
  if (!('artist_bio' in row) && AF.some(f => ('artist_' + f) in set)) return { error: NEED033 };
  await env.DB.prepare(`UPDATE profiles SET ${cols.map(c => c + ' = ?').join(', ')}, updated = ? WHERE uid = ?`).bind(...cols.map(c => set[c]), now, row.uid).run();
  return { ok: true, set };
}
async function putPic(env, row, kind, req) {
  const P = PICS[kind]; let ct = (req.headers.get('content-type') || '').split(';')[0].trim().toLowerCase(), b;
  if (ct === 'application/json') { // the desktop app sends JSON only: { data: 'data:image/(webp|jpeg|png);base64,...' }, like /v1/me/avatar
    const cl = +(req.headers.get('content-length') || 0); if (cl > Math.ceil(P.max * 4 / 3) + 200) return { status: 413, error: 'Keep the picture under 3 MB' };
    let j = null; try { j = JSON.parse(await req.text()); } catch (e) { }
    const d = j && typeof j.data === 'string' ? j.data : null, dm = d && d.match(/^data:(image\/(?:webp|jpeg|png));base64,/);
    if (!dm) return { status: 400, error: 'Send { data: a data: URL of a WebP, JPEG or PNG picture }' };
    try { b = Uint8Array.from(atob(d.slice(dm[0].length)), c => c.charCodeAt(0)).buffer; } catch (e) { return { status: 400, error: 'That picture is not valid base64' }; }
    ct = dm[1];
  } else b = await req.arrayBuffer();
  const ext = TYPES[ct]; if (!ext) return { status: 415, error: 'Use a WebP, JPEG or PNG picture' };
  if (!b.byteLength) return { status: 400, error: 'No picture sent' }; if (b.byteLength > P.max) return { status: 413, error: 'Keep the picture under 3 MB' };
  const head = new Uint8Array(b.slice(0, 12)), okSig = ext === 'png' ? head[0] === 0x89 && head[1] === 0x50 : ext === 'jpg' ? head[0] === 0xff && head[1] === 0xd8 : head[0] === 0x52 && head[8] === 0x57; if (!okSig) return { status: 415, error: 'That file is not a ' + ext.toUpperCase() + ' picture' };
  const key = `pub/artist/${row.uid}/${rand()}.${ext}`; await env.FILES.put(key, b, { httpMetadata: { contentType: ct, cacheControl: 'public, max-age=31536000, immutable' } });
  if (P.page) { const pg = jparse(row.artist_page, {}) || {}, old = pg[P.page]; pg[P.page] = key; await env.DB.prepare('UPDATE profiles SET artist_page = ?, updated = ? WHERE uid = ?').bind(JSON.stringify(pg), Date.now(), row.uid).run(); if (old && old !== key) await env.FILES.delete(old); return { ok: true, url: pic(key) }; }
  await env.DB.prepare(`UPDATE profiles SET ${P.col} = ?, updated = ? WHERE uid = ?`).bind(key, Date.now(), row.uid).run(); if (row[P.col] && row[P.col] !== key && row[P.col] !== row.avatar) await env.FILES.delete(row[P.col]); // (an artist picture still shared with the social one is not deleted)
  return { ok: true, url: pic(key) };
}
async function delPic(env, row, kind) { const P = PICS[kind];
  if (P.page) { const pg = jparse(row.artist_page, {}) || {}, old = pg[P.page]; delete pg[P.page]; await env.DB.prepare('UPDATE profiles SET artist_page = ?, updated = ? WHERE uid = ?').bind(JSON.stringify(pg), Date.now(), row.uid).run(); if (old && env.FILES) await env.FILES.delete(old); return { ok: true, url: null }; }
  await env.DB.prepare(`UPDATE profiles SET ${P.col} = ${kind === 'avatar' ? "''" : 'NULL'}, updated = ? WHERE uid = ?`).bind(Date.now(), row.uid).run(); if (row[P.col] && env.FILES && row[P.col] !== row.avatar) await env.FILES.delete(row[P.col]); return { ok: true, url: null }; } // avatar '' = none on purpose (NULL would show the social picture)
const has021 = row => row && 'artist_on' in row;

export async function artistsRoute(req, env, p, m, { json, fail, firebaseUser, isAdmin }) {
  const DB = env.DB; let _b; const jbody = async () => _b !== undefined ? _b : (_b = await req.json().then(v => v && typeof v === 'object' && !Array.isArray(v) ? v : {}).catch(() => ({})));
  // the public page: the web app opens on the artist
  { const am = p.match(/^\/artist\/([^/]+)\/?$/); if (am && m === 'GET') { const h = normHandle(dec(am[1])); if (!HANDLE.test(h)) return fail(404, 'No such artist'); return new Response(null, { status: 302, headers: { location: '/app#/artist/' + encodeURIComponent(h) } }); } }
  { const pm = p.match(/^\/v1\/pub\/artist\/([A-Za-z0-9_-]{1,128})\/([a-f0-9]{24})\.(webp|jpg|png)$/); if (pm) {
    if (m !== 'GET') return fail(405, 'Not allowed'); const obj = env.FILES && await env.FILES.get(`pub/artist/${pm[1]}/${pm[2]}.${pm[3]}`); if (!obj) return fail(404, 'No picture');
    return new Response(obj.body, { headers: { 'content-type': { webp: 'image/webp', jpg: 'image/jpeg', png: 'image/png' }[pm[3]], 'content-length': String(obj.size), 'cache-control': 'public, max-age=31536000, immutable', 'x-content-type-options': 'nosniff', 'access-control-allow-origin': '*' } }); } }
  { const am = p.match(/^\/v1\/artist\/([^/]+)$/); if (am) {
    if (m !== 'GET') return fail(405, 'Not allowed'); const h = normHandle(dec(am[1])); if (!HANDLE.test(h)) return fail(404, 'No such artist');
    let viewer = null; if (req.headers.get('authorization')) { const u = await firebaseUser(req, env).catch(() => null); viewer = u ? u.uid : null; }
    const pg = await pageOf(env, h, viewer); if (!pg) return fail(404, 'No such artist'); return json(pg); } }

  /* ---------- your own artist profile ---------- */
  if (p === '/v1/me/artist' || /^\/v1\/me\/artist\/(avatar|hero|herom|cdbg)$/.test(p)) {
    const u = await firebaseUser(req, env); if (!u) return fail(401, 'Sign in first');
    const row = await DB.prepare('SELECT * FROM profiles WHERE uid = ?').bind(u.uid).first(); if (!row) return fail(409, 'Open your profile first');
    if (!has021(row)) return fail(500, NEED021);
    const meOut = r => ({ artist_on: !!r.artist_on, artist: r.artist, artist_next: artistNext(r), page: pageOut(cleanPage({}, jparse(r.artist_page, null)).value), hero: pic(r.artist_hero), heroPhone: pic((jparse(r.artist_page, {}) || {}).heroM), cdbg: pic(r.artist_cdbg), ...ownOut(r) });
    if (p === '/v1/me/artist') {
      if (m === 'GET') return json(meOut(row));
      if (m !== 'PUT' && m !== 'POST') return fail(405, 'Not allowed');
      if (!row.handle) return fail(409, 'Pick a username first');
      const r = await applyArtist(env, row, await jbody(), false); if (r.error) return json({ error: r.error, code: r.code || null, next: r.next || null }, r.code === 'artist_locked' ? 409 : 400);
      const now = await DB.prepare('SELECT * FROM profiles WHERE uid = ?').bind(u.uid).first();
      return json({ ok: true, ...meOut(now) });
    }
    if (!env.FILES) return fail(503, 'Storage is not enabled'); const kind = p.split('/').pop();
    const r = m === 'PUT' || m === 'POST' ? await putPic(env, row, kind, req) : m === 'DELETE' ? await delPic(env, row, kind) : { status: 405, error: 'Not allowed' };
    return r.error ? fail(r.status || 400, r.error) : json(r);
  }

  /* ---------- admin ---------- */
  if (!p.startsWith('/v1/admin/artist') && p !== '/v1/admin/relink') return null;
  const u = await firebaseUser(req, env); if (!isAdmin(u)) return fail(403, 'Admins only');
  if (p === '/v1/admin/relink' && m === 'POST') { const body = await jbody();
    const ids = Array.isArray(body && body.ids) ? body.ids.map(String).filter(x => /^[a-z0-9-]{3,64}$/.test(x)) : []; if (!ids.length) return fail(400, 'Pick at least one release');
    const h = body.handle == null || body.handle === '' ? null : normHandle(body.handle); if (h !== null && !HANDLE.test(h)) return fail(400, 'That username looks wrong');
    const st = [DB.prepare(`UPDATE releases SET artist_user = ?, updated = ? WHERE id IN (${ids.map(() => '?').join(',')})`).bind(h, Date.now(), ...ids)];
    if (h) st.push(DB.prepare('INSERT OR IGNORE INTO reserved_handles (handle) SELECT ? WHERE NOT EXISTS (SELECT 1 FROM profiles WHERE handle = ?)').bind(h, h)); // nobody else can take an artist's name
    await DB.batch(st); await audit(env, u, h ? 'relink' : 'unlink', h || null, { ids });
    const prof = h ? await DB.prepare('SELECT uid FROM profiles WHERE handle = ?').bind(h).first() : null;
    return json({ ok: true, ids, handle: h, profile: !!prof });
  }
  if (p === '/v1/admin/artists' && m === 'GET') {
    let profs; try { profs = (await DB.prepare("SELECT * FROM profiles WHERE artist_on = 1 OR artist != '' OR handle IN (SELECT artist_user FROM releases WHERE artist_user IS NOT NULL) OR roles LIKE '%artist%' ORDER BY COALESCE(NULLIF(artist, ''), name, handle)").all()).results; } catch (e) { return fail(500, NEED021); }
    const rels = (await DB.prepare('SELECT id, title, artist, artist_user, listed FROM releases ORDER BY created DESC').all()).results, by = {};
    for (const r of rels) if (r.artist_user) (by[r.artist_user] = by[r.artist_user] || []).push(r.id);
    const artists = profs.map(r => ({ uid: r.uid, handle: r.handle, name: r.name, artist: r.artist, verified: !!r.verified, founder: isFounder(r.handle), artist_on: !!r.artist_on, avatar: r.avatar ? '/v1/pub/' + r.avatar.split('/').slice(1).join('/') : null, hero: pic(r.artist_hero), cdbg: pic(r.artist_cdbg),
      page: pageOut(cleanPage({}, jparse(r.artist_page, null)).value), heroPhone: pic((jparse(r.artist_page, {}) || {}).heroM), own: ownOut(r), artist_changed: r.artist_changed || null, artist_next: artistNext(r), artist_unlock: !!r.artist_unlock, releases: by[r.handle] || [] }));
    const known = new Set(profs.map(r => r.handle)); for (const h of Object.keys(by)) if (!known.has(h)) artists.push({ uid: null, handle: h, name: '', artist: '', verified: false, founder: false, artist_on: false, avatar: null, hero: null, cdbg: null, page: cleanPage({}, null).value, artist_changed: null, artist_next: null, artist_unlock: false, releases: by[h], noProfile: true });
    const un = {}; for (const r of rels) if (!r.artist_user) (un[r.artist] = un[r.artist] || []).push(r.id);
    return json({ artists, unlinked: Object.entries(un).map(([artist, releases]) => ({ artist, releases })) });
  }
  const am = p.match(/^\/v1\/admin\/artist\/([^/]+)(?:\/(avatar|hero|herom|cdbg|unlock))?$/); if (!am) return fail(404, 'Not found');
  const h = normHandle(dec(am[1])), row = HANDLE.test(h) && await DB.prepare('SELECT * FROM profiles WHERE handle = ?').bind(h).first();
  if (!row) return fail(404, `@${h} has no profile yet: that account must open its profile once (Compass app › Profile)`);
  if (!has021(row)) return fail(500, NEED021);
  if (am[2] === 'unlock') { if (m !== 'POST') return fail(405, 'Not allowed'); await DB.prepare('UPDATE profiles SET artist_unlock = 1 WHERE uid = ?').bind(row.uid).run(); await audit(env, u, 'artist-unlock', h); return json({ ok: true }); }
  if (am[2]) { if (!env.FILES) return fail(503, 'Storage is not enabled');
    const r = m === 'PUT' || m === 'POST' ? await putPic(env, row, am[2], req) : m === 'DELETE' ? await delPic(env, row, am[2]) : { status: 405, error: 'Not allowed' };
    if (!r.error) await audit(env, u, 'artist-' + am[2] + (m === 'DELETE' ? '-remove' : ''), h); return r.error ? fail(r.status || 400, r.error) : json(r); }
  if (m !== 'POST' && m !== 'PUT') return fail(405, 'Not allowed');
  const r = await applyArtist(env, row, await jbody(), true); if (r.error) return fail(400, r.error); await audit(env, u, 'artist-edit', h, r.set || null);
  return json({ ok: true, artist: (await pageOf(env, h, null)) });
}
