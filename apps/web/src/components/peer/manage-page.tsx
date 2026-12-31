"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import type { SupporterPage, SupporterStats } from "@maple/core/services";
import { api, errorMessage } from "@/lib/api";
import { formatDate, formatMoney } from "@/lib/format";
import { Alert, AlertDescription, AlertTitle, Badge, Button, Card, CardContent, CardHeader, CardTitle, CopyButton, EmptyState, FormField, Heading, Input, Textarea, useToast } from "@/components/ui";
import { Progress } from "./progress";
import { PhotoUpload } from "./photo-upload";
import { TeamChoice, teamBody, type TeamChoiceValue } from "./team-choice";

/**
 * A supporter's page, from their side: how it is going, who gave, words to share, and the page
 * itself to edit. Donor names and amounts are shown here so the supporter can thank them; the
 * public page shows only first names and last initials.
 */
export function ManagePage({
  page,
  stats,
  url,
  messages,
  teams,
  userId,
  isNew,
}: {
  page: SupporterPage;
  stats: SupporterStats;
  url: string;
  messages: string[];
  teams: { id: string; name: string }[];
  userId: string;
  isNew: boolean;
}) {
  const router = useRouter();
  const toast = useToast();
  const [title, setTitle] = useState(page.title);
  const [goal, setGoal] = useState(page.goal ? String(Math.round(Number(page.goal))) : "");
  const [story, setStory] = useState(page.story ?? "");
  const [photo, setPhoto] = useState<string | null>(page.photoPath);
  const [team, setTeam] = useState<TeamChoiceValue>({ mode: page.teamId ? "join" : "none", joinTeamId: page.teamId ?? "", newTeamName: "" });
  const [pending, setPending] = useState<string | null>(null);

  async function save(e: FormEvent) {
    e.preventDefault();
    setPending("page");
    const res = await api().api.v1.supporter.pages[":id"].$patch({
      param: { id: page.id },
      json: { title, story: story || null, goal: goal ? Number(goal.replace(/[$,]/g, "")) : null, photoPath: photo },
    });
    setPending(null);
    if (!res.ok) return toast({ type: "error", title: "Not saved", description: await errorMessage(res) });
    toast({ type: "success", title: "Saved" });
    router.refresh();
  }

  async function saveTeam() {
    if (team.mode === "new" && !team.newTeamName.trim()) return toast({ type: "error", title: "Not saved", description: "Give the team a name." });
    setPending("team");
    const res = await api().api.v1.supporter.pages[":id"].team.$put({ param: { id: page.id }, json: teamBody(team) });
    setPending(null);
    if (!res.ok) return toast({ type: "error", title: "Not saved", description: await errorMessage(res) });
    toast({ type: "success", title: "Team saved" });
    router.refresh();
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <Heading variant="heading30" as="h1" noMargin>
          {page.title}
        </Heading>
        {page.status === "pending" && <Badge variant="warning">Waiting for approval</Badge>}
        {page.status === "hidden" && <Badge>Hidden by {page.orgName}</Badge>}
      </div>
      {isNew && (
        <Alert>
          <AlertTitle>Your page is ready</AlertTitle>
          <AlertDescription>{page.status === "live" ? "Share it with friends and family. Every gift helps." : `${page.orgName} will look at it soon. You can share it once it is approved.`}</AlertDescription>
        </Alert>
      )}
      <Card>
        <Progress raised={Number(stats.raised)} goal={page.goal ? Number(page.goal) : null} donors={stats.donors.length} />
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Share your page</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <a href={url} target="_blank" rel="noopener" className="break-all text-30 text-text-link underline">
              {url}
              <span className="sr-only"> (opens in a new tab)</span>
            </a>
            <CopyButton text={url} size="small" variant="secondary" />
          </div>
          <p className="text-30 font-semibold">Words you can use</p>
          <ul className="flex flex-col gap-2">
            {messages.map((m, i) => (
              <li key={i} className="flex flex-col gap-1 rounded-30 border border-border-weaker p-3">
                <span className="text-30">{m}</span>
                <span>
                  <CopyButton text={m} label="Copy message" size="small" variant="secondary" />
                </span>
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>

      <section aria-labelledby="your-donors" className="flex flex-col gap-2">
        <Heading variant="heading40" as="h2" id="your-donors" noMargin>
          Who has given
        </Heading>
        {stats.donors.length === 0 ? (
          <EmptyState title="No gifts yet">When someone gives through your page, you will see them here, and we will email you.</EmptyState>
        ) : (
          <ul className="flex flex-col gap-1">
            {stats.donors.map((d, i) => (
              <li key={i} className="flex flex-wrap items-baseline justify-between gap-2 border-b border-border-weaker py-2 text-30">
                <span>
                  <span className="font-medium">{d.name}</span> <span className="text-text-weak">{formatDate(d.date)}</span>
                  {d.message && <span className="block italic text-text-weak">&ldquo;{d.message}&rdquo;</span>}
                </span>
                <span className="font-semibold">{formatMoney(d.amount)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <Card>
        <form onSubmit={save} className="flex flex-col gap-4" noValidate>
          <Heading variant="heading40" as="h2" noMargin>
            Your page
          </Heading>
          <FormField id="m-title" label="Page title" required>
            {(f) => <Input {...f} maxLength={120} value={title} onChange={(e) => setTitle(e.target.value)} />}
          </FormField>
          <FormField id="m-goal" label="Your goal" optional help="In dollars.">
            {(f) => <Input {...f} inputMode="numeric" insertBefore="$" value={goal} onChange={(e) => setGoal(e.target.value)} />}
          </FormField>
          <FormField id="m-story" label="Why you are raising money" optional>
            {(f) => <Textarea {...f} rows={5} maxLength={5000} value={story} onChange={(e) => setStory(e.target.value)} />}
          </FormField>
          <PhotoUpload orgId={page.orgId} userId={userId} value={photo} onChange={setPhoto} name={title} />
          <div>
            <Button type="submit" loading={pending === "page"} disabled={!title.trim()}>
              Save page
            </Button>
          </div>
        </form>
      </Card>

      <Card className="flex flex-col gap-4">
        <Heading variant="heading40" as="h2" noMargin>
          Your team
        </Heading>
        {page.teamName && <p className="text-30">You are on team {page.teamName}{page.isCaptain ? ", and you are its captain" : ""}.</p>}
        <TeamChoice teams={teams} value={team} onChange={setTeam} />
        <div>
          <Button type="button" variant="secondary" loading={pending === "team"} onClick={saveTeam}>
            Save team
          </Button>
        </div>
      </Card>
    </div>
  );
}
