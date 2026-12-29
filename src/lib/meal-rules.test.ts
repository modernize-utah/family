import { birthdaysOnDate, chooseRuleSet, mealWeekKeys, ruleSetAvailableOnDate } from "@/lib/meal-rules";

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

describe("meal planning helpers", () => {
  it("runs the meal week from Monday through Sunday", () => {
    for (const day of [new Date(2026, 11, 28), new Date(2026, 11, 30), new Date(2027, 0, 3)]) {
      const week = mealWeekKeys(day);
      expect(week).toHaveLength(7);
      expect(week[0]).toBe("2026-12-28");
      expect(week[6]).toBe("2027-01-03");
    }
  });

  it("prefers the meal's rule set, then the default, then any set", () => {
    const base = { daysOfWeek: [], requiresPermission: false, birthdayOnly: false };
    const other = { ...base, id: "other", isDefault: false };
    const main = { ...base, id: "main", isDefault: true };
    expect(chooseRuleSet([main, other], "other")).toBe(other);
    expect(chooseRuleSet([other, main], "missing")).toBe(main);
    expect(chooseRuleSet([other], "main")).toBe(other);
    expect(chooseRuleSet([], "main")).toBeNull();
  });
});
