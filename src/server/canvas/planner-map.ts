import type { CanvasPlannerItemRecord, CanvasPlannerRemoteItem } from "@/server/canvas/types";

function asString(value: unknown): string {
  if (typeof value === "string") {
    return value;
  }
  if (typeof value === "number") {
    return String(value);
  }
  return "";
}

export function plannerItemKey(item: CanvasPlannerRemoteItem): string {
  const type = item.plannable_type || "item";
  const id = asString(item.plannable_id) || asString(item.plannable?.id) || "unknown";
  return `${type}:${id}`;
}

export function persistablePlannerItem(
  item: CanvasPlannerRemoteItem,
  courseNames: Map<string, string>,
): Omit<CanvasPlannerItemRecord, "id" | "familyId" | "connectionId" | "personId"> | null {
  const dueRaw = item.plannable?.due_at || item.plannable?.todo_date || item.plannable_date || null;
  const dueAt = dueRaw ? new Date(dueRaw) : null;
  if (dueAt && Number.isNaN(dueAt.getTime())) {
    return null;
  }
  const submissions = item.submissions && item.submissions !== false ? item.submissions : null;
  const submitted = Boolean(submissions?.submitted || submissions?.excused);
  const complete = Boolean(item.planner_override?.marked_complete || submitted);
  return {
    canvasItemKey: plannerItemKey(item),
    title: item.plannable?.title || item.plannable?.name || "Canvas item",
    courseName: item.course_id ? courseNames.get(String(item.course_id)) ?? "" : "",
    plannableType: item.plannable_type || "",
    dueAt: dueAt ? dueAt.toISOString() : null,
    htmlUrl: item.html_url || item.plannable?.html_url || "",
    submitted,
    missing: Boolean(submissions?.missing),
    late: Boolean(submissions?.late),
    graded: Boolean(submissions?.graded),
    complete,
  };
}

export function schoolBucket(item: { dueAt: string | null; missing: boolean; complete: boolean }, now = new Date()) {
  if (item.complete) {
    return "upcoming";
  }
  if (!item.dueAt) {
    return item.missing ? "missing" : "upcoming";
  }
  const due = new Date(item.dueAt);
  if (item.missing || due.getTime() < now.getTime()) {
    return "missing";
  }
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  const end = new Date(start);
  end.setDate(end.getDate() + 1);
  if (due >= start && due < end) {
    return "today";
  }
  return "upcoming";
}
