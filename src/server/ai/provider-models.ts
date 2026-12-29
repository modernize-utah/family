import { AI_PROVIDERS, type AiModel, type AiModelSyncResult, type AiProvider, type AiProviderModel } from "@/lib/ai";
import { providerKey } from "@/server/ai/config";
import {
  applyRates,
  CATALOG_SOURCE,
  catalogEntry,
  catalogQuote,
  fetchCatalog,
  inputModalities,
  validLimit,
  validRate,
  type CatalogEntry,
  type RateQuote,
  type RateUpdate,
} from "@/server/ai/rates";

const MAX_PAGES = 10;
const PROVIDER_SOURCE: Partial<Record<AiProvider, string>> = { xai: "xAI", openrouter: "OpenRouter" };

type Json = Record<string, unknown>;
type Get = (url: string, headers?: Record<string, string>) => Promise<Json>;

export type StoredProviderModel = Omit<AiProviderModel, "releasedAt" | "retiresAt" | "syncedAt"> & {
  releasedAt: Date | null;
  retiresAt: Date | null;
  syncedAt: Date;
};

/** What a provider's own API says about a model. */
type Listed = {
  modelId: string;
  aliases?: string[];
  displayName?: string;
  description?: string;
  contextWindow?: number;
  maxOutputTokens?: number;
  rates?: Pick<RateQuote, "inputRate" | "outputRate" | "cacheReadRate" | "cacheWriteRate">;
  inputs?: string[];
  releasedAt?: Date | null;
  retiresAt?: Date | null;
  /** False keeps the model out of the saved list while still pricing it. */
  chat: boolean;
};

const obj = (value: unknown): Json => (value && typeof value === "object" ? (value as Json) : {});
const str = (value: unknown): string => (typeof value === "string" ? value.trim() : "");
const strings = (value: unknown): string[] => (Array.isArray(value) ? value.map(str).filter(Boolean) : []);
function list(value: unknown): Json[] {
  if (!Array.isArray(value)) {
    throw new Error("Unexpected response");
  }
  return value.map(obj);
}
function date(value: unknown): Date | null {
  const parsed = typeof value === "number" ? new Date(value * 1000) : str(value) ? new Date(str(value)) : null;
  return parsed && !Number.isNaN(parsed.getTime()) ? parsed : null;
}
const textOnly = (value: unknown) => strings(value).join() === "text";

/** OpenAI and Google list media and special-purpose models alongside chat models. */
const NOT_CHAT =
  /(^|-)(audio|image|tts|transcribe|realtime|live|embedding|moderation|whisper|search|robotics|computer-use|banana|omni|multi-agent|healthcare)(-|$)|^(lyria|deep-research|antigravity|ft:)/;

async function pagedByCursor(get: Get, url: string, headers: Record<string, string>, cursor: string) {
  const all: Json[] = [];
  let after = "";
  for (let page = 0; page < MAX_PAGES; page++) {
    const body = await get(after ? `${url}${url.includes("?") ? "&" : "?"}${cursor}=${encodeURIComponent(after)}` : url, headers);
    all.push(...list(body.data));
    after = str(body.last_id);
    if (body.has_more !== true || !after) {
      return all;
    }
  }
  throw new Error("Too many pages");
}

// xAI prices are US cents per 100 million tokens.
const xaiRate = (value: unknown) => (typeof value === "number" ? validRate(value / 10_000) : null);
// OpenRouter prices are US dollars per token, sent as strings.
const routerRate = (value: unknown) => (str(value) ? validRate(Number(value) * 1_000_000) : null);

type Source = { pricesOwnModels: boolean; load: (get: Get, key: string) => Promise<Listed[]> };

const SOURCES: Partial<Record<AiProvider, Source>> = {
  openai: {
    pricesOwnModels: false,
    async load(get, key) {
      const models = await pagedByCursor(get, "https://api.openai.com/v1/models", { Authorization: `Bearer ${key}` }, "after");
      const ids = new Set(models.map((model) => str(model.id)));
      return models.map((model) => {
        const modelId = str(model.id);
        const base = modelId.replace(/-\d{4}-\d{2}-\d{2}$/, "");
        return {
          modelId,
          releasedAt: date(model.created),
          retiresAt: date(model.shutdown_date),
          chat: !NOT_CHAT.test(modelId) && (base === modelId || !ids.has(base)),
        };
      });
    },
  },
  anthropic: {
    pricesOwnModels: false,
    async load(get, key) {
      const headers = { "x-api-key": key, "anthropic-version": "2023-06-01" };
      const models = await pagedByCursor(get, "https://api.anthropic.com/v1/models?limit=1000", headers, "after_id");
      return models.map((model) => ({
        modelId: str(model.id),
        displayName: str(model.display_name),
        contextWindow: validLimit(model.max_input_tokens),
        maxOutputTokens: validLimit(model.max_tokens),
        releasedAt: date(model.created_at),
        retiresAt: date(model.retires_at),
        chat: true,
      }));
    },
  },
  google: {
    pricesOwnModels: false,
    async load(get, key) {
      const models: Json[] = [];
      let token = "";
      for (let page = 0; ; page++) {
        if (page === MAX_PAGES) {
          throw new Error("Too many pages");
        }
        const query = `pageSize=1000${token ? `&pageToken=${encodeURIComponent(token)}` : ""}`;
        const body = await get(`https://generativelanguage.googleapis.com/v1beta/models?${query}`, { "x-goog-api-key": key });
        models.push(...list(body.models));
        token = str(body.nextPageToken);
        if (!token) {
          break;
        }
      }
      return models.map((model) => {
        const modelId = str(model.name).replace(/^models\//, "");
        return {
          modelId,
          displayName: str(model.displayName),
          description: str(model.description),
          contextWindow: validLimit(model.inputTokenLimit),
          maxOutputTokens: validLimit(model.outputTokenLimit),
          chat: strings(model.supportedGenerationMethods).includes("generateContent") && !NOT_CHAT.test(modelId),
        };
      });
    },
  },
  xai: {
    pricesOwnModels: true,
    async load(get, key) {
      const headers = { Authorization: `Bearer ${key}` };
      // Only the general model list carries context lengths.
      const [language, general] = await Promise.all([
        get("https://api.x.ai/v1/language-models", headers),
        get("https://api.x.ai/v1/models", headers),
      ]);
      const context = new Map(list(general.data).map((model) => [str(model.id), validLimit(model.context_length)]));
      return list(language.models).map((model) => {
        const modelId = str(model.id);
        return {
          modelId,
          aliases: strings(model.aliases),
          // xAI lists only text and image, so PDF support comes from the catalog.
          inputs: inputModalities(model.input_modalities),
          contextWindow: context.get(modelId) ?? 0,
          rates: {
            inputRate: xaiRate(model.prompt_text_token_price),
            outputRate: xaiRate(model.completion_text_token_price),
            cacheReadRate: xaiRate(model.cached_prompt_text_token_price),
            cacheWriteRate: null,
          },
          releasedAt: date(model.created),
          chat: textOnly(model.output_modalities) && !NOT_CHAT.test(modelId),
        };
      });
    },
  },
  openrouter: {
    pricesOwnModels: true,
    async load(get, key) {
      const headers = { Authorization: `Bearer ${key}` };
      const [models, endpoints] = await Promise.all([
        get("https://openrouter.ai/api/v1/models", headers),
        get("https://openrouter.ai/api/v1/endpoints/zdr", headers),
      ]);
      // Chat only uses zero-retention hosts, so price each model from the cheapest one that supports tools.
      const hosts = new Map<string, { host: Json; rates: NonNullable<Listed["rates"]>; score: number }>();
      for (const host of list(endpoints.data)) {
        const pricing = obj(host.pricing);
        const inputRate = routerRate(pricing.prompt);
        const outputRate = routerRate(pricing.completion);
        if (!inputRate || !outputRate || !strings(host.supported_parameters).includes("tools")) {
          continue;
        }
        const id = str(host.model_id);
        const score = inputRate * 3 + outputRate;
        if (score < (hosts.get(id)?.score ?? Infinity)) {
          hosts.set(id, {
            host,
            score,
            rates: {
              inputRate,
              outputRate,
              cacheReadRate: routerRate(pricing.input_cache_read),
              cacheWriteRate: routerRate(pricing.input_cache_write),
            },
          });
        }
      }
      return list(models.data).flatMap((model) => {
        const modelId = str(model.id);
        const best = hosts.get(modelId);
        if (!best) {
          return [];
        }
        return [
          {
            modelId,
            displayName: str(model.name).replace(/^[^:]+:\s*/, ""),
            description: str(model.description),
            contextWindow: validLimit(best.host.context_length) || validLimit(model.context_length),
            maxOutputTokens: validLimit(best.host.max_completion_tokens),
            rates: best.rates,
            inputs: inputModalities(obj(model.architecture).input_modalities),
            releasedAt: date(model.created),
            retiresAt: date(model.expiration_date),
            // Variants such as ":batch" and "~latest" aliases are not plain chat models.
            chat: textOnly(obj(model.architecture).output_modalities) && !modelId.includes(":") && !modelId.startsWith("~"),
          },
        ];
      });
    },
  },
};

function shorten(text: string, max: number) {
  const clean = text.replace(/\s+/g, " ").trim();
  return clean.length > max ? `${clean.slice(0, max - 1).trimEnd()}…` : clean;
}

function catalogAllowsChat(entry: CatalogEntry | null) {
  return !entry || (entry.tool_call !== false && !entry.type && (!entry.modalities?.output || textOnly(entry.modalities.output)));
}

function merge(provider: AiProvider, listed: Listed, catalog: unknown, now: Date): StoredProviderModel {
  const aliases = listed.aliases ?? [];
  const entry = [listed.modelId, ...aliases].map((id) => catalogEntry(catalog, provider, id)).find(Boolean) ?? null;
  const fallback = entry ? catalogQuote(entry) : null;
  const own = listed.rates?.inputRate && listed.rates.outputRate ? listed.rates : null;
  const rates = own ?? (fallback?.inputRate != null && fallback.outputRate != null ? fallback : null);
  const displayName = shorten(listed.displayName || str(entry?.name) || listed.modelId, 80);
  const description = shorten(str(entry?.description) || listed.description || "", 300);
  return {
    provider,
    modelId: listed.modelId,
    aliases,
    displayName,
    description: description === displayName ? "" : description,
    contextWindow: listed.contextWindow || fallback?.contextWindow || 0,
    maxOutputTokens: listed.maxOutputTokens || fallback?.maxOutputTokens || 0,
    inputRate: rates?.inputRate ?? null,
    outputRate: rates?.outputRate ?? null,
    cacheReadRate: rates?.cacheReadRate ?? null,
    cacheWriteRate: rates?.cacheWriteRate ?? null,
    ratesSource: own ? (PROVIDER_SOURCE[provider] ?? provider) : rates ? CATALOG_SOURCE : null,
    releasedAt: date(entry?.release_date) ?? listed.releasedAt ?? null,
    retiresAt: listed.retiresAt ?? null,
    syncedAt: now,
  };
}

const catalogInputs = (catalog: unknown, provider: AiProvider, modelId: string) =>
  inputModalities((catalogEntry(catalog, provider, modelId) ?? catalogEntry(catalog, provider, modelId.replace(/-\d{4}-\d{2}-\d{2}$/, "")))?.modalities?.input);

let lookup: { at: number; sources: Promise<{ catalog: unknown; router: Map<string, string[]> }> } | null = null;
const LOOKUP_TTL_MS = 60 * 60_000;

async function loadInputSources(fetcher: typeof fetch) {
  const quick = ((url: string, init?: RequestInit) => fetcher(url, { ...init, signal: AbortSignal.timeout(6000) })) as typeof fetch;
  const [catalog, router] = await Promise.all([
    fetchCatalog(quick).catch(() => null),
    quick("https://openrouter.ai/api/v1/models", { cache: "no-store" })
      .then(async (response) => (response.ok ? list(obj(await response.json()).data) : []))
      .catch(() => [] as Json[]),
  ]);
  return { catalog, router: new Map(router.map((model) => [str(model.id), inputModalities(obj(model.architecture).input_modalities)])) };
}

/** Fills in the inputs of models that have not been through a sync yet. */
export async function fillModelInputs(
  models: AiModel[],
  save: (id: string, modalities: string[]) => Promise<void>,
  fetcher: typeof fetch = fetch,
): Promise<AiModel[]> {
  if (models.every((model) => !model.enabled || model.inputModalities.length)) return models;
  if (!lookup || Date.now() - lookup.at > LOOKUP_TTL_MS) {
    lookup = { at: Date.now(), sources: loadInputSources(fetcher) };
  }
  const { catalog, router } = await lookup.sources;
  return Promise.all(
    models.map(async (model) => {
      if (!model.enabled || model.inputModalities.length) return model;
      const own = model.provider === "openrouter" ? (router.get(model.modelId) ?? []) : [];
      const found = own.length ? own : catalogInputs(catalog, model.provider, model.modelId);
      if (!found.length) return model;
      await save(model.id, found).catch(() => console.error("Could not save AI model inputs"));
      return { ...model, inputModalities: found };
    }),
  );
}

const reasonOf = (error: unknown) => (error instanceof Error ? error.message : "Request failed");

/**
 * Saves the models each configured provider offers, then updates rates and limits
 * on the models in the app's catalog. A source that fails leaves its saved data alone.
 */
export async function syncAiModels(deps: {
  list: () => Promise<AiModel[]>;
  update: (id: string, data: RateUpdate) => Promise<void>;
  replace: (provider: AiProvider, models: StoredProviderModel[]) => Promise<void>;
  updateInputs?: (id: string, modalities: string[]) => Promise<void>;
  env?: Record<string, string | undefined>;
  fetch?: typeof fetch;
  now?: Date;
}): Promise<AiModelSyncResult> {
  const fetcher = deps.fetch ?? fetch;
  const now = deps.now ?? new Date();
  const get: Get = async (url, headers) => {
    const response = await fetcher(url, { headers, signal: AbortSignal.timeout(20_000), cache: "no-store", redirect: "error" });
    if (!response.ok) {
      throw new Error(`Returned ${response.status}`);
    }
    return obj(await response.json());
  };

  const failed: AiModelSyncResult["failed"] = [];
  const attempt = async <T>(source: string, work: () => Promise<T>): Promise<T | null> => {
    try {
      return await work();
    } catch (error) {
      failed.push({ source, reason: reasonOf(error) });
      return null;
    }
  };

  const [catalog, listings] = await Promise.all([
    attempt(CATALOG_SOURCE, () => fetchCatalog(fetcher)),
    Promise.all(
      AI_PROVIDERS.map(async (provider) => {
        const source = SOURCES[provider];
        const key = providerKey(provider, deps.env);
        return source && key ? { provider, source, listed: await attempt(provider, () => source.load(get, key)) } : null;
      }),
    ),
  ]);

  const discovered: AiModelSyncResult["discovered"] = {};
  const quotes = new Map<string, RateQuote>();
  const inputs = new Map<string, string[]>();
  for (const listing of listings) {
    if (!listing?.listed) {
      continue;
    }
    const { provider, source, listed } = listing;
    const saved = new Map<string, StoredProviderModel>();
    for (const item of listed) {
      if (!item.modelId) {
        continue;
      }
      const model = merge(provider, item, catalog, now);
      const ids = [model.modelId, ...model.aliases];
      const listedInputs = ids.map((id) => inputModalities(catalogEntry(catalog, provider, id)?.modalities?.input)).find((found) => found.length) ?? [];
      const own = item.inputs ?? [];
      const modalities = own.length ? inputModalities([...own, ...(provider === "xai" && listedInputs.includes("pdf") ? ["pdf"] : [])]) : listedInputs;
      if (modalities.length) {
        for (const id of ids) {
          if (id === model.modelId || !inputs.has(`${provider}:${id}`)) inputs.set(`${provider}:${id}`, modalities);
        }
      }
      for (const alias of model.aliases) {
        if (!quotes.has(`${provider}:${alias}`)) {
          quotes.set(`${provider}:${alias}`, model);
        }
      }
      quotes.set(`${provider}:${model.modelId}`, model);
      if (item.chat && catalogAllowsChat(catalogEntry(catalog, provider, item.modelId))) {
        saved.set(model.modelId, model);
      }
    }
    if (!catalog && !source.pricesOwnModels) {
      failed.push({ source: provider, reason: "Pricing catalog unavailable" });
    } else if (saved.size === 0) {
      failed.push({ source: provider, reason: "No models returned" });
    } else {
      await deps.replace(provider, [...saved.values()]);
      discovered[provider] = saved.size;
    }
  }

  if (!catalog && Object.keys(discovered).length === 0) {
    throw new Error(`No model source answered: ${failed.map((item) => `${item.source} (${item.reason})`).join(", ")}`);
  }

  if (deps.updateInputs) {
    for (const model of await deps.list()) {
      const modalities = inputs.get(`${model.provider}:${model.modelId}`) ?? catalogInputs(catalog, model.provider, model.modelId);
      if (modalities.length && modalities.join() !== (model.inputModalities ?? []).join()) {
        await deps.updateInputs(model.id, modalities);
      }
    }
  }

  const result = await applyRates(
    (model) => {
      const quote = quotes.get(`${model.provider}:${model.modelId}`);
      if (quote) {
        return quote;
      }
      const entry = catalogEntry(catalog, model.provider, model.modelId);
      return entry ? catalogQuote(entry) : null;
    },
    { list: deps.list, update: deps.update, now },
  );
  return { ...result, discovered, failed };
}
