import { getPrisma } from "@/server/db/client";
import { asString } from "@/server/db/map";
import { createId, withScope, type ScopedClient } from "@/server/db/scoped";

export type PushSubscriptionRecord = {
  id: string;
  personId: string;
  userId: string;
  sessionId: string;
  endpoint: string;
  p256dh: string;
  auth: string;
};

const MAX_DEVICES_PER_USER = 10;

const scoped = <T>(run: (db: ScopedClient) => Promise<T>) => withScope({ type: "push" }, run);

function mapSubscription(row: Record<string, unknown>): PushSubscriptionRecord {
  return {
    id: asString(row.id),
    personId: asString(row.personId),
    userId: asString(row.userId),
    sessionId: asString(row.sessionId),
    endpoint: asString(row.endpoint),
    p256dh: asString(row.p256dh),
    auth: asString(row.auth),
  };
}

/** Auth.js owns the sessions table, so it is read the same way the auth adapter reads it. */
export async function findActiveSessionId(sessionToken: string, userId: string): Promise<string | null> {
  const session = await getPrisma().session.findFirst({
    where: { sessionToken, userId, expires: { gt: new Date() } },
    select: { id: true },
  });
  return session?.id ?? null;
}

export async function savePushSubscription(input: Omit<PushSubscriptionRecord, "id">): Promise<void> {
  await scoped(async (db) => {
    const existing = await db.pushSubscription.findFirst({ where: { endpoint: input.endpoint } });
    if (existing) {
      await db.pushSubscription.updateMany({
        where: { endpoint: input.endpoint },
        data: { ...input, updatedAt: new Date() },
      });
      return;
    }
    const others = await db.pushSubscription.findMany({
      where: { userId: input.userId },
      orderBy: { updatedAt: "desc" },
      select: { id: true },
    });
    const stale = others.slice(MAX_DEVICES_PER_USER - 1).map((row) => asString(row.id));
    if (stale.length > 0) {
      await db.pushSubscription.deleteMany({ where: { id: { in: stale } } });
    }
    await db.pushSubscription.create({ data: { id: createId("push"), ...input, updatedAt: new Date() } });
  });
}

export async function findSessionPushSubscription(
  sessionId: string,
  endpoint: string,
): Promise<PushSubscriptionRecord | null> {
  const row = await scoped((db) => db.pushSubscription.findFirst({ where: { sessionId, endpoint } }));
  return row ? mapSubscription(row) : null;
}

export async function deleteUserPushSubscription(userId: string, endpoint: string): Promise<void> {
  await scoped((db) => db.pushSubscription.deleteMany({ where: { userId, endpoint } }));
}

export async function deletePushSubscription(id: string): Promise<void> {
  await scoped((db) => db.pushSubscription.deleteMany({ where: { id } }));
}

/** Subscriptions for these people whose sign-in session is still active. */
export async function listActivePushSubscriptions(personIds: string[]): Promise<PushSubscriptionRecord[]> {
  if (personIds.length === 0) {
    return [];
  }
  const rows = await scoped((db) => db.pushSubscription.findMany({ where: { personId: { in: personIds } } }));
  if (rows.length === 0) {
    return [];
  }
  const subscriptions = rows.map(mapSubscription);
  const sessions = await getPrisma().session.findMany({
    where: { id: { in: [...new Set(subscriptions.map((item) => item.sessionId))] }, expires: { gt: new Date() } },
    select: { id: true, userId: true },
  });
  const owners = new Map(sessions.map((session) => [session.id, session.userId]));
  return subscriptions.filter((item) => owners.get(item.sessionId) === item.userId);
}
