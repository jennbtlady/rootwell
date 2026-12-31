import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getOrg, getPeerCampaign, listCampaignPages, listCampaignTeams, listCoding } from "@maple/core/services";
import { requireSession, withSession } from "@/lib/session";
import { Heading } from "@/components/ui";
import { CampaignPublicForm } from "@/components/peer/campaign-public-form";
import { CampaignPeople } from "@/components/peer/campaign-people";

export const metadata: Metadata = { title: "Campaign" };

/** One campaign: its public page settings, then its supporters' pages and teams. */
export default async function CampaignPage({ params }: PageProps<"/app/orgs/[orgId]/fundraising/campaigns/[id]">) {
  const { orgId, id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const session = await requireSession();
  const data = await withSession(session, async (tx) => {
    const campaign = await getPeerCampaign(tx, orgId, id);
    if (!campaign) return null;
    const [org, pages, teams, funds] = await Promise.all([getOrg(tx, orgId), listCampaignPages(tx, orgId, id), listCampaignTeams(tx, orgId, id), listCoding(tx, "funds", orgId)]);
    return { campaign, org, pages, teams, funds };
  });
  if (!data?.org) notFound();
  const canEdit = data.org.role === "owner" || data.org.role === "admin";
  const origin = (process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000").replace(/\/$/, "");
  return (
    <div className="flex flex-col gap-4">
      <Heading variant="heading30" as="h1" noMargin>
        {data.campaign.name}
      </Heading>
      <CampaignPublicForm orgId={orgId} campaign={data.campaign} funds={data.funds} canEdit={canEdit} origin={origin} />
      <CampaignPeople orgId={orgId} pages={data.pages} teams={data.teams} />
    </div>
  );
}
