import { householdName } from "@/lib/person-name";
import { findPersonRowInScope } from "@/server/db/current-person";
import { asBoolean, asIso, asString, asStringOrNull } from "@/server/db/map";
import { createId, withScope, type ScopedClient } from "@/server/db/scoped";
import type {
  CanvasCalendarEventRecord,
  CanvasCalendarFeed,
  CanvasConnection,
  CanvasHostRecord,
  CanvasPlannerItemRecord,
  VisibleCanvasHost,
} from "@/server/canvas/types";

type CanvasScope =
  | { type: "family"; familyId: string; userId: string }
  | { type: "canvas-job" }
  | { type: "app-admin"; userId: string };

function mapHost(row: Record<string, unknown>): CanvasHostRecord {
  return {
    id: asString(row.id),
    host: asString(row.host),
    displayName: asString(row.displayName),
    clientId: asString(row.clientId),
    clientSecretCipher: asString(row.clientSecretCipher),
    enabled: asBoolean(row.enabled, true),
  };
}

export function visibleHost(host: CanvasHostRecord): VisibleCanvasHost {
  return {
    id: host.id,
    host: host.host,
    displayName: host.displayName,
    clientId: host.clientId,
    enabled: host.enabled,
    hasSecret: Boolean(host.clientSecretCipher),
  };
}

function mapConnection(row: Record<string, unknown>): CanvasConnection {
  return {
    id: asString(row.id),
    familyId: asString(row.familyId),
    personId: asString(row.personId),
    hostId: asStringOrNull(row.hostId),
    host: asString(row.host),
    authMethod: asString(row.authMethod),
    canvasUserId: asString(row.canvasUserId),
    canvasUserName: asString(row.canvasUserName),
    accessTokenCipher: asString(row.accessTokenCipher),
    refreshTokenCipher: asStringOrNull(row.refreshTokenCipher),
    expiresAt: asIso(row.expiresAt),
    scopes: asString(row.scopes),
    status: asString(row.status),
  };
}

function mapPlannerItem(row: Record<string, unknown>): CanvasPlannerItemRecord {
  return {
    id: asString(row.id),
    familyId: asString(row.familyId),
    connectionId: asString(row.connectionId),
    personId: asString(row.personId),
    canvasItemKey: asString(row.canvasItemKey),
    title: asString(row.title),
    courseName: asString(row.courseName),
    plannableType: asString(row.plannableType),
    dueAt: asIso(row.dueAt),
    htmlUrl: asString(row.htmlUrl),
    submitted: asBoolean(row.submitted),
    missing: asBoolean(row.missing),
    late: asBoolean(row.late),
    graded: asBoolean(row.graded),
    complete: asBoolean(row.complete),
  };
}

function mapFeed(row: Record<string, unknown>): CanvasCalendarFeed {
  return {
    id: asString(row.id),
    familyId: asString(row.familyId),
    personId: asString(row.personId),
    host: asString(row.host),
    feedUrlCipher: asString(row.feedUrlCipher),
    status: asString(row.status),
    lastSyncedAt: asIso(row.lastSyncedAt),
  };
}

function mapEvent(row: Record<string, unknown>): CanvasCalendarEventRecord {
  return {
    id: asString(row.id),
    familyId: asString(row.familyId),
    feedId: asString(row.feedId),
    personId: asString(row.personId),
    uid: asString(row.uid),
    title: asString(row.title),
    description: asString(row.description),
    location: asString(row.location),
    startsAt: asIso(row.startsAt) ?? "",
    endsAt: asIso(row.endsAt) ?? "",
    allDay: asBoolean(row.allDay),
    htmlUrl: asString(row.htmlUrl),
  };
}

export async function currentCanvasPerson(userId: string) {
  return withScope({ type: "user", userId }, async (db) => {
    const person = await findPersonRowInScope(db, userId);
    return person ? { id: asString(person.id) } : null;
  });
}

export async function findUserEmail(userId: string): Promise<string | null> {
  return withScope({ type: "user", userId }, async (db) => {
    const row = await db.user.findFirst({ where: { id: userId } });
    return row ? asStringOrNull(row.email) : null;
  });
}

export async function listCanvasHosts(userId: string): Promise<CanvasHostRecord[]> {
  return withScope({ type: "app-admin", userId }, async (db) => {
    const rows = await db.canvasHost.findMany({ orderBy: { host: "asc" } });
    return rows.map(mapHost);
  });
}

export async function getCanvasHostByHost(host: string): Promise<CanvasHostRecord | null> {
  return withScope({ type: "canvas-job" }, async (db) => {
    const row = await db.canvasHost.findFirst({ where: { host } });
    return row ? mapHost(row) : null;
  });
}

export async function getCanvasHostById(id: string): Promise<CanvasHostRecord | null> {
  return withScope({ type: "canvas-job" }, async (db) => {
    const row = await db.canvasHost.findFirst({ where: { id } });
    return row ? mapHost(row) : null;
  });
}

export async function upsertCanvasHost(
  userId: string,
  input: {
    id?: string;
    host: string;
    displayName: string;
    clientId: string;
    clientSecretCipher?: string;
    enabled: boolean;
  },
): Promise<CanvasHostRecord> {
  return withScope({ type: "app-admin", userId }, async (db) => {
    const existing = input.id
      ? await db.canvasHost.findFirst({ where: { id: input.id } })
      : await db.canvasHost.findFirst({ where: { host: input.host } });
    if (existing) {
      await db.canvasHost.updateMany({
        where: { id: asString(existing.id) },
        data: {
          host: input.host,
          displayName: input.displayName,
          clientId: input.clientId,
          enabled: input.enabled,
          ...(input.clientSecretCipher ? { clientSecretCipher: input.clientSecretCipher } : {}),
        },
      });
      const row = await db.canvasHost.findFirst({ where: { id: asString(existing.id) } });
      return mapHost(row ?? existing);
    }
    if (!input.clientSecretCipher) {
      throw new Error("A client secret is required");
    }
    const created = await db.canvasHost.create({
      data: {
        id: createId("chost"),
        host: input.host,
        displayName: input.displayName,
        clientId: input.clientId,
        clientSecretCipher: input.clientSecretCipher,
        enabled: input.enabled,
      },
    });
    return mapHost(created);
  });
}

export async function deleteCanvasHost(userId: string, id: string): Promise<void> {
  await withScope({ type: "app-admin", userId }, async (db) => {
    await db.canvasHost.deleteMany({ where: { id } });
  });
}

export async function getCanvasConnectionForPerson(userId: string, familyId: string, personId: string) {
  return withScope({ type: "family", familyId, userId }, async (db) => {
    const row = await db.canvasConnection.findFirst({ where: { familyId, personId } });
    return row ? mapConnection(row) : null;
  });
}

export async function listCanvasConnectionsForFamily(userId: string, familyId: string) {
  return withScope({ type: "family", familyId, userId }, async (db) => {
    const rows = await db.canvasConnection.findMany({ where: { familyId } });
    return rows.map(mapConnection);
  });
}

export async function listCanvasConnectionsForJob() {
  return withScope({ type: "canvas-job" }, async (db) => {
    const rows = await db.canvasConnection.findMany();
    return rows.map(mapConnection);
  });
}

export async function upsertCanvasConnectionForPerson(
  userId: string,
  familyId: string,
  input: {
    personId: string;
    hostId: string | null;
    host: string;
    authMethod: string;
    canvasUserId: string;
    canvasUserName: string;
    accessTokenCipher: string;
    refreshTokenCipher: string | null;
    expiresAt: Date | null;
    scopes: string;
    status: string;
  },
) {
  return withScope({ type: "family", familyId, userId }, async (db) => {
    const existing = await db.canvasConnection.findFirst({
      where: { familyId, personId: input.personId },
    });
    if (existing) {
      await db.canvasConnection.updateMany({
        where: { id: asString(existing.id) },
        data: {
          hostId: input.hostId,
          host: input.host,
          authMethod: input.authMethod,
          canvasUserId: input.canvasUserId,
          canvasUserName: input.canvasUserName,
          accessTokenCipher: input.accessTokenCipher,
          refreshTokenCipher: input.refreshTokenCipher,
          expiresAt: input.expiresAt,
          scopes: input.scopes,
          status: input.status,
        },
      });
      const row = await db.canvasConnection.findFirst({ where: { id: asString(existing.id) } });
      return row ? mapConnection(row) : null;
    }
    const created = await db.canvasConnection.create({
      data: {
        id: createId("ccn"),
        familyId,
        personId: input.personId,
        hostId: input.hostId,
        host: input.host,
        authMethod: input.authMethod,
        canvasUserId: input.canvasUserId,
        canvasUserName: input.canvasUserName,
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

export async function updateCanvasConnectionTokens(
  connectionId: string,
  input: {
    accessTokenCipher: string;
    refreshTokenCipher: string | null;
    expiresAt: Date | null;
    status: string;
  },
  scope: CanvasScope,
) {
  await withScope(scope, async (db) => {
    await db.canvasConnection.updateMany({
      where: { id: connectionId },
      data: input,
    });
  });
}

export async function deleteCanvasConnectionForPerson(userId: string, familyId: string, personId: string) {
  await withScope({ type: "family", familyId, userId }, async (db) => {
    await db.canvasConnection.deleteMany({ where: { familyId, personId } });
  });
}

export async function listPlannerItemsForFamily(userId: string, familyId: string) {
  return withScope({ type: "family", familyId, userId }, async (db) => {
    const rows = await db.canvasPlannerItem.findMany({
      where: { familyId },
      orderBy: { dueAt: "asc" },
    });
    return rows.map(mapPlannerItem);
  });
}

export async function upsertPlannerItem(
  scope: CanvasScope,
  input: Omit<CanvasPlannerItemRecord, "id">,
) {
  return withScope(scope, async (db) => {
    const existing = await db.canvasPlannerItem.findFirst({
      where: { connectionId: input.connectionId, canvasItemKey: input.canvasItemKey },
    });
    const data = {
      title: input.title,
      courseName: input.courseName,
      plannableType: input.plannableType,
      dueAt: input.dueAt ? new Date(input.dueAt) : null,
      htmlUrl: input.htmlUrl,
      submitted: input.submitted,
      missing: input.missing,
      late: input.late,
      graded: input.graded,
      complete: input.complete,
    };
    if (existing) {
      await db.canvasPlannerItem.updateMany({
        where: { id: asString(existing.id) },
        data,
      });
      return;
    }
    await db.canvasPlannerItem.create({
      data: {
        id: createId("cpi"),
        familyId: input.familyId,
        connectionId: input.connectionId,
        personId: input.personId,
        canvasItemKey: input.canvasItemKey,
        ...data,
      },
    });
  });
}

export async function deleteMissingPlannerItems(scope: CanvasScope, connectionId: string, keepKeys: string[]) {
  await withScope(scope, async (db) => {
    const rows = await db.canvasPlannerItem.findMany({ where: { connectionId } });
    const keep = new Set(keepKeys);
    for (const row of rows) {
      if (!keep.has(asString(row.canvasItemKey))) {
        await db.canvasPlannerItem.deleteMany({ where: { id: asString(row.id) } });
      }
    }
  });
}

export async function getCanvasFeedForPerson(userId: string, familyId: string, personId: string) {
  return withScope({ type: "family", familyId, userId }, async (db) => {
    const row = await db.canvasCalendarFeed.findFirst({ where: { familyId, personId } });
    return row ? mapFeed(row) : null;
  });
}

export async function listCanvasFeedsForFamily(userId: string, familyId: string) {
  return withScope({ type: "family", familyId, userId }, async (db) => {
    const rows = await db.canvasCalendarFeed.findMany({ where: { familyId } });
    return rows.map(mapFeed);
  });
}

export async function listCanvasFeedsForJob() {
  return withScope({ type: "canvas-job" }, async (db) => {
    const rows = await db.canvasCalendarFeed.findMany();
    return rows.map(mapFeed);
  });
}

export async function upsertCanvasFeedForPerson(
  userId: string,
  familyId: string,
  input: { personId: string; host: string; feedUrlCipher: string; status: string },
) {
  return withScope({ type: "family", familyId, userId }, async (db) => {
    const existing = await db.canvasCalendarFeed.findFirst({
      where: { familyId, personId: input.personId },
    });
    if (existing) {
      await db.canvasCalendarFeed.updateMany({
        where: { id: asString(existing.id) },
        data: {
          host: input.host,
          feedUrlCipher: input.feedUrlCipher,
          status: input.status,
        },
      });
      const row = await db.canvasCalendarFeed.findFirst({ where: { id: asString(existing.id) } });
      return row ? mapFeed(row) : null;
    }
    const created = await db.canvasCalendarFeed.create({
      data: {
        id: createId("cfeed"),
        familyId,
        personId: input.personId,
        host: input.host,
        feedUrlCipher: input.feedUrlCipher,
        status: input.status,
      },
    });
    return mapFeed(created);
  });
}

export async function updateCanvasFeedSync(
  feedId: string,
  input: { status: string; lastSyncedAt: Date | null },
  scope: CanvasScope,
) {
  await withScope(scope, async (db) => {
    await db.canvasCalendarFeed.updateMany({
      where: { id: feedId },
      data: input,
    });
  });
}

export async function deleteCanvasFeedForPerson(userId: string, familyId: string, personId: string) {
  await withScope({ type: "family", familyId, userId }, async (db) => {
    await db.canvasCalendarFeed.deleteMany({ where: { familyId, personId } });
  });
}

export async function listCanvasEventsForFamily(userId: string, familyId: string) {
  return withScope({ type: "family", familyId, userId }, async (db) => {
    const rows = await db.canvasCalendarEvent.findMany({
      where: { familyId },
      orderBy: { startsAt: "asc" },
    });
    return rows.map(mapEvent);
  });
}

export async function upsertCanvasEvent(scope: CanvasScope, input: Omit<CanvasCalendarEventRecord, "id">) {
  await withScope(scope, async (db) => {
    const existing = await db.canvasCalendarEvent.findFirst({
      where: { feedId: input.feedId, uid: input.uid },
    });
    const data = {
      title: input.title,
      description: input.description,
      location: input.location,
      startsAt: new Date(input.startsAt),
      endsAt: new Date(input.endsAt),
      allDay: input.allDay,
      htmlUrl: input.htmlUrl,
    };
    if (existing) {
      await db.canvasCalendarEvent.updateMany({
        where: { id: asString(existing.id) },
        data,
      });
      return;
    }
    await db.canvasCalendarEvent.create({
      data: {
        id: createId("ccev"),
        familyId: input.familyId,
        feedId: input.feedId,
        personId: input.personId,
        uid: input.uid,
        ...data,
      },
    });
  });
}

export async function deleteMissingCanvasEvents(scope: CanvasScope, feedId: string, keepUids: string[]) {
  await withScope(scope, async (db) => {
    const rows = await db.canvasCalendarEvent.findMany({ where: { feedId } });
    const keep = new Set(keepUids);
    for (const row of rows) {
      if (!keep.has(asString(row.uid))) {
        await db.canvasCalendarEvent.deleteMany({ where: { id: asString(row.id) } });
      }
    }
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
