import type { AiModel } from "@/lib/ai";
import { syncAiModels, type StoredProviderModel } from "@/server/ai/provider-models";
import { testModel } from "@/server/ai/test-fixtures";

const ENV = { OPENAI_API_KEY: "o", CLAUDE_API_KEY: "a", GEMINI_API_KEY: "g", XAI_API_KEY: "x", OPENROUTER_API_KEY: "r" };
const chat = { tool_call: true, modalities: { output: ["text"] }, limit: { context: 100_000, output: 8000 } };
const host = (model_id: string, prompt: string, completion: string, supported_parameters = ["tools"]) => ({
  model_id,
  context_length: 50_000,
  max_completion_tokens: 4000,
  pricing: { prompt, completion },
  supported_parameters,
});
const routerModel = (id: string) => ({ id, name: "Vendor: Model", architecture: { output_modalities: ["text"] } });

const RESPONSES: Record<string, unknown> = {
  "models.dev/api.json": {
    openai: { models: { "gpt-9": { ...chat, name: "GPT-9", cost: { input: 1, output: 4 } } } },
    anthropic: { models: { "claude-x-9": { ...chat, cost: { input: 2, output: 8 } } } },
    xai: { models: { "grok-9": { ...chat, cost: { input: 9, output: 9 } } } },
  },
  "api.openai.com/v1/models": { data: [{ id: "gpt-9", created: 1_790_000_000 }], has_more: true, last_id: "gpt-9" },
  "api.openai.com/v1/models?after=gpt-9": { data: [{ id: "gpt-9-2026-01-01" }, { id: "gpt-image-9" }, { id: "gpt-10" }] },
  "api.anthropic.com/v1/models": {
    data: [{ id: "claude-x-9", display_name: "Claude X 9", max_input_tokens: 200_000, max_tokens: 9000, retires_at: null }],
  },
  "generativelanguage.googleapis.com/v1beta/models": {
    models: [
      { name: "models/gemini-9", displayName: "Gemini 9", description: "Gemini 9", inputTokenLimit: 1000, outputTokenLimit: 500, supportedGenerationMethods: ["generateContent"] },
      { name: "models/gemini-embed", supportedGenerationMethods: ["embedContent"] },
      { name: "models/genie-9" },
    ],
  },
  "api.x.ai/v1/language-models": {
    models: [{ id: "grok-9", aliases: ["grok-latest"], output_modalities: ["text"], prompt_text_token_price: 6000, completion_text_token_price: 24000, cached_prompt_text_token_price: 600 }],
  },
  "api.x.ai/v1/models": { data: [{ id: "grok-9", context_length: 300_000 }] },
  "openrouter.ai/api/v1/models": { data: ["v/m", "v/m:batch", "v/retained"].map(routerModel) },
  "openrouter.ai/api/v1/endpoints/zdr": {
    data: [
      host("v/m", "0.000002", "0.000004"),
      host("v/m", "0.0000003", "0.0000012"),
      host("v/m", "0.0000001", "0.0000001", []),
      host("v/m:batch", "0.000001", "0.000001"),
    ],
  },
};

async function run(options: { down?: string[]; models?: AiModel[]; env?: Record<string, string> } = {}) {
  const saved: Record<string, StoredProviderModel[]> = {};
  const update = jest.fn(async () => undefined);
  const fetcher = (async (input: string) => {
    const url = new URL(input);
    const path = url.host + url.pathname;
    if (options.down?.includes(url.host)) {
      return new Response("no", { status: 500 });
    }
    return Response.json(RESPONSES[path + url.search] ?? RESPONSES[path]);
  }) as typeof fetch;
  const result = await syncAiModels({
    list: async () => options.models ?? [],
    update,
    replace: async (provider, models) => void (saved[provider] = models),
    env: options.env ?? ENV,
    fetch: fetcher,
  });
  return { result, saved, update };
}

it("saves chat models from every provider with the best available pricing", async () => {
  const { result, saved } = await run();
  expect(result.failed).toEqual([]);
  expect(result.discovered).toEqual({ openai: 2, anthropic: 1, google: 1, xai: 1, openrouter: 1 });
  expect(saved.openai[0]).toMatchObject({ modelId: "gpt-9", displayName: "GPT-9", inputRate: 1, ratesSource: "models.dev" });
  expect(saved.openai[1]).toMatchObject({ modelId: "gpt-10", inputRate: null, ratesSource: null });
  expect(saved.anthropic[0]).toMatchObject({ contextWindow: 200_000, maxOutputTokens: 9000, outputRate: 8 });
  expect(saved.google[0]).toMatchObject({ modelId: "gemini-9", description: "", contextWindow: 1000 });
  expect(saved.xai[0]).toMatchObject({ inputRate: 0.6, outputRate: 2.4, cacheReadRate: 0.06, contextWindow: 300_000, maxOutputTokens: 8000, ratesSource: "xAI" });
  expect(saved.openrouter[0]).toMatchObject({ modelId: "v/m", displayName: "Model", inputRate: 0.3, outputRate: 1.2, ratesSource: "OpenRouter" });
});

it("applies provider pricing to catalog models, including aliases", async () => {
  const { result, update } = await run({ models: [testModel({ provider: "xai", modelId: "grok-latest" })] });
  expect(result.updated).toEqual(["xai/grok-latest"]);
  expect(update).toHaveBeenCalledWith("cheap", expect.objectContaining({ inputRate: 0.6, ratesSource: "xAI" }));
});

it("keeps going when one source fails and skips providers without a key", async () => {
  const partial = await run({ down: ["api.anthropic.com"], env: { CLAUDE_API_KEY: "a", XAI_API_KEY: "x" } });
  expect(Object.keys(partial.saved)).toEqual(["xai"]);
  expect(partial.result.failed).toEqual([{ source: "anthropic", reason: "Returned 500" }]);

  const noCatalog = await run({ down: ["models.dev"] });
  expect(Object.keys(noCatalog.saved).sort()).toEqual(["openrouter", "xai"]);
});
