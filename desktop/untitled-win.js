// Match to an Untitled link, read in the person's own Untitled session (bh-untitled2).
// untitled.stream sits behind Cloudflare's browser check, and its /library/project/ pages belong to the signed-in Untitled user, so no
// server can read them. Instead the desktop app opens the link in a real, visible window with its own remembered Untitled session
// (persist:untitled). There the person passes the check and signs in exactly as in any browser; nothing here tries to get round either.
// Nothing of Compass Music Player is exposed to that window: no preload, context isolation, sandbox, no permissions, and only
// untitled.stream and the sign-in services it uses can be opened in it (anything else goes to the person's own browser).
// The project is read from what the page itself loads, in this order: the JSON answers it receives (the window's own DevTools protocol,
// Network domain only), the data embedded in the page (__NEXT_DATA__, the Next.js stream, JSON-LD and the like), and as a last resort
// the page's own rows, title and pictures. The cover downloads here with that window's session, so its cookies apply; pictures only, 15 MB
// at most. Nothing about the person is sent anywhere. "Save details for support" writes a file to Downloads holding only addresses
// without their queries, the key structure of the answers (values only for title, name, artist and display_name), and the page's
// candidate titles and pictures, so the page's shape can be sent to us without private data.
// The finder below (clean ... fromLd, sniff) is the same as the worker's (backend/token-server/src/untitled.js); keep the two alike.
'use strict';
const { BrowserWindow, session, shell, app } = require('electron');
const path = require('path'), fs = require('fs');

const PART = 'persist:untitled';
const PAGE_MAX = 4e6, MAX_TRACKS = 300, JSON_MAX = 6e6, CAP_MAX = 40e6, COVER_MAX = 15 * 1024 * 1024;
/* tests only: a local stand-in for untitled.stream (http://127.0.0.1:<port>), honoured only when the variable is set */
const TEST = (() => { const o = String(process.env.COMPASS_UT_TEST_ORIGIN || '').replace(/\/+$/, ''); return /^https?:\/\/(127\.0\.0\.1|localhost)(:\d{1,5})?$/.test(o) ? o : ''; })();

/* ---------- the finder (as in the worker) ---------- */
const clean = (x, n = 200) => typeof x === 'string' ? x.replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n) : typeof x === 'number' && Number.isFinite(x) ? String(x) : '';
const tryJSON = s => { try { return JSON.parse(s); } catch (e) { return undefined; } };
/* the JSON object or array that starts at s[i], strings and escapes respected */
function balanced(s, i) {
  const open = s[i], close = open === '{' ? '}' : open === '[' ? ']' : null; if (!close) return null;
  let d = 0, q = null;
  for (let j = i; j < s.length && j - i < PAGE_MAX; j++) { const c = s[j];
    if (q) { if (c === '\\') j++; else if (c === q) q = null; continue; }
    if (c === '"' || c === "'") q = c; else if (c === '{' || c === '[') d++; else if (c === '}' || c === ']') { d--; if (!d) return s.slice(i, j + 1); } }
  return null;
}
function embedded(scripts) {
  const out = [], flight = [];
  for (const { a, body } of scripts) {
    const type = (a.type || '').toLowerCase();
    if (type === 'application/ld+json') continue;
    if (a.id === '__NEXT_DATA__' || type === 'application/json') { const v = tryJSON(body.trim()); if (v !== undefined) out.push(v); continue; }
    if (type && !/javascript|module/.test(type)) continue;
    for (const m of body.matchAll(/self\.__next_f\.push\(\s*(?=\[)/g)) { const j = balanced(body, m.index + m[0].length), v = j && tryJSON(j); if (Array.isArray(v) && v[0] === 1 && typeof v[1] === 'string') flight.push(v[1]); } // Next.js app router
    for (const m of body.matchAll(/(?:window|self|globalThis)\s*(?:\.\s*([A-Za-z_$][\w$]*)|\[\s*["']([^"']{1,60})["']\s*\])\s*=\s*(?=[{[])/g)) { const j = balanced(body, m.index + m[0].length), v = j && tryJSON(j); if (v !== undefined && v !== null) out.push(v); } // window.__STATE__ = {...}
  }
  if (flight.length) { // "id:payload" lines; a payload may be JSON, or a tag letter and then JSON
    for (const line of flight.join('').split('\n')) { const m = line.match(/^[0-9a-zA-Z]+:([A-Z]{0,2})([[{].*)$/); if (!m) continue; const v = tryJSON(m[2]); if (v !== undefined) out.push(v); }
  }
  return out;
}

const TITLE_K = ['title', 'name', 'track_title', 'trackTitle', 'song_title', 'songTitle', 'display_name', 'displayName', 'filename', 'file_name', 'fileName'];
const POS_K = ['position', 'track_number', 'trackNumber', 'track_no', 'trackNo', 'number', 'order', 'sort_order', 'sortOrder', 'index', 'idx', 'n'];
const TRACKISH = /^(tracks?|songs?|track_?list|tracklist|recordings|audios?|files|items|entries|project_?tracks|projectTracks)$/i;
const NOT_TRACKS = /^(projects?|albums?|playlists?|related|recommended|more|users?|members|collaborators|comments?|followers|following|links|socials?|tags|genres|credits|versions|notifications|nav|menu|breadcrumbs?)$/i;
const AUDIOISH = ['duration', 'length', 'audio', 'audio_url', 'audioUrl', 'stream', 'stream_url', 'streamUrl', 'src', 'url', 'file', 'waveform', 'bpm', 'key', 'mime', 'mimetype', 'mime_type', 'size'];
const pick = (o, ks) => { for (const k of ks) if (o[k] != null && o[k] !== '') return o[k]; return undefined; };
const textOf = v => typeof v === 'string' ? v : v && typeof v === 'object' ? (typeof v.name === 'string' ? v.name : typeof v.title === 'string' ? v.title : typeof v.username === 'string' ? v.username : '') : '';
function inner(el) { if (!el || typeof el !== 'object') return null; for (const k of ['track', 'song', 'item', 'file', 'recording', 'node']) if (el[k] && typeof el[k] === 'object' && !Array.isArray(el[k])) return { ...el[k], _pos: pick(el, POS_K) }; return el; }
function trackTitle(el) { const t = el && pick(el, TITLE_K); if (typeof t !== 'string') return ''; let s = t; if (/\.(mp3|wav|m4a|aac|flac|ogg|opus|aiff?)$/i.test(s)) s = s.replace(/\.[a-z0-9]{2,5}$/i, ''); return clean(s); }
function artistOf(o) {
  const direct = pick(o, ['artist', 'artist_name', 'artistName', 'artists', 'byArtist', 'creator', 'author', 'owner', 'user', 'profile', 'uploader', 'by']);
  if (Array.isArray(direct)) return clean(direct.map(textOf).filter(Boolean).join(', '));
  const t = textOf(direct); if (t) return clean(t);
  return clean(textOf(pick(o, ['artist_display_name', 'artistDisplayName', 'owner_name', 'ownerName', 'username', 'user_name', 'userName'])));
}
function coverOf(o) {
  const v = pick(o, ['cover', 'cover_url', 'coverUrl', 'cover_image', 'coverImage', 'cover_art', 'coverArt', 'artwork', 'artwork_url', 'artworkUrl', 'art', 'art_url', 'image', 'image_url', 'imageUrl', 'picture', 'thumbnail', 'thumbnail_url', 'thumbnailUrl']);
  const s = Array.isArray(v) ? v[0] : v;
  if (typeof s === 'string') return s;
  if (s && typeof s === 'object') { const u = pick(s, ['original', 'full', 'large', 'url', 'src', 'href', 'medium', 'small']); if (typeof u === 'string') return u; if (u && typeof u === 'object') return coverOf({ cover: u }); }
  return '';
}
function scoreList(key, arr) {
  if (!Array.isArray(arr) || !arr.length || arr.length > 2000) return null;
  const els = arr.map(inner); const named = els.filter(e => e && trackTitle(e)); if (named.length < Math.max(1, arr.length * 0.6)) return null;
  let s = named.length; if (TRACKISH.test(key)) s += 6; if (/^(tracks?|songs?|track_?list|tracklist)$/i.test(key)) s += 6; if (NOT_TRACKS.test(key)) s -= 20;
  s += named.reduce((a, e) => a + (AUDIOISH.some(k => e[k] != null) ? 0.5 : 0), 0);
  return { s, els: named };
}
function bestProject(root) {
  let best = null, seen = 0; const stack = [[root, 0]];
  while (stack.length && seen < 200000) { const [o, d] = stack.pop(); seen++; if (!o || typeof o !== 'object' || d > 60) continue;
    if (Array.isArray(o)) { for (const x of o) if (x && typeof x === 'object') stack.push([x, d + 1]); continue; }
    for (const [k, v] of Object.entries(o)) {
      if (Array.isArray(v)) { const sc = scoreList(k, v); if (sc) { const title = clean(textOf(pick(o, ['title', 'name', 'project_title', 'projectTitle']))); let s = sc.s + (title ? 3 : 0) + (coverOf(o) ? 2 : 0) + (artistOf(o) ? 2 : 0);
        if (!best || s > best.s) best = { s, title, artist: artistOf(o), cover: coverOf(o), els: sc.els }; } }
      else if (k === 'tracks' && v && typeof v === 'object' && Array.isArray(v.items || v.data || v.nodes || v.edges)) { const arr = v.items || v.data || v.nodes || v.edges; const sc = scoreList('tracks', arr); if (sc) { const title = clean(textOf(pick(o, ['title', 'name']))); const s = sc.s + (title ? 3 : 0) + 2; if (!best || s > best.s) best = { s, title, artist: artistOf(o), cover: coverOf(o), els: sc.els }; } }
      if (v && typeof v === 'object') stack.push([v, d + 1]); }
  }
  return best;
}
function ordered(els) {
  const pos = els.map(e => { const p = e._pos ?? pick(e, POS_K); const n = typeof p === 'string' ? parseInt(p, 10) : p; return Number.isFinite(n) ? n : null; });
  const idx = els.map((e, i) => i), all = pos.every(p => p != null) && new Set(pos).size === pos.length;
  if (all) idx.sort((a, b) => pos[a] - pos[b]);
  return idx.slice(0, MAX_TRACKS).map((i, k) => ({ n: k + 1, title: trackTitle(els[i]) }));
}

function ldNodes(v, out = [], d = 0) { if (!v || typeof v !== 'object' || d > 8) return out; if (Array.isArray(v)) { v.forEach(x => ldNodes(x, out, d + 1)); return out; } out.push(v); if (v['@graph']) ldNodes(v['@graph'], out, d + 1); return out; }
const ldType = n => [].concat(n['@type'] || []).map(String);
function fromLd(scripts) {
  const nodes = []; for (const { a, body } of scripts) if ((a.type || '').toLowerCase() === 'application/ld+json') { const v = tryJSON(body.trim()); if (v !== undefined) ldNodes(v, nodes); }
  const n = nodes.find(x => ldType(x).some(t => /^(MusicAlbum|MusicPlaylist)$/.test(t))) || nodes.find(x => ldType(x).some(t => /^(MusicRecording|CreativeWork|ItemList)$/.test(t)) && (x.track || x.itemListElement));
  if (!n) return null;
  let list = n.track || n.tracks || n.itemListElement || [];
  if (list && !Array.isArray(list)) list = list.itemListElement || [list];
  const els = list.map(x => { const it = x && x.item && typeof x.item === 'object' ? x.item : x; return it && { title: textOf(it), _pos: x && x.position != null ? +x.position : it && it.position != null ? +it.position : null }; }).filter(x => x && clean(x.title));
  const img = Array.isArray(n.image) ? n.image[0] : n.image;
  return { title: clean(textOf(n)), artist: clean([].concat(n.byArtist || n.author || n.creator || []).map(textOf).filter(Boolean).join(', ')), cover: typeof img === 'string' ? img : img && (img.url || img.contentUrl) || '', els };
}

const sniff = b => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff ? 'image/jpeg' : b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 ? 'image/png' : b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46 ? 'image/gif' : String.fromCharCode(...b.slice(0, 4)) === 'RIFF' && String.fromCharCode(...b.slice(8, 12)) === 'WEBP' ? 'image/webp' : String.fromCharCode(...b.slice(4, 12)).startsWith('ftypavi') ? 'image/avif' : '';

/* ---------- links ---------- */
const UT_HOSTS = ['untitled.stream', 'www.untitled.stream'];
/* a pasted link: https://untitled.stream/... (or www.) only, with no user name, password or other port; https:// may be left off */
function utUrl(s) {
  s = String(s || '').trim(); if (!s || s.length > 2000) return null;
  if (!/^[a-z][a-z0-9+.-]*:/i.test(s)) s = 'https://' + s.replace(/^\/+/, '');
  let u; try { u = new URL(s); } catch (e) { return null; }
  if (u.protocol !== 'https:' || u.username || u.password || (u.port && u.port !== '443') || !UT_HOSTS.includes(u.hostname.toLowerCase())) return null;
  u.hash = ''; return u.href;
}
const isTest = u => { try { return !!TEST && new URL(u).origin === TEST; } catch (e) { return false; } };
const utHost = h => h === 'untitled.stream' || h.endsWith('.untitled.stream');
/* where the window may go: Untitled, and the sign-in services a site like it uses (Google, Apple, Microsoft and the like) */
const SIGNIN = ['accounts.google.com', 'accounts.youtube.com', 'appleid.apple.com', 'idmsa.apple.com', 'login.microsoftonline.com', 'login.live.com', 'account.live.com',
  'www.facebook.com', 'm.facebook.com', 'discord.com', 'accounts.spotify.com', 'x.com', 'twitter.com', 'api.twitter.com', 'challenges.cloudflare.com'];
const SIGNIN_END = ['.firebaseapp.com', '.auth0.com', '.clerk.accounts.dev', '.supabase.co', '.okta.com', '.stytch.com', '.workos.com', '.privy.io', '.descope.com', '.cognito.amazoncognito.com'];
function navOk(s) {
  if (isTest(s)) return true;
  let u; try { u = new URL(s); } catch (e) { return false; }
  if (u.protocol !== 'https:' || u.username || u.password || (u.port && u.port !== '443')) return false;
  const h = u.hostname.toLowerCase(); return utHost(h) || SIGNIN.includes(h) || SIGNIN_END.some(x => h.endsWith(x));
}
/* a picture address: https on a public name (never an IP address or an internal name), or the test stand-in */
function coverOk(s) {
  if (isTest(s)) return true;
  let u; try { u = new URL(s); } catch (e) { return false; }
  if (u.protocol !== 'https:' || u.username || u.password || (u.port && u.port !== '443')) return false;
  const h = u.hostname.toLowerCase().replace(/\.$/, '');
  return h.includes('.') && !/^[\d.]+$/.test(h) && !h.includes(':') && !h.startsWith('[') && !/(^|\.)(localhost|local|internal|intranet|lan|home|corp|test|invalid|example)$/.test(h);
}
/* the address as Untitled knows it (the test stand-in mapped back), without its hash */
function canon(s) { try { const u = new URL(s); if (isTest(s)) return 'https://untitled.stream' + u.pathname + u.search; u.hash = ''; return utUrl(u.href); } catch (e) { return null; } }
const noQuery = s => { const t = String(s || ''); if (/^data:/i.test(t)) return 'data:(inline picture)'; if (/^blob:/i.test(t)) return 'blob:(page object)'; try { const u = new URL(t); return u.origin + u.pathname; } catch (e) { return t.split(/[?#]/)[0].slice(0, 300); } };
const projectId = s => { try { const p = new URL(s).pathname.split('/').filter(Boolean), id = p[p.length - 1] || ''; return id.length >= 6 && /^[\w-]+$/.test(id) ? id : ''; } catch (e) { return ''; } };

/* ---------- what the window reads from its own page (an isolated world: the page's scripts can't see or change it) ---------- */
const DOM_JS = `(() => {
  const clip = (s, n) => String(s == null ? '' : s).replace(/\\s+/g, ' ').trim().slice(0, n || 200);
  const meta = k => { const m = document.querySelector('meta[property="' + k + '"], meta[name="' + k + '"]'); return m ? clip(m.getAttribute('content'), 2000) : ''; };
  const out = { href: location.href, title: clip(document.title), ogTitle: meta('og:title'), ogImage: meta('og:image') || meta('twitter:image'), artist: meta('music:musician:name') || meta('og:music:artist'), h1: '', imgs: [], rows: [], scripts: [], ready: document.readyState };
  const h1 = document.querySelector('h1'); if (h1) out.h1 = clip(h1.innerText);
  let total = 0;
  for (const s of document.querySelectorAll('script')) { const t = s.textContent || '', type = (s.type || '').toLowerCase();
    const keep = s.id === '__NEXT_DATA__' || /json/.test(type) || (/^(|text\\/javascript|module|application\\/javascript)$/.test(type) && /__next_f|__NUXT__|__APOLLO_STATE__|__INITIAL_STATE__|__PRELOADED_STATE__|__STATE__|__remixContext|__DATA__/.test(t.slice(0, 4000)));
    if (!keep || t.length > 4e6 || total + t.length > 12e6) continue; total += t.length; out.scripts.push({ a: { id: s.id || '', type: s.type || '' }, body: t }); if (out.scripts.length >= 400) break; }
  const box = el => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 ? r : null; };
  const imgs = [];
  for (const i of document.images) { const r = box(i), src = i.currentSrc || i.src; if (!r || !src || r.width < 96 || r.height < 96) continue; const q = r.width / r.height; if (q < 0.85 || q > 1.18) continue;
    imgs.push({ src, w: i.naturalWidth, h: i.naturalHeight, rw: Math.round(r.width), rh: Math.round(r.height), alt: clip(i.alt, 120) }); }
  for (const el of document.querySelectorAll('[style*="background-image"]')) { const r = box(el); if (!r || r.width < 96 || r.height < 96) continue; const q = r.width / r.height; if (q < 0.85 || q > 1.18) continue;
    const m = /url\\(["']?([^"')]+)["']?\\)/.exec(el.style.backgroundImage || ''); if (m) { try { imgs.push({ src: new URL(m[1], location.href).href, w: 0, h: 0, rw: Math.round(r.width), rh: Math.round(r.height), alt: '' }); } catch (e) { } } }
  imgs.sort((a, b) => b.rw * b.rh - a.rw * a.rh); out.imgs = imgs.slice(0, 8);
  /* track rows: siblings of the same kind, each with a short title; durations, a track or song attribute and list roles count for them,
     menus, headers, picture grids and links to other projects count against them */
  const DUR = /^\\d{1,2}:\\d{2}(:\\d{2})?$/, NUM = /^#?\\d{1,3}\\.?$/;
  const lines = el => String(el.innerText || '').split('\\n').map(s => clip(s)).filter(Boolean);
  const good = s => s && !DUR.test(s) && !NUM.test(s);
  const leaves = el => [...el.querySelectorAll('*')].filter(e => !e.children.length && !/^(SCRIPT|STYLE|svg|path|use)$/.test(e.tagName)).map(e => clip(e.innerText)).filter(Boolean);
  const titleOf = el => { for (const q of ['[data-testid*="title" i], [class*="title" i], [itemprop="name"]', '[class*="name" i]']) { const c = el.querySelector(q); if (c) { const t = lines(c).find(good); if (t) return t; } }
    return leaves(el).find(good) || lines(el).find(good) || ''; }; // the row's first text that is not a number or a duration
  const groups = new Map(); let seen = 0;
  for (const el of document.body ? document.body.querySelectorAll('*') : []) { if (++seen > 25000) break;
    const p = el.parentElement; if (!p || /^(SCRIPT|STYLE|BR|TEMPLATE|NOSCRIPT|OPTION|svg|path|g|use)$/.test(el.tagName)) continue;
    const sig = el.tagName + '.' + [...el.classList].filter(c => !/active|selected|playing|hover|current|focus|^is-|odd|even/i.test(c)).sort().join('.') + '|' + (el.getAttribute('role') || '');
    let g = groups.get(p); if (!g) groups.set(p, g = new Map()); const a = g.get(sig); if (a) a.push(el); else g.set(sig, [el]); }
  const cands = [];
  for (const [p, g] of groups) for (const [sig, all] of g) { if (all.length < 2 || all.length > 400) continue;
    const els = all.filter(e => e.getClientRects().length); if (els.length < 2) continue;
    const texts = els.map(e => clip(e.innerText, 400)); if (texts.some(t => t.length > 300)) continue;
    const ts = els.map(titleOf); if (ts.filter(Boolean).length < els.length * 0.8) continue;
    let s = els.length; const dur = texts.filter(t => /(^|\\s)\\d{1,2}:\\d{2}(\\s|$)/.test(t)).length;
    if (dur >= els.length * 0.6) s += els.length + 4;
    if (/^(LI|TR)$/.test(els[0].tagName) || /^(row|listitem|option)$/.test(els[0].getAttribute('role') || '')) s += 2;
    if (els.some(e => /track|song/i.test([...e.attributes].map(a => a.name + '=' + a.value).join(' ')))) s += 6;
    if (p.closest('nav, header, footer, aside, [role="navigation"], [role="menu"], [role="menubar"], [role="tablist"]')) s -= els.length * 2 + 6;
    const away = els.filter(e => e.querySelector('a[href*="/project/"]') || e.closest('a[href*="/project/"]')).length; if (away >= els.length * 0.6 && dur < els.length * 0.6) s -= els.length;
    if (new Set(ts).size < ts.length * 0.8) s -= els.length;
    if (els.some(e => e.querySelector('img')) && !dur) s -= 2;
    if (els.every(e => !e.children.length)) s -= 3;
    cands.push({ s, n: els.length, sig: sig.slice(0, 120), dur, titles: ts.slice(0, 300) }); }
  cands.sort((a, b) => b.s - a.s); out.rows = cands.slice(0, 6);
  return out;
})()`;

/* ---------- the window ---------- */
let getWin = () => null, icon = undefined, W = null, link0 = '', cap = [], capBytes = 0, last = null, tick = null, closing = '', challengeDoc = false, prepped = false, run = Promise.resolve(), soonT = null;
const send = st => { const m = getWin(); if (m && !m.isDestroyed()) m.webContents.send('tp-ut-state', st); };
const PREFS = { partition: PART, contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: false, webSecurity: true, safeDialogs: true }; // no preload: no app calls in there

function prep(ses) {
  if (prepped) return; prepped = true;
  ses.setPermissionRequestHandler((wc, perm, cb) => cb(false)); // no camera, microphone, notifications, location...
  ses.setPermissionCheckHandler(() => false);
  ses.webRequest.onHeadersReceived((d, cb) => { // Cloudflare's browser check on the window's page: noted, and the protocol let go before it runs
    if (d.resourceType === 'mainFrame' && W && !W.isDestroyed() && d.webContentsId === W.webContents.id) { let cf = ''; for (const [k, v] of Object.entries(d.responseHeaders || {})) if (k.toLowerCase() === 'cf-mitigated') cf = String(v); challengeDoc = /challenge/i.test(cf); if (challengeDoc) letGo(W.webContents); }
    cb({}); });
  ses.on('will-download', (e, item) => item.setSaveDialogOptions({ title: 'Save from Untitled', defaultPath: path.join(app.getPath('downloads'), item.getFilename()) }));
}
function guard(wc) {
  wc.setWindowOpenHandler(({ url }) => {
    if (url === 'about:blank' || navOk(url)) return { action: 'allow', overrideBrowserWindowOptions: { parent: W && !W.isDestroyed() ? W : undefined, width: 520, height: 720, autoHideMenuBar: true, icon, webPreferences: { ...PREFS } } }; // a sign-in pop-up
    if (/^https:\/\//i.test(url)) shell.openExternal(url); return { action: 'deny' };
  });
  wc.on('did-create-window', child => { child.setMenuBarVisibility(false); guard(child.webContents); });
  const stop = (e, url) => { if (navOk(url)) return; e.preventDefault(); if (/^https:\/\//i.test(url)) shell.openExternal(url); };
  wc.on('will-navigate', stop); wc.on('will-redirect', stop);
  wc.on('will-attach-webview', e => e.preventDefault());
}
/* the JSON answers the page receives. Only the Network domain is used, and only on Untitled's own pages: on a page with Cloudflare's
   browser check the protocol is let go before the check runs (the check is left to run exactly as in any browser) and taken up again
   when the next page starts loading. If it can't attach (DevTools open), the page itself is still read. */
let pend = new Map();
function listen(wc) {
  const d = wc.debugger; if (d.isAttached()) return;
  try { d.attach('1.3'); } catch (e) { return; }
  d.sendCommand('Network.enable', { maxResourceBufferSize: 8e6, maxTotalBufferSize: 64e6 }).catch(() => { });
  if (wc.__utOn) return; wc.__utOn = true;
  d.on('message', (e, method, p) => {
    if (method === 'Network.responseReceived') { const r = p.response || {}, mime = String(r.mimeType || '').toLowerCase();
      if (/json|graphql/.test(mime) || ((p.type === 'XHR' || p.type === 'Fetch') && /^text\/plain/.test(mime))) pend.set(p.requestId, { url: String(r.url || ''), status: r.status | 0, mime }); }
    else if (method === 'Network.loadingFinished') { const x = pend.get(p.requestId); if (!x) return; pend.delete(p.requestId); if (p.encodedDataLength > JSON_MAX) return;
      d.sendCommand('Network.getResponseBody', { requestId: p.requestId }).then(b => keep(x, b)).catch(() => { }); }
    else if (method === 'Network.loadingFailed') pend.delete(p.requestId);
  });
}
function letGo(wc) { pend.clear(); try { if (wc && !wc.isDestroyed() && wc.debugger.isAttached()) wc.debugger.detach(); } catch (e) { } }
function keep(x, b) {
  let text = b && b.base64Encoded ? Buffer.from(b.body || '', 'base64').toString('utf8') : String(b && b.body || ''); if (!text || text.length > JSON_MAX) return;
  text = text.replace(/^\)\]\}',?\s*/, '').trim(); if (!/^[[{]/.test(text)) return; // a JSON answer guarded with )]}'
  let json; try { json = JSON.parse(text); } catch (e) { return; } if (!json || typeof json !== 'object') return;
  cap.push({ ...x, json, size: text.length, text: text.length < 2e6 ? text : '', best: undefined }); capBytes += text.length;
  while (cap.length > 150 || capBytes > CAP_MAX) capBytes -= cap.shift().size;
  soon();
}
const soon = () => { clearTimeout(soonT); soonT = setTimeout(() => look().catch(() => { }), 400); };
function make(main) {
  const ses = session.fromPartition(PART); prep(ses);
  const b = main.getContentBounds(), TOP = 136; // below the app's own bar ("Use this project") at the top of the main window
  const width = Math.max(640, b.width - 48), height = Math.max(480, b.height - TOP - 16);
  const w = new BrowserWindow({ parent: main, x: Math.round(b.x + (b.width - width) / 2), y: Math.round(b.y + TOP), width, height, minWidth: 480, minHeight: 400, show: false,
    title: 'Untitled – Compass Music Player', backgroundColor: '#0f131a', autoHideMenuBar: true, icon, webPreferences: { ...PREFS } });
  w.setMenuBarVisibility(false);
  w.on('page-title-updated', (e, t) => { e.preventDefault(); w.setTitle((t ? String(t).slice(0, 80) + ' – ' : '') + 'Untitled – Compass Music Player'); });
  guard(w.webContents); listen(w.webContents);
  w.webContents.on('did-start-navigation', (e, url, inPlace, isMain) => { if (isMain && !inPlace) listen(w.webContents); });
  for (const ev of ['did-finish-load', 'did-navigate', 'did-navigate-in-page', 'did-stop-loading']) w.webContents.on(ev, soon);
  w.webContents.on('did-fail-load', (e, code, desc, url, isMain) => { if (isMain && code !== -3) send({ phase: 'failed', error: 'Untitled could not be opened (' + String(desc || code).slice(0, 60) + '). Check the connection, then choose Look up again.' }); });
  w.webContents.on('render-process-gone', () => send({ phase: 'failed', error: 'The Untitled window stopped. Choose Look up to open it again.' }));
  w.on('closed', () => { clearInterval(tick); tick = null; clearTimeout(soonT); W = null; send({ phase: closing || 'closed' }); closing = ''; });
  return w;
}
async function open(raw) {
  const href = utUrl(raw); if (!href) return { ok: false, error: 'That is not an Untitled project link. It starts with https://untitled.stream/' };
  const main = getWin(); if (!main || main.isDestroyed()) return { ok: false, error: 'Compass Music Player is not ready yet' };
  link0 = href; cap = []; capBytes = 0; last = null; challengeDoc = false; pend.clear();
  const u = new URL(href), target = TEST ? TEST + u.pathname + u.search : href;
  if (!main.webContents.__utHook) { main.webContents.__utHook = true; main.webContents.on('did-start-navigation', (e, url, inPlace, isMain) => { if (isMain && !inPlace) close('closed'); }); } // the app reloads: its bar is gone, so the window goes too
  if (!W || W.isDestroyed()) W = make(main);
  W.loadURL(target).catch(() => { }); // a failed load is reported by did-fail-load
  W.show(); W.focus(); send({ phase: 'opening' });
  clearInterval(tick); tick = setInterval(() => look().catch(() => { }), 1500);
  return { ok: true };
}
function close(why) { clearInterval(tick); tick = null; if (W && !W.isDestroyed()) { closing = why || 'closed'; W.destroy(); } } // destroy: a page's "leave this page?" can't hold it open

/* ---------- reading the project ---------- */
function cleanTitle(t) { let s = clean(t || ''); s = s.replace(/\s*[|·•–—-]\s*untitled(\.stream)?\s*$/i, '').replace(/^untitled(\.stream)?\s*[|·•–—-]\s*/i, '').trim(); return /^(untitled(\.stream)?|just a moment.*|library|home|sign in|log in)$/i.test(s) ? '' : s; }
function absUrl(s, base) { try { return new URL(String(s), base).href; } catch (e) { return ''; } }
function readNow() { // one reading at a time
  const p = run.then(async () => {
    if (!W || W.isDestroyed()) return null; const wc = W.webContents;
    const checking = challengeDoc || /^just a moment/i.test(wc.getTitle() || ''); if (checking) letGo(wc); // nothing runs in the page while Cloudflare checks it
    let dom = null; if (!checking) try { dom = await wc.executeJavaScriptInIsolatedWorld(1999, [{ code: DOM_JS }]); } catch (e) { }
    if (!W || W.isDestroyed()) return null;
    const page = wc.getURL(), pid = projectId(page) || projectId(link0);
    let best = null;
    for (const c of cap) { if (c.best === undefined) c.best = bestProject(c.json) || null; if (!c.best) continue;
      if (c.idFor !== pid) { c.idFor = pid; c.hasId = !!pid && (c.text ? c.text.includes(pid) : c.url.includes(pid)); }
      const s = c.best.s + (c.hasId ? 8 : 0) + (c.url.includes(pid) && pid ? 4 : 0) - (c.status >= 400 ? 60 : 0);
      if (!best || s > best.s) best = { ...c.best, s, via: 'api' }; }
    const scripts = dom && Array.isArray(dom.scripts) ? dom.scripts : [];
    for (const v of embedded(scripts)) { const b = bestProject(v); if (b && (!best || b.s > best.s)) best = { ...b, via: 'page data' }; }
    if (best && !(best.els.length && best.s >= 5)) best = null; // a weak match (a list of the person's other projects, say) gives nothing, not even a title
    const ld = fromLd(scripts), row = dom && (dom.rows || []).find(r => r.s >= 4 && r.titles.filter(Boolean).length >= 2);
    let tracks = [], via = '';
    if (best) { tracks = ordered(best.els); via = best.via; }
    else if (ld && ld.els.length) { tracks = ordered(ld.els); via = 'json-ld'; }
    else if (row) { tracks = row.titles.filter(Boolean).slice(0, MAX_TRACKS).map((t, i) => ({ n: i + 1, title: clean(t) })); via = 'page rows'; }
    tracks = tracks.filter(t => t.title);
    const ogT = dom ? cleanTitle(dom.ogTitle) : '', by = ogT.match(/^(.+?)\s+by\s+(.+)$/i);
    const title = clean((best && best.title) || (ld && ld.title) || (by ? by[1] : ogT) || (dom && cleanTitle(dom.h1)) || (dom && cleanTitle(dom.title)) || '', 120);
    const artist = clean((best && best.artist) || (ld && ld.artist) || (dom && dom.artist) || (by ? by[2] : '') || '', 120);
    const img = dom && dom.imgs && dom.imgs[0], coverRaw = (best && best.cover) || (ld && ld.cover) || (img && img.src) || (dom && dom.ogImage) || '';
    const cover = coverRaw ? (/^data:image\//i.test(coverRaw) ? coverRaw : absUrl(coverRaw, page)) : '';
    const title0 = dom ? dom.title : W.getTitle(), challenge = checking || /^just a moment/i.test(title0 || '') || /\/cdn-cgi\/challenge-platform\//.test(page);
    let host = ''; try { host = new URL(page).hostname; } catch (e) { }
    const onUt = isTest(page) || utHost(host);
    const phase = challenge ? 'check' : !onUt ? 'signin' : tracks.length ? 'found' : title && cover ? 'partial' : wc.isLoading() || !dom ? 'loading' : 'nothing';
    const res = { title, artist, cover, tracks, via, url: (onUt && canon(page)) || link0 };
    last = { page, phase, res, dom, cap: cap.slice() };
    return { phase, res, onUt };
  });
  run = p.catch(() => { }); return p;
}
async function look() { const r = await readNow(); if (r && W) send({ phase: r.phase, title: r.res.title, artist: r.res.artist, count: r.res.tracks.length, cover: !!r.res.cover }); return r; }

async function fetchCover(u, ses) {
  if (/^data:image\/[a-z+.-]+;base64,/i.test(u)) { const buf = Buffer.from(u.slice(u.indexOf(',') + 1), 'base64'); if (buf.length > COVER_MAX) throw new Error('The cover on Untitled is larger than 15 MB'); const type = sniff(buf); if (!type) throw new Error('The cover on Untitled is not a JPEG, PNG, WebP, GIF or AVIF picture'); return { type, bytes: buf }; }
  if (!coverOk(u)) throw new Error('The cover address on Untitled is not one Compass Music Player can use');
  let r; try { r = await ses.fetch(u, { credentials: 'include', headers: { accept: 'image/avif,image/webp,image/png,image/jpeg,image/gif;q=0.9,*/*;q=0.5' } }); } catch (e) { throw new Error('The cover could not be downloaded from Untitled'); }
  if (!r.ok) throw new Error('The cover could not be downloaded from Untitled (' + r.status + ')');
  if (r.url && !coverOk(r.url)) throw new Error('The cover address on Untitled is not one Compass Music Player can use');
  if (+r.headers.get('content-length') > COVER_MAX) throw new Error('The cover on Untitled is larger than 15 MB');
  const parts = []; let n = 0;
  if (r.body) { const rd = r.body.getReader(); for (;;) { const { done, value } = await rd.read(); if (done) break; n += value.length; if (n > COVER_MAX) { try { await rd.cancel(); } catch (e) { } throw new Error('The cover on Untitled is larger than 15 MB'); } parts.push(Buffer.from(value)); } }
  const buf = Buffer.concat(parts), type = sniff(buf); if (!type) throw new Error('The cover on Untitled is not a JPEG, PNG, WebP, GIF or AVIF picture');
  return { type, bytes: buf };
}
async function use() {
  if (!W || W.isDestroyed()) return { ok: false, error: 'The Untitled window is closed. Choose Look up to open it again.' };
  const r = await readNow(); if (!r) return { ok: false, error: 'The Untitled window is closed. Choose Look up to open it again.' };
  if (r.phase === 'check' || r.phase === 'signin') return { ok: false, error: r.phase === 'check' ? 'Untitled is still checking the browser. Complete the check in the Untitled window first.' : 'Complete the sign-in in the Untitled window first, then open the project.', diag: false };
  const R = r.res; if (!R.title && !R.tracks.length) return { ok: false, error: 'No project was found in the Untitled window yet. Open the project there, then choose Use this project.', diag: true };
  let cover = null, coverErr = '';
  if (R.cover) { try { cover = await fetchCover(R.cover, W.webContents.session); } catch (e) { coverErr = String(e && e.message || e); } }
  close('done');
  return { ok: true, data: { title: R.title, artist: R.artist, tracks: R.tracks, url: R.url, via: R.via, cover, coverErr } };
}

/* ---------- Save details for support: the page's shape, nothing private ---------- */
const SHOW = /^(title|name|artist|display_?name|displayName)$/i;
const PRIV = /^(users?|me|viewer|account|accounts|profile|profiles|session|sessions|auth|owner|members?|collaborators?|followers?|following|contacts?|billing|subscriptions?|customer|invites?|invitations?|teams?|emails?|person|people)$/i;
const EMAIL = /[^\s@]+@[^\s@]+\.[^\s@]+/;
const safeStr = s => EMAIL.test(s) ? '(an email address, left out)' : String(s).slice(0, 200);
function titleIn(o, priv) { if (priv || !o || typeof o !== 'object' || Array.isArray(o)) return ''; for (const k of ['title', 'name', 'display_name', 'displayName']) if (typeof o[k] === 'string' && o[k]) return safeStr(o[k]); return ''; }
function shape(v, d = 0, key = '', priv = false) {
  if (v === null) return 'null';
  if (Array.isArray(v)) { const o = { type: 'array', length: v.length }; const first = v.find(x => x != null); if (first !== undefined && d < 16) o.of = shape(first, d + 1, key, priv);
    const ts = v.length && v.every(x => x && typeof x === 'object' && !Array.isArray(x)) ? v.slice(0, 300).map(x => titleIn(x, priv)) : []; if (ts.some(Boolean)) o.titles = ts; return o; }
  if (typeof v === 'object') { if (d >= 16) return 'object (deeper levels left out)'; const o = {}, ks = Object.keys(v);
    ks.slice(0, 150).forEach((k, i) => { const kk = EMAIL.test(k) ? '(email-like key ' + (i + 1) + ')' : k.slice(0, 80); o[kk] = shape(v[k], d + 1, k, priv || PRIV.test(k) || EMAIL.test(k)); });
    if (ks.length > 150) o['(more keys)'] = ks.length - 150; return o; }
  if (typeof v === 'string') return SHOW.test(key) && !priv ? 'string: ' + safeStr(v) : 'string';
  return typeof v;
}
function details() {
  const L = last || { page: '', phase: '', res: null, dom: null, cap: cap.slice() }, D = L.dom || {};
  const t = s => s ? safeStr(s) : '';
  return { app: 'Compass Music Player', kind: 'Untitled page details for support', version: 1, made: new Date().toISOString(), link: noQuery(link0), page: noQuery(L.page), state: L.phase,
    found: L.res ? { title: t(L.res.title), songs: L.res.tracks.length, trackTitles: L.res.tracks.map(x => t(x.title)), cover: L.res.cover ? noQuery(L.res.cover) : '', from: L.res.via } : null,
    responses: L.cap.map(c => ({ url: noQuery(c.url), status: c.status, type: c.mime, keys: shape(c.json) })),
    page_candidates: { documentTitle: t(D.title), ogTitle: t(D.ogTitle), h1: t(D.h1), ogImage: D.ogImage ? noQuery(D.ogImage) : '', squareImages: (D.imgs || []).map(i => ({ src: noQuery(i.src), natural: i.w + 'x' + i.h, shown: i.rw + 'x' + i.rh })),
      rows: (D.rows || []).map(r => ({ score: r.s, count: r.n, kind: r.sig, withDurations: r.dur, titles: r.titles.map(t) })),
      scripts: (D.scripts || []).map(s => ({ id: s.a.id, type: s.a.type, length: s.body.length })), embeddedData: embedded(D.scripts || []).slice(0, 30).map(v => shape(v)) } };
}
async function saveDetails() {
  if (W && !W.isDestroyed()) await readNow().catch(() => { });
  try {
    const dir = app.getPath('downloads'), stamp = new Date().toISOString().slice(0, 16).replace('T', ' ').replace(':', '.');
    let f = path.join(dir, `Compass Music Player - Untitled details ${stamp}.json`); for (let i = 2; fs.existsSync(f); i++) f = path.join(dir, `Compass Music Player - Untitled details ${stamp} (${i}).json`);
    fs.writeFileSync(f, JSON.stringify(details(), null, 1)); shell.showItemInFolder(f); return { ok: true, name: path.basename(f) };
  } catch (e) { return { ok: false, error: 'The details could not be saved: ' + String(e && e.message || e) }; }
}

/* tp- calls: main.js only lets them through from the main window's own page */
function register(ipcMain, opts) {
  getWin = opts.getWin; icon = opts.icon;
  ipcMain.handle('tp-ut-open', (e, url) => open(url));
  ipcMain.handle('tp-ut-use', () => use());
  ipcMain.handle('tp-ut-close', () => { close('closed'); return true; });
  ipcMain.handle('tp-ut-show', () => { if (W && !W.isDestroyed()) { W.show(); W.focus(); return true; } return false; });
  ipcMain.handle('tp-ut-details', () => saveDetails());
}
module.exports = { register, _test: { utUrl, navOk, coverOk, canon, noQuery, shape, details: (l, lk) => { last = l; link0 = lk || ''; return details(); }, embedded, bestProject, ordered } };
