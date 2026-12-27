import type {
  AssignmentPriority,
  AssignmentStatus,
  AssignmentType,
  RecurrenceCadence,
} from "@/server/assignments/constants";

export type AssignmentComment = {
  id: string;
  assignmentId: string;
  authorPersonId: string;
  authorName: string;
  body: string;
  notifyEmail: boolean;
  createdAt: string;
};

export type AssignmentStatusEvent = {
  id: string;
  assignmentId: string;
  fromStatus: string;
  toStatus: string;
  changedByPersonId: string;
  changedByName: string;
  createdAt: string;
};

export type Assignment = {
  id: string;
  familyId: string;
  familySlug: string;
  title: string;
  description: string;
  deadline: string | null;
  timeZone: string;
  assignedToPersonId: string;
  assignedByPersonId: string;
  assignedToName: string;
  assignedByName: string;
  type: AssignmentType;
  status: AssignmentStatus;
  tags: string[];
  priority: AssignmentPriority;
  recurring: boolean;
  recurrenceCadence: RecurrenceCadence | "";
  recurrenceWeekday: number | null;
  recurrenceTime: string;
  reminderBeforeMinutes: number | null;
  reminderFiredAt: string | null;
  reminderDismissedAt: string | null;
  reminderEmailedAt: string | null;
  reminderActive: boolean;
  createdAt: string;
  updatedAt: string;
  comments?: AssignmentComment[];
  statusEvents?: AssignmentStatusEvent[];
};

export type AssignmentInput = {
  title: string;
  description?: string;
  deadline?: string | null;
  timeZone?: string;
  assignedToPersonId: string;
  type?: string;
  tags?: string[];
  priority?: string;
  recurring?: boolean;
  recurrenceCadence?: string;
  recurrenceWeekday?: number | null;
  recurrenceTime?: string;
  reminderBeforeMinutes?: number | null;
};

export type AssignmentPatch = {
  title?: string;
  description?: string;
  deadline?: string | null;
  timeZone?: string;
  assignedToPersonId?: string;
  type?: string;
  tags?: string[];
  priority?: string;
  recurring?: boolean;
  recurrenceCadence?: string;
  recurrenceWeekday?: number | null;
  recurrenceTime?: string;
  reminderBeforeMinutes?: number | null;
};

export type AssignmentListQuery = {
  box?: string;
  status?: string;
  priority?: string;
  sort?: string;
};
