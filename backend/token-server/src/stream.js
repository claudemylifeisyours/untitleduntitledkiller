// The Stream (replaces the Social tab) and Tips. src/posts.js keeps posts, likes, replies and the ranked For you feed (src/rank.js), src/feed2.js reposts, quotes
// and hashtags; this file adds what The Stream has on top. Migration 036.
//   GET    /v1/stream/picks?cursor=            Compass Picks: { posts: [post + pick: { note, at }], next }                      (optional sign-in)
//   GET    /v1/stream/suggested                Suggested artists: { artists: [{ handle, name, avatar, verified, founder, followers, mutual, last_song }] }
//   GET    /v1/stream/songs?row=new|trending|picks|tag&tag=&q=&cursor=   The Stream tab (songs only): { posts: [song posts], next }. q searches title, artist and tag.
//   GET    /v1/stream/trending                 { tags: [{ tag, people, posts }], songs: [post] }: tags and songs gaining plays and reposts today
//   GET    /v1/posts/:id/tcomments             timed comments of a song post: { comments: [{ id, at (seconds), text, author, created, mine }] }
//   POST   /v1/posts/:id/tcomments {at, text}  comment at a moment of the song (text up to 140 characters)
//   DELETE /v1/posts/:id/tcomments/:cid        the commenter, the post's author or an admin
// Tips (docs: Stripe Checkout for the payment, Stripe Connect Express for the payout; same keys and webhook as src/charts.js):
//   GET    /v1/tips/config                     { on, amounts: [cents], min, max }      on = Stripe keys are set
//   POST   /v1/tips/checkout {artist | post, amount (cents), message?, from?}  -> { url, id }: a Stripe Checkout Session. The amount is checked here
//                                                 (whole US cents, min to max); nothing the client says about fees, cuts or the payee is trusted.
//   GET    /v1/me/tips?refresh=1               the artist's earnings: Connect status, balance, totals, every tip with its exact split, payouts
//   POST   /v1/me/tips/connect                 -> { url }: the Stripe onboarding link ("Get paid")
//   POST   /v1/me/tips/settings {on}           accept tips or not
//   POST   /v1/me/tips/payout                  pay out the balance now (it also happens when Stripe allows)
//   GET    /v1/me/tips/sent                    tips you sent: { tips: [{ id, to, post, gross, created, status }] }
//   GET    /tip/done, /tip/cancel              pages for the desktop app's browser checkout
// The Stripe webhook (POST /v1/stripe/webhook, src/charts.js) hands tip events to tipsWebhook() here: paid, refunded, disputed.
// Admin (src/panel-api.js calls streamAdmin after its admin check): /v1/admin/stream/picks, /settings, /tcomments, /tags, /quotes and /v1/admin/tips.
import { hit, slowDown, readObj } from './limits.js';
import { COLS, NOBLOCK, SEEN, PAGE, postsOut, visible, idOk } from './posts.js';
import { mutesOn, notMuted, getProfile, getProfileByHandle, isBlocked, isFounder } from './profiles.js';
import { tierOf, CUT_PCT } from './cloud.js';
import { stripeCall, jparse } from './charts.js';
import { trending } from './feed2.js';

export const TIP = Object.freeze({ amounts: [300, 500, 1000, 2500, 5000], min: 100, max: 50000, msg: 140, minPayout: 500 });
export const CUT = Object.freeze({ free: CUT_PCT.lapsed, max: 50 }); // percent of a tip after Stripe's fee; free = no plan or lapsed. Paid tiers use CUT_PCT (cloud.js) unless the admin panel sets one flat 'paid' percentage.
export const TC = Object.freeze({ text: 140, maxPer: 300, perHour: 40, maxAt: 6 * 3600 });
const rid = (n = 12) => [...crypto.getRandomValues(new Uint8Array(n))].map(b => b.toString(16).padStart(2, '0')).join('');
const pic = k => k ? '/v1/' + k : null;
const usd = c => '$' + (Math.round(+c || 0) / 100).toFixed(2);

export const tipsOn = env => !!(String((env && env.STRIPE_SECRET_KEY) || '').trim() && String((env && env.STRIPE_WEBHOOK_SECRET) || '').trim());

/* ---------- the money ---------- */
/** One tip's split, in whole cents. Stripe's fee comes out of the gross first; Compass's cut is a percentage of what is left; the artist gets the rest. */
export function splitTip(gross, fee, pct) {
  gross = Math.max(0, Math.round(+gross || 0)); fee = Math.min(gross, Math.max(0, Math.round(+fee || 0))); pct = Math.min(CUT.max, Math.max(0, +pct || 0));
  const after = gross - fee, cut = Math.round(after * pct / 100);
  return { gross, fee, after, pct, cut, net: after - cut };
}
/** Stripe's usual US card fee, used only when Stripe's own figure cannot be read: 2.9% + 30 cents. */
export const estimateFee = gross => Math.round(gross * 0.029 + 30);
export async function cutSettings(env) {
  const out = { free: CUT.free, paid: null }; /* paid null = by tier (CUT_PCT); a number = the admin panel's flat override for every paid tier */
  try { for (const r of (await env.DB.prepare("SELECT key, value FROM settings WHERE key IN ('tip_cut_free', 'tip_cut_paid')").all()).results) { const v = parseFloat(r.value); if (Number.isFinite(v) && v >= 0 && v <= CUT.max) out[r.key === 'tip_cut_free' ? 'free' : 'paid'] = v; } } catch (e) { }
  return out;
}
/** Artist plan or any paid storage plan (cloud_users.plan, not trial, not ended) = subscribed. */
export async function isSubscribed(env, uid) {
  let row = null; try { row = await env.DB.prepare('SELECT plan, plan_until FROM cloud_users WHERE uid = ?').bind(uid).first(); } catch (e) { }
  return !!row && tierOf(row) !== 'free';
}
export async function cutFor(env, uid) {
  const s = await cutSettings(env); let row = null; try { row = await env.DB.prepare('SELECT plan, plan_until FROM cloud_users WHERE uid = ?').bind(uid).first(); } catch (e) { }
  const tier = row ? tierOf(row) : 'free', sub = tier !== 'free';
  return { pct: sub ? (s.paid != null ? s.paid : CUT_PCT[tier] != null ? CUT_PCT[tier] : CUT_PCT.lapsed) : s.free, subscribed: sub, tier };
}

/* ---------- Stripe reads ---------- */
async function stripeGet(env, path) {
  const r = await fetch('https://api.stripe.com/v1/' + path, { headers: { authorization: 'Bearer ' + env.STRIPE_SECRET_KEY } });
  const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error((j.error && j.error.message) || 'Stripe said ' + r.status); return j;
}
async function feeOf(env, pi, gross) { // the fee Stripe really took, from the charge's balance transaction
  try { const j = await stripeGet(env, 'payment_intents/' + encodeURIComponent(pi) + '?expand[]=latest_charge.balance_transaction'), bt = j.latest_charge && j.latest_charge.balance_transaction;
    if (bt && Number.isInteger(bt.fee)) return { fee: bt.fee, estimated: false, charge: j.latest_charge.id }; } catch (e) { }
  return { fee: estimateFee(gross), estimated: true };
}

/* ---------- tip checkout ---------- */
export function tipForm({ artist, uid, post, amount, message, origin, from, handle }) {
  const f = new URLSearchParams();
  f.set('mode', 'payment'); f.set('line_items[0][quantity]', '1'); f.set('line_items[0][price_data][currency]', 'usd'); f.set('line_items[0][price_data][unit_amount]', String(amount));
  f.set('line_items[0][price_data][product_data][name]', ('Tip for ' + (artist.artist || artist.name || '@' + handle)).slice(0, 250));
  f.set('line_items[0][price_data][product_data][description]', 'A tip through Compass Music Player');
  f.set('client_reference_id', uid);
  for (const pre of ['metadata', 'payment_intent_data[metadata]']) { f.set(pre + '[kind]', 'tip'); f.set(pre + '[artist]', artist.uid); f.set(pre + '[from]', uid); f.set(pre + '[handle]', handle); if (post) f.set(pre + '[post]', post); if (message) f.set(pre + '[message]', message); }
  const back = from === 'desktop' ? origin + '/tip/' : origin + '/app?';
  f.set('success_url', from === 'desktop' ? back + 'done?to=' + encodeURIComponent(handle) : back + 'tipped=' + encodeURIComponent(handle));
  f.set('cancel_url', from === 'desktop' ? back + 'cancel' : back + 'tipcancel=1');
  f.set('expires_at', String(Math.floor(Date.now() / 1000) + 3600));
  return f;
}
async function tipCheckout(req, env, x, u) {
  const { json, fail } = x;
  if (!tipsOn(env)) return fail(503, 'Tips are not available yet. You have not been charged.');
  if (await hit(env, u.uid + ':tipco', 20, 3600e3) || await hit(env, 'ip:' + (req.headers.get('cf-connecting-ip') || 'noip') + ':tipco', 60, 3600e3)) return slowDown(json, 3600);
  const b = await readObj(req), amount = b.amount;
  if (!Number.isInteger(amount) || amount < TIP.min || amount > TIP.max) return fail(400, 'Choose an amount from ' + usd(TIP.min) + ' to ' + usd(TIP.max) + '.');
  let message = typeof b.message === 'string' ? b.message.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim() : ''; if (message.length > TIP.msg) return fail(400, 'A message can have up to ' + TIP.msg + ' characters.');
  let artist = null, post = null;
  if (b.post != null) { if (!idOk(String(b.post))) return fail(400, 'No such post'); const r = await visible(env, u.uid, String(b.post)); if (!r) return fail(404, 'No such post'); post = r.id; artist = await getProfile(env, r.uid); }
  else if (typeof b.artist === 'string') artist = await getProfileByHandle(env, b.artist);
  if (!artist || !artist.handle || !artist.artist_on) return fail(404, 'This profile does not take tips.');
  if (artist.uid === u.uid) return fail(400, 'You cannot tip yourself.');
  if (await isBlocked(env, u.uid, artist.uid)) return fail(404, 'This profile does not take tips.');
  if (artist.tips_paused || artist.tips_on === 0) return fail(409, 'This artist is not taking tips right now.');
  let s; try { s = await stripeCall(env, 'checkout/sessions', tipForm({ artist, uid: u.uid, post, amount, message, origin: new URL(req.url).origin, from: b.from === 'desktop' ? 'desktop' : 'web', handle: artist.handle })); }
  catch (e) { return fail(502, "Couldn't start checkout: " + e.message); }
  return json({ url: s.url, id: s.id });
}

/* ---------- the webhook: paid, refunded, disputed ---------- */
export async function tipPaid(env, s, at) {
  const md = s.metadata || {}, have = await env.DB.prepare('SELECT * FROM tips WHERE stripe_session = ?').bind(s.id).first(); if (have) return { tip: have, already: true };
  const artist = String(md.artist || ''), from = String(md.from || ''), gross = Math.round(+s.amount_total || 0), pi = typeof s.payment_intent === 'string' ? s.payment_intent : (s.payment_intent && s.payment_intent.id) || null;
  if (!artist || !from || gross <= 0 || (s.client_reference_id && s.client_reference_id !== from) || String(s.currency || 'usd').toLowerCase() !== 'usd') return { error: 'This payment is not a Compass tip' };
  if (!(await getProfile(env, artist))) return { error: 'No such artist' };
  const fee = pi ? await feeOf(env, pi, gross) : { fee: estimateFee(gross), estimated: true }, c = await cutFor(env, artist), sp = splitTip(gross, fee.fee, c.pct);
  const post = idOk(String(md.post || '')) ? String(md.post) : null, msg = String(md.message || '').slice(0, TIP.msg), id = 'tip_' + rid(10);
  await env.DB.prepare("INSERT INTO tips (id, artist, tipper, post, message, gross, stripe_fee, fee_estimated, cut_pct, cut, net, currency, status, stripe_session, stripe_payment, livemode, created) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'usd', 'paid', ?, ?, ?, ?) ON CONFLICT(stripe_session) DO NOTHING")
    .bind(id, artist, from, post, msg, sp.gross, sp.fee, fee.estimated ? 1 : 0, sp.pct, sp.cut, sp.net, s.id, pi, s.livemode ? 1 : 0, at || Date.now()).run();
  const tip = await env.DB.prepare('SELECT * FROM tips WHERE stripe_session = ?').bind(s.id).first();
  return { tip, already: tip && tip.id !== id };
}
async function markReversed(env, pi, status, at) {
  const rows = (await env.DB.prepare("SELECT id FROM tips WHERE stripe_payment = ? AND status = 'paid'").bind(pi).all()).results; if (!rows.length) return 0;
  const r = await env.DB.prepare("UPDATE tips SET status = ?, refunded_at = COALESCE(refunded_at, ?) WHERE stripe_payment = ? AND status = 'paid'").bind(status, at, pi).run(); return r.meta.changes;
}
/** Called by the Stripe webhook route after the signature check. Returns a Response for tip events, null for anything else. */
export async function tipsWebhook(env, ev, x) {
  try { return await tipsEvent(env, ev, x); } catch (e) { if (/no such (table|column)/i.test(String(e && e.message))) return null; throw e; } // before migration 036 the sales code handles everything
}
async function tipsEvent(env, ev, { json }) {
  const o = (ev.data && ev.data.object) || {}, at = ev.created ? ev.created * 1000 : Date.now(), pi = typeof o.payment_intent === 'string' ? o.payment_intent : o.payment_intent && o.payment_intent.id;
  if ((ev.type === 'checkout.session.completed' || ev.type === 'checkout.session.async_payment_succeeded') && o.metadata && o.metadata.kind === 'tip') {
    if (o.mode !== 'payment' || o.payment_status !== 'paid') return json({ ok: true, ignored: 'not paid yet' });
    const r = await tipPaid(env, o, at); if (r.error) return json({ ok: true, ignored: r.error });
    if (!r.already) await payoutIfReady(env, r.tip.artist).catch(() => { });
    return json({ ok: true, tip: r.tip && r.tip.id, already: r.already });
  }
  if (ev.type === 'charge.refunded' && pi) { if (!(o.refunded === true || (o.amount_refunded > 0 && o.amount_refunded >= o.amount))) { const n = await env.DB.prepare('SELECT 1 FROM tips WHERE stripe_payment = ?').bind(pi).first(); return n ? json({ ok: true, ignored: 'partial refund: refund the whole tip in Stripe to reverse it' }) : null; } const n = await markReversed(env, pi, 'refunded', at); return n ? json({ ok: true, tips: n, status: 'refunded' }) : null; }
  if (ev.type === 'charge.dispute.created' && pi) { const n = await markReversed(env, pi, 'disputed', at); return n ? json({ ok: true, tips: n, status: 'disputed' }) : null; }
  if (ev.type === 'charge.dispute.closed' && pi && o.status === 'won') { const r = await env.DB.prepare("UPDATE tips SET status = 'paid', refunded_at = NULL WHERE stripe_payment = ? AND status = 'disputed'").bind(pi).run(); return r.meta.changes ? json({ ok: true, tips: r.meta.changes, status: 'paid' }) : null; }
  return null;
}
/** Does a refund-or-dispute ledger event also need to reach the sales table? The charts code does that itself; tips only touch tips rows. */

/* ---------- balance and payouts ---------- */
export async function balanceOf(env, uid) {
  const r = await env.DB.prepare(`SELECT
    COALESCE(SUM(CASE WHEN status = 'paid' AND payout IS NULL THEN net END), 0) pending,
    COALESCE(SUM(CASE WHEN status != 'paid' AND payout IS NOT NULL AND debt_payout IS NULL THEN net END), 0) debt,
    COALESCE(SUM(CASE WHEN status = 'paid' THEN gross END), 0) gross, COALESCE(SUM(CASE WHEN status = 'paid' THEN stripe_fee END), 0) fee, COALESCE(SUM(CASE WHEN status = 'paid' THEN cut END), 0) cut, COALESCE(SUM(CASE WHEN status = 'paid' THEN net END), 0) net,
    COALESCE(SUM(CASE WHEN status = 'paid' AND payout IS NOT NULL THEN net END), 0) paidOut, COUNT(CASE WHEN status = 'paid' THEN 1 END) n, COUNT(CASE WHEN status != 'paid' THEN 1 END) reversed
    FROM tips WHERE artist = ?`).bind(uid).first();
  return { pending: r.pending, debt: r.debt, available: Math.max(0, r.pending - r.debt), gross: r.gross, fee: r.fee, cut: r.cut, net: r.net, paidOut: r.paidOut, count: r.n, reversed: r.reversed, minPayout: TIP.minPayout };
}
async function refreshAccount(env, uid) {
  const row = await env.DB.prepare('SELECT * FROM tip_accounts WHERE uid = ?').bind(uid).first(); if (!row) return null;
  try { const a = await stripeGet(env, 'accounts/' + encodeURIComponent(row.stripe_account));
    await env.DB.prepare('UPDATE tip_accounts SET details_submitted = ?, charges_enabled = ?, payouts_enabled = ?, updated = ? WHERE uid = ?').bind(a.details_submitted ? 1 : 0, a.charges_enabled ? 1 : 0, a.payouts_enabled ? 1 : 0, Date.now(), uid).run();
  } catch (e) { }
  return env.DB.prepare('SELECT * FROM tip_accounts WHERE uid = ?').bind(uid).first();
}
/** Sends the artist's balance (after the cut, and after anything refunded that was already sent) as one Stripe transfer, when their account can receive it. */
export async function payout(env, uid, { refresh = false } = {}) {
  if (!tipsOn(env)) return { skipped: 'Tips are not set up' };
  let acct = await env.DB.prepare('SELECT * FROM tip_accounts WHERE uid = ?').bind(uid).first(); if (!acct) return { skipped: 'No payout account yet' };
  if (refresh || !acct.payouts_enabled) acct = await refreshAccount(env, uid);
  if (!acct || !acct.payouts_enabled) return { skipped: 'Stripe has not finished setting up the payout account' };
  const pend = (await env.DB.prepare("SELECT id, net FROM tips WHERE artist = ? AND status = 'paid' AND payout IS NULL ORDER BY created LIMIT 100").bind(uid).all()).results;
  const debts = (await env.DB.prepare("SELECT id, net FROM tips WHERE artist = ? AND status != 'paid' AND payout IS NOT NULL AND debt_payout IS NULL ORDER BY created LIMIT 100").bind(uid).all()).results;
  const amount = pend.reduce((a, t) => a + t.net, 0) - debts.reduce((a, t) => a + t.net, 0);
  if (amount < TIP.minPayout) return { skipped: 'The balance is under ' + usd(TIP.minPayout), amount };
  const id = 'po_' + rid(10), now = Date.now(), ids = JSON.stringify(pend.map(t => t.id)), dids = JSON.stringify(debts.map(t => t.id));
  // claim the tips first (only rows nobody else claimed), then call Stripe: two payouts at once can never send the same tip twice
  await env.DB.prepare("INSERT INTO tip_payouts (id, artist, amount, status, created) VALUES (?, ?, ?, 'sending', ?)").bind(id, uid, amount, now).run();
  const c = await env.DB.prepare("UPDATE tips SET payout = ?1 WHERE artist = ?2 AND status = 'paid' AND payout IS NULL AND id IN (SELECT value FROM json_each(?3))").bind(id, uid, ids).run();
  await env.DB.prepare("UPDATE tips SET debt_payout = ?1 WHERE artist = ?2 AND status != 'paid' AND payout IS NOT NULL AND debt_payout IS NULL AND id IN (SELECT value FROM json_each(?3))").bind(id, uid, dids).run();
  if (c.meta.changes !== pend.length) { await release(env, id, 'Another payout was running'); return { skipped: 'Another payout is running' }; }
  const f = new URLSearchParams({ amount: String(amount), currency: 'usd', destination: acct.stripe_account, transfer_group: 'tips_' + uid, 'metadata[payout]': id, 'metadata[artist]': uid, description: 'Compass Music Player tips' });
  try { const t = await stripeCall(env, 'transfers', f, id);
    await env.DB.prepare("UPDATE tip_payouts SET status = 'sent', stripe_transfer = ? WHERE id = ?").bind(t.id, id).run(); return { sent: true, id, amount, transfer: t.id };
  } catch (e) { await release(env, id, e.message); return { failed: e.message }; }
}
async function release(env, id, why) { // the transfer did not go out: the tips are held again
  await env.DB.batch([env.DB.prepare('UPDATE tips SET payout = NULL WHERE payout = ?').bind(id), env.DB.prepare('UPDATE tips SET debt_payout = NULL WHERE debt_payout = ?').bind(id), env.DB.prepare("UPDATE tip_payouts SET status = 'failed', error = ? WHERE id = ?").bind(String(why).slice(0, 300), id)]);
}
export async function payoutIfReady(env, uid) { const a = await env.DB.prepare('SELECT payouts_enabled FROM tip_accounts WHERE uid = ?').bind(uid).first(); return a && a.payouts_enabled ? payout(env, uid) : null; }

/* ---------- Connect onboarding ---------- */
async function connectLink(req, env, x, u) {
  const { json, fail } = x; if (!tipsOn(env)) return fail(503, 'Tips are not available yet.');
  const me = await getProfile(env, u.uid); if (!me || !me.handle || !me.artist_on) return fail(403, 'Tips are for artist profiles.');
  if (await hit(env, u.uid + ':tipconnect', 10, 3600e3)) return slowDown(json, 3600);
  let acct = await env.DB.prepare('SELECT * FROM tip_accounts WHERE uid = ?').bind(u.uid).first();
  try {
    if (!acct) { const a = await stripeCall(env, 'accounts', new URLSearchParams({ type: 'express', 'capabilities[transfers][requested]': 'true', 'metadata[uid]': u.uid, 'metadata[handle]': me.handle, business_type: 'individual' }), 'acct_' + u.uid);
      await env.DB.prepare('INSERT OR IGNORE INTO tip_accounts (uid, stripe_account, created, updated) VALUES (?, ?, ?, ?)').bind(u.uid, a.id, Date.now(), Date.now()).run(); acct = await env.DB.prepare('SELECT * FROM tip_accounts WHERE uid = ?').bind(u.uid).first(); }
    const origin = new URL(req.url).origin, b = await readObj(req), desktop = b.from === 'desktop';
    const l = await stripeCall(env, 'account_links', new URLSearchParams({ account: acct.stripe_account, type: 'account_onboarding', refresh_url: origin + (desktop ? '/tip/refresh' : '/app?tipsetup=refresh'), return_url: origin + (desktop ? '/tip/setup' : '/app?tipsetup=done') }));
    return json({ url: l.url });
  } catch (e) { return fail(502, "Couldn't open Stripe: " + e.message); }
}

/* ---------- the artist's earnings ---------- */
const tipOut = (t, w) => ({ id: t.id, from: w ? { handle: w.handle, name: w.name || '' } : null, post: t.post, message: t.message, gross: t.gross, fee: t.stripe_fee, feeEstimated: !!t.fee_estimated, cutPct: t.cut_pct, cut: t.cut, net: t.net, status: t.status,
  payout: t.status !== 'paid' ? (t.payout ? 'reversed after payout' : 'reversed') : t.payout ? 'paid out' : 'held', created: t.created });
async function myTips(req, env, x, u) {
  const { json } = x, q = new URL(req.url).searchParams, me = await getProfile(env, u.uid); let acct = await env.DB.prepare('SELECT * FROM tip_accounts WHERE uid = ?').bind(u.uid).first();
  if (acct && q.get('refresh') === '1' && tipsOn(env)) { acct = await refreshAccount(env, u.uid); await payout(env, u.uid).catch(() => { }); }
  const c = await cutFor(env, u.uid), bal = await balanceOf(env, u.uid);
  const rows = (await env.DB.prepare("SELECT t.*, w.handle, w.name FROM tips t LEFT JOIN profiles w ON w.uid = t.tipper WHERE t.artist = ? ORDER BY t.created DESC LIMIT 100").bind(u.uid).all()).results;
  const pays = (await env.DB.prepare('SELECT id, amount, status, created FROM tip_payouts WHERE artist = ? ORDER BY created DESC LIMIT 20').bind(u.uid).all()).results;
  return json({ on: tipsOn(env), artist: !!(me && me.artist_on), accepting: !(me && (me.tips_on === 0)), paused: !!(me && me.tips_paused),
    connect: !acct ? 'none' : acct.payouts_enabled ? 'ready' : 'pending', cut: { pct: c.pct, subscribed: c.subscribed, ...(await cutSettings(env)) }, balance: bal, tips: rows.map(t => tipOut(t, t)), payouts: pays });
}

/* ---------- Suggested artists, Compass Picks, Trending ---------- */
async function suggested(env, viewer) {
  const mut = !!viewer && await mutesOn(env), now = Date.now();
  const rows = (await env.DB.prepare(`SELECT p.uid, p.handle, p.name, p.avatar, p.verified, p.artist,
      (SELECT COUNT(*) FROM follows f WHERE f.followee = p.uid AND f.state = 'ok') followers,
      (SELECT COUNT(*) FROM follows f WHERE f.followee = p.uid AND f.state = 'ok' AND f.follower IN (SELECT followee FROM follows WHERE follower = ?1 AND state = 'ok')) mutual,
      (SELECT MAX(z.created) FROM posts z WHERE z.uid = p.uid AND z.song IS NOT NULL) last_song
    FROM profiles p WHERE p.artist_on = 1 AND p.handle IS NOT NULL AND p.private = 0 AND p.uid != ?1
      AND NOT EXISTS (SELECT 1 FROM follows f WHERE f.follower = ?1 AND f.followee = p.uid)
      AND NOT EXISTS (SELECT 1 FROM blocks b WHERE (b.uid = ?1 AND b.blocked = p.uid) OR (b.uid = p.uid AND b.blocked = ?1)) AND ${notMuted(mut, 'p.uid')}
    ORDER BY (p.verified * 5 + mutual * 3 + MIN(followers, 50) * 0.2 + CASE WHEN last_song > ?2 THEN 2 ELSE 0 END) DESC, p.handle LIMIT 8`).bind(viewer || '', now - 30 * 864e5).all()).results;
  return rows.map(r => ({ handle: r.handle, name: r.artist || r.name || '', avatar: pic(r.avatar), verified: !!r.verified, founder: isFounder(r.handle), followers: r.followers, mutual: viewer ? r.mutual : 0, last_song: r.last_song || null }));
}
async function picks(env, viewer, cursor) {
  const cur = Math.min(+cursor || Number.MAX_SAFE_INTEGER, Number.MAX_SAFE_INTEGER);
  const rows = (await env.DB.prepare(`SELECT ${COLS}, k.note k_note, k.at k_at FROM stream_picks k JOIN posts x ON x.id = k.post JOIN profiles p ON p.uid = x.uid AND p.handle IS NOT NULL
    WHERE k.at < ?2 AND ${NOBLOCK} AND ${SEEN} ORDER BY k.at DESC LIMIT ?3`).bind(viewer || '', cur, PAGE + 1).all()).results;
  const more = rows.length > PAGE, list = rows.slice(0, PAGE), out = await postsOut(env, list, viewer);
  out.forEach((o, i) => { o.pick = { note: list[i].k_note, at: list[i].k_at }; });
  return { posts: out, next: more ? String(list[list.length - 1].k_at) : null };
}
export async function trendingStream(env, viewer, now = Date.now()) {
  const tags = await trending(env, viewer, now);
  const ids = (await env.DB.prepare(`SELECT x.id, (SELECT COUNT(*) FROM post_plays pl WHERE pl.post = x.id AND pl.at > ?2) + 2 * (SELECT COUNT(*) FROM reposts rp WHERE rp.post = x.id AND rp.at > ?2) score
    FROM posts x JOIN profiles p ON p.uid = x.uid AND p.handle IS NOT NULL AND p.private = 0 WHERE x.song IS NOT NULL AND ${NOBLOCK} AND score > 0 ORDER BY score DESC, x.created DESC LIMIT 5`).bind(viewer || '', now - 864e5).all()).results.map(r => r.id);
  if (!ids.length) return { tags, songs: [] };
  const rows = (await env.DB.prepare(`SELECT ${COLS} FROM posts x JOIN profiles p ON p.uid = x.uid AND p.handle IS NOT NULL WHERE x.id IN (SELECT value FROM json_each(?2))`).bind(viewer || '', JSON.stringify(ids)).all()).results;
  rows.sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id));
  return { tags, songs: await postsOut(env, rows, viewer) };
}


/* ---------- the Stream tab: songs only ---------- */
const likeEsc = s => String(s).replace(/[\\%_]/g, c => '\\' + c);
export async function songsList(env, viewer, { row = 'new', q = '', tag = '', cursor = '' } = {}) {
  q = String(q || '').trim().slice(0, 60); tag = String(tag || '').toLowerCase().replace(/^#/, '').slice(0, 50);
  const base = `x.song IS NOT NULL AND x.reply_to IS NULL AND p.private = 0 AND ${NOBLOCK}`, V = viewer || '';
  if (row === 'trending') {
    const t = await trendingStream(env, V); return { posts: t.songs, next: null };
  }
  if (row === 'picks') {
    const r = await picks(env, V, cursor); return { posts: r.posts.filter(x => x.song), next: r.next };
  }
  const cur = cursor ? cursor.split('-') : [], cAt = +cur[0] || Number.MAX_SAFE_INTEGER, cId = cur[1] || '\uffff';
  let where = base, binds = [];
  if (q) { const pat = '%' + likeEsc(q) + '%'; where += ` AND (json_extract(x.song, '$.title') LIKE ?4 ESCAPE '\\' OR p.handle LIKE ?4 ESCAPE '\\' OR p.name LIKE ?4 ESCAPE '\\' OR p.artist LIKE ?4 ESCAPE '\\' OR EXISTS (SELECT 1 FROM post_tags g WHERE g.post = x.id AND g.tag = ?5))`; binds = [pat, q.toLowerCase().replace(/^#/, '')]; }
  else if (row === 'tag') { if (!tag) return { posts: [], next: null }; where += ' AND EXISTS (SELECT 1 FROM post_tags g WHERE g.post = x.id AND g.tag = ?4)'; binds = [tag]; }
  const rows = (await env.DB.prepare(`SELECT ${COLS} FROM posts x JOIN profiles p ON p.uid = x.uid AND p.handle IS NOT NULL WHERE ${where} AND (x.created < ?2 OR (x.created = ?2 AND x.id < ?3)) ORDER BY x.created DESC, x.id DESC LIMIT ${PAGE + 1}`)
    .bind(V, cAt, cId, ...binds).all()).results;
  const more = rows.length > PAGE, list = rows.slice(0, PAGE), last = list[list.length - 1];
  return { posts: await postsOut(env, list, viewer), next: more ? last.created + '-' + last.id : null };
}

/* ---------- timed comments ---------- */
const tcOut = (r, viewer) => ({ id: r.id, at: r.at_ms / 1000, text: r.text, author: { handle: r.handle, name: r.name || '', avatar: pic(r.avatar), verified: !!r.verified, founder: isFounder(r.handle) }, created: r.created, mine: !!viewer && r.uid === viewer });
async function tcRoute(req, env, x, p, m, u) {
  const { json, fail } = x, mm = p.match(/^\/v1\/posts\/([A-Za-z0-9_-]{16})\/tcomments(?:\/([a-f0-9]{16}))?$/); if (!mm) return null;
  const post = await visible(env, u ? u.uid : '', mm[1]); if (!post) return fail(404, 'No such post'); if (!post.song) return fail(404, 'Only songs take timed comments');
  if (!mm[2] && m === 'GET') {
    const rows = (await env.DB.prepare(`SELECT c.*, w.handle, w.name, w.avatar, w.verified FROM post_tcomments c JOIN profiles w ON w.uid = c.uid AND w.handle IS NOT NULL WHERE c.post = ?1 AND c.removed = 0
      AND NOT EXISTS (SELECT 1 FROM blocks b WHERE (b.uid = ?2 AND b.blocked = c.uid) OR (b.uid = c.uid AND b.blocked = ?2)) AND ${notMuted(!!u && await mutesOn(env), 'c.uid').replace('?1', '?2')} ORDER BY c.at_ms, c.created LIMIT ?3`).bind(post.id, u ? u.uid : '', TC.maxPer).all()).results;
    return json({ comments: rows.map(r => tcOut(r, u && u.uid)) });
  }
  if (!u) return fail(401, 'Sign in first');
  if (!mm[2] && m === 'POST') {
    const me = await getProfile(env, u.uid); if (!me || !me.handle) return fail(409, 'Pick a username first');
    if (await hit(env, u.uid + ':tcom', TC.perHour, 3600e3)) return slowDown(json, 600);
    const b = await readObj(req), text = typeof b.text === 'string' ? b.text.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim() : '';
    if (!text) return fail(400, 'Write a comment first'); if (text.length > TC.text) return fail(400, 'A comment can have up to ' + TC.text + ' characters.');
    if (typeof b.at !== 'number' || !(b.at >= 0) || b.at > TC.maxAt) return fail(400, 'Pick a moment of the song');
    if ((await env.DB.prepare('SELECT COUNT(*) n FROM post_tcomments WHERE post = ? AND removed = 0').bind(post.id).first()).n >= 2000) return fail(409, 'This song has too many comments');
    const id = rid(8), at = Math.round(b.at * 1000); await env.DB.prepare('INSERT INTO post_tcomments (id, post, uid, at_ms, text, created) VALUES (?, ?, ?, ?, ?, ?)').bind(id, post.id, u.uid, at, text, Date.now()).run();
    return json({ ok: true, comment: tcOut({ id, at_ms: at, text, handle: me.handle, name: me.name, avatar: me.avatar, verified: me.verified, created: Date.now(), uid: u.uid }, u.uid) });
  }
  if (mm[2] && m === 'DELETE') {
    const c = await env.DB.prepare('SELECT * FROM post_tcomments WHERE id = ? AND post = ?').bind(mm[2], post.id).first(); if (!c) return fail(404, 'No such comment');
    if (c.uid !== u.uid && post.uid !== u.uid && !x.isAdmin(u)) return fail(403, 'Not yours to remove');
    await env.DB.prepare('DELETE FROM post_tcomments WHERE id = ?').bind(c.id).run(); return json({ ok: true });
  }
  return fail(405, 'Not allowed');
}

/* ---------- pages for the desktop app's browser checkout ---------- */
const TIP_CSS = `:root{--bg:#06080c;--panel:#0f131a;--line:#2a3240;--ink:#eef3fa;--ink2:#b7c2d3;color-scheme:dark}@media(prefers-color-scheme:light){:root{--bg:#dde2e9;--panel:#f5f7fa;--line:#aab4c2;--ink:#0b111b;--ink2:#364152;color-scheme:light}}
body{margin:0;min-height:100vh;display:grid;place-items:center;background:var(--bg);color:var(--ink);font:18px/1.5 Arial,Helvetica,sans-serif;padding:16px}main{max-width:460px;background:var(--panel);border:1px solid var(--line);border-radius:18px;padding:28px 24px}h1{font-size:26px;margin:0 0 8px}p{color:var(--ink2);margin:8px 0}`;
const tipPage = (title, msg) => new Response(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title><style>${TIP_CSS}</style></head><body><main><h1>${title}</h1><p>${msg}</p></main></body></html>`, { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } });

/* ---------- notifications (posts.js merges these into /v1/notifications) ---------- */
export function streamNotifQueries(DB, uid, before, N, WHO) {
  return [
    DB.prepare(`SELECT q.*, w.handle, w.name, w.avatar, w.verified FROM (SELECT t.created at, t.tipper who, t.id tip, t.gross, t.net, t.message, t.post FROM tips t WHERE t.artist = ?1 AND t.status = 'paid' AND t.created < ?2 ORDER BY t.created DESC LIMIT ?3) q ${WHO}`).bind(uid, before, N),
    DB.prepare(`SELECT q.*, w.handle, w.name, w.avatar, w.verified FROM (SELECT c.created at, c.uid who, c.id cid, c.text ctext, c.at_ms, x.id post, x.text ptext, x.song psong FROM post_tcomments c JOIN posts x ON x.id = c.post WHERE x.uid = ?1 AND c.uid != ?1 AND c.removed = 0 AND c.created < ?2 ORDER BY c.created DESC LIMIT ?3) q ${WHO}`).bind(uid, before, N)];
}

/* ---------- routes ---------- */
export async function streamRoute(req, env, ctx) {
  const url = new URL(req.url), p = url.pathname, m = req.method;
  const mine = p === '/v1/stream/picks' || p === '/v1/stream/suggested' || p === '/v1/stream/trending' || p === '/v1/stream/songs' || p === '/v1/tips/config' || p === '/v1/tips/checkout' || p.startsWith('/v1/me/tips') || /^\/v1\/posts\/[A-Za-z0-9_-]{16}\/tcomments(\/|$)/.test(p) || p === '/tip/done' || p === '/tip/cancel' || p === '/tip/setup' || p === '/tip/refresh';
  if (!mine) return null;
  const { json, fail } = ctx;
  try {
    if (p === '/tip/done') return tipPage('Thank you', 'Your tip was sent. You can close this tab and return to Compass Music Player.');
    if (p === '/tip/cancel') return tipPage('Tip cancelled', 'You have not been charged. You can close this tab and return to Compass Music Player.');
    if (p === '/tip/setup') return tipPage('Payout setup saved', 'Return to Compass Music Player. The earnings view shows when Stripe has finished checking your details.');
    if (p === '/tip/refresh') return tipPage('Setup not finished', 'Return to Compass Music Player and choose Get paid again to continue.');
    if (p === '/v1/tips/config') return json({ on: tipsOn(env), amounts: TIP.amounts, min: TIP.min, max: TIP.max, message: TIP.msg });
    const u = await ctx.signedIn();
    if (p === '/v1/stream/picks') { if (m !== 'GET') return fail(405, 'Not allowed'); return json(await picks(env, u ? u.uid : '', url.searchParams.get('cursor'))); }
    if (p === '/v1/stream/trending') { if (m !== 'GET') return fail(405, 'Not allowed'); if (await hit(env, (u ? u.uid : 'ip:' + (req.headers.get('cf-connecting-ip') || 'noip')) + ':strend', 120, 60e3)) return slowDown(json, 30); return json(await trendingStream(env, u ? u.uid : '')); }
    if (p === '/v1/stream/songs') { if (m !== 'GET') return fail(405, 'Not allowed'); if (await hit(env, (u ? u.uid : 'ip:' + (req.headers.get('cf-connecting-ip') || 'noip')) + ':ssongs', 120, 60e3)) return slowDown(json, 30); const g = url.searchParams; return json(await songsList(env, u ? u.uid : '', { row: g.get('row') || 'new', q: g.get('q') || '', tag: g.get('tag') || '', cursor: g.get('cursor') || '' })); }
    if (p === '/v1/stream/suggested') { if (m !== 'GET') return fail(405, 'Not allowed'); if (await hit(env, (u ? u.uid : 'ip:' + (req.headers.get('cf-connecting-ip') || 'noip')) + ':ssug', 60, 60e3)) return slowDown(json, 30); return json({ artists: await suggested(env, u ? u.uid : '') }); }
    if (p.startsWith('/v1/posts/')) return await tcRoute(req, env, { json, fail, isAdmin: ctx.isAdmin }, p, m, u);
    if (!u) return fail(401, 'Sign in first');
    if (p === '/v1/tips/checkout') { if (m !== 'POST') return fail(405, 'Not allowed'); return await tipCheckout(req, env, ctx, u); }
    if (p === '/v1/me/tips' && m === 'GET') return await myTips(req, env, ctx, u);
    if (p === '/v1/me/tips/connect' && m === 'POST') return await connectLink(req, env, ctx, u);
    if (p === '/v1/me/tips/settings' && m === 'POST') { const b = await readObj(req); if (typeof b.on !== 'boolean') return fail(400, 'Say on or off'); await env.DB.prepare('UPDATE profiles SET tips_on = ? WHERE uid = ?').bind(b.on ? 1 : 0, u.uid).run(); return json({ ok: true, accepting: b.on }); }
    if (p === '/v1/me/tips/payout' && m === 'POST') { if (await hit(env, u.uid + ':tippay', 10, 3600e3)) return slowDown(json, 3600); const r = await payout(env, u.uid, { refresh: true }); if (r.failed) return fail(502, "The payout didn't go through: " + r.failed); return json({ ok: !!r.sent, ...r }); }
    if (p === '/v1/me/tips/sent' && m === 'GET') {
      const rows = (await env.DB.prepare('SELECT t.id, t.post, t.gross, t.status, t.created, w.handle, w.name FROM tips t LEFT JOIN profiles w ON w.uid = t.artist WHERE t.tipper = ? ORDER BY t.created DESC LIMIT 100').bind(u.uid).all()).results;
      return json({ tips: rows.map(t => ({ id: t.id, to: { handle: t.handle, name: t.name || '' }, post: t.post, gross: t.gross, status: t.status, created: t.created })) });
    }
    return fail(404, 'Not found');
  } catch (e) { if (/no such (table|column)/i.test(String(e && e.message))) return json({ error: 'The Stream is not available yet', code: 'stream_not_ready' }, 503); throw e; }
}

/* ---------- admin (called by src/panel-api.js after its admin check) ---------- */
const clamp = (v, lo, hi, d) => { const n = parseInt(v, 10); return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : d; };
export async function streamAdmin(req, env, p, m, body, user, { json, fail }, audit) {
  if (!/^\/v1\/admin\/(stream|tips)(\/|$)/.test(p)) return null;
  const DB = env.DB, q = new URL(req.url).searchParams, b = body && typeof body === 'object' ? body : {};
  try {
    if (p === '/v1/admin/stream/picks' && m === 'GET') {
      const rows = (await DB.prepare("SELECT k.post, k.note, k.at, k.by, x.text, x.song, a.handle, a.name FROM stream_picks k LEFT JOIN posts x ON x.id = k.post LEFT JOIN profiles a ON a.uid = x.uid ORDER BY k.at DESC LIMIT 200").all()).results;
      return json({ picks: rows.map(r => ({ post: r.post, note: r.note, at: r.at, by: r.by, handle: r.handle || null, name: r.name || '', text: String(r.text || '').slice(0, 140), song: (jparse(r.song, null) || {}).title || null, gone: !r.handle })) });
    }
    if (p === '/v1/admin/stream/picks' && m === 'POST') {
      const id = String(b.post || '').trim(), note = String(b.note || '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim();
      if (!idOk(id)) return fail(400, 'Give the post id (16 characters)'); if (note.length > 140) return fail(400, 'The note can have up to 140 characters');
      const x = await DB.prepare('SELECT x.id, a.handle FROM posts x JOIN profiles a ON a.uid = x.uid AND a.handle IS NOT NULL WHERE x.id = ?').bind(id).first(); if (!x) return fail(404, 'No such post');
      await DB.prepare('INSERT INTO stream_picks (post, note, at, by) VALUES (?, ?, ?, ?) ON CONFLICT(post) DO UPDATE SET note = excluded.note').bind(id, note, Date.now(), user.email || user.uid).run();
      await audit(env, user, 'stream.pick', id, { note }); return json({ ok: true });
    }
    { const dm = p.match(/^\/v1\/admin\/stream\/picks\/([A-Za-z0-9_-]{16})$/); if (dm && m === 'DELETE') { await DB.prepare('DELETE FROM stream_picks WHERE post = ?').bind(dm[1]).run(); await audit(env, user, 'stream.unpick', dm[1], null); return json({ ok: true }); } }
    if (p === '/v1/admin/stream/settings' && m === 'GET') return json({ ...(await cutSettings(env)), defaults: { free: CUT.free, paid: null, byTier: CUT_PCT }, max: CUT.max });
    if (p === '/v1/admin/stream/settings' && m === 'POST') {
      const out = {}; for (const [k, key] of [['free', 'tip_cut_free'], ['paid', 'tip_cut_paid']]) { if (b[k] == null) continue; if (b[k] === '') { await DB.prepare('DELETE FROM settings WHERE key = ?').bind(key).run(); continue; } const v = Number(b[k]); if (!Number.isFinite(v) || v < 0 || v > CUT.max) return fail(400, 'A cut is a percentage from 0 to ' + CUT.max + '.'); out[key] = Math.round(v * 100) / 100; }
      for (const [k, v] of Object.entries(out)) await DB.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').bind(k, String(v)).run();
      await audit(env, user, 'stream.cuts', null, out); return json({ ok: true, ...(await cutSettings(env)) });
    }
    if (p === '/v1/admin/stream/tcomments' && m === 'GET') {
      const rows = (await DB.prepare(`SELECT c.*, a.handle, a.name, x.uid post_uid FROM post_tcomments c LEFT JOIN profiles a ON a.uid = c.uid LEFT JOIN posts x ON x.id = c.post WHERE (?1 = '' OR a.handle LIKE ?1 OR c.text LIKE ?2) ORDER BY c.created DESC LIMIT ?3`)
        .bind((q.get('q') || '').replace(/^@/, '').slice(0, 40), '%' + (q.get('q') || '').slice(0, 40) + '%', clamp(q.get('limit'), 1, 200, 60)).all()).results;
      return json({ comments: rows.map(r => ({ id: r.id, post: r.post, handle: r.handle || null, at: r.at_ms / 1000, text: r.text, created: r.created, removed: !!r.removed })) });
    }
    { const cm = p.match(/^\/v1\/admin\/stream\/tcomments\/([a-f0-9]{16})$/); if (cm && m === 'POST') { const r = await DB.prepare('UPDATE post_tcomments SET removed = ? WHERE id = ?').bind(b.removed === false ? 0 : 1, cm[1]).run(); if (!r.meta.changes) return fail(404, 'No such comment'); await audit(env, user, b.removed === false ? 'stream.tcomment.restore' : 'stream.tcomment.remove', cm[1], null); return json({ ok: true }); } }
    if (p === '/v1/admin/stream/quotes' && m === 'GET') {
      const rows = (await DB.prepare("SELECT x.id, x.text, x.created, x.quote_of, a.handle, a.name FROM posts x JOIN profiles a ON a.uid = x.uid WHERE x.quote_of IS NOT NULL ORDER BY x.created DESC LIMIT ?").bind(clamp(q.get('limit'), 1, 200, 60)).all()).results;
      return json({ quotes: rows.map(r => ({ id: r.id, handle: r.handle, text: String(r.text || '').slice(0, 280), created: r.created, quote_of: r.quote_of })) });
    }
    if (p === '/v1/admin/stream/tags' && m === 'GET') {
      const hidden = (await DB.prepare('SELECT tag, at, by FROM stream_hidden_tags ORDER BY at DESC').all()).results;
      const live = (await DB.prepare('SELECT tag, COUNT(*) posts, COUNT(DISTINCT uid) people FROM post_tags WHERE at > ? GROUP BY tag ORDER BY people DESC, posts DESC LIMIT 30').bind(Date.now() - 864e5).all()).results;
      return json({ hidden, tags: live });
    }
    if (p === '/v1/admin/stream/tags' && m === 'POST') {
      const tag = String(b.tag || '').toLowerCase().replace(/^#/, '').trim(); if (!/^[\p{L}\p{N}_]{1,50}$/u.test(tag)) return fail(400, 'Give a hashtag');
      if (b.hidden === false) await DB.prepare('DELETE FROM stream_hidden_tags WHERE tag = ?').bind(tag).run(); else await DB.prepare('INSERT INTO stream_hidden_tags (tag, at, by) VALUES (?, ?, ?) ON CONFLICT(tag) DO NOTHING').bind(tag, Date.now(), user.email || user.uid).run();
      await audit(env, user, b.hidden === false ? 'stream.tag.show' : 'stream.tag.hide', tag, null); return json({ ok: true });
    }
    if (p === '/v1/admin/tips' && m === 'GET') {
      const st = ['paid', 'refunded', 'disputed'].includes(q.get('status')) ? q.get('status') : '', qs = (q.get('q') || '').replace(/^@/, '').trim().slice(0, 40), before = clamp(q.get('before'), 0, Number.MAX_SAFE_INTEGER, 0), limit = clamp(q.get('limit'), 1, 200, 50);
      const rows = (await DB.prepare(`SELECT t.*, a.handle ahandle, a.name aname, a.tips_paused, w.handle fhandle FROM tips t LEFT JOIN profiles a ON a.uid = t.artist LEFT JOIN profiles w ON w.uid = t.tipper
        WHERE (?1 = '' OR t.status = ?1) AND (?2 = '' OR a.handle LIKE ?3 OR a.name LIKE ?3 OR a.artist LIKE ?3) AND (?4 = 0 OR t.created < ?4) ORDER BY t.created DESC LIMIT ?5`).bind(st, qs, '%' + qs + '%', before, limit + 1).all()).results;
      const more = rows.length > limit; if (more) rows.pop();
      const tot = await DB.prepare("SELECT COALESCE(SUM(CASE WHEN status='paid' THEN gross END),0) gross, COALESCE(SUM(CASE WHEN status='paid' THEN stripe_fee END),0) fee, COALESCE(SUM(CASE WHEN status='paid' THEN cut END),0) cut, COALESCE(SUM(CASE WHEN status='paid' THEN net END),0) net, COUNT(CASE WHEN status='paid' THEN 1 END) paid, COUNT(CASE WHEN status='refunded' THEN 1 END) refunded, COUNT(CASE WHEN status='disputed' THEN 1 END) disputed FROM tips").first();
      return json({ on: tipsOn(env), totals: tot, cuts: await cutSettings(env), next: more ? rows[rows.length - 1].created : null,
        tips: rows.map(t => ({ id: t.id, artist: t.ahandle || t.artist, artistName: t.aname || '', from: t.fhandle || t.tipper, post: t.post, message: t.message, gross: t.gross, fee: t.stripe_fee, feeEstimated: !!t.fee_estimated, cutPct: t.cut_pct, cut: t.cut, net: t.net, status: t.status, payout: t.payout || null, livemode: !!t.livemode, created: t.created, paused: !!t.tips_paused })) });
    }
    if (p === '/v1/admin/tips/pause' && m === 'POST') {
      const h = String(b.handle || '').replace(/^@/, ''), row = h ? await getProfileByHandle(env, h) : null; if (!row) return fail(404, 'No such profile'); if (typeof b.paused !== 'boolean') return fail(400, 'Say paused true or false');
      await DB.prepare('UPDATE profiles SET tips_paused = ? WHERE uid = ?').bind(b.paused ? 1 : 0, row.uid).run(); await audit(env, user, b.paused ? 'tips.pause' : 'tips.resume', row.handle, null); return json({ ok: true, paused: b.paused });
    }
    if (p === '/v1/admin/tips/paused' && m === 'GET') return json({ profiles: (await DB.prepare('SELECT handle, name FROM profiles WHERE tips_paused = 1 ORDER BY handle').all()).results });
  } catch (e) { if (/no such (table|column)/i.test(String(e && e.message))) return fail(500, 'Apply migration 036 (migrations-036-stream-tips.sql)'); throw e; }
  return null;
}
