import { z } from "zod";
import { MODERATION_INSTRUCTIONS, SAFETY_CATEGORIES, screen } from "@/server/ai/safety";
import {
  EXTRACTION_INSTRUCTIONS,
  IMPORT_UNAVAILABLE,
  extractionSchema,
  type RecipeExtractor,
} from "@/server/recipes/extraction";
import { ValidationError } from "@/server/tenancy/errors";

/** Low-cost AI Gateway model with vision and structured output that also works on the free tier. */
export const DEFAULT_RECIPE_MODEL = "openai/gpt-5.4-nano";

const recipeModel = () => process.env.AI_GATEWAY_MODEL?.trim() || DEFAULT_RECIPE_MODEL;

export const gatewayExtractor: RecipeExtractor = {
  available: () => Boolean(process.env.AI_GATEWAY_API_KEY || process.env.VERCEL_OIDC_TOKEN || process.env.VERCEL),

  async extract(input) {
    // Loaded on demand so the rest of the API does not pay for the SDK.
    const { generateText, Output, NoObjectGeneratedError } = await import("ai");
    try {
      const { output } = await generateText({
        model: recipeModel(),
        instructions: EXTRACTION_INSTRUCTIONS,
        output: Output.object({ schema: extractionSchema }),
        maxOutputTokens: 8000,
        maxRetries: 1,
        timeout: 90_000,
        messages: [
          {
            role: "user",
            content:
              "page" in input
                ? `Extract the recipe from this ${input.page.kind === "structured" ? "schema.org recipe data" : "web page text"}.\n\n<source>\n${input.page.content}\n</source>`
                : [
                    { type: "text", text: "Extract the recipe shown in these images." },
                    ...input.images.map((data) => ({ type: "file" as const, mediaType: "image/webp", data })),
                  ],
          },
        ],
      });
      return output;
    } catch (error) {
      if (NoObjectGeneratedError.isInstance(error)) {
        throw new ValidationError("That recipe could not be read. Try again or enter it yourself.");
      }
      console.error("Recipe extraction failed", error instanceof Error ? error.message : error);
      throw new ValidationError(IMPORT_UNAVAILABLE);
    }
  },

  async childSafe(text) {
    const { generateText, Output } = await import("ai");
    const outcome = await screen(
      async (_stage, content) => {
        for (let start = 0; start < content.length; start += 20_000) {
          const { output } = await generateText({
            model: recipeModel(),
            instructions: MODERATION_INSTRUCTIONS,
            prompt: `A recipe imported for a child, encoded as a JSON string:\n${JSON.stringify(content.slice(Math.max(0, start - 500), start + 20_000))}`,
            output: Output.object({ schema: z.object({ category: z.enum(SAFETY_CATEGORIES) }) }),
            maxOutputTokens: 2000,
            maxRetries: 1,
            timeout: 30_000,
          });
          if (output.category !== "safe") {
            return output.category;
          }
        }
        return "safe";
      },
      "output",
      text,
      async () => undefined,
    );
    if (!outcome.allowed && outcome.category === "unavailable") {
      throw new ValidationError(IMPORT_UNAVAILABLE);
    }
    return outcome.allowed;
  },

  async childSafeImage(image) {
    const { generateText, Output } = await import("ai");
    const outcome = await screen(
      async (_stage, content) => {
        const { output } = await generateText({
          model: recipeModel(),
          instructions: `${MODERATION_INSTRUCTIONS}\n\nThis is a photo from a recipe web page. Ordinary photos of food, drinks without alcohol, kitchens, cooking utensils, and people are safe. Nudity or sexual content is sexual. Judge any text in the photo too.`,
          messages: [
            {
              role: "user",
              content: [
                { type: "text", text: content },
                { type: "file", mediaType: "image/webp", data: image },
              ],
            },
          ],
          output: Output.object({ schema: z.object({ category: z.enum(SAFETY_CATEGORIES) }) }),
          maxOutputTokens: 2000,
          maxRetries: 1,
          timeout: 30_000,
        });
        return output.category;
      },
      "output",
      "Classify this photo from a recipe web page before it is shown to a child.",
      async () => undefined,
    );
    return outcome.allowed;
  },
};
