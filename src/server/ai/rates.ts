import type { AiModel, AiRateRefreshResult, AiRates } from "@/lib/ai";

export const MODEL_CATALOG_URL = "https://models.dev/api.json";
export const CATALOG_SOURCE = "models.dev";
const MAX_RATE = 500;
const MAX_CHANGE_FACTOR = 5;

export type CatalogEntry = {
  name?: unknown;
  description?: unknown;
  type?: unknown;
  tool_call?: unknown;
  release_date?: unknown;
  modalities?: { input?: unknown; output?: unknown };
  cost?: { input?: unknown; output?: unknown; cache_read?: unknown; cache_write?: unknown };
  limit?: { context?: unknown; output?: unknown };
};

export type RateUpdate = AiRates & {
  contextWindow: number;
  maxOutputTokens: number;
  ratesSource: string;
  ratesUpdatedAt: Date;
};

/** Fresh limits and rates for one model, from its provider or the shared catalog. */
export type RateQuote = {
  inputRate: number | null;
  outputRate: number | null;
  cacheReadRate: number | null;
  cacheWriteRate: number | null;
  contextWindow: number;
  maxOutputTokens: number;
  ratesSource: string | null;
};

export const validRate = (value: unknown): number | null =>
  typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= MAX_RATE
    ? Math.round(value * 1_000_000) / 1_000_000
    : null;
export const validLimit = (value: unknown): number =>
  typeof value === "number" && Number.isInteger(value) && value > 0 && value <= 100_000_000 ? value : 0;
const jumps = (before: number, after: number) =>
  before > 0 && (after > before * MAX_CHANGE_FACTOR || after < before / MAX_CHANGE_FACTOR);

export function catalogEntry(catalog: unknown, provider: string, modelId: string): CatalogEntry | null {
  const models = (catalog as Record<string, { models?: Record<string, CatalogEntry> }> | null)?.[provider]?.models;
  return models && Object.hasOwn(models, modelId) ? (models[modelId] ?? null) : null;
}

/** Normalizes published input modalities. Returns an empty list when none are given. */
export function inputModalities(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const names = value.filter((item): item is string => typeof item === "string").map((item) => (item === "file" ? "pdf" : item.toLowerCase()));
  return names.length ? ["text", ...["image", "pdf"].filter((name) => names.includes(name))] : [];
}

export function catalogQuote(entry: CatalogEntry): RateQuote {
  return {
    inputRate: validRate(entry.cost?.input),
    outputRate: validRate(entry.cost?.output),
    cacheReadRate: validRate(entry.cost?.cache_read),
    cacheWriteRate: validRate(entry.cost?.cache_write),
    contextWindow: validLimit(entry.limit?.context),
    maxOutputTokens: validLimit(entry.limit?.output),
    ratesSource: CATALOG_SOURCE,
  };
}

export async function fetchCatalog(fetcher: typeof fetch = fetch): Promise<unknown> {
  const response = await fetcher(MODEL_CATALOG_URL, { signal: AbortSignal.timeout(20_000), cache: "no-store" });
  if (!response.ok) {
    throw new Error(`Model catalog returned ${response.status}`);
  }
  return response.json();
}

export async function applyRates(
  quoteFor: (model: AiModel) => RateQuote | null,
  deps: { list: () => Promise<AiModel[]>; update: (id: string, data: RateUpdate) => Promise<void>; now?: Date },
): Promise<AiRateRefreshResult> {
  const result: AiRateRefreshResult = { updated: [], unchanged: [], skipped: [] };
  for (const model of await deps.list()) {
    const name = `${model.provider}/${model.modelId}`;
    const quote = quoteFor(model);
    if (!quote) {
      result.skipped.push({ model: name, reason: "Not in the catalog" });
      continue;
    }
    const { inputRate, outputRate } = quote;
    if (!inputRate || !outputRate || jumps(model.inputRate, inputRate) || jumps(model.outputRate, outputRate)) {
      result.skipped.push({ model: name, reason: "Missing or implausible rates" });
      continue;
    }
    const next = {
      inputRate,
      outputRate,
      cacheReadRate: quote.cacheReadRate ?? model.cacheReadRate,
      cacheWriteRate: quote.cacheWriteRate ?? model.cacheWriteRate,
      contextWindow: quote.contextWindow || model.contextWindow,
      maxOutputTokens: quote.maxOutputTokens || model.maxOutputTokens,
    };
    const changed = (Object.keys(next) as Array<keyof typeof next>).some((key) => next[key] !== model[key]);
    await deps.update(model.id, {
      ...next,
      ratesSource: quote.ratesSource ?? CATALOG_SOURCE,
      ratesUpdatedAt: deps.now ?? new Date(),
    });
    (changed ? result.updated : result.unchanged).push(name);
  }
  return result;
}
