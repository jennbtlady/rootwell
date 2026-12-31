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
