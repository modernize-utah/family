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
});
