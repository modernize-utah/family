/**
 * @jest-environment jsdom
 */
import { render, screen } from "@testing-library/react";
import { MealBuilderDialog } from "./meal-builder-dialog";

const weekday = {
  id: "mrset_weekday",
  familyId: "family_1",
  name: "Weekday",
  isDefault: true,
  daysOfWeek: [1, 2, 3, 4, 5],
  requiresPermission: false,
  birthdayOnly: false,
  rules: [
    { id: "r1", familyId: "family_1", ruleSetId: "mrset_weekday", kind: "require" as const, label: "protein source" },
    { id: "r2", familyId: "family_1", ruleSetId: "mrset_weekday", kind: "forbid" as const, label: "dessert" },
  ],
};

describe("MealBuilderDialog", () => {
  it("keeps submit disabled until requirements are met", () => {
    render(
      <MealBuilderDialog
        open
        onOpenChange={() => undefined}
        ruleSets={[weekday]}
        defaultRuleSetId={weekday.id}
        canChooseRuleSet={false}
        saving={false}
        onSave={async () => undefined}
      />,
    );

    expect(screen.getByRole("button", { name: "Submit suggestion" })).toBeDisabled();
    expect(screen.getByText("Must include")).toBeInTheDocument();
    expect(screen.getAllByText("protein source").length).toBeGreaterThan(0);
  });
});
