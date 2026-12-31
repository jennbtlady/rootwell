import { Hono } from "hono";
import { z } from "zod";
import { withRls } from "@maple/db";
import { campaignPublicInput, staffPageEdit, staffTeamEdit } from "@maple/core";
import { getPeerCampaign, listCampaignPages, listCampaignTeams, listPeerCampaigns, pageDonors, saveCampaignPublic, staffUpdatePage, staffUpdateTeam } from "@maple/core/services";
import type { ApiEnv } from "../env";
import { getDb } from "../db";
import { validate } from "../validate";

const orgParam = z.object({ orgId: z.string().uuid() });
const idParam = orgParam.extend({ id: z.string().uuid() });

const SAVE_ERRORS = {
  forbidden: ["Only owners and admins can change a campaign's public page.", 403],
  not_found: ["Not found", 404],
  slug_taken: ["That web address is already in use. Try another.", 409],
  needs_slug: ["Give the campaign a web address before putting it on the web.", 400],
  bad_image: ["Upload the image again.", 400],
  bad_fund: ["Choose one of your funds.", 400],
} as const;

/**
 * People raising money for you, the staff side (the Mutt Strut stage): campaigns' public
 * pages, the supporters' pages and teams under them, moderation, and the donors each page
 * brought in. Gated to the peer_fundraising module in app.ts.
 */
export const peerRoutes = new Hono<ApiEnv>()
  .get("/:orgId/peer/campaigns", validate("param", orgParam), async (c) => {
    const { orgId } = c.req.valid("param");
    return c.json({ items: await withRls(getDb(), c.get("claims"), (tx) => listPeerCampaigns(tx, orgId)) });
  })
  .get("/:orgId/peer/campaigns/:id", validate("param", idParam), async (c) => {
    const { orgId, id } = c.req.valid("param");
    const r = await withRls(getDb(), c.get("claims"), async (tx) => {
      const campaign = await getPeerCampaign(tx, orgId, id);
      return campaign ? { campaign, pages: await listCampaignPages(tx, orgId, id), teams: await listCampaignTeams(tx, orgId, id) } : null;
    });
    return r ? c.json(r) : c.json({ error: "Not found" }, 404);
  })
  .put("/:orgId/peer/campaigns/:id", validate("param", idParam), validate("json", campaignPublicInput), async (c) => {
    const { orgId, id } = c.req.valid("param");
    const r = await withRls(getDb(), c.get("claims"), (tx) => saveCampaignPublic(tx, orgId, id, c.req.valid("json")));
    if (!r.ok) return c.json({ error: SAVE_ERRORS[r.reason][0] }, SAVE_ERRORS[r.reason][1]);
    return c.json({ ok: true });
  })
  .patch("/:orgId/peer/pages/:id", validate("param", idParam), validate("json", staffPageEdit), async (c) => {
    const { orgId, id } = c.req.valid("param");
    const ok = await withRls(getDb(), c.get("claims"), (tx) => staffUpdatePage(tx, orgId, id, c.req.valid("json")));
    return ok ? c.json({ ok: true }) : c.json({ error: "Not found" }, 404);
  })
  .get("/:orgId/peer/pages/:id/donors", validate("param", idParam), async (c) => {
    const { orgId, id } = c.req.valid("param");
    return c.json({ items: await withRls(getDb(), c.get("claims"), (tx) => pageDonors(tx, orgId, id)) });
  })
  .patch("/:orgId/peer/teams/:id", validate("param", idParam), validate("json", staffTeamEdit), async (c) => {
    const { orgId, id } = c.req.valid("param");
    const ok = await withRls(getDb(), c.get("claims"), (tx) => staffUpdateTeam(tx, orgId, id, c.req.valid("json")));
    return ok ? c.json({ ok: true }) : c.json({ error: "Not found" }, 404);
  });
