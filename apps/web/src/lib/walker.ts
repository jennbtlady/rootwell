import { systemClaims, withRls } from "@maple/db";
import { getDb } from "@maple/api";
import { verifyTicketLink } from "@maple/api/integrations";
import { ticketView, type TicketView } from "@maple/core/services";

/**
 * The walk flow (milestone 3): the order a walker just paid for, from the signed ticket link
 * carried in `?order=`. Used to fill in their name and email, and to say they are registered.
 * Only the holder of the link can read it, the same as their ticket page.
 */
export async function walkerOrder(token: string | null | undefined): Promise<TicketView | null> {
  if (!token || token.length > 400) return null;
  const link = verifyTicketLink(token);
  if (!link) return null;
  return withRls(getDb(), systemClaims(link.orgId), (tx) => ticketView(tx, link.orgId, link.orderId));
}

/** The same, from a sign-in or sign-up page's `next` address. */
export async function walkerFromNext(next: string): Promise<TicketView | null> {
  if (!next.startsWith("/fundraise/start/")) return null;
  const order = new URL(next, "http://x").searchParams.get("order");
  return walkerOrder(order);
}
