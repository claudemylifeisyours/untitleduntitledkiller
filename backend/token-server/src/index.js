// Compass token server: the only place tokens are made.
// Routes (all JSON):
//   GET  /v1/health
//   GET  /v1/key                     public key the app uses to check token certificates
//   GET  /v1/tokens                  your tokens, each with its signed certificate        (signed in)
//   POST /v1/claim   {release}       claim a free release                                  (signed in)
//   POST /v1/redeem  {code}          redeem a QR card or wholesale code                    (signed in)
//   POST /v1/tokens/:id/redeem       open (redeem) your sealed copy; counted as the sale    (signed in, owner)
//   GET  /v1/files/:release/:name    download a file of a release you own                  (signed in)
// A new copy arrives sealed (redeemed NULL): its audio and files are refused (409, sealed: true) until its owner opens it.
//   POST /v1/untitled/peek {url}     an Untitled project's title, artist, cover and tracklist (src/untitled.js)  (signed in)
//   POST /v1/soundcloud/peek {url}   a SoundCloud playlist or album: the songs the artist made free to download (files only with a registered app), the rest listed as skipped (src/soundcloud.js)  (signed in)
//   POST /v1/admin/release {...}     create or update a release                            (admin)
//   POST /v1/admin/codes {release, count, batch}   make one-time codes, returned once     (admin)
// Paid checkout, the Stripe webhook, the desktop buy page and the sales report: src/charts.js (chart tracking, docs/plan-charts.md).
// Signed in = a Firebase ID token in "Authorization: Bearer ...".

import { adminPage } from './admin.js';
import { friendsRoute, socialAdmin } from './friends.js'; // C1
import { vaultRoute } from './vault.js'; // C7
import { redeemPage } from './redeem-page.js'; // the page a code-pack QR opens: /redeem
import { packsRoute } from './packs.js'; // wholesale code packs: /v1/me/packs, printable sheets, admin void (src/packs.js)
import { artistsSite } from './artists-site.js'; // Music Store for Artists: /artists
import { removalsRoute, holdsOf } from './removals.js'; // hide / remove digital albums (042, src/removals.js)
import { versionsRoute, servedVersions, versionFor, hasVersions, dropSong } from './versions.js'; // song versions (041, src/versions.js)
import { partnerRoute, ownsRelease } from './partner.js'; // Partners: publish without artist verification, edit your own releases, vinyl (src/partner.js)
import { account as cloudAccount, limitOf, canUpload, TRIAL_MS, TIER_GB, tierOf, drawerSync, hasPro, enforced, drawerUsage, removeOnce, giveBack, isTester, apmOk, testerMode, freeTracks, TESTER_APM_GB } from './cloud.js';
import { PLANS, planLimitBytes, planKeyOf, apmGbOf, trackCapOf, cutOf, seatsOf, CLOUD_TRACK_MAX_MB } from './cloud.js'; // six-plan model: the admin plan editor + plan-orders ledger read it
import { mobilePage } from './mobile.js';
import * as APPICON from './appicon.js';
import { cloudRoute } from './cloud.js';
import { profilesRoute } from './profiles.js';
import { searchRoute } from './search.js'; // people and posts search: /v1/search (bh-social2)
import { postsRoute, postsCleanup } from './posts.js'; // the Social page's posts: /v1/posts, /v1/feed, /v1/u/:handle/posts (bh-social)
import { feed2Route } from './feed2.js'; // reposts, bookmarks, polls, pins, edits, views, Trending, link pictures (bh-social-x)
import { artistsRoute, artistNames } from './artists.js';
import { msgRoute, ChatRoom, msgCleanup } from './messages.js';
import { hit, clientIp, slowDown, parseRange, readObj } from './limits.js';
import { mpuCleanup } from './cloud.js';
import { hubRoute, DeviceHub, relayCleanup, sendAdminRoute } from './hub.js'; // Compass Connect: your devices play and control each other (bh-connect)
import { downloadPage, downloadInfo } from './download.js'; // the download site at /download (and /)
import { callRoute, CallBox } from './calls.js'; // voice and video calls with screen sharing: WebRTC peer to peer, encrypted signaling (bh-calls)
import { shareRoute } from './share.js'; // link sharing: /v1/shares (owner) and /s/:id (public)
import { soundcloudRoute } from './soundcloud.js'; // Add to Library by link, SoundCloud side: /v1/soundcloud/peek and /v1/soundcloud/file (bh-linkadd)
import { untitledRoute } from './untitled.js'; // Match to an Untitled link: /v1/untitled/peek and its cover (bh-zipimp)
import { chartsRoute, payConfig, chartStatus, checkUpc, checkIsrcs, songsOf, checkReleased, checkTitles, songTitles } from './charts.js'; // chart tracking (bh-charts): Stripe checkout, sales, UPC/ISRC, weekly report
import { billingRoute, plansWebhook } from './plans.js'; // subscriptions + the $9.99 app: checkout, portal, sync, and the plan webhook (migration 049)
import { featuresPublic, featuresAdmin } from './features.js'; // the switch for The Stream (owner, 2026-12-01)
import { shareAdminRoute } from './follow.js';
import { collabRoute, collabPublic, collabAdminRoute } from './collab.js'; // group projects: collaborators, roles, contributions (bh-collab, docs/plan-collab.md)
import { presenceRoute, presenceCleanup } from './presence.js'; // activity status on Social profiles (bh-presence)
import { communitiesRoute } from './communities.js'; // Communities (migration 036)
import { streamRoute, tipsWebhook } from './stream.js'; // The Stream and Tips (migration 036)
import { stream2Route } from './stream2.js'; // Regional and Global Stream, CMP Veterans, seasons (migration 038)
import { panelRoute, audit } from './panel-api.js'; // the admin panel's own routes: overview, logs, reports, audit, album folders (src/admin.js is the page)
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'access-control-allow-origin': '*' } });
const fail = (status, error) => json({ error }, status);
const b64u = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64u = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), c => c.charCodeAt(0));
const rid = (n = 16) => b64u(crypto.getRandomValues(new Uint8Array(n)));
const sha256 = async s => b64u(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));
const normCode = c => String(c || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
const sealedFail = () => json({ error: 'Open this album first', sealed: true }, 409); // a copy nobody has opened yet: no audio or files

/* ---------- Firebase sign-in: check the ID token's signature against Google's published keys ---------- */
let googleKeys = null, googleKeysAt = 0;
const devHostOk = req => { let h = ''; try { h = new URL(req.url).hostname; } catch (e) { return false; } return h === 'localhost' || h === '127.0.0.1' || h === '::1' || h.endsWith('.localhost') || !h.includes('.'); }; // dev auth only off a loopback/bare host, never the live *.workers.dev
async function firebaseUser(req, env) {
  const h = req.headers.get('authorization') || '', t = h.startsWith('Bearer ') ? h.slice(7) : '';
  if (!t) return null;
  if (env.DEV_AUTH === '1' && t.startsWith('dev:') && devHostOk(req)) { const [, uid, email = '', at = ''] = t.split(':'); return { uid, email, authTime: at ? +at : Math.floor(Date.now() / 1000) }; } // local tests only; refused on a real domain even if DEV_AUTH leaks into production
  const [hd, pl, sg] = t.split('.'); if (!sg) return null;
  let head, body; try { head = JSON.parse(new TextDecoder().decode(unb64u(hd))); body = JSON.parse(new TextDecoder().decode(unb64u(pl))); } catch (e) { return null; }
  const now = Date.now() / 1000, proj = env.FIREBASE_PROJECT;
  if (head.alg !== 'RS256' || body.aud !== proj || body.iss !== 'https://securetoken.google.com/' + proj || !(body.exp > now) || !(body.iat <= now + 300) || !body.sub) return null;
  if (!googleKeys || Date.now() - googleKeysAt > 3600e3) {
    const r = await fetch('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com'); if (!r.ok) return null;
    googleKeys = (await r.json()).keys || []; googleKeysAt = Date.now();
  }
  const jwk = googleKeys.find(k => k.kid === head.kid); if (!jwk) return null;
  const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
  const ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, unb64u(sg), new TextEncoder().encode(hd + '.' + pl));
  return ok ? { uid: body.sub, email: (body.email_verified && body.email) || '', authTime: +body.auth_time || 0 } : null; // authTime: when this person last signed in (seconds); the Partner publish check wants a recent one
}
const isAdmin = (u, env) => !!u && !!u.email && String(env.ADMIN_EMAILS || '').toLowerCase().split(',').map(s => s.trim()).includes(u.email.toLowerCase());

/* ---------- certificates: the server signs each token; the app checks the signature for the verified seal ---------- */
let signKey = null, macKey = null;
/* stream links: an audio element can't send a sign-in header, so the server hands out short-lived signed links */
async function mac(env) { if (!macKey) { const { d } = JSON.parse(env.TOKEN_KEY); macKey = await crypto.subtle.importKey('raw', await crypto.subtle.digest('SHA-256', new TextEncoder().encode('stream:' + d)), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']); } return macKey; }
/* files people uploaded are only ever served as media: an uploaded HTML or SVG file must never run as a page on this site */
const safeType = t => { t = String(t || '').toLowerCase().split(';')[0].trim(); return /^(audio|video|model)\/[a-z0-9.+-]+$/.test(t) || (/^image\/[a-z0-9.+-]+$/.test(t) && !t.includes('svg')) ? t : t ? 'application/octet-stream' : 'audio/mpeg'; };
/* the web app and admin pages (bh-sec3): never inside someone else's frame (clickjacking), HTTPS only, no plug-ins, no base hijack.
   Script sources are left open (the pages load Firebase and three.js from CDNs and use inline scripts). */
const PAGE_HDRS = { 'content-security-policy': "frame-ancestors 'none'; base-uri 'self'; object-src 'none'; form-action 'self'", 'x-frame-options': 'DENY', 'referrer-policy': 'strict-origin-when-cross-origin', 'x-content-type-options': 'nosniff', 'permissions-policy': 'microphone=(), geolocation=()' };
const HSTS = 'max-age=31536000; includeSubDomains';
/* drafts (bh-sec3): an unlisted release's cover and CD design are only for admins and people who own a copy */
/* signed cover links: a cover is loaded as a CSS background (an image request can't send a sign-in header), so the profile endpoint hands out a link for an unlisted release's cover that
   carries an expiry and an HMAC over the release id (the same key as streamLink). Only that one cover opens with it; a changed id, expiry or signature gets nothing. */
const COVER_TTL = 6 * 3600e3;
async function coverSign(env, id, e) { return b64u(await crypto.subtle.sign('HMAC', await mac(env), new TextEncoder().encode('cover|' + id + '|' + e))); }
async function coverLink(env, id) { const e = Math.ceil(Date.now() / 3600e3) * 3600e3 + COVER_TTL; /* on the hour: the same link for an hour, so the browser can keep it */ return `/v1/store/${encodeURIComponent(id)}/cover?e=${e}&g=${await coverSign(env, id, e)}`; }
async function coverSigOk(env, id, e, g) { if (!/^\d{10,16}$/.test(String(e || '')) || !g || +e < Date.now() || +e > Date.now() + COVER_TTL + 3600e3) return false; try { return await crypto.subtle.verify('HMAC', await mac(env), unb64u(String(g)), new TextEncoder().encode('cover|' + id + '|' + e)); } catch (err) { return false; } }
async function releaseSeen(req, env, id, sig) {
  const rel = await env.DB.prepare('SELECT listed, cover FROM releases WHERE id = ?').bind(id).first(); if (!rel) return null; if (rel.listed) return rel;
  if (sig && await coverSigOk(env, id, sig.e, sig.g)) return rel; // only the cover route passes a signature
  const u = await firebaseUser(req, env); if (!u) return null; if (isAdmin(u, env)) return rel;
  if (await env.DB.prepare('SELECT 1 FROM tokens WHERE owner = ? AND release = ?').bind(u.uid, id).first()) return rel;
  return (await ownsRelease(env, u, id)) ? rel : null; // the creator sees their own draft (src/partner.js)
}
const SAFE_HDRS = { 'x-content-type-options': 'nosniff', 'content-security-policy': "default-src 'none'; sandbox" };
async function streamLink(env, rel, name, uid) { const body = b64u(new TextEncoder().encode(JSON.stringify({ r: rel, n: name, u: uid, e: Date.now() + 6 * 3600e3 }))); return '/v1/s/' + body + '.' + b64u(await crypto.subtle.sign('HMAC', await mac(env), new TextEncoder().encode(body))); }
async function streamCheck(env, t) { const [body, sig] = String(t).split('.'); if (!sig) return null; let ok = false; try { ok = await crypto.subtle.verify('HMAC', await mac(env), unb64u(sig), new TextEncoder().encode(body)); } catch (e) { } if (!ok) return null; try { const x = JSON.parse(new TextDecoder().decode(unb64u(body))); return x && x.e > Date.now() ? x : null; } catch (e) { return null; } }
async function signer(env) {
  if (!signKey) { const { alg, key_ops, ...jwk } = JSON.parse(env.TOKEN_KEY); signKey = await crypto.subtle.importKey('jwk', jwk, { name: 'Ed25519' }, false, ['sign']); }
  return signKey;
}
async function certFor(env, tok) {
  const payload = b64u(new TextEncoder().encode(JSON.stringify({ v: 1, tok: tok.id, rel: tok.release, owner: tok.owner, no: tok.no ?? null, origin: tok.origin, minted: tok.minted })));
  const sig = b64u(await crypto.subtle.sign({ name: 'Ed25519' }, await signer(env), new TextEncoder().encode(payload)));
  return { payload, sig };
}
function publicKey(env) { const { kty, crv, x } = JSON.parse(env.TOKEN_KEY); return { kty, crv, x }; }

/* ---------- minting: one token per person per release ---------- */
/* owner (2026-12-01): every account gets Movie by sxteen ways as a digital album when it first lists its albums. Given once: an account that ever
   held a copy (traded, sold or taken back) does not get another. Only while the release is listed and free. BIG HATER stays a normal free Store album. */
const WELCOME_RELEASE = 'sxteen-ways-movie';
async function welcomeGift(env, uid) {
  try {
    const had = await env.DB.prepare('SELECT 1 FROM events e JOIN tokens t ON t.id = e.token WHERE e.to_uid = ? AND t.release = ? LIMIT 1').bind(uid, WELCOME_RELEASE).first();
    if (had) return;
    const own = await env.DB.prepare('SELECT 1 FROM tokens WHERE owner = ? AND release = ?').bind(uid, WELCOME_RELEASE).first(); if (own) return;
    const rel = await env.DB.prepare('SELECT free, listed FROM releases WHERE id = ?').bind(WELCOME_RELEASE).first(); if (!rel || !rel.free || !rel.listed) return;
    await mint(env, uid, WELCOME_RELEASE, 'free', 'welcome');
  } catch (e) { }
}
async function mint(env, uid, release, origin, detail) {
  const have = await env.DB.prepare('SELECT * FROM tokens WHERE owner = ? AND release = ?').bind(uid, release).first();
  if (have) return { token: have, already: true };
  const rel = await env.DB.prepare('SELECT * FROM releases WHERE id = ?').bind(release).first();
  if (!rel) return { error: 'No such release' };
  if (rel.size != null && rel.minted >= rel.size) return { error: 'Sold out' };
  /* PLACEHOLDER before 1.0 (docs/placeholders.md #9): album token mystery hunts. A release may set a chance (e.g. 1 in 1,200) that a minted copy
     is a rare token with an alternate cover or tracklist. Today every mint is the standard copy; the roll, the rare variant and its art and tracklist go here. */
  const tok = { id: 'tok_' + rid(12), release, owner: uid, no: null, origin, minted: Date.now() };
  // the edition count only moves if it hasn't been reached, so two people can't get the same last copy
  const res = await env.DB.batch([
    env.DB.prepare('UPDATE releases SET minted = minted + 1 WHERE id = ? AND (size IS NULL OR minted < size)').bind(release),
    env.DB.prepare('INSERT INTO tokens (id, release, owner, no, origin, minted) SELECT ?, ?, ?, (SELECT minted FROM releases WHERE id = ?), ?, ? WHERE changes() > 0').bind(tok.id, tok.release, tok.owner, tok.release, tok.origin, tok.minted),
    env.DB.prepare("INSERT INTO events (token, kind, to_uid, at, detail) SELECT ?, 'mint', ?, ?, ? WHERE changes() > 0").bind(tok.id, uid, tok.minted, detail || origin),
  ]);
  if (!res[1].meta.changes) return { error: 'Sold out' };
  tok.no = (await env.DB.prepare('SELECT no FROM tokens WHERE id = ?').bind(tok.id).first()).no;
  return { token: tok, size: rel.size };
}

async function route(req, env, ctx) {
  const waitUntil = p => { if (ctx && ctx.waitUntil) ctx.waitUntil(p); else return p; }; // work after the answer (link previews)
  const url = new URL(req.url), p = url.pathname, m = req.method;
  { const sr = await shareRoute(req, env, { json, fail, firebaseUser }); if (sr) return sr; }
  if (m === 'OPTIONS') return new Response(null, { headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization, content-type', 'access-control-allow-methods': 'GET, POST, PUT, DELETE' } });
  if (p === '/v1/health') return json({ ok: true });
  if (p === '/v1/key') return json({ alg: 'Ed25519', key: publicKey(env) });
  /* owner: on an iPhone home-screen app, Google sign-in in a popup leaves the app for Safari and never comes back. The home-screen app signs in with a
     redirect through this same address instead: /__/auth/* is passed through to Firebase's own sign-in pages, so the whole round trip stays inside the app. */
  if (p.startsWith('/__/auth/') || p.startsWith('/__/firebase/')) { const up = new URL(p + url.search, 'https://' + env.FIREBASE_PROJECT + '.firebaseapp.com'); const r = await fetch(up, { method: m, headers: req.headers, body: m === 'GET' || m === 'HEAD' ? undefined : req.body, redirect: 'manual' }); return new Response(r.body, { status: r.status, headers: r.headers }); }
  const fbCfg = { apiKey: env.FIREBASE_WEB_KEY || '', authDomain: env.FIREBASE_PROJECT + '.firebaseapp.com', projectId: env.FIREBASE_PROJECT, selfAuth: url.host };
  if ((p === '/download' || p === '/download/' || p === '/') && req.method === 'GET') return new Response(downloadPage({ ...(await downloadInfo(REPO, macRelease, env)), ...(await appsAvailable(env)) }), { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'public, max-age=300', ...PAGE_HDRS } }); /* the download site: Windows and Mac */
  if (p.startsWith('/download/') && req.method === 'GET') return downloadApp(p.slice(10), env); /* Get desktop app: the newest Windows installer or Mac .dmg */
  { let dp = p; try { dp = decodeURIComponent(p); } catch (e) { } const dm = dp.match(/^\/dl\/([A-Za-z0-9][A-Za-z0-9 ._()\/-]*)$/); /* names with spaces and brackets too (store songs like "01 Movie Intro.wav"), the same names the app's updater accepts */ if (dm && !dm[1].includes('..') && !dm[1].includes('//') && (req.method === 'GET' || req.method === 'HEAD')) { /* Compass's own download + update store (installer, update feed, hotfix page files, icon): served from R2, never from GitHub, so the app never uses the repo as a CDN and no outage or suspension can break it */
    /* live app files are also kept per version (dl/apps/<version>/...): the updater asks for ?v=<version>, so a check that lands
       while a new version is being uploaded still gets a matching set (owner hit "A downloaded file did not match" mid-publish) */
    let o = null, key = 'dl/' + dm[1]; { let v = ''; try { v = new URL(req.url).searchParams.get('v') || ''; } catch (e) { } if (env.FILES && /^app\//.test(dm[1]) && /^\d+(\.\d+){1,3}$/.test(v)) o = await env.FILES.get('dl/apps/' + v + '/' + dm[1].slice(4)); }
    if (!o) o = env.FILES && await env.FILES.get(key); if (!o) return new Response('Not found', { status: 404 });
    const isExe = /\.(exe|dmg|zip|blockmap|apk)$/.test(dm[1]), feed = dm[1].endsWith('latest.json');
    const h = new Headers({ 'content-type': o.httpMetadata && o.httpMetadata.contentType || 'application/octet-stream', 'content-length': String(o.size), 'cache-control': /\.apk$/.test(dm[1]) ? 'no-cache' /* a new phone build replaces the APK in place: never hand out a stale one */ : feed ? 'public, max-age=60' : isExe ? 'public, max-age=600' : 'public, max-age=300', 'access-control-allow-origin': '*' });
    if (isExe) h.set('content-disposition', 'attachment; filename=\"' + dm[1].split('/').pop() + '\"');
    return new Response(req.method === 'HEAD' ? null : o.body, { headers: h }); } }
  { const ic2 = p.match(/^\/app\/icon-(navy|red)-(180|192|512)\.png$/); if (ic2) { const b = Uint8Array.from(atob(APPICON[ic2[1].toUpperCase() + '_' + ic2[2]]), c => c.charCodeAt(0)); return new Response(b, { headers: { 'content-type': 'image/png', 'cache-control': 'public, max-age=86400' } }); } } /* the admin (Releases) icon is navy, the artists site's red */
  { const ic = p.match(/^\/app\/icon-(180|192|512)\.png$/); if (ic) { const b = Uint8Array.from(atob(APPICON['ICON_' + ic[1]]), c => c.charCodeAt(0)); return new Response(b, { headers: { 'content-type': 'image/png', 'cache-control': 'public, max-age=86400' } }); } } /* the home-screen icon: the same Compass disc as the Windows app */
  if (p === '/app/manifest.webmanifest') return new Response(JSON.stringify({ name: 'Compass Music Player', short_name: 'Compass', start_url: '/app', display: 'standalone', background_color: '#0b0b0c', theme_color: '#0b0b0c', icons: [{ src: '/app/icon-192.png', sizes: '192x192', type: 'image/png' }, { src: '/app/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any maskable' }] }), { headers: { 'content-type': 'application/manifest+json', 'cache-control': 'public, max-age=86400' } });
  if (p === '/app/admin.webmanifest') return new Response(JSON.stringify({ name: 'Compass Admin', short_name: 'Admin', start_url: '/admin', scope: '/admin', display: 'standalone', background_color: '#0b0b0c', theme_color: '#0b0b0c', icons: [{ src: '/app/icon-navy-192.png', sizes: '192x192', type: 'image/png' }, { src: '/app/icon-navy-512.png', sizes: '512x512', type: 'image/png', purpose: 'any maskable' }] }), { headers: { 'content-type': 'application/manifest+json', 'cache-control': 'public, max-age=86400' } });
  { const convHost = /(^|\.)compassconverter\.com$/i.test(url.hostname); /* the converter has its own address: compassconverter.com and /convert open the converter page with no sign-in (owner 2026-12-09) */
    if (p === '/convert' || p === '/convert/' || (convHost && (p === '/' || p === '/app' || p === '/app/'))) return new Response(mobilePage(fbCfg), { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', ...PAGE_HDRS, 'permissions-policy': 'microphone=(self), geolocation=()' } }); }
  if (p === '/app' || p === '/app/') { const pane = /^[a-z]{3,12}$/.test(url.searchParams.get('pane') || ''); /* a popped-out page (/app?pane=<page>) is framed by the app itself (its in-app panel): same origin only; the app page stays unframeable */
    return new Response(mobilePage(fbCfg), { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', ...PAGE_HDRS, ...(pane ? { 'content-security-policy': PAGE_HDRS['content-security-policy'].replace("frame-ancestors 'none'", "frame-ancestors 'self'"), 'x-frame-options': 'SAMEORIGIN' } : {}), 'permissions-policy': 'microphone=(self), geolocation=()' /* bh-web-messages: voice messages record on this page only */ } }); }
  { const sm = p.match(/^\/v1\/s\/([A-Za-z0-9_.-]+)$/); if (sm && m === 'GET') { // a signed stream link; supports Range so the player can skip
    const x = await streamCheck(env, sm[1]); if (!x) return fail(403, 'This link has expired'); if (!env.FILES) return fail(503, 'Downloads are not enabled');
    const key = x.r.startsWith('~') ? `relay/${x.r.slice(1)}/${x.n}` : x.r.startsWith('@') ? `users/${x.r.slice(1)}/${x.n}` : `releases/${x.r}/${x.n}`, rg = req.headers.get('range');
    if (rg) { const head = await env.FILES.head(key); if (!head) return fail(404, 'File not found'); const size = head.size, R = parseRange(rg, size);
      const hd = { 'content-type': safeType(head.httpMetadata && head.httpMetadata.contentType), ...SAFE_HDRS, 'accept-ranges': 'bytes', 'access-control-allow-origin': '*' };
      if (R && R.bad) return new Response(null, { status: 416, headers: { ...hd, 'content-range': `bytes */${size}` } });
      if (R) { const obj = await env.FILES.get(key, { range: { offset: R.start, length: R.end - R.start + 1 } }); return new Response(obj.body, { status: 206, headers: { ...hd, 'content-range': `bytes ${R.start}-${R.end}/${size}`, 'content-length': String(R.end - R.start + 1) } }); } }
    const obj = await env.FILES.get(key); if (!obj) return fail(404, 'File not found');
    return new Response(obj.body, { headers: { 'content-type': safeType(obj.httpMetadata && obj.httpMetadata.contentType), ...SAFE_HDRS, 'content-length': String(obj.size), 'accept-ranges': 'bytes', 'access-control-allow-origin': '*' } }); } }
  if ((p === '/artists' || p === '/artists/') && m === 'GET') return new Response(artistsSite({ apiKey: env.FIREBASE_WEB_KEY || '', authDomain: env.FIREBASE_PROJECT + '.firebaseapp.com', projectId: env.FIREBASE_PROJECT }, env.DEV_AUTH === '1'), { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', ...PAGE_HDRS } }); // the website for artists (src/artists-site.js)
  if (p === '/redeem' && m === 'GET') return new Response(redeemPage({ apiKey: env.FIREBASE_WEB_KEY || '', authDomain: env.FIREBASE_PROJECT + '.firebaseapp.com', projectId: env.FIREBASE_PROJECT }, env.DEV_AUTH === '1'), { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', ...PAGE_HDRS } });
  if (p === '/admin' || p === '/admin/') return new Response(adminPage({ apiKey: env.FIREBASE_WEB_KEY || '', authDomain: env.FIREBASE_PROJECT + '.firebaseapp.com', projectId: env.FIREBASE_PROJECT }, env.DEV_AUTH === '1'), { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', ...PAGE_HDRS } });
  // the public Store: listed releases and their covers
  if (p === '/v1/store' && m === 'GET') { const pay = payConfig(env); // SELECT *: the Store keeps working before migration 020 adds checkout
    const rows = (await env.DB.prepare('SELECT * FROM releases WHERE listed = 1 ORDER BY created DESC').all()).results, names = await artistNames(env, rows.map(r => r.artist_user)); for (const r of rows) if (names[r.artist_user]) r.artist = names[r.artist_user]; const fr = await env.DB.prepare("SELECT value FROM settings WHERE key = 'front'").first().catch(() => null);
    return json({ front: fr ? JSON.parse(fr.value) : {}, pay: { on: pay.on, turnstile: pay.on ? pay.siteKey : null }, releases: rows.map(({ id, title, artist, free, price, size, minted, cover, files, description, created, updated, cdkit, vinylkit, family, edition, artist_user, theme, checkout, released, titles }) => ({ id, family: family || null, edition: edition || null, title, artist, free, price, size, minted, cover: cover ? '/v1/store/' + id + '/cover?v=' + (updated || 0) : null, description, created, updated, artist_user, theme: theme === 'dk' ? null : theme /* the cut 'dk' style (owner 2026-12-07) is never offered as a release theme */, songs: JSON.parse(files || '[]'), released: released || null, titles: songTitles({ titles }), checkout: !!(pay.on && checkout && !free && price > 0), cdkit: (() => { try { const k = JSON.parse(cdkit || 'null'); return k && k.keys && k.keys.length ? k : null; } catch (e) { return null; } })(), vinylkit: (() => { try { const k = JSON.parse(vinylkit || 'null'); return k && k.keys && k.keys.length ? k : null; } catch (e) { return null; } })() })) }); }
  { const kc = p.match(/^\/v1\/store\/([^/]+)\/cd\/([a-zA-Z]{2,12})$/); if (kc && m === 'GET') { // a baked panel of a release's CD design
    if (!(await releaseSeen(req, env, decodeURIComponent(kc[1])))) return fail(404, 'No CD design'); const glb = kc[2] === 'model', obj = env.FILES && await env.FILES.get(`releases/${decodeURIComponent(kc[1])}/cd/${kc[2]}.${glb ? 'glb' : 'png'}`); if (!obj) return fail(404, 'No CD design');
    return new Response(obj.body, { headers: { 'content-type': glb ? 'model/gltf-binary' : 'image/png', 'cache-control': 'public, max-age=300', 'access-control-allow-origin': '*' } }); } }
  if (p === '/v1/store/banner' && m === 'GET') { const obj = env.FILES && await env.FILES.get('store/banner'); if (!obj) return fail(404, 'No banner'); return new Response(obj.body, { headers: { 'content-type': obj.httpMetadata && obj.httpMetadata.contentType || 'image/jpeg', 'cache-control': 'public, max-age=300', 'access-control-allow-origin': '*', ...SAFE_HDRS } }); }
  { const sc = p.match(/^\/v1\/store\/([^/]+)\/cover$/); if (sc && m === 'GET') { /* fast covers (owner: "images take too long to load on web and mobile"): ?s=t serves the small thumb.webp when the release has one; answers are kept at the edge, keyed by the URL (the apps add ?v=<updated>, so a new cover is a new URL) */
    const ce = caches.default, ck = new Request(new URL(req.url).toString(), { method: 'GET' }), hit = await ce.match(ck).catch(() => null); if (hit) return hit;
    const id = decodeURIComponent(sc[1]), rel = await releaseSeen(req, env, id, { e: url.searchParams.get('e'), g: url.searchParams.get('g') }); if (!rel || !rel.cover || !env.FILES) return fail(404, 'No cover');
    const small = url.searchParams.get('s') === 't', obj = (small && await env.FILES.get(`releases/${id}/thumb.webp`)) || await env.FILES.get(`releases/${id}/${rel.cover}`); if (!obj) return fail(404, 'No cover');
    const res = new Response(obj.body, { headers: { 'content-type': obj.httpMetadata && obj.httpMetadata.contentType || 'image/jpeg', 'cache-control': !rel.listed ? 'private, max-age=600' : url.searchParams.get('v') ? 'public, max-age=2592000, immutable' : 'public, max-age=3600, stale-while-revalidate=86400', 'access-control-allow-origin': '*', ...SAFE_HDRS } });
    if (rel.listed && ctx && ctx.waitUntil) ctx.waitUntil(ce.put(ck, res.clone()).catch(() => { })); /* only listed releases are kept at the edge: a draft's cover stays private to its creator */ return res; } }

  { const bl = await billingRoute(req, env, p, m, { json, fail, firebaseUser, hit, slowDown, clientIp }); if (bl) return bl; } // subscriptions + the $9.99 app: config, checkout, portal, sync (src/plans.js); applies immediately
  { const ch = await chartsRoute(req, env, p, m, { json, fail, firebaseUser, isAdmin, mint, hit, clientIp, slowDown, PAGE_HDRS, tipsWebhook, plansWebhook }); if (ch) return ch; } // checkout, Stripe webhook, buy page, sales (src/charts.js); each checks sign-in itself
  { const pk = await packsRoute(req, env, p, m, { json, fail, firebaseUser, isAdmin: u => isAdmin(u, env), sha256, normCode, hit }); if (pk) return pk; } // wholesale code packs
  { const ar = await artistsRoute(req, env, p, m, { json, fail, firebaseUser, isAdmin: u => isAdmin(u, env) }); if (ar) return ar; } // artist pages (src/artists.js)
  { const rr = await removalsRoute(req, env, p, m, { json, fail, firebaseUser, isAdmin: u => isAdmin(u, env) }); if (rr) return rr; } // /v1/me/library-state, the artist's removal totals, the admin's Removals (src/removals.js); before partners, which owns the rest of /v1/me/releases
  { const pa = await partnerRoute(req, env, p, m, { json, fail, firebaseUser, isAdmin: u => isAdmin(u, env), releaseSeen }); if (pa) return pa; } // Partners and creators' releases (src/partner.js); each route checks sign-in, ownership or admin itself
  { const se = await searchRoute(req, env, { json, fail, signedIn: () => firebaseUser(req, env) }); if (se) return se; } // search (src/search.js)
  { const st = await streamRoute(req, env, { json, fail, signedIn: () => firebaseUser(req, env), isAdmin: u => isAdmin(u, env) }); if (st) return st; } // The Stream: picks, suggested artists, songs, timed comments, tips (src/stream.js)
  { const co = await communitiesRoute(req, env, { json, fail, signedIn: () => firebaseUser(req, env) }); if (co) return co; } // Communities (src/communities.js)
  { const s2 = await stream2Route(req, env, { json, fail, signedIn: () => firebaseUser(req, env), isAdmin: u => isAdmin(u, env) }); if (s2) return s2; } // Regional and Global Stream, Veterans, seasons (src/stream2.js)
  { const fx = await feed2Route(req, env, { json, fail, signedIn: () => firebaseUser(req, env), waitUntil }); if (fx) return fx; } // the X side of the feed (src/feed2.js); before posts
  { const po = await postsRoute(req, env, { json, fail, signedIn: () => firebaseUser(req, env), isAdmin: u => isAdmin(u, env), waitUntil }); if (po) return po; } // posts and the feed (src/posts.js); before profiles, which owns the rest of /v1/u/ and /v1/pub/
  { const pe = await presenceRoute(req, env, p, m, { firebaseUser, json, fail }); if (pe) return pe; } // /v1/me/presence (src/presence.js); checks sign-in itself
  { const pr = await profilesRoute(req, env, { json, fail, signedIn: () => firebaseUser(req, env), isAdmin: u => isAdmin(u, env), coverLink: id => coverLink(env, id) }); if (pr) return pr; } // profiles, follows, blocks (src/profiles.js; some work signed out)
  { const hr = await hubRoute(req, env, p, m, { firebaseUser, json, fail, streamLink }); if (hr) return hr; } // Compass Connect (src/hub.js); checks sign-in itself
  { const cr = await callRoute(req, env, p, m, { firebaseUser, json, fail }); if (cr) return cr; } // calls (src/calls.js); checks sign-in itself
  { const fr = await friendsRoute(req, env, p, m, { firebaseUser, json, fail }); if (fr) return fr; } // C1: friends = mutual follows (src/friends.js)
  { const vr = await vaultRoute(req, env, p, m, { firebaseUser, isAdmin, json, fail }); if (vr) return vr; } // C7: group chat storage (src/vault.js)
  { const mr = await msgRoute(req, env, p, m, { firebaseUser, isAdmin, json, fail }); if (mr) return mr; } // encrypted messages (src/messages.js); checks sign-in itself
  { const sr = await soundcloudRoute(req, env, p, m, { firebaseUser, json, fail }); if (sr) return sr; } // bh-linkadd
  { const ur = await untitledRoute(req, env, p, m, { firebaseUser, json, fail }); if (ur) return ur; } // Match to an Untitled link (src/untitled.js); the peek checks sign-in itself, its cover link is signed
  { const fe = await featuresPublic(env, p, m, { json, fail }); if (fe) return fe; } // GET /v1/features: which features the apps show (no sign-in)
  { const co = await collabPublic(req, env, p, m, { json, fail }); if (co) return co; } // signed play links and the invite page work without a header; they check everything themselves
  const user = await firebaseUser(req, env);
  if (!user) return fail(401, 'Sign in first');
  const body = m === 'POST' && !p.startsWith('/v1/admin/upload/') && !p.startsWith('/v1/cloud') && !p.startsWith('/v1/collab') ? await readObj(req) : {};

  if (p === '/v1/log' && m === 'POST') { if (await hit(env, user.uid + ':log', 60, 60e3) || await hit(env, 'ip:' + clientIp(req) + ':log', 300, 60e3)) return slowDown(json); await env.DB.prepare('INSERT INTO client_logs (uid, at, app, what, detail) VALUES (?, ?, ?, ?, ?)').bind(user.uid, Date.now(), String(body.app || '').slice(0, 20), String(body.what || '').slice(0, 80), String(body.detail || '').slice(0, 600)).run().catch(() => {}); return json({ ok: true }); } // errors the apps report
  { const cr = await cloudRoute(req, env, user, p, m, json, fail, streamLink); if (cr) return cr; }
  { const co = await collabRoute(req, env, user, p, m, { json, fail }); if (co) return co; } // group projects (src/collab.js): every route checks what the owner allows
  if (p === '/v1/stream' && m === 'POST') {
    const rel = String(body.release || ''), own = await env.DB.prepare('SELECT id, redeemed FROM tokens WHERE owner = ? AND release = ?').bind(user.uid, rel).first(); if (!own) return fail(403, "You don't own this album"); if (own.redeemed == null) return sealedFail();
    const r = await env.DB.prepare('SELECT files FROM releases WHERE id = ?').bind(rel).first(), urls = {}, sv = await servedVersions(env, rel, user.uid); for (const n of JSON.parse((r && r.files) || '[]')) urls[n] = await streamLink(env, rel, sv.rows[n] ? `versions/${sv.rows[n].id}/${sv.rows[n].file}` : n, user.uid); return json({ urls, versions: sv.ids }); // versions: the version of each replaced song that its link plays
  }
  if (p === '/v1/tokens' && m === 'GET') {
    await welcomeGift(env, user.uid); // owner: Movie by sxteen ways is in every account's digital library from the start
    const tq = c => env.DB.prepare('SELECT t.*, r.title, r.artist, r.files, r.cover, r.size' + c + ' FROM tokens t JOIN releases r ON r.id = t.release WHERE t.owner = ? ORDER BY t.minted').bind(user.uid).all(), rows = (await tq(', r.released, r.titles').catch(() => tq(''))).results; // before migration 044: without the release date and song titles
    const holds = await holdsOf(env, user.uid);
    return json({ tokens: await Promise.all(rows.map(async t => ({ hold: holds.get(t.release) || null, id: t.id, release: t.release, title: t.title, artist: t.artist, no: t.no, size: t.size, origin: t.origin, minted: t.minted, redeemed: t.redeemed ?? null, files: [...(t.cover ? [t.cover] : []), ...JSON.parse(t.files || '[]')], released: t.released || null, titles: songTitles(t), cert: await certFor(env, t) }))) });
  }
  { const rd = p.match(/^\/v1\/tokens\/([A-Za-z0-9_-]{4,64})\/redeem$/); if (rd && m === 'POST') { // the owner opens a sealed copy: this is the moment chart services count the sale
    const t = await env.DB.prepare('SELECT * FROM tokens WHERE id = ?').bind(rd[1]).first();
    if (!t || t.owner !== user.uid) return fail(404, 'No such album in your library'); // someone else's copy looks the same as no copy
    if (t.redeemed != null) return json({ ok: true, token: t.id, release: t.release, redeemed: t.redeemed, already: true });
    const now = Date.now(), res = await env.DB.batch([
      env.DB.prepare('UPDATE tokens SET redeemed = ? WHERE id = ? AND owner = ? AND redeemed IS NULL').bind(now, t.id, user.uid),
      env.DB.prepare("INSERT INTO events (token, kind, to_uid, at, detail) SELECT ?, 'redeem', ?, ?, ? WHERE changes() > 0").bind(t.id, user.uid, now, 'opened by the owner (' + t.origin + ')'),
    ]);
    if (!res[0].meta.changes) { const again = await env.DB.prepare('SELECT redeemed FROM tokens WHERE id = ?').bind(t.id).first(); return json({ ok: true, token: t.id, release: t.release, redeemed: again && again.redeemed, already: true }); } // opened twice at once: the first one counts
    await env.DB.prepare('UPDATE sales SET redeemed_at = ? WHERE token = ? AND redeemed_at IS NULL').bind(now, t.id).run().catch(() => {}); // a bought copy: the sale counts for the charts from now (020; reports also read tokens.redeemed)
    return json({ ok: true, token: t.id, release: t.release, redeemed: now, already: false }); } }
  if (p === '/v1/claim' && m === 'POST') {
    const rel = await env.DB.prepare('SELECT * FROM releases WHERE id = ? AND listed = 1').bind(String(body.release || '')).first(); // drafts can't be claimed
    if (!rel) return fail(404, 'No such release');
    if (!rel.free) return fail(402, 'This album is not free');
    const r = await mint(env, user.uid, rel.id, 'free'); if (r.error) return fail(409, r.error);
    return json({ token: r.token.id, release: rel.id, already: !!r.already, redeemed: r.token.redeemed ?? null, cert: await certFor(env, r.token) });
  }
  if (p === '/v1/redeem' && m === 'POST') {
    if (await hit(env, user.uid + ':redeem', 20, 3600e3) || await hit(env, 'ip:' + clientIp(req) + ':redeem', 60, 3600e3)) return slowDown(json, 3600); // codes can't be guessed by trying many
    const code = normCode(body.code); if (code.length < 8) return fail(400, 'This code is not valid');
    const hash = await sha256(code), row = await env.DB.prepare('SELECT * FROM codes WHERE hash = ?').bind(hash).first();
    if (!row) return fail(404, 'This code is not valid');
    if (row.used_by && row.used_by !== user.uid) return fail(409, 'This code has already been used');
    if (row.used_by) { // used by you before: it gives back the copy you have, never a new one (an album that was taken back stays taken back)
      const have = await env.DB.prepare('SELECT * FROM tokens WHERE owner = ? AND release = ?').bind(user.uid, row.release).first(); if (!have) return fail(409, 'This code has already been used');
      return json({ token: have.id, release: row.release, already: true, redeemed: have.redeemed ?? null, cert: await certFor(env, have) }); }
    if (row.pack) { const pk = await env.DB.prepare('SELECT voided_at FROM code_packs WHERE id = ?').bind(row.pack).first().catch(() => null); if (pk && pk.voided_at) return fail(409, 'This code has been cancelled'); } // a void pack's unused codes stop working
    if (!row.used_by) { const u = await env.DB.prepare('UPDATE codes SET used_by = ?, used_at = ? WHERE hash = ? AND used_by IS NULL').bind(user.uid, Date.now(), hash).run(); if (!u.meta.changes) return fail(409, 'This code has already been used'); }
    const r = await mint(env, user.uid, row.release, 'card', 'code ' + (row.batch || ''));
    if (r.error) { await env.DB.prepare('UPDATE codes SET used_by = NULL, used_at = NULL WHERE hash = ? AND used_by = ?').bind(hash, user.uid).run(); return fail(409, r.error); } // the code stays usable if minting failed
    return json({ token: r.token.id, release: row.release, already: !!r.already, redeemed: r.token.redeemed ?? null, cert: await certFor(env, r.token) });
  }
  const f = p.match(/^\/v1\/files\/([^/]+)\/(.+)$/);
  if (f && m === 'GET') {
    const [, release, name] = f.map(decodeURIComponent);
    if (!env.FILES) return fail(503, 'Downloads are not enabled');
    const own = await env.DB.prepare('SELECT id, redeemed FROM tokens WHERE owner = ? AND release = ?').bind(user.uid, release).first();
    if (!own) return fail(403, 'You don\'t own this album');
    if (own.redeemed == null) return sealedFail();
    let key = `releases/${release}/${name}`; const wv = new URL(req.url).searchParams.get('ver'); if (wv) { const v = await versionFor(env, release, name, wv, user.uid); if (!v) return fail(404, 'That version is not available'); key = `releases/${release}/versions/${v.id}/${v.file}`; } /* a chosen version of a replaced song (src/versions.js) */
    const rg = req.headers.get('range'), ct = obj0 => obj0.httpMetadata && obj0.httpMetadata.contentType || 'application/octet-stream';
    if (rg) { const head = await env.FILES.head(key); if (!head) return fail(404, 'File not found'); const R = parseRange(rg, head.size), hd = { 'content-type': ct(head), 'access-control-allow-origin': '*', 'accept-ranges': 'bytes', ...SAFE_HDRS }; // Range: a song can be played from the middle (seeking) while its copy downloads
      if (R && R.bad) return new Response(null, { status: 416, headers: { ...hd, 'content-range': `bytes */${head.size}` } });
      if (R) { const part = await env.FILES.get(key, { range: { offset: R.start, length: R.end - R.start + 1 } }); return new Response(part.body, { status: 206, headers: { ...hd, 'content-range': `bytes ${R.start}-${R.end}/${head.size}`, 'content-length': String(R.end - R.start + 1) } }); } }
    const obj = await env.FILES.get(key); if (!obj) return fail(404, 'File not found');
    return new Response(obj.body, { headers: { 'content-type': ct(obj), 'access-control-allow-origin': '*', 'accept-ranges': 'bytes', 'content-length': String(obj.size), ...SAFE_HDRS } });
  }

  { const vr = await versionsRoute(req, env, user, p, m, body, { json, fail, isAdmin: u => isAdmin(u, env), sealedFail }); if (vr) return vr; } // song versions: listeners' choices, and the admin's list / take-down
  if (p.startsWith('/v1/admin/')) {
    if (!isAdmin(user, env)) return fail(403, 'Admins only');
    { const pr = await panelRoute(req, env, p, m, body, user, { json, fail }); if (pr) return pr; }
    { const fa = await featuresAdmin(env, p, m, body, user, { json, fail }, audit); if (fa) return fa; }
    { const so = await socialAdmin(env, p, m, body, user, { json, fail }, audit); if (so) return so; } // C1 / C2: friends and private comments (src/friends.js) // the Features switch (src/features.js)
    { const sh = await shareAdminRoute(env, p, m, body, url, { json, fail }); if (sh) return sh; } // Share links: modes, owners, followers, take down (src/follow.js)
    { const cr = await collabAdminRoute(env, p, m, body, { json, fail }); if (cr) return cr; } // Collaboration section of the admin panel (src/collab.js)
    { const sr = await sendAdminRoute(env, p, m, body, { json, fail }); if (sr) return sr; } // Send to phone: pending, bytes in flight, 7-day totals, clear (src/hub.js)
    if (p === '/v1/admin/release' && m === 'POST') {
      const id = String(body.id || '').trim(); if (!/^[a-z0-9-]{3,64}$/.test(id) || !body.title || !body.artist) return fail(400, 'Need id (a-z, 0-9, -), title and artist');
      const rd = 'released' in body ? checkReleased(body.released) : null; if (rd && !rd.ok) return fail(400, 'Release date: ' + rd.error); // 044: checked before anything is saved
      const tt = 'titles' in body ? checkTitles(body.titles) : null; if (tt && !tt.ok) return fail(400, 'Song title: ' + tt.error);
      const now = Date.now(); // files and cover are managed by the upload routes; saving details never drops them
      await env.DB.prepare('INSERT INTO releases (id, title, artist, free, size, files, price, listed, description, created, updated) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET title = excluded.title, artist = excluded.artist, free = excluded.free, size = excluded.size, price = excluded.price, listed = excluded.listed, description = excluded.description, updated = excluded.updated')
        .bind(id, String(body.title).slice(0, 200), String(body.artist).slice(0, 200), body.free ? 1 : 0, body.size == null ? null : Math.max(1, body.size | 0), JSON.stringify(body.files || []), Math.max(0, body.price | 0), body.listed ? 1 : 0, String(body.description || '').slice(0, 2000), now, now).run();
      if ('artistUser' in body || 'theme' in body) await env.DB.prepare('UPDATE releases SET artist_user = ?, theme = ? WHERE id = ?').bind(String(body.artistUser || '').replace(/^@+/, '').toLowerCase().slice(0, 20) || null, ['crystal', 'classic'].includes(body.theme) ? body.theme : null, id).run(); // the artist's profile and the theme the album unlocks
      if ('upc' in body || 'isrcs' in body || 'checkout' in body) { // chart codes (020): checked here as well as on the release site
        const cur = await env.DB.prepare('SELECT * FROM releases WHERE id = ?').bind(id).first(), set = [], val = [];
        if ('upc' in body) { const u = checkUpc(body.upc); if (!u.ok) return fail(400, 'UPC: ' + u.error); set.push('upc = ?'); val.push(u.value); }
        if ('isrcs' in body) { const c = checkIsrcs(body.isrcs, songsOf(cur)); if (!c.ok) return fail(400, 'ISRC: ' + c.error); set.push('isrcs = ?'); val.push(JSON.stringify(c.value)); }
        if ('checkout' in body) { set.push('checkout = ?'); val.push(body.checkout ? 1 : 0); }
        try { await env.DB.prepare('UPDATE releases SET ' + set.join(', ') + ' WHERE id = ?').bind(...val, id).run(); } catch (e) { return fail(500, 'The details were saved, but not the chart codes: apply migration 020 first'); } }
      if (rd || tt) { const set = [], val = []; // 044: the release date and the songs' shown titles (only for songs the release has)
        if (rd) { set.push('released = ?'); val.push(rd.value); }
        if (tt) { const cur = await env.DB.prepare('SELECT files FROM releases WHERE id = ?').bind(id).first(), c = checkTitles(body.titles, songsOf(cur || {})); set.push('titles = ?'); val.push(JSON.stringify(c.value)); }
        try { await env.DB.prepare('UPDATE releases SET ' + set.join(', ') + ' WHERE id = ?').bind(...val, id).run(); } catch (e) { return fail(500, 'The details were saved, but not the release date or song titles: apply migration 044 first'); } }
      return json({ ok: true, id });
    }
    if (p === '/v1/admin/front' && m === 'GET') { const fr = await env.DB.prepare("SELECT value FROM settings WHERE key = 'front'").first(); return json({ front: fr ? JSON.parse(fr.value) : {} }); }
    if (p === '/v1/admin/front/image' && (m === 'PUT' || m === 'DELETE')) { // the Store banner image (3000 x 600 recommended)
      if (!env.FILES) return fail(503, 'Storage is not enabled');
      const fr0 = await env.DB.prepare("SELECT value FROM settings WHERE key = 'front'").first(), f0 = fr0 ? JSON.parse(fr0.value) : {};
      if (m === 'PUT') { const ct = req.headers.get('content-type') || ''; if (!/^image\/(jpeg|png|webp)$/.test(ct)) return fail(400, 'Use a JPG, PNG or WebP image'); const buf = await req.arrayBuffer(); if (buf.byteLength > 6e6) return fail(413, 'Keep the banner under 6 MB');
        await env.FILES.put('store/banner', buf, { httpMetadata: { contentType: ct } }); f0.image = '/v1/store/banner?v=' + Date.now(); }
      else { await env.FILES.delete('store/banner'); f0.image = ''; }
      await env.DB.prepare("INSERT INTO settings (key, value) VALUES ('front', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").bind(JSON.stringify(f0)).run(); return json({ ok: true, front: f0 }); }
    if (p === '/v1/admin/front' && m === 'POST') { const fr0 = await env.DB.prepare("SELECT value FROM settings WHERE key = 'front'").first(), f = { image: fr0 ? JSON.parse(fr0.value).image || '' : '' };
      for (const k of ['featured', 'kicker', 'title', 'sub', 'pageTitle', 'pageSub', 'button']) f[k] = String(body[k] || '').slice(0, 200);
      f.shade = Math.max(0, Math.min(100, Math.round(+body.shade >= 0 ? +body.shade : 75))); f.align = body.align === 'center' ? 'center' : 'left'; f.ink = body.ink === 'dark' ? 'dark' : 'light';
      await env.DB.prepare("INSERT INTO settings (key, value) VALUES ('front', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").bind(JSON.stringify(f)).run(); return json({ ok: true, front: f }); }
    if (p === '/v1/admin/releases' && m === 'GET') { const rows = (await env.DB.prepare('SELECT * FROM releases ORDER BY created DESC').all()).results, pay = payConfig(env);
      return json({ pay: { on: pay.on, missing: pay.missing }, releases: rows.map(r => ({ ...r, files: JSON.parse(r.files || '[]'), isrcs: (() => { try { return JSON.parse(r.isrcs || '{}') || {}; } catch (e) { return {}; } })(), titles: songTitles(r), released: r.released || null, checkout: !!r.checkout, chart: chartStatus(r, pay) })) }); }
    const up = p.match(/^\/v1\/admin\/(upload|file)\/([^/]+)\/(.+)$/);
    if (up && ((up[1] === 'upload' && m === 'PUT') || (up[1] === 'file' && m === 'DELETE'))) {
      if (!env.FILES) return fail(503, 'Storage is not enabled');
      const id = decodeURIComponent(up[2]), name = decodeURIComponent(up[3]).replace(/[\\/]/g, '_').slice(0, 200), rel = await env.DB.prepare('SELECT * FROM releases WHERE id = ?').bind(id).first(); if (!rel) return fail(404, 'No such release');
      if (name === 'thumb.webp') { if (m === 'PUT') await env.FILES.put(`releases/${id}/thumb.webp`, await req.arrayBuffer(), { httpMetadata: { contentType: 'image/webp' } }); else await env.FILES.delete(`releases/${id}/thumb.webp`); return json({ ok: true }); } /* the list-size cover (480 px): kept beside the cover, never a download */
      let files = JSON.parse(rel.files || '[]'), cover = rel.cover; const isCover = /^cover\./i.test(name);
      if (m === 'PUT' && !isCover && await hasVersions(env, id, name)) return fail(409, 'This song has versions. Replace it from the artist site so the old one is kept.');
      if (m === 'PUT') { await env.FILES.put(`releases/${id}/${name}`, await req.arrayBuffer(), { httpMetadata: { contentType: req.headers.get('content-type') || 'application/octet-stream' } }); if (isCover) { if (cover && cover !== name) await env.FILES.delete(`releases/${id}/${cover}`); cover = name; await env.FILES.delete(`releases/${id}/thumb.webp`); } else if (!files.includes(name)) files = [...files, name].sort((a, b) => a.localeCompare(b, undefined, { numeric: true })); }
      else { await env.FILES.delete(`releases/${id}/${name}`); await dropSong(env, id, name); if (name === cover) cover = null; files = files.filter(f => f !== name); }
      await env.DB.prepare('UPDATE releases SET files = ?, cover = ?, updated = ? WHERE id = ?').bind(JSON.stringify(files), cover, Date.now(), id).run(); return json({ ok: true, files, cover });
    }
    // accounts: albums they own, and their cloud plan (never their files; the drawer list shows names and sizes only)
    const drawerList = async (env, uid) => { const u = await drawerUsage(env, uid), list = []; let cursor;
      for (let i = 0; i < 5 && list.length < 200; i++) { const l = await env.FILES.list({ prefix: `users/${uid}/files/dr:`, cursor, limit: 200 }); for (const o of l.objects) if (o.size > 0 && list.length < 200) list.push([o.key.slice(`users/${uid}/files/`.length), o.size]); if (!l.truncated) break; cursor = l.cursor; }
      return { ...u, list }; };
    const uidOk = u => /^[A-Za-z0-9]{6,128}$/.test(String(u || ''));
    /* Alexis 0.4, the Video Disc: an account's videos (tracks with video set in their library list), each with its file's size in their
       cloud. Ids, project ids, lengths and links only: titles and the files themselves are never shown here. */
    const videoList = async (env, uid) => { let L = null; try { const o = await env.FILES.get(`users/${uid}/library.json`); L = o ? JSON.parse(await o.text()) : null; } catch (e) { L = null; }
      const T = (L && Array.isArray(L.tracks) ? L.tracks : []).filter(t => t && t.video && typeof t.id === 'string' && /^[A-Za-z0-9_-]{1,120}$/.test(t.id)).slice(0, 500), cols = L && Array.isArray(L.cols) ? L.cols : [];
      const heads = await Promise.all(T.map(t => env.FILES.head(`users/${uid}/files/${t.id}`)));
      const list = T.map((t, i) => ({ id: t.id, project: (cols.find(c => (c.tracks || []).includes(t.id)) || {}).id || null, dur: +t.dur || 0, ext: String(t.ext || ''), linked: !!t.mvFor, size: heads[i] ? heads[i].size : 0, inCloud: !!heads[i] }));
      return { videos: list.length, bytes: list.reduce((a, v) => a + v.size, 0), list }; };
    { const am = p.match(/^\/v1\/admin\/account\/([^/]+)$/); if (am && m === 'GET') {
      const uid = decodeURIComponent(am[1]); if (!uidOk(uid)) return fail(400, 'That account ID looks wrong');
      const toks = (await env.DB.prepare('SELECT t.id, t.release, t.no, t.origin, t.minted, t.redeemed, r.title, r.artist, r.size FROM tokens t JOIN releases r ON r.id = t.release WHERE t.owner = ? ORDER BY t.minted').bind(uid).all()).results;
      const c = await env.DB.prepare('SELECT * FROM cloud_users WHERE uid = ?').bind(uid).first();
      return json({ uid, tokens: toks, cloud: c ? { plan: c.plan, bytes: c.bytes, limit: limitOf(c), until: c.plan === 'trial' ? c.trial_start + TRIAL_MS : c.plan_until || null, canUpload: canUpload(c, env), note: c.plan_note || '', libraryAt: c.library_at, tier: tierOf(c), drawerSync: drawerSync(c, env), pro: hasPro(c), tester: !!c.tester, apmOk: !!c.apm_ok, apmGb: TESTER_APM_GB,
        planKey: planKeyOf(c), planLabel: (PLANS[planKeyOf(c)] || {}).label || c.plan, planYear: !!c.plan_year, apmPoolGb: apmGbOf(c), trackCap: trackCapOf(c), trackMaxMb: CLOUD_TRACK_MAX_MB, cut: cutOf(c), seats: seatsOf(c), founder: !!c.founder, sub: c.sub_id ? { id: c.sub_id, source: c.sub_source || 'stripe', status: c.sub_status || 'active' } : (c.sub_source ? { id: null, source: c.sub_source, status: c.sub_status || 'active' } : null), stripeCustomer: c.stripe_customer || null } : null, enforced: enforced(env), drawer: env.FILES ? await drawerList(env, uid) : { bytes: 0, files: 0, list: [] }, videos: env.FILES ? await videoList(env, uid) : { videos: 0, bytes: 0, list: [] } });
    } }
    if (p === '/v1/admin/accounts' && m === 'GET') { // every account with a cloud record: plan, space used, last library save (the release site adds names and emails from Firestore)
      const rows = (await env.DB.prepare('SELECT uid, plan, bytes, limit_bytes, trial_start, plan_until, library_at FROM cloud_users ORDER BY COALESCE(library_at, trial_start) DESC LIMIT 5000').all()).results;
      return json({ accounts: rows.map(c => ({ uid: c.uid, plan: c.plan, bytes: c.bytes, limit: limitOf(c), until: c.plan === 'trial' ? c.trial_start + TRIAL_MS : c.plan_until || null, canUpload: canUpload(c, env), libraryAt: c.library_at || null, since: c.trial_start || null, tier: tierOf(c) })) });
    }
    if (p === '/v1/admin/grant' && m === 'POST') {
      if (!uidOk(body.uid)) return fail(400, 'That account ID looks wrong');
      const r = await mint(env, String(body.uid), String(body.release || ''), 'gift', 'given by ' + user.email); if (r.error) return fail(409, r.error);
      return json({ ok: true, already: !!r.already, token: r.token.id, no: r.token.no });
    }
    if (p === '/v1/admin/revoke' && m === 'POST') {
      const t = await env.DB.prepare('SELECT * FROM tokens WHERE id = ?').bind(String(body.token || '')).first(); if (!t) return fail(404, 'No such token');
      // the copy number is retired, not reused, so every other copy keeps its number
      await env.DB.batch([env.DB.prepare('DELETE FROM tokens WHERE id = ?').bind(t.id), env.DB.prepare("INSERT INTO events (token, kind, from_uid, at, detail) VALUES (?, 'revoke', ?, ?, ?)").bind(t.id, t.owner, Date.now(), 'taken back by ' + user.email)]);
      // a bought copy taken back: its sale stops counting (src/charts.js classifySale sees the copy is gone)
      return json({ ok: true });
    }
    /* Music Player Pro on an account (bought or subscribed): removes the sync restrictions. Only the admin panel sets it. */
    if (p === '/v1/admin/pro' && m === 'POST') {
      if (!uidOk(body.uid)) return fail(400, 'That account ID looks wrong'); if (typeof body.pro !== 'boolean') return fail(400, 'Say pro: true or false');
      await cloudAccount(env, String(body.uid)); await env.DB.prepare('UPDATE cloud_users SET pro = ? WHERE uid = ?').bind(body.pro ? 1 : 0, String(body.uid)).run(); return json({ ok: true, pro: body.pro });
    }
    /* Tester plan (owner, 2026-12-09): testers waiting for / holding APM (Content Drawer) storage. The list, plus the tester_mode
       switch (new accounts get the Tester plan while it is on). Approving a tester unlocks their cloud drawer. */
    if (p === '/v1/admin/testers' && m === 'GET') {
      const q = (url.searchParams.get('q') || '').trim().toLowerCase().slice(0, 80), status = url.searchParams.get('status') || '';
      const rows = (await env.DB.prepare('SELECT c.uid, c.bytes, c.apm_ok, c.apm_at, c.apm_by, c.trial_start, p.handle, p.name FROM cloud_users c LEFT JOIN profiles p ON p.uid = c.uid WHERE c.tester = 1 ORDER BY c.apm_ok ASC, COALESCE(c.apm_at, c.trial_start) DESC LIMIT 2000').all()).results || [];
      let list = rows.map(r => ({ uid: r.uid, handle: r.handle || '', name: r.name || '', approved: !!r.apm_ok, bytes: r.bytes || 0, at: r.apm_at || null, by: r.apm_by || '', since: r.trial_start || null }));
      if (status === 'pending') list = list.filter(x => !x.approved); else if (status === 'approved') list = list.filter(x => x.approved);
      if (q) list = list.filter(x => x.uid.toLowerCase().includes(q) || x.handle.toLowerCase().includes(q) || x.name.toLowerCase().includes(q));
      return json({ testers: list.slice(0, 500), shown: list.length, mode: await testerMode(env), freeTracks: await freeTracks(env), apmGb: TESTER_APM_GB, counts: { total: rows.length, pending: rows.filter(r => !r.apm_ok).length, approved: rows.filter(r => r.apm_ok).length } });
    }
    if (p === '/v1/admin/tester' && m === 'POST') { // approve or revoke a tester's APM storage
      if (!uidOk(body.uid)) return fail(400, 'That account ID looks wrong'); if (typeof body.ok !== 'boolean') return fail(400, 'Say ok: true or false');
      await cloudAccount(env, String(body.uid));
      await env.DB.prepare('UPDATE cloud_users SET apm_ok = ?, apm_at = ?, apm_by = ? WHERE uid = ?').bind(body.ok ? 1 : 0, Date.now(), user.email || null, String(body.uid)).run();
      return json({ ok: true, approved: body.ok });
    }
    if (p === '/v1/admin/free-tracks' && m === 'POST') { // free tracks until launch: switch off at release and accounts are plain Free again
      if (typeof body.on !== 'boolean') return fail(400, 'Say on: true or false');
      await env.DB.prepare("INSERT INTO settings (key, value) VALUES ('freetracks', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").bind(body.on ? '1' : '0').run();
      return json({ ok: true, freeTracks: body.on });
    }
    if (p === '/v1/admin/tester-mode' && m === 'POST') { // turn the auto-grant of the Tester plan on or off (off at release)
      if (typeof body.on !== 'boolean') return fail(400, 'Say on: true or false');
      await env.DB.prepare("INSERT INTO settings (key, value) VALUES ('tester', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").bind(body.on ? '1' : '0').run();
      return json({ ok: true, mode: body.on });
    }
    /* take down one drawer file (a dr: key) of an account: the file goes, its space comes back. Only drawer files, never the rest of their cloud. */
    if (p === '/v1/admin/drawer/remove' && m === 'POST') {
      if (!env.FILES) return fail(503, 'Storage is not enabled'); if (!uidOk(body.uid)) return fail(400, 'That account ID looks wrong');
      const k = String(body.key || ''); if (!/^dr:[A-Za-z0-9_.-]{1,100}$/.test(k)) return fail(400, 'That is not a drawer file');
      const freed = await removeOnce(env, [`users/${body.uid}/files/${k}`]); if (freed) await giveBack(env, String(body.uid), freed);
      return json({ ok: true, freed, drawer: await drawerList(env, String(body.uid)) });
    }
    /* take down one Video Disc video of an account: only an id their library list marks as a video. The file (and any streaming copy)
       goes and its space comes back; the entry stays in their library and their computer keeps its copy. */
    if (p === '/v1/admin/video/remove' && m === 'POST') {
      if (!env.FILES) return fail(503, 'Storage is not enabled'); if (!uidOk(body.uid)) return fail(400, 'That account ID looks wrong');
      const k = String(body.key || ''), V = await videoList(env, String(body.uid)); if (!V.list.some(v => v.id === k)) return fail(400, 'That is not one of their videos');
      const freed = await removeOnce(env, [`users/${body.uid}/files/${k}`, `users/${body.uid}/files/s:${k}`]); if (freed) await giveBack(env, String(body.uid), freed);
      return json({ ok: true, freed, videos: await videoList(env, String(body.uid)) });
    }
    if (p === '/v1/admin/plan' && m === 'POST') {
      if (!uidOk(body.uid)) return fail(400, 'That account ID looks wrong');
      const uid = String(body.uid), plan = String(body.plan || ''), now = Date.now(); await cloudAccount(env, uid);
      /* Six-plan model (pool: 'v2'): the new editor sets a plan key from PLANS plus its two pools (track cap is implied by the
         plan, APM GB overridable). Admin-granted, so no Stripe sub id; sub_source 'admin'. Legacy GB plans keep the path below. */
      if (body.pool === 'v2') {
        if (!PLANS[plan]) return fail(400, 'Pick one of the six plans');
        const def = PLANS[plan], year = !!body.year;
        const apmGb = body.apmGb == null || body.apmGb === '' ? null : +body.apmGb; if (apmGb != null && !(apmGb >= 0 && apmGb <= 100000)) return fail(400, 'APM GB is out of range');
        const until = body.until == null || body.until === '' ? null : +body.until; if (until != null && !(until > now)) return fail(400, 'The end date has to be in the future');
        const limit = planLimitBytes(plan, def.apm ? (apmGb || def.apmGb) : undefined);
        await env.DB.prepare("UPDATE cloud_users SET plan = ?, limit_bytes = ?, plan_until = ?, apm_gb = ?, plan_year = ?, sub_source = 'admin', sub_status = 'active', sub_id = NULL, plan_note = ? WHERE uid = ?")
          .bind(plan, limit, until, def.apm ? apmGb : null, year ? 1 : 0, String(body.note || '').slice(0, 120), uid).run();
        return json({ ok: true, plan, apmGb: def.apm ? (apmGb || def.apmGb) : 0, trackCap: year && def.trackCapYear ? def.trackCapYear : def.trackCap });
      }
      if (plan === 'trial') await env.DB.prepare("UPDATE cloud_users SET plan = 'trial', trial_start = ?, limit_bytes = NULL, plan_until = NULL, plan_note = ? WHERE uid = ?").bind(now, String(body.note || '').slice(0, 120), uid).run();
      else {
        if (!/^[a-z0-9-]{2,30}$/.test(plan)) return fail(400, 'Pick a plan');
        const gb = body.gb == null || body.gb === '' ? TIER_GB[plan] : +body.gb; /* a tier brings its size from docs/plan-pricing.md unless one is given */ if (!(gb > 0 && gb <= 100000)) return fail(400, 'Storage must be more than 0 GB');
        const until = body.until == null || body.until === '' ? null : +body.until; if (until != null && !(until > now)) return fail(400, 'The end date has to be in the future');
        await env.DB.prepare('UPDATE cloud_users SET plan = ?, limit_bytes = ?, plan_until = ?, plan_note = ? WHERE uid = ?').bind(plan, Math.round(gb * 1024 ** 3), until, String(body.note || '').slice(0, 120), uid).run();
      }
      return json({ ok: true });
    }
    /* Plan + app sales ledger (migration 049): the owner reads what sold, with tax kept apart from the price paid, and exports a
       month by billing state for back-tax (GM, Dec 9). Filters: month=YYYY-MM, state=XX, kind=plan|app. .csv streams a download. */
    if (p === '/v1/admin/plan-orders' || p === '/v1/admin/plan-orders.csv') {
      if (m !== 'GET') return fail(405, 'Not allowed');
      const mo = (url.searchParams.get('month') || '').trim(), state = (url.searchParams.get('state') || '').trim().toUpperCase().slice(0, 8), kind = (url.searchParams.get('kind') || '').trim();
      const where = [], binds = [];
      if (/^\d{4}-\d{2}$/.test(mo)) { const y = +mo.slice(0, 4), mm = +mo.slice(5, 7); if (mm >= 1 && mm <= 12) { where.push('created_at >= ? AND created_at < ?'); binds.push(Date.UTC(y, mm - 1, 1), Date.UTC(y, mm, 1)); } }
      if (state) { where.push('state = ?'); binds.push(state); }
      if (kind === 'plan' || kind === 'app') { where.push('kind = ?'); binds.push(kind); }
      const isCsv = p.endsWith('.csv'), lim = isCsv ? 50000 : Math.min(2000, Math.max(1, +url.searchParams.get('limit') || 500));
      const rows = (await env.DB.prepare('SELECT * FROM plan_orders' + (where.length ? ' WHERE ' + where.join(' AND ') : '') + ' ORDER BY created_at DESC LIMIT ' + lim).bind(...binds).all()).results || [];
      if (!isCsv) {
        const tot = rows.reduce((a, r) => { a.gross += r.price_cents || 0; a.tax += r.tax_cents || 0; return a; }, { gross: 0, tax: 0 });
        return json({ orders: rows, shown: rows.length, totals: { grossCents: tot.gross, taxCents: tot.tax } });
      }
      const esc = v => { const s = v == null ? '' : String(v); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
      const head = ['date', 'order_id', 'kind', 'plan', 'interval', 'source', 'price_usd', 'tax_usd', 'currency', 'country', 'state', 'postal', 'stripe_session', 'stripe_sub', 'apple_txn', 'livemode', 'uid', 'note'];
      const lines = [head.join(',')];
      for (const r of rows) lines.push([new Date(r.created_at).toISOString(), r.id, r.kind, r.plan, r.interval, r.source, ((r.price_cents || 0) / 100).toFixed(2), ((r.tax_cents || 0) / 100).toFixed(2), r.currency, r.country, r.state, r.postal, r.stripe_session, r.stripe_sub, r.apple_txn, r.livemode, r.uid, r.note].map(esc).join(','));
      return new Response(lines.join('\n'), { headers: { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': 'attachment; filename="plan-orders' + (mo ? '-' + mo : '') + (state ? '-' + state : '') + '.csv"' } });
    }
    { const km = p.match(/^\/v1\/admin\/cdkit\/([^/]+)(?:\/([a-zA-Z]{2,12}))?$/); if (km) {
      const id = decodeURIComponent(km[1]), rel = await env.DB.prepare('SELECT cdkit FROM releases WHERE id = ?').bind(id).first(); if (!rel) return fail(404, 'No such release');
      if (!env.FILES) return fail(503, 'Storage is not enabled');
      let kit = {}; try { kit = JSON.parse(rel.cdkit || '{}') || {}; } catch (e) { kit = {}; } kit.keys = kit.keys || [];
      if (km[2] === 'model' && m === 'PUT') { const buf = await req.arrayBuffer(); if (buf.byteLength > 95e6) return fail(413, 'That model is too big (over 95 MB)'); await env.FILES.put(`releases/${id}/cd/model.glb`, buf, { httpMetadata: { contentType: 'model/gltf-binary' } }); kit.model = { size: buf.byteLength }; } // the 3D CD (.glb)
      else if (km[2] && m === 'PUT') { const buf = await req.arrayBuffer(); if (buf.byteLength > 12e6) return fail(413, 'That panel is too big'); await env.FILES.put(`releases/${id}/cd/${km[2]}.png`, buf, { httpMetadata: { contentType: 'image/png' } }); if (!kit.keys.includes(km[2])) kit.keys.push(km[2]); }
      else if (!km[2] && m === 'POST') { for (const k of ['bleed', 'caseType', 'fmt', 'sheets']) if (body[k] != null) kit[k] = body[k]; kit.v = 1; }
      else if (!km[2] && m === 'DELETE') { for (const k of kit.keys) await env.FILES.delete(`releases/${id}/cd/${k}.png`); await env.FILES.delete(`releases/${id}/cd/model.glb`); kit = null; }
      else return fail(405, 'Not allowed');
      if (kit) kit.at = Date.now();
      await env.DB.prepare('UPDATE releases SET cdkit = ?, updated = ? WHERE id = ?').bind(kit ? JSON.stringify(kit) : null, Date.now(), id).run(); return json({ ok: true, cdkit: kit });
    } }
    if (p === '/v1/admin/codes' && m === 'POST') {
      const rel = await env.DB.prepare('SELECT id FROM releases WHERE id = ?').bind(String(body.release || '')).first(); if (!rel) return fail(404, 'No such release');
      const n = Math.min(1000, Math.max(1, body.count | 0)), batch = String(body.batch || '').slice(0, 60), out = [], now = Date.now();
      const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0/O or 1/I, easy to type from a card
      for (let i = 0; i < n; i++) { const b = crypto.getRandomValues(new Uint8Array(12)); const c = [...b].map(x => abc[x % abc.length]).join(''); out.push(c.slice(0, 4) + '-' + c.slice(4, 8) + '-' + c.slice(8)); }
      await env.DB.batch(await Promise.all(out.map(async c => env.DB.prepare('INSERT INTO codes (hash, release, batch, created) VALUES (?, ?, ?, ?)').bind(await sha256(normCode(c)), rel.id, batch, now))));
      return json({ release: rel.id, batch, codes: out }); // shown once: only hashes are kept
    }
  }
  return fail(404, 'Not found');
}

/* the Compass icon for every page the worker serves: /favicon.ico, and a <link rel="icon"> added to any HTML page that has none */
const favicon = () => new Response(Uint8Array.from(atob(APPICON.ICON_192), c => c.charCodeAt(0)), { headers: { 'content-type': 'image/png', 'cache-control': 'public, max-age=86400' } });
function withIcon(r) { if (typeof HTMLRewriter === 'undefined' || r.status === 101 || r.webSocket || r.headers.has('content-disposition') || !/text\/html/.test(r.headers.get('content-type') || '')) return r;
  let has = false; return new HTMLRewriter().on('link[rel~="icon"]', { element() { has = true; } }).on('head', { element(el) { el.onEndTag(t => { if (!has) t.before('<link rel="icon" type="image/png" sizes="192x192" href="/app/icon-192.png"><link rel="apple-touch-icon" href="/app/icon-180.png">', { html: true }); }); } }).transform(r); }
export default {
  async fetch(req, env, ctx) { let r; try { r = new URL(req.url).pathname === '/favicon.ico' ? favicon() : await route(req, env, ctx); } catch (e) { r = e instanceof URIError ? fail(400, 'Bad address') : fail(500, env.DEV_AUTH === '1' ? 'Server error: ' + e.message : 'Server error'); }
    if (!/^\/(dl|v1|s\/[^/]+\/(file|dl))\//.test(new URL(req.url).pathname)) r = withIcon(r); /* every page has the Compass icon (browser tabs and bookmarks); never stored files (/dl/ app files are checked against their sha256 by the updater) or API answers */
    if (r.status !== 101 && !r.webSocket) { try { r.headers.set('strict-transport-security', HSTS); } catch (e) { r = new Response(r.body, r); r.headers.set('strict-transport-security', HSTS); } } return r; },
  async scheduled(ev, env, ctx) { ctx.waitUntil(msgCleanup(env).catch(() => 0)); ctx.waitUntil(presenceCleanup(env).catch(() => 0)); ctx.waitUntil(postsCleanup(env).catch(() => 0)); /* song uploads never posted */ ctx.waitUntil(mpuCleanup(env).catch(() => 0)); ctx.waitUntil(relayCleanup(env).catch(() => 0)); ctx.waitUntil(env.DB.prepare('DELETE FROM ws_tickets WHERE expires < ?').bind(Date.now()).run().catch(() => 0)); }, // hourly: also abandoned big uploads and old socket tickets // hourly: files sent in chats are deleted after one week
};
export { ChatRoom }; // Durable Object: live events for one chat
export { DeviceHub }; // Durable Object: one per user, their devices and what is playing (Compass Connect)
export { CallBox }; // Durable Object: one per user, the live call events for their devices (bh-calls)

/* Get desktop app (web player and share pages): Windows is the installer the updater uses; Mac is the newest mac-v* GitHub pre-release (looked up at most every 10 minutes) */
const REPO = 'claudemylifeisyours/untitleduntitledkiller', RELEASES = 'https://compass-tokens.compassmusicplayer.workers.dev/download'; /* new home; downloads come from R2, not GitHub */
/* the newest Mac release: the highest mac-v* version (the API does not list releases in version order), looked up at most every 10 minutes */
const verNum = t => (String(t).replace(/^mac-v/, '').match(/\d+/g) || []).map(Number);
const verCmp = (a, b) => { const x = verNum(a), y = verNum(b); for (let i = 0; i < Math.max(x.length, y.length); i++) { const d = (x[i] || 0) - (y[i] || 0); if (d) return d; } return 0; };
export async function macRelease() {
  const cache = caches.default, key = new Request('https://compass-cache.invalid/mac-release-v2');
  try { const hit = await cache.match(key); if (hit) return await hit.json(); } catch (e) { }
  let out = null;
  try { const g = await fetch('https://api.github.com/repos/' + REPO + '/releases?per_page=50', { headers: { 'user-agent': 'Compass Music Player', accept: 'application/vnd.github+json' } });
    if (g.ok) { const rel = (await g.json()).filter(x => /^mac-v\d/.test(x.tag_name || '') && !x.draft).sort((a, b) => verCmp(b.tag_name, a.tag_name))[0];
      if (rel) { out = { tag: rel.tag_name, version: rel.tag_name.replace(/^mac-v/, ''), assets: (rel.assets || []).map(a => ({ name: a.name, url: a.browser_download_url })) };
        await cache.put(key, new Response(JSON.stringify(out), { headers: { 'content-type': 'application/json', 'cache-control': 'max-age=600' } })); } } } catch (e) { }
  return out;
}
const APK = 'dl/Compass-Music-Player.apk'; /* the Android app (phones and Fire TV), copied to Compass's own storage like the installers */
const tfUrl = env => { const u = String((env && env.TESTFLIGHT_URL) || '').trim(); return /^https:\/\/testflight\.apple\.com\/join\/[A-Za-z0-9]+$/.test(u) ? u : ''; }; /* the public TestFlight invite, a worker setting; unset = no iPhone button */
async function appsAvailable(env) { let android = false; try { android = !!(env && env.FILES && await env.FILES.head(APK)); } catch (e) { } return { android, iphone: !!tfUrl(env) }; }
async function downloadApp(k, env) {
  if (k === 'available') return new Response(JSON.stringify(await appsAvailable(env)), { headers: { 'content-type': 'application/json', 'cache-control': 'public, max-age=300', 'access-control-allow-origin': '*' } }); /* the web app asks which phone apps exist */
  if (k === 'android') return new Response(null, { status: 302, headers: { location: (await appsAvailable(env)).android ? '/' + APK : '/download#android' } }); /* Compass's own copy only, never GitHub */
  if (k === 'iphone') { const u = tfUrl(env); return new Response(null, { status: 302, headers: { location: u || '/download#iphone' } }); }
  if (k === 'windows') { if (env && env.FILES && await env.FILES.head('dl/Compass-Setup.exe')) return new Response(null, { status: 302, headers: { location: '/dl/Compass-Setup.exe' } }); /* Compass's own copy first */
    return Response.redirect('https://raw.githubusercontent.com/' + REPO + '/main/installer/Compass-Setup.exe', 302); }
  if (k !== 'mac-arm' && k !== 'mac-intel') return Response.redirect(RELEASES, 302);
  { const f = 'dl/Compass-Mac-' + (k === 'mac-arm' ? 'Apple-Silicon' : 'Intel') + '.dmg'; if (env && env.FILES && await env.FILES.head(f)) return new Response(null, { status: 302, headers: { location: '/' + f } }); } /* Compass's own copy first: the repository is private, so GitHub's links refuse the public */
  const rel = await macRelease(), re = k === 'mac-arm' ? /Apple-Silicon\.dmg$/i : /Intel\.dmg$/i;
  if (!rel) return Response.redirect(RELEASES, 302);
  const a = (rel.assets || []).find(x => re.test(x.name) && /^https:\/\/github\.com\//.test(x.url));
  return Response.redirect(a ? a.url : 'https://github.com/' + REPO + '/releases/download/' + rel.tag + '/Compass-Music-Player-' + rel.version + '-Mac-' + (k === 'mac-arm' ? 'Apple-Silicon' : 'Intel') + '.dmg', 302); /* named the way the Mac build names them */
}
