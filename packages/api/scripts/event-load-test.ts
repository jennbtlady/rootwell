/**
 * Event-night load test (the Mutt Strut stage, milestone 3; the brief asks for one before
 * events go live). Many buyers start checkouts for one event at once and pay, through the real
 * API with RLS on and the Stripe stand-in sending signed webhooks. It measures how long a
 * checkout takes to start and to be recorded, checks no ticket is sold twice past capacity,
 * and counts buyers turned away by the per-page rate limit.
 *
 *   DATABASE_URL=... pnpm --filter @maple/api load-test:event
 *   Options (env): BUYERS=300 CONCURRENCY=25 CAPACITY=250 TICKETS_EACH=1
 *
 * Makes its own organization named "Event load test <id>" and removes it at the end. Point it
 * at a local or staging database, never production.
 */
import { randomBytes, randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { createDb } from "@maple/db";
import { RATE_LIMITS } from "@maple/core/services";
import { app, setDb, setMailer, setTurnstileVerifier, setVerifier } from "../src";
import { SimulatedStripeGateway, setStripeGateway } from "../src/integrations";

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is not set");
if (/prod/i.test(url)) throw new Error("Refusing to run against a database that looks like production");
const BUYERS = Number(process.env.BUYERS ?? 300);
const CONCURRENCY = Number(process.env.CONCURRENCY ?? 25);
const CAPACITY = Number(process.env.CAPACITY ?? 250);
const EACH = Number(process.env.TICKETS_EACH ?? 1);
process.env.INTEGRATIONS_KEY ??= randomBytes(32).toString("base64");

const json = { "content-type": "application/json" };
const form = { "content-type": "application/x-www-form-urlencoded" };
const db = createDb(url);
setDb(db);
setVerifier(async (token) => {
  const [, sub, aal] = token.split(":");
  return { sub, aal };
});
setMailer({ from: "load test", send: async () => {} });
setTurnstileVerifier(async () => true);
const gw = new SimulatedStripeGateway("whsec_event_load", () => "http://localhost:3000", async (body, signature) => {
  const t = Date.now();
  const r = await app.request("/api/v1/webhooks/stripe", { method: "POST", headers: { ...json, "stripe-signature": signature }, body });
  webhookMs.push(Date.now() - t);
  if (r.status !== 200) webhookErrors++;
});
setStripeGateway(gw);

const run = randomUUID().slice(0, 8);
const owner = randomUUID();
const startMs: number[] = [];
const webhookMs: number[] = [];
let webhookErrors = 0;
const outcomes: Record<string, number> = {};
const pct = (xs: number[], p: number) => (xs.length ? [...xs].sort((a, b) => a - b)[Math.min(xs.length - 1, Math.floor((p / 100) * xs.length))]! : 0);
const tally = (k: string) => (outcomes[k] = (outcomes[k] ?? 0) + 1);

async function main() {
  await db.execute(sql`
    insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
    values (${owner}, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', ${`event-load-${run}@test.invalid`}, '', now(), '{"provider":"email","providers":["email"]}', '{}', now(), now())`);
  const h = { authorization: `Bearer token:${owner}:aal2`, ...json };
  const orgId = ((await (await app.request("/api/v1/orgs", { method: "POST", headers: h, body: JSON.stringify({ name: `Event load test ${run}` }) })).json()) as { id: string }).id;
  const call = (method: string, path: string, body?: unknown) => app.request(`/api/v1/orgs/${orgId}${path}`, { method, headers: h, body: body ? JSON.stringify(body) : undefined });
  try {
    await db.execute(sql`insert into organization_modules (org_id, module) values (${orgId}, 'events')`);
    const start = new URL(((await (await call("POST", "/integrations/stripe/connect")).json()) as { url: string }).url);
    const approve = await app.request("/api/v1/stripe-sim/connect", { method: "POST", headers: form, body: new URLSearchParams({ state: start.searchParams.get("state")!, redirect_uri: start.searchParams.get("redirect_uri")! }).toString() });
    const back = new URL(approve.headers.get("location")!);
    await call("POST", "/integrations/stripe/complete", { code: back.searchParams.get("code"), state: back.searchParams.get("state") });
    const slug = `load-${run}`;
    const eventId = ((await (await call("POST", "/events", { slug, title: "Load test walk", startsAt: "2030-05-15T09:00", capacity: CAPACITY, publicOn: true })).json()) as { id: string }).id;
    const walker = ((await (await call("POST", `/events/${eventId}/tickets`, { name: "Walker", price: "25", fairMarketValue: "10" })).json()) as { id: string }).id;

    let next = 0;
    const t0 = Date.now();
    async function buyer() {
      while (next < BUYERS) {
        const i = next++;
        const t = Date.now();
        const r = await app.request(`/api/v1/public/event/${slug}/checkout`, {
          method: "POST",
          headers: { ...json, "x-forwarded-for": `198.51.${Math.floor(i / 250)}.${i % 250}` },
          body: JSON.stringify({ buyer: { name: `Buyer ${i}`, email: `buyer${i}-${run}@example.org` }, tickets: Array.from({ length: EACH }, () => ({ ticketTypeId: walker, name: `Buyer ${i}` })) }),
        });
        startMs.push(Date.now() - t);
        if (r.status === 429) {
          tally("turned away by the rate limit");
          continue;
        }
        if (r.status === 409) {
          tally("sold out");
          continue;
        }
        if (r.status !== 200) {
          tally(`error ${r.status}`);
          continue;
        }
        const path = new URL(((await r.json()) as { url: string }).url).pathname;
        const pay = await app.request(path, { method: "POST", headers: form, body: new URLSearchParams({ name: `Buyer ${i}`, email: `buyer${i}-${run}@example.org`, line1: "1 Main St", city: "Augusta", state: "ME", postal: "04330" }).toString() });
        tally(pay.status === 303 ? "bought" : `payment error ${pay.status}`);
      }
    }
    await Promise.all(Array.from({ length: CONCURRENCY }, buyer));
    const secs = (Date.now() - t0) / 1000;

    const counts = (await db.execute(sql`
      select (select count(*) from event_attendees where event_id = ${eventId})::int as attendees,
             (select count(*) from event_orders where event_id = ${eventId} and status = 'paid')::int as paid,
             (select count(*) from gifts where org_id = ${orgId})::int as gifts`))[0] as { attendees: number; paid: number; gifts: number };

    console.log(`\nEvent-night load test: ${BUYERS} buyers, ${CONCURRENCY} at a time, capacity ${CAPACITY}, ${EACH} ticket(s) each, in ${secs.toFixed(1)}s`);
    console.log("Outcomes:", outcomes);
    console.log(`Checkout start: p50 ${pct(startMs, 50)} ms, p95 ${pct(startMs, 95)} ms, max ${pct(startMs, 100)} ms`);
    console.log(`Payment recorded (webhook): p50 ${pct(webhookMs, 50)} ms, p95 ${pct(webhookMs, 95)} ms, ${webhookErrors} errors`);
    console.log(`Tickets sold ${counts.attendees} of ${CAPACITY}; paid orders ${counts.paid}; gifts recorded ${counts.gifts}`);
    console.log(`Per-page limit in force for events: ${RATE_LIMITS.checkoutBusyPage.limit} checkouts per ${RATE_LIMITS.checkoutBusyPage.windowSeconds / 60} minutes`);
    if (counts.attendees > CAPACITY) throw new Error(`OVERSOLD: ${counts.attendees} tickets for capacity ${CAPACITY}`);
    if (counts.paid !== counts.gifts) throw new Error("A paid order has no gift, or a gift has no order");
    console.log("No overselling. Every paid order has its gift.");
  } finally {
    await db.execute(sql`delete from rate_limit_hits where bucket like ${`%load-${run}%`}`);
    await db.execute(sql`delete from organizations where id = ${orgId}`);
    await db.execute(sql`delete from auth.users where id = ${owner}`);
  }
}

main()
  .then(() => process.exit(0))
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });
