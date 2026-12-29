import type { ResponsibilityPriority, TurnEventKind, TurnInterval, TurnKind } from "@/server/turns/constants";

export type TurnParticipant = {
  personId: string;
  name: string;
  position: number;
};

export type TurnSlot = {
  id: string;
  name: string;
  position: number;
};

export type TurnAssignment = {
  slotId: string | null;
  slotName: string | null;
  taskId?: string | null;
  taskTitle?: string | null;
  personId: string;
  personName: string;
};

export type TurnCompletion = {
  id: string;
  slotId: string | null;
  slotName: string | null;
  roundNumber: number;
  personId: string;
  personName: string;
  done: boolean;
  completedOn: string | null;
  checkedAt: string | null;
  checkedByPersonId: string | null;
  checkedByName: string | null;
  recordedByPersonId: string;
  recordedByName: string;
  createdAt: string;
  updatedAt: string;
};

export type TurnTaskChecklistItem = {
  id: string;
  title: string;
  position: number;
};

export type TurnTask = {
  id: string;
  title: string;
  instructions: string;
  position: number;
  checklist: TurnTaskChecklistItem[];
};

export type TurnTaskCheck = {
  id: string;
  taskId: string;
  roundNumber: number;
  personId: string;
  personName: string;
  done: boolean;
  doneAt: string | null;
  checkedAt: string | null;
  checkedByPersonId: string | null;
  checkedByName: string | null;
  verified: boolean;
  verifiedAt: string | null;
  verifiedByPersonId: string | null;
  verifiedByName: string | null;
};

export type TurnTaskChecklistCheck = {
  id: string;
  taskId: string;
  itemId: string;
  roundNumber: number;
  personId: string;
  done: boolean;
  checkedAt: string | null;
  checkedByPersonId: string | null;
  checkedByName: string | null;
};

export type TurnComment = {
  id: string;
  turnId: string;
  authorPersonId: string;
  authorName: string;
  body: string;
  notifyEmail: boolean;
  createdAt: string;
};

export type TurnEvent = {
  id: string;
  kind: TurnEventKind;
  actorPersonId: string;
  actorName: string;
  personId: string | null;
  personName: string | null;
  roundNumber: number;
  detail: string;
  createdAt: string;
};

export type ReadyAlert = {
  id: string;
  familyId: string;
  familySlug: string;
  turnId: string;
  turnSlug: string;
  title: string;
  taskId: string | null;
  taskTitle: string | null;
  personId: string;
  personName: string;
  roundNumber: number;
};

export type Turn = {
  id: string;
  familyId: string;
  familySlug: string;
  slug: string;
  title: string;
  description: string;
  interval: TurnInterval;
  intervalLabel: string;
  weekday: number | null;
  whenValue: number | null;
  nextDate: string | null;
  trackCompletion: boolean;
  trackIfDone: boolean;
  requiresCheck: boolean;
  kind: TurnKind;
  rotate: boolean;
  deadline: string | null;
  timeZone: string;
  priority: ResponsibilityPriority;
  tags: string[];
  reminderBeforeMinutes: number | null;
  reminderFiredAt: string | null;
  reminderDismissedAt: string | null;
  reminderEmailedAt: string | null;
  reminderPushedAt: string | null;
  reminderActive: boolean;
  createdByPersonId: string;
  createdByName: string;
  queuePersonIds: string[];
  roundNumber: number;
  participants: TurnParticipant[];
  slots: TurnSlot[];
  currentAssignments: TurnAssignment[];
  completions: TurnCompletion[];
  tasks: TurnTask[];
  taskChecks: TurnTaskCheck[];
  checklistChecks: TurnTaskChecklistCheck[];
  comments: TurnComment[];
  events: TurnEvent[];
  createdAt: string;
  updatedAt: string;
};

export type TurnTaskInput = {
  title: string;
  instructions?: string;
  checklist?: string[];
};

export type TurnInput = {
  title: string;
  description?: string;
  interval?: string;
  intervalLabel?: string;
  weekday?: number | null;
  whenValue?: number | null;
  nextDate?: string | null;
  trackCompletion?: boolean;
  trackIfDone?: boolean;
  requiresCheck?: boolean;
  kind?: TurnKind;
  rotate?: boolean;
  participantPersonIds: string[];
  slotNames?: string[];
  taskTitles?: string[];
  tasks?: TurnTaskInput[];
  deadline?: string | null;
  timeZone?: string;
  priority?: string;
  tags?: string[];
  reminderBeforeMinutes?: number | null;
};

export type TurnPatch = {
  title?: string;
  description?: string;
  interval?: string;
  intervalLabel?: string;
  weekday?: number | null;
  whenValue?: number | null;
  nextDate?: string | null;
  trackCompletion?: boolean;
  trackIfDone?: boolean;
  requiresCheck?: boolean;
  rotate?: boolean;
  participantPersonIds?: string[];
  slotNames?: string[];
  taskTitles?: string[];
  tasks?: TurnTaskInput[];
  deadline?: string | null;
  timeZone?: string;
  priority?: string;
  tags?: string[];
  reminderBeforeMinutes?: number | null;
};

export type TurnCompletionInput = {
  slotId?: string | null;
  personId: string;
  done: boolean;
  completedOn?: string | null;
  checkedByPersonId?: string | null;
  verified?: boolean;
};

export type TurnTaskCheckInput = {
  taskId: string;
  personId: string;
  done: boolean;
  verified?: boolean;
};

export type TurnTaskChecklistCheckInput = {
  itemId: string;
  personId: string;
  done: boolean;
};

export type TurnTaskReviewInput = {
  taskId: string;
  personId: string;
  checkedItemIds: string[];
  approved: boolean;
};
