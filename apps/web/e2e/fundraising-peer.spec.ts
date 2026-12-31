import { expect, test } from "@playwright/test";
import { confirmIn, expectAccessible, signIn, state } from "./helpers";

/**
 * People raising money for you, in the browser (the Mutt Strut stage, milestone 1). An owner
 * puts a campaign on the web; a supporter on a phone signs in from the campaign page, makes a
 * page and a team; a donor on a phone gives through it; the supporter sees the gift; staff see
 * the fundraiser's total and the new donor they brought in.
 *
 * Runs before phase-5-giving.spec.ts, which connects Stripe itself, so this file connects
 * Stripe and disconnects it at the end.
 */
test.describe.serial("people raising money for you", () => {
  const s = state();
  const org = `/app/orgs/${s.orgId}`;
  const slug = `e2e-walk-${s.run}`;
  const phone = { viewport: { width: 375, height: 812 } };
  let pageUrl = "";

  test("an owner puts a campaign on the web", async ({ page }) => {
    await signIn(page, s.owner);
    await page.goto(`${org}/settings/integrations`);
    await page.getByRole("button", { name: "Connect Stripe" }).click();
    await page.getByRole("button", { name: "Connect test account" }).click();
    await page.waitForURL(/settings\/integrations\?connected=stripe/);

    await page.goto(`${org}/fundraising`);
    await page.getByRole("navigation", { name: "Fundraising", exact: true }).filter({ visible: true }).getByRole("link", { name: "Campaigns" }).click();
    await expect(page.getByRole("heading", { name: "Campaigns", level: 1 })).toBeVisible();
    await page.getByRole("link", { name: `E2E Walk ${s.run}` }).click();
    await page.getByRole("checkbox", { name: "On the web" }).check();
    await page.getByRole("textbox", { name: /Web address/ }).fill(slug);
    await page.getByLabel("Story").fill("Walk with us for the animals.");
    await expectAccessible(page, "campaign public page settings");
    await page.getByRole("button", { name: "Save" }).click();
    await expect(page.getByText("The campaign's page is on the web.")).toBeVisible();
  });

  test("a supporter on a phone signs in from the campaign page and makes a page and a team", async ({ browser }) => {
    const ctx = await browser.newContext(phone);
    const p = await ctx.newPage();
    await p.goto(`/c/${slug}`);
    await expect(p.getByRole("heading", { name: `E2E Walk ${s.run}`, level: 1 })).toBeVisible();
    await expectAccessible(p, "public campaign page");
    await p.getByRole("link", { name: "Start your fundraising page" }).click();
    await p.waitForURL(/\/sign-in\?next=/);
    await p.getByLabel("Email").fill(s.supporter.email);
    await p.getByLabel("Password").fill(s.supporter.password);
    await p.getByRole("button", { name: "Sign in", exact: true }).click();
    await p.waitForURL(`**/fundraise/start/${slug}`);

    await p.getByRole("textbox", { name: /First name$/ }).fill("Riley");
    await p.getByRole("textbox", { name: /Last name$/ }).fill(`Dunn${s.run.replace(/\d/g, "").slice(0, 3)}`);
    await p.getByRole("textbox", { name: /Page title$/ }).fill("Riley walks for Biscuit");
    await p.getByLabel(/Why you are raising money/).fill("Biscuit came from this shelter.");
    await p.getByRole("radio", { name: "Start a new team" }).check();
    await p.getByRole("textbox", { name: /Team name$/ }).fill("Paws Patrol");
    await expectAccessible(p, "start a fundraising page");
    expect(await p.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)).toBe(false);
    await p.getByRole("button", { name: "Make my page" }).click();
    await p.waitForURL(/\/fundraise\/pages\/[0-9a-f-]{36}\?new=1/);
    await expect(p.getByText("Your page is ready")).toBeVisible();
    pageUrl = new URL((await p.getByRole("link", { name: /\/f\// }).first().getAttribute("href"))!).pathname;
    expect(pageUrl).toMatch(/^\/f\/riley-walks-for-biscuit-/);
    await expectAccessible(p, "supporter page manager");
    await ctx.close();
  });

  test("a donor on a phone gives through the supporter's page", async ({ browser }) => {
    const ctx = await browser.newContext(phone);
    const give = await ctx.newPage();
    await give.goto(pageUrl);
    await expect(give.getByRole("heading", { name: "Riley walks for Biscuit" })).toBeVisible();
    await expect(give.getByRole("link", { name: "Paws Patrol" })).toBeVisible();
    await expectAccessible(give, "public fundraiser page");
    await give.getByText("$50", { exact: true }).click();
    await give.getByRole("checkbox", { name: /cover the card fee/ }).uncheck();
    await give.getByLabel(/A message for/).fill("Go Riley!");
    await give.getByRole("button", { name: "Give $50" }).click();
    await give.getByLabel("Name on card").fill(`Avery Moss${s.run.slice(-3)}`);
    await give.getByLabel("Email").fill(`avery.${s.run}@example.org`);
    await give.getByLabel("Street address").fill("1 Water St");
    await give.getByLabel("City").fill("Augusta");
    await give.getByLabel("State").fill("ME");
    await give.getByLabel("ZIP code").fill("04330");
    await give.getByRole("button", { name: "Pay $50.00" }).click();
    await give.waitForURL(`**${pageUrl}?thanks=1`);
    await expect(give.getByText("Your gift to")).toBeVisible();
    await expect(give.getByText("$50 raised")).toBeVisible();
    await expect(give.getByText("“Go Riley!”")).toBeVisible();
    await ctx.close();
  });

  test("the supporter sees the gift on their dashboard", async ({ page }) => {
    await signIn(page, s.supporter);
    await page.goto("/fundraise");
    await expect(page.getByRole("heading", { name: "Your fundraising", level: 1 })).toBeVisible();
    await expect(page.getByText("$50 raised")).toBeVisible();
    await page.getByRole("link", { name: "Riley walks for Biscuit" }).click();
    await expect(page.getByText(`Avery Moss${s.run.slice(-3)}`)).toBeVisible();
    await expect(page.getByRole("button", { name: "Copy message" }).first()).toBeVisible();
  });

  test("staff see the fundraiser's total and the new donor, and can hide the page", async ({ page }) => {
    await signIn(page, s.owner);
    await page.goto(`${org}/fundraising/campaigns`);
    await page.getByRole("link", { name: `E2E Walk ${s.run}` }).click();
    const row = page.getByRole("row", { name: /Riley walks for Biscuit/ });
    await expect(row.getByText("$50.00")).toBeVisible();
    await row.getByRole("button", { name: /donors to Riley walks for Biscuit, 1 new/ }).click();
    await expect(page.getByText("New donor")).toBeVisible();
    await expectAccessible(page, "campaign fundraisers");
    await row.getByRole("button", { name: "Hide Riley walks for Biscuit" }).click();
    await expect(row.getByText("Hidden")).toBeVisible();

    // Leave Stripe disconnected for phase-5-giving.spec.ts.
    await page.goto(`${org}/settings/integrations`);
    await page.getByRole("button", { name: "Disconnect" }).first().click();
    await confirmIn(page, "Disconnect Stripe");
    await expect(page.getByRole("button", { name: "Connect Stripe" })).toBeVisible();
  });
});
