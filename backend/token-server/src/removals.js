// Hiding and removing digital albums (migration 042). The copy (the token) is never touched: the person still owns it, its number stays, nothing is minted again.
//
//   POST /v1/me/library-state {release, action, reason?, note?, stats?, device?}    (signed in, owner of the copy)
//        action: hide | unhide | remove | restore. reason (remove only): dont_listen | mistake | too_many | dislike | other, with an optional short note.
//        stats: what the app knows at that moment: {plays, listenSecs, songsPlayed, songs, firstPlay, lastPlay}. Days owned is worked out here from the copy.
//        -> { ok, state: 'hidden' | 'removed' | null, changed }   (the same action twice changes nothing and logs nothing)
//   GET  /v1/tokens already carries hold: 'hidden' | 'removed' | null on every copy, so every device (desktop, web, phone) shows the same state.
//   GET  /v1/me/releases/:id/removals                  the artist's totals for their release: counts, reasons, average listening before removal. Never who, never notes.   (creator or admin)
//   GET  /v1/admin/removals?release=&reason=&action=&before=&limit=    every event with the account, plus totals per release and per reason   (admin)

import { ownsRelease } from './partner.js';

export const REASONS = ['dont_listen', 'mistake', 'too_many', 'dislike', 'other'];
export const NEED = 'Apply migration 042 first (migrations-042-library-removals.sql)';
export const has042 = async env => { try { await env.DB.prepare('SELECT uid FROM lib_state LIMIT 1').first(); await env.DB.prepare('SELECT id FROM lib_events LIMIT 1').first(); return true; } catch (e) { return false; } };
const DAY = 864e5, ACTIONS = ['hide', 'unhide', 'remove', 'restore'];
const int = (v, max) => { const n = Math.round(+v); return Number.isFinite(n) && n >= 0 ? Math.min(n, max) : null; };
const stamp = (v, now) => { const n = Math.round(+v); return Number.isFinite(n) && n > 946684800000 && n < now + DAY ? n : null; };
const clean = s => String(s == null ? '' : s).replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim();

/* state per release for one person (used by GET /v1/tokens) */
export async function holdsOf(env, uid) {
  try { const m = new Map(); for (const r of (await env.DB.prepare('SELECT release, state FROM lib_state WHERE uid = ?').bind(uid).all()).results) m.set(r.release, r.state); return m; } catch (e) { return new Map(); }
}

/* the engagement the app sent, kept inside sane bounds; days owned comes from the copy itself */
export function cleanStats(s, minted, now) {
  s = s && typeof s === 'object' ? s : {};
  const first = stamp(s.firstPlay, now), last = stamp(s.lastPlay, now);
  return { plays: int(s.plays, 1e7), listen: int(s.listenSecs, 1e9), played: int(s.songsPlayed, 5000), songs: int(s.songs, 5000), first, last: last != null && first != null && last < first ? first : last, days: minted > 0 ? Math.max(0, Math.floor((now - minted) / DAY)) : int(s.daysOwned, 36500) };
}

const pct = (a, b) => b ? Math.round(a / b * 100) : 0;
/* totals for a set of events: counts by action, reasons of removals, average listening before removal / hide */
function sum(rows) {
  const o = { removals: 0, hides: 0, unhides: 0, restores: 0, reasons: { dont_listen: 0, mistake: 0, too_many: 0, dislike: 0, other: 0, none: 0 } }, rm = { n: 0, listen: 0, plays: 0, days: 0, played: 0 }, hd = { n: 0, listen: 0, plays: 0 };
  for (const r of rows) {
    if (r.action === 'remove') { o.removals++; o.reasons[REASONS.includes(r.reason) ? r.reason : 'none']++; rm.n++; rm.listen += r.listen_secs || 0; rm.plays += r.plays || 0; rm.days += r.days_owned || 0; rm.played += r.songs_played || 0; }
    else if (r.action === 'hide') { o.hides++; hd.n++; hd.listen += r.listen_secs || 0; hd.plays += r.plays || 0; }
    else if (r.action === 'unhide') o.unhides++; else if (r.action === 'restore') o.restores++;
  }
  const avg = (t, k) => t.n ? Math.round(t[k] / t.n * 10) / 10 : 0;
  o.avgListenSecs = avg(rm, 'listen'); o.avgPlays = avg(rm, 'plays'); o.avgDaysOwned = avg(rm, 'days'); o.avgSongsPlayed = avg(rm, 'played');
  o.hideAvgListenSecs = avg(hd, 'listen'); o.hideAvgPlays = avg(hd, 'plays');
  o.neverPlayedPct = pct(rows.filter(r => r.action === 'remove' && !(r.plays > 0)).length, rm.n);
  return o;
}
const COLS = 'at, action, reason, plays, listen_secs, songs_played, days_owned';

export async function removalsRoute(req, env, p, m, { json, fail, firebaseUser, isAdmin }) {
  const mine = p === '/v1/me/library-state', art = p.match(/^\/v1\/me\/releases\/([^/]+)\/removals$/), adm = p === '/v1/admin/removals';
  if (!mine && !art && !adm) return null;
  const user = await firebaseUser(req, env); if (!user) return fail(401, 'Sign in first');
  if (!(await has042(env))) return fail(500, NEED);
  const DB = env.DB, now = Date.now();

  if (mine) {
    if (m === 'GET') return json({ items: [...(await holdsOf(env, user.uid))].map(([release, state]) => ({ release, state })) });
    if (m !== 'POST') return fail(405, 'Not allowed');
    const b = await req.json().then(v => v && typeof v === 'object' && !Array.isArray(v) ? v : {}).catch(() => ({}));
    const release = clean(b.release).slice(0, 100), action = String(b.action || '');
    if (!release || !ACTIONS.includes(action)) return fail(400, 'Say which album and what to do (hide, unhide, remove or restore)');
    const tk = await DB.prepare('SELECT id, minted, redeemed FROM tokens WHERE owner = ? AND release = ?').bind(user.uid, release).first();
    if (!tk) return fail(403, "You don't own this album");
    if ((await DB.prepare('SELECT COUNT(*) AS n FROM lib_events WHERE uid = ? AND at > ?').bind(user.uid, now - 36e5).first()).n >= 300) return fail(429, 'Too many changes. Try again in a little while.');
    const cur = await DB.prepare('SELECT state FROM lib_state WHERE uid = ? AND release = ?').bind(user.uid, release).first(), was = cur ? cur.state : null;
    let to;
    if (action === 'hide') { if (was === 'removed') return fail(409, 'This album is removed. Restore it first.'); to = 'hidden'; }
    else if (action === 'unhide') { if (was === 'removed') return fail(409, 'This album is removed. Restore it first.'); to = null; }
    else if (action === 'remove') to = 'removed';
    else { to = null; if (was !== 'removed') return json({ ok: true, state: was || null, changed: false }); }
    if ((to || null) === (was || null)) return json({ ok: true, state: to, changed: false });
    const reason = action === 'remove' && REASONS.includes(b.reason) ? b.reason : null, note = reason ? clean(b.note).slice(0, 200) || null : null, s = cleanStats(b.stats, tk.minted, now);
    await DB.batch([
      to ? DB.prepare('INSERT INTO lib_state (uid, release, state, at) VALUES (?, ?, ?, ?) ON CONFLICT(uid, release) DO UPDATE SET state = excluded.state, at = excluded.at').bind(user.uid, release, to, now) : DB.prepare('DELETE FROM lib_state WHERE uid = ? AND release = ?').bind(user.uid, release),
      DB.prepare('INSERT INTO lib_events (at, uid, email, release, token, action, reason, note, plays, listen_secs, songs_played, songs, first_play, last_play, days_owned, device) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
        .bind(now, user.uid, user.email || null, release, tk.id, action, reason, note, s.plays, s.listen, s.played, s.songs, s.first, s.last, s.days, clean(b.device).slice(0, 20) || null)]);
    return json({ ok: true, state: to, changed: true });
  }

  if (art) {
    let id; try { id = decodeURIComponent(art[1]); } catch (e) { return fail(400, 'Bad address'); }
    if (m !== 'GET') return fail(405, 'Not allowed');
    if (!isAdmin(user) && !(await ownsRelease(env, user, id))) return fail(404, 'No such release');
    const rows = (await DB.prepare('SELECT ' + COLS + ' FROM lib_events WHERE release = ?').bind(id).all()).results; /* no account, no note: totals only */
    return json({ release: id, ...sum(rows) });
  }

  /* admin */
  if (!isAdmin(user)) return fail(403, 'Admins only');
  if (m !== 'GET') return fail(405, 'Not allowed');
  const u = new URL(req.url), q = u.searchParams, release = clean(q.get('release')).slice(0, 100), reason = q.get('reason') || '', action = q.get('action') || '', limit = Math.max(1, Math.min(500, +q.get('limit') || 100)), before = +q.get('before') || 0;
  const w = [], a = []; if (release) { w.push('e.release = ?'); a.push(release); } if (reason === 'none') w.push("e.action = 'remove' AND e.reason IS NULL"); else if (REASONS.includes(reason)) { w.push('e.reason = ?'); a.push(reason); } if (ACTIONS.includes(action)) { w.push('e.action = ?'); a.push(action); } if (before) { w.push('e.id < ?'); a.push(before); }
  const ev = (await DB.prepare('SELECT e.*, r.title, r.artist FROM lib_events e LEFT JOIN releases r ON r.id = e.release' + (w.length ? ' WHERE ' + w.join(' AND ') : '') + ' ORDER BY e.id DESC LIMIT ?').bind(...a, limit + 1).all()).results;
  const more = ev.length > limit; if (more) ev.pop();
  const all = (await DB.prepare('SELECT e.release, e.action, e.reason, e.plays, e.listen_secs, e.songs_played, e.days_owned, r.title, r.artist FROM lib_events e LEFT JOIN releases r ON r.id = e.release').all()).results, by = new Map();
  for (const r of all) { if (!by.has(r.release)) by.set(r.release, { release: r.release, title: r.title || r.release, artist: r.artist || '', rows: [] }); by.get(r.release).rows.push(r); }
  const totals = [...by.values()].map(x => ({ release: x.release, title: x.title, artist: x.artist, ...sum(x.rows) })).sort((x, y) => y.removals - x.removals || y.hides - x.hides || x.title.localeCompare(y.title));
  const states = (await DB.prepare('SELECT state, COUNT(*) AS n FROM lib_state GROUP BY state').all()).results;
  return json({ events: ev.map(e => ({ id: e.id, at: e.at, uid: e.uid, email: e.email, release: e.release, title: e.title || e.release, artist: e.artist || '', token: e.token, action: e.action, reason: e.reason, note: e.note, plays: e.plays, listenSecs: e.listen_secs, songsPlayed: e.songs_played, songs: e.songs, firstPlay: e.first_play, lastPlay: e.last_play, daysOwned: e.days_owned, device: e.device })), more, totals, all: sum(all), now: { hidden: (states.find(s => s.state === 'hidden') || {}).n || 0, removed: (states.find(s => s.state === 'removed') || {}).n || 0 } });
}
