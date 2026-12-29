import {
  birthdaysOnDate,
  mealSatisfiesRuleSet,
  ruleSetAvailableOnDate,
} from "@/lib/meal-rules";

const weekdayRules = [
  { kind: "require", label: "protein source" },
  { kind: "require", label: "vegetable source" },
  { kind: "forbid", label: "dessert" },
];

describe("mealSatisfiesRuleSet", () => {
  it("requires tagged items and forbid confirmations", () => {
    expect(
      mealSatisfiesRuleSet(
        {
          items: [
            { name: "Chicken", requirementLabel: "protein source" },
            { name: "Salad", requirementLabel: "vegetable source" },
          ],
          forbidChecks: ["dessert"],
        },
        weekdayRules,
      ),
    ).toBe(true);
  });

  it("rejects a meal that is missing a required tag", () => {
    expect(
      mealSatisfiesRuleSet(
        {
          items: [{ name: "Chicken", requirementLabel: "protein source" }],
          forbidChecks: ["dessert"],
        },
        weekdayRules,
      ),
    ).toBe(false);
  });

  it("lets a stricter meal satisfy a looser rule set", () => {
    expect(
      mealSatisfiesRuleSet(
        {
          items: [
            { name: "Chicken", requirementLabel: "Protein Source" },
            { name: "Salad", requirementLabel: "vegetable source" },
          ],
          forbidChecks: ["dessert"],
        },
        [
          { kind: "require", label: "protein source" },
          { kind: "require", label: "vegetable source" },
        ],
      ),
    ).toBe(true);
  });
});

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
