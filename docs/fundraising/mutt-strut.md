# Fundraising: the Mutt Strut stage (brief Phases 3 and 4)

Brief: `docs/fundraising/brief.md`, Phases 3 and 4. Built as one stage because Mutt Strut
comes first (Jenn, 2026-11-11): a walker buys their entry and makes a fundraising page in
one flow.

Done when (both phases): a supporter can make a page, join a team and share it; a donor can
give through it; the organization sees the gift credited to the donor, the fundraiser and the
team; and KVHS could run Mutt Strut registration and check-in end to end in test mode.

## Plan: three milestones, one pull request each

1. **People raising money for you.** Public campaign pages with a story, image, goal and
   progress bar; supporters make their own page and start or join a team; leaderboards;
   moderation; the supporter's own page to see their total and share; gifts credited to the
   fundraiser and the team; the year-round "Fundraise for us" campaign.
2. **Events and tickets.** Events, ticket types with fair market value, a donation at
   checkout, each guest's details and custom questions, guest list with export, check-in on a
   phone by name search or QR code, and event reports.
3. **The walk flow.** One checkout that buys the entry and makes the fundraising page, the
   Mutt Strut sample data, the event-night load test, and the end-to-end check.

## Data changes (approved by Jenn, 2026-12-31)

Peer fundraising:

1. **`campaigns` grows a public side** rather than a second kind of campaign: a web address,
   story, header image, "on the web" switch, leaderboard switch, approve-first switch,
   year-round switch, and the fund gifts go to. Gifts through a campaign already carry its
   `campaign_id`, so reports keep working.
2. **`fundraiser_pages`**: one supporter's page under a campaign. The supporter is a donor
   record (`constituent_id`), with a web address, title, story, photo, goal, team, and status
   (waiting for approval, live, hidden).
3. **`fundraiser_teams`**: name, web address, goal, captain.
4. **Gifts and monthly gifts get `fundraiser_page_id`.** The team comes from the page. The
   donor stays the donor; the fundraiser is credited, not given the gift.

Events:

5. **`events`**: title, web address, description, start and end, place or online link,
   capacity, "on the web" switch, a donation at checkout on or off, the campaign it belongs to
   (for a walk), and "walkers make a fundraising page" on or off.
6. **`ticket_types`**: name, price, fair market value, how many, sale dates.
7. **`event_questions`**: the custom questions (text or a choice), required or not.
8. **`event_orders`**: one checkout: buyer, tickets, donation, total, Stripe payment, status.
   Each order is also one gift, with the tickets' fair market value, so the receipt shows the
   deductible part. Gifts get `event_order_id`.
9. **`event_attendees`**: one per ticket: the guest (matched to a donor record), their
   answers, a check-in code for the QR, and when and by whom they were checked in.

New storage: none. Photos use the existing public image folder of each organization.

## Decisions (Jenn, 2026-12-31)

- **Supporters have accounts.** A walker or birthday fundraiser signs up with their email and
  a password (or a sign-in link) and comes back to their own dashboard. They are not staff:
  they see only their own pages and teams, never the organization's donor records. Each
  fundraiser page records the account that owns it (`owner_user_id`).
- **Pages go live right away** by default. Staff can edit or hide any page, and can switch a
  campaign to approve-first.
- **Three milestones,** each its own pull request, as above.

## Milestone 1 built: people raising money for you (2026-12-31)

| Brief item | Where | Status |
|---|---|---|
| Campaigns with goal, dates, story, image, progress bar | Fundraising, Campaigns; public page `/c/<address>`; `campaigns` public columns | Built. Staff put a campaign on the web with a web address. The header image field is stored; uploading one from the screen comes with milestone 3. |
| Supporters make a page in a few steps; it matches or makes a donor record | `/fundraise/start/<campaign>`; `createSupporterPage` in `packages/core/src/services/peer.ts` | Built. Name, title, goal, story, photo, team. Matched by name and email, like online gifts. |
| Teams: start or join; team totals | `/t/<address>`; `fundraiser_teams` | Built. A team's total is the sum of its members' pages. A gift on a team page is credited to the captain's page. |
| Leaderboards, which can be turned off | The campaign's public page | Built. Top 10 pages and team totals. |
| Year-round campaign | "Year-round" switch on a campaign | Built: no end date shown, and a line inviting birthday, memorial and challenge pages. |
| Moderation: approve, edit or hide; approve-first or publish-immediately per campaign | Fundraising, Campaigns, one campaign | Built. Pages go live right away by default. Staff approve, hide and put back pages and teams; the API also lets staff fix a page's title, story and goal. |
| Supporter dashboard: total, donors, share link, suggested messages | `/fundraise` and `/fundraise/pages/<id>` | Built, with copy buttons. Supporters get an email for each gift. |
| Each gift credits the donor, the fundraiser and the team; staff see each fundraiser's total and the donors they brought in | `gifts.fundraiser_page_id`; the Fundraisers table | Built. New donors are marked. Refunds come off the page's total. |

### Supporter accounts

A supporter signs up with the ordinary sign-up page, from a campaign's "Start your fundraising
page" button, and comes back to it after signing in. They hold no membership in any
organization: the database lets them read and edit only the pages they own
(`owner_user_id`) and the teams they captain, and change only their words, photo, goal and
team. New pages and teams, and the totals and donor lists a supporter sees, run as the system
actor for the campaign's organization after the API checks the supporter owns the page.
Public pages show donors as first name and last initial, never amounts.

Supporter photos go into the organization's public image folder, named for the supporter's
account (`{org}/s-{user}-{random}`); a storage rule allows nothing else.

### Seed

The sample organization (a food pantry) has its Spring appeal on the web as a walk, with two
fundraiser pages on team "Shelf Stockers", and its two sample online gifts (and a refund)
credited to them. It has the people-raising-money module turned on.

### Tests

- `packages/api/test/peer.test.ts`: the module gate, putting a campaign on the web, pages and
  teams, supporters kept to their own pages and out of donor records, gifts credited to page
  and team, the "new gift" email, staff totals and new donors, approve-first, hiding, refunds,
  taking a campaign off the web.
- `packages/api/test/routes.test.ts`: the new staff routes refuse another organization.
- `packages/db/test/billing.test.ts`: the sample organization's walk.
- `apps/web/e2e/fundraising-peer.spec.ts`: owner, supporter on a phone, donor on a phone, the
  supporter's dashboard and staff moderation, with accessibility scans.

### Also fixed

- Signing in from a link that needs it (a supporter's "start your page") now returns there.
  The server sent anyone already signed in from the sign-in page to `/app`, and the sign-in
  form's own refresh reached it first.
- Refund entries now carry the fundraiser credit of the gift they reverse.

### Rollback

Migration `0016_peer_fundraising`: drop `fundraiser_pages`, `fundraiser_teams`, the
`fundraiser_page_status` type, the new `campaigns` columns, and `fundraiser_page_id` on `gifts`
and `recurring_plans`. In `custom/0021_peer.sql` and `0100_peer_privileges.sql`: drop the
`app.public_campaign`, `app.public_fundraiser_page`, `app.public_team`, `app.raised_for_*`,
`app.public_name`, `app.supporter_*_names`, `app.fundraiser_owner`, `app.guard_fundraiser_*` and
`app.sample_team_pages` functions and their triggers, and the two `branding_supporter_*`
storage policies.

## Milestone 2 built: events and tickets (2026-12-31)

| Brief item | Where | Status |
|---|---|---|
| Events with date, place or online, description, capacity | Fundraising, Events; public page `/e/<address>`; `events` | Built. Times are typed and shown in the organization's time zone. |
| Ticket types with price, quantity and sale dates, and fair market value | Event setup, Tickets; `ticket_types` | Built. The value received cannot be more than the price. Sale dates are stored and honored; the setup screen sets price, value and quantity (sale dates from the API for now). A ticket that has sold is turned off, never deleted. |
| A gift at checkout | Event setup switch; `event_orders.donation` | Built, with "cover the card fee". |
| Each guest's details and custom questions | `event_questions`; one form per ticket at checkout | Built: text or pick-from-a-list, required or not. A guest with their own email becomes a donor record. |
| Receipts with the deductible part | The order's gift has `fair_market_value` and `deductible_amount` | Built. A $75 ticket with a $30 meal shows $45 deductible. The receipt states the value received. |
| Guest list with export | Event, Guests | Built: search, check in, and a download with every answer. |
| Check-in on a phone by name or QR code | Event, Check-in; the ticket page `/tickets/<link>` | Built. Each ticket's QR code opens the event's check-in screen with its code, which checks that guest in for signed-in staff. |
| Event reports | Event, Report | Built: tickets by type, ticket money, gifts, total after refunds, deductible part, and how many came. |

### How buying works

The checkout holds the tickets for 30 minutes as a pending order, with each guest's details
kept in Rootwell (not in Stripe). Stripe's webhook marks the order paid: each ticket becomes
an attendee with an unguessable check-in code, the buyer becomes (or matches) a donor, and
the whole order becomes one gift with the tickets' fair market value. Free tickets need no
payment. The buyer gets a ticket email with a private link to their tickets, signed like the
monthly donor link, and the usual receipt for any money.

Capacity counts paid tickets and checkouts started in the last 30 minutes, so two people
cannot buy the last ticket at once.

### Library added

`qrcode` (MIT, version 1.5.4) draws the check-in codes on the ticket page.

### Seed

The sample organization has the events module and a "Pantry 5K Walk" on the web: a Walker
ticket ($25, with a $10 T-shirt), a free Volunteer ticket, a T-shirt question, and two
volunteers registered.

### Tests

- `packages/api/test/events.test.ts`: the module gate, setup permissions, the public page,
  refused orders (missing answer, wrong choice, too many), a paid order with a gift and its
  deductible part on the receipt, held tickets, free tickets, the ticket link, guest search,
  download, check-in by name and code, the report, and a refund.
- `packages/api/test/routes.test.ts`: the event routes refuse another organization.
- `packages/db/test/billing.test.ts`: the sample walk event.
- `apps/web/e2e/fundraising-events.spec.ts`: setup, a buyer on a phone, the ticket page with
  codes, check-in by name and by code, and the report, with accessibility scans.

### Rollback

Migration `0017_events`: drop `event_attendees`, `event_orders`, `event_questions`,
`ticket_types`, `events`, the `event_question_kind` and `event_order_status` types, and
`gifts.event_order_id`. From `custom/0022_events.sql`: drop `app.public_event`,
`app.tickets_taken` and `app.sample_walk_event` and its trigger.

## Milestone 3 built: the walk flow (2026-12-31)

| Item | Where | Status |
|---|---|---|
| Buy the entry and make a fundraising page in one flow | Event checkout, "I'll raise money too"; `/fundraise/start/<campaign>?order=<link>` | Built. For an event linked to a campaign on the web, with "Walkers make a fundraising page" on. After paying, the walker goes straight to sign-up (name and email filled in from their order), then to their page form, titled "<First name> walks for <organization>". One press makes the page. |
| Header photos for campaigns and events | Campaign public page and event setup | Built. Owners and admins with two-step sign-in (the storage rules). |
| Ticket sale dates on the setup screen | Event setup, Tickets | Built. |
| Event-night load test | `pnpm --filter @maple/api load-test:event` | Built and run. See below. |
| End-to-end check | `apps/web/e2e/fundraising-walk.spec.ts` | A walker on a phone registers, signs up and makes their page in one flow; a friend gives; staff check the walker in. |

The order's signed ticket link carries the walker from payment to their page. It is only
honored for its own organization's campaign, and it only fills in the walker's name and
email: it never signs anyone in.

### Event-night load test (2026-12-31, local database)

| Run | Result |
|---|---|
| 150 buyers, 20 at a time, capacity 120 | 100 bought, 50 turned away by the per-page limit. Checkout start: p50 52 ms, p95 104 ms. Payment recorded: p50 120 ms, p95 150 ms. No errors. |
| 90 buyers, 30 at a time, capacity 60 | 60 bought, 30 told "sold out". No overselling. Every paid order has its gift. |
| After raising the event limit to 600: 300 buyers, 25 at a time, capacity 250 | 250 bought, 50 told "sold out", none turned away. Checkout start: p50 68 ms, p95 124 ms. Payment recorded: p50 145 ms, p95 176 ms. No overselling, no errors. |

**Finding and decision:** the card-testing limit of 100 checkouts per page per 10 minutes
(`RATE_LIMITS.checkoutPage`, launch review) turned real buyers away when more than 100 people
bought in 10 minutes, as on a walk morning. Jenn chose (2026-12-31) a separate limit of 600
per 10 minutes for event and campaign pages (`checkoutBusyPage`); giving pages keep 100. The
per-visitor limit, the bot check and the spike warning still apply.

### Not built

- A separate demo shelter (the brief's "fictional shelter"). The sample organization (a food
  pantry) shows every part of this stage instead: a walk on the web with fundraiser pages, a
  team, gifts, a refund, tickets and registered volunteers.
