import { householdName } from "@/lib/person-name";
import { slugCandidate, slugFromName } from "@/lib/slug";
import { isReminderActive } from "@/lib/assignment-schedule";
import { responsibilityDueAt } from "@/lib/responsibility-schedule";
import { findPersonRowInScope } from "@/server/db/current-person";
import { PARENT_KINSHIPS } from "@/server/family/constants";
import { asBoolean, asDateOnly, asIso, asString, asStringOrNull } from "@/server/db/map";
import { mapPerson } from "@/server/db/profile-records";
import { createId, withScope, type ScopedClient } from "@/server/db/scoped";
import {
  isResponsibilityPriority,
  isTurnEventKind,
  isTurnInterval,
  isTurnKind,
  type ResponsibilityPriority,
  type TurnEventKind,
  type TurnInterval,
  type TurnKind,
} from "@/server/turns/constants";
import { completeQueue, currentHolderIds, currentTaskHolderIds } from "@/server/turns/rotation";
import type {
  ReadyAlert,
  Turn,
  TurnComment,
  TurnCompletion,
  TurnEvent,
  TurnParticipant,
  TurnSlot,
  TurnTask,
  TurnTaskCheck,
  TurnTaskChecklistCheck,
  TurnTaskInput,
} from "@/server/turns/types";

function asNumberOrNull(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function asStringArray(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
}

function asDate(value: unknown): Date | null {
  if (value instanceof Date) {
    return value;
  }
  if (typeof value === "string" && value) {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? null : date;
  }
  return null;
}

function personName(row: Record<string, unknown> | null | undefined): string {
  if (!row) {
    return "Family member";
  }
  const person = mapPerson(row);
  return householdName(person);
}

async function loadNames(db: ScopedClient, personIds: string[]): Promise<Map<string, string>> {
  const names = new Map<string, string>();
  for (const personId of [...new Set(personIds.filter(Boolean))]) {
    const person = await db.person.findFirst({ where: { id: personId } });
    names.set(personId, personName(person));
  }
  return names;
}

async function familySlug(db: ScopedClient, familyId: string): Promise<string> {
  const family = await db.family.findFirst({ where: { id: familyId } });
  return family ? asString(family.slug) : "";
}

function mapParticipant(row: Record<string, unknown>, name: string): TurnParticipant {
  return {
    personId: asString(row.personId),
    name,
    position: asNumberOrNull(row.position) ?? 0,
  };
}

function mapSlot(row: Record<string, unknown>): TurnSlot {
  return {
    id: asString(row.id),
    name: asString(row.name),
    position: asNumberOrNull(row.position) ?? 0,
  };
}

function mapTask(row: Record<string, unknown>, checklist: TurnTask["checklist"]): TurnTask {
  return {
    id: asString(row.id),
    title: asString(row.title),
    instructions: asString(row.instructions),
    position: asNumberOrNull(row.position) ?? 0,
    checklist,
  };
}

function taskSatisfied(
  task: TurnTask,
  checks: TurnTaskCheck[],
  roundNumber: number,
  personId: string,
  trackIfDone: boolean,
  requiresCheck: boolean,
): boolean {
  const recorded = checks.find(
    (check) => check.taskId === task.id && check.roundNumber === roundNumber && check.personId === personId,
  );
  if (trackIfDone && !recorded?.done) {
    return false;
  }
  if (requiresCheck && !recorded?.verified) {
    return false;
  }
  if (!trackIfDone && !requiresCheck) {
    return Boolean(recorded?.done);
  }
  return true;
}

function responsibilityClosed(
  tasks: TurnTask[],
  checks: TurnTaskCheck[],
  completions: TurnCompletion[],
  roundNumber: number,
  assignments: Array<{ personId: string; taskId?: string | null }>,
  trackIfDone: boolean,
  requiresCheck: boolean,
): boolean {
  const holderIds = [...new Set(assignments.map((assignment) => assignment.personId))];
  if (holderIds.length === 0 || (!trackIfDone && !requiresCheck)) {
    return false;
  }
  if (tasks.length === 0) {
    return holderIds.every((personId) =>
      completions.some((item) => item.roundNumber === roundNumber && item.personId === personId && item.done),
    );
  }
  const taskAssignments = assignments.filter((assignment) => assignment.taskId);
  if (taskAssignments.length > 0) {
    return taskAssignments.every((assignment) => {
      const task = tasks.find((item) => item.id === assignment.taskId);
      return Boolean(
        task && taskSatisfied(task, checks, roundNumber, assignment.personId, trackIfDone, requiresCheck),
      );
    });
  }
  return holderIds.every((personId) =>
    tasks.every((task) => taskSatisfied(task, checks, roundNumber, personId, trackIfDone, requiresCheck)),
  );
}

async function hydrate(db: ScopedClient, row: Record<string, unknown>, detail: boolean): Promise<Turn> {
  const turnId = asString(row.id);
  const familyId = asString(row.familyId);
  const participantRows = await db.turnParticipant.findMany({
    where: { turnId },
    orderBy: { position: "asc" },
  });
  const slotRows = await db.turnSlot.findMany({
    where: { turnId },
    orderBy: { position: "asc" },
  });
  const taskRows = await db.turnTask.findMany({
    where: { turnId },
    orderBy: { position: "asc" },
  });
  const checklistItemRows = await db.turnTaskChecklistItem.findMany({
    where: { turnId },
    orderBy: { position: "asc" },
  });
  const checkRows = await db.turnTaskCheck.findMany({
    where: { turnId },
    orderBy: { createdAt: "desc" },
  });
  const checklistCheckRows = await db.turnTaskChecklistCheck.findMany({
    where: { turnId },
    orderBy: { createdAt: "desc" },
  });
  const completionRows = await db.turnCompletion.findMany({
    where: { turnId },
    orderBy: { createdAt: "desc" },
  });
  const commentRows = detail
    ? await db.turnComment.findMany({
        where: { turnId },
        orderBy: { createdAt: "asc" },
      })
    : [];
  const eventRows = detail
    ? await db.turnEvent.findMany({
        where: { turnId },
        orderBy: { createdAt: "desc" },
      })
    : [];

  const personIds = [
    asString(row.createdByPersonId),
    ...participantRows.map((item) => asString(item.personId)),
    ...asStringArray(row.queuePersonIds),
    ...completionRows.flatMap((item) => [
      asString(item.personId),
      asString(item.checkedByPersonId),
      asString(item.recordedByPersonId),
    ]),
    ...checkRows.flatMap((item) => [
      asString(item.personId),
      asString(item.checkedByPersonId),
      asString(item.verifiedByPersonId),
    ]),
    ...checklistCheckRows.flatMap((item) => [asString(item.personId), asString(item.checkedByPersonId)]),
    ...commentRows.map((item) => asString(item.authorPersonId)),
    ...eventRows.flatMap((item) => [asString(item.actorPersonId), asString(item.personId)]),
  ];
  const names = await loadNames(db, personIds);
  const participants = participantRows.map((item) =>
    mapParticipant(item, names.get(asString(item.personId)) ?? "Family member"),
  );
  const slots = slotRows.map(mapSlot);
  const tasks = taskRows.map((item) =>
    mapTask(
      item,
      checklistItemRows
        .filter((checklistItem) => asString(checklistItem.taskId) === asString(item.id))
        .map((checklistItem) => ({
          id: asString(checklistItem.id),
          title: asString(checklistItem.title),
          position: asNumberOrNull(checklistItem.position) ?? 0,
        })),
    ),
  );
  const queuePersonIds = asStringArray(row.queuePersonIds);
  const rotate = row.rotate !== false;
  const kindValue = asString(row.kind);
  const mappedKindForAssignments = isTurnKind(kindValue) ? kindValue : "turn";
  const participantIds = participants.map((participant) => participant.personId);
  const taskQueue = completeQueue(queuePersonIds, participantIds);
  const currentAssignments =
    mappedKindForAssignments === "responsibility" && rotate && tasks.length > 0
      ? currentTaskHolderIds(taskQueue, tasks.length).map((personId, index) => ({
          slotId: null,
          slotName: null,
          taskId: tasks[index]?.id ?? null,
          taskTitle: tasks[index]?.title ?? null,
          personId,
          personName: names.get(personId) ?? "Family member",
        }))
      : !rotate && slots.length === 0
        ? participants.map((participant) => ({
            slotId: null,
            slotName: null,
            taskId: null,
            taskTitle: null,
            personId: participant.personId,
            personName: participant.name,
          }))
        : currentHolderIds(queuePersonIds, slots.length).map((personId, index) => ({
            slotId: slots[index]?.id ?? null,
            slotName: slots[index]?.name ?? null,
            taskId: null,
            taskTitle: null,
            personId,
            personName: names.get(personId) ?? "Family member",
          }));
  const slotNames = new Map(slots.map((slot) => [slot.id, slot.name]));
  const completions: TurnCompletion[] = completionRows.map((item) => {
    const slotId = asStringOrNull(item.slotId);
    const checkedByPersonId = asStringOrNull(item.checkedByPersonId);
    return {
      id: asString(item.id),
      slotId,
      slotName: slotId ? (slotNames.get(slotId) ?? null) : null,
      roundNumber: asNumberOrNull(item.roundNumber) ?? 1,
      personId: asString(item.personId),
      personName: names.get(asString(item.personId)) ?? "Family member",
      done: asBoolean(item.done),
      completedOn: asDateOnly(item.completedOn),
      checkedAt: asIso(item.checkedAt),
      checkedByPersonId,
      checkedByName: checkedByPersonId ? (names.get(checkedByPersonId) ?? "Family member") : null,
      recordedByPersonId: asString(item.recordedByPersonId),
      recordedByName: names.get(asString(item.recordedByPersonId)) ?? "Family member",
      createdAt: asIso(item.createdAt) ?? "",
      updatedAt: asIso(item.updatedAt) ?? "",
    };
  });
  const taskChecks: TurnTaskCheck[] = checkRows.map((item) => {
    const checkedByPersonId = asStringOrNull(item.checkedByPersonId);
    return {
      id: asString(item.id),
      taskId: asString(item.taskId),
      roundNumber: asNumberOrNull(item.roundNumber) ?? 1,
      personId: asString(item.personId),
      personName: names.get(asString(item.personId)) ?? "Family member",
      done: asBoolean(item.done),
      doneAt: asIso(item.doneAt) ?? asIso(item.checkedAt),
      checkedAt: asIso(item.checkedAt),
      checkedByPersonId,
      checkedByName: checkedByPersonId ? (names.get(checkedByPersonId) ?? "Family member") : null,
      verified: asBoolean(item.verified),
      verifiedAt: asIso(item.verifiedAt),
      verifiedByPersonId: asStringOrNull(item.verifiedByPersonId),
      verifiedByName: asStringOrNull(item.verifiedByPersonId)
        ? (names.get(asString(item.verifiedByPersonId)) ?? "Family member")
        : null,
    };
  });
  const checklistChecks: TurnTaskChecklistCheck[] = checklistCheckRows.map((item) => {
    const checkedByPersonId = asStringOrNull(item.checkedByPersonId);
    return {
      id: asString(item.id),
      taskId: asString(item.taskId),
      itemId: asString(item.itemId),
      roundNumber: asNumberOrNull(item.roundNumber) ?? 1,
      personId: asString(item.personId),
      done: asBoolean(item.done),
      checkedAt: asIso(item.checkedAt),
      checkedByPersonId,
      checkedByName: checkedByPersonId ? (names.get(checkedByPersonId) ?? "Family member") : null,
    };
  });
  const comments: TurnComment[] = commentRows.map((item) => ({
    id: asString(item.id),
    turnId,
    authorPersonId: asString(item.authorPersonId),
    authorName: names.get(asString(item.authorPersonId)) ?? "Family member",
    body: asString(item.body),
    notifyEmail: asBoolean(item.notifyEmail),
    createdAt: asIso(item.createdAt) ?? "",
  }));
  const events: TurnEvent[] = eventRows.map((item) => {
    const kind = asString(item.kind);
    const personId = asStringOrNull(item.personId);
    return {
      id: asString(item.id),
      kind: isTurnEventKind(kind) ? kind : "next",
      actorPersonId: asString(item.actorPersonId),
      actorName: names.get(asString(item.actorPersonId)) ?? "Family member",
      personId,
      personName: personId ? (names.get(personId) ?? "Family member") : null,
      roundNumber: asNumberOrNull(item.roundNumber) ?? 1,
      detail: asString(item.detail),
      createdAt: asIso(item.createdAt) ?? "",
    };
  });
  const priority = asString(row.priority, "Normal");
  const deadline = asDate(row.deadline);
  const reminderBeforeMinutes = asNumberOrNull(row.reminderBeforeMinutes);
  const roundNumber = asNumberOrNull(row.roundNumber) ?? 1;
  const interval = asString(row.interval);
  const kind = asString(row.kind);
  const mappedInterval = isTurnInterval(interval) ? interval : "weekly";
  const mappedKind = isTurnKind(kind) ? kind : "turn";
  const whenValue = asNumberOrNull(row.whenValue) ?? asNumberOrNull(row.weekday);
  const nextDate = asDateOnly(row.nextDate);
  const trackIfDone = row.trackIfDone == null ? asBoolean(row.trackCompletion) : asBoolean(row.trackIfDone);
  const requiresCheck = row.requiresCheck == null ? asBoolean(row.trackCompletion) : asBoolean(row.requiresCheck);
  const dueAt =
    mappedKind === "responsibility"
      ? responsibilityDueAt({
          interval: mappedInterval,
          whenValue,
          nextDate,
          deadline,
          timeZone: asString(row.timeZone, "UTC"),
        })
      : deadline;
  return {
    id: turnId,
    familyId,
    familySlug: await familySlug(db, familyId),
    slug: asString(row.slug),
    title: asString(row.title),
    description: asString(row.description),
    interval: mappedInterval,
    intervalLabel: asString(row.intervalLabel),
    weekday: asNumberOrNull(row.weekday),
    whenValue,
    nextDate,
    trackCompletion: trackIfDone || requiresCheck || asBoolean(row.trackCompletion),
    trackIfDone,
    requiresCheck,
    kind: mappedKind,
    rotate,
    deadline: asIso(row.deadline),
    timeZone: asString(row.timeZone, "UTC"),
    priority: isResponsibilityPriority(priority) ? priority : "Normal",
    tags: asStringArray(row.tags),
    reminderBeforeMinutes,
    reminderFiredAt: asIso(row.reminderFiredAt),
    reminderDismissedAt: asIso(row.reminderDismissedAt),
    reminderEmailedAt: asIso(row.reminderEmailedAt),
    reminderPushedAt: asIso(row.reminderPushedAt),
    reminderActive: isReminderActive({
      deadline: dueAt,
      reminderBeforeMinutes,
      reminderDismissedAt: asIso(row.reminderDismissedAt),
      status: responsibilityClosed(
        tasks,
        taskChecks,
        completions,
        roundNumber,
        currentAssignments,
        trackIfDone,
        requiresCheck,
      )
        ? "closed"
        : "open",
    }),
    createdByPersonId: asString(row.createdByPersonId),
    createdByName: names.get(asString(row.createdByPersonId)) ?? "Family member",
    queuePersonIds,
    roundNumber,
    participants,
    slots,
    currentAssignments,
    completions,
    tasks,
    taskChecks,
    checklistChecks,
    comments,
    events,
    createdAt: asIso(row.createdAt) ?? "",
    updatedAt: asIso(row.updatedAt) ?? "",
  };
}

export async function currentTurnPerson(userId: string) {
  return withScope({ type: "user", userId }, async (db) => {
    const person = await findPersonRowInScope(db, userId);
    return person ? mapPerson(person) : null;
  });
}

export async function listTurnsForUser(userId: string, familyId: string, kind?: TurnKind): Promise<Turn[]> {
  return withScope({ type: "family", familyId, userId }, async (db) => {
    const rows = await db.turn.findMany({
      where: kind ? { familyId, kind } : { familyId },
      orderBy: { createdAt: "desc" },
    });
    const turns: Turn[] = [];
    for (const row of rows) {
      turns.push(await hydrate(db, row, false));
    }
    return turns;
  });
}

export async function getTurnForUser(userId: string, familyId: string, slugOrId: string): Promise<Turn | null> {
  return withScope({ type: "family", familyId, userId }, async (db) => {
    const row =
      (await db.turn.findFirst({ where: { familyId, slug: slugOrId } })) ??
      (await db.turn.findFirst({ where: { familyId, id: slugOrId } }));
    return row ? hydrate(db, row, true) : null;
  });
}

export async function getTurnByIdForUser(userId: string, slugOrId: string): Promise<Turn | null> {
  return withScope({ type: "user", userId }, async (db) => {
    const row =
      (await db.turn.findFirst({ where: { id: slugOrId } })) ?? (await db.turn.findFirst({ where: { slug: slugOrId } }));
    return row ? hydrate(db, row, true) : null;
  });
}

async function allocateSlug(db: ScopedClient, familyId: string, title: string, excludeId?: string): Promise<string> {
  const base = slugFromName(title, "turn");
  for (let attempt = 1; attempt <= 50; attempt += 1) {
    const slug = slugCandidate(base, attempt);
    const existing = await db.turn.findFirst({ where: { familyId, slug } });
    if (!existing || asString(existing.id) === excludeId) {
      return slug;
    }
  }
  return `${base}-${createId("slug").slice(-6)}`;
}

async function replaceParticipants(
  db: ScopedClient,
  turnId: string,
  familyId: string,
  personIds: string[],
): Promise<void> {
  await db.turnParticipant.deleteMany({ where: { turnId, familyId } });
  const now = new Date();
  for (const [position, personId] of personIds.entries()) {
    await db.turnParticipant.create({
      data: {
        id: createId("tpart"),
        turnId,
        familyId,
        personId,
        position,
        createdAt: now,
      },
    });
  }
}

async function replaceSlots(db: ScopedClient, turnId: string, familyId: string, slotNames: string[]): Promise<void> {
  await db.turnSlot.deleteMany({ where: { turnId, familyId } });
  const now = new Date();
  for (const [position, name] of slotNames.entries()) {
    await db.turnSlot.create({
      data: {
        id: createId("tslot"),
        turnId,
        familyId,
        name,
        position,
        createdAt: now,
      },
    });
  }
}

async function replaceTasks(db: ScopedClient, turnId: string, familyId: string, tasks: TurnTaskInput[]): Promise<void> {
  await db.turnTaskChecklistCheck.deleteMany({ where: { turnId, familyId } });
  await db.turnTaskChecklistItem.deleteMany({ where: { turnId, familyId } });
  await db.turnTask.deleteMany({ where: { turnId, familyId } });
  const now = new Date();
  for (const [position, task] of tasks.entries()) {
    const taskId = createId("ttask");
    await db.turnTask.create({
      data: {
        id: taskId,
        turnId,
        familyId,
        title: task.title,
        instructions: task.instructions ?? "",
        position,
        createdAt: now,
      },
    });
    for (const [itemPosition, title] of (task.checklist ?? []).entries()) {
      await db.turnTaskChecklistItem.create({
        data: {
          id: createId("titem"),
          taskId,
          turnId,
          familyId,
          title,
          position: itemPosition,
          createdAt: now,
        },
      });
    }
  }
}

export async function createTurnForUser(
  userId: string,
  familyId: string,
  input: {
    title: string;
    description: string;
    interval: TurnInterval;
    intervalLabel: string;
    weekday: number | null;
    whenValue: number | null;
    nextDate: Date | null;
    trackCompletion: boolean;
    trackIfDone: boolean;
    requiresCheck: boolean;
    kind: TurnKind;
    rotate: boolean;
    deadline: Date | null;
    timeZone: string;
    priority: ResponsibilityPriority;
    tags: string[];
    reminderBeforeMinutes: number | null;
    createdByPersonId: string;
    participantPersonIds: string[];
    slotNames: string[];
    tasks: TurnTaskInput[];
  },
): Promise<Turn> {
  return withScope({ type: "family", familyId, userId }, async (db) => {
    const id = createId("turn");
    const now = new Date();
    const slug = await allocateSlug(db, familyId, input.title);
    await db.turn.create({
      data: {
        id,
        familyId,
        slug,
        title: input.title,
        description: input.description,
        interval: input.interval,
        intervalLabel: input.intervalLabel,
        weekday: input.weekday,
        whenValue: input.whenValue,
        nextDate: input.nextDate,
        trackCompletion: input.trackCompletion,
        trackIfDone: input.trackIfDone,
        requiresCheck: input.requiresCheck,
        kind: input.kind,
        rotate: input.rotate,
        deadline: input.deadline,
        timeZone: input.timeZone,
        priority: input.priority,
        tags: input.tags,
        reminderBeforeMinutes: input.reminderBeforeMinutes,
        createdByPersonId: input.createdByPersonId,
        queuePersonIds: input.participantPersonIds,
        roundNumber: 1,
        createdAt: now,
        updatedAt: now,
      },
    });
    await replaceParticipants(db, id, familyId, input.participantPersonIds);
    await replaceSlots(db, id, familyId, input.slotNames);
    await replaceTasks(db, id, familyId, input.tasks);
    const row = await db.turn.findFirst({ where: { id } });
    if (!row) {
      throw new Error("Turn could not be created");
    }
    return hydrate(db, row, true);
  });
}

export async function updateTurnForUser(
  userId: string,
  familyId: string,
  turnId: string,
  data: Record<string, unknown>,
  lists?: { participantPersonIds?: string[]; slotNames?: string[]; tasks?: TurnTaskInput[] },
): Promise<Turn | null> {
  return withScope({ type: "family", familyId, userId }, async (db) => {
    await db.turn.updateMany({
      where: { id: turnId, familyId },
      data: { ...data, updatedAt: new Date() },
    });
    if (lists?.participantPersonIds) {
      await replaceParticipants(db, turnId, familyId, lists.participantPersonIds);
    }
    if (lists?.slotNames) {
      await replaceSlots(db, turnId, familyId, lists.slotNames);
    }
    if (lists?.tasks) {
      await replaceTasks(db, turnId, familyId, lists.tasks);
    }
    const row = await db.turn.findFirst({ where: { id: turnId, familyId } });
    return row ? hydrate(db, row, true) : null;
  });
}

export async function deleteTurnForUser(userId: string, familyId: string, turnId: string): Promise<boolean> {
  return withScope({ type: "family", familyId, userId }, async (db) => {
    const existing = await db.turn.findFirst({ where: { id: turnId, familyId } });
    if (!existing) {
      return false;
    }
    await db.turn.deleteMany({ where: { id: turnId, familyId } });
    return true;
  });
}

export async function addTurnEvent(
  userId: string,
  familyId: string,
  input: {
    turnId: string;
    kind: TurnEventKind;
    actorPersonId: string;
    personId?: string | null;
    roundNumber: number;
    detail?: string;
  },
): Promise<void> {
  await withScope({ type: "family", familyId, userId }, async (db) => {
    await db.turnEvent.create({
      data: {
        id: createId("tevt"),
        turnId: input.turnId,
        familyId,
        kind: input.kind,
        actorPersonId: input.actorPersonId,
        personId: input.personId ?? null,
        roundNumber: input.roundNumber,
        detail: input.detail ?? "",
        createdAt: new Date(),
      },
    });
  });
}

export async function upsertTurnCompletion(
  userId: string,
  familyId: string,
  input: {
    turnId: string;
    slotId: string | null;
    roundNumber: number;
    personId: string;
    done: boolean;
    completedOn: Date | null;
    checkedAt: Date | null;
    checkedByPersonId: string | null;
    recordedByPersonId: string;
  },
): Promise<void> {
  await withScope({ type: "family", familyId, userId }, async (db) => {
    const existing = await db.turnCompletion.findFirst({
      where: {
        turnId: input.turnId,
        familyId,
        roundNumber: input.roundNumber,
        personId: input.personId,
        slotId: input.slotId,
      },
    });
    const now = new Date();
    if (existing) {
      await db.turnCompletion.updateMany({
        where: { id: asString(existing.id), familyId },
        data: {
          done: input.done,
          completedOn: input.completedOn,
          checkedAt: input.checkedAt,
          checkedByPersonId: input.checkedByPersonId,
          recordedByPersonId: input.recordedByPersonId,
          updatedAt: now,
        },
      });
      return;
    }
    await db.turnCompletion.create({
      data: {
        id: createId("tdone"),
        turnId: input.turnId,
        familyId,
        slotId: input.slotId,
        roundNumber: input.roundNumber,
        personId: input.personId,
        done: input.done,
        completedOn: input.completedOn,
        checkedAt: input.checkedAt,
        checkedByPersonId: input.checkedByPersonId,
        recordedByPersonId: input.recordedByPersonId,
        createdAt: now,
        updatedAt: now,
      },
    });
  });
}

export async function upsertTurnTaskCheck(
  userId: string,
  familyId: string,
  input: {
    turnId: string;
    taskId: string;
    roundNumber: number;
    personId: string;
    done?: boolean;
    verified?: boolean;
    checkedByPersonId: string | null;
  },
): Promise<void> {
  await withScope({ type: "family", familyId, userId }, async (db) => {
    const existing = await db.turnTaskCheck.findFirst({
      where: {
        turnId: input.turnId,
        familyId,
        taskId: input.taskId,
        roundNumber: input.roundNumber,
        personId: input.personId,
      },
    });
    const now = new Date();
    const nextDone = input.done ?? (existing ? asBoolean(existing.done) : false);
    const nextVerified = input.verified ?? (existing ? asBoolean(existing.verified) : false);
    if (existing) {
      await db.turnTaskCheck.updateMany({
        where: { id: asString(existing.id), familyId },
        data: {
          done: nextDone,
          doneAt: input.done === undefined ? existing.doneAt : nextDone ? now : null,
          checkedAt: input.done === undefined ? existing.checkedAt : nextDone ? now : null,
          checkedByPersonId: input.done === undefined ? existing.checkedByPersonId : nextDone ? input.checkedByPersonId : null,
          verified: nextVerified,
          verifiedAt: input.verified === undefined ? existing.verifiedAt : nextVerified ? now : null,
          verifiedByPersonId:
            input.verified === undefined ? existing.verifiedByPersonId : nextVerified ? input.checkedByPersonId : null,
          updatedAt: now,
        },
      });
      return;
    }
    await db.turnTaskCheck.create({
      data: {
        id: createId("tcheck"),
        turnId: input.turnId,
        familyId,
        taskId: input.taskId,
        roundNumber: input.roundNumber,
        personId: input.personId,
        done: nextDone,
        doneAt: nextDone ? now : null,
        checkedAt: nextDone ? now : null,
        checkedByPersonId: nextDone ? input.checkedByPersonId : null,
        verified: nextVerified,
        verifiedAt: nextVerified ? now : null,
        verifiedByPersonId: nextVerified ? input.checkedByPersonId : null,
        createdAt: now,
        updatedAt: now,
      },
    });
  });
}

export async function upsertTurnTaskChecklistCheck(
  userId: string,
  familyId: string,
  input: {
    turnId: string;
    taskId: string;
    itemId: string;
    roundNumber: number;
    personId: string;
    done: boolean;
    checkedByPersonId: string | null;
  },
): Promise<void> {
  await withScope({ type: "family", familyId, userId }, async (db) => {
    const existing = await db.turnTaskChecklistCheck.findFirst({
      where: {
        turnId: input.turnId,
        familyId,
        itemId: input.itemId,
        roundNumber: input.roundNumber,
        personId: input.personId,
      },
    });
    const now = new Date();
    if (existing) {
      await db.turnTaskChecklistCheck.updateMany({
        where: { id: asString(existing.id), familyId },
        data: {
          done: input.done,
          checkedAt: input.done ? now : null,
          checkedByPersonId: input.done ? input.checkedByPersonId : null,
          updatedAt: now,
        },
      });
      return;
    }
    await db.turnTaskChecklistCheck.create({
      data: {
        id: createId("tichk"),
        turnId: input.turnId,
        familyId,
        taskId: input.taskId,
        itemId: input.itemId,
        roundNumber: input.roundNumber,
        personId: input.personId,
        done: input.done,
        checkedAt: input.done ? now : null,
        checkedByPersonId: input.done ? input.checkedByPersonId : null,
        createdAt: now,
        updatedAt: now,
      },
    });
  });
}

export async function addTurnCommentForUser(
  userId: string,
  familyId: string,
  turnId: string,
  authorPersonId: string,
  body: string,
  notifyEmail: boolean,
): Promise<TurnComment | null> {
  return withScope({ type: "family", familyId, userId }, async (db) => {
    const turn = await db.turn.findFirst({ where: { id: turnId, familyId } });
    if (!turn) {
      return null;
    }
    const id = createId("tcomm");
    const createdAt = new Date();
    await db.turnComment.create({
      data: {
        id,
        turnId,
        familyId,
        authorPersonId,
        body,
        notifyEmail,
        createdAt,
      },
    });
    const author = await db.person.findFirst({ where: { id: authorPersonId } });
    return {
      id,
      turnId,
      authorPersonId,
      authorName: personName(author),
      body,
      notifyEmail,
      createdAt: createdAt.toISOString(),
    };
  });
}

export function readyAlertId(
  turnId: string,
  taskId: string | null,
  personId: string,
  roundNumber: number,
): string {
  return `${turnId}:${taskId ?? ""}:${personId}:${roundNumber}`;
}

export async function listReadyAlertsForUser(userId: string): Promise<ReadyAlert[]> {
  return withScope({ type: "user", userId }, async (db) => {
    const person = await findPersonRowInScope(db, userId);
    if (!person) {
      return [];
    }
    const viewerId = asString(person.id);
    const memberships = await db.familyMembership.findMany({ where: { personId: viewerId } });
    const parentFamilyIds = new Set(
      memberships
        .filter((membership) => PARENT_KINSHIPS.has(asString(membership.kinship)))
        .map((membership) => asString(membership.familyId)),
    );
    if (parentFamilyIds.size === 0) {
      return [];
    }
    const dismissals = await db.turnReadyDismissal.findMany({
      where: { dismissedByPersonId: viewerId },
    });
    const dismissed = new Set(
      dismissals.map((row) =>
        readyAlertId(
          asString(row.turnId),
          asString(row.taskKey) || null,
          asString(row.personId),
          asNumberOrNull(row.roundNumber) ?? 0,
        ),
      ),
    );
    const rows = await db.turn.findMany({
      where: {
        kind: "responsibility",
        requiresCheck: true,
      },
    });
    const alerts: ReadyAlert[] = [];
    for (const row of rows) {
      if (!parentFamilyIds.has(asString(row.familyId))) {
        continue;
      }
      const turn = await hydrate(db, row, false);
      if (turn.tasks.length > 0) {
        for (const check of turn.taskChecks) {
          if (check.roundNumber !== turn.roundNumber || !check.done || check.verified) {
            continue;
          }
          if (check.personId === viewerId) {
            continue;
          }
          const id = readyAlertId(turn.id, check.taskId, check.personId, turn.roundNumber);
          if (dismissed.has(id)) {
            continue;
          }
          const task = turn.tasks.find((item) => item.id === check.taskId);
          alerts.push({
            id,
            familyId: turn.familyId,
            familySlug: turn.familySlug,
            turnId: turn.id,
            turnSlug: turn.slug,
            title: turn.title,
            taskId: check.taskId,
            taskTitle: task?.title ?? check.taskId,
            personId: check.personId,
            personName: check.personName,
            roundNumber: turn.roundNumber,
          });
        }
        continue;
      }
      for (const completion of turn.completions) {
        if (
          completion.roundNumber !== turn.roundNumber ||
          !completion.done ||
          completion.checkedByPersonId !== completion.personId
        ) {
          continue;
        }
        if (completion.personId === viewerId) {
          continue;
        }
        const id = readyAlertId(turn.id, null, completion.personId, turn.roundNumber);
        if (dismissed.has(id)) {
          continue;
        }
        alerts.push({
          id,
          familyId: turn.familyId,
          familySlug: turn.familySlug,
          turnId: turn.id,
          turnSlug: turn.slug,
          title: turn.title,
          taskId: null,
          taskTitle: null,
          personId: completion.personId,
          personName: completion.personName,
          roundNumber: turn.roundNumber,
        });
      }
    }
    return alerts;
  });
}

export async function clearTurnReadyDismissals(
  userId: string,
  familyId: string,
  input: { turnId: string; taskId: string | null; personId: string; roundNumber: number },
): Promise<void> {
  await withScope({ type: "family", familyId, userId }, async (db) => {
    await db.turnReadyDismissal.deleteMany({
      where: {
        familyId,
        turnId: input.turnId,
        taskKey: input.taskId ?? "",
        personId: input.personId,
        roundNumber: input.roundNumber,
      },
    });
  });
}

export async function dismissTurnReadyAlert(
  userId: string,
  familyId: string,
  input: {
    turnId: string;
    taskId: string | null;
    personId: string;
    roundNumber: number;
    dismissedByPersonId: string;
  },
): Promise<void> {
  await withScope({ type: "family", familyId, userId }, async (db) => {
    const existing = await db.turnReadyDismissal.findFirst({
      where: {
        familyId,
        turnId: input.turnId,
        taskKey: input.taskId ?? "",
        personId: input.personId,
        roundNumber: input.roundNumber,
        dismissedByPersonId: input.dismissedByPersonId,
      },
    });
    if (existing) {
      return;
    }
    await db.turnReadyDismissal.create({
      data: {
        id: createId("trdy"),
        turnId: input.turnId,
        familyId,
        taskKey: input.taskId ?? "",
        personId: input.personId,
        roundNumber: input.roundNumber,
        dismissedByPersonId: input.dismissedByPersonId,
        createdAt: new Date(),
      },
    });
  });
}

export async function listDueReminderTurns(userId: string): Promise<Turn[]> {
  return withScope({ type: "user", userId }, async (db) => {
    const person = await findPersonRowInScope(db, userId);
    if (!person) {
      return [];
    }
    const rows = await db.turn.findMany({
      where: {
        kind: "responsibility",
        reminderDismissedAt: null,
      },
    });
    const turns: Turn[] = [];
    for (const row of rows) {
      const mapped = await hydrate(db, row, false);
      if (
        mapped.reminderActive &&
        mapped.currentAssignments.some((assignment) => assignment.personId === asString(person.id))
      ) {
        turns.push(mapped);
      }
    }
    return turns;
  });
}

export async function listReminderJobTurns(
  options: { includeUnpushed?: boolean } = {},
): Promise<
  Array<Turn & { assignees: Array<{ personId: string; name: string; email: string | null }> }>
> {
  return withScope({ type: "assignment-job" }, async (db) => {
    const rows = await db.turn.findMany({
      where: {
        kind: "responsibility",
        reminderDismissedAt: null,
      },
    });
    const due: Array<Turn & { assignees: Array<{ personId: string; name: string; email: string | null }> }> = [];
    for (const row of rows) {
      const mapped = await hydrate(db, row, false);
      const unpushed = Boolean(options.includeUnpushed) && !mapped.reminderPushedAt;
      if (!mapped.reminderActive || (mapped.reminderEmailedAt && !unpushed)) {
        continue;
      }
      const holderIds = [...new Set(mapped.currentAssignments.map((assignment) => assignment.personId))];
      const assignees: Array<{ personId: string; name: string; email: string | null }> = [];
      for (const personId of holderIds) {
        const person = await db.person.findFirst({ where: { id: personId } });
        assignees.push({
          personId,
          name: personName(person),
          email: person ? asStringOrNull(person.email) : null,
        });
      }
      due.push({
        ...mapped,
        assignees,
      });
    }
    return due;
  });
}

/** Claims this reminder's push. Only one caller wins, so it is sent once. */
export async function claimTurnReminderPush(turnId: string): Promise<boolean> {
  return withScope({ type: "assignment-job" }, async (db) => {
    const result = (await db.turn.updateMany({
      where: { id: turnId, reminderPushedAt: null, reminderDismissedAt: null },
      data: { reminderPushedAt: new Date() },
    })) as { count: number };
    return result.count === 1;
  });
}

export async function markTurnReminderJobProgress(
  turnId: string,
  data: { reminderFiredAt?: Date; reminderEmailedAt?: Date },
): Promise<void> {
  await withScope({ type: "assignment-job" }, async (db) => {
    await db.turn.updateMany({
      where: { id: turnId },
      data: { ...data, updatedAt: new Date() },
    });
  });
}

export async function personContact(userId: string, personId: string): Promise<{ name: string; email: string | null } | null> {
  return withScope({ type: "user", userId }, async (db) => {
    const row = await db.person.findFirst({ where: { id: personId } });
    if (!row) {
      return null;
    }
    const person = mapPerson(row);
    return { name: householdName(person), email: person.email };
  });
}
