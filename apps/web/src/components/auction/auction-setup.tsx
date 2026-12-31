"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import type { Auction, AuctionItem, AuctionTotals, Bidder } from "@maple/core/services";
import { api, errorMessage } from "@/lib/api";
import { formatMoney } from "@/lib/format";
import { Alert, AlertDescription, Badge, Button, Card, Checkbox, EmptyState, FormField, Heading, Input, Radio, RadioGroup, Table, TBody, TD, TH, THead, TR, Textarea, useConfirm, useToast } from "@/components/ui";

const STATUS: Record<Auction["status"], string> = { setup: "Getting ready", open: "Bidding is open", closed: "Bidding is closed", checked_out: "Checked out" };

/**
 * The live auction's setup (docs/fundraising/live-auction.md): the three settings, opening and
 * closing bidding, bidder numbers, and the item list in the order the auctioneer calls it.
 */
export function AuctionSetup({
  orgId,
  eventId,
  auction,
  bidders,
  items,
  totals,
  canManage,
}: {
  orgId: string;
  eventId: string;
  auction: Auction | null;
  bidders: Bidder[];
  items: AuctionItem[];
  totals: AuctionTotals | null;
  canManage: boolean;
}) {
  const router = useRouter();
  const toast = useToast();
  const [pending, setPending] = useState<string | null>(null);

  async function create() {
    setPending("create");
    const res = await api().api.v1.orgs[":orgId"].events[":eventId"].auction.$post({ param: { orgId, eventId } });
    setPending(null);
    if (!res.ok) return toast({ type: "error", title: "Not added", description: await errorMessage(res) });
    router.refresh();
  }

  if (!auction) {
    return (
      <EmptyState title="No auction at this event" action={canManage ? <Button loading={pending === "create"} onClick={create}>Add a live auction</Button> : undefined}>
        A live auction: guests get bidder numbers, an auctioneer calls the items, and a recorder types each winner on a tablet.
      </EmptyState>
    );
  }

  async function setStatus(status: "setup" | "open" | "closed") {
    const res = await api().api.v1.orgs[":orgId"].auctions[":auctionId"].status.$put({ param: { orgId, auctionId: auction!.id }, json: { status } });
    if (!res.ok) return toast({ type: "error", title: "Not changed", description: await errorMessage(res) });
    router.refresh();
  }

  return (
    <div className="flex flex-col gap-4">
      <Card className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-40 font-semibold">{STATUS[auction.status]}</p>
          {totals && (
            <p className="text-30 text-text-weak">
              {totals.bidders} bidders. {totals.itemsSold} of {items.length} items sold, {formatMoney(totals.itemsTotal)}. Fund-a-need {formatMoney(totals.pledgesTotal)}. Total {formatMoney(totals.total)}.
            </p>
          )}
        </div>
        {auction.status !== "checked_out" && (
          <div className="flex gap-2">
            {auction.status !== "open" && <Button onClick={() => setStatus("open")}>Open bidding</Button>}
            {auction.status === "open" && (
              <Button variant="secondary" onClick={() => setStatus("closed")}>
                Close bidding
              </Button>
            )}
          </div>
        )}
      </Card>
      <SettingsCard orgId={orgId} auction={auction} canManage={canManage} />
      <BiddersCard orgId={orgId} auction={auction} bidders={bidders} />
      <ItemsCard orgId={orgId} auction={auction} items={items} canManage={canManage} />
    </div>
  );
}

function SettingsCard({ orgId, auction, canManage }: { orgId: string; auction: Auction; canManage: boolean }) {
  const router = useRouter();
  const toast = useToast();
  const [payMode, setPayMode] = useState(auction.payMode);
  const [numberMode, setNumberMode] = useState(auction.numberMode);
  const [cardRequired, setCardRequired] = useState(auction.cardRequired);
  const [nextNumber, setNextNumber] = useState(String(auction.nextNumber));
  const [pending, setPending] = useState(false);

  async function save(e: FormEvent) {
    e.preventDefault();
    setPending(true);
    const res = await api().api.v1.orgs[":orgId"].auctions[":auctionId"].settings.$put({
      param: { orgId, auctionId: auction.id },
      json: { payMode, numberMode, cardRequired, nextNumber: Number(nextNumber) || undefined },
    });
    setPending(false);
    if (!res.ok) return toast({ type: "error", title: "Not saved", description: await errorMessage(res) });
    toast({ type: "success", title: "Saved" });
    router.refresh();
  }

  return (
    <Card>
      <form onSubmit={save} className="flex flex-col gap-4" noValidate>
        <Heading variant="heading40" as="h2" noMargin>
          Settings
        </Heading>
        {!canManage && (
          <Alert>
            <AlertDescription>Only owners and admins can change these.</AlertDescription>
          </Alert>
        )}
        <fieldset disabled={!canManage || auction.status === "checked_out"} className="flex flex-col gap-4">
          <RadioGroup legend="How winners pay">
            <Radio name="pay" label="Charge the card on file" help="Staff press one button after the auction. Winners with no card get a pay link." checked={payMode === "card_on_file"} onChange={() => setPayMode("card_on_file")} />
            <Radio name="pay" label="Each winner confirms and pays" help="Winners get a link to check their total and pay on their phone." checked={payMode === "winner_confirms"} onChange={() => setPayMode("winner_confirms")} />
            <Radio name="pay" label="Pay at the desk" help="Winners pay staff before they leave." checked={payMode === "desk"} onChange={() => setPayMode("desk")} />
          </RadioGroup>
          <RadioGroup legend="Bidder numbers">
            <Radio name="numbers" label="Given out in order" help="Staff can change any number." checked={numberMode === "sequence"} onChange={() => setNumberMode("sequence")} />
            <Radio name="numbers" label="Typed by staff" help="To match pre-printed paddles." checked={numberMode === "manual"} onChange={() => setNumberMode("manual")} />
          </RadioGroup>
          {numberMode === "sequence" && (
            <FormField id="next-number" label="Next number" help="Numbers start here.">
              {(f) => <Input {...f} inputMode="numeric" className="w-32" value={nextNumber} onChange={(e) => setNextNumber(e.target.value.replace(/\D/g, ""))} />}
            </FormField>
          )}
          <Checkbox label="A card is required to bid" help="When off, bidders without a card pay by link or at the desk." checked={cardRequired} onChange={(e) => setCardRequired(e.target.checked)} />
          <div>
            <Button type="submit" loading={pending}>
              Save settings
            </Button>
          </div>
        </fieldset>
      </form>
    </Card>
  );
}

function BiddersCard({ orgId, auction, bidders }: { orgId: string; auction: Auction; bidders: Bidder[] }) {
  const router = useRouter();
  const toast = useToast();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [number, setNumber] = useState("");
  const [pending, setPending] = useState<string | null>(null);

  async function numberAll() {
    setPending("all");
    const res = await api().api.v1.orgs[":orgId"].auctions[":auctionId"].bidders["number-all"].$post({ param: { orgId, auctionId: auction.id } });
    setPending(null);
    if (!res.ok) return toast({ type: "error", title: "Not done", description: await errorMessage(res) });
    const { added } = (await res.json()) as { added: number };
    toast({ type: "success", title: added === 1 ? "1 guest has a number" : `${added} guests have numbers` });
    router.refresh();
  }

  async function add(e: FormEvent) {
    e.preventDefault();
    setPending("add");
    const res = await api().api.v1.orgs[":orgId"].auctions[":auctionId"].bidders.$post({
      param: { orgId, auctionId: auction.id },
      json: { name, email: email || null, number: number ? Number(number) : null },
    });
    setPending(null);
    if (!res.ok) return toast({ type: "error", title: "Not added", description: await errorMessage(res) });
    const made = (await res.json()) as { number: number };
    toast({ type: "success", title: `${name} is bidder ${made.number}` });
    setName("");
    setEmail("");
    setNumber("");
    router.refresh();
  }

  return (
    <Card className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Heading variant="heading40" as="h2" noMargin>
          Bidders
        </Heading>
        {auction.numberMode === "sequence" && (
          <Button size="small" variant="secondary" loading={pending === "all"} onClick={numberAll}>
            Give every guest a number
          </Button>
        )}
      </div>
      <form onSubmit={add} className="flex flex-wrap items-end gap-3" noValidate>
        <FormField id="bidder-name" label="Name" required className="min-w-40 grow">
          {(f) => <Input {...f} value={name} onChange={(e) => setName(e.target.value)} />}
        </FormField>
        <FormField id="bidder-email" label="Email" optional className="min-w-40 grow">
          {(f) => <Input {...f} type="email" value={email} onChange={(e) => setEmail(e.target.value)} />}
        </FormField>
        <FormField id="bidder-number" label="Number" required={auction.numberMode === "manual"} optional={auction.numberMode === "sequence"} className="w-28">
          {(f) => <Input {...f} inputMode="numeric" value={number} onChange={(e) => setNumber(e.target.value.replace(/\D/g, ""))} />}
        </FormField>
        <Button type="submit" loading={pending === "add"} disabled={!name.trim() || (auction.numberMode === "manual" && !number)}>
          Add bidder
        </Button>
      </form>
      {bidders.length === 0 ? (
        <p className="text-30 text-text-weak">No bidders yet. Give the event&rsquo;s guests numbers, or add people here.</p>
      ) : (
        <Table label="Bidders">
          <THead>
            <TR>
              <TH>Number</TH>
              <TH>Name</TH>
              <TH>Card</TH>
              <TH align="right">Items won</TH>
              <TH align="right">Total</TH>
            </TR>
          </THead>
          <TBody>
            {bidders.map((b) => (
              <TR key={b.id}>
                <TD className="font-semibold">{b.number}</TD>
                <TD>
                  {b.name}
                  {b.email && <span className="block text-20 text-text-weak">{b.email}</span>}
                </TD>
                <TD>{b.cardLabel ?? <span className="text-text-weak">None</span>}</TD>
                <TD align="right">{b.itemsWon}</TD>
                <TD align="right">{formatMoney(b.total)}</TD>
              </TR>
            ))}
          </TBody>
        </Table>
      )}
    </Card>
  );
}

type ItemDraft = { id: string | null; lotNumber: string; name: string; description: string; donatedBy: string; fairMarketValue: string; openingBid: string };
const blankItem: ItemDraft = { id: null, lotNumber: "", name: "", description: "", donatedBy: "", fairMarketValue: "", openingBid: "" };

function ItemsCard({ orgId, auction, items, canManage }: { orgId: string; auction: Auction; items: AuctionItem[]; canManage: boolean }) {
  const router = useRouter();
  const toast = useToast();
  const confirm = useConfirm();
  const [draft, setDraft] = useState<ItemDraft | null>(null);
  const [pending, setPending] = useState(false);

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!draft) return;
    setPending(true);
    const json = {
      lotNumber: draft.lotNumber || null, name: draft.name, description: draft.description || null, donatedBy: draft.donatedBy || null,
      fairMarketValue: draft.fairMarketValue.replace(/[$,]/g, "") || "0", openingBid: draft.openingBid.replace(/[$,]/g, "") || null,
    };
    const res = draft.id
      ? await api().api.v1.orgs[":orgId"].auctions[":auctionId"].items[":id"].$put({ param: { orgId, auctionId: auction.id, id: draft.id }, json })
      : await api().api.v1.orgs[":orgId"].auctions[":auctionId"].items.$post({ param: { orgId, auctionId: auction.id }, json });
    setPending(false);
    if (!res.ok) return toast({ type: "error", title: "Not saved", description: await errorMessage(res) });
    setDraft(null);
    router.refresh();
  }

  async function move(i: number, by: -1 | 1) {
    const ids = items.map((x) => x.id);
    const j = i + by;
    if (j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j]!, ids[i]!];
    const res = await api().api.v1.orgs[":orgId"].auctions[":auctionId"].items.order.$put({ param: { orgId, auctionId: auction.id }, json: { itemIds: ids } });
    if (!res.ok) return toast({ type: "error", title: "Not moved", description: await errorMessage(res) });
    router.refresh();
  }

  async function remove(it: AuctionItem) {
    if (!(await confirm({ title: `Delete "${it.name}"?`, confirmLabel: "Delete", destructive: true }))) return;
    const res = await api().api.v1.orgs[":orgId"].auctions[":auctionId"].items[":id"].$delete({ param: { orgId, auctionId: auction.id, id: it.id } });
    if (!res.ok) return toast({ type: "error", title: "Not deleted", description: await errorMessage(res) });
    router.refresh();
  }

  return (
    <Card className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Heading variant="heading40" as="h2" noMargin>
          Items, in the order they are called
        </Heading>
        {!draft && (
          <Button size="small" onClick={() => setDraft(blankItem)}>
            Add an item
          </Button>
        )}
      </div>
      {draft && (
        <form onSubmit={save} className="flex flex-col gap-3 rounded-30 border border-border-weaker p-4" noValidate>
          <div className="grid gap-3 sm:grid-cols-[8rem_1fr]">
            <FormField id="it-lot" label="Lot number" optional>
              {(f) => <Input {...f} maxLength={20} value={draft.lotNumber} onChange={(e) => setDraft({ ...draft, lotNumber: e.target.value })} />}
            </FormField>
            <FormField id="it-name" label="Item" required>
              {(f) => <Input {...f} maxLength={160} value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />}
            </FormField>
          </div>
          <FormField id="it-desc" label="About it" optional>
            {(f) => <Textarea {...f} rows={2} maxLength={2000} value={draft.description} onChange={(e) => setDraft({ ...draft, description: e.target.value })} />}
          </FormField>
          <div className="grid gap-3 sm:grid-cols-3">
            <FormField id="it-donor" label="Donated by" optional>
              {(f) => <Input {...f} maxLength={160} value={draft.donatedBy} onChange={(e) => setDraft({ ...draft, donatedBy: e.target.value })} />}
            </FormField>
            <FormField id="it-fmv" label="Value" required help="Its fair market value, for receipts.">
              {(f) => <Input {...f} inputMode="decimal" insertBefore="$" value={draft.fairMarketValue} onChange={(e) => setDraft({ ...draft, fairMarketValue: e.target.value })} />}
            </FormField>
            <FormField id="it-open" label="Opening bid" optional>
              {(f) => <Input {...f} inputMode="decimal" insertBefore="$" value={draft.openingBid} onChange={(e) => setDraft({ ...draft, openingBid: e.target.value })} />}
            </FormField>
          </div>
          <div className="flex gap-2">
            <Button type="submit" loading={pending} disabled={!draft.name.trim()}>
              Save item
            </Button>
            <Button type="button" variant="secondary" onClick={() => setDraft(null)}>
              Cancel
            </Button>
          </div>
        </form>
      )}
      {items.length === 0 ? (
        <p className="text-30 text-text-weak">No items yet.</p>
      ) : (
        <ol className="flex flex-col gap-2">
          {items.map((it, i) => (
            <li key={it.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-border-weaker pb-2">
              <span className="text-30">
                <span className="text-text-weak">{i + 1}. </span>
                {it.lotNumber && <span className="text-text-weak">Lot {it.lotNumber}: </span>}
                <span className="font-semibold">{it.name}</span>
                <span className="text-text-weak">, value {formatMoney(it.fairMarketValue)}</span>
                {it.winningNumber != null && (
                  <Badge className="ml-2" variant="success">
                    Won by {it.winningNumber} for {formatMoney(it.winningAmount)}
                  </Badge>
                )}
                {it.skipped && <Badge className="ml-2">Skipped</Badge>}
              </span>
              <span className="flex gap-1">
                <Button size="small" variant="secondary" disabled={i === 0} onClick={() => move(i, -1)} aria-label={`Up: move ${it.name} earlier`}>
                  Up
                </Button>
                <Button size="small" variant="secondary" disabled={i === items.length - 1} onClick={() => move(i, 1)} aria-label={`Down: move ${it.name} later`}>
                  Down
                </Button>
                <Button
                  size="small"
                  variant="secondary"
                  aria-label={`Edit ${it.name}`}
                  onClick={() => setDraft({ id: it.id, lotNumber: it.lotNumber ?? "", name: it.name, description: it.description ?? "", donatedBy: it.donatedBy ?? "", fairMarketValue: it.fairMarketValue, openingBid: it.openingBid ?? "" })}
                >
                  Edit
                </Button>
                {canManage && it.winningNumber == null && (
                  <Button size="small" variant="destructive_secondary" aria-label={`Delete ${it.name}`} onClick={() => remove(it)}>
                    Delete
                  </Button>
                )}
              </span>
            </li>
          ))}
        </ol>
      )}
    </Card>
  );
}
