// The X side of the feed (bh-social-x, migration 025) against the real worker: Miniflare, D1 and R2 in memory. Run: npm test
// Reposts, quotes, bookmarks, polls, mentions, hashtags and Trending, threads, the pinned post, editing, link previews (with an
// SSRF-safe fetch; outbound requests go to a fake internet below, DNS over HTTPS included), view counts and profile tabs; blocks,
// mutes, private profiles and deleted posts; rate limits.
import { Miniflare } from 'miniflare';
import { readFileSync } from 'node:fs';
import { deflateSync, crc32 } from 'node:zlib';

/* ---------- a fake internet: DNS over HTTPS and a few sites ---------- */
const DNS = { 'news.example.org': ['93.184.216.34'], 'img.example.org': ['93.184.216.35'], 'redir.example.org': ['93.184.216.36'], 'rebind.example.org': ['10.0.0.5'], 'v6local.example.org': ['fd00::1'],
  'mapped.example.org': ['::ffff:127.0.0.1'], 'slow.example.org': ['93.184.216.37'], 'big.example.org': ['93.184.216.38'], 'nometa.example.org': ['93.184.216.39'], 'hop.example.org': ['93.184.216.40'] };
const png = (w, h) => { const raw = Buffer.alloc((w * 3 + 1) * h), chunk = (t, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]), c = Buffer.alloc(4); c.writeUInt32BE(crc32(td)); return Buffer.concat([l, td, c]); };
  const ih = Buffer.alloc(13); ih.writeUInt32BE(w, 0); ih.writeUInt32BE(h, 4); ih[8] = 8; ih[9] = 2; return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ih), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]); };
const asked = [];
async function outbound(req) {
  const u = new URL(req.url); asked.push(u.href);
  if (u.hostname === 'cloudflare-dns.com') { const name = u.searchParams.get('name'), type = u.searchParams.get('type'), ips = (DNS[name] || []).filter(ip => (type === 'AAAA') === ip.includes(':'));
    return new Response(JSON.stringify({ Status: ips.length || DNS[name] ? 0 : 3, Answer: ips.map(data => ({ name, type: type === 'AAAA' ? 28 : 1, data })) }), { headers: { 'content-type': 'application/dns-json' } }); }
  const html = b => new Response(b, { headers: { 'content-type': 'text/html; charset=utf-8' } });
  if (u.hostname === 'news.example.org') return html(`<!doctype html><html><head><title>Fallback title</title><meta property="og:title" content="Big &amp; loud: the new record"><meta property="og:description" content="Ten songs, recorded live in one night."><meta property="og:site_name" content="Example News"><meta property="og:image" content="https://img.example.org/cover.png"></head><body>hi</body></html>`);
  if (u.hostname === 'img.example.org') return new Response(png(120, 63), { headers: { 'content-type': 'image/png' } });
  if (u.hostname === 'redir.example.org') return new Response(null, { status: 302, headers: { location: 'https://127.0.0.1/admin' } });
  if (u.hostname === 'hop.example.org') return new Response(null, { status: 301, headers: { location: 'https://news.example.org/story' } });
  if (u.hostname === 'slow.example.org') { await new Promise(r => setTimeout(r, 6000)); return html('<title>late</title>'); }
  if (u.hostname === 'big.example.org') return html('<head><meta property="og:title" content="Big page"></head>' + 'x'.repeat(2 * 1024 * 1024));
  if (u.hostname === 'nometa.example.org') return html('<p>nothing here</p>');
  return new Response('no', { status: 404 });
}

const { privateKey } = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
const TOKEN_KEY = JSON.stringify(await crypto.subtle.exportKey('jwk', privateKey));
const mf = new Miniflare({ modules: true, modulesRoot: new URL('../../..', import.meta.url).pathname, modulesRules: [{ type: 'ESModule', include: ['**/*.js'] }], scriptPath: new URL('../src/index.js', import.meta.url).pathname,
  compatibilityDate: '2024-11-01', d1Databases: ['DB'], r2Buckets: ['FILES'], outboundService: outbound, bindings: { TOKEN_KEY, DEV_AUTH: '1', FIREBASE_PROJECT: 'compass-b7b11', ADMIN_EMAILS: 'admin@example.com' } });
const db = await mf.getD1Database('DB');
for (const st of readFileSync(new URL('../schema.sql', import.meta.url), 'utf8').replace(/--.*$/gm, '').split(';').map(s => s.trim()).filter(Boolean)) await db.prepare(st).run();
await db.prepare("INSERT INTO settings (key, value) VALUES ('social', '{\"privateComments\":false,\"hideCounts\":false}')").run(); // this suite covers the open rules (admin: Friends & comments off); test/collab3.mjs covers the default private comments (C2)

let fails = 0, passes = 0; const ok = (name, v, info) => { console.log((v ? 'PASS ' : 'FAIL ') + name + (!v && info !== undefined ? '  ' + JSON.stringify(info).slice(0, 700) : '')); if (!v) fails++; else passes++; };
const call = async (path, { as, body, method } = {}) => { const r = await mf.dispatchFetch('http://x' + path, { method: method || (body ? 'POST' : 'GET'), headers: { ...(as ? { authorization: 'Bearer dev:' + as } : {}), 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }); let j = null; try { j = await r.json(); } catch (e) { } return { s: r.status, j }; };
const U = { ann: 'ua:a@x.com', ben: 'ub:b@x.com', cat: 'uc:c@x.com', dan: 'ud:d@x.com', eve: 'ue:e@x.com', fay: 'uf:f@x.com', gus: 'ug:g@x.com' };
for (const [h, as] of Object.entries(U)) await call('/v1/me/handle', { as, body: { handle: h } });
await call('/v1/me/profile', { as: U.ann, method: 'PUT', body: { name: 'Ann Archer' } });
await call('/v1/me/profile', { as: U.dan, method: 'PUT', body: { name: 'Dan', private: true } });
await db.prepare("UPDATE profiles SET artist_on = 1, artist = 'Cat Sound' WHERE uid = 'uc'").run();
const follow = (a, h) => call('/v1/follow/' + h, { as: a, body: {} });
const post = async (as, text, extra = {}) => { await db.prepare("DELETE FROM msg_rate WHERE k LIKE '%:post' OR k LIKE '%:postDay'").run(); /* this test posts a lot; the posting limit has its own test below */ const r = await call('/v1/posts', { as, body: { text, ...extra } }); if (r.s !== 200) console.log('post failed', r); return r.j.post; };
const feed = async (as, tab = 'following', cursor) => (await call('/v1/feed?tab=' + tab + (cursor ? '&cursor=' + encodeURIComponent(cursor) : ''), { as })).j;
const get = async (id, as) => (await call('/v1/posts/' + id, { as })).j;
const notifs = async as => (await call('/v1/notifications', { as })).j.items;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const saturate = async (key, ms, max) => { const win = Math.floor(Date.now() / ms) * ms; await db.prepare('INSERT INTO msg_rate (k, win, n) VALUES (?, ?, ?) ON CONFLICT(k, win) DO UPDATE SET n = ?3').bind(key, win, max).run(); };
const unsaturate = key => db.prepare('DELETE FROM msg_rate WHERE k = ?').bind(key).run();

await follow(U.ann, 'ben'); await follow(U.ann, 'cat'); await follow(U.ben, 'ann'); await follow(U.eve, 'ann');

/* ---------- reposts ---------- */
const cp = await post(U.cat, 'cat original post');
let r = await call('/v1/posts/' + cp.id + '/repost', { as: U.ben, body: {} });
ok('repost: done, counted', r.s === 200 && r.j.reposted === true && r.j.reposts === 1, r.j);
ok('repost: twice is still one', (await call('/v1/posts/' + cp.id + '/repost', { as: U.ben, body: {} })).j.reposts === 1);
{ const F = await feed(U.eve); /* eve follows ann only */ ok('repost: not in the feed of someone who follows neither', !F.posts.some(p => p.id === cp.id)); }
await follow(U.fay, 'ben');
{ const F = await feed(U.fay), p = F.posts.find(x => x.id === cp.id);
  ok('repost: shows in a follower\'s feed with "<name> reposted"', !!p && p.repost && p.repost.by.handle === 'ben' && p.reposts === 1, p); }
{ const F = await feed(U.ann), ps = F.posts.filter(x => x.id === cp.id);
  ok('repost: a post you see anyway shows once, at the repost', ps.length === 1 && ps[0].repost && ps[0].repost.by.handle === 'ben' && F.posts[0].id === cp.id, F.posts.map(p => [p.id, p.repost && p.repost.by.handle])); }
ok('repost: the reposter sees it reposted', (await get(cp.id, U.ben)).post.reposted === true && (await get(cp.id, U.ann)).post.reposted === false);
ok('repost: notification for the author', (await notifs(U.cat)).some(x => x.kind === 'repost' && x.who.handle === 'ben' && x.post.id === cp.id));
ok('repost: on the reposter\'s profile (Posts tab)', (await call('/v1/u/ben/posts', { as: U.fay })).j.posts.some(p => p.id === cp.id && p.repost && p.repost.by.handle === 'ben'));
const dp = await post(U.dan, 'dan private post'); await follow(U.ann, 'dan'); await call('/v1/me/requests/ua', { as: U.dan, body: { action: 'approve' } });
r = await call('/v1/posts/' + dp.id + '/repost', { as: U.ann, body: {} });
ok('repost: a private profile\'s post can\'t be reposted (even by an approved follower)', r.s === 403 && r.j.code === 'private', r);
ok('repost: a post you can\'t see is "no such post"', (await call('/v1/posts/' + dp.id + '/repost', { as: U.eve, body: {} })).s === 404);
ok('repost: signed out is refused', (await call('/v1/posts/' + cp.id + '/repost', { body: {} })).s === 401);
r = await call('/v1/posts/' + cp.id + '/repost', { as: U.ben, method: 'DELETE' });
ok('repost: undo', r.j.reposted === false && r.j.reposts === 0 && !(await feed(U.fay)).posts.some(p => p.id === cp.id));
ok('repost: undo again changes nothing', (await call('/v1/posts/' + cp.id + '/repost', { as: U.ben, method: 'DELETE' })).j.reposts === 0);
await call('/v1/posts/' + cp.id + '/repost', { as: U.ben, body: {} });
/* mutes and blocks */
await call('/v1/mute/ben', { as: U.fay, body: {} });
ok('repost: muting the reposter hides their reposts', !(await feed(U.fay)).posts.some(p => p.id === cp.id));
await call('/v1/mute/ben', { as: U.fay, method: 'DELETE' }); await call('/v1/mute/cat', { as: U.fay, body: {} });
ok('repost: muting the author hides reposts of their posts', !(await feed(U.fay)).posts.some(p => p.id === cp.id));
await call('/v1/mute/cat', { as: U.fay, method: 'DELETE' }); await call('/v1/block/cat', { as: U.fay, body: {} });
ok('repost: a block with the author hides reposts of their posts', !(await feed(U.fay)).posts.some(p => p.id === cp.id) && (await call('/v1/posts/' + cp.id + '/repost', { as: U.fay, body: {} })).s === 404);
await call('/v1/block/cat', { as: U.fay, method: 'DELETE' });

/* ---------- quote posts ---------- */
const q1 = await post(U.ben, 'so true', { quote: cp.id });
ok('quote: embeds the original', q1.quote && q1.quote.id === cp.id && q1.quote.text === 'cat original post' && q1.quote.author.handle === 'cat', q1);
ok('quote: counted on the original', (await get(cp.id, U.ann)).post.quotes === 1);
ok('quote: notification for the author, with the quote', (await notifs(U.cat)).some(x => x.kind === 'quote' && x.who.handle === 'ben' && x.reply.id === q1.id && x.post.id === cp.id));
ok('quote: needs words of its own', (await call('/v1/posts', { as: U.ben, body: { text: '', quote: cp.id } })).s === 400);
ok('quote: a private profile\'s post can\'t be quoted', (await call('/v1/posts', { as: U.ann, body: { text: 'look', quote: dp.id } })).j.code === 'private');
ok('quote: a post you can\'t see is gone', (await call('/v1/posts', { as: U.eve, body: { text: 'look', quote: dp.id } })).s === 404);
ok('quote: your own private post can be quoted by you', (await call('/v1/posts', { as: U.dan, body: { text: 'me again', quote: dp.id } })).s === 200);
await call('/v1/block/ben', { as: U.gus, body: {} });
{ const qq = await post(U.ann, 'quoting ben', { quote: q1.id });
  ok('quote: a quote of a quote embeds one level', qq.quote.id === q1.id && qq.quote.quote && qq.quote.quote.nested === true && !qq.quote.quote.text, qq.quote);
  await follow(U.gus, 'ann');
  ok('quote: across a block the embedded post is unavailable', (await get(qq.id, U.gus)).post.quote.unavailable === true); }
const cp2 = await post(U.cat, 'cat will delete this'); const q2 = await post(U.ann, 'quoting the doomed', { quote: cp2.id });
await call('/v1/posts/' + cp2.id, { as: U.cat, method: 'DELETE' });
ok('quote: a deleted original shows as unavailable', (await get(q2.id, U.ben)).post.quote.unavailable === true);

/* ---------- bookmarks ---------- */
r = await call('/v1/posts/' + cp.id + '/bookmark', { as: U.ann, body: {} });
ok('bookmark: saved', r.j.bookmarked === true && (await get(cp.id, U.ann)).post.bookmarked === true);
ok('bookmark: private (others don\'t see it, no count anywhere)', (await get(cp.id, U.cat)).post.bookmarked === false && !('bookmarks' in (await get(cp.id, U.cat)).post));
await call('/v1/posts/' + q1.id + '/bookmark', { as: U.ann, body: {} });
{ const B = (await call('/v1/me/bookmarks', { as: U.ann })).j; ok('bookmark: the list, newest first', B.posts.map(p => p.id).join() === [q1.id, cp.id].join(), B); }
ok('bookmark: someone else\'s list is their own', (await call('/v1/me/bookmarks', { as: U.ben })).j.posts.length === 0);
ok('bookmark: a post you can\'t see can\'t be saved', (await call('/v1/posts/' + dp.id + '/bookmark', { as: U.eve, body: {} })).s === 404);
await call('/v1/posts/' + dp.id + '/bookmark', { as: U.ann, body: {} }); await call('/v1/me/requests/ua', { as: U.dan, body: { action: 'deny' } });
await call('/v1/follow/dan', { as: U.ann, method: 'DELETE' });
ok('bookmark: a private post you can\'t see any more drops out of the list', !(await call('/v1/me/bookmarks', { as: U.ann })).j.posts.some(p => p.id === dp.id));
{ const cp3 = await post(U.cat, 'bookmark then delete'); await call('/v1/posts/' + cp3.id + '/bookmark', { as: U.ann, body: {} }); await call('/v1/posts/' + cp3.id, { as: U.cat, method: 'DELETE' });
  ok('bookmark: a deleted post is gone from the list and the table', !(await call('/v1/me/bookmarks', { as: U.ann })).j.posts.some(p => p.id === cp3.id) && !(await db.prepare('SELECT 1 x FROM bookmarks WHERE post = ?').bind(cp3.id).first())); }
r = await call('/v1/posts/' + cp.id + '/bookmark', { as: U.ann, method: 'DELETE' }); ok('bookmark: removed', r.j.bookmarked === false && (await call('/v1/me/bookmarks', { as: U.ann })).j.posts.length === 1);
ok('bookmark: signed out is refused', (await call('/v1/me/bookmarks')).s === 401);

/* ---------- polls ---------- */
const pl = await post(U.ann, 'Best format?', { poll: { options: ['Vinyl', 'CD', 'Tape'], hours: 24 } });
ok('poll: made', pl.poll && pl.poll.options.length === 3 && pl.poll.closed === false && Math.abs(pl.poll.ends - Date.now() - 864e5) < 60e3, pl.poll);
ok('poll: the author sees counts, nobody voted yet', pl.poll.results === true && pl.poll.total === 0);
{ const p = (await get(pl.id, U.ben)).post.poll; ok('poll: before voting, no counts (only the total)', p.results === false && p.options.every(o => !('votes' in o)) && p.total === 0 && p.voted === null, p); }
r = await call('/v1/posts/' + pl.id + '/vote', { as: U.ben, body: { choice: 1 } });
ok('poll: vote, then the results show', r.s === 200 && r.j.poll.voted === 1 && r.j.poll.results && r.j.poll.options[1].votes === 1 && r.j.poll.total === 1, r.j);
r = await call('/v1/posts/' + pl.id + '/vote', { as: U.ben, body: { choice: 0 } });
ok('poll: one vote per account', r.s === 409 && r.j.code === 'voted' && r.j.poll.options[0].votes === 0);
await call('/v1/posts/' + pl.id + '/vote', { as: U.cat, body: { choice: 1 } }); await call('/v1/posts/' + pl.id + '/vote', { as: U.eve, body: { choice: 0 } });
{ const p = (await get(pl.id, U.fay)).post.poll; ok('poll: the total counts for everyone, results hidden until they vote', p.total === 3 && !p.results, p); }
ok('poll: the author can\'t vote', (await call('/v1/posts/' + pl.id + '/vote', { as: U.ann, body: { choice: 0 } })).s === 403);
ok('poll: a choice that isn\'t there', (await call('/v1/posts/' + pl.id + '/vote', { as: U.fay, body: { choice: 3 } })).s === 400 && (await call('/v1/posts/' + pl.id + '/vote', { as: U.fay, body: { choice: '1' } })).s === 400);
for (const [bad, why] of [[{ options: ['one'], hours: 1 }, 'one choice'], [{ options: ['a', 'b', 'c', 'd', 'e'], hours: 1 }, 'five'], [{ options: ['a', 'A'], hours: 1 }, 'the same twice'], [{ options: ['a', 'x'.repeat(26)], hours: 1 }, '26 characters'], [{ options: ['a', 'b'], hours: 0 }, '0 hours'], [{ options: ['a', 'b'], hours: 169 }, 'over 7 days'], [{ options: ['a', ''], hours: 2 }, 'an empty choice']])
  ok('poll: refused with ' + why, (await call('/v1/posts', { as: U.ann, body: { text: 'q?', poll: bad } })).j.field === 'poll');
ok('poll: 7 days and 4 choices are fine', (await call('/v1/posts', { as: U.ann, body: { text: 'q?', poll: { options: ['a', 'b', 'c', 'd'], hours: 168 } } })).s === 200);
ok('poll: not with pictures', (await call('/v1/posts', { as: U.ann, body: { text: 'q?', poll: { options: ['a', 'b'], hours: 1 }, media: [{ data: 'data:image/png;base64,' + png(4, 4).toString('base64') }] } })).j.field === 'poll');
ok('poll: needs a question', (await call('/v1/posts', { as: U.ann, body: { text: '', poll: { options: ['a', 'b'], hours: 1 } } })).s === 400);
await db.prepare("UPDATE posts SET poll = json_set(poll, '$.ends', ?) WHERE id = ?").bind(Date.now() - 1000, pl.id).run();
{ const p = (await get(pl.id, U.fay)).post.poll; ok('poll: when it ends, everyone sees the results', p.closed && p.results && p.options[1].votes === 2 && p.options[0].votes === 1, p); }
ok('poll: no votes after the end', (await call('/v1/posts/' + pl.id + '/vote', { as: U.fay, body: { choice: 0 } })).j.code === 'closed');
{ const dpl = await post(U.dan, 'private poll', { poll: { options: ['x', 'y'], hours: 2 } }); ok('poll: a private profile\'s poll: no vote from people who can\'t see it', (await call('/v1/posts/' + dpl.id + '/vote', { as: U.eve, body: { choice: 0 } })).s === 404);
  await call('/v1/block/ann', { as: U.gus, body: {} }); }
ok('poll: no vote across a block', (await call('/v1/posts/' + (await post(U.ann, 'poll 2', { poll: { options: ['x', 'y'], hours: 2 } })).id + '/vote', { as: U.gus, body: { choice: 0 } })).s === 404);

/* ---------- mentions and hashtags ---------- */
const { tagsOf, mentionsOf, tagQuery } = await import('../src/feed2.js');
ok('tags: found, lower case, once each, letters needed', JSON.stringify(tagsOf('New #Vinyl day #vinyl #2024 #lo_fi #Música a#b https://x.com/#frag (#Live)')) === JSON.stringify(['vinyl', 'lo_fi', 'música', 'live']), tagsOf('New #Vinyl day #vinyl #2024 #lo_fi #Música a#b https://x.com/#frag (#Live)'));
ok('mentions: after a space or bracket, not in emails', JSON.stringify(mentionsOf('hey @Ben and (@cat) mail a@b.com @ben')) === JSON.stringify(['ben', 'cat']));
ok('tag search: "#tag" only', tagQuery('#Vinyl') === 'vinyl' && tagQuery('vinyl') === null && tagQuery('#12') === null && tagQuery('#a b') === null);
const mp = await post(U.ann, 'Shout out to @cat and @ben. Also @nobody_here #NewMusic');
{ const N = await notifs(U.cat); ok('mention: notifies the person', N.some(x => x.kind === 'mention' && x.who.handle === 'ann' && x.post.id === mp.id), N.map(x => x.kind)); }
ok('mention: ben too (a trailing full stop is not part of the handle)', (await notifs(U.ben)).some(x => x.kind === 'mention' && x.post.id === mp.id));
ok('mention: stored for real profiles only', (await db.prepare('SELECT COUNT(*) n FROM post_mentions WHERE post = ?').bind(mp.id).first()).n === 2);
await call('/v1/mute/ann', { as: U.cat, body: {} });
ok('mention: none from someone you muted', !(await notifs(U.cat)).some(x => x.kind === 'mention'));
await call('/v1/mute/ann', { as: U.cat, method: 'DELETE' });
{ await post(U.ann, 'hey @gus'); ok('mention: none across a block', !(await notifs(U.gus)).some(x => x.kind === 'mention')); }
{ await post(U.dan, 'secret hello @eve'); ok('mention: none from a private profile the person can\'t see', !(await notifs(U.eve)).some(x => x.kind === 'mention')); }
{ const rr = await post(U.ben, 'replying with @ann', { reply_to: mp.id }); const N = (await notifs(U.ann)).filter(x => (x.reply && x.reply.id === rr.id) || (x.post && x.post.id === rr.id));
  ok('mention: a reply to your post that names you is one notification (the reply)', N.length === 1 && N[0].kind === 'reply', N); }
ok('mention: none for naming yourself', !(await notifs(U.ann)).some(x => x.kind === 'mention' && x.who.handle === 'ann'));
/* hashtags: search and Trending (unique posters, 24 h, public profiles only) */
await post(U.ben, 'more #newmusic'); await post(U.ben, 'again #NewMusic'); await post(U.cat, '#vinyl only'); await post(U.eve, '#vinyl and #newmusic'); await post(U.dan, '#secrettag private');
await post(U.fay, '#vinyl'); await post(U.gus, '#vinyl');
await db.prepare("INSERT INTO post_tags (post, tag, uid, at) VALUES ('oldoldoldoldold1', 'ancient', 'ub', ?), ('oldoldoldoldold2', 'ancient', 'uc', ?)").bind(Date.now() - 25 * 3600e3, Date.now() - 25 * 3600e3).run();
{ const T = (await call('/v1/trending', { as: U.ann })).j.tags, g = t => T.find(x => x.tag === t);
  ok('trending: counted per unique poster', g('newmusic') && g('newmusic').people === 3 && g('newmusic').posts === 4 && g('vinyl').people === 3, T); /* ann's own posts count; gus blocked ann: left out for ann */
  ok('trending: most people first', T[0].tag === 'newmusic' || T[0].tag === 'vinyl');
  ok('trending: private profiles\' tags don\'t trend', !g('secrettag'));
  ok('trending: only the last 24 hours', !g('ancient'));
  ok('trending: someone who blocked you isn\'t counted for you', g('vinyl').people === 3 && (await call('/v1/trending', { as: U.cat })).j.tags.find(x => x.tag === 'vinyl').people === 4); }
await call('/v1/mute/eve', { as: U.cat, body: {} });
ok('trending: muted people aren\'t counted', (await call('/v1/trending', { as: U.cat })).j.tags.find(x => x.tag === 'vinyl').people === 3);
await call('/v1/mute/eve', { as: U.cat, method: 'DELETE' });
ok('trending: signed out works', (await call('/v1/trending')).j.tags.some(x => x.tag === 'vinyl'));
ok('trending: on Explore\'s first page', (await call('/v1/explore', { as: U.ann })).j.trending.some(x => x.tag === 'newmusic'));
{ const S = (await call('/v1/search?type=posts&q=' + encodeURIComponent('#NewMusic'), { as: U.ann })).j;
  ok('hashtag search: posts with that exact tag', S.tag === 'newmusic' && S.posts.length === 4 && S.posts.every(p => /#newmusic/i.test(p.text)), S); }
await post(U.ben, 'no tag, just #newmusicians');
ok('hashtag search: not a longer tag', (await call('/v1/search?type=posts&q=%23newmusic', { as: U.ann })).j.posts.length === 4);
ok('hashtag search: a private profile\'s tagged post only for its followers', (await call('/v1/search?type=posts&q=%23secrettag', { as: U.eve })).j.posts.length === 0 && (await call('/v1/search?type=posts&q=%23secrettag', { as: U.dan })).j.posts.length === 1);

/* ---------- threads ---------- */
const t1 = await post(U.ben, 'A thread about mixing (1/3)');
const t2 = await post(U.ben, 'Start with the drums (2/3)', { thread_to: t1.id });
const t3 = await post(U.ben, 'Then the vocals (3/3)', { thread_to: t2.id });
ok('thread: posts join it in order', t2.thread.root === t1.id && t2.thread.n === 1 && t3.thread.n === 2 && t3.reply_to === t2.id, [t2.thread, t3.thread]);
{ const F = await feed(U.ann), p = F.posts.find(x => x.id === t1.id);
  ok('thread: the feed shows its first post, with the count', !!p && p.thread && p.thread.count === 3 && !F.posts.some(x => x.id === t2.id || x.id === t3.id), p && p.thread); }
{ const G = await get(t2.id, U.ann); ok('thread: opening any post gives the whole thread in order', G.thread && G.thread.map(x => x.id).join() === [t1.id, t2.id, t3.id].join(), G.thread && G.thread.map(x => x.text));
  ok('thread: the next thread post isn\'t listed as a reply', !G.replies.some(x => x.id === t3.id)); }
ok('thread: only at its end', (await call('/v1/posts', { as: U.ben, body: { text: 'branch', thread_to: t1.id } })).s === 409);
ok('thread: only your own', (await call('/v1/posts', { as: U.ann, body: { text: 'mine now', thread_to: t3.id } })).s === 404);
ok('thread: not from a reply to someone', (await call('/v1/posts', { as: U.ben, body: { text: 'x', thread_to: (await post(U.ben, 'a reply', { reply_to: mp.id })).id } })).s === 400);
{ const rep = await post(U.cat, 'nice thread', { reply_to: t3.id }); ok('thread: other people\'s replies still show', (await get(t3.id, U.ann)).replies.some(x => x.id === rep.id)); }
{ let last = t3, okN = true; await db.prepare('UPDATE posts SET thread_n = 23 WHERE id = ?').bind(t3.id).run(); const rr = await call('/v1/posts', { as: U.ben, body: { text: 'twenty-fifth', thread_to: last.id } }); okN = rr.s === 200;
  ok('thread: up to 25 posts', okN && (await call('/v1/posts', { as: U.ben, body: { text: 'twenty-sixth', thread_to: rr.j.post.id } })).s === 400); }

/* ---------- pinned post ---------- */
const pinMe = await post(U.ann, 'pin me');
ok('pin: your own post', (await call('/v1/posts/' + pinMe.id + '/pin', { as: U.ann, body: {} })).j.pinned === pinMe.id);
{ const P = (await call('/v1/u/ann/posts', { as: U.eve })).j; ok('pin: on top of the profile', P.pinned && P.pinned.id === pinMe.id && P.pinned.pinned === true, P.pinned); }
ok('pin: not someone else\'s', (await call('/v1/posts/' + cp.id + '/pin', { as: U.ann, body: {} })).s === 404);
ok('pin: not a reply', (await call('/v1/posts/' + (await post(U.ann, 'r', { reply_to: cp.id })).id + '/pin', { as: U.ann, body: {} })).s === 400);
await call('/v1/posts/' + pl.id + '/pin', { as: U.ann, body: {} });
{ const P = (await call('/v1/u/ann/posts', { as: U.eve })).j; ok('pin: up to 3, newest first (the first stays in "pinned" for older apps)', P.pinned.id === pl.id && P.pins.length === 2 && P.pins[1].id === pinMe.id, P.pins && P.pins.map(x => x.id)); }
{ const q1 = await post(U.ann, 'pin three'), q2 = await post(U.ann, 'pin four'); await call('/v1/posts/' + q1.id + '/pin', { as: U.ann, body: {} }); const over = await call('/v1/posts/' + q2.id + '/pin', { as: U.ann, body: {} }); ok('pin: a fourth is refused until one is unpinned', over.s === 400 && /up to 3/.test(over.j.error), over);
  ok('unpin: removes just that one', (await call('/v1/posts/' + q1.id + '/pin', { as: U.ann, method: 'DELETE' })).j.pins.length === 2);
  ok('pin: a deleted post leaves the list', await (async () => { await call('/v1/posts/' + pl.id, { as: U.ann, method: 'DELETE' }); const P = (await call('/v1/u/ann/posts', { as: U.eve })).j; return !P.pins || !P.pins.some(x => x.id === pl.id); })()); await call('/v1/posts/' + pinMe.id + '/pin', { as: U.ann, method: 'DELETE' }); }
ok('pin: not on later pages', !('pinned' in (await call('/v1/u/ann/posts?cursor=' + encodeURIComponent(Date.now() + '-zzzzzzzzzzzzzzzz'), { as: U.eve })).j));
ok('pin: across a block nothing shows (the blocker is told, the blocked one finds no profile)', (await call('/v1/u/ann/posts', { as: U.gus })).j.blocked === true && (await call('/v1/u/gus/posts', { as: U.ann })).s === 404);
await call('/v1/posts/' + pl.id, { as: U.ann, method: 'DELETE' });
ok('pin: deleting the post unpins it', !(await call('/v1/u/ann/posts', { as: U.eve })).j.pinned && (await db.prepare("SELECT pinned FROM profiles WHERE uid = 'ua'").first()).pinned === null);
await call('/v1/posts/' + pinMe.id + '/pin', { as: U.ann, body: {} }); ok('pin: unpin', (await call('/v1/posts/' + pinMe.id + '/pin', { as: U.ann, method: 'DELETE' })).j.pinned === null && !(await call('/v1/u/ann/posts', { as: U.eve })).j.pinned);

/* ---------- edit ---------- */
const ed = await post(U.ann, 'Tonite at 9 #live');
r = await call('/v1/posts/' + ed.id + '/edit', { as: U.ann, body: { text: 'Tonight at 9 #live #concert with @cat' } });
ok('edit: the new text, marked edited', r.s === 200 && r.j.post.text === 'Tonight at 9 #live #concert with @cat' && r.j.post.edited > 0, r.j);
ok('edit: the original is kept on the server', (await db.prepare('SELECT text FROM post_edits WHERE post = ? AND n = 1').bind(ed.id).first()).text === 'Tonite at 9 #live');
ok('edit: the original is never sent', !JSON.stringify(await get(ed.id, U.ben)).includes('Tonite'));
ok('edit: tags and mentions follow the new text', (await db.prepare("SELECT COUNT(*) n FROM post_tags WHERE post = ? AND tag = 'concert'").bind(ed.id).first()).n === 1 && (await notifs(U.cat)).some(x => x.kind === 'mention' && x.post.id === ed.id));
ok('edit: PATCH works too', (await call('/v1/posts/' + ed.id, { as: U.ann, method: 'PATCH', body: { text: 'Tonight at 9pm #live' } })).j.post.text === 'Tonight at 9pm #live');
ok('edit: a removed mention is removed', !(await db.prepare("SELECT 1 x FROM post_mentions WHERE post = ? AND uid = 'uc'").bind(ed.id).first()));
ok('edit: only the author', (await call('/v1/posts/' + ed.id + '/edit', { as: U.ben, body: { text: 'hacked' } })).s === 404);
for (let i = 0; i < 3; i++) await call('/v1/posts/' + ed.id + '/edit', { as: U.ann, body: { text: 'v' + i } });
ok('edit: up to 5 times', (await call('/v1/posts/' + ed.id + '/edit', { as: U.ann, body: { text: 'v-six' } })).j.code === 'too_many' && (await db.prepare('SELECT COUNT(*) n FROM post_edits WHERE post = ?').bind(ed.id).first()).n === 5);
{ const old = await post(U.ann, 'old one'); await db.prepare('UPDATE posts SET created = ? WHERE id = ?').bind(Date.now() - 31 * 60e3, old.id).run();
  ok('edit: only within 30 minutes', (await call('/v1/posts/' + old.id + '/edit', { as: U.ann, body: { text: 'too late' } })).j.code === 'too_late'); }
ok('edit: not to nothing', (await call('/v1/posts/' + (await post(U.ann, 'x')).id + '/edit', { as: U.ann, body: { text: '  ' } })).s === 400);

/* ---------- link previews ---------- */
const waitPrev = async (id, as = U.ann) => { for (let i = 0; i < 40; i++) { const p = (await get(id, as)).post; if (p.preview) return p.preview; await sleep(150); } return null; };
const lp = await post(U.ann, 'Read this https://news.example.org/story?id=7 and https://img.example.org/second');
{ const pv = await waitPrev(lp.id);
  ok('preview: title, description, site from the first link', pv && pv.title === 'Big & loud: the new record' && pv.description === 'Ten songs, recorded live in one night.' && pv.site === 'Example News' && pv.url === 'https://news.example.org/story?id=7', pv);
  ok('preview: its picture is copied to our server', pv && /^\/v1\/pub\/links\/[a-f0-9]{24}\.png$/.test(pv.image || ''), pv);
  const img = pv && pv.image ? await mf.dispatchFetch('http://x' + pv.image) : null; ok('preview: the picture is served (public, sandboxed)', img && img.status === 200 && img.headers.get('content-type') === 'image/png' && /sandbox/.test(img.headers.get('content-security-policy')));
  ok('preview: the address was looked up first', asked.some(u => /cloudflare-dns\.com.*name=news\.example\.org/.test(u))); }
{ const n0 = asked.length; const lp2 = await post(U.ben, 'same https://news.example.org/story?id=7'); await sleep(300);
  ok('preview: cached (no second fetch)', !asked.slice(n0).some(u => /^https:\/\/news\.example\.org/.test(u)) && !!(await get(lp2.id, U.ben)).post.preview); }
{ const pv = await waitPrev((await post(U.ann, 'hop https://hop.example.org/x')).id); ok('preview: a redirect to a public page is followed', pv && pv.title === 'Big & loud: the new record', pv); }
const noPrev = async (text, what) => { const p = await post(U.ann, text); await sleep(700); const g = (await get(p.id, U.ann)).post; ok('preview: ' + what, !g.preview, g.preview); return p; };
const before = asked.length;
await noPrev('https://127.0.0.1/admin', 'not for a loopback address');
await noPrev('https://169.254.169.254/latest/meta-data', 'not for the cloud metadata address (link-local)');
await noPrev('https://[::1]/', 'not for IPv6 loopback');
await noPrev('https://10.1.2.3/', 'not for a private address');
await noPrev('https://localhost/', 'not for localhost');
await noPrev('https://printer.internal/', 'not for internal names');
await noPrev('https://rebind.example.org/', 'not when the name resolves to a private address');
await noPrev('https://v6local.example.org/', 'not when the name resolves to a private IPv6 address');
await noPrev('https://mapped.example.org/', 'not for loopback wrapped in IPv6');
await noPrev('https://redir.example.org/', 'not when a redirect points at a private address');
await noPrev('https://news.example.org:8443/x', 'https on port 443 only');
await noPrev('http://news.example.org/plain', 'https only');
await noPrev('https://nometa.example.org/', 'none for a page that says nothing about itself');
ok('preview: nothing private was ever asked for', !asked.slice(before).some(u => /^https:\/\/(127\.|10\.|169\.254|\[::1\]|localhost|printer|rebind|v6local|mapped)/.test(u)), asked.slice(before).filter(u => !/dns/.test(u)));
{ const t0 = Date.now(); const p = await post(U.ann, 'slow https://slow.example.org/'); ok('preview: posting doesn\'t wait for the link', Date.now() - t0 < 2500);
  await sleep(4800); ok('preview: a slow site times out (4 s)', !(await get(p.id, U.ann)).post.preview && (await db.prepare("SELECT ok FROM link_previews WHERE url = 'https://slow.example.org/'").first() || {}).ok === 0); }
{ const pv = await waitPrev((await post(U.ann, 'big https://big.example.org/')).id); ok('preview: a big page is read only as far as the cap', pv && pv.title === 'Big page'); }
{ const { safeFetch } = await import('../src/linkpreview.js'); ok('preview: the safe fetch refuses http, credentials and odd ports by itself', (await safeFetch({}, 'http://news.example.org/')).error === 'https only' && (await safeFetch({}, 'https://a:b@news.example.org/')).error === 'no credentials'); }
await saturate('ua:preview', 3600e3, 30);
{ const p = await post(U.ann, 'limit https://news.example.org/another'); await sleep(500); ok('preview: fetches are rate-limited per person', !(await db.prepare("SELECT 1 x FROM link_previews WHERE url = 'https://news.example.org/another'").first())); }
await unsaturate('ua:preview');

/* ---------- view counts ---------- */
const vp = await post(U.cat, 'count my views');
r = await call('/v1/posts/views', { as: U.ann, body: { ids: [vp.id, cp.id] } });
ok('views: counted', r.s === 200 && r.j.views[vp.id] === 1, r.j);
ok('views: once per viewer per post per day', (await call('/v1/posts/views', { as: U.ann, body: { ids: [vp.id] } })).j.views[vp.id] === 1);
await call('/v1/posts/views', { as: U.ben, body: { ids: [vp.id] } });
ok('views: each viewer counts', (await get(vp.id, U.eve)).post.views === 2);
await db.prepare("UPDATE post_views SET day = '2020-01-01' WHERE uid = 'ua' AND post = ?").bind(vp.id).run();
ok('views: again the next day', (await call('/v1/posts/views', { as: U.ann, body: { ids: [vp.id] } })).j.views[vp.id] === 3);
ok('views: the author\'s own views don\'t count', (await call('/v1/posts/views', { as: U.cat, body: { ids: [vp.id] } })).j.counted === 0);
ok('views: not for a post you can\'t see', (await call('/v1/posts/views', { as: U.eve, body: { ids: [dp.id] } })).j.counted === 0 && (await db.prepare('SELECT views FROM posts WHERE id = ?').bind(dp.id).first()).views === 0);
ok('views: not across a block', (await call('/v1/posts/views', { as: U.gus, body: { ids: [pinMe.id] } })).j.counted === 0);
ok('views: junk ids are ignored, at most 50', (await call('/v1/posts/views', { as: U.eve, body: { ids: ['x', 5, ...Array.from({ length: 60 }, (_, i) => 'abcdefghijklmn' + String(i).padStart(2, '0'))] } })).s === 200);
ok('views: signed out is refused', (await call('/v1/posts/views', { body: { ids: [vp.id] } })).s === 401);

/* ---------- profile tabs ---------- */
await call('/v1/posts/' + cp.id + '/like', { as: U.ann, body: {} });
const media = await post(U.ann, 'with a picture', { media: [{ data: 'data:image/png;base64,' + png(8, 8).toString('base64') }] });
{ const T = async (tab, as = U.ann, h = 'ann') => call('/v1/u/' + h + '/posts?tab=' + tab, { as });
  const P = (await T('posts')).j, R = (await T('replies')).j, M = (await T('media')).j, L = (await T('likes')).j;
  ok('tabs: Posts has no replies', P.tab === 'posts' && P.posts.every(p => !p.reply_to));
  ok('tabs: Replies has only replies', R.posts.length > 0 && R.posts.every(p => p.reply_to));
  ok('tabs: Media has posts with pictures', M.posts.length === 1 && M.posts[0].id === media.id);
  ok('tabs: Likes, yours', L.posts.some(p => p.id === cp.id));
  ok('tabs: Likes are private', (await T('likes', U.ben)).s === 403 && (await T('likes', null)).s === 403);
  const cs = await post(U.cat, 'not a song'); await db.prepare(`UPDATE posts SET song = '{"key":"pub/songs/uc/aaaaaaaaaaaaaaaaaaaaaaaa.mp3","type":"audio/mpeg","title":"Tune","duration":60}' WHERE id = ?`).bind(cs.id).run();
  const S = (await T('songs', U.ann, 'cat')).j; ok('tabs: Songs has song posts', S.posts.length === 1 && S.posts[0].song && S.posts[0].song.title === 'Tune', S);
  ok('tabs: a private profile\'s tabs stay closed', (await T('media', U.eve, 'dan')).s === 403 && (await T('replies', U.eve, 'dan')).s === 403);
  ok('tabs: an unknown tab', (await T('nope')).s === 400); }

/* ---------- For you counts reposts and quotes ---------- */
{ const { W, AFF, engagement, affinity } = await import('../src/rank.js');
  ok('rank: a repost weighs more than a like, a quote as much as a reply', W.repost > W.like && W.quote === W.reply && engagement({ reposts: 1 }) > engagement({ likes: 1 }));
  ok('rank: your reposts and quotes raise affinity', affinity({ rel: 'out', aff: { reposts: 1 } }) === 1 + AFF.repost && affinity({ rel: 'out', aff: { quotes: 1 } }) === 1 + AFF.quote);
  await follow(U.gus, 'eve'); const out = await post(U.cat, 'cat, out of gus\'s network'); await call('/v1/posts/' + out.id + '/repost', { as: U.eve, body: {} });
  const F = (await call('/v1/feed?tab=foryou', { as: U.gus })).j, p = F.posts.find(x => x.id === out.id);
  ok('for you: a repost by someone you follow brings a post in, saying who reposted it', !!p && p.repost && p.repost.by.handle === 'eve' && !p.suggested, p && { repost: p.repost, s: p.suggested }); }

/* ---------- deleting a post takes everything with it ---------- */
{ const d = await post(U.ann, 'delete me #gone @ben', { poll: { options: ['a', 'b'], hours: 1 } }); await call('/v1/posts/' + d.id + '/repost', { as: U.ben, body: {} }); await call('/v1/posts/' + d.id + '/bookmark', { as: U.ben, body: {} });
  await call('/v1/posts/' + d.id + '/vote', { as: U.ben, body: { choice: 0 } }); await call('/v1/posts/views', { as: U.ben, body: { ids: [d.id] } }); await call('/v1/posts/' + d.id + '/edit', { as: U.ann, body: { text: 'delete me now #gone @ben' } });
  await call('/v1/posts/' + d.id, { as: U.ann, method: 'DELETE' });
  const left = await Promise.all(['reposts', 'bookmarks', 'poll_votes', 'post_tags', 'post_mentions', 'post_views', 'post_edits'].map(async t => [t, (await db.prepare(`SELECT COUNT(*) n FROM ${t} WHERE post = ?`).bind(d.id).first()).n]));
  ok('delete: reposts, bookmarks, votes, tags, mentions, views and edits go too', left.every(([, n]) => n === 0), left);
  ok('delete: gone from feeds and notifications', !(await feed(U.ben)).posts.some(p => p.id === d.id) && !(await notifs(U.ben)).some(x => x.post && x.post.id === d.id)); }

/* ---------- rate limits ---------- */
for (const [what, key, max, ms, req] of [['repost', 'ub:repost', 300, 3600e3, () => call('/v1/posts/' + cp.id + '/repost', { as: U.ben, body: {} })], ['bookmark', 'ub:bookmark', 300, 3600e3, () => call('/v1/posts/' + cp.id + '/bookmark', { as: U.ben, body: {} })],
  ['vote', 'ub:vote', 300, 3600e3, () => call('/v1/posts/' + cp.id + '/vote', { as: U.ben, body: { choice: 0 } })], ['pin', 'ub:pin', 60, 3600e3, () => call('/v1/posts/' + t1.id + '/pin', { as: U.ben, body: {} })],
  ['edit', 'ub:edit', 30, 3600e3, () => call('/v1/posts/' + t1.id + '/edit', { as: U.ben, body: { text: 'x' } })], ['views', 'ub:views', 120, 60e3, () => call('/v1/posts/views', { as: U.ben, body: { ids: [cp.id] } })],
  ['trending', 'ub:trend', 120, 60e3, () => call('/v1/trending', { as: U.ben })], ['posting (a thread post counts)', 'ub:post', 30, 3600e3, () => call('/v1/posts', { as: U.ben, body: { text: 'more', thread_to: t1.id } })]]) {
  await saturate(key, ms, max); const x = await req(); ok('rate limit: ' + what, x.s === 429 && x.j.retryAfter > 0, x); await unsaturate(key); }

/* ---------- before 025 is applied ---------- */
{ const mf2 = new Miniflare({ modules: true, modulesRoot: new URL('../../..', import.meta.url).pathname, modulesRules: [{ type: 'ESModule', include: ['**/*.js'] }], scriptPath: new URL('../src/index.js', import.meta.url).pathname, compatibilityDate: '2024-11-01', d1Databases: ['DB'], bindings: { TOKEN_KEY, DEV_AUTH: '1' } });
  const db2 = await mf2.getD1Database('DB'), all = readFileSync(new URL('../schema.sql', import.meta.url), 'utf8').split('-- 025:')[0];
  for (const st of all.replace(/--.*$/gm, '').split(';').map(s => s.trim()).filter(Boolean)) await db2.prepare(st).run();
  const r2 = await mf2.dispatchFetch('http://x/v1/posts/aaaaaaaaaaaaaaaa/repost', { method: 'POST', headers: { authorization: 'Bearer dev:ua:a@x.com' } });
  ok('before 025: a clear 503, not a crash', r2.status === 503 && (await r2.json()).code === 'feed_not_ready'); await mf2.dispose(); }

console.log(`${passes} passed` + (fails ? `, ${fails} FAILED` : ', all passed')); await mf.dispose(); process.exit(fails ? 1 : 0);
