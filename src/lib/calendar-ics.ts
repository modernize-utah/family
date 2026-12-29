import { isIanaTimeZone } from "@/lib/assignment-schedule";
import type { VisibleCalendarEvent } from "@/server/calendar/types";

const DAY_MS = 86_400_000;

type IcsEvent = Pick<
  VisibleCalendarEvent,
  "id" | "title" | "description" | "location" | "startsAt" | "endsAt" | "allDay" | "visibility" | "status"
>;

/** One event, or every event on the days from `from` through `to`, both included. */
export type CalendarExportSelection = { eventId: string } | { from: string; to: string; timeZone: string };

/** The UTC midnight for a YYYY-MM-DD key, or null when it is not a real date. */
export function parseUtcDateKey(value: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return null;
  }
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value ? date : null;
}

export function shiftDateKey(key: string, days: number) {
  return new Date(Date.parse(`${key}T00:00:00.000Z`) + days * DAY_MS).toISOString().slice(0, 10);
}

function wallClock(timeZone: string) {
  const format = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  });
  /** The wall-clock reading in the zone, expressed as if it were UTC. */
  return (instant: number) => {
    const parts: Record<string, number> = {};
    for (const part of format.formatToParts(instant)) {
      parts[part.type] = Number(part.value);
    }
    return Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second);
  };
}

/** Converts a wall-clock time, given as if it were UTC, in `timeZone` to the real instant. */
export function wallClockToInstant(wall: number, timeZone: string) {
  const clock = wallClock(timeZone);
  const offsetAt = (instant: number) => clock(instant) - Math.floor(instant / 1000) * 1000;
  const guess = wall - offsetAt(wall);
  return wall - offsetAt(guess);
}

function allDayKeys(event: Pick<IcsEvent, "startsAt" | "endsAt">) {
  const start = new Date(event.startsAt).toISOString().slice(0, 10);
  const end = new Date(event.endsAt || event.startsAt).toISOString().slice(0, 10);
  return { start, end: end > start ? end : shiftDateKey(start, 1) };
}

const valid = (event: Pick<IcsEvent, "startsAt">) => !Number.isNaN(Date.parse(event.startsAt));

/** Events that touch any day from `from` through `to` in `timeZone`, earliest first. */
export function eventsBetweenDays<T extends Pick<IcsEvent, "startsAt" | "endsAt" | "allDay">>(
  events: T[],
  from: string,
  to: string,
  timeZone: string,
): T[] {
  const clock = wallClock(isIanaTimeZone(timeZone) ? timeZone : "UTC");
  const dayOf = (instant: number) => new Date(clock(instant)).toISOString().slice(0, 10);
  return events
    .filter((event) => {
      if (!valid(event)) {
        return false;
      }
      if (event.allDay) {
        const { start, end } = allDayKeys(event);
        return start <= to && end > from;
      }
      const start = Date.parse(event.startsAt);
      const end = Date.parse(event.endsAt);
      // The end is exclusive, so an event ending at midnight stays on the earlier day.
      const last = end > start ? end - 1 : start;
      return dayOf(start) <= to && dayOf(last) >= from;
    })
    .sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt));
}

function escapeText(value: string) {
  return value
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\r\n|\r|\n/g, "\\n");
}

/** RFC 5545 limits each line to 75 octets. */
function fold(line: string) {
  const encoder = new TextEncoder();
  let out = "";
  let size = 0;
  for (const char of line) {
    const bytes = encoder.encode(char).length;
    if (size + bytes > 75) {
      out += "\r\n ";
      size = 1;
    }
    out += char;
    size += bytes;
  }
  return out;
}

const icsTime = (instant: number) => `${new Date(instant).toISOString().slice(0, 19).replace(/[-:]/g, "")}Z`;
const icsDate = (key: string) => key.replace(/-/g, "");

function eventLines(event: IcsEvent, stamp: string) {
  const lines = ["BEGIN:VEVENT", `UID:${escapeText(event.id)}@familyis.life`, `DTSTAMP:${stamp}`];
  if (event.allDay) {
    const { start, end } = allDayKeys(event);
    lines.push(`DTSTART;VALUE=DATE:${icsDate(start)}`, `DTEND;VALUE=DATE:${icsDate(end)}`);
  } else {
    const start = Date.parse(event.startsAt);
    const end = Date.parse(event.endsAt);
    lines.push(`DTSTART:${icsTime(start)}`);
    // DTEND must follow DTSTART. Leaving it out marks a single moment.
    if (end - start >= 1000) {
      lines.push(`DTEND:${icsTime(end)}`);
    }
  }
  lines.push(`SUMMARY:${escapeText(event.title)}`);
  if (event.location) {
    lines.push(`LOCATION:${escapeText(event.location)}`);
  }
  if (event.description) {
    lines.push(`DESCRIPTION:${escapeText(event.description)}`);
  }
  if (event.visibility === "private" || event.visibility === "confidential") {
    lines.push(`CLASS:${event.visibility.toUpperCase()}`);
  }
  if (event.status === "tentative") {
    lines.push("STATUS:TENTATIVE");
  }
  lines.push("END:VEVENT");
  return lines;
}

/** An iCalendar (RFC 5545) document. */
export function buildIcs(events: IcsEvent[], now = new Date()) {
  const stamp = icsTime(now.getTime());
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Family//Family Calendar//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    ...events.filter(valid).flatMap((event) => eventLines(event, stamp)),
    "END:VCALENDAR",
  ];
  return lines.map((line) => `${fold(line)}\r\n`).join("");
}

export function eventIcsFilename(title: string) {
  const slug = title
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .slice(0, 60)
    .replace(/^-+|-+$/g, "");
  return `${slug || "event"}.ics`;
}

export function rangeIcsFilename(from: string, to: string) {
  return from === to ? `calendar-${from}.ics` : `calendar-${from}-to-${to}.ics`;
}

export function calendarExportPath(familyId: string, selection: CalendarExportSelection) {
  const query = new URLSearchParams(selection);
  return `/api/v1/families/${encodeURIComponent(familyId)}/calendar/export?${query}`;
}
