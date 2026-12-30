import { householdName } from "@/lib/person-name";
import { findPersonRowInScope } from "@/server/db/current-person";
import { asBoolean, asIso, asString, asStringOrNull } from "@/server/db/map";
import { createId, withScope, type ScopedClient } from "@/server/db/scoped";
import type {
  CalendarEventRecord,
  GoogleCalendarConnection,
  GoogleCalendarSource,
} from "@/server/calendar/types";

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

function mapConnection(row: Record<string, unknown>): GoogleCalendarConnection {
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

function mapSource(row: Record<string, unknown>): GoogleCalendarSource {
  return {
    id: asString(row.id),
    familyId: asString(row.familyId),
    connectionId: asString(row.connectionId),
    googleCalendarId: asString(row.googleCalendarId),
    summary: asString(row.summary),
    timeZone: asString(row.timeZone, "UTC"),
    role: asString(row.role, "personal"),
    selected: asBoolean(row.selected),
    writable: asBoolean(row.writable),
    syncToken: asStringOrNull(row.syncToken),
    watchChannelId: asStringOrNull(row.watchChannelId),
    watchResourceId: asStringOrNull(row.watchResourceId),
    watchExpiresAt: asIso(row.watchExpiresAt),
    watchToken: asStringOrNull(row.watchToken),
  };
}

function mapEvent(row: Record<string, unknown>): CalendarEventRecord {
  return {
    id: asString(row.id),
    familyId: asString(row.familyId),
    sourceId: asStringOrNull(row.sourceId),
    googleEventId: asStringOrNull(row.googleEventId),
    googleRecurringEventId: asStringOrNull(row.googleRecurringEventId),
    etag: asString(row.etag),
    title: asString(row.title),
    description: asString(row.description),
    location: asString(row.location),
    startsAt: asIso(row.startsAt) ?? "",
    endsAt: asIso(row.endsAt) ?? "",
    allDay: asBoolean(row.allDay),
    timeZone: asString(row.timeZone, "UTC"),
    visibility: asString(row.visibility, "default"),
    status: asString(row.status, "confirmed"),
    createdByPersonId: asStringOrNull(row.createdByPersonId),
    destination: asString(row.destination, "personal"),
  };
}

export async function currentCalendarPerson(userId: string) {
  return withScope({ type: "user", userId }, async (db) => {
    const person = await findPersonRowInScope(db, userId);
    return person ? { id: asString(person.id) } : null;
  });
}

export async function getConnectionForPerson(userId: string, familyId: string, personId: string) {
  return withScope({ type: "family", familyId, userId }, async (db) => {
    const row = await db.googleCalendarConnection.findFirst({ where: { familyId, personId } });
    return row ? mapConnection(row) : null;
  });
}

export async function getConnectionByIdForJob(connectionId: string) {
  return withScope({ type: "calendar-job" }, async (db) => {
    const row = await db.googleCalendarConnection.findFirst({ where: { id: connectionId } });
    return row ? mapConnection(row) : null;
  });
}

export async function upsertConnectionForPerson(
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
    const existing = await db.googleCalendarConnection.findFirst({
      where: { familyId, personId: input.personId },
    });
    if (existing) {
      await db.googleCalendarConnection.updateMany({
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
      const row = await db.googleCalendarConnection.findFirst({ where: { id: asString(existing.id) } });
      return row ? mapConnection(row) : null;
    }
    const created = await db.googleCalendarConnection.create({
      data: {
        id: createId("gcc"),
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

export async function updateConnectionTokens(
  connectionId: string,
  input: {
    accessTokenCipher: string;
    refreshTokenCipher: string | null;
    expiresAt: Date | null;
    status: string;
  },
  scope: { type: "family"; familyId: string; userId: string } | { type: "calendar-job" },
) {
  return withScope(scope, async (db) => {
    await db.googleCalendarConnection.updateMany({
      where: { id: connectionId },
      data: input,
    });
  });
}

export async function deleteConnectionForPerson(userId: string, familyId: string, personId: string) {
  return withScope({ type: "family", familyId, userId }, async (db) => {
    const existing = await db.googleCalendarConnection.findFirst({ where: { familyId, personId } });
    if (!existing) {
      return null;
    }
    await db.googleCalendarConnection.deleteMany({ where: { id: asString(existing.id) } });
    return mapConnection(existing);
  });
}

export async function listSourcesForFamily(userId: string, familyId: string) {
  return withScope({ type: "family", familyId, userId }, async (db) => {
    const rows = await db.googleCalendarSource.findMany({ where: { familyId } });
    return rows.map(mapSource);
  });
}

export async function listSourcesForConnection(userId: string, familyId: string, connectionId: string) {
  return withScope({ type: "family", familyId, userId }, async (db) => {
    const rows = await db.googleCalendarSource.findMany({ where: { familyId, connectionId } });
    return rows.map(mapSource);
  });
}

export async function upsertSource(
  userId: string,
  familyId: string,
  input: {
    connectionId: string;
    googleCalendarId: string;
    summary: string;
    timeZone: string;
    writable: boolean;
    selected?: boolean;
    role?: string;
  },
) {
  return withScope({ type: "family", familyId, userId }, async (db) => {
    const existing = await db.googleCalendarSource.findFirst({
      where: { connectionId: input.connectionId, googleCalendarId: input.googleCalendarId },
    });
    if (existing) {
      await db.googleCalendarSource.updateMany({
        where: { id: asString(existing.id) },
        data: {
          summary: input.summary,
          timeZone: input.timeZone,
          writable: input.writable,
          ...(input.selected === undefined ? {} : { selected: input.selected }),
          ...(input.role ? { role: input.role } : {}),
        },
      });
      const row = await db.googleCalendarSource.findFirst({ where: { id: asString(existing.id) } });
      return row ? mapSource(row) : null;
    }
    const created = await db.googleCalendarSource.create({
      data: {
        id: createId("gcs"),
        familyId,
        connectionId: input.connectionId,
        googleCalendarId: input.googleCalendarId,
        summary: input.summary,
        timeZone: input.timeZone,
        writable: input.writable,
        selected: input.selected ?? false,
        role: input.role ?? "personal",
      },
    });
    return mapSource(created);
  });
}

export async function setSourceSelection(
  userId: string,
  familyId: string,
  connectionId: string,
  selectedIds: string[],
) {
  return withScope({ type: "family", familyId, userId }, async (db) => {
    const sources = await db.googleCalendarSource.findMany({ where: { familyId, connectionId } });
    for (const source of sources) {
      const selected = selectedIds.includes(asString(source.googleCalendarId));
      await db.googleCalendarSource.updateMany({
        where: { id: asString(source.id) },
        data: { selected, ...(selected ? {} : { syncToken: null }) },
      });
      if (!selected) {
        await db.calendarEvent.deleteMany({ where: { sourceId: asString(source.id) } });
      }
    }
  });
}

export async function updateSourceSyncState(
  sourceId: string,
  data: Record<string, unknown>,
  scope: { type: "family"; familyId: string; userId: string } | { type: "calendar-job" },
) {
  return withScope(scope, async (db) => {
    await db.googleCalendarSource.updateMany({ where: { id: sourceId }, data });
  });
}

export async function getFamilyCalendarSetting(userId: string, familyId: string) {
  return withScope({ type: "family", familyId, userId }, async (db) => {
    const row = await db.familyCalendarSetting.findFirst({ where: { familyId } });
    return row ? { familyId, sourceId: asString(row.sourceId) } : null;
  });
}

export async function setFamilyCalendarSetting(userId: string, familyId: string, sourceId: string) {
  return withScope({ type: "family", familyId, userId }, async (db) => {
    const existing = await db.familyCalendarSetting.findFirst({ where: { familyId } });
    if (existing) {
      await db.familyCalendarSetting.updateMany({
        where: { familyId },
        data: { sourceId },
      });
    } else {
      await db.familyCalendarSetting.create({
        data: { familyId, sourceId },
      });
    }
    await db.googleCalendarSource.updateMany({
      where: { familyId, role: "family" },
      data: { role: "personal" },
    });
    await db.googleCalendarSource.updateMany({
      where: { id: sourceId },
      data: { role: "family", selected: true },
    });
  });
}

export async function clearFamilyCalendarSetting(userId: string, familyId: string) {
  return withScope({ type: "family", familyId, userId }, async (db) => {
    await db.familyCalendarSetting.deleteMany({ where: { familyId } });
    await db.googleCalendarSource.updateMany({
      where: { familyId, role: "family" },
      data: { role: "personal" },
    });
  });
}

export async function listSelectedSourcesForFamily(
  scope: { type: "family"; familyId: string; userId: string } | { type: "calendar-job" },
  familyId?: string,
) {
  return withScope(scope, async (db) => {
    const rows = await db.googleCalendarSource.findMany({
      where: familyId ? { familyId, selected: true } : { selected: true },
    });
    return rows.map(mapSource);
  });
}

export async function listAllSelectedSourcesForJob() {
  return listSelectedSourcesForFamily({ type: "calendar-job" });
}

export async function getSourceByWatchChannel(channelId: string) {
  return withScope({ type: "calendar-job" }, async (db) => {
    const row = await db.googleCalendarSource.findFirst({ where: { watchChannelId: channelId } });
    return row ? mapSource(row) : null;
  });
}

export async function getSourceById(
  sourceId: string,
  scope: { type: "family"; familyId: string; userId: string } | { type: "calendar-job" },
) {
  return withScope(scope, async (db) => {
    const row = await db.googleCalendarSource.findFirst({ where: { id: sourceId } });
    return row ? mapSource(row) : null;
  });
}

export async function listEventsForFamily(userId: string, familyId: string) {
  return withScope({ type: "family", familyId, userId }, async (db) => {
    const rows = await db.calendarEvent.findMany({
      where: { familyId, status: { not: "cancelled" } },
      orderBy: { startsAt: "asc" },
    });
    return rows.map(mapEvent);
  });
}

export async function getEventForFamily(userId: string, familyId: string, eventId: string) {
  return withScope({ type: "family", familyId, userId }, async (db) => {
    const row = await db.calendarEvent.findFirst({ where: { familyId, id: eventId } });
    return row ? mapEvent(row) : null;
  });
}

export async function upsertCalendarEvent(
  scope: { type: "family"; familyId: string; userId: string } | { type: "calendar-job" },
  input: {
    familyId: string;
    sourceId: string;
    googleEventId: string;
    googleRecurringEventId: string | null;
    etag: string;
    title: string;
    description: string;
    location: string;
    startsAt: Date;
    endsAt: Date;
    allDay: boolean;
    timeZone: string;
    visibility: string;
    status: string;
    createdByPersonId: string | null;
    destination: string;
  },
) {
  return withScope(scope, async (db) => {
    const existing = await db.calendarEvent.findFirst({
      where: { sourceId: input.sourceId, googleEventId: input.googleEventId },
    });
    if (existing) {
      await db.calendarEvent.updateMany({
        where: { id: asString(existing.id) },
        data: {
          googleRecurringEventId: input.googleRecurringEventId,
          etag: input.etag,
          title: input.title,
          description: input.description,
          location: input.location,
          startsAt: input.startsAt,
          endsAt: input.endsAt,
          allDay: input.allDay,
          timeZone: input.timeZone,
          visibility: input.visibility,
          status: input.status,
          destination: input.destination,
        },
      });
      const row = await db.calendarEvent.findFirst({ where: { id: asString(existing.id) } });
      return row ? mapEvent(row) : null;
    }
    const created = await db.calendarEvent.create({
      data: {
        id: createId("cev"),
        ...input,
      },
    });
    return mapEvent(created);
  });
}

type LocalEventFields = {
  title: string;
  description: string;
  location: string;
  startsAt: Date;
  endsAt: Date;
  allDay: boolean;
  timeZone: string;
};

/** Stores an event in Family alone, with no Google source. */
export async function createLocalCalendarEvent(
  userId: string,
  familyId: string,
  input: LocalEventFields & { createdByPersonId: string; destination: string },
) {
  return withScope({ type: "family", familyId, userId }, async (db) => {
    const created = await db.calendarEvent.create({
      data: { id: createId("cev"), familyId, sourceId: null, googleEventId: null, ...input },
    });
    return mapEvent(created);
  });
}

export async function updateLocalCalendarEvent(userId: string, familyId: string, eventId: string, input: LocalEventFields) {
  return withScope({ type: "family", familyId, userId }, async (db) => {
    await db.calendarEvent.updateMany({ where: { id: eventId, familyId, sourceId: null }, data: input });
    const row = await db.calendarEvent.findFirst({ where: { id: eventId, familyId, sourceId: null } });
    return row ? mapEvent(row) : null;
  });
}

export async function deleteCalendarEventByGoogleId(
  scope: { type: "family"; familyId: string; userId: string } | { type: "calendar-job" },
  sourceId: string,
  googleEventId: string,
) {
  return withScope(scope, async (db) => {
    await db.calendarEvent.deleteMany({ where: { sourceId, googleEventId } });
  });
}

export async function deleteEventsForSource(
  scope: { type: "family"; familyId: string; userId: string } | { type: "calendar-job" },
  sourceId: string,
) {
  return withScope(scope, async (db) => {
    await db.calendarEvent.deleteMany({ where: { sourceId } });
  });
}

export async function deleteCalendarEvent(
  userId: string,
  familyId: string,
  eventId: string,
) {
  return withScope({ type: "family", familyId, userId }, async (db) => {
    await db.calendarEvent.deleteMany({ where: { id: eventId, familyId } });
  });
}

export async function listConnectionsForJob() {
  return withScope({ type: "calendar-job" }, async (db) => {
    const rows = await db.googleCalendarConnection.findMany();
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

/** Chosen profile colors for the given people in a family. */
export async function listCalendarProfileColors(userId: string, familyId: string, personIds: string[]) {
  if (personIds.length === 0) {
    return new Map<string, string>();
  }
  return withScope({ type: "family", familyId, userId }, async (db) => {
    const rows = await db.person.findMany({
      where: { id: { in: personIds }, profileColor: { not: null } },
      select: { id: true, profileColor: true },
    });
    return new Map(rows.map((row) => [asString(row.id), asString(row.profileColor)]));
  });
}

export { asDate };
