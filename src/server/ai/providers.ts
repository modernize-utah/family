import { createHash } from "node:crypto";
import { createAnthropic } from "@ai-sdk/anthropic";
import { createGoogle } from "@ai-sdk/google";
import { createOpenAI } from "@ai-sdk/openai";
import { createXai } from "@ai-sdk/xai";
import { createOpenRouter } from "@openrouter/ai-sdk-provider";
import { defaultSettingsMiddleware, wrapLanguageModel, type JSONValue, type LanguageModel } from "ai";
import type { AiProvider, AiRates } from "@/lib/ai";
import { providerKey } from "@/server/ai/config";
import { ValidationError } from "@/server/tenancy/errors";

export type ProviderOptions = Record<string, Record<string, JSONValue>>;

/** OpenRouter hosts charge different prices, so skip any far above the rate used for budgets. */
const OPENROUTER_PRICE_HEADROOM = 2;

export function languageModel(
  provider: AiProvider,
  modelId: string,
  rates?: Pick<AiRates, "inputRate" | "outputRate">,
): LanguageModel {
  const apiKey = providerKey(provider);
  if (!apiKey) {
    throw new ValidationError("That AI provider is not configured");
  }
  switch (provider) {
    case "openai":
      return createOpenAI({ apiKey })(modelId);
    case "anthropic": {
      const model = createAnthropic({ apiKey })(modelId);
      const generation = Number(/^claude-[a-z]+-(\d+)/.exec(modelId)?.[1] ?? 0);
      if (generation < 5) {
        return model;
      }
      // Loading tools mid-turn invalidates earlier thinking, which Claude 5 and later reject by default.
      return wrapLanguageModel({
        model,
        middleware: defaultSettingsMiddleware({
          settings: {
            providerOptions: {
              anthropic: { thinking: { type: "adaptive", blockBinding: { prefixMismatchBehavior: "drop_block" } } },
            },
          },
        }),
      });
    }
    case "google":
      return createGoogle({ apiKey })(modelId);
    case "xai":
      return createXai({ apiKey })(modelId);
    case "openrouter":
      return createOpenRouter({ apiKey, compatibility: "strict" }).chat(modelId, {
        usage: { include: true },
        // PDFs go straight to the chosen host, never to a separate parsing service.
        plugins: [{ id: "file-parser", pdf: { engine: "native" } }],
        provider: {
          // Only hosts that neither retain nor train on family data.
          data_collection: "deny",
          zdr: true,
          ...(rates && rates.inputRate > 0 && rates.outputRate > 0
            ? {
                max_price: {
                  prompt: rates.inputRate * OPENROUTER_PRICE_HEADROOM,
                  completion: rates.outputRate * OPENROUTER_PRICE_HEADROOM,
                },
              }
            : {}),
        },
      });
  }
}

const GOOGLE_HARM_CATEGORIES = [
  "HARM_CATEGORY_HARASSMENT",
  "HARM_CATEGORY_HATE_SPEECH",
  "HARM_CATEGORY_SEXUALLY_EXPLICIT",
  "HARM_CATEGORY_DANGEROUS_CONTENT",
];

/** Providers receive a one-way identifier so abuse can be traced without sharing a person ID. */
export function providerOptions(
  provider: AiProvider,
  context: { personId: string; child: boolean },
): ProviderOptions {
  const safetyIdentifier = createHash("sha256").update(`family-ai:${context.personId}`).digest("hex").slice(0, 40);
  switch (provider) {
    case "openai":
      return { openai: { safetyIdentifier, store: false } };
    case "anthropic":
      return { anthropic: { metadata: { userId: safetyIdentifier }, cacheControl: { type: "ephemeral" } } };
    case "google":
      return context.child
        ? {
            google: {
              safetySettings: GOOGLE_HARM_CATEGORIES.map((category) => ({
                category,
                threshold: "BLOCK_LOW_AND_ABOVE",
              })),
            },
          }
        : {};
    case "xai":
      return { xai: { safetyIdentifier, store: false } };
    case "openrouter":
      return { openrouter: { user: safetyIdentifier } };
  }
}
