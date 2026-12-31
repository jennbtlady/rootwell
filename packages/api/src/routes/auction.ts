import { Hono } from "hono";
import { z } from "zod";
import { withRls } from "@maple/db";
import { auctionItemInput, auctionSettingsInput, auctionStatusInput, bidderInput, itemOrderInput, pledgeInput, recordResultInput } from "@maple/core";
import {
  addBidder,
  addPledge,
  auctionTotals,
  createAuction,
  deleteItem,
  deletePledge,
  getAuction,
  listBidders,
  listItems,
  listPledges,
  numberAllGuests,
  recordResult,
  reorderItems,
  saveAuctionSettings,
  saveItem,
  setAuctionStatus,
  updateBidder,
} from "@maple/core/services";
import type { ApiEnv } from "../env";
import { getDb } from "../db";
import { validate } from "../validate";

const orgParam = z.object({ orgId: z.string().uuid() });
const eventParam = orgParam.extend({ eventId: z.string().uuid() });
const aParam = orgParam.extend({ auctionId: z.string().uuid() });
const subParam = aParam.extend({ id: z.string().uuid() });
const idParam = orgParam.extend({ id: z.string().uuid() });
const NO = { error: "Only owners and admins can change that." } as const;

const BIDDER_ERRORS = {
  no_auction: ["Not found", 404],
  needs_number: ["This auction uses pre-printed paddles. Type the bidder number.", 400],
  number_taken: ["That bidder number is already in use.", 409],
  already_bidder: ["That guest already has a bidder number.", 409],
  bad_attendee: ["That guest is not on this event's list.", 400],
} as const;
const RESULT_ERRORS = {
  no_item: ["Not found", 404],
  no_bidder: ["There is no bidder with that number.", 400],
  needs_amount: ["Type the winning amount.", 400],
  checked_out: ["This auction is checked out. Its results are final.", 409],
} as const;

/**
 * The live auction, staff side (docs/fundraising/live-auction.md). Gated to the auction
 * module in app.ts. Staff run the night; owners and admins set it up and delete things.
 */
export const auctionRoutes = new Hono<ApiEnv>()
  .get("/:orgId/events/:eventId/auction", validate("param", eventParam), async (c) => {
    const { orgId, eventId } = c.req.valid("param");
    const r = await withRls(getDb(), c.get("claims"), async (tx) => {
      const a = await getAuction(tx, orgId, eventId);
      return a ? { auction: a, totals: await auctionTotals(tx, orgId, a.id) } : null;
    });
    return r ? c.json(r) : c.json({ error: "This event has no auction yet." }, 404);
  })
  .post("/:orgId/events/:eventId/auction", validate("param", eventParam), async (c) => {
    const { orgId, eventId } = c.req.valid("param");
    const r = await withRls(getDb(), c.get("claims"), (tx) => createAuction(tx, orgId, eventId));
    if (r === "forbidden") return c.json(NO, 403);
    if (r === "no_event") return c.json({ error: "Not found" }, 404);
    return c.json(r, 201);
  })
  .put("/:orgId/auctions/:auctionId/settings", validate("param", aParam), validate("json", auctionSettingsInput), async (c) => {
    const { orgId, auctionId } = c.req.valid("param");
    const ok = await withRls(getDb(), c.get("claims"), (tx) => saveAuctionSettings(tx, orgId, auctionId, c.req.valid("json")));
    return ok ? c.json({ ok: true }) : c.json(NO, 403);
  })
  .put("/:orgId/auctions/:auctionId/status", validate("param", aParam), validate("json", auctionStatusInput), async (c) => {
    const { orgId, auctionId } = c.req.valid("param");
    const ok = await withRls(getDb(), c.get("claims"), (tx) => setAuctionStatus(tx, orgId, auctionId, c.req.valid("json").status));
    return ok ? c.json({ ok: true }) : c.json({ error: "Not found" }, 404);
  })

  .get("/:orgId/auctions/:auctionId/bidders", validate("param", aParam), async (c) => {
    const { orgId, auctionId } = c.req.valid("param");
    return c.json({ items: await withRls(getDb(), c.get("claims"), (tx) => listBidders(tx, orgId, auctionId)) });
  })
  .post("/:orgId/auctions/:auctionId/bidders", validate("param", aParam), validate("json", bidderInput), async (c) => {
    const { orgId, auctionId } = c.req.valid("param");
    const r = await withRls(getDb(), c.get("claims"), (tx) => addBidder(tx, orgId, auctionId, c.req.valid("json")));
    if (!r.ok) return c.json({ error: BIDDER_ERRORS[r.reason][0] }, BIDDER_ERRORS[r.reason][1]);
    return c.json({ id: r.id, number: r.number }, 201);
  })
  .post("/:orgId/auctions/:auctionId/bidders/number-all", validate("param", aParam), async (c) => {
    const { orgId, auctionId } = c.req.valid("param");
    const r = await withRls(getDb(), c.get("claims"), (tx) => numberAllGuests(tx, orgId, auctionId));
    if (r === "manual") return c.json({ error: "This auction uses pre-printed paddles. Give each guest their number by hand." }, 400);
    return c.json(r);
  })
  .patch("/:orgId/auction-bidders/:id", validate("param", idParam), validate("json", bidderInput.pick({ name: true, email: true, number: true })), async (c) => {
    const { orgId, id } = c.req.valid("param");
    const r = await withRls(getDb(), c.get("claims"), (tx) => updateBidder(tx, orgId, id, c.req.valid("json")));
    if (r === "number_taken") return c.json({ error: "That bidder number is already in use." }, 409);
    return r === "ok" ? c.json({ ok: true }) : c.json({ error: "Not found" }, 404);
  })

  .get("/:orgId/auctions/:auctionId/items", validate("param", aParam), async (c) => {
    const { orgId, auctionId } = c.req.valid("param");
    return c.json({ items: await withRls(getDb(), c.get("claims"), (tx) => listItems(tx, orgId, auctionId)) });
  })
  .post("/:orgId/auctions/:auctionId/items", validate("param", aParam), validate("json", auctionItemInput), async (c) => {
    const { orgId, auctionId } = c.req.valid("param");
    const r = await withRls(getDb(), c.get("claims"), (tx) => saveItem(tx, orgId, auctionId, null, c.req.valid("json")));
    if (r.reason === "bad_photo") return c.json({ error: "Upload the photo again." }, 400);
    return r.ok ? c.json({ id: r.id }, 201) : c.json({ error: "Not found" }, 404);
  })
  .put("/:orgId/auctions/:auctionId/items/order", validate("param", aParam), validate("json", itemOrderInput), async (c) => {
    const { orgId, auctionId } = c.req.valid("param");
    await withRls(getDb(), c.get("claims"), (tx) => reorderItems(tx, orgId, auctionId, c.req.valid("json").itemIds));
    return c.json({ ok: true });
  })
  .put("/:orgId/auctions/:auctionId/items/:id", validate("param", subParam), validate("json", auctionItemInput), async (c) => {
    const { orgId, auctionId, id } = c.req.valid("param");
    const r = await withRls(getDb(), c.get("claims"), (tx) => saveItem(tx, orgId, auctionId, id, c.req.valid("json")));
    if (r.reason === "bad_photo") return c.json({ error: "Upload the photo again." }, 400);
    return r.ok ? c.json({ ok: true }) : c.json({ error: "Not found" }, 404);
  })
  .delete("/:orgId/auctions/:auctionId/items/:id", validate("param", subParam), async (c) => {
    const { orgId, id } = c.req.valid("param");
    const ok = await withRls(getDb(), c.get("claims"), (tx) => deleteItem(tx, orgId, id));
    return ok ? c.body(null, 204) : c.json({ error: "Only owners and admins can delete items, and not once an item is won." }, 409);
  })
  .post("/:orgId/auctions/:auctionId/items/:id/result", validate("param", subParam), validate("json", recordResultInput), async (c) => {
    const { orgId, id } = c.req.valid("param");
    const r = await withRls(getDb(), c.get("claims"), (tx) => recordResult(tx, orgId, id, c.req.valid("json")));
    if (!r.ok) return c.json({ error: RESULT_ERRORS[r.reason][0] }, RESULT_ERRORS[r.reason][1]);
    return c.json(r);
  })

  .get("/:orgId/auctions/:auctionId/pledges", validate("param", aParam), async (c) => {
    const { orgId, auctionId } = c.req.valid("param");
    return c.json({ items: await withRls(getDb(), c.get("claims"), (tx) => listPledges(tx, orgId, auctionId)) });
  })
  .post("/:orgId/auctions/:auctionId/pledges", validate("param", aParam), validate("json", pledgeInput), async (c) => {
    const { orgId, auctionId } = c.req.valid("param");
    const r = await withRls(getDb(), c.get("claims"), (tx) => addPledge(tx, orgId, auctionId, c.req.valid("json")));
    if (!r.ok) return c.json({ error: r.reason === "no_bidder" ? "There is no bidder with that number." : "This auction is checked out." }, r.reason === "no_bidder" ? 400 : 409);
    return c.json(r, 201);
  })
  .delete("/:orgId/auction-pledges/:id", validate("param", idParam), async (c) => {
    const { orgId, id } = c.req.valid("param");
    const ok = await withRls(getDb(), c.get("claims"), (tx) => deletePledge(tx, orgId, id));
    return ok ? c.body(null, 204) : c.json({ error: "Not found" }, 404);
  })
  .get("/:orgId/auctions/:auctionId/totals", validate("param", aParam), async (c) => {
    const { orgId, auctionId } = c.req.valid("param");
    return c.json(await withRls(getDb(), c.get("claims"), (tx) => auctionTotals(tx, orgId, auctionId)));
  });
