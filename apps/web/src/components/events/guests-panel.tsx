"use client";

import { useEffect, useRef, useState } from "react";
import type { Guest } from "@maple/core/services";
import { accessToken, api, errorMessage } from "@/lib/api";
import { downloadWithAuth } from "@/lib/download";
import { Badge, Button, EmptyState, FormField, Input, useToast } from "@/components/ui";

type Row = Omit<Guest, "code">;

/**
 * The guest list (milestone 2): search by name or email, check people in or undo it, and
 * download everyone with their answers. `big` is the door version: larger buttons, for a
 * phone or tablet.
 */
export function GuestsPanel({ orgId, eventId, eventSlug, questions, initial, big = false }: { orgId: string; eventId: string; eventSlug: string; questions: { id: string; label: string }[]; initial: Row[]; big?: boolean }) {
  const toast = useToast();
  const [q, setQ] = useState("");
  const [rows, setRows] = useState<Row[]>(initial);
  const [busy, setBusy] = useState<string | null>(null);
  const first = useRef(true);

  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    const t = setTimeout(async () => {
      const res = await api().api.v1.orgs[":orgId"].events[":id"].guests.$get({ param: { orgId, id: eventId }, query: { q: q || undefined, format: "json" } });
      if (res.ok) setRows(((await res.json()) as { items: Row[] }).items);
    }, 250);
    return () => clearTimeout(t);
  }, [q, orgId, eventId]);

  async function toggle(g: Row) {
    setBusy(g.id);
    const res = await api().api.v1.orgs[":orgId"].events[":id"].checkin.$post({ param: { orgId, id: eventId }, json: { attendeeId: g.id, undo: !!g.checkedInAt } });
    setBusy(null);
    if (!res.ok) return toast({ type: "error", title: "Not changed", description: await errorMessage(res) });
    const updated = (await res.json()) as Row;
    setRows((rs) => rs.map((r) => (r.id === g.id ? updated : r)));
    if (!g.checkedInAt) toast({ type: "success", title: `${g.name} is checked in` });
  }

  async function download() {
    const r = await downloadWithAuth(`/api/v1/orgs/${orgId}/events/${eventId}/guests?format=csv`, await accessToken(), `guests-${eventSlug}.csv`);
    if (!r.ok) toast({ type: "error", title: "Not downloaded", description: r.reason ?? "Please try again." });
  }

  const inCount = rows.filter((r) => r.checkedInAt).length;
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-end gap-3">
        <FormField id="guest-search" label="Find a guest" className="grow">
          {(f) => <Input {...f} type="search" autoComplete="off" placeholder="Name or email" value={q} onChange={(e) => setQ(e.target.value)} />}
        </FormField>
        {!big && (
          <Button variant="secondary" onClick={download}>
            Download guest list
          </Button>
        )}
      </div>
      <p className="text-30 text-text-weak" aria-live="polite">
        {rows.length === 1 ? "1 guest" : `${rows.length} guests`}
        {q ? " found" : ""}, {inCount} checked in.
      </p>
      {rows.length === 0 ? (
        <EmptyState title={q ? "Nobody by that name" : "No guests yet"}>{q ? "Check the spelling, or search by email." : "Guests appear here as tickets are bought."}</EmptyState>
      ) : (
        <ul className="flex flex-col gap-2">
          {rows.map((g) => (
            <li key={g.id} className="flex flex-wrap items-center justify-between gap-3 rounded-30 border border-border-weaker bg-background-body p-3">
              <div className="min-w-0">
                <p className={big ? "text-50 font-semibold" : "text-40 font-semibold"}>{g.name}</p>
                <p className="text-30 text-text-weak">
                  {g.ticketType}
                  {g.buyerName !== g.name ? `, bought by ${g.buyerName}` : ""}
                </p>
                {questions.length > 0 && (
                  <p className="text-30">
                    {questions
                      .filter((qq) => g.answers[qq.id])
                      .map((qq) => `${qq.label}: ${g.answers[qq.id]}`)
                      .join(". ")}
                  </p>
                )}
              </div>
              <div className="flex items-center gap-2">
                {g.bidderNumber != null && (
                  <span className="rounded-30 border border-border px-2 py-0.5 text-40 font-semibold" aria-label={`Bidder number ${g.bidderNumber}`}>
                    #{g.bidderNumber}
                  </span>
                )}
                {g.checkedInAt && <Badge variant="success">Checked in</Badge>}
                <Button size={big ? "default" : "small"} variant={g.checkedInAt ? "secondary" : "primary"} loading={busy === g.id} onClick={() => toggle(g)} aria-label={g.checkedInAt ? `Undo check-in for ${g.name}` : `Check in ${g.name}`}>
                  {g.checkedInAt ? "Undo" : "Check in"}
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
