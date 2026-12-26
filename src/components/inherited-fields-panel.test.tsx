/**
 * @jest-environment jsdom
 */
import { fireEvent, render, screen } from "@testing-library/react";
import { InheritedFieldsPanel } from "./inherited-fields-panel";

jest.mock("../hooks/use-fields", () => ({
  useFieldTemplates: () => ({
    isLoading: false,
    isError: false,
    data: [
      {
        id: "tpl_1",
        label: "Locker code",
        valueKind: "short",
        visibility: "private",
        secret: true,
      },
    ],
  }),
  useCreateFieldTemplate: () => ({
    mutateAsync: jest.fn(),
    reset: jest.fn(),
    isPending: false,
    isError: false,
    error: null,
  }),
  useUpdateFieldTemplate: () => ({ mutate: jest.fn() }),
  useDeleteFieldTemplate: () => ({
    mutateAsync: jest.fn(),
    reset: jest.fn(),
    isPending: false,
    isError: false,
    error: null,
  }),
}));

jest.mock("../hooks/use-families", () => ({
  useFamilyMembers: () => ({
    isLoading: false,
    data: [{ personId: "person_1", kinship: "mother", accessRole: "owner" }],
  }),
}));

jest.mock("../hooks/use-me", () => ({
  useMe: () => ({
    isLoading: false,
    data: { person: { id: "person_1" } },
  }),
}));

describe("inherited child fields", () => {
  it("lists fields and opens the add modal", () => {
    render(<InheritedFieldsPanel familyId="family_1" />);

    expect(screen.getByText("Locker code")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    expect(screen.getByRole("heading", { name: "Add inherited field" })).toBeInTheDocument();
    expect(screen.getByLabelText("Label")).toBeInTheDocument();
    expect(screen.getByLabelText("Type")).toBeInTheDocument();
  });
});
