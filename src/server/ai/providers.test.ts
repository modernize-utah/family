import { generateText } from "ai";
import type { AiProvider } from "@/lib/ai";
import { languageModel, providerOptions } from "@/server/ai/providers";

const saved = { ...process.env };

beforeEach(() => {
  process.env.CLAUDE_API_KEY = "test";
  process.env.OPENROUTER_API_KEY = "test";
});
afterEach(() => {
  process.env = { ...saved };
  jest.restoreAllMocks();
});

async function sentBody(provider: AiProvider, modelId: string) {
  let body: Record<string, unknown> = {};
  jest.spyOn(globalThis, "fetch").mockImplementation(async (_input, init) => {
    body = JSON.parse(String(init?.body));
    return Response.json({ error: { message: "stop", type: "invalid_request_error" } }, { status: 400 });
  });
  await generateText({
    model: languageModel(provider, modelId, { inputRate: 1, outputRate: 3 }),
    providerOptions: providerOptions(provider, { personId: "p1", child: false }),
    prompt: "Hello",
    maxRetries: 0,
  }).catch(() => undefined);
  return body;
}

it("limits OpenRouter to private hosts near the stored price", async () => {
  const body = await sentBody("openrouter", "vendor/model");
  expect(body.provider).toEqual({ data_collection: "deny", zdr: true, max_price: { prompt: 2, completion: 6 } });
  expect(body.user).toMatch(/^[0-9a-f]{40}$/);
});

it("lets newer Claude models drop stale thinking", async () => {
  const body = await sentBody("anthropic", "claude-haiku-5-5");
  expect(body.thinking).toEqual({ type: "adaptive", block_binding: { prefix_mismatch_behavior: "drop_block" } });
  expect(body.metadata).toBeDefined();
  expect((await sentBody("anthropic", "claude-haiku-4-5")).thinking).toBeUndefined();
});
