import { googleEventTimes, googleWriteBody, redactCalendarEvent } from "@/server/calendar/event-map";
import type { CalendarEventRecord } from "@/server/calendar/types";

const event: CalendarEventRecord = {
  id: "evt_1",
  familyId: "fam_1",
  sourceId: "src_1",
  googleEventId: "g_1",
  googleRecurringEventId: null,
  etag: "etag",
  title: "Therapy",
  description: "Bring forms",
  location: "Clinic",
  startsAt: "2026-12-28T16:00:00.000Z",
  endsAt: "2026-12-28T17:00:00.000Z",
  allDay: false,
  timeZone: "America/Denver",
  visibility: "private",
  status: "confirmed",
  createdByPersonId: "person_owner",
  destination: "personal",
};

describe("calendar event mapping", () => {
  it("maps timed and all-day Google events", () => {
    expect(
      googleEventTimes({
        id: "1",
        start: { dateTime: "2026-12-28T09:00:00-07:00", timeZone: "America/Denver" },
        end: { dateTime: "2026-12-28T10:00:00-07:00", timeZone: "America/Denver" },
      }),
    ).toMatchObject({ allDay: false, timeZone: "America/Denver" });

    expect(
      googleEventTimes({
        id: "2",
        start: { date: "2026-12-28" },
        end: { date: "2026-12-29" },
      }),
    ).toMatchObject({ allDay: true });
  });

  it("shows private Google events as busy to other family members", () => {
    const visible = redactCalendarEvent(event, {
      viewerPersonId: "person_other",
      ownerPersonId: "person_owner",
      sourceLabel: "Jason",
      canEdit: true,
    });
    expect(visible.busyOnly).toBe(true);
    expect(visible.title).toBe("Busy");
    expect(visible.description).toBe("");
    expect(visible.location).toBe("");
    expect(visible.canEdit).toBe(false);
  });

  it("keeps private event details for the calendar owner", () => {
    const visible = redactCalendarEvent(event, {
      viewerPersonId: "person_owner",
      ownerPersonId: "person_owner",
      sourceLabel: "Jason",
      canEdit: true,
    });
    expect(visible.busyOnly).toBe(false);
    expect(visible.title).toBe("Therapy");
    expect(visible.canEdit).toBe(true);
  });

  it("builds Google write bodies for all-day events", () => {
    expect(
      googleWriteBody({
        title: "Holiday",
        description: "",
        location: "",
        startsAt: "2026-12-25T00:00:00.000Z",
        endsAt: "2026-12-26T00:00:00.000Z",
        allDay: true,
        timeZone: "UTC",
      }),
    ).toEqual({
      summary: "Holiday",
      description: "",
      location: "",
      start: { date: "2026-12-25" },
      end: { date: "2026-12-26" },
    });
  });
});
