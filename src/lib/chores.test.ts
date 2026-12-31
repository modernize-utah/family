import { canDismissReminder, canSkipTurn, choreActions, choreRows, choresDueNow, dayLabel, notificationRoute, rotationOrder, scheduleLabel } from "@family/core/chores";
import { responsibilityItems } from "@/lib/responsibility-status";
import type { Turn } from "@/server/turns/types";

const today = "2026-12-30";
const assign = (personId: string) => ({ slotId: null, slotName: null, personId, personName: personId });
const task = { id: "t", title: "T", instructions: "", position: 0, checklist: [] };

function turn(id: string, patch: Partial<Turn> = {}): Turn {
  return {
    id, slug: id, title: id, kind: "responsibility", interval: "daily", intervalLabel: "", whenValue: 0, weekday: null,
    nextDate: today, deadline: null, timeZone: "UTC", priority: "Normal", createdByPersonId: "parent",
    trackIfDone: true, requiresCheck: false, roundNumber: 1, slots: [], tasks: [], taskChecks: [], checklistChecks: [], completions: [],
    participants: [], currentAssignments: [assign("ada")], ...patch,
  } as Turn;
}
const done = [{ roundNumber: 1, personId: "ada", slotId: null, done: true }] as Turn["completions"];
const ids = (rows: { turn: Turn }[]) => rows.map((row) => row.turn.id);

describe("chores", () => {
  const turns = [
    turn("finished", { nextDate: "2026-12-01", completions: done }),
    turn("later", { nextDate: "2027-01-05" }),
    turn("now"),
    turn("urgent", { priority: "Urgent" }),
    turn("late", { nextDate: "2026-12-28" }),
    turn("theirs", { currentAssignments: [assign("bob")] }),
    turn("rotation", { kind: "turn" }),
  ];

  it("sorts unfinished work by due day and priority", () => {
    expect(ids(choreRows(turns, today))).toEqual(["late", "urgent", "now", "theirs", "later", "finished"]);
    expect(ids(choreRows(turns, today, "bob"))).toEqual(["theirs"]);
  });

  it("summarizes what one person has due", () => {
    expect(ids(choresDueNow(turns, today, "ada"))).toEqual(["late", "urgent", "now"]);
  });

  it("offers only the actions the server allows", () => {
    const actions = (patch: Partial<Turn>, viewer: string, canHelp = false) =>
      choreActions(responsibilityItems(turn("a", patch), today)[0], viewer, canHelp);
    expect(actions({}, "ada")).toEqual({ toggle: true, check: false, editChecklist: false });
    expect(actions({}, "bob").toggle).toBe(false);
    expect(actions({}, "bob", true).toggle).toBe(true);
    expect(actions({ requiresCheck: true }, "ada")).toEqual({ toggle: false, check: false, editChecklist: false });
    expect(actions({ requiresCheck: true }, "bob").check).toBe(true);
    expect(actions({ requiresCheck: true, completions: done }, "bob").check).toBe(false);
    expect(actions({ requiresCheck: true, tasks: [task] }, "ada")).toEqual({ toggle: true, check: false, editChecklist: true });
    expect(actions({ requiresCheck: true, tasks: [task] }, "bob")).toEqual({ toggle: false, check: true, editChecklist: false });
  });

  it("limits reminder dismissal", () => {
    expect(canDismissReminder(turn("a"), "ada")).toBe(true);
    expect(canDismissReminder(turn("a"), "parent")).toBe(true);
    expect(canDismissReminder(turn("a"), "bob")).toBe(false);
  });

  it("labels days and schedules", () => {
    expect(dayLabel(today, today)).toBe("Today");
    expect(dayLabel("2026-12-31", today)).toBe("Tomorrow");
    expect(dayLabel("2026-12-29", today)).toBe("Yesterday");
    expect(scheduleLabel(turn("a"))).toBe("Daily · Morning");
    expect(scheduleLabel(turn("a", { interval: "weekly", whenValue: null, weekday: 5 }))).toBe("Weekly · Friday");
  });

  it("starts the rotation with the current holder", () => {
    const participants = ["ada", "bob", "cy"].map((personId, position) => ({ personId, name: personId, position }));
    expect(rotationOrder(turn("a", { participants, queuePersonIds: ["cy", "bob"] })).map((p) => p.personId)).toEqual(["cy", "bob", "ada"]);
    expect(canSkipTurn(turn("a", { queuePersonIds: ["cy", "bob"] }))).toBe(true);
    expect(canSkipTurn(turn("a", { queuePersonIds: ["cy"] }))).toBe(false);
  });

  it("routes responsibility notifications into the app", () => {
    expect(notificationRoute("/responsibilities/dishes", "reminder:turn_1")).toBe("/chore/turn_1");
    expect(notificationRoute("/responsibilities/dishes", "ready:turn_1:task_1:p1")).toBe("/chore/turn_1");
    expect(notificationRoute("/responsibilities/dishes")).toBe("/chore/dishes");
    expect(notificationRoute("/responsibilities/%E0%A4%A")).toBeNull();
    expect(notificationRoute("/messages/conv_1", "conversation:conv_1")).toBeNull();
    expect(notificationRoute("/meals?request=1")).toBeNull();
  });
});
