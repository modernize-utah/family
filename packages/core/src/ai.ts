export const AI_PROVIDERS = ["openai", "anthropic", "google", "xai", "openrouter"] as const;
export type AiProvider = (typeof AI_PROVIDERS)[number];

export const AI_PROVIDER_LABELS: Record<AiProvider, string> = {
  openai: "ChatGPT",
  anthropic: "Claude",
  google: "Gemini",
  xai: "Grok",
  openrouter: "OpenRouter",
};

export function isAiProvider(value: string): value is AiProvider {
  return (AI_PROVIDERS as readonly string[]).includes(value);
}

/** Rates are US dollars per million tokens. */
export type AiRates = {
  inputRate: number;
  outputRate: number;
  cacheReadRate: number | null;
  cacheWriteRate: number | null;
};

export type AiModel = AiRates & {
  id: string;
  provider: AiProvider;
  modelId: string;
  displayName: string;
  description: string;
  contextWindow: number;
  maxOutputTokens: number;
  enabled: boolean;
  isDefault: boolean;
  childAllowed: boolean;
  sortOrder: number;
  /** Inputs the model accepts, such as "text", "image", and "pdf". Empty until known. */
  inputModalities: string[];
  ratesSource: string;
  ratesUpdatedAt: string | null;
};

export type AiModelChoice = Pick<AiModel, "id" | "provider" | "displayName" | "description" | "isDefault"> & {
  readsImages: boolean;
  readsDocuments: boolean;
};

/** A model reported by a provider's API. Rates are null when no source publishes them. */
export type AiProviderModel = {
  provider: AiProvider;
  modelId: string;
  aliases: string[];
  displayName: string;
  description: string;
  contextWindow: number;
  maxOutputTokens: number;
  inputRate: number | null;
  outputRate: number | null;
  cacheReadRate: number | null;
  cacheWriteRate: number | null;
  ratesSource: string | null;
  releasedAt: string | null;
  retiresAt: string | null;
  syncedAt: string;
};

export type AiRateRefreshResult = {
  updated: string[];
  unchanged: string[];
  skipped: Array<{ model: string; reason: string }>;
};

export type AiModelSyncResult = AiRateRefreshResult & {
  /** Number of models saved for each provider that answered. */
  discovered: Partial<Record<AiProvider, number>>;
  failed: Array<{ source: string; reason: string }>;
};

export const AGENT_MESSAGE_MAX = 4000;

export type AgentStatus = {
  available: boolean;
  child: boolean;
  personId: string;
  models: AiModelChoice[];
  defaultModelId: string | null;
  /** Tool names that change data, used to refresh the page after they run. */
  writeTools: string[];
};

export type AgentConversationSummary = { id: string; title: string; modelId: string | null; updatedAt: string };

export type AiChildControl = { personId: string; name: string; chatEnabled: boolean; blockedToday: number };

export const FIELD_TOKEN_PATTERN = /\{\{field:([^:}\s]+):([^:}\s]+):([^:}\s]+)\}\}/g;

export function findFieldTokens(text: string): string[] {
  return [...new Set(text.match(FIELD_TOKEN_PATTERN) ?? [])];
}

export type ResolvedField = {
  fieldId: string;
  label: string;
  secret: boolean;
  locked: boolean;
  value: string | null;
  valueKind: string;
};

const PIN_WORDS = "(?:pin\\s*code|pincode|pin|pass\\s*code|passcode|unlock\\s*code)";
const SIX_DIGITS = "(?<!\\d)\\d{3}[\\s-]?\\d{3}(?!\\d)";
const PIN_NEAR_DIGITS = new RegExp(
  `\\b${PIN_WORDS}\\b[^\\n]{0,40}?${SIX_DIGITS}|${SIX_DIGITS}[^\\n]{0,25}?\\b${PIN_WORDS}\\b`,
  "i",
);
const BARE_PIN = /^\s*\d{6}\s*$/;

/** Returns a reason to hold a chat message back, or null when it looks safe to send. */
export function unsafeChatMessage(text: string, revealed: Iterable<string> = []): string | null {
  if (BARE_PIN.test(text) || PIN_NEAR_DIGITS.test(text)) {
    return "That looks like a pincode. Keep it out of the chat and use the unlock prompt instead.";
  }
  const lower = text.toLowerCase();
  for (const value of revealed) {
    const secret = value.trim().toLowerCase();
    if (secret.length >= 4 && lower.includes(secret)) {
      return "That message contains a secret value you revealed. Remove it before sending.";
    }
  }
  return null;
}

/** The only data the browser sends for a chat turn. History stays on the server. */
export type AgentChatRequest = {
  conversationId: string;
  personId: string;
  modelId: string;
  familyId: string | null;
  page: string;
  timeZone: string;
  message?: string;
  /** IDs of files uploaded beforehand. */
  attachmentIds?: string[];
  approvals?: Array<{ id: string; approved: boolean }>;
};
