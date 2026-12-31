import { AI_PROVIDERS, type AiModel, type AiProvider, type AiRates } from "@/lib/ai";

/** Accepted variable names per provider, in order of preference. */
const KEY_NAMES: Record<AiProvider, string[]> = {
  openai: ["OPENAI_API_KEY", "CHATGPT_API_KEY"],
  anthropic: ["ANTHROPIC_API_KEY", "CLAUDE_API_KEY"],
  google: ["GEMINI_API_KEY"],
  xai: ["XAI_API_KEY"],
  openrouter: ["OPENROUTER_API_KEY"],
};

type Env = Record<string, string | undefined>;

export function providerKey(provider: AiProvider, env: Env = process.env): string | null {
  for (const name of KEY_NAMES[provider]) {
    const key = env[name]?.trim();
    if (key) {
      return key;
    }
  }
  return null;
}

export function configuredProviders(env: Env = process.env): AiProvider[] {
  return AI_PROVIDERS.filter((provider) => providerKey(provider, env));
}

function amount(env: Env, name: string, fallback: number): number {
  const raw = env[name]?.trim();
  const value = raw ? Number(raw) : Number.NaN;
  return Number.isFinite(value) && value >= 0 ? value : fallback;
}

export type AiLimits = {
  dailyBudgetUsd: number;
  childDailyBudgetUsd: number;
  childMaxInputRate: number;
  childMaxOutputRate: number;
};

export function aiLimits(env: Env = process.env): AiLimits {
  return {
    dailyBudgetUsd: amount(env, "AI_DAILY_BUDGET_USD", 2),
    childDailyBudgetUsd: amount(env, "AI_CHILD_DAILY_BUDGET_USD", 0.25),
    childMaxInputRate: amount(env, "AI_CHILD_MAX_INPUT_RATE", 1.5),
    childMaxOutputRate: amount(env, "AI_CHILD_MAX_OUTPUT_RATE", 5),
  };
}

/** `AI_WEB_SEARCH` is "on" (default), "adults", or "off". */
export function webSearchEnabled(child: boolean, env: Env = process.env): boolean {
  const mode = env.AI_WEB_SEARCH?.trim().toLowerCase() || "on";
  if (mode === "adults") return !child;
  // An unrecognized value turns search off, so a typo never opens it up.
  return mode === "on";
}

export function withinChildCeiling(rates: AiRates, limits: AiLimits): boolean {
  return rates.inputRate <= limits.childMaxInputRate && rates.outputRate <= limits.childMaxOutputRate;
}

export function availableModels(models: AiModel[], options: { child: boolean; env?: Env }): AiModel[] {
  const providers = new Set(configuredProviders(options.env));
  const limits = aiLimits(options.env);
  return models
    .filter((model) => model.enabled && providers.has(model.provider))
    .filter((model) => !options.child || (model.childAllowed && withinChildCeiling(model, limits)))
    .sort((a, b) => a.sortOrder - b.sortOrder || a.displayName.localeCompare(b.displayName));
}

export function defaultModel(models: AiModel[]): AiModel | null {
  return models.find((model) => model.isDefault) ?? models[0] ?? null;
}

export type TokenUsage = {
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
};

/** `inputTokens` includes cached tokens, which are billed at their own rates. */
export function usageCost(rates: AiRates, usage: TokenUsage): number {
  const uncached = Math.max(0, usage.inputTokens - usage.cacheReadTokens - usage.cacheWriteTokens);
  return (
    (uncached * rates.inputRate +
      usage.cacheReadTokens * (rates.cacheReadRate ?? rates.inputRate) +
      usage.cacheWriteTokens * (rates.cacheWriteRate ?? rates.inputRate) +
      usage.outputTokens * rates.outputRate) /
    1_000_000
  );
}

export function startOfUtcDay(now = new Date()): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
}
