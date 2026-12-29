"use client";

import { shortDay, StatusBadge } from "@/components/dashboard/responsibility-parts";
import { CheckField, SelectField, WidgetBody, WidgetMessage, WidgetQuery, WidgetRow, type SettingsProps, type WidgetProps } from "@/components/dashboard/widget-kit";
import { useToday } from "@/hooks/use-now";
import { useTurns } from "@/hooks/use-turns";
import { localDateKey } from "@/lib/calendar-view";
import { isFinished, overallStatus, responsibilityItems, tracksCompletion } from "@/lib/responsibility-status";
import { isResponsibilityPriority, RESPONSIBILITY_PRIORITIES } from "@/server/turns/constants";

export default function ResponsibilitiesWidget({ familyId, personId, settings }: WidgetProps<"responsibilities">) {
  const query = useTurns(familyId, "responsibility");
  const today = localDateKey(useToday());
  return (
    <WidgetQuery query={query} label="Responsibilities">
      {(turns) => {
        const rows = turns
          .filter((turn) => !settings.priority || turn.priority === settings.priority)
          .map((turn) => {
            const items = responsibilityItems(turn, today).filter((item) => !settings.onlyMine || item.personId === personId);
            return { turn, items, status: overallStatus(items), due: items[0]?.due ?? null };
          })
          .filter((row) => row.items.length > 0 && !(settings.hideCompleted && isFinished(row.status)))
          .sort(
            (a, b) =>
              Number(isFinished(a.status)) - Number(isFinished(b.status)) ||
              (a.due ?? "9999").localeCompare(b.due ?? "9999") ||
              RESPONSIBILITY_PRIORITIES.indexOf(a.turn.priority) - RESPONSIBILITY_PRIORITIES.indexOf(b.turn.priority),
          );
        if (rows.length === 0) {
          return <WidgetMessage>{settings.onlyMine ? "You have no responsibilities to show." : "No responsibilities to show."}</WidgetMessage>;
        }
        return (
          <WidgetBody>
            <div className="flex flex-col">
              {rows.map(({ turn, items, status, due }) => {
                const people = settings.onlyMine ? "" : [...new Set(items.map((item) => item.personName))].join(", ");
                const progress = items.length > 1 && tracksCompletion(turn) ? `${items.filter((item) => isFinished(item.status)).length} of ${items.length} done` : "";
                return (
                  <WidgetRow
                    key={turn.id}
                    href={`/responsibilities/${turn.slug}`}
                    title={turn.title}
                    detail={[people, due ? shortDay(due) : "No due date", progress].filter(Boolean).join(" · ")}
                    aside={tracksCompletion(turn) ? <StatusBadge status={status} /> : null}
                  />
                );
              })}
            </div>
          </WidgetBody>
        );
      }}
    </WidgetQuery>
  );
}

export function Settings({ settings, onChange }: SettingsProps<"responsibilities">) {
  return (
    <>
      <CheckField label="Only my responsibilities" checked={settings.onlyMine} onChange={(onlyMine) => onChange({ onlyMine })} />
      <CheckField label="Hide completed" checked={settings.hideCompleted} onChange={(hideCompleted) => onChange({ hideCompleted })} />
      <SelectField
        label="Priority"
        value={settings.priority ?? ""}
        options={[["", "All priorities"], ...RESPONSIBILITY_PRIORITIES.map((priority) => [priority, priority] as const)]}
        onChange={(value) => onChange({ priority: isResponsibilityPriority(value) ? value : null })}
      />
    </>
  );
}
