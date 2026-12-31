import type { Metadata } from "next";
import { eventReport } from "@maple/core/services";
import { requireSession, withSession } from "@/lib/session";
import { formatMoney } from "@/lib/format";
import { Card, Heading, Table, TBody, TD, TH, THead, TR } from "@/components/ui";

export const metadata: Metadata = { title: "Event report" };

/** An event's numbers: tickets sold, money in, gifts, and who came. */
export default async function ReportPage({ params }: PageProps<"/app/orgs/[orgId]/fundraising/events/[id]/report">) {
  const { orgId, id } = await params;
  const session = await requireSession();
  const r = await withSession(session, (tx) => eventReport(tx, orgId, id));
  const stat = (label: string, value: string, note?: string) => (
    <Card>
      <p className="text-30 text-text-weak">{label}</p>
      <p className="text-60 font-semibold">{value}</p>
      {note && <p className="text-30 text-text-weak">{note}</p>}
    </Card>
  );
  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-4 sm:grid-cols-3">
        {stat("Tickets sold", String(r.tickets), `${r.orders === 1 ? "1 order" : `${r.orders} orders`}`)}
        {stat("Came", String(r.checkedIn), r.tickets ? `${Math.round((r.checkedIn / r.tickets) * 100)}% of tickets` : undefined)}
        {stat("Money in", formatMoney(r.total), `${formatMoney(r.deductible)} of it is tax-deductible gifts`)}
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        {stat("From tickets", formatMoney(r.ticketRevenue))}
        {stat("Gifts added at checkout", formatMoney(r.donations))}
      </div>
      <section aria-labelledby="by-ticket" className="flex flex-col gap-2">
        <Heading variant="heading40" as="h2" id="by-ticket" noMargin>
          By ticket
        </Heading>
        <Table label="Tickets sold by type">
          <THead>
            <TR>
              <TH>Ticket</TH>
              <TH align="right">Sold</TH>
              <TH align="right">Ticket money</TH>
            </TR>
          </THead>
          <TBody>
            {r.byType.map((t) => (
              <TR key={t.name}>
                <TD>{t.name}</TD>
                <TD align="right">{t.sold}</TD>
                <TD align="right">{formatMoney(t.revenue)}</TD>
              </TR>
            ))}
          </TBody>
        </Table>
      </section>
      <p className="text-30 text-text-weak">Money in is after refunds. Ticket and gift amounts are what buyers chose at checkout.</p>
    </div>
  );
}
