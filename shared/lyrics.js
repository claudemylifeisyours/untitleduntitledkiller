// Compass Songwriting: the lyric document and its merge rules (docs/plan-songwriting.md). One ES module, no dependencies.
// The worker (src/lyrics.js), the phone/web app (src/mobile.js via src/lyric-page.js) and the desktop app all run this same file,
// so every device merges the same way. Only "export const/function/class" is used, so scripts/lyric-page.mjs can turn it into a page script.
//
// The model, in one paragraph. A document is a set of text sequences (one per lyric section, plus Notes and Scratch) and a map of
// small LWW values (section names/order, comments, replies, suggestions, line timestamps, voice memos). Text is an RGA: every
// character has a unique id "<lamport>@<site>" and remembers the character it was typed after (its origin); characters are never
// removed, only marked deleted. Position is derived from (origin, id) alone, so two people typing at once, or typing offline for an
// hour and reconnecting, always end with the same text on every device. LWW values keep the write with the highest (lamport, site).
// All changes travel as small "ops". Applying an op twice, or in another order, gives the same document.
//
// Ops (JSON):  {t:'i', k, id, o, s}      insert run s after origin o ('' = start); char j has id (ts+j)@site, origin = the char before it
//              {t:'x', k, r:[[id,n],..]} delete n consecutive-id chars from id (same site)
//              {t:'set', k, v, ts, s}    LWW value (v null = removed)
// Keys: text sequences 's:<sec>' | 'notes' | 'scratch'; values 'sn:<sec>' name, 'sp:<sec>' position, 'sd:<sec>' removed, 'c:<id>' comment,
//       'p:<comment>.<id>' reply, 'cr:<comment>' resolved, 'g:<id>' suggestion, 'gs:<id>' suggestion status, 'ln:<id>' line timestamp,
//       'm:<id>' voice memo, 'info' mood/theme/bpm, 'bt' the beat.

const SITE = /^[A-Za-z0-9_-]{1,24}$/;
const ID = /^\d{1,12}@[A-Za-z0-9_-]{1,24}$/;
const pid = id => { const i = id.indexOf('@'); return [+id.slice(0, i), id.slice(i + 1)]; };
export const idGt = (a, b) => { const x = pid(a), y = pid(b); return x[0] !== y[0] ? x[0] > y[0] : x[1] > y[1]; };
const lwwGt = (ts, s, e) => !e || ts > e.ts || (ts === e.ts && s > e.s);
export const isSeqKey = k => k === 'notes' || k === 'scratch' || /^s:[a-z0-9]{3,16}$/.test(k);
export const lyricId = (n = 8) => { const a = crypto.getRandomValues(new Uint8Array(n)); let s = ''; for (const b of a) s += 'abcdefghijklmnopqrstuvwxyz0123456789'[b % 36]; return s; };

/* ---------- fractional positions for ordering sections: strings of 0-9a-z compared as plain strings ---------- */
const DIG = '0123456789abcdefghijklmnopqrstuvwxyz';
export function between(a, b) { // a < result < b ('' b = no upper bound); results never end in '0', so there is always room between two of them
  a = a || ''; b = b || ''; let out = '', free = b === '';
  for (let i = 0; i < 64; i++) {
    const x = i < a.length ? DIG.indexOf(a[i]) : 0, y = free ? 36 : i < b.length ? DIG.indexOf(b[i]) : 36;
    if (x === y) { out += DIG[x]; continue; }
    if (y - x > 1) return out + DIG[(x + y) >> 1];
    out += DIG[x]; free = true;
  }
  return out + 'i';
}

/* ---------- one text sequence (RGA) ---------- */
class Seq {
  constructor() { this.els = new Map(); this.order = []; this._vis = null; }
  has(id) { return this.els.has(id); }
  // true: placed; false: already there; null: its origin has not arrived yet
  ins(id, o, ch) {
    if (this.els.has(id)) return false;
    let pos = 0; if (o !== '') { const oi = this.order.indexOf(o); if (oi < 0) return null; pos = oi + 1; }
    while (pos < this.order.length && idGt(this.order[pos], id)) pos++;
    this.order.splice(pos, 0, id); this.els.set(id, { o, c: ch, d: 0 }); this._vis = null; return true;
  }
  del(id) { const e = this.els.get(id); if (!e) return null; if (e.d) return false; e.d = 1; this._vis = null; return true; }
  vis() { // visible chars and their ids
    if (!this._vis) { const ids = [], cs = []; for (const id of this.order) { const e = this.els.get(id); if (!e.d) { ids.push(id); cs.push(e.c); } } this._vis = { ids, cs, text: cs.join('') }; }
    return this._vis;
  }
  text() { return this.vis().text; }
  // the visible index where id sits (for a deleted id: where it was)
  visIndex(id) { if (id === '') return 0; const oi = this.order.indexOf(id); if (oi < 0) return -1; let n = 0; for (let i = 0; i <= oi; i++) if (!this.els.get(this.order[i]).d) n++; return n; }
  /* run-length form: consecutive typed characters become one segment */
  toJSON() {
    const out = []; let cur = null;
    for (const id of this.order) {
      const e = this.els.get(id), [ts, s] = pid(id);
      if (cur && cur.d === e.d && cur.site === s && cur.last + 1 === ts && e.o === cur.lastId) { cur.s += e.c; cur.last = ts; cur.lastId = id; }
      else { cur = { i: id, o: e.o, s: e.c, d: e.d, site: s, last: ts, lastId: id }; out.push(cur); }
    }
    return out.map(g => g.d ? { i: g.i, o: g.o, s: g.s, x: 1 } : { i: g.i, o: g.o, s: g.s });
  }
}

export class LyricDoc {
  constructor(site = 'srv') { this.site = site; this.clock = 0; this.seqs = new Map(); this.meta = new Map(); this.pending = []; this.rev = 0; }
  seq(k) { let s = this.seqs.get(k); if (!s) { s = new Seq(); this.seqs.set(k, s); } return s; }
  tick(n = 1) { this.clock += n; return this.clock - n + 1; }
  size() { let n = 0; for (const s of this.seqs.values()) n += s.order.length; return n; }

  /* ---- applying ops (local or remote). Returns the visible changes [{k, type:'i'|'d', at, len}] for cursor fixing (empty if nothing changed) ---- */
  apply(op) { const ch = []; const r = this._apply(op, ch); if (r === 'wait') { if (this.pending.length < 500) this.pending.push(op); } else if (r && this.pending.length) this._retry(ch); return ch; }
  _retry(ch) { let moved = true; while (moved && this.pending.length) { moved = false; for (let i = 0; i < this.pending.length; i++) { const r = this._apply(this.pending[i], ch); if (r !== 'wait') { this.pending.splice(i, 1); moved = true; break; } } } }
  applyAll(ops) { const all = []; for (const o of ops) all.push(...this.apply(o)); return all; }
  _apply(op, ch) {
    if (!op || typeof op !== 'object') return false;
    if (op.t === 'set') { const e = this.meta.get(op.k); if (!lwwGt(op.ts, op.s, e)) return false; this.meta.set(op.k, { v: op.v, ts: op.ts, s: op.s }); if (op.ts > this.clock) this.clock = op.ts; this.rev++; return true; }
    if (op.t === 'i') {
      const sq = this.seq(op.k), [ts, site] = pid(op.id); let o = op.o, did = false, first = -1; const chars = Array.from(op.s);
      for (let j = 0; j < chars.length; j++) {
        const id = (ts + j) + '@' + site, r = sq.ins(id, o, chars[j]);
        if (r === null) { if (j === 0) return 'wait'; /* cannot happen: later chars follow their own run */ }
        if (r) { did = true; if (first < 0) first = id; }
        o = id;
      }
      if (ts + chars.length - 1 > this.clock) this.clock = ts + chars.length - 1;
      if (did) { this.rev++; const at = sq.visIndex(first) - 1; let n = 0; for (let j = 0; j < chars.length; j++) { const e = sq.els.get((ts + j) + '@' + site); if (e && !e.d) n++; } ch.push({ k: op.k, type: 'i', at, len: n }); }
      return true;
    }
    if (op.t === 'x') {
      const sq = this.seq(op.k); let did = false, miss = false;
      for (const [id, n] of op.r) { const [ts, site] = pid(id); for (let j = 0; j < n; j++) { const cid = (ts + j) + '@' + site, e = sq.els.get(cid); if (!e) { miss = true; continue; } if (!e.d) { const at = sq.visIndex(cid) - 1; e.d = 1; sq._vis = null; did = true; ch.push({ k: op.k, type: 'd', at, len: 1 }); } } }
      if (miss) return 'wait'; if (did) this.rev++; return did || true;
    }
    return false;
  }

  /* ---- making local edits: each returns the ops to apply here AND send ---- */
  insert(k, at, text) { // at = visible index
    const sq = this.seq(k), v = sq.vis(), o = at <= 0 ? '' : v.ids[Math.min(at, v.ids.length) - 1]; return this.insertAfter(k, o, text);
  }
  insertAfter(k, o, text) {
    if (!text) return []; const chars = Array.from(text), ts = this.tick(chars.length), op = { t: 'i', k, id: ts + '@' + this.site, o, s: text }; this.apply(op); return [op];
  }
  remove(k, at, len) { // visible range
    const sq = this.seq(k), v = sq.vis(), ids = v.ids.slice(at, at + len); return this.removeIds(k, ids);
  }
  removeIds(k, ids) {
    const sq = this.seq(k), r = []; for (const id of ids) { const e = sq.els.get(id); if (!e || e.d) continue; const [ts, s] = pid(id), last = r[r.length - 1]; if (last) { const [lt, ls] = pid(last[0]); if (ls === s && lt + last[1] === ts) { last[1]++; continue; } } r.push([id, 1]); }
    if (!r.length) return []; const op = { t: 'x', k, r }; this.apply(op); return [op];
  }
  /* set a sequence to newText, changing only the middle that differs (so cursors elsewhere stay put) */
  setText(k, newText) {
    const sq = this.seq(k), a = Array.from(sq.text()), b = Array.from(newText); let p = 0; while (p < a.length && p < b.length && a[p] === b[p]) p++;
    let s = 0; while (s < a.length - p && s < b.length - p && a[a.length - 1 - s] === b[b.length - 1 - s]) s++;
    const ops = []; if (a.length - p - s > 0) ops.push(...this.remove(k, p, a.length - p - s)); if (b.length - p - s > 0) ops.push(...this.insert(k, p, b.slice(p, b.length - s).join(''))); return ops;
  }
  set(k, v) { const op = { t: 'set', k, v, ts: this.tick(), s: this.site }; this.apply(op); return [op]; }
  get(k) { const e = this.meta.get(k); return e ? e.v : undefined; }

  /* ---- sections ---- */
  sections() {
    const out = [];
    for (const [k, e] of this.meta) { if (k.startsWith('sp:') && e.v != null) { const id = k.slice(3), d = this.get('sd:' + id); if (!d) out.push({ id, pos: e.v, name: this.get('sn:' + id) || '' }); } }
    return out.sort((a, b) => a.pos < b.pos ? -1 : a.pos > b.pos ? 1 : a.id < b.id ? -1 : 1);
  }
  addSection(name, afterId = null, id = lyricId(6)) { // after = id of the section it follows (null = at the end, '' = first)
    const secs = this.sections(); let lo = '', hi = '';
    if (afterId === null) lo = secs.length ? secs[secs.length - 1].pos : ''; else if (afterId !== '') { const i = secs.findIndex(s => s.id === afterId); lo = i >= 0 ? secs[i].pos : ''; hi = i >= 0 && secs[i + 1] ? secs[i + 1].pos : ''; } else hi = secs.length ? secs[0].pos : '';
    return { id, ops: [...this.set('sn:' + id, String(name).slice(0, 40)), ...this.set('sp:' + id, between(lo, hi))] };
  }
  renameSection(id, name) { return this.set('sn:' + id, String(name).slice(0, 40)); }
  removeSection(id) { return this.set('sd:' + id, true); }
  moveSection(id, afterId) { const secs = this.sections().filter(s => s.id !== id); let lo = '', hi = ''; if (afterId === '') hi = secs.length ? secs[0].pos : ''; else { const i = secs.findIndex(s => s.id === afterId); if (i < 0) return []; lo = secs[i].pos; hi = secs[i + 1] ? secs[i + 1].pos : ''; } return this.set('sp:' + id, between(lo, hi)); }
  text(k) { return this.seq(k).text(); }

  /* ---- anchors: a char id stays attached to its place however the text around it changes ---- */
  idAt(k, at) { const v = this.seq(k).vis(); return at <= 0 ? '' : v.ids[Math.min(at, v.ids.length) - 1]; } // the char just before visible index `at` ('' = the start)
  indexOfId(k, id) { return id === '' ? 0 : Math.max(0, this.seq(k).visIndex(id)); } // visible index just after that char
  rangeOf(k, a, b) { const sq = this.seq(k); const s = a === '' ? 0 : sq.visIndex(a) - (sq.els.has(a) && !sq.els.get(a).d ? 1 : 0), e = b === '' ? 0 : sq.visIndex(b); return [Math.max(0, s), Math.max(s, e)]; }
  /* the chars of a visible range as ids, first and last (for comments and suggestions) */
  rangeIds(k, from, to) { const v = this.seq(k).vis(); if (to <= from || from < 0 || from >= v.ids.length) return ['', '']; return [v.ids[from], v.ids[Math.min(to, v.ids.length) - 1]]; }
  idsInRange(k, a, b) { // every not-yet-deleted char id from a to b in document order (a suggestion's range)
    const sq = this.seq(k), i = sq.order.indexOf(a), j = sq.order.indexOf(b); if (i < 0 || j < i) return []; return sq.order.slice(i, j + 1).filter(id => !sq.els.get(id).d);
  }
  /* the line that ends at the newline following visible index at: used to anchor timestamps and memos. '' = the last line. */
  lineAnchor(k, at) { const v = this.seq(k).vis(), t = v.text; const nl = t.indexOf('\n', Math.min(at, t.length)); return nl < 0 ? '' : v.ids[nl]; }
  lineRange(k, anchor) { // visible [start, end) of the line that anchor ends
    const sq = this.seq(k), t = sq.text(); let end = t.length;
    if (anchor !== '' && sq.els.has(anchor)) { const vi = sq.visIndex(anchor); end = Math.min(t.length, sq.els.get(anchor).d ? vi : vi - 1); }
    return [end > 0 ? t.lastIndexOf('\n', end - 1) + 1 : 0, end];
  }

  /* ---- what a person sees, for versions and export ---- */
  snapshot() { return { secs: this.sections().map(s => ({ id: s.id, name: s.name, text: this.text('s:' + s.id) })), notes: this.text('notes'), scratch: this.text('scratch') }; }
  plain() { const sn = this.snapshot(); return sn.secs.map(s => (s.name ? '[' + s.name + ']\n' : '') + s.text).join('\n\n'); }
  /* ops that make this document read like snap (a restored version): sections come back, text changes only where it differs */
  restoreOps(snap) {
    const ops = [], cur = this.sections(), want = new Set(snap.secs.map(s => s.id));
    for (const s of cur) if (!want.has(s.id)) ops.push(...this.removeSection(s.id));
    let prev = '';
    for (const s of snap.secs) {
      const have = cur.find(c => c.id === s.id);
      if (!have) { if (this.get('sp:' + s.id) != null) { ops.push(...this.set('sd:' + s.id, false)); ops.push(...this.renameSection(s.id, s.name)); } else { const a = this.addSection(s.name, prev, s.id); ops.push(...a.ops); } }
      else if (have.name !== s.name) ops.push(...this.renameSection(s.id, s.name));
      ops.push(...this.setText('s:' + s.id, s.text)); prev = s.id;
    }
    const now = this.sections().map(s => s.id), wantIds = snap.secs.map(s => s.id);
    if (now.join() !== wantIds.join()) { let pv = ''; for (const id of wantIds) { ops.push(...this.moveSection(id, pv)); pv = id; } }
    ops.push(...this.setText('notes', snap.notes || '')); ops.push(...this.setText('scratch', snap.scratch || '')); return ops;
  }

  /* ---- whole-state transfer (join, reconnect, storage). merge() is the offline merge: both sides can have changed ---- */
  toJSON() { const seqs = {}; for (const [k, s] of this.seqs) if (s.order.length) seqs[k] = s.toJSON(); const meta = {}; for (const [k, e] of this.meta) meta[k] = [e.v, e.ts, e.s]; return { v: 1, clock: this.clock, seqs, meta }; }
  static from(json, site = 'srv') { const d = new LyricDoc(site); d.merge(json); return d; }
  merge(json) {
    if (!json || json.v !== 1) return false;
    const ops = [];
    for (const [k, segs] of Object.entries(json.seqs || {})) for (const g of segs) { ops.push({ t: 'i', k, id: g.i, o: g.o, s: g.s }); if (g.x) { ops.push({ t: 'x', k, r: [[g.i, Array.from(g.s).length]] }); } }
    for (const [k, [v, ts, s]] of Object.entries(json.meta || {})) ops.push({ t: 'set', k, v, ts, s });
    this.applyAll(ops); if ((json.clock | 0) > this.clock) this.clock = json.clock | 0; return true;
  }
  /* the ops that bring a document at `have` (a toJSON of the other side) up to this one: simply the elements it lacks (offline sync) */
  opsSince(have) {
    const hs = (have && have.seqs) || {}, ops = [];
    for (const [k, sq] of this.seqs) {
      const known = new Map(); for (const g of hs[k] || []) { const [ts, s] = pid(g.i), n = Array.from(g.s).length; for (let j = 0; j < n; j++) known.set((ts + j) + '@' + s, g.x ? 1 : 0); }
      let run = null; const flush = () => { if (run) { ops.push({ t: 'i', k, id: run.id, o: run.o, s: run.s }); if (run.dead.length) ops.push({ t: 'x', k, r: run.dead }); run = null; } };
      for (const id of sq.order) {
        const e = sq.els.get(id), kd = known.get(id);
        if (kd !== undefined) { flush(); if (e.d && !kd) ops.push({ t: 'x', k, r: [[id, 1]] }); continue; }
        const [ts, s] = pid(id), last = run && run.last;
        if (run && run.site === s && last + 1 === ts && e.o === run.lastId) { run.s += e.c; run.last = ts; run.lastId = id; } else { flush(); run = { id, o: e.o, s: e.c, site: s, last: ts, lastId: id, dead: [] }; }
        if (e.d) { const lr = run.dead[run.dead.length - 1]; const [lt, ls] = lr ? pid(lr[0]) : [0, '']; if (lr && ls === s && lt + lr[1] === ts) lr[1]++; else run.dead.push([id, 1]); }
      }
      flush();
    }
    const hm = (have && have.meta) || {}; for (const [k, e] of this.meta) { const h = hm[k]; if (!h || lwwGt(e.ts, e.s, { ts: h[1], s: h[2] })) ops.push({ t: 'set', k, v: e.v, ts: e.ts, s: e.s }); }
    return ops;
  }
}

/* ---------- structural check of one op from outside (the server runs this on everything it receives) ---------- */
const META = /^(sn|sp|sd):[a-z0-9]{3,16}$|^(c|g|gs|ln|m|cr):[A-Za-z0-9]{4,20}$|^p:[A-Za-z0-9]{4,20}\.[A-Za-z0-9]{4,20}$|^(info|bt)$/;
export const metaKind = k => (/^([a-z]+):/.exec(k) || [, k])[1];
export function cleanOp(op) {
  if (!op || typeof op !== 'object') return null;
  if (op.t === 'i') { if (!isSeqKey(op.k) || typeof op.id !== 'string' || !ID.test(op.id) || (op.o !== '' && !(typeof op.o === 'string' && ID.test(op.o))) || typeof op.s !== 'string' || !op.s || op.s.length > 20000) return null; const n = Array.from(op.s).length; if (n > 10000 || +pid(op.id)[0] > 1e12) return null; return { t: 'i', k: op.k, id: op.id, o: op.o, s: op.s }; }
  if (op.t === 'x') { if (!isSeqKey(op.k) || !Array.isArray(op.r) || !op.r.length || op.r.length > 2000) return null; const r = []; for (const x of op.r) { if (!Array.isArray(x) || typeof x[0] !== 'string' || !ID.test(x[0]) || !Number.isInteger(x[1]) || x[1] < 1 || x[1] > 20000) return null; r.push([x[0], x[1]]); } return { t: 'x', k: op.k, r }; }
  if (op.t === 'set') { if (typeof op.k !== 'string' || !META.test(op.k) || !Number.isInteger(op.ts) || op.ts < 1 || op.ts > 1e12 || typeof op.s !== 'string' || !SITE.test(op.s)) return null; const j = op.v === undefined ? 'null' : JSON.stringify(op.v); if (j.length > 6000) return null; return { t: 'set', k: op.k, v: op.v === undefined ? null : JSON.parse(j), ts: op.ts, s: op.s }; }
  return null;
}
export const validSite = s => typeof s === 'string' && SITE.test(s);
