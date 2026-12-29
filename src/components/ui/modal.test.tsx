/**
 * @jest-environment jsdom
 */
import { fireEvent, render, screen } from "@testing-library/react";
import { Modal, ModalContent, ModalFooter, ModalHeader, type ModalProps } from "./modal";

function renderModal(props: Partial<ModalProps> = {}) {
  const onOpenChange = jest.fn();
  render(
    <Modal
      open
      onOpenChange={onOpenChange}
      header={<ModalHeader title="Edit thing" description="Change the thing." />}
      content={
        <ModalContent>
          <input aria-label="Name" />
        </ModalContent>
      }
      footer={
        <ModalFooter>
          <button type="submit">Save</button>
        </ModalFooter>
      }
      {...props}
    />,
  );
  return {
    onOpenChange,
    dialog: screen.getByRole("dialog"),
    overlay: document.querySelector<HTMLElement>('[data-slot="dialog-overlay"]')!,
  };
}

it("defaults to a normal, centered modal with no animation and no mask", () => {
  const { dialog, overlay } = renderModal();
  expect(dialog).toHaveAttribute("data-modal-size", "normal");
  expect(dialog).toHaveAttribute("data-modal-position", "center");
  expect(dialog).toHaveAttribute("data-modal-animation", "none");
  expect(dialog.className).not.toContain("animate-in");
  expect(dialog.style.getPropertyValue("--tw-animation-duration")).toBe("0.5s");
  expect(overlay).toHaveAttribute("data-modal-mask", "false");
  expect(overlay).toHaveClass("bg-transparent");
  expect(dialog).toHaveAccessibleName("Edit thing");
  expect(dialog).toHaveAccessibleDescription("Change the thing.");
});

it("lays out a scrolling content area and a right-aligned footer", () => {
  const { dialog } = renderModal({
    footer: (
      <ModalFooter className="justify-start">
        <button type="button">Done</button>
      </ModalFooter>
    ),
  });
  expect(dialog.querySelector('[data-slot="modal-content"]')).toHaveClass("overflow-y-auto");
  const footer = dialog.querySelector('[data-slot="modal-footer"]')!;
  expect(footer).toHaveClass("justify-end");
  expect(footer).not.toHaveClass("justify-start");
  expect(footer).not.toHaveClass("flex-col-reverse");
});

it("closes from the icon button", () => {
  const { dialog, onOpenChange } = renderModal();
  const close = screen.getByRole("button", { name: "Close" });
  expect(close.querySelector("svg")).toBeInTheDocument();
  expect(close).toHaveTextContent("");
  expect(dialog.lastElementChild).toBe(close);
  fireEvent.click(close);
  expect(onOpenChange).toHaveBeenCalledWith(false);
});

it("applies size, position, animation, duration, and mask options", () => {
  const { dialog, overlay } = renderModal({
    size: "Large",
    position: "right",
    animation: "SlideLeft",
    animationDuration: 250,
    maskBackground: true,
  });
  expect(dialog).toHaveClass("max-w-3xl", "right-0");
  expect(dialog).toHaveAttribute("data-modal-animation", "slideleft");
  expect(dialog.className).toContain("animate-in");
  expect(dialog.style.getPropertyValue("--tw-animation-duration")).toBe("250ms");
  expect(overlay).toHaveClass("bg-black/50");
});

it("submits the form from a footer button", () => {
  const onSubmit = jest.fn((event) => event.preventDefault());
  renderModal({ onSubmit });
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  expect(onSubmit).toHaveBeenCalledTimes(1);
});

it("rejects anything other than the matching section", () => {
  const spy = jest.spyOn(console, "error").mockImplementation(() => {});
  expect(() => renderModal({ content: (<div />) as unknown as ModalProps["content"] })).toThrow(/Modal content/);
  spy.mockRestore();
});
