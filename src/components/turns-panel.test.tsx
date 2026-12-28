/**
 * @jest-environment jsdom
 */
import { render, screen, within } from "@testing-library/react";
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
  nextDate: null,
  trackCompletion: true,
  kind: "responsibility",
  rotate: true,
  createdByPersonId: "person_ada",
  createdByName: "Ada",
  queuePersonIds: ["person_cambry", "person_maiya"],
  roundNumber: 1,
  participants: [
    { personId: "person_cambry", name: "Cambry Elizabeth Baddley", position: 0 },
    { personId: "person_maiya", name: "Maiya Paige Baddley", position: 1 },
  ],
  slots: [
    { id: "slot_toilet", name: "Toilet", position: 0 },
    { id: "slot_tub", name: "Tub", position: 1 },
  ],
  currentAssignments: [
    {
      slotId: "slot_toilet",
      slotName: "Toilet",
      personId: "person_cambry",
      personName: "Cambry Elizabeth Baddley",
    },
    {
      slotId: "slot_tub",
      slotName: "Tub",
      personId: "person_maiya",
      personName: "Maiya Paige Baddley",
    },
  ],
  completions: [],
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
  kind: "turn",
  rotate: true,
  slots: [],
  currentAssignments: [
    { slotId: null, slotName: null, personId: "person_cambry", personName: "Cambry Elizabeth Baddley" },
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
}));

describe("turns panel", () => {
  beforeEach(() => {
    mutateAsync.mockReset();
    mutateAsync.mockResolvedValue(undefined);
    currentTurn = slottedTurn;
  });

  it("keeps Next with the responsibility header on a slotted responsibility", () => {
    render(<TurnsPanel view="responsibilities" turnSlug="chores" />);
    expect(screen.getByText("Kid's Weekly Bathroom Chores")).toBeInTheDocument();
    const next = screen.getByRole("button", { name: "Next" });
    const toilet = screen.getByText("Toilet").closest("li");
    expect(toilet).not.toBeNull();
    expect(within(toilet as HTMLElement).queryByRole("button", { name: "Next" })).toBeNull();
    expect(next).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Go To" })).toBeNull();
  });

  it("records a non-rotating responsibility without Skip or Go To", () => {
    currentTurn = { ...slottedTurn, rotate: false };
    render(<TurnsPanel view="responsibilities" turnSlug="chores" />);
    expect(screen.getByRole("button", { name: "Next interval" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Skip" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Go To" })).toBeNull();
    expect(screen.getByText("Assignments stay the same. Record whether each responsibility was done for this interval.")).toBeInTheDocument();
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
    expect(screen.queryByRole("option", { name: "Cambry Elizabeth Baddley" })).toBeNull();
  });
});
