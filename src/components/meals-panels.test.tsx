/**
 * @jest-environment jsdom
 */
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MealsPanel } from "./meals-panel";
import { MealsSettingsPanel } from "./meals-settings-panel";

const mockCreateRuleSet = jest.fn(async () => undefined);
const mockUpdateRuleSet = jest.fn(async () => undefined);
const mockSetPlan = jest.fn(async () => undefined);

const mockBase = { familyId: "family_1", daysOfWeek: [], requiresPermission: false, birthdayOnly: false };
const mockRuleSets = [
  { ...mockBase, id: "set_1", name: "Weekday", isDefault: true, instructions: "Include a vegetable." },
  { ...mockBase, id: "set_2", name: "Weekend", isDefault: false, instructions: "Have fun." },
  { ...mockBase, id: "set_3", name: "Free", isDefault: false, instructions: "" },
];
const mockMeal = {
  id: "meal_1",
  familyId: "family_1",
  name: "Tacos",
  status: "accepted",
  ruleSetId: "set_1",
  createdByPersonId: "person_1",
  createdByName: "Ada",
  acceptedByPersonId: "person_1",
  acceptedAt: null,
  items: [{ id: "item_1", mealId: "meal_1", name: "Beef" }],
  createdAt: "",
  updatedAt: "",
};
const mockOverview = {
  canManage: true,
  defaultRuleSetId: "set_1",
  ruleSets: mockRuleSets,
  meals: [mockMeal, { ...mockMeal, id: "meal_2", name: "Pizza", status: "pending", ruleSetId: "set_2" }],
  plans: [],
  grants: [],
};
const mockMembers = [{ personId: "person_1", kinship: "mother", person: { birthDate: null } }];

jest.mock("../hooks/use-families", () => ({
  useDefaultFamily: () => ({ data: { id: "family_1", name: "Lovelace" }, isLoading: false }),
  useFamilyMembers: () => ({ data: mockMembers, isLoading: false }),
}));
jest.mock("../hooks/use-me", () => ({
  useMe: () => ({ data: { person: { id: "person_1" } } }),
}));
jest.mock("../hooks/use-meals", () => {
  const mutation = (mutateAsync: unknown = jest.fn()) => () => ({ mutateAsync, mutate: jest.fn(), isPending: false });
  return {
    useMealRuleSets: () => ({ data: mockRuleSets, isLoading: false }),
    useMealsOverview: () => ({ data: mockOverview, isLoading: false, isError: false }),
    useCreateMealRuleSet: mutation((...args: []) => mockCreateRuleSet(...args)),
    useUpdateMealRuleSet: mutation((...args: []) => mockUpdateRuleSet(...args)),
    useSetMealPlan: mutation((...args: []) => mockSetPlan(...args)),
    useDeleteMealRuleSet: mutation(),
    useAcceptMeal: mutation(),
    useClearMealPlan: mutation(),
    useCreateMeal: mutation(),
    useGrantMealRuleSet: mutation(),
    useRejectMeal: mutation(),
    useUpdateMeal: mutation(),
  };
});

beforeEach(() => jest.clearAllMocks());

describe("MealsSettingsPanel", () => {
  it("creates and edits rule sets with plain text instructions", async () => {
    render(<MealsSettingsPanel />);
    expect(screen.getByText("Include a vegetable.")).toBeInTheDocument();
    expect(screen.getByText("No instructions")).toBeInTheDocument();

    const instructions = screen.getByLabelText("Instructions");
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Sunday" } });
    fireEvent.change(instructions, { target: { value: "Roast.\nDessert is fine." } });
    fireEvent.click(screen.getByRole("button", { name: "Create rule set" }));
    await waitFor(() =>
      expect(mockCreateRuleSet).toHaveBeenCalledWith(
        expect.objectContaining({ name: "Sunday", instructions: "Roast.\nDessert is fine." }),
      ),
    );
    await waitFor(() => expect(instructions).toHaveValue(""));

    fireEvent.click(screen.getAllByRole("button", { name: "Edit" })[0]!);
    expect(instructions).toHaveValue("Include a vegetable.");
    fireEvent.change(instructions, { target: { value: "Include fruit." } });
    fireEvent.click(screen.getByRole("button", { name: "Save rule set" }));
    await waitFor(() =>
      expect(mockUpdateRuleSet).toHaveBeenCalledWith({
        ruleSetId: "set_1",
        input: expect.objectContaining({ instructions: "Include fruit." }),
      }),
    );
  });
});

describe("MealsPanel", () => {
  it("shows the chosen instructions and keeps any catalog meal selected", async () => {
    render(<MealsPanel />);
    fireEvent.click(screen.getAllByRole("button", { name: "Choose meal" })[0]!);
    const dialog = within(screen.getByRole("dialog"));
    expect(dialog.getByText("Include a vegetable.")).toBeInTheDocument();

    fireEvent.change(dialog.getByLabelText("Meal"), { target: { value: "meal_1" } });
    fireEvent.change(dialog.getByLabelText("Rule set"), { target: { value: "set_2" } });
    expect(dialog.getByText("Have fun.")).toBeInTheDocument();
    expect(dialog.getByLabelText("Meal")).toHaveValue("meal_1");

    fireEvent.click(dialog.getByRole("button", { name: "Save" }));
    await waitFor(() =>
      expect(mockSetPlan).toHaveBeenCalledWith(expect.objectContaining({ mealId: "meal_1", ruleSetId: "set_2" })),
    );
  });

  it("shows the instructions beside a suggestion waiting for review", () => {
    render(<MealsPanel />);
    fireEvent.click(screen.getByRole("button", { name: "Suggestions (1)" }));
    expect(screen.getByText("Weekend instructions")).toBeInTheDocument();
  });
});
