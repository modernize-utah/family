import type { CalendarEventRecord, GoogleEvent, VisibleCalendarEvent } from "@/server/calendar/types";

export function googleEventTimes(event: GoogleEvent): {
  startsAt: Date;
  endsAt: Date;
  allDay: boolean;
  timeZone: string;
} | null {
  const timeZone = event.start?.timeZone || event.end?.timeZone || "UTC";
  if (event.start?.date) {
    const startsAt = new Date(`${event.start.date}T00:00:00.000Z`);
    const endDate = event.end?.date || event.start.date;
    const endsAt = new Date(`${endDate}T00:00:00.000Z`);
    if (Number.isNaN(startsAt.getTime()) || Number.isNaN(endsAt.getTime())) {
      return null;
    }
    return { startsAt, endsAt, allDay: true, timeZone };
  }
  if (!event.start?.dateTime || !event.end?.dateTime) {
    return null;
  }
  const startsAt = new Date(event.start.dateTime);
  const endsAt = new Date(event.end.dateTime);
  if (Number.isNaN(startsAt.getTime()) || Number.isNaN(endsAt.getTime())) {
    return null;
  }
  return { startsAt, endsAt, allDay: false, timeZone };
}

export function isPrivateGoogleVisibility(visibility: string): boolean {
  return visibility === "private" || visibility === "confidential";
}

/** Groups events stored only in Family, so they get a stable color and filter like a synced calendar. */
export function localSourceId(destination: string, ownerPersonId: string) {
  return destination === "family" ? "local_family" : `local_${ownerPersonId}`;
}

export function redactCalendarEvent(
  event: CalendarEventRecord,
  input: {
    viewerPersonId: string;
    ownerPersonId: string;
    sourceLabel: string;
    canEdit: boolean;
  },
): VisibleCalendarEvent {
  const busyOnly = isPrivateGoogleVisibility(event.visibility) && input.viewerPersonId !== input.ownerPersonId;
  return {
    id: event.id,
    familyId: event.familyId,
    sourceId: event.sourceId ?? localSourceId(event.destination, input.ownerPersonId),
    title: busyOnly ? "Busy" : event.title || "Busy",
    description: busyOnly ? "" : event.description,
    location: busyOnly ? "" : event.location,
    startsAt: event.startsAt,
    endsAt: event.endsAt,
    allDay: event.allDay,
    timeZone: event.timeZone,
    visibility: event.visibility,
    status: event.status,
    destination: event.destination,
    sourceLabel: input.sourceLabel,
    ownerPersonId: input.ownerPersonId,
    busyOnly,
    canEdit: busyOnly ? false : input.canEdit,
  };
}

export function googleWriteBody(input: {
  title: string;
  description: string;
  location: string;
  startsAt: string;
  endsAt: string;
  allDay: boolean;
  timeZone: string;
}) {
  if (input.allDay) {
    return {
      summary: input.title,
      description: input.description,
      location: input.location,
      start: { date: input.startsAt.slice(0, 10) },
      end: { date: input.endsAt.slice(0, 10) },
    };
  }
  return {
    summary: input.title,
    description: input.description,
    location: input.location,
    start: { dateTime: input.startsAt, timeZone: input.timeZone },
    end: { dateTime: input.endsAt, timeZone: input.timeZone },
  };
}
