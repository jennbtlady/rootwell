# Changelog

What changed, newest first, in plain language. Details live in `docs/`.

## Live auction, part 1 (2026-12-31, branch `auction/live`)

- **An auction for any event**, with the auction module: an owner picks how winners pay, how
  bidder numbers are given, and whether a card is required to bid.
- **Bidder numbers** for every guest in one press, or one at a time at the door. They show on
  the Check-in tab too.
- **Items** in the order the auctioneer calls them, with each item's value for receipts.
- **The recorder's screen** for a tablet: type the winning number and amount, check the name,
  save, and the next item comes up. Fund-a-need paddles on the same screen, with a running total.
- Paying for what you won comes in part 2. See `docs/fundraising/live-auction.md`.

## The walk, end to end (2026-12-31, branch `fundraising/walk-flow`)

- **Register and raise money in one go.** For a walk linked to a campaign, a walker buys
  their entry, then goes straight on to making their fundraising page, with their name and
  email already filled in.
- **Header photos** for campaign and event pages.
- **Ticket sale dates** on the event setup screen.
- **An event-night load test.** No ticket sells twice past capacity; see
  `docs/fundraising/mutt-strut.md` for the timings and one limit to decide on.

## Events and tickets (2026-12-31, branch `fundraising/events`)

- **Events.** Fundraising, Events: date, place or online link, capacity, and a page on the web.
- **Tickets** with a price, how many, and the value of what a guest receives (a meal, a
  T-shirt), so receipts show the part that is a tax-deductible gift.
- **Buying tickets** on a phone: one form per guest with your own questions (T-shirt size,
  meal), and a gift at checkout. Free tickets need no payment.
- **Ticket emails** with a private link to each guest's QR code.
- **Check-in at the door** from a phone or tablet: scan a ticket with the camera, or find a
  guest by name.
- **Guest list download** and an **event report**: tickets sold, money in, gifts, who came.

See `docs/fundraising/mutt-strut.md`.

## People raising money for you (2026-12-31, branch `fundraising/mutt-strut`)

- **Campaigns on the web.** Fundraising, Campaigns: put a campaign on the web with its own
  page, story, goal and progress bar.
- **Supporters make their own pages,** alone or in teams, from the campaign's page. They sign
  up with their own account and see only their own pages.
- **Leaderboards and team totals,** which you can turn off.
- **Every gift through a supporter's page** is credited to the donor, the supporter and their
  team. You see each supporter's total and the new donors they brought in.
- **Moderation.** Pages go live right away, or wait for your approval if you choose. Hide or
  put back any page.
- **Supporters get an email** for each gift on their page, and a page of their own with their
  total, their donors and words to share.

See `docs/fundraising/mutt-strut.md`.

## CRM and Fundraising, two sides of the app (2026-11-12, branch `fundraising/app-switch`)

- **A switch in the header** reads "CRM | Fundraising", for organizations with online giving.
- **Fundraising has its own menu:** Overview (setup steps, money raised online, monthly
  donors, the latest online gifts) and Giving pages (with Animals to sponsor).
- **Settings keeps the one-time setup** under "Fundraising setup": Public page look and
  Online receipts. Old links to giving pages in Settings still work.

See `docs/navigation.md` and the decision in `docs/navigation-standard.md`.

## Fundraising Phase 2: Donations (2026-11-12, branch `fundraising/phase-2-donations`)

- **Refunds keep the books right.** A refund in Stripe adds a matching negative entry on the
  refund day. The gift stays as it was. Totals net out; refunds never count as gifts.
- **Disputes** show on Data Health with the date to answer by. A lost dispute is reversed
  the same way.
- **Automatic receipts.** Every online gift gets an email receipt with what the IRS asks
  for, from your organization's name. It counts as the thank-you. Settings, Online receipts.
- **Sponsor an animal.** Settings, Animals to sponsor. Giving pages can show them, and the
  gift goes to the animal's fund.
- **In honor or memory.** Donors can name a person or pet, and ask you to email someone.
  That email leaves out the amount.
- **A message box** on giving pages, when you turn it on.
- **Monthly donors** can change their card or stop, from a private link in their receipt.
- **A warning email** to owners and admins when a giving page suddenly gets far more
  checkouts than usual.

See `docs/fundraising/phase-2.md`.

## Fundraising Phase 1: Foundation (2026-11-11, branch `fundraising/phase-1-foundation`)

- **Modules.** Each organization has a set of modules. Everyone has Donations. People raising
  money for you, and Events, come next and are turned on by Noble Maple for now.
- **Stripe status.** A Stripe account that still owes Stripe details shows "Needs more
  information", with a button to finish setup and one to check again. Giving pages take gifts
  only once Stripe is ready.
- **Your brand on giving pages.** Settings, Public page look: colors, logo and a header photo,
  with a live preview and warnings when colors are hard to read.
- **Giving form on your own website.** Each giving page has a copy-and-paste code for
  WordPress or any website. Payment opens on Stripe's secure page.
- **Security headers** from the launch review, on every page.

See `docs/fundraising/phase-1.md`.

## Launch readiness (2026-11-11, pull request #1)

- Two-step sign-in is required by the API, not only by the pages, and for every download.
- The Stripe stand-ins can never run in production.
- Rate limits on public pages and bulk email, and a bot check on public forms.
- Imports stay fast on a brand-new database.
- CI runs the browser tests on the dev server, with every key they need.

See `docs/phase-6.md` and `docs/rate-limits.md`.
