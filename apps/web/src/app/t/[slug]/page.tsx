import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { withPublic } from "@maple/db";
import { getDb } from "@maple/api";
import { stripeGateway } from "@maple/api/integrations";
import { publicTeam } from "@maple/core/services";
import { Heading } from "@/components/ui";
import { buttonVariants } from "@/components/ui/button";
import { PublicShell } from "@/components/give/public-shell";
import { Progress, usd } from "@/components/peer/progress";
import { CampaignGive, ThanksBanner } from "@/components/peer/campaign-give";

const SLUG = /^[a-z0-9]([a-z0-9-]{1,58}[a-z0-9])$/;
const load = async (slug: string) => (SLUG.test(slug) ? withPublic(getDb(), (tx) => publicTeam(tx, slug)) : null);

export async function generateMetadata({ params }: PageProps<"/t/[slug]">): Promise<Metadata> {
  const t = await load((await params).slug);
  return t ? { title: `Team ${t.name}: ${t.campaign.orgName}` } : { title: "Team not found" };
}

/** A team's public page: the team total, its members, a button to join, and a Give box. */
export default async function TeamPage({ params, searchParams }: PageProps<"/t/[slug]">) {
  const { slug } = await params;
  const thanks = (await searchParams).thanks === "1";
  const t = await load(slug);
  if (!t) notFound();
  const c = t.campaign;
  return (
    <main>
      <PublicShell orgName={c.orgName} branding={c.branding} logoPath={c.logoPath}>
        {thanks && <ThanksBanner orgName={c.orgName} />}
        <div>
          <Heading variant="heading20" as="h1" noMargin>
            Team {t.name}
          </Heading>
          <p className="text-30 text-text-weak">
            Raising money for {c.orgName}, part of{" "}
            <Link href={`/c/${c.slug}`} className="text-text-link underline">
              {c.name}
            </Link>
            .
          </p>
        </div>
        <Progress raised={Number(t.raised)} goal={t.goal ? Number(t.goal) : null} />
        {t.story && <p className="whitespace-pre-line text-40 leading-7">{t.story}</p>}
        <div>
          <Link href={`/fundraise/start/${c.slug}?team=${t.id}`} className={buttonVariants({ variant: "primary" })}>
            Join this team
          </Link>
        </div>
        <section aria-labelledby="members" className="flex flex-col gap-2">
          <Heading variant="heading30" as="h2" id="members" noMargin>
            Team members
          </Heading>
          <ul className="flex flex-col gap-1">
            {t.members.map((m) => (
              <li key={m.slug} className="flex items-baseline justify-between gap-3 border-b border-border-weaker py-2 text-40">
                <span>
                  <Link href={`/f/${m.slug}`} className="font-medium text-text-link underline">
                    {m.fundraiser}
                  </Link>
                  <span className="text-30 text-text-weak"> {m.title}</span>
                </span>
                <span className="font-semibold">{usd(Number(m.raised))}</span>
              </li>
            ))}
          </ul>
        </section>
        <CampaignGive campaignSlug={c.slug} orgName={c.orgName} takingGifts={!!c.stripeAccount} simulated={stripeGateway().mode === "simulated"} extra={{ teamSlug: t.slug }} heading={`Give to team ${t.name}`} />
      </PublicShell>
    </main>
  );
}
