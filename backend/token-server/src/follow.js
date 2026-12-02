// Live albums (bh-sharemode, migration 045): a project link shared as a live album ('live') can be followed. The album then shows in
// the follower's library, read-only, and changes as its owner changes the project (the owner's app keeps the link's songs, title and
// cover up to date). Followers only listen; downloads are the owner's choice on the link (allow_download), checked again by /s/:id/d/.
// Nothing is copied: audio and cover come from the link itself (/s/:id/a/:n, /s/:id/d/:n, /s/:id/cover), so the owner's later changes
// reach followers and nothing of the follower's is ever touched by the owner. Turning the link off, resetting it or making it a project
// link stops the updates: the album stays in the follower's library as it last was (snap), marked as no longer updating, until they
// remove it themselves. Files a follower saved (Export) are theirs and never touched.
//   POST   /v1/shares/:id/follow    follow a live album (signed in, not your own link); following again is the same follow
//   DELETE /v1/shares/:id/follow    stop following it (by link)
//   GET    /v1/follows              the albums you follow, each as it is now ({follows: [view]})
//   GET    /v1/follows/:fid         one of them
//   DELETE /v1/follows/:fid         remove it from your library (also for one whose link is gone)
// A view: {id, share, url, live, why ('off' | 'changed' when not live), title, artist, owner {name, handle}, cover, allowDownload,
//   updated, at, items: [{n, id, title, dur, d, w, v, src, dl}]}. v changes when a song gets a new version. src and dl are full
//   addresses with a play pass when the link is for signed-in people only (an audio element can't send a header).
import { hit } from './limits.js';

const FMAX = 500;
const b64u = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const newId = () => 'f' + b64u(crypto.getRandomValues(new Uint8Array(8))); // 12 url-safe characters
const fidOk = s => /^f[A-Za-z0-9_-]{11}$/.test(s || '');
const parse = (s, d) => { try { const v = JSON.parse(s); return v == null ? d : v; } catch (e) { return d; } };
const ver = k => { let h = 2166136261; for (const ch of String(k)) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619) >>> 0; } return h.toString(36); }; // a short tag for a song's file: changes with each new version
export const followable = s => !!(s && !s.disabled && s.kind === 'project' && s.mode === 'live');

async function ownerOf(env, uid) { const p = await env.DB.prepare('SELECT name, handle FROM profiles WHERE uid = ?').bind(uid).first().catch(() => null); return { name: (p && p.name) || '', handle: (p && p.handle) || '' }; }

/* what a follower sees: the album as it is now, or (link off) as it last was */
export async function followView(env, f, origin, passMake) {
  const s = await env.DB.prepare('SELECT * FROM shares WHERE id = ?').bind(f.share_id).first(), owner = await ownerOf(env, f.owner);
  if (followable(s) && s.uid === f.owner) {
    const items = parse(s.items, []), pass = s.require_account ? await passMake(env, s.id, f.uid) : null, q = pass ? 't=' + encodeURIComponent(pass) : '';
    if ((f.snap_at || 0) < (s.updated || 0) || f.off_at) { // keep what they saw, for the day the link goes away
      const snap = JSON.stringify({ title: s.title, artist: s.artist || '', items: items.map(x => ({ id: x.id, title: x.title, dur: x.dur || 0, ...(x.d ? { d: x.d } : {}) })) });
      await env.DB.prepare('UPDATE share_follows SET snap = ?, snap_at = ?, off_at = NULL WHERE id = ?').bind(snap, s.updated || Date.now(), f.id).run(); }
    return { id: f.id, share: s.id, url: origin + '/s/' + s.id, live: true, title: s.title, artist: s.artist || '', owner, cover: s.cover_key ? `${origin}/s/${s.id}/cover?v=${s.updated || 0}` : null, allowDownload: !!s.allow_download, updated: s.updated || 0, at: f.at,
      items: items.map((x, i) => { const v = ver(x.key); return { n: i, id: x.id, title: x.title, dur: x.dur || 0, ...(x.d ? { d: x.d } : {}), w: x.w || null, v, src: `${origin}/s/${s.id}/a/${i}?v=${v}${q ? '&' + q : ''}`, dl: s.allow_download ? `${origin}/s/${s.id}/d/${i}${q ? '?' + q : ''}` : null }; }) };
  }
  const now = Date.now(); if (!f.off_at) { await env.DB.prepare('UPDATE share_follows SET off_at = ? WHERE id = ?').bind(now, f.id).run(); f.off_at = now; }
  const snap = parse(f.snap, {}), why = s && !s.disabled && s.uid === f.owner && s.kind === 'project' ? 'changed' : 'off';
  return { id: f.id, share: f.share_id, url: null, live: false, why, offAt: f.off_at, title: snap.title || 'Live album', artist: snap.artist || '', owner, cover: null, allowDownload: false, updated: f.snap_at || 0, at: f.at,
    items: (Array.isArray(snap.items) ? snap.items : []).map((x, i) => ({ n: i, id: x.id, title: x.title, dur: x.dur || 0, ...(x.d ? { d: x.d } : {}), w: null, v: '', src: null, dl: null })) };
}

/* POST / DELETE /v1/shares/:id/follow */
export async function followShare(req, env, s, user, origin, { json, fail, passMake }) {
  const m = req.method;
  if (m === 'DELETE') { await env.DB.prepare('DELETE FROM share_follows WHERE uid = ? AND share_id = ?').bind(user.uid, s ? s.id : '').run(); return json({ ok: true, following: false }); }
  if (m !== 'POST') return fail(405, 'Not allowed');
  if (!s || s.disabled) return fail(s ? 410 : 404, 'This link is off');
  if (s.kind !== 'project' || s.mode !== 'live') return fail(400, s.kind === 'project' ? 'This link shares a copy of the project, not a live album. Use Get a copy.' : 'Only albums shared as live albums can be followed');
  if (s.uid === user.uid) return fail(400, 'This is your own album');
  let f = await env.DB.prepare('SELECT * FROM share_follows WHERE uid = ? AND share_id = ?').bind(user.uid, s.id).first();
  if (!f) {
    if (await hit(env, user.uid + ':follow', 60, 3600e3)) return fail(429, 'You followed a lot in the last hour. Try again later.');
    const n = await env.DB.prepare('SELECT COUNT(*) n FROM share_follows WHERE uid = ?').bind(user.uid).first(); if (n && n.n >= FMAX) return fail(409, `You follow ${FMAX} live albums. Remove one first.`);
    const id = newId(), now = Date.now(); await env.DB.prepare('INSERT OR IGNORE INTO share_follows (id, uid, share_id, owner, at, snap_at) VALUES (?, ?, ?, ?, ?, 0)').bind(id, user.uid, s.id, s.uid, now).run();
    f = await env.DB.prepare('SELECT * FROM share_follows WHERE uid = ? AND share_id = ?').bind(user.uid, s.id).first(); if (!f) return fail(500, "Couldn't follow it. Try again.");
    return json({ follow: await followView(env, f, origin, passMake), following: true });
  }
  return json({ follow: await followView(env, f, origin, passMake), following: true, already: true });
}

/* /v1/follows and /v1/follows/:fid */
export async function followsRoute(req, env, user, origin, { json, fail, passMake }) {
  const p = new URL(req.url).pathname, m = req.method, nocache = r => { r.headers.set('cache-control', 'no-store'); return r; };
  if (p === '/v1/follows') { if (m !== 'GET') return fail(405, 'Not allowed');
    const rows = (await env.DB.prepare('SELECT * FROM share_follows WHERE uid = ? ORDER BY at DESC LIMIT ?').bind(user.uid, FMAX).all()).results || [], out = [];
    for (const f of rows) out.push(await followView(env, f, origin, passMake));
    return nocache(json({ follows: out })); }
  const fm = p.match(/^\/v1\/follows\/([^/]+)$/); if (!fm || !fidOk(fm[1])) return fail(404, 'Not found');
  const f = await env.DB.prepare('SELECT * FROM share_follows WHERE id = ? AND uid = ?').bind(fm[1], user.uid).first(); if (!f) return fail(404, "You don't follow that album");
  if (m === 'GET') return nocache(json({ follow: await followView(env, f, origin, passMake) }));
  if (m === 'DELETE') { await env.DB.prepare('DELETE FROM share_follows WHERE id = ?').bind(f.id).run(); return json({ ok: true, removed: f.id }); }
  return fail(405, 'Not allowed');
}

/* ---------- the admin panel: every share link (project, song, folder), its mode, owner and followers. Take a link down (it can't be
   undone by the owner; followers keep what they last saw, marked Not updating) or remove one follower. Song files are never shown. ---------- */
export async function shareAdminRoute(env, p, m, body, url, { json, fail }) {
  if (!p.startsWith('/v1/admin/shares')) return null; const db = env.DB;
  const who = async uids => { const out = {}; for (const u of [...new Set(uids)]) { const o = await ownerOf(env, u); out[u] = { uid: u, name: o.name, handle: o.handle }; } return out; };
  if (p === '/v1/admin/shares' && m === 'GET') {
    const q = (url.searchParams.get('q') || '').trim().replace(/^@/, '').slice(0, 80), like = '%' + q.replace(/[%_]/g, '') + '%';
    const rows = (await db.prepare("SELECT s.id, s.uid, s.kind, s.mode, s.title, s.artist, s.disabled, s.plays, s.created, s.updated, s.allow_download, (SELECT COUNT(*) FROM share_follows f WHERE f.share_id = s.id) followers FROM shares s LEFT JOIN profiles pr ON pr.uid = s.uid"
      + (q ? ' WHERE s.title LIKE ?1 OR s.artist LIKE ?1 OR pr.handle LIKE ?1 OR pr.name LIKE ?1 OR s.id = ?2' : '') + ' ORDER BY s.disabled, s.updated DESC LIMIT 200').bind(...(q ? [like, q] : [])).all()).results || [];
    const W = await who(rows.map(r => r.uid)), t = await db.prepare('SELECT COUNT(*) n, SUM(CASE WHEN disabled = 0 THEN 1 ELSE 0 END) live FROM shares').first(), fo = await db.prepare('SELECT COUNT(*) n FROM share_follows').first();
    return json({ totals: { links: t.n || 0, on: t.live || 0, follows: fo.n || 0 }, links: rows.map(r => ({ id: r.id, kind: r.kind, mode: r.mode || '', title: r.title, artist: r.artist, owner: W[r.uid], on: !r.disabled, plays: r.plays, followers: r.followers, downloads: !!r.allow_download, created: r.created, updated: r.updated })) }); }
  const om = p.match(/^\/v1\/admin\/shares\/([A-Za-z0-9_-]{1,64})(\/off|\/followers\/([A-Za-z0-9_-]{1,64})\/remove)?$/); if (!om) return null;
  const s = await db.prepare('SELECT * FROM shares WHERE id = ?').bind(om[1]).first(); if (!s) return fail(404, 'No such link');
  if (!om[2] && m === 'GET') { const F = (await db.prepare('SELECT id, uid, at, off_at FROM share_follows WHERE share_id = ? ORDER BY at LIMIT 500').bind(s.id).all()).results || [], W = await who([s.uid, ...F.map(f => f.uid)]);
    return json({ link: { id: s.id, kind: s.kind, mode: s.mode || '', title: s.title, artist: s.artist, owner: W[s.uid], on: !s.disabled, plays: s.plays, downloads: !!s.allow_download, created: s.created, updated: s.updated }, followers: F.map(f => ({ id: f.id, who: W[f.uid], at: f.at, stopped: f.off_at || null })) }); }
  if (m !== 'POST') return fail(405, 'Not allowed');
  if (om[2] === '/off') { await db.prepare('UPDATE shares SET disabled = 1, updated = 0 WHERE id = ?').bind(s.id).run(); return json({ ok: true, off: s.id }); } // updated = 0: past the owner's Undo window
  const r = await db.prepare('DELETE FROM share_follows WHERE id = ? AND share_id = ?').bind(om[3], s.id).run(); if (!r.meta.changes) return fail(404, 'No such follower'); return json({ ok: true, removed: om[3] });
}
