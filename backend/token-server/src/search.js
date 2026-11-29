// Search (bh-social2): people and posts.
//   GET /v1/search?q=&type=users|posts|all&cursor=      (optional: signed out sees public posts only)
//   -> { q, type, users: [card], posts: [post], next, moreUsers }
//      users: by @handle, display name and artist name (artist profiles). Ranked: the exact @handle first, then friends, people
//             you follow, everyone else; inside each, names that start with what you typed, then the most followed.
//             type=users pages by offset (cursor "u<n>"), up to 200; type=all gives the first 5 people and the first page of posts.
//      posts: by their text and their song's title, newest first (cursor "<created>-<id>", like the feed). At least 2 characters.
//      #tag (bh-social-x, 025): posts that carry that hashtag (post_tags, exact), newest first; no people. Tapping a hashtag in
//             a post opens this search.
//   A card: { handle, name, bio, avatar, verified, founder, private, artist, followers, following, followsYou, friend, me }
// Blocks hide people and posts both ways; a private profile's posts only reach its approved followers (its card can be found,
// like on X); muted people's posts (024) are left out; deleted posts are gone from the table. Matching is D1 LIKE (FTS5 isn't
// used: it can't be checked locally the same way). Rate limited per account, or per address when signed out.
import { hit, clientIp, slowDown } from './limits.js';
import { page, SEEN } from './posts.js';
import { mutesOn, notMuted, isFounder } from './profiles.js';
import { tagQuery } from './feed2.js';

export const MAX_Q = 60, USERS_PAGE = 20, USERS_MAX = 200, ALL_USERS = 5;
const CTRL = /[\u0000-\u001f\u007f]/;
const pic = k => k ? '/v1/' + k : null;
/** What was typed, tidied: { q (as typed, trimmed), at (started with @), term (without the @, lower case) } or { error }. */
export function cleanQuery(raw) {
  const q = String(raw == null ? '' : raw).normalize('NFC').replace(/\s+/g, ' ').trim();
  if (CTRL.test(q)) return { error: 'That search has characters that aren\'t allowed' };
  if ([...q].length > MAX_Q) return { error: `Search for up to ${MAX_Q} characters` };
  const at = q.startsWith('@'), term = (at ? q.slice(1) : q).trim().toLowerCase();
  return { q, at, term };
}
/** A LIKE pattern that matches the text literally (% and _ are escaped with \). */
export const likeOf = (s, prefix) => (prefix ? '' : '%') + String(s).replace(/[\\%_]/g, c => '\\' + c) + '%';
/** Order people for a search: exact @handle, friends, following, everyone else; then prefix matches, most followed, @handle. */
export function rankUsers(rows, term) {
  const tier = r => r.handle === term ? 0 : r.friend ? 1 : r.following === 'ok' ? 2 : 3;
  const pre = r => [r.handle, r.name, r.artist].some(s => String(s || '').toLowerCase().startsWith(term)) ? 0 : 1;
  return [...rows].sort((a, b) => tier(a) - tier(b) || pre(a) - pre(b) || (b.followers || 0) - (a.followers || 0) || (a.handle < b.handle ? -1 : a.handle > b.handle ? 1 : 0));
}

export async function searchRoute(req, env, { json, fail, signedIn }) {
  const url = new URL(req.url); if (url.pathname !== '/v1/search') return null;
  if (req.method !== 'GET') return fail(405, 'Not allowed');
  try { return await search(req, env, url, { json, fail, signedIn }); }
  catch (e) { if (/no such (table|column)/i.test(String(e && e.message))) return json({ error: 'Search isn\'t available yet', code: 'feed_not_ready' }, 503); throw e; }
}
async function search(req, env, url, { json, fail, signedIn }) {
  const u = await signedIn(), viewer = u ? u.uid : '', who = u ? u.uid : 'ip:' + clientIp(req);
  if (await hit(env, who + ':search', 120, 60e3) || await hit(env, who + ':searchH', 2000, 3600e3)) return slowDown(json, 30);
  const c = cleanQuery(url.searchParams.get('q')); if (c.error) return json({ error: c.error, field: 'q' }, 400);
  const type = url.searchParams.get('type') || 'all'; if (!['users', 'posts', 'all'].includes(type)) return json({ error: 'type must be users, posts or all', field: 'type' }, 400);
  const out = { q: c.q, type, users: [], posts: [], next: null, moreUsers: false }; if (!c.term) return json(out);
  const cursor = url.searchParams.get('cursor') || '', DB = env.DB, tag = tagQuery(c.q);
  if (tag) { out.tag = tag; if (type !== 'users') { const NM = notMuted(!!viewer && await mutesOn(env), 'x.uid'), r = await page(env, viewer, `x.id IN (SELECT post FROM post_tags WHERE tag = ?5) AND ${SEEN} AND ${NM}`, [tag], cursor); out.posts = r.posts; out.next = r.next; } return json(out); }
  if (type !== 'posts' && (type === 'users' || !cursor)) {
    const off = type === 'users' ? Math.min(USERS_MAX, +((cursor.match(/^u(\d{1,3})$/) || [])[1] || 0)) : 0;
    const short = [...c.term].length < 2, pat = likeOf(c.term, short), pre = likeOf(c.term, true);
    // @handle searches match handles only; one letter matches the start of a name only (so "a" isn't everyone)
    const match = c.at ? `handle LIKE ?3 ESCAPE '\\'` : `(handle LIKE ?3 ESCAPE '\\' OR name LIKE ?3 ESCAPE '\\' OR (artist_on = 1 AND artist LIKE ?3 ESCAPE '\\'))`;
    const rows = (await DB.prepare(`SELECT p.uid, p.handle, p.name, p.bio, p.avatar, p.verified, p.private, p.artist, p.artist_on,
        (SELECT state FROM follows WHERE follower = ?1 AND followee = p.uid) rel_following, EXISTS(SELECT 1 FROM follows WHERE follower = p.uid AND followee = ?1 AND state = 'ok') rel_follows_you,
        (SELECT COUNT(*) FROM follows WHERE followee = p.uid AND state = 'ok') followers
      FROM (SELECT uid FROM profiles WHERE handle IS NOT NULL AND ${match} ORDER BY handle = ?2 DESC, handle LIKE ?4 ESCAPE '\\' DESC LIMIT 400) m JOIN profiles p ON p.uid = m.uid
      WHERE NOT EXISTS (SELECT 1 FROM blocks b WHERE (b.uid = ?1 AND b.blocked = p.uid) OR (b.uid = p.uid AND b.blocked = ?1))`).bind(viewer, c.term, pat, pre).all()).results;
    const cards = rows.map(x => ({ handle: x.handle, name: x.name || '', bio: x.bio || '', avatar: pic(x.avatar), verified: !!x.verified, founder: isFounder(x.handle), private: !!x.private, artist: x.artist_on ? x.artist || '' : '', followers: x.followers,
      ...(viewer ? { following: x.uid === viewer ? null : x.rel_following || null, followsYou: !!x.rel_follows_you, friend: x.uid !== viewer && x.rel_following === 'ok' && !!x.rel_follows_you, me: x.uid === viewer } : {}) }));
    const ranked = rankUsers(cards, c.term).slice(0, USERS_MAX), n = type === 'users' ? USERS_PAGE : ALL_USERS;
    out.users = ranked.slice(off, off + n);
    if (type === 'users') out.next = off + n < ranked.length ? 'u' + (off + n) : null; else out.moreUsers = ranked.length > n;
  }
  if (type !== 'users' && [...c.term].length >= 2) {
    const NM = notMuted(!!viewer && await mutesOn(env), 'x.uid'), pat = likeOf(c.at ? '@' + c.term : c.term);
    const r = await page(env, viewer, `(x.text LIKE ?5 ESCAPE '\\' OR (x.song IS NOT NULL AND json_extract(x.song, '$.title') LIKE ?5 ESCAPE '\\')) AND ${SEEN} AND ${NM}`, [pat], cursor);
    out.posts = r.posts; out.next = r.next;
  }
  return json(out);
}
