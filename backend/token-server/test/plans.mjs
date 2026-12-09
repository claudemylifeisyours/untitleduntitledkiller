// Six-plan subscription model + Stripe billing (src/plans.js, src/cloud.js). Miniflare runs the Worker with D1 and R2 in memory;
// schema.sql then migrations-049-subscriptions.sql are applied. Stripe is never called: outboundService answers api.stripe.com and
// records what the Worker sent. Covers: the two-pool resolver on /v1/cloud, /v1/billing/config, checkout, the webhook applying a
// plan/app purchase immediately, idempotency, renewals and cancels. Run: node test/plans.mjs  (or npm test)
import { Miniflare } from 'miniflare';
import { readFileSync } from 'node:fs';
import { createHmac } from 'node:crypto';

const { privateKey } = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
const TOKEN_KEY = JSON.stringify(await crypto.subtle.exportKey('jwk', privateKey));
const WHSEC = 'whsec_test_plans_0123456789', SKEY = 'sk_test_plans';
const sign = (body, t = Math.floor(Date.now() / 1000)) => 't=' + t + ',v1=' + createHmac('sha256', WHSEC).update(t + '.' + body).digest('hex');

let fails = 0; const ok = (name, v) => { console.log((v ? 'PASS ' : 'FAIL ') + name); if (!v) fails++; };

/* ---------- Stripe stand-in ---------- */
const sent = [], sess = {}; // sess: checkout-session id -> the object the Worker will GET back (expanded)
const outbound = async req => {
  const u = new URL(req.url), path = u.pathname.replace(/^\/v1\//, ''); let body = '';
  if (req.method === 'POST') body = await req.text();
  sent.push({ method: req.method, path, query: u.search, body });
  if (u.hostname !== 'api.stripe.com') return new Response('no', { status: 404 });
  if (req.method === 'GET' && path.startsWith('prices')) { const lk = u.searchParams.get('lookup_keys[]'); return Response.json({ object: 'list', data: lk ? [{ id: 'price_' + lk, lookup_key: lk, active: true }] : [] }); }
  if (req.method === 'POST' && path === 'checkout/sessions') { const n = 'cs_test_' + (sent.length), f = new URLSearchParams(body); return Response.json({ id: n, object: 'checkout.session', url: 'https://checkout.stripe.com/c/pay/' + n, client_reference_id: f.get('client_reference_id') }); }
  if (req.method === 'GET' && path.startsWith('checkout/sessions/')) { const id = path.split('/')[2].split('?')[0]; return Response.json(sess[id] || { id, object: 'checkout.session' }); }
  if (req.method === 'POST' && path === 'billing_portal/sessions') return Response.json({ url: 'https://billing.stripe.com/p/session/test' });
  return Response.json({ id: 'x' });
};

const make = bindings => new Miniflare({ modules: true, modulesRoot: new URL('../../..', import.meta.url).pathname, modulesRules: [{ type: 'ESModule', include: ['**/*.js'] }], scriptPath: new URL('../src/index.js', import.meta.url).pathname, compatibilityDate: '2025-06-01',
  d1Databases: ['DB'], r2Buckets: ['FILES'], outboundService: outbound, bindings: { TOKEN_KEY, DEV_AUTH: '1', FIREBASE_PROJECT: 'compass-b7b11', ADMIN_EMAILS: 'admin@example.com', ...bindings } });
const sql = f => readFileSync(new URL(f, import.meta.url), 'utf8').replace(/--.*$/gm, '').split(';').map(s => s.trim()).filter(Boolean);
async function load(mf) { const db = await mf.getD1Database('DB'); for (const st of sql('../schema.sql')) await db.prepare(st).run(); for (const st of sql('../migrations-049-subscriptions.sql')) await db.prepare(st).run(); return db; }
const caller = mf => async (path, { as, body, method, headers } = {}) => { const r = await mf.dispatchFetch('http://x' + path, { method: method || (body !== undefined ? 'POST' : 'GET'), headers: { ...(as ? { authorization: 'Bearer dev:' + as } : {}), 'content-type': 'application/json', ...(headers || {}) }, body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body) }); const t = await r.text(); let j; try { j = JSON.parse(t); } catch (e) { j = t; } return { s: r.status, j }; };

/* ==================================================================== */
/* 1. The two-pool resolver on /v1/cloud (no Stripe needed)             */
/* ==================================================================== */
{ const mf = make({}), db = await load(mf), call = caller(mf);
  const u = 'res_user_1', me = { as: u + ':r@example.com' };
  const cl = () => call('/v1/cloud', me).then(r => r.j);
  const setRow = sets => db.prepare('UPDATE cloud_users SET ' + Object.keys(sets).map(k => k + ' = ?').join(', ') + ' WHERE uid = ?').bind(...Object.values(sets), u).run();

  { const c = await cl(); ok('resolver: a new account is Free: no APM pool, no track cap, no compression on own uploads', c.planKey === 'free' && c.apm.enabled === false && c.apm.quotaGb === 0 && c.tracks.cap === 0 && c.tracks.maxMb === 25 && c.tracks.compress === false && c.sub === null && c.founder === true); }

  await setRow({ plan: 'standard', plan_year: 0 });
  { const c = await cl(); ok('resolver: Standard monthly: 10,000 unlimited-tracks, no APM, compression on, cut 15%', c.planKey === 'standard' && c.tracks.cap === 10000 && c.apm.enabled === false && c.apm.quotaGb === 0 && c.tracks.compress === true && c.cut === 15 && c.seats === 1); }
  await setRow({ plan_year: 1 });
  { const c = await cl(); ok('resolver: Standard yearly drops the track cap to 7,000', c.tracks.cap === 7000); }

  await setRow({ plan: 'artist_pro', plan_year: 0, apm_gb: 300, sub_id: 'sub_res', sub_source: 'stripe', sub_status: 'active' });
  { const c = await cl(); ok('resolver: Artist Pro (web): APM on at 300 GB, cut 13%, sub shown', c.planKey === 'artist_pro' && c.apm.enabled === true && c.apm.quotaGb === 300 && c.apm.quotaBytes === 300 * 1024 ** 3 && c.cut === 13 && c.sub && c.sub.id === 'sub_res' && c.sub.status === 'active'); }
  await setRow({ apm_gb: null });
  { const c = await cl(); ok('resolver: with no override Artist Pro falls back to its 250 GB default', c.apm.quotaGb === 250); }

  await setRow({ plan: 'label', apm_gb: null, sub_id: null });
  { const c = await cl(); ok('resolver: Label: 30,000 tracks, 4096 GB APM, 15 seats, cut 8%', c.tracks.cap === 30000 && c.apm.quotaGb === 4096 && c.seats === 15 && c.cut === 8); }

  await setRow({ plan: 'artist' }); // a legacy plan name
  { const c = await cl(); ok('resolver: a legacy "artist" plan maps to Artist Pro (nobody loses APM)', c.planKey === 'artist_pro' && c.apm.enabled === true); }

  await setRow({ plan: 'artist_pro', plan_until: Date.now() - 1 });
  { const c = await cl(); ok('resolver: a lapsed plan is Free again, cut back to 15%', c.planKey === 'free' && c.apm.enabled === false && c.cut === 15); }
  await mf.dispose(); }

/* ==================================================================== */
/* 2. Billing OFF when no Stripe secret                                 */
/* ==================================================================== */
{ const mf = make({}), _ = await load(mf), call = caller(mf);
  const cfg = (await call('/v1/billing/config')).j;
  ok('billing off: config says off, no plan is buyable', cfg.on === false && cfg.app.buyable === false && cfg.plans.every(p => p.buyable === false));
  ok('billing off: config still lists the catalog (labels, prices, both pools)', cfg.plans.find(p => p.key === 'artist_pro').apmGb === 300 && cfg.plans.find(p => p.key === 'standard').trackCapYear === 7000);
  ok('billing off: checkout is refused with a "not charged" message', (await call('/v1/billing/checkout', { as: 'x1:x@example.com', body: { plan: 'artist_pro', interval: 'month' } })).s === 503);
  await mf.dispose(); }

/* ==================================================================== */
/* 3. Billing ON: config, checkout, the webhook applies immediately     */
/* ==================================================================== */
{ const mf = make({ STRIPE_SECRET_KEY: SKEY, STRIPE_WEBHOOK_SECRET: WHSEC }), db = await load(mf), call = caller(mf);
  const hook = (ev, t) => { const body = JSON.stringify(ev); return call('/v1/stripe/webhook', { body, headers: { 'stripe-signature': t === null ? '' : sign(body, t) } }); };
  const cloudOf = (uid) => call('/v1/cloud', { as: uid + ':x@example.com' }).then(r => r.j);
  const orders = uid => db.prepare('SELECT * FROM plan_orders WHERE uid = ? ORDER BY created_at').bind(uid).all().then(r => r.results);

  const cfg = (await call('/v1/billing/config')).j;
  ok('billing on: config on, Artist Pro buyable (has a Stripe lookup key), Label not (none yet)', cfg.on === true && cfg.plans.find(p => p.key === 'artist_pro').buyable === true && cfg.plans.find(p => p.key === 'label').buyable === false && cfg.app.buyable === true);

  // --- checkout: a subscription ---
  const buyer = 'buyer1'; await cloudOf(buyer); sent.length = 0;
  { const r = await call('/v1/billing/checkout', { as: buyer + ':b@example.com', body: { plan: 'artist_pro', interval: 'month' } });
    const priceReq = sent.find(s => s.method === 'GET' && s.path.startsWith('prices')), coReq = sent.find(s => s.path === 'checkout/sessions');
    const f = new URLSearchParams(coReq ? coReq.body : '');
    ok('checkout: returns a Stripe URL, looks the price up by lookup_key, subscription mode, uid in metadata, billing address required', r.s === 200 && /checkout\.stripe\.com/.test(r.j.url) && priceReq.query.includes('artist_pro_monthly') && f.get('mode') === 'subscription' && f.get('metadata[uid]') === buyer && f.get('metadata[plan]') === 'artist_pro' && f.get('billing_address_collection') === 'required'); }
  ok('checkout: no automatic_tax while STRIPE_TAX is off', !new URLSearchParams(sent.find(s => s.path === 'checkout/sessions').body).has('automatic_tax[enabled]'));
  ok('checkout: a plan with no Stripe price is refused', (await call('/v1/billing/checkout', { as: buyer + ':b@example.com', body: { plan: 'label', interval: 'month' } })).s === 400);
  // --- one active subscription per account: a second subscription Checkout is refused (no double-billing) ---
  await db.prepare('UPDATE cloud_users SET sub_source = ?, sub_id = ?, sub_status = ? WHERE uid = ?').bind('stripe', 'sub_live', 'active', buyer).run();
  ok('checkout: a second subscription is refused while one is active (points to Manage plan)', (await call('/v1/billing/checkout', { as: buyer + ':b@example.com', body: { plan: 'artist_pro', interval: 'month' } })).s === 409);
  ok('checkout: the one-time app purchase is still allowed while subscribed', (await call('/v1/billing/checkout', { as: buyer + ':b@example.com', body: { interval: 'app' } })).s === 200);
  await db.prepare('UPDATE cloud_users SET sub_source = NULL, sub_id = NULL, sub_status = NULL WHERE uid = ?').bind(buyer).run();

  // --- the webhook applies the plan immediately ---
  const end = Math.floor((Date.now() + 30 * 864e5) / 1000);
  sess['cs_plan1'] = { id: 'cs_plan1', object: 'checkout.session', status: 'complete', mode: 'subscription', payment_status: 'paid',
    client_reference_id: buyer, customer: 'cusbuy1', subscription: { id: 'subbuy1', current_period_end: end },
    amount_subtotal: 799, amount_total: 799, total_details: { amount_tax: 0 }, currency: 'usd',
    customer_details: { address: { country: 'US', state: 'CA', postal_code: '90001' } },
    metadata: { kind: 'plan', uid: buyer, plan: 'artist_pro', interval: 'month' } };

  ok('webhook: an unsigned event is refused (shared signature check)', (await hook({ type: 'checkout.session.completed', data: { object: { id: 'cs_plan1', metadata: { kind: 'plan' } } } }, null)).s === 400);
  { const r = await hook({ type: 'checkout.session.completed', created: Math.floor(Date.now() / 1000), data: { object: { id: 'cs_plan1', metadata: { kind: 'plan' } } } });
    const c = await cloudOf(buyer), o = await orders(buyer);
    ok('webhook: a paid plan checkout is applied at once — Artist Pro, 300 GB APM, sub active', r.s === 200 && c.planKey === 'artist_pro' && c.apm.quotaGb === 300 && c.sub && c.sub.id === 'subbuy1' && c.sub.status === 'active' && c.planUntil === end * 1000);
    ok('webhook: one plan_orders row, tax recorded separately from the price paid, billing state kept', o.length === 1 && o[0].kind === 'plan' && o[0].price_cents === 799 && o[0].tax_cents === 0 && o[0].state === 'CA' && o[0].stripe_sub === 'subbuy1'); }
  { await hook({ type: 'checkout.session.completed', created: Math.floor(Date.now() / 1000), data: { object: { id: 'cs_plan1', metadata: { kind: 'plan' } } } });
    ok('webhook: replaying the same session changes nothing (idempotent on the session id)', (await orders(buyer)).length === 1); }

  // --- /sync applies the same way without the webhook ---
  const syncer = 'syncr1'; await cloudOf(syncer);
  sess['cs_sync1'] = { ...sess['cs_plan1'], id: 'cs_sync1', client_reference_id: syncer, subscription: { id: 'subsync1', current_period_end: end }, metadata: { kind: 'plan', uid: syncer, plan: 'producer_pro', interval: 'year' } };
  { const r = await call('/v1/billing/sync', { as: syncer + ':s@example.com', body: { session: 'cs_sync1' } }), c = await cloudOf(syncer);
    ok('sync: a just-finished checkout is applied immediately on return', r.s === 200 && r.j.plan === 'producer_pro' && c.planKey === 'producer_pro' && c.apm.quotaGb === 600); }
  ok('sync: a checkout belonging to another account is refused', (await call('/v1/billing/sync', { as: 'intruder:i@example.com', body: { session: 'cs_sync1' } })).s === 403);

  // --- the $9.99 app: pro + 2 free Artist Pro months ---
  const app = 'appbuy'; await cloudOf(app);
  sess['cs_app1'] = { id: 'cs_app1', object: 'checkout.session', mode: 'payment', payment_status: 'paid', status: 'complete',
    client_reference_id: app, customer: 'cusapp1', payment_intent: 'pi_app1', amount_subtotal: 999, amount_total: 999, total_details: { amount_tax: 0 }, currency: 'usd',
    customer_details: { address: { country: 'US', state: 'NY', postal_code: '10001' } }, metadata: { kind: 'app', uid: app, store: 'web' } };
  { const r = await hook({ type: 'checkout.session.completed', created: Math.floor(Date.now() / 1000), data: { object: { id: 'cs_app1', metadata: { kind: 'app' } } } });
    const c = await cloudOf(app), o = await orders(app);
    ok('webhook: the $9.99 app grants the permanent local-drawer pro flag + 2 months Artist Pro (300 GB)', r.s === 200 && c.pro === true && c.planKey === 'artist_pro' && c.apm.quotaGb === 300 && c.planUntil > Date.now());
    ok('webhook: the app sale is its own order (kind app, $9.99)', o.length === 1 && o[0].kind === 'app' && o[0].price_cents === 999); }

  // --- renewal and cancel ---
  const end2 = Math.floor((Date.now() + 60 * 864e5) / 1000);
  { const r = await hook({ type: 'invoice.payment_succeeded', created: Math.floor(Date.now() / 1000), data: { object: { id: 'in_1', subscription: 'subbuy1', subtotal: 799, amount_paid: 799, currency: 'usd', lines: { data: [{ period: { end: end2 } }] } } } });
    const c = await cloudOf(buyer), o = await orders(buyer);
    ok('webhook: a renewal pushes the end date out and books a renewal order', r.s === 200 && c.planUntil === end2 * 1000 && o.some(x => x.interval === 'renewal' && x.note === 'renewal')); }
  { const r = await hook({ type: 'customer.subscription.deleted', created: Math.floor(Date.now() / 1000), data: { object: { id: 'subbuy1', status: 'canceled', current_period_end: end2 } } });
    const c = await cloudOf(buyer);
    ok('webhook: a cancel marks the sub canceled but keeps access to the paid-through date', r.s === 200 && c.sub.status === 'canceled' && c.planUntil === end2 * 1000); }
  { const r = await hook({ type: 'invoice.payment_failed', created: Math.floor(Date.now() / 1000), data: { object: { id: 'in_2', subscription: 'subsync1' } } });
    const c = await cloudOf(syncer);
    ok('webhook: a failed payment flips the sub to past_due', r.s === 200 && c.sub.status === 'past_due'); }

  // --- an album sale event still falls through to charts.js (plansWebhook returns null) ---
  ok('webhook: a checkout with no plan/app kind is NOT claimed by plansWebhook (album sales still work)', (await hook({ type: 'checkout.session.completed', created: Math.floor(Date.now() / 1000), data: { object: { id: 'cs_album', mode: 'payment', payment_status: 'paid', metadata: {} } } })).s === 200);

  /* ---- admin panel: the six-plan editor (pool v2) + the plan_orders ledger + CSV ---- */
  const AD = { as: 'adm1:admin@example.com' };
  ok('admin: only an admin may set a plan or read the ledger', (await call('/v1/admin/plan', { as: 'nope:x@example.com', body: { uid: buyer, pool: 'v2', plan: 'label' } })).s === 403 && (await call('/v1/admin/plan-orders', { as: 'nope:x@example.com' })).s === 403);
  { const grantee = 'grant1'; await cloudOf(grantee);
    const r = await call('/v1/admin/plan', { ...AD, body: { uid: grantee, pool: 'v2', plan: 'producer_pro', apmGb: 800 } }), c = await cloudOf(grantee);
    ok('admin: pool v2 sets a six-plan plan + APM GB, applied at once (no Stripe sub)', r.s === 200 && c.planKey === 'producer_pro' && c.apm.quotaGb === 800 && c.sub && c.sub.source === 'admin'); }
  ok('admin: pool v2 rejects a non-plan key', (await call('/v1/admin/plan', { ...AD, body: { uid: buyer, pool: 'v2', plan: 'gold' } })).s === 400);
  ok('admin: the legacy GB editor is untouched (no pool flag)', (await call('/v1/admin/plan', { ...AD, body: { uid: buyer, plan: 'artist', gb: 500 } })).s === 200);

  { const j = (await call('/v1/admin/plan-orders', AD)).j;
    ok('admin: plan-orders lists the plan, app and renewal rows with price/tax totals', j.orders.length >= 3 && j.totals.grossCents >= 799 + 999 + 799 && j.totals.taxCents === 0 && j.orders.every(o => 'tax_cents' in o)); }
  ok('admin: kind=app filters to app sales only', (await call('/v1/admin/plan-orders?kind=app', AD)).j.orders.every(o => o.kind === 'app'));
  ok('admin: state=CA filters by billing state', (await call('/v1/admin/plan-orders?state=CA', AD)).j.orders.every(o => o.state === 'CA'));
  { const r = await mf.dispatchFetch('http://x/v1/admin/plan-orders.csv?kind=app', { headers: { authorization: 'Bearer dev:' + AD.as } }), body = await r.text();
    ok('admin: CSV export is a text/csv download with a header row and the app sale', r.status === 200 && /text\/csv/.test(r.headers.get('content-type') || '') && /attachment; filename=/.test(r.headers.get('content-disposition') || '') && body.split('\n')[0].startsWith('date,order_id,kind') && /,app,/.test(body)); }

  await mf.dispose(); }

/* ==================================================================== */
/* 4. STRIPE_TAX flag turns automatic_tax on                            */
/* ==================================================================== */
{ const mf = make({ STRIPE_SECRET_KEY: SKEY, STRIPE_WEBHOOK_SECRET: WHSEC, STRIPE_TAX: '1' }), _ = await load(mf), call = caller(mf);
  const u = 'tax_1'; await call('/v1/cloud', { as: u + ':t@example.com' }); sent.length = 0;
  await call('/v1/billing/checkout', { as: u + ':t@example.com', body: { plan: 'artist_pro', interval: 'month' } });
  ok('tax flag on: checkout sets automatic_tax[enabled]=true', new URLSearchParams(sent.find(s => s.path === 'checkout/sessions').body).get('automatic_tax[enabled]') === 'true');
  ok('tax flag on: config reports taxReady', (await call('/v1/billing/config')).j.taxReady === true);
  await mf.dispose(); }

console.log(fails ? fails + ' failed' : 'all passed'); process.exit(fails ? 1 : 0);
