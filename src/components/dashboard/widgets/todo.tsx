"use client";

import Link from "next/link";
import { CalendarDays } from "lucide-react";
import { shortDay, StatusBadge, useCanHelp } from "@/components/dashboard/responsibility-parts";
import { CheckField, CheckGroup, GroupHeading, RANGE_OPTIONS, SelectField, WidgetBody, WidgetMessage, WidgetRow, type SettingsProps, type WidgetProps } from "@/components/dashboard/widget-kit";
import { useCalendarEvents } from "@/hooks/use-calendar";
import { useToday } from "@/hooks/use-now";
import { useCheckTurnTask, useCompleteTurn, useTurns } from "@/hooks/use-turns";
import { formatEventTime, localDateKey } from "@/lib/calendar-view";
import { buildTodo } from "@/lib/dashboard/todo";
import { canToggleItem, isFinished, type ResponsibilityItem } from "@/lib/responsibility-status";

function TodoResponsibility({ item, viewerId, canHelp, showPerson }: { item: ResponsibilityItem; viewerId: string; canHelp: boolean; showPerson: boolean }) {
  const { turn, task } = item;
  const check = useCheckTurnTask(turn.familyId, turn.slug);
  const complete = useCompleteTurn(turn.familyId, turn.slug);
  const title = task?.title ?? turn.title;
  const marked = isFinished(item.status) || item.status === "ready";
  const toggleable = canToggleItem(item, viewerId, canHelp);
  const detail = [
    task && task.title !== turn.title ? turn.title : "",
    showPerson ? item.personName : "",
    item.status === "overdue" && item.due ? `Due ${shortDay(item.due)}` : "",
  ].filter(Boolean).join(" · ");
  const error = check.error ?? complete.error;

  function setDone(done: boolean) {
    if (task) {
      check.mutate({ taskId: task.id, personId: item.personId, done });
    } else {
      complete.mutate({ personId: item.personId, done });
    }
  }

  return (
    <li className="py-1">
      <div className="flex items-center gap-2">
        {toggleable ? (
          <input
            type="checkbox"
            className="size-4 shrink-0 accent-primary"
            aria-label={`Mark ${title} done`}
            checked={marked}
            disabled={check.isPending || complete.isPending}
            onChange={(event) => setDone(event.target.checked)}
          />
        ) : (
          <span className="size-4 shrink-0" aria-hidden />
        )}
        <Link href={`/responsibilities/${turn.slug}`} className="min-w-0 flex-1 hover:underline">
          <span className={`block truncate font-medium ${isFinished(item.status) ? "text-muted-foreground line-through" : ""}`}>{title}</span>
          {detail ? <span className="block truncate text-xs text-muted-foreground">{detail}</span> : null}
        </Link>
        {item.status === "ready" || item.status === "checked" ? <StatusBadge status={item.status} /> : null}
      </div>
      {error ? <p role="alert" className="pl-6 text-xs text-destructive">{error.message}</p> : null}
    </li>
  );
}

export default function TodoWidget({ familyId, personId, settings }: WidgetProps<"todo">) {
  const today = useToday();
  const responsibilities = useTurns(settings.showResponsibilities ? familyId : "", "responsibility");
  const events = useCalendarEvents(settings.showCalendar ? familyId : "");
  const canHelp = useCanHelp(familyId, personId);
  const active = [settings.showResponsibilities ? responsibilities : null, settings.showCalendar ? events : null].filter((query) => query !== null);

  if (active.length === 0) {
    return <WidgetMessage>Choose something to show in this widget&apos;s settings.</WidgetMessage>;
  }
  if (active.some((query) => !query.data)) {
    return active.some((query) => query.isError) ? <WidgetMessage error>Your to-do list could not be loaded.</WidgetMessage> : <WidgetMessage>Loading…</WidgetMessage>;
  }
  const groups = buildTodo({
    today,
    range: settings.range,
    personId,
    onlyMine: settings.onlyMine,
    responsibilities: settings.showResponsibilities ? (responsibilities.data ?? []) : [],
    events: settings.showCalendar ? (events.data ?? []) : [],
  });
  if (groups.length === 0) {
    return <WidgetMessage>Nothing to do {settings.range === "week" ? "this week" : "today"}.</WidgetMessage>;
  }
  return (
    <WidgetBody>
      {groups.map((group) => (
        <section key={group.key}>
          <GroupHeading>{!group.day ? "Overdue" : group.key === localDateKey(today) ? "Today" : shortDay(group.key)}</GroupHeading>
          <ul>
            {group.entries.map((entry) =>
              entry.kind === "responsibility" ? (
                <TodoResponsibility key={entry.key} item={entry.item} viewerId={personId} canHelp={canHelp} showPerson={!settings.onlyMine} />
              ) : (
                <li key={entry.key} className="flex items-center gap-2">
                  <CalendarDays className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                  <div className="min-w-0 flex-1">
                    <WidgetRow href={entry.href} title={entry.event.title} detail={formatEventTime(entry.event)} />
                  </div>
                </li>
              ),
            )}
          </ul>
        </section>
      ))}
    </WidgetBody>
  );
}

export function Settings({ settings, onChange }: SettingsProps<"todo">) {
  return (
    <>
      <SelectField label="Show" value={settings.range} options={RANGE_OPTIONS} onChange={(range) => onChange({ range })} />
      <CheckGroup label="Include">
        <CheckField label="Responsibilities" checked={settings.showResponsibilities} onChange={(showResponsibilities) => onChange({ showResponsibilities })} />
        <CheckField label="Calendar events" checked={settings.showCalendar} onChange={(showCalendar) => onChange({ showCalendar })} />
      </CheckGroup>
      <CheckField label="Only mine and family events" checked={settings.onlyMine} onChange={(onlyMine) => onChange({ onlyMine })} />
    </>
  );
}
