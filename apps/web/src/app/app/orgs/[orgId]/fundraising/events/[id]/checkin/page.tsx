import type { Metadata } from "next";
import { checkIn, getEvent, guestList, withoutCode } from "@maple/core/services";
import { requireSession, withSession } from "@/lib/session";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui";
import { GuestsPanel } from "@/components/events/guests-panel";

export const metadata: Metadata = { title: "Check-in" };

/**
 * The door (milestone 2), on a phone or tablet. Scanning a ticket's QR code with the phone's
 * camera opens this page with the ticket's code, which checks that guest in. Or search by name.
 */
export default async function CheckinPage({ params, searchParams }: PageProps<"/app/orgs/[orgId]/fundraising/events/[id]/checkin">) {
  const { orgId, id } = await params;
  const code = (await searchParams).code;
  const session = await requireSession();
  const scanned = typeof code === "string" && code.length <= 40 ? await withSession(session, (tx) => checkIn(tx, orgId, id, { code }, false, session.userId)) : null;
  const [event, guests] = await withSession(session, (tx) => Promise.all([getEvent(tx, orgId, id), guestList(tx, orgId, id)]));
  if (!event) return null;
  return (
    <div className="flex flex-col gap-4">
      {typeof code === "string" &&
        (scanned ? (
          <Alert>
            <AlertTitle>{scanned.name} is checked in</AlertTitle>
            <AlertDescription>{scanned.ticketType}. Scan the next ticket, or search below.</AlertDescription>
          </Alert>
        ) : (
          <Alert variant="error">
            <AlertTitle>That ticket is not for this event</AlertTitle>
            <AlertDescription>Search for the guest by name instead.</AlertDescription>
          </Alert>
        ))}
      <p className="text-30 text-text-weak">To scan a ticket, point this phone&rsquo;s camera at its code and open the link. Or find the guest by name.</p>
      <GuestsPanel orgId={orgId} eventId={id} eventSlug={event.slug} questions={event.questions} initial={guests.map(withoutCode)} big />
    </div>
  );
}
