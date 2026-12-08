// Cloud library: each account's projects, songs, covers and CD designs, kept in R2 under users/<uid>/.
//   GET  /v1/cloud                    usage, limit, trial end, when the library list was last saved
//   GET  /v1/cloud/library            the library list (JSON the desktop app writes)
//   PUT  /v1/cloud/library            save the library list
//   POST /v1/cloud/have {keys}        which files are already in the cloud (so only new ones upload)
//   PUT  /v1/cloud/file/:key          upload a file (song, cover, CD image)
//   GET  /v1/cloud/file/:key          download a file
//   POST /v1/cloud/links {keys, play}  short-lived links for the phone; with play: true each song's streaming copy (s:<key>) when there is one
//   POST /v1/cloud/mpu, PUT /v1/cloud/mpu/:n, POST /v1/cloud/mpu/done   big files in parts (a request can't be over 100 MB)
//   GET  /v1/cloud/settings, PUT /v1/cloud/settings {on, scope}   the account's cloud library switch, shared by every client (bh-cloudset)
//   GET  /v1/cloud/edits, POST /v1/cloud/edits {ops}, POST /v1/cloud/edits/ack {ids}   changes made in the web app, applied by the desktop
// Free trial: 5 GB for one week. After that, uploads stop until a plan is chosen.
// Other plans are set from the release site: a size (limit_bytes) and an end date (plan_until, NULL = always), e.g. the 500 GB supporter plan.
import { readObj } from './limits.js';
const VER_ORIGINS = ['Export', 'FL Studio Export', 'Compass Editor', 'Converted', 'Stems', 'Collaboration']; /* the same list as the desktop app's VER_ORIGINS */
export const TRIAL_BYTES = 5 * 1024 ** 3, TRIAL_MS = 7 * 864e5;
const keysOf = v => Array.isArray(v) ? v.filter(keyOk) : []; // a list of file names from a request body; anything else is no names
const GIF_COVER_MAX = 15 * 1048576; // a GIF cover is kept as the file it is, up to this size
const keyOk = k => typeof k === 'string' && /^(?:s:)?[A-Za-z0-9:_.-]{1,120}$/.test(k);
/* streaming copies (bh-stream): for every non-MP3 song the desktop also uploads a small MP3 under s:<key> (phones can't play
   32-bit float WAV, and big files stream slowly). Playing (share links, the phone app, chats) prefers it; downloads always get
   the original. It counts toward storage like any file, and goes when its original goes. */
export const streamKey = k => 's:' + k;
const withStreams = keys => [...new Set([...keys, ...keys.filter(k => !/^s:/.test(k)).map(streamKey)])];

/* ---------- web edits: an operation log (users/<uid>/edits.json) the desktop applies to its library, then acks ----------
   Each op: { id, at, op, ...args }. Ids are the desktop's own ids (letters, digits, _ and -). Only known fields get through. */
export const EDITS_MAX = 2000;
const OPID = /^[A-Za-z0-9_-]{4,40}$/, IDV = /^[A-Za-z0-9_-]{1,40}$/, KINDS = ['album', 'ep', 'mixtape', 'single'], TSTAT = ['demo', 'unmixed', 'final'];
const str = (v, n = 200) => typeof v === 'string' ? v.slice(0, n) : '';
const PMETA = ['label', 'genre', 'copyright', 'phono', 'upc', 'cat'], TMETA = ['genre', 'year', 'isrc', 'label', 'copyright'];
function cleanOp(x) {
  if (!x || typeof x !== 'object' || Array.isArray(x)) return 'A change must be an object';
  if (!OPID.test(x.id || '')) return 'Each change needs an id';
  const o = { id: x.id, op: x.op }, need = (...ks) => { for (const k of ks) { if (!IDV.test(x[k] || '')) return 'Bad ' + k; o[k] = x[k]; } return null; };
  const named = (k, n = 200) => { if (typeof x[k] !== 'string') return 'Bad ' + k; o[k] = x[k].trim().slice(0, n); return null; };
  if (FOLDER_OPS.includes(x.op)) return cleanFolderOp(x, o, need, named); /* folders (bh-folders): see below */
  switch (x.op) {
    case 'newProject': { const c = x.col; if (!c || typeof c !== 'object' || !IDV.test(c.id || '')) return 'Bad project';
      o.col = { id: c.id, name: str(c.name).trim() || 'Untitled project', type: KINDS.includes(c.type) ? c.type : 'album', artists: (Array.isArray(c.artists) ? c.artists : []).filter(a => typeof a === 'string' && a.trim()).slice(0, 10).map(a => a.trim().slice(0, 100)), h1: (+c.h1 || 0) % 360, h2: (+c.h2 || 0) % 360, created: +c.created || Date.now(), ...(c.mine === true ? { mine: true } : {}) }; return o; } /* bh-sharealbum: a copy of a local album is a local album */
    case 'renameProject': return need('colId') || named('name') || (o.name ? o : 'A project needs a name');
    case 'setProjectMeta': { const e = need('colId'); if (e) return e; const f = x.fields; if (!f || typeof f !== 'object') return 'Bad fields'; const out = {};
      if ('artists' in f) { if (!Array.isArray(f.artists)) return 'Bad artists'; out.artists = f.artists.filter(a => typeof a === 'string' && a.trim()).slice(0, 10).map(a => a.trim().slice(0, 100)); }
      if ('type' in f) { if (!KINDS.includes(f.type)) return 'Bad type'; out.type = f.type; }
      if ('targetDate' in f) { if (f.targetDate !== null && !/^\d{4}-\d{2}-\d{2}$/.test(f.targetDate)) return 'Bad release date'; out.targetDate = f.targetDate; }
      if (typeof f.source === 'string' && /^https:\/\/(www\.)?untitled\.stream\//i.test(f.source)) out.source = f.source.slice(0, 500); /* Match to an Untitled link (the web sends it last; without this case the whole batch after it was lost) */
      if ('noCloud' in f) out.noCloud = !!f.noCloud; /* bh-cloudset: true = Keep on this computer (its songs stay out of the cloud), false = Sync to cloud */
      if ('cutsHidden' in f) out.cutsHidden = !!f.cutsHidden; /* bh-addlib: this project's undesignated drawer handle is hidden */
      if ('instHidden' in f) out.instHidden = !!f.instHidden; /* bh-instrumentals: and its Instrumentals drawer */
      if ('actShow' in f) out.actShow = !!f.actShow; /* bh-presence: Show this project in my activity */
      if ('desc' in f) out.desc = str(f.desc, 2000);
      if ('meta' in f) { if (!f.meta || typeof f.meta !== 'object') return 'Bad meta'; out.meta = Object.fromEntries(PMETA.filter(k => typeof f.meta[k] === 'string').map(k => [k, f.meta[k].trim().slice(0, 120)])); }
      if (!Object.keys(out).length) return 'Nothing to change'; o.fields = out; return o; }
    case 'setCover': case 'addCover': case 'removeCover': return need('colId', 'coverId') || o; // the art is uploaded first as art:<coverId>
    case 'setLogo': { const e = need('colId'); if (e) return e; if (x.logoId == null) { o.logoId = null; return o; } return need('logoId') || o; } // bh-plogo: the art is uploaded first as logo:<logoId>; null removes it
    case 'deleteProject': return need('colId') || o;
    case 'pinProject': { const e = need('colId'); if (e) return e; o.on = x.on === true; return o; } // pinned to the top of the Library (phone and web)
    case 'duplicateProject': return need('colId', 'newId') || o; // a copy next to it, same songs; newId is the copy's id
    case 'addTrack': { const e = need('colId'); if (e) return e; const t = x.track; if (!t || typeof t !== 'object' || !IDV.test(t.id || '')) return 'Bad song';
      if (x.disc != null) { if (!IDV.test(x.disc)) return 'Bad disc'; o.disc = x.disc; } if (x.inst === true) o.inst = true; /* bh-instrumentals: into the Instrumentals drawer */
      o.track = { id: t.id, title: str(t.title).trim() || 'Untitled', artist: str(t.artist, 200), ext: /^[a-z0-9]{1,5}$/.test(t.ext || '') ? t.ext : 'mp3', dur: Math.max(0, Math.min(864e2, +t.dur || 0)), size: Math.max(0, +t.size || 0), added: +t.added || Date.now() }; return o; }
    case 'renameTrack': return need('trackId') || named('title') || (o.title ? o : 'A song needs a name');
    case 'clearSource': return need('trackId') || o; // bh-srctag: Remove tag (who a song came from) on the phone or web; the tag itself is only in the library list
    case 'setTrackMeta': { const e = need('trackId'); if (e) return e; const f = x.fields; if (!f || typeof f !== 'object') return 'Bad fields'; const out = {};
      if ('artist' in f) out.artist = str(f.artist).trim();
      if ('bpm' in f) { const b = +f.bpm; if (!(b >= 0 && b <= 400)) return 'Bad tempo'; out.bpm = Math.round(b * 100) / 100; }
      if ('key' in f) out.key = str(f.key, 12);
      if ('status' in f) { if (!TSTAT.includes(f.status)) return 'Bad status'; out.status = f.status; }
      if ('lyrics' in f) out.lyrics = str(f.lyrics, 20000);
      if ('meta' in f) { if (!f.meta || typeof f.meta !== 'object') return 'Bad meta'; out.meta = Object.fromEntries(TMETA.filter(k => typeof f.meta[k] === 'string').map(k => [k, f.meta[k].trim().slice(0, 120)])); if ('explicit' in f.meta) out.meta.explicit = !!f.meta.explicit; }
      if (!Object.keys(out).length) return 'Nothing to change'; o.fields = out; return o; }
    case 'removeTrack': return need('colId', 'trackId') || o;
    case 'reorder': { const e = need('colId'); if (e) return e; if (!Array.isArray(x.order) || x.order.length > 1000 || !x.order.every(i => IDV.test(i || ''))) return 'Bad order'; o.order = [...new Set(x.order)]; return o; }
    case 'moveTrackDisc': return need('colId', 'trackId', 'discId') || o;
    case 'addDisc': { const e = need('colId', 'discId'); if (e) return e; if (x.firstId != null) { if (!IDV.test(x.firstId)) return 'Bad disc'; o.firstId = x.firstId; } o.name = str(x.name, 100).trim(); return o; }
    case 'moveDisc': { const e = need('colId', 'discId'); if (e) return e; o.dir = +x.dir < 0 ? -1 : 1; return o; } // the web's Move disc up/down (it was refused here, so the whole batch was lost)
    case 'removeDisc': return need('colId', 'discId') || o; // Remove disc (its songs stay)
    case 'renameDisc': return need('colId', 'discId') || (typeof x.name === 'string' ? (o.name = x.name.trim().slice(0, 100), o) : 'Bad name');
    // versions of a song (bh-details): the file is uploaded first under the version's id; the desktop keeps them in t.versions, t.ver is the active one
    /* origin: the version's tag, only the ones the apps know (a version the web editor saves is tagged Compass Editor) */
    case 'addVersion': { const e = need('trackId'); if (e) return e; const v = x.version; if (!v || typeof v !== 'object' || !IDV.test(v.id || '')) return 'Bad version';
      o.version = { id: v.id, name: str(v.name, 120).trim() || 'New version', ext: /^[a-z0-9]{1,5}$/.test(v.ext || '') ? v.ext : 'mp3', dur: Math.max(0, Math.min(864e2, +v.dur || 0)), size: Math.max(0, +v.size || 0), added: +v.added || Date.now(), ...(VER_ORIGINS.includes(v.origin) ? { origin: v.origin } : {}) }; return o; }
    case 'setActiveVersion': return need('trackId', 'versionId') || o; // versionId === trackId means the original
    case 'renameVersion': return need('trackId', 'versionId') || named('name', 120) || (o.name ? o : 'A version needs a name');
    /* add to library (bh-addlib): a song copied from someone's share link. Its files are already copied into this cloud (under
       track.id, s:<track.id>). colId: into that project (cuts: its undesignated drawer, else disc or the first disc); no colId: Songs only. */
    case 'importTrack': return cleanImport(x, o);
    /* the undesignated drawer (bh-addlib): songs made for a project that aren't on its tracklist, kept in c.cuts */
    case 'moveToCuts': return need('colId', 'trackId') || o;
    case 'moveFromCuts': { const e = need('colId', 'trackId'); if (e) return e; if (x.disc != null) { if (!IDV.test(x.disc)) return 'Bad disc'; o.disc = x.disc; } return o; }
    /* bh-instrumentals: the Instrumentals drawer (c.inst: songs the project keeps, on neither its tracklist nor in Undesignated) */
    case 'moveToInst': return need('colId', 'trackId') || o;
    case 'moveFromInst': { const e = need('colId', 'trackId'); if (e) return e; if (x.to != null && !['tracks', 'cuts'].includes(x.to)) return 'Bad place'; o.to = x.to === 'cuts' ? 'cuts' : 'tracks'; if (x.disc != null) { if (!IDV.test(x.disc)) return 'Bad disc'; o.disc = x.disc; } return o; }
    /* the Alternates drawer (c.alt) and alternate links (track.altOf), as desktop and web apply them */
    case 'moveToAlt': return need('colId', 'trackId') || o;
    case 'moveFromAlt': { const e = need('colId', 'trackId'); if (e) return e; if (x.to != null && !['tracks', 'cuts'].includes(x.to)) return 'Bad place'; o.to = x.to === 'cuts' ? 'cuts' : 'tracks'; if (x.disc != null) { if (!IDV.test(x.disc)) return 'Bad disc'; o.disc = x.disc; } return o; }
    case 'linkAlt': { const e = need('trackId', 'songId'); if (e) return e; return o.trackId === o.songId ? 'A song can’t be its own alternate' : o; }
    case 'unlinkAlt': return need('trackId') || o;
    /* links: the instrumental (trackId) is the instrumental of the song (songId); kept in the instrumental's instOf */
    case 'linkInst': case 'unlinkInst': { const e = need('trackId', 'songId'); if (e) return e; return o.trackId === o.songId ? 'A song can’t be its own instrumental' : o; }
    /* a disc that plays on its own: off (on: false) means playing the project skips it */
    case 'setDiscPlay': { const e = need('colId', 'discId'); if (e) return e; if (typeof x.on !== 'boolean') return 'Bad setting'; o.on = x.on; return o; }
    /* Library › Undesignated folders (the library's cutDirs): they may hold songs from several projects */
    case 'newCutFolder': { const e = need('folderId') || named('name', 120); if (e) return e; if (!o.name) return 'A folder needs a name'; if (x.trackIds != null) { if (!Array.isArray(x.trackIds) || x.trackIds.length > 1000 || !x.trackIds.every(i => IDV.test(i || ''))) return 'Bad songs'; o.trackIds = [...new Set(x.trackIds)]; } return o; }
    case 'renameCutFolder': return need('folderId') || named('name', 120) || (o.name ? o : 'A folder needs a name');
    case 'deleteCutFolder': return need('folderId') || o;
    case 'moveToCutFolder': { const e = need('trackId'); if (e) return e; if (x.folderId === null || x.folderId === undefined) { o.folderId = null; return o; } return need('folderId') || o; } // folderId null: out of its folder
    case 'cutFolderToProject': return need('folderId', 'newId') || o; // newId: the new project's id
    case 'projectToCutFolder': { const e = need('colId', 'folderId'); if (e) return e; if (x.name != null) { if (typeof x.name !== 'string') return 'Bad name'; o.name = x.name.trim().slice(0, 120); } return o; } // its songs into a folder, then the project is archived
    case 'undesToProject': return need('trackId', 'colId') || o; // an undesignated song onto a project's tracklist
    case 'undesRemove': return need('trackId') || o;
    case 'deleteVersion': return need('trackId', 'versionId') || (o.versionId === o.trackId ? 'The original can’t be deleted' : o);
    /* the folder deck under a project's tracklist (c.deck.f, at most 6 pills), its own folders (c.drawer.folders) and songs filed in them (c.deckOf). See deckApply below. */
    case 'setDeck': { const e = need('colId'); if (e) return e; if (!Array.isArray(x.f) || x.f.length > DECK_MAX || !x.f.every(i => typeof i === 'string' && DECKID.test(i))) return 'Bad folders'; o.f = [...new Set(x.f)]; return o; }
    case 'newDeckFolder': case 'renameDeckFolder': { if (DECK_LOCKED.includes(x.folderId)) return DECK_LOCKED_MSG; const e = need('colId') || (DECKFID.test(x.folderId || '') ? (o.folderId = x.folderId, null) : 'Bad folderId') || named('name', 60); if (e) return e; return o.name ? o : 'A folder needs a name'; }
    case 'deleteDeckFolder': { if (DECK_LOCKED.includes(x.folderId)) return DECK_LOCKED_MSG; return need('colId', 'folderId') || o; }
    case 'moveToDeckFolder': { const e = need('colId', 'trackId'); if (e) return e; if (x.folderId == null) { o.folderId = null; return o; } if (typeof x.folderId !== 'string' || !DECKID.test(x.folderId)) return 'Bad folderId'; o.folderId = x.folderId; return o; }
    default: return 'Unknown change: ' + String(x.op).slice(0, 30);
  }
}
/* ===== the folder deck (docs/ports.md, Deck) ==========================================================================
   c.deck = { f: [folder ids, at most 6], open: { id: true } }; no c.deck.f means DECK_DEFAULT. Locked folders (never renamed or deleted, only left off the row):
   Undesignated (c.cuts), Instrumentals (c.inst), Alternates (c.alt), Demos and Videos. Any other id is a Content Drawer folder (c.drawer.folders [{id, name, p}]).
   c.deckOf = { songId: folderId }: a song filed in Demos, Videos or a folder of your own. It also stays in c.cuts, so older clients still list it in Undesignated. */
export const DECK_UN = '~m.tr.un', DECK_IN = '~m.tr.in', DECK_AL = '~m.tr.al', DECK_DE = '~m.tr.de', DECK_VI = '~m.tr.vi', DECK_MAX = 6;
export const DECK_LOCKED = [DECK_UN, DECK_IN, DECK_AL, DECK_DE, DECK_VI], DECK_DEFAULT = [DECK_UN, DECK_IN, DECK_AL, DECK_DE, DECK_VI];
const DECKID = /^(~m\.(tr|mt)\.[a-z]{2}|[A-Za-z0-9_-]{1,40})$/, DECKFID = /^[A-Za-z0-9_-]{1,24}$/; /* a drawer folder's own id is at most 24 characters (the desktop's drwClean) */
const DECK_LOCKED_MSG = 'Undesignated, Instrumentals, Alternates, Demos and Videos can’t be renamed or deleted';
/* apply a deck op to a project (c) of a library list; hasSong: the song is in the library. The same rules as the desktop's webEditApply and the web's edApply.
   true: something changed. */
export function deckApply(c, o, hasSong = true) {
  if (!c || c.type === 'folder' || c.mine) return false;
  const deck = () => { c.deck = c.deck && typeof c.deck === 'object' ? c.deck : {}; if (!Array.isArray(c.deck.f)) c.deck.f = DECK_DEFAULT.slice(); return c.deck; };
  const drawer = () => { if (!c.drawer || typeof c.drawer !== 'object') c.drawer = { v: 1, at: 0, folders: [], items: {}, ups: [] }; if (!Array.isArray(c.drawer.folders)) c.drawer.folders = []; return c.drawer; };
  const own = id => c.drawer && Array.isArray(c.drawer.folders) ? c.drawer.folders.find(f => f && f.id === id) : null;
  const out = id => { ['tracks', 'cuts', 'inst', 'alt'].forEach(k => { if (Array.isArray(c[k])) c[k] = c[k].filter(x => x !== id); }); if (c.discOf) delete c.discOf[id]; if (c.deckOf) delete c.deckOf[id]; };
  switch (o.op) {
    case 'setDeck': { const D = deck(), f = o.f.slice(0, DECK_MAX); if (JSON.stringify(D.f) === JSON.stringify(f)) return false; D.f = f; return true; }
    case 'newDeckFolder': { if (own(o.folderId)) return false; drawer().folders.push({ id: o.folderId, name: o.name, p: null }); const D = deck(); if (D.f.length < DECK_MAX && !D.f.includes(o.folderId)) D.f.push(o.folderId); return true; }
    case 'renameDeckFolder': { const f = own(o.folderId); if (!f || f.name === o.name) return false; f.name = o.name; return true; }
    case 'deleteDeckFolder': { const f = own(o.folderId), D = c.drawer; if (!f) return false; /* its songs go back to Undesignated, its files and subfolders to where it was (the drawer's root for a deck folder) */
      D.folders.forEach(x => { if (x && x.p === f.id) x.p = f.p || null; }); Object.values(D.items && typeof D.items === 'object' ? D.items : {}).forEach(it => { if (it && it.f === f.id) { if (f.p) it.f = f.p; else delete it.f; } });
      D.folders = D.folders.filter(x => x !== f); if (D.icons) delete D.icons[f.id];
      if (c.deck && Array.isArray(c.deck.f)) c.deck.f = c.deck.f.filter(x => x !== f.id); if (c.deck && c.deck.open) delete c.deck.open[f.id];
      if (c.deckOf) Object.keys(c.deckOf).forEach(k => { if (c.deckOf[k] === f.id) delete c.deckOf[k]; }); return true; }
    case 'moveToDeckFolder': { const id = o.trackId, to = o.folderId; if (!hasSong) return false;
      if (to === DECK_IN || to === DECK_AL) { const k = to === DECK_IN ? 'inst' : 'alt'; out(id); c[k] = [...(c[k] || []), id]; return true; }
      if (to && to !== DECK_UN && to !== DECK_DE && to !== DECK_VI && !own(to)) return false; /* a folder that isn't here (deleted meanwhile): nothing to do */
      out(id); c.cuts = [...(c.cuts || []), id]; if (to && to !== DECK_UN) c.deckOf = { ...(c.deckOf || {}), [id]: to }; return true; }
  }
  return false;
}
export const DECK_OPS = ['setDeck', 'newDeckFolder', 'renameDeckFolder', 'deleteDeckFolder', 'moveToDeckFolder'];
/* ===== end folder deck ===== */
const FILEKEY = /^[A-Za-z0-9_-]{1,60}$/, DAWS = ['fl', 'ableton', 'logic', 'studioone', 'reaper', 'cubase', 'bitwig', 'protools', 'reason', 'garageband'];
function cleanImport(x, o) {
  if (x.colId != null) { if (!IDV.test(x.colId)) return 'Bad colId'; o.colId = x.colId; if (x.disc != null) { if (!IDV.test(x.disc)) return 'Bad disc'; o.disc = x.disc; } if (x.cuts) o.cuts = true; }
  const t = x.track; if (!t || typeof t !== 'object' || !IDV.test(t.id || '')) return 'Bad song';
  const tr = { id: t.id, title: str(t.title).trim() || 'Untitled', artist: str(t.artist).trim(), ext: /^[a-z0-9]{1,5}$/.test(t.ext || '') ? t.ext : 'mp3', dur: Math.max(0, Math.min(864e2, +t.dur || 0)), size: Math.max(0, +t.size || 0), added: +t.added || Date.now() };
  const b = +t.bpm; if (b > 0 && b <= 400) tr.bpm = Math.round(b * 100) / 100; if (t.key) tr.key = str(t.key, 12); if (TSTAT.includes(t.status)) tr.status = t.status;
  if (typeof t.lyrics === 'string' && t.lyrics) tr.lyrics = t.lyrics.slice(0, 20000);
  if (Array.isArray(t.features)) tr.features = t.features.filter(a => typeof a === 'string' && a.trim()).slice(0, 10).map(a => a.trim().slice(0, 100));
  if (Array.isArray(t.credits)) tr.credits = t.credits.filter(c => c && typeof c.role === 'string' && typeof c.name === 'string' && c.name.trim()).slice(0, 40).map(c => ({ role: c.role.trim().slice(0, 60), name: c.name.trim().slice(0, 100) }));
  if (t.meta && typeof t.meta === 'object') { tr.meta = Object.fromEntries(TMETA.filter(k => typeof t.meta[k] === 'string' && t.meta[k]).map(k => [k, t.meta[k].trim().slice(0, 120)])); if (t.meta.explicit) tr.meta.explicit = true; }
  /* Launcher / DAW links: names only (the sharer's paths mean nothing here); blob: a DAW project file copied into this cloud as daw:<blob> (not 'file': the desktop drops path-like keys) */
  if (Array.isArray(t.daw)) tr.daw = t.daw.filter(L => L && typeof L.name === 'string' && L.name.trim()).slice(0, 20).map(L => ({ name: L.name.replace(/[\\/:*?"<>|\u0000-\u001f]/g, '').trim().slice(0, 120) || 'project', ...(typeof L.blob === 'string' && FILEKEY.test(L.blob) ? { blob: L.blob } : {}), ...(DAWS.includes(L.app) ? { app: L.app } : {}), ...(typeof L.role === 'string' && L.role.trim() ? { role: L.role.trim().slice(0, 40) } : {}), ...(typeof L.size === 'number' ? { size: Math.max(0, L.size) } : {}) }));
  if (Number.isInteger(t.dawDef) && t.dawDef >= 0 && t.dawDef < 20) tr.dawDef = t.dawDef;
  const f = t.from; if (f && typeof f === 'object') tr.from = { share: /^[A-Za-z0-9_-]{10,12}$/.test(f.share || '') ? f.share : '', title: str(f.title).trim(), artist: str(f.artist).trim(), at: +f.at || Date.now() };
  o.track = tr; return o;
}
/* the server adds edits too (bh-addlib: Add to library from a share link). Same checks as ones the web app sends. */
export async function appendEdits(env, uid, ops) {
  const clean = []; for (const x of ops) { const c = cleanOp(x); if (typeof c === 'string') return { error: [400, c] }; clean.push(c); }
  return editsRW(env, `users/${uid}/edits.json`, d => { const have = new Set(d.ops.map(o => o.id)), add = clean.filter(o => !have.has(o.id));
    if (d.ops.length + add.length > EDITS_MAX) return { error: [409, 'Too many changes are waiting for Compass Music Player on your computer. Open it to sync, then try again.'] };
    const now = Date.now(); add.forEach(o => { o.at = now; d.ops.push(o); }); return { added: add.length }; }, uid);
}
/* ===== folders (bh-folders) ==========================================================================================
   newFolder {col: {id, name, created, h1, h2, mine?}, from?: [colId, colId]}  an empty folder (mine: true, an album folder in Albums), or (from) the one made by dropping a project on another
   renameFolder {folderId, name}     setFolderIcon {folderId, icon: null | {kind: 'cover', id} | {kind: 'emoji', e, color} | {kind: 'glyph', g, color}}
   moveIntoFolder {colId, folderId}  moveOutOfFolder {colId}  disbandFolder {folderId} (its projects go back where the folder was)
   The desktop applies them with its own folder helpers, so its rules hold: no folder inside itself, projects and albums don't mix. */
export const FOLDER_OPS = ['newFolder', 'renameFolder', 'setFolderIcon', 'moveIntoFolder', 'moveOutOfFolder', 'disbandFolder'];
export const FOLDER_GLYPHS = ['folder', 'music', 'disc', 'headphones', 'mic', 'star', 'heart', 'bolt', 'moon', 'flame'];
const COLOR = /^#[0-9a-f]{6}$/i;
function cleanFolderOp(x, o, need, named) {
  switch (x.op) {
    case 'newFolder': { const c = x.col; if (!c || typeof c !== 'object' || !IDV.test(c.id || '')) return 'Bad folder';
      o.col = { id: c.id, name: str(c.name, 200).trim() || 'New folder', h1: (+c.h1 || 0) % 360, h2: (+c.h2 || 0) % 360, created: +c.created || Date.now(), ...(c.mine === true ? { mine: true } : {}) }; /* bh-albfold: an album folder */
      if (x.from != null) { if (!Array.isArray(x.from) || x.from.length !== 2 || !x.from.every(i => IDV.test(i || '')) || x.from[0] === x.from[1] || x.from.includes(c.id)) return 'Bad from'; o.from = [x.from[0], x.from[1]]; }
      return o; }
    case 'renameFolder': return need('folderId') || named('name') || (o.name ? o : 'A folder needs a name');
    case 'setFolderIcon': { const e = need('folderId'); if (e) return e; const i = x.icon;
      if (i === null) { o.icon = null; return o; } if (!i || typeof i !== 'object') return 'Bad icon';
      if (i.kind === 'cover') { if (!IDV.test(i.id || '')) return 'Bad icon'; o.icon = { kind: 'cover', id: i.id }; return o; } // the picture is uploaded first as art:<id>
      if (!COLOR.test(i.color || '')) return 'Bad colour';
      if (i.kind === 'emoji') { if (typeof i.e !== 'string' || !i.e.trim() || i.e.length > 16 || /[\u0000-\u001f<>&"'`\\]/.test(i.e)) return 'Bad emoji'; o.icon = { kind: 'emoji', e: i.e.trim(), color: i.color.toLowerCase() }; return o; }
      if (i.kind === 'glyph') { if (!FOLDER_GLYPHS.includes(i.g)) return 'Bad glyph'; o.icon = { kind: 'glyph', g: i.g, color: i.color.toLowerCase() }; return o; }
      return 'Bad icon'; }
    case 'moveIntoFolder': return need('colId', 'folderId') || (o.colId === o.folderId ? "A folder can't go inside itself" : o);
    case 'moveOutOfFolder': return need('colId') || o;
    case 'disbandFolder': return need('folderId') || o;
  }
  return 'Unknown change';
}
/* ===== end folders ===== */
async function editsRW(env, key, fn, uid) { // read, change, write back only if nobody wrote in between (else try again)
  for (let i = 0; i < 6; i++) {
    const o = await env.FILES.get(key); let d = { ops: [] }; if (o) { try { d = JSON.parse(await o.text()); } catch (e) { } } if (!Array.isArray(d.ops)) d.ops = [];
    const r = fn(d); if (r.error) return r;
    const text = JSON.stringify(d), w = await env.FILES.put(key, text, { httpMetadata: { contentType: 'application/json' }, ...(o ? { onlyIf: { etagMatches: o.etag } } : {}) });
    if (w) { if (uid) await countList(env, uid, 'edits_bytes', w.size); return r; } // counted toward storage (capped at 2 MB above)
  }
  return { error: [503, 'The cloud is busy. Try again.'] };
}

export async function account(env, uid) {
  let a = await env.DB.prepare('SELECT * FROM cloud_users WHERE uid = ?').bind(uid).first();
  if (!a) { const now = Date.now(); await env.DB.prepare('INSERT OR IGNORE INTO cloud_users (uid, bytes, trial_start, plan) VALUES (?, 0, ?, ?)').bind(uid, now, 'trial').run(); a = { uid, bytes: 0, trial_start: now, plan: 'trial', library_at: null }; }
  return a;
}
export const limitOf = a => a.plan === 'trial' ? TRIAL_BYTES : (a.limit_bytes || TRIAL_BYTES);
/* ---------- storage used, safe when requests run in parallel (bh-sec2) ----------
   take(): the check and the change are one statement, so parallel uploads can't all pass on the same old total.
   giveBack(): space comes back only from the request that really removed a file: removeOnce() first swaps the file for an
   empty one with an R2 write that only works if the file is still the one it read, so of several parallel removals one wins. */
export const take = async (env, uid, n, limit) => !(n > 0) || !!(await env.DB.prepare('UPDATE cloud_users SET bytes = bytes + ?1 WHERE uid = ?2 AND bytes + ?1 <= ?3').bind(n, uid, limit).run()).meta.changes;
export const giveBack = (env, uid, n) => n > 0 ? env.DB.prepare('UPDATE cloud_users SET bytes = MAX(0, bytes - ?) WHERE uid = ?').bind(n, uid).run() : null;
export async function removeOnce(env, keys) { // the bytes this call removed (0 for files someone else removed first)
  let freed = 0;
  for (let i = 0; i < keys.length; i += 50) {
    const part = keys.slice(i, i + 50), heads = await Promise.all(part.map(k => env.FILES.head(k)));
    const won = await Promise.all(part.map((k, j) => heads[j] && env.FILES.put(k, new Uint8Array(0), { onlyIf: { etagMatches: heads[j].etag } }).catch(() => null)));
    const gone = part.filter((k, j) => won[j]); won.forEach((w, j) => { if (w) freed += heads[j].size; }); if (gone.length) await env.FILES.delete(gone);
  }
  return freed;
}
/* the library list and the web-edits log count toward storage too (bh-sec3). lib_bytes / edits_bytes remember how much of
   each is counted, so the change is one statement (parallel saves can't count twice). A full account can always still save
   a list up to LIST_GRACE over its limit, so sync never stops because the songs filled the space. */
export const LIST_GRACE = 16 * 1024 ** 2;
export async function countList(env, uid, col, size, limit) {
  if (limit == null) { await env.DB.prepare(`UPDATE cloud_users SET bytes = MAX(0, bytes + (?1 - ${col})), ${col} = ?1 WHERE uid = ?2`).bind(size, uid).run(); return true; }
  return !!(await env.DB.prepare(`UPDATE cloud_users SET bytes = MAX(0, bytes + (?1 - ${col})), ${col} = ?1 WHERE uid = ?2 AND (?1 <= ${col} OR bytes + (?1 - ${col}) <= ?3)`).bind(size, uid, limit).run()).meta.changes;
}
/* big uploads (bh-sec3): each started one is recorded with the size it said, and that space is held until it finishes or is
   aborted. Ones left unfinished for a day are aborted by the hourly cleanup and their space comes back. */
export const MPU_TTL = 864e5;
const mpuRelease = async (env, uid, id) => { const r = await env.DB.prepare('DELETE FROM cloud_mpu WHERE upload_id = ? AND uid = ? RETURNING size').bind(id, uid).first(); if (r && r.size > 0) await giveBack(env, uid, r.size); return !!r; };
export async function mpuCleanup(env, now = Date.now()) {
  if (!env.FILES) return 0; const old = (await env.DB.prepare('SELECT * FROM cloud_mpu WHERE created < ? LIMIT 500').bind(now - MPU_TTL).all()).results; let n = 0;
  for (const u of old) { try { await env.FILES.resumeMultipartUpload(`users/${u.uid}/files/${u.key}`, u.upload_id).abort(); } catch (e) { } if (await mpuRelease(env, u.uid, u.upload_id)) n++; }
  return n;
}
/* The plan (cloud_users.plan, set from the admin panel until payments are wired) is the one store: trial (the free week; free after it), supporter and custom
   (the old plans, treated as Artist level so nobody loses anything), and the tiers of docs/plan-pricing.md. Drawer sync needs Artist or higher. */
export const TIER_GB = { listener: 100, artist: 500, producer: 1024, collective: 3072, label: 10240 };
const TIER_RANK = { free: 0, listener: 1, artist: 2, producer: 3, collective: 4, label: 5 };
export const tierOf = a => { const p = a && a.plan; if (!p || p === 'trial') return 'free'; if (a.plan_until && Date.now() >= a.plan_until) return 'free'; /* an ended plan is no plan */ return TIER_RANK[p] != null ? p : 'artist'; /* supporter, custom and other named plans: Artist level */ };
export const tierAtLeast = (a, t) => TIER_RANK[tierOf(a)] >= TIER_RANK[t];
/* ENFORCE_PLANS (a worker variable, default OFF; set it to 1 in wrangler.toml [vars] or the dashboard to turn plan rules on): while off, every signed-in account
   gets the full drawer (cloud sync, storage tools, every drawer action), so nothing is gated before the release. The free week's time limit (trial) follows the same switch. */
export const enforced = env => /^(1|true|on|yes)$/i.test(String((env && env.ENFORCE_PLANS) || ''));
export const hasPro = a => !!(a && a.pro); /* Music Player Pro, bought or subscribed (cloud_users.pro, set from the admin Accounts page) */
export const drawerSync = (a, env) => !enforced(env) || tierAtLeast(a, 'artist') || hasPro(a);
export const isDrawerKey = k => typeof k === 'string' && /^(?:s:)?dr:/.test(k);
const DRAWER_NO = 'Syncing the Content Drawer to the cloud needs the Artist tier or higher. Your drawer stays on this computer.';
export async function drawerUsage(env, uid) { let bytes = 0, files = 0, cursor; const pre = `users/${uid}/files/dr:`;
  for (let i = 0; i < 50; i++) { const l = await env.FILES.list({ prefix: pre, cursor, limit: 1000 }); for (const o of l.objects) { if (o.size > 0) { bytes += o.size; files++; } } if (!l.truncated) break; cursor = l.cursor; }
  return { bytes, files }; }
/* The free week's time limit is part of the same release switch (owner, 2026-11-29): while ENFORCE_PLANS is off the trial never runs out (the 5 GB size still applies). */
export const trialRuns = env => enforced(env);
export const canUpload = (a, env) => a.plan === 'trial' ? !trialRuns(env) || Date.now() < a.trial_start + TRIAL_MS : !a.plan_until || Date.now() < a.plan_until;

export const CLOUD_SCOPES = ['pick', 'all'], SETTING_BY = ['web', 'phone', 'desktop'];
async function readSettings(env, base) { const o = await env.FILES.get(base + 'settings.json'); let d = null; try { d = o ? JSON.parse(await o.text()) : null; } catch (e) { d = null; }
  d = d && typeof d === 'object' ? d : {}; return { on: typeof d.on === 'boolean' ? d.on : null, scope: CLOUD_SCOPES.includes(d.scope) ? d.scope : null, at: +d.at || 0, by: SETTING_BY.includes(d.by) ? d.by : null }; }
export async function cloudRoute(req, env, user, p, m, json, fail, streamLink) {
  if (!p.startsWith('/v1/cloud')) return null;
  if (!env.FILES) return fail(503, 'Cloud storage is not enabled');
  const a = await account(env, user.uid), base = `users/${user.uid}/`;
  const fresh = async () => { const r = await env.DB.prepare('SELECT bytes FROM cloud_users WHERE uid = ?').bind(user.uid).first(); if (r) a.bytes = r.bytes; };
  const info = () => ({ tier: tierOf(a), drawerSync: drawerSync(a, env), pro: hasPro(a), enforced: enforced(env), bytes: a.bytes, limit: limitOf(a), plan: a.plan, trialEnds: a.plan === 'trial' && trialRuns(env) ? a.trial_start + TRIAL_MS : null, planUntil: a.plan_until || null, canUpload: canUpload(a, env), libraryAt: a.library_at });
  if (p === '/v1/cloud' && m === 'GET') return json(info());
  if (p === '/v1/cloud/library' && m === 'GET') { const o = await env.FILES.get(base + 'library.json'); return o ? new Response(o.body, { headers: { 'content-type': 'application/json', 'access-control-allow-origin': '*' } }) : json({ empty: true }); }
  if (p === '/v1/cloud/library' && m === 'PUT') {
    const text = await req.text(); if (text.length > 60e6) return fail(413, 'The library list is too large'); try { JSON.parse(text); } catch (e) { return fail(400, 'Invalid library list'); }
    const size = new TextEncoder().encode(text).length; if (!(await countList(env, user.uid, 'lib_bytes', size, limitOf(a) + LIST_GRACE))) return fail(413, 'Your cloud storage is full. Free up space or choose a larger plan.');
    const now = Date.now(); await env.FILES.put(base + 'library.json', text, { httpMetadata: { contentType: 'application/json' } }); await env.DB.prepare('UPDATE cloud_users SET library_at = ? WHERE uid = ?').bind(now, user.uid).run(); a.library_at = now; await fresh(); return json({ ok: true, ...info() });
  }
  /* bh-cloudset: the account's cloud library setting (users/<uid>/settings.json), so any client can switch it. on: true/false
     (null until a client has saved one), scope: 'pick' (only chosen projects) or 'all' (full sync), at: when it was changed, by: which
     kind of client changed it. The desktop applies a newer setting on start and on every sync. */
  if (p === '/v1/cloud/settings' && m === 'GET') return json(await readSettings(env, base));
  if (p === '/v1/cloud/settings' && m === 'PUT') {
    const body = await req.json().catch(() => null); if (!body || typeof body !== 'object' || Array.isArray(body)) return fail(400, 'Invalid settings');
    const cur = await readSettings(env, base), next = { ...cur };
    if ('on' in body) { if (typeof body.on !== 'boolean') return fail(400, 'Bad on'); next.on = body.on; }
    if ('scope' in body) { if (!CLOUD_SCOPES.includes(body.scope)) return fail(400, 'Bad scope'); next.scope = body.scope; }
    if (!('on' in body) && !('scope' in body)) return fail(400, 'Nothing to change');
    next.at = Date.now(); next.by = SETTING_BY.includes(body.by) ? body.by : 'web';
    await env.FILES.put(base + 'settings.json', JSON.stringify(next), { httpMetadata: { contentType: 'application/json' } }); return json({ ok: true, ...next });
  }
  // projects another device asked for: the computer that has them uploads them on its next sync
  if (p === '/v1/cloud/requests' && m === 'GET') { const o = await env.FILES.get(base + 'requests.json'); return json({ requests: o ? JSON.parse(await o.text()) : [] }); }
  if (p === '/v1/cloud/requests' && m === 'PUT') { const body = await req.json().catch(() => null); const list = Array.isArray(body) ? body.filter(x => x && typeof x.id === 'string').slice(0, 500).map(x => ({ id: x.id.slice(0, 64), at: +x.at || Date.now() })) : []; await env.FILES.put(base + 'requests.json', JSON.stringify(list), { httpMetadata: { contentType: 'application/json' } }); return json({ ok: true, requests: list }); }
  // edits made in the web app, waiting for the desktop: GET the list, POST {ops} to add, POST /ack {ids} once applied
  if (p === '/v1/cloud/edits' && m === 'GET') { const o = await env.FILES.get(base + 'edits.json'); const d = o ? JSON.parse(await o.text()) : { ops: [] }; return json({ ops: d.ops || [], max: EDITS_MAX }); }
  if (p === '/v1/cloud/edits' && m === 'POST') {
    const text = await req.text(); if (text.length > 512e3) return fail(413, 'Too many changes at once');
    let body; try { body = JSON.parse(text); } catch (e) { return fail(400, 'Invalid list of changes'); }
    const list = Array.isArray(body && body.ops) ? body.ops : null; if (!list || !list.length || list.length > 200) return fail(400, 'Send 1 to 200 changes');
    const clean = []; for (const x of list) { const c = cleanOp(x); if (typeof c === 'string') return fail(400, c); clean.push(c); }
    const r = await editsRW(env, base + 'edits.json', d => { const have = new Set(d.ops.map(o => o.id)), add = clean.filter(o => !have.has(o.id)); // the same change sent twice counts once
      if (d.ops.length + add.length > EDITS_MAX || JSON.stringify(d.ops).length + JSON.stringify(add).length > 2e6) return { error: [409, 'Too many changes are waiting for Compass Music Player on your computer. Open it to sync, then try again.'] };
      const now = Date.now(); add.forEach(o => { o.at = now; d.ops.push(o); }); return { added: add.length, waiting: d.ops.length }; }, user.uid);
    return r.error ? fail(...r.error) : json({ ok: true, ...r });
  }
  if (p === '/v1/cloud/edits/ack' && m === 'POST') {
    const body = await readObj(req), ids = new Set((Array.isArray(body.ids) ? body.ids : []).filter(x => typeof x === 'string' && OPID.test(x)).slice(0, EDITS_MAX));
    const r = await editsRW(env, base + 'edits.json', d => { const before = d.ops.length; d.ops = d.ops.filter(o => !ids.has(o.id)); return { removed: before - d.ops.length, waiting: d.ops.length }; }, user.uid);
    return r.error ? fail(...r.error) : json({ ok: true, ...r });
  }
  if (p === '/v1/cloud/files' && m === 'GET') { // every file in your cloud with its size (for managing what's up there)
    const files = []; let cursor; for (let i = 0; i < 50; i++) { const l = await env.FILES.list({ prefix: base + 'files/', cursor, limit: 1000 }); for (const o of l.objects) files.push([o.key.slice(base.length + 6), o.size]); if (!l.truncated) break; cursor = l.cursor; }
    return json({ files, ...info() });
  }
  if (p === '/v1/cloud/remove' && m === 'POST') { // take files out of the cloud (the projects stay listed)
    const body = await readObj(req), keys = [...new Set(withStreams([...new Set(keysOf(body.keys))].slice(0, 5000)))]; /* a song's streaming copy goes with it */
    const freed = await removeOnce(env, keys.map(k => base + 'files/' + k)); // parallel removals of the same file give its space back once
    if (freed) { await giveBack(env, user.uid, freed); await fresh(); }
    return json({ ok: true, freed, ...info() });
  }
  if (p === '/v1/cloud/have' && m === 'POST') {
    const body = await readObj(req), keys = keysOf(body.keys).slice(0, 5000), have = [];
    for (let i = 0; i < keys.length; i += 100) { const chunk = keys.slice(i, i + 100); const res = await Promise.all(chunk.map(k => env.FILES.head(base + 'files/' + k))); res.forEach((h, j) => { if (h) have.push(chunk[j]); }); }
    return json({ have });
  }
  if (p === '/v1/cloud/links' && m === 'POST') {
    const body = await readObj(req), out = {}, stream = [], keys = keysOf(body.keys).slice(0, 500);
    const has = []; if (body.play) for (let i = 0; i < keys.length; i += 50) has.push(...await Promise.all(keys.slice(i, i + 50).map(k => /^s:/.test(k) ? null : env.FILES.head(base + 'files/' + streamKey(k))))); /* play: the MP3 copy when there is one */
    for (let i = 0; i < keys.length; i++) { const k = keys[i], use = has[i] ? streamKey(k) : k; if (has[i]) stream.push(k); out[k] = await streamLink(env, '@' + user.uid, 'files/' + use, user.uid); }
    return json({ links: out, stream });
  }
  // big files go up in parts: start, send each part, finish
  if (p === '/v1/cloud/mpu' && m === 'POST') {
    const body = await readObj(req), k = body.key; if (!keyOk(k)) return fail(400, 'Invalid file name');
    if (!canUpload(a, env)) return fail(402, a.plan === 'trial' ? 'Your free cloud week has ended. Choose a plan to keep uploading.' : 'Your cloud plan has ended. Choose a plan to keep uploading.');
    if (isDrawerKey(k) && !drawerSync(a, env)) return fail(403, DRAWER_NO);
    const size = +body.size; if (!(size > 0) || !Number.isSafeInteger(size)) return fail(400, 'Specify the file size'); const old = await env.FILES.head(base + 'files/' + k);
    if ((await env.DB.prepare('SELECT COUNT(*) n FROM cloud_mpu WHERE uid = ?').bind(user.uid).first()).n >= 20) return fail(429, 'Too many large uploads in progress. Wait for them to finish.');
    if (a.bytes + size - (old ? old.size : 0) > limitOf(a) || !(await take(env, user.uid, size, limitOf(a) + (old ? old.size : 0)))) return fail(413, 'Your cloud storage is full. Free up space or choose a larger plan.'); // the space is held until it finishes
    let up; try { up = await env.FILES.createMultipartUpload(base + 'files/' + k, { httpMetadata: { contentType: String(body.type || 'application/octet-stream').slice(0, 100) } }); } catch (e) { await giveBack(env, user.uid, size); throw e; }
    try { await env.DB.prepare('INSERT INTO cloud_mpu (upload_id, uid, key, size, created) VALUES (?, ?, ?, ?, ?)').bind(up.uploadId, user.uid, k, size, Date.now()).run(); } catch (e) { try { await up.abort(); } catch (e2) { } await giveBack(env, user.uid, size); throw e; } /* not recorded: nothing is left held */ return json({ id: up.uploadId });
  }
  { const pm = p.match(/^\/v1\/cloud\/mpu\/(\d{1,4})$/); if (pm && m === 'PUT') {
    const k = new URL(req.url).searchParams.get('key'), id = new URL(req.url).searchParams.get('id'); if (!keyOk(k) || !id || +pm[1] < 1) return fail(400, 'Bad upload');
    const len = +req.headers.get('content-length'), mine = await env.DB.prepare('SELECT size FROM cloud_mpu WHERE upload_id = ? AND uid = ? AND key = ?').bind(id, user.uid, k).first();
    if (!mine) return fail(400, "This upload was not started here or has timed out. Upload it again.");
    if (!canUpload(a, env) || !(len > 0) || len > mine.size + 1048576) return fail(413, 'Your cloud storage is full. Free up space or choose a larger plan.'); const part = await env.FILES.resumeMultipartUpload(base + 'files/' + k, id).uploadPart(+pm[1], len > 0 && req.body ? req.body : await req.arrayBuffer());
    return json({ n: part.partNumber, etag: part.etag }); } }
  if (p === '/v1/cloud/mpu/done' && m === 'POST') {
    const body = await readObj(req), k = body.key; if (!keyOk(k) || !body.id || !Array.isArray(body.parts)) return fail(400, 'Bad upload');
    const key = base + 'files/' + k;
    if (!(await mpuRelease(env, user.uid, String(body.id)))) return fail(400, "This upload was not started here or has timed out. Upload it again."); // its held space comes back; the real size is counted below
    // a file being replaced is removed first (its space comes back once, even if two uploads finish together); the finished
    // file is then counted in full, so a wrong size at the start, or parallel finishes, can't get past the limit
    const freed = await removeOnce(env, [key]); if (freed) await giveBack(env, user.uid, freed);
    let obj; try { obj = await env.FILES.resumeMultipartUpload(key, body.id).complete(body.parts.filter(x => x && typeof x === 'object').map(x => ({ partNumber: +x.n, etag: String(x.etag) }))); } catch (e) { return fail(400, "This upload did not finish. Upload it again."); }
    if (!(await take(env, user.uid, obj.size, limitOf(a)))) { await env.FILES.delete(key); return fail(413, 'Your cloud storage is full. Free up space or choose a larger plan.'); }
    await fresh(); return json({ ok: true, ...info() });
  }
  if (p === '/v1/cloud/mpu/abort' && m === 'POST') { const body = await readObj(req); if (keyOk(body.key) && body.id) { try { await env.FILES.resumeMultipartUpload(base + 'files/' + body.key, body.id).abort(); } catch (e) { } await mpuRelease(env, user.uid, String(body.id)); await fresh(); } return json({ ok: true }); }
  const fm = p.match(/^\/v1\/cloud\/file\/([^/]+)$/); if (fm) {
    const k = decodeURIComponent(fm[1]); if (!keyOk(k)) return fail(400, 'Invalid file name'); const key = base + 'files/' + k;
    if (m === 'GET') { const o = await env.FILES.get(key); if (!o) return fail(404, 'Not in the cloud'); let ctype = o.httpMetadata && o.httpMetadata.contentType || 'application/octet-stream';
      if (/^art:/.test(k) && !/^image\//.test(ctype)) { const hd = await env.FILES.get(key, { range: { offset: 0, length: 4 } }), h = hd ? new Uint8Array(await new Response(hd.body).arrayBuffer()) : []; if (h[0] === 71 && h[1] === 73 && h[2] === 70 && h[3] === 56) ctype = 'image/gif'; } /* a GIF cover that came with the wrong type is still served as a GIF */
      return new Response(o.body, { headers: { 'content-type': ctype, 'access-control-allow-origin': '*', 'x-content-type-options': 'nosniff', 'content-security-policy': "default-src 'none'; sandbox" } }); }
    if (m === 'PUT') {
      if (isDrawerKey(k) && !drawerSync(a, env)) return fail(403, DRAWER_NO);
      if (!canUpload(a, env)) return fail(402, a.plan === 'trial' ? 'Your free cloud week has ended. Choose a plan to keep uploading.' : 'Your cloud plan has ended. Choose a plan to keep uploading.');
      const len = +req.headers.get('content-length'), old = await env.FILES.head(key);
      const body = len > 0 && req.body ? req.body : await req.arrayBuffer(), size = len > 0 ? len : body.byteLength, grow = size - (old ? old.size : 0);
      if (/^art:/.test(k) && /^image\/gif/i.test(req.headers.get('content-type') || '') && size > GIF_COVER_MAX) return fail(413, 'GIF covers can be up to 15 MB.');
      if (!(await take(env, user.uid, grow, limitOf(a)))) return fail(413, 'Your cloud storage is full. Free up space or choose a larger plan.'); // room is taken before the upload, in one step
      // replacing a file only works if it is still the one measured above, so parallel replacements can't each give its space back
      let w = null; try { w = await env.FILES.put(key, body, { httpMetadata: { contentType: req.headers.get('content-type') || 'application/octet-stream' }, ...(old ? { onlyIf: { etagMatches: old.etag } } : {}) }); } finally { if (!w) await giveBack(env, user.uid, grow); }
      if (!w) return fail(409, 'This file changed while it was uploading. Try again.');
      if (grow < 0) await giveBack(env, user.uid, -grow); else if (w.size < size) await giveBack(env, user.uid, size - w.size);
      await fresh(); return json({ ok: true, ...info() });
    }
    if (m === 'DELETE') { const freed = await removeOnce(env, /^s:/.test(k) ? [key] : [key, base + 'files/' + streamKey(k)]); if (freed) await giveBack(env, user.uid, freed); return json({ ok: true }); } // parallel deletes give the space back once; its streaming copy goes too
  }
  return fail(404, 'Not found');
}
