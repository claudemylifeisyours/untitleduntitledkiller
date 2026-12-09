// Chart tracking (Billboard via Luminate, docs/plan-charts.md): paid checkout with Stripe, the Turnstile check on the buy step,
// UPC and ISRC checks, sales records and the weekly sales report.
// Stripe is called with fetch (no SDK). Every secret comes from the Worker's env; with any of them unset, checkout is off,
// the Store keeps free claims, card codes and admin grants, and /admin › Sales lists what is missing.
//   POST /v1/store/checkout {release, turnstileToken, ticket?, from}   a Stripe Checkout Session for one copy  (signed in, or a buy ticket)
//   POST /v1/store/checkout/ticket {release}                           the desktop app's buy link (opens /buy/<ticket> in the browser) (signed in)
//   POST /v1/stripe/webhook                                            Stripe events, checked with the Stripe-Signature header
//   GET  /buy/<ticket>, /buy/done, /buy/cancel                         the buy step for the desktop app (Turnstile cannot run in a file:// page)
//   GET  /v1/admin/sales?release=&week=, /v1/admin/sales/report?week=  the sales list and the weekly report (admin)

import { readObj } from './limits.js';
export const PRICE_FLOOR = 799; // US cents: below $7.99 Billboard does not count a digital album sale (2025 rules)
export const SECRETS = ['STRIPE_SECRET_KEY', 'STRIPE_WEBHOOK_SECRET', 'TURNSTILE_SECRET', 'TURNSTILE_SITE_KEY'];
export const payConfig = env => { const missing = SECRETS.filter(k => !String((env && env[k]) || '').trim()); return { on: !missing.length, missing, siteKey: String((env && env.TURNSTILE_SITE_KEY) || '').trim() || null }; };
export const AUDIO = /\.(wav|mp3|flac|m4a|aac|ogg|aiff?)$/i;
export const jparse = (s, d) => { try { const v = JSON.parse(s); return v == null ? d : v; } catch (e) { return d; } };
const enc = s => new TextEncoder().encode(s);
const hex = buf => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
const b64u = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64u = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), c => c.charCodeAt(0));
const rid = (n = 12) => b64u(crypto.getRandomValues(new Uint8Array(n)));
const eqConst = (a, b) => { a = String(a); b = String(b); if (a.length !== b.length) return false; let x = 0; for (let i = 0; i < a.length; i++) x |= a.charCodeAt(i) ^ b.charCodeAt(i); return x === 0; };
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
export const usd = c => '$' + (Math.round(+c || 0) / 100).toFixed(2);

/* ---------- UPC (UPC-A, 12 digits, or EAN-13) and ISRC (CC-XXX-YY-NNNNN) ---------- */
export function gtinOk(d) { // GS1 check digit: weights 3, 1, 3, ... from the digit left of the check digit
  if (!/^\d{12,13}$/.test(d)) return false; let s = 0;
  for (let i = d.length - 2, w = 3; i >= 0; i--, w = 4 - w) s += +d[i] * w;
  return (10 - s % 10) % 10 === +d[d.length - 1];
}
export function checkUpc(raw) {
  const v = String(raw ?? '').replace(/[\s-]/g, ''); if (!v) return { ok: true, value: null };
  if (!/^\d+$/.test(v)) return { ok: false, error: 'A UPC contains digits only.' };
  if (v.length !== 12 && v.length !== 13) return { ok: false, error: 'A UPC-A has 12 digits and an EAN-13 has 13. This one has ' + v.length + '.' };
  if (!gtinOk(v)) return { ok: false, error: 'The check digit (the last digit) does not match. Check the number for a typing error.' };
  return { ok: true, value: v, kind: v.length === 12 ? 'UPC-A' : 'EAN-13' };
}
export function checkIsrc(raw) {
  const v = String(raw ?? '').toUpperCase().replace(/[\s-]/g, ''); if (!v) return { ok: true, value: null };
  if (v.length !== 12) return { ok: false, error: 'An ISRC has 12 characters (CC-XXX-YY-NNNNN). This one has ' + v.length + '.' };
  if (!/^[A-Z]{2}/.test(v)) return { ok: false, error: 'An ISRC starts with a two-letter country code, such as US.' };
  if (!/^[A-Z]{2}[A-Z0-9]{3}/.test(v)) return { ok: false, error: 'Characters 3 to 5 (the registrant code) are letters or digits.' };
  if (!/^[A-Z]{2}[A-Z0-9]{3}\d{7}$/.test(v)) return { ok: false, error: 'An ISRC ends with the two-digit year and a five-digit number.' };
  return { ok: true, value: v };
}
export const isrcDash = v => v && v.length === 12 ? v.slice(0, 2) + '-' + v.slice(2, 5) + '-' + v.slice(5, 7) + '-' + v.slice(7) : v || '';
export const songsOf = rel => (Array.isArray(rel.files) ? rel.files : jparse(rel.files || '[]', [])).filter(f => AUDIO.test(f));
/* ISRCs are kept on the release as {file name: ISRC} (releases.isrcs), next to its file list (releases.files). */
export function checkIsrcs(map, files) {
  if (map == null) return { ok: true, value: {} };
  if (typeof map !== 'object' || Array.isArray(map)) return { ok: false, error: 'ISRCs must be a list of song and code.' };
  const out = {}, seen = {}, keys = Object.keys(map).slice(0, 500);
  for (const k of keys) { const name = String(k).slice(0, 200), c = checkIsrc(map[k]); if (!c.ok) return { ok: false, error: name + ': ' + c.error, file: name }; if (!c.value) continue;
    if (seen[c.value]) return { ok: false, error: name + ' and ' + seen[c.value] + ' have the same ISRC. Each song needs its own.', file: name };
    if (files && !files.includes(name)) continue; // a song that was removed: its code goes too
    seen[c.value] = name; out[name] = c.value; }
  return { ok: true, value: out };
}
/* 044: the release date (releases.released, YYYY-MM-DD; past or future) and each song's shown title (releases.titles, {song file name: title}).
   An empty title means the name that comes from the file name. File names never change for this: R2 keys, ISRCs and versions stay keyed by them. */
export function checkReleased(raw) {
  const v = String(raw ?? '').trim(); if (!v) return { ok: true, value: null };
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v); if (!m) return { ok: false, error: 'Use a date like 2001-09-11 (year-month-day).' };
  const y = +m[1], mo = +m[2], d = +m[3], t = new Date(Date.UTC(y, mo - 1, d)), top = new Date().getUTCFullYear() + 10;
  if (t.getUTCFullYear() !== y || t.getUTCMonth() !== mo - 1 || t.getUTCDate() !== d) return { ok: false, error: 'There is no such day as ' + v + '.' };
  if (y < 1900 || y > top) return { ok: false, error: 'The year is 1900 to ' + top + '.' };
  return { ok: true, value: v };
}
export function checkTitles(map, files) {
  if (map == null) return { ok: true, value: {} };
  if (typeof map !== 'object' || Array.isArray(map)) return { ok: false, error: 'Song titles must be a list of song and title.' };
  const out = {}; for (const k of Object.keys(map).slice(0, 500)) { const name = String(k).slice(0, 200), t = String(map[k] ?? '').replace(/\s+/g, ' ').trim();
    if (/[\u0000-\u001f\u007f]/.test(String(map[k] ?? '').replace(/[\n\r\t]/g, ''))) return { ok: false, error: name + ': the title has a character that can\'t be shown.', file: name };
    if ([...t].length > 200) return { ok: false, error: name + ': a title is up to 200 characters.', file: name };
    if (!t || (files && !files.includes(name))) continue; // empty: the file name shows; a song that was removed: its title goes too
    out[name] = t; }
  return { ok: true, value: out };
}
export const songTitles = rel => { const v = rel && typeof rel.titles === 'object' && rel.titles ? rel.titles : jparse((rel && rel.titles) || '{}', {}); return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; };
/* chart-ready: a UPC, an ISRC on every song, a price of at least $7.99, and checkout on (for the release and on the server) */
export function chartStatus(rel, pay) {
  const songs = songsOf(rel), isrcs = typeof rel.isrcs === 'object' && rel.isrcs ? rel.isrcs : jparse(rel.isrcs || '{}', {}), missing = [];
  if (!rel.upc) missing.push('UPC');
  if (!songs.length) missing.push('songs'); else { const n = songs.filter(f => !isrcs[f]).length; if (n) missing.push(n === 1 ? 'ISRC for 1 song' : 'ISRCs for ' + n + ' songs'); }
  if (rel.free || !(rel.price >= PRICE_FLOOR)) missing.push('price of $7.99 or more');
  if (!rel.checkout) missing.push('checkout turned on for this release'); else if (!(pay && pay.on)) missing.push('checkout set up on the server');
  return { ready: !missing.length, missing };
}

/* ---------- Luminate tracking weeks: Friday 00:00 to Thursday 23:59:59, US Eastern time ---------- */
// US Eastern: EDT (UTC-4) from the second Sunday of March at 2:00 to the first Sunday of November at 2:00 (rules since 2007), else EST (UTC-5)
const sunday = (y, mo, n) => { const first = new Date(Date.UTC(y, mo, 1)).getUTCDay(); return 1 + (7 - first) % 7 + (n - 1) * 7; };
export function etOffset(ms) { const y = new Date(ms).getUTCFullYear(), on = Date.UTC(y, 2, sunday(y, 2, 2), 7), off = Date.UTC(y, 10, sunday(y, 10, 1), 6); return ms >= on && ms < off ? -4 : -5; }
export function etMidnight(ymd) { const [y, mo, d] = ymd.split('-').map(Number), base = Date.UTC(y, mo - 1, d), edt = base + 4 * 3600e3; return etOffset(edt) === -4 ? edt : base + 5 * 3600e3; } // midnight is never inside a change (they happen at 2:00)
const ymdOf = ms => new Date(ms).toISOString().slice(0, 10);
const addDays = (ymd, n) => ymdOf(Date.parse(ymd + 'T00:00:00Z') + n * 864e5);
export function etParts(ms) { const off = etOffset(ms), d = new Date(ms + off * 3600e3); return { ymd: ymdOf(d.getTime()), hm: d.toISOString().slice(11, 16), tz: off === -4 ? 'EDT' : 'EST', dow: d.getUTCDay() }; }
export const etText = ms => { if (ms == null) return ''; const p = etParts(ms); return p.ymd + ' ' + p.hm + ' ' + p.tz; };
export function weekOf(ms) { const p = etParts(ms); return addDays(p.ymd, -((p.dow - 5 + 7) % 7)); } // the Friday (ET) that starts the week holding ms
export function weekBounds(ymd) { // any date: its tracking week, from = Friday 00:00 ET, to = the next Friday 00:00 ET (to is not inside the week)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(ymd || '')) || isNaN(Date.parse(ymd + 'T00:00:00Z'))) return null;
  const fri = weekOf(etMidnight(ymd) + 12 * 3600e3), from = etMidnight(fri), to = etMidnight(addDays(fri, 7));
  return { week: fri, from, to, ends: addDays(fri, 6), label: weekLabel(fri) };
}
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export function weekLabel(fri) { const th = addDays(fri, 6), f = fri.split('-').map(Number), t = th.split('-').map(Number); return 'Fri ' + MON[f[1] - 1] + ' ' + f[2] + (f[0] !== t[0] ? ', ' + f[0] : '') + ' to Thu ' + MON[t[1] - 1] + ' ' + t[2] + ', ' + t[0]; }
export function recentWeeks(now = Date.now(), n = 26) { const out = []; let w = weekOf(now); for (let i = 0; i < n; i++, w = addDays(w, -7)) out.push(weekBounds(w)); return out; }

/* ---------- which sales count ---------- */
// A sale counts in the tracking week its buyer opened (redeemed) the copy, and only when: it was paid in live mode, in US dollars,
// with a US billing address; it was never refunded or disputed; the copy is still theirs; and it was not a second payment for an album
// the buyer already owned. Refunded copies stay in the buyer's library (see docs/plan-charts.md › Status); only the sale stops counting.
export const REASONS = { test: 'test payment', note: 'not delivered or already owned (refund due)', refunded: 'refunded or disputed', currency: 'not paid in US dollars', nonUS: 'billing address outside the US', revoked: 'copy taken back', sealed: 'not opened yet', later: 'opened after this week (counts in the week it was opened)' };
export function classifySale(s, from, to) { // s: a sales row with tok_redeemed (the copy's redeemed time) and tok_exists; null = not part of this week
  const red = s.redeemed_at ?? s.tok_redeemed ?? null, inWeek = t => t != null && t >= from && t < to;
  if (from != null && !inWeek(s.created_at) && !inWeek(red)) return null;
  if (!s.livemode) return 'test';
  if (s.note) return 'note';
  if (s.refunded_at) return 'refunded';
  if (String(s.currency || '').toLowerCase() !== 'usd') return 'currency';
  if (String(s.country || '').toUpperCase() !== 'US') return 'nonUS';
  if (s.tok_exists === 0) return 'revoked';
  if (red == null) return 'sealed';
  if (to != null && red >= to) return 'later';
  return 'counted';
}
export const SALE_SQL = 'SELECT s.*, r.title, r.artist, r.upc, t.redeemed AS tok_redeemed, CASE WHEN t.id IS NULL THEN 0 ELSE 1 END AS tok_exists FROM sales s LEFT JOIN releases r ON r.id = s.release LEFT JOIN tokens t ON t.id = s.token';
export async function weekSales(env, week, release) {
  const b = weekBounds(week); if (!b) return null;
  const rows = (await env.DB.prepare(SALE_SQL + ' WHERE ((s.created_at >= ?1 AND s.created_at < ?2) OR (COALESCE(s.redeemed_at, t.redeemed) >= ?1 AND COALESCE(s.redeemed_at, t.redeemed) < ?2))' + (release ? ' AND s.release = ?3' : '') + ' ORDER BY s.created_at').bind(...[b.from, b.to, ...(release ? [release] : [])]).all()).results;
  const counted = [], excluded = {};
  for (const s of rows) { const k = classifySale(s, b.from, b.to); s.status = k; if (k === 'counted') counted.push(s); else if (k) excluded[k] = (excluded[k] || 0) + 1; }
  return { ...b, rows, counted, excluded };
}

/* ---------- the weekly report ---------- */
const cell = v => { let s = String(v ?? ''); if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s)) s = "'" + s; return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
const line = a => a.map(cell).join(',');
// PLACEHOLDER before 1.0: Luminate sends a store its exact file format only after it approves the store. This column layout is ours.
// It is the only place the layout lives: swap this function when the format arrives (docs/placeholders.md).
export function luminateReport({ week, from, to, label, counted, excluded }, store = 'Compass Music Player Store') {
  const by = new Map();
  for (const s of counted) { const k = s.release; const g = by.get(k) || { upc: s.upc || '', title: s.title || k, artist: s.artist || '', units: 0, gross: 0 }; g.units++; g.gross += s.amount_cents; by.set(k, g); }
  const exN = Object.values(excluded).reduce((a, b) => a + b, 0), L = [];
  L.push(line(['Store', store]), line(['Tracking week', label]), line(['From (US Eastern)', etText(from)]), line(['To (US Eastern)', etText(to - 1)]), line(['Units counted', counted.length]), line(['Sales excluded', exN]), '');
  L.push(line(['Summary']), line(['UPC', 'Title', 'Artist', 'Units', 'Gross USD']));
  for (const g of [...by.values()].sort((a, b) => b.units - a.units)) L.push(line([g.upc, g.title, g.artist, g.units, (g.gross / 100).toFixed(2)]));
  L.push('', line(['Detail']), line(['Sale ID', 'UPC', 'Title', 'Purchased (US Eastern)', 'Opened (US Eastern)', 'ZIP', 'Country', 'Price USD']));
  for (const s of counted) L.push(line([s.id, s.upc || '', s.title || s.release, etText(s.created_at), etText(s.redeemed_at ?? s.tok_redeemed), String(s.postal || '').slice(0, 5), s.country || '', (s.amount_cents / 100).toFixed(2)]));
  L.push('', line(['Excluded', 'Sales']));
  for (const k of Object.keys(REASONS)) if (excluded[k]) L.push(line([REASONS[k], excluded[k]]));
  if (!exN) L.push(line(['none', 0]));
  return { filename: 'compass-sales-week-' + week + '.csv', csv: L.join('\r\n') + '\r\n', units: counted.length, excluded: exN };
}

/* ---------- Stripe ---------- */
// The Stripe-Signature header: t=<unix seconds>,v1=<hex HMAC-SHA256 of "t.body" with the webhook secret> (several v1 while a secret rolls)
export async function stripeSig(raw, header, secret, nowSec = Date.now() / 1000, tolerance = 300) {
  if (!secret) return 'unset'; if (!header) return 'missing';
  const parts = String(header).split(',').map(x => x.trim()), t = (parts.find(x => x.startsWith('t=')) || '').slice(2), sigs = parts.filter(x => x.startsWith('v1=')).map(x => x.slice(3));
  if (!/^\d{1,12}$/.test(t) || !sigs.length) return 'bad';
  const key = await crypto.subtle.importKey('raw', enc(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const want = hex(await crypto.subtle.sign('HMAC', key, enc(t + '.' + raw)));
  if (!sigs.some(s => eqConst(s, want))) return 'bad';
  return Math.abs(nowSec - +t) > tolerance ? 'expired' : 'ok';
}
export function checkoutForm({ rel, uid, origin, from }) {
  const f = new URLSearchParams(), back = from === 'desktop' ? origin + '/buy/' : origin + '/app?';
  f.set('mode', 'payment');
  f.set('line_items[0][quantity]', '1');
  f.set('line_items[0][price_data][currency]', 'usd');
  f.set('line_items[0][price_data][unit_amount]', String(rel.price));
  f.set('line_items[0][price_data][product_data][name]', (rel.title + ' by ' + rel.artist).slice(0, 250));
  f.set('line_items[0][price_data][product_data][description]', 'Digital album: one verified copy in your Compass Music Player library');
  f.set('line_items[0][price_data][product_data][metadata][release]', rel.id);
  f.set('billing_address_collection', 'required'); // the US billing address chart services ask for
  f.set('client_reference_id', uid);
  f.set('metadata[release]', rel.id); f.set('metadata[uid]', uid);
  f.set('payment_intent_data[metadata][release]', rel.id); f.set('payment_intent_data[metadata][uid]', uid); // refunds arrive with the payment, not the session
  f.set('success_url', from === 'desktop' ? back + 'done?release=' + encodeURIComponent(rel.id) : back + 'bought=' + encodeURIComponent(rel.id));
  f.set('cancel_url', from === 'desktop' ? back + 'cancel?release=' + encodeURIComponent(rel.id) : back + 'buycancel=' + encodeURIComponent(rel.id));
  f.set('expires_at', String(Math.floor(Date.now() / 1000) + 3600));
  return f;
}
export async function stripeCall(env, path, form, idem) {
  const r = await fetch('https://api.stripe.com/v1/' + path, { method: 'POST', headers: { authorization: 'Bearer ' + env.STRIPE_SECRET_KEY, 'content-type': 'application/x-www-form-urlencoded', ...(idem ? { 'idempotency-key': idem } : {}) }, body: form.toString() });
  const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error((j.error && j.error.message) || 'Stripe said ' + r.status); return j;
}
export async function turnstileOk(env, token, ip) {
  const secret = String(env.TURNSTILE_SECRET || '').trim(); if (!secret || !token || String(token).length > 2048) return false;
  const body = new URLSearchParams({ secret, response: String(token) }); if (ip && ip !== 'noip') body.set('remoteip', ip);
  try { const r = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body }); const j = await r.json(); return !!j.success && (!j.action || j.action === 'checkout'); } catch (e) { return false; }
}
/* the desktop app's buy link: a short-lived signed ticket for one account and one release, so the browser page needs no sign-in */
let buyKey = null;
async function ticketKey(env) { if (!buyKey) { const { d } = JSON.parse(env.TOKEN_KEY); buyKey = await crypto.subtle.importKey('raw', await crypto.subtle.digest('SHA-256', enc('buy:' + d)), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']); } return buyKey; }
export async function makeTicket(env, uid, release, ms = 20 * 60e3) { const body = b64u(enc(JSON.stringify({ u: uid, r: release, e: Date.now() + ms }))); return body + '.' + b64u(await crypto.subtle.sign('HMAC', await ticketKey(env), enc(body))); }
export async function readTicket(env, t) {
  const [body, sig] = String(t || '').split('.'); if (!body || !sig || body.length > 600) return null; let ok = false;
  try { ok = await crypto.subtle.verify('HMAC', await ticketKey(env), unb64u(sig), enc(body)); } catch (e) { } if (!ok) return null;
  try { const x = JSON.parse(new TextDecoder().decode(unb64u(body))); return x && x.e > Date.now() && x.u && x.r ? x : null; } catch (e) { return null; }
}

/* one paid session becomes one numbered copy (the same mint() as claims, cards and grants) and one sales row; asking twice changes nothing */
export async function fulfil(env, s, mint, at) {
  const have = await env.DB.prepare('SELECT * FROM sales WHERE stripe_session = ?').bind(s.id).first(); if (have) return { sale: have, already: true };
  const uid = String((s.metadata && s.metadata.uid) || s.client_reference_id || ''), release = String((s.metadata && s.metadata.release) || '');
  if (!uid || !release || (s.client_reference_id && s.client_reference_id !== uid)) return { error: 'This payment is not for a Compass album' };
  const prior = await env.DB.prepare('SELECT id, origin FROM tokens WHERE owner = ? AND release = ?').bind(uid, release).first();
  const r = await mint(env, uid, release, 'purchase', 'stripe ' + s.id); let note = null;
  if (r.error) note = 'not delivered: ' + r.error.toLowerCase() + ' (refund due)';
  else if (prior) { const other = await env.DB.prepare('SELECT 1 FROM sales WHERE token = ? AND stripe_session != ?').bind(prior.id, s.id).first(); if (prior.origin !== 'purchase' || other) note = 'already owned a copy (refund due)'; }
  const addr = (s.customer_details && s.customer_details.address) || {}, tok = r.token || null;
  const sale = { id: 'sale_' + rid(), release, uid, token: tok ? tok.id : null, no: tok ? tok.no : null, amount_cents: Math.round(+(s.amount_subtotal ?? s.amount_total) || 0), currency: String(s.currency || '').toLowerCase(), country: addr.country ? String(addr.country).toUpperCase().slice(0, 2) : null, postal: addr.postal_code ? String(addr.postal_code).slice(0, 16) : null, stripe_session: s.id, stripe_payment: typeof s.payment_intent === 'string' ? s.payment_intent : (s.payment_intent && s.payment_intent.id) || null, livemode: s.livemode ? 1 : 0, created_at: at || Date.now(), redeemed_at: note ? null : (tok && tok.redeemed) || null, note };
  await env.DB.prepare('INSERT INTO sales (id, release, uid, token, no, amount_cents, currency, country, postal, stripe_session, stripe_payment, livemode, created_at, redeemed_at, note) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(stripe_session) DO NOTHING')
    .bind(sale.id, sale.release, sale.uid, sale.token, sale.no, sale.amount_cents, sale.currency, sale.country, sale.postal, sale.stripe_session, sale.stripe_payment, sale.livemode, sale.created_at, sale.redeemed_at, sale.note).run();
  return { sale: await env.DB.prepare('SELECT * FROM sales WHERE stripe_session = ?').bind(s.id).first(), already: false };
}

/* ---------- pages: the buy step the desktop app opens in the browser ---------- */
const PAGE_CSS = `:root { --bg: #06080c; --panel: #0f131a; --line: #2a3240; --ink: #eef3fa; --ink2: #b7c2d3; --acc: #78bcff; --bad: #ff8a8a; color-scheme: dark; }
@media (prefers-color-scheme: light) { :root { --bg: #dde2e9; --panel: #f5f7fa; --line: #aab4c2; --ink: #0b111b; --ink2: #364152; --acc: #0f5fbf; --bad: #b3261e; color-scheme: light; } }
* { box-sizing: border-box; } body { margin: 0; min-height: 100vh; display: grid; place-items: center; background: var(--bg); color: var(--ink); font: 18px/1.5 Arial, Helvetica, sans-serif; padding: 16px; }
main { width: 100%; max-width: 460px; background: var(--panel); border: 1px solid var(--line); border-radius: 18px; padding: 28px 24px; box-shadow: 0 18px 50px rgba(0,0,0,.35); }
h1 { font-size: 26px; margin: 0 0 4px; } p { color: var(--ink2); margin: 10px 0; } .price { font-size: 30px; font-weight: 700; color: var(--ink); margin: 14px 0; } .bad { color: var(--bad); font-weight: 700; } .small { font-size: 15px; }
button { font: inherit; font-weight: 700; width: 100%; height: 52px; margin-top: 14px; border-radius: 12px; cursor: pointer; color: #0b0f17; border: 1px solid #8d97a5; background: linear-gradient(#ffffff, #d5dbe3 48%, #b7c0cc 52%, #e4e8ee); box-shadow: inset 0 1px 0 #fff, 0 2px 6px rgba(0,0,0,.35); }
button:active:not(:disabled) { transform: translateY(1px); box-shadow: inset 0 1px 3px rgba(0,0,0,.3); } button:disabled { opacity: .55; cursor: default; } .cf { min-height: 70px; margin-top: 16px; display: flex; justify-content: center; }`;
const page = (title, body, script = '') => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title><style>${PAGE_CSS}</style></head><body><main>${body}</main>${script}</body></html>`;
const html = (s, hdrs) => new Response(s, { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', ...hdrs } });

export async function chartsRoute(req, env, p, m, x) {
  const { json, fail } = x;
  if (p === '/v1/stripe/webhook' && m === 'POST') return webhook(req, env, x);
  if (p === '/v1/store/checkout' && m === 'POST') return checkout(req, env, x);
  if (p === '/v1/store/checkout/ticket' && m === 'POST') {
    const pay = payConfig(env); if (!pay.on) return fail(503, 'Checkout is not available yet. You have not been charged.');
    const user = await x.firebaseUser(req, env); if (!user) return fail(401, 'Sign in first');
    if (await x.hit(env, user.uid + ':buyticket', 30, 3600e3)) return x.slowDown(json);
    const b = await readObj(req), rel = await sellable(env, String(b.release || '')); if (rel.error) return fail(rel.status, rel.error);
    if (await env.DB.prepare('SELECT 1 FROM tokens WHERE owner = ? AND release = ?').bind(user.uid, rel.id).first()) return fail(409, 'This album is already in your library');
    return json({ url: new URL(req.url).origin + '/buy/' + await makeTicket(env, user.uid, rel.id) });
  }
  if (p.startsWith('/buy/') && m === 'GET') return buyPage(req, env, p, x);
  if (p === '/v1/admin/sales' || p === '/v1/admin/sales/report') {
    const user = await x.firebaseUser(req, env); if (!user) return fail(401, 'Sign in first'); if (!x.isAdmin(user, env)) return fail(403, 'Admins only');
    const u = new URL(req.url), release = u.searchParams.get('release') || '', week = u.searchParams.get('week') || '';
    if (p === '/v1/admin/sales/report') {
      const w = await weekSales(env, week || weekOf(Date.now()), release || null); if (!w) return fail(400, 'Pick a tracking week');
      const rep = luminateReport(w);
      return new Response(rep.csv, { headers: { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': 'attachment; filename="' + rep.filename + '"', 'cache-control': 'no-store', 'x-units': String(rep.units), 'x-excluded': String(rep.excluded) } });
    }
    const pay = payConfig(env); let rows, w = null;
    if (week) { w = await weekSales(env, week, release || null); if (!w) return fail(400, 'Pick a tracking week'); rows = w.rows; }
    else { rows = (await env.DB.prepare(SALE_SQL + (release ? ' WHERE s.release = ?' : '') + ' ORDER BY s.created_at DESC LIMIT 500').bind(...(release ? [release] : [])).all()).results; for (const s of rows) s.status = classifySale(s, null, null); }
    const counted = rows.filter(s => s.status === 'counted');
    return json({ pay: { on: pay.on, missing: pay.missing }, week: w && { week: w.week, label: w.label, from: w.from, to: w.to }, weeks: recentWeeks().map(({ week, label }) => ({ week, label })), reasons: REASONS,
      sales: rows.map(s => ({ id: s.id, release: s.release, title: s.title, upc: s.upc, uid: s.uid, token: s.token, no: s.no, amount: s.amount_cents, currency: s.currency, country: s.country, postal: s.postal, session: s.stripe_session, payment: s.stripe_payment, livemode: !!s.livemode, created: s.created_at, redeemed: s.redeemed_at ?? s.tok_redeemed ?? null, refunded: s.refunded_at || null, note: s.note || null, status: s.status })),
      totals: { sales: rows.length, gross: rows.reduce((a, s) => a + (s.livemode && !s.refunded_at ? s.amount_cents : 0), 0), counted: counted.length, countedGross: counted.reduce((a, s) => a + s.amount_cents, 0), refunded: rows.filter(s => s.refunded_at).length, excluded: w ? w.excluded : null } });
  }
  return null;
}
async function sellable(env, id) { // a release that can be bought now: listed, priced, checkout on, not sold out
  const rel = await env.DB.prepare('SELECT * FROM releases WHERE id = ? AND listed = 1').bind(id).first();
  if (!rel) return { error: 'No such release', status: 404 };
  if (rel.free || !(rel.price > 0) || !rel.checkout) return { error: 'This album is not for sale here', status: 409 };
  if (rel.size != null && rel.minted >= rel.size) return { error: 'Sold out', status: 409 };
  return rel;
}
async function checkout(req, env, x) {
  const { json, fail } = x, pay = payConfig(env);
  if (!pay.on) return fail(503, 'Checkout is not available yet. You have not been charged.');
  const b = await readObj(req); let uid = null, from = b.from === 'desktop' ? 'desktop' : 'web';
  if (b.ticket) { const t = await readTicket(env, b.ticket); if (!t || t.r !== String(b.release || '')) return fail(401, 'This buy link has expired. Choose Buy in Compass Music Player again.'); uid = t.u; from = 'desktop'; }
  else { const u = await x.firebaseUser(req, env); if (!u) return fail(401, 'Sign in first'); uid = u.uid; }
  if (await x.hit(env, uid + ':checkout', 10, 3600e3) || await x.hit(env, 'ip:' + x.clientIp(req) + ':checkout', 30, 3600e3)) return x.slowDown(json, 3600);
  const rel = await sellable(env, String(b.release || '')); if (rel.error) return fail(rel.status, rel.error);
  if (await env.DB.prepare('SELECT 1 FROM tokens WHERE owner = ? AND release = ?').bind(uid, rel.id).first()) return fail(409, 'This album is already in your library'); // one copy per account, as for claims
  if (!(await turnstileOk(env, b.turnstileToken, x.clientIp(req)))) return fail(403, 'The security check did not pass. Try again.');
  let s; try { s = await stripeCall(env, 'checkout/sessions', checkoutForm({ rel, uid, origin: new URL(req.url).origin, from })); } catch (e) { return fail(502, "Couldn't start checkout: " + e.message); }
  return json({ url: s.url, id: s.id });
}
async function webhook(req, env, x) {
  const { json, fail } = x, raw = await req.text();
  if (!String(env.STRIPE_WEBHOOK_SECRET || '').trim()) return fail(503, 'Payments are not set up');
  const v = await stripeSig(raw, req.headers.get('stripe-signature'), String(env.STRIPE_WEBHOOK_SECRET).trim());
  if (v !== 'ok') return fail(400, v === 'expired' ? 'Signature too old' : 'Bad signature');
  let ev; try { ev = JSON.parse(raw); } catch (e) { return fail(400, 'Bad JSON'); }
  const o = (ev.data && ev.data.object) || {}, at = ev.created ? ev.created * 1000 : Date.now();
  if (x.tipsWebhook) { const tr = await x.tipsWebhook(env, ev, { json }); if (tr) return tr; } // tips (src/stream.js): paid, refunded, disputed
  if (x.plansWebhook) { const pr = await x.plansWebhook(env, ev, { json }); if (pr) return pr; } // subscriptions + the $9.99 app (src/plans.js): plan + app checkout, renewals, cancels
  if (ev.type === 'checkout.session.completed' || ev.type === 'checkout.session.async_payment_succeeded') {
    if (o.mode !== 'payment' || o.payment_status !== 'paid') return json({ ok: true, ignored: 'not paid yet' });
    const r = await fulfil(env, o, x.mint, at); if (r.error) return json({ ok: true, ignored: r.error });
    return json({ ok: true, sale: r.sale && r.sale.id, already: r.already });
  }
  if (ev.type === 'charge.refunded' || ev.type === 'charge.dispute.created') { // refunded and disputed sales never count; the copy stays with the buyer
    const pi = typeof o.payment_intent === 'string' ? o.payment_intent : o.payment_intent && o.payment_intent.id; if (!pi) return json({ ok: true, ignored: 'no payment' });
    const u = await env.DB.prepare('UPDATE sales SET refunded_at = COALESCE(refunded_at, ?) WHERE stripe_payment = ?').bind(at, pi).run();
    return json({ ok: true, refunded: u.meta.changes });
  }
  return json({ ok: true, ignored: ev.type });
}
async function buyPage(req, env, p, x) {
  const u = new URL(req.url), H = x.PAGE_HDRS || {}, pay = payConfig(env);
  if (p === '/buy/done') return html(page('Payment received', '<h1>Payment received</h1><p>Thank you. Return to Compass Music Player: the album arrives in your library within a minute, sealed. Open it there to play it.</p><p class="small">The receipt is in your email. You can close this tab.</p>'), H);
  if (p === '/buy/cancel') return html(page('Payment cancelled', '<h1>Payment cancelled</h1><p>You have not been charged. You can close this tab and return to Compass Music Player.</p>'), H);
  const t = await readTicket(env, decodeURIComponent(p.slice(5)));
  if (!t) return html(page('Link expired', '<h1>This link has expired</h1><p>Choose Buy on the album page in Compass Music Player again.</p>'), H);
  const rel = await env.DB.prepare('SELECT id, title, artist, price, free, listed, checkout, size, minted FROM releases WHERE id = ?').bind(t.r).first();
  if (!pay.on || !rel || !rel.listed || rel.free || !rel.checkout || !(rel.price > 0)) return html(page('Not available', '<h1>Checkout is not available</h1><p>This album cannot be bought here right now. You have not been charged.</p>'), H);
  const body = `<h1>${esc(rel.title)}</h1><p>${esc(rel.artist)} · Digital album</p><div class="price">${usd(rel.price)} <span class="small">USD</span></div>
    <p class="small">One verified copy for your Compass account. Payment is by card through Stripe; a US billing address is asked for.</p>
    <div class="cf" id="cf"></div><button id="go" disabled>Continue to payment</button><p class="bad small" id="msg" role="alert"></p>`;
  const script = `<script>
let tok = ''; const go = document.getElementById('go'), msg = document.getElementById('msg');
window.cfReady = () => turnstile.render('#cf', { sitekey: ${JSON.stringify(pay.siteKey)}, action: 'checkout', callback: t => { tok = t; go.disabled = false; }, 'expired-callback': () => { tok = ''; go.disabled = true; }, 'error-callback': () => { msg.textContent = 'The security check could not load. Reload the page to try again.'; } });
go.onclick = async () => { go.disabled = true; msg.textContent = ''; go.textContent = 'Opening checkout…';
  try { const r = await fetch('/v1/store/checkout', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ release: ${JSON.stringify(rel.id)}, ticket: ${JSON.stringify(decodeURIComponent(p.slice(5)))}, turnstileToken: tok, from: 'desktop' }) }); const j = await r.json().catch(() => ({}));
    if (!r.ok || !j.url) throw new Error(j.error || 'Checkout could not start.'); location.href = j.url; }
  catch (e) { msg.textContent = e.message; go.textContent = 'Continue to payment'; tok = ''; try { turnstile.reset('#cf'); } catch (x) { } } };
</script><script src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit&onload=cfReady" async defer></script>`;
  return html(page('Buy ' + rel.title, body, script), H);
}
