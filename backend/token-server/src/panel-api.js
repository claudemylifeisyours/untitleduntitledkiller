// The admin panel's own routes (/admin, src/admin.js). index.js calls panelRoute() inside its admin block, after the admin check,
// so every route here is admin-only. Returns null for anything it does not handle.
//   GET    /v1/admin/overview                       counts for the dashboard tiles and the newest admin activity
//   GET    /v1/admin/status                         read-only configuration: payments, storage, migrations (Settings page)
//   GET    /v1/admin/logs?limit=&before=&app=&q=    client error logs, newest first; before = the last id you have
//   GET    /v1/admin/reports?status=open|done|all   message reports, newest first
//   POST   /v1/admin/reports/:id {status}           open, resolved (stored as 'done', as /v1/msg/admin uses) or dismissed
//   GET    /v1/admin/audit?limit=&before=           what admins changed, newest first
//   GET    /v1/admin/folders                        album folders with how many releases each holds
//   POST   /v1/admin/folders {id?, name, sort}      make (no id) or rename/reorder a folder; {order: [ids]} sets every folder's place
//   DELETE /v1/admin/folders/:id                    delete a folder; its releases go to no folder
//   POST   /v1/admin/releases/folder {ids, folder}  move releases into a folder (folder null = no folder)
//   GET    /v1/admin/codes                          card and wholesale code batches: made, used (the codes themselves are never kept)
//   GET    /v1/admin/profile-list?q=&limit=&before= profiles (D1) for the Profiles page, newest first (each says founder: true or false)
// bh-feed-earth (the owner: every online feature has its controls here):
//   GET    /v1/admin/presence?q=&limit=             (035) who is online and who hid their activity; a search shows one person's stored activity
//   POST   /v1/admin/presence/clear {uid|handle}    erase what is stored (activity and last active)
//   POST   /v1/admin/presence/hide {uid|handle, hidden}   force a person's activity off (they can't switch it on), or allow it again
//   GET    /v1/admin/calls?q=&limit=                (027) voice and video calls, no content: calls going now, counts for 24 hours, 7 days and 30 days, the busiest accounts and the newest calls
//                                                   (who called whom, when, how long, how it ended; never the chat, the signaling or any media). q: one account (@handle or ID)
//   GET    /v1/admin/founders                       the founders (src/profiles.js FOUNDERS, fixed in the code): their profiles, read-only
//   GET    /v1/admin/posts?q=&handle=&songs=1&removed=1&limit=&before=   posts, newest first, with their author, counts and song files
//   POST   /v1/admin/posts/:id {removed: true|false}   take a post down (nobody sees it anywhere, its author included) or put it back
//          A taken-down post keeps everything; its uid gets a "~" in front, so it matches no profile and no list, thread, search or link shows it.
//   GET    /v1/admin/songs?limit=&before=           song posts with their files and sizes (the player's file and the private original),
//                                                   storage totals, and uploads that were never posted
//   DELETE /v1/admin/songs/:id?file=original|song   remove a song post's original (the post keeps playing) or its whole song (audio, original, cover)
//   DELETE /v1/admin/uploads/:id                    remove an upload that was never posted
// The folder and audit routes need migration 021 (release_folders, releases.folder, admin_audit); without it they answer 500 "apply migration 021".
import { payConfig, weekOf, weekBounds } from './charts.js';
import { FOUNDERS, isFounder } from './profiles.js';
import { adminList, adminClear, adminHide } from './presence.js';
import { streamAdmin } from './stream.js';
import { communitiesAdmin } from './communities.js';
import { stream2Admin } from './stream2.js';

const NEED_021 = 'The admin panel tables are missing: apply migration 021 (migrations-021-artists-panel.sql)';
const NEED_035 = 'The activity table is missing: apply migration 035 (migrations-035-presence.sql)';
const NEED_027 = 'The calls table is missing: apply migration 027 (migrations-027-calls.sql)';
const is027 = e => /no such table: calls/i.test(String(e && e.message || e));
const is035 = e => /no such table: presence/i.test(String(e && e.message || e));
const is021 = e => /release_folders|admin_audit|no such column: (\w+\.)?folder|has no column named folder/i.test(String(e && e.message || e));
const clampInt = (v, lo, hi, d) => { const n = parseInt(v, 10); return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : d; };
const rid = () => 'f_' + [...crypto.getRandomValues(new Uint8Array(8))].map(b => b.toString(16).padStart(2, '0')).join('');
const first = async (stmt, d = null) => { try { return await stmt.first(); } catch (e) { return d; } };

/* one row in admin_audit; never throws (a missing table must not stop the change itself) */
export async function audit(env, user, action, target, detail) {
  try {
    await env.DB.prepare('INSERT INTO admin_audit (at, uid, email, action, target, detail) VALUES (?, ?, ?, ?, ?, ?)')
      .bind(Date.now(), user && user.uid || null, user && user.email || null, String(action).slice(0, 60), target == null ? null : String(target).slice(0, 200), detail == null ? null : (typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 2000)).run();
    return true;
  } catch (e) { return false; }
}

export async function panelRoute(req, env, p, m, body, user, h) {
  const { json, fail } = h, DB = env.DB, url = new URL(req.url), q = url.searchParams;
  { const sa = await streamAdmin(req, env, p, m, body, user, h, audit); if (sa) return sa; } // The Stream: picks, cuts, tips ledger, timed comments, tags (src/stream.js)
  { const ca = await communitiesAdmin(req, env, p, m, body, user, h, audit); if (ca) return ca; } // Communities: see, search, take down (src/communities.js)
  { const s2 = await stream2Admin(req, env, p, m, body, user, h, audit); if (s2) return s2; } // Global room, regions, genres, seasons, Veterans (src/stream2.js)
  if (!/^\/v1\/admin\/(storage|overview|status|logs|reports|audit|folders|releases\/folder|codes|profile-list|founders|posts|songs|uploads|presence|calls)(\/|$)/.test(p)) return null;
  if (p === '/v1/admin/codes' && m !== 'GET') return null; // POST /v1/admin/codes (make codes) stays in index.js
  try { return await panel(); } catch (e) { if (is021(e)) return fail(500, NEED_021); if (is035(e)) return fail(500, NEED_035); if (is027(e)) return fail(500, NEED_027); throw e; }

  async function panel() {
    /* ---------- overview ---------- */
    if (p === '/v1/admin/overview' && m === 'GET') {
      const now = Date.now(), wk = weekBounds(weekOf(now)), n = async (sql, ...v) => { const r = await first(DB.prepare(sql).bind(...v)); return r ? Object.values(r)[0] || 0 : 0; };
      const rel = await first(DB.prepare('SELECT COUNT(*) total, COALESCE(SUM(listed), 0) listed FROM releases')) || { total: 0, listed: 0 };
      const tok = await first(DB.prepare('SELECT COUNT(*) minted, COUNT(redeemed) opened FROM tokens')) || { minted: 0, opened: 0 };
      const prof = await first(DB.prepare('SELECT COUNT(*) total, COUNT(handle) handles, COALESCE(SUM(verified), 0) verified FROM profiles')) || { total: 0, handles: 0, verified: 0 };
      const live = 'livemode = 1 AND refunded_at IS NULL AND note IS NULL';
      const salesAll = await first(DB.prepare(`SELECT COUNT(*) n, COALESCE(SUM(amount_cents), 0) cents FROM sales WHERE ${live}`)) || { n: 0, cents: 0 };
      const salesWeek = await first(DB.prepare(`SELECT COUNT(*) n, COALESCE(SUM(amount_cents), 0) cents FROM sales WHERE ${live} AND created_at >= ? AND created_at < ?`).bind(wk.from, wk.to)) || { n: 0, cents: 0 };
      const cloud = await first(DB.prepare('SELECT COUNT(*) users, COALESCE(SUM(bytes), 0) bytes FROM cloud_users')) || { users: 0, bytes: 0 };
      let recent = null, needs021 = false;
      try { recent = (await DB.prepare('SELECT * FROM admin_audit ORDER BY id DESC LIMIT 8').all()).results; } catch (e) { needs021 = true; }
      return json({
        accounts: await n('SELECT COUNT(*) FROM (SELECT uid FROM profiles UNION SELECT uid FROM cloud_users UNION SELECT owner FROM tokens)'),
        profiles: { total: prof.total, handles: prof.handles, verified: prof.verified },
        releases: { total: rel.total, listed: rel.listed, unlisted: rel.total - rel.listed },
        copies: { minted: tok.minted, opened: tok.opened },
        sales: { week: { count: salesWeek.n, cents: salesWeek.cents, label: wk.label }, all: { count: salesAll.n, cents: salesAll.cents } },
        cloud: { users: cloud.users, bytes: cloud.bytes },
        errors24h: await n('SELECT COUNT(*) FROM client_logs WHERE at > ?', now - 864e5),
        reportsOpen: await n("SELECT COUNT(*) FROM msg_reports WHERE status = 'open'"),
        recent, needs021,
      });
    }
    /* ---------- calls (027): metadata only ---------- */
    if (p === '/v1/admin/calls' && m === 'GET') {
      const now = Date.now(), DAY = 864e5, lim = clampInt(q.get('limit'), 1, 100, 30); let who = (q.get('q') || '').trim().slice(0, 80).replace(/^@/, '').toLowerCase(), uid = null;
      if (who) { const r = await first(DB.prepare('SELECT uid FROM profiles WHERE lower(handle) = ? OR uid = ?').bind(who, who)); uid = r ? r.uid : (/^[A-Za-z0-9_:.-]{4,128}$/.test(who) ? who : null); if (!uid) return json({ q: who, totals: {}, active: [], accounts: [], recent: [], none: true }); }
      const mine = uid ? ' AND (caller = ?1 OR callee = ?1)' : '', bind = (st, ...v) => uid ? st.bind(uid, ...v) : st.bind(...v), P = uid ? 2 : 1;
      const names = async rows => { const ids = [...new Set(rows.flatMap(r => [r.caller, r.callee].filter(Boolean)))]; if (!ids.length) return {}; const hs = (await DB.prepare('SELECT uid, handle, name FROM profiles WHERE uid IN (SELECT value FROM json_each(?))').bind(JSON.stringify(ids)).all()).results || []; return Object.fromEntries(hs.map(x => [x.uid, x])); };
      const who2 = (u, N) => ({ uid: u, handle: (N[u] || {}).handle || null, name: (N[u] || {}).name || null });
      const out = (r, N) => ({ id: r.id, caller: who2(r.caller, N), callee: who2(r.callee, N), video: !!r.video, status: r.status, reason: r.reason || null, created: r.created, answered: r.answered || null, ended: r.ended || null, duration: r.duration || (r.answered && r.ended ? r.ended - r.answered : null), silent: !!r.silent });
      /* going now: ringing within the ring time, or active with a heartbeat in the last 90 s (the same rules src/calls.js tidies by) */
      const act = (await bind(DB.prepare("SELECT * FROM calls WHERE ((status = 'ringing' AND created > ?" + P + ") OR (status = 'active' AND seen > ?" + (P + 1) + "))" + mine + " ORDER BY created DESC LIMIT 50"), now - 55e3, now - 90e3).all()).results || [];
      const tot = async since => (await first(bind(DB.prepare("SELECT COUNT(*) placed, COALESCE(SUM(CASE WHEN answered IS NOT NULL THEN 1 ELSE 0 END), 0) answered, COALESCE(SUM(CASE WHEN status = 'missed' THEN 1 ELSE 0 END), 0) missed, COALESCE(SUM(CASE WHEN status = 'declined' THEN 1 ELSE 0 END), 0) declined, COALESCE(SUM(CASE WHEN status = 'busy' THEN 1 ELSE 0 END), 0) busy, COALESCE(SUM(video), 0) video, COALESCE(SUM(duration), 0) talk FROM calls WHERE created > ?" + P + mine), since))) || {};
      const accRows = uid ? [] : ((await DB.prepare("SELECT u, SUM(p) placed, SUM(r) received, SUM(t) talk FROM (SELECT caller u, COUNT(*) p, 0 r, COALESCE(SUM(duration), 0) t FROM calls WHERE created > ?1 GROUP BY caller UNION ALL SELECT callee u, 0 p, COUNT(*) r, COALESCE(SUM(duration), 0) t FROM calls WHERE created > ?1 GROUP BY callee) GROUP BY u ORDER BY SUM(p) + SUM(r) DESC LIMIT 20").bind(now - 30 * DAY).all()).results || []);
      const recent = (await bind(DB.prepare("SELECT * FROM calls WHERE 1 = 1" + mine + " ORDER BY created DESC LIMIT ?" + P), lim).all()).results || [];
      const N = await names([...act, ...recent, ...accRows.map(a => ({ caller: a.u }))]);
      return json({ q: who || null, now, totals: { now: act.length, day: await tot(now - DAY), week: await tot(now - 7 * DAY), month: await tot(now - 30 * DAY) }, active: act.map(r => out(r, N)),
        accounts: accRows.map(a => ({ ...who2(a.u, N), placed: a.placed | 0, received: a.received | 0, talk: a.talk | 0 })), recent: recent.map(r => out(r, N)) });
    }
    /* ---------- activity status (035) ---------- */
    if (p === '/v1/admin/presence' && m === 'GET') return json(await adminList(env, (q.get('q') || '').trim().slice(0, 80), clampInt(q.get('limit'), 1, 100, 50)));
    { const pm = p.match(/^\/v1\/admin\/presence\/(clear|hide)$/); if (pm && m === 'POST') {
      let uid = typeof body.uid === 'string' ? body.uid : null;
      if (!uid && typeof body.handle === 'string') { const r = await first(DB.prepare('SELECT uid FROM profiles WHERE handle = ?').bind(body.handle.trim().replace(/^@/, '').toLowerCase())); uid = r && r.uid; }
      if (!uid || !/^[A-Za-z0-9_-]{1,128}$/.test(uid)) return fail(404, 'No such profile');
      if (pm[1] === 'hide') { if (typeof body.hidden !== 'boolean') return fail(400, 'hidden must be true or false'); await adminHide(env, uid, body.hidden); await audit(env, user, body.hidden ? 'presence.hide' : 'presence.allow', uid); return json({ ok: true, uid, adminHidden: body.hidden }); }
      await adminClear(env, uid); await audit(env, user, 'presence.clear', uid); return json({ ok: true, uid }); } }
    /* ---------- configuration (read-only) ---------- */
    if (p === '/v1/admin/status' && m === 'GET') {
      const has = async sql => { try { await DB.prepare(sql).first(); return true; } catch (e) { return false; } };
      const pay = payConfig(env);
      return json({
        pay: { on: pay.on, missing: pay.missing },
        storage: !!env.FILES, chats: !!env.CHATS, devices: !!env.HUBS,
        firebaseProject: env.FIREBASE_PROJECT || '', firebaseWebKey: !!env.FIREBASE_WEB_KEY, tokenKey: !!env.TOKEN_KEY, msgPepper: !!env.MSG_PEPPER,
        admins: String(env.ADMIN_EMAILS || '').split(',').map(s => s.trim()).filter(Boolean),
        devAuth: env.DEV_AUTH === '1',
        migrations: { '020': await has('SELECT upc FROM releases LIMIT 1'), '021': await has('SELECT id FROM release_folders LIMIT 1') && await has('SELECT folder FROM releases LIMIT 1') && await has('SELECT id FROM admin_audit LIMIT 1'), '028': await has('SELECT uid FROM msg_bans LIMIT 1'), '033': await has('SELECT artist_bio FROM profiles LIMIT 1'), '035': await has('SELECT uid FROM presence LIMIT 1') },
      });
    }
    /* ---------- client logs ---------- */
    if (p === '/v1/admin/logs' && m === 'GET') {
      const limit = clampInt(q.get('limit'), 1, 200, 50), before = clampInt(q.get('before'), 0, Number.MAX_SAFE_INTEGER, 0), app = (q.get('app') || '').slice(0, 20), text = (q.get('q') || '').trim().slice(0, 80);
      const where = [], v = [];
      if (before) { where.push('l.id < ?'); v.push(before); }
      if (app) { where.push('l.app = ?'); v.push(app); }
      if (text) { where.push("(l.what LIKE ? ESCAPE '\\' OR l.detail LIKE ? ESCAPE '\\' OR l.uid = ?)"); const like = '%' + text.replace(/[\\%_]/g, c => '\\' + c) + '%'; v.push(like, like, text); }
      const rows = (await DB.prepare('SELECT l.*, pr.handle FROM client_logs l LEFT JOIN profiles pr ON pr.uid = l.uid' + (where.length ? ' WHERE ' + where.join(' AND ') : '') + ' ORDER BY l.id DESC LIMIT ?').bind(...v, limit + 1).all()).results;
      const more = rows.length > limit; if (more) rows.pop();
      const apps = (await DB.prepare('SELECT app, COUNT(*) n FROM client_logs WHERE app IS NOT NULL AND app != \'\' GROUP BY app ORDER BY n DESC LIMIT 30').all()).results;
      return json({ logs: rows, next: more ? rows[rows.length - 1].id : null, apps });
    }
    /* ---------- message reports ---------- */
    if (p === '/v1/admin/reports' && m === 'GET') {
      const st = q.get('status') || 'open', where = st === 'all' ? '' : st === 'open' ? "WHERE r.status = 'open'" : "WHERE r.status != 'open'";
      const rows = (await DB.prepare(`SELECT r.*, a.handle reporter_handle, b.handle reported_handle FROM msg_reports r LEFT JOIN profiles a ON a.uid = r.reporter LEFT JOIN profiles b ON b.uid = r.reported_uid ${where} ORDER BY r.at DESC LIMIT 200`).all()).results;
      const counts = await first(DB.prepare("SELECT COUNT(*) total, COALESCE(SUM(status = 'open'), 0) open FROM msg_reports")) || { total: 0, open: 0 };
      return json({ reports: rows.map(r => { let payload = null; try { payload = JSON.parse(r.payload); } catch (e) { } return { ...r, payload }; }), open: counts.open, total: counts.total });
    }
    { const rm = p.match(/^\/v1\/admin\/reports\/(\d+)$/); if (rm && m === 'POST') {
      const st = { open: 'open', resolved: 'done', done: 'done', dismissed: 'dismissed' }[String(body.status || '')]; if (!st) return fail(400, 'status must be open, resolved or dismissed');
      const r = await DB.prepare('UPDATE msg_reports SET status = ? WHERE id = ?').bind(st, +rm[1]).run(); if (!r.meta.changes) return fail(404, 'No such report');
      await audit(env, user, 'report.' + (st === 'done' ? 'resolve' : st === 'open' ? 'reopen' : 'dismiss'), 'report ' + rm[1]);
      return json({ ok: true, id: +rm[1], status: st }); } }
    /* ---------- audit trail ---------- */
    if (p === '/v1/admin/audit' && m === 'GET') {
      const limit = clampInt(q.get('limit'), 1, 200, 50), before = clampInt(q.get('before'), 0, Number.MAX_SAFE_INTEGER, 0);
      const rows = (await DB.prepare('SELECT * FROM admin_audit' + (before ? ' WHERE id < ?' : '') + ' ORDER BY id DESC LIMIT ?').bind(...(before ? [before] : []), limit + 1).all()).results;
      const more = rows.length > limit; if (more) rows.pop();
      return json({ rows, next: more ? rows[rows.length - 1].id : null });
    }
    /* ---------- folders for albums ---------- */
    if (p === '/v1/admin/folders' && m === 'GET') {
      const folders = (await DB.prepare('SELECT f.*, (SELECT COUNT(*) FROM releases r WHERE r.folder = f.id) count FROM release_folders f ORDER BY f.sort, f.created').all()).results;
      const none = await DB.prepare('SELECT COUNT(*) n FROM releases WHERE folder IS NULL OR folder NOT IN (SELECT id FROM release_folders)').first();
      return json({ folders, none: none.n });
    }
    if (p === '/v1/admin/folders' && m === 'POST') {
      if (Array.isArray(body.order)) { // the whole order at once: [id, id, ...]
        const ids = body.order.map(String).slice(0, 500); if (!ids.length) return fail(400, 'order is empty');
        await DB.batch(ids.map((id, i) => DB.prepare('UPDATE release_folders SET sort = ? WHERE id = ?').bind(i, id)));
        const names = new Map((await DB.prepare('SELECT id, name FROM release_folders').all()).results.map(f => [f.id, f.name]));
        await audit(env, user, 'folder.reorder', null, ids.map(id => names.get(id) || id).join(', '));
        return json({ ok: true });
      }
      const name = String(body.name || '').trim().slice(0, 80), sort = body.sort == null ? null : clampInt(body.sort, -1e6, 1e6, 0);
      if (body.id) {
        const f = await DB.prepare('SELECT * FROM release_folders WHERE id = ?').bind(String(body.id)).first(); if (!f) return fail(404, 'No such folder');
        if ('name' in body && !name) return fail(400, 'A folder needs a name');
        await DB.prepare('UPDATE release_folders SET name = ?, sort = ? WHERE id = ?').bind(name || f.name, sort == null ? f.sort : sort, f.id).run();
        if (name && name !== f.name) await audit(env, user, 'folder.rename', f.name, f.name + ' → ' + name);
        return json({ ok: true, folder: { ...f, name: name || f.name, sort: sort == null ? f.sort : sort } });
      }
      if (!name) return fail(400, 'A folder needs a name');
      const top = await DB.prepare('SELECT COALESCE(MAX(sort), -1) s FROM release_folders').first();
      const folder = { id: rid(), name, sort: sort == null ? top.s + 1 : sort, created: Date.now() };
      await DB.prepare('INSERT INTO release_folders (id, name, sort, created) VALUES (?, ?, ?, ?)').bind(folder.id, folder.name, folder.sort, folder.created).run();
      await audit(env, user, 'folder.create', name);
      return json({ ok: true, folder });
    }
    { const fd = p.match(/^\/v1\/admin\/folders\/([^/]+)$/); if (fd && m === 'DELETE') {
      const id = decodeURIComponent(fd[1]), f = await DB.prepare('SELECT * FROM release_folders WHERE id = ?').bind(id).first(); if (!f) return fail(404, 'No such folder');
      const res = await DB.batch([DB.prepare('UPDATE releases SET folder = NULL WHERE folder = ?').bind(id), DB.prepare('DELETE FROM release_folders WHERE id = ?').bind(id)]);
      await audit(env, user, 'folder.delete', f.name, res[0].meta.changes ? res[0].meta.changes + ' release' + (res[0].meta.changes === 1 ? '' : 's') + ' to no folder' : null);
      return json({ ok: true, moved: res[0].meta.changes }); } }
    if (p === '/v1/admin/releases/folder' && m === 'POST') {
      const ids = Array.isArray(body.ids) ? [...new Set(body.ids.map(String))].slice(0, 500) : []; if (!ids.length) return fail(400, 'Pick some releases');
      let folder = body.folder == null || body.folder === '' ? null : String(body.folder), f = null;
      if (folder) { f = await DB.prepare('SELECT * FROM release_folders WHERE id = ?').bind(folder).first(); if (!f) return fail(404, 'No such folder'); }
      const r = await DB.prepare('UPDATE releases SET folder = ? WHERE id IN (SELECT value FROM json_each(?))').bind(folder, JSON.stringify(ids)).run();
      await audit(env, user, 'release.folder', ids.join(', '), f ? 'to ' + f.name : 'to no folder');
      return json({ ok: true, moved: r.meta.changes });
    }
    /* ---------- code batches ---------- */
    if (p === '/v1/admin/codes' && m === 'GET') {
      const rows = (await DB.prepare('SELECT c.release, c.batch, COUNT(*) made, COUNT(c.used_by) used, MIN(c.created) created, MAX(c.used_at) last_used, r.title, r.artist FROM codes c LEFT JOIN releases r ON r.id = c.release GROUP BY c.release, c.batch ORDER BY created DESC LIMIT 500').all()).results;
      return json({ batches: rows });
    }
    /* ---------- profiles (D1) ---------- */
    if (p === '/v1/admin/profile-list' && m === 'GET') {
      const limit = clampInt(q.get('limit'), 1, 200, 50), before = clampInt(q.get('before'), 0, Number.MAX_SAFE_INTEGER, 0), text = (q.get('q') || '').trim().replace(/^@+/, '').slice(0, 80);
      const where = [], v = [];
      if (before) { where.push('joined < ?'); v.push(before); }
      if (text) { const like = '%' + text.replace(/[\\%_]/g, c => '\\' + c) + '%'; where.push("(handle LIKE ? ESCAPE '\\' OR name LIKE ? ESCAPE '\\' OR artist LIKE ? ESCAPE '\\' OR uid = ?)"); v.push(like, like, like, text); }
      if (q.get('verified') === '1') where.push('verified = 1');
      const rows = (await DB.prepare('SELECT uid, handle, name, artist, roles, verified, avatar, joined, private FROM profiles' + (where.length ? ' WHERE ' + where.join(' AND ') : '') + ' ORDER BY joined DESC LIMIT ?').bind(...v, limit + 1).all()).results;
      const more = rows.length > limit; if (more) rows.pop();
      return json({ profiles: rows.map(r => ({ ...r, avatar: r.avatar ? '/v1/' + r.avatar : null, founder: isFounder(r.handle) })), next: more ? rows[rows.length - 1].joined : null });
    }
    return social();
  }

  /* ---------- bh-feed-earth: founders, posts and song files ---------- */
  async function social() {
    const songOf = r => { try { return JSON.parse(r.song || 'null'); } catch (e) { return null; } };
    const live = uid => String(uid || '').replace(/^~/, '');
    const postRow = r => { const sg = songOf(r); return { id: r.id, uid: live(r.uid), handle: r.handle || null, name: r.name || '', text: r.text || '', created: r.created, likes: r.likes || 0, replies: r.replies || 0, reply_to: r.reply_to || null,
      pictures: (() => { try { return (JSON.parse(r.media || '[]') || []).length; } catch (e) { return 0; } })(), removed: String(r.uid || '').startsWith('~'),
      song: sg && sg.key ? { title: sg.title, type: sg.type, size: sg.size || 0, download: !!sg.dl, original: sg.orig ? { type: sg.orig.type, size: sg.orig.size || 0 } : null, plays: r.plays || 0, version: sg.ver || null } : null,
      video: (() => { try { const v = JSON.parse(r.video || 'null'); return v && v.key ? { type: v.type, size: v.size || 0, title: v.title || '' } : null; } catch (e) { return null; } })() }; }; // C3: video updates
    const AUTHOR = "LEFT JOIN profiles a ON a.uid = CASE WHEN substr(x.uid, 1, 1) = '~' THEN substr(x.uid, 2) ELSE x.uid END";
    /* ---------- storage: who uses the cloud, biggest first (owner: click Cloud storage used on the overview) ---------- */
    if (p === '/v1/admin/storage' && m === 'GET') {
      const rows = (await DB.prepare('SELECT c.uid, c.bytes, c.lib_bytes, c.edits_bytes, c.plan, c.limit_bytes, c.plan_until, c.plan_note, p.handle, p.name FROM cloud_users c LEFT JOIN profiles p ON p.uid = c.uid ORDER BY c.bytes DESC LIMIT 500').all()).results || [];
      return json({ accounts: rows.map(r => ({ uid: r.uid, handle: r.handle || '', name: r.name || '', bytes: r.bytes || 0, lib: r.lib_bytes || 0, edits: r.edits_bytes || 0, plan: r.plan || 'trial', limit: r.limit_bytes, until: r.plan_until, note: r.plan_note || '' })) });
    }
    if (p === '/v1/admin/founders' && m === 'GET') {
      const rows = (await DB.prepare('SELECT uid, handle, name, verified, avatar FROM profiles WHERE handle IN (SELECT value FROM json_each(?))').bind(JSON.stringify(FOUNDERS)).all()).results;
      return json({ founders: FOUNDERS.map(h => { const r = rows.find(x => x.handle === h); return { handle: h, exists: !!r, uid: r ? r.uid : null, name: r ? r.name || '' : '', verified: !!(r && r.verified), avatar: r && r.avatar ? '/v1/' + r.avatar : null }; }), fixed: true });
    }
    if (p === '/v1/admin/posts' && m === 'GET') {
      const limit = clampInt(q.get('limit'), 1, 200, 50), before = clampInt(q.get('before'), 0, Number.MAX_SAFE_INTEGER, 0), text = (q.get('q') || '').trim().slice(0, 120), h = (q.get('handle') || '').trim().replace(/^@+/, '').toLowerCase().slice(0, 40);
      const where = [], v = [];
      if (before) { where.push('x.created < ?'); v.push(before); }
      if (text) { if (/^[A-Za-z0-9_-]{16}$/.test(text)) { where.push('(x.id = ? OR x.text LIKE ? ESCAPE \'\\\')'); v.push(text); } else where.push('x.text LIKE ? ESCAPE \'\\\''); v.push('%' + text.replace(/[\\%_]/g, c => '\\' + c) + '%'); }
      if (h) { where.push('a.handle = ?'); v.push(h); }
      if (q.get('songs') === '1') where.push('x.song IS NOT NULL'); if (q.get('videos') === '1') where.push('x.video IS NOT NULL'); if (q.get('comments') === '1') where.push('x.reply_to IS NOT NULL AND x.thread_of IS NULL');
      if (q.get('removed') === '1') where.push("substr(x.uid, 1, 1) = '~'");
      const rows = (await DB.prepare(`SELECT x.*, a.handle, a.name FROM posts x ${AUTHOR}${where.length ? ' WHERE ' + where.join(' AND ') : ''} ORDER BY x.created DESC LIMIT ?`).bind(...v, limit + 1).all()).results;
      const more = rows.length > limit; if (more) rows.pop();
      return json({ posts: rows.map(postRow), next: more ? rows[rows.length - 1].created : null });
    }
    { const pm = p.match(/^\/v1\/admin\/posts\/([A-Za-z0-9_-]{16})$/); if (pm && m === 'POST') {
      const b = body || {}; if (typeof b.removed !== 'boolean') return fail(400, 'Send { removed: true } to take the post down, or false to put it back');
      const row = await DB.prepare('SELECT id, uid FROM posts WHERE id = ?').bind(pm[1]).first(); if (!row) return fail(404, 'No such post');
      const was = String(row.uid).startsWith('~'), uid = live(row.uid);
      if (was !== b.removed) { await DB.prepare('UPDATE posts SET uid = ? WHERE id = ?').bind(b.removed ? '~' + uid : uid, row.id).run(); await audit(env, user, b.removed ? 'post.remove' : 'post.restore', row.id, { uid }); }
      return json({ ok: true, id: row.id, removed: b.removed });
    } }
    if (p === '/v1/admin/songs' && m === 'GET') {
      const limit = clampInt(q.get('limit'), 1, 200, 50), before = clampInt(q.get('before'), 0, Number.MAX_SAFE_INTEGER, 0);
      const rows = (await DB.prepare(`SELECT x.*, a.handle, a.name FROM posts x ${AUTHOR} WHERE x.song IS NOT NULL${before ? ' AND x.created < ?' : ''} ORDER BY x.created DESC LIMIT ?`).bind(...(before ? [before] : []), limit + 1).all()).results;
      const more = rows.length > limit; if (more) rows.pop();
      const all = (await DB.prepare('SELECT song FROM posts WHERE song IS NOT NULL').all()).results.map(songOf).filter(x => x && x.key);
      let pending = []; try { pending = (await DB.prepare("SELECT w.id, w.uid, w.size, w.got, w.state, w.key, w.created, a.handle FROM post_audio w LEFT JOIN profiles a ON a.uid = w.uid WHERE w.state != 'used' ORDER BY w.created DESC LIMIT 100").all()).results; } catch (e) { }
      const totals = { songs: all.length, bytes: all.reduce((n, x) => n + (x.size || 0), 0), originals: all.filter(x => x.orig).length, origBytes: all.reduce((n, x) => n + ((x.orig && x.orig.size) || 0), 0), pending: pending.length, pendingBytes: pending.reduce((n, x) => n + (x.got || 0), 0) };
      return json({ songs: rows.map(postRow), next: more ? rows[rows.length - 1].created : null, totals,
        uploads: pending.map(x => ({ id: x.id, uid: x.uid, handle: x.handle || null, size: x.size, got: x.got, state: x.state, original: /^orig(\/|$)/.test(x.key || ''), created: x.created })) });
    }
    { const sm = p.match(/^\/v1\/admin\/songs\/([A-Za-z0-9_-]{16})$/); if (sm && m === 'DELETE') {
      const which = q.get('file') === 'song' ? 'song' : q.get('file') === 'original' ? 'original' : null; if (!which) return fail(400, 'Say which: ?file=original (the post keeps playing) or ?file=song (the whole song)');
      const row = await DB.prepare('SELECT id, song FROM posts WHERE id = ?').bind(sm[1]).first(), sg = row && songOf(row); if (!sg || !sg.key) return fail(404, 'No song on that post');
      const keys = [];
      if (which === 'original') { if (!sg.orig) return fail(404, 'That song has no original'); if (/^orig\/songs\//.test(sg.orig.key || '')) keys.push(sg.orig.key); delete sg.orig; await DB.prepare('UPDATE posts SET song = ? WHERE id = ?').bind(JSON.stringify(sg), row.id).run(); }
      else { if (/^pub\/songs\//.test(sg.key)) keys.push(sg.key); if (sg.orig && /^orig\/songs\//.test(sg.orig.key || '')) keys.push(sg.orig.key); if (sg.cover && sg.cover.key) keys.push(sg.cover.key);
        await DB.batch([DB.prepare('UPDATE posts SET song = NULL WHERE id = ?').bind(row.id), DB.prepare('DELETE FROM post_audio WHERE post = ?').bind(row.id), DB.prepare('DELETE FROM post_plays WHERE post = ?').bind(row.id)]); }
      if (keys.length && env.FILES) await env.FILES.delete(keys);
      await audit(env, user, which === 'original' ? 'song.original.remove' : 'song.remove', row.id, { files: keys.length });
      return json({ ok: true, removed: which, files: keys.length });
    } }
    { const um = p.match(/^\/v1\/admin\/uploads\/([A-Za-z0-9_-]{16})$/); if (um && m === 'DELETE') {
      const r = await DB.prepare("SELECT * FROM post_audio WHERE id = ? AND state != 'used'").bind(um[1]).first(); if (!r) return fail(404, 'No unposted upload with that id');
      try { if (env.FILES && r.state === 'open' && r.upload_id) await env.FILES.resumeMultipartUpload(r.key, r.upload_id).abort(); else if (env.FILES && r.key && /^(pub|orig)\/songs\//.test(r.key)) await env.FILES.delete(r.key); } catch (e) { }
      await DB.prepare('DELETE FROM post_audio WHERE id = ?').bind(r.id).run(); await audit(env, user, 'upload.remove', r.id, { uid: r.uid, size: r.size });
      return json({ ok: true });
    } }
    return null;
  }
}
