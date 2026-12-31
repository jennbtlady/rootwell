import { boolean, index, integer, jsonb, pgEnum, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { money, rowMeta, uuidPk } from "./_shared";
import { campaigns } from "./coding";
import { constituents } from "./constituents";
import { organizations } from "./organizations";

/**
 * Events and tickets (fundraising, the Mutt Strut stage, milestone 2). An event has ticket
 * types, custom questions, orders (one checkout each) and attendees (one per ticket).
 */
export const eventQuestionKind = pgEnum("event_question_kind", ["text", "choice"]);
export const eventOrderStatus = pgEnum("event_order_status", ["pending", "paid", "canceled", "refunded"]);

export const events = pgTable(
  "events",
  {
    id: uuidPk(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    /** For a walk: the campaign walkers raise money for. Gifts and tickets are coded to it. */
    campaignId: uuid("campaign_id").references(() => campaigns.id, { onDelete: "set null" }),
    /** Public address: /e/{slug}. Unique across all organizations. */
    slug: text("slug").notNull(),
    title: text("title").notNull(),
    description: text("description"),
    startsAt: timestamp("starts_at", { withTimezone: true }).notNull(),
    endsAt: timestamp("ends_at", { withTimezone: true }),
    locationName: text("location_name"),
    locationAddress: text("location_address"),
    onlineUrl: text("online_url"),
    /** Most tickets the event can sell, across all ticket types. Empty means no limit. */
    capacity: integer("capacity"),
    headerImagePath: text("header_image_path"),
    publicOn: boolean("public_on").notNull().default(false),
    /** Offer "add a gift" at checkout. */
    askDonation: boolean("ask_donation").notNull().default(true),
    /** Milestone 3: a registrant also makes a fundraising page for the campaign. */
    walkersMakePages: boolean("walkers_make_pages").notNull().default(false),
    ...rowMeta,
  },
  (t) => [uniqueIndex("events_slug_uq").on(t.slug), index("events_org_starts_idx").on(t.orgId, t.startsAt)],
);

export const ticketTypes = pgTable(
  "ticket_types",
  {
    id: uuidPk(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    eventId: uuid("event_id")
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    description: text("description"),
    price: money("price").notNull(),
    /** What a guest receives in return (a meal, a T-shirt). The rest of the price is deductible. */
    fairMarketValue: money("fair_market_value").notNull().default(sql`0`),
    /** How many of this type can be sold. Empty means no limit of its own. */
    quantity: integer("quantity"),
    salesStart: timestamp("sales_start", { withTimezone: true }),
    salesEnd: timestamp("sales_end", { withTimezone: true }),
    sortOrder: integer("sort_order").notNull().default(0),
    active: boolean("active").notNull().default(true),
    ...rowMeta,
  },
  (t) => [index("ticket_types_event_idx").on(t.eventId, t.sortOrder)],
);

export const eventQuestions = pgTable(
  "event_questions",
  {
    id: uuidPk(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    eventId: uuid("event_id")
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    label: text("label").notNull(),
    kind: eventQuestionKind("kind").notNull().default("text"),
    choices: text("choices").array().notNull().default(sql`'{}'::text[]`),
    required: boolean("required").notNull().default(false),
    sortOrder: integer("sort_order").notNull().default(0),
    ...rowMeta,
  },
  (t) => [index("event_questions_event_idx").on(t.eventId, t.sortOrder)],
);

/**
 * One checkout. Made "pending" when the buyer starts paying, with the guests' details held
 * here (not in Stripe); made "paid" by the Stripe webhook, which then adds the attendees and
 * one gift for the whole order.
 */
export const eventOrders = pgTable(
  "event_orders",
  {
    id: uuidPk(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    eventId: uuid("event_id")
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    status: eventOrderStatus("status").notNull().default("pending"),
    buyerName: text("buyer_name").notNull(),
    buyerEmail: text("buyer_email").notNull(),
    buyerConstituentId: uuid("buyer_constituent_id").references(() => constituents.id, { onDelete: "set null" }),
    /** [{ ticketTypeId, name, email, answers: { questionId: answer } }], one per ticket, until paid. */
    guests: jsonb("guests").notNull().default(sql`'[]'::jsonb`),
    ticketsTotal: money("tickets_total").notNull(),
    fairMarketValue: money("fair_market_value").notNull(),
    donation: money("donation").notNull().default(sql`0`),
    feeCovered: money("fee_covered").notNull().default(sql`0`),
    total: money("total").notNull(),
    checkoutSessionId: text("checkout_session_id"),
    giftId: uuid("gift_id"),
    paidAt: timestamp("paid_at", { withTimezone: true }),
    ...rowMeta,
  },
  (t) => [index("event_orders_event_idx").on(t.eventId, t.status), uniqueIndex("event_orders_session_uq").on(t.checkoutSessionId)],
);

/** One per ticket: the guest, their answers, and their check-in. */
export const eventAttendees = pgTable(
  "event_attendees",
  {
    id: uuidPk(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    eventId: uuid("event_id")
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    orderId: uuid("order_id")
      .notNull()
      .references(() => eventOrders.id, { onDelete: "cascade" }),
    ticketTypeId: uuid("ticket_type_id")
      .notNull()
      .references(() => ticketTypes.id, { onDelete: "no action" }),
    constituentId: uuid("constituent_id").references(() => constituents.id, { onDelete: "set null" }),
    name: text("name").notNull(),
    email: text("email"),
    answers: jsonb("answers").notNull().default(sql`'{}'::jsonb`),
    /** Printed in the ticket's QR code. Random and unguessable. */
    checkinCode: text("checkin_code").notNull(),
    checkedInAt: timestamp("checked_in_at", { withTimezone: true }),
    checkedInBy: uuid("checked_in_by"),
    ...rowMeta,
  },
  (t) => [
    uniqueIndex("event_attendees_code_uq").on(t.checkinCode),
    index("event_attendees_event_idx").on(t.eventId),
    index("event_attendees_order_idx").on(t.orderId),
  ],
);
