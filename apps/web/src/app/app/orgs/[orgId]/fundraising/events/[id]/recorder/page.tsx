import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { auctionTotals, getAuction, getOrg, listBidders, listItems, listPledges } from "@maple/core/services";
import { requireSession, withSession } from "@/lib/session";
import { EmptyState } from "@/components/ui";
import { Recorder } from "@/components/auction/recorder";

export const metadata: Metadata = { title: "Recorder" };

/** The recorder's screen on auction night: each item's winner and amount, and fund-a-need. */
export default async function RecorderPage({ params }: PageProps<"/app/orgs/[orgId]/fundraising/events/[id]/recorder">) {
  const { orgId, id } = await params;
  const session = await requireSession();
  const data = await withSession(session, async (tx) => {
    const org = await getOrg(tx, orgId);
    if (!org?.modules.includes("auction")) return null;
    const auction = await getAuction(tx, orgId, id);
    if (!auction) return { auction: null };
    const [items, bidders, pledges, totals] = await Promise.all([listItems(tx, orgId, auction.id), listBidders(tx, orgId, auction.id), listPledges(tx, orgId, auction.id), auctionTotals(tx, orgId, auction.id)]);
    return { auction, items, bidders, pledges, totals };
  });
  if (!data) notFound();
  if (!data.auction) return <EmptyState title="No auction yet">An owner or admin can add one on the Auction tab.</EmptyState>;
  return (
    <Recorder
      orgId={orgId}
      auction={data.auction}
      items={data.items!}
      bidders={data.bidders!.map((b) => ({ number: b.number, name: b.name }))}
      pledges={data.pledges!}
      totals={data.totals!}
    />
  );
}
