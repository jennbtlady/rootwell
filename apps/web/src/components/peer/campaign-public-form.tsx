"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import type { CodingRow, PublicCampaignRow } from "@maple/core/services";
import { api, errorMessage } from "@/lib/api";
import { Alert, AlertDescription, Button, Card, Checkbox, CopyButton, FormField, Heading, Input, Select, Textarea, useToast } from "@/components/ui";
import { HeaderImageUpload } from "@/components/settings/header-image-upload";

const slugify = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 50);

/** A campaign's public page: web address, story, goal, dates, fund and switches. Owners and admins. */
export function CampaignPublicForm({ orgId, campaign, funds, canEdit, origin }: { orgId: string; campaign: PublicCampaignRow; funds: CodingRow[]; canEdit: boolean; origin: string }) {
  const router = useRouter();
  const toast = useToast();
  const [slug, setSlug] = useState(campaign.slug ?? slugify(campaign.name));
  const [story, setStory] = useState(campaign.story ?? "");
  const [goal, setGoal] = useState(campaign.goalAmount ? String(Math.round(Number(campaign.goalAmount))) : "");
  const [startsOn, setStartsOn] = useState(campaign.startsOn ?? "");
  const [endsOn, setEndsOn] = useState(campaign.endsOn ?? "");
  const [fundId, setFundId] = useState(campaign.fundId ?? "");
  const [publicOn, setPublicOn] = useState(campaign.publicOn);
  const [showLeaderboard, setShowLeaderboard] = useState(campaign.showLeaderboard);
  const [approvePagesFirst, setApprove] = useState(campaign.approvePagesFirst);
  const [yearRound, setYearRound] = useState(campaign.yearRound);
  const [headerImagePath, setHeader] = useState<string | null>(campaign.headerImagePath);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, setPending] = useState(false);
  const link = `${origin}/c/${slug}`;

  async function save(e: FormEvent) {
    e.preventDefault();
    setPending(true);
    setErrors({});
    const res = await api().api.v1.orgs[":orgId"].peer.campaigns[":id"].$put({
      param: { orgId, id: campaign.id },
      json: {
        slug: slug || null,
        story: story || null,
        headerImagePath,
        publicOn,
        showLeaderboard,
        approvePagesFirst,
        yearRound,
        fundId: fundId || null,
        goalAmount: goal ? goal.replace(/[$,]/g, "") : null,
        startsOn: startsOn || null,
        endsOn: endsOn || null,
      },
    });
    setPending(false);
    if (!res.ok) {
      const body = (await res.clone().json().catch(() => null)) as { issues?: { path: string; message: string }[] } | null;
      if (body?.issues?.length) return setErrors(Object.fromEntries(body.issues.map((i) => [i.path, i.message])));
      return toast({ type: "error", title: "Not saved", description: await errorMessage(res) });
    }
    toast({ type: "success", title: "Saved", description: publicOn ? "The campaign's page is on the web." : undefined });
    router.refresh();
  }

  return (
    <Card>
      <form onSubmit={save} className="flex flex-col gap-4" noValidate>
        <Heading variant="heading40" as="h2" noMargin>
          Public page
        </Heading>
        {!canEdit && (
          <Alert>
            <AlertDescription>Only owners and admins can change the public page.</AlertDescription>
          </Alert>
        )}
        <fieldset disabled={!canEdit} className="flex flex-col gap-4">
          <Checkbox label="On the web" help="Supporters can make fundraising pages and donors can give." checked={publicOn} onChange={(e) => setPublicOn(e.target.checked)} />
          <FormField id="cp-slug" label="Web address" required error={errors.slug} help="Lowercase letters, numbers and dashes. Changing it breaks links you already shared.">
            {(f) => <Input {...f} insertBefore="/c/" value={slug} onChange={(e) => setSlug(e.target.value.toLowerCase())} />}
          </FormField>
          {campaign.publicOn && campaign.slug && (
            <div className="flex flex-wrap items-center gap-2">
              <a href={link} target="_blank" rel="noopener" className="break-all text-30 text-text-link underline">
                {link}
                <span className="sr-only"> (opens in a new tab)</span>
              </a>
              <CopyButton text={link} size="small" variant="secondary" />
            </div>
          )}
          <FormField id="cp-story" label="Story" optional help="What the campaign is for, in a few sentences.">
            {(f) => <Textarea {...f} rows={5} maxLength={5000} value={story} onChange={(e) => setStory(e.target.value)} />}
          </FormField>
          <HeaderImageUpload orgId={orgId} value={headerImagePath} onChange={setHeader} disabled={!canEdit} />
          <div className="grid gap-4 sm:grid-cols-3">
            <FormField id="cp-goal" label="Goal" optional error={errors.goalAmount}>
              {(f) => <Input {...f} inputMode="numeric" insertBefore="$" value={goal} onChange={(e) => setGoal(e.target.value)} />}
            </FormField>
            <FormField id="cp-start" label="Starts" optional error={errors.startsOn}>
              {(f) => <Input {...f} type="date" value={startsOn} onChange={(e) => setStartsOn(e.target.value)} />}
            </FormField>
            <FormField id="cp-end" label="Ends" optional error={errors.endsOn}>
              {(f) => <Input {...f} type="date" value={endsOn} onChange={(e) => setEndsOn(e.target.value)} />}
            </FormField>
          </div>
          <FormField id="cp-fund" label="Fund gifts go to" optional>
            {(f) => (
              <Select {...f} value={fundId} onChange={(e) => setFundId(e.target.value)}>
                <option value="">No fund (staff set it)</option>
                {funds.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.name}
                  </option>
                ))}
              </Select>
            )}
          </FormField>
          <Checkbox label="Show the leaderboard" help="Top fundraisers and team totals on the campaign's page." checked={showLeaderboard} onChange={(e) => setShowLeaderboard(e.target.checked)} />
          <Checkbox label="Approve new pages first" help="New supporter pages wait for staff before donors can see them." checked={approvePagesFirst} onChange={(e) => setApprove(e.target.checked)} />
          <Checkbox label="Year-round" help="For birthdays, memorials and personal challenges, any time of year." checked={yearRound} onChange={(e) => setYearRound(e.target.checked)} />
          <div>
            <Button type="submit" loading={pending}>
              Save
            </Button>
          </div>
        </fieldset>
      </form>
    </Card>
  );
}
