// Subscriptions + the one-time app: purchasable on web/desktop (Stripe) and iOS (Apple, Gizmo's side), applied to the account
// the moment the purchase lands (owner, 2026-12-09). Entitlement lives on cloud_users, keyed by account; each store's receipt
// is the source. The Stripe plumbing (stripeCall, the signed webhook) is shared with album sales in charts.js.
//   GET  /v1/billing/config                    the plan catalog + whether buying is on (clients render the buy UI from this)
//   POST /v1/billing/checkout {plan, interval} a Stripe Checkout Session (subscription), or {interval:'app'} for the $9.99 app
//   POST /v1/billing/portal                    a Stripe Billing Portal session (manage/cancel), needs a saved customer
//   POST /v1/billing/sync {session}            apply a just-finished checkout NOW, without waiting for the webhook
// The webhook (POST /v1/stripe/webhook in charts.js) hands plan/app/subscription events to plansWebhook() here.
import { stripeCall } from './charts.js';
import { account, PLANS, APP_ONETIME, planLimitBytes, planKeyOf, GB } from './cloud.js';

export const billingOn = env => !!String((env && env.STRIPE_SECRET_KEY) || '').trim();
const grantsOn = env => billingOn(env) && !!String((env && env.STRIPE_WEBHOOK_SECRET) || '').trim();
// Stripe Tax: only when the owner turns STRIPE_TAX on (GM/Gary, Dec 9). Off = Stripe charges $0 tax; grants read the price, never the total.
const taxOn = env => /^(1|true|on|yes)$/i.test(String((env && env.STRIPE_TAX) || ''));
const MONTH = 30 * 864e5;
const rid = () => crypto.randomUUID().replace(/-/g, '').slice(0, 20);

async function stripeGet(env, path) {
  const r = await fetch('https://api.stripe.com/v1/' + path, { headers: { authorization: 'Bearer ' + env.STRIPE_SECRET_KEY } });
  const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error((j.error && j.error.message) || 'Stripe said ' + r.status); return j;
}
async function priceByLookup(env, lk) { const j = await stripeGet(env, 'prices?active=true&limit=1&lookup_keys[]=' + encodeURIComponent(lk)); return (j.data && j.data[0]) || null; }

/* the catalog clients read: prices, labels and both pools, from the one PLANS source. Collective/Label have no Stripe price yet. */
export function billingConfig(env) {
  const on = billingOn(env);
  const plans = Object.values(PLANS).filter(d => d.key !== 'free').map(d => ({
    key: d.key, label: d.label, apm: d.apm, seats: d.seats, trackCap: d.trackCap, trackCapYear: d.trackCapYear || d.trackCap,
    apmGb: d.apm ? (d.apmGbWeb || d.apmGb) : 0, cut: d.cut, monthly: d.monthly || null, yearly: d.yearly || null,
    buyable: on && !!(d.lk && d.lk.monthly) }));
  return { on, taxReady: taxOn(env), app: { price: APP_ONETIME.price, buyable: on }, plans };
}

/* ---------- checkout ---------- */
export async function billingRoute(req, env, p, m, x) {
  if (!p.startsWith('/v1/billing')) return null;
  const { json, fail } = x;
  if (p === '/v1/billing/config' && m === 'GET') return json(billingConfig(env));
  if (!billingOn(env)) return fail(503, 'Buying is not set up yet. You have not been charged.');
  const user = await x.firebaseUser(req, env); if (!user) return fail(401, 'Sign in first');
  if (p === '/v1/billing/checkout' && m === 'POST') return checkout(req, env, user, x);
  if (p === '/v1/billing/portal' && m === 'POST') return portal(req, env, user, x);
  if (p === '/v1/billing/sync' && m === 'POST') return sync(req, env, user, x);
  return null;
}

async function checkout(req, env, user, x) {
  const { json, fail } = x; let b = {}; try { b = await req.json(); } catch (e) { }
  if (await x.hit(env, user.uid + ':billco', 12, 3600e3)) return x.slowDown(json, 3600);
  const a = await account(env, user.uid), origin = new URL(req.url).origin;
  const interval = b.interval === 'year' ? 'year' : b.interval === 'app' ? 'app' : 'month';
  const f = new URLSearchParams();
  f.set('client_reference_id', user.uid);
  f.set('billing_address_collection', 'required'); // a billing address so Stripe can place the sale for tax (GM, Dec 9)
  f.set('success_url', origin + '/app?checkout=success&session={CHECKOUT_SESSION_ID}');
  f.set('cancel_url', origin + '/app?checkout=cancel');
  f.set('metadata[uid]', user.uid);
  if (a.stripe_customer) f.set('customer', a.stripe_customer);

  if (interval === 'app') {
    const price = await priceByLookup(env, APP_ONETIME.lk).catch(() => null);
    if (!price) return fail(503, 'The app is not on sale here yet.');
    f.set('mode', 'payment'); f.set('line_items[0][price]', price.id); f.set('line_items[0][quantity]', '1');
    f.set('metadata[kind]', 'app'); if (!a.stripe_customer) f.set('customer_creation', 'always');
    if (taxOn(env)) f.set('automatic_tax[enabled]', 'true');
  } else {
    /* one active Stripe subscription per account (GM, Dec 9): a second subscription Checkout would double-bill. Switching plans goes through the Billing Portal. Admin comps (no Stripe sub) can still convert to paid. */
    if (a.sub_source === 'stripe' && a.sub_id && a.sub_status && a.sub_status !== 'canceled') return fail(409, 'You already have an active plan. Use Manage plan to switch or cancel it.');
    const plan = String(b.plan || ''); const def = PLANS[plan];
    if (!def || !def.lk || !def.lk.monthly) return fail(400, 'That plan can’t be bought here yet.');
    const lk = interval === 'year' ? def.lk.yearly : def.lk.monthly;
    const price = await priceByLookup(env, lk).catch(() => null);
    if (!price) return fail(503, 'That plan is not on sale here yet.');
    f.set('mode', 'subscription'); f.set('line_items[0][price]', price.id); f.set('line_items[0][quantity]', '1');
    f.set('metadata[kind]', 'plan'); f.set('metadata[plan]', plan); f.set('metadata[interval]', interval);
    f.set('subscription_data[metadata][uid]', user.uid); f.set('subscription_data[metadata][plan]', plan); f.set('subscription_data[metadata][interval]', interval);
    if (taxOn(env)) { f.set('automatic_tax[enabled]', 'true'); f.set('subscription_data[invoice_settings][issuer][type]', 'self'); }
  }
  let s; try { s = await stripeCall(env, 'checkout/sessions', f); } catch (e) { return fail(502, "Couldn't start checkout: " + e.message); }
  return json({ url: s.url, id: s.id });
}

async function portal(req, env, user, x) {
  const { json, fail } = x; const a = await account(env, user.uid);
  if (!a.stripe_customer) return fail(409, 'No subscription to manage yet.');
  const f = new URLSearchParams(); f.set('customer', a.stripe_customer); f.set('return_url', new URL(req.url).origin + '/app?tab=account');
  let s; try { s = await stripeCall(env, 'billing_portal/sessions', f); } catch (e) { return fail(502, "Couldn't open the billing portal: " + e.message); }
  return json({ url: s.url });
}

/* apply a checkout the instant the browser returns, so the plan shows without waiting for the webhook (owner: applied immediately) */
async function sync(req, env, user, x) {
  const { json, fail } = x; let b = {}; try { b = await req.json(); } catch (e) { }
  const id = String(b.session || ''); if (!/^cs_[A-Za-z0-9_]+$/.test(id)) return fail(400, 'Bad session');
  let s; try { s = await stripeGet(env, 'checkout/sessions/' + id + '?expand[]=subscription&expand[]=customer'); } catch (e) { return fail(502, e.message); }
  if (String((s.metadata && s.metadata.uid) || s.client_reference_id || '') !== user.uid) return fail(403, 'That checkout is not for this account.');
  const r = await applyFromSession(env, s); if (r.error) return fail(409, r.error);
  const a = await account(env, user.uid);
  return json({ ok: true, applied: r.applied, plan: a.plan });
}

/* ---------- entitlement ---------- */
export async function applyPlan(env, uid, g) { // g: { plan, interval, apmGb?, until?, source, subId?, customer?, status?, year?, pro?, bonusUntil? }
  await account(env, uid);
  const key = PLANS[g.plan] ? g.plan : 'artist_pro', limit = planLimitBytes(key, g.apmGb);
  const sets = ['plan = ?', 'limit_bytes = ?', 'plan_until = ?', 'apm_gb = ?', 'plan_year = ?', 'sub_source = ?', 'sub_status = ?'];
  const vals = [key, limit, g.until || null, g.apmGb || null, g.year ? 1 : 0, g.source || 'stripe', g.status || 'active'];
  if (g.subId !== undefined) { sets.push('sub_id = ?'); vals.push(g.subId || null); }
  if (g.customer) { sets.push('stripe_customer = ?'); vals.push(g.customer); }
  if (g.bonusUntil !== undefined) { sets.push('bonus_until = ?'); vals.push(g.bonusUntil || null); }
  if (g.pro) { sets.push('pro = 1'); } // the $9.99 app: the LOCAL drawer stays with the buyer forever
  vals.push(uid);
  await env.DB.prepare('UPDATE cloud_users SET ' + sets.join(', ') + ' WHERE uid = ?').bind(...vals).run();
}

function addr(s) { const d = (s.customer_details && s.customer_details.address) || {}; return { country: d.country ? String(d.country).toUpperCase().slice(0, 2) : null, state: d.state ? String(d.state).slice(0, 8) : null, postal: d.postal_code ? String(d.postal_code).slice(0, 16) : null }; }
async function order(env, o) {
  await env.DB.prepare('INSERT INTO plan_orders (id, uid, kind, plan, interval, source, price_cents, tax_cents, currency, country, state, postal, stripe_session, stripe_sub, stripe_payment, apple_txn, livemode, created_at, note) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(stripe_session) DO NOTHING')
    .bind('plan_' + rid(), o.uid, o.kind, o.plan || null, o.interval || null, o.source || 'stripe', o.price_cents || 0, o.tax_cents || 0, o.currency || null, o.country, o.state, o.postal, o.stripe_session || null, o.stripe_sub || null, o.stripe_payment || null, o.apple_txn || null, o.livemode ? 1 : 0, o.created_at || Date.now(), o.note || null).run();
}

/* one finished Checkout Session → the entitlement + one plan_orders row; running it twice changes nothing (idempotent on session). */
export async function applyFromSession(env, s, atMs) {
  const kind = String((s.metadata && s.metadata.kind) || '');
  const uid = String((s.metadata && s.metadata.uid) || s.client_reference_id || '');
  if (!uid || (kind !== 'plan' && kind !== 'app')) return { error: 'not a Compass plan purchase' };
  const already = s.id ? await env.DB.prepare('SELECT 1 FROM plan_orders WHERE stripe_session = ?').bind(s.id).first() : null;
  const customer = typeof s.customer === 'string' ? s.customer : (s.customer && s.customer.id) || null;
  const at = atMs || (s.created ? s.created * 1000 : Date.now());
  const ad = addr(s), price = Math.round(+(s.amount_subtotal ?? s.amount_total) || 0), tax = Math.round(+((s.total_details && s.total_details.amount_tax)) || 0);

  if (kind === 'app') {
    if (s.payment_status && s.payment_status !== 'paid') return { error: 'not paid yet' };
    const store = String((s.metadata && s.metadata.store) || 'web');
    const apmGb = store === 'mac' ? APP_ONETIME.bonusApmGbMac : APP_ONETIME.bonusApmGbWeb, until = at + APP_ONETIME.bonusMonths * MONTH;
    await applyPlan(env, uid, { plan: APP_ONETIME.bonusPlan, interval: 'one_time', apmGb, until, source: 'stripe', status: 'active', customer, pro: true, bonusUntil: until, subId: null });
    if (!already) await order(env, { uid, kind: 'app', plan: APP_ONETIME.bonusPlan, interval: 'one_time', price_cents: price, tax_cents: tax, currency: s.currency, ...ad, stripe_session: s.id, stripe_payment: typeof s.payment_intent === 'string' ? s.payment_intent : null, livemode: s.livemode, created_at: at, note: 'app + 2mo Artist Pro' });
    return { applied: 'app', already: !!already };
  }
  // subscription
  if (s.status && s.status !== 'complete') return { error: 'checkout not complete' };
  const plan = String((s.metadata && s.metadata.plan) || ''); const def = PLANS[plan]; if (!def) return { error: 'unknown plan' };
  const interval = String((s.metadata && s.metadata.interval) || 'month');
  const sub = s.subscription && typeof s.subscription === 'object' ? s.subscription : null;
  const subId = sub ? sub.id : (typeof s.subscription === 'string' ? s.subscription : null);
  const until = sub && sub.current_period_end ? sub.current_period_end * 1000 : null;
  const apmGb = def.apm ? (def.apmGbWeb || def.apmGb) : null; // a web/Stripe Artist Pro gets the higher GB
  await applyPlan(env, uid, { plan, interval, apmGb, until, source: 'stripe', subId, customer, status: 'active', year: interval === 'year' });
  if (!already) await order(env, { uid, kind: 'plan', plan, interval, price_cents: price, tax_cents: tax, currency: s.currency, ...ad, stripe_session: s.id, stripe_sub: subId, livemode: s.livemode, created_at: at });
  return { applied: plan, already: !!already };
}

/* ---------- the webhook (called from charts.js after the signature check) ---------- */
export async function plansWebhook(env, ev, x) {
  const { json } = x, o = (ev.data && ev.data.object) || {}, at = ev.created ? ev.created * 1000 : Date.now();
  if (ev.type === 'checkout.session.completed' || ev.type === 'checkout.session.async_payment_succeeded') {
    const kind = o.metadata && o.metadata.kind; if (kind !== 'plan' && kind !== 'app') return null; // album sales/tips handled elsewhere
    let s = o; if (o.id) { try { s = await stripeGet(env, 'checkout/sessions/' + o.id + '?expand[]=subscription&expand[]=customer'); } catch (e) { s = o; } }
    const r = await applyFromSession(env, s, at); return json({ ok: true, ...(r.error ? { ignored: r.error } : { applied: r.applied }) });
  }
  if (ev.type === 'customer.subscription.updated' || ev.type === 'customer.subscription.deleted') {
    const subId = o.id; if (!subId) return json({ ok: true, ignored: 'no sub' });
    const a = await env.DB.prepare('SELECT uid FROM cloud_users WHERE sub_id = ?').bind(subId).first(); if (!a) return json({ ok: true, ignored: 'unknown sub' });
    if (ev.type === 'customer.subscription.deleted' || o.status === 'canceled' || o.status === 'unpaid') {
      await env.DB.prepare("UPDATE cloud_users SET sub_status = 'canceled', plan_until = COALESCE(?, plan_until) WHERE uid = ?").bind(o.current_period_end ? o.current_period_end * 1000 : null, a.uid).run();
      return json({ ok: true, canceled: a.uid });
    }
    const status = o.status === 'past_due' || o.status === 'unpaid' ? 'past_due' : 'active';
    await env.DB.prepare('UPDATE cloud_users SET sub_status = ?, plan_until = COALESCE(?, plan_until) WHERE uid = ?').bind(status, o.current_period_end ? o.current_period_end * 1000 : null, a.uid).run();
    return json({ ok: true, sub: a.uid, status });
  }
  if (ev.type === 'invoice.paid' || ev.type === 'invoice.payment_succeeded') { // a renewal: push the end date out
    const subId = typeof o.subscription === 'string' ? o.subscription : (o.subscription && o.subscription.id); if (!subId) return null;
    const a = await env.DB.prepare('SELECT uid, plan FROM cloud_users WHERE sub_id = ?').bind(subId).first(); if (!a) return json({ ok: true, ignored: 'unknown sub' });
    const end = o.lines && o.lines.data && o.lines.data[0] && o.lines.data[0].period && o.lines.data[0].period.end;
    await env.DB.prepare("UPDATE cloud_users SET sub_status = 'active', plan_until = COALESCE(?, plan_until) WHERE uid = ?").bind(end ? end * 1000 : null, a.uid).run();
    const tax = Math.round(+((o.total_taxes && o.total_taxes.reduce && o.total_taxes.reduce((n, t) => n + (+t.amount || 0), 0)) || o.tax || 0) || 0);
    if (o.id && !(await env.DB.prepare('SELECT 1 FROM plan_orders WHERE stripe_session = ?').bind('inv_' + o.id).first())) {
      await order(env, { uid: a.uid, kind: 'plan', plan: a.plan, interval: 'renewal', price_cents: Math.round(+(o.subtotal ?? o.amount_paid) || 0), tax_cents: tax, currency: o.currency, country: null, state: null, postal: null, stripe_session: 'inv_' + o.id, stripe_sub: subId, livemode: o.livemode, created_at: at, note: 'renewal' });
    }
    return json({ ok: true, renewed: a.uid });
  }
  if (ev.type === 'invoice.payment_failed') {
    const subId = typeof o.subscription === 'string' ? o.subscription : (o.subscription && o.subscription.id); if (!subId) return null;
    const u = await env.DB.prepare("UPDATE cloud_users SET sub_status = 'past_due' WHERE sub_id = ?").bind(subId).run();
    return json({ ok: true, pastDue: u.meta.changes });
  }
  return null;
}
