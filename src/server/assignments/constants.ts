export const ASSIGNMENT_TYPES = ["reminder", "action", "question", "other"] as const;
export const ASSIGNMENT_STATUSES = [
  "unseen",
  "acknowledged",
  "in progress",
  "blocked",
  "cancelled",
  "completed",
] as const;
export const ASSIGNMENT_PRIORITIES = ["Urgent", "High", "Normal", "Can Wait", "Low"] as const;
export const RECURRENCE_CADENCES = ["daily", "weekly", "monthly"] as const;
export const ASSIGNMENT_BOXES = ["mine", "sent"] as const;
export const ASSIGNMENT_SORTS = ["deadline", "priority", "status"] as const;

export type AssignmentType = (typeof ASSIGNMENT_TYPES)[number];
export type AssignmentStatus = (typeof ASSIGNMENT_STATUSES)[number];
export type AssignmentPriority = (typeof ASSIGNMENT_PRIORITIES)[number];
export type RecurrenceCadence = (typeof RECURRENCE_CADENCES)[number];
export type AssignmentBox = (typeof ASSIGNMENT_BOXES)[number];
export type AssignmentSort = (typeof ASSIGNMENT_SORTS)[number];

export const PRIORITY_ORDER: Record<AssignmentPriority, number> = {
  Urgent: 0,
  High: 1,
  Normal: 2,
  "Can Wait": 3,
  Low: 4,
};

export const STATUS_ORDER: Record<AssignmentStatus, number> = {
  unseen: 0,
  acknowledged: 1,
  "in progress": 2,
  blocked: 3,
  cancelled: 4,
  completed: 5,
};

export const WEEKDAY_LABELS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"] as const;

export function isAssignmentType(value: string): value is AssignmentType {
  return (ASSIGNMENT_TYPES as readonly string[]).includes(value);
}

export function isAssignmentStatus(value: string): value is AssignmentStatus {
  return (ASSIGNMENT_STATUSES as readonly string[]).includes(value);
}

export function isAssignmentPriority(value: string): value is AssignmentPriority {
  return (ASSIGNMENT_PRIORITIES as readonly string[]).includes(value);
}

export function isRecurrenceCadence(value: string): value is RecurrenceCadence {
  return (RECURRENCE_CADENCES as readonly string[]).includes(value);
}

export function isAssignmentBox(value: string): value is AssignmentBox {
  return (ASSIGNMENT_BOXES as readonly string[]).includes(value);
}

export function isAssignmentSort(value: string): value is AssignmentSort {
  return (ASSIGNMENT_SORTS as readonly string[]).includes(value);
}

export function isClosedStatus(status: string): boolean {
  return status === "completed" || status === "cancelled";
}
