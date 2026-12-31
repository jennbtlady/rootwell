import type { Metadata } from "next";
import { getEvent, guestList, withoutCode } from "@maple/core/services";
import { requireSession, withSession } from "@/lib/session";
import { GuestsPanel } from "@/components/events/guests-panel";

export const metadata: Metadata = { title: "Guests" };

export default async function GuestsPage({ params }: PageProps<"/app/orgs/[orgId]/fundraising/events/[id]/guests">) {
  const { orgId, id } = await params;
  const session = await requireSession();
  const [event, guests] = await withSession(session, (tx) => Promise.all([getEvent(tx, orgId, id), guestList(tx, orgId, id)]));
  if (!event) return null;
  return <GuestsPanel orgId={orgId} eventId={id} eventSlug={event.slug} questions={event.questions} initial={guests.map(withoutCode)} />;
}
