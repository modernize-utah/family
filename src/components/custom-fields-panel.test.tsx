/**
 * @jest-environment jsdom
 */
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { CustomFieldsPanel } from "./custom-fields-panel";

const mutateAsync = jest.fn();
const reset = jest.fn();

jest.mock("../hooks/use-fields", () => ({
  useOwnFields: () => ({
    isLoading: false,
    isError: false,
    data: {
      person: { slug: "ada" },
      unlocked: false,
      customFields: [
        {
          id: "field_1",
          label: "Favorite movie",
          value: "Arrival",
          valueKind: "short",
          visibility: "immediate",
          secret: false,
          inherited: false,
        },
      ],
    },
  }),
  useUpdateField: () => ({ mutate: jest.fn() }),
  useCreateField: () => ({
    mutateAsync: jest.fn(),
    reset: jest.fn(),
    isPending: false,
    isError: false,
    error: null,
  }),
  useDeleteField: () => ({
    mutateAsync,
    reset,
    isPending: false,
    isError: false,
    error: null,
  }),
}));

jest.mock("../hooks/use-families", () => ({
  useFamilies: () => ({ data: [] }),
}));

jest.mock("../hooks/use-me", () => ({
  useMe: () => ({ data: { person: { username: null } } }),
}));

describe("custom field delete confirmation", () => {
  beforeEach(() => {
    mutateAsync.mockReset();
    reset.mockReset();
    mutateAsync.mockResolvedValue(undefined);
  });

  it("asks for confirmation before deleting a field", async () => {
    render(<CustomFieldsPanel />);

    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    expect(screen.getByRole("heading", { name: "Delete custom field?" })).toBeInTheDocument();
    expect(screen.getByText(/This removes “Favorite movie” from your profile/)).toBeInTheDocument();
    expect(mutateAsync).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() => {
      expect(screen.queryByRole("heading", { name: "Delete custom field?" })).not.toBeInTheDocument();
    });
    expect(mutateAsync).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Delete" }));
    await waitFor(() => {
      expect(mutateAsync).toHaveBeenCalledWith("field_1");
    });
  });
});
