/**
 * @jest-environment jsdom
 */
import { fireEvent, render, screen } from "@testing-library/react";
import type { Milestone } from "@/lib/milestones";
import { MilestoneEditorDialog } from "./milestone-editor-dialog";
import { MilestonesPanel } from "./milestones-panel";

const baptism: Milestone = {
  id: "m1",
  personId: "p1",
  name: "Baptism",
  type: "baptism",
  detail: "",
  description: "At the chapel",
  location: "Ward building",
  date: "2018-06-02",
  visibility: "immediate",
  attachments: [],
  createdAt: "",
  updatedAt: "",
};

jest.mock("../hooks/use-milestones", () => {
  const mutation = (mutateAsync: unknown) => ({ mutateAsync, reset: jest.fn(), isPending: false, error: null });
  return {
    useMilestones: () => ({ data: { milestones: [baptism], canEdit: true }, isLoading: false, isError: false }),
    useSaveMilestone: () => mutation(jest.fn(async () => ({ milestone: baptism }))),
    useDeleteMilestone: () => mutation(jest.fn()),
    useUploadMilestoneAttachment: () => mutation(jest.fn()),
    useDeleteMilestoneAttachment: () => mutation(jest.fn()),
  };
});

it("lists milestones and opens the add modal", () => {
  render(<MilestonesPanel />);
  expect(screen.getAllByText("Baptism").length).toBeGreaterThan(0);
  fireEvent.click(screen.getByRole("button", { name: "Add milestone" }));
  expect(screen.getByRole("heading", { name: "Add milestone" })).toBeTruthy();
});

it("asks for an office when the type is ordination", () => {
  render(<MilestoneEditorDialog milestone={null} onDone={() => undefined} onCancel={() => undefined} />);
  expect(screen.queryByLabelText("Office")).toBeNull();
  fireEvent.change(screen.getByLabelText("Type"), { target: { value: "ordination" } });
  expect(screen.getByLabelText("Office")).toBeTruthy();
  fireEvent.change(screen.getByLabelText("Type"), { target: { value: "graduation" } });
  expect(screen.getByLabelText("Level")).toBeTruthy();
  fireEvent.change(screen.getByLabelText("Type"), { target: { value: "event" } });
  expect(screen.getByLabelText("Category")).toBeTruthy();
  fireEvent.change(screen.getByLabelText("Type"), { target: { value: "other" } });
  expect(screen.getByLabelText("Label")).toBeTruthy();
});
