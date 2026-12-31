import { sql } from "drizzle-orm";
import type { Tx } from "./types";
import { findDuplicates } from "./constituents";

/**
 * Online giving: turns a verified payment from a platform (Stripe today) into a gift.
 * Every function here runs as the system actor for one organization, from the webhook
 * route. They are idempotent: the same payment arriving twice makes one gift.
 */

export type OnlineDonor = {
  name: string | null;
  email: string | null;
  address: { line1: string | null; line2: string | null; city: string | null; state: string | null; postalCode: string | null; country: string | null } | null;
};

const cents = (n: number) => (n / 100).toFixed(2);

/** "Ana María de la Cruz" becomes first "Ana María de la", last "Cruz". Good enough to match on, and staff can fix it. */
export function splitName(full: string | null): { first: string | null; last: string | null } {
  const parts = (full ?? "").trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return { first: null, last: null };
  if (parts.length === 1) return { first: null, last: parts[0]! };
  return { first: parts.slice(0, -1).join(" "), last: parts[parts.length - 1]! };
}

export const textArray = (xs: string[]) => sql`array[${sql.join(xs.map((x) => sql`${x}`), sql`, `)}]::text[]`;
export const uuidArray = (xs: string[]) => (xs.length ? sql`array[${sql.join(xs.map((x) => sql`${x}`), sql`, `)}]::uuid[]` : sql`'{}'::uuid[]`);

async function lock(tx: Tx, key: string) {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${key}, 0))`);
}

/**
 * Finds the donor among existing constituents, or adds them.
 * A match needs exactly one candidate scoring 0.9 or more, the same rule the importer uses.
 * Anything weaker creates a new record, and the duplicate scan will suggest a merge if needed.
 */
export async function matchOrCreateDonor(tx: Tx, orgId: string, donor: OnlineDonor): Promise<{ constituentId: string; matched: boolean }> {
  const { first, last } = splitName(donor.name);
  const email = donor.email?.trim().toLowerCase() || null;
  if (email) await lock(tx, `donor:${orgId}:${email}`);
  const candidates = await findDuplicates(tx, orgId, { firstName: first, lastName: last, email, postalCode: donor.address?.postalCode ?? null });
  const strong = candidates.filter((c) => c.score >= 0.9);
  if (strong.length === 1) return { constituentId: strong[0]!.id, matched: true };

  const r = await tx.execute(sql`
    insert into constituents (org_id, type, first_name, last_name, source)
    values (${orgId}, 'person', ${first}, ${last ?? email ?? "Online donor"}, 'Online giving')
    returning id`);
  const id = (r[0] as { id: string }).id;
  if (email) {
    await tx.execute(sql`insert into constituent_emails (org_id, constituent_id, email, type, is_primary) values (${orgId}, ${id}, ${email}, 'home', true)`);
  }
  const a = donor.address;
  if (a && (a.line1 || a.postalCode)) {
    await tx.execute(sql`
      insert into constituent_addresses (org_id, constituent_id, line1, line2, city, state, postal_code, country, type, is_primary)
      values (${orgId}, ${id}, ${a.line1}, ${a.line2}, ${a.city}, ${a.state}, ${a.postalCode}, ${a.country ?? "US"}, 'home', true)`);
  }
  return { constituentId: id, matched: false };
}

export type OnlinePayment = {
  /** The platform's id for the money movement. Stripe: the charge id. */
  externalId: string;
  platform: "stripe";
  amountCents: number;
  feeCents: number;
  netCents: number;
  /** Part of amountCents the donor added to cover the fee. */
  feeCoveredCents: number;
  /** Unix seconds. The gift date is this day in the organization's time zone. */
  paidAt: number;
  donor: OnlineDonor;
  fundId: string | null;
  campaignId: string | null;
  recurringPlanId?: string | null;
  constituentId?: string | null;
  note?: string | null;
  /** Fundraising Phase 2: what the donor added on the giving form. */
  donorMessage?: string | null;
  animalId?: string | null;
  tribute?: OnlineTribute | null;
  /** The supporter page that brought the gift in (the Mutt Strut stage). */
  fundraiserPageId?: string | null;
  /** Event tickets (milestone 2): what guests receive in return, and the order. */
  fairMarketValueCents?: number;
  eventOrderId?: string | null;
};

export type OnlineTribute = { kind: "honor" | "memory"; honoreeName: string; notifyName: string | null; notifyEmail: string | null };

/** The giving form's extras travel through Stripe as metadata. These read them back. */
export function tributeFromMetadata(m: Record<string, string> | null | undefined): OnlineTribute | null {
  const kind = m?.tributeKind;
  const name = m?.tributeName?.trim();
  if ((kind !== "honor" && kind !== "memory") || !name) return null;
  return { kind, honoreeName: name.slice(0, 120), notifyName: m?.tributeNotifyName?.trim().slice(0, 120) || null, notifyEmail: m?.tributeNotifyEmail?.trim().toLowerCase().slice(0, 200) || null };
}

/**
 * Records a gift for a payment. Lands unposted and outside any batch; the payout later
 * groups it into a suggested batch that staff post after checking the bank deposit.
 */
export async function recordOnlineGift(
  tx: Tx,
  orgId: string,
  p: OnlinePayment,
): Promise<{ giftId: string; constituentId: string; created: boolean; matched: boolean; fundraiserPageId?: string | null }> {
  await lock(tx, `gift:${orgId}:${p.platform}:${p.externalId}`);
  const existing = await tx.execute(sql`select id, constituent_id from gifts where org_id = ${orgId} and external_source = 'stripe' and external_id = ${p.externalId} limit 1`);
  if (existing.length) {
    const e = existing[0] as { id: string; constituent_id: string };
    return { giftId: e.id, constituentId: e.constituent_id, created: false, matched: true };
  }
  let constituentId = p.constituentId ?? null;
  let matched = !!constituentId;
  if (!constituentId) ({ constituentId, matched } = await matchOrCreateDonor(tx, orgId, p.donor));

  // Only use a fund, campaign or animal that belongs to this organization and is still active.
  // A sponsored animal's gift goes to the animal's fund when it has one.
  const animal = p.animalId ? ((await tx.execute(sql`select id, fund_id from sponsor_animals where id = ${p.animalId} and org_id = ${orgId}`))[0] as { id: string; fund_id: string | null } | undefined) : undefined;
  const fundId = animal?.fund_id ?? p.fundId;
  const fund = fundId ? await tx.execute(sql`select id from funds where id = ${fundId} and org_id = ${orgId} and active`) : [];
  const campaign = p.campaignId ? await tx.execute(sql`select id from campaigns where id = ${p.campaignId} and org_id = ${orgId}`) : [];
  // Credit a supporter page only when it belongs to this organization and the gift's campaign.
  const page = p.fundraiserPageId
    ? await tx.execute(sql`select id from fundraiser_pages where id = ${p.fundraiserPageId} and org_id = ${orgId} and (${p.campaignId ?? null}::uuid is null or campaign_id = ${p.campaignId ?? null}::uuid)`)
    : [];

  const r = await tx.execute(sql`
    insert into gifts (org_id, constituent_id, amount, gift_date, fund_id, campaign_id, payment_method, gift_type, reference,
                       external_source, external_id, fee_amount, net_amount, fee_covered_amount, source_platform, recurring_plan_id, notes,
                       donor_message, sponsor_animal_id, fundraiser_page_id, fair_market_value, deductible_amount, event_order_id)
    select ${orgId}, ${constituentId}, ${cents(p.amountCents)}, (to_timestamp(${p.paidAt}) at time zone o.timezone)::date,
           ${fund.length ? fundId : null}, ${campaign.length ? p.campaignId : null}, 'card', ${p.recurringPlanId ? "recurring" : "one_time"}::gift_type,
           ${p.externalId}, 'stripe', ${p.externalId}, ${cents(p.feeCents)}, ${cents(p.netCents)},
           ${p.feeCoveredCents > 0 ? cents(p.feeCoveredCents) : null}, ${p.platform}, ${p.recurringPlanId ?? null}, ${p.note ?? null},
           ${p.donorMessage?.trim().slice(0, 500) || null}, ${animal?.id ?? null}, ${page.length ? p.fundraiserPageId : null},
           ${p.fairMarketValueCents ? cents(p.fairMarketValueCents) : null},
           ${p.fairMarketValueCents ? cents(Math.max(0, p.amountCents - p.fairMarketValueCents)) : null}, ${p.eventOrderId ?? null}
      from organizations o where o.id = ${orgId}
    returning id`);
  const giftId = (r[0] as { id: string }).id;
  if (p.tribute) {
    await tx.execute(sql`
      insert into gift_tributes (org_id, gift_id, kind, honoree_name, notify_name, notify_email)
      values (${orgId}, ${giftId}, ${p.tribute.kind}::tribute_kind, ${p.tribute.honoreeName}, ${p.tribute.notifyName}, ${p.tribute.notifyEmail})`);
  }
  return { giftId, constituentId, created: true, matched, fundraiserPageId: page.length ? (p.fundraiserPageId ?? null) : null };
}

/** One recurring plan per subscription. Safe to call from either the checkout or the first invoice. */
export async function ensureRecurringPlan(
  tx: Tx,
  orgId: string,
  s: { subscriptionId: string; amountCents: number; startedAt: number; donor: OnlineDonor; fundId: string | null; campaignId: string | null; animalId?: string | null },
): Promise<{ planId: string; constituentId: string }> {
  await lock(tx, `plan:${orgId}:${s.subscriptionId}`);
  const existing = await tx.execute(sql`select id, constituent_id from recurring_plans where org_id = ${orgId} and external_source = 'stripe' and external_id = ${s.subscriptionId} limit 1`);
  if (existing.length) {
    const e = existing[0] as { id: string; constituent_id: string };
    return { planId: e.id, constituentId: e.constituent_id };
  }
  const { constituentId } = await matchOrCreateDonor(tx, orgId, s.donor);
  const animal = s.animalId ? ((await tx.execute(sql`select id, fund_id from sponsor_animals where id = ${s.animalId} and org_id = ${orgId}`))[0] as { id: string; fund_id: string | null } | undefined) : undefined;
  const fundId = animal?.fund_id ?? s.fundId;
  const fund = fundId ? await tx.execute(sql`select id from funds where id = ${fundId} and org_id = ${orgId} and active`) : [];
  const campaign = s.campaignId ? await tx.execute(sql`select id from campaigns where id = ${s.campaignId} and org_id = ${orgId}`) : [];
  const r = await tx.execute(sql`
    insert into recurring_plans (org_id, constituent_id, amount, frequency, starts_on, status, fund_id, campaign_id, sponsor_animal_id, external_source, external_id)
    select ${orgId}, ${constituentId}, ${cents(s.amountCents)}, 'monthly', (to_timestamp(${s.startedAt}) at time zone o.timezone)::date, 'active',
           ${fund.length ? fundId : null}, ${campaign.length ? s.campaignId : null}, ${animal?.id ?? null}, 'stripe', ${s.subscriptionId}
      from organizations o where o.id = ${orgId}
    returning id`);
  return { planId: (r[0] as { id: string }).id, constituentId };
}

/** True until a monthly gift's first payment is recorded. The tribute and message go with that one only. */
export async function isFirstPayment(tx: Tx, orgId: string, planId: string): Promise<boolean> {
  const r = await tx.execute(sql`select not exists (select 1 from gifts where org_id = ${orgId} and recurring_plan_id = ${planId} and gift_type <> 'refund') as first`);
  return Boolean((r[0] as { first: boolean }).first);
}

export async function endRecurringPlan(tx: Tx, orgId: string, subscriptionId: string): Promise<boolean> {
  const r = await tx.execute(sql`
    update recurring_plans set status = 'ended', ends_on = current_date
     where org_id = ${orgId} and external_source = 'stripe' and external_id = ${subscriptionId} and status <> 'ended'`);
  return r.count > 0;
}

/**
 * A payout is one bank deposit. It becomes one open batch whose expected total is the
 * gross of the gifts in it, so posting checks the gifts add up. The deposit itself is the
 * net; the fee is noted so the treasurer can match the bank line.
 */
export async function recordPayoutBatch(
  tx: Tx,
  orgId: string,
  // Each item is a charge (a gift) or a refund or lost dispute (a refund entry, negative amount).
  p: { payoutId: string; arrivalDate: number; netCents: number; charges: { chargeId: string; amount: number; fee: number }[] },
): Promise<{ batchId: string; attached: number; missing: string[]; created: boolean }> {
  await lock(tx, `payout:${orgId}:${p.payoutId}`);
  const gross = p.charges.reduce((s, c) => s + c.amount, 0);
  const fees = p.charges.reduce((s, c) => s + c.fee, 0);
  const existing = await tx.execute(sql`select id from batches where org_id = ${orgId} and external_source = 'stripe' and external_id = ${p.payoutId}`);
  let batchId: string;
  let created = false;
  if (existing.length) batchId = (existing[0] as { id: string }).id;
  else {
    const r = await tx.execute(sql`
      insert into batches (org_id, batch_date, description, status, external_source, external_id, expected_total, expected_count, notes)
      select ${orgId}, (to_timestamp(${p.arrivalDate}) at time zone o.timezone)::date, ${"Stripe deposit"}, 'open', 'stripe', ${p.payoutId},
             ${cents(gross)}, ${p.charges.length}, ${`Deposit to the bank: $${cents(p.netCents)}. Stripe fees: $${cents(fees)}. Gifts less refunds: $${cents(gross)}.`}
        from organizations o where o.id = ${orgId}
      returning id`);
    batchId = (r[0] as { id: string }).id;
    created = true;
  }
  const ids = p.charges.map((c) => c.chargeId);
  const upd = ids.length
    ? await tx.execute(sql`
        update gifts set batch_id = ${batchId}
         where org_id = ${orgId} and external_source = 'stripe' and external_id = any(${textArray(ids)})
           and posted_at is null and (batch_id is null or batch_id = ${batchId})
        returning external_id`)
    : [];
  const found = new Set(upd.map((r) => (r as { external_id: string }).external_id));
  return { batchId, attached: found.size, missing: ids.filter((i) => !found.has(i)), created };
}

// ---- webhook bookkeeping

export async function recordWebhookEvent(
  tx: Tx,
  orgId: string,
  e: { provider: "stripe" | "mailchimp"; eventId: string; type: string; payload: unknown },
): Promise<{ id: string; alreadyProcessed: boolean }> {
  const r = await tx.execute(sql`
    insert into webhook_events (org_id, provider, event_id, type, payload)
    values (${orgId}, ${e.provider}::integration_provider, ${e.eventId}, ${e.type}, ${JSON.stringify(e.payload)}::jsonb)
    on conflict (provider, event_id) do update set received_at = webhook_events.received_at
    returning id, processed_at`);
  const row = r[0] as { id: string; processed_at: string | null };
  return { id: row.id, alreadyProcessed: row.processed_at != null };
}

export async function finishWebhookEvent(tx: Tx, id: string, result: { outcome: string; error?: string | null; needsAttention?: boolean }) {
  await tx.execute(sql`
    update webhook_events set processed_at = now(), outcome = ${result.outcome}, error = ${result.error ?? null}, needs_attention = ${result.needsAttention ?? false}
     where id = ${id}`);
}

/**
 * A refund or a lost dispute on an online gift (fundraising Phase 2). The gift itself never
 * changes: a second, negative entry on the day of the refund points back at it, with the
 * same donor, fund, campaign and animal. Totals net out, the books stay right for the month
 * the gift came in, and the refund shows in the month it happened.
 *
 * `externalId` is Stripe's id for the refund (re_...) or the dispute (dp_...), so the same
 * refund arriving twice makes one entry, and the deposit it comes out of can find it.
 * Refund entries need no thank-you, so they are made already marked as done.
 */
export async function recordReversal(
  tx: Tx,
  orgId: string,
  r: { chargeId: string; externalId: string; amountCents: number; at: number; kind: "refund" | "dispute" },
): Promise<{ giftId: string | null; entryId: string | null; created: boolean }> {
  await lock(tx, `gift:${orgId}:stripe:${r.chargeId}`);
  const orig = await tx.execute(sql`
    select id, amount::numeric as amount, coalesce(deductible_amount, amount)::numeric as deductible
      from gifts where org_id = ${orgId} and external_source = 'stripe' and external_id = ${r.chargeId} and gift_type <> 'refund' limit 1`);
  if (!orig.length) return { giftId: null, entryId: null, created: false };
  const g = orig[0] as { id: string; amount: string; deductible: string };
  const existing = await tx.execute(sql`select id from gifts where org_id = ${orgId} and external_source = 'stripe' and external_id = ${r.externalId} limit 1`);
  if (existing.length) return { giftId: g.id, entryId: (existing[0] as { id: string }).id, created: false };

  // Never reverse more than is left of the gift, whatever order refunds and disputes arrive in.
  const done = await tx.execute(sql`select coalesce(-sum(amount), 0)::numeric as done from gifts where org_id = ${orgId} and reverses_gift_id = ${g.id}`);
  const giftCents = Math.round(Number(g.amount) * 100);
  const leftCents = giftCents - Math.round(Number((done[0] as { done: string }).done) * 100);
  const amountCents = Math.min(r.amountCents, leftCents);
  if (amountCents <= 0) return { giftId: g.id, entryId: null, created: false };
  // The deductible part comes back in proportion: a full refund takes all of it back.
  const deductibleCents = Math.round((Number(g.deductible) * 100 * amountCents) / giftCents);
  const note = r.kind === "dispute" ? "The donor's bank took this back after a dispute." : "Refunded in Stripe.";

  const ins = await tx.execute(sql`
    insert into gifts (org_id, constituent_id, amount, gift_date, fund_id, campaign_id, appeal_id, sponsor_animal_id, payment_method, gift_type,
                       reference, external_source, external_id, deductible_amount, net_amount, source_platform, recurring_plan_id,
                       reverses_gift_id, acknowledged_at, acknowledgment_method, notes, fundraiser_page_id, event_order_id)
    select g.org_id, g.constituent_id, ${cents(-amountCents)}, (to_timestamp(${r.at}) at time zone o.timezone)::date, g.fund_id, g.campaign_id, g.appeal_id,
           g.sponsor_animal_id, g.payment_method, 'refund', ${r.externalId}, 'stripe', ${r.externalId}, ${cents(-deductibleCents)},
           ${cents(-amountCents)}, g.source_platform, g.recurring_plan_id, g.id, now(), 'Not needed (refund)', ${note}, g.fundraiser_page_id, g.event_order_id
      from gifts g join organizations o on o.id = g.org_id where g.id = ${g.id}
    returning id`);
  return { giftId: g.id, entryId: (ins[0] as { id: string }).id, created: true };
}

/** Records the error and leaves the event unprocessed, so the platform's retry runs it again. */
export async function failWebhookEvent(tx: Tx, id: string, error: string) {
  await tx.execute(sql`update webhook_events set processed_at = null, outcome = 'error', error = ${error}, needs_attention = true where id = ${id}`);
}
