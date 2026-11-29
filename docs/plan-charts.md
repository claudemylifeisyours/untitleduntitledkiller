# Chart tracking (Billboard / Luminate)

Owner, 2026-11-25: "save the billboard talk for later after the next update and ask if we should proceed." The owner then said yes; Claude's part is built on branch `bh-charts` (see Status).

## Status (branch `bh-charts`, not deployed)

### Built
- **Paid checkout (Stripe).** `POST /v1/store/checkout` makes a Stripe Checkout Session (payment mode, the release price in US cents, billing address required, `client_reference_id` and metadata = the account and release). It needs sign-in, passes Turnstile, is rate-limited (10 an hour per account, 30 per IP) and refuses an account that already owns the album. Stripe is called with `fetch`; there is no SDK.
- **Webhook.** `POST /v1/stripe/webhook` checks the `Stripe-Signature` header (HMAC-SHA256, 5-minute tolerance). A paid `checkout.session.completed` mints the buyer's numbered copy with the same `mint()` as claims, cards and grants, and writes one `sales` row; the same session twice changes nothing. `charge.refunded` and `charge.dispute.created` mark the sale refunded.
- **Refunds: the buyer keeps the copy.** A refunded or disputed sale never counts, but the copy is not taken back automatically (taking it back is one click in /admin › Accounts if needed). Reason: a refund can be partial or a goodwill gesture, and taking back a copy someone already opened is not something the server should do on its own. A copy taken back also stops its sale counting.
- **Paying twice.** If a payment arrives for an album the account already owns (a card code in between, or two checkouts open at once), the sale is recorded with a note "refund due", nothing new is minted, and it never counts. Refund it in Stripe.
- **Bot protection.** Turnstile on the buy step plus one copy per account. The web Store shows the widget in its buy sheet. The desktop app opens the buy step in the browser instead (`/buy/<link>` on the Worker, from `POST /v1/store/checkout/ticket`), because Turnstile cannot check a page loaded from `file://`; that page runs Turnstile and goes on to Stripe Checkout. The Turnstile script loads only when the site key is set.
- **UPC and ISRC** (migration 020): `releases.upc` (UPC-A or EAN-13, check digit verified), `releases.isrcs` (JSON, song file name to ISRC, 12 characters uppercase), `releases.checkout` (sell this release with checkout). The release site checks them as you type and the server checks them again.
- **Chart-ready** badge on each paid release in /admin and a checklist in the editor: UPC set, every song has an ISRC, price at least $7.99, checkout on for the release and on the server.
- **Price floor warning** under the price: "Below $7.99, Billboard does not count digital album sales." Saving still works. $0 with Free to claim is the free claim, as before.
- **Redemption.** Opening a bought copy (`POST /v1/tokens/:id/redeem`) stamps `sales.redeemed_at`. A sale counts in the tracking week in which it was opened, and only when it was paid in live mode, in US dollars, with a US billing address, not refunded, not a duplicate, and the copy is still the buyer's.
- **Weekly report.** /admin › Sales: list (filter by album and tracking week), totals, and Download weekly report. Weeks run Friday 00:00 to Thursday 23:59 US Eastern, with daylight saving handled (a week is 167 or 169 hours around the changes). The CSV has a summary row per release (UPC, units, gross), a detail section with every counted sale (date, ZIP) and the number left out, by reason. The column layout is a placeholder until Luminate sends its format (docs/placeholders.md, row 6; one function, `luminateReport` in `backend/token-server/src/charts.js`).
- **Buying in the apps.** Desktop Music Store album page: Buy $X.XX, then Check for your purchase while the copy arrives through the library refresh (it also checks every 5 seconds for 3 minutes). Web app: Buy $X.XX, the buy sheet, then `/app?bought=<release>` opens the album when the copy arrives. Free releases keep Get it free.

### Settings on the Worker
Set these in the Cloudflare dashboard (Workers & Pages › compass-tokens › Settings › Variables and Secrets, type Secret) or with `npx wrangler secret put NAME` in `backend/token-server`. Until all four are set, checkout is off everywhere, the Store keeps free claims, card codes and admin grants, and /admin › Sales lists the missing names.

| Name | What it is | Where it comes from |
|---|---|---|
| `STRIPE_SECRET_KEY` | Stripe secret API key (`sk_live_...`, or `sk_test_...` to try it) | Stripe Dashboard › Developers › API keys |
| `STRIPE_WEBHOOK_SECRET` | Signing secret of the webhook endpoint (`whsec_...`) | Stripe Dashboard › Developers › Webhooks › the endpoint › Signing secret |
| `TURNSTILE_SECRET` | Turnstile secret key | Cloudflare dashboard › Turnstile › the site › Settings |
| `TURNSTILE_SITE_KEY` | Turnstile site key (public, kept as a setting so it can change) | Same page as the secret key |

### Stripe webhook
In Stripe Dashboard › Developers › Webhooks › Add endpoint:
- URL: `https://compass-tokens.compassmusicplayer.workers.dev/v1/stripe/webhook`
- Events: `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `charge.refunded`, `charge.dispute.created`
- Copy its signing secret into `STRIPE_WEBHOOK_SECRET`. Test mode and live mode have separate endpoints and secrets; test payments are recorded but never counted.

### Turnstile
Cloudflare dashboard › Turnstile › Add site: hostname `compass-tokens.compassmusicplayer.workers.dev` (the web app and the desktop buy page both live there), widget mode Managed.

### Deploy order
1. `npx wrangler d1 execute compass-ledger --remote --file migrations-020-charts.sql` (written, not applied yet).
2. Deploy the Worker. The Store keeps working before the migration, but chart codes cannot be saved until it is applied.
3. Set the four secrets, then tick Sell with checkout on a release.

### Owner's to-do
- Apply to Luminate as an online store (business details; they test a sample file, then send the file format).
- Get UPCs (GS1 or a distributor) and ISRCs for every song; register them with Luminate.
- Open a Stripe account (consider Stripe Tax for US sales tax on digital goods), add the webhook above, set the secrets.
- Add the Turnstile site and set its keys.
- When Luminate sends the format: replace `luminateReport` and remove row 6 from docs/placeholders.md.

## How it works

Billboard's charts are built from **Luminate** data. Compass Store sales only count once they reach Luminate. There are two ways to get them there:

1. **Compass becomes a Luminate reporting store.**
   - Apply as an online store. Once approved, upload a weekly sales file by their deadline (for example 1pm Eastern on the Friday after a release week).
   - Their team tests a sample file first, then sends the file format.
   - Sales from our own store count as "direct-to-consumer", the same group as Bandcamp.
2. **Go through a company that already reports.**
   - Artist-sales platforms such as EVEN send sales to Luminate for you.
   - A distributor gets the music onto Apple and Amazon, whose sales already count.
   - This is faster, but the sales don't happen in Compass.

## What the Store needs first

- **Paid checkout.** Today copies come only from free claims, redeem codes (cards) and admin grants, and free copies never count. Real payments are needed (Stripe), with US billing addresses.
- **UPC per album and ISRC per song**, registered with Luminate (about 2–3 business days). Project metadata already has `upc` and `isrc` fields; Store releases don't carry them yet.
- **Price floor:** digital albums cost at least **$7.99** (2025 rules). The admin panel currently allows $0.
- **Redemption:** since 2025, a digital album sold on an artist's or store's own site only counts once the buyer redeems it. Being built now: albums arrive sealed and the buyer taps Open album, which the server records (branch `bh-seal`).
- **Bot protection:**
  - A captcha at checkout.
  - One copy per account (already enforced).
  - A store that sends bad data 3 times in 12 months gets at least a 90-day suspension.
- **Exclusive versions:** at most 4 store-exclusive digital versions per album, ever. This matters for numbered editions and alternate CD designs.
- **Redeem-code cards** look like Billboard's "Smart Media" albums. Those count only through Luminate-approved Smart Media vendors, which is a separate application for later.

## Compliance

- **Sales tax** on digital goods varies by US state; Stripe Tax can handle it.
- **Records:** keep receipts, refunds and an audit trail for every sale. Luminate audits the data.

## Who does what

**Claude builds:**
- Stripe checkout with a captcha
- UPC/ISRC fields with checks in the admin panel
- a warning for prices under $7.99
- redemption records
- a weekly Luminate report generator, built to their exact file format after approval

**The owner:**
- applies to Luminate with business details
- gets UPCs (GS1 or a distributor)
- opens a Stripe account

## Caveats

Some figures come from news coverage of the 2025 rule changes, and sources disagree on exact start dates. Luminate's full eligibility guide requires a login, so confirm the numbers when applying.

## Sources

- https://support.luminatedata.com/portal/en/kb/articles/become-a-data-provider
- https://support.luminatedata.com/portal/en/kb/articles/how-do-brick-mortar-and-online-retailers-apply-to-become-sales-reporters
- https://support.luminatedata.com/portal/en/kb/articles/how-do-i-get-my-music-tracked-by-luminate-data
- https://support.luminatedata.com/portal/en/kb/articles/what-are-the-weekly-deadlines-for-sales-to-be-reported
- https://help.even.biz/en/articles/10008076-how-do-i-get-my-sales-reported-to-the-billboard-charts
- https://americansongwriter.com/how-billboard-aims-to-stop-chart-manipulation-with-new-rules
- https://www.hypebot.com/bandcamp-changed-default-pricing-to-match-new-chart-rules/
- https://www.billboard.com/business/business-news/billboard-smart-media-albums-chart-eligible-sales-format-1236334638/
