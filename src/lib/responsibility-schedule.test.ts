import { followingOccurrenceDate, nextMatchingDate, reminderOptionsFor, responsibilityDueAt } from "./responsibility-schedule";

describe("responsibility schedule", () => {
  const now = new Date("2026-12-28T18:00:00.000Z");

  it("fills the next weekly date that matches the chosen weekday", () => {
    expect(
      nextMatchingDate({
        interval: "weekly",
        whenValue: 1,
        timeZone: "UTC",
        now,
      }),
    ).toBe("2026-12-28");
    expect(
      nextMatchingDate({
        interval: "weekly",
        whenValue: 2,
        timeZone: "UTC",
        now,
      }),
    ).toBe("2026-12-29");
  });

  it("fills the next monthly day and yearly month", () => {
    expect(nextMatchingDate({ interval: "monthly", whenValue: 31, timeZone: "UTC", now })).toBe("2026-12-31");
    expect(nextMatchingDate({ interval: "monthly", whenValue: 5, timeZone: "UTC", now })).toBe("2027-01-05");
    expect(nextMatchingDate({ interval: "yearly", whenValue: 12, timeZone: "UTC", now })).toBe("2026-12-28");
    expect(nextMatchingDate({ interval: "yearly", whenValue: 1, timeZone: "UTC", now })).toBe("2027-01-01");
  });

  it("advances recurring next dates and builds reminder choices from When", () => {
    expect(followingOccurrenceDate({ interval: "weekly", whenValue: 1, nextDate: "2026-12-28" })).toBe("2027-01-04");
    expect(reminderOptionsFor({ interval: "once", whenValue: null, nextDate: null, deadline: null })).toEqual([]);
    expect(
      reminderOptionsFor({ interval: "once", whenValue: null, nextDate: null, deadline: "2026-12-30" }).map(
        (option) => option.label,
      ),
    ).toEqual(["1 day before", "3 days before", "1 week before"]);
    expect(
      reminderOptionsFor({
        interval: "daily",
        whenValue: 0,
        nextDate: "2026-12-29",
        deadline: null,
      }).map((option) => option.label),
    ).toEqual(["15 minutes before", "30 minutes before", "1 hour before"]);
    expect(
      responsibilityDueAt({
        interval: "daily",
        whenValue: 2,
        nextDate: "2026-12-28",
        deadline: null,
        timeZone: "UTC",
      })?.toISOString(),
    ).toBe("2026-12-28T19:00:00.000Z");
  });
});
