import { expect, test } from "@playwright/test";
import { confirmIn, expectAccessible, signIn, state } from "./helpers";

/**
 * Events and tickets in the browser (the Mutt Strut stage, milestone 2). An owner sets up a
 * walk with a ticket and a T-shirt question; a buyer on a phone buys two tickets and adds a
 * gift; the ticket page shows a code for each guest; staff check one in by name and one by
 * the code from their ticket, and see the numbers.
 *
 * Runs before phase-5-giving.spec.ts, which connects Stripe itself, so this file connects
 * Stripe and disconnects it at the end.
 */
test.describe.serial("events and tickets", () => {
  const s = state();
  const org = `/app/orgs/${s.orgId}`;
  const slug = `e2e-strut-${s.run}`;
  let eventPath = "";
  let codes: string[] = [];

  test("an owner sets up a walk with a ticket and a question", async ({ page }) => {
    await signIn(page, s.owner);
    await page.goto(`${org}/settings/integrations`);
    await page.getByRole("button", { name: "Connect Stripe" }).click();
    await page.getByRole("button", { name: "Connect test account" }).click();
    await page.waitForURL(/settings\/integrations\?connected=stripe/);

    await page.goto(`${org}/fundraising`);
    await page.getByRole("navigation", { name: "Fundraising", exact: true }).filter({ visible: true }).getByRole("link", { name: "Events" }).click();
    await page.getByRole("link", { name: "New event" }).click();
    await page.getByRole("textbox", { name: /Title$/ }).fill("E2E Mutt Strut");
    await page.getByRole("textbox", { name: /Web address$/ }).fill(slug);
    await page.getByLabel("Starts").fill("2027-05-15T09:00");
    await page.getByLabel("Place").fill("Mill Park");
    await page.getByRole("checkbox", { name: "On the web" }).check();
    await expectAccessible(page, "new event");
    await page.getByRole("button", { name: "Make event" }).click();
    await page.waitForURL(/\/fundraising\/events\/[0-9a-f-]{36}$/);
    eventPath = new URL(page.url()).pathname;

    await page.getByRole("button", { name: "Add a ticket" }).click();
    await page.getByRole("textbox", { name: /Ticket name$/ }).fill("Walker");
    await page.getByRole("textbox", { name: /Price$/ }).fill("25");
    await page.getByLabel("Value received").fill("10");
    await page.getByRole("button", { name: "Save ticket" }).click();
    await expect(page.getByText("$10.00 value received")).toBeVisible();

    await page.getByRole("button", { name: "Add a question" }).click();
    await page.getByRole("textbox", { name: /Question$/ }).fill("T-shirt size");
    await page.getByRole("textbox", { name: /Choices$/ }).fill("S, M, L");
    await page.getByRole("button", { name: "Save question" }).click();
    await expect(page.getByText(": S, M, L")).toBeVisible();
    await expectAccessible(page, "event setup");
  });

  test("a buyer on a phone buys two tickets and adds a gift", async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width: 375, height: 812 } });
    const p = await ctx.newPage();
    await p.goto(`/e/${slug}`);
    await expect(p.getByRole("heading", { name: "E2E Mutt Strut", level: 1 })).toBeVisible();
    await p.getByLabel("How many Walker").selectOption("2");
    await p.getByRole("textbox", { name: /Your name$/ }).fill("Riley Dunn");
    await p.getByRole("textbox", { name: /Your email$/ }).fill(`riley.${s.run}@example.org`);
    await p.getByRole("textbox", { name: /Guest's name$/ }).first().fill("Riley Dunn");
    await p.getByRole("textbox", { name: /Guest's name$/ }).nth(1).fill("Sam Lee");
    await p.getByRole("combobox", { name: /T-shirt size/ }).first().selectOption("M");
    await p.getByRole("combobox", { name: /T-shirt size/ }).nth(1).selectOption("L");
    await p.getByLabel(/Add a gift to/).fill("10");
    await expect(p.getByText("Total $60")).toBeVisible();
    await expect(p.getByText("Of this, $40 is a tax-deductible gift.")).toBeVisible();
    await expectAccessible(p, "event checkout");
    expect(await p.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)).toBe(false);
    await p.getByRole("button", { name: "Continue to payment, $60" }).click();

    await p.getByLabel("Name on card").fill("Riley Dunn");
    await p.getByLabel("Email").fill(`riley.${s.run}@example.org`);
    await p.getByLabel("Street address").fill("1 Water St");
    await p.getByLabel("City").fill("Augusta");
    await p.getByLabel("State").fill("ME");
    await p.getByLabel("ZIP code").fill("04330");
    await p.getByRole("button", { name: "Pay $60.00" }).click();
    await p.waitForURL(/\/tickets\/.+\?paid=1/);
    await expect(p.getByText("You’re registered")).toBeVisible();
    await expect(p.getByRole("img", { name: /Check-in code for/ })).toHaveCount(2);
    await expectAccessible(p, "tickets page");
    codes = await p.locator("p.font-mono").allTextContents();
    expect(codes).toHaveLength(2);
    await ctx.close();
  });

  test("staff check one guest in by name and one by the code on their ticket", async ({ page }) => {
    await signIn(page, s.staff);
    await page.goto(`${eventPath}/guests`);
    await page.getByRole("searchbox", { name: "Find a guest" }).fill("sam");
    await expect(page.getByText("1 guest found")).toBeVisible();
    await expect(page.getByText("T-shirt size: L")).toBeVisible();
    await page.getByRole("button", { name: "Check in Sam Lee" }).click();
    await expect(page.getByText("Sam Lee is checked in")).toBeVisible();
    await expectAccessible(page, "guest list");

    // A phone camera opens the code's link: this page, with the code.
    await page.goto(`${eventPath}/checkin?code=${encodeURIComponent(codes[0]!)}`);
    await expect(page.getByText("Riley Dunn is checked in")).toBeVisible();
    await page.goto(`${eventPath}/checkin?code=not-a-code`);
    await expect(page.getByText("That ticket is not for this event")).toBeVisible();

    await page.getByRole("navigation", { name: "Event" }).getByRole("link", { name: "Report" }).click();
    await expect(page.getByText("$60.00").first()).toBeVisible();
    await expect(page.getByText("$40.00 of it is tax-deductible gifts")).toBeVisible();
    await expect(page.getByText("100% of tickets")).toBeVisible();
  });

  test("leave Stripe disconnected for the next file", async ({ page }) => {
    await signIn(page, s.owner);
    await page.goto(`${org}/settings/integrations`);
    await page.getByRole("button", { name: "Disconnect" }).first().click();
    await confirmIn(page, "Disconnect Stripe");
    await expect(page.getByRole("button", { name: "Connect Stripe" })).toBeVisible();
  });
});
