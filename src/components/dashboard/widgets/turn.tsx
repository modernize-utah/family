"use client";

import Link from "next/link";
import { SelectField, useWidgetTitle, WidgetBody, WidgetMessage, WidgetQuery, WidgetSetup, type SettingsProps, type WidgetProps } from "@/components/dashboard/widget-kit";
import { Button } from "@/components/ui/button";
import { useAdvanceTurn, useSkipTurn, useTurns } from "@/hooks/use-turns";
import type { Turn } from "@/server/turns/types";

function TurnCard({ turn }: { turn: Turn }) {
  const advance = useAdvanceTurn(turn.familyId, turn.slug);
  const skip = useSkipTurn(turn.familyId, turn.slug);
  const holder = turn.currentAssignments[0];
  const single = turn.rotate && turn.slots.length === 0;
  const pending = advance.isPending || skip.isPending;
  const error = advance.error ?? skip.error;
  return (
    <WidgetBody>
      <div className="flex flex-1 flex-col justify-center gap-3">
        <Link href={`/turns/${turn.slug}`} className="flex flex-col gap-1 hover:opacity-80">
          {turn.currentAssignments.length === 0 ? <span className="text-muted-foreground">No one is assigned.</span> : null}
          {turn.currentAssignments.map((assignment, index) => (
            <span key={`${assignment.slotId ?? "turn"}-${assignment.personId}-${index}`} className="block">
              <span className="block text-xs text-muted-foreground">{assignment.slotName ?? (turn.rotate ? "Current" : "Assigned")}</span>
              <span className={`block truncate font-semibold ${single ? "text-xl" : ""}`}>{assignment.personName}</span>
            </span>
          ))}
        </Link>
        <div className="flex flex-wrap gap-2">
          <Button type="button" size="sm" disabled={pending} onClick={() => { skip.reset(); advance.mutate(); }}>
            {turn.rotate ? "Next" : "Next interval"}
          </Button>
          {single ? (
            <Button type="button" size="sm" variant="outline" disabled={pending || !holder} onClick={() => { advance.reset(); skip.mutate(holder.personId); }}>
              Skip
            </Button>
          ) : null}
        </div>
        {error ? <p role="alert" className="text-xs text-destructive">{error.message}</p> : null}
      </div>
    </WidgetBody>
  );
}

export default function TurnWidget({ familyId, settings, openSettings }: WidgetProps<"turn">) {
  const query = useTurns(settings.turnId ? familyId : "", "turn");
  const turn = query.data?.find((item) => item.id === settings.turnId);
  useWidgetTitle(turn?.title);
  if (!settings.turnId) {
    return <WidgetSetup message="Pick a turn to show here." action="Choose a turn" onSetup={openSettings} />;
  }
  return (
    <WidgetQuery query={query} label="This turn">
      {() => (turn ? <TurnCard key={turn.id} turn={turn} /> : <WidgetSetup message="This turn is no longer available." action="Choose another" onSetup={openSettings} />)}
    </WidgetQuery>
  );
}

export function Settings({ familyId, settings, onChange }: SettingsProps<"turn">) {
  const query = useTurns(familyId, "turn");
  if (!query.data) {
    return <WidgetMessage error={query.isError}>{query.isError ? "Turns could not be loaded." : "Loading turns…"}</WidgetMessage>;
  }
  return (
    <SelectField
      label="Turn"
      hint={query.data.length === 0 ? "Your family has no turns yet." : undefined}
      value={settings.turnId ?? ""}
      options={[["", "Choose a turn"], ...query.data.map((turn) => [turn.id, turn.title] as const)]}
      onChange={(value) => onChange({ turnId: value || null })}
    />
  );
}
