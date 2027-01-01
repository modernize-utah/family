import { z } from "zod";
import { fallbackDecoys, uniqueDecoys } from "@/lib/know-me";
import { connectScreeningModel, connectTaskModel, ownModelsConfigured } from "@/server/ai/task-models";
import { MODERATION_INSTRUCTIONS, SAFETY_CATEGORIES, screen } from "@/server/ai/safety";

export const KNOW_ME_AI_DAILY_LIMIT = 200;

const decoySchema = z.object({
  decoys: z.array(z.string()).length(3),
});

export type KnowMeSafety = "safe" | "unsafe" | "unavailable";

export type KnowMeAi = {
  available: () => boolean;
  generateDecoys: (input: {
    prompt: string;
    answer: string;
    promptKey: string;
  }) => Promise<[string, string, string]>;
  safeForPlayers: (text: string) => Promise<KnowMeSafety>;
};

const KNOW_ME_MODERATION_NOTE = `This content is a short answer or decoy in a family party game called Know Me?. Ordinary answers are safe: foods, hobbies, sports, places, household items, dance moves, jokes, school, games, animals, and harmless figures of speech. A short phrase with no harmful meaning is safe. Mark other only when the answer is clearly unsuitable for children.`;

export function knowMeDailyLimit() {
  const configured = Number(process.env.KNOW_ME_AI_DAILY_LIMIT);
  return Number.isInteger(configured) && configured > 0 ? configured : KNOW_ME_AI_DAILY_LIMIT;
}

async function moderate(text: string): Promise<KnowMeSafety> {
  if (!ownModelsConfigured()) {
    return "safe";
  }
  const connected = await connectScreeningModel();
  if (!connected) {
    return "unavailable";
  }
  const { generateText, Output } = await import("ai");
  const outcome = await screen(
    async (_stage, content) => {
      const { output } = await generateText({
        model: connected.model,
        instructions: `${MODERATION_INSTRUCTIONS}\n\n${KNOW_ME_MODERATION_NOTE}`,
        prompt: `A Know Me? game answer or decoy, encoded as a JSON string:\n${JSON.stringify(content)}`,
        output: Output.object({ schema: z.object({ category: z.enum(SAFETY_CATEGORIES) }) }),
        maxOutputTokens: 2000,
        maxRetries: 1,
        timeout: 20_000,
      });
      return output.category;
    },
    "output",
    text,
    async () => undefined,
  );
  if (outcome.allowed) {
    return "safe";
  }
  return outcome.category === "unavailable" ? "unavailable" : "unsafe";
}

export const catalogKnowMeAi: KnowMeAi = {
  available: ownModelsConfigured,

  async generateDecoys(input) {
    const fallbacks = fallbackDecoys(input.promptKey, input.answer);
    if (!ownModelsConfigured()) {
      return fallbacks;
    }
    try {
      const connected = await connectTaskModel();
      if (!connected) {
        return fallbacks;
      }
      const { generateText, Output } = await import("ai");
      const { output } = await generateText({
        model: connected.model,
        instructions:
          "You write three plausible wrong answers for a family party game. Copy the true answer's capitalization, grammar, spelling, punctuation, length, and prose so every choice could have been written by the same player. If the true answer is lowercase, keep decoys lowercase. If it is a short noun phrase, write short noun phrases. If it is a full sentence, write full sentences in the same voice. Do not use any distinctive word from the true answer. Do not repeat the true answer. Make every decoy look like something this player could have written. Keep every decoy family-friendly. Do not include names, addresses, or private details.",
        output: Output.object({ schema: decoySchema }),
        maxOutputTokens: 300,
        maxRetries: 0,
        timeout: 8_000,
        prompt: `Question: ${input.prompt}\nTrue answer: ${input.answer}\nWrite three different wrong answers that look like this same player wrote them. Do not reuse any distinctive word from the true answer.`,
      });
      const decoys = uniqueDecoys(input.answer, output.decoys, fallbacks);
      const safe = await moderate(decoys.join("\n"));
      if (safe === "safe") {
        return decoys;
      }
      return fallbacks;
    } catch (error) {
      console.error("Know Me decoy generation failed", error instanceof Error ? error.message : error);
      return fallbacks;
    }
  },

  async safeForPlayers(text) {
    return moderate(text);
  },
};

export const fallbackKnowMeAi: KnowMeAi = {
  available: () => false,
  async generateDecoys(input) {
    return fallbackDecoys(input.promptKey, input.answer);
  },
  async safeForPlayers() {
    return "safe";
  },
};
