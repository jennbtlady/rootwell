import { boolean, index, integer, pgEnum, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { money, rowMeta, uuidPk } from "./_shared";
import { constituents } from "./constituents";
import { eventAttendees, events } from "./events";
import { organizations } from "./organizations";

/**
 * The live auction (docs/fundraising/live-auction.md): an auctioneer calls items at an event,
 * a recorder types each winning bidder number and amount, and winners pay afterward.
 */
export const auctionStatus = pgEnum("auction_status", ["setup", "open", "closed", "checked_out"]);
/** How winners pay: the card on file, a link to confirm and pay on their phone, or at the desk. */
export const auctionPayMode = pgEnum("auction_pay_mode", ["card_on_file", "winner_confirms", "desk"]);
/** Bidder numbers: given out in order, or typed by staff to match pre-printed paddles. */
export const auctionNumberMode = pgEnum("auction_number_mode", ["sequence", "manual"]);
export const auctionCheckoutStatus = pgEnum("auction_checkout_status", ["waiting", "paid", "declined", "canceled"]);
export const auctionPayMethod = pgEnum("auction_pay_method", ["card", "link", "desk"]);

export const auctions = pgTable(
  "auctions",
  {
    id: uuidPk(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    eventId: uuid("event_id")
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    payMode: auctionPayMode("pay_mode").notNull().default("card_on_file"),
    numberMode: auctionNumberMode("number_mode").notNull().default("sequence"),
    cardRequired: boolean("card_required").notNull().default(false),
    /** The next number given out in order. */
    nextNumber: integer("next_number").notNull().default(101),
    status: auctionStatus("status").notNull().default("setup"),
    ...rowMeta,
  },
  (t) => [uniqueIndex("auctions_event_uq").on(t.eventId)],
);

export const auctionBidders = pgTable(
  "auction_bidders",
  {
    id: uuidPk(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    auctionId: uuid("auction_id")
      .notNull()
      .references(() => auctions.id, { onDelete: "cascade" }),
    number: integer("number").notNull(),
    constituentId: uuid("constituent_id").references(() => constituents.id, { onDelete: "set null" }),
    attendeeId: uuid("attendee_id").references(() => eventAttendees.id, { onDelete: "set null" }),
    name: text("name").notNull(),
    email: text("email"),
    /** Stripe's ids for the saved card on the nonprofit's account. Never the card itself. */
    stripeCustomerId: text("stripe_customer_id"),
    stripePaymentMethodId: text("stripe_payment_method_id"),
    /** For staff to recognize the card: "Visa ending 4242". */
    cardLabel: text("card_label"),
    ...rowMeta,
  },
  (t) => [uniqueIndex("auction_bidders_number_uq").on(t.auctionId, t.number), index("auction_bidders_attendee_idx").on(t.attendeeId)],
);

export const auctionItems = pgTable(
  "auction_items",
  {
    id: uuidPk(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    auctionId: uuid("auction_id")
      .notNull()
      .references(() => auctions.id, { onDelete: "cascade" }),
    lotNumber: text("lot_number"),
    sortOrder: integer("sort_order").notNull().default(0),
    name: text("name").notNull(),
    description: text("description"),
    photoPath: text("photo_path"),
    donatedBy: text("donated_by"),
    fairMarketValue: money("fair_market_value").notNull().default(sql`0`),
    openingBid: money("opening_bid"),
    winningBidderId: uuid("winning_bidder_id").references(() => auctionBidders.id, { onDelete: "set null" }),
    winningAmount: money("winning_amount"),
    soldAt: timestamp("sold_at", { withTimezone: true }),
    /** Skipped by the auctioneer, or pulled from the auction. */
    skipped: boolean("skipped").notNull().default(false),
    ...rowMeta,
  },
  (t) => [index("auction_items_auction_idx").on(t.auctionId, t.sortOrder)],
);

/** Fund-a-need: a bidder raises their paddle at a level the auctioneer calls. */
export const auctionPledges = pgTable(
  "auction_pledges",
  {
    id: uuidPk(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    auctionId: uuid("auction_id")
      .notNull()
      .references(() => auctions.id, { onDelete: "cascade" }),
    bidderId: uuid("bidder_id")
      .notNull()
      .references(() => auctionBidders.id, { onDelete: "cascade" }),
    amount: money("amount").notNull(),
    levelLabel: text("level_label"),
    ...rowMeta,
  },
  (t) => [index("auction_pledges_auction_idx").on(t.auctionId)],
);

/** One per winner: their total, and how and whether it was paid. */
export const auctionCheckouts = pgTable(
  "auction_checkouts",
  {
    id: uuidPk(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    auctionId: uuid("auction_id")
      .notNull()
      .references(() => auctions.id, { onDelete: "cascade" }),
    bidderId: uuid("bidder_id")
      .notNull()
      .references(() => auctionBidders.id, { onDelete: "cascade" }),
    total: money("total").notNull(),
    fairMarketValue: money("fair_market_value").notNull(),
    status: auctionCheckoutStatus("status").notNull().default("waiting"),
    method: auctionPayMethod("method"),
    stripePaymentIntentId: text("stripe_payment_intent_id"),
    checkoutSessionId: text("checkout_session_id"),
    giftId: uuid("gift_id"),
    paidAt: timestamp("paid_at", { withTimezone: true }),
    lastError: text("last_error"),
    ...rowMeta,
  },
  (t) => [uniqueIndex("auction_checkouts_bidder_uq").on(t.auctionId, t.bidderId)],
);
