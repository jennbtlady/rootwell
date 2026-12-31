"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { RecruitedDonor, StaffPageRow, StaffTeamRow } from "@maple/core/services";
import { api, errorMessage } from "@/lib/api";
import { formatDate, formatMoney } from "@/lib/format";
import { anchorClass, Badge, Button, EmptyState, Heading, Table, TBody, TD, TH, THead, TR, useToast } from "@/components/ui";

const STATUS = { pending: ["Waiting for approval", "warning"], live: ["Live", "success"], hidden: ["Hidden", "neutral"] } as const;

/**
 * Who is raising money for a campaign: each supporter's page with its total and the donors it
 * brought in (new donors marked), and the teams. Staff approve, hide or put back pages.
 */
export function CampaignPeople({ orgId, pages, teams }: { orgId: string; pages: StaffPageRow[]; teams: StaffTeamRow[] }) {
  const router = useRouter();
  const toast = useToast();
  const [open, setOpen] = useState<string | null>(null);
  const [donors, setDonors] = useState<Record<string, RecruitedDonor[]>>({});
  const base = `/app/orgs/${orgId}`;

  async function setStatus(p: StaffPageRow, status: "live" | "hidden") {
    const res = await api().api.v1.orgs[":orgId"].peer.pages[":id"].$patch({ param: { orgId, id: p.id }, json: { status } });
    if (!res.ok) return toast({ type: "error", title: "Not changed", description: await errorMessage(res) });
    toast({ type: "success", title: status === "live" ? (p.status === "pending" ? "Approved" : "Back on the web") : "Hidden" });
    router.refresh();
  }

  async function toggleDonors(p: StaffPageRow) {
    if (open === p.id) return setOpen(null);
    setOpen(p.id);
    if (donors[p.id]) return;
    const res = await api().api.v1.orgs[":orgId"].peer.pages[":id"].donors.$get({ param: { orgId, id: p.id } });
    if (!res.ok) return;
    const items = ((await res.json()) as { items: RecruitedDonor[] }).items;
    setDonors((d) => ({ ...d, [p.id]: items }));
  }

  async function setTeamStatus(t: StaffTeamRow, status: "live" | "hidden") {
    const res = await api().api.v1.orgs[":orgId"].peer.teams[":id"].$patch({ param: { orgId, id: t.id }, json: { status } });
    if (!res.ok) return toast({ type: "error", title: "Not changed", description: await errorMessage(res) });
    router.refresh();
  }

  return (
    <>
      <section aria-labelledby="fundraisers" className="flex flex-col gap-2">
        <Heading variant="heading40" as="h2" id="fundraisers" noMargin>
          Fundraisers
        </Heading>
        {pages.length === 0 ? (
          <EmptyState title="No fundraising pages yet">Share the campaign&rsquo;s page and invite supporters to make their own.</EmptyState>
        ) : (
          <Table label="Fundraisers">
            <THead>
              <TR>
                <TH>Page</TH>
                <TH>Team</TH>
                <TH align="right">Raised</TH>
                <TH align="right">Donors</TH>
                <TH>Status</TH>
                <TH />
              </TR>
            </THead>
            <TBody>
              {pages.map((p) => (
                <FragmentRow key={p.id}>
                  <TR>
                    <TD>
                      <a href={`/f/${p.slug}`} target="_blank" rel="noopener" className={anchorClass + " font-medium"}>
                        {p.title}
                        <span className="sr-only"> (opens in a new tab)</span>
                      </a>
                      <span className="block text-20 text-text-weak">
                        by{" "}
                        <Link href={`${base}/constituents/${p.constituentId}`} className={anchorClass}>
                          {p.fundraiser}
                        </Link>
                      </span>
                    </TD>
                    <TD className="text-text-weak">{p.teamName ?? ""}</TD>
                    <TD align="right">{formatMoney(p.raised)}</TD>
                    <TD align="right">
                      <Button variant="link" size="small" onClick={() => toggleDonors(p)} aria-expanded={open === p.id} aria-label={`${p.donors} donors to ${p.title}, ${p.newDonors} new. Show them.`}>
                        {p.donors}
                        {p.newDonors > 0 ? ` (${p.newDonors} new)` : ""}
                      </Button>
                    </TD>
                    <TD>
                      <Badge variant={STATUS[p.status][1]}>{STATUS[p.status][0]}</Badge>
                    </TD>
                    <TD align="right">
                      {p.status === "pending" && (
                        <Button size="small" onClick={() => setStatus(p, "live")} aria-label={`Approve ${p.title}`}>
                          Approve
                        </Button>
                      )}
                      {p.status === "live" && (
                        <Button size="small" variant="secondary" onClick={() => setStatus(p, "hidden")} aria-label={`Hide ${p.title}`}>
                          Hide
                        </Button>
                      )}
                      {p.status === "hidden" && (
                        <Button size="small" variant="secondary" onClick={() => setStatus(p, "live")} aria-label={`Put ${p.title} back on the web`}>
                          Put back
                        </Button>
                      )}
                    </TD>
                  </TR>
                  {open === p.id && (
                    <TR>
                      <TD colSpan={6}>
                        {!donors[p.id] ? (
                          <span className="text-30 text-text-weak">Loading donors.</span>
                        ) : donors[p.id]!.length === 0 ? (
                          <span className="text-30 text-text-weak">No gifts yet.</span>
                        ) : (
                          <ul className="flex flex-col gap-1">
                            {donors[p.id]!.map((d) => (
                              <li key={d.constituentId} className="text-30">
                                <Link href={`${base}/constituents/${d.constituentId}`} className={anchorClass}>
                                  {d.name}
                                </Link>{" "}
                                {formatMoney(d.total)}, last on {formatDate(d.lastGift)}
                                {d.firstTimeDonor && (
                                  <Badge className="ml-1" variant="new">
                                    New donor
                                  </Badge>
                                )}
                                {d.message && <span className="block italic text-text-weak">&ldquo;{d.message}&rdquo;</span>}
                              </li>
                            ))}
                          </ul>
                        )}
                      </TD>
                    </TR>
                  )}
                </FragmentRow>
              ))}
            </TBody>
          </Table>
        )}
      </section>

      {teams.length > 0 && (
        <section aria-labelledby="teams" className="flex flex-col gap-2">
          <Heading variant="heading40" as="h2" id="teams" noMargin>
            Teams
          </Heading>
          <Table label="Teams">
            <THead>
              <TR>
                <TH>Team</TH>
                <TH align="right">Members</TH>
                <TH align="right">Raised</TH>
                <TH>Status</TH>
                <TH />
              </TR>
            </THead>
            <TBody>
              {teams.map((t) => (
                <TR key={t.id}>
                  <TD>
                    <a href={`/t/${t.slug}`} target="_blank" rel="noopener" className={anchorClass + " font-medium"}>
                      {t.name}
                      <span className="sr-only"> (opens in a new tab)</span>
                    </a>
                  </TD>
                  <TD align="right">{t.members}</TD>
                  <TD align="right">{formatMoney(t.raised)}</TD>
                  <TD>
                    <Badge variant={STATUS[t.status][1]}>{STATUS[t.status][0]}</Badge>
                  </TD>
                  <TD align="right">
                    {t.status === "hidden" ? (
                      <Button size="small" variant="secondary" onClick={() => setTeamStatus(t, "live")} aria-label={`Put team ${t.name} back on the web`}>
                        Put back
                      </Button>
                    ) : (
                      <Button size="small" variant="secondary" onClick={() => setTeamStatus(t, t.status === "pending" ? "live" : "hidden")} aria-label={`${t.status === "pending" ? "Approve" : "Hide"} team ${t.name}`}>
                        {t.status === "pending" ? "Approve" : "Hide"}
                      </Button>
                    )}
                  </TD>
                </TR>
              ))}
            </TBody>
          </Table>
        </section>
      )}
    </>
  );
}

function FragmentRow({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
