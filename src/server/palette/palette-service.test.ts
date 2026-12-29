import { EMPTY_PALETTE, type Palette } from "@/lib/palette";
import { SUPPORT_REPLY, type SafetyCategory } from "@/server/ai/safety";
import { memoryStore, TEST_ENV, testModel } from "@/server/ai/test-fixtures";
import { createApi } from "@/server/api/create-api";
import type { Actor } from "@/server/auth/actor";
import type { NotesService } from "@/server/notes/notes-service";
import { createAiSuggester, parseModelSuggestions } from "@/server/palette/ai-suggester";
import { createPaletteService } from "@/server/palette/palette-service";
import { applyScope } from "@/server/tenancy/apply-scope";

const draft: Palette = { likes: [{ hex: "#1f2f54", name: "Navy" }], dislikes: [], notes: "Warm tones" };
const usage = { inputTokens: 1000, outputTokens: 200, cacheReadTokens: 0, cacheWriteTokens: 0 };

function setup(options: { child?: boolean; chatEnabled?: boolean; env?: Record<string, string>; verdict?: (stage: string) => SafetyCategory } = {}) {
  const memory = memoryStore([
    testModel({ id: "big", modelId: "big", inputRate: 8, outputRate: 40 }),
    testModel({ id: "small", modelId: "small", isDefault: false }),
  ]);
  const generate = jest.fn(async (_m: unknown, _c: unknown, _p: string, record: (u: typeof usage) => Promise<void>): Promise<unknown[]> => {
    await record(usage);
    return [{ hex: "#d4a017", name: "Mustard", reason: "Pops against navy." }];
  });
  const moderate = jest.fn(async (stage: string) => options.verdict?.(stage) ?? "safe");
  const notifyGuardians = jest.fn(async () => undefined);
  const suggest = createAiSuggester({
    ...memory.store,
    access: async (actor) => ({ scope: { userId: actor.userId!, personId: "p" }, child: options.child ?? false, chatEnabled: options.chatEnabled ?? true }),
    notifyGuardians,
    generate,
    moderator: () => moderate,
    env: options.env ?? TEST_ENV,
  });
  const rows = new Map<string, Palette>();
  const palette = createPaletteService({
    findPersonId: async (userId) => `p_${userId}`,
    findPalette: async (_, id) => rows.get(id) ?? EMPTY_PALETTE,
    savePalette: async (_, id, data) => void rows.set(id, data),
    suggest,
  });
  const call = async (method: string, path: string, body?: unknown, userId: string | null = "ada", auth: Actor["method"] = "session") => {
    const app = createApi({ authenticate: async () => ({ tenantId: "t", userId, method: auth }), notes: {} as NotesService, palette });
    const response = await app.request(`/api/v1/profile/palette${path}`, { method, body: body === undefined ? undefined : JSON.stringify(body) });
    return { status: response.status, body: await response.json() };
  };
  const ask = async (input: object = draft) => (await call("POST", "/suggestions", input)).body;
  return { ...memory, call, ask, generate, moderate, notifyGuardians };
}

describe("palette API", () => {
  it("saves each person's palette separately", async () => {
    const { call } = setup();
    expect((await call("PATCH", "", draft)).status).toBe(200);
    await call("PATCH", "", { notes: "Changed" });
    expect((await call("GET", "")).body).toEqual({ personId: "p_ada", palette: { ...draft, notes: "Changed" } });
    expect((await call("GET", "", undefined, "bob")).body.palette).toEqual(EMPTY_PALETTE);
  });

  it("rejects bad requests", async () => {
    const { call } = setup();
    expect((await call("GET", "", undefined, null)).status).toBe(403);
    expect((await call("PATCH", "", { likes: "x" })).status).toBe(400);
    expect((await call("PATCH", "", { ...draft, personId: "p_bob" })).status).toBe(409);
    expect((await call("PATCH", "", { notes: "x".repeat(40_000) })).status).toBe(413);
    expect((await call("POST", "/suggestions", {})).status).toBe(400);
  });

  it("keeps palettes out of public profile lookups", () => {
    expect(() => applyScope({ type: "public-profile", slug: "ada" }, "ColorPalette", "findFirst", {})).toThrow();
  });
});

describe("palette suggestions", () => {
  it("uses the cheapest model and records usage", async () => {
    const t = setup();
    expect(await t.ask()).toMatchObject({ source: "ai", suggestions: [{ name: "Mustard" }] });
    expect(t.usage).toMatchObject([{ modelId: "small", purpose: "palette" }]);
    expect(t.moderate).not.toHaveBeenCalled();
  });

  it("falls back when AI is unavailable", async () => {
    for (const options of [{ env: {} }, { chatEnabled: false }, { env: { ...TEST_ENV, AI_DAILY_BUDGET_USD: "0" } }]) {
      const t = setup(options);
      const result = await t.ask();
      expect(result.source).toBe("computed");
      expect(result.suggestions.length).toBeGreaterThan(0);
      expect(t.generate).not.toHaveBeenCalled();
    }
    const t = setup();
    expect((await t.call("POST", "/suggestions", draft, "ada", "api-key")).body.source).toBe("computed");
    jest.spyOn(console, "error").mockImplementationOnce(() => undefined);
    t.generate.mockRejectedValueOnce(new Error("down"));
    expect((await t.ask()).source).toBe("computed");
  });

  it("reads loose JSON and tries a second low-cost provider", async () => {
    expect(parseModelSuggestions('```json\n{"suggestions":[{"hex":"#000000"}]}\n```')).toHaveLength(1);
    expect(parseModelSuggestions("sorry")).toEqual([]);
    const memory = memoryStore([
      testModel({ modelId: "a", inputRate: 0.1, outputRate: 0.3 }),
      testModel({ modelId: "b", provider: "anthropic", inputRate: 0.1, outputRate: 0.5 }),
    ]);
    const generate = jest.fn(async (model: { modelId: string }) => (model.modelId === "a" ? [] : [{ hex: "#d4a017" }]));
    const suggest = createAiSuggester({
      ...memory.store,
      access: async () => ({ scope: { userId: "u", personId: "p" }, child: false, chatEnabled: true }),
      notifyGuardians: async () => undefined,
      generate,
      moderator: () => async () => "safe",
      env: { ...TEST_ENV, ANTHROPIC_API_KEY: "test" },
    });
    expect((await suggest({ tenantId: "t", userId: "u", method: "session" }, draft, [])).kind).toBe("ok");
    expect(generate.mock.calls.map(([m]) => m.modelId)).toEqual(["a", "b"]);
  });

  it("screens children's notes and suggestions", async () => {
    const t = setup({ child: true });
    expect((await t.ask()).source).toBe("ai");
    expect(t.moderate.mock.calls.map(([stage]) => stage)).toEqual(["input", "output"]);
    expect((await setup({ child: true, verdict: (s) => (s === "output" ? "violence" : "safe") }).ask()).source).toBe("computed");
  });

  it("handles blocked and sensitive notes", async () => {
    const blocked = setup({ child: true, verdict: () => "violence" });
    for (let i = 0; i < 3; i++) expect((await blocked.ask()).source).toBe("computed");
    expect(blocked.generate).not.toHaveBeenCalled();
    expect(blocked.safety).toHaveLength(3);
    expect(blocked.notifyGuardians).toHaveBeenCalledTimes(1);

    const sensitive = setup({ child: true, verdict: () => "self_harm" });
    expect(await sensitive.ask()).toMatchObject({ suggestions: [], notice: SUPPORT_REPLY });
    expect(sensitive.safety).toHaveLength(0);
  });
});
