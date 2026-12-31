"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import type { QuestionRow } from "@maple/core/services";
import { api, errorMessage } from "@/lib/api";
import { Button, Card, Checkbox, FormField, Heading, Input, Radio, RadioGroup, useToast } from "@/components/ui";

/** Questions every guest answers, like a meal choice or a T-shirt size. */
export function QuestionsEditor({ orgId, eventId, questions, canEdit }: { orgId: string; eventId: string; questions: QuestionRow[]; canEdit: boolean }) {
  const router = useRouter();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [label, setLabel] = useState("");
  const [kind, setKind] = useState<"text" | "choice">("choice");
  const [choices, setChoices] = useState("");
  const [required, setRequired] = useState(true);
  const [errors, setErrors] = useState<Record<string, string>>({});

  async function add(e: FormEvent) {
    e.preventDefault();
    setErrors({});
    const res = await api().api.v1.orgs[":orgId"].events[":id"].questions.$post({
      param: { orgId, id: eventId },
      json: { label, kind, choices: kind === "choice" ? choices.split(",").map((c) => c.trim()).filter(Boolean) : [], required, sortOrder: questions.length },
    });
    if (!res.ok) {
      const body = (await res.clone().json().catch(() => null)) as { issues?: { path: string; message: string }[] } | null;
      if (body?.issues?.length) return setErrors(Object.fromEntries(body.issues.map((i) => [i.path, i.message])));
      return toast({ type: "error", title: "Not saved", description: await errorMessage(res) });
    }
    setOpen(false);
    setLabel("");
    setChoices("");
    router.refresh();
  }

  async function remove(q: QuestionRow) {
    const res = await api().api.v1.orgs[":orgId"].events[":id"].questions[":subId"].$delete({ param: { orgId, id: eventId, subId: q.id } });
    if (!res.ok) return toast({ type: "error", title: "Not deleted", description: await errorMessage(res) });
    router.refresh();
  }

  return (
    <Card className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Heading variant="heading40" as="h2" noMargin>
          Questions for each guest
        </Heading>
        {canEdit && !open && (
          <Button size="small" variant="secondary" onClick={() => setOpen(true)}>
            Add a question
          </Button>
        )}
      </div>
      {open && (
        <form onSubmit={add} className="flex flex-col gap-3 rounded-30 border border-border-weaker p-4" noValidate>
          <FormField id="q-label" label="Question" required error={errors.label} help={`For example, "T-shirt size" or "Meal choice".`}>
            {(f) => <Input {...f} maxLength={200} value={label} onChange={(e) => setLabel(e.target.value)} />}
          </FormField>
          <RadioGroup legend="Answer">
            <Radio name="q-kind" label="Pick from a list" checked={kind === "choice"} onChange={() => setKind("choice")} />
            <Radio name="q-kind" label="Type an answer" checked={kind === "text"} onChange={() => setKind("text")} />
          </RadioGroup>
          {kind === "choice" && (
            <FormField id="q-choices" label="Choices" required error={errors.choices} help="Separated by commas, like S, M, L, XL.">
              {(f) => <Input {...f} value={choices} onChange={(e) => setChoices(e.target.value)} />}
            </FormField>
          )}
          <Checkbox label="Everyone must answer" checked={required} onChange={(e) => setRequired(e.target.checked)} />
          <div className="flex gap-2">
            <Button type="submit" disabled={!label.trim()}>
              Save question
            </Button>
            <Button type="button" variant="secondary" onClick={() => setOpen(false)}>
              Cancel
            </Button>
          </div>
        </form>
      )}
      {questions.length === 0 ? (
        <p className="text-30 text-text-weak">No questions. Guests give only their name.</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {questions.map((q) => (
            <li key={q.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-border-weaker pb-2 text-30">
              <span>
                <span className="font-semibold">{q.label}</span>
                {q.kind === "choice" ? `: ${q.choices.join(", ")}` : ""}
                {q.required ? "" : " (optional)"}
              </span>
              {canEdit && (
                <Button size="small" variant="destructive_secondary" aria-label={`Delete question ${q.label}`} onClick={() => remove(q)}>
                  Delete
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
