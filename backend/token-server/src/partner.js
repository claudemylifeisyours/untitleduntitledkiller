// Partners and creators' releases (034). A release has a creator: releases.owner_uid (the account that made it), or, for releases the admin
// panel made, the account whose profile handle is releases.artist_user. The creator can edit their own release in the app. Only a Partner can
// put a NEW release in the Music Store, and there is no artist verification step for a Partner: instead the Partner confirms each publish with
// a recent sign-in (the account is Google sign-in only, so there is no password; the sign-in must be under 5 minutes old) and their PIN
// (the account PIN backup, checked by the same code and lockout as the messages PIN: src/messages.js pinCheck). A partner flag and ID
// (ptn_xxxxxxxx) are set from the admin panel only.
//
//   GET    /v1/me/partner                              am I a partner? my partner ID, and whether my PIN is set / locked
//   POST   /v1/me/partner/apply {note?}                ask to become a Partner (Artist plan or higher); an admin decides
//   GET    /v1/me/sales                                copies and revenue of my releases, per release and per day (price x copies bought)
//   GET    /v1/me/releases                             the releases I made (drafts too)
//   GET    /v1/admin/partner-apps  |  POST /v1/admin/partner-apps/:uid/(approve|reject)   applications                    (admin)
//   POST   /v1/me/releases {title, artist?, description?, price?, free?, size?, id?, from?, edition?}
//                                                      a new draft. Partner only; or, with from (a release of mine) and edition 'deluxe'|'sequel',
//                                                      a new release in that release's family (any creator of it)
//   POST   /v1/me/releases/:id {title?, artist?, description?, price?, free?, size?, upc?, isrcs?}   edit (creator or admin)
//   POST   /v1/me/releases/:id/publish {verifier}      put it in the Store. Partner: recent sign-in + PIN (verifier). Admin: no check
//   POST   /v1/me/releases/:id/unlist                  take it out of the Store (the creator can; a takedown by Compass stays)
//   DELETE /v1/me/releases/:id                         remove a draft nobody has a copy of
//   POST   /v1/me/releases/:id/cover {data}            the cover: { data: 'data:image/(jpeg|png|webp);base64,...' }
//   GET    /v1/me/library  |  /v1/me/library/:colId   my cloud library's projects | one project's songs (what the desktop app synced)
//   POST   /v1/me/releases/:id/import {colId, songs?, cover?}   copy that project's cover and songs into the release (inside the cloud)
//   POST   /v1/me/releases/:id/file {name, data}       a song up to 8 MB: { data: base64 } (or raw bytes: application/octet-stream, ?name=); bigger songs: mpu below
//   POST   /v1/me/releases/:id/mpu {name}              start a big song (5 MiB parts)  -> { uploadId }
//   POST   /v1/me/releases/:id/mpu/:n {name, uploadId, data}   one part (exactly 5 MiB, the last may be smaller) -> { partNumber, etag }; or raw bytes, ?name=&uploadId=
//   POST   /v1/me/releases/:id/mpu/done {name, uploadId, parts}   |  POST .../mpu/abort {name, uploadId}
//   POST   /v1/me/releases/:id/file/delete {name}      remove a song
//   POST   /v1/me/releases/:id/file/rename {from, to}  rename a song (one copy)
//   POST   /v1/me/releases/:id/tracklist {order: [file names]}   the song order (the list of file names, all of them, once each)
//   PUT    /v1/me/releases/:id/kit/(cd|vinyl)/:key {data}   one baked panel (PNG) of the CD or vinyl design
//   POST   /v1/me/releases/:id/kit/(cd|vinyl) {bleed?, caseType?, fmt?, sheets?}   the design's details; DELETE the same path removes the design
//   GET    /v1/store/:id/vinyl/:key                    a baked vinyl panel (like /v1/store/:id/cd/:key)
//   GET    /v1/admin/partners                          partners and what each published                                     (admin)
//   POST   /v1/admin/partners {handle|uid, note?}      make an account a partner (the partner ID is made here)              (admin)
//   POST   /v1/admin/partners/:uid/revoke              take the partner flag away (their releases stay; they cannot publish more)  (admin)
//   POST   /v1/admin/partner-release/:id/takedown {note?} | /restore {relist?}   take a release out of the Store / give it back   (admin)
import { pinCheck, overLimit, MAX_PIN_TRIES } from './messages.js';
import { hit } from './limits.js';
import { checkUpc, checkIsrcs, checkReleased, checkTitles, songTitles } from './charts.js';
import { tierAtLeast } from './cloud.js';
import { commitReplace, newVid, validVid, has041, NEED as NEED41, renameSong, dropSong, releaseVersions } from './versions.js'; // song versions (041)

export const FRESH_SECS = 300; // a publish needs a sign-in no older than this
const ID = /^[a-z0-9-]{3,64}$/, KEY = /^[a-zA-Z]{2,12}$/, CTRL = /[\u0000-\u001f\u007f-\u009f‪-‮⁦-⁩]/;
const AUDIO = { wav: 'audio/wav', mp3: 'audio/mpeg', m4a: 'audio/mp4', aac: 'audio/aac', flac: 'audio/flac', ogg: 'audio/ogg', opus: 'audio/ogg', aif: 'audio/aiff', aiff: 'audio/aiff' };
const IMG = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif' }, GIF_MAX = 15e6; // a GIF cover is kept as the file it is
const VIN_KEYS = ['vFront', 'vBack', 'vSpine', 'vInner', 'vInnerB', 'vLabelA', 'vLabelB'], CD_KEYS = ['front', 'inside', 'tray', 'trayIn', 'spineL', 'spineR', 'disc'];
const PART = 5 * 1024 * 1024, MAX_PARTS = 60, MAX_SMALL = 8 * 1024 * 1024, MAX_FILES = 100, MAX_RELS = 200, MAX_PRICE = 100000; // price in cents
const NEED = 'Apply migration 034 first (migrations-034-partners.sql)';
const jparse = (s, d) => { try { return s ? JSON.parse(s) : d; } catch (e) { return d; } };
const ext = n => (String(n).match(/\.([A-Za-z0-9]{1,5})$/) || [])[1]?.toLowerCase() || '';
const clean = (v, max) => { const t = String(v == null ? '' : v).replace(/\s+/g, ' ').trim(); return [...t].length > max || CTRL.test(t) ? null : t; };
const slug = s => String(s || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 56);
const rand = n => [...crypto.getRandomValues(new Uint8Array(n))].map(b => 'abcdefghjkmnpqrstuvwxyz23456789'[b % 31]).join('');
const b64 = s => { try { const bin = atob(s); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u; } catch (e) { return null; } };
const fileName = n => { const t = String(n == null ? '' : n).replace(/[\\/]/g, '_').replace(/\s+/g, ' ').trim(); return t && t.length <= 200 && !CTRL.test(t) && !t.startsWith('.') ? t : null; };
const sniff = u => !u ? null : u[0] === 0x89 && u[1] === 0x50 && u[2] === 0x4e && u[3] === 0x47 ? 'png' : u[0] === 0xff && u[1] === 0xd8 && u[2] === 0xff ? 'jpg' : u[0] === 0x52 && u[1] === 0x49 && u[2] === 0x46 && u[3] === 0x46 && u[8] === 0x57 && u[9] === 0x45 ? 'webp' : u[0] === 0x47 && u[1] === 0x49 && u[2] === 0x46 && u[3] === 0x38 ? 'gif' : null;
const dataUrl = (s, types) => { const m = /^data:(image\/(?:jpeg|png|webp|gif));base64,/.exec(String(s || '')); if (!m) return null; const u = b64(String(s).slice(m[0].length)); const k = sniff(u); return u && k && types.includes(k) && m[1] === IMG[k] ? { bytes: u, ext: k } : null; };

/* the artist's Compass cloud library (users/<uid>/library.json, written by the desktop app): projects and their songs, for "Add from my library" */
const libTkey = t => (t.ver && (t.versions || []).some(v => v.id === t.ver)) ? t.ver : t.id;
const libExt = t => { const v = (t.versions || []).find(x => x.id === t.ver); return String((v && v.ext) || t.ext || '').replace(/^\./, '').toLowerCase(); };
const libOk = k => typeof k === 'string' && /^[A-Za-z0-9:_.-]{1,120}$/.test(k);
async function readLib(env, uid) { try { const o = env.FILES && await env.FILES.get(`users/${uid}/library.json`); const d = o ? JSON.parse(await o.text()) : null; return d && Array.isArray(d.cols) && Array.isArray(d.tracks) ? d : null; } catch (e) { return null; } }
const libSongs = (lib, c) => { const by = new Map(lib.tracks.filter(t => t && typeof t.id === 'string').map(t => [t.id, t])); return (Array.isArray(c.tracks) ? c.tracks : []).map(id => by.get(id)).filter(Boolean); };

async function audit(env, user, action, target, detail) { try { await env.DB.prepare('INSERT INTO admin_audit (at, uid, email, action, target, detail) VALUES (?, ?, ?, ?, ?, ?)').bind(Date.now(), user.uid, user.email || null, action, target || null, detail ? JSON.stringify(detail).slice(0, 2000) : null).run(); } catch (e) { } }
const has034 = async env => { try { await env.DB.prepare('SELECT owner_uid FROM releases LIMIT 1').first(); await env.DB.prepare('SELECT uid FROM partners LIMIT 1').first(); return true; } catch (e) { return false; } };
const partnerOf = (env, uid) => env.DB.prepare('SELECT * FROM partners WHERE uid = ? AND revoked_at IS NULL').bind(uid).first();
const profileOf = (env, uid) => env.DB.prepare('SELECT uid, handle, name, artist, artist_on FROM profiles WHERE uid = ?').bind(uid).first().catch(() => null);

/* the creator of a release row: the account that made it, or (a release the admin panel made, owner_uid not set) the account whose profile handle the release is linked to */
async function ownsRow(env, user, rel) {
  if (!user || !rel) return false;
  if (rel.owner_uid) return rel.owner_uid === user.uid;
  if (!rel.artist_user) return false;
  const p = await profileOf(env, user.uid); return !!(p && p.handle && p.handle === String(rel.artist_user).toLowerCase());
}
export async function ownsRelease(env, user, id) { try { return await ownsRow(env, user, await env.DB.prepare('SELECT id, owner_uid, artist_user FROM releases WHERE id = ?').bind(id).first()); } catch (e) { return false; } }

const relOut = (r, minted) => ({ id: r.id, title: r.title, artist: r.artist, description: r.description || '', price: r.price, free: !!r.free, size: r.size, minted: r.minted || 0, listed: !!r.listed, created: r.created, updated: r.updated,
  cover: r.cover ? '/v1/store/' + encodeURIComponent(r.id) + '/cover?v=' + (r.updated || 0) : null, songs: jparse(r.files, []).filter(f => AUDIO[ext(f)]), files: jparse(r.files, []),
  cdkit: (k => k && k.keys && k.keys.length ? k : null)(jparse(r.cdkit, null)), vinylkit: (k => k && k.keys && k.keys.length ? k : null)(jparse(r.vinylkit, null)),
  keepOlder: r.keep_older == null ? true : !!r.keep_older, family: r.family || null, edition: r.edition || null, partner_id: r.partner_id || null, owner_uid: r.owner_uid || null, upc: r.upc || null, isrcs: jparse(r.isrcs, {}), released: r.released || null, titles: songTitles(r),
  down: r.down_at ? { at: r.down_at, by: r.down_by || null, note: r.down_note || '' } : null });

/* what a release needs before it can go in the Store */
function publishProblem(r) {
  if (r.down_at) return 'Compass took this release down. Contact support to put it back.';
  if (!r.title || !r.artist) return 'Add a title and an artist name';
  if (!r.cover) return 'Add a cover';
  if (!jparse(r.files, []).some(f => AUDIO[ext(f)])) return 'Add at least one song';
  if (!r.free && !(r.price > 0)) return 'Set a price, or make it free';
  return '';
}

/* make an account a partner: the ID (ptn_xxxxxxxx) is made here, once, and never changes; a revoke keeps the row and a new grant brings the same ID back */
async function grantPartner(env, user, uid, note) {
  const DB = env.DB; let row = await DB.prepare('SELECT * FROM partners WHERE uid = ?').bind(uid).first();
  if (row) await DB.prepare("UPDATE partners SET revoked_at = NULL, revoked_by = NULL, granted_by = ?, note = COALESCE(NULLIF(?, ''), note) WHERE uid = ?").bind(user.email || user.uid, note || '', uid).run();
  else for (let i = 0; i < 6 && !row; i++) { const pid = 'ptn_' + rand(8); try { await DB.prepare('INSERT INTO partners (uid, partner_id, granted_at, granted_by, note) VALUES (?, ?, ?, ?, ?)').bind(uid, pid, Date.now(), user.email || user.uid, note || '').run(); row = { partner_id: pid }; } catch (e) { if (i === 5) throw e; } }
  row = await DB.prepare('SELECT * FROM partners WHERE uid = ?').bind(uid).first(); await audit(env, user, 'partner-grant', uid, { partner_id: row.partner_id }); return row;
}

export async function partnerRoute(req, env, p, m, { json, fail, firebaseUser, isAdmin, releaseSeen }) {
  const mine = p === '/v1/me/partner' || p === '/v1/me/partner/apply' || p === '/v1/me/sales' || p === '/v1/me/releases' || p.startsWith('/v1/me/releases/') || p === '/v1/me/library' || p.startsWith('/v1/me/library/'), adm = p.startsWith('/v1/admin/partners') || p.startsWith('/v1/admin/partner-apps') || p.startsWith('/v1/admin/partner-release/'), pub = /^\/v1\/store\/[^/]+\/vinyl\/[a-zA-Z]{2,12}$/.test(p);
  if (!mine && !adm && !pub) return null;
  const DB = env.DB; let _b; const jbody = async () => _b !== undefined ? _b : (_b = await req.json().then(v => v && typeof v === 'object' && !Array.isArray(v) ? v : {}).catch(() => ({})));
  const big = (max) => { const cl = +(req.headers.get('content-length') || 0); return cl > max; };
  // a song or part can also come as raw bytes (application/octet-stream, details in the query string): the artist site sends release zips this way, without base64
  const raw = (req.headers.get('content-type') || '').split(';')[0].trim() === 'application/octet-stream', rawq = () => { const q = new URL(req.url).searchParams; return { name: q.get('name'), uploadId: q.get('uploadId') }; };
  const rawBody = async max => { const a = await req.arrayBuffer().catch(() => null); return a && a.byteLength <= max ? new Uint8Array(a) : a ? new Uint8Array(max + 1) : null; };

  /* a baked vinyl panel: public once the release is in the Store; drafts only for their creator, an owner of a copy and admins (releaseSeen) */
  if (pub) {
    if (m !== 'GET') return fail(405, 'Not allowed');
    const mm = p.match(/^\/v1\/store\/([^/]+)\/vinyl\/([a-zA-Z]{2,12})$/); let id; try { id = decodeURIComponent(mm[1]); } catch (e) { return fail(400, 'Bad address'); }
    if (!VIN_KEYS.includes(mm[2]) || !(await releaseSeen(req, env, id))) return fail(404, 'No vinyl design');
    const obj = env.FILES && await env.FILES.get(`releases/${id}/vinyl/${mm[2]}.png`); if (!obj) return fail(404, 'No vinyl design');
    return new Response(obj.body, { headers: { 'content-type': 'image/png', 'cache-control': 'public, max-age=300', 'access-control-allow-origin': '*', 'x-content-type-options': 'nosniff' } });
  }

  const user = await firebaseUser(req, env); if (!user) return fail(401, 'Sign in first');
  const admin = isAdmin(user);
  if (!(await has034(env))) return fail(500, NEED);

  /* ---------- admin: partners ---------- */
  if (adm) {
    if (!admin) return fail(403, 'Admins only');
    if (p === '/v1/admin/partners' && m === 'GET') {
      const rows = (await DB.prepare('SELECT p.*, pr.handle, pr.name, pr.artist FROM partners p LEFT JOIN profiles pr ON pr.uid = p.uid ORDER BY p.granted_at DESC').all()).results;
      const rels = (await DB.prepare('SELECT id, title, artist, listed, created, owner_uid, partner_id, down_at, down_note, family, edition FROM releases WHERE partner_id IS NOT NULL ORDER BY created DESC').all()).results;
      return json({ partners: rows.map(r => ({ uid: r.uid, partner_id: r.partner_id, handle: r.handle || null, name: r.name || '', artist: r.artist || '', granted_at: r.granted_at, granted_by: r.granted_by || null, revoked_at: r.revoked_at || null, revoked_by: r.revoked_by || null, note: r.note || '',
        releases: rels.filter(x => x.partner_id === r.partner_id).map(x => ({ id: x.id, title: x.title, artist: x.artist, listed: !!x.listed, created: x.created, down: x.down_at ? { at: x.down_at, note: x.down_note || '' } : null, family: x.family || null, edition: x.edition || null })) })) });
    }
    if (p === '/v1/admin/partners' && m === 'POST') {
      const b = await jbody(), h = String(b.handle || '').trim().replace(/^@+/, '').toLowerCase(); let uid = String(b.uid || '').trim();
      if (!uid && h) { const pr = await DB.prepare('SELECT uid FROM profiles WHERE handle = ?').bind(h).first(); if (!pr) return fail(404, `@${h} has no profile yet: that account must open its profile once`); uid = pr.uid; }
      if (!/^[A-Za-z0-9_-]{6,128}$/.test(uid)) return fail(400, 'Give a username (handle) or an account ID');
      const note = clean(b.note || '', 200); if (note === null) return fail(400, 'That note has characters that are not allowed');
      const row = await grantPartner(env, user, uid, note); return json({ ok: true, uid, partner_id: row.partner_id });
    }
    if (p === '/v1/admin/partner-apps' && m === 'GET') {
      const rows = (await DB.prepare("SELECT a.*, pr.handle, pr.name, pr.artist, c.plan FROM partner_apps a LEFT JOIN profiles pr ON pr.uid = a.uid LEFT JOIN cloud_users c ON c.uid = a.uid ORDER BY (a.status = 'pending') DESC, a.created DESC LIMIT 300").all()).results;
      return json({ apps: rows.map(r => ({ uid: r.uid, handle: r.handle || null, name: r.name || '', artist: r.artist || '', plan: r.plan || 'free', note: r.note || '', status: r.status, created: r.created, decided_at: r.decided_at || null, decided_by: r.decided_by || null })) });
    }
    { const ap = p.match(/^\/v1\/admin\/partner-apps\/([A-Za-z0-9_-]{6,128})\/(approve|reject)$/); if (ap && m === 'POST') {
      const a = await DB.prepare("SELECT * FROM partner_apps WHERE uid = ? AND status = 'pending'").bind(ap[1]).first(); if (!a) return fail(404, 'No pending application from that account');
      if (ap[2] === 'approve') await grantPartner(env, user, ap[1], 'applied on the Artists site');
      await DB.prepare('UPDATE partner_apps SET status = ?, decided_at = ?, decided_by = ? WHERE uid = ?').bind(ap[2] === 'approve' ? 'approved' : 'rejected', Date.now(), user.email || user.uid, ap[1]).run(); await audit(env, user, 'partner-app-' + ap[2], ap[1]); return json({ ok: true }); } }
    { const rv = p.match(/^\/v1\/admin\/partners\/([A-Za-z0-9_-]{6,128})\/revoke$/); if (rv && m === 'POST') {
      const r = await DB.prepare('UPDATE partners SET revoked_at = ?, revoked_by = ? WHERE uid = ? AND revoked_at IS NULL').bind(Date.now(), user.email || user.uid, rv[1]).run(); if (!r.meta.changes) return fail(404, 'That account is not an active partner');
      await audit(env, user, 'partner-revoke', rv[1]); return json({ ok: true }); } }
    { const td = p.match(/^\/v1\/admin\/partner-release\/([^/]+)\/(takedown|restore)$/); if (td && m === 'POST') {
      const id = decodeURIComponent(td[1]), b = await jbody(), rel = await DB.prepare('SELECT * FROM releases WHERE id = ?').bind(id).first(); if (!rel) return fail(404, 'No such release');
      if (td[2] === 'takedown') { const note = clean(b.note || '', 300); if (note === null) return fail(400, 'That note has characters that are not allowed');
        await DB.prepare('UPDATE releases SET listed = 0, down_at = ?, down_by = ?, down_note = ?, updated = ? WHERE id = ?').bind(Date.now(), user.email || user.uid, note || '', Date.now(), id).run(); await audit(env, user, 'release-takedown', id, { note }); return json({ ok: true }); }
      await DB.prepare('UPDATE releases SET down_at = NULL, down_by = NULL, down_note = NULL, listed = ?, updated = ? WHERE id = ?').bind(b.relist ? 1 : rel.listed, Date.now(), id).run(); await audit(env, user, 'release-restore', id, { relist: !!b.relist }); return json({ ok: true }); } }
    return fail(404, 'Not found');
  }

  /* ---------- me ---------- */
  if (p === '/v1/me/partner' && m === 'GET') {
    const pt = await partnerOf(env, user.uid), bk = await DB.prepare('SELECT tries, locked FROM key_backups WHERE uid = ?').bind(user.uid).first().catch(() => null);
    const ap = await DB.prepare('SELECT status, created FROM partner_apps WHERE uid = ?').bind(user.uid).first(), cu = await DB.prepare('SELECT plan, plan_until FROM cloud_users WHERE uid = ?').bind(user.uid).first().catch(() => null);
    return json({ partner: !!pt, partnerId: pt ? pt.partner_id : null, admin, canApply: tierAtLeast(cu, 'artist'), application: ap ? { status: ap.status, at: ap.created } : null, pin: { set: !!bk, locked: !!(bk && (bk.locked || bk.tries >= MAX_PIN_TRIES)), triesLeft: bk ? (bk.locked ? 0 : MAX_PIN_TRIES - bk.tries) : 0 }, freshSecs: FRESH_SECS });
  }
  if (p === '/v1/me/partner/apply' && m === 'POST') {
    if (await partnerOf(env, user.uid)) return fail(409, 'You are already a Partner');
    const cu = await DB.prepare('SELECT plan, plan_until FROM cloud_users WHERE uid = ?').bind(user.uid).first().catch(() => null); if (!tierAtLeast(cu, 'artist')) return fail(403, 'Partner applications are open to accounts on the Artist plan or higher');
    if (await hit(env, user.uid + ':partnerapp', 5, 864e5)) return fail(429, 'Slow down a little'); const note = clean((await jbody()).note || '', 500); if (note === null) return fail(400, 'That note has characters that are not allowed');
    const old = await DB.prepare('SELECT status FROM partner_apps WHERE uid = ?').bind(user.uid).first(); if (old && old.status === 'pending') return fail(409, 'Your application is waiting for a decision');
    await DB.prepare("INSERT INTO partner_apps (uid, created, note, status) VALUES (?, ?, ?, 'pending') ON CONFLICT(uid) DO UPDATE SET created = excluded.created, note = excluded.note, status = 'pending', decided_at = NULL, decided_by = NULL").bind(user.uid, Date.now(), note).run();
    return json({ ok: true });
  }
  if (p === '/v1/me/sales' && m === 'GET') { // copies and revenue of the releases I made. Revenue is price x copies bought (origin 'purchase'); free copies, codes and gifts are counted as copies only
    const rels = (await DB.prepare("SELECT id, title, price, free, size, listed, created FROM releases WHERE owner_uid = ? OR (owner_uid IS NULL AND artist_user IS NOT NULL AND artist_user = (SELECT handle FROM profiles WHERE uid = ?)) ORDER BY created DESC").bind(user.uid, user.uid).all()).results;
    if (!rels.length) return json({ releases: [], days: [], total: { copies: 0, sold: 0, cents: 0 } });
    const ids = rels.map(r => r.id), ph = ids.map(() => '?').join(','), since = Date.now() - 90 * 864e5;
    const by = (await DB.prepare(`SELECT release, COUNT(*) copies, SUM(origin = 'purchase') sold FROM tokens WHERE release IN (${ph}) GROUP BY release`).bind(...ids).all()).results, per = Object.fromEntries(by.map(x => [x.release, x]));
    const day = (await DB.prepare(`SELECT release, strftime('%Y-%m-%d', minted / 1000, 'unixepoch') d, COUNT(*) copies, SUM(origin = 'purchase') sold FROM tokens WHERE release IN (${ph}) AND minted >= ? GROUP BY release, d ORDER BY d`).bind(...ids, since).all()).results;
    const price = Object.fromEntries(rels.map(r => [r.id, r.free ? 0 : r.price])), days = {};
    for (const x of day) { const d = days[x.d] || (days[x.d] = { day: x.d, copies: 0, sold: 0, cents: 0 }); d.copies += x.copies; d.sold += x.sold || 0; d.cents += (x.sold || 0) * price[x.release]; }
    const out = rels.map(r => { const t = per[r.id] || {}; return { id: r.id, title: r.title, listed: !!r.listed, price: r.price, free: !!r.free, copies: t.copies || 0, sold: t.sold || 0, cents: (t.sold || 0) * price[r.id] }; });
    return json({ releases: out, days: Object.values(days), total: out.reduce((a, r) => ({ copies: a.copies + r.copies, sold: a.sold + r.sold, cents: a.cents + r.cents }), { copies: 0, sold: 0, cents: 0 }) });
  }
  if (p === '/v1/me/releases' && m === 'GET') {
    const rows = admin && new URL(req.url).searchParams.get('all') === '1' ? (await DB.prepare('SELECT * FROM releases ORDER BY created DESC').all()).results
      : (await DB.prepare("SELECT * FROM releases WHERE owner_uid = ? OR (owner_uid IS NULL AND artist_user IS NOT NULL AND artist_user = (SELECT handle FROM profiles WHERE uid = ?)) ORDER BY created DESC").bind(user.uid, user.uid).all()).results;
    return json({ releases: rows.map(r => relOut(r)) });
  }
  if (p === '/v1/me/releases' && m === 'POST') { // a new draft
    if (await hit(env, user.uid + ':relnew', 30, 3600e3)) return fail(429, 'Slow down a little');
    const b = await jbody(), pt = await partnerOf(env, user.uid), prof = await profileOf(env, user.uid); let from = null, edition = null;
    if (b.from != null) { from = await DB.prepare('SELECT * FROM releases WHERE id = ?').bind(String(b.from)).first(); edition = String(b.edition || '');
      if (!from || !(admin || await ownsRow(env, user, from))) return fail(404, 'No such release of yours'); if (!['deluxe', 'sequel'].includes(edition)) return fail(400, 'edition is deluxe or sequel'); }
    else if (!pt && !admin) return fail(403, 'Only Partners can make new releases');
    const n = (await DB.prepare('SELECT COUNT(*) n FROM releases WHERE owner_uid = ?').bind(user.uid).first()).n; if (n >= MAX_RELS) return fail(409, 'That is the most releases one account can have');
    let title = clean(b.title != null ? b.title : from ? (edition === 'deluxe' ? from.title + ' (Deluxe)' : from.title + ' 2') : '', 200); if (!title) return fail(400, 'Give the release a title (up to 200 characters)');
    const artistName = clean(b.artist != null ? b.artist : from ? from.artist : (prof && prof.artist_on && prof.artist) || (prof && prof.name) || '', 200); if (!artistName) return fail(400, 'Give the artist name');
    const price = from && b.price == null ? from.price : Math.round(+b.price || 0), free = b.free != null ? !!b.free : from ? !!from.free : false;
    if (!(price >= 0 && price <= MAX_PRICE)) return fail(400, 'The price is up to $1,000'); const size = b.size == null || b.size === '' ? null : Math.round(+b.size); if (size != null && !(size >= 1 && size <= 1e6)) return fail(400, 'Copies are 1 to 1,000,000, or leave it empty for unlimited');
    const desc = clean(b.description != null ? b.description : from ? from.description : '', 2000); if (desc === null) return fail(400, 'The description has characters that are not allowed');
    let id = b.id != null ? String(b.id) : slug(artistName + ' ' + title); if (!ID.test(id) && b.id == null) id = (slug(title) || 'release') + '-' + rand(4); if (!ID.test(id)) return fail(400, 'The id is a-z, 0-9 and -, 3 to 64 characters');
    const base = id; for (let i = 2; b.id == null && i < 40 && await DB.prepare('SELECT 1 FROM releases WHERE id = ?').bind(id).first(); i++) id = (base.slice(0, 60) + '-' + i);
    if (await DB.prepare('SELECT 1 FROM releases WHERE id = ?').bind(id).first()) return fail(409, 'That id is taken');
    const now = Date.now(), fam = from ? from.family || from.id : null, handle = prof && prof.handle ? prof.handle : from ? from.artist_user : null;
    const st = [DB.prepare("INSERT INTO releases (id, title, artist, free, size, files, price, listed, description, created, updated, artist_user, owner_uid, partner_id, family, edition) VALUES (?, ?, ?, ?, ?, '[]', ?, 0, ?, ?, ?, ?, ?, ?, ?, ?)")
      .bind(id, title, artistName, free ? 1 : 0, size, free ? 0 : price, desc, now, now, handle || null, user.uid, pt ? pt.partner_id : from ? from.partner_id : null, fam, edition)];
    if (from && !from.family) st.push(DB.prepare('UPDATE releases SET family = ? WHERE id = ?').bind(from.id, from.id)); // the first edition names its family
    await DB.batch(st);
    if (from && from.cover && env.FILES) { const o = await env.FILES.get(`releases/${from.id}/${from.cover}`); if (o) { const cv = 'cover.' + (ext(from.cover) || 'jpg'); await env.FILES.put(`releases/${id}/${cv}`, await o.arrayBuffer(), { httpMetadata: o.httpMetadata }); await DB.prepare('UPDATE releases SET cover = ? WHERE id = ?').bind(cv, id).run(); } } // the cover comes along; songs are added
    await audit(env, user, from ? 'release-' + edition : 'release-new', id, { partner: pt ? pt.partner_id : null });
    return json({ ok: true, release: relOut(await DB.prepare('SELECT * FROM releases WHERE id = ?').bind(id).first()) });
  }

  if (p === '/v1/me/library' && m === 'GET') { // the projects in my cloud library
    const lib = await readLib(env, user.uid); if (!lib) return json({ projects: [], empty: true });
    return json({ projects: lib.cols.filter(c => c && typeof c.id === 'string' && !c.example && c.inCloud !== false && Array.isArray(c.tracks)).slice(0, 300).map(c => ({ id: c.id, name: String(c.name || 'Untitled project').slice(0, 200), type: c.type || 'album', artists: (Array.isArray(c.artists) ? c.artists : []).filter(a => typeof a === 'string').slice(0, 5), songCount: libSongs(lib, c).filter(t => AUDIO[libExt(t)]).length, cover: c.cover ? 'art:' + c.cover : null })) });
  }
  { const lm = p.match(/^\/v1\/me\/library\/([A-Za-z0-9_-]{1,40})$/); if (lm && m === 'GET') { // one project: its songs, and which of them are really in the cloud
    const lib = await readLib(env, user.uid), c = lib && lib.cols.find(x => x && x.id === lm[1]); if (!c) return fail(404, 'No such project in your cloud library');
    const songs = libSongs(lib, c).filter(t => AUDIO[libExt(t)]).slice(0, MAX_FILES), have = await Promise.all(songs.map(t => libOk(libTkey(t)) ? env.FILES.head(`users/${user.uid}/files/${libTkey(t)}`) : null));
    return json({ id: c.id, name: String(c.name || '').slice(0, 200), artists: (Array.isArray(c.artists) ? c.artists : []).filter(a => typeof a === 'string').slice(0, 5), cover: c.cover ? 'art:' + c.cover : null,
      songs: songs.map((t, i) => ({ id: t.id, title: String(t.title || 'Untitled').slice(0, 200), ext: libExt(t), size: have[i] ? have[i].size : 0, inCloud: !!have[i] })) }); } }
  if (p.startsWith('/v1/me/library')) return fail(404, 'Not found');

  const rm = p.match(/^\/v1\/me\/releases\/([^/]+)(?:\/(.+))?$/); if (!rm) return fail(404, 'Not found');
  let id; try { id = decodeURIComponent(rm[1]); } catch (e) { return fail(400, 'Bad address'); } const sub = rm[2] || '';
  if (!ID.test(id)) return fail(404, 'No such release of yours');
  let rel = await DB.prepare('SELECT * FROM releases WHERE id = ?').bind(id).first();
  if (!rel || !(admin || await ownsRow(env, user, rel))) return fail(404, 'No such release of yours'); // creator or admin only, on every route below
  const touch = async set => { const cols = Object.keys(set); await DB.prepare(`UPDATE releases SET ${cols.map(c => c + ' = ?').join(', ')}, updated = ? WHERE id = ?`).bind(...cols.map(c => set[c]), Date.now(), id).run(); rel = await DB.prepare('SELECT * FROM releases WHERE id = ?').bind(id).first(); };
  const files = () => jparse(rel.files, []);

  if (sub === '' && m === 'GET') return json({ release: relOut(rel) });
  if (sub === '' && m === 'POST') { // edit the details
    const b = await jbody(), set = {};
    if ('title' in b) { const t = clean(b.title, 200); if (!t) return fail(400, 'Give the release a title (up to 200 characters)'); set.title = t; }
    if ('artist' in b) { const t = clean(b.artist, 200); if (!t) return fail(400, 'Give the artist name (up to 200 characters)'); set.artist = t; }
    if ('description' in b) { const t = String(b.description == null ? '' : b.description).trim(); if ([...t].length > 2000 || CTRL.test(t.replace(/[\n\r\t]/g, ''))) return fail(400, 'The description is up to 2,000 characters'); set.description = t; }
    if ('free' in b) set.free = b.free ? 1 : 0;
    if ('price' in b) { const n = Math.round(+b.price); if (!(n >= 0 && n <= MAX_PRICE)) return fail(400, 'The price is up to $1,000'); set.price = n; }
    if ('size' in b) { if (b.size == null || b.size === '') set.size = null; else { const n = Math.round(+b.size); if (!(n >= 1 && n <= 1e6)) return fail(400, 'Copies are 1 to 1,000,000, or empty for unlimited'); if (n < (rel.minted || 0)) return fail(400, `${rel.minted} copies are already made, so it can't go lower`); set.size = n; } }
    const free = 'free' in set ? set.free : rel.free; if (free) set.price = 0; else if ((set.price ?? rel.price) <= 0 && ('free' in b || 'price' in b)) return fail(400, 'Set a price, or make it free');
    if ('keepOlder' in b) set.keep_older = b.keepOlder ? 1 : 0; // free releases: the default for "Listeners can keep older versions" on each replacement
    if ('upc' in b) { const u = checkUpc(b.upc); if (!u.ok) return fail(400, 'UPC: ' + u.error); set.upc = u.value; }
    if ('isrcs' in b) { const c = checkIsrcs(b.isrcs, files().filter(f => AUDIO[ext(f)])); if (!c.ok) return fail(400, 'ISRC: ' + c.error); set.isrcs = JSON.stringify(c.value); }
    if ('released' in b) { const c = checkReleased(b.released); if (!c.ok) return fail(400, 'Release date: ' + c.error); set.released = c.value; } // 044
    if ('titles' in b) { const c = checkTitles(b.titles, files().filter(f => AUDIO[ext(f)])); if (!c.ok) return fail(400, 'Song title: ' + c.error); set.titles = JSON.stringify(c.value); }
    if (!Object.keys(set).length) return json({ ok: true, release: relOut(rel) });
    await touch(set); await audit(env, user, 'release-edit', id, Object.keys(set)); return json({ ok: true, release: relOut(rel) });
  }
  if (sub === '' && m === 'DELETE') { // a draft nobody has a copy of
    if (rel.listed || rel.minted > 0 || (await DB.prepare('SELECT 1 FROM tokens WHERE release = ?').bind(id).first())) return fail(409, 'Only a draft with no copies can be removed. Take it out of the Store first.');
    if (env.FILES) { let cursor; for (let i = 0; i < 20; i++) { const l = await env.FILES.list({ prefix: `releases/${id}/`, cursor, limit: 500 }); if (l.objects.length) await env.FILES.delete(l.objects.map(o => o.key)); if (!l.truncated) break; cursor = l.cursor; } }
    await DB.prepare('DELETE FROM releases WHERE id = ?').bind(id).run(); try { await DB.prepare('DELETE FROM song_versions WHERE release = ?').bind(id).run(); } catch (e) { } await audit(env, user, 'release-delete', id); return json({ ok: true });
  }

  if (sub === 'publish' && m === 'POST') {
    const b = await jbody(), pt = await partnerOf(env, user.uid); if (!pt && !admin) return fail(403, 'Only Partners can put releases in the Store');
    const prob = publishProblem(rel); if (prob) return fail(400, prob);
    if (!admin) { // a Partner confirms: a recent sign-in, then the PIN (the same PIN check and lockout as the messages PIN)
      if (!(user.authTime > Date.now() / 1000 - FRESH_SECS)) return json({ error: 'Sign in again to publish', code: 'recent_signin' }, 401);
      const wait = await overLimit(env, user.uid, 'unlock'); if (wait) return json({ error: 'Too many tries. Wait a moment and try again.', retryAfter: wait }, 429);
      if (typeof b.verifier !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(b.verifier)) return json({ error: 'Enter your PIN', code: 'pin_needed' }, 400);
      const bk = await DB.prepare('SELECT * FROM key_backups WHERE uid = ?').bind(user.uid).first(); if (!bk) return json({ error: 'Set a PIN first (Social › Messages), then publish', code: 'no_pin' }, 428);
      const r = await pinCheck(env, user.uid, b.verifier, bk);
      if (!r.ok) { await audit(env, user, 'partner-pin-fail', id); return json({ error: r.noTry || r.locked ? 'Too many wrong PINs. The PIN is locked.' : `Wrong PIN. ${r.triesLeft} ${r.triesLeft === 1 ? 'try' : 'tries'} left.`, triesLeft: r.triesLeft, locked: !!r.locked, code: r.locked ? 'pin_locked' : 'pin_wrong' }, r.noTry ? 423 : 403); }
    }
    await touch({ listed: 1 }); await audit(env, user, 'release-publish', id, { partner: pt ? pt.partner_id : null }); return json({ ok: true, release: relOut(rel) });
  }
  if (sub === 'unlist' && m === 'POST') { await touch({ listed: 0 }); await audit(env, user, 'release-unlist', id); return json({ ok: true, release: relOut(rel) }); }

  /* ---------- files ---------- */
  if (!env.FILES) return fail(503, 'Storage is not enabled');
  const setFiles = async (list, extra) => touch({ files: JSON.stringify(list), ...(extra || {}) });
  const songName = n => { const f = fileName(n); return f && AUDIO[ext(f)] && !/^cover\./i.test(f) ? f : null; };
  if (sub === 'cover' && m === 'POST') {
    if (big(21e6)) return fail(413, 'Keep the cover under 8 MB (a GIF cover can be up to 15 MB)'); const b = await jbody(), im = dataUrl(b.data, ['jpg', 'png', 'webp', 'gif']); if (!im) return fail(400, 'Send { data: a data: URL of a JPEG, PNG, WebP or GIF picture }'); if (im.bytes.length > (im.ext === 'gif' ? GIF_MAX : 8e6)) return fail(413, im.ext === 'gif' ? 'GIF covers can be up to 15 MB.' : 'Keep the cover under 8 MB');
    const name = 'cover.' + im.ext; await env.FILES.put(`releases/${id}/${name}`, im.bytes, { httpMetadata: { contentType: IMG[im.ext] } });
    if (rel.cover && rel.cover !== name) await env.FILES.delete(`releases/${id}/${rel.cover}`); await touch({ cover: name }); return json({ ok: true, cover: relOut(rel).cover });
  }
  if (sub === 'import' && m === 'POST') { // songs and cover from a project in my own cloud library, copied inside the cloud (nothing is downloaded or sent again)
    if (await hit(env, user.uid + ':relimp', 30, 3600e3)) return fail(429, 'Slow down a little');
    const b = await jbody(), lib = await readLib(env, user.uid); if (!lib) return fail(404, 'Your cloud library is empty. Turn on Cloud sync in Compass Music Player first.');
    const c = lib.cols.find(x => x && x.id === b.colId); if (!c) return fail(404, 'No such project in your cloud library');
    const all = libSongs(lib, c), want = Array.isArray(b.songs) ? [...new Set(b.songs.map(String))] : all.map(t => t.id), by = new Map(all.map(t => [t.id, t]));
    const list = files(), added = [], skipped = []; let n = list.filter(f => AUDIO[ext(f)]).length;
    for (const sid of want) { const t = by.get(sid); if (!t) { skipped.push({ id: sid, why: 'Not in that project' }); continue; }
      const e = libExt(t), key = libTkey(t), title = String(t.title || 'Untitled');
      if (!AUDIO[e] || !libOk(key)) { skipped.push({ id: sid, title, why: 'Not an audio file Compass can store' }); continue; }
      if (list.length >= MAX_FILES) { skipped.push({ id: sid, title, why: 'A release holds up to ' + MAX_FILES + ' songs' }); continue; }
      const o = await env.FILES.get(`users/${user.uid}/files/${key}`); if (!o) { skipped.push({ id: sid, title, why: 'Not in your cloud yet (sync that project from the desktop app)' }); continue; }
      if (o.size > PART * MAX_PARTS) { skipped.push({ id: sid, title, why: 'Too big for a release song' }); continue; }
      const name = songName(String(++n).padStart(2, '0') + ' ' + title.replace(/[\\/:*?"<>|]/g, '').replace(/\s+/g, ' ').trim().slice(0, 120) + '.' + e); if (!name) { skipped.push({ id: sid, title, why: 'The song name is not allowed' }); continue; }
      if (list.includes(name)) { skipped.push({ id: sid, title, why: 'A song with that name is already there' }); continue; }
      await env.FILES.put(`releases/${id}/${name}`, o.body, { httpMetadata: { contentType: AUDIO[e] } }); list.push(name); added.push(name); }
    if (added.length) await setFiles(list);
    let cover = false;
    if (b.cover !== false && c.cover && libOk('art:' + c.cover)) { const o = await env.FILES.get(`users/${user.uid}/files/art:${c.cover}`);
      if (o && o.size <= GIF_MAX) { const u = new Uint8Array(await o.arrayBuffer()), k = sniff(u); if (k && (k === 'gif' || o.size <= 8e6)) { const name = 'cover.' + k; await env.FILES.put(`releases/${id}/${name}`, u, { httpMetadata: { contentType: IMG[k] } }); if (rel.cover && rel.cover !== name) await env.FILES.delete(`releases/${id}/${rel.cover}`); await touch({ cover: name }); cover = true; } } }
    await audit(env, user, 'release-import', id, { col: c.id, songs: added.length, cover }); return json({ ok: true, added, skipped, cover, release: relOut(rel) });
  }
  if (sub === 'file' && m === 'POST') {
    if (big(MAX_SMALL * 1.4 + 1000)) return fail(413, 'Songs over 8 MB are sent in parts'); const b = raw ? rawq() : await jbody(), name = songName(b.name); if (!name) return fail(400, 'Use a song file: WAV, MP3, M4A, AAC, FLAC, OGG, OPUS or AIFF');
    const u = raw ? await rawBody(MAX_SMALL) : typeof b.data === 'string' ? b64(b.data) : null; if (!u || !u.length) return fail(400, 'Send { name, data: base64 }'); if (u.length > MAX_SMALL) return fail(413, 'Songs over 8 MB are sent in parts');
    const list = files(); if (!list.includes(name) && list.length >= MAX_FILES) return fail(409, 'That is the most songs a release can have');
    await env.FILES.put(`releases/${id}/${name}`, u, { httpMetadata: { contentType: AUDIO[ext(name)] } }); await setFiles(list.includes(name) ? list : [...list, name]); return json({ ok: true, files: files() });
  }

  /* ---------- replacing a song after release (041): every replacement is kept as a version, never overwritten ---------- */
  if (sub === 'versions' && m === 'GET') { if (!(await has041(env))) return json({ songs: [] }); return json({ songs: await releaseVersions(env, id, false) }); }
  if (sub === 'replace' || sub.startsWith('replace/')) {
    if (!(await has041(env))) return fail(500, NEED41);
    const target = b => { const name = fileName(b.name); return name && AUDIO[ext(name)] && files().includes(name) && name !== rel.cover ? name : null; };
    const opts = async b => { const note = clean(b.note || '', 140); if (note === null) return null; return { note, keepOlder: b.keepOlder == null ? rel.keep_older !== 0 : !!b.keepOlder }; };
    if (sub === 'replace' && m === 'POST') {
      if (big(MAX_SMALL * 1.4 + 1000)) return fail(413, 'Songs over 8 MB are sent in parts'); const b = await jbody(), name = target(b); if (!name) return fail(404, 'No such song'); const o = await opts(b); if (!o) return fail(400, 'The note has characters that are not allowed (up to 140)');
      const u = typeof b.data === 'string' ? b64(b.data) : null; if (!u || !u.length) return fail(400, 'Send { name, data: base64, note?, keepOlder? }'); if (u.length > MAX_SMALL) return fail(413, 'Songs over 8 MB are sent in parts');
      if (await hit(env, user.uid + ':relrep', 60, 3600e3)) return fail(429, 'Slow down a little');
      const vid = newVid(); await env.FILES.put(`releases/${id}/versions/${vid}/${name}`, u, { httpMetadata: { contentType: AUDIO[ext(name)] } });
      const r = await commitReplace(env, user, rel, name, vid, o); if (!r.ok) return fail(r.status, r.error); rel = await DB.prepare('SELECT * FROM releases WHERE id = ?').bind(id).first(); return json({ ok: true, version: r.version, release: relOut(rel) });
    }
    if (sub === 'replace/mpu' && m === 'POST') { const b = await jbody(), name = target(b); if (!name) return fail(404, 'No such song'); if (await hit(env, user.uid + ':relrep', 60, 3600e3)) return fail(429, 'Slow down a little');
      const vid = newVid(), up = await env.FILES.createMultipartUpload(`releases/${id}/versions/${vid}/${name}`, { httpMetadata: { contentType: AUDIO[ext(name)] } }); return json({ ok: true, uploadId: up.uploadId, vid, part: PART }); }
    { const mp = sub.match(/^replace\/mpu\/(\d{1,3})$/); if (mp && m === 'POST') {
      if (big(PART * 1.4 + 1000)) return fail(413, 'A part is 5 MiB'); const b = await jbody(), name = target(b), n = +mp[1]; if (!name || !validVid(b.vid) || !(n >= 1 && n <= MAX_PARTS) || typeof b.uploadId !== 'string' || b.uploadId.length > 400) return fail(400, 'Bad part');
      const u = typeof b.data === 'string' ? b64(b.data) : null; if (!u || !u.length || u.length > PART) return fail(400, 'A part is up to 5 MiB');
      const r = await env.FILES.resumeMultipartUpload(`releases/${id}/versions/${b.vid}/${name}`, b.uploadId).uploadPart(n, u); return json({ ok: true, partNumber: r.partNumber, etag: r.etag }); } }
    if (sub === 'replace/mpu/done' && m === 'POST') { const b = await jbody(), name = target(b); if (!name || !validVid(b.vid) || typeof b.uploadId !== 'string' || !Array.isArray(b.parts) || !b.parts.length || b.parts.length > MAX_PARTS) return fail(400, 'Bad upload'); const o = await opts(b); if (!o) return fail(400, 'The note has characters that are not allowed (up to 140)');
      const parts = b.parts.map(x => ({ partNumber: +x.partNumber, etag: String(x.etag || '') })); if (parts.some(x => !(x.partNumber >= 1 && x.partNumber <= MAX_PARTS) || !x.etag)) return fail(400, 'Bad parts');
      if (await DB.prepare('SELECT 1 FROM song_versions WHERE id = ?').bind(b.vid).first()) return fail(409, 'That upload was already used'); // a finished upload can never overwrite a saved version
      try { await env.FILES.resumeMultipartUpload(`releases/${id}/versions/${b.vid}/${name}`, b.uploadId).complete(parts); } catch (e) { return fail(400, "The upload didn't finish. Send the song again."); }
      const r = await commitReplace(env, user, rel, name, b.vid, o); if (!r.ok) return fail(r.status, r.error); rel = await DB.prepare('SELECT * FROM releases WHERE id = ?').bind(id).first(); return json({ ok: true, version: r.version, release: relOut(rel) }); }
    if (sub === 'replace/mpu/abort' && m === 'POST') { const b = await jbody(), name = target(b); if (name && validVid(b.vid) && typeof b.uploadId === 'string') { try { await env.FILES.resumeMultipartUpload(`releases/${id}/versions/${b.vid}/${name}`, b.uploadId).abort(); } catch (e) { } } return json({ ok: true }); }
    return fail(404, 'Not found');
  }
  if (sub === 'mpu' && m === 'POST') { const b = await jbody(), name = songName(b.name); if (!name) return fail(400, 'Use a song file: WAV, MP3, M4A, AAC, FLAC, OGG, OPUS or AIFF');
    if (!files().includes(name) && files().length >= MAX_FILES) return fail(409, 'That is the most songs a release can have');
    if (await hit(env, user.uid + ':relmpu', 60, 3600e3)) return fail(429, 'Slow down a little');
    const up = await env.FILES.createMultipartUpload(`releases/${id}/${name}`, { httpMetadata: { contentType: AUDIO[ext(name)] } }); return json({ ok: true, uploadId: up.uploadId, part: PART }); }
  { const mp = sub.match(/^mpu\/(\d{1,3})$/); if (mp && m === 'POST') {
    if (big(PART * 1.4 + 1000)) return fail(413, 'A part is 5 MiB'); const b = raw ? rawq() : await jbody(), name = songName(b.name), n = +mp[1]; if (!name || !(n >= 1 && n <= MAX_PARTS) || typeof b.uploadId !== 'string' || b.uploadId.length > 400) return fail(400, 'Bad part');
    const u = raw ? await rawBody(PART) : typeof b.data === 'string' ? b64(b.data) : null; if (!u || !u.length || u.length > PART) return fail(400, 'A part is up to 5 MiB');
    const r = await env.FILES.resumeMultipartUpload(`releases/${id}/${name}`, b.uploadId).uploadPart(n, u); return json({ ok: true, partNumber: r.partNumber, etag: r.etag }); } }
  if (sub === 'mpu/done' && m === 'POST') { const b = await jbody(), name = songName(b.name); if (!name || typeof b.uploadId !== 'string' || !Array.isArray(b.parts) || !b.parts.length || b.parts.length > MAX_PARTS) return fail(400, 'Bad upload');
    const parts = b.parts.map(x => ({ partNumber: +x.partNumber, etag: String(x.etag || '') })); if (parts.some(x => !(x.partNumber >= 1 && x.partNumber <= MAX_PARTS) || !x.etag)) return fail(400, 'Bad parts');
    try { await env.FILES.resumeMultipartUpload(`releases/${id}/${name}`, b.uploadId).complete(parts); } catch (e) { return fail(400, "The upload didn't finish. Send the song again."); }
    const list = files(); await setFiles(list.includes(name) ? list : [...list, name]); return json({ ok: true, files: files() }); }
  if (sub === 'mpu/abort' && m === 'POST') { const b = await jbody(), name = songName(b.name); if (name && typeof b.uploadId === 'string') { try { await env.FILES.resumeMultipartUpload(`releases/${id}/${name}`, b.uploadId).abort(); } catch (e) { } } return json({ ok: true }); }
  if (sub === 'file/delete' && m === 'POST') { const b = await jbody(), name = fileName(b.name), list = files(); if (!name || !list.includes(name) || name === rel.cover) return fail(404, 'No such song');
    await env.FILES.delete(`releases/${id}/${name}`); await dropSong(env, id, name); await setFiles(list.filter(f => f !== name)); return json({ ok: true, files: files() }); }
  if (sub === 'file/rename' && m === 'POST') { const b = await jbody(), from = fileName(b.from), to = songName(b.to), list = files(); if (!from || !to || !list.includes(from) || from === rel.cover || !AUDIO[ext(from)]) return fail(404, 'No such song');
    if (from === to) return json({ ok: true, files: list }); if (list.includes(to) || to === rel.cover) return fail(409, 'A song with that name is already there');
    const o = await env.FILES.get(`releases/${id}/${from}`); if (!o) return fail(404, 'No such song'); await env.FILES.put(`releases/${id}/${to}`, await o.arrayBuffer(), { httpMetadata: { contentType: AUDIO[ext(to)] } });
    await env.FILES.delete(`releases/${id}/${from}`); await renameSong(env, id, from, to); { const ti = songTitles(rel), is = jparse(rel.isrcs, {}), ex = {}; if (from in ti) { delete ti[from]; ex.titles = JSON.stringify(ti); } if (is[from]) { is[to] = is[from]; delete is[from]; ex.isrcs = JSON.stringify(is); } await setFiles(list.map(f => f === from ? to : f), ex); } return json({ ok: true, files: files() }); } /* renamed: the new name is the title (an admin's title for the old name goes); its ISRC moves with it */
  if (sub === 'tracklist' && m === 'POST') { const b = await jbody(), list = files(); const ord = Array.isArray(b.order) ? b.order.map(String) : null;
    if (!ord || ord.length !== list.length || new Set(ord).size !== ord.length || ord.some(f => !list.includes(f))) return fail(400, 'Send every file once, in the order you want');
    await setFiles(ord); return json({ ok: true, files: files() }); }

  /* ---------- the CD or vinyl design: baked panels, attached the same way ---------- */
  { const km = sub.match(/^kit\/(cd|vinyl)(?:\/([a-zA-Z]{2,12}))?$/); if (km) {
    const kind = km[1], col = kind === 'cd' ? 'cdkit' : 'vinylkit', keys = kind === 'cd' ? CD_KEYS : VIN_KEYS, dir = `releases/${id}/${kind === 'cd' ? 'cd' : 'vinyl'}`;
    let kit = jparse(rel[col], null) || {}; kit.keys = Array.isArray(kit.keys) ? kit.keys : [];
    if (km[2]) { if (m !== 'PUT' || !keys.includes(km[2])) return fail(405, 'Not allowed');
      if (big(12e6 * 1.4 + 1000)) return fail(413, 'That panel is too big'); const b = await jbody(), im = dataUrl(b.data, ['png']); if (!im || im.ext !== 'png') return fail(400, 'Send { data: a data: URL of the panel as a PNG }'); if (im.bytes.length > 12e6) return fail(413, 'That panel is too big');
      await env.FILES.put(`${dir}/${km[2]}.png`, im.bytes, { httpMetadata: { contentType: 'image/png' } }); if (!kit.keys.includes(km[2])) kit.keys.push(km[2]); }
    else if (m === 'POST') { const b = await jbody(); if (b.bleed != null) { const n = +b.bleed; if (!(n >= 0 && n <= 20)) return fail(400, 'Bad bleed'); kit.bleed = n; } if (b.fmt != null) kit.fmt = String(b.fmt).slice(0, 20); if (b.caseType != null) kit.caseType = String(b.caseType).slice(0, 20);
      if (b.sheets != null) { if (!Array.isArray(b.sheets) || b.sheets.length > 20) return fail(400, 'Bad sheets'); kit.sheets = b.sheets.filter(x => typeof x === 'string' && x.length <= 20); } kit.v = 1; }
    else if (m === 'DELETE') { for (const k of kit.keys) await env.FILES.delete(`${dir}/${k}.png`); kit = null; }
    else return fail(405, 'Not allowed');
    if (kit) kit.at = Date.now(); await touch({ [col]: kit ? JSON.stringify(kit) : null }); await audit(env, user, 'release-' + kind + 'kit' + (kit ? '' : '-remove'), id); return json({ ok: true, [col]: kit });
  } }
  return fail(404, 'Not found');
}
