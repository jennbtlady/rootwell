"use client";

import { FormField, Input, Radio, RadioGroup, Select } from "@/components/ui";

export type TeamChoiceValue = { mode: "none" | "join" | "new"; joinTeamId: string; newTeamName: string };

/** No team, join one, or start one. */
export function TeamChoice({ teams, value, onChange }: { teams: { id: string; name: string }[]; value: TeamChoiceValue; onChange: (v: TeamChoiceValue) => void }) {
  return (
    <div className="flex flex-col gap-3">
      <RadioGroup legend="Team">
        <Radio name="team-mode" label="No team" checked={value.mode === "none"} onChange={() => onChange({ ...value, mode: "none" })} />
        {teams.length > 0 && <Radio name="team-mode" label="Join a team" checked={value.mode === "join"} onChange={() => onChange({ ...value, mode: "join", joinTeamId: value.joinTeamId || teams[0]!.id })} />}
        <Radio name="team-mode" label="Start a new team" help="Friends, family or coworkers can join it." checked={value.mode === "new"} onChange={() => onChange({ ...value, mode: "new" })} />
      </RadioGroup>
      {value.mode === "join" && (
        <FormField id="join-team" label="Which team" required>
          {(f) => (
            <Select {...f} value={value.joinTeamId} onChange={(e) => onChange({ ...value, joinTeamId: e.target.value })}>
              {teams.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </Select>
          )}
        </FormField>
      )}
      {value.mode === "new" && (
        <FormField id="new-team" label="Team name" required>
          {(f) => <Input {...f} maxLength={80} value={value.newTeamName} onChange={(e) => onChange({ ...value, newTeamName: e.target.value })} />}
        </FormField>
      )}
    </div>
  );
}

export const teamBody = (v: TeamChoiceValue) => ({
  joinTeamId: v.mode === "join" ? v.joinTeamId || null : null,
  newTeamName: v.mode === "new" ? v.newTeamName.trim() || null : null,
});
