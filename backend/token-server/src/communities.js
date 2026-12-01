// Communities (part of The Stream, migration 036): public groups around an artist, a genre or a scene. Simple first version.
//   GET    /v1/communities?tab=discover|mine|official&q=&cursor=      cards: { communities: [card], next }                     (optional sign-in; "mine" needs it)
//   POST   /v1/communities {name, about?, rules?, tag?, official?, channel?}   make one (you become its owner). official: artist profiles only; it shows their seal.
//   GET    /v1/communities/:slug                                       { community: card + rules, pinned: [post], role, banned }
//   PUT    /v1/communities/:slug {about, rules, tag, avatar: {data}, banner: {data}}   owner or moderator; {name, channel} owner only; avatar/banner null clears
//   POST   /v1/communities/:slug/join {leave?}, /leave                 join or leave. A person is in ONE community at a time: joining (or making) another answers 409 code one_community
//                                                                      with { current }; send leave: true to leave the current one and join in one step. The owner cannot leave
//                                                                      (code owner_cannot_leave): hand it over (transfer) or close it. A banned person cannot join.
//   POST   /v1/communities/:slug/transfer {handle}                     the owner hands ownership to a member (not an official community)
//   GET    /v1/u/:handle/community, GET /v1/me/community               the community someone is in, for the badge: { community: { slug, name, avatar, official, role, rank, label, since } | null }
//   GET    /v1/communities/:slug/posts?cursor=                         the community's own feed: { posts, next }
//   POST   /v1/posts {..., community: slug | id}                       post into a community (members only; src/posts.js)
//   GET    /v1/communities/:slug/members?cursor=                       { members: [{ handle, name, avatar, verified, role, banned }], next }
//   POST   /v1/communities/:slug/members/:handle {action, rank?}       moderators: remove | ban | unban | rank (rank: up to 24 characters, '' clears; moderators rank members, the owner anyone); owner: mod | unmod
//   DELETE /v1/communities/:slug/posts/:id                             moderators: take a post out of the community (it stays on its author's profile)
//   POST   /v1/communities/:slug/pins {post, pin}                      moderators: pin (up to 3) or unpin a post of the community
//   DELETE /v1/communities/:slug                                       the owner closes the community
//   GET    /v1/pub/communities/:id/:file                               its picture or banner (public, cached a year)
// The chat is an existing public channel of Messages: the owner links it by its @handle (they made it there); joining the community opens that channel,
// and removing or banning someone also removes them from it. Admin: /v1/admin/communities (see, search, edit text or clear a picture, take down; members: role, rank, remove; posts) via src/panel-api.js.
import { hit, slowDown, readObj } from './limits.js';
import { postsOut, visible, page, idOk, readPicture, PAGE } from './posts.js';
import { getProfile, getProfileByHandle, isBlocked, isFollowing, isFounder } from './profiles.js';

export const LIMITS = Object.freeze({ name: 50, about: 300, rules: 1000, ownedMax: 10, perDay: 3, pins: 3 });
const rid = (n = 8) => [...crypto.getRandomValues(new Uint8Array(n))].map(b => b.toString(16).padStart(2, '0')).join('');
const pic = k => k ? '/v1/' + k : null;
const EXT = { webp: 'image/webp', jpg: 'image/jpeg', png: 'image/png' };
const clean = (v, max, multi = false) => { if (v == null) return ''; if (typeof v !== 'string') return null; let s = v.replace(/\r\n?/g, '\n').replace(multi ? /[\u0000-\u0009\u000b-\u001f\u007f]/g : /[\u0000-\u001f\u007f]/g, ' ').trim(); if (!multi) s = s.replace(/\s+/g, ' '); return [...s].length > max ? null : s; };
export const slugOf = n => String(n).toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40).replace(/-+$/, '');
const tagOf = v => { const t = String(v || '').toLowerCase().replace(/^#/, '').trim(); return /^[\p{L}\p{N}_]{1,50}$/u.test(t) ? t : ''; };

const CARD = `c.*, o.handle o_handle, o.name o_name, o.artist o_artist, o.verified o_verified, o.avatar o_avatar, m.role my_role, m.banned my_banned`;
const FROM = `FROM communities c LEFT JOIN profiles o ON o.uid = c.owner LEFT JOIN community_members m ON m.community = c.id AND m.uid = ?1`;
const card = (r, full = false) => ({ id: r.id, slug: r.slug, name: r.name, about: r.about, tag: r.tag || null, avatar: pic(r.avatar), banner: pic(r.banner), members: r.members, official: !!r.official, kind: r.kind || 'community', genre: r.genre || null, access: r.access, channel: r.channel || null,
  owner: r.kind === 'genre' ? { handle: null, name: 'Compass Music Player', avatar: null, verified: true, founder: false, system: true } : { handle: r.o_handle, name: (r.official && r.o_artist) || r.o_name || '', avatar: pic(r.o_avatar), verified: !!r.o_verified, founder: isFounder(r.o_handle) }, role: r.my_role && !r.my_banned ? r.my_role : null, created: r.created, ...(full ? { rules: r.rules } : {}) });
const ROLE = { owner: 'Owner', mod: 'Moderator', member: 'Member' };
export const rankOk = v => typeof v === 'string' && v.length <= 24 && !/[\u0000-\u001f\u007f<>]/.test(v);
const badgeOut = r => ({ slug: r.slug, name: r.name, avatar: pic(r.avatar), official: !!r.official, role: r.role, rank: r.rank || null, label: r.rank || ROLE[r.role] || 'Member', since: r.at });
/** The community each of these accounts is in (one at a time), for badges: { uid: badge }. Never throws (before migration 036 there is none). */
export async function communityBadges(env, uids) {
  const want = [...new Set((uids || []).filter(Boolean))]; if (!want.length) return {};
  try { const rows = (await env.DB.prepare("SELECT k.uid, k.role, k.rank, k.at, c.slug, c.name, c.avatar, c.official FROM community_members k JOIN communities c ON c.id = k.community WHERE k.uid IN (SELECT value FROM json_each(?)) AND k.banned = 0 AND c.removed = 0 AND c.kind = 'community'").bind(JSON.stringify(want)).all()).results;
    return Object.fromEntries(rows.map(r => [r.uid, badgeOut(r)])); } catch (e) { return {}; }
}
const currentOf = (env, uid) => env.DB.prepare("SELECT c.id, c.slug, c.name, c.channel, k.role FROM community_members k JOIN communities c ON c.id = k.community WHERE k.uid = ? AND k.banned = 0 AND c.removed = 0 AND c.kind = 'community' LIMIT 1").bind(uid).first();
const find = (env, viewer, key) => env.DB.prepare(`SELECT ${CARD} ${FROM} WHERE (c.slug = ?2 OR c.id = ?2) AND c.removed = 0`).bind(viewer || '', String(key)).first();
/* ---------- genre chats: official communities made by the system, one per genre (the list is the admin's: settings.genres) ---------- */
export const GENRES = Object.freeze(['Hip-Hop/Rap', 'R&B', 'Pop', 'Rock', 'Alternative', 'Electronic', 'Dance', 'Country', 'Latin', 'Jazz', 'Gospel', 'Soundtrack', 'Other']);
export async function genreList(env) {
  try { const r = await env.DB.prepare("SELECT value FROM settings WHERE key = 'genres'").first(), v = r && JSON.parse(r.value);
    if (Array.isArray(v)) { const l = v.filter(x => typeof x === 'string' && x.trim()).map(x => x.trim()); if (l.length) return l; } } catch (e) { }
  return [...GENRES];
}
const hex = async s => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map(b => b.toString(16).padStart(2, '0')).join('');
/** Make the genre chats that are missing, and put away the ones whose genre left the list (an admin's take-down stays). */
export async function ensureGenres(env) {
  const names = await genreList(env), now = Date.now(), have = (await env.DB.prepare("SELECT id, genre, removed, removed_by FROM communities WHERE kind = 'genre'").all()).results, by = new Map(have.map(r => [r.genre, r]));
  const st = []; for (const g of names) { const r = by.get(g);
    if (!r) { const slug = 'genre-' + (slugOf(g) || 'other'), id = 'c' + (await hex('genre:' + slug)).slice(0, 16);
      st.push(env.DB.prepare("INSERT OR IGNORE INTO communities (id, slug, name, about, rules, tag, owner, official, kind, genre, members, created) VALUES (?, ?, ?, ?, ?, ?, 'system', 1, 'genre', ?, 0, ?)")
        .bind(id, slug, g, 'The official chat for ' + g + ' on Compass Music Player. Producers and artists meet here.', 'Be respectful and keep it on topic. No spam.', slugOf(g).replace(/-/g, '') || null, g, now)); }
    else if (r.removed && r.removed_by === 'genres') st.push(env.DB.prepare('UPDATE communities SET removed = 0, removed_by = NULL WHERE id = ?').bind(r.id)); }
  for (const r of have) if (!names.includes(r.genre) && !r.removed) st.push(env.DB.prepare("UPDATE communities SET removed = 1, removed_by = 'genres' WHERE id = ?").bind(r.id));
  if (st.length) await env.DB.batch(st);
}
const isMod = r => r && (r.my_role === 'owner' || r.my_role === 'mod') && !r.my_banned;

/** For src/posts.js: may this account post into that community? { id } or { error, status } */
export async function communityPostOk(env, uid, key) {
  const c = typeof key === 'string' && await env.DB.prepare('SELECT c.id, m.role, m.banned FROM communities c LEFT JOIN community_members m ON m.community = c.id AND m.uid = ?1 WHERE (c.slug = ?2 OR c.id = ?2) AND c.removed = 0').bind(uid, key).first();
  if (!c) return { error: 'That community is gone', status: 404 }; if (c.banned) return { error: 'You are banned from this community', status: 403 }; if (!c.role) return { error: 'Join the community to post in it', status: 403 };
  return { id: c.id };
}
async function savePic(env, id, d) { const r = readPicture(d && d.data); if (r.error) return r; if (!env.FILES) return { error: 'Storage is not enabled', status: 503 }; const key = `pub/communities/${id}/${rid(12)}.${r.ext}`;
  await env.FILES.put(key, r.bytes, { httpMetadata: { contentType: EXT[r.ext], cacheControl: 'public, max-age=31536000, immutable' } }); return { key }; }
async function linkable(env, uid, handle) { // a public channel of Messages that this person made
  const h = String(handle || '').replace(/^@/, ''); if (!h) return { value: null }; const ch = await env.DB.prepare("SELECT handle FROM chats WHERE handle = ? COLLATE NOCASE AND kind = 'channel' AND public = 1 AND created_by = ?").bind(h, uid).first();
  return ch ? { value: ch.handle } : { error: 'Make a public channel in Messages first, and use its @username. Only its owner can link it.' }; }
const kick = (env, c, uid) => c.channel ? env.DB.prepare("DELETE FROM chat_members WHERE uid = ? AND chat_id IN (SELECT id FROM chats WHERE handle = ? COLLATE NOCASE AND kind = 'channel' AND public = 1)").bind(uid, c.channel).run().catch(() => { }) : null;
const recount = (env, id) => env.DB.prepare('UPDATE communities SET members = (SELECT COUNT(*) FROM community_members WHERE community = ?1 AND banned = 0) WHERE id = ?1').bind(id).run();

export async function communitiesRoute(req, env, ctx) {
  const url = new URL(req.url), p = url.pathname, m = req.method;
  if (!(p === '/v1/communities' || p.startsWith('/v1/communities/') || p.startsWith('/v1/pub/communities/') || p === '/v1/me/community' || /^\/v1\/u\/[^/]+\/community$/.test(p))) return null;
  const { json, fail } = ctx;
  try {
    if (p.startsWith('/v1/pub/communities/')) {
      const pm = p.match(/^\/v1\/pub\/communities\/([a-z0-9_]{1,40})\/([a-f0-9]{24})\.(webp|jpg|png)$/); if (!pm || m !== 'GET') return fail(404, 'No picture');
      const obj = env.FILES && await env.FILES.get(`pub/communities/${pm[1]}/${pm[2]}.${pm[3]}`); if (!obj) return fail(404, 'No picture');
      return new Response(obj.body, { headers: { 'content-type': EXT[pm[3]], 'content-length': String(obj.size), 'cache-control': 'public, max-age=31536000, immutable', 'x-content-type-options': 'nosniff', 'content-security-policy': "default-src 'none'; sandbox", 'access-control-allow-origin': '*' } });
    }
    const u = await ctx.signedIn(), V = u ? u.uid : '';
    if (p === '/v1/me/community' && m === 'GET') { if (!u) return fail(401, 'Sign in first'); return json({ community: (await communityBadges(env, [u.uid]))[u.uid] || null }); }
    { const um = p.match(/^\/v1\/u\/([^/]+)\/community$/); if (um && m === 'GET') {
      let h = ''; try { h = decodeURIComponent(um[1]).replace(/^@/, '').toLowerCase(); } catch (e) { } const t = h && await getProfileByHandle(env, h); if (!t) return fail(404, 'No such profile');
      if (V && V !== t.uid && (await isBlocked(env, V, t.uid))) return fail(404, 'No such profile');
      if (t.private && t.uid !== V && !(V && (await isFollowing(env, V, t.uid)) === 'ok')) return json({ community: null });
      return json({ community: (await communityBadges(env, [t.uid]))[t.uid] || null }); } }
    if (p === '/v1/communities' && m === 'GET') {
      const q = url.searchParams, tab = q.get('tab') || 'discover', off = Math.max(0, parseInt(q.get('cursor'), 10) || 0), s = String(q.get('q') || '').trim().slice(0, 50).replace(/[\\%_]/g, c => '\\' + c);
      if (tab === 'mine' && !u) return fail(401, 'Sign in first');
      const where = ['c.removed = 0']; const binds = [V];
      if (tab === 'mine') where.push('m.role IS NOT NULL AND m.banned = 0'); else if (tab === 'official') where.push("c.official = 1 AND c.kind = 'community'"); else if (tab === 'genres') { await ensureGenres(env); where.push("c.kind = 'genre'"); } else if (tab === 'discover') where.push("c.kind = 'community'"); else return fail(400, 'tab must be discover, mine, official or genres');
      if (s) { where.push(`(c.name LIKE ?2 ESCAPE '\\' OR c.about LIKE ?2 ESCAPE '\\' OR c.tag = ?3 OR c.slug LIKE ?2 ESCAPE '\\')`); binds.push('%' + s + '%', s.toLowerCase().replace(/^#/, '')); }
      const rows = (await env.DB.prepare(`SELECT ${CARD} ${FROM} WHERE ${where.join(' AND ')} ORDER BY ${tab === 'genres' ? 'c.genre COLLATE NOCASE' : 'c.official DESC, c.members DESC, c.created DESC'} LIMIT ${PAGE + 1} OFFSET ${off}`).bind(...binds).all()).results;
      return json({ communities: rows.slice(0, PAGE).map(r => card(r)), next: rows.length > PAGE ? String(off + PAGE) : null });
    }
    if (p === '/v1/communities' && m === 'POST') {
      if (!u) return fail(401, 'Sign in first'); const me = await getProfile(env, u.uid); if (!me || !me.handle) return fail(409, 'Pick a username first');
      const b = await readObj(req), name = clean(b.name, LIMITS.name), about = clean(b.about, LIMITS.about, true), rules = clean(b.rules, LIMITS.rules, true);
      if (!name || name.length < 3) return fail(400, 'Give the community a name of 3 to ' + LIMITS.name + ' characters.'); if (about === null) return fail(400, 'The description can have up to ' + LIMITS.about + ' characters.'); if (rules === null) return fail(400, 'The rules can have up to ' + LIMITS.rules + ' characters.');
      let tag = ''; if (b.tag) { tag = tagOf(b.tag); if (!tag) return fail(400, 'A tag is letters and digits, like #synthwave.'); }
      if (b.official && !me.artist_on) return fail(403, 'Official communities are for artist profiles.');
      if ((await env.DB.prepare("SELECT COUNT(*) n FROM communities WHERE owner = ? AND removed = 0").bind(u.uid).first()).n >= LIMITS.ownedMax) return fail(409, 'You own the most communities allowed.');
      if (b.official && (await env.DB.prepare('SELECT 1 x FROM communities WHERE owner = ? AND official = 1 AND removed = 0').bind(u.uid).first())) return fail(409, 'You already have an official community.');
      { const cur = await currentOf(env, u.uid); if (cur) { if (cur.role === 'owner') return json({ error: 'You own ' + cur.name + '. Hand over ownership or close it first.', code: 'owner_cannot_leave', current: { slug: cur.slug, name: cur.name, role: cur.role } }, 409);
        if (!b.leave) return json({ error: 'You are in ' + cur.name + '. Leave it first to start another.', code: 'one_community', current: { slug: cur.slug, name: cur.name, role: cur.role } }, 409);
        await env.DB.prepare('DELETE FROM community_members WHERE community = ? AND uid = ?').bind(cur.id, u.uid).run(); await recount(env, cur.id); await kick(env, cur, u.uid); } }
      let channel = null; if (b.channel) { const l = await linkable(env, u.uid, b.channel); if (l.error) return fail(400, l.error); channel = l.value; }
      const base = slugOf(name); if (base.length < 3) return fail(400, 'Use letters or digits in the name.'); let slug = base;
      for (let i = 2; await env.DB.prepare('SELECT 1 x FROM communities WHERE slug = ?').bind(slug).first(); i++) slug = base.slice(0, 36) + '-' + i;
      if (await hit(env, u.uid + ':comnew', LIMITS.perDay, 864e5)) return slowDown(json, 3600);
      const id = 'c' + rid(8), now = Date.now();
      await env.DB.batch([env.DB.prepare('INSERT INTO communities (id, slug, name, about, rules, tag, owner, official, channel, members, created) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)').bind(id, slug, name, about, rules, tag || null, u.uid, b.official ? 1 : 0, channel, now),
        env.DB.prepare("INSERT INTO community_members (community, uid, role, at) VALUES (?, ?, 'owner', ?)").bind(id, u.uid, now)]);
      return json({ ok: true, community: card(await find(env, u.uid, id), true) });
    }
    const cm = p.match(/^\/v1\/communities\/([A-Za-z0-9_-]{1,50})(?:\/(join|leave|posts|members|pins|transfer))?(?:\/([A-Za-z0-9_@-]{1,50}))?$/); if (!cm) return fail(404, 'Not found');
    if (/^genre-/.test(cm[1])) await ensureGenres(env);
    const c = await find(env, V, cm[1]); if (!c) return fail(404, 'No such community'); const sub = cm[2] || '', arg = cm[3] || '';
    if (!sub && m === 'GET') {
      let pins = []; try { pins = JSON.parse(c.pinned || '[]'); } catch (e) { }
      const rows = []; for (const id of pins) { const r = idOk(id) && await visible(env, V, id); if (r && r.community === c.id) rows.push(r); }
      return json({ community: card(c, true), pinned: await postsOut(env, rows, V), role: c.my_banned ? null : c.my_role || null, banned: !!c.my_banned });
    }
    if (sub === 'posts' && !arg && m === 'GET') return json(await page(env, V, 'x.community = ?5 AND x.reply_to IS NULL', [c.id], url.searchParams.get('cursor')));
    if (!sub && m === 'GET') return fail(405, 'Not allowed');
    if (!u) return fail(401, 'Sign in first');
    if (!sub && m === 'PUT') {
      if (!isMod(c)) return fail(403, 'Only moderators can change this'); const b = await readObj(req), set = [], args = [], owner = c.my_role === 'owner';
      if ('about' in b) { const v = clean(b.about, LIMITS.about, true); if (v === null) return fail(400, 'The description can have up to ' + LIMITS.about + ' characters.'); set.push('about = ?'); args.push(v); }
      if ('rules' in b) { const v = clean(b.rules, LIMITS.rules, true); if (v === null) return fail(400, 'The rules can have up to ' + LIMITS.rules + ' characters.'); set.push('rules = ?'); args.push(v); }
      if ('tag' in b) { const v = b.tag ? tagOf(b.tag) : ''; if (b.tag && !v) return fail(400, 'A tag is letters and digits.'); set.push('tag = ?'); args.push(v || null); }
      if ('name' in b) { if (!owner) return fail(403, 'Only the owner can rename it'); const v = clean(b.name, LIMITS.name); if (!v || v.length < 3) return fail(400, 'Give the community a name of 3 to ' + LIMITS.name + ' characters.'); set.push('name = ?'); args.push(v); }
      if ('official' in b) { if (!owner) return fail(403, 'Only the owner can mark it official'); if (c.kind === 'genre') return fail(400, 'A genre chat is always official.'); if (typeof b.official !== 'boolean') return fail(400, 'official must be true or false');
        if (b.official) { const me = await getProfile(env, u.uid); if (!me || !me.artist_on) return fail(403, 'Official communities are for artist profiles.'); if (!c.official && (await env.DB.prepare('SELECT 1 x FROM communities WHERE owner = ? AND official = 1 AND removed = 0').bind(u.uid).first())) return fail(409, 'You already have an official community.'); }
        set.push('official = ?'); args.push(b.official ? 1 : 0); }
      if ('channel' in b) { if (!owner) return fail(403, 'Only the owner can link the chat'); if (b.channel) { const l = await linkable(env, u.uid, b.channel); if (l.error) return fail(400, l.error); set.push('channel = ?'); args.push(l.value); } else { set.push('channel = ?'); args.push(null); } }
      for (const k of ['avatar', 'banner']) if (k in b) { if (b[k] === null) { set.push(k + ' = ?'); args.push(null); } else { const r = await savePic(env, c.id, b[k]); if (r.error) return fail(r.status || 400, k === 'avatar' ? 'Picture: ' + r.error : 'Banner: ' + r.error); set.push(k + ' = ?'); args.push(r.key); } }
      if (!set.length) return fail(400, 'Nothing to change');
      await env.DB.prepare(`UPDATE communities SET ${set.join(', ')} WHERE id = ?`).bind(...args, c.id).run(); return json({ ok: true, community: card(await find(env, u.uid, c.id), true) });
    }
    if (!sub && m === 'DELETE') { if (c.my_role !== 'owner') return fail(403, 'Only the owner can close it'); await env.DB.prepare("UPDATE communities SET removed = 1, removed_by = 'owner' WHERE id = ?").bind(c.id).run(); return json({ ok: true }); }
    if (sub === 'join' && m === 'POST') {
      if (c.my_banned) return fail(403, 'You are banned from this community'); if (c.my_role) return json({ ok: true, role: c.my_role });
      if (c.access !== 'public') return fail(402, 'This community is not open yet.'); const me = await getProfile(env, u.uid); if (!me || !me.handle) return fail(409, 'Pick a username first');
      if (await hit(env, u.uid + ':comjoin', 60, 3600e3)) return slowDown(json, 600);
      const b = await readObj(req), cur = c.kind === 'genre' ? null : await currentOf(env, u.uid); // a genre chat is a chat, not your community: it never counts against the one-community rule
      if (cur && cur.id !== c.id) { const cc = { slug: cur.slug, name: cur.name, role: cur.role };
        if (cur.role === 'owner') return json({ error: 'You own ' + cur.name + '. Hand over ownership or close it before you join another.', code: 'owner_cannot_leave', current: cc }, 409);
        if (b.leave !== true) return json({ error: 'You are in ' + cur.name + '. Leave it first to join ' + c.name + '.', code: 'one_community', current: cc }, 409);
        await env.DB.prepare('DELETE FROM community_members WHERE community = ? AND uid = ?').bind(cur.id, u.uid).run(); await recount(env, cur.id); await kick(env, cur, u.uid); }
      await env.DB.prepare("INSERT OR IGNORE INTO community_members (community, uid, role, at) VALUES (?, ?, 'member', ?)").bind(c.id, u.uid, Date.now()).run(); await recount(env, c.id); return json({ ok: true, role: 'member', channel: c.channel || null, left: cur && cur.id !== c.id ? cur.slug : null });
    }
    if (sub === 'leave' && m === 'POST') { if (c.my_role === 'owner') return fail(409, 'The owner cannot leave. Close the community instead.'); if (c.my_banned) return json({ ok: true });
      await env.DB.prepare('DELETE FROM community_members WHERE community = ? AND uid = ? AND banned = 0').bind(c.id, u.uid).run(); await recount(env, c.id); await kick(env, c, u.uid); return json({ ok: true }); }
    if (sub === 'members' && !arg && m === 'GET') {
      if (!c.my_role || c.my_banned) return fail(403, 'Join the community to see its members'); const off = Math.max(0, parseInt(url.searchParams.get('cursor'), 10) || 0), mod = isMod(c);
      const rows = (await env.DB.prepare(`SELECT w.handle, w.name, w.avatar, w.verified, k.role, k.rank, k.at, k.banned FROM community_members k JOIN profiles w ON w.uid = k.uid AND w.handle IS NOT NULL WHERE k.community = ? ${mod ? '' : 'AND k.banned = 0'} ORDER BY k.banned, CASE k.role WHEN 'owner' THEN 0 WHEN 'mod' THEN 1 ELSE 2 END, k.at LIMIT ${PAGE + 1} OFFSET ${off}`).bind(c.id).all()).results;
      return json({ members: rows.slice(0, PAGE).map(r => ({ handle: r.handle, name: r.name || '', avatar: pic(r.avatar), verified: !!r.verified, founder: isFounder(r.handle), role: r.role, rank: r.rank || null, label: r.rank || ROLE[r.role], since: r.at, banned: !!r.banned })), next: rows.length > PAGE ? String(off + PAGE) : null });
    }
    if (sub === 'members' && arg && m === 'POST') {
      if (!isMod(c)) return fail(403, 'Only moderators can do this'); const b = await readObj(req), act = b.action, t = await env.DB.prepare('SELECT k.uid, k.role, k.banned FROM community_members k JOIN profiles w ON w.uid = k.uid WHERE k.community = ? AND w.handle = ? COLLATE NOCASE').bind(c.id, arg.replace(/^@/, '')).first();
      if (!['remove', 'ban', 'unban', 'mod', 'unmod', 'rank'].includes(act)) return fail(400, 'action must be remove, ban, unban, mod, unmod or rank'); if (!t) return fail(404, 'That person is not in the community');
      if (act === 'rank') { const rk = typeof b.rank === 'string' ? b.rank.replace(/\s+/g, ' ').trim() : null; if (rk === null || !rankOk(rk)) return fail(400, 'A rank can have up to 24 characters.'); if (t.banned) return fail(409, 'That person is banned');
        if (c.my_role !== 'owner' && t.role !== 'member') return fail(403, 'Only the owner can rank a moderator or the owner'); if (t.uid === u.uid && c.my_role !== 'owner') return fail(403, 'You cannot rank yourself');
        await env.DB.prepare('UPDATE community_members SET rank = ? WHERE community = ? AND uid = ?').bind(rk || null, c.id, t.uid).run(); return json({ ok: true, rank: rk || null }); }
      if (t.uid === u.uid) return fail(400, 'You cannot do this to yourself'); if (t.role === 'owner') return fail(403, 'The owner cannot be changed'); if (t.role === 'mod' && c.my_role !== 'owner' && !['unban'].includes(act)) return fail(403, 'Only the owner can change a moderator');
      if ((act === 'mod' || act === 'unmod') && c.my_role !== 'owner') return fail(403, 'Only the owner can do this');
      if (act === 'remove') await env.DB.prepare('DELETE FROM community_members WHERE community = ? AND uid = ?').bind(c.id, t.uid).run();
      else if (act === 'ban') await env.DB.prepare("UPDATE community_members SET banned = 1, role = 'member' WHERE community = ? AND uid = ?").bind(c.id, t.uid).run();
      else if (act === 'unban') await env.DB.prepare('DELETE FROM community_members WHERE community = ? AND uid = ? AND banned = 1').bind(c.id, t.uid).run();
      else await env.DB.prepare('UPDATE community_members SET role = ? WHERE community = ? AND uid = ? AND banned = 0').bind(act === 'mod' ? 'mod' : 'member', c.id, t.uid).run();
      if (act === 'remove' || act === 'ban') await kick(env, c, t.uid); await recount(env, c.id); return json({ ok: true });
    }
    if (sub === 'posts' && arg && m === 'DELETE') {
      if (!isMod(c)) return fail(403, 'Only moderators can do this'); const r = await env.DB.prepare('UPDATE posts SET community = NULL WHERE id = ? AND community = ?').bind(arg, c.id).run(); if (!r.meta.changes) return fail(404, 'That post is not in this community');
      let pins = []; try { pins = JSON.parse(c.pinned || '[]'); } catch (e) { } if (pins.includes(arg)) await env.DB.prepare('UPDATE communities SET pinned = ? WHERE id = ?').bind(JSON.stringify(pins.filter(x => x !== arg)), c.id).run(); return json({ ok: true });
    }
    if (sub === 'transfer' && !arg && m === 'POST') {
      if (c.my_role !== 'owner' || c.my_banned) return fail(403, 'Only the owner can hand it over'); if (c.official) return fail(409, 'An official community belongs to its artist profile. Close it instead.');
      const b = await readObj(req), t = await env.DB.prepare('SELECT k.uid, k.banned FROM community_members k JOIN profiles w ON w.uid = k.uid WHERE k.community = ? AND w.handle = ? COLLATE NOCASE').bind(c.id, String(b.handle || '').replace(/^@/, '')).first();
      if (!t || t.banned) return fail(404, 'Pick a member of the community'); if (t.uid === u.uid) return fail(400, 'You already own it');
      await env.DB.batch([env.DB.prepare("UPDATE community_members SET role = 'owner' WHERE community = ? AND uid = ?").bind(c.id, t.uid), env.DB.prepare("UPDATE community_members SET role = 'mod' WHERE community = ? AND uid = ?").bind(c.id, u.uid), env.DB.prepare('UPDATE communities SET owner = ? WHERE id = ?').bind(t.uid, c.id)]);
      return json({ ok: true });
    }
    if (sub === 'pins' && !arg && m === 'POST') {
      if (!isMod(c)) return fail(403, 'Only moderators can do this'); const b = await readObj(req); if (!idOk(b.post)) return fail(400, 'No such post'); let pins = []; try { pins = JSON.parse(c.pinned || '[]'); } catch (e) { }
      if (b.pin === false) pins = pins.filter(x => x !== b.post); else { const x = await env.DB.prepare('SELECT 1 x FROM posts WHERE id = ? AND community = ? AND reply_to IS NULL').bind(b.post, c.id).first(); if (!x) return fail(404, 'That post is not in this community');
        pins = [b.post, ...pins.filter(y => y !== b.post)].slice(0, LIMITS.pins); }
      await env.DB.prepare('UPDATE communities SET pinned = ? WHERE id = ?').bind(JSON.stringify(pins), c.id).run(); return json({ ok: true, pinned: pins });
    }
    return fail(405, 'Not allowed');
  } catch (e) { if (/no such (table|column)/i.test(String(e && e.message))) return json({ error: 'Communities are not available yet', code: 'stream_not_ready' }, 503); throw e; }
}

/* ---------- admin (src/panel-api.js) ---------- */
export async function communitiesAdmin(req, env, p, m, body, user, { json, fail }, audit) {
  if (!/^\/v1\/admin\/communities(\/|$)/.test(p)) return null;
  const DB = env.DB, q = new URL(req.url).searchParams, b = body && typeof body === 'object' ? body : {};
  try {
    if (p === '/v1/admin/communities' && m === 'GET') {
      const s = String(q.get('q') || '').trim().slice(0, 50).replace(/[\\%_]/g, c => '\\' + c), rm = q.get('removed') === '1' ? 1 : 0, before = Math.max(0, parseInt(q.get('before'), 10) || 0);
      const rows = (await DB.prepare(`SELECT c.*, o.handle o_handle FROM communities c LEFT JOIN profiles o ON o.uid = c.owner WHERE c.removed = ?1 AND (?2 = '' OR c.name LIKE ?3 ESCAPE '\\' OR c.slug LIKE ?3 ESCAPE '\\' OR o.handle LIKE ?3 ESCAPE '\\') AND (?4 = 0 OR c.created < ?4) ORDER BY c.created DESC LIMIT 51`).bind(rm, s, '%' + s + '%', before).all()).results;
      const more = rows.length > 50; if (more) rows.pop();
      return json({ communities: rows.map(r => ({ id: r.id, slug: r.slug, name: r.name, about: r.about.slice(0, 200), owner: r.o_handle, official: !!r.official, kind: r.kind || 'community', members: r.members, channel: r.channel, access: r.access, created: r.created, removed: !!r.removed, removedBy: r.removed_by, note: r.removed_note,
        posts: 0 })), next: more ? rows[rows.length - 1].created : null });
    }
    { const cm = p.match(/^\/v1\/admin\/communities\/(c[a-f0-9]{16})(?:\/(members|posts)(?:\/([A-Za-z0-9_-]{1,50}))?)?$/); if (cm) {
      const c = await DB.prepare('SELECT c.*, o.handle o_handle FROM communities c LEFT JOIN profiles o ON o.uid = c.owner WHERE c.id = ?').bind(cm[1]).first(); if (!c) return fail(404, 'No such community');
      if (!cm[2] && m === 'GET') { const mem = (await DB.prepare('SELECT w.handle, k.uid, k.role, k.rank, k.banned, k.at FROM community_members k LEFT JOIN profiles w ON w.uid = k.uid WHERE k.community = ? ORDER BY k.banned DESC, k.at LIMIT 100').bind(c.id).all()).results;
        const posts = (await DB.prepare('SELECT x.id, x.text, x.created, a.handle FROM posts x LEFT JOIN profiles a ON a.uid = x.uid WHERE x.community = ? ORDER BY x.created DESC LIMIT 50').bind(c.id).all()).results;
        return json({ community: { id: c.id, slug: c.slug, name: c.name, about: c.about, rules: c.rules, tag: c.tag || null, owner: c.o_handle, official: !!c.official, members: c.members, channel: c.channel, removed: !!c.removed, created: c.created }, members: mem.map(x => ({ handle: x.handle, uid: x.uid, role: x.role, rank: x.rank || null, banned: !!x.banned, at: x.at })), posts: posts.map(x => ({ id: x.id, handle: x.handle, text: String(x.text || '').slice(0, 200), created: x.created })) }); }
      if (!cm[2] && m === 'POST' && !('removed' in b) && ['name', 'about', 'rules', 'tag', 'avatar', 'banner', 'official'].some(k => k in b)) { // fix what a community shows: text, or clear a picture
        const set = [], args = [], bad = e => fail(400, e);
        if ('name' in b) { const v = clean(b.name, LIMITS.name); if (!v || v.length < 3) return bad('Give the community a name of 3 to ' + LIMITS.name + ' characters.'); set.push('name = ?'); args.push(v); }
        if ('about' in b) { const v = clean(b.about, LIMITS.about, true); if (v === null) return bad('The description can have up to ' + LIMITS.about + ' characters.'); set.push('about = ?'); args.push(v); }
        if ('rules' in b) { const v = clean(b.rules, LIMITS.rules, true); if (v === null) return bad('The rules can have up to ' + LIMITS.rules + ' characters.'); set.push('rules = ?'); args.push(v); }
        if ('tag' in b) { const v = b.tag ? tagOf(b.tag) : ''; if (b.tag && !v) return bad('A tag is letters and digits.'); set.push('tag = ?'); args.push(v || null); }
        if ('official' in b) { if (typeof b.official !== 'boolean') return bad('official must be true or false'); set.push('official = ?'); args.push(b.official ? 1 : 0); }
        for (const k of ['avatar', 'banner']) if (k in b) { if (b[k] !== null) return bad('An administrator can only clear a picture.'); set.push(k + ' = ?'); args.push(null); }
        await DB.prepare(`UPDATE communities SET ${set.join(', ')} WHERE id = ?`).bind(...args, c.id).run(); await audit(env, user, 'community.edit', c.slug, { fields: Object.keys(b).filter(k => ['name', 'about', 'rules', 'tag', 'avatar', 'banner', 'official'].includes(k)) }); return json({ ok: true }); }
      if (!cm[2] && m === 'POST') { const rm = b.removed !== false; await DB.prepare('UPDATE communities SET removed = ?, removed_by = ?, removed_note = ? WHERE id = ?').bind(rm ? 1 : 0, rm ? 'admin' : null, rm ? String(b.note || '').slice(0, 300) || null : null, c.id).run(); await audit(env, user, rm ? 'community.takedown' : 'community.restore', c.slug, { note: b.note || null }); return json({ ok: true, removed: rm }); }
      if (cm[2] === 'members' && cm[3] && m === 'POST' && 'role' in b) { if (b.role !== 'mod' && b.role !== 'member') return fail(400, 'role must be mod or member');
        const r = await DB.prepare("UPDATE community_members SET role = ? WHERE community = ? AND uid = ? AND role != 'owner' AND banned = 0").bind(b.role, c.id, cm[3]).run(); if (!r.meta.changes) return fail(404, 'Not a member who can be changed'); await audit(env, user, 'community.member.role', c.slug, { uid: cm[3], role: b.role }); return json({ ok: true, role: b.role }); }
      if (cm[2] === 'members' && cm[3] && m === 'POST') { const rk = typeof b.rank === 'string' ? b.rank.replace(/\s+/g, ' ').trim() : null; if (rk === null || !rankOk(rk)) return fail(400, 'A rank can have up to 24 characters.');
        const r = await DB.prepare('UPDATE community_members SET rank = ? WHERE community = ? AND uid = ?').bind(rk || null, c.id, cm[3]).run(); if (!r.meta.changes) return fail(404, 'Not a member'); await audit(env, user, 'community.member.rank', c.slug, { uid: cm[3], rank: rk || null }); return json({ ok: true, rank: rk || null }); }
      if (cm[2] === 'members' && cm[3] && m === 'DELETE') { await DB.prepare('DELETE FROM community_members WHERE community = ? AND uid = ? AND role != ?').bind(c.id, cm[3], 'owner').run(); await DB.prepare('UPDATE communities SET members = (SELECT COUNT(*) FROM community_members WHERE community = ?1 AND banned = 0) WHERE id = ?1').bind(c.id).run(); await audit(env, user, 'community.member.remove', c.slug, { uid: cm[3] }); return json({ ok: true }); }
      if (cm[2] === 'posts' && cm[3] && m === 'DELETE') { const r = await DB.prepare('UPDATE posts SET community = NULL WHERE id = ? AND community = ?').bind(cm[3], c.id).run(); if (!r.meta.changes) return fail(404, 'That post is not in this community'); await audit(env, user, 'community.post.remove', c.slug, { post: cm[3] }); return json({ ok: true }); }
    } }
  } catch (e) { if (/no such (table|column)/i.test(String(e && e.message))) return fail(500, 'Apply migration 036 (migrations-036-stream-tips.sql)'); throw e; }
  return null;
}
