import { getEvent, getOrg, listCoding } from "@maple/core/services";
import { requireSession, withSession } from "@/lib/session";
import { EventForm } from "@/components/events/event-form";
import { TicketTypesEditor } from "@/components/events/ticket-types-editor";
import { QuestionsEditor } from "@/components/events/questions-editor";

/** An event's setup: the event itself, its tickets, and the questions each guest answers. */
export default async function EventSetupPage({ params }: PageProps<"/app/orgs/[orgId]/fundraising/events/[id]">) {
  const { orgId, id } = await params;
  const session = await requireSession();
  const [event, org, campaigns] = await withSession(session, (tx) => Promise.all([getEvent(tx, orgId, id), getOrg(tx, orgId), listCoding(tx, "campaigns", orgId)]));
  if (!event) return null;
  const canEdit = org?.role === "owner" || org?.role === "admin";
  const origin = (process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000").replace(/\/$/, "");
  return (
    <div className="flex flex-col gap-4">
      <EventForm orgId={orgId} event={event} campaigns={campaigns} canEdit={canEdit} origin={origin} />
      <TicketTypesEditor orgId={orgId} eventId={id} tickets={event.ticketTypes} canEdit={canEdit} />
      <QuestionsEditor orgId={orgId} eventId={id} questions={event.questions} canEdit={canEdit} />
    </div>
  );
}
