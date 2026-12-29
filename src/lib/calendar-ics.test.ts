import { buildIcs, eventIcsFilename, eventsBetweenDays, wallClockToInstant } from "@/lib/calendar-ics";
import { planCalendarExport } from "@/server/calendar/export";
import type { VisibleCalendarEvent } from "@/server/calendar/types";
import { parseIcsEvents } from "@/server/canvas/ics";

const event: VisibleCalendarEvent = {
  id: "e1",
  familyId: "f",
  sourceId: "s",
  title: "Dinner, games; fun",
  description: "Line one\r\nEND:VEVENT",
  location: "Home",
  // 7pm on Dec 29 in Denver, already Dec 30 in UTC.
  startsAt: "2026-12-30T02:00:00.000Z",
  endsAt: "2026-12-30T03:00:00.000Z",
  allDay: false,
  timeZone: "America/Denver",
  visibility: "default",
  status: "confirmed",
  destination: "family",
  sourceLabel: "Family calendar",
  ownerPersonId: "p",
  busyOnly: false,
  canEdit: true,
};
const holiday = { ...event, id: "e2", title: "Holiday", allDay: true, startsAt: "2026-12-24T00:00:00.000Z", endsAt: "2026-12-26T00:00:00.000Z" };

describe("buildIcs", () => {
  it("writes a valid calendar that round-trips", () => {
    const ics = buildIcs([event, holiday], new Date("2026-12-01T00:00:00Z"));
    expect(ics.startsWith("BEGIN:VCALENDAR\r\nVERSION:2.0\r\n")).toBe(true);
    expect(ics.endsWith("END:VCALENDAR\r\n")).toBe(true);
    expect(ics).toContain("UID:e1@familyis.life\r\nDTSTAMP:20261201T000000Z\r\nDTSTART:20261230T020000Z\r\nDTEND:20261230T030000Z\r\n");
    expect(ics).toContain("SUMMARY:Dinner\\, games\\; fun\r\n");
    expect(ics).toContain("DTSTART;VALUE=DATE:20261224\r\nDTEND;VALUE=DATE:20261226\r\n");
    const parsed = parseIcsEvents(ics);
    expect(parsed).toHaveLength(2);
    expect(parsed[0]).toMatchObject({ title: event.title, description: "Line one\nEND:VEVENT", location: "Home" });
  });

  it("folds long lines without splitting characters", () => {
    const title = "🎂 Party ".repeat(30);
    const ics = buildIcs([{ ...event, title }]);
    for (const line of ics.split("\r\n")) {
      expect(Buffer.byteLength(line)).toBeLessThanOrEqual(75);
    }
    expect(parseIcsEvents(ics)[0].title).toBe(title);
  });

  it("handles moments, private events, and zero-day all-day events", () => {
    expect(buildIcs([{ ...event, endsAt: event.startsAt, visibility: "private" }])).not.toContain("DTEND");
    expect(buildIcs([{ ...event, visibility: "private" }])).toContain("CLASS:PRIVATE");
    expect(buildIcs([{ ...holiday, endsAt: holiday.startsAt }])).toContain("DTEND;VALUE=DATE:20261225");
  });

  it("makes safe filenames", () => {
    expect(eventIcsFilename('Café "Night"')).toBe("cafe-night.ics");
    expect(eventIcsFilename("🎂")).toBe("event.ics");
  });
});

describe("eventsBetweenDays", () => {
  const ids = (events: VisibleCalendarEvent[], from: string, to = from, zone = "America/Denver") =>
    eventsBetweenDays(events, from, to, zone).map((item) => item.id);

  it("uses the caller's time zone", () => {
    expect(ids([event], "2026-12-29")).toEqual(["e1"]);
    expect(ids([event], "2026-12-30")).toEqual([]);
    expect(ids([event], "2026-12-30", "2026-12-30", "UTC")).toEqual(["e1"]);
  });

  it("treats ends as exclusive and includes overlaps once", () => {
    expect(ids([holiday], "2026-12-25")).toEqual(["e2"]);
    expect(ids([holiday], "2026-12-26")).toEqual([]);
    expect(ids([event, holiday], "2026-12-25", "2026-12-31")).toEqual(["e2", "e1"]);
    const late = { ...event, endsAt: "2026-12-30T07:00:00.000Z" };
    expect(ids([late], "2026-12-30")).toEqual([]);
    expect(ids([{ ...event, endsAt: event.startsAt }], "2026-12-29")).toEqual(["e1"]);
  });

  it("converts wall-clock times across daylight saving", () => {
    expect(new Date(wallClockToInstant(Date.UTC(2026, 2, 8, 12), "America/Denver")).toISOString()).toBe("2026-03-08T18:00:00.000Z");
  });
});

describe("planCalendarExport", () => {
  it("rejects bad requests", () => {
    expect(() => planCalendarExport({})).toThrow();
    expect(() => planCalendarExport({ eventId: "e1", from: "2026-12-01" })).toThrow();
    expect(() => planCalendarExport({ from: "2026-02-30" })).toThrow();
    expect(() => planCalendarExport({ from: "2026-12-02", to: "2026-12-01" })).toThrow();
    expect(() => planCalendarExport({ from: "2026-12-01", timeZone: "Nowhere" })).toThrow();
  });

  it("exports a single day", () => {
    const file = planCalendarExport({ from: "2026-12-29", timeZone: "America/Denver" })([event, holiday]);
    expect(file.filename).toBe("calendar-2026-12-29.ics");
    expect(file.ics).toContain("UID:e1@");
    expect(file.ics).not.toContain("UID:e2@");
  });
});
