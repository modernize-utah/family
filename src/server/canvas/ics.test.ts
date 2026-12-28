import { parseIcsEvents } from "@/server/canvas/ics";

describe("parseIcsEvents", () => {
  it("parses timed and all-day Canvas events", () => {
    const events = parseIcsEvents(`BEGIN:VCALENDAR
BEGIN:VEVENT
UID:assignment-1
SUMMARY:Essay
DTSTART:20261228T150000Z
DTEND:20261228T160000Z
URL:https://school.instructure.com/courses/1/assignments/2
END:VEVENT
BEGIN:VEVENT
UID:holiday
SUMMARY:Break
DTSTART;VALUE=DATE:20261229
DTEND;VALUE=DATE:20261230
END:VEVENT
END:VCALENDAR`);
    expect(events).toHaveLength(2);
    expect(events[0]).toMatchObject({ uid: "assignment-1", title: "Essay", allDay: false });
    expect(events[1]).toMatchObject({ uid: "holiday", title: "Break", allDay: true });
  });
});
