// Activity status on Social profiles (bh-presence, migration 035): an online dot while someone is in the app, otherwise "Active 5m ago",
// what they are doing, the project they allow to be named, and the song they play. It is optional: on by default, one switch hides all of it.
// Both the desktop app and the web/phone app report and read it.
//   GET  /v1/me/presence                     { hidden, adminHidden, activity }: your own switch and what others would see
//   PUT  /v1/me/presence {hidden}            turn your activity off (true: nothing is stored or shown) or on again
//   POST /v1/me/presence {kind, playing?, project?, song?, artist?, dev}   a report: sent when something changes and about every 60 seconds
//   POST /v1/me/presence {bye: true, dev}    this device closed: you show "Active just now" and then "Active 5m ago"
//   (profiles.js adds `activity` to GET /v1/u/:handle, posts.js adds `online: true` to a post's author; both only when the person has not hidden it)
//   Admin (panel-api.js): GET /v1/admin/presence, POST /v1/admin/presence/clear, POST /v1/admin/presence/hide
// The app never sends a hidden project's name or its songs; this module also keeps only plain text, capped, and stores nothing while hidden.
import { hit, readObj, slowDown } from './limits.js';

export const ONLINE_MS = 120e3;            // no report for 2 minutes: gone (the app reports every 60 seconds)
export const LAST_MAX_MS = 30 * 864e5;     // older than 30 days: nothing is shown
export const KINDS = ['online', 'library', 'cdplayer', 'launcher', 'social', 'store', 'creator', 'editing', 'drawer'];
export const DEVS = ['desktop', 'web'];
const MAX = { project: 60, song: 80, artist: 60 };
const MAX_BODY = 2048, RATE = 30; // reports a minute (the app sends at most about 15)
const BAD = new RegExp('[\\u0000-\\u001f\\u007f-\\u009f\\u200b-\\u200f\\u2028-\\u202e\\u2060-\\u2069\\ufeff]', 'g');
/* plain text: no control or direction-changing characters, one line, capped by characters */
export const plain = (v, max) => typeof v === 'string' ? [...v.replace(BAD, ' ').replace(/\s+/g, ' ').trim()].slice(0, max).join('').trim() : '';
const uidOk = u => typeof u === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(u);

let tableOk = false;
/** Before migration 035 the table is missing: nothing is shown and reports are refused (checked once per worker until it exists). */
export async function presenceOn(env) { if (tableOk) return true; try { tableOk = !!(await env.DB.prepare("SELECT 1 x FROM sqlite_master WHERE type = 'table' AND name = 'presence'").first()); } catch (e) { } return tableOk; }

/** What others may see for a stored row, or null. Offline gives only when they were last active. */
export function viewOf(r, now = Date.now()) {
  if (!r || r.hidden || r.admin_hidden || !(r.at > 0)) return null;
  const at = Math.min(r.at, now); if (now - at > LAST_MAX_MS) return null;
  if (!(r.live && now - at < ONLINE_MS)) return { online: false, at };
  const out = { online: true, at, kind: KINDS.includes(r.kind) ? r.kind : 'online' };
  if (r.playing) out.playing = true;
  if (r.project) out.project = r.project;
  if (r.song) { out.song = r.song; if (r.artist) out.artist = r.artist; }
  return out;
}
/** The activity of one person as others see it, or null (hidden, never reported, too old, or no migration yet). */
export async function activityFor(env, uid) {
  try { return viewOf(await env.DB.prepare('SELECT * FROM presence WHERE uid = ?').bind(uid).first()); } catch (e) { return null; }
}
/** Which of these people are in the app right now and have not hidden it (for the dot next to a name in Social). */
export async function onlineSet(env, uids) {
  const want = [...new Set(uids.filter(Boolean))]; if (!want.length) return new Set();
  try {
    const rows = (await env.DB.prepare('SELECT uid FROM presence WHERE uid IN (SELECT value FROM json_each(?)) AND hidden = 0 AND admin_hidden = 0 AND live = 1 AND at > ?').bind(JSON.stringify(want), Date.now() - ONLINE_MS).all()).results;
    return new Set(rows.map(r => r.uid));
  } catch (e) { return new Set(); }
}
/** Like onlineSet, but with what each person is doing (what activityFor shows: the same privacy: hidden people never appear). Map of uid to { kind, project?, song?, artist?, playing?, at }. */
export async function onlineViews(env, uids) {
  const want = [...new Set(uids.filter(Boolean))], out = new Map(); if (!want.length) return out;
  try {
    const rows = (await env.DB.prepare('SELECT * FROM presence WHERE uid IN (SELECT value FROM json_each(?)) AND hidden = 0 AND admin_hidden = 0 AND live = 1 AND at > ?').bind(JSON.stringify(want), Date.now() - ONLINE_MS).all()).results;
    for (const r of rows) { const v = viewOf(r); if (v && v.online) { const { online, ...rest } = v; out.set(r.uid, rest); } }
  } catch (e) { }
  return out;
}
/** The profile was deleted: its activity goes too. */
export async function presenceDrop(env, uid) { try { await env.DB.prepare('DELETE FROM presence WHERE uid = ?').bind(uid).run(); } catch (e) { } }
/** Hourly: an expired row keeps only when the person was last active (no project, song or artist), and rows nobody could see any more go. */
export async function presenceCleanup(env, now = Date.now()) {
  try {
    const a = await env.DB.prepare("UPDATE presence SET live = 0, kind = 'online', playing = 0, project = '', song = '', artist = '' WHERE at < ? AND (project != '' OR song != '' OR artist != '' OR live = 1 OR playing = 1)").bind(now - ONLINE_MS).run();
    const b = await env.DB.prepare('DELETE FROM presence WHERE hidden = 0 AND admin_hidden = 0 AND at < ?').bind(now - LAST_MAX_MS).run();
    return (a.meta.changes || 0) + (b.meta.changes || 0);
  } catch (e) { return 0; }
}

/** Check a report. Returns { value } (the fields to store) or { error }. */
export function cleanReport(v) {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return { error: 'Send a JSON object' };
  const dev = v.dev == null ? 'web' : v.dev; if (!DEVS.includes(dev)) return { error: 'dev must be one of: ' + DEVS.join(', ') };
  if (v.bye === true) return { value: { bye: true, dev } };
  if (!KINDS.includes(v.kind)) return { error: 'kind must be one of: ' + KINDS.join(', ') };
  for (const k of ['project', 'song', 'artist']) if (v[k] != null && typeof v[k] !== 'string') return { error: k + ' must be text' };
  if (v.playing != null && typeof v.playing !== 'boolean') return { error: 'playing must be true or false' };
  const song = plain(v.song, MAX.song), project = plain(v.project, MAX.project), artist = song ? plain(v.artist, MAX.artist) : '';
  return { value: { dev, kind: v.kind, playing: song || v.playing === true ? 1 : 0, project, song, artist } };
}

const STATE = r => ({ hidden: !!(r && r.hidden), adminHidden: !!(r && r.admin_hidden) });

export async function presenceRoute(req, env, p, m, { firebaseUser, json, fail }) {
  if (p !== '/v1/me/presence') return null;
  const u = await firebaseUser(req, env); if (!u) return fail(401, 'Sign in first');
  if (!(await presenceOn(env))) return fail(503, 'Activity isn\'t available yet');
  const DB = env.DB, row = () => DB.prepare('SELECT * FROM presence WHERE uid = ?').bind(u.uid).first();
  if (m === 'GET') { const r = await row(); return json({ ...STATE(r), activity: viewOf(r) }); }
  if (m !== 'PUT' && m !== 'POST') return fail(405, 'Not allowed');
  if (await hit(env, u.uid + ':presence', RATE, 60e3)) return slowDown(json);
  const cl = req.headers.get('content-length'); if (cl != null && +cl > MAX_BODY) return fail(413, 'The request is too large');
  const text = await req.text(); if (text.length > MAX_BODY) return fail(413, 'The request is too large');
  let v; try { v = text ? JSON.parse(text) : {}; } catch (e) { return fail(400, 'Send JSON'); }
  if (m === 'PUT') { // the switch: hidden clears everything stored at once
    if (!v || typeof v.hidden !== 'boolean') return fail(400, 'hidden must be true or false');
    await DB.prepare(`INSERT INTO presence (uid, hidden) VALUES (?1, ?2) ON CONFLICT(uid) DO UPDATE SET hidden = ?2,
      at = CASE WHEN ?2 = 1 THEN 0 ELSE at END, live = CASE WHEN ?2 = 1 THEN 0 ELSE live END, kind = CASE WHEN ?2 = 1 THEN 'online' ELSE kind END, playing = CASE WHEN ?2 = 1 THEN 0 ELSE playing END,
      project = CASE WHEN ?2 = 1 THEN '' ELSE project END, song = CASE WHEN ?2 = 1 THEN '' ELSE song END, artist = CASE WHEN ?2 = 1 THEN '' ELSE artist END`).bind(u.uid, v.hidden ? 1 : 0).run();
    const r = await row(); return json({ ok: true, ...STATE(r), activity: viewOf(r) });
  }
  const c = cleanReport(v); if (c.error) return fail(400, c.error);
  const now = Date.now(), x = c.value;
  if (x.bye) { // only the device that reported last can take you offline: a phone closing does not hide the computer
    await DB.prepare("UPDATE presence SET live = 0, kind = 'online', playing = 0, project = '', song = '', artist = '' WHERE uid = ? AND hidden = 0 AND admin_hidden = 0 AND live = 1 AND dev = ?").bind(u.uid, x.dev).run();
    return json({ ok: true });
  }
  // nothing is stored for a person who hid it (the update's WHERE is false, so no row changes)
  const r = await DB.prepare(`INSERT INTO presence (uid, at, live, dev, kind, playing, project, song, artist) VALUES (?1, ?2, 1, ?3, ?4, ?5, ?6, ?7, ?8)
    ON CONFLICT(uid) DO UPDATE SET at = ?2, live = 1, dev = ?3, kind = ?4, playing = ?5, project = ?6, song = ?7, artist = ?8 WHERE hidden = 0 AND admin_hidden = 0`).bind(u.uid, now, x.dev, x.kind, x.playing, x.project, x.song, x.artist).run();
  if (!r.meta.changes) return json({ ok: true, ...STATE(await row()), stored: false });
  return json({ ok: true, hidden: false, adminHidden: false, stored: true });
}

/* ---------- admin (called from panel-api.js, after the admin check) ---------- */
const adminRow = (x, now) => { const v = viewOf({ ...x, hidden: 0, admin_hidden: 0 }, now); return { uid: x.uid, handle: x.handle || null, name: x.name || '', online: !!(v && v.online), at: x.at || 0, kind: x.kind, playing: !!x.playing, project: x.project || '', song: x.song || '', artist: x.artist || '', dev: x.dev || '', hidden: !!x.hidden, adminHidden: !!x.admin_hidden }; };
/** Rows for the admin page: who is online (newest first), or a search by @username, name or account ID. */
export async function adminList(env, q, limit) {
  const now = Date.now(), DB = env.DB, cols = 'SELECT pr.uid, p.handle, p.name, pr.* FROM presence pr LEFT JOIN profiles p ON p.uid = pr.uid';
  let rows;
  if (q) { const h = q.replace(/^@/, '').toLowerCase(), like = '%' + h.replace(/[\\%_]/g, c => '\\' + c) + '%';
    rows = (await DB.prepare(`SELECT p.uid, p.handle, p.name, pr.hidden, pr.admin_hidden, COALESCE(pr.at, 0) at, COALESCE(pr.live, 0) live, COALESCE(pr.dev, '') dev, COALESCE(pr.kind, 'online') kind, COALESCE(pr.playing, 0) playing, COALESCE(pr.project, '') project, COALESCE(pr.song, '') song, COALESCE(pr.artist, '') artist
      FROM profiles p LEFT JOIN presence pr ON pr.uid = p.uid WHERE p.uid = ?1 OR p.handle = ?2 OR p.handle LIKE ?3 ESCAPE '\\' OR p.name LIKE ?3 ESCAPE '\\' ORDER BY COALESCE(pr.at, 0) DESC LIMIT ?4`).bind(q, h, like, limit).all()).results;
  } else rows = (await DB.prepare(`${cols} WHERE pr.at > 0 OR pr.hidden = 1 OR pr.admin_hidden = 1 ORDER BY (pr.live = 1 AND pr.at > ?1) DESC, pr.at DESC LIMIT ?2`).bind(now - ONLINE_MS, limit).all()).results;
  const t = await DB.prepare('SELECT COALESCE(SUM(live = 1 AND at > ?1 AND hidden = 0 AND admin_hidden = 0), 0) online, COALESCE(SUM(hidden), 0) hidden, COALESCE(SUM(admin_hidden), 0) adminHidden, COUNT(*) total FROM presence').bind(now - ONLINE_MS).first();
  return { totals: { online: t.online, hidden: t.hidden, adminHidden: t.adminHidden, total: t.total }, rows: rows.map(x => adminRow(x, now)) };
}
/** Clear what is stored (activity and last active), or force it hidden / allow it again. uid must be a valid account ID. */
export async function adminClear(env, uid) {
  if (!uidOk(uid)) return false;
  await env.DB.prepare("UPDATE presence SET at = 0, live = 0, kind = 'online', playing = 0, project = '', song = '', artist = '', dev = '' WHERE uid = ?").bind(uid).run(); return true;
}
export async function adminHide(env, uid, hidden) {
  if (!uidOk(uid)) return false;
  await env.DB.prepare(`INSERT INTO presence (uid, admin_hidden) VALUES (?1, ?2) ON CONFLICT(uid) DO UPDATE SET admin_hidden = ?2,
    at = CASE WHEN ?2 = 1 THEN 0 ELSE at END, live = CASE WHEN ?2 = 1 THEN 0 ELSE live END, kind = CASE WHEN ?2 = 1 THEN 'online' ELSE kind END, playing = CASE WHEN ?2 = 1 THEN 0 ELSE playing END,
    project = CASE WHEN ?2 = 1 THEN '' ELSE project END, song = CASE WHEN ?2 = 1 THEN '' ELSE song END, artist = CASE WHEN ?2 = 1 THEN '' ELSE artist END`).bind(uid, hidden ? 1 : 0).run(); return true;
}
