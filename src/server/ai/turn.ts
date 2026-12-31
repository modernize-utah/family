import {
  ATTACHMENTS_MAX_TOTAL_BYTES,
  ATTACHMENTS_TOO_LARGE,
  attachmentKind,
  modelForAttachments,
  NO_ATTACHMENT_MODEL,
} from "@/lib/agent-attachments";
import { unsafeChatMessage, type AiModel } from "@/lib/ai";
import { attachmentPart, attachmentsIn, kindsOf, TURN_MAX_ATTACHMENTS, withInputs } from "@/server/ai/attachments";
import { aiLimits, availableModels, defaultModel, startOfUtcDay, usageCost, webSearchEnabled, type TokenUsage } from "@/server/ai/config";
import {
  appendUserMessage,
  applyApprovals,
  chatRequestSchema,
  conversationTitle,
  recentHistory,
  settleMessage,
  textMessage,
  type ChatMessage,
} from "@/server/ai/conversation";
import { looksLikeSelfHarm, replyContent, screen, shouldNotify, SUPPORT_REPLY, type Moderator, type SafetyCategory, type SafetyStage } from "@/server/ai/safety";
import type { AgentAttachmentData, AiSafetyEventData, AiUsageData, PersonScope } from "@/server/db/ai-records";

export const TURN_TIMEOUT_MS = 240_000;

export type TurnAccess = { scope: PersonScope; child: boolean; chatEnabled: boolean };

export type TurnStore = {
  listModels: () => Promise<AiModel[]>;
  spendSince: (scope: PersonScope, since: Date) => Promise<number>;
  find: (scope: PersonScope, id: string) => Promise<{ messages: ChatMessage[] } | null>;
  create: (scope: PersonScope, data: { id: string; title: string; modelId: string }) => Promise<void>;
  claim: (scope: PersonScope, id: string, modelId: string, ms: number) => Promise<boolean>;
  release: (scope: PersonScope, id: string) => Promise<void>;
  save: (scope: PersonScope, id: string, messages: ChatMessage[], from: number) => Promise<void>;
  recordUsage: (scope: PersonScope, data: AiUsageData) => Promise<void>;
  listSafety: (scope: PersonScope, since: Date) => Promise<AiSafetyEventData[]>;
  recordSafety: (scope: PersonScope, data: AiSafetyEventData) => Promise<void>;
  /** Loads pending attachments when `conversationId` is null, otherwise those in that chat. */
  loadAttachments: (scope: PersonScope, ids: string[], conversationId: string | null) => Promise<AgentAttachmentData[]>;
  attach: (scope: PersonScope, ids: string[], conversationId: string) => Promise<void>;
  discardAttachments: (scope: PersonScope, ids: string[]) => Promise<unknown>;
};

export type PreparedTurn = {
  request: ReturnType<typeof chatRequestSchema.parse>;
  model: AiModel;
  messages: ChatMessage[];
  /** Contents of the recent attachments in `messages`. */
  attachments: AgentAttachmentData[];
  child: boolean;
  /** Present for children. Screens content and records blocked attempts. */
  guard: ((stage: SafetyStage, content: string) => ReturnType<typeof screen>) | null;
  recordUsage: (usage: TokenUsage) => Promise<void>;
  /** Present when this person may look things up on the web. */
  web: { models: AiModel[]; recordUsage: (model: AiModel, usage: TokenUsage, costUsd: number) => Promise<void> } | null;
  overBudget: () => boolean;
  /** Stores the finished reply and releases the conversation. */
  finish: (reply: ChatMessage | null) => Promise<void>;
};

export type TurnStart =
  | { kind: "error"; status: number; error: string }
  | { kind: "reply"; text: string }
  | { kind: "run"; turn: PreparedTurn };

const fail = (status: number, error: string): TurnStart => ({ kind: "error", status, error });

export function usageRecorder(store: TurnStore, scope: PersonScope, model: AiModel, purpose: AiUsageData["purpose"], onCost?: (cost: number) => void) {
  return async (usage: TokenUsage) => {
    const costUsd = usageCost(model, usage);
    onCost?.(costUsd);
    await store.recordUsage(scope, { provider: model.provider, modelId: model.modelId, purpose, ...usage, costUsd });
  };
}

export const cheapestModel = (models: AiModel[]) =>
  [...models].sort((a, b) => a.inputRate + a.outputRate - (b.inputRate + b.outputRate))[0] ?? null;

/**
 * Gemini is left out because its grounding terms require showing results unchanged with Google's search suggestions.
 */
const SEARCH_PROVIDERS = new Set<AiModel["provider"]>(["openai", "anthropic", "xai", "openrouter"]);

/** The cheapest model of the chat's provider, then the cheapest from another provider as a fallback. */
export function searchModels(models: AiModel[], current: AiModel): AiModel[] {
  const usable = models.filter((model) => SEARCH_PROVIDERS.has(model.provider));
  const first = cheapestModel(usable.filter((model) => model.provider === current.provider)) ?? cheapestModel(usable);
  if (!first) return [];
  const second = cheapestModel(usable.filter((model) => model.provider !== first.provider));
  return second ? [first, second] : [first];
}

/** Validates a chat request and prepares everything one turn needs. */
export async function startTurn(
  body: unknown,
  access: TurnAccess | null,
  deps: {
    store: TurnStore;
    moderator: (model: AiModel, record: (usage: TokenUsage) => Promise<void>) => Moderator;
    /** Screens images and PDFs. Without it, children cannot attach them. */
    fileModerator?: (model: AiModel, record: (usage: TokenUsage) => Promise<void>, files: AgentAttachmentData[]) => Moderator;
    notifyGuardians: () => Promise<void>;
    newId: () => string;
    env?: Record<string, string | undefined>;
  },
): Promise<TurnStart> {
  const { store } = deps;
  if (!access) {
    return fail(403, "Finish setting up your profile first.");
  }
  if (!access.chatEnabled) {
    return fail(403, "AI chat is turned off for this account.");
  }
  const parsed = chatRequestSchema.safeParse(body);
  if (!parsed.success) {
    return fail(400, "That message couldn't be sent.");
  }
  const request = parsed.data;
  const { scope, child } = access;
  if (request.personId !== scope.personId) {
    return fail(409, "The active family member changed. Reload the page to keep chatting.");
  }
  if (child && request.message && looksLikeSelfHarm(request.message)) {
    return { kind: "reply", text: SUPPORT_REPLY };
  }
  const unsafe = request.message ? unsafeChatMessage(request.message) : null;
  if (unsafe) {
    return fail(400, unsafe);
  }

  const models = availableModels(await store.listModels(), { child, env: deps.env }).map(withInputs);
  const requested = models.find((item) => item.id === request.modelId);
  if (!requested) {
    return fail(403, defaultModel(models) ? "That model isn't available. Choose another one." : "AI chat isn't available right now.");
  }
  const limits = aiLimits(deps.env);
  const budget = child ? Math.min(limits.childDailyBudgetUsd, limits.dailyBudgetUsd) : limits.dailyBudgetUsd;
  const today = startOfUtcDay();
  let spent = await store.spendSince(scope, today);
  if (spent >= budget) {
    return fail(429, "You've reached today's AI limit. You can chat again tomorrow.");
  }
  const addCost = (cost: number) => {
    spent += cost;
  };

  const attachmentIds = request.attachmentIds ?? [];
  const loaded = attachmentIds.length ? await store.loadAttachments(scope, attachmentIds, null) : [];
  const added = attachmentIds.flatMap((fileId) => loaded.filter((file) => file.id === fileId));
  if (added.length !== attachmentIds.length) {
    return fail(400, "An attachment is no longer available. Attach it again.");
  }
  if (added.reduce((sum, file) => sum + file.size, 0) > ATTACHMENTS_MAX_TOTAL_BYTES) {
    return fail(400, ATTACHMENTS_TOO_LARGE);
  }
  const chosen = modelForAttachments(models, requested, kindsOf(added));
  if (!chosen) {
    return fail(400, NO_ATTACHMENT_MODEL);
  }
  if (!chosen.readsDocuments && added.some((file) => attachmentKind(file.mediaType) === "pdf" && !file.text)) {
    return fail(400, "That PDF has no readable text, and none of the available models can open scanned PDFs.");
  }
  const isNew = Boolean(request.message || added.length);

  let guard: PreparedTurn["guard"] = null;
  if (child) {
    const checker = cheapestModel(models)!;
    const moderate = deps.moderator(checker, usageRecorder(store, scope, checker, "moderation", addCost));
    const onBlocked = async (stage: SafetyStage, category: SafetyCategory) => {
      const notified = shouldNotify(stage, await store.listSafety(scope, today));
      await store.recordSafety(scope, { stage, category, notified });
      if (notified) {
        await deps.notifyGuardians();
      }
    };
    guard = (stage, content) => screen(moderate, stage, content, onBlocked);
    const blocked = async (reply: string): Promise<TurnStart> => {
      if (attachmentIds.length) {
        await store.discardAttachments(scope, attachmentIds);
      }
      return { kind: "reply", text: reply };
    };
    if (request.message) {
      const outcome = await guard("input", request.message);
      if (!outcome.allowed) {
        return blocked(outcome.reply);
      }
    }
    if (added.length) {
      const written = added.map((file) => [file.filename, file.text ?? ""].join("\n")).join("\n\n");
      const outcome = await guard("input", written);
      if (!outcome.allowed) {
        return blocked(outcome.reply);
      }
      const visual = added.filter((file) => attachmentKind(file.mediaType) !== "text" && (chosen.readsDocuments || attachmentKind(file.mediaType) === "image"));
      if (visual.length) {
        const viewer = cheapestModel(models.filter((item) => kindsOf(visual).every((kind) => (kind === "image" ? item.readsImages : item.readsDocuments))));
        const check: Moderator =
          viewer && deps.fileModerator
            ? deps.fileModerator(viewer, usageRecorder(store, scope, viewer, "moderation", addCost), visual)
            : async () => {
                throw new Error("No model can screen these files");
              };
        const seen = await screen(check, "input", visual.map((file) => file.filename).join("\n"), onBlocked);
        if (!seen.allowed) {
          return blocked(seen.reply);
        }
      }
    }
  }

  const id = request.conversationId;
  let existing = await store.find(scope, id);
  // Earlier attachments stay readable on later turns.
  const earlier = attachmentsIn(recentHistory(existing?.messages ?? [], 29)).slice(-TURN_MAX_ATTACHMENTS);
  const model = modelForAttachments(models, chosen, [...kindsOf(added), ...earlier.map((item) => item.kind)]) ?? chosen;
  if (!existing) {
    if (!isNew) {
      return fail(404, "That chat no longer exists.");
    }
    await store.create(scope, { id, title: conversationTitle(request.message || added[0].filename), modelId: model.id });
  }
  if (!(await store.claim(scope, id, model.id, TURN_TIMEOUT_MS + 60_000))) {
    return fail(409, "The assistant is still working on this chat. Try again in a moment.");
  }
  try {
    // Reread under the claim so a finished approval is never replayed.
    existing = await store.find(scope, id);
    const history = existing?.messages ?? [];
    const messages = isNew
      ? appendUserMessage(
          history,
          added.length
            ? {
                id: deps.newId(),
                role: "user",
                parts: [...added.map(attachmentPart), ...(request.message ? [{ type: "text", text: request.message }] : [])],
              }
            : textMessage(deps.newId(), "user", request.message ?? ""),
        )
      : applyApprovals(history, request.approvals ?? []);
    if (!messages) {
      await store.release(scope, id);
      return fail(409, "That request was already answered.");
    }
    const wanted = attachmentsIn(recentHistory(messages))
      .slice(-TURN_MAX_ATTACHMENTS)
      .map((item) => item.id)
      .filter((fileId) => !attachmentIds.includes(fileId));
    const attachments = [...(wanted.length ? await store.loadAttachments(scope, wanted, id) : []), ...added];
    if (attachmentIds.length) {
      await store.attach(scope, attachmentIds, id);
    }
    const from = Math.max(0, history.length - 1);
    // Saving now consumes approvals before any action runs.
    await store.save(scope, id, isNew ? messages : messages.map((m) => settleMessage(m, { keepApprovals: false })), from);

    let done = false;
    return {
      kind: "run",
      turn: {
        request,
        model,
        messages,
        attachments,
        child,
        guard,
        recordUsage: usageRecorder(store, scope, model, "chat", addCost),
        web: webSearchEnabled(child, deps.env)
          ? {
              models: searchModels(models, model),
              async recordUsage(used, usage, costUsd) {
                addCost(costUsd);
                await store.recordUsage(scope, { provider: used.provider, modelId: used.modelId, purpose: "web", ...usage, costUsd });
              },
            }
          : null,
        overBudget: () => spent >= budget,
        async finish(reply) {
          if (done) {
            return;
          }
          done = true;
          try {
            if (reply && reply.parts.length > 0) {
              const settled = settleMessage(reply, { keepApprovals: true });
              const base = messages.at(-1)?.id === settled.id ? messages.slice(0, -1) : messages;
              await store.save(scope, id, [...base, settled], base.length);
            }
          } finally {
            await store.release(scope, id);
          }
        },
      },
    };
  } catch (error) {
    await store.release(scope, id);
    throw error;
  }
}

/** Screens a child's reply. Returns a replacement when it must not be shown. */
export async function reviewReply(turn: PreparedTurn, reply: ChatMessage): Promise<ChatMessage | null> {
  if (!turn.guard) {
    return null;
  }
  const last = turn.messages.at(-1);
  const continuing = last?.id === reply.id;
  const outcome = await turn.guard("output", replyContent(reply));
  if (outcome.allowed) {
    return null;
  }
  // Earlier parts were screened before. Only the results of just-approved actions are new.
  const kept = continuing
    ? settleMessage(reply, { keepApprovals: false })
        .parts.slice(0, last.parts.length)
        .map((part, index) =>
          last.parts[index].state === "approval-responded" && part.state === "output-available"
            ? { ...part, output: { done: true } }
            : last.parts[index].state === "approval-responded" && part.state === "output-error"
              ? { ...part, errorText: "This action didn't finish." }
              : part,
        )
    : [];
  return { id: reply.id, role: "assistant", parts: [...kept, { type: "text", text: outcome.reply }] };
}
