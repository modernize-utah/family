/**
 * @jest-environment jsdom
 */
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { TurnsPanel } from "./turns-panel";
import type { Turn } from "@/server/turns/types";

const mutateAsync = jest.fn();

jest.mock("next/navigation", () => ({
  useRouter: () => ({ push: jest.fn(), replace: jest.fn() }),
}));

jest.mock("../hooks/use-families", () => ({
  useFamilies: () => ({
    isLoading: false,
    data: [{ id: "family_1", name: "Lovelace", slug: "lovelace", default: true }],
  }),
  useFamilyMembers: () => ({
    isLoading: false,
    data: [
      {
        personId: "person_ada",
        accessRole: "owner",
        kinship: "mother",
        person: { displayName: "Ada", givenName: "Ada", familyName: "Lovelace" },
      },
    ],
  }),
}));

jest.mock("../hooks/use-me", () => ({
  useMe: () => ({
    isLoading: false,
    data: { person: { id: "person_ada" } },
  }),
}));

const slottedTurn: Turn = {
  id: "turn_chores",
  familyId: "family_1",
  familySlug: "lovelace",
  slug: "chores",
  title: "Chores",
  description: "Kid's Weekly Bathroom Chores",
  interval: "weekly",
  intervalLabel: "",
  weekday: null,
  whenValue: 1,
  nextDate: "2026-12-28",
  trackCompletion: true,
  trackIfDone: true,
  requiresCheck: false,
  kind: "responsibility",
  rotate: true,
  createdByPersonId: "person_ada",
  createdByName: "Ada",
  queuePersonIds: ["person_cambry", "person_maiya"],
  roundNumber: 1,
  participants: [
    { personId: "person_cambry", name: "Cambry", position: 0 },
    { personId: "person_maiya", name: "Maiya", position: 1 },
  ],
  slots: [],
  currentAssignments: [
    {
      slotId: null,
      slotName: null,
      taskId: "task_toilet",
      taskTitle: "Toilet",
      personId: "person_cambry",
      personName: "Cambry",
    },
    {
      slotId: null,
      slotName: null,
      taskId: "task_tub",
      taskTitle: "Tub",
      personId: "person_maiya",
      personName: "Maiya",
    },
  ],
  completions: [],
  tasks: [
    { id: "task_toilet", title: "Toilet", instructions: "", position: 0, checklist: [] },
    { id: "task_tub", title: "Tub", instructions: "", position: 1, checklist: [] },
  ],
  taskChecks: [],
  checklistChecks: [],
  comments: [],
  deadline: null,
  timeZone: "UTC",
  priority: "Normal",
  tags: [],
  reminderBeforeMinutes: null,
  reminderFiredAt: null,
  reminderDismissedAt: null,
  reminderEmailedAt: null,
  reminderPushedAt: null,
  reminderActive: false,
  events: [],
  createdAt: "2026-12-27T00:00:00.000Z",
  updatedAt: "2026-12-27T00:00:00.000Z",
};

const simpleTurn: Turn = {
  ...slottedTurn,
  id: "turn_prayer",
  slug: "family-prayer",
  title: "Family prayer",
  description: "Evening prayer",
  trackCompletion: false,
  trackIfDone: false,
  requiresCheck: false,
  kind: "turn",
  rotate: true,
  slots: [],
  currentAssignments: [
    { slotId: null, slotName: null, personId: "person_cambry", personName: "Cambry" },
  ],
};

let currentTurn: Turn = slottedTurn;

jest.mock("../hooks/use-turns", () => ({
  useTurns: () => ({ isLoading: false, isError: false, data: [currentTurn] }),
  useTurn: () => ({ isLoading: false, isError: false, data: currentTurn }),
  useCreateTurn: () => ({ mutateAsync, reset: jest.fn(), isPending: false, isError: false }),
  useUpdateTurn: () => ({ mutateAsync, isPending: false, isError: false }),
  useDeleteTurn: () => ({ mutateAsync, isPending: false }),
  useAdvanceTurn: () => ({ mutateAsync, isPending: false, isError: false }),
  useSkipTurn: () => ({ mutateAsync, isPending: false, isError: false }),
  useGotoTurn: () => ({ mutateAsync, isPending: false, isError: false }),
  useCompleteTurn: () => ({ mutateAsync, isPending: false, isError: false }),
  useCheckTurnTask: () => ({ mutateAsync, isPending: false, isError: false, error: null }),
  useCheckTurnChecklistItem: () => ({ mutateAsync, isPending: false, isError: false, error: null }),
  useReviewTurnTask: () => ({ mutateAsync, isPending: false, isError: false, error: null }),
  useAddTurnComment: () => ({ mutateAsync, isPending: false, isError: false }),
  useDismissResponsibilityReminder: () => ({ mutateAsync, isPending: false }),
}));

describe("turns panel", () => {
  beforeEach(() => {
    mutateAsync.mockReset();
    mutateAsync.mockResolvedValue(undefined);
    currentTurn = slottedTurn;
  });

  it("lets the responsible person check off tasks", () => {
    render(<TurnsPanel view="responsibilities" turnSlug="chores" />);
    expect(screen.getAllByText("Chores").length).toBeGreaterThan(0);
    expect(screen.queryByText("Kid's Weekly Bathroom Chores")).toBeNull();
    expect(screen.queryByLabelText("Description")).toBeNull();
    expect(screen.getByRole("button", { name: "Next" })).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Ready for Check" }).length).toBeGreaterThan(0);
    expect(screen.queryByRole("button", { name: "Done" })).toBeNull();
    expect(screen.queryByText("Responsible this interval")).toBeNull();
    expect(screen.getByText("Toilet")).toBeInTheDocument();
    expect(screen.getByText("Tub")).toBeInTheDocument();
    expect(screen.getByText("Cambry")).toBeInTheDocument();
    expect(screen.getByText("Maiya")).toBeInTheDocument();
    const cambry = screen.getByText("Cambry").closest(".rounded-lg.border");
    const maiya = screen.getByText("Maiya").closest(".rounded-lg.border");
    expect(cambry).not.toBeNull();
    expect(maiya).not.toBeNull();
    expect(within(cambry as HTMLElement).getByText("Toilet")).toBeInTheDocument();
    expect(within(cambry as HTMLElement).queryByText("Tub")).toBeNull();
    expect(within(maiya as HTMLElement).getByText("Tub")).toBeInTheDocument();
    expect(within(maiya as HTMLElement).queryByText("Toilet")).toBeNull();
    expect(screen.queryByLabelText("Go to")).toBeNull();
    expect(screen.queryByRole("button", { name: "Go To" })).toBeNull();
  });

  it("opens task instructions and checklist from a compact card", () => {
    currentTurn = {
      ...slottedTurn,
      requiresCheck: true,
      tasks: [
        {
          id: "task_toilet",
          title: "Toilet",
          instructions: "Scrub the bowl and wipe the seat.",
          position: 0,
          checklist: [{ id: "item_flush", title: "Flush", position: 0 }],
        },
        { id: "task_tub", title: "Tub", instructions: "", position: 1, checklist: [] },
      ],
      checklistChecks: [
        {
          id: "check_flush",
          taskId: "task_toilet",
          itemId: "item_flush",
          roundNumber: 1,
          personId: "person_cambry",
          done: true,
          checkedAt: null,
          checkedByPersonId: null,
          checkedByName: null,
        },
      ],
    };
    render(<TurnsPanel view="responsibilities" turnSlug="chores" />);
    expect(screen.queryByText("Scrub the bowl and wipe the seat.")).toBeNull();
    expect(screen.queryByLabelText("Check Flush for Toilet")).toBeNull();
    expect(within(screen.getByText("Cambry").closest(".rounded-lg.border") as HTMLElement).getByRole("button", { name: "Check" })).toBeInTheDocument();
    fireEvent.click(within(screen.getByText("Cambry").closest(".rounded-lg.border") as HTMLElement).getByRole("button", { name: "Ready for Check" }));
    expect(screen.queryByText("Scrub the bowl and wipe the seat.")).toBeNull();
    fireEvent.click(screen.getByText("Cambry").closest(".rounded-lg.border") as HTMLElement);
    expect(screen.getByText("Scrub the bowl and wipe the seat.")).toBeInTheDocument();
    expect(screen.getByLabelText("Check Flush for Toilet")).toBeInTheDocument();
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByRole("button", { name: "Ready for Check" })).toBeInTheDocument();
    expect(within(dialog).getAllByRole("button", { name: "Close" }).length).toBeGreaterThan(0);
    fireEvent.click(within(dialog).getByRole("button", { name: "Ready for Check" }));
    expect(screen.queryByText("Scrub the bowl and wipe the seat.")).toBeNull();
    fireEvent.click(screen.getByText("Cambry").closest(".rounded-lg.border") as HTMLElement);
    fireEvent.click(within(screen.getByRole("dialog")).getAllByRole("button", { name: "Close" }).at(-1) as HTMLElement);
    fireEvent.click(screen.getByText("Maiya").closest(".rounded-lg.border") as HTMLElement);
    expect(screen.queryByText("Instructions and checklist for this task.")).toBeNull();
    expect(screen.queryByText("Checklist for this task.")).toBeNull();
  });

  it("lets a parent mark a member task ready before the member checks the checklist", () => {
    currentTurn = {
      ...slottedTurn,
      tasks: [
        {
          id: "task_toilet",
          title: "Toilet",
          instructions: "",
          position: 0,
          checklist: [{ id: "item_flush", title: "Flush", position: 0 }],
        },
        { id: "task_tub", title: "Tub", instructions: "", position: 1, checklist: [] },
      ],
    };
    render(<TurnsPanel view="responsibilities" turnSlug="chores" />);
    const ready = within(screen.getByText("Cambry").closest(".rounded-lg.border") as HTMLElement).getByRole("button", {
      name: "Ready for Check",
    });
    expect(ready).toBeEnabled();
    fireEvent.click(ready);
    expect(mutateAsync).toHaveBeenCalledWith({
      taskId: "task_toilet",
      personId: "person_cambry",
      done: true,
    });
  });

  it("lets a checker review the checklist and request fixes", () => {
    currentTurn = {
      ...slottedTurn,
      requiresCheck: true,
      tasks: [
        {
          id: "task_toilet",
          title: "Toilet",
          instructions: "Scrub the bowl and wipe the seat.",
          position: 0,
          checklist: [
            { id: "item_flush", title: "Flush", position: 0 },
            { id: "item_wipe", title: "Wipe", position: 1 },
          ],
        },
        { id: "task_tub", title: "Tub", instructions: "", position: 1, checklist: [] },
      ],
      checklistChecks: [
        {
          id: "check_flush",
          taskId: "task_toilet",
          itemId: "item_flush",
          roundNumber: 1,
          personId: "person_cambry",
          done: true,
          checkedAt: null,
          checkedByPersonId: null,
          checkedByName: null,
        },
        {
          id: "check_wipe",
          taskId: "task_toilet",
          itemId: "item_wipe",
          roundNumber: 1,
          personId: "person_cambry",
          done: true,
          checkedAt: null,
          checkedByPersonId: null,
          checkedByName: null,
        },
      ],
    };
    render(<TurnsPanel view="responsibilities" turnSlug="chores" />);
    fireEvent.click(within(screen.getByText("Cambry").closest(".rounded-lg.border") as HTMLElement).getByRole("button", { name: "Check" }));
    const dialog = screen.getByRole("dialog");
    const flush = within(dialog).getByLabelText("Review Flush for Toilet") as HTMLInputElement;
    const wipe = within(dialog).getByLabelText("Review Wipe for Toilet") as HTMLInputElement;
    expect(flush.checked).toBe(false);
    expect(wipe.checked).toBe(false);
    expect(within(dialog).getByRole("button", { name: "Fix Issues" })).toBeInTheDocument();
    expect(within(dialog).queryByRole("button", { name: "Approved" })).toBeNull();
    fireEvent.click(flush);
    fireEvent.click(wipe);
    expect(within(dialog).getByRole("button", { name: "Approved" })).toBeInTheDocument();
    expect(within(dialog).queryByRole("button", { name: "Fix Issues" })).toBeNull();
    fireEvent.click(wipe);
    fireEvent.click(within(dialog).getByRole("button", { name: "Fix Issues" }));
    expect(mutateAsync).toHaveBeenCalledWith({
      taskId: "task_toilet",
      personId: "person_cambry",
      checkedItemIds: ["item_flush"],
      approved: false,
    });
  });

  it("lets a parent approve a checklist the member has not checked", () => {
    currentTurn = {
      ...slottedTurn,
      requiresCheck: true,
      tasks: [
        {
          id: "task_toilet",
          title: "Toilet",
          instructions: "",
          position: 0,
          checklist: [{ id: "item_flush", title: "Flush", position: 0 }],
        },
        { id: "task_tub", title: "Tub", instructions: "", position: 1, checklist: [] },
      ],
      checklistChecks: [],
    };
    render(<TurnsPanel view="responsibilities" turnSlug="chores" />);
    fireEvent.click(within(screen.getByText("Cambry").closest(".rounded-lg.border") as HTMLElement).getByRole("button", { name: "Check" }));
    const dialog = screen.getByRole("dialog");
    fireEvent.click(within(dialog).getByLabelText("Review Flush for Toilet"));
    fireEvent.click(within(dialog).getByRole("button", { name: "Approved" }));
    expect(mutateAsync).toHaveBeenCalledWith({
      taskId: "task_toilet",
      personId: "person_cambry",
      checkedItemIds: ["item_flush"],
      approved: true,
    });
  });

  it("checks a checklist item immediately", () => {
    currentTurn = {
      ...slottedTurn,
      requiresCheck: true,
      tasks: [
        {
          id: "task_toilet",
          title: "Toilet",
          instructions: "Scrub the bowl and wipe the seat.",
          position: 0,
          checklist: [{ id: "item_flush", title: "Flush", position: 0 }],
        },
        { id: "task_tub", title: "Tub", instructions: "", position: 1, checklist: [] },
      ],
    };
    mutateAsync.mockImplementation(() => new Promise(() => undefined));
    render(<TurnsPanel view="responsibilities" turnSlug="chores" />);
    fireEvent.click(screen.getByText("Cambry").closest(".rounded-lg.border") as HTMLElement);
    const item = screen.getByLabelText("Check Flush for Toilet") as HTMLInputElement;
    expect(item.checked).toBe(false);
    fireEvent.click(screen.getByText("Flush"));
    expect(item.checked).toBe(true);
    expect(mutateAsync).toHaveBeenCalledWith({
      itemId: "item_flush",
      personId: "person_cambry",
      done: true,
    });
  });

  it("records a non-rotating responsibility without Skip or Go To", () => {
    currentTurn = {
      ...slottedTurn,
      rotate: false,
      currentAssignments: [
        {
          slotId: null,
          slotName: null,
          personId: "person_cambry",
          personName: "Cambry",
        },
        {
          slotId: null,
          slotName: null,
          personId: "person_maiya",
          personName: "Maiya",
        },
      ],
    };
    render(<TurnsPanel view="responsibilities" turnSlug="chores" />);
    expect(screen.getByRole("button", { name: "Next interval" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Skip" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Go To" })).toBeNull();
    expect(
      screen.queryByText("The same people stay responsible. Record whether the tasks were done for this interval."),
    ).toBeNull();
  });

  it("saves responsibility tasks in the reordered sequence", async () => {
    render(<TurnsPanel view="responsibilities" turnSlug="chores" />);
    fireEvent.click(screen.getByRole("button", { name: "Edit responsibility" }));
    fireEvent.click(screen.getByRole("button", { name: "Move task 2 up" }));
    expect(screen.getByLabelText("Task 1 title")).toHaveValue("Tub");
    expect(screen.getByLabelText("Task 2 title")).toHaveValue("Toilet");
    fireEvent.click(screen.getByRole("button", { name: "Save responsibility" }));
    await waitFor(() =>
      expect(mutateAsync).toHaveBeenCalledWith(
        expect.objectContaining({
          tasks: [
            { title: "Tub", instructions: "", checklist: [] },
            { title: "Toilet", instructions: "", checklist: [] },
          ],
        }),
      ),
    );
  });

  it("keeps Next and Skip with the current person on a simple turn", () => {
    currentTurn = simpleTurn;
    render(<TurnsPanel turnSlug="family-prayer" />);
    const current = screen.getByText("Current").closest("li");
    expect(current).not.toBeNull();
    expect(within(current as HTMLElement).getByRole("button", { name: "Next" })).toBeInTheDocument();
    expect(within(current as HTMLElement).getByRole("button", { name: "Skip" })).toBeInTheDocument();
    expect(within(current as HTMLElement).queryByRole("button", { name: "Go To" })).toBeNull();
    expect(screen.getByLabelText("Go to")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Go To" })).toBeDisabled();
    expect(screen.getByRole("option", { name: "Choose a person" })).toBeInTheDocument();
    expect(screen.queryByRole("option", { name: "Cambry" })).toBeNull();
  });
});
