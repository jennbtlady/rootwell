import { expect, test } from "@playwright/test";
import { expectAccessible, signIn, state } from "./helpers";

/**
 * The live auction in the browser (docs/fundraising/live-auction.md, part 1). An owner sets up
 * a gala with two registered guests, adds an auction, gives every guest a bidder number, adds
 * one more at the door and two items. On a tablet, staff record a winner, skip an item, and
 * take a fund-a-need paddle. Check-in shows bidder numbers. No payment yet (part 2).
 */
test.describe.serial("the live auction", () => {
  const s = state();
  const org = `/app/orgs/${s.orgId}`;
  const slug = `e2e-gala-${s.run}`;
  let eventPath = "";

  test("an owner sets up a gala with an auction, bidders and items", async ({ page, browser }) => {
    await signIn(page, s.owner);
    await page.goto(`${org}/fundraising/events/new`);
    await page.getByRole("textbox", { name: /Title$/ }).fill("E2E Heroes Gala");
    await page.getByRole("textbox", { name: /Web address$/ }).fill(slug);
    await page.getByLabel("Starts").fill("2027-03-14T18:00");
    await page.getByRole("checkbox", { name: "On the web" }).check();
    await page.getByRole("button", { name: "Make event" }).click();
    await page.waitForURL(/\/fundraising\/events\/[0-9a-f-]{36}$/);
    eventPath = new URL(page.url()).pathname;
    await page.getByRole("button", { name: "Add a ticket" }).click();
    await page.getByRole("textbox", { name: /Ticket name$/ }).fill("Guest");
    await page.getByRole("textbox", { name: /Price$/ }).fill("0");
    await page.getByRole("button", { name: "Save ticket" }).click();
    await expect(page.getByRole("button", { name: "Edit Guest" })).toBeVisible();

    // Two guests register for free.
    // They come from their own address, so this checkout does not count toward the 10 per
    // 10 minutes that the rest of the run shares.
    const ctx = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": `gala-${s.run}` } });
    const reg = await ctx.newPage();
    await reg.goto(`/e/${slug}`);
    await reg.getByLabel("How many Guest").selectOption("2");
    await reg.getByRole("textbox", { name: /Your name$/ }).fill("Riley Dunn");
    await reg.getByRole("textbox", { name: /Your email$/ }).fill(`riley.gala.${s.run}@example.org`);
    await reg.getByRole("textbox", { name: /Guest's name$/ }).first().fill("Riley Dunn");
    await reg.getByRole("textbox", { name: /Guest's name$/ }).nth(1).fill("Avery Moss");
    await reg.getByRole("button", { name: "Get my tickets" }).click();
    await reg.waitForURL(/\/tickets\//);
    await ctx.close();

    await page.goto(`${eventPath}/auction`);
    await page.getByRole("button", { name: "Add a live auction" }).click();
    await expect(page.getByText("Getting ready")).toBeVisible();
    await page.getByRole("button", { name: "Give every guest a number" }).click();
    await expect(page.getByText("2 guests have numbers")).toBeVisible();
    await page.locator("#bidder-name").fill("Blair Ortiz");
    await page.getByRole("button", { name: "Add bidder" }).click();
    await expect(page.getByText("Blair Ortiz is bidder 103")).toBeVisible();

    for (const [name, value] of [["Weekend at Moosehead Lake", "400"], ["Signed Red Sox ball", "150"]] as const) {
      await page.getByRole("button", { name: "Add an item" }).click();
      await page.locator("#it-name").fill(name);
      await page.locator("#it-fmv").fill(value);
      await page.getByRole("button", { name: "Save item" }).click();
      await expect(page.getByText(name, { exact: true })).toBeVisible();
    }
    await expectAccessible(page, "auction setup");
  });

  test("on a tablet, staff record a winner, skip an item and take a fund-a-need paddle", async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width: 1024, height: 768 } });
    const p = await ctx.newPage();
    await signIn(p, s.staff);
    await p.goto(`${eventPath}/recorder`);
    await expect(p.getByRole("heading", { name: "Weekend at Moosehead Lake" })).toBeVisible();
    await expectAccessible(p, "recorder");
    await p.locator("#rec-number").fill("999");
    await expect(p.getByText("No bidder 999")).toBeVisible();
    await p.locator("#rec-number").fill("101");
    await expect(p.getByText("101: Avery Moss")).toBeVisible();
    await p.locator("#rec-amount").fill("1200");
    await p.getByRole("button", { name: "Save and next" }).click();
    await expect(p.getByRole("heading", { name: "Signed Red Sox ball" })).toBeVisible();
    await p.getByRole("button", { name: "Skip" }).click();
    await expect(p.getByText("Every item has a result")).toBeVisible();

    await p.locator("#fan-level").fill("500");
    await p.locator("#fan-number").fill("102");
    await expect(p.getByText("102: Riley Dunn").first()).toBeVisible();
    await p.getByRole("button", { name: "Add paddle" }).click();
    await expect(p.getByText("Tonight: $1,700.00")).toBeVisible();
    await ctx.close();
  });

  test("check-in shows each guest's bidder number", async ({ page }) => {
    await signIn(page, s.staff);
    await page.goto(`${eventPath}/checkin`);
    await expect(page.getByLabel("Bidder number 101")).toBeVisible();
    await expect(page.getByLabel("Bidder number 102")).toBeVisible();
  });
});
