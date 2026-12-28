import { findPersonRowInScope } from "@/server/db/current-person";
import { asBoolean, asIso, asString, asStringOrNull } from "@/server/db/map";
import { mapPerson } from "@/server/db/profile-records";
import { createId, withScope, type ScopedClient } from "@/server/db/scoped";
import { isReminderActive } from "@/lib/assignment-schedule";
import {
  isAssignmentPriority,
  isAssignmentStatus,
  isAssignmentType,
  isRecurrenceCadence,
  type AssignmentPriority,
  type AssignmentStatus,
  type AssignmentType,
  type RecurrenceCadence,
} from "@/server/assignments/constants";
import type { Assignment, AssignmentComment, AssignmentStatusEvent } from "@/server/assignments/types";

function asNumberOrNull(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function asTags(value: unknown): string[] {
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
  return person.displayName || person.givenName || "Family member";
}

function mapAssignment(
  row: Record<string, unknown>,
  extras: {
    familySlug: string;
    assignedToName: string;
    assignedByName: string;
    comments?: AssignmentComment[];
    statusEvents?: AssignmentStatusEvent[];
  },
): Assignment {
  const deadline = asDate(row.deadline);
  const reminderBeforeMinutes = asNumberOrNull(row.reminderBeforeMinutes);
  const status = isAssignmentStatus(asString(row.status)) ? (asString(row.status) as AssignmentStatus) : "unseen";
  const type = isAssignmentType(asString(row.type)) ? (asString(row.type) as AssignmentType) : "action";
  const priority = isAssignmentPriority(asString(row.priority))
    ? (asString(row.priority) as AssignmentPriority)
    : "Normal";
  const cadence = asString(row.recurrenceCadence);
  return {
    id: asString(row.id),
    familyId: asString(row.familyId),
    familySlug: extras.familySlug,
    title: asString(row.title),
    description: asString(row.description),
    deadline: asIso(row.deadline),
    timeZone: asString(row.timeZone, "UTC"),
    assignedToPersonId: asString(row.assignedToPersonId),
    assignedByPersonId: asString(row.assignedByPersonId),
    assignedToName: extras.assignedToName,
    assignedByName: extras.assignedByName,
    type,
    status,
    tags: asTags(row.tags),
    priority,
    recurring: asBoolean(row.recurring),
    recurrenceCadence: isRecurrenceCadence(cadence) ? (cadence as RecurrenceCadence) : "",
    recurrenceWeekday: asNumberOrNull(row.recurrenceWeekday),
    recurrenceTime: asString(row.recurrenceTime),
    reminderBeforeMinutes,
    reminderFiredAt: asIso(row.reminderFiredAt),
    reminderDismissedAt: asIso(row.reminderDismissedAt),
    reminderEmailedAt: asIso(row.reminderEmailedAt),
    reminderActive: isReminderActive({
      deadline,
      reminderBeforeMinutes,
      reminderDismissedAt: asIso(row.reminderDismissedAt),
      status,
    }),
    createdAt: asIso(row.createdAt) ?? "",
    updatedAt: asIso(row.updatedAt) ?? "",
    comments: extras.comments,
    statusEvents: extras.statusEvents,
  };
}

async function familySlug(db: ScopedClient, familyId: string): Promise<string> {
  const family = await db.family.findFirst({ where: { id: familyId } });
  return family ? asString(family.slug) : familyId;
}

async function namesFor(
  db: ScopedClient,
  personIds: string[],
): Promise<Map<string, { name: string; email: string | null }>> {
  const unique = [...new Set(personIds.filter(Boolean))];
  const people = unique.length > 0 ? await db.person.findMany({ where: { id: { in: unique } } }) : [];
  return new Map(
    people.map((row) => {
      const person = mapPerson(row);
      return [person.id, { name: person.displayName || person.givenName || "Family member", email: person.email }];
    }),
  );
}

async function hydrate(
  db: ScopedClient,
  row: Record<string, unknown>,
  includeThread = false,
): Promise<Assignment> {
  const assignedToPersonId = asString(row.assignedToPersonId);
  const assignedByPersonId = asString(row.assignedByPersonId);
  const names = await namesFor(db, [assignedToPersonId, assignedByPersonId]);
  let comments: AssignmentComment[] | undefined;
  let statusEvents: AssignmentStatusEvent[] | undefined;
  if (includeThread) {
    const commentRows = await db.assignmentComment.findMany({
      where: { assignmentId: asString(row.id) },
      orderBy: { createdAt: "asc" },
    });
    const eventRows = await db.assignmentStatusEvent.findMany({
      where: { assignmentId: asString(row.id) },
      orderBy: { createdAt: "asc" },
    });
    const actorIds = [
      ...commentRows.map((comment) => asString(comment.authorPersonId)),
      ...eventRows.map((event) => asString(event.changedByPersonId)),
    ];
    const actorNames = await namesFor(db, actorIds);
    comments = commentRows.map((comment) => ({
      id: asString(comment.id),
      assignmentId: asString(comment.assignmentId),
      authorPersonId: asString(comment.authorPersonId),
      authorName: actorNames.get(asString(comment.authorPersonId))?.name ?? "Family member",
      body: asString(comment.body),
      notifyEmail: asBoolean(comment.notifyEmail),
      createdAt: asIso(comment.createdAt) ?? "",
    }));
    statusEvents = eventRows.map((event) => ({
      id: asString(event.id),
      assignmentId: asString(event.assignmentId),
      fromStatus: asString(event.fromStatus),
      toStatus: asString(event.toStatus),
      changedByPersonId: asString(event.changedByPersonId),
      changedByName: actorNames.get(asString(event.changedByPersonId))?.name ?? "Family member",
      createdAt: asIso(event.createdAt) ?? "",
    }));
  }
  return mapAssignment(row, {
    familySlug: await familySlug(db, asString(row.familyId)),
    assignedToName: names.get(assignedToPersonId)?.name ?? "Family member",
    assignedByName: names.get(assignedByPersonId)?.name ?? "Family member",
    comments,
    statusEvents,
  });
}

export async function currentAssignmentPerson(userId: string) {
  return withScope({ type: "user", userId }, async (db) => {
    const person = await findPersonRowInScope(db, userId);
    return person ? mapPerson(person) : null;
  });
}

export async function listAssignmentsForUser(userId: string, familyId: string): Promise<Assignment[]> {
  return withScope({ type: "family", familyId, userId }, async (db) => {
    const person = await findPersonRowInScope(db, userId);
    if (!person) {
      return [];
    }
    const personId = asString(person.id);
    const rows = await db.assignment.findMany({
      where: {
        familyId,
        OR: [{ assignedToPersonId: personId }, { assignedByPersonId: personId }],
      },
      orderBy: { createdAt: "desc" },
    });
    const assignments: Assignment[] = [];
    for (const row of rows) {
      assignments.push(await hydrate(db, row));
    }
    return assignments;
  });
}

export async function getAssignmentForUser(
  userId: string,
  familyId: string,
  assignmentId: string,
): Promise<Assignment | null> {
  return withScope({ type: "family", familyId, userId }, async (db) => {
    const row = await db.assignment.findFirst({ where: { id: assignmentId, familyId } });
    return row ? hydrate(db, row, true) : null;
  });
}

export async function getAssignmentByIdForUser(userId: string, assignmentId: string): Promise<Assignment | null> {
  return withScope({ type: "user", userId }, async (db) => {
    const row = await db.assignment.findFirst({ where: { id: assignmentId } });
    return row ? hydrate(db, row, true) : null;
  });
}

export async function createAssignmentForUser(
  userId: string,
  familyId: string,
  input: {
    title: string;
    description: string;
    deadline: Date | null;
    timeZone: string;
    assignedToPersonId: string;
    assignedByPersonId: string;
    type: string;
    tags: string[];
    priority: string;
    recurring: boolean;
    recurrenceCadence: string;
    recurrenceWeekday: number | null;
    recurrenceTime: string;
    reminderBeforeMinutes: number | null;
  },
): Promise<Assignment> {
  return withScope({ type: "family", familyId, userId }, async (db) => {
    const id = createId("asgn");
    const now = new Date();
    await db.assignment.create({
      data: {
        id,
        familyId,
        title: input.title,
        description: input.description,
        deadline: input.deadline,
        timeZone: input.timeZone,
        assignedToPersonId: input.assignedToPersonId,
        assignedByPersonId: input.assignedByPersonId,
        type: input.type,
        status: "unseen",
        tags: input.tags,
        priority: input.priority,
        recurring: input.recurring,
        recurrenceCadence: input.recurrenceCadence,
        recurrenceWeekday: input.recurrenceWeekday,
        recurrenceTime: input.recurrenceTime,
        reminderBeforeMinutes: input.reminderBeforeMinutes,
        createdAt: now,
        updatedAt: now,
      },
    });
    await db.assignmentStatusEvent.create({
      data: {
        id: createId("ase"),
        assignmentId: id,
        familyId,
        fromStatus: "",
        toStatus: "unseen",
        changedByPersonId: input.assignedByPersonId,
        createdAt: now,
      },
    });
    const row = await db.assignment.findFirst({ where: { id } });
    if (!row) {
      throw new Error("Assignment could not be created");
    }
    return hydrate(db, row, true);
  });
}

export async function updateAssignmentForUser(
  userId: string,
  familyId: string,
  assignmentId: string,
  data: Record<string, unknown>,
): Promise<Assignment | null> {
  return withScope({ type: "family", familyId, userId }, async (db) => {
    await db.assignment.updateMany({
      where: { id: assignmentId, familyId },
      data: { ...data, updatedAt: new Date() },
    });
    const row = await db.assignment.findFirst({ where: { id: assignmentId, familyId } });
    return row ? hydrate(db, row, true) : null;
  });
}

export async function addAssignmentStatusEvent(
  userId: string,
  familyId: string,
  assignmentId: string,
  fromStatus: string,
  toStatus: string,
  changedByPersonId: string,
): Promise<void> {
  await withScope({ type: "family", familyId, userId }, async (db) => {
    await db.assignmentStatusEvent.create({
      data: {
        id: createId("ase"),
        assignmentId,
        familyId,
        fromStatus,
        toStatus,
        changedByPersonId,
        createdAt: new Date(),
      },
    });
  });
}

export async function addAssignmentCommentForUser(
  userId: string,
  familyId: string,
  assignmentId: string,
  authorPersonId: string,
  body: string,
  notifyEmail: boolean,
): Promise<AssignmentComment | null> {
  return withScope({ type: "family", familyId, userId }, async (db) => {
    const assignment = await db.assignment.findFirst({ where: { id: assignmentId, familyId } });
    if (!assignment) {
      return null;
    }
    const id = createId("asc");
    const createdAt = new Date();
    await db.assignmentComment.create({
      data: {
        id,
        assignmentId,
        familyId,
        authorPersonId,
        body,
        notifyEmail,
        createdAt,
      },
    });
    const names = await namesFor(db, [authorPersonId]);
    return {
      id,
      assignmentId,
      authorPersonId,
      authorName: names.get(authorPersonId)?.name ?? "Family member",
      body,
      notifyEmail,
      createdAt: createdAt.toISOString(),
    };
  });
}

export async function personContact(userId: string, personId: string): Promise<{ name: string; email: string | null } | null> {
  return withScope({ type: "user", userId }, async (db) => {
    const row = await db.person.findFirst({ where: { id: personId } });
    if (!row) {
      return null;
    }
    const person = mapPerson(row);
    return { name: person.displayName || person.givenName || "Family member", email: person.email };
  });
}

export async function listDueReminderAssignments(userId: string): Promise<Assignment[]> {
  return withScope({ type: "user", userId }, async (db) => {
    const person = await findPersonRowInScope(db, userId);
    if (!person) {
      return [];
    }
    const rows = await db.assignment.findMany({
      where: {
        assignedToPersonId: asString(person.id),
        reminderDismissedAt: null,
      },
    });
    const assignments: Assignment[] = [];
    for (const row of rows) {
      const mapped = await hydrate(db, row);
      if (mapped.reminderActive) {
        assignments.push(mapped);
      }
    }
    return assignments;
  });
}

export async function listReminderJobAssignments(): Promise<
  Array<Assignment & { assignedToEmail: string | null }>
> {
  return withScope({ type: "assignment-job" }, async (db) => {
    const rows = await db.assignment.findMany({
      where: {
        reminderDismissedAt: null,
      },
    });
    const due: Array<Assignment & { assignedToEmail: string | null }> = [];
    for (const row of rows) {
      const mapped = mapAssignment(row, {
        familySlug: asString(row.familyId),
        assignedToName: "Family member",
        assignedByName: "Family member",
      });
      if (!mapped.reminderActive || mapped.reminderEmailedAt) {
        continue;
      }
      const person = await db.person.findFirst({ where: { id: mapped.assignedToPersonId } });
      due.push({
        ...mapped,
        assignedToEmail: person ? asStringOrNull(person.email) : null,
        assignedToName: personName(person),
      });
    }
    return due;
  });
}

export async function markReminderJobProgress(
  assignmentId: string,
  data: { reminderFiredAt?: Date; reminderEmailedAt?: Date },
): Promise<void> {
  await withScope({ type: "assignment-job" }, async (db) => {
    await db.assignment.updateMany({
      where: { id: assignmentId },
      data: { ...data, updatedAt: new Date() },
    });
  });
}
