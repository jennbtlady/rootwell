"use client";

import { useMemo, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import type { Auction, AuctionItem, AuctionTotals, Pledge } from "@maple/core/services";
import { api, errorMessage } from "@/lib/api";
import { formatMoney } from "@/lib/format";
import { Alert, AlertDescription, Badge, Button, Card, FormField, Heading, Input, useToast } from "@/components/ui";
import { cn } from "@/lib/cn";

/**
 * The recorder's screen on auction night (docs/fundraising/live-auction.md), for a tablet. One
 * item at a time, large: type the winning bidder number and amount, check the name that
 * appears, save, and the next item comes up. Fund-a-need below: type each paddle's number.
 */
export function Recorder({
  orgId,
  auction,
  items,
  bidders,
  pledges,
  totals,
}: {
  orgId: string;
  auction: Auction;
  items: AuctionItem[];
  bidders: { number: number; name: string }[];
  pledges: Pledge[];
  totals: AuctionTotals;
}) {
  const router = useRouter();
  const toast = useToast();
  const byNumber = useMemo(() => new Map(bidders.map((b) => [b.number, b.name])), [bidders]);
  const firstOpen = items.find((i) => i.winningBidderId == null && !i.skipped)?.id ?? items[0]?.id ?? null;
  const [currentId, setCurrentId] = useState<string | null>(firstOpen);
  const current = items.find((i) => i.id === currentId) ?? null;
  const [number, setNumber] = useState("");
  const [amount, setAmount] = useState("");
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState("");
  const numberRef = useRef<HTMLInputElement>(null);
  const locked = auction.status === "checked_out";
  const who = number ? byNumber.get(Number(number)) : undefined;

  function goTo(id: string | null) {
    setCurrentId(id);
    setNumber("");
    setAmount("");
    setTimeout(() => numberRef.current?.focus(), 0);
  }

  function nextAfter(id: string): string | null {
    const i = items.findIndex((x) => x.id === id);
    return items.slice(i + 1).find((x) => x.winningBidderId == null && !x.skipped)?.id ?? null;
  }

  async function record(body: { bidderNumber?: number | null; amount?: string | null; skipped?: boolean }, label: string) {
    if (!current) return;
    setBusy(true);
    const res = await api().api.v1.orgs[":orgId"].auctions[":auctionId"].items[":id"].result.$post({ param: { orgId, auctionId: auction.id, id: current.id }, json: body });
    setBusy(false);
    if (!res.ok) return toast({ type: "error", title: "Not saved", description: await errorMessage(res) });
    setSaid(label);
    const next = nextAfter(current.id);
    router.refresh();
    goTo(next);
  }

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!who) return toast({ type: "error", title: "Check the number", description: "There is no bidder with that number." });
    const amt = amount.replace(/[$,\s]/g, "");
    if (!(Number(amt) > 0)) return toast({ type: "error", title: "Type the amount", description: "Type the winning amount." });
    await record({ bidderNumber: Number(number), amount: amt }, `${current!.name}: bidder ${number}, ${who}, ${formatMoney(amt)}. Saved.`);
  }

  return (
    <div className="flex flex-col gap-4">
      <p className="text-30" aria-live="polite">
        <span className="font-semibold">Tonight: {formatMoney(totals.total)}</span>
        <span className="text-text-weak">
          {" "}
          ({totals.itemsSold} items, {formatMoney(totals.itemsTotal)}; fund-a-need {formatMoney(totals.pledgesTotal)}). {totals.itemsLeft} items left.
        </span>
      </p>
      <p className="sr-only" aria-live="assertive">
        {said}
      </p>
      {auction.status !== "open" && !locked && (
        <Alert variant="warning">
          <AlertDescription>Bidding is not open yet. You can still record results; open bidding on the Auction tab when the auctioneer starts.</AlertDescription>
        </Alert>
      )}
      {locked && (
        <Alert>
          <AlertDescription>This auction is checked out. Its results are final.</AlertDescription>
        </Alert>
      )}

      {current ? (
        <Card className="flex flex-col gap-4">
          <div>
            <p className="text-30 text-text-weak">
              Item {items.findIndex((i) => i.id === current.id) + 1} of {items.length}
              {current.lotNumber ? `, lot ${current.lotNumber}` : ""}
            </p>
            <Heading variant="heading20" as="h2" noMargin>
              {current.name}
            </Heading>
            <p className="text-30 text-text-weak">
              Value {formatMoney(current.fairMarketValue)}
              {current.openingBid ? `. Opening bid ${formatMoney(current.openingBid)}` : ""}
              {current.donatedBy ? `. Donated by ${current.donatedBy}` : ""}
            </p>
            {current.winningNumber != null && (
              <p className="mt-1 text-40">
                Recorded: bidder {current.winningNumber}, {current.winningName}, {formatMoney(current.winningAmount)}
              </p>
            )}
          </div>
          <form onSubmit={save} className="flex flex-col gap-4" noValidate>
            <fieldset disabled={locked || busy} className="grid gap-4 sm:grid-cols-2">
              <FormField id="rec-number" label="Winning bidder number" required>
                {(f) => <Input {...f} ref={numberRef} inputMode="numeric" autoComplete="off" className="text-60 font-semibold" value={number} onChange={(e) => setNumber(e.target.value.replace(/\D/g, ""))} />}
              </FormField>
              <FormField id="rec-amount" label="Winning amount" required>
                {(f) => <Input {...f} inputMode="decimal" insertBefore="$" autoComplete="off" className="text-60 font-semibold" value={amount} onChange={(e) => setAmount(e.target.value)} />}
              </FormField>
            </fieldset>
            <p className={cn("min-h-8 text-50 font-semibold", number && !who && "text-text-error")} aria-live="polite">
              {number ? (who ? `${number}: ${who}` : `No bidder ${number}`) : ""}
            </p>
            <div className="flex flex-wrap gap-2">
              <Button type="submit" size="default" loading={busy} disabled={locked || !number || !amount}>
                Save and next
              </Button>
              <Button type="button" variant="secondary" disabled={locked || busy} onClick={() => record({ skipped: true }, `${current.name} skipped.`)}>
                Skip
              </Button>
              {current.winningNumber != null && (
                <Button type="button" variant="destructive_secondary" disabled={locked || busy} onClick={() => record({ bidderNumber: null }, `${current.name} cleared.`)}>
                  Clear result
                </Button>
              )}
            </div>
          </form>
        </Card>
      ) : (
        <Alert>
          <AlertDescription>{items.length ? "Every item has a result. Choose one below to change it." : "No items yet. Add them on the Auction tab."}</AlertDescription>
        </Alert>
      )}

      {items.length > 0 && (
        <details className="rounded-30 border border-border-weaker bg-background-body p-3">
          <summary className="cursor-pointer text-30 font-semibold">All items</summary>
          <ol className="mt-2 flex flex-col gap-1">
            {items.map((it, i) => (
              <li key={it.id}>
                <button type="button" onClick={() => goTo(it.id)} className={cn("w-full rounded-20 px-2 py-1 text-left text-30 outline-none hover:bg-background focus-visible:shadow-focus", it.id === currentId && "bg-background-primary-weakest")}>
                  {i + 1}. {it.name}{" "}
                  {it.winningNumber != null ? (
                    <Badge variant="success">
                      {it.winningNumber}, {formatMoney(it.winningAmount)}
                    </Badge>
                  ) : it.skipped ? (
                    <Badge>Skipped</Badge>
                  ) : null}
                </button>
              </li>
            ))}
          </ol>
        </details>
      )}

      <FundANeed orgId={orgId} auctionId={auction.id} byNumber={byNumber} pledges={pledges} locked={locked} />
    </div>
  );
}

function FundANeed({ orgId, auctionId, byNumber, pledges, locked }: { orgId: string; auctionId: string; byNumber: Map<number, string>; pledges: Pledge[]; locked: boolean }) {
  const router = useRouter();
  const toast = useToast();
  const [level, setLevel] = useState("");
  const [label, setLabel] = useState("");
  const [number, setNumber] = useState("");
  const [busy, setBusy] = useState(false);
  const who = number ? byNumber.get(Number(number)) : undefined;

  async function add(e: FormEvent) {
    e.preventDefault();
    const amt = level.replace(/[$,\s]/g, "");
    if (!(Number(amt) > 0)) return toast({ type: "error", title: "Type the level", description: "Type the amount the auctioneer called." });
    if (!who) return toast({ type: "error", title: "Check the number", description: "There is no bidder with that number." });
    setBusy(true);
    const res = await api().api.v1.orgs[":orgId"].auctions[":auctionId"].pledges.$post({ param: { orgId, auctionId }, json: { bidderNumber: Number(number), amount: amt, levelLabel: label || null } });
    setBusy(false);
    if (!res.ok) return toast({ type: "error", title: "Not saved", description: await errorMessage(res) });
    toast({ type: "success", title: `${number}: ${who}, ${formatMoney(amt)}` });
    setNumber("");
    router.refresh();
  }

  async function undo(p: Pledge) {
    const res = await api().api.v1.orgs[":orgId"]["auction-pledges"][":id"].$delete({ param: { orgId, id: p.id } });
    if (!res.ok) return toast({ type: "error", title: "Not removed", description: await errorMessage(res) });
    router.refresh();
  }

  return (
    <Card className="flex flex-col gap-4">
      <Heading variant="heading40" as="h2" noMargin>
        Fund-a-need
      </Heading>
      <p className="text-30 text-text-weak">Set the level the auctioneer calls, then type each paddle&rsquo;s number as it goes up.</p>
      <form onSubmit={add} className="flex flex-col gap-3" noValidate>
        <fieldset disabled={locked || busy} className="grid gap-3 sm:grid-cols-3">
          <FormField id="fan-level" label="Level" required>
            {(f) => <Input {...f} inputMode="decimal" insertBefore="$" value={level} onChange={(e) => setLevel(e.target.value)} />}
          </FormField>
          <FormField id="fan-label" label="What it pays for" optional>
            {(f) => <Input {...f} maxLength={120} value={label} onChange={(e) => setLabel(e.target.value)} />}
          </FormField>
          <FormField id="fan-number" label="Paddle number" required>
            {(f) => <Input {...f} inputMode="numeric" autoComplete="off" className="text-50 font-semibold" value={number} onChange={(e) => setNumber(e.target.value.replace(/\D/g, ""))} />}
          </FormField>
        </fieldset>
        <p className={cn("min-h-6 text-40 font-semibold", number && !who && "text-text-error")} aria-live="polite">
          {number ? (who ? `${number}: ${who}` : `No bidder ${number}`) : ""}
        </p>
        <div>
          <Button type="submit" loading={busy} disabled={locked || !number || !level}>
            Add paddle
          </Button>
        </div>
      </form>
      {pledges.length > 0 && (
        <ul className="flex flex-col gap-1">
          {pledges.slice(0, 15).map((p) => (
            <li key={p.id} className="flex items-center justify-between gap-2 border-b border-border-weaker pb-1 text-30">
              <span>
                {p.bidderNumber}: {p.bidderName}, {formatMoney(p.amount)}
                {p.levelLabel ? <span className="text-text-weak">, {p.levelLabel}</span> : null}
              </span>
              {!locked && (
                <Button size="small" variant="secondary" onClick={() => undo(p)} aria-label={`Undo ${formatMoney(p.amount)} from bidder ${p.bidderNumber}`}>
                  Undo
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
