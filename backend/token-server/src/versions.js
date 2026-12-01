// Song versions: replacing songs after release (migration 041). Every replacement is kept as a version of that song, never overwritten.
//
// Storage: the newest live version is the song's normal file (releases/<release>/<name>, what the Store, streams and downloads read). Every version, the original
// included, also has its own file at releases/<release>/versions/<id>/<file>. The original is saved the first time a song is replaced.
//
// Who keeps what:
//   paid release: every owner keeps every version (the author cannot take any away; only Compass can take one down).
//   free release: the author chooses per replacement ("keep_older"). Off: listeners get the new version and the versions before it are gone for them.
//
//   GET  /v1/me/versions                              the songs of my digital albums that have versions: versions I can use, the one that plays, new/notify flags
//   POST /v1/me/versions/pick {release, song, version}    choose a version (version null or the newest = follow the newest); clears the "New version available" tag
//   POST /v1/me/versions/seen {release, song}          the song was played: clears the tag
//   POST /v1/me/versions/notified {items: [{release, song}]}   the "has a new version" notification was shown
//   GET  /v1/admin/releases/:id/versions               every version of every replaced song, taken-down ones too, and how many listeners were told   (admin)
//   POST /v1/admin/versions/:id/takedown {note?} | /restore                                                                                   (admin)
// The artist's own routes (replace, list) are in src/partner.js.

export const MAX_VERSIONS = 50;
const VID = /^v[a-z2-9]{10}$/;
const rand = n => [...crypto.getRandomValues(new Uint8Array(n))].map(b => 'abcdefghjkmnpqrstuvwxyz23456789'[b % 31]).join('');
export const newVid = () => 'v' + rand(10);
export const validVid = v => VID.test(String(v || ''));
export const NEED = 'Apply migration 041 first (migrations-041-song-versions.sql)';
export const has041 = async env => { try { await env.DB.prepare('SELECT id FROM song_versions LIMIT 1').first(); await env.DB.prepare('SELECT keep_older FROM releases LIMIT 1').first(); return true; } catch (e) { return false; } };
export const vkey = (release, v) => `releases/${release}/versions/${v.id}/${v.file}`;
export const songTitle = n => String(n || '').replace(/\.[^.]+$/, '').replace(/^\d+\s*[-.]?\s*/, '');
const audit = async (env, user, action, target, detail) => { try { await env.DB.prepare('INSERT INTO admin_audit (at, uid, email, action, target, detail) VALUES (?, ?, ?, ?, ?, ?)').bind(Date.now(), user.uid, user.email || null, action, target || null, detail ? JSON.stringify(detail).slice(0, 2000) : null).run(); } catch (e) { } };

/* the versions a listener can use: not taken down; on a free release, only those from the latest "do not keep older versions" replacement on. A paid release shows all. */
export function visibleTo(rows, free) {
  const live = rows.filter(r => !r.down_at).sort((a, b) => a.n - b.n); if (!live.length || !free) return live;
  let cut = 0; for (const r of live) if (!r.keep_older) cut = Math.max(cut, r.n); return live.filter(r => r.n >= cut);
}
export const versionsOf = async (env, release, song) => (await env.DB.prepare('SELECT * FROM song_versions WHERE release = ? AND song = ? ORDER BY n').bind(release, song).all()).results;
const pub = v => ({ id: v.id, n: v.n, at: v.at, note: v.note || '' });

/* make the song's normal file the newest live version (after a replacement, a take-down or a restore) */
export async function syncMain(env, release, song) {
  const live = (await versionsOf(env, release, song)).filter(r => !r.down_at); if (!live.length) return false;
  const top = live[live.length - 1], o = await env.FILES.get(vkey(release, top)); if (!o) return false;
  await env.FILES.put(`releases/${release}/${song}`, o.body, { httpMetadata: o.httpMetadata }); return true;
}

/* the new file is already at releases/<id>/versions/<vid>/<name>; this records it as the next version, saving the original first when this is the first replacement */
export async function commitReplace(env, user, rel, name, vid, { note, keepOlder }) {
  const DB = env.DB, rows = await versionsOf(env, rel.id, name), staged = `releases/${rel.id}/versions/${vid}/${name}`, head = await env.FILES.head(staged);
  if (!head) return { error: 'The new song did not arrive. Send it again.', status: 400 };
  if (rows.length >= MAX_VERSIONS) { await env.FILES.delete(staged); return { error: `A song keeps up to ${MAX_VERSIONS} versions`, status: 409 }; }
  if (await DB.prepare('SELECT 1 FROM song_versions WHERE id = ?').bind(vid).first()) return { error: 'That upload was already used', status: 409 };
  const now = Date.now(), st = [];
  if (!rows.length) { // the original: copied aside before anything changes
    const cur = await env.FILES.get(`releases/${rel.id}/${name}`); if (!cur) { await env.FILES.delete(staged); return { error: 'No such song', status: 404 }; }
    const ov = newVid(); await env.FILES.put(`releases/${rel.id}/versions/${ov}/${name}`, cur.body, { httpMetadata: cur.httpMetadata });
    st.push(DB.prepare('INSERT INTO song_versions (id, release, song, file, n, at, note, keep_older, size, by) VALUES (?, ?, ?, ?, 1, ?, ?, 1, ?, ?)').bind(ov, rel.id, name, name, cur.uploaded ? +new Date(cur.uploaded) : rel.created || now, 'Original', cur.size, null));
  }
  const n = rows.length ? Math.max(...rows.map(r => r.n)) + 1 : 2, keep = rel.free ? (keepOlder ? 1 : 0) : 1;
  st.push(DB.prepare('INSERT INTO song_versions (id, release, song, file, n, at, note, keep_older, size, by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').bind(vid, rel.id, name, name, n, now, note || '', keep, head.size, user.uid));
  await DB.batch(st); await syncMain(env, rel.id, name); await DB.prepare('UPDATE releases SET updated = ? WHERE id = ?').bind(now, rel.id).run();
  await audit(env, user, 'song-replace', rel.id, { song: name, version: vid, n, keepOlder: !!keep, note: note || '' });
  return { ok: true, version: { id: vid, n, at: now, note: note || '', keepOlder: !!keep } };
}

/* a song was renamed or removed: its versions follow */
export async function renameSong(env, release, from, to) { try { await env.DB.batch([env.DB.prepare('UPDATE song_versions SET song = ? WHERE release = ? AND song = ?').bind(to, release, from), env.DB.prepare('UPDATE song_version_user SET song = ? WHERE release = ? AND song = ?').bind(to, release, from)]); } catch (e) { } }
export async function dropSong(env, release, song) {
  try { const rows = await versionsOf(env, release, song); if (rows.length && env.FILES) await env.FILES.delete(rows.map(r => vkey(release, r)));
    await env.DB.batch([env.DB.prepare('DELETE FROM song_versions WHERE release = ? AND song = ?').bind(release, song), env.DB.prepare('DELETE FROM song_version_user WHERE release = ? AND song = ?').bind(release, song)]); } catch (e) { } }
export async function hasVersions(env, release, song) { try { return !!(await env.DB.prepare('SELECT 1 FROM song_versions WHERE release = ? AND song = ?').bind(release, song).first()); } catch (e) { return false; } }

/* the creator's (or admin's) view of one release */
export async function releaseVersions(env, release, admin) {
  const rows = (await env.DB.prepare('SELECT * FROM song_versions WHERE release = ? ORDER BY song, n').bind(release).all()).results, by = new Map();
  let told = []; if (admin) told = (await env.DB.prepare('SELECT song, notified_n FROM song_version_user WHERE release = ? AND notified_n > 0').bind(release).all()).results;
  for (const r of rows) { if (!by.has(r.song)) by.set(r.song, []); by.get(r.song).push(r); }
  return [...by.entries()].map(([song, vs]) => ({ song, title: songTitle(song), versions: vs.map(v => ({ ...pub(v), keepOlder: !!v.keep_older, size: v.size || 0, down: v.down_at ? { at: v.down_at, by: v.down_by || null, note: v.down_note || '' } : null, ...(admin ? { by: v.by || null, notified: told.filter(t => t.song === song && t.notified_n >= v.n).length } : {}) })) }));
}

/* what one listener sees: for each song with versions on an album they own */
async function userItems(env, uid) {
  const rows = (await env.DB.prepare('SELECT v.*, r.free AS rfree, r.title AS rtitle, r.artist AS rartist, t.minted AS minted FROM song_versions v JOIN tokens t ON t.release = v.release AND t.owner = ? AND t.redeemed IS NOT NULL JOIN releases r ON r.id = v.release ORDER BY v.release, v.song, v.n').bind(uid).all()).results;
  const mine = new Map((await env.DB.prepare('SELECT * FROM song_version_user WHERE uid = ?').bind(uid).all()).results.map(u => [u.release + '\n' + u.song, u])), by = new Map();
  for (const r of rows) { const k = r.release + '\n' + r.song; if (!by.has(k)) by.set(k, []); by.get(k).push(r); }
  const items = [];
  for (const [k, all] of by) {
    const vis = visibleTo(all, !!all[0].rfree); if (!vis.length) continue; const top = vis[vis.length - 1], u = mine.get(k) || {}, picked = vis.find(v => v.id === u.pick), cur = picked || top;
    const isNew = top.n > 1 && top.at > all[0].minted && (u.seen_n || 0) < top.n;
    items.push({ release: all[0].release, releaseTitle: all[0].rtitle, artist: all[0].rartist, song: all[0].song, title: songTitle(all[0].song), versions: vis.map(pub), newest: top.id, current: cur.id, picked: !!picked, isNew, notify: isNew && (u.notified_n || 0) < top.n });
  }
  return items;
}
/* the versions a listener hears for each song, for stream links: { song name: version row } when that is not the newest */
export async function servedVersions(env, release, uid) {
  try {
    const all = (await env.DB.prepare('SELECT v.*, r.free AS rfree FROM song_versions v JOIN releases r ON r.id = v.release WHERE v.release = ? ORDER BY v.song, v.n').bind(release).all()).results; if (!all.length) return { rows: {}, ids: {} };
    const picks = new Map((await env.DB.prepare('SELECT song, pick FROM song_version_user WHERE uid = ? AND release = ?').bind(uid, release).all()).results.map(u => [u.song, u.pick])), by = new Map(), rows = {}, ids = {};
    for (const r of all) { if (!by.has(r.song)) by.set(r.song, []); by.get(r.song).push(r); }
    for (const [song, vs] of by) { const vis = visibleTo(vs, !!vs[0].rfree); if (!vis.length) continue; const top = vis[vis.length - 1], v = vis.find(x => x.id === picks.get(song)) || top; ids[song] = v.id; if (v !== top) rows[song] = v; }
    return { rows, ids };
  } catch (e) { return { rows: {}, ids: {} }; }
}
/* may this person download this version of the song they own? */
export async function versionFor(env, release, name, vid, uid) {
  try { if (!validVid(vid)) return null; const all = await versionsOf(env, release, name), rel = await env.DB.prepare('SELECT free FROM releases WHERE id = ?').bind(release).first(); if (!rel) return null; return visibleTo(all, !!rel.free).find(v => v.id === vid) || null; } catch (e) { return null; }
}

export async function versionsRoute(req, env, user, p, m, body, { json, fail, isAdmin, sealedFail }) {
  if (!p.startsWith('/v1/me/versions') && !/^\/v1\/admin\/(releases\/[^/]+\/versions|versions\/)/.test(p)) return null;
  if (!(await has041(env))) return fail(500, NEED);
  const DB = env.DB;
  if (p === '/v1/me/versions' && m === 'GET') return json({ items: await userItems(env, user.uid) });
  if (p === '/v1/me/versions/pick' && m === 'POST') {
    const release = String(body.release || ''), song = String(body.song || ''), own = await DB.prepare('SELECT redeemed FROM tokens WHERE owner = ? AND release = ?').bind(user.uid, release).first(); if (!own) return fail(403, "You don't own this album"); if (own.redeemed == null) return sealedFail();
    const rel = await DB.prepare('SELECT free FROM releases WHERE id = ?').bind(release).first(), vis = visibleTo(await versionsOf(env, release, song), !!(rel && rel.free)); if (!vis.length) return fail(404, 'That song has no other versions');
    const top = vis[vis.length - 1], want = body.version == null || body.version === '' ? top : vis.find(v => v.id === String(body.version)); if (!want) return fail(404, 'That version is not available');
    await DB.prepare('INSERT INTO song_version_user (uid, release, song, pick, seen_n, notified_n, at) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT(uid, release, song) DO UPDATE SET pick = excluded.pick, seen_n = MAX(seen_n, excluded.seen_n), notified_n = MAX(notified_n, excluded.notified_n), at = excluded.at')
      .bind(user.uid, release, song, want === top ? null : want.id, top.n, top.n, Date.now()).run();
    return json({ ok: true, item: (await userItems(env, user.uid)).find(i => i.release === release && i.song === song) || null });
  }
  if (p === '/v1/me/versions/seen' && m === 'POST') {
    const release = String(body.release || ''), song = String(body.song || ''), own = await DB.prepare('SELECT redeemed FROM tokens WHERE owner = ? AND release = ?').bind(user.uid, release).first(); if (!own) return fail(403, "You don't own this album"); if (own.redeemed == null) return sealedFail();
    const rel = await DB.prepare('SELECT free FROM releases WHERE id = ?').bind(release).first(), vis = visibleTo(await versionsOf(env, release, song), !!(rel && rel.free)); if (!vis.length) return json({ ok: true });
    const n = vis[vis.length - 1].n;
    await DB.prepare('INSERT INTO song_version_user (uid, release, song, pick, seen_n, notified_n, at) VALUES (?, ?, ?, NULL, ?, ?, ?) ON CONFLICT(uid, release, song) DO UPDATE SET seen_n = MAX(seen_n, excluded.seen_n), notified_n = MAX(notified_n, excluded.notified_n), at = excluded.at').bind(user.uid, release, song, n, n, Date.now()).run();
    return json({ ok: true });
  }
  if (p === '/v1/me/versions/notified' && m === 'POST') {
    const items = (await userItems(env, user.uid)), want = Array.isArray(body.items) ? body.items.slice(0, 200) : [], st = [];
    for (const w of want) { const it = items.find(i => i.release === String(w.release) && i.song === String(w.song)); if (!it) continue; const top = it.versions[it.versions.length - 1].n;
      st.push(DB.prepare('INSERT INTO song_version_user (uid, release, song, pick, seen_n, notified_n, at) VALUES (?, ?, ?, NULL, 0, ?, ?) ON CONFLICT(uid, release, song) DO UPDATE SET notified_n = MAX(notified_n, excluded.notified_n), at = excluded.at').bind(user.uid, it.release, it.song, top, Date.now())); }
    if (st.length) await DB.batch(st); return json({ ok: true, count: st.length });
  }
  /* ---------- admin ---------- */
  if (!isAdmin(user)) return fail(403, 'Admins only');
  { const mm = p.match(/^\/v1\/admin\/releases\/([^/]+)\/versions$/); if (mm && m === 'GET') { let id; try { id = decodeURIComponent(mm[1]); } catch (e) { return fail(400, 'Bad address'); }
    if (!(await DB.prepare('SELECT 1 FROM releases WHERE id = ?').bind(id).first())) return fail(404, 'No such release'); return json({ songs: await releaseVersions(env, id, true) }); } }
  { const mm = p.match(/^\/v1\/admin\/versions\/(v[a-z2-9]{10})\/(takedown|restore)$/); if (mm && m === 'POST') {
    const v = await DB.prepare('SELECT * FROM song_versions WHERE id = ?').bind(mm[1]).first(); if (!v) return fail(404, 'No such version');
    if (mm[2] === 'takedown') {
      if (v.down_at) return json({ ok: true }); const live = (await versionsOf(env, v.release, v.song)).filter(r => !r.down_at); if (live.length < 2) return fail(409, 'This is the only version left. Remove the song from the release instead.');
      const note = String(body.note || '').replace(/\s+/g, ' ').trim().slice(0, 200);
      await DB.prepare('UPDATE song_versions SET down_at = ?, down_by = ?, down_note = ? WHERE id = ?').bind(Date.now(), user.email || user.uid, note, v.id).run();
    } else { if (!v.down_at) return json({ ok: true }); await DB.prepare('UPDATE song_versions SET down_at = NULL, down_by = NULL, down_note = NULL WHERE id = ?').bind(v.id).run(); }
    await syncMain(env, v.release, v.song); await DB.prepare('UPDATE releases SET updated = ? WHERE id = ?').bind(Date.now(), v.release).run(); await audit(env, user, 'song-version-' + mm[2], v.release, { song: v.song, version: v.id, n: v.n, note: String(body.note || '').slice(0, 200) });
    return json({ ok: true, songs: await releaseVersions(env, v.release, true) }); } }
  return fail(404, 'Not found');
}
