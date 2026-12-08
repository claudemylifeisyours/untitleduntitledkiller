// Profile saves merge, never replace (fx-profloss): a blank never erases what is there unless it is asked for with clear.
// Run: node test/profile-merge.mjs
import { Miniflare } from 'miniflare';
import { readFileSync } from 'node:fs';

const { privateKey } = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
const TOKEN_KEY = JSON.stringify(await crypto.subtle.exportKey('jwk', privateKey));
const mk = async extra => { const mf = new Miniflare({ modules: true, modulesRoot: new URL('../../..', import.meta.url).pathname, modulesRules: [{ type: 'ESModule', include: ['**/*.js'] }], scriptPath: new URL('../src/index.js', import.meta.url).pathname, compatibilityDate: '2025-06-01',
  d1Databases: ['DB'], r2Buckets: ['FILES'], durableObjects: { CHATS: 'ChatRoom', HUBS: 'DeviceHub' }, bindings: { TOKEN_KEY, DEV_AUTH: '1', FIREBASE_PROJECT: 'compass-b7b11', ADMIN_EMAILS: 'admin@example.com', ...extra } });
  const db = await mf.getD1Database('DB'); for (const st of readFileSync(new URL('../schema.sql', import.meta.url), 'utf8').replace(/--.*$/gm, '').split(';').map(s => s.trim()).filter(Boolean)) await db.prepare(st).run(); return { mf, db }; };
const { mf } = await mk({});
let fails = 0, n = 0; const ok = (name, v, extra) => { n++; console.log((v ? 'PASS ' : 'FAIL ') + name); if (!v) { fails++; if (extra !== undefined) console.log('   ', JSON.stringify(extra).slice(0, 500)); } };
const api = async (as, path, { method, body } = {}) => {
  const r = await mf.dispatchFetch('http://x' + path, { method: method || (body !== undefined ? 'POST' : 'GET'), headers: { ...(as ? { authorization: 'Bearer dev:' + as } : {}), 'content-type': 'application/json' }, body: body !== undefined ? JSON.stringify(body) : undefined });
  const ct = r.headers.get('content-type') || ''; return { s: r.status, j: ct.includes('json') ? await r.json() : null };
};
const A = 'alice001:alice@example.com', B = 'bob00001:bob@example.com';
const put = (as, body) => api(as, '/v1/me/profile', { method: 'PUT', body }), get = async as => (await api(as, '/v1/me/profile')).j.profile;
await api(A, '/v1/me/profile'); await api(A, '/v1/me/handle', { body: { handle: 'alice' } }); await api(B, '/v1/me/profile'); await api(B, '/v1/me/handle', { body: { handle: 'bob' } });
const FULL = { name: 'Alice', bio: 'my bio', location: 'Oslo', website: 'https://alice.example.com', instagram: 'alice_ig', tiktok: 'alice.tt', roles: ['artist', 'producer'], birth: '1999-05-05' };
ok('a full profile saves', (await put(A, FULL)).s === 200);
const snap = async () => { const p = await get(A); return JSON.stringify([p.name, p.bio, p.location, p.website, p.instagram, p.tiktok, p.roles, p.birth]); };
const FULLSNAP = await snap();

/* the wipe: a client that had not loaded the profile sends every box empty */
const wipe = await put(A, { name: '', bio: '', location: '', website: '', instagram: '', tiktok: '', roles: [] });
ok('an all-blank save is refused (409, blank_needs_clear)', wipe.s === 409 && wipe.j.code === 'blank_needs_clear', wipe);
ok('nothing was lost after the blank save', (await snap()) === FULLSNAP);
for (const f of ['name', 'bio', 'location', 'website', 'instagram', 'tiktok']) { const r = await put(A, { [f]: '' }); ok('blanking only ' + f + ' is refused', r.s === 409 && r.j.field === f, r); }
{ const r = await put(A, { roles: [] }); ok('emptying roles is refused', r.s === 409 && r.j.field === 'roles', r); }
{ const r = await put(A, { birth: null }); ok('removing the birth date is refused', r.s === 409 && r.j.field === 'birth', r); }
ok('still nothing lost', (await snap()) === FULLSNAP);
{ const r = await put(A, { name: 'Alice B', bio: '' }); ok('a real change next to a blank is refused as a whole', r.s === 409, r); ok('the real change was not half-applied', (await get(A)).name === 'Alice'); }

/* merge: only the sent fields change */
{ const r = await put(A, { bio: 'new bio' }); const p = await get(A); ok('a partial save changes only that field', r.s === 200 && p.bio === 'new bio' && p.name === 'Alice' && p.location === 'Oslo' && p.website === 'https://alice.example.com' && p.instagram === 'alice_ig' && p.roles.join() === 'artist,producer', p); }
ok('theme-only saves (the desktop sends these in the background) keep everything', (await put(A, { skin: 'crystal', tone: null })).s === 200 && (await get(A)).bio === 'new bio' && (await get(A)).location === 'Oslo');
ok('unchanged values sent again are fine', (await put(A, { ...FULL, bio: 'new bio' })).s === 200);

/* explicit clear */
{ const r = await put(A, { clear: ['bio', 'location'] }); const p = await get(A); ok('clear empties exactly those fields', r.s === 200 && p.bio === '' && p.location === '' && p.name === 'Alice' && p.website === 'https://alice.example.com', p); }
{ const r = await put(A, { website: '', clear: ['website'] }); ok('blank plus clear works', r.s === 200 && (await get(A)).website === ''); }
{ const r = await put(A, { roles: [], clear: ['roles'], birth: null }); ok('a blank birth that is not listed in clear is refused', r.s === 409 && (await get(A)).roles.join() === 'artist,producer');
  const r2 = await put(A, { roles: [], clear: ['roles', 'birth'] }); const p = await get(A); ok('roles and birth clear when listed', r2.s === 200 && p.roles.length === 0 && !p.birth, p); }
ok('blank over an already-blank field is fine (nothing to lose)', (await put(A, { bio: '', location: '' })).s === 200);
ok('clear with a bad field is refused', (await put(A, { clear: ['handle'] })).s === 400 && (await put(A, { clear: 'bio' })).s === 400 && (await put(A, { clear: ['skin'] })).s === 400);
ok('a new value and a clear for the same field is refused', (await put(A, { bio: 'x', clear: ['bio'] })).s === 400);
ok('an empty request is still refused', (await put(A, {})).s === 400 && (await put(A, { clear: [] })).s === 400);
ok("bob's profile is untouched by all of this", (await get(B)).bio === '' && (await get(B)).name !== 'Alice');

/* a full form from the phone/web with blanks */
await put(A, { bio: 'again', name: 'Alice' });
{ const r = await put(A, { name: 'Alice', bio: '', location: '', website: '', instagram: '', tiktok: '', roles: ['artist'] }); ok('a full form with blanks is refused, not applied', r.s === 409 && (await get(A)).bio === 'again', r); }
console.log(fails ? fails + ' of ' + n + ' failed' : 'all ' + n + ' passed'); await mf.dispose(); process.exit(fails ? 1 : 0);
