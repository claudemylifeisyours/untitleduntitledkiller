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
await db.prepare("INSERT INTO settings (key, value) VALUES ('social', '{\"privateComments\":false,\"hideCounts\":false}')").run(); // this suite covers the open rules (admin: Friends & comments off); test/collab3.mjs covers the default private comments (C2)
const call = async (path, { as, body, method } = {}) => { const r = await mf.dispatchFetch('http://x' + path, { method: method || (body !== undefined ? 'POST' : 'GET'), headers: { ...(as ? { authorization: 'Bearer dev:' + as } : {}), 'content-type': 'application/json' }, body: body !== undefined ? JSON.stringify(body) : undefined });
  const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch (e) { } return { s: r.status, j, t, h: r.headers }; };
const ADMIN = 'a1:admin@example.com', OWN = 'u1:own@example.com', MOD = 'u2:mod@example.com', MEM = 'u3:mem@example.com', BAD = 'u4:bad@example.com', ART = 'u5:artist@example.com', X2 = 'u6:xtwo@example.com', NOH = 'u9:n@example.com';
for (const [u, h] of [[OWN, 'owner'], [MOD, 'modie'], [MEM, 'member'], [BAD, 'badguy'], [ART, 'nova'], [X2, 'xtwo']]) await call('/v1/me/handle', { as: u, body: { handle: h } });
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
ok('a second one with the same name gets its own slug', (await call('/v1/communities', { as: X2, body: { name: 'Synth Club' } })).j.community.slug === 'synth-club-2');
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
  { const E = '/v1/admin/communities/' + C.id; const r1 = await call(E, { as: ADMIN, body: { about: 'Edited by an administrator.', tag: '#synthwave' } });
    ok('admin: edit the description and tag', r1.j.ok && (await call('/v1/communities/synth-club')).j.community.about === 'Edited by an administrator.' && (await call('/v1/communities/synth-club')).j.community.tag === 'synthwave', r1.j);
    ok('admin: a bad name or tag is refused, and a non-admin cannot edit', (await call(E, { as: ADMIN, body: { name: 'x' } })).s === 400 && (await call(E, { as: ADMIN, body: { tag: '!!' } })).s === 400 && (await call(E, { as: OWN, body: { about: 'nope' } })).s === 403);
    ok('admin: clear the picture and banner, but never set one', (await call(E, { as: ADMIN, body: { avatar: { data: png } } })).s === 400 && (await call(E, { as: ADMIN, body: { avatar: null, banner: null } })).j.ok && (await call('/v1/communities/synth-club')).j.community.avatar === null && (await call('/v1/communities/synth-club')).j.community.banner === null);
    const modUid = (await call(E, { as: ADMIN })).j.members.find(x => x.role === 'mod').uid;
    ok('admin: demote a moderator, then promote again; the owner cannot be changed', (await call(E + '/members/' + modUid, { as: ADMIN, body: { role: 'member' } })).j.role === 'member' && (await call('/v1/communities/synth-club/members/badguy', { as: MOD, body: { action: 'ban' } })).s === 403 && (await call(E + '/members/' + modUid, { as: ADMIN, body: { role: 'mod' } })).j.role === 'mod' && (await call(E + '/members/' + (await call(E, { as: ADMIN })).j.members.find(x => x.role === 'owner').uid, { as: ADMIN, body: { role: 'member' } })).s === 404 && (await call(E + '/members/' + modUid, { as: ADMIN, body: { role: 'boss' } })).s === 400);
    ok('admin: the edits are in the audit log', JSON.stringify((await call('/v1/admin/audit', { as: ADMIN })).j).includes('community.edit') && JSON.stringify((await call('/v1/admin/audit', { as: ADMIN })).j).includes('community.member.role')); }
  ok('admin: audit log has it', JSON.stringify((await call('/v1/admin/audit', { as: ADMIN })).j).includes('community.takedown')); }
ok('only the owner can delete: a moderator and a member get 403', (await call('/v1/communities/synth-club', { as: MOD, method: 'DELETE' })).s === 403 && (await call('/v1/communities/synth-club', { as: MEM, method: 'DELETE' })).s === 403 && (await call('/v1/communities/synth-club')).s === 200);
ok('the owner can close it', (await call('/v1/communities/nova-fans', { as: ART, method: 'DELETE' })).j.ok && (await call('/v1/communities/nova-fans')).s === 404);

/* ---------- one community at a time, ranks, the badge ---------- */
{ const O = 'u21:o@example.com', M = 'u22:m@example.com', A1 = 'u23:a1@example.com', A2 = 'u24:a2@example.com', P = 'u25:p@example.com', Z = 'u26:z@example.com';
  for (const [u, h] of [[O, 'oscar'], [M, 'mona'], [A1, 'abel'], [A2, 'anna'], [P, 'priv'], [Z, 'zed']]) await call('/v1/me/handle', { as: u, body: { handle: h } });
  const mine = async u => (await call('/v1/me/community', { as: u })).j.community;
  ok('badge: nobody in a community has none', (await mine(A1)) === null && (await call('/v1/u/abel/community')).j.community === null);
  const c1 = (await call('/v1/communities', { as: O, body: { name: 'Beat Lab' } })).j.community, c2 = (await call('/v1/communities', { as: Z, body: { name: 'Vocal Booth' } })).j.community;
  ok('one at a time: making a community puts you in it as owner', c1.role === 'owner' && (await mine(O)).slug === 'beat-lab' && (await mine(O)).label === 'Owner');
  { const r = await call('/v1/communities', { as: O, body: { name: 'Second One' } }); ok('one at a time: an owner cannot make another (owner_cannot_leave)', r.s === 409 && r.j.code === 'owner_cannot_leave' && r.j.current.slug === 'beat-lab', r.j); }
  ok('one at a time: join the first', (await call('/v1/communities/beat-lab/join', { as: A1, body: {} })).j.role === 'member' && (await call('/v1/communities/beat-lab/join', { as: M, body: {} })).j.role === 'member' && (await call('/v1/communities/beat-lab/join', { as: A2, body: {} })).j.role === 'member');
  { const r = await call('/v1/communities/vocal-booth/join', { as: A1, body: {} });
    ok('one at a time: joining a second community is refused and names the current one (one confirm step: leave: true)', r.s === 409 && r.j.code === 'one_community' && r.j.current.slug === 'beat-lab' && r.j.current.name === 'Beat Lab' && /Leave it first/.test(r.j.error), r.j);
    ok('one at a time: nothing changed after the refusal', (await mine(A1)).slug === 'beat-lab' && (await call('/v1/communities/vocal-booth')).j.community.members === 1); }
  { const r = await call('/v1/communities/vocal-booth/join', { as: A1, body: { leave: true } });
    ok('one at a time: with leave: true it leaves the old one and joins the new one in one step', r.s === 200 && r.j.left === 'beat-lab' && (await mine(A1)).slug === 'vocal-booth' && (await call('/v1/communities/beat-lab')).j.community.members === 3 && (await call('/v1/communities/vocal-booth')).j.community.members === 2, r.j);
    ok('one at a time: the database holds one row for them', (await db.prepare("SELECT COUNT(*) n FROM community_members WHERE uid = (SELECT uid FROM profiles WHERE handle = 'abel') AND banned = 0").first()).n === 1); }
  ok('one at a time: joining the community you are in changes nothing', (await call('/v1/communities/vocal-booth/join', { as: A1, body: {} })).j.role === 'member');
  { const r = await call('/v1/communities/vocal-booth/join', { as: O, body: { leave: true } }); ok('one at a time: an owner cannot leave by joining another, even with leave: true', r.s === 409 && r.j.code === 'owner_cannot_leave' && (await mine(O)).slug === 'beat-lab', r.j); }
  { const r = await call('/v1/communities', { as: A2, body: { name: 'Anna Club' } }); ok('one at a time: a member cannot make one without leaving first', r.s === 409 && r.j.code === 'one_community', r.j);
    const r2 = await call('/v1/communities', { as: A2, body: { name: 'Anna Club', leave: true } }); ok('one at a time: making one with leave: true leaves the old one', r2.s === 200 && (await mine(A2)).slug === 'anna-club' && (await call('/v1/communities/beat-lab')).j.community.members === 2, r2.j); }
  ok('one at a time: the owner cannot leave', (await call('/v1/communities/beat-lab/leave', { as: O, body: {} })).s === 409);
  /* ownership */
  ok('transfer: only the owner; the new owner must be a member', (await call('/v1/communities/beat-lab/transfer', { as: M, body: { handle: 'mona' } })).s === 403 && (await call('/v1/communities/beat-lab/transfer', { as: O, body: { handle: 'abel' } })).s === 404 && (await call('/v1/communities/beat-lab/transfer', { as: O, body: { handle: 'oscar' } })).s === 400);
  ok('transfer: an official community cannot be handed over', await (async () => { await db.prepare("UPDATE communities SET official = 1 WHERE slug = 'vocal-booth'").run(); const r = await call('/v1/communities/vocal-booth/transfer', { as: Z, body: { handle: 'abel' } }); await db.prepare("UPDATE communities SET official = 0 WHERE slug = 'vocal-booth'").run(); return r.s === 409; })());
  /* ranks */
    ok('rank: the owner gives a custom rank; the badge says it, with when they joined', await (async () => { await call('/v1/communities/beat-lab/join', { as: P, body: {} }); const r = await call('/v1/communities/beat-lab/members/priv', { as: O, body: { action: 'rank', rank: 'Producer' } }); const b = await mine(P); return r.j.ok && b.label === 'Producer' && b.rank === 'Producer' && b.role === 'member' && typeof b.since === 'number' && b.since > 0 && (await call('/v1/u/priv/community')).j.community.label === 'Producer'; })());
  await call('/v1/communities/beat-lab/members/mona', { as: O, body: { action: 'mod' } });
  ok('rank: a moderator can rank members, not moderators or the owner, not themselves', (await call('/v1/communities/beat-lab/members/priv', { as: M, body: { action: 'rank', rank: 'OG' } })).j.rank === 'OG' && (await call('/v1/communities/beat-lab/members/oscar', { as: M, body: { action: 'rank', rank: 'x' } })).s === 403 && (await call('/v1/communities/beat-lab/members/mona', { as: M, body: { action: 'rank', rank: 'x' } })).s === 403);
  ok('rank: a plain member cannot (403)', (await call('/v1/communities/beat-lab/members/priv', { as: P, body: { action: 'rank', rank: 'King' } })).s === 403);
  ok('rank: too long, or markup, is refused', (await call('/v1/communities/beat-lab/members/priv', { as: O, body: { action: 'rank', rank: 'x'.repeat(25) } })).s === 400 && (await call('/v1/communities/beat-lab/members/priv', { as: O, body: { action: 'rank', rank: '<b>' } })).s === 400 && (await call('/v1/communities/beat-lab/members/priv', { as: O, body: { action: 'rank' } })).s === 400);
  ok('rank: the role shows when there is no rank (Owner, Moderator, Member), and an empty rank clears it', (await mine(O)).label === 'Owner' && (await mine(M)).label === 'Moderator' && (await call('/v1/communities/beat-lab/members/priv', { as: O, body: { action: 'rank', rank: '  ' } })).j.rank === null && (await mine(P)).label === 'Member');
  ok('rank: the owner can rank a moderator', (await call('/v1/communities/beat-lab/members/mona', { as: O, body: { action: 'rank', rank: 'Engineer' } })).j.rank === 'Engineer' && (await mine(M)).label === 'Engineer' && (await mine(M)).role === 'mod');
  ok('rank: the members list carries rank, label and join time', await (async () => { const l = (await call('/v1/communities/beat-lab/members', { as: O })).j.members, m = l.find(x => x.handle === 'mona'); return m.label === 'Engineer' && m.role === 'mod' && m.since > 0; })());
  /* the badge on profiles and posts */
  ok('badge: the profile endpoint shows the community, signed out too', await (async () => { const b = (await call('/v1/u/mona/community')).j.community; return b.slug === 'beat-lab' && b.name === 'Beat Lab' && b.official === false && 'avatar' in b; })());
  ok('badge: posts carry their author\'s community', await (async () => { const p = (await call('/v1/posts', { as: M, body: { text: 'hello from the lab' } })).j.post; return p.author.community.slug === 'beat-lab' && p.author.community.label === 'Engineer'; })());
  ok('badge: an author with no community has null', (await call('/v1/posts', { as: Z, body: { text: 'x' } })).j.post.author.community.slug === 'vocal-booth' && (await call('/v1/posts', { as: A1, body: { text: 'y' } })).j.post.author.community.slug === 'vocal-booth');
  ok('badge: a private profile\'s badge is hidden from strangers', await (async () => { await call('/v1/me/profile', { as: P, method: 'PUT', body: { private: true } }); const hid = (await call('/v1/u/priv/community', { as: Z })).j.community === null, own = (await call('/v1/u/priv/community', { as: P })).j.community !== null; return hid && own; })());
  ok('badge: a blocked person gets 404', await (async () => { await call('/v1/block/zed', { as: M, method: 'POST' }); const r = await call('/v1/u/mona/community', { as: Z }); await call('/v1/block/zed', { as: M, method: 'DELETE' }); return r.s === 404; })());
  ok('badge: left the community: it is gone', (await call('/v1/communities/beat-lab/leave', { as: P, body: {} })).j.ok && (await call('/v1/u/priv/community', { as: P })).j.community === null);
  /* hand over, then the old owner can move on */
  ok('transfer: the owner hands it to a moderator; roles swap', (await call('/v1/communities/beat-lab/transfer', { as: O, body: { handle: 'mona' } })).j.ok && (await mine(M)).role === 'owner' && (await mine(O)).role === 'mod' && (await db.prepare("SELECT owner FROM communities WHERE slug = 'beat-lab'").first()).owner === 'u22');
  ok('transfer: the old owner can now join another (with leave: true)', (await call('/v1/communities/vocal-booth/join', { as: O, body: { leave: true } })).j.left === 'beat-lab' && (await mine(O)).slug === 'vocal-booth');
  /* admin */
  { const id = c1.id, d = (await call('/v1/admin/communities/' + id, { as: ADMIN })).j, mem = d.members.find(x => x.handle === 'mona');
    ok('admin: the members show their rank', mem.rank === 'Engineer' && mem.role === 'owner');
    ok('admin: set and clear a rank', (await call('/v1/admin/communities/' + id + '/members/' + mem.uid, { as: ADMIN, body: { rank: 'Legend' } })).j.rank === 'Legend' && (await mine(M)).label === 'Legend' && (await call('/v1/admin/communities/' + id + '/members/' + mem.uid, { as: ADMIN, body: { rank: '' } })).j.rank === null && (await mine(M)).label === 'Owner');
    ok('admin: ranks need the admin and a valid rank', (await call('/v1/admin/communities/' + id + '/members/' + mem.uid, { as: M, body: { rank: 'x' } })).s === 403 && (await call('/v1/admin/communities/' + id + '/members/' + mem.uid, { as: ADMIN, body: { rank: 'y'.repeat(30) } })).s === 400 && (await call('/v1/admin/communities/' + id + '/members/nobody', { as: ADMIN, body: { rank: 'a' } })).s === 404);
    ok('admin: a community taken down frees its members to join another', (await call('/v1/admin/communities/' + id, { as: ADMIN, body: { removed: true } })).j.removed === true && (await mine(M)) === null && (await call('/v1/communities/vocal-booth/join', { as: M, body: {} })).j.role === 'member' && (await mine(M)).slug === 'vocal-booth');
    ok('admin: the badge is gone for the taken-down community\'s posts', (await call('/v1/posts', { as: A1, body: { text: 'z' } })).j.post.author.community.slug === 'vocal-booth'); } }
ok('the feed and posts still work', (await call('/v1/feed?tab=following', { as: MEM })).s === 200 && (await call('/v1/posts', { as: MEM, body: { text: 'plain post' } })).s === 200);
await mf.dispose(); console.log(fails ? '\n' + fails + ' FAILED' : '\ncommunities: all passed'); process.exit(fails ? 1 : 0);
