// Friends (C1, Collaboration & Friends launch spec): a Friend is EXACTLY a mutual follow. A follows B and B follows A, both follows
// approved (state 'ok'), and neither has blocked the other. There is no friends table: every check here reads the follows rows, so
// unfollowing (or blocking) ends a friendship at once, everywhere. Every server rule that says "friends" uses areFriends/friendsSql:
// private comments (C2, src/posts.js), "Friends only" messages (src/messages.js gate), sending a project for collaboration to Friends
// (C4, src/collab.js), and the lists below.
//   GET /v1/me/friends                 your friends: { friends: [{ uid, handle, name, avatar, online, activity? }], online: n } (newest friendship first,
//                                      up to 500; online/activity from presence.js, never for someone who hid their activity)
//   GET /v1/friends/:who               { friend: bool, following, followsYou } between you and :who (a uid or @handle)

import { onlineViews } from './presence.js';

/** SQL for "?A and the uid in column col are friends" (both follows approved, no block either way). */
export const friendsSql = (a, col) => `(EXISTS (SELECT 1 FROM follows f1 WHERE f1.follower = ${a} AND f1.followee = ${col} AND f1.state = 'ok') AND EXISTS (SELECT 1 FROM follows f2 WHERE f2.follower = ${col} AND f2.followee = ${a} AND f2.state = 'ok') AND NOT EXISTS (SELECT 1 FROM blocks bk WHERE (bk.uid = ${a} AND bk.blocked = ${col}) OR (bk.uid = ${col} AND bk.blocked = ${a})))`;

/** true when a and b are friends (mutual approved follows, no block). Never true for yourself. */
export async function areFriends(env, a, b) {
  if (!a || !b || a === b) return false;
  const r = await env.DB.prepare(`SELECT ${friendsSql('?1', '?2')} f`).bind(a, b).first().catch(() => null);
  return !!(r && r.f);
}
/** the uids among `uids` that are friends of `a` */
export async function friendsAmong(env, a, uids) {
  const want = [...new Set((uids || []).filter(u => u && u !== a))]; if (!a || !want.length) return new Set();
  const rows = (await env.DB.prepare(`SELECT value uid FROM json_each(?2) WHERE ${friendsSql('?1', 'value')}`).bind(a, JSON.stringify(want)).all().catch(() => ({ results: [] }))).results || [];
  return new Set(rows.map(r => r.uid));
}
/** a relation row ({ following, followsYou, blocked, blockedBy }) says friends: the one rule the profile cards use */
export const isFriendRel = r => !!(r && r.following === 'ok' && r.followsYou && !r.blocked && !r.blockedBy);

export async function friendsOf(env, uid, limit = 500) {
  return ((await env.DB.prepare(`SELECT p.uid, p.handle, p.name, p.avatar, f.at FROM follows f JOIN profiles p ON p.uid = f.followee WHERE f.follower = ?1 AND f.state = 'ok' AND ${friendsSql('?1', 'f.followee')} ORDER BY f.at DESC LIMIT ?2`).bind(uid, limit).all().catch(() => ({ results: [] }))).results || [])
    .map(r => ({ uid: r.uid, handle: r.handle || null, name: r.name || r.handle || '', avatar: r.avatar ? '/v1/' + r.avatar : null }));
}

export async function friendsRoute(req, env, p, m, { firebaseUser, json, fail }) {
  if (p !== '/v1/me/friends' && !p.startsWith('/v1/friends/')) return null;
  const u = await firebaseUser(req, env); if (!u) return fail(401, 'Sign in first');
  if (m !== 'GET') return fail(405, 'GET only');
  if (p === '/v1/me/friends') { const friends = await friendsOf(env, u.uid), on = await onlineViews(env, friends.map(f => f.uid)); // online: only friends who have not hidden their activity
    for (const f of friends) { const v = on.get(f.uid); f.online = !!v; if (v) f.activity = v; }
    return json({ friends, online: friends.filter(f => f.online).length }); }
  const w = decodeURIComponent(p.slice('/v1/friends/'.length));
  const row = w.startsWith('@') ? await env.DB.prepare('SELECT uid FROM profiles WHERE handle = ?').bind(w.slice(1).toLowerCase()).first() : /^[A-Za-z0-9]{6,128}$/.test(w) ? { uid: w } : null;
  if (!row) return fail(404, 'No such person');
  const r = await env.DB.prepare("SELECT (SELECT state FROM follows WHERE follower = ?1 AND followee = ?2) following, EXISTS(SELECT 1 FROM follows WHERE follower = ?2 AND followee = ?1 AND state = 'ok') followsYou").bind(u.uid, row.uid).first();
  return json({ friend: await areFriends(env, u.uid, row.uid), following: r.following || null, followsYou: !!r.followsYou });
}

/* the admin panel's Friends & comments card: settings key 'social' { privateComments, hideCounts } (src/posts.js socialRules)
   GET /v1/admin/social -> { privateComments, hideCounts, friendships }   POST /v1/admin/social { privateComments?, hideCounts? } */
export async function socialAdmin(env, p, m, body, user, { json, fail }, audit) {
  if (p !== '/v1/admin/social') return null;
  const cur = async () => { const r = await env.DB.prepare("SELECT value FROM settings WHERE key = 'social'").first().catch(() => null); let v = {}; try { v = JSON.parse((r && r.value) || '{}') || {}; } catch (e) { } return { privateComments: v.privateComments !== false, hideCounts: v.hideCounts !== false, at: v.at || null, by: v.by || null }; };
  if (m === 'POST') {
    if (typeof body.privateComments !== 'boolean' && typeof body.hideCounts !== 'boolean') return fail(400, 'Say privateComments or hideCounts: true or false');
    const c = await cur(), v = { privateComments: typeof body.privateComments === 'boolean' ? body.privateComments : c.privateComments, hideCounts: typeof body.hideCounts === 'boolean' ? body.hideCounts : c.hideCounts, at: Date.now(), by: user && user.email || null };
    await env.DB.prepare("INSERT INTO settings (key, value) VALUES ('social', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").bind(JSON.stringify(v)).run();
    if (audit) await audit(env, user, 'social', 'rules', JSON.stringify({ privateComments: v.privateComments, hideCounts: v.hideCounts }));
  } else if (m !== 'GET') return fail(405, 'GET or POST');
  const n = await env.DB.prepare("SELECT COUNT(*) n FROM follows a WHERE a.state = 'ok' AND a.follower < a.followee AND EXISTS (SELECT 1 FROM follows b WHERE b.follower = a.followee AND b.followee = a.follower AND b.state = 'ok')").first().catch(() => ({ n: 0 }));
  return json({ ...(await cur()), friendships: n ? n.n : 0 });
}
