import type { AiModel } from "@/lib/ai";
import type { TokenUsage } from "@/server/ai/config";
import type { Moderator } from "@/server/ai/safety";
import { createAiSuggester, parseModelSuggestions, SUGGESTION_INSTRUCTIONS, type AiSuggester } from "@/server/palette/ai-suggester";

type Context = { personId: string; child: boolean };
type RecordUsage = (usage: TokenUsage) => Promise<void>;

// The AI stack loads on demand so the rest of the API does not pay for it.
async function connect(model: AiModel, context: Context) {
  const [{ languageModel, providerOptions }, engine] = await Promise.all([
    import("@/server/ai/providers"),
    import("@/server/ai/engine"),
  ]);
  return {
    model: languageModel(model.provider, model.modelId, model),
    options: providerOptions(model.provider, context),
    engine,
  };
}

async function generate(model: AiModel, context: Context, prompt: string, record: RecordUsage) {
  const [{ generateText }, connected] = await Promise.all([import("ai"), connect(model, context)]);
  // Plain JSON works on every low-cost model, including those without structured output.
  const result = await generateText({
    model: connected.model,
    instructions: context.child
      ? `${SUGGESTION_INSTRUCTIONS}\nThe person is a child. Use simple words and keep everything age-appropriate.`
      : SUGGESTION_INSTRUCTIONS,
    prompt,
    maxOutputTokens: Math.min(model.maxOutputTokens || 4000, 4000),
    reasoning: "low",
    maxRetries: 0,
    timeout: 25_000,
    providerOptions: connected.options as never,
  });
  await record(connected.engine.tokenUsage(result.usage));
  return parseModelSuggestions(result.text);
}

const moderator = (model: AiModel, context: Context, record: RecordUsage): Moderator => async (stage, content) => {
  const connected = await connect(model, context);
  return connected.engine.createModerator(connected.model, record, connected.options)(stage, content);
};

export const aiSuggester: AiSuggester = async (actor, palette, previous) => {
  const [{ resolveAgentAccess }, records] = await Promise.all([import("@/server/ai/access"), import("@/server/db/ai-records")]);
  return createAiSuggester({
    access: resolveAgentAccess,
    listModels: records.listAiModels,
    spendSince: records.aiSpendSince,
    recordUsage: records.recordAiUsage,
    listSafety: records.listAiSafetyEvents,
    recordSafety: records.recordAiSafetyEvent,
    notifyGuardians: async (access) => (await import("@/server/ai/service")).notifyGuardians(access),
    generate,
    moderator,
  })(actor, palette, previous);
};
