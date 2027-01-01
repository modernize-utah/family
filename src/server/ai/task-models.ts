import type { LanguageModel } from "ai";
import { withInputs } from "@/server/ai/attachments";
import type { AiModel } from "@/lib/ai";
import { listChatModels } from "@/server/ai/catalog-service";
import { availableModels, configuredProviders } from "@/server/ai/config";
import { languageModel } from "@/server/ai/providers";
import { cheapestModel } from "@/server/ai/turn";

export type TaskNeeds = { images?: boolean; documents?: boolean };

export type ConnectedTaskModel = { model: LanguageModel; choice: AiModel };

export function ownModelsConfigured(env: Record<string, string | undefined> = process.env): boolean {
  return configuredProviders(env).length > 0;
}

function capableModels(models: AiModel[], needs: TaskNeeds): AiModel[] {
  return models.map(withInputs).filter((model) => {
    if (needs.images && !model.readsImages) {
      return false;
    }
    if (needs.documents && !model.readsDocuments) {
      return false;
    }
    return true;
  });
}

/** Prefer the catalog default so admins control quality; otherwise use the lowest-cost capable model. */
export function pickTaskModel(models: AiModel[], needs: TaskNeeds = {}): AiModel | null {
  const capable = capableModels(models, needs);
  return capable.find((model) => model.isDefault) ?? cheapestModel(capable);
}

export function pickScreeningModel(models: AiModel[], needs: TaskNeeds = {}): AiModel | null {
  return cheapestModel(capableModels(models, needs));
}

async function enabledModels(child: boolean): Promise<AiModel[]> {
  return availableModels(await listChatModels(), { child });
}

function connect(choice: AiModel | null): ConnectedTaskModel | null {
  if (!choice) {
    return null;
  }
  return { model: languageModel(choice.provider, choice.modelId, choice), choice };
}

export async function connectTaskModel(needs: TaskNeeds = {}): Promise<ConnectedTaskModel | null> {
  return connect(pickTaskModel(await enabledModels(false), needs));
}

export async function connectScreeningModel(needs: TaskNeeds = {}): Promise<ConnectedTaskModel | null> {
  const catalog = await listChatModels();
  const child = availableModels(catalog, { child: true });
  const models = child.length > 0 ? child : availableModels(catalog, { child: false });
  return connect(pickScreeningModel(models, needs));
}
