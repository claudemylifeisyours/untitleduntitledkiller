// Local test of the token server with Miniflare (D1 and R2 simulated in memory). Run: npm test
import { Miniflare } from 'miniflare';
import { readFileSync } from 'node:fs';
import { cloudRoute, deckApply, DECK_DEFAULT } from '../src/cloud.js';

const { privateKey, publicKey } = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
const TOKEN_KEY = JSON.stringify(await crypto.subtle.exportKey('jwk', privateKey));
const mf = new Miniflare({ modules: true, modulesRoot: new URL('../../..', import.meta.url).pathname, modulesRules: [{ type: 'ESModule', include: ['**/*.js'] }], scriptPath: new URL('../src/index.js', import.meta.url).pathname, compatibilityDate: '2025-06-01',
  d1Databases: ['DB'], r2Buckets: ['FILES'], bindings: { TOKEN_KEY, DEV_AUTH: '1', FIREBASE_PROJECT: 'compass-b7b11', ADMIN_EMAILS: 'admin@example.com' } });
const db = await mf.getD1Database('DB');
for (const st of readFileSync(new URL('../schema.sql', import.meta.url), 'utf8').replace(/--.*$/gm, '').split(';').map(s => s.trim()).filter(Boolean)) await db.prepare(st).run();
await (await mf.getR2Bucket('FILES')).put('releases/movie/01 Movie Intro.wav', 'RIFFdata', { httpMetadata: { contentType: 'audio/wav' } });

let fails = 0; const ok = (name, v) => { console.log((v ? 'PASS ' : 'FAIL ') + name); if (!v) fails++; };
const call = async (path, { as, body } = {}) => { const r = await mf.dispatchFetch('http://x' + path, { method: body ? 'POST' : 'GET', headers: { ...(as ? { authorization: 'Bearer dev:' + as } : {}), 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }); const t = await r.text(); let j; try { j = JSON.parse(t); } catch (e) { j = t; } return { s: r.status, j }; };
const unb64u = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), c => c.charCodeAt(0));
const pub = await crypto.subtle.importKey('jwk', (await call('/v1/key')).j.key, { name: 'Ed25519' }, false, ['verify']);
const verify = c => crypto.subtle.verify({ name: 'Ed25519' }, pub, unb64u(c.sig), new TextEncoder().encode(c.payload));

ok('health', (await call('/v1/health')).j.ok === true);
ok('signed out is refused', (await call('/v1/tokens')).s === 401);
ok('non-admin cannot make releases', (await call('/v1/admin/release', { as: 'u1:fan@example.com', body: { id: 'movie', title: 'Movie', artist: 'sxteen ways', free: true } })).s === 403);
ok('admin makes a free release', (await call('/v1/admin/release', { as: 'a1:admin@example.com', body: { id: 'movie', title: 'Movie', artist: 'sxteen ways', free: true, listed: true, files: ['01 Movie Intro.wav'] } })).j.ok);
ok('admin makes a 2-copy edition', (await call('/v1/admin/release', { as: 'a1:admin@example.com', body: { id: 'rare', title: 'Rare', artist: 'sxteen ways', size: 2 } })).j.ok);

const c1 = await call('/v1/claim', { as: 'u1:fan@example.com', body: { release: 'movie' } });
ok('claim a free album', c1.s === 200 && !c1.j.already); if (c1.s !== 200) console.log(c1);
ok('certificate signature checks out', await verify(c1.j.cert));
const forged = { ...c1.j.cert, payload: c1.j.cert.payload.slice(0, -2) + 'AA' };
ok('a changed certificate fails the check', !(await verify(forged)));
ok('unlimited copies are numbered too', JSON.parse(atob(c1.j.cert.payload.replace(/-/g, '+').replace(/_/g, '/'))).no === 1);
ok('claiming again gives the same token', (await call('/v1/claim', { as: 'u1:fan@example.com', body: { release: 'movie' } })).j.token === c1.j.token);
ok('a draft album cannot be claimed', (await call('/v1/claim', { as: 'u1:fan@example.com', body: { release: 'rare' } })).s === 404);
await call('/v1/admin/release', { as: 'a1:admin@example.com', body: { id: 'rare', title: 'Rare', artist: 'sxteen ways', size: 2, listed: true } });
ok('paid album cannot be claimed free', (await call('/v1/claim', { as: 'u1:fan@example.com', body: { release: 'rare' } })).s === 402);
await call('/v1/admin/release', { as: 'a1:admin@example.com', body: { id: 'rare', title: 'Rare', artist: 'sxteen ways', size: 2 } });

const codes = (await call('/v1/admin/codes', { as: 'a1:admin@example.com', body: { release: 'rare', count: 3, batch: 'meet and greet' } })).j.codes;
ok('admin makes 3 codes', codes && codes.length === 3);
const r1 = await call('/v1/redeem', { as: 'u2:a@example.com', body: { code: codes[0].toLowerCase().replace(/-/g, ' ') } });
ok('redeem a code (any case, any spacing)', r1.s === 200 && JSON.parse(atob(r1.j.cert.payload.replace(/-/g, '+').replace(/_/g, '/'))).no === 1);
ok('same code twice by someone else is refused', (await call('/v1/redeem', { as: 'u3:b@example.com', body: { code: codes[0] } })).s === 409);
ok('second copy', (await call('/v1/redeem', { as: 'u3:b@example.com', body: { code: codes[1] } })).s === 200);
const r3 = await call('/v1/redeem', { as: 'u4:c@example.com', body: { code: codes[2] } });
ok('third copy of a 2-copy edition is sold out', r3.s === 409 && /Sold out/.test(r3.j.error));
ok('a code that hit a sold-out edition stays unused', !(await db.prepare('SELECT used_by FROM codes WHERE used_by IS NOT NULL').all()).results.some(x => x.used_by === 'u4'));
ok('wrong code', (await call('/v1/redeem', { as: 'u4:c@example.com', body: { code: 'AAAA-BBBB-CCCC' } })).s === 404);

const list = await call('/v1/tokens', { as: 'u1:fan@example.com' });
ok('my tokens list', list.j.tokens.length === 1 && list.j.tokens[0].release === 'movie' && await verify(list.j.tokens[0].cert));
// sealed copies: a new copy arrives sealed; only its owner can open it, and opening is what counts the sale
{ const tok = list.j.tokens[0], song = '/v1/files/movie/' + encodeURIComponent('01 Movie Intro.wav');
  ok('seal: a new copy arrives sealed', c1.j.redeemed === null && tok.redeemed === null);
  ok('seal: a code-card copy arrives sealed too', r1.j.redeemed === null);
  const st0 = await call('/v1/stream', { as: 'u1:fan@example.com', body: { release: 'movie' } });
  ok('seal: no stream links while sealed', st0.s === 409 && st0.j.sealed === true && st0.j.error === 'Open this album first' && !st0.j.urls);
  const f0 = await call(song, { as: 'u1:fan@example.com' }); ok('seal: no file downloads while sealed', f0.s === 409 && f0.j.sealed === true);
  ok('seal: someone else cannot open your copy', (await call('/v1/tokens/' + tok.id + '/redeem', { as: 'u9:x@example.com', body: {} })).s === 404 && (await db.prepare('SELECT redeemed FROM tokens WHERE id = ?').bind(tok.id).first()).redeemed === null);
  ok('seal: another owner cannot open it either', (await call('/v1/tokens/' + tok.id + '/redeem', { as: 'u2:a@example.com', body: {} })).s === 404);
  ok('seal: signed out cannot open it', (await call('/v1/tokens/' + tok.id + '/redeem', { body: {} })).s === 401);
  ok('seal: GET does not open it', (await call('/v1/tokens/' + tok.id + '/redeem', { as: 'u1:fan@example.com' })).s === 404);
  ok('seal: a made-up copy id', (await call('/v1/tokens/tok_nope1234/redeem', { as: 'u1:fan@example.com', body: {} })).s === 404);
  const t0 = Date.now(), o1 = await call('/v1/tokens/' + tok.id + '/redeem', { as: 'u1:fan@example.com', body: {} });
  ok('seal: the owner opens it', o1.s === 200 && o1.j.ok && o1.j.already === false && o1.j.redeemed >= t0 && o1.j.release === 'movie');
  const o2 = await call('/v1/tokens/' + tok.id + '/redeem', { as: 'u1:fan@example.com', body: {} });
  ok('seal: opening again changes nothing', o2.s === 200 && o2.j.already === true && o2.j.redeemed === o1.j.redeemed);
  ok('seal: one redeem event, recorded for the owner', (await db.prepare("SELECT COUNT(*) n, MAX(to_uid) who FROM events WHERE kind = 'redeem' AND token = ?").bind(tok.id).first()).n === 1 && (await db.prepare("SELECT to_uid FROM events WHERE kind = 'redeem' AND token = ?").bind(tok.id).first()).to_uid === 'u1');
  ok('seal: the list shows it opened', (await call('/v1/tokens', { as: 'u1:fan@example.com' })).j.tokens[0].redeemed === o1.j.redeemed);
  ok('seal: claiming again keeps it opened', (await call('/v1/claim', { as: 'u1:fan@example.com', body: { release: 'movie' } })).j.redeemed === o1.j.redeemed);
  ok('seal: stream links once opened', (await call('/v1/stream', { as: 'u1:fan@example.com', body: { release: 'movie' } })).s === 200);
  // the 015 migration: copies that existed before count as opened when they were got
  const sealedNow = (await db.prepare('SELECT id FROM tokens WHERE redeemed IS NULL').all()).results.map(x => x.id); // the migration runs once, on deploy: put these back afterwards
  await db.prepare("INSERT INTO tokens (id, release, owner, no, origin, minted) VALUES ('tok_oldcopy01', 'movie', 'old1', 99, 'free', 1700000000000)").run();
  const mig = readFileSync(new URL('../migrations-015-sealed.sql', import.meta.url), 'utf8').replace(/--.*$/gm, '').split(';').map(s => s.trim()).filter(s => s && !/^ALTER/i.test(s)); // the column is in schema.sql already
  for (const q of mig) await db.prepare(q).run();
  const old = (await call('/v1/tokens', { as: 'old1:o@example.com' })).j.tokens[0];
  ok('seal: the migration opens copies people already had', old.redeemed === 1700000000000 && (await call('/v1/stream', { as: 'old1:o@example.com', body: { release: 'movie' } })).s === 200);
  await db.prepare("DELETE FROM tokens WHERE id = 'tok_oldcopy01'").run(); for (const id of sealedNow) await db.prepare('UPDATE tokens SET redeemed = NULL WHERE id = ?').bind(id).run(); }
const dl =await mf.dispatchFetch('http://x/v1/files/movie/' + encodeURIComponent('01 Movie Intro.wav'), { headers: { authorization: 'Bearer dev:u1:fan@example.com' } });
ok('owner downloads a file', dl.status === 200 && (await dl.text()) === 'RIFFdata');
ok('non-owner cannot download', (await call('/v1/files/movie/' + encodeURIComponent('01 Movie Intro.wav'), { as: 'u9:x@example.com' })).s === 403);
ok('history kept', (await db.prepare("SELECT COUNT(*) n FROM events WHERE kind = 'mint'").first()).n === 3);

const put = (path, data, type) => mf.dispatchFetch('http://x' + path, { method: 'PUT', headers: { authorization: 'Bearer dev:a1:admin@example.com', 'content-type': type }, body: data });
{ const r = await put('/v1/admin/upload/movie/' + encodeURIComponent('02 Bring It Back.wav'), 'RIFF2', 'audio/wav'); ok('admin uploads a song', r.status === 200); if (r.status !== 200) console.log(await r.text()); }
ok('admin uploads a cover', (await put('/v1/admin/upload/movie/cover.jpg', 'JPEG', 'image/jpeg')).status === 200);
ok('non-admin cannot upload', (await mf.dispatchFetch('http://x/v1/admin/upload/movie/x.wav', { method: 'PUT', headers: { authorization: 'Bearer dev:u1:fan@example.com' }, body: 'x' })).status === 403);
await call('/v1/admin/release', { as: 'a1:admin@example.com', body: { id: 'movie', title: 'Movie', artist: 'sxteen ways', free: true, listed: true, price: 0 } });
const rel = (await call('/v1/admin/releases', { as: 'a1:admin@example.com' })).j.releases.find(r => r.id === 'movie');
ok('saving details keeps the files', rel.files.length === 2 && rel.cover === 'cover.jpg');
const store = (await call('/v1/store')).j.releases;
ok('public Store lists only listed releases', store.length === 1 && store[0].id === 'movie' && store[0].cover.startsWith('/v1/store/movie/cover') && store[0].songs.length === 2);
const cv = await mf.dispatchFetch('http://x/v1/store/movie/cover'); ok('cover is public', cv.status === 200 && (await cv.text()) === 'JPEG');
ok('sec: a stored file is never run as a page on this site (nosniff, sandbox)', cv.headers.get('x-content-type-options') === 'nosniff' && /sandbox/.test(cv.headers.get('content-security-policy') || ''));
ok('owner sees cover and songs in the token', (await call('/v1/tokens', { as: 'u1:fan@example.com' })).j.tokens[0].files.join('|') === 'cover.jpg|01 Movie Intro.wav|02 Bring It Back.wav');
await call('/v1/admin/front', { as: 'a1:admin@example.com', body: { featured: 'movie', kicker: 'Out now', title: 'MOVIE' } });
ok('Store front is saved and public', (await call('/v1/store')).j.front.kicker === 'Out now');
{ const st = await call('/v1/stream', { as: 'u1:fan@example.com', body: { release: 'movie' } }); const u = st.j.urls && st.j.urls['01 Movie Intro.wav'];
  ok('owner gets stream links', !!u); const whole = await mf.dispatchFetch('http://x' + u); ok('stream link plays', whole.status === 200 && (await whole.text()) === 'RIFFdata');
  const part = await mf.dispatchFetch('http://x' + u, { headers: { range: 'bytes=2-4' } }); ok('stream link skips (range)', part.status === 206 && (await part.text()) === 'FFd');
  ok('a changed link is refused', (await mf.dispatchFetch('http://x' + u.slice(0, -3) + 'abc')).status === 403);
  ok('non-owner gets no links', (await call('/v1/stream', { as: 'u9:x@example.com', body: { release: 'movie' } })).s === 403); }
{ const as = 'Bearer dev:c1:c@example.com', go = (path, opt = {}) => mf.dispatchFetch('http://x' + path, { ...opt, headers: { authorization: as, ...(opt.headers || {}) } });
  const i0 = await (await go('/v1/cloud')).json(); ok('cloud account starts on the trial', i0.plan === 'trial' && i0.limit === 5 * 1024 ** 3 && i0.canUpload && i0.bytes === 0);
  ok('upload a song to the cloud', (await go('/v1/cloud/file/song1', { method: 'PUT', body: 'AUDIO123', headers: { 'content-type': 'audio/wav' } })).status === 200);
  ok('usage counts it', (await (await go('/v1/cloud')).json()).bytes === 8);
  ok('have tells which are uploaded', (await (await go('/v1/cloud/have', { method: 'POST', body: JSON.stringify({ keys: ['song1', 'song2'] }) })).json()).have.join() === 'song1');
  ok('save the library list', (await go('/v1/cloud/library', { method: 'PUT', body: JSON.stringify({ projects: [{ id: 'p1', name: 'Demo' }] }) })).status === 200);
  ok('read it back', (await (await go('/v1/cloud/library')).json()).projects[0].name === 'Demo');
  const ln = (await (await go('/v1/cloud/links', { method: 'POST', body: JSON.stringify({ keys: ['song1'] }) })).json()).links.song1; const pl = await mf.dispatchFetch('http://x' + ln);
  ok('phone play link for a cloud song', pl.status === 200 && (await pl.text()) === 'AUDIO123');
  ok("someone else can't read it", (await mf.dispatchFetch('http://x/v1/cloud/file/song1', { headers: { authorization: 'Bearer dev:c2:d@example.com' } })).status === 404);
  { // a big file in parts
    const st = await (await go('/v1/cloud/mpu', { method: 'POST', body: JSON.stringify({ key: 'big1', size: 6 * 1024 * 1024 + 3, type: 'audio/wav' }) })).json(); ok('big upload starts', !!st.id);
    const p1 = await (await go('/v1/cloud/mpu/1?key=big1&id=' + encodeURIComponent(st.id), { method: 'PUT', body: new Uint8Array(5 * 1024 * 1024).fill(7), headers: { 'content-length': String(5 * 1024 * 1024) } })).json();
    const p2 = await (await go('/v1/cloud/mpu/2?key=big1&id=' + encodeURIComponent(st.id), { method: 'PUT', body: new Uint8Array(1024 * 1024 + 3).fill(9), headers: { 'content-length': String(1024 * 1024 + 3) } })).json();
    const dn = await go('/v1/cloud/mpu/done', { method: 'POST', body: JSON.stringify({ key: 'big1', id: st.id, parts: [p1, p2] }) }); ok('big upload finishes and counts (the library list counts too)', dn.status === 200 && (await dn.json()).bytes === 8 + 6 * 1024 * 1024 + 3 + JSON.stringify({ projects: [{ id: 'p1', name: 'Demo' }] }).length);
    const back = await go('/v1/cloud/file/big1'); ok('big file reads back whole', back.status === 200 && (await back.arrayBuffer()).byteLength === 6 * 1024 * 1024 + 3);
    ok('a big file over the limit is refused', (await go('/v1/cloud/mpu', { method: 'POST', body: JSON.stringify({ key: 'big2', size: 6 * 1024 ** 3 }) })).status === 413); }
  { const l = await (await go('/v1/cloud/files')).json(); ok('the cloud lists its files with sizes', Array.isArray(l.files) && l.files.some(f => f[1] > 0));
    const k = l.files[0][0], before = l.bytes; const r = await (await go('/v1/cloud/remove', { method: 'POST', body: JSON.stringify({ keys: [k] }) })).json();
    ok('removing files frees the space', r.ok && r.freed > 0 && r.bytes === before - r.freed && !(await (await go('/v1/cloud/files')).json()).files.some(f => f[0] === k)); }
  { /* bh-cloudset: the account's cloud library setting, shared by every client */
    const S0 = await (await go('/v1/cloud/settings')).json(); ok('cloudset: settings start unset', S0.on === null && S0.scope === null && S0.at === 0);
    const put = b => go('/v1/cloud/settings', { method: 'PUT', body: JSON.stringify(b) });
    const t0 = Date.now(), r1 = await put({ on: true, by: 'phone' }), j1 = await r1.json(); ok('cloudset: a phone turns the cloud library on', r1.status === 200 && j1.ok && j1.on === true && j1.by === 'phone' && j1.at >= t0);
    const g1 = await (await go('/v1/cloud/settings')).json(); ok('cloudset: the setting reads back', g1.on === true && g1.by === 'phone' && g1.at === j1.at && g1.scope === null);
    ok('cloudset: the desktop changes the scope (on is kept)', (await (await put({ scope: 'all', by: 'desktop' })).json()).on === true && (await (await go('/v1/cloud/settings')).json()).scope === 'all');
    ok('cloudset: turn off', (await (await put({ on: false })).json()).on === false && (await (await go('/v1/cloud/settings')).json()).by === 'web');
    ok('cloudset: on must be true or false', (await put({ on: 'yes' })).status === 400);
    ok('cloudset: unknown scope is refused', (await put({ scope: 'everything' })).status === 400);
    ok('cloudset: an empty change is refused', (await put({ other: 1 })).status === 400 && (await go('/v1/cloud/settings', { method: 'PUT', body: '[1]' })).status === 400);
    ok('cloudset: an unknown client kind is saved as web', (await (await put({ on: false, by: 'root' })).json()).by === 'web');
    ok("cloudset: someone else's setting is separate", (await (await mf.dispatchFetch('http://x/v1/cloud/settings', { headers: { authorization: 'Bearer dev:c2:d@example.com' } })).json()).on === null);
    ok('cloudset: signed out is refused', (await mf.dispatchFetch('http://x/v1/cloud/settings')).status === 401);
    const ed = await go('/v1/cloud/edits', { method: 'POST', body: JSON.stringify({ ops: [{ id: 'opcs0001', op: 'setProjectMeta', colId: 'p1', fields: { noCloud: 1 } }, { id: 'opcs0002', op: 'setProjectMeta', colId: 'p2', fields: { noCloud: false } }] }) });
    const ops = (await (await go('/v1/cloud/edits')).json()).ops; ok('cloudset: Keep on this computer / Sync to cloud go through the edit log', ed.status === 200 && ops.find(o => o.id === 'opcs0001').fields.noCloud === true && ops.find(o => o.id === 'opcs0002').fields.noCloud === false);
    await go('/v1/cloud/edits/ack', { method: 'POST', body: JSON.stringify({ ids: ['opcs0001', 'opcs0002'] }) }); }
  ok('requests start empty', (await (await go('/v1/cloud/requests')).json()).requests.length === 0);
  ok('a device asks for a project', (await go('/v1/cloud/requests', { method: 'PUT', body: JSON.stringify([{ id: 'p1', at: 1 }]) })).status === 200 && (await (await go('/v1/cloud/requests')).json()).requests[0].id === 'p1');
  await db.prepare('UPDATE cloud_users SET trial_start = ? WHERE uid = ?').bind(Date.now() - 8 * 864e5, 'c1').run();
  ok('after the trial week uploads still work while the trial limit is off (until release)', (await go('/v1/cloud/file/song2', { method: 'PUT', body: 'X' })).status !== 402); }
{ // accounts from the release site: give and take back albums, set cloud plans (never files)
  const A = { as: 'a1:admin@example.com' }, uid = 'acct12345';
  ok('non-admin cannot look up accounts', (await call('/v1/admin/account/' + uid, { as: 'u1:fan@example.com' })).s === 403);
  const g = await call('/v1/admin/grant', { ...A, body: { uid, release: 'movie' } }); ok('admin gives an album', g.s === 200 && g.j.no > 0);
  const look = await call('/v1/admin/account/' + uid, A); ok('account shows the album', look.j.tokens.length === 1 && look.j.tokens[0].title === 'Movie' && look.j.tokens[0].origin === 'gift');
  ok('they see it in their albums', (await call('/v1/tokens', { as: uid + ':x@example.com' })).j.tokens.some(t => t.release === 'movie'));
  { const gs = await call('/v1/stream', { as: uid + ':x@example.com', body: { release: 'movie' } }); ok('seal: a copy given by an admin arrives sealed', (await call('/v1/tokens', { as: uid + ':x@example.com' })).j.tokens[0].redeemed === null && gs.s === 409 && gs.j.sealed === true); }
  ok('admin takes it back', (await call('/v1/admin/revoke', { ...A, body: { token: g.j.token } })).s === 200);
  ok('gone from their albums', !(await call('/v1/tokens', { as: uid + ':x@example.com' })).j.tokens.length);
  ok('and they cannot stream it', (await call('/v1/stream', { as: uid + ':x@example.com', body: { release: 'movie' } })).s === 403);
  ok('supporter plan: 500 GB, always', (await call('/v1/admin/plan', { ...A, body: { uid, plan: 'supporter', gb: 500, note: 'early supporter' } })).s === 200);
  const c = (await call('/v1/admin/account/' + uid, A)).j.cloud; ok('plan shows up', c.plan === 'supporter' && c.limit === 500 * 1024 ** 3 && c.until === null && c.canUpload && c.note === 'early supporter');
  await db.prepare('UPDATE cloud_users SET trial_start = 0 WHERE uid = ?').bind(uid).run();
  ok('supporter can upload after the trial week', (await mf.dispatchFetch('http://x/v1/cloud/file/s1', { method: 'PUT', headers: { authorization: 'Bearer dev:' + uid + ':x@example.com' }, body: 'AB' })).status === 200);
  ok('a plan that ended stops uploads', (await call('/v1/admin/plan', { ...A, body: { uid, plan: 'plus', gb: 50, until: Date.now() - 1 } })).s === 400);
  await db.prepare('UPDATE cloud_users SET plan_until = ? WHERE uid = ?').bind(Date.now() - 1, uid).run();
  ok('expired plan refuses uploads', (await mf.dispatchFetch('http://x/v1/cloud/file/s2', { method: 'PUT', headers: { authorization: 'Bearer dev:' + uid + ':x@example.com' }, body: 'AB' })).status === 402);
  ok('restart the trial', (await call('/v1/admin/plan', { ...A, body: { uid, plan: 'trial' } })).s === 200 && (await call('/v1/admin/account/' + uid, A)).j.cloud.plan === 'trial');
  ok('bad account ID is refused', (await call('/v1/admin/account/' + encodeURIComponent('../x'), A)).s === 400); }
{ // bh-drawer-cloud, plan rules OFF (ENFORCE_PLANS not set: the default): every signed-in account gets the full drawer; the trial check is untouched
  const A = { as: 'a1:admin@example.com' }, uid = 'drawoff123', me = { authorization: 'Bearer dev:' + uid + ':x@example.com' }, put = (k, b) => mf.dispatchFetch('http://x/v1/cloud/file/' + k, { method: 'PUT', headers: me, body: b });
  const cl = async () => (await mf.dispatchFetch('http://x/v1/cloud', { headers: me })).json();
  { const c = await cl(); ok('plan rules off: a free-trial account is told drawer sync is allowed, and that rules are off', c.plan === 'trial' && c.tier === 'free' && c.drawerSync === true && c.enforced === false); }
  ok('plan rules off: a free account uploads a drawer file (dr:)', (await put('dr:off1', 'DAWFILE')).status === 200 && (await mf.dispatchFetch('http://x/v1/cloud/mpu', { method: 'POST', headers: me, body: JSON.stringify({ key: 'dr:offbig', size: 6e6 }) })).status === 200);
  ok('plan rules off: the admin sees the switch as off', (await call('/v1/admin/account/' + uid, A)).j.enforced === false);
  await db.prepare('UPDATE cloud_users SET trial_start = 0 WHERE uid = ?').bind(uid).run();
  ok('plan rules off: the free week never runs out (one switch for the trial limit too), so uploads keep working', (await put('dr:off2', 'X')).status === 200 && (await put('song77', 'X')).status === 200 && (await cl()).trialEnds === null && (await cl()).canUpload === true); }
{ // CD design kit: panels baked to images, uploaded with the release and served to the Store
  const put = (path, data, type) => mf.dispatchFetch('http://x' + path, { method: 'PUT', headers: { authorization: 'Bearer dev:a1:admin@example.com', 'content-type': type }, body: data });
  ok('non-admin cannot upload a CD panel', (await mf.dispatchFetch('http://x/v1/admin/cdkit/movie/front', { method: 'PUT', headers: { authorization: 'Bearer dev:u1:fan@example.com' }, body: 'x' })).status === 403);
  ok('admin uploads CD panels', (await put('/v1/admin/cdkit/movie/front', 'PNGFRONT', 'image/png')).status === 200 && (await put('/v1/admin/cdkit/movie/tray', 'PNGTRAY', 'image/png')).status === 200);
  ok('kit details saved', (await call('/v1/admin/cdkit/movie', { as: 'a1:admin@example.com', body: { bleed: 3, caseType: 'jewel', fmt: 'cd100' } })).j.cdkit.keys.join() === 'front,tray');
  const st = (await call('/v1/store')).j.releases.find(r => r.id === 'movie'); ok('Store lists the kit', st && st.cdkit && st.cdkit.keys.length === 2 && st.cdkit.bleed === 3);
  const img = await mf.dispatchFetch('http://x/v1/store/movie/cd/front'); ok('Store serves a panel', img.status === 200 && (await img.text()) === 'PNGFRONT');
  ok('admin can take the design off', (await mf.dispatchFetch('http://x/v1/admin/cdkit/movie', { method: 'DELETE', headers: { authorization: 'Bearer dev:a1:admin@example.com' } })).status === 200 && !(await call('/v1/store')).j.releases.find(r => r.id === 'movie').cdkit); }
{ // profiles, follows and blocks (src/profiles.js)
  const go = async (method, path, { as, body, raw, type } = {}) => {
    const headers = { ...(as ? { authorization: 'Bearer dev:' + as } : {}) };
    if (body !== undefined) headers['content-type'] = 'application/json'; if (type) headers['content-type'] = type;
    const opts = () => ({ method, headers, body: raw !== undefined ? raw : body !== undefined ? (typeof body === 'string' ? body : JSON.stringify(body)) : undefined });
    const r = await mf.dispatchFetch('http://x' + path, opts()).catch(() => mf.dispatchFetch('http://x' + path, opts())); // once more if a refused big upload dropped the shared connection
    const t = await r.text(); let j; try { j = JSON.parse(t); } catch (e) { j = t; } return { s: r.status, j, h: r.headers };
  };
  const A = 'a1:admin@example.com', P1 = 'p1:alice@example.com', P2 = 'p2:bob@example.com', P3 = 'p3:carol@example.com', P4 = 'p4:dave@example.com', P8 = 'p8:erin@example.com';
  const webp = (w, h, size = 200) => { // a WebP (lossless) header for a w x h picture, padded to size bytes
    const b = new Uint8Array(size), s = (o, t) => [...t].forEach((c, i) => { b[o + i] = c.charCodeAt(0); }), le = (o, v) => { b[o] = v & 255; b[o + 1] = v >> 8 & 255; b[o + 2] = v >> 16 & 255; b[o + 3] = v >>> 24 & 255; };
    s(0, 'RIFF'); le(4, size - 8); s(8, 'WEBPVP8L'); le(16, size - 20); b[20] = 0x2f; le(21, ((w - 1) & 0x3fff) | (((h - 1) & 0x3fff) << 14)); return b; };
  const prof = async (h, as) => (await go('GET', '/v1/u/' + h, { as })).j.profile;
  const setH = (as, handle) => go('POST', '/v1/me/handle', { as, body: { handle } });
  const put = (as, body) => go('PUT', '/v1/me/profile', { as, body });

  // auth on every write route (and the signed-in reads)
  const writes = [['GET', '/v1/me/profile'], ['PUT', '/v1/me/profile'], ['DELETE', '/v1/me/profile'], ['POST', '/v1/me/handle'], ['POST', '/v1/me/avatar'], ['DELETE', '/v1/me/avatar'], ['POST', '/v1/me/banner'], ['DELETE', '/v1/me/banner'],
    ['POST', '/v1/follow/alice'], ['DELETE', '/v1/follow/alice'], ['POST', '/v1/block/alice'], ['DELETE', '/v1/block/alice'], ['GET', '/v1/me/requests'], ['POST', '/v1/me/requests/p2'], ['GET', '/v1/me/blocks'],
    ['POST', '/v1/admin/profile/verified'], ['POST', '/v1/admin/profile/rename'], ['POST', '/v1/admin/profiles/reset']];
  { const res = await Promise.all(writes.map(([m, p]) => go(m, p, { body: m === 'POST' || m === 'PUT' ? {} : undefined }))); const bad = writes.filter((w, i) => res[i].s !== 401); ok('profiles: every signed-in route refuses no sign-in (' + writes.length + ')', !bad.length); if (bad.length) console.log(bad); }
  ok('profiles: a forged token is refused', (await mf.dispatchFetch('http://x/v1/me/profile', { headers: { authorization: 'Bearer abc.def.ghi' } })).status === 401);
  { const adm = writes.filter(w => w[1].startsWith('/v1/admin/')); const res = await Promise.all(adm.map(([m, p]) => go(m, p, { as: P1, body: { handle: 'alice', verified: true, to: 'x1', confirm: 'RESET' } }))); ok('profiles: admin routes refuse other accounts', res.every(r => r.s === 403)); }

  // first sign-in and handles
  const a0 = await go('GET', '/v1/me/profile', { as: A });
  ok('profiles: admin gets @sxteenways on the first GET', a0.s === 200 && a0.j.profile.handle === 'sxteenways' && a0.j.profile.joined > 0 && a0.j.profile.birth_vis === 'me');
  ok('profiles: joined stays the same', (await go('GET', '/v1/me/profile', { as: A })).j.profile.joined === a0.j.profile.joined);
  const p10 = (await go('GET', '/v1/me/profile', { as: P1 })).j.profile;
  ok('profiles: a new account has no handle yet', p10.handle === null && p10.counts.followers === 0 && p10.requests === 0 && p10.private === false && Array.isArray(p10.roles));
  { const h = async (x, as) => (await go('GET', '/v1/handles/' + x, { as })).j;
    const f = await h('alice'), r = await h('Compass'), i = await h('a'), t = await h('sxteenways'), ad = await h('support', A), mineH = await h('sxteenways', A), dots = await h('..x'), dd = await h('__');
    ok('handles: free one is available', f.valid && f.available && f.reason === null);
    ok('handles: reserved one is not (any case)', r.valid && !r.available && r.reason === 'reserved' && r.handle === 'compass');
    ok('handles: too short is invalid', !i.valid && i.reason === 'invalid');
    ok('handles: taken one is not available', !t.available && t.reason === 'taken');
    ok('handles: admin may take a reserved one', ad.available && ad.reason === 'reserved');
    ok('handles: your own shows as yours', mineH.available && mineH.mine);
    ok('handles: dots are fine, but only dots/underscores are not', dots.valid && !dd.valid); }
  { const r = await setH(P1, '@Alice'); ok('handles: claim one (stored lowercase)', r.s === 200 && r.j.profile.handle === 'alice'); }
  ok('handles: unique ignoring case', (await setH(P2, 'ALICE')).s === 409);
  ok('handles: reserved names are refused', (await setH(P2, 'compass')).s === 409 && (await setH(P2, 'SxteenWays')).s === 409);
  { const bads = ['bad handle', 'bad!', 'a', 'x'.repeat(21), '..', '_.', 'ü-name', '', 42]; const res = await Promise.all(bads.map(b => setH(P2, b))); ok('handles: bad ones are refused (' + bads.length + ')', res.every(r => r.s === 400 && r.j.field === 'handle')); }
  ok('handles: 20 characters with _ and . are fine', (await setH(P2, 'b.o_b' + 'x'.repeat(15))).s === 200);
  ok('handles: claim bob', (await setH(P2, 'bob')).j.profile.handle === 'bob');
  { await setH(P1, 'alice2'); const free = (await go('GET', '/v1/handles/alice')).j; ok('handles: changing frees the old one at once', free.available);
    ok('handles: someone else can take the old one', (await setH(P3, 'alice')).s === 200 && (await go('GET', '/v1/u/alice')).s === 200 && (await go('GET', '/v1/u/alice2')).s === 200);
    await setH(P3, 'carol'); ok('handles: and give it back', (await setH(P1, 'alice')).s === 200 && (await go('GET', '/v1/u/alice2')).s === 404); }
  await setH(P4, 'dave');

  // PUT /v1/me/profile checks every field
  { const cases = [['name', 'n'.repeat(51)], ['bio', 'b'.repeat(161)], ['location', 'l'.repeat(31)], ['website', 'http://example.com'], ['website', 'https://' + 'w'.repeat(90) + '.com'], ['website', 'javascript:alert(1)'], ['website', 'ftp://example.com'],
      ['website', 'https://user:pw@example.com'], ['website', 'https://localhost'], ['website', 'https://exa mple.com'], ['name', 42], ['name', 'tab\there'], ['bio', 'nul\u0000'],
      ['birth', '2000-02-30'], ['birth', '2000/01/01'], ['birth', '1850-01-01'], ['birth', '2999-01-01'], ['birth', 20000101], ['birth_vis', 'friends'], ['roles', ['dj']], ['roles', 'artist'], ['roles', ['artist', 'artist', 'artist', 'artist', 'artist']],
      ['skin', 'neon'], ['tone', 'blue'], ['private', 'yes'], ['artist', 'a'.repeat(51)], ['handle', 'zed'], ['avatar', 'x'], ['color', 'red']];
    const res = await Promise.all(cases.map(([k, v]) => put(P1, { [k]: v }))); const wrong = cases.filter((c, i) => res[i].s !== 400 || res[i].j.field !== c[0]);
    ok('profile: ' + cases.length + ' bad values are refused with the field named', !wrong.length); if (wrong.length) console.log(wrong, res.filter(r => r.s !== 400)); }
  ok('profile: empty change is refused', (await put(P1, {})).s === 400);
  ok('profile: not JSON is refused', (await go('PUT', '/v1/me/profile', { as: P1, body: 'not json' })).s === 400 && (await go('PUT', '/v1/me/profile', { as: P1, body: [1] })).s === 400);
  ok('profile: a huge request is refused', (await put(P1, { bio: 'x'.repeat(9000) })).s === 413);
  { const r = await put(P1, { name: '  Alice K  ', bio: 'Line one\r\nLine two ' + '🎵'.repeat(100), location: 'Lagos', website: 'example.com/alice', birth: '2000-01-15', birth_vis: 'public', roles: ['artist', 'listener'], artist: 'Alice K', skin: 'crystal', tone: 'dark' });
    const pr = r.j.profile; ok('profile: good values are saved', r.s === 200 && pr.name === 'Alice K' && pr.bio.startsWith('Line one\nLine two') && pr.website === 'https://example.com/alice' && pr.birth === '2000-01-15' && pr.roles.join() === 'listener,artist' && pr.skin === 'crystal' && pr.tone === 'dark' && pr.artist === 'Alice K');
    if (r.s !== 200) console.log(r.j); }
  ok('profile: a 160-emoji bio fits (counted in characters)', (await put(P1, { bio: '🎵'.repeat(160) })).s === 200 && (await put(P1, { bio: 'Bio' })).s === 200);
  { const r = await put(P1, { skin: 'crystal', tone: 'light' }); ok('profile: the Crystal style is saved (it is kept)', r.s === 200 && r.j.profile.skin === 'crystal' && r.j.profile.tone === 'light'); await put(P1, { skin: 'crystal', tone: 'dark' }); }
  for (const sk of ['nightshift', 'glassred', 'unnamed', 'classic']) { const r = await put(P1, { skin: sk, tone: 'dark' }); ok('profile: the ' + sk + ' style is saved', r.s === 200 && r.j.profile.skin === sk); }
  for (const sk of ['dk', 'movie', 'chrome', 'visualizer', 'aluminum', 'cadet', 'aero']) { const r = await put(P1, { skin: sk, tone: 'dark' }); ok('profile: a deleted style (' + sk + ') is kept as Crystal', r.s === 200 && r.j.profile.skin === 'crystal'); }
  ok('profile: an unknown style is refused', (await put(P1, { skin: 'spotify' })).s === 400); await put(P1, { skin: 'crystal', tone: 'dark' });
  ok('profile: style and light/dark can be cleared', (await put(P2, { skin: null, tone: 'light' })).j.profile.tone === 'light');
  { const pu = await prof('alice'); ok('public profile signed out: every field, no viewer fields', pu.handle === 'alice' && pu.name === 'Alice K' && pu.location === 'Lagos' && pu.birth === '2000-01-15' && pu.joined > 0 && Array.isArray(pu.releases) && pu.counts.followers === 0 && !('followsYou' in pu) && !('following' in pu) && !('uid' in pu) && !('skin' in pu));
    ok('public profile: Alice\'s own view', (await prof('ALICE', P1)).me === true); }
  await put(P1, { birth_vis: 'me' }); ok('birth date hidden when only-me', (await prof('alice')).birth === null && (await prof('alice', P2)).birth === null && (await prof('alice', P1)).birth === '2000-01-15');
  ok('unknown profile is 404', (await go('GET', '/v1/u/nobody')).s === 404 && (await go('GET', '/v1/u/' + encodeURIComponent('%%'))).s === 404);

  // pictures
  { const r1 = await go('POST', '/v1/me/avatar', { as: P1, raw: webp(400, 400, 5000), type: 'image/webp' }); ok('avatar: upload a 400x400 webp', r1.s === 200 && /^\/v1\/pub\/avatars\/p1\/[a-f0-9]{24}\.webp$/.test(r1.j.avatar)); if (r1.s !== 200) console.log(r1.j);
    const g = await mf.dispatchFetch('http://x' + r1.j.avatar); ok('avatar: served publicly, cached for a year', g.status === 200 && g.headers.get('cache-control') === 'public, max-age=31536000, immutable' && g.headers.get('content-type') === 'image/webp' && (await g.arrayBuffer()).byteLength === 5000);
    const r2 = await go('POST', '/v1/me/avatar', { as: P1, raw: webp(410, 400, 300 * 1024) }); ok('avatar: a new one replaces it (300 KB is fine)', r2.s === 200 && r2.j.avatar !== r1.j.avatar);
    ok('avatar: the old file is deleted', (await mf.dispatchFetch('http://x' + r1.j.avatar)).status === 404 && !(await (await mf.getR2Bucket('FILES')).head(r1.j.avatar.slice(4))));
    ok('avatar: profile JSON has the new URL', (await prof('alice')).avatar === r2.j.avatar);
    ok('avatar: over 300 KB is refused', (await go('POST', '/v1/me/avatar', { as: P1, raw: webp(400, 400, 300 * 1024 + 1) })).s === 413);
    ok('avatar: a broken picture or another type is refused (WebP, JPEG and PNG are taken)', (await go('POST', '/v1/me/avatar', { as: P1, raw: new TextEncoder().encode('\x89PNG\r\n' + 'x'.repeat(100)) })).s === 415 && (await go('POST', '/v1/me/avatar', { as: P1, raw: webp(400, 400), type: 'image/gif' })).s === 415);
    ok('avatar: wrong shape or size is refused', (await go('POST', '/v1/me/avatar', { as: P1, raw: webp(400, 200) })).s === 400 && (await go('POST', '/v1/me/avatar', { as: P1, raw: webp(100, 100) })).s === 400 && (await go('POST', '/v1/me/avatar', { as: P1, raw: webp(2000, 2000) })).s === 400);
    { const an = webp(400, 400); an.set([..."VP8X"].map(c => c.charCodeAt(0)), 12); an[20] = 0x02; ok('avatar: animated is refused', (await go('POST', '/v1/me/avatar', { as: P1, raw: an })).s === 415); }
    const b1 = await go('POST', '/v1/me/banner', { as: P1, raw: webp(1500, 500, 900 * 1024) }); ok('banner: upload a 1500x500 webp (900 KB)', b1.s === 200 && /^\/v1\/pub\/banners\/p1\/[a-f0-9]{24}\.webp$/.test(b1.j.banner));
    ok('banner: over 900 KB is refused', (await go('POST', '/v1/me/banner', { as: P1, raw: webp(1500, 500, 900 * 1024 + 1) })).s === 413);
    ok('banner: a square is refused', (await go('POST', '/v1/me/banner', { as: P1, raw: webp(500, 500) })).s === 400);
    ok('banner: in the profile', (await prof('alice')).banner === b1.j.banner && (await go('GET', '/v1/me/profile', { as: P1 })).j.profile.banner === b1.j.banner);
    const d = await go('DELETE', '/v1/me/banner', { as: P1 }); ok('banner: remove it (file deleted too)', d.s === 200 && d.j.banner === null && (await mf.dispatchFetch('http://x' + b1.j.banner)).status === 404 && (await prof('alice')).banner === null);
    ok('pictures: bad picture paths are 404', (await mf.dispatchFetch('http://x/v1/pub/avatars/p1/../../users/c1/library.json')).status === 404 && (await mf.dispatchFetch('http://x/v1/pub/other/p1/abc.webp')).status === 404); }

  // follow
  { const f = await go('POST', '/v1/follow/alice', { as: P2 }); ok('follow: a public profile follows at once', f.s === 200 && f.j.following === 'ok');
    ok('follow: again is fine', (await go('POST', '/v1/follow/alice', { as: P2 })).j.following === 'ok');
    const pa = await prof('alice', P2), pb = await prof('bob', P1);
    ok('follow: counts and following', pa.counts.followers === 1 && pa.following === 'ok' && pa.followsYou === false && pa.blocked === false && pa.me === false);
    ok('follow: "Follows you"', pb.followsYou === true && pb.following === null && pb.counts.following === 1);
    ok('follow: not yourself', (await go('POST', '/v1/follow/bob', { as: P2 })).s === 400);
    ok('follow: unknown profile is 404', (await go('POST', '/v1/follow/nobody', { as: P2 })).s === 404);
    await go('GET', '/v1/me/profile', { as: 'p9:nohandle@example.com' }); ok('follow: needs a username first', (await go('POST', '/v1/follow/alice', { as: 'p9:nohandle@example.com' })).s === 409);
    ok('follow: unfollow', (await go('DELETE', '/v1/follow/alice', { as: P2 })).j.following === null && (await prof('alice')).counts.followers === 0);
    await go('POST', '/v1/follow/alice', { as: P2 }); }

  // lists, paged
  { const extra = ['f1', 'f2', 'f3', 'f4']; for (const x of extra) { await setH(x + ':' + x + '@example.com', 'fan_' + x); await go('POST', '/v1/follow/alice', { as: x + ':' + x + '@example.com' }); }
    const seen = []; let cursor = null, pages = 0;
    do { const r = await go('GET', '/v1/u/alice/followers?limit=2' + (cursor ? '&cursor=' + cursor : ''), { as: P2 }); if (r.s !== 200) { console.log(r.j); break; } seen.push(...r.j.users.map(x => x.handle)); cursor = r.j.next; pages++; } while (cursor && pages < 10);
    ok('lists: followers, two at a time', pages === 3 && seen.length === 5 && new Set(seen).size === 5 && seen.includes('bob'));
    const fl = await go('GET', '/v1/u/bob/following'); ok('lists: following', fl.s === 200 && fl.j.users.length === 1 && fl.j.users[0].handle === 'alice' && !('uid' in fl.j.users[0]) && fl.j.next === null);
    const me = (await go('GET', '/v1/u/alice/followers', { as: P2 })).j.users.find(x => x.handle === 'bob'); ok('lists: you are marked in a list', me && me.me === true);
    for (const x of extra) await go('DELETE', '/v1/follow/alice', { as: x + ':' + x + '@example.com' }); }

  // private profiles
  { await go('POST', '/v1/me/avatar', { as: P1, raw: webp(400, 400) }); await go('POST', '/v1/me/banner', { as: P1, raw: webp(1500, 500) });
    ok('private: switch on', (await put(P1, { private: true, birth_vis: 'public' })).j.profile.private === true);
    const card = await prof('alice', P3), anon = await prof('alice');
    ok('private: a non-follower gets only the card', card.limited === true && card.name === 'Alice K' && card.bio === 'Bio' && card.avatar && card.counts.followers === 1 && card.private === true && !('location' in card) && !('website' in card) && !('releases' in card) && !('banner' in card) && !('birth' in card) && !('joined' in card));
    ok('private: signed out gets only the card', anon.limited === true && !('releases' in anon));
    ok('private: lists are hidden from non-followers', (await go('GET', '/v1/u/alice/followers', { as: P3 })).s === 403 && (await go('GET', '/v1/u/alice/following')).s === 403);
    const full = await prof('alice', P2); ok('private: an approved follower sees everything', !full.limited && full.location === 'Lagos' && Array.isArray(full.releases) && full.birth === '2000-01-15' && (await go('GET', '/v1/u/alice/followers', { as: P2 })).s === 200);
    const f = await go('POST', '/v1/follow/alice', { as: P3 }); ok('private: a new follow is pending', f.j.following === 'pending' && (await prof('alice', P3)).following === 'pending' && (await prof('alice', P3)).limited && (await prof('alice')).counts.followers === 1);
    const rq = await go('GET', '/v1/me/requests', { as: P1 }); ok('private: requests list', rq.j.requests.length === 1 && rq.j.requests[0].uid === 'p3' && rq.j.requests[0].handle === 'carol' && (await go('GET', '/v1/me/profile', { as: P1 })).j.profile.requests === 1);
    ok('private: bad request action is refused', (await go('POST', '/v1/me/requests/p3', { as: P1, body: { action: 'maybe' } })).s === 400);
    ok('private: unknown request is 404', (await go('POST', '/v1/me/requests/p7', { as: P1, body: { action: 'approve' } })).s === 404 && (await go('POST', '/v1/me/requests/' + encodeURIComponent('../x'), { as: P1, body: { action: 'approve' } })).s === 400);
    ok('private: approve', (await go('POST', '/v1/me/requests/p3', { as: P1, body: { action: 'approve' } })).s === 200 && !(await prof('alice', P3)).limited && (await prof('alice', P3)).following === 'ok');
    await go('POST', '/v1/follow/alice', { as: P4 }); ok('private: deny', (await go('POST', '/v1/me/requests/p4', { as: P1, body: { action: 'deny' } })).s === 200 && (await prof('alice', P4)).following === null);
    ok('private: cancel a request', (await go('POST', '/v1/follow/alice', { as: P4 })).j.following === 'pending' && (await go('DELETE', '/v1/follow/alice', { as: P4 })).s === 200 && (await go('GET', '/v1/me/requests', { as: P1 })).j.requests.length === 0);
    await put(P1, { birth_vis: 'followers' }); ok('birth: followers-only shows to followers only', (await prof('alice', P2)).birth === '2000-01-15' && (await prof('alice', P4)).birth === undefined && (await prof('alice', P1)).birth === '2000-01-15');
    await go('POST', '/v1/follow/alice', { as: P4 }); await put(P1, { private: false });
    ok('private: going public approves waiting requests', (await prof('alice', P4)).following === 'ok' && (await prof('alice', P4)).birth === '2000-01-15' && (await prof('alice')).birth === null);
    await go('DELETE', '/v1/follow/alice', { as: P4 }); }

  // blocks
  { await go('POST', '/v1/follow/bob', { as: P1 }); await go('POST', '/v1/follow/bob', { as: P3 }); await go('POST', '/v1/follow/carol', { as: P2 });
    const before = (await prof('alice')).counts.followers;
    ok('block: alice blocks bob', (await go('POST', '/v1/block/bob', { as: P1 })).j.blocked === true);
    ok('block: follows are removed both ways', (await prof('alice')).counts.followers === before - 1 && (await prof('bob')).counts.followers === 1);
    ok('block: bob can\'t see alice at all', (await go('GET', '/v1/u/alice', { as: P2 })).s === 404 && (await go('GET', '/v1/u/alice/followers', { as: P2 })).s === 404);
    const ab = await prof('bob', P1); ok('block: alice sees only bob\'s card, marked blocked', ab.blocked === true && ab.limited === true && !('releases' in ab) && (await go('GET', '/v1/u/bob/following', { as: P1 })).s === 403);
    ok('block: bob can\'t follow alice', (await go('POST', '/v1/follow/alice', { as: P2 })).s === 404);
    ok('block: alice must unblock to follow', (await go('POST', '/v1/follow/bob', { as: P1 })).s === 409);
    const cf = (await go('GET', '/v1/u/carol/followers', { as: P1 })).j.users.map(x => x.handle), cfb = (await go('GET', '/v1/u/bob/followers', { as: P3 })).j.users.map(x => x.handle);
    ok('block: hidden from each other\'s lists', !cf.includes('bob') && (await go('GET', '/v1/u/carol/followers', { as: P3 })).j.users.some(x => x.handle === 'bob') && !(await go('GET', '/v1/u/carol/following', { as: P2 })).j.users.some(x => x.handle === 'alice') && cfb.includes('carol'));
    const bl = await go('GET', '/v1/me/blocks', { as: P1 }); ok('block: your blocks list', bl.j.blocks.length === 1 && bl.j.blocks[0].handle === 'bob');
    ok('block: not yourself', (await go('POST', '/v1/block/alice', { as: P1 })).s === 400);
    ok('block: unblock', (await go('DELETE', '/v1/block/bob', { as: P1 })).j.blocked === false && (await go('GET', '/v1/u/alice', { as: P2 })).s === 200 && (await prof('alice', P2)).following === null && (await prof('bob', P1)).blocked === false);
    await go('POST', '/v1/follow/alice', { as: P2 }); }

  // releases tab
  { await call('/v1/admin/release', { as: A, body: { id: 'alice-ep', title: 'Alice EP', artist: 'Alice K', listed: true, artistUser: '@Alice' } });
    await call('/v1/admin/release', { as: A, body: { id: 'alice-draft', title: 'Draft', artist: 'Alice K', artistUser: 'alice' } });
    const rs = (await prof('alice')).releases; ok('releases: listed albums whose artist is the handle', rs.length === 1 && rs[0].id === 'alice-ep' && rs[0].title === 'Alice EP' && rs[0].cover === null);
    await setH(P1, 'alice.k'); ok('releases: follow the artist to a new handle', (await prof('alice.k')).releases.length === 1 && (await db.prepare("SELECT COUNT(*) n FROM releases WHERE artist_user = 'alice'").first()).n === 0);
    await setH(P1, 'alice'); ok('releases: and back', (await prof('alice')).releases.length === 1); }

  // collection: albums someone owns
  { ok('collection: alice claims a free album', (await call('/v1/claim', { as: P1, body: { release: 'movie' } })).s === 200);
    await db.prepare("INSERT INTO tokens (id, release, owner, no, origin, minted) VALUES ('tok_secretish1', 'alice-ep', 'p1', 7, 'gift', ?)").bind(Date.now() + 1000).run();
    const pa = await prof('alice');
    ok('counts: followers, following, releases and collection', pa.counts.releases === 1 && pa.counts.collection === 2 && typeof pa.counts.followers === 'number' && typeof pa.counts.following === 'number');
    const c0 = pa.collection && pa.collection[0];
    ok('collection: in the profile, newest first, public facts only', pa.collection.length === 2 && c0.release === 'alice-ep' && c0.title === 'Alice EP' && c0.artist === 'Alice K' && c0.no === 7 && c0.size === null && c0.acquired > 0 && c0.cover === null && pa.collection[1].release === 'movie' && pa.collection[1].cover === '/v1/store/movie/cover' && pa.collectionNext === null);
    ok('collection: no token ids or certificates anywhere', !JSON.stringify(pa).includes('tok_') && !/cert|payload|sig|owner|origin/.test(JSON.stringify(pa.collection)));
    const pg1 = await go('GET', '/v1/u/alice/collection?limit=1'), pg2 = await go('GET', '/v1/u/alice/collection?limit=1&cursor=' + pg1.j.next);
    ok('collection: paged', pg1.s === 200 && pg1.j.count === 2 && pg1.j.items.length === 1 && pg1.j.items[0].release === 'alice-ep' && pg1.j.next && pg2.j.items.length === 1 && pg2.j.items[0].release === 'movie' && pg2.j.next === null && !JSON.stringify(pg1.j).includes('tok_'));
    ok('collection: a bad cursor starts from the top', (await go('GET', '/v1/u/alice/collection?cursor=zz')).j.items.length === 2);
    const own = (await go('GET', '/v1/me/profile', { as: P1 })).j.profile; ok('collection: your own counts and setting', own.show_collection === true && own.counts.collection === 2 && own.counts.releases === 1);
    ok('collection: setting must be true/false', (await put(P1, { show_collection: 'no' })).s === 400 && (await put(P1, { show_collection: 1 })).j.field === 'show_collection');
    await put(P1, { show_collection: false });
    const hid = await prof('alice', P2), hidC = await go('GET', '/v1/u/alice/collection', { as: P2 });
    ok('collection: switched off shows the count only', hid.collectionHidden === true && !('collection' in hid) && hid.counts.collection === 2 && hidC.s === 200 && hidC.j.hidden === true && hidC.j.count === 2 && hidC.j.items.length === 0 && Array.isArray(hid.releases));
    ok('collection: switched off, the owner still sees it', (await prof('alice', P1)).collection.length === 2 && (await go('GET', '/v1/u/alice/collection', { as: P1 })).j.items.length === 2);
    await put(P1, { show_collection: true, private: true });
    ok('collection: private, non-follower gets the count only', (await go('GET', '/v1/u/alice/collection', { as: P4 })).j.hidden === true && (await go('GET', '/v1/u/alice/collection')).j.count === 2 && !('collection' in await prof('alice', P4)) && (await prof('alice', P4)).counts.collection === 2);
    ok('collection: private, approved follower sees it', (await go('GET', '/v1/u/alice/collection', { as: P3 })).j.items.length === 2 && (await prof('alice', P3)).collection.length === 2);
    await go('POST', '/v1/block/carol', { as: P1 }); ok('collection: blocked can\'t see it', (await go('GET', '/v1/u/alice/collection', { as: P3 })).s === 404 && (await go('GET', '/v1/u/carol/collection', { as: P1 })).j.hidden === true);
    await go('DELETE', '/v1/block/carol', { as: P1 }); await put(P1, { private: false }); }

  // helpers for other modules (messaging)
  { const H = await import(new URL('../src/profiles.js', import.meta.url).href), env = { DB: db };
    const al = await H.getProfileByHandle(env, '@Alice'); ok('helpers: getProfileByHandle', al && al.uid === 'p1' && (await H.getProfileByHandle(env, 'no way')) === null && (await H.getProfileByHandle(env, 'nobody')) === null);
    ok('helpers: getProfile', (await H.getProfile(env, 'p2')).handle === 'bob');
    ok('helpers: isFollowing', (await H.isFollowing(env, 'p2', 'p1')) === 'ok' && (await H.isFollowing(env, 'p1', 'p4')) === null);
    await go('POST', '/v1/block/dave', { as: P2 }); ok('helpers: isBlocked works both ways', (await H.isBlocked(env, 'p2', 'p4')) && (await H.isBlocked(env, 'p4', 'p2')) && !(await H.isBlocked(env, 'p1', 'p4')));
    const rl = await H.relation(env, 'p4', 'p2'); ok('helpers: relation', rl.blockedBy === true && rl.blocked === false && rl.following === null && rl.followsYou === false);
    await go('DELETE', '/v1/block/dave', { as: P2 }); }

  // admin
  { ok('admin: verify', (await go('POST', '/v1/admin/profile/verified', { as: A, body: { handle: 'alice', verified: true } })).s === 200 && (await prof('alice')).verified === true);
    ok('admin: verified must be true/false', (await go('POST', '/v1/admin/profile/verified', { as: A, body: { handle: 'alice', verified: 'yes' } })).s === 400 && (await go('POST', '/v1/admin/profile/verified', { as: A, body: { handle: 'nobody', verified: true } })).s === 404);
    ok('admin: clear verified', (await go('POST', '/v1/admin/profile/verified', { as: A, body: { handle: 'alice', verified: false } })).s === 200 && (await prof('alice')).verified === false);
    const rn = await go('POST', '/v1/admin/profile/rename', { as: A, body: { handle: 'carol', to: 'Official' } }); ok('admin: rename to a reserved handle', rn.s === 200 && rn.j.handle === 'official' && (await prof('official')).name === '' && (await go('GET', '/v1/handles/carol')).j.available);
    ok('admin: rename to a taken handle is refused', (await go('POST', '/v1/admin/profile/rename', { as: A, body: { handle: 'official', to: 'alice' } })).s === 409);
    ok('admin: rename to a bad handle is refused', (await go('POST', '/v1/admin/profile/rename', { as: A, body: { handle: 'official', to: 'no way' } })).s === 400);
    ok('admin: rename by account ID', (await go('POST', '/v1/admin/profile/rename', { as: A, body: { uid: 'p3', to: 'carol' } })).j.handle === 'carol' && (await go('POST', '/v1/admin/profile/rename', { as: A, body: { uid: 'zz', to: 'x1' } })).s === 404);
    ok('admin: can take a reserved handle for itself', (await setH(A, 'help')).s === 200 && (await setH(A, 'sxteenways')).s === 200 && (await go('GET', '/v1/handles/help')).j.reason === 'reserved'); }

  // delete your profile
  { await setH(P8, 'erin'); await go('POST', '/v1/follow/alice', { as: P8 }); await go('POST', '/v1/me/avatar', { as: P8, raw: webp(400, 400) }); const n0 = (await prof('alice')).counts.followers;
    ok('delete: your profile, follows and pictures go', (await go('DELETE', '/v1/me/profile', { as: P8 })).s === 200 && (await go('GET', '/v1/u/erin')).s === 404 && (await prof('alice')).counts.followers === n0 - 1 && !(await (await mf.getR2Bucket('FILES')).list({ prefix: 'pub/avatars/p8/' })).objects.length); }
  { // security (bh-sec2): an artist who deletes their profile keeps their handle held, so nobody can take it and show up as the artist of their albums
    const Z = 'p9:zed@example.com'; await setH(Z, 'zedartist'); await call('/v1/admin/release', { as: A, body: { id: 'zed-ep', title: 'Zed EP', artist: 'Zed', listed: true, artistUser: 'zedartist' } });
    ok('sec: an artist profile lists its album', (await prof('zedartist')).releases.some(r => r.id === 'zed-ep'));
    await go('DELETE', '/v1/me/profile', { as: Z });
    ok("sec: after the artist deletes their profile, someone else can't take their handle", (await setH('p10:yan@example.com', 'zedartist')).s === 409 && (await go('GET', '/v1/handles/zedartist')).j.reason === 'reserved'); }

  // admin reset: profiles, follows, blocks, pictures; nothing else
  { await go('POST', '/v1/block/dave', { as: P1 }); const bucket = await mf.getR2Bucket('FILES');
    const count = async t => (await db.prepare('SELECT COUNT(*) n FROM ' + t).first()).n;
    const keep = { cloud_users: await count('cloud_users'), tokens: await count('tokens'), releases: await count('releases'), reserved_handles: await count('reserved_handles'), events: await count('events') };
    const lib0 = await (await mf.dispatchFetch('http://x/v1/cloud/library', { headers: { authorization: 'Bearer dev:c1:c@example.com' } })).text();
    const cloudFiles0 = (await bucket.list({ prefix: 'users/' })).objects.length;
    ok('reset: there is something to reset', (await count('profiles')) > 5 && (await count('follows')) > 0 && (await count('blocks')) > 0 && (await bucket.list({ prefix: 'pub/' })).objects.length >= 2 && cloudFiles0 > 0);
    ok('reset: needs RESET typed', (await go('POST', '/v1/admin/profiles/reset', { as: A, body: {} })).s === 400 && (await count('profiles')) > 0);
    const r = await go('POST', '/v1/admin/profiles/reset', { as: A, body: { confirm: 'RESET' } });
    ok('reset: empties profiles, follows, blocks and pictures', r.s === 200 && r.j.pictures >= 2 && (await count('profiles')) === 0 && (await count('follows')) === 0 && (await count('blocks')) === 0 && !(await bucket.list({ prefix: 'pub/' })).objects.length);
    ok('reset: cloud accounts, tokens, releases, history and reserved names stay', (await Promise.all(Object.keys(keep).map(async t => (await count(t)) === keep[t]))).every(Boolean));
    ok('reset: cloud files and library lists stay', (await bucket.list({ prefix: 'users/' })).objects.length === cloudFiles0 && (await (await mf.dispatchFetch('http://x/v1/cloud/library', { headers: { authorization: 'Bearer dev:c1:c@example.com' } })).text()) === lib0 && lib0.includes('Demo'));
    ok('reset: Store files stay', (await mf.dispatchFetch('http://x/v1/store/movie/cover')).status === 200);
    ok('reset: admin gets @sxteenways again, others start fresh', (await go('GET', '/v1/me/profile', { as: A })).j.profile.handle === 'sxteenways' && (await go('GET', '/v1/me/profile', { as: P1 })).j.profile.handle === null && (await go('GET', '/v1/handles/alice')).j.available); }
  ok('profiles: wrong method is refused', (await go('PATCH', '/v1/me/profile', { as: P1 })).s === 405 && (await go('POST', '/v1/u/alice')).s === 405 && (await go('GET', '/v1/follow/alice', { as: P1 })).s === 405);
}
{ // edits made in the web app: an operation log the desktop applies, then acks
  const go = (path, body, who = 'e1:e@example.com') => mf.dispatchFetch('http://x' + path, { method: body === undefined ? 'GET' : 'POST', headers: who ? { authorization: 'Bearer dev:' + who, 'content-type': 'application/json' } : { 'content-type': 'application/json' }, body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body) });
  const J = async r => ({ s: r.status, j: await r.json().catch(() => ({})) });
  ok('edits need sign-in', (await go('/v1/cloud/edits', undefined, null)).status === 401 && (await go('/v1/cloud/edits', { ops: [] }, null)).status === 401);
  ok('edits start empty', (await J(await go('/v1/cloud/edits'))).j.ops.length === 0);
  const ops = [{ id: 'op000001', op: 'newProject', col: { id: 'pw1', name: 'Web Project', type: 'ep', artists: ['me'], h1: 10, h2: 80, junk: 'x' } },
    { id: 'op000002', op: 'addTrack', colId: 'pw1', track: { id: 'tw1', title: 'First', ext: 'wav', dur: 12.5, size: 99, evil: '<x>' } },
    { id: 'op000003', op: 'renameTrack', trackId: 'tw1', title: '  Renamed  ' }, { id: 'op000004', op: 'reorder', colId: 'pw1', order: ['tw1'] },
    { id: 'op000005', op: 'addDisc', colId: 'pw1', discId: 'dw2', firstId: 'dw1', name: 'Bonus' }, { id: 'op000006', op: 'moveTrackDisc', colId: 'pw1', trackId: 'tw1', discId: 'dw2' },
    { id: 'op000007', op: 'setProjectMeta', colId: 'pw1', fields: { type: 'album', targetDate: '2026-12-01', meta: { label: 'Indie', bad: 1 } } }, { id: 'op000008', op: 'setCover', colId: 'pw1', coverId: 'cv1' }, { id: 'op000012', op: 'addCover', colId: 'pw1', coverId: 'cv2' }, { id: 'op000013', op: 'removeCover', colId: 'pw1', coverId: 'cv2' }];
  const a = await J(await go('/v1/cloud/edits', { ops })); ok('the web app adds edits', a.s === 200 && a.j.added === 10 && a.j.waiting === 10);
  const back = (await J(await go('/v1/cloud/edits'))).j.ops; ok('edits read back in order with a time', back.map(o => o.id).join() === ops.map(o => o.id).join() && back.every(o => o.at > 0));
  ok('only known fields are kept', !('junk' in back[0].col) && !('evil' in back[1].track) && back[1].track.ext === 'wav' && back[2].title === 'Renamed' && !('bad' in back[6].fields.meta) && back[6].fields.meta.label === 'Indie');
  ok('the same edit sent twice counts once', (await J(await go('/v1/cloud/edits', { ops: [ops[0]] }))).j.added === 0);
  ok("someone else can't see your edits", (await J(await go('/v1/cloud/edits', undefined, 'e2:f@example.com'))).j.ops.length === 0);
  const bad = async (o, why) => ok('refused: ' + why, (await go('/v1/cloud/edits', { ops: [o] })).status === 400);
  await bad({ id: 'op9', op: 'renameProject', colId: 'pw1', name: 'x' }, 'short op id'); await bad({ id: 'op000009', op: 'explode', colId: 'pw1' }, 'unknown op');
  await bad({ id: 'op000009', op: 'renameProject', colId: '../x', name: 'x' }, 'bad project id'); await bad({ id: 'op000009', op: 'renameProject', colId: 'pw1', name: '   ' }, 'empty name');
  await bad({ id: 'op000009', op: 'reorder', colId: 'pw1', order: 'tw1' }, 'order not a list'); await bad({ id: 'op000009', op: 'setProjectMeta', colId: 'pw1', fields: { type: 'folder' } }, 'folder type');
  await bad({ id: 'op000009', op: 'addTrack', colId: 'pw1', track: { id: 'a b' } }, 'bad song id'); await bad({ id: 'op000009', op: 'setTrackMeta', trackId: 'tw1', fields: { bpm: 9999 } }, 'bad tempo');
  { const r = await J(await go('/v1/cloud/edits', { ops: [{ id: 'oppin0001', op: 'pinProject', colId: 'pw1', on: 'yes', junk: 1 }, { id: 'opdup0001', op: 'duplicateProject', colId: 'pw1', newId: 'pw1copy' }] }));
    const o = (await J(await go('/v1/cloud/edits'))).j.ops, pin = o.find(x => x.id === 'oppin0001'), dup = o.find(x => x.id === 'opdup0001');
    ok('Pin project and Duplicate project are kept (the project menu, phone and web)', r.s === 200 && r.j.added === 2 && pin && pin.on === false && !('junk' in pin) && dup && dup.newId === 'pw1copy'); }
  { const r = await J(await go('/v1/cloud/edits', { ops: [{ id: 'opmvd0001', op: 'moveDisc', colId: 'pw1', discId: 'dw2', dir: -5 }, { id: 'oprmd0001', op: 'removeDisc', colId: 'pw1', discId: 'dw2' }] }));
    const o = (await J(await go('/v1/cloud/edits'))).j.ops; ok('Move disc and Remove disc from the web are kept (they used to refuse the whole batch)', r.s === 200 && r.j.added === 2 && o.find(x => x.id === 'opmvd0001').dir === -1 && !!o.find(x => x.id === 'oprmd0001')); }
  { const r = await J(await go('/v1/cloud/edits', { ops: [{ id: 'opsrc0001', op: 'setProjectMeta', colId: 'pw1', fields: { source: 'https://untitled.stream/library/project/abc' } }] })); const o = (await J(await go('/v1/cloud/edits'))).j.ops.find(x => x.id === 'opsrc0001');
    ok('Match to an Untitled link keeps its link (it was refused)', r.s === 200 && o && o.fields.source === 'https://untitled.stream/library/project/abc'); }
  { const r = await J(await go('/v1/cloud/edits', { ops: [{ id: 'opsrt0001', op: 'clearSource', trackId: 'tw1', from: { kind: 'dm', handle: 'x' }, text: 'secret' }] })); const o = (await J(await go('/v1/cloud/edits'))).j.ops.find(x => x.id === 'opsrt0001');
    ok('Remove tag from the web is kept, with only the song id (bh-srctag)', r.s === 200 && o && o.trackId === 'tw1' && Object.keys(o).sort().join() === 'at,id,op,trackId', o); }
  await bad({ id: 'op000009', op: 'clearSource' }, 'Remove tag without a song'); await bad({ id: 'op000009', op: 'clearSource', trackId: '../x' }, 'Remove tag with a bad song id');
  await bad({ id: 'op000009', op: 'setProjectMeta', colId: 'pw1', fields: { source: 'https://evil.example/x' } }, 'a source link that is not Untitled');
  await bad({ id: 'op000009', op: 'pinProject', on: true }, 'pin without a project'); await bad({ id: 'op000009', op: 'duplicateProject', colId: 'pw1' }, 'duplicate without the copy id'); await bad({ id: 'op000009', op: 'duplicateProject', colId: 'pw1', newId: '../x' }, 'bad copy id');
  await bad({ id: 'op000009', op: 'setLogo', colId: 'pw1', logoId: 'a/b' }, 'bad logo id'); await bad({ id: 'op000009', op: 'setLogo', logoId: 'lg1' }, 'logo without a project');
  ok('refused: not JSON', (await go('/v1/cloud/edits', '{nope')).status === 400); ok('refused: no ops', (await go('/v1/cloud/edits', { ops: [] })).status === 400);
  ok('refused: too many at once', (await go('/v1/cloud/edits', { ops: Array.from({ length: 201 }, (_, i) => ({ id: 'opbulk' + i, op: 'deleteProject', colId: 'x' })) })).status === 400);
  ok('refused: a huge request', (await go('/v1/cloud/edits', { ops: [{ id: 'op000010', op: 'setTrackMeta', trackId: 'tw1', fields: { lyrics: 'x'.repeat(600e3) } }] })).status === 413);
  ok('long text is cut to size', (await J(await go('/v1/cloud/edits', { ops: [{ id: 'op000011', op: 'setTrackMeta', trackId: 'tw1', fields: { lyrics: 'y'.repeat(30000), status: 'final' } }] }))).s === 200 && (await J(await go('/v1/cloud/edits'))).j.ops.find(o => o.id === 'op000011').fields.lyrics.length === 20000);
  const ack = await J(await go('/v1/cloud/edits/ack', { ids: ['op000001', 'op000002', 'oppin0001', 'opdup0001', 'opmvd0001', 'oprmd0001', 'opsrc0001', 'opsrt0001', 'nope!', 'op999999'] })); ok('the desktop acks what it applied', ack.s === 200 && ack.j.removed === 8 && ack.j.waiting === 9);
  ok('acked edits are gone, the rest wait', (await J(await go('/v1/cloud/edits'))).j.ops.map(o => o.id).join() === 'op000003,op000004,op000005,op000006,op000007,op000008,op000012,op000013,op000011');
  ok("ack needs sign-in", (await go('/v1/cloud/edits/ack', { ids: ['op000003'] }, null)).status === 401);
  { let added = 9, s = 200; for (let b = 0; s === 200 && b < 12; b++) { const r = await J(await go('/v1/cloud/edits', { ops: Array.from({ length: 200 }, (_, i) => ({ id: 'opcap' + b + '_' + i, op: 'renameProject', colId: 'pw1', name: 'n' + i })) })); s = r.s; if (s === 200) added = r.j.waiting; }
    ok('the log is capped (2000 waiting)', s === 409 && added <= 2000 && (await J(await go('/v1/cloud/edits'))).j.ops.length === added);
    ok('a full log still takes acks', (await J(await go('/v1/cloud/edits/ack', { ids: (await J(await go('/v1/cloud/edits'))).j.ops.map(o => o.id) }))).j.waiting === 0); } }
{ // versions made in the web app (bh-details): add, make active, rename, delete
  const go = (path, body, who = 'e1:e@example.com') => mf.dispatchFetch('http://x' + path, { method: body === undefined ? 'GET' : 'POST', headers: who ? { authorization: 'Bearer dev:' + who, 'content-type': 'application/json' } : { 'content-type': 'application/json' }, body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body) });
  const J = async r => ({ s: r.status, j: await r.json().catch(() => ({})) });
  const send = async ops => J(await go('/v1/cloud/edits', { ops })), refuse = async (o, why) => ok('refused: ' + why, (await go('/v1/cloud/edits', { ops: [o] })).status === 400);
  const r = await send([{ id: 'opver001', op: 'addVersion', trackId: 'tw1', version: { id: 'vw1', name: '  Mix 2  ', ext: 'wav', dur: 182.5, size: 1234, added: 5, evil: 'x' } },
    { id: 'opver002', op: 'setActiveVersion', trackId: 'tw1', versionId: 'vw1' }, { id: 'opver003', op: 'renameVersion', trackId: 'tw1', versionId: 'vw1', name: ' Club mix ' },
    { id: 'opver004', op: 'setActiveVersion', trackId: 'tw1', versionId: 'tw1' }, { id: 'opver005', op: 'deleteVersion', trackId: 'tw1', versionId: 'vw1' }]);
  const got = (await J(await go('/v1/cloud/edits'))).j.ops.filter(o => /^opver/.test(o.id)), v = got[0] && got[0].version;
  ok('version edits are taken', r.s === 200 && got.length === 5);
  ok('a new version keeps only known fields', v && v.id === 'vw1' && v.name === 'Mix 2' && v.ext === 'wav' && v.dur === 182.5 && v.size === 1234 && v.added === 5 && !('evil' in v));
  ok('rename trims the name', got[2].name === 'Club mix' && got[1].versionId === 'vw1' && got[3].versionId === 'tw1');
  await refuse({ id: 'opver006', op: 'addVersion', trackId: 'tw1', version: { id: 'a b' } }, 'bad version id'); await refuse({ id: 'opver007', op: 'addVersion', trackId: 'tw1' }, 'no version');
  await refuse({ id: 'opver008', op: 'setActiveVersion', trackId: 'tw1', versionId: '../x' }, 'bad version to make active'); await refuse({ id: 'opver009', op: 'renameVersion', trackId: 'tw1', versionId: 'vw1', name: '   ' }, 'empty version name');
  await refuse({ id: 'opver010', op: 'deleteVersion', trackId: 'tw1', versionId: 'tw1' }, 'deleting the original'); await refuse({ id: 'opver011', op: 'deleteVersion', trackId: 'tw1' }, 'no version to delete');
  const ex = (await send([{ id: 'opver012', op: 'addVersion', trackId: 'tw1', version: { id: 'vw2', ext: 'EXE!', dur: -4, name: 7 } }])).s, v2 = (await J(await go('/v1/cloud/edits'))).j.ops.find(o => o.id === 'opver012');
  ok('odd version fields are made safe', ex === 200 && v2.version.ext === 'mp3' && v2.version.dur === 0 && v2.version.name === 'New version');
  const og = (await send([{ id: 'opver013', op: 'addVersion', trackId: 'tw1', version: { id: 'vw3', name: 'Trimmed', ext: 'wav', origin: 'Compass Editor' } }, { id: 'opver014', op: 'addVersion', trackId: 'tw1', version: { id: 'vw4', origin: 'Anything' } }])).s, vs = (await J(await go('/v1/cloud/edits'))).j.ops;
  ok('a version keeps a known origin tag (the web editor saves Compass Editor) and drops others', og === 200 && vs.find(o => o.id === 'opver013').version.origin === 'Compass Editor' && !('origin' in vs.find(o => o.id === 'opver014').version));
  await go('/v1/cloud/edits/ack', { ids: (await J(await go('/v1/cloud/edits'))).j.ops.map(o => o.id) }); }
{ // bh-instrumentals: the Instrumentals drawer, song links, discs off album playback, Library › Undesignated folders, Move to Undesignated, removeTrack
  const go = (path, body, who = 'e1:e@example.com') => mf.dispatchFetch('http://x' + path, { method: body === undefined ? 'GET' : 'POST', headers: who ? { authorization: 'Bearer dev:' + who, 'content-type': 'application/json' } : { 'content-type': 'application/json' }, body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body) });
  const J = async r => ({ s: r.status, j: await r.json().catch(() => ({})) });
  const send = async ops => J(await go('/v1/cloud/edits', { ops })), refuse = async (o, why) => ok('refused: ' + why, (await go('/v1/cloud/edits', { ops: [o] })).status === 400);
  const ops = [{ id: 'opins001', op: 'moveToInst', colId: 'pw1', trackId: 'tw1', junk: 1 }, { id: 'opins002', op: 'moveFromInst', colId: 'pw1', trackId: 'tw1', to: 'cuts' }, { id: 'opins003', op: 'moveFromInst', colId: 'pw1', trackId: 'tw1', disc: 'dw2' },
    { id: 'opins004', op: 'linkInst', trackId: 'tw2', songId: 'tw1' }, { id: 'opins005', op: 'unlinkInst', trackId: 'tw2', songId: 'tw1' }, { id: 'opins006', op: 'setDiscPlay', colId: 'pw1', discId: 'dw2', on: false },
    { id: 'opins007', op: 'addTrack', colId: 'pw1', inst: true, track: { id: 'tw3', title: 'Beat', ext: 'wav' } }, { id: 'opins008', op: 'setProjectMeta', colId: 'pw1', fields: { instHidden: 1 } },
    { id: 'opins009', op: 'newCutFolder', folderId: 'uf1', name: '  Leftovers  ', trackIds: ['tw1', 'tw1', 'tw2'] }, { id: 'opins010', op: 'renameCutFolder', folderId: 'uf1', name: 'B-sides' }, { id: 'opins011', op: 'moveToCutFolder', trackId: 'tw1', folderId: 'uf1' },
    { id: 'opins012', op: 'moveToCutFolder', trackId: 'tw1', folderId: null }, { id: 'opins013', op: 'cutFolderToProject', folderId: 'uf1', newId: 'pw9' }, { id: 'opins014', op: 'deleteCutFolder', folderId: 'uf1' },
    { id: 'opins015', op: 'projectToCutFolder', colId: 'pw1', folderId: 'uf2', name: ' Web Project (undesignated) ' }, { id: 'opins016', op: 'undesToProject', trackId: 'tw1', colId: 'pw9' }, { id: 'opins017', op: 'undesRemove', trackId: 'tw2' }, { id: 'opins018', op: 'removeTrack', colId: 'pw1', trackId: 'tw1' }];
  const r = await send(ops), got = (await J(await go('/v1/cloud/edits'))).j.ops.filter(o => /^opins/.test(o.id)), by = id => got.find(o => o.id === id) || {};
  ok('instrumentals: drawer, link, disc, folder and Move to Undesignated edits are taken', r.s === 200 && got.length === ops.length, r);
  ok('instrumentals: only known fields, the place defaults to the tracklist', !('junk' in by('opins001')) && by('opins002').to === 'cuts' && by('opins003').to === 'tracks' && by('opins003').disc === 'dw2');
  ok('instrumentals: a link names the instrumental and its song', by('opins004').trackId === 'tw2' && by('opins004').songId === 'tw1' && by('opins005').op === 'unlinkInst');
  ok('instrumentals: a disc is taken off album playback', by('opins006').on === false && by('opins006').discId === 'dw2');
  ok('instrumentals: Add instrumentals… uploads go into the drawer', by('opins007').inst === true && by('opins007').track.id === 'tw3' && by('opins008').fields.instHidden === true);
  ok('undesignated folders: names trimmed, songs listed once, null takes a song out', by('opins009').name === 'Leftovers' && by('opins009').trackIds.join() === 'tw1,tw2' && by('opins010').name === 'B-sides' && by('opins012').folderId === null && by('opins011').folderId === 'uf1');
  ok('undesignated folders: Convert to project and Move to Undesignated', by('opins013').newId === 'pw9' && by('opins015').name === 'Web Project (undesignated)' && by('opins015').folderId === 'uf2' && by('opins016').colId === 'pw9' && by('opins017').trackId === 'tw2' && by('opins018').op === 'removeTrack');
  await refuse({ id: 'opins101', op: 'moveToInst', colId: 'pw1' }, 'moving nothing into Instrumentals'); await refuse({ id: 'opins102', op: 'moveFromInst', colId: 'pw1', trackId: 'tw1', to: 'trash' }, 'an unknown place');
  await refuse({ id: 'opins103', op: 'moveFromInst', colId: 'pw1', trackId: 'tw1', disc: '../d' }, 'a bad disc'); await refuse({ id: 'opins104', op: 'linkInst', trackId: 'tw1', songId: 'tw1' }, 'a song linked to itself');
  await refuse({ id: 'opins105', op: 'linkInst', trackId: 'tw1' }, 'a link without its song'); await refuse({ id: 'opins106', op: 'unlinkInst', trackId: 'a b', songId: 'tw1' }, 'a bad instrumental id');
  await refuse({ id: 'opins107', op: 'setDiscPlay', colId: 'pw1', discId: 'dw2', on: 'no' }, 'a disc setting that is not on/off'); await refuse({ id: 'opins108', op: 'setDiscPlay', colId: 'pw1', on: true }, 'a disc setting without the disc');
  { const alt = [{ id: 'opalt001', op: 'moveToAlt', colId: 'pw1', trackId: 'tw1' }, { id: 'opalt002', op: 'moveFromAlt', colId: 'pw1', trackId: 'tw1', to: 'cuts' }, { id: 'opalt003', op: 'moveFromAlt', colId: 'pw1', trackId: 'tw1', disc: 'dw2' }, { id: 'opalt004', op: 'linkAlt', trackId: 'tw2', songId: 'tw1' }, { id: 'opalt005', op: 'unlinkAlt', trackId: 'tw2' }];
    const ra = await send(alt), ga = (await J(await go('/v1/cloud/edits'))).j.ops.filter(o => /^opalt/.test(o.id)), ba = id => ga.find(o => o.id === id) || {};
    ok('alternates: the drawer and link edits are taken (the phone sends them)', ra.s === 200 && ga.length === alt.length && ba('opalt002').to === 'cuts' && ba('opalt003').to === 'tracks' && ba('opalt003').disc === 'dw2' && ba('opalt004').songId === 'tw1', ra);
    await refuse({ id: 'opalt101', op: 'linkAlt', trackId: 'tw1', songId: 'tw1' }, 'a song as its own alternate'); await refuse({ id: 'opalt102', op: 'moveFromAlt', colId: 'pw1', trackId: 'tw1', to: 'trash' }, 'an unknown place for an alternate'); }
  await refuse({ id: 'opins109', op: 'newCutFolder', folderId: 'uf3', name: '   ' }, 'a folder without a name'); await refuse({ id: 'opins110', op: 'newCutFolder', folderId: 'uf3', name: 'x', trackIds: ['../t'] }, 'a folder with a bad song id');
  await refuse({ id: 'opins111', op: 'renameCutFolder', folderId: '../f', name: 'x' }, 'renaming a bad folder id'); await refuse({ id: 'opins112', op: 'moveToCutFolder', trackId: 'tw1', folderId: 'a/b' }, 'a bad folder to move into');
  await refuse({ id: 'opins113', op: 'cutFolderToProject', folderId: 'uf1' }, 'Convert to project without the new id'); await refuse({ id: 'opins114', op: 'projectToCutFolder', colId: 'pw1' }, 'Move to Undesignated without the folder id');
  await refuse({ id: 'opins115', op: 'projectToCutFolder', colId: 'pw1', folderId: 'uf4', name: 5 }, 'a folder name that is not text'); await refuse({ id: 'opins116', op: 'undesToProject', trackId: 'tw1' }, 'moving to no project');
  await go('/v1/cloud/edits/ack', { ids: (await J(await go('/v1/cloud/edits'))).j.ops.map(o => o.id) }); }
{ // the folder deck (docs/ports.md, Deck): setDeck, newDeckFolder, renameDeckFolder, deleteDeckFolder, moveToDeckFolder; Demos and Videos are locked
  const go = (path, body, who = 'e1:e@example.com') => mf.dispatchFetch('http://x' + path, { method: body === undefined ? 'GET' : 'POST', headers: who ? { authorization: 'Bearer dev:' + who, 'content-type': 'application/json' } : { 'content-type': 'application/json' }, body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body) });
  const J = async r => ({ s: r.status, j: await r.json().catch(() => ({})) });
  const send = async ops => J(await go('/v1/cloud/edits', { ops })), refuse = async (o, why, re) => { const r = await J(await go('/v1/cloud/edits', { ops: [o] })); ok('deck refused: ' + why, r.s === 400 && (!re || re.test(r.j.error || ''))); };
  const ops = [{ id: 'opdeck001', op: 'setDeck', colId: 'pw1', f: ['~m.tr.de', '~m.tr.un', 'fmix', '~m.mt.cv', '~m.tr.un'], open: { x: 1 } }, { id: 'opdeck002', op: 'newDeckFolder', colId: 'pw1', folderId: 'fmix', name: '  Mix notes  ', p: 'x' },
    { id: 'opdeck003', op: 'renameDeckFolder', colId: 'pw1', folderId: 'fmix', name: 'Mixes' }, { id: 'opdeck004', op: 'moveToDeckFolder', colId: 'pw1', trackId: 'tw1', folderId: 'fmix' },
    { id: 'opdeck005', op: 'moveToDeckFolder', colId: 'pw1', trackId: 'tw1', folderId: '~m.tr.vi' }, { id: 'opdeck006', op: 'moveToDeckFolder', colId: 'pw1', trackId: 'tw1', folderId: null }, { id: 'opdeck007', op: 'deleteDeckFolder', colId: 'pw1', folderId: 'fmix' }];
  const r = await send(ops), got = (await J(await go('/v1/cloud/edits'))).j.ops.filter(o => /^opdeck/.test(o.id)), by = id => got.find(o => o.id === id) || {};
  ok('deck: the five ops are taken', r.s === 200 && got.length === 7, r);
  ok('deck: setDeck keeps only the list, without repeats', JSON.stringify(by('opdeck001').f) === '["~m.tr.de","~m.tr.un","fmix","~m.mt.cv"]' && !('open' in by('opdeck001')));
  ok('deck: a new folder keeps its id and trimmed name, nothing else', by('opdeck002').folderId === 'fmix' && by('opdeck002').name === 'Mix notes' && !('p' in by('opdeck002')) && by('opdeck003').name === 'Mixes');
  ok('deck: songs move into a folder of your own, Videos, or back to Undesignated (null)', by('opdeck004').folderId === 'fmix' && by('opdeck005').folderId === '~m.tr.vi' && by('opdeck006').folderId === null && by('opdeck007').folderId === 'fmix');
  for (const L of ['~m.tr.de', '~m.tr.vi', '~m.tr.un', '~m.tr.in', '~m.tr.al']) { await refuse({ id: 'opdeck1' + L.slice(-2) + 'r', op: 'renameDeckFolder', colId: 'pw1', folderId: L, name: 'Mine' }, 'renaming the locked ' + L, /can’t be renamed or deleted/); await refuse({ id: 'opdeck1' + L.slice(-2) + 'd', op: 'deleteDeckFolder', colId: 'pw1', folderId: L }, 'deleting the locked ' + L, /can’t be renamed or deleted/); }
  await refuse({ id: 'opdeck120', op: 'newDeckFolder', colId: 'pw1', folderId: '~m.tr.de', name: 'Demos' }, 'a new folder with a locked id', /can’t be renamed/);
  await refuse({ id: 'opdeck121', op: 'setDeck', colId: 'pw1', f: ['a', 'b', 'c', 'd', 'e', 'f', 'g'] }, 'seven pills'); await refuse({ id: 'opdeck122', op: 'setDeck', colId: 'pw1', f: '~m.tr.un' }, 'a list that is not a list');
  await refuse({ id: 'opdeck123', op: 'setDeck', colId: 'pw1', f: ['../x'] }, 'a bad folder id in the list'); await refuse({ id: 'opdeck124', op: 'setDeck', f: [] }, 'setDeck without a project');
  await refuse({ id: 'opdeck125', op: 'newDeckFolder', colId: 'pw1', folderId: 'fnew', name: '   ' }, 'a new folder without a name'); await refuse({ id: 'opdeck126', op: 'newDeckFolder', colId: 'pw1', folderId: 'x'.repeat(25), name: 'Long' }, 'a folder id over 24 characters');
  await refuse({ id: 'opdeck127', op: 'renameDeckFolder', colId: 'pw1', folderId: 'fmix', name: '' }, 'renaming to nothing'); await refuse({ id: 'opdeck128', op: 'deleteDeckFolder', colId: 'pw1' }, 'deleting without a folder');
  await refuse({ id: 'opdeck129', op: 'moveToDeckFolder', colId: 'pw1', trackId: 'tw1', folderId: 'a/b' }, 'moving into a bad folder id'); await refuse({ id: 'opdeck130', op: 'moveToDeckFolder', colId: 'pw1', folderId: 'fmix' }, 'moving without a song');
  await refuse({ id: 'opdeck131', op: 'moveToDeckFolder', colId: 'pw1', trackId: 'tw1', folderId: 7 }, 'a folder id that is not text');
  await go('/v1/cloud/edits/ack', { ids: (await J(await go('/v1/cloud/edits'))).j.ops.map(o => o.id) });
  { /* deckApply: the same rules the desktop and the web apply, run where the server writes a web-kept library */
    const c = { id: 'p', tracks: ['a', 'b'], cuts: ['c'], inst: ['d'], discOf: { a: 'd1' } }, A = o => deckApply(c, o);
    ok('deckApply: a new folder lands in the drawer and at the end of the default row', A({ op: 'newDeckFolder', folderId: 'f1', name: 'Stems' }) && c.drawer.folders[0].name === 'Stems' && c.drawer.folders[0].p === null && JSON.stringify(c.deck.f) === JSON.stringify([...DECK_DEFAULT, 'f1']));
    ok('deckApply: a seventh pill is not added, the folder still is', A({ op: 'newDeckFolder', folderId: 'f2', name: 'More' }) && c.deck.f.length === 6 && !c.deck.f.includes('f2') && c.drawer.folders.length === 2 && !A({ op: 'newDeckFolder', folderId: 'f2', name: 'Again' }));
    ok('deckApply: rename', A({ op: 'renameDeckFolder', folderId: 'f1', name: 'Stem files' }) && c.drawer.folders[0].name === 'Stem files' && !A({ op: 'renameDeckFolder', folderId: 'nope', name: 'x' }));
    ok('deckApply: a song from the tracklist goes into a folder and stays in cuts', A({ op: 'moveToDeckFolder', trackId: 'a', folderId: 'f1' }) && c.deckOf.a === 'f1' && c.cuts.includes('a') && !c.tracks.includes('a') && !('a' in c.discOf));
    ok('deckApply: into Demos, then Videos', A({ op: 'moveToDeckFolder', trackId: 'b', folderId: '~m.tr.de' }) && c.deckOf.b === '~m.tr.de' && A({ op: 'moveToDeckFolder', trackId: 'b', folderId: '~m.tr.vi' }) && c.deckOf.b === '~m.tr.vi' && c.cuts.filter(x => x === 'b').length === 1);
    ok('deckApply: Instrumentals and Alternates use c.inst and c.alt', A({ op: 'moveToDeckFolder', trackId: 'c', folderId: '~m.tr.in' }) && c.inst.includes('c') && !c.cuts.includes('c') && A({ op: 'moveToDeckFolder', trackId: 'd', folderId: '~m.tr.al' }) && c.alt.includes('d') && !c.inst.includes('d'));
    ok('deckApply: null is plain Undesignated', A({ op: 'moveToDeckFolder', trackId: 'b', folderId: null }) && !('b' in c.deckOf) && c.cuts.includes('b'));
    ok('deckApply: a folder that is gone is not moved into', !A({ op: 'moveToDeckFolder', trackId: 'b', folderId: 'gone' }) && !('b' in c.deckOf) && !deckApply(c, { op: 'moveToDeckFolder', trackId: 'zz', folderId: null }, false));
    c.drawer.items = { 'dr:x': { f: 'f1' }, 'dr:y': {} }; c.drawer.folders.push({ id: 'f3', name: 'Inner', p: 'f1' }); c.deck.open = { f1: true };
    ok('deckApply: delete sends songs to Undesignated, files and subfolders to the root, and takes the pill off', A({ op: 'deleteDeckFolder', folderId: 'f1' }) && !c.drawer.folders.some(f => f.id === 'f1') && !('a' in c.deckOf) && c.cuts.includes('a') && !('f' in c.drawer.items['dr:x']) && c.drawer.folders.find(f => f.id === 'f3').p === null && !c.deck.f.includes('f1') && !c.deck.open.f1);
    ok('deckApply: setDeck replaces the row and keeps open', A({ op: 'setDeck', f: ['~m.tr.vi', '~m.tr.un'] }) && JSON.stringify(c.deck.f) === '["~m.tr.vi","~m.tr.un"]' && !!c.deck.open && !A({ op: 'setDeck', f: ['~m.tr.vi', '~m.tr.un'] }));
    ok('deckApply: folders and local albums have no deck', !deckApply({ id: 'f', type: 'folder' }, { op: 'setDeck', f: [] }) && !deckApply({ id: 'm', mine: true, tracks: [] }, { op: 'setDeck', f: [] })); } }
ok('an app can report an error', (await call('/v1/log', { as: 'u1:fan@example.com', body: { app: 'web', what: 'profile', detail: 'test' } })).s === 200);
ok('phone app page loads', (await (await mf.dispatchFetch('http://x/app')).text()).includes('Your albums and projects, anywhere'));
ok('admin page loads', (await (await mf.dispatchFetch('http://x/admin')).text()).includes('<title>Compass Admin</title>'));
{ // link sharing: a song or a project gets a link that plays in any browser
  const O = 'sh1:owner@example.com', X = 'sh2:other@example.com', H = as => ({ authorization: 'Bearer dev:' + as });
  const req = (path, { as, method = 'GET', body, headers } = {}) => mf.dispatchFetch('http://x' + path, { method, headers: { ...(as ? H(as) : {}), ...(body ? { 'content-type': 'application/json' } : {}), ...(headers || {}) }, body: body ? JSON.stringify(body) : undefined });
  const J = async (path, o) => { const r = await req(path, o); const t = await r.text(); let j; try { j = JSON.parse(t); } catch (e) { j = t; } return { s: r.status, j, r }; };
  const up = (k, data, type) => mf.dispatchFetch('http://x/v1/cloud/file/' + encodeURIComponent(k), { method: 'PUT', headers: { ...H(O), 'content-type': type }, body: data });
  ok('owner uploads songs and a cover', (await up('trkA', '0123456789', 'audio/mpeg')).status === 200 && (await up('trkB', 'RIFFsecond', 'audio/wav')).status === 200 && (await up('art:c1', 'PNGCOVER', 'image/png')).status === 200);
  const item = { id: 't1', title: 'First <Song>', key: 'trkA', dur: 61, w: 'AAAAzzzz0000____' };
  ok('signed out cannot make links', (await J('/v1/shares', { method: 'POST', body: { kind: 'track', ref: 't1', items: [item] } })).s === 401);
  { const r = await J('/v1/shares', { as: O, method: 'POST', body: { kind: 'track', ref: 't1', title: 'First <Song>', items: [{ ...item, key: 'nope' }] } }); ok('a song that is not in the cloud is refused, with what is missing', r.s === 409 && r.j.missing.join() === 'nope'); }
  ok("someone else's cloud file can't be shared", (await J('/v1/shares', { as: X, method: 'POST', body: { kind: 'track', ref: 't1', items: [item] } })).s === 409);
  const c1 = await J('/v1/shares', { as: O, method: 'POST', body: { kind: 'track', ref: 't1', title: 'First <Song>', artist: 'Owner', cover: 'art:c1', items: [item], skin: 'crystal' } });
  const sh = c1.j.share; ok('owner makes a song link', c1.s === 200 && /^[A-Za-z0-9_-]{10,12}$/.test(sh.id) && sh.url === 'http://x/s/' + sh.id && !sh.allowDownload && !sh.requireAccount && !sh.disabled);
  { const again = await J('/v1/shares', { as: O, method: 'POST', body: { kind: 'track', ref: 't1', title: 'First Song v2', items: [{ ...item, w: undefined, title: 'First Song v2' }] } }); ok('asking again returns the same link (and keeps its waveform)', again.j.share.id === sh.id && again.j.existing && again.j.share.items[0].title === 'First Song v2' && again.j.share.items[0].w === item.w); }
  ok('owner looks the link up by song', (await J('/v1/shares?ref=t1&kind=track', { as: O })).j.share.id === sh.id);
  ok('nobody else finds it', (await J('/v1/shares?ref=t1', { as: X })).j.share === null);
  ok("someone else can't change it", (await J('/v1/shares/' + sh.id, { as: X, method: 'PATCH', body: { allowDownload: true } })).s === 404);
  ok("someone else can't reset or turn it off", (await J('/v1/shares/' + sh.id + '/reset', { as: X, method: 'POST' })).s === 404 && (await J('/v1/shares/' + sh.id, { as: X, method: 'DELETE' })).s === 404);
  { const pg = await req('/s/' + sh.id), h = await pg.text(); ok('the share page plays in any browser', pg.status === 200 && h.includes('First Song v2') && h.includes('og:image') && h.includes('/s/' + sh.id + '/cover') && h.includes('Made with Compass Music Player') && h.includes('data-skin="crystal"') && !/untitled/i.test(h.replace(/'Untitled'/g, ''))); }
  for (const sk of ['crystal', 'nightshift', 'glassred', 'unnamed']) { const p = await J('/v1/shares/' + sh.id, { as: O, method: 'PATCH', body: { skin: sk } }), h = await (await req('/s/' + sh.id)).text(); ok('a share in the ' + sk + ' style shows in it', p.s === 200 && h.includes('data-skin="' + sk + '"') && h.includes('html[data-skin="' + sk + '"]')); }
  for (const sk of ['dk', 'movie', 'chrome', 'visualizer', 'aluminum', 'cadet', 'aero']) { const p = await J('/v1/shares/' + sh.id, { as: O, method: 'PATCH', body: { skin: sk } }), h = await (await req('/s/' + sh.id)).text(); ok('a share saved in a deleted style (' + sk + ') shows in Crystal', p.s === 200 && h.includes('data-skin="crystal"')); }
  await J('/v1/shares/' + sh.id, { as: O, method: 'PATCH', body: { skin: 'crystal' } });
  { const r = await J('/s/' + sh.id + '/meta'); ok('meta lists the song with a play address, never cached', r.s === 200 && r.j.items.length === 1 && r.j.items[0].src === '/s/' + sh.id + '/a/0' && r.j.items[0].dl === null && r.r.headers.get('cache-control') === 'no-store'); }
  { const a = await req('/s/' + sh.id + '/a/0'); ok('audio plays', a.status === 200 && (await a.text()) === '0123456789' && a.headers.get('accept-ranges') === 'bytes' && a.headers.get('content-type') === 'audio/mpeg');
    const r1 = await req('/s/' + sh.id + '/a/0', { headers: { range: 'bytes=2-4' } }); ok('audio seeks (Range)', r1.status === 206 && (await r1.text()) === '234' && r1.headers.get('content-range') === 'bytes 2-4/10');
    const r2 = await req('/s/' + sh.id + '/a/0', { headers: { range: 'bytes=7-' } }); ok('open-ended Range', r2.status === 206 && (await r2.text()) === '789');
    const r3 = await req('/s/' + sh.id + '/a/0', { headers: { range: 'bytes=-3' } }); ok('suffix Range', r3.status === 206 && (await r3.text()) === '789');
    ok('Range past the end is refused', (await req('/s/' + sh.id + '/a/0', { headers: { range: 'bytes=50-60' } })).status === 416);
    ok('no such song', (await req('/s/' + sh.id + '/a/5')).status === 404); }
  { const cv = await req('/s/' + sh.id + '/cover'); ok('the cover is public and cacheable', cv.status === 200 && (await cv.text()) === 'PNGCOVER' && /max-age=\d{4,}/.test(cv.headers.get('cache-control'))); }
  { /* bh-plogo: a project's logo on its link */
    ok('no logo: none on the link', (await req('/s/' + sh.id + '/logo')).status === 404 && (await J('/s/' + sh.id + '/meta')).j.logo === null);
    await up('logo:L1', 'PNGLOGO', 'image/png'); await up('logo:bad', '<html>', 'text/html');
    ok('a logo not in the cloud is refused', (await J('/v1/shares/' + sh.id, { as: O, method: 'PATCH', body: { logo: 'logo:nope' } })).s === 409);
    const p = await J('/v1/shares/' + sh.id, { as: O, method: 'PATCH', body: { logo: 'logo:L1' } }); ok('owner sets the logo', p.s === 200 && p.j.share.logoKey === 'logo:L1');
    const lg = await req('/s/' + sh.id + '/logo'), m = await J('/s/' + sh.id + '/meta'); ok('the logo is public, cacheable and nosniff', lg.status === 200 && (await lg.text()) === 'PNGLOGO' && /max-age=\d{4,}/.test(lg.headers.get('cache-control')) && lg.headers.get('x-content-type-options') === 'nosniff' && /^\/s\/[^/]+\/logo\?v=\d+$/.test(m.j.logo));
    await J('/v1/shares/' + sh.id, { as: O, method: 'PATCH', body: { logo: 'logo:bad' } }); ok('a logo that is not an image never runs as a page', (await req('/s/' + sh.id + '/logo')).headers.get('content-type') === 'application/octet-stream');
    const again = await J('/v1/shares', { as: O, method: 'POST', body: { kind: 'track', ref: 't1', title: 'First Song v2', items: [{ ...item, w: undefined, title: 'First Song v2' }] } }); ok('sending the link again without logo keeps it', again.j.share.logoKey === 'logo:bad');
    const off = await J('/v1/shares', { as: O, method: 'POST', body: { kind: 'track', ref: 't1', title: 'First Song v2', logo: null, items: [{ ...item, w: undefined, title: 'First Song v2' }] } }); ok('logo: null removes it', off.j.share.logoKey === null && (await req('/s/' + sh.id + '/logo')).status === 404); }
  ok('downloads are off by default', (await req('/s/' + sh.id + '/d/0')).status === 403);
  ok('owner allows downloads (PUT works like PATCH)', (await J('/v1/shares/' + sh.id, { as: O, method: 'PUT', body: { allowDownload: true } })).j.share.allowDownload === true);
  { const d = await req('/s/' + sh.id + '/d/0'); ok('download comes as a file named after the song', d.status === 200 && /attachment/.test(d.headers.get('content-disposition')) && /First Song v2\.mp3/.test(d.headers.get('content-disposition')) && (await d.text()) === '0123456789');
    ok('meta offers the download', (await J('/s/' + sh.id + '/meta')).j.items[0].dl === '/s/' + sh.id + '/d/0'); }
  { const p1 = await J('/s/' + sh.id + '/play', { method: 'POST', body: { n: 0 } }), p2 = await J('/s/' + sh.id + '/play', { method: 'POST', body: { n: 0 } });
  ok('a play is counted once per listener per song (sec)', p1.s === 200 && p1.j.counted === true && p2.s === 200 && p2.j.counted === false && (await J('/v1/shares?ref=t1', { as: O })).j.share.plays === 1); }
  // only people signed in
  ok('owner limits the link to people signed in', (await J('/v1/shares/' + sh.id, { as: O, method: 'PATCH', body: { requireAccount: true } })).j.share.requireAccount === true);
  { const m0 = await J('/s/' + sh.id + '/meta'); ok('signed out: the page shows what it is, but no audio', m0.s === 200 && m0.j.requireAccount && !m0.j.signedIn && m0.j.items[0].title === 'First Song v2' && !m0.j.items[0].src);
    ok('signed out: audio, download and play count are refused', (await req('/s/' + sh.id + '/a/0')).status === 401 && (await req('/s/' + sh.id + '/d/0')).status === 401 && (await J('/s/' + sh.id + '/play', { method: 'POST', body: {} })).s === 401);
    const m1 = await J('/s/' + sh.id + '/meta', { as: X }); const src = m1.j.items[0].src; ok('signed in: a play pass comes with the audio address', m1.j.signedIn && /\?t=/.test(src));
    const a1 = await req(src, { headers: { range: 'bytes=0-1' } }); ok('the pass plays (and seeks)', a1.status === 206 && (await a1.text()) === '01');
    ok('a changed pass is refused', (await req(src.slice(0, -4) + 'AAAA')).status === 401);
    ok('a sign-in header works too', (await req('/s/' + sh.id + '/a/0', { as: X })).status === 200);
    // reset: a new address, the old one (and its passes) stop working
    const rs = await J('/v1/shares/' + sh.id + '/reset', { as: O, method: 'POST' }); const nid = rs.j.share && rs.j.share.id;
    ok('reset gives a new link', rs.s === 200 && nid && nid !== sh.id && rs.j.old === sh.id);
    { const old = await req('/s/' + sh.id), h = await old.text(); ok('the old link is off', old.status === 404 && h.includes('This link is off')); }
    ok("the old link's audio and meta are gone", (await req('/s/' + sh.id + '/a/0')).status === 404 && (await req('/s/' + sh.id + '/meta')).status === 404);
    ok("the old pass doesn't open the new link", (await req('/s/' + nid + '/a/0?t=' + src.split('?t=')[1])).status === 401);
    ok('the new link keeps its settings and plays', (await J('/v1/shares?ref=t1', { as: O })).j.share.id === nid && (await req('/s/' + nid + '/a/0', { as: X })).status === 200);
    // turn it off and on
    ok('owner turns the link off', (await J('/v1/shares/' + nid, { as: O, method: 'DELETE' })).j.share.disabled === true);
    { const off = await req('/s/' + nid), h = await off.text(); ok('a turned-off link shows the off page', off.status === 410 && h.includes('This link is off') && !h.includes('First Song')); }
    ok('a turned-off link plays nothing', (await req('/s/' + nid + '/a/0', { as: X })).status === 410 && (await req('/s/' + nid + '/meta')).status === 410 && (await req('/s/' + nid + '/cover')).status === 410);
    ok('links2: a turned-off link is gone from the owner\'s list', (await J('/v1/shares?ref=t1', { as: O })).j.share === null);
    ok('links2: nothing but Undo works on it', (await J('/v1/shares/' + nid, { as: O, method: 'PATCH', body: { allowDownload: true } })).s === 404 && (await J('/v1/shares/' + nid + '/reset', { as: O, method: 'POST' })).s === 404);
    ok('owner undoes it at once (Undo)', (await J('/v1/shares/' + nid, { as: O, method: 'PATCH', body: { disabled: false } })).j.share.disabled === false && (await J('/v1/shares/' + nid, { as: O, method: 'PATCH', body: { requireAccount: false } })).j.share.requireAccount === false && (await req('/s/' + nid + '/a/0')).status === 200);
    // after the undo window the link is deleted for good
    ok('links2: turned off again', (await J('/v1/shares/' + nid, { as: O, method: 'DELETE' })).j.deleted === true);
    await db.prepare('UPDATE shares SET updated = ? WHERE id = ?').bind(Date.now() - 120e3, nid).run();
    ok('links2: too late to undo', (await J('/v1/shares/' + nid, { as: O, method: 'PATCH', body: { disabled: false } })).s === 404);
    await J('/v1/shares?ref=t1', { as: O }); /* any look-up clears links turned off long ago */
    ok('links2: the row is deleted and the address is gone', !(await db.prepare('SELECT 1 FROM shares WHERE id = ?').bind(nid).first()) && (await req('/s/' + nid)).status === 404 && (await req('/s/' + nid + '/meta')).status === 404);
    const again = await J('/v1/shares', { as: O, method: 'POST', body: { kind: 'track', ref: 't1', title: 'First Song v2', items: [item] } });
    ok('links2: sharing the song again makes a new address', again.s === 200 && again.j.share.id !== nid && !again.j.existing); }
  // a whole project
  { const items = [{ id: 'a', title: 'One', key: 'trkA', dur: 10 }, { id: 'b', title: 'Two', key: 'trkB', dur: 20, ext: 'wav' }];
    const p = await J('/v1/shares', { as: O, method: 'POST', body: { kind: 'project', ref: 'p1', title: 'The Project', artist: 'Owner', items, allowDownload: true } }); ok('owner shares a project', p.s === 200 && p.j.share.kind === 'project' && p.j.share.items.length === 2);
    const h = await (await req('/s/' + p.j.share.id)).text(); ok('the project page has a tracklist', h.includes('The Project') && h.includes('2 songs') && h.includes('id="list"'));
    const m = await J('/s/' + p.j.share.id + '/meta'); ok('project meta lists songs in order', m.j.items.map(x => x.title).join() === 'One,Two' && m.j.items[1].src === '/s/' + p.j.share.id + '/a/1');
    const b = await req('/s/' + p.j.share.id + '/a/1'); ok('second song plays as WAV', b.status === 200 && b.headers.get('content-type') === 'audio/wav' && (await b.text()) === 'RIFFsecond');
    ok('songs can be reordered', (await J('/v1/shares/' + p.j.share.id, { as: O, method: 'PATCH', body: { items: [items[1], items[0]] } })).j.share.items[0].title === 'Two');
    ok('a song link shares one song', (await J('/v1/shares', { as: O, method: 'POST', body: { kind: 'track', ref: 't9', items } })).s === 400);
    ok('an unknown link shows the off page', (await req('/s/NoSuchLink1')).status === 404); }
  { // selections (bh-sharepick): links for some discs, or a custom list in any order, next to the whole-project link
    const items = [{ id: 'a', title: 'One', key: 'trkA', dur: 10, d: 'Disc 1' }, { id: 'b', title: 'Two', key: 'trkB', dur: 20, d: 'Disc 1' }, { id: 'c', title: 'Three', key: 'trkA', dur: 30, d: 'Bonus' }];
    const whole = await J('/v1/shares', { as: O, method: 'POST', body: { kind: 'project', ref: 'ps', title: 'Picks', items } });
    const dl = await J('/v1/shares', { as: O, method: 'POST', body: { kind: 'project', ref: 'ps', title: 'Picks (Bonus)', items, sel: { mode: 'discs', discs: ['Bonus'] } } });
    ok('sel: a disc link keeps only that disc', dl.s === 200 && dl.j.share.id !== whole.j.share.id && dl.j.share.items.map(x => x.id).join() === 'c' && dl.j.share.sel.mode === 'discs');
    { const twice = await J('/v1/shares', { as: O, method: 'POST', body: { kind: 'project', ref: 'ps', title: 'Picks (Bonus)', items, sel: { mode: 'discs', discs: ['Bonus'] } } });
      ok('links2: the same disc again is the same link, not a second one', twice.s === 200 && twice.j.existing === true && twice.j.share.id === dl.j.share.id && (await J('/v1/shares?ref=ps&kind=project', { as: O })).j.shares.length === 2); }
    { const third = await J('/v1/shares', { as: O, method: 'POST', body: { kind: 'project', ref: 'ps', title: 'Picks (selection)', items, sel: { mode: 'custom', ids: ['c', 'a'] } } });
      ok('links2: a third link is refused: two at most', third.s === 409 && third.j.limit === 2 && /two links/.test(third.j.error) && /Turn one off/.test(third.j.error)); }
    ok('sel: asking again for the whole project returns the same link (even at the limit)', (await J('/v1/shares', { as: O, method: 'POST', body: { kind: 'project', ref: 'ps', title: 'Picks', items } })).j.share.id === whole.j.share.id);
    ok('sel: a bad selection is refused', (await J('/v1/shares', { as: O, method: 'POST', body: { kind: 'project', ref: 'ps', items, sel: { mode: 'custom', ids: [] } } })).s === 400 && (await J('/v1/shares', { as: O, method: 'POST', body: { kind: 'project', ref: 'ps', items, sel: { mode: 'weird' } } })).s === 400 && (await J('/v1/shares', { as: O, method: 'POST', body: { kind: 'track', ref: 'ps', items: [items[0]], sel: { mode: 'custom', ids: ['a'] } } })).s === 400);
    ok('sel: picking nothing that is in the project is refused', (await J('/v1/shares', { as: O, method: 'POST', body: { kind: 'project', ref: 'ps', items, sel: { mode: 'discs', discs: ['Nope'] } } })).s === 400);
    { const r = await J('/v1/shares', { as: O, method: 'POST', body: { kind: 'project', ref: 'ps', items: [...items, { id: 'x', title: 'Not up', key: 'nope', d: 'Disc 9' }], sel: { mode: 'discs', discs: ['Bonus'] } } }); ok('sel: songs left out do not need to be in the cloud', r.s === 200 && r.j.share.items.length === 1); }
    const more = [...items, { id: 'd', title: 'Four', key: 'trkB', dur: 5, d: 'Bonus' }].filter(x => x.id !== 'a');
    ok('sel: a disc link follows its disc', (await J('/v1/shares/' + dl.j.share.id, { as: O, method: 'PUT', body: { items: more } })).j.share.items.map(x => x.id).join() === 'c,d');
    ok('sel: the whole-project link cannot become a selection', (await J('/v1/shares/' + whole.j.share.id, { as: O, method: 'PUT', body: { items, sel: { mode: 'custom', ids: ['a'] } } })).s === 400);
    const dh = await (await req('/s/' + dl.j.share.id)).text(), dm = await J('/s/' + dl.j.share.id + '/meta');
    ok('sel: the page plays a selection like a project, disc names only for discs in it', dh.includes('Picks (Bonus)') && dh.includes('2 songs') && dm.j.kind === 'project' && dm.j.items.every(x => x.d === 'Bonus') && (await req('/s/' + dl.j.share.id + '/a/0')).status === 200);
    // turning one off deletes it and makes room
    const offW = await J('/v1/shares/' + whole.j.share.id, { as: O, method: 'DELETE' });
    ok('links2: turning the whole link off deletes it; the part link stays', offW.j.deleted === true && (await req('/s/' + whole.j.share.id)).status === 410 && (await req('/s/' + dl.j.share.id)).status === 200);
    { const g = await J('/v1/shares?ref=ps&kind=project', { as: O }); ok('links2: the list no longer has it', g.j.share === null && g.j.shares.length === 1 && g.j.shares[0].id === dl.j.share.id); }
    const cu = await J('/v1/shares', { as: O, method: 'POST', body: { kind: 'project', ref: 'ps', title: 'Picks (selection)', items, sel: { mode: 'custom', ids: ['c', 'a', 'zz'] } } });
    ok('sel: a custom link keeps its songs in its order, without disc names', cu.s === 200 && cu.j.share.items.map(x => x.id).join() === 'c,a' && !cu.j.share.items.some(x => x.d) && cu.j.share.title === 'Picks (selection)');
    ok('links2: Undo is refused while two other links are live', (await J('/v1/shares/' + whole.j.share.id, { as: O, method: 'PATCH', body: { disabled: false } })).s === 409);
    ok('sel: a custom link drops removed songs and ignores new ones', (await J('/v1/shares/' + cu.j.share.id, { as: O, method: 'PUT', body: { items: more } })).j.share.items.map(x => x.id).join() === 'c');
    ok('sel: a selection can be changed', (await J('/v1/shares/' + cu.j.share.id, { as: O, method: 'PUT', body: { items: more, sel: { mode: 'custom', ids: ['d', 'b', 'c'] } } })).j.share.items.map(x => x.id).join() === 'd,b,c');
    await J('/v1/shares/' + dl.j.share.id, { as: O, method: 'DELETE' });
    const cu2 = await J('/v1/shares', { as: O, method: 'POST', body: { kind: 'project', ref: 'ps', items, sel: { mode: 'custom', ids: ['b'] } } });
    ok('sel: each selection is its own link', cu2.s === 200 && cu2.j.share.id !== cu.j.share.id);
    ok('sel: a custom link whose songs are all gone is not emptied', (await J('/v1/shares/' + cu2.j.share.id, { as: O, method: 'PUT', body: { items: [items[0]] } })).s === 400);
    ok('sel: turning one selection off leaves the others', (await J('/v1/shares/' + cu2.j.share.id, { as: O, method: 'DELETE' })).j.share.disabled && (await req('/s/' + cu2.j.share.id)).status === 410 && (await req('/s/' + cu.j.share.id)).status === 200);
    // permissions: set when made, changed after, enforced by the page's routes
    { const P = await J('/v1/shares', { as: O, method: 'POST', body: { kind: 'project', ref: 'pp', title: 'Perms', items, allowDownload: true, allowAdd: true, allowCollab: true } });
      ok('links2: permissions are set when the link is made', P.s === 200 && P.j.share.allowDownload && P.j.share.allowAdd && P.j.share.allowCollab);
      const pid = P.j.share.id, mt = await J('/s/' + pid + '/meta');
      ok('links2: the page is told what is allowed', mt.j.allowDownload && mt.j.allowAdd && mt.j.allowCollab && !!mt.j.items[0].dl);
      ok('links2: the owner cannot ask to collaborate on their own link', (await J('/s/' + pid + '/ask', { as: O, method: 'POST', body: {} })).s === 400);
      ok('links2: signed out cannot ask', (await J('/s/' + pid + '/ask', { method: 'POST', body: {} })).s === 401);
      const ask = await J('/s/' + pid + '/ask', { as: X, method: 'POST', body: { note: 'I mix records' } });
      const nt = await J('/v1/collab/notifications', { as: O }), n0 = nt.j.items && nt.j.items.find(x => x.kind === 'ask');
      ok('links2: a visitor asks to collaborate; the owner gets it in Notifications', ask.s === 200 && ask.j.sent === true && !!n0 && /asked to collaborate on Perms/.test(n0.text) && /I mix records/.test(n0.text), nt.j);
      ok('links2: asking twice sends one request', (await J('/s/' + pid + '/ask', { as: X, method: 'POST', body: {} })).j.already === true && (await J('/v1/collab/notifications', { as: O })).j.items.filter(x => x.kind === 'ask').length === 1);
      const ch = await J('/v1/shares/' + pid, { as: O, method: 'PATCH', body: { allowDownload: false, allowCollab: false, allowAdd: false } });
      ok('links2: permissions can be changed after', ch.j.share.allowDownload === false && ch.j.share.allowCollab === false && ch.j.share.allowAdd === false);
      const mt2 = await J('/s/' + pid + '/meta');
      ok('links2: the page no longer offers them', !mt2.j.allowDownload && !mt2.j.allowCollab && !mt2.j.allowAdd && !mt2.j.items[0].dl);
      ok('links2: the routes refuse what is off (download, ask, add)', (await req('/s/' + pid + '/d/0')).status === 403 && (await J('/s/' + pid + '/ask', { as: 'zz9:zz@example.com', method: 'POST', body: {} })).s === 403 && (await J('/v1/shares/' + pid + '/add', { as: X, method: 'POST', body: { mode: 'songs' } })).s === 403);
      const dflt = await J('/v1/shares', { as: O, method: 'POST', body: { kind: 'project', ref: 'pq', title: 'Defaults', items } });
      ok('links2: by default a link only plays', !dflt.j.share.allowDownload && !dflt.j.share.allowAdd && !dflt.j.share.allowCollab && !dflt.j.share.requireAccount); }
    ok("sel: someone else sees none of them", (await J('/v1/shares?ref=ps&kind=project', { as: X })).j.shares.length === 0); }
  { // add to library (bh-addlib): a visitor copies a shared song or project into their own library, when the link allows it
    const V = 'av1:visitor@example.com', W = 'av2:webonly@example.com', F = 'av3:full@example.com', R2 = await mf.getR2Bucket('FILES');
    const lib = { app: 'Compass', v: 2, cols: [{ id: 'pa', name: 'Shared Album', type: 'ep', tracks: ['ta', 'tb'] }], tracks: [
      { id: 'ta', title: 'Alpha', artist: 'Owner', bpm: 128, key: 'Am', status: 'final', credits: [{ role: 'Producer', name: 'Pat' }], links: [{ path: 'C:\\Music\\alpha.flp' }], linkDef: 0, meta: { genre: 'House' } },
      { id: 'tb', title: 'Beta', artist: 'Owner', status: 'demo' }] };
    await R2.put('users/sh1/library.json', JSON.stringify(lib)); await up('addA', 'AUDIOAAAAA', 'audio/wav'); await up('s:addA', 'MP3', 'audio/mpeg'); await up('addB', 'AUDIOBB', 'audio/mpeg'); await up('daw:ta-0', 'FLPDATA', 'application/octet-stream');
    const one = await J('/v1/shares', { as: O, method: 'POST', body: { kind: 'track', ref: 'ta', title: 'Alpha', artist: 'Owner', cover: 'art:c1', items: [{ id: 'ta', title: 'Alpha', key: 'addA', dur: 100, ext: 'wav' }] } }), sid = one.j.share.id;
    ok('addlib: off by default', one.j.share.allowAdd === false && (await J('/s/' + sid + '/meta')).j.allowAdd === false);
    ok('addlib: not allowed gives 403', (await J('/v1/shares/' + sid + '/add', { as: V, method: 'POST', body: { mode: 'songs' } })).s === 403);
    ok('addlib: owner turns it on', (await J('/v1/shares/' + sid, { as: O, method: 'PATCH', body: { allowAdd: true } })).j.share.allowAdd === true && (await J('/s/' + sid + '/meta')).j.allowAdd === true);
    ok('addlib: signed out gives 401', (await J('/v1/shares/' + sid + '/add', { method: 'POST', body: { mode: 'songs' } })).s === 401);
    ok("addlib: the owner can't add their own", (await J('/v1/shares/' + sid + '/add', { as: O, method: 'POST', body: { mode: 'songs' } })).s === 400);
    await J('/v1/cloud/library', { as: V, method: 'PUT', body: { app: 'Compass', v: 2, cols: [{ id: 'mine1', name: 'My WIP', type: 'album', tracks: [] }, { id: 'fold', name: 'F', type: 'folder', tracks: [] }], tracks: [] } });
    const g = await J('/v1/shares/' + sid + '/add', { as: V }); ok('addlib: lists the visitor’s projects (not folders)', g.s === 200 && g.j.projects.length === 1 && g.j.projects[0].id === 'mine1');
    const sg = await J('/v1/shares/' + sid + '/add', { as: V, method: 'POST', body: { mode: 'single' } }), edits = async () => (await J('/v1/cloud/edits', { as: V })).j.ops;
    const e1 = await edits(), np = e1.find(o => o.op === 'newProject'), it = e1.find(o => o.op === 'importTrack');
    ok('addlib: single makes a Single project with the cover', sg.s === 200 && np && np.col.type === 'single' && np.col.name === 'Alpha' && e1.some(o => o.op === 'setCover' && o.colId === np.col.id) && !!(await R2.head('users/av1/files/art:' + e1.find(o => o.op === 'setCover').coverId)));
    ok('addlib: the song keeps its details, DAW names (no paths) and where it came from', it.colId === np.col.id && it.track.bpm === 128 && it.track.key === 'Am' && it.track.status === 'final' && it.track.credits[0].name === 'Pat' && it.track.daw[0].name === 'alpha.flp' && it.track.daw[0].blob && !JSON.stringify(it).includes('C:') && it.track.from.share === sid && it.track.from.artist === 'Owner' && it.track.meta.genre === 'House');
    ok('addlib: files are copied (original, streaming copy, DAW file)', (await (await R2.get('users/av1/files/' + it.track.id)).text()) === 'AUDIOAAAAA' && !!(await R2.head('users/av1/files/s:' + it.track.id)) && !!(await R2.head('users/av1/files/daw:' + it.track.daw[0].blob)));
    const b1 = (await db.prepare('SELECT bytes FROM cloud_users WHERE uid = ?').bind('av1').first()).bytes; ok('addlib: counted against the visitor’s storage', b1 >= 10 + 3 + 7 + 8);
    const again = await J('/v1/shares/' + sid + '/add', { as: V, method: 'POST', body: { mode: 'single' } });
    ok('addlib: the same add twice adds once', again.j.already === true && (await edits()).length === e1.length && (await db.prepare('SELECT bytes FROM cloud_users WHERE uid = ?').bind('av1').first()).bytes === b1);
    const pj = await J('/v1/shares/' + sid + '/add', { as: V, method: 'POST', body: { mode: 'project', colId: 'mine1' } }), pt = (await edits()).filter(o => o.op === 'importTrack' && o.colId === 'mine1');
    ok('addlib: into a project’s tracklist', pj.s === 200 && pt.length === 1 && !pt[0].cuts);
    const cu = await J('/v1/shares/' + sid + '/add', { as: V, method: 'POST', body: { mode: 'project', colId: 'mine1', cuts: true } });
    ok('addlib: into a project’s undesignated drawer', cu.s === 200 && (await edits()).some(o => o.op === 'importTrack' && o.colId === 'mine1' && o.cuts));
    ok('addlib: an unknown project is refused', (await J('/v1/shares/' + sid + '/add', { as: V, method: 'POST', body: { mode: 'project', colId: 'nope' } })).s === 404 && (await J('/v1/shares/' + sid + '/add', { as: V, method: 'POST', body: { mode: 'project', colId: 'fold' } })).s === 400);
    const sn = await J('/v1/shares/' + sid + '/add', { as: V, method: 'POST', body: { mode: 'songs' } });
    ok('addlib: undesignated (my songs only)', sn.s === 200 && (await edits()).some(o => o.op === 'importTrack' && !o.colId && o.track.id === sn.j.tracks[0]));
    ok('addlib: a song link is not a project', (await J('/v1/shares/' + sid + '/add', { as: V, method: 'POST', body: { mode: 'album' } })).s === 400 && (await J('/v1/shares/' + sid + '/add', { as: V, method: 'POST', body: { mode: 'weird' } })).s === 400);
    const pr = await J('/v1/shares', { as: O, method: 'POST', body: { kind: 'project', ref: 'pa', title: 'Shared Album', artist: 'Owner', cover: 'art:c1', allowAdd: true, items: [{ id: 'ta', title: 'Alpha', key: 'addA', dur: 100 }, { id: 'tb', title: 'Beta', key: 'addB', dur: 50 }] } });
    ok('addlib: can be on when the link is made', pr.j.share.allowAdd === true);
    const al = await J('/v1/shares/' + pr.j.share.id + '/add', { as: W, method: 'POST', body: { mode: 'album' } }), wl = (await J('/v1/cloud/library', { as: W })).j;
    ok('addlib: whole project as a project; a web-only library gets it straight away', al.s === 200 && al.j.added === 2 && wl.by === 'web' && wl.cols[0].type === 'ep' && wl.cols[0].tracks.length === 2 && wl.cols[0].cover && wl.tracks.length === 2);
    ok('addlib: a single from a project link is one song', (await J('/v1/shares/' + pr.j.share.id + '/add', { as: W, method: 'POST', body: { mode: 'single' } })).s === 400 && (await J('/v1/shares/' + pr.j.share.id + '/add', { as: W, method: 'POST', body: { mode: 'single', n: [1] } })).s === 200);
    await call('/v1/cloud', { as: F }); await db.prepare('UPDATE cloud_users SET bytes = ? WHERE uid = ?').bind(5 * 1024 ** 3 - 5, 'av3').run();
    const fq = await J('/v1/shares/' + sid + '/add', { as: F, method: 'POST', body: { mode: 'songs' } });
    ok('addlib: a full cloud is refused with a clear message, nothing copied', fq.s === 413 && /Not enough room/.test(fq.j.error) && !(await R2.list({ prefix: 'users/av3/files/' })).objects.length);
    ok('addlib: bad changes are refused', (await J('/v1/cloud/edits', { as: V, method: 'POST', body: { ops: [{ id: 'opimp001', op: 'importTrack', track: { id: '../x' } }] } })).s === 400 && (await J('/v1/cloud/edits', { as: V, method: 'POST', body: { ops: [{ id: 'opcut001', op: 'moveToCuts', colId: 'mine1', trackId: 'x y' }] } })).s === 400);
    ok('addlib: drawer moves are accepted', (await J('/v1/cloud/edits', { as: V, method: 'POST', body: { ops: [{ id: 'opcut002', op: 'moveToCuts', colId: 'mine1', trackId: 'abc' }, { id: 'opcut003', op: 'moveFromCuts', colId: 'mine1', trackId: 'abc', disc: 'd1' }, { id: 'opcut004', op: 'setProjectMeta', colId: 'mine1', fields: { cutsHidden: 1 } }] } })).s === 200 && (await edits()).find(o => o.id === 'opcut004').fields.cutsHidden === true);
    await db.prepare("DELETE FROM msg_rate WHERE k = 'av1:addlib'").run(); for (let i = 0; i < 20; i++) await db.prepare("INSERT INTO msg_rate (k, win, n) VALUES ('av1:addlib', ?, 30) ON CONFLICT(k, win) DO UPDATE SET n = 30").bind(Math.floor(Date.now() / 3600e3) * 3600e3).run();
    ok('addlib: rate-limited', (await J('/v1/shares/' + pr.j.share.id + '/add', { as: V, method: 'POST', body: { mode: 'album' } })).s === 429);
  }
  { // an owner's file can never run as a web page on this site
    await up('evil', '<script>alert(1)</script>', 'text/html'); await up('art:evil', '<script>alert(1)</script>', 'text/html');
    const e = await J('/v1/shares', { as: O, method: 'POST', body: { kind: 'track', ref: 'ev', cover: 'art:evil', items: [{ id: 'ev', title: 'Evil', key: 'evil' }] } });
    const a = await req('/s/' + e.j.share.id + '/a/0'), c = await req('/s/' + e.j.share.id + '/cover');
    ok('files are served as audio or images only, never as pages', a.headers.get('content-type') === 'audio/mpeg' && a.headers.get('x-content-type-options') === 'nosniff' && /sandbox/.test(a.headers.get('content-security-policy')) && c.headers.get('content-type') === 'application/octet-stream'); }
  { // folders (bh-folders): one link for a whole folder; the page lists its projects and each plays its songs in order
    await up('art:c2', 'PNGCOVER2', 'image/png');
    const items = [{ id: 'a', title: 'One', key: 'trkA', dur: 10, g: 0 }, { id: 'b', title: 'Two', key: 'trkB', dur: 20, ext: 'wav', g: 0 }, { id: 'c', title: 'Three', key: 'trkA', dur: 30, g: 1 }];
    const folder = { groups: [{ id: 'p1', title: 'First <Project>', artist: 'Owner', cover: 'art:c1' }, { id: 'p2', title: 'Second', artist: '', cover: 'art:c2' }], icon: { color: '#78BCFF', e: '🔥' } };
    ok('a folder link needs its project list', (await J('/v1/shares', { as: O, method: 'POST', body: { kind: 'folder', ref: 'f1', title: 'Folder', items } })).s === 400);
    ok('every song must belong to one of its projects', (await J('/v1/shares', { as: O, method: 'POST', body: { kind: 'folder', ref: 'f1', title: 'Folder', items: [...items, { id: 'd', title: 'Lost', key: 'trkA', g: 5 }], folder } })).s === 400);
    ok('a bad project index is refused', (await J('/v1/shares', { as: O, method: 'POST', body: { kind: 'folder', ref: 'f1', items: [{ id: 'a', title: 'One', key: 'trkA', g: -1 }], folder } })).s === 400);
    { const r = await J('/v1/shares', { as: O, method: 'POST', body: { kind: 'folder', ref: 'f1', title: 'Folder', items, folder: { ...folder, groups: [folder.groups[0], { ...folder.groups[1], cover: 'art:nope' }] } } }); ok('a project cover that is not in the cloud is refused, with what is missing', r.s === 409 && r.j.missing.join() === 'art:nope'); }
    ok("someone else can't share files from your cloud in a folder", (await J('/v1/shares', { as: X, method: 'POST', body: { kind: 'folder', ref: 'f1', items, folder } })).s === 409);
    const f = await J('/v1/shares', { as: O, method: 'POST', body: { kind: 'folder', ref: 'f1', title: 'My Folder', artist: 'Owner', items, folder } }), fs = f.j.share;
    ok('owner shares a folder', f.s === 200 && fs.kind === 'folder' && fs.items.length === 3 && fs.folder.groups.length === 2 && fs.folder.icon.color === '#78bcff' && fs.folder.icon.e === '🔥');
    ok('a folder link is found by folder', (await J('/v1/shares?ref=f1&kind=folder', { as: O })).j.share.id === fs.id && (await J('/v1/shares?ref=f1&kind=project', { as: O })).j.share === null);
    ok('asking again returns the same folder link', (await J('/v1/shares', { as: O, method: 'POST', body: { kind: 'folder', ref: 'f1', title: 'My Folder', items, folder } })).j.share.id === fs.id);
    { const h = await (await req('/s/' + fs.id)).text(); ok('the folder page lists the projects, with its icon', h.includes('My Folder') && h.includes('Folder') && h.includes('2 projects') && h.includes('3 songs') && h.includes('class="flist"') && h.includes('svg class="fic"') && h.includes('🔥') && h.includes('music.playlist') && h.includes('/s/' + fs.id + '/cover/0')); }
    const m = await J('/s/' + fs.id + '/meta');
    ok('folder meta groups the songs by project, in order', m.j.kind === 'folder' && m.j.groups.map(g => g.title).join('|') === 'First <Project>|Second' && m.j.items.map(i => i.g).join() === '0,0,1' && m.j.groups[1].cover.startsWith('/s/' + fs.id + '/cover/1?v=') && m.j.icon.e === '🔥');
    { const c0 = await req('/s/' + fs.id + '/cover/0'), c1 = await req('/s/' + fs.id + '/cover/1'); ok("each project's cover is served", c0.status === 200 && (await c0.text()) === 'PNGCOVER' && c1.status === 200 && (await c1.text()) === 'PNGCOVER2' && c1.headers.get('content-type') === 'image/png'); }
    ok('a project that is not there has no cover', (await req('/s/' + fs.id + '/cover/7')).status === 404 && (await req('/s/' + fs.id + '/cover')).status === 404);
    { const lk = await req('/s/' + fs.id + '/a/1'); ok('sec: downloads off: a WAV original without its MP3 copy is never streamed', lk.status === 409); }
    await J('/v1/shares/' + fs.id, { as: O, method: 'PATCH', body: { allowDownload: true } });
    { const p = await req('/s/' + fs.id + '/a/1', { headers: { range: 'bytes=4-7' } }); await J('/v1/shares/' + fs.id, { as: O, method: 'PATCH', body: { allowDownload: false } }); ok("a folder's songs play with Range", p.status === 206 && (await p.text()) === 'seco' && p.headers.get('content-range') === 'bytes 4-7/10'); }
    ok('downloads stay off until the owner allows them', (await req('/s/' + fs.id + '/d/0')).status === 403 && !m.j.items[0].dl);
    ok('owner allows downloads on the folder link', (await J('/v1/shares/' + fs.id, { as: O, method: 'PATCH', body: { allowDownload: true } })).j.share.allowDownload === true && (await req('/s/' + fs.id + '/d/2')).status === 200);
    ok('owner limits the folder link to people signed in', (await J('/v1/shares/' + fs.id, { as: O, method: 'PATCH', body: { requireAccount: true } })).j.share.requireAccount === true && (await req('/s/' + fs.id + '/a/0')).status === 401 && !(await J('/s/' + fs.id + '/meta')).j.items[0].src && (await req('/s/' + fs.id + '/a/0', { as: X })).status === 200);
    { const it2 = [{ ...items[2], g: 0 }, { ...items[0], g: 1 }], f2 = { groups: [folder.groups[1], folder.groups[0]], icon: { color: '#3ccf7a', g: 'star' } };
      const r = await J('/v1/shares/' + fs.id, { as: O, method: 'PATCH', body: { items: it2, folder: f2 } }); ok('projects can be reordered and the icon changed', r.j.share.folder.groups[0].title === 'Second' && r.j.share.items.map(i => i.g).join() === '0,1' && r.j.share.folder.icon.g === 'star');
      ok('the songs must still match the projects', (await J('/v1/shares/' + fs.id, { as: O, method: 'PATCH', body: { items: [{ ...items[0], g: 4 }] } })).s === 400);
      ok('a bad icon is dropped, not stored', (await J('/v1/shares/' + fs.id, { as: O, method: 'PATCH', body: { folder: { ...f2, icon: { color: 'red', e: '<b>' } } } })).j.share.folder.icon === null); }
    { const rs = await J('/v1/shares/' + fs.id + '/reset', { as: O, method: 'POST' }), nid = rs.j.share.id; ok('reset gives the folder a new link and the old one stops', nid !== fs.id && (await req('/s/' + fs.id)).status === 404 && (await req('/s/' + nid + '/cover/0')).status === 200);
      ok("someone else can't turn the folder link off", (await J('/v1/shares/' + nid, { as: X, method: 'DELETE' })).s === 404);
      ok('owner turns the folder link off', (await J('/v1/shares/' + nid, { as: O, method: 'DELETE' })).j.share.disabled === true && (await req('/s/' + nid)).status === 410 && (await req('/s/' + nid + '/cover/0')).status === 410); }
    { const pr = await J('/v1/shares', { as: O, method: 'POST', body: { kind: 'project', ref: 'p8', items: [{ ...items[0], g: 3 }] } }); ok('project links ignore project indexes', pr.s === 200 && pr.j.share.items[0].g === undefined && pr.j.share.folder === undefined); } }
}
{ // folder edits from the web app (bh-folders)
  const go = (body, who = 'fe1:f@example.com') => mf.dispatchFetch('http://x/v1/cloud/edits', { method: body === undefined ? 'GET' : 'POST', headers: { authorization: 'Bearer dev:' + who, 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
  const J = async r => ({ s: r.status, j: await r.json().catch(() => ({})) });
  const ops = [{ id: 'fop00001', op: 'newFolder', col: { id: 'fw1', name: '  Mixtapes  ', created: 5, junk: 1 } }, { id: 'fop00002', op: 'newFolder', col: { id: 'fw2', name: '' }, from: ['pa1', 'pb1'] },
    { id: 'fop00003', op: 'renameFolder', folderId: 'fw1', name: ' Tapes ' }, { id: 'fop00004', op: 'setFolderIcon', folderId: 'fw1', icon: { kind: 'emoji', e: '🔥', color: '#FF9F43', x: 1 } },
    { id: 'fop00005', op: 'setFolderIcon', folderId: 'fw2', icon: { kind: 'glyph', g: 'star', color: '#78bcff' } }, { id: 'fop00006', op: 'setFolderIcon', folderId: 'fw2', icon: { kind: 'cover', id: 'cvf1' } },
    { id: 'fop00007', op: 'setFolderIcon', folderId: 'fw2', icon: null }, { id: 'fop00008', op: 'moveIntoFolder', colId: 'pc1', folderId: 'fw1' }, { id: 'fop00009', op: 'moveOutOfFolder', colId: 'pc1' }, { id: 'fop00010', op: 'disbandFolder', folderId: 'fw2' }];
  const a = await J(await go({ ops })); ok('the web app adds folder edits', a.s === 200 && a.j.added === 10);
  const back = (await J(await go())).j.ops, by = id => back.find(o => o.id === id);
  ok('a new folder keeps only known fields', JSON.stringify(by('fop00001').col) === JSON.stringify({ id: 'fw1', name: 'Mixtapes', h1: 0, h2: 0, created: 5 }) && by('fop00002').col.name === 'New folder' && by('fop00002').from.join() === 'pa1,pb1');
  ok('folder names are trimmed', by('fop00003').name === 'Tapes');
  ok('icons keep only known fields', JSON.stringify(by('fop00004').icon) === JSON.stringify({ kind: 'emoji', e: '🔥', color: '#ff9f43' }) && by('fop00005').icon.g === 'star' && by('fop00006').icon.id === 'cvf1' && by('fop00007').icon === null);
  ok('moves and disband read back', by('fop00008').folderId === 'fw1' && by('fop00009').colId === 'pc1' && by('fop00010').folderId === 'fw2');
  const bad = async (o, why) => ok('refused: ' + why, (await go({ ops: [{ id: 'fbad0001', ...o }] })).status === 400);
  await bad({ op: 'newFolder', col: { name: 'x' } }, 'a folder without an id'); await bad({ op: 'newFolder', col: { id: 'f9' }, from: ['a1'] }, 'a folder made from one project');
  await bad({ op: 'newFolder', col: { id: 'f9' }, from: ['a1', 'a1'] }, 'a folder made from the same project twice'); await bad({ op: 'newFolder', col: { id: 'f9' }, from: ['f9', 'a1'] }, 'a folder made from itself');
  await bad({ op: 'renameFolder', folderId: 'fw1', name: '   ' }, 'a folder with no name'); await bad({ op: 'renameFolder', folderId: 'bad id!', name: 'x' }, 'a bad folder id');
  await bad({ op: 'setFolderIcon', folderId: 'fw1', icon: { kind: 'emoji', e: '<script>', color: '#ffffff' } }, 'markup as an emoji'); await bad({ op: 'setFolderIcon', folderId: 'fw1', icon: { kind: 'emoji', e: '🔥', color: 'red' } }, 'a colour that is not #rrggbb');
  await bad({ op: 'setFolderIcon', folderId: 'fw1', icon: { kind: 'glyph', g: 'skull', color: '#ffffff' } }, 'an unknown glyph'); await bad({ op: 'setFolderIcon', folderId: 'fw1', icon: { kind: 'cover', id: '../x' } }, 'a bad picture id');
  await bad({ op: 'setFolderIcon', folderId: 'fw1', icon: 'x' }, 'an icon that is not an object'); await bad({ op: 'moveIntoFolder', colId: 'fw1', folderId: 'fw1' }, 'a folder into itself');
  await bad({ op: 'moveIntoFolder', colId: 'pc1' }, 'a move with no folder'); await bad({ op: 'disbandFolder' }, 'a disband with no folder');
  ok("someone else can't see your folder edits", (await J(await go(undefined, 'fe2:g@example.com'))).j.ops.length === 0);
}
{ // streaming copies (bh-stream): songs play from a small MP3 the desktop uploads as s:<key>; downloads always get the original
  const O = 'st1:owner@example.com', X = 'st2:other@example.com', H = as => ({ authorization: 'Bearer dev:' + as });
  const req = (path, { as, method = 'GET', body, headers } = {}) => mf.dispatchFetch('http://x' + path, { method, headers: { ...(as ? H(as) : {}), ...(body ? { 'content-type': 'application/json' } : {}), ...(headers || {}) }, body: body ? JSON.stringify(body) : undefined });
  const J = async (path, o) => { const r = await req(path, o); const t = await r.text(); let j; try { j = JSON.parse(t); } catch (e) { j = t; } return { s: r.status, j, r }; };
  const up = (k, data, type, as = O) => mf.dispatchFetch('http://x/v1/cloud/file/' + encodeURIComponent(k), { method: 'PUT', headers: { ...H(as), 'content-type': type }, body: data });
  const bytes = async () => (await J('/v1/cloud', { as: O })).j.bytes;
  ok('owner uploads a float WAV and an MP3', (await up('flt1', 'RIFF-float-wav-original', 'audio/wav')).status === 200 && (await up('mp31', 'ID3-mp3-original', 'audio/mpeg')).status === 200);
  const sh = (await J('/v1/shares', { as: O, method: 'POST', body: { kind: 'project', ref: 'sp1', title: 'Stream test', items: [{ id: 'a', title: 'Float', key: 'flt1', ext: 'wav' }, { id: 'b', title: 'Mp3', key: 'mp31' }], allowDownload: true } })).j.share;
  await J('/v1/shares/' + sh.id, { as: O, method: 'PATCH', body: { allowDownload: true } });
  { const a = await req('/s/' + sh.id + '/a/0'); ok('no copy yet: the original plays, and is not kept (the copy may come soon)', a.status === 200 && (await a.text()) === 'RIFF-float-wav-original' && a.headers.get('content-type') === 'audio/wav' && a.headers.get('cache-control') === 'no-cache'); }
  { const a = await req('/s/' + sh.id + '/a/1'); ok('an MP3 original plays as is and can be kept', a.status === 200 && (await a.text()) === 'ID3-mp3-original' && /max-age=/.test(a.headers.get('cache-control'))); }
  const b0 = await bytes(); ok('owner uploads the streaming copy', (await up('s:flt1', 'MP3-stream-copy', 'audio/mpeg')).status === 200);
  ok('the copy counts toward cloud storage', (await bytes()) === b0 + 'MP3-stream-copy'.length);
  { const a = await req('/s/' + sh.id + '/a/0'); ok('the link now plays the MP3 copy', a.status === 200 && (await a.text()) === 'MP3-stream-copy' && a.headers.get('content-type') === 'audio/mpeg' && a.headers.get('accept-ranges') === 'bytes');
    ok('the copy keeps the safety headers', a.headers.get('x-content-type-options') === 'nosniff' && /sandbox/.test(a.headers.get('content-security-policy')));
    const r = await req('/s/' + sh.id + '/a/0', { headers: { range: 'bytes=4-9' } }); ok('the copy seeks (Range)', r.status === 206 && (await r.text()) === 'stream' && r.headers.get('content-range') === 'bytes 4-9/15'); }
  { const d = await req('/s/' + sh.id + '/d/0'); ok('download always gives the original', d.status === 200 && (await d.text()) === 'RIFF-float-wav-original' && /Float\.wav/.test(d.headers.get('content-disposition'))); }
  { const pg = await (await req('/s/' + sh.id)).text(); ok('the share page can turn MP3 downloads into WAV and explains a song still being prepared', pg.includes('function wavBytes') && pg.includes('function toWav') && pg.includes('still being prepared for playback on phones')); }
  { const l = (await J('/v1/cloud/links', { as: O, method: 'POST', body: { keys: ['flt1', 'mp31'], play: true } })).j; ok('play links: the copy when there is one', l.stream.join() === 'flt1' && !!l.links.flt1 && !!l.links.mp31);
    ok('play links: the copy plays, the MP3 original as is', (await (await req(l.links.flt1)).text()) === 'MP3-stream-copy' && (await (await req(l.links.mp31)).text()) === 'ID3-mp3-original');
    const d = (await J('/v1/cloud/links', { as: O, method: 'POST', body: { keys: ['flt1'] } })).j; ok('download links: always the original', (await (await req(d.links.flt1)).text()) === 'RIFF-float-wav-original' && !(d.stream || []).length); }
  ok('have tells which copies exist', (await J('/v1/cloud/have', { as: O, method: 'POST', body: { keys: ['flt1', 's:flt1', 's:mp31'] } })).j.have.join() === 'flt1,s:flt1');
  ok("someone else's copies stay theirs", (await J('/v1/cloud/have', { as: X, method: 'POST', body: { keys: ['s:flt1'] } })).j.have.length === 0);
  ok('a copy of a 120-character key is a valid name', (await up('s:' + 'k'.repeat(120), 'x', 'audio/mpeg')).status === 200 && (await up('s:s:' + 'k'.repeat(120), 'x', 'audio/mpeg')).status === 400);
  { const b1 = await bytes(); await J('/v1/cloud/file/flt1', { as: O, method: 'DELETE' }); ok('deleting a song deletes its copy too', !(await J('/v1/cloud/have', { as: O, method: 'POST', body: { keys: ['flt1', 's:flt1'] } })).j.have.length && (await bytes()) === b1 - 'RIFF-float-wav-original'.length - 'MP3-stream-copy'.length); }
  { await up('flt2', 'RIFF-two', 'audio/wav'); await up('s:flt2', 'MP3-two', 'audio/mpeg'); const r = (await J('/v1/cloud/remove', { as: O, method: 'POST', body: { keys: ['flt2'] } })).j;
    ok('removing a song from the cloud removes its copy', r.freed === 'RIFF-two'.length + 'MP3-two'.length && !(await J('/v1/cloud/have', { as: O, method: 'POST', body: { keys: ['s:flt2'] } })).j.have.length); }
}
{ // the WAV writer and MP3 reader the share page and phone app use for downloads (src/wav.js)
  const { wavBytes, mp3Rate } = await import('../src/wav.js');
  const L = new Float32Array([0, 1, -1, .5, 2]), R = new Float32Array([0, -.5, .25, -2, NaN]), w = wavBytes([L, R], 44100), v = new DataView(w.buffer), str = (o, n) => String.fromCharCode(...w.subarray(o, o + n));
  ok('WAV: RIFF/WAVE/fmt/data chunks', str(0, 4) === 'RIFF' && str(8, 4) === 'WAVE' && str(12, 4) === 'fmt ' && str(36, 4) === 'data');
  ok('WAV: header fields (PCM, 2 ch, 44.1 kHz, 16-bit)', v.getUint32(16, true) === 16 && v.getUint16(20, true) === 1 && v.getUint16(22, true) === 2 && v.getUint32(24, true) === 44100 && v.getUint32(28, true) === 44100 * 4 && v.getUint16(32, true) === 4 && v.getUint16(34, true) === 16);
  ok('WAV: length (44 + frames × channels × 2) and sizes', w.length === 44 + 5 * 2 * 2 && v.getUint32(4, true) === w.length - 8 && v.getUint32(40, true) === 20);
  ok('WAV: samples interleaved and clipped', [0, 0, 32767, -16384, -32768, 8191, 16383, -32768, 32767, 0].every((x, i) => v.getInt16(44 + i * 2, true) === x));
  const m = wavBytes([new Float32Array(3)], 22050); ok('WAV: mono keeps its rate and channel count', new DataView(m.buffer).getUint16(22, true) === 1 && new DataView(m.buffer).getUint32(24, true) === 22050 && m.length === 50);
  const frame = (b1, b2) => [0xFF, b1, b2, 0x00]; const id3 = [0x49, 0x44, 0x33, 4, 0, 0, 0, 0, 0, 5, 1, 2, 3, 4, 5];
  ok('MP3 rate: MPEG-1 44.1 kHz and 48 kHz', mp3Rate(new Uint8Array([...frame(0xFB, 0x90), 0, 0])) === 44100 && mp3Rate(new Uint8Array([...frame(0xFB, 0x94), 0, 0])) === 48000);
  ok('MP3 rate: after an ID3 tag; MPEG-2 22.05 kHz', mp3Rate(new Uint8Array([...id3, ...frame(0xFB, 0x90), 0, 0])) === 44100 && mp3Rate(new Uint8Array([...frame(0xF3, 0x80), 0, 0])) === 22050);
  ok('MP3 rate: not an MP3 (WAV, ADTS AAC, FLAC) is 0', mp3Rate(new TextEncoder().encode('RIFF....WAVEfmt ')) === 0 && mp3Rate(new Uint8Array([0xFF, 0xF1, 0x50, 0x80, 0, 0])) === 0 && mp3Rate(new TextEncoder().encode('fLaC\u0000\u0000\u0000"')) === 0);
  ok('MP3 rate: WAV samples that look like an MP3 frame are still a WAV', mp3Rate(new Uint8Array([...new TextEncoder().encode('RIFF\u0000\u0000\u0000\u0000WAVE'), 0xFF, 0xFB, 0x90, 0, 0, 0])) === 0 && mp3Rate(new Uint8Array([0, 0, 0, 0x20, ...new TextEncoder().encode('ftypM4A '), 0xFF, 0xFB, 0x90, 0])) === 0);
}
await mf.dispose();
{ // security (bh-sec2): storage counted right when requests run in parallel, and taken-back albums stay taken back.
  // A fresh worker: after the refused big uploads above, the shared connection runs requests one at a time, which hides races.
  const mf = new Miniflare({ modules: true, modulesRoot: new URL('../../..', import.meta.url).pathname, modulesRules: [{ type: 'ESModule', include: ['**/*.js'] }], scriptPath: new URL('../src/index.js', import.meta.url).pathname, compatibilityDate: '2025-06-01',
    d1Databases: ['DB'], r2Buckets: ['FILES'], bindings: { TOKEN_KEY, DEV_AUTH: '1', FIREBASE_PROJECT: 'compass-b7b11', ADMIN_EMAILS: 'admin@example.com' } });
  const db = await mf.getD1Database('DB');
  for (const st of readFileSync(new URL('../schema.sql', import.meta.url), 'utf8').replace(/--.*$/gm, '').split(';').map(s => s.trim()).filter(Boolean)) await db.prepare(st).run();
  const call = async (path, { as, body } = {}) => { const r = await mf.dispatchFetch('http://x' + path, { method: body ? 'POST' : 'GET', headers: { ...(as ? { authorization: 'Bearer dev:' + as } : {}), 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }); const t = await r.text(); let j; try { j = JSON.parse(t); } catch (e) { j = t; } return { s: r.status, j }; };
  const go = (as, path, opt = {}) => mf.dispatchFetch('http://x' + path, { ...opt, headers: { authorization: 'Bearer dev:' + as, ...(opt.headers || {}) } });
  const bytes = async uid => (await db.prepare('SELECT bytes FROM cloud_users WHERE uid = ?').bind(uid).first()).bytes;
  const stored = async uid => (await (await mf.getR2Bucket('FILES')).list({ prefix: `users/${uid}/files/` })).objects.reduce((n, o) => n + o.size, 0);
  // the cloud routes run here directly, with R2 slowed down when it measures a file, so parallel requests really overlap
  const R2 = await mf.getR2Bucket('FILES'), nap = ms => new Promise(r => setTimeout(r, ms));
  const FILES = { head: async k => { const h = await R2.head(k); await nap(40); return h; }, get: (...a) => R2.get(...a), put: (...a) => R2.put(...a), delete: (...a) => R2.delete(...a), list: (...a) => R2.list(...a),
    createMultipartUpload: (...a) => R2.createMultipartUpload(...a), resumeMultipartUpload: (...a) => R2.resumeMultipartUpload(...a) };
  const json = (b, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { 'content-type': 'application/json' } }), fail = (s, error) => json({ error }, s);
  const cr = (uid, path, method = 'GET', body) => cloudRoute(new Request('http://x' + path, { method, body }), { DB: db, FILES }, { uid }, new URL('http://x' + path).pathname, method, json, fail, null);
  const par = (n, f) => Promise.all(Array.from({ length: n }, (x, i) => f(i)));
  { const U = 'sq1'; await cr(U, '/v1/cloud'); await cr(U, '/v1/cloud/file/A', 'PUT', 'x'.repeat(1000)); await cr(U, '/v1/cloud/file/B', 'PUT', 'y'.repeat(1000));
    await par(6, () => cr(U, '/v1/cloud/file/B', 'DELETE'));
    ok('sec: deleting one file in parallel gives its space back once', await bytes(U) === 1000 && await stored(U) === 1000);
    await cr(U, '/v1/cloud/file/C', 'PUT', 'z'.repeat(1000)); await par(4, () => cr(U, '/v1/cloud/remove', 'POST', JSON.stringify({ keys: ['C', 'C'] })));
    ok('sec: removing one file in parallel (and twice in a list) gives its space back once', await bytes(U) === 1000 && await stored(U) === 1000); }
  { const U = 'sq2'; await cr(U, '/v1/cloud'); await db.prepare("UPDATE cloud_users SET plan = 'tiny', limit_bytes = 1000 WHERE uid = ?").bind(U).run();
    const rs = await par(6, i => cr(U, '/v1/cloud/file/K' + i, 'PUT', 'z'.repeat(600)));
    ok('sec: parallel uploads cannot get past the limit', rs.filter(r => r.status === 200).length === 1 && await bytes(U) === 600 && await stored(U) === 600); }
  { const U = 'sq3'; await cr(U, '/v1/cloud'); await cr(U, '/v1/cloud/file/A', 'PUT', 'x'.repeat(1000)); await cr(U, '/v1/cloud/file/B', 'PUT', 'x'.repeat(1000));
    await par(6, () => cr(U, '/v1/cloud/file/B', 'PUT', 'q'));
    ok('sec: shrinking one file in parallel counts once', await bytes(U) === 1001 && await stored(U) === 1001);
    const big = async () => { const st = await (await cr(U, '/v1/cloud/mpu', 'POST', JSON.stringify({ key: 'B', size: 10 }))).json(); const r = await R2.resumeMultipartUpload(`users/${U}/files/B`, st.id).uploadPart(1, 'm'.repeat(10)); return { id: st.id, parts: [{ n: r.partNumber, etag: r.etag }] }; };
    await cr(U, '/v1/cloud/file/B', 'PUT', 'x'.repeat(1000)); const us = [await big(), await big(), await big()];
    await Promise.all(us.map(u => cr(U, '/v1/cloud/mpu/done', 'POST', JSON.stringify({ key: 'B', ...u }))));
    ok('sec: big uploads replacing one file at once never count less than is stored', await stored(U) === 1010 && await bytes(U) >= 1010); }
  { const A = { as: 'a1:admin@example.com' }; await call('/v1/admin/release', { ...A, body: { id: 'sec-paid', title: 'Paid', artist: 'x', size: 10 } });
    const [code] = (await call('/v1/admin/codes', { ...A, body: { release: 'sec-paid', count: 1 } })).j.codes;
    const r1 = await call('/v1/redeem', { as: 'sv1:v@example.com', body: { code } }), again = await call('/v1/redeem', { as: 'sv1:v@example.com', body: { code } });
    ok('sec: redeeming your own code again gives the same copy', r1.s === 200 && again.s === 200 && again.j.token === r1.j.token && again.j.already);
    await call('/v1/admin/revoke', { ...A, body: { token: r1.j.token } });
    ok('sec: an album that was taken back cannot be redeemed again with the same code', (await call('/v1/redeem', { as: 'sv1:v@example.com', body: { code } })).s === 409 && !(await call('/v1/tokens', { as: 'sv1:v@example.com' })).j.tokens.length); }
  /* ---------- bh-sec3 ---------- */
  { const F = (path, o = {}) => mf.dispatchFetch('http://x' + path, o), A = 'Bearer dev:a1:admin@example.com';
    await call('/v1/admin/release', { as: 'a1:admin@example.com', body: { id: 'sec3-draft', title: 'Draft', artist: 'x' } });
    await F('/v1/admin/upload/sec3-draft/cover.png', { method: 'PUT', body: 'PNG', headers: { authorization: A, 'content-type': 'image/png' } });
    await F('/v1/admin/cdkit/sec3-draft/front', { method: 'PUT', body: 'PNGF', headers: { authorization: A } });
    ok('sec3: a draft cover is hidden from guessers', (await F('/v1/store/sec3-draft/cover')).status === 404 && (await F('/v1/store/sec3-draft/cover', { headers: { authorization: 'Bearer dev:z1:z@example.com' } })).status === 404);
    ok('sec3: a draft CD design is hidden from guessers', (await F('/v1/store/sec3-draft/cd/front')).status === 404);
    ok('sec3: admins still see the draft cover and CD design', (await F('/v1/store/sec3-draft/cover', { headers: { authorization: A } })).status === 200 && (await F('/v1/store/sec3-draft/cd/front', { headers: { authorization: A } })).status === 200);
    await call('/v1/admin/release', { as: 'a1:admin@example.com', body: { id: 'sec3-draft', title: 'Draft', artist: 'x', listed: true } });
    ok('sec3: once listed, everyone sees the cover', (await F('/v1/store/sec3-draft/cover')).status === 200);
    // Range: bad headers never give 500
    await F('/v1/cloud/file/rng1', { method: 'PUT', body: 'ABCDEFGHIJ', headers: { authorization: 'Bearer dev:rg1:r@example.com', 'content-type': 'audio/mpeg' } });
    const u = (await (await F('/v1/cloud/links', { method: 'POST', body: JSON.stringify({ keys: ['rng1'] }), headers: { authorization: 'Bearer dev:rg1:r@example.com' } })).json()).links.rng1;
    const rs = async h => (await F(u, { headers: { range: h } })).status;
    ok('sec3: malformed Range gives the whole file', await rs('bytes=abc') === 200 && await rs('bytes=-') === 200 && await rs('items=0-1') === 200 && await rs('bytes=5-2') === 200);
    ok('sec3: Range past the end gives 416', await rs('bytes=999-') === 416 && await rs('bytes=-0') === 416);
    ok('sec3: a good Range still works', await rs('bytes=0-3') === 206 && await rs('bytes=-3') === 206);
    ok('sec3: a broken stream link is refused, not a server error', (await F('/v1/s/' + 'eyJ4Ijox.' + 'abc')).status === 403);
    // headers
    for (const pg of ['/app', '/admin']) { const r = await F(pg), csp = r.headers.get('content-security-policy') || '';
      ok('sec3: ' + pg + ' cannot be framed and is HTTPS only', csp.includes("frame-ancestors 'none'") && r.headers.get('x-frame-options') === 'DENY' && /max-age=\d+/.test(r.headers.get('strict-transport-security') || '')); }
    // /v1/log rate limit
    let last = 0; for (let i = 0; i < 62; i++) last = (await call('/v1/log', { as: 'lg1:l@example.com', body: { what: 'x' } })).s;
    ok('sec3: /v1/log is rate limited', last === 429);
    // codes can't be brute forced
    let rc = 0; for (let i = 0; i < 21; i++) rc = (await call('/v1/redeem', { as: 'rb1:r@example.com', body: { code: 'ZZZZ-ZZZZ-ZZZ' + (i % 10) } })).s;
    ok('sec3: guessing codes is rate limited', rc === 429);
    // multipart uploads: space held, abandoned ones cleaned up
    const as = 'Bearer dev:mp1:m@example.com', go = (path, o = {}) => F(path, { ...o, headers: { authorization: as, ...(o.headers || {}) } });
    const b0 = (await (await go('/v1/cloud')).json()).bytes;
    const s1 = await (await go('/v1/cloud/mpu', { method: 'POST', body: JSON.stringify({ key: 'big9', size: 5000 }) })).json();
    ok('sec3: a started big upload holds its space', !!s1.id && (await (await go('/v1/cloud')).json()).bytes === b0 + 5000);
    ok("sec3: parts can't go to an upload that wasn't started here", (await go('/v1/cloud/mpu/1?key=big9&id=nope', { method: 'PUT', body: 'x', headers: { 'content-length': '1' } })).status === 400);
    await go('/v1/cloud/mpu/abort', { method: 'POST', body: JSON.stringify({ key: 'big9', id: s1.id }) });
    ok('sec3: aborting gives the space back', (await (await go('/v1/cloud')).json()).bytes === b0);
    const s2 = await (await go('/v1/cloud/mpu', { method: 'POST', body: JSON.stringify({ key: 'big8', size: 7000 }) })).json();
    await db.prepare('UPDATE cloud_mpu SET created = 1 WHERE upload_id = ?').bind(s2.id).run();
    const { mpuCleanup } = await import('../src/cloud.js'); const n = await mpuCleanup({ DB: db, FILES: await mf.getR2Bucket('FILES') });
    ok('sec3: the hourly cleanup aborts abandoned uploads and gives their space back', n === 1 && (await (await go('/v1/cloud')).json()).bytes === b0 && !(await db.prepare('SELECT 1 FROM cloud_mpu WHERE upload_id = ?').bind(s2.id).first()));
    // library and edits count
    const lib = JSON.stringify({ tracks: [], cols: [], pad: 'x'.repeat(3000) });
    await go('/v1/cloud/library', { method: 'PUT', body: lib }); const b1 = (await (await go('/v1/cloud')).json()).bytes;
    ok('sec3: the library list counts toward storage', b1 === b0 + lib.length);
    await go('/v1/cloud/library', { method: 'PUT', body: lib }); ok('sec3: saving it again counts it once', (await (await go('/v1/cloud')).json()).bytes === b1);
    await go('/v1/cloud/edits', { method: 'POST', body: JSON.stringify({ ops: [{ id: 'op_sec3_1', op: 'renameProject', colId: 'c1', name: 'New' }] }) });
    const b2 = (await (await go('/v1/cloud')).json()).bytes; ok('sec3: waiting web edits count too', b2 > b1);
    await go('/v1/cloud/edits/ack', { method: 'POST', body: JSON.stringify({ ids: ['op_sec3_1'] }) }); ok('sec3: and stop counting once applied', (await (await go('/v1/cloud')).json()).bytes < b2);
    await db.prepare("UPDATE cloud_users SET bytes = ? WHERE uid = 'mp1'").bind(5 * 1024 ** 3).run();
    ok('sec3: a full account can still save its library list', (await go('/v1/cloud/library', { method: 'PUT', body: lib + ' ' })).status === 200);
    ok('sec3: but not a huge one', (await go('/v1/cloud/library', { method: 'PUT', body: JSON.stringify({ pad: 'x'.repeat(17 * 1024 * 1024) }) })).status === 413); }
  await mf.dispose();
}
console.log(fails ? fails + ' failed' : 'all passed'); process.exit(fails ? 1 : 0);
