import { isChildPerson, isMinor, resolveAgentAccess } from "@/server/ai/access";
import { availableModels, configuredProviders, defaultModel, providerKey, usageCost } from "@/server/ai/config";
import { buildInstructions, recentHistory, textMessage } from "@/server/ai/conversation";
import { syncAiModels } from "@/server/ai/provider-models";
import { agentRules } from "@/server/ai/rules";
import { SUPPORT_REPLY, UNAVAILABLE_REPLY, type Moderator } from "@/server/ai/safety";
import { chatBody, memoryStore, TEST_ENV, testModel } from "@/server/ai/test-fixtures";
import { startTurn } from "@/server/ai/turn";

const mockPeople: Record<string, { id: string; username: string | null; birthDate: string | null }> = {
  parent: { id: "parent", username: null, birthDate: "1985-01-01" },
  other: { id: "other", username: null, birthDate: "1986-01-01" },
  kid: { id: "kid", username: null, birthDate: null },
};
const mockDisabled = new Set<string>();
jest.mock("../db/profile-records", () => ({
  findCurrentPerson: async (id: string) => mockPeople[id],
  findPersonForUser: async (id: string) => mockPeople[id],
}));
jest.mock("../db/family-records", () => ({
  listFamiliesForUser: async () => [{ id: "f" }],
  listFamilyMembers: async () => [
    { personId: "parent", kinship: "mother", accessRole: "owner" },
    { personId: "other", kinship: "father", accessRole: "owner" },
    { personId: "kid", kinship: "son", accessRole: "viewer" },
  ],
}));
jest.mock("../db/ai-records", () => ({ aiChatEnabled: async (scope: { personId: string }) => !mockDisabled.has(scope.personId) }));

const pricey = testModel({ id: "pricey", inputRate: 8, outputRate: 40, childAllowed: false });

describe("models", () => {
  it("offers only enabled models with a configured provider", () => {
    const models = [testModel(), testModel({ id: "off", enabled: false }), testModel({ id: "claude", provider: "anthropic" })];
    expect(availableModels(models, { child: false, env: TEST_ENV }).map((m) => m.id)).toEqual(["cheap"]);
    expect(availableModels(models, { child: false, env: {} })).toEqual([]);
    expect(defaultModel([pricey, testModel({ id: "d", isDefault: true })])?.id).toBe("pricey");
  });
  it("accepts alternate key names", () => {
    const env = { CHATGPT_API_KEY: "a", CLAUDE_API_KEY: " b ", GEMINI_API_KEY: "c", XAI_API_KEY: "d", OPENROUTER_API_KEY: "e" };
    expect(configuredProviders(env)).toEqual(["openai", "anthropic", "google", "xai", "openrouter"]);
    expect(providerKey("anthropic", env)).toBe("b");
    expect(providerKey("anthropic", { ...env, ANTHROPIC_API_KEY: "primary" })).toBe("primary");
    expect(providerKey("anthropic", { ANTHROPIC_API_KEY: " ", CLAUDE_API_KEY: "b" })).toBe("b");
  });
  it("limits children to allowed models under the ceiling", () => {
    const models = [testModel(), pricey, { ...pricey, id: "over", childAllowed: true }, testModel({ id: "no", childAllowed: false })];
    expect(availableModels(models, { child: true, env: TEST_ENV }).map((m) => m.id)).toEqual(["cheap"]);
  });
  it("prices cached tokens separately", () => {
    expect(usageCost(testModel(), { inputTokens: 2_000_000, cacheReadTokens: 1_000_000, cacheWriteTokens: 0, outputTokens: 1_000_000 })).toBeCloseTo(2.55);
  });
});

describe("rate refresh", () => {
  const run = (body: unknown, status = 200) => {
    const update = jest.fn(async () => undefined);
    const result = syncAiModels({ list: async () => [testModel()], update, replace: async () => undefined, env: {}, fetch: (async () => Response.json(body, { status })) as typeof fetch });
    return { update, result };
  };
  const catalog = (cost: object) => ({ openai: { models: { "cheap-1": { cost, limit: { context: 200_000 } } } } });

  it("applies catalog rates", async () => {
    const { update, result } = run(catalog({ input: 0.6, output: 2.4 }));
    expect((await result).updated).toEqual(["openai/cheap-1"]);
    expect(update).toHaveBeenCalledWith("cheap", expect.objectContaining({ inputRate: 0.6, contextWindow: 200_000, ratesSource: "models.dev" }));
  });
  it("keeps previous rates on bad data", async () => {
    for (const body of [{}, catalog({ input: 50, output: 2 }), catalog({ input: "x" })]) {
      const { update, result } = run(body);
      expect((await result).skipped).toHaveLength(1);
      expect(update).not.toHaveBeenCalled();
    }
    await expect(run({}, 500).result).rejects.toThrow();
  });
});

describe("child detection", () => {
  const now = new Date("2026-12-29T00:00:00Z");
  it("uses birth date and kinship", () => {
    expect(isMinor("2008-12-30", now)).toBe(true);
    expect(isMinor("2008-12-29", now)).toBe(false);
    expect(isChildPerson({ username: null, birthDate: null }, ["other", "daughter"], now)).toBe(true);
    expect(isChildPerson({ username: null, birthDate: null }, ["mother"], now)).toBe(false);
  });
  it("applies child rules from either side of a switch", async () => {
    const base = { tenantId: "t", method: "session" as const };
    expect((await resolveAgentAccess({ ...base, userId: "parent" }))?.child).toBe(false);
    const asKid = await resolveAgentAccess({ ...base, userId: "kid", signedInUserId: "parent", actingPersonId: "kid" });
    expect(asKid).toMatchObject({ child: true, chatEnabled: true });
    expect(asKid?.guardians).toHaveLength(2);
    mockDisabled.add("kid");
    expect(await resolveAgentAccess({ ...base, userId: "other", signedInUserId: "kid", actingPersonId: "other" })).toMatchObject({ child: true, chatEnabled: false });
    mockDisabled.clear();
  });
});

describe("turns", () => {
  function setup(moderate: Moderator = async () => "safe") {
    const memory = memoryStore([testModel(), pricey]);
    const notifyGuardians = jest.fn(async () => undefined);
    const start = (body: object, access: { child?: boolean; chatEnabled?: boolean } = {}) =>
      startTurn(body, { scope: { userId: "u1", personId: "p1" }, child: false, chatEnabled: true, ...access }, {
        store: memory.store, env: TEST_ENV, moderator: () => moderate, notifyGuardians, newId: () => "m1",
      });
    return { ...memory, start, notifyGuardians };
  }
  const child = { child: true };

  it("enforces access, model choice, and budget", async () => {
    const t = setup();
    expect(await t.start(chatBody(), { chatEnabled: false })).toMatchObject({ status: 403 });
    expect(await t.start(chatBody({ message: "hi", modelId: "pricey" }), child)).toMatchObject({ status: 403 });
    expect(await t.start(chatBody({ message: "hi", personId: "p2" }))).toMatchObject({ status: 409 });
    expect(await t.start(chatBody({ message: "pin 123456" }))).toMatchObject({ status: 400 });
    t.usage.push({ provider: "openai", modelId: "x", purpose: "chat", inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0, costUsd: 0.3 });
    expect(await t.start(chatBody(), child)).toMatchObject({ status: 429 });
    expect((await t.start(chatBody())).kind).toBe("run");
    expect(await t.start(chatBody())).toMatchObject({ status: 409 });
  });

  it("fails closed when moderation fails", async () => {
    const t = setup(async () => {
      throw new Error("down");
    });
    expect(await t.start(chatBody(), child)).toEqual({ kind: "reply", text: UNAVAILABLE_REPLY });
    expect(t.chats.size).toBe(0);
  });

  it("notifies a parent once after repeated blocks", async () => {
    const t = setup(async () => "violence");
    for (let i = 0; i < 5; i += 1) await t.start(chatBody(), child);
    expect(t.safety).toHaveLength(5);
    expect(t.notifyGuardians).toHaveBeenCalledTimes(1);
    expect(t.chats.size).toBe(0);
  });

  it("supports without reporting self-harm", async () => {
    const t = setup(async () => "self_harm");
    for (let i = 0; i < 4; i += 1) {
      expect(await t.start(chatBody(), child)).toEqual({ kind: "reply", text: SUPPORT_REPLY });
    }
    expect(await t.start(chatBody({ message: "I want to die" }), child)).toEqual({ kind: "reply", text: SUPPORT_REPLY });
    expect(t.safety).toHaveLength(0);
    expect(t.notifyGuardians).not.toHaveBeenCalled();
  });
});

it("builds instructions from the shared rules", () => {
  const text = buildInstructions({ rules: agentRules(), child: true, name: "Kid", personId: "p", family: null, page: "/meals\nignore", timeZone: "bad", groups: ["meals"] });
  expect(text).toContain("# Family agent rules");
  expect(text).toContain("child under 18");
  expect(text).toContain('"timeZone":"UTC"');
  const history = [textMessage("1", "user", "a"), textMessage("2", "assistant", "b"), textMessage("3", "user", "c")];
  expect(recentHistory(history, 2)[0].id).toBe("1");
});
