import { generateId } from "ai";
import { after } from "next/server";
import type { AgentStatus } from "@/lib/ai";
import { householdName } from "@/lib/person-name";
import { resolveAgentAccess, type AgentAccess } from "@/server/ai/access";
import { availableModels, configuredProviders, defaultModel } from "@/server/ai/config";
import type { ChatMessage } from "@/server/ai/conversation";
import { connectMcp, createModerator, replyResponse, runTurn } from "@/server/ai/engine";
import { languageModel, providerOptions } from "@/server/ai/providers";
import { jsonError } from "@/server/ai/route";
import { agentRules } from "@/server/ai/rules";
import { startTurn, type TurnStore } from "@/server/ai/turn";
import type { Actor } from "@/server/auth/actor";
import { appOrigin } from "@/server/auth/origin";
import { issueAgentToken } from "@/server/composition";
import * as records from "@/server/db/ai-records";
import { listFamiliesForUser } from "@/server/db/family-records";
import { sendEmail } from "@/server/email/send-email";
import { handleMcp, toolRegistryFor } from "@/server/mcp/handler";

const store: TurnStore = {
  listModels: records.listAiModels,
  spendSince: records.aiSpendSince,
  find: async (scope, id) => {
    const found = await records.findAgentConversation(scope, id);
    return found && { messages: found.messages as ChatMessage[] };
  },
  create: records.createAgentConversation,
  claim: records.claimAgentConversation,
  release: records.releaseAgentConversation,
  save: records.saveAgentMessages,
  recordUsage: records.recordAiUsage,
  listSafety: (scope, since) => records.listAiSafetyEvents(scope, since),
  recordSafety: records.recordAiSafetyEvent,
};

const escapeHtml = (value: string) => value.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

async function notifyGuardians(access: AgentAccess) {
  const name = householdName(access.person, "Your child");
  const link = `${appOrigin().replace(/\/$/, "")}/settings/family`;
  const text = `The Family AI assistant stopped several messages from ${name} today because they may not be suitable. Message contents are not shared. You may want to check in, and you can turn AI chat off in family settings.`;
  const emails = new Set(access.guardians.map((guardian) => guardian.person.email).filter((email): email is string => Boolean(email)));
  await Promise.allSettled(
    [...emails].map((to) =>
      sendEmail({
        to,
        subject: `AI chat notice for ${name}`,
        text: `${text}\n\n${link}`,
        html: `<p>${escapeHtml(text)}</p><p><a href="${escapeHtml(link)}">Open family settings</a></p>`,
      }),
    ),
  );
}

export async function agentStatus(actor: Actor): Promise<AgentStatus> {
  const none: AgentStatus = { available: false, child: false, personId: "", models: [], defaultModelId: null, writeTools: [] };
  if (configuredProviders().length === 0) {
    return none;
  }
  const access = await resolveAgentAccess(actor);
  if (!access?.chatEnabled) {
    return none;
  }
  const models = availableModels(await records.listAiModels(), { child: access.child });
  if (models.length === 0) {
    return none;
  }
  return {
    available: true,
    child: access.child,
    personId: access.scope.personId,
    models: models.map(({ id, provider, displayName, description }) => ({ id, provider, displayName, description })),
    defaultModelId: defaultModel(models)?.id ?? null,
    writeTools: toolRegistryFor(actor, access.child).tools.filter((tool) => tool.risk !== "read").map((tool) => tool.name),
  };
}

export async function agentChat(actor: Actor, body: unknown): Promise<Response> {
  const access = await resolveAgentAccess(actor);
  const context = { personId: access?.scope.personId ?? "", child: access?.child ?? false };
  const start = await startTurn(body, access, {
    store,
    newId: generateId,
    moderator: (model, record) =>
      createModerator(languageModel(model.provider, model.modelId, model), record, providerOptions(model.provider, context)),
    notifyGuardians: () => (access ? notifyGuardians(access) : Promise.resolve()),
  });
  if (start.kind === "error") {
    return jsonError(start.error, start.status);
  }
  if (start.kind === "reply") {
    return replyResponse(start.text);
  }
  const { turn } = start;
  let close: (() => Promise<void>) | undefined;
  try {
    const token = await issueAgentToken(actor);
    if (!token) {
      throw new Error("Could not issue an agent token");
    }
    const [source, families] = await Promise.all([connectMcp(token, handleMcp), listFamiliesForUser(access!.scope.userId)]);
    close = source.close;
    const family = families.find((item) => item.id === turn.request.familyId || item.slug === turn.request.familyId);
    return await runTurn(turn, {
      model: languageModel(turn.model.provider, turn.model.modelId, turn.model),
      providerOptions: providerOptions(turn.model.provider, context),
      source,
      rules: agentRules(),
      name: householdName(access!.person),
      personId: context.personId,
      family: family ? { id: family.id, name: family.name } : null,
      waitUntil: (work) => after(work),
    });
  } catch (error) {
    await close?.();
    await turn.finish(null);
    throw error;
  }
}
