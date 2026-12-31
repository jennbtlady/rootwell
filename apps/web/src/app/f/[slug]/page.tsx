import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { withPublic } from "@maple/db";
import { getDb } from "@maple/api";
import { stripeGateway } from "@maple/api/integrations";
import { publicFundraiserPage } from "@maple/core/services";
import { Heading } from "@/components/ui";
import { PublicShell } from "@/components/give/public-shell";
import { brandingImageUrl } from "@/lib/brand";
import { Progress } from "@/components/peer/progress";
import { CampaignGive, ThanksBanner } from "@/components/peer/campaign-give";

const SLUG = /^[a-z0-9]([a-z0-9-]{1,58}[a-z0-9])$/;
const load = async (slug: string) => (SLUG.test(slug) ? withPublic(getDb(), (tx) => publicFundraiserPage(tx, slug)) : null);

export async function generateMetadata({ params }: PageProps<"/f/[slug]">): Promise<Metadata> {
  const p = await load((await params).slug);
  return p ? { title: `${p.title}: ${p.campaign.orgName}` } : { title: "Fundraising page not found" };
}

/** One supporter's public page: their story, their progress, who has given, and a Give box. */
export default async function FundraiserPage({ params, searchParams }: PageProps<"/f/[slug]">) {
  const { slug } = await params;
  const thanks = (await searchParams).thanks === "1";
  const p = await load(slug);
  if (!p) notFound();
  const c = p.campaign;
  const photo = brandingImageUrl(p.photoPath);
  return (
    <main>
      <PublicShell orgName={c.orgName} branding={c.branding} logoPath={c.logoPath}>
        {thanks && <ThanksBanner orgName={c.orgName} />}
        <div className="flex flex-wrap items-center gap-4">
          {photo && (
            // eslint-disable-next-line @next/next/no-img-element -- the supporter's own upload
            <img src={photo} alt={`Photo of ${p.fundraiser}`} className="size-24 rounded-pill object-cover" />
          )}
          <div className="min-w-0">
            <Heading variant="heading20" as="h1" noMargin>
              {p.title}
            </Heading>
            <p className="text-30 text-text-weak">
              {p.fundraiser} is raising money for {c.orgName}, part of{" "}
              <Link href={`/c/${c.slug}`} className="text-text-link underline">
                {c.name}
              </Link>
              {p.team && (
                <>
                  {" "}with team{" "}
                  <Link href={`/t/${p.team.slug}`} className="text-text-link underline">
                    {p.team.name}
                  </Link>
                </>
              )}
              .
            </p>
          </div>
        </div>
        <Progress raised={Number(p.raised)} goal={p.goal ? Number(p.goal) : null} donors={p.donors} />
        {p.story && <p className="whitespace-pre-line text-40 leading-7">{p.story}</p>}

        <CampaignGive
          campaignSlug={c.slug}
          orgName={c.orgName}
          takingGifts={!!c.stripeAccount}
          simulated={stripeGateway().mode === "simulated"}
          extra={{ fundraiserSlug: p.slug }}
          heading={`Give to ${p.fundraiser}'s page`}
        />

        {p.supporters.length > 0 && (
          <section aria-labelledby="supporters" className="flex flex-col gap-2">
            <Heading variant="heading30" as="h2" id="supporters" noMargin>
              Who has given
            </Heading>
            <ul className="flex flex-col gap-2">
              {p.supporters.map((s, i) => (
                <li key={i} className="border-b border-border-weaker pb-2 text-40">
                  <span className="font-medium">{s.name}</span>
                  {s.message && <span className="block text-30 italic text-text-weak">&ldquo;{s.message}&rdquo;</span>}
                </li>
              ))}
            </ul>
          </section>
        )}
        <p className="text-30">
          <Link href={`/fundraise/start/${c.slug}`} className="text-text-link underline">
            Start your own fundraising page
          </Link>
        </p>
      </PublicShell>
    </main>
  );
}
