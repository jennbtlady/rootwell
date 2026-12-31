import { randomBytes } from "node:crypto";
import { sql } from "drizzle-orm";
import type { OrgBranding } from "../branding";
import type { EventCheckoutRequest, EventInput, EventQuestionInput, TicketTypeInput } from "../schemas/events";
import { matchOrCreateDonor, recordOnlineGift, type OnlineDonor } from "./online";
import type { Tx } from "./types";

/**
 * Events and tickets (fundraising, the Mutt Strut stage, milestone 2).
 *
 * Staff set up events with their own claims (owners and admins change them, staff read and
 * check people in). Buying a ticket runs as the system actor for the event's organization:
 * the public checkout makes a pending order, and the Stripe webhook marks it paid, adds the
 * attendees and records one gift for the whole order, with the tickets' fair market value so
 * the receipt shows what is deductible.
 */


const cents = (v: unknown) => Math.round(Number(v ?? 0) * 100);
const money = (c: number) => (c / 100).toFixed(2);

async function lock(tx: Tx, key: string) {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${key}, 0))`);
}

const isUniqueViolation = (e: unknown) => {
  const code = (e as { code?: string }).code ?? (e as { cause?: { code?: string } }).cause?.code;
  return code === "23505";
};

async function canManage(tx: Tx, orgId: string): Promise<boolean> {
  const r = await tx.execute(sql`select app.has_role(${orgId}, '{owner,admin}') as ok`);
  return Boolean((r[0] as { ok: boolean }).ok);
}

/** "2027-05-15T09:00" in the organization's time zone. */
const local = (col: ReturnType<typeof sql>) => sql`to_char(${col} at time zone o.timezone, 'YYYY-MM-DD"T"HH24:MI')`;

// ---- staff: events

export type EventRow = {
  id: string;
  slug: string;
  title: string;
  description: string | null;
  startsAt: string;
  endsAt: string | null;
  locationName: string | null;
  locationAddress: string | null;
  onlineUrl: string | null;
  capacity: number | null;
  campaignId: string | null;
  publicOn: boolean;
  askDonation: boolean;
  walkersMakePages: boolean;
  headerImagePath: string | null;
  sold: number;
  checkedIn: number;
  revenue: string;
};

const eventSelect = sql`
  e.id, e.slug, e.title, e.description, ${local(sql`e.starts_at`)} as starts_at, ${local(sql`e.ends_at`)} as ends_at,
  e.location_name, e.location_address, e.online_url, e.capacity, e.campaign_id, e.public_on, e.ask_donation, e.walkers_make_pages, e.header_image_path,
  (select count(*) from event_attendees a where a.event_id = e.id)::int as sold,
  (select count(*) from event_attendees a where a.event_id = e.id and a.checked_in_at is not null)::int as checked_in,
  (select coalesce(sum(g.amount), 0) from gifts g join event_orders eo on eo.id = g.event_order_id where eo.event_id = e.id
     and g.gift_type not in ('soft_credit', 'pledge'))::text as revenue`;

const mapEvent = (r: Record<string, unknown>): EventRow => ({
  id: r.id as string,
  slug: r.slug as string,
  title: r.title as string,
  description: (r.description as string | null) ?? null,
  startsAt: r.starts_at as string,
  endsAt: (r.ends_at as string | null) ?? null,
  locationName: (r.location_name as string | null) ?? null,
  locationAddress: (r.location_address as string | null) ?? null,
  onlineUrl: (r.online_url as string | null) ?? null,
  capacity: r.capacity == null ? null : Number(r.capacity),
  campaignId: (r.campaign_id as string | null) ?? null,
  publicOn: Boolean(r.public_on),
  askDonation: Boolean(r.ask_donation),
  walkersMakePages: Boolean(r.walkers_make_pages),
  headerImagePath: (r.header_image_path as string | null) ?? null,
  sold: Number(r.sold),
  checkedIn: Number(r.checked_in),
  revenue: String(r.revenue),
});

export async function listEvents(tx: Tx, orgId: string): Promise<EventRow[]> {
  const r = await tx.execute(sql`select ${eventSelect} from events e join organizations o on o.id = e.org_id where e.org_id = ${orgId} order by e.starts_at desc`);
  return r.map((x) => mapEvent(x as Record<string, unknown>));
}

export type TicketTypeRow = TicketTypeInput & { id: string; sold: number };
export type QuestionRow = EventQuestionInput & { id: string };
export type EventDetail = EventRow & { ticketTypes: TicketTypeRow[]; questions: QuestionRow[] };

export async function getEvent(tx: Tx, orgId: string, id: string): Promise<EventDetail | null> {
  const r = await tx.execute(sql`select ${eventSelect} from events e join organizations o on o.id = e.org_id where e.org_id = ${orgId} and e.id = ${id}`);
  if (!r.length) return null;
  const types = await tx.execute(sql`
    select t.id, t.name, t.description, t.price::text, t.fair_market_value::text, t.quantity, ${local(sql`t.sales_start`)} as sales_start,
           ${local(sql`t.sales_end`)} as sales_end, t.sort_order, t.active,
           (select count(*) from event_attendees a where a.ticket_type_id = t.id)::int as sold
      from ticket_types t join organizations o on o.id = t.org_id where t.org_id = ${orgId} and t.event_id = ${id} order by t.sort_order, t.price`);
  const qs = await tx.execute(sql`select id, label, kind, choices, required, sort_order from event_questions where org_id = ${orgId} and event_id = ${id} order by sort_order, label`);
  return {
    ...mapEvent(r[0] as Record<string, unknown>),
    ticketTypes: types.map((x) => {
      const y = x as Record<string, unknown>;
      return {
        id: y.id as string, name: y.name as string, description: (y.description as string | null) ?? null, price: String(y.price), fairMarketValue: String(y.fair_market_value),
        quantity: y.quantity == null ? null : Number(y.quantity), salesStart: (y.sales_start as string | null) ?? null, salesEnd: (y.sales_end as string | null) ?? null,
        sortOrder: Number(y.sort_order), active: Boolean(y.active), sold: Number(y.sold),
      };
    }),
    questions: qs.map((x) => {
      const y = x as Record<string, unknown>;
      return { id: y.id as string, label: y.label as string, kind: y.kind as "text" | "choice", choices: (y.choices as string[]) ?? [], required: Boolean(y.required), sortOrder: Number(y.sort_order) };
    }),
  };
}

export type EventSaveResult = { ok: true; id: string } | { ok: false; reason: "forbidden" | "not_found" | "slug_taken" | "bad_campaign" | "bad_image" };

export async function saveEvent(tx: Tx, orgId: string, id: string | null, e: EventInput): Promise<EventSaveResult> {
  if (!(await canManage(tx, orgId))) return { ok: false, reason: "forbidden" };
  if (e.campaignId && !(await tx.execute(sql`select 1 from campaigns where id = ${e.campaignId} and org_id = ${orgId}`)).length) return { ok: false, reason: "bad_campaign" };
  if (e.headerImagePath && !e.headerImagePath.startsWith(`${orgId}/`)) return { ok: false, reason: "bad_image" };
  const tz = sql`(select timezone from organizations where id = ${orgId})`;
  try {
    await tx.execute(sql`savepoint ev`);
    const r = id
      ? await tx.execute(sql`
          update events set slug = ${e.slug}, title = ${e.title}, description = ${e.description ?? null},
                 starts_at = (${e.startsAt}::timestamp at time zone ${tz}), ends_at = (${e.endsAt ?? null}::timestamp at time zone ${tz}),
                 location_name = ${e.locationName ?? null}, location_address = ${e.locationAddress ?? null}, online_url = ${e.onlineUrl ?? null},
                 capacity = ${e.capacity ?? null}, campaign_id = ${e.campaignId ?? null}, public_on = ${e.publicOn}, ask_donation = ${e.askDonation},
                 walkers_make_pages = ${e.walkersMakePages}, header_image_path = ${e.headerImagePath ?? null}
           where org_id = ${orgId} and id = ${id} returning id`)
      : await tx.execute(sql`
          insert into events (org_id, slug, title, description, starts_at, ends_at, location_name, location_address, online_url, capacity, campaign_id, public_on, ask_donation, walkers_make_pages, header_image_path)
          values (${orgId}, ${e.slug}, ${e.title}, ${e.description ?? null}, (${e.startsAt}::timestamp at time zone ${tz}), (${e.endsAt ?? null}::timestamp at time zone ${tz}),
                  ${e.locationName ?? null}, ${e.locationAddress ?? null}, ${e.onlineUrl ?? null}, ${e.capacity ?? null}, ${e.campaignId ?? null},
                  ${e.publicOn}, ${e.askDonation}, ${e.walkersMakePages}, ${e.headerImagePath ?? null})
          returning id`);
    await tx.execute(sql`release savepoint ev`);
    if (!r.length) return { ok: false, reason: "not_found" };
    return { ok: true, id: (r[0] as { id: string }).id };
  } catch (err) {
    await tx.execute(sql`rollback to savepoint ev`);
    if (isUniqueViolation(err)) return { ok: false, reason: "slug_taken" };
    throw err;
  }
}

export async function saveTicketType(tx: Tx, orgId: string, eventId: string, id: string | null, t: TicketTypeInput): Promise<{ ok: boolean; id?: string }> {
  if (!(await canManage(tx, orgId))) return { ok: false };
  const tz = sql`(select timezone from organizations where id = ${orgId})`;
  const r = id
    ? await tx.execute(sql`
        update ticket_types set name = ${t.name}, description = ${t.description ?? null}, price = ${t.price}, fair_market_value = ${t.fairMarketValue},
               quantity = ${t.quantity ?? null}, sales_start = (${t.salesStart ?? null}::timestamp at time zone ${tz}),
               sales_end = (${t.salesEnd ?? null}::timestamp at time zone ${tz}), sort_order = ${t.sortOrder}, active = ${t.active}
         where org_id = ${orgId} and event_id = ${eventId} and id = ${id} returning id`)
    : await tx.execute(sql`
        insert into ticket_types (org_id, event_id, name, description, price, fair_market_value, quantity, sales_start, sales_end, sort_order, active)
        select ${orgId}, e.id, ${t.name}, ${t.description ?? null}, ${t.price}, ${t.fairMarketValue}, ${t.quantity ?? null},
               (${t.salesStart ?? null}::timestamp at time zone ${tz}), (${t.salesEnd ?? null}::timestamp at time zone ${tz}), ${t.sortOrder}, ${t.active}
          from events e where e.id = ${eventId} and e.org_id = ${orgId}
        returning id`);
  return r.length ? { ok: true, id: (r[0] as { id: string }).id } : { ok: false };
}

/** A ticket type that has sold stays (its guests keep it); it can be turned off instead. */
export async function deleteTicketType(tx: Tx, orgId: string, id: string): Promise<"ok" | "sold" | "not_found"> {
  if ((await tx.execute(sql`select 1 from event_attendees where org_id = ${orgId} and ticket_type_id = ${id} limit 1`)).length) return "sold";
  const r = await tx.execute(sql`delete from ticket_types where org_id = ${orgId} and id = ${id} and app.has_role(${orgId}, '{owner,admin}')`);
  return r.count > 0 ? "ok" : "not_found";
}

export async function saveQuestion(tx: Tx, orgId: string, eventId: string, id: string | null, q: EventQuestionInput): Promise<{ ok: boolean; id?: string }> {
  if (!(await canManage(tx, orgId))) return { ok: false };
  const choices = q.kind === "choice" ? q.choices : [];
  const arr = choices.length ? sql`array[${sql.join(choices.map((c) => sql`${c}`), sql`, `)}]::text[]` : sql`'{}'::text[]`;
  const r = id
    ? await tx.execute(sql`
        update event_questions set label = ${q.label}, kind = ${q.kind}::event_question_kind, choices = ${arr}, required = ${q.required}, sort_order = ${q.sortOrder}
         where org_id = ${orgId} and event_id = ${eventId} and id = ${id} returning id`)
    : await tx.execute(sql`
        insert into event_questions (org_id, event_id, label, kind, choices, required, sort_order)
        select ${orgId}, e.id, ${q.label}, ${q.kind}::event_question_kind, ${arr}, ${q.required}, ${q.sortOrder} from events e where e.id = ${eventId} and e.org_id = ${orgId}
        returning id`);
  return r.length ? { ok: true, id: (r[0] as { id: string }).id } : { ok: false };
}

export async function deleteQuestion(tx: Tx, orgId: string, id: string): Promise<boolean> {
  const r = await tx.execute(sql`delete from event_questions where org_id = ${orgId} and id = ${id} and app.has_role(${orgId}, '{owner,admin}')`);
  return r.count > 0;
}

// ---- staff: guests, check-in, report

export type Guest = {
  id: string;
  name: string;
  email: string | null;
  constituentId: string | null;
  ticketType: string;
  answers: Record<string, string>;
  buyerName: string;
  checkedInAt: string | null;
  code: string;
  /** Their live-auction bidder number, when the event has an auction. */
  bidderNumber: number | null;
};

export async function guestList(tx: Tx, orgId: string, eventId: string, q?: string | null): Promise<Guest[]> {
  const like = q?.trim() ? `%${q.trim().toLowerCase()}%` : null;
  const r = await tx.execute(sql`
    select a.id, a.name, a.email, a.constituent_id, t.name as ticket_type, a.answers, o.buyer_name, a.checked_in_at, a.checkin_code,
           (select b.number from auction_bidders b where b.attendee_id = a.id order by b.created_at limit 1) as bidder_number
      from event_attendees a join ticket_types t on t.id = a.ticket_type_id join event_orders o on o.id = a.order_id
     where a.org_id = ${orgId} and a.event_id = ${eventId}
       ${like ? sql`and (lower(a.name) like ${like} or lower(coalesce(a.email, '')) like ${like} or lower(o.buyer_name) like ${like})` : sql``}
     order by lower(a.name)`);
  return r.map((x) => {
    const y = x as Record<string, unknown>;
    return {
      id: y.id as string, name: y.name as string, email: (y.email as string | null) ?? null, constituentId: (y.constituent_id as string | null) ?? null,
      ticketType: y.ticket_type as string, answers: (y.answers as Record<string, string>) ?? {}, buyerName: y.buyer_name as string,
      checkedInAt: y.checked_in_at ? new Date(y.checked_in_at as string).toISOString() : null, code: y.checkin_code as string,
      bidderNumber: y.bidder_number == null ? null : Number(y.bidder_number),
    };
  });
}

/** Checks a guest in (or undoes it). Staff, by the guest's id or the code in their QR. */
export async function checkIn(tx: Tx, orgId: string, eventId: string, by: { id?: string; code?: string }, undo = false, userId?: string): Promise<Guest | null> {
  const r = await tx.execute(sql`
    update event_attendees set checked_in_at = ${undo ? null : sql`coalesce(checked_in_at, now())`}, checked_in_by = ${undo ? null : (userId ?? null)}
     where org_id = ${orgId} and event_id = ${eventId} and ${by.id ? sql`id = ${by.id}` : sql`checkin_code = ${by.code ?? ""}`}
     returning id`);
  if (!r.length) return null;
  const id = (r[0] as { id: string }).id;
  return (await guestList(tx, orgId, eventId)).find((g) => g.id === id) ?? null;
}

export type EventReport = {
  byType: { name: string; sold: number; revenue: string }[];
  tickets: number;
  checkedIn: number;
  orders: number;
  ticketRevenue: string;
  donations: string;
  total: string;
  deductible: string;
};

export async function eventReport(tx: Tx, orgId: string, eventId: string): Promise<EventReport> {
  const byType = await tx.execute(sql`
    select t.name, count(a.id)::int as sold, (count(a.id) * t.price)::text as revenue
      from ticket_types t left join event_attendees a on a.ticket_type_id = t.id
     where t.org_id = ${orgId} and t.event_id = ${eventId} group by t.id, t.name, t.price, t.sort_order order by t.sort_order, t.price`);
  const t = await tx.execute(sql`
    select (select count(*) from event_attendees where event_id = ${eventId} and org_id = ${orgId})::int as tickets,
           (select count(*) from event_attendees where event_id = ${eventId} and org_id = ${orgId} and checked_in_at is not null)::int as checked_in,
           (select count(*) from event_orders where event_id = ${eventId} and org_id = ${orgId} and status = 'paid')::int as orders,
           (select coalesce(sum(tickets_total), 0) from event_orders where event_id = ${eventId} and org_id = ${orgId} and status = 'paid')::text as ticket_revenue,
           (select coalesce(sum(donation), 0) from event_orders where event_id = ${eventId} and org_id = ${orgId} and status = 'paid')::text as donations,
           (select coalesce(sum(g.amount), 0) from gifts g join event_orders eo on eo.id = g.event_order_id where eo.event_id = ${eventId} and g.org_id = ${orgId}
              and g.gift_type not in ('soft_credit', 'pledge'))::text as total,
           (select coalesce(sum(coalesce(g.deductible_amount, g.amount)), 0) from gifts g join event_orders eo on eo.id = g.event_order_id where eo.event_id = ${eventId} and g.org_id = ${orgId}
              and g.gift_type not in ('soft_credit', 'pledge'))::text as deductible`);
  const x = t[0] as Record<string, unknown>;
  return {
    byType: byType.map((r) => ({ name: (r as { name: string }).name, sold: Number((r as { sold: number }).sold), revenue: String((r as { revenue: string }).revenue) })),
    tickets: Number(x.tickets), checkedIn: Number(x.checked_in), orders: Number(x.orders),
    ticketRevenue: String(x.ticket_revenue), donations: String(x.donations), total: String(x.total), deductible: String(x.deductible),
  };
}

// ---- public: the event page and buying tickets

export type PublicEvent = {
  id: string;
  orgId: string;
  orgName: string;
  slug: string;
  title: string;
  description: string | null;
  startsAt: string;
  endsAt: string | null;
  timezone: string;
  locationName: string | null;
  locationAddress: string | null;
  onlineUrl: string | null;
  headerImagePath: string | null;
  askDonation: boolean;
  walkersMakePages: boolean;
  campaignId: string | null;
  campaignSlug: string | null;
  capacityLeft: number | null;
  ticketTypes: { id: string; name: string; description: string | null; price: string; fairMarketValue: string; left: number | null }[];
  questions: { id: string; label: string; kind: "text" | "choice"; choices: string[]; required: boolean }[];
  stripeAccount: string | null;
  sample: boolean;
  branding: OrgBranding;
  logoPath: string | null;
};

export async function publicEvent(tx: Tx, slug: string): Promise<PublicEvent | null> {
  const r = await tx.execute(sql`select app.public_event(${slug}) as e`);
  return ((r[0] as { e: PublicEvent | null } | undefined)?.e ?? null) as PublicEvent | null;
}

export type PlacedOrder =
  | { ok: true; orderId: string; ticketsCents: number; fmvCents: number; donationCents: number; totalBeforeFeeCents: number }
  | { ok: false; reason: "sold_out" | "bad_ticket" | "missing_answer" | "bad_choice"; detail?: string };

/**
 * Holds the tickets for 30 minutes as a pending order, after checking each ticket type is on
 * sale and not sold out, and each guest answered the required questions. System actor.
 */
export async function placeOrder(tx: Tx, e: PublicEvent, req: EventCheckoutRequest, feeCoveredCents: (cents: number) => number): Promise<PlacedOrder & { feeCents?: number }> {
  await lock(tx, `event:${e.id}`);
  const fresh = await tx.execute(sql`select app.public_event(${e.slug}) as e`);
  const ev = (fresh[0] as { e: PublicEvent | null }).e;
  if (!ev) return { ok: false, reason: "bad_ticket" };
  const types = new Map(ev.ticketTypes.map((t) => [t.id, t]));
  const counts = new Map<string, number>();
  for (const t of req.tickets) {
    const type = types.get(t.ticketTypeId);
    if (!type) return { ok: false, reason: "bad_ticket" };
    counts.set(type.id, (counts.get(type.id) ?? 0) + 1);
    for (const q of ev.questions) {
      const a = t.answers[q.id]?.trim() ?? "";
      if (q.required && !a) return { ok: false, reason: "missing_answer", detail: q.label };
      if (a && q.kind === "choice" && !q.choices.includes(a)) return { ok: false, reason: "bad_choice", detail: q.label };
    }
  }
  for (const [id, n] of counts) {
    const left = types.get(id)!.left;
    if (left != null && n > left) return { ok: false, reason: "sold_out", detail: types.get(id)!.name };
  }
  if (ev.capacityLeft != null && req.tickets.length > ev.capacityLeft) return { ok: false, reason: "sold_out" };

  const ticketsCents = req.tickets.reduce((s, t) => s + cents(types.get(t.ticketTypeId)!.price), 0);
  const fmvCents = req.tickets.reduce((s, t) => s + cents(types.get(t.ticketTypeId)!.fairMarketValue), 0);
  const donationCents = ev.askDonation ? Math.round(req.donation * 100) : 0;
  const before = ticketsCents + donationCents;
  const totalCents = req.coverFee && before > 0 ? feeCoveredCents(before) : before;
  const guests = req.tickets.map((t) => ({
    ticketTypeId: t.ticketTypeId,
    name: t.name,
    email: t.email ?? null,
    answers: Object.fromEntries(ev.questions.filter((q) => t.answers[q.id]?.trim()).map((q) => [q.id, t.answers[q.id]!.trim()])),
  }));
  const r = await tx.execute(sql`
    insert into event_orders (org_id, event_id, buyer_name, buyer_email, guests, tickets_total, fair_market_value, donation, fee_covered, total)
    values (${ev.orgId}, ${ev.id}, ${req.buyer.name}, ${req.buyer.email}, ${JSON.stringify(guests)}::jsonb, ${money(ticketsCents)}, ${money(fmvCents)},
            ${money(donationCents)}, ${money(totalCents - before)}, ${money(totalCents)})
    returning id`);
  return { ok: true, orderId: (r[0] as { id: string }).id, ticketsCents, fmvCents, donationCents, totalBeforeFeeCents: before, feeCents: totalCents - before };
}

export async function setOrderSession(tx: Tx, orgId: string, orderId: string, sessionId: string): Promise<void> {
  await tx.execute(sql`update event_orders set checkout_session_id = ${sessionId} where org_id = ${orgId} and id = ${orderId}`);
}

const code = () => randomBytes(12).toString("base64url");

/**
 * Marks an order paid: the buyer becomes (or matches) a donor, each ticket becomes an attendee
 * with a check-in code, and the money becomes one gift with the tickets' fair market value.
 * A free order has no payment and no gift. Safe to run twice. System actor.
 */
export async function markOrderPaid(
  tx: Tx,
  orgId: string,
  orderId: string,
  payment: { chargeId: string; amountCents: number; feeCents: number; netCents: number; paidAt: number; donor: OnlineDonor } | null,
): Promise<{ created: boolean; giftId: string | null; buyerConstituentId: string | null; attendees: number } | null> {
  await lock(tx, `event-order:${orderId}`);
  const r = await tx.execute(sql`
    select o.*, e.campaign_id, e.title from event_orders o join events e on e.id = o.event_id where o.org_id = ${orgId} and o.id = ${orderId}`);
  if (!r.length) return null;
  const o = r[0] as Record<string, unknown>;
  if (o.status === "paid") return { created: false, giftId: (o.gift_id as string | null) ?? null, buyerConstituentId: (o.buyer_constituent_id as string | null) ?? null, attendees: 0 };

  const buyerDonor: OnlineDonor = payment?.donor.email ? payment.donor : { name: o.buyer_name as string, email: o.buyer_email as string, address: payment?.donor.address ?? null };
  const { constituentId: buyer } = await matchOrCreateDonor(tx, orgId, buyerDonor);
  let giftId: string | null = null;
  if (payment && payment.amountCents > 0) {
    const g = await recordOnlineGift(tx, orgId, {
      externalId: payment.chargeId, platform: "stripe", amountCents: payment.amountCents, feeCents: payment.feeCents, netCents: payment.netCents,
      feeCoveredCents: cents(o.fee_covered), paidAt: payment.paidAt, donor: buyerDonor, fundId: null, campaignId: (o.campaign_id as string | null) ?? null,
      constituentId: buyer, note: `Event: ${o.title as string}`, fairMarketValueCents: cents(o.fair_market_value), eventOrderId: orderId,
    });
    giftId = g.giftId;
  }

  const guests = (o.guests as { ticketTypeId: string; name: string; email: string | null; answers: Record<string, string> }[]) ?? [];
  const buyerEmail = String(o.buyer_email).toLowerCase();
  for (const guest of guests) {
    // A guest with their own email is their own donor record; the buyer's own ticket is the buyer.
    let constituentId: string | null = null;
    if (guest.email && guest.email.toLowerCase() !== buyerEmail) {
      constituentId = (await matchOrCreateDonor(tx, orgId, { name: guest.name, email: guest.email, address: null })).constituentId;
    } else if (guest.name.trim().toLowerCase() === String(o.buyer_name).trim().toLowerCase() || guest.email?.toLowerCase() === buyerEmail) {
      constituentId = buyer;
    }
    await tx.execute(sql`
      insert into event_attendees (org_id, event_id, order_id, ticket_type_id, constituent_id, name, email, answers, checkin_code)
      values (${orgId}, ${o.event_id as string}, ${orderId}, ${guest.ticketTypeId}, ${constituentId}, ${guest.name}, ${guest.email}, ${JSON.stringify(guest.answers)}::jsonb, ${code()})`);
  }
  await tx.execute(sql`
    update event_orders set status = 'paid', paid_at = now(), buyer_constituent_id = ${buyer}, gift_id = ${giftId}, guests = '[]'::jsonb
     where id = ${orderId}`);
  return { created: true, giftId, buyerConstituentId: buyer, attendees: guests.length };
}

/** What the buyer's ticket page shows: the event and each ticket with its check-in code. System actor. */
export type TicketView = {
  orgId: string;
  orgName: string;
  eventId: string;
  title: string;
  startsAt: string;
  timezone: string;
  locationName: string | null;
  locationAddress: string | null;
  onlineUrl: string | null;
  buyerName: string;
  buyerEmail: string;
  status: string;
  tickets: { name: string; ticketType: string; code: string; checkedIn: boolean }[];
  branding: OrgBranding;
  logoPath: string | null;
  walkersMakePages: boolean;
  campaignSlug: string | null;
};

export async function ticketView(tx: Tx, orgId: string, orderId: string): Promise<TicketView | null> {
  const r = await tx.execute(sql`
    select o.status, o.buyer_name, o.buyer_email, e.id as event_id, e.title, e.starts_at, org.timezone, e.location_name, e.location_address, e.online_url,
           org.name as org_name, org.branding, org.logo_path, e.walkers_make_pages, (select c.slug from campaigns c where c.id = e.campaign_id and c.public_on) as campaign_slug
      from event_orders o join events e on e.id = o.event_id join organizations org on org.id = o.org_id
     where o.org_id = ${orgId} and o.id = ${orderId}`);
  if (!r.length) return null;
  const x = r[0] as Record<string, unknown>;
  const t = await tx.execute(sql`
    select a.name, tt.name as ticket_type, a.checkin_code, a.checked_in_at is not null as checked_in
      from event_attendees a join ticket_types tt on tt.id = a.ticket_type_id where a.order_id = ${orderId} order by a.created_at`);
  return {
    orgId, orgName: x.org_name as string, eventId: x.event_id as string, title: x.title as string, startsAt: new Date(x.starts_at as string).toISOString(),
    timezone: x.timezone as string, locationName: (x.location_name as string | null) ?? null, locationAddress: (x.location_address as string | null) ?? null,
    onlineUrl: (x.online_url as string | null) ?? null, buyerName: x.buyer_name as string, buyerEmail: x.buyer_email as string, status: x.status as string,
    tickets: t.map((y) => ({ name: (y as { name: string }).name, ticketType: (y as { ticket_type: string }).ticket_type, code: (y as { checkin_code: string }).checkin_code, checkedIn: Boolean((y as { checked_in: boolean }).checked_in) })),
    branding: (x.branding as OrgBranding) ?? {}, logoPath: (x.logo_path as string | null) ?? null,
    walkersMakePages: Boolean(x.walkers_make_pages), campaignSlug: (x.campaign_slug as string | null) ?? null,
  };
}



/** A guest without their check-in code, for screens and downloads that do not need it. */
export function withoutCode(g: Guest): Omit<Guest, "code"> {
  const rest: Partial<Guest> = { ...g };
  delete rest.code;
  return rest as Omit<Guest, "code">;
}
