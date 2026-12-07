// The Stream and Tips (src/stream.js, migration 036): Compass Picks, suggested artists, songs, timed comments, tip checkout, the Stripe webhook
// (signature, idempotency, refunds, disputes), the cut for subscribed and not subscribed artists, Connect onboarding and payouts, and the admin routes.
// Stripe is never called: outboundService answers and records what the Worker sent. Run: npm test
import { Miniflare } from 'miniflare';
import { readFileSync } from 'node:fs';
import { createHmac } from 'node:crypto';
import { splitTip, estimateFee, CUT, TIP } from '../src/stream.js';
import { CUT_PCT } from '../src/cloud.js';

let fails = 0; const ok = (name, v, info) => { console.log((v ? 'PASS ' : 'FAIL ') + name + (!v && info !== undefined ? '  ' + JSON.stringify(info).slice(0, 500) : '')); if (!v) fails++; };
const WHSEC = 'whsec_stream_0123456789', sign = (body, t = Math.floor(Date.now() / 1000), sec = WHSEC) => 't=' + t + ',v1=' + createHmac('sha256', sec).update(t + '.' + body).digest('hex');

/* ---------- the math ---------- */
{ const free = splitTip(1000, estimateFee(1000), CUT.free), paid = splitTip(1000, estimateFee(1000), CUT_PCT.label);
  ok('fee estimate: 2.9% + 30 cents', estimateFee(1000) === 59);
  ok('not subscribed: 15% of what is left after the fee', free.fee === 59 && free.after === 941 && free.cut === 141 && free.net === 800 && free.gross === free.fee + free.cut + free.net, free);
  ok('Label: 8% of what is left after the fee', paid.cut === 75 && paid.net === 866 && paid.gross === paid.fee + paid.cut + paid.net, paid);
  ok('the split always adds up to the gross', [100, 101, 333, 999, 50000, 12345].every(g => [0, 8, 15, 33.3].every(p => { const s = splitTip(g, estimateFee(g), p); return s.fee + s.cut + s.net === g && s.net >= 0; })));
  ok('a fee above the gross cannot make the net negative', splitTip(100, 500, 15).net === 0 && splitTip(100, 500, 15).cut === 0);
  ok('a cut over the limit is held at the limit', splitTip(1000, 0, 90).pct === CUT.max); }

/* ---------- the worker ---------- */
const { privateKey } = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
const TOKEN_KEY = JSON.stringify(await crypto.subtle.exportKey('jwk', privateKey));
const sent = []; const S = { fee: 59, feeFails: false, payoutsEnabled: true, transferFails: false }; let n = 0;
const outbound = async req => { const u = new URL(req.url), body = await req.text(); if (u.hostname !== 'api.stripe.com') return new Response('no network in tests', { status: 599 });
  sent.push({ method: req.method, path: u.pathname, search: u.search, auth: req.headers.get('authorization'), idem: req.headers.get('idempotency-key'), body, form: new URLSearchParams(body) });
  n++; const p = u.pathname;
  if (p === '/v1/checkout/sessions') return Response.json({ id: 'cs_test_' + n, url: 'https://checkout.stripe.com/c/pay/cs_test_' + n });
  if (p.startsWith('/v1/payment_intents/')) return S.feeFails ? Response.json({ error: { message: 'down' } }, { status: 500 }) : Response.json({ id: p.split('/').pop(), latest_charge: { id: 'ch_' + p.split('/').pop(), balance_transaction: { fee: S.fee } } });
  if (p === '/v1/accounts') return Response.json({ id: 'acct_artist1' });
  if (p === '/v1/account_links') return Response.json({ url: 'https://connect.stripe.com/setup/e/acct_artist1' });
  if (p.startsWith('/v1/accounts/')) return Response.json({ id: p.split('/').pop(), details_submitted: S.payoutsEnabled, charges_enabled: S.payoutsEnabled, payouts_enabled: S.payoutsEnabled });
  if (p === '/v1/transfers') return S.transferFails ? Response.json({ error: { message: 'insufficient funds' } }, { status: 400 }) : Response.json({ id: 'tr_' + n });
  return new Response('?', { status: 404 }); };
const make = bindings => new Miniflare({ modules: true, modulesRoot: new URL('../../..', import.meta.url).pathname, modulesRules: [{ type: 'ESModule', include: ['**/*.js'] }], scriptPath: new URL('../src/index.js', import.meta.url).pathname, compatibilityDate: '2024-11-01',
  d1Databases: ['DB'], r2Buckets: ['FILES'], outboundService: outbound, bindings: { TOKEN_KEY, DEV_AUTH: '1', FIREBASE_PROJECT: 'compass-b7b11', ADMIN_EMAILS: 'admin@example.com', ...bindings } });
const mf = make({ STRIPE_SECRET_KEY: 'sk_test_abc', STRIPE_WEBHOOK_SECRET: WHSEC }), off = make({}), db = await mf.getD1Database('DB'), db2 = await off.getD1Database('DB');
for (const d of [db, db2]) for (const st of readFileSync(new URL('../schema.sql', import.meta.url), 'utf8').replace(/--.*$/gm, '').split(';').map(s => s.trim()).filter(Boolean)) await d.prepare(st).run();
const caller = w => async (path, { as, body, method, headers, raw } = {}) => { const r = await w.dispatchFetch('http://x' + path, { method: method || (body !== undefined || raw !== undefined ? 'POST' : 'GET'), headers: { ...(as ? { authorization: 'Bearer dev:' + as } : {}), ...(raw === undefined ? { 'content-type': 'application/json' } : {}), ...headers }, body: raw !== undefined ? raw : body !== undefined ? JSON.stringify(body) : undefined });
  const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch (e) { } return { s: r.status, j, t, h: r.headers }; };
const call = caller(mf), callOff = caller(off);
const ADMIN = 'a1:admin@example.com', ART = 'u1:nova@example.com', ART2 = 'u2:ivy@example.com', FAN = 'u3:fan@example.com', FAN2 = 'u4:fan2@example.com', NOH = 'u9:n@example.com';
for (const [u, h] of [[ART, 'nova'], [ART2, 'ivy'], [FAN, 'fan'], [FAN2, 'fanb']]) await call('/v1/me/handle', { as: u, body: { handle: h } });
await db.prepare("UPDATE profiles SET artist_on = 1, artist = 'Nova', verified = 1 WHERE handle = 'nova'").run();
await db.prepare("UPDATE profiles SET artist_on = 1, artist = 'Ivy' WHERE handle = 'ivy'").run();
const uid = h => db.prepare('SELECT uid FROM profiles WHERE handle = ?').bind(h).first().then(r => r.uid);
const song = (t, extra = {}) => JSON.stringify({ key: 'pub/songs/x/' + t + '.mp3', type: 'audio/mpeg', title: t, duration: 200, size: 1000, ...extra });
const now = Date.now(); const P = { s1: 'S1aaaaaaaaaaaaaa', s2: 'S2aaaaaaaaaaaaaa', t1: 'T1aaaaaaaaaaaaaa' };
await db.prepare('INSERT INTO posts (id, uid, text, created, song) VALUES (?, ?, ?, ?, ?)').bind(P.s1, await uid('nova'), 'new song #synth', now - 1000, song('Night Drive')).run();
await db.prepare('INSERT INTO posts (id, uid, text, created, song) VALUES (?, ?, ?, ?, ?)').bind(P.s2, await uid('ivy'), 'another', now - 500, song('Ocean')).run();
await db.prepare('INSERT INTO posts (id, uid, text, created) VALUES (?, ?, ?, ?)').bind(P.t1, await uid('fan'), 'just text', now - 100).run();
await db.prepare("INSERT INTO post_tags (post, tag, uid, at) VALUES (?, 'synth', ?, ?)").bind(P.s1, await uid('nova'), now).run();

/* ---------- Compass Picks ---------- */
ok('picks: empty at first, signed out is fine', (await call('/v1/stream/picks')).j.posts.length === 0);
ok('admin picks: a fan cannot', (await call('/v1/admin/stream/picks', { as: FAN, body: { post: P.s1, note: 'x' } })).s === 403);
ok('admin picks: signed out cannot', (await call('/v1/admin/stream/picks')).s === 401);
{ const r = await call('/v1/admin/stream/picks', { as: ADMIN, body: { post: P.s1, note: 'Late night synths.' } }); ok('admin picks: add with a note', r.s === 200 && r.j.ok, r.j);
  ok('admin picks: a bad id is refused', (await call('/v1/admin/stream/picks', { as: ADMIN, body: { post: 'short', note: '' } })).s === 400);
  ok('admin picks: an unknown post is 404', (await call('/v1/admin/stream/picks', { as: ADMIN, body: { post: 'Zzzzzzzzzzzzzzzz', note: '' } })).s === 404);
  ok('admin picks: a note over 140 characters is refused', (await call('/v1/admin/stream/picks', { as: ADMIN, body: { post: P.s2, note: 'x'.repeat(141) } })).s === 400);
  const g = await call('/v1/stream/picks', { as: FAN }); ok('picks: the pick shows with its note and the song', g.j.posts.length === 1 && g.j.posts[0].id === P.s1 && g.j.posts[0].pick.note === 'Late night synths.' && g.j.posts[0].song.title === 'Night Drive', g.j);
  await call('/v1/admin/stream/picks', { as: ADMIN, body: { post: P.s1, note: 'Edited note' } });
  ok('admin picks: adding again changes the note, no duplicate', (await call('/v1/admin/stream/picks', { as: ADMIN })).j.picks.length === 1 && (await call('/v1/stream/picks')).j.posts[0].pick.note === 'Edited note');
  await call('/v1/admin/stream/picks', { as: ADMIN, body: { post: P.s2, note: 'Second' } });
  await call('/v1/block/ivy', { as: FAN2, method: 'POST' });
  ok('picks: a post by someone you blocked is left out', (await call('/v1/stream/picks', { as: FAN2 })).j.posts.every(p => p.id !== P.s2));
  ok('admin picks: remove', (await call('/v1/admin/stream/picks/' + P.s2, { as: ADMIN, method: 'DELETE' })).j.ok && (await call('/v1/stream/picks')).j.posts.length === 1); }

/* ---------- suggested artists, songs, trending ---------- */
{ await db.prepare("INSERT INTO follows (follower, followee, state, at) VALUES (?, ?, 'ok', ?)").bind(await uid('fanb'), await uid('nova'), now).run();
  await db.prepare("INSERT INTO follows (follower, followee, state, at) VALUES (?, ?, 'ok', ?)").bind(await uid('fan'), await uid('fanb'), now).run();
  const r = await call('/v1/stream/suggested', { as: FAN }); const a = r.j.artists;
  ok('suggested: artists with a seal first, not yourself, not people with no artist profile', a.length === 2 && a[0].handle === 'nova' && a[0].verified === true && a.every(x => x.handle !== 'fan' && x.handle !== 'fanb'), r.j);
  ok('suggested: followed by N people you follow', a[0].mutual === 1 && a[0].followers === 1 && a[1].mutual === 0, a);
  await call('/v1/follow/nova', { as: FAN, method: 'POST' });
  ok('suggested: someone you follow is not suggested again', (await call('/v1/stream/suggested', { as: FAN })).j.artists.every(x => x.handle !== 'nova'));
  ok('suggested: signed out works (no mutual)', (await call('/v1/stream/suggested')).j.artists.length === 2);
  const s = await call('/v1/stream/songs?row=new', { as: FAN }); ok('songs: new lists song posts only', s.j.posts.length === 2 && s.j.posts.every(p => p.song) && s.j.posts[0].id === P.s2, s.j);
  ok('songs: search by title', (await call('/v1/stream/songs?q=night', { as: FAN })).j.posts.map(p => p.id).join() === P.s1);
  ok('songs: search by artist', (await call('/v1/stream/songs?q=ivy')).j.posts.map(p => p.id).join() === P.s2);
  ok('songs: search by tag', (await call('/v1/stream/songs?q=%23synth')).j.posts.map(p => p.id).join() === P.s1);
  ok('songs: a % in the search is not a wildcard', (await call('/v1/stream/songs?q=%25')).j.posts.length === 0);
  ok('songs: row=tag', (await call('/v1/stream/songs?row=tag&tag=synth')).j.posts.length === 1);
  await db.prepare("INSERT INTO post_plays (post, uid, day, at, source) VALUES (?, ?, '2026-01-01', ?, 'feed')").bind(P.s2, 'x1', now).run();
  const t = await call('/v1/stream/trending', { as: FAN }); ok('trending: tags and songs gaining plays today', t.j.tags.some(x => x.tag === 'synth') && t.j.songs.length === 1 && t.j.songs[0].id === P.s2, t.j);
  ok('admin tags: hide a tag', (await call('/v1/admin/stream/tags', { as: ADMIN, body: { tag: '#Synth' } })).j.ok && !(await call('/v1/stream/trending')).j.tags.some(x => x.tag === 'synth') && !(await call('/v1/trending')).j.tags.some(x => x.tag === 'synth'));
  ok('admin tags: show it again', (await call('/v1/admin/stream/tags', { as: ADMIN, body: { tag: 'synth', hidden: false } })).j.ok && (await call('/v1/stream/trending')).j.tags.some(x => x.tag === 'synth'));
  ok('Following and For you still work', (await call('/v1/feed?tab=following', { as: FAN })).s === 200 && (await call('/v1/feed?tab=foryou', { as: FAN })).s === 200); }

/* ---------- timed comments ---------- */
{ const url = '/v1/posts/' + P.s1 + '/tcomments';
  ok('timed: signed out cannot comment', (await call(url, { body: { at: 5, text: 'hi' } })).s === 401);
  let r = await call(url, { as: FAN, body: { at: 72.5, text: '1:12 this drop' } }); const cid = r.j && r.j.comment && r.j.comment.id;
  ok('timed: a comment at a moment', r.s === 200 && r.j.comment.at === 72.5 && r.j.comment.author.handle === 'fan' && r.j.comment.mine === true, r.j);
  ok('timed: refuses empty, long, negative, too late', (await call(url, { as: FAN, body: { at: 5, text: ' ' } })).s === 400 && (await call(url, { as: FAN, body: { at: 5, text: 'x'.repeat(141) } })).s === 400 && (await call(url, { as: FAN, body: { at: -1, text: 'a' } })).s === 400 && (await call(url, { as: FAN, body: { at: 99999, text: 'a' } })).s === 400);
  ok('timed: a text post takes none', (await call('/v1/posts/' + P.t1 + '/tcomments', { as: FAN, body: { at: 1, text: 'a' } })).s === 404);
  await call(url, { as: FAN2, body: { at: 10, text: 'early' } });
  const l = await call(url); ok('timed: listed by moment, public', l.s === 200 && l.j.comments.map(c => c.at).join() === '10,72.5' && l.j.comments.every(c => c.mine === false), l.j);
  ok('timed: the artist is notified', (await call('/v1/notifications', { as: ART })).j.items.filter(i => i.kind === 'tcomment').length === 2);
  ok('timed: a stranger cannot remove it', (await call(url + '/' + cid, { as: FAN2, method: 'DELETE' })).s === 403);
  ok('timed: the post author can', (await call(url + '/' + cid, { as: ART, method: 'DELETE' })).j.ok);
  const adm = await call('/v1/admin/stream/tcomments?q=fanb', { as: ADMIN }); ok('admin: timed comments list, search by handle', adm.j.comments.length === 1 && adm.j.comments[0].text === 'early', adm.j);
  ok('admin: take one down', (await call('/v1/admin/stream/tcomments/' + adm.j.comments[0].id, { as: ADMIN, body: { removed: true } })).j.ok && (await call(url)).j.comments.length === 0);
  ok('admin: put one back', (await call('/v1/admin/stream/tcomments/' + adm.j.comments[0].id, { as: ADMIN, body: { removed: false } })).j.ok && (await call(url)).j.comments.length === 1);
  ok('admin: timed comments need the admin', (await call('/v1/admin/stream/tcomments', { as: FAN })).s === 403); }
{ await db.prepare("INSERT INTO posts (id, uid, text, created, quote_of) VALUES ('Q1aaaaaaaaaaaaaa', ?, 'my take', ?, ?)").bind(await uid('fan'), now, P.s1).run();
  const q = await call('/v1/admin/stream/quotes', { as: ADMIN }); ok('admin: quote posts are listed', q.j.quotes.length === 1 && q.j.quotes[0].quote_of === P.s1, q.j);
  ok('admin: a quote is taken down with the posts route', (await call('/v1/admin/posts/Q1aaaaaaaaaaaaaa', { as: ADMIN, body: { removed: true } })).s === 200); }

/* ---------- tips: checkout ---------- */
const form = () => sent.filter(x => x.path === '/v1/checkout/sessions').at(-1).form;
ok('tips config: on, with the amounts', (await call('/v1/tips/config')).j.on === true && (await call('/v1/tips/config')).j.amounts.join() === TIP.amounts.join());
ok('tips config: off without the Stripe keys', (await callOff('/v1/tips/config')).j.on === false);
ok('tips off: checkout says tips are not available yet, nothing breaks', (await callOff('/v1/tips/checkout', { as: FAN, body: { artist: 'nova', amount: 500 } })).s === 503 && (await callOff('/v1/tips/checkout', { as: FAN, body: { artist: 'nova', amount: 500 } })).j.error.startsWith('Tips are not available yet'));
ok('tips off: the earnings view still answers', (await callOff('/v1/me/tips', { as: ART })).j.on === false);
ok('tips off: the feed still works', (await callOff('/v1/feed?tab=following', { as: FAN })).s === 200);
ok('checkout: signed out is 401', (await call('/v1/tips/checkout', { body: { artist: 'nova', amount: 500 } })).s === 401);
{ const bad = a => call('/v1/tips/checkout', { as: FAN, body: { artist: 'nova', amount: a } });
  ok('checkout: under the minimum, over the maximum, fractions, strings are refused', (await bad(99)).s === 400 && (await bad(50001)).s === 400 && (await bad(5.5)).s === 400 && (await bad('500')).s === 400 && (await bad(-5)).s === 400 && (await bad(undefined)).s === 400);
  ok('checkout: the limits themselves are fine', (await bad(TIP.min)).s === 200 && (await bad(TIP.max)).s === 200);
  ok('checkout: nobody tips themselves', (await call('/v1/tips/checkout', { as: ART, body: { artist: 'nova', amount: 500 } })).s === 400);
  ok('checkout: a profile without an artist page takes no tips', (await call('/v1/tips/checkout', { as: ART, body: { artist: 'fan', amount: 500 } })).s === 404);
  ok('checkout: a long message is refused', (await call('/v1/tips/checkout', { as: FAN, body: { artist: 'nova', amount: 500, message: 'x'.repeat(141) } })).s === 400);
  const r = await call('/v1/tips/checkout', { as: FAN, body: { artist: 'nova', amount: 1000, message: 'Love it', from: 'desktop', fee: 0, cut: 99, net: 1000 } }); const f = form();
  ok('checkout: a Stripe Checkout Session for the exact amount', r.s === 200 && /^https:\/\/checkout\.stripe\.com/.test(r.j.url) && f.get('mode') === 'payment' && f.get('line_items[0][price_data][unit_amount]') === '1000' && f.get('line_items[0][price_data][currency]') === 'usd', f.toString());
  ok('checkout: the payee comes from the server (nova), the payer from the sign-in, metadata on the session and the payment', f.get('metadata[kind]') === 'tip' && f.get('metadata[artist]') === await uid('nova') && f.get('metadata[from]') === await uid('fan') && f.get('payment_intent_data[metadata][artist]') === await uid('nova') && f.get('metadata[message]') === 'Love it');
  ok('checkout: client-sent fee, cut and net never reach Stripe', ![...f.keys()].some(k => /fee|cut|net|application/i.test(k)), f.toString());
  ok('checkout: desktop returns to /tip/done', /\/tip\/done\?to=nova$/.test(f.get('success_url')) && /\/tip\/cancel$/.test(f.get('cancel_url')), f.get('success_url'));
  ok('checkout: sent with the secret key', sent.at(-1).auth === 'Bearer sk_test_abc');
  const rp = await call('/v1/tips/checkout', { as: FAN, body: { post: P.s1, amount: 500 } }); ok('checkout: a tip on a release post pays the post author', rp.s === 200 && form().get('metadata[artist]') === await uid('nova') && form().get('metadata[post]') === P.s1);
  ok('checkout: web returns to the app', /\/app\?tipped=nova$/.test(form().get('success_url')));
  await call('/v1/me/tips/settings', { as: ART2, body: { on: false } });
  ok('checkout: an artist who turned tips off', (await call('/v1/tips/checkout', { as: FAN, body: { artist: 'ivy', amount: 500 } })).s === 409);
  await call('/v1/me/tips/settings', { as: ART2, body: { on: true } });
  ok('admin: pause tips for an account', (await call('/v1/admin/tips/pause', { as: ADMIN, body: { handle: 'ivy', paused: true } })).j.paused === true && (await call('/v1/tips/checkout', { as: FAN, body: { artist: 'ivy', amount: 500 } })).s === 409 && (await call('/v1/admin/tips/paused', { as: ADMIN })).j.profiles[0].handle === 'ivy');
  ok('admin: pausing needs the admin', (await call('/v1/admin/tips/pause', { as: FAN, body: { handle: 'ivy', paused: false } })).s === 403);
  await call('/v1/admin/tips/pause', { as: ADMIN, body: { handle: 'ivy', paused: false } });
  ok('checkout: after resuming it works', (await call('/v1/tips/checkout', { as: FAN, body: { artist: 'ivy', amount: 500 } })).s === 200);
  await call('/v1/block/fanb', { as: ART, method: 'POST' });
  ok('checkout: not across a block', (await call('/v1/tips/checkout', { as: FAN2, body: { artist: 'nova', amount: 500 } })).s === 404); }

/* ---------- the webhook ---------- */
const hook = (obj, type = 'checkout.session.completed', o = {}) => { const body = JSON.stringify({ id: 'evt_' + Math.random(), type, created: Math.floor(Date.now() / 1000), data: { object: obj } }); return call('/v1/stripe/webhook', { raw: body, headers: { 'content-type': 'application/json', 'stripe-signature': o.sig || sign(body) } }); };
const sess = async (id, amount, o = {}) => ({ id, object: 'checkout.session', mode: 'payment', payment_status: 'paid', amount_total: amount, currency: 'usd', livemode: false, payment_intent: 'pi_' + id, client_reference_id: o.from || await uid('fan'), metadata: { kind: 'tip', artist: o.artist || await uid('nova'), from: o.from || await uid('fan'), handle: 'nova', message: 'Love it', ...(o.post ? { post: o.post } : {}) } });
{ const body = JSON.stringify({ type: 'checkout.session.completed', data: { object: await sess('cs_bad', 500) } });
  ok('webhook: a bad signature is 400, nothing recorded', (await hook(await sess('cs_bad', 500), 'checkout.session.completed', { sig: sign(body, undefined, 'whsec_other') })).s === 400 && (await db.prepare('SELECT COUNT(*) n FROM tips').first()).n === 0);
  ok('webhook: a missing signature is 400', (await call('/v1/stripe/webhook', { raw: body })).s === 400);
  ok('webhook: an old signature is refused', (await hook(await sess('cs_old', 500), 'checkout.session.completed', { sig: sign(JSON.stringify({ id: 'x' }), 1000) })).s === 400);
  ok('webhook: an unpaid session records nothing', (await hook({ ...await sess('cs_unpaid', 500), payment_status: 'unpaid' })).j.ignored === 'not paid yet' && (await db.prepare('SELECT COUNT(*) n FROM tips').first()).n === 0);
  ok('webhook: a session for a non-existent artist records nothing', (await hook(await sess('cs_ghost', 500, { artist: 'nobody' }))).j.ignored === 'No such artist');
  ok('webhook: a payment that is not a tip still goes to the sales code', (await hook({ id: 'cs_x', mode: 'payment', payment_status: 'paid', metadata: {} })).j.ignored !== undefined); }
{ S.fee = 59; const r = await hook(await sess('cs_t1', 1000, { post: P.s1 })); const t = await db.prepare("SELECT * FROM tips WHERE stripe_session = 'cs_t1'").first();
  ok('webhook: a paid tip is recorded', r.s === 200 && r.j.tip && t && t.status === 'paid' && t.gross === 1000, r.j);
  ok('webhook: Stripe\'s real fee is read from the charge and not estimated', t.stripe_fee === 59 && t.fee_estimated === 0 && sent.some(x => x.method === 'GET' && x.path === '/v1/payment_intents/pi_cs_t1' && /latest_charge\.balance_transaction/.test(decodeURIComponent(x.search))));
  ok('webhook: not subscribed: 15% of gross minus the fee', t.cut_pct === 15 && t.cut === 141 && t.net === 800 && t.post === P.s1 && t.message === 'Love it', t);
  const again = await hook(await sess('cs_t1', 1000, { post: P.s1 })); ok('webhook: the same event twice changes nothing', again.j.already === true && (await db.prepare("SELECT COUNT(*) n FROM tips WHERE stripe_session = 'cs_t1'").first()).n === 1);
  const mx = await Promise.all([hook(await sess('cs_t2', 700)), hook(await sess('cs_t2', 700))]); ok('webhook: two at once record one tip', (await db.prepare("SELECT COUNT(*) n FROM tips WHERE stripe_session = 'cs_t2'").first()).n === 1 && mx.every(x => x.s === 200));
  ok('webhook: the artist is notified, the amount and message', await (async () => { const i = (await call('/v1/notifications', { as: ART })).j.items.find(x => x.kind === 'tip' && x.tip.gross === 1000); return i && i.who.handle === 'fan' && i.tip.net === 800 && i.tip.message === 'Love it'; })());
  const sentList = await call('/v1/me/tips/sent', { as: FAN }); ok('fan: "You tipped" list', sentList.j.tips.length === 2 && sentList.j.tips.some(x => x.to.handle === 'nova' && x.gross === 1000), sentList.j); }
{ await db.prepare("INSERT INTO cloud_users (uid, bytes, trial_start, plan) VALUES (?, 0, ?, 'artist')").bind(await uid('ivy'), now).run();
  S.feeFails = true; await hook(await sess('cs_t3', 1000, { artist: await uid('ivy') })); const t = await db.prepare("SELECT * FROM tips WHERE stripe_session = 'cs_t3'").first(); S.feeFails = false;
  ok('webhook: Artist plan: 15%; fee estimated (flagged) when Stripe\'s figure cannot be read', t.cut_pct === 15 && t.stripe_fee === 59 && t.fee_estimated === 1 && t.cut === 141 && t.net === 800, t);
  await db.prepare("UPDATE cloud_users SET plan = 'listener' WHERE uid = ?").bind(await uid('ivy')).run(); await hook(await sess('cs_t4', 1000, { artist: await uid('ivy') }));
  ok('cut: a paid storage plan counts as subscribed (Listener 15)', (await db.prepare("SELECT cut_pct FROM tips WHERE stripe_session = 'cs_t4'").first()).cut_pct === 15);
  for (const [pl, pct] of [['producer', 13], ['collective', 10], ['label', 8]]) { await db.prepare('UPDATE cloud_users SET plan = ? WHERE uid = ?').bind(pl, await uid('ivy')).run(); await hook(await sess('cs_p_' + pl, 1000, { artist: await uid('ivy') })); ok('cut: ' + pl + ' ' + pct + '%', (await db.prepare('SELECT cut_pct FROM tips WHERE stripe_session = ?').bind('cs_p_' + pl).first()).cut_pct === pct); }
  await db.prepare("UPDATE cloud_users SET plan = 'artist', plan_until = ? WHERE uid = ?").bind(now - 1000, await uid('ivy')).run(); await hook(await sess('cs_t5', 1000, { artist: await uid('ivy') }));
  ok('cut: a plan that ended is not subscribed (15%)', (await db.prepare("SELECT cut_pct FROM tips WHERE stripe_session = 'cs_t5'").first()).cut_pct === 15);
  await db.prepare("UPDATE cloud_users SET plan = 'trial', plan_until = NULL WHERE uid = ?").bind(await uid('ivy')).run(); await hook(await sess('cs_t6', 1000, { artist: await uid('ivy') }));
  ok('cut: the free trial is not subscribed (15%)', (await db.prepare("SELECT cut_pct FROM tips WHERE stripe_session = 'cs_t6'").first()).cut_pct === 15); }
{ const s0 = await call('/v1/admin/stream/settings', { as: ADMIN }); ok('admin settings: free 15, paid by plan (null)', s0.j.free === 15 && s0.j.paid === null && s0.j.defaults.byTier.label === 8, s0.j);
  ok('admin settings: refuses over the limit and non-numbers', (await call('/v1/admin/stream/settings', { as: ADMIN, body: { free: 99 } })).s === 400 && (await call('/v1/admin/stream/settings', { as: ADMIN, body: { paid: 'a' } })).s === 400 && (await call('/v1/admin/stream/settings', { as: ADMIN, body: { paid: -1 } })).s === 400);
  ok('admin settings: needs the admin', (await call('/v1/admin/stream/settings', { as: FAN, body: { free: 10 } })).s === 403);
  await call('/v1/admin/stream/settings', { as: ADMIN, body: { free: 20, paid: 5 } }); await hook(await sess('cs_t7', 1000)); const t = await db.prepare("SELECT * FROM tips WHERE stripe_session = 'cs_t7'").first();
  ok('admin settings: new tips use the new percentages, old tips keep theirs', t.cut_pct === 20 && (await db.prepare("SELECT cut_pct FROM tips WHERE stripe_session = 'cs_t1'").first()).cut_pct === 15);
  await call('/v1/admin/stream/settings', { as: ADMIN, body: { free: 15, paid: '' } }); ok('admin settings: empty paid goes back to per-plan cuts', (await call('/v1/admin/stream/settings', { as: ADMIN })).j.paid === null); }

/* ---------- earnings, Connect and payouts ---------- */
{ const e0 = await call('/v1/me/tips', { as: ART }); ok('earnings: the exact breakdown per tip, balance, totals', e0.j.connect === 'none' && e0.j.balance.pending === 800 + (await db.prepare("SELECT net FROM tips WHERE stripe_session IN ('cs_t2')").first()).net + (await db.prepare("SELECT net FROM tips WHERE stripe_session = 'cs_t7'").first()).net && e0.j.tips[0].gross > 0 && 'fee' in e0.j.tips[0] && 'cut' in e0.j.tips[0] && 'net' in e0.j.tips[0] && e0.j.tips.every(t => t.payout === 'held'), e0.j);
  ok('earnings: totals add up', e0.j.balance.gross === e0.j.balance.fee + e0.j.balance.cut + e0.j.balance.net, e0.j.balance);
  ok('earnings: the cut shown to the artist (15, not subscribed)', e0.j.cut.pct === 15 && e0.j.cut.subscribed === false);
  ok('earnings: a fan has none', (await call('/v1/me/tips/connect', { as: FAN, body: {} })).s === 403);
  const c = await call('/v1/me/tips/connect', { as: ART, body: { from: 'desktop' } }); const ac = sent.filter(x => x.path === '/v1/account_links').at(-1), ma = sent.filter(x => x.path === '/v1/accounts' && x.method === 'POST').at(-1);
  ok('connect: an Express account is made and the onboarding link returned', c.s === 200 && /connect\.stripe\.com/.test(c.j.url) && ma.form.get('type') === 'express' && ma.form.get('capabilities[transfers][requested]') === 'true' && ac.form.get('account') === 'acct_artist1' && ac.form.get('type') === 'account_onboarding' && /\/tip\/setup$/.test(ac.form.get('return_url')), [c.j, ma.body, ac.body]);
  await call('/v1/me/tips/connect', { as: ART, body: {} }); ok('connect: asking again reuses the same account', sent.filter(x => x.path === '/v1/accounts' && x.method === 'POST').length === 1);
  S.payoutsEnabled = false; ok('connect: not ready yet: pending, nothing sent', (await call('/v1/me/tips?refresh=1', { as: ART })).j.connect === 'pending' && !sent.some(x => x.path === '/v1/transfers'));
  S.payoutsEnabled = true; const e1 = await call('/v1/me/tips?refresh=1', { as: ART }); const tr = sent.filter(x => x.path === '/v1/transfers');
  ok('payout: when Stripe allows, the balance after the cut goes out in one transfer', e1.j.connect === 'ready' && tr.length === 1 && tr[0].form.get('amount') === String(e0.j.balance.pending) && tr[0].form.get('destination') === 'acct_artist1' && !!tr[0].idem && e1.j.balance.pending === 0 && e1.j.tips.every(t => t.payout === 'paid out'), [tr.map(x => x.body), e1.j.balance]);
  ok('payout: paid tips are not sent twice', (await call('/v1/me/tips/payout', { as: ART, body: {} })).j.skipped !== undefined && sent.filter(x => x.path === '/v1/transfers').length === 1);
  ok('payout: it is in the history', (await call('/v1/me/tips', { as: ART })).j.payouts[0].status === 'sent');
  await hook(await sess('cs_t8', 1000)); ok('payout: a new tip pays out at once (account ready, over the minimum)', sent.filter(x => x.path === '/v1/transfers').length === 2 && (await db.prepare("SELECT payout FROM tips WHERE stripe_session = 'cs_t8'").first()).payout !== null);
  await hook(await sess('cs_t9', 200)); ok('payout: under the minimum it waits', sent.filter(x => x.path === '/v1/transfers').length === 2 && (await db.prepare("SELECT payout FROM tips WHERE stripe_session = 'cs_t9'").first()).payout === null); }
/* refunds and disputes */
{ const ch = (pi, extra = {}) => ({ id: 'ch_' + pi, object: 'charge', payment_intent: pi, amount: 1000, amount_refunded: 1000, refunded: true, ...extra });
  const before = await call('/v1/me/tips', { as: ART }); const t8 = await db.prepare("SELECT * FROM tips WHERE stripe_session = 'cs_t8'").first();
  const r = await hook(ch('pi_cs_t8'), 'charge.refunded'); const t = await db.prepare("SELECT * FROM tips WHERE stripe_session = 'cs_t8'").first();
  ok('refund: the tip is marked refunded', r.j.status === 'refunded' && t.status === 'refunded' && t.refunded_at > 0, r.j);
  const after = await call('/v1/me/tips', { as: ART });
  ok('refund after payout: the amount sent is a debt, shown in the balance', after.j.balance.debt === t8.net && after.j.balance.available === 0 && after.j.tips.find(x => x.id === t8.id).payout === 'reversed after payout', after.j.balance);
  ok('refund: it no longer counts in the totals', after.j.balance.gross === before.j.balance.gross - 1000 && after.j.balance.reversed === 1);
  ok('refund: the same event again changes nothing', (await hook(ch('pi_cs_t8'), 'charge.refunded')).s === 200 && (await db.prepare("SELECT refunded_at FROM tips WHERE stripe_session = 'cs_t8'").first()).refunded_at === t.refunded_at);
  await hook(await sess('cs_t10', 300)); const t10 = await db.prepare("SELECT * FROM tips WHERE stripe_session = 'cs_t10'").first();
  const pr = await hook(ch('pi_cs_t10', { amount: 300, amount_refunded: 100, refunded: false }), 'charge.refunded');
  ok('refund: a partial refund leaves the tip alone and says to refund it whole', pr.j.ignored && /partial/.test(pr.j.ignored) && (await db.prepare("SELECT status FROM tips WHERE stripe_session = 'cs_t10'").first()).status === 'paid');
  const e = (await call('/v1/me/tips', { as: ART })).j.balance; const owed = e.pending - e.debt;
  await hook(await sess('cs_t11', 5000)); const tn = sent.filter(x => x.path === '/v1/transfers').at(-1);
  ok('payout: a debt from an earlier refund is taken off the next payout', tn.form.get('amount') === String((await db.prepare("SELECT net FROM tips WHERE stripe_session = 'cs_t11'").first()).net + e.pending - t8.net) && (await db.prepare("SELECT debt_payout FROM tips WHERE stripe_session = 'cs_t8'").first()).debt_payout !== null, tn.body);
  const d = await hook(ch('pi_cs_t11', { amount: 5000, amount_refunded: 0, refunded: false, id: 'dp_1' }), 'charge.dispute.created');
  ok('dispute: the tip is marked disputed', d.j.status === 'disputed' && (await db.prepare("SELECT status FROM tips WHERE stripe_session = 'cs_t11'").first()).status === 'disputed');
  const w = await hook({ payment_intent: 'pi_cs_t11', status: 'won' }, 'charge.dispute.closed'); ok('dispute won: the tip counts again', w.j.status === 'paid' && (await db.prepare("SELECT status FROM tips WHERE stripe_session = 'cs_t11'").first()).status === 'paid');
  ok('refund of a payment that is not a tip is not a tip event', (await hook(ch('pi_unknown'), 'charge.refunded')).s === 200); }
{ S.transferFails = true; S.payoutsEnabled = true; await hook(await sess('cs_t12', 2000));
  const t = await db.prepare("SELECT payout FROM tips WHERE stripe_session = 'cs_t12'").first(); const po = await db.prepare("SELECT * FROM tip_payouts ORDER BY created DESC LIMIT 1").first(); S.transferFails = false;
  ok('payout: a transfer Stripe refuses leaves the tip held and records the error', t.payout === null && po.status === 'failed' && /insufficient/.test(po.error), po);
  const r = await call('/v1/me/tips/payout', { as: ART, body: {} }); ok('payout: "Pay out now" sends the held balance', r.j.sent === true && (await db.prepare("SELECT payout FROM tips WHERE stripe_session = 'cs_t12'").first()).payout !== null, r.j); }
{ ok('tips: the artist can turn tips off in settings', (await call('/v1/me/tips/settings', { as: ART, body: { on: false } })).j.accepting === false && (await call('/v1/me/tips', { as: ART })).j.accepting === false);
  await call('/v1/me/tips/settings', { as: ART, body: { on: true } }); }

/* ---------- the admin ledger ---------- */
{ ok('admin tips: needs the admin', (await call('/v1/admin/tips', { as: FAN })).s === 403 && (await call('/v1/admin/tips')).s === 401);
  const all = await call('/v1/admin/tips', { as: ADMIN }); ok('admin tips: the ledger with totals', all.s === 200 && all.j.tips.length >= 8 && all.j.totals.paid >= 6 && all.j.totals.refunded === 1 && all.j.cuts.free === 15 && 'feeEstimated' in all.j.tips[0], all.j.totals);
  ok('admin tips: search by artist', (await call('/v1/admin/tips?q=@ivy', { as: ADMIN })).j.tips.every(t => t.artist === 'ivy') && (await call('/v1/admin/tips?q=nova', { as: ADMIN })).j.tips.every(t => t.artist === 'nova'));
  ok('admin tips: by refund status', (await call('/v1/admin/tips?status=refunded', { as: ADMIN })).j.tips.length === 1 && (await call('/v1/admin/tips?status=refunded', { as: ADMIN })).j.tips[0].status === 'refunded');
  ok('admin tips: paging', (await call('/v1/admin/tips?limit=2', { as: ADMIN })).j.next > 0);
  const au = await call('/v1/admin/audit', { as: ADMIN }); ok('admin: changes are in the audit log', JSON.stringify(au.j).includes('stream.pick') && JSON.stringify(au.j).includes('tips.pause')); }
{ const pg = await call('/admin'); ok('admin page has The Stream page', pg.s === 200 && /data-page="stream"/.test(pg.t) && /The Stream/.test(pg.t) && /id="cm-rows"/.test(pg.t)); }

await mf.dispose(); await off.dispose();
console.log(fails ? '\n' + fails + ' FAILED' : '\nstream: all passed'); process.exit(fails ? 1 : 0);
