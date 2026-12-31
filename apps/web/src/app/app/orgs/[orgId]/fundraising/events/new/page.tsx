import type { Metadata } from "next";
import { listCoding } from "@maple/core/services";
import { requireSession, withSession } from "@/lib/session";
import { Heading } from "@/components/ui";
import { EventForm } from "@/components/events/event-form";

export const metadata: Metadata = { title: "New event" };

export default async function NewEventPage({ params }: PageProps<"/app/orgs/[orgId]/fundraising/events/new">) {
  const { orgId } = await params;
  const session = await requireSession();
  const campaigns = await withSession(session, (tx) => listCoding(tx, "campaigns", orgId));
  return (
    <div className="flex flex-col gap-4">
      <Heading variant="heading30" as="h1" noMargin>
        New event
      </Heading>
      <EventForm orgId={orgId} event={null} campaigns={campaigns} canEdit origin={(process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000").replace(/\/$/, "")} />
    </div>
  );
}
