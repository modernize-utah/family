import { persistablePlannerItem, schoolBucket } from "@/server/canvas/planner-map";

describe("persistablePlannerItem", () => {
  it("maps a Canvas planner assignment", () => {
    const mapped = persistablePlannerItem(
      {
        plannable_id: 9,
        plannable_type: "assignment",
        course_id: 3,
        html_url: "https://school.instructure.com/courses/3/assignments/9",
        submissions: { submitted: false, missing: true, late: false, graded: false },
        plannable: { title: "Lab", due_at: "2026-12-29T18:00:00Z" },
      },
      new Map([["3", "Biology"]]),
    );
    expect(mapped).toMatchObject({
      canvasItemKey: "assignment:9",
      title: "Lab",
      courseName: "Biology",
      missing: true,
    });
  });
});

describe("schoolBucket", () => {
  it("groups missing, today, and upcoming items", () => {
    const now = new Date("2026-12-28T15:00:00");
    expect(schoolBucket({ dueAt: "2026-12-27T12:00:00.000Z", missing: true, complete: false }, now)).toBe("missing");
    expect(schoolBucket({ dueAt: "2026-12-28T18:00:00", missing: false, complete: false }, now)).toBe("today");
    expect(schoolBucket({ dueAt: "2026-12-30T18:00:00.000Z", missing: false, complete: false }, now)).toBe("upcoming");
  });
});
