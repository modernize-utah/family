import type { Actor } from "@/server/auth/actor";
import { decryptSecret, encryptSecret } from "@/server/privacy/crypto";
import { findFamilyForUser, getDefaultFamilyForUser, getMembershipForUser } from "@/server/db/family-records";
import { getConnectionForPerson as getCalendarConnectionForPerson } from "@/server/db/calendar-records";
import {
  currentTasksPerson,
  deleteGoogleTaskByGoogleId,
  deleteMissingTaskLists,
  deleteMissingTasks,
  deleteTask,
  deleteTaskList,
  deleteTasksConnectionForPerson,
  getTaskForFamily,
  getTaskListForFamily,
  getTasksConnectionByIdForJob,
  getTasksConnectionForPerson,
  listTaskListsForConnection,
  listTaskListsForFamily,
  listTasksConnectionsForJob,
  listTasksForFamily,
  personDisplayName,
  updateTasksConnectionTokens,
  upsertGoogleTask,
  upsertTaskList,
  upsertTasksConnectionForPerson,
} from "@/server/db/task-records";
import { CONNECTION_CONNECTED, CONNECTION_NEEDS_RECONNECT } from "@/server/tasks/constants";
import {
  deleteGoogleTask,
  deleteGoogleTaskList,
  exchangeGoogleTasksCode,
  fetchGoogleTasksUserInfo,
  GoogleTasksAuthError,
  insertGoogleTask,
  insertGoogleTaskList,
  listGoogleTaskLists,
  listGoogleTasks,
  patchGoogleTask,
  patchGoogleTaskList,
  refreshGoogleTasksToken,
  revokeGoogleTasksToken,
} from "@/server/tasks/google-client";
import {
  createPkcePair,
  googleTasksAuthorizeUrl,
  googleTasksConfigured,
  googleTasksOAuthCookie,
  signGoogleTasksOAuthCookie,
} from "@/server/tasks/google-oauth";
import { googleTaskDueDate, googleTaskWriteBody, persistableGoogleTask, visibleGoogleTask } from "@/server/tasks/task-map";
import type {
  GoogleTaskListRecord,
  GoogleTasksConnection,
  TaskInput,
  TaskListInput,
  TasksIntegrationStatus,
  VisibleGoogleTaskList,
} from "@/server/tasks/types";
import { ForbiddenError, NotFoundError, ValidationError } from "@/server/tenancy/errors";

export type TasksService = ReturnType<typeof createTasksService>;

type TasksScope = { type: "family"; familyId: string; userId: string } | { type: "tasks-job" };

function requireUser(actor: Actor): string {
  if (!actor.userId) {
    throw new ForbiddenError("A signed-in user is required");
  }
  return actor.userId;
}

function requireSession(actor: Actor) {
  if (actor.method !== "session") {
    throw new ForbiddenError("A browser session is required");
  }
}

async function requireMember(actor: Actor, familyIdOrSlug?: string) {
  const userId = requireUser(actor);
  const family = familyIdOrSlug
    ? await findFamilyForUser(userId, familyIdOrSlug)
    : await getDefaultFamilyForUser(userId);
  if (!family) {
    throw new NotFoundError("Family not found");
  }
  const membership = await getMembershipForUser(userId, family.id);
  if (!membership) {
    throw new ForbiddenError("A family member is required");
  }
  const person = await currentTasksPerson(userId);
  if (!person) {
    throw new ForbiddenError("A family member is required");
  }
  return { userId, family, membership, personId: person.id };
}

function tokenExpirySoon(expiresAt: string | null): boolean {
  if (!expiresAt) {
    return false;
  }
  return new Date(expiresAt).getTime() <= Date.now() + 30_000;
}

async function accessTokenForConnection(connection: GoogleTasksConnection, scope: TasksScope): Promise<string> {
  const access = decryptSecret(connection.accessTokenCipher);
  if (!tokenExpirySoon(connection.expiresAt)) {
    return access;
  }
  if (!connection.refreshTokenCipher) {
    await updateTasksConnectionTokens(
      connection.id,
      {
        accessTokenCipher: connection.accessTokenCipher,
        refreshTokenCipher: connection.refreshTokenCipher,
        expiresAt: connection.expiresAt ? new Date(connection.expiresAt) : null,
        status: CONNECTION_NEEDS_RECONNECT,
      },
      scope,
    );
    throw new ForbiddenError("Google Tasks needs to be reconnected");
  }
  try {
    const refreshed = await refreshGoogleTasksToken(decryptSecret(connection.refreshTokenCipher));
    await updateTasksConnectionTokens(
      connection.id,
      {
        accessTokenCipher: encryptSecret(refreshed.accessToken),
        refreshTokenCipher: encryptSecret(refreshed.refreshToken ?? decryptSecret(connection.refreshTokenCipher)),
        expiresAt: refreshed.expiresAt,
        status: CONNECTION_CONNECTED,
      },
      scope,
    );
    return refreshed.accessToken;
  } catch (error) {
    await updateTasksConnectionTokens(
      connection.id,
      {
        accessTokenCipher: connection.accessTokenCipher,
        refreshTokenCipher: connection.refreshTokenCipher,
        expiresAt: connection.expiresAt ? new Date(connection.expiresAt) : null,
        status: CONNECTION_NEEDS_RECONNECT,
      },
      scope,
    );
    if (error instanceof GoogleTasksAuthError) {
      throw new ForbiddenError("Google Tasks needs to be reconnected");
    }
    throw error;
  }
}

async function persistGoogleTask(
  scope: TasksScope,
  list: GoogleTaskListRecord,
  task: {
    id: string;
    title?: string;
    notes?: string;
    status?: string;
    due?: string;
    completed?: string;
    parent?: string;
    position?: string;
    hidden?: boolean;
    deleted?: boolean;
  },
) {
  if (task.deleted) {
    await deleteGoogleTaskByGoogleId(scope, list.id, task.id);
    return null;
  }
  const mapped = persistableGoogleTask(task);
  if (!mapped) {
    return null;
  }
  return upsertGoogleTask(scope, {
    familyId: list.familyId,
    listId: list.id,
    ...mapped,
  });
}

async function syncList(list: GoogleTaskListRecord, connection: GoogleTasksConnection, scope: TasksScope) {
  const accessToken = await accessTokenForConnection(connection, scope);
  const tasks = await listGoogleTasks(accessToken, list.googleTaskListId);
  const keep: string[] = [];
  for (const task of tasks) {
    if (!task.id) {
      continue;
    }
    if (task.deleted) {
      await deleteGoogleTaskByGoogleId(scope, list.id, task.id);
      continue;
    }
    keep.push(task.id);
    await persistGoogleTask(scope, list, task);
  }
  await deleteMissingTasks(scope, list.id, keep);
}

async function syncConnection(connection: GoogleTasksConnection, scope: TasksScope) {
  if (connection.status === CONNECTION_NEEDS_RECONNECT) {
    return;
  }
  const accessToken = await accessTokenForConnection(connection, scope);
  const remoteLists = await listGoogleTaskLists(accessToken);
  const keep: string[] = [];
  for (const remote of remoteLists) {
    keep.push(remote.id);
    const stored = await upsertTaskList(scope, {
      familyId: connection.familyId,
      connectionId: connection.id,
      googleTaskListId: remote.id,
      title: remote.title,
    });
    if (stored) {
      await syncList(stored, connection, scope);
    }
  }
  await deleteMissingTaskLists(scope, connection.id, keep);
}

async function requireOwnedList(userId: string, familyId: string, personId: string, listId: string) {
  const list = await getTaskListForFamily(userId, familyId, listId);
  if (!list) {
    throw new NotFoundError("List not found");
  }
  const connection = await getTasksConnectionByIdForJob(list.connectionId);
  if (!connection || connection.familyId !== familyId) {
    throw new ForbiddenError("Google Tasks needs to be reconnected");
  }
  if (connection.personId !== personId) {
    throw new ForbiddenError("Only the list owner can change this list");
  }
  return { list, connection };
}

function parseListTitle(input: TaskListInput) {
  const title = input.title.trim();
  if (!title) {
    throw new ValidationError("List title is required");
  }
  return title;
}

function parseTaskInput(input: TaskInput) {
  const title = input.title.trim();
  if (!title) {
    throw new ValidationError("Task title is required");
  }
  const due = input.due === undefined ? null : googleTaskDueDate(input.due);
  if (input.due && !due) {
    throw new ValidationError("Due date must be a real date");
  }
  return {
    title,
    notes: input.notes?.trim() ?? "",
    due,
    completed: Boolean(input.completed),
  };
}

export function createTasksService() {
  return {
    configured() {
      return googleTasksConfigured();
    },

    async startConnect(actor: Actor) {
      requireSession(actor);
      if (!googleTasksConfigured()) {
        throw new ValidationError("Google Tasks is not configured");
      }
      const { userId, family, personId } = await requireMember(actor);
      const pkce = createPkcePair();
      const cookie = signGoogleTasksOAuthCookie({
        state: pkce.state,
        verifier: pkce.verifier,
        userId,
        personId,
        familyId: family.id,
        exp: Math.floor(Date.now() / 1000) + 600,
      });
      return {
        url: googleTasksAuthorizeUrl({ state: pkce.state, challenge: pkce.challenge }),
        cookie: googleTasksOAuthCookie(cookie),
      };
    },

    async finishConnect(input: {
      code: string;
      state: string;
      cookieState: {
        state: string;
        verifier: string;
        userId: string;
        personId: string;
        familyId: string;
      };
    }) {
      if (input.state !== input.cookieState.state) {
        throw new ForbiddenError("Google Tasks connect state did not match");
      }
      const tokens = await exchangeGoogleTasksCode(input.code, input.cookieState.verifier);
      if (!tokens.refreshToken) {
        throw new ValidationError("Google did not return a refresh token. Reconnect and grant offline access.");
      }
      const profile = await fetchGoogleTasksUserInfo(tokens.accessToken);
      const connection = await upsertTasksConnectionForPerson(input.cookieState.userId, input.cookieState.familyId, {
        personId: input.cookieState.personId,
        googleAccountId: profile.sub,
        googleEmail: profile.email,
        accessTokenCipher: encryptSecret(tokens.accessToken),
        refreshTokenCipher: encryptSecret(tokens.refreshToken),
        expiresAt: tokens.expiresAt,
        scopes: tokens.scopes,
        status: CONNECTION_CONNECTED,
      });
      if (!connection) {
        throw new Error("Google Tasks connection could not be saved");
      }
      await syncConnection(connection, {
        type: "family",
        familyId: input.cookieState.familyId,
        userId: input.cookieState.userId,
      });
      return connection;
    },

    async status(actor: Actor): Promise<TasksIntegrationStatus> {
      const { userId, family, personId } = await requireMember(actor);
      const connection = await getTasksConnectionForPerson(userId, family.id, personId);
      return {
        configured: googleTasksConfigured(),
        connected: Boolean(connection),
        status: connection?.status ?? null,
        googleEmail: connection?.googleEmail ?? null,
        canConnect: actor.method === "session",
      };
    },

    async disconnect(actor: Actor) {
      requireSession(actor);
      const { userId, family, personId } = await requireMember(actor);
      const connection = await getTasksConnectionForPerson(userId, family.id, personId);
      if (!connection) {
        return { disconnected: true };
      }
      const calendar = await getCalendarConnectionForPerson(userId, family.id, personId);
      if (!calendar) {
        try {
          await revokeGoogleTasksToken(
            connection.refreshTokenCipher ? decryptSecret(connection.refreshTokenCipher) : decryptSecret(connection.accessTokenCipher),
          );
        } catch {
          // Local disconnect still proceeds if Google revoke fails.
        }
      }
      await deleteTasksConnectionForPerson(userId, family.id, personId);
      return { disconnected: true };
    },

    async listFamilyLists(actor: Actor, familyIdOrSlug: string): Promise<VisibleGoogleTaskList[]> {
      const { userId, family, personId } = await requireMember(actor, familyIdOrSlug);
      await this.syncFamilyForUser(userId, family.id).catch(() => undefined);
      const lists = await listTaskListsForFamily(userId, family.id);
      const tasks = await listTasksForFamily(userId, family.id);
      const connections = new Map<string, GoogleTasksConnection>();
      const visible: VisibleGoogleTaskList[] = [];
      for (const list of lists) {
        let connection = connections.get(list.connectionId);
        if (!connection) {
          const loaded = await getTasksConnectionByIdForJob(list.connectionId);
          if (!loaded) {
            continue;
          }
          connection = loaded;
          connections.set(list.connectionId, loaded);
        }
        const canEdit = connection.personId === personId;
        const ownerName = await personDisplayName(userId, family.id, connection.personId);
        visible.push({
          id: list.id,
          title: list.title,
          ownerPersonId: connection.personId,
          ownerName,
          canEdit,
          tasks: tasks
            .filter((task) => task.listId === list.id)
            .sort((left, right) => {
              if (left.status !== right.status) {
                return left.status === "completed" ? 1 : -1;
              }
              return left.position.localeCompare(right.position);
            })
            .map((task) => visibleGoogleTask(task, canEdit)),
        });
      }
      return visible.sort((left, right) => {
        if (left.canEdit !== right.canEdit) {
          return left.canEdit ? -1 : 1;
        }
        return left.ownerName.localeCompare(right.ownerName) || left.title.localeCompare(right.title);
      });
    },

    async createList(actor: Actor, familyIdOrSlug: string, input: TaskListInput) {
      const { userId, family, personId } = await requireMember(actor, familyIdOrSlug);
      const title = parseListTitle(input);
      const connection = await getTasksConnectionForPerson(userId, family.id, personId);
      if (!connection) {
        throw new ValidationError("Connect Google Tasks to create a list");
      }
      const accessToken = await accessTokenForConnection(connection, { type: "family", familyId: family.id, userId });
      const created = await insertGoogleTaskList(accessToken, title);
      const stored = await upsertTaskList(
        { type: "family", familyId: family.id, userId },
        {
          familyId: family.id,
          connectionId: connection.id,
          googleTaskListId: created.id,
          title: created.title,
        },
      );
      const lists = await this.listFamilyLists(actor, family.id);
      return lists.find((list) => list.id === stored?.id) ?? null;
    },

    async updateList(actor: Actor, familyIdOrSlug: string, listId: string, input: TaskListInput) {
      const { userId, family, personId } = await requireMember(actor, familyIdOrSlug);
      const title = parseListTitle(input);
      const { list, connection } = await requireOwnedList(userId, family.id, personId, listId);
      const accessToken = await accessTokenForConnection(connection, { type: "family", familyId: family.id, userId });
      const updated = await patchGoogleTaskList(accessToken, list.googleTaskListId, title);
      await upsertTaskList(
        { type: "family", familyId: family.id, userId },
        {
          familyId: family.id,
          connectionId: connection.id,
          googleTaskListId: list.googleTaskListId,
          title: updated.title,
        },
      );
      const lists = await this.listFamilyLists(actor, family.id);
      return lists.find((item) => item.id === listId) ?? null;
    },

    async deleteList(actor: Actor, familyIdOrSlug: string, listId: string) {
      const { userId, family, personId } = await requireMember(actor, familyIdOrSlug);
      const { list, connection } = await requireOwnedList(userId, family.id, personId, listId);
      const lists = await listTaskListsForConnection({ type: "family", familyId: family.id, userId }, connection.id);
      if (lists.length <= 1) {
        throw new ValidationError("Google Tasks needs at least one list");
      }
      const accessToken = await accessTokenForConnection(connection, { type: "family", familyId: family.id, userId });
      await deleteGoogleTaskList(accessToken, list.googleTaskListId);
      await deleteTaskList({ type: "family", familyId: family.id, userId }, list.id);
      return { deleted: true };
    },

    async createTask(actor: Actor, familyIdOrSlug: string, listId: string, input: TaskInput) {
      const { userId, family, personId } = await requireMember(actor, familyIdOrSlug);
      const parsed = parseTaskInput(input);
      const { list, connection } = await requireOwnedList(userId, family.id, personId, listId);
      const accessToken = await accessTokenForConnection(connection, { type: "family", familyId: family.id, userId });
      const created = await insertGoogleTask(accessToken, list.googleTaskListId, googleTaskWriteBody(parsed));
      const stored = await persistGoogleTask({ type: "family", familyId: family.id, userId }, list, created);
      const lists = await this.listFamilyLists(actor, family.id);
      const current = lists.find((item) => item.id === listId);
      return current?.tasks.find((task) => task.id === stored?.id) ?? null;
    },

    async updateTask(actor: Actor, familyIdOrSlug: string, taskId: string, input: TaskInput) {
      const { userId, family, personId } = await requireMember(actor, familyIdOrSlug);
      const existing = await getTaskForFamily(userId, family.id, taskId);
      if (!existing) {
        throw new NotFoundError("Task not found");
      }
      const parsed = parseTaskInput({
        title: input.title || existing.title,
        notes: input.notes ?? existing.notes,
        due: input.due === undefined ? existing.due : input.due,
        completed: input.completed ?? existing.status === "completed",
      });
      const { list, connection } = await requireOwnedList(userId, family.id, personId, existing.listId);
      const accessToken = await accessTokenForConnection(connection, { type: "family", familyId: family.id, userId });
      const updated = await patchGoogleTask(
        accessToken,
        list.googleTaskListId,
        existing.googleTaskId,
        googleTaskWriteBody(parsed),
      );
      await persistGoogleTask({ type: "family", familyId: family.id, userId }, list, updated);
      const lists = await this.listFamilyLists(actor, family.id);
      const current = lists.find((item) => item.id === list.id);
      return current?.tasks.find((task) => task.id === taskId) ?? null;
    },

    async deleteTask(actor: Actor, familyIdOrSlug: string, taskId: string) {
      const { userId, family, personId } = await requireMember(actor, familyIdOrSlug);
      const existing = await getTaskForFamily(userId, family.id, taskId);
      if (!existing) {
        throw new NotFoundError("Task not found");
      }
      const { list, connection } = await requireOwnedList(userId, family.id, personId, existing.listId);
      const accessToken = await accessTokenForConnection(connection, { type: "family", familyId: family.id, userId });
      await deleteGoogleTask(accessToken, list.googleTaskListId, existing.googleTaskId);
      await deleteTask(userId, family.id, taskId);
      return { deleted: true };
    },

    async syncNow(actor: Actor, familyIdOrSlug?: string) {
      const { userId, family } = await requireMember(actor, familyIdOrSlug);
      await this.syncFamilyForUser(userId, family.id);
      return { synced: true };
    },

    async syncFamilyForUser(userId: string, familyId: string) {
      const lists = await listTaskListsForFamily(userId, familyId);
      const connectionIds = [...new Set(lists.map((list) => list.connectionId))];
      const own = await currentTasksPerson(userId);
      if (own) {
        const connection = await getTasksConnectionForPerson(userId, familyId, own.id);
        if (connection && !connectionIds.includes(connection.id)) {
          connectionIds.push(connection.id);
        }
      }
      const current = await currentTasksPerson(userId);
      for (const connectionId of connectionIds) {
        const connection = await getTasksConnectionByIdForJob(connectionId);
        if (!connection || connection.familyId !== familyId) {
          continue;
        }
        const scope =
          current && connection.personId === current.id
            ? ({ type: "family", familyId, userId } as const)
            : ({ type: "tasks-job" } as const);
        await syncConnection(connection, scope);
      }
    },

    async syncAll() {
      const connections = await listTasksConnectionsForJob();
      let synced = 0;
      for (const connection of connections) {
        if (connection.status === CONNECTION_NEEDS_RECONNECT) {
          continue;
        }
        await syncConnection(connection, { type: "tasks-job" });
        synced += 1;
      }
      return { synced, connections: connections.length };
    },
  };
}
