import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { withPublic } from "@maple/db";
import { getDb } from "@maple/api";
import { stripeGateway } from "@maple/api/integrations";
import { publicEvent } from "@maple/core/services";
import { Alert, AlertDescription, AlertTitle, Heading } from "@/components/ui";
import { PublicShell } from "@/components/give/public-shell";
import { brandingImageUrl } from "@/lib/brand";
import { EventCheckout } from "@/components/events/event-checkout";
import { eventWhen } from "@/components/events/when";

const SLUG = /^[a-z0-9]([a-z0-9-]{1,48}[a-z0-9])$/;
const load = async (slug: string) => (SLUG.test(slug) ? withPublic(getDb(), (tx) => publicEvent(tx, slug)) : null);

export async function generateMetadata({ params }: PageProps<"/e/[slug]">): Promise<Metadata> {
  const e = await load((await params).slug);
  return e ? { title: `${e.title}: ${e.orgName}` } : { title: "Event not found" };
}

/** An event's public page (milestone 2): when and where, and buying tickets. No sign-in. */
export default async function EventPage({ params }: PageProps<"/e/[slug]">) {
  const { slug } = await params;
  const e = await load(slug);
  if (!e) notFound();
  const header = brandingImageUrl(e.headerImagePath);
  const simulated = stripeGateway().mode === "simulated";
  const free = e.ticketTypes.every((t) => Number(t.price) === 0);
  return (
    <main>
      <PublicShell orgName={e.orgName} branding={e.branding} logoPath={e.logoPath}>
        {header && (
          // eslint-disable-next-line @next/next/no-img-element -- an organization's own upload
          <img src={header} alt="" className="aspect-[3/1] w-full rounded-30 object-cover" />
        )}
        <Heading variant="heading20" as="h1" noMargin>
          {e.title}
        </Heading>
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-40">
          <dt className="font-semibold">When</dt>
          <dd>{eventWhen(e.startsAt, e.endsAt, e.timezone)}</dd>
          {(e.locationName || e.locationAddress) && (
            <>
              <dt className="font-semibold">Where</dt>
              <dd>{[e.locationName, e.locationAddress].filter(Boolean).join(", ")}</dd>
            </>
          )}
          {e.onlineUrl && (
            <>
              <dt className="font-semibold">Online</dt>
              <dd>The link comes with your tickets.</dd>
            </>
          )}
        </dl>
        {e.description && <p className="whitespace-pre-line text-40 leading-7">{e.description}</p>}
        {simulated && !free && e.stripeAccount && (
          <Alert variant="warning">
            <AlertTitle>Test mode</AlertTitle>
            <AlertDescription>This page is for trying things out. No real card is charged.</AlertDescription>
          </Alert>
        )}
        {e.capacityLeft === 0 || e.ticketTypes.length === 0 ? (
          <Alert>
            <AlertTitle>{e.capacityLeft === 0 ? "Sold out" : "Tickets are not on sale right now"}</AlertTitle>
            <AlertDescription>Please contact {e.orgName} with any questions.</AlertDescription>
          </Alert>
        ) : !free && !e.stripeAccount ? (
          <Alert>
            <AlertTitle>Not selling tickets online yet</AlertTitle>
            <AlertDescription>Please contact {e.orgName} for tickets.</AlertDescription>
          </Alert>
        ) : (
          <EventCheckout slug={e.slug} orgName={e.orgName} ticketTypes={e.ticketTypes} questions={e.questions} askDonation={e.askDonation} capacityLeft={e.capacityLeft} walkCampaign={e.walkersMakePages && !!e.campaignSlug} />
        )}
        <p className="text-20 text-text-weak">Payments are handled by Stripe. {e.orgName} does not see or store your card number.</p>
      </PublicShell>
    </main>
  );
}
