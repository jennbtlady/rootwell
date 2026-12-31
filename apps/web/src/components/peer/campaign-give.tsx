import { Alert, AlertDescription, AlertTitle, Heading } from "@/components/ui";
import { GiveForm } from "@/components/give/give-form";

/**
 * The Give box on campaign, supporter and team pages. A gift is one-time, goes to the
 * campaign's fund, and is credited to the supporter page (or the team's captain) it came from.
 */
export function CampaignGive({
  campaignSlug,
  orgName,
  takingGifts,
  simulated,
  extra,
  heading = "Give",
}: {
  campaignSlug: string;
  orgName: string;
  takingGifts: boolean;
  simulated: boolean;
  extra?: Record<string, string>;
  heading?: string;
}) {
  return (
    <section aria-labelledby="give-heading" className="flex flex-col gap-3">
      <Heading variant="heading30" as="h2" id="give-heading" noMargin>
        {heading}
      </Heading>
      {simulated && takingGifts && (
        <Alert variant="warning">
          <AlertTitle>Test mode</AlertTitle>
          <AlertDescription>This page is for trying things out. No real card is charged.</AlertDescription>
        </Alert>
      )}
      {takingGifts ? (
        <GiveForm
          slug={campaignSlug}
          orgName={orgName}
          amounts={[25, 50, 100, 250]}
          funds={[]}
          allowMonthly={false}
          offerCoverFees
          allowMessage
          checkoutPath={`/api/v1/public/campaign/${campaignSlug}/checkout`}
          extra={extra}
        />
      ) : (
        <Alert>
          <AlertTitle>Not taking gifts online yet</AlertTitle>
          <AlertDescription>Please contact {orgName} to give.</AlertDescription>
        </Alert>
      )}
      <p className="text-20 text-text-weak">Payments are handled by Stripe. {orgName} does not see or store your card number.</p>
    </section>
  );
}

export function ThanksBanner({ orgName }: { orgName: string }) {
  return (
    <Alert>
      <AlertTitle>Thank you</AlertTitle>
      <AlertDescription>Your gift to {orgName} was received. A receipt is on its way to your email.</AlertDescription>
    </Alert>
  );
}
