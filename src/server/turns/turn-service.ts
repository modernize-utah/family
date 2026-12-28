import type { Actor } from "@/server/auth/actor";
import {
  addTurnEvent,
  createTurnForUser,
  currentTurnPerson,
  deleteTurnForUser,
  getTurnForUser,
  listTurnsForUser,
  updateTurnForUser,
  upsertTurnCompletion,
} from "@/server/db/turn-records";
import { findFamilyForUser, getMembershipForUser, listFamilyMembers } from "@/server/db/family-records";
import { canManageFamilyMembers } from "@/server/family/constants";
import { isTurnInterval, isTurnKind, isWeekday, type TurnInterval, type TurnKind } from "@/server/turns/constants";
import { advanceQueue, gotoQueue, resetQueue, sameIdList, skipQueue, uniqueHolderIds } from "@/server/turns/rotation";
import type { Turn, TurnCompletionInput, TurnInput, TurnPatch } from "@/server/turns/types";
import { ForbiddenError, NotFoundError, ValidationError } from "@/server/tenancy/errors";

export type TurnService = ReturnType<typeof createTurnService>;

function requireUser(actor: Actor): string {
  if (!actor.userId) {
    throw new ForbiddenError("A signed-in user is required");
  }
  return actor.userId;
}

async function resolveFamily(userId: string, familyIdOrSlug: string) {
  const family = await findFamilyForUser(userId, familyIdOrSlug);
  if (!family) {
    throw new NotFoundError("Family not found");
  }
  return family;
}

async function requireMemberPerson(userId: string, familyId: string) {
  const person = await currentTurnPerson(userId);
  if (!person) {
    throw new ForbiddenError("A family member is required");
  }
  const membership = await getMembershipForUser(userId, familyId);
  if (!membership || membership.personId !== person.id) {
    throw new NotFoundError("Family not found");
  }
  const members = await listFamilyMembers(userId, familyId);
  return { person, membership, members };
}

async function requireEditor(userId: string, familyId: string) {
  const result = await requireMemberPerson(userId, familyId);
  if (!canManageFamilyMembers(result.membership)) {
    throw new ForbiddenError("Only a family editor can change turns");
  }
  return result;
}

function normalizeTitle(value: string | undefined): string {
  const title = (value ?? "").trim();
  if (!title || title.length > 160) {
    throw new ValidationError("Title is required and must be 160 characters or fewer");
  }
  return title;
}

function normalizeDescription(value: string | undefined): string {
  const description = (value ?? "").trim();
  if (description.length > 4000) {
    throw new ValidationError("Description must be 4000 characters or fewer");
  }
  return description;
}

function normalizeInterval(value: string | undefined): TurnInterval {
  const interval = (value ?? "weekly").trim() || "weekly";
  if (!isTurnInterval(interval)) {
    throw new ValidationError("Interval must be daily, weekly, monthly, yearly, or other");
  }
  return interval;
}

function normalizeIntervalLabel(interval: TurnInterval, value: string | undefined): string {
  const label = (value ?? "").trim();
  if (interval === "other" && !label) {
    throw new ValidationError("Other intervals need a short label");
  }
  if (label.length > 80) {
    throw new ValidationError("Interval label must be 80 characters or fewer");
  }
  return interval === "other" ? label : "";
}

function normalizeWeekday(value: number | null | undefined): number | null {
  if (value == null) {
    return null;
  }
  if (!isWeekday(value)) {
    throw new ValidationError("Weekday must be Sunday through Saturday");
  }
  return value;
}

function parseDateOnly(value: string | null | undefined): Date | null {
  if (value == null || value === "") {
    return null;
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new ValidationError("Date must be YYYY-MM-DD");
  }
  const date = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime())) {
    throw new ValidationError("Date must be YYYY-MM-DD");
  }
  return date;
}

function normalizeParticipants(personIds: string[] | undefined, memberIds: Set<string>): string[] {
  const unique = [...new Set((personIds ?? []).map((id) => id.trim()).filter(Boolean))];
  if (unique.length === 0) {
    throw new ValidationError("Choose at least one family member");
  }
  if (unique.some((id) => !memberIds.has(id))) {
    throw new ValidationError("Every participant must be a member of this family");
  }
  return unique;
}

function normalizeSlots(slotNames: string[] | undefined): string[] {
  const names = (slotNames ?? []).map((name) => name.trim()).filter(Boolean);
  if (names.length > 40) {
    throw new ValidationError("A turn can have at most 40 slots");
  }
  if (names.some((name) => name.length > 80)) {
    throw new ValidationError("Slot names must be 80 characters or fewer");
  }
  return names;
}

function normalizeKind(value: string | undefined, slotNames: string[]): TurnKind {
  if (value == null || value === "") {
    return slotNames.length > 0 ? "responsibility" : "turn";
  }
  if (!isTurnKind(value)) {
    throw new ValidationError("Kind must be turn or responsibility");
  }
  return value;
}

function normalizeRotate(kind: TurnKind, value: boolean | undefined): boolean {
  if (kind === "turn") {
    return true;
  }
  return value !== false;
}

function requireRotation(turn: Turn): void {
  if (!turn.rotate) {
    throw new ValidationError("This item does not rotate");
  }
}

async function loadTurn(userId: string, familyId: string, slugOrId: string): Promise<Turn> {
  const turn = await getTurnForUser(userId, familyId, slugOrId);
  if (!turn) {
    throw new NotFoundError("Turn not found");
  }
  return turn;
}

export function createTurnService() {
  return {
    async list(actor: Actor, familyIdOrSlug: string, kind?: string): Promise<Turn[]> {
      const userId = requireUser(actor);
      const family = await resolveFamily(userId, familyIdOrSlug);
      await requireMemberPerson(userId, family.id);
      if (kind != null && kind !== "" && !isTurnKind(kind)) {
        throw new ValidationError("Kind must be turn or responsibility");
      }
      return listTurnsForUser(userId, family.id, kind && isTurnKind(kind) ? kind : undefined);
    },

    async get(actor: Actor, familyIdOrSlug: string, slugOrId: string): Promise<Turn> {
      const userId = requireUser(actor);
      const family = await resolveFamily(userId, familyIdOrSlug);
      await requireMemberPerson(userId, family.id);
      return loadTurn(userId, family.id, slugOrId);
    },

    async create(actor: Actor, familyIdOrSlug: string, input: TurnInput): Promise<Turn> {
      const userId = requireUser(actor);
      const family = await resolveFamily(userId, familyIdOrSlug);
      const { person, members } = await requireEditor(userId, family.id);
      const interval = normalizeInterval(input.interval);
      const memberIds = new Set(members.map((member) => member.personId));
      const slotNames = normalizeSlots(input.slotNames);
      const kind = normalizeKind(input.kind, slotNames);
      if (kind === "turn" && slotNames.length > 0) {
        throw new ValidationError("Turns do not use slots");
      }
      const rotate = normalizeRotate(kind, input.rotate);
      return createTurnForUser(userId, family.id, {
        title: normalizeTitle(input.title),
        description: normalizeDescription(input.description),
        interval,
        intervalLabel: normalizeIntervalLabel(interval, input.intervalLabel),
        weekday: normalizeWeekday(input.weekday),
        nextDate: parseDateOnly(input.nextDate),
        trackCompletion: kind === "responsibility" ? input.trackCompletion !== false : Boolean(input.trackCompletion),
        kind,
        rotate,
        createdByPersonId: person.id,
        participantPersonIds: normalizeParticipants(input.participantPersonIds, memberIds),
        slotNames,
      });
    },

    async update(actor: Actor, familyIdOrSlug: string, slugOrId: string, input: TurnPatch): Promise<Turn> {
      const userId = requireUser(actor);
      const family = await resolveFamily(userId, familyIdOrSlug);
      const { person, members } = await requireEditor(userId, family.id);
      const turn = await loadTurn(userId, family.id, slugOrId);
      const interval = input.interval !== undefined ? normalizeInterval(input.interval) : turn.interval;
      const memberIds = new Set(members.map((member) => member.personId));
      const nextParticipants =
        input.participantPersonIds !== undefined
          ? normalizeParticipants(input.participantPersonIds, memberIds)
          : turn.participants.map((participant) => participant.personId);
      const nextSlots = input.slotNames !== undefined ? normalizeSlots(input.slotNames) : turn.slots.map((slot) => slot.name);
      if (turn.kind === "turn" && nextSlots.length > 0) {
        throw new ValidationError("Turns do not use slots");
      }
      const nextRotate = input.rotate !== undefined ? normalizeRotate(turn.kind, input.rotate) : turn.rotate;
      const participantsChanged = !sameIdList(
        nextParticipants,
        turn.participants.map((participant) => participant.personId),
      );
      const slotsChanged = !sameIdList(
        nextSlots,
        turn.slots.map((slot) => slot.name),
      );
      const resetRound = participantsChanged || slotsChanged;
      const updated = await updateTurnForUser(
        userId,
        family.id,
        turn.id,
        {
          title: input.title !== undefined ? normalizeTitle(input.title) : turn.title,
          description: input.description !== undefined ? normalizeDescription(input.description) : turn.description,
          interval,
          intervalLabel:
            input.interval !== undefined || input.intervalLabel !== undefined
              ? normalizeIntervalLabel(interval, input.intervalLabel ?? turn.intervalLabel)
              : turn.intervalLabel,
          weekday: input.weekday !== undefined ? normalizeWeekday(input.weekday) : turn.weekday,
          nextDate: input.nextDate !== undefined ? parseDateOnly(input.nextDate) : parseDateOnly(turn.nextDate),
          trackCompletion: input.trackCompletion !== undefined ? Boolean(input.trackCompletion) : turn.trackCompletion,
          rotate: nextRotate,
          queuePersonIds: resetRound ? resetQueue(nextParticipants) : turn.queuePersonIds,
          roundNumber: resetRound ? turn.roundNumber + 1 : turn.roundNumber,
        },
        {
          participantPersonIds: participantsChanged ? nextParticipants : undefined,
          slotNames: slotsChanged ? nextSlots : undefined,
        },
      );
      if (!updated) {
        throw new NotFoundError("Turn not found");
      }
      if (resetRound) {
        await addTurnEvent(userId, family.id, {
          turnId: turn.id,
          kind: "reset",
          actorPersonId: person.id,
          roundNumber: updated.roundNumber,
          detail: "Participants or slots changed",
        });
        return loadTurn(userId, family.id, updated.id);
      }
      return updated;
    },

    async remove(actor: Actor, familyIdOrSlug: string, slugOrId: string): Promise<void> {
      const userId = requireUser(actor);
      const family = await resolveFamily(userId, familyIdOrSlug);
      await requireEditor(userId, family.id);
      const turn = await loadTurn(userId, family.id, slugOrId);
      const deleted = await deleteTurnForUser(userId, family.id, turn.id);
      if (!deleted) {
        throw new NotFoundError("Turn not found");
      }
    },

    async next(actor: Actor, familyIdOrSlug: string, slugOrId: string): Promise<Turn> {
      const userId = requireUser(actor);
      const family = await resolveFamily(userId, familyIdOrSlug);
      const { person } = await requireMemberPerson(userId, family.id);
      const turn = await loadTurn(userId, family.id, slugOrId);
      if (!turn.rotate) {
        const updated = await updateTurnForUser(userId, family.id, turn.id, {
          roundNumber: turn.roundNumber + 1,
        });
        if (!updated) {
          throw new NotFoundError("Turn not found");
        }
        await addTurnEvent(userId, family.id, {
          turnId: turn.id,
          kind: "next",
          actorPersonId: person.id,
          roundNumber: turn.roundNumber,
          detail: "Interval complete",
        });
        return loadTurn(userId, family.id, turn.id);
      }
      const participantIds = turn.participants.map((participant) => participant.personId);
      const advanced = advanceQueue(turn.queuePersonIds, participantIds, turn.slots.length);
      const updated = await updateTurnForUser(userId, family.id, turn.id, {
        queuePersonIds: advanced.queuePersonIds,
        roundNumber: advanced.roundReset ? turn.roundNumber + 1 : turn.roundNumber,
      });
      if (!updated) {
        throw new NotFoundError("Turn not found");
      }
      await addTurnEvent(userId, family.id, {
        turnId: turn.id,
        kind: "next",
        actorPersonId: person.id,
        roundNumber: turn.roundNumber,
        detail: turn.currentAssignments.map((assignment) => assignment.personName).join(", "),
      });
      if (advanced.roundReset) {
        await addTurnEvent(userId, family.id, {
          turnId: turn.id,
          kind: "reset",
          actorPersonId: person.id,
          roundNumber: updated.roundNumber,
          detail: "Round complete",
        });
      }
      return loadTurn(userId, family.id, turn.id);
    },

    async skip(actor: Actor, familyIdOrSlug: string, slugOrId: string, personId: string): Promise<Turn> {
      const userId = requireUser(actor);
      const family = await resolveFamily(userId, familyIdOrSlug);
      const { person } = await requireMemberPerson(userId, family.id);
      const turn = await loadTurn(userId, family.id, slugOrId);
      requireRotation(turn);
      if (turn.slots.length > 0) {
        throw new ValidationError("Skip is only available when a turn has no slots");
      }
      const holders = uniqueHolderIds(turn.queuePersonIds, turn.slots.length);
      if (!holders.includes(personId)) {
        throw new ValidationError("Skip applies to a current holder");
      }
      const queuePersonIds = skipQueue(turn.queuePersonIds, personId, turn.slots.length);
      const updated = await updateTurnForUser(userId, family.id, turn.id, { queuePersonIds });
      if (!updated) {
        throw new NotFoundError("Turn not found");
      }
      await addTurnEvent(userId, family.id, {
        turnId: turn.id,
        kind: "skip",
        actorPersonId: person.id,
        personId,
        roundNumber: turn.roundNumber,
      });
      return loadTurn(userId, family.id, turn.id);
    },

    async goto(actor: Actor, familyIdOrSlug: string, slugOrId: string, personId: string): Promise<Turn> {
      const userId = requireUser(actor);
      const family = await resolveFamily(userId, familyIdOrSlug);
      const { person } = await requireMemberPerson(userId, family.id);
      const turn = await loadTurn(userId, family.id, slugOrId);
      requireRotation(turn);
      if (turn.slots.length > 0) {
        throw new ValidationError("Go To is only available when a turn has no slots");
      }
      const participantIds = turn.participants.map((participant) => participant.personId);
      if (!participantIds.includes(personId)) {
        throw new ValidationError("Go To applies to a participant");
      }
      const queuePersonIds = gotoQueue(participantIds, personId);
      const updated = await updateTurnForUser(userId, family.id, turn.id, { queuePersonIds });
      if (!updated) {
        throw new NotFoundError("Turn not found");
      }
      await addTurnEvent(userId, family.id, {
        turnId: turn.id,
        kind: "goto",
        actorPersonId: person.id,
        personId,
        roundNumber: turn.roundNumber,
      });
      return loadTurn(userId, family.id, turn.id);
    },

    async complete(
      actor: Actor,
      familyIdOrSlug: string,
      slugOrId: string,
      input: TurnCompletionInput,
    ): Promise<Turn> {
      const userId = requireUser(actor);
      const family = await resolveFamily(userId, familyIdOrSlug);
      const { person, members } = await requireMemberPerson(userId, family.id);
      const turn = await loadTurn(userId, family.id, slugOrId);
      if (!turn.trackCompletion) {
        throw new ValidationError("This turn does not track completion");
      }
      const assignment = turn.currentAssignments.find((item) =>
        turn.slots.length === 0 ? item.personId === input.personId : item.slotId === (input.slotId ?? null),
      );
      if (!assignment || assignment.personId !== input.personId) {
        throw new ValidationError("Completion must match a current holder");
      }
      if (!turn.rotate && turn.slots.length === 0) {
        const participantIds = new Set(turn.participants.map((participant) => participant.personId));
        if (!participantIds.has(input.personId)) {
          throw new ValidationError("Completion must match a participant");
        }
      }
      const slotted = turn.slots.length > 0;
      if (slotted && person.id === assignment.personId) {
        throw new ForbiddenError("Someone else must check this responsibility");
      }
      const memberIds = new Set(members.map((member) => member.personId));
      const checkedByPersonId = slotted ? person.id : input.checkedByPersonId?.trim() || null;
      if (checkedByPersonId && !memberIds.has(checkedByPersonId)) {
        throw new ValidationError("The checker must be a member of this family");
      }
      const done = Boolean(input.done);
      const checkedAt = slotted && done ? new Date() : null;
      await upsertTurnCompletion(userId, family.id, {
        turnId: turn.id,
        slotId: slotted ? (input.slotId ?? null) : null,
        roundNumber: turn.roundNumber,
        personId: input.personId,
        done,
        completedOn: slotted
          ? checkedAt
            ? new Date(`${checkedAt.toISOString().slice(0, 10)}T00:00:00.000Z`)
            : null
          : parseDateOnly(input.completedOn),
        checkedAt,
        checkedByPersonId: done ? checkedByPersonId : null,
        recordedByPersonId: person.id,
      });
      await addTurnEvent(userId, family.id, {
        turnId: turn.id,
        kind: "completion",
        actorPersonId: person.id,
        personId: input.personId,
        roundNumber: turn.roundNumber,
        detail: input.done ? "Done" : "Not done",
      });
      return loadTurn(userId, family.id, turn.id);
    },
  };
}
