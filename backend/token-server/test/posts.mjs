// Posts and the feed (022, src/posts.js): posting, pictures checked by their bytes, Store release cards, replies, likes,
// privacy (private profiles, blocks both ways), signed-out reading, pagination, deleting and rate limits. Miniflare, D1 and R2 in memory. Run: npm test
import { Miniflare } from 'miniflare';
import { readFileSync } from 'node:fs';

const { privateKey } = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
const TOKEN_KEY = JSON.stringify(await crypto.subtle.exportKey('jwk', privateKey));
const mf = new Miniflare({ modules: true, modulesRoot: new URL('../../..', import.meta.url).pathname, modulesRules: [{ type: 'ESModule', include: ['**/*.js'] }], scriptPath: new URL('../src/index.js', import.meta.url).pathname,
  compatibilityDate: '2024-11-01', d1Databases: ['DB'], r2Buckets: ['FILES'], bindings: { TOKEN_KEY, DEV_AUTH: '1', FIREBASE_PROJECT: 'compass-b7b11', ADMIN_EMAILS: 'admin@example.com' } });
const db = await mf.getD1Database('DB'), r2 = await mf.getR2Bucket('FILES');
for (const st of readFileSync(new URL('../schema.sql', import.meta.url), 'utf8').replace(/--.*$/gm, '').split(';').map(s => s.trim()).filter(Boolean)) await db.prepare(st).run();
await db.prepare("INSERT INTO settings (key, value) VALUES ('social', '{\"privateComments\":false,\"hideCounts\":false}')").run(); // this suite covers the open rules (admin: Friends & comments off); test/collab3.mjs covers the default private comments (C2)

let fails = 0; const ok = (name, v, info) => { console.log((v ? 'PASS ' : 'FAIL ') + name + (!v && info !== undefined ? '  ' + JSON.stringify(info).slice(0, 400) : '')); if (!v) fails++; };
const call = async (path, { as, body, method } = {}) => { const r = await mf.dispatchFetch('http://x' + path, { method: method || (body ? 'POST' : 'GET'), headers: { ...(as ? { authorization: 'Bearer dev:' + as } : {}), 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }); const ct = r.headers.get('content-type') || ''; let j; if (ct.includes('json')) j = await r.json(); else j = new Uint8Array(await r.arrayBuffer()); return { s: r.status, j, h: r.headers }; };
const A = 'ua:a@example.com', B = 'ub:b@example.com', C = 'uc:c@example.com', D = 'ud:d@example.com', E = 'ue:e@example.com', ADMIN = 'a1:admin@example.com', NOH = 'un:n@example.com';

/* pictures: real headers, made here */
const b64 = b => Buffer.from(b).toString('base64');
const png = (w, h, pad = 0) => { const b = new Uint8Array(33 + pad); b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]); const dv = new DataView(b.buffer); dv.setUint32(16, w); dv.setUint32(20, h); return b; };
const jpg = (w, h) => new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0, 0xff, 0xc0, 0, 17, 8, h >> 8, h & 255, w >> 8, w & 255, 3, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1, 0xff, 0xd9]);
const webp = (w, h, animated) => { const b = new Uint8Array(40), s = (o, t) => [...t].forEach((c, i) => b[o + i] = c.charCodeAt(0)); s(0, 'RIFF'); new DataView(b.buffer).setUint32(4, 32, true); s(8, 'WEBP');
  if (animated) { s(12, 'VP8X'); b[20] = 0x02; return b; }
  s(12, 'VP8L'); b[20] = 0x2f; const v = ((w - 1) & 0x3fff) | (((h - 1) & 0x3fff) << 14); new DataView(b.buffer).setUint32(21, v >>> 0, true); return b; };
const gif = new TextEncoder().encode('GIF89a\x01\x00\x01\x00\x80\x00\x00\xff\xff\xff\x00\x00\x00!');
const data = (type, b) => ({ data: `data:image/${type};base64,${b64(b)}` });

// profiles: a, b, c, e public; d private; "un" has no username
for (const [u, h] of [[A, 'alice'], [B, 'bob'], [C, 'cara'], [D, 'dana'], [E, 'eve']]) await call('/v1/me/handle', { as: u, body: { handle: h } });
await call('/v1/me/profile', { as: A, method: 'PUT', body: { name: 'Alice A' } });
await call('/v1/me/profile', { as: D, method: 'PUT', body: { private: true } });
await call('/v1/me/profile', { as: NOH });
await db.prepare("UPDATE profiles SET verified = 1 WHERE handle = 'alice'").run();
await call('/v1/admin/release', { as: ADMIN, body: { id: 'movie', title: 'Movie', artist: 'sxteen ways', free: true, listed: true } });
await call('/v1/admin/release', { as: ADMIN, body: { id: 'draft', title: 'Draft', artist: 'sxteen ways', free: true } });

/* ---------- posting ---------- */
ok('signed out: the feed is 401', (await call('/v1/feed')).s === 401);
ok('signed out: posting is 401', (await call('/v1/posts', { body: { text: 'hi' } })).s === 401);
ok('no username yet: posting asks for one', (await call('/v1/posts', { as: NOH, body: { text: 'hi' } })).s === 409);
let r = await call('/v1/posts', { as: A, body: { text: '  Hello Compass\r\nsecond line  ' } });
const p1 = r.j.post;
ok('a text post', r.s === 200 && r.j.ok && p1 && /^[A-Za-z0-9_-]{16}$/.test(p1.id) && p1.text === 'Hello Compass\nsecond line', r.j);
ok('the post shape', p1 && p1.author.handle === 'alice' && p1.author.name === 'Alice A' && p1.author.verified === true && p1.author.avatar === null && Array.isArray(p1.media) && p1.media.length === 0
  && p1.release === null && p1.reply_to === null && typeof p1.created === 'number' && p1.likes === 0 && p1.liked === false && p1.replies === 0, p1);
ok('500 characters is fine', (await call('/v1/posts', { as: E, body: { text: '🎵'.repeat(500) } })).s === 200);
ok('501 characters is refused', (await call('/v1/posts', { as: E, body: { text: 'x'.repeat(501) } })).s === 400);
ok('an empty post is refused', (await call('/v1/posts', { as: E, body: { text: '   ' } })).s === 400);
ok('control characters are refused', (await call('/v1/posts', { as: E, body: { text: 'a\u0007b' } })).s === 400);
ok('text must be text', (await call('/v1/posts', { as: E, body: { text: 5 } })).s === 400);

/* ---------- pictures ---------- */
r = await call('/v1/posts', { as: A, body: { text: 'pics', media: [data('png', png(640, 480)), data('jpeg', jpg(1200, 800)), data('webp', webp(300, 200))] } });
const p2 = r.j.post;
ok('three pictures (PNG, JPEG, WebP) with their sizes', r.s === 200 && p2.media.length === 3 && p2.media[0].w === 640 && p2.media[0].h === 480 && p2.media[1].w === 1200 && p2.media[1].h === 800 && p2.media[2].w === 300 && p2.media[2].h === 200, r.j);
ok('picture links are under /v1/pub/posts/<uid>/', p2 && p2.media.every(x => /^\/v1\/pub\/posts\/ua\/[a-f0-9]{24}\.(png|jpg|webp)$/.test(x.url)), p2 && p2.media);
{ const g = await call(p2.media[0].url);
  ok('a picture is served signed out, cached for a year, as its real type', g.s === 200 && g.h.get('content-type') === 'image/png' && /max-age=31536000/.test(g.h.get('cache-control')) && g.h.get('x-content-type-options') === 'nosniff' && g.j.length === 33);
  ok('it is stored in R2 under pub/posts/<uid>/', !!(await r2.head(p2.media[0].url.slice(4)))); }
ok('an unknown picture is 404', (await call('/v1/pub/posts/ua/0123456789abcdef01234567.png')).s === 404);
ok('a picture path that does not fit is 404', (await call('/v1/pub/posts/ua/../x.png')).s === 404);
r = await call('/v1/posts', { as: A, body: { media: [data('jpeg', png(100, 100))] } });
ok('the bytes decide the type, not the label (a PNG called JPEG is kept as PNG)', r.s === 200 && /\.png$/.test(r.j.post.media[0].url), r.j);
ok('five pictures are refused', (await call('/v1/posts', { as: E, body: { media: Array(5).fill(data('png', png(10, 10))) } })).s === 400);
ok('a GIF labelled PNG is refused (415)', (await call('/v1/posts', { as: E, body: { media: [data('png', gif)] } })).s === 415);
ok('an animated WebP is refused (415)', (await call('/v1/posts', { as: E, body: { media: [data('webp', webp(10, 10, true))] } })).s === 415);
ok('an SVG is refused', (await call('/v1/posts', { as: E, body: { media: [{ data: 'data:image/svg+xml;base64,' + b64(new TextEncoder().encode('<svg/>')) }] } })).s === 400);
ok('a link instead of a picture is refused', (await call('/v1/posts', { as: E, body: { media: [{ data: 'https://example.com/x.png' }] } })).s === 400);
ok('random bytes are refused (415)', (await call('/v1/posts', { as: E, body: { media: [data('png', crypto.getRandomValues(new Uint8Array(64)))] } })).s === 415);
ok('a picture over 1.5 MB is refused (413)', (await call('/v1/posts', { as: E, body: { media: [data('png', png(100, 100, 1.6 * 1024 * 1024))] } })).s === 413);
ok('a picture of 1.4 MB is fine', (await call('/v1/posts', { as: E, body: { media: [data('png', png(100, 100, 1.4 * 1024 * 1024))] } })).s === 200);
ok('a zero-sized picture is refused', (await call('/v1/posts', { as: E, body: { media: [data('png', png(0, 10))] } })).s === 400);
ok('a refused post leaves no pictures behind', (await r2.list({ prefix: 'pub/posts/ue/' })).objects.length === 1);

/* ---------- album cards ---------- */
r = await call('/v1/posts', { as: B, body: { text: 'listen', release: 'movie' } });
const pb = r.j.post;
ok('a post with a Store album card', r.s === 200 && pb.release && pb.release.id === 'movie' && pb.release.title === 'Movie' && pb.release.artist === 'sxteen ways' && pb.release.cover === null, r.j);
ok('an album that is not in the Store is refused', (await call('/v1/posts', { as: B, body: { text: 'x', release: 'draft' } })).s === 400);
{ const codes = (await call('/v1/admin/codes', { as: ADMIN, body: { release: 'draft', count: 1 } })).j.codes; const red = await call('/v1/redeem', { as: B, body: { code: codes && codes[0] } });
  const r2 = await call('/v1/posts', { as: B, body: { text: 'mine', release: 'draft' } });
  ok('an unlisted album you own can go on a post (owner: Post did nothing with The Blueprint)', red.s === 200 && r2.s === 200 && r2.j.post.release && r2.j.post.release.id === 'draft', [red.s, red.j, r2.s, r2.j]); }
ok('an unknown album is refused', (await call('/v1/posts', { as: B, body: { text: 'x', release: 'nope' } })).s === 400);
ok('an album card alone is a post', (await call('/v1/posts', { as: B, body: { release: 'movie' } })).s === 200);

/* ---------- the feed: you and the people you follow ---------- */
r = await call('/v1/follow/alice', { as: B, body: {} }); ok('bob follows alice', r.s === 200 && r.j.following === 'ok', r.j);
let f = await call('/v1/feed', { as: B });
ok('your feed has your posts and those of people you follow, newest first', f.s === 200 && f.j.posts.some(x => x.author.handle === 'alice') && f.j.posts.some(x => x.author.handle === 'bob') && f.j.posts.every((x, i, a) => i === 0 || a[i - 1].created >= x.created), f.j);
ok('nobody else is in it', f.j.posts.every(x => ['alice', 'bob'].includes(x.author.handle)));
ok('a feed that fits one page has no next', f.j.next === null);
f = await call('/v1/feed', { as: C });
ok('someone who follows nobody sees only their own (none)', f.s === 200 && f.j.posts.length === 0 && f.j.next === null);

/* ---------- private profiles ---------- */
r = await call('/v1/posts', { as: D, body: { text: 'for followers only' } }); const pd = r.j.post;
ok('a private profile can post', r.s === 200);
ok('its own feed has it', (await call('/v1/feed', { as: D })).j.posts.some(x => x.id === pd.id));
ok('its posts are private signed out', (await call('/v1/u/dana/posts')).s === 403);
ok('and to someone who does not follow', (await call('/v1/u/dana/posts', { as: C })).s === 403);
ok('a single private post is hidden signed out', (await call('/v1/posts/' + pd.id)).s === 404);
await call('/v1/follow/dana', { as: A, body: {} });
ok('a pending request does not show them', !(await call('/v1/feed', { as: A })).j.posts.some(x => x.id === pd.id) && (await call('/v1/u/dana/posts', { as: A })).s === 403);
ok('nor can a pending follower like or reply', (await call('/v1/posts/' + pd.id + '/like', { as: A, body: {} })).s === 404 && (await call('/v1/posts', { as: A, body: { text: 'hi', reply_to: pd.id } })).s === 404);
await call('/v1/me/requests/ua', { as: D, body: { action: 'approve' } });
ok('once approved, they are in the follower\'s feed', (await call('/v1/feed', { as: A })).j.posts.some(x => x.id === pd.id));
ok('and on the profile for them', (await call('/v1/u/dana/posts', { as: A })).j.posts.length === 1);
ok('and the profile itself sees them', (await call('/v1/u/dana/posts', { as: D })).j.posts.length === 1);

/* ---------- public profiles: readable signed out ---------- */
r = await call('/v1/u/alice/posts');
ok('a public profile\'s posts, signed out', r.s === 200 && r.j.posts.length === 3 && r.j.posts.every(x => x.author.handle === 'alice' && x.liked === false), r.j);
ok('handles are case-insensitive and take @', (await call('/v1/u/%40ALICE/posts')).j.posts.length === 3);
ok('an unknown profile is 404', (await call('/v1/u/nobody/posts')).s === 404);
ok('a single public post, signed out', (await call('/v1/posts/' + p1.id)).s === 200);
ok('the profile routes still work beside posts', (await call('/v1/u/alice')).s === 200 && (await call('/v1/u/alice/followers')).s === 200);

/* ---------- likes ---------- */
r = await call('/v1/posts/' + p1.id + '/like', { as: B, body: {} });
ok('like', r.s === 200 && r.j.liked === true && r.j.likes === 1, r.j);
ok('liking twice counts once', (await call('/v1/posts/' + p1.id + '/like', { as: B, body: {} })).j.likes === 1);
await call('/v1/posts/' + p1.id + '/like', { as: C, body: {} });
f = await call('/v1/feed', { as: B });
ok('the feed says you liked it, with the count', (x => x && x.liked === true && x.likes === 2)(f.j.posts.find(x => x.id === p1.id)));
ok('someone else\'s view says they did not', (await call('/v1/posts/' + p1.id, { as: A })).j.post.liked === false);
r = await call('/v1/posts/' + p1.id + '/like', { as: B, method: 'DELETE' });
ok('unlike', r.s === 200 && r.j.liked === false && r.j.likes === 1);
ok('unliking again changes nothing', (await call('/v1/posts/' + p1.id + '/like', { as: B, method: 'DELETE' })).j.likes === 1);
ok('signed out cannot like', (await call('/v1/posts/' + p1.id + '/like', { body: {} })).s === 401);
ok('liking an unknown post is 404', (await call('/v1/posts/AAAAAAAAAAAAAAAA/like', { as: B, body: {} })).s === 404);

/* ---------- replies ---------- */
r = await call('/v1/posts', { as: B, body: { text: 'nice one', reply_to: p1.id } }); const rp = r.j.post;
ok('a reply', r.s === 200 && rp.reply_to === p1.id, r.j);
await call('/v1/posts', { as: C, body: { text: 'agreed', reply_to: p1.id } });
r = await call('/v1/posts/' + p1.id);
ok('the post counts its replies and lists them oldest first', r.j.post.replies === 2 && r.j.replies.length === 2 && r.j.replies[0].id === rp.id && r.j.replies[1].author.handle === 'cara', r.j);
ok('replies stay out of the feed', !(await call('/v1/feed', { as: B })).j.posts.some(x => x.reply_to));
ok('and out of the profile list', !(await call('/v1/u/bob/posts')).j.posts.some(x => x.reply_to));
ok('replying to an unknown post is 404', (await call('/v1/posts', { as: B, body: { text: 'x', reply_to: 'AAAAAAAAAAAAAAAA' } })).s === 404);
ok('a bad reply id is refused', (await call('/v1/posts', { as: B, body: { text: 'x', reply_to: '../x' } })).s === 404);

/* ---------- blocks hide posts both ways ---------- */
await call('/v1/block/bob', { as: A, body: {} });
ok('blocked: their profile posts are 404 to the blocked person', (await call('/v1/u/alice/posts', { as: B })).s === 404);
ok('the blocker gets "you blocked them"', (await call('/v1/u/bob/posts', { as: A })).s === 403);
ok('the blocked person cannot open, like or reply to a post', (await call('/v1/posts/' + p1.id, { as: B })).s === 404 && (await call('/v1/posts/' + p1.id + '/like', { as: B, body: {} })).s === 404 && (await call('/v1/posts', { as: B, body: { text: 'x', reply_to: p1.id } })).s === 404);
ok('the blocker cannot open the blocked person\'s post either', (await call('/v1/posts/' + pb.id, { as: A })).s === 404);
ok('the blocked person\'s reply is hidden from the blocker', !(await call('/v1/posts/' + p1.id, { as: A })).j.replies.some(x => x.author.handle === 'bob'));
ok('but others still see it', (await call('/v1/posts/' + p1.id, { as: C })).j.replies.some(x => x.author.handle === 'bob'));
await db.prepare("INSERT OR IGNORE INTO follows (follower, followee, at, state) VALUES ('ub', 'ua', 1, 'ok')").run(); // a follow left over across a block
ok('a feed never shows a blocked author, even with a follow left over', !(await call('/v1/feed', { as: B })).j.posts.some(x => x.author.handle === 'alice'));
await db.prepare("DELETE FROM follows WHERE follower = 'ub' AND followee = 'ua'").run();
await call('/v1/block/bob', { as: A, method: 'DELETE' });
ok('unblocked: visible again', (await call('/v1/posts/' + p1.id, { as: B })).s === 200);

/* ---------- pagination ---------- */
{ const st = []; for (let i = 0; i < 45; i++) st.push(db.prepare('INSERT INTO posts (id, uid, text, created) VALUES (?, ?, ?, ?)').bind('pg' + String(i).padStart(14, '0'), 'uc', 'page ' + i, 1000 + Math.floor(i / 3))); await db.batch(st); // ties on created: the id breaks them
  const seen = []; let cur = '', pages = 0;
  for (;;) { const x = await call('/v1/u/cara/posts' + (cur ? '?cursor=' + encodeURIComponent(cur) : ''), { as: C }); pages++; seen.push(...x.j.posts.map(p => p.id)); if (!x.j.next || pages > 10) break; cur = x.j.next; }
  ok('pages of 20 walk every post once, newest first', pages === 3 && seen.length === 45 && new Set(seen).size === 45 && seen[0] === 'pg' + String(44).padStart(14, '0') && seen[44] === 'pg' + String(0).padStart(14, '0'), { pages, n: seen.length });
  const f1 = await call('/v1/feed', { as: C }); ok('the feed pages too', f1.j.posts.length === 20 && !!f1.j.next);
  const f2 = await call('/v1/feed?cursor=' + encodeURIComponent(f1.j.next), { as: C }); ok('the next page carries on where the first stopped', f2.j.posts.length === 20 && !f2.j.posts.some(x => f1.j.posts.some(y => y.id === x.id)));
  ok('a bad cursor starts from the top', (await call('/v1/feed?cursor=zzz', { as: C })).j.posts[0].id === f1.j.posts[0].id); }

/* ---------- deleting ---------- */
ok('someone else cannot delete your post', (await call('/v1/posts/' + p2.id, { as: C, method: 'DELETE' })).s === 403);
ok('signed out cannot delete', (await call('/v1/posts/' + p2.id, { method: 'DELETE' })).s === 401);
const keys = p2.media.map(x => x.url.slice(4));
await call('/v1/posts/' + p2.id + '/like', { as: C, body: {} });
r = await call('/v1/posts/' + p2.id, { as: A, method: 'DELETE' });
ok('the author deletes a post', r.s === 200 && (await call('/v1/posts/' + p2.id)).s === 404);
ok('its pictures are deleted from R2', (await Promise.all(keys.map(k => r2.head(k)))).every(x => !x));
ok('its likes go with it', !(await db.prepare('SELECT 1 FROM post_likes WHERE post = ?').bind(p2.id).first()));
r = await call('/v1/posts/' + rp.id, { as: B, method: 'DELETE' });
ok('deleting a reply lowers its post\'s count', r.s === 200 && (await call('/v1/posts/' + p1.id)).j.post.replies === 1);
ok('an admin can delete anyone\'s post', (await call('/v1/posts/' + pb.id, { as: ADMIN, method: 'DELETE' })).s === 200 && (await call('/v1/posts/' + pb.id)).s === 404);
ok('deleting an unknown post is 404', (await call('/v1/posts/AAAAAAAAAAAAAAAA', { as: A, method: 'DELETE' })).s === 404);
ok('a private post someone cannot see is 404 to them, not 403', (await call('/v1/posts/' + pd.id, { as: C, method: 'DELETE' })).s === 404);

/* ---------- a deleted profile's posts disappear from lists ---------- */
await call('/v1/me/profile', { as: E, method: 'DELETE' });
ok('posts of a deleted profile are not shown', (await call('/v1/u/eve/posts')).s === 404 && !(await call('/v1/feed', { as: E })).j.posts.length);

/* ---------- rate limit ---------- */
{ let last = 0; for (let i = 0; i < 31; i++) last = (await call('/v1/posts', { as: C, body: { text: 'flood ' + i } })).s;
  ok('posting is rate-limited (30 an hour)', last === 429); }

/* ---------- song posts (023): artist-only uploads in parts, types by bytes, the player data, plays, library adds, stats, delete ---------- */
{ const { sniffAudio, cleanTheme, postsCleanup, PART, b64decode, jsonPart } = await import('../src/posts.js');
  { /* bh-feed-earth: parts sent as JSON are decoded from the bytes in one pass (a bare 503 came from the CPU the old way used) */
    const rnd = new Uint8Array(PART + 7); for (let i = 0; i < rnd.length; i++) rnd[i] = (i * 2654435761 >>> 13) & 255; const enc = s => new TextEncoder().encode(s), b = Buffer.from(rnd).toString('base64');
    const same = (x, y) => !!x && x.length === y.length && Buffer.from(x).equals(Buffer.from(y));
    const t0 = performance.now(), d = jsonPart(enc(JSON.stringify({ data: b }))), ms = performance.now() - t0;
    ok('song parts: a 5 MiB part as JSON decodes exactly, quickly', same(d, rnd) && ms < 400, ms);
    ok('song parts: spaces, base64url and odd lengths', same(jsonPart(enc(' { "data" : "' + b.slice(0, 400) + '" }\n')), rnd.subarray(0, 300)) && same(b64decode(enc(Buffer.from([251, 255, 190]).toString('base64url'))), [251, 255, 190]) && same(b64decode(enc('AQ==')), [1]) && same(b64decode(enc('AQI=')), [1, 2]));
    ok('song parts: other shapes still work the old way; junk is refused', same(jsonPart(enc(JSON.stringify({ n: 1, data: 'AQID' }))), [1, 2, 3]) && jsonPart(enc('{"data":"**"}')) === null && jsonPart(enc('nope')) === null && jsonPart(enc('{"data":5}')) === null); }
  const F = 'uf:fern@example.com', G = 'ug:gus@example.com', H = 'uh:hal@example.com';
  for (const [u, h] of [[F, 'fern'], [G, 'gus'], [H, 'hal']]) await call('/v1/me/handle', { as: u, body: { handle: h } });
  await call('/v1/me/profile', { as: F, method: 'PUT', body: { name: 'Fern Okoye', artist: 'Fern' } });
  const raw = async (path, as, bytes, type = 'application/octet-stream', method = 'PUT') => { const r = await mf.dispatchFetch('http://x' + path, { method, headers: { authorization: 'Bearer dev:' + as, 'content-type': type }, body: bytes }); const t = await r.text(); let j; try { j = JSON.parse(t); } catch (e) { j = t; } return { s: r.status, j, h: r.headers }; };
  const bytes = (head, n) => { const b = new Uint8Array(n); for (let i = 0; i < n; i++) b[i] = (i * 31 + 7) & 255; b.set(head); return b; };
  const ascii = s => [...s].map(c => c.charCodeAt(0));
  const mp3 = bytes([...ascii('ID3'), 3, 0, 0, 0, 0, 0, 0], 4000), wav = bytes([...ascii('RIFF'), 0, 0, 0, 0, ...ascii('WAVE')], 3000);
  ok('song: types are read from the bytes', sniffAudio(mp3).ext === 'mp3' && sniffAudio(wav).ext === 'wav' && sniffAudio(bytes(ascii('fLaC'), 64)).ext === 'flac' && sniffAudio(bytes(ascii('OggS'), 64)).ext === 'ogg'
    && sniffAudio(bytes([0, 0, 0, 32, ...ascii('ftypM4A ')], 64)).ext === 'm4a' && sniffAudio(bytes([0xff, 0xf1, 0x50], 64)).ext === 'aac' && sniffAudio(bytes([0xff, 0xfb, 0x90], 64)).ext === 'mp3'
    && sniffAudio(bytes(ascii('GIF89a'), 64)) === null && sniffAudio(bytes(ascii('<html>'), 64)) === null);
  ok('song: themes are checked', cleanTheme(null).value.kind === 'current' && cleanTheme({ kind: 'custom', accent: '#78BCFF', bg: '#06080c', text: '#eef3fa' }).value.accent === '#78bcff'
    && !!cleanTheme({ kind: 'custom', accent: 'red', bg: '#000000', text: '#ffffff' }).error && !!cleanTheme({ kind: 'weird' }).error && !!cleanTheme({ kind: 'project', accent: '#111111', bg: '#222222', text: '#333333', bg2: 'url(x)' }).error);
  /* artists only */
  let r = await call('/v1/posts/audio', { as: F, body: { size: 4000 } });
  ok('song: without the artist profile on, uploading is refused (403) with a clear message', r.s === 403 && r.j.code === 'artist_only' && /artist profile/i.test(r.j.error), r.j);
  ok('song: and posting one too', (await call('/v1/posts', { as: F, body: { song: { audio: 'AAAAAAAAAAAAAAAA', title: 'x', duration: 10 } } })).s === 403);
  ok('song: signed out is 401', (await call('/v1/posts/audio', { body: { size: 4000 } })).s === 401);
  await db.prepare("UPDATE profiles SET artist_on = 1 WHERE uid = 'uf'").run();
  ok('song: over 50 MB is refused before any upload (413)', (await call('/v1/posts/audio', { as: F, body: { size: 50 * 1024 * 1024 + 1 } })).s === 413);
  ok('song: the size is needed', (await call('/v1/posts/audio', { as: F, body: {} })).s === 400);
  /* a small MP3 in one raw part */
  r = await call('/v1/posts/audio', { as: F, body: { size: mp3.length } }); const up1 = r.j;
  ok('song: start an upload', r.s === 200 && /^[A-Za-z0-9_-]{16}$/.test(up1.id) && up1.part === PART && up1.parts === 1, r.j);
  ok('song: not audio is refused (415)', (await raw(`/v1/posts/audio/${up1.id}/1`, F, bytes(ascii('<html><script>'), mp3.length))).s === 415);
  ok('song: someone else cannot send parts to it', (await raw(`/v1/posts/audio/${up1.id}/1`, 'ug:gus@example.com', mp3)).s === 403);
  ok('song: parts go in order', (await raw(`/v1/posts/audio/${up1.id}/2`, F, mp3)).s === 409);
  r = await raw(`/v1/posts/audio/${up1.id}/1`, F, mp3); ok('song: the part goes in', r.s === 200 && r.j.type === 'audio/mpeg' && r.j.got === mp3.length, r.j);
  r = await call(`/v1/posts/audio/${up1.id}/done`, { as: F, body: {} }); ok('song: finished', r.s === 200 && r.j.audio === up1.id && r.j.type === 'audio/mpeg', r.j);
  /* a 6 MiB FLAC in two parts, the first as JSON base64 (how the desktop page sends it) */
  const big = bytes(ascii('fLaC'), PART + 1024 * 1024);
  r = await call('/v1/posts/audio', { as: F, body: { size: big.length } }); const up2 = r.j; ok('song: a bigger song comes in parts', up2.parts === 2);
  ok('song: a first part of the wrong size is refused', (await raw(`/v1/posts/audio/${up2.id}/1`, F, big.subarray(0, 1000))).s === 400);
  r = await call(`/v1/posts/audio/${up2.id}/1`, { as: F, method: 'PUT', body: { data: Buffer.from(big.subarray(0, PART)).toString('base64') } }); ok('song: a part as JSON base64', r.s === 200 && r.j.type === 'audio/flac' && r.j.got === PART, r.j);
  ok('song: finishing early is refused', (await call(`/v1/posts/audio/${up2.id}/done`, { as: F, body: {} })).s === 400);
  ok('song: more than the size is refused', (await raw(`/v1/posts/audio/${up2.id}/2`, F, bytes([1], 2 * 1024 * 1024))).s === 400);
  r = await raw(`/v1/posts/audio/${up2.id}/2`, F, big.subarray(PART)); ok('song: the last part', r.s === 200 && r.j.got === big.length);
  r = await call(`/v1/posts/audio/${up2.id}/done`, { as: F, body: {} }); ok('song: two parts make the whole song', r.s === 200 && r.j.size === big.length);
  { const row = await db.prepare('SELECT key FROM post_audio WHERE id = ?').bind(up2.id).first(), obj = await r2.get(row.key); const b = new Uint8Array(await obj.arrayBuffer());
    ok('song: R2 holds exactly the bytes sent', b.length === big.length && b[0] === big[0] && b[PART] === big[PART] && b[b.length - 1] === big[big.length - 1] && /^pub\/songs\/uf\/[a-f0-9]{24}\.flac$/.test(row.key)); }
  /* posting it */
  const theme = { kind: 'custom', accent: '#ff7a00', bg: '#1a0f08', bg2: '#06080c', text: '#fff4e8' };
  ok('song: a title is needed', (await call('/v1/posts', { as: F, body: { song: { audio: up1.id, duration: 120, theme } } })).s === 400);
  ok('song: its length is needed', (await call('/v1/posts', { as: F, body: { song: { audio: up1.id, title: 'Night Drive' } } })).s === 400);
  ok('song: a bad theme is refused', (await call('/v1/posts', { as: F, body: { song: { audio: up1.id, title: 'Night Drive', duration: 120, theme: { kind: 'custom', accent: 'javascript:x' } } } })).s === 400);
  ok('song: an upload that is not finished cannot be posted', (await call('/v1/posts', { as: F, body: { song: { audio: (await call('/v1/posts/audio', { as: F, body: { size: 5000 } })).j.id, title: 'x', duration: 10 } } })).s === 400);
  const cov = png(400, 400);
  r = await call('/v1/posts', { as: F, body: { text: 'New single out now', song: { audio: up1.id, title: 'Night Drive', duration: 187.4, theme, cover: { data: 'data:image/png;base64,' + b64(cov) } } } });
  const sp = r.j.post;
  ok('song: posted with its player data', r.s === 200 && sp.song && /^\/v1\/pub\/songs\/uf\/[a-f0-9]{24}\.mp3$/.test(sp.song.url) && sp.song.title === 'Night Drive' && sp.song.artist === 'Fern' && sp.song.duration === 187.4
    && sp.song.theme.kind === 'custom' && sp.song.theme.accent === '#ff7a00' && /^\/v1\/pub\/posts\/uf\//.test(sp.song.cover) && sp.song.plays === 0 && sp.song.saves === 0 && sp.song.saved === false, r.j);
  ok('song: an upload is used once', (await call('/v1/posts', { as: F, body: { song: { audio: up1.id, title: 'Again', duration: 10 } } })).s === 400);
  ok('song: another person cannot post your upload', await (async () => { await db.prepare("UPDATE profiles SET artist_on = 1 WHERE uid = 'uh'").run(); const x = (await call('/v1/posts', { as: H, body: { song: { audio: up2.id, title: 'Mine now', duration: 10 } } })).s === 400; await db.prepare("UPDATE profiles SET artist_on = 0 WHERE uid = 'uh'").run(); return x; })());
  r = await call('/v1/posts', { as: F, body: { song: { audio: up2.id, title: 'Plain', duration: 30 } } });
  ok('song: no theme means the viewer\'s current theme; a song alone is a post', r.s === 200 && r.j.post.song.theme.kind === 'current' && r.j.post.text === '');
  const sp2 = r.j.post;
  ok('song: shows on the profile for anyone, signed out too', (await call('/v1/u/fern/posts')).j.posts.some(p => p.id === sp.id && p.song && p.song.title === 'Night Drive'));
  /* streaming */
  { const g = await call(sp.song.url); ok('song: the audio streams publicly, cached for a year', g.s === 200 && g.h.get('content-type') === 'audio/mpeg' && g.h.get('accept-ranges') === 'bytes' && /immutable/.test(g.h.get('cache-control')) && g.j.length === mp3.length);
    const rg = await mf.dispatchFetch('http://x' + sp.song.url, { headers: { range: 'bytes=10-19' } }); const rb = new Uint8Array(await rg.arrayBuffer());
    ok('song: Range works for seeking', rg.status === 206 && rb.length === 10 && rb[0] === mp3[10] && rg.headers.get('content-range') === `bytes 10-19/${mp3.length}`);
    ok('song: an unknown song is 404', (await call('/v1/pub/songs/uf/0123456789abcdef01234567.mp3')).s === 404); }
  /* plays */
  ok('song: signed out plays are not counted (401)', (await call(`/v1/posts/${sp.id}/play`, { body: { source: 'feed' } })).s === 401);
  r = await call(`/v1/posts/${sp.id}/play`, { as: F, body: { source: 'feed' } }); ok('song: the artist\'s own plays don\'t count', r.s === 200 && r.j.counted === false && r.j.own === true);
  r = await call(`/v1/posts/${sp.id}/play`, { as: G, body: { source: 'feed' } }); ok('song: a listener\'s play counts', r.s === 200 && r.j.counted === true && r.j.plays === 1, r.j);
  r = await call(`/v1/posts/${sp.id}/play`, { as: G, body: { source: 'profile' } }); ok('song: once per listener per day', r.j.counted === false && r.j.plays === 1);
  await db.prepare("UPDATE post_plays SET day = '2000-01-01' WHERE post = ? AND uid = 'ug'").bind(sp.id).run();
  r = await call(`/v1/posts/${sp.id}/play`, { as: G, body: { source: 'library' } }); ok('song: the next day counts again', r.j.counted === true && r.j.plays === 2);
  await call(`/v1/posts/${sp.id}/play`, { as: A, body: { source: 'profile' } });
  ok('song: a post without a song has no plays', (await call(`/v1/posts/${p1.id}/play`, { as: G, body: {} })).s === 404);
  ok('song: the play count is public', (await call(`/v1/posts/${sp.id}`)).j.post.song.plays === 3);
  /* library adds */
  r = await call(`/v1/posts/${sp.id}/save`, { as: G, body: {} }); ok('song: add to library', r.s === 200 && r.j.saved === true && r.j.saves === 1);
  ok('song: adding twice counts once', (await call(`/v1/posts/${sp.id}/save`, { as: G, body: {} })).j.saves === 1);
  ok('song: the post says you added it', (await call(`/v1/posts/${sp.id}`, { as: G })).j.post.song.saved === true && (await call(`/v1/posts/${sp.id}`, { as: A })).j.post.song.saved === false);
  r = await call('/v1/me/saves', { as: G });
  ok('song: your library list has it, with its stream', r.s === 200 && r.j.saves.length === 1 && r.j.saves[0].post === sp.id && r.j.saves[0].gone === false && r.j.saves[0].song.url === sp.song.url && r.j.saves[0].title === 'Night Drive' && r.j.saves[0].artist === 'Fern', r.j);
  await call(`/v1/posts/${sp2.id}/save`, { as: G, body: {} }); await call(`/v1/posts/${sp2.id}/save`, { as: G, method: 'DELETE' });
  ok('song: remove from library', (await call('/v1/me/saves', { as: G })).j.saves.length === 1);
  /* stats: the poster only, counts only */
  r = await call(`/v1/posts/${sp.id}/stats`, { as: F });
  ok('stats: plays, unique listeners, library adds, likes', r.s === 200 && r.j.plays === 3 && r.j.listeners === 2 && r.j.saves === 1 && r.j.likes === 0, r.j);
  ok('stats: the last 7 days, day by day, and where plays came from', r.j.days === 7 && r.j.daily.length === 7 && r.j.daily[6].plays === 2 && r.j.daily[6].saves === 1 && r.j.window.plays === 2 && r.j.sources.library === 1 && r.j.sources.profile === 1, r.j);
  ok('stats: no listener identities, not even for the poster', !/"u[ag]"|gus|alice/.test(JSON.stringify(r.j)));
  ok('stats: the last 30 days', (await call(`/v1/posts/${sp.id}/stats?days=30`, { as: F })).j.daily.length === 30);
  ok('stats: nobody else sees them (404)', (await call(`/v1/posts/${sp.id}/stats`, { as: G })).s === 404 && (await call(`/v1/posts/${sp.id}/stats`)).s === 401);
  ok('stats: an admin can', (await call(`/v1/posts/${sp.id}/stats`, { as: ADMIN })).s === 200);
  r = await call('/v1/me/songs', { as: F }); ok('stats: per song for the artist profile tab', r.s === 200 && r.j.songs.length === 2 && r.j.songs.find(x => x.id === sp.id).plays === 3 && r.j.songs.find(x => x.id === sp.id).listeners === 2 && r.j.songs.find(x => x.id === sp.id).saves === 1, r.j);
  /* deleting */
  const keys = [sp.song.url.slice(4), sp.song.cover.slice(4)];
  ok('delete: the audio and cover are in R2 before', (await Promise.all(keys.map(k => r2.head(k)))).every(Boolean));
  r = await call(`/v1/posts/${sp.id}`, { as: F, method: 'DELETE' });
  ok('delete: removes the audio and the cover from R2', r.s === 200 && (await Promise.all(keys.map(k => r2.head(k)))).every(x => !x) && (await call(sp.song.url)).s === 404);
  ok('delete: its plays go', !(await db.prepare('SELECT 1 FROM post_plays WHERE post = ?').bind(sp.id).first()));
  r = await call('/v1/me/saves', { as: G }); ok('delete: library copies say it is gone instead of breaking', r.j.saves.length === 1 && r.j.saves[0].gone === true && r.j.saves[0].song === null && r.j.saves[0].title === 'Night Drive', r.j);
  /* ---------- big songs (bh-feed-earth): the post plays a compressed copy; the untouched original is private and downloadable ---------- */
  ok('original: over 500 MB is refused before any upload (413)', (await call('/v1/posts/audio', { as: F, body: { size: 500 * 1024 * 1024 + 1, original: true } })).s === 413);
  r = await call('/v1/posts/audio', { as: F, body: { size: 60 * 1024 * 1024, original: true } });
  ok('original: 60 MB (over the 50 MB song limit) can start as an original', r.s === 200 && r.j.original === true && r.j.parts === 12, r.j);
  await db.prepare('DELETE FROM post_audio WHERE id = ?').bind(r.j.id).run(); /* not sent: frees its waiting slot */
  ok('original: a song (not an original) still stops at 50 MB', (await call('/v1/posts/audio', { as: F, body: { size: 60 * 1024 * 1024, original: false } })).s === 413);
  const orig = bytes([...ascii('RIFF'), 0, 0, 0, 0, ...ascii('WAVE')], PART + 4096);
  r = await call('/v1/posts/audio', { as: F, body: { size: orig.length, original: true } }); const uo = r.j;
  r = await call(`/v1/posts/audio/${uo.id}/1`, { as: F, method: 'PUT', body: { data: b64(orig.subarray(0, PART)) } }); ok('original: parts as JSON, like the desktop app sends them', r.s === 200 && r.j.type === 'audio/wav', r.j);
  await raw(`/v1/posts/audio/${uo.id}/2`, F, orig.subarray(PART));
  r = await call(`/v1/posts/audio/${uo.id}/done`, { as: F, body: {} }); ok('original: finished, marked as an original', r.s === 200 && r.j.original === true && r.j.size === orig.length, r.j);
  const okey = (await db.prepare('SELECT key FROM post_audio WHERE id = ?').bind(uo.id).first()).key;
  ok('original: stored privately (orig/songs/<uid>/, never under pub/)', /^orig\/songs\/uf\/[a-f0-9]{24}\.wav$/.test(okey) && !!(await r2.head(okey)), okey);
  { const a = await call('/v1/pub/songs/' + okey.slice('orig/songs/'.length)), b = await call('/v1/' + okey), c = await call('/v1/' + okey, { as: G }); ok('original: no public address serves it', a.s === 404 && b.s >= 400 && c.s >= 400 && !(c.j instanceof Uint8Array), [a.s, b.s, String(b.h.get('content-type')), b.j && b.j.length]); }
  r = await call('/v1/posts/audio', { as: F, body: { size: mp3.length } }); const uc = r.j; await raw(`/v1/posts/audio/${uc.id}/1`, F, mp3); await call(`/v1/posts/audio/${uc.id}/done`, { as: F, body: {} });
  r = await call('/v1/posts/audio', { as: F, body: { size: mp3.length } }); const un = r.j; await raw(`/v1/posts/audio/${un.id}/1`, F, mp3); await call(`/v1/posts/audio/${un.id}/done`, { as: F, body: {} });
  ok('original: it can\'t be the file the post plays', (await call('/v1/posts', { as: F, body: { song: { audio: uo.id, title: 'Big', duration: 60 } } })).s === 400);
  ok('original: a normal (public) upload can\'t pose as the original', (await call('/v1/posts', { as: F, body: { song: { audio: uc.id, original: un.id, title: 'Big', duration: 60 } } })).s === 400);
  ok('original: download must be true or false', (await call('/v1/posts', { as: F, body: { song: { audio: uc.id, original: uo.id, download: 'yes', title: 'Big', duration: 60 } } })).s === 400);
  ok('original: someone else\'s original is refused', await (async () => { await db.prepare("UPDATE profiles SET artist_on = 1 WHERE uid = 'uh'").run(); const q = await call('/v1/posts/audio', { as: H, body: { size: mp3.length } }); await raw(`/v1/posts/audio/${q.j.id}/1`, H, mp3); await call(`/v1/posts/audio/${q.j.id}/done`, { as: H, body: {} });
    const x = (await call('/v1/posts', { as: H, body: { song: { audio: q.j.id, original: uo.id, title: 'Mine now', duration: 10 } } })).s === 400; await db.prepare("UPDATE profiles SET artist_on = 0 WHERE uid = 'uh'").run(); return x; })());
  r = await call('/v1/posts', { as: F, body: { text: 'The long mix', song: { audio: uc.id, original: uo.id, download: true, title: 'Long Mix', duration: 400 } } }); const bp = r.j.post;
  ok('original: posted with both files; the post says their sizes, not where the original is', r.s === 200 && bp.song.download === true && bp.song.size === mp3.length && bp.song.original && bp.song.original.size === orig.length
    && bp.song.original.type === 'audio/wav' && bp.song.original.lossless === true && !/orig\//.test(JSON.stringify(bp)) && /^\/v1\/pub\/songs\//.test(bp.song.url), r.j);
  ok('original: both uploads are used by the post', (await db.prepare("SELECT COUNT(*) n FROM post_audio WHERE post = ? AND state = 'used'").bind(bp.id).first()).n === 2);
  ok('original: a small song has none and no downloads unless allowed', sp2.song.original === null && sp2.song.download === false);
  /* downloads */
  r = await call(`/v1/posts/${bp.id}/download`, { as: G, body: { file: 'original' } }); const link = r.j.url;
  ok('download: a listener gets a link to the original, with its name and size', r.s === 200 && /^\/v1\/pub\/songdl\/[\w-]+\.[\w-]+$/.test(r.j.url) && r.j.name === 'Long Mix.wav' && r.j.size === orig.length && r.j.type === 'audio/wav' && r.j.file === 'original', r.j);
  { const g = await mf.dispatchFetch('http://x' + link), b = new Uint8Array(await g.arrayBuffer());
    ok('download: the link gives the untouched original as an attachment, not cached', g.status === 200 && b.length === orig.length && b[PART] === orig[PART] && b[b.length - 1] === orig[orig.length - 1] && /^attachment;/.test(g.headers.get('content-disposition'))
      && /Long%20Mix\.wav/.test(g.headers.get('content-disposition')) && g.headers.get('content-type') === 'audio/wav' && g.headers.get('access-control-allow-origin') === '*' && /no-store/.test(g.headers.get('cache-control'))); }
  r = await call(`/v1/posts/${bp.id}/download`, { as: G, body: { file: 'song' } });
  ok('download: or the compressed song', r.s === 200 && r.j.name === 'Long Mix.mp3' && r.j.size === mp3.length && r.j.file === 'song' && (await call(r.j.url)).j.length === mp3.length, r.j);
  ok('download: signed out works for a public post', (await call(`/v1/posts/${bp.id}/download`, { body: { file: 'original' } })).s === 200);
  ok('download: a changed or made-up link is refused', (await call(link.slice(0, -2) + (link.slice(-2) === 'AA' ? 'BB' : 'AA'))).s === 404 && (await call('/v1/pub/songdl/abc.def')).s === 404 && (await call('/v1/pub/songdl/x')).s === 404);
  ok('download: only POST asks for a link', (await call(`/v1/posts/${bp.id}/download`, { as: G })).s === 405);
  r = await call(`/v1/posts/${sp2.id}/download`, { as: G, body: {} }); ok('download: refused when the artist doesn\'t allow it (403)', r.s === 403 && r.j.code === 'no_download' && /allow/.test(r.j.error), r.j);
  ok('download: the artist can always download their own song', (await call(`/v1/posts/${sp2.id}/download`, { as: F, body: {} })).s === 200);
  ok('download: a song without an original has none to give (404)', (await call(`/v1/posts/${sp2.id}/download`, { as: F, body: { file: 'original' } })).s === 404);
  ok('download: a post without a song is 404', (await call(`/v1/posts/${p1.id}/download`, { as: G, body: {} })).s === 404);
  await call('/v1/block/gus', { as: F, body: {} });
  ok('download: a block stops new links, as if the post weren\'t there (404)', (await call(`/v1/posts/${bp.id}/download`, { as: G, body: { file: 'original' } })).s === 404);
  ok('download: and links made before the block', (await call(link)).s === 404);
  await call('/v1/block/gus', { as: F, method: 'DELETE' });
  ok('download: after unblocking, the link works again (it is checked each time)', (await call(link)).s === 200);
  await call('/v1/me/profile', { as: F, method: 'PUT', body: { private: true } });
  ok('download: a private profile: not for people who don\'t follow it, signed out included', (await call(`/v1/posts/${bp.id}/download`, { as: G, body: {} })).s === 404 && (await call(`/v1/posts/${bp.id}/download`, { body: {} })).s === 404 && (await call(link)).s === 404);
  ok('download: but for the artist', (await call(`/v1/posts/${bp.id}/download`, { as: F, body: { file: 'original' } })).s === 200);
  await call('/v1/me/profile', { as: F, method: 'PUT', body: { private: false } });
  r = await call(`/v1/posts/${bp.id}`, { as: F, method: 'DELETE' });
  ok('delete: the original goes from R2 with the post', r.s === 200 && !(await r2.head(okey)));
  ok('delete: its download links stop working', (await call(link)).s === 404);
  await db.prepare('DELETE FROM post_audio WHERE id = ?').bind(un.id).run();
  /* an original started but never sent goes after a day too */
  r = await call('/v1/posts/audio', { as: F, body: { size: orig.length, original: true } }); await db.prepare('UPDATE post_audio SET created = ? WHERE id = ?').bind(Date.now() - 2 * 864e5, r.j.id).run(); const lostO = r.j.id;
  /* unused uploads go after a day */
  r = await call('/v1/posts/audio', { as: F, body: { size: mp3.length } }); await raw(`/v1/posts/audio/${r.j.id}/1`, F, mp3); await call(`/v1/posts/audio/${r.j.id}/done`, { as: F, body: {} });
  const left = await db.prepare('SELECT key FROM post_audio WHERE id = ?').bind(r.j.id).first();
  await db.prepare('UPDATE post_audio SET created = ? WHERE id = ?').bind(Date.now() - 2 * 864e5, r.j.id).run();
  const n = await postsCleanup({ DB: db, FILES: r2 }); ok('cleanup: an upload never posted is deleted after a day', n >= 1 && !(await r2.head(left.key)) && !(await db.prepare('SELECT 1 FROM post_audio WHERE id = ?').bind(r.j.id).first()));
  ok('cleanup: an original never sent goes too', !(await db.prepare('SELECT 1 FROM post_audio WHERE id = ?').bind(lostO).first()));
  ok('cleanup: posted songs stay', !!(await r2.head(sp2.song.url.slice(4))));
  /* owner: after a few failed posts, "Too many songs waiting to be posted" blocked every new song. The oldest waiting uploads now make room */
  const ids = []; for (let i = 0; i < 7; i++) { r = await call('/v1/posts/audio', { as: F, body: { size: mp3.length } }); ids.push(r.s === 200 && r.j.id); if (i < 6) { await raw(`/v1/posts/audio/${r.j.id}/1`, F, mp3); await call(`/v1/posts/audio/${r.j.id}/done`, { as: F, body: {} }); } }
  ok('uploads: songs never posted don\'t block new ones', ids.every(Boolean), ids);
  const wait = (await db.prepare("SELECT id FROM post_audio WHERE uid = (SELECT uid FROM post_audio WHERE id = ?) AND state != 'used'").bind(ids[6]).all()).results.map(x => x.id);
  ok('uploads: at most 5 wait, the newest kept', wait.length <= 5 && wait.includes(ids[6]) && !wait.includes(ids[0]), wait); }

/* ---------- the Social sidebar: Explore and Notifications ---------- */
{ const J = 'uj:jo@example.com', K = 'uk:kim@example.com', L = 'ul:lou@example.com';
  for (const [u, h] of [[J, 'jo'], [K, 'kim'], [L, 'lou']]) await call('/v1/me/handle', { as: u, body: { handle: h } });
  await call('/v1/me/profile', { as: L, method: 'PUT', body: { private: true } });
  const pj = (await call('/v1/posts', { as: J, body: { text: 'jo says hi' } })).j.post, pl = (await call('/v1/posts', { as: L, body: { text: 'lou, private' } })).j.post;
  let r = await call('/v1/explore');
  ok('explore: recent public posts, signed out too', r.s === 200 && r.j.posts.some(p => p.id === pj.id) && !r.j.posts.some(p => p.id === pl.id) && Array.isArray(r.j.people) && Array.isArray(r.j.songs), r.j);
  ok('explore: no replies in it', !r.j.posts.some(p => p.reply_to));
  r = await call('/v1/explore', { as: K });
  ok('explore: people to follow leave out yourself and people you follow', r.j.people.some(x => x.handle === 'jo') && !r.j.people.some(x => x.handle === 'kim'));
  await call('/v1/follow/jo', { as: K, body: {} });
  ok('explore: once followed, they are not suggested', !(await call('/v1/explore', { as: K })).j.people.some(x => x.handle === 'jo'));
  ok('explore: the next page has no suggestions', (await call('/v1/explore?cursor=' + encodeURIComponent(r.j.next || '1-AAAAAAAAAAAAAAAA'), { as: K })).j.people === undefined);
  ok('explore: the most played songs', (await call('/v1/explore')).j.songs.some(p => p.song && p.song.title === 'Plain'));
  await call('/v1/posts/' + pj.id + '/like', { as: K, body: {} });
  await call('/v1/posts', { as: K, body: { text: 'nice, jo', reply_to: pj.id } });
  await call('/v1/follow/lou', { as: J, body: {} }); await call('/v1/follow/lou', { as: K, body: {} });
  await call('/v1/posts/' + pj.id + '/like', { as: J, body: {} }); // your own like is not news
  ok('notifications: signed out is 401', (await call('/v1/notifications')).s === 401);
  r = await call('/v1/notifications', { as: J });
  const kinds = r.j.items.map(x => x.kind);
  ok('notifications: a like, a reply and a new follower, newest first', r.s === 200 && kinds.includes('like') && kinds.includes('reply') && kinds.includes('follow') && r.j.items.every((x, i, a) => !i || a[i - 1].at >= x.at), r.j);
  ok('notifications: who did it and on which post', (x => x && x.who.handle === 'kim' && x.post.id === pj.id && /jo says hi/.test(x.post.text))(r.j.items.find(x => x.kind === 'like')) && (x => x && x.reply.text === 'nice, jo')(r.j.items.find(x => x.kind === 'reply')));
  ok('notifications: your own like is not in it', r.j.items.filter(x => x.kind === 'like').every(x => x.who.handle !== 'jo'));
  r = await call('/v1/notifications', { as: L }); ok('notifications: follow requests to a private profile', r.j.items.filter(x => x.kind === 'request').length === 2, r.j);
  await call('/v1/block/kim', { as: J, body: {} });
  ok('notifications: a block hides them both ways', !(await call('/v1/notifications', { as: J })).j.items.some(x => x.who.handle === 'kim'));
  await call('/v1/block/kim', { as: J, method: 'DELETE' }); }
/* ---------- founders (bh-feed-earth): @sxteenways and @tamed carry founder: true wherever a person is described ---------- */
{ const { FOUNDERS, isFounder } = await import('../src/profiles.js'); const T = 'ut:tamed@example.com', V = 'uv:vera@example.com', W = 'uw:wes@example.com';
  for (const [u, h] of [[T, 'tamed'], [V, 'vera'], [W, 'wes']]) await call('/v1/me/handle', { as: u, body: { handle: h } });
  await db.prepare("UPDATE profiles SET verified = 1, artist_on = 1, artist = 'Tamed' WHERE handle IN ('tamed', 'vera')").run();
  ok('founders: the list is in one place', FOUNDERS.join() === 'sxteenways,tamed,scarz' && isFounder('Tamed') && isFounder('scarz') && !isFounder('vera') && !isFounder(null));
  let r = await call('/v1/u/tamed'); ok('founders: a founder\'s profile says founder (and still verified)', r.s === 200 && r.j.profile ? r.j.profile.founder === true : r.j.founder === true, r.j);
  const prof = x => x.profile || x;
  ok('founders: a verified person who isn\'t a founder: verified only', (x => x.verified === true && x.founder === false)(prof((await call('/v1/u/vera')).j)));
  ok('founders: everyone else: neither', (x => x.verified === false && x.founder === false)(prof((await call('/v1/u/wes')).j)));
  ok('founders: your own profile says it too', (await call('/v1/me/profile', { as: T })).j.profile.founder === true);
  const tp = (await call('/v1/posts', { as: T, body: { text: 'Hello from a founder' } })).j.post, vp = (await call('/v1/posts', { as: V, body: { text: 'Hello from vera' } })).j.post;
  ok('founders: post authors', tp.author.founder === true && vp.author.founder === false && vp.author.verified === true, [tp.author, vp.author]);
  ok('founders: in a post read signed out', (await call('/v1/posts/' + tp.id)).j.post.author.founder === true);
  ok('founders: in profile post lists', (await call('/v1/u/tamed/posts')).j.posts.every(p => p.author.founder === true));
  await call('/v1/follow/tamed', { as: W, body: {} }); await call('/v1/follow/wes', { as: T, body: {} }); await call('/v1/posts/' + vp.id + '/like', { as: T, body: {} });
  ok('founders: in follower lists', (await call('/v1/u/wes/followers')).j.users.find(x => x.handle === 'tamed').founder === true && (await call('/v1/u/tamed/followers')).j.users.find(x => x.handle === 'wes').founder === false);
  ok('founders: in notifications', (await call('/v1/notifications', { as: V })).j.items.find(x => x.who.handle === 'tamed').who.founder === true);
  r = await call('/v1/search?type=users&q=tamed', { as: W }); ok('founders: in search results', r.s === 200 && r.j.users.find(x => x.handle === 'tamed').founder === true, r.j);
  ok('founders: in Explore\'s people to follow', ((await call('/v1/explore', { as: V })).j.people.find(x => x.handle === 'tamed') || {}).founder === true);
  ok('founders: in quoted posts', (await call('/v1/posts', { as: W, body: { text: 'look', quote: tp.id } })).j.post.quote.author.founder === true);
  r = await call('/v1/artist/tamed'); ok('founders: on the artist page', r.s === 200 && r.j.founder === true && (await call('/v1/artist/vera')).j.founder === false, r.j); }

/* ---------- before the database update: a clear 503, not "Server error" ---------- */
{ await db.prepare('DROP TABLE post_plays').run();
  const r = await call('/v1/explore'); ok('not ready: a missing table answers 503 "The feed isn\'t available yet"', r.s === 503 && r.j.code === 'feed_not_ready' && /isn't available yet/.test(r.j.error), r);
  ok('not ready: other routes still work', (await call('/v1/u/jo')).s === 200); }

console.log(fails ? `\n${fails} failed` : '\nall passed'); await mf.dispose(); process.exit(fails ? 1 : 0);
