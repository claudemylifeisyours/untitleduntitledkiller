// Songwriting (docs/plan-songwriting.md): lyric sheets, live co-editing like Google Docs, comments, suggestions, versions and sharing.
// A sheet is a merged document (shared/lyrics.js: a small text CRDT, so two people typing at once and offline edits always merge).
// One Durable Object per sheet (LyricRoom, binding LYRICS) is the live copy: WebSocket (phone/web) or HTTP polling (the desktop app, whose page
// reaches the server only through its sign-in bridge). It checks every change against the person's access before it is applied or passed on.
// D1 (lyric_docs, migration 030) is the stored copy, written a moment after the last change.
// Routes (all signed in; access is checked on every one):
//   GET  /v1/lyrics?song=&project=&q=&folder=        your sheets and the ones shared with you (never the text, only a short preview)
//   POST /v1/lyrics {title, project, song, version, folder, tags, text}   a new sheet
//   POST /v1/lyrics/for-song {song, project, version, title}              the sheet for that song, made if there is none (the feather key)
//   GET  /v1/lyrics/:id                               {doc, role, state, seq}
//   POST /v1/lyrics/:id/meta {title, project, song, version, folder, tags}   (owner)        DELETE /v1/lyrics/:id (owner)
//   POST /v1/lyrics/:id/ws-ticket  then  GET /v1/lyrics/:id/ws?t=      live editing over a WebSocket (protocol: LyricRoom below)
//   POST /v1/lyrics/:id/sync {site, ops, state, since, wait, pr}       the same over plain HTTP: send changes, get everyone's since `since`
//   GET/POST /v1/lyrics/:id/versions, GET /versions/:vid, POST /versions/:vid/restore, POST /versions/:vid/name   history, named versions, restore
//   GET/POST /v1/lyrics/:id/shares, POST /shares/remove, POST /link   view / comment / edit access, by @name or by link (owner)
//   POST /v1/lyrics/:id/report {reason}               tell the admins about a sheet
//   PUT/GET /v1/lyrics/:id/memo/:mid, POST /memo/:mid/delete          voice memos (audio), kept in R2
//   GET  /v1/lyrics/:id/export                         plain text
// Admin (panel page "Songwriting"): GET /v1/admin/lyrics, /v1/admin/lyrics/reports, /reports/:id/text (only for a reported sheet), POST .../takedown, .../restore, .../reports/:id/dismiss, .../settings
import { LyricDoc, cleanOp, metaKind, validSite, lyricId } from '../../../shared/lyrics.js';
import { hit, slowDown, readObj } from './limits.js';
import { audit } from './panel-api.js';

export const MAX_ELS = 60000, MAX_BYTES = 900000, MAX_SECS = 60, MAX_META = 3000, MAX_SHARES = 30, MAX_MEMO = 3 * 1024 * 1024, MEMO_PER_DOC = 40, MEMO_PER_USER = 200 * 1024 * 1024;
export const ROLES = ['view', 'comment', 'edit'], RANK = { view: 1, comment: 2, edit: 3, owner: 4 };
const DOC_ID = /^[a-z0-9]{14}$/, TID = /^[A-Za-z0-9:_.-]{1,120}$/, MEMO_ID = /^[A-Za-z0-9]{6,20}$/;
const COLORS = ['#e8590c', '#1c7ed6', '#2f9e44', '#ae3ec9', '#d6336c', '#0c8599', '#f08c00', '#5f3dc4', '#c92a2a', '#087f5b'];
const str = (x, n) => typeof x === 'string' ? x.replace(/[\u0000-\u001f\u007f‪-‮⁦-⁩]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n) : '';
const colorOf = uid => { let h = 0; for (const c of uid) h = (h * 31 + c.charCodeAt(0)) >>> 0; return COLORS[h % COLORS.length]; };
const jr = (b, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { 'content-type': 'application/json' } });
const docId = () => { const a = crypto.getRandomValues(new Uint8Array(14)); return [...a].map(b => 'abcdefghijklmnopqrstuvwxyz0123456789'[b % 36]).join(''); };

/* ---------------- who may do what ---------------- */
/* HOOK (group projects, docs/plan-collab.md "Lyrics & notes"): the helper building collaborators and permissions fills this in. Given a sheet that is assigned to
   a project (doc.project) and a signed-in person who is a collaborator on that project, return what the owner allows them in the Lyrics & notes area:
   null (Hidden), 'view' (View, View & export), 'comment' (Contribute: they suggest, the owner accepts: nothing is overwritten) or 'edit' (the owner chose to let them write).
   Everything about sheet access goes through lyricsAccess(), so this is the one place that gates songwriting for project collaborators. */
export const COLLAB_LEVEL_TO_ROLE = { hidden: null, view: 'view', 'view-export': 'view', contribute: 'comment' };
export async function projectLyricsRole(env, doc, uid) { return null; }

export async function lyricsAccess(env, doc, uid) {
  if (!doc || !uid) return null;
  if (doc.owner === uid) return 'owner';
  const sh = await env.DB.prepare('SELECT role FROM lyric_shares WHERE doc = ? AND uid = ?').bind(doc.id, uid).first();
  let best = sh && RANK[sh.role] ? sh.role : null;
  if (doc.link_role && RANK[doc.link_role] && (await setting(env, 'lyrics_link_off')) !== '1' && (!best || RANK[doc.link_role] > RANK[best])) best = doc.link_role;
  if (doc.project) { const pr = await projectLyricsRole(env, doc, uid); if (pr && RANK[pr] && (!best || RANK[pr] > RANK[best])) best = pr; }
  return best;
}
const setting = async (env, k) => { const r = await env.DB.prepare('SELECT value FROM settings WHERE key = ?').bind(k).first().catch(() => null); return r ? r.value : null; };
const COLS = 'id, owner, title, folder, tags, project, song, version, link_role, bytes, chars, secs, rev, created, updated, down, down_reason, preview';
const docRow = (env, id) => env.DB.prepare('SELECT ' + COLS + ' FROM lyric_docs WHERE id = ?').bind(id).first();
const pubDoc = (d, role, handle) => ({ id: d.id, title: d.title, folder: d.folder, tags: safeJson(d.tags, []), project: d.project, song: d.song, version: d.version, linkRole: d.link_role, role, owner: d.owner, ownerHandle: handle || '', preview: d.preview, bytes: d.bytes, chars: d.chars, secs: d.secs, created: d.created, updated: d.updated });
function safeJson(s, d) { try { return JSON.parse(s); } catch (e) { return d; } }
const cleanTags = x => Array.isArray(x) ? [...new Set(x.map(t => str(t, 24).toLowerCase()).filter(Boolean))].slice(0, 12) : [];
const tid = x => typeof x === 'string' && TID.test(x) ? x : '';
const nameOf = async (env, uid) => { const r = await env.DB.prepare('SELECT handle, name FROM profiles WHERE uid = ?').bind(uid).first().catch(() => null); return r ? { handle: r.handle || '', name: str(r.name, 40) || (r.handle ? '@' + r.handle : '') } : { handle: '', name: '' }; };

/* ---------------- checking a change from a person ---------------- */
/* Returns the op to apply (with anything the server must decide set by the server: the author, the name, the time) or null to refuse it. */
export function checkOp(op, ctx, doc) {
  const edit = ctx.role === 'owner' || ctx.role === 'edit', com = edit || ctx.role === 'comment';
  if (op.t === 'i' || op.t === 'x') return edit ? op : null;
  if (op.t !== 'set') return null;
  const kind = metaKind(op.k), now = Date.now(), cur = doc.get(op.k);
  if (op.ts > doc.clock + 100000) return null; // a clock far in the future would win every later write
  const put = v => ({ ...op, v });
  switch (kind) {
    case 'sn': return edit && (op.v === null || typeof op.v === 'string') ? put(op.v === null ? null : str(op.v, 40)) : null;
    case 'sp': return edit && typeof op.v === 'string' && /^[0-9a-z]{1,24}$/.test(op.v) && (cur !== undefined || doc.sections().length < MAX_SECS) ? op : null;
    case 'sd': return edit && typeof op.v === 'boolean' ? op : null;
    case 'info': { if (!edit) return null; const v = op.v || {}; return put({ mood: str(v.mood, 60), theme: str(v.theme, 120), bpm: Number.isFinite(+v.bpm) ? Math.max(0, Math.min(400, +v.bpm)) : 0, key: str(v.key, 12) }); }
    case 'bt': { if (!edit) return null; const v = op.v; return put(v == null ? null : { id: tid(v.id), title: str(v.title, 120), kind: str(v.kind, 20) }); }
    case 'ln': { if (!edit) return null; const v = op.v; if (v === null) return op; if (!v || !validKey(v.k) || !validAnchor(v.a) || !(+v.t >= 0 && +v.t <= 86400)) return null; return put({ k: v.k, a: v.a || '', t: Math.round(+v.t * 100) / 100, n: str(v.n, 80), by: ctx.uid, at: cur ? cur.at : now }); }
    case 'm': { if (!edit) return null; const v = op.v; if (v === null) return op; if (!v || !validKey(v.k) || !validAnchor(v.a)) return null; return put({ k: v.k, a: v.a || '', dur: Math.max(0, Math.min(600, +v.dur || 0)), size: Math.max(0, Math.min(MAX_MEMO, +v.size | 0)), type: /^audio\/[a-z0-9.+-]{1,30}$/i.test(v.type || '') ? v.type : 'audio/webm', nm: str(v.nm, 60), ver: Math.max(1, Math.min(99, v.ver | 0 || 1)), of: /^[A-Za-z0-9]{0,20}$/.test(v.of || '') ? v.of || '' : '', by: cur && cur.by || ctx.uid, at: cur ? cur.at : now }); }
    case 'c': case 'p': {
      if (!com) return null; const v = op.v;
      if (cur && cur.by !== ctx.uid && ctx.role !== 'owner') return null; // only the author, or the owner, changes or deletes a comment
      if (v === null) return cur ? op : null;
      if (!v || typeof v !== 'object') return null; const tx = str(v.tx, 2000); if (!tx) return null;
      if (cur) return put({ ...cur, tx, ed: now });
      if (kind === 'p' && !(doc.get('c:' + op.k.slice(2).split('.')[0]))) return null;
      return put({ k: kind === 'c' ? (validKey(v.k) ? v.k : '') : '', a: validAnchor(v.a) ? v.a || '' : '', b: validAnchor(v.b) ? v.b || '' : '', q: str(v.q, 200), tx, by: ctx.uid, nm: ctx.name, at: now });
    }
    case 'cr': { if (!com) return null; if (op.v === null) return op; if (!doc.get('c:' + op.k.slice(3))) return null; return put({ r: op.v && op.v.r !== false, by: ctx.uid, nm: ctx.name, at: now }); }
    case 'g': {
      if (!com) return null; const v = op.v; if (cur) return v === null && cur.by === ctx.uid && !doc.get('gs:' + op.k.slice(2)) ? op : null; // a suggestion is made once (its author may withdraw it while it waits); accepting or rejecting is a different key
      if (v === null) return null;
      if (!v || !validKey(v.k) || !validAnchor(v.a) || !validAnchor(v.b) || !validAnchor(v.o)) return null; const ins = typeof v.ins === 'string' ? v.ins.slice(0, 2000) : ''; if (!ins && !v.a) return null;
      return put({ k: v.k, a: v.a || '', b: v.b || '', o: v.o || '', ins, q: str(v.q, 200), by: ctx.uid, nm: ctx.name, at: now });
    }
    default: return null; // 'gs' (suggestion status) only the server writes
  }
}
const validKey = k => typeof k === 'string' && (k === 'notes' || k === 'scratch' || /^s:[a-z0-9]{3,16}$/.test(k));
const validAnchor = a => a === '' || a == null || (typeof a === 'string' && /^\d{1,12}@[A-Za-z0-9_-]{1,24}$/.test(a));

/* ---------------- the Durable Object ----------------
   WebSocket messages, client to server:
     {t:'join', site, state?}   first message. state = the client's whole document (JSON) when it has been offline: what the server lacks is merged in
     {t:'ops', ops, ref}        changes. {t:'pr', k, a, b}  my cursor or selection (char ids). {t:'acc', gid, ok, ref}  accept or reject a suggestion. {t:'ping'}
   server to client:
     {t:'hello', role, seq, state, you, peers, merged}   {t:'ops', ops, seq, from}   {t:'ack', ref, seq, rejected}   {t:'pr', ...}   {t:'left', site}
     {t:'role', role}   {t:'kick', reason}   {t:'error', error, ref} */
export class LyricRoom {
  constructor(state, env) {
    this.state = state; this.env = env; this.id = null; this.doc = null; this.seq = 0; this.ring = []; this.waiters = new Set(); this.http = new Map();
    this.dirty = false; this.autoDirty = false; this.lastAuto = Date.now(); this.lastBy = { uid: '', name: '' };
  }
  async load(id) {
    if (this.doc && this.id === id) return true; if (!DOC_ID.test(id)) return false;
    const row = await this.env.DB.prepare('SELECT state, owner FROM lyric_docs WHERE id = ?').bind(id).first(); if (!row) return false;
    this.id = id; this.owner = row.owner; this.doc = new LyricDoc('srv'); this.state.storage.put('id', id);
    if (row.state) this.doc.merge(JSON.parse(row.state)); this.dirty = false; this.seq = 0; this.ring = []; return true;
  }
  async fetch(req) {
    const u = new URL(req.url), id = req.headers.get('x-doc') || '';
    if (!(await this.load(id))) return jr({ error: 'Gone' }, 404);
    const ctx = { uid: req.headers.get('x-uid') || '', name: req.headers.get('x-name') || '', role: req.headers.get('x-role') || 'view' };
    switch (u.pathname) {
      case '/connect': {
        const [c, s] = Object.values(new WebSocketPair()); this.state.acceptWebSocket(s); s.serializeAttachment({ ...ctx, doc: id, site: '', color: colorOf(ctx.uid), n: 0, at: Date.now(), cur: null });
        return new Response(null, { status: 101, webSocket: c });
      }
      case '/state': return jr({ state: this.doc.toJSON(), seq: this.seq });
      case '/sync': return this.httpSync(ctx, await req.json().catch(() => ({})));
      case '/version': { const b = await req.json().catch(() => ({})); return jr(await this.saveVersion(ctx, str(b.name, 60), false)); }
      case '/restore': return this.restore(ctx, await req.json().catch(() => ({})));
      case '/refresh': { await this.refresh(); return jr({ ok: true }); }
      case '/kick': { for (const ws of this.state.getWebSockets()) { try { ws.send(JSON.stringify({ t: 'kick', reason: u.searchParams.get('reason') || 'Closed' })); ws.close(4403, 'closed'); } catch (e) { } } return jr({ ok: true }); }
      case '/flush': { await this.flush(true); return jr({ ok: true }); }
    }
    return jr({ error: 'Not found' }, 404);
  }
  conns() { return this.state.getWebSockets().map(ws => ({ ws, a: ws.deserializeAttachment() || {} })); }
  peersList(except) { const out = []; for (const { a } of this.conns()) if (a.site && a.site !== except) out.push({ site: a.site, uid: a.uid, name: a.name, color: a.color, role: a.role, ...(a.cur || {}) }); const now = Date.now(); for (const [site, h] of this.http) { if (now - h.seen > 40e3) { this.http.delete(site); continue; } if (site !== except) out.push({ site, uid: h.uid, name: h.name, color: h.color, role: h.role, ...(h.cur || {}) }); } return out; }
  send(ws, m) { try { ws.send(JSON.stringify(m)); } catch (e) { } }
  fan(m, exceptSite) { const s = JSON.stringify(m); for (const { ws, a } of this.conns()) if (a.site && a.site !== exceptSite) { try { ws.send(s); } catch (e) { } } for (const w of [...this.waiters]) w(); }

  /* ---- applying changes from a person ---- */
  ingest(rawOps, ctx, { skipRole } = {}) {
    const ok = []; let rejected = 0; const doc = this.doc;
    for (const raw of Array.isArray(rawOps) ? rawOps.slice(0, 500) : []) {
      let op = cleanOp(raw); if (op) op = checkOp(op, ctx, doc); if (!op) { rejected++; continue; }
      if (op.t === 'i' && (+op.id.split('@')[0] > doc.clock + 100000 + 20000)) { rejected++; continue; }
      if ((op.t === 'i' && doc.size() + Array.from(op.s).length > MAX_ELS) || (op.t === 'set' && !doc.meta.has(op.k) && doc.meta.size >= MAX_META)) { rejected++; continue; }
      doc.apply(op); ok.push(op);
    }
    if (ok.length) this.changed(ctx, ok);
    return { ok, rejected };
  }
  changed(ctx, ok) {
    this.seq++; this.ring.push({ seq: this.seq, ops: ok, from: ctx.site || '' }); if (this.ring.length > 300) this.ring.shift();
    this.dirty = true; this.autoDirty = true; this.lastBy = { uid: ctx.uid, name: ctx.name };
    this.state.storage.getAlarm().then(a => { if (!a) this.state.storage.setAlarm(Date.now() + 2500); });
  }
  async alarm() { if (!(await this.load(this.id || (await this.state.storage.get('id')) || ''))) return; await this.flush(false); }

  /* write the stored copy: the sheet's state and counts, and an automatic version every few minutes */
  async flush(force) {
    if (!this.doc || !this.dirty) return; const j = this.doc.toJSON(), s = JSON.stringify(j), sn = this.doc.snapshot(), plain = sn.secs.map(x => x.text).join('\n').replace(/\s+/g, ' ').trim();
    await this.env.DB.prepare('UPDATE lyric_docs SET state = ?, preview = ?, bytes = ?, chars = ?, secs = ?, rev = rev + 1, updated = ? WHERE id = ?').bind(s, plain.slice(0, 160), s.length, sn.secs.reduce((n, x) => n + x.text.length, 0) + sn.notes.length, sn.secs.length, Date.now(), this.id).run();
    this.dirty = false;
    if (this.autoDirty && (force || Date.now() - this.lastAuto > 5 * 60e3)) { await this.saveVersion(this.lastBy, '', true); this.autoDirty = false; this.lastAuto = Date.now(); }
  }
  async saveVersion(ctx, name, auto) {
    const id = lyricId(12), snap = JSON.stringify(this.doc.snapshot()), by = ctx.name || '';
    await this.env.DB.prepare('INSERT INTO lyric_versions (id, doc, name, by_uid, by_name, at, auto, snap) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').bind(id, this.id, name, ctx.uid || '', by, Date.now(), auto ? 1 : 0, snap).run();
    if (auto) await this.env.DB.prepare('DELETE FROM lyric_versions WHERE doc = ? AND auto = 1 AND id NOT IN (SELECT id FROM lyric_versions WHERE doc = ? AND auto = 1 ORDER BY at DESC LIMIT 60)').bind(this.id, this.id).run();
    else await this.env.DB.prepare('DELETE FROM lyric_versions WHERE doc = ? AND auto = 0 AND id NOT IN (SELECT id FROM lyric_versions WHERE doc = ? AND auto = 0 ORDER BY at DESC LIMIT 100)').bind(this.id, this.id).run();
    return { id, at: Date.now(), name, auto: auto ? 1 : 0 };
  }
  async restore(ctx, b) {
    if (!(ctx.role === 'owner' || ctx.role === 'edit')) return jr({ error: 'You can only view this sheet' }, 403);
    const snap = b.snap; if (!snap || !Array.isArray(snap.secs)) return jr({ error: 'Bad version' }, 400);
    await this.flush(true); await this.saveVersion(ctx, 'Before restoring', true); // today's text is kept, so a restore can be undone
    const ops = this.doc.restoreOps(snap); if (ops.length) { this.changed({ ...ctx, site: '' }, ops); this.fan({ t: 'ops', ops, seq: this.seq, from: 'srv' }); }
    return jr({ ok: true, ops: ops.length, seq: this.seq });
  }
  /* accept or reject a suggestion: the server makes the change itself, once, so two people pressing Accept do not double it */
  suggestion(ctx, gid, accept) {
    if (!(ctx.role === 'owner' || ctx.role === 'edit')) return { error: 'Only people who can edit accept or reject suggestions' };
    const g = this.doc.get('g:' + gid); if (!g) return { error: 'That suggestion is gone' }; if (this.doc.get('gs:' + gid)) return { error: 'Someone already decided on it' };
    const out = [];
    if (accept) { if (g.a) { const ids = this.doc.idsInRange(g.k, g.a, g.b || g.a); out.push(...this.doc.removeIds(g.k, ids)); } if (g.ins) out.push(...this.doc.insertAfter(g.k, g.o || g.b || g.a || '', g.ins)); }
    out.push(...this.doc.set('gs:' + gid, { st: accept ? 'accepted' : 'rejected', by: ctx.uid, nm: ctx.name, at: Date.now() }));
    this.changed({ ...ctx, site: '' }, out); return { ops: out };
  }
  async refresh() { // access changed (a share was removed, a link turned off): everyone is checked again
    const doc = await docRow(this.env, this.id);
    for (const { ws, a } of this.conns()) { const role = doc && !doc.down ? await lyricsAccess(this.env, doc, a.uid) : null; if (!role) { this.send(ws, { t: 'kick', reason: doc && doc.down ? 'This sheet was taken down' : 'You no longer have access' }); try { ws.close(4403, 'no access'); } catch (e) { } } else if (role !== a.role) { ws.serializeAttachment({ ...a, role }); this.send(ws, { t: 'role', role }); } }
  }

  /* ---- WebSocket ---- */
  async webSocketMessage(ws, data) {
    const a = ws.deserializeAttachment() || {}; if (typeof data !== 'string' || data.length > 600000) return;
    if (!this.doc && !(await this.load(a.doc || ''))) { try { ws.close(4404, 'gone'); } catch (e) { } return; } // after hibernation the sheet's id is in the socket's attachment
    const now = Date.now(); if (now - (a.at || 0) > 1000) { a.at = now; a.n = 0; } if (++a.n > 60) { this.send(ws, { t: 'error', error: 'Slow down' }); try { ws.close(4429, 'slow down'); } catch (e) { } return; } ws.serializeAttachment(a);
    let m; try { m = JSON.parse(data); } catch (e) { return; } if (!m || typeof m !== 'object') return;
    const ctx = { uid: a.uid, name: a.name, role: a.role, site: a.site };
    if (m.t === 'ping') { this.send(ws, { t: 'pong' }); ws.serializeAttachment(a); return; }
    if (m.t === 'join') {
      if (!validSite(m.site)) { this.send(ws, { t: 'error', error: 'Bad site' }); return; } a.site = m.site; a.doc = this.id; ctx.site = m.site; let merged = 0, rejected = 0;
      if (m.state && typeof m.state === 'object' && (a.role === 'owner' || a.role === 'edit' || a.role === 'comment')) { // offline: what this device has and the server lacks is merged in
        try { const theirs = LyricDoc.from(m.state, 'x'); if (theirs.size() <= MAX_ELS) { const ops = theirs.opsSince(this.doc.toJSON()); if (ops.length && ops.length < 20000) { const r = this.ingest(ops, ctx); merged = r.ok.length; rejected = r.rejected; if (r.ok.length) this.fan({ t: 'ops', ops: r.ok, seq: this.seq, from: m.site }, m.site); } } } catch (e) { }
      }
      ws.serializeAttachment(a);
      this.send(ws, { t: 'hello', role: a.role, seq: this.seq, state: this.doc.toJSON(), you: { uid: a.uid, name: a.name, color: a.color }, peers: this.peersList(m.site), merged, rejected });
      this.fan({ t: 'pr', site: m.site, uid: a.uid, name: a.name, color: a.color, role: a.role, k: '', a: '', b: '', join: true }, m.site); return;
    }
    if (!a.site) { this.send(ws, { t: 'error', error: 'Join first' }); return; }
    if (m.t === 'ops') { const r = this.ingest(m.ops, ctx); if (r.ok.length) this.fan({ t: 'ops', ops: r.ok, seq: this.seq, from: a.site }, a.site); this.send(ws, { t: 'ack', ref: m.ref, seq: this.seq, rejected: r.rejected, applied: r.ok.length }); if (r.rejected && !r.ok.length) this.send(ws, { t: 'error', error: a.role === 'view' ? 'You can only view this sheet' : a.role === 'comment' ? 'You can comment and suggest here, not edit' : 'That change was refused', ref: m.ref }); return; }
    if (m.t === 'acc') { const r = this.suggestion(ctx, String(m.gid || '').slice(0, 20), m.ok !== false); if (r.error) { this.send(ws, { t: 'error', error: r.error, ref: m.ref }); return; } this.fan({ t: 'ops', ops: r.ops, seq: this.seq, from: 'srv' }, ''); this.send(ws, { t: 'ack', ref: m.ref, seq: this.seq, rejected: 0, applied: r.ops.length }); return; }
    if (m.t === 'pr') { a.cur = { k: validKey(m.k) ? m.k : '', a: validAnchor(m.a) ? m.a || '' : '', b: validAnchor(m.b) ? m.b || '' : '' }; ws.serializeAttachment(a); this.fan({ t: 'pr', site: a.site, uid: a.uid, name: a.name, color: a.color, role: a.role, ...a.cur }, a.site); return; }
    ws.serializeAttachment(a);
  }
  async webSocketClose(ws) {
    const a = ws.deserializeAttachment() || {}; try { ws.close(1000, 'bye'); } catch (e) { }
    if (!this.doc && !(await this.load(a.doc || ''))) return;
    if (a.site) this.fan({ t: 'left', site: a.site }, a.site);
    if (!this.state.getWebSockets().some(w => w !== ws && (w.deserializeAttachment() || {}).site)) await this.flush(true); // the last person left: write it down now
  }
  async webSocketError(ws) { try { ws.close(1011, 'error'); } catch (e) { } }

  /* ---- plain HTTP, for the desktop app: one request sends my changes, my cursor and the last change I saw, and gets what happened since ---- */
  async httpSync(ctx, b) {
    if (!validSite(b.site)) return jr({ error: 'Bad site' }, 400); ctx.site = b.site; let merged = 0, rejected = 0;
    let h = this.http.get(b.site); if (!h) { h = { cur: null }; this.http.set(b.site, h); } Object.assign(h, { uid: ctx.uid, name: ctx.name, role: ctx.role, color: colorOf(ctx.uid), seen: Date.now() });
    if (b.state && typeof b.state === 'object' && ctx.role !== 'view') { try { const theirs = LyricDoc.from(b.state, 'x'); if (theirs.size() <= MAX_ELS) { const ops = theirs.opsSince(this.doc.toJSON()); if (ops.length && ops.length < 20000) { const r = this.ingest(ops, ctx); merged = r.ok.length; rejected += r.rejected; if (r.ok.length) this.fan({ t: 'ops', ops: r.ok, seq: this.seq, from: b.site }, b.site); } } } catch (e) { } }
    if (Array.isArray(b.ops) && b.ops.length) { const r = this.ingest(b.ops, ctx); rejected += r.rejected; if (r.ok.length) this.fan({ t: 'ops', ops: r.ok, seq: this.seq, from: b.site }, b.site); }
    if (b.pr && typeof b.pr === 'object') { h.cur = { k: validKey(b.pr.k) ? b.pr.k : '', a: validAnchor(b.pr.a) ? b.pr.a || '' : '', b: validAnchor(b.pr.b) ? b.pr.b || '' : '' }; this.fan({ t: 'pr', site: b.site, uid: ctx.uid, name: ctx.name, color: h.color, role: ctx.role, ...h.cur }, b.site); }
    if (Array.isArray(b.acc)) for (const x of b.acc.slice(0, 5)) { const r = this.suggestion(ctx, String(x && x.gid || '').slice(0, 20), !x || x.ok !== false); if (r.ops) this.fan({ t: 'ops', ops: r.ops, seq: this.seq, from: 'srv' }, ''); }
    const since = Number.isInteger(b.since) ? b.since : -1, wait = Math.min(20, Math.max(0, +b.wait || 0));
    const answer = () => {
      const res = { seq: this.seq, role: ctx.role, peers: this.peersList(b.site), merged, rejected };
      const first = this.ring.length ? this.ring[0].seq : this.seq + 1;
      if (since < 0 || since > this.seq || since < first - 1) res.state = this.doc.toJSON(); else res.ops = this.ring.filter(r => r.seq > since && r.from !== b.site).flatMap(r => r.ops);
      return jr(res);
    };
    if (since >= 0 && since === this.seq && wait > 0) { let f; await new Promise(res => { f = res; this.waiters.add(res); setTimeout(res, wait * 1000); }); this.waiters.delete(f); }
    return answer();
  }
}

/* ---------------- routes ---------------- */
export async function lyricsRoute(req, env, p, m, { firebaseUser, json, fail, waitUntil }) {
  if (!p.startsWith('/v1/lyrics')) return null;
  const url = new URL(req.url), q = k => url.searchParams.get(k);
  if (!env.LYRICS || !env.DB) return fail(503, 'Songwriting is not enabled');
  let user = null;
  const wsm = p.match(/^\/v1\/lyrics\/([a-z0-9]{14})\/ws$/);
  if (wsm && q('t')) { const tk = await env.DB.prepare('DELETE FROM ws_tickets WHERE ticket = ? AND expires > ? RETURNING uid, chat_id, device').bind(String(q('t')).slice(0, 100), Date.now()).first(); if (!tk || tk.chat_id !== 'ly:' + wsm[1]) return fail(401, 'Sign in first'); user = { uid: tk.uid }; }
  else { user = await firebaseUser(req, env); if (!user) return fail(401, 'Sign in first'); }
  const uid = user.uid;
  if ((await setting(env, 'lyrics_off')) === '1') return fail(503, 'Songwriting is turned off right now');
  const room = id => env.LYRICS.get(env.LYRICS.idFromName('d:' + id));
  const toRoom = (id, path, ctx, init = {}) => room(id).fetch(new Request('https://room' + path, { ...init, headers: { 'x-doc': id, 'x-uid': ctx.uid, 'x-name': ctx.name, 'x-role': ctx.role, 'content-type': 'application/json', ...(init.headers || {}) } }));

  if (p === '/v1/lyrics' && m === 'GET') {
    const song = tid(q('song') || ''), project = tid(q('project') || ''), term = str(q('q') || '', 60).toLowerCase(), folder = str(q('folder') || '', 40);
    const mine = (await env.DB.prepare('SELECT ' + COLS + ' FROM lyric_docs WHERE owner = ? AND down = 0 ORDER BY updated DESC LIMIT 500').bind(uid).all()).results || [];
    const shared = (await env.DB.prepare('SELECT d.' + COLS.split(', ').join(', d.') + ', s.role AS srole FROM lyric_shares s JOIN lyric_docs d ON d.id = s.doc WHERE s.uid = ? AND d.down = 0 ORDER BY d.updated DESC LIMIT 200').bind(uid).all()).results || [];
    const owners = {}; for (const d of shared) owners[d.owner] = 1; const handles = {}; for (const o of Object.keys(owners)) handles[o] = (await nameOf(env, o)).handle;
    let out = [...mine.map(d => pubDoc(d, 'owner')), ...shared.map(d => pubDoc(d, d.srole, handles[d.owner]))];
    if (song) out = out.filter(d => d.song === song); if (project) out = out.filter(d => d.project === project); if (folder) out = out.filter(d => d.folder === folder);
    if (term) out = out.filter(d => (d.title + ' ' + d.preview + ' ' + d.tags.join(' ')).toLowerCase().includes(term));
    return json({ docs: out.slice(0, 300), folders: [...new Set(mine.map(d => d.folder).filter(Boolean))].sort() });
  }
  const mkDoc = async (b, now = Date.now()) => {
    const max = +(await setting(env, 'lyrics_max_docs')) || 300, n = (await env.DB.prepare('SELECT COUNT(*) n FROM lyric_docs WHERE owner = ?').bind(uid).first()).n;
    if (n >= max) return { error: [429, 'You have reached the limit of ' + max + ' lyric sheets. Delete some you no longer need.'] };
    if (await hit(env, uid + ':lyc', 60, 3600e3)) return { error: [429, 'Slow down a little'] };
    const id = docId(), d = new LyricDoc('srv'), first = d.addSection('Verse 1', null, 'v' + lyricId(4)); let text = typeof b.text === 'string' ? b.text.slice(0, 20000) : ''; if (text) d.insert('s:' + first.id, 0, text);
    const j = JSON.stringify(d.toJSON()), title = str(b.title, 120) || 'Untitled lyrics';
    await env.DB.prepare('INSERT INTO lyric_docs (id, owner, title, folder, tags, project, song, version, state, preview, bytes, chars, secs, rev, created, updated) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 0, ?, ?)')
      .bind(id, uid, title, str(b.folder, 40), JSON.stringify(cleanTags(b.tags)), tid(b.project), tid(b.song), tid(b.version), j, text.replace(/\s+/g, ' ').slice(0, 160), j.length, text.length, now, now).run();
    return { doc: await docRow(env, id), first: first.id };
  };
  if (p === '/v1/lyrics' && m === 'POST') { const r = await mkDoc(await readObj(req)); if (r.error) return fail(...r.error); return json({ doc: pubDoc(r.doc, 'owner') }); }
  if (p === '/v1/lyrics/for-song' && m === 'POST') {
    const b = await readObj(req), song = tid(b.song); if (!song) return fail(400, 'Which song?'); const version = tid(b.version);
    const have = await env.DB.prepare('SELECT ' + COLS + ' FROM lyric_docs WHERE owner = ? AND song = ? AND version = ? AND down = 0 ORDER BY updated DESC LIMIT 1').bind(uid, song, version).first(); if (have) return json({ doc: pubDoc(have, 'owner'), created: false });
    const r = await mkDoc({ ...b, song, version }); if (r.error) return fail(...r.error); return json({ doc: pubDoc(r.doc, 'owner'), created: true });
  }
  const dm = p.match(/^\/v1\/lyrics\/([a-z0-9]{14})(?:\/(.*))?$/); if (!dm) return fail(404, 'Not found');
  const id = dm[1], sub = dm[2] || '', doc = await docRow(env, id);
  if (!doc) return fail(404, 'No such lyric sheet');
  const role = await lyricsAccess(env, doc, uid); if (!role) return fail(404, 'No such lyric sheet'); // a sheet you may not see looks the same as none
  if (doc.down) return json({ error: 'This lyric sheet was taken down by the Compass team.', down: true, reason: doc.down_reason }, 410);
  const me = await nameOf(env, uid), ctx = { uid, name: me.name || 'Writer', role };
  const canEdit = role === 'owner' || role === 'edit', isOwner = role === 'owner';

  if (sub === '' && m === 'GET') { const r = await (await toRoom(id, '/state', ctx)).json(); return json({ doc: pubDoc(doc, role, (await nameOf(env, doc.owner)).handle), role, state: r.state, seq: r.seq }); }
  if (sub === '' && m === 'DELETE') {
    if (!isOwner) return fail(403, 'Only the owner can delete this sheet');
    await toRoom(id, '/kick?reason=' + encodeURIComponent('This sheet was deleted'), ctx).catch(() => 0);
    if (env.FILES) { const l = await env.FILES.list({ prefix: 'lyrics/' + id + '/' }); if (l.objects.length) await env.FILES.delete(l.objects.map(o => o.key)); }
    await env.DB.batch(['lyric_docs', 'lyric_shares', 'lyric_versions', 'lyric_memos', 'lyric_reports'].map(t => env.DB.prepare('DELETE FROM ' + t + (t === 'lyric_docs' ? ' WHERE id = ?' : ' WHERE doc = ?')).bind(id)));
    return json({ ok: true });
  }
  if (sub === 'meta' && m === 'POST') {
    if (!isOwner) return fail(403, 'Only the owner can change this'); const b = await readObj(req), has = k => k in b;
    await env.DB.prepare('UPDATE lyric_docs SET title = ?, folder = ?, tags = ?, project = ?, song = ?, version = ?, updated = ? WHERE id = ?').bind(has('title') ? str(b.title, 120) || doc.title : doc.title, has('folder') ? str(b.folder, 40) : doc.folder, has('tags') ? JSON.stringify(cleanTags(b.tags)) : doc.tags, has('project') ? tid(b.project) : doc.project, has('song') ? tid(b.song) : doc.song, has('version') ? tid(b.version) : doc.version, Date.now(), id).run();
    if (has('project') && tid(b.project) !== doc.project) await toRoom(id, '/refresh', ctx).catch(() => 0);
    return json({ doc: pubDoc(await docRow(env, id), role) });
  }
  if (sub === 'ws-ticket' && m === 'POST') {
    if (await hit(env, uid + ':lyws', 120, 60e3)) return slowDown(json);
    const t = [...crypto.getRandomValues(new Uint8Array(24))].map(b => b.toString(16).padStart(2, '0')).join('');
    await env.DB.prepare('INSERT INTO ws_tickets (ticket, uid, chat_id, device, expires) VALUES (?, ?, ?, ?, ?)').bind(t, uid, 'ly:' + id, '', Date.now() + 60e3).run();
    return json({ ticket: t, url: `/v1/lyrics/${id}/ws?t=${t}` });
  }
  if (sub === 'ws' && m === 'GET') { if ((req.headers.get('upgrade') || '').toLowerCase() !== 'websocket') return fail(426, 'Open this as a WebSocket'); const r = new Request('https://room/connect', req); r.headers.set('x-doc', id); r.headers.set('x-uid', uid); r.headers.set('x-name', ctx.name); r.headers.set('x-role', role); return room(id).fetch(r); }
  if (sub === 'sync' && m === 'POST') {
    if (await hit(env, uid + ':lysync', 600, 60e3)) return slowDown(json);
    const b = await readObj(req); return toRoom(id, '/sync', ctx, { method: 'POST', body: JSON.stringify(b) });
  }
  if (sub === 'versions' && m === 'GET') { const rows = (await env.DB.prepare('SELECT id, name, by_name, at, auto, length(snap) size FROM lyric_versions WHERE doc = ? ORDER BY at DESC LIMIT 200').bind(id).all()).results || []; return json({ versions: rows.map(r => ({ id: r.id, name: r.name, by: r.by_name, at: r.at, auto: !!r.auto, size: r.size })) }); }
  if (sub === 'versions' && m === 'POST') { if (!canEdit) return fail(403, 'You can only view this sheet'); if (await hit(env, uid + ':lyver', 60, 3600e3)) return slowDown(json); const b = await readObj(req); const r = await toRoom(id, '/version', ctx, { method: 'POST', body: JSON.stringify({ name: str(b.name, 60) || 'Saved version' }) }); return json(await r.json()); }
  { const vm = sub.match(/^versions\/([a-z0-9]{12})(?:\/(restore|name))?$/);
    if (vm) {
      const v = await env.DB.prepare('SELECT id, name, by_name, at, auto, snap FROM lyric_versions WHERE id = ? AND doc = ?').bind(vm[1], id).first(); if (!v) return fail(404, 'No such version');
      if (!vm[2] && m === 'GET') return json({ id: v.id, name: v.name, by: v.by_name, at: v.at, auto: !!v.auto, snap: safeJson(v.snap, null) });
      if (vm[2] === 'restore' && m === 'POST') { if (!canEdit) return fail(403, 'You can only view this sheet'); const r = await toRoom(id, '/restore', ctx, { method: 'POST', body: JSON.stringify({ snap: safeJson(v.snap, null) }) }); return new Response(r.body, { status: r.status, headers: { 'content-type': 'application/json' } }); }
      if (vm[2] === 'name' && m === 'POST') { if (!canEdit) return fail(403, 'You can only view this sheet'); const b = await readObj(req), nm = str(b.name, 60); await env.DB.prepare('UPDATE lyric_versions SET name = ?, auto = ? WHERE id = ?').bind(nm, nm ? 0 : v.auto, v.id).run(); return json({ ok: true, name: nm }); }
    } }
  if (sub === 'shares' && m === 'GET') {
    if (!isOwner) return fail(403, 'Only the owner can see who has access');
    const rows = (await env.DB.prepare('SELECT s.uid, s.role, s.at, p.handle, p.name FROM lyric_shares s LEFT JOIN profiles p ON p.uid = s.uid WHERE s.doc = ? ORDER BY s.at').bind(id).all()).results || [];
    return json({ shares: rows.map(r => ({ uid: r.uid, role: r.role, at: r.at, handle: r.handle || '', name: r.name || '' })), linkRole: doc.link_role });
  }
  if (sub === 'shares' && m === 'POST') {
    if (!isOwner) return fail(403, 'Only the owner can share this sheet'); const b = await readObj(req), handle = String(b.who || '').replace(/^@+/, '').toLowerCase().slice(0, 30), r = String(b.role || '');
    if (!ROLES.includes(r)) return fail(400, 'Choose view, comment or edit'); if (await hit(env, uid + ':lyshare', 60, 3600e3)) return slowDown(json);
    const t = handle ? await env.DB.prepare('SELECT uid FROM profiles WHERE handle = ?').bind(handle).first() : null; if (!t) return fail(404, 'Nobody has that @name');
    if (t.uid === uid) return fail(400, 'That is you'); const n = (await env.DB.prepare('SELECT COUNT(*) n FROM lyric_shares WHERE doc = ?').bind(id).first()).n; const had = await env.DB.prepare('SELECT 1 x FROM lyric_shares WHERE doc = ? AND uid = ?').bind(id, t.uid).first();
    if (!had && n >= MAX_SHARES) return fail(400, 'A sheet can be shared with ' + MAX_SHARES + ' people');
    await env.DB.prepare('INSERT INTO lyric_shares (doc, uid, role, by_uid, at) VALUES (?, ?, ?, ?, ?) ON CONFLICT(doc, uid) DO UPDATE SET role = excluded.role').bind(id, t.uid, r, uid, Date.now()).run(); await toRoom(id, '/refresh', ctx).catch(() => 0);
    return json({ ok: true, uid: t.uid, handle, role: r });
  }
  if (sub === 'shares/remove' && m === 'POST') { if (!isOwner) return fail(403, 'Only the owner can change access'); const b = await readObj(req); await env.DB.prepare('DELETE FROM lyric_shares WHERE doc = ? AND uid = ?').bind(id, String(b.uid || '').slice(0, 128)).run(); await toRoom(id, '/refresh', ctx).catch(() => 0); return json({ ok: true }); }
  if (sub === 'link' && m === 'POST') {
    if (!isOwner) return fail(403, 'Only the owner can change the link'); const b = await readObj(req), r = String(b.role || ''); if (r && !ROLES.includes(r)) return fail(400, 'Choose view, comment, edit or off');
    if (r && (await setting(env, 'lyrics_link_off')) === '1') return fail(403, 'Sharing by link is turned off right now');
    await env.DB.prepare('UPDATE lyric_docs SET link_role = ? WHERE id = ?').bind(r, id).run(); await toRoom(id, '/refresh', ctx).catch(() => 0); return json({ ok: true, linkRole: r });
  }
  if (sub === 'report' && m === 'POST') {
    if (isOwner) return fail(400, 'This is your own sheet'); if (await hit(env, uid + ':lyrep', 20, 3600e3)) return slowDown(json);
    const b = await readObj(req); await env.DB.prepare('INSERT INTO lyric_reports (doc, reporter, reason, at) VALUES (?, ?, ?, ?)').bind(id, uid, str(b.reason, 300), Date.now()).run(); return json({ ok: true });
  }
  if (sub === 'export' && m === 'GET') { const r = await (await toRoom(id, '/state', ctx)).json(), d = LyricDoc.from(r.state, 'x'); return new Response(d.plain() + '\n', { headers: { 'content-type': 'text/plain; charset=utf-8', 'content-disposition': 'attachment; filename="lyrics.txt"', 'x-content-type-options': 'nosniff' } }); }
  { const mm = sub.match(/^memo\/([A-Za-z0-9]{6,20})(\/delete)?$/);
    if (mm) {
      const mid = mm[1], key = 'lyrics/' + id + '/' + mid; if (!env.FILES) return fail(503, 'Voice memos are not enabled');
      if (m === 'PUT') {
        if (!canEdit) return fail(403, 'You can only view this sheet'); if (await hit(env, uid + ':lymemo', 120, 3600e3)) return slowDown(json);
        const type = String(req.headers.get('content-type') || '').split(';')[0].trim().toLowerCase(); if (!/^audio\/[a-z0-9.+-]{1,30}$/.test(type)) return fail(400, 'Send audio');
        const len = +(req.headers.get('content-length') || 0); if (len > MAX_MEMO) return fail(413, 'That memo is too long. Keep it under 3 MB.');
        const buf = await req.arrayBuffer(); if (!buf.byteLength) return fail(400, 'Empty memo'); if (buf.byteLength > MAX_MEMO) return fail(413, 'That memo is too long. Keep it under 3 MB.');
        const cnt = await env.DB.prepare('SELECT COUNT(*) n FROM lyric_memos WHERE doc = ? AND id != ?').bind(id, mid).first(); if (cnt.n >= MEMO_PER_DOC) return fail(400, 'A sheet can hold ' + MEMO_PER_DOC + ' voice memos');
        const used = await env.DB.prepare('SELECT COALESCE(SUM(size), 0) s FROM lyric_memos WHERE owner = ? AND doc != ?').bind(doc.owner, id).first(); if (used.s + buf.byteLength > MEMO_PER_USER) return fail(413, 'No room left for voice memos on this account');
        await env.FILES.put(key, buf, { httpMetadata: { contentType: type } }); await env.DB.prepare('INSERT INTO lyric_memos (doc, id, owner, size, at) VALUES (?, ?, ?, ?, ?) ON CONFLICT(doc, id) DO UPDATE SET size = excluded.size, at = excluded.at').bind(id, mid, doc.owner, buf.byteLength, Date.now()).run();
        return json({ ok: true, id: mid, size: buf.byteLength, type });
      }
      if (m === 'GET') { const o = await env.FILES.get(key); if (!o) return fail(404, 'No such memo'); return new Response(o.body, { headers: { 'content-type': o.httpMetadata && o.httpMetadata.contentType || 'application/octet-stream', 'content-length': String(o.size), 'x-content-type-options': 'nosniff', 'content-security-policy': "default-src 'none'; sandbox", 'cache-control': 'private, max-age=300' } }); }
      if (m === 'POST' && mm[2]) { if (!canEdit) return fail(403, 'You can only view this sheet'); await env.FILES.delete(key); await env.DB.prepare('DELETE FROM lyric_memos WHERE doc = ? AND id = ?').bind(id, mid).run(); return json({ ok: true }); }
    } }
  return fail(404, 'Not found');
}

/* ---------------- admin: counts, who has how much, reports and takedown. The text of a sheet is shown only when a report names it. ---------------- */
export async function lyricsAdminRoute(env, p, m, body, user, { json, fail }) {
  if (!p.startsWith('/v1/admin/lyrics')) return null; if (!env.DB) return fail(503, 'No database');
  const missing = e => /no such table: lyric_/.test(String(e && e.message)); const guard = async f => { try { return await f(); } catch (e) { if (missing(e)) return fail(500, 'Apply migration 032 (migrations-032-lyrics.sql) first'); throw e; } };
  return guard(async () => {
    if (p === '/v1/admin/lyrics' && m === 'GET') {
      const one = async (sql, ...b) => (await env.DB.prepare(sql).bind(...b).first()) || {}, day = Date.now() - 864e5;
      const t = await one('SELECT COUNT(*) docs, COUNT(DISTINCT owner) users, COALESCE(SUM(bytes), 0) bytes, COALESCE(SUM(chars), 0) chars, COALESCE(SUM(down), 0) down, COALESCE(SUM(CASE WHEN created > ? THEN 1 ELSE 0 END), 0) today, COALESCE(SUM(CASE WHEN project != \'\' OR song != \'\' THEN 1 ELSE 0 END), 0) assigned, COALESCE(SUM(CASE WHEN link_role != \'\' THEN 1 ELSE 0 END), 0) linked FROM lyric_docs', day);
      const mem = await one('SELECT COUNT(*) n, COALESCE(SUM(size), 0) bytes FROM lyric_memos'), ver = await one('SELECT COUNT(*) n, COALESCE(SUM(length(snap)), 0) bytes FROM lyric_versions'), sh = await one('SELECT COUNT(*) n FROM lyric_shares'), rep = await one("SELECT COUNT(*) n FROM lyric_reports WHERE status = 'open'"), repAll = await one('SELECT COUNT(*) n FROM lyric_reports');
      const per = (await env.DB.prepare('SELECT d.owner uid, p.handle handle, COUNT(*) docs, SUM(d.bytes) bytes, COALESCE((SELECT SUM(size) FROM lyric_memos WHERE owner = d.owner), 0) memo, MAX(d.updated) last FROM lyric_docs d LEFT JOIN profiles p ON p.uid = d.owner GROUP BY d.owner ORDER BY docs DESC LIMIT 50').all()).results || [];
      return json({ enabled: (await setting(env, 'lyrics_off')) !== '1', linkOn: (await setting(env, 'lyrics_link_off')) !== '1', maxDocs: +(await setting(env, 'lyrics_max_docs')) || 300, docs: t.docs, users: t.users, chars: t.chars, down: t.down, today: t.today, assigned: t.assigned, linked: t.linked, bytes: t.bytes, memos: mem.n, memoBytes: mem.bytes, versions: ver.n, versionBytes: ver.bytes, shares: sh.n, reportsOpen: rep.n, reportsAll: repAll.n, perUser: per.map(r => ({ uid: r.uid, handle: r.handle || '', docs: r.docs, bytes: r.bytes, memoBytes: r.memo, last: r.last })) });
    }
    if (p === '/v1/admin/lyrics/settings' && m === 'POST') {
      const set = (k, v) => env.DB.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').bind(k, String(v));
      const st = []; if ('enabled' in body) st.push(set('lyrics_off', body.enabled ? '' : '1')); if ('linkOn' in body) st.push(set('lyrics_link_off', body.linkOn ? '' : '1')); if ('maxDocs' in body) { const n = Math.max(1, Math.min(5000, body.maxDocs | 0)); st.push(set('lyrics_max_docs', n)); }
      if (st.length) await env.DB.batch(st); await audit(env, user, 'lyrics.settings', '', body); return json({ ok: true });
    }
    if (p === '/v1/admin/lyrics/reports' && m === 'GET') {
      const rows = (await env.DB.prepare("SELECT r.id, r.doc, r.reporter, r.reason, r.at, r.status, r.note, d.owner, d.down, d.title, pr.handle owner_handle, rp.handle reporter_handle FROM lyric_reports r LEFT JOIN lyric_docs d ON d.id = r.doc LEFT JOIN profiles pr ON pr.uid = d.owner LEFT JOIN profiles rp ON rp.uid = r.reporter ORDER BY (r.status = 'open') DESC, r.at DESC LIMIT 100").all()).results || [];
      return json({ reports: rows.map(r => ({ id: r.id, doc: r.doc, title: r.title || '', owner: r.owner || '', ownerHandle: r.owner_handle || '', reporter: r.reporter, reporterHandle: r.reporter_handle || '', reason: r.reason, at: r.at, status: r.status, note: r.note, down: !!r.down, gone: !r.owner })) });
    }
    const tm = p.match(/^\/v1\/admin\/lyrics\/reports\/(\d+)\/(text|dismiss)$/);
    if (tm) {
      const rep = await env.DB.prepare('SELECT * FROM lyric_reports WHERE id = ?').bind(+tm[1]).first(); if (!rep) return fail(404, 'No such report');
      if (tm[2] === 'text' && m === 'GET') { // the only way to read a sheet from the panel: it has a report, and the reading goes in the audit log
        const d = await env.DB.prepare('SELECT id, owner, title, state FROM lyric_docs WHERE id = ?').bind(rep.doc).first(); if (!d) return fail(404, 'That sheet no longer exists');
        await audit(env, user, 'lyrics.read', d.id, 'report ' + rep.id); const doc = LyricDoc.from(safeJson(d.state, null) || { v: 1 }, 'x'); return json({ doc: d.id, title: d.title, owner: d.owner, text: doc.plain(), notes: doc.text('notes') });
      }
      if (tm[2] === 'dismiss' && m === 'POST') { await env.DB.prepare("UPDATE lyric_reports SET status = 'dismissed', note = ? WHERE id = ?").bind(str(body.note, 300), rep.id).run(); await audit(env, user, 'lyrics.dismiss', rep.doc, 'report ' + rep.id); return json({ ok: true }); }
    }
    const dm = p.match(/^\/v1\/admin\/lyrics\/([a-z0-9]{14})\/(takedown|restore)$/);
    if (dm && m === 'POST') {
      const d = await env.DB.prepare('SELECT id FROM lyric_docs WHERE id = ?').bind(dm[1]).first(); if (!d) return fail(404, 'No such sheet');
      if (dm[2] === 'takedown') { await env.DB.batch([env.DB.prepare('UPDATE lyric_docs SET down = 1, down_reason = ?, down_at = ? WHERE id = ?').bind(str(body.reason, 300), Date.now(), d.id), env.DB.prepare("UPDATE lyric_reports SET status = 'actioned' WHERE doc = ? AND status = 'open'").bind(d.id)]); try { await env.LYRICS.get(env.LYRICS.idFromName('d:' + d.id)).fetch(new Request('https://room/refresh', { headers: { 'x-doc': d.id } })); } catch (e) { } }
      else await env.DB.prepare('UPDATE lyric_docs SET down = 0, down_reason = \'\', down_at = NULL WHERE id = ?').bind(d.id).run();
      await audit(env, user, 'lyrics.' + dm[2], d.id, str(body.reason, 300)); return json({ ok: true });
    }
    return fail(404, 'Not found');
  });
}
