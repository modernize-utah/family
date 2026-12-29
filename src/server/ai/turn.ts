import { unsafeChatMessage, type AiModel } from "@/lib/ai";
import { aiLimits, availableModels, defaultModel, startOfUtcDay, usageCost, type TokenUsage } from "@/server/ai/config";
import {
  appendUserMessage,
  applyApprovals,
  chatRequestSchema,
  conversationTitle,
  settleMessage,
  textMessage,
  type ChatMessage,
} from "@/server/ai/conversation";
import { looksLikeSelfHarm, replyContent, screen, shouldNotify, SUPPORT_REPLY, type Moderator, type SafetyCategory, type SafetyStage } from "@/server/ai/safety";
import type { AiSafetyEventData, AiUsageData, PersonScope } from "@/server/db/ai-records";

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
};

export type PreparedTurn = {
  request: ReturnType<typeof chatRequestSchema.parse>;
  model: AiModel;
  messages: ChatMessage[];
  child: boolean;
  /** Present for children. Screens content and records blocked attempts. */
  guard: ((stage: SafetyStage, content: string) => ReturnType<typeof screen>) | null;
  recordUsage: (usage: TokenUsage) => Promise<void>;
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

/** Validates a chat request and prepares everything one turn needs. */
export async function startTurn(
  body: unknown,
  access: TurnAccess | null,
  deps: {
    store: TurnStore;
    moderator: (model: AiModel, record: (usage: TokenUsage) => Promise<void>) => Moderator;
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

  const models = availableModels(await store.listModels(), { child, env: deps.env });
  const model = models.find((item) => item.id === request.modelId);
  if (!model) {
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
    if (request.message) {
      const outcome = await guard("input", request.message);
      if (!outcome.allowed) {
        return { kind: "reply", text: outcome.reply };
      }
    }
  }

  const id = request.conversationId;
  let existing = await store.find(scope, id);
  if (!existing) {
    if (!request.message) {
      return fail(404, "That chat no longer exists.");
    }
    await store.create(scope, { id, title: conversationTitle(request.message), modelId: model.id });
  }
  if (!(await store.claim(scope, id, model.id, TURN_TIMEOUT_MS + 60_000))) {
    return fail(409, "The assistant is still working on this chat. Try again in a moment.");
  }
  try {
    // Reread under the claim so a finished approval is never replayed.
    existing = await store.find(scope, id);
    const history = existing?.messages ?? [];
    const messages = request.message
      ? appendUserMessage(history, textMessage(deps.newId(), "user", request.message))
      : applyApprovals(history, request.approvals ?? []);
    if (!messages) {
      await store.release(scope, id);
      return fail(409, "That request was already answered.");
    }
    const from = Math.max(0, history.length - 1);
    // Saving now consumes approvals before any action runs.
    await store.save(scope, id, request.message ? messages : messages.map((m) => settleMessage(m, { keepApprovals: false })), from);

    let done = false;
    return {
      kind: "run",
      turn: {
        request,
        model,
        messages,
        child,
        guard,
        recordUsage: usageRecorder(store, scope, model, "chat", addCost),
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
