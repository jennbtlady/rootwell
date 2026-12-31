import type { Metadata } from "next";
import Link from "next/link";
import QRCode from "qrcode";
import { systemClaims, withRls } from "@maple/db";
import { getDb } from "@maple/api";
import { verifyTicketLink } from "@maple/api/integrations";
import { ticketView } from "@maple/core/services";
import { Alert, AlertDescription, AlertTitle, Card, Heading } from "@/components/ui";
import { buttonVariants } from "@/components/ui/button";
import { PublicShell } from "@/components/give/public-shell";
import { eventWhen } from "@/components/events/when";

export const metadata: Metadata = { title: "Your tickets", robots: { index: false, follow: false } };

/**
 * A buyer's tickets (milestone 2), from the signed link in their email. Each ticket has a QR
 * code that opens the event's check-in screen for staff, who must be signed in to use it.
 */
export default async function TicketsPage({ params, searchParams }: PageProps<"/tickets/[token]">) {
  const { token } = await params;
  const paid = (await searchParams).paid === "1";
  const link = token.length <= 400 ? verifyTicketLink(token) : null;
  const t = link ? await withRls(getDb(), systemClaims(link.orgId), (tx) => ticketView(tx, link.orgId, link.orderId)) : null;
  if (!t) {
    return (
      <main className="mx-auto flex max-w-xl flex-col gap-4 px-4 py-10">
        <Heading variant="heading20" as="h1" noMargin>
          These tickets were not found
        </Heading>
        <p className="text-40 leading-7">Use the link in your ticket email, or contact the organization running the event.</p>
      </main>
    );
  }
  const origin = (process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000").replace(/\/$/, "");
  const codes = await Promise.all(
    t.tickets.map((x) => QRCode.toString(`${origin}/app/orgs/${t.orgId}/fundraising/events/${t.eventId}/checkin?code=${encodeURIComponent(x.code)}`, { type: "svg", margin: 1, errorCorrectionLevel: "M" })),
  );
  return (
    <main>
      <PublicShell orgName={t.orgName} branding={t.branding} logoPath={t.logoPath}>
        {paid && t.status === "paid" && (
          <Alert>
            <AlertTitle>You&rsquo;re registered</AlertTitle>
            <AlertDescription>Thank you. Your tickets and receipt are on their way to {t.buyerEmail}.</AlertDescription>
          </Alert>
        )}
        {t.status === "pending" && (
          <Alert variant="warning">
            <AlertTitle>Confirming your payment</AlertTitle>
            <AlertDescription>This takes a moment. Refresh this page shortly to see your tickets.</AlertDescription>
          </Alert>
        )}
        <Heading variant="heading20" as="h1" noMargin>
          Your tickets for {t.title}
        </Heading>
        <p className="text-40">
          {eventWhen(t.startsAt, null, t.timezone)}
          {t.locationName || t.locationAddress ? `, ${[t.locationName, t.locationAddress].filter(Boolean).join(", ")}` : ""}
        </p>
        {t.onlineUrl && t.status === "paid" && (
          <p className="text-40">
            Join online:{" "}
            <a href={t.onlineUrl} className="text-text-link underline" rel="noopener">
              {t.onlineUrl}
            </a>
          </p>
        )}
        <p className="text-30 text-text-weak">Show this page at the door. Staff scan each code to check you in.</p>
        <ul className="grid gap-4 sm:grid-cols-2">
          {t.tickets.map((x, i) => (
            <li key={x.code}>
              <Card className="flex flex-col items-center gap-2 text-center">
                <p className="text-40 font-semibold">{x.name}</p>
                <p className="text-30 text-text-weak">{x.ticketType}</p>
                <div className="w-48 [&>svg]:h-auto [&>svg]:w-full" role="img" aria-label={`Check-in code for ${x.name}`} dangerouslySetInnerHTML={{ __html: codes[i]! }} />
                <p className="font-mono text-20 text-text-weak">{x.code}</p>
                {x.checkedIn && <p className="text-30 font-semibold">Checked in</p>}
              </Card>
            </li>
          ))}
        </ul>
        {t.walkersMakePages && t.campaignSlug && (
          <Link href={`/c/${t.campaignSlug}`} className={buttonVariants({ variant: "primary" })}>
            Start your fundraising page
          </Link>
        )}
      </PublicShell>
    </main>
  );
}
