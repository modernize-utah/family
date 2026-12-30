/**
 * @jest-environment jsdom
 */
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MealsPanel } from "./meals-panel";
import { MealsSettingsPanel } from "./meals-settings-panel";

const mockCalls: Record<string, jest.Mock> = {};
function mockCall(name: string) {
  mockCalls[name] ??= jest.fn(async () => undefined);
  return mockCalls[name];
}
const mockCreateRuleSet = mockCall("useCreateMealRuleSet");
const mockUpdateRuleSet = mockCall("useUpdateMealRuleSet");
const mockSetPlan = mockCall("useSetMealPlan");

const mockBase = { familyId: "family_1", daysOfWeek: [] as number[], requiresPermission: false, birthdayOnly: false };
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
const baseOverview = {
  canManage: true,
  viewerPersonId: "person_1",
  defaultRuleSetId: "set_1",
  ruleSets: mockRuleSets,
  meals: [mockMeal, { ...mockMeal, id: "meal_2", name: "Pizza", status: "pending", ruleSetId: "set_2" }],
  plans: [] as object[],
  grants: [],
  prepItems: [] as object[],
  requests: [] as object[],
};
let mockOverview = baseOverview;
const mockMembers = [
  { personId: "person_1", kinship: "mother", person: { birthDate: null, givenName: "Ada" } },
  { personId: "person_2", kinship: "son", person: { birthDate: null, givenName: "Ben" } },
];
let mockSearch = "";
let mockEvents: object[] = [];

jest.mock("next/navigation", () => ({
  useRouter: () => ({ replace: jest.fn() }),
  useSearchParams: () => new URLSearchParams(mockSearch),
}));
jest.mock("../hooks/use-families", () => ({
  useDefaultFamily: () => ({ data: { id: "family_1", name: "Lovelace" }, isLoading: false }),
  useFamilyMembers: () => ({ data: mockMembers, isLoading: false }),
}));
jest.mock("../hooks/use-me", () => ({
  useMe: () => ({ data: { person: { id: "person_1" } } }),
}));
jest.mock("../hooks/use-calendar", () => ({
  useCalendarEvents: () => ({ data: mockEvents, isLoading: false, isError: false }),
}));
jest.mock("../hooks/use-recipes", () => ({ useRecipes: () => ({ data: undefined }) }));
jest.mock("../hooks/use-meals", () => {
  const hooks: Record<string, unknown> = {
    __esModule: true,
    useMealRuleSets: () => ({ data: mockRuleSets, isLoading: false }),
    useMealsOverview: () => ({ data: mockOverview, isLoading: false, isError: false }),
  };
  return new Proxy(hooks, {
    get: (target, name: string) =>
      target[name] ?? (() => ({ mutateAsync: mockCall(name), mutate: mockCall(name), isPending: false })),
  });
});

beforeEach(() => {
  jest.clearAllMocks();
  mockOverview = baseOverview;
  mockSearch = "";
  mockEvents = [];
});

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
  const monday = "2026-12-28";
  const tuesday = "2026-12-29";
  const plan = { id: "plan_1", date: monday, slot: "dinner", mealId: "meal_1", mealName: "Tacos", ruleSetId: "set_1" };
  const request = {
    id: "mreq_1",
    familyId: "family_1",
    requestedByPersonId: "person_1",
    requestedByName: "Ada",
    requestedOfPersonId: "person_2",
    requestedOfName: "Ben",
    date: tuesday,
    note: "Something warm",
    status: "open",
    mealId: null,
  };
  const day = (date: string) => screen.getByTestId(`day-${date}`);
  const details = () => within(screen.getByRole("region", { name: "Day details" }));
  const pickTacos = () => fireEvent.click(screen.getByRole("button", { name: /^Tacos/ }));

  beforeEach(() => {
    jest.useFakeTimers({ now: new Date(2026, 11, 29, 12), doNotFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "queueMicrotask", "nextTick", "setImmediate", "requestAnimationFrame"] });
  });
  afterEach(() => jest.useRealTimers());

  it("shows a Monday-start dinner week without catalog or meal type options", () => {
    mockOverview = { ...baseOverview, plans: [{ ...plan, slot: "lunch" }] };
    render(<MealsPanel />);
    const days = screen.getAllByTestId(/^day-/);
    expect(days[0]).toHaveAttribute("data-testid", `day-${monday}`);
    expect(days[6]).toHaveAttribute("data-testid", "day-2027-01-03");
    expect(screen.queryByRole("button", { name: "Catalog" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Lunch" })).not.toBeInTheDocument();
    expect(screen.getByTestId("catalog-meal_1")).toBeInTheDocument();
  });

  it("assigns a selected meal with the Assign button", async () => {
    render(<MealsPanel />);
    pickTacos();
    expect(screen.getAllByRole("button", { name: /^Assign Tacos/ })).toHaveLength(7);
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("button", { name: /^Assign Tacos/ })).not.toBeInTheDocument();
    pickTacos();
    fireEvent.click(within(day(tuesday)).getByRole("button", { name: /^Assign Tacos/ }));
    await waitFor(() =>
      expect(mockSetPlan).toHaveBeenCalledWith({ date: tuesday, slot: "dinner", mealId: "meal_1", ruleSetId: "set_1" }),
    );
  });

  it("assigns a meal dragged onto a day", async () => {
    render(<MealsPanel />);
    const store: Record<string, string> = {};
    const dataTransfer = { setData: (k: string, v: string) => (store[k] = v), getData: (k: string) => store[k] };
    fireEvent.dragStart(screen.getByTestId("catalog-meal_1"), { dataTransfer });
    fireEvent.dragOver(day(monday), { dataTransfer });
    fireEvent.drop(day(monday), { dataTransfer });
    await waitFor(() => expect(mockSetPlan).toHaveBeenCalledWith(expect.objectContaining({ date: monday, mealId: "meal_1" })));
  });

  it("explains when no rule set is available", () => {
    mockOverview = { ...baseOverview, ruleSets: [{ ...mockRuleSets[0]!, requiresPermission: true }] };
    render(<MealsPanel />);
    pickTacos();
    fireEvent.click(within(day(monday)).getByRole("button", { name: /^Assign Tacos/ }));
    expect(mockSetPlan).not.toHaveBeenCalled();
    expect(details().getByRole("alert")).toHaveTextContent("No rule set can be used");
    expect(details().getByRole("button", { name: "Allow Weekday today" })).toBeInTheDocument();
  });

  it("hides planned meals from the catalog and manages them in the day panel", async () => {
    mockOverview = { ...baseOverview, plans: [plan] };
    render(<MealsPanel />);
    expect(screen.queryByTestId("catalog-meal_1")).not.toBeInTheDocument();
    expect(within(day(monday)).getByRole("img", { name: "Suggested by Ada" })).toBeInTheDocument();
    fireEvent.click(day(monday));
    expect(details().queryByLabelText("Rule set")).not.toBeInTheDocument();
    expect(details().queryByText("Include a vegetable.")).not.toBeInTheDocument();
    expect(details().getByRole("button", { name: "Edit meal" })).toBeInTheDocument();
    fireEvent.click(details().getByRole("button", { name: "Clear" }));
    await waitFor(() => expect(mockCall("useClearMealPlan")).toHaveBeenCalledWith({ date: monday, slot: "dinner" }));
  });

  it("links a planned meal's only recipe from a compact icon on its day", () => {
    mockOverview = {
      ...baseOverview,
      meals: [{ ...mockMeal, items: [{ id: "item_1", mealId: "meal_1", name: "Beef", recipeId: "r1" } as (typeof mockMeal.items)[number]] }],
      plans: [plan],
    };
    render(<MealsPanel />);
    expect(within(day(monday)).getByRole("link", { name: "Recipe: Beef" })).toHaveAttribute("href", "/recipes/r1");
  });

  it("adds a timed prep item to the family calendar", async () => {
    render(<MealsPanel />);
    fireEvent.click(day(tuesday));
    fireEvent.click(details().getByRole("button", { name: "Add item" }));
    fireEvent.click(details().getByRole("button", { name: "Need" }));
    fireEvent.change(details().getByLabelText("Description"), { target: { value: "Buy tortillas" } });
    expect(details().getByLabelText(/Add to calendar/)).toBeDisabled();
    fireEvent.change(details().getByLabelText("Time (optional)"), { target: { value: "16:00" } });
    fireEvent.click(details().getByLabelText(/Add to calendar/));
    fireEvent.click(details().getByRole("button", { name: "Save" }));
    await waitFor(() =>
      expect(mockCall("useCreateMealPrepItem")).toHaveBeenCalledWith(
        expect.objectContaining({ date: tuesday, dueDate: tuesday, kind: "need", time: "16:00", addToCalendar: true, destination: "family" }),
      ),
    );
  });

  it("offers both calendars without Google Calendar", () => {
    render(<MealsPanel />);
    fireEvent.click(day(tuesday));
    fireEvent.click(details().getByRole("button", { name: "Add item" }));
    fireEvent.change(details().getByLabelText("Time (optional)"), { target: { value: "16:00" } });
    fireEvent.click(details().getByLabelText(/Add to calendar/));
    const calendar = details().getByLabelText("Calendar");
    expect(calendar).toHaveValue("family");
    expect(calendar).toHaveTextContent("My calendar");
    expect(details().queryByRole("link", { name: "Connect Google Calendar" })).not.toBeInTheDocument();
  });

  it("shows a linked prep item once in the schedule", () => {
    const at = (hour: number) => new Date(2026, 11, 29, hour).toISOString();
    mockEvents = [
      { id: "e1", title: "Soccer", startsAt: at(15), endsAt: at(16), allDay: false, sourceLabel: "Family calendar" },
      { id: "e2", title: "Start rice", startsAt: at(17), endsAt: at(18), allDay: false, sourceLabel: "Family calendar" },
    ];
    mockOverview = {
      ...baseOverview,
      prepItems: [{ id: "p1", date: tuesday, dueDate: tuesday, kind: "prep", title: "Start rice", time: "17:00", calendarEventId: "e2" }],
    };
    render(<MealsPanel />);
    fireEvent.click(day(tuesday));
    const schedule = within(screen.getByRole("group", { name: "Schedule" }));
    expect(schedule.getByText("Soccer")).toBeInTheDocument();
    expect(schedule.getAllByText("Start rice")).toHaveLength(1);
  });

  it("requests a suggestion for the selected day", async () => {
    render(<MealsPanel />);
    globalThis.ResizeObserver ??= class {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
    fireEvent.click(day(tuesday));
    expect(details().getByText("No meal planned.")).toBeInTheDocument();
    expect(details().queryByLabelText("Rule set")).not.toBeInTheDocument();
    const requestButton = details().getByRole("button", { name: "Request suggestion" });
    expect(requestButton).toHaveTextContent("");
    fireEvent.focus(requestButton);
    expect(await screen.findByRole("tooltip")).toHaveTextContent("Request suggestion");
    fireEvent.click(requestButton);
    const dialog = within(screen.getByRole("dialog"));
    fireEvent.change(dialog.getByLabelText("Family member"), { target: { value: "person_2" } });
    fireEvent.click(dialog.getByRole("button", { name: "Send request" }));
    await waitFor(() =>
      expect(mockCall("useCreateMealRequest")).toHaveBeenCalledWith({ personId: "person_2", date: tuesday, note: "" }),
    );
  });

  it("lets a member answer a linked request without planning controls", async () => {
    mockOverview = { ...baseOverview, canManage: false, viewerPersonId: "person_2", requests: [request] };
    mockSearch = "request=mreq_1";
    render(<MealsPanel />);
    expect(screen.getByTestId("catalog-meal_1")).toHaveAttribute("draggable", "false");
    const dialog = within(screen.getByRole("dialog"));
    expect(dialog.getByText(/Something warm/)).toBeInTheDocument();
    fireEvent.change(dialog.getByLabelText("Meal name"), { target: { value: "Soup" } });
    fireEvent.change(dialog.getByLabelText("Add to this meal"), { target: { value: "Broth" } });
    fireEvent.click(dialog.getByRole("button", { name: "Submit suggestion" }));
    await waitFor(() =>
      expect(mockCall("useCreateMeal")).toHaveBeenCalledWith(expect.objectContaining({ name: "Soup", requestId: "mreq_1" })),
    );
  });

  it("leaves rule set instructions out of a member's day panel", () => {
    mockOverview = { ...baseOverview, canManage: false, viewerPersonId: "person_2", plans: [plan] };
    render(<MealsPanel />);
    fireEvent.click(day(monday));
    expect(details().getByText("Suggested by Ada")).toBeInTheDocument();
    expect(details().queryByText("Include a vegetable.")).not.toBeInTheDocument();
  });

  it("shows the instructions beside a suggestion waiting for review", () => {
    mockOverview = { ...baseOverview, requests: [request] };
    render(<MealsPanel />);
    expect(within(day(tuesday)).getByText("Waiting for a suggestion from Ben")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Suggestions (1)" }));
    expect(screen.getByText("Weekend instructions")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Cancel request" })).toBeInTheDocument();
  });
});
