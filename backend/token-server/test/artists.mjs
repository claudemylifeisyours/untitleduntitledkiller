// Artist pages (021, src/artists.js): relinking releases to a profile, the artist profile switch, the once-a-year artist name,
// support unlocks, the page settings, pictures, the Store's artist names and the public page. Miniflare, D1 and R2 in memory. Run: npm test
import { Miniflare } from 'miniflare';
import { readFileSync } from 'node:fs';

const { privateKey } = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
const TOKEN_KEY = JSON.stringify(await crypto.subtle.exportKey('jwk', privateKey));
const mf = new Miniflare({ modules: true, modulesRoot: new URL('../../..', import.meta.url).pathname, modulesRules: [{ type: 'ESModule', include: ['**/*.js'] }], scriptPath: new URL('../src/index.js', import.meta.url).pathname,
  compatibilityDate: '2024-11-01', d1Databases: ['DB'], r2Buckets: ['FILES'], bindings: { TOKEN_KEY, DEV_AUTH: '1', FIREBASE_PROJECT: 'compass-b7b11', ADMIN_EMAILS: 'admin@example.com' } });
const db = await mf.getD1Database('DB');
for (const st of readFileSync(new URL('../schema.sql', import.meta.url), 'utf8').replace(/--.*$/gm, '').split(';').map(s => s.trim()).filter(Boolean)) await db.prepare(st).run();

let fails = 0; const ok = (name, v, info) => { console.log((v ? 'PASS ' : 'FAIL ') + name + (!v && info !== undefined ? '  ' + JSON.stringify(info).slice(0, 400) : '')); if (!v) fails++; };
const call = async (path, { as, body, method, raw, type } = {}) => { const r = await mf.dispatchFetch('http://x' + path, { method: method || (body || raw ? 'POST' : 'GET'), redirect: 'manual', headers: { ...(as ? { authorization: 'Bearer dev:' + as } : {}), 'content-type': type || 'application/json' }, body: raw || (body ? JSON.stringify(body) : undefined) }); const t = await r.text(); let j; try { j = JSON.parse(t); } catch (e) { j = t; } return { s: r.status, j, h: r.headers }; };
const ADMIN = 'a1:admin@example.com', FAN = 'u1:fan@example.com', ART = 'u2:artist@example.com';

await call('/v1/admin/release', { as: ADMIN, body: { id: 'sxteen-ways-movie', title: 'Movie', artist: 'sxteen ways', free: true, listed: true } });
await call('/v1/admin/release', { as: ADMIN, body: { id: 'sxteen-ways-big-hater', title: 'BIG HATER', artist: 'sxteen ways', free: true, listed: true } });
await db.prepare("UPDATE releases SET files = ?, created = ? WHERE id = 'sxteen-ways-movie'").bind(JSON.stringify(['01 Track One (Intro To Young Wade).wav', '02 One More Day.wav', 'cover.jpg']), Date.UTC(2026, 8, 18)).run();
await db.prepare("UPDATE releases SET files = ?, created = ? WHERE id = 'sxteen-ways-big-hater'").bind(JSON.stringify(['01 BIG HATER.wav']), Date.UTC(2026, 2, 1)).run();

ok('the public page of an unknown artist is 404', (await call('/v1/artist/sxteenways')).s === 404);
ok('a fan cannot relink', (await call('/v1/admin/relink', { as: FAN, body: { ids: ['sxteen-ways-movie'], handle: 'sxteenways' } })).s === 403);
ok('relink needs releases', (await call('/v1/admin/relink', { as: ADMIN, body: { ids: [], handle: 'sxteenways' } })).s === 400);
ok('relink refuses a bad username', (await call('/v1/admin/relink', { as: ADMIN, body: { ids: ['sxteen-ways-movie'], handle: 'no spaces' } })).s === 400);
const rl = await call('/v1/admin/relink', { as: ADMIN, body: { ids: ['sxteen-ways-movie', 'sxteen-ways-big-hater'], handle: '@SxteenWays' } });
ok('admin relinks Movie and BIG HATER to @sxteenways', rl.s === 200 && rl.j.handle === 'sxteenways' && rl.j.profile === false, rl.j);
ok('both releases now name the profile', (await db.prepare("SELECT COUNT(*) n FROM releases WHERE artist_user = 'sxteenways'").first()).n === 2);
ok('the relink is in the audit trail', (await db.prepare("SELECT COUNT(*) n FROM admin_audit WHERE action = 'relink' AND target = 'sxteenways'").first()).n === 1);

let pg = await call('/v1/artist/sxteenways');
ok('linked releases make an artist page before the profile exists', pg.s === 200 && pg.j.releases.length === 2 && pg.j.name === 'sxteen ways' && pg.j.profile === false, pg.j);
ok('latest release is the newest', pg.j.latest && pg.j.latest.id === 'sxteen-ways-movie');
ok('top songs fill in by themselves, with clean titles', pg.j.top.length === 3 && pg.j.top[0].title === 'Track One (Intro To Young Wade)' && pg.j.top.some(t => t.title === 'BIG HATER'), pg.j.top);
ok('the cover is not a song', pg.j.releases[0].songs.every(s => !/cover/.test(s)));

// the admin's own profile claims @sxteenways
const me = await call('/v1/me/profile', { as: ADMIN });
ok('the admin profile gets @sxteenways', me.j.profile && me.j.profile.handle === 'sxteenways' && me.j.profile.artist_on === false, me.j);
ok('the artist profile cannot go on without a name', (await call('/v1/me/artist', { as: ADMIN, method: 'PUT', body: { artist_on: true } })).s === 400);
let a = await call('/v1/me/artist', { as: ADMIN, method: 'PUT', body: { artist_on: true, artist: ' sxteen  ways ', page: { tagline: 'KGB', accent: '#78BCFF', heroPos: 140, sections: { about: false }, cdbg: { kind: 'gradient', color: '#101820', color2: '#000000' } } } });
ok('switch the artist profile on with a name and page settings', a.s === 200 && a.j.artist_on && a.j.artist === 'sxteen ways' && a.j.page.accent === '#78bcff' && a.j.page.heroPos === 100 && a.j.page.sections.about === false && a.j.page.sections.top === true && a.j.page.cdbg.kind === 'gradient', a.j);
ok('the first name is free but starts the year', typeof a.j.artist_next === 'number' && a.j.artist_next > Date.now() + 360 * 864e5, a.j);
ok('bad page values are refused', (await call('/v1/me/artist', { as: ADMIN, method: 'PUT', body: { page: { accent: 'blue' } } })).s === 400 && (await call('/v1/me/artist', { as: ADMIN, method: 'PUT', body: { page: { cdbg: { kind: 'video' } } } })).s === 400 && (await call('/v1/me/artist', { as: ADMIN, method: 'PUT', body: { page: { tagline: 'x'.repeat(121) } } })).s === 400);
let lk = await call('/v1/me/artist', { as: ADMIN, method: 'PUT', body: { artist: 'Sixteen Ways' } });
ok('a second name change within the year is refused', lk.s === 409 && lk.j.code === 'artist_locked' && /once a year/.test(lk.j.error), lk.j);
lk = await call('/v1/me/profile', { as: ADMIN, method: 'PUT', body: { artist: 'Sixteen Ways' } });
ok('the profile form follows the same rule', lk.s === 409 && lk.j.code === 'artist_locked', lk.j);
ok('saving the same name is not a change', (await call('/v1/me/profile', { as: ADMIN, method: 'PUT', body: { artist: 'sxteen ways', bio: 'hi' } })).s === 200);
ok('a fan cannot unlock', (await call('/v1/admin/artist/sxteenways/unlock', { as: FAN, body: {} })).s === 403);
ok('support unlocks one change', (await call('/v1/admin/artist/sxteenways/unlock', { as: ADMIN, body: {} })).s === 200 && (await call('/v1/me/artist', { as: ADMIN })).j.artist_next === null);
a = await call('/v1/me/artist', { as: ADMIN, method: 'PUT', body: { artist: 'sxteen ways.' } });
ok('the unlocked change goes through and locks again', a.s === 200 && a.j.artist === 'sxteen ways.' && a.j.artist_next > Date.now(), a.j);
ok('admin can rename without the rule', (await call('/v1/admin/artist/sxteenways', { as: ADMIN, body: { artist: 'sxteen ways' } })).s === 200);

const store = await call('/v1/store');
ok('the Store shows the artist profile name on linked releases', store.j.releases.filter(r => r.artist_user === 'sxteenways').every(r => r.artist === 'sxteen ways'), store.j.releases.map(r => [r.artist, r.artist_user]));
await call('/v1/admin/artist/sxteenways', { as: ADMIN, body: { artist: 'Sxteen Ways' } });
ok('and follows a rename', (await call('/v1/store')).j.releases.every(r => r.artist === 'Sxteen Ways'));
await call('/v1/admin/artist/sxteenways', { as: ADMIN, body: { artist: 'sxteen ways' } });

// pictures
const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0, 1, 2, 3]);
ok('a fake picture is refused', (await call('/v1/me/artist/hero', { as: ADMIN, method: 'PUT', raw: new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]), type: 'image/png' })).s === 415);
ok('a GIF is refused', (await call('/v1/me/artist/hero', { as: ADMIN, method: 'PUT', raw: png, type: 'image/gif' })).s === 415);
const hero = await call('/v1/me/artist/hero', { as: ADMIN, method: 'PUT', raw: png, type: 'image/png' });
ok('upload a hero picture', hero.s === 200 && /^\/v1\/pub\/artist\/a1\/[a-f0-9]{24}\.png$/.test(hero.j.url), hero.j);
{ const b64 = u => Buffer.from(u).toString('base64');
  const hj = await call('/v1/me/artist/hero', { as: ADMIN, method: 'PUT', body: { data: 'data:image/png;base64,' + b64(png) } });
  ok('the desktop uploads a hero picture as JSON', hj.s === 200 && /^\/v1\/pub\/artist\/a1\/[a-f0-9]{24}\.png$/.test(hj.j.url) && hj.j.url !== hero.j.url, hj.j);
  const g = await call(hj.j.url); ok('the JSON hero is served as PNG', g.s === 200 && g.h.get('content-type') === 'image/png');
  ok('the old hero picture is gone', (await call(hero.j.url)).s === 404);
  ok('JSON junk is refused', (await call('/v1/me/artist/hero', { as: ADMIN, method: 'PUT', body: { data: 'data:image/png;base64,' + b64(new Uint8Array(30)) } })).s === 415);
  ok('JSON without a data: URL is refused', (await call('/v1/me/artist/cdbg', { as: ADMIN, method: 'PUT', body: { data: 'nope' } })).s === 400 && (await call('/v1/me/artist/cdbg', { as: ADMIN, method: 'PUT', body: { data: 'data:image/gif;base64,R0lG' } })).s === 400);
  const cj = await call('/v1/me/artist/cdbg', { as: ADMIN, method: 'PUT', body: { data: 'data:image/png;base64,' + b64(png) } });
  ok('the desktop uploads a CD Player background as JSON', cj.s === 200 && /\.png$/.test(cj.j.url), cj.j);
  hero.j.url = hj.j.url; }
const got = await call(hero.j.url);
ok('the hero picture is public and cached', got.s === 200 && /immutable/.test(got.h.get('cache-control')) && got.h.get('content-type') === 'image/png');
const bg = await call('/v1/admin/artist/sxteenways/cdbg', { as: ADMIN, method: 'PUT', raw: png, type: 'image/png' });
ok('admin uploads the CD Player background', bg.s === 200 && /\.png$/.test(bg.j.url));

pg = await call('/v1/artist/sxteenways', { as: FAN });
ok('the page carries the profile: name, hero, CD background, settings', pg.s === 200 && pg.j.profile && pg.j.name === 'sxteen ways' && pg.j.hero === hero.j.url && pg.j.cdbgImage === bg.j.url && pg.j.page.tagline === 'KGB' && pg.j.following === null && pg.j.self === false, pg.j);
await call('/v1/me/profile', { as: FAN }); await call('/v1/me/handle', { as: FAN, body: { handle: 'fan1' } });
ok('a fan follows the artist', (await call('/v1/follow/sxteenways', { as: FAN, body: {} })).j.following === 'ok');
pg = await call('/v1/artist/sxteenways', { as: FAN });
ok('the page says so, with the follower count', pg.j.following === 'ok' && pg.j.followers === 1, pg.j);
ok('the owner sees it as theirs', (await call('/v1/artist/sxteenways', { as: ADMIN })).j.self === true);
await call('/v1/me/artist', { as: ADMIN, method: 'PUT', body: { page: { featured: 'sxteen-ways-big-hater', top: [{ r: 'sxteen-ways-movie', s: '02 One More Day.wav' }, { r: 'sxteen-ways-movie', s: 'gone.wav' }] } } });
pg = await call('/v1/artist/sxteenways');
ok('a featured release and a picked top song list win', pg.j.latest.id === 'sxteen-ways-big-hater' && pg.j.top.length === 1 && pg.j.top[0].title === 'One More Day', pg.j);

const list = await call('/v1/admin/artists', { as: ADMIN });
ok('admin artist list has the profile with its releases', list.s === 200 && list.j.artists.some(x => x.handle === 'sxteenways' && x.artist_on && x.releases.length === 2 && x.hero), list.j);
ok('a fan cannot list artists', (await call('/v1/admin/artists', { as: FAN })).s === 403);
ok('editing a handle with no profile explains why', /must open its profile/.test((await call('/v1/admin/artist/nobody1', { as: ADMIN, body: {} })).j.error));

// a social profile with the artist profile off has no artist page
await call('/v1/me/profile', { as: ART }); await call('/v1/me/handle', { as: ART, body: { handle: 'someone' } });
ok('no artist profile, no artist page', (await call('/v1/artist/someone')).s === 404);
await call('/v1/me/artist', { as: ART, method: 'PUT', body: { artist_on: true, artist: 'Someone' } });
ok('switched on, it has one (no releases yet)', (await call('/v1/artist/someone')).s === 200);
{ const pu = await call('/v1/u/someone'); ok('the public profile says the artist profile is on', pu.j.profile.artist_on === true, pu.j); }

const r302 = await call('/artist/sxteenways');
ok('/artist/<handle> opens the web app on the artist', r302.s === 302 && r302.h.get('location') === '/app#/artist/sxteenways', [r302.s, r302.h.get('location')]);
ok('unlinking works', (await call('/v1/admin/relink', { as: ADMIN, body: { ids: ['sxteen-ways-big-hater'], handle: null } })).s === 200 && (await call('/v1/artist/sxteenways')).j.releases.length === 1);

// profile pictures: the desktop sends JSON (a data: URL), phones send JPEG or PNG
{ const png = (w, h) => { const b = new Uint8Array(40); b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]); const dv = new DataView(b.buffer); dv.setUint32(16, w); dv.setUint32(20, h); return b; };
  const jpg = (w, h) => new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0, 0xff, 0xc0, 0, 17, 8, h >> 8, h & 255, w >> 8, w & 255, 3, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1, 0xff, 0xd9]);
  const b64 = u => Buffer.from(u).toString('base64');
  let r = await call('/v1/me/avatar', { as: ART, body: { data: 'data:image/png;base64,' + b64(png(400, 400)) } });
  ok('the desktop sets a picture with JSON', r.s === 200 && /^\/v1\/pub\/avatars\/u2\/[a-f0-9]{24}\.png$/.test(r.j.avatar), r.j);
  const g = await call(r.j.avatar); ok('the PNG picture is served as PNG', g.s === 200 && g.h.get('content-type') === 'image/png');
  r = await call('/v1/me/avatar', { as: ART, raw: jpg(512, 512), type: 'image/jpeg' });
  ok('a phone sets a JPEG picture', r.s === 200 && /\.jpg$/.test(r.j.avatar), r.j);
  ok('the profile shows the new picture', (await call('/v1/me/profile', { as: ART })).j.profile.avatar === r.j.avatar);
  ok('a wide picture is refused for the avatar', (await call('/v1/me/avatar', { as: ART, raw: jpg(900, 300), type: 'image/jpeg' })).s === 400);
  ok('junk is refused', (await call('/v1/me/avatar', { as: ART, body: { data: 'data:image/png;base64,' + b64(new Uint8Array(30)) } })).s === 415);
  ok('a header picture can be JPEG too', (await call('/v1/me/banner', { as: ART, raw: jpg(1500, 500), type: 'image/jpeg' })).s === 200);
  r = await call('/v1/me/profile', { as: ART, method: 'PUT', body: { roles: ['artist', 'producer'] } });
  ok('roles save and come back', r.s === 200 && (await call('/v1/me/profile', { as: ART })).j.profile.roles.join() === 'artist,producer'); }

// the hero for phones: kept with the page settings, handed out as heroPhone (never as a storage key)
{ const png2 = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52, 0, 0, 1, 0, 0, 0, 1, 0]);
  const hm = await call('/v1/me/artist/herom', { as: ADMIN, method: 'PUT', raw: png2, type: 'image/png' });
  ok('upload a phone hero picture', hm.s === 200 && /^\/v1\/pub\/artist\/a1\/[a-f0-9]{24}\.png$/.test(hm.j.url), hm.j);
  const ap = await call('/v1/artist/sxteenways');
  ok('the artist page carries heroPhone, and no storage key in page', ap.j.heroPhone === hm.j.url && !('heroM' in ap.j.page), [ap.j.heroPhone, ap.j.page]);
  ok('page settings saved later keep the phone picture', (await call('/v1/me/artist', { as: ADMIN, method: 'PUT', body: { page: { tagline: 'kept' } } })).j.heroPhone === hm.j.url);
  ok('remove the phone hero', (await call('/v1/me/artist/herom', { as: ADMIN, method: 'DELETE' })).s === 200 && (await call('/v1/artist/sxteenways')).j.heroPhone === null); }

/* Instagram and TikTok (031): a link, an @name or a plain name all keep only the handle; bad input is refused; both show on the profile and the artist page */
{ const me = await call('/v1/me/profile', { as: ADMIN, method: 'PUT', body: { instagram: 'https://www.instagram.com/sxteenways/?hl=en', tiktok: '@sxteen.ways' } });
  ok('socials: a link and an @name keep only the handle', me.s === 200 && me.j.profile && me.j.profile.instagram === 'sxteenways' && me.j.profile.tiktok === 'sxteen.ways', me);
  ok('socials: a link to another site is refused', (await call('/v1/me/profile', { as: ADMIN, method: 'PUT', body: { instagram: 'https://evil.example.com/x' } })).s === 400);
  ok('socials: a name with spaces is refused', (await call('/v1/me/profile', { as: ADMIN, method: 'PUT', body: { tiktok: 'two words' } })).s === 400);
  const pub = await call('/v1/u/' + (me.j.profile.handle || 'sxteenways'));
  ok('socials: the public profile shows them', pub.j && (pub.j.profile || pub.j).instagram === 'sxteenways' && (pub.j.profile || pub.j).tiktok === 'sxteen.ways', pub.j);
  const ap = await call('/v1/artist/' + (me.j.profile.handle || 'sxteenways'));
  ok('socials: the artist page shows them', ap.j && (ap.j.artist || ap.j).instagram === 'sxteenways' && (ap.j.artist || ap.j).tiktok === 'sxteen.ways', ap.j && Object.keys(ap.j));
  ok('socials: clearing works', (await call('/v1/me/profile', { as: ADMIN, method: 'PUT', body: { instagram: '' } })).j.profile.instagram === ''); }

console.log(fails ? `\n${fails} failed` : '\nall passed'); await mf.dispose(); process.exit(fails ? 1 : 0);
