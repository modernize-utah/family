import { asString, asStringOrNull } from "@/server/db/map";
import { createId, withScope, type ScopedClient } from "@/server/db/scoped";
import type { OAuthClient, OAuthCode, OAuthGrant, OAuthStore } from "@/server/oauth/server";

type Row = Record<string, unknown>;
const scoped = <T>(run: (db: ScopedClient) => Promise<T>) => withScope({ type: "mcp-oauth" }, run);
const count = (result: unknown) => (result as { count: number }).count;

const mapClient = (row: Row): OAuthClient => ({
  id: asString(row.id),
  name: asString(row.name),
  redirectUris: Array.isArray(row.redirectUris) ? (row.redirectUris as string[]) : [],
});

const mapGrant = (row: Row): OAuthGrant => ({
  id: asString(row.id),
  clientId: asString(row.clientId),
  userId: asString(row.userId),
  resource: asString(row.resource),
  scope: asString(row.scope),
  refreshHash: asString(row.refreshHash),
  previousRefreshHash: asStringOrNull(row.previousRefreshHash),
  expiresAt: row.expiresAt as Date,
  revokedAt: (row.revokedAt as Date | null) ?? null,
  createdAt: row.createdAt as Date,
});

async function oneGrant(where: object) {
  const row = await scoped((db) => db.mcpOAuthGrant.findFirst({ where }));
  return row ? mapGrant(row) : null;
}

export const oauthStore: OAuthStore = {
  createClient: (client) =>
    scoped(async (db) => mapClient(await db.mcpOAuthClient.create({ data: { id: createId("mcpc"), ...client } }))),
  countClientsSince: (since) =>
    scoped(async (db) => (await db.mcpOAuthClient.findMany({ where: { createdAt: { gte: since } }, select: { id: true } })).length),
  findClient: (id) =>
    scoped(async (db) => {
      const row = id ? await db.mcpOAuthClient.findFirst({ where: { id } }) : null;
      return row ? mapClient(row) : null;
    }),
  saveCode: (code) =>
    scoped(async (db) => {
      await db.mcpOAuthCode.deleteMany({ where: { expiresAt: { lt: new Date() } } });
      await db.mcpOAuthCode.create({ data: { id: createId("mcpk"), ...code } });
    }),
  takeCode: (hash) =>
    scoped(async (db) => {
      const row = await db.mcpOAuthCode.findFirst({ where: { hash } });
      if (!row || count(await db.mcpOAuthCode.deleteMany({ where: { hash } })) !== 1) {
        return null;
      }
      return row as unknown as OAuthCode;
    }),
  createGrant: (grant) =>
    scoped(async (db) => mapGrant(await db.mcpOAuthGrant.create({ data: { id: createId("mcpg"), ...grant } }))),
  findGrant: (id) => oneGrant({ id }),
  findGrantByRefresh: (hash) => oneGrant({ OR: [{ refreshHash: hash }, { previousRefreshHash: hash }] }),
  rotateGrant: (id, from, to, expiresAt) =>
    scoped(
      async (db) =>
        count(
          await db.mcpOAuthGrant.updateMany({
            where: { id, refreshHash: from, revokedAt: null },
            data: { refreshHash: to, previousRefreshHash: from, expiresAt },
          }),
        ) === 1,
    ),
  revokeGrant: (id, userId) =>
    scoped(
      async (db) =>
        count(
          await db.mcpOAuthGrant.updateMany({
            where: { id, revokedAt: null, ...(userId ? { userId } : {}) },
            data: { revokedAt: new Date() },
          }),
        ) === 1,
    ),
  listGrants: (userId) =>
    scoped(async (db) => {
      const grants = (
        await db.mcpOAuthGrant.findMany({ where: { userId, revokedAt: null }, orderBy: { createdAt: "desc" } })
      ).map(mapGrant);
      const clients = await db.mcpOAuthClient.findMany({ where: { id: { in: grants.map((g) => g.clientId) } } });
      const names = new Map(clients.map((client) => [asString(client.id), asString(client.name)]));
      return grants.map((grant) => ({ ...grant, clientName: names.get(grant.clientId) ?? "Agent" }));
    }),
};
