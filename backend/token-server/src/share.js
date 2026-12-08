// Link sharing: a song or a whole project gets a link that plays in any browser (modelled on untitled.stream's share window).
// The audio and cover stay in the owner's cloud (R2 users/<uid>/files/<key>); a share only points at them.
//   Owner (signed in, owner only):
//     POST   /v1/shares {kind, ref, title, artist, cover, items, allowDownload, requireAccount, skin}
//                                       make the share for a song or project, or return the one that exists for that ref
//                                       (its title, cover and songs are brought up to date when sent; its settings are not)
//     GET    /v1/shares?ref=&kind=      look up the share for a song or project ({share: null} if there is none)
//     GET    /v1/shares?mode=live|all   every live album link you have (all: project links too; bh-sharemode: the app keeps them up to date after a sync)
//     PATCH  /v1/shares/:id {...}       change settings or songs (PUT and POST do the same: the desktop shell only sends GET/POST/PUT/DELETE)
//     POST   /v1/shares/:id/reset       a new address: the old link stops working
//     DELETE /v1/shares/:id             turn the link off: it is deleted. For UNDO_MS the owner can undo it (PATCH {disabled: false});
//                                       after that the row is removed and the address is gone for good
//   Public:
//     GET  /s/:id                       the share page (cover, play, waveform with seek, tracklist, download)
//     GET  /s/:id/meta                  JSON for the page (never cached; with a sign-in token it also returns a play pass)
//     GET  /s/:id/a/:n                  song n, with HTTP Range (seeking): its MP3 streaming copy (s:<key>, bh-stream) when the
//                                       owner's app has made one, else the original
//     GET  /s/:id/cover                 the cover (cacheable)
//     GET  /s/:id/d/:n                  download song n (only when downloads are allowed): always the original file. The page
//                                       turns an MP3 original into a WAV before saving it (src/wav.js); other files save as they are
//     POST /s/:id/play {n}              count a play
// Selections (bh-sharepick): a project can also have links for some of it. POST /v1/shares {kind:'project', ref, sel, items}
// with sel {mode:'discs', discs:[disc names]} or {mode:'custom', ids:[song ids in order]} always makes a new link (sel_id,
// migration 017); items is the whole project and the server keeps only the chosen part, every time songs are sent (POST or
// PATCH), so disc links follow their discs and custom links keep their songs and order (songs no longer there drop out).
// GET /v1/shares?ref=&kind= returns the whole-project link as share, and every link for that ref (selections too) as shares.
// Folders (bh-folders): kind 'folder' shares a whole folder with one link. items are every song of every project in it, in
// order, each with g (the index of its project); folder (migration 013) is JSON {groups: [{id, title, artist, cover}], icon}.
// The page lists the projects (cover, title, play); each plays its songs in order. /s/:id/cover/:g is project g's cover.
// Limits (bh-links2): at most LINK_MAX live links per song / project / folder (the whole link and the links for parts together).
// A link for a part that already has one (the same discs, or the same songs in the same order) is that link again, not a new one.
// Permissions, per link, set when it is made and changeable after: play (always), allowDownload, allowAdd (add to library),
// allowCollab (the page offers Ask to collaborate: POST /s/:id/ask {note} puts a request in the owner's Notifications > Projects).
// The page and every route check them: /d/ needs allowDownload, /v1/shares/:id/add needs allowAdd, /ask needs allowCollab.
// "Only people signed in" (require_account): the audio, download and play routes need a sign-in token or the
// short-lived signed pass from /meta (an audio element can't send a header), same idea as streamLink in index.js.
// Downloads off (bh-sec3): /a/ only ever plays the MP3 streaming copy (or an original that is an MP3 itself, which is what
// would be streamed anyway), never a lossless original, with Content-Disposition: inline and no-store. The limit that stays:
// anything a browser can play can be recorded or saved by someone determined; "downloads off" means no file and no full-quality copy.
// Modes (bh-sharemode, migration 045): a project link is 'project' (Share as project: people get their own copy to edit, through
// /v1/shares/:id/add; files come with it) or 'live' (Share as live album: people follow it read-only, see src/follow.js; it is never
// copied, so /add refuses it and allow_add stays 0). A whole-project link is one per mode. Song and folder links have mode ''.
// Plays (bh-sec3): counted once per listener (signed-in uid, else IP) per song per 30 minutes, and at most 600 an hour per IP.
import { wavBytes, mp3Rate, toWav } from './wav.js';
import { hit, clientIp, parseRange } from './limits.js';
import { inkGuardJS } from './inkguard.js'; // bh-contrast: text checks the background it sits on (the blurred cover)
import { addRoute } from './addlib.js'; // bh-addlib: Add to library (POST /v1/shares/:id/add)
import { followShare, followsRoute } from './follow.js'; // bh-sharemode: live albums (POST /v1/shares/:id/follow, /v1/follows)
const keyOk = k => typeof k === 'string' && /^[A-Za-z0-9:_.-]{1,120}$/.test(k);
const idOk = s => /^[A-Za-z0-9_-]{10,12}$/.test(s);
const SKINS = ['crystal', 'dk', 'nightshift', 'glassred', 'unnamed', 'pudding', 'soundboard', 'classic'], SKINS_GONE = ['chrome', 'visualizer', 'aluminum', 'cadet', 'aero']; /* deleted styles read as Movie */
const skinFix = s => SKINS_GONE.includes(s) ? 'dk' : s;
const b64u = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64u = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), c => c.charCodeAt(0));
const LINK_MAX = 2, UNDO_MS = 60e3; /* bh-links2 */
const SMODES = ['project', 'live']; /* bh-sharemode */
const newId = () => b64u(crypto.getRandomValues(new Uint8Array(8))); // 11 url-safe characters
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const MIME = { mp3: 'audio/mpeg', wav: 'audio/wav', m4a: 'audio/mp4', aac: 'audio/aac', flac: 'audio/flac', ogg: 'audio/ogg', opus: 'audio/ogg', aiff: 'audio/aiff', aif: 'audio/aiff', webm: 'audio/webm' };
const EXT = { 'audio/mpeg': 'mp3', 'audio/mp3': 'mp3', 'audio/wav': 'wav', 'audio/x-wav': 'wav', 'audio/wave': 'wav', 'audio/mp4': 'm4a', 'audio/x-m4a': 'm4a', 'audio/aac': 'aac', 'audio/flac': 'flac', 'audio/x-flac': 'flac', 'audio/ogg': 'ogg', 'audio/aiff': 'aiff', 'audio/x-aiff': 'aiff', 'audio/webm': 'webm' };

/* ---------- play passes: signed, short-lived, tied to the share's current address ---------- */
let passKey = null;
async function mac(env) { if (!passKey) { const { d } = JSON.parse(env.TOKEN_KEY); passKey = await crypto.subtle.importKey('raw', await crypto.subtle.digest('SHA-256', new TextEncoder().encode('share:' + d)), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']); } return passKey; }
async function passMake(env, id, uid) { const body = b64u(new TextEncoder().encode(JSON.stringify({ s: id, u: uid, e: Date.now() + 6 * 3600e3 }))); return body + '.' + b64u(await crypto.subtle.sign('HMAC', await mac(env), new TextEncoder().encode(body))); }
async function passCheck(env, t, id) { const [body, sig] = String(t || '').split('.'); if (!sig) return false; let ok = false; try { ok = await crypto.subtle.verify('HMAC', await mac(env), unb64u(sig), new TextEncoder().encode(body)); } catch (e) { } if (!ok) return false; try { const x = JSON.parse(new TextDecoder().decode(unb64u(body))); return x.s === id && x.e > Date.now(); } catch (e) { return false; } }

/* ---------- input ---------- */
const str = (v, n) => String(v == null ? '' : v).replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, n);
const flag = (b, ...names) => { for (const n of names) if (n in b) return b[n] ? 1 : 0; return undefined; };
function cleanItems(raw) {
  if (!Array.isArray(raw)) return null;
  const out = []; for (const x of raw.slice(0, 300)) { if (!x || !keyOk(x.key)) return null;
    const it = { id: str(x.id || x.key, 64), title: str(x.title, 200) || 'Untitled', key: x.key, dur: Math.max(0, Math.min(86400, +x.dur || 0)) };
    if (typeof x.w === 'string' && /^[A-Za-z0-9_-]{8,400}$/.test(x.w)) it.w = x.w; // waveform: one character per bar, 0-63
    if (typeof x.ext === 'string' && /^[a-z0-9]{1,5}$/i.test(x.ext)) it.ext = x.ext.toLowerCase();
    if (x.g != null) { if (!Number.isInteger(x.g) || x.g < 0 || x.g > 99) return null; it.g = x.g; } // folder links: which project
    if (typeof x.d === 'string' && x.d.trim()) it.d = str(x.d, 60); // disc name (projects with more than one disc)
    out.push(it); }
  return out;
}
/* ---------- selections (bh-sharepick) ---------- */
function cleanSel(raw) {
  if (!raw || typeof raw !== 'object') return null; const uniq = (a, n, max) => Array.isArray(a) ? [...new Set(a.map(x => str(x, n)).filter(Boolean))].slice(0, max) : [];
  if (raw.mode === 'discs') { const d = uniq(raw.discs, 60, 50); return d.length ? { mode: 'discs', discs: d } : null; }
  if (raw.mode === 'custom') { const ids = uniq(raw.ids, 64, 300); return ids.length ? { mode: 'custom', ids } : null; }
  return null;
}
function applySel(sel, items) { // the part of the project's songs a selection link shares
  if (sel.mode === 'discs') return items.filter(x => x.d && sel.discs.includes(x.d));
  const by = new Map(items.map(x => [x.id, x])); return sel.ids.filter(i => by.has(i)).map(i => { const x = { ...by.get(i) }; delete x.d; return x; }); // a playlist: no disc headers
}
const parseSel = s => { try { return s && s.sel ? JSON.parse(s.sel) : null; } catch (e) { return null; } };
/* ---------- folders (bh-folders) ---------- */
const FGLYPHS = ['folder', 'music', 'disc', 'headphones', 'mic', 'star', 'heart', 'bolt', 'moon', 'flame'];
function cleanIcon(x) { // {color, e} (an emoji) or {color, g} (one of the glyphs); anything else: none
  if (!x || typeof x !== 'object' || !/^#[0-9a-f]{6}$/i.test(x.color || '')) return null;
  if (typeof x.e === 'string' && x.e.trim() && x.e.length <= 16 && !/[\u0000-\u001f<>&"'`\\]/.test(x.e)) return { color: x.color.toLowerCase(), e: x.e.trim() };
  if (FGLYPHS.includes(x.g)) return { color: x.color.toLowerCase(), g: x.g };
  return null;
}
function cleanFolder(raw, items) { // the projects of a folder link; every song must point at one of them
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.groups) || !raw.groups.length || raw.groups.length > 100) return null;
  const groups = []; for (const x of raw.groups) { if (!x || typeof x !== 'object') return null; if (x.cover != null && !keyOk(x.cover)) return null;
    groups.push({ id: str(x.id, 64), title: str(x.title, 200) || 'Untitled', artist: str(x.artist, 200), cover: x.cover || null, ...(typeof x.rel === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(x.rel) ? { rel: x.rel } : {}) }); } /* bh-albfold: rel, a Store album (no songs on the link: a Store link) */
  if (items && !items.every(i => i.g != null && i.g < groups.length)) return null;
  return { groups, icon: cleanIcon(raw.icon) };
}
const parseFolder = s => { try { const f = JSON.parse(s.folder || 'null'); return f && Array.isArray(f.groups) ? f : null; } catch (e) { return null; } };
/* ---------- end folders ---------- */
async function missingKeys(env, uid, keys) { // every file a share points at must be in this owner's cloud
  const u = [...new Set(keys.filter(Boolean))], gone = [];
  for (let i = 0; i < u.length; i += 50) { const part = u.slice(i, i + 50), heads = await Promise.all(part.map(k => env.FILES.head(`users/${uid}/files/${k}`))); heads.forEach((h, j) => { if (!h) gone.push(part[j]); }); }
  return gone;
}
const parseItems = s => { try { const a = JSON.parse(s.items || '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; } };
const ownerView = (s, origin) => ({ id: s.id, url: origin + '/s/' + s.id, kind: s.kind, ref: s.ref, title: s.title, artist: s.artist, coverKey: s.cover_key || null, logoKey: s.logo_key || null, items: parseItems(s), allowDownload: !!s.allow_download, requireAccount: !!s.require_account, allowAdd: !!s.allow_add, allowCollab: !!s.allow_collab, mode: s.mode || '', ...(s.album ? { album: true } : {}), disabled: !!s.disabled, plays: s.plays || 0, skin: skinFix(s.skin) || 'crystal', created: s.created, updated: s.updated, sel: parseSel(s), ...(s.kind === 'folder' ? { folder: parseFolder(s) } : {}) });

/* ---------- R2 file with Range ---------- */
async function serveFile(env, req, key, extra = {}) {
  const head = await env.FILES.head(key); if (!head) return null;
  const size = head.size, R = parseRange(req.headers.get('range'), size), ct = extra.type || (head.httpMetadata && head.httpMetadata.contentType) || 'application/octet-stream';
  const base = { 'content-type': ct, 'x-content-type-options': 'nosniff', 'content-security-policy': "default-src 'none'; sandbox", 'accept-ranges': 'bytes', 'access-control-allow-origin': '*', 'cache-control': extra.cache || 'private, max-age=300', ...(head.httpEtag ? { etag: head.httpEtag } : {}), ...(extra.headers || {}) };
  if (R) {
    const { start, end } = R;
    if (R.bad) return new Response(null, { status: 416, headers: { ...base, 'content-range': `bytes */${size}` } });
    const obj = req.method === 'HEAD' ? null : await env.FILES.get(key, { range: { offset: start, length: end - start + 1 } });
    return new Response(obj ? obj.body : null, { status: 206, headers: { ...base, 'content-range': `bytes ${start}-${end}/${size}`, 'content-length': String(end - start + 1) } });
  }
  const obj = req.method === 'HEAD' ? null : await env.FILES.get(key);
  return new Response(obj ? obj.body : null, { headers: { ...base, 'content-length': String(size) } });
}

export async function shareRoute(req, env, { json, fail, firebaseUser }) {
  const url = new URL(req.url), p = url.pathname, m = req.method, origin = url.origin;
  if (!p.startsWith('/v1/shares') && !p.startsWith('/s/') && !/^\/v1\/follows(\/|$)/.test(p)) return null;
  if (m === 'OPTIONS') return new Response(null, { headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization, content-type, range', 'access-control-allow-methods': 'GET, HEAD, POST, PUT, PATCH, DELETE' } });
  const nocache = r => { r.headers.set('cache-control', 'no-store'); return r; };

  if (p.startsWith('/v1/follows')) { const user = await firebaseUser(req, env); if (!user) return fail(401, 'Sign in first'); return followsRoute(req, env, user, origin, { json, fail, passMake }); } /* bh-sharemode */
  /* ---------- owner ---------- */
  if (p.startsWith('/v1/shares')) {
    const user = await firebaseUser(req, env); if (!user) return fail(401, 'Sign in first');
    if (!env.FILES) return fail(503, 'Cloud storage is not switched on');
    const body = ['POST', 'PUT', 'PATCH'].includes(m) ? await req.json().catch(() => ({})) || {} : {};
    if (p === '/v1/shares' && m === 'GET') {
      const ref = str(url.searchParams.get('ref'), 64), kind = url.searchParams.get('kind');
      if (!ref && ['live', 'all'].includes(url.searchParams.get('mode'))) { /* bh-sharemode: every live album link of yours (all: and project links), so your app keeps them up to date */
        const all = (await env.DB.prepare("SELECT * FROM shares WHERE uid = ? AND kind = 'project' AND mode IN ('live', ?) AND disabled = 0 ORDER BY created LIMIT 200").bind(user.uid, url.searchParams.get('mode') === 'all' ? 'project' : 'live').all()).results || [];
        return nocache(json({ shares: all.map(x => ownerView(x, origin)) })); }
      if (!ref) return fail(400, 'Say which song or project');
      await purge(env, user.uid);
      const all = (await env.DB.prepare('SELECT * FROM shares WHERE uid = ? AND ref = ? AND disabled = 0' + (kind ? ' AND kind = ?' : '') + ' ORDER BY created LIMIT 100').bind(...[user.uid, ref, ...(kind ? [kind] : [])]).all()).results || []; /* a link turned off is deleted: never listed */
      const s = all.find(x => !x.sel_id); // the whole song / project / folder; selections are listed in shares
      return nocache(json({ share: s ? ownerView(s, origin) : null, shares: all.map(x => ownerView(x, origin)) }));
    }
    if (p === '/v1/shares' && m === 'POST') {
      const kind = ['project', 'track', 'folder'].includes(body.kind) ? body.kind : null, ref = str(body.ref, 64); if (!kind || !ref) return fail(400, 'Say what to share (a song, a project or a folder)');
      const sel = body.sel == null ? null : cleanSel(body.sel); if (body.sel != null && (!sel || kind !== 'project')) return fail(400, 'Specify the discs or songs to share');
      if (body.mode != null && (kind !== 'project' || !SMODES.includes(body.mode))) return fail(400, 'Share a project as a project or as a live album'); /* bh-sharemode */
      const smode = kind === 'project' ? body.mode || null : '';
      await purge(env, user.uid);
      const mq = smode ? ' AND mode = ?' : '', mb = smode ? [smode] : []; /* bh-sharemode: with a mode, that mode's link; without one (older apps), the first */
      let old = sel ? await env.DB.prepare('SELECT * FROM shares WHERE uid = ? AND kind = ? AND ref = ? AND sel = ? AND disabled = 0' + mq + ' ORDER BY created LIMIT 1').bind(user.uid, kind, ref, JSON.stringify(sel), ...mb).first() /* bh-links2: the same part again is the same link */
        : await env.DB.prepare("SELECT * FROM shares WHERE uid = ? AND kind = ? AND ref = ? AND sel_id = ''" + mq + ' ORDER BY disabled, created LIMIT 1').bind(user.uid, kind, ref, ...mb).first();
      if (old && old.disabled) { await env.DB.prepare('DELETE FROM shares WHERE id = ?').bind(old.id).run(); old = null; } /* turned off = deleted: a new link gets a new address */
      let items = body.items == null ? null : cleanItems(body.items); if (body.items != null && !items) return fail(400, 'The song list is invalid');
      if (sel) { if (!items) return fail(400, 'Send the project’s songs'); items = applySel(sel, items); if (!items.length) return fail(400, 'None of the songs you picked are in this project'); }
      if (!old && !(items && items.length)) return fail(400, 'There is nothing to share. Add songs first.');
      if (kind === 'track' && items && items.length !== 1) return fail(400, 'A song link shares one song');
      let folder; if (kind === 'folder') { if (items || body.folder != null) { folder = cleanFolder(body.folder, items || parseItems(old)); if (!folder) return fail(400, 'The folder’s project list looks wrong'); } } else if (items) items.forEach(x => { delete x.g; });
      const cover = body.cover === undefined ? undefined : body.cover && keyOk(body.cover) ? body.cover : null;
      const logo = body.logo === undefined ? undefined : body.logo && keyOk(body.logo) ? body.logo : null; /* bh-plogo: the project's logo, shown above the song list */
      const gone = await missingKeys(env, user.uid, [...(items || []).map(x => x.key), cover, logo, ...(folder ? folder.groups.map(g => g.cover) : [])]); if (gone.length) return json({ error: 'Some files have not been uploaded to your cloud.', missing: gone }, 409);
      const now = Date.now(), skin = SKINS.includes(body.skin) ? body.skin : SKINS_GONE.includes(body.skin) ? 'dk' : undefined;
      if (old) { // already shared: bring its title, cover and songs up to date, keep its settings
        const merged = items ? keepWaves(items, parseItems(old)) : null;
        await env.DB.prepare('UPDATE shares SET title = ?, artist = ?, cover_key = ?, logo_key = ?, items = ?, skin = ?, folder = ?, updated = ? WHERE id = ?').bind(body.title != null ? str(body.title, 200) : old.title, body.artist != null ? str(body.artist, 200) : old.artist, cover === undefined ? old.cover_key : cover, logo === undefined ? old.logo_key || null : logo, merged ? JSON.stringify(merged) : old.items, skin || old.skin, folder ? JSON.stringify(folder) : old.folder || null, now, old.id).run();
        return json({ share: ownerView(await env.DB.prepare('SELECT * FROM shares WHERE id = ?').bind(old.id).first(), origin), existing: true });
      }
      { const live = await env.DB.prepare('SELECT COUNT(*) n FROM shares WHERE uid = ? AND kind = ? AND ref = ? AND disabled = 0').bind(user.uid, kind, ref).first(); /* bh-links2: two links at most */
        if (live && live.n >= LINK_MAX) return json({ error: 'You can have two links for this. Turn one off first.', limit: LINK_MAX }, 409); }
      /* bh-sharemode: a project link is a project (copy) or a live album. Older apps send no mode: Add to library on means a project.
         A project link gives a copy with its files, so Add to library and Downloads start on unless sent; a live album is never copied. */
      const fa = flag(body, 'allowAdd', 'allow_add'), fd = flag(body, 'allowDownload', 'allow_download'), mode = kind !== 'project' ? '' : smode || (fa ? 'project' : 'live');
      const afold = kind === 'folder' && body.album === true; /* bh-albfold: an album folder's link gives copies, like an album's */
      const addOn = mode === 'live' ? 0 : fa !== undefined ? fa : (mode === 'project' && smode) || afold ? 1 : 0, dlOn = fd !== undefined ? fd : (mode === 'project' && smode) || afold ? 1 : 0;
      for (let i = 0; i < 5; i++) { const id = newId();
        const r = await env.DB.prepare('INSERT OR IGNORE INTO shares (id, uid, kind, ref, title, artist, cover_key, logo_key, items, allow_download, require_account, allow_add, allow_collab, disabled, created, updated, plays, skin, folder, sel, sel_id, mode, album) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, 0, ?, ?, ?, ?, ?, ?)')
          .bind(id, user.uid, kind, ref, str(body.title, 200) || (items[0] && items[0].title) || 'Untitled', str(body.artist, 200), cover || null, logo || null, JSON.stringify(items), dlOn, flag(body, 'requireAccount', 'require_account') || 0, addOn /* bh-addlib */, flag(body, 'allowCollab', 'allow_collab') || 0 /* bh-links2 */, now, now, skin || 'crystal', folder ? JSON.stringify(folder) : null, sel ? JSON.stringify(sel) : null, sel ? newId() : '', mode, (kind === 'project' && body.album === true && mode === 'project') || afold ? 1 : 0).run(); /* bh-sharealbum: a local album's link: the copy lands as a local album */
        if (r.meta.changes) return json({ share: ownerView(await env.DB.prepare('SELECT * FROM shares WHERE id = ?').bind(id).first(), origin) }); }
      return fail(500, "Couldn't make a link. Try again.");
    }
    const om = p.match(/^\/v1\/shares\/([A-Za-z0-9_-]{10,12})(\/reset|\/add|\/follow)?$/); if (!om) return fail(404, 'Not found');
    const s = await env.DB.prepare('SELECT * FROM shares WHERE id = ?').bind(om[1]).first();
    if (om[2] === '/follow') return followShare(req, env, s, user, origin, { json, fail, passMake }); /* bh-sharemode: anyone signed in, on a live album */
    if (om[2] === '/add') { if (!s) return fail(404, 'No such link'); return addRoute(new Request(req.url, { method: m, body: m === 'POST' ? JSON.stringify(body) : undefined }), env, s, user, parseItems(s), { json, fail }); } /* bh-addlib: anyone signed in, when the link allows it */
    if (!s || s.uid !== user.uid) return fail(404, 'No such link'); // someone else's link looks the same as no link
    if (s.disabled) { /* bh-links2: a link turned off is deleted; for a short while it can be brought back (Undo), nothing else */
      const back = ['PATCH', 'PUT', 'POST'].includes(m) && !om[2] && 'disabled' in body && !body.disabled;
      if (m === 'DELETE') return json({ share: ownerView(s, origin), deleted: true });
      if (!back || (s.updated || 0) < Date.now() - UNDO_MS) return fail(404, 'This link was turned off and deleted. Make a new one.');
      const live = await env.DB.prepare('SELECT COUNT(*) n FROM shares WHERE uid = ? AND kind = ? AND ref = ? AND disabled = 0').bind(s.uid, s.kind, s.ref).first();
      if (live && live.n >= LINK_MAX) return json({ error: 'You can have two links for this. Turn one off first.', limit: LINK_MAX }, 409);
      if (s.sel && await env.DB.prepare('SELECT 1 FROM shares WHERE uid = ? AND kind = ? AND ref = ? AND sel = ? AND disabled = 0').bind(s.uid, s.kind, s.ref, s.sel).first()) return fail(409, 'This part already has a link again.');
      await env.DB.prepare('UPDATE shares SET disabled = 0, updated = ? WHERE id = ?').bind(Date.now(), s.id).run();
      return json({ share: ownerView(await env.DB.prepare('SELECT * FROM shares WHERE id = ?').bind(s.id).first(), origin), restored: true }); }
    if (om[2]) { if (m !== 'POST') return fail(405, 'Not allowed');
      for (let i = 0; i < 5; i++) { const id = newId(); const r = await env.DB.prepare('UPDATE OR IGNORE shares SET id = ?, updated = ? WHERE id = ?').bind(id, Date.now(), s.id).run(); if (r.meta.changes) return json({ share: ownerView({ ...s, id, updated: Date.now() }, origin), old: s.id }); }
      return fail(500, "Couldn't make a new link. Try again."); }
    if (m === 'DELETE' || (['PATCH', 'PUT', 'POST'].includes(m) && !om[2] && body.disabled === true)) { const now = Date.now(); /* turned off = deleted (bh-links2): kept UNDO_MS for Undo, then removed */
      await env.DB.prepare('UPDATE shares SET disabled = 1, updated = ? WHERE id = ?').bind(now, s.id).run(); await purge(env, user.uid);
      return json({ share: ownerView({ ...s, disabled: 1, updated: now }, origin), deleted: true, undoUntil: now + UNDO_MS }); }
    if (m === 'GET') return nocache(json({ share: ownerView(s, origin) }));
    if (!['PATCH', 'PUT', 'POST'].includes(m)) return fail(405, 'Not allowed');
    const set = {}, dl = flag(body, 'allowDownload', 'allow_download'), ra = flag(body, 'requireAccount', 'require_account'), off = flag(body, 'disabled');
    if (dl !== undefined) set.allow_download = dl; if (ra !== undefined) set.require_account = ra; { const ad = flag(body, 'allowAdd', 'allow_add'); if (ad !== undefined) set.allow_add = ad; } /* bh-addlib */ { const co = flag(body, 'allowCollab', 'allow_collab'); if (co !== undefined) set.allow_collab = co; } /* bh-links2 */ void off; /* disabled: true is handled above; disabled: false on a live link changes nothing */
    if (s.kind === 'project') { /* bh-sharemode: the mode can be changed; Add to library on an older app turns a live album into a project link */
      if (body.mode != null) { if (!SMODES.includes(body.mode)) return fail(400, 'Share a project as a project or as a live album'); set.mode = body.mode; } else if (set.allow_add === 1 && s.mode === 'live') set.mode = 'project';
      if ((set.mode || s.mode) === 'live') set.allow_add = 0; else if (set.mode === 'project' && s.mode !== 'project' && set.allow_add === undefined) set.allow_add = 1; }
    else if (body.mode != null && body.mode !== '') return fail(400, 'Only a project can be shared as a project or a live album');
    if (body.title != null) set.title = str(body.title, 200) || s.title; if (body.artist != null) set.artist = str(body.artist, 200); if (SKINS.includes(body.skin)) set.skin = body.skin; else if (SKINS_GONE.includes(body.skin)) set.skin = 'dk';
    const keys = [];
    let sel = parseSel(s); if (body.sel != null) { if (!sel || body.items == null) return fail(400, 'Only a link for some of a project can change what it shares, with the project’s songs'); sel = cleanSel(body.sel); if (!sel) return fail(400, 'Specify the discs or songs to share'); set.sel = JSON.stringify(sel); }
    let it = null; if (body.items != null) { it = cleanItems(body.items); if (it && sel) { it = applySel(sel, it); if (!it.length) return fail(400, 'None of the songs on this link are in the project anymore'); } if (!it || !it.length) return fail(400, 'The song list is invalid'); if (s.kind === 'track' && it.length !== 1) return fail(400, 'A song link shares one song'); if (s.kind !== 'folder') it.forEach(x => { delete x.g; }); set.items = JSON.stringify(keepWaves(it, parseItems(s))); keys.push(...it.map(x => x.key)); }
    if (s.kind === 'folder' && (it || body.folder != null)) { const f = cleanFolder(body.folder != null ? body.folder : parseFolder(s), it || parseItems(s)); if (!f) return fail(400, 'The folder’s project list looks wrong'); set.folder = JSON.stringify(f); keys.push(...f.groups.map(g => g.cover).filter(Boolean)); }
    if (body.cover !== undefined) { set.cover_key = body.cover && keyOk(body.cover) ? body.cover : null; if (set.cover_key) keys.push(set.cover_key); }
    if (body.logo !== undefined) { set.logo_key = body.logo && keyOk(body.logo) ? body.logo : null; if (set.logo_key) keys.push(set.logo_key); }
    const gone = await missingKeys(env, user.uid, keys); if (gone.length) return json({ error: 'Some files have not been uploaded to your cloud.', missing: gone }, 409);
    if (set.mode && set.mode !== s.mode) await env.DB.prepare('DELETE FROM shares WHERE uid = ? AND kind = ? AND ref = ? AND sel_id = ? AND mode = ? AND disabled = 1').bind(s.uid, s.kind, s.ref, s.sel_id || '', set.mode).run(); /* a link of that mode turned off is deleted already: it gives way */
    const cols = Object.keys(set); if (cols.length) { try { await env.DB.prepare(`UPDATE shares SET ${cols.map(c => c + ' = ?').join(', ')}, updated = ? WHERE id = ?`).bind(...cols.map(c => set[c]), Date.now(), s.id).run(); }
      catch (e) { if (set.mode && /UNIQUE/i.test(String(e.message || e))) return fail(409, set.mode === 'live' ? 'This project already has a live album link.' : 'This project already has a project link.'); throw e; } }
    return json({ share: ownerView(await env.DB.prepare('SELECT * FROM shares WHERE id = ?').bind(s.id).first(), origin) });
  }

  /* ---------- public ---------- */
  const pm = p.match(/^\/s\/([^/]+)(?:\/(meta|cover|logo|play|ask|a|d)(?:\/(\d{1,3}))?)?\/?$/); if (!pm) return offPage(404);
  const id = pm[1], what = pm[2] || 'page', n = pm[3] == null ? null : +pm[3];
  const s = idOk(id) ? await env.DB.prepare('SELECT * FROM shares WHERE id = ?').bind(id).first() : null;
  const live = s && !s.disabled;
  if (what === 'page') { if (m !== 'GET' && m !== 'HEAD') return fail(405, 'Not allowed'); return live ? sharePage(s, origin, env) : offPage(s ? 410 : 404); }
  if (!live) return nocache(fail(s ? 410 : 404, 'This link is off'));
  const items = parseItems(s), ver = s.updated || 0;
  // signed in, or holding this share's pass (an audio element can't send a header)
  const allowed = async () => !s.require_account || await passCheck(env, url.searchParams.get('t'), s.id) || !!(await firebaseUser(req, env));
  if (what === 'meta') {
    let pass = null, signedIn = false, following = false; const u = await firebaseUser(req, env); if (u) { signedIn = true; if (s.require_account) pass = await passMake(env, s.id, u.uid); if (s.mode === 'live') following = !!(await env.DB.prepare('SELECT 1 FROM share_follows WHERE uid = ? AND share_id = ?').bind(u.uid, s.id).first()); }
    const open = !s.require_account || signedIn, q = pass ? '?t=' + encodeURIComponent(pass) : '';
    return nocache(json({ id: s.id, kind: s.kind, title: s.title, artist: s.artist || '', cover: s.cover_key ? `/s/${s.id}/cover?v=${ver}` : null, logo: s.logo_key ? `/s/${s.id}/logo?v=${ver}` : null, allowDownload: !!s.allow_download, requireAccount: !!s.require_account, allowAdd: !!s.allow_add, allowCollab: !!s.allow_collab, mode: s.mode || '', ...(s.album ? { album: true } : {}), following, mine: !!(u && u.uid === s.uid), signedIn, plays: s.plays || 0,
      items: items.map((x, i) => ({ n: i, title: x.title, dur: x.dur || 0, w: x.w || null, ...(x.g != null ? { g: x.g } : {}), ...(x.d ? { d: x.d } : {}), ...(open ? { src: `/s/${s.id}/a/${i}${q}`, dl: s.allow_download ? `/s/${s.id}/d/${i}${q}` : null } : {}) })),
      ...(s.kind === 'folder' ? (F => ({ icon: F && F.icon || null, groups: (F ? F.groups : []).map((g, k) => ({ n: k, title: g.title, artist: g.artist || '', cover: g.cover ? `/s/${s.id}/cover/${k}?v=${ver}` : null, ...(g.rel ? { store: origin + '/app#/album/' + encodeURIComponent(g.rel) } : {}) })) }))(parseFolder(s)) : {}) }));
  }
  if (what === 'cover') { const F = n != null && s.kind === 'folder' ? parseFolder(s) : null, ck = n == null ? s.cover_key : F && F.groups[n] ? F.groups[n].cover : null; /* /cover/:g is project g of a folder link */
    if (!ck || !env.FILES) return fail(404, 'No cover'); const key = `users/${s.uid}/files/${ck}`, h = await env.FILES.head(key), ct = h && h.httpMetadata && h.httpMetadata.contentType; // only real image types: an owner's file must never run as a page on this site
    const r = h && await serveFile(env, req, key, { cache: 'public, max-age=86400', type: /^image\/(png|jpeg|webp|gif|avif)$/.test(ct || '') ? ct : 'application/octet-stream' }); return r || fail(404, 'No cover'); }
  if (what === 'logo') { if (!s.logo_key || !env.FILES || n != null) return fail(404, 'No logo'); const key = `users/${s.uid}/files/${s.logo_key}`, h = await env.FILES.head(key), ct = h && h.httpMetadata && h.httpMetadata.contentType; /* bh-plogo: like the cover, only real image types */
    const r = h && await serveFile(env, req, key, { cache: 'public, max-age=86400', type: /^image\/(png|jpeg|webp|gif|avif)$/.test(ct || '') ? ct : 'application/octet-stream' }); return r || fail(404, 'No logo'); }
  if (what === 'play') { if (m !== 'POST') return fail(405, 'Not allowed'); if (!(await allowed())) return fail(401, 'Sign in to listen');
    const ip = clientIp(req), u = await firebaseUser(req, env), who = u ? 'u:' + u.uid : 'ip:' + ip, b = await req.json().catch(() => ({})) || {}, song = Number.isInteger(b.n) && b.n >= 0 && b.n < 1000 ? b.n : 'x';
    if (await hit(env, 'ip:' + ip + ':play', 600, 3600e3)) return nocache(json({ ok: true, counted: false }));
    if (await hit(env, `play:${s.id}:${who}:${song}`, 1, 1800e3)) return nocache(json({ ok: true, counted: false })); // the same listener and song again soon: not counted twice
    await env.DB.prepare('UPDATE shares SET plays = plays + 1 WHERE id = ? AND disabled = 0').bind(s.id).run(); return nocache(json({ ok: true, counted: true })); }
  if (what === 'ask') { /* bh-links2: Ask to collaborate, when the link allows it. The owner gets it in Notifications > Projects. */
    if (m !== 'POST') return fail(405, 'Not allowed'); if (!s.allow_collab) return fail(403, "The owner of this link isn't taking collaboration requests");
    const u = await firebaseUser(req, env); if (!u) return fail(401, 'Sign in to ask'); if (u.uid === s.uid) return fail(400, 'This is your own link');
    if (await hit(env, 'ask:' + u.uid, 20, 3600e3)) return fail(429, 'Too many requests. Try again later.');
    if (await hit(env, 'ask:' + s.id + ':' + u.uid, 1, 7 * 864e5)) return nocache(json({ ok: true, sent: false, already: true }));
    const b = await req.json().catch(() => ({})) || {}, note = str(b.note, 200), pr = await env.DB.prepare('SELECT name, handle FROM profiles WHERE uid = ?').bind(u.uid).first().catch(() => null);
    const who = (pr && (pr.name || (pr.handle ? '@' + pr.handle : ''))) || u.email || 'Someone', tag = pr && pr.handle && pr.name ? ' (@' + pr.handle + ')' : '';
    await env.DB.prepare('INSERT INTO collab_notifs (uid, project, kind, ref, text, at) VALUES (?, NULL, ?, ?, ?, ?)').bind(s.uid, 'ask', u.uid, (who + tag + ' asked to collaborate on ' + s.title + ' (from your link).' + (note ? ' “' + note + '”' : '')).slice(0, 300), Date.now()).run();
    return nocache(json({ ok: true, sent: true })); }
  if (what === 'a' || what === 'd') {
    if (m !== 'GET' && m !== 'HEAD') return fail(405, 'Not allowed');
    const it = n == null ? null : items[n]; if (!it) return fail(404, 'No such song'); if (!env.FILES) return fail(503, 'Cloud storage is not switched on');
    if (what === 'd' && !s.allow_download) return fail(403, "Downloads aren't allowed on this link");
    if (!(await allowed())) return fail(401, 'Sign in to listen');
    /* playing: the streaming copy when there is one (one HEAD per request: cheaper than keeping it in the share, and a copy made
       after the link was shared is picked up at once). It's always an MP3. Downloads always get the original. */
    const lock = what === 'a' && !s.allow_download, lockHdr = lock ? { 'content-disposition': 'inline' } : {}, lockCache = c => lock ? 'no-store' : c;
    if (what === 'a') { const sk = `users/${s.uid}/files/s:${it.key}`, sh = await env.FILES.head(sk); if (sh) return (await serveFile(env, req, sk, { type: 'audio/mpeg', cache: lockCache('private, max-age=300'), headers: lockHdr })) || fail(404, 'This song is no longer in the cloud'); }
    const key = `users/${s.uid}/files/${it.key}`, head = await env.FILES.head(key); if (!head) return fail(404, 'This song is no longer in the cloud');
    const ct0 = head.httpMetadata && head.httpMetadata.contentType, type = ct0 && /^audio\/[a-z0-9.+-]+$/i.test(ct0) ? ct0 : MIME[it.ext] || 'audio/mpeg'; // audio types only (never HTML)
    if (lock) { if (!/^audio\/(mpeg|mp3)$/i.test(type)) return nocache(fail(409, "This song is not ready to play. Try again shortly.")); // only the streaming copy, never a lossless original
      return (await serveFile(env, req, key, { type: 'audio/mpeg', headers: lockHdr, cache: 'no-store' })) || fail(404, 'This song is no longer in the cloud'); }
    const ext = it.ext || EXT[type] || 'mp3', name = (it.title || 'song').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '').trim().slice(0, 120) || 'song';
    const headers = what === 'd' ? { 'content-disposition': `attachment; filename="${name.replace(/[^\x20-\x7e]/g, '_')}.${ext}"; filename*=UTF-8''${encodeURIComponent(name + '.' + ext)}` } : {};
    const cache = what === 'a' && !/^audio\/(mpeg|mp3)$/i.test(type) ? 'no-cache' : 'private, max-age=300'; /* an original without its copy yet: don't keep it, the copy may come soon */
    return (await serveFile(env, req, key, { type, headers, cache })) || fail(404, 'This song is no longer in the cloud');
  }
  return fail(404, 'Not found');
}
/* bh-links2: links turned off more than UNDO_MS ago are deleted for good */
async function purge(env, uid) { await env.DB.prepare('DELETE FROM shares WHERE uid = ? AND disabled = 1 AND updated < ?').bind(uid, Date.now() - UNDO_MS).run(); }
// a song that comes back without a waveform keeps the one it had (the web app can't draw one; the desktop can)
function keepWaves(items, old) { const byKey = new Map(old.filter(x => x.w).map(x => [x.key, x.w])); return items.map(x => x.w || !byKey.has(x.key) ? x : { ...x, w: byKey.get(x.key) }); }

/* ---------- pages ---------- */
const LOGO = '<svg fill="currentColor" width="22" height="22" viewBox="0 0 100 100" aria-hidden="true"><path d="M50.73 81.62 L49.15 80.91 L47.57 80.14 L46.00 79.31 L44.43 78.42 L42.87 77.47 L41.33 76.47 L39.81 75.41 L38.31 74.30 L36.83 73.13 L35.38 71.92 L33.96 70.67 L32.57 69.37 L31.22 68.04 L29.90 66.67 L28.63 65.26 L27.40 63.82 L26.22 62.35 L25.08 60.86 L24.00 59.35 L22.97 57.82 L22.00 56.27 L21.08 54.70 L20.22 53.13 L19.42 51.55 L18.69 49.97 L18.02 48.39 L17.41 46.81 L16.88 45.24 L16.41 43.68 L16.01 42.13 L15.67 40.60 L15.41 39.09 L15.22 37.59 L15.10 36.13 L15.06 34.69 L15.08 33.29 L15.18 31.91 L15.34 30.58 L15.58 29.28 L15.89 28.03 L16.27 26.83 L16.72 25.67 L17.23 24.56 L17.82 23.50 L18.47 22.49 L19.18 21.55 L19.96 20.66 L20.79 19.83 L21.69 19.06 L22.65 18.36 L23.66 17.72 L24.73 17.15 L25.84 16.64 L27.01 16.21 L28.23 15.84 L29.48 15.54 L30.79 15.31 L32.13 15.16 L33.50 15.07 L34.91 15.06 L36.36 15.12 L37.83 15.25 L39.32 15.45 L40.84 15.72 M49.27 18.38 L50.85 19.09 L52.43 19.86 L54.00 20.69 L55.57 21.58 L57.13 22.53 L58.67 23.53 L60.19 24.59 L61.69 25.70 L63.17 26.87 L64.62 28.08 L66.04 29.33 L67.43 30.63 L68.78 31.96 L70.10 33.33 L71.37 34.74 L72.60 36.18 L73.78 37.65 L74.92 39.14 L76.00 40.65 L77.03 42.18 L78.00 43.73 L78.92 45.30 L79.78 46.87 L80.58 48.45 L81.31 50.03 L81.98 51.61 L82.59 53.19 L83.12 54.76 L83.59 56.32 L83.99 57.87 L84.33 59.40 L84.59 60.91 L84.78 62.41 L84.90 63.87 L84.94 65.31 L84.92 66.71 L84.82 68.09 L84.66 69.42 L84.42 70.72 L84.11 71.97 L83.73 73.17 L83.28 74.33 L82.77 75.44 L82.18 76.50 L81.53 77.51 L80.82 78.45 L80.04 79.34 L79.21 80.17 L78.31 80.94 L77.35 81.64 L76.34 82.28 L75.27 82.85 L74.16 83.36 L72.99 83.79 L71.77 84.16 L70.52 84.46 L69.21 84.69 L67.87 84.84 L66.50 84.93 L65.09 84.94 L63.64 84.88 L62.17 84.75 L60.68 84.55 L59.16 84.28" fill="none" stroke="currentColor" stroke-width="6.6" stroke-linecap="butt"/><ellipse cx="50.00" cy="50.00" rx="4.4" ry="2.9" transform="rotate(45 50.00 50.00)" fill="currentColor"/></svg>'; /* the Compass disc mark, as in the app */
const CSS = `
:root { --ok: #3ccf7a; --bg: #0b0b0c; --bgimg: none; --panel: #151517; --panel2: #1e1e21; --line: #2a2a2e; --ink: #f4f4f2; --ink2: #c9c9cd; --ink3: #9a9aa0; --acc: #f4f4f2; --onacc: #0b0b0c; --btn: #1e1e21; --btnsh: none; --glass: none; --wave: rgba(244,244,242,.28); color-scheme: dark; }
html[data-tone="light"] { --bg: #ececea; --panel: #fff; --panel2: #e2e2e0; --line: #d4d4d1; --ink: #121214; --ink2: #3c3c41; --ink3: #5f5f66; --acc: #121214; --onacc: #fff; --btn: #e2e2e0; --wave: rgba(18,18,20,.22); color-scheme: light; }
html[data-skin="crystal"] { --bg: #10152a; --bgimg: radial-gradient(120% 70% at 10% 0%, rgba(125,162,255,.35), transparent 60%), radial-gradient(90% 60% at 100% 30%, rgba(231,182,255,.22), transparent 60%), linear-gradient(180deg, #1b2236, #0b0f1d); --panel: rgba(255,255,255,.07); --panel2: rgba(255,255,255,.12); --line: rgba(255,255,255,.16); --ink: #f2f5ff; --ink2: rgba(236,240,255,.86); --ink3: rgba(220,228,252,.7); --acc: #9db8ff; --onacc: #0b1020; --btn: rgba(255,255,255,.13); --btnsh: inset 0 1px 0 rgba(255,255,255,.3), 0 8px 24px -12px rgba(0,0,0,.6); --glass: blur(22px) saturate(1.5); --wave: rgba(236,240,255,.3); }
html[data-skin="crystal"][data-tone="light"] { --bg: #e8edfb; --bgimg: radial-gradient(120% 70% at 10% 0%, rgba(125,162,255,.45), transparent 60%), radial-gradient(90% 60% at 100% 30%, rgba(231,182,255,.45), transparent 60%), linear-gradient(180deg, #eef2fd, #dfe5f7); --panel: rgba(255,255,255,.6); --panel2: rgba(255,255,255,.78); --line: rgba(40,60,110,.16); --ink: #10162a; --ink2: rgba(16,22,42,.82); --ink3: rgba(16,22,42,.64); --acc: #2f55c9; --onacc: #fff; --btn: rgba(255,255,255,.75); --btnsh: inset 0 1px 0 #fff, 0 6px 18px -10px rgba(30,50,110,.45); --wave: rgba(16,22,42,.22); }
html[data-skin="dk"] { --bg: #06080c; --bgimg: radial-gradient(100% 50% at 50% -10%, rgba(120,140,170,.25), transparent 70%), linear-gradient(180deg, #0f131a, #06080c); --panel: #0f131a; --panel2: #1b212d; --line: #2a3140; --ink: #eef3fa; --ink2: rgba(238,243,250,.88); --ink3: rgba(226,235,247,.7); --acc: #78bcff; --onacc: #06080c; --btn: linear-gradient(180deg, #3a4150, #1a1f29); --btnsh: inset 0 1px 0 rgba(255,255,255,.22), inset 0 -1px 0 rgba(0,0,0,.5), 0 3px 8px -3px rgba(0,0,0,.8); --wave: rgba(238,243,250,.28); }
html[data-skin="dk"][data-tone="light"] { --bg: #d6dbe2; --bgimg: radial-gradient(100% 50% at 50% -10%, rgba(255,255,255,.95), transparent 70%), linear-gradient(180deg, #e6e9ee, #c3c9d2); --panel: #eef0f3; --panel2: #dfe3e9; --line: #b8c0cb; --ink: #0d121b; --ink2: #2b3340; --ink3: #4f5868; --acc: #1f5fae; --onacc: #fff; --btn: linear-gradient(180deg, #ffffff, #cfd5dc); --btnsh: inset 0 1px 0 #fff, 0 1px 0 #9aa3ae, 0 3px 6px -3px rgba(30,45,70,.45); --wave: rgba(13,18,27,.22); }
/* Night Shift (Green Dickhead), Glass Red (Red Bitch), Unnamed Bitch: the play key carries the style's accent (--pk-*) */
html[data-skin="nightshift"] { --bg: #121212; --bgimg: linear-gradient(180deg, #262626 0, #121212 340px, #121212); --panel: #181818; --panel2: #262626; --line: #2c2c2c; --ink: #fff; --ink2: rgba(255,255,255,.84); --ink3: rgba(255,255,255,.72); --acc: #1ed760; --onacc: #000; --btn: #2a2a2a; --btnsh: none; --wave: rgba(255,255,255,.28); --pk-bg: #1ed760; --pk-ink: #000; --pk-sh: 0 10px 22px -10px rgba(0,0,0,.7); }
html[data-skin="nightshift"][data-tone="light"] { --bg: #fff; --bgimg: linear-gradient(180deg, #ececec 0, #ffffff 340px, #ffffff); --panel: #f6f6f6; --panel2: #ececec; --line: #dcdcdc; --ink: #000; --ink2: #333; --ink3: #555; --acc: #0a7a35; --onacc: #fff; --btn: #ececec; --wave: rgba(0,0,0,.2); --pk-sh: 0 8px 18px -10px rgba(0,0,0,.4); }
html[data-skin="glassred"] { --bg: #1c1c1e; --bgimg: linear-gradient(180deg, #252527, #1c1c1e 360px, #1c1c1e); --panel: #2c2c2e; --panel2: #3a3a3c; --line: #3d3d40; --ink: #f5f5f7; --ink2: rgba(245,245,247,.85); --ink3: rgba(245,245,247,.72); --acc: #ff4f6a; --onacc: #fff; --btn: rgba(255,255,255,.12); --btnsh: none; --glass: blur(24px) saturate(1.8); --wave: rgba(245,245,247,.28); --pk-bg: #fa2d48; --pk-ink: #fff; --pk-sh: 0 10px 22px -10px rgba(250,45,72,.6); }
html[data-skin="glassred"][data-tone="light"] { --bg: #fff; --bgimg: none; --panel: #fff; --panel2: #f2f2f7; --line: #e0e0e5; --ink: #1d1d1f; --ink2: #3f3f44; --ink3: #5e5e64; --acc: #d6153a; --onacc: #fff; --btn: rgba(0,0,0,.06); --wave: rgba(29,29,31,.2); }
html[data-skin="pudding"] { --bg: #1a0f0b; --bgimg: none; --panel: #261712; --panel2: #31201a; --line: #4a3126; --ink: #f9ecdc; --ink2: rgba(249,236,220,.88); --ink3: rgba(249,236,220,.74); --acc: #f0b85a; --onacc: #2a160d; --btn: #5b3a2b; --wave: rgba(249,236,220,.24); --pk-bg: linear-gradient(180deg, #f8d58c, #f0b85a); --pk-ink: #2a160d; --pk-sh: inset 0 1px 0 rgba(255,255,255,.6), 0 4px 0 rgba(240,170,80,.4), 0 8px 16px -4px rgba(240,170,80,.5); }
html[data-skin="pudding"][data-tone="light"] { --bg: #fbf3e2; --bgimg: none; --panel: #fffaf0; --panel2: #f6ead2; --line: #e6d4ae; --ink: #3a2418; --ink2: #5a3a28; --ink3: #6e4d3a; --acc: #a85d14; --onacc: #fff; --btn: #fffdf6; --wave: rgba(58,36,24,.22); --pk-bg: linear-gradient(180deg, #f6c36d, #e8a54b); --pk-ink: #2b1608; --pk-sh: inset 0 1px 0 rgba(255,255,255,.8), 0 4px 0 rgba(214,150,60,.45), 0 8px 16px -4px rgba(214,150,60,.55); }
html[data-skin="soundboard"] { --bg: #0a0908; --bgimg: none; --panel: #151210; --panel2: #1e1a17; --line: #342c26; --ink: #f4ecdb; --ink2: rgba(244,236,219,.86); --ink3: rgba(244,236,219,.72); --acc: #e0b865; --onacc: #14100d; --btn: #2a2420; --wave: rgba(244,236,219,.24); --pk-bg: linear-gradient(180deg, #fbf3dc, #d6c697); --pk-ink: #1a1410; --pk-sh: 0 0 0 3px #0a0908, 0 0 0 5px #e0b865; }
html[data-skin="soundboard"][data-tone="light"] { --bg: #efe5cf; --bgimg: none; --panel: #f9f2e0; --panel2: #eee3c8; --line: #d3c49f; --ink: #1f1810; --ink2: #3b2f20; --ink3: #5a4a35; --acc: #8a5a14; --onacc: #fff; --btn: #f4ead0; --wave: rgba(31,24,16,.22); --pk-bg: linear-gradient(180deg, #4a4038, #17120e); --pk-ink: #f4ecdb; --pk-sh: 0 0 0 3px #efe5cf, 0 0 0 5px #8a5a14; }
html[data-skin="unnamed"] { --bg: #0b0b0d; --bgimg: none; --panel: #141417; --panel2: #1e1e24; --line: #2a2a31; --ink: #f6f6f8; --ink2: rgba(246,246,248,.84); --ink3: rgba(246,246,248,.72); --acc: #b9a4ff; --onacc: #0b0b0d; --btn: #202026; --wave: rgba(246,246,248,.22); --pk-bg: #f6f6f8; --pk-ink: #0b0b0d; --pk-sh: 0 8px 24px -10px rgba(0,0,0,.7); }
html[data-skin="unnamed"][data-tone="light"] { --bg: #fafafb; --bgimg: none; --panel: #fff; --panel2: #f1f1f4; --line: #e3e3e9; --ink: #0e0e13; --ink2: #34343c; --ink3: #5a5a64; --acc: #5b3fd6; --onacc: #fff; --btn: #fff; --wave: rgba(14,14,19,.2); --pk-bg: #0e0e13; --pk-ink: #fff; --pk-sh: 0 6px 16px -8px rgba(20,20,40,.4); }
html:is([data-skin="nightshift"], [data-skin="glassred"], [data-skin="unnamed"], [data-skin="pudding"], [data-skin="soundboard"])[data-tone] :is(.play, .fp-play) { color: var(--pk-ink); background: var(--pk-bg); border: 0; box-shadow: var(--pk-sh); }
* { box-sizing: border-box; -webkit-tap-highlight-color: transparent; }
html { background: var(--bg); } html, body { margin: 0; min-height: 100%; color: var(--ink); font: 17px/1.45 Arial, Helvetica, sans-serif; }
body::before { content: ''; position: fixed; inset: 0; z-index: -1; background: var(--bg); background-image: var(--bgimg); } /* fixed backdrop (phones ignore background-attachment: fixed) */
button { font: inherit; color: inherit; background: none; border: 0; padding: 0; cursor: pointer; } a { color: inherit; } [hidden] { display: none !important; }
button:focus-visible, a:focus-visible, .wave:focus-visible { outline: 3px solid var(--acc); outline-offset: 3px; }
main { max-width: 980px; min-height: 100vh; margin: 0 auto; padding: max(28px, env(safe-area-inset-top)) 16px max(28px, env(safe-area-inset-bottom)); display: flex; flex-direction: column; justify-content: center; }
.hero { display: grid; grid-template-columns: minmax(220px, 360px) minmax(0, 1fr); gap: 40px; align-items: center; }
.cover { width: 100%; aspect-ratio: 1; border-radius: 18px; background: var(--panel2) center/cover; box-shadow: 0 30px 60px -28px rgba(0,0,0,.85); display: grid; place-items: center; color: var(--ink3); }
.kind { margin: 0 0 6px; font-size: 14px; font-weight: 700; letter-spacing: .08em; text-transform: uppercase; color: var(--ink3); }
h1 { margin: 0; font-size: clamp(28px, 5vw, 44px); line-height: 1.1; font-weight: 800; overflow-wrap: anywhere; }
.artist { margin: 8px 0 0; font-size: 20px; color: var(--ink2); font-weight: 700; } .sub { margin: 4px 0 0; color: var(--ink3); font-size: 15px; }
.acts { display: flex; align-items: center; gap: 16px; margin: 26px 0 18px; flex-wrap: wrap; }
.play { width: 76px; height: 76px; border-radius: 50%; display: grid; place-items: center; color: #0b0d11; background: linear-gradient(180deg, #ffffff, #c9ced6); box-shadow: inset 0 1px 0 #fff, inset 0 -2px 0 rgba(0,0,0,.12), 0 0 0 1px rgba(0,0,0,.18), 0 12px 26px -10px rgba(0,0,0,.7); transition: transform .2s cubic-bezier(.3,1.6,.5,1); flex: none; }
.play:active { transform: scale(.93); } .play svg { width: 30px; height: 30px; } .play .pi { margin-left: 4px; }
html[data-tone="light"] .play { color: #fff; background: linear-gradient(180deg, #3a414c, #12161c); box-shadow: inset 0 1px 0 rgba(255,255,255,.25), 0 12px 24px -12px rgba(20,30,45,.6); }
.btn { display: inline-flex; align-items: center; gap: 9px; height: 50px; padding: 0 22px; border-radius: 25px; font-weight: 700; font-size: 16px; color: var(--ink); background: var(--btn); box-shadow: var(--btnsh); border: 1px solid var(--line); -webkit-backdrop-filter: var(--glass); backdrop-filter: var(--glass); text-decoration: none; }
.btn.main { color: #0b0d11; background: linear-gradient(180deg, #ffffff, #c9ced6); border-color: rgba(0,0,0,.15); box-shadow: inset 0 1px 0 #fff, 0 6px 16px -8px rgba(0,0,0,.6); }
.btn:active { transform: scale(.97); } .btn svg { width: 20px; height: 20px; }
.wavebox { margin-top: 6px; } .now { margin: 0 0 8px; font-weight: 700; font-size: 16px; color: var(--ink2); min-height: 1.4em; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.wave { position: relative; height: 64px; cursor: pointer; touch-action: none; border-radius: 8px; }
.wave .bars { position: absolute; inset: 0; display: flex; align-items: center; gap: 2px; } .wave .bars i { flex: 1; min-width: 1px; border-radius: 2px; background: var(--wave); }
.wave .fill { position: absolute; inset: 0; clip-path: inset(0 calc(100% - var(--p, 0%)) 0 0); } .wave .fill i { background: var(--acc); }
.wave .head { position: absolute; top: -4px; bottom: -4px; left: var(--p, 0%); width: 2px; margin-left: -1px; background: var(--ink); border-radius: 1px; opacity: .9; }
.times { display: flex; justify-content: space-between; margin-top: 6px; font-size: 14px; color: var(--ink3); font-variant-numeric: tabular-nums; }
.list { list-style: none; margin: 36px 0 0; padding: 0; border-top: 1px solid var(--line); }
.list li { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: center; border-bottom: 1px solid var(--line); }
.list .row { display: grid; grid-template-columns: 34px minmax(0, 1fr) auto; gap: 12px; align-items: center; padding: 15px 6px; text-align: left; min-width: 0; font-size: 17px; }
.list .row span:first-child { color: var(--ink3); text-align: right; font-variant-numeric: tabular-nums; } .list .row b { font-weight: 700; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; } .list .row small { color: var(--ink3); font-size: 15px; font-variant-numeric: tabular-nums; }
.list li.on .row b, .list li.on .row span:first-child { color: var(--acc); } .list li:hover { background: color-mix(in srgb, var(--ink) 5%, transparent); }
.list .dl { width: 46px; height: 46px; display: grid; place-items: center; color: var(--ink2); border-radius: 12px; } .list .dl svg { width: 20px; height: 20px; }
.gate { margin: 26px 0 0; padding: 20px; border-radius: 18px; background: var(--panel); border: 1px solid var(--line); -webkit-backdrop-filter: var(--glass); backdrop-filter: var(--glass); } .gate b { font-size: 19px; } .gate p { margin: 6px 0 16px; color: var(--ink2); }
footer { margin: 48px 0 0; padding-top: 0; text-align: center; font-size: 14px; color: var(--ink3); } footer a { display: inline-flex; align-items: center; gap: 8px; text-decoration: none; padding: 8px 14px; border-radius: 20px; font-weight: 700; } footer a:hover { color: var(--ink); background: var(--panel); }
.msg { margin: 10px 0 0; color: #ff8080; font-weight: 700; } .msg:empty { display: none; } html[data-tone="light"] .msg { color: #c0262d; }
.off { min-height: 80vh; display: grid; place-items: center; text-align: center; } .off h1 { font-size: 34px; margin: 18px 0 8px; } .off p { color: var(--ink2); max-width: 420px; margin: 0 auto 26px; font-size: 18px; } .off .mark svg { width: 64px; height: 64px; color: var(--ink3); }
/* the now-playing card: Apple's layout, Compass's look (glass card on a blurred cover, chrome play key) */
.npm { max-width: 560px; justify-content: flex-start; padding-top: max(22px, env(safe-area-inset-top)); }
.np-bg { position: fixed; inset: -12%; z-index: -1; background: center/cover; filter: blur(60px) saturate(1.35) brightness(.55); opacity: .9; } html[data-tone="light"] .np-bg { filter: blur(60px) saturate(1.2) brightness(1.15); opacity: .55; }
.np { position: relative; padding: 22px 22px 18px; border-radius: 30px; background: color-mix(in srgb, var(--panel) 72%, transparent); border: 1px solid color-mix(in srgb, var(--ink) 12%, transparent); box-shadow: inset 0 1px 0 color-mix(in srgb, #fff 14%, transparent), 0 30px 70px -30px rgba(0,0,0,.7); -webkit-backdrop-filter: blur(28px) saturate(1.4); backdrop-filter: blur(28px) saturate(1.4); }
.np .cover { width: 100%; max-width: none; margin: 0; border-radius: 16px; box-shadow: 0 22px 46px -24px rgba(0,0,0,.85); }
.np-meta { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 14px; align-items: center; margin: 20px 2px 6px; text-align: left; }
.np-tt .kind { margin: 0 0 2px; font-size: 12px; } .np-tt h1 { font-size: 22px; line-height: 1.2; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; } .np-tt .artist { margin: 2px 0 0; font-size: 18px; font-weight: 400; color: var(--ink3); } .np-tt .sub:empty { display: none; } .np-tt .sub { font-size: 14px; }
.eq { display: inline-flex; align-items: center; gap: 3px; height: 26px; } .eq i { width: 3px; height: 9px; border-radius: 2px; background: var(--ink2); } .eq.on i { animation: eqb .9s ease-in-out infinite alternate; } .eq i:nth-child(2) { animation-delay: -.3s; } .eq i:nth-child(3) { animation-delay: -.6s; } .eq i:nth-child(4) { animation-delay: -.15s; } .eq i:nth-child(5) { animation-delay: -.45s; }
@keyframes eqb { from { height: 6px; } to { height: 24px; } } @media (prefers-reduced-motion: reduce) { .eq.on i { animation: none; height: 16px; } }
.np .now:empty { display: none; } .np .now { margin: 4px 2px 6px; font-size: 15px; }
.np-bar { height: 26px; border-radius: 0; } .np-bar .bars { display: none; } .np-bar::before, .np-bar::after { content: ''; position: absolute; left: 0; right: 0; top: 50%; height: 7px; margin-top: -3.5px; border-radius: 4px; background: color-mix(in srgb, var(--ink) 20%, transparent); } .np-bar::after { right: auto; width: var(--p, 0%); background: var(--ink); }
.np-bar .head { top: 50%; bottom: auto; width: 14px; height: 14px; margin: -7px 0 0 -7px; border-radius: 50%; background: var(--ink); opacity: 0; transition: opacity .15s; z-index: 1; } .np-bar:hover .head, .np-bar:focus-visible .head, .np-bar:active .head { opacity: 1; }
.np .times { margin-top: 2px; font-size: 14px; }
.np-ctl { display: flex; align-items: center; justify-content: space-between; gap: 6px; margin: 14px 8px 12px; } .np-sm { width: 48px !important; height: 48px !important; color: var(--ink3) !important; } .np-sm[aria-pressed="true"] { color: var(--ink) !important; } .np-ctl .play { width: 82px; height: 82px; } .np-ctl .play svg { width: 34px; height: 34px; }
.np-skip { width: 62px; height: 62px; display: grid; place-items: center; border-radius: 50%; color: var(--ink); } .np-skip svg { width: 40px; height: 40px; } .np-skip:active { transform: scale(.9); background: color-mix(in srgb, var(--ink) 8%, transparent); }
.np-vol { display: grid; grid-template-columns: 22px minmax(0, 1fr) 26px; gap: 12px; align-items: center; color: var(--ink3); margin: 4px 0 6px; } .np-vol svg { width: 100%; height: auto; }
.np-vol input { -webkit-appearance: none; appearance: none; width: 100%; height: 7px; border-radius: 4px; background: linear-gradient(90deg, var(--ink) var(--v, 100%), color-mix(in srgb, var(--ink) 20%, transparent) 0); outline: none; }
.np-vol input::-webkit-slider-thumb { -webkit-appearance: none; width: 18px; height: 18px; border-radius: 50%; background: var(--ink); box-shadow: 0 2px 6px rgba(0,0,0,.4); } .np-vol input::-moz-range-thumb { width: 18px; height: 18px; border: 0; border-radius: 50%; background: var(--ink); }
.np-foot { display: flex; justify-content: center; gap: 10px; flex-wrap: wrap; margin-top: 10px; } .np-foot:not(:has(:not([hidden]):not(:empty))) { display: none; }
.np-air { display: inline-flex; align-items: center; gap: 8px; height: 44px; padding: 0 18px; border-radius: 22px; font-weight: 700; font-size: 16px; color: var(--ink); background: color-mix(in srgb, var(--ink) 10%, transparent); } .np-air svg { width: 22px; height: 22px; }
.np .btn { height: 44px; padding: 0 18px; font-size: 16px; } .npm .list, .npm .flist { margin-top: 22px; } .npm footer { margin-top: 30px; }
/* folder links (bh-folders): the folder's projects, each with its cover, title and play; a project opens to its songs */
.cover.fold { overflow: hidden; } .cover svg.fic { width: 100%; height: 100%; display: block; } .fgrid { width: 100%; height: 100%; display: grid; grid-template-columns: 1fr 1fr; grid-template-rows: 1fr 1fr; gap: 3px; } .fgrid i { background: var(--panel2) center/cover; } .fgrid.n1 i { grid-area: 1 / 1 / 3 / 3; } .fgrid.n2 i { grid-row: 1 / 3; } .fgrid.n3 i:first-child { grid-row: 1 / 3; }
.flist { list-style: none; margin: 36px 0 0; padding: 0; display: grid; gap: 12px; }
.fp { border-radius: 18px; background: var(--panel); border: 1px solid var(--line); -webkit-backdrop-filter: var(--glass); backdrop-filter: var(--glass); overflow: hidden; }
.fp-h { display: grid; grid-template-columns: 76px minmax(0, 1fr) auto; gap: 16px; align-items: center; padding: 12px 14px 12px 12px; }
.fp-cov { width: 76px; height: 76px; border-radius: 10px; background: var(--panel2) center/cover; box-shadow: 0 10px 22px -14px rgba(0,0,0,.8); display: grid; place-items: center; color: var(--ink3); }
.fp-t { text-align: left; min-width: 0; padding: 6px 0; } .fp-t b { display: block; font-size: 19px; font-weight: 800; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; } .fp-t small { display: block; margin-top: 3px; color: var(--ink3); font-size: 15px; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.fp-store { flex: none; font-size: 15px; padding: 10px 14px; text-decoration: none; } /* bh-albfold */
.fp-play { width: 54px; height: 54px; border-radius: 50%; display: grid; place-items: center; color: #0b0d11; background: linear-gradient(180deg, #ffffff, #c9ced6); box-shadow: inset 0 1px 0 #fff, 0 0 0 1px rgba(0,0,0,.16), 0 8px 18px -10px rgba(0,0,0,.7); flex: none; } .fp-play svg { width: 22px; height: 22px; } .fp-play .pi { margin-left: 3px; }
html[data-tone="light"] .fp-play { color: #fff; background: linear-gradient(180deg, #3a414c, #12161c); box-shadow: inset 0 1px 0 rgba(255,255,255,.25), 0 8px 18px -10px rgba(20,30,45,.6); }
.fp.on .fp-t b { color: var(--acc); } .fp .list { margin: 0; border-top: 1px solid var(--line); } .fp .list li:last-child { border-bottom: 0; } .fp .list .row { padding-left: 14px; }
@media (max-width: 720px) { .hero { grid-template-columns: 1fr; gap: 22px; text-align: center; } .cover { max-width: min(76vw, 340px); margin: 0 auto; } .acts { justify-content: center; } .artist { font-size: 18px; } main { padding-top: max(20px, env(safe-area-inset-top)); } .fp-h { grid-template-columns: 60px minmax(0, 1fr) auto; gap: 12px; } .fp-cov { width: 60px; height: 60px; } }
`;
/* a folder's icon (the same drawing as in the app): a colour tile with an emoji or a glyph */
const FPATHS = { folder: 'M3 7.5A2.5 2.5 0 0 1 5.5 5H9l2 2.5h7.5A2.5 2.5 0 0 1 21 10v7.5a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 17.5z', music: 'M9 18V5l12-2v13M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0zM21 16a3 3 0 1 1-6 0 3 3 0 0 1 6 0z', disc: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z', headphones: 'M4 16v-4a8 8 0 0 1 16 0v4M4 16a2 2 0 0 1 2-2h1.5v6H6a2 2 0 0 1-2-2zM20 16a2 2 0 0 0-2-2h-1.5v6H18a2 2 0 0 0 2-2z', mic: 'M12 15a3 3 0 0 0 3-3V6a3 3 0 0 0-6 0v6a3 3 0 0 0 3 3zM6 11a6 6 0 0 0 12 0M12 17v4', star: 'M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z', heart: 'M12 20.5s-8-4.8-8-10.5A4.5 4.5 0 0 1 12 7a4.5 4.5 0 0 1 8 3c0 5.7-8 10.5-8 10.5z', bolt: 'M13 2 4.5 13.5H11L10 22l8.5-11.5H12z', moon: 'M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z', flame: 'M12 21.5a6.5 6.5 0 0 0 6.5-6.5c0-4.5-3.5-7-4.5-11-2.5 2-3.5 4.5-3.5 6.5-1-.8-1.8-2-2-3.5-2 2-3 4.5-3 8a6.5 6.5 0 0 0 6.5 6.5z' };
const hexMix = (a, b, t) => '#' + [1, 3, 5].map(i => Math.round(parseInt(a.substr(i, 2), 16) * (1 - t) + parseInt(b.substr(i, 2), 16) * t).toString(16).padStart(2, '0')).join('');
function iconSVG(ic) { const c = ic.color, lum = [1, 3, 5].map(i => parseInt(c.substr(i, 2), 16) / 255).reduce((a, v, i) => a + v * [.299, .587, .114][i], 0), ink = lum > .62 ? '#0d121b' : '#ffffff', id = 'fg' + c.slice(1);
  return `<svg class="fic" viewBox="0 0 100 100" aria-hidden="true"><defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${hexMix(c, '#ffffff', .16)}"/><stop offset="1" stop-color="${hexMix(c, '#000000', .3)}"/></linearGradient></defs><rect width="100" height="100" fill="url(#${id})"/>`
    + (ic.e ? `<text x="50" y="53" font-size="50" text-anchor="middle" dominant-baseline="middle" font-family="Apple Color Emoji,Segoe UI Emoji,Noto Color Emoji,sans-serif">${esc(ic.e)}</text>` : `<g transform="translate(25 25) scale(2.0833)" fill="none" stroke="${ink}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="${FPATHS[ic.g] || FPATHS.folder}"/></g>`) + '</svg>'; }
const toneScript ="(function(){var r=document.documentElement,q=matchMedia('(prefers-color-scheme: light)');function t(){r.setAttribute('data-tone',q.matches?'light':'dark')}t();q.addEventListener&&q.addEventListener('change',t)})();";
const shell = (head, body, skin) => `<!doctype html><html lang="en" data-skin="${esc(skinFix(skin) || 'crystal')}" data-tone="dark"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">${head}<style>${CSS}#now { display: none !important; }
/* phones: a page control under the cover switches between the cover and the song list (swipe or tap a dot) */
.pgdots { display: none; }
@media (max-width: 699px) { .pgdots { display: flex; justify-content: center; gap: 8px; margin: 10px 0 2px; } .pgdots button { width: 8px; height: 8px; padding: 0; border: 0; border-radius: 50%; background: color-mix(in srgb, var(--ink) 30%, transparent); cursor: pointer; } .pgdots button.on { background: var(--ink); }
  .npm > #list:not(.inpg) { display: none; } .np.listv .cover { display: none; } .np #list.inpg { aspect-ratio: 1; overflow-y: auto; margin: 0; border-radius: 18px; background: color-mix(in srgb, var(--panel) 55%, transparent); } }

/* owner's reference layout: controls, then 0:22 ── 2:03 under them, then volume; on wide screens the song list sits beside the card */
#player { display: flex; flex-direction: column; } #player > * { order: 1; } #player > .np-ctl { order: 5; margin: 10px 8px 14px; } #player > .np-bar { order: 6; } #player > .times { order: 7; } #player > *:not(.np-ctl):not(.np-bar):not(.times):not(.now) { order: 8; }
@media (min-width: 700px) { .npm { max-width: 1120px; display: grid; grid-template-columns: minmax(380px, 460px) minmax(0, 1fr); column-gap: 40px; align-items: center; } .npm > .np-bg { grid-column: 1 / -1; } .npm > .np { grid-column: 1; grid-row: 1; } .npm > #list, .npm > .flist { grid-column: 2; grid-row: 1; align-self: center; max-height: 80vh; overflow: auto; border-radius: 18px; background: color-mix(in srgb, var(--panel) 45%, transparent); } .npm > footer { grid-column: 1 / -1; } }
 .list li.lhead, .flist li.lhead { display: flex; flex-direction: column; align-items: center; gap: 8px; padding: 22px 16px 16px; border-bottom: 1px solid var(--line); list-style: none; } .lhead img { display: block; max-width: min(240px, 70%); max-height: 120px; object-fit: contain; } .lhead b { font-size: 20px; font-weight: 700; text-align: center; } .lhead small { font-size: 13px; font-weight: 400; letter-spacing: .14em; text-transform: uppercase; color: var(--ink3); text-align: center; }
@media (max-width: 699px) { li.lhead.nologo { display: none !important; } .np #list.inpg li.lhead { padding: 14px 12px 10px; } .np #list.inpg .lhead img { max-height: 72px; } }
 #list .dh { padding: 16px 12px 6px; font-size: 12px; font-weight: 700; letter-spacing: .08em; text-transform: uppercase; color: var(--ink3); border-bottom: 1px solid var(--line, rgba(255,255,255,.12)); } #dlw { display: flex; gap: 10px; justify-content: center; flex-wrap: wrap; } .np .np-bar { margin-left: 52px; margin-right: 52px; } .np .np-bar + .times { margin-top: -21px; pointer-events: none; } /* 0:22 ──── 2:03 on one line */ .np-tt h1 { margin: 0 0 4px; } .np-tt .artist { margin: 0; } /* bh-addlib: Add to library sheet */ #adsh { position: fixed; inset: 0; z-index: 50; display: flex; align-items: flex-end; justify-content: center; background: rgba(3,5,8,.62); } #adsh[hidden] { display: none; } #adsh .sh { width: min(520px, 100%); max-height: 86vh; overflow: auto; margin: 0; padding: 22px 18px calc(22px + env(safe-area-inset-bottom)); border-radius: 22px 22px 0 0; background: #0f131a; color: #eef3fa; border: 1px solid var(--line); box-shadow: 0 -20px 50px -20px rgba(0,0,0,.7); } @media (min-width: 700px) { #adsh { align-items: center; } #adsh .sh { border-radius: 22px; } } #adsh h2 { margin: 0 0 4px; font-size: 22px; }
#adsh textarea { display: block; width: 100%; min-height: 84px; margin: 0 0 6px; padding: 12px 14px; border-radius: 14px; border: 1px solid var(--line); background: rgba(127,140,160,.12); color: inherit; font: inherit; font-size: 16px; resize: vertical; } #adsh .sub { margin: 0 0 16px; color: var(--ink2); font-size: 15px; } #adsh .opt { display: flex; align-items: center; gap: 14px; width: 100%; min-height: 64px; margin: 0 0 10px; padding: 10px 16px; border-radius: 16px; text-align: left; font: inherit; color: var(--ink); background: var(--btn); box-shadow: var(--btnsh); border: 1px solid var(--line); cursor: pointer; } #adsh .opt { background: linear-gradient(180deg, #2a313b, #161b22); color: #eef3fa; border-color: #39414c; } @media (prefers-color-scheme: light) { #adsh .sh { background: #e7ebf0; color: #0b0f15; } #adsh .opt { background: linear-gradient(180deg, #ffffff, #d3d9e0); color: #0b0f15; border-color: #9aa3ad; } #adsh .sub, #adsh .opt small, #adsh .amsg { color: #39414c !important; } } #adsh .opt b { display: block; font-size: 17px; } #adsh .opt small { display: block; color: var(--ink2); font-size: 14px; margin-top: 2px; } #adsh .opt svg { flex: none; } #adsh .opt.on { outline: 2px solid var(--acc); } #adsh .opt:disabled { opacity: .55; cursor: default; } #adsh .row2 { display: flex; gap: 10px; justify-content: flex-end; margin-top: 8px; flex-wrap: wrap; } #adsh .seg { display: flex; gap: 8px; margin: 4px 0 12px; } #adsh .seg button { flex: 1; height: 44px; border-radius: 22px; font: inherit; font-weight: 700; color: var(--ink); background: var(--btn); border: 1px solid var(--line); } #adsh .seg button.on { background: var(--acc); color: var(--onacc, #06080c); } #adsh .amsg { min-height: 22px; margin: 6px 0 0; font-size: 15px; color: var(--ink2); } #adsh .amsg.err { color: #ff9b9b; } #adsh .amsg.ok { color: var(--ok, #7fe0a0); }
/* bh-playerbar: the same compact timeline as the app's Now Playing and CD screen: 0:22 ━━━━──── 2:03, a thin rounded bar (the
   played part in ink, the rest grey) and a small round thumb only on hover or while dragging */
.np-bar::before, .np-bar::after { height: 4px; margin-top: -2px; border-radius: 2px; background: color-mix(in srgb, var(--ink) 22%, transparent); } .np-bar::after { background: var(--ink); }
.np-bar .head { width: 12px; height: 12px; margin: -6px 0 0 -6px; box-shadow: 0 1px 4px rgba(0,0,0,.45); transform: scale(.4); transition: opacity .12s, transform .12s; }
.np-bar:hover .head, .np-bar:focus-visible .head, .np-bar.drag .head { opacity: 1; transform: none; } @media (hover: none) { .np-bar:hover:not(.drag):not(:focus-visible) .head { opacity: 0; transform: scale(.4); } }
.np .np-bar { margin-left: 50px; margin-right: 50px; } .np .times { font-size: 13px; font-weight: 600; color: var(--ink2); } .np .np-bar + .times { margin-top: -19.5px; }
</style><script>var __name = __name || (f => f);${toneScript}</script></head><body>${body}</body></html>`;

function offPage(status) {
  return new Response(shell('<title>This link is off · Compass Music Player</title><meta name="robots" content="noindex">', `<main class="off"><div><span class="mark">${LOGO}</span><h1>This link is off</h1><p>The person who shared it turned it off or made a new link. Ask them for the new one.</p><a class="btn main" href="/app">Open Compass Music Player</a></div></main>`),
    { status, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } });
}

function sharePage(s, origin, env) {
  const items = parseItems(s), n = items.length, dur = items.reduce((a, x) => a + (x.dur || 0), 0), fmtMin = t => Math.round(t / 60) + ' min';
  const F = s.kind === 'folder' ? parseFolder(s) || { groups: [], icon: null } : null, ng = F ? F.groups.length : 0, songsTxt = n + (n === 1 ? ' song' : ' songs'), projTxt = ng + (s.album ? (ng === 1 ? ' album' : ' albums') : (ng === 1 ? ' project' : ' projects')); /* bh-albfold */
  const kindTxt = F ? 'Folder' : s.kind === 'project' ? 'Project' : 'Song', desc = [s.artist, F ? projTxt + ', ' + songsTxt : s.kind === 'project' ? songsTxt + (dur ? ', ' + fmtMin(dur) : '') : 'Song', 'Listen on Compass Music Player'].filter(Boolean).join(' · ');
  const gc = F ? F.groups.map((g, k) => g.cover ? `/s/${s.id}/cover/${k}?v=${s.updated || 0}` : null) : [], firstGc = gc.find(Boolean);
  const img = s.cover_key ? `${origin}/s/${s.id}/cover?v=${s.updated || 0}` : firstGc ? origin + firstGc : '';
  const fcov = !F || s.cover_key ? '' : F.icon ? iconSVG(F.icon) : (q => q.length ? `<span class="fgrid n${q.length}">${q.map(u => `<i style="background-image:url('${u}')"></i>`).join('')}</span>` : '')(gc.filter(Boolean).slice(0, 4)); /* like the app: its icon, or the projects' covers */
  const head = `<title>${esc(s.title)}${s.artist ? ' · ' + esc(s.artist) : ''}</title><meta name="description" content="${esc(desc)}"><meta name="robots" content="noindex">
<meta property="og:type" content="${F ? 'music.playlist' : s.kind === 'project' ? 'music.album' : 'music.song'}"><meta property="og:site_name" content="Compass Music Player"><meta property="og:title" content="${esc(s.title)}"><meta property="og:description" content="${esc(desc)}"><meta property="og:url" content="${esc(origin + '/s/' + s.id)}">
${img ? `<meta property="og:image" content="${esc(img)}"><meta property="og:image:alt" content="${esc('Cover of ' + s.title)}"><meta name="twitter:card" content="summary_large_image"><meta name="twitter:image" content="${esc(img)}">` : '<meta name="twitter:card" content="summary">'}<meta name="twitter:title" content="${esc(s.title)}"><meta name="twitter:description" content="${esc(desc)}"><meta name="theme-color" content="#10152a">`;
  const fb = { apiKey: env.FIREBASE_WEB_KEY || '', authDomain: env.FIREBASE_PROJECT + '.firebaseapp.com', projectId: env.FIREBASE_PROJECT };
  const boot = JSON.stringify({ id: s.id, kind: s.kind, fb }).replace(/</g, '\\u003c');
  const covUrl = s.cover_key ? `/s/${s.id}/cover?v=${s.updated || 0}` : firstGc || '';
  const RW = '<svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M9.5 6.5A12 12 0 1 1 4.6 14"/><path d="M9.8 2.5 9.5 6.5l4 .4"/><text x="16" y="20.2" font-size="9" font-weight="700" text-anchor="middle" fill="currentColor" stroke="none" font-family="Arial">10</text></svg>';
  const FF = RW.replace('M9.5 6.5A12 12 0 1 1 4.6 14', 'M22.5 6.5A12 12 0 1 0 27.4 14').replace('M9.8 2.5 9.5 6.5l4 .4', 'M22.2 2.5l.3 4-4 .4');
  const body = `<main class="npm">${covUrl ? `<div class="np-bg" style="background-image:url('${covUrl}')"></div>` : ''}<section class="np" aria-label="Now playing">
<div class="cover${F ? ' fold' : ''}" id="cover" role="img" aria-label="${esc((F ? 'Icon of ' : 'Cover of ') + s.title)}" ${s.cover_key ? `style="background-image:url('/s/${s.id}/cover?v=${s.updated || 0}')"` : ''}>${s.cover_key ? '' : fcov || LOGO.replace(/22/g, '96')}</div>
${s.kind !== 'track' ? '<div class="pgdots" id="pgd" role="tablist" aria-label="Cover or songs"><button class="on" data-pg="0" aria-label="Cover"></button><button data-pg="1" aria-label="Songs"></button></div>' : ''}<div class="np-meta"><div class="np-tt"><h1 id="npT">${esc(s.kind === 'track' || !(items[0] && items[0].title) ? s.title : items[0].title)}</h1><p class="artist">${esc([s.kind === 'track' ? '' : s.title, s.artist].filter(Boolean).join(' · '))}</p><p class="sub" id="sub" hidden>${esc(F ? projTxt + ' · ' + songsTxt : '')}</p></div><span class="eq" id="eq" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></span></div>
<div id="player"><p class="now" id="now" aria-live="polite"></p>
<div class="wave np-bar" id="wave" role="slider" tabindex="0" aria-label="Seek" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><div class="bars" id="bars"></div><div class="bars fill" id="fill"></div><span class="head"></span></div><div class="times"><span id="cur">0:00</span><span id="tot">−0:00</span></div>
<div class="np-ctl"><button class="np-skip np-sm" id="shf" aria-label="Shuffle" aria-pressed="false"><svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M16 3h5v5M4 20 21 3M21 16v5h-5M15 15l6 6M4 4l5 5"/></svg></button><button class="np-skip" id="rw" aria-label="Previous"><svg viewBox="0 0 24 24" width="28" height="28" fill="currentColor"><path d="M6 5h2.5v14H6zM20 5v14L9.5 12z"/></svg></button><button class="play" id="pp" aria-label="Play"><svg class="pi" viewBox="0 0 24 24" fill="currentColor"><path d="M7 4.5v15l13-7.5z"/></svg></button><button class="np-skip" id="ff" aria-label="Next"><svg viewBox="0 0 24 24" width="28" height="28" fill="currentColor"><path d="M15.5 5H18v14h-2.5zM4 5v14l10.5-7z"/></svg></button><button class="np-skip np-sm" id="rpt" aria-label="Repeat" aria-pressed="false"><svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 2l4 4-4 4"/><path d="M3 11V9a3 3 0 0 1 3-3h15M7 22l-4-4 4-4"/><path d="M21 13v2a3 3 0 0 1-3 3H3"/></svg></button></div>
<div class="np-vol" id="volw"><svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/></svg><input type="range" id="vol" min="0" max="1" step="0.01" value="1" aria-label="Volume"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" fill="currentColor" stroke="none"/><path d="M15.5 9a4.5 4.5 0 0 1 0 6M18.3 6.5a8 8 0 0 1 0 11"/></svg></div>
<div class="np-foot">${s.kind !== 'track' ? '<button class="np-air" id="tlb" type="button" aria-controls="list"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01"/></svg><span>Tracklist</span></button>' : ''}<span id="dlw"></span></div></div>
<div id="adsh" hidden role="dialog" aria-modal="true" aria-labelledby="adh"><div class="sh" id="adbox"></div></div><div class="gate" id="gate" hidden><b>Sign in to listen</b><p>Whoever shared this asked listeners to sign in with a Compass account first.</p><button class="btn main" id="signin">Sign in with Google</button><p class="msg" id="gmsg"></p></div>
<p class="msg" id="msg" role="alert"></p></section>
<ol class="${F ? 'flist' : 'list'}" id="list" ${s.kind === 'track' ? 'hidden' : ''}></ol>
<footer><a href="/app">${LOGO}<span>Made with Compass Music Player</span></a></footer></main><audio id="au" preload="metadata" x-webkit-airplay="allow" playsinline></audio>
<script>var __name = __name || (f => f);${wavBytes.toString()}
${mp3Rate.toString()}
${toWav.toString()}
${inkGuardJS}
(${pageMain.toString()})(${boot});
/* bh-contrast: the card, the song list and the footer check the blurred cover behind them and switch to a readable ink if needed
   (strict: the background is a cover, so any text below the line is fixed, not only text that's the wrong way round) */
var INK = inkGuard({ layers: '.np-bg', regions: [{ sel: 'main.npm', strict: true }, { sel: '#adsh:not([hidden]) .sh' }], watch: [['html', { attributes: true, attributeFilter: ['data-skin', 'data-tone'] }], ['#list, #adsh', { childList: true, attributes: true, attributeFilter: ['hidden', 'class'] }]] });</script>`;
  return new Response(shell(head, body, s.skin), { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } });
}

/* The share page's own script. It runs in the browser (this function is sent as text), so it can't use anything from this file. */
function pageMain(B) {
  var $ = function (q) { return document.getElementById(q); }, A = $('au'), M = null, cur = -1, counted = {}, auth = null, bars = 120;
  var PLAY = '<svg class="pi" viewBox="0 0 24 24" fill="currentColor"><path d="M7 4.5v15l13-7.5z"/></svg>', PAUSE = '<svg viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="4.5" width="4" height="15" rx="1"/><rect x="14" y="4.5" width="4" height="15" rx="1"/></svg>';
  var DL = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4v11M7.5 10.5 12 15l4.5-4.5M5 20h14"/></svg>';
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
  var fmt = function (t) { t = Math.max(0, Math.floor(t || 0)); return Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0'); };
  var AB = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
  function peaks(it) { // the desktop sends real peaks; otherwise a soft shape that is the same every time for this song
    if (it && it.w) { var o = []; for (var i = 0; i < it.w.length; i++) o.push(Math.max(0, AB.indexOf(it.w[i])) / 63); return o; }
    var seed = 0, k = String(B.id) + ':' + (it ? it.n : 0); for (var j = 0; j < k.length; j++) seed = (seed * 31 + k.charCodeAt(j)) >>> 0;
    var out = []; for (var b = 0; b < bars; b++) { seed = (seed * 1664525 + 1013904223) >>> 0; out.push(.35 + .45 * Math.abs(Math.sin(b / 7 + (seed % 100) / 60)) * (.6 + (seed % 1000) / 2500)); } return out;
  }
  function drawWave(it) { var p = peaks(it), n = Math.min(p.length, innerWidth < 560 ? 70 : 120), h = '';
    for (var i = 0; i < n; i++) { var v = p[Math.floor(i * p.length / n)]; h += '<i style="height:' + Math.max(8, Math.round(v * 100)) + '%"></i>'; }
    $('bars').innerHTML = h; $('fill').innerHTML = h; }
  function msg(t) { $('msg').textContent = t || ''; }
  function api(path, opt) { opt = opt || {}; var h = {}; var go = function (tok) { if (tok) h.Authorization = 'Bearer ' + tok; if (opt.body) h['Content-Type'] = 'application/json'; return fetch(path, { method: opt.method || 'GET', headers: h, body: opt.body ? JSON.stringify(opt.body) : undefined }).then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok) throw new Error(j.error || 'Error ' + r.status); return j; }); }); };
    return auth && auth.currentUser ? auth.currentUser.getIdToken().then(go) : go(null); }
  function load() { return api('/s/' + B.id + '/meta').then(function (j) { M = j; paint(); }).catch(function (e) { msg(e.message); }); }
  function paint() {
    var locked = M.requireAccount && !M.signedIn; $('gate').hidden = !locked; $('player').hidden = locked;
    $('dlw').innerHTML = '<button class="btn" id="shb" type="button"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v12M7 8l5-5 5 5M5 14v5a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-5"/></svg><span>Share</span></button>' + (M.allowDownload && !locked ? '<a class="btn" id="dlb" href="#">' + DL + '<span>Export</span></a>' : '') + (M.allowCollab ? '<button class="btn" id="cob" type="button">' + HAND + '<span>Ask to collaborate</span></button>' : ''); var cob = $('cob'); if (cob) cob.onclick = askOpen; (function () { var sb = $('shb'); if (sb) sb.onclick = function () { var u = location.href.split('#')[0], t = document.title; if (navigator.share) navigator.share({ title: t, url: u }).catch(function () {}); else if (navigator.clipboard) navigator.clipboard.writeText(u).then(function () { sb.querySelector('span').textContent = 'Link copied'; setTimeout(function () { sb.querySelector('span').textContent = 'Share'; }, 1800); }); }; })();
    var dlb = $('dlb'); if (dlb) dlb.onclick = function (e) { e.preventDefault(); M.items.reduce(function (p, it) { return p.then(function () { return saveSong(it); }); }, Promise.resolve()); };
    if (B.kind === 'folder') paintFolder();
    else if (B.kind === 'project') $('list').innerHTML = lhead() + M.items.map(function (it, i) { return (it.d && (i === 0 || M.items[i - 1].d !== it.d) ? '<li class="dh">' + esc(it.d) + '</li>' : '') + '<li class="' + (i === cur ? 'on' : '') + '"><button class="row" data-n="' + i + '"' + (locked ? ' disabled' : '') + '><span>' + (i + 1) + '</span><b>' + esc(it.title) + '</b><small>' + (it.dur ? fmt(it.dur) : '') + '</small></button>' + (it.dl ? '<a class="dl" href="' + esc(it.dl) + '" data-dn="' + i + '" download aria-label="Download ' + esc(it.title) + '">' + DL + '</a>' : '<span></span>') + '</li>'; }).join('');
    if (cur < 0) { pick(0, false); } }
  /* folder links: each project with its cover, title and play; its songs show under it while it plays (or when opened) */
  var open = {}, NOTE = '<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18V5l12-2v13M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0zM21 16a3 3 0 1 1-6 0 3 3 0 0 1 6 0z"/></svg>';
  function gOf(i) { var it = M.items[i]; return it && it.g != null ? it.g : -1; }
  function gItems(k) { var o = []; for (var i = 0; i < M.items.length; i++) if (M.items[i].g === k) o.push(i); return o; }
  /* bh-plogo: the project's logo (or its title) with the artist under it, above the song list */
  function lhead() { return '<li class="lhead' + (M.logo ? '' : ' nologo') + '">' + (M.logo ? '<img src="' + esc(M.logo) + '" alt="' + esc(M.title) + '">' : '<b>' + esc(M.title) + '</b>') + (M.artist ? '<small>' + esc(M.artist) + '</small>' : '') + '</li>'; }
  function paintFolder() { if (!M || B.kind !== 'folder') return; var locked = M.requireAccount && !M.signedIn, cg = gOf(cur), playing = !A.paused;
    $('list').innerHTML = lhead() + (M.groups || []).map(function (g, k) { var ix = gItems(k), d = ix.reduce(function (a, i) { return a + (M.items[i].dur || 0); }, 0), on = k === cg, op = !!open[k] || on;
      return '<li class="fp' + (on ? ' on' : '') + '"><div class="fp-h"><span class="fp-cov"' + (g.cover ? ' style="background-image:url(\'' + esc(g.cover) + '\')"' : '') + '>' + (g.cover ? '' : NOTE) + '</span>'
        + (g.store && !ix.length ? '<span class="fp-t"><b>' + esc(g.title) + '</b><small>' + esc([g.artist, 'In the Music Store'].filter(Boolean).join(' · ')) + '</small></span><a class="btn fp-store" href="' + esc(g.store) + '" target="_blank" rel="noopener">Open in the Store</a></div>' /* bh-albfold: a Store album in an album folder is a link, never shared songs */
        : '<button class="fp-t" data-gt="' + k + '" aria-expanded="' + op + '"><b>' + esc(g.title) + '</b><small>' + esc([g.artist, ix.length + (ix.length === 1 ? ' song' : ' songs'), d ? fmt(d) : ''].filter(Boolean).join(' · ')) + '</small></button>'
        + '<button class="fp-play" data-gp="' + k + '" aria-label="' + (on && playing ? 'Pause ' : 'Play ') + esc(g.title) + '"' + (locked || !ix.length ? ' disabled' : '') + '>' + (on && playing ? PAUSE : PLAY) + '</button></div>')
        + (op ? '<ol class="list">' + ix.map(function (i, j) { var it = M.items[i]; return '<li class="' + (i === cur ? 'on' : '') + '"><button class="row" data-n="' + i + '"' + (locked ? ' disabled' : '') + '><span>' + (j + 1) + '</span><b>' + esc(it.title) + '</b><small>' + (it.dur ? fmt(it.dur) : '') + '</small></button>' + (it.dl ? '<a class="dl" href="' + esc(it.dl) + '" data-dn="' + i + '" download aria-label="Download ' + esc(it.title) + '">' + DL + '</a>' : '<span></span>') + '</li>'; }).join('') + '</ol>' : '') + '</li>'; }).join(''); }
  function pick(i, go) { var it = M.items[i]; if (!it || !it.src) return; if (cur !== i) { cur = i; A.src = it.src; drawWave(it); var G = B.kind === 'folder' && M.groups && M.groups[gOf(i)];
      if ($('npT') && M.kind !== 'track') $('npT').textContent = it.title; $('now').textContent = G ? G.title + ' · ' + (gItems(gOf(i)).indexOf(i) + 1) + '. ' + it.title : M.items.length > 1 ? (i + 1) + '. ' + it.title : ''; $('tot').textContent = fmt(it.dur); setP(0);
      if (B.kind === 'folder') paintFolder(); else { var L = $('list').children; for (var k = 0; k < L.length; k++) { var rb = L[k].querySelector('.row'); L[k].classList.toggle('on', !!rb && +rb.getAttribute('data-n') === i); } } /* disc headings and the logo heading are rows too */
      if ('mediaSession' in navigator) { try { navigator.mediaSession.metadata = new MediaMetadata({ title: it.title, artist: (G && G.artist) || M.artist || '', album: G ? G.title : B.kind === 'project' ? document.querySelector('h1').textContent : '', artwork: G && G.cover ? [{ src: G.cover, sizes: '512x512' }] : M.cover ? [{ src: M.cover, sizes: '512x512' }] : [] }); } catch (e) { } } }
    if (go) A.play().catch(playErr); }
  function setP(f) { f = Math.max(0, Math.min(1, f || 0)); $('wave').style.setProperty('--p', (f * 100).toFixed(2) + '%'); $('wave').setAttribute('aria-valuenow', Math.round(f * 100)); $('wave').setAttribute('aria-valuetext', fmt(A.currentTime) + ' of ' + fmt(A.duration || (M.items[cur] || {}).dur)); }
  function dur() { return isFinite(A.duration) && A.duration > 0 ? A.duration : (M.items[cur] || {}).dur || 0; }
  function seekTo(f) { var d = dur(); if (!d) return; try { A.currentTime = Math.max(0, Math.min(d - .05, f * d)); } catch (e) { } setP(f); $('cur').textContent = fmt(f * d); }
  $('pp').onclick = function () { if (!M || cur < 0) return; if (A.paused) A.play().catch(playErr); else A.pause(); };
  A.addEventListener('play', function () { $('pp').innerHTML = PAUSE; $('pp').setAttribute('aria-label', 'Pause'); msg(''); paintFolder(); });
  A.addEventListener('pause', function () { $('pp').innerHTML = PLAY; $('pp').setAttribute('aria-label', 'Play'); paintFolder(); });
  A.addEventListener('playing', function () { if (counted[cur]) return; counted[cur] = 1; var t = (M.items[cur].src.split('?t=')[1]) || ''; api('/s/' + B.id + '/play' + (t ? '?t=' + t : ''), { method: 'POST', body: { n: cur } }).catch(function () {}); });
  A.addEventListener('timeupdate', function () { if (drag) return; var d = dur(); setP(d ? A.currentTime / d : 0); $('cur').textContent = fmt(A.currentTime); $('tot').textContent = fmt(d); });
  A.addEventListener('loadedmetadata', function () { $('tot').textContent = fmt(dur()); });
  /* now-playing card controls: back/forward 10 s, volume (hidden where the device controls it, like iPhone), AirPlay or Cast, the bars icon */
  var skip = function (s) { var d = dur(); if (!d || cur < 0) return; try { A.currentTime = Math.max(0, Math.min(d - .05, A.currentTime + s)); } catch (e) { } };
  var shf = false, rpt = false; function nextI() { var n = M.items.length; if (n < 2) return -1; if (shf) { var j = cur; while (j === cur) j = Math.floor(Math.random() * n); return j; } return cur + 1 < n ? cur + 1 : (rpt ? 0 : -1); } $('rw').onclick = function () { if (A.currentTime > 3 || cur <= 0) { A.currentTime = 0; return; } pick(cur - 1, true); }; $('ff').onclick = function () { var j = nextI(); if (j >= 0) pick(j, true); else { A.currentTime = 0; } }; $('shf').onclick = function () { shf = !shf; this.setAttribute('aria-pressed', shf); }; $('rpt').onclick = function () { rpt = !rpt; this.setAttribute('aria-pressed', rpt); };
  (function () { var v = $('vol'); try { A.volume = .5; var ok = Math.abs(A.volume - .5) < .01; A.volume = 1; if (!ok) $('volw').hidden = true; } catch (e) { $('volw').hidden = true; }
    var paintV = function () { v.style.setProperty('--v', (v.value * 100) + '%'); }; v.oninput = function () { A.volume = +v.value; paintV(); }; paintV(); })();
A.addEventListener('play', function () { $('eq').classList.add('on'); }); A.addEventListener('pause', function () { $('eq').classList.remove('on'); });
  /* a GIF cover: still (its first frame) until the song plays; moves only while playing, still again on pause, and always still when the visitor asked for less motion */
  (function () { var cv = $('cover'), bg = document.querySelector('.np-bg'), m = cv && /url\\('([^']+)'\\)/.exec(cv.getAttribute('style') || ''); if (!m) return; var url = m[1], still = '', gif = false, rm = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)');
    var paint = function () { if (!gif || !still) return; var go = !A.paused && !A.ended && !(rm && rm.matches); cv.style.backgroundImage = "url('" + (go ? url : still) + "')"; if (bg) bg.style.backgroundImage = "url('" + still + "')"; };
    fetch(url).then(function (r) { return r.ok ? r.blob() : null; }).then(function (b) { if (!b || b.type !== 'image/gif') return null; gif = true; return createImageBitmap(b); }).then(function (bm) { if (!bm) return; var k = Math.min(1, 1024 / Math.max(bm.width, bm.height)), c = document.createElement('canvas'); c.width = Math.max(1, Math.round(bm.width * k)); c.height = Math.max(1, Math.round(bm.height * k)); c.getContext('2d').drawImage(bm, 0, 0, c.width, c.height); c.toBlob(function (o) { if (o) { still = URL.createObjectURL(o); paint(); } }, 'image/webp', .9); }).catch(function () { });
    ['play', 'pause', 'ended', 'emptied'].forEach(function (ev) { A.addEventListener(ev, paint); }); if (rm && rm.addEventListener) rm.addEventListener('change', paint); })();
  (function () { var np = document.querySelector('.np'), d = $('pgd'), L = $('list'), cov = np && np.querySelector('.cover'); if (!d || !L || !cov) return; var home = L.nextSibling, par = L.parentNode;
  function pg(n) { var on = n === 1 && matchMedia('(max-width: 699px)').matches; np.classList.toggle('listv', on); if (on) { L.classList.add('inpg'); cov.after(L); } else { L.classList.remove('inpg'); par.insertBefore(L, home); } [].forEach.call(d.children, function (b, i) { b.classList.toggle('on', i === (on ? 1 : 0)); }); }
  d.onclick = function (e) { var b = e.target.closest('[data-pg]'); if (b) pg(+b.dataset.pg); };
  var tl = $('tlb'); if (tl) tl.onclick = function () { if (matchMedia('(max-width: 699px)').matches) { pg(np.classList.contains('listv') ? 0 : 1); if (np.classList.contains('listv')) np.scrollIntoView({ block: 'start', behavior: 'smooth' }); } else { L.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); var on = L.querySelector('li.on .row') || L.querySelector('.row'); if (on) on.focus({ preventScroll: true }); } };
  var x0 = null; np.addEventListener('touchstart', function (e) { if (e.target.closest('.cover, #list')) x0 = e.touches[0].clientX; }, { passive: true }); np.addEventListener('touchend', function (e) { if (x0 == null) return; var dx = e.changedTouches[0].clientX - x0; x0 = null; if (Math.abs(dx) > 40) pg(dx < 0 ? 1 : 0); }, { passive: true });
  matchMedia('(max-width: 699px)').addEventListener('change', function () { pg(0); }); })();
A.addEventListener('ended', function () { if (rpt && M.items.length < 2) { A.currentTime = 0; A.play(); return; } var j = nextI(); if (j >= 0) pick(j, true); else { setP(0); A.currentTime = 0; } });
  A.addEventListener('error', function () { if (A.src) why(); });
  /* bh-stream: songs play from an MP3 copy the owner's app makes after uploading. An older link can point at a song whose copy
     isn't there yet, in a format this browser can't play (iPhones can't play 32-bit WAV): say so instead of sitting at 0:00. */
  var PREP = 'This song is still being prepared for playback on phones. Try again in a minute', stallT = 0;
  function why() { var it = M && M.items[cur]; if (!it || !it.src) return; fetch(it.src, { method: 'HEAD' }).then(function (r) { msg(r.ok ? PREP + (it.dl ? ', or download it.' : '.') : r.status === 401 ? 'Sign in to listen.' : "This song couldn't load. The link may have changed: reload the page."); }, function () { msg("This song couldn't load. Check your connection and try again."); }); }
  function playErr(e) { if (e && e.name === 'NotSupportedError') why(); else if (!(e && e.name === 'AbortError')) msg("Couldn't play: " + (e && e.message || 'try again')); }
  A.addEventListener('play', function () { clearTimeout(stallT); var at = cur; stallT = setTimeout(function () { if (at === cur && !A.paused && A.currentTime < .05) why(); }, 9000); });
  A.addEventListener('playing', function () { if ($('msg').textContent.indexOf(PREP) === 0) msg(''); });
  /* downloads give the original file; an MP3 original is turned into a WAV first (wavBytes, mp3Rate and toWav come from src/wav.js) */
  function fname(t) { return String(t || 'song').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '').trim().slice(0, 120) || 'song'; }
  function saveSong(it) { if (!it || !it.dl) return Promise.resolve(); var name = fname(it.title), big = 0;
    var give = function (href, file) { var a = document.createElement('a'); a.href = href; a.download = file || ''; document.body.appendChild(a); a.click(); a.remove(); };
    return toWav(it.dl, function (f) { if (f > .02 || big) { big = 1; msg('Getting ' + name + ' ready… ' + Math.round(f * 100) + '%'); } }, { peek: true }).then(function (x) {
      if (x.skip) { msg(''); return give(it.dl); } /* not an MP3: the browser downloads the original as is */
      var u = URL.createObjectURL(x.blob); give(u, name + (x.wav ? '.wav' : '.mp3')); setTimeout(function () { URL.revokeObjectURL(u); }, 60000); msg(''); }, function (e) { msg(e.message || 'Download failed'); }); }
  var W = $('wave'), drag = false; var at = function (e) { var r = W.getBoundingClientRect(); return (e.clientX - r.left) / r.width; };
  W.addEventListener('pointerdown', function (e) { if (!M || cur < 0) return; drag = true; W.classList.add('drag'); W.setPointerCapture(e.pointerId); setP(at(e)); });
  W.addEventListener('pointermove', function (e) { if (drag) { setP(at(e)); $('cur').textContent = fmt(Math.max(0, Math.min(1, at(e))) * dur()); } });
  W.addEventListener('pointerup', function (e) { if (!drag) return; drag = false; W.classList.remove('drag'); seekTo(at(e)); });
  W.addEventListener('pointercancel', function () { drag = false; W.classList.remove('drag'); });
  W.addEventListener('keydown', function (e) { var d = dur(); if (!d) return; var step = e.key === 'ArrowRight' ? 5 : e.key === 'ArrowLeft' ? -5 : e.key === 'Home' ? -1e9 : e.key === 'End' ? 1e9 : 0; if (!step) return; e.preventDefault(); seekTo((A.currentTime + step) / d); });
  $('list').addEventListener('click', function (e) {
    var dn = e.target.closest('a.dl[data-dn]'); if (dn) { e.preventDefault(); saveSong(M.items[+dn.dataset.dn]); return; }
    var gp = e.target.closest('[data-gp]'), gt = e.target.closest('[data-gt]'); /* folder links: a project's play, or open/close its songs */
    if (gp) { var k = +gp.dataset.gp; if (gOf(cur) === k) { if (A.paused) A.play().catch(playErr); else A.pause(); } else pick(gItems(k)[0], true); return; }
    if (gt) { var kk = +gt.dataset.gt; open[kk] = !open[kk]; paintFolder(); return; } /* the playing project's songs always show */
    var b = e.target.closest('.row'); if (!b) return; var i = +b.dataset.n; if (i === cur) { if (A.paused) A.play(); else A.pause(); } else pick(i, true); });
  document.addEventListener('keydown', function (e) { if (e.key === ' ' && e.target === document.body) { e.preventDefault(); $('pp').click(); } });
  if ('mediaSession' in navigator) { try { navigator.mediaSession.setActionHandler('nexttrack', function () { pick(cur + 1, true); }); navigator.mediaSession.setActionHandler('previoustrack', function () { if (A.currentTime > 3 || cur === 0) A.currentTime = 0; else pick(cur - 1, true); }); } catch (e) { } }
  var resizeT; addEventListener('resize', function () { clearTimeout(resizeT); resizeT = setTimeout(function () { if (M && cur >= 0) drawWave(M.items[cur]); }, 150); });
  drawWave(null);
  /* ---------- Add to library (bh-addlib): copy the songs into your own Compass Music Player library ---------- */
  var PLUS = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>';
  var ICO = { folder: '<svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><path d="M3 6.5A1.5 1.5 0 0 1 4.5 5H9l2 2.5h8.5A1.5 1.5 0 0 1 21 9v9.5a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 18.5z"/></svg>', single: '<svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="2.5"/></svg>', album: '<svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><rect x="3.5" y="3.5" width="17" height="17" rx="3"/><circle cx="12" cy="12" r="4"/></svg>', project: '<svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 6h16M4 12h10M4 18h7M18 14v6M15 17h6"/></svg>', songs: '<svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg>' };
  var AD = null;
  function adClose() { $('adsh').hidden = true; AD = null; }
  $('adsh').addEventListener('click', function (e) { if (e.target === $('adsh')) adClose(); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && AD) adClose(); });
  /* ---------- Ask to collaborate (bh-links2): only when the link allows it; the owner gets the request in Notifications ---------- */
  var HAND = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0M19 8v6M16 11h6"/></svg>';
  function askPaint() { var b = $('adbox'), h = '<h2 id="adh">Ask to collaborate</h2><p class="sub">' + esc(M.artist || 'The owner') + ' gets your request in Compass Music Player and can invite you to ' + esc(M.title) + '.</p>';
    if (AD.step === 'signin') h += '<p class="sub">Sign in with your Compass account to ask.</p><div class="row2"><button class="btn" type="button" id="adx">Cancel</button><button class="btn main" id="adsi" type="button">Sign in with Google</button></div>';
    else if (AD.step === 'load') h += '<p class="amsg">Loading…</p>';
    else if (AD.step === 'form') h += '<textarea id="asknote" maxlength="200" placeholder="A short note (optional)" aria-label="A short note (optional)"></textarea><div class="row2"><button class="btn" type="button" id="adx">Cancel</button><button class="btn main" type="button" id="asksend"' + (AD.busy ? ' disabled' : '') + '>Send request</button></div>';
    else if (AD.step === 'done') h += '<p class="amsg ok" role="status">' + esc(AD.done) + '</p><div class="row2"><button class="btn main" type="button" id="adx">Done</button></div>';
    h += '<p class="amsg' + (AD.err ? ' err' : '') + '" role="alert">' + esc(AD.err || (AD.busy ? 'Sending…' : '')) + '</p>'; var keep = $('asknote') ? $('asknote').value : ''; b.innerHTML = h; if ($('asknote')) $('asknote').value = keep;
    var x = $('adx'); if (x) x.onclick = adClose;
    var si = $('adsi'); if (si) si.onclick = function () { AD.err = ''; signIn().then(function () { if (AD) { AD.step = 'form'; askPaint(); } }).catch(function (e) { if (AD && !/popup-closed|cancelled-popup/.test(e.code || '')) { AD.err = e.message; askPaint(); } }); };
    var go = $('asksend'); if (go) go.onclick = function () { AD.busy = true; AD.err = ''; var note = $('asknote').value; askPaint();
      api('/s/' + B.id + '/ask', { method: 'POST', body: { note: note } }).then(function (j) { AD.busy = false; AD.step = 'done'; AD.done = j.already ? 'You already asked. The owner has your request.' : 'Request sent. The owner will see it in Compass Music Player.'; askPaint(); })
        .catch(function (e) { AD.busy = false; AD.err = e.message; askPaint(); }); };
    var f = b.querySelector('textarea, .row2 .btn.main'); if (f) f.focus(); }
  function askOpen() { AD = { ask: 1, step: 'load' }; if ($('adsh').parentNode !== document.body) document.body.appendChild($('adsh')); $('adsh').hidden = false; askPaint();
    loadFb().then(function () { if (!auth) { firebase.initializeApp(B.fb); auth = firebase.auth(); } return new Promise(function (ok) { var off = auth.onAuthStateChanged(function (u) { if (off) off(); ok(u); }); }); })
      .then(function (u) { if (!AD) return; AD.step = u ? 'form' : 'signin'; askPaint(); }).catch(function () { if (AD) { AD.step = 'signin'; askPaint(); } }); }
  /* ---------- Follow this album (bh-sharemode): a live album shows in your library, read-only, and changes as its owner changes it ---------- */
  var LIVE = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="2.5" fill="currentColor"/><path d="M7.8 7.8a6 6 0 0 0 0 8.4M16.2 7.8a6 6 0 0 1 0 8.4M4.9 4.9a10 10 0 0 0 0 14.2M19.1 4.9a10 10 0 0 1 0 14.2"/></svg>', CHECK = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7"/></svg>';
  function foPaint() { var b = $('adbox'), who = esc(M.artist || 'the owner'), h = '<h2 id="adh">Follow this album</h2><p class="sub">' + esc(M.title) + ' goes in your Compass Music Player library as a <b>live album</b>. It updates as ' + who + ' changes it: new songs, new versions, the order and the cover.</p><p class="sub">You can listen' + (M.allowDownload ? ' and save the songs' : '') + '. Only ' + who + ' can change it.</p>';
    if (AD.step === 'signin') h += '<p class="sub">Sign in with your Compass account to follow it.</p><div class="row2"><button class="btn" type="button" id="adx">Cancel</button><button class="btn main" id="adsi" type="button">Sign in with Google</button></div>';
    else if (AD.step === 'load') h += '<p class="amsg">Loading…</p>';
    else if (AD.step === 'form') h += '<div class="row2"><button class="btn" type="button" id="adx">Cancel</button><button class="btn main" type="button" id="fogo"' + (AD.busy ? ' disabled' : '') + '>' + LIVE + ' Follow</button></div>';
    else if (AD.step === 'following') h = '<h2 id="adh">You follow this album</h2><p class="sub">' + esc(M.title) + ' is in your Compass Music Player library, marked Live.</p><div class="row2"><button class="btn" type="button" id="fooff"' + (AD.busy ? ' disabled' : '') + '>Stop following</button><a class="btn main" href="/app">Open the web app</a></div>';
    else if (AD.step === 'done') h += '<p class="amsg ok" role="status">' + esc(AD.done) + '</p><div class="row2"><a class="btn" href="/app">Open the web app</a><button class="btn main" type="button" id="adx">Done</button></div>';
    h += '<p class="amsg' + (AD.err ? ' err' : '') + '" role="alert">' + esc(AD.err || (AD.busy ? 'One moment…' : '')) + '</p>'; b.innerHTML = h;
    var x = $('adx'); if (x) x.onclick = adClose;
    var si = $('adsi'); if (si) si.onclick = function () { AD.err = ''; signIn().then(function () { return load(); }).then(function () { if (AD) { AD.step = M.following ? 'following' : 'form'; foPaint(); } }).catch(function (e) { if (AD && !/popup-closed|cancelled-popup/.test(e.code || '')) { AD.err = e.message; foPaint(); } }); };
    var go = $('fogo'); if (go) go.onclick = function () { AD.busy = true; AD.err = ''; foPaint();
      api('/v1/shares/' + B.id + '/follow', { method: 'POST' }).then(function () { AD.busy = false; AD.step = 'done'; AD.done = 'You follow ' + M.title + '. It is in your library now, marked Live, in the web app and in Compass Music Player on your computer.'; M.following = true; paint(); foPaint(); })
        .catch(function (e) { AD.busy = false; AD.err = e.message; foPaint(); }); };
    var off = $('fooff'); if (off) off.onclick = function () { AD.busy = true; AD.err = ''; foPaint();
      api('/v1/shares/' + B.id + '/follow', { method: 'DELETE' }).then(function () { M.following = false; paint(); adClose(); }).catch(function (e) { AD.busy = false; AD.err = e.message; foPaint(); }); };
    var f = b.querySelector('.row2 .btn.main, .row2 .btn'); if (f) f.focus(); }
  function followOpen() { AD = { follow: 1, step: 'load' }; if ($('adsh').parentNode !== document.body) document.body.appendChild($('adsh')); $('adsh').hidden = false; foPaint();
    loadFb().then(function () { if (!auth) { firebase.initializeApp(B.fb); auth = firebase.auth(); } return new Promise(function (ok) { var off = auth.onAuthStateChanged(function (u) { if (off) off(); ok(u); }); }); })
      .then(function (u) { if (!AD) return; if (!u) { AD.step = 'signin'; return foPaint(); } return load().then(function () { if (AD) { AD.step = M.following ? 'following' : 'form'; foPaint(); } }); }).catch(function () { if (AD) { AD.step = 'signin'; foPaint(); } }); }
  function adPaint() { var b = $('adbox'), one = B.kind === 'track', cp = M.mode === 'project' || (B.kind === 'folder' && M.album), h = '<h2 id="adh">' + (B.kind === 'folder' && M.album ? 'Get a copy of this album folder' : cp ? (M.album ? 'Get a copy of this album' : 'Get a copy of this project') : 'Add to library') + '</h2><p class="sub">' + esc(M.title) + (M.artist ? ' · ' + esc(M.artist) : '') + (cp ? (B.kind === 'folder' ? ' becomes a folder of the same name in your Compass Music Player Albums, with your own copy of each album in it. Albums from the Music Store stay links to the Store.' : ' becomes your own ' + (M.album ? 'album' : 'project') + ' in Compass Music Player: every song file, the discs, the covers and the details.') + ' Your changes stay yours, and later changes by ' + esc(M.artist || 'the owner') + ' don’t reach your copy.</p>' : ' will be added to your Compass Music Player library with its details.</p>');
    if (AD.step === 'signin') h += '<p class="sub">Sign in with your Compass account to add this.</p><div class="row2"><a class="btn" href="/app?add=' + encodeURIComponent(B.id) + '">Open the web app</a><button class="btn main" id="adsi" type="button">Sign in with Google</button></div>';
    else if (AD.step === 'load') h += '<p class="amsg">Loading your library…</p>';
    else if (AD.step === 'pick') { var o = function (m, t, s) { return '<button class="opt" type="button" data-m="' + m + '"' + (AD.busy ? ' disabled' : '') + '>' + (ICO[m] || ICO[m.split(':')[0]] || ICO.album) + '<span><b>' + t + '</b><small>' + s + '</small></span></button>'; };
      h += one ? o('single', 'Create single', 'Creates a new single with the cover art.') : B.kind === 'folder' ? o('folder', M.album ? 'Copy this album folder' : 'Copy this folder', M.album ? 'A folder in your Albums with a local album of your own for each album in it. Yours to edit.' : 'A folder in your Projects with a project of your own for each project in it.')
        : M.mode === 'project' ? (M.album ? o('album:album', 'Add to Albums', 'A local album of your own: every song in order, the cover and details. Yours to edit.') + o('album:project', 'Add to Projects', 'The same copy as a project to work on: songs, discs, covers and details.') : o('album', 'Copy the whole project', 'A new project of your own: the songs in order, discs, covers, logo and details.')) : o('album', 'Create project', 'Creates a new project with the full tracklist and cover art.'); /* bh-albfold: an album copy lands in Albums or Projects (as) */
      h += o('project', 'Add to project', 'Adds to one of your existing projects.');
      h += o('songs', 'Add to songs', one ? 'Adds the song to Songs without a project.' : 'Adds the songs to Songs without a project.'); }
    else if (AD.step === 'proj') { var P = AD.info.projects || [];
      h += '<div class="seg" role="radiogroup" aria-label="Where in the project"><button type="button" data-w="0" class="' + (AD.cuts ? '' : 'on') + '" role="radio" aria-checked="' + !AD.cuts + '">Tracklist</button><button type="button" data-w="1" class="' + (AD.cuts ? 'on' : '') + '" role="radio" aria-checked="' + !!AD.cuts + '">Undesignated</button></div>';
      h += P.length ? P.map(function (p) { return '<button class="opt" type="button" data-c="' + esc(p.id) + '"' + (AD.busy ? ' disabled' : '') + '>' + ICO.album + '<span><b>' + esc(p.name) + '</b><small>' + esc((p.type === 'ep' ? 'EP' : p.type.charAt(0).toUpperCase() + p.type.slice(1)) + ' · ' + p.songs + (p.songs === 1 ? ' song' : ' songs')) + '</small></span></button>'; }).join('') : '<p class="sub">You have no projects. Create a single or add to Songs instead.</p>';
      h += '<div class="row2"><button class="btn" type="button" id="adbk">Back</button></div>'; }
    else if (AD.step === 'done') h += '<p class="amsg ok" role="status">' + esc(AD.done) + '</p><div class="row2"><a class="btn" href="/app">Open the web app</a><button class="btn main" type="button" id="adx">Done</button></div>';
    if (AD.step !== 'done' && AD.step !== 'proj') h += '<div class="row2"><button class="btn" type="button" id="adx">Cancel</button></div>';
    h += '<p class="amsg' + (AD.err ? ' err' : '') + '" role="alert">' + esc(AD.err || (AD.busy ? 'Adding…' : '')) + '</p>';
    b.innerHTML = h;
    b.querySelectorAll('[data-m]').forEach(function (x) { x.onclick = function () { var m = x.dataset.m; if (m === 'project') { AD.step = 'proj'; AD.err = ''; adPaint(); } else if (m.indexOf('album:') === 0) adGo({ mode: 'album', as: m.slice(6) }); else adGo({ mode: m }); }; });
    b.querySelectorAll('[data-c]').forEach(function (x) { x.onclick = function () { adGo({ mode: 'project', colId: x.dataset.c, cuts: !!AD.cuts }, x.querySelector('b').textContent); }; });
    b.querySelectorAll('[data-w]').forEach(function (x) { x.onclick = function () { AD.cuts = x.dataset.w === '1'; adPaint(); }; });
    var bk = $('adbk'); if (bk) bk.onclick = function () { AD.step = 'pick'; AD.err = ''; adPaint(); };
    var x = $('adx'); if (x) x.onclick = adClose;
    var si = $('adsi'); if (si) si.onclick = function () { AD.err = ''; signIn().then(function () { return adLoad(); }).catch(function (e) { if (AD && !/popup-closed|cancelled-popup/.test(e.code || '')) { AD.err = e.message; adPaint(); } }); };
    var f = b.querySelector('button.opt:not(:disabled), .row2 .btn.main'); if (f) f.focus(); }
  function adLoad() { AD.step = 'load'; adPaint(); return api('/v1/shares/' + B.id + '/add').then(function (j) { AD.info = j; AD.step = 'pick'; adPaint(); }).catch(function (e) { AD.step = 'pick'; AD.info = { projects: [] }; AD.err = e.message; adPaint(); }); }
  function adGo(body, where) { AD.busy = true; AD.err = ''; adPaint();
    api('/v1/shares/' + B.id + '/add', { method: 'POST', body: body }).then(function (j) { var n = j.added === 1 ? 'the song' : j.added + ' songs';
      AD.busy = false; AD.step = 'done'; AD.done = body.mode === 'single' ? 'Added as a single.' : body.mode === 'folder' ? 'Your copy of ' + M.title + ' is in your ' + (j.album ? 'Albums' : 'Projects') + ': ' + j.albums + (j.album ? (j.albums === 1 ? ' album' : ' albums') : (j.albums === 1 ? ' project' : ' projects')) + ' in a folder of the same name.' + (j.store && j.store.length ? ' ' + j.store.length + (j.store.length === 1 ? ' album is' : ' albums are') + ' from the Music Store: open ' + (j.store.length === 1 ? 'it' : 'them') + ' there.' : '') : body.mode === 'album' ? (M.mode === 'project' ? 'Your copy of ' + M.title + ' is in your ' + (body.as === 'project' ? 'Projects' : M.album || body.as === 'album' ? 'Albums' : 'library') + '. It is yours to change.' : 'Added as a project.') : body.mode === 'project' ? 'Added ' + n + ' to ' + (where || 'your project') + (body.cuts ? ' (undesignated).' : '.') : 'Added ' + n + ' to your songs.';
      AD.done += ' It is available in the web app now and will appear in Compass Music Player on your computer after the next sync.'; adPaint(); })
      .catch(function (e) { AD.busy = false; AD.err = e.message; adPaint(); }); }
  function signIn() { return loadFb().then(function () { if (!auth) { firebase.initializeApp(B.fb); auth = firebase.auth(); } if (auth.currentUser) return auth.currentUser;
    var p = new firebase.auth.GoogleAuthProvider(); p.setCustomParameters({ prompt: 'select_account' }); return auth.signInWithPopup(p).catch(function (e) { if (/popup-blocked|operation-not-supported/.test(e.code || '')) return auth.signInWithRedirect(p); throw e; }); }); }
  function addOpen() { AD = { step: 'load', cuts: false }; if ($('adsh').parentNode !== document.body) document.body.appendChild($('adsh')); $('adsh').hidden = false;
    loadFb().then(function () { if (!auth) { firebase.initializeApp(B.fb); auth = firebase.auth(); } return new Promise(function (ok) { var off = auth.onAuthStateChanged(function (u) { if (off) off(); ok(u); }); }); })
      .then(function (u) { if (!AD) return; if (u) adLoad(); else { AD.step = 'signin'; adPaint(); } }).catch(function () { if (AD) { AD.step = 'signin'; adPaint(); } }); adPaint(); }
  function loadFb() { if (window.firebase) return Promise.resolve(); var one = function (src) { return new Promise(function (ok, no) { var s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = function () { no(new Error("Couldn't load sign-in")); }; document.head.appendChild(s); }); };
    return one('https://www.gstatic.com/firebasejs/10.12.2/firebase-app-compat.js').then(function () { return one('https://www.gstatic.com/firebasejs/10.12.2/firebase-auth-compat.js'); }); }
  $('signin').onclick = function () { $('gmsg').textContent = ''; loadFb().then(function () { if (!auth) { firebase.initializeApp(B.fb); auth = firebase.auth(); }
    var p = new firebase.auth.GoogleAuthProvider(); p.setCustomParameters({ prompt: 'select_account' }); return auth.signInWithPopup(p).catch(function (e) { if (/popup-blocked|operation-not-supported/.test(e.code || '')) return auth.signInWithRedirect(p); throw e; }); })
    .then(function () { cur = -1; return load(); }).catch(function (e) { if (!/popup-closed|cancelled-popup/.test(e.code || '')) $('gmsg').textContent = e.message; }); };
  load().then(function () { if (M && M.requireAccount && !M.signedIn) loadFb().then(function () { if (!auth) { firebase.initializeApp(B.fb); auth = firebase.auth(); } auth.onAuthStateChanged(function (u) { if (u && !M.signedIn) { cur = -1; load(); } }); }).catch(function () {}); });
}
