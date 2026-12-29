import { isIanaTimeZone } from "@/lib/assignment-schedule";
import { buildIcs, eventIcsFilename, eventsBetweenDays, parseUtcDateKey, rangeIcsFilename } from "@/lib/calendar-ics";
import type { VisibleCalendarEvent } from "@/server/calendar/types";
import { NotFoundError, ValidationError } from "@/server/tenancy/errors";

type ExportQuery = { eventId?: string; from?: string; to?: string; timeZone?: string };

/** Checks an export request and returns a function that builds the file from the caller's visible events. */
export function planCalendarExport(query: ExportQuery) {
  const eventId = query.eventId?.trim();
  const from = query.from?.trim();
  const to = query.to?.trim() || from;
  const timeZone = query.timeZone?.trim() || "UTC";

  if (eventId) {
    if (from || to) {
      throw new ValidationError("Choose one event or a date range, not both");
    }
    return (events: VisibleCalendarEvent[]) => {
      const event = events.find((item) => item.id === eventId);
      if (!event) {
        throw new NotFoundError("Event not found");
      }
      return { filename: eventIcsFilename(event.title), ics: buildIcs([event]) };
    };
  }
  if (!from || !to) {
    throw new ValidationError("Choose an event or a date to export");
  }
  if (!parseUtcDateKey(from) || !parseUtcDateKey(to)) {
    throw new ValidationError("Dates must be in YYYY-MM-DD form");
  }
  if (to < from) {
    throw new ValidationError("The last day must be on or after the first day");
  }
  if (!isIanaTimeZone(timeZone)) {
    throw new ValidationError("Choose a valid time zone");
  }
  return (events: VisibleCalendarEvent[]) => ({
    filename: rangeIcsFilename(from, to),
    ics: buildIcs(eventsBetweenDays(events, from, to, timeZone)),
  });
}
