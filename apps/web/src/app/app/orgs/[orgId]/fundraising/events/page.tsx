import type { Metadata } from "next";
import Link from "next/link";
import { getOrg, listEvents } from "@maple/core/services";
import { requireSession, withSession } from "@/lib/session";
import { formatMoney } from "@/lib/format";
import { anchorClass, Badge, EmptyState, Heading, Table, TBody, TD, TH, THead, TR } from "@/components/ui";
import { buttonVariants } from "@/components/ui/button";

export const metadata: Metadata = { title: "Events" };

/** Fundraising, Events: every event with tickets sold, money in, and how many came. */
export default async function EventsPage({ params }: PageProps<"/app/orgs/[orgId]/fundraising/events">) {
  const { orgId } = await params;
  const session = await requireSession();
  const [org, items] = await withSession(session, (tx) => Promise.all([getOrg(tx, orgId), listEvents(tx, orgId)]));
  const canEdit = org?.role === "owner" || org?.role === "admin";
  const base = `/app/orgs/${orgId}/fundraising/events`;
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Heading variant="heading30" as="h1" noMargin>
            Events
          </Heading>
          <p className="mt-1 max-w-2xl text-30 leading-5 text-text-weak">Sell tickets, collect each guest&rsquo;s details, and check people in at the door from a phone.</p>
        </div>
        {canEdit && (
          <Link href={`${base}/new`} className={buttonVariants({ variant: "primary" })}>
            New event
          </Link>
        )}
      </div>
      {items.length === 0 ? (
        <EmptyState title="No events yet">{canEdit ? "Make your first event, then add its tickets." : "An owner or admin can add events."}</EmptyState>
      ) : (
        <Table label="Events">
          <THead>
            <TR>
              <TH>Event</TH>
              <TH>Date</TH>
              <TH>On the web</TH>
              <TH align="right">Tickets</TH>
              <TH align="right">Checked in</TH>
              <TH align="right">Money in</TH>
            </TR>
          </THead>
          <TBody>
            {items.map((e) => (
              <TR key={e.id}>
                <TD>
                  <Link href={`${base}/${e.id}`} className={anchorClass + " font-medium"}>
                    {e.title}
                  </Link>
                </TD>
                <TD className="text-text-weak">{e.startsAt.slice(0, 10)}</TD>
                <TD>{e.publicOn ? <Badge variant="success">On</Badge> : <Badge>Off</Badge>}</TD>
                <TD align="right">{e.sold}</TD>
                <TD align="right">{e.checkedIn}</TD>
                <TD align="right">{formatMoney(e.revenue)}</TD>
              </TR>
            ))}
          </TBody>
        </Table>
      )}
    </div>
  );
}
