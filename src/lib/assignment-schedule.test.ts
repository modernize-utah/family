import { isReminderActive, nextOccurrence, reminderDueAt, zonedLocalToUtc } from "./assignment-schedule";

describe("assignment schedule", () => {
  it("rolls a Tuesday night assignment forward one week", () => {
    const timeZone = "America/Denver";
    const deadline = zonedLocalToUtc(2026, 12, 29, 20, 0, timeZone);
    const next = nextOccurrence({
      deadline,
      cadence: "weekly",
      weekday: 2,
      time: "20:00",
      timeZone,
      now: deadline,
    });
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone,
      weekday: "short",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(next);
    const read = (type: Intl.DateTimeFormatPartTypes) => parts.find((part) => part.type === type)?.value;
    expect(read("weekday")).toBe("Tue");
    expect(read("hour")).toBe("20");
    expect(read("minute")).toBe("00");
    expect(read("month")).toBe("01");
    expect(read("day")).toBe("05");
  });

  it("treats a reminder as active once the lead time has passed", () => {
    const deadline = new Date("2026-12-29T03:00:00.000Z");
    expect(reminderDueAt(deadline, 60).toISOString()).toBe("2026-12-29T02:00:00.000Z");
    expect(
      isReminderActive({
        deadline,
        reminderBeforeMinutes: 60,
        reminderDismissedAt: null,
        status: "unseen",
        now: new Date("2026-12-29T02:00:00.000Z"),
      }),
    ).toBe(true);
    expect(
      isReminderActive({
        deadline,
        reminderBeforeMinutes: 60,
        reminderDismissedAt: "2026-12-29T02:01:00.000Z",
        status: "acknowledged",
        now: new Date("2026-12-29T02:05:00.000Z"),
      }),
    ).toBe(false);
  });
});
