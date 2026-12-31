import { randomBytes, randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, userClaims, withRls, type Db } from "@maple/db";
import { app, setDb, setMailer, setVerifier, type Mail } from "../src";
import { SimulatedStripeGateway, setStripeGateway } from "../src/integrations";

/**
 * People raising money for you (the Mutt Strut stage, milestone 1). A supporter with their own
 * account makes a page and a team; another joins the team; donors give through the pages; the
 * organization sees each gift credited to the donor, the fundraiser and the team. Supporters
 * see only their own pages and never the organization's records.
 */
const DATABASE_URL = process.env.DATABASE_URL;
const json = { "content-type": "application/json" };
const form = { "content-type": "application/x-www-form-urlencoded" };
type U = { id: string; email: string };

describe.skipIf(!DATABASE_URL)("people raising money for you", () => {
  let db: Db;
  const run = randomUUID().slice(0, 8);
  const mk = (label: string): U => ({ id: randomUUID(), email: `${label}-${run}@test.invalid` });
  const owner = mk("peer-owner");
  const staff = mk("peer-staff");
  const riley = mk("riley");
  const sam = mk("sam");
  let orgId = "";
  let fundId = "";
  let campaignId = "";
  let accountId = "";
  const slug = `mutt-strut-${run}`;
  const sent: Mail[] = [];
  const auth = (u: U, aal = "aal2") => ({ authorization: `Bearer token:${u.id}:${aal}`, ...json });
  const call = (u: U, method: string, path: string, body?: unknown) => app.request(`/api/v1/orgs/${orgId}${path}`, { method, headers: auth(u), body: body ? JSON.stringify(body) : undefined });
  const as = (u: U, method: string, path: string, body?: unknown) => app.request(`/api/v1${path}`, { method, headers: auth(u, "aal1"), body: body ? JSON.stringify(body) : undefined });
  const pub = async (path: string) => app.request(`/api/v1/public${path}`);
  const gw = new SimulatedStripeGateway("whsec_test_peer", () => "http://localhost:3000", async (body, signature) => {
    const r = await app.request("/api/v1/webhooks/stripe", { method: "POST", headers: { ...json, "stripe-signature": signature }, body });
    expect(r.status).toBe(200);
  });

  async function give(body: Record<string, unknown>, donor: { name: string; email: string }) {
    const r = await app.request(`/api/v1/public/campaign/${slug}/checkout`, { method: "POST", headers: { ...json, "x-forwarded-for": `203.0.113.${randomUUID()}` }, body: JSON.stringify(body) });
    expect(r.status, await r.clone().text()).toBe(200);
    const path = new URL(((await r.json()) as { url: string }).url).pathname;
    const pay = await app.request(path, { method: "POST", headers: form, body: new URLSearchParams({ ...donor, line1: "1 Water St", city: "Augusta", state: "ME", postal: "04330" }).toString() });
    expect(pay.status).toBe(303);
  }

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
    for (const u of [owner, staff, riley, sam]) {
      await db.execute(sql`
        insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
        values (${u.id}, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', ${u.email}, '', now(), '{"provider":"email","providers":["email"]}', '{}', now(), now())`);
    }
    orgId = ((await (await app.request("/api/v1/orgs", { method: "POST", headers: auth(owner), body: JSON.stringify({ name: "Kennebec Walk Shelter" }) })).json()) as { id: string }).id;
    await db.execute(sql`insert into org_memberships (org_id, user_id, role, status, accepted_at) values (${orgId}, ${staff.id}, 'staff', 'active', now())`);
    fundId = ((await (await call(owner, "POST", "/coding/funds", { name: "Animal care" })).json()) as { id: string }).id;
    campaignId = ((await (await call(owner, "POST", "/coding/campaigns", { name: `Mutt Strut ${run}`, goalAmount: "10000" })).json()) as { id: string }).id;
    const start = new URL(((await (await call(owner, "POST", "/integrations/stripe/connect")).json()) as { url: string }).url);
    const approve = await app.request("/api/v1/stripe-sim/connect", { method: "POST", headers: form, body: new URLSearchParams({ state: start.searchParams.get("state")!, redirect_uri: start.searchParams.get("redirect_uri")! }).toString() });
    const back = new URL(approve.headers.get("location")!);
    accountId = ((await (await call(owner, "POST", "/integrations/stripe/complete", { code: back.searchParams.get("code"), state: back.searchParams.get("state") })).json()) as { accountId: string }).accountId;
    expect(accountId).toBeTruthy();
  });

  afterAll(async () => {
    await db.execute(sql`delete from organizations where id = ${orgId}`);
    for (const u of [owner, staff, riley, sam]) await db.execute(sql`delete from auth.users where id = ${u.id}`);
    setStripeGateway(undefined);
    setMailer(undefined);
    setVerifier(undefined);
    setDb(undefined);
  });

  const settings = () => ({ slug, story: "Walk with us for the animals.", publicOn: true, showLeaderboard: true, approvePagesFirst: false, yearRound: false, fundId, goalAmount: "10000" });

  it("needs the people-raising-money module", async () => {
    expect((await call(owner, "GET", "/peer/campaigns")).status).toBe(403);
    await db.execute(sql`insert into organization_modules (org_id, module) values (${orgId}, 'peer_fundraising')`);
    expect((await call(owner, "GET", "/peer/campaigns")).status).toBe(200);
  });

  it("owners put a campaign on the web; staff cannot; the public sees nothing private", async () => {
    const st = await call(staff, "PUT", `/peer/campaigns/${campaignId}`, settings());
    expect(st.status, await st.clone().text()).toBe(403);
    expect((await call(owner, "PUT", `/peer/campaigns/${campaignId}`, { ...settings(), slug: null })).status).toBe(400);
    expect((await call(owner, "PUT", `/peer/campaigns/${campaignId}`, settings())).status).toBe(200);
    const r = await pub(`/campaign/${slug}`);
    expect(r.status).toBe(200);
    const body = await r.text();
    expect(JSON.parse(body)).toMatchObject({ name: `Mutt Strut ${run}`, takingGifts: true, raised: 0, pages: 0 });
    for (const secret of [orgId, accountId, fundId]) expect(body).not.toContain(secret);
  });

  let rileyPage = "";
  let rileySlug = "";
  let teamId = "";
  it("a supporter makes a page and starts a team; another joins it", async () => {
    const r = await as(riley, "POST", `/supporter/campaigns/${slug}/pages`, { firstName: "Riley", lastName: "Dunn", title: "Riley walks for Biscuit", story: "Help me help them.", goal: 500, newTeamName: "Paws Patrol" });
    expect(r.status, await r.clone().text()).toBe(201);
    const made = (await r.json()) as { pageId: string; slug: string; status: string; teamId: string };
    expect(made.status).toBe("live");
    rileyPage = made.pageId;
    rileySlug = made.slug;
    teamId = made.teamId;

    const camp = (await (await as(sam, "GET", `/supporter/campaigns/${slug}`)).json()) as { teams: { id: string; name: string }[] };
    expect(camp.teams).toEqual([{ id: teamId, name: "Paws Patrol" }]);
    const s = await as(sam, "POST", `/supporter/campaigns/${slug}/pages`, { firstName: "Sam", lastName: "Lee", title: "Sam's strut", joinTeamId: teamId });
    expect(s.status).toBe(201);

    // Each supporter sees only their own pages.
    const mine = (await (await as(sam, "GET", "/supporter/pages")).json()) as { items: { title: string; teamName: string }[] };
    expect(mine.items).toEqual([expect.objectContaining({ title: "Sam's strut", teamName: "Paws Patrol" })]);
    expect((await as(sam, "GET", `/supporter/pages/${rileyPage}`)).status).toBe(404);
    expect((await as(sam, "PATCH", `/supporter/pages/${rileyPage}`, { title: "Mine now" })).status).toBe(404);
    // Only the captain renames the team.
    expect((await as(sam, "PATCH", `/supporter/teams/${teamId}`, { name: "Sam's team" })).status).toBe(403);
    expect((await as(riley, "PATCH", `/supporter/teams/${teamId}`, { name: "Paws Patrol", story: "We walk together." })).status).toBe(200);
  });

  it("supporters cannot reach the organization's records or change a page's status", async () => {
    const r = await withRls(db, userClaims(riley.id, "aal1"), async (tx) => ({
      donors: (await tx.execute(sql`select count(*)::int as n from constituents where org_id = ${orgId}`))[0] as { n: number },
      gifts: (await tx.execute(sql`select count(*)::int as n from gifts where org_id = ${orgId}`))[0] as { n: number },
    }));
    expect(r).toEqual({ donors: { n: 0 }, gifts: { n: 0 } });
    await expect(withRls(db, userClaims(riley.id, "aal1"), (tx) => tx.execute(sql`update fundraiser_pages set status = 'hidden' where id = ${rileyPage}`))).rejects.toThrow();
    // Staff routes show a supporter nothing: RLS returns no campaigns.
    expect(await (await call(riley, "GET", "/peer/campaigns")).json()).toEqual({ items: [] });
    expect((await call(riley, "GET", `/peer/campaigns/${campaignId}`)).status).toBe(404);
  });

  it("gifts through a page credit the donor, the fundraiser and the team, and tell the fundraiser", async () => {
    sent.length = 0;
    await give({ amount: 40, fundraiserSlug: rileySlug, message: "Go Riley!" }, { name: "Avery Moss", email: `avery-${run}@example.org` });
    await give({ amount: 25, teamSlug: (await (await pub(`/fundraiser/${rileySlug}`)).json() as { team: { slug: string } }).team.slug }, { name: "Blair Ortiz", email: `blair-${run}@example.org` });
    const gifts = await withRls(db, userClaims(owner.id, "aal2"), (tx) =>
      tx.execute(sql`select amount::text, fundraiser_page_id, campaign_id, fund_id, donor_message from gifts where org_id = ${orgId} order by created_at`),
    );
    expect(gifts).toEqual([
      { amount: "40.00", fundraiser_page_id: rileyPage, campaign_id: campaignId, fund_id: fundId, donor_message: "Go Riley!" },
      // A team page's gift goes to the captain's page.
      { amount: "25.00", fundraiser_page_id: rileyPage, campaign_id: campaignId, fund_id: fundId, donor_message: null },
    ]);
    expect(sent.filter((m) => m.to === riley.email).map((m) => m.subject)).toEqual(["New gift on your page: $40.00", "New gift on your page: $25.00"]);

    const page = (await (await pub(`/fundraiser/${rileySlug}`)).json()) as { raised: number; donors: number; supporters: { name: string; message: string | null }[]; fundraiser: string };
    expect(page).toMatchObject({ raised: 65, donors: 2, fundraiser: "Riley D." });
    expect(page.supporters.map((x) => x.name).sort()).toEqual(["Avery M.", "Blair O."]);
    const camp = (await (await pub(`/campaign/${slug}`)).json()) as { raised: number; pages: number; topPages: { title: string; raised: number }[]; teams: { name: string; raised: number; members: number }[] };
    expect(camp).toMatchObject({ raised: 65, pages: 2 });
    expect(camp.topPages[0]).toMatchObject({ title: "Riley walks for Biscuit", raised: 65 });
    expect(camp.teams).toEqual([expect.objectContaining({ name: "Paws Patrol", raised: 65, members: 2 })]);
  });

  it("the supporter's dashboard shows their total, donors and words to share", async () => {
    const d = (await (await as(riley, "GET", `/supporter/pages/${rileyPage}`)).json()) as { raised: string; donors: { name: string }[]; url: string; suggestedMessages: string[] };
    expect(d.raised).toBe("65.00");
    expect(d.donors.map((x) => x.name).sort()).toEqual(["Avery Moss", "Blair Ortiz"]);
    expect(d.url).toContain(`/f/${rileySlug}`);
    expect(d.suggestedMessages[0]).toContain("Kennebec Walk Shelter");
  });

  it("staff see each page's total and the new donors it brought in, and can hide a page", async () => {
    const r = (await (await call(staff, "GET", `/peer/campaigns/${campaignId}`)).json()) as { pages: { id: string; fundraiser: string; raised: string; donors: number; newDonors: number }[]; teams: { name: string; raised: string }[] };
    expect(r.pages.find((p) => p.id === rileyPage)).toMatchObject({ fundraiser: "Riley Dunn", raised: "65.00", donors: 2, newDonors: 2 });
    expect(r.teams).toEqual([expect.objectContaining({ name: "Paws Patrol", raised: "65.00" })]);
    const donors = (await (await call(staff, "GET", `/peer/pages/${rileyPage}/donors`)).json()) as { items: { name: string; firstTimeDonor: boolean; message: string | null }[] };
    expect(donors.items.find((x) => x.name === "Avery Moss")).toMatchObject({ firstTimeDonor: true, message: "Go Riley!" });

    expect((await call(staff, "PATCH", `/peer/pages/${rileyPage}`, { status: "hidden" })).status).toBe(200);
    expect((await pub(`/fundraiser/${rileySlug}`)).status).toBe(404);
    expect((await call(staff, "PATCH", `/peer/pages/${rileyPage}`, { status: "live" })).status).toBe(200);
    expect((await pub(`/fundraiser/${rileySlug}`)).status).toBe(200);
  });

  it("with approve-first, a new page waits for staff", async () => {
    expect((await call(owner, "PUT", `/peer/campaigns/${campaignId}`, { ...settings(), approvePagesFirst: true })).status).toBe(200);
    const late = mk("late");
    await db.execute(sql`
      insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
      values (${late.id}, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', ${late.email}, '', now(), '{"provider":"email","providers":["email"]}', '{}', now(), now())`);
    const made = (await (await as(late, "POST", `/supporter/campaigns/${slug}/pages`, { firstName: "Casey", lastName: "Ng", title: "Casey's walk" })).json()) as { pageId: string; slug: string; status: string };
    expect(made.status).toBe("pending");
    expect((await pub(`/fundraiser/${made.slug}`)).status).toBe(404);
    expect((await call(staff, "PATCH", `/peer/pages/${made.pageId}`, { status: "live" })).status).toBe(200);
    expect((await pub(`/fundraiser/${made.slug}`)).status).toBe(200);
    await db.execute(sql`delete from fundraiser_pages where id = ${made.pageId}`);
    await db.execute(sql`delete from auth.users where id = ${late.id}`);
  });

  it("a refund comes off the page's total", async () => {
    const charge = (await db.execute(sql`select external_id from gifts where org_id = ${orgId} and amount = 40`))[0] as { external_id: string };
    await gw.refund(accountId, charge.external_id);
    const page = (await (await pub(`/fundraiser/${rileySlug}`)).json()) as { raised: number; donors: number };
    expect(page).toMatchObject({ raised: 25 });
  });

  it("a campaign taken off the web closes its pages and new sign-ups", async () => {
    expect((await call(owner, "PUT", `/peer/campaigns/${campaignId}`, { ...settings(), publicOn: false })).status).toBe(200);
    expect((await pub(`/campaign/${slug}`)).status).toBe(404);
    expect((await pub(`/fundraiser/${rileySlug}`)).status).toBe(404);
    expect((await as(sam, "POST", `/supporter/campaigns/${slug}/pages`, { firstName: "Sam", lastName: "Lee", title: "Again" })).status).toBe(404);
  });
});
