import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { auctionTotals, getAuction, getOrg, listBidders, listItems } from "@maple/core/services";
import { requireSession, withSession } from "@/lib/session";
import { AuctionSetup } from "@/components/auction/auction-setup";

export const metadata: Metadata = { title: "Auction" };

/** The live auction's setup: settings, bidders and their numbers, and the items in calling order. */
export default async function AuctionPage({ params }: PageProps<"/app/orgs/[orgId]/fundraising/events/[id]/auction">) {
  const { orgId, id } = await params;
  const session = await requireSession();
  const data = await withSession(session, async (tx) => {
    const org = await getOrg(tx, orgId);
    if (!org?.modules.includes("auction")) return null;
    const auction = await getAuction(tx, orgId, id);
    if (!auction) return { org, auction: null, bidders: [], items: [], totals: null };
    const [bidders, items, totals] = await Promise.all([listBidders(tx, orgId, auction.id), listItems(tx, orgId, auction.id), auctionTotals(tx, orgId, auction.id)]);
    return { org, auction, bidders, items, totals };
  });
  if (!data) notFound();
  const canManage = data.org.role === "owner" || data.org.role === "admin";
  return <AuctionSetup orgId={orgId} eventId={id} auction={data.auction} bidders={data.bidders} items={data.items} totals={data.totals} canManage={canManage} />;
}
