// Release date and song titles (migration 044): the admin sets them on a release (Details, Songs), the server checks them, and every API that
// sends releases to the apps carries them (Store, owned copies, the artists site, artist pages). File names never change. Miniflare, D1 and R2 in memory. Run: npm test
import { Miniflare } from 'miniflare';
import { readFileSync } from 'node:fs';
import { checkReleased, checkTitles } from '../src/charts.js';
const { privateKey } = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
const TOKEN_KEY = JSON.stringify(await crypto.subtle.exportKey('jwk', privateKey));
const mf = new Miniflare({ modules: true, modulesRoot: new URL('../../..', import.meta.url).pathname, modulesRules: [{ type: 'ESModule', include: ['**/*.js'] }], scriptPath: new URL('../src/index.js', import.meta.url).pathname,
  compatibilityDate: '2024-11-01', d1Databases: ['DB'], r2Buckets: ['FILES'], bindings: { TOKEN_KEY, DEV_AUTH: '1', FIREBASE_PROJECT: 'compass-b7b11', ADMIN_EMAILS: 'admin@example.com' } });
const db = await mf.getD1Database('DB'), R2 = await mf.getR2Bucket('FILES');
const schema = readFileSync(new URL('../schema.sql', import.meta.url), 'utf8');
for (const st of schema.replace(/--.*$/gm, '').split(';').map(s => s.trim()).filter(Boolean)) await db.prepare(st).run();
let fails = 0; const ok = (n, v, i) => { console.log((v ? 'PASS ' : 'FAIL ') + n + (!v && i !== undefined ? '  ' + JSON.stringify(i).slice(0, 300) : '')); if (!v) fails++; };
const call = async (path, { as, body, method } = {}) => { const r = await mf.dispatchFetch('http://x' + path, { method: method || (body ? 'POST' : 'GET'), headers: { ...(as ? { authorization: 'Bearer dev:' + as } : {}), 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }); let j = null; try { j = await r.json(); } catch (e) { } return { s: r.status, j }; };
const A = 'a1:admin@example.com', FAN = 'u1:fan@example.com';
const FILES = ['01 The Ruler’s Back.wav', '02 Takeover.wav', '03 Izzo.wav', 'cover.jpg'];
const base = { id: 'blueprint', title: 'The Blueprint', artist: 'JAŸ-Z', free: true, listed: true, files: FILES };
const relOf = async () => (await call('/v1/admin/releases', { as: A })).j.releases.find(r => r.id === 'blueprint');

// the checks themselves (the admin page runs the same ones as you type)
ok('date: a past date', checkReleased('2001-09-11').value === '2001-09-11');
ok('date: a future date', checkReleased('2027-04-30').ok);
ok('date: empty clears it', checkReleased('').ok && checkReleased('').value === null && checkReleased(null).value === null);
ok('date: no such day', !checkReleased('2001-02-30').ok && !checkReleased('2001-13-01').ok);
ok('date: leap day', checkReleased('2000-02-29').ok && !checkReleased('2001-02-29').ok);
ok('date: other formats are refused', ['2001/09/11', '09/11/2001', '2001-9-11', 'Sept 11 2001', '20010911', '2001-09-11T00:00'].every(v => !checkReleased(v).ok));
ok('date: year range', !checkReleased('1899-12-31').ok && checkReleased('1900-01-01').ok && !checkReleased((new Date().getUTCFullYear() + 11) + '-01-01').ok);
ok('titles: kept for songs on the release, trimmed', JSON.stringify(checkTitles({ '02 Takeover.wav': '  Takeover   (Live) ', 'gone.wav': 'X', '03 Izzo.wav': '  ' }, ['02 Takeover.wav', '03 Izzo.wav']).value) === JSON.stringify({ '02 Takeover.wav': 'Takeover (Live)' }));
ok('titles: too long', !checkTitles({ a: 'x'.repeat(201) }).ok && checkTitles({ a: 'x'.repeat(200) }).ok);
ok('titles: control characters', !checkTitles({ a: 'bad\u0007' }).ok);
ok('titles: must be a map', !checkTitles(['a']).ok && !checkTitles('a').ok && checkTitles(null).ok);

// migration 044
ok('migration file is in schema.sql', readFileSync(new URL('../migrations-044-release-date.sql', import.meta.url), 'utf8').replace(/--.*$/gm, '').trim().split('\n').every(l => schema.includes(l.trim())));
ok('migration 044: the columns exist', (await db.prepare("SELECT COUNT(*) n FROM pragma_table_info('releases') WHERE name IN ('released', 'titles')").first()).n === 2);

// the admin's save
ok('admin makes the release', (await call('/v1/admin/release', { as: A, body: base })).s === 200);
let r = await relOf(); ok('no date and no titles at first', r.released === null && JSON.stringify(r.titles) === '{}');
ok('non-admin cannot set them', (await call('/v1/admin/release', { as: FAN, body: { ...base, released: '2001-09-11' } })).s === 403);
let sv = await call('/v1/admin/release', { as: A, body: { ...base, released: '2001-09-11', titles: { '02 Takeover.wav': 'Takeover', '03 Izzo.wav': 'Izzo (H.O.V.A.)', 'cover.jpg': 'Not a song', 'nope.wav': 'Gone' } } });
r = await relOf(); ok('admin saves the date and song titles', sv.s === 200 && r.released === '2001-09-11' && r.titles['03 Izzo.wav'] === 'Izzo (H.O.V.A.)' && r.titles['02 Takeover.wav'] === 'Takeover', r);
ok('titles only for songs on the release', !('cover.jpg' in r.titles) && !('nope.wav' in r.titles));
ok('file names are unchanged', JSON.stringify(r.files) === JSON.stringify(FILES));
const bad = await call('/v1/admin/release', { as: A, body: { ...base, title: 'Changed', released: '2001-02-30' } });
r = await relOf(); ok('a bad date is refused and nothing is saved', bad.s === 400 && /Release date/.test(bad.j.error) && r.title === 'The Blueprint' && r.released === '2001-09-11', bad.j);
const bt = await call('/v1/admin/release', { as: A, body: { ...base, titles: { '03 Izzo.wav': 'x'.repeat(300) } } });
r = await relOf(); ok('a bad title is refused', bt.s === 400 && /Song title/.test(bt.j.error) && r.titles['03 Izzo.wav'] === 'Izzo (H.O.V.A.)');
ok('saving details without them keeps them', (await call('/v1/admin/release', { as: A, body: { ...base, title: 'The Blueprint' } })).s === 200 && (r = await relOf()).released === '2001-09-11' && r.titles['03 Izzo.wav'] === 'Izzo (H.O.V.A.)');
ok('a future date', (await call('/v1/admin/release', { as: A, body: { ...base, released: '2027-04-30' } })).s === 200 && (await relOf()).released === '2027-04-30');
ok('clearing a title goes back to the file name', (await call('/v1/admin/release', { as: A, body: { ...base, released: '2001-09-11', titles: { '03 Izzo.wav': 'Izzo (H.O.V.A.)', '02 Takeover.wav': '' } } })).s === 200 && !('02 Takeover.wav' in (r = await relOf()).titles) && r.released === '2001-09-11');

// the apps get them
const st = (await call('/v1/store')).j.releases.find(x => x.id === 'blueprint');
ok('Store: date and titles', st && st.released === '2001-09-11' && st.titles['03 Izzo.wav'] === 'Izzo (H.O.V.A.)' && st.songs.includes('03 Izzo.wav'), st);
ok('claim it', (await call('/v1/claim', { as: FAN, body: { release: 'blueprint' } })).s === 200);
const tk = (await call('/v1/tokens', { as: FAN })).j.tokens.find(t => t.release === 'blueprint');
ok('owned copies: date and titles', tk && tk.released === '2001-09-11' && tk.titles['03 Izzo.wav'] === 'Izzo (H.O.V.A.)' && tk.files.includes('03 Izzo.wav'), tk);
ok('Store without them: null and {}', (await call('/v1/admin/release', { as: A, body: { id: 'plain', title: 'Plain', artist: 'X', free: true, listed: true } })).s === 200 && (x => x.released === null && JSON.stringify(x.titles) === '{}')((await call('/v1/store')).j.releases.find(x => x.id === 'plain')));

// the artists site (src/partner.js): the date there too, and a rename takes the place of an admin's title
const me = (await call('/v1/me/releases/blueprint', { as: A })).j.release;
ok('artists site: sees the date and titles', me && me.released === '2001-09-11' && me.titles['03 Izzo.wav'] === 'Izzo (H.O.V.A.)', me);
const pe = await call('/v1/me/releases/blueprint', { as: A, body: { released: '2001-09-12' } });
ok('artists site: edits the date', pe.s === 200 && pe.j.release.released === '2001-09-12');
ok('artists site: a bad date is refused', (await call('/v1/me/releases/blueprint', { as: A, body: { released: '2001-09-31' } })).s === 400 && (await relOf()).released === '2001-09-12');
await R2.put('releases/blueprint/03 Izzo.wav', 'RIFF');
await call('/v1/admin/release', { as: A, body: { ...base, isrcs: { '03 Izzo.wav': 'USUM70100003' } } });
const rn = await call('/v1/me/releases/blueprint/file/rename', { as: A, body: { from: '03 Izzo.wav', to: '03 Izzo (HOVA).wav' } });
r = await relOf(); ok('rename: the new name is the title; the ISRC moves with the song', rn.s === 200 && !('03 Izzo.wav' in r.titles) && !('03 Izzo (HOVA).wav' in r.titles) && r.isrcs['03 Izzo (HOVA).wav'] === 'USUM70100003', r);

console.log(fails ? `\n${fails} failed` : '\nAll passed'); process.exit(fails ? 1 : 0);
