"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import type { TicketTypeRow } from "@maple/core/services";
import { api, errorMessage } from "@/lib/api";
import { formatMoney } from "@/lib/format";
import { Badge, Button, Card, Checkbox, EmptyState, FormField, Heading, Input, useConfirm, useToast } from "@/components/ui";

type Draft = { id: string | null; name: string; description: string; price: string; fairMarketValue: string; quantity: string; salesStart: string; salesEnd: string; active: boolean };
const blank: Draft = { id: null, name: "", description: "", price: "", fairMarketValue: "0", quantity: "", salesStart: "", salesEnd: "", active: true };

/**
 * An event's tickets: name, price, how many, and the fair market value of what a guest
 * receives (a meal, a T-shirt), so receipts show the deductible part.
 */
export function TicketTypesEditor({ orgId, eventId, tickets, canEdit }: { orgId: string; eventId: string; tickets: TicketTypeRow[]; canEdit: boolean }) {
  const router = useRouter();
  const toast = useToast();
  const confirm = useConfirm();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, setPending] = useState(false);

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!draft) return;
    setPending(true);
    setErrors({});
    const json = {
      name: draft.name, description: draft.description || null, price: draft.price.replace(/[$,]/g, "") || "0", fairMarketValue: draft.fairMarketValue.replace(/[$,]/g, "") || "0",
      quantity: draft.quantity ? Number(draft.quantity) : null, salesStart: draft.salesStart || null, salesEnd: draft.salesEnd || null, active: draft.active, sortOrder: draft.id ? tickets.findIndex((t) => t.id === draft.id) : tickets.length,
    };
    const res = draft.id
      ? await api().api.v1.orgs[":orgId"].events[":id"].tickets[":subId"].$put({ param: { orgId, id: eventId, subId: draft.id }, json })
      : await api().api.v1.orgs[":orgId"].events[":id"].tickets.$post({ param: { orgId, id: eventId }, json });
    setPending(false);
    if (!res.ok) {
      const body = (await res.clone().json().catch(() => null)) as { issues?: { path: string; message: string }[] } | null;
      if (body?.issues?.length) return setErrors(Object.fromEntries(body.issues.map((i) => [i.path, i.message])));
      return toast({ type: "error", title: "Not saved", description: await errorMessage(res) });
    }
    setDraft(null);
    router.refresh();
  }

  async function remove(t: TicketTypeRow) {
    if (!(await confirm({ title: `Delete "${t.name}"?`, confirmLabel: "Delete", destructive: true }))) return;
    const res = await api().api.v1.orgs[":orgId"].events[":id"].tickets[":subId"].$delete({ param: { orgId, id: eventId, subId: t.id } });
    if (!res.ok) return toast({ type: "error", title: "Not deleted", description: await errorMessage(res) });
    router.refresh();
  }

  return (
    <Card className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Heading variant="heading40" as="h2" noMargin>
          Tickets
        </Heading>
        {canEdit && !draft && (
          <Button size="small" onClick={() => setDraft(blank)}>
            Add a ticket
          </Button>
        )}
      </div>
      {draft && (
        <form onSubmit={save} className="flex flex-col gap-3 rounded-30 border border-border-weaker p-4" noValidate>
          <FormField id="tt-name" label="Ticket name" required error={errors.name} help={`For example, "Walker" or "Brunch seat".`}>
            {(f) => <Input {...f} maxLength={80} value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />}
          </FormField>
          <FormField id="tt-desc" label="A short note" optional>
            {(f) => <Input {...f} maxLength={500} value={draft.description} onChange={(e) => setDraft({ ...draft, description: e.target.value })} />}
          </FormField>
          <div className="grid gap-3 sm:grid-cols-3">
            <FormField id="tt-price" label="Price" required error={errors.price} help="0 for free.">
              {(f) => <Input {...f} inputMode="decimal" insertBefore="$" value={draft.price} onChange={(e) => setDraft({ ...draft, price: e.target.value })} />}
            </FormField>
            <FormField id="tt-fmv" label="Value received" error={errors.fairMarketValue} help="What a guest gets, like a $30 meal. The rest is deductible.">
              {(f) => <Input {...f} inputMode="decimal" insertBefore="$" value={draft.fairMarketValue} onChange={(e) => setDraft({ ...draft, fairMarketValue: e.target.value })} />}
            </FormField>
            <FormField id="tt-qty" label="How many" optional help="Leave empty for no limit.">
              {(f) => <Input {...f} inputMode="numeric" value={draft.quantity} onChange={(e) => setDraft({ ...draft, quantity: e.target.value.replace(/\D/g, "") })} />}
            </FormField>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <FormField id="tt-start" label="On sale from" optional error={errors.salesStart} help="Leave empty to sell right away.">
              {(f) => <Input {...f} type="datetime-local" value={draft.salesStart} onChange={(e) => setDraft({ ...draft, salesStart: e.target.value })} />}
            </FormField>
            <FormField id="tt-end" label="On sale until" optional error={errors.salesEnd} help="Leave empty to sell until you turn it off.">
              {(f) => <Input {...f} type="datetime-local" value={draft.salesEnd} onChange={(e) => setDraft({ ...draft, salesEnd: e.target.value })} />}
            </FormField>
          </div>
          <Checkbox label="On sale" checked={draft.active} onChange={(e) => setDraft({ ...draft, active: e.target.checked })} />
          <div className="flex gap-2">
            <Button type="submit" loading={pending} disabled={!draft.name.trim() || draft.price === ""}>
              Save ticket
            </Button>
            <Button type="button" variant="secondary" onClick={() => setDraft(null)}>
              Cancel
            </Button>
          </div>
        </form>
      )}
      {tickets.length === 0 ? (
        <EmptyState title="No tickets yet">{canEdit ? "Add at least one ticket before putting the event on the web." : "An owner or admin can add tickets."}</EmptyState>
      ) : (
        <ul className="flex flex-col gap-2">
          {tickets.map((t) => (
            <li key={t.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-border-weaker pb-2">
              <span className="text-30">
                <span className="font-semibold">{t.name}</span> {Number(t.price) === 0 ? "Free" : formatMoney(t.price)}
                {Number(t.fairMarketValue) > 0 && <span className="text-text-weak">, {formatMoney(t.fairMarketValue)} value received</span>}
                <span className="text-text-weak">. {t.sold} sold{t.quantity != null ? ` of ${t.quantity}` : ""}.</span>
                {!t.active && <Badge className="ml-2">Not on sale</Badge>}
              </span>
              {canEdit && (
                <span className="flex gap-2">
                  <Button size="small" variant="secondary" aria-label={`Edit ${t.name}`} onClick={() => setDraft({ id: t.id, name: t.name, description: t.description ?? "", price: t.price, fairMarketValue: t.fairMarketValue, quantity: t.quantity != null ? String(t.quantity) : "", salesStart: t.salesStart ?? "", salesEnd: t.salesEnd ?? "", active: t.active })}>
                    Edit
                  </Button>
                  {t.sold === 0 && (
                    <Button size="small" variant="destructive_secondary" aria-label={`Delete ${t.name}`} onClick={() => remove(t)}>
                      Delete
                    </Button>
                  )}
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
