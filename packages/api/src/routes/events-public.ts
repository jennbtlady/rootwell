import { Hono } from "hono";
import { z } from "zod";
import { systemClaims, withPublic, withRls } from "@maple/db";
import { eventCheckoutRequest } from "@maple/core";
import { markOrderPaid, placeOrder, publicEvent, setOrderSession, type PublicEvent } from "@maple/core/services";
import type { ApiEnv } from "../env";
import { getDb } from "../db";
import { validate } from "../validate";
import { grossUpForFee, signTicketLink, stripeGateway } from "../integrations";
import { sendTicketEmail } from "../email/tickets";
import { checkoutGuard } from "./public-give";

const slugParam = z.object({ slug: z.string().min(3).max(50) });
const GONE = { error: "This event does not exist or is not on the web." } as const;

function view(e: PublicEvent) {
  const { orgId: _o, campaignId: _c, stripeAccount, ...rest } = e;
  return { ...rest, takingPayments: !!stripeAccount, simulated: stripeGateway().mode === "simulated" };
}

const REFUSED = {
  sold_out: "Sorry, there are not enough tickets left for that.",
  bad_ticket: "One of those tickets is no longer on sale. Please choose again.",
  missing_answer: "Please answer every required question for each guest.",
  bad_choice: "Please choose one of the listed answers.",
} as const;

/**
 * Events, the public side (milestone 2): the event page and buying tickets. No sign-in. The
 * order is held as "pending" while the buyer pays on Stripe; the webhook makes it paid.
 */
export const eventsPublic = new Hono<ApiEnv>()
  .get("/event/:slug", validate("param", slugParam), async (c) => {
    const e = await withPublic(getDb(), (tx) => publicEvent(tx, c.req.valid("param").slug));
    return e ? c.json(view(e)) : c.json(GONE, 404);
  })
  .post("/event/:slug/checkout", validate("param", slugParam), validate("json", eventCheckoutRequest), async (c) => {
    const { slug } = c.req.valid("param");
    const body = c.req.valid("json");
    const blocked = await checkoutGuard(c, `e:${slug}`, body.botCheck, async () => {
      const e = await withPublic(getDb(), (tx) => publicEvent(tx, slug));
      return e ? { orgId: e.orgId, title: e.title } : null;
    }, "checkoutBusyPage");
    if (blocked) return blocked;

    const e = await withPublic(getDb(), (tx) => publicEvent(tx, slug));
    if (!e) return c.json(GONE, 404);
    const gw = stripeGateway();
    if (e.sample && gw.mode === "live") return c.json({ error: "The sample organization cannot take real payments." }, 409);

    const placed = await withRls(getDb(), systemClaims(e.orgId), (tx) => placeOrder(tx, e, body, grossUpForFee));
    if (!placed.ok) return c.json({ error: placed.detail && placed.reason === "missing_answer" ? `Please answer "${placed.detail}" for each guest.` : REFUSED[placed.reason] }, placed.reason === "sold_out" ? 409 : 400);
    const origin = process.env.NEXT_PUBLIC_APP_URL ?? new URL(c.req.url).origin;
    const token = signTicketLink({ orgId: e.orgId, orderId: placed.orderId });
    const ticketUrl = `${origin}/tickets/${token}`;
    // The walk flow (milestone 3): a walker who also wants to raise money goes straight from
    // paying to their fundraising page, with their name already filled in from the order.
    const walkOn = body.makePage && e.walkersMakePages && e.campaignSlug ? `${origin}/fundraise/start/${e.campaignSlug}?order=${encodeURIComponent(token)}` : null;
    const totalCents = placed.totalBeforeFeeCents + (placed.feeCents ?? 0);

    // Free tickets: nothing to pay, so the order is done now.
    if (totalCents === 0) {
      await withRls(getDb(), systemClaims(e.orgId), (tx) => markOrderPaid(tx, e.orgId, placed.orderId, null));
      await sendTicketEmail(e.orgId, placed.orderId);
      return c.json({ url: walkOn ?? ticketUrl });
    }
    if (!e.stripeAccount) return c.json({ error: "This event is not taking payments yet." }, 409);
    const s = await gw.createCheckout(e.stripeAccount, {
      amountCents: totalCents,
      monthly: false,
      description: `${body.tickets.length === 1 ? "1 ticket" : `${body.tickets.length} tickets`}: ${e.title}${placed.donationCents ? ", with a gift" : ""}`,
      successUrl: walkOn ? `${walkOn}&paid=1` : `${ticketUrl}?paid=1`,
      cancelUrl: `${origin}/e/${slug}`,
      metadata: {
        orgId: e.orgId,
        eventOrderId: placed.orderId,
        campaignId: e.campaignId ?? "",
        fundId: "",
        giftCents: String(placed.totalBeforeFeeCents),
        coverFeeCents: String(placed.feeCents ?? 0),
      },
    });
    await withRls(getDb(), systemClaims(e.orgId), (tx) => setOrderSession(tx, e.orgId, placed.orderId, s.id));
    return c.json({ url: s.url });
  });
