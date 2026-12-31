import { generateId } from "ai";
import { after } from "next/server";
import { ATTACHMENT_MAX_BYTES, ATTACHMENT_TOO_LARGE, attachmentKind, attachmentUrl, type AgentAttachment } from "@/lib/agent-attachments";
import type { AgentStatus } from "@/lib/ai";
import { householdName } from "@/lib/person-name";
import { resolveAgentAccess, type AgentAccess } from "@/server/ai/access";
import { processAttachment } from "@/server/ai/attachment-processing";
import { withInputs } from "@/server/ai/attachments";
import { listChatModels } from "@/server/ai/catalog-service";
import { aiLimits, availableModels, configuredProviders, defaultModel, startOfUtcDay } from "@/server/ai/config";
import type { ChatMessage } from "@/server/ai/conversation";
import { connectMcp, createFileModerator, createModerator, replyResponse, runTurn } from "@/server/ai/engine";
import { languageModel, providerOptions } from "@/server/ai/providers";
import { jsonError } from "@/server/ai/route";
import { agentRules } from "@/server/ai/rules";
import { startTurn, type TurnStore } from "@/server/ai/turn";
import { createWebAccess } from "@/server/ai/web-search";
import type { Actor } from "@/server/auth/actor";
import { appOrigin } from "@/server/auth/origin";
import { issueAgentToken } from "@/server/composition";
import * as records from "@/server/db/ai-records";
import { listFamiliesForUser } from "@/server/db/family-records";
import { sendEmail } from "@/server/email/send-email";
import { handleMcp, toolRegistryFor } from "@/server/mcp/handler";

const store: TurnStore = {
  listModels: listChatModels,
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
  loadAttachments: records.loadAgentAttachments,
  attach: records.attachAgentAttachments,
  discardAttachments: records.deletePendingAgentAttachments,
};

const escapeHtml = (value: string) => value.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

export async function notifyGuardians(access: AgentAccess) {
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
  const models = availableModels(await listChatModels(), { child: access.child });
  if (models.length === 0) {
    return none;
  }
  return {
    available: true,
    child: access.child,
    personId: access.scope.personId,
    models: models.map(withInputs).map(({ id, provider, displayName, description, isDefault, readsImages, readsDocuments }) => ({
      id, provider, displayName, description, isDefault, readsImages, readsDocuments,
    })),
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
    fileModerator: (model, record, files) =>
      createFileModerator(languageModel(model.provider, model.modelId, model), record, files, providerOptions(model.provider, context)),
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
      web: turn.web
        ? {
            access: createWebAccess(turn.web, { ...context, timeZone: turn.request.timeZone }),
            names: context.child ? [`${access!.person.givenName ?? ""} ${access!.person.familyName ?? ""}`] : [],
            ownHosts: ["familyis.life", new URL(appOrigin()).hostname],
          }
        : undefined,
    });
  } catch (error) {
    await close?.();
    await turn.finish(null);
    throw error;
  }
}

const STORAGE_LIMITS = { maxPending: 10, maxBytes: 200 * 1024 * 1024 };
const PENDING_MS = 24 * 60 * 60_000;

export async function uploadAgentAttachment(actor: Actor, request: Request): Promise<Response | { attachment: AgentAttachment }> {
  const access = await resolveAgentAccess(actor);
  if (!access?.chatEnabled) {
    return jsonError("forbidden", 403);
  }
  if (Number(request.headers.get("content-length") ?? 0) > ATTACHMENT_MAX_BYTES + 64 * 1024) {
    return jsonError(ATTACHMENT_TOO_LARGE, 413);
  }
  const limits = aiLimits();
  const budget = access.child ? Math.min(limits.childDailyBudgetUsd, limits.dailyBudgetUsd) : limits.dailyBudgetUsd;
  if ((await records.aiSpendSince(access.scope, startOfUtcDay())) >= budget) {
    return jsonError("You've reached today's AI limit. You can chat again tomorrow.", 429);
  }
  const form = await request.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File)) {
    return jsonError("Choose a file to attach.", 400);
  }
  if (form?.get("personId") !== access.scope.personId) {
    return jsonError("The active family member changed. Reload the page to keep chatting.", 409);
  }
  if (file.size > ATTACHMENT_MAX_BYTES) {
    return jsonError(ATTACHMENT_TOO_LARGE, 413);
  }
  const processed = await processAttachment(file.name, Buffer.from(await file.arrayBuffer()));
  const saved = await records.createAgentAttachment(access.scope, processed, {
    ...STORAGE_LIMITS,
    pendingSince: new Date(Date.now() - PENDING_MS),
  });
  if (!saved) {
    return jsonError("Your attachment storage is full. Delete some past chats to make room.", 409);
  }
  return { attachment: { ...saved, url: attachmentUrl(saved.id) } };
}

export async function readAgentAttachment(actor: Actor, id: string): Promise<Response> {
  const access = await resolveAgentAccess(actor);
  if (!access?.chatEnabled) {
    return jsonError("forbidden", 403);
  }
  const file = await records.findAgentAttachment(access.scope, id);
  if (!file) {
    return jsonError("Attachment not found", 404);
  }
  const kind = attachmentKind(file.mediaType);
  const name = encodeURIComponent(file.filename).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16)}`);
  return new Response(new Uint8Array(file.data), {
    headers: {
      "Content-Type": file.mediaType,
      "Content-Length": String(file.data.length),
      "Content-Disposition": `${kind === "text" ? "attachment" : "inline"}; filename*=UTF-8''${name}`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      // Browsers refuse to show PDFs under a sandbox policy.
      ...(kind === "pdf" ? {} : { "Content-Security-Policy": "default-src 'none'; sandbox" }),
    },
  });
}

export async function removeAgentAttachment(actor: Actor, id: string): Promise<Response> {
  const access = await resolveAgentAccess(actor);
  if (!access?.chatEnabled) {
    return jsonError("forbidden", 403);
  }
  await records.deletePendingAgentAttachments(access.scope, [id]);
  return new Response(null, { status: 204 });
}
