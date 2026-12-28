import { TASK_COMPLETED, TASK_NEEDS_ACTION } from "@/server/tasks/constants";
import type { GoogleTaskEntry, GoogleTaskRecord, VisibleGoogleTask } from "@/server/tasks/types";

export function googleTaskDue(value: string | undefined): Date | null {
  if (!value) {
    return null;
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return null;
  }
  return new Date(`${date.toISOString().slice(0, 10)}T00:00:00.000Z`);
}

export function googleTaskDueDate(value: string | null | undefined): string | null {
  if (!value) {
    return null;
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return value;
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return null;
  }
  return date.toISOString().slice(0, 10);
}

export function googleTaskWriteBody(input: {
  title: string;
  notes: string;
  due: string | null;
  completed: boolean;
}) {
  return {
    title: input.title,
    notes: input.notes,
    due: input.due ? `${input.due}T00:00:00.000Z` : null,
    status: input.completed ? TASK_COMPLETED : TASK_NEEDS_ACTION,
  };
}

export function persistableGoogleTask(task: GoogleTaskEntry) {
  if (!task.id || task.deleted) {
    return null;
  }
  const due = googleTaskDue(task.due);
  return {
    googleTaskId: task.id,
    title: task.title ?? "",
    notes: task.notes ?? "",
    status: task.status === TASK_COMPLETED ? TASK_COMPLETED : TASK_NEEDS_ACTION,
    due,
    completedAt: task.completed ? new Date(task.completed) : null,
    parentGoogleTaskId: task.parent ?? null,
    position: task.position ?? "",
    hidden: Boolean(task.hidden),
  };
}

export function visibleGoogleTask(task: GoogleTaskRecord, canEdit: boolean): VisibleGoogleTask {
  return {
    id: task.id,
    listId: task.listId,
    title: task.title,
    notes: task.notes,
    status: task.status,
    due: task.due,
    completed: task.status === TASK_COMPLETED,
    parentGoogleTaskId: task.parentGoogleTaskId,
    canEdit,
  };
}
