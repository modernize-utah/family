import { profileColorOrNull } from "@/lib/person-avatar";
import { householdName } from "@/lib/person-name";
import type { Actor } from "@/server/auth/actor";
import { isAppAdminEmail } from "@/server/app-admin";
import { decryptSecret, encryptSecret } from "@/server/privacy/crypto";
import { findFamilyForUser, getDefaultFamilyForUser, getMembershipForUser, listFamilyMembers } from "@/server/db/family-records";
import {
  currentCanvasPerson,
  deleteCanvasConnectionForPerson,
  deleteCanvasFeedForPerson,
  deleteCanvasHost,
  deleteMissingCanvasEvents,
  deleteMissingPlannerItems,
  findUserEmail,
  getCanvasConnectionForPerson,
  getCanvasFeedForPerson,
  getCanvasHostByHost,
  getCanvasHostById,
  listCanvasConnectionsForFamily,
  listCanvasConnectionsForJob,
  listCanvasEventsForFamily,
  listCanvasFeedsForFamily,
  listCanvasFeedsForJob,
  listCanvasHosts,
  listPlannerItemsForFamily,
  personDisplayName,
  updateCanvasConnectionTokens,
  updateCanvasFeedSync,
  upsertCanvasConnectionForPerson,
  upsertCanvasEvent,
  upsertCanvasFeedForPerson,
  upsertCanvasHost,
  upsertPlannerItem,
  visibleHost,
} from "@/server/db/canvas-records";
import {
  AUTH_METHOD_OAUTH,
  AUTH_METHOD_TOKEN,
  CANVAS_SCOPES,
  CANVAS_TOKEN_TTL_MS,
  CONNECTION_CONNECTED,
  CONNECTION_NEEDS_RECONNECT,
} from "@/server/canvas/constants";
import {
  CanvasAuthError,
  exchangeCanvasCode,
  fetchCanvasFeed,
  fetchCanvasSelf,
  listCanvasCourses,
  listCanvasPlannerItems,
  refreshCanvasToken,
  revokeCanvasToken,
} from "@/server/canvas/client";
import { assertPublicCanvasHost, normalizeCanvasHost, parseCanvasFeedUrl } from "@/server/canvas/host";
import { icsEventLooksLikeAssignment, parseIcsEvents } from "@/server/canvas/ics";
import {
  canvasAuthorizeUrl,
  canvasOAuthCookie,
  createCanvasOAuthState,
  signCanvasOAuthCookie,
} from "@/server/canvas/oauth";
import { persistablePlannerItem } from "@/server/canvas/planner-map";
import type {
  CanvasCalendarFeed,
  CanvasConnection,
  CanvasIntegrationStatus,
  CanvasOAuthState,
  SchoolItemsResponse,
  VisibleCanvasHost,
  VisibleSchoolItem,
} from "@/server/canvas/types";
import type { VisibleCalendarEvent } from "@/server/calendar/types";
import { CHILD_KINSHIPS, PARENT_KINSHIPS, canEditFamily } from "@/server/family/constants";
import { ForbiddenError, NotFoundError, ValidationError } from "@/server/tenancy/errors";

export type CanvasService = ReturnType<typeof createCanvasService>;

type CanvasScope = { type: "family"; familyId: string; userId: string } | { type: "canvas-job" };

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
  const person = await currentCanvasPerson(userId);
  if (!person) {
    throw new ForbiddenError("A family member is required");
  }
  return { userId, family, membership, personId: person.id };
}

async function requireAppAdmin(actor: Actor) {
  requireSession(actor);
  const signedInUserId = actor.signedInUserId ?? actor.userId;
  if (!signedInUserId) {
    throw new ForbiddenError("A signed-in user is required");
  }
  const email = await findUserEmail(signedInUserId);
  if (!isAppAdminEmail(email)) {
    throw new ForbiddenError("An AppAdmin is required");
  }
  return signedInUserId;
}

function tokenExpirySoon(expiresAt: string | null): boolean {
  if (!expiresAt) {
    return false;
  }
  return new Date(expiresAt).getTime() <= Date.now() + 30_000;
}

function isoDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function parentedChildIds(
  viewer: { personId: string; kinship: string; accessRole: string },
  members: Array<{ personId: string; kinship: string }>,
): Set<string> {
  const ids = new Set<string>();
  if (!PARENT_KINSHIPS.has(viewer.kinship) || !canEditFamily(viewer.accessRole)) {
    return ids;
  }
  for (const member of members) {
    if (member.personId !== viewer.personId && CHILD_KINSHIPS.has(member.kinship)) {
      ids.add(member.personId);
    }
  }
  return ids;
}

async function visiblePersonIds(userId: string, familyId: string, personId: string, membership: { kinship: string; accessRole: string }) {
  const members = await listFamilyMembers(userId, familyId);
  const children = parentedChildIds({ personId, kinship: membership.kinship, accessRole: membership.accessRole }, members);
  return { members, visible: new Set([personId, ...children]) };
}

async function accessTokenForConnection(connection: CanvasConnection, scope: CanvasScope): Promise<string> {
  if (connection.status === CONNECTION_NEEDS_RECONNECT) {
    throw new ForbiddenError("Canvas needs to be reconnected");
  }
  const access = decryptSecret(connection.accessTokenCipher);
  if (!tokenExpirySoon(connection.expiresAt)) {
    return access;
  }
  if (connection.authMethod === AUTH_METHOD_TOKEN || !connection.refreshTokenCipher || !connection.hostId) {
    await updateCanvasConnectionTokens(
      connection.id,
      {
        accessTokenCipher: connection.accessTokenCipher,
        refreshTokenCipher: connection.refreshTokenCipher,
        expiresAt: connection.expiresAt ? new Date(connection.expiresAt) : null,
        status: CONNECTION_NEEDS_RECONNECT,
      },
      scope,
    );
    throw new ForbiddenError("Canvas needs to be reconnected");
  }
  const host = await getCanvasHostById(connection.hostId);
  if (!host) {
    throw new ForbiddenError("Canvas needs to be reconnected");
  }
  try {
    const refreshed = await refreshCanvasToken({
      host: connection.host,
      clientId: host.clientId,
      clientSecret: decryptSecret(host.clientSecretCipher),
      refreshToken: decryptSecret(connection.refreshTokenCipher),
    });
    await updateCanvasConnectionTokens(
      connection.id,
      {
        accessTokenCipher: encryptSecret(refreshed.accessToken),
        refreshTokenCipher: connection.refreshTokenCipher,
        expiresAt: refreshed.expiresAt,
        status: CONNECTION_CONNECTED,
      },
      scope,
    );
    return refreshed.accessToken;
  } catch {
    await updateCanvasConnectionTokens(
      connection.id,
      {
        accessTokenCipher: connection.accessTokenCipher,
        refreshTokenCipher: connection.refreshTokenCipher,
        expiresAt: connection.expiresAt ? new Date(connection.expiresAt) : null,
        status: CONNECTION_NEEDS_RECONNECT,
      },
      scope,
    );
    throw new ForbiddenError("Canvas needs to be reconnected");
  }
}

async function syncPlanner(connection: CanvasConnection, scope: CanvasScope) {
  if (connection.status === CONNECTION_NEEDS_RECONNECT) {
    return;
  }
  try {
    const accessToken = await accessTokenForConnection(connection, scope);
    const courses = await listCanvasCourses(connection.host, accessToken);
    const courseNames = new Map(courses.map((course) => [course.id, course.name]));
    const start = new Date();
    start.setDate(start.getDate() - 14);
    const end = new Date();
    end.setDate(end.getDate() + 21);
    const remote = await listCanvasPlannerItems(connection.host, accessToken, isoDate(start), isoDate(end));
    const keep: string[] = [];
    for (const item of remote) {
      const mapped = persistablePlannerItem(item, courseNames);
      if (!mapped) {
        continue;
      }
      keep.push(mapped.canvasItemKey);
      await upsertPlannerItem(scope, {
        familyId: connection.familyId,
        connectionId: connection.id,
        personId: connection.personId,
        ...mapped,
      });
    }
    await deleteMissingPlannerItems(scope, connection.id, keep);
  } catch (error) {
    if (error instanceof CanvasAuthError) {
      await updateCanvasConnectionTokens(
        connection.id,
        {
          accessTokenCipher: connection.accessTokenCipher,
          refreshTokenCipher: connection.refreshTokenCipher,
          expiresAt: connection.expiresAt ? new Date(connection.expiresAt) : null,
          status: CONNECTION_NEEDS_RECONNECT,
        },
        scope,
      );
      return;
    }
    throw error;
  }
}

async function syncFeed(feed: CanvasCalendarFeed, scope: CanvasScope) {
  try {
    await assertPublicCanvasHost(feed.host);
    const raw = await fetchCanvasFeed(decryptSecret(feed.feedUrlCipher), feed.host);
    const events = parseIcsEvents(raw);
    const keep: string[] = [];
    for (const event of events) {
      keep.push(event.uid);
      await upsertCanvasEvent(scope, {
        familyId: feed.familyId,
        feedId: feed.id,
        personId: feed.personId,
        uid: event.uid,
        title: event.title,
        description: event.description,
        location: event.location,
        startsAt: event.startsAt.toISOString(),
        endsAt: event.endsAt.toISOString(),
        allDay: event.allDay,
        htmlUrl: event.htmlUrl,
      });
    }
    await deleteMissingCanvasEvents(scope, feed.id, keep);
    await updateCanvasFeedSync(feed.id, { status: CONNECTION_CONNECTED, lastSyncedAt: new Date() }, scope);
  } catch {
    await updateCanvasFeedSync(feed.id, { status: CONNECTION_NEEDS_RECONNECT, lastSyncedAt: feed.lastSyncedAt ? new Date(feed.lastSyncedAt) : null }, scope);
  }
}

export function createCanvasService() {
  return {
    async status(actor: Actor): Promise<CanvasIntegrationStatus> {
      const { userId, family, personId } = await requireMember(actor);
      const connection = await getCanvasConnectionForPerson(userId, family.id, personId);
      const feed = await getCanvasFeedForPerson(userId, family.id, personId);
      return {
        connected: Boolean(connection),
        status: connection?.status ?? null,
        host: connection?.host ?? feed?.host ?? null,
        canvasUserName: connection?.canvasUserName || null,
        authMethod: connection?.authMethod ?? null,
        expiresAt: connection?.expiresAt ?? null,
        calendarConnected: Boolean(feed),
        calendarHost: feed?.host ?? null,
        calendarStatus: feed?.status ?? null,
        canConnect: actor.method === "session",
      };
    },

    async startConnect(actor: Actor, canvasUrl: string) {
      requireSession(actor);
      const { userId, family, personId } = await requireMember(actor);
      const host = normalizeCanvasHost(canvasUrl);
      await assertPublicCanvasHost(host);
      const registered = await getCanvasHostByHost(host);
      if (!registered || !registered.enabled) {
        return { mode: "token" as const, host };
      }
      const state = createCanvasOAuthState();
      const cookie = signCanvasOAuthCookie({
        state,
        userId,
        personId,
        familyId: family.id,
        host,
        hostId: registered.id,
        exp: Math.floor(Date.now() / 1000) + 600,
      });
      return {
        mode: "oauth" as const,
        host,
        url: canvasAuthorizeUrl({ host, clientId: registered.clientId, state }),
        cookie: canvasOAuthCookie(cookie),
      };
    },

    async finishConnect(input: { code: string; state: string; cookieState: CanvasOAuthState }) {
      if (input.cookieState.state !== input.state) {
        throw new ValidationError("Canvas sign-in state did not match");
      }
      const host = await getCanvasHostById(input.cookieState.hostId);
      if (!host || !host.enabled || host.host !== input.cookieState.host) {
        throw new ValidationError("That Canvas school is not available");
      }
      await assertPublicCanvasHost(host.host);
      const tokens = await exchangeCanvasCode({
        host: host.host,
        clientId: host.clientId,
        clientSecret: decryptSecret(host.clientSecretCipher),
        code: input.code,
      });
      const profile = tokens.user ?? (await fetchCanvasSelf(host.host, tokens.accessToken));
      const connection = await upsertCanvasConnectionForPerson(input.cookieState.userId, input.cookieState.familyId, {
        personId: input.cookieState.personId,
        hostId: host.id,
        host: host.host,
        authMethod: AUTH_METHOD_OAUTH,
        canvasUserId: profile.id,
        canvasUserName: profile.name,
        accessTokenCipher: encryptSecret(tokens.accessToken),
        refreshTokenCipher: encryptSecret(tokens.refreshToken),
        expiresAt: tokens.expiresAt,
        scopes: CANVAS_SCOPES.join(" "),
        status: CONNECTION_CONNECTED,
      });
      if (connection) {
        await syncPlanner(connection, {
          type: "family",
          familyId: input.cookieState.familyId,
          userId: input.cookieState.userId,
        });
      }
    },

    async connectToken(actor: Actor, canvasUrl: string, accessToken: string) {
      requireSession(actor);
      const { userId, family, personId } = await requireMember(actor);
      const host = normalizeCanvasHost(canvasUrl);
      await assertPublicCanvasHost(host);
      const registered = await getCanvasHostByHost(host);
      if (registered?.enabled) {
        throw new ValidationError("This school uses Canvas sign-in. Connect with OAuth instead.");
      }
      const token = accessToken.trim();
      if (!token) {
        throw new ValidationError("Paste a Canvas access token");
      }
      const profile = await fetchCanvasSelf(host, token);
      const connection = await upsertCanvasConnectionForPerson(userId, family.id, {
        personId,
        hostId: registered?.id ?? null,
        host,
        authMethod: AUTH_METHOD_TOKEN,
        canvasUserId: profile.id,
        canvasUserName: profile.name,
        accessTokenCipher: encryptSecret(token),
        refreshTokenCipher: null,
        expiresAt: new Date(Date.now() + CANVAS_TOKEN_TTL_MS),
        scopes: "",
        status: CONNECTION_CONNECTED,
      });
      if (connection) {
        await syncPlanner(connection, { type: "family", familyId: family.id, userId });
      }
      return this.status(actor);
    },

    async disconnect(actor: Actor) {
      requireSession(actor);
      const { userId, family, personId } = await requireMember(actor);
      const connection = await getCanvasConnectionForPerson(userId, family.id, personId);
      if (connection) {
        await revokeCanvasToken(connection.host, decryptSecret(connection.accessTokenCipher));
        await deleteCanvasConnectionForPerson(userId, family.id, personId);
      }
      return this.status(actor);
    },

    async connectCalendar(actor: Actor, feedUrl: string) {
      requireSession(actor);
      const { userId, family, personId } = await requireMember(actor);
      const connection = await getCanvasConnectionForPerson(userId, family.id, personId);
      const parsed = parseCanvasFeedUrl(feedUrl, connection?.host);
      await assertPublicCanvasHost(parsed.host);
      const feed = await upsertCanvasFeedForPerson(userId, family.id, {
        personId,
        host: parsed.host,
        feedUrlCipher: encryptSecret(parsed.url),
        status: CONNECTION_CONNECTED,
      });
      if (feed) {
        await syncFeed(feed, { type: "family", familyId: family.id, userId });
      }
      return this.status(actor);
    },

    async disconnectCalendar(actor: Actor) {
      requireSession(actor);
      const { userId, family, personId } = await requireMember(actor);
      await deleteCanvasFeedForPerson(userId, family.id, personId);
      return this.status(actor);
    },

    async listSchoolItems(actor: Actor, familyIdOrSlug: string): Promise<SchoolItemsResponse> {
      const { userId, family, membership, personId } = await requireMember(actor, familyIdOrSlug);
      await this.syncFamilyForUser(userId, family.id).catch(() => undefined);
      const { members, visible } = await visiblePersonIds(userId, family.id, personId, membership);
      const connections = await listCanvasConnectionsForFamily(userId, family.id);
      const feeds = await listCanvasFeedsForFamily(userId, family.id);
      const plannerItems = await listPlannerItemsForFamily(userId, family.id);
      const calendarEvents = await listCanvasEventsForFamily(userId, family.id);
      const people = [];
      for (const id of visible) {
        const member = members.find((item) => item.personId === id);
        people.push({
          personId: id,
          name: householdName(member?.person, "") || (await personDisplayName(userId, family.id, id)),
          connected: connections.some((item) => item.personId === id) || feeds.some((item) => item.personId === id),
        });
      }
      people.sort((left, right) => {
        if (left.personId === personId) return -1;
        if (right.personId === personId) return 1;
        return left.name.localeCompare(right.name);
      });

      const items: VisibleSchoolItem[] = [];
      const peopleWithPlanner = new Set(plannerItems.map((item) => item.personId));
      for (const item of plannerItems) {
        if (!visible.has(item.personId)) {
          continue;
        }
        items.push({
          id: item.id,
          personId: item.personId,
          ownerName: people.find((person) => person.personId === item.personId)?.name ?? "Family member",
          title: item.title,
          courseName: item.courseName,
          plannableType: item.plannableType,
          dueAt: item.dueAt,
          htmlUrl: item.htmlUrl,
          submitted: item.submitted,
          missing: item.missing,
          late: item.late,
          complete: item.complete,
          source: "planner",
        });
      }
      for (const event of calendarEvents) {
        if (!visible.has(event.personId) || peopleWithPlanner.has(event.personId)) {
          continue;
        }
        if (
          !icsEventLooksLikeAssignment({
            uid: event.uid,
            title: event.title,
            description: event.description,
            location: event.location,
            startsAt: new Date(event.startsAt),
            endsAt: new Date(event.endsAt),
            allDay: event.allDay,
            htmlUrl: event.htmlUrl,
          })
        ) {
          continue;
        }
        items.push({
          id: event.id,
          personId: event.personId,
          ownerName: people.find((person) => person.personId === event.personId)?.name ?? "Family member",
          title: event.title,
          courseName: "",
          plannableType: "assignment",
          dueAt: event.startsAt,
          htmlUrl: event.htmlUrl,
          submitted: false,
          missing: new Date(event.startsAt).getTime() < Date.now(),
          late: false,
          complete: false,
          source: "calendar",
        });
      }
      items.sort((left, right) => (left.dueAt ?? "").localeCompare(right.dueAt ?? ""));
      return { people, items };
    },

    async listVisibleCalendarEvents(actor: Actor, familyIdOrSlug: string): Promise<VisibleCalendarEvent[]> {
      const { userId, family, membership, personId } = await requireMember(actor, familyIdOrSlug);
      await this.syncFamilyForUser(userId, family.id).catch(() => undefined);
      const { members, visible } = await visiblePersonIds(userId, family.id, personId, membership);
      const feeds = await listCanvasFeedsForFamily(userId, family.id);
      const feedPeople = new Set(feeds.map((feed) => feed.personId));
      const events = await listCanvasEventsForFamily(userId, family.id);
      const plannerItems = await listPlannerItemsForFamily(userId, family.id);
      const visibleEvents: VisibleCalendarEvent[] = [];

      for (const event of events) {
        if (!visible.has(event.personId)) {
          continue;
        }
        const ownerName = await personDisplayName(userId, family.id, event.personId);
        visibleEvents.push({
          id: event.id,
          familyId: event.familyId,
          sourceId: event.feedId,
          title: event.title || "Canvas event",
          description: event.description,
          location: event.location,
          startsAt: event.startsAt,
          endsAt: event.endsAt,
          allDay: event.allDay,
          timeZone: "UTC",
          visibility: "default",
          status: "confirmed",
          destination: "personal",
          sourceLabel: `Canvas · ${ownerName}`,
          ownerPersonId: event.personId,
          busyOnly: false,
          canEdit: false,
        });
      }

      for (const item of plannerItems) {
        if (!visible.has(item.personId) || feedPeople.has(item.personId) || !item.dueAt) {
          continue;
        }
        const ownerName = await personDisplayName(userId, family.id, item.personId);
        const startsAt = item.dueAt;
        visibleEvents.push({
          id: item.id,
          familyId: item.familyId,
          sourceId: item.connectionId,
          title: item.title || "Canvas item",
          description: item.courseName,
          location: "",
          startsAt,
          endsAt: startsAt,
          allDay: false,
          timeZone: "UTC",
          visibility: "default",
          status: "confirmed",
          destination: "personal",
          sourceLabel: `Canvas · ${ownerName}`,
          ownerPersonId: item.personId,
          busyOnly: false,
          canEdit: false,
        });
      }

      const colors = new Map(members.map((member) => [member.personId, profileColorOrNull(member.person.profileColor)]));
      return visibleEvents.map((event) => ({ ...event, profileColor: colors.get(event.ownerPersonId) ?? null }));
    },

    async syncNow(actor: Actor, familyIdOrSlug?: string) {
      const { userId, family } = await requireMember(actor, familyIdOrSlug);
      await this.syncFamilyForUser(userId, family.id);
      return { synced: true };
    },

    async syncFamilyForUser(userId: string, familyId: string) {
      const connections = await listCanvasConnectionsForFamily(userId, familyId);
      const feeds = await listCanvasFeedsForFamily(userId, familyId);
      for (const connection of connections) {
        const scope: CanvasScope =
          connection.personId === (await currentCanvasPerson(userId))?.id
            ? { type: "family", familyId, userId }
            : { type: "canvas-job" };
        await syncPlanner(connection, scope).catch(() => undefined);
      }
      for (const feed of feeds) {
        const scope: CanvasScope =
          feed.personId === (await currentCanvasPerson(userId))?.id
            ? { type: "family", familyId, userId }
            : { type: "canvas-job" };
        await syncFeed(feed, scope);
      }
    },

    async syncAll() {
      const connections = await listCanvasConnectionsForJob();
      const feeds = await listCanvasFeedsForJob();
      let synced = 0;
      for (const connection of connections) {
        await syncPlanner(connection, { type: "canvas-job" }).catch(() => undefined);
        synced += 1;
      }
      for (const feed of feeds) {
        await syncFeed(feed, { type: "canvas-job" });
        synced += 1;
      }
      return { synced, connections: connections.length, feeds: feeds.length };
    },

    async listHosts(actor: Actor): Promise<VisibleCanvasHost[]> {
      const userId = await requireAppAdmin(actor);
      const hosts = await listCanvasHosts(userId);
      return hosts.map(visibleHost);
    },

    async saveHost(
      actor: Actor,
      input: { id?: string; canvasUrl: string; displayName?: string; clientId: string; clientSecret?: string; enabled?: boolean },
    ) {
      const userId = await requireAppAdmin(actor);
      const host = normalizeCanvasHost(input.canvasUrl);
      await assertPublicCanvasHost(host);
      if (!input.clientId.trim()) {
        throw new ValidationError("Enter the Canvas developer key client ID");
      }
      const saved = await upsertCanvasHost(userId, {
        id: input.id,
        host,
        displayName: input.displayName?.trim() || host,
        clientId: input.clientId.trim(),
        clientSecretCipher: input.clientSecret?.trim() ? encryptSecret(input.clientSecret.trim()) : undefined,
        enabled: input.enabled ?? true,
      });
      return visibleHost(saved);
    },

    async removeHost(actor: Actor, id: string) {
      const userId = await requireAppAdmin(actor);
      await deleteCanvasHost(userId, id);
      return { deleted: true };
    },

    async isAppAdmin(actor: Actor): Promise<boolean> {
      const signedInUserId = actor.signedInUserId ?? actor.userId;
      if (!signedInUserId) {
        return false;
      }
      return isAppAdminEmail(await findUserEmail(signedInUserId));
    },
  };
}
