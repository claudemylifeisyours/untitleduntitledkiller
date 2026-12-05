// Friends, mutes, search and "For you" (bh-social2) against the real worker: Miniflare, D1 and R2 in memory. Run: npm test
// Friends are mutual follows; search ranks people (exact handle, friends, following, followers) and finds posts; blocks hide
// both ways, private profiles keep their posts to approved followers, deleted posts are gone; For you pages stay stable.
import { Miniflare } from 'miniflare';
import { readFileSync } from 'node:fs';

const { privateKey } = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
const TOKEN_KEY = JSON.stringify(await crypto.subtle.exportKey('jwk', privateKey));
const mf = new Miniflare({ modules: true, modulesRoot: new URL('../../..', import.meta.url).pathname, modulesRules: [{ type: 'ESModule', include: ['**/*.js'] }], scriptPath: new URL('../src/index.js', import.meta.url).pathname,
  compatibilityDate: '2024-11-01', d1Databases: ['DB'], r2Buckets: ['FILES'], bindings: { TOKEN_KEY, DEV_AUTH: '1', FIREBASE_PROJECT: 'compass-b7b11', ADMIN_EMAILS: 'admin@example.com' } });
const db = await mf.getD1Database('DB');
for (const st of readFileSync(new URL('../schema.sql', import.meta.url), 'utf8').replace(/--.*$/gm, '').split(';').map(s => s.trim()).filter(Boolean)) await db.prepare(st).run();
await db.prepare("INSERT INTO settings (key, value) VALUES ('social', '{\"privateComments\":false,\"hideCounts\":false}')").run(); // this suite covers the open rules (admin: Friends & comments off); test/collab3.mjs covers the default private comments (C2)

let fails = 0; const ok = (name, v, info) => { console.log((v ? 'PASS ' : 'FAIL ') + name + (!v && info !== undefined ? '  ' + JSON.stringify(info).slice(0, 600) : '')); if (!v) fails++; };
const call = async (path, { as, body, method, ip } = {}) => { const r = await mf.dispatchFetch('http://x' + path, { method: method || (body ? 'POST' : 'GET'), headers: { ...(as ? { authorization: 'Bearer dev:' + as } : {}), 'content-type': 'application/json', ...(ip ? { 'cf-connecting-ip': ip } : {}) }, body: body ? JSON.stringify(body) : undefined }); let j = null; try { j = await r.json(); } catch (e) { } return { s: r.status, j }; };
const U = { ann: 'ua:a@x.com', ben: 'ub:b@x.com', cat: 'uc:c@x.com', dan: 'ud:d@x.com', eve: 'ue:e@x.com', fay: 'uf:f@x.com', gus: 'ug:g@x.com', bobby: 'uh:h@x.com', bobcat: 'ui:i@x.com' };
const UID = Object.fromEntries(Object.entries(U).map(([k, v]) => [k, v.split(':')[0]]));
for (const [h, as] of Object.entries(U)) await call('/v1/me/handle', { as, body: { handle: h } });
await call('/v1/me/profile', { as: U.ann, method: 'PUT', body: { name: 'Ann Archer' } });
await call('/v1/me/profile', { as: U.ben, method: 'PUT', body: { name: 'Bob Benton' } }); // the display name has "bob" in it
await call('/v1/me/profile', { as: U.cat, method: 'PUT', body: { name: 'Cat Power', artist: 'Bobsled' } });
await db.prepare("UPDATE profiles SET artist_on = 1 WHERE uid = 'uc'").run();
await call('/v1/me/profile', { as: U.dan, method: 'PUT', body: { name: 'Dan (private)', private: true } });
const follow = (a, h) => call('/v1/follow/' + h, { as: a, body: {} }), unfollow = (a, h) => call('/v1/follow/' + h, { as: a, method: 'DELETE' });
const post = async (as, text, extra = {}) => (await call('/v1/posts', { as, body: { text, ...extra } })).j.post;

/* ---------- friends ---------- */
let r = await follow(U.ann, 'ben');
ok('follow: one way is not friends', r.j.following === 'ok' && r.j.friend === false, r.j);
ok('profile: following, not a friend yet', (await call('/v1/u/ben', { as: U.ann })).j.profile.friend === false);
ok('profile: ben sees ann follows him (Follow back)', (p => p.followsYou === true && p.following === null && p.friend === false)((await call('/v1/u/ann', { as: U.ben })).j.profile));
r = await follow(U.ben, 'ann');
ok('follow back: now friends', r.j.following === 'ok' && r.j.friend === true, r.j);
{ const a = (await call('/v1/u/ben', { as: U.ann })).j.profile, b = (await call('/v1/u/ann', { as: U.ben })).j.profile;
  ok('profile: friend both ways, counted', a.friend === true && b.friend === true && a.counts.friends === 1 && b.counts.friends === 1, [a.counts, b.counts]); }
await follow(U.ann, 'cat'); await follow(U.cat, 'ann'); await follow(U.ann, 'eve'); await follow(U.eve, 'ben');
{ const L = (await call('/v1/u/ann/friends', { as: U.ben })).j.users.map(x => x.handle);
  ok('friends list: mutual follows only', L.length === 2 && L.includes('ben') && L.includes('cat') && !L.includes('eve'), L);
  const F = (await call('/v1/u/ann/following', { as: U.ann })).j.users;
  ok('following list: friend flags', F.find(x => x.handle === 'ben').friend === true && F.find(x => x.handle === 'eve').friend === false, F);
  const G = (await call('/v1/u/ben/followers', { as: U.ann })).j.users;
  ok('followers list: flags are about the viewer (ann follows eve, eve doesn\'t follow ann)', G.some(x => x.handle === 'eve' && x.followsYou === false && x.following === 'ok'), G); }
/* a private profile: the request, then approval makes friends */
await follow(U.dan, 'ann'); r = await follow(U.ann, 'dan');
ok('private: following a private profile is a request, not friends', r.j.following === 'pending' && r.j.friend === false, r.j);
ok('private: the friends list of a private profile is hidden from non-followers', (await call('/v1/u/dan/friends', { as: U.eve })).s === 403);
r = await call('/v1/me/requests/' + UID.ann, { as: U.dan, body: { action: 'approve' } });
ok('private: approving someone you follow makes friends', r.s === 200 && r.j.friend === true, r.j);
ok('private: now the friend sees the friends list', (await call('/v1/u/dan/friends', { as: U.ann })).j.users.some(x => x.handle === 'ann'));
r = await unfollow(U.ann, 'ben');
ok('unfollow: no longer friends', (await call('/v1/u/ben', { as: U.ann })).j.profile.friend === false && (await call('/v1/u/ann', { as: U.ben })).j.profile.counts.friends === 2 && (await call('/v1/u/ben', { as: U.ann })).j.profile.counts.friends === 0);
await follow(U.ann, 'ben');
/* blocks end friendship both ways */
await follow(U.gus, 'fay'); await follow(U.fay, 'gus'); await call('/v1/block/gus', { as: U.fay, body: {} });
ok('block: removes follows both ways (no longer friends)', (await call('/v1/u/fay/friends', { as: U.ann })).j.users.length === 0);
ok('block: the blocked one can\'t list the blocker\'s friends', (await call('/v1/u/fay/friends', { as: U.gus })).s === 404);

/* ---------- messages: friends skip Requests ---------- */
{ const { gate, friendsInbox } = await import('../src/messages.js'); const env = { DB: db };
  ok('messages: a friend lands in the inbox', await gate(env, UID.ben, UID.ann) === 'inbox');
  ok('messages: someone you don\'t follow lands in Requests', await gate(env, UID.eve, UID.cat) === 'request');
  await db.prepare("INSERT INTO msg_settings (uid, allow) VALUES ('uc', 'friends')").run();
  ok('messages: "friends only" lets friends in', await gate(env, UID.ann, UID.cat) === 'inbox');
  ok('messages: "friends only" turns others away', await gate(env, UID.eve, UID.cat) === null && await gate(env, UID.ben, UID.cat) === null);
  await db.prepare("UPDATE msg_settings SET allow = 'following' WHERE uid = 'uc'").run();
  ok('messages: the old follow rule still holds (they follow you: inbox)', await gate(env, UID.ann, UID.cat) === 'inbox' && await gate(env, UID.eve, UID.cat) === null);
  await db.prepare("UPDATE msg_settings SET allow = 'nobody' WHERE uid = 'uc'").run(); ok('messages: nobody means nobody, friends too', await gate(env, UID.ann, UID.cat) === null);
  await db.prepare("DELETE FROM msg_settings WHERE uid = 'uc'").run();
  ok('messages: blocks still win', await gate(env, UID.gus, UID.fay) === null);
  ok('settings: friends is a choice', (await call('/v1/msg/settings', { as: U.eve, method: 'PUT', body: { allow: 'friends' } })).j.allow === 'friends');
  await call('/v1/msg/settings', { as: U.eve, method: 'PUT', body: { allow: 'everyone' } });
  // a DM request from eve to bobby, then bobby follows eve back (eve follows bobby first): the request moves to the inbox
  const key = [UID.eve, UID.bobby].sort().join('|'); await db.batch([db.prepare("INSERT INTO chats (id, kind, created_by, created, dm_key, updated) VALUES ('chat_eb', 'dm', 'ue', 1, ?, 1)").bind(key),
    db.prepare("INSERT INTO chat_members (chat_id, uid, role, state, joined) VALUES ('chat_eb', 'ue', 'member', 'inbox', 1), ('chat_eb', 'uh', 'member', 'request', 1)")]);
  await follow(U.eve, 'bobby'); r = await follow(U.bobby, 'eve');
  ok('messages: following back (friends now) moves their DM request to the inbox', r.j.friend === true && (await db.prepare("SELECT state FROM chat_members WHERE chat_id = 'chat_eb' AND uid = 'uh'").first()).state === 'inbox');
  ok('messages: friendsInbox touches only that DM', await friendsInbox(env, UID.ann, UID.dan) === 0); }

/* ---------- mutes ---------- */
r = await call('/v1/mute/eve', { as: U.ann, body: {} });
ok('mute: ok', r.j.muted === true && (await call('/v1/u/eve', { as: U.ann })).j.profile.muted === true);
ok('mute: listed', (await call('/v1/me/mutes', { as: U.ann })).j.mutes.map(x => x.handle).join() === 'eve');
ok('mute: not yourself', (await call('/v1/mute/ann', { as: U.ann, body: {} })).s === 400);

/* ---------- posts to search and rank ---------- */
const now = Date.now(), ago = h => now - h * 3600e3;
const P = {};
P.benBeat = await post(U.ben, 'New beat tape: late nights in the studio');
P.catSong = await post(U.cat, 'Fresh from the booth');
await db.prepare("UPDATE posts SET song = ? WHERE id = ?").bind(JSON.stringify({ key: 'pub/songs/uc/000000000000000000000000.mp3', type: 'audio/mpeg', size: 9, title: 'Midnight Studio Session', duration: 120, cover: null, theme: { kind: 'current' } }), P.catSong.id).run();
P.danSecret = await post(U.dan, 'private studio notes');
P.eveMuted = await post(U.eve, 'studio vibes from eve');
P.gusBlocked = await post(U.gus, 'studio from gus');
P.fayStudio = await post(U.fay, 'studio day with fay');
P.annOwn = await post(U.ann, 'my own studio post');
P.gone = await post(U.ben, 'studio post that gets deleted');
await call('/v1/posts/' + P.gone.id, { as: U.ben, method: 'DELETE' });
P.reply = await post(U.cat, 'studio reply', { reply_to: P.benBeat.id });
P.wild = await post(U.bobcat, '100% studio_time');

/* ---------- search: people ---------- */
const S = async (q, as, type = 'all', cursor) => (await call(`/v1/search?q=${encodeURIComponent(q)}&type=${type}${cursor ? '&cursor=' + encodeURIComponent(cursor) : ''}`, { as })).j;
await follow(U.ann, 'bobcat');
{ const R = await S('bob', U.ann, 'users'), L = R.users.map(x => x.handle);
  // bob: nobody has the exact handle; ben (name "Bob Benton") is a friend, cat (artist "Bobsled") a friend, bobcat followed, bobby not
  ok('search people: friends first, then following, then the rest', L.join() === 'ben,cat,bobcat,bobby', L);
  ok('search people: by display name and artist name', L.includes('ben') && L.includes('cat'));
  ok('search people: cards say friend / following', R.users[0].friend === true && R.users[2].following === 'ok' && R.users[2].friend === false && R.users[0].followers >= 1, R.users); }
{ const L = (await S('@bobby', U.ann, 'users')).users.map(x => x.handle);
  ok('search people: the exact @handle comes first', L[0] === 'bobby' && !L.includes('ben'), L); }
ok('search people: blocked both ways', !(await S('gus', U.fay, 'users')).users.length && !(await S('fay', U.gus, 'users')).users.length && (await S('fay', U.ann, 'users')).users.length === 1);
ok('search people: a private profile\'s card can be found', (u => u && u.private === true)((await S('dan', U.eve, 'users')).users[0]));
ok('search people: signed out works', (await S('bobby', null, 'users')).users[0].handle === 'bobby');
ok('search people: one letter matches the start of names only', (await S('b', U.ann, 'users')).users.every(x => /^b/i.test(x.handle) || /^b/i.test(x.name) || /^b/i.test(x.artist)));
/* paging people: 25 more */
{ const st = []; for (let i = 0; i < 25; i++) st.push(db.prepare("INSERT INTO profiles (uid, handle, name, joined) VALUES (?, ?, 'Zed', 1)").bind('z' + i, 'zed' + String(i).padStart(2, '0'))); await db.batch(st);
  const p1 = await S('zed', U.ann, 'users'), p2 = await S('zed', U.ann, 'users', p1.next);
  ok('search people: pages of 20', p1.users.length === 20 && p1.next === 'u20' && p2.users.length === 5 && p2.next === null && new Set([...p1.users, ...p2.users].map(x => x.handle)).size === 25, [p1.next, p2.next]);
  const all = await S('zed', U.ann);
  ok('search all: the first 5 people, with moreUsers', all.users.length === 5 && all.moreUsers === true); }

/* ---------- search: posts ---------- */
{ const L = (await S('studio', U.ann, 'posts')).posts.map(x => x.id);
  ok('search posts: by text and song title', L.includes(P.benBeat.id) && L.includes(P.catSong.id) && L.includes(P.fayStudio.id) && L.includes(P.annOwn.id), L);
  ok('search posts: song title alone matches', (await S('midnight', U.ann, 'posts')).posts.map(x => x.id).join() === P.catSong.id);
  ok('search posts: replies are found too', L.includes(P.reply.id));
  ok('search posts: deleted posts are gone', !L.includes(P.gone.id));
  ok('search posts: muted people are left out', !L.includes(P.eveMuted.id) && (await S('studio', U.ben, 'posts')).posts.some(x => x.id === P.eveMuted.id));
  ok('search posts: a private profile\'s posts reach approved followers only', L.includes(P.danSecret.id) && !(await S('studio', U.ben, 'posts')).posts.some(x => x.id === P.danSecret.id) && !(await S('studio', null, 'posts')).posts.some(x => x.id === P.danSecret.id));
  ok('search posts: blocks hide both ways', !(await S('studio', U.fay, 'posts')).posts.some(x => x.id === P.gusBlocked.id) && !(await S('studio', U.gus, 'posts')).posts.some(x => x.id === P.fayStudio.id));
  ok('search posts: newest first', (await S('studio', U.ann, 'posts')).posts.every((x, i, a) => !i || a[i - 1].created >= x.created));
  ok('search posts: % and _ are literal', (await S('100%', U.ann, 'posts')).posts.map(x => x.id).join() === P.wild.id && (await S('studio_', U.ann, 'posts')).posts.map(x => x.id).join() === P.wild.id);
  ok('search posts: two letters at least', (await S('s', U.ann, 'posts')).posts.length === 0); }
{ const st = []; for (let i = 0; i < 25; i++) st.push(db.prepare("INSERT INTO posts (id, uid, text, created) VALUES (?, 'ub', 'pagetest number', ?)").bind('pagetest' + String(i).padStart(8, '0'), now - 1000 * i)); await db.batch(st);
  const p1 = await S('pagetest', U.ann, 'posts'), p2 = await S('pagetest', U.ann, 'posts', p1.next);
  ok('search posts: pages with a cursor, no repeats', p1.posts.length === 20 && !!p1.next && p2.posts.length === 5 && !p2.next && new Set([...p1.posts, ...p2.posts].map(x => x.id)).size === 25);
  const a2 = await S('pagetest', U.ann, 'all', p1.next); ok('search all: the next page has posts only', a2.users.length === 0 && a2.posts.length === 5);
  await db.prepare("DELETE FROM posts WHERE id LIKE 'pagetest%'").run(); }
ok('search: bad type, too long', (await call('/v1/search?q=x&type=nope', { as: U.ann })).s === 400 && (await call('/v1/search?q=' + 'x'.repeat(61), { as: U.ann })).s === 400);
ok('search: empty query is empty', (j => j.users.length === 0 && j.posts.length === 0)((await S('   ', U.ann))));
{ let limited = false; for (let i = 0; i < 245 && !limited; i++) /* a fixed one-minute window: 245 tries always fill one */ limited = (await call('/v1/search?q=zz', { ip: '203.0.113.9' })).s === 429;
  ok('search: rate limited (signed out, per address)', limited); }

/* ---------- feed tabs ---------- */
{ const fol = (await call('/v1/feed?tab=following', { as: U.ann })).j, old = (await call('/v1/feed', { as: U.ann })).j;
  ok('following: newest first, own posts, not muted eve', fol.tab === 'following' && fol.posts.some(x => x.id === P.annOwn.id) && !fol.posts.some(x => x.id === P.eveMuted.id) && fol.posts.every((x, i, a) => !i || a[i - 1].created >= x.created), fol.posts.map(x => x.author.handle));
  ok('following: no tab is Following (older apps)', JSON.stringify(old.posts.map(x => x.id)) === JSON.stringify(fol.posts.map(x => x.id)));
  const fr = (await call('/v1/feed?tab=friends', { as: U.ann })).j.posts.map(x => x.author.handle);
  ok('friends filter: friends only (ben, cat, dan), not ann herself or bobcat', fr.length > 0 && fr.every(h => ['ben', 'cat', 'dan'].includes(h)) && fr.includes('dan'), fr);
  ok('feed: an unknown tab is refused', (await call('/v1/feed?tab=popular', { as: U.ann })).s === 400); }

/* ---------- For you ---------- */
// more people and engagement: hal and ivy are out of ann's network; ben (friend) likes ivy's post; hal's is popular overall
const X = { hal: 'uj:j@x.com', ivy: 'uk:k@x.com', jo: 'ul:l@x.com', priv: 'um:m@x.com' };
for (const [h, as] of Object.entries(X)) await call('/v1/me/handle', { as, body: { handle: h } });
await call('/v1/me/profile', { as: X.priv, method: 'PUT', body: { private: true } });
P.ivy = await post(X.ivy, 'ivy out of network, liked by ben'); await call('/v1/posts/' + P.ivy.id + '/like', { as: U.ben, body: {} });
P.hal = await post(X.hal, 'hal popular overall');
for (const who of [U.cat, U.ben, X.jo, U.bobby, U.bobcat]) await call('/v1/posts/' + P.hal.id + '/like', { as: who, body: {} });
await post(U.cat, 'reply to hal', { reply_to: P.hal.id });
P.priv = await post(X.priv, 'private and popular'); await db.prepare('UPDATE posts SET likes = 999 WHERE id = ?').bind(P.priv.id).run();
for (let i = 0; i < 5; i++) await post(U.ann, 'ann own ' + i);
await call('/v1/block/jo', { as: U.ann, body: {} }); P.jo = await post(X.jo, 'jo is blocked by ann'); await db.prepare('UPDATE posts SET likes = 500 WHERE id = ?').bind(P.jo.id).run();
await db.prepare("INSERT INTO posts (id, uid, text, created) VALUES ('oldpost000000001', 'ub', 'too old for For you', ?)").bind(now - 9 * 864e5).run();
const fy = async (cursor, as = U.ann) => (await call('/v1/feed?tab=foryou' + (cursor ? '&cursor=' + encodeURIComponent(cursor) : ''), { as })).j;
{ const F = await fy(), ids = F.posts.map(x => x.id), hs = F.posts.map(x => x.author.handle);
  ok('for you: a ranked page', F.tab === 'foryou' && F.posts.length > 5 && typeof F.moment === 'number', F);
  ok('for you: in-network (friends, following) and out-of-network (liked by a friend, popular)', hs.includes('ben') && hs.includes('cat') && ids.includes(P.ivy.id) && ids.includes(P.hal.id), hs);
  ok('for you: out-of-network posts are marked suggested', F.posts.find(x => x.id === P.ivy.id).suggested === true && !F.posts.find(x => x.author.handle === 'ben').suggested);
  ok('for you: blocked and muted people never show', !hs.includes('jo') && !hs.includes('eve'), hs);
  ok('for you: a private profile you don\'t follow never shows, however popular', !ids.includes(P.priv.id));
  ok('for you: a private friend\'s posts do', ids.includes(P.danSecret.id));
  ok('for you: only the first few of your own posts', hs.filter(h => h === 'ann').length <= 2 && hs.includes('ann'), hs);
  ok('for you: no replies, nothing deleted, nothing older than a week', !ids.includes(P.reply.id) && !ids.includes(P.gone.id) && !ids.includes('oldpost000000001'));
  let worst = 1, run = 1; for (let i = 1; i < hs.length; i++) { run = hs[i] === hs[i - 1] ? run + 1 : 1; worst = Math.max(worst, run); }
  ok('for you: no author more than twice in a row', worst <= 2, hs);
  ok('for you: no duplicates', new Set(ids).size === ids.length);
  ok('for you: the same moment ranks the same way', JSON.stringify((await fy('' + F.moment + '.0')).posts.map(x => x.id)) === JSON.stringify(ids)); }
/* paging: 30 posts from friends; likes arriving between pages don't reshuffle (the cursor keeps the moment) */
{ const st = []; for (let i = 0; i < 30; i++) st.push(db.prepare("INSERT INTO posts (id, uid, text, created) VALUES (?, ?, 'paging', ?)").bind('fypage' + String(i).padStart(10, '0'), i % 2 ? 'ub' : 'uc', now - 60e3 * (i + 1))); await db.batch(st);
  const p1 = await fy(); const later = p1.posts[p1.posts.length - 1];
  await call('/v1/posts/' + 'fypage0000000029' + '/like', { as: U.cat, body: {} }); await call('/v1/posts/fypage0000000029/like', { as: U.bobby, body: {} });
  const fresh = await post(U.ben, 'posted between pages');
  const p2 = await fy(p1.next), p3 = p2.next ? await fy(p2.next) : { posts: [] };
  const all = [...p1.posts, ...p2.posts, ...p3.posts].map(x => x.id);
  ok('for you: pages of 20 with a cursor', p1.posts.length === 20 && /^\d{13}\.20$/.test(p1.next || ''), p1.next);
  ok('for you: no repeats across pages', new Set(all).size === all.length, all.length);
  ok('for you: a post made after page 1 waits for a refresh', !all.includes(fresh.id) && (await fy()).posts.some(x => x.id === fresh.id));
  ok('for you: page 2 is what page 1\'s ranking said', JSON.stringify(p2.posts.map(x => x.id)) === JSON.stringify((await fy('' + p1.moment + '.20')).posts.map(x => x.id)));
  ok('for you: an old or broken cursor starts again', (j => j.restarted === true && j.posts.length > 0)(await fy('1.20')));
  await db.prepare("DELETE FROM posts WHERE id LIKE 'fypage%'").run(); }
ok('for you: nobody followed yet: popular public posts', (j => j.posts.length > 0 && j.posts.every(x => x.suggested || x.author.handle === 'gus'))(await fy(null, 'unew:n@x.com').then(async j => { await call('/v1/me/handle', { as: 'unew:n@x.com', body: { handle: 'newbie' } }); return fy(null, 'unew:n@x.com'); })));
ok('for you: signed out is refused', (await call('/v1/feed?tab=foryou')).s === 401);
/* delete a post that was ranked: it's gone from the next page */
{ const p1 = await fy(); const victim = p1.posts.find(x => x.author.handle === 'cat'); await call('/v1/posts/' + victim.id, { as: U.cat, method: 'DELETE' });
  ok('for you: a deleted post is gone', !(await fy('' + p1.moment + '.0')).posts.some(x => x.id === victim.id)); }
/* blocking after ranking: hidden at once */
{ await call('/v1/block/hal', { as: U.ann, body: {} }); ok('for you: a block takes effect at once (and the other way round)', !(await fy()).posts.some(x => x.author.handle === 'hal') && !(await fy(null, X.hal)).posts.some(x => x.author.handle === 'ann')); }

console.log(fails ? fails + ' FAILED' : 'all passed'); process.exit(fails ? 1 : 0);
