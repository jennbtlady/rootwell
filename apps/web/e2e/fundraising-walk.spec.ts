import { expect, test } from "@playwright/test";
import { confirmIn, expectAccessible, signIn, state } from "./helpers";

/**
 * The Mutt Strut stage, end to end (milestone 3): a walker on a phone buys their entry, signs
 * up and makes their fundraising page in one flow; a friend gives to the walk; at the walk,
 * staff check the walker in. Uses the walk event and campaign the events and peer files made.
 */
test.describe.serial("the walk, end to end", () => {
  const s = state();
  const org = `/app/orgs/${s.orgId}`;
  const eventSlug = `e2e-strut-${s.run}`;
  const walkerEmail = `walker-${s.run}@example.org`;
  let pagePath = "";

  test("an owner links the walk to its campaign and lets walkers make pages", async ({ page }) => {
    await signIn(page, s.owner);
    await page.goto(`${org}/settings/integrations`);
    await page.getByRole("button", { name: "Connect Stripe" }).click();
    await page.getByRole("button", { name: "Connect test account" }).click();
    await page.waitForURL(/settings\/integrations\?connected=stripe/);
    await page.goto(`${org}/fundraising/events`);
    await page.getByRole("link", { name: "E2E Mutt Strut" }).click();
    await page.getByLabel(/^Campaign/).selectOption({ label: `E2E Walk ${s.run}` });
    await page.getByRole("checkbox", { name: "Walkers make a fundraising page" }).check();
    await page.getByRole("button", { name: "Save" }).first().click();
    await expect(page.getByText("Saved")).toBeVisible();
  });

  test("a walker on a phone registers, signs up and makes their page in one flow", async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width: 375, height: 812 } });
    const p = await ctx.newPage();
    await p.goto(`/e/${eventSlug}`);
    await p.getByLabel("How many Walker").selectOption("1");
    await p.getByRole("textbox", { name: /Your name$/ }).fill("Morgan Hale");
    await p.getByRole("textbox", { name: /Your email$/ }).fill(walkerEmail);
    await p.getByRole("textbox", { name: /Guest's name$/ }).fill("Morgan Hale");
    await p.getByRole("combobox", { name: /T-shirt size/ }).selectOption("M");
    await expect(p.getByRole("checkbox", { name: "I'll raise money too" })).toBeChecked();
    await p.getByRole("button", { name: /Continue to payment/ }).click();
    await p.getByLabel("Name on card").fill("Morgan Hale");
    await p.getByLabel("Email").fill(walkerEmail);
    await p.getByLabel("Street address").fill("2 Elm St");
    await p.getByLabel("City").fill("Augusta");
    await p.getByLabel("State").fill("ME");
    await p.getByLabel("ZIP code").fill("04330");
    await p.getByRole("button", { name: "Pay $25.00" }).click();

    // Straight on to sign-up, with the name and email from the order.
    await p.waitForURL(/\/sign-up\?next=/);
    await expect(p.getByRole("textbox", { name: /Your name/ })).toHaveValue("Morgan Hale");
    await expect(p.getByRole("textbox", { name: /Email/ })).toHaveValue(walkerEmail);
    await p.getByLabel("Password").fill(`walker-${s.run}-password`);
    await p.getByRole("button", { name: /Create account/ }).click();

    await p.waitForURL(/\/fundraise\/start\//);
    await expect(p.getByText(/You’re registered for E2E Mutt Strut/)).toBeVisible();
    await expect(p.getByRole("textbox", { name: /Page title$/ })).toHaveValue(/^Morgan walks for E2E Pantry/);
    await expectAccessible(p, "walker start page");
    await p.getByRole("button", { name: "Make my page" }).click();
    await p.waitForURL(/\/fundraise\/pages\/[0-9a-f-]{36}\?new=1/);
    pagePath = new URL((await p.getByRole("link", { name: /\/f\// }).first().getAttribute("href"))!).pathname;
    await ctx.close();
  });

  test("a friend gives to the walker's page", async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width: 375, height: 812 } });
    const give = await ctx.newPage();
    await give.goto(pagePath);
    await give.getByText("$25", { exact: true }).click();
    await give.getByRole("checkbox", { name: /cover the card fee/ }).uncheck();
    await give.getByRole("button", { name: "Give $25" }).click();
    await give.getByLabel("Name on card").fill(`Jordan Lake${s.run.slice(-3)}`);
    await give.getByLabel("Email").fill(`jordan.${s.run}@example.org`);
    await give.getByLabel("Street address").fill("3 Oak St");
    await give.getByLabel("City").fill("Augusta");
    await give.getByLabel("State").fill("ME");
    await give.getByLabel("ZIP code").fill("04330");
    await give.getByRole("button", { name: "Pay $25.00" }).click();
    await give.waitForURL(`**${pagePath}?thanks=1`);
    await expect(give.getByText("$25 raised")).toBeVisible();
    await ctx.close();
  });

  test("at the walk, staff check the walker in", async ({ page }) => {
    await signIn(page, s.staff);
    await page.goto(`${org}/fundraising/events`);
    await page.getByRole("link", { name: "E2E Mutt Strut" }).click();
    await page.getByRole("navigation", { name: "Event" }).getByRole("link", { name: "Check-in" }).click();
    await page.getByRole("searchbox", { name: "Find a guest" }).fill("Morgan");
    await page.getByRole("button", { name: "Check in Morgan Hale" }).click();
    await expect(page.getByText("Morgan Hale is checked in")).toBeVisible();
  });

  test("leave Stripe disconnected for the next file", async ({ page }) => {
    await signIn(page, s.owner);
    await page.goto(`${org}/settings/integrations`);
    await page.getByRole("button", { name: "Disconnect" }).first().click();
    await confirmIn(page, "Disconnect Stripe");
    await expect(page.getByRole("button", { name: "Connect Stripe" })).toBeVisible();
  });
});
