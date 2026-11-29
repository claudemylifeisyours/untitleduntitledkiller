/* Compass Songwriting: the writing screen (docs/plan-songwriting.md). One plain script for the phone/web app and the desktop app; it needs window.CompassLyrics
   (shared/lyrics.js + the offline rhyme help) and gives window.CompassWriter.mount(root, host).
   host = { fetch(path, init) -> Response (signed in), transport: 'ws' | 'http', me: {uid, name}, toast(text), library() -> [{id, title, artist, inst}], beatUrl(item) -> Promise<url>,
            pauseMain(), askText(title, initial, okLabel) -> Promise<string|null>, ask(question) -> Promise<bool>, shareLink(id), onBack() }
   The text of a section is a <textarea> (so the phone keyboard, selection handles and dictation all work) with a mirror behind it that draws what a textarea can't:
   other people's cursors, comment and suggestion marks, line numbers. Everything typed becomes small ops (shared/lyrics.js) that go to the LyricRoom on the server. */
(function () {
  'use strict';
  const X = window.CompassLyrics; if (!X) return;
  const { LyricDoc, rhymes, lineSyllables, syllables } = X;
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const rnd = (n, a) => { const b = crypto.getRandomValues(new Uint8Array(n)); let s = ''; for (const x of b) s += (a || 'abcdefghijklmnopqrstuvwxyz0123456789')[x % (a || 'abcdefghijklmnopqrstuvwxyz0123456789').length]; return s; };
  const mid = () => rnd(10, 'abcdefghijklmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789');
  const P = { feather: 'M20.24 12.24a6 6 0 0 0-8.49-8.49L5 10.5V19h8.5zM16 8L2 22M17.5 15H9', plus: 'M12 5v14M5 12h14', back: 'M15 18l-6-6 6-6', more: 'M5 12h.01M12 12h.01M19 12h.01', play: 'M7 4.5v15l13-7.5z', pause: 'M6 4h4v16H6zM14 4h4v16h-4z',
    loop: 'M17 2l4 4-4 4M3 11V9a3 3 0 0 1 3-3h15M7 22l-4-4 4-4M21 13v2a3 3 0 0 1-3 3H3', mic: 'M12 15a3 3 0 0 0 3-3V6a3 3 0 0 0-6 0v6a3 3 0 0 0 3 3zM6 11a6 6 0 0 0 12 0M12 17v4M9 21h6', clock: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 2',
    metro: 'M7 21h10l-2.5-16h-5zM12 15l4-8M9 12h6', note: 'M9 18V5l12-2v13M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0zM21 16a3 3 0 1 1-6 0 3 3 0 0 1 6 0z', comment: 'M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z',
    suggest: 'M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z', history: 'M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5M12 7v5l3 2', share: 'M4 12v7a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-7M16 6l-4-4-4 4M12 2v14',
    notes: 'M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9zM14 3v6h6M8 13h8M8 17h5', trash: 'M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14', check: 'M5 12l5 5 9-10', x: 'M6 6l12 12M18 6L6 18', down: 'M6 9l6 6 6-6', right: 'M9 18l6-6-6-6', up: 'M6 15l6-6 6 6',
    link: 'M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1', user: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0', dl: 'M12 3v12M7 10l5 5 5-5M5 20h14',
    flag: 'M5 21V4M5 4h11l-2 4 2 4H5', rhyme: 'M4 6h16M4 12h10M4 18h6M18 14l2 2 2-2M20 16v5', piano: 'M3 5h18v14H3zM8 5v14M13 5v14M18 5v14M6 5v7M11 5v7M16 5v7', hash: 'M5 9h14M5 15h14M10 3L8 21M16 3l-2 18', tag: 'M20 12l-8 8-9-9V3h8z', folder: 'M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z' };
  const ic = (n, sz, fill) => '<svg class="sw-i" width="' + (sz || 22) + '" height="' + (sz || 22) + '" viewBox="0 0 24 24" fill="' + (fill ? 'currentColor' : 'none') + '" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' + P[n] + '"/></svg>';
  const btn = (n, label, a, extra) => '<button class="sw-ib' + (extra && extra.cls ? ' ' + extra.cls : '') + '" data-a="' + a + '" aria-label="' + esc(label) + '"' + (extra && extra.attr ? ' ' + extra.attr : '') + '>' + ic(n, extra && extra.sz || 22, extra && extra.fill) + (extra && extra.text ? '<span>' + esc(extra.text) + '</span>' : '') + '</button>';
  const fmt = t => { t = Math.max(0, +t || 0); return Math.floor(t / 60) + ':' + String(Math.floor(t % 60)).padStart(2, '0'); };
  const ago = t => { const s = (Date.now() - t) / 1000; return s < 60 ? 'just now' : s < 3600 ? Math.floor(s / 60) + ' min ago' : s < 86400 ? Math.floor(s / 3600) + ' h ago' : new Date(t).toLocaleDateString(); };
  const toCP = (s, u) => Array.from(s.slice(0, u)).length, toU = (s, cp) => { let i = 0, n = 0; for (const c of s) { if (n >= cp) break; i += c.length; n++; } return i; };
  const LS = { get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { } } };
  const initials = n => (String(n || '?').replace(/^@/, '').trim()[0] || '?').toUpperCase();
  const ROLE_NAME = { owner: 'Owner', edit: 'Can edit', comment: 'Can comment', view: 'Can view' };
  const PRESETS = ['Intro', 'Verse', 'Pre-chorus', 'Chorus', 'Bridge', 'Outro'];

  /* ================= sync: one sheet, live over a WebSocket or by HTTP polling, offline-safe ================= */
  class Sync {
    constructor(host, id, cb) { this.host = host; this.id = id; this.cb = cb; this.site = 'w' + rnd(9); this.doc = new LyricDoc(this.site); this.status = 'connecting'; this.role = null; this.peers = new Map(); this.queue = []; this.inflight = new Map(); this.n = 0; this.since = -1; this.closed = false; this.fails = 0; this.replace = false; this.me = null; this.pr = null; }
    async j(path, body) { const r = await this.host.fetch('/v1/lyrics/' + this.id + path, { method: body === undefined ? 'GET' : 'POST', headers: { 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) }); let j = {}; try { j = await r.json(); } catch (e) { } if (!r.ok) { const e = new Error(j.error || 'Error ' + r.status); e.status = r.status; e.body = j; throw e; } return j; }
    cacheKey() { return 'sw:doc:' + this.id; }
    loadCache() { const c = LS.get(this.cacheKey(), null); if (c && c.state) { this.doc.merge(c.state); if (c.dirty) this.queue.push({ cached: true }); this.role = c.role || null; return true; } return false; }
    saveCache() { clearTimeout(this._sc); this._sc = setTimeout(() => LS.set(this.cacheKey(), { state: this.doc.toJSON(), dirty: this.dirty(), role: this.role, at: Date.now() }), 400); }
    dirty() { return this.queue.length > 0 || this.inflight.size > 0; }
    set(s) { if (s !== this.status) { this.status = s; this.cb.status(s); } }
    start() { this.closed = false; this.host.transport === 'http' ? this.httpStart() : this.wsStart(); }
    stop() { this.closed = true; try { if (this.ws) this.ws.close(); } catch (e) { } clearTimeout(this._rt); clearTimeout(this._pt); this.saveNow(); }
    saveNow() { clearTimeout(this._sc); LS.set(this.cacheKey(), { state: this.doc.toJSON(), dirty: this.dirty(), role: this.role, at: Date.now() }); }
    retry() { if (this.closed) return; this.set('offline'); clearTimeout(this._rt); this._rt = setTimeout(() => this.start(), Math.min(15000, 800 * Math.pow(1.7, this.fails++))); }
    /* ---- WebSocket ---- */
    async wsStart() {
      this.set('connecting');
      try {
        const t = await this.j('/ws-ticket', {}); const url = (location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + t.url, ws = this.ws = new WebSocket(url);
        ws.onopen = () => ws.send(JSON.stringify({ t: 'join', site: this.site, state: this.dirty() && this.role !== 'view' ? this.doc.toJSON() : undefined }));
        ws.onmessage = e => { let m; try { m = JSON.parse(e.data); } catch (x) { return; } this.onMsg(m); };
        ws.onclose = () => { if (this.ws === ws) { this.ws = null; this.live = false; this.inflightToQueue(); this.retry(); } }; ws.onerror = () => { };
      } catch (e) { if (e.status === 404 || e.status === 410 || e.status === 403) return this.cb.gone(e); this.retry(); }
    }
    inflightToQueue() { if (this.inflight.size) this.queue.push({ unacked: true }); this.inflight.clear(); }
    onMsg(m) {
      if (m.t === 'hello') { this.live = true; this.fails = 0; this.role = m.role; this.me = m.you; if (m.rejected || this.replace) { this.doc = LyricDoc.from(m.state, this.site); this.replace = false; } else this.doc.merge(m.state); this.queue = []; this.inflight.clear(); this.peers = new Map(m.peers.map(p => [p.site, p])); this.set('live'); this.saveCache(); this.cb.reset(); this.sendPr(true); }
      else if (m.t === 'ops') { const ch = this.doc.applyAll(m.ops); this.saveCache(); this.cb.remote(ch, m.ops); }
      else if (m.t === 'ack') { this.inflight.delete(m.ref); if (!this.dirty()) this.set('live'); this.saveCache(); }
      else if (m.t === 'error') { this.cb.toast(m.error); if (m.ref && this.inflight.has(m.ref)) { this.inflight.delete(m.ref); this.replace = true; try { this.ws.close(); } catch (e) { } } }
      else if (m.t === 'pr') { if (m.join) { this.peers.set(m.site, { ...(this.peers.get(m.site) || {}), ...m }); } else this.peers.set(m.site, { ...(this.peers.get(m.site) || {}), ...m }); this.cb.presence(); }
      else if (m.t === 'left') { this.peers.delete(m.site); this.cb.presence(); } else if (m.t === 'role') { this.role = m.role; this.cb.role(); } else if (m.t === 'kick') { this.closed = true; this.cb.kicked(m.reason); }
    }
    send(ops) {
      if (!ops || !ops.length) return; this.saveCache();
      if (this.host.transport === 'http') { this.queue.push(...ops); this.httpPush(); return; }
      if (this.ws && this.live && this.ws.readyState === 1) { const ref = 'r' + (++this.n); this.inflight.set(ref, 1); this.ws.send(JSON.stringify({ t: 'ops', ops, ref })); this.set('saving'); } else { this.queue.push(...ops); this.set('offline'); }
    }
    setPr(k, a, b) { this.pr = { k, a, b }; clearTimeout(this._pt); this._pt = setTimeout(() => this.sendPr(), 120); }
    sendPr() { if (!this.pr) return; if (this.host.transport === 'http') return this.httpPush(); if (this.ws && this.live && this.ws.readyState === 1) this.ws.send(JSON.stringify({ t: 'pr', ...this.pr })); }
    accept(gid, ok) { if (this.host.transport === 'http') { this.acc = (this.acc || []).concat([{ gid, ok }]); return this.httpPush(); } if (this.ws && this.live) { this.ws.send(JSON.stringify({ t: 'acc', gid, ok, ref: 'a' + (++this.n) })); return true; } this.cb.toast('You are offline. Accept or reject when you are back online.'); return false; }
    /* ---- HTTP polling (the desktop app) ---- */
    async httpStart() {
      this.set('connecting');
      try { const r = await this.j('/sync', { site: this.site, since: -1, state: this.dirty() && this.role !== 'view' ? this.doc.toJSON() : undefined }); this.fails = 0; this.live = true; this.httpApply(r, true); this.queue = []; this.set('live'); this.saveCache(); this.cb.reset(); this.httpLoop(); }
      catch (e) { if (e.status === 404 || e.status === 410 || e.status === 403) return this.cb.gone(e); this.retry(); }
    }
    httpApply(r, first) {
      if (r.role && r.role !== this.role) { this.role = r.role; if (!first) this.cb.role(); } if (r.state) { if (this.replace) { this.doc = LyricDoc.from(r.state, this.site); this.replace = false; } else this.doc.merge(r.state); if (!first) this.cb.reset(); }
      if (r.ops && r.ops.length) { const ch = this.doc.applyAll(r.ops); this.cb.remote(ch, r.ops); }
      if (typeof r.seq === 'number' && r.seq > this.since) this.since = r.seq; if (r.peers) { this.peers = new Map(r.peers.map(p => [p.site, p])); this.cb.presence(); }
    }
    async httpLoop() { while (!this.closed && this.live) { try { const r = await this.j('/sync', { site: this.site, since: this.since, wait: 15, pr: this.pr || undefined }); this.httpApply(r); if (this.status !== 'saving') this.set('live'); } catch (e) { if (e.status === 404 || e.status === 410 || e.status === 403) return this.cb.gone(e); this.live = false; this.retry(); return; } } }
    async httpPush() {
      if (this.pushing) { this.again = true; return; } this.pushing = true;
      try { do { this.again = false; const ops = this.queue.filter(o => o && o.t), acc = this.acc || []; this.acc = []; this.queue = []; this.set('saving');
          try { const r = await this.j('/sync', { site: this.site, since: this.since, ops, pr: this.pr || undefined, acc }); this.httpApply(r); this.set('live'); this.saveCache(); if (r.rejected) { this.cb.toast('Some changes were not allowed'); this.replace = true; this.since = -1; } }
          catch (e) { this.queue.push(...ops); this.acc = acc.concat(this.acc); this.set('offline'); this.live = false; this.retry(); break; } } while (this.again); } finally { this.pushing = false; }
    }
  }

  /* ================= the writer ================= */
  class Writer {
    constructor(root, host) {
      this.root = root; this.host = host; this.sync = null; this.docMeta = null; this.beat = { audio: null, item: null, loop: null, countIn: false, loopOn: false }; this.areas = new Map(); this.collapsed = LS.get('sw:collapsed', {}); this.prefs = LS.get('sw:prefs', { syl: true, rhyme: true });
      this.suggest = false; this.curKey = null; this.panel = null; this.flash = null; root.classList.add('sw-root');
    }
    async j(path, body, method) {
      const r = await this.host.fetch(path, { method: method || (body === undefined ? 'GET' : 'POST'), headers: { 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) }); let j = {}; try { j = await r.json(); } catch (e) { }
      if (!r.ok) { const e = new Error(j.error || 'Error ' + r.status); e.status = r.status; e.body = j; throw e; } return j;
    }
    destroy() { this.closeDoc(); this.root.innerHTML = ''; this.root.classList.remove('sw-root'); if (this._vv) { const vv = window.visualViewport; vv.removeEventListener('resize', this._vv); vv.removeEventListener('scroll', this._vv); this._vv = null; } document.documentElement.classList.remove('sw-editing'); }

    /* ---------------- the list of sheets ---------------- */
    async showList(opts) {
      this.closeDoc(); this.mode = 'list'; document.documentElement.classList.remove('sw-editing'); this.q = (opts && opts.q) || this.q || ''; this.folder = this.folder || '';
      const root = this.root; root.innerHTML = '<div class="sw sw-listview"><div class="sw-top"><span class="sw-logo">' + ic('feather', 26) + '</span><h1>Songwriting</h1>' + btn('plus', 'New lyrics', 'new', { cls: 'sw-acc' }) + '</div>'
        + '<div class="sw-find"><input class="sw-search" type="search" placeholder="Search your lyrics" aria-label="Search your lyrics" value="' + esc(this.q) + '"></div><div class="sw-chips"></div><ul class="sw-docs"><li class="sw-empty">Loading…</li></ul></div>';
      root.querySelector('.sw-search').oninput = e => { this.q = e.target.value; clearTimeout(this._st); this._st = setTimeout(() => this.loadList(), 250); };
      root.querySelector('[data-a="new"]').onclick = () => this.newDoc();
      await this.loadList();
    }
    async loadList() {
      const ul = this.root.querySelector('.sw-docs'); if (!ul) return; let docs = [], folders = [], off = false;
      try { const j = await this.j('/v1/lyrics?q=' + encodeURIComponent(this.q || '') + (this.folder ? '&folder=' + encodeURIComponent(this.folder) : '')); docs = j.docs; folders = j.folders; if (!this.q && !this.folder) LS.set('sw:list', { docs, folders }); }
      catch (e) { const c = LS.get('sw:list', null); if (c) { docs = c.docs; folders = c.folders; off = true; } else { ul.innerHTML = '<li class="sw-empty">' + esc(e.message) + '</li>'; return; } }
      if (!this.root.querySelector('.sw-docs')) return;
      this.root.querySelector('.sw-chips').innerHTML = folders.length ? ['', ...folders].map(f => '<button class="sw-chip' + (f === this.folder ? ' on' : '') + '" data-f="' + esc(f) + '">' + (f ? ic('folder', 15) + esc(f) : 'All') + '</button>').join('') : '';
      this.root.querySelectorAll('.sw-chips [data-f]').forEach(b => b.onclick = () => { this.folder = b.dataset.f; this.loadList(); });
      ul.innerHTML = (off ? '<li class="sw-note">Offline: showing the sheets saved on this device.</li>' : '') + (docs.length ? docs.map(d => '<li><button class="sw-doc" data-id="' + esc(d.id) + '"><span class="sw-doc-i">' + ic('feather', 22) + '</span><span class="sw-doc-t"><b>' + esc(d.title || 'Untitled lyrics') + '</b><small>' + esc(d.preview || 'Empty') + '</small><em>' + (d.role !== 'owner' ? esc(ROLE_NAME[d.role] || d.role) + (d.ownerHandle ? ' · @' + esc(d.ownerHandle) : '') + ' · ' : '') + (d.song ? 'On a song · ' : '') + esc(ago(d.updated)) + '</em></span>' + ic('right', 18) + '</button></li>').join('')
        : '<li class="sw-empty">' + ic('feather', 44) + '<b>' + (this.q ? 'Nothing matches' : 'Write your first song') + '</b><span>' + (this.q ? 'Try another word.' : 'Sections, a beat to write to, rhyme help and voice memos. Write alone or together, like a shared doc.') + '</span>' + (this.q ? '' : '<button class="sw-btn" data-a="new2">' + ic('plus', 18) + ' New lyrics</button>') + '</li>');
      ul.querySelectorAll('.sw-doc').forEach(b => b.onclick = () => this.openDoc(b.dataset.id)); const n2 = ul.querySelector('[data-a="new2"]'); if (n2) n2.onclick = () => this.newDoc();
    }
    async newDoc(extra) { try { const j = await this.j('/v1/lyrics', { title: (extra && extra.title) || 'Untitled lyrics', ...(extra || {}) }); this.openDoc(j.doc.id, j.doc); } catch (e) { this.host.toast(e.message); } }
    async openForSong(o) { try { const j = await this.j('/v1/lyrics/for-song', { song: o.song, project: o.project || '', version: o.version || '', title: o.title || 'Untitled lyrics' }); await this.openDoc(j.doc.id, j.doc); return j; } catch (e) { this.host.toast(e.message); } }

    /* ---------------- the editor ---------------- */
    closeDoc() { if (this.sync) { this.sync.stop(); this.sync = null; } this.stopBeat(); this.areas.clear(); this.panel = null; clearTimeout(this._rt); }
    async openDoc(id, meta) {
      this.closeDoc(); this.mode = 'edit'; this.docMeta = meta || { id, title: '', role: null }; this.suggest = false; document.documentElement.classList.add('sw-editing');
      const cb = { status: s => this.paintStatus(), reset: () => this.fullRender(), remote: (ch, ops) => this.onRemote(ch, ops), presence: () => this.paintPresence(), role: () => { this.paintHead(); this.fullRender(); }, toast: t => this.host.toast(t), gone: e => this.gone(e), kicked: r => { this.host.toast(r || 'You no longer have access'); this.showList(); } };
      const sy = this.sync = new Sync(this.host, id, cb); const had = sy.loadCache();
      this.root.innerHTML = '<div class="sw sw-edit" data-doc="' + esc(id) + '"><header class="sw-h"></header><div class="sw-body" tabindex="-1"><div class="sw-secs"></div><div class="sw-add"></div></div><div class="sw-sel" hidden></div><div class="sw-panel" hidden></div><footer class="sw-bar"></footer></div>';
      this.el = this.root.querySelector('.sw-edit'); this.body = this.el.querySelector('.sw-body'); this.secsEl = this.el.querySelector('.sw-secs');
      this.paintHead(); this.paintBar(); this.paintAdd(); this.watchViewport();
      if (had) this.fullRender(); else this.secsEl.innerHTML = '<p class="sw-note">Opening…</p>';
      if (!this.docMeta.title || !this.docMeta.role) { try { const j = await this.j('/v1/lyrics/' + id); this.docMeta = j.doc; sy.role = j.role; if (!had) { sy.doc.merge(j.state); this.fullRender(); } this.paintHead(); } catch (e) { if (e.status === 404 || e.status === 410) return this.gone(e); if (!had) { this.host.toast(e.message); return this.showList(); } } }
      sy.start(); window.CompassWriterOpen = this;
    }
    gone(e) { this.host.toast(e.status === 410 ? 'This lyric sheet was taken down' : 'This lyric sheet is not available'); LS.set('sw:doc:' + (this.docMeta && this.docMeta.id), null); this.showList(); }
    get doc() { return this.sync && this.sync.doc; }
    role() { return (this.sync && this.sync.role) || (this.docMeta && this.docMeta.role) || 'view'; }
    canEdit() { const r = this.role(); return r === 'owner' || r === 'edit'; }
    canComment() { return this.canEdit() || this.role() === 'comment'; }
    suggesting() { return this.role() === 'comment' || (this.canEdit() && this.suggest); }

    paintHead() {
      const h = this.el && this.el.querySelector('.sw-h'); if (!h) return; const m = this.docMeta || {}, own = this.role() === 'owner';
      h.innerHTML = btn('back', 'Back to my lyrics', 'back') + '<div class="sw-title"><input class="sw-tin" value="' + esc(m.title || '') + '" placeholder="Untitled lyrics" aria-label="Title"' + (own ? '' : ' readonly') + '><small class="sw-status" role="status"></small></div><div class="sw-peers" aria-label="Who is here"></div>'
        + (this.canEdit() ? btn('suggest', this.suggest ? 'Suggesting: tap to edit directly' : 'Editing: tap to suggest', 'mode', { cls: 'sw-mode' + (this.suggest ? ' on' : ''), text: this.suggest ? 'Suggesting' : 'Editing' }) : '<span class="sw-roletag">' + esc(ROLE_NAME[this.role()] || '') + '</span>')
        + btn('comment', 'Comments and suggestions', 'review') + btn('more', 'More', 'menu');
      h.querySelector('[data-a="back"]').onclick = () => { this.host.onBack ? this.host.onBack() : this.showList(); };
      const ti = h.querySelector('.sw-tin'); ti.onchange = () => { const v = ti.value.trim() || 'Untitled lyrics'; this.docMeta.title = v; this.j('/v1/lyrics/' + this.docMeta.id + '/meta', { title: v }).catch(e => this.host.toast(e.message)); };
      h.querySelector('[data-a="review"]').onclick = () => this.panelReview(); h.querySelector('[data-a="menu"]').onclick = () => this.panelMenu(); const md = h.querySelector('[data-a="mode"]'); if (md) md.onclick = () => { this.suggest = !this.suggest; this.paintHead(); this.paintPresence(); this.toastMode(); };
      this.paintStatus(); this.paintPresence();
    }
    toastMode() { this.host.toast(this.suggest ? 'Suggesting: your edits wait for an editor to accept them' : 'Editing: your changes go straight in'); }
    paintStatus() {
      const s = this.sync, e = this.el && this.el.querySelector('.sw-status'); if (!e || !s) return; const st = s.status, off = st === 'offline' || st === 'connecting' && s.dirty();
      e.textContent = st === 'live' ? 'Saved' : st === 'saving' ? 'Saving…' : st === 'offline' ? (s.dirty() ? 'Offline: saved on this device' : 'Offline') : 'Connecting…'; e.className = 'sw-status ' + st; e.dataset.state = st;
    }
    paintPresence() {
      const box = this.el && this.el.querySelector('.sw-peers'); if (!box || !this.sync) return; const ps = [...this.sync.peers.values()].filter(p => p.site !== this.sync.site);
      box.innerHTML = ps.slice(0, 4).map(p => '<span class="sw-av" style="--c:' + esc(p.color || '#888') + '" title="' + esc(p.name || '') + '">' + esc(initials(p.name)) + '</span>').join('') + (ps.length > 4 ? '<span class="sw-av more">+' + (ps.length - 4) + '</span>' : ''); box.dataset.n = ps.length;
      for (const [k, a] of this.areas) this.paintMirror(k);
    }

    /* ---------------- sections and their text ---------------- */
    fullRender() {
      if (!this.el || !this.doc) return; const doc = this.doc, secs = doc.sections(), keep = new Map(this.areas); this.areas = new Map();
      const focusKey = document.activeElement && document.activeElement.dataset ? document.activeElement.dataset.k : null, selS = document.activeElement && document.activeElement.selectionStart, selE = document.activeElement && document.activeElement.selectionEnd;
      this.secsEl.innerHTML = ''; if (!secs.length) this.secsEl.innerHTML = '<p class="sw-note">No sections yet. Add one below.</p>';
      for (const s of secs) { const k = 's:' + s.id; this.secsEl.appendChild(this.makeSection(s)); }
      if (focusKey && this.areas.has(focusKey)) { const a = this.areas.get(focusKey); try { a.ta.focus({ preventScroll: true }); a.ta.setSelectionRange(selS, selE); } catch (e) { } }
      this.paintAdd(); this.paintBar(true); this.paintPresence();
    }
    makeSection(s) {
      const k = 's:' + s.id, el = document.createElement('section'), shut = !!this.collapsed[this.docMeta.id + ':' + s.id], can = this.canEdit();
      el.className = 'sw-sec' + (shut ? ' shut' : ''); el.dataset.sec = s.id;
      el.innerHTML = '<div class="sw-sh"><button class="sw-fold" data-a="fold" aria-label="' + (shut ? 'Open' : 'Fold') + ' ' + esc(s.name || 'section') + '" aria-expanded="' + !shut + '">' + ic(shut ? 'right' : 'down', 20) + '</button><input class="sw-sname" value="' + esc(s.name) + '" aria-label="Section name"' + (can ? '' : ' readonly') + '>'
        + (can ? btn('more', 'Section options', 'secmenu') : '') + '</div><div class="sw-ed"' + (shut ? ' hidden' : '') + '><div class="sw-mirror" aria-hidden="true"></div><textarea class="sw-ta" data-k="' + k + '" rows="1" spellcheck="true" autocapitalize="sentences" placeholder="' + (can || this.suggesting() ? 'Write here' : '') + '"' + (can || this.suggesting() ? '' : ' readonly') + '></textarea><div class="sw-gut"></div></div>';
      const ta = el.querySelector('.sw-ta'), mir = el.querySelector('.sw-mirror'), gut = el.querySelector('.sw-gut'); ta.value = this.doc.text(k);
      const area = { k, ta, mir, gut, el, sec: s.id }; this.areas.set(k, area);
      el.querySelector('[data-a="fold"]').onclick = () => { this.collapsed[this.docMeta.id + ':' + s.id] = !shut; LS.set('sw:collapsed', this.collapsed); this.fullRender(); };
      const sn = el.querySelector('.sw-sname'); sn.onchange = () => { if (!can) return; this.send(this.doc.renameSection(s.id, sn.value.trim() || s.name)); this.fullRender(); };
      const sm = el.querySelector('[data-a="secmenu"]'); if (sm) sm.onclick = () => this.panelSection(s);
      ta.addEventListener('input', () => this.onInput(area)); ta.addEventListener('focus', () => { this.curKey = k; this.onSel(area); }); ta.addEventListener('blur', () => this.commitDraft(area));
      ['keyup', 'click', 'select', 'touchend', 'pointerup'].forEach(ev => ta.addEventListener(ev, () => this.onSel(area)));
      ta.addEventListener('scroll', () => { ta.scrollTop = 0; }); this.sizeArea(area); return el;
    }
    sizeArea(a) { a.ta.style.height = 'auto'; const h = Math.max(a.mir.offsetHeight, 0); a.ta.style.height = Math.max(a.ta.scrollHeight, h, 52) + 'px'; }
    onInput(a) {
      const doc = this.doc, k = a.k, nv = a.ta.value, old = doc.text(k);
      if (this.suggesting()) { a.draft = true; clearTimeout(a.dt); a.dt = setTimeout(() => this.commitDraft(a), 1100); this.paintMirror(k); this.keepCaret(); return; } /* suggesting: what you type stays on your screen until you pause, then it becomes one suggestion */
      if (nv === old) return;
      if (!this.canEdit()) { a.ta.value = old; return; } const ops = doc.setText(k, nv); this.send(ops); this.paintMirror(k); this.onSel(a);
    }
    send(ops) { if (this.sync) this.sync.send(ops); this.paintStatus(); }
    commitDraft(a) {
      if (!a || !a.draft) return; clearTimeout(a.dt); a.draft = false; const k = a.k, old = this.doc.text(k), nv = a.ta.value; if (nv === old) return this.paintMirror(k);
      const at = this.makeSuggestion(k, old, nv); a.ta.value = old; if (document.activeElement === a.ta) { try { const p = toU(old, at); a.ta.setSelectionRange(p, p); } catch (e) { } } this.paintMirror(k); this.onSel(a);
    }
    commitDrafts() { for (const a of this.areas.values()) if (a.draft) this.commitDraft(a); }
    /* a typed change while suggesting becomes a suggestion: the range it replaces and the text that goes there */
    makeSuggestion(k, old, nv) {
      const a = Array.from(old), b = Array.from(nv); let p = 0; while (p < a.length && p < b.length && a[p] === b[p]) p++; let s = 0; while (s < a.length - p && s < b.length - p && a[a.length - 1 - s] === b[b.length - 1 - s]) s++;
      const delN = a.length - p - s, ins = b.slice(p, b.length - s).join(''), doc = this.doc; let ra = '', rb = '', o = '';
      if (delN > 0) { [ra, rb] = doc.rangeIds(k, p, p + delN); o = rb; } else o = doc.idAt(k, p);
      const q = a.slice(p, p + delN).join('').slice(0, 120), id = mid();
      this.send(doc.set('g:' + id, { k, a: ra, b: rb, o, ins, q })); this.host.toast(delN && ins ? 'Suggested a replacement' : delN ? 'Suggested deleting “' + q.slice(0, 30) + '”' : 'Suggested adding “' + ins.slice(0, 30) + '”'); return p + delN;
    }
    /* what the person has selected or where the caret is: shown to the others, and decides what the buttons act on */
    onSel(a) {
      if (!this.doc || !a) return; this.curKey = a.k; const doc = this.doc, k = a.k, v = a.ta.value, s = toCP(v, a.ta.selectionStart), e = toCP(v, a.ta.selectionEnd);
      this.sel = { k, s, e, text: Array.from(v).slice(s, e).join('') }; if (this.sync) this.sync.setPr(k, doc.idAt(k, s), doc.idAt(k, e));
      this.paintSelBar(); this.paintMirror(k); this.paintBar(true); this.keepCaret();
    }
    paintSelBar() {
      const bar = this.el.querySelector('.sw-sel'), sel = this.sel; if (!bar) return; const has = sel && sel.e > sel.s && sel.text.trim();
      if (!has || !this.areas.has(sel.k) || document.activeElement !== this.areas.get(sel.k).ta) { if (!this.keepSel) { bar.hidden = true; this.fit(); } return; }
      const word = sel.text.trim().split(/\s+/).length === 1;
      bar.innerHTML = (this.prefs.rhyme ? '<button class="sw-pill" data-a="rhymes" aria-label="Rhymes for the selected word">' + ic('rhyme', 18) + '<span>Rhymes</span></button>' : '') + (this.canComment() ? '<button class="sw-pill" data-a="comment" aria-label="Comment on the selection">' + ic('comment', 18) + '<span>Comment</span></button>' : '') + '<span class="sw-sel-n">' + (word ? syllables(sel.text) + ' syl' : lineSyllables(sel.text) + ' syl') + '</span>';
      bar.hidden = false; bar.querySelectorAll('button').forEach(b => { b.onmousedown = e => e.preventDefault(); b.onpointerdown = e => e.preventDefault(); b.onclick = () => b.dataset.a === 'rhymes' ? this.panelRhymes() : this.panelComment(); }); this.fit();
    }
    /* the line the caret is on stays above the keyboard and the beat bar */
    keepCaret() {
      const a = this.areas.get(this.curKey); if (!a || document.activeElement !== a.ta || !this.body) return; const c = a.mir.querySelector('.sw-caret'); if (!c) return;
      const r = c.getBoundingClientRect(), b = this.body.getBoundingClientRect(), bar = this.el.querySelector('.sw-bar').getBoundingClientRect(), sel = this.el.querySelector('.sw-sel'), pan = this.el.querySelector('.sw-panel');
      let bottom = Math.min(b.bottom, bar.top - (sel && !sel.hidden ? sel.offsetHeight : 0) - (pan && !pan.hidden ? pan.offsetHeight : 0)) - 16;
      if (r.bottom > bottom) this.body.scrollTop += r.bottom - bottom; else if (r.top < b.top + 8) this.body.scrollTop -= b.top + 8 - r.top;
    }
    /* what a person sees of each section: marks, other people's cursors and selections, line numbers and chips */
    paintMirror(k) {
      const a = this.areas.get(k); if (!a || !this.doc) return; const doc = this.doc, text = a.draft ? a.ta.value : doc.text(k), sync = this.sync, ranges = [], points = [], cps = Array.from(text).length;
      if (!a.draft) for (const [key, e] of doc.meta) { const v = e.v; if (!v) continue;
        if (key[0] === 'c' && key[1] === ':' && v.k === k && !(doc.get('cr:' + key.slice(2)) || {}).r) { const [s2, e2] = doc.rangeOf(k, v.a, v.b); if (e2 > s2) ranges.push({ s: s2, e: e2, cls: 'sw-hc' }); }
        else if (key[0] === 'g' && key[1] === ':' && v.k === k && !doc.get('gs:' + key.slice(2)) && v.a) { const [s2, e2] = doc.rangeOf(k, v.a, v.b); if (e2 > s2) ranges.push({ s: s2, e: e2, cls: 'sw-hs' }); else points.push({ at: s2, html: '<i class="sw-sp"></i>' }); }
        else if (key[0] === 'g' && key[1] === ':' && v.k === k && !doc.get('gs:' + key.slice(2)) && !v.a) { points.push({ at: doc.indexOfId(k, v.o), html: '<i class="sw-sp"></i>' }); } }
      if (sync && !a.draft) for (const p of sync.peers.values()) { if (p.site === sync.site || p.k !== k) continue; const s2 = doc.indexOfId(k, p.a || ''), e2 = doc.indexOfId(k, p.b || ''); if (e2 > s2) ranges.push({ s: s2, e: e2, cls: 'sw-rs', c: p.color }); points.push({ at: e2 >= s2 ? e2 : s2, html: '<i class="sw-cur" style="--c:' + esc(p.color || '#888') + '"><b>' + esc(p.name || '') + '</b></i>' }); }
      if (document.activeElement === a.ta && this.sel && this.sel.k === k) points.push({ at: Math.min(cps, this.sel.s), html: '<i class="sw-caret"></i>' });
      const cps2 = Array.from(text), cl = new Array(cps2.length).fill(''); for (const r of ranges) for (let i = Math.max(0, r.s); i < Math.min(cps2.length, r.e); i++) cl[i] += ' ' + r.cls + (r.c ? '" style="--c:' + esc(r.c) : '');
      const at = new Map(); for (const p of points) at.set(Math.min(cps2.length, p.at), (at.get(Math.min(cps2.length, p.at)) || '') + p.html);
      const lines = []; let line = '', run = '', runC = null; const flush = () => { if (run) { line += runC ? '<span class="' + runC.trim() + '">' + run + '</span>' : run; run = ''; } };
      for (let i = 0; i <= cps2.length; i++) { if (at.has(i)) { flush(); line += at.get(i); } if (i === cps2.length) break; const c = cps2[i]; if (c === '\n') { flush(); lines.push(line); line = ''; runC = null; continue; } if (cl[i] !== runC && !(runC === null && cl[i] === '')) { flush(); } runC = cl[i] || null; run += esc(c); }
      flush(); lines.push(line); a.mir.innerHTML = lines.map(l => '<div class="sw-ln">' + (l || '&#8203;') + '</div>').join('');
      this.sizeArea(a); this.paintGutter(a, text, lines.length);
    }
    lineIndexMap(k) { const v = this.doc.seq(k).vis(), m = new Map(); let li = 0; for (let i = 0; i < v.cs.length; i++) if (v.cs[i] === '\n') { m.set(v.ids[i], li++); } m.set('', li); return m; }
    paintGutter(a, text, n) {
      const doc = this.doc, k = a.k, map = this.lineIndexMap(k), lns = a.mir.children, tx = text.split('\n'), per = new Map(), mm = {}; const add = (i, h) => per.set(i, (per.get(i) || '') + h);
      for (const [key, e] of doc.meta) { const v = e.v; if (!v || v.k !== k) continue; const li = map.get(v.a || ''); if (li == null) continue;
        if (key.startsWith('ln:')) add(li, '<button class="sw-chip t" data-ln="' + key.slice(3) + '" aria-label="Marked at ' + fmt(v.t) + '. Tap to play from here">' + ic('clock', 12) + fmt(v.t) + '</button>');
        else if (key.startsWith('m:')) { (mm[li] = mm[li] || []).push(key.slice(2)); } }
      for (const li of Object.keys(mm)) add(+li, '<button class="sw-chip m" data-memo="' + mm[li][0] + '" aria-label="Voice memo, ' + mm[li].length + ' take' + (mm[li].length > 1 ? 's' : '') + '">' + ic('mic', 12) + (mm[li].length > 1 ? 'x' + mm[li].length : '') + '</button>');
      let h = ''; for (let i = 0; i < lns.length; i++) { const top = lns[i].offsetTop, syl = this.prefs.syl && tx[i] && tx[i].trim() ? '<span class="sw-chip n" title="Syllables">' + lineSyllables(tx[i]) + '</span>' : ''; if (syl || per.get(i)) h += '<div class="sw-gl" style="top:' + top + 'px">' + (per.get(i) || '') + syl + '</div>'; }
      a.gut.innerHTML = h; a.el.classList.toggle('sw-hasg', !!h);
      a.gut.querySelectorAll('[data-ln]').forEach(b => b.onclick = () => this.panelMark(b.dataset.ln)); a.gut.querySelectorAll('[data-memo]').forEach(b => b.onclick = () => this.panelMemos(b.dataset.memo));
    }
    /* a change from someone else: the text areas follow, and each caret stays where it was in the text */
    onRemote(changes, ops) {
      if (!this.el) return; const touched = new Set(changes.map(c => c.k)); let list = false;
      for (const o of ops) if (o.t === 'set' && /^(sn|sp|sd):/.test(o.k)) list = true; if (list) { this.fullRender(); this.afterRemote(); return; }
      for (const k of touched) { const a = this.areas.get(k); if (a) this.followText(a, changes.filter(c => c.k === k)); else if (k === 'notes' || k === 'scratch') this.followNote(k, changes.filter(c => c.k === k)); }
      for (const k of this.areas.keys()) this.paintMirror(k); this.afterRemote();
    }
    afterRemote() { this.paintSelBar(); if (this.panel && /review|marks|memos/.test(this.panel.kind)) this.repaintPanel(); this.keepCaret(); }
    followText(a, ch) { if (a.draft) this.commitDraft(a); const ta = a.ta, old = ta.value, now = this.doc.text(a.k); if (old === now) return; let s = toCP(old, ta.selectionStart), e = toCP(old, ta.selectionEnd); for (const c of ch) { if (c.type === 'i') { if (s > c.at) s += c.len; if (e > c.at) e += c.len; } else { if (s > c.at) s -= Math.min(c.len, s - c.at); if (e > c.at) e -= Math.min(c.len, e - c.at); } } ta.value = now; if (document.activeElement === ta) { try { ta.setSelectionRange(toU(now, s), toU(now, e)); } catch (x) { } } }
    followNote(k, ch) { const ta = this.panel && this.panel.el.querySelector('[data-note="' + k + '"]'); if (ta) this.followText({ ta, k }, ch); }

    /* ---------------- adding sections ---------------- */
    paintAdd() {
      const b = this.el.querySelector('.sw-add'); if (!b) return; b.innerHTML = this.canEdit() ? '<button class="sw-btn ghost" data-a="addsec">' + ic('plus', 18) + ' Add section</button>' : ''; const x = b.querySelector('button'); if (x) x.onclick = () => this.panelAddSection();
    }
    panelAddSection() {
      const doc = this.doc; this.openPanel('add', 'Add a section', '<div class="sw-grid">' + PRESETS.map(p => '<button class="sw-pill big" data-p="' + p + '">' + ic('plus', 18) + '<span>' + p + '</span></button>').join('') + '</div><div class="sw-row"><input class="sw-in" placeholder="Name your own, like Hook" aria-label="Custom section name" maxlength="40"><button class="sw-btn" data-a="own">' + ic('plus', 18) + ' Add</button></div>', el => {
        const add = name => { const secs = doc.sections(), same = secs.filter(s => s.name.replace(/\s*\d+$/, '') === name).length, nm = same ? name + ' ' + (same + 1) : name, after = this.curSecId(), r = doc.addSection(nm, after || null); this.send(r.ops); this.closePanel(); this.fullRender(); const a = this.areas.get('s:' + r.id); if (a) { a.ta.focus(); a.el.scrollIntoView({ block: 'center' }); } };
        el.querySelectorAll('[data-p]').forEach(b => b.onclick = () => add(b.dataset.p)); el.querySelector('[data-a="own"]').onclick = () => { const v = el.querySelector('.sw-in').value.trim(); if (v) add(v); };
      });
    }
    curSecId() { return this.curKey && this.curKey.startsWith('s:') ? this.curKey.slice(2) : null; }
    panelSection(s) {
      const doc = this.doc, secs = doc.sections(), i = secs.findIndex(x => x.id === s.id), k = 's:' + s.id;
      this.openPanel('sec', s.name || 'Section', '<div class="sw-menu">' + [['up', 'Move up', 'up', i > 0], ['down', 'Move down', 'down', i < secs.length - 1], ['loop', 'Loop this section with the beat', 'loop', true], ['plus', 'Add a section below', 'add', true], ['trash', 'Delete this section', 'del', secs.length > 1]].filter(r => r[3]).map(r => '<button class="sw-mrow" data-m="' + r[2] + '">' + ic(r[0], 22) + '<span>' + r[1] + '</span></button>').join('') + '</div>', el => {
        el.querySelector('[data-m="up"]') && (el.querySelector('[data-m="up"]').onclick = () => { this.send(doc.moveSection(s.id, i > 1 ? secs[i - 2].id : '')); this.closePanel(); this.fullRender(); });
        el.querySelector('[data-m="down"]') && (el.querySelector('[data-m="down"]').onclick = () => { this.send(doc.moveSection(s.id, secs[i + 1].id)); this.closePanel(); this.fullRender(); });
        el.querySelector('[data-m="loop"]').onclick = () => { this.closePanel(); this.loopSection(s.id); }; el.querySelector('[data-m="add"]').onclick = () => { this.curKey = k; this.panelAddSection(); };
        const d = el.querySelector('[data-m="del"]'); if (d) d.onclick = async () => { if (!(await this.confirm('Delete the section “' + (s.name || 'Section') + '”? You can bring it back from History.'))) return; this.send(doc.removeSection(s.id)); this.closePanel(); this.fullRender(); };
      });
    }
    async confirm(q) { return this.host.ask ? this.host.ask(q) : window.confirm(q); }
    async askText(t, v, ok) { return this.host.askText ? this.host.askText(t, v, ok) : window.prompt(t, v || ''); }

    /* ---------------- panels: one at a time, above the beat bar ---------------- */
    openPanel(kind, title, html, wire) {
      const p = this.el.querySelector('.sw-panel'); this.panel = { kind, title, html, wire, el: p }; p.hidden = false; p.dataset.kind = kind; p.innerHTML = '<div class="sw-ph"><b>' + esc(title) + '</b>' + btn('x', 'Close', 'close', { cls: 'sw-pc' }) + '</div><div class="sw-pb">' + html + '</div>'; p.querySelector('[data-a="close"]').onclick = () => this.closePanel(); if (wire) wire(p.querySelector('.sw-pb')); this.fit(); this.keepCaret();
    }
    repaintPanel() { const q = this.panel; if (!q) return; const keep = q.el.querySelector('.sw-pb').scrollTop; if (q.kind === 'review') return this.panelReview(true); if (q.kind === 'memos') return this.panelMemos(q.focus, true); if (q.kind === 'marks') return; q.el.querySelector('.sw-pb').scrollTop = keep; }
    closePanel() { const p = this.el && this.el.querySelector('.sw-panel'); if (p) { p.hidden = true; p.innerHTML = ''; } this.panel = null; this.keepSel = false; this.fit(); }

    /* ---------------- rhyme help ---------------- */
    panelRhymes() {
      const sel = this.sel; if (!sel) return; const w = (sel.text.match(/[A-Za-z‘’']+/) || [''])[0], r = rhymes(w), keepSel = { ...sel }; if (!w) return this.host.toast('Select a word first');
      const chips = (list, cls) => list.length ? '<div class="sw-chips2">' + list.map(x => '<button class="sw-chip w ' + (cls || '') + '" data-w="' + esc(x) + '">' + esc(x) + '</button>').join('') + '</div>' : '';
      this.keepSel = true;
      this.openPanel('rhymes', 'Rhymes for “' + w + '”', '<p class="sw-sub">' + (r.syl || 1) + ' syllable' + (r.syl === 1 ? '' : 's') + (r.guessed ? ' · not in the word list, matched by how it ends' : '') + '. Tap a word to swap it in.</p>'
        + (r.rhymes.length ? '<h4>Rhymes</h4>' + chips(r.rhymes) : '') + (r.ends && r.ends.length ? '<h4>Ends the same</h4>' + chips(r.ends) : '') + (r.near.length ? '<h4>Near rhymes</h4>' + chips(r.near, 'near') : '') + (!r.rhymes.length && !r.near.length && !(r.ends && r.ends.length) ? '<p class="sw-note">No rhymes found for that.</p>' : ''), el => {
          el.querySelectorAll('[data-w]').forEach(b => b.onclick = () => this.replaceWord(keepSel, w, b.dataset.w));
        });
    }
    replaceWord(sel, old, nw) {
      const a = this.areas.get(sel.k); if (!a) return; const cur = this.doc.text(sel.k), cps = Array.from(cur), seg = cps.slice(sel.s, sel.e).join(''), i = seg.indexOf(old); if (i < 0 || !(this.canEdit() || this.suggesting())) return this.host.toast('You can only view this sheet');
      const before = Array.from(seg.slice(0, i)).length, s = sel.s + before, e = s + Array.from(old).length, nv = cps.slice(0, s).join('') + nw + cps.slice(e).join('');
      if (this.suggesting()) this.makeSuggestion(sel.k, cur, nv); else { this.send(this.doc.setText(sel.k, nv)); a.ta.value = nv; } this.closePanel(); this.paintMirror(sel.k);
    }

    /* ---------------- comments and suggestions ---------------- */
    panelComment() {
      const sel = this.sel; if (!sel) return; const k = sel.k, doc = this.doc; let s = sel.s, e = sel.e; if (e <= s) { const [ls, le] = doc.lineRange(k, doc.lineAnchor(k, s)); s = ls; e = le; } if (e <= s) return this.host.toast('Select some text to comment on');
      const [a, b] = doc.rangeIds(k, s, e), q = Array.from(doc.text(k)).slice(s, e).join('').slice(0, 200); this.keepSel = true;
      this.openPanel('comment', 'Comment', '<blockquote class="sw-q">' + esc(q) + '</blockquote><textarea class="sw-in big" placeholder="Write a comment" aria-label="Comment" rows="3" maxlength="2000"></textarea><div class="sw-row"><button class="sw-btn" data-a="post">' + ic('check', 18) + ' Comment</button></div>', el => {
        const t = el.querySelector('textarea'); t.focus(); el.querySelector('[data-a="post"]').onclick = () => { const v = t.value.trim(); if (!v) return; this.send(doc.set('c:' + mid(), { k, a, b, q, tx: v })); this.closePanel(); this.paintMirror(k); this.host.toast('Comment added'); };
      });
    }
    threads() {
      const doc = this.doc, out = [], rep = new Map(); for (const [key, e] of doc.meta) { if (!e.v) continue; if (key.startsWith('p:')) { const [c, r] = key.slice(2).split('.'); (rep.get(c) || rep.set(c, []).get(c)).push({ id: r, ...e.v }); } }
      for (const [key, e] of doc.meta) if (key.startsWith('c:') && e.v) { const id = key.slice(2), res = doc.get('cr:' + id); out.push({ id, ...e.v, resolved: !!(res && res.r), replies: (rep.get(id) || []).sort((a, b) => a.at - b.at) }); }
      return out.sort((a, b) => a.at - b.at);
    }
    suggestions() { const doc = this.doc, out = []; for (const [key, e] of doc.meta) if (key.startsWith('g:') && e.v) { const id = key.slice(2), st = doc.get('gs:' + id); out.push({ id, ...e.v, status: st ? st.st : '', by2: st ? st.nm : '' }); } return out.sort((a, b) => a.at - b.at); }
    panelReview(keep) {
      this.commitDrafts(); const doc = this.doc, th = this.threads(), sg = this.suggestions().filter(s => !s.status), me = this.host.me.uid, own = this.role() === 'owner', canE = this.canEdit();
      const thread = c => '<div class="sw-th' + (c.resolved ? ' done' : '') + '" data-c="' + c.id + '"><button class="sw-thq" data-go="' + c.id + '">' + (c.q ? '“' + esc(c.q.slice(0, 80)) + '”' : 'Comment') + '</button><div class="sw-cm"><b>' + esc(c.nm) + '</b> <small>' + esc(ago(c.at)) + '</small><p>' + esc(c.tx) + '</p></div>'
        + c.replies.map(r => '<div class="sw-cm r"><b>' + esc(r.nm) + '</b> <small>' + esc(ago(r.at)) + '</small><p>' + esc(r.tx) + '</p>' + (r.by === me || own ? '<button class="sw-lnk" data-delr="' + c.id + '.' + r.id + '">Delete</button>' : '') + '</div>').join('')
        + (this.canComment() ? '<div class="sw-row"><input class="sw-in" data-rep="' + c.id + '" placeholder="Reply" aria-label="Reply" maxlength="2000"><button class="sw-ib sw-acc" data-reply="' + c.id + '" aria-label="Send reply">' + ic('check', 20) + '</button></div>' : '')
        + '<div class="sw-row">' + (this.canComment() ? '<button class="sw-lnk" data-res="' + c.id + '">' + (c.resolved ? 'Reopen' : 'Resolve') + '</button>' : '') + (c.by === me || own ? '<button class="sw-lnk bad" data-delc="' + c.id + '">Delete</button>' : '') + '</div></div>';
      const open = th.filter(c => !c.resolved), done = th.filter(c => c.resolved);
      const sug = s => '<div class="sw-sg" data-g="' + s.id + '"><div class="sw-cm"><b>' + esc(s.nm) + '</b> <small>suggests ' + esc(ago(s.at)) + '</small><p>' + (s.q ? '<s>' + esc(s.q.slice(0, 80)) + '</s> ' : '') + (s.ins ? '<ins>' + esc(s.ins.slice(0, 160)) + '</ins>' : (s.q ? '' : '')) + '</p></div>' + (canE ? '<div class="sw-row"><button class="sw-btn" data-acc="' + s.id + '">' + ic('check', 18) + ' Accept</button><button class="sw-btn ghost" data-rej="' + s.id + '">' + ic('x', 18) + ' Reject</button></div>' : (s.by === me ? '<div class="sw-row"><button class="sw-lnk bad" data-wd="' + s.id + '">Withdraw</button></div>' : '')) + '</div>';
      const html = '<h4>Suggestions <span class="sw-n">' + sg.length + '</span></h4>' + (sg.length ? sg.map(sug).join('') : '<p class="sw-note">None waiting. ' + (this.canEdit() ? 'Tap “Editing” at the top to suggest changes instead of making them.' : '') + '</p>') + '<h4>Comments <span class="sw-n">' + open.length + '</span></h4>' + (open.length ? open.map(thread).join('') : '<p class="sw-note">No comments yet. Select some text and tap Comment.</p>') + (done.length ? '<h4>Resolved <span class="sw-n">' + done.length + '</span></h4>' + done.map(thread).join('') : '');
      const wire = el => {
        el.querySelectorAll('[data-go]').forEach(b => b.onclick = () => { const c = th.find(x => x.id === b.dataset.go); if (c) { const a = this.areas.get(c.k); if (a) { const [s2, e2] = doc.rangeOf(c.k, c.a, c.b); this.closePanel(); a.ta.focus({ preventScroll: true }); a.ta.setSelectionRange(toU(a.ta.value, s2), toU(a.ta.value, e2)); a.el.scrollIntoView({ block: 'center' }); } } });
        el.querySelectorAll('[data-reply]').forEach(b => b.onclick = () => { const i = el.querySelector('[data-rep="' + b.dataset.reply + '"]'), v = i.value.trim(); if (!v) return; this.send(doc.set('p:' + b.dataset.reply + '.' + mid(), { tx: v })); this.panelReview(true); });
        el.querySelectorAll('[data-res]').forEach(b => b.onclick = () => { const c = th.find(x => x.id === b.dataset.res); this.send(doc.set('cr:' + b.dataset.res, { r: !c.resolved })); this.panelReview(true); for (const k of this.areas.keys()) this.paintMirror(k); });
        el.querySelectorAll('[data-delc]').forEach(b => b.onclick = async () => { if (await this.confirm('Delete this comment and its replies?')) { this.send(doc.set('c:' + b.dataset.delc, null)); this.panelReview(true); for (const k of this.areas.keys()) this.paintMirror(k); } });
        el.querySelectorAll('[data-delr]').forEach(b => b.onclick = () => { this.send(doc.set('p:' + b.dataset.delr, null)); this.panelReview(true); });
        el.querySelectorAll('[data-acc]').forEach(b => b.onclick = () => this.decide(b.dataset.acc, true)); el.querySelectorAll('[data-rej]').forEach(b => b.onclick = () => this.decide(b.dataset.rej, false));
        el.querySelectorAll('[data-wd]').forEach(b => b.onclick = () => { this.send(doc.set('g:' + b.dataset.wd, null)); this.panelReview(true); for (const k of this.areas.keys()) this.paintMirror(k); });
      };
      if (keep && this.panel && this.panel.kind === 'review') { const pb = this.panel.el.querySelector('.sw-pb'), top = pb.scrollTop; pb.innerHTML = html; wire(pb); pb.scrollTop = top; } else this.openPanel('review', 'Comments and suggestions', html, wire);
    }
    decide(gid, ok) { if (this.sync.accept(gid, ok)) this.host.toast(ok ? 'Accepted' : 'Rejected'); }

    /* ---------------- history and sharing ---------------- */
    async panelHistory() {
      const id = this.docMeta.id; this.openPanel('history', 'History', '<p class="sw-note">Loading…</p>'); let vs = [];
      try { vs = (await this.j('/v1/lyrics/' + id + '/versions')).versions; } catch (e) { this.panel.el.querySelector('.sw-pb').innerHTML = '<p class="sw-note">' + esc(e.message) + '</p>'; return; }
      const html = (this.canEdit() ? '<div class="sw-row"><button class="sw-btn" data-a="save">' + ic('check', 18) + ' Save this version</button></div>' : '') + '<p class="sw-sub">Every change is kept. Named versions are never removed.</p>' + (vs.length ? vs.map(v => '<button class="sw-ver" data-v="' + v.id + '"><span class="sw-vi">' + ic(v.auto ? 'clock' : 'tag', 20) + '</span><span><b>' + esc(v.name || (v.auto ? 'Autosaved' : 'Saved version')) + '</b><small>' + esc(ago(v.at)) + (v.by ? ' · ' + esc(v.by) : '') + '</small></span>' + ic('right', 18) + '</button>').join('') : '<p class="sw-note">Nothing saved yet. Versions appear as you write.</p>');
      const pb = this.panel.el.querySelector('.sw-pb'); pb.innerHTML = html;
      const sv = pb.querySelector('[data-a="save"]'); if (sv) sv.onclick = async () => { const n = await this.askText('Name this version', '', 'Save'); if (n == null) return; try { await this.j('/v1/lyrics/' + id + '/versions', { name: n || 'Saved version' }); this.host.toast('Version saved'); this.panelHistory(); } catch (e) { this.host.toast(e.message); } };
      pb.querySelectorAll('[data-v]').forEach(b => b.onclick = () => this.panelVersion(b.dataset.v, vs.find(v => v.id === b.dataset.v)));
    }
    async panelVersion(vid, meta) {
      const id = this.docMeta.id; let v; try { v = await this.j('/v1/lyrics/' + id + '/versions/' + vid); } catch (e) { return this.host.toast(e.message); }
      const sn = v.snap || { secs: [] }, body = sn.secs.map(s => '<h4>' + esc(s.name || 'Section') + '</h4><pre class="sw-pre">' + esc(s.text || ' ') + '</pre>').join('') + (sn.notes ? '<h4>Notes</h4><pre class="sw-pre">' + esc(sn.notes) + '</pre>' : '');
      this.openPanel('version', v.name || (v.auto ? 'Autosaved version' : 'Saved version'), '<p class="sw-sub">' + esc(ago(v.at)) + (v.by ? ' · ' + esc(v.by) : '') + '</p>' + (this.canEdit() ? '<div class="sw-row"><button class="sw-btn" data-a="restore">' + ic('history', 18) + ' Restore this version</button><button class="sw-btn ghost" data-a="name">' + ic('tag', 18) + ' Name…</button></div>' : '') + body + '<div class="sw-row"><button class="sw-lnk" data-a="back">Back to History</button></div>', el => {
        el.querySelector('[data-a="back"]').onclick = () => this.panelHistory(); const r = el.querySelector('[data-a="restore"]');
        if (r) r.onclick = async () => { if (!(await this.confirm('Restore this version? What is written now is saved first, so you can come back to it.'))) return; try { await this.j('/v1/lyrics/' + id + '/versions/' + vid + '/restore', {}); this.host.toast('Restored'); this.closePanel(); } catch (e) { this.host.toast(e.message); } };
        const nm = el.querySelector('[data-a="name"]'); if (nm) nm.onclick = async () => { const n = await this.askText('Name this version', v.name || '', 'Save'); if (n == null) return; try { await this.j('/v1/lyrics/' + id + '/versions/' + vid + '/name', { name: n }); this.panelHistory(); } catch (e) { this.host.toast(e.message); } };
      });
    }
    async panelShare() {
      const id = this.docMeta.id, own = this.role() === 'owner'; this.openPanel('share', 'Share', '<p class="sw-note">Loading…</p>'); let sh = { shares: [], linkRole: this.docMeta.linkRole || '' };
      if (own) { try { sh = await this.j('/v1/lyrics/' + id + '/shares'); } catch (e) { this.panel.el.querySelector('.sw-pb').innerHTML = '<p class="sw-note">' + esc(e.message) + '</p>'; return; } }
      const roleSel = (cur, attr) => '<select class="sw-sel2" ' + attr + ' aria-label="Access">' + [['view', 'Can view'], ['comment', 'Can comment'], ['edit', 'Can edit']].map(r => '<option value="' + r[0] + '"' + (r[0] === cur ? ' selected' : '') + '>' + r[1] + '</option>').join('') + '</select>';
      const html = own ? '<h4>Add a person</h4><div class="sw-row"><input class="sw-in" data-who placeholder="@username" autocapitalize="none" aria-label="Username to share with" maxlength="30">' + roleSel('edit', 'data-newrole') + '</div><div class="sw-row"><button class="sw-btn" data-a="add">' + ic('plus', 18) + ' Share</button><span class="sw-msg" data-msg></span></div>'
        + '<h4>People with access</h4>' + (sh.shares.length ? sh.shares.map(s => '<div class="sw-prow"><span class="sw-av" style="--c:#667">' + esc(initials(s.handle || s.name)) + '</span><b>' + (s.handle ? '@' + esc(s.handle) : esc(s.name || 'Someone')) + '</b>' + roleSel(s.role, 'data-uid="' + esc(s.uid) + '"') + '<button class="sw-ib" data-rm="' + esc(s.uid) + '" aria-label="Remove access">' + ic('x', 20) + '</button></div>').join('') : '<p class="sw-note">Only you, so far.</p>')
        + '<h4>Anyone with the link</h4><div class="sw-row"><select class="sw-sel2" data-link aria-label="Link access">' + [['', 'Off'], ['view', 'Can view'], ['comment', 'Can comment'], ['edit', 'Can edit']].map(r => '<option value="' + r[0] + '"' + (r[0] === (sh.linkRole || '') ? ' selected' : '') + '>' + r[1] + '</option>').join('') + '</select><button class="sw-btn ghost" data-a="copy">' + ic('link', 18) + ' Copy link</button></div><p class="sw-sub">People need to be signed in to Compass Music Player.</p>'
        : '<p class="sw-sub">This sheet is shared with you. You have <b>' + esc((ROLE_NAME[this.role()] || '').toLowerCase()) + '</b> access.</p><div class="sw-row"><button class="sw-btn ghost" data-a="report">' + ic('flag', 18) + ' Report this sheet</button></div>';
      const pb = this.panel.el.querySelector('.sw-pb'); pb.innerHTML = html; const msg = t => { const m = pb.querySelector('[data-msg]'); if (m) m.textContent = t || ''; };
      const add = pb.querySelector('[data-a="add"]'); if (add) add.onclick = async () => { const who = pb.querySelector('[data-who]').value.trim(); if (!who) return; try { await this.j('/v1/lyrics/' + id + '/shares', { who, role: pb.querySelector('[data-newrole]').value }); this.panelShare(); } catch (e) { msg(e.message); } };
      pb.querySelectorAll('[data-uid]').forEach(s => s.onchange = async () => { try { const u = await this.j('/v1/lyrics/' + id + '/shares'); const h = u.shares.find(x => x.uid === s.dataset.uid); await this.j('/v1/lyrics/' + id + '/shares', { who: '@' + h.handle, role: s.value }); this.host.toast('Updated'); } catch (e) { this.host.toast(e.message); } });
      pb.querySelectorAll('[data-rm]').forEach(b => b.onclick = async () => { try { await this.j('/v1/lyrics/' + id + '/shares/remove', { uid: b.dataset.rm }); this.panelShare(); } catch (e) { this.host.toast(e.message); } });
      const ln = pb.querySelector('[data-link]'); if (ln) ln.onchange = async () => { try { await this.j('/v1/lyrics/' + id + '/link', { role: ln.value }); this.docMeta.linkRole = ln.value; this.host.toast(ln.value ? 'Anyone with the link: ' + (ROLE_NAME[ln.value] || '').toLowerCase() : 'Link turned off'); } catch (e) { this.host.toast(e.message); ln.value = this.docMeta.linkRole || ''; } };
      const cp = pb.querySelector('[data-a="copy"]'); if (cp) cp.onclick = async () => { const u = this.host.shareLink ? this.host.shareLink(id) : location.origin + '/app#/lyrics/' + id; try { await navigator.clipboard.writeText(u); this.host.toast('Link copied'); } catch (e) { this.askText('Copy this link', u, 'Done'); } };
      const rp = pb.querySelector('[data-a="report"]'); if (rp) rp.onclick = async () => { const why = await this.askText('What is wrong with this sheet?', '', 'Report'); if (why == null) return; try { await this.j('/v1/lyrics/' + id + '/report', { reason: why }); this.host.toast('Reported. Thank you.'); this.closePanel(); } catch (e) { this.host.toast(e.message); } };
    }

    /* ---------------- the menu, notes and the song's details ---------------- */
    panelMenu() {
      const own = this.role() === 'owner', rows = [['notes', 'Notes, scratch pad and song details', 'notes'], ['history', 'History and versions', 'history'], ['share', own ? 'Share' : 'Access and reporting', 'share'], ['mic', 'Voice memos', 'memos'], ['dl', 'Export as text', 'export'], ['hash', (this.prefs.syl ? 'Hide' : 'Show') + ' syllable counts', 'syl'], ['rhyme', (this.prefs.rhyme ? 'Hide' : 'Show') + ' the Rhymes button', 'rh']];
      if (own) rows.push(['trash', 'Delete this sheet', 'del']);
      this.openPanel('menu', 'More', '<div class="sw-menu">' + rows.map(r => '<button class="sw-mrow' + (r[2] === 'del' ? ' bad' : '') + '" data-m="' + r[2] + '">' + ic(r[0], 22) + '<span>' + r[1] + '</span></button>').join('') + '</div>', el => {
        el.querySelectorAll('[data-m]').forEach(b => b.onclick = async () => { const m = b.dataset.m; if (m === 'notes') this.panelNotes(); else if (m === 'history') this.panelHistory(); else if (m === 'share') this.panelShare(); else if (m === 'memos') this.panelMemos();
          else if (m === 'export') { const t = this.doc.plain() + '\n'; if (this.host.saveText) this.host.saveText((this.docMeta.title || 'lyrics') + '.txt', t); else { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([t], { type: 'text/plain' })); a.download = (this.docMeta.title || 'lyrics') + '.txt'; document.body.appendChild(a); a.click(); a.remove(); } this.closePanel(); }
          else if (m === 'syl') { this.prefs.syl = !this.prefs.syl; LS.set('sw:prefs', this.prefs); this.closePanel(); for (const k of this.areas.keys()) this.paintMirror(k); } else if (m === 'rh') { this.prefs.rhyme = !this.prefs.rhyme; LS.set('sw:prefs', this.prefs); this.closePanel(); this.paintSelBar(); }
          else if (m === 'del') { if (!(await this.confirm('Delete this lyric sheet for good? Everyone it is shared with loses it too.'))) return; try { await this.j('/v1/lyrics/' + this.docMeta.id, undefined, 'DELETE'); LS.set('sw:doc:' + this.docMeta.id, null); this.host.toast('Deleted'); this.showList(); } catch (e) { this.host.toast(e.message); } } });
      });
    }
    panelNotes() {
      const doc = this.doc, info = doc.get('info') || {}, can = this.canEdit(); let tab = 'notes';
      const html = () => '<div class="sw-tabs">' + [['notes', 'Notes'], ['scratch', 'Scratch pad'], ['info', 'Song']].map(t => '<button class="sw-tab' + (tab === t[0] ? ' on' : '') + '" data-t="' + t[0] + '">' + t[1] + '</button>').join('') + '</div>'
        + (tab === 'info' ? '<label class="sw-fl">Mood<input class="sw-in" data-i="mood" maxlength="60" value="' + esc(info.mood || '') + '"' + (can ? '' : ' readonly') + '></label><label class="sw-fl">Theme<input class="sw-in" data-i="theme" maxlength="120" value="' + esc(info.theme || '') + '"' + (can ? '' : ' readonly') + '></label><div class="sw-row"><label class="sw-fl">Tempo (BPM)<input class="sw-in" data-i="bpm" type="number" min="40" max="240" value="' + esc(info.bpm || '') + '"' + (can ? '' : ' readonly') + '></label><label class="sw-fl">Key<input class="sw-in" data-i="key" maxlength="12" value="' + esc(info.key || '') + '"' + (can ? '' : ' readonly') + '></label></div>'
          : '<textarea class="sw-in big" data-note="' + tab + '" rows="8" placeholder="' + (tab === 'notes' ? 'What is this song about? References, ideas, things to fix.' : 'Loose lines, words you like, things you are not sure about yet.') + '"' + (can ? '' : ' readonly') + '></textarea>');
      const paint = () => { this.openPanel('notes', 'Notes', html(), wire); }; const wire = el => {
        el.querySelectorAll('[data-t]').forEach(b => b.onclick = () => { tab = b.dataset.t; paint(); });
        const ta = el.querySelector('[data-note]'); if (ta) { ta.value = doc.text(tab); ta.addEventListener('input', () => { if (!can) return; this.send(doc.setText(tab, ta.value)); }); }
        el.querySelectorAll('[data-i]').forEach(i => i.onchange = () => { if (!can) return; const cur = { ...(doc.get('info') || {}) }; cur[i.dataset.i] = i.type === 'number' ? +i.value || 0 : i.value; this.send(doc.set('info', cur)); this.paintBar(); });
      }; paint();
    }

    /* ---------------- voice memos ---------------- */
    memos() { const out = []; for (const [key, e] of this.doc.meta) if (key.startsWith('m:') && e.v) out.push({ id: key.slice(2), ...e.v }); return out.sort((a, b) => a.at - b.at); }
    panelMemos(focus, keep) {
      const doc = this.doc, ms = this.memos(), can = this.canEdit(), map = {}; for (const m of ms) { const lk = m.k + '|' + m.a; (map[lk] = map[lk] || []).push(m); }
      const html = ms.length ? Object.values(map).map(list => { const m0 = list[0], map2 = this.lineIndexMap(m0.k), li = map2.get(m0.a || ''), lines = doc.text(m0.k).split('\n'), t = (li != null && lines[li] || '').trim(); return '<div class="sw-mg"><div class="sw-mgt">' + ic('mic', 16) + '<span>' + esc(t || 'A line') + '</span></div>' + list.map(m => '<div class="sw-memo' + (m.id === focus ? ' hot' : '') + '" data-mid="' + m.id + '"><button class="sw-ib sw-acc" data-play="' + m.id + '" aria-label="Play ' + esc(m.nm || 'take') + '">' + ic('play', 20, true) + '</button><span><b>' + esc(m.nm || 'Take ' + m.ver) + '</b><small>' + fmt(m.dur) + ' · ' + esc(ago(m.at)) + '</small></span>' + (can ? '<button class="sw-ib" data-del="' + m.id + '" aria-label="Delete this take">' + ic('trash', 20) + '</button>' : '') + '</div>').join('') + '</div>'; }).join('') : '<p class="sw-note">No voice memos yet. Put the caret on a line, then hold the microphone button to record a hum or a flow over the beat. Each new recording on the same line is another take.</p>';
      const wire = el => {
        el.querySelectorAll('[data-play]').forEach(b => b.onclick = () => this.playMemo(b.dataset.play, b));
        el.querySelectorAll('[data-del]').forEach(b => b.onclick = async () => { if (!(await this.confirm('Delete this take?'))) return; try { await this.host.fetch('/v1/lyrics/' + this.docMeta.id + '/memo/' + b.dataset.del + '/delete', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' }); } catch (e) { } this.send(doc.set('m:' + b.dataset.del, null)); this.panelMemos(null, true); for (const k of this.areas.keys()) this.paintMirror(k); });
      };
      if (keep && this.panel && this.panel.kind === 'memos') { const pb = this.panel.el.querySelector('.sw-pb'); pb.innerHTML = html; wire(pb); } else { this.openPanel('memos', 'Voice memos', html, wire); } this.panel.focus = focus;
    }
    async playMemo(id, btnEl) {
      if (this.host.noRecord) return this.host.toast('Play voice memos in the phone and web app for now');
      try { if (this._mp) { this._mp.pause(); this._mp = null; } const r = await this.host.fetch('/v1/lyrics/' + this.docMeta.id + '/memo/' + id); if (!r.ok) throw new Error('Could not load that memo'); const u = URL.createObjectURL(await r.blob()), a = this._mp = new Audio(u); a.onended = () => URL.revokeObjectURL(u); await a.play(); } catch (e) { this.host.toast(e.message || 'Could not play that memo'); }
    }
    async record(down) {
      const bt = this.el.querySelector('[data-a="rec"]'); if (!this.canEdit()) return this.host.toast('You can only view this sheet');
      if (!down) { this._recStop = true; if (this._rec && this._rec.state === 'recording') this._rec.stop(); return; }
      this._recStop = false; if (!this.curKey || !this.areas.has(this.curKey)) return this.host.toast('Tap a line first, then hold to record');
      const doc = this.doc, k = this.curKey, a = this.areas.get(k), caret = toCP(a.ta.value, a.ta.selectionStart), anchor = doc.lineAnchor(k, caret);
      let stream; try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); } catch (e) { return this.host.toast('Allow the microphone to record memos'); }
      if (this._recStop) { stream.getTracks().forEach(t => t.stop()); return; }
      const type = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg'].find(t => window.MediaRecorder && MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(t)) || ''; const rec = this._rec = new MediaRecorder(stream, type ? { mimeType: type } : undefined), chunks = [], t0 = Date.now();
      bt.classList.add('rec'); if (navigator.vibrate) navigator.vibrate(10); const tick = setInterval(() => { if (Date.now() - t0 > 60000) rec.stop(); }, 500);
      rec.ondataavailable = e => { if (e.data && e.data.size) chunks.push(e.data); };
      rec.onstop = async () => { clearInterval(tick); stream.getTracks().forEach(t => t.stop()); bt.classList.remove('rec'); const blob = new Blob(chunks, { type: rec.mimeType || type || 'audio/webm' }), dur = (Date.now() - t0) / 1000; if (dur < 0.4 || !blob.size) return this.host.toast('Hold the button while you hum or sing');
        const existing = this.memos().filter(m => m.k === k && (m.a || '') === (anchor || '')), ver = existing.length + 1, parent = existing.length ? (existing[0].of || existing[0].id) : '', id = mid();
        try { const r = await this.host.fetch('/v1/lyrics/' + this.docMeta.id + '/memo/' + id, { method: 'PUT', headers: { 'content-type': blob.type.split(';')[0] }, body: blob }); const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || 'Could not save the memo');
          this.send(this.doc.set('m:' + id, { k, a: anchor, dur: Math.round(dur * 10) / 10, size: blob.size, type: blob.type.split(';')[0], nm: 'Take ' + ver, ver, of: parent })); this.host.toast('Take ' + ver + ' saved to this line'); this.paintMirror(k); } catch (e) { this.host.toast(e.message); } };
      rec.start();
    }

    /* ---------------- the beat bar ---------------- */
    paintBar(light) {
      const bar = this.el && this.el.querySelector('.sw-bar'); if (!bar) return; const b = this.beat, a = b.audio, playing = a && !a.paused;
      if (light && bar.dataset.built) { const t = bar.querySelector('[data-a="mark"]'); return; }
      bar.dataset.built = '1';
      bar.innerHTML = '<div class="sw-beat"><button class="sw-beatname" data-a="pick" aria-label="Choose a beat">' + ic('piano', 20) + '<span>' + esc(b.item ? b.item.title : 'Pick a beat to write to') + '</span></button><span class="sw-time" data-time>0:00</span></div>'
        + '<input class="sw-seek" type="range" min="0" max="1000" value="0" step="1" aria-label="Position in the beat"' + (a ? '' : ' disabled') + '>'
        + '<div class="sw-ctl">' + btn(playing ? 'pause' : 'play', playing ? 'Pause the beat' : 'Play the beat', 'play', { cls: 'sw-playb', fill: true, sz: 24 }) + btn('loop', 'Loop this section', 'loop', { cls: 'sw-tog' + (b.loopOn ? ' on' : ''), text: 'Loop' }) + btn('metro', 'Count-in', 'count', { cls: 'sw-tog' + (b.countIn ? ' on' : ''), text: 'Count-in' }) + btn('clock', 'Mark this line at the current time', 'mark', { text: 'Mark' }) + (this.host.noRecord ? btn('mic', 'Voice memos', 'memos', { text: 'Memos' }) : '<button class="sw-ib sw-recb" data-a="rec" aria-label="Hold to record a voice memo on this line">' + ic('mic', 24) + '<span>Hold</span></button>') + '</div>';
      bar.querySelector('[data-a="pick"]').onclick = () => this.panelBeat(); bar.querySelector('[data-a="play"]').onclick = () => this.togglePlay(); bar.querySelector('[data-a="loop"]').onclick = () => this.loopSection(this.curSecId()); bar.querySelector('[data-a="count"]').onclick = () => { b.countIn = !b.countIn; this.paintBar(); this.host.toast(b.countIn ? 'Count-in on: four clicks before the beat starts' : 'Count-in off'); };
      bar.querySelector('[data-a="mark"]').onclick = () => this.markLine(); const mm = bar.querySelector('[data-a="memos"]'); if (mm) mm.onclick = () => this.panelMemos(); const rec = bar.querySelector('[data-a="rec"]'); if (rec) { rec.onpointerdown = e => { e.preventDefault(); try { rec.setPointerCapture(e.pointerId); } catch (x) { } this.record(true); }; ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(ev => rec.addEventListener(ev, () => this.record(false))); rec.oncontextmenu = e => e.preventDefault(); }
      const sk = bar.querySelector('.sw-seek'); sk.oninput = () => { if (b.audio && b.audio.duration) b.audio.currentTime = sk.value / 1000 * b.audio.duration; };
    }
    panelBeat() {
      const lib = (this.host.library && this.host.library()) || []; const draw = q => lib.filter(x => !q || (x.title + ' ' + (x.artist || '')).toLowerCase().includes(q)).slice(0, 80);
      const list = q => draw(q).map((x, i) => '<button class="sw-ver" data-b="' + esc(x.id) + '"><span class="sw-vi">' + ic(x.inst ? 'piano' : 'note', 20) + '</span><span><b>' + esc(x.title) + '</b><small>' + (x.inst ? 'Instrumental' : 'Song') + (x.artist ? ' · ' + esc(x.artist) : '') + '</small></span>' + ic('play', 16, true) + '</button>').join('') || '<p class="sw-note">Nothing found. Add instrumentals or songs to your library to write over them.</p>';
      this.openPanel('beat', 'Pick a beat', '<input class="sw-in" type="search" placeholder="Search instrumentals and songs" aria-label="Search the library"><div class="sw-bl">' + list('') + '</div>' + (this.host.pickFile ? '<div class="sw-row"><button class="sw-btn ghost" data-a="file">' + ic('plus', 18) + ' Use a file</button></div>' : ''), el => {
        const bl = el.querySelector('.sw-bl'), wire = () => bl.querySelectorAll('[data-b]').forEach(b => b.onclick = () => { const it = lib.find(x => String(x.id) === b.dataset.b); this.setBeat(it); this.closePanel(); });
        wire(); el.querySelector('input').oninput = e => { bl.innerHTML = list(e.target.value.toLowerCase()); wire(); }; const f = el.querySelector('[data-a="file"]'); if (f) f.onclick = async () => { const it = await this.host.pickFile(); if (it) { this.setBeat(it); this.closePanel(); } };
      });
    }
    async setBeat(it) {
      if (!it) return; this.stopBeat(); const b = this.beat; b.item = it; this.paintBar(); try { const url = it.url || await this.host.beatUrl(it); if (!url) throw new Error('That one is not available right now'); const a = b.audio = new Audio(); a.preload = 'auto'; a.src = url; a.loop = false;
        a.addEventListener('timeupdate', () => this.beatTick()); a.addEventListener('ended', () => { if (b.loopOn) { a.currentTime = b.loop ? b.loop[0] : 0; a.play(); } else this.paintBar(); }); a.addEventListener('pause', () => this.paintPlay()); a.addEventListener('play', () => this.paintPlay()); a.addEventListener('loadedmetadata', () => this.beatTick()); this.paintBar(); this.host.toast('Beat ready: ' + it.title); } catch (e) { b.audio = null; this.host.toast(e.message || 'Could not load that beat'); this.paintBar(); }
    }
    stopBeat() { const b = this.beat; if (b.audio) { try { b.audio.pause(); } catch (e) { } b.audio.removeAttribute('src'); } b.audio = null; clearTimeout(b.ci); }
    paintPlay() { const bt = this.el && this.el.querySelector('.sw-playb'); if (!bt) return; const playing = this.beat.audio && !this.beat.audio.paused; bt.innerHTML = ic(playing ? 'pause' : 'play', 24, true); bt.setAttribute('aria-label', playing ? 'Pause the beat' : 'Play the beat'); }
    beatTick() {
      const b = this.beat, a = b.audio; if (!a || !this.el) return; const t = this.el.querySelector('[data-time]'), s = this.el.querySelector('.sw-seek'); if (t) t.textContent = fmt(a.currentTime) + (a.duration ? ' / ' + fmt(a.duration) : ''); if (s && a.duration && document.activeElement !== s) s.value = Math.round(a.currentTime / a.duration * 1000);
      if (b.loopOn && b.loop && a.currentTime >= b.loop[1]) a.currentTime = b.loop[0];
    }
    async togglePlay() {
      const b = this.beat, a = b.audio; if (!a) return this.panelBeat(); if (!a.paused) { a.pause(); clearTimeout(b.ci); return; }
      if (this.host.pauseMain) this.host.pauseMain(); if (b.countIn && a.currentTime < 0.2) await this.countIn(); try { await a.play(); } catch (e) { this.host.toast('Tap again to start the beat'); }
    }
    async countIn() { // four clicks at the song's tempo
      const info = this.doc.get('info') || {}, bpm = Math.max(40, Math.min(240, +info.bpm || 90)), ms = 60000 / bpm; try { const C = window.AudioContext || window.webkitAudioContext, ctx = new C(); for (let i = 0; i < 4; i++) { const o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.value = i === 0 ? 1200 : 800; g.gain.value = .25; o.connect(g); g.connect(ctx.destination); o.start(ctx.currentTime + i * ms / 1000); o.stop(ctx.currentTime + i * ms / 1000 + .06); } this.host.toast('1 · 2 · 3 · 4'); await new Promise(r => { this.beat.ci = setTimeout(r, ms * 4); }); setTimeout(() => ctx.close && ctx.close(), 400); } catch (e) { }
    }
    marks() { const out = []; for (const [key, e] of this.doc.meta) if (key.startsWith('ln:') && e.v) out.push({ id: key.slice(3), ...e.v }); return out; }
    markLine() {
      const b = this.beat; if (!this.canEdit()) return this.host.toast('You can only view this sheet'); if (!b.audio) { this.host.toast('Pick a beat, play it, then tap Mark on each line as it starts'); return this.panelBeat(); }
      const k = this.curKey; if (!k || !this.areas.has(k)) return this.host.toast('Tap a line first'); const a = this.areas.get(k), doc = this.doc, caret = toCP(a.ta.value, a.ta.selectionStart), anchor = doc.lineAnchor(k, caret), cur = this.marks().find(m => m.k === k && (m.a || '') === (anchor || '')), t = b.audio.currentTime;
      this.send(doc.set('ln:' + (cur ? cur.id : mid()), { k, a: anchor, t, n: '' })); this.host.toast('Marked ' + fmt(t)); this.paintMirror(k);
    }
    panelMark(id) {
      const m = this.doc.get('ln:' + id); if (!m) return; const b = this.beat;
      this.openPanel('marks', 'Marked at ' + fmt(m.t), '<div class="sw-menu"><button class="sw-mrow" data-m="go">' + ic('play', 22, true) + '<span>Play from here</span></button>' + (this.canEdit() ? '<button class="sw-mrow" data-m="re">' + ic('clock', 22) + '<span>Mark again at the beat’s current time</span></button><button class="sw-mrow bad" data-m="rm">' + ic('trash', 22) + '<span>Remove this mark</span></button>' : '') + '</div>', el => {
        el.querySelector('[data-m="go"]').onclick = () => { if (!b.audio) { this.closePanel(); return this.panelBeat(); } b.audio.currentTime = m.t; b.audio.play(); this.closePanel(); };
        const re = el.querySelector('[data-m="re"]'); if (re) re.onclick = () => { if (!b.audio) return this.host.toast('Pick a beat first'); this.send(this.doc.set('ln:' + id, { ...m, t: b.audio.currentTime })); this.closePanel(); this.paintMirror(m.k); };
        const rm = el.querySelector('[data-m="rm"]'); if (rm) rm.onclick = () => { this.send(this.doc.set('ln:' + id, null)); this.closePanel(); this.paintMirror(m.k); };
      });
    }
    loopSection(secId) {
      const b = this.beat, secs = this.doc.sections(); if (!b.audio) { this.host.toast('Pick a beat first'); return this.panelBeat(); } if (b.loopOn) { b.loopOn = false; b.loop = null; this.paintBar(); return this.host.toast('Loop off'); }
      if (!secId) { b.loopOn = true; b.loop = null; this.paintBar(); return this.host.toast('Looping the whole beat. Tap a section first to loop just that part.'); }
      const marks = this.marks(), mine = marks.filter(m => m.k === 's:' + secId).map(m => m.t); if (!mine.length) { this.host.toast('Tap a line in this section and press Mark while the beat plays, so I know where the section starts'); return; }
      const i = secs.findIndex(s => s.id === secId), start = Math.min(...mine); let end = b.audio.duration || start + 30; for (const s of secs.slice(i + 1)) { const t = marks.filter(m => m.k === 's:' + s.id).map(x => x.t); if (t.length) { end = Math.min(...t); break; } }
      b.loopOn = true; b.loop = [start, Math.max(start + 1, end)]; b.audio.currentTime = start; this.paintBar(); this.host.toast('Looping ' + fmt(start) + ' to ' + fmt(b.loop[1]));
    }

    /* ---------------- the keyboard: the writing screen is exactly the part of the screen that is left ---------------- */
    watchViewport() { const vv = window.visualViewport; if (!vv || this._vv) return this.fit(); this._vv = () => this.fit(); vv.addEventListener('resize', this._vv); vv.addEventListener('scroll', this._vv); this.fit(); }
    fit() {
      const el = this.el; if (!el) return; const vv = window.visualViewport; if (vv && !this.host.embedded) { el.style.top = Math.max(0, vv.offsetTop) + 'px'; el.style.height = vv.height + 'px'; el.style.bottom = 'auto'; el.dataset.kb = Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop)); }
      const bar = el.querySelector('.sw-bar'), sel = el.querySelector('.sw-sel'), pan = el.querySelector('.sw-panel'); if (bar) el.style.setProperty('--sw-bar', bar.offsetHeight + 'px'); this.keepCaret();
    }
  }
  window.CompassWriter = { mount: (root, host) => new Writer(root, host), version: 1 };
})();
