import { isAiProvider, type AgentConversationSummary, type AiModel, type AiProvider, type AiProviderModel } from "@/lib/ai";
import type { StoredProviderModel } from "@/server/ai/provider-models";
import { asBoolean, asIso, asString, asStringOrNull, isUniqueConflict } from "@/server/db/map";
import { createId, withScope, type ScopedClient } from "@/server/db/scoped";
import { ConflictError } from "@/server/tenancy/errors";

type Row = Record<string, unknown>;

/** The acting person is passed explicitly so background writes keep the same scope. */
export type PersonScope = { userId: string; personId: string };

function asPerson<T>(scope: PersonScope, run: (db: ScopedClient) => Promise<T>) {
  return withScope({ type: "user", userId: scope.userId, personId: scope.personId }, run);
}

const num = (value: unknown) => (typeof value === "number" ? value : 0);
const numOrNull = (value: unknown) => (typeof value === "number" ? value : null);
const count = (result: unknown) => num((result as { count?: unknown } | null)?.count);

function mapModel(row: Row): AiModel {
  const provider = asString(row.provider);
  return {
    id: asString(row.id),
    provider: isAiProvider(provider) ? provider : "openai",
    modelId: asString(row.modelId),
    displayName: asString(row.displayName),
    description: asString(row.description),
    contextWindow: num(row.contextWindow),
    maxOutputTokens: num(row.maxOutputTokens),
    enabled: isAiProvider(provider) && asBoolean(row.enabled),
    isDefault: asBoolean(row.isDefault),
    childAllowed: asBoolean(row.childAllowed),
    sortOrder: num(row.sortOrder),
    inputRate: num(row.inputRate),
    outputRate: num(row.outputRate),
    cacheReadRate: numOrNull(row.cacheReadRate),
    cacheWriteRate: numOrNull(row.cacheWriteRate),
    ratesSource: asString(row.ratesSource),
    ratesUpdatedAt: asIso(row.ratesUpdatedAt),
  };
}

export type AiModelData = Omit<AiModel, "id" | "ratesUpdatedAt"> & { ratesUpdatedAt: Date | null };

const MODEL_ORDER = [{ sortOrder: "asc" }, { displayName: "asc" }];

export async function listAiModels(): Promise<AiModel[]> {
  return withScope({ type: "ai-job" }, async (db) =>
    (await db.aiModel.findMany({ orderBy: MODEL_ORDER })).map(mapModel),
  );
}

export async function updateAiModelRates(id: string, data: Partial<AiModelData>) {
  await withScope({ type: "ai-job" }, (db) => db.aiModel.updateMany({ where: { id }, data }));
}

export async function replaceAiProviderModels(provider: AiProvider, models: StoredProviderModel[]) {
  await withScope({ type: "ai-job" }, async (db) => {
    // Overlapping syncs would otherwise collide on the same rows.
    await db.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`ai_provider_models:${provider}`}))`;
    await db.aiProviderModel.deleteMany({ where: { provider } });
    await db.aiProviderModel.createMany({ data: models });
  });
}

export async function listAiProviderModels(): Promise<AiProviderModel[]> {
  const rows = await withScope({ type: "ai-job" }, (db) =>
    db.aiProviderModel.findMany({
      orderBy: [{ provider: "asc" }, { releasedAt: { sort: "desc", nulls: "last" } }, { displayName: "asc" }],
    }),
  );
  return rows.flatMap((row) => {
    const provider = asString(row.provider);
    if (!isAiProvider(provider)) {
      return [];
    }
    return [
      {
        provider,
        modelId: asString(row.modelId),
        aliases: Array.isArray(row.aliases) ? row.aliases.map((alias) => asString(alias)) : [],
        displayName: asString(row.displayName),
        description: asString(row.description),
        contextWindow: num(row.contextWindow),
        maxOutputTokens: num(row.maxOutputTokens),
        inputRate: numOrNull(row.inputRate),
        outputRate: numOrNull(row.outputRate),
        cacheReadRate: numOrNull(row.cacheReadRate),
        cacheWriteRate: numOrNull(row.cacheWriteRate),
        ratesSource: asStringOrNull(row.ratesSource),
        releasedAt: asIso(row.releasedAt),
        retiresAt: asIso(row.retiresAt),
        syncedAt: asIso(row.syncedAt) ?? "",
      },
    ];
  });
}

async function clearOtherDefaults(db: ScopedClient, id: string, provider: string) {
  await db.aiModel.updateMany({ where: { provider, id: { not: id }, isDefault: true }, data: { isDefault: false } });
}

export async function createAiModel(adminUserId: string, data: AiModelData): Promise<AiModel> {
  try {
    return await withScope({ type: "app-admin", userId: adminUserId }, async (db) => {
      const id = createId("aim");
      const row = await db.aiModel.create({ data: { id, ...data } });
      if (data.isDefault) {
        await clearOtherDefaults(db, id, data.provider);
      }
      return mapModel(row);
    });
  } catch (error) {
    if (isUniqueConflict(error)) {
      throw new ConflictError("That model is already in the catalog");
    }
    throw error;
  }
}

export async function updateAiModel(adminUserId: string, id: string, data: Partial<AiModelData>) {
  return withScope({ type: "app-admin", userId: adminUserId }, async (db) => {
    const updated = count(await db.aiModel.updateMany({ where: { id }, data }));
    const row = updated ? await db.aiModel.findFirst({ where: { id } }) : null;
    if (!row) {
      return null;
    }
    const model = mapModel(row);
    if (data.isDefault) {
      await clearOtherDefaults(db, id, model.provider);
    }
    return model;
  });
}

export async function deleteAiModel(adminUserId: string, id: string) {
  return withScope(
    { type: "app-admin", userId: adminUserId },
    async (db) => count(await db.aiModel.deleteMany({ where: { id } })) > 0,
  );
}

export type AiUsageData = {
  provider: string;
  modelId: string;
  purpose: "chat" | "moderation";
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
  costUsd: number;
};

export async function recordAiUsage(scope: PersonScope, data: AiUsageData) {
  await asPerson(scope, (db) =>
    db.aiUsage.create({ data: { id: createId("aiu"), personId: scope.personId, ...data } }),
  );
}

export async function aiSpendSince(scope: PersonScope, since: Date): Promise<number> {
  return asPerson(scope, async (db) => {
    const rows = await db.aiUsage.findMany({
      where: { personId: scope.personId, createdAt: { gte: since } },
      select: { costUsd: true },
    });
    return rows.reduce((total, row) => total + num(row.costUsd), 0);
  });
}

export async function aiChatEnabled(scope: PersonScope, personId = scope.personId): Promise<boolean> {
  return asPerson(scope, async (db) => {
    const row = await db.aiChildSetting.findFirst({ where: { personId } });
    return row ? asBoolean(row.chatEnabled, true) : true;
  });
}

export async function setAiChatEnabled(scope: PersonScope, childId: string, chatEnabled: boolean) {
  await asPerson(scope, async (db) => {
    const data = { chatEnabled, updatedByPersonId: scope.personId };
    if (count(await db.aiChildSetting.updateMany({ where: { personId: childId }, data })) === 0) {
      await db.aiChildSetting.create({ data: { personId: childId, ...data } });
    }
  });
}

export type AiSafetyEventData = { stage: string; category: string; notified: boolean };

export async function recordAiSafetyEvent(scope: PersonScope, data: AiSafetyEventData) {
  await asPerson(scope, (db) =>
    db.aiSafetyEvent.create({ data: { id: createId("ais"), personId: scope.personId, ...data } }),
  );
}

export async function listAiSafetyEvents(
  scope: PersonScope,
  since: Date,
  personId = scope.personId,
): Promise<AiSafetyEventData[]> {
  return asPerson(scope, async (db) =>
    (await db.aiSafetyEvent.findMany({ where: { personId, createdAt: { gte: since } } })).map((row) => ({
      stage: asString(row.stage),
      category: asString(row.category),
      notified: asBoolean(row.notified),
    })),
  );
}

export type StoredAgentMessage = { id: string; role: string; parts: unknown[] };

function mapConversation(row: Row): AgentConversationSummary {
  return {
    id: asString(row.id),
    title: asString(row.title),
    modelId: asStringOrNull(row.modelId),
    updatedAt: asIso(row.updatedAt) ?? "",
  };
}

export async function listAgentConversations(scope: PersonScope) {
  return asPerson(scope, async (db) =>
    (
      await db.agentConversation.findMany({
        where: { personId: scope.personId },
        orderBy: { updatedAt: "desc" },
        take: 50,
      })
    ).map(mapConversation),
  );
}

export async function findAgentConversation(scope: PersonScope, id: string) {
  return asPerson(scope, async (db) => {
    const row = await db.agentConversation.findFirst({ where: { id, personId: scope.personId } });
    if (!row) {
      return null;
    }
    const messages = await db.agentMessage.findMany({
      where: { conversationId: id, personId: scope.personId },
      orderBy: { position: "asc" },
    });
    return {
      ...mapConversation(row),
      messages: messages.map(
        (message): StoredAgentMessage => ({
          id: asString(message.messageId),
          role: asString(message.role),
          parts: JSON.parse(asString(message.parts, "[]")) as unknown[],
        }),
      ),
    };
  });
}

export async function createAgentConversation(
  scope: PersonScope,
  data: { id: string; title: string; modelId: string },
) {
  try {
    await asPerson(scope, (db) => db.agentConversation.create({ data: { ...data, personId: scope.personId } }));
  } catch (error) {
    if (isUniqueConflict(error)) {
      throw new ConflictError("Start a new chat and try again");
    }
    throw error;
  }
}

/** Claims a conversation for one turn so an approval cannot run twice. */
export async function claimAgentConversation(scope: PersonScope, id: string, modelId: string, ms: number) {
  const now = new Date();
  return asPerson(
    scope,
    async (db) =>
      count(
        await db.agentConversation.updateMany({
          where: { id, personId: scope.personId, OR: [{ busyUntil: null }, { busyUntil: { lt: now } }] },
          data: { busyUntil: new Date(now.getTime() + ms), modelId },
        }),
      ) > 0,
  );
}

export async function releaseAgentConversation(scope: PersonScope, id: string) {
  await asPerson(scope, (db) =>
    db.agentConversation.updateMany({ where: { id, personId: scope.personId }, data: { busyUntil: null } }),
  );
}

/** Replaces messages from `from` onward. */
export async function saveAgentMessages(
  scope: PersonScope,
  conversationId: string,
  messages: StoredAgentMessage[],
  from: number,
) {
  const start = Math.max(0, from);
  await asPerson(scope, async (db) => {
    await db.agentMessage.deleteMany({
      where: { conversationId, personId: scope.personId, position: { gte: start } },
    });
    for (let position = start; position < messages.length; position += 1) {
      const message = messages[position];
      await db.agentMessage.create({
        data: {
          id: createId("agm"),
          conversationId,
          personId: scope.personId,
          messageId: message.id,
          position,
          role: message.role,
          parts: JSON.stringify(message.parts),
        },
      });
    }
    await db.agentConversation.updateMany({
      where: { id: conversationId, personId: scope.personId },
      data: { updatedAt: new Date() },
    });
  });
}

export async function deleteAgentConversation(scope: PersonScope, id: string) {
  return asPerson(
    scope,
    async (db) => count(await db.agentConversation.deleteMany({ where: { id, personId: scope.personId } })) > 0,
  );
}
