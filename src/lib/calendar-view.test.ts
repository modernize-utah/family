import {
  calendarPath,
  eventOccursOnDay,
  isCalendarView,
  monthDays,
  parseDateKey,
  setMonthYear,
  shiftCursor,
  startOfWeek,
  viewTitle,
  visibleRange,
  weekDays,
  yearMonths,
  yearOptions,
} from "./calendar-view";

describe("calendar view helpers", () => {
  it("pads a month grid to full weeks starting on Sunday", () => {
    const days = monthDays(new Date(2026, 11, 28));
    expect(days[0].getDay()).toBe(0);
    expect(days.length % 7).toBe(0);
    expect(days.some((day) => day.getMonth() === 11 && day.getDate() === 1)).toBe(true);
    expect(days.some((day) => day.getMonth() === 11 && day.getDate() === 31)).toBe(true);
  });

  it("returns the Sunday-through-Saturday week for a date", () => {
    const days = weekDays(new Date(2026, 11, 28));
    expect(days).toHaveLength(7);
    expect(startOfWeek(new Date(2026, 11, 28)).getDate()).toBe(27);
    expect(days[0].getDate()).toBe(27);
    expect(days[6].getDate()).toBe(2);
    expect(days[6].getMonth()).toBe(0);
  });

  it("clamps the day when jumping to a shorter month", () => {
    const next = setMonthYear(new Date(2026, 0, 31), 2026, 1);
    expect(next.getFullYear()).toBe(2026);
    expect(next.getMonth()).toBe(1);
    expect(next.getDate()).toBe(28);
  });

  it("moves by month, week, or day", () => {
    const cursor = new Date(2026, 11, 28);
    expect(shiftCursor(cursor, "month", 1).getMonth()).toBe(0);
    expect(shiftCursor(cursor, "week", 1).getDate()).toBe(4);
    expect(shiftCursor(cursor, "day", -1).getDate()).toBe(27);
    expect(shiftCursor(cursor, "year", 1).getFullYear()).toBe(2027);
  });

  it("lists the twelve months of a year", () => {
    const months = yearMonths(2026);
    expect(months).toHaveLength(12);
    expect(months[0].getMonth()).toBe(0);
    expect(months[11].getMonth()).toBe(11);
  });

  it("places all-day events on each covered date and skips the exclusive end", () => {
    const event = {
      startsAt: "2026-12-28T00:00:00.000Z",
      endsAt: "2026-12-30T00:00:00.000Z",
      allDay: true,
    };
    expect(eventOccursOnDay(event, new Date(2026, 11, 28))).toBe(true);
    expect(eventOccursOnDay(event, new Date(2026, 11, 29))).toBe(true);
    expect(eventOccursOnDay(event, new Date(2026, 11, 30))).toBe(false);
  });

  it("places overnight timed events on both days", () => {
    const event = {
      startsAt: new Date(2026, 11, 28, 22, 0).toISOString(),
      endsAt: new Date(2026, 11, 29, 1, 0).toISOString(),
      allDay: false,
    };
    expect(eventOccursOnDay(event, new Date(2026, 11, 28))).toBe(true);
    expect(eventOccursOnDay(event, new Date(2026, 11, 29))).toBe(true);
    expect(eventOccursOnDay(event, new Date(2026, 11, 30))).toBe(false);
  });

  it("includes the selected year in the year dropdown range", () => {
    const years = yearOptions(2010, new Date(2026, 11, 28));
    expect(years[0]).toBe(2010);
    expect(years.at(-1)).toBe(2036);
  });

  it("parses a local date key and builds a calendar path", () => {
    const date = parseDateKey("2026-12-30");
    expect(date?.getFullYear()).toBe(2026);
    expect(date?.getMonth()).toBe(11);
    expect(date?.getDate()).toBe(30);
    expect(parseDateKey("2026-02-31")).toBeNull();
    expect(isCalendarView("week")).toBe(true);
    expect(isCalendarView("year")).toBe(true);
    expect(isCalendarView("agenda")).toBe(false);
    expect(calendarPath("day", new Date(2026, 11, 30))).toBe("/calendar/day/2026-12-30");
    expect(calendarPath("year", new Date(2026, 11, 30))).toBe("/calendar/year/2026-12-30");
  });

  it("describes the visible range for each view", () => {
    const cursor = new Date(2026, 11, 28);
    expect(viewTitle(cursor, "month")).toMatch(/Monday, December 28, 2026/);
    expect(viewTitle(cursor, "year")).toBe("2026");
    expect(visibleRange(cursor, "day").start.getDate()).toBe(28);
    expect(visibleRange(cursor, "week").start.getDate()).toBe(27);
    expect(visibleRange(cursor, "year").start.getMonth()).toBe(0);
  });
});
