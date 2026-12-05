// Group projects (bh-collab, docs/plan-collab.md). RULE NUMBER ONE: a collaborator only sees and changes what the project's owner allows.
// Every route below checks that on the server; nothing is "hidden" only in the app. A hidden area's data, file names and files are never sent.
// Non-members (and removed members) get 404 for everything, so a project's existence is not revealed either.
//
//   GET    /v1/collab/status                          { on, enforced, areas, roles }  (the app reads the area list and role presets from here)
//   POST   /v1/collab/projects {colId,name,artist}    open one of your projects for collaboration                          (owner)
//   GET    /v1/collab/mine                            { owned: [...], shared: [...] }  shared = "Shared with me"
//   GET    /v1/collab/p/:id                           owner: members, invites, folders, contributions; member: only what they may see
//   PUT    /v1/collab/p/:id/area/:area {items,info}   publish an area's data and the files it exposes                       (owner)
//   PUT    /v1/collab/p/:id/members/:uid {role,levels,scope_item?}   change a member's role and per-area access            (owner)
//   POST   /v1/collab/p/:id/members/:uid/remove {copy}  remove a member, optionally sending them a copy of their work        (owner)
//   POST   /v1/collab/p/:id/leave                     leave a project                                                     (member)
//   POST   /v1/collab/p/:id/invites {kind,role,levels,days,toUid|toHandle,scope_item?}   a link (code shown once) or a Social invite  (owner)
//   DELETE /v1/collab/p/:id/invites/:iid              revoke an invite                                                    (owner)
//   GET    /v1/collab/invites/preview?code=           what a code would join (name, owner, role; no content)
//   GET    /v1/collab/invites/mine                    Social invites waiting for you
//   POST   /v1/collab/accept {code | invite}          accept an invite -> you are a member
//   POST   /v1/collab/invites/:iid/decline            decline a Social invite
//   POST   /v1/collab/p/:id/folders {area,name,member,item?}   a collaborator folder for one person                            (owner; a Producer may make their own in Instrumentals)
//   PUT    /v1/collab/p/:id/folders/:fid {locked,name}  lock / unlock / rename                                                  (owner)
//   DELETE /v1/collab/p/:id/folders/:fid              remove a folder (its contributions stay)                              (owner)
//   GET    /v1/collab/p/:id/file/:key[?dl=1]          one of the owner's files (area permission; dl=1 needs View & export)
//   POST   /v1/collab/p/:id/links {keys,dl}           short-lived signed play links (checked again when played)
//   GET    /v1/collab/s/:token                        a signed play link
//   POST   /v1/collab/p/:id/contribs/:cid/links       signed links to a contribution's files (owner, or the person who made it)
//   POST   /v1/collab/p/:id/contribs/:cid/files/:n/ticket   a signed upload address; PUT /v1/collab/u/:token uploads without a header (the app has no raw upload bridge)
//   POST   /v1/collab/p/:id/contribs {...}            start a contribution (draft): what, why, what-for, area, folder, files to come  (member with Contribute)
//   PUT    /v1/collab/p/:id/contribs/:cid/files/:n    upload one of its files (counts against the OWNER's storage)
//   POST   /v1/collab/p/:id/contribs/:cid/submit      send it to the owner
//   DELETE /v1/collab/p/:id/contribs/:cid             withdraw a draft or a waiting contribution
//   GET    /v1/collab/p/:id/contribs                  owner: all; member: their own
//   GET    /v1/collab/p/:id/contribs/:cid/files/:n    a contribution's file (owner, or the person who made it)
//   POST   /v1/collab/p/:id/contribs/:cid/decide {action: commit|keep|decline|restore, parts?, overwrite?}   (owner)
//   GET    /v1/collab/copies, POST /v1/collab/copies/:id/ack     copies sent to you when you were removed
//   GET    /v1/collab/notifications, POST /v1/collab/notifications/read   Notifications > Projects
//   GET    /v1/collab/pending                         the owner's contributions waiting, across projects (for the badge)
//   admin: GET/POST /v1/admin/collab(/settings), GET /v1/admin/collab/:id, POST .../invites/:iid/revoke, POST .../members/:uid/remove
// Open verses (next phase) reuse all of this: a member grant may be scoped to one item (scope_item), and a contribution may arrive from a
// separate recipient project (source 'openverse', src_project) and target an item (item) with a time offset / marker.
import { readObj, hit, clientIp, parseRange } from './limits.js';
import { friendsOf } from './friends.js'; // C1 / C4
import { account, limitOf, take, giveBack, removeOnce, enforced, tierAtLeast, hasPro, tierOf } from './cloud.js';

export const AREAS = ['songs', 'demos', 'instrumentals', 'audio', 'projectfiles', 'coverart', 'cds', 'marketing', 'tracklist', 'lyrics', 'videos']; // C4/C8: 'videos' = the project's Video Disc assets the owner permits
export const AREA_NAMES = { songs: 'Songs', demos: 'Demos', instrumentals: 'Instrumentals', audio: 'Audio / stems', projectfiles: 'Project files', coverart: 'Cover Art', cds: 'CDs & Vinyls', marketing: 'Marketing', tracklist: 'Tracklist & info', lyrics: 'Lyrics & notes', videos: 'Video Disc assets' };
export const LEVELS = ['hidden', 'view', 'export', 'contribute'];
const LV = { hidden: 0, view: 1, export: 2, contribute: 3 };
const H = 'hidden', V = 'view', X = 'export', C = 'contribute';
const preset = (...l) => Object.fromEntries(AREAS.map((a, i) => [a, l[i]]));
//                                  songs demos inst audio pfile cover cds  mkt  trk lyr  vid
export const ROLES = {
  engineer: { name: 'Engineer', levels: preset(C, V, X, C, C, H, H, H, V, V, H) },
  producer: { name: 'Producer', levels: preset(C, C, C, C, C, H, H, H, V, V, H) },
  graphic: { name: 'Graphic Artist', levels: preset(H, H, H, H, H, C, C, C, V, H, V) },
  manager: { name: 'Manager', levels: preset(V, V, V, H, H, V, V, C, V, V, V) },
  label: { name: 'Label', levels: preset(X, V, X, H, H, X, X, X, V, V, X) },
  songwriter: { name: 'Songwriter', levels: preset(V, C, X, H, H, H, H, H, V, C, H) },
  collaborator: { name: 'Collaborator', levels: preset(H, H, H, H, H, H, H, H, V, H, H) },
  shared: { name: 'Shared project', levels: preset(X, H, X, X, X, X, H, H, V, V, H) }, // videos: only when the owner ticks "Video Disc assets" (C4) // "Send for collaboration": the songs, stems, loop package, cover, details and lyrics, all downloadable
};
const keyOk = k => typeof k === 'string' && /^(?:s:)?[A-Za-z0-9:_.-]{1,120}$/.test(k);
const idOk = s => typeof s === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(s);
const uidOk = s => typeof s === 'string' && /^[A-Za-z0-9]{6,128}$/.test(s);
const str = (v, n) => typeof v === 'string' ? v.trim().slice(0, n) : '';
const b64u = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64u = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), c => c.charCodeAt(0));
const rid = (n = 12) => b64u(crypto.getRandomValues(new Uint8Array(n)));
const sha = async s => b64u(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));
const jp = (s, d) => { try { const v = JSON.parse(s); return v == null ? d : v; } catch (e) { return d; } };
export const MAX_FILE = 95e6, MAX_FILES = 40, AREA_MAX = 2e6;

/* a member's levels, cleaned: every area has one of the four levels, unknown ones are Hidden */
export function cleanLevels(v) { const out = {}; for (const a of AREAS) out[a] = v && LEVELS.includes(v[a]) ? v[a] : H; return out; }
export const levelOf = (acc, area) => acc.owner ? 3 : (LV[(acc.levels || {})[area]] || 0);

export async function collabOn(env) { const r = await env.DB.prepare("SELECT value FROM settings WHERE key = 'collab'").first().catch(() => null); const s = jp(r && r.value, {}); return s.on !== false; }
async function planOk(env, uid) { if (!enforced(env)) return true; const a = await account(env, uid); return tierAtLeast(a, 'listener') || hasPro(a); } // collaboration needs a paid owner once ENFORCE_PLANS is on

/* the person and their picture, for member lists and badges */
async function people(env, uids) {
  const out = {}; uids = [...new Set(uids.filter(Boolean))]; if (!uids.length) return out;
  const rows = (await env.DB.prepare(`SELECT uid, handle, name, avatar FROM profiles WHERE uid IN (${uids.map(() => '?').join(',')})`).bind(...uids).all().catch(() => ({ results: [] }))).results;
  for (const u of uids) out[u] = { uid: u, handle: null, name: '', avatar: null };
  for (const r of rows) out[r.uid] = { uid: r.uid, handle: r.handle || null, name: r.name || r.handle || '', avatar: r.avatar ? '/v1/' + r.avatar : null };
  return out;
}
const notify = (env, uid, project, kind, ref, text) => env.DB.prepare('INSERT INTO collab_notifs (uid, project, kind, ref, text, at) VALUES (?, ?, ?, ?, ?, ?)').bind(uid, project, kind, ref || null, String(text || '').slice(0, 300), Date.now()).run().catch(() => null);

/* who is this person in this project? null = nobody (also for removed members and everyone else: the caller answers 404) */
async function access(env, pid, uid) {
  const pr = idOk(pid) ? await env.DB.prepare('SELECT * FROM collab_projects WHERE id = ?').bind(pid).first() : null; if (!pr) return null;
  if (pr.owner === uid) return { pr, owner: true, role: 'owner', levels: Object.fromEntries(AREAS.map(a => [a, C])) };
  let m = await env.DB.prepare("SELECT * FROM collab_members WHERE project = ? AND uid = ? AND state = 'active'").bind(pid, uid).first();
  if (!m && pr.parent) m = await env.DB.prepare("SELECT * FROM collab_members WHERE project = ? AND uid = ? AND state = 'active' AND scope_item IS NULL").bind(pr.parent, uid).first(); // a project inside a shared folder: the folder's role applies
  if (!m) return null;
  return { pr, owner: false, m, role: m.role, levels: cleanLevels(jp(m.levels, {})), scope: m.scope_item || null };
}
/* an item a scoped member may touch (an open verse covers one song): rows without that item are not theirs */
const inScope = (acc, item) => acc.owner || !acc.scope || item === acc.scope;
const filterArea = (acc, d) => { if (acc.owner || !acc.scope) return d; return { v: 1, items: (d.items || []).filter(it => it && (it.id === acc.scope || it.item === acc.scope)) }; };

/* ---------- signed play links: checked again every time they are used ---------- */
let macKey = null;
async function mac(env) { if (!macKey) { const { d } = JSON.parse(env.TOKEN_KEY); macKey = await crypto.subtle.importKey('raw', await crypto.subtle.digest('SHA-256', new TextEncoder().encode('collab:' + d)), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']); } return macKey; }
async function signLink(env, x) { const body = b64u(new TextEncoder().encode(JSON.stringify(x))); return body + '.' + b64u(await crypto.subtle.sign('HMAC', await mac(env), new TextEncoder().encode(body))); }
async function checkLink(env, t) { const [body, sig] = String(t).split('.'); if (!sig) return null; let ok = false; try { ok = await crypto.subtle.verify('HMAC', await mac(env), unb64u(sig), new TextEncoder().encode(body)); } catch (e) { } if (!ok) return null; const x = jp(new TextDecoder().decode(unb64u(body)), null); return x && x.e > Date.now() ? x : null; }
const SAFE = { 'x-content-type-options': 'nosniff', 'content-security-policy': "default-src 'none'; sandbox" };
const safeType = t => { t = String(t || '').toLowerCase().split(';')[0].trim(); return /^(audio|video|model)\/[a-z0-9.+-]+$/.test(t) || (/^image\/[a-z0-9.+-]+$/.test(t) && !t.includes('svg')) ? t : 'application/octet-stream'; };

/* the owner's file, served only if the person may see its area (and, for a scoped grant, its item). export: download needs View & export. */
async function fileFor(env, req, acc, key, want) {
  const row = (await env.DB.prepare('SELECT * FROM collab_files WHERE project = ? AND key = ?').bind(acc.pr.id, key).all()).results.find(r => levelOf(acc, r.area) >= (want ? 2 : 1) && inScope(acc, r.item)); // a file the owner put in two areas is open to whoever may see either
  if (!row) return null;
  const k = `users/${acc.pr.owner}/files/${key}`, rg = req.headers.get('range'), hd = { 'content-type': 'application/octet-stream', ...SAFE, 'accept-ranges': 'bytes', 'access-control-allow-origin': '*', 'cache-control': 'private, no-store' };
  if (want) hd['content-disposition'] = 'attachment; filename="' + String(row.name || key).replace(/[^\w. -]/g, '_') + '"';
  if (rg) { const head = await env.FILES.head(k); if (!head) return null; const R = parseRange(rg, head.size); hd['content-type'] = safeType(head.httpMetadata && head.httpMetadata.contentType);
    if (R && R.bad) return new Response(null, { status: 416, headers: { ...hd, 'content-range': `bytes */${head.size}` } });
    if (R) { const o = await env.FILES.get(k, { range: { offset: R.start, length: R.end - R.start + 1 } }); return new Response(o.body, { status: 206, headers: { ...hd, 'content-range': `bytes ${R.start}-${R.end}/${head.size}`, 'content-length': String(R.end - R.start + 1) } }); } }
  const o = await env.FILES.get(k); if (!o) return null; hd['content-type'] = safeType(o.httpMetadata && o.httpMetadata.contentType); hd['content-length'] = String(o.size);
  return new Response(o.body, { headers: hd });
}

/* routes that work without a sign-in header: the signed play link, and the page a pasted invite link opens */
export async function collabPublic(req, env, p, m, { json, fail }) {
  { const sm = p.match(/^\/v1\/collab\/s\/([A-Za-z0-9_.-]+)$/); if (sm && m === 'GET') {
    if (!env.FILES || !(await collabOn(env))) return fail(503, 'Collaboration is off');
    const x = await checkLink(env, sm[1]); if (!x) return fail(403, 'This link has expired');
    if (x.t === 'pv') { // C6: an invite's preview: the invite must still be usable by its person (or they joined since)
      const inv = await env.DB.prepare('SELECT * FROM collab_invites WHERE id = ? AND project = ?').bind(x.i, x.p).first(), pr = await env.DB.prepare('SELECT * FROM collab_projects WHERE id = ?').bind(x.p).first(); if (!inv || !pr) return fail(404, 'Not found');
      const mem = await access(env, x.p, x.u); if (!mem && inviteProblem(inv, x.u)) return fail(404, 'Not found');
      const r = await fileFor(env, req, mem || { pr, owner: false, levels: cleanLevels(jp(inv.levels, {})), scope: inv.scope_item || null }, x.k, false); return r || fail(404, 'Not found'); }
    const acc = await access(env, x.p, x.u); if (!acc) return fail(404, 'Not found'); // a removed member's links stop working at once
    if (x.t === 'cf') { const c = await env.DB.prepare('SELECT * FROM collab_contribs WHERE id = ? AND project = ?').bind(x.c, x.p).first(); if (!c || !(await contribOk(env, acc, c, x.u))) return fail(404, 'Not found'); return (await contribFileResp(env, acc, c, jp(c.files, []).find(f => f.n === x.n))) || fail(404, 'Not found'); }
    const r = await fileFor(env, req, acc, x.k, !!x.x); return r || fail(404, 'Not found'); } }
  { const um = p.match(/^\/v1\/collab\/u\/([A-Za-z0-9_.-]+)$/); if (um && m === 'PUT') { // an upload address from /files/:n/ticket: everything is checked again here
    if (!env.FILES || !(await collabOn(env))) return fail(503, 'Collaboration is off'); const x = await checkLink(env, um[1]); if (!x || x.t !== 'up') return fail(403, 'This upload link has expired');
    const acc = await access(env, x.p, x.u); if (!acc) return fail(404, 'Not found'); const c = await env.DB.prepare('SELECT * FROM collab_contribs WHERE id = ? AND project = ?').bind(x.c, x.p).first(); if (!c || !(await contribOk(env, acc, c, x.u))) return fail(404, 'Not found');
    return putContribFile(env, req, acc, c, jp(c.files, []), x.n, x.u, { json, fail }); } }
  { const jm = p.match(/^\/collab\/join\/([A-Za-z0-9_-]{10,64})$/); if (jm && m === 'GET') return new Response(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Join a project</title><body style="font:18px/1.5 Arial;background:#06080c;color:#eef3fa;max-width:520px;margin:12vh auto;padding:0 20px"><h1>You've been invited to a project</h1><p>Open Compass Music Player, go to Library, then Shared with me, choose Join with a link, and paste this code:</p><p style="background:#0f131a;border:1px solid #2a3340;border-radius:12px;padding:14px;font:700 20px monospace;word-break:break-all">${jm[1]}</p></body>`, { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-frame-options': 'DENY', 'referrer-policy': 'no-referrer' } }); }
  return null;
}

/* ---------- the member's view of a project: only the areas they may see ---------- */
async function readArea(env, pid, area) { const o = env.FILES && await env.FILES.get(`collab/${pid}/area/${area}.json`); return o ? jp(await o.text(), { v: 1, items: [] }) : { v: 1, items: [] }; }
const contribOut = (r, withFiles = true) => ({ id: r.id, project: r.project, member: r.member, role: r.role, area: r.area, folder: r.folder, source: r.source, srcProject: r.src_project, item: r.item, what: r.what, why: r.why, forWhat: r.for_what, offset: r.offset_s, marker: r.marker, payload: jp(r.payload, {}), files: withFiles ? jp(r.files, []).map(f => ({ n: f.n, name: f.name, size: f.size, type: f.type, part: f.part, up: !!f.up })) : undefined, bytes: r.bytes, status: r.status, partsDone: jp(r.parts_done, []), parts: partIds(r), history: jp(r.history, []), created: r.created, submitted: r.submitted, decided: r.decided });
export function partIds(r) { const out = jp(r.files, []).map(f => 'f' + f.n), pl = jp(r.payload, {}); if (pl.order) out.push('order'); if (pl.titles) out.push('titles'); if (pl.credits) out.push('credits'); if (pl.info) out.push('info'); for (const k of Object.keys(pl.lyrics || {})) out.push('lyr:' + k); return out; }

const folderKids = async (env, pid) => (await env.DB.prepare('SELECT id, col_id, name, artist FROM collab_projects WHERE parent = ? ORDER BY created').bind(pid).all()).results.map(k => ({ id: k.id, colId: k.col_id, name: k.name, artist: k.artist }));
async function memberView(env, acc, uid) {
  const pid = acc.pr.id, areas = {}, shown = {};
  for (const a of AREAS) { const lv = levelOf(acc, a); shown[a] = LEVELS[lv]; if (lv >= 1) areas[a] = filterArea(acc, await readArea(env, pid, a)); } // hidden areas are not even read
  { const tl = areas.tracklist, pj = tl && tl.info && tl.info.proj; if (pj && 'cover' in pj && levelOf(acc, 'coverart') < 1) { const { cover, ...rest } = pj; areas.tracklist = { ...tl, info: { ...tl.info, proj: rest } }; } } // which cover the owner picked is part of the Cover Art area: not sent to someone who can not see it
  const folders = (await env.DB.prepare('SELECT * FROM collab_folders WHERE project = ? AND member = ? AND locked = 0').bind(pid, uid).all()).results.filter(f => levelOf(acc, f.area) >= 3 && inScope(acc, f.item));
  const mine = (await env.DB.prepare('SELECT * FROM collab_contribs WHERE project = ? AND member = ? ORDER BY created DESC LIMIT 500').bind(pid, uid).all()).results.filter(c => folders.some(f => f.id === c.folder) || c.source === 'openverse');
  const who = await people(env, [acc.pr.owner, uid]), kids = acc.pr.kind === 'folder' ? await folderKids(env, pid) : [];
  return { id: pid, kind: acc.pr.kind || 'project', parent: acc.pr.parent || null, children: kids, name: acc.pr.name, artist: acc.pr.artist, owner: who[acc.pr.owner], me: { uid, role: acc.role, levels: shown, scope: acc.scope || null, pic: who[uid].avatar, mode: acc.m && acc.m.mode === 'copy' ? 'copy' : 'live' }, versions: await versionsOf(env, pid, uid),
    areas, folders: folders.map(f => ({ id: f.id, area: f.area, name: f.name, item: f.item })), contribs: mine.map(c => contribOut(c)) };
}
async function ownerView(env, acc) {
  const pid = acc.pr.id, db = env.DB;
  const mem = (await db.prepare("SELECT * FROM collab_members WHERE project = ? AND state = 'active' ORDER BY joined").bind(pid).all()).results;
  const inv = (await db.prepare("SELECT * FROM collab_invites WHERE project = ? AND state = 'open' ORDER BY created DESC LIMIT 200").bind(pid).all()).results;
  const fol = (await db.prepare('SELECT * FROM collab_folders WHERE project = ? ORDER BY created').bind(pid).all()).results;
  const con = (await db.prepare("SELECT * FROM collab_contribs WHERE project = ? AND status != 'draft' ORDER BY COALESCE(submitted, created) DESC LIMIT 1000").bind(pid).all()).results;
  const who = await people(env, [acc.pr.owner, ...mem.map(x => x.uid), ...inv.map(i => i.to_uid), ...con.map(c => c.member)]), now = Date.now();
  return { id: pid, kind: acc.pr.kind || 'project', parent: acc.pr.parent || null, children: acc.pr.kind === 'folder' ? await folderKids(env, pid) : [], colId: acc.pr.col_id, name: acc.pr.name, artist: acc.pr.artist, owner: who[acc.pr.owner], isOwner: true,
    versions: await versionsOf(env, pid, null), adds: await addsOf(env, pid),
    members: mem.map(x => ({ ...who[x.uid], mode: x.mode === 'copy' ? 'copy' : 'live', role: x.role, levels: cleanLevels(jp(x.levels, {})), scope: x.scope_item || null, joined: x.joined, contribs: con.filter(c => c.member === x.uid).length })),
    invites: inv.filter(i => !i.expires || i.expires > now).map(i => ({ id: i.id, kind: i.kind, mode: i.mode === 'copy' ? 'copy' : 'live', role: i.role, levels: cleanLevels(jp(i.levels, {})), scope: i.scope_item || null, to: i.to_uid ? who[i.to_uid] : null, created: i.created, expires: i.expires, uses: i.uses })),
    folders: fol.map(f => ({ id: f.id, area: f.area, name: f.name, member: f.member, item: f.item, locked: !!f.locked })), contribs: con.map(c => ({ ...contribOut(c), by: who[c.member] })) };
}

/* ---------- the routes ---------- */
export async function collabRoute(req, env, user, p, m, { json, fail }) {
  if (!p.startsWith('/v1/collab')) return null;
  if (!env.FILES) return fail(503, 'Cloud storage is not enabled');
  if (!(await collabOn(env))) return fail(503, 'Collaboration is switched off right now');
  const uid = user.uid, db = env.DB, now = Date.now();
  if (p === '/v1/collab/status' && m === 'GET') return json({ on: true, enforced: enforced(env), areas: AREAS.map(a => ({ id: a, name: AREA_NAMES[a] })), levels: LEVELS, roles: Object.entries(ROLES).map(([id, r]) => ({ id, name: r.name, levels: r.levels })) });
  if (p === '/v1/collab/mine' && m === 'GET') {
    const own = (await db.prepare('SELECT * FROM collab_projects WHERE owner = ? ORDER BY updated DESC').bind(uid).all()).results;
    const shared = (await db.prepare("SELECT p.*, m.role, m.levels, m.scope_item, m.joined, m.mode FROM collab_members m JOIN collab_projects p ON p.id = m.project WHERE m.uid = ? AND m.state = 'active' ORDER BY m.joined DESC").bind(uid).all()).results;
    const inFolder = shared.filter(s => s.kind === 'folder').map(s => s.id), kids = inFolder.length ? (await db.prepare(`SELECT p.*, m.role, m.levels, m.scope_item, m.joined FROM collab_projects p JOIN collab_members m ON m.project = p.parent AND m.uid = ?1 AND m.state = 'active' AND m.scope_item IS NULL WHERE p.parent IN (${inFolder.map(() => '?').join(',')}) ORDER BY p.created`).bind(uid, ...inFolder).all()).results : [];
    shared.push(...kids); const who = await people(env, shared.map(s => s.owner));
    const counts = await Promise.all(own.map(async o => ({ m: (await db.prepare("SELECT COUNT(*) n FROM collab_members WHERE project = ? AND state = 'active'").bind(o.id).first()).n, c: (await db.prepare("SELECT COUNT(*) n FROM collab_contribs WHERE project = ? AND status IN ('pending', 'partial')").bind(o.id).first()).n })));
    return json({ owned: own.map((o, i) => ({ id: o.id, kind: o.kind || 'project', parent: o.parent || null, colId: o.col_id, name: o.name, members: counts[i].m, pending: counts[i].c })),
      shared: shared.map(s => ({ id: s.id, mode: s.mode === 'copy' ? 'copy' : 'live', kind: s.kind || 'project', parent: s.parent || null, upd: Math.max(s.updated || 0, s.joined || 0), pkAt: levelOf({ owner: false, levels: cleanLevels(jp(s.levels, {})) }, 'projectfiles') >= 1 ? s.pk_at || null : null, name: s.name, artist: s.artist, owner: who[s.owner], role: s.role, levels: cleanLevels(jp(s.levels, {})), scope: s.scope_item || null, joined: s.joined })) });
  }
  if (p === '/v1/collab/projects' && m === 'POST') {
    const b = await readObj(req); if (!idOk(b.colId)) return fail(400, 'Bad project');
    if (!(await planOk(env, uid))) return fail(402, 'Collaboration needs a paid plan for the project owner.');
    const kind = b.kind === 'folder' ? 'folder' : 'project'; let parent = null;
    if (b.parent != null) { if (kind === 'folder') return fail(400, 'A folder can not be inside a shared folder'); const pf = idOk(b.parent) ? await db.prepare("SELECT id FROM collab_projects WHERE id = ? AND owner = ? AND kind = 'folder'").bind(b.parent, uid).first() : null; if (!pf) return fail(404, 'No such folder'); parent = pf.id; }
    const cur = await db.prepare('SELECT id FROM collab_projects WHERE owner = ? AND col_id = ?').bind(uid, b.colId).first(), id = cur ? cur.id : 'cp_' + rid(10);
    if (!cur) await db.prepare('INSERT INTO collab_projects (id, owner, col_id, name, artist, created, updated, kind, parent) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)').bind(id, uid, b.colId, str(b.name, 200) || 'Untitled project', str(b.artist, 200), now, now, kind, parent).run();
    else await db.prepare('UPDATE collab_projects SET name = ?, artist = ?, updated = ?, parent = ? WHERE id = ?').bind(str(b.name, 200) || 'Untitled project', str(b.artist, 200), now, 'parent' in b ? parent : null, id).run();
    return json({ ok: true, id });
  }
  /* ----- invites that are not about one project: preview, mine, accept, decline ----- */
  if (p === '/v1/collab/invites/preview' && m === 'GET') {
    if (await hit(env, uid + ':collab-preview', 30, 60e3) || await hit(env, 'ip:' + clientIp(req) + ':collab-preview', 120, 60e3)) return fail(429, 'Slow down a little');
    const inv = await inviteByCode(env, new URL(req.url).searchParams.get('code')); const bad = inviteProblem(inv, uid); if (bad) return fail(bad[0], bad[1]);
    const pr = await db.prepare('SELECT * FROM collab_projects WHERE id = ?').bind(inv.project).first(), who = await people(env, [pr.owner]);
    return json({ project: pr.name, kind: pr.kind || 'project', artist: pr.artist, owner: who[pr.owner], role: inv.role, levels: cleanLevels(jp(inv.levels, {})), scope: inv.scope_item || null, expires: inv.expires });
  }
  /* C6: a card's audio preview before accepting: a short signed link to the first song the invite would show (its Songs level must be View or more) */
  if (p === '/v1/collab/invites/preview-audio' && m === 'POST') {
    if (await hit(env, uid + ':collab-pv', 60, 60e3)) return fail(429, 'Slow down a little');
    const b = await readObj(req), inv = b.code ? await inviteByCode(env, b.code) : idOk(b.invite) ? await db.prepare('SELECT * FROM collab_invites WHERE id = ?').bind(b.invite).first() : null;
    if (inv && !b.code && (inv.kind !== 'social' || inv.to_uid !== uid)) return fail(404, 'No such invite');
    const pr = inv && await db.prepare('SELECT * FROM collab_projects WHERE id = ?').bind(inv.project).first(); if (!pr) return fail(404, 'No such invite');
    const member = await access(env, pr.id, uid); if (!member) { const bad = inviteProblem(inv, uid); if (bad) return fail(bad[0], bad[1]); }
    const acc = member || { pr, owner: false, levels: cleanLevels(jp(inv.levels, {})), scope: inv.scope_item || null };
    if (levelOf(acc, 'songs') < 1) return fail(403, 'The songs are not part of this invite');
    const it = (filterArea(acc, await readArea(env, pr.id, 'songs')).items || []).find(i => (i.files || []).some(f => /^audio\//.test(f.type || '')));
    const f = it && it.files.find(x => /^audio\//.test(x.type || '')); if (!f) return fail(404, 'No song to preview yet');
    return json({ title: it.title || '', url: '/v1/collab/s/' + await signLink(env, { t: 'pv', p: pr.id, i: inv.id, k: f.key, u: uid, e: now + 10 * 60e3 }) });
  }
  if (p === '/v1/collab/invites/mine' && m === 'GET') {
    const rows = (await db.prepare("SELECT i.*, p.name, p.owner, p.kind kind_p FROM collab_invites i JOIN collab_projects p ON p.id = i.project WHERE i.to_uid = ? AND i.state = 'open' ORDER BY i.created DESC LIMIT 100").bind(uid).all()).results.filter(i => !i.expires || i.expires > now), who = await people(env, rows.map(r => r.owner));
    return json({ invites: rows.map(i => ({ id: i.id, project: i.name, kind: i.kind_p || 'project', owner: who[i.owner], role: i.role, levels: cleanLevels(jp(i.levels, {})), scope: i.scope_item || null, created: i.created, expires: i.expires })) });
  }
  if (p === '/v1/collab/accept' && m === 'POST') {
    if (await hit(env, uid + ':collab-accept', 20, 3600e3) || await hit(env, 'ip:' + clientIp(req) + ':collab-accept', 60, 3600e3)) return fail(429, 'Too many tries. Try again later.');
    const b = await readObj(req), inv = b.code ? await inviteByCode(env, b.code) : idOk(b.invite) ? await db.prepare('SELECT * FROM collab_invites WHERE id = ?').bind(b.invite).first() : null;
    if (inv && !b.code && (inv.kind !== 'social' || inv.to_uid !== uid)) return fail(404, 'No such invite'); // an id only works for the person it was sent to
    const pr0 = inv ? await db.prepare('SELECT * FROM collab_projects WHERE id = ?').bind(inv.project).first() : null;
    if (pr0 && pr0.owner !== uid && !(inv.kind === 'social' && inv.to_uid !== uid)) { // already in this project (from this or another invite, or from a shared folder): accepting again is not an error
      const have = await access(env, pr0.id, uid); if (have && !have.owner) { if (inv.kind === 'social' && inv.state === 'open') await db.prepare("UPDATE collab_invites SET state = 'accepted', accepted_by = ? WHERE id = ? AND state = 'open'").bind(uid, inv.id).run();
        return json({ ok: true, id: pr0.id, name: pr0.name, kind: pr0.kind || 'project', parent: pr0.parent || null, already: true }); } }
    const bad = inviteProblem(inv, uid); if (bad) return fail(bad[0], bad[1]);
    const pr = pr0; if (!pr) return fail(404, 'No such invite');
    if (pr.owner === uid) return fail(400, 'This is your own project');
    if (inv.kind === 'link') { const was = await db.prepare("SELECT state FROM collab_members WHERE project = ? AND uid = ?").bind(pr.id, uid).first(); if (was && was.state === 'removed') return fail(403, 'The owner removed you from this project. Ask them to invite you again.'); } // a link does not bring a removed person back
    const upd = await db.prepare("UPDATE collab_invites SET uses = uses + 1, state = CASE WHEN kind = 'social' THEN 'accepted' ELSE state END, accepted_by = ? WHERE id = ? AND state = 'open' AND (max_uses IS NULL OR uses < max_uses)").bind(uid, inv.id).run(); if (!upd.meta.changes) return fail(410, 'This invite has already been used');
    await db.prepare("INSERT INTO collab_members (project, uid, role, levels, scope_item, scope_kind, state, joined) VALUES (?, ?, ?, ?, ?, ?, 'active', ?) ON CONFLICT(project, uid) DO UPDATE SET role = excluded.role, levels = excluded.levels, scope_item = excluded.scope_item, scope_kind = excluded.scope_kind, state = 'active', joined = excluded.joined, ended = NULL").bind(pr.id, uid, inv.role, inv.levels, inv.scope_item, inv.scope_kind, now).run();
    await db.prepare('UPDATE collab_members SET mode = ? WHERE project = ? AND uid = ?').bind(inv.mode === 'copy' ? 'copy' : 'live', pr.id, uid).run().catch(() => null); // P1: live or copy, as the owner chose
    const who = await people(env, [uid]); await notify(env, pr.owner, pr.id, 'joined', uid, (who[uid].name || 'Someone') + ' joined ' + pr.name + ' as ' + (ROLES[inv.role] ? ROLES[inv.role].name : 'a collaborator'));
    return json({ ok: true, id: pr.id, name: pr.name, kind: pr.kind || 'project', parent: pr.parent || null });
  }
  { const dm = p.match(/^\/v1\/collab\/invites\/([A-Za-z0-9_-]{1,64})\/decline$/); if (dm && m === 'POST') {
    const inv = await db.prepare("SELECT * FROM collab_invites WHERE id = ? AND to_uid = ? AND state = 'open'").bind(dm[1], uid).first(); if (!inv) return fail(404, 'No such invite');
    await db.prepare("UPDATE collab_invites SET state = 'declined' WHERE id = ?").bind(inv.id).run(); const pr = await db.prepare('SELECT * FROM collab_projects WHERE id = ?').bind(inv.project).first(), who = await people(env, [uid]);
    if (pr) await notify(env, pr.owner, pr.id, 'declined', uid, (who[uid].name || 'Someone') + ' declined the invite to ' + pr.name); return json({ ok: true }); } }
  /* ----- copies of work, sent when someone was removed ----- */
  if (p === '/v1/collab/copies' && m === 'GET') return json({ copies: (await db.prepare('SELECT * FROM collab_copies WHERE uid = ? ORDER BY created').bind(uid).all()).results.map(c => ({ id: c.id, project: c.project_name, files: jp(c.files, []), created: c.created })) });
  { const am = p.match(/^\/v1\/collab\/copies\/([A-Za-z0-9_-]{1,64})\/ack$/); if (am && m === 'POST') { await db.prepare('DELETE FROM collab_copies WHERE id = ? AND uid = ?').bind(am[1], uid).run(); return json({ ok: true }); } }
  /* ----- notifications (Notifications > Projects) ----- */
  if (p === '/v1/collab/notifications' && m === 'GET') {
    const rows = (await db.prepare('SELECT * FROM collab_notifs WHERE uid = ? ORDER BY at DESC, id DESC LIMIT 100').bind(uid).all()).results;
    return json({ items: rows.map(r => ({ id: r.id, project: r.project, kind: r.kind, ref: r.ref, text: r.text, at: r.at, read: !!r.read })), unread: rows.filter(r => !r.read).length });
  }
  if (p === '/v1/collab/notifications/read' && m === 'POST') { const b = await readObj(req); await db.prepare('UPDATE collab_notifs SET read = 1 WHERE uid = ?').bind(uid).run(); void b; return json({ ok: true }); }
  if (p === '/v1/collab/pending' && m === 'GET') return json({ pending: (await db.prepare("SELECT COUNT(*) n FROM collab_contribs c JOIN collab_projects p ON p.id = c.project WHERE p.owner = ? AND c.status IN ('pending', 'partial')").bind(uid).first()).n });

  /* ----- everything about one project ----- */
  const pm = p.match(/^\/v1\/collab\/p\/([A-Za-z0-9_-]{1,64})(?:\/(.*))?$/); if (!pm) return fail(404, 'Not found');
  const acc = await access(env, pm[1], uid); if (!acc) return fail(404, 'No such project'); // not yours, not shared with you, or you were removed: all look the same
  const rest = pm[2] || '', pid = acc.pr.id, ownerOnly = () => acc.owner ? null : fail(403, 'Only the project owner can do this');
  if (rest === '' && m === 'GET') return json(acc.owner ? await ownerView(env, acc) : await memberView(env, acc, uid));
  if (rest === 'leave' && m === 'POST') {
    if (acc.owner) return fail(400, 'You own this project'); await db.prepare("UPDATE collab_members SET state = 'left', ended = ? WHERE project = ? AND uid = ?").bind(now, pid, uid).run();
    await db.prepare('UPDATE collab_folders SET locked = 1 WHERE project = ? AND member = ?').bind(pid, uid).run(); const who = await people(env, [uid]); await notify(env, acc.pr.owner, pid, 'left', uid, (who[uid].name || 'Someone') + ' left ' + acc.pr.name); return json({ ok: true });
  }
  { const fm = rest.match(/^file\/(.+)$/); if (fm && m === 'GET') { const key = decodeURIComponent(fm[1]); if (!keyOk(key)) return fail(400, 'Bad file name'); const dl = new URL(req.url).searchParams.get('dl') === '1';
    const r = await fileFor(env, req, acc, key, dl); return r || fail(404, 'Not found'); } } // a hidden area's file looks exactly like no file
  if (rest === 'links' && m === 'POST') {
    const b = await readObj(req), keys = (Array.isArray(b.keys) ? b.keys : []).filter(keyOk).slice(0, 200), dl = b.dl === true, out = {};
    for (const k of keys) { const row = (await db.prepare('SELECT area, item FROM collab_files WHERE project = ? AND key = ?').bind(pid, k).all()).results.find(r => levelOf(acc, r.area) >= (dl ? 2 : 1) && inScope(acc, r.item)); if (row) out[k] = '/v1/collab/s/' + await signLink(env, { p: pid, k, u: uid, x: dl ? 1 : 0, e: now + 30 * 60e3 }); }
    return json({ links: out });
  }
  /* ----- owner: publish an area, members, invites, folders ----- */
  { const ar = rest.match(/^area\/([a-z]+)$/); if (ar && m === 'PUT') { const no = ownerOnly(); if (no) return no; if (!AREAS.includes(ar[1])) return fail(400, 'Unknown area');
    const text = await req.text(); if (text.length > AREA_MAX) return fail(413, 'That area is too large'); const b = jp(text, null); if (!b || !Array.isArray(b.items)) return fail(400, 'Send { items: [...] }');
    const cleanF = f => ({ key: f.key, name: str(f.name, 120), size: Math.max(0, +f.size || 0), type: str(f.type, 80) });
    const items = b.items.slice(0, 2000).filter(it => it && typeof it === 'object' && idOk(String(it.id || ''))).map(it => { const o = { ...it, id: String(it.id), files: (Array.isArray(it.files) ? it.files : []).filter(f => f && keyOk(f.key)).slice(0, 60).map(cleanF) };
      if (Array.isArray(it.versions)) { // a package with versions: each one is its own file set, newest last; cur = the version shown first (the newest unless the owner picked another)
        o.versions = it.versions.slice(0, 50).filter(v => v && idOk(String(v.id || ''))).map(v => ({ id: String(v.id), name: str(v.name, 60), note: str(v.note, 200), by: str(v.by, 80), at: Math.max(0, +v.at || 0) || now, files: (Array.isArray(v.files) ? v.files : []).filter(f => f && keyOk(f.key)).slice(0, 20).map(cleanF) }));
        o.cur = o.versions.some(v => v.id === it.cur) ? it.cur : (o.versions.length ? o.versions[o.versions.length - 1].id : null); if (o.versions.length) o.files = (o.versions.find(v => v.id === o.cur) || o.versions[o.versions.length - 1]).files; }
      return o; });
    const clean = { v: 1, items, info: b.info && typeof b.info === 'object' && !Array.isArray(b.info) ? b.info : {}, at: now };
    if (ar[1] === 'projectfiles') { const old = await readArea(env, pid, 'projectfiles'), seen = new Set((old.items || []).flatMap(i => (i.versions || []).map(v => i.id + ':' + v.id)));
      if (items.some(i => (i.versions || []).some(v => !seen.has(i.id + ':' + v.id)))) await db.prepare('UPDATE collab_projects SET pk_at = ? WHERE id = ?').bind(now, pid).run(); } // a new package or version: recipients get the "New version available" tag
    if (ar[1] === 'tracklist' && str(clean.info.name, 200)) await db.prepare('UPDATE collab_projects SET name = ?, artist = ?, updated = ? WHERE id = ?').bind(str(clean.info.name, 200), str(clean.info.artists, 200) || acc.pr.artist || '', now, pid).run(); // the owner's real name and artist always travel with the content (a rename never leaves "Untitled project" behind)
    await env.FILES.put(`collab/${pid}/area/${ar[1]}.json`, JSON.stringify(clean), { httpMetadata: { contentType: 'application/json' } });
    await db.prepare('UPDATE collab_projects SET updated = ? WHERE id = ?').bind(now, pid).run();
    const stmts = [db.prepare('DELETE FROM collab_files WHERE project = ? AND area = ?').bind(pid, ar[1])];
    for (const it of items) for (const f of [...it.files, ...(it.versions || []).flatMap(v => v.files)]) stmts.push(db.prepare('INSERT OR REPLACE INTO collab_files (project, key, area, item, name, size) VALUES (?, ?, ?, ?, ?, ?)').bind(pid, f.key, ar[1], it.id, f.name, f.size));
    for (let i = 0; i < stmts.length; i += 90) await db.batch(stmts.slice(i, i + 90)); return json({ ok: true, items: items.length }); } }
  { const mm = rest.match(/^members\/([A-Za-z0-9]{6,128})(?:\/(remove))?$/); if (mm) { const no = ownerOnly(); if (no) return no;
    const mem = await db.prepare("SELECT * FROM collab_members WHERE project = ? AND uid = ? AND state = 'active'").bind(pid, mm[1]).first(); if (!mem) return fail(404, 'No such member');
    if (mm[2] === 'remove' && m === 'POST') { const b = await readObj(req); return json({ ok: true, ...(await removeMember(env, acc.pr, mm[1], b.copy === true)) }); }
    if (!mm[2] && m === 'PUT') { const b = await readObj(req), role = ROLES[b.role] || b.role === 'custom' ? b.role : null; if (!role) return fail(400, 'Pick a role');
      const levels = b.levels && typeof b.levels === 'object' ? cleanLevels(b.levels) : ROLES[role].levels, scope = 'scope_item' in b ? (idOk(b.scope_item) ? b.scope_item : null) : mem.scope_item;
      await db.prepare('UPDATE collab_members SET role = ?, levels = ?, scope_item = ? WHERE project = ? AND uid = ?').bind(role, JSON.stringify(levels), scope, pid, mm[1]).run();
      await db.prepare('UPDATE collab_folders SET locked = 1 WHERE project = ? AND member = ? AND locked = 0 AND area IN (' + AREAS.filter(a => levels[a] !== C).map(a => `'${a}'`).concat("''").join(',') + ')').bind(pid, mm[1]).run(); // no longer Contribute: that area's folder closes
      await db.prepare('UPDATE collab_projects SET updated = ? WHERE id = ?').bind(now, pid).run();
      await notify(env, mm[1], pid, 'role', null, 'Your access to ' + acc.pr.name + ' changed'); return json({ ok: true }); } } }
  if (rest === 'invites' && m === 'POST') {
    const no = ownerOnly(); if (no) return no; if (!(await planOk(env, uid))) return fail(402, 'Collaboration needs a paid plan for the project owner.');
    const b = await readObj(req), role = ROLES[b.role] || b.role === 'custom' ? b.role : null; if (!role) return fail(400, 'Pick a role'); if (b.kind !== 'link' && b.kind !== 'social' && b.kind !== 'friends') return fail(400, 'Say link, social or friends');
    const mode = b.mode === 'copy' ? 'copy' : 'live'; // P1: one shared project (live) or their own copy (copy)
    if (b.kind === 'friends') { // C4: send to Friends: every friend, or the chosen ones. Each must be a friend (mutual follow) right now (C1)
      const all = await friendsOf(env, uid), ok = new Set(all.map(f => f.uid)), want = b.all === true ? [...ok] : (Array.isArray(b.toUids) ? b.toUids.filter(uidOk) : []).slice(0, 200);
      if (!want.length) return fail(400, b.all === true ? 'You have no friends yet. Friends are people who follow each other.' : 'Pick at least one friend');
      const not = want.filter(x => !ok.has(x)); if (not.length) return json({ error: 'Only friends (people who follow each other) can be sent a project this way', code: 'not_friends', uids: not }, 403);
      const levels = b.levels && typeof b.levels === 'object' ? cleanLevels(b.levels) : ROLES[role].levels, days = Math.min(90, Math.max(0, +b.days || 30)), expires = days ? now + days * 864e5 : null, out = [];
      for (const to of want) { const have = await access(env, pid, to); if (have) { out.push({ uid: to, member: true }); continue; }
        const id = 'ci_' + rid(10); await db.prepare('INSERT INTO collab_invites (id, project, kind, hash, to_uid, role, levels, scope_item, scope_kind, created_by, created, expires, max_uses, mode) VALUES (?, ?, ?, NULL, ?, ?, ?, NULL, NULL, ?, ?, ?, 1, ?)').bind(id, pid, 'social', to, role, JSON.stringify(levels), uid, now, expires, mode).run();
        await notify(env, to, pid, 'invite', id, 'You were sent ' + acc.pr.name + ' for collaboration'); out.push({ uid: to, id }); }
      return json({ ok: true, mode, invites: out });
    }
    const levels = b.levels && typeof b.levels === 'object' ? cleanLevels(b.levels) : ROLES[role].levels, scope = idOk(b.scope_item) ? b.scope_item : null, days = Math.min(90, Math.max(0, +b.days || 7)), id = 'ci_' + rid(10);
    let to = null, code = null, hash = null;
    if (b.kind === 'social') { to = uidOk(b.toUid) ? b.toUid : null; if (!to && typeof b.toHandle === 'string') { const r = await db.prepare('SELECT uid FROM profiles WHERE handle = ?').bind(b.toHandle.replace(/^@/, '').toLowerCase()).first(); to = r && r.uid; } if (!to) return fail(404, 'No such person'); if (to === uid) return fail(400, "You can't invite yourself");
      const blocked = await db.prepare('SELECT 1 x FROM blocks WHERE (uid = ?1 AND blocked = ?2) OR (uid = ?2 AND blocked = ?1)').bind(uid, to).first().catch(() => null); if (blocked) return fail(404, 'No such person'); }
    else { code = rid(24); hash = await sha(code); }
    const expires = days ? now + days * 864e5 : null; await db.prepare('INSERT INTO collab_invites (id, project, kind, hash, to_uid, role, levels, scope_item, scope_kind, created_by, created, expires, max_uses) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').bind(id, pid, b.kind, hash, to, role, JSON.stringify(levels), scope, scope ? str(b.scope_kind, 20) || 'item' : null, uid, now, expires, b.kind === 'social' ? 1 : (+b.maxUses > 0 ? Math.floor(+b.maxUses) : null)).run();
    await db.prepare('UPDATE collab_invites SET mode = ? WHERE id = ?').bind(mode, id).run();
    if (to) await notify(env, to, pid, 'invite', id, 'You were invited to ' + acc.pr.name + ' as ' + (ROLES[role] ? ROLES[role].name : 'a collaborator'));
    return json({ ok: true, id, code, expires, mode }); // the code is shown once; only its hash is kept
  }
  /* C5: versions the owner sent (v1_base, v2_drums, ...) with their changelog line; who added which to their own library */
  if (rest === 'versions' && m === 'GET') return json({ versions: await versionsOf(env, pid, acc.owner ? null : uid), ...(acc.owner ? { adds: await addsOf(env, pid) } : {}) });
  if (rest === 'versions' && m === 'POST') { const no = ownerOnly(); if (no) return no;
    const b = await readObj(req), last = await db.prepare('SELECT MAX(n) n FROM collab_versions WHERE project = ?').bind(pid).first(), n = ((last && last.n) || 0) + 1;
    const label = String(b.label || '').toLowerCase().replace(/^v\d+_/, '').replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 24) || (n === 1 ? 'base' : 'update'), tag = 'v' + n + '_' + label, id = 'cv_' + rid(9), note = str(b.note, 200);
    await db.prepare('INSERT INTO collab_versions (id, project, n, tag, note, by_uid, at) VALUES (?, ?, ?, ?, ?, ?, ?)').bind(id, pid, n, tag, note, uid, now).run();
    await db.prepare('UPDATE collab_projects SET updated = ?, pk_at = ? WHERE id = ?').bind(now, now, pid).run();
    for (const mm of (await db.prepare("SELECT uid FROM collab_members WHERE project = ? AND state = 'active'").bind(pid).all()).results) await notify(env, mm.uid, pid, 'version', id, acc.pr.name + ': new version ' + tag + (note ? ' (' + note + ')' : ''));
    return json({ ok: true, version: { id, n, tag, note, at: now } }); }
  { const va = rest.match(/^versions\/(cv_[A-Za-z0-9_-]{6,20})\/added$/); if (va && m === 'POST') {
    if (acc.owner) return fail(400, 'This is your own project'); const v = await db.prepare('SELECT * FROM collab_versions WHERE id = ? AND project = ?').bind(va[1], pid).first(); if (!v) return fail(404, 'No such version');
    const r = await db.prepare('INSERT OR IGNORE INTO collab_adds (project, version, uid, at) VALUES (?, ?, ?, ?)').bind(pid, v.id, uid, now).run();
    if (r.meta.changes) { const who = await people(env, [uid]); await notify(env, acc.pr.owner, pid, 'added', uid, (who[uid].name || 'Someone') + ' added ' + v.tag + ' of ' + acc.pr.name + ' to their library'); }
    return json({ ok: true, version: v.tag }); } }
  { const im = rest.match(/^invites\/([A-Za-z0-9_-]{1,64})$/); if (im && m === 'DELETE') { const no = ownerOnly(); if (no) return no;
    const r = await db.prepare("UPDATE collab_invites SET state = 'revoked' WHERE id = ? AND project = ? AND state = 'open'").bind(im[1], pid).run(); return r.meta.changes ? json({ ok: true }) : fail(404, 'No such invite'); } }
  if (rest === 'folders' && m === 'POST') {
    const b = await readObj(req); if (!AREAS.includes(b.area) || b.area === 'tracklist') return fail(400, 'Pick an area with files'); let member = uidOk(b.member) ? b.member : null;
    if (!acc.owner) { if (!(acc.role === 'producer' && b.area === 'instrumentals' && levelOf(acc, 'instrumentals') >= 3)) return fail(403, 'Only the project owner can do this'); member = uid; } // a Producer may start their own folders in Instrumentals
    if (!member) return fail(400, 'Who is this folder for?');
    const mem = await db.prepare("SELECT * FROM collab_members WHERE project = ? AND uid = ? AND state = 'active'").bind(pid, member).first(); if (!mem) return fail(404, 'That person is not in this project');
    if (LV[cleanLevels(jp(mem.levels, {}))[b.area]] < 3) return fail(400, 'That person can not contribute to this area'); const item = idOk(b.item) ? b.item : (mem.scope_item || null);
    const id = 'cf_' + rid(8); await db.prepare('INSERT INTO collab_folders (id, project, area, name, member, item, created, created_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').bind(id, pid, b.area, str(b.name, 80) || 'Folder', member, item, now, uid).run();
    if (acc.owner) await notify(env, member, pid, 'folder', id, 'You have a folder in ' + acc.pr.name + ': ' + (str(b.name, 80) || 'Folder')); return json({ ok: true, id });
  }
  { const fm = rest.match(/^folders\/([A-Za-z0-9_-]{1,64})$/); if (fm) { const no = ownerOnly(); if (no) return no; const f = await db.prepare('SELECT * FROM collab_folders WHERE id = ? AND project = ?').bind(fm[1], pid).first(); if (!f) return fail(404, 'No such folder');
    if (m === 'PUT') { const b = await readObj(req); await db.prepare('UPDATE collab_folders SET locked = ?, name = ? WHERE id = ?').bind('locked' in b ? (b.locked ? 1 : 0) : f.locked, str(b.name, 80) || f.name, f.id).run(); return json({ ok: true }); }
    if (m === 'DELETE') { await db.prepare('DELETE FROM collab_folders WHERE id = ?').bind(f.id).run(); return json({ ok: true }); } } }
  /* ----- contributions ----- */
  if (rest === 'contribs' && m === 'GET') {
    if (acc.owner) return json({ contribs: (await db.prepare("SELECT * FROM collab_contribs WHERE project = ? AND status != 'draft' ORDER BY COALESCE(submitted, created) DESC LIMIT 1000").bind(pid).all()).results.map(c => contribOut(c)) });
    const folders = (await db.prepare('SELECT id FROM collab_folders WHERE project = ? AND member = ? AND locked = 0').bind(pid, uid).all()).results.map(f => f.id);
    return json({ contribs: (await db.prepare('SELECT * FROM collab_contribs WHERE project = ? AND member = ? ORDER BY created DESC LIMIT 500').bind(pid, uid).all()).results.filter(c => folders.includes(c.folder) || c.source === 'openverse').map(c => contribOut(c)) });
  }
  if (rest === 'contribs' && m === 'POST') {
    if (acc.owner) return fail(400, 'Owners change their own project directly');
    const b = await readObj(req), area = b.area; if (!AREAS.includes(area)) return fail(400, 'Unknown area');
    if (levelOf(acc, area) < 3) return fail(404, 'No such project'); // not Contribute here: looks like nothing is here
    const source = b.source === 'openverse' ? 'openverse' : 'folder', item = idOk(b.item) ? b.item : null;
    if (acc.scope && item !== acc.scope) return fail(403, 'This access covers one item only');
    let folder = null; if (source === 'folder') { folder = await db.prepare('SELECT * FROM collab_folders WHERE id = ? AND project = ? AND member = ?').bind(String(b.folder || ''), pid, uid).first();
      if (!folder || folder.area !== area) return fail(404, 'No such folder'); if (folder.locked) return fail(403, 'This folder is locked'); if (folder.item && item !== folder.item && !(acc.scope)) { /* a folder made for one item takes that item's work */ } }
    else if (!acc.scope) return fail(403, 'An open-verse return needs an open-verse grant');
    if (!(await planOk(env, acc.pr.owner))) return fail(402, 'The project owner needs a paid plan for collaboration.');
    const files = (Array.isArray(b.files) ? b.files : []).slice(0, MAX_FILES).map((f, i) => ({ n: i, name: str(f && f.name, 120).replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_') || 'file', size: Math.max(0, Math.min(MAX_FILE, +(f && f.size) || 0)), type: str(f && f.type, 80), part: str(f && f.part, 40), up: 0 }));
    const payload = {}, pl = b.payload && typeof b.payload === 'object' ? b.payload : {};
    if (area === 'tracklist') { if (Array.isArray(pl.order)) payload.order = pl.order.filter(idOk).slice(0, 1000); if (pl.titles && typeof pl.titles === 'object') payload.titles = Object.fromEntries(Object.entries(pl.titles).filter(([k, v]) => idOk(k) && typeof v === 'string').slice(0, 1000).map(([k, v]) => [k, v.slice(0, 200)])); if (pl.credits && typeof pl.credits === 'object') payload.credits = Object.fromEntries(Object.entries(pl.credits).filter(([k]) => idOk(k)).slice(0, 1000).map(([k, v]) => [k, Array.isArray(v) ? v.filter(c => c && typeof c.role === 'string' && typeof c.name === 'string').slice(0, 40).map(c => ({ role: c.role.slice(0, 60), name: c.name.slice(0, 100) })) : []])); if (pl.info && typeof pl.info === 'object') payload.info = Object.fromEntries(Object.entries(pl.info).filter(([, v]) => typeof v === 'string').slice(0, 30).map(([k, v]) => [k.slice(0, 30), v.slice(0, 200)])); }
    if (area === 'lyrics' && pl.lyrics && typeof pl.lyrics === 'object') payload.lyrics = Object.fromEntries(Object.entries(pl.lyrics).filter(([k, v]) => idOk(k) && typeof v === 'string').slice(0, 200).map(([k, v]) => [k, v.slice(0, 20000)]));
    if (!files.length && !Object.keys(payload).length) return fail(400, 'A contribution needs a file or a change');
    const id = 'cc_' + rid(10); await db.prepare('INSERT INTO collab_contribs (id, project, member, role, area, folder, source, src_project, item, what, why, for_what, offset_s, marker, payload, files, status, created) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .bind(id, pid, uid, acc.role, area, folder && folder.id, source, source === 'openverse' && idOk(b.srcProject) ? b.srcProject : null, item || (folder && folder.item) || null, str(b.what, 500), str(b.why, 1000), str(b.forWhat, 200), Number.isFinite(+b.offset) && b.offset !== null && b.offset !== '' ? +b.offset : null, str(b.marker, 200) || null, JSON.stringify(payload), JSON.stringify(files), 'draft', now).run();
    return json({ ok: true, id, files: files.map(f => f.n) });
  }
  { const tk = rest.match(/^contribs\/([A-Za-z0-9_-]{1,64})\/files\/(\d{1,3})\/ticket$/); if (tk && m === 'POST') { // an upload address the app can PUT to without a sign-in header (checked again when it is used)
    const c = await db.prepare('SELECT * FROM collab_contribs WHERE id = ? AND project = ? AND member = ?').bind(tk[1], pid, uid).first(); if (!c || acc.owner || c.status !== 'draft') return fail(404, 'No such contribution');
    return json({ url: '/v1/collab/u/' + await signLink(env, { t: 'up', p: pid, c: c.id, n: +tk[2], u: uid, e: now + 30 * 60e3 }) }); } }
  { const cl = rest.match(/^contribs\/([A-Za-z0-9_-]{1,64})\/links$/); if (cl && m === 'POST') { // play / download links for a contribution's files (owner, or the person who made it)
    const c = await db.prepare('SELECT * FROM collab_contribs WHERE id = ? AND project = ?').bind(cl[1], pid).first(); if (!c || !(await contribOk(env, acc, c, uid))) return fail(404, 'No such contribution'); const out = {};
    for (const f of jp(c.files, [])) if (f.up) out[f.n] = '/v1/collab/s/' + await signLink(env, { t: 'cf', p: pid, c: c.id, n: f.n, u: uid, e: now + 30 * 60e3 }); return json({ links: out }); } }
  { const cm = rest.match(/^contribs\/([A-Za-z0-9_-]{1,64})(?:\/(submit|decide)|\/files\/(\d{1,3}))?$/); if (cm) {
    const c = await db.prepare('SELECT * FROM collab_contribs WHERE id = ? AND project = ?').bind(cm[1], pid).first(); if (!c) return fail(404, 'No such contribution');
    const mine = c.member === uid && !acc.owner;
    const fold = c.folder ? await db.prepare('SELECT locked FROM collab_folders WHERE id = ?').bind(c.folder).first() : null, open = !fold || !fold.locked; // a locked-out collaborator can't touch their folder
    if (!acc.owner && !(mine && open)) return fail(404, 'No such contribution');
    const files = jp(c.files, []);
    if (cm[3] != null && m === 'GET') return contribFileResp(env, acc, c, files.find(x => x.n === +cm[3])) || fail(404, 'No such file');
    if (cm[3] != null && m === 'PUT') return putContribFile(env, req, acc, c, files, +cm[3], uid, { json, fail });
    if (cm[2] === 'submit' && m === 'POST') {
      if (!mine || c.status !== 'draft') return fail(409, 'Already sent'); if (levelOf(acc, c.area) < 3) return fail(403, 'You can no longer contribute here');
      if (!c.what.trim() || !c.why.trim()) { const b = await readObj(req); const what = str(b.what, 500), why = str(b.why, 1000); if (!what || !why) return fail(400, 'Say what you changed and why'); c.what = what; c.why = why; if (typeof b.forWhat === 'string') c.for_what = str(b.forWhat, 200); }
      else { const b = await readObj(req); if (typeof b.what === 'string' && b.what.trim()) c.what = str(b.what, 500); if (typeof b.why === 'string' && b.why.trim()) c.why = str(b.why, 1000); if (typeof b.forWhat === 'string') c.for_what = str(b.forWhat, 200); }
      if (files.some(f => !f.up)) return fail(400, 'Some files have not finished uploading');
      await db.prepare("UPDATE collab_contribs SET status = 'pending', what = ?, why = ?, for_what = ?, submitted = ? WHERE id = ? AND status = 'draft'").bind(c.what, c.why, c.for_what, now, c.id).run(); const who = await people(env, [uid]);
      await notify(env, acc.pr.owner, pid, 'contribution', c.id, (who[uid].name || 'Someone') + ' sent a contribution to ' + acc.pr.name + ': ' + c.what); return json({ ok: true }); }
    if (!cm[2] && cm[3] == null && m === 'DELETE') {
      if (!mine || !['draft', 'pending'].includes(c.status)) return fail(409, 'This can no longer be withdrawn');
      const freed = await removeOnce(env, files.filter(f => f.up).map(f => `users/${acc.pr.owner}/collab/${pid}/c/${c.id}/${f.n}`)); if (freed) await giveBack(env, acc.pr.owner, freed);
      await db.prepare('DELETE FROM collab_contribs WHERE id = ?').bind(c.id).run(); return json({ ok: true }); }
    if (cm[2] === 'decide' && m === 'POST') {
      const no = ownerOnly(); if (no) return no; const b = await readObj(req), act = b.action; if (!['commit', 'keep', 'decline', 'restore'].includes(act)) return fail(400, 'Say commit, keep, decline or restore');
      if (c.status === 'draft') return fail(409, 'Not sent yet'); const hist = jp(c.history, []), all = partIds(c), done = jp(c.parts_done, []);
      if (act === 'restore') { hist.push({ at: now, action: 'restore', by: uid, note: str(b.note, 200) }); await db.prepare('UPDATE collab_contribs SET history = ? WHERE id = ?').bind(JSON.stringify(hist), c.id).run(); return json({ ok: true, status: c.status }); }
      if (c.status === 'declined' && act !== 'decline') return fail(409, 'This was declined'); if (c.status === 'committed') return fail(409, 'Already committed (use restore to go back to an earlier version)');
      let status = c.status, pd = done; const parts = Array.isArray(b.parts) && b.parts.length ? [...new Set(b.parts.map(String))] : all;
      if (act === 'commit') { if (parts.some(x => !all.includes(x))) return fail(400, 'Unknown part'); pd = [...new Set([...done, ...parts])]; status = all.every(x => pd.includes(x)) ? 'committed' : 'partial'; }
      else if (act === 'keep') status = 'kept'; else status = 'declined';
      hist.push({ at: now, action: act, by: uid, parts: act === 'commit' ? parts : undefined, overwrite: act === 'commit' && b.overwrite === true ? true : undefined }); // Overwrite only when the owner says so
      await db.prepare('UPDATE collab_contribs SET status = ?, parts_done = ?, history = ?, decided = ? WHERE id = ?').bind(status, JSON.stringify(pd), JSON.stringify(hist), now, c.id).run();
      await notify(env, c.member, pid, 'decision', c.id, 'Your contribution to ' + acc.pr.name + ' was ' + (act === 'commit' ? (status === 'partial' ? 'partly committed' : 'committed') : act === 'keep' ? 'kept as a version' : 'declined')); return json({ ok: true, status, partsDone: pd }); }
  } }
  return fail(404, 'Not found');
}

/* a contribution's file: the owner, or the person who made it while their folder is open */
async function contribOk(env, acc, c, uid) { if (acc.owner) return true; if (c.member !== uid) return false; const f = c.folder ? await env.DB.prepare('SELECT locked FROM collab_folders WHERE id = ?').bind(c.folder).first() : null; return !f || !f.locked; }
async function contribFileResp(env, acc, c, f) { if (!f || !f.up) return null; const o = await env.FILES.get(`users/${acc.pr.owner}/collab/${acc.pr.id}/c/${c.id}/${f.n}`); if (!o) return null;
  return new Response(o.body, { headers: { 'content-type': safeType(f.type), ...SAFE, 'content-length': String(o.size), 'access-control-allow-origin': '*', 'cache-control': 'private, no-store', 'x-file-name': encodeURIComponent(f.name) } }); }
/* one file of a draft contribution goes up. It counts against the OWNER's storage; the real size is measured, never the one the request claims. */
async function putContribFile(env, req, acc, c, files, n, uid, { json, fail }) {
  const mine = c.member === uid && !acc.owner; if (!mine || c.status !== 'draft') return fail(403, 'This contribution is not open for files'); if (levelOf(acc, c.area) < 3) return fail(403, 'You can no longer contribute here');
  const f = files.find(x => x.n === n); if (!f) return fail(404, 'No such file'); if (await hit(env, uid + ':collab-up', 300, 3600e3)) return fail(429, 'Slow down a little');
  let len = +req.headers.get('content-length'), buf = null; if (!(len > 0)) { buf = await req.arrayBuffer(); len = buf.byteLength; }
  if (len > f.size + 1024 || len > MAX_FILE) return fail(413, 'That file is bigger than it said');
  const pid = acc.pr.id, oa = await account(env, acc.pr.owner), key = `users/${acc.pr.owner}/collab/${pid}/c/${c.id}/${f.n}`, old = await env.FILES.head(key), grow = len - (old ? old.size : 0);
  if (!(await planOk(env, acc.pr.owner))) return fail(402, 'The project owner needs a paid plan for collaboration.');
  if (!(await take(env, acc.pr.owner, grow, limitOf(oa)))) return fail(413, "The project owner's cloud storage is full"); // a collaborator's uploads count against the OWNER's storage
  let w = null; try { w = await env.FILES.put(key, buf || req.body, { httpMetadata: { contentType: safeType(f.type) } }); } finally { if (!w) await giveBack(env, acc.pr.owner, grow); }
  if (w.size > len && !(await take(env, acc.pr.owner, w.size - len, limitOf(oa)))) { await env.FILES.delete(key); await giveBack(env, acc.pr.owner, len - (old ? old.size : 0)); return fail(413, 'That file is bigger than it said'); }
  if (grow < 0) await giveBack(env, acc.pr.owner, -grow); else if (w.size < len) await giveBack(env, acc.pr.owner, len - w.size);
  f.up = 1; f.size = w.size; await env.DB.prepare('UPDATE collab_contribs SET files = ?, bytes = ? WHERE id = ?').bind(JSON.stringify(files), files.reduce((x, y) => x + (y.up ? y.size : 0), 0), c.id).run(); return json({ ok: true });
}

async function versionsOf(env, pid, uid) { const rows = (await env.DB.prepare('SELECT v.*, (SELECT COUNT(*) FROM collab_adds a WHERE a.version = v.id) adds' + (uid ? ', EXISTS(SELECT 1 FROM collab_adds a WHERE a.version = v.id AND a.uid = ?2) mine' : '') + ' FROM collab_versions v WHERE v.project = ?1 ORDER BY v.n').bind(...(uid ? [pid, uid] : [pid])).all().catch(() => ({ results: [] }))).results || [];
  return rows.map(v => ({ id: v.id, n: v.n, tag: v.tag, note: v.note, at: v.at, adds: v.adds, ...(uid ? { added: !!v.mine } : {}) })); }
async function addsOf(env, pid) { const rows = (await env.DB.prepare('SELECT a.*, v.tag FROM collab_adds a JOIN collab_versions v ON v.id = a.version WHERE a.project = ? ORDER BY a.at DESC LIMIT 500').bind(pid).all().catch(() => ({ results: [] }))).results || [], who = await people(env, rows.map(r => r.uid));
  return rows.map(r => ({ who: who[r.uid], version: r.version, tag: r.tag, at: r.at })); }
async function inviteByCode(env, code) { code = String(code || '').trim().split('/').pop().replace(/[^A-Za-z0-9_-]/g, ''); if (code.length < 10) return null; return env.DB.prepare('SELECT * FROM collab_invites WHERE hash = ?').bind(await sha(code)).first(); }
/* null if the invite can be used by this person; otherwise [status, words]. A revoked, used, declined or expired invite is gone. */
function inviteProblem(inv, uid) {
  if (!inv) return [404, 'This invite is not valid'];
  if (inv.state === 'revoked') return [410, 'This invite was revoked'];
  if (inv.state !== 'open' || (inv.max_uses && inv.uses >= inv.max_uses)) return [410, 'This invite has already been used'];
  if (inv.expires && inv.expires < Date.now()) return [410, 'This invite has expired'];
  if (inv.kind === 'social' && inv.to_uid !== uid) return [404, 'This invite is not valid'];
  return null;
}

/* remove a member: they lose every route at once, their folders lock, and, if asked, their own contributions are copied into their account */
export async function removeMember(env, pr, uid, copy) {
  const db = env.DB, now = Date.now(); await db.prepare("UPDATE collab_members SET state = 'removed', ended = ? WHERE project = ? AND uid = ? AND state = 'active'").bind(now, pr.id, uid).run();
  await db.prepare('UPDATE collab_folders SET locked = 1 WHERE project = ? AND member = ?').bind(pr.id, uid).run(); await db.prepare("UPDATE collab_invites SET state = 'revoked' WHERE project = ? AND to_uid = ? AND state = 'open'").bind(pr.id, uid).run();
  let copied = 0, failed = 0;
  if (copy) { const rows = (await db.prepare("SELECT * FROM collab_contribs WHERE project = ? AND member = ? AND status != 'draft'").bind(pr.id, uid).all()).results, acct = await account(env, uid), out = [];
    for (const c of rows) for (const f of jp(c.files, [])) { if (!f.up) continue; const src = await env.FILES.get(`users/${pr.owner}/collab/${pr.id}/c/${c.id}/${f.n}`); if (!src) continue; const key = `cc-${c.id}-${f.n}`;
      if (!(await take(env, uid, src.size, limitOf(acct)))) { failed++; continue; } await env.FILES.put(`users/${uid}/files/${key}`, src.body, { httpMetadata: { contentType: safeType(f.type) } }); out.push({ key, name: f.name, size: src.size, area: c.area, what: c.what }); copied++; }
    if (out.length) await db.prepare('INSERT INTO collab_copies (id, uid, project, project_name, files, created) VALUES (?, ?, ?, ?, ?, ?)').bind('co_' + rid(8), uid, pr.id, pr.name, JSON.stringify(out), now).run(); }
  await notify(env, uid, pr.id, 'removed', null, 'You were removed from ' + pr.name + (copied ? '. A copy of your work was sent to you.' : '')); return { copied, failed };
}

/* ---------- the admin panel: see projects, members, roles, invites; revoke links; remove a member. Never file contents or area data. ---------- */
export async function collabAdminRoute(env, p, m, body, { json, fail }) {
  if (!p.startsWith('/v1/admin/collab')) return null; const db = env.DB;
  if (p === '/v1/admin/collab/settings') { if (m === 'POST') { if (typeof body.on !== 'boolean') return fail(400, 'Say on: true or false'); await db.prepare("INSERT INTO settings (key, value) VALUES ('collab', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").bind(JSON.stringify({ on: body.on })).run(); } return json({ on: await collabOn(env) }); }
  if (p === '/v1/admin/collab' && m === 'GET') {
    const rows = (await db.prepare("SELECT p.*, (SELECT COUNT(*) FROM collab_members WHERE project = p.id AND state = 'active') members, (SELECT COUNT(*) FROM collab_invites WHERE project = p.id AND state = 'open' AND (expires IS NULL OR expires > ?1)) invites, (SELECT COUNT(*) FROM collab_contribs WHERE project = p.id AND status != 'draft') contribs, (SELECT COUNT(*) FROM collab_contribs WHERE project = p.id AND status IN ('pending','partial')) pending, (SELECT COALESCE(SUM(bytes), 0) FROM collab_contribs WHERE project = p.id) bytes FROM collab_projects p ORDER BY p.updated DESC LIMIT 500").bind(Date.now()).all()).results, who = await people(env, rows.map(r => r.owner));
    return json({ on: await collabOn(env), projects: rows.map(r => ({ id: r.id, name: r.name, kind: r.kind || 'project', parent: r.parent || null, owner: who[r.owner], members: r.members, invites: r.invites, contribs: r.contribs, pending: r.pending, bytes: r.bytes, updated: r.updated })) }); }
  { const dm = p.match(/^\/v1\/admin\/collab\/([A-Za-z0-9_-]{1,64})\/delete$/); if (dm && m === 'POST') { // take a project (and, for a folder, the projects in it) down: members lose access at once, the stored areas and uploads go
    const pr = await db.prepare('SELECT * FROM collab_projects WHERE id = ?').bind(dm[1]).first(); if (!pr) return fail(404, 'No such project');
    const ids = [pr.id, ...(pr.kind === 'folder' ? (await db.prepare('SELECT id FROM collab_projects WHERE parent = ?').bind(pr.id).all()).results.map(r => r.id) : [])];
    for (const id of ids) { for (const t of ['collab_members', 'collab_invites', 'collab_files', 'collab_folders', 'collab_contribs', 'collab_notifs', 'collab_versions', 'collab_adds']) await db.prepare(`DELETE FROM ${t} WHERE project = ?`).bind(id).run().catch(() => null);
      await db.prepare('DELETE FROM collab_projects WHERE id = ?').bind(id).run();
      if (env.FILES) { let cur; do { const l = await env.FILES.list({ prefix: `collab/${id}/`, cursor: cur }); if (l.objects.length) await env.FILES.delete(l.objects.map(o => o.key)); cur = l.truncated ? l.cursor : null; } while (cur); } }
    return json({ ok: true, removed: ids.length }); } }
  const am = p.match(/^\/v1\/admin\/collab\/([A-Za-z0-9_-]{1,64})(?:\/(invites\/([A-Za-z0-9_-]{1,64})\/revoke|members\/([A-Za-z0-9]{6,128})\/remove))?$/); if (!am) return null;
  const pr = await db.prepare('SELECT * FROM collab_projects WHERE id = ?').bind(am[1]).first(); if (!pr) return fail(404, 'No such project');
  if (!am[2] && m === 'GET') { // names, roles, counts and metadata only: no area data, no files, no what/why text beyond the headline
    const mem = (await db.prepare('SELECT * FROM collab_members WHERE project = ? ORDER BY joined').bind(pr.id).all()).results, inv = (await db.prepare('SELECT * FROM collab_invites WHERE project = ? ORDER BY created DESC LIMIT 200').bind(pr.id).all()).results;
    const con = (await db.prepare('SELECT member, status, COUNT(*) n, COALESCE(SUM(bytes), 0) bytes FROM collab_contribs WHERE project = ? AND status != ? GROUP BY member, status').bind(pr.id, 'draft').all()).results, who = await people(env, [pr.owner, ...mem.map(x => x.uid), ...inv.map(i => i.to_uid)]);
    return json({ id: pr.id, name: pr.name, kind: pr.kind || 'project', parent: pr.parent || null, owner: who[pr.owner], members: mem.map(x => ({ ...who[x.uid], role: x.role, state: x.state, scope: x.scope_item || null, joined: x.joined, contribs: con.filter(c => c.member === x.uid).reduce((s, c) => s + c.n, 0), bytes: con.filter(c => c.member === x.uid).reduce((s, c) => s + c.bytes, 0) })),
      versions: await versionsOf(env, pr.id, null), adds: await addsOf(env, pr.id),
      invites: inv.map(i => ({ id: i.id, kind: i.kind, mode: i.mode === 'copy' ? 'copy' : 'live', role: i.role, state: i.state, to: i.to_uid ? who[i.to_uid] : null, created: i.created, expires: i.expires, uses: i.uses })), contribs: con }); }
  if (am[3] && m === 'POST') { const r = await db.prepare("UPDATE collab_invites SET state = 'revoked' WHERE id = ? AND project = ? AND state = 'open'").bind(am[3], pr.id).run(); return r.meta.changes ? json({ ok: true }) : fail(404, 'No such open invite'); }
  if (am[4] && m === 'POST') { const mem = await db.prepare("SELECT 1 x FROM collab_members WHERE project = ? AND uid = ? AND state = 'active'").bind(pr.id, am[4]).first(); if (!mem) return fail(404, 'No such member'); return json({ ok: true, ...(await removeMember(env, pr, am[4], false)) }); }
  return null;
}
