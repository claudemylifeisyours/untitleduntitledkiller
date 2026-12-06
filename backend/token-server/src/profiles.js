// Profiles, follows and blocks, modelled on X (see docs/plan-profiles.md). Kept in D1; pictures in R2 under pub/.
// Signed in = a Firebase ID token in "Authorization: Bearer ...". "optional" = works signed out, says more when signed in.
//   GET    /v1/me/profile                    your profile; made on the first call (joined = now). The admin account gets @sxteenways.
//   PUT    /v1/me/profile  {fields}          change name, bio, location, website, instagram, tiktok, birth, birth_vis, roles, artist, skin, tone, private
//   DELETE /v1/me/profile                    delete your profile, your follows (both ways), your blocks and your pictures
//   POST   /v1/me/handle   {handle}          claim or change your @handle; the old one is freed at once
//   GET    /v1/handles/:h                    is a handle free?                                              (optional)
//   POST   /v1/me/avatar, /v1/me/banner      upload a picture: the raw WebP bytes as the body, or JSON { webp: base64 } (the desktop app)
//   DELETE /v1/me/avatar, /v1/me/banner      remove it
//   GET    /v1/pub/(avatars|banners)/:uid/:file.webp   the picture, cached for a year                       (public)
//   GET    /v1/u/:handle                     a profile                                                       (optional)
//   GET    /v1/u/:handle/followers|following|friends ?limit=&cursor=   paged lists; friends = mutual follows (optional)
//   GET    /v1/u/:handle/collection ?limit=&cursor=   digital albums they own (count only when hidden)           (optional)
//   POST   /v1/follow/:handle, DELETE /v1/follow/:handle       follow (pending for a private profile) / unfollow or cancel
//   GET    /v1/me/requests, POST /v1/me/requests/:uid {action: approve|deny}   follow requests to your private profile
//   GET    /v1/me/blocks, POST /v1/block/:handle, DELETE /v1/block/:handle
//   GET    /v1/me/mutes, POST /v1/mute/:handle, DELETE /v1/mute/:handle   (024) their posts leave your feeds and search; they aren't told
// Friends (bh-social2): two people who follow each other (both follows approved). A profile says friend: true, counts.friends
// counts them, and a follow (or an approval) that makes two people friends moves their waiting DM request to the inbox.
//   POST   /v1/admin/profile/verified {handle, verified}   POST /v1/admin/profile/rename {handle|uid, to}   (admin)
//   POST   /v1/admin/profiles/reset {confirm: "RESET"}   empties profiles, follows, blocks and pub/ pictures; nothing else (admin)
// Helpers for other modules (messaging): getProfileByHandle, getProfile, isFollowing, isBlocked, relation.

const HANDLE = /^[a-z0-9_.]{2,20}$/;
const ROLES = ['listener', 'artist', 'producer', 'manager'], SKINS = ['crystal', 'dk', 'nightshift', 'glassred', 'unnamed', 'pudding', 'soundboard', 'classic'], SKINS_GONE = ['chrome', 'visualizer', 'aluminum', 'cadet', 'aero'] /* deleted styles: an old app may still send one; it is kept as Movie */, TONES = ['light', 'dark'], VIS = ['public', 'followers', 'me'];
const MAX_JSON = 8 * 1024, PICS = { avatar: { dir: 'avatars', max: 300 * 1024, w: [200, 800], ratio: 1 }, banner: { dir: 'banners', max: 900 * 1024, w: [750, 3000], ratio: 3 } };
const ADMIN_HANDLE = 'sxteenways';
import { artistNext } from './artists.js';
import { friendsInbox } from './messages.js';
import { isFriendRel } from './friends.js';
import { activityFor, presenceDrop } from './presence.js';
import { veteranBadges, officialCommunities, syncVeterans } from './badges.js';
const uidOk = u => typeof u === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(u);
const rand = () => [...crypto.getRandomValues(new Uint8Array(12))].map(b => b.toString(16).padStart(2, '0')).join('');
const len = s => [...s].length;
const dec = s => { try { return decodeURIComponent(s); } catch (e) { return null; } };
const normHandle = h => typeof h === 'string' ? h.trim().replace(/^@/, '').toLowerCase() : '';
// 2-20 of a-z 0-9 _ . with at least one letter or digit ("..", "__" would make broken links)
export const handleOk = h => HANDLE.test(h) && /[a-z0-9]/.test(h);

/* ---------- helpers other modules can use (env = the worker env) ---------- */
// Compass's founders (owner, bh-feed-earth): these @handles carry founder: true wherever the server describes a person (profiles,
// post authors, search, followers and other lists, notifications, Explore, artist pages), and the apps show a red badge that says
// "Founder of Compass" instead of the green verified one. Lower case. Edit this list to change who is a founder; nothing else needs to.
export const FOUNDERS = ['sxteenways', 'tamed', 'scarz']; // scarz: Sean, owner Dec 5 2026
export const isFounder = h => typeof h === 'string' && FOUNDERS.includes(h.toLowerCase());
export const getProfileByHandle = (env, h) => { const n = normHandle(h); return handleOk(n) ? env.DB.prepare('SELECT * FROM profiles WHERE handle = ?').bind(n).first() : Promise.resolve(null); };
export const getProfile = (env, uid) => env.DB.prepare('SELECT * FROM profiles WHERE uid = ?').bind(uid).first();
// 'ok' (approved), 'pending' (asked a private profile) or null
export const isFollowing = async (env, follower, followee) => { const r = await env.DB.prepare('SELECT state FROM follows WHERE follower = ? AND followee = ?').bind(follower, followee).first(); return r ? r.state : null; };
// true when either has blocked the other
export const isBlocked = async (env, a, b) => !!(await env.DB.prepare('SELECT 1 x FROM blocks WHERE (uid = ?1 AND blocked = ?2) OR (uid = ?2 AND blocked = ?1)').bind(a, b).first());
// everything between a viewer and a profile in one query: { following: 'ok'|'pending'|null, followsYou, blocked (viewer blocked them), blockedBy (they blocked the viewer) }
export async function relation(env, viewer, uid) {
  const r = await env.DB.prepare("SELECT (SELECT state FROM follows WHERE follower = ?1 AND followee = ?2) following, EXISTS(SELECT 1 FROM follows WHERE follower = ?2 AND followee = ?1 AND state = 'ok') followsYou, EXISTS(SELECT 1 FROM blocks WHERE uid = ?1 AND blocked = ?2) blocked, EXISTS(SELECT 1 FROM blocks WHERE uid = ?2 AND blocked = ?1) blockedBy").bind(viewer || '', uid).first();
  return { following: r.following || null, followsYou: !!r.followsYou, blocked: !!r.blocked, blockedBy: !!r.blockedBy };
}
/* 024: mutes. Before the migration the table is missing: nobody is muted (checked once per worker until it exists). */
let mutesTable = false;
export async function mutesOn(env) { if (mutesTable) return true; try { mutesTable = !!(await env.DB.prepare("SELECT 1 x FROM sqlite_master WHERE type = 'table' AND name = 'mutes'").first()); } catch (e) { } return mutesTable; }
/** SQL that is true when the viewer (?1) muted the author column given, or 1 = 0 before 024. */
export const notMuted = (on, col) => on ? `NOT EXISTS (SELECT 1 FROM mutes mu WHERE mu.uid = ?1 AND mu.muted = ${col})` : '1 = 1';
// albums someone owns, newest first. Only public facts: no token ids, no certificates.
async function collectionPage(DB, uid, limit, cursor, coverLink) {
  const cur = String(cursor || '').match(/^(\d{1,16})-([a-z0-9-]{3,64})$/), cAt = cur ? +cur[1] : Number.MAX_SAFE_INTEGER, cRel = cur ? cur[2] : '';
  const rows = (await DB.prepare('SELECT t.release, t.no, t.minted, r.title, r.artist, r.cover, r.size, r.listed, r.files, r.released, r.created FROM tokens t JOIN releases r ON r.id = t.release WHERE t.owner = ?1 AND (t.minted < ?2 OR (t.minted = ?2 AND t.release < ?3)) ORDER BY t.minted DESC, t.release DESC LIMIT ?4').bind(uid, cAt, cRel, limit + 1).all()).results;
  const page = rows.slice(0, limit), last = page[page.length - 1];
  /* an unlisted release's cover (a draft the owner holds a copy of) only opens with a signed, expiring link; a listed one is public */
  const items = []; for (const x of page) items.push({ release: x.release, title: x.title, artist: x.artist, cover: !x.cover ? null : x.listed || !coverLink ? `/v1/store/${encodeURIComponent(x.release)}/cover` : await coverLink(x.release), verified: true, no: x.no ?? null, size: x.size ?? null, acquired: x.minted, songs: (() => { try { return JSON.parse(x.files || '[]').length; } catch (e) { return 0; } })(), year: (d => d ? new Date(d).getUTCFullYear() : null)(x.released || x.created) });
  return { items, next: rows.length > limit ? last.minted + '-' + last.release : null };
}

async function readCapped(req, max) { // the body, or null when it is bigger than max
  const cl = req.headers.get('content-length'); if (cl != null && +cl > max) { if (req.body) req.body.cancel().catch(() => {}); return null; }
  if (!req.body) return new Uint8Array(0);
  const rd = req.body.getReader(), parts = []; let n = 0;
  for (;;) { const { done, value } = await rd.read(); if (done) break; n += value.byteLength; if (n > max) { rd.cancel().catch(() => {}); return null; } parts.push(value); }
  const out = new Uint8Array(n); let o = 0; for (const p of parts) { out.set(p, o); o += p.byteLength; } return out;
}

// pictures: WebP (the desktop app), JPEG and PNG (phones: Safari can't make WebP)
const IMG_TYPES = { 'image/webp': 1, 'image/jpeg': 1, 'image/png': 1 }, EXT_TYPES = { webp: 'image/webp', jpg: 'image/jpeg', png: 'image/png' };
export function pngSize(b) { if (b.length < 24 || b[0] !== 0x89 || b[1] !== 0x50 || b[2] !== 0x4e || b[3] !== 0x47 || b[12] !== 0x49 || b[13] !== 0x48) return null; const dv = new DataView(b.buffer, b.byteOffset, b.byteLength); return { w: dv.getUint32(16), h: dv.getUint32(20), animated: false, ext: 'png' }; }
export function jpegSize(b) { if (b.length < 4 || b[0] !== 0xff || b[1] !== 0xd8) return null; let i = 2;
  while (i + 9 < b.length) { if (b[i] !== 0xff) { i++; continue; } const mk = b[i + 1]; if (mk === 0xff) { i++; continue; } if (mk === 0xd8 || mk === 0x01 || (mk >= 0xd0 && mk <= 0xd7)) { i += 2; continue; }
    const len = (b[i + 2] << 8) | b[i + 3]; if (mk >= 0xc0 && mk <= 0xcf && mk !== 0xc4 && mk !== 0xc8 && mk !== 0xcc) return { h: (b[i + 5] << 8) | b[i + 6], w: (b[i + 7] << 8) | b[i + 8], animated: false, ext: 'jpg' }; i += 2 + len; }
  return null; }
// WebP header: size of the picture, or null when it isn't a (still) WebP
export function webpSize(b) {
  const s = (o, n) => String.fromCharCode(...b.subarray(o, o + n));
  if (b.length < 30 || s(0, 4) !== 'RIFF' || s(8, 4) !== 'WEBP') return null;
  const riff = b[4] | b[5] << 8 | b[6] << 16 | b[7] << 24; if (riff + 8 > b.length || riff < 22) return null;
  const kind = s(12, 4);
  if (kind === 'VP8 ') { if (b[23] !== 0x9d || b[24] !== 0x01 || b[25] !== 0x2a) return null; return { w: (b[26] | b[27] << 8) & 0x3fff, h: (b[28] | b[29] << 8) & 0x3fff }; }
  if (kind === 'VP8L') { if (b[20] !== 0x2f) return null; const v = (b[21] | b[22] << 8 | b[23] << 16 | b[24] << 24) >>> 0; return { w: (v & 0x3fff) + 1, h: ((v >>> 14) & 0x3fff) + 1 }; }
  if (kind === 'VP8X') { if (b[20] & 0x02) return { animated: true }; return { w: (b[24] | b[25] << 8 | b[26] << 16) + 1, h: (b[27] | b[28] << 8 | b[29] << 16) + 1 }; }
  return null;
}

/* ---------- checking what PUT /v1/me/profile sends ---------- */
const CTRL = /[\u0000-\u001f\u007f]/, CTRL_KEEP_NL = /[\u0000-\u0009\u000b-\u001f\u007f]/;
const text = (label, max, multi) => v => {
  if (typeof v !== 'string') return { error: label + ' must be text' };
  const t = multi ? v.replace(/\r\n?/g, '\n').trim() : v.trim();
  if ((multi ? CTRL_KEEP_NL : CTRL).test(t)) return { error: label + ' has characters that aren\'t allowed' };
  if (len(t) > max) return { error: `${label} can be up to ${max} characters` };
  return { value: t };
};
const oneOf = (label, list) => v => v === null ? { value: null } : list.includes(v) ? { value: v } : { error: `${label} must be one of: ${list.join(', ')}` };
/* Instagram / TikTok (031): accepts "name", "@name" or a profile link and keeps only the handle */
const socialHandle = (label, ok, host) => v => {
  if (typeof v !== 'string') return { error: label + ' must be text' };
  let h = v.trim(); if (!h) return { value: '' };
  if (/^(https?:\/\/)?(www\.|m\.)?[a-z]+\.com\//i.test(h)) { let u; try { u = new URL(/^https?:/i.test(h) ? h : 'https://' + h); } catch (e) { return { error: label + " isn't a valid link or name" }; } if (!host.test(u.hostname)) return { error: 'That isn\'t a ' + label + ' link' }; h = u.pathname.split('/').filter(Boolean)[0] || ''; }
  h = h.replace(/^@/, ''); if (!ok.test(h)) return { error: label + " name isn't valid" }; return { value: h };
};
const BLANKABLE = ['name', 'bio', 'location', 'website', 'instagram', 'tiktok', 'artist', 'roles', 'birth'], isBlank = x => x == null || x === '';
export const FIELDS = {
  name: text('Name', 50), bio: text('Bio', 160, true), location: text('Location', 30), artist: text('Artist name', 50),
  instagram: socialHandle('Instagram', /^[A-Za-z0-9._]{1,30}$/, /^(?:www\.)?instagram\.com$/i),
  tiktok: socialHandle('TikTok', /^[A-Za-z0-9._]{2,24}$/, /^(?:www\.|m\.)?tiktok\.com$/i),
  website: v => {
    if (typeof v !== 'string') return { error: 'Website must be text' };
    let w = v.trim(); if (!w) return { value: '' };
    if (!/^[a-z][a-z0-9+.-]*:/i.test(w)) w = 'https://' + w; // "example.com" means https://example.com
    let u; try { u = new URL(w); } catch (e) { return { error: 'Website isn\'t a valid address' }; }
    if (u.protocol !== 'https:') return { error: 'Website must start with https://' };
    if (/\s/.test(w) || CTRL.test(w) || u.username || u.password || !u.hostname.includes('.') || u.port) return { error: 'Website isn\'t a valid address' };
    if (len(w) > 100) return { error: 'Website can be up to 100 characters' };
    return { value: w };
  },
  birth: v => {
    if (v === null || v === '') return { value: null };
    const m = typeof v === 'string' && v.match(/^(\d{4})-(\d{2})-(\d{2})$/); if (!m) return { error: 'Birth date must be YYYY-MM-DD' };
    const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
    if (d.getUTCFullYear() !== +m[1] || d.getUTCMonth() !== +m[2] - 1 || d.getUTCDate() !== +m[3] || +m[1] < 1900 || d.getTime() > Date.now()) return { error: 'That birth date is not valid' };
    return { value: v };
  },
  birth_vis: v => VIS.includes(v) ? { value: v } : { error: 'Birth date visibility must be one of: ' + VIS.join(', ') },
  roles: v => {
    if (!Array.isArray(v) || v.length > ROLES.length || !v.every(r => ROLES.includes(r))) return { error: 'Roles must be a list of: ' + ROLES.join(', ') };
    return { value: ROLES.filter(r => v.includes(r)).join(',') };
  },
  skin: v => SKINS_GONE.includes(v) ? { value: 'dk' } : oneOf('Style', SKINS)(v), tone: oneOf('Light or dark', TONES),
  private: v => typeof v === 'boolean' ? { value: v ? 1 : 0 } : { error: 'Private must be true or false' },
  show_collection: v => typeof v === 'boolean' ? { value: v ? 1 : 0 } : { error: 'show_collection must be true or false' },
};

export async function profilesRoute(req, env, { json, fail, signedIn, isAdmin, coverLink }) {
  const url = new URL(req.url), p = url.pathname, m = req.method;
  const mine = /^\/v1\/(me\/(profile|handle|avatar|banner|requests|blocks|mutes)(\/|$)|handles\/|u\/|follow\/|block\/|mute\/|pub\/|admin\/(profile|profiles)\/)/.test(p);
  if (!mine) return null;
  const DB = env.DB;
  const bad = (error, field, status = 400) => json(field ? { error, field } : { error }, status);
  let me; const who = async () => me === undefined ? (me = await signedIn()) : me;
  const need = async () => { const u = await who(); return u ? null : fail(401, 'Sign in first'); };
  const body = async () => { // a JSON object, size-capped
    const b = await readCapped(req, MAX_JSON); if (!b) return { err: fail(413, 'The request is too large') };
    if (!b.length) return { v: {} };
    let v; try { v = JSON.parse(new TextDecoder().decode(b)); } catch (e) { return { err: fail(400, 'Send JSON') }; }
    return v && typeof v === 'object' && !Array.isArray(v) ? { v } : { err: fail(400, 'Send a JSON object') };
  };
  const pic = k => k ? '/v1/' + k : null;
  const byHandle = h => getProfileByHandle(env, h);
  // followers, following, releases (listed albums whose artist is this handle), collection (albums owned), requests (waiting follow requests)
  const counts = row => DB.prepare("SELECT (SELECT COUNT(*) FROM follows WHERE followee = ?1 AND state = 'ok') followers, (SELECT COUNT(*) FROM follows WHERE follower = ?1 AND state = 'ok') following, (SELECT COUNT(*) FROM releases WHERE artist_user = ?2 AND listed = 1) releases, (SELECT COUNT(*) FROM tokens WHERE owner = ?1) collection, (SELECT COUNT(*) FROM follows WHERE followee = ?1 AND state = 'pending') requests, (SELECT COUNT(*) FROM follows a WHERE a.follower = ?1 AND a.state = 'ok' AND EXISTS (SELECT 1 FROM follows b WHERE b.follower = a.followee AND b.followee = ?1 AND b.state = 'ok')) friends").bind(row.uid, row.handle || '').first();
  const countsOut = c => ({ followers: c.followers, following: c.following, friends: c.friends, releases: c.releases, collection: c.collection });
  const reserved = async h => !!(await DB.prepare('SELECT 1 x FROM reserved_handles WHERE handle = ?').bind(h).first());

  // your own row; made on the first call. The admin account gets @sxteenways while it has no handle.
  async function ensure(u) {
    let row = await DB.prepare('SELECT * FROM profiles WHERE uid = ?').bind(u.uid).first();
    if (!row) { const now = Date.now(); await DB.prepare('INSERT OR IGNORE INTO profiles (uid, joined, updated) VALUES (?, ?, ?)').bind(u.uid, now, now).run(); row = await DB.prepare('SELECT * FROM profiles WHERE uid = ?').bind(u.uid).first(); }
    if (!row.handle && isAdmin(u)) {
      const r = await DB.prepare('UPDATE profiles SET handle = ?, updated = ? WHERE uid = ? AND handle IS NULL AND NOT EXISTS (SELECT 1 FROM profiles WHERE handle = ?)').bind(ADMIN_HANDLE, Date.now(), u.uid, ADMIN_HANDLE).run().catch(() => null);
      if (r && r.meta.changes) row.handle = ADMIN_HANDLE;
    }
    return row;
  }
  async function ownJson(row) {
    const c = await counts(row);
    return { uid: row.uid, handle: row.handle || null, name: row.name, bio: row.bio, location: row.location, website: row.website, instagram: row.instagram || '', tiktok: row.tiktok || '', birth: row.birth || null, birth_vis: row.birth_vis, joined: row.joined,
      avatar: pic(row.avatar), banner: pic(row.banner), verified: !!row.verified, founder: isFounder(row.handle), private: !!row.private, roles: row.roles ? row.roles.split(',') : [], artist: row.artist, skin: SKINS_GONE.includes(row.skin) ? 'dk' : row.skin || null, /* a profile saved on a deleted style reads as Movie */ tone: row.tone || null,
      show_collection: !!row.show_collection, updated: row.updated, counts: countsOut(c), requests: c.requests,
      artist_on: !!row.artist_on, artist_next: artistNext(row), veteran: (await veteranBadges(env, [row.uid]))[row.uid] || null, official_community: (await officialCommunities(env, [row.uid]))[row.uid] || null }; // 021; 038: CMP Veteran place, official community: the artist profile is switched on here; its page settings are at /v1/me/artist
  }
  // claim or change a handle in one step; the old one is free as soon as this returns. Releases follow their artist to the new handle.
  async function setHandle(row, raw, admin) {
    const h = normHandle(raw);
    if (!handleOk(h)) return bad('A username is 2 to 20 letters, numbers, _ or . (with at least one letter or number)', 'handle');
    if (row.handle === h) return null;
    if (!admin && await reserved(h)) return bad('That username is reserved', 'handle', 409);
    const other = await DB.prepare('SELECT uid FROM profiles WHERE handle = ?').bind(h).first(); if (other && other.uid !== row.uid) return bad('That username is taken', 'handle', 409);
    const now = Date.now(), st = [DB.prepare('UPDATE profiles SET handle = ?, updated = ? WHERE uid = ?').bind(h, now, row.uid)];
    if (row.handle) st.push(DB.prepare('UPDATE releases SET artist_user = ? WHERE artist_user = ?').bind(h, row.handle));
    try { await DB.batch(st); } catch (e) { if (/UNIQUE/i.test(e.message)) return bad('That username is taken', 'handle', 409); throw e; }
    row.handle = h; row.updated = now; return null;
  }
  // relation between the viewer (may be null) and a profile
  const rel = (viewer, uid) => relation(env, viewer, uid);
  const canSee = (row, viewer, r) => !row.private || (viewer && viewer === row.uid) || (r && r.following === 'ok');
  const cardOf = x => ({ handle: x.handle, name: x.name, bio: x.bio, avatar: pic(x.avatar), verified: !!x.verified, founder: isFounder(x.handle), private: !!x.private });

  /* ---------- public pictures ---------- */
  { const pm = p.match(/^\/v1\/pub\/(avatars|banners)\/([A-Za-z0-9_-]{1,128})\/([a-f0-9]{24})\.(webp|jpg|png)$/); if (pm) {
    if (m !== 'GET') return fail(405, 'Not allowed');
    const obj = env.FILES && await env.FILES.get(`pub/${pm[1]}/${pm[2]}/${pm[3]}.${pm[4]}`); if (!obj) return fail(404, 'No picture');
    return new Response(obj.body, { headers: { 'content-type': EXT_TYPES[pm[4]], 'content-length': String(obj.size), 'cache-control': 'public, max-age=31536000, immutable', 'x-content-type-options': 'nosniff', 'access-control-allow-origin': '*' } }); }
    if (p.startsWith('/v1/pub/')) return fail(404, 'No picture'); }

  /* ---------- handle availability ---------- */
  { const hm = p.match(/^\/v1\/handles\/([^/]+)$/); if (hm) {
    if (m !== 'GET') return fail(405, 'Not allowed');
    const h = normHandle(dec(hm[1]) || ''), u = await who();
    if (!handleOk(h)) return json({ handle: h, valid: false, available: false, reason: 'invalid' });
    const holder = await DB.prepare('SELECT uid FROM profiles WHERE handle = ?').bind(h).first();
    if (holder && u && holder.uid === u.uid) return json({ handle: h, valid: true, available: true, mine: true, reason: null });
    if (holder) return json({ handle: h, valid: true, available: false, reason: 'taken' });
    if (await reserved(h)) return json({ handle: h, valid: true, available: !!(u && isAdmin(u)), reason: 'reserved' });
    return json({ handle: h, valid: true, available: true, reason: null });
  } }

  /* ---------- public profiles and lists ---------- */
  { const um = p.match(/^\/v1\/u\/([^/]+)(?:\/(followers|following|friends|collection))?$/); if (um) {
    if (m !== 'GET') return fail(405, 'Not allowed');
    const u = await who(), viewer = u ? u.uid : null, h = normHandle(dec(um[1]) || '');
    const row = handleOk(h) && await byHandle(h); if (!row) return fail(404, 'No such profile');
    const r = viewer ? await rel(viewer, row.uid) : null, self = viewer === row.uid;
    if (r && r.blockedBy) return fail(404, 'No such profile'); // they blocked you: you can't see them at all
    const see = !(r && r.blocked) && canSee(row, viewer, r), seeCollection = see && (self || !!row.show_collection);
    const limit = Math.max(1, Math.min(100, parseInt(url.searchParams.get('limit')) || 50));
    if (um[2] === 'collection') { // hidden (setting off, private, or you blocked them): the count only
      if (!seeCollection) return json({ hidden: true, count: (await counts(row)).collection, items: [], next: null });
      return json({ hidden: false, count: (await counts(row)).collection, ...await collectionPage(DB, row.uid, limit, url.searchParams.get('cursor'), coverLink) });
    }
    if (um[2]) { // followers / following / friends (both ways), newest first
      if (!see) return json({ error: r && r.blocked ? 'You blocked this profile' : 'This profile is private', private: !!row.private }, 403);
      const cur = (url.searchParams.get('cursor') || '').match(/^(\d{1,16})-([A-Za-z0-9_-]{1,128})$/), cAt = cur ? +cur[1] : Number.MAX_SAFE_INTEGER, cUid = cur ? cur[2] : '';
      const [mineCol, theirCol] = um[2] === 'followers' ? ['followee', 'follower'] : ['follower', 'followee'], both = um[2] === 'friends' ? "AND EXISTS (SELECT 1 FROM follows r WHERE r.follower = p.uid AND r.followee = ?2 AND r.state = 'ok')" : '';
      const rows = (await DB.prepare(`SELECT p.*, f.at f_at, (SELECT state FROM follows WHERE follower = ?1 AND followee = p.uid) rel_following, EXISTS(SELECT 1 FROM follows WHERE follower = p.uid AND followee = ?1 AND state = 'ok') rel_follows_you
        FROM follows f JOIN profiles p ON p.uid = f.${theirCol} WHERE f.${mineCol} = ?2 AND f.state = 'ok' AND p.handle IS NOT NULL ${both}
        AND NOT EXISTS (SELECT 1 FROM blocks b WHERE (b.uid = ?1 AND b.blocked = p.uid) OR (b.uid = p.uid AND b.blocked = ?1))
        AND (f.at < ?3 OR (f.at = ?3 AND f.${theirCol} < ?4)) ORDER BY f.at DESC, f.${theirCol} DESC LIMIT ?5`).bind(viewer || '', row.uid, cAt, cUid, limit + 1).all()).results;
      const more = rows.length > limit, page = rows.slice(0, limit), last = page[page.length - 1];
      return json({ users: page.map(x => ({ ...cardOf(x), ...(viewer ? { following: x.uid === viewer ? null : x.rel_following || null, followsYou: !!x.rel_follows_you, friend: x.uid !== viewer && x.rel_following === 'ok' && !!x.rel_follows_you, me: x.uid === viewer } : {}) })), next: more ? last.f_at + '-' + last.uid : null });
    }
    const c = await counts(row), out = { ...cardOf(row), counts: countsOut(c) };
    { const vb = await veteranBadges(env, [row.uid]); out.veteran = vb[row.uid] || null; } // 038: a CMP Veteran's place (1 to 100)
    if (see) {
      { const oc = await officialCommunities(env, [row.uid]); out.official_community = oc[row.uid] || null; } // 038: the community this artist marked official
      const birthOk = self || row.birth_vis === 'public' || (row.birth_vis === 'followers' && r && r.following === 'ok');
      const rels = (await DB.prepare('SELECT id, title, artist, cover, free, price, created FROM releases WHERE artist_user = ? AND listed = 1 ORDER BY created DESC').bind(row.handle).all()).results;
      Object.assign(out, { location: row.location, website: row.website, instagram: row.instagram || '', tiktok: row.tiktok || '', birth: birthOk ? row.birth || null : null, joined: row.joined, banner: pic(row.banner), roles: row.roles ? row.roles.split(',') : [], artist: row.artist, artist_on: !!row.artist_on,
        releases: rels.map(x => ({ id: x.id, title: x.title, artist: x.artist, cover: x.cover ? `/v1/store/${encodeURIComponent(x.id)}/cover` : null, free: !!x.free, price: x.price, created: x.created })) });
      if (seeCollection) { const cp = await collectionPage(DB, row.uid, 20, null, coverLink); out.collection = cp.items; out.collectionNext = cp.next; } else out.collectionHidden = true; // the first 20; more from /collection
      const act = await activityFor(env, row.uid); if (act) out.activity = act; // bh-presence: only when they have not hidden it
    } else out.limited = true; // private (or blocked by you): only the card
    if (viewer) Object.assign(out, { me: self, followsYou: !!r.followsYou, following: self ? null : r.following || null, friend: !self && isFriendRel(r) /* C1: one rule, src/friends.js */, blocked: !!r.blocked, muted: !self && await mutesOn(env) && !!(await DB.prepare('SELECT 1 x FROM mutes WHERE uid = ? AND muted = ?').bind(viewer, row.uid).first()) });
    return json({ profile: out });
  } }

  /* ---------- everything below needs sign-in ---------- */
  { const n = await need(); if (n) return n; }
  const u = me;

  if (p === '/v1/me/profile') {
    if (m === 'GET') return json({ profile: await ownJson(await ensure(u)) });
    if (m === 'PUT' || m === 'POST') {
      const { v, err } = await body(); if (err) return err;
      /* merge, never replace: only the fields sent change, and a field that already has something in it is never blanked by accident
         (a client that had not loaded the profile yet sends empty boxes). Clearing is explicit: { clear: ['bio'] }. */
      const clear = v.clear; delete v.clear;
      if (clear !== undefined && (!Array.isArray(clear) || clear.length > 20 || !clear.every(k => typeof k === 'string' && BLANKABLE.includes(k)))) return bad('clear must be a list of: ' + BLANKABLE.join(', '), 'clear');
      const keys = Object.keys(v); if (!keys.length && !(clear && clear.length)) return bad('Nothing to change');
      const set = {};
      for (const k of keys) { const chk = FIELDS[k]; if (!chk) return bad(k === 'handle' ? 'Change the username with POST /v1/me/handle' : 'Unknown field: ' + String(k).slice(0, 40), k); const r = chk(v[k]); if (r.error) return bad(r.error, k); set[k] = r.value; }
      const row = await ensure(u), now = Date.now();
      for (const k of clear || []) { if (k in set && !isBlank(set[k])) return bad('You sent a new ' + k + ' and asked to clear it', k); set[k] = k === 'birth' ? null : ''; }
      for (const k of BLANKABLE) if (k in set && isBlank(set[k]) && !isBlank(row[k]) && !(clear || []).includes(k)) return json({ error: `That would erase your ${k === 'birth' ? 'birth date' : k}. Nothing was saved. Your profile may not have finished loading: reopen it and try again.`, field: k, code: 'blank_needs_clear' }, 409);
      if ('artist' in set) { set.artist = String(set.artist || '').trim().replace(/\s+/g, ' '); if (set.artist === row.artist) delete set.artist; else if ('artist_changed' in row) { // 021: the artist name changes once a year (the first one is free)
        const next = artistNext(row); if (next) return json({ error: `You can change your artist name once a year. Next change: ${new Date(next).toISOString().slice(0, 10)}. To change it sooner, contact support.`, field: 'artist', code: 'artist_locked', next }, 409);
        set.artist_changed = row.artist ? now : (row.artist_changed || now); if (row.artist_unlock) set.artist_unlock = 0; } }
      for (const f of ['bio', 'location', 'website', 'instagram', 'tiktok']) if (f in set && ('artist_' + f) in row && row['artist_' + f] == null) set['artist_' + f] = row[f]; // 033: the artist profile keeps what it showed: editing one never changes the other
      const cols = Object.keys(set); if (!cols.length) return json({ ok: true, profile: await ownJson(row) });
      const st = [DB.prepare(`UPDATE profiles SET ${cols.map(c => c + ' = ?').join(', ')}, updated = ? WHERE uid = ?`).bind(...cols.map(c => set[c]), now, u.uid)];
      if (set.private === 0 && row.private) st.push(DB.prepare("UPDATE follows SET state = 'ok' WHERE followee = ? AND state = 'pending'").bind(u.uid)); // going public approves waiting requests, like X
      await DB.batch(st);
      return json({ ok: true, profile: await ownJson(await ensure(u)) });
    }
    if (m === 'DELETE') {
      const row = await DB.prepare('SELECT * FROM profiles WHERE uid = ?').bind(u.uid).first();
      await DB.batch([DB.prepare('DELETE FROM profiles WHERE uid = ?').bind(u.uid), DB.prepare('DELETE FROM follows WHERE follower = ?1 OR followee = ?1').bind(u.uid), DB.prepare('DELETE FROM blocks WHERE uid = ?').bind(u.uid), ...(await mutesOn(env) ? [DB.prepare('DELETE FROM mutes WHERE uid = ?1 OR muted = ?1').bind(u.uid)] : []),
        // an artist's handle stays on their albums: it is held (only an admin can give it out again), so nobody else can take it and pose as them
        DB.prepare('INSERT OR IGNORE INTO reserved_handles (handle) SELECT artist_user FROM releases WHERE artist_user = ? LIMIT 1').bind(row && row.handle || '')]);
      await presenceDrop(env, u.uid);
      if (row && env.FILES) { const ks = [...new Set([row.avatar, row.banner, row.artist_avatar].filter(Boolean))]; if (ks.length) await env.FILES.delete(ks); }
      return json({ ok: true });
    }
    return fail(405, 'Not allowed');
  }
  if (p === '/v1/me/handle') {
    if (m !== 'POST') return fail(405, 'Not allowed');
    const { v, err } = await body(); if (err) return err;
    const row = await ensure(u), e = await setHandle(row, v.handle, isAdmin(u)); if (e) return e;
    return json({ ok: true, profile: await ownJson(row) });
  }
  { const pk = p.match(/^\/v1\/me\/(avatar|banner)$/); if (pk) {
    const kind = PICS[pk[1]], col = pk[1];
    if (!env.FILES) return fail(503, 'Storage is not enabled');
    const row = await ensure(u);
    if (m === 'POST' || m === 'PUT') {
      const ct = (req.headers.get('content-type') || '').split(';')[0].trim().toLowerCase(), big = `Keep the ${col === 'avatar' ? 'picture' : 'header'} under ${kind.max / 1024} KB`;
      if (ct && !IMG_TYPES[ct] && ct !== 'application/json') return fail(415, 'Use a WebP, JPEG or PNG picture');
      let b; if (ct === 'application/json') { // the desktop app sends JSON only: { data: 'data:image/...;base64,...' } (or { webp: base64 })
        const t = await readCapped(req, Math.ceil(kind.max * 4 / 3) + 200); if (!t) return fail(413, big); let j = null; try { j = JSON.parse(new TextDecoder().decode(t)); } catch (e) { }
        const d = j && (typeof j.data === 'string' ? j.data : typeof j.webp === 'string' ? j.webp : null); if (!d) return fail(400, 'Send { data: a data: URL of the picture }');
        try { b = Uint8Array.from(atob(d.replace(/^data:image\/(webp|jpeg|png);base64,/, '')), c => c.charCodeAt(0)); } catch (e) { return fail(400, 'That picture is not valid base64'); } if (b.byteLength > kind.max) return fail(413, big); }
      else { b = await readCapped(req, kind.max); if (!b) return fail(413, big); }
      const sz = (w => w && { ...w, ext: 'webp' })(webpSize(b)) || pngSize(b) || jpegSize(b); if (!sz) return fail(415, 'Use a WebP, JPEG or PNG picture'); if (sz.animated) return fail(415, 'Animated images are not supported');
      const r = sz.w / sz.h; if (sz.w < kind.w[0] || sz.w > kind.w[1] || r < kind.ratio * 0.95 || r > kind.ratio * 1.05) return fail(400, col === 'avatar' ? 'The picture should be approximately 400 × 400 pixels' : 'The header should be approximately 1500 × 500 pixels');
      const key = `pub/${kind.dir}/${u.uid}/${rand()}.${sz.ext}`;
      await env.FILES.put(key, b, { httpMetadata: { contentType: EXT_TYPES[sz.ext], cacheControl: 'public, max-age=31536000, immutable' } });
      const share = col === 'avatar' && 'artist_avatar' in row && (row.artist_avatar == null || row.artist_avatar === row.avatar); // 033: the artist profile still shows this picture: it keeps it
      if (share && row.artist_avatar == null) await DB.prepare('UPDATE profiles SET artist_avatar = ? WHERE uid = ?').bind(row.avatar || '', u.uid).run();
      await DB.prepare(`UPDATE profiles SET ${col} = ?, updated = ? WHERE uid = ?`).bind(key, Date.now(), u.uid).run();
      if (row[col] && row[col] !== key && !share) await env.FILES.delete(row[col]);
      return json({ ok: true, [col]: pic(key) });
    }
    if (m === 'DELETE') { const share = col === 'avatar' && 'artist_avatar' in row && (row.artist_avatar == null || row.artist_avatar === row.avatar);
      if (share && row.artist_avatar == null) await DB.prepare('UPDATE profiles SET artist_avatar = ? WHERE uid = ?').bind(row.avatar || '', u.uid).run();
      await DB.prepare(`UPDATE profiles SET ${col} = NULL, updated = ? WHERE uid = ?`).bind(Date.now(), u.uid).run(); if (row[col] && !share) await env.FILES.delete(row[col]); return json({ ok: true, [col]: null }); }
    return fail(405, 'Not allowed');
  } }

  /* ---------- follow, requests, block ---------- */
  { const fm = p.match(/^\/v1\/(follow|block)\/([^/]+)$/); if (fm) {
    if (m !== 'POST' && m !== 'DELETE') return fail(405, 'Not allowed');
    const h = normHandle(dec(fm[2]) || ''), t = handleOk(h) && await byHandle(h); if (!t) return fail(404, 'No such profile');
    if (t.uid === u.uid) return fail(400, fm[1] === 'follow' ? 'You can\'t follow yourself' : 'You can\'t block yourself');
    const r = await rel(u.uid, t.uid);
    if (fm[1] === 'follow') {
      if (m === 'DELETE') { await DB.prepare('DELETE FROM follows WHERE follower = ? AND followee = ?').bind(u.uid, t.uid).run(); return json({ ok: true, following: null }); }
      if (r.blockedBy) return fail(404, 'No such profile');
      if (r.blocked) return fail(409, 'Unblock @' + t.handle + ' first');
      const own = await ensure(u); if (!own.handle) return fail(409, 'Pick a username first');
      if (r.following) return json({ ok: true, following: r.following });
      const state = t.private ? 'pending' : 'ok';
      await DB.prepare('INSERT OR IGNORE INTO follows (follower, followee, at, state) VALUES (?, ?, ?, ?)').bind(u.uid, t.uid, Date.now(), state).run();
      const friend = state === 'ok' && r.followsYou; if (friend) await friendsInbox(env, u.uid, t.uid); // follow back: friends now
      return json({ ok: true, following: state, friend });
    }
    if (m === 'POST') { // blocking removes follows both ways (and any requests)
      await DB.batch([DB.prepare('INSERT OR IGNORE INTO blocks (uid, blocked, at) VALUES (?, ?, ?)').bind(u.uid, t.uid, Date.now()),
        DB.prepare('DELETE FROM follows WHERE (follower = ?1 AND followee = ?2) OR (follower = ?2 AND followee = ?1)').bind(u.uid, t.uid)]);
      return json({ ok: true, blocked: true });
    }
    await DB.prepare('DELETE FROM blocks WHERE uid = ? AND blocked = ?').bind(u.uid, t.uid).run(); return json({ ok: true, blocked: false });
  } }
  if (p === '/v1/me/requests') {
    if (m !== 'GET') return fail(405, 'Not allowed');
    const rows = (await DB.prepare("SELECT p.*, f.at f_at FROM follows f JOIN profiles p ON p.uid = f.follower WHERE f.followee = ? AND f.state = 'pending' ORDER BY f.at DESC LIMIT 500").bind(u.uid).all()).results;
    return json({ requests: rows.map(x => ({ uid: x.uid, at: x.f_at, ...cardOf(x) })) });
  }
  { const rq = p.match(/^\/v1\/me\/requests\/([^/]+)$/); if (rq) {
    if (m !== 'POST') return fail(405, 'Not allowed');
    const from = dec(rq[1]); if (!uidOk(from)) return fail(400, 'That account ID looks wrong');
    const { v, err } = await body(); if (err) return err;
    if (v.action !== 'approve' && v.action !== 'deny') return bad('action must be approve or deny', 'action');
    const st = v.action === 'approve' ? DB.prepare("UPDATE follows SET state = 'ok' WHERE follower = ? AND followee = ? AND state = 'pending'") : DB.prepare("DELETE FROM follows WHERE follower = ? AND followee = ? AND state = 'pending'");
    const r = await st.bind(from, u.uid).run(); if (!r.meta.changes) return fail(404, 'No such request');
    const friend = v.action === 'approve' && (await isFollowing(env, u.uid, from)) === 'ok'; if (friend) await friendsInbox(env, u.uid, from);
    return json({ ok: true, action: v.action, friend });
  } }
  { const mm = p.match(/^\/v1\/mute\/([^/]+)$/); if (mm) {
    if (m !== 'POST' && m !== 'DELETE') return fail(405, 'Not allowed');
    if (!(await mutesOn(env))) return fail(503, 'Muting isn\'t available yet');
    const h = normHandle(dec(mm[1]) || ''), t = handleOk(h) && await byHandle(h); if (!t) return fail(404, 'No such profile');
    if (t.uid === u.uid) return fail(400, 'You can\'t mute yourself');
    if (m === 'POST') { if ((await rel(u.uid, t.uid)).blockedBy) return fail(404, 'No such profile'); await DB.prepare('INSERT OR IGNORE INTO mutes (uid, muted, at) VALUES (?, ?, ?)').bind(u.uid, t.uid, Date.now()).run(); return json({ ok: true, muted: true }); }
    await DB.prepare('DELETE FROM mutes WHERE uid = ? AND muted = ?').bind(u.uid, t.uid).run(); return json({ ok: true, muted: false });
  } }
  if (p === '/v1/me/mutes') {
    if (m !== 'GET') return fail(405, 'Not allowed'); if (!(await mutesOn(env))) return json({ mutes: [] });
    const rows = (await DB.prepare('SELECT p.*, x.at x_at FROM mutes x JOIN profiles p ON p.uid = x.muted WHERE x.uid = ? AND p.handle IS NOT NULL ORDER BY x.at DESC LIMIT 1000').bind(u.uid).all()).results;
    return json({ mutes: rows.map(x => ({ at: x.x_at, ...cardOf(x) })) });
  }
  if (p === '/v1/me/blocks') {
    if (m !== 'GET') return fail(405, 'Not allowed');
    const rows = (await DB.prepare('SELECT p.*, b.at b_at FROM blocks b JOIN profiles p ON p.uid = b.blocked WHERE b.uid = ? AND p.handle IS NOT NULL ORDER BY b.at DESC LIMIT 1000').bind(u.uid).all()).results;
    return json({ blocks: rows.map(x => ({ at: x.b_at, ...cardOf(x) })) });
  }

  /* ---------- admin ---------- */
  if (p.startsWith('/v1/admin/')) {
    if (!isAdmin(u)) return fail(403, 'Admins only');
    if (m !== 'POST') return fail(405, 'Not allowed');
    const { v, err } = await body(); if (err) return err;
    if (p === '/v1/admin/profile/verified') {
      if (typeof v.verified !== 'boolean') return bad('verified must be true or false', 'verified');
      const t = await byHandle(v.handle); if (!t) return fail(404, 'No such profile');
      { const now = Date.now(); try { await DB.prepare('UPDATE profiles SET verified = ?1, updated = ?2, verified_at = CASE WHEN ?1 = 1 THEN COALESCE(verified_at, ?2) ELSE verified_at END WHERE uid = ?3').bind(v.verified ? 1 : 0, now, t.uid).run(); }
        catch (e) { if (!/no such column/i.test(String(e && e.message))) throw e; await DB.prepare('UPDATE profiles SET verified = ?, updated = ? WHERE uid = ?').bind(v.verified ? 1 : 0, now, t.uid).run(); } // before migration 038
        if (v.verified) await syncVeterans(env); } // 038: the first 100 verified artists become CMP Veterans
      return json({ ok: true, handle: t.handle, verified: v.verified });
    }
    if (p === '/v1/admin/profile/rename') { // any handle, reserved ones too
      const t = v.uid != null ? (uidOk(v.uid) ? await DB.prepare('SELECT * FROM profiles WHERE uid = ?').bind(v.uid).first() : null) : await byHandle(v.handle);
      if (!t) return fail(404, 'No such profile');
      const e = await setHandle(t, v.to, true); if (e) return e;
      return json({ ok: true, uid: t.uid, handle: t.handle });
    }
    if (p === '/v1/admin/profiles/reset') { // profiles, follows, blocks and their pictures; cloud files, plans, tokens and library lists stay
      if (v.confirm !== 'RESET') return bad('Send {"confirm": "RESET"}', 'confirm');
      const res = await DB.batch([DB.prepare('DELETE FROM profiles'), DB.prepare('DELETE FROM follows'), DB.prepare('DELETE FROM blocks')]);
      let pictures = 0;
      if (env.FILES) for (const prefix of ['pub/avatars/', 'pub/banners/']) {
        for (let i = 0; i < 1000; i++) { const l = await env.FILES.list({ prefix, limit: 1000 }); const ks = l.objects.map(o => o.key); if (ks.length) { await env.FILES.delete(ks); pictures += ks.length; } if (!l.truncated) break; }
      }
      return json({ ok: true, profiles: res[0].meta.changes, follows: res[1].meta.changes, blocks: res[2].meta.changes, pictures });
    }
    return fail(404, 'Not found');
  }
  return fail(404, 'Not found');
}
