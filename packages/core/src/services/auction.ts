import { sql } from "drizzle-orm";
import type { AuctionItemInput, AuctionSettingsInput, BidderInput } from "../schemas/auction";
import { matchOrCreateDonor } from "./online";
import type { Tx } from "./types";

/**
 * The live auction (docs/fundraising/live-auction.md), part 1: the auction and its settings,
 * bidders and their numbers, items and their order, the recorder's results, and fund-a-need.
 * Staff run the night with their own claims; owners and admins set the auction up.
 */

const num = (v: unknown) => (v == null ? null : String(v));

async function role(tx: Tx, orgId: string, roles: string): Promise<boolean> {
  const r = await tx.execute(sql`select app.has_role(${orgId}, ${roles}::text[]) as ok`);
  return Boolean((r[0] as { ok: boolean }).ok);
}

export type Auction = {
  id: string;
  eventId: string;
  payMode: "card_on_file" | "winner_confirms" | "desk";
  numberMode: "sequence" | "manual";
  cardRequired: boolean;
  nextNumber: number;
  status: "setup" | "open" | "closed" | "checked_out";
};

const mapAuction = (r: Record<string, unknown>): Auction => ({
  id: r.id as string,
  eventId: r.event_id as string,
  payMode: r.pay_mode as Auction["payMode"],
  numberMode: r.number_mode as Auction["numberMode"],
  cardRequired: Boolean(r.card_required),
  nextNumber: Number(r.next_number),
  status: r.status as Auction["status"],
});

export async function getAuction(tx: Tx, orgId: string, eventId: string): Promise<Auction | null> {
  const r = await tx.execute(sql`select * from auctions where org_id = ${orgId} and event_id = ${eventId}`);
  return r.length ? mapAuction(r[0] as Record<string, unknown>) : null;
}

/** Adds an auction to an event, with the default settings. Owners and admins. */
export async function createAuction(tx: Tx, orgId: string, eventId: string): Promise<Auction | "forbidden" | "no_event"> {
  if (!(await role(tx, orgId, "{owner,admin}"))) return "forbidden";
  if (!(await tx.execute(sql`select 1 from events where id = ${eventId} and org_id = ${orgId}`)).length) return "no_event";
  await tx.execute(sql`insert into auctions (org_id, event_id) values (${orgId}, ${eventId}) on conflict (event_id) do nothing`);
  return (await getAuction(tx, orgId, eventId))!;
}

export async function saveAuctionSettings(tx: Tx, orgId: string, auctionId: string, s: AuctionSettingsInput): Promise<boolean> {
  if (!(await role(tx, orgId, "{owner,admin}"))) return false;
  const r = await tx.execute(sql`
    update auctions set pay_mode = ${s.payMode}::auction_pay_mode, number_mode = ${s.numberMode}::auction_number_mode, card_required = ${s.cardRequired},
           next_number = coalesce(${s.nextNumber ?? null}::int, next_number)
     where org_id = ${orgId} and id = ${auctionId} and status <> 'checked_out'`);
  return r.count > 0;
}

/** Opens or closes bidding. Staff can, on the night. */
export async function setAuctionStatus(tx: Tx, orgId: string, auctionId: string, status: "setup" | "open" | "closed"): Promise<boolean> {
  const r = await tx.execute(sql`update auctions set status = ${status}::auction_status where org_id = ${orgId} and id = ${auctionId} and status <> 'checked_out'`);
  return r.count > 0;
}

// ---- bidders

export type Bidder = {
  id: string;
  number: number;
  name: string;
  email: string | null;
  constituentId: string | null;
  attendeeId: string | null;
  cardLabel: string | null;
  itemsWon: number;
  itemsTotal: string;
  pledgesTotal: string;
  total: string;
};

export async function listBidders(tx: Tx, orgId: string, auctionId: string): Promise<Bidder[]> {
  const r = await tx.execute(sql`
    select b.id, b.number, b.name, b.email, b.constituent_id, b.attendee_id, b.card_label,
           (select count(*) from auction_items i where i.winning_bidder_id = b.id)::int as items_won,
           (select coalesce(sum(i.winning_amount), 0) from auction_items i where i.winning_bidder_id = b.id)::text as items_total,
           (select coalesce(sum(p.amount), 0) from auction_pledges p where p.bidder_id = b.id)::text as pledges_total
      from auction_bidders b where b.org_id = ${orgId} and b.auction_id = ${auctionId}
     order by b.number`);
  return r.map((x) => {
    const y = x as Record<string, unknown>;
    const items = String(y.items_total);
    const pledges = String(y.pledges_total);
    return {
      id: y.id as string, number: Number(y.number), name: y.name as string, email: (y.email as string | null) ?? null,
      constituentId: (y.constituent_id as string | null) ?? null, attendeeId: (y.attendee_id as string | null) ?? null, cardLabel: (y.card_label as string | null) ?? null,
      itemsWon: Number(y.items_won), itemsTotal: items, pledgesTotal: pledges, total: (Number(items) + Number(pledges)).toFixed(2),
    };
  });
}

export type AddBidderResult = { ok: true; id: string; number: number } | { ok: false; reason: "no_auction" | "needs_number" | "number_taken" | "already_bidder" | "bad_attendee" };

/**
 * Gives a guest a bidder number. In order: the next free number from the auction's counter.
 * Typed by staff: the number they give. A guest from the event's list keeps their donor record;
 * someone added at the door is matched or added by name and email.
 */
export async function addBidder(tx: Tx, orgId: string, auctionId: string, b: BidderInput): Promise<AddBidderResult> {
  const a = await tx.execute(sql`select id, event_id, number_mode, next_number from auctions where org_id = ${orgId} and id = ${auctionId} for update`);
  if (!a.length) return { ok: false, reason: "no_auction" };
  const auction = a[0] as { id: string; event_id: string; number_mode: string; next_number: number };

  let constituentId: string | null = null;
  if (b.attendeeId) {
    const at = await tx.execute(sql`select constituent_id from event_attendees where id = ${b.attendeeId} and org_id = ${orgId} and event_id = ${auction.event_id}`);
    if (!at.length) return { ok: false, reason: "bad_attendee" };
    if ((await tx.execute(sql`select 1 from auction_bidders where auction_id = ${auctionId} and attendee_id = ${b.attendeeId}`)).length) return { ok: false, reason: "already_bidder" };
    constituentId = (at[0] as { constituent_id: string | null }).constituent_id;
  }
  if (!constituentId && b.email) constituentId = (await matchOrCreateDonor(tx, orgId, { name: b.name, email: b.email, address: null })).constituentId;

  let number = b.number ?? null;
  if (number == null) {
    if (auction.number_mode === "manual") return { ok: false, reason: "needs_number" };
    const taken = new Set((await tx.execute(sql`select number from auction_bidders where auction_id = ${auctionId}`)).map((x) => Number((x as { number: number }).number)));
    number = Number(auction.next_number);
    while (taken.has(number)) number++;
    await tx.execute(sql`update auctions set next_number = ${number + 1} where id = ${auctionId}`);
  } else if ((await tx.execute(sql`select 1 from auction_bidders where auction_id = ${auctionId} and number = ${number}`)).length) {
    return { ok: false, reason: "number_taken" };
  }
  const r = await tx.execute(sql`
    insert into auction_bidders (org_id, auction_id, number, constituent_id, attendee_id, name, email)
    values (${orgId}, ${auctionId}, ${number}, ${constituentId}, ${b.attendeeId ?? null}, ${b.name}, ${b.email ?? null})
    returning id`);
  return { ok: true, id: (r[0] as { id: string }).id, number };
}

/** Gives every guest on the event's list who has no bidder number one, in order. */
export async function numberAllGuests(tx: Tx, orgId: string, auctionId: string): Promise<{ added: number } | "manual"> {
  const a = await tx.execute(sql`select event_id, number_mode from auctions where org_id = ${orgId} and id = ${auctionId}`);
  if (!a.length) return { added: 0 };
  if ((a[0] as { number_mode: string }).number_mode === "manual") return "manual";
  const guests = await tx.execute(sql`
    select at.id, at.name, at.email from event_attendees at
     where at.org_id = ${orgId} and at.event_id = ${(a[0] as { event_id: string }).event_id}
       and not exists (select 1 from auction_bidders b where b.auction_id = ${auctionId} and b.attendee_id = at.id)
     order by lower(at.name)`);
  let added = 0;
  for (const g of guests) {
    const x = g as { id: string; name: string; email: string | null };
    const r = await addBidder(tx, orgId, auctionId, { name: x.name, email: x.email, attendeeId: x.id });
    if (r.ok) added++;
  }
  return { added };
}

export async function updateBidder(tx: Tx, orgId: string, bidderId: string, b: { name: string; email?: string | null; number?: number | null }): Promise<"ok" | "number_taken" | "not_found"> {
  try {
    await tx.execute(sql`savepoint bid`);
    const r = await tx.execute(sql`
      update auction_bidders set name = ${b.name}, email = ${b.email ?? null}, number = coalesce(${b.number ?? null}::int, number)
       where org_id = ${orgId} and id = ${bidderId}`);
    await tx.execute(sql`release savepoint bid`);
    return r.count > 0 ? "ok" : "not_found";
  } catch (e) {
    await tx.execute(sql`rollback to savepoint bid`);
    const code = (e as { code?: string }).code ?? (e as { cause?: { code?: string } }).cause?.code;
    if (code === "23505") return "number_taken";
    throw e;
  }
}

// ---- items

export type AuctionItem = AuctionItemInput & {
  id: string;
  sortOrder: number;
  winningBidderId: string | null;
  winningNumber: number | null;
  winningName: string | null;
  winningAmount: string | null;
  skipped: boolean;
};

export async function listItems(tx: Tx, orgId: string, auctionId: string): Promise<AuctionItem[]> {
  const r = await tx.execute(sql`
    select i.*, b.number as winning_number, b.name as winning_name
      from auction_items i left join auction_bidders b on b.id = i.winning_bidder_id
     where i.org_id = ${orgId} and i.auction_id = ${auctionId} order by i.sort_order, i.created_at`);
  return r.map((x) => {
    const y = x as Record<string, unknown>;
    return {
      id: y.id as string, lotNumber: (y.lot_number as string | null) ?? null, name: y.name as string, description: (y.description as string | null) ?? null,
      photoPath: (y.photo_path as string | null) ?? null, donatedBy: (y.donated_by as string | null) ?? null, fairMarketValue: String(y.fair_market_value),
      openingBid: num(y.opening_bid), sortOrder: Number(y.sort_order), winningBidderId: (y.winning_bidder_id as string | null) ?? null,
      winningNumber: y.winning_number == null ? null : Number(y.winning_number), winningName: (y.winning_name as string | null) ?? null,
      winningAmount: num(y.winning_amount), skipped: Boolean(y.skipped),
    };
  });
}

export async function saveItem(tx: Tx, orgId: string, auctionId: string, id: string | null, i: AuctionItemInput): Promise<{ ok: boolean; id?: string; reason?: "bad_photo" }> {
  if (i.photoPath && !i.photoPath.startsWith(`${orgId}/`)) return { ok: false, reason: "bad_photo" };
  const r = id
    ? await tx.execute(sql`
        update auction_items set lot_number = ${i.lotNumber ?? null}, name = ${i.name}, description = ${i.description ?? null}, photo_path = ${i.photoPath ?? null},
               donated_by = ${i.donatedBy ?? null}, fair_market_value = ${i.fairMarketValue}, opening_bid = ${i.openingBid ?? null}
         where org_id = ${orgId} and auction_id = ${auctionId} and id = ${id} returning id`)
    : await tx.execute(sql`
        insert into auction_items (org_id, auction_id, lot_number, sort_order, name, description, photo_path, donated_by, fair_market_value, opening_bid)
        select ${orgId}, a.id, ${i.lotNumber ?? null}, coalesce((select max(sort_order) + 1 from auction_items where auction_id = a.id), 0),
               ${i.name}, ${i.description ?? null}, ${i.photoPath ?? null}, ${i.donatedBy ?? null}, ${i.fairMarketValue}, ${i.openingBid ?? null}
          from auctions a where a.id = ${auctionId} and a.org_id = ${orgId}
        returning id`);
  return r.length ? { ok: true, id: (r[0] as { id: string }).id } : { ok: false };
}

export async function deleteItem(tx: Tx, orgId: string, id: string): Promise<boolean> {
  const r = await tx.execute(sql`delete from auction_items where org_id = ${orgId} and id = ${id} and winning_bidder_id is null`);
  return r.count > 0;
}

/** The order the auctioneer calls items in. */
export async function reorderItems(tx: Tx, orgId: string, auctionId: string, itemIds: string[]): Promise<void> {
  for (const [i, id] of itemIds.entries()) {
    await tx.execute(sql`update auction_items set sort_order = ${i} where org_id = ${orgId} and auction_id = ${auctionId} and id = ${id}`);
  }
}

export type RecordResult = { ok: true; bidderName: string | null } | { ok: false; reason: "no_item" | "no_bidder" | "needs_amount" | "checked_out" };

/** The recorder: an item's winner and amount, or cleared, or skipped. */
export async function recordResult(
  tx: Tx,
  orgId: string,
  itemId: string,
  r: { bidderNumber?: number | null; amount?: string | null; skipped?: boolean },
): Promise<RecordResult> {
  const it = await tx.execute(sql`select i.auction_id, a.status from auction_items i join auctions a on a.id = i.auction_id where i.org_id = ${orgId} and i.id = ${itemId}`);
  if (!it.length) return { ok: false, reason: "no_item" };
  const { auction_id: auctionId, status } = it[0] as { auction_id: string; status: string };
  if (status === "checked_out") return { ok: false, reason: "checked_out" };
  if (r.bidderNumber == null) {
    await tx.execute(sql`update auction_items set winning_bidder_id = null, winning_amount = null, sold_at = null, skipped = ${r.skipped ?? false} where id = ${itemId}`);
    return { ok: true, bidderName: null };
  }
  if (!r.amount || Number(r.amount) <= 0) return { ok: false, reason: "needs_amount" };
  const b = await tx.execute(sql`select id, name from auction_bidders where auction_id = ${auctionId} and number = ${r.bidderNumber}`);
  if (!b.length) return { ok: false, reason: "no_bidder" };
  const bidder = b[0] as { id: string; name: string };
  await tx.execute(sql`update auction_items set winning_bidder_id = ${bidder.id}, winning_amount = ${r.amount}, sold_at = now(), skipped = false where id = ${itemId}`);
  return { ok: true, bidderName: bidder.name };
}

// ---- fund-a-need

export type Pledge = { id: string; bidderNumber: number; bidderName: string; amount: string; levelLabel: string | null; createdAt: string };

export async function listPledges(tx: Tx, orgId: string, auctionId: string): Promise<Pledge[]> {
  const r = await tx.execute(sql`
    select p.id, b.number, b.name, p.amount::text, p.level_label, p.created_at
      from auction_pledges p join auction_bidders b on b.id = p.bidder_id
     where p.org_id = ${orgId} and p.auction_id = ${auctionId} order by p.created_at desc`);
  return r.map((x) => {
    const y = x as Record<string, unknown>;
    return { id: y.id as string, bidderNumber: Number(y.number), bidderName: y.name as string, amount: String(y.amount), levelLabel: (y.level_label as string | null) ?? null, createdAt: String(y.created_at) };
  });
}

export async function addPledge(tx: Tx, orgId: string, auctionId: string, p: { bidderNumber: number; amount: string; levelLabel?: string | null }): Promise<{ ok: true; id: string; bidderName: string } | { ok: false; reason: "no_bidder" | "checked_out" }> {
  const b = await tx.execute(sql`
    select b.id, b.name, a.status from auction_bidders b join auctions a on a.id = b.auction_id
     where b.org_id = ${orgId} and b.auction_id = ${auctionId} and b.number = ${p.bidderNumber}`);
  if (!b.length) return { ok: false, reason: "no_bidder" };
  const bidder = b[0] as { id: string; name: string; status: string };
  if (bidder.status === "checked_out") return { ok: false, reason: "checked_out" };
  const r = await tx.execute(sql`
    insert into auction_pledges (org_id, auction_id, bidder_id, amount, level_label) values (${orgId}, ${auctionId}, ${bidder.id}, ${p.amount}, ${p.levelLabel ?? null})
    returning id`);
  return { ok: true, id: (r[0] as { id: string }).id, bidderName: bidder.name };
}

export async function deletePledge(tx: Tx, orgId: string, id: string): Promise<boolean> {
  const r = await tx.execute(sql`
    delete from auction_pledges p using auctions a where p.org_id = ${orgId} and p.id = ${id} and a.id = p.auction_id and a.status <> 'checked_out'`);
  return r.count > 0;
}

/** The night's numbers, for the recorder's running total and the report. */
export type AuctionTotals = { itemsSold: number; itemsLeft: number; itemsTotal: string; pledges: number; pledgesTotal: string; total: string; bidders: number };

export async function auctionTotals(tx: Tx, orgId: string, auctionId: string): Promise<AuctionTotals> {
  const r = await tx.execute(sql`
    select (select count(*) from auction_items where org_id = ${orgId} and auction_id = ${auctionId} and winning_bidder_id is not null)::int as sold,
           (select count(*) from auction_items where org_id = ${orgId} and auction_id = ${auctionId} and winning_bidder_id is null and not skipped)::int as left_,
           (select coalesce(sum(winning_amount), 0) from auction_items where org_id = ${orgId} and auction_id = ${auctionId})::text as items_total,
           (select count(*) from auction_pledges where org_id = ${orgId} and auction_id = ${auctionId})::int as pledges,
           (select coalesce(sum(amount), 0) from auction_pledges where org_id = ${orgId} and auction_id = ${auctionId})::text as pledges_total,
           (select count(*) from auction_bidders where org_id = ${orgId} and auction_id = ${auctionId})::int as bidders`);
  const x = r[0] as Record<string, unknown>;
  return {
    itemsSold: Number(x.sold), itemsLeft: Number(x.left_), itemsTotal: String(x.items_total), pledges: Number(x.pledges), pledgesTotal: String(x.pledges_total),
    total: (Number(x.items_total) + Number(x.pledges_total)).toFixed(2), bidders: Number(x.bidders),
  };
}
