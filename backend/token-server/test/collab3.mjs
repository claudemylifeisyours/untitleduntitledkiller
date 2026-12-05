// Collaboration & Friends (C1-C8 launch spec, migration 046): friends = mutual follows, private feedback comments, version and video
// posts, sending to Friends (live or copy), project versions and Add Version to Library, card previews, group chat storage vaults, admin.
// Run: node test/collab3.mjs
import { Miniflare } from 'miniflare';
import { readFileSync } from 'node:fs';

const { privateKey } = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
const TOKEN_KEY = JSON.stringify(await crypto.subtle.exportKey('jwk', privateKey));
const mf = new Miniflare({ modules: true, modulesRoot: new URL('../../..', import.meta.url).pathname, modulesRules: [{ type: 'ESModule', include: ['**/*.js'] }], scriptPath: new URL('../src/index.js', import.meta.url).pathname, compatibilityDate: '2025-06-01',
  d1Databases: ['DB'], r2Buckets: ['FILES'], durableObjects: { CHATS: 'ChatRoom', HUBS: 'DeviceHub' }, bindings: { TOKEN_KEY, DEV_AUTH: '1', FIREBASE_PROJECT: 'compass-b7b11', ADMIN_EMAILS: 'admin@example.com' } });
const db = await mf.getD1Database('DB'); for (const st of readFileSync(new URL('../schema.sql', import.meta.url), 'utf8').replace(/--.*$/gm, '').split(';').map(s => s.trim()).filter(Boolean)) await db.prepare(st).run();
let fails = 0, n = 0; const ok = (name, v, extra) => { n++; console.log((v ? 'PASS ' : 'FAIL ') + name); if (!v) { fails++; if (extra !== undefined) console.log('   ', JSON.stringify(extra).slice(0, 600)); } };
const api = async (as, path, { method, body, raw, type } = {}) => {
  const r = await mf.dispatchFetch('http://x' + path, { method: method || (body !== undefined || raw !== undefined ? 'POST' : 'GET'), headers: { ...(as ? { authorization: 'Bearer dev:' + as } : {}), 'content-type': type || 'application/json' }, body: raw !== undefined ? raw : body !== undefined ? JSON.stringify(body) : undefined });
  const ct = r.headers.get('content-type') || ''; return { s: r.status, ct, j: ct.includes('json') ? await r.json() : null, t: ct.includes('json') ? '' : await r.text() };
};
const A = 'alice0001:alice@example.com', B = 'bobby0001:bob@example.com', C = 'carol0001:carol@example.com', D = 'dave00001:dave@example.com', ADM = 'adm00001:admin@example.com';
for (const [uid, h, name] of [['alice0001', 'alice', 'Alice'], ['bobby0001', 'bobby', 'Bob'], ['carol0001', 'carol', 'Carol'], ['dave00001', 'dave', 'Dave']])
  await db.prepare('INSERT INTO profiles (uid, handle, name, joined) VALUES (?, ?, ?, ?)').bind(uid, h, name, Date.now()).run();
const follow = (a, b) => db.prepare("INSERT OR REPLACE INTO follows (follower, followee, at, state) VALUES (?, ?, ?, 'ok')").bind(a, b, Date.now()).run();
// alice <-> bob are friends; carol follows alice (one way); alice <-> dave are friends
await follow('alice0001', 'bobby0001'); await follow('bobby0001', 'alice0001'); await follow('carol0001', 'alice0001'); await follow('alice0001', 'dave00001'); await follow('dave00001', 'alice0001');

/* ---------- C1: friends = mutual follow ---------- */
{ const f = await api(A, '/v1/me/friends'); ok('C1: my friends are exactly the mutual follows', f.s === 200 && f.j.friends.map(x => x.handle).sort().join() === 'bobby,dave', f.j);
  const c = await api(C, '/v1/friends/@alice'); ok('C1: a one-way follow is not a friend', c.s === 200 && c.j.friend === false && c.j.following === 'ok', c.j);
  const b = await api(B, '/v1/friends/@alice'); ok('C1: a mutual follow is a friend', b.j.friend === true);
  const pr = await api(C, '/v1/u/alice'); ok('C1: a profile says friend only for mutual follows', pr.s === 200 && pr.j.profile && pr.j.profile.friend === false, pr.j);
  await db.prepare('INSERT INTO blocks (uid, blocked, at) VALUES (?, ?, ?)').bind('dave00001', 'alice0001', Date.now()).run();
  ok('C1: a block ends a friendship at once', (await api(A, '/v1/friends/@dave')).j.friend === false && !(await api(A, '/v1/me/friends')).j.friends.some(x => x.handle === 'dave'));
  await db.prepare('DELETE FROM blocks').run(); }

/* ---------- C2: private feedback comments ---------- */
const post = (await api(A, '/v1/posts', { body: { text: 'New mix is up' } })).j.post;
ok('C2: the author can comment on their own post', post && post.canComment === true && post.commentsPrivate === true, post);
{ const vb = await api(B, '/v1/posts/' + post.id), vc = await api(C, '/v1/posts/' + post.id);
  ok('C2: a friend may comment, a one-way follower may not', vb.j.post.canComment === true && vc.j.post.canComment === false, [vb.j.post.canComment, vc.j.post.canComment]); }
const cb = await api(B, '/v1/posts', { body: { text: 'Kick is too loud', reply_to: post.id } });
ok('C2: a friend comments', cb.s === 200, cb.j);
const cc = await api(C, '/v1/posts', { body: { text: 'nice', reply_to: post.id } });
ok('C2: a non-friend cannot comment (server rule)', cc.s === 403 && cc.j.code === 'friends_only', cc.j);
{ const a = await api(A, '/v1/posts/' + post.id), b = await api(B, '/v1/posts/' + post.id), c = await api(C, '/v1/posts/' + post.id);
  ok('C2: the author reads every comment', a.j.replies.length === 1 && a.j.post.replies === 1, a.j);
  ok('C2: the writer sees their own comment', b.j.replies.length === 1);
  ok('C2: everyone else sees no comments and no count', c.j.replies.length === 0 && c.j.post.replies === 0 && c.j.post.countsHidden === true, c.j.post);
  ok('C2: a comment opened by its id is hidden from others', (await api(C, '/v1/posts/' + cb.j.post.id)).s === 404 && (await api(B, '/v1/posts/' + cb.j.post.id)).s === 200);
  ok('C2: signed out, comments are hidden too', (await api(null, '/v1/posts/' + post.id)).j.replies.length === 0);
  ok('C2: someone\'s Replies tab is private', (await api(C, '/v1/u/bobby/posts?tab=replies')).j.posts.length === 0 && (await api(B, '/v1/u/bobby/posts?tab=replies')).j.posts.length === 1); }
{ const a = await api(A, '/v1/posts/' + post.id), c = (a.j.replies || [])[0] || {};
  ok('C2: the post\'s author may answer a comment (canComment on the comment)', c.canComment === true && c.postAuthor === true, c); }
const ans = await api(A, '/v1/posts', { body: { text: 'Turned it down', reply_to: cb.j.post.id } });
ok('C2: the author answers a comment, the commenter reads it, nobody else', ans.s === 200 && (await api(B, '/v1/posts/' + cb.j.post.id)).j.replies.length === 1 && (await api(C, '/v1/posts/' + ans.j.post.id)).s === 404, ans.j);
ok('C2: comments go one level deep', (await api(B, '/v1/posts', { body: { text: 'x', reply_to: ans.j.post.id } })).s === 400);
ok('C2: a third person cannot answer someone else\'s comment', (await api(D, '/v1/posts', { body: { text: 'x', reply_to: cb.j.post.id } })).s === 404);
{ const lk = await api(C, '/v1/posts/' + post.id + '/like', { body: {} }); ok('C3: likes count but the count is not public', lk.s === 200 && lk.j.likes === 0 && lk.j.countsHidden === true, lk.j);
  ok('C3: the author sees the like count', (await api(A, '/v1/posts/' + post.id)).j.post.likes === 1); }
ok('C2: the author manages (deletes) a comment on their post', (await api(A, '/v1/posts/' + cb.j.post.id, { method: 'DELETE' })).s === 200 && (await api(A, '/v1/posts/' + post.id)).j.replies.length === 0);
ok('C2: someone else cannot delete a comment', (await api(C, '/v1/posts/' + ans.j.post.id, { method: 'DELETE' })).s === 404);
ok('C2: unfollowing ends commenting (friends only, read live)', await (async () => { await db.prepare('DELETE FROM follows WHERE follower = ? AND followee = ?').bind('bobby0001', 'alice0001').run(); const r = await api(B, '/v1/posts', { body: { text: 'x', reply_to: post.id } }); await follow('bobby0001', 'alice0001'); return r.s === 403; })());
{ const g = await api(ADM, '/v1/admin/social'); ok('admin: Friends & comments settings read', g.s === 200 && g.j.privateComments === true && g.j.hideCounts === true && g.j.friendships === 2, g.j);
  ok('admin: only admins', (await api(A, '/v1/admin/social')).s === 403);
  await api(ADM, '/v1/admin/social', { body: { privateComments: false } });
  ok('admin: private comments off: anyone who sees the post may comment', (await api(C, '/v1/posts', { body: { text: 'open now', reply_to: post.id } })).s === 200);
  await api(ADM, '/v1/admin/social', { body: { privateComments: true } });
  ok('admin: back on, that comment is private again', (await api(B, '/v1/posts/' + post.id)).j.replies.every(r => r.author.handle !== 'carol'));
  const ap = await api(ADM, '/v1/admin/posts?handle=bobby'); ok('admin: comments are listed (marked reply) and can be taken down', ap.s === 200 && Array.isArray(ap.j.posts)); }

/* ---------- C3: video updates and version posts ---------- */
const mp4 = new Uint8Array(2000); mp4.set([0, 0, 0, 24, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d]);
{ const st = await api(C, '/v1/posts/audio', { body: { size: mp4.length, video: true } });
  ok('C3: anyone with a username can upload a video (no artist profile needed)', st.s === 200 && st.j.video === true, st.j);
  const p1 = await api(C, `/v1/posts/audio/${st.j.id}/1`, { method: 'PUT', raw: mp4, type: 'application/octet-stream' }); ok('C3: the video is checked by its bytes', p1.s === 200 && p1.j.type === 'video/mp4', p1.j);
  const dn = await api(C, `/v1/posts/audio/${st.j.id}/done`, { body: {} }); ok('C3: upload done', dn.s === 200, dn.j);
  const vp = await api(C, '/v1/posts', { body: { text: 'Studio update', video: { id: st.j.id, duration: 12.3, title: 'Day 1' } } });
  ok('C3: a video post', vp.s === 200 && vp.j.post.video && /^\/v1\/pub\/videos\//.test(vp.j.post.video.url) && vp.j.post.video.title === 'Day 1', vp.j);
  { const ad = await api(ADM, '/v1/admin/posts?videos=1'); ok('admin: Posts can list video updates only', ad.s === 200 && ad.j.posts.length >= 1 && ad.j.posts.every(x => x.video) && ad.j.posts[0].video.size === mp4.length, ad.j); }
  const g = await mf.dispatchFetch('http://x' + vp.j.post.video.url); ok('C3: the video plays from its public link', g.status === 200 && g.headers.get('content-type') === 'video/mp4'); await g.arrayBuffer();
  const bad = await api(C, '/v1/posts/audio', { body: { size: 64 } }); ok('C3: songs still need an artist profile', bad.s === 403);
  const st2 = await api(C, '/v1/posts/audio', { body: { size: 2000, video: true } }), au = new Uint8Array(2000); au.set([0x49, 0x44, 0x33]);
  ok('C3: audio is not accepted as a video', (await api(C, `/v1/posts/audio/${st2.j.id}/1`, { method: 'PUT', raw: au, type: 'application/octet-stream' })).s === 415);
  ok('C3: deleting a video post removes its file', (await api(C, '/v1/posts/' + vp.j.post.id, { method: 'DELETE' })).s === 200 && (await (await mf.getR2Bucket('FILES')).get(vp.j.post.video.url.replace('/v1/', ''))) === null); }
{ await db.prepare('UPDATE profiles SET artist_on = 1 WHERE uid = ?').bind('alice0001').run(); const mp3 = new Uint8Array(3000); mp3.set([0x49, 0x44, 0x33, 3, 0]);
  const st = await api(A, '/v1/posts/audio', { body: { size: mp3.length } }); await api(A, `/v1/posts/audio/${st.j.id}/1`, { method: 'PUT', raw: mp3, type: 'application/octet-stream' }); await api(A, `/v1/posts/audio/${st.j.id}/done`, { body: {} });
  const vp = await api(A, '/v1/posts', { body: { text: '', song: { audio: st.j.id, title: 'Night Drive', duration: 3, version: { project: 'Night Drive EP', tag: 'v2_drums', note: 'new drums' } } } });
  ok('C3: a project version post carries its version', vp.s === 200 && vp.j.post.song.version && vp.j.post.song.version.tag === 'v2_drums' && vp.j.post.song.version.project === 'Night Drive EP', vp.j); }

/* ---------- C4 / P1 / C5 / C6: sending a project ---------- */
const put = (as, key, text, type) => api(as, '/v1/cloud/file/' + key, { method: 'PUT', raw: text, type: type || 'audio/wav' });
const PID = (await api(A, '/v1/collab/projects', { body: { colId: 'proj1', name: 'Night Drive', artist: 'Alice' } })).j.id;
await put(A, 'nd-wav', 'RIFF0000WAVEdata'); await put(A, 'nd-vid', 'video bytes', 'video/mp4');
await api(A, `/v1/collab/p/${PID}/area/songs`, { method: 'PUT', body: { items: [{ id: 's1', title: 'Night Drive', files: [{ key: 'nd-wav', name: 'Night Drive.wav', size: 16, type: 'audio/wav' }] }] } });
await api(A, `/v1/collab/p/${PID}/area/videos`, { method: 'PUT', body: { items: [{ id: 'v1', title: 'Teaser', files: [{ key: 'nd-vid', name: 'Teaser.mp4', size: 11, type: 'video/mp4' }] }] } });
{ const st = await api(A, '/v1/collab/status'); ok('C8/C4: Video Disc assets are an area of their own', st.j.areas.some(a => a.id === 'videos' && a.name === 'Video Disc assets') && st.j.roles.find(r => r.id === 'shared').levels.videos === 'hidden'); }
{ const nf = await api(A, `/v1/collab/p/${PID}/invites`, { body: { kind: 'friends', role: 'shared', toUids: ['bobby0001', 'carol0001'] } });
  ok('C4: sending to someone who is not a friend is refused (server rule)', nf.s === 403 && nf.j.code === 'not_friends' && nf.j.uids.join() === 'carol0001', nf.j);
  const lv = { songs: 'export', videos: 'view', tracklist: 'view' };
  const fr = await api(A, `/v1/collab/p/${PID}/invites`, { body: { kind: 'friends', role: 'shared', all: true, mode: 'copy', levels: lv } });
  ok('C4: send to all Friends: one invite per friend, copy mode', fr.s === 200 && fr.j.mode === 'copy' && fr.j.invites.length === 2 && fr.j.invites.every(i => i.id), fr.j);
  const inv = fr.j.invites.find(i => i.uid === 'bobby0001').id;
  const pv = await api(B, '/v1/collab/invites/preview-audio', { body: { invite: inv } });
  ok('C6: the card previews a song before accepting', pv.s === 200 && /^\/v1\/collab\/s\//.test(pv.j.url) && pv.j.title === 'Night Drive', pv.j);
  const au = await mf.dispatchFetch('http://x' + pv.j.url); ok('C6: the preview link plays', au.status === 200 && (await au.text()).startsWith('RIFF'));
  ok('C6: someone else cannot preview that invite', (await api(C, '/v1/collab/invites/preview-audio', { body: { invite: inv } })).s === 404);
  const v1 = await api(A, `/v1/collab/p/${PID}/versions`, { body: { note: 'first send' } }), v2 = await api(A, `/v1/collab/p/${PID}/versions`, { body: { label: 'Drums!', note: 'new drums' } });
  ok('C5: version tags v1_base, v2_drums', v1.j.version.tag === 'v1_base' && v2.j.version.tag === 'v2_drums' && v2.j.version.note === 'new drums', [v1.j, v2.j]);
  ok('C5: only the owner tags versions', (await api(B, `/v1/collab/p/${PID}/versions`, { body: {} })).s === 404);
  const ac = await api(B, '/v1/collab/accept', { body: { invite: inv } }); ok('C4: the friend accepts', ac.s === 200, ac.j);
  const mine = await api(B, '/v1/collab/mine'); ok('P1: the share mode travels to the member (copy)', mine.j.shared.find(s => s.id === PID).mode === 'copy', mine.j);
  const mv = await api(B, `/v1/collab/p/${PID}`); ok('C5: the member sees the versions and the Video Disc assets they were given', mv.j.me.mode === 'copy' && mv.j.versions.map(v => v.tag).join() === 'v1_base,v2_drums' && mv.j.areas.videos && mv.j.areas.videos.items.length === 1, mv.j);
  const ad = await api(B, `/v1/collab/p/${PID}/versions/${v2.j.version.id}/added`, { body: {} }); ok('C5: Add Version to Library is recorded', ad.s === 200 && ad.j.version === 'v2_drums');
  const ov = await api(A, `/v1/collab/p/${PID}`); ok('C5: the owner sees who added which version', ov.j.adds.length === 1 && ov.j.adds[0].tag === 'v2_drums' && ov.j.adds[0].who.handle === 'bobby' && ov.j.members[0].mode === 'copy', ov.j.adds);
  const nt = await api(A, '/v1/collab/notifications'); ok('C5: the owner is told', nt.j.items.some(x => x.kind === 'added'));
  const lnk = await api(A, `/v1/collab/p/${PID}/invites`, { body: { kind: 'link', role: 'shared', mode: 'live', maxUses: 3 } }); ok('P1: a group chat gets a live link invite (code in the card)', lnk.s === 200 && lnk.j.code && lnk.j.mode === 'live');
  const pvc = await api(C, '/v1/collab/invites/preview-audio', { body: { code: lnk.j.code } }); ok('C6: a link card previews too', pvc.s === 200);
  const adm = await api(ADM, `/v1/admin/collab/${PID}`); ok('admin: a project shows its versions, adds and share modes', adm.s === 200 && adm.j.versions.length === 2 && adm.j.adds.length === 1 && adm.j.invites.some(i => i.mode === 'copy'), adm.j); }

/* ---------- C7: group chat storage vaults ---------- */
const now = Date.now(), G = 'grp_test_0001', DM = 'dm_test_00001';
await db.prepare("INSERT INTO chats (id, kind, created_by, created, updated) VALUES (?, 'group', 'alice0001', ?, ?)").bind(G, now, now).run();
await db.prepare("INSERT INTO chats (id, kind, created_by, created, updated) VALUES (?, 'dm', 'alice0001', ?, ?)").bind(DM, now, now).run();
for (const [u, r] of [['alice0001', 'owner'], ['bobby0001', 'member'], ['carol0001', 'member']]) await db.prepare("INSERT INTO chat_members (chat_id, uid, role, state, joined) VALUES (?, ?, ?, 'inbox', ?)").bind(G, u, r, now).run();
await db.prepare("INSERT INTO chat_members (chat_id, uid, role, state, joined) VALUES (?, ?, 'member', 'inbox', ?)").bind(DM, 'alice0001', now).run();
const att = (as, chat, size) => api(as, `/v1/msg/chats/${chat}/att?vault=1`, { method: 'PUT', raw: new Uint8Array(size), type: 'application/octet-stream' });
{ ok('C7: a group starts with no vault', (await api(B, `/v1/msg/vault/${G}`)).j.on === false);
  ok('C7: only groups have vaults', (await api(A, `/v1/msg/vault/${DM}`)).s === 400);
  ok('C7: not a member: no such chat', (await api(D, `/v1/msg/vault/${G}`)).s === 404);
  ok('C7: a vault upload needs a vault', (await att(B, G, 100)).s === 409);
  const sp = await api(A, `/v1/msg/vault/${G}`, { method: 'PUT', body: { mode: 'split' } }); ok('C7: split billing waits on payments', sp.s === 402 && sp.j.code === 'billing_soon', sp.j);
  ok('C7: only admins change the mode', (await api(B, `/v1/msg/vault/${G}`, { method: 'PUT', body: { mode: 'owner', cap: 1000 } })).s === 403);
  ok('C7: a cap above your remaining storage is refused', (await api(A, `/v1/msg/vault/${G}`, { method: 'PUT', body: { mode: 'owner', cap: 1e15 } })).s === 413);
  const on = await api(A, `/v1/msg/vault/${G}`, { method: 'PUT', body: { mode: 'owner', cap: 1000 } }); ok('C7: single owner backs the vault', on.s === 200 && on.j.mode === 'owner' && on.j.sponsor === 'alice0001' && on.j.cap === 1000 && on.j.billing.available === false, on.j);
  const u1 = await att(B, G, 700); ok('C7: a kept file (no expiry), no alert yet', u1.s === 200 && u1.j.expires === null && u1.j.vault.level === 0 && u1.j.vault.alert === 0, u1.j);
  const u2 = await att(C, G, 120); ok('C7: 82%: the 80% alert, once', u2.j.vault.level === 80 && u2.j.vault.alert === 80, u2.j);
  const u3 = await att(C, G, 10); ok('C7: still 80%: no second alert', u3.j.vault.alert === 0);
  const u4 = await att(B, G, 100); ok('C7: 93%: the 90% alert', u4.j.vault.alert === 90, u4.j);
  ok('C7: full: refused', (await att(B, G, 100)).s === 413);
  const v = await api(C, `/v1/msg/vault/${G}`); ok('C7: live usage and per-member bytes', v.j.used === 930 && v.j.members.find(m => m.uid === 'bobby0001').bytes === 800 && v.j.members.find(m => m.uid === 'carol0001').bytes === 130 && v.j.level === 90, v.j);
  ok('C7: shrinking the cap below what is used is refused', (await api(A, `/v1/msg/vault/${G}`, { method: 'PUT', body: { mode: 'owner', cap: 500 } })).s === 409);
  const pool = await api(A, `/v1/msg/vault/${G}`, { method: 'PUT', body: { mode: 'pool', cap: 600 } }); ok('C7: shared pool: the admin pledges', pool.j.mode === 'pool' && pool.j.cap === 600, pool.j);
  const pl = await api(B, `/v1/msg/vault/${G}/pledge`, { method: 'PUT', body: { bytes: 1000 } }); ok('C7: members pledge capacity, the pool is the sum', pl.s === 200 && pl.j.cap === 1600 && pl.j.members.find(m => m.uid === 'bobby0001').pledge === 1000, pl.j);
  ok('C7: a pledge that would leave the pool below what is used is refused', (await api(B, `/v1/msg/vault/${G}/pledge`, { method: 'PUT', body: { bytes: 100 } })).s === 409);
  const al = await api(ADM, '/v1/admin/vaults'); ok('admin: every vault with its usage (no contents)', al.s === 200 && al.j.vaults.length === 1 && al.j.vaults[0].used === 930 && al.j.vaults[0].files === 4 && al.j.vaults[0].cap === 1600, al.j);
  ok('admin: only admins', (await api(A, '/v1/admin/vaults')).s === 403);
  const off = await api(ADM, `/v1/admin/vaults/${G}/off`, { body: {} }); const left = (await db.prepare('SELECT COUNT(*) n FROM msg_blobs WHERE chat_id = ? AND vault = 0 AND expires > ?').bind(G, Date.now()).first()).n;
  ok('admin: turning a vault off: its files last the usual week', off.s === 200 && left === 4 && (await api(A, `/v1/msg/vault/${G}`)).j.on === false); }

console.log(`\n${n - fails}/${n} passed`); await mf.dispose(); if (fails) process.exit(1);
