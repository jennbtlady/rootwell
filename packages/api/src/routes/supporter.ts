import { Hono } from "hono";
import { z } from "zod";
import { systemClaims, withPublic, withRls } from "@maple/db";
import { supporterPageEdit, supporterPageInput, supporterTeamChoice, teamEdit } from "@maple/core";
import {
  createSupporterPage,
  createTeam,
  getMe,
  hitRateLimit,
  myFundraiserPage,
  myFundraiserPages,
  openCampaignBySlug,
  RATE_LIMITS,
  setMyTeam,
  supporterStats,
  updateMyPage,
  updateMyTeam,
} from "@maple/core/services";
import type { ApiEnv } from "../env";
import { getDb } from "../db";
import { validate } from "../validate";
import { tooManyRequests } from "../rate-limit";

const slugParam = z.object({ slug: z.string().min(3).max(60) });
const idParam = z.object({ id: z.string().uuid() });
const NOT_YOURS = { error: "That page is not one of yours." } as const;
const CLOSED = { error: "This campaign is not taking new fundraising pages." } as const;

/** Suggested words for sharing a page. Plain, short, easy to edit. */
function suggestedMessages(title: string, orgName: string, url: string): string[] {
  return [
    `I'm raising money for ${orgName}. Will you help me reach my goal? ${url}`,
    `Every gift helps ${orgName}. Here's my page, "${title}": ${url}`,
    `Thank you to everyone who has given so far! There's still time to join in: ${url}`,
  ];
}

/**
 * A supporter's own fundraising (the Mutt Strut stage). Signed in with their supporter account,
 * which is not a staff membership. Reads and edits run with their own claims, so RLS limits
 * them to the pages they own and the teams they captain. New pages and teams, and their totals
 * and donor lists, run as the system actor for the campaign's organization, after the check.
 */
export const supporterRoutes = new Hono<ApiEnv>()
  .get("/pages", async (c) => {
    const claims = c.get("claims");
    const pages = await withRls(getDb(), claims, (tx) => myFundraiserPages(tx, claims.sub));
    const withTotals = await Promise.all(
      pages.map(async (p) => ({ ...p, raised: (await withRls(getDb(), systemClaims(p.orgId), (tx) => supporterStats(tx, p.orgId, p.id))).raised })),
    );
    return c.json({ items: withTotals });
  })
  .get("/campaigns/:slug", validate("param", slugParam), async (c) => {
    const campaign = await withPublic(getDb(), (tx) => openCampaignBySlug(tx, c.req.valid("param").slug));
    if (!campaign) return c.json(CLOSED, 404);
    return c.json({ name: campaign.name, approvePagesFirst: campaign.approvePagesFirst, teams: campaign.teams });
  })
  .post("/campaigns/:slug/pages", validate("param", slugParam), validate("json", supporterPageInput), async (c) => {
    const claims = c.get("claims");
    const input = c.req.valid("json");
    const campaign = await withPublic(getDb(), (tx) => openCampaignBySlug(tx, c.req.valid("param").slug));
    if (!campaign) return c.json(CLOSED, 404);
    if (input.photoPath && !input.photoPath.startsWith(`${campaign.orgId}/s-${claims.sub}-`)) return c.json({ error: "Upload the photo again." }, 400);
    if (!(await withPublic(getDb(), (tx) => hitRateLimit(tx, "supporterCreate", claims.sub)))) return tooManyRequests(c, RATE_LIMITS.supporterCreate.windowSeconds);
    const me = await withRls(getDb(), claims, (tx) => getMe(tx, claims.sub));
    if (!me?.email) return c.json({ error: "Your account needs an email address." }, 400);
    const r = await withRls(getDb(), systemClaims(campaign.orgId), (tx) => createSupporterPage(tx, campaign, { userId: claims.sub, email: me.email }, input));
    if (r === "bad_team") return c.json({ error: "Choose one of this campaign's teams." }, 400);
    return c.json(r, 201);
  })
  .get("/pages/:id", validate("param", idParam), async (c) => {
    const claims = c.get("claims");
    const page = await withRls(getDb(), claims, (tx) => myFundraiserPage(tx, claims.sub, c.req.valid("param").id));
    if (!page) return c.json(NOT_YOURS, 404);
    const stats = await withRls(getDb(), systemClaims(page.orgId), (tx) => supporterStats(tx, page.orgId, page.id));
    const campaign = page.campaignSlug ? await withPublic(getDb(), (tx) => openCampaignBySlug(tx, page.campaignSlug!)) : null;
    const origin = process.env.NEXT_PUBLIC_APP_URL ?? new URL(c.req.url).origin;
    const url = `${origin}/f/${page.slug}`;
    return c.json({ page, ...stats, url, teams: campaign?.teams ?? [], suggestedMessages: suggestedMessages(page.title, page.orgName, url) });
  })
  .patch("/pages/:id", validate("param", idParam), validate("json", supporterPageEdit), async (c) => {
    const claims = c.get("claims");
    const { id } = c.req.valid("param");
    const page = await withRls(getDb(), claims, (tx) => myFundraiserPage(tx, claims.sub, id));
    if (!page) return c.json(NOT_YOURS, 404);
    const r = await withRls(getDb(), claims, (tx) => updateMyPage(tx, claims.sub, id, c.req.valid("json"), page.orgId));
    if (r === "bad_photo") return c.json({ error: "Upload the photo again." }, 400);
    return r === "ok" ? c.json({ ok: true }) : c.json(NOT_YOURS, 404);
  })
  /** Join a team, start one, or leave (both empty). */
  .put("/pages/:id/team", validate("param", idParam), validate("json", supporterTeamChoice), async (c) => {
    const claims = c.get("claims");
    const { id } = c.req.valid("param");
    const { joinTeamId, newTeamName } = c.req.valid("json");
    const page = await withRls(getDb(), claims, (tx) => myFundraiserPage(tx, claims.sub, id));
    if (!page) return c.json(NOT_YOURS, 404);
    const campaign = page.campaignSlug ? await withPublic(getDb(), (tx) => openCampaignBySlug(tx, page.campaignSlug!)) : null;
    if (!campaign) return c.json(CLOSED, 409);
    let teamId: string | null = null;
    if (joinTeamId) {
      if (!campaign.teams.some((t) => t.id === joinTeamId)) return c.json({ error: "Choose one of this campaign's teams." }, 400);
      teamId = joinTeamId;
    } else if (newTeamName) {
      if (!(await withPublic(getDb(), (tx) => hitRateLimit(tx, "supporterCreate", claims.sub)))) return tooManyRequests(c, RATE_LIMITS.supporterCreate.windowSeconds);
      teamId = (await withRls(getDb(), systemClaims(page.orgId), (tx) => createTeam(tx, campaign, claims.sub, newTeamName))).teamId;
    }
    await withRls(getDb(), claims, (tx) => setMyTeam(tx, claims.sub, id, teamId));
    return c.json({ teamId });
  })
  .patch("/teams/:id", validate("param", idParam), validate("json", teamEdit), async (c) => {
    const claims = c.get("claims");
    const ok = await withRls(getDb(), claims, (tx) => updateMyTeam(tx, claims.sub, c.req.valid("param").id, c.req.valid("json")));
    return ok ? c.json({ ok: true }) : c.json({ error: "Only the team captain can change the team." }, 403);
  });
