import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { systemClaims, withPublic, withRls } from "@maple/db";
import { getDb } from "@maple/api";
import { myFundraiserPage, openCampaignBySlug, supporterStats } from "@maple/core/services";
import { requireSession, withSession } from "@/lib/session";
import { ManagePage } from "@/components/peer/manage-page";

export const metadata: Metadata = { title: "Your fundraising page" };

/** One of a supporter's pages: their total and donors, words to share, and their page to edit. */
export default async function SupporterPage({ params, searchParams }: PageProps<"/fundraise/pages/[id]">) {
  const { id } = await params;
  const isNew = (await searchParams).new === "1";
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const session = await requireSession();
  // RLS shows the page only to its owner. Totals and donors are read for them after that.
  const page = await withSession(session, (tx) => myFundraiserPage(tx, session.userId, id));
  if (!page) notFound();
  const [stats, campaign] = await Promise.all([
    withRls(getDb(), systemClaims(page.orgId), (tx) => supporterStats(tx, page.orgId, page.id)),
    page.campaignSlug ? withPublic(getDb(), (tx) => openCampaignBySlug(tx, page.campaignSlug!)) : null,
  ]);
  const origin = (process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000").replace(/\/$/, "");
  const url = `${origin}/f/${page.slug}`;
  const messages = [
    `I'm raising money for ${page.orgName}. Will you help me reach my goal? ${url}`,
    `Every gift helps ${page.orgName}. Here's my page, "${page.title}": ${url}`,
    `Thank you to everyone who has given so far! There's still time to join in: ${url}`,
  ];
  return <ManagePage page={page} stats={stats} url={url} messages={messages} teams={campaign?.teams ?? []} userId={session.userId} isNew={isNew} />;
}
