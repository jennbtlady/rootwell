"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import type { CodingRow, EventDetail } from "@maple/core/services";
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

/** An event: what, when, where, how many, and whether it is on the web. Owners and admins. */
export function EventForm({ orgId, event, campaigns, canEdit, origin }: { orgId: string; event: EventDetail | null; campaigns: CodingRow[]; canEdit: boolean; origin: string }) {
  const router = useRouter();
  const toast = useToast();
  const [title, setTitle] = useState(event?.title ?? "");
  const [slug, setSlug] = useState(event?.slug ?? "");
  const [slugTouched, setSlugTouched] = useState(!!event);
  const [description, setDescription] = useState(event?.description ?? "");
  const [startsAt, setStartsAt] = useState(event?.startsAt ?? "");
  const [endsAt, setEndsAt] = useState(event?.endsAt ?? "");
  const [locationName, setLocationName] = useState(event?.locationName ?? "");
  const [locationAddress, setLocationAddress] = useState(event?.locationAddress ?? "");
  const [onlineUrl, setOnlineUrl] = useState(event?.onlineUrl ?? "");
  const [capacity, setCapacity] = useState(event?.capacity != null ? String(event.capacity) : "");
  const [campaignId, setCampaignId] = useState(event?.campaignId ?? "");
  const [publicOn, setPublicOn] = useState(event?.publicOn ?? false);
  const [askDonation, setAskDonation] = useState(event?.askDonation ?? true);
  const [walkersMakePages, setWalkers] = useState(event?.walkersMakePages ?? false);
  const [headerImagePath, setHeader] = useState<string | null>(event?.headerImagePath ?? null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, setPending] = useState(false);
  const link = `${origin}/e/${slug}`;

  async function save(e: FormEvent) {
    e.preventDefault();
    setPending(true);
    setErrors({});
    const json = {
      slug, title, description: description || null, startsAt, endsAt: endsAt || null, locationName: locationName || null, locationAddress: locationAddress || null,
      onlineUrl: onlineUrl || null, capacity: capacity ? Number(capacity) : null, campaignId: campaignId || null, publicOn, askDonation, walkersMakePages, headerImagePath,
    };
    const res = event
      ? await api().api.v1.orgs[":orgId"].events[":id"].$put({ param: { orgId, id: event.id }, json })
      : await api().api.v1.orgs[":orgId"].events.$post({ param: { orgId }, json });
    setPending(false);
    if (!res.ok) {
      const body = (await res.clone().json().catch(() => null)) as { issues?: { path: string; message: string }[] } | null;
      if (body?.issues?.length) return setErrors(Object.fromEntries(body.issues.map((i) => [i.path, i.message])));
      return toast({ type: "error", title: "Not saved", description: await errorMessage(res) });
    }
    toast({ type: "success", title: "Saved" });
    if (!event) router.push(`/app/orgs/${orgId}/fundraising/events/${((await res.json()) as { id: string }).id}`);
    else router.refresh();
  }

  return (
    <Card>
      <form onSubmit={save} className="flex flex-col gap-4" noValidate>
        <Heading variant="heading40" as="h2" noMargin>
          Event
        </Heading>
        {!canEdit && (
          <Alert>
            <AlertDescription>Only owners and admins can change events.</AlertDescription>
          </Alert>
        )}
        <fieldset disabled={!canEdit} className="flex flex-col gap-4">
          <FormField id="ev-title" label="Title" required error={errors.title}>
            {(f) => (
              <Input
                {...f}
                maxLength={120}
                value={title}
                onChange={(e) => {
                  setTitle(e.target.value);
                  if (!slugTouched) setSlug(slugify(e.target.value));
                }}
              />
            )}
          </FormField>
          <FormField id="ev-slug" label="Web address" required error={errors.slug} help="Lowercase letters, numbers and dashes.">
            {(f) => (
              <Input
                {...f}
                insertBefore="/e/"
                value={slug}
                onChange={(e) => {
                  setSlugTouched(true);
                  setSlug(e.target.value.toLowerCase());
                }}
              />
            )}
          </FormField>
          {event?.publicOn && (
            <div className="flex flex-wrap items-center gap-2">
              <a href={link} target="_blank" rel="noopener" className="break-all text-30 text-text-link underline">
                {link}
                <span className="sr-only"> (opens in a new tab)</span>
              </a>
              <CopyButton text={link} size="small" variant="secondary" />
            </div>
          )}
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField id="ev-start" label="Starts" required error={errors.startsAt}>
              {(f) => <Input {...f} type="datetime-local" value={startsAt} onChange={(e) => setStartsAt(e.target.value)} />}
            </FormField>
            <FormField id="ev-end" label="Ends" optional error={errors.endsAt}>
              {(f) => <Input {...f} type="datetime-local" value={endsAt} onChange={(e) => setEndsAt(e.target.value)} />}
            </FormField>
          </div>
          <FormField id="ev-place" label="Place" optional help={`For example, "Mill Park".`}>
            {(f) => <Input {...f} maxLength={200} value={locationName} onChange={(e) => setLocationName(e.target.value)} />}
          </FormField>
          <FormField id="ev-address" label="Address" optional>
            {(f) => <Input {...f} maxLength={300} value={locationAddress} onChange={(e) => setLocationAddress(e.target.value)} />}
          </FormField>
          <FormField id="ev-online" label="Online link" optional error={errors.onlineUrl} help="For an online event. Guests see it with their tickets.">
            {(f) => <Input {...f} type="url" value={onlineUrl} onChange={(e) => setOnlineUrl(e.target.value)} />}
          </FormField>
          <FormField id="ev-desc" label="About the event" optional>
            {(f) => <Textarea {...f} rows={4} maxLength={5000} value={description} onChange={(e) => setDescription(e.target.value)} />}
          </FormField>
          <HeaderImageUpload orgId={orgId} value={headerImagePath} onChange={setHeader} disabled={!canEdit} />
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField id="ev-cap" label="Capacity" optional error={errors.capacity} help="The most tickets, of every kind together.">
              {(f) => <Input {...f} inputMode="numeric" value={capacity} onChange={(e) => setCapacity(e.target.value.replace(/\D/g, ""))} />}
            </FormField>
            <FormField id="ev-campaign" label="Campaign" optional help="Tickets and gifts count toward it.">
              {(f) => (
                <Select {...f} value={campaignId} onChange={(e) => setCampaignId(e.target.value)}>
                  <option value="">None</option>
                  {campaigns.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </Select>
              )}
            </FormField>
          </div>
          <Checkbox label="Ask for a gift at checkout" checked={askDonation} onChange={(e) => setAskDonation(e.target.checked)} />
          <Checkbox label="Walkers make a fundraising page" help="For a walk: after buying, people are invited to raise money for the campaign." checked={walkersMakePages} onChange={(e) => setWalkers(e.target.checked)} />
          <Checkbox label="On the web" help="People can see the event and buy tickets." checked={publicOn} onChange={(e) => setPublicOn(e.target.checked)} />
          <div>
            <Button type="submit" loading={pending} disabled={!title.trim() || !slug || !startsAt}>
              {event ? "Save" : "Make event"}
            </Button>
          </div>
        </fieldset>
      </form>
    </Card>
  );
}
