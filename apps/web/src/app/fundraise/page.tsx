import type { Metadata } from "next";
import Link from "next/link";
import { systemClaims, withRls } from "@maple/db";
import { getDb } from "@maple/api";
import { myFundraiserPages, supporterStats } from "@maple/core/services";
import { requireSession, withSession } from "@/lib/session";
import { Badge, Card, EmptyState, Heading } from "@/components/ui";
import { Progress } from "@/components/peer/progress";

export const metadata: Metadata = { title: "Your fundraising" };

/** A supporter's dashboard: every page they run, with its total. */
export default async function FundraiseHome() {
  const session = await requireSession();
  const pages = await withSession(session, (tx) => myFundraiserPages(tx, session.userId));
  // Totals come from the organization's gifts, which the supporter cannot read; the pages
  // above are already proven theirs.
  const totals = await Promise.all(pages.map((p) => withRls(getDb(), systemClaims(p.orgId), (tx) => supporterStats(tx, p.orgId, p.id))));
  return (
    <div className="flex flex-col gap-4">
      <Heading variant="heading30" as="h1" noMargin>
        Your fundraising
      </Heading>
      {pages.length === 0 ? (
        <EmptyState title="No fundraising pages yet">Open a campaign&rsquo;s page and choose &ldquo;Start your fundraising page&rdquo;.</EmptyState>
      ) : (
        <ul className="flex flex-col gap-3">
          {pages.map((p, i) => (
            <li key={p.id}>
              <Card className="flex flex-col gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <Link href={`/fundraise/pages/${p.id}`} className="text-50 font-semibold text-text-link underline">
                    {p.title}
                  </Link>
                  {p.status === "pending" && <Badge variant="warning">Waiting for approval</Badge>}
                  {p.status === "hidden" && <Badge>Hidden by {p.orgName}</Badge>}
                </div>
                <p className="text-30 text-text-weak">
                  For {p.orgName}, {p.campaignName}
                  {p.teamName ? `, team ${p.teamName}` : ""}
                </p>
                <Progress raised={Number(totals[i]!.raised)} goal={p.goal ? Number(p.goal) : null} donors={totals[i]!.donors.length} />
              </Card>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
