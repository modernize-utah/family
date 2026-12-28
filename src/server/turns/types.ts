import type { TurnEventKind, TurnInterval, TurnKind } from "@/server/turns/constants";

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
  createdByPersonId: string;
  createdByName: string;
  queuePersonIds: string[];
  roundNumber: number;
  participants: TurnParticipant[];
  slots: TurnSlot[];
  currentAssignments: TurnAssignment[];
  completions: TurnCompletion[];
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
};

export type TurnCompletionInput = {
  slotId?: string | null;
  personId: string;
  done: boolean;
  completedOn?: string | null;
  checkedByPersonId?: string | null;
};
