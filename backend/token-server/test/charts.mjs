// Chart tracking (bh-charts): Stripe checkout, the webhook, Turnstile, UPC/ISRC checks, tracking weeks and the weekly report.
// Miniflare runs the Worker with D1 and R2 in memory; the schema is schema.sql up to 019, then migrations-020-charts.sql is applied to it.
// Stripe and Turnstile are never called: outboundService answers for them and records what the Worker sent. Run: npm test
import { Miniflare } from 'miniflare';
import { readFileSync } from 'node:fs';
import { createHmac } from 'node:crypto';
import { checkUpc, checkIsrc, checkIsrcs, gtinOk, isrcDash, stripeSig, weekBounds, weekOf, etOffset, classifySale, luminateReport, chartStatus, payConfig, recentWeeks } from '../src/charts.js';

let fails = 0; const ok = (name, v) => { console.log((v ? 'PASS ' : 'FAIL ') + name); if (!v) fails++; };
const WHSEC = 'whsec_test_0123456789abcdef', sign = (body, t = Math.floor(Date.now() / 1000), sec = WHSEC) => 't=' + t + ',v1=' + createHmac('sha256', sec).update(t + '.' + body).digest('hex');

/* ---------- validators ---------- */
ok('upc: a real UPC-A passes', checkUpc('036000291452').ok && checkUpc('036000291452').kind === 'UPC-A');
ok('upc: spaces and dashes are dropped', checkUpc(' 0 36000-29145 2 ').value === '036000291452');
ok('upc: a real EAN-13 passes', checkUpc('4006381333931').ok && checkUpc('4006381333931').kind === 'EAN-13');
ok('upc: a wrong check digit fails', !checkUpc('036000291453').ok && /check digit/.test(checkUpc('036000291453').error));
ok('upc: 11 digits fail', !checkUpc('03600029145').ok && /12 digits/.test(checkUpc('03600029145').error));
ok('upc: letters fail', !checkUpc('03600029145A').ok);
ok('upc: empty is allowed (no UPC yet)', checkUpc('').ok && checkUpc('').value === null);
ok('upc: gtinOk on its own', gtinOk('012345678905') && !gtinOk('012345678900'));
ok('isrc: with dashes, normalised', checkIsrc('us-s1z-99-00001').value === 'USS1Z9900001');
ok('isrc: without dashes', checkIsrc('GBAYE0601498').ok);
ok('isrc: shown with dashes', isrcDash('USS1Z9900001') === 'US-S1Z-99-00001');
ok('isrc: 11 characters fail', !checkIsrc('USS1Z990000').ok && /12 characters/.test(checkIsrc('USS1Z990000').error));
ok('isrc: digits as the country fail', !checkIsrc('12S1Z9900001').ok && /country/.test(checkIsrc('12S1Z9900001').error));
ok('isrc: letters in the number fail', !checkIsrc('USS1Z99000AB').ok && /five-digit/.test(checkIsrc('USS1Z99000AB').error));
ok('isrc: a symbol in the registrant fails', !checkIsrc('USS_Z9900001').ok);
ok('isrc: the same code on two songs fails', !checkIsrcs({ 'a.wav': 'USS1Z9900001', 'b.wav': 'US-S1Z-99-00001' }, ['a.wav', 'b.wav']).ok);
ok('isrc: codes for removed songs are dropped', JSON.stringify(checkIsrcs({ 'a.wav': 'USS1Z9900001', 'gone.wav': 'USS1Z9900002' }, ['a.wav']).value) === '{"a.wav":"USS1Z9900001"}');

/* ---------- chart-ready ---------- */
{ const pay = { on: true }, rel = { upc: '036000291452', files: ['01 a.wav', '02 b.wav', 'booklet.pdf'], isrcs: { '01 a.wav': 'USS1Z9900001', '02 b.wav': 'USS1Z9900002' }, price: 799, free: 0, checkout: 1 };
  ok('chart-ready: everything set', chartStatus(rel, pay).ready);
  ok('chart-ready: $7.98 is not', chartStatus({ ...rel, price: 798 }, pay).missing.includes('price of $7.99 or more'));
  ok('chart-ready: a song without an ISRC', chartStatus({ ...rel, isrcs: { '01 a.wav': 'USS1Z9900001' } }, pay).missing.includes('ISRC for 1 song'));
  ok('chart-ready: no UPC', chartStatus({ ...rel, upc: null }, pay).missing[0] === 'UPC');
  ok('chart-ready: checkout off on the server', chartStatus(rel, { on: false }).missing.includes('checkout set up on the server'));
  ok('chart-ready: checkout off for the release', chartStatus({ ...rel, checkout: 0 }, pay).missing.includes('checkout turned on for this release')); }

/* ---------- Stripe-Signature ---------- */
{ const body = '{"id":"evt_1"}', now = Math.floor(Date.now() / 1000);
  ok('signature: good', await stripeSig(body, sign(body, now), WHSEC, now) === 'ok');
  ok('signature: several v1 (a secret being rolled), one right', await stripeSig(body, 't=' + now + ',v1=' + 'ab'.repeat(32) + ',' + sign(body, now).split(',')[1], WHSEC, now) === 'ok');
  ok('signature: another secret is bad', await stripeSig(body, sign(body, now, 'whsec_other'), WHSEC, now) === 'bad');
  ok('signature: a changed body is bad', await stripeSig(body + ' ', sign(body, now), WHSEC, now) === 'bad');
  ok('signature: 6 minutes old is expired', await stripeSig(body, sign(body, now - 360), WHSEC, now) === 'expired');
  ok('signature: 4 minutes old is fine', await stripeSig(body, sign(body, now - 240), WHSEC, now) === 'ok');
  ok('signature: no header', await stripeSig(body, null, WHSEC, now) === 'missing');
  ok('signature: no secret set', await stripeSig(body, sign(body, now), '', now) === 'unset'); }

/* ---------- tracking weeks: Friday 00:00 to Thursday 23:59:59 US Eastern, across daylight saving ---------- */
{ const ny = ms => new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(ms));
  const sp = weekBounds('2026-03-08'), fa = weekBounds('2026-11-01'), plain = weekBounds('2026-11-26');
  ok('week: DST starts (Sun 8 Mar 2026): the week is Fri 6 Mar to Fri 13 Mar', sp.week === '2026-03-06' && sp.from === Date.UTC(2026, 2, 6, 5) && sp.to === Date.UTC(2026, 2, 13, 4));
  ok('week: that week is 167 hours', (sp.to - sp.from) / 3600e3 === 167);
  ok('week: DST ends (Sun 1 Nov 2026): Fri 30 Oct 04:00 UTC to Fri 6 Nov 05:00 UTC, 169 hours', fa.week === '2026-10-30' && fa.from === Date.UTC(2026, 9, 30, 4) && fa.to === Date.UTC(2026, 10, 6, 5) && (fa.to - fa.from) / 3600e3 === 169);
  ok('week: a plain week is 168 hours and starts on a Friday at midnight in New York', (plain.to - plain.from) / 3600e3 === 168 && ny(plain.from) === 'Fri 00:00' && ny(plain.to - 1) === 'Thu 23:59');
  ok('week: start and end are midnight in New York either side of the changes', ny(sp.from) === 'Fri 00:00' && ny(sp.to) === 'Fri 00:00' && ny(fa.from) === 'Fri 00:00' && ny(fa.to) === 'Fri 00:00');
  ok('week: Thursday 23:59 ET belongs to the week, Friday 00:00 ET to the next', weekOf(Date.UTC(2026, 10, 27, 4, 59)) === '2026-11-20' && weekOf(Date.UTC(2026, 10, 27, 5, 0)) === '2026-11-27');
  ok('week: label', plain.label === 'Fri Nov 20 to Thu Nov 26, 2026' && weekBounds('2026-12-31').label === 'Fri Dec 25 to Thu Dec 31, 2026' && weekBounds('2027-01-01').label === 'Fri Jan 1 to Thu Jan 7, 2027');
  let same = true; for (let t = Date.UTC(2024, 0, 1); t < Date.UTC(2028, 0, 1); t += 3600e3 * 7) { const h = +new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', timeZoneName: 'shortOffset' }).formatToParts(new Date(t)).find(p => p.type === 'timeZoneName').value.replace('GMT', ''); if (h !== etOffset(t)) { same = false; console.log('offset differs at', new Date(t).toISOString(), h, etOffset(t)); break; } }
  ok('week: the Eastern offset matches the time zone database hour by hour, 2024 to 2027', same);
  ok('week: a bad date is refused', weekBounds('2026-13-40') === null && weekBounds('nope') === null);
  ok('week: 26 recent weeks, newest first, each a Friday', recentWeeks(Date.UTC(2026, 10, 26, 17)).length === 26 && recentWeeks(Date.UTC(2026, 10, 26, 17))[0].week === '2026-11-20' && recentWeeks(Date.UTC(2026, 10, 26, 17))[1].week === '2026-11-13'); }

/* ---------- which sales count, and the report ---------- */
{ const w = weekBounds('2026-11-20'), mid = w.from + 2 * 864e5, base = { release: 'r1', title: 'Album', upc: '036000291452', amount_cents: 999, currency: 'usd', country: 'US', postal: '90210-1234', livemode: 1, created_at: mid, redeemed_at: mid + 3600e3, tok_exists: 1 };
  const rows = [{ ...base, id: 's1' }, { ...base, id: 's2', refunded_at: mid + 7200e3 }, { ...base, id: 's3', redeemed_at: null, tok_redeemed: null }, { ...base, id: 's4', country: 'CA', postal: 'M5V 2T6' }, { ...base, id: 's5', livemode: 0 },
    { ...base, id: 's6', created_at: w.from - 3 * 864e5, redeemed_at: w.from + 1000 }, { ...base, id: 's7', redeemed_at: w.to + 1000 }, { ...base, id: 's8', created_at: w.from - 9 * 864e5, redeemed_at: w.from - 8 * 864e5 }, { ...base, id: 's9', redeemed_at: null, tok_redeemed: mid + 5 }, { ...base, id: 's10', tok_exists: 0 }, { ...base, id: 's11', note: 'already owned a copy (refund due)' }];
  const st = Object.fromEntries(rows.map(s => [s.id, classifySale(s, w.from, w.to)]));
  ok('count: a paid, opened, US sale counts', st.s1 === 'counted');
  ok('count: refunded never counts', st.s2 === 'refunded');
  ok('count: not opened does not count', st.s3 === 'sealed');
  ok('count: a billing address outside the US does not count', st.s4 === 'nonUS');
  ok('count: a Stripe test payment does not count', st.s5 === 'test');
  ok('count: bought last week, opened this week: counts this week', st.s6 === 'counted');
  ok('count: opened after this week: counts in that week instead', st.s7 === 'later' && classifySale(rows[6], w.to, w.to + 7 * 864e5) === 'counted');
  ok('count: a sale from another week is not part of this one', st.s8 === null);
  ok('count: the copy\'s own opened time is used when the sale has none', st.s9 === 'counted');
  ok('count: a copy taken back does not count', st.s10 === 'revoked');
  ok('count: a second payment for an album already owned does not count', st.s11 === 'note');
  const counted = rows.filter(s => st[s.id] === 'counted'), excluded = {}; for (const s of rows) if (st[s.id] && st[s.id] !== 'counted') excluded[st[s.id]] = (excluded[st[s.id]] || 0) + 1;
  const rep = luminateReport({ ...w, counted, excluded }), L = rep.csv.split('\r\n');
  ok('report: file name names the week', rep.filename === 'compass-sales-week-2026-11-20.csv');
  ok('report: 3 counted, 7 excluded', rep.units === 3 && rep.excluded === 7 && L.includes('Units counted,3') && L.includes('Sales excluded,7'));
  ok('report: one summary row per release with UPC, units and gross', L.includes('036000291452,Album,,3,29.97'));
  ok('report: the detail lists each counted sale with its date and 5-digit ZIP', L.filter(l => /^s(1|6|9),/.test(l)).length === 3 && L.some(l => /^s1,036000291452,Album,2026-11-22 \d\d:\d\d EST,2026-11-22 \d\d:\d\d EST,90210,US,9\.99$/.test(l)));
  ok('report: excluded sales are not in the detail', !L.some(l => /^s(2|3|4|5|7|10|11),/.test(l)));
  ok('report: it says how many were excluded and why', L.includes('refunded or disputed,1') && L.includes('not opened yet,1') && L.includes('billing address outside the US,1') && L.includes('test payment,1') && L.includes('copy taken back,1'));
  ok('report: the week is written in US Eastern time', L.includes('From (US Eastern),2026-11-20 00:00 EST') && L.includes('To (US Eastern),2026-11-26 23:59 EST'));
  const evil = luminateReport({ ...w, counted: [{ ...base, id: 'x', title: '=HYPERLINK("x")' }], excluded: {} }).csv;
  ok('report: a title cannot run as a spreadsheet formula', evil.includes(`"'=HYPERLINK(""x"")"`)); }

/* ---------- the Worker, with every secret set ---------- */
const { privateKey } = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
const TOKEN_KEY = JSON.stringify(await crypto.subtle.exportKey('jwk', privateKey));
const sent = []; let stripeN = 0;
const outbound = async req => { const u = new URL(req.url), body = await req.text(); sent.push({ host: u.hostname, path: u.pathname, auth: req.headers.get('authorization'), body });
  if (u.hostname === 'challenges.cloudflare.com') { const f = new URLSearchParams(body); return Response.json({ success: f.get('response') === 'good-token' && f.get('secret') === 'ts_secret', action: 'checkout' }); }
  if (u.hostname === 'api.stripe.com') { stripeN++; return Response.json({ id: 'cs_test_' + stripeN, object: 'checkout.session', url: 'https://checkout.stripe.com/c/pay/cs_test_' + stripeN }); }
  return new Response('no network in tests', { status: 599 }); };
const SECRET_ENV = { STRIPE_SECRET_KEY: 'sk_test_abc', STRIPE_WEBHOOK_SECRET: WHSEC, TURNSTILE_SECRET: 'ts_secret', TURNSTILE_SITE_KEY: '1x00000000000000000000AA' };
const make = bindings => new Miniflare({ modules: true, modulesRoot: new URL('../../..', import.meta.url).pathname, modulesRules: [{ type: 'ESModule', include: ['**/*.js'] }], scriptPath: new URL('../src/index.js', import.meta.url).pathname, compatibilityDate: '2025-06-01',
  d1Databases: ['DB'], r2Buckets: ['FILES'], outboundService: outbound, bindings: { TOKEN_KEY, DEV_AUTH: '1', FIREBASE_PROJECT: 'compass-b7b11', ADMIN_EMAILS: 'admin@example.com', ...bindings } });
const sql = f => readFileSync(new URL(f, import.meta.url), 'utf8').replace(/--.*$/gm, '').split(';').map(s => s.trim()).filter(Boolean);
async function setup(mf) { const db = await mf.getD1Database('DB');
  const before020 = readFileSync(new URL('../schema.sql', import.meta.url), 'utf8').split('-- @@020')[0].replace(/--.*$/gm, '').split(';').map(s => s.trim()).filter(Boolean);
  for (const st of before020) await db.prepare(st).run(); // the live database today (001 to 019)
  for (const st of sql('../migrations-020-charts.sql')) await db.prepare(st).run(); // then migration 020, as it will be applied
  return db; }
const caller = mf => async (path, { as, body, method, headers } = {}) => { const r = await mf.dispatchFetch('http://x' + path, { method: method || (body !== undefined ? 'POST' : 'GET'), headers: { ...(as ? { authorization: 'Bearer dev:' + as } : {}), 'content-type': 'application/json', ...(headers || {}) }, body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body) }); const t = await r.text(); let j; try { j = JSON.parse(t); } catch (e) { j = t; } return { s: r.status, j, h: r.headers }; };

const mf = make(SECRET_ENV), db = await setup(mf), call = caller(mf), A = 'a1:admin@example.com';
ok('migration 020: the new columns and the sales table exist', (await db.prepare("SELECT COUNT(*) n FROM pragma_table_info('releases') WHERE name IN ('upc', 'isrcs', 'checkout')").first()).n === 3 && (await db.prepare("SELECT COUNT(*) n FROM pragma_table_info('sales')").first()).n === 16);
ok('migration 020: schema.sql below the marker is the migration file, unchanged', readFileSync(new URL('../schema.sql', import.meta.url), 'utf8').split('\n').slice(1).join('\n').includes(readFileSync(new URL('../migrations-020-charts.sql', import.meta.url), 'utf8').trim()));
await (await mf.getR2Bucket('FILES')).put('releases/paid/01 One.wav', 'RIFF1');
await call('/v1/admin/release', { as: A, body: { id: 'paid', title: 'Paid Album', artist: 'sxteen ways', price: 999, listed: true, checkout: true } });
await mf.dispatchFetch('http://x/v1/admin/upload/paid/' + encodeURIComponent('01 One.wav'), { method: 'PUT', headers: { authorization: 'Bearer dev:' + A, 'content-type': 'audio/wav' }, body: 'RIFF1' });
await mf.dispatchFetch('http://x/v1/admin/upload/paid/' + encodeURIComponent('02 Two.wav'), { method: 'PUT', headers: { authorization: 'Bearer dev:' + A, 'content-type': 'audio/wav' }, body: 'RIFF2' });
await call('/v1/admin/release', { as: A, body: { id: 'free1', title: 'Free One', artist: 'sxteen ways', free: true, listed: true } });
await call('/v1/admin/release', { as: A, body: { id: 'cheap', title: 'Cheap', artist: 'sxteen ways', price: 500, listed: true, checkout: true } });
{ const bad = await call('/v1/admin/release', { as: A, body: { id: 'paid', title: 'Paid Album', artist: 'sxteen ways', price: 999, listed: true, checkout: true, upc: '036000291453' } });
  ok('admin: a UPC with a wrong check digit is refused', bad.s === 400 && /^UPC: The check digit/.test(bad.j.error));
  const bi = await call('/v1/admin/release', { as: A, body: { id: 'paid', title: 'Paid Album', artist: 'sxteen ways', price: 999, listed: true, checkout: true, isrcs: { '01 One.wav': 'US-S1Z-99-0001' } } });
  ok('admin: a short ISRC is refused, naming the song', bi.s === 400 && bi.j.error.startsWith('ISRC: 01 One.wav: An ISRC has 12 characters'));
  let rel = (await call('/v1/admin/releases', { as: A })).j.releases.find(r => r.id === 'paid');
  ok('admin: not chart-ready yet, and it says why', !rel.chart.ready && rel.chart.missing.includes('UPC') && rel.chart.missing.includes('ISRCs for 2 songs'));
  const good = await call('/v1/admin/release', { as: A, body: { id: 'paid', title: 'Paid Album', artist: 'sxteen ways', price: 999, listed: true, checkout: true, upc: '0360-0029-1452', isrcs: { '01 One.wav': 'us-s1z-99-00001', '02 Two.wav': 'USS1Z9900002' } } });
  rel = (await call('/v1/admin/releases', { as: A })).j.releases.find(r => r.id === 'paid');
  ok('admin: UPC and ISRCs saved, normalised', good.s === 200 && rel.upc === '036000291452' && rel.isrcs['01 One.wav'] === 'USS1Z9900001' && rel.checkout === true);
  ok('admin: chart-ready', rel.chart.ready === true);
  const ch = (await call('/v1/admin/releases', { as: A })).j.releases.find(r => r.id === 'cheap');
  ok('admin: a $5.00 release is saved anyway, but is not chart-ready', ch.price === 500 && ch.chart.missing.includes('price of $7.99 or more'));
  ok('admin: saving details without chart fields keeps them', (await call('/v1/admin/release', { as: A, body: { id: 'paid', title: 'Paid Album', artist: 'sxteen ways', price: 999, listed: true } })).s === 200 && (await db.prepare("SELECT upc, checkout FROM releases WHERE id = 'paid'").first()).upc === '036000291452');
  ok('admin: the secrets are all set', (await call('/v1/admin/releases', { as: A })).j.pay.on === true); }
{ const s = (await call('/v1/store')).j, p = s.releases.find(r => r.id === 'paid'), f = s.releases.find(r => r.id === 'free1');
  ok('store: checkout on, with the Turnstile site key', s.pay.on === true && s.pay.turnstile === SECRET_ENV.TURNSTILE_SITE_KEY);
  ok('store: the paid album can be bought, the free one claimed', p.checkout === true && f.checkout === false && f.free === 1);
  ok('store: UPC and ISRCs are not in the public list', !('upc' in p) && !('isrcs' in p)); }

/* checkout */
sent.length = 0;
ok('checkout: signed out is refused', (await call('/v1/store/checkout', { body: { release: 'paid', turnstileToken: 'good-token' } })).s === 401);
{ const r = await call('/v1/store/checkout', { as: 'b1:buyer@example.com', body: { release: 'paid', turnstileToken: 'bad-token' } });
  ok('checkout: a failed Turnstile check is refused, and Stripe is never called', r.s === 403 && /security check/.test(r.j.error) && !sent.some(x => x.host === 'api.stripe.com'));
  ok('checkout: no Turnstile token at all is refused without asking Cloudflare', (await call('/v1/store/checkout', { as: 'b1:buyer@example.com', body: { release: 'paid' } })).s === 403 && sent.filter(x => x.host === 'challenges.cloudflare.com').length === 1); }
{ sent.length = 0; const r = await call('/v1/store/checkout', { as: 'b1:buyer@example.com', body: { release: 'paid', turnstileToken: 'good-token' } }), st = sent.find(x => x.host === 'api.stripe.com'), f = new URLSearchParams(st ? st.body : '');
  ok('checkout: returns the Stripe Checkout URL', r.s === 200 && r.j.url === 'https://checkout.stripe.com/c/pay/cs_test_1');
  ok('checkout: Turnstile was asked with the secret and the token', new URLSearchParams(sent.find(x => x.host === 'challenges.cloudflare.com').body).get('response') === 'good-token');
  ok('checkout: Stripe gets the secret key and a Checkout Session', st && st.path === '/v1/checkout/sessions' && st.auth === 'Bearer sk_test_abc');
  ok('checkout: payment mode, one copy, the price in US cents', f.get('mode') === 'payment' && f.get('line_items[0][quantity]') === '1' && f.get('line_items[0][price_data][unit_amount]') === '999' && f.get('line_items[0][price_data][currency]') === 'usd');
  ok('checkout: billing address required', f.get('billing_address_collection') === 'required');
  ok('checkout: the account and release ride along', f.get('client_reference_id') === 'b1' && f.get('metadata[uid]') === 'b1' && f.get('metadata[release]') === 'paid' && f.get('payment_intent_data[metadata][release]') === 'paid');
  ok('checkout: success and cancel come back to the Store', f.get('success_url') === 'http://x/app?bought=paid' && f.get('cancel_url') === 'http://x/app?buycancel=paid');
  ok('checkout: the session expires within an hour', +f.get('expires_at') - Date.now() / 1000 <= 3600 && +f.get('expires_at') - Date.now() / 1000 > 3000);
  ok('checkout: no email or name is sent to Stripe', !/example\.com|buyer/.test(st.body) && !f.has('customer_email')); }
ok('checkout: a free album is not sold', (await call('/v1/store/checkout', { as: 'b1:buyer@example.com', body: { release: 'free1', turnstileToken: 'good-token' } })).s === 409);
ok('checkout: a draft is not sold', (await call('/v1/admin/release', { as: A, body: { id: 'draft', title: 'Draft', artist: 'x', price: 999, checkout: true } })).s === 200 && (await call('/v1/store/checkout', { as: 'b1:buyer@example.com', body: { release: 'draft', turnstileToken: 'good-token' } })).s === 404);
{ let last; for (let i = 0; i < 11; i++) last = await call('/v1/store/checkout', { as: 'rl1:r@example.com', body: { release: 'nope', turnstileToken: 'good-token' } });
  ok('checkout: rate-limited per account', last.s === 429); }
/* the desktop app: a buy ticket opens the buy page in the browser */
{ const t = await call('/v1/store/checkout/ticket', { as: 'b2:desk@example.com', body: { release: 'paid' } });
  ok('desktop: a buy link for the browser', t.s === 200 && /^http:\/\/x\/buy\/[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(t.j.url));
  const pg = await mf.dispatchFetch(t.j.url), html = await pg.text();
  ok('desktop: the buy page shows the album, the price and the Turnstile widget', pg.status === 200 && html.includes('Paid Album') && html.includes('$9.99') && html.includes('challenges.cloudflare.com/turnstile/v0/api.js') && html.includes(SECRET_ENV.TURNSTILE_SITE_KEY) && pg.headers.get('x-frame-options') === 'DENY');
  const ticket = t.j.url.split('/buy/')[1]; sent.length = 0;
  const c = await call('/v1/store/checkout', { body: { release: 'paid', ticket, turnstileToken: 'good-token' } }), f = new URLSearchParams(sent.find(x => x.host === 'api.stripe.com').body);
  ok('desktop: the ticket stands in for sign-in, for its own account', c.s === 200 && f.get('client_reference_id') === 'b2');
  ok('desktop: success and cancel pages on the server', f.get('success_url') === 'http://x/buy/done?release=paid' && f.get('cancel_url') === 'http://x/buy/cancel?release=paid');
  ok('desktop: the ticket only buys its own release', (await call('/v1/store/checkout', { body: { release: 'cheap', ticket, turnstileToken: 'good-token' } })).s === 401);
  ok('desktop: a changed ticket is refused', (await call('/v1/store/checkout', { body: { release: 'paid', ticket: ticket.slice(0, -2) + 'xx', turnstileToken: 'good-token' } })).s === 401);
  ok('desktop: an expired or made-up buy link shows a page that says so', /has expired/.test(await (await mf.dispatchFetch('http://x/buy/abc.def')).text()));
  ok('desktop: the done page', /Payment received/.test(await (await mf.dispatchFetch('http://x/buy/done?release=paid')).text())); }

/* the webhook */
const hook = async (ev, sig) => { const body = JSON.stringify(ev); return call('/v1/stripe/webhook', { body, headers: { 'stripe-signature': sig === undefined ? sign(body) : sig } }); };
const session = (id, uid, extra = {}) => ({ id: 'evt_' + id, type: 'checkout.session.completed', created: Math.floor(Date.now() / 1000), data: { object: { id, object: 'checkout.session', mode: 'payment', payment_status: 'paid', client_reference_id: uid, metadata: { uid, release: 'paid' }, amount_subtotal: 999, amount_total: 999, currency: 'usd', livemode: true, payment_intent: 'pi_' + id, customer_details: { address: { country: 'US', postal_code: '10001' } }, ...extra } } });
ok('webhook: no signature is refused', (await hook(session('cs_a', 'b1'), '')).s === 400);
ok('webhook: a bad signature is refused', (await hook(session('cs_a', 'b1'), sign('something else'))).s === 400);
{ const ev = session('cs_a', 'b1'), body = JSON.stringify(ev); ok('webhook: an old signature is refused', (await call('/v1/stripe/webhook', { body, headers: { 'stripe-signature': sign(body, Math.floor(Date.now() / 1000) - 600) } })).s === 400); }
ok('webhook: nothing minted by refused calls', !(await db.prepare("SELECT 1 FROM tokens WHERE owner = 'b1'").first()));
{ const m0 = (await db.prepare("SELECT minted FROM releases WHERE id = 'paid'").first()).minted, r = await hook(session('cs_a', 'b1'));
  const toks = (await db.prepare("SELECT * FROM tokens WHERE owner = 'b1' AND release = 'paid'").all()).results, sale = await db.prepare("SELECT * FROM sales WHERE stripe_session = 'cs_a'").first();
  ok('webhook: a paid session mints the buyer one numbered copy', r.s === 200 && toks.length === 1 && toks[0].origin === 'purchase' && toks[0].no === m0 + 1);
  ok('webhook: the copy arrives sealed', toks[0].redeemed === null);
  ok('webhook: the sale is recorded with the billing country and ZIP', sale && sale.token === toks[0].id && sale.amount_cents === 999 && sale.currency === 'usd' && sale.country === 'US' && sale.postal === '10001' && sale.stripe_payment === 'pi_cs_a' && sale.livemode === 1 && sale.uid === 'b1' && sale.no === toks[0].no && !sale.note);
  ok('webhook: a mint event with the session', !!(await db.prepare("SELECT 1 FROM events WHERE token = ? AND kind = 'mint' AND detail = 'stripe cs_a'").bind(toks[0].id).first()));
  const again = await hook(session('cs_a', 'b1'));
  ok('webhook: the same event again changes nothing', again.s === 200 && again.j.already === true && (await db.prepare("SELECT COUNT(*) n FROM tokens WHERE owner = 'b1'").first()).n === 1 && (await db.prepare("SELECT COUNT(*) n FROM sales WHERE stripe_session = 'cs_a'").first()).n === 1 && (await db.prepare("SELECT minted FROM releases WHERE id = 'paid'").first()).minted === m0 + 1);
  ok('webhook: an unpaid session mints nothing', (await hook(session('cs_unpaid', 'b9', { payment_status: 'unpaid' }))).j.ignored === 'not paid yet' && !(await db.prepare("SELECT 1 FROM tokens WHERE owner = 'b9'").first()));
  ok('webhook: other events are answered and ignored', (await hook({ id: 'evt_x', type: 'customer.created', data: { object: {} } })).j.ignored === 'customer.created');
  ok('checkout: one copy per account: a buyer who owns it cannot start another checkout', (await call('/v1/store/checkout', { as: 'b1:buyer@example.com', body: { release: 'paid', turnstileToken: 'good-token' } })).s === 409);
  /* opening the copy is what counts */
  ok('redeem: the sale is not counted while sealed', (await call('/v1/admin/sales', { as: A })).j.sales.find(s => s.session === 'cs_a').status === 'sealed');
  const o = await call('/v1/tokens/' + toks[0].id + '/redeem', { as: 'b1:buyer@example.com', body: {} });
  ok('redeem: opening the copy stamps the sale', o.s === 200 && (await db.prepare("SELECT redeemed_at FROM sales WHERE stripe_session = 'cs_a'").first()).redeemed_at === o.j.redeemed); }
/* more sales for the report */
await hook(session('cs_ca', 'b3', { customer_details: { address: { country: 'CA', postal_code: 'M5V 2T6' } } }));
await hook(session('cs_sealed', 'b4'));
await hook(session('cs_test', 'b5', { livemode: false }));
await hook(session('cs_ref', 'b6'));
await call('/v1/tokens/' + (await db.prepare("SELECT id FROM tokens WHERE owner = 'b6'").first()).id + '/redeem', { as: 'b6:x@example.com', body: {} });
await call('/v1/tokens/' + (await db.prepare("SELECT id FROM tokens WHERE owner = 'b3'").first()).id + '/redeem', { as: 'b3:x@example.com', body: {} });
await call('/v1/tokens/' + (await db.prepare("SELECT id FROM tokens WHERE owner = 'b5'").first()).id + '/redeem', { as: 'b5:x@example.com', body: {} });
{ const r = await hook({ id: 'evt_rf', type: 'charge.refunded', created: Math.floor(Date.now() / 1000), data: { object: { id: 'ch_1', object: 'charge', payment_intent: 'pi_cs_ref', amount_refunded: 999, refunded: true } } });
  ok('refund: the sale is marked refunded', r.s === 200 && r.j.refunded === 1 && (await db.prepare("SELECT refunded_at FROM sales WHERE stripe_session = 'cs_ref'").first()).refunded_at > 0);
  ok('refund: the buyer keeps the copy (documented choice)', !!(await db.prepare("SELECT 1 FROM tokens WHERE owner = 'b6' AND release = 'paid'").first())); }
{ await call('/v1/claim', { as: 'b7:x@example.com', body: { release: 'free1' } }); // b7 owns paid already through a card code, then pays as well
  const codes = (await call('/v1/admin/codes', { as: A, body: { release: 'paid', count: 1 } })).j.codes; await call('/v1/redeem', { as: 'b7:x@example.com', body: { code: codes[0] } });
  await hook(session('cs_dup', 'b7')); const d = await db.prepare("SELECT * FROM sales WHERE stripe_session = 'cs_dup'").first();
  ok('webhook: paying for an album already owned records the sale as refund due, and mints nothing new', /already owned/.test(d.note) && (await db.prepare("SELECT COUNT(*) n FROM tokens WHERE owner = 'b7' AND release = 'paid'").first()).n === 1); }
{ const wk = weekOf(Date.now()), list = (await call('/v1/admin/sales?week=' + wk, { as: A })).j, by = Object.fromEntries(list.sales.map(s => [s.session, s.status]));
  ok('sales: this week\'s list with each sale\'s status', by.cs_a === 'counted' && by.cs_ca === 'nonUS' && by.cs_sealed === 'sealed' && by.cs_test === 'test' && by.cs_ref === 'refunded' && by.cs_dup === 'note');
  ok('sales: totals', list.totals.counted === 1 && list.totals.countedGross === 999 && list.totals.refunded === 1 && list.totals.sales === 6 && list.totals.excluded.nonUS === 1);
  ok('sales: filter by release', (await call('/v1/admin/sales?release=cheap', { as: A })).j.sales.length === 0 && (await call('/v1/admin/sales?release=paid', { as: A })).j.sales.length === 6);
  ok('sales: weeks to choose from', list.weeks.length === 26 && list.weeks[0].week === wk);
  const rep = await mf.dispatchFetch('http://x/v1/admin/sales/report?week=' + wk, { headers: { authorization: 'Bearer dev:' + A } }), csv = await rep.text(), L = csv.split('\r\n');
  ok('report: a CSV download', rep.status === 200 && /text\/csv/.test(rep.headers.get('content-type')) && rep.headers.get('content-disposition') === 'attachment; filename="compass-sales-week-' + wk + '.csv"');
  ok('report: one counted sale, five excluded', L.includes('Units counted,1') && L.includes('Sales excluded,5') && L.includes('036000291452,Paid Album,sxteen ways,1,9.99'));
  ok('report: refunded, sealed, non-US, test and refund-due sales are left out of the detail', L.filter(l => /^sale_/.test(l)).length === 1 && L.some(l => /^sale_[^,]+,036000291452,Paid Album,.+,10001,US,9\.99$/.test(l)));
  ok('report: non-admins cannot read sales', (await call('/v1/admin/sales', { as: 'b1:buyer@example.com' })).s === 403 && (await call('/v1/admin/sales/report', { as: 'b1:buyer@example.com' })).s === 403); }
await mf.dispose();

/* ---------- every secret unset: checkout is off and the rest of the Store works as before ---------- */
{ const mf2 = make({}), db2 = await setup(mf2), c2 = caller(mf2); sent.length = 0;
  await c2('/v1/admin/release', { as: A, body: { id: 'paid', title: 'Paid Album', artist: 'x', price: 999, listed: true, checkout: true } });
  await c2('/v1/admin/release', { as: A, body: { id: 'free1', title: 'Free One', artist: 'x', free: true, listed: true } });
  const s = (await c2('/v1/store')).j;
  ok('no secrets: the Store says checkout is off and offers no Buy', s.pay.on === false && s.pay.turnstile === null && s.releases.every(r => r.checkout === false));
  ok('no secrets: checkout is refused cleanly', (await c2('/v1/store/checkout', { as: 'b1:x@example.com', body: { release: 'paid', turnstileToken: 'good-token' } })).s === 503);
  ok('no secrets: no buy links', (await c2('/v1/store/checkout/ticket', { as: 'b1:x@example.com', body: { release: 'paid' } })).s === 503);
  ok('no secrets: the webhook does nothing', (await c2('/v1/stripe/webhook', { body: JSON.stringify(session('cs_z', 'b1')), headers: { 'stripe-signature': sign(JSON.stringify(session('cs_z', 'b1'))) } })).s === 503 && !(await db2.prepare('SELECT 1 FROM tokens').first()));
  ok('no secrets: nothing went to Stripe or Cloudflare', sent.length === 0);
  ok('no secrets: free claims work', (await c2('/v1/claim', { as: 'b1:x@example.com', body: { release: 'free1' } })).s === 200);
  const codes = (await c2('/v1/admin/codes', { as: A, body: { release: 'paid', count: 1 } })).j.codes;
  ok('no secrets: card codes work', (await c2('/v1/redeem', { as: 'b2:x@example.com', body: { code: codes[0] } })).s === 200);
  ok('no secrets: admin grants work', (await c2('/v1/admin/grant', { as: A, body: { uid: 'grantee1', release: 'paid' } })).j.ok === true);
  const ad = (await c2('/v1/admin/releases', { as: A })).j;
  ok('no secrets: the release site lists what is missing', ad.pay.on === false && ad.pay.missing.join() === 'STRIPE_SECRET_KEY,STRIPE_WEBHOOK_SECRET,TURNSTILE_SECRET,TURNSTILE_SITE_KEY');
  ok('no secrets: a release with checkout on is not chart-ready, and says why', ad.releases.find(r => r.id === 'paid').chart.missing.includes('checkout set up on the server'));
  ok('no secrets: the sales page still opens', (await c2('/v1/admin/sales', { as: A })).j.pay.missing.length === 4);
  ok('no secrets: payConfig on its own', payConfig({}).on === false && payConfig(SECRET_ENV).on === true && payConfig({ ...SECRET_ENV, TURNSTILE_SITE_KEY: ' ' }).missing.join() === 'TURNSTILE_SITE_KEY');
  await mf2.dispose(); }

/* ---------- before migration 020: the Store still lists releases ---------- */
{ const mf3 = make({}), db3 = await mf3.getD1Database('DB'), c3 = caller(mf3);
  for (const st of readFileSync(new URL('../schema.sql', import.meta.url), 'utf8').split('-- @@020')[0].replace(/--.*$/gm, '').split(';').map(s => s.trim()).filter(Boolean)) await db3.prepare(st).run();
  await c3('/v1/admin/release', { as: A, body: { id: 'old', title: 'Old', artist: 'x', free: true, listed: true } });
  const s = await c3('/v1/store');
  ok('before 020: the Store works (no checkout)', s.s === 200 && s.j.releases.length === 1 && s.j.releases[0].checkout === false);
  ok('before 020: saving chart codes says to apply the migration', /migration 020/.test((await c3('/v1/admin/release', { as: A, body: { id: 'old', title: 'Old', artist: 'x', free: true, listed: true, upc: '036000291452' } })).j.error));
  ok('before 020: opening a copy still works', (await c3('/v1/claim', { as: 'o1:x@example.com', body: { release: 'old' } })).s === 200 && (await c3('/v1/tokens/' + (await db3.prepare("SELECT id FROM tokens WHERE owner = 'o1'").first()).id + '/redeem', { as: 'o1:x@example.com', body: {} })).s === 200);
  await mf3.dispose(); }

console.log(fails ? fails + ' failed' : 'all passed'); process.exit(fails ? 1 : 0);
