/**
 * @jest-environment jsdom
 */
import { useState } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { ResponsibilityTaskFields, tasksFromDrafts, type DraftTask } from "./responsibility-task-fields";

function Harness({ initial }: { initial: DraftTask[] }) {
  const [tasks, setTasks] = useState(initial);
  return (
    <>
      <ResponsibilityTaskFields tasks={tasks} onChange={setTasks} />
      <output>{JSON.stringify(tasksFromDrafts(tasks))}</output>
    </>
  );
}

describe("responsibility task fields", () => {
  it("hides instructions after Done and keeps the text", () => {
    render(
      <Harness
        initial={[
          {
            key: "task-dishes",
            title: "Dishes",
            instructions: "",
            checklist: [],
            editing: "instructions",
            draftInstructions: "Rinse first",
          },
        ]}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    expect(screen.queryByLabelText("Task 1 instructions")).toBeNull();
    expect(screen.getByText("Instructions saved")).toBeInTheDocument();
    expect(screen.getByText('[{"title":"Dishes","instructions":"Rinse first","checklist":[]}]')).toBeInTheDocument();
  });

  it("hides a checklist and drops unsaved items on Cancel", () => {
    render(
      <Harness
        initial={[
          {
            key: "task-dishes",
            title: "Dishes",
            instructions: "",
            checklist: ["Wash"],
            editing: "checklist",
            draftChecklist: ["Wash", "Dry"],
          },
        ]}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByLabelText("Task 1 checklist item 1")).toBeNull();
    expect(screen.getByText("1 checklist item")).toBeInTheDocument();
    expect(screen.getByText('[{"title":"Dishes","instructions":"","checklist":["Wash"]}]', { exact: false })).toBeInTheDocument();
  });

  it("reorders tasks with the move buttons", () => {
    render(
      <Harness
        initial={[
          { key: "task-toilet", title: "Toilet", instructions: "", checklist: [], editing: null },
          { key: "task-tub", title: "Tub", instructions: "", checklist: [], editing: null },
        ]}
      />,
    );
    expect(screen.getByRole("button", { name: "Move task 1 up" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Move task 2 down" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Move task 2 up" }));
    expect(screen.getByLabelText("Task 1 title")).toHaveValue("Tub");
    expect(screen.getByLabelText("Task 2 title")).toHaveValue("Toilet");
    expect(
      screen.getByText(
        '[{"title":"Tub","instructions":"","checklist":[]},{"title":"Toilet","instructions":"","checklist":[]}]',
      ),
    ).toBeInTheDocument();
  });

  it("reorders checklist items while editing", () => {
    render(
      <Harness
        initial={[
          {
            key: "task-bath",
            title: "Bathroom",
            instructions: "",
            checklist: [],
            editing: "checklist",
            draftChecklist: ["Wash", "Dry"],
          },
        ]}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Move checklist item 2 up" }));
    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    expect(
      screen.getByText('[{"title":"Bathroom","instructions":"","checklist":["Dry","Wash"]}]'),
    ).toBeInTheDocument();
  });
});
