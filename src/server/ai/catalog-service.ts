import { z } from "zod";
import { AI_PROVIDERS, type AiRates } from "@/lib/ai";
import { aiLimits, configuredProviders } from "@/server/ai/config";
import { fillModelInputs, syncAiModels } from "@/server/ai/provider-models";
import { isAppAdminEmail } from "@/server/app-admin";
import { runWithoutActingPerson } from "@/server/auth/acting-context";
import { signedInUserId, type Actor } from "@/server/auth/actor";
import {
  createAiModel,
  deleteAiModel,
  listAiModels,
  listAiProviderModels,
  replaceAiProviderModels,
  updateAiModel,
  updateAiModelInputs,
  updateAiModelRates,
} from "@/server/db/ai-records";
import { findUserEmail } from "@/server/db/canvas-records";
import { ForbiddenError, NotFoundError, ValidationError } from "@/server/tenancy/errors";

const rate = z.number().min(0).max(500);
const tokens = z.number().int().min(0).max(100_000_000);
const editable = z.object({
  displayName: z.string().trim().min(1).max(80),
  description: z.string().trim().max(300),
  contextWindow: tokens,
  maxOutputTokens: tokens,
  enabled: z.boolean(),
  isDefault: z.boolean(),
  childAllowed: z.boolean(),
  sortOrder: z.number().int().min(0).max(10_000),
  inputRate: rate,
  outputRate: rate,
  cacheReadRate: rate.nullable(),
  cacheWriteRate: rate.nullable(),
});

const createInput = editable.partial().extend({
  provider: z.enum(AI_PROVIDERS),
  modelId: z.string().trim().regex(/^[A-Za-z0-9][A-Za-z0-9._:-]*(?:\/[A-Za-z0-9][A-Za-z0-9._:-]*)?$/).max(100),
  displayName: editable.shape.displayName,
  inputRate: rate,
  outputRate: rate,
});

const RATE_KEYS: Array<keyof AiRates> = ["inputRate", "outputRate", "cacheReadRate", "cacheWriteRate"];

function parse<T>(schema: z.ZodType<T>, input: unknown): T {
  const parsed = schema.safeParse(input);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    throw new ValidationError(issue ? `${issue.path.join(".") || "Model"}: ${issue.message}` : "invalid request");
  }
  return parsed.data;
}

async function requireAppAdmin(actor: Actor): Promise<string> {
  const userId = signedInUserId(actor);
  if (actor.method !== "session" || !userId) {
    throw new ForbiddenError("A browser session is required");
  }
  const email = await runWithoutActingPerson(() => findUserEmail(userId));
  if (!isAppAdminEmail(email)) {
    throw new ForbiddenError("An AppAdmin is required");
  }
  return userId;
}

export async function syncAiModelCatalog() {
  const result = await syncAiModels({ list: listAiModels, update: updateAiModelRates, replace: replaceAiProviderModels, updateInputs: updateAiModelInputs });
  if (result.failed.length > 0) {
    console.error("Some AI model sources failed", result.failed);
  }
  return result;
}

/** The catalog with each model's accepted inputs filled in where they can be found. */
export async function listChatModels() {
  return fillModelInputs(await listAiModels(), updateAiModelInputs);
}

export const aiCatalogService = {
  async list(actor: Actor) {
    await requireAppAdmin(actor);
    return { models: await listChatModels(), providers: configuredProviders(), limits: aiLimits() };
  },
  async discovered(actor: Actor) {
    await requireAppAdmin(actor);
    return { models: await listAiProviderModels() };
  },
  async create(actor: Actor, input: unknown) {
    const admin = await requireAppAdmin(actor);
    const data = parse(createInput, input);
    return createAiModel(admin, {
      description: "",
      contextWindow: 0,
      maxOutputTokens: 0,
      enabled: true,
      isDefault: false,
      childAllowed: false,
      sortOrder: 100,
      cacheReadRate: null,
      cacheWriteRate: null,
      ...data,
      ratesSource: "manual",
      ratesUpdatedAt: new Date(),
    });
  },
  async update(actor: Actor, id: string, input: unknown) {
    const admin = await requireAppAdmin(actor);
    const data = parse(editable.partial(), input);
    const current = (await listAiModels()).find((model) => model.id === id);
    if (!current) {
      throw new NotFoundError("Model not found");
    }
    const ratesChanged = RATE_KEYS.some((key) => data[key] !== undefined && data[key] !== current[key]);
    const model = await updateAiModel(
      admin,
      id,
      ratesChanged ? { ...data, ratesSource: "manual", ratesUpdatedAt: new Date() } : data,
    );
    if (!model) {
      throw new NotFoundError("Model not found");
    }
    return model;
  },
  async remove(actor: Actor, id: string) {
    const admin = await requireAppAdmin(actor);
    if (!(await deleteAiModel(admin, id))) {
      throw new NotFoundError("Model not found");
    }
  },
  async refresh(actor: Actor) {
    await requireAppAdmin(actor);
    try {
      return await syncAiModelCatalog();
    } catch (error) {
      console.error("AI rate refresh failed", error);
      throw new ValidationError("Rates could not be refreshed. Previous rates were kept.");
    }
  },
};
