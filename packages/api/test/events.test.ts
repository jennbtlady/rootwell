import { randomBytes, randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, userClaims, withRls, type Db } from "@maple/db";
import { app, setDb, setMailer, setVerifier, type Mail } from "../src";
import { SimulatedStripeGateway, setStripeGateway, signTicketLink, verifyManageLink, verifyTicketLink } from "../src/integrations";

/**
 * Events and tickets (the Mutt Strut stage, milestone 2). An owner sets up a walk with paid
 * and free tickets and a required question; a buyer pays for three tickets and a gift; the
 * gift's deductible part is the price less what guests receive; staff see the guest list,
 * download it, check people in, and see the numbers.
 */
const DATABASE_URL = process.env.DATABASE_URL;
const json = { "content-type": "application/json" };
const form = { "content-type": "application/x-www-form-urlencoded" };
type U = { id: string; email: string };

describe.skipIf(!DATABASE_URL)("events and tickets", () => {
  let db: Db;
  const run = randomUUID().slice(0, 8);
  const mk = (label: string): U => ({ id: randomUUID(), email: `${label}-${run}@test.invalid` });
  const owner = mk("ev-owner");
  const staff = mk("ev-staff");
  let orgId = "";
  let eventId = "";
  let walker = "";
  let kids = "";
  let shirt = "";
  let accountId = "";
  const slug = `mutt-strut-${run}`;
  const sent: Mail[] = [];
  const auth = (u: U) => ({ authorization: `Bearer token:${u.id}:aal2`, ...json });
  const call = (u: U, method: string, path: string, body?: unknown) => app.request(`/api/v1/orgs/${orgId}${path}`, { method, headers: auth(u), body: body ? JSON.stringify(body) : undefined });
  const pub = (path: string) => app.request(`/api/v1/public${path}`);
  const buy = (body: unknown) => app.request(`/api/v1/public/event/${slug}/checkout`, { method: "POST", headers: { ...json, "x-forwarded-for": `203.0.113.${randomUUID()}` }, body: JSON.stringify(body) });
  const gw = new SimulatedStripeGateway("whsec_test_events", () => "http://localhost:3000", async (body, signature) => {
    const r = await app.request("/api/v1/webhooks/stripe", { method: "POST", headers: { ...json, "stripe-signature": signature }, body });
    expect(r.status).toBe(200);
  });
  const asOwner = <T>(f: (tx: Parameters<Parameters<typeof withRls>[2]>[0]) => Promise<T>) => withRls(db, userClaims(owner.id, "aal2"), f);

  beforeAll(async () => {
    process.env.INTEGRATIONS_KEY ??= randomBytes(32).toString("base64");
    db = createDb(DATABASE_URL);
    setDb(db);
    setVerifier(async (token) => {
      const [, sub, aal] = token.split(":");
      return { sub, aal };
    });
    setStripeGateway(gw);
    setMailer({ from: "Rootwell <receipts@rootwell.test>", send: async (m) => void sent.push(m) });
    for (const u of [owner, staff]) {
      await db.execute(sql`
        insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
        values (${u.id}, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', ${u.email}, '', now(), '{"provider":"email","providers":["email"]}', '{}', now(), now())`);
    }
    orgId = ((await (await app.request("/api/v1/orgs", { method: "POST", headers: auth(owner), body: JSON.stringify({ name: "Kennebec Event Shelter" }) })).json()) as { id: string }).id;
    await db.execute(sql`insert into org_memberships (org_id, user_id, role, status, accepted_at) values (${orgId}, ${staff.id}, 'staff', 'active', now())`);
    await call(owner, "PATCH", "", { name: "Kennebec Event Shelter", ein: "123456789", address: {}, fiscalYearStartMonth: 1, timezone: "America/New_York" });
    const start = new URL(((await (await call(owner, "POST", "/integrations/stripe/connect")).json()) as { url: string }).url);
    const approve = await app.request("/api/v1/stripe-sim/connect", { method: "POST", headers: form, body: new URLSearchParams({ state: start.searchParams.get("state")!, redirect_uri: start.searchParams.get("redirect_uri")! }).toString() });
    const back = new URL(approve.headers.get("location")!);
    accountId = ((await (await call(owner, "POST", "/integrations/stripe/complete", { code: back.searchParams.get("code"), state: back.searchParams.get("state") })).json()) as { accountId: string }).accountId;
  });

  afterAll(async () => {
    await db.execute(sql`delete from organizations where id = ${orgId}`);
    for (const u of [owner, staff]) await db.execute(sql`delete from auth.users where id = ${u.id}`);
    setStripeGateway(undefined);
    setMailer(undefined);
    setVerifier(undefined);
    setDb(undefined);
  });

  const event = () => ({ slug, title: "Mutt Strut", description: "Walk your dog for the shelter.", startsAt: "2027-05-15T09:00", endsAt: "2027-05-15T12:00", locationName: "Mill Park", locationAddress: "Augusta, ME", capacity: 50, publicOn: true, askDonation: true, walkersMakePages: false });

  it("needs the events module; only owners and admins set events up", async () => {
    expect((await call(owner, "GET", "/events")).status).toBe(403);
    await db.execute(sql`insert into organization_modules (org_id, module) values (${orgId}, 'events')`);
    expect((await call(staff, "POST", "/events", event())).status).toBe(403);
    const r = await call(owner, "POST", "/events", event());
    expect(r.status, await r.clone().text()).toBe(201);
    eventId = ((await r.json()) as { id: string }).id;
    expect((await call(owner, "POST", "/events", event())).status).toBe(409);

    walker = ((await (await call(owner, "POST", `/events/${eventId}/tickets`, { name: "Walker", price: "25", fairMarketValue: "10", quantity: 3 })).json()) as { id: string }).id;
    kids = ((await (await call(owner, "POST", `/events/${eventId}/tickets`, { name: "Kids walk free", price: "0", sortOrder: 1 })).json()) as { id: string }).id;
    expect((await call(owner, "POST", `/events/${eventId}/tickets`, { name: "Bad", price: "10", fairMarketValue: "20" })).status).toBe(400);
    shirt = ((await (await call(owner, "POST", `/events/${eventId}/questions`, { label: "T-shirt size", kind: "choice", choices: ["S", "M", "L"], required: true })).json()) as { id: string }).id;

    const e = (await (await call(staff, "GET", `/events/${eventId}`)).json()) as { startsAt: string; ticketTypes: unknown[]; questions: unknown[] };
    expect(e.startsAt).toBe("2027-05-15T09:00");
    expect(e.ticketTypes).toHaveLength(2);
    expect(e.questions).toHaveLength(1);
  });

  it("the public event page shows tickets left and nothing private", async () => {
    const r = await pub(`/event/${slug}`);
    const body = await r.text();
    expect(JSON.parse(body)).toMatchObject({ title: "Mutt Strut", takingPayments: true, capacityLeft: 50, ticketTypes: [{ name: "Walker", left: 3 }, { name: "Kids walk free", left: null }] });
    for (const secret of [orgId, accountId]) expect(body).not.toContain(secret);
  });

  it("refuses a missing answer, a wrong choice and too many tickets", async () => {
    const guest = (answers: Record<string, string>) => ({ ticketTypeId: walker, name: "Riley Dunn", answers });
    expect((await buy({ buyer: { name: "Riley Dunn", email: `riley-${run}@example.org` }, tickets: [guest({})] })).status).toBe(400);
    expect((await buy({ buyer: { name: "Riley Dunn", email: `riley-${run}@example.org` }, tickets: [guest({ [shirt]: "XXL" })] })).status).toBe(400);
    expect((await buy({ buyer: { name: "Riley Dunn", email: `riley-${run}@example.org` }, tickets: [1, 2, 3, 4].map(() => guest({ [shirt]: "M" })) })).status).toBe(409);
  });

  let orderTicketUrl = "";
  it("a buyer pays for walkers, a free kid and a gift; the gift's deductible part is right", async () => {
    sent.length = 0;
    const r = await buy({
      buyer: { name: "Riley Dunn", email: `riley-${run}@example.org` },
      tickets: [
        { ticketTypeId: walker, name: "Riley Dunn", answers: { [shirt]: "M" } },
        { ticketTypeId: walker, name: "Sam Lee", email: `sam-${run}@example.org`, answers: { [shirt]: "L" } },
        { ticketTypeId: kids, name: "Jo Dunn", answers: { [shirt]: "S" } },
      ],
      donation: 20,
    });
    expect(r.status, await r.clone().text()).toBe(200);
    const url = new URL(((await r.json()) as { url: string }).url);
    // While Riley pays, the two walker tickets are held.
    expect(((await (await pub(`/event/${slug}`)).json()) as { ticketTypes: { left: number | null }[] }).ticketTypes[0]!.left).toBe(1);
    const pay = await app.request(url.pathname, { method: "POST", headers: form, body: new URLSearchParams({ name: "Riley Dunn", email: `riley-${run}@example.org`, line1: "1 Water St", city: "Augusta", state: "ME", postal: "04330" }).toString() });
    expect(pay.status).toBe(303);
    orderTicketUrl = pay.headers.get("location")!;
    expect(orderTicketUrl).toMatch(/\/tickets\/[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\?paid=1$/);

    const gift = (await asOwner((tx) => tx.execute(sql`select amount::text, fair_market_value::text, deductible_amount::text, event_order_id from gifts where org_id = ${orgId}`)))[0] as Record<string, string>;
    // $50 of tickets with $20 received, plus a $20 gift: $70, of which $50 is deductible.
    expect(gift).toMatchObject({ amount: "70.00", fair_market_value: "20.00", deductible_amount: "50.00" });
    expect(gift.event_order_id).toBeTruthy();

    const receipt = sent.find((m) => m.subject.startsWith("Thank you for your gift"))!;
    expect(receipt.text).toContain("estimated fair market value of $20.00");
    expect(receipt.text).toContain("may be tax deductible is $50.00");
    const tickets = sent.find((m) => m.subject === "Your tickets for Mutt Strut")!;
    expect(tickets.to).toBe(`riley-${run}@example.org`);
    expect(tickets.text).toContain("Sam Lee (Walker)");
    expect(tickets.text).toContain("/tickets/");

    const attendees = await asOwner((tx) => tx.execute(sql`select name, constituent_id is not null as linked, answers from event_attendees where org_id = ${orgId} order by name`));
    expect(attendees.map((a) => (a as { name: string }).name)).toEqual(["Jo Dunn", "Riley Dunn", "Sam Lee"]);
    // Riley (the buyer) and Sam (their own email) are donor records; Jo has neither.
    expect(attendees.map((a) => (a as { linked: boolean }).linked)).toEqual([false, true, true]);
  });

  it("free tickets need no payment and still get a ticket email", async () => {
    sent.length = 0;
    const r = await buy({ buyer: { name: "Casey Ng", email: `casey-${run}@example.org` }, tickets: [{ ticketTypeId: kids, name: "Casey Ng", answers: { [shirt]: "S" } }] });
    expect(r.status).toBe(200);
    expect(((await r.json()) as { url: string }).url).toMatch(/\/tickets\//);
    expect(sent.map((m) => m.subject)).toEqual(["Your tickets for Mutt Strut"]);
    expect((await asOwner((tx) => tx.execute(sql`select count(*)::int as n from gifts where org_id = ${orgId}`)))[0]).toEqual({ n: 1 });
  });

  it("the ticket link is the order's own and is not a manage link", async () => {
    const token = orderTicketUrl.split("/tickets/")[1]!.split("?")[0]!;
    expect(verifyTicketLink(token)?.orgId).toBe(orgId);
    expect(verifyManageLink(token)).toBeNull();
    const [body, sig] = signTicketLink({ orgId, orderId: randomUUID() }).split(".");
    expect(verifyTicketLink(`${body}.${sig!.slice(0, -2)}AA`)).toBeNull();
  });

  it("staff search guests, download them, and check people in by name or code", async () => {
    const found = (await (await call(staff, "GET", `/events/${eventId}/guests?q=sam`)).json()) as { items: { id: string; name: string; answers: Record<string, string> }[] };
    expect(found.items.map((g) => g.name)).toEqual(["Sam Lee"]);
    expect(found.items[0]!.answers[shirt]).toBe("L");
    expect(JSON.stringify(found)).not.toContain("checkin_code");

    const csv = await (await call(staff, "GET", `/events/${eventId}/guests?format=csv`)).text();
    expect(csv).toContain("T-shirt size");
    expect(csv).toContain("Sam Lee");

    const ok = await call(staff, "POST", `/events/${eventId}/checkin`, { attendeeId: found.items[0]!.id });
    expect(((await ok.json()) as { checkedInAt: string | null }).checkedInAt).not.toBeNull();
    const code = ((await db.execute(sql`select checkin_code from event_attendees where org_id = ${orgId} and name = 'Riley Dunn'`))[0] as { checkin_code: string }).checkin_code;
    expect((await call(staff, "POST", `/events/${eventId}/checkin`, { code })).status).toBe(200);
    expect((await call(staff, "POST", `/events/${eventId}/checkin`, { code: "not-a-real-code" })).status).toBe(404);
    expect((await call(staff, "POST", `/events/${eventId}/checkin`, { code, undo: true })).status).toBe(200);
  });

  it("the report adds up, and a refund comes off it", async () => {
    const rep = (await (await call(staff, "GET", `/events/${eventId}/report`)).json()) as Record<string, unknown>;
    expect(rep).toMatchObject({ tickets: 4, checkedIn: 1, orders: 2, ticketRevenue: "50.00", donations: "20.00", total: "70.00", deductible: "50.00" });
    expect(rep.byType).toEqual([{ name: "Walker", sold: 2, revenue: "50.00" }, { name: "Kids walk free", sold: 2, revenue: "0.00" }]);
    const charge = ((await db.execute(sql`select external_id from gifts where org_id = ${orgId} and gift_type <> 'refund'`))[0] as { external_id: string }).external_id;
    await gw.refund(accountId, charge);
    const after = (await (await call(staff, "GET", `/events/${eventId}/report`)).json()) as Record<string, unknown>;
    expect(after).toMatchObject({ total: "0.00", deductible: "0.00" });
  });

  it("a ticket that has sold stays; an event off the web is gone", async () => {
    expect((await call(owner, "DELETE", `/events/${eventId}/tickets/${walker}`)).status).toBe(409);
    expect((await call(owner, "PUT", `/events/${eventId}`, { ...event(), publicOn: false })).status).toBe(200);
    expect((await pub(`/event/${slug}`)).status).toBe(404);
  });
});
