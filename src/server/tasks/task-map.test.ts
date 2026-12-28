import { googleTaskDueDate, googleTaskWriteBody, persistableGoogleTask, visibleGoogleTask } from "@/server/tasks/task-map";
import type { GoogleTaskRecord } from "@/server/tasks/types";

describe("google tasks mapping", () => {
  it("keeps a due date without a time", () => {
    expect(googleTaskDueDate("2026-12-29T00:00:00.000Z")).toBe("2026-12-29");
    expect(googleTaskWriteBody({ title: "Milk", notes: "", due: "2026-12-29", completed: false })).toEqual({
      title: "Milk",
      notes: "",
      due: "2026-12-29T00:00:00.000Z",
      status: "needsAction",
    });
  });

  it("drops deleted Google tasks", () => {
    expect(persistableGoogleTask({ id: "task_1", title: "Gone", deleted: true })).toBeNull();
  });

  it("marks completed tasks for the family view", () => {
    const task: GoogleTaskRecord = {
      id: "gtk_1",
      familyId: "family_1",
      listId: "gtl_1",
      googleTaskId: "task_1",
      title: "Milk",
      notes: "",
      status: "completed",
      due: "2026-12-29",
      completedAt: "2026-12-28T18:00:00.000Z",
      parentGoogleTaskId: null,
      position: "1",
      hidden: false,
    };
    expect(visibleGoogleTask(task, true)).toMatchObject({ title: "Milk", completed: true, canEdit: true });
  });
});
