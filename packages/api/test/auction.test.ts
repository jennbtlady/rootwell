import { randomBytes, randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, systemClaims, userClaims, withRls, type Db } from "@maple/db";
import { app, setDb, setMailer, setVerifier } from "../src";

/**
 * The live auction, part 1 (docs/fundraising/live-auction.md): an owner adds an auction to
 * an event; guests get bidder numbers in order, and one more at the door; staff keep the item
 * list, record each winner and amount, and tap fund-a-need paddles; check-in shows the number.
 */
const DATABASE_URL = process.env.DATABASE_URL;
const json = { "content-type": "application/json" };
type U = { id: string; email: string };

describe.skipIf(!DATABASE_URL)("the live auction: bidders, items, results, fund-a-need", () => {
  let db: Db;
  const run = randomUUID().slice(0, 8);
  const mk = (label: string): U => ({ id: randomUUID(), email: `${label}-${run}@test.invalid` });
  const owner = mk("au-owner");
  const staff = mk("au-staff");
  let orgId = "";
  let eventId = "";
  let auctionId = "";
  const slug = `brunch-${run}`;
  const auth = (u: U) => ({ authorization: `Bearer token:${u.id}:aal2`, ...json });
  const call = (u: U, method: string, path: string, body?: unknown) => app.request(`/api/v1/orgs/${orgId}${path}`, { method, headers: auth(u), body: body ? JSON.stringify(body) : undefined });
  const j = async <T>(r: Response) => (await r.json()) as T;

  beforeAll(async () => {
    process.env.INTEGRATIONS_KEY ??= randomBytes(32).toString("base64");
    db = createDb(DATABASE_URL);
    setDb(db);
    setVerifier(async (token) => {
      const [, sub, aal] = token.split(":");
      return { sub, aal };
    });
    setMailer({ from: "test", send: async () => {} });
    for (const u of [owner, staff]) {
      await db.execute(sql`
        insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
        values (${u.id}, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', ${u.email}, '', now(), '{"provider":"email","providers":["email"]}', '{}', now(), now())`);
    }
    orgId = (await j<{ id: string }>(await app.request("/api/v1/orgs", { method: "POST", headers: auth(owner), body: JSON.stringify({ name: "Heroes Brunch Shelter" }) }))).id;
    await db.execute(sql`insert into org_memberships (org_id, user_id, role, status, accepted_at) values (${orgId}, ${staff.id}, 'staff', 'active', now())`);
    await db.execute(sql`insert into organization_modules (org_id, module) values (${orgId}, 'events')`);
    eventId = (await j<{ id: string }>(await call(owner, "POST", "/events", { slug, title: "Heroes Brunch", startsAt: "2027-03-14T11:00", publicOn: true }))).id;
    const seat = (await j<{ id: string }>(await call(owner, "POST", `/events/${eventId}/tickets`, { name: "Guest", price: "0" }))).id;
    // Two guests registered through the event's own (free) checkout.
    const reg = await app.request(`/api/v1/public/event/${slug}/checkout`, {
      method: "POST",
      headers: { ...json, "x-forwarded-for": `203.0.113.${randomUUID()}` },
      body: JSON.stringify({ buyer: { name: "Riley Dunn", email: `riley-${run}@example.org` }, tickets: [{ ticketTypeId: seat, name: "Riley Dunn" }, { ticketTypeId: seat, name: "Avery Moss", email: `avery-${run}@example.org` }] }),
    });
    expect(reg.status).toBe(200);
  });

  afterAll(async () => {
    await db.execute(sql`delete from organizations where id = ${orgId}`);
    for (const u of [owner, staff]) await db.execute(sql`delete from auth.users where id = ${u.id}`);
    setMailer(undefined);
    setVerifier(undefined);
    setDb(undefined);
  });

  it("needs the auction module; owners add it; it starts with the default settings", async () => {
    expect((await call(owner, "POST", `/events/${eventId}/auction`)).status).toBe(403);
    await db.execute(sql`insert into organization_modules (org_id, module) values (${orgId}, 'auction')`);
    expect((await call(staff, "POST", `/events/${eventId}/auction`)).status).toBe(403);
    const r = await call(owner, "POST", `/events/${eventId}/auction`);
    expect(r.status).toBe(201);
    const a = await j<{ id: string; payMode: string; numberMode: string; cardRequired: boolean; nextNumber: number; status: string }>(r);
    expect(a).toMatchObject({ payMode: "card_on_file", numberMode: "sequence", cardRequired: false, nextNumber: 101, status: "setup" });
    auctionId = a.id;
  });

  it("staff open bidding but cannot change the settings", async () => {
    expect((await call(staff, "PUT", `/auctions/${auctionId}/settings`, { payMode: "desk", numberMode: "sequence", cardRequired: false })).status).toBe(403);
    await expect(withRls(db, userClaims(staff.id, "aal2"), (tx) => tx.execute(sql`update auctions set pay_mode = 'desk' where id = ${auctionId}`))).rejects.toThrow();
    expect((await call(staff, "PUT", `/auctions/${auctionId}/status`, { status: "open" })).status).toBe(200);
  });

  it("gives every guest a number in order, one more at the door, and refuses a taken number", async () => {
    expect(await j(await call(staff, "POST", `/auctions/${auctionId}/bidders/number-all`))).toEqual({ added: 2 });
    expect(await j(await call(staff, "POST", `/auctions/${auctionId}/bidders/number-all`))).toEqual({ added: 0 });
    const door = await j<{ number: number }>(await call(staff, "POST", `/auctions/${auctionId}/bidders`, { name: "Blair Ortiz", email: `blair-${run}@example.org` }));
    expect(door.number).toBe(103);
    const list = await j<{ items: { number: number; name: string; constituentId: string | null }[] }>(await call(staff, "GET", `/auctions/${auctionId}/bidders`));
    expect(list.items.map((b) => [b.number, b.name])).toEqual([[101, "Avery Moss"], [102, "Riley Dunn"], [103, "Blair Ortiz"]]);
    expect(list.items.every((b) => b.constituentId)).toBe(true);
    expect((await call(staff, "POST", `/auctions/${auctionId}/bidders`, { name: "Again", number: 101 })).status).toBe(409);

    // Pre-printed paddles: a number must be typed.
    expect((await call(owner, "PUT", `/auctions/${auctionId}/settings`, { payMode: "card_on_file", numberMode: "manual", cardRequired: false })).status).toBe(200);
    expect((await call(staff, "POST", `/auctions/${auctionId}/bidders`, { name: "Casey Ng" })).status).toBe(400);
    expect(await j(await call(staff, "POST", `/auctions/${auctionId}/bidders`, { name: "Casey Ng", number: 250 }))).toMatchObject({ number: 250 });
    expect((await call(owner, "PUT", `/auctions/${auctionId}/settings`, { payMode: "card_on_file", numberMode: "sequence", cardRequired: false })).status).toBe(200);
  });

  it("check-in shows each guest's bidder number", async () => {
    const guests = await j<{ items: { name: string; bidderNumber: number | null }[] }>(await call(staff, "GET", `/events/${eventId}/guests`));
    expect(guests.items.map((g) => [g.name, g.bidderNumber])).toEqual([["Avery Moss", 101], ["Riley Dunn", 102]]);
  });

  it("staff never read a bidder's saved-card ids", async () => {
    await expect(withRls(db, userClaims(owner.id, "aal2"), (tx) => tx.execute(sql`select stripe_payment_method_id from auction_bidders where auction_id = ${auctionId}`))).rejects.toThrow();
  });

  let items: { id: string; name: string }[] = [];
  it("keeps the item list in the order it is called", async () => {
    for (const [name, fmv] of [["Weekend at Moosehead Lake", "400"], ["Signed Red Sox ball", "150"], ["Dinner for six", "300"]] as const) {
      expect((await call(staff, "POST", `/auctions/${auctionId}/items`, { name, fairMarketValue: fmv, donatedBy: "A friend" })).status).toBe(201);
    }
    items = (await j<{ items: { id: string; name: string }[] }>(await call(staff, "GET", `/auctions/${auctionId}/items`))).items;
    await call(staff, "PUT", `/auctions/${auctionId}/items/order`, { itemIds: [items[2]!.id, items[0]!.id, items[1]!.id] });
    const ordered = (await j<{ items: { name: string }[] }>(await call(staff, "GET", `/auctions/${auctionId}/items`))).items.map((i) => i.name);
    expect(ordered).toEqual(["Dinner for six", "Weekend at Moosehead Lake", "Signed Red Sox ball"]);
  });

  it("records each winner and amount, refuses an unknown number, and can skip or clear", async () => {
    const [lake, ball, dinner] = items;
    expect((await call(staff, "POST", `/auctions/${auctionId}/items/${lake!.id}/result`, { bidderNumber: 999, amount: "500" })).status).toBe(400);
    expect((await call(staff, "POST", `/auctions/${auctionId}/items/${lake!.id}/result`, { bidderNumber: 101 })).status).toBe(400);
    expect(await j(await call(staff, "POST", `/auctions/${auctionId}/items/${lake!.id}/result`, { bidderNumber: 101, amount: "1200" }))).toEqual({ ok: true, bidderName: "Avery Moss" });
    expect(await j(await call(staff, "POST", `/auctions/${auctionId}/items/${dinner!.id}/result`, { bidderNumber: 102, amount: "650" }))).toMatchObject({ bidderName: "Riley Dunn" });
    expect((await call(staff, "POST", `/auctions/${auctionId}/items/${ball!.id}/result`, { skipped: true })).status).toBe(200);
    const list = (await j<{ items: { name: string; winningNumber: number | null; winningAmount: string | null; skipped: boolean }[] }>(await call(staff, "GET", `/auctions/${auctionId}/items`))).items;
    expect(list.map((i) => [i.name, i.winningNumber, i.winningAmount, i.skipped])).toEqual([
      ["Dinner for six", 102, "650.00", false],
      ["Weekend at Moosehead Lake", 101, "1200.00", false],
      ["Signed Red Sox ball", null, null, true],
    ]);
    // A won item cannot be deleted.
    expect((await call(owner, "DELETE", `/auctions/${auctionId}/items/${lake!.id}`)).status).toBe(409);
  });

  it("takes fund-a-need paddles, and takes one back", async () => {
    expect((await call(staff, "POST", `/auctions/${auctionId}/pledges`, { bidderNumber: 999, amount: "500" })).status).toBe(400);
    await call(staff, "POST", `/auctions/${auctionId}/pledges`, { bidderNumber: 101, amount: "500", levelLabel: "A month of food for the kennels" });
    await call(staff, "POST", `/auctions/${auctionId}/pledges`, { bidderNumber: 103, amount: "250" });
    const oops = await j<{ id: string }>(await call(staff, "POST", `/auctions/${auctionId}/pledges`, { bidderNumber: 102, amount: "250" }));
    expect((await call(staff, "DELETE", `/auction-pledges/${oops.id}`)).status).toBe(204);
    const totals = await j(await call(staff, "GET", `/auctions/${auctionId}/totals`));
    expect(totals).toEqual({ itemsSold: 2, itemsLeft: 0, itemsTotal: "1850.00", pledges: 2, pledgesTotal: "750.00", total: "2600.00", bidders: 4 });
    const bidders = (await j<{ items: { number: number; total: string }[] }>(await call(staff, "GET", `/auctions/${auctionId}/bidders`))).items;
    expect(bidders.find((b) => b.number === 101)!.total).toBe("1700.00");
  });

  it("a checked-out auction's results are final", async () => {
    await withRls(db, systemClaims(orgId), (tx) => tx.execute(sql`update auctions set status = 'checked_out' where id = ${auctionId}`));
    expect((await call(staff, "POST", `/auctions/${auctionId}/items/${items[1]!.id}/result`, { bidderNumber: 101, amount: "10" })).status).toBe(409);
    expect((await call(staff, "PUT", `/auctions/${auctionId}/status`, { status: "open" })).status).toBe(404);
  });
});
