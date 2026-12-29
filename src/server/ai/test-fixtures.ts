import type { AiModel } from "@/lib/ai";
import type { ChatMessage } from "@/server/ai/conversation";
import type { TurnStore } from "@/server/ai/turn";
import type { AgentAttachmentData, AiSafetyEventData, AiUsageData } from "@/server/db/ai-records";

export const TEST_ENV = { OPENAI_API_KEY: "test" };

export function testModel(overrides: Partial<AiModel> = {}): AiModel {
  return {
    id: "cheap",
    provider: "openai",
    modelId: "cheap-1",
    displayName: "Cheap",
    description: "",
    contextWindow: 100_000,
    maxOutputTokens: 8000,
    enabled: true,
    isDefault: true,
    childAllowed: true,
    sortOrder: 1,
    inputModalities: ["text", "image", "pdf"],
    inputRate: 0.5,
    outputRate: 2,
    cacheReadRate: 0.05,
    cacheWriteRate: null,
    ratesSource: "seed",
    ratesUpdatedAt: null,
    ...overrides,
  };
}

export function memoryStore(models: AiModel[] = [testModel()]) {
  const chats = new Map<string, { messages: ChatMessage[]; busy: boolean }>();
  const usage: AiUsageData[] = [];
  const safety: AiSafetyEventData[] = [];
  const files = new Map<string, AgentAttachmentData & { conversationId: string | null }>();
  const store: TurnStore = {
    listModels: async () => models,
    spendSince: async () => usage.reduce((sum, row) => sum + row.costUsd, 0),
    find: async (_scope, id) => (chats.has(id) ? { messages: structuredClone(chats.get(id)!.messages) } : null),
    create: async (_scope, { id }) => void chats.set(id, { messages: [], busy: false }),
    claim: async (_scope, id) => {
      const chat = chats.get(id)!;
      if (chat.busy) return false;
      chat.busy = true;
      return true;
    },
    release: async (_scope, id) => void (chats.get(id)!.busy = false),
    save: async (_scope, id, messages) => void (chats.get(id)!.messages = JSON.parse(JSON.stringify(messages))),
    recordUsage: async (_scope, data) => void usage.push(data),
    listSafety: async () => safety,
    recordSafety: async (_scope, data) => void safety.push(data),
    loadAttachments: async (_scope, ids, conversationId) =>
      [...files.values()].filter((file) => ids.includes(file.id) && file.conversationId === conversationId),
    attach: async (_scope, ids, conversationId) => ids.forEach((id) => (files.get(id)!.conversationId = conversationId)),
    discardAttachments: async (_scope, ids) => ids.forEach((id) => files.delete(id)),
  };
  const upload = (id: string, mediaType = "image/jpeg", text: string | null = null) =>
    files.set(id, { id, filename: `${id}.bin`, mediaType, size: 4, data: Buffer.from("data"), text, conversationId: null });
  return { store, chats, usage, safety, files, upload };
}

export const CHAT_ID = "chat-12345678";
export const chatBody = (extra: object = { message: "Hello" }) => ({
  conversationId: CHAT_ID,
  personId: "p1",
  modelId: "cheap",
  familyId: "f1",
  page: "/meals",
  timeZone: "America/Denver",
  ...extra,
});
