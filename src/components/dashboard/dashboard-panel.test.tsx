/**
 * @jest-environment jsdom
 */
import { fireEvent, render, screen, within } from "@testing-library/react";
import { DashboardPanel } from "./dashboard-panel";
import { REGISTERED_UI_TYPES } from "./registry";
import { createWidget, type DashboardWidget } from "@/lib/dashboard/layout";
import { WIDGETS } from "@/lib/dashboard/registry";

let saved: DashboardWidget[];
let failSave = false;
const save = jest.fn();

jest.mock("../../hooks/use-families", () => ({ useDefaultFamily: () => ({ data: { id: "f", name: "Lovelace", slug: "lovelace" } }) }));
jest.mock("../../hooks/use-me", () => ({ useMe: () => ({ data: { person: { id: "p" } } }) }));
jest.mock("../../hooks/use-dashboard", () => ({
  useDashboard: () => ({ data: { widgets: saved, saved: true } }),
  useSaveDashboard: () => ({
    isPending: false,
    isError: failSave,
    error: failSave ? new Error("Offline") : null,
    reset: jest.fn(),
    mutate: (widgets: DashboardWidget[], options: { onSuccess: () => void }) => {
      save(widgets);
      if (!failSave) {
        saved = widgets;
        options.onSuccess();
      }
    },
  }),
}));

const width = (value: number) => Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, value });
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));

beforeEach(() => {
  saved = [createWidget("calculator", "a"), createWidget("clock", "b", 3, 0)];
  failSave = false;
  save.mockReset();
  width(1200);
});

it("has UI for every registered widget", () => {
  expect([...REGISTERED_UI_TYPES].sort()).toEqual(WIDGETS.map((w) => w.type).sort());
});

it("adds, configures, removes, and saves", async () => {
  render(<DashboardPanel />);
  expect(screen.queryByRole("button", { name: "Clock settings" })).not.toBeInTheDocument();
  click("Edit dashboard");
  click("Add widget");
  fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: /^Calculator/ }));
  expect(screen.getAllByRole("region", { name: "Calculator" })).toHaveLength(2);

  click("Clock settings");
  fireEvent.change(await screen.findByLabelText("Style"), { target: { value: "analog" } });
  fireEvent.change(screen.getByLabelText("Title"), { target: { value: "Home time" } });
  click("Increase width");
  click("Apply");
  fireEvent.click(screen.getAllByRole("button", { name: "Remove Calculator" })[0]);
  click("Save");

  expect(save.mock.calls[0][0]).toEqual(
    expect.arrayContaining([expect.objectContaining({ id: "b", title: "Home time", w: 4, settings: expect.objectContaining({ style: "analog" }) })]),
  );
  expect(save.mock.calls[0][0]).toHaveLength(2);
  expect(screen.getByRole("button", { name: "Edit dashboard" })).toBeInTheDocument();
});

it("discards changes on cancel", () => {
  render(<DashboardPanel />);
  click("Edit dashboard");
  click("Remove Clock");
  click("Cancel");
  expect(screen.getByRole("region", { name: "Clock" })).toBeInTheDocument();
  expect(save).not.toHaveBeenCalled();
});

it("keeps the draft when saving fails", () => {
  failSave = true;
  render(<DashboardPanel />);
  click("Edit dashboard");
  click("Remove Clock");
  click("Save");
  expect(screen.getByRole("alert")).toHaveTextContent("Offline");
  expect(screen.queryByRole("region", { name: "Clock" })).not.toBeInTheDocument();
});

it("reorders on narrow screens and keeps widths", () => {
  width(360);
  render(<DashboardPanel />);
  click("Edit dashboard");
  click("Move Clock up");
  click("Save");
  expect(save.mock.calls[0][0].map((w: DashboardWidget) => [w.id, w.w])).toEqual([["b", 3], ["a", 3]]);
});

it("uses the calculator from the keyboard", async () => {
  render(<DashboardPanel />);
  const pad = await screen.findByRole("group", { name: "Calculator keypad" });
  for (const key of ["6", "*", "7", "Enter"]) fireEvent.keyDown(pad, { key });
  expect(within(pad).getByRole("status")).toHaveTextContent("42");
});
