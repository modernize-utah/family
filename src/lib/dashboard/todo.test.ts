import { buildTodo } from "@/lib/dashboard/todo";
import { canToggleItem, dueDay, overallStatus, responsibilityItems } from "@/lib/responsibility-status";
import type { VisibleCalendarEvent } from "@/server/calendar/types";
import type { Turn } from "@/server/turns/types";

const today = new Date(2026, 11, 29); // Tuesday
const assign = (personId: string) => ({ slotId: null, slotName: null, personId, personName: personId });

function turn(id: string, patch: Partial<Turn> = {}): Turn {
  return {
    id, slug: id, title: id, interval: "daily", nextDate: "2026-12-29", deadline: null, timeZone: "UTC",
    trackIfDone: true, requiresCheck: false, roundNumber: 1, slots: [], tasks: [], taskChecks: [], checklistChecks: [], completions: [],
    currentAssignments: [assign("ada")], ...patch,
  } as Turn;
}
const done = (personId = "ada") => [{ roundNumber: 1, personId, slotId: null, done: true }] as Turn["completions"];
const event = (id: string, patch: Partial<VisibleCalendarEvent> = {}) =>
  ({ id, startsAt: new Date(2026, 11, 29, 9).toISOString(), endsAt: new Date(2026, 11, 29, 10).toISOString(), allDay: false, destination: "family", ownerPersonId: "bob", ...patch }) as VisibleCalendarEvent;
const status = (t: Turn) => overallStatus(responsibilityItems(t, "2026-12-29"));

describe("responsibility status", () => {
  const task = { id: "t", title: "T", instructions: "", position: 0, checklist: [] };
  const check = (d: boolean, verified: boolean) => [{ taskId: "t", roundNumber: 1, personId: "ada", done: d, verified }] as Turn["taskChecks"];

  it("derives each status", () => {
    expect(status(turn("a"))).toBe("todo");
    expect(status(turn("a", { nextDate: "2026-12-28" }))).toBe("overdue");
    expect(status(turn("a", { nextDate: "2026-12-28", trackIfDone: false }))).toBe("todo");
    expect(status(turn("a", { completions: done() }))).toBe("done");
    expect(status(turn("a", { requiresCheck: true, completions: done() }))).toBe("checked");
    expect(status(turn("a", { requiresCheck: true, tasks: [task], taskChecks: check(true, false) }))).toBe("ready");
    expect(status(turn("a", { requiresCheck: true, tasks: [task], taskChecks: check(true, true) }))).toBe("checked");
  });

  it("reads one-time goals in their own time zone", () => {
    expect(dueDay(turn("a", { interval: "once", deadline: "2026-12-29T00:00:00.000Z", timeZone: "Asia/Tokyo" }))).toBe("2026-12-29");
  });

  it("only allows toggling when the server would", () => {
    const item = (patch: Partial<Turn> = {}) => responsibilityItems(turn("a", patch), "2026-12-29")[0];
    expect(canToggleItem(item(), "ada", false)).toBe(true);
    expect(canToggleItem(item(), "bob", false)).toBe(false);
    expect(canToggleItem(item(), "bob", true)).toBe(true);
    expect(canToggleItem(item({ requiresCheck: true }), "ada", false)).toBe(false);
    expect(canToggleItem(item({ tasks: [{ ...task, checklist: [{ id: "c", title: "c", position: 0 }] }] }), "ada", false)).toBe(false);
    expect(canToggleItem(item({ tasks: [{ ...task, checklist: [{ id: "c", title: "c", position: 0 }] }] }), "bob", true)).toBe(true);
  });
});

describe("to-do list", () => {
  const input = {
    today,
    personId: "ada",
    onlyMine: true,
    responsibilities: [
      turn("late", { nextDate: "2026-12-20" }),
      turn("old-done", { nextDate: "2026-12-20", completions: done() }),
      turn("now"),
      turn("theirs", { currentAssignments: [assign("bob")] }),
      turn("friday", { nextDate: "2027-01-01" }),
    ],
    events: [event("fam"), event("bobs", { destination: "personal" })],
  };
  const keys = (groups: ReturnType<typeof buildTodo>) => groups.map((g) => [g.key, g.entries.map((e) => e.key)]);

  it("collects today plus overdue work", () => {
    expect(keys(buildTodo({ ...input, range: "day" }))).toEqual([
      ["overdue", ["late:ada"]],
      ["2026-12-29", ["now:ada", "2026-12-29:fam"]],
    ]);
  });

  it("groups the week and can include everyone", () => {
    expect(keys(buildTodo({ ...input, range: "week", onlyMine: false })).slice(1)).toEqual([
      ["2026-12-29", ["now:ada", "theirs:bob", "2026-12-29:fam", "2026-12-29:bobs"]],
      ["2027-01-01", ["friday:ada"]],
    ]);
  });
});
