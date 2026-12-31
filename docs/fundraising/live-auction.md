# Fundraising: the live auction

Plan, 2026-12-31. Data changes approved by Jenn the same day. Part 1 is built (branch `auction/live`); part 2 is next. The brief (`docs/fundraising/brief.md`) left the auction for
its own brief after a real event; Jenn chose to start with a live auction run by an
auctioneer, which is narrower and more reliable than bidding on phones.

## What it does

An auction is part of an event (for example, a brunch). Guests register, get a bidder
number, and may add a card. Staff keep a list of items in the order the auctioneer will call
them. During the auction, a recorder on a tablet types each item's winning bidder number and
amount. Afterward, each winner pays their total, and every result lands in the donor records
with a receipt that shows the deductible part.

### Before the event

- Registration (with or without a ticket) gives each guest a bidder number. Couples can share
  one. Guests can also be added at the door on a phone or tablet.
- Check-in shows each guest's bidder number, so staff can hand over a paddle.
- Items: lot number, name, description, photo, who donated it, fair market value, an optional
  opening bid, and the order they are called. A printable catalog, and an optional public
  page to browse items before the event.

### During the auction: the recorder's screen

- One item at a time, large: the recorder types the winning bidder number and the amount,
  checks the name that appears, and saves. The next item comes up.
- Fix a result, skip an item, or come back to it. A running total for the night.
- Fund-a-need (paddle raise): the auctioneer calls a level ("$500 to feed the kennels for a
  month") and the recorder taps each bidder number that goes up. These are gifts with nothing
  received in return, so they are fully deductible.

### Checkout

- Each winner's total: items plus fund-a-need pledges.
- Paid by the card on file, by a pay link sent to the winner, or at the desk.
- Receipts: amount paid, value received (the items' fair market value), and the deductible
  part. Everything is coded to the event and its campaign.

## Settings, chosen per auction (Jenn, 2026-12-31)

Each of these is a setting on the auction, so every event can run its own way.

| Setting | Choices | Default |
|---|---|---|
| How winners pay | Staff press "Charge winners" and each total goes on the card on file; or each winner gets a link to confirm and pay their total on their phone; or pay at the desk | Charge the card on file. Winners with no card get a pay link. |
| Bidder numbers | Given out in order (101, 102, and so on); or typed by staff to match pre-printed paddles | Given out in order, and staff can change any number |
| Card to bid | Required to get a bidder number; or optional, and those without one pay by link or at the desk | Optional, with a reminder at registration that adding a card makes checkout faster |

A card declined at checkout always falls back to a pay link or the desk, whatever the
settings.

## Data changes (approved by Jenn, 2026-12-31)

1. **`auctions`**: one per event: its settings (how winners pay, bidder numbers, card to
   bid), the next bidder number, and whether bidding is open, closed or checked out.
2. **`auction_bidders`**: a bidder number for one guest at one auction, linked to their donor
   record and their event attendee, with the saved card's Stripe customer and payment method
   ids (never the card itself).
3. **`auction_items`**: lot number, name, description, photo, donated by, fair market value,
   opening bid, the order called, and the result: winning bidder and amount.
4. **`auction_pledges`**: fund-a-need: bidder, amount, and the level called.
5. **`auction_checkouts`**: one per winner: total, how it was paid, status (waiting, paid,
   declined), and the gift it became. Gifts get `auction_checkout_id`.

The `auction` module already exists (fundraising Phase 1), so turning it on per
organization works like Events.

## Stripe

- Saving a card uses Stripe Checkout in "setup" mode on the nonprofit's own Stripe account
  (Standard, as decided). Stripe keeps the card; Rootwell keeps only Stripe's ids for it.
- Charging later uses Stripe's charge for a card on file, made by staff after the auction.
  Sometimes a bank asks the cardholder to confirm such a charge; that winner gets a pay link.
- Each winner's charge is one gift with the items' fair market value, like an event order.

## Build plan

Two pull requests:

1. Auctions, bidders and bidder numbers (with check-in), items and their order, the recorder's
   screen, and fund-a-need.
2. Saving cards, checkout in all three ways, receipts, the night's report, and the
   auction-results import the brief asked for (for organizations still using another app).

Each with the usual: isolation tests, a seed for the sample organization, browser tests on a
tablet and a phone, and docs.

### Part 1, as built

- **Screens.** Each event gets two more tabs when the auction module is on: Auction (status,
  settings, bidders, items in calling order) and Recorder (one item at a time, large fields
  for a tablet, the bidder's name shown before saving, Skip and Clear result, fund-a-need).
- **Who can do what.** Staff add bidders and items, record results, take paddles, and open or
  close bidding. Only owners and admins add the auction, change its settings, or delete items.
  A won item cannot be deleted. Once an auction is checked out (part 2) its results are final.
- **Bidder numbers.** In order, from the auction's next number (101 by default), skipping any
  number already typed by hand. Or typed by staff, to match pre-printed paddles. A guest from
  the event's list keeps their donor record; a walk-in is matched or added by email.
- **Saved-card ids** are stored but cannot be read by anyone signed in. Part 2 adds a narrow
  reader for charging.
- **Sample organization:** a "Spring Supper and Auction" with three items, two bidders, one item
  won and one fund-a-need paddle.
- **Tests:** `packages/api/test/auction.test.ts`, route-matrix entries, and
  `apps/web/e2e/fundraising-auction.spec.ts` (the recorder on a 1024 by 768 tablet).

## Not in this plan

- Bidding on phones (silent or online auctions), outbid texts, and raffles. Raffles are
  regulated as gambling in many states.
- Sales tax on auction items, which some states charge. Noted for the organization's
  accountant.
