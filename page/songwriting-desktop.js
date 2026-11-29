/* Compass Songwriting in the desktop app: the Songwriting sidebar page, the feather key beside each track's ⋯, the Track Menu row and the Content Drawer's Lyrics area.
   The writing screen itself is page/songwriting.js (shared with the phone and web app); this file is only the glue to this page. Live editing uses the same server,
   by HTTP polling (the page reaches the server through the sign-in bridge, which has no WebSockets). A plain script put into the page by desktop/make-page.js. */
var SWD = { w: null, docs: [], has: new Set(), at: 0, busy: false, open: null, pending: '', last: '', dq: '', dfolder: '' };
function swdSig() { return typeof UI !== 'undefined' && !!(UI.acct && UI.acct.signedIn); }
function swdErrStatus(m) { m = String(m || ''); return /taken down/i.test(m) ? 410 : /No such|not available|Gone/i.test(m) ? 404 : /Sign in/i.test(m) ? 401 : /Only|can only|not allowed|refused/i.test(m) ? 403 : 400; }
function swdHost() {
  if (SWD.host) return SWD.host;
  return SWD.host = {
    transport: 'http', embedded: true, noRecord: true,
    get me() { const a = (typeof UI !== 'undefined' && UI.acct) || {}; return { uid: a.uid || '', name: a.name || '' }; },
    fetch: async (path, init) => {
      init = init || {}; if (init.body && typeof init.body !== 'string') return { ok: false, status: 400, json: async () => ({ error: 'Voice memos are recorded in the phone and web app for now' }), text: async () => '', blob: async () => { throw new Error('No'); } };
      let body = init.body; try { body = body ? JSON.parse(body) : undefined; } catch (e) { }
      const r = await srvJson(init.method || 'GET', path, body), ok = !!(r && r.ok), d = ok ? r.data : null;
      return { ok, status: ok ? 200 : swdErrStatus(r && r.error), json: async () => ok ? d : { error: (r && r.error) || 'Could not reach the server' }, text: async () => ok ? (typeof d === 'string' ? d : JSON.stringify(d)) : '', blob: async () => { throw new Error('Not available here'); } };
    },
    toast: t => toast(t),
    library: () => { const inst = new Set((S.cols || []).flatMap(c => typeof instIds === 'function' ? instIds(c) : [])); const L = (S.tracks || []).map(t => ({ id: t.id, title: dispTitle(t), artist: dispArtist(t), inst: inst.has(t.id), url: (() => { try { return verSrc(t); } catch (e) { return ''; } })() })).filter(x => x.url); return [...L.filter(x => x.inst), ...L.filter(x => !x.inst)]; },
    beatUrl: async it => it.url || '',
    pauseMain: () => { try { if (S.playing && typeof togglePlay === 'function') togglePlay(); } catch (e) { } },
    askText: (t, v, ok) => (typeof askText === 'function' ? askText(t, v || '', 120) : Promise.resolve(window.prompt(t, v || ''))),
    ask: q => Promise.resolve(window.confirm(q)),
    shareLink: id => 'https://compass-tokens.sxteenways.workers.dev/app#/lyrics/' + id,
    onBack: () => { if (SWD.w) SWD.w.showList(); }
  };
}
function swdLeave() { if (SWD.w) { SWD.last = SWD.w.mode === 'edit' && SWD.w.docMeta ? SWD.w.docMeta.id : ''; try { SWD.w.destroy(); } catch (e) { } SWD.w = null; } }
/* the Songwriting page */
function renderSongwriting(m) {
  if (!swdSig()) { SWD.w = null; m.innerHTML = '<div class="soc-empty">' + ico('feather', 34) + '<h3>Sign in to write lyrics</h3><p>Songwriting keeps your lyrics in your Compass account, so you can write on any device and with other people.</p></div>'; return; }
  if (SWD.w && m.querySelector('.sw-wrap') && !SWD.open && !SWD.pending) return; /* already showing: a refresh must not close the sheet you are writing */
  if (!window.CompassWriter) { m.innerHTML = '<p class="faint pad">Songwriting is part of the installed app. Open it there.</p>'; return; }
  swdLeave(); m.innerHTML = '<div class="sw-wrap sw-embedded"></div>'; const w = SWD.w = window.CompassWriter.mount(m.querySelector('.sw-wrap'), swdHost());
  if (SWD.open) { const o = SWD.open; SWD.open = null; w.openForSong(o); } else if (SWD.pending) { const id = SWD.pending; SWD.pending = ''; w.openDoc(id); } else if (SWD.last) { const id = SWD.last; SWD.last = ''; w.openDoc(id); } else w.showList();
}
/* which songs have lyrics (the feather key is lit for them) */
function swdHas(id) { return SWD.has.has(id); }
async function swdTouch(force) {
  if (!swdSig() || SWD.busy || (!force && Date.now() - SWD.at < 60000)) return; SWD.busy = true;
  try { const r = await srvJson('GET', '/v1/lyrics'); if (r && r.ok) { SWD.docs = r.data.docs || []; SWD.has = new Set(SWD.docs.filter(d => d.song && d.preview).map(d => d.song)); SWD.at = Date.now(); swdPaintKeys(); } } catch (e) { } SWD.busy = false;
}
function swdPaintKeys() { document.querySelectorAll('.lyrk[data-id]').forEach(b => { const on = swdHas(b.dataset.id); b.classList.toggle('on', on); b.setAttribute('aria-label', (on ? 'Open the lyrics of ' : 'Write lyrics for ') + (b.dataset.t || 'this song')); b.title = on ? 'Open its lyrics' : 'Write lyrics'; }); }
function swdKey(t) { setTimeout(swdTouch, 0); const on = swdHas(t.id); return '<button class="ico lyrk' + (on ? ' on' : '') + '" data-act="sw-lyrics" data-id="' + esc(t.id) + '" data-t="' + esc(t.title) + '" aria-label="' + (on ? 'Open the lyrics of ' : 'Write lyrics for ') + esc(t.title) + '" title="' + (on ? 'Open its lyrics' : 'Write lyrics') + '">' + ico('feather', 18) + '</button>'; }
function swdOpenFor(id) {
  const t = trk(id); if (!t) return; if (!swdSig()) return toast('Sign in to write lyrics'); const c = S.view === 'collection' ? col(S.colId) : (S.cols || []).find(x => !x.cdOnly && [...(x.tracks || []), ...(x.cuts || [])].includes(id));
  SWD.open = { song: t.id, project: c ? c.id : '', version: t.ver && t.ver !== t.id ? t.ver : '', title: dispTitle(t) + ' lyrics' }; SWD.last = ''; if (typeof closeCtx === 'function') closeCtx(); act('nav', { dataset: { view: 'songwriting' } });
}
function swdOpenDoc(id) { SWD.pending = id; SWD.last = ''; if (typeof closeCtx === 'function') closeCtx(); act('nav', { dataset: { view: 'songwriting' } }); }
/* the Content Drawer's Lyrics area: your sheets, with folders, search and tags; a sheet assigned to a song says which */
async function swdDrawerGrid(el) {
  if (!swdSig()) { el.innerHTML = '<p class="faint pad">Sign in to see your lyrics.</p>'; return; }
  const q = SWD.dq, folder = SWD.dfolder; if (!el.querySelector('.swd-dr')) el.innerHTML = '<div class="swd-dr"><div class="swd-bar"><input class="swd-q" type="search" placeholder="Search lyrics" aria-label="Search lyrics" value="' + esc(q) + '"><button class="btn swd-new" data-act="sw-new">' + ico('plus', 14) + ' New lyrics</button></div><div class="swd-fol"></div><div class="swd-list"><p class="faint">Loading…</p></div></div>';
  const r = await srvJson('GET', '/v1/lyrics?q=' + encodeURIComponent(q) + (folder ? '&folder=' + encodeURIComponent(folder) : '')); const list = el.querySelector('.swd-list'); if (!list) return;
  if (!r || !r.ok) { list.innerHTML = '<p class="faint">' + esc((r && r.error) || 'Could not reach the server') + '</p>'; return; } const d = r.data;
  el.querySelector('.swd-fol').innerHTML = d.folders.length ? ['', ...d.folders].map(f => '<button class="cdr-chip' + (f === folder ? ' on' : '') + '" data-act="sw-fol" data-k="' + esc(f) + '">' + (f ? ico('folder', 12) + esc(f) : 'All') + '</button>').join('') : '';
  list.innerHTML = d.docs.length ? d.docs.map(x => { const tr = x.song && trk(x.song), tags = (x.tags || []).map(t => '<span class="cdr-chip">' + esc(t) + '</span>').join(''); return '<button class="swd-doc" data-act="sw-doc" data-id="' + esc(x.id) + '">' + ico('feather', 22) + '<span><b>' + esc(x.title || 'Untitled lyrics') + '</b><small>' + esc(x.preview || 'Empty') + '</small><em>' + (tr ? 'On ' + esc(dispTitle(tr)) + ' · ' : '') + (x.role !== 'owner' ? esc(x.role) + ' · ' : '') + esc(new Date(x.updated).toLocaleDateString()) + '</em>' + tags + '</span></button>'; }).join('') : '<p class="faint">' + (q ? 'Nothing matches.' : 'No lyrics yet. Tap New lyrics, or the feather key beside a song.') + '</p>';
  SWD.docs = d.docs; SWD.has = new Set(d.docs.filter(x => x.song && x.preview).map(x => x.song));
}
document.addEventListener('click', e => {
  const b = e.target instanceof Element && e.target.closest('[data-act="sw-lyrics"],[data-act="sw-doc"],[data-act="sw-new"],[data-act="sw-fol"]'); if (!b) return; e.preventDefault(); e.stopPropagation(); const a = b.dataset.act;
  if (a === 'sw-lyrics') swdOpenFor(b.dataset.id); else if (a === 'sw-doc') swdOpenDoc(b.dataset.id); else if (a === 'sw-new') { SWD.pending = ''; SWD.last = ''; if (typeof closeCtx === 'function') closeCtx(); swdLeave(); act('nav', { dataset: { view: 'songwriting' } }); setTimeout(() => SWD.w && SWD.w.newDoc(), 50); }
  else if (a === 'sw-fol') { SWD.dfolder = b.dataset.k; const g = document.getElementById('cdrgrid'); if (g) swdDrawerGrid(g); }
}, true);
document.addEventListener('input', e => { const i = e.target instanceof Element && e.target.closest('.swd-q'); if (!i) return; SWD.dq = i.value; clearTimeout(swdDrawerGrid.t); swdDrawerGrid.t = setTimeout(() => { const g = document.getElementById('cdrgrid'); if (g) swdDrawerGrid(g); }, 250); }, true);
