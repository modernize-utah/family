import { calendarPath, eventsOnDay, localDateKey, weekDays } from "@/lib/calendar-view";
import { responsibilityItems, type ResponsibilityItem } from "@/lib/responsibility-status";
import type { VisibleCalendarEvent } from "@/server/calendar/types";
import type { Turn } from "@/server/turns/types";

export type TodoEntry =
  | { kind: "responsibility"; key: string; item: ResponsibilityItem }
  | { kind: "event"; key: string; href: string; event: VisibleCalendarEvent };

export type TodoGroup = { key: string; day: Date | null; entries: TodoEntry[] };

export function buildTodo(input: {
  today: Date;
  range: "day" | "week";
  personId: string;
  onlyMine: boolean;
  responsibilities: Turn[];
  events: VisibleCalendarEvent[];
}): TodoGroup[] {
  const todayKey = localDateKey(input.today);
  const items = input.responsibilities
    .flatMap((turn) => responsibilityItems(turn, todayKey))
    .filter((item) => item.due && (!input.onlyMine || item.personId === input.personId));
  const events = input.onlyMine
    ? input.events.filter((event) => event.destination === "family" || event.ownerPersonId === input.personId)
    : input.events;
  const entry = (item: ResponsibilityItem): TodoEntry => ({ kind: "responsibility", key: item.key, item });

  const groups: TodoGroup[] = [];
  const overdue = items.filter((item) => item.status === "overdue").sort((a, b) => a.due!.localeCompare(b.due!));
  if (overdue.length > 0) {
    groups.push({ key: "overdue", day: null, entries: overdue.map(entry) });
  }
  for (const day of input.range === "week" ? weekDays(input.today) : [input.today]) {
    const key = localDateKey(day);
    const entries: TodoEntry[] = [
      ...items.filter((item) => item.due === key && item.status !== "overdue").map(entry),
      ...eventsOnDay(events, day).map((event): TodoEntry => ({ kind: "event", key: `${key}:${event.id}`, href: calendarPath("day", day), event })),
    ];
    if (entries.length > 0) {
      groups.push({ key, day, entries });
    }
  }
  return groups;
}
