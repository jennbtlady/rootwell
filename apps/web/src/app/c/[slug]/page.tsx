import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { withPublic } from "@maple/db";
import { getDb } from "@maple/api";
import { stripeGateway } from "@maple/api/integrations";
import { publicCampaign } from "@maple/core/services";
import { Heading } from "@/components/ui";
import { buttonVariants } from "@/components/ui/button";
import { PublicShell } from "@/components/give/public-shell";
import { brandingImageUrl } from "@/lib/brand";
import { Progress, usd } from "@/components/peer/progress";
import { CampaignGive, ThanksBanner } from "@/components/peer/campaign-give";

const SLUG = /^[a-z0-9]([a-z0-9-]{1,48}[a-z0-9])$/;
const load = async (slug: string) => (SLUG.test(slug) ? withPublic(getDb(), (tx) => publicCampaign(tx, slug)) : null);

export async function generateMetadata({ params }: PageProps<"/c/[slug]">): Promise<Metadata> {
  const c = await load((await params).slug);
  return c ? { title: `${c.name}: ${c.orgName}` } : { title: "Campaign not found" };
}

/**
 * A campaign's public page (the Mutt Strut stage): its story and progress, a button to start
 * a fundraising page, the leaderboard and teams, and a Give box. No sign-in.
 */
export default async function CampaignPage({ params, searchParams }: PageProps<"/c/[slug]">) {
  const { slug } = await params;
  const thanks = (await searchParams).thanks === "1";
  const c = await load(slug);
  if (!c) notFound();
  const header = brandingImageUrl(c.headerImagePath);
  return (
    <main>
      <PublicShell orgName={c.orgName} branding={c.branding} logoPath={c.logoPath}>
        {thanks && <ThanksBanner orgName={c.orgName} />}
        {header && (
          // eslint-disable-next-line @next/next/no-img-element -- an organization's own upload
          <img src={header} alt="" className="aspect-[3/1] w-full rounded-30 object-cover" />
        )}
        <Heading variant="heading20" as="h1" noMargin>
          {c.name}
        </Heading>
        <Progress raised={Number(c.raised)} goal={c.goal ? Number(c.goal) : null} donors={c.donors} />
        {c.story && <p className="whitespace-pre-line text-40 leading-7">{c.story}</p>}
        <div className="flex flex-wrap gap-2">
          <Link href={`/fundraise/start/${c.slug}`} className={buttonVariants({ variant: "primary" })}>
            Start your fundraising page
          </Link>
          <a href="#give-heading" className={buttonVariants({ variant: "secondary" })}>
            Give now
          </a>
        </div>
        {c.yearRound && <p className="text-30 text-text-weak">Raise money for a birthday, in memory of someone, or for a personal challenge. Any time of year.</p>}

        {c.showLeaderboard && c.topPages.length > 0 && (
          <section aria-labelledby="top-pages" className="flex flex-col gap-2">
            <Heading variant="heading30" as="h2" id="top-pages" noMargin>
              Top fundraisers
            </Heading>
            <ol className="flex flex-col gap-1">
              {c.topPages.map((p, i) => (
                <li key={p.slug} className="flex items-baseline justify-between gap-3 border-b border-border-weaker py-2 text-40">
                  <span>
                    <span className="text-text-weak">{i + 1}. </span>
                    <Link href={`/f/${p.slug}`} className="font-medium text-text-link underline">
                      {p.title}
                    </Link>
                  </span>
                  <span className="font-semibold">{usd(Number(p.raised))}</span>
                </li>
              ))}
            </ol>
          </section>
        )}

        {c.teams.length > 0 && (
          <section aria-labelledby="teams" className="flex flex-col gap-2">
            <Heading variant="heading30" as="h2" id="teams" noMargin>
              Teams
            </Heading>
            <ul className="flex flex-col gap-1">
              {c.teams.map((t) => (
                <li key={t.slug} className="flex items-baseline justify-between gap-3 border-b border-border-weaker py-2 text-40">
                  <span>
                    <Link href={`/t/${t.slug}`} className="font-medium text-text-link underline">
                      {t.name}
                    </Link>
                    <span className="text-30 text-text-weak"> {t.members === 1 ? "1 member" : `${t.members} members`}</span>
                  </span>
                  {c.showLeaderboard && <span className="font-semibold">{usd(Number(t.raised))}</span>}
                </li>
              ))}
            </ul>
          </section>
        )}

        <CampaignGive campaignSlug={c.slug} orgName={c.orgName} takingGifts={!!c.stripeAccount} simulated={stripeGateway().mode === "simulated"} />
      </PublicShell>
    </main>
  );
}
