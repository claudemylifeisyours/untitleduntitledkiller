// Attachments by plan (owner, 2026-12-01): free 25 MB per file; Listener and above up to their remaining cloud storage, at most 2 GB.
// Covers GET /v1/msg/limits, the cloudref check, the signed link for a shared cloud file (Range, expiry, tampering) and limitFor on its own
// (ENFORCE_PLANS off: every account counts as paid, as in the Content Drawer). Run: node test/msg-limits.mjs
import { Miniflare } from 'miniflare';
import { readFileSync } from 'node:fs';
import { limitFor, MAX_ATT, MAX_FILE_CAP } from '../src/messages.js';
import * as E from '../../../shared/e2e.js';

const { privateKey } = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
const mf = new Miniflare({ modules: true, modulesRoot: new URL('../../..', import.meta.url).pathname, modulesRules: [{ type: 'ESModule', include: ['**/*.js'] }], scriptPath: new URL('../src/index.js', import.meta.url).pathname, compatibilityDate: '2024-11-01', compatibilityFlags: ['nodejs_compat'],
  d1Databases: ['DB'], r2Buckets: ['FILES'], durableObjects: { CHATS: 'ChatRoom' }, bindings: { TOKEN_KEY: JSON.stringify(await crypto.subtle.exportKey('jwk', privateKey)), DEV_AUTH: '1', FIREBASE_PROJECT: 'compass-b7b11', ADMIN_EMAILS: 'admin@example.com', ENFORCE_PLANS: '1' } });
const db = await mf.getD1Database('DB'), R2 = await mf.getR2Bucket('FILES');
for (const st of readFileSync(new URL('../schema.sql', import.meta.url), 'utf8').replace(/--.*$/gm, '').split(';').map(s => s.trim()).filter(Boolean)) await db.prepare(st).run();
for (const u of ['alice', 'bob', 'carol']) await db.prepare('INSERT INTO profiles (uid, handle, joined, updated) VALUES (?, ?, 0, 0)').bind(u, u).run();
let fails = 0; const ok = (name, v, x) => { console.log((v ? 'PASS ' : 'FAIL ') + name); if (!v) { fails++; if (x !== undefined) console.log('   ', JSON.stringify(x).slice(0, 400)); } };
const api = async (as, path, { method, body, headers } = {}) => { const r = await mf.dispatchFetch('http://x' + path, { method: method || (body !== undefined ? 'POST' : 'GET'), headers: { ...(as ? { authorization: 'Bearer dev:' + as } : {}), 'content-type': 'application/json', ...(headers || {}) }, body: body !== undefined ? JSON.stringify(body) : undefined });
  const ct = r.headers.get('content-type') || ''; return { s: r.status, h: r.headers, j: ct.includes('json') ? await r.json() : null, t: ct.includes('json') ? null : new Uint8Array(await r.arrayBuffer()) }; };
const A = 'alice:alice@example.com', B = 'bob:bob@example.com', C = 'carol:carol@example.com', GB = 1024 ** 3, MB = 1024 ** 2;
const plan = (uid, plan, limit, bytes = 0, pro = 0) => db.prepare('INSERT INTO cloud_users (uid, bytes, trial_start, plan, limit_bytes, pro) VALUES (?, ?, 0, ?, ?, ?) ON CONFLICT(uid) DO UPDATE SET bytes = excluded.bytes, plan = excluded.plan, limit_bytes = excluded.limit_bytes, pro = excluded.pro').bind(uid, bytes, plan, limit, pro).run();
await plan('alice', 'listener', 100 * GB, 10 * GB); await plan('bob', 'trial', null, 0); await plan('carol', 'artist', 500 * GB, 499.99 * GB);

/* limitFor on its own */
ok('limitFor: ENFORCE_PLANS off, a free account counts as paid (capped at 2 GB by what is left)', limitFor({ plan: 'trial', bytes: 0 }, {}).paid === true && limitFor({ plan: 'trial', bytes: 0 }, {}).max === 2 * GB);
ok('limitFor: enforced, a free account gets 25 MB and the plan line', (l => l.max === MAX_ATT && !l.paid && /25 MB/.test(l.line) && /2 GB/.test(l.line))(limitFor({ plan: 'trial', bytes: 0 }, { ENFORCE_PLANS: '1' })));
ok('limitFor: Pro counts as paid', limitFor({ plan: 'trial', bytes: 0, pro: 1 }, { ENFORCE_PLANS: '1' }).paid === true);
ok('limitFor: an ended plan is free again', limitFor({ plan: 'listener', limit_bytes: 100 * GB, bytes: 0, plan_until: 1 }, { ENFORCE_PLANS: '1' }).paid === false);
ok('limitFor: never below 25 MB, never above 2 GB', limitFor({ plan: 'listener', limit_bytes: 1 * GB, bytes: 1 * GB }, { ENFORCE_PLANS: '1' }).max === MAX_ATT && limitFor({ plan: 'label', limit_bytes: 10240 * GB, bytes: 0 }, { ENFORCE_PLANS: '1' }).max === MAX_FILE_CAP);

/* the route */
const la = await api(A, '/v1/msg/limits'), lb = await api(B, '/v1/msg/limits'), lc = await api(C, '/v1/msg/limits');
ok('limits: signed out is refused', (await api(null, '/v1/msg/limits')).s === 401);
ok('limits: a Listener with 90 GB free can send 2 GB per file, one formal line', la.s === 200 && la.j.paid && la.j.max === 2 * GB && /^Files up to 2 GB \(your remaining cloud storage, at most 2 GB\)\.$/.test(la.j.line), la.j);
ok('limits: a free account has 25 MB and is told what the plans give', lb.j.paid === false && lb.j.max === 25 * MB && /Listener plans and above/.test(lb.j.line), lb.j);
ok('limits: an Artist with 10 MB left still has 25 MB, and the line says to free space', lc.j.paid && lc.j.max === 25 * MB && /Free some cloud storage/.test(lc.j.line), lc.j);

/* a chat, a cloud file and cloudref */
for (const [as, uid] of [[A, 'alice'], [B, 'bob'], [C, 'carol']]) { const id = await E.createIdentity(uid), dev = await E.createDevice(); await api(as, '/v1/msg/identity', { body: { ecdh: id.pub.ecdh, sign: id.pub.sign } }); await api(as, '/v1/msg/devices', { body: { ...dev.pub, cert: await E.certifyDevice(id, dev.pub) } }); }
for (const [a, b] of [['alice', 'bob'], ['bob', 'alice'], ['carol', 'alice'], ['alice', 'carol']]) await db.prepare("INSERT INTO follows (follower, followee, at, state) VALUES (?, ?, 0, 'ok')").bind(a, b).run();
const dm = (await api(A, '/v1/msg/chats', { body: { kind: 'dm', with: '@bob' } })).j, chat = dm && dm.chat;
ok('setup: a DM between alice and bob', !!chat, dm);
if (chat) {
  const put = (uid, key, size) => R2.put(`users/${uid}/files/${key}`, new Uint8Array(size).map((_, i) => i % 251), { httpMetadata: { contentType: 'video/mp4' } });
  await put('alice', 'clip.mp4', 30 * MB); await put('bob', 'clip.mp4', 30 * MB); await put('bob', 'small.mp4', 1 * MB);
  const ra = await api(A, `/v1/msg/chats/${chat.id}/cloudref`, { body: { key: 'clip.mp4', name: 'clip.mp4' } });
  ok('cloudref: a paid account shares a 30 MB file from its cloud', ra.s === 200 && !!ra.j.ref && ra.j.size === 30 * MB, ra);
  const rb = await api(B, `/v1/msg/chats/${chat.id}/cloudref`, { body: { key: 'clip.mp4', name: 'clip.mp4' } });
  ok('cloudref: a free account is refused above 25 MB, with the plan line', rb.s === 413 && /30 MB/.test(rb.j.error) && /Listener plans and above/.test(rb.j.error), rb);
  const rs = await api(B, `/v1/msg/chats/${chat.id}/cloudref`, { body: { key: 'small.mp4', name: 'small.mp4' } });
  ok('cloudref: a free account can still share a small cloud file', rs.s === 200, rs);
  /* the link */
  const lk = await api(B, `/v1/msg/chats/${chat.id}/ref/${ra.j.ref}/link`);
  ok('link: the other person in the chat gets a signed link', lk.s === 200 && /^\/v1\/msg\/rl\/[\w-]+\.[\w-]+$/.test(lk.j.url) && lk.j.name === 'clip.mp4' && lk.j.size === 30 * MB, lk);
  ok('link: someone outside the chat gets nothing', (await api(C, `/v1/msg/chats/${chat.id}/ref/${ra.j.ref}/link`)).s !== 200);
  const f1 = await api(null, lk.j.url);
  ok('link: it opens with no sign-in header, as video', f1.s === 200 && f1.h.get('content-type') === 'video/mp4' && f1.t.length === 30 * MB && f1.h.get('accept-ranges') === 'bytes');
  const f2 = await api(null, lk.j.url, { headers: { range: 'bytes=100-199' } });
  ok('link: Range works (the video can seek)', f2.s === 206 && f2.t.length === 100 && f2.h.get('content-range') === `bytes 100-199/${30 * MB}` && f2.t[0] === 100 % 251);
  const f3 = await api(null, lk.j.url + '?dl=1');
  ok('link: ?dl=1 is a download with the file name', f3.s === 200 && /attachment; filename\*=UTF-8''clip\.mp4/.test(f3.h.get('content-disposition') || ''));
  ok('link: a changed signature gets nothing', (await api(null, lk.j.url.replace(/\.(.)/, (_, c) => '.' + (c === 'A' ? 'B' : 'A')))).s === 403);
  ok('link: a changed body gets nothing', (await api(null, lk.j.url.replace('/rl/', '/rl/x'))).s === 403);
  { const body = btoa(JSON.stringify({ r: ra.j.ref, e: 1 })).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_'); ok('link: one with no valid signature is refused', (await api(null, `/v1/msg/rl/${body}.${'A'.repeat(43)}`)).s === 403); }
  await R2.delete('users/alice/files/clip.mp4');
  ok('link: the sender removing the file ends it (410)', (await api(null, lk.j.url)).s === 410);
}
console.log(fails ? fails + ' FAILED' : 'all passed'); await mf.dispose(); process.exit(fails ? 1 : 0);
