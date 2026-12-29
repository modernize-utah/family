/**
 * @jest-environment jsdom
 */
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MealBuilderDialog } from "./meal-builder-dialog";

const weekday = {
  id: "mrset_weekday",
  familyId: "family_1",
  name: "Weekday",
  isDefault: true,
  daysOfWeek: [1, 2, 3, 4, 5],
  requiresPermission: false,
  birthdayOnly: false,
  instructions: "Include a protein and a vegetable.",
};

describe("MealBuilderDialog", () => {
  it("shows the instructions and lets any meal with an item be submitted", async () => {
    const onSave = jest.fn(async () => undefined);
    render(
      <MealBuilderDialog
        open
        onOpenChange={() => undefined}
        ruleSets={[weekday]}
        defaultRuleSetId={weekday.id}
        canChooseRuleSet={false}
        saving={false}
        onSave={onSave}
      />,
    );

    expect(screen.getByText("Weekday instructions")).toBeInTheDocument();
    expect(screen.getByText(weekday.instructions)).toBeInTheDocument();

    const submit = screen.getByRole("button", { name: "Submit suggestion" });
    fireEvent.change(screen.getByLabelText("Meal name"), { target: { value: "Dessert night" } });
    expect(submit).toBeDisabled();

    const item = screen.getByLabelText("Add to this meal");
    fireEvent.change(item, { target: { value: "Cake" } });
    fireEvent.keyDown(item, { key: "Enter" });
    expect(screen.getByText("Cake")).toBeInTheDocument();
    fireEvent.change(item, { target: { value: "Ice cream" } });

    expect(submit).toBeEnabled();
    fireEvent.click(submit);
    await waitFor(() =>
      expect(onSave).toHaveBeenCalledWith({
        name: "Dessert night",
        ruleSetId: weekday.id,
        items: [{ name: "Cake" }, { name: "Ice cream" }],
        submit: true,
      }),
    );
  });

  it("hides the instructions box when the rule set has none", () => {
    render(
      <MealBuilderDialog
        open
        onOpenChange={() => undefined}
        ruleSets={[{ ...weekday, instructions: "" }]}
        defaultRuleSetId={weekday.id}
        canChooseRuleSet={false}
        saving={false}
        onSave={async () => undefined}
      />,
    );

    expect(screen.queryByText("Weekday instructions")).not.toBeInTheDocument();
  });

  it("adds several recipes and names the meal after the first", async () => {
    const onSave = jest.fn(async () => undefined);
    render(
      <MealBuilderDialog
        open
        onOpenChange={() => undefined}
        ruleSets={[]}
        defaultRuleSetId={null}
        canChooseRuleSet={false}
        saving={false}
        onSave={onSave}
        recipes={[
          { id: "r1", title: "Lasagna", shared: false, familyName: "A" },
          { id: "r2", title: "Salad", shared: true, familyName: "B" },
        ]}
      />,
    );
    fireEvent.change(screen.getByLabelText("Add a recipe"), { target: { value: "r1" } });
    fireEvent.change(screen.getByLabelText("Add a recipe"), { target: { value: "r2" } });
    expect(screen.getByLabelText("Meal name")).toHaveValue("Lasagna");
    fireEvent.click(screen.getByRole("button", { name: "Submit suggestion" }));
    await waitFor(() =>
      expect(onSave).toHaveBeenCalledWith(
        expect.objectContaining({
          name: "Lasagna",
          items: [
            { name: "Lasagna", recipeId: "r1" },
            { name: "Salad", recipeId: "r2" },
          ],
        }),
      ),
    );
  });
});
