import { birthdaysOnDate, ruleSetAvailableOnDate } from "@/lib/meal-rules";

describe("ruleSetAvailableOnDate", () => {
  it("limits a set to listed weekdays", () => {
    expect(
      ruleSetAvailableOnDate(
        { daysOfWeek: [1, 2, 3, 4, 5], requiresPermission: false, birthdayOnly: false },
        "2026-12-28",
        { birthdayOnDate: false, granted: false },
      ),
    ).toBe(true);
    expect(
      ruleSetAvailableOnDate(
        { daysOfWeek: [1, 2, 3, 4, 5], requiresPermission: false, birthdayOnly: false },
        "2026-12-27",
        { birthdayOnDate: false, granted: false },
      ),
    ).toBe(false);
  });

  it("requires a birthday or a grant when those flags are set", () => {
    expect(birthdaysOnDate(["2014-12-28"], "2026-12-28")).toBe(true);
    expect(
      ruleSetAvailableOnDate(
        { daysOfWeek: [], requiresPermission: false, birthdayOnly: true },
        "2026-12-28",
        { birthdayOnDate: false, granted: false },
      ),
    ).toBe(false);
    expect(
      ruleSetAvailableOnDate(
        { daysOfWeek: [], requiresPermission: true, birthdayOnly: false },
        "2026-12-28",
        { birthdayOnDate: false, granted: true },
      ),
    ).toBe(true);
  });
});
