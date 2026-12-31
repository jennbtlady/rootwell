import { notFound } from "next/navigation";
import { getOrg } from "@maple/core/services";
import { requireSession, withSession } from "@/lib/session";

/** Campaigns with people raising money for them: the peer_fundraising module only. */
export default async function CampaignsLayout({ params, children }: LayoutProps<"/app/orgs/[orgId]/fundraising/campaigns">) {
  const { orgId } = await params;
  const session = await requireSession();
  const org = await withSession(session, (tx) => getOrg(tx, orgId));
  if (!org?.modules.includes("peer_fundraising")) notFound();
  return children;
}
