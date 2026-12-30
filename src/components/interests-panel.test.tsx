/**
 * @jest-environment jsdom
 */
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { Interest } from "@/lib/interests";
import { InterestsList } from "./interests-list";
import { InterestsPanel } from "./interests-panel";

const reading: Interest = {
  id: "i1",
  personId: "p1",
  kind: "interested",
  name: "Reading",
  description: "Fantasy novels",
  level: 4,
  visibility: "immediate",
  createdAt: "",
  updatedAt: "",
};
const math: Interest = {
  id: "i2",
  personId: "p1",
  kind: "not_interested",
  name: "Math",
  description: "Algebra",
  level: 5,
  visibility: "immediate",
  createdAt: "",
  updatedAt: "",
};

const mockSave = jest.fn(async () => ({ interest: reading }));
const mockDelete = jest.fn(async () => undefined);

jest.mock("../hooks/use-interests", () => {
  const mutation = (mutateAsync: unknown) => ({ mutateAsync, reset: jest.fn(), isPending: false, error: null });
  return {
    useOwnInterests: () => ({ data: [reading, math], isLoading: false, isError: false }),
    useSaveInterest: () => mutation(mockSave),
    useDeleteInterest: () => mutation(mockDelete),
  };
});

it("shows interested and not-interested entries", () => {
  render(<InterestsList interests={[reading, math]} />);
  expect(screen.getByText("Reading")).toBeTruthy();
  expect(screen.getByText("Fantasy novels")).toBeTruthy();
  expect(screen.getByText("Math")).toBeTruthy();
  expect(screen.getByText("Algebra")).toBeTruthy();
});

it("creates an interested entry from the panel", async () => {
  render(<InterestsPanel />);
  fireEvent.click(screen.getByRole("button", { name: "Add interest" }));
  fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Reading" } });
  fireEvent.change(screen.getByLabelText("Description"), { target: { value: "Fantasy novels" } });
  fireEvent.change(screen.getByLabelText("Level"), { target: { value: "4" } });
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  await waitFor(() =>
    expect(mockSave).toHaveBeenCalledWith({
      id: null,
      draft: { kind: "interested", name: "Reading", description: "Fantasy novels", level: 4, visibility: "immediate" },
    }),
  );
});
