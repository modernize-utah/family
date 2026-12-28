import type { ParsedIcsEvent } from "@/server/canvas/types";

function unfoldIcs(raw: string): string {
  return raw.replace(/\r\n/g, "\n").replace(/\n[ \t]/g, "");
}

function unescapeIcs(value: string): string {
  return value
    .replace(/\\n/gi, "\n")
    .replace(/\\,/g, ",")
    .replace(/\\;/g, ";")
    .replace(/\\\\/g, "\\");
}

function parseIcsDate(value: string, params: string): { date: Date; allDay: boolean } | null {
  const allDay = /VALUE=DATE(?!-TIME)/i.test(params) || /^\d{8}$/.test(value);
  if (allDay) {
    const year = Number(value.slice(0, 4));
    const month = Number(value.slice(4, 6));
    const day = Number(value.slice(6, 8));
    const date = new Date(Date.UTC(year, month - 1, day));
    return Number.isNaN(date.getTime()) ? null : { date, allDay: true };
  }
  const match = value.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(Z)?$/);
  if (!match) {
    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? null : { date: parsed, allDay: false };
  }
  const date = new Date(
    Date.UTC(
      Number(match[1]),
      Number(match[2]) - 1,
      Number(match[3]),
      Number(match[4]),
      Number(match[5]),
      Number(match[6]),
    ),
  );
  return Number.isNaN(date.getTime()) ? null : { date, allDay: false };
}

export function parseIcsEvents(raw: string): ParsedIcsEvent[] {
  const lines = unfoldIcs(raw).split("\n");
  const events: ParsedIcsEvent[] = [];
  let current: Record<string, { params: string; value: string }> | null = null;

  for (const line of lines) {
    if (line === "BEGIN:VEVENT") {
      current = {};
      continue;
    }
    if (line === "END:VEVENT") {
      if (current) {
        const start = current.DTSTART ? parseIcsDate(current.DTSTART.value, current.DTSTART.params) : null;
        if (start) {
          const end = current.DTEND ? parseIcsDate(current.DTEND.value, current.DTEND.params) : null;
          const endsAt = end?.date ?? new Date(start.date.getTime() + (start.allDay ? 24 * 60 * 60 * 1000 : 60 * 60 * 1000));
          const uid = current.UID?.value || `${current.SUMMARY?.value ?? "event"}:${start.date.toISOString()}`;
          events.push({
            uid,
            title: unescapeIcs(current.SUMMARY?.value ?? "Canvas event"),
            description: unescapeIcs(current.DESCRIPTION?.value ?? ""),
            location: unescapeIcs(current.LOCATION?.value ?? ""),
            startsAt: start.date,
            endsAt,
            allDay: start.allDay,
            htmlUrl: current.URL?.value ?? "",
          });
        }
      }
      current = null;
      continue;
    }
    if (!current) {
      continue;
    }
    const split = line.indexOf(":");
    if (split < 0) {
      continue;
    }
    const left = line.slice(0, split);
    const value = line.slice(split + 1);
    const [name, ...paramParts] = left.split(";");
    current[name.toUpperCase()] = { params: paramParts.join(";"), value };
  }

  return events;
}

export function icsEventLooksLikeAssignment(event: ParsedIcsEvent): boolean {
  const haystack = `${event.title} ${event.description} ${event.htmlUrl}`.toLowerCase();
  return haystack.includes("assignment") || haystack.includes("/assignments/");
}
