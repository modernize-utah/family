import { initialScrollMinute, layoutDayEvents, MIN_EVENT_MINUTES } from "@/lib/calendar-view";

const day = new Date(2026, 11, 29);
const at = (hour: number, minute = 0, date = 29) => new Date(2026, 11, date, hour, minute).toISOString();
const event = (id: string, startsAt: string, endsAt: string, allDay = false) => ({ id, startsAt, endsAt, allDay });
const summary = (events: ReturnType<typeof event>[]) =>
  layoutDayEvents(events, day).map((p) => [p.event.id, p.start, p.end, p.column, p.columns]);

describe("day timeline layout", () => {
  it("puts overlapping events side by side and reuses free columns", () => {
    expect(summary([event("a", at(9), at(11)), event("b", at(9, 30), at(10)), event("c", at(10), at(10, 30)), event("d", at(11), at(12))])).toEqual([
      ["a", 540, 660, 0, 2],
      ["b", 570, 600, 1, 2],
      ["c", 600, 630, 1, 2],
      ["d", 660, 720, 0, 1],
    ]);
  });

  it("clips at midnight and skips events that fill the day", () => {
    expect(summary([event("in", at(22, 0, 28), at(2)), event("out", at(23), at(1, 0, 30)), event("long", at(0, 0, 28), at(0, 0, 31))])).toEqual([
      ["in", 0, 120, 0, 1],
      ["out", 1380, 1440, 0, 1],
    ]);
  });

  it("gives short events a minimum height inside the day", () => {
    expect(summary([event("a", at(8), at(8))])).toEqual([["a", 480, 480 + MIN_EVENT_MINUTES, 0, 1]]);
    expect(summary([event("b", at(23, 55), at(23, 58))])).toEqual([["b", 1440 - MIN_EVENT_MINUTES, 1440, 0, 1]]);
  });

  it("chooses where to open", () => {
    const now = new Date(2026, 11, 29, 10);
    expect(initialScrollMinute([], day, now)).toBe(540);
    expect(initialScrollMinute([{ start: 480, end: 660 }], day, now)).toBe(450);
    expect(initialScrollMinute([{ start: 600, end: 660 }], new Date(2026, 11, 30), now)).toBe(570);
    expect(initialScrollMinute([], new Date(2026, 11, 30), now)).toBe(420);
    expect(initialScrollMinute([], day, now, 6)).toBe(360);
  });
});
