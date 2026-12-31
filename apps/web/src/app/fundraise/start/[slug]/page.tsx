import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { withPublic } from "@maple/db";
import { getDb } from "@maple/api";
import { getMe, openCampaignBySlug } from "@maple/core/services";
import { requireSession, withSession } from "@/lib/session";
import { Heading } from "@/components/ui";
import { StartPageForm } from "@/components/peer/start-page-form";

export const metadata: Metadata = { title: "Start your fundraising page" };

/** A supporter makes their page under a campaign: name, photo, goal, story, and a team. */
export default async function StartPage({ params, searchParams }: PageProps<"/fundraise/start/[slug]">) {
  const { slug } = await params;
  const team = (await searchParams).team;
  const session = await requireSession();
  const [campaign, me] = await Promise.all([withPublic(getDb(), (tx) => openCampaignBySlug(tx, slug)), withSession(session, (tx) => getMe(tx, session.userId))]);
  if (!campaign) notFound();
  const [first, ...rest] = (me?.fullName ?? "").trim().split(/\s+/);
  return (
    <div className="flex flex-col gap-4">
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
      />
    </div>
  );
}
