import { householdName } from "@/lib/person-name";
import { findPersonRowInScope } from "@/server/db/current-person";
import { asBoolean, asDateOnly, asIso, asString, asStringOrNull } from "@/server/db/map";
import { createId, withScope, type ScopedClient } from "@/server/db/scoped";
import type { GoogleTaskListRecord, GoogleTaskRecord, GoogleTasksConnection } from "@/server/tasks/types";

type TasksScope = { type: "family"; familyId: string; userId: string } | { type: "tasks-job" };

function mapConnection(row: Record<string, unknown>): GoogleTasksConnection {
  return {
    id: asString(row.id),
    familyId: asString(row.familyId),
    personId: asString(row.personId),
    googleAccountId: asString(row.googleAccountId),
    googleEmail: asString(row.googleEmail),
    accessTokenCipher: asString(row.accessTokenCipher),
    refreshTokenCipher: asStringOrNull(row.refreshTokenCipher),
    expiresAt: asIso(row.expiresAt),
    scopes: asString(row.scopes),
    status: asString(row.status),
  };
}

function mapList(row: Record<string, unknown>): GoogleTaskListRecord {
  return {
    id: asString(row.id),
    familyId: asString(row.familyId),
    connectionId: asString(row.connectionId),
    googleTaskListId: asString(row.googleTaskListId),
    title: asString(row.title),
  };
}

function mapTask(row: Record<string, unknown>): GoogleTaskRecord {
  return {
    id: asString(row.id),
    familyId: asString(row.familyId),
    listId: asString(row.listId),
    googleTaskId: asString(row.googleTaskId),
    title: asString(row.title),
    notes: asString(row.notes),
    status: asString(row.status, "needsAction"),
    due: asDateOnly(row.due),
    completedAt: asIso(row.completedAt),
    parentGoogleTaskId: asStringOrNull(row.parentGoogleTaskId),
    position: asString(row.position),
    hidden: asBoolean(row.hidden),
  };
}

export async function currentTasksPerson(userId: string) {
  return withScope({ type: "user", userId }, async (db) => {
    const person = await findPersonRowInScope(db, userId);
    return person ? { id: asString(person.id) } : null;
  });
}

export async function getTasksConnectionForPerson(userId: string, familyId: string, personId: string) {
  return withScope({ type: "family", familyId, userId }, async (db) => {
    const row = await db.googleTasksConnection.findFirst({ where: { familyId, personId } });
    return row ? mapConnection(row) : null;
  });
}

export async function getTasksConnectionByIdForJob(connectionId: string) {
  return withScope({ type: "tasks-job" }, async (db) => {
    const row = await db.googleTasksConnection.findFirst({ where: { id: connectionId } });
    return row ? mapConnection(row) : null;
  });
}

export async function upsertTasksConnectionForPerson(
  userId: string,
  familyId: string,
  input: {
    personId: string;
    googleAccountId: string;
    googleEmail: string;
    accessTokenCipher: string;
    refreshTokenCipher: string | null;
    expiresAt: Date | null;
    scopes: string;
    status: string;
  },
) {
  return withScope({ type: "family", familyId, userId }, async (db) => {
    const existing = await db.googleTasksConnection.findFirst({
      where: { familyId, personId: input.personId },
    });
    if (existing) {
      await db.googleTasksConnection.updateMany({
        where: { id: asString(existing.id) },
        data: {
          googleAccountId: input.googleAccountId,
          googleEmail: input.googleEmail,
          accessTokenCipher: input.accessTokenCipher,
          refreshTokenCipher: input.refreshTokenCipher ?? asStringOrNull(existing.refreshTokenCipher),
          expiresAt: input.expiresAt,
          scopes: input.scopes,
          status: input.status,
        },
      });
      const row = await db.googleTasksConnection.findFirst({ where: { id: asString(existing.id) } });
      return row ? mapConnection(row) : null;
    }
    const created = await db.googleTasksConnection.create({
      data: {
        id: createId("gtc"),
        familyId,
        personId: input.personId,
        googleAccountId: input.googleAccountId,
        googleEmail: input.googleEmail,
        accessTokenCipher: input.accessTokenCipher,
        refreshTokenCipher: input.refreshTokenCipher,
        expiresAt: input.expiresAt,
        scopes: input.scopes,
        status: input.status,
      },
    });
    return mapConnection(created);
  });
}

export async function updateTasksConnectionTokens(
  connectionId: string,
  input: {
    accessTokenCipher: string;
    refreshTokenCipher: string | null;
    expiresAt: Date | null;
    status: string;
  },
  scope: TasksScope,
) {
  return withScope(scope, async (db) => {
    await db.googleTasksConnection.updateMany({
      where: { id: connectionId },
      data: input,
    });
  });
}

export async function deleteTasksConnectionForPerson(userId: string, familyId: string, personId: string) {
  return withScope({ type: "family", familyId, userId }, async (db) => {
    const existing = await db.googleTasksConnection.findFirst({ where: { familyId, personId } });
    if (!existing) {
      return null;
    }
    await db.googleTasksConnection.deleteMany({ where: { id: asString(existing.id) } });
    return mapConnection(existing);
  });
}

export async function listTaskListsForFamily(userId: string, familyId: string) {
  return withScope({ type: "family", familyId, userId }, async (db) => {
    const rows = await db.googleTaskList.findMany({ where: { familyId } });
    return rows.map(mapList);
  });
}

export async function listTaskListsForConnection(scope: TasksScope, connectionId: string) {
  return withScope(scope, async (db) => {
    const rows = await db.googleTaskList.findMany({ where: { connectionId } });
    return rows.map(mapList);
  });
}

export async function listAllTaskListsForJob() {
  return withScope({ type: "tasks-job" }, async (db) => {
    const rows = await db.googleTaskList.findMany();
    return rows.map(mapList);
  });
}

export async function getTaskListForFamily(userId: string, familyId: string, listId: string) {
  return withScope({ type: "family", familyId, userId }, async (db) => {
    const row = await db.googleTaskList.findFirst({ where: { familyId, id: listId } });
    return row ? mapList(row) : null;
  });
}

export async function upsertTaskList(
  scope: TasksScope,
  input: {
    familyId: string;
    connectionId: string;
    googleTaskListId: string;
    title: string;
  },
) {
  return withScope(scope, async (db) => {
    const existing = await db.googleTaskList.findFirst({
      where: { connectionId: input.connectionId, googleTaskListId: input.googleTaskListId },
    });
    if (existing) {
      await db.googleTaskList.updateMany({
        where: { id: asString(existing.id) },
        data: { title: input.title },
      });
      const row = await db.googleTaskList.findFirst({ where: { id: asString(existing.id) } });
      return row ? mapList(row) : null;
    }
    const created = await db.googleTaskList.create({
      data: {
        id: createId("gtl"),
        familyId: input.familyId,
        connectionId: input.connectionId,
        googleTaskListId: input.googleTaskListId,
        title: input.title,
      },
    });
    return mapList(created);
  });
}

export async function deleteTaskList(scope: TasksScope, listId: string) {
  return withScope(scope, async (db) => {
    await db.googleTaskList.deleteMany({ where: { id: listId } });
  });
}

export async function deleteMissingTaskLists(scope: TasksScope, connectionId: string, keepGoogleIds: string[]) {
  return withScope(scope, async (db) => {
    const rows = await db.googleTaskList.findMany({ where: { connectionId } });
    for (const row of rows) {
      if (!keepGoogleIds.includes(asString(row.googleTaskListId))) {
        await db.googleTaskList.deleteMany({ where: { id: asString(row.id) } });
      }
    }
  });
}

export async function listTasksForFamily(userId: string, familyId: string) {
  return withScope({ type: "family", familyId, userId }, async (db) => {
    const rows = await db.googleTask.findMany({
      where: { familyId, hidden: false },
      orderBy: { position: "asc" },
    });
    return rows.map(mapTask);
  });
}

export async function getTaskForFamily(userId: string, familyId: string, taskId: string) {
  return withScope({ type: "family", familyId, userId }, async (db) => {
    const row = await db.googleTask.findFirst({ where: { familyId, id: taskId } });
    return row ? mapTask(row) : null;
  });
}

export async function upsertGoogleTask(
  scope: TasksScope,
  input: {
    familyId: string;
    listId: string;
    googleTaskId: string;
    title: string;
    notes: string;
    status: string;
    due: Date | null;
    completedAt: Date | null;
    parentGoogleTaskId: string | null;
    position: string;
    hidden: boolean;
  },
) {
  return withScope(scope, async (db) => {
    const existing = await db.googleTask.findFirst({
      where: { listId: input.listId, googleTaskId: input.googleTaskId },
    });
    if (existing) {
      await db.googleTask.updateMany({
        where: { id: asString(existing.id) },
        data: {
          title: input.title,
          notes: input.notes,
          status: input.status,
          due: input.due,
          completedAt: input.completedAt,
          parentGoogleTaskId: input.parentGoogleTaskId,
          position: input.position,
          hidden: input.hidden,
        },
      });
      const row = await db.googleTask.findFirst({ where: { id: asString(existing.id) } });
      return row ? mapTask(row) : null;
    }
    const created = await db.googleTask.create({
      data: {
        id: createId("gtk"),
        ...input,
      },
    });
    return mapTask(created);
  });
}

export async function deleteGoogleTaskByGoogleId(scope: TasksScope, listId: string, googleTaskId: string) {
  return withScope(scope, async (db) => {
    await db.googleTask.deleteMany({ where: { listId, googleTaskId } });
  });
}

export async function deleteMissingTasks(scope: TasksScope, listId: string, keepGoogleIds: string[]) {
  return withScope(scope, async (db) => {
    const rows = await db.googleTask.findMany({ where: { listId } });
    for (const row of rows) {
      if (!keepGoogleIds.includes(asString(row.googleTaskId))) {
        await db.googleTask.deleteMany({ where: { id: asString(row.id) } });
      }
    }
  });
}

export async function deleteTask(userId: string, familyId: string, taskId: string) {
  return withScope({ type: "family", familyId, userId }, async (db) => {
    await db.googleTask.deleteMany({ where: { id: taskId, familyId } });
  });
}

export async function listTasksConnectionsForJob() {
  return withScope({ type: "tasks-job" }, async (db) => {
    const rows = await db.googleTasksConnection.findMany();
    return rows.map(mapConnection);
  });
}

export async function personDisplayName(userId: string, familyId: string, personId: string) {
  return withScope({ type: "family", familyId, userId }, async (db: ScopedClient) => {
    const person = await db.person.findFirst({ where: { id: personId } });
    if (!person) {
      return "Family member";
    }
    return householdName({
      familyTitle: asString(person.familyTitle),
      preferredName: asString(person.preferredName),
      givenName: asString(person.givenName),
      displayName: asString(person.displayName),
    });
  });
}
