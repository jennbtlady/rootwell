"use client";

import { useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { api, errorMessage } from "@/lib/api";
import { useEarlyTyping } from "@/lib/early-typing";
import { Alert, AlertDescription, Button, Card, FormField, Input, Textarea } from "@/components/ui";
import { PhotoUpload } from "./photo-upload";
import { TeamChoice, teamBody, type TeamChoiceValue } from "./team-choice";

/** A supporter's new fundraising page, in a few steps: name, title, goal, story, photo, team. */
export function StartPageForm({
  campaignSlug,
  orgId,
  userId,
  teams,
  approveFirst,
  initialTeam,
  initialFirst,
  initialLast,
  initialTitle = "",
}: {
  campaignSlug: string;
  orgId: string;
  userId: string;
  teams: { id: string; name: string }[];
  approveFirst: boolean;
  initialTeam: string;
  initialFirst: string;
  initialLast: string;
  initialTitle?: string;
}) {
  const router = useRouter();
  const [first, setFirst] = useState(initialFirst);
  const [last, setLast] = useState(initialLast);
  const [title, setTitle] = useState(initialTitle);
  const [goal, setGoal] = useState("250");
  const [story, setStory] = useState("");
  const [photo, setPhoto] = useState<string | null>(null);
  const [team, setTeam] = useState<TeamChoiceValue>({ mode: initialTeam ? "join" : "none", joinTeamId: initialTeam, newTeamName: "" });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  useEarlyTyping(formRef, (field, value) => {
    if (field === "firstName") setFirst(value);
    if (field === "lastName") setLast(value);
    if (field === "title") setTitle(value);
    if (field === "goal") setGoal(value);
    if (field === "story") setStory(value);
  });

  async function submit(e: FormEvent) {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (!first.trim()) errs.firstName = "Type your first name";
    if (!last.trim()) errs.lastName = "Type your last name";
    if (!title.trim()) errs.title = "Give your page a title";
    if (goal && !(Number(goal.replace(/[$,]/g, "")) >= 1)) errs.goal = "Use a whole dollar amount, like 250";
    if (team.mode === "new" && !team.newTeamName.trim()) errs.newTeamName = "Give the team a name";
    setErrors(errs);
    if (Object.keys(errs).length) return;
    setPending(true);
    setFormError(null);
    const res = await api().api.v1.supporter.campaigns[":slug"].pages.$post({
      param: { slug: campaignSlug },
      json: { firstName: first, lastName: last, title, story: story || null, goal: goal ? Number(goal.replace(/[$,]/g, "")) : null, photoPath: photo, ...teamBody(team) },
    });
    if (!res.ok) {
      setPending(false);
      const body = (await res.clone().json().catch(() => null)) as { issues?: { path: string; message: string }[] } | null;
      if (body?.issues?.length) return setErrors(Object.fromEntries(body.issues.map((i) => [i.path, i.message])));
      return setFormError(await errorMessage(res));
    }
    const made = (await res.json()) as { pageId: string };
    router.push(`/fundraise/pages/${made.pageId}?new=1`);
  }

  return (
    <Card>
      <form ref={formRef} method="post" onSubmit={submit} className="flex flex-col gap-4" noValidate>
        {formError && (
          <Alert variant="error">
            <AlertDescription>{formError}</AlertDescription>
          </Alert>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField id="first" label="First name" required error={errors.firstName}>
            {(f) => <Input {...f} name="firstName" autoComplete="given-name" value={first} onChange={(e) => setFirst(e.target.value)} />}
          </FormField>
          <FormField id="last" label="Last name" required error={errors.lastName}>
            {(f) => <Input {...f} name="lastName" autoComplete="family-name" value={last} onChange={(e) => setLast(e.target.value)} />}
          </FormField>
        </div>
        <FormField id="title" label="Page title" required error={errors.title} help={`For example, "Riley walks for Biscuit".`}>
          {(f) => <Input {...f} name="title" maxLength={120} value={title} onChange={(e) => setTitle(e.target.value)} />}
        </FormField>
        <FormField id="goal" label="Your goal" optional error={errors.goal} help="In dollars. You can change it any time.">
          {(f) => <Input {...f} name="goal" inputMode="numeric" insertBefore="$" value={goal} onChange={(e) => setGoal(e.target.value)} />}
        </FormField>
        <FormField id="story" label="Why you are raising money" optional error={errors.story}>
          {(f) => <Textarea {...f} name="story" rows={5} maxLength={5000} value={story} onChange={(e) => setStory(e.target.value)} />}
        </FormField>
        <PhotoUpload orgId={orgId} userId={userId} value={photo} onChange={setPhoto} name={title} />
        <TeamChoice teams={teams} value={team} onChange={setTeam} />
        {errors.newTeamName && <p className="text-30 text-text-error">{errors.newTeamName}</p>}
        {approveFirst && <p className="text-30 text-text-weak">The organization looks at new pages before donors can see them. You can share yours as soon as it is approved.</p>}
        <div>
          <Button type="submit" loading={pending}>
            Make my page
          </Button>
        </div>
      </form>
    </Card>
  );
}
