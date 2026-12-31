import { isIanaTimeZone, localDateKey } from "./dates";
import type { Turn, TurnTask } from "./turn-types";

export function recordedCompletion(turn: Turn, assignment: Turn["currentAssignments"][number]) {
  return turn.completions.find((item) => {
    if (item.roundNumber !== turn.roundNumber) {
      return false;
    }
    return turn.slots.length === 0 ? item.personId === assignment.personId : item.slotId === assignment.slotId;
  });
}

export function recordedTaskCheck(turn: Turn, taskId: string, personId: string) {
  return turn.taskChecks.find(
    (item) => item.taskId === taskId && item.roundNumber === turn.roundNumber && item.personId === personId,
  );
}

export function assignedTasksFor(turn: Turn, personId: string) {
  const taskIds = turn.currentAssignments
    .filter((assignment) => assignment.personId === personId && assignment.taskId)
    .map((assignment) => assignment.taskId);
  if (taskIds.length === 0) {
    return turn.tasks;
  }
  return turn.tasks.filter((task) => taskIds.includes(task.id));
}

export function responsibilityTaskCards(turn: Turn) {
  const cards: Array<{ personId: string; personName: string; task: Turn["tasks"][number] }> = [];
  const seen = new Set<string>();
  for (const assignment of turn.currentAssignments) {
    const tasks = assignment.taskId
      ? turn.tasks.filter((task) => task.id === assignment.taskId)
      : assignedTasksFor(turn, assignment.personId);
    for (const task of tasks) {
      const key = `${assignment.personId}-${task.id}`;
      if (seen.has(key)) {
        continue;
      }
      seen.add(key);
      cards.push({ personId: assignment.personId, personName: assignment.personName, task });
    }
  }
  return cards;
}

export function currentHolderNames(turn: Turn) {
  return [...new Set(turn.currentAssignments.map((assignment) => assignment.personName))].join(", ");
}

export function checklistItemChecked(turn: Turn, itemId: string, personId: string) {
  return turn.checklistChecks.find(
    (item) => item.itemId === itemId && item.roundNumber === turn.roundNumber && item.personId === personId && item.done,
  );
}

export function checklistOverrideKey(personId: string, itemId: string) {
  return `${personId}:${itemId}`;
}

export function checklistItemDone(
  turn: Turn,
  itemId: string,
  personId: string,
  optimistic: Record<string, boolean>,
) {
  const key = checklistOverrideKey(personId, itemId);
  if (Object.prototype.hasOwnProperty.call(optimistic, key)) {
    return optimistic[key];
  }
  return Boolean(checklistItemChecked(turn, itemId, personId));
}

export function taskChecklistComplete(
  turn: Turn,
  task: Turn["tasks"][number],
  personId: string,
  optimistic: Record<string, boolean> = {},
) {
  return task.checklist.every((item) => checklistItemDone(turn, item.id, personId, optimistic));
}

export type ResponsibilityStatus = "todo" | "overdue" | "ready" | "done" | "checked";

export const STATUS_LABELS: Record<ResponsibilityStatus, string> = {
  todo: "To do",
  overdue: "Overdue",
  ready: "Ready for check",
  done: "Done",
  checked: "Checked",
};

export function isFinished(status: ResponsibilityStatus) {
  return status === "done" || status === "checked";
}

export function tracksCompletion(turn: Turn) {
  return turn.trackIfDone || turn.requiresCheck;
}

/** The calendar day a responsibility is due, as YYYY-MM-DD. */
export function dueDay(turn: Turn): string | null {
  if (turn.interval !== "once") {
    return turn.nextDate ? turn.nextDate.slice(0, 10) : null;
  }
  if (!turn.deadline) {
    return null;
  }
  const date = new Date(turn.deadline);
  if (Number.isNaN(date.getTime())) {
    return null;
  }
  if (!turn.timeZone || !isIanaTimeZone(turn.timeZone)) {
    return localDateKey(date);
  }
  // Assembled from parts because some Android runtimes ignore the locale's date order.
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: turn.timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(date);
  const part = (type: string) => parts.find((item) => item.type === type)?.value ?? "";
  return `${part("year")}-${part("month").padStart(2, "0")}-${part("day").padStart(2, "0")}`;
}

export type ResponsibilityItem = {
  key: string;
  turn: Turn;
  task: TurnTask | null;
  personId: string;
  personName: string;
  due: string | null;
  status: ResponsibilityStatus;
};

function statusOf(turn: Turn, due: string | null, today: string, done: boolean, verified: boolean): ResponsibilityStatus {
  if (verified) return "checked";
  if (done) return turn.requiresCheck ? "ready" : "done";
  return due && due < today && tracksCompletion(turn) ? "overdue" : "todo";
}

/** One item per assigned task, or per assignee when there are no tasks. */
export function responsibilityItems(turn: Turn, today: string): ResponsibilityItem[] {
  const due = dueDay(turn);
  if (turn.tasks.length > 0) {
    return responsibilityTaskCards(turn).map(({ personId, personName, task }) => {
      const check = recordedTaskCheck(turn, task.id, personId);
      return {
        key: `${turn.id}:${task.id}:${personId}`,
        turn,
        task,
        personId,
        personName,
        due,
        status: statusOf(turn, due, today, Boolean(check?.done), Boolean(check?.verified)),
      };
    });
  }
  return turn.currentAssignments.map((assignment) => {
    const done = Boolean(recordedCompletion(turn, assignment)?.done);
    // Without tasks, only someone else's check can complete a responsibility that requires one.
    return {
      key: `${turn.id}:${assignment.personId}`,
      turn,
      task: null,
      personId: assignment.personId,
      personName: assignment.personName,
      due,
      status: statusOf(turn, due, today, done, done && turn.requiresCheck),
    };
  });
}

const STATUS_ORDER: ResponsibilityStatus[] = ["overdue", "todo", "ready", "done", "checked"];

/** The least advanced status among the items. */
export function overallStatus(items: ResponsibilityItem[]): ResponsibilityStatus {
  return STATUS_ORDER.find((status) => items.some((item) => item.status === status)) ?? "todo";
}

export function canToggleItem(item: ResponsibilityItem, viewerId: string, canHelp: boolean) {
  const { turn, task } = item;
  if (!turn.trackIfDone || item.status === "checked" || (item.personId !== viewerId && !canHelp)) {
    return false;
  }
  if (!task) {
    return !turn.requiresCheck && turn.slots.length === 0;
  }
  return item.status === "done" || item.status === "ready" || taskChecklistComplete(turn, task, item.personId);
}
