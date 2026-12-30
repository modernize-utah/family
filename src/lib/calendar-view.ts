import { profileColorOrNull, textColorOn } from "@/lib/person-avatar";

export type CalendarView = "year" | "month" | "week" | "day";

export const CALENDAR_VIEWS: { id: CalendarView; label: string }[] = [
  { id: "year", label: "Year" },
  { id: "month", label: "Month" },
  { id: "week", label: "Week" },
  { id: "day", label: "Day" },
];

export const WEEKDAY_LABELS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;

export const MONTH_LABELS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const;

type CalendarEventLike = {
  startsAt: string;
  endsAt: string;
  allDay: boolean;
};

function pad(value: number) {
  return String(value).padStart(2, "0");
}

export function localDateKey(day: Date) {
  return `${day.getFullYear()}-${pad(day.getMonth() + 1)}-${pad(day.getDate())}`;
}

export function isCalendarView(value: string): value is CalendarView {
  return value === "year" || value === "month" || value === "week" || value === "day";
}

export function parseDateKey(value: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) {
    return null;
  }
  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);
  const date = new Date(year, month, day);
  if (date.getFullYear() !== year || date.getMonth() !== month || date.getDate() !== day) {
    return null;
  }
  return date;
}

export function calendarPath(view: CalendarView, date: Date) {
  return `/calendar/${view}/${localDateKey(date)}`;
}

export function addDays(day: Date, amount: number) {
  return new Date(day.getFullYear(), day.getMonth(), day.getDate() + amount);
}

export function startOfDay(day: Date) {
  return new Date(day.getFullYear(), day.getMonth(), day.getDate());
}

export function startOfWeek(day: Date) {
  const start = startOfDay(day);
  start.setDate(start.getDate() - start.getDay());
  return start;
}

export function daysInMonth(year: number, month: number) {
  return new Date(year, month + 1, 0).getDate();
}

export function setMonthYear(cursor: Date, year: number, month: number) {
  const day = Math.min(cursor.getDate(), daysInMonth(year, month));
  return new Date(year, month, day);
}

export function shiftCursor(cursor: Date, view: CalendarView, direction: -1 | 1) {
  if (view === "year") {
    return setMonthYear(cursor, cursor.getFullYear() + direction, cursor.getMonth());
  }
  if (view === "month") {
    return setMonthYear(cursor, cursor.getFullYear(), cursor.getMonth() + direction);
  }
  return addDays(cursor, direction * (view === "week" ? 7 : 1));
}

export function yearMonths(year: number) {
  return Array.from({ length: 12 }, (_, month) => new Date(year, month, 1));
}

export function monthDays(anchor: Date) {
  const start = new Date(anchor.getFullYear(), anchor.getMonth(), 1);
  const startWeekday = start.getDay();
  const days: Date[] = [];
  for (let i = 0; i < startWeekday; i += 1) {
    days.push(new Date(anchor.getFullYear(), anchor.getMonth(), i - startWeekday + 1));
  }
  const last = daysInMonth(anchor.getFullYear(), anchor.getMonth());
  for (let day = 1; day <= last; day += 1) {
    days.push(new Date(anchor.getFullYear(), anchor.getMonth(), day));
  }
  while (days.length % 7 !== 0) {
    const next = days.length - startWeekday - last + 1;
    days.push(new Date(anchor.getFullYear(), anchor.getMonth() + 1, next));
  }
  return days;
}

export function weekDays(anchor: Date) {
  const start = startOfWeek(anchor);
  return Array.from({ length: 7 }, (_, index) => addDays(start, index));
}

function utcDateKey(iso: string) {
  return iso.slice(0, 10);
}

function nextUtcDateKey(key: string) {
  const next = new Date(`${key}T00:00:00.000Z`);
  next.setUTCDate(next.getUTCDate() + 1);
  return next.toISOString().slice(0, 10);
}

export function eventOccursOnDay(event: CalendarEventLike, day: Date) {
  if (event.allDay) {
    const start = utcDateKey(event.startsAt);
    let end = utcDateKey(event.endsAt);
    if (end <= start) {
      end = nextUtcDateKey(start);
    }
    const key = localDateKey(day);
    return key >= start && key < end;
  }

  const start = new Date(event.startsAt);
  const end = new Date(event.endsAt);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
    return false;
  }
  const dayStart = startOfDay(day);
  const dayEnd = addDays(dayStart, 1);
  if (end.getTime() <= start.getTime()) {
    return start >= dayStart && start < dayEnd;
  }
  return start < dayEnd && end > dayStart;
}

export function eventsOnDay<T extends CalendarEventLike>(events: T[], day: Date) {
  return events
    .filter((event) => eventOccursOnDay(event, day))
    .sort((left, right) => left.startsAt.localeCompare(right.startsAt) || left.endsAt.localeCompare(right.endsAt));
}

export function eventsInRange<T extends CalendarEventLike>(events: T[], start: Date, end: Date) {
  const days: Date[] = [];
  for (let day = startOfDay(start); day < end; day = addDays(day, 1)) {
    days.push(day);
  }
  const seen = new Set<T>();
  const matched: T[] = [];
  for (const day of days) {
    for (const event of eventsOnDay(events, day)) {
      if (!seen.has(event)) {
        seen.add(event);
        matched.push(event);
      }
    }
  }
  return matched;
}

export function visibleRange(cursor: Date, view: CalendarView) {
  if (view === "day") {
    const start = startOfDay(cursor);
    return { start, end: addDays(start, 1) };
  }
  if (view === "week") {
    const start = startOfWeek(cursor);
    return { start, end: addDays(start, 7) };
  }
  if (view === "year") {
    return { start: new Date(cursor.getFullYear(), 0, 1), end: new Date(cursor.getFullYear() + 1, 0, 1) };
  }
  const days = monthDays(cursor);
  return { start: days[0], end: addDays(days[days.length - 1], 1) };
}

/** The first and last day an export of this view starts with. */
export function exportRange(cursor: Date, view: CalendarView) {
  const { start, end } =
    view === "month"
      ? { start: new Date(cursor.getFullYear(), cursor.getMonth(), 1), end: new Date(cursor.getFullYear(), cursor.getMonth() + 1, 1) }
      : visibleRange(cursor, view);
  return { from: localDateKey(start), to: localDateKey(addDays(end, -1)) };
}

export function yearOptions(selectedYear: number, now = new Date()) {
  const start = Math.min(selectedYear, now.getFullYear() - 10);
  const end = Math.max(selectedYear, now.getFullYear() + 10);
  return Array.from({ length: end - start + 1 }, (_, index) => start + index);
}

export function viewTitle(cursor: Date, view: CalendarView) {
  if (view === "day") {
    return cursor.toLocaleDateString(undefined, {
      weekday: "long",
      month: "long",
      day: "numeric",
      year: "numeric",
    });
  }
  if (view === "week") {
    const days = weekDays(cursor);
    const start = days[0];
    const end = days[6];
    const sameYear = start.getFullYear() === end.getFullYear();
    const sameMonth = sameYear && start.getMonth() === end.getMonth();
    const startLabel = start.toLocaleDateString(undefined, {
      month: "short",
      day: "numeric",
      year: sameYear ? undefined : "numeric",
    });
    const endLabel = end.toLocaleDateString(undefined, {
      month: sameMonth ? undefined : "short",
      day: "numeric",
      year: "numeric",
    });
    return `${startLabel} – ${endLabel}`;
  }
  if (view === "year") {
    return String(cursor.getFullYear());
  }
  return cursor.toLocaleDateString(undefined, {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
  });
}

export function formatEventTime(event: CalendarEventLike) {
  if (event.allDay) {
    return "All day";
  }
  const start = new Date(event.startsAt);
  const end = new Date(event.endsAt);
  const time = (value: Date) => value.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  return `${time(start)} – ${time(end)}`;
}

export const MINUTES_PER_DAY = 24 * 60;
export const MIN_EVENT_MINUTES = 25;

export type TimedPlacement<T> = {
  event: T;
  /** Minutes after midnight on the wall clock. */
  start: number;
  end: number;
  column: number;
  columns: number;
};

export function minutesIntoDay(date: Date) {
  return date.getHours() * 60 + date.getMinutes();
}

/** Timed events that fill the whole day read better in the all-day strip. */
export function fillsDay(event: CalendarEventLike, day: Date) {
  if (event.allDay) {
    return true;
  }
  const dayStart = startOfDay(day);
  return new Date(event.startsAt) <= dayStart && new Date(event.endsAt) >= addDays(dayStart, 1);
}

/** Places a day's timed events, clipping at midnight and putting overlaps side by side. */
export function layoutDayEvents<T extends CalendarEventLike>(events: T[], day: Date): TimedPlacement<T>[] {
  const dayStart = startOfDay(day);
  const dayEnd = addDays(dayStart, 1);
  const placements = eventsOnDay(events, day)
    .filter((event) => !fillsDay(event, day))
    .map((event): TimedPlacement<T> => {
      const from = new Date(event.startsAt);
      const to = new Date(event.endsAt);
      const rawStart = from <= dayStart ? 0 : minutesIntoDay(from);
      const rawEnd = to >= dayEnd ? MINUTES_PER_DAY : minutesIntoDay(to);
      const start = Math.min(rawStart, MINUTES_PER_DAY - MIN_EVENT_MINUTES);
      return { event, start, end: Math.max(rawEnd, start + MIN_EVENT_MINUTES), column: 0, columns: 1 };
    })
    .sort((a, b) => a.start - b.start || b.end - a.end);

  let cluster: TimedPlacement<T>[] = [];
  let columnEnds: number[] = [];
  const close = () => {
    for (const placed of cluster) {
      placed.columns = columnEnds.length;
    }
    cluster = [];
    columnEnds = [];
  };
  for (const placed of placements) {
    if (cluster.length > 0 && columnEnds.every((end) => end <= placed.start)) {
      close();
    }
    let column = columnEnds.findIndex((end) => end <= placed.start);
    if (column < 0) {
      column = columnEnds.length;
    }
    columnEnds[column] = placed.end;
    placed.column = column;
    cluster.push(placed);
  }
  close();
  return placements;
}

/** The minute a day timeline should open at. */
export function initialScrollMinute(placements: Array<{ start: number; end: number }>, day: Date, now: Date, startHour?: number | null) {
  if (startHour != null) {
    return startHour * 60;
  }
  if (localDateKey(day) === localDateKey(now)) {
    const minute = minutesIntoDay(now);
    const ongoing = placements.filter((placed) => placed.start <= minute && placed.end > minute).map((placed) => placed.start - 30);
    return Math.max(0, Math.min(minute - 60, ...ongoing));
  }
  return placements.length > 0 ? Math.max(0, placements[0].start - 30) : 7 * 60;
}

/** Fills an event with its person's profile color. Undefined keeps the default styling. */
export function eventColorStyle(event: { profileColor?: string | null }) {
  const color = profileColorOrNull(event.profileColor);
  return color ? { backgroundColor: color, color: textColorOn(color) } : undefined;
}

/** Up to three distinct colors for a day's marker dots. Null stands for events without a profile color. */
export function dayDotColors(events: Array<{ profileColor?: string | null }>) {
  return [...new Set(events.map((event) => profileColorOrNull(event.profileColor)))].slice(0, 3);
}
