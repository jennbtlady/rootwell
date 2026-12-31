import { notFound } from "next/navigation";
import { getEvent } from "@maple/core/services";
import { requireSession, withSession } from "@/lib/session";
import { Heading } from "@/components/ui";
import { SectionTabs } from "@/components/orgs/section-tabs";

/** One event: its setup, guest list, check-in screen and numbers, as tabs. */
export default async function EventLayout({ params, children }: LayoutProps<"/app/orgs/[orgId]/fundraising/events/[id]">) {
  const { orgId, id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const session = await requireSession();
  const event = await withSession(session, (tx) => getEvent(tx, orgId, id));
  if (!event) notFound();
  const base = `/app/orgs/${orgId}/fundraising/events/${id}`;
  return (
    <div className="flex flex-col gap-4">
      <Heading variant="heading30" as="h1" noMargin>
        {event.title}
      </Heading>
      <SectionTabs
        label="Event"
        tabs={[
          { href: base, label: "Setup", exact: true },
          { href: `${base}/guests`, label: "Guests" },
          { href: `${base}/checkin`, label: "Check-in" },
          { href: `${base}/report`, label: "Report" },
        ]}
      />
      {children}
    </div>
  );
}
