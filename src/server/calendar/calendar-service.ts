import { randomBytes } from "node:crypto";
import { isIanaTimeZone } from "@/lib/assignment-schedule";
import { parseUtcDateKey, wallClockToInstant } from "@/lib/calendar-ics";
import { profileColorOrNull } from "@/lib/person-avatar";
import type { Actor } from "@/server/auth/actor";
import { decryptSecret, encryptSecret } from "@/server/privacy/crypto";
import { findFamilyForUser, getDefaultFamilyForUser, getMembershipForUser } from "@/server/db/family-records";
import {
  clearFamilyCalendarSetting,
  createLocalCalendarEvent,
  currentCalendarPerson,
  deleteCalendarEvent,
  deleteCalendarEventByGoogleId,
  deleteConnectionForPerson,
  deleteEventsForSource,
  getConnectionByIdForJob,
  getConnectionForPerson,
  getEventForFamily,
  getFamilyCalendarSetting,
  getSourceById,
  getSourceByWatchChannel,
  listAllSelectedSourcesForJob,
  listCalendarProfileColors,
  listConnectionsForJob,
  listEventsForFamily,
  listSelectedSourcesForFamily,
  listSourcesForConnection,
  listSourcesForFamily,
  personDisplayName,
  setFamilyCalendarSetting,
  setSourceSelection,
  updateConnectionTokens,
  updateLocalCalendarEvent,
  updateSourceSyncState,
  upsertCalendarEvent,
  upsertConnectionForPerson,
  upsertSource,
} from "@/server/db/calendar-records";
import {
  CONNECTION_CONNECTED,
  CONNECTION_NEEDS_RECONNECT,
  DESTINATION_FAMILY,
  DESTINATION_PERSONAL,
  isCalendarDestination,
} from "@/server/calendar/constants";
import { googleEventTimes, googleWriteBody, redactCalendarEvent } from "@/server/calendar/event-map";
import {
  calendarWritable,
  deleteGoogleEvent,
  exchangeGoogleCode,
  fetchGoogleUserInfo,
  GoogleCalendarAuthError,
  GoogleCalendarGoneError,
  insertGoogleEvent,
  listGoogleCalendars,
  listGoogleEvents,
  patchGoogleEvent,
  refreshGoogleToken,
  revokeGoogleToken,
  stopGoogleChannel,
  watchGoogleEvents,
} from "@/server/calendar/google-client";
import {
  createPkcePair,
  googleAuthorizeUrl,
  googleCalendarConfigured,
  googleOAuthCookie,
  signGoogleOAuthCookie,
} from "@/server/calendar/google-oauth";
import type {
  CalendarEventInput,
  CalendarEventRecord,
  CalendarIntegrationStatus,
  GoogleCalendarConnection,
  GoogleCalendarSource,
  VisibleCalendarEvent,
} from "@/server/calendar/types";
import { appOrigin } from "@/server/auth/origin";
import { ForbiddenError, NotFoundError, ValidationError } from "@/server/tenancy/errors";

export type CalendarService = ReturnType<typeof createCalendarService>;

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
  const person = await currentCalendarPerson(userId);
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

async function accessTokenForConnection(
  connection: GoogleCalendarConnection,
  scope: { type: "family"; familyId: string; userId: string } | { type: "calendar-job" },
): Promise<string> {
  const access = decryptSecret(connection.accessTokenCipher);
  if (!tokenExpirySoon(connection.expiresAt)) {
    return access;
  }
  if (!connection.refreshTokenCipher) {
    await updateConnectionTokens(
      connection.id,
      {
        accessTokenCipher: connection.accessTokenCipher,
        refreshTokenCipher: connection.refreshTokenCipher,
        expiresAt: connection.expiresAt ? new Date(connection.expiresAt) : null,
        status: CONNECTION_NEEDS_RECONNECT,
      },
      scope,
    );
    throw new ForbiddenError("Google Calendar needs to be reconnected");
  }
  try {
    const refreshed = await refreshGoogleToken(decryptSecret(connection.refreshTokenCipher));
    await updateConnectionTokens(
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
    await updateConnectionTokens(
      connection.id,
      {
        accessTokenCipher: connection.accessTokenCipher,
        refreshTokenCipher: connection.refreshTokenCipher,
        expiresAt: connection.expiresAt ? new Date(connection.expiresAt) : null,
        status: CONNECTION_NEEDS_RECONNECT,
      },
      scope,
    );
    if (error instanceof GoogleCalendarAuthError) {
      throw new ForbiddenError("Google Calendar needs to be reconnected");
    }
    throw error;
  }
}

async function persistGoogleEvent(
  scope: { type: "family"; familyId: string; userId: string } | { type: "calendar-job" },
  source: GoogleCalendarSource,
  event: {
    id: string;
    etag?: string;
    status?: string;
    summary?: string;
    description?: string;
    location?: string;
    visibility?: string;
    recurringEventId?: string;
    start?: { dateTime?: string; date?: string; timeZone?: string };
    end?: { dateTime?: string; date?: string; timeZone?: string };
  },
  createdByPersonId: string | null,
) {
  if (event.status === "cancelled") {
    await deleteCalendarEventByGoogleId(scope, source.id, event.id);
    return null;
  }
  const times = googleEventTimes(event);
  if (!times) {
    return null;
  }
  return upsertCalendarEvent(scope, {
    familyId: source.familyId,
    sourceId: source.id,
    googleEventId: event.id,
    googleRecurringEventId: event.recurringEventId ?? null,
    etag: event.etag ?? "",
    title: event.summary ?? "",
    description: event.description ?? "",
    location: event.location ?? "",
    startsAt: times.startsAt,
    endsAt: times.endsAt,
    allDay: times.allDay,
    timeZone: times.timeZone || source.timeZone,
    visibility: event.visibility ?? "default",
    status: event.status ?? "confirmed",
    createdByPersonId,
    destination: source.role === "family" ? DESTINATION_FAMILY : DESTINATION_PERSONAL,
  });
}

async function syncSource(
  source: GoogleCalendarSource,
  connection: GoogleCalendarConnection,
  scope: { type: "family"; familyId: string; userId: string } | { type: "calendar-job" },
  full = false,
) {
  const accessToken = await accessTokenForConnection(connection, scope);
  const syncToken = full ? null : source.syncToken;
  let pageToken: string | null = null;
  let nextSyncToken: string | null = null;
  try {
    do {
      const page = await listGoogleEvents(accessToken, source.googleCalendarId, { syncToken, pageToken });
      for (const event of page.items) {
        if (!event.id) {
          continue;
        }
        await persistGoogleEvent(scope, source, event, null);
      }
      pageToken = page.nextPageToken ?? null;
      nextSyncToken = page.nextSyncToken ?? nextSyncToken;
    } while (pageToken);
  } catch (error) {
    if (error instanceof GoogleCalendarGoneError) {
      await deleteEventsForSource(scope, source.id);
      await updateSourceSyncState(source.id, { syncToken: null }, scope);
      return syncSource({ ...source, syncToken: null }, connection, scope, true);
    }
    throw error;
  }
  if (nextSyncToken) {
    await updateSourceSyncState(source.id, { syncToken: nextSyncToken }, scope);
  }
  await ensureWatch(source, accessToken, scope);
}

async function ensureWatch(
  source: GoogleCalendarSource,
  accessToken: string,
  scope: { type: "family"; familyId: string; userId: string } | { type: "calendar-job" },
) {
  const origin = appOrigin();
  if (!origin.startsWith("https://")) {
    return;
  }
  const expiresSoon =
    !source.watchExpiresAt || new Date(source.watchExpiresAt).getTime() <= Date.now() + 24 * 60 * 60 * 1000;
  if (source.watchChannelId && source.watchResourceId && !expiresSoon) {
    return;
  }
  if (source.watchChannelId && source.watchResourceId) {
    await stopGoogleChannel(accessToken, { channelId: source.watchChannelId, resourceId: source.watchResourceId });
  }
  const channelId = randomBytes(16).toString("hex");
  const token = randomBytes(16).toString("hex");
  try {
    const watch = await watchGoogleEvents(accessToken, source.googleCalendarId, {
      channelId,
      address: `${origin}/api/integrations/google-calendar/webhook`,
      token,
    });
    await updateSourceSyncState(
      source.id,
      {
        watchChannelId: watch.id,
        watchResourceId: watch.resourceId,
        watchExpiresAt: watch.expiration ? new Date(Number(watch.expiration)) : null,
        watchToken: token,
      },
      scope,
    );
  } catch {
    // Push is optional; cron and open-calendar sync still run.
  }
}

async function refreshSourcesFromGoogle(
  userId: string,
  familyId: string,
  connection: GoogleCalendarConnection,
) {
  const accessToken = await accessTokenForConnection(connection, { type: "family", familyId, userId });
  const calendars = await listGoogleCalendars(accessToken);
  const existing = await listSourcesForConnection(userId, familyId, connection.id);
  const hadSelection = existing.some((source) => source.selected);
  for (const calendar of calendars) {
    await upsertSource(userId, familyId, {
      connectionId: connection.id,
      googleCalendarId: calendar.id,
      summary: calendar.summary,
      timeZone: calendar.timeZone,
      writable: calendarWritable(calendar.accessRole),
      selected: hadSelection ? undefined : calendar.primary,
    });
  }
}

export function createCalendarService() {
  return {
    configured() {
      return googleCalendarConfigured();
    },

    async startConnect(actor: Actor) {
      requireSession(actor);
      if (!googleCalendarConfigured()) {
        throw new ValidationError("Google Calendar is not configured");
      }
      const { userId, family, personId } = await requireMember(actor);
      const pkce = createPkcePair();
      const cookie = signGoogleOAuthCookie({
        state: pkce.state,
        verifier: pkce.verifier,
        userId,
        personId,
        familyId: family.id,
        exp: Math.floor(Date.now() / 1000) + 600,
      });
      return {
        url: googleAuthorizeUrl({ state: pkce.state, challenge: pkce.challenge }),
        cookie: googleOAuthCookie(cookie),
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
        throw new ForbiddenError("Google Calendar connect state did not match");
      }
      const tokens = await exchangeGoogleCode(input.code, input.cookieState.verifier);
      if (!tokens.refreshToken) {
        throw new ValidationError("Google did not return a refresh token. Reconnect and grant offline access.");
      }
      const profile = await fetchGoogleUserInfo(tokens.accessToken);
      const connection = await upsertConnectionForPerson(input.cookieState.userId, input.cookieState.familyId, {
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
        throw new Error("Google Calendar connection could not be saved");
      }
      await refreshSourcesFromGoogle(input.cookieState.userId, input.cookieState.familyId, connection);
      await this.syncFamilyForUser(input.cookieState.userId, input.cookieState.familyId);
      return connection;
    },

    async status(actor: Actor): Promise<CalendarIntegrationStatus> {
      const { userId, family, membership, personId } = await requireMember(actor);
      const connection = await getConnectionForPerson(userId, family.id, personId);
      const setting = await getFamilyCalendarSetting(userId, family.id);
      const sources = connection ? await listSourcesForConnection(userId, family.id, connection.id) : [];
      const familySources = await listSourcesForFamily(userId, family.id);
      const familySource = setting ? familySources.find((source) => source.id === setting.sourceId) ?? null : null;
      return {
        configured: googleCalendarConfigured(),
        connected: Boolean(connection),
        status: connection?.status ?? null,
        googleEmail: connection?.googleEmail ?? null,
        calendars: sources.map((source) => ({
          id: source.googleCalendarId,
          summary: source.summary,
          timeZone: source.timeZone,
          primary: source.googleCalendarId === connection?.googleEmail || source.summary === connection?.googleEmail,
          writable: source.writable,
          selected: source.selected,
        })),
        familyCalendar: familySource
          ? {
              sourceId: familySource.id,
              googleCalendarId: familySource.googleCalendarId,
              summary: familySource.summary,
            }
          : null,
        isOwner: membership.accessRole === "owner",
        canConnect: actor.method === "session",
      };
    },

    async disconnect(actor: Actor) {
      requireSession(actor);
      const { userId, family, personId } = await requireMember(actor);
      const connection = await getConnectionForPerson(userId, family.id, personId);
      if (!connection) {
        return { disconnected: true };
      }
      try {
        const access = decryptSecret(connection.accessTokenCipher);
        const sources = await listSourcesForConnection(userId, family.id, connection.id);
        for (const source of sources) {
          if (source.watchChannelId && source.watchResourceId) {
            await stopGoogleChannel(access, { channelId: source.watchChannelId, resourceId: source.watchResourceId });
          }
        }
        await revokeGoogleToken(connection.refreshTokenCipher ? decryptSecret(connection.refreshTokenCipher) : access);
      } catch {
        // Local disconnect still proceeds if Google revoke fails.
      }
      const setting = await getFamilyCalendarSetting(userId, family.id);
      if (setting) {
        const sources = await listSourcesForConnection(userId, family.id, connection.id);
        if (sources.some((source) => source.id === setting.sourceId)) {
          await clearFamilyCalendarSetting(userId, family.id);
        }
      }
      await deleteConnectionForPerson(userId, family.id, personId);
      return { disconnected: true };
    },

    async selectPersonalCalendars(actor: Actor, googleCalendarIds: string[]) {
      requireSession(actor);
      const { userId, family, personId } = await requireMember(actor);
      const connection = await getConnectionForPerson(userId, family.id, personId);
      if (!connection) {
        throw new ValidationError("Connect Google Calendar first");
      }
      await refreshSourcesFromGoogle(userId, family.id, connection);
      await setSourceSelection(userId, family.id, connection.id, googleCalendarIds);
      await this.syncFamilyForUser(userId, family.id);
      return this.status(actor);
    },

    async setFamilyCalendar(actor: Actor, googleCalendarId: string) {
      requireSession(actor);
      const { userId, family, membership, personId } = await requireMember(actor);
      if (membership.accessRole !== "owner") {
        throw new ForbiddenError("Only the family owner can choose the family calendar");
      }
      const connection = await getConnectionForPerson(userId, family.id, personId);
      if (!connection) {
        throw new ValidationError("Connect Google Calendar first");
      }
      await refreshSourcesFromGoogle(userId, family.id, connection);
      const sources = await listSourcesForConnection(userId, family.id, connection.id);
      const source = sources.find((item) => item.googleCalendarId === googleCalendarId);
      if (!source) {
        throw new NotFoundError("Calendar not found");
      }
      if (!source.writable) {
        throw new ValidationError("The family calendar must be writable");
      }
      await setFamilyCalendarSetting(userId, family.id, source.id);
      await this.syncFamilyForUser(userId, family.id);
      return this.status(actor);
    },

    async listEvents(actor: Actor, familyIdOrSlug: string): Promise<VisibleCalendarEvent[]> {
      const { userId, family, personId } = await requireMember(actor, familyIdOrSlug);
      await this.syncFamilyForUser(userId, family.id).catch(() => undefined);
      const events = await listEventsForFamily(userId, family.id);
      const sources = await listSourcesForFamily(userId, family.id);
      const connections = new Map<string, GoogleCalendarConnection>();
      const visible: Array<{ event: VisibleCalendarEvent; colorPersonId: string }> = [];
      const names = new Map<string, string>();
      for (const event of events) {
        if (!event.sourceId) {
          if (isOrphanedLocalEvent(event)) {
            continue;
          }
          const shown = await presentLocalEvent(userId, family.id, personId, event, names);
          visible.push({ event: shown, colorPersonId: shown.ownerPersonId });
          continue;
        }
        const source = sources.find((item) => item.id === event.sourceId);
        if (!source || !source.selected) {
          continue;
        }
        let connection = connections.get(source.connectionId);
        if (!connection) {
          const loaded = await getConnectionByIdForJob(source.connectionId);
          if (!loaded) {
            continue;
          }
          connection = loaded;
          connections.set(source.connectionId, loaded);
        }
        const ownerName = await personDisplayName(userId, family.id, connection.personId);
        const sourceLabel = source.role === "family" ? "Family calendar" : ownerName;
        const canEdit =
          !eventIsBusyLocked(event.visibility, personId, connection.personId) &&
          (source.role === "family" || connection.personId === personId);
        visible.push({
          event: redactCalendarEvent(event, {
            viewerPersonId: personId,
            ownerPersonId: connection.personId,
            sourceLabel,
            canEdit,
          }),
          // The shared family calendar lives in one member's Google account, so its events follow whoever added them.
          colorPersonId: source.role === "family" ? (event.createdByPersonId ?? "") : connection.personId,
        });
      }
      return withProfileColors(userId, family.id, visible);
    },

    async createEvent(actor: Actor, familyIdOrSlug: string, input: CalendarEventInput) {
      const { userId, family, personId } = await requireMember(actor, familyIdOrSlug);
      const parsed = parseEventInput(input);
      const target = await resolveWriteTarget(userId, family.id, personId, parsed.destination);
      if (!target) {
        const local = await createLocalCalendarEvent(userId, family.id, {
          ...localFields(parsed),
          createdByPersonId: personId,
          destination: parsed.destination,
        });
        return presentColoredLocalEvent(userId, family.id, personId, local);
      }
      const accessToken = await accessTokenForConnection(target.connection, {
        type: "family",
        familyId: family.id,
        userId,
      });
      const created = await insertGoogleEvent(
        accessToken,
        target.source.googleCalendarId,
        googleWriteBody(parsed),
      );
      const stored = await persistGoogleEvent(
        { type: "family", familyId: family.id, userId },
        target.source,
        created,
        personId,
      );
      if (!stored) {
        return null;
      }
      const events = await this.listEvents(actor, family.id);
      return (
        events.find((event) => event.id === stored.id) ??
        redactCalendarEvent(stored, {
          viewerPersonId: personId,
          ownerPersonId: target.connection.personId,
          sourceLabel: target.source.role === "family" ? "Family calendar" : target.source.summary,
          canEdit: true,
        })
      );
    },

    async updateEvent(actor: Actor, familyIdOrSlug: string, eventId: string, input: CalendarEventInput) {
      const { userId, family, personId } = await requireMember(actor, familyIdOrSlug);
      const existing = await getEventForFamily(userId, family.id, eventId);
      if (!existing) {
        throw new NotFoundError("Event not found");
      }
      if (!existing.sourceId || !existing.googleEventId) {
        requireLocalEditor(existing, personId, "edit");
        const parsed = parseEventInput({
          ...input,
          timeZone: input.timeZone?.trim() || existing.timeZone,
          destination: existing.destination === DESTINATION_FAMILY ? "family" : "personal",
        });
        const updated = await updateLocalCalendarEvent(userId, family.id, eventId, localFields(parsed));
        if (!updated) {
          throw new NotFoundError("Event not found");
        }
        return presentColoredLocalEvent(userId, family.id, personId, updated);
      }
      const source = await getSourceById(existing.sourceId, { type: "family", familyId: family.id, userId });
      if (!source) {
        throw new NotFoundError("Event not found");
      }
      const connection = await getConnectionForPersonBySource(userId, family.id, source);
      if (source.role !== "family" && connection.personId !== personId) {
        throw new ForbiddenError("Only the calendar owner can edit this event");
      }
      const parsed = parseEventInput({ ...input, destination: existing.destination === "family" ? "family" : "personal" });
      const accessToken = await accessTokenForConnection(connection, { type: "family", familyId: family.id, userId });
      const updated = await patchGoogleEvent(
        accessToken,
        source.googleCalendarId,
        existing.googleEventId,
        googleWriteBody(parsed),
        existing.etag || undefined,
      );
      await persistGoogleEvent({ type: "family", familyId: family.id, userId }, source, updated, existing.createdByPersonId);
      const events = await this.listEvents(actor, family.id);
      return events.find((event) => event.id === eventId) ?? null;
    },

    async deleteEvent(actor: Actor, familyIdOrSlug: string, eventId: string) {
      const { userId, family, personId } = await requireMember(actor, familyIdOrSlug);
      const existing = await getEventForFamily(userId, family.id, eventId);
      if (!existing) {
        throw new NotFoundError("Event not found");
      }
      if (!existing.sourceId || !existing.googleEventId) {
        requireLocalEditor(existing, personId, "delete");
        await deleteCalendarEvent(userId, family.id, eventId);
        return { deleted: true };
      }
      const source = await getSourceById(existing.sourceId, { type: "family", familyId: family.id, userId });
      if (!source) {
        throw new NotFoundError("Event not found");
      }
      const connection = await getConnectionForPersonBySource(userId, family.id, source);
      if (source.role !== "family" && connection.personId !== personId) {
        throw new ForbiddenError("Only the calendar owner can delete this event");
      }
      const accessToken = await accessTokenForConnection(connection, { type: "family", familyId: family.id, userId });
      await deleteGoogleEvent(accessToken, source.googleCalendarId, existing.googleEventId, existing.etag || undefined);
      await deleteCalendarEvent(userId, family.id, eventId);
      return { deleted: true };
    },

    async syncNow(actor: Actor, familyIdOrSlug?: string) {
      const { userId, family } = await requireMember(actor, familyIdOrSlug);
      await this.syncFamilyForUser(userId, family.id);
      return { synced: true };
    },

    async syncFamilyForUser(userId: string, familyId: string) {
      const sources = await listSelectedSourcesForFamily({ type: "family", familyId, userId }, familyId);
      for (const source of sources) {
        const connection = await getConnectionForPersonBySource(userId, familyId, source);
        if (connection.status === CONNECTION_NEEDS_RECONNECT) {
          continue;
        }
        await syncSource(source, connection, { type: "family", familyId, userId });
      }
    },

    async syncAll() {
      const sources = await listAllSelectedSourcesForJob();
      let synced = 0;
      for (const source of sources) {
        const connection = await getConnectionByIdForJob(source.connectionId);
        if (!connection || connection.status === CONNECTION_NEEDS_RECONNECT) {
          continue;
        }
        await syncSource(source, connection, { type: "calendar-job" });
        synced += 1;
      }
      const connections = await listConnectionsForJob();
      return { synced, connections: connections.length };
    },

    async handleWatch(channelId: string, channelToken: string | null) {
      const source = await getSourceByWatchChannel(channelId);
      if (!source) {
        return { synced: false };
      }
      if (source.watchToken && channelToken && source.watchToken !== channelToken) {
        throw new ForbiddenError("Google Calendar watch token did not match");
      }
      const connection = await getConnectionByIdForJob(source.connectionId);
      if (!connection) {
        return { synced: false };
      }
      await syncSource(source, connection, { type: "calendar-job" });
      return { synced: true };
    },
  };
}

function eventIsBusyLocked(visibility: string, viewerPersonId: string, ownerPersonId: string) {
  return (visibility === "private" || visibility === "confidential") && viewerPersonId !== ownerPersonId;
}

async function getConnectionForPersonBySource(userId: string, familyId: string, source: GoogleCalendarSource) {
  const connection = await getConnectionByIdForJob(source.connectionId);
  if (!connection || connection.familyId !== familyId) {
    throw new ForbiddenError("Google Calendar needs to be reconnected");
  }
  return connection;
}

/** A personal event whose owner no longer exists. */
function isOrphanedLocalEvent(event: CalendarEventRecord) {
  return event.destination !== DESTINATION_FAMILY && !event.createdByPersonId;
}

function canEditLocalEvent(event: CalendarEventRecord, personId: string) {
  return event.destination === DESTINATION_FAMILY || event.createdByPersonId === personId;
}

function requireLocalEditor(event: CalendarEventRecord, personId: string, action: "edit" | "delete") {
  if (isOrphanedLocalEvent(event)) {
    throw new NotFoundError("Event not found");
  }
  if (!canEditLocalEvent(event, personId)) {
    throw new ForbiddenError(`Only the calendar owner can ${action} this event`);
  }
}

async function presentLocalEvent(
  userId: string,
  familyId: string,
  viewerPersonId: string,
  event: CalendarEventRecord,
  names = new Map<string, string>(),
) {
  const ownerPersonId = event.createdByPersonId ?? "";
  let sourceLabel = "Family calendar";
  if (event.destination !== DESTINATION_FAMILY) {
    sourceLabel = names.get(ownerPersonId) ?? (await personDisplayName(userId, familyId, ownerPersonId));
    names.set(ownerPersonId, sourceLabel);
  }
  return redactCalendarEvent(event, {
    viewerPersonId,
    ownerPersonId,
    sourceLabel,
    canEdit: canEditLocalEvent(event, viewerPersonId),
  });
}

async function withProfileColors(
  userId: string,
  familyId: string,
  entries: Array<{ event: VisibleCalendarEvent; colorPersonId: string }>,
): Promise<VisibleCalendarEvent[]> {
  const personIds = [...new Set(entries.map((entry) => entry.colorPersonId).filter(Boolean))];
  const colors = await listCalendarProfileColors(userId, familyId, personIds);
  return entries.map(({ event, colorPersonId }) => ({ ...event, profileColor: profileColorOrNull(colors.get(colorPersonId)) }));
}

async function presentColoredLocalEvent(userId: string, familyId: string, viewerPersonId: string, record: CalendarEventRecord) {
  const event = await presentLocalEvent(userId, familyId, viewerPersonId, record);
  const [colored] = await withProfileColors(userId, familyId, [{ event, colorPersonId: event.ownerPersonId }]);
  return colored;
}

function localFields(parsed: ReturnType<typeof parseEventInput>) {
  if (parsed.title.length > 500) {
    throw new ValidationError("Title must be 500 characters or fewer");
  }
  if (parsed.location.length > 500) {
    throw new ValidationError("Location must be 500 characters or fewer");
  }
  if (parsed.description.length > 10_000) {
    throw new ValidationError("Description must be 10,000 characters or fewer");
  }
  return {
    title: parsed.title,
    description: parsed.description,
    location: parsed.location,
    startsAt: new Date(parsed.startsAt),
    endsAt: new Date(parsed.endsAt),
    allDay: parsed.allDay,
    timeZone: parsed.timeZone,
  };
}

/** The Google calendar that takes new events for a destination, or null to store them in Family. */
async function resolveWriteTarget(
  userId: string,
  familyId: string,
  personId: string,
  destination: "personal" | "family",
) {
  if (destination === DESTINATION_PERSONAL) {
    const connection = await getConnectionForPerson(userId, familyId, personId);
    if (!connection) {
      return null;
    }
    const sources = await listSourcesForConnection(userId, familyId, connection.id);
    const source =
      sources.find((item) => item.selected && item.writable && item.role !== "family") ??
      sources.find((item) => item.selected && item.writable);
    return source ? { connection, source } : null;
  }
  const setting = await getFamilyCalendarSetting(userId, familyId);
  if (!setting) {
    return null;
  }
  const source = await getSourceById(setting.sourceId, { type: "family", familyId, userId });
  if (!source || !source.writable) {
    return null;
  }
  const connection = await getConnectionByIdForJob(source.connectionId);
  if (!connection) {
    throw new ValidationError("The family calendar needs to be reconnected");
  }
  return { connection, source };
}

const LOCAL_TIME = /^(\d{4}-\d{2}-\d{2})[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?$/;

/** Reads a timestamp. One without an offset is wall-clock time in `timeZone`. */
function parseInstant(value: string, timeZone: string | undefined) {
  const local = timeZone ? LOCAL_TIME.exec(value.trim()) : null;
  if (!local || !timeZone) {
    return new Date(value);
  }
  const [, day, hour, minute, second = "0"] = local;
  const midnight = parseUtcDateKey(day);
  if (!midnight || Number(hour) > 23 || Number(minute) > 59 || Number(second) > 59) {
    return new Date(Number.NaN);
  }
  const wall = midnight.getTime() + ((Number(hour) * 60 + Number(minute)) * 60 + Number(second)) * 1000;
  return new Date(wallClockToInstant(wall, timeZone));
}

/** All-day events keep the date as written and are stored at UTC midnight. */
function parseAllDay(value: string) {
  const written = /^\d{4}-\d{2}-\d{2}/.exec(value.trim())?.[0];
  if (written) {
    return parseUtcDateKey(written) ?? new Date(Number.NaN);
  }
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? parsed : new Date(parsed.toISOString().slice(0, 10));
}

function parseEventInput(input: CalendarEventInput) {
  const title = input.title.trim();
  if (!title) {
    throw new ValidationError("Title is required");
  }
  if (!isCalendarDestination(input.destination)) {
    throw new ValidationError("Choose My calendar or Family calendar");
  }
  const givenZone = input.timeZone?.trim() || undefined;
  if (givenZone && !isIanaTimeZone(givenZone)) {
    throw new ValidationError("Choose a valid time zone");
  }
  const allDay = Boolean(input.allDay);
  const read = (value: string) => (allDay ? parseAllDay(value) : parseInstant(value, givenZone));
  const startsAt = read(input.startsAt);
  let endsAt = read(input.endsAt);
  if (allDay && endsAt.getTime() === startsAt.getTime()) {
    endsAt = new Date(startsAt.getTime() + 86_400_000);
  }
  if (Number.isNaN(startsAt.getTime()) || Number.isNaN(endsAt.getTime()) || endsAt <= startsAt) {
    throw new ValidationError("Event end must be after the start");
  }
  return {
    title,
    description: input.description?.trim() ?? "",
    location: input.location?.trim() ?? "",
    startsAt: startsAt.toISOString(),
    endsAt: endsAt.toISOString(),
    allDay,
    timeZone: givenZone ?? "UTC",
    destination: input.destination,
  };
}
