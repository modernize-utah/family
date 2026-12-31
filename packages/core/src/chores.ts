import { localDateKey, parseDateKey } from "./dates";
import { dueDay, isFinished, overallStatus, responsibilityItems, tracksCompletion, type ResponsibilityItem, type ResponsibilityStatus } from "./responsibility-status";
import { DAILY_WHEN_LABELS, intervalDisplay, MONTH_LABELS, RESPONSIBILITY_PRIORITIES, WEEKDAY_LABELS } from "./turn-constants";
import type { Turn } from "./turn-types";

export type ChoreRow = {
  turn: Turn;
  items: ResponsibilityItem[];
  status: ResponsibilityStatus;
  due: string | null;
};

/** Responsibilities with unfinished work first, then by due day and priority. */
export function choreRows(turns: Turn[], today: string, onlyPersonId?: string): ChoreRow[] {
  return turns
    .filter((turn) => turn.kind === "responsibility")
    .map((turn) => {
      const items = responsibilityItems(turn, today).filter((item) => !onlyPersonId || item.personId === onlyPersonId);
      return { turn, items, status: overallStatus(items), due: dueDay(turn) };
    })
    .filter((row) => !onlyPersonId || row.items.length > 0)
    .sort(
      (a, b) =>
        Number(isFinished(a.status)) - Number(isFinished(b.status)) ||
        (a.due ?? "9999").localeCompare(b.due ?? "9999") ||
        RESPONSIBILITY_PRIORITIES.indexOf(a.turn.priority) - RESPONSIBILITY_PRIORITIES.indexOf(b.turn.priority),
    );
}

export const isOpenChore = (row: ChoreRow) => row.status === "todo" || row.status === "overdue";

/** What this person still has to do, leaving out work due after today. */
export function choresDueNow(turns: Turn[], today: string, personId: string): ChoreRow[] {
  return choreRows(turns, today, personId).filter((row) => isOpenChore(row) && (row.due ? row.due <= today : tracksCompletion(row.turn)));
}

export function dayLabel(key: string, today: string): string {
  const day = parseDateKey(key);
  const now = parseDateKey(today);
  if (!day || !now) return key;
  const offset = (days: number) => localDateKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() + days));
  if (key === today) return "Today";
  if (key === offset(1)) return "Tomorrow";
  if (key === offset(-1)) return "Yesterday";
  return day.toLocaleDateString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
    ...(day.getFullYear() === now.getFullYear() ? {} : { year: "numeric" }),
  });
}

export function scheduleLabel(turn: Turn): string {
  const when = turn.whenValue ?? turn.weekday;
  let detail = "";
  if (when != null) {
    if (turn.interval === "daily") detail = DAILY_WHEN_LABELS[when] ?? "";
    else if (turn.interval === "weekly" || turn.interval === "other") detail = WEEKDAY_LABELS[when] ?? "";
    else if (turn.interval === "monthly") detail = `Day ${when}`;
    else if (turn.interval === "yearly") detail = MONTH_LABELS[when - 1] ?? "";
  }
  return [intervalDisplay(turn.interval, turn.intervalLabel), detail].filter(Boolean).join(" · ");
}

/** Everyone in a single-holder rotation, starting with whoever is up now. */
export function rotationOrder(turn: Turn) {
  const queued = turn.queuePersonIds.flatMap((id) => turn.participants.filter((participant) => participant.personId === id));
  return [...queued, ...turn.participants.filter((participant) => !turn.queuePersonIds.includes(participant.personId))];
}

/** Skipping moves someone to the end of this round, so it does nothing for the last person. */
export const canSkipTurn = (turn: Turn) => turn.queuePersonIds.length > 1;

export type ChoreActions = { toggle: boolean; check: boolean; editChecklist: boolean };

/** Mirrors the server's rules so the app only offers actions that will succeed. */
export function choreActions(item: ResponsibilityItem, viewerId: string, canHelp: boolean): ChoreActions {
  const { turn, task, status } = item;
  const mine = item.personId === viewerId;
  const canAct = mine || canHelp;
  const check = turn.requiresCheck && !mine && status !== "checked";
  if (task) {
    return { toggle: turn.trackIfDone && canAct && status !== "checked", check, editChecklist: canAct && status !== "checked" };
  }
  // Without tasks, only someone else's check can complete work that requires one.
  return { toggle: turn.trackIfDone && !turn.requiresCheck && canAct, check, editChecklist: false };
}

export function canDismissReminder(turn: Turn, viewerId: string) {
  return turn.createdByPersonId === viewerId || turn.currentAssignments.some((assignment) => assignment.personId === viewerId);
}

/** The in-app route for a notification, or null when that screen only exists on the website. */
export function notificationRoute(url: string, tag?: unknown): string | null {
  const match = /^\/(responsibilities|turns)\/([^/?#]+)\/?$/.exec(url);
  if (!match) return null;
  let key: string;
  try {
    key = decodeURIComponent(match[2]);
  } catch {
    return null;
  }
  // Slugs repeat across families. The tag carries the unique id.
  const id = typeof tag === "string" ? /^(?:reminder|ready):([^:]+)/.exec(tag)?.[1] : undefined;
  return `/chore/${encodeURIComponent(id ?? key)}`;
}
