// Music Store for Artists (/artists): the website where an artist makes and edits their Music Store releases, sees sales, adds a vinyl, and Partners publish.
// Sign in with the Compass account (Google, like /admin). The page only draws controls; every call is checked on the server (src/partner.js: creator or admin only).
// Compass Movie theme: dark gunmetal (#06080c ground, #0f131a panels, #eef3fa text, #78bcff accent), chrome buttons with a silver main button, Arial; light mode is Movie's silver.
import { gifStillJS } from './gifstill.js'; // a GIF cover shows as a still here
import { E2E_PAGE } from './e2e-page.js'; // window.CompassE2E: the PIN check value is made here in the browser; the PIN itself never leaves the page

const CSS = String.raw`
:root { --bg: #06080c; --panel: #0f131a; --panel2: #151b25; --line: #2a3340; --ink: #eef3fa; --ink2: #b9c4d3; --ink3: #8d9aac; --acc: #78bcff; --bad: #ff8b8b; --ok: #6fe0a0;
  --btn1: #3a4352; --btn2: #1d232e; --btnl: #5a6577; --btnk: #eef3fa; --pb1: #f4f7fb; --pb2: #aab4c2; --pbk: #0b0f16; }
@media (prefers-color-scheme: light) { :root:not([data-theme="dark"]) { --bg: #dfe3e9; --panel: #f3f5f8; --panel2: #e6e9ee; --line: #b5bdc9; --ink: #10151d; --ink2: #3a4452; --ink3: #5d6878; --acc: #0b5fc4; --bad: #b3261e; --ok: #11713f;
  --btn1: #fbfcfd; --btn2: #c4cad3; --btnl: #8f99a8; --btnk: #10151d; --pb1: #5f6b7c; --pb2: #2c3440; --pbk: #ffffff; } }
:root[data-theme="light"] { --bg: #dfe3e9; --panel: #f3f5f8; --panel2: #e6e9ee; --line: #b5bdc9; --ink: #10151d; --ink2: #3a4452; --ink3: #5d6878; --acc: #0b5fc4; --bad: #b3261e; --ok: #11713f;
  --btn1: #fbfcfd; --btn2: #c4cad3; --btnl: #8f99a8; --btnk: #10151d; --pb1: #5f6b7c; --pb2: #2c3440; --pbk: #ffffff; }
* { box-sizing: border-box; } html { color-scheme: dark light; } body { margin: 0; background: var(--bg); color: var(--ink); font: 16px/1.5 Arial, Helvetica, sans-serif; }
a { color: var(--acc); } h1, h2, h3 { margin: 0; } h1 { font-size: 30px; } h2 { font-size: 20px; } h3 { font-size: 17px; margin: 22px 0 8px; }
.wrap { max-width: 980px; margin: 0 auto; padding: 18px 16px 60px; } header.top { display: flex; align-items: center; gap: 14px; flex-wrap: wrap; padding: 6px 0 18px; } header.top .grow, .grow { flex: 1; }
.brand { display: flex; align-items: center; gap: 12px; } .brand b { font-size: 20px; } .brand small { display: block; color: var(--ink3); }
.card { background: var(--panel); border: 1px solid var(--line); border-radius: 14px; padding: 16px; margin: 0 0 16px; } .faint { color: var(--ink3); } .small { font-size: 14px; }
button, .btn { font: inherit; font-weight: 700; color: var(--btnk); background: linear-gradient(180deg, var(--btn1), var(--btn2)); border: 1px solid var(--btnl); border-radius: 10px; padding: 9px 16px; cursor: pointer; box-shadow: inset 0 1px 0 rgba(255,255,255,.25), 0 2px 4px rgba(0,0,0,.35); min-height: 42px; }
button:hover { filter: brightness(1.1); } button:focus-visible, input:focus-visible, select:focus-visible, textarea:focus-visible, a:focus-visible { outline: 3px solid var(--acc); outline-offset: 2px; }
button.main { color: var(--pbk); background: linear-gradient(180deg, var(--pb1), var(--pb2)); border-color: var(--btnl); } button.sm { padding: 5px 11px; min-height: 36px; font-size: 14px; } button:disabled { opacity: .5; cursor: default; } button.danger { color: var(--bad); }
input, select, textarea { font: inherit; color: var(--ink); background: var(--panel2); border: 1px solid var(--line); border-radius: 10px; padding: 9px 12px; width: 100%; min-height: 42px; } textarea { resize: vertical; min-height: 96px; }
label { display: block; font-weight: 700; margin: 12px 0 4px; } .chk { display: flex; align-items: center; gap: 8px; } .chk input { width: 20px; min-height: 20px; height: 20px; }
.row { display: flex; gap: 10px; align-items: center; flex-wrap: wrap; } .two { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; } .gap { margin-top: 14px; }
.badge { display: inline-block; padding: 2px 10px; border-radius: 999px; border: 1px solid var(--line); background: var(--panel2); font-size: 13px; font-weight: 700; color: var(--ink2); } .badge.ok { color: var(--ok); border-color: var(--ok); } .badge.bad { color: var(--bad); border-color: var(--bad); } .badge.acc { color: var(--acc); border-color: var(--acc); }
.msg { min-height: 22px; margin: 8px 0 0; font-weight: 700; color: var(--ok); } .msg.bad { color: var(--bad); } .busy:not([hidden]) { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; } .busy .bt { flex: 1; } .busy { padding: 10px 14px; border-radius: 10px; background: var(--panel2); border: 1px solid var(--line); font-weight: 700; }
table { width: 100%; border-collapse: collapse; } th, td { text-align: left; padding: 9px 8px; border-bottom: 1px solid var(--line); } th { color: var(--ink3); font-size: 13px; text-transform: uppercase; letter-spacing: .05em; } td.n, th.n { text-align: right; font-variant-numeric: tabular-nums; }
.stats { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; margin-bottom: 14px; } .stat { background: var(--panel2); border: 1px solid var(--line); border-radius: 12px; padding: 12px 14px; } .stat b { display: block; font-size: 26px; } .stat span { color: var(--ink3); font-size: 14px; }
.chart { width: 100%; height: 150px; display: block; } .chart rect { fill: var(--acc); } .chart text { fill: var(--ink3); font-size: 11px; } .chart line { stroke: var(--line); }
.rel { display: flex; align-items: center; gap: 12px; padding: 10px 0; border-bottom: 1px solid var(--line); } .rel:last-child { border-bottom: 0; } .th { width: 56px; height: 56px; border-radius: 8px; flex: none; background: var(--panel2) center/cover; border: 1px solid var(--line); } .rel .t { flex: 1; min-width: 0; } .rel .t b { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.edit { display: grid; grid-template-columns: 220px minmax(0, 1fr); gap: 22px; align-items: start; } .cv { aspect-ratio: 1; border-radius: 12px; border: 1px solid var(--line); background: var(--panel2) center/cover; margin-bottom: 10px; width: 100%; }
ol.songs { list-style: none; margin: 0; padding: 0; border: 1px solid var(--line); border-radius: 12px; overflow: hidden; } ol.songs li { display: flex; align-items: center; gap: 8px; padding: 8px 12px; border-bottom: 1px solid var(--line); background: var(--panel2); } ol.songs li:last-child { border-bottom: 0; } ol.songs .n { width: 26px; color: var(--ink3); font-weight: 700; } ol.songs .t { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.fmt { display: flex; gap: 12px; align-items: center; flex-wrap: wrap; padding: 12px; border: 1px solid var(--line); border-radius: 12px; background: var(--panel2); margin-bottom: 10px; } .fmt > div:first-child { min-width: 140px; }
.crumb { margin: 0 0 12px; } .crumb a { cursor: pointer; font-weight: 700; } [hidden] { display: none !important; }
@media (max-width: 700px) { .edit, .two, .stats { grid-template-columns: 1fr; } }
`;

const JS = String.raw`
var CFG = window.__CFG, DEV = window.__DEV, $ = function (s) { return document.querySelector(s); }, $$ = function (s) { return Array.prototype.slice.call(document.querySelectorAll(s)); };
var auth;
if (DEV) { // local tests only: the Worker runs with DEV_AUTH=1 and takes a dev:<uid>:<email> token
  var L = [], mk = function (u) { return u && u.uid ? { uid: u.uid, email: u.email, getIdToken: function () { return Promise.resolve('dev:' + u.uid + ':' + u.email); }, reauthenticateWithPopup: function () { return Promise.resolve(); } } : null; }, saved = null;
  try { saved = JSON.parse(sessionStorage.getItem('cpDevUser') || 'null'); } catch (e) { }
  auth = { currentUser: mk(saved), onAuthStateChanged: function (f) { L.push(f); setTimeout(function () { f(auth.currentUser); }, 0); }, signOut: function () { try { sessionStorage.removeItem('cpDevUser'); } catch (e) { } auth.currentUser = null; L.forEach(function (f) { f(null); }); return Promise.resolve(); },
    devSignIn: function (uid, email) { var u = { uid: uid, email: email }; try { sessionStorage.setItem('cpDevUser', JSON.stringify(u)); } catch (e) { } auth.currentUser = mk(u); L.forEach(function (f) { f(auth.currentUser); }); } };
} else { firebase.initializeApp(CFG); auth = firebase.auth(); }
var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
var usd = function (c) { return '$' + (c / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); };
async function api(path, opt) { opt = opt || {}; var t = await auth.currentUser.getIdToken(), raw = opt.raw !== undefined; // raw: a Blob sent as it is (no base64), its details in the query string
  var r = await fetch(path, { method: opt.method || (opt.body !== undefined || raw ? 'POST' : 'GET'), headers: { Authorization: 'Bearer ' + t, 'Content-Type': raw ? 'application/octet-stream' : 'application/json' }, body: raw ? opt.raw : opt.body !== undefined ? JSON.stringify(opt.body) : undefined, signal: opt.signal });
  var j = await r.json().catch(function () { return {}; }); if (!r.ok) { var e = new Error(j.error || 'Something went wrong (' + r.status + ')'); e.code = j.code; e.data = j; throw e; } return j; }
var say = function (t, bad) { var e = $('#msg'); if (e) { e.textContent = t || ''; e.className = 'msg' + (bad ? ' bad' : ''); } };
var CANCEL = null; // set while a long job (reading or sending a release zip) can be stopped: busy() then shows a Cancel button
var busy = function (t) { var e = $('#busy'), x = null; if (e) { if (!e.querySelector('.bt')) e.innerHTML = '<span class="bt"></span><button class="sm" id="busyx" hidden>Cancel</button>'; e.querySelector('.bt').textContent = t || ''; e.hidden = !t; x = e.querySelector('#busyx'); x.hidden = !(t && CANCEL); x.onclick = function () { if (CANCEL) CANCEL(); }; }
  $$('#view button, #view input, #view select, #view textarea').forEach(function (b) { b.disabled = !!t; }); if (x) x.disabled = false; };
var dataUrl = function (b) { return new Promise(function (res, rej) { var f = new FileReader(); f.onload = function () { res(String(f.result)); }; f.onerror = function () { rej(new Error("Couldn't read that file")); }; f.readAsDataURL(b); }); };
var AUDIO = /\.(wav|mp3|m4a|aac|flac|ogg|opus|aif|aiff)$/i, song = function (n) { return n.replace(/\.[^.]+$/, '').replace(/^\d+\s*[-.]?\s*/, ''); }, stitle = function (r, n) { return (r && r.titles && r.titles[n]) || song(n); }; // a title set in the admin panel, else the file name
var ME = null, RELS = [], SALES = null, OPEN = null, PUB = null, REN = -1, REP = null, VOPEN = -1, VERS = {}, VJ = '';

auth.onAuthStateChanged(function (u) { $('#signin').hidden = !!u; $('#app').hidden = !u; $('#who').textContent = u ? (u.email || u.uid) : ''; if (u) boot(); });
$('#go').onclick = function () { DEV ? auth.devSignIn($('#dev-uid').value.trim(), $('#dev-email').value.trim()) : auth.signInWithPopup(new firebase.auth.GoogleAuthProvider()).catch(function (e) { $('#smsg').textContent = e.message; }); };
$('#out').onclick = function () { auth.signOut(); };
$('#theme').onclick = function () { var d = document.documentElement, cur = d.dataset.theme || (matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark'); d.dataset.theme = cur === 'light' ? 'dark' : 'light'; try { localStorage.setItem('artistsTheme', d.dataset.theme); } catch (e) { } };
try { var th = localStorage.getItem('artistsTheme'); if (th) document.documentElement.dataset.theme = th; } catch (e) { }

async function boot() { try { ME = await api('/v1/me/partner'); var l = await api('/v1/me/releases'); RELS = l.releases || []; SALES = await api('/v1/me/sales'); } catch (e) { $('#view').innerHTML = '<div class="card"><b>Could not load.</b> ' + esc(e.message) + '</div>'; return; } route(); }
addEventListener('hashchange', function () { IMP = null; route(); });
function route() { REP = null; VOPEN = -1; VJ = ''; VERS = {}; var h = location.hash.replace(/^#\/?/, '').split('/'); if (h[0] === 'r' && h[1]) { OPEN = decodeURIComponent(h[1]); return drawEdit(); } if (h[0] === 'new') { OPEN = null; return drawNew(); } OPEN = null; PUB = null; drawHome(); }
var go = function (h) { if (location.hash === h) route(); else location.hash = h; };
var openNow = function (id) { var h = '#/r/' + encodeURIComponent(id); if (location.hash !== h) history.pushState(null, '', h); route(); }; // drawn right away, so a message said next stays on screen
async function reload() { var l = await api('/v1/me/releases'); RELS = l.releases || []; SALES = await api('/v1/me/sales'); }

/* ---------- home: status, sales, releases ---------- */
function statusCard() {
  if (ME.partner) return '<div class="card"><div class="row"><b>You are a Partner</b><span class="badge ok">' + esc(ME.partnerId) + '</span><span class="faint small">You can publish new releases to the Music Store. Each publish asks for your PIN.</span></div></div>';
  var a = ME.application;
  if (a && a.status === 'pending') return '<div class="card"><b>Your Partner application is waiting.</b> <span class="faint">Compass will decide soon. You can still edit your own releases.</span></div>';
  if (ME.canApply) return '<div class="card"><b>Become a Partner</b><p class="faint" style="margin:6px 0 10px">Partners put new releases in the Music Store without a verification step. Tell us a little about your music.' + (a && a.status === 'rejected' ? ' Your last application was turned down; you can apply again.' : '') + '</p><label for="app-note">About you (optional)</label><textarea id="app-note" maxlength="500"></textarea><div class="row gap"><button class="main" data-a="apply">Apply</button></div></div>';
  return '<div class="card"><b>Partners</b><p class="faint" style="margin:6px 0 0">Partner applications are open to accounts on the Artist plan or higher. You can still edit releases that are yours.</p></div>';
}
function chart() {
  var d = SALES.days || [], map = {}; d.forEach(function (x) { map[x.day] = x; }); var days = [], t = new Date(); for (var i = 29; i >= 0; i--) { var k = new Date(t.getTime() - i * 864e5).toISOString().slice(0, 10); days.push(map[k] || { day: k, copies: 0, sold: 0, cents: 0 }); }
  var useCents = days.some(function (x) { return x.cents > 0; }), val = function (x) { return useCents ? x.cents : x.copies; }, mx = Math.max.apply(null, days.map(val).concat([1])), W = 600, H = 150, bw = W / 30;
  return '<svg class="chart" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + (useCents ? 'Revenue' : 'Copies') + ' per day, last 30 days"><line x1="0" x2="' + W + '" y1="125" y2="125"/>' + days.map(function (x, i) { var h = Math.round(val(x) / mx * 105); return '<rect x="' + (i * bw + 2) + '" y="' + (125 - h) + '" width="' + (bw - 4) + '" height="' + Math.max(h, val(x) ? 2 : 0) + '" rx="2"><link rel="icon" type="image/png" sizes="192x192" href="/app/icon-red-192.png"><link rel="apple-touch-icon" href="/app/icon-red-180.png"><title>' + x.day + ': ' + (useCents ? usd(x.cents) : x.copies + ' copies') + '</title></rect>'; }).join('') + '<text x="0" y="145">' + days[0].day.slice(5) + '</text><text x="' + W + '" y="145" text-anchor="end">' + days[29].day.slice(5) + '</text><text x="0" y="12">' + (useCents ? usd(mx) : mx + ' copies') + '</text></svg><div class="faint small">' + (useCents ? 'Revenue per day' : 'Copies per day') + ', last 30 days</div>';
}
function drawHome() {
  var T = SALES.total, per = {}; SALES.releases.forEach(function (r) { per[r.id] = r; });
  $('#view').innerHTML = statusCard() + '<div class="msg" id="msg"></div>'
    + '<div class="card"><h2>Sales</h2><div class="stats gap"><div class="stat"><b>' + T.copies + '</b><span>Copies in libraries</span></div><div class="stat"><b>' + T.sold + '</b><span>Copies bought</span></div><div class="stat"><b>' + usd(T.cents) + '</b><span>Revenue (price × copies bought)</span></div></div>' + chart()
    + (SALES.releases.length ? '<table class="gap"><thead><tr><th>Release</th><th class="n">Copies</th><th class="n">Bought</th><th class="n">Revenue</th></tr></thead><tbody>' + SALES.releases.map(function (r) { return '<tr><td>' + esc(r.title) + '</td><td class="n">' + r.copies + '</td><td class="n">' + r.sold + '</td><td class="n">' + usd(r.cents) + '</td></tr>'; }).join('') + '</tbody></table>' : '') + '</div>'
    + '<div class="card"><div class="row"><h2 class="grow">Your releases</h2>' + (ME.partner ? '<button class="main" data-a="new">New release</button>' : '') + '</div>'
    + (RELS.length ? RELS.map(function (r) { return '<div class="rel"><span class="th" style="' + (r.cover ? 'background-image:url(&quot;' + esc(r.cover) + '&quot;)' : '') + '"></span><span class="t"><b>' + esc(r.title) + '</b><span class="faint small">' + esc(r.artist) + (r.edition ? ' · ' + esc(r.edition) : '') + (r.vinylkit ? ' · Vinyl' : '') + (r.cdkit ? ' · CD' : '') + '</span></span>' + (r.down ? '<span class="badge bad">Taken down</span>' : r.listed ? '<span class="badge ok">In the Store</span>' : '<span class="badge">Draft</span>') + '<button class="sm" data-a="open" data-id="' + esc(r.id) + '">Edit</button></div>'; }).join('') : '<p class="faint">' + (ME.partner ? 'Nothing yet. Make your first release.' : 'You have no releases yet.') + '</p>') + '</div>';
}
document.addEventListener('click', function (e) { var b = e.target.closest('[data-a]'); if (!b || b.disabled) return; var a = b.dataset.a, id = b.dataset.id, k = b.dataset.k; ACT[a] && ACT[a](id, k, b); });

/* ---------- new release ---------- */
function drawNew() { var who = ''; $('#view').innerHTML = '<p class="crumb"><a data-a="home">Music Store for Artists</a> › New release</p><div class="card"><h2>New release</h2><p class="faint">It starts as a draft. Add the cover and songs, then publish it.</p><label for="n-title">Title</label><input id="n-title" maxlength="200" autocomplete="off"><label for="n-artist">Artist name</label><input id="n-artist" maxlength="200" autocomplete="off" value="' + esc(who) + '">'
  + '<div class="busy gap" id="busy" role="status" hidden></div><div class="msg" id="msg"></div><div class="row gap"><button class="main" data-a="create">Create the draft</button><button data-a="home">Cancel</button></div></div>' + impCard(); hookImp(); IMP = null;
  var f = RELS[0]; if (f && !$('#n-artist').value) $('#n-artist').value = f.artist; $('#n-title').focus(); }

/* ---------- edit ---------- */
function rel() { return RELS.filter(function (r) { return r.id === OPEN; })[0]; }
function kitRow(kind, K, label, hint) { return '<div class="fmt"><div><b>' + label + '</b><div class="faint small">' + (K ? K.keys.length + ' panel' + (K.keys.length === 1 ? '' : 's') + ' attached' : 'None yet') + '</div></div><div class="grow small faint">' + hint + '</div><button class="sm" data-a="kit" data-k="' + kind + '">' + (K ? 'Replace' : 'Add') + ' ' + (kind === 'cd' ? 'CD' : 'vinyl') + '</button>' + (K ? '<button class="sm danger" data-a="kitx" data-k="' + kind + '">Remove</button>' : '') + '<input type="file" id="kit-' + kind + '" accept="image/png,image/jpeg,.zip,application/zip" multiple hidden></div>'; }
function drawEdit() {
  var r = rel(); if (!r) { $('#view').innerHTML = '<div class="card">That release is not here. <a data-a="home">Back</a></div>'; return; }
  var audio = (r.files || []).filter(function (f) { return AUDIO.test(f); }), fam = RELS.filter(function (x) { return x.id !== r.id && r.family && (x.family === r.family || x.id === r.family); }), root = r.family && RELS.filter(function (x) { return x.id === r.family; })[0];
  var editions = (root && root.id !== r.id ? [root] : []).concat(fam.filter(function (x) { return !root || x.id !== root.id; }));
  $('#view').innerHTML = '<p class="crumb"><a data-a="home">Music Store for Artists</a> › ' + esc(r.title) + '</p>'
    + '<div class="row"><h1 class="grow">' + esc(r.title) + '</h1>' + (r.down ? '<span class="badge bad">Taken down</span>' : r.listed ? '<span class="badge ok">In the Store</span>' : '<span class="badge">Draft</span>') + '</div>'
    + (r.down ? '<p class="msg bad">Compass took this release down' + (r.down.note ? ': ' + esc(r.down.note) : '') + '. Contact support to put it back.</p>' : '')
    + '<div class="busy" id="busy" role="status" hidden></div><div class="msg" id="msg" role="status"></div>'
    + '<div class="card edit"><div><div class="cv" style="' + (r.cover ? 'background-image:url(&quot;' + esc(r.cover) + '&quot;)' : '') + '"></div><button class="sm" data-a="cover">' + (r.cover ? 'Change cover' : 'Add cover') + '</button><input type="file" id="cover-f" accept="image/jpeg,image/png,image/webp,image/gif" hidden></div>'
    + '<div><label for="e-title">Title</label><input id="e-title" maxlength="200" value="' + esc(r.title) + '"><label for="e-artist">Artist name</label><input id="e-artist" maxlength="200" value="' + esc(r.artist) + '">'
    + '<label for="e-released">Release date <span class="faint small">(optional: the day it came out or comes out, e.g. 2001-09-11)</span></label><input id="e-released" type="date" min="1900-01-01" max="2099-12-31" value="' + esc(r.released || '') + '">'
    + '<div class="two"><div><label for="e-price">Price (USD)</label><input id="e-price" inputmode="decimal" value="' + (r.free ? '' : (r.price / 100).toFixed(2)) + '"' + (r.free ? ' disabled' : '') + '></div><div><label for="e-size">Copies (empty = unlimited)</label><input id="e-size" inputmode="numeric" value="' + (r.size == null ? '' : r.size) + '"></div></div>'
    + '<label class="chk"><input type="checkbox" id="e-free"' + (r.free ? ' checked' : '') + '> Free</label><label class="chk"><input type="checkbox" id="e-keep"' + (r.keepOlder !== false ? ' checked' : '') + '> Listeners can keep older versions of songs I replace (free releases; the default for each replacement)</label><label for="e-desc">Description</label><textarea id="e-desc" maxlength="2000">' + esc(r.description) + '</textarea><div class="row gap"><button class="main" data-a="save">Save details</button></div></div></div>'
    + impCard()
    + '<div class="card"><h2>Songs <span class="faint small">' + audio.length + '</span></h2><p class="faint small">Add bonus tracks any time. Songs are WAV, MP3, M4A, AAC, FLAC, OGG, OPUS or AIFF. Replace swaps in a new file for a song: the old file is kept as an earlier version, never overwritten.</p><ol class="songs gap">'
    + (audio.map(function (n, i) { return '<li>' + (REN === i ? '<input id="ren" maxlength="150" value="' + esc(stitle(r, n)) + '" aria-label="Song title"><button class="sm main" data-a="rensave" data-id="' + i + '">Save</button><button class="sm" data-a="ren" data-id="-1">Cancel</button>'
      : '<span class="n">' + (i + 1) + '</span><span class="t">' + esc(stitle(r, n)) + '</span><button class="sm" data-a="up" data-id="' + i + '"' + (i ? '' : ' disabled') + ' aria-label="Move up">Up</button><button class="sm" data-a="down" data-id="' + i + '"' + (i < audio.length - 1 ? '' : ' disabled') + ' aria-label="Move down">Down</button><button class="sm" data-a="ren" data-id="' + i + '">Rename</button><button class="sm" data-a="rep" data-id="' + i + '" aria-label="Replace the song file">Replace</button>' + (VERS[n] ? '<button class="sm" data-a="vers" data-id="' + i + '" aria-expanded="' + (VOPEN === i) + '">Versions (' + VERS[n].length + ')</button>' : '') + '<button class="sm danger" data-a="del" data-id="' + i + '">Remove</button>') + '</li>' + (REP && REP.i === i ? repPanel(r, n) : '') + (VOPEN === i && VERS[n] ? versPanel(n) : ''); }).join('') || '<li class="faint">No songs yet.</li>')
    + '</ol><div class="row gap"><button class="sm" data-a="songs">Add songs</button><input type="file" id="songs-f" accept=".wav,.mp3,.m4a,.aac,.flac,.ogg,.opus,.aif,.aiff,audio/*" multiple hidden></div></div>'
    + '<div class="card"><h2>Formats</h2><p class="faint small">Digital comes with every release. Add a CD, a vinyl or both: buyers and owners see them in the Store and the CD Player. Upload the panels you export from the CD Creator (Export kit: PNG or JPEG files, or the kit .zip).</p>'
    + kitRow('cd', r.cdkit, 'CD', 'Booklet front, booklet inside, tray card, under the tray, disc face.') + kitRow('vinyl', r.vinylkit, 'Vinyl', 'Sleeve front, back and spine, inner sleeve (both sides), label side A and B.') + '</div>'
    + packsCard()
    + '<div class="card"><h2>Hides and removals</h2><div id="rmv"><p class="faint small">Loading…</p></div></div>'
    + '<div class="card"><h2>Family</h2><p class="faint small">' + (editions.length ? 'Editions of this album: ' + editions.map(function (x) { return '<a data-a="open" data-id="' + esc(x.id) + '">' + esc(x.title) + '</a>'; }).join(', ') + '. ' : '') + 'A deluxe or a sequel starts as a new draft with this release\'s cover and details.</p><div class="row gap"><button class="sm" data-a="fam" data-k="deluxe">Make a deluxe</button><button class="sm" data-a="fam" data-k="sequel">New sequel</button></div></div>'
    + '<div class="card"><h2>Music Store</h2>' + pubBox(r) + '</div>';
  hookImp(); drawImp(); drawPacks(); loadVers(r.id); loadRmv(r.id);
  var rf = $('#rep-f'); if (rf) rf.onchange = function () { REP.file = rf.files[0] || null; rf.value = ''; var l = $('#rep-name'); if (l) l.textContent = REP.file ? REP.file.name + ' (' + fmtMB(REP.file.size) + ')' : 'No file chosen'; };
  var rk = $('#rep-keep'); if (rk) rk.onchange = function () { REP.keep = rk.checked; $('#rep-line').textContent = repLine(r, rk.checked); };
  var c = $('#cover-f'); if (c) c.onchange = function () { var f = c.files[0]; c.value = ''; if (f) doCover(f); };
  var s = $('#songs-f'); if (s) s.onchange = function () { var fs = Array.prototype.slice.call(s.files); s.value = ''; if (fs.length) doSongs(fs); };
  ['cd', 'vinyl'].forEach(function (kd) { var k = $('#kit-' + kd); if (k) k.onchange = function () { var fs = Array.prototype.slice.call(k.files); k.value = ''; if (fs.length) doKit(kd, fs); }; });
  var fr = $('#e-free'); if (fr) fr.onchange = function () { $('#e-price').disabled = fr.checked; };
}
function pubBox(r) {
  if (r.down) return '<p class="faint">Taken down by Compass.</p>';
  if (r.listed) return '<div class="row"><span class="badge ok">In the Store</span><button data-a="unlist">Take it out of the Store</button></div>';
  var del = !(r.minted > 0) ? '<button class="sm danger" data-a="rm">Delete this draft</button>' : '';
  if (!ME.partner) return '<p class="faint">Only Partners can put a release in the Store.' + (ME.canApply ? ' Apply on the home page.' : '') + '</p><div class="row">' + del + '</div>';
  if (!PUB) return '<div class="row"><button class="main" data-a="pub">Put it in the Store</button>' + del + '</div>';
  return '<b>Confirm it is you</b><p class="faint small">Enter your PIN (the one for Messages). If it has been a few minutes, you will be asked to sign in with Google again first.</p><label for="pin">PIN</label><input id="pin" type="password" inputmode="numeric" autocomplete="off" maxlength="12" style="max-width:220px"><div class="msg bad" id="pinmsg">' + esc(PUB.err || '') + '</div><div class="row gap"><button class="main" data-a="pubgo">Put it in the Store</button><button data-a="pubx">Cancel</button></div>';
}


/* ---------- replacing a song after release: every replacement is kept as a version ---------- */
function repLine(r, keep) {
  if (!r.free) return 'Paid release: everyone who bought a copy keeps every version they had, and can switch between them. Nobody loses the older version.';
  return keep ? 'Free release, older versions kept: listeners get the new version and can switch back to any older one.' : 'Free release, older versions not kept: listeners get the new version, and the older ones are removed from their libraries. Compass keeps them for you.';
}
function repPanel(r, n) {
  return '<li class="rep"><div style="flex:1;min-width:0"><b>Replace "' + esc(song(n)) + '"</b><div class="faint small">The new file must be ' + esc((n.match(/\.[^.]+$/) || [''])[0].toUpperCase().slice(1)) + ' like the current one. The current file stays as an earlier version.</div>'
    + '<div class="row gap"><button class="sm" data-a="repfile">Choose the new file</button><span id="rep-name" class="small faint">' + (REP.file ? esc(REP.file.name) : 'No file chosen') + '</span><input type="file" id="rep-f" accept="' + esc((n.match(/\.[^.]+$/) || [''])[0]) + '" hidden></div>'
    + '<label for="rep-note">Short note (what changed)</label><input id="rep-note" maxlength="140" placeholder="Louder master, fixed a click…" value="' + esc(REP.note || '') + '">'
    + (r.free ? '<label class="chk"><input type="checkbox" id="rep-keep"' + (REP.keep ? ' checked' : '') + '> Listeners can keep older versions (this replacement)</label>' : '')
    + '<p class="small" id="rep-line" style="font-weight:700;margin:10px 0 0">' + esc(repLine(r, !!REP.keep)) + '</p>'
    + '<div class="row gap"><button class="main sm" data-a="repgo">Replace song</button><button class="sm" data-a="repx">Cancel</button></div></div></li>';
}
function versPanel(n) {
  return '<li class="rep"><div style="flex:1;min-width:0"><b>Versions</b><ol style="margin:6px 0 0;padding-left:22px">' + (VERS[n] || []).map(function (v) { return '<li style="display:list-item;border:0;background:none;padding:2px 0">' + esc(new Date(v.at).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' })) + ' · ' + esc(v.note || 'No note') + (v.down ? ' <span class="badge bad">Taken down by Compass</span>' : '') + (v.keepOlder === false ? ' <span class="badge">Older versions not kept</span>' : '') + '</li>'; }).join('') + '</ol></div></li>';
}
var RMW = { dont_listen: "I don't listen to it", mistake: 'I got it by mistake', too_many: 'Too many albums', dislike: "I don't like it", other: 'Other', none: 'No reason given' };
function rmDur(x) { x = Math.round(x || 0); var h = Math.floor(x / 3600), m = Math.floor(x % 3600 / 60); return h ? h + 'h ' + m + 'm' : m ? m + 'm' : x + 's'; }
/* hides and removals of this release: totals only, never who (GET /v1/me/releases/:id/removals) */
async function loadRmv(id) { var box = $('#rmv'); if (!box) return; try { var d = await api('/v1/me/releases/' + encodeURIComponent(id) + '/removals'); if (OPEN !== id || !$('#rmv')) return; box = $('#rmv');
    if (!d.removals && !d.hides) { box.innerHTML = '<p class="faint small">Nobody has hidden or removed this release. Owners keep their copy either way: a hidden or removed album can be put back.</p>'; return; }
    var rs = Object.keys(RMW).filter(function (k) { return d.reasons[k]; }).map(function (k) { return '<li style="display:list-item;border:0;background:none;padding:2px 0">' + esc(RMW[k]) + ': <b>' + d.reasons[k] + '</b> <span class="faint">(' + Math.round(d.reasons[k] / d.removals * 100) + '%)</span></li>'; }).join('');
    box.innerHTML = '<p class="small"><b>' + d.removals + '</b> removed from a library · <b>' + d.hides + '</b> hidden · <b>' + d.restores + '</b> put back</p>'
      + (d.removals ? '<p class="small">Before removing it, people had listened for <b>' + rmDur(d.avgListenSecs) + '</b> on average (' + d.avgPlays + ' plays, ' + d.avgSongsPlayed + ' songs played), after <b>' + Math.round(d.avgDaysOwned) + '</b> days. ' + d.neverPlayedPct + '% never played it.</p><p class="small" style="margin-bottom:0">Why they removed it</p><ul style="margin:4px 0 0;padding-left:22px">' + rs + '</ul>' : '')
      + '<p class="faint small">Totals only. You never see who, and owners keep their copy.</p>'; } catch (e) { var b = $('#rmv'); if (b) b.innerHTML = '<p class="faint small">' + esc(e.message) + '</p>'; } }
async function loadVers(id, quiet) { try { var d = await api('/v1/me/releases/' + encodeURIComponent(id) + '/versions'), m = {}; (d.songs || []).forEach(function (s) { m[s.song] = s.versions; }); var j = JSON.stringify(m); if (j !== VJ && OPEN === id) { VJ = j; VERS = m; if (!quiet) { var km = $('#msg'), kt = km && km.textContent, kc = km && km.className; drawEdit(); km = $('#msg'); if (kt && km && !km.textContent) { km.textContent = kt; km.className = kc; } } /* keep a message just said ("12 songs added") */ } } catch (e) { } }
async function replaceSong(id, name, f, note, keep) { var base = '/v1/me/releases/' + encodeURIComponent(id), P = 5 * 1024 * 1024, o = { name: name, note: note, keepOlder: keep };
  if (f.size <= 8e6) return api(base + '/replace', { body: Object.assign({ data: (await dataUrl(f)).split(',')[1] }, o) });
  var st = await api(base + '/replace/mpu', { body: { name: name } }), parts = [], total = Math.ceil(f.size / P);
  try { for (var n = 1; n <= total; n++) { busy('Part ' + n + ' of ' + total + '…'); var pr = await api(base + '/replace/mpu/' + n, { body: { name: name, vid: st.vid, uploadId: st.uploadId, data: (await dataUrl(f.slice((n - 1) * P, n * P))).split(',')[1] } }); parts.push({ partNumber: pr.partNumber, etag: pr.etag }); }
    return await api(base + '/replace/mpu/done', { body: Object.assign({ vid: st.vid, uploadId: st.uploadId, parts: parts }, o) }); } catch (e) { await api(base + '/replace/mpu/abort', { body: { name: name, vid: st.vid, uploadId: st.uploadId } }).catch(function () { }); throw e; } }

/* ---------- actions ---------- */
async function guard(label, fn) { busy(label); try { await fn(); } catch (e) { CANCEL = null; busy(''); say(e.stopped ? 'Stopped.' : e.message, !e.stopped); return; } CANCEL = null; busy(''); }
/* a job that can be stopped: Cancel aborts the request in flight and the next step throws { stopped } */
function job() { var j = { off: false, ac: new AbortController() }; CANCEL = function () { j.off = true; j.ac.abort(); CANCEL = null; busy('Stopping…'); }; j.check = function () { if (j.off) { var e = new Error('Stopped'); e.stopped = true; throw e; } }; busy(($('#busy .bt') || {}).textContent || 'Working…'); return j; }
var tick = function () { return new Promise(function (r) { setTimeout(r, 0); }); };
var ACT = {
  home: function () { go('#/'); }, new: function () { go('#/new'); }, open: function (id) { go('#/r/' + encodeURIComponent(id)); },
  apply: function (id, k, b) { b.disabled = true; api('/v1/me/partner/apply', { body: { note: ($('#app-note') || {}).value || '' } }).then(function () { return boot(); }).catch(function (e) { say(e.message, true); b.disabled = false; }); },
  create: function () { var t = $('#n-title').value.trim(), a = $('#n-artist').value.trim(); if (!t || !a) return say('Give it a title and an artist name', true);
    guard('Making the draft…', async function () { var r = await api('/v1/me/releases', { body: { title: t, artist: a } }); await reload(); go('#/r/' + encodeURIComponent(r.release.id)); }); },
  save: function () { var r = rel(), free = $('#e-free').checked, c = Math.round(parseFloat(($('#e-price').value || '0').replace(/[$,\s]/g, '')) * 100), sz = $('#e-size').value.trim();
    if (!free && !(c > 0)) return say('Set a price, or tick Free', true); if (sz && !(+sz >= 1)) return say('Copies is a number, or empty for unlimited', true);
    guard('Saving…', async function () { await api('/v1/me/releases/' + encodeURIComponent(r.id), { body: { title: $('#e-title').value, artist: $('#e-artist').value, released: $('#e-released').value || null, description: $('#e-desc').value, free: free, price: free ? 0 : c, size: sz ? +sz : null, keepOlder: $('#e-keep').checked } }); await reload(); drawEdit(); say('Saved'); }); },
  cover: function () { $('#cover-f').click(); }, songs: function () { $('#songs-f').click(); }, kit: function (id, k) { $('#kit-' + k).click(); },
  up: function (i) { move(+i, -1); }, down: function (i) { move(+i, 1); },
  ren: function (i) { REN = +i; drawEdit(); var x = $('#ren'); if (x) { x.focus(); x.select(); } },
  rensave: function (i) { var r = rel(), from = (r.files || []).filter(function (f) { return AUDIO.test(f); })[+i], t = ($('#ren').value || '').replace(/[\\/]/g, '').trim(); if (!from || !t) return; var pre = (from.match(/^\d+\s*[-.]?\s*/) || [''])[0], to = pre + t + (from.match(/\.[^.]+$/) || [''])[0]; REN = -1;
    if (to === from) return drawEdit(); guard('Renaming…', async function () { await api('/v1/me/releases/' + encodeURIComponent(r.id) + '/file/rename', { body: { from: from, to: to } }); await reload(); drawEdit(); }); },
  del: function (i) { var r = rel(), name = (r.files || []).filter(function (f) { return AUDIO.test(f); })[+i]; if (!name || !confirm('Remove "' + song(name) + '" from this release?')) return; guard('Removing…', async function () { await api('/v1/me/releases/' + encodeURIComponent(r.id) + '/file/delete', { body: { name: name } }); await reload(); drawEdit(); }); },
  rep: function (i) { var r = rel(); REP = { i: +i, file: null, note: '', keep: r.keepOlder !== false }; VOPEN = -1; drawEdit(); }, repx: function () { REP = null; drawEdit(); }, repfile: function () { $('#rep-f').click(); },
  vers: function (i) { VOPEN = VOPEN === +i ? -1 : +i; REP = null; drawEdit(); },
  repgo: function () { var r = rel(), name = (r.files || []).filter(function (f) { return AUDIO.test(f); })[REP.i], note = ($('#rep-note').value || '').trim(), keep = r.free ? $('#rep-keep').checked : true;
    if (!REP.file) return say('Choose the new file first', true); if (!AUDIO.test(REP.file.name) || (REP.file.name.match(/\.[^.]+$/) || [''])[0].toLowerCase() !== (name.match(/\.[^.]+$/) || [''])[0].toLowerCase()) return say('The new file must be ' + (name.match(/\.[^.]+$/) || [''])[0].toUpperCase().slice(1) + ', the same kind as the current one', true);
    var f = REP.file; guard('Replacing…', async function () { await replaceSong(r.id, name, f, note, keep); REP = null; await loadVers(r.id, true); await reload(); drawEdit(); say('"' + song(name) + '" was replaced. The old file is kept as an earlier version.'); }); },
  kitx: function (id, k) { if (!confirm('Remove the ' + (k === 'cd' ? 'CD' : 'vinyl') + ' design from this release?')) return; var r = rel(); guard('Removing…', async function () { await api('/v1/me/releases/' + encodeURIComponent(r.id) + '/kit/' + k, { method: 'DELETE' }); await reload(); drawEdit(); }); },
  fam: function (id, k) { var r = rel(); guard('Making the ' + k + '…', async function () { var d = await api('/v1/me/releases', { body: { from: r.id, edition: k } }); await reload(); go('#/r/' + encodeURIComponent(d.release.id)); }); },
  pub: function () { PUB = { err: '' }; drawEdit(); var x = $('#pin'); if (x) x.focus(); }, pubx: function () { PUB = null; drawEdit(); }, pubgo: function () { publish(); },
  unlist: function () { var r = rel(); guard('Taking it out…', async function () { await api('/v1/me/releases/' + encodeURIComponent(r.id) + '/unlist', { body: {} }); await reload(); drawEdit(); say('It is out of the Store'); }); },
  rm: function () { var r = rel(); if (!confirm('Delete this draft and its files?')) return; guard('Deleting…', async function () { await api('/v1/me/releases/' + encodeURIComponent(r.id), { method: 'DELETE' }); await reload(); go('#/'); }); }
};
function move(i, d) { var r = rel(), au = (r.files || []).filter(function (f) { return AUDIO.test(f); }), j = i + d; if (j < 0 || j >= au.length) return; var t = au[i]; au[i] = au[j]; au[j] = t; var n = 0;
  guard('Saving the order…', async function () { await api('/v1/me/releases/' + encodeURIComponent(r.id) + '/tracklist', { body: { order: (r.files || []).map(function (f) { return AUDIO.test(f) ? au[n++] : f; }) } }); await reload(); drawEdit(); }); }
async function doCover(f) { if (f.type === 'image/gif' ? f.size > 15e6 : f.size > 8e6) return say(f.type === 'image/gif' ? 'GIF covers can be up to 15 MB' : 'Keep the cover under 8 MB', true); var r = rel(); guard('Uploading the cover…', async function () { await api('/v1/me/releases/' + encodeURIComponent(r.id) + '/cover', { body: { data: await dataUrl(f) } }); await reload(); drawEdit(); say('Cover saved'); }); }
async function uploadSong(id, f, name, J, label) { // f: a File or Blob (a zip entry is a slice of the zip: nothing is copied); sent as raw bytes, 5 MiB at a time
  var base = '/v1/me/releases/' + encodeURIComponent(id), P = 5 * 1024 * 1024, sig = J && J.ac.signal, q = function (o) { return '?' + Object.keys(o).map(function (k) { return k + '=' + encodeURIComponent(o[k]); }).join('&'); }; name = name || f.name;
  if (f.size <= 8e6) { busy((label || name) + '…'); return api(base + '/file' + q({ name: name }), { raw: f, signal: sig }); }
  var st = await api(base + '/mpu', { body: { name: name } }), parts = [], total = Math.ceil(f.size / P);
  try { for (var n = 1; n <= total; n++) { if (J) J.check(); busy((label || name) + ': ' + Math.floor((n - 1) * 100 / total) + '% (part ' + n + ' of ' + total + ')…'); var pr = await api(base + '/mpu/' + n + q({ name: name, uploadId: st.uploadId }), { raw: f.slice((n - 1) * P, n * P), signal: sig }); parts.push({ partNumber: pr.partNumber, etag: pr.etag }); }
    if (J) J.check();
    await api(base + '/mpu/done', { body: { name: name, uploadId: st.uploadId, parts: parts } }); } catch (e) { await api(base + '/mpu/abort', { body: { name: name, uploadId: st.uploadId } }).catch(function () { }); if (J && J.off) e.stopped = true; throw e; } }
async function doSongs(files) { var r = rel(), list = files.filter(function (f) { return AUDIO.test(f.name); }); if (!list.length) return say('Choose song files (WAV, MP3, M4A, AAC, FLAC, OGG, OPUS or AIFF)', true);
  list.sort(function (a, b) { return a.name.localeCompare(b.name, undefined, { numeric: true }); });
  guard('Uploading…', async function () { for (var i = 0; i < list.length; i++) { busy('Uploading ' + list[i].name + ' (' + (i + 1) + ' of ' + list.length + ')…'); await uploadSong(r.id, list[i]); } await reload(); drawEdit(); say(list.length + ' song' + (list.length === 1 ? '' : 's') + ' added'); }); }

/* the CD Creator's kit files are named like "3 Sleeve front.png" (or the panel key, like vFront.png); a zip is opened and read the same way */
var NAMES = { cd: { front: 'front', 'booklet front': 'front', inside: 'inside', 'booklet inside': 'inside', tray: 'tray', 'tray card': 'tray', trayin: 'trayIn', 'under the tray': 'trayIn', disc: 'disc', 'disc face': 'disc' },
  vinyl: { vfront: 'vFront', 'sleeve front': 'vFront', vback: 'vBack', 'sleeve back': 'vBack', vspine: 'vSpine', 'sleeve spine': 'vSpine', vinner: 'vInner', 'inner sleeve': 'vInner', vinnerb: 'vInnerB', 'inner sleeve back': 'vInnerB', vlabela: 'vLabelA', 'label, side a': 'vLabelA', vlabelb: 'vLabelB', 'label, side b': 'vLabelB' } };
var panelKey = function (kind, name) { var b = name.split('/').pop().replace(/\.[a-z0-9]+$/i, '').replace(/^\s*\d+\s*[-.]?\s*/, '').replace(/\s*\(.*\)\s*$/, '').trim().toLowerCase(); return NAMES[kind][b] || null; };
async function toPng(blob) { var bmp = await createImageBitmap(blob), sc = Math.min(1, 2048 / Math.max(bmp.width, bmp.height)), cv = document.createElement('canvas'); cv.width = Math.round(bmp.width * sc); cv.height = Math.round(bmp.height * sc); cv.getContext('2d').drawImage(bmp, 0, 0, cv.width, cv.height); // the Store needs a screen-size picture, not a print file
  return new Promise(function (r) { cv.toBlob(r, 'image/png'); }); }
async function doKit(kind, files) {
  var r = rel(), panels = {}, skipped = [];
  guard('Reading the files…', async function () {
    var all = []; for (var i = 0; i < files.length; i++) { var f = files[i]; if (/\.zip$/i.test(f.name)) { var z = await zipOpen(f), ims = z.entries.filter(function (e) { return !e.dir && /\.(png|jpe?g)$/i.test(e.name) && !/__MACOSX/.test(e.name) && e.size < 80e6; }); for (var j = 0; j < ims.length; j++) { all.push([ims[j].name, await zipBlob(z, ims[j])]); await tick(); } } else if (/\.(png|jpe?g)$/i.test(f.name)) all.push([f.name, f]); }
    all.forEach(function (x) { var k = panelKey(kind, x[0]); if (k) panels[k] = x[1]; else skipped.push(x[0].split('/').pop()); });
    var keys = Object.keys(panels); if (!keys.length) throw new Error('No panels found. Name the files like the CD Creator does (for vinyl: Sleeve front, Sleeve back, Sleeve spine, Inner sleeve, Inner sleeve back, Label side A, Label side B).');
    var base = '/v1/me/releases/' + encodeURIComponent(r.id) + '/kit/' + kind; await api(base, { method: 'DELETE' }).catch(function () { });
    for (var n = 0; n < keys.length; n++) { busy('Uploading ' + keys[n] + ' (' + (n + 1) + ' of ' + keys.length + ')…'); await api(base + '/' + keys[n], { method: 'PUT', body: { data: await dataUrl(await toPng(panels[keys[n]])) } }); }
    await api(base, { body: { bleed: kind === 'vinyl' ? 3.175 : 3.175, fmt: kind === 'vinyl' ? 'vinyl' : 'cd100', caseType: 'jewel' } }); await reload(); drawEdit(); say((kind === 'vinyl' ? 'Vinyl' : 'CD') + ' design attached: ' + keys.length + ' panel' + (keys.length === 1 ? '' : 's') + (skipped.length ? '. Not used: ' + skipped.join(', ') : '')); }); }

/* ---------- import: a release zip, or a project from my Compass cloud library. Shows what it found first; nothing is saved until "Add to this release" ---------- */
var IMP = null, NAT = function (a, b) { return a.localeCompare(b, undefined, { numeric: true }); }, MAXSONG = 5 * 1024 * 1024 * 60, IMGX = /\.(png|jpe?g|webp)$/i;
var nm1 = function (t) { return String(t || '').replace(/[\\/:*?"<>|]/g, '').replace(/\s+/g, ' ').trim(); }, norm = function (t) { return String(t || '').toLowerCase().replace(/[^a-z0-9]+/g, ''); };
var fmtMB = function (n) { return n >= 1e6 ? (n / 1e6).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1e3)) + ' KB'; };
function id3(buf) { // title, artist, album and track number from an MP3's ID3v2 tag
  var u = new Uint8Array(buf), o = {}; if (u.length < 10 || u[0] !== 73 || u[1] !== 68 || u[2] !== 51) return o;
  var ver = u[3], sz = ((u[6] & 127) << 21) | ((u[7] & 127) << 14) | ((u[8] & 127) << 7) | (u[9] & 127), p = 10, end = Math.min(u.length, 10 + sz);
  while (p + 11 <= end) { var id = String.fromCharCode(u[p], u[p + 1], u[p + 2], u[p + 3]); if (!/^[A-Z0-9]{4}$/.test(id)) break;
    var n = ver === 4 ? ((u[p + 4] & 127) << 21) | ((u[p + 5] & 127) << 14) | ((u[p + 6] & 127) << 7) | (u[p + 7] & 127) : ((u[p + 4] << 24) | (u[p + 5] << 16) | (u[p + 6] << 8) | u[p + 7]) >>> 0;
    if (n <= 1 || p + 10 + n > end) break; var enc = u[p + 10], t = ''; try { t = new TextDecoder(enc === 1 ? 'utf-16' : enc === 2 ? 'utf-16be' : enc === 3 ? 'utf-8' : 'iso-8859-1').decode(u.subarray(p + 11, p + 10 + n)).replace(/\0+$/, '').replace(/^﻿/, '').trim(); } catch (e) { }
    if (id === 'TIT2') o.title = t; else if (id === 'TPE1') o.artist = t; else if (id === 'TPE2') o.aartist = t; else if (id === 'TALB') o.album = t; else if (id === 'TRCK') o.track = parseInt(t, 10) || 0;
    p += 10 + n; }
  return o; }
function tracklistOf(text, isJson) { // a tracklist text file (one song per line, "Title:" / "Artist:" lines allowed) or JSON ({title, artist, tracks: [...]})
  var out = [], meta = {};
  if (isJson) { var j; try { j = JSON.parse(text); } catch (e) { return null; } var arr = Array.isArray(j) ? j : (j.tracks || j.songs || j.tracklist || []); if (!Array.isArray(j)) { meta.title = j.title || j.album || j.name; meta.artist = j.artist; }
    arr.forEach(function (x) { var t = typeof x === 'string' ? x : x && (x.title || x.name || x.file); if (t) out.push(String(t)); }); }
  else text.split(/\r?\n/).forEach(function (l) { var m = /^\s*(title|album)\s*[:=]\s*(.+)$/i.exec(l), a = /^\s*artist\s*[:=]\s*(.+)$/i.exec(l); if (m) { meta.title = m[2].trim(); return; } if (a) { meta.artist = a[1].trim(); return; }
    l = l.replace(/^\s*\d{1,3}\s*[-.):]?\s+/, '').replace(/\s+\d{1,2}:\d{2}\s*$/, '').trim(); if (l && !/^(track ?list|tracks|songs)\s*:?$/i.test(l)) out.push(l); });
  return out.length || meta.title || meta.artist ? { list: out, meta: meta } : null; }
function folderMeta(n) { var t = String(n || '').replace(/\.zip$/i, '').replace(/[_]+/g, ' ').replace(/\s+/g, ' ').trim(), m = /^(.+?)\s+[-–—]\s+(.+)$/.exec(t); return m ? { artist: m[1].trim(), title: m[2].trim() } : { artist: '', title: t }; }
/* a zip is read in place: only its directory (at the end of the file) is loaded. A song stored in the zip is a slice of the zip file (nothing copied);
   a compressed one is unpacked as a stream. Big release zips (GBs of WAVs) never sit in memory and the page keeps responding. */
var ZBAD = "That file isn't a zip, or it is damaged (maybe it didn't finish downloading). Make the zip again and try once more.";
async function zipOpen(file) {
  if (!file || file.size < 22) throw new Error(ZBAD);
  var u32 = function (v, o) { return v.getUint32(o, true); }, u16 = function (v, o) { return v.getUint16(o, true); }, big = function (v, o) { return u32(v, o) + u32(v, o + 4) * 4294967296; };
  var tl = Math.min(file.size, 65557 + 20), t0 = file.size - tl, tv = new DataView(await file.slice(t0).arrayBuffer()), e = -1;
  for (var i = tv.byteLength - 22; i >= 0; i--) if (u32(tv, i) === 0x06054b50) { e = i; break; }
  if (e < 0) throw new Error(ZBAD);
  var count = u16(tv, e + 10), cdSize = u32(tv, e + 12), cdOff = u32(tv, e + 16), end = t0 + e;
  if (e >= 20 && u32(tv, e - 20) === 0x07064b50) { var zo = big(tv, e - 12); if (zo + 56 <= file.size) { var zv = new DataView(await file.slice(zo, zo + 56).arrayBuffer()); if (u32(zv, 0) === 0x06064b50) { count = big(zv, 32); cdSize = big(zv, 40); cdOff = big(zv, 48); end = zo; } } }
  var shift = end - cdSize - cdOff; // data before the zip (a self-extracting stub): every offset moves by the same amount
  if (shift < 0 || cdSize > 64e6 || count > 200000 || end - cdSize < 0) throw new Error(ZBAD);
  var cv = new DataView(await file.slice(end - cdSize, end).arrayBuffer()), p = 0, out = [], utf = new TextDecoder('utf-8', { fatal: true }), lat = new TextDecoder('windows-1252');
  for (var n = 0; n < count; n++) {
    if (p + 46 > cv.byteLength || u32(cv, p) !== 0x02014b50) throw new Error(ZBAD);
    var fl = u16(cv, p + 8), m = u16(cv, p + 10), cs = u32(cv, p + 20), us = u32(cv, p + 24), nl = u16(cv, p + 28), xl = u16(cv, p + 30), kl = u16(cv, p + 32), lo = u32(cv, p + 42);
    var nb = new Uint8Array(cv.buffer, p + 46, nl), name; try { name = utf.decode(nb); } catch (er) { name = lat.decode(nb); }
    for (var q = p + 46 + nl, qe = q + xl; q + 4 <= qe; ) { var id = u16(cv, q), sz = u16(cv, q + 2), r = q + 4; if (id === 1) { if (us === 0xffffffff && r + 8 <= qe) { us = big(cv, r); r += 8; } if (cs === 0xffffffff && r + 8 <= qe) { cs = big(cv, r); r += 8; } if (lo === 0xffffffff && r + 8 <= qe) { lo = big(cv, r); } } q += 4 + sz; }
    name = name.replace(/\\/g, '/'); out.push({ name: name, dir: /\/$/.test(name), method: m, enc: !!(fl & 1), csize: cs, size: us, off: lo + shift });
    p += 46 + nl + xl + kl; }
  return { file: file, entries: out }; }
async function zipBlob(z, ent, type, J) { // one entry as a Blob
  var base = ent.name.split('/').pop(), dmg = new Error('"' + base + '" in the zip is damaged. Make the zip again and try once more.');
  if (ent.enc) throw new Error('"' + base + '" in the zip is password-protected. Make the zip without a password.');
  if (ent.off + 30 > z.file.size) throw dmg; var h = new DataView(await z.file.slice(ent.off, ent.off + 30).arrayBuffer()); if (h.getUint32(0, true) !== 0x04034b50) throw dmg;
  var s = ent.off + 30 + h.getUint16(26, true) + h.getUint16(28, true); if (s + ent.csize > z.file.size) throw dmg; var raw = z.file.slice(s, s + ent.csize);
  if (ent.method === 0) { if (ent.csize !== ent.size) throw dmg; return type ? new Blob([raw], { type: type }) : raw; }
  if (ent.method !== 8 || typeof DecompressionStream === 'undefined') throw new Error('"' + base + '" uses a kind of zip compression this page can\'t open. Make the zip with your computer\'s built-in zip (or "Store" / "Deflate").');
  var st = raw.stream().pipeThrough(new DecompressionStream('deflate-raw')); if (J) st = st.pipeThrough(new TransformStream({ transform: function (c, k) { if (J.off) throw new Error('Stopped'); k.enqueue(c); } }));
  var b; try { b = await new Response(st).blob(); } catch (er) { if (J) J.check(); throw dmg; } if (b.size !== ent.size) throw dmg; return new Blob([b], { type: type || '' }); }
async function zipHead(z, ent, n) { // the first n bytes of an entry (an MP3's tags), without unpacking the rest
  if (ent.method === 0) return (await zipBlob(z, ent)).slice(0, n).arrayBuffer();
  var h = new DataView(await z.file.slice(ent.off, ent.off + 30).arrayBuffer()), s = ent.off + 30 + h.getUint16(26, true) + h.getUint16(28, true);
  var rd = z.file.slice(s, s + ent.csize).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader(), parts = [], got = 0;
  while (got < n) { var c = await rd.read(); if (c.done) break; parts.push(c.value); got += c.value.length; } rd.cancel().catch(function () { });
  var u = new Uint8Array(Math.min(got, n)), o = 0; for (var i = 0; i < parts.length && o < u.length; i++) { var x = parts[i].subarray(0, u.length - o); u.set(x, o); o += x.length; } return u.buffer; }
async function readZip(file, J) {
  busy('Opening ' + file.name + '…'); var z = await zipOpen(file); J.check();
  var ents = z.entries.filter(function (e) { var b = e.name.split('/').pop(); return !e.dir && !/__MACOSX/.test(e.name) && b && b[0] !== '.'; }), notes = [];
  var tops = {}; ents.forEach(function (e) { tops[e.name.indexOf('/') > 0 ? e.name.split('/')[0] : ''] = 1; }); var tk = Object.keys(tops), fm = folderMeta(tk.length === 1 && tk[0] ? tk[0] : file.name);
  var audio = ents.filter(function (e) { return AUDIO.test(e.name); }), imgs = ents.filter(function (e) { return IMGX.test(e.name); }), txts = ents.filter(function (e) { return /\.(txt|json)$/i.test(e.name) && e.size < 1e6; });
  if (!audio.length) throw new Error('No songs found in that zip' + (ents.length ? ' (it has ' + ents.length + ' other file' + (ents.length === 1 ? '' : 's') + ')' : ' (it is empty)') + '. Put the WAV, MP3, FLAC… files in it.');
  var tl = null; for (var i = 0; i < txts.length && !tl; i++) { var b = txts[i].name.split('/').pop(); if (/(track|song|playlist|release|album|info|meta)/i.test(b)) { busy('Reading ' + b + '…'); try { tl = tracklistOf(await (await zipBlob(z, txts[i], '', J)).text(), /\.json$/i.test(b)); } catch (er) { J.check(); notes.push(b + " couldn't be read."); } } }
  J.check(); var cover = null; if (imgs.length) { // pick by name and size from the zip's directory; only the chosen picture is read
    var best = null; imgs.forEach(function (e) { var want = /^(cover|folder|front|artwork|album|art)\b/i.test(e.name.split('/').pop()); if (!best || (want && !best.want) || (want === best.want && e.size > best.e.size)) best = { e: e, want: want }; });
    try { cover = { name: best.e.name, blob: await zipBlob(z, best.e, /\.png$/i.test(best.e.name) ? 'image/png' : /\.webp$/i.test(best.e.name) ? 'image/webp' : /\.gif$/i.test(best.e.name) ? 'image/gif' : 'image/jpeg', J) }; } catch (er) { J.check(); notes.push(er.message); } }
  var songs = []; for (var s = 0; s < audio.length; s++) { J.check(); var e = audio[s], base = e.name.split('/').pop(), x = { path: e.name, ent: e, ext: (base.match(/\.([^.]+)$/) || [, ''])[1].toLowerCase(), size: e.size };
    x.num = (/^\s*(\d{1,3})\b/.exec(base) || [])[1] ? +/^\s*(\d{1,3})\b/.exec(base)[1] : 0; x.fname = base.replace(/\.[^.]+$/, '').replace(/^\s*\d{1,3}\s*[-.)_]*\s*/, '').replace(/_/g, ' ').trim() || base.replace(/\.[^.]+$/, '');
    if (x.ext === 'mp3' && x.size) { busy('Reading the songs: ' + (s + 1) + ' of ' + audio.length + '…'); try { var hd = new Uint8Array(await zipHead(z, e, 10)), tsz = hd.length === 10 && hd[0] === 73 ? ((hd[6] & 127) << 21) | ((hd[7] & 127) << 14) | ((hd[8] & 127) << 7) | (hd[9] & 127) : 0;
      if (tsz) { var t = id3(await zipHead(z, e, 10 + Math.min(tsz, 2e6))); x.tag = t; if (t.track && !x.num) x.tnum = t.track; } } catch (er) { } await tick(); }
    if (x.ext !== 'mp3' && s % 50 === 49) await tick();
    songs.push(x); }
  var names = tl && tl.list || [], taken = {}, idx = function (x, exact) { var a = norm(x.tag && x.tag.title || x.fname); if (!a) return -1; for (var q = 0; q < names.length; q++) { if (taken[q]) continue; var b = norm(names[q]); if (b && (a === b || (!exact && ((b.length > 2 && a.indexOf(b) >= 0) || (a.length > 2 && b.indexOf(a) >= 0))))) return q; } return -1; };
  songs.forEach(function (x) { x.ti = idx(x, true); if (x.ti >= 0) taken[x.ti] = 1; }); songs.forEach(function (x) { if (x.ti < 0) { x.ti = idx(x, false); if (x.ti >= 0) taken[x.ti] = 1; } }); var matched = songs.filter(function (x) { return x.ti >= 0; }).length; // exact names first: "Intro" is not "Intro (Reprise)"
  if (names.length === songs.length && matched < songs.length / 2) { songs.sort(function (a, b) { return NAT(a.path, b.path); }); songs.forEach(function (x, i) { x.ti = i; }); matched = songs.length; }
  if (matched >= Math.ceil(songs.length / 2)) songs.sort(function (a, b) { return (a.ti < 0 ? 1e6 : a.ti) - (b.ti < 0 ? 1e6 : b.ti) || NAT(a.path, b.path); });
  else if (songs.every(function (x) { return x.num || x.tnum; })) songs.sort(function (a, b) { return (a.num || a.tnum) - (b.num || b.tnum) || NAT(a.path, b.path); });
  else songs.sort(function (a, b) { return NAT(a.path, b.path); });
  songs.forEach(function (x) { x.title = (x.ti >= 0 && names[x.ti]) || (x.tag && x.tag.title) || x.fname; x.use = true; if (x.size > MAXSONG) { x.use = false; x.bad = 'Too big (over 300 MB)'; } });
  var tags = songs.map(function (x) { return x.tag || {}; }), mode = function (k) { var c = {}, b = ''; tags.forEach(function (t) { if (t[k]) { c[t[k]] = (c[t[k]] || 0) + 1; if (!b || c[t[k]] > c[b]) b = t[k]; } }); return b; };
  var title = tl && tl.meta.title || mode('album') || fm.title, artist = tl && tl.meta.artist || mode('aartist') || mode('artist') || fm.artist;
  if (!cover) notes.push('No picture found. Add a .jpg or .png named cover in the zip.'); if (!tl) notes.push('No tracklist file found: songs are in the order of their numbers or names.');
  return { src: 'zip', from: file.name, title: title, artist: artist, cover: cover && { blob: cover.blob, url: URL.createObjectURL(cover.blob), name: cover.name }, songs: songs, notes: notes, zip: z }; }

async function blobOf(key) { var t = await auth.currentUser.getIdToken(), r = await fetch('/v1/cloud/file/' + encodeURIComponent(key), { headers: { Authorization: 'Bearer ' + t } }); if (!r.ok) throw new Error('no file'); return r.blob(); }
function impBox() { return $('#imp'); }
function hookImp() { var z = $('#zip-f'); if (z) z.onchange = function () { var f = z.files[0]; z.value = ''; if (f) pickZip(f); }; }
async function pickZip(f) { if (IMP && IMP.cover && IMP.cover.url) URL.revokeObjectURL(IMP.cover.url); IMP = null; drawImp(); guard('Reading the zip…', async function () { var J = job(); IMP = await readZip(f, J); CANCEL = null; drawImp(); }); }
function drawImp() {
  var box = impBox(); if (!box) return; if (!IMP) { box.innerHTML = ''; return; } var I = IMP, r = rel();
  if (I.src === 'pick') { box.innerHTML = '<h3>Your Compass cloud library</h3>' + (I.err ? '<p class="msg bad">' + esc(I.err) + '</p>' : '') + (I.projects.length ? '<p class="faint small">Choose a project. Its cover and songs are copied into this release inside the cloud.</p>' + I.projects.map(function (p) { return '<div class="rel"><span class="th" data-cv="' + esc(p.cover || '') + '"></span><span class="t"><b>' + esc(p.name) + '</b><span class="faint small">' + esc(p.artists.join(', ')) + (p.artists.length ? ' · ' : '') + p.songCount + ' song' + (p.songCount === 1 ? '' : 's') + '</span></span><button class="sm" data-a="libpick" data-id="' + esc(p.id) + '"' + (p.songCount ? '' : ' disabled') + '>Choose</button></div>'; }).join('') : '<p class="faint">No projects in your cloud library yet. In Compass Music Player, turn on Cloud sync and sync a project, then come back.</p>') + '<div class="row gap"><button data-a="impx">Close</button></div>';
    $$('#imp [data-cv]').forEach(function (e) { var k = e.dataset.cv; if (k) blobOf(k).then(function (b) { e.style.backgroundImage = 'url("' + URL.createObjectURL(b) + '")'; }).catch(function () { }); }); return; }
  var fresh = !r || !(r.files || []).some(function (f) { return AUDIO.test(f); }), n = I.songs.filter(function (s) { return s.use; }).length;
  box.innerHTML = '<h3>Found in ' + esc(I.from) + '</h3><div class="edit"><div><div class="cv" style="' + (I.cover ? 'background-image:url(&quot;' + esc(I.cover.url) + '&quot;)' : '') + '"></div><label class="chk"><input type="checkbox" id="i-cover"' + (I.cover ? ' checked' : ' disabled') + '> ' + (I.cover ? 'Use this cover' : 'No cover found') + '</label></div>'
    + '<div><label class="chk"><input type="checkbox" id="i-meta"' + (fresh ? ' checked' : '') + '> Set the title and artist</label><label for="i-title">Title</label><input id="i-title" maxlength="200" value="' + esc(I.title || (r && r.title) || '') + '"><label for="i-artist">Artist name</label><input id="i-artist" maxlength="200" value="' + esc(I.artist || (r && r.artist) || '') + '"></div></div>'
    + '<p class="small"><b>' + n + ' of ' + I.songs.length + ' song' + (I.songs.length === 1 ? '' : 's') + '</b> will be added' + (I.src === 'lib' ? ', in this order' : ', in this order') + '.</p><ol class="songs" id="i-songs">'
    + I.songs.map(function (s, i) { return '<li><input type="checkbox" class="i-use" data-i="' + i + '"' + (s.use ? ' checked' : '') + (s.bad ? ' disabled' : '') + ' aria-label="Add ' + esc(s.title) + '" style="width:20px;min-height:20px;height:20px"><span class="n">' + (i + 1) + '</span><span class="t">' + esc(s.title) + '</span><span class="faint small">' + esc((s.ext || '').toUpperCase()) + (s.size ? ' · ' + fmtMB(s.size) : '') + (s.bad ? ' · ' + esc(s.bad) : '') + '</span><button class="sm" data-a="iup" data-id="' + i + '"' + (i ? '' : ' disabled') + ' aria-label="Move up">Up</button><button class="sm" data-a="idown" data-id="' + i + '"' + (i < I.songs.length - 1 ? '' : ' disabled') + ' aria-label="Move down">Down</button></li>'; }).join('') + '</ol>'
    + (I.notes.length ? '<ul class="faint small">' + I.notes.map(function (t) { return '<li>' + esc(t) + '</li>'; }).join('') + '</ul>' : '')
    + (!fresh ? '<label class="chk gap"><input type="checkbox" id="i-clear"> Remove the ' + (r.files || []).filter(function (f) { return AUDIO.test(f); }).length + ' songs already on this release first</label>' : '')
    + '<div class="row gap"><button class="main" data-a="impgo">' + (r ? 'Add to this release' : 'Make the release') + '</button><button data-a="impx">Cancel</button></div>';
  $$('#imp .i-use').forEach(function (c) { c.onchange = function () { I.songs[+c.dataset.i].use = c.checked; keepImp(); drawImp(); }; });
}
function keepImp() { var t = $('#i-title'), a = $('#i-artist'); if (IMP && t) { IMP.title = t.value; IMP.artist = a.value; } }
async function impGo() {
  keepImp(); var I = IMP, r = rel(), T = ($('#i-title') || {}).value || '', A = ($('#i-artist') || {}).value || '', meta = ($('#i-meta') || {}).checked, cov = ($('#i-cover') || {}).checked && I.cover, clear = ($('#i-clear') || {}).checked, use = I.songs.filter(function (s) { return s.use; });
  if (!r && (!T.trim() || !A.trim())) return say('Give it a title and an artist name', true); if (!use.length && !cov && !meta) return say('Nothing is ticked to add', true);
  guard('Working…', async function () {
    if (!r) { busy('Making the draft…'); var d = await api('/v1/me/releases', { body: { title: T.trim(), artist: A.trim() } }); await reload(); r = RELS.filter(function (x) { return x.id === d.release.id; })[0]; }
    var base = '/v1/me/releases/' + encodeURIComponent(r.id);
    if (clear) { var old = (r.files || []).filter(function (f) { return AUDIO.test(f); }); for (var o = 0; o < old.length; o++) { busy('Removing ' + song(old[o]) + '…'); await api(base + '/file/delete', { body: { name: old[o] } }); } r.files = (r.files || []).filter(function (f) { return !AUDIO.test(f); }); }
    if (meta && T.trim() && A.trim()) { busy('Saving the title and artist…'); await api(base, { body: { title: T.trim(), artist: A.trim() } }); }
    var have = (r.files || []).filter(function (f) { return AUDIO.test(f); }).length, note = [];
    if (I.src === 'zip') {
      if (cov) { busy('Uploading the cover…'); var cb = I.cover.blob; if (cb.size > (cb.type === 'image/gif' ? 15e6 : 7.5e6)) { if (cb.type === 'image/gif') throw new Error('GIF covers can be up to 15 MB'); cb = await shrink(cb); } await api(base + '/cover', { body: { data: await dataUrl(cb) } }); }
      var J = job(), done = 0; // one song at a time, straight from the zip; Cancel stops after what is already sent
      try { for (var i = 0; i < use.length; i++) { J.check(); var s = use[i], lab = 'Uploading ' + s.title + ' (' + (i + 1) + ' of ' + use.length + ')', nm = String(have + i + 1).padStart(2, '0') + ' ' + (nm1(s.title).slice(0, 120) || 'Song') + '.' + s.ext;
          busy(lab + '…'); await uploadSong(r.id, await zipBlob(I.zip, s.ent, '', J), nm, J, lab); done++; } }
      catch (e) { CANCEL = null; if (!e.stopped && !J.off) throw e; IMP = null; await reload(); openNow(r.id); say('Stopped. ' + done + ' of ' + use.length + ' songs were added' + (cov ? ', and the cover' : '') + '.', true); return; }
      CANCEL = null; note.push(use.length + ' song' + (use.length === 1 ? '' : 's') + (cov ? ' and the cover' : '') + ' added');
    } else {
      busy('Copying from your library…'); var res = await api(base + '/import', { body: { colId: I.colId, songs: use.map(function (s) { return s.id; }), cover: !!cov } });
      note.push(res.added.length + ' song' + (res.added.length === 1 ? '' : 's') + (res.cover ? ' and the cover' : '') + ' added'); if (res.skipped.length) note.push(res.skipped.length + ' skipped: ' + res.skipped.map(function (x) { return (x.title || '') + ' (' + x.why + ')'; }).join('; '));
    }
    IMP = null; await reload(); openNow(r.id); say(note.join('. ')); }); }
async function shrink(blob) { var bmp = await createImageBitmap(blob), sc = Math.min(1, 3000 / Math.max(bmp.width, bmp.height)), cv = document.createElement('canvas'); cv.width = Math.round(bmp.width * sc); cv.height = Math.round(bmp.height * sc); cv.getContext('2d').drawImage(bmp, 0, 0, cv.width, cv.height); return new Promise(function (r) { cv.toBlob(r, 'image/jpeg', 0.9); }); }
function swapImp(i, d) { keepImp(); var a = IMP.songs, j = i + d; if (j < 0 || j >= a.length) return; var t = a[i]; a[i] = a[j]; a[j] = t; drawImp(); }
Object.assign(ACT, {
  zip: function () { $('#zip-f').click(); },
  lib: function () { guard('Reading your cloud library…', async function () { var l = await api('/v1/me/library'); IMP = { src: 'pick', projects: l.projects || [] }; drawImp(); }); },
  libpick: function (id) { guard('Opening the project…', async function () { var d = await api('/v1/me/library/' + encodeURIComponent(id)), blob = null; if (d.cover) { try { blob = await blobOf(d.cover); } catch (e) { } }
    IMP = { src: 'lib', colId: d.id, from: d.name + ' (your cloud library)', title: d.name, artist: (d.artists || []).join(', '), cover: blob && { blob: blob, url: URL.createObjectURL(blob) }, notes: [], songs: d.songs.map(function (s) { return { id: s.id, title: s.title, ext: s.ext, size: s.size, use: s.inCloud, bad: s.inCloud ? '' : 'Not in your cloud yet' }; }) };
    if (!IMP.songs.length) IMP.notes.push('This project has no songs.'); drawImp(); }); },
  impgo: function () { impGo(); }, impx: function () { IMP = null; drawImp(); }, iup: function (i) { swapImp(+i, -1); }, idown: function (i) { swapImp(+i, 1); }
});
function impCard() { return '<div class="card"><h2>Quick start</h2><p class="faint small">Fill the release in one go. A zip can hold the cover, the songs (numbered names, or a tracklist .txt / .json) and a folder named Artist - Title. Or take a project from your Compass cloud library. You see what was found before anything is saved.</p><div class="row gap"><button data-a="zip">Upload release zip</button><button data-a="lib">Add from my library</button><input type="file" id="zip-f" accept=".zip,application/zip" hidden></div><div id="imp"></div></div>'; }

/* ---------- wholesale code packs: make a pack for this release, print its sheets (PDF or CSV). The codes stay on the server: only the holder downloads them ---------- */
function packsCard() { return '<div class="card"><h2>Code packs</h2><p class="faint small">One-time codes for this release, to sell to shops and vendors (or keep for yourself). Each code gives one copy on Compass. Make a pack, then print its sheets: every code as text, a barcode and a QR that opens the redeem page, with the cover, title, artist and how to redeem. Only the account that holds a pack can download its codes.</p>'
  + '<div class="two"><div><label for="pk-qty">How many codes</label><input id="pk-qty" inputmode="numeric" value="500"></div><div><label for="pk-vendor">Sell it to a vendor (Compass username, optional)</label><input id="pk-vendor" maxlength="40" placeholder="Keep it myself" autocomplete="off"></div></div>'
  + '<label for="pk-note">Note (optional)</label><input id="pk-note" maxlength="200" autocomplete="off" placeholder="Shop order, tour merch…"><div class="row gap"><button class="main" data-a="packmk">Make the pack</button></div><div id="packs" class="gap"><p class="faint small">Loading…</p></div></div>'; }
var PKS = [];
async function drawPacks() { var box = $('#packs'), r = rel(); if (!box || !r) return; var j; try { j = await api('/v1/me/packs?release=' + encodeURIComponent(r.id)); } catch (e) { box.innerHTML = '<p class="msg bad">' + esc(e.message) + '</p>'; return; } PKS = j.packs || []; box = $('#packs'); if (!box) return;
  box.innerHTML = PKS.length ? PKS.map(function (k) { var held = k.role === 'holder', d = new Date(k.created).toISOString().slice(0, 10);
    return '<div class="fmt" data-pk="' + esc(k.id) + '"><div><b>' + k.qty.toLocaleString() + ' codes</b><div class="faint small">' + k.used + ' used · ' + d + (k.note ? ' · ' + esc(k.note) : '') + '</div></div>'
      + (k.voided ? '<span class="badge bad">Cancelled</span>' : held ? '<div class="grow row"><select id="pk-lay-' + k.id + '" aria-label="Layout"><option value="labels">Label grid (Avery style)</option><option value="cards">One card per page</option></select><select id="pk-pap-' + k.id + '" aria-label="Paper"><option value="a4">A4</option><option value="letter">US Letter</option></select>'
        + (k.parts > 1 ? '<select id="pk-part-' + k.id + '" aria-label="Part">' + Array.apply(null, Array(k.parts)).map(function (x, i) { return '<option value="' + (i + 1) + '">Part ' + (i + 1) + ' of ' + k.parts + '</option>'; }).join('') + '</select>' : '') + '<button class="sm main" data-a="pdl" data-id="' + esc(k.id) + '" data-k="pdf">Download PDF</button><button class="sm" data-a="pdl" data-id="' + esc(k.id) + '" data-k="csv">Download CSV</button></div>'
        : '<span class="badge acc">Sold to @' + esc(k.vendor || 'vendor') + '</span><span class="grow small faint">The vendor downloads the codes.</span>') + '</div>'; }).join('') : '<p class="faint small">No packs for this release yet.</p>'; }
async function downloadFile(path, fallback) { var t = await auth.currentUser.getIdToken(), r = await fetch(path, { headers: { Authorization: 'Bearer ' + t } }); if (!r.ok) { var j = await r.json().catch(function () { return {}; }); throw new Error(j.error || 'Could not download (' + r.status + ')'); }
  var cd = r.headers.get('content-disposition') || '', m = /filename="([^"]+)"/.exec(cd), a = document.createElement('a'); a.href = URL.createObjectURL(await r.blob()); a.download = m ? m[1] : fallback; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 60000); return a.download; }
Object.assign(ACT, {
  packmk: function () { var r = rel(), qty = Math.round(+($('#pk-qty').value || '').replace(/[,\s]/g, '')), v = $('#pk-vendor').value.trim(); if (!(qty >= 1 && qty <= 10000)) return say('A pack holds 1 to 10,000 codes', true);
    guard('Making ' + qty.toLocaleString() + ' codes…', async function () { var d = await api('/v1/me/packs', { body: { release: r.id, qty: qty, vendor: v, note: $('#pk-note').value } }); drawEdit(); say(qty.toLocaleString() + ' codes made' + (v ? ' for @' + v.replace(/^@/, '') + '. They hold the pack and download its sheets' : '. Choose a layout and download the sheets below')); }); },
  pdl: function (id, kind) { var base = '/v1/me/packs/' + encodeURIComponent(id) + '/sheet?format=' + kind, q = kind === 'pdf' ? '&layout=' + $('#pk-lay-' + id).value + '&paper=' + $('#pk-pap-' + id).value + ($('#pk-part-' + id) ? '&part=' + $('#pk-part-' + id).value : '') : '';
    guard('Making the ' + (kind === 'pdf' ? 'PDF' : 'CSV') + '…', async function () { var n = await downloadFile(base + q, 'codes.' + kind); say('Downloaded ' + n); }); }
});
/* publish: the PIN is turned into a check value here (the PIN never leaves this page); a stale sign-in asks for Google again first */
async function publish() {
  var r = rel(), pin = ($('#pin') || {}).value || '', fail = function (t) { PUB.err = t; var m = $('#pinmsg'); if (m) m.textContent = t; };
  if (!/^\d{4,12}$/.test(pin)) return fail('Enter your PIN (4 to 12 digits)');
  busy('Checking…'); var path = '/v1/me/releases/' + encodeURIComponent(r.id) + '/publish';
  try { var bi = await api('/v1/msg/backup'); if (!bi.exists) { busy(''); return fail('Set a PIN first: open Social › Messages in Compass Music Player and turn on messages'); }
    var verifier = await window.CompassE2E.pinVerifier(pin, bi.vsalt, bi.iter), res;
    try { res = await api(path, { body: { verifier: verifier } }); }
    catch (e) { if (e.code !== 'recent_signin') throw e; busy('Sign in with Google again…'); await auth.currentUser.reauthenticateWithPopup(new firebase.auth.GoogleAuthProvider()); await auth.currentUser.getIdToken(true); busy('Checking…'); res = await api(path, { body: { verifier: verifier } }); }
    PUB = null; await reload(); busy(''); drawEdit(); say('It is in the Music Store'); }
  catch (e) { busy(''); fail(e.message || "Couldn't put it in the Store. Try again."); }
}
`;

export const artistsSite = (cfg, dev = false) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Music Store for Artists</title><style>${CSS}</style></head><body>
<div id="signin" class="wrap" hidden><div class="card" style="max-width:520px;margin:60px auto"><div class="brand"><div><b>Music Store for Artists</b><small>Compass Music Player</small></div></div><p class="faint">Make and edit your Music Store releases, add a vinyl, and see your sales. Sign in with your Compass account.</p>
${dev ? '<p class="msg bad">Local test mode: sign in as any account.</p><label for="dev-uid">Account ID</label><input id="dev-uid" value="artist1" autocomplete="off"><label for="dev-email">Email</label><input id="dev-email" value="artist@example.com" autocomplete="off">' : ''}
<div class="row gap"><button class="main" id="go">Sign in${dev ? '' : ' with Google'}</button></div><div class="msg bad" id="smsg"></div></div></div>
<div id="app" class="wrap" hidden><header class="top"><div class="brand"><div><b>Music Store for Artists</b><small>Compass Music Player</small></div></div><span class="grow"></span><span class="faint small" id="who"></span><button class="sm" id="theme">Light / dark</button><button class="sm" id="out">Sign out</button></header><main id="view"><div class="card faint">Loading…</div></main></div>
${dev ? '' : '<script src="https://www.gstatic.com/firebasejs/10.12.2/firebase-app-compat.js"></script><script src="https://www.gstatic.com/firebasejs/10.12.2/firebase-auth-compat.js"></script>'}
<script>${E2E_PAGE}</script>
<script>window.__CFG = ${JSON.stringify(cfg).replace(/</g, '\\u003c')}; window.__DEV = ${dev ? 'true' : 'false'};</script><script>${JS}</script><script>${gifStillJS}</script></body></html>`;
