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

export type TurnTask = {
  id: string;
  title: string;
  position: number;
};

export type TurnTaskCheck = {
  id: string;
  taskId: string;
  roundNumber: number;
  personId: string;
  personName: string;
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
  nextDate: string | null;
  trackCompletion: boolean;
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
  comments: TurnComment[];
  events: TurnEvent[];
  createdAt: string;
  updatedAt: string;
};

export type TurnInput = {
  title: string;
  description?: string;
  interval?: string;
  intervalLabel?: string;
  weekday?: number | null;
  nextDate?: string | null;
  trackCompletion?: boolean;
  kind?: TurnKind;
  rotate?: boolean;
  participantPersonIds: string[];
  slotNames?: string[];
  taskTitles?: string[];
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
  nextDate?: string | null;
  trackCompletion?: boolean;
  rotate?: boolean;
  participantPersonIds?: string[];
  slotNames?: string[];
  taskTitles?: string[];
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
};

export type TurnTaskCheckInput = {
  taskId: string;
  personId: string;
  done: boolean;
};
