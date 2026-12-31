import { randomUUID } from "node:crypto";
import { getPrisma } from "@/server/db/client";
import { asString, asStringOrNull } from "@/server/db/map";
import { createId, withScope, type ScopedClient } from "@/server/db/scoped";
import type { MobileAuthCode, MobileAuthStore, MobileSession } from "@/server/mobile/server";

type Row = Record<string, unknown>;
const scoped = <T>(run: (db: ScopedClient) => Promise<T>) => withScope({ type: "mobile-auth" }, run);
const count = (result: unknown) => (result as { count: number }).count;

const mapSession = (row: Row): MobileSession => ({
  id: asString(row.id),
  clientId: asString(row.clientId),
  userId: asString(row.userId),
  refreshHash: asString(row.refreshHash),
  previousRefreshHash: asStringOrNull(row.previousRefreshHash),
  rotatedAt: (row.rotatedAt as Date | null) ?? null,
  expiresAt: row.expiresAt as Date,
});

async function oneSession(where: object) {
  const row = await scoped((db) => db.mobileSession.findFirst({ where }));
  return row ? mapSession(row) : null;
}

export const mobileAuthStore: MobileAuthStore = {
  saveCode: (code) =>
    scoped(async (db) => {
      await db.mobileAuthCode.deleteMany({ where: { expiresAt: { lt: new Date() } } });
      await db.mobileAuthCode.create({ data: { id: createId("mobc"), ...code } });
    }),
  takeCode: (hash) =>
    scoped(async (db) => {
      const row = await db.mobileAuthCode.findFirst({ where: { hash } });
      if (!row || count(await db.mobileAuthCode.deleteMany({ where: { hash } })) !== 1) {
        return null;
      }
      return row as unknown as MobileAuthCode;
    }),
  createSession: (session) =>
    scoped(async (db) => {
      await db.mobileSession.deleteMany({ where: { userId: session.userId, expiresAt: { lt: new Date() } } });
      return mapSession(await db.mobileSession.create({ data: { id: createId("mobs"), ...session } }));
    }),
  findSession: (id) => oneSession({ id }),
  findSessionByRefresh: (hash) => oneSession({ OR: [{ refreshHash: hash }, { previousRefreshHash: hash }] }),
  rotateSession: (id, from, to, rotatedAt, expiresAt) =>
    scoped(
      async (db) =>
        count(
          await db.mobileSession.updateMany({
            where: { id, refreshHash: from },
            data: { refreshHash: to, previousRefreshHash: from, rotatedAt, expiresAt },
          }),
        ) === 1,
    ),
  deleteSession: (id) =>
    scoped(async (db) => {
      await db.mobileSession.deleteMany({ where: { id } });
    }),
};

/** Maps each still-active mobile session to its user. */
export async function activeMobileSessionOwners(ids: string[]): Promise<Map<string, string>> {
  if (ids.length === 0) {
    return new Map();
  }
  const rows = await scoped((db) =>
    db.mobileSession.findMany({ where: { id: { in: ids }, expiresAt: { gt: new Date() } }, select: { id: true, userId: true } }),
  );
  return new Map(rows.map((row) => [asString(row.id), asString(row.userId)]));
}

export const WEB_SESSION_SECONDS = 30 * 24 * 60 * 60;

/** Creates the same kind of database session Auth.js creates after sign-in. */
export async function createWebSession(userId: string, replacing: string | null): Promise<string> {
  const prisma = getPrisma();
  if (replacing) {
    await prisma.session.deleteMany({ where: { sessionToken: replacing } });
  }
  const sessionToken = randomUUID();
  await prisma.session.create({
    data: { sessionToken, userId, expires: new Date(Date.now() + WEB_SESSION_SECONDS * 1000) },
  });
  return sessionToken;
}
