// The X side of the Social page (bh-social-x, migration 025). src/posts.js keeps posts, the feeds and their output; this file
// adds what X has on top, and helpers posts.js calls when a post is made, read or deleted.
//   POST   /v1/posts/:id/repost, DELETE      repost / undo   -> { ok, reposted, reposts }. Posts from private profiles can't be
//                                            reposted (or quoted), like on X. A repost shows "<name> reposted" in followers' feeds.
//   POST   /v1/posts {..., quote: id}        a quote post: the original is embedded (quote: post | { id, unavailable: true })
//   POST   /v1/posts {..., poll: { options: [2-4 texts of up to 25 characters], hours: 1-168 }}   no pictures or song with a poll
//   POST   /v1/posts/:id/vote {choice}       one vote per account; the author can't vote -> { ok, poll }. Counts per option are
//                                            given after you vote, when the poll ends, and to its author; the total always.
//   POST   /v1/posts {..., thread_to: id}    the next post of your thread (id = its last post so far): up to 25 posts
//   GET    /v1/posts/:id                     also { thread: [posts in order] } when the post is in a thread (posts.js)
//   POST   /v1/posts/:id/bookmark, DELETE    save a post privately -> { ok, bookmarked }
//   GET    /v1/me/bookmarks?cursor=          { posts, next }: newest saved first; posts you can't see any more are left out
//   POST   /v1/posts/:id/pin, DELETE         pin one of your posts to your profile (up to 3; the newest pin is first)
//   POST   /v1/posts/:id/edit {text}         change the text within 30 minutes, up to 5 times; the post says "Edited"
//                                            (edited: ms). Earlier texts stay in post_edits on the server and are never sent.
//   POST   /v1/posts/views {ids: [..50]}     posts that were on your screen: a view counts once per viewer, post and UTC day
//   GET    /v1/trending                      { tags: [{ tag, people, posts }] }: top 10 #hashtags of the last 24 hours, counted
//                                            per unique poster (public profiles only; your blocks and mutes are left out)
//   GET    /v1/u/:handle/posts?tab=posts|replies|media|likes|songs   profile tabs (posts.js); likes are yours only (private)
//   GET    /v1/pub/links/:file               a link preview's picture, copied by the server (src/linkpreview.js)       (public)
// @mentions notify the person named (notifications kind 'mention'), never across a block, never when they muted the author,
// and only when they may see the post. #hashtags link to a search for them (GET /v1/search?q=%23tag finds that tag exactly).
// Everything is rate-limited per account like the routes in posts.js, and follows its post's visibility (posts.js `visible`).
import { hit, slowDown } from './limits.js';
import { COLS, NOBLOCK, SEEN, PAGE, postsOut, visible, cleanText, idOk, socialRules } from './posts.js';
import { mutesOn, notMuted } from './profiles.js';
import { firstLink, linkPreview } from './linkpreview.js';

export const POLL = Object.freeze({ min: 2, max: 4, opt: 25, minH: 1, maxH: 168 });
export const EDIT_MS = 30 * 60e3, MAX_EDITS = 5, THREAD_MAX = 25, MAX_TAGS = 10, MAX_MENTIONS = 10, MAX_VIEWS = 50;
const CTRL = /[\u0000-\u001f\u007f]/;
const dayOf = t => new Date(t).toISOString().slice(0, 10);
const dec = s => { try { return decodeURIComponent(s); } catch (e) { return null; } };

/** A poll as sent: { value: { options, hours } } or { error }. */
export function cleanPoll(p) {
  if (!p || typeof p !== 'object' || Array.isArray(p)) return { error: 'poll must be an object' };
  const o = p.options; if (!Array.isArray(o) || o.length < POLL.min || o.length > POLL.max) return { error: `A poll has ${POLL.min} to ${POLL.max} choices` };
  const options = [];
  for (const x of o) { const t = typeof x === 'string' ? x.replace(/\s+/g, ' ').trim() : null;
    if (!t || CTRL.test(t) || [...t].length > POLL.opt) return { error: `Each choice needs 1 to ${POLL.opt} characters` };
    if (options.some(y => y.toLowerCase() === t.toLowerCase())) return { error: 'Each choice must be different' }; options.push(t); }
  const h = +p.hours; if (!Number.isInteger(h) || h < POLL.minH || h > POLL.maxH) return { error: 'A poll lasts 1 hour to 7 days' };
  return { value: { options, hours: h } };
}
/** #hashtags in a text: lower case, without the #, each once, at most 10. A tag needs a letter ("#2024" isn't one). */
export const TAG_RE = /(^|[^\p{L}\p{N}_&#/])#([\p{L}\p{N}_]{1,50})/gu;
export function tagsOf(text) { const out = []; for (const m of String(text || '').normalize('NFC').matchAll(TAG_RE)) { const t = m[2].toLowerCase(); if (/\p{L}/u.test(t) && !out.includes(t)) out.push(t); if (out.length >= MAX_TAGS) break; } return out; }
/** @handles named in a text, as the apps link them (after a space or a bracket), each once, at most 10. */
export function mentionsOf(text) { const out = []; for (const m of String(text || '').matchAll(/(^|[\s(])@([a-z0-9_.]{2,20})/gi)) { const h = m[2].toLowerCase(); if (!out.includes(h)) out.push(h); if (out.length >= MAX_MENTIONS) break; } return out; }
/** A hashtag search: "#tag" -> "tag", else null. */
export function tagQuery(q) { const m = /^#([\p{L}\p{N}_]{1,50})$/u.exec(String(q || '').trim().normalize('NFC')); return m && /\p{L}/u.test(m[1]) ? m[1].toLowerCase() : null; }

/* ---------- when a post is made, edited or deleted (posts.js calls these) ---------- */
async function mentionUids(DB, text, author) {
  const hs = mentionsOf(text); if (!hs.length) return [];
  const want = [...new Set(hs.flatMap(h => [h, h.replace(/\.+$/, '')]).filter(h => h.length >= 2))];
  const rows = (await DB.prepare('SELECT uid, handle FROM profiles WHERE handle IN (SELECT value FROM json_each(?))').bind(JSON.stringify(want)).all()).results;
  const by = new Map(rows.map(r => [r.handle, r.uid])), out = [];
  for (const h of hs) { const uid = by.get(h) || by.get(h.replace(/\.+$/, '')); if (uid && uid !== author && !out.includes(uid)) out.push(uid); }
  return out.slice(0, MAX_MENTIONS);
}
/** Statements that store a post's tags, mentions and link; run in the batch that makes the post. */
export async function extrasOnCreate(DB, { id, uid, text, now }) {
  const st = [], tags = tagsOf(text), ments = await mentionUids(DB, text, uid), link = firstLink(text);
  for (const t of tags) st.push(DB.prepare('INSERT OR IGNORE INTO post_tags (post, tag, uid, at) VALUES (?, ?, ?, ?)').bind(id, t, uid, now));
  for (const m of ments) st.push(DB.prepare('INSERT OR IGNORE INTO post_mentions (post, uid, at) VALUES (?, ?, ?)').bind(id, m, now));
  if (link) st.push(DB.prepare('UPDATE posts SET link = ? WHERE id = ?').bind(link, id));
  return { st, link };
}
/** Fetch the link preview after the answer has gone (ctx.waitUntil), or now when there is no ctx. Rate-limited per author. */
export async function previewLater(env, uid, link, waitUntil) {
  if (!link) return; const job = (async () => {
    const have = await env.DB.prepare('SELECT fetched, ok FROM link_previews WHERE url = ?').bind(link).first().catch(() => null);
    if (have && Date.now() - have.fetched < (have.ok ? 7 * 864e5 : 6 * 3600e3)) return;
    if (await hit(env, uid + ':preview', 30, 3600e3)) return; await linkPreview(env, link); })().catch(() => {});
  if (waitUntil) waitUntil(job); else await job;
}
/** Statements that remove everything 025 keeps about a post that is being deleted. */
/* up to 3 pinned posts, newest pin first; stored as a JSON list (an older single id still reads) */
export const PIN_MAX = 3;
export const pinList = v => { if (!v) return []; if (v[0] === '[') { try { const a = JSON.parse(v); return Array.isArray(a) ? a.filter(x => typeof x === 'string') : []; } catch (e) { return []; } } return [v]; };
export function extrasOnDelete(DB, row) {
  const id = row.id, st = ['reposts', 'bookmarks', 'poll_votes', 'post_tags', 'post_mentions', 'post_views', 'post_edits'].map(t => DB.prepare(`DELETE FROM ${t} WHERE post = ?`).bind(id));
  if (row.quote_of) st.push(DB.prepare('UPDATE posts SET quotes = MAX(0, quotes - 1) WHERE id = ?').bind(row.quote_of));
  st.push(DB.prepare('UPDATE profiles SET pinned = NULL WHERE pinned = ?').bind(id));
  st.push(DB.prepare("UPDATE profiles SET pinned = (SELECT NULLIF(json_group_array(value), '[]') FROM json_each(profiles.pinned) WHERE value != ?1) WHERE pinned LIKE '[%' AND pinned LIKE '%\"' || ?1 || '\"%'").bind(id)); // a deleted post leaves the pinned list
  return st;
}

/* ---------- reading: what postsOut adds to each post ---------- */
/** Per-post extras for a page of rows: polls (counts), quoted posts (as the viewer may see them), thread sizes, link previews. */
export async function extrasFor(env, rows, viewer) {
  const DB = env.DB, polls = rows.filter(r => r.poll).map(r => r.id), quotes = [...new Set(rows.map(r => r.quote_of).filter(Boolean))], roots = rows.filter(r => r.thread_of && r.thread_of === r.id).map(r => r.id), links = [...new Set(rows.map(r => r.link).filter(Boolean))];
  const q = [], at = {};
  if (polls.length) { at.p = q.length; q.push(DB.prepare('SELECT post, choice, COUNT(*) n FROM poll_votes WHERE post IN (SELECT value FROM json_each(?)) GROUP BY post, choice').bind(JSON.stringify(polls))); }
  if (quotes.length) { at.q = q.length; q.push(DB.prepare(`SELECT ${COLS} FROM posts x JOIN profiles p ON p.uid = x.uid AND p.handle IS NOT NULL WHERE x.id IN (SELECT value FROM json_each(?2)) AND ${NOBLOCK} AND ${SEEN} AND ${notMuted(!!viewer && await mutesOn(env), 'x.uid')}`).bind(viewer || '', JSON.stringify(quotes))); }
  if (roots.length) { at.t = q.length; q.push(DB.prepare('SELECT thread_of id, COUNT(*) n FROM posts WHERE thread_of IN (SELECT value FROM json_each(?)) GROUP BY thread_of').bind(JSON.stringify(roots))); }
  if (links.length) { at.l = q.length; q.push(DB.prepare('SELECT * FROM link_previews WHERE url IN (SELECT value FROM json_each(?))').bind(JSON.stringify(links))); }
  const res = q.length ? await DB.batch(q) : [], R = k => at[k] != null ? res[at[k]].results : [];
  const votes = new Map(); for (const r of R('p')) { const v = votes.get(r.post) || {}; v[r.choice] = r.n; votes.set(r.post, v); }
  const quoted = new Map(); if (quotes.length) { const got = R('q'), outs = await postsOut(env, got, viewer, { nested: true }); got.forEach((r, i) => quoted.set(r.id, outs[i])); }
  return { votes, quoted, threads: new Map(R('t').map(r => [r.id, r.n])), previews: new Map(R('l').map(r => [r.url, r])) };
}
/** A poll as the viewer sees it. */
export function pollOut(raw, votes, voted, own, now = Date.now()) {
  let p = null; try { p = JSON.parse(raw); } catch (e) { } if (!p || !Array.isArray(p.options)) return null;
  const v = votes || {}, total = p.options.reduce((n, _, i) => n + (v[i] || 0), 0), closed = now >= p.ends, show = closed || voted != null || own;
  return { options: p.options.map((t, i) => show ? { text: t, votes: v[i] || 0 } : { text: t }), ends: p.ends, closed, total, voted: voted == null ? null : voted, results: show };
}

/* ---------- timelines with reposts ---------- */
/** One page of a timeline that mixes posts and reposts, newest first (a post shows once, at its newest repost).
    src.posts: which posts (alias x); src.reposts: which reposts (alias r). ?1 = viewer, ?5... = binds. */
export async function timeline(env, viewer, src, binds, cursor) {
  const c = String(cursor || '').match(/^(\d{1,16})-([A-Za-z0-9_-]{16})$/), cAt = c ? +c[1] : Number.MAX_SAFE_INTEGER, cId = c ? c[2] : '~';
  const NM = notMuted(!!viewer && await mutesOn(env), 'x.uid');
  const rows = (await env.DB.prepare(`SELECT ${COLS}, g.t g_t, g.rby g_rby, rp.handle r_handle, rp.name r_name FROM
      (SELECT post, MAX(t) t, rby FROM (SELECT x.id post, x.created t, NULL rby FROM posts x WHERE ${src.posts} UNION ALL SELECT r.post, r.at, r.uid FROM reposts r WHERE ${src.reposts}) GROUP BY post) g
      JOIN posts x ON x.id = g.post JOIN profiles p ON p.uid = x.uid AND p.handle IS NOT NULL LEFT JOIN profiles rp ON rp.uid = g.rby
      WHERE (g.t < ?2 OR (g.t = ?2 AND g.post < ?3)) AND ${NOBLOCK} AND ${SEEN} AND ${NM} ORDER BY g.t DESC, g.post DESC LIMIT ?4`).bind(viewer || '', cAt, cId, PAGE + 1, ...binds).all()).results;
  const more = rows.length > PAGE, list = rows.slice(0, PAGE), last = list[list.length - 1], posts = await postsOut(env, list, viewer);
  list.forEach((r, i) => { if (r.g_rby && r.r_handle) posts[i].repost = { by: { handle: r.r_handle, name: r.r_name || '' }, at: r.g_t, me: r.g_rby === viewer }; });
  return { posts, next: more ? last.g_t + '-' + last.id : null };
}
const FOL = `SELECT followee FROM follows WHERE follower = ?1 AND state = 'ok'`;
const FRIENDS = `SELECT a.followee FROM follows a WHERE a.follower = ?1 AND a.state = 'ok' AND EXISTS (SELECT 1 FROM follows b WHERE b.follower = a.followee AND b.followee = ?1 AND b.state = 'ok')`;
/** Following (you and the people you follow) or Friends, with their reposts. */
export async function followingFeed(env, viewer, friends, cursor) {
  const who = friends ? `(${FRIENDS})` : `(SELECT ?1 UNION ${FOL})`, NMR = notMuted(await mutesOn(env), 'r.uid');
  return timeline(env, viewer, { posts: `x.reply_to IS NULL AND x.uid IN ${who}`, reposts: `r.uid IN ${who} AND ${NMR}` }, [], cursor);
}
/** Liked or bookmarked posts of the viewer, newest action first. */
async function byAction(env, viewer, table, cursor) {
  const c = String(cursor || '').match(/^(\d{1,16})-([A-Za-z0-9_-]{16})$/), cAt = c ? +c[1] : Number.MAX_SAFE_INTEGER, cId = c ? c[2] : '~';
  const rows = (await env.DB.prepare(`SELECT ${COLS}, k.at k_at FROM ${table} k JOIN posts x ON x.id = k.post JOIN profiles p ON p.uid = x.uid AND p.handle IS NOT NULL
    WHERE k.uid = ?1 AND (k.at < ?2 OR (k.at = ?2 AND x.id < ?3)) AND ${NOBLOCK} AND ${SEEN} ORDER BY k.at DESC, x.id DESC LIMIT ?4`).bind(viewer, cAt, cId, PAGE + 1).all()).results;
  const more = rows.length > PAGE, list = rows.slice(0, PAGE), last = list[list.length - 1];
  return { posts: await postsOut(env, list, viewer), next: more ? last.k_at + '-' + last.id : null };
}
/** A profile's tab. row = the profile (already checked: the viewer may see it). */
export async function profileTab(env, viewer, row, tab, cursor, page) {
  if (tab === 'posts' || !tab) {
    const out = await timeline(env, viewer, { posts: 'x.uid = ?5 AND x.reply_to IS NULL', reposts: 'r.uid = ?5' }, [row.uid], cursor);
    if (!cursor && row.pinned) { const pins = []; for (const pid of pinList(row.pinned)) { const pr = await visible(env, viewer, pid); if (pr && pr.uid === row.uid) { const [pp] = await postsOut(env, [pr], viewer); pp.pinned = true; pins.push(pp); } } if (pins.length) { out.pinned = pins[0]; out.pins = pins; } } // pinned = the first, for older apps; pins = all (up to 3)
    return out; }
  if (tab === 'replies') { if (viewer !== row.uid && (await socialRules(env)).privateComments) return { posts: [], next: null, hidden: true }; return page(env, viewer, 'x.uid = ?5 AND x.reply_to IS NOT NULL AND x.thread_of IS NULL', [row.uid], cursor); } // C2: someone's comments are private
  if (tab === 'media') return page(env, viewer, 'x.uid = ?5 AND x.media IS NOT NULL', [row.uid], cursor);
  if (tab === 'songs') return page(env, viewer, 'x.uid = ?5 AND x.song IS NOT NULL', [row.uid], cursor);
  if (tab === 'likes') { if (viewer !== row.uid) return { error: 'Likes are private', status: 403 }; return byAction(env, viewer, 'post_likes', cursor); }
  return { error: 'tab must be posts, replies, media, likes or songs', status: 400 };
}

/* ---------- notifications: reposts, quotes, mentions (posts.js merges them into the list) ---------- */
export function notifQueries(DB, uid, before, N, WHO) {
  const VIS = `(a.private = 0 OR EXISTS (SELECT 1 FROM follows f WHERE f.follower = ?1 AND f.followee = a.uid AND f.state = 'ok'))`;
  return [
    DB.prepare(`SELECT q.*, w.handle, w.name, w.avatar, w.verified FROM (SELECT r.at, r.uid who, x.id post, x.text ptext, x.song psong FROM reposts r JOIN posts x ON x.id = r.post WHERE x.uid = ?1 AND r.uid != ?1 AND r.at < ?2 ORDER BY r.at DESC LIMIT ?3) q ${WHO}`).bind(uid, before, N),
    DB.prepare(`SELECT q.*, w.handle, w.name, w.avatar, w.verified FROM (SELECT y.created at, y.uid who, y.id reply, y.text rtext, x.id post, x.text ptext, x.song psong FROM posts y JOIN posts x ON x.id = y.quote_of JOIN profiles a ON a.uid = y.uid WHERE x.uid = ?1 AND y.uid != ?1 AND y.created < ?2 AND ${VIS} ORDER BY y.created DESC LIMIT ?3) q ${WHO}`).bind(uid, before, N),
    DB.prepare(`SELECT q.*, w.handle, w.name, w.avatar, w.verified FROM (SELECT m.at, y.uid who, y.id reply, y.text rtext FROM post_mentions m JOIN posts y ON y.id = m.post JOIN profiles a ON a.uid = y.uid WHERE m.uid = ?1 AND y.uid != ?1 AND m.at < ?2 AND ${VIS}
      AND NOT EXISTS (SELECT 1 FROM posts z WHERE z.uid = ?1 AND (z.id = y.reply_to OR z.id = y.quote_of)) ORDER BY m.at DESC LIMIT ?3) q ${WHO}`).bind(uid, before, N)];
}

/* ---------- routes ---------- */
export function feed2Owns(p) { return p === '/v1/posts/views' || p === '/v1/me/bookmarks' || p === '/v1/trending' || p.startsWith('/v1/pub/links/') || /^\/v1\/posts\/[^/]+\/(repost|bookmark|vote|pin|edit)$/.test(p); }
export async function feed2Route(req, env, ctx) {
  const url = new URL(req.url), p = url.pathname;
  const editPatch = req.method === 'PATCH' && /^\/v1\/posts\/[A-Za-z0-9_-]{16}$/.test(p);
  if (!feed2Owns(p) && !editPatch) return null;
  try { return await routes(req, env, ctx, url, editPatch ? p + '/edit' : p); }
  catch (e) { if (/no such (table|column)/i.test(String(e && e.message))) return ctx.json({ error: 'The feed isn\'t available yet', code: 'feed_not_ready' }, 503); throw e; }
}
async function routes(req, env, { json, fail, signedIn, waitUntil }, url, p) {
  const m = req.method, DB = env.DB;
  if (p.startsWith('/v1/pub/links/')) {
    const lm = p.match(/^\/v1\/pub\/links\/([a-f0-9]{24})\.(webp|jpg|png)$/); if (!lm) return fail(404, 'No picture'); if (m !== 'GET') return fail(405, 'Not allowed');
    const obj = env.FILES && await env.FILES.get(`pub/links/${lm[1]}.${lm[2]}`); if (!obj) return fail(404, 'No picture');
    return new Response(obj.body, { headers: { 'content-type': { webp: 'image/webp', jpg: 'image/jpeg', png: 'image/png' }[lm[2]], 'content-length': String(obj.size), 'cache-control': 'public, max-age=31536000, immutable', 'x-content-type-options': 'nosniff', 'content-security-policy': "default-src 'none'; sandbox", 'access-control-allow-origin': '*' } });
  }
  const u = await signedIn();
  if (p === '/v1/trending') {
    if (m !== 'GET') return fail(405, 'Not allowed');
    const viewer = u ? u.uid : ''; if (await hit(env, (u ? u.uid : 'ip:' + (req.headers.get('cf-connecting-ip') || 'noip')) + ':trend', 120, 60e3)) return slowDown(json, 30);
    return json({ tags: await trending(env, viewer) });
  }
  if (!u) return fail(401, 'Sign in first');

  if (p === '/v1/me/bookmarks') { if (m !== 'GET') return fail(405, 'Not allowed'); return json(await byAction(env, u.uid, 'bookmarks', url.searchParams.get('cursor'))); }

  if (p === '/v1/posts/views') {
    if (m !== 'POST') return fail(405, 'Not allowed');
    if (await hit(env, u.uid + ':views', 120, 60e3)) return slowDown(json, 30);
    const b = await req.json().catch(() => null), ids = b && Array.isArray(b.ids) ? [...new Set(b.ids.filter(idOk))].slice(0, MAX_VIEWS) : null; if (!ids) return fail(400, 'Send { ids: [post ids] }');
    if (!ids.length) return json({ ok: true, counted: 0, views: {} });
    const day = dayOf(Date.now()), got = (await DB.prepare(`INSERT OR IGNORE INTO post_views (post, uid, day) SELECT x.id, ?1, ?3 FROM posts x JOIN profiles p ON p.uid = x.uid AND p.handle IS NOT NULL
      WHERE x.id IN (SELECT value FROM json_each(?2)) AND x.uid != ?1 AND ${NOBLOCK} AND ${SEEN} RETURNING post`).bind(u.uid, JSON.stringify(ids), day).all()).results.map(r => r.post);
    if (got.length) await DB.prepare('UPDATE posts SET views = views + 1 WHERE id IN (SELECT value FROM json_each(?))').bind(JSON.stringify(got)).run();
    const vs = (await DB.prepare('SELECT id, views FROM posts WHERE id IN (SELECT value FROM json_each(?))').bind(JSON.stringify(ids)).all()).results;
    return json({ ok: true, counted: got.length, views: Object.fromEntries(vs.map(r => [r.id, r.views])) });
  }

  const pm = p.match(/^\/v1\/posts\/([^/]+)\/(repost|bookmark|vote|pin|edit)$/), id = dec(pm[1]), what = pm[2]; if (!idOk(id)) return fail(404, 'No such post');
  if (what === 'repost') {
    if (m !== 'POST' && m !== 'DELETE') return fail(405, 'Not allowed');
    if (await hit(env, u.uid + ':repost', 300, 3600e3)) return slowDown(json);
    if (m === 'DELETE') { const r = await DB.prepare('DELETE FROM reposts WHERE post = ? AND uid = ?').bind(id, u.uid).run(); if (r.meta.changes) await DB.prepare('UPDATE posts SET reposts = MAX(0, reposts - 1) WHERE id = ?').bind(id).run(); }
    else { const row = await visible(env, u.uid, id); if (!row) return fail(404, 'No such post');
      if (row.a_private && row.uid !== u.uid) return json({ error: 'Posts from private profiles can\'t be reposted', code: 'private' }, 403);
      const r = await DB.prepare('INSERT OR IGNORE INTO reposts (post, uid, at) VALUES (?, ?, ?)').bind(id, u.uid, Date.now()).run(); if (r.meta.changes) await DB.prepare('UPDATE posts SET reposts = reposts + 1 WHERE id = ?').bind(id).run(); }
    const n = await DB.prepare('SELECT reposts FROM posts WHERE id = ?').bind(id).first();
    return json({ ok: true, reposted: m === 'POST', reposts: n ? n.reposts : 0 });
  }
  if (what === 'bookmark') {
    if (m !== 'POST' && m !== 'DELETE') return fail(405, 'Not allowed');
    if (await hit(env, u.uid + ':bookmark', 300, 3600e3)) return slowDown(json);
    if (m === 'DELETE') await DB.prepare('DELETE FROM bookmarks WHERE uid = ? AND post = ?').bind(u.uid, id).run();
    else { if (!(await visible(env, u.uid, id))) return fail(404, 'No such post'); await DB.prepare('INSERT OR IGNORE INTO bookmarks (uid, post, at) VALUES (?, ?, ?)').bind(u.uid, id, Date.now()).run(); }
    return json({ ok: true, bookmarked: m === 'POST' });
  }
  if (what === 'vote') {
    if (m !== 'POST') return fail(405, 'Not allowed');
    if (await hit(env, u.uid + ':vote', 300, 3600e3)) return slowDown(json);
    const row = await visible(env, u.uid, id); if (!row || !row.poll) return fail(404, 'No such poll');
    if (row.uid === u.uid) return json({ error: 'You can\'t vote in your own poll' }, 403);
    const P = JSON.parse(row.poll), b = await req.json().catch(() => ({})), ch = b ? b.choice : null;
    if (Date.now() >= P.ends) return json({ error: 'This poll has ended', code: 'closed' }, 409);
    if (!Number.isInteger(ch) || ch < 0 || ch >= P.options.length) return json({ error: 'Pick one of the choices', field: 'choice' }, 400);
    const r = await DB.prepare('INSERT OR IGNORE INTO poll_votes (post, uid, choice, at) VALUES (?, ?, ?, ?)').bind(id, u.uid, ch, Date.now()).run();
    const [out] = await postsOut(env, [await visible(env, u.uid, id)], u.uid);
    if (!r.meta.changes) return json({ error: 'You already voted in this poll', code: 'voted', poll: out.poll }, 409);
    return json({ ok: true, poll: out.poll });
  }
  if (what === 'pin') {
    if (m !== 'POST' && m !== 'DELETE') return fail(405, 'Not allowed');
    if (await hit(env, u.uid + ':pin', 60, 3600e3)) return slowDown(json);
    const row = await DB.prepare('SELECT uid, reply_to, thread_of FROM posts WHERE id = ?').bind(id).first();
    if (!row || row.uid !== u.uid) return fail(404, 'No such post');
    const cur = pinList((await DB.prepare('SELECT pinned FROM profiles WHERE uid = ?').bind(u.uid).first() || {}).pinned);
    if (m === 'DELETE') { const L = cur.filter(x => x !== id); await DB.prepare('UPDATE profiles SET pinned = ? WHERE uid = ?').bind(L.length ? JSON.stringify(L) : null, u.uid).run(); return json({ ok: true, pinned: L[0] || null, pins: L }); }
    if (row.reply_to && row.thread_of !== id) return json({ error: 'Replies can\'t be pinned' }, 400);
    const L = [id, ...cur.filter(x => x !== id)]; if (L.length > PIN_MAX) return json({ error: 'You can pin up to ' + PIN_MAX + ' posts. Unpin one first.' }, 400);
    await DB.prepare('UPDATE profiles SET pinned = ? WHERE uid = ?').bind(JSON.stringify(L), u.uid).run(); return json({ ok: true, pinned: id, pins: L });
  }
  // edit (POST .../edit, or PATCH /v1/posts/:id)
  if (m !== 'POST' && m !== 'PATCH') return fail(405, 'Not allowed');
  if (await hit(env, u.uid + ':edit', 30, 3600e3)) return slowDown(json, 600);
  const row = await DB.prepare('SELECT * FROM posts WHERE id = ?').bind(id).first(); if (!row || row.uid !== u.uid) return fail(404, 'No such post');
  const now = Date.now(); if (now - row.created > EDIT_MS) return json({ error: 'Posts can be edited for 30 minutes after posting', code: 'too_late' }, 409);
  const n = (await DB.prepare('SELECT COUNT(*) n FROM post_edits WHERE post = ?').bind(id).first()).n; if (n >= MAX_EDITS) return json({ error: `A post can be edited ${MAX_EDITS} times`, code: 'too_many' }, 409);
  const b = await req.json().catch(() => null), t = cleanText(b && b.text); if (t.error) return json({ error: t.error, field: 'text' }, 400);
  if (!t.value && !row.media && !row.song && !row.release && !row.poll && !row.quote_of) return json({ error: 'Write something', field: 'text' }, 400);
  if (t.value !== row.text) {
    const link = firstLink(t.value), tags = tagsOf(t.value), ments = await mentionUids(DB, t.value, u.uid);
    const st = [DB.prepare('INSERT INTO post_edits (post, n, text, at) VALUES (?, ?, ?, ?)').bind(id, n + 1, row.text, now), DB.prepare('UPDATE posts SET text = ?, edited = ?, link = ? WHERE id = ?').bind(t.value, now, link, id),
      DB.prepare('DELETE FROM post_tags WHERE post = ?').bind(id), DB.prepare('DELETE FROM post_mentions WHERE post = ? AND uid NOT IN (SELECT value FROM json_each(?))').bind(id, JSON.stringify(ments))];
    for (const tg of tags) st.push(DB.prepare('INSERT OR IGNORE INTO post_tags (post, tag, uid, at) VALUES (?, ?, ?, ?)').bind(id, tg, u.uid, row.created));
    for (const mu of ments) st.push(DB.prepare('INSERT OR IGNORE INTO post_mentions (post, uid, at) VALUES (?, ?, ?)').bind(id, mu, now));
    await DB.batch(st); await previewLater(env, u.uid, link, waitUntil);
  }
  const [post] = await postsOut(env, [await visible(env, u.uid, id)], u.uid);
  return json({ ok: true, post });
}

export async function trending(env, viewer, now = Date.now(), hours = 24) {
  let hidden = new Set(); try { hidden = new Set((await env.DB.prepare('SELECT tag FROM stream_hidden_tags').all()).results.map(r => r.tag)); } catch (e) { } // taken out in the admin panel (036)
  return (await env.DB.prepare(`SELECT t.tag, COUNT(DISTINCT t.uid) people, COUNT(*) posts FROM post_tags t JOIN profiles p ON p.uid = t.uid AND p.handle IS NOT NULL AND p.private = 0
    WHERE t.at > ?2 AND NOT EXISTS (SELECT 1 FROM blocks b WHERE (b.uid = ?1 AND b.blocked = t.uid) OR (b.uid = t.uid AND b.blocked = ?1)) AND ${notMuted(!!viewer && await mutesOn(env), 't.uid')}
    GROUP BY t.tag ORDER BY people DESC, posts DESC, MAX(t.at) DESC, t.tag LIMIT 30`).bind(viewer || '', now - hours * 3600e3).all()).results.filter(r => !hidden.has(r.tag)).slice(0, 10).map(r => ({ tag: r.tag, people: r.people, posts: r.posts }));
}
