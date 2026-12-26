/**
 * @jest-environment jsdom
 */
import { fireEvent, render, screen } from "@testing-library/react";
import { AddCustomFieldDialog } from "./add-custom-field-dialog";

jest.mock("../hooks/use-fields", () => ({
  useCreateField: () => ({
    mutateAsync: jest.fn(),
    reset: jest.fn(),
    isPending: false,
    isError: false,
    error: null,
  }),
}));

describe("add custom field types", () => {
  it("offers a matching input for each field type", () => {
    render(<AddCustomFieldDialog open onOpenChange={jest.fn()} canCopyToFamily={false} />);

    const type = screen.getByLabelText("Type");
    expect(screen.getByRole("option", { name: "Date" })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "Number" })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "Range" })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "Ordered list" })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "Unordered list" })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "Short text" })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "Long text" })).toBeInTheDocument();

    fireEvent.change(type, { target: { value: "date" } });
    expect(screen.getByLabelText("Value")).toHaveAttribute("type", "date");

    fireEvent.change(type, { target: { value: "number" } });
    expect(screen.getByLabelText("Value")).toHaveAttribute("type", "number");

    fireEvent.change(type, { target: { value: "range" } });
    expect(screen.getByLabelText("Range start")).toBeInTheDocument();
    expect(screen.getByLabelText("Range end")).toBeInTheDocument();

    fireEvent.change(type, { target: { value: "ordered" } });
    expect(screen.getByPlaceholderText("Add an item")).toBeInTheDocument();

    fireEvent.change(type, { target: { value: "long" } });
    expect(screen.getByLabelText("Value").tagName).toBe("TEXTAREA");
  });

  it("blocks a range whose first number is not lower than the second", () => {
    render(<AddCustomFieldDialog open onOpenChange={jest.fn()} canCopyToFamily={false} />);
    fireEvent.change(screen.getByLabelText("Type"), { target: { value: "range" } });
    fireEvent.change(screen.getByLabelText("Range start"), { target: { value: "9" } });
    fireEvent.change(screen.getByLabelText("Range end"), { target: { value: "2" } });
    expect(screen.getAllByText("Range start must be lower than range end").length).toBeGreaterThan(0);
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
  });
});
