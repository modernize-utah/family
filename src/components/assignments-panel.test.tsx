/**
 * @jest-environment jsdom
 */
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { AssignmentsPanel } from "./assignments-panel";

const createMutateAsync = jest.fn();
const push = jest.fn();

jest.mock("next/navigation", () => ({
  useRouter: () => ({ push, replace: jest.fn() }),
  useSearchParams: () => new URLSearchParams("box=mine"),
}));

jest.mock("../hooks/use-families", () => ({
  useFamilies: () => ({
    isLoading: false,
    isError: false,
    data: [{ id: "family_1", name: "Lovelace", slug: "lovelace", default: true }],
  }),
  useFamily: () => ({
    isLoading: false,
    isError: false,
    data: { id: "family_1", name: "Lovelace", slug: "lovelace", default: true },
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

jest.mock("../hooks/use-assignments", () => ({
  useAssignments: () => ({ isLoading: false, data: [] }),
  useAssignment: () => ({ isLoading: false, isError: false, data: undefined }),
  useCreateAssignment: () => ({
    mutateAsync: createMutateAsync,
    reset: jest.fn(),
    isPending: false,
    isError: false,
    error: null,
  }),
  useUpdateAssignment: () => ({ mutateAsync: jest.fn(), isPending: false, isError: false }),
  useSetAssignmentStatus: () => ({ mutateAsync: jest.fn() }),
  useAddAssignmentComment: () => ({ mutateAsync: jest.fn(), isPending: false, isError: false }),
  useDismissAssignmentReminder: () => ({ mutateAsync: jest.fn(), isPending: false }),
}));

describe("assignments panel", () => {
  beforeEach(() => {
    createMutateAsync.mockReset();
    push.mockReset();
    createMutateAsync.mockResolvedValue({ assignment: { id: "asgn_1" } });
  });

  it("creates an assignment without a deadline", async () => {
    render(<AssignmentsPanel />);

    fireEvent.click(screen.getByRole("button", { name: "Add assignment" }));
    expect(screen.getByLabelText("Deadline (optional)")).not.toBeRequired();
    expect(screen.getByLabelText("Reminder")).toBeDisabled();

    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "Buy milk" } });
    fireEvent.click(screen.getByRole("button", { name: "Create assignment" }));

    await waitFor(() => {
      expect(createMutateAsync).toHaveBeenCalledWith(
        expect.objectContaining({
          title: "Buy milk",
          deadline: null,
          reminderBeforeMinutes: null,
        }),
      );
    });
  });

  it("creates a recurring assignment without a deadline", async () => {
    render(<AssignmentsPanel />);

    fireEvent.click(screen.getByRole("button", { name: "Add assignment" }));
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "Take out the trash" } });
    fireEvent.click(screen.getByLabelText("Recurring assignment"));
    fireEvent.click(screen.getByRole("button", { name: "Create assignment" }));

    await waitFor(() => {
      expect(createMutateAsync).toHaveBeenCalledWith(
        expect.objectContaining({
          title: "Take out the trash",
          deadline: null,
          recurring: true,
        }),
      );
    });
  });
});
