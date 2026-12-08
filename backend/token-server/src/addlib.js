// Add to library (bh-addlib): when a share link allows it (allow_add, migration 019), a signed-in visitor copies its songs into
// their own Compass Music Player library.
//   GET  /v1/shares/:id/add                      what can be added and the visitor's projects (for "Add to a project")
//   POST /v1/shares/:id/add {mode, colId?, cuts?, n?}
//        mode 'single'  a new project of type Single with the song and the link's cover (one song)
//             'project' into the visitor's project colId: its tracklist (first disc), or with cuts: true its undesignated drawer
//             'songs'   into Songs only (undesignated: no project)
//             'album'   the whole link as a new project (project and selection links): every song, in order, and the cover
//        as: 'album' | 'project' (mode 'album' only): where the copy lands, Albums or Projects; default: Albums when the link shares an album
//        n: the song numbers on the link to add (default: all of them)
//             'folder'  (folder links only, bh-albfold) every project of the folder link as its own copy, inside a new folder of the same
//                       name in the visitor's library. An album folder link (album: 1) gives local albums in an album folder; a project
//                       folder link gives projects in a project folder. Store albums in an album folder are never copied: the result
//                       lists them as Store links (store: [{title, artist, rel, url}]).
// Files are copied in R2 from the sharer's cloud to the visitor's (original, its MP3 streaming copy s:<key>, the cover, and a DAW
// project file the sharer uploaded as daw:<song id>-<i>) and counted against the visitor's storage first (take), so a full cloud
// is refused before anything is copied. The songs' details (title, artist, tempo, key, status, credits, lyrics, Launcher/DAW link
// names, never paths) come from the sharer's cloud library list. Then edits go into the visitor's edit log (newProject, setCover,
// importTrack), which their desktop applies on its next sync and the web app shows at once; a library kept by the web itself
// (no computer yet, by: 'web') gets them applied straight into its list. Each imported song remembers where it came from (from).
// Share as project (bh-sharemode): 'album' from a project link is a full, independent duplicate: the songs in the link's order, its
// discs (addDisc / renameDisc / moveTrackDisc), every cover of the project (addCover, setCover), its logo (setLogo) and its details
// (type, colours, description, credits fields: setProjectMeta). Every file is copied into the visitor's own cloud, so nothing the
// sharer later changes or deletes reaches the copy, and nothing the visitor does reaches the sharer. A live album (mode 'live') is
// never copied: it is followed (src/follow.js).
// The same add (share, songs, visitor, target) twice gives the first result back (share_adds); 20 adds an hour per account.
import { account, limitOf, canUpload, take, giveBack, appendEdits, countList, DECK_OPS, deckApply } from './cloud.js';
import { hit } from './limits.js';

const hex = async s => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map(b => b.toString(16).padStart(2, '0')).join('');
const IDV = /^[A-Za-z0-9_-]{1,40}$/, MODES = ['single', 'project', 'songs', 'album', 'folder'];
const mb = n => n >= 1e9 ? (n / 1e9).toFixed(2) + ' GB' : (Math.max(0.1, n / 1e6)).toFixed(1) + ' MB';
const base = name => String(name || '').split(/[\\/]/).pop().slice(0, 120);
async function readJson(env, key) { const o = await env.FILES.get(key); if (!o) return null; try { return JSON.parse(await o.text()); } catch (e) { return null; } }

/* the visitor's projects as the web app would show them: the cloud list plus edits not applied yet */
async function visitorLib(env, uid) {
  const L = await readJson(env, `users/${uid}/library.json`) || { empty: true }, ed = (L.empty || L.by === 'web') ? null : await readJson(env, `users/${uid}/edits.json`);
  const cols = (Array.isArray(L.cols) ? L.cols : []).filter(c => c && typeof c.id === 'string').map(c => ({ ...c }));
  for (const o of (ed && ed.ops) || []) { if (o.op === 'newProject' && o.col && !cols.some(c => c.id === o.col.id)) cols.push({ ...o.col, tracks: [] }); else if (o.op === 'deleteProject') { const i = cols.findIndex(c => c.id === o.colId); if (i >= 0) cols.splice(i, 1); } else if (o.op === 'renameProject') { const c = cols.find(x => x.id === o.colId); if (c) c.name = o.name; } }
  return { L, cols, web: !!(L.empty || L.by === 'web') };
}
const editable = c => c && c.type !== 'folder' && !c.mine && !c.archived && !c.example && !c.cdOnly && !c.verified && !c.digital;

/* a library the web keeps itself (no computer has saved one): apply the edits here, the same way the web app does */
function applyToLib(L, ops) {
  L.cols = Array.isArray(L.cols) ? L.cols : []; L.tracks = Array.isArray(L.tracks) ? L.tracks : [];
  for (const o of ops) { const c = o.colId ? L.cols.find(x => x.id === o.colId) : null;
    if (o.op === 'newProject' && !L.cols.some(x => x.id === o.col.id)) L.cols.push({ ...o.col, tracks: [], covers: [], cover: null, inCloud: true, vis: 'private' });
    else if ((o.op === 'setCover' || o.op === 'addCover') && c) { c.covers = c.covers || []; if (!c.covers.some(x => x.id === o.coverId)) c.covers.push({ id: o.coverId, added: Date.now() }); if (o.op === 'setCover') c.cover = o.coverId; }
    else if (o.op === 'setLogo' && c) c.logo = 'logo:' + o.logoId; /* bh-sharemode: the rest of a full copy, the same way the web app applies them */
    else if (o.op === 'setProjectMeta' && c) { if (o.fields.desc) c.desc = o.fields.desc; if (o.fields.meta) c.meta = { ...(c.meta || {}), ...o.fields.meta }; }
    else if (o.op === 'addDisc' && c) { if (!Array.isArray(c.discs) || !c.discs.length) c.discs = [{ id: o.firstId, name: '' }]; if (!c.discs.some(d => d.id === o.discId)) c.discs.push({ id: o.discId, name: o.name || '' }); c.discOf = c.discOf || {}; }
    else if (o.op === 'renameDisc' && c) { const d = (c.discs || []).find(x => x.id === o.discId); if (d) d.name = o.name; }
    else if (o.op === 'moveTrackDisc' && c && (c.discs || []).some(d => d.id === o.discId)) { c.discOf = c.discOf || {}; c.discOf[o.trackId] = o.discId; }
    else if (o.op === 'newFolder' && !L.cols.some(x => x.id === o.col.id)) L.cols.push({ ...o.col, type: 'folder', kids: [], tracks: [], covers: [], cover: null, artists: [], mine: !!o.col.mine, vis: 'private' }); /* bh-albfold */
    else if (o.op === 'moveIntoFolder') { const k = L.cols.find(x => x.id === o.colId), f = L.cols.find(x => x.id === o.folderId); if (k && f && f.type === 'folder' && k !== f) { const p = k.parent && L.cols.find(x => x.id === k.parent); if (p) p.kids = (p.kids || []).filter(x => x !== k.id); f.kids = (f.kids || []).filter(x => x !== k.id).concat([k.id]); k.parent = f.id; } }
    else if (o.op === 'setFolderIcon') { const f = L.cols.find(x => x.id === o.folderId); if (f && f.type === 'folder' && o.icon) f.icon = { ...o.icon }; }
    else if (DECK_OPS.includes(o.op)) deckApply(c, o, !o.trackId || L.tracks.some(x => x.id === o.trackId)); /* the folder deck */
    else if (o.op === 'importTrack') { if (!L.tracks.some(x => x.id === o.track.id)) L.tracks.push({ status: 'demo', versions: [], ...o.track }); if (c) { if (o.cuts) { c.cuts = c.cuts || []; if (!c.cuts.includes(o.track.id) && !(c.tracks || []).includes(o.track.id)) c.cuts.push(o.track.id); } else { c.tracks = c.tracks || []; if (!c.tracks.includes(o.track.id)) c.tracks.push(o.track.id); } } } }
  return L;
}

export async function addRoute(req, env, s, user, items, { json, fail }) {
  const m = req.method;
  if (s.disabled) return fail(410, 'This link is off');
  if (s.kind === 'project' && s.mode === 'live') return fail(403, 'This is a live album: follow it to listen in your library. Only the owner can change it, so it can\u2019t be copied.');
  if (!s.allow_add) return fail(403, "The owner of this link does not allow adding it to a library");
  if (s.uid === user.uid) return fail(400, 'This is your link. It is already in your library.');
  if (!items.length) return fail(400, 'Nothing to add');
  const V = await visitorLib(env, user.uid);
  if (m === 'GET') return json({ kind: s.kind, title: s.title, artist: s.artist || '', count: items.length, ...(s.album ? { album: true } : {}), ...(s.kind === 'folder' ? { folder: folderInfo(s, items, new URL(req.url).origin) } : {}), projects: V.cols.filter(editable).map(c => ({ id: c.id, name: c.name || 'Untitled project', type: c.type || 'album', songs: (c.tracks || []).length, discs: (c.discs || []).length })) });
  if (m !== 'POST') return fail(405, 'Not allowed');
  const body = await req.json().catch(() => ({})) || {}, mode = body.mode;
  if (!MODES.includes(mode)) return fail(400, 'Specify how to add it: as a single, to a project or to Songs');
  let pick = items.map((x, i) => i); if (Array.isArray(body.n)) { pick = [...new Set(body.n.filter(i => Number.isInteger(i) && i >= 0 && i < items.length))]; if (!pick.length) return fail(400, 'Select songs from this link'); }
  if (mode === 'single' && pick.length !== 1) return fail(400, 'A single is one song: pick one');
  if (mode === 'folder' && s.kind !== 'folder') return fail(400, 'Only a folder link can be added as a folder');
  if (mode === 'album' && s.kind === 'track') return fail(400, 'This link is one song: add it as a single');
  let target = null; if (mode === 'project') { if (!IDV.test(body.colId || '')) return fail(400, 'Pick one of your projects'); target = V.cols.find(c => c.id === body.colId); if (!target) return fail(404, "That project isn't in your library"); if (!editable(target)) return fail(400, "Songs can't be added to that project"); }
  const cuts = mode === 'project' && !!body.cuts;
  const k = await hex(['add', s.id, pick.map(i => items[i].id + ':' + items[i].key).join(','), user.uid, mode, target ? target.id : '', cuts ? 'cuts' : '', mode === 'album' && (body.as === 'album' || body.as === 'project') ? body.as : ''].join('|'));
  const done = await env.DB.prepare('SELECT result FROM share_adds WHERE k = ?').bind(k).first(); if (done) return json({ ...JSON.parse(done.result), already: true });
  if (await hit(env, user.uid + ':addlib', 20, 3600e3)) return json({ error: 'You’ve added a lot in the last hour. Try again later.', retryAfter: 600 }, 429);
  const a = await account(env, user.uid); if (!canUpload(a, env)) return fail(402, a.plan === 'trial' ? 'Your free cloud week has ended. Choose a plan to add songs.' : 'Your cloud plan has ended. Choose a plan to add songs.');
  if (mode === 'folder') return addFolder(req, env, s, user, items, V, a, k, { json, fail });
  /* the sharer's details for each song: their cloud library list */
  const OL = await readJson(env, `users/${s.uid}/library.json`) || {}, OT = new Map((Array.isArray(OL.tracks) ? OL.tracks : []).filter(t => t && t.id).map(t => [t.id, t]));
  const OC = (Array.isArray(OL.cols) ? OL.cols : []).find(c => c && c.id === s.ref);
  const nid = async what => 'a' + (await hex(k + '|' + what)).slice(0, 15);
  const src = `users/${s.uid}/files/`, dst = `users/${user.uid}/files/`, copies = [], tracks = [];
  for (const i of pick) { const it = items[i], t = OT.get(it.id) || {}, id = await nid('t' + i);
    copies.push([it.key, id], ['s:' + it.key, 's:' + id]);
    const links = Array.isArray(t.links) ? t.links : [], daw = links.map((L, j) => ({ name: base(L.path) || 'project', app: L.daw, role: L.role, file: 'daw:' + id + '-' + j, srcKey: 'daw:' + it.id + '-' + j }));
    daw.forEach(d => copies.push([d.srcKey, d.file]));
    tracks.push({ i, it, t, id, daw }); }
  const full = mode === 'album' && s.kind === 'project'; /* bh-sharemode: the whole project, as its own copy */
  let coverId = s.cover_key ? await nid('cover') : null; const covers = [], OP = full && OC ? OC : null;
  if (full && OP && Array.isArray(OP.covers)) { for (const [j, cv] of OP.covers.slice(0, 30).entries()) { if (!cv || !IDV.test(cv.id || '')) continue; const nidc = 'art:' + cv.id === s.cover_key ? coverId : await nid('cv' + j); covers.push({ from: 'art:' + cv.id, id: nidc, main: OP.cover === cv.id }); } }
  if (coverId && !covers.some(c => c.id === coverId)) covers.push({ from: s.cover_key, id: coverId, main: true });
  if (covers.length && !covers.some(c => c.main)) covers[covers.length - 1].main = true; if (covers.length) coverId = covers.find(c => c.main).id;
  if (mode !== 'songs' && mode !== 'project') (full ? covers : coverId ? [{ from: s.cover_key, id: coverId }] : []).forEach(c => copies.push([c.from, 'art:' + c.id]));
  const logoId = full && s.logo_key && /^logo:/.test(s.logo_key) ? await nid('logo') : null; if (logoId) copies.push([s.logo_key, 'logo:' + logoId]);
  /* measure: what's there to copy, and what isn't copied already (asking again after a part-done add) */
  const heads = await Promise.all(copies.map(([f]) => env.FILES.head(src + f))), there = await Promise.all(copies.map(([, t]) => env.FILES.head(dst + t)));
  if (!heads[0] && tracks.length) return fail(404, 'This song is no longer in the cloud');
  const todo = copies.map((c, j) => ({ c, h: heads[j] })).filter((x, j) => x.h && !there[j]), need = todo.reduce((n, x) => n + x.h.size, 0);
  const lim = limitOf(a); if (!(await take(env, user.uid, need, lim))) return fail(413, `Not enough room in your cloud: this needs ${mb(need)} and you have ${mb(Math.max(0, lim - a.bytes))} free.`);
  let moved = 0; try { for (const x of todo) { const o = await env.FILES.get(src + x.c[0]); if (!o) continue; await env.FILES.put(dst + x.c[1], o.body, { httpMetadata: o.httpMetadata }); moved += x.h.size; } }
  catch (e) { await giveBack(env, user.uid, need - moved); return fail(503, "Couldn't copy the files. Try again."); }
  if (need > moved) await giveBack(env, user.uid, need - moved); // a file that went missing while copying
  const okDaw = new Set(copies.filter((c, j) => heads[j] && /^daw:/.test(c[1])).map(c => c[1]));
  /* the edits */
  const now = Date.now(), ops = [], opid = async w => 'imp' + (await hex(k + '|op|' + w)).slice(0, 20);
  let colId = target ? target.id : null;
  if (mode === 'single' || mode === 'album') { colId = await nid('col'); const one = tracks[0], artist = mode === 'single' ? (one.t.artist || s.artist || '') : (s.artist || '');
    ops.push({ id: await opid('col'), op: 'newProject', col: { id: colId, name: mode === 'single' ? (one.t.title || one.it.title) : (s.title || (OC && OC.name) || 'Untitled project'), type: mode === 'single' ? 'single' : (OC && ['album', 'ep', 'mixtape'].includes(OC.type) ? OC.type : 'album'), artists: full && OC && Array.isArray(OC.artists) && OC.artists.length ? OC.artists.filter(a => typeof a === 'string').slice(0, 10) : artist ? [artist] : [], created: now, ...(full && (body.as === 'album' || (body.as !== 'project' && s.album)) ? { mine: true } : {}), ...(full && OC && OC.h1 != null ? { h1: OC.h1, h2: OC.h2 } : {}) } });
    if (full) { const okArt = new Set(copies.filter((c, j) => heads[j] && /^art:/.test(c[1])).map(c => c[1].slice(4)));
      for (const c of covers) if (okArt.has(c.id)) ops.push({ id: await opid('cv:' + c.id), op: c.main ? 'setCover' : 'addCover', colId, coverId: c.id });
      if (logoId && copies.some((c, j) => heads[j] && c[1] === 'logo:' + logoId)) ops.push({ id: await opid('logo'), op: 'setLogo', colId, logoId });
      const f = {}; if (OP && typeof OP.desc === 'string' && OP.desc) f.desc = OP.desc; if (OP && OP.meta && typeof OP.meta === 'object') f.meta = OP.meta; if (Object.keys(f).length) ops.push({ id: await opid('meta'), op: 'setProjectMeta', colId, fields: f }); }
    else if (coverId) ops.push({ id: await opid('cover'), op: 'setCover', colId, coverId }); }
  for (const x of tracks) { const t = x.t, it = x.it, ver = (t.versions || []).find(v => v.id === it.key);
    ops.push({ id: await opid('t' + x.i), op: 'importTrack', ...(colId ? { colId } : {}), ...(cuts ? { cuts: true } : {}),
      track: { id: x.id, title: it.title || t.title, artist: t.artist || s.artist || '', ext: (ver && ver.ext) || it.ext || t.ext || 'mp3', dur: it.dur || t.dur || 0, size: heads[copies.findIndex(c => c[1] === x.id)] ? heads[copies.findIndex(c => c[1] === x.id)].size : 0, added: now,
        bpm: t.bpm, key: t.key, status: t.status, lyrics: t.lyrics, features: t.features, credits: t.credits, meta: t.meta,
        daw: x.daw.map(d => ({ name: d.name, app: d.app, role: d.role, ...(okDaw.has(d.file) ? { blob: d.file.slice(4) } : {}) })), dawDef: Number.isInteger(t.linkDef) ? t.linkDef : 0,
        from: { share: s.id, title: it.title || t.title || '', artist: t.artist || s.artist || '', at: now } } }); }
  if (full) { /* bh-sharemode: the discs, as the link has them (a disc name on each song) */
    const names = [...new Set(tracks.map(x => x.it.d).filter(Boolean))];
    if (names.length > 1) { const ids = []; for (const [j] of names.entries()) ids.push(await nid('disc' + j));
      for (let j = 1; j < names.length; j++) ops.push({ id: await opid('disc' + j), op: 'addDisc', colId, discId: ids[j], firstId: ids[0], name: names[j].slice(0, 100) });
      ops.push({ id: await opid('disc0'), op: 'renameDisc', colId, discId: ids[0], name: names[0].slice(0, 100) });
      for (const x of tracks) if (x.it.d) ops.push({ id: await opid('dof' + x.i), op: 'moveTrackDisc', colId, trackId: x.id, discId: ids[names.indexOf(x.it.d)] }); } }
  if (V.web) { const L = V.L.empty ? { cols: [], tracks: [] } : V.L; delete L.empty; applyToLib(L, ops); Object.assign(L, { app: 'Compass', v: 2, by: 'web', at: now });
    const text = JSON.stringify(L); await env.FILES.put(`users/${user.uid}/library.json`, text, { httpMetadata: { contentType: 'application/json' } }); await countList(env, user.uid, 'lib_bytes', new TextEncoder().encode(text).length); }
  else { const r = await appendEdits(env, user.uid, ops); if (r.error) return fail(...r.error); }
  const result = { ok: true, mode, colId, cuts, tracks: tracks.map(x => x.id), added: tracks.length, bytes: need, edits: ops };
  await env.DB.prepare('INSERT OR IGNORE INTO share_adds (k, uid, share_id, at, result) VALUES (?, ?, ?, ?, ?)').bind(k, user.uid, s.id, now, JSON.stringify(result)).run();
  return json(result);
}

/* ---------- bh-albfold: a folder link copied whole (mode 'folder') ---------- */
const parseFolder = s => { try { const f = JSON.parse(s.folder || 'null'); return f && Array.isArray(f.groups) ? f : null; } catch (e) { return null; } };
const RELV = /^[A-Za-z0-9_-]{1,64}$/;
const storeUrl = (origin, rel) => origin + '/app#/album/' + encodeURIComponent(rel);
function folderInfo(s, items, origin) { const F = parseFolder(s) || { groups: [] };
  return { album: !!s.album, groups: F.groups.map((g, k) => ({ title: g.title, artist: g.artist || '', songs: items.filter(i => i.g === k).length, ...(g.rel && RELV.test(g.rel) ? { store: storeUrl(origin, g.rel), rel: g.rel } : {}) })) }; }
async function addFolder(req, env, s, user, items, V, a, k, { json, fail }) {
  const F = parseFolder(s); if (!F || !F.groups.length) return fail(400, 'This folder link has nothing in it');
  const origin = new URL(req.url).origin, album = !!s.album, now = Date.now();
  const OL = await readJson(env, `users/${s.uid}/library.json`) || {}, OT = new Map((Array.isArray(OL.tracks) ? OL.tracks : []).filter(t => t && t.id).map(t => [t.id, t]));
  const OCS = new Map((Array.isArray(OL.cols) ? OL.cols : []).filter(c => c && c.id).map(c => [c.id, c]));
  const nid = async what => 'a' + (await hex(k + '|' + what)).slice(0, 15), opid = async w => 'imp' + (await hex(k + '|op|' + w)).slice(0, 20);
  const src = `users/${s.uid}/files/`, dst = `users/${user.uid}/files/`, copies = [], groups = [], store = [];
  for (const [gi, g] of F.groups.entries()) { const ix = items.map((it, i) => [it, i]).filter(([it]) => it.g === gi);
    if (g.rel && RELV.test(g.rel) && !ix.length) { store.push({ title: g.title, artist: g.artist || '', rel: g.rel, url: storeUrl(origin, g.rel) }); continue; } /* a Store album: a link, never a copy */
    if (!ix.length) continue;
    const G = { g, gi, oc: OCS.get(g.id) || null, colId: await nid('col' + gi), coverId: g.cover && /^art:/.test(g.cover) ? await nid('cover' + gi) : null, tracks: [] };
    if (G.coverId) copies.push([g.cover, 'art:' + G.coverId]);
    for (const [it, i] of ix) { const t = OT.get(it.id) || {}, id = await nid('t' + i); copies.push([it.key, id], ['s:' + it.key, 's:' + id]);
      const links = Array.isArray(t.links) ? t.links : [], daw = links.map((L, j) => ({ name: base(L.path) || 'project', app: L.daw, role: L.role, file: 'daw:' + id + '-' + j, srcKey: 'daw:' + it.id + '-' + j }));
      daw.forEach(d => copies.push([d.srcKey, d.file])); G.tracks.push({ i, it, t, id, daw }); }
    groups.push(G); }
  if (!groups.length) return fail(400, store.length ? 'Everything in this folder is in the Music Store: open the albums there.' : 'Nothing to add');
  const heads = await Promise.all(copies.map(([f]) => env.FILES.head(src + f))), there = await Promise.all(copies.map(([, t]) => env.FILES.head(dst + t)));
  if (!heads.some((h, j) => h && !/^(s:|art:|daw:)/.test(copies[j][1]))) return fail(404, 'These songs are no longer in the cloud');
  const todo = copies.map((c, j) => ({ c, h: heads[j] })).filter((x, j) => x.h && !there[j]), need = todo.reduce((n, x) => n + x.h.size, 0);
  const lim = limitOf(a); if (!(await take(env, user.uid, need, lim))) return fail(413, `Not enough room in your cloud: this needs ${mb(need)} and you have ${mb(Math.max(0, lim - a.bytes))} free.`);
  let moved = 0; try { for (const x of todo) { const o = await env.FILES.get(src + x.c[0]); if (!o) continue; await env.FILES.put(dst + x.c[1], o.body, { httpMetadata: o.httpMetadata }); moved += x.h.size; } }
  catch (e) { await giveBack(env, user.uid, need - moved); return fail(503, "Couldn't copy the files. Try again."); }
  if (need > moved) await giveBack(env, user.uid, need - moved);
  const ok = new Set(copies.filter((c, j) => heads[j]).map(c => c[1])), size = id => { const j = copies.findIndex(c => c[1] === id); return heads[j] ? heads[j].size : 0; };
  const ops = [], fid = await nid('folder'), h = parseInt((await hex(k + '|h')).slice(0, 4), 16) % 360;
  for (const G of groups) { const { g, oc } = G;
    ops.push({ id: await opid('col' + G.gi), op: 'newProject', col: { id: G.colId, name: g.title || 'Untitled', type: oc && ['album', 'ep', 'mixtape'].includes(oc.type) ? oc.type : 'album', artists: oc && Array.isArray(oc.artists) && oc.artists.length ? oc.artists.filter(x => typeof x === 'string').slice(0, 10) : g.artist ? [g.artist] : [], created: now, ...(album ? { mine: true } : {}), ...(oc && oc.h1 != null ? { h1: oc.h1, h2: oc.h2 } : {}) } });
    if (G.coverId && ok.has('art:' + G.coverId)) ops.push({ id: await opid('cover' + G.gi), op: 'setCover', colId: G.colId, coverId: G.coverId });
    const f = {}; if (oc && typeof oc.desc === 'string' && oc.desc) f.desc = oc.desc; if (oc && oc.meta && typeof oc.meta === 'object') f.meta = oc.meta; if (Object.keys(f).length) ops.push({ id: await opid('meta' + G.gi), op: 'setProjectMeta', colId: G.colId, fields: f });
    for (const x of G.tracks) { const t = x.t, it = x.it, ver = (t.versions || []).find(v => v.id === it.key);
      ops.push({ id: await opid('t' + x.i), op: 'importTrack', colId: G.colId,
        track: { id: x.id, title: it.title || t.title, artist: t.artist || g.artist || '', ext: (ver && ver.ext) || it.ext || t.ext || 'mp3', dur: it.dur || t.dur || 0, size: size(x.id), added: now,
          bpm: t.bpm, key: t.key, status: t.status, lyrics: t.lyrics, features: t.features, credits: t.credits, meta: t.meta,
          daw: x.daw.map(d => ({ name: d.name, app: d.app, role: d.role, ...(ok.has(d.file) ? { blob: d.file.slice(4) } : {}) })), dawDef: Number.isInteger(t.linkDef) ? t.linkDef : 0,
          from: { share: s.id, title: it.title || t.title || '', artist: t.artist || g.artist || '', at: now } } }); } }
  ops.push({ id: await opid('folder'), op: 'newFolder', col: { id: fid, name: (s.title || 'Shared folder').slice(0, 200), created: now, h1: h, h2: (h + 70) % 360, ...(album ? { mine: true } : {}) } });
  if (F.icon && /^#[0-9a-f]{6}$/i.test(F.icon.color || '')) ops.push({ id: await opid('icon'), op: 'setFolderIcon', folderId: fid, icon: F.icon.e ? { kind: 'emoji', e: F.icon.e, color: F.icon.color } : { kind: 'glyph', g: F.icon.g, color: F.icon.color } });
  for (const G of groups) ops.push({ id: await opid('in' + G.gi), op: 'moveIntoFolder', colId: G.colId, folderId: fid });
  if (V.web) { const L = V.L.empty ? { cols: [], tracks: [] } : V.L; delete L.empty; applyToLib(L, ops); Object.assign(L, { app: 'Compass', v: 2, by: 'web', at: now });
    const text = JSON.stringify(L); await env.FILES.put(`users/${user.uid}/library.json`, text, { httpMetadata: { contentType: 'application/json' } }); await countList(env, user.uid, 'lib_bytes', new TextEncoder().encode(text).length); }
  else { const r = await appendEdits(env, user.uid, ops); if (r.error) return fail(...r.error); }
  const result = { ok: true, mode: 'folder', folderId: fid, album, cols: groups.map(G => G.colId), tracks: groups.flatMap(G => G.tracks.map(x => x.id)), added: groups.reduce((n, G) => n + G.tracks.length, 0), albums: groups.length, store, bytes: need, edits: ops };
  await env.DB.prepare('INSERT OR IGNORE INTO share_adds (k, uid, share_id, at, result) VALUES (?, ?, ?, ?, ?)').bind(k, user.uid, s.id, now, JSON.stringify(result)).run();
  return json(result);
}
