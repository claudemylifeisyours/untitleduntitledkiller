// Alexis 0.4, the Video Disc on the web and phone-width web (/app): the same Video Disc as the desktop, read from the cloud library list.
// A project's Video Discs are its discs with video: true; their videos are its tracks with video: 1 (t.vthumb a small JPEG, t.mvFor the
// id of the song it is the music video of). Videos list like songs (number, picture, name, length, "Music video · <song>"), each with a
// ⋯ key (Export first, Rename, Link to a track, Unlink). A tapped video plays in a rounded black window over the page (never full screen),
// driven by the normal player bar: play/pause, seek, back/forward 10 seconds (the previous and next keys) and volume. A song starting
// closes it; it pauses a song. Upload video: a file (MP4, MOV or WebM) goes to the cloud with its video type (it counts against your own
// storage), then addVideo puts it on the project's Video Disc. Rename is renameTrack; links are linkVideo / unlinkVideo (docs/ports.md).
// Plain strings dropped into mobile.js's page: no backticks and no dollar-brace in here.
export const videoWebCSS = String.raw`
/* Alexis 0.4: the Video Disc */
.vd-sec { margin: 18px 0 6px; }
.vd-head { display: flex; align-items: center; gap: 10px; padding: 0 6px 8px; flex-wrap: wrap; }
.vd-head b { font-size: 17px; } .vd-head small { color: var(--ink3); font-size: 14px; } .vd-head .grow { flex: 1; }
.vd-chip { font-size: 12px; font-weight: 700; padding: 3px 9px; border-radius: 999px; background: color-mix(in srgb, var(--acc) 22%, transparent); color: var(--ink); }
.vd-list { list-style: none; margin: 0; padding: 0; }
.vd-row { display: grid; grid-template-columns: 32px 72px minmax(0, 1fr) 52px 40px; gap: 12px; align-items: center; padding: 6px 6px; border-radius: 10px; cursor: pointer; min-height: 56px; }
.vd-row:hover, .vd-row.on { background: var(--panel2); }
.vd-n { color: var(--ink3); text-align: center; font-size: 15px; }
.vd-th { width: 72px; height: 40px; border-radius: 6px; background: #05070c center / cover no-repeat; display: grid; place-items: center; color: rgba(255,255,255,.75); box-shadow: inset 0 0 0 1px var(--line); }
.vd-tt { display: flex; flex-direction: column; gap: 3px; min-width: 0; } .vd-tt b { font-size: 16px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.vd-tt small { font-size: 13px; color: var(--acc); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .vd-tt small.none { color: var(--ink3); }
.vd-len { color: var(--ink3); font-size: 14px; text-align: right; font-variant-numeric: tabular-nums; }
.vd-more { width: 40px; height: 40px; border: 0; background: none; color: var(--ink2); border-radius: 50%; display: grid; place-items: center; cursor: pointer; }
.vd-more:hover { background: var(--panel2); color: var(--ink); }
.vd-up .vd-tt small { color: var(--ink3); } .vd-up .pw-bar { display: block; height: 4px; border-radius: 2px; background: var(--line); overflow: hidden; } .vd-up .pw-bar i { display: block; height: 100%; background: var(--acc); }
.vd-up.bad .vd-tt small { color: #e5484d; }
@media (max-width: 600px) { .vd-row { grid-template-columns: 20px 56px minmax(0, 1fr) auto 36px; gap: 8px; padding: 6px 2px; } .vd-th { width: 56px; height: 32px; } .vd-more { width: 36px; } .vd-len { font-size: 13px; } }
.vd-empty { color: var(--ink3); padding: 8px 6px; font-size: 14px; }
.vd-add { font: inherit; font-size: 14px; font-weight: 700; display: inline-flex; align-items: center; gap: 6px; padding: 7px 13px; border-radius: 999px; border: 1px solid var(--line); background: var(--panel2); color: var(--ink); cursor: pointer; }
.pw-hasv { display: inline-flex; align-items: center; gap: 3px; margin-left: 6px; font-size: 11px; font-weight: 700; padding: 1px 7px; border-radius: 999px; border: 1px solid color-mix(in srgb, var(--acc) 50%, transparent); color: var(--acc); vertical-align: middle; }
#wvwin { position: fixed; z-index: 40; background: #000; border: 1px solid #3d6fd1; border-radius: 16px; overflow: hidden; display: flex; flex-direction: column; box-shadow: 0 30px 80px rgba(0,0,0,.6); font-family: Arial, Helvetica, sans-serif; }
#wvwin .wv-stage { position: relative; flex: 1; min-height: 0; background: #000; }
#wvwin video { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: contain; background: #000; display: block; }
#wvwin video::-webkit-media-controls { display: none !important; }
#wvwin .wv-x { position: absolute; top: 12px; right: 12px; width: 44px; height: 44px; border-radius: 50%; border: 1px solid rgba(255,255,255,.35); background: rgba(0,0,0,.55); color: #fff; display: grid; place-items: center; cursor: pointer; z-index: 2; }
#wvwin .wv-foot { display: flex; align-items: center; gap: 12px; padding: 10px 14px; background: #0d1118; color: #eef3fa; border-top: 1px solid #1f2632; }
#wvwin .wv-ft { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; } #wvwin .wv-ft b { font-size: 16px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } #wvwin .wv-ft small { font-size: 13px; color: #a9b7c9; }
#wvwin .wv-ex { font: inherit; font-size: 14px; color: #eef3fa; background: #1a212c; border: 1px solid #2c3646; border-radius: 8px; padding: 7px 12px; cursor: pointer; }
#mini.wv :is([data-pb="shuf"], .pbx-rep, [data-pb="q"], #mdev, .msep) { display: none !important; }
#mini.wv .wv10 { position: relative; } #mini.wv .wv10 i { position: absolute; inset: 0; display: grid; place-items: center; font: 700 8px/1 Arial, Helvetica, sans-serif; font-style: normal; pointer-events: none; padding-top: 1px; }
`;
export const videoWebJS = String.raw`
/* ---------- Alexis 0.4: the Video Disc (src/video-web.js) ---------- */
var WV = { el: null, win: null, t: null, c: null, ups: {}, seq: 0 };
var VD_RULE = 'Videos can only be added inside a dedicated Video Disc.', VD_EXT = /\.(mp4|m4v|mov|webm)$/i, VD_MAX = 2 * 1024 * 1024 * 1024;
function vdDiscs(c) { return (Array.isArray(c && c.discs) ? c.discs : []).filter(function (d) { return d && d.video; }); }
function vdTrack(id) { return ((st.cloud && st.cloud.tracks) || []).find(function (t) { return t.id === id; }) || null; }
function vdList(c) { var D = vdDiscs(c), of = c.discOf || {}, all = (c.tracks || []).map(vdTrack).filter(function (t) { return t && t.video; }); if (!D.length) return [];
  return D.map(function (d, i) { return { d: d, list: all.filter(function (t) { return (D.some(function (x) { return x.id === of[t.id]; }) ? of[t.id] : D[0].id) === d.id; }) }; }); }
function vdLinked(v) { var s = v && v.mvFor ? vdTrack(v.mvFor) : null; return s && !s.video ? s : null; }
function vdOfSong(t) { return t && !t.video ? (((st.cloud && st.cloud.tracks) || []).find(function (v) { return v.video && v.mvFor === t.id; }) || null) : null; }
function vdHasChip(t) { return vdOfSong(t) ? '<span class="pw-hasv" title="This song has a music video on the Video Disc">' + VDI.film + ' has a video</span>' : ''; }
var VDI = { film: '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h12v12H3zM15 10l6-3v10l-6-3"/></svg>',
  b10: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 12a8 8 0 1 0 2.4-5.7M4 4v4.5h4.5"/></svg>',
  f10: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 12a8 8 0 1 1-2.4-5.7M20 4v4.5h-4.5"/></svg>' };
function vdThumb(t) { return t.vthumb && /^data:image\/jpeg;base64,/.test(t.vthumb) ? 'background-image:url(' + t.vthumb + ')' : 'background:linear-gradient(135deg,hsl(' + ((t.h1 || 210) % 360) + ' 45% 30%),#05070c)'; }
/* the Video Disc section of a project page */
function vdSectionHTML(c) { var G = vdList(c), can = edCanB(c), ups = Object.values(WV.ups).filter(function (u) { return u.colId === c.id; }).sort(function (a, b) { return a.seq - b.seq; });
  if (!G.length && !ups.length) return can ? '<div class="vd-sec"><button class="vd-add" id="vdnew" type="button">' + VDI.film + ' Upload video</button><input type="file" id="vdfile" accept="video/mp4,video/webm,video/quicktime,.mp4,.m4v,.mov,.webm" multiple hidden></div>' : '';
  if (!G.length) G = [{ d: { id: '', name: 'Video Disc' }, list: [] }];
  return G.map(function (g, gi) { var n = 0, secs = g.list.reduce(function (s, t) { return s + (+t.dur || 0); }, 0);
    return '<section class="vd-sec" data-vdisc="' + esc(g.d.id) + '"><div class="vd-head">' + VDI.film.replace('width="12" height="12"', 'width="20" height="20"') + '<b>' + esc(g.d.name || 'Video Disc') + '</b><small>' + g.list.length + (g.list.length === 1 ? ' video' : ' videos') + (secs ? ' · ' + fmt(secs) : '') + '</small>' + (/^video disc$/i.test(g.d.name || 'Video Disc') ? '' : '<span class="vd-chip">Video Disc</span>') + '<span class="grow"></span>'
      + (can && gi === 0 ? '<button class="vd-add" id="vdadd" type="button" title="Upload MP4, MOV or WebM videos">' + EI.plus + ' Upload video</button><input type="file" id="vdfile" accept="video/mp4,video/webm,video/quicktime,.mp4,.m4v,.mov,.webm" multiple hidden>' : '') + '</div>'
      + '<ol class="vd-list">' + g.list.map(function (t) { var lk = vdLinked(t); n++;
        return '<li class="vd-row' + (WV.t && WV.t.id === t.id && wvOn() ? ' on' : '') + '" data-vid="' + esc(t.id) + '"><span class="vd-n">' + n + '</span><span class="vd-th" style="' + vdThumb(t) + '">' + (t.vthumb ? '' : VDI.film) + '</span>'
          + '<span class="vd-tt"><b>' + esc(t.title || 'Video') + '</b><small class="' + (lk ? '' : 'none') + '">' + esc(lk ? 'Music video · ' + lk.title : 'Not linked to a track') + '</small></span><span class="vd-len">' + (t.dur ? fmt(t.dur) : '') + '</span>'
          + '<button class="vd-more" data-vdmore="' + esc(t.id) + '" aria-label="More for ' + esc(t.title || 'video') + '" title="More">' + I.more + '</button></li>'; }).join('')
      + (gi === 0 ? ups.map(function (u) { return '<li class="vd-row vd-up' + (u.state === 'err' ? ' bad' : '') + '" data-vup="' + u.id + '"><span class="vd-n">' + (u.state === 'err' ? '!' : '') + '</span><span class="vd-th">' + VDI.film + '</span><span class="vd-tt"><b>' + esc(u.name) + '</b>' + (u.state === 'err' ? '<small>' + esc(u.err) + '</small>' : '<span class="pw-bar"><i style="width:' + Math.round(u.pct * 100) + '%"></i></span><small>' + (u.state === 'wait' ? 'Waiting…' : Math.round(u.pct * 100) + '% of ' + edBytes(u.size)) + '</small>') + '</span><span></span><button class="vd-more" data-vupx="' + u.id + '" aria-label="' + (u.state === 'err' ? 'Remove' : 'Cancel upload of') + ' ' + esc(u.name) + '">' + I.x + '</button></li>'; }).join('') : '')
      + '</ol>' + (g.list.length || ups.length ? '' : '<p class="vd-empty">' + (can ? 'Upload videos here. ' : '') + VD_RULE + '</p>') + '</section>'; }).join(''); }
function vdWire(c) { var f = $('#vdfile'); if (f) { f.onchange = function (e) { vdUpload(c, e.target.files); e.target.value = ''; }; ['#vdadd', '#vdnew'].forEach(function (s) { var b = $(s); if (b) b.onclick = function () { f.click(); }; }); }
  V.querySelectorAll('.vd-row[data-vid]').forEach(function (r) { r.onclick = function (e) { if (e.target.closest('button, input')) return; wvOpen(r.dataset.vid, c.id); }; r.oncontextmenu = function (e) { e.preventDefault(); vdMenu(c, vdTrack(r.dataset.vid)); }; });
  V.querySelectorAll('[data-vdmore]').forEach(function (b) { b.onclick = function (e) { e.stopPropagation(); vdMenu(c, vdTrack(b.dataset.vdmore)); }; });
  V.querySelectorAll('[data-vupx]').forEach(function (b) { b.onclick = function () { var u = WV.ups[b.dataset.vupx]; if (!u) return; delete WV.ups[u.id]; if (u.xhr) try { u.xhr.abort(); } catch (x) { } renderProject(c.id); }; }); }
/* the ⋯ menu (owner: Export first) */
function vdMenu(c, t) { if (!c || !t) return; var can = edCanB(c), lk = vdLinked(t), rows = [{ label: 'Export', icon: I.dl, run: function () { vdExport(t); } }];
  if (can) { rows.push({ label: 'Rename', icon: EI.pen, run: function () { vdRename(c, t); } }, { label: 'Link to a track as its music video', icon: EI.link, run: function () { vdLinkSheet(c, t); } });
    if (lk) rows.push({ label: 'Unlink from ' + lk.title, icon: I.x, run: function () { edOp({ op: 'unlinkVideo', trackId: t.id }); renderProject(c.id); if (WV.t === t) wvFoot(); toast('Unlinked ' + (t.title || 'the video')); } }); }
  rows.push({ sep: 1 }, { label: 'Play', icon: I.play, run: function () { wvOpen(t.id, c.id); } }); sheet(t.title || 'Video', rows); }
function vdRename(c, t) { var b = V.querySelector('.vd-row[data-vid="' + CSS.escape(t.id) + '"] .vd-tt b'); if (!b) return; edInline(b, t.title || '', function (v) { try { document.activeElement.blur(); } catch (e) { } if (v && v !== t.title) edOp({ op: 'renameTrack', trackId: t.id, title: v }); renderProject(c.id); if (WV.t === t) wvFoot(); }); }
function vdSongs(c) { var seen = {}, ids = [].concat(c.tracks || [], c.cuts || [], c.inst || [], c.alt || []); return ids.map(vdTrack).filter(function (s) { if (!s || s.video || seen[s.id]) return false; seen[s.id] = 1; return true; }); }
function vdLinkSheet(c, t) { var S0 = vdSongs(c); if (!S0.length) return toast('This project has no songs yet');
  sheet('Link ' + (t.title || 'video') + ' to', S0.map(function (s) { var other = vdOfSong(s); return { label: s.title || 'Untitled', on: t.mvFor === s.id, note: other && other !== t ? 'Has a video: this one replaces it' : '', icon: VDI.film, run: function () { if (t.mvFor === s.id) return; edOp({ op: 'linkVideo', trackId: t.id, songId: s.id }); renderProject(c.id); if (WV.t === t) wvFoot(); toast((t.title || 'The video') + ' is the music video for ' + (s.title || 'the song')); } }; })); }
async function vdUrl(t) { try { var L = await links([t.id], true); return L[t.id] || ''; } catch (e) { report('video-link', e); return ''; } }
async function vdExport(t) { var u = await vdUrl(t); if (!u) return toast('This video isn’t in your cloud yet'); var a = document.createElement('a'); a.href = u; a.download = (t.title || 'video').replace(/[\\/:*?"<>|]+/g, '').trim() + '.' + (t.ext || 'mp4'); document.body.appendChild(a); a.click(); a.remove(); toast('Downloading ' + a.download); }
/* edits, as the desktop applies them (edApply calls this for the Video Disc ops) */
function vdApply(L, o, c, t) { var T = L.tracks;
  if (o.op === 'linkVideo') { if (!t || !t.video) return; T.forEach(function (x) { if (x !== t && x.video && x.mvFor === o.songId) delete x.mvFor; }); t.mvFor = o.songId; }
  else if (o.op === 'unlinkVideo') { if (t) delete t.mvFor; }
  else if (o.op === 'addVideo' && c && o.track) { var x = o.track; if (!T.some(function (y) { return y.id === x.id; })) T.push(Object.assign({ status: 'final', versions: [], artist: '', video: 1 }, x));
    c.discs = Array.isArray(c.discs) ? c.discs : []; if (!c.discs.length) c.discs.push({ id: edId(), name: '' }); var d = c.discs.find(function (z) { return z.id === o.discId && z.video; }) || c.discs.find(function (z) { return z.video; });
    if (!d) { d = { id: o.discId, name: 'Video Disc', video: true, solo: true }; c.discs.push(d); } c.discOf = c.discOf || {}; (c.tracks || []).forEach(function (id) { if (!c.discOf[id]) c.discOf[id] = edDiscOf(c, id); });
    c.tracks = c.tracks || []; if (c.tracks.indexOf(x.id) < 0) c.tracks.push(x.id); c.discOf[x.id] = d.id; } }
/* Upload video: to the cloud with its video type (your own storage), then onto the Video Disc */
function vdMime(ext) { return /webm/i.test(ext) ? 'video/webm' : /mov/i.test(ext) ? 'video/quicktime' : 'video/mp4'; }
function vdUpload(c, files) { files = [].slice.call(files || []); var ok = files.filter(function (f) { return VD_EXT.test(f.name || '') || /^video\//.test(f.type || ''); });
  if (!ok.length) return toast(VD_RULE + ' Choose a video (MP4, MOV or WebM).'); if (files.length > ok.length) toast((files.length - ok.length) + (files.length - ok.length === 1 ? ' file wasn’t a video and was left out. ' : ' files weren’t videos and were left out. ') + VD_RULE);
  var big = ok.filter(function (f) { return f.size > VD_MAX; }); if (big.length) toast(big.length + (big.length === 1 ? ' video is' : ' videos are') + ' over 2 GB and left out');
  var D = vdDiscs(c), disc = D.length ? D[0].id : edId();
  ok.filter(function (f) { return f.size <= VD_MAX; }).forEach(function (f) { var id = edId(), m = /\.([a-z0-9]+)$/i.exec(f.name || ''), ext = m && /^(mp4|m4v|mov|webm)$/i.test(m[1]) ? m[1].toLowerCase() : 'mp4';
    WV.ups[id] = { id: id, colId: c.id, file: f, name: (f.name || 'Video').replace(/\.[^.]+$/, '').replace(/_+/g, ' ').trim() || 'Video', size: f.size, ext: ext, type: vdMime(ext), disc: disc, pct: 0, state: 'wait', seq: ++WV.seq }; vdUpOne(WV.ups[id]); });
  renderProject(c.id); }
function vdProbe(f) { return new Promise(function (res) { var v = document.createElement('video'), u = URL.createObjectURL(f), done = false; v.muted = true; v.preload = 'auto'; v.playsInline = true;
  var fin = function (o) { if (done) return; done = true; clearTimeout(to); try { v.removeAttribute('src'); v.load(); } catch (e) { } URL.revokeObjectURL(u); res(o); }, to = setTimeout(function () { fin({ dur: 0, thumb: '' }); }, 10000), dur = 0;
  v.onloadedmetadata = function () { dur = isFinite(v.duration) ? Math.round(v.duration * 10) / 10 : 0; try { v.currentTime = Math.min(Math.max(.5, dur * .1), Math.max(0, dur - .1)); } catch (e) { fin({ dur: dur, thumb: '' }); } };
  v.onseeked = function () { try { var W = 192, H = 108, cv = document.createElement('canvas'); cv.width = W; cv.height = H; var x = cv.getContext('2d'), r = Math.max(W / (v.videoWidth || W), H / (v.videoHeight || H)); x.fillStyle = '#000'; x.fillRect(0, 0, W, H); x.drawImage(v, (W - v.videoWidth * r) / 2, (H - v.videoHeight * r) / 2, v.videoWidth * r, v.videoHeight * r); fin({ dur: dur, thumb: cv.toDataURL('image/jpeg', .72) }); } catch (e) { fin({ dur: dur, thumb: '' }); } };
  v.onerror = function () { fin({ dur: 0, thumb: '' }); }; v.src = u; }); }
async function vdUpOne(u) { var paint = function () { var r = V.querySelector('[data-vup="' + u.id + '"]'); if (!r) return; var b = r.querySelector('.pw-bar i'), s = r.querySelector('small'); if (b) b.style.width = Math.round(u.pct * 100) + '%'; if (s && u.state !== 'err') s.textContent = Math.round(u.pct * 100) + '% of ' + edBytes(u.size); };
  try { u.state = 'up'; var pr = await vdProbe(u.file); if (!WV.ups[u.id]) return;
    if (u.size > 40e6) { var PART = 16 * 1024 * 1024, s = await edCall('POST', '/v1/cloud/mpu', { key: u.id, size: u.size, type: u.type }), parts = [];
      try { for (var n = 1, off = 0; off < u.size; n++, off += PART) { var end = Math.min(u.size, off + PART), o0 = off, e0 = end; parts.push(await edXhr(u, 'PUT', '/v1/cloud/mpu/' + n + '?key=' + encodeURIComponent(u.id) + '&id=' + encodeURIComponent(s.id), u.file.slice(off, end), 'application/octet-stream', function (p) { u.pct = (o0 + p * (e0 - o0)) / u.size; paint(); })); }
        await edCall('POST', '/v1/cloud/mpu/done', { key: u.id, id: s.id, parts: parts }); } catch (e) { edCall('POST', '/v1/cloud/mpu/abort', { key: u.id, id: s.id }).catch(function () { }); throw e; } }
    else await edXhr(u, 'PUT', '/v1/cloud/file/' + encodeURIComponent(u.id), u.file, u.type, function (p) { u.pct = p; paint(); });
    if (!WV.ups[u.id]) return; delete WV.ups[u.id]; (st.have = st.have || {})[u.id] = true;
    edOp({ op: 'addVideo', colId: u.colId, discId: u.disc, track: Object.assign({ id: u.id, title: u.name, ext: u.ext, dur: pr.dur || 0, size: u.size, added: Date.now() }, pr.thumb && pr.thumb.length < 40000 ? { vthumb: pr.thumb } : {}) });
    try { mtrWRefresh(true); } catch (e) { } if (st.proj === u.colId) renderProject(u.colId); toast('Added ' + u.name + ' to the Video Disc');
  } catch (e) { if (e.cancel || !WV.ups[u.id]) { delete WV.ups[u.id]; if (st.proj === u.colId) renderProject(u.colId); return; } u.state = 'err'; u.err = edErrText(e); report('video-upload', e); if (st.proj === u.colId) renderProject(u.colId); } }
/* the player window: over the page, under nothing but menus; never full screen */
function wvOn() { return !!(WV && WV.el && WV.win && WV.win.isConnected); } /* WV is set at the end of the page script; the bar can ask before that */
function wvPlace() { var w = WV.win; if (!w || !w.isConnected) return; var m = $('#mini'), r = V.getBoundingClientRect(), mr = m && !m.hidden ? m.getBoundingClientRect() : null, g = innerWidth < 600 ? 8 : 16, left = Math.max(r.left, 0) + g, right = Math.min(r.right, innerWidth) - g, top = Math.max(r.top, 0) + g, bottom = (mr ? mr.top : innerHeight) - g;
  if (innerWidth < 900) { var h = Math.min(bottom - top, Math.round((right - left) * 9 / 16) + 64); bottom = top + h; } /* phones: a player at the top of the screen */
  w.style.left = left + 'px'; w.style.top = top + 'px'; w.style.width = Math.max(200, right - left) + 'px'; w.style.height = Math.max(150, bottom - top) + 'px'; }
async function wvOpen(id, cid) { var t = vdTrack(id); if (!t || !t.video) return; var u = await vdUrl(t); if (!u) return toast('This video isn’t in your cloud yet. It goes up from your computer with the project.');
  if (!A.paused) A.pause(); WV.t = t; WV.c = colOf(cid) || null;
  if (!wvOn()) { var w = document.createElement('div'); w.id = 'wvwin'; w.setAttribute('role', 'dialog'); w.setAttribute('aria-label', 'Video player');
    w.innerHTML = '<div class="wv-stage"><video playsinline webkit-playsinline disablepictureinpicture disableremoteplayback controlslist="nofullscreen nodownload noremoteplayback noplaybackrate" preload="auto"></video><button class="wv-x" id="wvx" aria-label="Close video" title="Close">' + I.x + '</button></div><div class="wv-foot"><span class="wv-ft"><b></b><small></small></span><button class="wv-ex" id="wvex">Export</button></div>';
    document.body.appendChild(w); WV.win = w; WV.el = w.querySelector('video'); var v = WV.el; v.disablePictureInPicture = true; v.requestFullscreen = v.webkitRequestFullscreen = v.webkitEnterFullscreen = function () { return Promise.reject(new Error('No full screen')); };
    v.addEventListener('dblclick', function (e) { e.preventDefault(); e.stopPropagation(); }); v.addEventListener('click', function () { pbAct('pp'); }); v.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    v.ontimeupdate = mwPaint; v.ondurationchange = mwPaint; v.onplay = v.onpause = v.onended = function () { mini(); }; $('#wvx').onclick = wvClose; $('#wvex').onclick = function () { if (WV.t) vdExport(WV.t); }; }
  WV.el.src = u; WV.el.volume = PBW.vol; WV.el.currentTime = 0; wvFoot(); mini(); wvPlace(); WV.el.play().catch(function () { }); V.querySelectorAll('.vd-row').forEach(function (r) { r.classList.toggle('on', r.dataset.vid === t.id); }); }
function wvFoot() { if (!WV.win || !WV.t) return; var lk = vdLinked(WV.t); WV.win.querySelector('.wv-ft b').textContent = WV.t.title || 'Video'; WV.win.querySelector('.wv-ft small').textContent = lk ? 'Music video for ' + lk.title : (WV.c ? WV.c.name : 'Video Disc'); }
function wvClose() { if (!WV.win) return; try { WV.el.pause(); WV.el.removeAttribute('src'); WV.el.load(); } catch (e) { } WV.win.remove(); WV.win = WV.el = null; WV.t = null; var m = $('#mini'); if (m) { m.dataset.k = ''; m.classList.remove('wv'); } mini(); V.querySelectorAll('.vd-row.on').forEach(function (r) { r.classList.remove('on'); }); }
function wvSkip(s) { var v = WV.el; if (!v) return; var d = isFinite(v.duration) ? v.duration : (WV.t.dur || 0); v.currentTime = Math.max(0, Math.min(d ? d - .05 : 0, v.currentTime + s)); mwPaint(); }
function wvPP() { var v = WV.el; if (!v) return; if (v.paused || v.ended) { if (v.ended) v.currentTime = 0; v.play().catch(function () { }); } else v.pause(); }
/* the player bar while a video is open */
function wvMini() { var m = $('#mini'), t = WV.t, v = WV.el, k = 'wv|' + t.id + '|' + (t.title || ''); m.hidden = false; m.classList.add('wv'); m.classList.toggle('live', !v.paused);
  if (m.dataset.k !== k) { m.dataset.k = k; m.innerHTML = miniHTML({ art: vdThumb(t), title: t.title || 'Video', sub: (WV.c ? WV.c.name + ' · ' : '') + 'video' });
    var pv = m.querySelector('[data-pb="prev"]'), nx = $('#mn'); if (pv) { pv.removeAttribute('data-pb'); pv.id = 'wvb'; pv.className = 'ib wv10'; pv.innerHTML = VDI.b10 + '<i>10</i>'; pv.setAttribute('aria-label', 'Back 10 seconds'); pv.title = 'Back 10 seconds'; pv.onclick = function () { wvSkip(-10); }; }
    if (nx) { nx.className = 'ib wv10'; nx.innerHTML = VDI.f10 + '<i>10</i>'; nx.setAttribute('aria-label', 'Forward 10 seconds'); nx.title = 'Forward 10 seconds'; nx.onclick = function () { wvSkip(10); }; }
    $('#mp').onclick = wvPP; $('#mt').onclick = function () { }; var rg = m.querySelector('.ring'); if (rg) rg.onclick = function () { }; miniWire(m); }
  var pp = $('#mp'), h = v.paused ? I.play : I.pause; if (pp && pp.dataset.s !== String(v.paused)) { pp.innerHTML = h; pp.dataset.s = String(v.paused); pp.setAttribute('aria-label', v.paused ? 'Play' : 'Pause'); } mwPaint(); }
addEventListener('resize', function () { if (wvOn()) wvPlace(); });
document.addEventListener('fullscreenchange', function () { var f = document.fullscreenElement; if (f && WV.win && (f === WV.el || WV.win.contains(f))) document.exitFullscreen().catch(function () { }); });
document.addEventListener('keydown', function (e) { if (!wvOn() || /INPUT|TEXTAREA|SELECT/.test(e.target.tagName) || e.target.isContentEditable) return;
  if (e.key === 'Escape' && $('#sheet').hidden) { e.preventDefault(); wvClose(); } else if (e.key === 'F11' || e.key === 'f' || e.key === 'F') { e.preventDefault(); e.stopImmediatePropagation(); }
  else if (e.key === ' ') { e.preventDefault(); e.stopImmediatePropagation(); wvPP(); } else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); e.stopImmediatePropagation(); wvSkip(e.key === 'ArrowLeft' ? -10 : 10); } }, true);
A.addEventListener('play', function () { if (wvOn()) wvClose(); }); /* a song starting closes the video */
/* ---------- end Video Disc ---------- */
`;
