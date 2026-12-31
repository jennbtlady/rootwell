"use client";

import { useState, type FormEvent } from "react";
import { grossUpForFee } from "@maple/core";
import { Alert, AlertDescription, Button, Card, Checkbox, FormField, Heading, Input, Select } from "@/components/ui";
import { BOT_CHECK_WAIT, useBotCheck } from "@/components/bot-check";

type TicketType = { id: string; name: string; description: string | null; price: string; fairMarketValue: string; left: number | null };
type Question = { id: string; label: string; kind: "text" | "choice"; choices: string[]; required: boolean };
type Guest = { ticketTypeId: string; name: string; email: string; answers: Record<string, string> };

const usd = (cents: number) => (cents / 100).toLocaleString("en-US", { style: "currency", currency: "USD", minimumFractionDigits: cents % 100 ? 2 : 0 });
const cents = (s: string) => Math.round(Number(s) * 100);

/**
 * Buying tickets (milestone 2): how many of each, each guest's name and answers, an optional
 * gift, and the total, with the part that is a gift for tax purposes. Payment opens on Stripe.
 */
export function EventCheckout({
  slug,
  orgName,
  ticketTypes,
  questions,
  askDonation,
  capacityLeft,
  walkCampaign = false,
}: {
  slug: string;
  orgName: string;
  ticketTypes: TicketType[];
  questions: Question[];
  askDonation: boolean;
  capacityLeft: number | null;
  /** The walk flow (milestone 3): walkers can go straight on to making a fundraising page. */
  walkCampaign?: boolean;
}) {
  const [counts, setCounts] = useState<Record<string, number>>(() => Object.fromEntries(ticketTypes.map((t, i) => [t.id, i === 0 ? 1 : 0])));
  const [guests, setGuests] = useState<Guest[]>([]);
  const [buyerName, setBuyerName] = useState("");
  const [buyerEmail, setBuyerEmail] = useState("");
  const [donation, setDonation] = useState("");
  const [cover, setCover] = useState(false);
  const [makePage, setMakePage] = useState(walkCampaign);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const bot = useBotCheck();

  // One guest form per ticket, in ticket-type order. Keeps what was typed when counts change.
  const wanted: string[] = ticketTypes.flatMap((t) => Array.from({ length: counts[t.id] ?? 0 }, () => t.id));
  const rows: Guest[] = wanted.map((typeId, i) => (guests[i]?.ticketTypeId === typeId ? guests[i]! : { ticketTypeId: typeId, name: i === 0 ? buyerName : "", email: "", answers: {} }));
  const setGuest = (i: number, g: Partial<Guest>) => setGuests(rows.map((r, j) => (j === i ? { ...r, ...g } : r)));

  const ticketsCents = wanted.reduce((s, id) => s + cents(ticketTypes.find((t) => t.id === id)!.price), 0);
  const fmvCents = wanted.reduce((s, id) => s + cents(ticketTypes.find((t) => t.id === id)!.fairMarketValue), 0);
  const giftCents = askDonation ? Math.max(0, Math.round(Number(donation.replace(/[$,\s]/g, "") || 0) * 100)) : 0;
  const before = ticketsCents + giftCents;
  const total = cover && before > 0 ? grossUpForFee(before) : before;
  const max = (t: TicketType) => Math.min(20, t.left ?? 20, capacityLeft ?? 20);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (!wanted.length) return setError("Choose at least one ticket.");
    if (!buyerName.trim() || !buyerEmail.trim()) return setError("Type your name and email, so we can send your tickets.");
    if (rows.some((g) => !g.name.trim())) return setError("Type a name for each ticket.");
    const missing = questions.find((q) => q.required && rows.some((g) => !g.answers[q.id]?.trim()));
    if (missing) return setError(`Please answer "${missing.label}" for each guest.`);
    if (before > 0 && bot.required && !bot.token) return setError(BOT_CHECK_WAIT);
    setPending(true);
    const res = await fetch(`/api/v1/public/event/${slug}/checkout`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        buyer: { name: buyerName, email: buyerEmail },
        tickets: rows.map((g) => ({ ticketTypeId: g.ticketTypeId, name: g.name, email: g.email || null, answers: g.answers })),
        donation: giftCents / 100,
        coverFee: cover,
        makePage: walkCampaign && makePage,
        botCheck: bot.token ?? undefined,
      }),
    });
    if (!res.ok) {
      setPending(false);
      bot.reset();
      const body = (await res.json().catch(() => null)) as { error?: string; issues?: { message: string }[] } | null;
      return setError(body?.issues?.[0]?.message ?? body?.error ?? "Something went wrong. Please try again.");
    }
    window.location.assign(((await res.json()) as { url: string }).url);
  }

  return (
    <Card>
      <form method="post" onSubmit={submit} className="flex flex-col gap-5" noValidate>
        <Heading variant="heading30" as="h2" noMargin>
          Tickets
        </Heading>
        <ul className="flex flex-col gap-3">
          {ticketTypes.map((t) => (
            <li key={t.id} className="flex flex-wrap items-center justify-between gap-3 border-b border-border-weaker pb-3">
              <div className="min-w-0">
                <p className="text-40 font-semibold">
                  {t.name} <span className="font-normal">{Number(t.price) === 0 ? "Free" : usd(cents(t.price))}</span>
                </p>
                {t.description && <p className="text-30 text-text-weak">{t.description}</p>}
                {Number(t.fairMarketValue) > 0 && Number(t.price) > 0 && (
                  <p className="text-20 text-text-weak">
                    Includes {usd(cents(t.fairMarketValue))} of goods or services; {usd(cents(t.price) - cents(t.fairMarketValue))} is a gift.
                  </p>
                )}
                {t.left != null && t.left <= 10 && <p className="text-20 text-text-weak">{t.left === 0 ? "Sold out" : `${t.left} left`}</p>}
              </div>
              <FormField id={`count-${t.id}`} label={`How many ${t.name}`} className="w-28">
                {(f) => (
                  <Select {...f} value={counts[t.id] ?? 0} disabled={max(t) === 0} onChange={(e) => setCounts({ ...counts, [t.id]: Number(e.target.value) })}>
                    {Array.from({ length: max(t) + 1 }, (_, n) => (
                      <option key={n} value={n}>
                        {n}
                      </option>
                    ))}
                  </Select>
                )}
              </FormField>
            </li>
          ))}
        </ul>

        <fieldset className="flex flex-col gap-3">
          <legend className="mb-1 text-40 font-semibold">Your details</legend>
          <FormField id="buyer-name" label="Your name" required>
            {(f) => <Input {...f} autoComplete="name" value={buyerName} onChange={(e) => setBuyerName(e.target.value)} />}
          </FormField>
          <FormField id="buyer-email" label="Your email" required help="Your tickets and receipt go here.">
            {(f) => <Input {...f} type="email" autoComplete="email" value={buyerEmail} onChange={(e) => setBuyerEmail(e.target.value)} />}
          </FormField>
        </fieldset>

        {rows.map((g, i) => {
          const type = ticketTypes.find((t) => t.id === g.ticketTypeId)!;
          return (
            <fieldset key={i} className="flex flex-col gap-3 rounded-30 border border-border-weaker p-4">
              <legend className="px-1 text-40 font-semibold">
                Ticket {i + 1}: {type.name}
              </legend>
              <FormField id={`guest-${i}-name`} label="Guest's name" required>
                {(f) => <Input {...f} value={g.name} onChange={(e) => setGuest(i, { name: e.target.value })} />}
              </FormField>
              {i > 0 && (
                <FormField id={`guest-${i}-email`} label="Guest's email" optional help="So they hear from us too.">
                  {(f) => <Input {...f} type="email" value={g.email} onChange={(e) => setGuest(i, { email: e.target.value })} />}
                </FormField>
              )}
              {questions.map((q) => (
                <FormField key={q.id} id={`guest-${i}-q-${q.id}`} label={q.label} required={q.required} optional={!q.required}>
                  {(f) =>
                    q.kind === "choice" ? (
                      <Select {...f} value={g.answers[q.id] ?? ""} onChange={(e) => setGuest(i, { answers: { ...g.answers, [q.id]: e.target.value } })}>
                        <option value="">Choose one</option>
                        {q.choices.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </Select>
                    ) : (
                      <Input {...f} value={g.answers[q.id] ?? ""} maxLength={500} onChange={(e) => setGuest(i, { answers: { ...g.answers, [q.id]: e.target.value } })} />
                    )
                  }
                </FormField>
              ))}
            </fieldset>
          );
        })}

        {askDonation && (
          <FormField id="donation" label={`Add a gift to ${orgName}`} optional>
            {(f) => <Input {...f} inputMode="decimal" insertBefore="$" value={donation} onChange={(e) => setDonation(e.target.value)} />}
          </FormField>
        )}
        {before > 0 && <Checkbox label={`Add ${usd(grossUpForFee(before) - before)} to cover the card fee`} help="So all of it reaches us." checked={cover} onChange={(e) => setCover(e.target.checked)} />}

        {walkCampaign && (
          <Checkbox label="I'll raise money too" help="After you pay, make your own fundraising page for friends and family to give to." checked={makePage} onChange={(e) => setMakePage(e.target.checked)} />
        )}
        <div className="rounded-30 bg-background-weak p-3 text-30" aria-live="polite">
          <p className="text-40 font-semibold">Total {usd(total)}</p>
          {before > 0 && <p className="text-text-weak">Of this, {usd(Math.max(0, total - fmvCents))} is a tax-deductible gift.</p>}
        </div>
        {before > 0 && bot.element}
        {error && (
          <Alert variant="error">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}
        <Button type="submit" fullWidth loading={pending} disabled={!wanted.length}>
          {total > 0 ? `Continue to payment, ${usd(total)}` : "Get my tickets"}
        </Button>
      </form>
    </Card>
  );
}
