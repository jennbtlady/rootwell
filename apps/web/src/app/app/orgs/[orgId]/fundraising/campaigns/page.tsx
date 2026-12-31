import type { Metadata } from "next";
import Link from "next/link";
import { listPeerCampaigns } from "@maple/core/services";
import { requireSession, withSession } from "@/lib/session";
import { formatMoney } from "@/lib/format";
import { anchorClass, Badge, EmptyState, Heading, Table, TBody, TD, TH, THead, TR } from "@/components/ui";

export const metadata: Metadata = { title: "Campaigns" };

/** Fundraising, Campaigns: each campaign's public page, its supporters' pages and teams. */
export default async function CampaignsPage({ params }: PageProps<"/app/orgs/[orgId]/fundraising/campaigns">) {
  const { orgId } = await params;
  const session = await requireSession();
  const items = await withSession(session, (tx) => listPeerCampaigns(tx, orgId));
  const base = `/app/orgs/${orgId}`;
  return (
    <div className="flex flex-col gap-4">
      <div>
        <Heading variant="heading30" as="h1" noMargin>
          Campaigns
        </Heading>
        <p className="mt-1 max-w-2xl text-30 leading-5 text-text-weak">
          Put a campaign on the web so supporters can make their own fundraising pages for it, alone or in teams. Add new campaigns in{" "}
          <Link href={`${base}/settings/coding`} className={anchorClass}>
            Settings, Funds, campaigns, appeals
          </Link>
          .
        </p>
      </div>
      {items.length === 0 ? (
        <EmptyState title="No campaigns yet">Add one in Settings, then come back to put it on the web.</EmptyState>
      ) : (
        <Table label="Campaigns">
          <THead>
            <TR>
              <TH>Campaign</TH>
              <TH>On the web</TH>
              <TH align="right">Raised</TH>
              <TH align="right">Pages</TH>
              <TH align="right">Teams</TH>
            </TR>
          </THead>
          <TBody>
            {items.map((c) => (
              <TR key={c.id}>
                <TD>
                  <Link href={`${base}/fundraising/campaigns/${c.id}`} className={anchorClass + " font-medium"}>
                    {c.name}
                  </Link>
                  {c.pendingPages > 0 && (
                    <Badge className="ml-2" variant="warning">
                      {c.pendingPages === 1 ? "1 page to approve" : `${c.pendingPages} pages to approve`}
                    </Badge>
                  )}
                </TD>
                <TD>{c.publicOn ? <Badge variant="success">On</Badge> : <Badge>Off</Badge>}</TD>
                <TD align="right">{formatMoney(c.raised)}</TD>
                <TD align="right">{c.pages}</TD>
                <TD align="right">{c.teams}</TD>
              </TR>
            ))}
          </TBody>
        </Table>
      )}
    </div>
  );
}
