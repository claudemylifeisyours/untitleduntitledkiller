// Communities (src/communities.js, migration 036): make, discover, join, post, moderate, pin, link a Messages channel, admin take down. Miniflare, D1 and R2 in memory.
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
const ADMIN = 'a1:admin@example.com', OWN = 'u1:own@example.com', MOD = 'u2:mod@example.com', MEM = 'u3:mem@example.com', BAD = 'u4:bad@example.com', ART = 'u5:artist@example.com', NOH = 'u9:n@example.com';
for (const [u, h] of [[OWN, 'owner'], [MOD, 'modie'], [MEM, 'member'], [BAD, 'badguy'], [ART, 'nova']]) await call('/v1/me/handle', { as: u, body: { handle: h } });
await db.prepare("UPDATE profiles SET artist_on = 1, artist = 'Nova', verified = 1 WHERE handle = 'nova'").run();
const png = (() => { const b = new Uint8Array(33); b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]); const dv = new DataView(b.buffer); dv.setUint32(16, 400); dv.setUint32(20, 400); return 'data:image/png;base64,' + Buffer.from(b).toString('base64'); })();

ok('signed out cannot make one', (await call('/v1/communities', { body: { name: 'Synth Club' } })).s === 401);
ok('a username is needed', (await call('/v1/communities', { as: NOH, body: { name: 'Synth Club' } })).s === 409);
ok('a short name is refused', (await call('/v1/communities', { as: OWN, body: { name: 'ab' } })).s === 400);
ok('a long description is refused', (await call('/v1/communities', { as: OWN, body: { name: 'Synth Club', about: 'x'.repeat(301) } })).s === 400);
ok('a bad tag is refused', (await call('/v1/communities', { as: OWN, body: { name: 'Synth Club', tag: 'a b!' } })).s === 400);
ok('official is for artist profiles', (await call('/v1/communities', { as: OWN, body: { name: 'Official', official: true } })).s === 403);
let r = await call('/v1/communities', { as: OWN, body: { name: 'Synth Club', about: 'All things synth.', rules: 'Be kind.', tag: '#Synthwave' } }); const C = r.j && r.j.community;
ok('make a community: the owner joins as owner', r.s === 200 && C.slug === 'synth-club' && C.role === 'owner' && C.members === 1 && C.tag === 'synthwave' && C.rules === 'Be kind.' && C.owner.handle === 'owner', r.j);
ok('a second one with the same name gets its own slug', (await call('/v1/communities', { as: MOD, body: { name: 'Synth Club' } })).j.community.slug === 'synth-club-2');
r = await call('/v1/communities', { as: ART, body: { name: 'Nova Fans', official: true } }); const OFF = r.j.community;
ok('an artist makes an official community; it carries their seal', r.s === 200 && OFF.official === true && OFF.owner.verified === true && OFF.owner.name === 'Nova', r.j);
ok('only one official community per artist', (await call('/v1/communities', { as: ART, body: { name: 'Nova Again', official: true } })).s === 409);
ok('discover lists them, official first, signed out too', (await call('/v1/communities')).j.communities[0].slug === 'nova-fans' && (await call('/v1/communities')).j.communities.length === 3);
ok('official tab', (await call('/v1/communities?tab=official')).j.communities.map(c => c.slug).join() === 'nova-fans');
ok('search by name, by tag, by words', (await call('/v1/communities?q=synth')).j.communities.length >= 1 && (await call('/v1/communities?q=%23synthwave')).j.communities[0].slug === 'synth-club' && (await call('/v1/communities?q=all%20things')).j.communities[0].slug === 'synth-club');
ok('search: a % is not a wildcard', (await call('/v1/communities?q=%25')).j.communities.length === 0);
ok('mine needs sign-in and lists the ones you are in', (await call('/v1/communities?tab=mine')).s === 401 && (await call('/v1/communities?tab=mine', { as: OWN })).j.communities.map(c => c.slug).join() === 'synth-club');
/* join, post */
ok('posting needs membership', (await call('/v1/posts', { as: MEM, body: { text: 'hello', community: 'synth-club' } })).s === 403);
ok('join', (await call('/v1/communities/synth-club/join', { as: MEM, body: {} })).j.role === 'member' && (await call('/v1/communities/synth-club')).j.community.members === 2);
ok('joining twice changes nothing', (await call('/v1/communities/synth-club/join', { as: MEM, body: {} })).j.role === 'member' && (await call('/v1/communities/synth-club')).j.community.members === 2);
await call('/v1/communities/synth-club/join', { as: MOD, body: {} }); await call('/v1/communities/synth-club/join', { as: BAD, body: {} });
r = await call('/v1/posts', { as: MEM, body: { text: 'first post in the club', community: 'synth-club' } }); const P1 = r.j.post;
ok('post into a community', r.s === 200 && P1.community === C.id, r.j);
const P2 = (await call('/v1/posts', { as: BAD, body: { text: 'spam spam', community: C.id } })).j.post;
ok('the community feed lists its posts only', (await call('/v1/communities/synth-club/posts')).j.posts.map(p => p.id).sort().join() === [P1.id, P2.id].sort().join());
await call('/v1/posts', { as: MEM, body: { text: 'elsewhere' } }); ok('a normal post is not in the community feed', (await call('/v1/communities/synth-club/posts')).j.posts.length === 2);
ok('a reply can be posted into the community too', (await call('/v1/posts', { as: MOD, body: { text: 'welcome', reply_to: P1.id, community: 'synth-club' } })).s === 200);
ok('the detail: rules, role, not banned', await (async () => { const d = await call('/v1/communities/synth-club', { as: MEM }); return d.j.community.rules === 'Be kind.' && d.j.role === 'member' && d.j.banned === false; })());
/* moderation */
ok('a member cannot moderate', (await call('/v1/communities/synth-club/members/badguy', { as: MEM, body: { action: 'ban' } })).s === 403 && (await call('/v1/communities/synth-club/posts/' + P2.id, { as: MEM, method: 'DELETE' })).s === 403 && (await call('/v1/communities/synth-club', { as: MEM, method: 'PUT', body: { about: 'x' } })).s === 403);
ok('the owner makes a moderator; only the owner can', (await call('/v1/communities/synth-club/members/modie', { as: MEM, body: { action: 'mod' } })).s === 403 && (await call('/v1/communities/synth-club/members/modie', { as: OWN, body: { action: 'mod' } })).j.ok);
ok('a moderator takes a post out of the community; it stays on its author\'s profile', (await call('/v1/communities/synth-club/posts/' + P2.id, { as: MOD, method: 'DELETE' })).j.ok && (await call('/v1/communities/synth-club/posts')).j.posts.length === 1 && (await call('/v1/posts/' + P2.id)).s === 200);
ok('a moderator bans; the banned person is out and cannot post or rejoin', (await call('/v1/communities/synth-club/members/badguy', { as: MOD, body: { action: 'ban' } })).j.ok
  && (await call('/v1/posts', { as: BAD, body: { text: 'again', community: 'synth-club' } })).s === 403 && (await call('/v1/communities/synth-club/join', { as: BAD, body: {} })).s === 403 && (await call('/v1/communities/synth-club')).j.community.members === 3);
ok('a moderator cannot ban the owner or another moderator', (await call('/v1/communities/synth-club/members/owner', { as: MOD, body: { action: 'ban' } })).s === 403);
ok('members list: the banned one is shown to moderators only', (await call('/v1/communities/synth-club/members', { as: MOD })).j.members.some(m => m.handle === 'badguy' && m.banned) && !(await call('/v1/communities/synth-club/members', { as: MEM })).j.members.some(m => m.handle === 'badguy') && (await call('/v1/communities/synth-club/members')).s === 401);
ok('unban', (await call('/v1/communities/synth-club/members/badguy', { as: MOD, body: { action: 'unban' } })).j.ok && (await call('/v1/communities/synth-club/join', { as: BAD, body: {} })).j.role === 'member');
ok('remove a member', (await call('/v1/communities/synth-club/members/badguy', { as: MOD, body: { action: 'remove' } })).j.ok && (await call('/v1/communities/synth-club', { as: BAD })).j.role === null);
ok('leave; the owner cannot', (await call('/v1/communities/synth-club/leave', { as: MEM, body: {} })).j.ok && (await call('/v1/communities/synth-club/leave', { as: OWN, body: {} })).s === 409);
await call('/v1/communities/synth-club/join', { as: MEM, body: {} });
/* pins, edit, pictures */
ok('pin a post (up to 3), shown with the community', (await call('/v1/communities/synth-club/pins', { as: MOD, body: { post: P1.id, pin: true } })).j.pinned[0] === P1.id && (await call('/v1/communities/synth-club')).j.pinned[0].id === P1.id);
ok('pin: a post that is not in it is refused; a member cannot pin', (await call('/v1/communities/synth-club/pins', { as: MOD, body: { post: P2.id, pin: true } })).s === 404 && (await call('/v1/communities/synth-club/pins', { as: MEM, body: { post: P1.id, pin: true } })).s === 403);
ok('unpin', (await call('/v1/communities/synth-club/pins', { as: MOD, body: { post: P1.id, pin: false } })).j.pinned.length === 0);
r = await call('/v1/communities/synth-club', { as: MOD, method: 'PUT', body: { about: 'Synths and more.', rules: '1. Be kind. 2. No spam.', avatar: { data: png }, banner: { data: png } } });
ok('a moderator edits the description, rules, picture and banner', r.s === 200 && r.j.community.about === 'Synths and more.' && /^\/v1\/pub\/communities\/c[a-f0-9]{16}\/[a-f0-9]{24}\.png$/.test(r.j.community.avatar), r.j);
ok('the picture is public and cached', await (async () => { const g = await call(r.j.community.avatar); return g.s === 200 && g.h.get('content-type') === 'image/png' && /max-age=31536000/.test(g.h.get('cache-control')); })());
ok('a bad picture is refused', (await call('/v1/communities/synth-club', { as: MOD, method: 'PUT', body: { avatar: { data: 'data:image/gif;base64,AAAA' } } })).s === 400);
ok('only the owner renames', (await call('/v1/communities/synth-club', { as: MOD, method: 'PUT', body: { name: 'New' } })).s === 403 && (await call('/v1/communities/synth-club', { as: OWN, method: 'PUT', body: { name: 'Synth Club 2' } })).j.community.name === 'Synth Club 2');
/* chat channel link (an existing public channel of Messages) */
await db.prepare("INSERT INTO chats (id, kind, created_by, created, updated, public, handle, title) VALUES ('chan1', 'channel', ?, 1, 1, 1, 'synthroom', 'Synth Room')").bind((await db.prepare("SELECT uid FROM profiles WHERE handle = 'owner'").first()).uid).run();
await db.prepare("INSERT INTO chat_members (chat_id, uid, role, state, joined) VALUES ('chan1', ?, 'member', 'ok', 1)").bind((await db.prepare("SELECT uid FROM profiles WHERE handle = 'member'").first()).uid).run();
ok('link a channel: only its maker, and it must be public and exist', (await call('/v1/communities/synth-club', { as: OWN, method: 'PUT', body: { channel: 'nochannel' } })).s === 400 && (await call('/v1/communities/synth-club', { as: MOD, method: 'PUT', body: { channel: 'synthroom' } })).s === 403 && (await call('/v1/communities/synth-club', { as: OWN, method: 'PUT', body: { channel: '@synthroom' } })).j.community.channel === 'synthroom');
ok('joining shows the channel to open', (await call('/v1/communities/synth-club/join', { as: BAD, body: {} })).j.channel === 'synthroom');
ok('removing someone also removes them from the chat channel', (await call('/v1/communities/synth-club/members/member', { as: MOD, body: { action: 'remove' } })).j.ok && !(await db.prepare("SELECT 1 x FROM chat_members WHERE chat_id = 'chan1' AND uid = (SELECT uid FROM profiles WHERE handle = 'member')").first()));
/* paid communities later: the model has room, today it is refused */
await db.prepare("UPDATE communities SET access = 'paid', price_cents = 500 WHERE slug = 'nova-fans'").run();
ok('a paid community is not open yet (402), nothing breaks', (await call('/v1/communities/nova-fans/join', { as: MEM, body: {} })).s === 402);
await db.prepare("UPDATE communities SET access = 'public', price_cents = NULL WHERE slug = 'nova-fans'").run();
/* admin */
ok('admin: needs the admin', (await call('/v1/admin/communities', { as: MEM })).s === 403 && (await call('/v1/admin/communities')).s === 401);
{ const l = await call('/v1/admin/communities?q=nova', { as: ADMIN }); ok('admin: list and search (by name or owner)', l.j.communities.length === 1 && l.j.communities[0].owner === 'nova' && (await call('/v1/admin/communities?q=owner', { as: ADMIN })).j.communities[0].slug === 'synth-club', l.j);
  const d = await call('/v1/admin/communities/' + C.id, { as: ADMIN }); ok('admin: one community with members and posts', d.j.members.length >= 3 && d.j.posts.length === 2 && d.j.community.owner === 'owner', d.j);
  const bu = d.j.members.find(x => x.handle === 'badguy').uid;
  ok('admin: remove a member (not the owner)', (await call('/v1/admin/communities/' + C.id + '/members/' + bu, { as: ADMIN, method: 'DELETE' })).j.ok && !(await call('/v1/admin/communities/' + C.id, { as: ADMIN })).j.members.some(x => x.handle === 'badguy'));
  ok('admin: remove a post from it', (await call('/v1/admin/communities/' + C.id + '/posts/' + P1.id, { as: ADMIN, method: 'DELETE' })).j.ok && (await call('/v1/communities/synth-club/posts')).j.posts.length === 0);
  ok('admin: take a community down; nobody finds it', (await call('/v1/admin/communities/' + C.id, { as: ADMIN, body: { removed: true, note: 'spam' } })).j.removed === true && (await call('/v1/communities/synth-club')).s === 404 && !(await call('/v1/communities')).j.communities.some(c => c.slug === 'synth-club') && (await call('/v1/posts', { as: MOD, body: { text: 'x', community: 'synth-club' } })).s === 404);
  ok('admin: taken-down list, then restore', (await call('/v1/admin/communities?removed=1', { as: ADMIN })).j.communities[0].note === 'spam' && (await call('/v1/admin/communities/' + C.id, { as: ADMIN, body: { removed: false } })).j.removed === false && (await call('/v1/communities/synth-club')).s === 200);
  ok('admin: audit log has it', JSON.stringify((await call('/v1/admin/audit', { as: ADMIN })).j).includes('community.takedown')); }
ok('the owner can close it', (await call('/v1/communities/nova-fans', { as: ART, method: 'DELETE' })).j.ok && (await call('/v1/communities/nova-fans')).s === 404);
ok('the feed and posts still work', (await call('/v1/feed?tab=following', { as: MEM })).s === 200 && (await call('/v1/posts', { as: MEM, body: { text: 'plain post' } })).s === 200);
await mf.dispose(); console.log(fails ? '\n' + fails + ' FAILED' : '\ncommunities: all passed'); process.exit(fails ? 1 : 0);
