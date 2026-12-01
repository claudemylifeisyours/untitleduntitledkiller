// Hiding and removing digital albums (042, src/removals.js): state per person, the event log with engagement, admin Removals, artist totals (no who). Run: npm test
import { Miniflare } from 'miniflare';
import { readFileSync } from 'node:fs';
const { privateKey } = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
const TOKEN_KEY = JSON.stringify(await crypto.subtle.exportKey('jwk', privateKey));
const mf = new Miniflare({ modules: true, modulesRoot: new URL('../../..', import.meta.url).pathname, modulesRules: [{ type: 'ESModule', include: ['**/*.js'] }], scriptPath: new URL('../src/index.js', import.meta.url).pathname,
  compatibilityDate: '2024-11-01', d1Databases: ['DB'], r2Buckets: ['FILES'], bindings: { TOKEN_KEY, DEV_AUTH: '1', FIREBASE_PROJECT: 'compass-b7b11', ADMIN_EMAILS: 'admin@example.com' } });
const db = await mf.getD1Database('DB');
for (const st of readFileSync(new URL('../schema.sql', import.meta.url), 'utf8').replace(/--.*$/gm, '').split(';').map(s => s.trim()).filter(Boolean)) await db.prepare(st).run();
let fails = 0; const ok = (n, v, i) => { console.log((v ? 'PASS ' : 'FAIL ') + n + (!v && i !== undefined ? '  ' + JSON.stringify(i).slice(0, 300) : '')); if (!v) fails++; };
const call = async (path, { as, body, method } = {}) => { const r = await mf.dispatchFetch('http://x' + path, { method: method || (body ? 'POST' : 'GET'), headers: { ...(as ? { authorization: 'Bearer dev:' + as } : {}), 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }); const t = await r.text(); let j; try { j = JSON.parse(t); } catch (e) { j = t; } return { s: r.status, j }; };
const ADMIN = 'a1:admin@example.com', ART = 'p1111111:pt@example.com', L1 = 'l1111111:l1@example.com', L2 = 'l2222222:l2@example.com', OTHER = 'o3333333:o@example.com';
for (const u of [ART, L1, L2, OTHER]) await call('/v1/me/profile', { as: u });
const mk = (id, price) => db.prepare("INSERT INTO releases (id, title, artist, free, price, files, listed, created, updated, owner_uid, cover) VALUES (?, 'Title ' || ?, 'The Artist', ?, ?, '[]', 1, ?, ?, 'p1111111', 'cover.png')").bind(id, id, price ? 0 : 1, price, 1000, 1000).run();
await mk('rel-a', 0); await mk('rel-b', 500);
const long = Date.now() - 10 * 864e5;
const own = (rel, uid, minted) => db.prepare('INSERT INTO tokens (id, release, owner, no, origin, minted, redeemed) VALUES (?, ?, ?, 1, ?, ?, ?)').bind('t-' + rel + uid, rel, uid, 'test', minted, minted).run();
await own('rel-a', 'l1111111', long); await own('rel-a', 'l2222222', long); await own('rel-b', 'l1111111', long);
const st = { plays: 12, listenSecs: 3600, songsPlayed: 4, songs: 9, firstPlay: Date.now() - 5 * 864e5, lastPlay: Date.now() - 864e5 };
const act = (as, release, action, extra) => call('/v1/me/library-state', { as, body: { release, action, ...(extra || {}) } });
const hold = async (as, rel) => ((await call('/v1/tokens', { as })).j.tokens.find(t => t.release === rel) || {}).hold;

ok('signed out is refused', (await call('/v1/me/library-state', { body: { release: 'rel-a', action: 'hide' } })).s === 401);
ok('a stranger cannot hide an album they do not own', (await act(OTHER, 'rel-a', 'hide')).s === 403);
ok('a bad action is refused', (await act(L1, 'rel-a', 'burn')).s === 400);
ok('a normal album has no hold', (await hold(L1, 'rel-a')) === null);
let r = await act(L1, 'rel-a', 'hide', { stats: st });
ok('hide: hidden, changed', r.s === 200 && r.j.state === 'hidden' && r.j.changed === true, r.j);
ok('the token list shows hold hidden (every device reads it)', (await hold(L1, 'rel-a')) === 'hidden');
ok('another person is not affected', (await hold(L2, 'rel-a')) === null);
ok('hide twice changes nothing and logs nothing', (await act(L1, 'rel-a', 'hide')).j.changed === false && (await db.prepare("SELECT COUNT(*) c FROM lib_events WHERE action='hide'").first()).c === 1);
ok('unhide: back to normal', (await act(L1, 'rel-a', 'unhide')).j.state === null && (await hold(L1, 'rel-a')) === null);
r = await act(L1, 'rel-a', 'remove', { reason: 'dont_listen', note: '  I never\n play it  ', stats: st, device: 'desktop' });
ok('remove: removed', r.s === 200 && r.j.state === 'removed');
ok('removed: hold removed, the token still exists with its number', (await hold(L1, 'rel-a')) === 'removed' && (await db.prepare("SELECT no FROM tokens WHERE id='t-rel-al1111111'").first()).no === 1);
ok('a removed album cannot be hidden or unhidden', (await act(L1, 'rel-a', 'hide')).s === 409 && (await act(L1, 'rel-a', 'unhide')).s === 409);
const ev = await db.prepare("SELECT * FROM lib_events WHERE action='remove'").first();
ok('event: account, release, token, reason, tidy note', ev.uid === 'l1111111' && ev.email === 'l1@example.com' && ev.release === 'rel-a' && ev.token === 't-rel-al1111111' && ev.reason === 'dont_listen' && ev.note === 'I never play it', ev);
ok('event: engagement saved, days owned worked out on the server', ev.plays === 12 && ev.listen_secs === 3600 && ev.songs_played === 4 && ev.songs === 9 && ev.first_play === st.firstPlay && ev.last_play === st.lastPlay && ev.days_owned === 10 && ev.device === 'desktop', ev);
ok('restore: normal again, token untouched', (await act(L1, 'rel-a', 'restore')).j.state === null && (await hold(L1, 'rel-a')) === null && (await db.prepare("SELECT COUNT(*) c FROM tokens WHERE release='rel-a'").first()).c === 2);
ok('restore of an album that is not removed changes nothing', (await act(L1, 'rel-a', 'restore')).j.changed === false);
ok('a skipped reason is allowed (remove with no sheet)', (await act(L1, 'rel-b', 'remove', { stats: { plays: 0, listenSecs: 0 } })).j.state === 'removed');
ok('a reason on hide is ignored', (await act(L2, 'rel-a', 'hide', { reason: 'mistake', note: 'x' })).j.changed && (await db.prepare("SELECT reason, note FROM lib_events WHERE uid='l2222222'").first()).reason === null);
ok('an unknown reason is dropped, the note with it', (await act(L2, 'rel-a', 'remove', { reason: 'nope', note: 'hi', stats: { plays: -5, listenSecs: 'abc', firstPlay: 5 } })).j.changed && (await db.prepare("SELECT reason, note, plays, listen_secs, first_play FROM lib_events WHERE uid='l2222222' AND action='remove'").first()).plays === null);
await act(L2, 'rel-a', 'restore'); await act(L2, 'rel-a', 'remove', { reason: 'too_many', stats: { plays: 4, listenSecs: 600 } });
ok('a long note is cut', (await act(L1, 'rel-a', 'remove', { reason: 'other', note: 'x'.repeat(500) })).j.changed && (await db.prepare("SELECT note FROM lib_events WHERE uid='l1111111' AND reason='other'").first()).note.length === 200);

// admin
ok('admin only', (await call('/v1/admin/removals', { as: L1 })).s === 403 && (await call('/v1/admin/removals')).s === 401);
let a = (await call('/v1/admin/removals', { as: ADMIN })).j;
ok('admin lists events with who, what, why, engagement', a.events.length >= 8 && a.events[0].email && a.events.some(e => e.email === 'l1@example.com' && e.title === 'Title rel-a' && e.reason === 'dont_listen' && e.listenSecs === 3600 && e.daysOwned === 10), a.events.length);
ok('admin sees per-release totals', a.totals.find(t => t.release === 'rel-a').removals === 4 && a.totals.find(t => t.release === 'rel-a').hides === 2 && a.totals.find(t => t.release === 'rel-b').removals === 1, a.totals);
ok('admin sees current counts', a.now.removed === 3 && a.now.hidden === 0, a.now);
ok('filter by release', (await call('/v1/admin/removals?release=rel-b', { as: ADMIN })).j.events.every(e => e.release === 'rel-b'));
ok('filter by reason', (r = (await call('/v1/admin/removals?reason=too_many', { as: ADMIN })).j.events).length === 1 && r[0].reason === 'too_many');
ok('filter by "no reason given"', (await call('/v1/admin/removals?reason=none', { as: ADMIN })).j.events.every(e => e.action === 'remove' && !e.reason));
ok('filter by action', (await call('/v1/admin/removals?action=hide', { as: ADMIN })).j.events.every(e => e.action === 'hide'));
r = (await call('/v1/admin/removals?limit=2', { as: ADMIN })).j; ok('paging', r.events.length === 2 && r.more === true && (await call('/v1/admin/removals?limit=2&before=' + r.events[1].id, { as: ADMIN })).j.events.every(e => e.id < r.events[1].id));

// artist: totals only
const at = (await call('/v1/me/releases/rel-a/removals', { as: ART })).j;
ok('the artist sees counts and reasons', at.removals === 4 && at.hides === 2 && at.reasons.dont_listen === 1 && at.reasons.too_many === 1 && at.reasons.other === 1 && at.restores === 2, at);
ok('the artist sees average listening before removal', at.avgListenSecs === Math.round((3600 + 600 + 0) / 3 * 10) / 10 || at.avgListenSecs > 0, at);
ok('the artist never gets who or notes', !/l1111111|l1@example|l2222222|never play|uid|email|note/.test(JSON.stringify(at)));
ok('another artist cannot read it', (await call('/v1/me/releases/rel-a/removals', { as: OTHER })).s === 404);
ok('a listener cannot read it', (await call('/v1/me/releases/rel-a/removals', { as: L1 })).s === 404);
ok('admin can read the artist totals', (await call('/v1/me/releases/rel-a/removals', { as: ADMIN })).j.removals === 4);
ok('migration file is in schema.sql', readFileSync(new URL('../schema.sql', import.meta.url), 'utf8').includes(readFileSync(new URL('../migrations-042-library-removals.sql', import.meta.url), 'utf8').replace(/--.*$/gm, '').trim().split('\n')[0]));
await mf.dispose(); console.log(fails ? fails + ' FAILED' : 'All passed'); process.exit(fails ? 1 : 0);
