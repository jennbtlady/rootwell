import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { withPublic } from "@maple/db";
import { getDb } from "@maple/api";
import { getMe, openCampaignBySlug } from "@maple/core/services";
import { requireSession, withSession } from "@/lib/session";
import { Alert, AlertDescription, AlertTitle, Heading } from "@/components/ui";
import { walkerOrder } from "@/lib/walker";
import { StartPageForm } from "@/components/peer/start-page-form";

export const metadata: Metadata = { title: "Start your fundraising page" };

/** A supporter makes their page under a campaign: name, photo, goal, story, and a team. */
export default async function StartPage({ params, searchParams }: PageProps<"/fundraise/start/[slug]">) {
  const { slug } = await params;
  const sp = await searchParams;
  const team = sp.team;
  const order = typeof sp.order === "string" ? await walkerOrder(sp.order) : null;
  const session = await requireSession();
  const [campaign, me] = await Promise.all([withPublic(getDb(), (tx) => openCampaignBySlug(tx, slug)), withSession(session, (tx) => getMe(tx, session.userId))]);
  if (!campaign) notFound();
  // A walker's order is only honored for its own organization's campaign.
  const walker = order && order.orgId === campaign.orgId ? order : null;
  const [first, ...rest] = (walker?.buyerName ?? me?.fullName ?? "").trim().split(/\s+/);
  return (
    <div className="flex flex-col gap-4">
      {walker && (
        <Alert>
          <AlertTitle>You&rsquo;re registered for {walker.title}</AlertTitle>
          <AlertDescription>Your tickets are on their way to {walker.buyerEmail}. Now make your fundraising page: friends and family can give to your walk.</AlertDescription>
        </Alert>
      )}
      <div>
        <Heading variant="heading30" as="h1" noMargin>
          Start your fundraising page
        </Heading>
        <p className="mt-1 text-30 text-text-weak">For {campaign.name}. You can change everything later.</p>
      </div>
      <StartPageForm
        campaignSlug={slug}
        orgId={campaign.orgId}
        userId={session.userId}
        teams={campaign.teams}
        approveFirst={campaign.approvePagesFirst}
        initialTeam={typeof team === "string" && campaign.teams.some((t) => t.id === team) ? team : ""}
        initialFirst={first ?? ""}
        initialLast={rest.join(" ")}
        initialTitle={walker && first ? `${first} walks for ${walker.orgName}` : ""}
      />
    </div>
  );
}
