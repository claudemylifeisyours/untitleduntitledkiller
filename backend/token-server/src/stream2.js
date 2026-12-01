// The Stream, part 2 (migration 038): Regional and Global views, CMP Veterans, seasonal themes. Genre chats and official communities are in
// src/communities.js; the "followed by people you follow" posts of For you are in src/posts.js (forYou).
//   GET    /v1/regions                             { countries: [{ code, name }], states: { US: [{ code, name }], CA, AU } }: what the settings picker offers
//   GET    /v1/me/region                           { region: { country, state, name } | null, on }       the region you picked (country, and a state where the list has them)
//   POST   /v1/me/region {country, state?}         pick it; { country: null } clears it. Nothing more precise than this is ever stored.
//   GET    /v1/stream/region?cursor=               Regional: { region, posts, next, on }: posts and songs of public profiles in your region (your state when you picked one, else your country)
//   GET    /v1/stream/global?after=                Global: { on, slow, messages: [msg], me: { muted } }: the newest 50 messages, oldest first; after = a message time (ms) to get only newer ones
//   POST   /v1/stream/global {text}                say something in the room (1 to 280 characters). Slow mode, mutes and bans apply; sign-in and a username are needed.
//   DELETE /v1/stream/global/:id                   take down your own message
//   GET    /v1/veterans                            { veterans: [{ n, handle, name, avatar, verified, founder, song }], total, max }: the CMP Veterans
//   GET    /v1/veterans/playlist?cursor=           the official CMP Veterans playlist: { posts: [song posts], next, total }, in order of place
//   GET    /v1/me/veteran                          { veteran: { n, post, song_by, songs: [{ id, title }] } | null }
//   POST   /v1/me/veteran/song {post}              a Veteran picks the song for the playlist (one of their song posts; null clears it). Not while an admin's pick stands.
//   GET    /v1/seasons                             { seasons: [{ id, name, from, to, on, active }], now }: the seasonal themes and their dates (the admin can change them)
// Admin (src/panel-api.js calls stream2Admin): /v1/admin/stream/global (room, settings, mutes), /v1/admin/stream/regions, /v1/admin/genres, /v1/admin/seasons, /v1/admin/veterans.
import { hit, slowDown, readObj } from './limits.js';
import { COLS, NOBLOCK, SEEN, PAGE, page, postsOut, idOk } from './posts.js';
import { mutesOn, notMuted, getProfileByHandle, isFounder } from './profiles.js';
import { veteranBadges, syncVeterans, VETERANS_MAX } from './badges.js';
import { ensureGenres, genreList, GENRES } from './communities.js';

export const GLOBAL = Object.freeze({ text: 280, window: 50, perMin: 20, slowDefault: 10, slowMax: 600 });
const rid = (n = 8) => [...crypto.getRandomValues(new Uint8Array(n))].map(b => b.toString(16).padStart(2, '0')).join('');
const pic = k => k ? '/v1/' + k : null;
const jparse = (s, d) => { try { return JSON.parse(s); } catch (e) { return d; } };
const setting = async (env, k, d) => { try { const r = await env.DB.prepare('SELECT value FROM settings WHERE key = ?').bind(k).first(); return r ? r.value : d; } catch (e) { return d; } };
const setSetting = (env, k, v) => env.DB.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').bind(k, String(v)).run();
const clean1 = s => String(s == null ? '' : s).replace(/[\u0000-\u001f\u007f​-‏‪-‮⁦-⁩]/g, ' ').replace(/\s+/g, ' ').trim();

/* ---------- regions ---------- */
export const STATES = Object.freeze({
  US: { AL: 'Alabama', AK: 'Alaska', AZ: 'Arizona', AR: 'Arkansas', CA: 'California', CO: 'Colorado', CT: 'Connecticut', DE: 'Delaware', DC: 'District of Columbia', FL: 'Florida', GA: 'Georgia', HI: 'Hawaii', ID: 'Idaho', IL: 'Illinois', IN: 'Indiana', IA: 'Iowa', KS: 'Kansas', KY: 'Kentucky', LA: 'Louisiana', ME: 'Maine', MD: 'Maryland', MA: 'Massachusetts', MI: 'Michigan', MN: 'Minnesota', MS: 'Mississippi', MO: 'Missouri', MT: 'Montana', NE: 'Nebraska', NV: 'Nevada', NH: 'New Hampshire', NJ: 'New Jersey', NM: 'New Mexico', NY: 'New York', NC: 'North Carolina', ND: 'North Dakota', OH: 'Ohio', OK: 'Oklahoma', OR: 'Oregon', PA: 'Pennsylvania', RI: 'Rhode Island', SC: 'South Carolina', SD: 'South Dakota', TN: 'Tennessee', TX: 'Texas', UT: 'Utah', VT: 'Vermont', VA: 'Virginia', WA: 'Washington', WV: 'West Virginia', WI: 'Wisconsin', WY: 'Wyoming' },
  CA: { AB: 'Alberta', BC: 'British Columbia', MB: 'Manitoba', NB: 'New Brunswick', NL: 'Newfoundland and Labrador', NS: 'Nova Scotia', NT: 'Northwest Territories', NU: 'Nunavut', ON: 'Ontario', PE: 'Prince Edward Island', QC: 'Quebec', SK: 'Saskatchewan', YT: 'Yukon' },
  AU: { ACT: 'Australian Capital Territory', NSW: 'New South Wales', NT: 'Northern Territory', QLD: 'Queensland', SA: 'South Australia', TAS: 'Tasmania', VIC: 'Victoria', WA: 'Western Australia' } });
let countryCache = null;
const dn = (() => { try { return new Intl.DisplayNames(['en'], { type: 'region' }); } catch (e) { return null; } })();
const nameOf = c => { try { const n = dn && dn.of(c); return n && n !== c && !/^Unknown Region$/i.test(n) ? n : null; } catch (e) { return null; } };
export const countryOk = c => typeof c === 'string' && /^[A-Z]{2}$/.test(c) && !!nameOf(c);
function countries() {
  if (countryCache) return countryCache; const out = [];
  for (let a = 65; a <= 90; a++) for (let b = 65; b <= 90; b++) { const c = String.fromCharCode(a, b), n = nameOf(c); if (n && !/^(European Union|United Nations|Outlying Oceania|Latin America|Caribbean|Africa|Americas|Asia|Europe|Oceania|World|Antarctica)$/i.test(n) && !['AC', 'CP', 'DG', 'EA', 'IC', 'TA', 'XA', 'XB', 'EU', 'UN', 'QO'].includes(c)) out.push({ code: c, name: n }); }
  return (countryCache = out.sort((x, y) => x.name.localeCompare(y.name)));
}
const regionOut = r => r && r.region_country ? { country: r.region_country, state: r.region_state || null, name: (r.region_state && STATES[r.region_country] && STATES[r.region_country][r.region_state] ? STATES[r.region_country][r.region_state] + ', ' : '') + (nameOf(r.region_country) || r.region_country) } : null;
const regionalOn = async env => (await setting(env, 'regional_on', '1')) !== '0';

/* ---------- the Global room ---------- */
const globalCfg = async env => ({ on: (await setting(env, 'global_on', '1')) !== '0', slow: Math.max(0, Math.min(GLOBAL.slowMax, parseInt(await setting(env, 'global_slow', String(GLOBAL.slowDefault)), 10) || 0)) });
const muteOf = async (env, uid) => { const r = await env.DB.prepare('SELECT kind, until, note FROM global_mutes WHERE uid = ?').bind(uid).first(); if (!r) return null; if (r.kind === 'ban') return { kind: 'ban', until: null }; if (r.until && r.until > Date.now()) return { kind: 'mute', until: r.until }; return null; };
const msgOut = (r, V, VB) => ({ id: r.id, text: r.text, created: r.created, mine: r.uid === V, author: { handle: r.handle, name: r.name || '', avatar: pic(r.avatar), verified: !!r.verified, founder: isFounder(r.handle), veteran: VB[r.uid] || null } });
async function globalList(env, V, after) {
  const rows = (await env.DB.prepare(`SELECT g.id, g.uid, g.text, g.created, p.handle, p.name, p.avatar, p.verified FROM global_msgs g JOIN profiles p ON p.uid = g.uid AND p.handle IS NOT NULL
    WHERE g.removed = 0 AND g.created > ?2 AND NOT EXISTS (SELECT 1 FROM blocks b WHERE (b.uid = ?1 AND b.blocked = g.uid) OR (b.uid = g.uid AND b.blocked = ?1)) AND ${notMuted(await mutesOn(env), 'g.uid')} ORDER BY g.created DESC LIMIT ?3`).bind(V, after, GLOBAL.window).all()).results.reverse();
  const VB = await veteranBadges(env, rows.map(r => r.uid)); return rows.map(r => msgOut(r, V, VB));
}

/* ---------- seasons: themes that show in the theme picker during their dates ---------- */
export const SEASONS = Object.freeze([{ id: 'winter', name: 'Winter', from: '12-01', to: '02-28' }, { id: 'spring', name: 'Spring', from: '03-01', to: '05-31' }, { id: 'summer', name: 'Summer', from: '06-01', to: '08-31' }, { id: 'halloween', name: 'Halloween', from: '10-15', to: '11-02' }]);
const mdOk = s => typeof s === 'string' && /^(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(s);
export const seasonActive = (s, d = new Date()) => { if (!s.on) return false; const md = String(d.getUTCMonth() + 1).padStart(2, '0') + '-' + String(d.getUTCDate()).padStart(2, '0'); return s.from <= s.to ? md >= s.from && md <= s.to : md >= s.from || md <= s.to; };
export async function seasons(env) {
  const ov = jparse(await setting(env, 'seasons', ''), null) || {};
  return SEASONS.map(s => { const o = ov[s.id] || {}, v = { id: s.id, name: s.name, from: mdOk(o.from) ? o.from : s.from, to: mdOk(o.to) ? o.to : s.to, on: o.on !== false }; v.active = seasonActive(v); return v; });
}

/* ---------- CMP Veterans ---------- */
const songTitle = r => (jparse(r.song, null) || {}).title || '';
async function veteranCards(env) {
  await syncVeterans(env);
  const rows = (await env.DB.prepare("SELECT v.n, v.post, v.song_by, p.handle, p.name, p.artist, p.avatar, p.verified, p.uid FROM veterans v JOIN profiles p ON p.uid = v.uid WHERE v.removed = 0 ORDER BY v.n").all()).results;
  const ids = rows.map(r => r.post).filter(Boolean), t = ids.length ? (await env.DB.prepare('SELECT id, song FROM posts WHERE id IN (SELECT value FROM json_each(?))').bind(JSON.stringify(ids)).all()).results : [], T = new Map(t.map(r => [r.id, songTitle(r)]));
  return rows.map(r => ({ n: r.n, handle: r.handle, name: r.artist || r.name || '', avatar: pic(r.avatar), verified: !!r.verified, founder: isFounder(r.handle), song: r.post && T.has(r.post) ? { id: r.post, title: T.get(r.post) } : null }));
}
async function veteranPlaylist(env, V, cursor) {
  await syncVeterans(env);
  const list = (await env.DB.prepare("SELECT v.post FROM veterans v WHERE v.removed = 0 AND v.post IS NOT NULL ORDER BY v.n").all()).results.map(r => r.post);
  const got = list.length ? (await env.DB.prepare(`SELECT ${COLS} FROM posts x JOIN profiles p ON p.uid = x.uid AND p.handle IS NOT NULL WHERE x.id IN (SELECT value FROM json_each(?2)) AND x.song IS NOT NULL AND x.reply_to IS NULL AND ${NOBLOCK} AND ${SEEN}`).bind(V || '', JSON.stringify(list)).all()).results : [];
  const by = new Map(got.map(r => [r.id, r])), ordered = list.filter(id => by.has(id)), off = Math.max(0, parseInt(cursor, 10) || 0), slice = ordered.slice(off, off + PAGE);
  return { posts: await postsOut(env, slice.map(id => by.get(id)), V || ''), next: off + PAGE < ordered.length ? String(off + PAGE) : null, total: ordered.length, playlist: { name: 'CMP Veterans', official: true } };
}

/* ---------- routes ---------- */
export async function stream2Route(req, env, ctx) {
  const url = new URL(req.url), p = url.pathname, m = req.method;
  if (!(p === '/v1/regions' || p === '/v1/me/region' || p === '/v1/stream/region' || p === '/v1/stream/global' || p.startsWith('/v1/stream/global/') || p === '/v1/veterans' || p === '/v1/veterans/playlist' || p === '/v1/me/veteran' || p === '/v1/me/veteran/song' || p === '/v1/seasons')) return null;
  const { json, fail } = ctx;
  try {
    if (p === '/v1/seasons') { if (m !== 'GET') return fail(405, 'Not allowed'); const r = json({ seasons: await seasons(env), now: Date.now() }); r.headers.set('cache-control', 'public, max-age=300'); return r; }
    if (p === '/v1/regions') { if (m !== 'GET') return fail(405, 'Not allowed'); return json({ countries: countries(), states: Object.fromEntries(Object.entries(STATES).map(([c, l]) => [c, Object.entries(l).map(([code, name]) => ({ code, name }))])) }); }
    const u = await ctx.signedIn(), V = u ? u.uid : '';
    if (p === '/v1/veterans' || p === '/v1/veterans/playlist') {
      if (m !== 'GET') return fail(405, 'Not allowed'); if (await hit(env, (V || 'ip:' + (req.headers.get('cf-connecting-ip') || 'noip')) + ':vets', 60, 60e3)) return slowDown(json, 30);
      if (p === '/v1/veterans/playlist') return json(await veteranPlaylist(env, V, url.searchParams.get('cursor')));
      const v = await veteranCards(env); return json({ veterans: v, total: v.length, max: VETERANS_MAX });
    }
    if (!u) return fail(401, 'Sign in first');
    if (p === '/v1/me/region') {
      if (m === 'GET') { const me = await env.DB.prepare('SELECT region_country, region_state FROM profiles WHERE uid = ?').bind(u.uid).first(); return json({ region: regionOut(me), on: await regionalOn(env) }); }
      if (m !== 'POST') return fail(405, 'Not allowed'); const b = await readObj(req);
      if (b.country == null || b.country === '') { await env.DB.prepare('UPDATE profiles SET region_country = NULL, region_state = NULL WHERE uid = ?').bind(u.uid).run(); return json({ ok: true, region: null }); }
      const c = String(b.country).toUpperCase(); if (!countryOk(c)) return fail(400, 'Pick a country from the list.');
      let st = null; if (b.state != null && b.state !== '') { st = String(b.state).toUpperCase(); if (!STATES[c] || !STATES[c][st]) return fail(400, 'Pick a state from the list, or leave it empty.'); }
      const r = await env.DB.prepare('UPDATE profiles SET region_country = ?, region_state = ? WHERE uid = ?').bind(c, st, u.uid).run(); if (!r.meta.changes) return fail(409, 'Pick a username first');
      return json({ ok: true, region: regionOut({ region_country: c, region_state: st }) });
    }
    if (p === '/v1/stream/region') {
      if (m !== 'GET') return fail(405, 'Not allowed'); if (await hit(env, u.uid + ':sregion', 120, 60e3)) return slowDown(json, 30);
      const on = await regionalOn(env), me = await env.DB.prepare('SELECT region_country, region_state FROM profiles WHERE uid = ?').bind(u.uid).first(), region = regionOut(me);
      if (!on) return json({ on: false, region, posts: [], next: null }); if (!region) return json({ on: true, region: null, posts: [], next: null });
      const out = await page(env, u.uid, `p.private = 0 AND x.reply_to IS NULL AND x.uid != ?1 AND p.region_country = ?5 AND (?6 = '' OR p.region_state = ?6) AND ${notMuted(await mutesOn(env), 'x.uid')}`, [me.region_country, me.region_state || ''], url.searchParams.get('cursor'));
      return json({ on: true, region, ...out });
    }
    if (p === '/v1/stream/global' && m === 'GET') {
      if (await hit(env, u.uid + ':sglobal', 240, 60e3)) return slowDown(json, 10);
      const cfg = await globalCfg(env), after = Math.max(0, parseInt(url.searchParams.get('after'), 10) || 0), mu = await muteOf(env, u.uid);
      return json({ ...cfg, messages: cfg.on ? await globalList(env, u.uid, after) : [], me: { muted: mu }, max: GLOBAL.text, now: Date.now() });
    }
    if (p === '/v1/stream/global' && m === 'POST') {
      const me = await env.DB.prepare('SELECT handle FROM profiles WHERE uid = ?').bind(u.uid).first(); if (!me || !me.handle) return fail(409, 'Pick a username first');
      const cfg = await globalCfg(env); if (!cfg.on) return fail(403, 'The Global room is closed right now.');
      const mu = await muteOf(env, u.uid); if (mu) return json({ error: mu.kind === 'ban' ? 'You are banned from the Global room.' : 'You are muted in the Global room for now.', code: mu.kind, until: mu.until }, 403);
      const b = await readObj(req), text = typeof b.text === 'string' ? clean1(b.text) : ''; if (!text) return fail(400, 'Write something first.'); if ([...text].length > GLOBAL.text) return fail(400, 'A message can have up to ' + GLOBAL.text + ' characters.');
      if (await hit(env, u.uid + ':gpost', GLOBAL.perMin, 60e3)) return slowDown(json, 30);
      const adm = ctx.isAdmin && ctx.isAdmin(u), last = await env.DB.prepare('SELECT text, created FROM global_msgs WHERE uid = ? AND removed = 0 ORDER BY created DESC LIMIT 1').bind(u.uid).first(), now = Date.now();
      if (!adm && cfg.slow && last && now - last.created < cfg.slow * 1000) { const s = Math.ceil((cfg.slow * 1000 - (now - last.created)) / 1000); return json({ error: 'Slow mode is on. You can write again in ' + s + ' second' + (s === 1 ? '' : 's') + '.', code: 'slow', retryAfter: s }, 429); }
      if (last && last.text === text && now - last.created < 60e3) return fail(409, 'You just said that.');
      const id = rid(8); await env.DB.prepare('INSERT INTO global_msgs (id, uid, text, created) VALUES (?, ?, ?, ?)').bind(id, u.uid, text, now).run();
      const row = await env.DB.prepare('SELECT g.id, g.uid, g.text, g.created, p.handle, p.name, p.avatar, p.verified FROM global_msgs g JOIN profiles p ON p.uid = g.uid WHERE g.id = ?').bind(id).first();
      return json({ ok: true, message: msgOut(row, u.uid, await veteranBadges(env, [u.uid])) });
    }
    { const gm = p.match(/^\/v1\/stream\/global\/([a-f0-9]{16})$/); if (gm && m === 'DELETE') { const r = await env.DB.prepare('UPDATE global_msgs SET removed = 1 WHERE id = ? AND uid = ?').bind(gm[1], u.uid).run(); if (!r.meta.changes) return fail(404, 'No such message of yours'); return json({ ok: true }); } }
    if (p === '/v1/me/veteran' && m === 'GET') {
      await syncVeterans(env); const v = await env.DB.prepare('SELECT n, post, song_by FROM veterans WHERE uid = ? AND removed = 0').bind(u.uid).first(); if (!v) return json({ veteran: null });
      const songs = (await env.DB.prepare('SELECT id, song FROM posts WHERE uid = ? AND song IS NOT NULL AND reply_to IS NULL ORDER BY created DESC LIMIT 30').bind(u.uid).all()).results.map(r => ({ id: r.id, title: songTitle(r) }));
      return json({ veteran: { n: v.n, post: v.post || null, song_by: v.song_by || null, songs, max: VETERANS_MAX } });
    }
    if (p === '/v1/me/veteran/song' && m === 'POST') {
      const v = await env.DB.prepare('SELECT n, song_by FROM veterans WHERE uid = ? AND removed = 0').bind(u.uid).first(); if (!v) return fail(403, 'Only CMP Veterans pick a song for the playlist.');
      if (v.song_by === 'admin') return fail(409, 'Compass Music Player chose your song. Write to us to change it.');
      const b = await readObj(req); if (b.post === null) { await env.DB.prepare('UPDATE veterans SET post = NULL, song_by = NULL WHERE uid = ?').bind(u.uid).run(); return json({ ok: true, post: null }); }
      if (!idOk(b.post)) return fail(400, 'Pick one of your song posts.'); const x = await env.DB.prepare('SELECT id FROM posts WHERE id = ? AND uid = ? AND song IS NOT NULL AND reply_to IS NULL').bind(b.post, u.uid).first(); if (!x) return fail(404, 'Pick one of your song posts.');
      await env.DB.prepare("UPDATE veterans SET post = ?, song_by = 'artist' WHERE uid = ?").bind(x.id, u.uid).run(); return json({ ok: true, post: x.id });
    }
    return fail(405, 'Not allowed');
  } catch (e) { if (/no such (table|column)/i.test(String(e && e.message))) return json({ error: 'This is not available yet', code: 'stream_not_ready' }, 503); throw e; }
}

/* ---------- admin (src/panel-api.js) ---------- */
export async function stream2Admin(req, env, p, m, body, user, { json, fail }, audit) {
  if (!/^\/v1\/admin\/(stream\/(global|regions)|genres|seasons|veterans)(\/|$)/.test(p)) return null;
  const DB = env.DB, b = body && typeof body === 'object' ? body : {}, by = user.email || user.uid;
  try {
    if (p === '/v1/admin/stream/global' && m === 'GET') {
      const msgs = (await DB.prepare('SELECT g.id, g.text, g.created, g.removed, g.uid, p.handle FROM global_msgs g LEFT JOIN profiles p ON p.uid = g.uid ORDER BY g.created DESC LIMIT 100').all()).results;
      const mutes = (await DB.prepare('SELECT k.uid, k.kind, k.until, k.note, k.at, p.handle FROM global_mutes k LEFT JOIN profiles p ON p.uid = k.uid ORDER BY k.at DESC LIMIT 100').all()).results;
      return json({ settings: { ...(await globalCfg(env)), regional_on: await regionalOn(env), circle_on: (await setting(env, 'foryou_circle', '1')) !== '0', slowMax: GLOBAL.slowMax }, messages: msgs.map(r => ({ id: r.id, uid: r.uid, handle: r.handle || null, text: r.text, created: r.created, removed: !!r.removed })),
        mutes: mutes.map(r => ({ uid: r.uid, handle: r.handle || null, kind: r.kind, until: r.until, note: r.note, at: r.at, active: r.kind === 'ban' || (r.until || 0) > Date.now() })) });
    }
    if (p === '/v1/admin/stream/global/settings' && m === 'POST') {
      const out = {};
      for (const [k, key] of [['on', 'global_on'], ['regional_on', 'regional_on'], ['circle_on', 'foryou_circle']]) if (k in b) { if (typeof b[k] !== 'boolean') return fail(400, k + ' must be true or false'); out[k] = b[k]; await setSetting(env, key, b[k] ? '1' : '0'); }
      if ('slow' in b) { const v = Number(b.slow); if (!Number.isInteger(v) || v < 0 || v > GLOBAL.slowMax) return fail(400, 'Slow mode is 0 to ' + GLOBAL.slowMax + ' seconds.'); out.slow = v; await setSetting(env, 'global_slow', v); }
      if (!Object.keys(out).length) return fail(400, 'Nothing to change'); await audit(env, user, 'stream.global.settings', null, out); return json({ ok: true, ...out });
    }
    if (p === '/v1/admin/stream/global/mute' && m === 'POST') {
      const t = await getProfileByHandle(env, String(b.handle || '').replace(/^@/, '')); if (!t) return fail(404, 'No such profile'); const ban = b.kind === 'ban';
      if (b.kind !== 'ban' && b.kind !== 'mute') return fail(400, 'kind must be mute or ban'); const min = Number(b.minutes); if (!ban && !(Number.isInteger(min) && min >= 1 && min <= 60 * 24 * 90)) return fail(400, 'A mute lasts 1 minute to 90 days.');
      const note = clean1(b.note).slice(0, 200), until = ban ? null : Date.now() + min * 60e3;
      await DB.prepare('INSERT INTO global_mutes (uid, kind, until, note, by, at) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(uid) DO UPDATE SET kind = excluded.kind, until = excluded.until, note = excluded.note, by = excluded.by, at = excluded.at').bind(t.uid, ban ? 'ban' : 'mute', until, note, by, Date.now()).run();
      await audit(env, user, ban ? 'stream.global.ban' : 'stream.global.mute', t.handle, { minutes: ban ? null : min, note }); return json({ ok: true });
    }
    if (p === '/v1/admin/stream/global/unmute' && m === 'POST') {
      const t = await getProfileByHandle(env, String(b.handle || '').replace(/^@/, '')); if (!t) return fail(404, 'No such profile'); await DB.prepare('DELETE FROM global_mutes WHERE uid = ?').bind(t.uid).run(); await audit(env, user, 'stream.global.unmute', t.handle, null); return json({ ok: true });
    }
    { const gm = p.match(/^\/v1\/admin\/stream\/global\/messages\/([a-f0-9]{16})$/); if (gm && m === 'POST') { const r = await DB.prepare('UPDATE global_msgs SET removed = ? WHERE id = ?').bind(b.removed === false ? 0 : 1, gm[1]).run(); if (!r.meta.changes) return fail(404, 'No such message'); await audit(env, user, b.removed === false ? 'stream.global.restore' : 'stream.global.remove', gm[1], null); return json({ ok: true }); } }
    if (p === '/v1/admin/stream/global/clear' && m === 'POST') { const r = await DB.prepare('UPDATE global_msgs SET removed = 1 WHERE removed = 0').run(); await audit(env, user, 'stream.global.clear', null, { removed: r.meta.changes }); return json({ ok: true, removed: r.meta.changes }); }
    if (p === '/v1/admin/stream/regions' && m === 'GET') {
      const rows = (await DB.prepare('SELECT region_country c, region_state s, COUNT(*) n FROM profiles WHERE region_country IS NOT NULL GROUP BY region_country, region_state ORDER BY n DESC LIMIT 100').all()).results;
      return json({ on: await regionalOn(env), regions: rows.map(r => ({ country: r.c, state: r.s || null, name: regionOut({ region_country: r.c, region_state: r.s }).name, people: r.n })) });
    }
    if (p === '/v1/admin/genres' && m === 'GET') { await ensureGenres(env); const rows = (await DB.prepare("SELECT id, slug, genre, members, removed, removed_by FROM communities WHERE kind = 'genre' ORDER BY genre COLLATE NOCASE").all()).results; return json({ genres: await genreList(env), defaults: GENRES, chats: rows.map(r => ({ id: r.id, slug: r.slug, genre: r.genre, members: r.members, removed: !!r.removed, removedBy: r.removed_by })) }); }
    if (p === '/v1/admin/genres' && m === 'POST') {
      if (!Array.isArray(b.genres)) return fail(400, 'Send the genre list'); const l = [...new Set(b.genres.map(x => clean1(x)).filter(Boolean))];
      if (!l.length || l.length > 40) return fail(400, 'Give 1 to 40 genres'); if (l.some(x => [...x].length > 40)) return fail(400, 'A genre name can have up to 40 characters');
      await setSetting(env, 'genres', JSON.stringify(l)); await ensureGenres(env); await audit(env, user, 'stream.genres', null, { genres: l }); return json({ ok: true, genres: l });
    }
    if (p === '/v1/admin/seasons' && m === 'GET') return json({ seasons: await seasons(env), defaults: SEASONS });
    if (p === '/v1/admin/seasons' && m === 'POST') {
      const s = SEASONS.find(x => x.id === b.id); if (!s) return fail(400, 'Unknown season'); const ov = jparse(await setting(env, 'seasons', ''), null) || {}, o = { ...(ov[s.id] || {}) };
      if ('on' in b) { if (typeof b.on !== 'boolean') return fail(400, 'on must be true or false'); o.on = b.on; }
      for (const k of ['from', 'to']) if (k in b) { if (b[k] === null) delete o[k]; else if (!mdOk(b[k])) return fail(400, 'A date is MM-DD, like 12-01'); else o[k] = b[k]; }
      ov[s.id] = o; await setSetting(env, 'seasons', JSON.stringify(ov)); await audit(env, user, 'seasons.edit', s.id, o); return json({ ok: true, seasons: await seasons(env) });
    }
    if (p === '/v1/admin/veterans' && m === 'GET') {
      await syncVeterans(env);
      const rows = (await DB.prepare('SELECT v.uid, v.n, v.at, v.post, v.song_by, v.removed, p.handle, p.name, p.artist, x.song FROM veterans v LEFT JOIN profiles p ON p.uid = v.uid LEFT JOIN posts x ON x.id = v.post ORDER BY v.n').all()).results;
      return json({ max: VETERANS_MAX, veterans: rows.map(r => ({ uid: r.uid, n: r.n, at: r.at, handle: r.handle || null, name: r.artist || r.name || '', post: r.post || null, song: r.post ? songTitle(r) || null : null, songBy: r.song_by || null, removed: !!r.removed })) });
    }
    if (p === '/v1/admin/veterans' && m === 'POST') { // give a place to an artist profile that is not a Veteran yet
      const t = await getProfileByHandle(env, String(b.handle || '').replace(/^@/, '')); if (!t || !t.artist_on) return fail(404, 'No such artist profile');
      if ((await DB.prepare('SELECT COUNT(*) n FROM veterans WHERE removed = 0').first()).n >= VETERANS_MAX) return fail(409, 'All ' + VETERANS_MAX + ' places are taken. Take one away first.');
      if (await DB.prepare('SELECT 1 x FROM veterans WHERE uid = ?').bind(t.uid).first()) return fail(409, 'That artist already has a place (or had one taken away: put it back instead).');
      await DB.prepare('INSERT INTO veterans (uid, n, at, by) VALUES (?1, (SELECT COALESCE(MAX(n), 0) + 1 FROM veterans), ?2, ?3)').bind(t.uid, Date.now(), by).run(); await audit(env, user, 'veteran.add', t.handle, null); return json({ ok: true });
    }
    { const vm = p.match(/^\/v1\/admin\/veterans\/([A-Za-z0-9_-]{1,128})$/); if (vm && m === 'POST') {
      const v = await DB.prepare('SELECT uid, removed FROM veterans WHERE uid = ?').bind(vm[1]).first(); if (!v) return fail(404, 'No such Veteran'); const set = [], args = [], did = {};
      if ('removed' in b) { if (typeof b.removed !== 'boolean') return fail(400, 'removed must be true or false'); if (!b.removed && v.removed && (await DB.prepare('SELECT COUNT(*) n FROM veterans WHERE removed = 0').first()).n >= VETERANS_MAX) return fail(409, 'All ' + VETERANS_MAX + ' places are taken.'); set.push('removed = ?'); args.push(b.removed ? 1 : 0); did.removed = b.removed; }
      if ('post' in b) { if (b.post === null) { set.push('post = NULL', 'song_by = NULL'); did.post = null; } else { if (!idOk(b.post)) return fail(400, 'Give the song post id'); const x = await DB.prepare('SELECT id FROM posts WHERE id = ? AND uid = ? AND song IS NOT NULL').bind(b.post, v.uid).first(); if (!x) return fail(404, 'That is not a song post of this artist'); set.push('post = ?', "song_by = 'admin'"); args.push(x.id); did.post = x.id; } }
      if (!set.length) return fail(400, 'Nothing to change'); await DB.prepare(`UPDATE veterans SET ${set.join(', ')}, by = ? WHERE uid = ?`).bind(...args, by, v.uid).run(); await audit(env, user, 'veteran.edit', v.uid, did); return json({ ok: true }); } }
    { const sm = p.match(/^\/v1\/admin\/veterans\/([A-Za-z0-9_-]{1,128})\/songs$/); if (sm && m === 'GET') { const rows = (await DB.prepare('SELECT id, song, created FROM posts WHERE uid = ? AND song IS NOT NULL AND reply_to IS NULL ORDER BY created DESC LIMIT 50').bind(sm[1]).all()).results; return json({ songs: rows.map(r => ({ id: r.id, title: songTitle(r), created: r.created })) }); } }
  } catch (e) { if (/no such (table|column)/i.test(String(e && e.message))) return fail(500, 'Apply migration 038 (migrations-038-ideas.sql)'); throw e; }
  return null;
}
