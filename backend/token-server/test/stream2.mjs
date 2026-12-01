import { Miniflare } from 'miniflare';
import { readFileSync } from 'node:fs';
let fails = 0; const ok = (name, v, info) => { console.log((v ? 'PASS ' : 'FAIL ') + name + (!v && info !== undefined ? '  ' + JSON.stringify(info).slice(0, 500) : '')); if (!v) fails++; };
const { privateKey } = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
const TOKEN_KEY = JSON.stringify(await crypto.subtle.exportKey('jwk', privateKey));
const mf = new Miniflare({ modules: true, modulesRoot: new URL('../../..', import.meta.url).pathname, modulesRules: [{ type: 'ESModule', include: ['**/*.js'] }], scriptPath: new URL('../src/index.js', import.meta.url).pathname, compatibilityDate: '2024-11-01',
  d1Databases: ['DB'], r2Buckets: ['FILES'], bindings: { TOKEN_KEY, DEV_AUTH: '1', FIREBASE_PROJECT: 'compass-b7b11', ADMIN_EMAILS: 'admin@example.com' } });
const db = await mf.getD1Database('DB');
for (const st of readFileSync(new URL('../schema.sql', import.meta.url), 'utf8').replace(/--.*$/gm, '').split(';').map(s => s.trim()).filter(Boolean)) await db.prepare(st).run();
const call = async (path, { as, body, method } = {}) => { const r = await mf.dispatchFetch('http://x' + path, { method: method || (body !== undefined ? 'POST' : 'GET'), headers: { ...(as ? { authorization: 'Bearer dev:' + as } : {}), 'content-type': 'application/json' }, body: body !== undefined ? JSON.stringify(body) : undefined });
  const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch (e) { } return { s: r.status, j, t, h: r.headers }; };
// Ideas batch (migration 038): genre chats, official artist communities, Regional and Global Stream, For you circle, CMP Veterans, seasons, and their admin controls.
const ADMIN = 'a1:admin@example.com', NOVA = 'u1:nova@example.com', BEX = 'u2:bex@example.com', CLEO = 'u3:cleo@example.com', DAN = 'u4:dan@example.com', ELI = 'u5:eli@example.com', FAY = 'u6:fay@example.com', NOH = 'u9:n@example.com';
for (const [u, h] of [[NOVA, 'nova'], [BEX, 'bex'], [CLEO, 'cleo'], [DAN, 'dan'], [ELI, 'eli'], [FAY, 'fay']]) await call('/v1/me/handle', { as: u, body: { handle: h } });
await call('/v1/me/handle', { as: ADMIN, body: { handle: 'boss' } });
const uid = h => db.prepare('SELECT uid FROM profiles WHERE handle = ?').bind(h).first().then(r => r.uid);
await db.prepare("UPDATE profiles SET artist_on = 1, artist = 'Nova' WHERE handle = 'nova'").run();
await db.prepare("UPDATE profiles SET artist_on = 1, artist = 'Bex' WHERE handle = 'bex'").run();
const song = t => JSON.stringify({ key: 'pub/songs/x/' + t + '.mp3', type: 'audio/mpeg', title: t, duration: 200, size: 1000 });
const now = Date.now();

/* ---------- 1. genre chats ---------- */
let r = await call('/v1/communities?tab=genres');
ok('genre chats: one per genre, made by the system, signed out too', r.s === 200 && r.j.communities.length === 13 && r.j.communities.every(c => c.kind === 'genre' && c.official && c.owner.system && c.owner.handle === null), r.j);
ok('genre chats: the names are the genre list', r.j.communities.map(c => c.name).includes('Hip-Hop/Rap') && r.j.communities.map(c => c.name).includes('R&B') && r.j.communities[0].slug.startsWith('genre-'));
ok('genre chats: not in Discover or Official', (await call('/v1/communities')).j.communities.length === 0 && (await call('/v1/communities?tab=official')).j.communities.length === 0);
ok('genre chats: asking twice makes no duplicates', (await call('/v1/communities?tab=genres')).j.communities.length === 13);
r = await call('/v1/communities', { as: CLEO, body: { name: 'Cleo Beats', about: 'Beats.' } }); const CLEO_C = r.j.community;
ok('a person makes their own community', r.s === 200 && CLEO_C.kind === 'community');
ok('joining a genre chat while you own a community is fine (it is a chat, not your collective)', (await call('/v1/communities/genre-hip-hop-rap/join', { as: CLEO, body: {} })).j.role === 'member');
ok('...and you can be in several genre chats', (await call('/v1/communities/genre-jazz/join', { as: CLEO, body: {} })).j.role === 'member' && (await call('/v1/communities?tab=mine', { as: CLEO })).j.communities.length === 3);
ok('your community badge is still your own community, never a genre chat', (await call('/v1/me/community', { as: CLEO })).j.community.slug === 'cleo-beats');
ok('a genre chat does not block joining a real community', (await call('/v1/communities/cleo-beats/join', { as: DAN, body: {} })).j.role === 'member' && (await call('/v1/communities/genre-pop/join', { as: DAN, body: {} })).j.role === 'member' && (await call('/v1/me/community', { as: DAN })).j.community.slug === 'cleo-beats');
ok('the member count follows', (await call('/v1/communities/genre-hip-hop-rap')).j.community.members === 1);
r = await call('/v1/posts', { as: CLEO, body: { text: 'Anyone mixing 808s?', community: 'genre-hip-hop-rap' } }); const GP = r.j.post;
ok('a member posts into a genre chat; it shows in its feed', r.s === 200 && (await call('/v1/communities/genre-hip-hop-rap/posts')).j.posts[0].id === GP.id, r.j);
ok('posting needs joining', (await call('/v1/posts', { as: ELI, body: { text: 'hi', community: 'genre-hip-hop-rap' } })).s === 403);
ok('leave a genre chat', (await call('/v1/communities/genre-jazz/leave', { as: CLEO, body: {} })).j.ok && (await call('/v1/communities/genre-jazz')).j.community.members === 0);
ok('a genre chat cannot be marked official again', (await call('/v1/communities/genre-pop', { as: DAN, method: 'PUT', body: { official: true } })).s === 403);
{ const g = (await call('/v1/admin/genres', { as: ADMIN })).j;
  ok('admin: the genre list and the chats', g.genres.length === 13 && g.chats.length === 13 && g.defaults.length === 13, g);
  ok('admin: only admins', (await call('/v1/admin/genres', { as: CLEO })).s === 403 && (await call('/v1/admin/genres', { as: CLEO, body: { genres: ['x'] } })).s === 403 && (await call('/v1/admin/genres')).s === 401);
  ok('admin: a bad list is refused', (await call('/v1/admin/genres', { as: ADMIN, body: { genres: [] } })).s === 400 && (await call('/v1/admin/genres', { as: ADMIN, body: { genres: 'x' } })).s === 400 && (await call('/v1/admin/genres', { as: ADMIN, body: { genres: ['y'.repeat(41)] } })).s === 400);
  ok('admin: edit the list: a new genre gets its chat, a dropped one goes away', (await call('/v1/admin/genres', { as: ADMIN, body: { genres: ['Hip-Hop/Rap', 'Pop', 'Afrobeats'] } })).j.ok
    && (await call('/v1/communities?tab=genres')).j.communities.map(c => c.name).join() === 'Afrobeats,Hip-Hop/Rap,Pop' && (await call('/v1/communities/genre-jazz')).s === 404);
  ok('admin: put the list back and the old chat returns with its members', (await call('/v1/admin/genres', { as: ADMIN, body: { genres: ['Hip-Hop/Rap', 'Pop', 'Jazz', 'Afrobeats'] } })).j.ok && (await call('/v1/communities/genre-jazz')).s === 200 && (await call('/v1/communities/genre-hip-hop-rap')).j.community.members === 1);
  const pop = (await call('/v1/admin/genres', { as: ADMIN })).j.chats.find(c => c.slug === 'genre-pop');
  ok('admin: take a genre chat down; it stays down when the list is saved again', (await call('/v1/admin/communities/' + pop.id, { as: ADMIN, body: { removed: true } })).j.ok && (await call('/v1/admin/genres', { as: ADMIN, body: { genres: ['Hip-Hop/Rap', 'Pop', 'Jazz', 'Afrobeats'] } })).j.ok && (await call('/v1/communities/genre-pop')).s === 404 && !(await call('/v1/communities?tab=genres')).j.communities.some(c => c.slug === 'genre-pop'));
  await call('/v1/admin/communities/' + pop.id, { as: ADMIN, body: { removed: false } });
  ok('admin: the communities list says which are genre chats', (await call('/v1/admin/communities', { as: ADMIN })).j.communities.some(c => c.kind === 'genre')); }

/* ---------- 2. artist official communities ---------- */
r = await call('/v1/communities', { as: NOVA, body: { name: 'Nova Fans', about: 'Fans of Nova.' } }); const NC = r.j.community;
ok('an artist makes a community; it is not official yet', r.s === 200 && NC.official === false);
ok('only the owner can mark it official', (await call('/v1/communities/nova-fans/join', { as: ELI, body: {} })).j.ok && (await call('/v1/communities/nova-fans', { as: ELI, method: 'PUT', body: { official: true } })).s === 403);
ok('a non-artist cannot mark theirs official', (await call('/v1/communities/cleo-beats', { as: CLEO, method: 'PUT', body: { official: true } })).s === 403);
ok('official must be true or false', (await call('/v1/communities/nova-fans', { as: NOVA, method: 'PUT', body: { official: 'yes' } })).s === 400);
r = await call('/v1/communities/nova-fans', { as: NOVA, method: 'PUT', body: { official: true } });
ok('the artist marks their community official', r.s === 200 && r.j.community.official === true && r.j.community.owner.name === 'Nova', r.j);
ok('it shows in the Official tab and first in Discover', (await call('/v1/communities?tab=official')).j.communities.map(c => c.slug).join() === 'nova-fans' && (await call('/v1/communities')).j.communities[0].slug === 'nova-fans');
ok('its members carry the official badge', (await call('/v1/me/community', { as: ELI })).j.community.official === true);
r = await call('/v1/u/nova', { as: CLEO });
ok('the artist\'s profile links to it', r.j.profile.official_community && r.j.profile.official_community.slug === 'nova-fans' && r.j.profile.official_community.members === 2 && (await call('/v1/u/nova')).j.profile.official_community.slug === 'nova-fans', r.j);
ok('a profile with none says null', (await call('/v1/u/bex')).j.profile.official_community === null);
r = await call('/v1/communities', { as: NOVA, body: { name: 'Nova Two' } });
ok('only one official community per artist', r.s === 409 || (await call('/v1/communities/nova-two', { as: NOVA, method: 'PUT', body: { official: true } })).s === 409, r.j);
ok('the artist takes the mark off; the link goes', (await call('/v1/communities/nova-fans', { as: NOVA, method: 'PUT', body: { official: false } })).j.community.official === false && (await call('/v1/u/nova')).j.profile.official_community === null);
await call('/v1/communities/nova-fans', { as: NOVA, method: 'PUT', body: { official: true } });
ok('admin: take the mark away and give it back', (await call('/v1/admin/communities/' + NC.id, { as: ADMIN, body: { official: false } })).j.ok && (await call('/v1/communities/nova-fans')).j.community.official === false && (await call('/v1/admin/communities/' + NC.id, { as: ADMIN, body: { official: true } })).j.ok && (await call('/v1/communities/nova-fans')).j.community.official === true);
ok('admin: official must be a boolean', (await call('/v1/admin/communities/' + NC.id, { as: ADMIN, body: { official: 1 } })).s === 400);

/* ---------- 3. Regional ---------- */
ok('regions: the picker list', await (async () => { const g = (await call('/v1/regions')).j; return g.countries.some(c => c.code === 'US' && c.name === 'United States') && g.countries.length > 200 && g.states.US.length === 51 && !g.countries.some(c => c.code === 'XX'); })());
ok('region needs sign-in', (await call('/v1/me/region')).s === 401 && (await call('/v1/stream/region')).s === 401);
ok('a country must be real; a state must be on the list', (await call('/v1/me/region', { as: CLEO, body: { country: 'ZZ' } })).s === 400 && (await call('/v1/me/region', { as: CLEO, body: { country: 'usa' } })).s === 400 && (await call('/v1/me/region', { as: CLEO, body: { country: 'US', state: 'ZZ' } })).s === 400 && (await call('/v1/me/region', { as: CLEO, body: { country: 'FR', state: 'CA' } })).s === 400);
ok('no region yet: the view says so', (await call('/v1/stream/region', { as: CLEO })).j.region === null && (await call('/v1/me/region', { as: CLEO })).j.region === null);
r = await call('/v1/me/region', { as: CLEO, body: { country: 'us', state: 'ca' } });
ok('pick country and state', r.j.ok && r.j.region.country === 'US' && r.j.region.state === 'CA' && r.j.region.name === 'California, United States', r.j);
for (const [u, c, s] of [[DAN, 'US', 'CA'], [ELI, 'US', 'NY'], [FAY, 'FR', null], [BEX, 'US', 'CA']]) await call('/v1/me/region', { as: u, body: { country: c, state: s } });
const mk = async (id, h, text, sg) => db.prepare('INSERT INTO posts (id, uid, text, created, song) VALUES (?, ?, ?, ?, ?)').bind(id, await uid(h), text, now - 1000 * (Math.random() * 500 | 0), sg || null).run();
await mk('RGdan0000000001x', 'dan', 'dan in california'); await mk('RGbex0000000001x', 'bex', 'bex song in california', song('Golden State')); await mk('RGeli0000000001x', 'eli', 'eli in new york'); await mk('RGfay0000000001x', 'fay', 'fay in france'); await mk('RGcleo000000001x', 'cleo', 'cleo mine'); await mk('RGnone000000001x', 'nova', 'nova has no region');
r = await call('/v1/stream/region', { as: CLEO });
ok('Regional (a state picked): posts and songs from people in your state only, not your own', r.s === 200 && r.j.on && r.j.region.state === 'CA' && r.j.posts.map(p => p.id).sort().join() === 'RGbex0000000001x,RGdan0000000001x' && r.j.posts.find(p => p.song), r.j);
await call('/v1/me/region', { as: CLEO, body: { country: 'US' } });
ok('Regional (country only): the whole country', (await call('/v1/stream/region', { as: CLEO })).j.posts.map(p => p.id).sort().join() === 'RGbex0000000001x,RGdan0000000001x,RGeli0000000001x');
await db.prepare("UPDATE profiles SET private = 1 WHERE handle = 'eli'").run();
ok('private profiles never show in Regional', !(await call('/v1/stream/region', { as: CLEO })).j.posts.some(p => p.id.startsWith('RGeli')));
await db.prepare("INSERT INTO blocks (uid, blocked, at) VALUES (?, ?, ?)").bind(await uid('cleo'), await uid('dan'), now).run();
ok('a blocked person is left out', !(await call('/v1/stream/region', { as: CLEO })).j.posts.some(p => p.id.startsWith('RGdan')) && (await call('/v1/stream/region', { as: CLEO })).j.posts.length === 1);
await db.prepare('DELETE FROM blocks').run();
ok('clear the region', (await call('/v1/me/region', { as: FAY, body: { country: null } })).j.region === null && (await db.prepare("SELECT region_state s FROM profiles WHERE handle = 'fay'").first()).s === null);
ok('the public profile carries no region', !JSON.stringify((await call('/v1/u/dan', { as: CLEO })).j).includes('region'));
{ const g = (await call('/v1/admin/stream/regions', { as: ADMIN })).j;
  ok('admin: how many people picked each region (never who)', g.on && g.regions.some(x => x.country === 'US' && x.state === 'CA' && x.people === 2 && x.name === 'California, United States') && !JSON.stringify(g).includes('dan'), g);
  ok('admin: only admins', (await call('/v1/admin/stream/regions', { as: CLEO })).s === 403);
  ok('admin: turn Regional off', (await call('/v1/admin/stream/global/settings', { as: ADMIN, body: { regional_on: false } })).j.ok && (await call('/v1/stream/region', { as: CLEO })).j.on === false && (await call('/v1/stream/region', { as: CLEO })).j.posts.length === 0);
  await call('/v1/admin/stream/global/settings', { as: ADMIN, body: { regional_on: true } }); }

/* ---------- 4. Global ---------- */
ok('Global needs sign-in and a username', (await call('/v1/stream/global')).s === 401 && (await call('/v1/stream/global', { as: NOH, body: { text: 'hi' } })).s === 409);
r = await call('/v1/stream/global', { as: CLEO });
ok('the room: on, with slow mode, empty', r.s === 200 && r.j.on && r.j.slow === 10 && r.j.messages.length === 0 && r.j.me.muted === null && r.j.max === 280, r.j);
ok('empty and over-long messages are refused', (await call('/v1/stream/global', { as: CLEO, body: { text: '   ' } })).s === 400 && (await call('/v1/stream/global', { as: CLEO, body: { text: 'x'.repeat(281) } })).s === 400);
r = await call('/v1/stream/global', { as: CLEO, body: { text: '  hello   world \u0007 ' } }); const GM = r.j.message;
ok('say something: cleaned, with the author', r.s === 200 && GM.text === 'hello world' && GM.author.handle === 'cleo' && GM.mine === true, r.j);
ok('slow mode: the next one waits', await (async () => { const s = await call('/v1/stream/global', { as: CLEO, body: { text: 'again' } }); return s.s === 429 && s.j.code === 'slow' && s.j.retryAfter >= 1 && s.j.retryAfter <= 10; })());
await call('/v1/admin/stream/global/settings', { as: ADMIN, body: { slow: 0 } });
ok('a repeat of the same text within a minute is refused', (await call('/v1/stream/global', { as: CLEO, body: { text: 'hello world' } })).s === 409);
await new Promise(r => setTimeout(r, 5));
ok('others see it; after= gives only newer ones', (await call('/v1/stream/global', { as: DAN, body: { text: 'hi cleo' } })).j.ok && (await call('/v1/stream/global', { as: ELI })).j.messages.map(m => m.text).join('|') === 'hello world|hi cleo' && (await call('/v1/stream/global?after=' + GM.created, { as: ELI })).j.messages.map(m => m.text).join('|') === 'hi cleo');
ok('a person can take down their own message, nobody else\'s', (await call('/v1/stream/global/' + GM.id, { as: DAN, method: 'DELETE' })).s === 404 && (await call('/v1/stream/global/' + GM.id, { as: CLEO, method: 'DELETE' })).j.ok && (await call('/v1/stream/global', { as: ELI })).j.messages.length === 1);
await db.prepare("INSERT INTO blocks (uid, blocked, at) VALUES (?, ?, ?)").bind(await uid('eli'), await uid('dan'), now).run();
ok('blocked people are left out of your view', (await call('/v1/stream/global', { as: ELI })).j.messages.length === 0 && (await call('/v1/stream/global', { as: CLEO })).j.messages.length === 1);
await db.prepare('DELETE FROM blocks').run();
{ const g = (await call('/v1/admin/stream/global', { as: ADMIN })).j;
  ok('admin: the room, settings, messages with their authors, mutes', g.settings.on && g.settings.slow === 0 && g.settings.regional_on && g.settings.circle_on && g.messages.length === 2 && g.messages.some(m => m.handle === 'cleo' && m.removed) && Array.isArray(g.mutes), g);
  ok('admin: only admins', (await call('/v1/admin/stream/global', { as: CLEO })).s === 403 && (await call('/v1/admin/stream/global/mute', { as: CLEO, body: { handle: 'dan', kind: 'ban' } })).s === 403 && (await call('/v1/admin/stream/global/clear', { as: CLEO, body: {} })).s === 403);
  ok('admin: slow mode is checked', (await call('/v1/admin/stream/global/settings', { as: ADMIN, body: { slow: -1 } })).s === 400 && (await call('/v1/admin/stream/global/settings', { as: ADMIN, body: { slow: 601 } })).s === 400 && (await call('/v1/admin/stream/global/settings', { as: ADMIN, body: { on: 'x' } })).s === 400 && (await call('/v1/admin/stream/global/settings', { as: ADMIN, body: {} })).s === 400);
  ok('admin: mute for a time', (await call('/v1/admin/stream/global/mute', { as: ADMIN, body: { handle: 'dan', kind: 'mute', minutes: 30, note: 'spam' } })).j.ok && (await call('/v1/stream/global', { as: DAN, body: { text: 'muted?' } })).j.code === 'mute' && (await call('/v1/stream/global', { as: DAN })).j.me.muted.kind === 'mute');
  ok('admin: a mute needs a length; a kind is needed', (await call('/v1/admin/stream/global/mute', { as: ADMIN, body: { handle: 'dan', kind: 'mute' } })).s === 400 && (await call('/v1/admin/stream/global/mute', { as: ADMIN, body: { handle: 'dan', kind: 'x' } })).s === 400 && (await call('/v1/admin/stream/global/mute', { as: ADMIN, body: { handle: 'nobody', kind: 'ban' } })).s === 404);
  await db.prepare('UPDATE global_mutes SET until = ? WHERE uid = ?').bind(Date.now() - 1000, await uid('dan')).run();
  ok('admin: a mute that has run out lets them write again', (await call('/v1/stream/global', { as: DAN, body: { text: 'back again' } })).j.ok);
  ok('admin: ban; unban', (await call('/v1/admin/stream/global/mute', { as: ADMIN, body: { handle: 'dan', kind: 'ban', note: 'abuse' } })).j.ok && (await call('/v1/stream/global', { as: DAN, body: { text: 'banned?' } })).j.code === 'ban' && (await call('/v1/admin/stream/global', { as: ADMIN })).j.mutes.some(m => m.handle === 'dan' && m.kind === 'ban' && m.active)
    && (await call('/v1/admin/stream/global/unmute', { as: ADMIN, body: { handle: 'dan' } })).j.ok && (await call('/v1/stream/global', { as: DAN, body: { text: 'unbanned' } })).j.ok);
  const last = (await call('/v1/stream/global', { as: CLEO })).j.messages.find(m => m.text === 'unbanned');
  ok('admin: take one message down and put it back', (await call('/v1/admin/stream/global/messages/' + last.id, { as: ADMIN, body: {} })).j.ok && !(await call('/v1/stream/global', { as: CLEO })).j.messages.some(m => m.id === last.id) && (await call('/v1/admin/stream/global/messages/' + last.id, { as: ADMIN, body: { removed: false } })).j.ok && (await call('/v1/stream/global', { as: CLEO })).j.messages.some(m => m.id === last.id) && (await call('/v1/admin/stream/global/messages/ffffffffffffffff', { as: ADMIN, body: {} })).s === 404);
  ok('admin: slow mode on again; admins are not held by it', (await call('/v1/admin/stream/global/settings', { as: ADMIN, body: { slow: 30 } })).j.slow === 30 && (await call('/v1/stream/global', { as: DAN, body: { text: 'one more' } })).s === 429 && (await call('/v1/stream/global', { as: ADMIN, body: { text: 'admin one' } })).j.ok && (await call('/v1/stream/global', { as: ADMIN, body: { text: 'admin two' } })).j.ok);
  ok('admin: close the room', (await call('/v1/admin/stream/global/settings', { as: ADMIN, body: { on: false } })).j.ok && (await call('/v1/stream/global', { as: CLEO })).j.messages.length === 0 && (await call('/v1/stream/global', { as: CLEO, body: { text: 'closed?' } })).s === 403);
  await call('/v1/admin/stream/global/settings', { as: ADMIN, body: { on: true, slow: 0 } });
  ok('admin: clear the room', (await call('/v1/admin/stream/global/clear', { as: ADMIN, body: {} })).j.removed >= 3 && (await call('/v1/stream/global', { as: CLEO })).j.messages.length === 0 && (await call('/v1/admin/stream/global', { as: ADMIN })).j.messages.every(m => m.removed)); }

/* ---------- 5. For you: followed by people you follow ---------- */
const follow = async (a, b) => db.prepare("INSERT OR REPLACE INTO follows (follower, followee, at, state) VALUES (?, ?, ?, 'ok')").bind(await uid(a), await uid(b), now).run();
await db.prepare('DELETE FROM posts').run();
await follow('cleo', 'dan'); await follow('cleo', 'eli'); await follow('dan', 'fay'); await follow('eli', 'fay'); await follow('dan', 'bex');
await db.prepare("UPDATE profiles SET private = 0").run();
await mk('FYfay0000000001x', 'fay', 'fay is in my circle', song('Circle Song')); await mk('FYbex0000000001x', 'bex', 'bex via one friend'); await mk('FYdan0000000001x', 'dan', 'dan i follow'); await mk('FYnova000000001x', 'nova', 'nova unknown to me');
r = await call('/v1/feed?tab=foryou', { as: CLEO }); const fy = Object.fromEntries(r.j.posts.map(p => [p.id, p]));
ok('For you: the circle\'s people and songs are in, with who brings them', r.s === 200 && fy.FYfay0000000001x && fy.FYfay0000000001x.circle.n === 2 && fy.FYfay0000000001x.circle.via.length === 2 && fy.FYbex0000000001x.circle.n === 1 && fy.FYbex0000000001x.circle.via[0].handle === 'dan' && fy.FYfay0000000001x.song, r.j);
ok('For you: people you follow are not "circle"; strangers have no circle', !fy.FYdan0000000001x.circle && fy.FYnova000000001x && !fy.FYnova000000001x.circle);
ok('For you: more shared friends ranks higher than none', r.j.posts.findIndex(p => p.id === 'FYfay0000000001x') < r.j.posts.findIndex(p => p.id === 'FYnova000000001x'));
await follow('cleo', 'fay');
ok('For you: once you follow them they are no longer circle suggestions', !(await call('/v1/feed?tab=foryou', { as: CLEO })).j.posts.find(p => p.id === 'FYfay0000000001x').circle);
await db.prepare('DELETE FROM follows WHERE follower = ? AND followee = ?').bind(await uid('cleo'), await uid('fay')).run();
await db.prepare("UPDATE profiles SET private = 1 WHERE handle = 'bex'").run();
ok('For you: a private profile\'s posts never come in through the circle', !(await call('/v1/feed?tab=foryou', { as: CLEO })).j.posts.some(p => p.id === 'FYbex0000000001x'));
await db.prepare("UPDATE profiles SET private = 0 WHERE handle = 'bex'").run();
await db.prepare("INSERT INTO blocks (uid, blocked, at) VALUES (?, ?, ?)").bind(await uid('cleo'), await uid('fay'), now).run();
ok('For you: a block keeps them out', !(await call('/v1/feed?tab=foryou', { as: CLEO })).j.posts.some(p => p.id === 'FYfay0000000001x'));
await db.prepare('DELETE FROM blocks').run();
ok('admin: turn the circle off; the posts lose their label', (await call('/v1/admin/stream/global/settings', { as: ADMIN, body: { circle_on: false } })).j.ok && !(await call('/v1/feed?tab=foryou', { as: CLEO })).j.posts.some(p => p.circle));
await call('/v1/admin/stream/global/settings', { as: ADMIN, body: { circle_on: true } });

/* ---------- 6. CMP Veterans ---------- */
ok('no Veterans yet', (await call('/v1/veterans')).j.total === 0 && (await call('/v1/me/veteran', { as: NOVA })).j.veteran === null && (await call('/v1/veterans/playlist')).j.posts.length === 0);
ok('an account that is not an artist profile gets no place', (await call('/v1/admin/profile/verified', { as: ADMIN, body: { handle: 'cleo', verified: true } })).j.ok && (await call('/v1/veterans')).j.total === 0);
await call('/v1/admin/profile/verified', { as: ADMIN, body: { handle: 'bex', verified: true } });
await new Promise(r => setTimeout(r, 15));
await call('/v1/admin/profile/verified', { as: ADMIN, body: { handle: 'nova', verified: true } });
r = await call('/v1/veterans');
ok('verified artists become Veterans in the order they were verified', r.j.total === 2 && r.j.veterans[0].handle === 'bex' && r.j.veterans[0].n === 1 && r.j.veterans[1].handle === 'nova' && r.j.veterans[1].n === 2 && r.j.max === 100, r.j);
ok('the badge: on the profile', (await call('/v1/u/nova')).j.profile.veteran === 2 && (await call('/v1/u/cleo')).j.profile.veteran === null && (await call('/v1/u/bex', { as: CLEO })).j.profile.veteran === 1);
await mk('VTnova000000001x', 'nova', 'my single', song('Nova Single')); await mk('VTnova000000002x', 'nova', 'another', song('Nova Two')); await mk('VTbex0000000001x', 'bex', 'bex plain post'); await mk('VTcleo000000001x', 'cleo', 'cleo song', song('Not Veteran'));
ok('posts carry the author\'s Veteran place', (await call('/v1/posts/VTnova000000001x', { as: CLEO })).j.post.author.veteran === 2 && (await call('/v1/posts/VTcleo000000001x', { as: CLEO })).j.post.author.veteran === null);
ok('a Veteran sees their place and their songs', await (async () => { const v = (await call('/v1/me/veteran', { as: NOVA })).j.veteran; return v.n === 2 && v.post === null && v.songs.length === 2 && v.songs.some(s => s.title === 'Nova Single'); })());
ok('a non-Veteran cannot pick', (await call('/v1/me/veteran/song', { as: CLEO, body: { post: 'VTcleo000000001x' } })).s === 403 && (await call('/v1/me/veteran', { as: CLEO })).j.veteran === null);
ok('the song must be their own song post', (await call('/v1/me/veteran/song', { as: NOVA, body: { post: 'VTcleo000000001x' } })).s === 404 && (await call('/v1/me/veteran/song', { as: NOVA, body: { post: 'VTbex0000000001x' } })).s === 404 && (await call('/v1/me/veteran/song', { as: NOVA, body: { post: 'bad' } })).s === 400);
ok('a Veteran picks the song for the playlist', (await call('/v1/me/veteran/song', { as: NOVA, body: { post: 'VTnova000000001x' } })).j.ok);
r = await call('/v1/veterans/playlist', { as: CLEO });
ok('the official playlist: their song, in place order, with the Veteran badge', r.s === 200 && r.j.playlist.name === 'CMP Veterans' && r.j.playlist.official && r.j.total === 1 && r.j.posts[0].id === 'VTnova000000001x' && r.j.posts[0].song.title === 'Nova Single' && r.j.posts[0].author.veteran === 2, r.j);
ok('the list shows the song', (await call('/v1/veterans')).j.veterans.find(v => v.handle === 'nova').song.title === 'Nova Single' && (await call('/v1/veterans')).j.veterans.find(v => v.handle === 'bex').song === null);
ok('the artist changes it', (await call('/v1/me/veteran/song', { as: NOVA, body: { post: 'VTnova000000002x' } })).j.ok && (await call('/v1/veterans/playlist')).j.posts[0].song.title === 'Nova Two');
{ const bu = await uid('bex'), nu = await uid('nova');
  const a = (await call('/v1/admin/veterans', { as: ADMIN })).j;
  ok('admin: all places, with the song and who chose it', a.max === 100 && a.veterans.length === 2 && a.veterans[1].handle === 'nova' && a.veterans[1].song === 'Nova Two' && a.veterans[1].songBy === 'artist' && a.veterans[0].song === null, a);
  ok('admin: only admins', (await call('/v1/admin/veterans', { as: CLEO })).s === 403 && (await call('/v1/admin/veterans/' + bu, { as: CLEO, body: { removed: true } })).s === 403);
  await mk('VTbex0000000002x', 'bex', 'bex song', song('Bex Song'));
  ok('admin: lists an artist\'s songs, then picks one for them', (await call('/v1/admin/veterans/' + bu + '/songs', { as: ADMIN })).j.songs.map(s => s.title).join() === 'Bex Song' && (await call('/v1/admin/veterans/' + bu, { as: ADMIN, body: { post: 'VTbex0000000002x' } })).j.ok);
  ok('admin: the pick must be that artist\'s own song post', (await call('/v1/admin/veterans/' + bu, { as: ADMIN, body: { post: 'VTnova000000001x' } })).s === 404 && (await call('/v1/admin/veterans/' + bu, { as: ADMIN, body: { post: 'zz' } })).s === 400 && (await call('/v1/admin/veterans/nobody', { as: ADMIN, body: { post: null } })).s === 404 && (await call('/v1/admin/veterans/' + bu, { as: ADMIN, body: {} })).s === 400);
  ok('the playlist has both, in order', (await call('/v1/veterans/playlist')).j.posts.map(p => p.id).join() === 'VTbex0000000002x,VTnova000000002x');
  ok('an admin\'s pick stays: the artist cannot change it', (await call('/v1/me/veteran/song', { as: BEX, body: { post: null } })).s === 409 && (await call('/v1/me/veteran', { as: BEX })).j.veteran.song_by === 'admin');
  ok('admin: override an artist\'s own pick', (await call('/v1/admin/veterans/' + nu, { as: ADMIN, body: { post: 'VTnova000000001x' } })).j.ok && (await call('/v1/veterans/playlist')).j.posts[1].id === 'VTnova000000001x');
  ok('admin: clear a pick; the artist may choose again', (await call('/v1/admin/veterans/' + bu, { as: ADMIN, body: { post: null } })).j.ok && (await call('/v1/me/veteran/song', { as: BEX, body: { post: 'VTbex0000000002x' } })).j.ok && (await call('/v1/me/veteran/song', { as: BEX, body: { post: null } })).j.post === null);
  ok('admin: take a place away: no badge, off the playlist', (await call('/v1/admin/veterans/' + nu, { as: ADMIN, body: { removed: true } })).j.ok && (await call('/v1/u/nova')).j.profile.veteran === null && (await call('/v1/veterans')).j.total === 1 && (await call('/v1/veterans/playlist')).j.posts.length === 0 && (await call('/v1/me/veteran/song', { as: NOVA, body: { post: null } })).s === 403);
  ok('admin: put it back', (await call('/v1/admin/veterans/' + nu, { as: ADMIN, body: { removed: false } })).j.ok && (await call('/v1/u/nova')).j.profile.veteran === 2 && (await call('/v1/veterans/playlist')).j.posts.length === 1);
  /* the 100 places */
  const st = []; for (let i = 3; i <= 100; i++) st.push(db.prepare('INSERT INTO veterans (uid, n, at) VALUES (?, ?, ?)').bind('fake' + i, i, now)); await db.batch(st);
  await db.prepare("UPDATE profiles SET artist_on = 1, artist = 'Late' WHERE handle = 'eli'").run(); await call('/v1/admin/profile/verified', { as: ADMIN, body: { handle: 'eli', verified: true } });
  ok('only the first 100 artists ever get a place', (await call('/v1/u/eli')).j.profile.veteran === null && (await call('/v1/admin/veterans', { as: ADMIN })).j.veterans.length === 100);
  ok('admin: cannot add when all 100 are taken; can once one is freed', (await call('/v1/admin/veterans', { as: ADMIN, body: { handle: 'eli' } })).s === 409 && (await call('/v1/admin/veterans/fake100', { as: ADMIN, body: { removed: true } })).j.ok && (await call('/v1/admin/veterans', { as: ADMIN, body: { handle: 'eli' } })).j.ok && (await call('/v1/u/eli')).j.profile.veteran === 101);
  ok('admin: add needs an artist profile that has no place yet', (await call('/v1/admin/veterans', { as: ADMIN, body: { handle: 'cleo' } })).s === 404 && (await call('/v1/admin/veterans', { as: ADMIN, body: { handle: 'eli' } })).s === 409 && (await call('/v1/admin/veterans/fake100', { as: ADMIN, body: { removed: false } })).s === 409); }

/* ---------- 7. seasons ---------- */
r = await call('/v1/seasons');
ok('seasons: winter, spring, summer, Halloween, with their dates', r.s === 200 && r.j.seasons.map(s => s.id).join() === 'winter,spring,summer,halloween' && r.j.seasons[3].from === '10-15' && r.j.seasons[3].to === '11-02' && r.j.seasons.every(s => s.on) && typeof r.j.now === 'number', r.j);
ok('seasons: public and cached', (r.h.get('cache-control') || '').includes('max-age=300'));
ok('admin: change dates and switch one off', (await call('/v1/admin/seasons', { as: ADMIN, body: { id: 'halloween', from: '10-01', to: '11-05' } })).j.seasons[3].from === '10-01' && (await call('/v1/admin/seasons', { as: ADMIN, body: { id: 'summer', on: false } })).j.seasons[2].on === false && (await call('/v1/seasons')).j.seasons[2].active === false);
ok('admin: bad input is refused; only admins', (await call('/v1/admin/seasons', { as: ADMIN, body: { id: 'fall', on: false } })).s === 400 && (await call('/v1/admin/seasons', { as: ADMIN, body: { id: 'winter', from: '13-40' } })).s === 400 && (await call('/v1/admin/seasons', { as: ADMIN, body: { id: 'winter', on: 'no' } })).s === 400 && (await call('/v1/admin/seasons', { as: CLEO, body: { id: 'winter', on: false } })).s === 403 && (await call('/v1/admin/seasons', { as: CLEO })).s === 403);
ok('admin: back to the defaults', (await call('/v1/admin/seasons', { as: ADMIN, body: { id: 'halloween', from: null, to: null } })).j.seasons[3].from === '10-15' && (await call('/v1/admin/seasons', { as: ADMIN, body: { id: 'summer', on: true } })).j.seasons[2].on === true);
{ const m = await import('../src/stream2.js'), d = (y, mo, da) => new Date(Date.UTC(y, mo - 1, da)), S = Object.fromEntries(m.SEASONS.map(s => [s.id, { ...s, on: true }]));
  ok('the winter window runs over New Year', m.seasonActive(S.winter, d(2026, 12, 31)) && m.seasonActive(S.winter, d(2027, 1, 15)) && m.seasonActive(S.winter, d(2027, 2, 28)) && !m.seasonActive(S.winter, d(2027, 3, 1)) && !m.seasonActive(S.winter, d(2026, 11, 30)));
  ok('the other windows', m.seasonActive(S.halloween, d(2026, 10, 31)) && !m.seasonActive(S.halloween, d(2026, 11, 3)) && m.seasonActive(S.spring, d(2027, 4, 1)) && m.seasonActive(S.summer, d(2027, 7, 4)) && !m.seasonActive({ ...S.summer, on: false }, d(2027, 7, 4))); }
{ const pg = await call('/admin');
  ok('admin page: The Stream page has the Global room, Regions, Genre chats, Seasonal themes and CMP Veterans sections', pg.s === 200 && ['st-glob', 'st-reg', 'st-gen', 'st-sea', 'st-vet'].every(k => pg.t.includes('id="sec-' + k + '"')) && pg.t.includes('/v1/admin/stream/global') && pg.t.includes('/v1/admin/veterans')); }
ok('the posts feed and Communities still work', (await call('/v1/feed?tab=following', { as: CLEO })).s === 200 && (await call('/v1/communities')).s === 200);
await mf.dispose(); console.log(fails ? '\n' + fails + ' FAILED' : '\nstream2: all passed'); process.exit(fails ? 1 : 0);
