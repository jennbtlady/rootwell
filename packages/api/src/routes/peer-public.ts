import { Hono } from "hono";
import { z } from "zod";
import { withPublic } from "@maple/db";
import { campaignCheckoutRequest } from "@maple/core";
import { publicCampaign, publicFundraiserPage, publicTeam, type PublicCampaign } from "@maple/core/services";
import type { ApiEnv } from "../env";
import { getDb } from "../db";
import { validate } from "../validate";
import { grossUpForFee, stripeGateway } from "../integrations";
import { checkoutGuard } from "./public-give";

const slugParam = z.object({ slug: z.string().min(3).max(60) });
const GONE = { error: "This page does not exist or is not on the web." } as const;

/** What the public may see of a campaign: never the organization's id or its Stripe account. */
function view(c: PublicCampaign) {
  const { orgId: _o, fundId: _f, stripeAccount, ...rest } = c;
  return { ...rest, takingGifts: !!stripeAccount, simulated: stripeGateway().mode === "simulated" };
}

/**
 * People raising money for you, the public side (the Mutt Strut stage): campaign, supporter
 * and team pages, and giving through them. No sign-in. Knows only what the app.public_*
 * functions return.
 */
export const peerPublic = new Hono<ApiEnv>()
  .get("/campaign/:slug", validate("param", slugParam), async (c) => {
    const x = await withPublic(getDb(), (tx) => publicCampaign(tx, c.req.valid("param").slug));
    return x ? c.json(view(x)) : c.json(GONE, 404);
  })
  .get("/fundraiser/:slug", validate("param", slugParam), async (c) => {
    const x = await withPublic(getDb(), (tx) => publicFundraiserPage(tx, c.req.valid("param").slug));
    return x ? c.json({ ...x, campaign: view(x.campaign) }) : c.json(GONE, 404);
  })
  .get("/team/:slug", validate("param", slugParam), async (c) => {
    const x = await withPublic(getDb(), (tx) => publicTeam(tx, c.req.valid("param").slug));
    return x ? c.json({ ...x, campaign: view(x.campaign) }) : c.json(GONE, 404);
  })
  /**
   * A gift through a campaign, a supporter page or a team page. A team page's gift is credited
   * to its captain's page, so every gift belongs to one fundraiser and the team total stays
   * the sum of its members. One-time gifts only.
   */
  .post("/campaign/:slug/checkout", validate("param", slugParam), validate("json", campaignCheckoutRequest), async (c) => {
    const { slug } = c.req.valid("param");
    const body = c.req.valid("json");
    const blocked = await checkoutGuard(c, `c:${slug}`, body.botCheck, async () => {
      const x = await withPublic(getDb(), (tx) => publicCampaign(tx, slug));
      return x ? { orgId: x.orgId, title: x.name } : null;
    }, "checkoutBusyPage");
    if (blocked) return blocked;

    const campaign = await withPublic(getDb(), (tx) => publicCampaign(tx, slug));
    if (!campaign) return c.json(GONE, 404);
    if (!campaign.stripeAccount) return c.json({ error: "This campaign is not taking gifts yet." }, 409);
    const gw = stripeGateway();
    if (campaign.sample && gw.mode === "live") return c.json({ error: "The sample organization cannot take real gifts." }, 409);

    let pageId: string | null = null;
    let pageTitle: string | null = null;
    if (body.fundraiserSlug) {
      const p = await withPublic(getDb(), (tx) => publicFundraiserPage(tx, body.fundraiserSlug!));
      if (!p || p.campaign.id !== campaign.id) return c.json({ error: "That fundraising page is not part of this campaign." }, 400);
      pageId = p.id;
      pageTitle = p.title;
    } else if (body.teamSlug) {
      const t = await withPublic(getDb(), (tx) => publicTeam(tx, body.teamSlug!));
      if (!t || t.campaign.id !== campaign.id) return c.json({ error: "That team is not part of this campaign." }, 400);
      if (t.captainPageSlug) {
        const p = await withPublic(getDb(), (tx) => publicFundraiserPage(tx, t.captainPageSlug!));
        if (p) {
          pageId = p.id;
          pageTitle = t.name;
        }
      }
    }

    const giftCents = Math.round(body.amount * 100);
    const totalCents = body.coverFee ? grossUpForFee(giftCents) : giftCents;
    const origin = process.env.NEXT_PUBLIC_APP_URL ?? new URL(c.req.url).origin;
    const back = body.fundraiserSlug ? `/f/${body.fundraiserSlug}` : body.teamSlug ? `/t/${body.teamSlug}` : `/c/${slug}`;
    const s = await gw.createCheckout(campaign.stripeAccount, {
      amountCents: totalCents,
      monthly: false,
      description: `Gift to ${campaign.orgName}: ${pageTitle ?? campaign.name}`,
      successUrl: `${origin}${back}?thanks=1`,
      cancelUrl: `${origin}${back}`,
      metadata: {
        orgId: campaign.orgId,
        campaignId: campaign.id,
        fundId: campaign.fundId ?? "",
        giftCents: String(giftCents),
        coverFeeCents: String(totalCents - giftCents),
        ...(pageId ? { fundraiserPageId: pageId } : {}),
        ...(body.message ? { message: body.message } : {}),
      },
    });
    return c.json({ url: s.url });
  });
